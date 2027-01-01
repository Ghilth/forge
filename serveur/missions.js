// @ts-check
// Une mission = un tour de conversation, du message de l'utilisateur jusqu'à `fin`. Le serveur suit chaque tour
// (événements de Claude + décisions d'autorisation) et en tire un « rapport de mission ». Sans état global ;
// les tours d'une conversation reprise sont reconstruits de la même façon depuis la transcription (`rapportsPasses`).

import { genreOutil, estCommandeTest, nomFichier } from '../page/textes-actions.js';
import { commandeDestructrice } from '../page/risque.js';

/** @typedef {import('./evenements.js').EvenementUI} EvenementUI */
/**
 * @typedef {{chemin: string, nom: string}} FichierLu
 * @typedef {{chemin: string, nom: string, ajouts: number, retraits: number}} FichierModifie
 * @typedef {{commande: string, ok: boolean|null}} Commande
 * @typedef {{commande: string, ok: boolean|null, reussis: number|null, echoues: number|null}} Test
 * @typedef {'reussie'|'echouee'|'arretee'|'inconnu'} Resultat
 * @typedef {{
 *   id: string, objectif: string, debut: string|null, fin: string|null, dureeMs: number|null, attenteMs: number, passe: boolean,
 *   resultat: Resultat, erreur: string|null, actions: number, sousAgents: number,
 *   lus: FichierLu[], modifies: FichierModifie[], ajouts: number, retraits: number,
 *   commandes: Commande[], tests: Test[],
 *   autorisations: {demandees: number, accordees: number, refusees: number, refusDestructifs: number, auto: number},
 *   xp: number|null, detailXp: {libelle: string, xp: number}[], plafonne: boolean,
 *   projet: string|null, sessionId: string|null,
 * }} Rapport
 * `dureeMs` : durée du tour SANS le temps passé à attendre votre réponse à une autorisation (`attenteMs`).
 */

export const OBJECTIF_MAX = 140;
export const LISTE_MAX = 60;
const COMMANDE_MAX = 200;

/** Première ligne non vide du message (« (pièces jointes) » s'il n'y a que des fichiers). @param {any} texte */
export function objectifDe(texte) {
  const ligne = String(texte ?? '').split('\n').map((l) => l.trim()).find(Boolean) ?? '';
  if (!ligne) return '(pièces jointes)';
  return ligne.length > OBJECTIF_MAX ? `${ligne.slice(0, OBJECTIF_MAX - 1)}…` : ligne;
}

/** Nombre entier trouvé par une expression (dernière occurrence), ou null. @param {string} s @param {RegExp} re */
function dernier(s, re) {
  let v = null;
  for (const m of s.matchAll(re)) v = Number(m[1]);
  return v;
}

/**
 * Tests réussis / échoués lus dans la sortie d'une commande de tests (pytest, node --test, jest, vitest, mocha,
 * npm test qui lance l'un d'eux). null si rien n'est reconnu.
 * @param {any} sortie @returns {{reussis: number, echoues: number}|null}
 */
