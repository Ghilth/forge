// @ts-check
// Voix mains libres : automate (veille → écoute → compte à rebours → envoi/annulation), détecteur du mot d'éveil
// et règles des autorisations à la voix. Aucun accès au DOM, horloge injectable : testé dans Node.
// Règle de la spec : rien n'est envoyé en silence — la commande dictée est AFFICHÉE pendant tout le compte à rebours,
// annulable à la voix (« annule », « stop »), d'un clic ou par Échap ; « modifie » la garde dans la saisie.

import { detecterEveil, analyserIntention, finDeCommande, normaliser, distance } from './voix-intentions.js';

/**
 * Retire le mot d'éveil d'une transcription prise APRÈS l'éveil : « Forge » exact, ou un mot proche en tête
 * (« force », « forme » : le reconnaisseur libre l'entend parfois ainsi ; on sait déjà qu'il a été dit).
 * @param {string} t
 */
export function sansEveil(t) {
  const r = detecterEveil(t);
  if (r.eveil) return r.reste;
  const mots = r.reste.split(/\s+/).filter(Boolean);
  if (mots.length > 1 && distance(normaliser(mots[0]), 'forge') <= 1) return mots.slice(1).join(' ').replace(/^[\s,.;:!?…-]+/, '');
  return r.reste;
}

/** @typedef {'eteint'|'veille'|'ecoute'|'compte'} EtatVoix */
/**
 * @typedef {{type: 'etat', etat: EtatVoix} | {type: 'carillon'} | {type: 'partiel', texte: string}
 *   | {type: 'commande', intention: import('./voix-intentions.js').Intention}
 *   | {type: 'compte', texte: string, dureeMs: number} | {type: 'envoyer', texte: string}
 *   | {type: 'annule', texte: string} | {type: 'garder', texte: string} | {type: 'rien-entendu'} | {type: 'abandon'}
 *   | {type: 'confirmer', texte: string}} ActionVoix
 */

export const SILENCE_MS = 1200;
/** Phrase finie par « forge annule » (ou stop, laisse tomber) pendant l'écoute, après autre chose. */
const ABANDON = /\S forge (annule|annuler|stop|laisse tomber)$/; // jamais en tête : « Forge, annule le commit » est une demande
export const MAX_MS = 30000;
export const COMPTE_MS = 3000;
/** Temps laissé pour commencer à parler après « Forge » seul. */
export const ATTENTE_DEBUT_MS = 5000;
/** Après une phrase de FORGE, son écho peut encore arriver au micro. */
export const ECHO_MS = 3000;
/** Après une commande ou la fin du compte à rebours : la fin de la phrase ne réveille pas FORGE. */
export const CALME_MS = 1500;
/** FORGE caché : attente d'un « envoie » explicite après le compte à rebours. */
export const ATTENTE_CONFIRMATION_MS = 30000;

/**
 * Réglages du mot d'éveil. `confiance` : confiance Vosk minimale du mot « forge » ; `marge` : la phrase doit être
 * au moins `marge` fois plus forte que le bruit de la pièce (plancher mesuré en continu) ; `minimum` : niveau
 * absolu minimal (RMS). Pendant que FORGE ou la musique joue, la marge double : il faut parler plus fort qu'eux.
 */
export const NIVEAUX_EVEIL = Object.freeze({
  // Confiances mesurées au banc (voix Windows, « Forge » net en tête) : 0,81 à 0,83 ; les phrases sans le mot ne
  // mettent jamais « forge » en premier mot. Le seuil « basse » garde une marge sous ces valeurs.
  basse: { confiance: 0.78, marge: 6, minimum: 0.012 },
  normale: { confiance: 0.7, marge: 4, minimum: 0.008 },
  haute: { confiance: 0.6, marge: 3, minimum: 0.005 },
});
const PREFIXES = new Set(['he', 'eh', 'hey', 'ok', 'okay']);

