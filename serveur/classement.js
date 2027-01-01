// @ts-check
// Classement d'une demande d'autorisation — source unique côté serveur (décisions du 30/12/2026, revue de sécurité) :
//   sur       : peut passer sans carte si le réglage de sa catégorie est allumé
//               (lecture : git en lecture, lister, lire ; tests : lanceurs de tests, qui exécutent le code du projet ;
//                recherche : WebSearch ; web : WebFetch, coupé par défaut)
//   verifier  : carte ; « Toujours pour ce projet » possible (sauf exceptions : `memorisable`)
//   attention : carte ; jamais automatique, jamais mémorisable (destructeurs : logique de page/risque.js, partagée)
//
// Principe : tout est LISTE BLANCHE. Caractères (ASCII imprimable sans métacaractères), programmes, et pour chaque
// programme ses options exactes (git, GNU et PowerShell acceptent des abréviations : `--out` = `--output`, `-Wa` =
// `-Wait` ; une option absente de la liste, même abrégée, n'est donc jamais « sûre »). Chaque mot, et chaque valeur
// après `=` ou `:`, est vérifié comme un chemin : il doit rester dans le projet. Au moindre doute : « verifier ».
// Tableau des entrées et raisons : docs/notes-cli.md §8 et §8 bis.

import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { commandeDestructrice } from '../page/risque.js';

/** @typedef {'sur'|'verifier'|'attention'} Niveau */
/** @typedef {'lecture'|'tests'|'web'|'recherche'|null} Categorie */
/**
 * @typedef {{niveau: Niveau, categorie: Categorie, categories: Categorie[], memorisable: boolean, raison: string,
 *   entreeSure?: any}} Classement
 * `entreeSure` : entrée à renvoyer en `updatedInput` (git : `-c core.fsmonitor=false -c core.pager=cat --no-pager`).
 */
/** @typedef {{projet?: string|null, existe?: (chemin: string) => boolean, lire?: (chemin: string) => string|null}} Contexte */

export const OUTILS_COMMANDE = new Set(['Bash', 'PowerShell']);
const OUTILS_MODIF = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const OUTILS_FICHIERS = new Set([...OUTILS_MODIF, 'Read', 'NotebookRead', 'Glob', 'Grep', 'LS']);
const COMMANDE_MAX = 2000;
const p = path.win32; // FORGE tourne sous Windows : chemins comparés sans casse, de façon déterministe

const lireParDefaut = (/** @type {string} */ c) => { try { return readFileSync(c, 'utf8'); } catch { return null; } };

// ───────── Découpage ─────────

