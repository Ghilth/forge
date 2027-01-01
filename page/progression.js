// @ts-check
// Missions et trophées côté page : barre d'XP (en-tête des univers, barre d'état de « Sobre », mini-HUD), carte du
// rapport de mission dans la conversation, bannière de trophée, célébration du passage de Mark, fenêtre « Missions »
// (journal de bord, salle des trophées), et signalement des actions de la page qui débloquent des trophées
// cosmétiques. Le serveur calcule tout (XP, Mark, série, trophées) : la page affiche et ne décide de rien.

import { icone } from './icones.js';
import { carteRapport } from './rapport.js';
import { Salle } from './salle.js';
import { libelleXp, descriptionXp, LIBELLES_RARETE, modeCelebration } from './rapport-logique.js';

/** Moteur des effets (effets.js), lu au moment de l'appel. @returns {any} */
const effets = () => /** @type {any} */ (globalThis).Effets;

const BANNIERE_MS = 8000;
const DELAI_NIVEAU_MS = 1400; // après la célébration de fin de tour
const ZEN_MINUTE_MS = 60 * 1000;

/**
 * @typedef {Object} OptionsProgression
 * @property {import('./barre-laterale.js').Api} api
 * @property {any} apparence
 * @property {import('./conversation.js').VueConversation} vue
 * @property {(r: any) => void} ouvrirMission
 * @property {() => void} [surChangement] profil changé (mini-HUD)
 */

export class ProgressionUI {
  /** @param {OptionsProgression} o */
  constructor(o) {
    this.o = o;
    /** @type {any} */ this.profil = null;
    /** @type {any[]} */ this.file = []; // bannières de trophées à montrer
    /** une bannière est affichée OU programmée : jamais deux à la fois */ this.banniereOccupee = false;
    /** @type {Set<string>} actions déjà signalées pendant cette session */ this.signales = new Set();
    this.salle = new Salle({
      profil: () => this.profil,
      ouvrirMission: (r) => this.o.ouvrirMission(r),
      exporter: () => this.exporter(),
      reinitialiser: () => this.reinitialiser(),
    });
    this.#construireLectures();
    setInterval(() => this.#minuteZen(), ZEN_MINUTE_MS);
    document.addEventListener('keydown', (e) => {
      if (e.altKey && e.shiftKey && !e.ctrlKey && e.key.toLowerCase() === 't' && this.focaliserBanniere()) e.preventDefault();
    });
  }

  get reglages() { return this.o.apparence.r.missions; }
  get actif() { return this.reglages.actif; }
  get sobre() { return this.o.apparence.r.univers === 'sobre'; }

  async charger() {
    const r = await this.o.api('GET', '/api/progression');
    if (r.ok && r.corps) { this.profil = r.corps; this.majAffichage(); }
  }

  // ───────── Lectures d'XP ─────────

  #construireLectures() {
    // En-tête (univers) : Mark, barre, flamme de la série.
    const entete = document.createElement('button');
    entete.type = 'button';
    entete.id = 'xp-entete';
    entete.className = 'xp-lecture xp-entete';
    entete.hidden = true;
    const ecusson = document.createElement('span');
    ecusson.className = 'xp-ecusson';
    ecusson.append(icone('shield'));
    const texte = document.createElement('span');
    texte.className = 'xp-texte';
    const jauge = document.createElement('span');
    jauge.className = 'xp-jauge';
    jauge.setAttribute('aria-hidden', 'true');
    jauge.append(document.createElement('i'));
    const serie = document.createElement('span');
    serie.className = 'xp-serie';
    serie.append(icone('flame'), document.createElement('b'));
    entete.append(ecusson, texte, jauge, serie);
    entete.addEventListener('click', () => this.ouvrir('journal'));
    document.querySelector('.entete-actions')?.prepend(entete);

    // Barre d'état (Sobre) : discret, comme un élément de VS Code.
    const be = document.createElement('button');
    be.type = 'button';
    be.id = 'be-xp';
    be.className = 'be-item xp-lecture be-xp';
    be.hidden = true;
    const beTexte = document.createElement('span');
    beTexte.className = 'xp-texte';
    const beJauge = document.createElement('span');
    beJauge.className = 'xp-jauge';
    beJauge.setAttribute('aria-hidden', 'true');
    beJauge.append(document.createElement('i'));
    const beSerie = document.createElement('span');
    beSerie.className = 'xp-serie';
    beSerie.append(icone('flame'), document.createElement('b'));
    be.append(icone('shield'), beTexte, beJauge, beSerie);
    be.addEventListener('click', () => this.ouvrir('journal'));
    const espace = document.querySelector('#barre-etat .be-espace');
    espace?.after(be);
    this.lectures = [entete, be];
  }