/** @typedef {{pic?: number, plancher?: number, lecture?: boolean}} NiveauEnonce */
/** @typedef {{ok: boolean, raison: string, texte: string, conf: number|null}} DecisionEveil */

/**
 * Mot d'éveil, STRICT (retour d'essai réel : FORGE se réveillait à tout moment). Un énoncé commence après au moins
 * 0,7 s de silence (la porte d'énergie le découpe) ; « forge » doit en être le PREMIER mot (« hé / OK » permis
 * devant), la phrase assez forte par rapport au bruit de la pièce, et, au résultat final, la confiance Vosk du mot
 * au-dessus du seuil. Le partiel ne fait que proposer un candidat ; seul le final réveille.
 */
export class DetecteurEveil {
  /** @param {'basse'|'normale'|'haute'|number} [niveau] */
  constructor(niveau = 'basse') { this.regler(niveau); }
  /** @param {'basse'|'normale'|'haute'|number} niveau (nombre : ancien réglage 0 → 1) */
  regler(niveau) {
    const n = typeof niveau === 'number' ? (niveau >= 0.66 ? 'haute' : niveau >= 0.33 ? 'normale' : 'basse') : niveau;
    this.niveau = /** @type {'basse'|'normale'|'haute'} */ (n in NIVEAUX_EVEIL ? n : 'basse');
    this.seuils = NIVEAUX_EVEIL[this.niveau];
  }
  /** @param {string} texte */
  static contient(texte) { return /\bforge\b/.test(normaliser(texte)); }
  /** « forge » est le premier mot (après « hé », « OK »…). @param {string} texte */
  static enTete(texte) {
    const mots = normaliser(texte).split(' ').filter(Boolean);
    let i = 0;
    while (i < mots.length - 1 && PREFIXES.has(mots[i])) i++;
    return mots[i] === 'forge';
  }
  /** @param {NiveauEnonce} [n] @returns {string} raison du refus, '' si assez fort */
  #fort(n) {
    if (!n || n.pic === undefined) return '';
    const marge = this.seuils.marge * (n.lecture ? 2 : 1);
    if (n.pic < this.seuils.minimum) return 'trop faible';
    if (n.pic < marge * (n.plancher ?? 0)) return n.lecture ? 'pas plus fort que le son joué' : 'pas assez fort par rapport au bruit';
    return '';
  }
  /** Résultat partiel : candidat à vérifier (jamais un réveil seul). @param {string} texte @param {NiveauEnonce} [n] */
  candidat(texte, n) { return DetecteurEveil.enTete(texte) && !this.#fort(n); }
  /**
   * Résultat final (mots et confiances) : réveil ou refus motivé.
   * @param {{text?: string, result?: {word: string, conf: number}[]}} r @param {NiveauEnonce} [n]
   * @returns {DecisionEveil}
   */
  final(r, n) {
    const texte = String(r?.text ?? '').trim();
    const non = (/** @type {string} */ raison, /** @type {number|null} */ conf = null) => ({ ok: false, raison, texte, conf });
    if (!DetecteurEveil.contient(texte)) return non('pas de « forge »');
    if (!DetecteurEveil.enTete(texte)) return non('« forge » pas en premier mot');
    const mots = Array.isArray(r.result) ? r.result : [];
    const m = mots.find((x) => normaliser(x.word) === 'forge');
    if (!m) return non('confiance inconnue');
    const conf = Number(m.conf);
    if (!(conf >= this.seuils.confiance)) return non(`confiance ${conf.toFixed(2)} < ${this.seuils.confiance}`, conf);
    const faible = this.#fort(n);
    if (faible) return non(faible, conf);
    return { ok: true, raison: 'réveil', texte, conf };
  }
}

