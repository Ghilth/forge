// @ts-check
// Conversations ouvertes : un processus claude.exe chacune, diffusion aux onglets connectés.

import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { ProcessusClaude } from './processus-claude.js';
import { Autorisations, ecrireConfigMcp, supprimerConfigMcp } from './autorisations.js';
import { dossierDonnees, lireProjets, marquerSessionApp, sessionsApp } from './config.js';
import { construireContenu } from './pieces-jointes.js';
import { lireHistoriqueDate } from './transcription.js';
import { SuiviMission, insererRapportsPasses } from './missions.js';
import { creerPolitique } from './regles-projet.js';
import { MESSAGE_CLAUDE_ABSENT } from './trouver-claude.js';

/** @typedef {import('./evenements.js').EvenementUI} EvenementUI */
/** @typedef {{send: (donnees: string) => void, readyState: number}} Client */
/**
 * @typedef {{
 *   id: string, projet: string, sessionId: string|undefined, depuisAilleurs: boolean, nouvelle: boolean,
 *   marquee: boolean, processus: ProcessusClaude|null, autorisations: Autorisations, mcpConfig: string,
 *   clients: Set<Client>, evenements: EvenementUI[], envoiEnCours: boolean, mission: SuiviMission|null
 * }} Conversation
 */

export const EVENEMENTS_MAX = 2000;
const NOM_PIECE_MAX = 200;
const SESSION_VALIDE = /^[A-Za-z0-9-]{1,100}$/;
const CHOIX = new Set(['une-fois', 'toujours', 'projet', 'non']);

/** Erreur destinée à la page (message en français). */
class ErreurPage extends Error {}

/** @param {Client} client @param {any} message */
function envoyerA(client, message) {
  if (client.readyState !== 1) return;
  try { client.send(JSON.stringify(message)); } catch { /* client parti */ }
}

export class Conversations {
  /**
   * `progression` : reçoit chaque mission terminée (XP, trophées) ; `diffuserTous` : message pour tous les onglets
   * (progression), quelle que soit la conversation affichée.
   * `executable` + `argsAvant` : Claude Code imposé (tests) ; sinon `trouverClaude` le cherche au premier message
   * (et de nouveau tant qu'il manque : installé pendant que FORGE tourne, il est trouvé au message suivant).
   * @param {{executable?: string, argsAvant?: string[], trouverClaude?: () => Promise<import('./trouver-claude.js').LanceurClaude|null>,
   *   url: () => string, jeton: string,
   *   progression?: import('./progression.js').Progression, diffuserTous?: (message: any) => void}} options
   */
  constructor(options) {
    this.options = options;
    /** @type {Map<string, Conversation>} */
    this.ouvertes = new Map();
    this.nbLancements = 0;
    /** @type {{executable: string, argsAvant: string[]}|null} */
    this.lanceur = options.executable ? { executable: options.executable, argsAvant: options.argsAvant ?? [] } : null;
  }

  /** Claude Code à lancer (cherché une fois trouvé, gardé), ou null s'il n'est pas installé. */
  async trouverLanceur() {
    if (this.lanceur) return this.lanceur;
    const trouve = await this.options.trouverClaude?.().catch(() => null);
    if (trouve) this.lanceur = { executable: trouve.executable, argsAvant: trouve.argsAvant };
    return this.lanceur;
  }

  /** @param {string} id */
  trouver(id) {
    return this.ouvertes.get(id);
  }