  /** Met à jour les lectures d'XP selon le profil, l'univers et les réglages. */
  majAffichage() {
    const p = this.profil;
    const montrer = !!p && this.actif && this.reglages.barreXp;
    for (const b of this.lectures) {
      const estEntete = b.id === 'xp-entete';
      b.hidden = !montrer || (estEntete ? this.sobre : !this.sobre);
      if (!p) continue;
      const desc = descriptionXp(p);
      b.setAttribute('aria-label', `${desc}. Ouvrir le journal de bord`);
      b.title = `${desc} — journal de bord et trophées`;
      /** @type {HTMLElement} */ (b.querySelector('.xp-texte')).textContent = estEntete ? p.niveau.mark.toUpperCase() : libelleXp(p);
      /** @type {HTMLElement} */ (b.querySelector('.xp-jauge i')).style.width = `${p.niveau.pct}%`;
      const s = /** @type {HTMLElement} */ (b.querySelector('.xp-serie'));
      s.hidden = p.serie.jours === 0;
      s.dataset.danger = p.serie.enDanger ? 'oui' : 'non';
      /** @type {HTMLElement} */ (s.querySelector('b')).textContent = String(p.serie.jours);
    }
    this.salle.rendre();
    this.o.surChangement?.();
  }

  /** Pour le mini-HUD : `{texte, pct}` ou null. */
  resumeMiniHud() {
    const p = this.profil;
    if (!p || !this.actif || !this.reglages.barreXp) return null;
    return { texte: p.niveau.mark, pct: p.niveau.pct, serie: p.serie.jours, description: descriptionXp(p) };
  }

