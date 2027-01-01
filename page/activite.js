// @ts-check
// Panneau « Ce que fait Claude » : chaque action en français simple, avec son type (badge), son état
// (en cours / ✓ / ✗ / interrompu) et, en Normal ou Détaillé, une carte repliable (entrée complète, sortie, diff).
// Trois niveaux : Résumé (une phrase par action, actions semblables regroupées), Normal, Détaillé (tout ouvert).
// Texte toujours en textContent ; seul le HTML de rendreDiff (échappé) passe par innerHTML.

import { rendreDiff, resumeDiff, compterDiff, compterGroupe } from './diff.js';
import { CacheNoeuds, lignesResume, placerEnfants } from './rendu-incremental.js';
import { texteEntree } from './autorisation.js';
import { icone, ICONES_GENRE } from './icones.js';
import {
  genreOutil, phraseAction, texteDe, precisionAction, grouperResume, phraseGroupe, detailGroupe,
  pluriel, LIBELLES_GENRE, estCommandeTest,
} from './textes-actions.js';

/** @typedef {{type: 'outil', id: string, parent: string|null, nom: string, resume: string, entree: any}} EvOutil */
/** @typedef {{type: 'resultat-outil', id: string, parent: string|null, ok: boolean, sortie: string, diff: any}} EvResultat */
/**
 * @typedef {Object} ActionUI
 * @property {string} id
 * @property {string|null} parent
 * @property {string} nom
 * @property {any} entree
 * @property {'cours'|'ok'|'ko'|'arret'} statut
 * @property {string} sortie
 * @property {import('./diff.js').DiffUI|null} diff
 * @property {ActionUI[]} enfants
 * @property {number} version incrémentée à chaque changement (rendu incrémental)
 */
/** @typedef {'resume'|'normal'|'detaille'} Detail */

/** Badge des actions autorisées sans carte (raison envoyée par le serveur). @type {Record<string, string>} */
export const LIBELLES_AUTO = {
  lecture: 'autorisé automatiquement · lecture',
  tests: 'autorisé automatiquement · tests',
  recherche: 'autorisé automatiquement · recherche web',
  web: 'autorisé automatiquement · page web',
  'regle-projet': 'autorisé automatiquement · règle du projet',
  'commande-sure': 'autorisé automatiquement · commande sûre', // conversations du 30/12/2026 (première version)
};

/** @param {string|undefined} raison */
function badgeAuto(raison) {
  const texte = raison ? LIBELLES_AUTO[raison] : undefined;
  if (!texte) return null;
  const b = el('span', 'badge-auto', texte);
  b.title = raison === 'regle-projet' ? 'Règle « Toujours pour ce projet » (Personnaliser > Autorisations)'
    : 'Réglage de Personnaliser > Autorisations';
  return b;
}

/** @param {string} tag @param {string} [cls] @param {string} [texte] */
function el(tag, cls, texte) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texte !== undefined) e.textContent = texte;
  return e;
}

/** Phrase en nœuds : texte simple et <code>. @param {import('./textes-actions.js').Morceau[]} morceaux @param {string} cls */
function phraseEl(morceaux, cls) {
  const p = el('span', cls);
  for (const m of morceaux) p.append(m.code ? el('code', '', m.texte) : document.createTextNode(m.texte));
  return p;
}

/** @param {ActionUI['statut']} s */
function statutEl(s) {
  const [cls, nom, titre] = s === 'ok' ? ['statut-ok', 'check', 'Réussi'] : s === 'ko' ? ['statut-ko', 'x', 'Échec']
    : s === 'arret' ? ['statut-arret', 'square', 'Interrompu'] : ['statut-cours', 'loader', 'En cours'];
  const e = el('span', `statut ${cls}`);
  e.title = titre;
  e.setAttribute('role', 'img');
  e.setAttribute('aria-label', titre);
  e.append(icone(nom));
  return e;
}

