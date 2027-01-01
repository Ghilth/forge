// @ts-check
// Point d'entrée de la page FORGE : jeton, API HTTP, WebSocket (reconnexion), état de la conversation affichée,
// et branchement de l'apparence (personnaliser.js), des effets (effets.js) et des sons (sons.js).

import { VueConversation, dureeCourte } from './conversation.js';
import { VueActivite } from './activite.js';
import { BarreLaterale, nomProjet, dateRelative } from './barre-laterale.js';
import { Pieces } from './pieces.js';
import { creerLiaison } from './liaison.js';
import { installerDictee } from './dictee-ui.js';
import { Apparence, segmentClavier } from './personnaliser.js';
import { icone, poserIcones } from './icones.js';
import { testsReussis } from './textes-actions.js';
import { Palette } from './palette.js';
import { ChromeEditeur } from './chrome.js';
import { derniereCommande } from './editeur-logique.js';
import { MiniHud, miniHudDisponible } from './mini-hud.js';
import { Alertes, notificationsDisponibles } from './alertes.js';
import { doitOuvrirSeul, doitInviter } from './mini-hud-logique.js';
import { Lecteur } from './lecteur.js';
import { ProgressionUI } from './progression.js';
import { HologrammeUI } from './hologramme-ui.js';
import { VoixUI } from './voix-ui.js';
import { NouveauProjetUI } from './nouveau-projet-ui.js';
import { BarreOutils } from './barre-outils.js';
import { ouvrirRaccourcis } from './raccourcis.js';

/** @type {any} */ const Effets = /** @type {any} */ (globalThis).Effets;
/** @type {any} */ const Theme = /** @type {any} */ (globalThis).Theme;

const TITRE_DEFAUT = 'Nouvelle conversation';
const SESSION_VALIDE = /^[0-9a-f-]{8,64}$/i;

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

/** Lecture/écriture tolérantes de sessionStorage (propre à l'onglet). */
const memoire = {
  /** @param {string} cle */
  lire(cle) { try { return sessionStorage.getItem(cle); } catch { return null; } },
  /** @param {string} cle @param {string|null} valeur */
  ecrire(cle, valeur) {
    try { if (valeur === null) sessionStorage.removeItem(cle); else sessionStorage.setItem(cle, valeur); } catch { /* indisponible */ }
  },
};

// Jeton : lu dans l'URL au lancement, gardé pour l'onglet, retiré de la barre d'adresse.
// Les autres paramètres (univers, boot, session…) sont lus AVANT que l'adresse ne soit nettoyée.
const params = new URLSearchParams(location.search);
const jeton = params.get('jeton') ?? memoire.lire('me-jeton') ?? '';
if (params.has('jeton')) {
  memoire.ecrire('me-jeton', jeton);
  history.replaceState(null, '', location.pathname);
}

/** @type {import('./barre-laterale.js').Api} */
async function api(methode, chemin, corps) {
  try {
    const r = await fetch(chemin, {
      method: methode,
      headers: { Authorization: `Bearer ${jeton}`, ...(corps ? { 'Content-Type': 'application/json' } : {}) },
      body: corps ? JSON.stringify(corps) : undefined,
    });
    let donnees = null;
    try { donnees = await r.json(); } catch { /* corps vide */ }
    return { ok: r.ok, statut: r.status, corps: donnees };
  } catch {
    return { ok: false, statut: 0, corps: { erreur: 'Serveur injoignable' } };
  }
}

const etat = {
  /** @type {WebSocket|null} */ ws: null,
  connecte: false,
  premiereConnexion: true,
  /** la liaison avec le serveur a déjà été perdue au moins une fois */ coupe: false,
  /** @type {string|null} */ projet: null,
  /** @type {string|null} id de la conversation côté serveur */ conversation: null,
  /** @type {string|null} */ sessionId: null,
  occupe: false,
  /** @type {{sessionId: string|null, reconstruire: boolean, texte?: string, pieces?: import('./pieces.js').PieceJointe[]}|null} */ attente: null,
  /** @type {string|null} message envoyé dont on attend la suite */ texteEnVol: null,
  /** @type {import('./pieces.js').PieceJointe[]} pièces du message en vol */ piecesEnVol: [],
  /** @type {{piece: import('./pieces.js').PieceJointe, url: string|null}[]} pièces détachées de la zone, rendues si l'envoi échoue */ entreesEnVol: [],
  /** @type {{debut: number, fin: number|null, actions: number, testsOk: boolean}|null} tour en cours ou dernier tour */ tour: null,
  /** le dernier tour s'est terminé sur une erreur (pastille « Erreur » jusqu'au prochain envoi) */ erreurTour: false,
  /** « Quitter FORGE » : le serveur s'arrête, plus de reconnexion */ arrete: false,
  /** @type {'pret'|'travail'|'attente'|'erreur'} état affiché (pastille, mini-HUD, titre) */ statut: 'pret',
  /** @type {string|null} phrase de l'action en cours */ phrase: null,
  /** @type {string|null} message de la dernière erreur de tour */ derniereErreur: null,
};

/**
 * Bus d'événements de l'interface : `etat` (statut, action, demandes) et `apparence` (univers, thème). Le mini-HUD
 * et le titre de la fenêtre s'y abonnent : rien n'est sondé.
 */
const bus = new EventTarget();
const publierEtat = () => bus.dispatchEvent(new Event('etat'));

// ───────── Liaison avec le serveur (WebSocket) ─────────

const { envoyerWs, ouvrir, connecter } = creerLiaison({
  etat, jeton, bandeau: $('bandeau'),
  get vue() { return vue; }, get activite() { return activite; }, get pieces() { return pieces; },
  get barre() { return barre; }, get saisie() { return saisie; },
  appliquer, poserSession, poserOccupe, poserTitre, titreParDefaut, majEtape, majStatut, afficherOccupe, ajusterSaisie,
  surProgression: (m) => progression?.surMessage(m),
});

// ───────── Apparence et effets ─────────