/**
 * Réponse à une carte d'autorisation donnée À LA VOIX. « Une fois » seulement pour le niveau « À vérifier » ;
 * pour une action irréversible, la voix ne peut que refuser ; « Toujours » ne se dit jamais.
 * @param {string|null} niveau 'lecture'|'verifier'|'attention' de la première carte en attente, null si aucune
 * @param {{type: string, portee?: string}} intention
 * @returns {{repondre: 'une-fois'|'non'|null, dire: string}}
 */
export function decisionVocale(niveau, intention) {
  if (!niveau) return { repondre: null, dire: 'Aucune demande en attente.' };
  if (intention.type === 'refuser') return { repondre: 'non', dire: 'Refusé.' };
  if (intention.type !== 'autoriser') return { repondre: null, dire: '' };
  if (intention.portee !== 'une-fois') return { repondre: null, dire: 'Toujours se choisit d’un clic, jamais à la voix.' };
  if (niveau === 'verifier') return { repondre: 'une-fois', dire: 'Autorisé une fois.' };
  if (niveau === 'attention') return { repondre: null, dire: 'Pour une action irréversible, cliquez sur Une fois.' };
  return { repondre: null, dire: 'Cette demande se valide d’un clic.' };
}

export class AutomateVoix {
  /**
   * @param {{agir: (a: ActionVoix) => void, univers?: () => {id: string, nom: string}[], cache?: () => boolean,
   *   horloge?: {maintenant: () => number, plusTard: (f: () => void, ms: number) => any, annuler: (id: any) => void},
   *   silenceMs?: number, maxMs?: number, compteMs?: number,
   *   verifier?: (texte: string) => Promise<import('./voix-intentions.js').Intention|null>|null}} o
   * verifier : réécoute une phrase courte avec la grammaire des commandes (null : pas de vérification)
   */
  constructor(o) {
    this.o = o;
    this.h = o.horloge ?? { maintenant: () => Date.now(), plusTard: (f, ms) => setTimeout(f, ms), annuler: (id) => clearTimeout(id) };
    this.silenceMs = o.silenceMs ?? SILENCE_MS;
    this.maxMs = o.maxMs ?? MAX_MS;
    this.compteMs = o.compteMs ?? COMPTE_MS;
    /** @type {EtatVoix} */ this.etat = 'eteint';
    this.parle = false;
    this.finParole = -Infinity;
    this.finTour = -Infinity;
    this.verification = false;
    /** morceaux définitifs de la commande en cours, et partie provisoire */ this.morceaux = /** @type {string[]} */ ([]);
    this.provisoire = '';
    this.texteCompte = '';
    /** @type {Record<string, any>} */ this.minuteurs = {};
  }

  /** @param {ActionVoix} a */
  #agir(a) { this.o.agir(a); }
  /** @param {EtatVoix} e */
  #poser(e) { if (this.etat === e) return; this.etat = e; this.#agir({ type: 'etat', etat: e }); }
  /** @param {string} nom @param {() => void} f @param {number} ms */
  #minuter(nom, f, ms) { this.#arreterMinuteur(nom); this.minuteurs[nom] = this.h.plusTard(() => { delete this.minuteurs[nom]; f(); }, ms); }
  /** @param {string} nom */
  #arreterMinuteur(nom) { if (nom in this.minuteurs) { this.h.annuler(this.minuteurs[nom]); delete this.minuteurs[nom]; } }
  #toutArreter() { for (const n of Object.keys(this.minuteurs)) this.#arreterMinuteur(n); }