/** @param {string} genre */
function tuile(genre) {
  const t = el('span', 'res-icone');
  t.append(icone(ICONES_GENRE[genre] ?? 'wrench'));
  return t;
}

/** Première ligne non vide d'une sortie, coupée. @param {string} s */
function premiereLigne(s) {
  const l = String(s ?? '').split('\n').map((x) => x.trim()).find(Boolean) ?? '';
  return l.length > 120 ? `${l.slice(0, 120)}…` : l;
}

/** @param {{plus: number, moins: number}} c */
function plusMoins(c) {
  const s = el('span', 'plus-moins');
  s.append(el('span', 'p', `+${c.plus}`), document.createTextNode(' '), el('span', 'm', `−${c.moins}`));
  return s;
}

export class VueActivite {
  /**
   * @param {HTMLElement} racine liste des actions @param {HTMLElement} compte ligne « N actions · … »
   * @param {() => string|null} [projet] dossier du projet (chemins affichés relatifs à lui)
   */
  constructor(racine, compte, projet = () => null) {
    this.projet = projet;
    this.racine = racine;
    this.compte = compte;
    /** @type {Detail} */
    this.detail = 'resume';
    /** @type {ActionUI[]} actions de premier niveau */
    this.actions = [];
    /** @type {Map<string, ActionUI>} */
    this.index = new Map();
    /** @type {Map<string, string>} actions autorisées sans carte : id de l'outil → raison */
    this.autos = new Map();
    /** @type {Set<string>} cartes ouvertes / fermées à la main (Normal) */
    this.ouvertes = new Set();
    this.fermees = new Set();
    /** @type {Set<string>} clés déjà affichées (pas d'animation d'entrée la seconde fois) */
    this.dejaVus = new Set();
    this.prevu = false;
    /** @type {CacheNoeuds<HTMLElement>} lignes du Résumé, par clé de groupe */
    this.lignes = new CacheNoeuds();
    /** @type {CacheNoeuds<HTMLElement>} cartes (Normal / Détaillé), par id d'action */
    this.cartes = new CacheNoeuds();
    /** @type {Map<string, HTMLElement>} conteneurs des sous-actions, par id d'action */
    this.boitesEnfants = new Map();
    /** @type {WeakMap<object, string>} HTML de chaque diff, calculé une fois */
    this.htmlDiffs = new WeakMap();
    /** @type {Detail|null} niveau du dernier rendu (un changement de niveau reconstruit tout) */
    this.detailRendu = null;
    /** @type {(() => void)|null} appelé après chaque rendu (onglet « Sortie », compteurs) */
    this.surRendu = null;
    /** @type {{ids: Set<string>, libelle: string}|null} filtre posé par l'hologramme (actions sur un fichier) */
    this.filtre = null;
    this.bandeauFiltre = el('div', 'filtre-activite');
    this.bandeauFiltre.hidden = true;
    racine.before(this.bandeauFiltre);
    racine.addEventListener('click', (ev) => {
      const tete = /** @type {HTMLElement} */ (ev.target)?.closest?.('.carte-tete');
      if (!tete || this.detail === 'detaille') return;
      const id = /** @type {HTMLElement} */ (tete.parentElement).dataset.id ?? '';
      const action = this.index.get(id);
      if (!action) return;
      if (this.#ouverte(action)) { this.ouvertes.delete(id); this.fermees.add(id); } else { this.fermees.delete(id); this.ouvertes.add(id); }
      this.rendre();
      /** @type {HTMLElement|null} */ (this.racine.querySelector(`.carte[data-id="${CSS.escape(id)}"] > .carte-tete`))?.focus();
    });
    this.rendre();
  }

  vider() {
    if (this.filtre) { this.filtre = null; this.bandeauFiltre.hidden = true; this.bandeauFiltre.replaceChildren(); }
    this.actions = [];
    this.index.clear();
    this.autos.clear();
    this.ouvertes.clear();
    this.fermees.clear();
    this.dejaVus.clear();
    this.#oublierNoeuds();
    this.rendre();
  }

  /** @param {Detail} d */
  poserDetail(d) { this.detail = d; this.rendre(); }

  /**
   * Ne montre que les actions dont l'id est dans `ids` (ou qui en contiennent une) ; null retire le filtre.
   * @param {Iterable<string>|null} ids @param {string} [libelle] ce qui est filtré (« src/app.js »)
   */
  filtrer(ids, libelle = '') {
    this.filtre = ids ? { ids: new Set(ids), libelle } : null;
    this.bandeauFiltre.hidden = !this.filtre;
    if (this.filtre) {
      const retirer = /** @type {HTMLButtonElement} */ (el('button', 'filtre-retirer', 'Retirer le filtre'));
      retirer.type = 'button';
      retirer.addEventListener('click', () => this.filtrer(null));
      const t = el('span', 'filtre-texte');
      t.append(document.createTextNode('Filtré : '), el('code', '', libelle || 'sélection'));
      this.bandeauFiltre.replaceChildren(icone('layers'), t, retirer);
    } else this.bandeauFiltre.replaceChildren();
    this.#oublierNoeuds();
    this.racine.replaceChildren();
    this.rendre();
  }

  /** Actions visibles (filtre de l'hologramme). @returns {ActionUI[]} */
  #visibles() {
    const f = this.filtre;
    if (!f) return this.actions;
    /** @param {ActionUI} a @returns {boolean} */
    const garde = (a) => f.ids.has(a.id) || a.enfants.some(garde);
    return this.actions.filter(garde);
  }

