// @ts-check
// Liaison WebSocket avec le serveur : connexion et reconnexion, ouverture d'une conversation (ou reprise d'une
// session), réception des événements, erreurs et renvoi d'un message perdu. Le protocole est celui du serveur
// (`serveur/conversations.js`) ; l'affichage reste à l'application, passée en dépendances.

import { decisionReconnexion } from './conversation.js';

const AVERTISSEMENT_AILLEURS = "Cette conversation vient d'un autre programme. Fermez-la là-bas avant de continuer.";
const RECONNEXION_MS = 3000;

/**
 * @typedef {Object} DependancesLiaison
 * @property {any} etat état partagé de l'application (ws, connecte, conversation, sessionId, attente, envois en vol…)
 * @property {string} jeton
 * @property {import('./conversation.js').VueConversation} vue
 * @property {import('./activite.js').VueActivite} activite
 * @property {import('./pieces.js').Pieces} pieces
 * @property {import('./barre-laterale.js').BarreLaterale} barre
 * @property {HTMLTextAreaElement} saisie
 * @property {HTMLElement} bandeau bandeau « liaison perdue »
 * @property {(e: any, direct: boolean) => void} appliquer
 * @property {(id: string|null) => void} poserSession
 * @property {(occupe: boolean) => void} poserOccupe
 * @property {(titre: string|null) => void} poserTitre
 * @property {() => boolean} titreParDefaut
 * @property {() => void} majEtape
 * @property {() => void} majStatut
 * @property {() => void} afficherOccupe
 * @property {() => void} ajusterSaisie
 * @property {(m: any) => void} [surProgression] XP, Mark, trophées (pour tous les onglets, quelle que soit la conversation)
 */

/**
 * Les dépendances sont lues au moment de l'appel (objet à accesseurs) : certaines n'existent qu'après la création.
 * @param {DependancesLiaison} d
 */