const apparence = new Apparence({
  params,
  surChangement: () => {
    vue?.rafraichirVide(); if (chrome) majStatut(); bus.dispatchEvent(new Event('apparence'));
    progression?.majAffichage();
    progression?.signaler('univers', apparence.r.univers); // trophée « Explorateur »
    voix?.synchroniser();
  },
  // Section « Voix » de Personnaliser (modèle vocal, voix locales) : la voix est créée après l'apparence.
  voix: { monter: (bloc, choix, reveils) => voix?.monterReglages(bloc, choix, reveils) },
  demanderNotifications: () => alertes.demanderPermission(),
  notificationsDisponibles: notificationsDisponibles(),
  miniHudDisponible: miniHudDisponible(),
  // Section « Musique » de Personnaliser (le lecteur est créé juste après l'apparence).
  musique: {
    stylesRadio: () => lecteur?.stylesRadio() ?? [],
    dossier: () => lecteur?.dossier ?? { dossier: '', fichiers: [] },
    chargerDossier: () => lecteur?.chargerDossier() ?? Promise.resolve(),
    choisirDossier: (chemin) => lecteur.choisirDossier(chemin),
    chargerCatalogue: () => lecteur?.chargerCatalogue() ?? Promise.resolve(),
    basculer: () => lecteur?.basculer(),
    lecture: () => !!lecteur?.musique.lecture,
    ouvrirCredits: () => lecteur?.ouvrirCredits(),
    monter: (bloc) => lecteur?.monterChoix(bloc),
  },
  surDisposition: () => { chrome?.majBarreActivite(); chrome?.majSeparateur(); },
  // Section « Autorisations » de Personnaliser : réglages et règles du projet ouvert, tenus par le serveur.
  autorisations: {
    charger: async () => {
      if (!etat.projet) return null;
      const r = await api('GET', `/api/regles?projet=${encodeURIComponent(etat.projet)}`);
      return r.ok ? r.corps : null;
    },
    regler: async (partiel) => {
      const r = await api('POST', '/api/autorisations/reglages', partiel);
      return r.ok ? r.corps.reglages : null;
    },
    retirer: async (regle) => {
      if (!etat.projet) return null;
      const q = new URLSearchParams({ projet: etat.projet, outil: regle.outil, motif: regle.motif });
      const r = await api('DELETE', `/api/regles?${q}`);
      return r.ok ? r.corps : null;
    },
    toutRetirer: async () => {
      if (!etat.projet) return null;
      const r = await api('DELETE', `/api/regles?${new URLSearchParams({ projet: etat.projet, tout: '1' })}`);
      return r.ok ? r.corps : null;
    },
  },
  // Section « Missions et trophées » de Personnaliser.
  missions: {
    ouvrir: (onglet) => progression?.ouvrir(onglet),
    exporter: () => progression?.exporter(),
    reinitialiser: async () => {
      if (!confirm('Remettre à zéro l’XP, le Mark, la série et tous les trophées ? C’est définitif (pensez à exporter avant).')) return;
      await progression?.reinitialiser();
    },
  },
});
poserIcones();

/** Valeurs RÉELLES des lectures d'en-tête des univers. */
function donneesLectures() {
  const t = etat.tour;
  return {
    actions: String(t?.actions ?? 0),
    duree: t ? dureeCourte((t.fin ?? Date.now()) - t.debut) : '—',
    lien: etat.connecte ? 'OK' : etat.coupe ? 'COUPÉE' : '…',
  };
}
Effets.init({ donnees: donneesLectures });
Effets.configurer(apparence.r, apparence.etat);
apparence.appliquer({ sauver: false });

// ───────── Musique (coupée par défaut, jamais lancée sans un geste) ─────────

/** @type {Lecteur} */
var lecteur = new Lecteur({ apparence, bus, jeton, api });

// ───────── Fil, activité, pièces ─────────

const saisie = /** @type {HTMLTextAreaElement} */ ($('saisie'));
function ajusterSaisie() { saisie.style.height = 'auto'; saisie.style.height = `${Math.min(saisie.scrollHeight, innerHeight * 0.4)}px`; }
saisie.addEventListener('input', ajusterSaisie);

const SUGGESTIONS = [
  ['lightbulb', 'Explique-moi ce projet'],
  ['wrench', 'Lance les tests et corrige ceux qui échouent'],
  ['search', 'Où se trouve le point d’entrée du programme ?'],
  ['branch', 'Résume ce qui a changé récemment'],
];

/** État vide : salutation FORGE et suggestions façon « brief de mission » (elles remplissent la saisie, rien ne part seul). */
function construireVide() {
  const salut = Effets.salutation(); // null dans « Sobre »
  const vide = document.createElement('div');
  vide.className = salut ? 'vide vide-univers' : 'vide';
  const logo = document.createElement('span');
  logo.className = 'vide-logo';
  if (salut) {
    const anneaux = document.createElement('span');
    anneaux.className = 'vide-anneaux';
    anneaux.setAttribute('aria-hidden', 'true');
    anneaux.append(document.createElement('i'), document.createElement('i'), document.createElement('i'));
    logo.append(anneaux);
  }
  logo.append(icone('reacteur'));
  const titre = document.createElement('h2');
  const texteTitre = salut?.titre ?? 'FORGE // systèmes prêts';
  titre.textContent = texteTitre;
  if (salut) titre.dataset.decode = texteTitre;
  const sous = document.createElement('p');
  sous.className = 'vide-sous';
  sous.textContent = salut?.sous ?? 'On travaille sur quoi ?';
  const projet = document.createElement('p');
  const fort = document.createElement('strong');
  fort.textContent = etat.projet ? nomProjet(etat.projet) : '—';
  if (etat.projet) projet.append('Projet ', fort, '. Parlez ou écrivez : Claude lit, modifie et lance des commandes, et vous demande avant toute action sensible.');
  else projet.append('Aucun projet ouvert. Commencez par choisir le dossier sur lequel Claude va travailler (ou créez-en un).');
  const liste = document.createElement('div');
  liste.className = 'suggestions';
  SUGGESTIONS.forEach(([ic, texte], i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'suggestion';
    if (salut) {
      const brief = document.createElement('span');
      brief.className = 'brief';
      brief.setAttribute('aria-hidden', 'true');
      brief.textContent = `${salut.brief} ${String(i + 1).padStart(2, '0')}`;
      b.append(brief);
    }
    const t = document.createElement('span');
    t.className = 'suggestion-texte';
    t.textContent = texte;
    b.append(icone(ic), t);
    b.addEventListener('click', () => { saisie.value = texte; ajusterSaisie(); saisie.focus(); });
    liste.append(b);
  });
  // Premier lancement (aucun projet) : d'abord choisir un dossier ; les suggestions viendront ensuite.
  if (!etat.projet) vide.append(logo, titre, sous, projet, tuilesVide(true));
  else vide.append(logo, titre, sous, projet, liste);
  if (!salut && etat.projet) vide.append(tuilesVide());
  if (document.documentElement.classList.contains('anime-pret')) vide.classList.add('apparait');
  return vide;
}

/**
 * Grandes tuiles d'actions sous l'état vide de « Sobre » (à la place d'une liste de raccourcis) : un clic suffit.
 * `projetSeulement` : « Ouvrir un dossier… » et « Nouveau projet… » seulement (premier lancement, tout univers).
 * Les actions sont lues au clic (les modules sont tous créés d'ici là).
 */
