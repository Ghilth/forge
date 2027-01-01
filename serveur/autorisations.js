// @ts-check
// Demandes d'autorisation en attente et règles « toujours » d'une conversation (en mémoire seulement).
// Avec une `politique` (serveur/regles-projet.js) : une demande « sûre » ou couverte par une règle du projet passe
// sans carte (événement `auto`) ; « Toujours pour ce projet » (choix `projet`) crée la règle du projet.

import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { writeFile, rm } from 'node:fs/promises';
import { join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * @typedef {{id: string, outil: string, entree: any, idOutil?: string, resume: string,
 *   niveau?: 'sur'|'verifier'|'attention', memorisable?: boolean, note?: string}} Demande
 * @typedef {'une-fois'|'toujours'|'projet'|'non'} Choix
 * @typedef {{niveau: 'sur'|'verifier'|'attention', memorisable: boolean, auto: string|null, note?: string, updatedInput?: any}} Examen
 * `updatedInput` : entrée réellement exécutée quand la demande passe sans carte (git : options de garde ajoutées).
 * @typedef {{examiner: (d: {outil: string, entree: any}) => Promise<Examen>, memoriser: (d: {outil: string, entree: any}) => Promise<boolean>,
 *   noterEvenement?: (e: any) => void}} Politique
 */
/** @typedef {{behavior: 'allow', updatedInput: any} | {behavior: 'deny', message: string}} Decision */

const RESUME_MAX = 80;

/** @param {string} outil @param {any} entree */
function resumer(outil, entree) {
  const e = entree && typeof entree === 'object' ? entree : {};
  if (outil === 'Bash' && typeof e.command === 'string') {
    const c = e.command.length > RESUME_MAX ? e.command.slice(0, RESUME_MAX) + ' …' : e.command;
    return `Commande : ${c}`;
  }
  if (typeof e.file_path === 'string') return `${outil} ${basename(e.file_path.replace(/\\/g, '/'))}`;
  if (typeof e.url === 'string') return `${outil} ${e.url}`;
  if (typeof e.pattern === 'string') return `${outil} ${e.pattern}`;
  return outil;
}

/** @param {string} outil @param {any} entree @returns {string|null} */
function cleRegle(outil, entree) {
  if (outil !== 'Bash') return outil;
  return typeof entree?.command === 'string' ? `Bash:${entree.command}` : null;
}

export class Autorisations extends EventEmitter {
  /** @param {{politique?: Politique|null}} [options] */
  constructor(options = {}) {
    super();
    this.politique = options.politique ?? null;
    /** Dernière règle du projet en cours d'écriture : la demande suivante l'attend avant d'être examinée. */
    this.memoire = Promise.resolve();
    /** @type {Map<string, {demande: Demande, resoudre: (d: Decision) => void}>} */
    this.attente = new Map();
    /** @type {Set<string>} */
    this.regles = new Set();
  }

  /**
   * `signal` : la requête qui attend la décision est partie (processus MCP mort…) → la demande est annulée.
   * @param {{outil: string, entree: any, idOutil?: string}} p @param {AbortSignal} [signal] @returns {Promise<Decision>}
   */
  demander({ outil, entree, idOutil }, signal) {
    const cle = cleRegle(outil, entree);
    if (cle !== null && this.regles.has(cle)) {
      return Promise.resolve({ behavior: 'allow', updatedInput: entree });
    }
    if (!this.politique) return this.#attendre({ outil, entree, idOutil }, null, signal);
    const politique = this.politique;
    return this.memoire.then(() => politique.examiner({ outil, entree })).then((examen) => {
      if (examen.auto && examen.niveau !== 'attention') {
        this.emit('auto', { outil, entree, idOutil, raison: examen.auto, niveau: examen.niveau });
        return /** @type {Decision} */ ({ behavior: 'allow', updatedInput: examen.updatedInput ?? entree });
      }
      return this.#attendre({ outil, entree, idOutil }, examen, signal);
    }, () => this.#attendre({ outil, entree, idOutil }, null, signal)); // politique en panne : la carte demande
  }

  /**
   * @param {{outil: string, entree: any, idOutil?: string}} p @param {Examen|null} examen
   * @param {AbortSignal} [signal] @returns {Promise<Decision>}
   */
  #attendre({ outil, entree, idOutil }, examen, signal) {
    /** @type {Demande} */
    const demande = { id: randomUUID(), outil, entree, idOutil, resume: resumer(outil, entree) };
    if (examen) {
      demande.niveau = examen.niveau;
      demande.memorisable = examen.memorisable && examen.niveau !== 'attention';
      if (examen.note) demande.note = examen.note;
    }
    return new Promise((resoudre) => {
      this.attente.set(demande.id, { demande, resoudre });
      this.emit('demande', demande);
      if (signal?.aborted) this.annuler(demande.id);
      else signal?.addEventListener('abort', () => this.annuler(demande.id), { once: true });
    });
  }

  /**
   * `projet` (Toujours pour ce projet) : refusé — la demande reste en attente — sans politique ou si la demande
   * n'est pas mémorisable (niveau attention…). @param {string} id @param {Choix} choix
   */
  repondre(id, choix) {
    const e = this.attente.get(id);
    if (!e) return false;
    if (choix === 'projet' && (!this.politique || e.demande.memorisable !== true)) return false;
    this.attente.delete(id);
    const { demande } = e;
    if (choix === 'non') {
      e.resoudre({ behavior: 'deny', message: "Refusé par l'utilisateur" });
    } else {
      const cle = choix === 'toujours' ? cleRegle(demande.outil, demande.entree) : null;
      if (cle !== null) this.regles.add(cle);
      if (choix === 'projet' && this.politique) {
        this.memoire = this.politique.memoriser({ outil: demande.outil, entree: demande.entree })
          .then(() => {}, (err) => console.error('Règle du projet :', err instanceof Error ? err.message : err));
      }
      e.resoudre({ behavior: 'allow', updatedInput: demande.entree });
    }
    this.emit('decision', demande, choix); // rapport de mission : accordée ou refusée
    this.emit('close', id);
    return true;
  }

  /**
   * Plus personne n'attend la réponse : la demande disparaît, sans règle ni décision transmise ;
   * `close` (raison `annulee`) prévient les onglets. @param {string} id
   */
  annuler(id) {
    const e = this.attente.get(id);
    if (!e) return false;
    this.attente.delete(id);
    e.resoudre({ behavior: 'deny', message: 'Demande annulée' }); // personne ne la lit : la promesse se termine
    this.emit('close', id, 'annulee');
    return true;
  }

  enAttente() {
    return [...this.attente.values()].map((e) => e.demande);
  }

  toutRefuser() {
    for (const [id, e] of [...this.attente]) {
      this.attente.delete(id);
      e.resoudre({ behavior: 'deny', message: 'Conversation fermée' });
      this.emit('close', id);
    }
  }
}

const CHEMIN_MCP = fileURLToPath(new URL('./mcp-autoriser.js', import.meta.url));

/**
 * Écrit le fichier `--mcp-config` ; l'env porte les variables lues par mcp-autoriser.js.
 * @param {string} dossier @param {{url: string, jeton: string, conversation: string}} env
 */
export async function ecrireConfigMcp(dossier, env) {
  if (!/^[A-Za-z0-9_-]+$/.test(env.conversation)) throw new Error('Identifiant de conversation invalide');
  const chemin = join(dossier, `mcp-${env.conversation}.json`);
  const config = {
    mcpServers: {
      mon_editeur: {
        command: process.execPath,
        args: [CHEMIN_MCP],
        env: {
          MON_EDITEUR_URL: env.url,
          MON_EDITEUR_JETON: env.jeton,
          MON_EDITEUR_CONVERSATION: env.conversation,
        },
      },
    },
  };
  await writeFile(chemin, JSON.stringify(config), { encoding: 'utf8', mode: 0o600 });
  return chemin;
}

/** Supprime le fichier de config (il contient le jeton) ; sans erreur s'il n'existe plus.
 * @param {string} chemin */
export async function supprimerConfigMcp(chemin) {
  await rm(chemin, { force: true });
}