export function creerLiaison(d) {
  /** @param {any} message */
  function envoyerWs(message) {
    if (!d.etat.ws || d.etat.ws.readyState !== WebSocket.OPEN) return false;
    d.etat.ws.send(JSON.stringify(message));
    return true;
  }

  /** @param {string|null} sessionId @param {boolean} reconstruire @param {string} [texte] @param {import('./pieces.js').PieceJointe[]} [piecesJointes] */
  function ouvrir(sessionId, reconstruire, texte, piecesJointes) {
    if (!d.etat.projet) return;
    d.etat.attente = { sessionId, reconstruire, texte, pieces: piecesJointes };
    envoyerWs({ type: 'ouvrir', projet: d.etat.projet, ...(sessionId ? { sessionId } : {}) });
  }

  /** @param {any} m */
  function surOuverte(m) {
    const a = d.etat.attente;
    if (!a || (a.sessionId && m.sessionId !== a.sessionId)) return; // réponse périmée
    d.etat.attente = null;
    const memeConversation = m.conversation === d.etat.conversation;
    d.etat.conversation = m.conversation;
    if (m.sessionId) d.poserSession(m.sessionId);
    if (a.reconstruire || memeConversation) {
      d.vue.vider();
      d.activite.vider();
      if (m.depuisAilleurs) d.vue.note('avertissement', AVERTISSEMENT_AILLEURS);
      const evenements = Array.isArray(m.etat?.evenements) ? m.etat.evenements : [];
      // D'abord les anciens messages relus dans la transcription (`passe`), puis ceux de cette ouverture.
      const fin = evenements.findIndex((/** @type {any} */ e) => !e?.passe);
      const nbPasses = fin === -1 ? evenements.length : fin;
      evenements.slice(0, nbPasses).forEach((/** @type {any} */ e) => d.appliquer(e, false));
      if (nbPasses > 0) {
        d.vue.terminerBrouillon();
        d.activite.cloreAttente();
        d.vue.note('info', 'Conversation reprise : les messages ci-dessus sont les précédents.');
      }
      evenements.slice(nbPasses).forEach((/** @type {any} */ e) => d.appliquer(e, false));
      for (const dem of Array.isArray(m.etat?.demandes) ? m.etat.demandes : []) d.vue.demande(dem);
      if (d.titreParDefaut()) d.poserTitre(d.barre.titreDe(d.etat.sessionId));
    } else {
      // Serveur relancé : la conversation est neuve, on garde l'affichage mais plus rien n'est en attente.
      d.vue.cloreTout();
    }
    if (m.etat?.occupe && !d.etat.tour) {
      // Tour rejoint en cours de route : ses actions déjà faites comptent (événements de cette ouverture).
      const deCeTour = Array.isArray(m.etat?.evenements) ? m.etat.evenements.filter((/** @type {any} */ e) => !e?.passe && e?.type === 'outil').length : 0;
      d.etat.tour = { debut: Date.now(), fin: null, actions: deCeTour, testsOk: false };
    }
    d.poserOccupe(Boolean(m.etat?.occupe));
    d.majEtape();
    if (a.texte !== undefined) {
      d.etat.texteEnVol = a.texte;
      d.etat.piecesEnVol = a.pieces ?? [];
      d.poserOccupe(true);
      envoyerWs({ type: 'envoyer', conversation: m.conversation, texte: a.texte, pieces: d.etat.piecesEnVol });
    }
  }

  /** L'envoi n'a pas abouti : le texte et les pièces reviennent dans la zone de saisie. */
  function restaurerEnvoi() {
    const texte = d.etat.texteEnVol;
    if (texte !== null && texte !== '') d.saisie.value = d.saisie.value ? `${texte}\n${d.saisie.value}` : texte;
    d.ajusterSaisie();
    d.pieces.rattacher(d.etat.entreesEnVol);
    d.etat.entreesEnVol = [];
  }

  /** @param {any} m */
  function surErreur(m) {
    if (m.conversation && m.conversation !== d.etat.conversation) return;
    if (!m.conversation && d.etat.attente) {
      // L'ouverture a échoué (projet inconnu…) : le message éventuel n'est pas parti.
      const perdu = d.etat.attente.texte !== undefined;
      if (perdu) { d.etat.texteEnVol = d.etat.attente.texte ?? ''; restaurerEnvoi(); d.etat.texteEnVol = null; }
      d.etat.attente = null;
      d.vue.note('erreur', String(m.message ?? 'Erreur'));
      if (perdu) d.poserOccupe(false);
      return;
    }
    const texte = d.etat.texteEnVol;
    const piecesPerdues = d.etat.piecesEnVol;
    d.etat.texteEnVol = null;
    d.etat.piecesEnVol = [];
    if (m.message === 'Conversation introuvable' && texte !== null) {
      // Fermée ailleurs (autre onglet, serveur relancé) : on la rouvre et on renvoie le message.
      d.etat.conversation = null;
      ouvrir(d.etat.sessionId, false, texte, piecesPerdues);
      return;
    }
    d.vue.note('erreur', String(m.message ?? 'Erreur'));
    if (texte !== null) {
      d.etat.texteEnVol = texte;
      restaurerEnvoi();
      d.etat.texteEnVol = null;
    }
    if (texte !== null && !String(m.message).includes('déjà en train')) d.poserOccupe(false);
  }

  /** @param {MessageEvent} ev */
  function surMessage(ev) {
    /** @type {any} */
    let m;
    try { m = JSON.parse(String(ev.data)); } catch { return; }
    if (m.type === 'ouverte') { surOuverte(m); return; }
    if (m.type === 'erreur') { surErreur(m); return; }
    if (m.type === 'progression') { d.surProgression?.(m); return; }
    if (!m.conversation || m.conversation !== d.etat.conversation) return;
    if (m.type === 'evenement') {
      d.etat.texteEnVol = null;
      d.etat.piecesEnVol = [];
      d.pieces.liberer(d.etat.entreesEnVol);
      d.etat.entreesEnVol = [];
      d.appliquer(m.evenement, true);
    } else if (m.type === 'demande') d.vue.demande(m.demande, true);
    else if (m.type === 'demande-close') { d.vue.demandeClose(String(m.id), m.annulee === true); d.majStatut(); }
  }

  function connecter() {
    const ws = new WebSocket(`ws://${location.host}/ws?jeton=${encodeURIComponent(d.jeton)}`);
    d.etat.ws = ws;
    ws.addEventListener('open', () => {
      d.etat.connecte = true;
      d.bandeau.hidden = true;
      const reconstruire = d.etat.premiereConnexion;
      d.etat.premiereConnexion = false;
      d.afficherOccupe();
      const decision = decisionReconnexion(d.etat);
      if (decision === 'rouvrir') ouvrir(/** @type {string} */ (d.etat.sessionId), reconstruire);
      else if (decision === 'perdue') {
        // Coupure avant que le tour ait donné une session : impossible de le rejoindre.
        d.etat.conversation = null;
        d.etat.texteEnVol = null;
        d.vue.cloreTout();
        d.vue.terminerBrouillon();
        d.poserOccupe(false);
        d.vue.note('erreur', 'La conversation en cours a été perdue');
      } else if (decision === 'oublier') d.etat.conversation = null; // le prochain envoi en ouvrira une
    });
    ws.addEventListener('message', surMessage);
    ws.addEventListener('close', () => {
      if (d.etat.ws !== ws || d.etat.arrete) return; // « Quitter FORGE » : ni bandeau ni reconnexion
      d.etat.connecte = false;
      d.etat.coupe = true;
      d.etat.attente = null;
      d.bandeau.hidden = false;
      d.afficherOccupe();
      setTimeout(connecter, RECONNEXION_MS);
    });
  }

  return { envoyerWs, ouvrir, connecter };
}