function tuilesVide(projetSeulement = false) {
  const zone = document.createElement('div');
  zone.className = 'tuiles-vide';
  zone.setAttribute('role', 'group');
  zone.setAttribute('aria-label', 'Actions rapides');
  for (const [ic, libelle, aide, action] of /** @type {[string, string, string, () => void][]} */ ([
    ['plus', 'Nouvelle conversation', 'Repartir de zéro', () => nouvelleConversation()],
    ['folder-open', 'Ouvrir un dossier…', 'Travailler sur un dossier existant', () => { ouvrirDossier(); }],
    ['folder-plus', 'Nouveau projet…', 'Créer un dossier tout neuf', () => nouveauProjet()],
    ['orbite', 'Hologramme', 'Voir le projet en 3D', () => hologramme.ouvrir()],
    ['music', 'Musique', 'Choisir quoi écouter', () => lecteur.ouvrirPanneau()],
    ['mic', 'Mains libres', 'Parler à FORGE', () => voix.basculer()],
    ['command', 'Toutes les commandes', 'Chercher une action', () => palette.ouvrir(listeCommandes())],
    ['clavier', 'Raccourcis clavier', 'Pour aller plus vite', () => ouvrirRaccourcis()],
  ]).filter(([ic]) => !projetSeulement || ic === 'folder-open' || ic === 'folder-plus')) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tuile-action';
    const t = document.createElement('span');
    t.className = 'tuile-action-texte';
    const n = document.createElement('strong');
    n.textContent = libelle;
    const d = document.createElement('span');
    d.textContent = aide;
    t.append(n, d);
    b.append(icone(ic), t);
    b.addEventListener('click', action);
    zone.append(b);
  }
  return zone;
}

/** @type {VueConversation} */
var vue = new VueConversation($('fil'), $('fil-colonne'), (id, choix) => {
  if (!envoyerWs({ type: 'autoriser', conversation: etat.conversation, id, choix })) {
    vue.note('erreur', 'Pas de connexion au serveur : réponse non envoyée. Répondez à nouveau quand la connexion revient.');
    return false; // la carte (et le mini-HUD) redeviennent cliquables
  }
  Effets.signaler('autorisation-reponse', { ok: choix !== 'non' });
  alertes.fermerDemandes(); // la notification épinglée n'a plus d'objet
  publierEtat(); // le mini-HUD montre la réponse envoyée
  return true;
}, {
  construireVide,
  surDemande: (risque, demande) => { Effets.signaler('autorisation', { risque }); majStatut(); alertes.signaler({ type: 'demande', demande }); },
  dossier: () => etat.projet,
});
/** Ouvre la conversation d'une mission du journal de bord (en changeant de projet s'il le faut). @param {any} r */
async function ouvrirMission(r) {
  if (r.projet && r.projet !== etat.projet) {
    if (!barre.projets.includes(r.projet)) { apparence.toast('Ce projet n’est plus dans la liste'); return; }
    await barre.choisir(r.projet);
    if (etat.projet !== r.projet) return; // changement refusé (Claude travaille encore…)
  }
  ouvrirSession({ id: r.sessionId, titre: r.objectif, date: r.fin, depuisApp: true });
}

/** @type {ProgressionUI} */
var progression = new ProgressionUI({ api, apparence, vue, ouvrirMission, surChangement: () => publierEtat() });

const activite = new VueActivite($('actions'), $('activite-compte'), () => etat.projet);
activite.surRendu = () => {
  chrome?.poserSortie(derniereCommande(activite.index.values()));
  const n = activite.index.size;
  $('panneau-compte').textContent = n ? String(n) : '';
};

// Niveau de détail : Résumé / Normal / Détaillé (gardé sur cet ordinateur).
const DETAILS = ['resume', 'normal', 'detaille'];
let detail = params.get('detail') ?? (() => { try { return localStorage.getItem('mon-editeur.detail'); } catch { return null; } })() ?? 'resume';
if (!DETAILS.includes(detail)) detail = 'resume';
/** @param {string} d */
function poserDetail(d) {
  detail = d;
  try { localStorage.setItem('mon-editeur.detail', d); } catch { /* rien */ }
  for (const b of $('niveau-detail').querySelectorAll('[data-detail]')) {
    const on = /** @type {HTMLElement} */ (b).dataset.detail === d;
    b.setAttribute('aria-checked', String(on));
    /** @type {HTMLElement} */ (b).tabIndex = on ? 0 : -1;
  }
  activite.poserDetail(/** @type {any} */ (d));
  if (d === 'detaille') progression?.signaler('vue-detaillee'); // trophée « Œil de lynx »
  if (chrome) majStatut();
}
segmentClavier($('niveau-detail'), (b) => poserDetail(b.dataset.detail ?? 'resume'));
poserDetail(detail);

const pieces = new Pieces({
  zone: $('pieces'), erreur: $('erreur-pieces'), selecteur: /** @type {HTMLInputElement} */ ($('choix-fichiers')),
  depot: $('depot'), saisie, surLecture: () => afficherOccupe(),
  surDossier: () => apparence.toast('Pour ajouter un dossier comme projet, utilisez « Ouvrir un dossier… »'),
});
$('joindre').addEventListener('click', () => $('choix-fichiers').click());

// ───────── En-tête : titre, pastille d'état ─────────

/** @param {string|null} titre */
function poserTitre(titre) {
  const t = (titre ?? '').replace(/\s+/g, ' ').trim();
  const court = t ? (t.length > 80 ? `${t.slice(0, 80)}…` : t) : TITRE_DEFAUT;
  $('titre-conv').textContent = court;
  chrome?.poserTitreOnglet(court);
}
function titreParDefaut() {
  const t = $('titre-conv');
  const sr = t.querySelector('.sr-only');
  return (sr ? sr.textContent : t.textContent) === TITRE_DEFAUT;
}

const LIBELLES_STATUT = { pret: 'Prêt', travail: 'Claude travaille', attente: 'Attend votre réponse', erreur: 'Erreur' };
function majStatut() {
  /** @type {keyof LIBELLES_STATUT} */
  let s = 'pret';
  let texte = LIBELLES_STATUT.pret;
  if (!etat.connecte && etat.coupe) { s = 'erreur'; texte = 'Connexion perdue'; }
  else if (vue.demandesOuvertes > 0) { s = 'attente'; texte = LIBELLES_STATUT.attente; }
  else if (etat.occupe) { s = 'travail'; texte = LIBELLES_STATUT.travail; }
  else if (etat.erreurTour) { s = 'erreur'; texte = LIBELLES_STATUT.erreur; }
  etat.statut = s;
  const pastille = $('statut');
  if (pastille.dataset.etat !== s) pastille.dataset.etat = s;
  $('statut-texte').textContent = texte;
  const pied = $('laterale-pied');
  pied.dataset.etat = !etat.connecte ? 'coupe' : etat.occupe ? 'travail' : 'pret';
  $('pied-texte').textContent = !etat.connecte ? (etat.coupe ? 'Connexion perdue' : 'Connexion…') : etat.occupe ? 'Claude travaille…' : 'Claude Code est prêt';
  Effets.majLectures();
  chrome?.majBarreEtat({
    etat: s, occupe: etat.occupe, connecte: etat.connecte, coupe: etat.coupe, projet: etat.projet,
    actions: etat.tour ? etat.tour.actions : null, detail,
    theme: apparence.etat.univers.id === 'sobre' ? apparence.etat.preset.nom : apparence.etat.univers.nom,
  });
  publierEtat();
}

function afficherOccupe() {
  vue.poserTravail(etat.occupe && etat.connecte, etat.tour?.debut);
  $('arreter').hidden = !etat.occupe;
  $('envoyer').hidden = etat.occupe;
  /** @type {HTMLButtonElement} */ ($('envoyer')).disabled = etat.occupe || pieces.enLecture > 0;
  majStatut();
}