  allumer() { if (this.etat === 'eteint') this.#poser('veille'); }
  /** Mode mains libres coupé (ou micro perdu) : une commande en compte à rebours reste dans la saisie, sans partir. */
  eteindre() {
    const compte = this.etat === 'compte' ? this.texteCompte : '';
    this.#toutArreter();
    this.verification = false;
    this.morceaux = []; this.provisoire = '';
    this.#poser('eteint');
    if (compte) this.#agir({ type: 'garder', texte: compte });
  }

  /** FORGE parle (voix de l'assistant) : le mot d'éveil est ignoré pendant la phrase et juste après (écho). @param {boolean} oui */
  tts(oui) { this.parle = oui; if (!oui) this.finParole = this.h.maintenant(); }
  /** Écho de FORGE, ou fin d'une phrase de l'utilisateur qui vient d'être traitée (« Forge, annule » encore au micro). */
  /** La voix de FORGE, ou son écho (3 s), peut être dans le micro. */
  get echoVoix() { return this.parle || this.h.maintenant() - this.finParole < ECHO_MS; }
  get echo() { return this.parle || this.h.maintenant() - this.finParole < ECHO_MS || this.h.maintenant() - this.finTour < CALME_MS; }

  /** Le mot d'éveil a été entendu (détecteur). @returns {boolean} pris en compte */
  /** @param {boolean} [force] raccourci clavier : pas de garde anti-écho (geste volontaire) */
  eveil(force = false) {
    if (this.etat !== 'veille' || (!force && this.echo)) return false;
    this.morceaux = []; this.provisoire = '';
    this.#poser('ecoute');
    this.#agir({ type: 'carillon' });
    this.#minuter('max', () => this.terminer(), this.maxMs);
    this.#minuter('silence', () => this.terminer(), ATTENTE_DEBUT_MS);
    return true;
  }

  /** Texte de la commande en cours (sans le mot d'éveil). */
  get texte() {
    return sansEveil([...this.morceaux, this.provisoire].filter(Boolean).join(' '));
  }

  /** Résultat provisoire du reconnaisseur libre. @param {string} texte */
  partiel(texte) {
    if (this.etat !== 'ecoute' || this.parle) return;
    const avant = this.texte;
    this.provisoire = String(texte ?? '').trim();
    this.#nouveauTexte(avant);
  }

  /** Morceau définitif du reconnaisseur libre. @param {string} texte */
  final(texte) {
    if (this.etat !== 'ecoute' || this.parle) return;
    const avant = this.texte;
    const t = String(texte ?? '').trim();
    if (t) this.morceaux.push(t);
    this.provisoire = '';
    this.#nouveauTexte(avant);
  }

  /** @param {string} avant */
  #nouveauTexte(avant) {
    const t = this.texte;
    // « …, Forge, annule » dit pendant l'écoute (avant le compte à rebours) : on abandonne la commande.
    // Testé avant la comparaison : le définitif répète souvent mot pour mot le dernier provisoire.
    if (ABANDON.test(normaliser(this.morceaux.join(' ')))) { // morceaux définitifs seulement
      this.#toutArreter();
      this.morceaux = []; this.provisoire = '';
      this.finTour = this.h.maintenant();
      this.#poser('veille');
      this.#agir({ type: 'abandon' });
      return;
    }
    if (t === avant) return;
    this.#agir({ type: 'partiel', texte: t });
    if (finDeCommande(t)) { this.terminer(); return; }
    if (t) this.#minuter('silence', () => this.terminer(), this.silenceMs); // 1,2 s sans mot nouveau : fini
  }

  /** De la voix est entendue (énergie du micro) : le silence de fin repart de zéro si la commande a commencé. */
  voix() {
    if (this.etat !== 'ecoute' || this.verification || !this.texte) return;
    this.#minuter('silence', () => this.terminer(), this.silenceMs);
  }

