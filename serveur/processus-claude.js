// @ts-check
// Un processus `claude.exe` de longue durée par conversation (mode -p stream-json).

import { EventEmitter } from 'node:events';
import { spawn, execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { traduire } from './evenements.js';
import { MESSAGE_CLAUDE_ABSENT } from './trouver-claude.js';

const ARGS_FIXES = [
  '-p',
  '--input-format', 'stream-json',
  '--output-format', 'stream-json',
  '--verbose',
  '--include-partial-messages',
  // `default` (et non `acceptEdits`, qui accepte aussi d'office suppressions et déplacements dans le dossier de
  // travail) : toute commande passe par la carte d'autorisation ; seules lecture et modification de fichiers
  // dans le projet (et la lecture des pièces jointes) sont pré-autorisées (`reglesAutorisees`), sauf l'écriture
  // dans `.claude/` et `.git/` du projet, toujours demandée (`reglesADemander`).
  '--permission-mode', 'default',
  '--permission-prompt-tool', 'mcp__mon_editeur__autoriser',
];
/** Outils à règle de chemin : `Read` couvre aussi Glob/Grep, `Edit` couvre Write, MultiEdit et NotebookEdit. */
const OUTILS_FICHIERS = ['Read', 'Edit'];
/** Caractères qui casseraient une règle (virgule, motifs, parenthèses ; les espaces passent, vérifié) : pas de règle, la carte demandera. */
const CHEMIN_DOUTEUX = /[,()[\]{}*?]/;

/**
 * Règle de chemin absolu au format des permissions Claude Code : `C:\\a\\b` → `//c/a/b/**`
 * (Windows normalisé en POSIX, `//` = racine du système de fichiers ; chemin résolu d'abord). `null` si le chemin
 * n'est pas sûr à écrire (caractères douteux, chemin réseau).
 * @param {string} dossier @returns {string|null}
 */
export function cheminDeRegle(dossier) {
  // Chemin réseau (UNC `\\serveur\partage`, `//serveur/partage`) : pas de règle, la carte demandera.
  if (/^[\\/]{2}/.test(dossier)) return null;
  let p = resolve(dossier).replace(/\\/g, '/').replace(/\/+$/, '');
  if (p.startsWith('//')) return null;
  const lecteur = /^([A-Za-z]):\//.exec(p);
  if (lecteur) p = `/${lecteur[1].toLowerCase()}${p.slice(2)}`;
  if (!p.startsWith('/') || CHEMIN_DOUTEUX.test(p)) return null;
  return `/${p}/**`;
}

/**
 * Règles `allow` : lecture et modification dans le projet ; **lecture seule** dans les dossiers ajoutés
 * (pièces jointes : Claude n'a pas à y écrire).
 * @param {string} projet @param {string[]} [dossiersLecture] @returns {string[]}
 */
export function reglesAutorisees(projet, dossiersLecture = []) {
  const p = cheminDeRegle(projet);
  return [
    ...(p ? OUTILS_FICHIERS.map((outil) => `${outil}(${p})`) : []),
    ...dossiersLecture.map(cheminDeRegle).filter((c) => c !== null).map((c) => `Read(${c})`),
  ];
}

/** Dossiers du projet dont une écriture peut faire exécuter des commandes plus tard (réglages, hooks). */
const DOSSIERS_SENSIBLES = ['.claude', '.git'];

/**
 * Règles `ask` (prioritaires sur `allow`) : écrire dans `projet/.claude/**` ou `projet/.git/**` passe toujours par
 * la carte — une règle `allow`, un hook de réglages ou un hook git écrit là s'appliquerait à la conversation
 * suivante ou au prochain commit, sans carte. `CLAUDE.md` reste libre (travail normal).
 * @param {string} projet @returns {string[]}
 */
export function reglesADemander(projet) {
  const p = cheminDeRegle(projet);
  if (!p) return []; // pas de règle allow sur ce projet : tout passe déjà par la carte
  const racine = p.slice(0, -'/**'.length);
  return DOSSIERS_SENSIBLES.map((d) => `Edit(${racine}/${d}/**)`);
}

/**
 * Toute commande git passe par l'outil de carte de FORGE (règles `ask`) : Claude Code autorise seul certaines
 * commandes git « en lecture » (`git status`), sans voir qu'une configuration du dépôt (core.pager, core.fsmonitor…)
 * peut leur faire lancer un programme. FORGE lit cette configuration avant d'autoriser (serveur/classement.js).
 */
export const REGLES_GIT = ['Bash(git:*)', 'PowerShell(git:*)'];

/** Réglages passés par `--settings` (chaîne JSON). @param {string} projet @returns {string} */
export function reglagesGeneres(projet) {
  return JSON.stringify({ permissions: { ask: [...reglesADemander(projet), ...REGLES_GIT] } });
}
const STDERR_MAX = 8 * 1024;

/**
 * `taskkill` : commande d'arrêt sous Windows (remplacée par les tests).
 * `dossiersAjoutes` : dossiers lisibles en plus du projet (`--add-dir`), ex. celui des pièces jointes.
 * @typedef {{executable: string, projet: string, sessionId?: string, mcpConfig: string, argsAvant?: string[], taskkill?: string,
 *   dossiersAjoutes?: string[]}} OptionsProcessus
 */

/** @param {OptionsProcessus} options @returns {string[]} */
export function construireArgs(options) {
  return [
    ...(options.argsAvant ?? []),
    ...ARGS_FIXES,
    ...reglesAutorisees(options.projet, options.dossiersAjoutes ?? []).flatMap((r) => ['--allowedTools', r]),
    '--settings', reglagesGeneres(options.projet),
    // `--add-dir` prend plusieurs valeurs : chacune a le sien, toujours suivi d'une autre option.
    ...(options.dossiersAjoutes ?? []).flatMap((d) => ['--add-dir', d]),
    '--mcp-config', options.mcpConfig,
    ...(options.sessionId ? ['--resume', options.sessionId] : []),
  ];
}

export class ProcessusClaude extends EventEmitter {
  /** @param {OptionsProcessus} options */
  constructor(options) {
    super();
    this.options = options;
    /** @type {string|undefined} */
    this.sessionId = options.sessionId;
    this.occupe = false;
    /** @type {import('node:child_process').ChildProcessWithoutNullStreams|null} */
    this.enfant = null;
    this.termine = false;
    this.arretDemande = false;
    this.stderr = '';
    this.tampon = '';
    /** @type {Promise<void>|null} */
    this.promesseArret = null;
  }

  demarrer() {
    if (this.enfant) return;
    const { executable, projet } = this.options;
    const enfant = spawn(executable, construireArgs(this.options), {
      cwd: projet, shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.enfant = enfant;
    enfant.stdout.setEncoding('utf8');
    enfant.stderr.setEncoding('utf8');
    enfant.stdout.on('data', (/** @type {string} */ morceau) => this.#lire(morceau));
    enfant.stderr.on('data', (/** @type {string} */ morceau) => {
      this.stderr = (this.stderr + morceau).slice(-STDERR_MAX);
    });
    // EPIPE si le processus meurt avant l'écriture : traité par close/error.
    enfant.stdin.on('error', () => {});
    enfant.on('error', (err) => {
      const manquant = /** @type {any} */ (err).code === 'ENOENT';
      const message = manquant ? `Claude Code introuvable (${executable}). ${MESSAGE_CLAUDE_ABSENT}` : `Claude Code n'a pas pu démarrer : ${err.message}`;
      this.stderr = message;
      this.#finaliser(null, message);
    });
    enfant.on('close', (code) => this.#finaliser(code, null));
  }

  /** @param {string} morceau */
  #lire(morceau) {
    this.tampon += morceau;
    let i;
    while ((i = this.tampon.indexOf('\n')) !== -1) {
      const ligne = this.tampon.slice(0, i).replace(/\r$/, '');
      this.tampon = this.tampon.slice(i + 1);
      if (ligne.trim()) this.#traiter(ligne);
    }
  }

  /** @param {string} ligne */
  #traiter(ligne) {
    for (const e of traduire(ligne)) {
      if (e.type === 'init') this.sessionId = e.sessionId;
      if (e.type === 'fin') this.occupe = false;
      this.emit('evenement', e);
    }
  }

  /** Fin du processus (close ou error). @param {number|null} code @param {string|null} message */
  #finaliser(code, message) {
    if (this.termine) return;
    this.termine = true;
    if (this.tampon.trim()) this.#traiter(this.tampon.replace(/\r$/, ''));
    this.tampon = '';
    if (this.arretDemande) return; // arreter() émet `arrete` lui-même
    const stderr = message ?? this.stderr;
    if (this.occupe) {
      this.occupe = false;
      const erreur = message ?? (this.stderr.trim() || `Claude Code s'est arrêté (code ${code})`);
      this.emit('evenement', { type: 'fin', ok: false, erreur });
    }
    this.emit('mort', { code, stderr });
  }

  /** @param {any[]} contenu */
  envoyer(contenu) {
    if (!this.enfant || this.termine || this.arretDemande) throw new Error("Claude Code n'est pas démarré");
    const ligne = JSON.stringify({ type: 'user', message: { role: 'user', content: contenu }, parent_tool_use_id: null }) + '\n';
    this.occupe = true;
    this.enfant.stdin.write(ligne, 'utf8');
  }

  /** @returns {Promise<void>} */
  arreter() {
    if (this.promesseArret) return this.promesseArret;
    const enfant = this.enfant;
    if (!enfant || this.termine) return Promise.resolve();
    this.arretDemande = true;
    this.promesseArret = new Promise((resolve) => {
      const fini = () => {
        this.termine = true;
        if (this.occupe) {
          this.occupe = false;
          this.emit('evenement', { type: 'fin', ok: false, erreur: 'Arrêté' });
        }
        this.emit('arrete');
        resolve();
      };
      if (enfant.exitCode !== null || enfant.signalCode !== null) { fini(); return; }
      enfant.once('close', fini);
      if (process.platform === 'win32' && enfant.pid) {
        // taskkill en échec (introuvable, refusé…) : on tue au moins le processus direct, sinon arreter() ne finirait jamais.
        execFile(this.options.taskkill ?? 'taskkill', ['/pid', String(enfant.pid), '/T', '/F'], { windowsHide: true }, (err) => {
          if (err) enfant.kill();
        });
      } else {
        enfant.kill();
      }
    });
    return this.promesseArret;
  }
}