/** @param {boolean} occupe */
function poserOccupe(occupe) {
  etat.occupe = occupe;
  if (!occupe && etat.tour && etat.tour.fin === null) etat.tour.fin = Date.now();
  afficherOccupe();
}

/** @param {string|null} sessionId */
function poserSession(sessionId) {
  etat.sessionId = sessionId;
  memoire.ecrire('me-session', sessionId);
  barre.marquer(sessionId);
}

function majEtape() {
  etat.phrase = activite.phraseEnCours() ?? (vue.brouillon ? 'J’écris ma réponse…' : 'Je réfléchis…');
  vue.etapeTravail(etat.phrase);
  if (miniHud?.ouvert) publierEtat();
}

// ───────── Événements du serveur ─────────

const FRAPPE_MS = 55;
let derniereFrappe = -Infinity;

/** @param {any} e @param {boolean} direct false pendant la reconstruction */
function appliquer(e, direct) {
  switch (e?.type) {
    case 'init': if (typeof e.sessionId === 'string') poserSession(e.sessionId); break;
    case 'utilisateur': {
      const texte = String(e.texte ?? '');
      vue.messageUtilisateur(texte, Array.isArray(e.pieces) ? e.pieces.map(String) : [], direct);
      if (titreParDefaut() && texte.trim()) poserTitre(texte);
      break;
    }
    case 'texte':
      vue.delta(String(e.delta ?? ''), direct);
      if (direct) {
        // Un signal par 55 ms au plus (comme le son) : un message reçu en mille morceaux n'en émet pas mille.
        const n = performance.now();
        if (n - derniereFrappe >= FRAPPE_MS) { derniereFrappe = n; Effets.signaler('frappe'); majEtape(); }
      }
      break;
    case 'message': vue.message(String(e.texte ?? ''), direct); break;
    case 'outil': {
      const a = activite.outil(e);
      if (direct && a) { if (etat.tour) etat.tour.actions++; majEtape(); Effets.majLectures(); majStatut(); }
      break;
    }
    case 'resultat-outil': {
      const a = activite.resultat(e);
      if (direct) {
        if (etat.tour && testsReussis(a)) etat.tour.testsOk = true;
        majEtape();
      }
      break;
    }
    case 'fin':
      vue.terminerBrouillon();
      activite.cloreAttente();
      if (!e.ok) {
        if (e.erreur === 'Arrêté') vue.note('info', 'Vous avez arrêté Claude. Ce qui était déjà fait reste fait.');
        else vue.noteErreur('Claude s’est arrêté sur une erreur', 'Votre conversation est gardée : vous pouvez réessayer.', e.erreur ? String(e.erreur) : undefined);
      }
      if (direct) {
        etat.erreurTour = !e.ok && e.erreur !== 'Arrêté';
        etat.derniereErreur = etat.erreurTour ? String(e.erreur ?? '') || null : null;
        poserOccupe(false);
        alertes.signaler({ type: 'fin', ok: Boolean(e.ok), erreur: e.erreur ? String(e.erreur) : null, tour: etat.tour });
        barre.rafraichir();
        if (e.ok) Effets.signaler(etat.tour?.testsOk ? 'tests-ok' : 'tour-fini');
        if (e.ok) voix?.surFin(vue.dernierTexte);
        else if (etat.erreurTour) Effets.signaler('erreur');
      }
      break;
    case 'rapport': progression.rapport(e); break; // rapport de mission (calculé par le serveur)
    case 'autorisation-auto': activite.autoriseAuto(e.idOutil, String(e.raison ?? '')); break; // sans carte : badge
    default: break;
  }
  hologramme?.surEvenement(e, direct); // constellation du projet : lu, modifié, cherché…
}

function viderAffichage() {
  vue.vider();
  activite.vider();
  etat.tour = null;
  etat.erreurTour = false;
  majStatut();
}

/**
 * Quitte la conversation affichée et la ferme côté serveur. Si Claude travaille encore, on demande d'abord :
 * le laisser tourner hors de vue n'est pas permis. @returns {boolean} false si l'utilisateur reste
 */
function quitter() {
  if (etat.occupe) {
    if (!confirm("Claude travaille encore. L'arrêter et quitter cette conversation ?")) return false;
    if (etat.conversation) envoyerWs({ type: 'arreter', conversation: etat.conversation });
  }
  if (etat.conversation) envoyerWs({ type: 'fermer', conversation: etat.conversation });
  etat.conversation = null;
  etat.attente = null;
  etat.texteEnVol = null;
  poserSession(null);
  poserOccupe(false);
  viderAffichage();
  poserTitre(null);
  return true;
}

const barre = new BarreLaterale({
  api,
  projetInitial: params.get('projet') ?? memoire.lire('me-projet'),
  surProjet: (projet) => {
    if (etat.projet !== null && !quitter()) return false;
    etat.projet = projet;
    memoire.ecrire('me-projet', projet);
    $('ariane-projet').textContent = nomProjet(projet);
    $('ariane-projet').title = projet;
    hologramme?.surProjet();
    vue.rafraichirVide();
    majStatut();
    if (!$('tiroir').hidden) apparence.chargerAutorisations(); // règles du nouveau projet
    return true;
  },
  surOuvrir: (session) => ouvrirSession(session),
  surNouvelle: () => nouvelleConversation(),
  toast: (t) => apparence.toast(t),
  surNouveauProjet: () => nouveauProjet(),
});

// « Nouveau projet… » : le serveur crée le dossier, FORGE l'ouvre et commence une nouvelle conversation.
const fenetreNouveauProjet = new NouveauProjetUI({
  api, emplacement: () => barre.emplacement, toast: (t) => apparence.toast(t),
  surCree: async (chemin, projets) => {
    if (await barre.ajouterEtChoisir(chemin, projets)) { apparence.toast(`Projet « ${nomProjet(chemin)} » créé et ouvert`); nouvelleConversation(); }
  },
});
function nouveauProjet() { apparence.fermerLateraleMobile(); fenetreNouveauProjet.ouvrir(); }
/** « Ouvrir un dossier… » (sélecteur de Windows) : le dossier choisi devient le projet ouvert. */
async function ouvrirDossier() { if (await barre.ouvrirDossier()) nouvelleConversation(); }

// ───────── Habillage « éditeur de code » et palette de commandes ─────────

const palette = new Palette();

/** @param {import('./barre-laterale.js').Session} session */
function ouvrirSession(session) {
  apparence.fermerLateraleMobile();
  if (session.id === etat.sessionId && etat.conversation) return;
  if (!quitter()) return;
  poserSession(session.id);
  poserTitre(session.titre);
  ouvrir(session.id, true);
}
function nouvelleConversation() { apparence.fermerLateraleMobile(); if (quitter()) saisie.focus(); }