  /** @param {EvOutil} e @returns {ActionUI|null} */
  outil(e) {
    if (this.index.has(e.id)) return null;
    /** @type {ActionUI} */
    const a = { id: String(e.id), parent: e.parent ?? null, nom: String(e.nom ?? '?'), entree: e.entree, statut: 'cours', sortie: '', diff: null, enfants: [], version: 0 };
    this.#ranger(a);
    this.#planifier();
    return a;
  }

  /** @param {ActionUI} a */
  #ranger(a) {
    const parent = a.parent ? this.index.get(a.parent) : undefined;
    (parent ? parent.enfants : this.actions).push(a);
    this.index.set(a.id, a);
  }

  /**
   * L'action a été autorisée sans carte (l'événement peut arriver avant ou après l'outil lui-même).
   * @param {string|null|undefined} idOutil @param {string} raison
   */
  autoriseAuto(idOutil, raison) {
    if (!idOutil || !LIBELLES_AUTO[raison]) return;
    this.autos.set(String(idOutil), raison);
    const a = this.index.get(String(idOutil));
    if (a) { a.version++; this.#planifier(); }
  }

  /** @param {EvResultat} e @returns {ActionUI} */
  resultat(e) {
    let a = this.index.get(String(e.id));
    // Résultat sans action (jamais vu l'outil) : on crée une action plutôt que de le perdre.
    if (!a) {
      a = { id: String(e.id), parent: e.parent ?? null, nom: 'Action', entree: {}, statut: 'cours', sortie: '', diff: null, enfants: [], version: 0 };
      this.#ranger(a);
    }
    a.statut = e.ok ? 'ok' : 'ko';
    a.sortie = typeof e.sortie === 'string' ? e.sortie : '';
    if (e.diff && Array.isArray(e.diff.lignes)) a.diff = e.diff;
    a.version++;
    this.#planifier();
    return a;
  }

  /** Actions restées sans résultat (conversation passée, interrompue) : plus « en cours ». */
  cloreAttente() {
    for (const a of this.index.values()) if (a.statut === 'cours') { a.statut = 'arret'; a.version++; }
    this.#planifier();
  }

  /** Phrase de l'action en cours la plus récente (pour « Claude travaille… »), ou null. */
  phraseEnCours() {
    const enCours = [...this.index.values()].filter((a) => a.statut === 'cours');
    const a = enCours[enCours.length - 1];
    return a ? texteDe(phraseAction(a, false)) : null;
  }

  #planifier() {
    if (this.prevu) return;
    this.prevu = true;
    requestAnimationFrame(() => { this.prevu = false; this.rendre(); });
  }

  /** @param {ActionUI} a */
  #ouverte(a) {
    if (this.detail === 'detaille') return true;
    if (this.ouvertes.has(a.id)) return true;
    if (this.fermees.has(a.id)) return false;
    return a.statut === 'ko' || (a.diff !== null && a.diff.lignes.length > 0); // échecs et diffs se montrent d'eux-mêmes
  }

  /** @param {string} cle */
  #neuf(cle) {
    return !this.dejaVus.has(cle) && document.documentElement.classList.contains('anime-pret') ? ' nouveau' : '';
  }

  rendre() {
    this.surRendu?.();
    const tout = [...this.index.values()];
    const enCours = tout.filter((a) => a.statut === 'cours').length;
    const echecs = tout.filter((a) => a.statut === 'ko').length;
    this.compte.textContent = !tout.length ? 'Rien pour l’instant'
      : `${pluriel(tout.length, 'action', 'actions')} · ${enCours ? `${enCours} en cours` : echecs ? pluriel(echecs, 'échec', 'échecs') : 'tout a réussi'}`;
    const visibles = this.#visibles();
    if (!visibles.length) {
      const vide = el('div', 'actions-vide');
      vide.append(icone('layers'), el('p', '', this.filtre && this.actions.length ? 'Aucune action de ce tour sur ce fichier.'
        : 'Les lectures, commandes et modifications de Claude apparaîtront ici, en français simple.'));
      this.#oublierNoeuds();
      this.racine.replaceChildren(vide);
      return;
    }
    if (this.detailRendu !== this.detail) { this.#oublierNoeuds(); this.racine.replaceChildren(); this.detailRendu = this.detail; }
    const enBas = this.racine.scrollHeight - this.racine.scrollTop - this.racine.clientHeight < 80;
    // Seuls les nœuds nouveaux ou changés sont fabriqués ; les autres (sélection, défilement, focus) restent.
    const noeuds = this.detail === 'resume' ? this.#resume(visibles) : this.#cartes(visibles);
    placerEnfants(this.racine, noeuds);
    for (const e of this.racine.querySelectorAll('[data-cle]')) this.dejaVus.add(/** @type {HTMLElement} */ (e).dataset.cle ?? '');
    if (enBas || enCours) this.racine.scrollTop = this.racine.scrollHeight;
  }

  #oublierNoeuds() {
    this.lignes.vider();
    this.cartes.vider();
    this.boitesEnfants.clear();
    this.detailRendu = null;
  }

  /**
   * Remplace un nœud affiché par sa nouvelle version ; le focus clavier suit (même carte).
   * @param {HTMLElement} ancien @param {HTMLElement} neuf
   */
  #remplacer(ancien, neuf) {
    if (!ancien.isConnected) return;
    const avaitFocus = ancien.contains(document.activeElement);
    ancien.replaceWith(neuf);
    if (avaitFocus) /** @type {HTMLElement|null} */ (neuf.querySelector('.carte-tete') ?? neuf).focus?.();
  }

  // ───────── Résumé ─────────

  /** @param {ActionUI[]} actions @returns {HTMLElement[]} */
  #resume(actions) {
    const groupes = grouperResume(actions);
    const lignes = lignesResume(groupes);
    this.lignes.garderSeulement(new Set(lignes.map((l) => l.cle)));
    return groupes.map((g, i) => this.lignes.prendre(lignes[i].cle, lignes[i].sig, () => this.#ligneGroupe(g),
      (ancien, neuf) => this.#remplacer(ancien, neuf)));
  }

  /** @param {{genre: string, actions: ActionUI[]}} g @returns {HTMLElement} */
  #ligneGroupe(g) {
    if (g.actions.length > 1) {
      const cle = `g-${g.actions[0].id}`;
      const ligne = el('div', `res-ligne k-${g.genre}${this.#neuf(cle)}`);
      ligne.dataset.cle = cle;
      const texte = el('div', 'res-texte');
      const phrase = el('div', 'res-phrase', phraseGroupe(g.genre, g.actions.length));
      // « J'ai modifié 3 fichiers +12 −4 » : total des lignes changées du groupe.
      const total = g.genre === 'modif' ? compterGroupe(g.actions) : null;
      if (total) phrase.append(document.createTextNode(' '), plusMoins(total));
      const nbAuto = g.actions.filter((x) => this.autos.has(x.id)).length;
      if (nbAuto) {
        const b = el('span', 'badge-auto', `${nbAuto === g.actions.length ? 'toutes' : nbAuto} autorisée${nbAuto > 1 ? 's' : ''} automatiquement`);
        b.title = 'Commandes sûres, pages web ou règles du projet (Personnaliser > Autorisations)';
        phrase.append(b);
      }
      texte.append(phrase, el('div', 'res-sous', detailGroupe(g.actions)));
      ligne.append(tuile(g.genre), texte, statutEl('ok'));
      return ligne;
    }
    return this.#ligneResume(g.actions[0]);
  }

  /** @param {ActionUI} a @returns {HTMLElement} */
  #ligneResume(a) {
    const genre = genreOutil(a.nom);
    const cle = `r-${a.id}`;
    const ligne = el('div', `res-ligne k-${genre}${this.#neuf(cle)}`);
    ligne.dataset.cle = cle;
    const texte = el('div', 'res-texte');
    const phrase = el('div', 'res-phrase');
    phrase.append(phraseEl(phraseAction(a, a.statut === 'ok' || a.statut === 'ko'), ''));
    if (a.statut === 'arret') phrase.append(document.createTextNode(' '), el('span', 'res-sous', '(interrompu)'));
    const auto = badgeAuto(this.autos.get(a.id));
    if (auto) phrase.append(auto);
    texte.append(phrase);
    const sous = this.#precision(a);
    if (sous) texte.append(el('div', 'res-sous', sous));
    if (a.enfants.length) {
      const enfants = el('div', 'res-enfants');
      for (const e of a.enfants) enfants.append(this.#ligneResume(e));
      texte.append(enfants);
    }
    ligne.append(tuile(genre), texte, statutEl(a.statut));
    return ligne;
  }

  /** Ligne secondaire : diff résumé, échec, dossier. @param {ActionUI} a */
  #precision(a) {
    if (a.statut === 'ko') return `Échec${premiereLigne(a.sortie) ? ` : ${premiereLigne(a.sortie)}` : ''}`;
    if (a.diff) return resumeDiff(a.diff);
    if (a.statut === 'ok' && genreOutil(a.nom) === 'commande' && estCommandeTest(a.entree?.command)) return 'Tests réussis';
    return precisionAction(a, this.projet());
  }

  // ───────── Cartes (Normal / Détaillé) ─────────

  /**
   * Cartes d'une liste d'actions, chacune suivie du conteneur de ses sous-actions (rendu lui aussi pièce par pièce).
   * @param {ActionUI[]} actions @returns {HTMLElement[]}
   */
  #cartes(actions) {
    return actions.flatMap((a) => {
      const ouverte = this.#ouverte(a);
      const carte = this.cartes.prendre(a.id, `${a.version}|${ouverte}|${a.enfants.length}`, () => this.#carte(a, ouverte),
        (ancien, neuf) => this.#remplacer(ancien, neuf));
      if (!a.enfants.length) return [carte];
      let boite = this.boitesEnfants.get(a.id);
      if (!boite) { boite = el('div', 'enfants'); this.boitesEnfants.set(a.id, boite); }
      placerEnfants(boite, this.#cartes(a.enfants));
      return [carte, boite];
    });
  }

  /** @param {ActionUI} a @param {boolean} ouverte @returns {HTMLElement} */
  #carte(a, ouverte) {
    const genre = genreOutil(a.nom);
    const cle = `c-${a.id}`;
    const carte = el('div', `carte k-${genre}${this.#neuf(cle)}`);
    carte.dataset.cle = cle;
    carte.dataset.id = a.id;
    carte.dataset.statut = a.statut;
    carte.dataset.ouverte = ouverte ? 'oui' : 'non';
    const tete = /** @type {HTMLButtonElement} */ (el('button', 'carte-tete'));
    tete.type = 'button';
    tete.setAttribute('aria-expanded', String(ouverte));
    const texte = el('span', 'carte-texte');
    texte.append(phraseEl(phraseAction(a, a.statut === 'ok' || a.statut === 'ko'), 'carte-titre'));
    const meta = el('span', 'carte-meta');
    meta.append(el('span', 'type', LIBELLES_GENRE[genre]));
    const info = this.#info(a);
    if (info) meta.append(typeof info === 'string' ? el('span', '', info) : info);
    const auto = badgeAuto(this.autos.get(a.id));
    if (auto) meta.append(auto);
    texte.append(meta);
    const chevron = el('span', 'chevron');
    chevron.append(icone('chevron-right'));
    tete.append(tuile(genre), texte, statutEl(a.statut), chevron);
    carte.append(tete);
    if (ouverte) carte.append(this.#corps(a));
    return carte;
  }

  /** @param {ActionUI} a @returns {string|HTMLElement} */
  #info(a) {
    if (a.statut === 'arret') return 'interrompu';
    if (a.diff) return plusMoins(compterDiff(a.diff));
    if (a.statut === 'ko') return 'échec';
    if (genreOutil(a.nom) === 'agent') return a.enfants.length ? pluriel(a.enfants.length, 'action', 'actions') : '';
    if (genreOutil(a.nom) === 'commande') return a.statut === 'ok' ? (estCommandeTest(a.entree?.command) ? 'tests réussis' : 'terminée') : 'en cours';
    return precisionAction(a, this.projet());
  }

  /** @param {ActionUI} a */
  #corps(a) {
    const corps = el('div', 'carte-corps');
    const genre = genreOutil(a.nom);
    const e = a.entree && typeof a.entree === 'object' ? a.entree : {};
    const bloc = (/** @type {string} */ etiquette, /** @type {string} */ contenu) => {
      corps.append(el('div', 'etiquette', etiquette), el('pre', 'brut', contenu));
    };
    if (a.diff) {
      const r = el('div', 'resume-diff');
      const phrase = resumeDiff(a.diff);
      r.append(document.createTextNode(phrase.charAt(0).toUpperCase() + phrase.slice(1) + ' '), plusMoins(compterDiff(a.diff)));
      const boite = el('div');
      let html = this.htmlDiffs.get(a.diff);
      if (html === undefined) { html = rendreDiff(a.diff); this.htmlDiffs.set(a.diff, html); }
      boite.innerHTML = html; // rendreDiff échappe tout le texte ; calculé une fois par diff
      corps.append(r, boite);
    } else if ((genre === 'lecture' || genre === 'modif') && typeof (e.file_path ?? e.notebook_path) === 'string') {
      bloc('Fichier', String(e.file_path ?? e.notebook_path));
    } else if (genre === 'agent') {
      corps.append(el('div', 'etiquette', 'Mission'), el('div', 'res-sous texte-libre', String(e.prompt ?? e.description ?? '')));
    } else {
      bloc(genre === 'commande' ? 'Commande' : genre === 'recherche' ? 'Recherche' : 'Entrée', texteEntree(a.nom, a.entree));
    }
    if (!a.diff && a.sortie) {
      if (genre === 'agent') corps.append(el('div', 'etiquette', 'Réponse du sous-agent'), el('div', 'res-sous texte-libre', a.sortie));
      else bloc(a.statut === 'ko' ? 'Erreur' : genre === 'commande' ? 'Sortie' : 'Résultat', a.sortie);
    } else if (a.diff && a.statut === 'ko' && a.sortie) {
      bloc('Erreur', a.sortie);
    }
    return corps;
  }
}