  /** Fin de la commande (silence, « c'est tout », 30 s) : comprise ici, puis exécutée ou mise en compte à rebours. */
  terminer() {
    if (this.etat !== 'ecoute' || this.verification) return;
    this.#toutArreter();
    const texte = this.texte;
    const toutFinal = !this.provisoire;
    this.morceaux = []; this.provisoire = '';
    let libre = analyserIntention(texte, { univers: this.o.univers?.() ?? [] });
    // Autoriser une action à la voix : seulement sur des résultats définitifs qui disent vraiment « autorise »,
    // « accepte » ou « valide » (revue de sécurité : un mot mal entendu ne doit jamais approuver).
    if (libre.type === 'autoriser' && !(toutFinal && /autoris|accept|valid/.test(normaliser(texte)))) libre = { type: 'vide' };
    // Phrase courte non comprise comme commande (« arras t'es ») : on la fait réentendre par la grammaire des
    // commandes, sur le même son. Une commande entière (sans mot inconnu) l'emporte ; sinon, la dictée reste.
    const verif = (libre.type === 'dictee' || libre.type === 'vide') ? this.o.verifier?.(texte) : null;
    if (verif && typeof verif.then === 'function') {
      this.verification = true;
      verif.then((i) => i, () => null).then((i) => {
        this.verification = false;
        if (this.etat === 'ecoute') this.#conclure(i ?? libre);
      });
      return;
    }
    this.#conclure(verif ?? libre);
  }

  /** @param {import('./voix-intentions.js').Intention} intention */
  #conclure(intention) {
    this.finTour = this.h.maintenant();
    if (intention.type === 'vide') { this.#poser('veille'); this.#agir({ type: 'rien-entendu' }); return; }
    if (intention.type !== 'dictee') { this.#poser('veille'); this.#agir({ type: 'commande', intention }); return; }
    this.texteCompte = intention.texte;
    this.#poser('compte');
    this.#agir({ type: 'compte', texte: intention.texte, dureeMs: this.compteMs });
    this.#minuter('compte', () => this.#finDuDecompte(), this.compteMs);
  }

  /**
   * Fin des 3 s : envoi, sauf si FORGE est caché (personne ne voit le compte à rebours) : alors on attend un
   * « envoie » dit explicitement (30 s au plus, puis le texte reste dans la saisie, rien ne part).
   */
  #finDuDecompte() {
    if (!this.o.cache?.()) { this.envoyer(); return; }
    this.attenteConfirmation = true;
    this.#agir({ type: 'confirmer', texte: this.texteCompte });
    this.#minuter('compte', () => this.garder(), ATTENTE_CONFIRMATION_MS);
  }

  /**
   * Phrase entendue pendant le compte à rebours (reconnaisseur de contrôle). Annuler / modifier : tolérant (provisoire,
   * mots inconnus autour, « non » au milieu) ; envoyer : résultat FINAL et sans mot inconnu seulement.
   * @param {string} texte @param {{final?: boolean}} [o]
   */
  controle(texte, o = {}) {
    if (this.etat !== 'compte' || this.echoVoix) return; // la voix de FORGE ne commande rien
    const brut = String(texte ?? '');
    const inconnu = /\[unk\]/.test(brut);
    const propre = sansEveil(brut.replace(/\[unk\]/g, ' ').replace(/\s+/g, ' ').trim());
    // Chaque mot de contrôle est essayé seul aussi (« [unk] annule [unk] ») ; jamais pour « envoyer ».
    const essais = [propre, ...propre.split(' ')];
    for (const e of essais) {
      const i = analyserIntention(e, { contexte: 'compte' });
      if (i?.type === 'annuler') { this.annuler(); return; }
      if (i?.type === 'modifier') { this.garder(); return; }
    }
    const i = analyserIntention(propre, { contexte: 'compte' });
    if (i?.type === 'envoyer' && o.final && !inconnu) this.envoyer();
  }

  envoyer() { this.#finCompte('envoyer'); }
  annuler() { this.#finCompte('annule'); }
  garder() { this.#finCompte('garder'); }
  /** @param {'envoyer'|'annule'|'garder'} type */
  #finCompte(type) {
    if (this.etat !== 'compte') return;
    this.#arreterMinuteur('compte');
    this.attenteConfirmation = false;
    const texte = this.texteCompte;
    this.texteCompte = '';
    this.finTour = this.h.maintenant();
    this.#poser('veille');
    this.#agir({ type, texte });
  }
}