/** @param {import('./barre-laterale.js').Session} s */
const entreeSession = (s) => ({
  libelle: s.titre, detail: `${dateRelative(s.date)}${s.depuisApp ? '' : ' · ailleurs'}`, icone: 'message',
  actif: s.id === etat.sessionId, action: () => ouvrirSession(s),
});

const listeSessions = () => ({
  indication: 'Ouvrir une conversation de l’historique (tapez une partie du titre)',
  entrees: () => barre.sessions.map(entreeSession),
});
const listeProjets = () => ({
  indication: 'Changer de projet',
  entrees: () => barre.projets.map((p) => ({ libelle: nomProjet(p), detail: p, icone: 'folder', actif: p === etat.projet, action: () => { barre.choisir(p); } })),
});
const LIBELLES_DETAIL = { resume: 'Résumé', normal: 'Normal', detaille: 'Détaillé' };
const listeDetails = () => ({
  indication: 'Niveau de détail du panneau d’activité',
  entrees: () => DETAILS.map((d) => ({
    libelle: LIBELLES_DETAIL[/** @type {keyof LIBELLES_DETAIL} */ (d)],
    detail: d === 'resume' ? 'actions semblables regroupées' : d === 'normal' ? 'cartes à ouvrir' : 'tout ouvert',
    icone: 'layers', actif: d === detail, action: () => { poserDetail(d); apparence.basculerActivite(true); },
  })),
});
const listeThemes = () => ({
  indication: 'Choisir un univers ou un thème « Sobre »',
  entrees: () => {
    const r = apparence.r;
    const sobre = r.univers === 'sobre';
    const actif = apparence.etat.preset.id;
    return [
      ...Theme.PRESETS.map((/** @type {any} */ p) => ({
        categorie: 'Sobre', libelle: p.nom, detail: p.mode === 'clair' ? 'clair' : 'sombre', icone: p.mode === 'clair' ? 'sun' : 'moon',
        actif: sobre && p.id === actif,
        action: () => {
          if (p.mode === 'clair') r.presetClair = p.id; else r.presetSombre = p.id;
          r.mode = p.mode;
          r.univers = 'sobre';
          r.accent = null;
          apparence.appliquer();
        },
      })),
      ...Theme.UNIVERS.filter((/** @type {any} */ u) => u.id !== 'sobre').map((/** @type {any} */ u) => ({
        categorie: 'Univers', libelle: u.nom, detail: u.accroche, icone: 'sparkles', actif: r.univers === u.id,
        action: () => { r.univers = u.id; r.accent = null; apparence.appliquer().then(() => Effets.demarrage({ force: true })); },
      })),
    ];
  },
});

const listeCommandes = () => ({
  indication: 'Tapez une commande, ou le titre d’une conversation',
  entrees: (/** @type {string} */ requete) => {
    const sobre = apparence.r.univers === 'sobre';
    const bas = apparence.r.disposition.panneau === 'bas';
    /** @type {any[]} */
    const l = [
      { categorie: 'Conversation', libelle: 'Nouvelle conversation', icone: 'plus', action: nouvelleConversation },
      { categorie: 'Conversation', libelle: 'Ouvrir une conversation de l’historique…', icone: 'messages', action: listeSessions },
      ...(etat.occupe ? [{ categorie: 'Conversation', libelle: 'Arrêter Claude', icone: 'square', action: () => { if (etat.conversation) envoyerWs({ type: 'arreter', conversation: etat.conversation }); } }] : []),
      { categorie: 'Conversation', libelle: 'Aller à la saisie du message', icone: 'pencil', action: () => saisie.focus() },
      { categorie: 'Projet', libelle: 'Changer de projet…', icone: 'folder', action: listeProjets },
      { categorie: 'Projet', libelle: 'Ouvrir un dossier…', detail: 'choisir un dossier de l’ordinateur', icone: 'folder-open', action: () => { ouvrirDossier(); } },
      { categorie: 'Projet', libelle: 'Nouveau projet…', detail: 'créer un dossier tout neuf', icone: 'folder-plus', action: () => nouveauProjet() },
      { categorie: 'Projet', libelle: 'Ajouter un projet par son chemin…', icone: 'pencil', action: () => ajouterProjet() },
      { categorie: 'Affichage', libelle: 'Basculer la barre latérale', raccourci: 'Ctrl+B', icone: 'panel-left', action: () => apparence.basculerLaterale() },
      { categorie: 'Affichage', libelle: 'Basculer le panneau d’activité', raccourci: 'Ctrl+J', icone: bas ? 'panel-bottom' : 'panel-right', action: () => apparence.basculerActivite() },
      { categorie: 'Affichage', libelle: bas ? 'Placer le panneau à droite' : 'Placer le panneau en bas', icone: bas ? 'panel-right' : 'panel-bottom', action: () => { apparence.regler('disposition.panneau', bas ? 'droite' : 'bas'); apparence.basculerActivite(true); } },
      ...(sobre ? [
        { categorie: 'Affichage', libelle: 'Afficher la sortie de la dernière commande', icone: 'terminal', action: () => { apparence.basculerActivite(true); chrome.ongletPanneau('sortie'); } },
        { categorie: 'Affichage', libelle: 'Conversations', raccourci: 'Ctrl+Maj+E', icone: 'messages', action: () => chrome.activerVue('conversations') },
        { categorie: 'Affichage', libelle: 'Rechercher dans l’historique', raccourci: 'Ctrl+Maj+F', icone: 'search', action: () => chrome.activerVue('recherche') },
        { categorie: 'Affichage', libelle: 'Projets', icone: 'folders', action: () => chrome.activerVue('projets') },
      ] : []),
      { categorie: 'Affichage', libelle: 'Niveau de détail…', icone: 'layers', action: listeDetails },
      { categorie: 'Hologramme', libelle: 'Hologramme : ouvrir', detail: 'constellation 3D des fichiers du projet', raccourci: 'Ctrl+Maj+H', icone: 'orbite', action: () => hologramme.ouvrir() },
      { categorie: 'Hologramme', libelle: 'Hologramme : plein écran', detail: 'Échap pour sortir', icone: 'agrandir', action: () => hologramme.pleinEcran(true) },
      { categorie: 'Hologramme', libelle: 'Hologramme : suivre Claude', detail: 'la vue glisse vers le fichier en cours', icone: 'viser', actif: hologramme.suivreClaude, action: () => hologramme.suivre() },
      ...(miniHud.disponible ? [{ categorie: 'Affichage', libelle: 'Ouvrir le mini-HUD', raccourci: 'Ctrl+Maj+M', icone: 'pip', action: () => { ouvrirMiniHud(); } }] : []),
      { categorie: 'Missions', libelle: 'Journal de bord', detail: 'Mark, XP, série, missions récentes', icone: 'chart', action: () => progression.ouvrir('journal') },
      { categorie: 'Missions', libelle: 'Salle des trophées', icone: 'trophy', action: () => progression.ouvrir('trophees') },
      { categorie: 'Préférences', libelle: 'Changer d’univers ou de thème…', icone: 'palette', action: listeThemes },
      ...(sobre ? [{ categorie: 'Préférences', libelle: apparence.etat.mode === 'clair' ? 'Passer en thème sombre' : 'Passer en thème clair', icone: apparence.etat.mode === 'clair' ? 'moon' : 'sun', action: () => $('bascule-mode').click() }] : []),
      { categorie: 'Préférences', libelle: 'Personnaliser l’apparence…', icone: 'settings', action: () => apparence.ouvrirTiroir() },
      { categorie: 'Préférences', libelle: 'Autorisations…', icone: 'shield', action: () => { apparence.ouvrirTiroir(); apparence.allerA('autor'); } },
      { categorie: 'Aide', libelle: 'Raccourcis clavier', raccourci: 'Ctrl+/', icone: 'clavier', action: () => ouvrirRaccourcis() },
      ...lecteur.entreesPalette(),
      ...voix.entreesPalette(),
      { categorie: 'Application', libelle: 'Quitter FORGE', icone: 'power', action: quitterForge },
    ];
    // En tapant, les conversations de l'historique se cherchent aussi par leur titre.
    if (requete.trim()) l.push(...barre.sessions.map((s) => ({ ...entreeSession(s), categorie: 'Ouvrir' })));
    return l;
  },
});

