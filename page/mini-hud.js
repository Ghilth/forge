// @ts-check
// Mini-HUD flottant : une petite fenêtre toujours au premier plan (Document Picture-in-Picture d'Edge/Chromium)
// qui montre l'état de FORGE quand on travaille dans une autre fenêtre — réacteur de l'univers, statut, action en
// cours, durée du tour, nombre d'actions, Arrêter, Revenir à FORGE, et la demande d'autorisation en attente
// (commande ENTIÈRE, trois réponses passant par la carte de la page : une seule réponse, partout à jour).
//
// Sécurité : la fenêtre est de la même origine et pilotée par cette page (aucun script n'y est chargé) ; tout le
// texte y est posé en textContent ; ses styles sont les <link> de la page (la CSP reste celle de la page).
// Mises à jour : par le bus d'événements de l'application (`etat`, `apparence`), jamais par sondage ; seule une
// horloge d'une seconde fait avancer la durée pendant un tour.

import { icone } from './icones.js';
import { modeleMiniHud } from './mini-hud-logique.js';

export const LARGEUR = 320;
export const HAUTEUR = 200;

/** L'API Document Picture-in-Picture est-elle là ? (Edge/Chrome 116+ ; absente ailleurs.) */
export function miniHudDisponible() {
  const api = /** @type {any} */ (globalThis).documentPictureInPicture;
  return !!api && typeof api.requestWindow === 'function';
}

/** @typedef {import('./mini-hud-logique.js').EtatMiniHud} EtatMiniHud */
/** @typedef {ReturnType<typeof modeleMiniHud>} ModeleMiniHud */
/**
 * @typedef {Object} ActionsMiniHud
 * @property {() => void} arreter
 * @property {() => void} revenir
 * @property {(id: string, choix: 'une-fois'|'toujours'|'projet'|'non') => boolean} repondre false : réponse non partie (connexion perdue…)
 */

/** @type {[ 'une-fois'|'toujours'|'projet'|'non', string, string, string][]} valeur, libellé, précision, classes */
const CHOIX = [
  ['une-fois', 'Une fois', '', 'btn btn-primaire'],
  ['toujours', 'Toujours', '(cette conversation)', 'btn btn-secondaire'],
  ['projet', 'Projet', '(toujours)', 'btn btn-secondaire'],
  ['non', 'Non', '', 'btn btn-contour'],
];

/** @type {Record<string, string>} */
const ISSUES = { 'une-fois': 'Autorisé une fois…', toujours: 'Autorisé pour cette conversation…', projet: 'Autorisé pour ce projet…', non: 'Refusé…' };
const ECHEC = 'Pas de connexion : réponse non envoyée. Réessayez.';
const RECONNEXION = 'Reconnexion… (répondre est impossible pour l’instant)';

/** @typedef {{etat: () => {lecture: boolean, titre: string}, basculer: () => void}} MusiqueMiniHud */

/**
 * Construit le contenu du mini-HUD dans un document (la fenêtre flottante, ou une page de test).
 * @param {Document} doc @param {ActionsMiniHud} actions @param {MusiqueMiniHud} [musique] lecture/pause et titre
 * @returns {{racine: HTMLElement, maj: (m: ModeleMiniHud) => void, majMusique: () => void}}
 */