  /** Petit éclat sur la lecture (gain d'XP). Le chiffre est déjà dans le rapport : le mouvement n'ajoute rien. */
  #eclat() {
    for (const b of this.lectures) { if (b.hidden) continue; b.classList.remove('gain'); void b.offsetWidth; b.classList.add('gain'); }
  }

  // ───────── Rapport de mission ─────────

  /** Événement `rapport` (direct ou relu). @param {any} e */
  rapport(e) {
    if (!this.actif || !e?.rapport) return;
    this.o.vue.inserer(carteRapport(e.rapport));
  }

  // ───────── Messages du serveur ─────────

  /** `{type: 'progression', gain, niveauMonte, niveauAvant, trophees, profil, reinitialise?}` @param {any} m */
  surMessage(m) {
    if (!m?.profil) return;
    this.profil = m.profil;
    if (m.reinitialise) { this.signales.clear(); this.file = []; } // remise à zéro (depuis cet onglet ou un autre)
    this.majAffichage();
    if (!this.actif) return;
    if (m.gain > 0) this.#eclat();
    if (m.niveauMonte) setTimeout(() => this.#niveauSuperieur(), m.mission ? DELAI_NIVEAU_MS : 0);
    for (const id of Array.isArray(m.trophees) ? m.trophees : []) {
      const t = this.profil.trophees.find((/** @type {any} */ x) => x.id === id);
      if (t) this.file.push(t);
    }
    this.#programmer(m.niveauMonte ? DELAI_NIVEAU_MS + 1600 : 400);
  }

  /** Programme la bannière suivante, si aucune n'est affichée ni déjà programmée. @param {number} delai */
  #programmer(delai) {
    if (this.banniereOccupee || !this.file.length) return;
    this.banniereOccupee = true;
    setTimeout(() => this.#suivante(), delai);
  }

  get mode() { return modeCelebration(this.reglages, this.o.apparence.r.univers); }

  #niveauSuperieur() {
    const n = this.profil.niveau;
    const mode = this.mode;
    // Célébration de l'univers (titre + nom du palier) et son ; dans « Sobre » ou célébrations coupées, un simple message.
    effets().signaler('niveau', { titre: n.mark, sous: n.nom, feter: mode.feter, son: mode.son });
    if (mode.discret) this.o.apparence.toast(`Niveau supérieur : ${n.mark} — ${n.nom}`);
    this.#annoncer(`Niveau supérieur : ${n.mark}, ${n.nom}.`);
  }

  /** Bannière du trophée suivant de la file. */
  #suivante() {
    const t = this.file.shift();
    if (!t) { this.banniereOccupee = false; return; }
    this.banniereOccupee = true;
    const mode = this.mode;
    const b = document.createElement('div');
    b.className = 'banniere-trophee';
    b.dataset.rarete = t.rarete;
    b.setAttribute('role', 'group');
    b.setAttribute('aria-label', `Trophée obtenu : ${t.nom}`);
    if (mode.discret) b.dataset.discret = 'oui';
    const ic = document.createElement('span');
    ic.className = 'banniere-icone';
    ic.setAttribute('aria-hidden', 'true');
    ic.append(icone(t.icone));
    const texte = document.createElement('div');
    texte.className = 'banniere-texte';
    const sur = document.createElement('p');
    sur.className = 'banniere-sur';
    sur.textContent = `Trophée obtenu · ${LIBELLES_RARETE[/** @type {keyof LIBELLES_RARETE} */ (t.rarete)] ?? ''}`;
    const nom = document.createElement('p');
    nom.className = 'banniere-nom';
    nom.textContent = t.nom;
    const desc = document.createElement('p');
    desc.className = 'banniere-desc';
    desc.textContent = t.description;
    texte.append(sur, nom, desc);
    const voir = document.createElement('button');
    voir.type = 'button';
    voir.className = 'btn btn-contour btn-petit';
    voir.textContent = 'Voir';
    voir.setAttribute('aria-label', `Voir le trophée ${t.nom} dans la salle des trophées`);
    let ferme = false;
    const fermer = () => {
      if (ferme) return;
      ferme = true;
      clearTimeout(minuteur);
      b.classList.add('sortie');
      setTimeout(() => { b.remove(); this.banniereOccupee = false; this.#suivante(); }, 220);
    };
    voir.addEventListener('click', () => { this.ouvrir('trophees'); fermer(); });
    voir.addEventListener('keydown', (e) => { if (e.key === 'Escape') fermer(); });
    b.append(ic, texte, voir);
    document.body.append(b);
    effets().signaler('trophee', { son: mode.son });
    this.#annoncer(`Trophée obtenu : ${t.nom}. ${t.description} Bouton « Voir » : Alt+Maj+T.`);
    let minuteur = setTimeout(fermer, BANNIERE_MS);
    // En pause tant que la souris ou le focus clavier est dessus ; elle repart ensuite.
    const pause = () => clearTimeout(minuteur);
    const reprise = () => { if (!ferme && !b.matches(':hover') && !b.contains(document.activeElement)) { clearTimeout(minuteur); minuteur = setTimeout(fermer, 3000); } };
    b.addEventListener('pointerenter', pause);
    b.addEventListener('focusin', pause);
    b.addEventListener('pointerleave', reprise);
    b.addEventListener('focusout', () => setTimeout(reprise, 0));
    this.banniere = { element: b, voir };
  }

  /** Alt+Maj+T : met le focus sur « Voir » de la bannière affichée (atteignable au clavier). */
  focaliserBanniere() {
    const b = this.banniere;
    if (!b || !b.element.isConnected) return false;
    b.voir.focus();
    return true;
  }

  /** Annonce polie pour les lecteurs d'écran (région dédiée, hors des bannières). @param {string} texte */
  #annoncer(texte) {
    let r = document.getElementById('annonces-missions');
    if (!r) {
      r = document.createElement('div');
      r.id = 'annonces-missions';
      r.className = 'sr-only';
      r.setAttribute('role', 'status');
      document.body.append(r);
    }
    r.textContent = texte;
  }

  // ───────── Fenêtre « Missions » ─────────

  /** @param {'journal'|'trophees'} [onglet] */
  ouvrir(onglet = 'journal') {
    if (!this.profil) this.charger().then(() => this.salle.rendre());
    this.salle.ouvrir(onglet);
  }

  async exporter() {
    const r = await fetch('/api/progression/export', { headers: { Authorization: `Bearer ${this.#jeton()}` } }).catch(() => null);
    if (!r || !r.ok) { this.o.apparence.toast('Export impossible : serveur injoignable'); return; }
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = 'forge-progression.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    this.o.apparence.toast('Progression exportée (forge-progression.json)');
  }

  /** Jeton de l'onglet (gardé par app.js). */
  #jeton() { try { return sessionStorage.getItem('me-jeton') ?? ''; } catch { return ''; } }

  async reinitialiser() {
    const r = await this.o.api('POST', '/api/progression/reinitialiser', { confirmer: true });
    if (!r.ok) { this.o.apparence.toast('Remise à zéro impossible'); return; }
    // Le serveur prévient aussi les autres onglets (message `progression` avec `reinitialise`).
    this.surMessage({ profil: r.corps, reinitialise: true });
    this.o.apparence.toast('Progression remise à zéro');
  }

  // ───────── Actions de la page (trophées cosmétiques, jamais d'XP) ─────────

  /** @param {'univers'|'musique'|'vue-detaillee'|'mini-hud'|'zen-minute'} type @param {string} [valeur] */
  signaler(type, valeur) {
    // Toujours envoyé, même missions masquées : « le compte continue en silence ».
    const cle = `${type}:${valeur ?? ''}`;
    if (type !== 'zen-minute') {
      if (this.signales.has(cle)) return;
      const s = this.profil?.stats;
      const deja = s && ((type === 'univers' && s.univers.includes(valeur)) || (type === 'musique' && s.sourcesMusique.includes(valeur))
        || (type === 'vue-detaillee' && s.vueDetaillee) || (type === 'mini-hud' && s.miniHud));
      this.signales.add(cle);
      if (deja) return;
    }
    this.o.api('POST', '/api/progression/evenement', valeur === undefined ? { type } : { type, valeur });
  }

  #minuteZen() {
    if (this.o.apparence.r.univers === 'zen' && !document.hidden) this.signaler('zen-minute');
  }
}