/** « Quitter FORGE » : arrête le serveur (Claude compris) après confirmation, puis le dit à la place de la page. */
async function quitterForge() {
  const question = etat.occupe
    ? 'Claude travaille encore. Quitter FORGE l’arrêtera. Quitter quand même ?'
    : 'Quitter FORGE ? Le serveur s’arrête ; relancez-le depuis son icône.';
  if (!confirm(question)) return;
  etat.arrete = true;
  const r = await api('POST', '/api/quitter');
  if (!r.ok) {
    etat.arrete = false;
    vue.note('erreur', `FORGE n’a pas pu s’arrêter : ${r.corps?.erreur ?? 'serveur injoignable'}`);
    return;
  }
  afficherArret();
}

/** Remplace la page par « FORGE est arrêté ». */
function afficherArret() {
  $('bandeau').hidden = true;
  const ecran = document.createElement('div');
  ecran.className = 'ecran-arret';
  ecran.setAttribute('role', 'status');
  const titre = document.createElement('p');
  titre.className = 'ecran-arret-titre';
  titre.textContent = 'FORGE est arrêté.';
  const suite = document.createElement('p');
  suite.textContent = 'Vous pouvez fermer cette fenêtre.';
  ecran.append(titre, suite);
  document.body.append(ecran);
  document.title = 'FORGE (arrêté)';
}

/** Montre le formulaire « Ajouter un projet » (vue Projets dans « Sobre »). */
function ajouterProjet() {
  if (apparence.r.univers === 'sobre') chrome.activerVue('projets', { focus: false });
  else { apparence.basculerLaterale(true); barre.montrerProjets(true); }
  /** @type {HTMLDetailsElement} */ (document.querySelector('.ajout-projet')).open = true;
  $('chemin-projet').focus();
}

/** @type {ChromeEditeur} */
var chrome = new ChromeEditeur({
  apparence, barre, palette, listeCommandes, listeThemes, listeProjets, listeDetails,
  nouvelle: nouvelleConversation, ouvrirSession,
  actions: {
    holo: () => hologramme.ouvrir(), musique: () => lecteur.ouvrirPanneau(), missions: () => progression.ouvrir('journal'),
    raccourcis: () => ouvrirRaccourcis(),
  },
});
apparence.majDisposition();
majStatut();

/** @type {HologrammeUI} */
var hologramme = new HologrammeUI({ api, apparence, activite, chrome, bus, projet: () => etat.projet });

// ───────── Mini-HUD flottant et alertes Windows ─────────

/** Ce que le mini-HUD doit montrer (lu à chaque événement du bus). */
function etatMiniHud() {
  const enAttente = vue.demandesEnAttente();
  const premiere = enAttente[0];
  return {
    etat: etat.statut, phrase: etat.phrase, tour: etat.tour, connecte: etat.connecte,
    erreur: !etat.connecte && etat.coupe ? 'Connexion perdue' : etat.derniereErreur,
    demande: premiere?.demande ?? null, repondu: premiere?.repondu ?? null, autres: Math.max(0, enAttente.length - 1),
    xp: progression.resumeMiniHud(),
    voix: voix?.etatMiniHud() ?? null,
  };
}

const alertes = new Alertes({
  voulues: () => apparence.r.anim.notifications,
  conversation: () => etat.conversation,
  etat: () => etat.statut,
  arrete: () => etat.arrete,
  miniHudOuvert: () => miniHud.ouvert,
  bus,
});

/** @type {MiniHud} */
var miniHud = new MiniHud({
  etat: etatMiniHud,
  bus,
  appliquerTheme: (racine) => { Theme.appliquerTheme(apparence.r, racine); },
  musique: { etat: () => lecteur.etatAffiche(), basculer: () => { lecteur.basculer(); } },
  actions: {
    arreter: () => { if (etat.conversation) envoyerWs({ type: 'arreter', conversation: etat.conversation }); },
    revenir: () => { window.focus(); },
    repondre: (id, choix) => vue.repondreA(id, choix),
  },
  surChangement: (ouvert, parUtilisateur) => {
    $('ouvrir-minihud').setAttribute('aria-pressed', String(ouvert));
    if (ouvert) { suiviMiniHud.ouvertCeTour = true; cacherInviteMiniHud(); progression.signaler('mini-hud'); }
    else if (parUtilisateur) suiviMiniHud.fermeCeTour = true; // ne plus le proposer pendant ce tour
  },
});

/** Ouvre le mini-HUD (geste de l'utilisateur). */
async function ouvrirMiniHud() {
  const ok = await miniHud.ouvrir();
  if (!ok) apparence.toast('Edge n’a pas pu ouvrir le mini-HUD.');
}

/** Mini-HUD pendant le tour en cours (remis à zéro à chaque envoi) : ouvert, fermé par vous, invitation montrée. */
const suiviMiniHud = { ouvertCeTour: false, fermeCeTour: false, inviteCeTour: false };

let minuteurInvite = 0;
function cacherInviteMiniHud() { clearTimeout(minuteurInvite); $('invite-minihud').hidden = true; }

/**
 * « Quand je quitte FORGE des yeux » : Edge n'ouvre une fenêtre flottante que juste après un geste (clic, touche,
 * environ 5 secondes). Si on part aussitôt après « Envoyer », elle s'ouvre ; sinon FORGE propose un bouton.
 */
async function quitteDesYeux() {
  if (!doitOuvrirSeul({
    option: apparence.r.anim.miniHudAuto, disponible: miniHud.disponible, ouvert: miniHud.ouvert, etat: etat.statut,
    fermeCeTour: suiviMiniHud.fermeCeTour,
  })) return;
  if (await miniHud.ouvrir()) return;
  if (!doitInviter({ ouvert: miniHud.ouvert, ouvertCeTour: suiviMiniHud.ouvertCeTour, inviteCeTour: suiviMiniHud.inviteCeTour })) return;
  suiviMiniHud.inviteCeTour = true;
  const invite = $('invite-minihud');
  invite.hidden = false;
  clearTimeout(minuteurInvite);
  minuteurInvite = window.setTimeout(cacherInviteMiniHud, 30000);
}