export function construireContenu(doc, actions, musique) {
  /** @param {string} tag @param {string} [cls] @param {string} [texte] */
  const el = (tag, cls, texte) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (texte !== undefined) e.textContent = texte;
    return e;
  };
  /** @param {string} nom */
  const ic = (nom) => doc.importNode(icone(nom), true);

  const racine = el('div', 'mh');
  racine.dataset.etat = 'pret';

  // Tête : réacteur de l'univers (le même `.orbite` que « Claude travaille… »), statut, phrase.
  const tete = el('header', 'mh-tete');
  const reacteur = el('span', 'mh-reacteur');
  reacteur.setAttribute('aria-hidden', 'true');
  const orbite = el('span', 'orbite');
  orbite.append(el('span'), el('span'), el('i'));
  reacteur.append(orbite);
  const titres = el('div', 'mh-titres');
  const statut = el('p', 'mh-statut', 'PRÊT');
  statut.setAttribute('role', 'status');
  const phrase = el('p', 'mh-phrase', '');
  const voix = el('span', 'mh-voix');
  voix.hidden = true;
  const voixSphere = el('i', 'mh-voix-sphere');
  voixSphere.setAttribute('aria-hidden', 'true');
  const voixTexte = el('span', 'mh-voix-texte');
  voix.append(voixSphere, voixTexte);
  titres.append(statut, phrase);
  const revenirIcone = /** @type {HTMLButtonElement} */ (el('button', 'icone-btn mh-revenir-icone'));
  revenirIcone.type = 'button';
  revenirIcone.setAttribute('aria-label', 'Revenir à FORGE');
  revenirIcone.title = 'Revenir à FORGE';
  revenirIcone.append(ic('external'));
  revenirIcone.addEventListener('click', () => actions.revenir());
  tete.append(reacteur, titres, revenirIcone);

  const compteurs = el('div', 'mh-compteurs');
  const duree = el('span', 'mh-duree');
  const nbActions = el('span', 'mh-actions');
  // Mark et barre d'XP (missions), petits, à droite des compteurs.
  const xp = el('span', 'mh-xp');
  const xpTexte = el('span', 'mh-xp-texte');
  const xpJauge = el('span', 'mh-xp-jauge');
  xpJauge.setAttribute('aria-hidden', 'true');
  const xpPlein = el('i');
  xpJauge.append(xpPlein);
  xp.append(xpTexte, xpJauge);
  compteurs.append(duree, nbActions, voix, xp);

  // Demande d'autorisation : niveau, commande entière (défilante), trois réponses.
  const demande = el('section', 'mh-demande');
  demande.hidden = true;
  const demandeTete = el('div', 'mh-demande-tete');
  const pastille = el('span', 'risque');
  const question = el('span', 'mh-question');
  const autres = el('span', 'mh-autres');
  demandeTete.append(pastille, question, autres);
  const commande = el('pre', 'commande mh-commande');
  commande.tabIndex = 0; // défilable au clavier
  commande.setAttribute('aria-label', 'Commande complète');
  const choix = el('div', 'mh-choix');
  /** @type {HTMLButtonElement[]} */
  const boutons = [];
  for (const [valeur, libelle, precision, classes] of CHOIX) {
    const b = /** @type {HTMLButtonElement} */ (el('button', classes));
    b.type = 'button';
    b.dataset.choix = valeur;
    b.append(el('span', 'btn-texte', libelle));
    if (precision) { b.append(el('small', 'mh-precision', precision)); b.setAttribute('aria-label', `${libelle} ${precision}`); }
    b.addEventListener('click', () => {
      const id = demande.dataset.demande;
      if (!id || demande.dataset.repondu || b.disabled) return;
      demande.dataset.repondu = valeur; // une seule réponse, même en cliquant vite
      delete demande.dataset.echec;
      for (const x of boutons) x.disabled = true;
      if (actions.repondre(id, valeur)) { majDemande(); return; }
      // Rien n'est parti : on le dit, et les choix restent possibles.
      delete demande.dataset.repondu;
      demande.dataset.echec = 'oui';
      for (const x of boutons) x.disabled = false;
      majDemande();
    });
    boutons.push(b);
    choix.append(b);
  }
  const issue = el('p', 'mh-issue');
  issue.hidden = true;
  demande.append(demandeTete, commande, choix, issue);

  const pied = el('div', 'mh-pied');
  const arreter = /** @type {HTMLButtonElement} */ (el('button', 'btn btn-contour mh-arreter'));
  arreter.type = 'button';
  arreter.append(ic('square'), el('span', 'btn-texte', 'Arrêter'));
  arreter.addEventListener('click', () => actions.arreter());
  const revenir = /** @type {HTMLButtonElement} */ (el('button', 'btn btn-secondaire mh-revenir'));
  revenir.type = 'button';
  revenir.append(ic('external'), el('span', 'btn-texte', 'Revenir à FORGE'));
  revenir.addEventListener('click', () => actions.revenir());
  pied.append(arreter, revenir);

  // Musique : lecture/pause et titre (seulement une fois la musique lancée dans cette session).
  const ligneMusique = el('div', 'mh-musique');
  ligneMusique.hidden = true;
  const boutonMusique = /** @type {HTMLButtonElement} */ (el('button', 'icone-btn mh-musique-btn'));
  boutonMusique.type = 'button';
  boutonMusique.addEventListener('click', () => musique?.basculer());
  const titreMusique = el('span', 'mh-musique-titre');
  ligneMusique.append(boutonMusique, titreMusique);
  let musiqueVue = false;
  function majMusique() {
    if (!musique) return;
    const e = musique.etat();
    if (e.lecture) musiqueVue = true;
    ligneMusique.hidden = !musiqueVue || racine.dataset.demande === 'oui';
    boutonMusique.replaceChildren(ic(e.lecture ? 'pause' : 'play'));
    boutonMusique.setAttribute('aria-label', e.lecture ? 'Mettre la musique en pause' : 'Reprendre la musique');
    boutonMusique.title = boutonMusique.getAttribute('aria-label') ?? '';
    titreMusique.textContent = e.titre;
    titreMusique.title = e.titre;
  }

  racine.append(tete, compteurs, demande, ligneMusique, pied);

  /** @type {ModeleMiniHud['demande']} */
  let derniere = null;

  /** Choix et message sous la commande, selon la réponse envoyée, la connexion, un échec. */
  function majDemande() {
    const d = derniere;
    if (!d) return;
    const repondu = d.repondu ?? demande.dataset.repondu ?? null;
    if (repondu) demande.dataset.repondu = repondu;
    for (const b of boutons) {
      b.disabled = !!repondu || d.horsLigne;
      // « Toujours pour ce projet » : jamais pour une action irréversible (ni modification hors du projet).
      if (b.dataset.choix === 'projet') b.hidden = !d.memorisable;
    }
    choix.hidden = !!repondu;
    const texte = repondu ? ISSUES[repondu] ?? '' : d.horsLigne ? RECONNEXION : demande.dataset.echec ? ECHEC : '';
    issue.hidden = !texte;
    issue.textContent = texte;
    issue.dataset.ton = repondu ? 'ok' : texte ? 'alerte' : '';
  }

  /** @param {ModeleMiniHud} m */
  function maj(m) {
    if (racine.dataset.etat !== m.etat) racine.dataset.etat = m.etat;
    racine.dataset.anime = m.anime ? 'oui' : 'non';
    racine.dataset.demande = m.demande ? 'oui' : 'non';
    if (statut.textContent !== m.statut) statut.textContent = m.statut;
    phrase.textContent = m.phrase;
    phrase.title = m.phrase;
    duree.textContent = m.duree ? `⏱ ${m.duree}` : '';
    nbActions.textContent = m.actions;
    voix.hidden = !m.voix;
    if (m.voix) { voix.dataset.etat = m.voix.etat; voixTexte.textContent = m.voix.libelle; voix.title = `Voix mains libres : ${m.voix.libelle}`; }
    xp.hidden = !m.xp;
    if (m.xp) {
      xpTexte.textContent = m.xp.texte;
      xpPlein.style.width = `${m.xp.pct}%`;
      xp.title = m.xp.description;
      xp.setAttribute('aria-label', m.xp.description);
    }
    compteurs.hidden = !m.duree && !m.actions && !m.xp;
    arreter.hidden = !m.arreter;

    const d = m.demande;
    majMusique();
    demande.hidden = !d;
    pied.hidden = !!d;
    revenirIcone.hidden = !d;
    derniere = d;
    if (!d) { delete demande.dataset.demande; delete demande.dataset.repondu; delete demande.dataset.echec; return; }
    autres.textContent = d.autres;
    if (demande.dataset.demande !== d.id) {
      // Nouvelle demande : on reconstruit (sinon on garde la position de défilement de la commande).
      demande.dataset.demande = d.id;
      delete demande.dataset.repondu;
      delete demande.dataset.echec;
      demande.dataset.risque = d.risque;
      pastille.replaceChildren(ic(d.risque === 'lecture' ? 'eye' : d.risque === 'attention' ? 'octagon' : 'alert'), doc.createTextNode(d.libelleRisque));
      question.textContent = d.question;
      commande.replaceChildren();
      if (d.invite) commande.append(el('span', 'invite', d.invite));
      commande.append(doc.createTextNode(d.commande));
      commande.scrollTop = 0;
    }
    majDemande();
  }

  return { racine, maj, majMusique };
}