export function analyserTests(sortie) {
  const s = String(sortie ?? '').replace(/\x1b\[[0-9;]*m/g, ''); // couleurs ANSI
  // node --test (TAP : « # pass 12 », ou « ℹ pass 12 » du rapporteur par défaut)
  const passNode = dernier(s, /^\s*(?:#|ℹ)\s*pass\s+(\d+)\s*$/gm);
  const failNode = dernier(s, /^\s*(?:#|ℹ)\s*fail\s+(\d+)\s*$/gm);
  if (passNode !== null || failNode !== null) return { reussis: passNode ?? 0, echoues: failNode ?? 0 };
  // jest : « Tests:       1 failed, 5 passed, 6 total » ; vitest : « Tests  1 failed | 4 passed (5) »
  const ligneTests = [...s.matchAll(/^\s*Tests:?\s+(.*)$/gm)].pop()?.[1];
  if (ligneTests && /\d+\s+(passed|failed)/.test(ligneTests)) {
    return { reussis: dernier(ligneTests, /(\d+)\s+passed/g) ?? 0, echoues: dernier(ligneTests, /(\d+)\s+failed/g) ?? 0 };
  }
  // pytest : « ==== 3 failed, 10 passed in 0.52s ==== » (les erreurs de collecte comptent comme échecs)
  const lignePytest = [...s.matchAll(/^=+\s*(.*\d+\s+(?:passed|failed|errors?).*?)\s*=+\s*$/gm)].pop()?.[1];
  if (lignePytest) {
    const echecs = (dernier(lignePytest, /(\d+)\s+failed/g) ?? 0) + (dernier(lignePytest, /(\d+)\s+errors?/g) ?? 0);
    return { reussis: dernier(lignePytest, /(\d+)\s+passed/g) ?? 0, echoues: echecs };
  }
  // mocha : « 12 passing » / « 1 failing »
  const passing = dernier(s, /^\s*(\d+)\s+passing\b/gm);
  if (passing !== null) return { reussis: passing, echoues: dernier(s, /^\s*(\d+)\s+failing\b/gm) ?? 0 };
  return null;
}

/**
 * Les tests d'une mission sont-ils verts ? Au moins une commande de tests, la dernière a réussi et, si un bilan a été
 * lu, au moins un test passé et aucun échec (« # pass 0 / # fail 0 » ne compte pas). @param {Test[]} tests
 */
export function testsVerts(tests) {
  if (!tests.length) return false;
  return testVert(tests[tests.length - 1]);
}

/** @param {Test} t */
export function testVert(t) {
  if (t.ok !== true) return false;
  if (t.reussis === null && t.echoues === null) return true;
  return (t.reussis ?? 0) > 0 && (t.echoues ?? 0) === 0;
}

const OUTILS_MODIF = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);

/** @param {string} texte */
const nbLignes = (texte) => (texte === '' ? 0 : texte.replace(/\r?\n$/, '').split('\n').length); // saut final : pas une ligne de plus

/** Suit un tour en cours et rend son rapport à la fin. */
export class SuiviMission {
  /**
   * @param {{texte: string, debut?: number|null, projet?: string|null, sessionId?: string|null, passe?: boolean, id?: string}} o
   */
  constructor(o) {
    this.id = o.id ?? `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    this.objectif = objectifDe(o.texte);
    this.debut = o.debut ?? null;
    this.dernierInstant = o.debut ?? null;
    this.projet = o.projet ?? null;
    this.sessionId = o.sessionId ?? null;
    this.passe = !!o.passe;
    this.actions = 0;
    this.sousAgents = 0;
    /** @type {Map<string, FichierLu>} */ this.lus = new Map();
    /** @type {Map<string, FichierModifie>} */ this.modifies = new Map();
    /** @type {Commande[]} */ this.commandes = [];
    /** @type {Test[]} */ this.tests = [];
    this.autorisations = { demandees: 0, accordees: 0, refusees: 0, refusDestructifs: 0, auto: 0 };
    /** demandes en attente (ids) et début de la période d'attente en cours */
    /** @type {Set<string>} */ this.attentes = new Set();
    /** @type {number|null} */ this.debutAttente = null;
    this.attenteMs = 0;
    /** outil en cours, par id : nom, entrée, commande/test associés */
    /** @type {Map<string, {nom: string, entree: any, commande?: Commande, test?: Test}>} */
    this.enCours = new Map();
  }

  /** Un événement du tour. `instant` : date (ms) de l'événement, si connue. @param {EvenementUI} e @param {number|null} [instant] */
  evenement(e, instant = null) {
    if (instant !== null && Number.isFinite(instant)) {
      if (this.debut === null) this.debut = instant;
      this.dernierInstant = instant;
    }
    if (!e || typeof e !== 'object') return;
    if (e.type === 'outil') this.#outil(e);
    else if (e.type === 'resultat-outil') this.#resultat(e);
  }

  /** @param {Extract<EvenementUI, {type: 'outil'}>} e */
  #outil(e) {
    this.actions++;
    const nom = String(e.nom ?? '');
    const entree = e.entree && typeof e.entree === 'object' ? e.entree : {};
    const suivi = { nom, entree };
    const genre = genreOutil(nom);
    if (genre === 'agent') this.sousAgents++;
    else if (genre === 'lecture' && typeof entree.file_path === 'string' && this.lus.size < LISTE_MAX) {
      this.lus.set(entree.file_path.toLowerCase(), { chemin: entree.file_path, nom: nomFichier(entree.file_path) });
    } else if (genre === 'commande' && typeof entree.command === 'string') {
      const commande = entree.command.length > COMMANDE_MAX ? `${entree.command.slice(0, COMMANDE_MAX)}…` : entree.command;
      if (this.commandes.length < LISTE_MAX) {
        /** @type {Commande} */ const c = { commande, ok: null };
        this.commandes.push(c);
        Object.assign(suivi, { commande: c });
      }
      if (estCommandeTest(entree.command) && this.tests.length < LISTE_MAX) {
        /** @type {Test} */ const t = { commande, ok: null, reussis: null, echoues: null };
        this.tests.push(t);
        Object.assign(suivi, { test: t });
      }
    }
    if (typeof e.id === 'string') this.enCours.set(e.id, suivi);
  }

  /** @param {Extract<EvenementUI, {type: 'resultat-outil'}>} e */
  #resultat(e) {
    const suivi = this.enCours.get(e.id);
    if (!suivi) return;
    this.enCours.delete(e.id);
    if (suivi.commande) suivi.commande.ok = !!e.ok;
    if (suivi.test) {
      suivi.test.ok = !!e.ok;
      // Bilan lu sur la sortie complète par traduire() (la sortie reçue ici est tronquée au début).
      const compte = e.tests ?? analyserTests(e.sortie);
      if (compte) { suivi.test.reussis = compte.reussis; suivi.test.echoues = compte.echoues; }
    }
    if (!OUTILS_MODIF.has(suivi.nom) || !e.ok) return;
    const chemin = String(suivi.entree.file_path ?? suivi.entree.notebook_path ?? '');
    if (!chemin) return;
    let ajouts = 0;
    let retraits = 0;
    if (e.diff && Array.isArray(e.diff.lignes)) {
      for (const l of e.diff.lignes) { if (l.genre === '+') ajouts++; else if (l.genre === '-') retraits++; }
    } else if (typeof suivi.entree.content === 'string') ajouts = nbLignes(suivi.entree.content);
    else if (Array.isArray(suivi.entree.edits)) { // MultiEdit sans diff : somme de ses remplacements
      for (const m of suivi.entree.edits) {
        ajouts += nbLignes(String(m?.new_string ?? ''));
        retraits += nbLignes(String(m?.old_string ?? ''));
      }
    }
    else if (typeof suivi.entree.new_string === 'string') {
      ajouts = nbLignes(suivi.entree.new_string);
      retraits = nbLignes(String(suivi.entree.old_string ?? ''));
    }
    const cle = chemin.toLowerCase();
    const deja = this.modifies.get(cle);
    if (deja) { deja.ajouts += ajouts; deja.retraits += retraits; }
    else if (this.modifies.size < LISTE_MAX) this.modifies.set(cle, { chemin, nom: nomFichier(chemin), ajouts, retraits });
  }

  /**
   * Une autorisation demandée : l'attente de votre réponse ne compte pas dans la durée de la mission.
   * @param {string} [id] @param {number|null} [instant]
   */
  demande(id, instant = null) {
    this.autorisations.demandees++;
    if (id && instant !== null) {
      if (this.attentes.size === 0) this.debutAttente = instant;
      this.attentes.add(id);
    }
  }

  /** Fin d'une attente (réponse, annulation, refus général). @param {string} [id] @param {number|null} [instant] */
  finAttente(id, instant = null) {
    if (!id || !this.attentes.delete(id) || instant === null) return;
    if (this.attentes.size === 0 && this.debutAttente !== null) {
      this.attenteMs += Math.max(0, instant - this.debutAttente);
      this.debutAttente = null;
    }
  }

  /** Autorisée sans carte (commande sûre, page web, règle du projet) : comptée à part, jamais « demandée ». @param {string} [_raison] */
  auto(_raison) {
    this.autorisations.auto++;
  }

  /** Votre réponse à une autorisation. @param {{outil: string, entree: any}} demande @param {'une-fois'|'toujours'|'projet'|'non'} choix */
  decision(demande, choix) {
    if (choix === 'non') {
      this.autorisations.refusees++;
      const commande = demande?.entree?.command;
      if ((demande?.outil === 'Bash' || demande?.outil === 'PowerShell') && commandeDestructrice(commande)) this.autorisations.refusDestructifs++;
    } else this.autorisations.accordees++;
  }

  /**
   * Fin du tour. @param {{fin?: number|null, ok?: boolean|null, erreur?: string|null}} [o]
   * `ok` null (tour relu dans une transcription, sans fin connue) : résultat « inconnu ».
   * @returns {Rapport}
   */
  terminer(o = {}) {
    const fin = o.fin ?? this.dernierInstant;
    if (this.debutAttente !== null && fin !== null && fin !== undefined) { // demande encore ouverte à la fin du tour
      this.attenteMs += Math.max(0, fin - this.debutAttente);
      this.debutAttente = null;
      this.attentes.clear();
    }
    /** @type {Resultat} */
    let resultat = 'inconnu';
    if (o.ok === true) resultat = 'reussie';
    else if (o.ok === false) resultat = o.erreur === 'Arrêté' ? 'arretee' : 'echouee';
    const modifies = [...this.modifies.values()];
    return {
      id: this.id,
      objectif: this.objectif,
      debut: this.debut !== null ? new Date(this.debut).toISOString() : null,
      fin: fin !== null && fin !== undefined ? new Date(fin).toISOString() : null,
      dureeMs: this.debut !== null && fin !== null && fin !== undefined ? Math.max(0, fin - this.debut - this.attenteMs) : null,
      attenteMs: this.attenteMs,
      passe: this.passe,
      resultat,
      erreur: resultat === 'echouee' ? String(o.erreur ?? '').slice(0, 300) || null : null,
      actions: this.actions,
      sousAgents: this.sousAgents,
      lus: [...this.lus.values()],
      modifies,
      ajouts: modifies.reduce((s, f) => s + f.ajouts, 0),
      retraits: modifies.reduce((s, f) => s + f.retraits, 0),
      commandes: this.commandes,
      tests: this.tests,
      autorisations: { ...this.autorisations },
      xp: null,
      detailXp: [],
      plafonne: false,
      projet: this.projet,
      sessionId: this.sessionId,
    };
  }
}

/**
 * Rapports des tours relus dans une transcription (événements `passe`) : un tour va d'un message de l'utilisateur
 * au suivant. Rend la liste des événements avec un événement `rapport` (passe) inséré à la fin de chaque tour.
 * `dates[i]` : instant (ms) de `evenements[i]`, ou null.
 * @param {any[]} evenements @param {(number|null)[]} dates @param {{projet?: string|null, sessionId?: string|null}} [o]
 * @returns {any[]}
 */
export function insererRapportsPasses(evenements, dates, o = {}) {
  /** @type {any[]} */
  const sortie = [];
  /** @type {SuiviMission|null} */
  let suivi = null;
  let n = 0;
  const clore = () => {
    if (!suivi) return;
    const rapport = suivi.terminer({ ok: null });
    if (rapport.actions > 0) sortie.push({ type: 'rapport', rapport, passe: true }); // une simple question : pas de carte
    suivi = null;
  };
  evenements.forEach((e, i) => {
    const instant = dates[i] ?? null;
    if (e?.type === 'utilisateur') {
      clore();
      suivi = new SuiviMission({ texte: e.texte, debut: instant, projet: o.projet, sessionId: o.sessionId, passe: true, id: `passe-${n++}` });
    } else suivi?.evenement(e, instant);
    sortie.push(e);
  });
  clore();
  return sortie;
}