addEventListener('pagehide', () => miniHud.fermer());
// Trophée « DJ » : chaque source de musique effectivement écoutée.
bus.addEventListener('musique', () => { if (lecteur.musique.lecture) progression.signaler('musique', apparence.r.musique.source); });

if (miniHud.disponible) {
  $('ouvrir-minihud').hidden = false;
  $('ouvrir-minihud').addEventListener('click', () => { ouvrirMiniHud(); });
  $('invite-minihud').addEventListener('click', () => { cacherInviteMiniHud(); ouvrirMiniHud(); });
  addEventListener('blur', () => { quitteDesYeux(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) quitteDesYeux(); });
  bus.addEventListener('etat', () => { if (etat.statut === 'pret' && !$('invite-minihud').hidden) cacherInviteMiniHud(); });
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || !e.shiftKey || e.altKey || e.key.toLowerCase() !== 'm') return;
    e.preventDefault();
    ouvrirMiniHud();
  });
}

function envoyer() {
  const texte = saisie.value.trim();
  const jointes = pieces.pieces;
  if ((!texte && jointes.length === 0) || etat.occupe || pieces.enLecture > 0) return;
  if (!etat.connecte) { vue.note('erreur', 'Pas de connexion au serveur : message non envoyé.'); return; }
  if (!etat.projet) { vue.note('erreur', 'Choisissez un projet.'); return; }
  saisie.value = '';
  ajusterSaisie();
  etat.entreesEnVol = pieces.detacher();
  etat.tour = { debut: Date.now(), fin: null, actions: 0, testsOk: false };
  etat.erreurTour = false;
  Object.assign(suiviMiniHud, { ouvertCeTour: miniHud.ouvert, fermeCeTour: false, inviteCeTour: false });
  poserOccupe(true); // la bulle « Vous » arrive avec l'événement `utilisateur` renvoyé par le serveur
  Effets.signaler('travail-debut');
  if (etat.conversation) {
    etat.texteEnVol = texte;
    etat.piecesEnVol = jointes;
    envoyerWs({ type: 'envoyer', conversation: etat.conversation, texte, pieces: jointes });
  } else {
    ouvrir(etat.sessionId, false, texte, jointes);
  }
}

$('composeur').addEventListener('submit', (ev) => { ev.preventDefault(); envoyer(); });
saisie.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); envoyer(); }
});
$('arreter').addEventListener('click', () => {
  if (etat.conversation) envoyerWs({ type: 'arreter', conversation: etat.conversation });
});

// ───────── Dictée ─────────

installerDictee({
  bouton: /** @type {HTMLButtonElement} */ ($('micro')), boite: $('dictee'), provisoire: $('dictee-texte'),
  barres: $('onde'), anneau: $('micro-anneau'), temps: $('dictee-temps'), saisie,
  reduit: () => apparence.mouvementReduit, note: (message) => vue.note('erreur', message),
  local: { voulue: () => voix.dicteeLocale, modele: () => voix.adresseModele },
});

// ───────── Voix mains libres (100 % locale) ─────────

/** @type {VoixUI} */
var voix = new VoixUI({
  apparence, api, bus, entete: /** @type {HTMLElement} */ (document.querySelector('.entete')), composeur: $('composeur'),
  toast: (t) => apparence.toast(t),
  actions: {
    saisie, ajusterSaisie, envoyer: () => envoyer(), occupe: () => etat.occupe,
    arreterClaude: () => { if (etat.conversation) envoyerWs({ type: 'arreter', conversation: etat.conversation }); },
    nouvelle: () => nouvelleConversation(), hologramme: () => hologramme.ouvrir(), miniHud: () => miniHud.ouvrir(),
    musique: { enLecture: () => !!lecteur.musique.lecture, basculer: () => { lecteur.basculer(); }, suivante: () => { lecteur.suivante(); } },
    univers: () => Theme.UNIVERS.map((/** @type {any} */ u) => ({ id: u.id, nom: u.nom })),
    changerUnivers: (id) => { apparence.r.univers = id; apparence.r.accent = null; apparence.appliquer(); },
    derniereReponse: () => vue.dernierTexte, demandes: () => vue.demandesEnAttente(),
    repondre: (id, choix) => vue.repondreA(id, choix),
    baisserMusique: () => lecteur.musique.baisser(), remonterMusique: () => lecteur.musique.remonter(),
  },
});

// ───────── Barre d'outils : un bouton pour chaque fonction, le reste dans « Plus » (⋯) ─────────

/** Toutes les actions de FORGE, rangées par thème (menu « Plus »). @returns {import('./barre-outils.js').EntreeMenu[]} */
function entreesMenuPlus() {
  const clair = apparence.etat.mode === 'clair';
  const musique = lecteur.etatAffiche();
  /** @type {import('./barre-outils.js').EntreeMenu[]} */
  const l = [
    { categorie: 'Conversation', libelle: 'Nouvelle conversation', icone: 'plus', action: nouvelleConversation },
    ...(etat.occupe ? [{ categorie: 'Conversation', libelle: 'Arrêter Claude', icone: 'square', action: () => { if (etat.conversation) envoyerWs({ type: 'arreter', conversation: etat.conversation }); } }] : []),
    { categorie: 'Conversation', libelle: 'Joindre des fichiers…', icone: 'paperclip', action: () => $('choix-fichiers').click() },
    { categorie: 'Projet', libelle: 'Ouvrir un dossier…', icone: 'folder-open', action: () => { ouvrirDossier(); } },
    { categorie: 'Projet', libelle: 'Nouveau projet…', icone: 'folder-plus', action: nouveauProjet },
    { categorie: 'Projet', libelle: 'Changer de projet…', icone: 'folder', action: () => palette.ouvrir(listeProjets()) },
    { categorie: 'Voix', libelle: 'Mains libres', icone: 'mic', raccourci: 'Ctrl+Maj+V', actif: !!apparence.r.voix?.mainsLibres, action: () => voix.basculer() },
    { categorie: 'Voix', libelle: 'Lire la dernière réponse à voix haute', icone: 'volume', action: () => voix.lireReponse() },
    { categorie: 'Affichage', libelle: 'Barre latérale', icone: 'panel-left', raccourci: 'Ctrl+B', action: () => apparence.basculerLaterale() },
    { categorie: 'Affichage', libelle: 'Panneau « Ce que fait Claude »', icone: apparence.r.disposition.panneau === 'bas' ? 'panel-bottom' : 'panel-right', raccourci: 'Ctrl+J', action: () => apparence.basculerActivite() },
    ...(miniHud.disponible ? [{ categorie: 'Affichage', libelle: 'Mini-HUD', icone: 'pip', raccourci: 'Ctrl+Maj+M', actif: miniHud.ouvert, action: () => { if (miniHud.ouvert) miniHud.fermer(); else ouvrirMiniHud(); } }] : []),
    { categorie: 'Affichage', libelle: 'Hologramme du projet', icone: 'orbite', raccourci: 'Ctrl+Maj+H', action: () => hologramme.ouvrir() },
    { categorie: 'Affichage', libelle: 'Hologramme en plein écran', icone: 'agrandir', action: () => hologramme.pleinEcran(true) },
    { categorie: 'Affichage', libelle: clair ? 'Thème sombre' : 'Thème clair', icone: clair ? 'moon' : 'sun', action: () => $('bascule-mode').click() },
    { categorie: 'Musique', libelle: musique.lecture ? 'Mettre la musique en pause' : 'Lancer la musique', icone: musique.lecture ? 'pause' : 'play', action: () => { lecteur.basculer(); } },
    { categorie: 'Musique', libelle: 'Morceau suivant', icone: 'skip-forward', action: () => { lecteur.suivante(); } },
    { categorie: 'Musique', libelle: 'Choisir la musique…', icone: 'music', action: () => lecteur.ouvrirPanneau() },
    { categorie: 'Missions', libelle: 'Journal de bord', icone: 'chart', action: () => progression.ouvrir('journal') },
    { categorie: 'Missions', libelle: 'Salle des trophées', icone: 'trophy', action: () => progression.ouvrir('trophees') },
    { categorie: 'Réglages', libelle: 'Personnaliser l’apparence', icone: 'palette', action: () => apparence.ouvrirTiroir() },
    { categorie: 'Réglages', libelle: 'Autorisations', icone: 'shield', action: () => { apparence.ouvrirTiroir(); apparence.allerA('autor'); } },
    { categorie: 'Réglages', libelle: 'Toutes les commandes', icone: 'command', raccourci: 'Ctrl+Maj+P', action: () => palette.ouvrir(listeCommandes()) },
    { categorie: 'Réglages', libelle: 'Raccourcis clavier', icone: 'clavier', raccourci: 'Ctrl+/', action: () => ouvrirRaccourcis() },
    { categorie: 'Application', libelle: 'Quitter FORGE', icone: 'power', action: quitterForge },
  ];
  return l;
}