  /** @param {Conversation} conv @param {any} message */
  #diffuser(conv, message) {
    for (const c of conv.clients) envoyerA(c, message);
  }

  /** Garde l'événement (bornée à EVENEMENTS_MAX) et le diffuse aux onglets. @param {Conversation} conv @param {EvenementUI} e */
  #ajouterEvenement(conv, e) {
    conv.evenements.push(e);
    if (conv.evenements.length > EVENEMENTS_MAX) conv.evenements.splice(0, conv.evenements.length - EVENEMENTS_MAX);
    this.#diffuser(conv, { type: 'evenement', conversation: conv.id, evenement: e });
  }

  /** Message reçu d'un onglet ; ne lève jamais. @param {Client} client @param {string} brut */
  async recevoir(client, brut) {
    /** @type {any} */
    let m;
    try { m = JSON.parse(brut); } catch { envoyerA(client, { type: 'erreur', message: 'Message illisible' }); return; }
    const conversation = typeof m?.conversation === 'string' ? m.conversation : undefined;
    try {
      switch (m?.type) {
        case 'ouvrir': await this.#ouvrir(client, m); break;
        case 'envoyer': await this.#envoyer(client, this.#exiger(conversation), m); break;
        case 'arreter': await this.#exiger(conversation).processus?.arreter(); break;
        case 'autoriser': {
          const conv = this.#exiger(conversation);
          if (typeof m.id === 'string' && CHOIX.has(m.choix)) conv.autorisations.repondre(m.id, m.choix);
          break;
        }
        case 'fermer': await this.fermer(this.#exiger(conversation).id); break;
        default: throw new ErreurPage('Type de message inconnu');
      }
    } catch (err) {
      const message = err instanceof ErreurPage ? err.message : `Erreur interne : ${/** @type {Error} */ (err).message}`;
      envoyerA(client, { type: 'erreur', ...(conversation ? { conversation } : {}), message });
    }
  }

  /** @param {string|undefined} id */
  #exiger(id) {
    const conv = id ? this.ouvertes.get(id) : undefined;
    if (!conv) throw new ErreurPage('Conversation introuvable');
    return conv;
  }

  /** @param {Client} client @param {any} m */
  async #ouvrir(client, m) {
    const { projet, sessionId } = m;
    if (typeof projet !== 'string') throw new ErreurPage('Projet manquant');
    const projets = await lireProjets();
    const connu = projets.find((p) => p.toLowerCase() === projet.toLowerCase());
    if (!connu) throw new ErreurPage('Projet inconnu');
    if (sessionId !== undefined && (typeof sessionId !== 'string' || !SESSION_VALIDE.test(sessionId))) {
      throw new ErreurPage('Identifiant de session invalide');
    }
    let conv = sessionId ? [...this.ouvertes.values()].find((c) => c.sessionId === sessionId) : undefined;
    if (!conv) conv = await this.#creer(connu, sessionId);
    conv.clients.add(client);
    envoyerA(client, {
      type: 'ouverte', conversation: conv.id, projet: conv.projet, sessionId: conv.sessionId ?? null,
      depuisAilleurs: conv.depuisAilleurs,
      etat: { evenements: conv.evenements, demandes: conv.autorisations.enAttente(), occupe: this.#occupe(conv) },
    });
  }

  /** @param {Conversation} conv */
  #occupe(conv) {
    return conv.envoiEnCours || Boolean(conv.processus?.occupe);
  }

  /** @param {string} projet @param {string|undefined} sessionId @returns {Promise<Conversation>} */
  async #creer(projet, sessionId) {
    const id = randomUUID();
    const dossier = join(dossierDonnees(), 'mcp');
    await mkdir(dossier, { recursive: true });
    await mkdir(join(dossierDonnees(), 'pieces'), { recursive: true }); // lisible par Claude (--add-dir)
    const mcpConfig = await ecrireConfigMcp(dossier, { url: this.options.url(), jeton: this.options.jeton, conversation: id });
    const depuisAilleurs = sessionId ? !(await sessionsApp()).has(sessionId) : false;
    // Conversation reprise : ses anciens messages, relus dans la transcription de Claude Code.
    // Chaque tour relu reçoit son rapport de mission (marqué passé : aucune XP de nouveau).
    const lus = sessionId ? await lireHistoriqueDate(projet, sessionId, EVENEMENTS_MAX).catch(() => ({ evenements: [], dates: [] })) : { evenements: [], dates: [] };
    const passes = lus.evenements.length ? insererRapportsPasses(lus.evenements, lus.dates, { projet, sessionId }) : [];
    // Une autre ouverture de la même session a pu aboutir pendant les attentes.
    const deja = sessionId ? [...this.ouvertes.values()].find((c) => c.sessionId === sessionId) : undefined;
    if (deja) { await supprimerConfigMcp(mcpConfig); return deja; }
    /** @type {Conversation} */
    const conv = {
      id, projet, sessionId, depuisAilleurs, nouvelle: !sessionId, marquee: false, processus: null,
      autorisations: new Autorisations({ politique: creerPolitique(projet) }), mcpConfig, clients: new Set(), evenements: passes, envoiEnCours: false,
      mission: null,
    };
    conv.autorisations.on('demande', (demande) => {
      conv.mission?.demande(demande.id, Date.now());
      this.#diffuser(conv, { type: 'demande', conversation: id, demande });
    });
    conv.autorisations.on('decision', (demande, choix) => conv.mission?.decision(demande, choix));
    // Autorisée sans carte (commande sûre, page web, règle du projet) : l'action le montre dans le panneau.
    conv.autorisations.on('auto', (a) => {
      conv.mission?.auto(a.raison);
      this.#ajouterEvenement(conv, /** @type {any} */ ({
        type: 'autorisation-auto', idOutil: typeof a.idOutil === 'string' ? a.idOutil : null, outil: a.outil, raison: a.raison,
      }));
    });
    // Réponse, annulation ou refus général (Claude arrêté) : l'attente s'arrête. Seule une vraie réponse compte
    // comme accordée ou refusée (événement `decision`) ; annulation et refus général n'en sont pas.
    conv.autorisations.on('close', (idDemande) => conv.mission?.finAttente(idDemande, Date.now()));
    conv.autorisations.on('close', (idDemande, raison) => this.#diffuser(conv, {
      type: 'demande-close', conversation: id, id: idDemande, ...(raison === 'annulee' ? { annulee: true } : {}),
    }));
    this.ouvertes.set(id, conv);
    return conv;
  }

  /** @param {Conversation} conv @param {{executable: string, argsAvant: string[]}} lanceur */
  #lancer(conv, lanceur) {
    const p = new ProcessusClaude({
      executable: lanceur.executable, argsAvant: lanceur.argsAvant,
      projet: conv.projet, sessionId: conv.sessionId, mcpConfig: conv.mcpConfig,
      // Les fichiers joints y sont copiés : Claude les lit sans demander d'autorisation.
      dossiersAjoutes: [join(dossierDonnees(), 'pieces')],
    });
    p.on('evenement', (/** @type {EvenementUI} */ e) => {
      if (e.type === 'init') {
        conv.sessionId = e.sessionId;
        if (conv.nouvelle && !conv.marquee) {
          conv.marquee = true;
          marquerSessionApp(e.sessionId).catch(() => {});
        }
      }
      conv.autorisations.politique?.noterEvenement?.(e); // fichiers de tests modifiés : les lanceurs redemandent
      conv.mission?.evenement(e, Date.now());
      this.#ajouterEvenement(conv, e);
      if (e.type === 'fin') this.#terminerMission(conv, e);
    });
    p.on('mort', () => conv.autorisations.toutRefuser());
    p.on('arrete', () => conv.autorisations.toutRefuser());
    p.demarrer();
    this.nbLancements++;
    conv.processus = p;
    return p;
  }

  /**
   * Fin du tour : rapport de mission (événement `rapport`, gardé avec les autres), XP et trophées calculés ici —
   * jamais par la page — puis annoncés à tous les onglets (`progression`).
   * @param {Conversation} conv @param {Extract<EvenementUI, {type: 'fin'}>} fin
   */
  #terminerMission(conv, fin) {
    const suivi = conv.mission;
    if (!suivi) return;
    conv.mission = null;
    suivi.sessionId = conv.sessionId ?? null;
    const rapport = suivi.terminer({ fin: Date.now(), ok: fin.ok, erreur: fin.erreur ?? null });
    /** @type {any} */
    let changement = null;
    const progression = this.options.progression;
    if (progression) {
      try {
        changement = progression.enregistrerMission(rapport);
        rapport.xp = changement.gain;
        rapport.detailXp = changement.detail;
        rapport.plafonne = changement.plafonne;
      } catch (err) { console.error('Progression :', /** @type {Error} */ (err).message); }
    }
    this.#ajouterEvenement(conv, /** @type {any} */ ({ type: 'rapport', rapport }));
    if (changement && progression) {
      this.options.diffuserTous?.({
        type: 'progression', mission: rapport.id, gain: changement.gain, niveauMonte: changement.niveauMonte,
        niveauAvant: changement.niveauAvant, trophees: changement.trophees, profil: progression.profil(),
      });
    }
  }

  /** @param {Client} client @param {Conversation} conv @param {any} m */
  async #envoyer(client, conv, m) {
    if (typeof m.texte !== 'string') throw new ErreurPage('Message vide');
    conv.clients.add(client);
    if (this.#occupe(conv)) throw new ErreurPage('Claude est déjà en train de répondre');
    conv.envoiEnCours = true;
    try {
      /** @type {any[]} */
      let contenu;
      try {
        contenu = await construireContenu(m.texte, Array.isArray(m.pieces) ? m.pieces : [], 'base64');
      } catch (err) {
        throw new ErreurPage(/** @type {Error} */ (err).message); // pièce refusée : message français, aucun tour lancé
      }
      const p = conv.processus;
      const vivant = p && p.enfant && !p.termine && !p.arretDemande;
      const lanceur = vivant ? null : await this.trouverLanceur();
      if (!vivant && !lanceur) throw new ErreurPage(MESSAGE_CLAUDE_ABSENT);
      if (!this.ouvertes.has(conv.id)) return; // fermée pendant la préparation
      const cible = vivant ? p : this.#lancer(conv, /** @type {{executable: string, argsAvant: string[]}} */ (lanceur));
      // Le message lui-même, pour tous les onglets (et ceux qui se reconnecteront) : le flux de Claude ne le renvoie pas.
      const noms = (Array.isArray(m.pieces) ? m.pieces : []).map((/** @type {any} */ x) => String(x.nom).slice(0, NOM_PIECE_MAX));
      this.#ajouterEvenement(conv, noms.length ? { type: 'utilisateur', texte: m.texte, pieces: noms } : { type: 'utilisateur', texte: m.texte });
      conv.mission = new SuiviMission({ texte: m.texte, debut: Date.now(), projet: conv.projet, sessionId: conv.sessionId ?? null });
      cible.envoyer(contenu);
    } finally {
      conv.envoiEnCours = false;
    }
  }

  /** Ferme une conversation : processus arrêté, demandes refusées, config MCP supprimée. @param {string} id */
  async fermer(id) {
    const conv = this.ouvertes.get(id);
    if (!conv) return;
    this.ouvertes.delete(id);
    conv.autorisations.toutRefuser();
    await conv.processus?.arreter();
    await supprimerConfigMcp(conv.mcpConfig);
  }

  /** L'onglet s'est déconnecté. @param {Client} client */
  retirerClient(client) {
    for (const conv of this.ouvertes.values()) conv.clients.delete(client);
  }

  /** Claude travaille-t-il dans au moins une conversation ? */
  occupee() {
    return [...this.ouvertes.values()].some((c) => this.#occupe(c));
  }

  async fermerTout() {
    await Promise.all([...this.ouvertes.keys()].map((id) => this.fermer(id)));
  }
}