/** Caractères permis : ASCII imprimable SANS `; < > ( ) { } [ ] $ \` ! # @ , ^` ni tabulation (liste positive). */
const CARACTERES_PERMIS = /^[A-Za-z0-9 _\-./\\:=+%~*?'"|&]*$/;
/** Redirections de la sortie d'erreur seulement, sans effet sur un fichier : remplacées par des espaces (même longueur). */
const REDIRECTIONS_ANODINES = /(^| )2>(&1|\/dev\/null| \/dev\/null|\$null| \$null|nul| nul)(?= |$)/gi;

/**
 * @typedef {{mots: string[], bornes: [number, number][], tube: boolean}} Morceau
 * `bornes` : début et fin de chaque mot dans la commande d'origine ; `tube` : reçoit la sortie du morceau précédent.
 */

/**
 * Découpe une commande en morceaux (`&&`, `||`, `|`) puis en mots (guillemets retirés). null si un seul caractère
 * sort de la liste positive ou si la grammaire étroite n'est pas respectée.
 * @param {string} commande @returns {Morceau[]|null}
 */
export function decouper(commande) {
  if (typeof commande !== 'string' || !commande.trim() || commande.length > COMMANDE_MAX) return null;
  const c = commande.replace(REDIRECTIONS_ANODINES, (m) => ' '.repeat(m.length));
  if (!CARACTERES_PERMIS.test(c)) return null;
  if (/\\['"]/.test(c) || c.includes('\\\\') || c.includes('//')) return null;
  /** @type {Morceau[]} */ const morceaux = [{ mots: [], bornes: [], tube: false }];
  let mot = '';
  let debut = -1;
  /** @type {"'"|'"'|null} */ let guillemet = null;
  let citations = 0; // passages entre guillemets dans le mot en cours
  let ouverture = -1;
  const finir = (/** @type {number} */ fin) => {
    if (debut >= 0) { const m = morceaux[morceaux.length - 1]; m.mots.push(mot); m.bornes.push([debut, fin]); }
    mot = ''; debut = -1; citations = 0;
  };
  for (let i = 0; i < c.length; i++) {
    const ch = c[i];
    // Entre guillemets : ni espace, ni autre guillemet. PowerShell 5.1 redécoupe un argument natif qui contient un
    // espace et un `"` (`'a b" --output=x'` arrive à git en trois mots) ; bash et PowerShell lisent `''`, `\"`
    // différemment. Un seul passage entre guillemets par mot, jamais vide.
    if (guillemet) {
      if (ch === guillemet) { if (i === ouverture + 1) return null; guillemet = null; continue; }
      if (ch === ' ' || ch === "'" || ch === '"') return null;
      mot += ch;
      continue;
    }
    if (ch === ' ') { finir(i); continue; }
    if (ch === "'" || ch === '"') {
      if (++citations > 1) return null;
      guillemet = ch; ouverture = i;
      if (debut < 0) debut = i;
      continue;
    }
    if (ch === '|' || ch === '&') {
      const double = c[i + 1] === ch;
      if (ch === '&' && !double) return null; // arrière-plan (bash), opérateur d'appel (PowerShell)
      finir(i);
      if (!morceaux[morceaux.length - 1].mots.length) return null;
      morceaux.push({ mots: [], bornes: [], tube: !double });
      if (double) i++;
      continue;
    }
    if (ch === '\\' && (i + 1 >= c.length || c[i + 1] === ' ')) return null;
    if (debut < 0) debut = i;
    mot += ch;
  }
  if (guillemet) return null;
  finir(c.length);
  if (morceaux.some((m) => !m.mots.length)) return null;
  return morceaux;
}

// ───────── Chemins ─────────

/** `/c/Users/x` (Git Bash) → `C:/Users/x`. @param {string} s */
const depuisMsys = (s) => (/^\/[a-zA-Z](\/|$)/.test(s) ? `${s[1].toUpperCase()}:${s.slice(2) || '/'}` : s);
/** Noms de périphériques Windows (lire `CON` attend le clavier ; `NUL`, `COM1`…). */
const PERIPHERIQUE = /^(con|prn|aux|nul|com[0-9]|lpt[0-9]|conin\$|conout\$|clock\$)(\..*)?$/i;

/** @param {string} chemin @param {string} projet */
function dans(chemin, projet) {
  const a = chemin.toLowerCase();
  const b = projet.toLowerCase().replace(/[\\/]+$/, '');
  return a === b || a.startsWith(`${b}\\`);
}

/** Valeurs à vérifier dans un mot : le mot entier et tout ce qui suit chaque `=` ou `:` (sauf le `:` d'un lecteur `C:`). @param {string} mot */
function fragments(mot) {
  const l = [mot];
  for (let i = 0; i < mot.length; i++) {
    if ((mot[i] === '=' || mot[i] === ':') && !(mot[i] === ':' && i === 1 && /[A-Za-z]/.test(mot[0]))) l.push(mot.slice(i + 1));
  }
  return l;
}

/**
 * Un fragment est-il sans danger : pas un périphérique, et, s'il ressemble à un chemin, dans le projet pour chaque
 * dossier courant possible ? @param {string} v @param {string[]} dossiers @param {string|null} projet
 */
function fragmentSur(v, dossiers, projet) {
  if (!v) return true;
  if (v.startsWith('~')) return false; // dossier personnel (bash)
  const segments = v.split(/[\\/]/);
  if (segments.some((s) => PERIPHERIQUE.test(s.replace(/[. ]+$/, '')))) return false;
  if (v === './...') return true; // motif de `go test ./...` : le dossier courant et ses sous-dossiers
  // Windows retire points et espaces en fin de nom (`.git. ` = `.git`) : un tel nom n'est jamais sûr.
  if (segments.some((s) => /[. ]$/.test(s) && s !== '.' && s !== '..')) return false;
  const chemin = /[\\/]/.test(v) || /^[A-Za-z]:/.test(v) || /^\.\.?$/.test(v) || v.startsWith('..');
  if (!chemin) return true;
  if (!projet) return false;
  if (v.includes('~')) return false; // dossier personnel, noms courts Windows (UTILIS~1)
  if (/^[A-Za-z]:(?![\\/])/.test(v)) return false; // `C:secret` : relatif au dossier courant du lecteur
  // Windows retire points et espaces en fin de nom ; un motif qui commence par un point peut désigner `..`.
  if (segments.some((s) => (/[. ]$/.test(s) && s !== '.' && s !== '..') || (s.startsWith('.') && /[*?]/.test(s)))) return false;
  const cible = depuisMsys(v);
  return dossiers.every((d) => dans(p.resolve(d, cible), projet));
}

/**
 * @param {string} mot @param {string[]} dossiers @param {string|null} projet
 * @param {boolean} applet argument d'une applet PowerShell : un lecteur `Env:`, `HKCU:`, `Function:` n'est jamais un fichier du projet
 */
function motSur(mot, dossiers, projet, applet = false) {
  if (mot.includes('::') || mot.startsWith('@')) return false; // fournisseur PowerShell (FileSystem::, Registry::)
  if (applet && fragments(mot).some((f) => /^[A-Za-z][A-Za-z0-9_]+:/.test(f))) return false;
  return fragments(mot).every((f) => fragmentSur(f, dossiers, projet));
}

// ───────── Options permises ─────────

/**
 * Liste blanche des options d'un programme.
 * `court` : options d'une lettre sans valeur (groupables : `-la`) ; `courtVal` : d'une lettre avec valeur (`-n 5`, `-n5`) ;
 * `long` : sans valeur ; `longVal` : avec valeur (`--x=v` ou `--x v`) ; `valeurs` : valeurs permises d'une option ;
 * `numerique` : `-20` ; `ps` : paramètres PowerShell (sans casse, `-Nom:valeur`) ; `positionnels` : nombre maximal ;
 * `minPositionnels` : nombre minimal (lecteurs : sans fichier, ils attendraient le clavier) ; `apresTiret` : autorise
 * `--` puis ces options et des mots libres, ou `'positionnels'` (puis des mots sans tiret).
 * @typedef {{court?: string, courtVal?: string, long?: string[], longVal?: string[], valeurs?: Record<string, string[]>,
 *   numerique?: boolean, ps?: boolean, positionnels?: number, minPositionnels?: number, apresTiret?: string[]|'positionnels'|null}} Spec
 */

/** @param {string[]} args @param {Spec} spec @param {boolean} tube @returns {{ok: boolean, positionnels: string[]}} */
function verifierOptions(args, spec, tube = false) {
  const non = { ok: false, positionnels: [] };
  /** @type {string[]} */ const pos = [];
  const long = new Set(spec.long ?? []);
  const longVal = new Set(spec.longVal ?? []);
  const valeurPermise = (/** @type {string} */ nom, /** @type {string} */ v) => !spec.valeurs?.[nom] || spec.valeurs[nom].includes(spec.ps ? v.toLowerCase() : v);
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--' && !spec.ps) {
      const reste = args.slice(i + 1);
      if (spec.apresTiret === 'positionnels') { if (reste.some((x) => x.startsWith('-'))) return non; pos.push(...reste); break; }
      const permises = spec.apresTiret;
      if (Array.isArray(permises)) { if (!reste.every((x) => !x.startsWith('-') || permises.includes(x.split('=')[0]))) return non; break; }
      return non;
    }
    if (!a.startsWith('-') || a === '-') { pos.push(a); continue; }
    if (spec.ps) {
      const k = a.indexOf(':');
      const nom = (k === -1 ? a : a.slice(0, k)).toLowerCase();
      if (long.has(nom)) { if (k !== -1) return non; continue; }
      if (longVal.has(nom)) {
        const v = k !== -1 ? a.slice(k + 1) : args[++i];
        if (v === undefined || !valeurPermise(nom, v)) return non;
        continue;
      }
      return non;
    }
    if (a.startsWith('--')) {
      const k = a.indexOf('=');
      const nom = k === -1 ? a : a.slice(0, k);
      if (k === -1 && long.has(nom)) continue;
      if (longVal.has(nom)) {
        const v = k !== -1 ? a.slice(k + 1) : args[++i];
        if (v === undefined || !valeurPermise(nom, v)) return non;
        continue;
      }
      return non;
    }
    if (spec.numerique && /^-\d+$/.test(a)) continue;
    // Groupe d'options d'une lettre (`-la`, `-n5`).
    for (let j = 1; j < a.length; j++) {
      const l = a[j];
      if (spec.court?.includes(l)) continue;
      if (spec.courtVal?.includes(l)) {
        const v = j + 1 < a.length ? a.slice(j + 1) : args[++i];
        if (v === undefined || !valeurPermise(`-${l}`, v)) return non;
        break;
      }
      return non;
    }
  }
  if (spec.positionnels !== undefined && pos.length > spec.positionnels) return non;
  if (!tube && spec.minPositionnels && pos.length < spec.minPositionnels) return non;
  return { ok: true, positionnels: pos };
}

// ───────── git ─────────

const GIT = /** @type {Record<string, Spec>} */ ({
  status: { court: 'sbv', courtVal: 'u', long: ['--short', '--branch', '--porcelain', '--long', '--verbose', '--ignored', '--no-renames', '--show-stash', '--ahead-behind'],
    longVal: ['--untracked-files'], valeurs: { '--untracked-files': ['no', 'normal', 'all'], '-u': ['no', 'normal', 'all'] }, apresTiret: 'positionnels' },
  diff: { court: 'wbRM', courtVal: 'U', long: ['--stat', '--shortstat', '--numstat', '--name-only', '--name-status', '--cached', '--staged', '--ignore-all-space',
    '--ignore-space-change', '--color', '--no-color', '--word-diff', '--summary', '--patch', '--check', '--minimal', '--no-renames'], longVal: ['--unified', '--diff-filter'],
  apresTiret: 'positionnels' },
  log: { court: 'p', courtVal: 'n', numerique: true, long: ['--oneline', '--graph', '--decorate', '--all', '--stat', '--shortstat', '--patch', '--name-only',
    '--name-status', '--reverse', '--first-parent', '--no-merges', '--merges', '--follow', '--abbrev-commit', '--color', '--no-color', '--no-decorate'],
  longVal: ['--max-count', '--format', '--pretty', '--author', '--grep', '--since', '--until', '--after', '--before', '--date', '--skip'], apresTiret: 'positionnels' },
  show: { court: 's', long: ['--stat', '--shortstat', '--name-only', '--name-status', '--oneline', '--no-patch', '--color', '--no-color', '--abbrev-commit'],
    longVal: ['--format', '--pretty', '--date'], apresTiret: 'positionnels' },
  'rev-parse': { long: ['--abbrev-ref', '--short', '--show-toplevel', '--git-dir', '--is-inside-work-tree', '--verify', '--show-prefix', '--show-cdup', '--absolute-git-dir', '--symbolic-full-name'],
    longVal: ['--short'] },
  blame: { court: 'wes', longVal: ['--date'], apresTiret: 'positionnels' },
  'ls-files': { court: 'mdoc', long: ['--others', '--modified', '--deleted', '--cached', '--exclude-standard', '--directory', '--full-name'], apresTiret: 'positionnels' },
  grep: { court: 'nilcwvEFI', courtVal: 'e', long: ['--line-number', '--ignore-case', '--count', '--files-with-matches', '--word-regexp', '--invert-match',
    '--extended-regexp', '--fixed-strings', '--untracked', '--cached'], apresTiret: 'positionnels' },
  branch: { court: 'arvl', long: ['--all', '--remotes', '--verbose', '--list', '--show-current', '--color', '--no-color'],
    longVal: ['--contains', '--no-contains', '--merged', '--no-merged', '--points-at', '--sort', '--format'] },
  remote: { court: 'v', long: ['--verbose'], positionnels: 0 },
});

/** Clés de `.git/config` qui font exécuter un programme ou charger un autre fichier de configuration. */
const GIT_CONFIG_DANGEREUSE = /^(core\.(fsmonitor|pager|editor|hookspath|sshcommand|gitproxy|askpass|attributesfile)|pager\..*|diff\.external|diff\..+\.(textconv|command)|filter\..*|sequence\.editor|gpg\..*program|interactive\.difffilter|include\..*|includeif\..*|merge\..+\.driver|credential\..*helper|uploadpack\..*|alias\..*)$/i;

/**
 * Le dépôt du projet a-t-il une configuration qui ferait exécuter quelque chose à git (pager, fsmonitor, textconv,
 * filtre, include…) ? Sans `.git/config` lisible (pas de dépôt, worktree, sous-module) : on ne sait pas → dangereux.
 * @param {string} projet @param {(c: string) => string|null} lire
 */
export function configGitDangereuse(projet, lire) {
  const texte = lire(p.join(projet, '.git', 'config'));
  if (texte === null) return true;
  let section = '';
  for (const brute of texte.split(/\r?\n/)) {
    const ligne = brute.replace(/^\s+/, '');
    if (!ligne || ligne.startsWith('#') || ligne.startsWith(';')) continue;
    const tete = /^\[\s*([^\]\s"]+)(?:\s+"((?:[^"\\]|\\.)*)")?\s*\]/.exec(ligne);
    if (tete) {
      section = tete[2] !== undefined ? `${tete[1]}.${tete[2]}` : tete[1];
      if (/^(include|includeif)$/i.test(tete[1])) return true;
      const reste = ligne.slice(tete[0].length).trim();
      if (reste && !reste.startsWith('#') && !reste.startsWith(';')) return true; // `[core] pager = x` sur la même ligne
      continue;
    }
    if (ligne.startsWith('[')) return true; // en-tête illisible : prudence
    const cle = /^([A-Za-z][A-Za-z0-9-]*)/.exec(ligne)?.[1];
    if (cle && GIT_CONFIG_DANGEREUSE.test(`${section}.${cle}`)) return true;
  }
  return false;
}

/** Options ajoutées à chaque git sûr (`updatedInput`) : ni fsmonitor, ni pager, ni diff externe, ni textconv. */
export const GIT_GARDE = '-c core.fsmonitor=false -c core.pager=cat --no-pager';
const GIT_DIFFS = new Set(['diff', 'log', 'show']);

/** @param {string[]} args @param {Etat} e */
function gitSur(args, e) {
  let i = 0;
  while (args[i] === '--no-pager' || args[i] === '-P') i++;
  const sous = args[i] ?? '';
  const spec = GIT[sous];
  if (!spec) return false;
  const r = verifierOptions(args.slice(i + 1), spec, true);
  if (!r.ok) return false;
  if (sous === 'branch' && r.positionnels.length && !args.slice(i + 1).some((a) => ['--list', '-l'].includes(a)
    || /^--(no-)?(contains|merged)|^--points-at/.test(a))) return false;
  // Un `cd` a pu mener dans un autre dépôt (sous-module, dépendance) dont la configuration n'a pas été lue.
  if (e.dossiers.length !== 1 || !e.projet || configGitDangereuse(e.projet, e.lire)) return false;
  e.git.push({ indexSous: i + 1, diff: GIT_DIFFS.has(sous) });
  return true;
}

// ───────── Scripts et lanceurs de tests ─────────

/** Scripts de projet sûrs : noms EXACTS (pas de `test-deploy`, `test:update`, `lint:fix`). */
export const SCRIPTS_SURS = new Set(['test', 't', 'tst', 'lint', 'typecheck', 'type-check', 'check-types', 'test:unit', 'test:ci',
  'test:integration', 'test:all', 'lint:check', 'lint:ci']);
/** Après `--` (arguments donnés au lanceur) : seulement des fichiers et ces options (ni `--watch`, ni `-u`, ni `--fix`). */
const OPTIONS_LANCEUR = ['--coverage', '--run', '--silent', '--verbose', '--bail', '--passWithNoTests', '--ci', '--runInBand', '-q', '-v', '-x'];

/** npm / pnpm / yarn. @param {boolean} scriptDirect `yarn lint` @returns {(args: string[]) => boolean} */
const scriptsSurs = (scriptDirect) => (args) => {
  const k = args.indexOf('--');
  const avant = k === -1 ? args : args.slice(0, k);
  const apres = k === -1 ? [] : args.slice(k + 1);
  if (!apres.every((a) => !a.startsWith('-') || OPTIONS_LANCEUR.includes(a))) return false;
  if (avant.some((a) => a.startsWith('-') && !['--silent', '-s', '--if-present'].includes(a))) return false;
  const pos = avant.filter((a) => !a.startsWith('-'));
  if (pos.length === 1 && ['test', 't', 'tst'].includes(pos[0])) return true;
  if (pos.length === 2 && ['run', 'run-script'].includes(pos[0])) return SCRIPTS_SURS.has(pos[1]);
  return scriptDirect && pos.length === 1 && SCRIPTS_SURS.has(pos[0]);
};

/** Outils lancés par npx, DÉJÀ installés dans le projet (sinon npx télécharge), avec leurs options exactes. */
const NPX = /** @type {Record<string, (args: string[]) => boolean>} */ ({
  // vitest sans `run` reste en veille quand il croit avoir un terminal : `run` ou `--run` exigé.
  vitest: (a) => {
    const reste = a[0] === 'run' ? a.slice(1) : a;
    return (a[0] === 'run' || reste.includes('--run')) && verifierOptions(reste, { long: ['--run', '--coverage', '--silent', '--passWithNoTests'],
      longVal: ['--reporter'], valeurs: { '--reporter': ['default', 'verbose', 'dot', 'basic'] } }).ok;
  },
  jest: (a) => verifierOptions(a, { court: 'i', long: ['--coverage', '--silent', '--verbose', '--ci', '--passWithNoTests', '--runInBand', '--bail'] }).ok,
  eslint: (a) => verifierOptions(a, { long: ['--quiet'], longVal: ['--max-warnings'], minPositionnels: 1 }).ok,
  tsc: (a) => a.includes('--noEmit') && verifierOptions(a, { courtVal: 'p', long: ['--noEmit', '--pretty'], longVal: ['--project'], positionnels: 0 }).ok,
  prettier: (a) => a.some((x) => ['--check', '-c', '--list-different', '-l'].includes(x))
    && verifierOptions(a, { court: 'cl', long: ['--check', '--list-different'], minPositionnels: 1 }).ok,
});

/** @param {string[]} args @param {Etat} e */
function npxSur(args, e) {
  let i = 0;
  while (args[i] === '--no-install') i++;
  const nom = args[i] ?? '';
  if (!Object.hasOwn(NPX, nom) || !e.projet) return false;
  const bin = p.join(e.projet, 'node_modules', '.bin', nom);
  if (!e.existe(bin) && !e.existe(`${bin}.cmd`)) return false;
  return NPX[nom](args.slice(i + 1));
}

/** pytest : pas de `-p` (greffon), `-o` (réglage), `-c`, `--rootdir`, `--basetemp`, ni rapport ou envoi sur Internet. */
const PYTEST = /** @type {Spec} */ ({ court: 'qvxsl', courtVal: 'kmnr', long: ['--lf', '--ff', '--co', '--collect-only', '--no-header', '--last-failed', '--failed-first',
  '--exitfirst', '--quiet', '--verbose'], longVal: ['--maxfail', '--tb', '--durations'], valeurs: { '--tb': ['short', 'long', 'no', 'line', 'native', 'auto'] } });
const pytestSur = (/** @type {string[]} */ a) => verifierOptions(a, PYTEST).ok;

/** python -m pytest | unittest (aucune autre option de python). @param {string[]} args */
function pythonSur(args) {
  let i = 0;
  while (/^-3(\.\d+)?$/.test(args[i] ?? '')) i++; // py -3, py -3.12
  if (args[i] !== '-m') return false;
  if (args[i + 1] === 'pytest') return pytestSur(args.slice(i + 2));
  return args[i + 1] === 'unittest' && verifierOptions(args.slice(i + 2), { court: 'vqfb' }).ok;
}

/** node --test : rapporteurs intégrés seulement (un chemin chargerait un module), pas de `--watch`. @param {string[]} args */
function nodeSur(args) {
  if (args[0] !== '--test') return false;
  return verifierOptions(args.slice(1), { long: ['--test-only', '--experimental-test-coverage'],
    longVal: ['--test-name-pattern', '--test-concurrency', '--test-timeout', '--test-reporter'],
    valeurs: { '--test-reporter': ['spec', 'tap', 'dot'] } }).ok;
}

const CARGO = /** @type {Spec} */ ({ court: 'qv', courtVal: 'p', long: ['--all', '--workspace', '--release', '--lib', '--bins', '--tests', '--all-features', '--quiet', '--verbose'],
  longVal: ['--package', '--features'], apresTiret: ['--nocapture', '--test-threads', '--ignored', '--exact'] });
/** go : options d'un tiret à nom long (`-run X`, `-count=1`), sans `-exec`, `-toolexec`, `-vettool`, `-o`. @param {string[]} a */
function goSur(a) {
  if (!['test', 'vet'].includes(a[0])) return false;
  const args = a.slice(1).map((x) => (/^-[a-z]{2,}/.test(x) ? `-${x}` : x));
  return verifierOptions(args, { court: 'v', long: ['--v', '--short', '--race', '--cover', '--json'], longVal: ['--run', '--count', '--timeout'] }).ok;
}
const DOTNET = /** @type {Spec} */ ({ courtVal: 'cv', long: ['--no-build', '--no-restore'], longVal: ['--configuration', '--filter', '--verbosity'] });

// ───────── Lecture (Bash et PowerShell) ─────────

/** Programmes de Git Bash. @type {Record<string, Spec>} */
const LECTURE_BASH = {
  ls: { court: 'laAhR1trSFdG', long: ['--all', '--almost-all', '--human-readable', '--recursive', '--color'], longVal: ['--color'], valeurs: { '--color': ['never', 'auto', 'always'] } },
  pwd: { positionnels: 0 },
  cat: { court: 'nbAsETv', minPositionnels: 1 },
  head: { court: 'qv', courtVal: 'nc', numerique: true, longVal: ['--lines', '--bytes'], minPositionnels: 1 },
  tail: { court: 'qv', courtVal: 'nc', numerique: true, longVal: ['--lines', '--bytes'], minPositionnels: 1 }, // jamais -f : attendrait sans fin
  wc: { court: 'lwcmL', long: ['--lines', '--words', '--bytes', '--chars'], minPositionnels: 1 },
  grep: { court: 'rRniIlLcvwxohHsqEFPa', courtVal: 'eABCm', long: ['--recursive', '--line-number', '--ignore-case', '--files-with-matches', '--count',
    '--invert-match', '--word-regexp', '--fixed-strings', '--extended-regexp', '--color'], longVal: ['--include', '--exclude', '--exclude-dir', '--color'], minPositionnels: 1 },
  rg: { court: 'nilcvwsSFu', courtVal: 'gteABCm', long: ['--hidden', '--no-ignore', '--files', '--count', '--line-number', '--ignore-case', '--smart-case',
    '--fixed-strings', '--word-regexp', '--files-with-matches'], longVal: ['--glob', '--type'] },
  echo: { court: 'n' },
  which: { court: 'a' },
};
/** find : tests seulement, aucune action (ni -exec, -delete, -fprint, -printf). @param {string[]} args */
function findSur(args) {
  const tests = new Set(['-name', '-iname', '-type', '-path', '-ipath', '-maxdepth', '-mindepth', '-size', '-mtime', '-mmin', '-newer']);
  const seuls = new Set(['-empty', '-not', '-o', '-a', '-print', '-prune']);
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith('-')) continue; // dossiers de départ ou valeurs (vérifiés comme chemins)
    if (seuls.has(a)) continue;
    if (tests.has(a) && args[i + 1] !== undefined) { i++; continue; }
    return false;
  }
  return true;
}

/** Applets PowerShell (paramètres exacts : PowerShell accepte les abréviations, `-Wa` = `-Wait`). @type {Record<string, Spec>} */
const LECTURE_PS = {
  'get-childitem': { ps: true, long: ['-recurse', '-file', '-directory', '-force', '-name'], longVal: ['-path', '-literalpath', '-filter', '-depth', '-include', '-exclude'] },
  'get-content': { ps: true, long: ['-raw'], longVal: ['-path', '-literalpath', '-totalcount', '-tail', '-head', '-first', '-last', '-encoding'] },
  'select-string': { ps: true, long: ['-simplematch', '-casesensitive', '-list', '-notmatch', '-allmatches', '-quiet'], longVal: ['-path', '-literalpath', '-pattern', '-context'] },
  'select-object': { ps: true, long: ['-unique'], longVal: ['-first', '-last', '-skip', '-property', '-expandproperty'] },
  'sort-object': { ps: true, long: ['-descending', '-unique'], longVal: ['-property'] },
  'measure-object': { ps: true, long: ['-line', '-word', '-character', '-sum', '-average', '-maximum', '-minimum'], longVal: ['-property'] },
  'format-table': { ps: true, long: ['-autosize', '-wrap'], longVal: ['-property'] },
  'format-list': { ps: true, longVal: ['-property'] },
  'out-string': { ps: true, longVal: ['-width'] },
  'get-location': { ps: true, positionnels: 0 },
  'get-command': { ps: true, longVal: ['-name'] },
  'test-path': { ps: true, longVal: ['-path', '-literalpath', '-pathtype'] },
  'resolve-path': { ps: true, long: ['-relative'], longVal: ['-path', '-literalpath'] },
  'get-item': { ps: true, long: ['-force'], longVal: ['-path', '-literalpath'] },
  'write-output': { ps: true },
};
/** Alias PowerShell → applet (dans PowerShell, `sort` est Sort-Object, `cat` Get-Content…). */
const ALIAS_PS = /** @type {Record<string, string>} */ ({
  ls: 'get-childitem', dir: 'get-childitem', gci: 'get-childitem', cat: 'get-content', type: 'get-content', gc: 'get-content',
  sls: 'select-string', select: 'select-object', sort: 'sort-object', measure: 'measure-object', ft: 'format-table', fl: 'format-list',
  pwd: 'get-location', gl: 'get-location', gcm: 'get-command', gi: 'get-item', echo: 'write-output', write: 'write-output',
  cd: 'set-location', sl: 'set-location', chdir: 'set-location',
});
/** Lecteurs : sans fichier ni tube, ils attendraient l'entrée (le clavier). */
const LECTEURS_PS = new Set(['get-content', 'select-string']);

/** @typedef {{dossiers: string[], projet: string|null, existe: (c: string) => boolean, lire: (c: string) => string|null,
 *   git: {indexSous: number, diff: boolean}[]}} Etat */

const TESTS = /** @type {Record<string, (args: string[], e: Etat) => boolean>} */ ({
  npm: scriptsSurs(false), pnpm: scriptsSurs(true), yarn: scriptsSurs(true), npx: npxSur,
  pytest: (a) => pytestSur(a), python: pythonSur, python3: pythonSur, py: pythonSur, node: nodeSur,
  cargo: (a) => ['test', 'check'].includes(a[0]) && verifierOptions(a.slice(1), CARGO).ok,
  go: goSur, dotnet: (a) => a[0] === 'test' && verifierOptions(a.slice(1), DOTNET).ok,
});
const DEPLACEMENTS = new Set(['cd', 'set-location']);
const OPTION_CHEMIN_PS = /^-(literal)?path$/i;

/** Nom du programme d'un mot : minuscules, sans `.exe` ; null s'il porte un chemin (`./git`). @param {string} mot */
function nomProgramme(mot) {
  if (!/^[A-Za-z][A-Za-z0-9._-]*$/.test(mot)) return null;
  return mot.toLowerCase().replace(/\.exe$/, '');
}

/** Valeurs données par `-Path x` / `-Path:x` (PowerShell). @param {string[]} args */
const cheminsPs = (args) => args.flatMap((a, i) => (OPTION_CHEMIN_PS.test(args[i - 1] ?? '') ? [a] : /^-(literal)?path:/i.test(a) ? [a.slice(a.indexOf(':') + 1)] : []));

/**
 * Commande sûre ? Rend ses catégories (`lecture`, `tests`) et la commande à exécuter (git : options de garde
 * ajoutées) ; null sinon. Ne regarde PAS les destructeurs (écartés avant par `classer`).
 * @param {string} commande @param {'Bash'|'PowerShell'} outil @param {Contexte} [ctx]
 * @returns {{categories: Set<'lecture'|'tests'>, commande: string}|null}
 */
export function analyserCommande(commande, outil, ctx = {}) {
  const morceaux = decouper(commande);
  if (!morceaux) return null;
  const projet = ctx.projet ? p.resolve(ctx.projet) : null;
  /** @type {Etat} */
  const e = { dossiers: projet ? [projet] : [], projet, existe: ctx.existe ?? existsSync, lire: ctx.lire ?? lireParDefaut, git: [] };
  /** @type {Set<'lecture'|'tests'>} */ const categories = new Set();
  /** @type {{position: number, texte: string}[]} */ const insertions = [];
  const ps = outil === 'PowerShell';
  for (const m of morceaux) {
    const brut = nomProgramme(m.mots[0]);
    if (!brut) return null;
    const prog = ps ? (ALIAS_PS[brut] ?? brut) : brut;
    const args = m.mots.slice(1);
    const applet = ps && prog !== 'git' && !Object.hasOwn(TESTS, prog);
    if (!args.every((a) => motSur(a, e.dossiers.length ? e.dossiers : ['C:\\'], projet, applet))) return null;
    if (DEPLACEMENTS.has(prog)) {
      const r = verifierOptions(args, ps ? { ps: true, longVal: ['-path', '-literalpath'] } : {}, true);
      const cibles = ps ? [...r.positionnels, ...cheminsPs(args)] : r.positionnels;
      if (!r.ok || cibles.length !== 1 || !projet || m.tube) return null;
      // Le `cd` peut échouer (`cd x || …`) : les morceaux suivants sont vérifiés pour TOUS les dossiers possibles.
      e.dossiers = [...new Set([...e.dossiers, ...e.dossiers.map((d) => p.resolve(d, depuisMsys(cibles[0])))])];
      categories.add('lecture');
      continue;
    }
    if (prog === 'git') {
      const avant = e.git.length;
      if (!gitSur(args, e)) return null;
      const g = e.git[avant];
      insertions.push({ position: m.bornes[0][1], texte: ` ${GIT_GARDE}` });
      if (g.diff) insertions.push({ position: m.bornes[g.indexSous][1], texte: ' --no-ext-diff --no-textconv' });
      categories.add('lecture');
      continue;
    }
    if (Object.hasOwn(TESTS, prog)) {
      if (m.tube || !TESTS[prog](args, e)) return null;
      categories.add('tests');
      continue;
    }
    if (ps) {
      const spec = LECTURE_PS[prog];
      if (!spec) return null;
      const r = verifierOptions(args, spec, m.tube);
      if (!r.ok) return null;
      if (LECTEURS_PS.has(prog) && !m.tube) {
        const nb = prog === 'select-string' ? Math.max(0, r.positionnels.length - 1) : r.positionnels.length;
        if (nb + cheminsPs(args).length === 0) return null;
      }
      categories.add('lecture');
      continue;
    }
    if (prog === 'find') { if (!findSur(args)) return null; categories.add('lecture'); continue; }
    const spec = LECTURE_BASH[prog];
    if (!spec) return null;
    const r = verifierOptions(args, spec, m.tube);
    if (!r.ok) return null;
    // grep sans fichier ni -r lirait le clavier.
    if (prog === 'grep' && !m.tube && r.positionnels.length < 2 && !args.some((a) => /^-[a-zA-Z]*[rR]/.test(a) || a === '--recursive')) return null;
    categories.add('lecture');
  }
  let sortie = commande;
  for (const ins of insertions.sort((a, b) => b.position - a.position)) sortie = sortie.slice(0, ins.position) + ins.texte + sortie.slice(ins.position);
  return { categories, commande: sortie };
}

/** La commande est-elle sûre (Bash) ? @param {string} commande @param {Contexte} [ctx] */
export function commandeSure(commande, ctx = {}) {
  return analyserCommande(commande, 'Bash', ctx) !== null;
}

// ───────── Fichiers sensibles ─────────

/** Segments d'un chemin, normalisés comme Windows : sans points ni espaces finaux, en minuscules. @param {string} chemin */
export function segmentsNormalises(chemin) {
  return depuisMsys(String(chemin)).split(/[\\/]+/).map((s) => s.replace(/[. ]+$/, '').toLowerCase()).filter((s) => s !== '');
}

/**
 * Fichier qui décide de ce que lancent les tests ou la construction (scripts npm, configuration pytest, vitest,
 * jest, build.rs, Makefile…) : modifié dans la conversation, les lanceurs de tests repassent par la carte.
 * @param {string} chemin
 */
export function scriptDeTest(chemin) {
  const segments = segmentsNormalises(chemin);
  const nom = segments[segments.length - 1] ?? '';
  // Tout ce qui est écrit dans node_modules/.bin (les lanceurs eux-mêmes).
  const k = segments.indexOf('node_modules');
  if (k !== -1 && segments[k + 1] === '.bin') return true;
  if (/\.pth$/.test(nom) || /^(sitecustomize|usercustomize)\.py$/.test(nom) || /^\.env/.test(nom) || /^tsconfig.*\.json$/.test(nom)
    || /^(vitest|vite)\.workspace\./.test(nom) || /^babel\.config\./.test(nom)) return true;
  return /^(package\.json|\.npmrc|\.yarnrc(\.yml)?|\.pnpmfile\.cjs|conftest\.py|pytest\.ini|pyproject\.toml|setup\.cfg|setup\.py|tox\.ini|noxfile\.py|cargo\.toml|build\.rs|makefile|gnumakefile|go\.mod|directory\.build\.(props|targets|rsp)|global\.json|nuget\.config)$/.test(nom)
    || /\.config\.(js|ts|mjs|cjs|mts|cts|json)$/.test(nom)
    || /^(vitest|jest|vite|babel|eslint|prettier)\b.*\.(js|ts|mjs|cjs|json)$/.test(nom)
    || /^\.(eslintrc|prettierrc|babelrc|mocharc)/.test(nom)
    || /\.(csproj|fsproj|vbproj|sln|props|targets)$/.test(nom);
}

/** Écrire là ferait exécuter du code plus tard (réglages, hooks, scripts, CI) : jamais de règle permanente. @param {string} chemin */
export function cheminSensible(chemin) {
  const s = segmentsNormalises(chemin);
  if (s.some((x) => x === '.git' || x === '.claude' || x === '.vscode' || x === '.husky')) return true;
  const i = s.indexOf('.github');
  if (i !== -1 && s[i + 1] === 'workflows') return true;
  return scriptDeTest(chemin);
}

// ───────── Adresses web ─────────

/** IPv4 (quatre nombres) locale, privée, partagée, de test, de lien local, multidiffusion ou réservée ? @param {number[]} o */
function ipv4Locale(o) {
  const [x, y, z] = o;
  return x === 0 || x === 10 || x === 127 || (x === 169 && y === 254) || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168)
    || (x === 100 && y >= 64 && y <= 127) || (x === 198 && (y === 18 || y === 19)) || (x === 192 && y === 0 && (z === 0 || z === 2))
    || (x === 198 && y === 51 && z === 100) || (x === 203 && y === 0 && z === 113) || x >= 224;
}

/** IPv6 en huit groupes de 16 bits (IPv4 finale `::a.b.c.d` comprise), ou null. @param {string} ip */
function groupesIpv6(ip) {
  let a = ip.toLowerCase().replace(/%.*$/, ''); // zone (fe80::1%12)
  const v4 = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(a);
  if (v4) {
    const o = v4.slice(1).map(Number);
    if (o.some((n) => n > 255)) return null;
    a = `${a.slice(0, v4.index)}${((o[0] << 8) | o[1]).toString(16)}:${((o[2] << 8) | o[3]).toString(16)}`;
  }
  const parties = a.split('::');
  if (parties.length > 2) return null;
  const lire = (/** @type {string} */ t) => (t ? t.split(':') : []);
  const gauche = lire(parties[0]);
  const droite = parties.length === 2 ? lire(parties[1]) : [];
  const manque = 8 - gauche.length - droite.length;
  if ((parties.length === 1 && manque !== 0) || manque < 0) return null;
  const tout = [...gauche, ...Array(parties.length === 2 ? manque : 0).fill('0'), ...droite];
  if (tout.length !== 8 || tout.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return tout.map((g) => parseInt(g, 16));
}

/** Les deux groupes 16 bits → IPv4. @param {number} h @param {number} l */
const versIpv4 = (h, l) => [h >> 8, h & 255, l >> 8, l & 255];

/**
 * Adresse IP (v4 ou v6) locale, privée, de lien local ou réservée ? Les IPv6 qui portent une IPv4 (`::a.b.c.d`,
 * `::ffff:…`, NAT64 `64:ff9b::/96`, 6to4 `2002::/16`) sont jugées sur l'IPv4. Illisible → oui.
 * @param {string} ip
 */
export function adresseLocale(ip) {
  const a = ip.toLowerCase().replace(/^\[|\]$/g, '');
  const v4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(a);
  if (v4) {
    const o = v4.slice(1).map(Number);
    return o.some((n) => n > 255) || ipv4Locale(o);
  }
  if (!a.includes(':')) return true;
  const g = groupesIpv6(a);
  if (!g) return true;
  const zeros = (/** @type {number} */ n) => g.slice(0, n).every((x) => x === 0);
  if (zeros(8) || (zeros(7) && g[7] === 1)) return true; // :: et ::1
  if (zeros(6)) return ipv4Locale(versIpv4(g[6], g[7])); // ::a.b.c.d (compatible IPv4, obsolète)
  if (zeros(5) && g[5] === 0xffff) return ipv4Locale(versIpv4(g[6], g[7])); // ::ffff:a.b.c.d
  if (g[0] === 0x64 && g[1] === 0xff9b) return g.slice(2, 6).some((x) => x !== 0) || ipv4Locale(versIpv4(g[6], g[7])); // NAT64
  if (g[0] === 0x2002) return ipv4Locale(versIpv4(g[1], g[2])); // 6to4
  if (g[0] === 0x2001 && (g[1] === 0 || g[1] === 0xdb8)) return true; // Teredo (IPv4 masquée), documentation
  if (g[0] === 0x100 && zeros(4)) return true; // 100::/64, rejet
  return (g[0] & 0xfe00) === 0xfc00 || (g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xffc0) === 0xfec0 || (g[0] & 0xff00) === 0xff00;
}

/**
 * L'hôte désigne-t-il la machine ou le réseau local (jamais lu sans carte) ? Formes numériques exotiques
 * (`2130706433`, `0x7f.1`, `127.1`) comprises : tout ce qui n'est pas un nom de domaine ordinaire l'est.
 * @param {string} hote
 */
export function hoteLocal(hote) {
  const h = hote.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!h || h === 'localhost' || /\.(localhost|local|internal|lan|home\.arpa|intranet|corp)$/.test(h)) return true;
  if (h.includes(':')) return adresseLocale(h);
  if (!h.includes('.')) return true; // nom sans domaine (machine du réseau), nombre seul
  if (/^(0x[0-9a-f]*|\d+)(\.(0x[0-9a-f]*|\d+))*$/.test(h)) return !/^\d+\.\d+\.\d+\.\d+$/.test(h) || adresseLocale(h);
  return false;
}

/** Hôte d'une adresse http(s), ou null. @param {any} url */
export function hoteWeb(url) {
  try {
    const u = new URL(String(url));
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.hostname.toLowerCase().replace(/^\[|\]$/g, '') || null;
  } catch { return null; }
}

// ───────── Classement d'une demande ─────────

/** @param {string} chemin @param {string|null} projet */
function dansProjet(chemin, projet) {
  return !!projet && dans(p.resolve(projet, depuisMsys(chemin)), p.resolve(projet));
}

/**
 * @param {{outil: string, entree?: any}} demande @param {Contexte} [ctx]
 * @returns {Classement}
 */
export function classer(demande, ctx = {}) {
  const outil = String(demande?.outil ?? '');
  const entree = demande?.entree && typeof demande.entree === 'object' ? demande.entree : {};
  const projet = ctx.projet ?? null;
  /** @param {Niveau} niveau @param {Categorie[]} categories @param {boolean} memorisable @param {string} raison @returns {Classement} */
  const r = (niveau, categories, memorisable, raison) => ({ niveau, categorie: categories.includes('tests') ? 'tests' : categories[0] ?? null, categories, memorisable, raison });
  if (OUTILS_COMMANDE.has(outil)) {
    const commande = typeof entree.command === 'string' ? entree.command : '';
    if (!commande) return r('verifier', [], false, 'commande absente');
    if (commandeDestructrice(commande)) return r('attention', [], false, 'supprime ou écrase');
    const a = analyserCommande(commande, /** @type {'Bash'|'PowerShell'} */ (outil), ctx);
    if (a) {
      const c = r('sur', [...a.categories], true, 'commande sûre');
      if (a.commande !== commande) c.entreeSure = { ...entree, command: a.commande };
      return c;
    }
    return r('verifier', [], true, 'commande hors liste');
  }
  if (outil === 'WebSearch') return r('sur', ['recherche'], true, 'recherche sur le web');
  if (outil === 'WebFetch') {
    const hote = hoteWeb(entree.url);
    if (!hote || hoteLocal(hote)) return r('verifier', [], false, 'adresse locale ou invalide');
    return r('sur', ['web'], true, 'lecture d’une page web');
  }
  if (OUTILS_FICHIERS.has(outil)) {
    // Hors du projet (réglages Claude, profil du shell…) ou fichier sensible : pas de règle permanente.
    const chemin = String(entree.file_path ?? entree.notebook_path ?? entree.path ?? '');
    const memorisable = !!chemin && dansProjet(chemin, projet) && !cheminSensible(chemin) && !segmentsNormalises(chemin).some((s) => PERIPHERIQUE.test(s));
    return r('verifier', [], memorisable, OUTILS_MODIF.has(outil) ? 'modification' : 'lecture hors règles');
  }
  return r('verifier', [], true, 'autre outil');
}

/** JSON stable (clés triées) : la règle d'un outil porte sur son entrée EXACTE. @param {any} v @returns {string} */
function jsonStable(v) {
  if (Array.isArray(v)) return `[${v.map(jsonStable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${jsonStable(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}

/**
 * Motif d'une règle « Toujours pour ce projet » : la commande exacte (Bash, PowerShell), l'hôte exact (WebFetch, sans
 * sous-domaines), le chemin (outils de fichiers), sinon l'entrée complète exacte (WebSearch, outils MCP : jamais
 * « tout l'outil »). null : pas de règle possible.
 * @param {string} outil @param {any} entree @param {string|null} [projet]
 * @returns {string|null}
 */
export function motifRegle(outil, entree, projet = null) {
  const e = entree && typeof entree === 'object' ? entree : {};
  if (OUTILS_COMMANDE.has(outil)) return typeof e.command === 'string' && e.command ? e.command : null;
  if (outil === 'WebFetch') return hoteWeb(e.url);
  if (OUTILS_FICHIERS.has(outil)) {
    const chemin = e.file_path ?? e.notebook_path ?? e.path;
    return typeof chemin === 'string' && chemin ? p.resolve(projet ?? 'C:\\', depuisMsys(chemin)).toLowerCase() : null;
  }
  return `entrée:${jsonStable(e)}`;
}