const barreOutils = new BarreOutils({ entete: $('entete'), actions: /** @type {HTMLElement} */ (document.querySelector('.entete-actions')), entreesMenu: entreesMenuPlus });
// Ordre d'affichage et priorité (la plus haute reste le plus longtemps visible quand la fenêtre rétrécit).
for (const [id, el, priorite] of /** @type {[string, HTMLElement|null, number][]} */ ([
  ['nouvelle', $('outil-nouvelle'), 95], ['voix', document.getElementById('voix-indicateur'), 85],
  ['musique', lecteur.el.racine, 80], ['missions', document.getElementById('xp-entete'), 45],
  ['minihud', $('ouvrir-minihud'), 50], ['holo', $('outil-holo'), 70], ['mode', $('bascule-mode'), 40],
  ['perso', $('ouvrir-perso'), 90], ['palette', $('outil-palette'), 60], ['activite', $('bascule-activite'), 65],
])) if (el) barreOutils.declarer(id, el, priorite);
barreOutils.ranger();
bus.addEventListener('apparence', () => { barreOutils.largeurs.clear(); barreOutils.planifier(); });
$('outil-nouvelle').addEventListener('click', () => nouvelleConversation());
$('outil-holo').addEventListener('click', () => hologramme.ouvrir());
$('outil-palette').addEventListener('click', () => palette.ouvrir(listeCommandes()));
$('aide-raccourcis').addEventListener('click', () => ouvrirRaccourcis());
document.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.altKey || (e.key !== '/' && e.code !== 'Slash')) return;
  e.preventDefault();
  ouvrirRaccourcis();
});

// ───────── Démarrage ─────────

async function demarrer() {
  ajusterSaisie();
  majStatut();
  setTimeout(() => document.documentElement.classList.replace('demarrage', 'anime-pret'), 400);
  if (params.get('drawer') === '1') {
    apparence.ouvrirTiroir({ sansAnimation: true });
    const s = params.get('section');
    if (s) apparence.allerA(s);
  } else if (params.get('boot') !== '0') {
    Effets.demarrage({ force: params.get('boot') === '1' }); // une fois par session, passable d'un clic
  }
  if (!jeton) { vue.note('erreur', 'Jeton absent : ouvrez FORGE depuis son raccourci.'); return; }
  const sessionDemandee = params.get('session');
  const sessionGardee = memoire.lire('me-session');
  const projetGarde = memoire.lire('me-projet');
  try { await barre.charger(); } catch (err) { vue.note('erreur', String(/** @type {Error} */ (err).message)); }
  verifierClaude();
  if (sessionDemandee && SESSION_VALIDE.test(sessionDemandee)) poserSession(sessionDemandee);
  else if (sessionGardee && etat.projet === projetGarde) poserSession(sessionGardee);
  if (etat.sessionId) poserTitre(barre.titreDe(etat.sessionId));
  chrome.rafraichirRecherche();
  connecter();
  progression.charger().then(() => progression.signaler('univers', apparence.r.univers));
  // Paramètres d'adresse pour les captures : vue de la barre latérale, onglet du panneau, palette ouverte.
  const vueDemandee = params.get('vue');
  if (vueDemandee === 'conversations' || vueDemandee === 'recherche' || vueDemandee === 'projets') chrome.poserVue(vueDemandee, { focus: false });
  if (params.get('onglet') === 'sortie' || params.get('onglet') === 'hologramme') chrome.ongletPanneau(params.get('onglet') ?? 'activite');
  if (params.get('holo') === 'plein') hologramme.pleinEcran(true);
  if (params.get('palette') === '1') palette.ouvrir(listeCommandes(), params.get('requete') ?? '');
  if (params.get('projets') === '1') barre.montrerProjets(true);
  if (params.get('raccourcis') === '1') ouvrirRaccourcis();
  if (params.get('musique') === '1') lecteur.ouvrirPanneau();
  if (params.get('nouveau-projet') === '1') nouveauProjet();
  if (params.get('missions') === 'journal' || params.get('missions') === 'trophees') progression.charger().then(() => progression.ouvrir(/** @type {any} */ (params.get('missions'))));
}

/** Claude Code manque (nouvel ordinateur) : l'explication du serveur et le lien d'installation, au lieu d'une erreur obscure. */
async function verifierClaude() {
  const r = await api('GET', '/api/claude');
  if (!r.ok || r.corps?.trouve !== false) return;
  const boite = document.getElementById('claude-absent');
  const texte = document.getElementById('claude-absent-texte');
  const lien = document.getElementById('claude-absent-lien');
  if (!boite || !texte) return;
  texte.textContent = String(r.corps.message ?? '');
  if (lien instanceof HTMLAnchorElement && /^https:\/\//.test(String(r.corps.aide ?? ''))) lien.href = String(r.corps.aide);
  boite.hidden = false;
  document.getElementById('claude-absent-fermer')?.addEventListener('click', () => { boite.hidden = true; }, { once: true });
}

demarrer();