export class MiniHud {
  /**
   * @param {{
   *   etat: () => EtatMiniHud,
   *   bus: EventTarget,
   *   appliquerTheme: (racine: HTMLElement) => void,
   *   actions: ActionsMiniHud,
   *   surChangement?: (ouvert: boolean, parUtilisateur: boolean) => void,
   *   musique?: MusiqueMiniHud,
   * }} o
   */
  constructor(o) {
    this.o = o;
    /** @type {Window|null} */ this.fenetre = null;
    /** @type {{racine: HTMLElement, maj: (m: ModeleMiniHud) => void, majMusique: () => void}|null} */ this.contenu = null;
    this.horloge = 0;
    /** @type {Promise<boolean>|null} ouverture en cours (blur et visibilitychange arrivent ensemble) */ this.ouvrant = null;
    this.fermeParNous = false;
    this.surEtat = () => this.rendre();
    this.surApparence = () => this.#habiller();
    this.surMusique = () => this.contenu?.majMusique();
  }

  get disponible() { return miniHudDisponible(); }
  get ouvert() { return this.fenetre !== null && !this.fenetre.closed; }

  /**
   * Ouvre la fenêtre (ou la ramène si elle est déjà là). Doit venir d'un geste de l'utilisateur.
   * @returns {Promise<boolean>} false si le navigateur refuse (pas de geste, API absente)
   */
  ouvrir() {
    if (!this.disponible) return Promise.resolve(false);
    if (this.ouvert) { this.fenetre?.focus(); return Promise.resolve(true); }
    // Une seule demande à la fois : une seconde fermerait la première fenêtre ou serait refusée.
    if (!this.ouvrant) this.ouvrant = this.#ouvrir().finally(() => { this.ouvrant = null; });
    return this.ouvrant;
  }

  async #ouvrir() {
    /** @type {Window} */
    let fenetre;
    try {
      fenetre = await /** @type {any} */ (globalThis).documentPictureInPicture.requestWindow({ width: LARGEUR, height: HAUTEUR });
    } catch {
      return this.ouvert; // refusée (pas de geste) ; ouverte entre-temps ailleurs : c'est bon quand même
    }
    if (this.ouvert && this.fenetre !== fenetre) { fenetre.close(); return true; } // fenêtre en trop
    this.fenetre = fenetre;
    this.fermeParNous = false;
    const doc = fenetre.document;
    doc.documentElement.lang = 'fr';
    doc.documentElement.classList.add('mini-hud', 'anime-pret');
    doc.title = 'FORGE — mini-HUD';
    this.#habiller();
    this.contenu = construireContenu(doc, this.o.actions, this.o.musique);
    doc.body.append(this.contenu.racine);
    this.o.bus.addEventListener('etat', this.surEtat);
    this.o.bus.addEventListener('apparence', this.surApparence);
    this.o.bus.addEventListener('musique', this.surMusique);
    fenetre.addEventListener('pagehide', () => this.#nettoyer(), { once: true });
    this.rendre();
    this.o.surChangement?.(true, false);
    return true;
  }

  /** Ferme la fenêtre depuis FORGE (page quittée…) : ce n'est pas un refus de l'utilisateur. */
  fermer() { this.fermeParNous = true; if (this.ouvert) this.fenetre?.close(); this.#nettoyer(); }

  /** Feuilles de la page recopiées (celle de l'univers comprise), puis variables et attributs du thème. */
  #habiller() {
    if (!this.ouvert || !this.fenetre) return;
    const doc = this.fenetre.document;
    const voulues = [...document.querySelectorAll('link[rel="stylesheet"]')].map((l) => /** @type {HTMLLinkElement} */ (l).href);
    const presentes = new Set([...doc.querySelectorAll('link[rel="stylesheet"]')].map((l) => /** @type {HTMLLinkElement} */ (l).href));
    for (const href of voulues) {
      if (presentes.has(href)) continue;
      const l = doc.createElement('link');
      l.rel = 'stylesheet';
      l.href = href;
      doc.head.append(l);
    }
    this.o.appliquerTheme(doc.documentElement);
  }

  rendre() {
    if (!this.ouvert || !this.contenu) return;
    const m = modeleMiniHud(this.o.etat());
    this.contenu.maj(m);
    // La durée avance d'elle-même pendant un tour (horloge locale, rien n'est demandé au serveur). L'horloge tourne
    // dans la fenêtre flottante, visible, et non dans FORGE, cachée, dont les minuteurs sont ralentis.
    const tourne = m.etat === 'travail' || m.etat === 'attente';
    const f = /** @type {Window} */ (this.fenetre);
    if (tourne && !this.horloge) this.horloge = f.setInterval(() => this.rendre(), 1000);
    else if (!tourne && this.horloge) { f.clearInterval(this.horloge); this.horloge = 0; }
  }

  #nettoyer() {
    if (this.horloge) { try { this.fenetre?.clearInterval(this.horloge); } catch { /* fenêtre partie */ } this.horloge = 0; }
    this.o.bus.removeEventListener('etat', this.surEtat);
    this.o.bus.removeEventListener('apparence', this.surApparence);
    this.o.bus.removeEventListener('musique', this.surMusique);
    const etaitOuvert = this.fenetre !== null;
    this.fenetre = null;
    this.contenu = null;
    if (etaitOuvert) this.o.surChangement?.(false, !this.fermeParNous);
  }
}
