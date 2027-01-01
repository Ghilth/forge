// @ts-check
// Arbre des fichiers d'un projet, pour l'hologramme 3D (page/hologramme*.js) : chemins RELATIFS, tailles, extensions.
// Jamais le contenu d'un fichier. Rien hors du dossier du projet : ni lien symbolique, ni jonction Windows suivis
// (chaque dossier est vérifié par son chemin réel), ni chemin en « .. ».
// Dépôt git : `git ls-files` (lancé sans shell) donne les fichiers suivis et les nouveaux non ignorés — le
// .gitignore est donc respecté exactement. Sinon : parcours du dossier avec une liste de dossiers à ignorer et une
// lecture simple du .gitignore de la racine.

import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { lstat, readdir, readFile, realpath } from 'node:fs/promises';
import { join, sep, extname } from 'node:path';
import { configGitDangereuse } from './classement.js';

export const FICHIERS_MAX = 5000;
const GIT_DELAI_MS = 8000;
const GIT_SORTIE_MAX = 32 * 1024 * 1024;
const STAT_PARALLELES = 64;
export const DOSSIERS_MAX = 20000; // parcours sans git : dossiers lus au plus
export const PARCOURS_MAX_MS = 4000; // … et durée au plus

/** Lecture tolérante (null si absent ou illisible) pour configGitDangereuse. @param {string} c */
const lireSync = (c) => { try { return readFileSync(c, 'utf8'); } catch { return null; } };

/**
 * Environnement de git : ni dépôt ni index imposés de l'extérieur, aucun verrou optionnel (lecture seule).
 * @returns {NodeJS.ProcessEnv}
 */
export function envGit() {
  const env = { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_CONFIG', 'GIT_CONFIG_PARAMETERS', 'GIT_CONFIG_COUNT', 'GIT_EXTERNAL_DIFF', 'GIT_PAGER', 'GIT_ASKPASS']) delete env[k];
  return env;
}

/** Dossiers jamais montrés (parcours sans git, et filet de sécurité après git). */
export const IGNORES = new Set([
  'node_modules', '.git', '.hg', '.svn', 'dist', 'build', 'out', '.venv', 'venv', '__pycache__', '.next', '.nuxt',
  'coverage', '.cache', '.parcel-cache', '.turbo', '.pytest_cache', '.mypy_cache', '.ruff_cache', '.tox', 'target',
  '.gradle', '.idea', '.vs', '.vscode-test', '.terraform', '.svelte-kit', '.angular', '.expo', 'bower_components',
]);

/**
 * @typedef {{chemin: string, taille: number, ext: string}} FichierArbre chemin relatif, séparateur « / »
 * @typedef {{fichiers: FichierArbre[], total: number, tronque: boolean, source: 'git'|'parcours'}} Arbre
 */

/**
 * Motifs simples d'un .gitignore → test d'un chemin relatif (« / »). Pris en charge : commentaires, `*`, `?`, `**`,
 * `/` en tête (ancré à la racine), `/` final (dossier). Les négations (`!motif`) sont ignorées : dans le doute, le
 * fichier reste visible.
 * @param {string} texte contenu du .gitignore @returns {(chemin: string, dossier: boolean) => boolean}
 */
export function lireGitignore(texte) {
  /** @type {{re: RegExp, dossierSeul: boolean}[]} */
  const regles = [];
  for (const brute of String(texte).split(/\r?\n/)) {
    let l = brute.trim();
    if (!l || l.startsWith('#') || l.startsWith('!')) continue;
    const dossierSeul = l.endsWith('/');
    if (dossierSeul) l = l.slice(0, -1);
    const ancre = l.startsWith('/') || l.slice(0, -1).includes('/');
    if (l.startsWith('/')) l = l.slice(1);
    if (!l) continue;
    let re = '';
    for (let i = 0; i < l.length; i++) {
      const c = l[i];
      if (c === '*' && l[i + 1] === '*') {
        if (l[i + 2] === '/') { re += '(?:.*/)?'; i += 2; } else { re += '.*'; i += 1; }
      } else if (c === '*') re += '[^/]*';
      else if (c === '?') re += '[^/]';
      else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
    regles.push({ re: new RegExp(`^${ancre ? '' : '(?:.*/)?'}${re}$`, 'i'), dossierSeul });
  }
  return (chemin, dossier) => regles.some((r) => (!r.dossierSeul || dossier) && r.re.test(chemin));
}

/** Profondeur puis ordre alphabétique : un arbre coupé garde tous les niveaux du haut. @param {string} a @param {string} b */
function parProfondeur(a, b) {
  const pa = a.split('/').length;
  const pb = b.split('/').length;
  return pa - pb || (a < b ? -1 : a > b ? 1 : 0);
}

/** Chemin relatif sûr (pas de « .. », pas absolu, pas de caractère de contrôle). @param {string} c */
function relatifSur(c) {
  if (!c || c.startsWith('/') || /^[a-zA-Z]:/.test(c) || /[\u0000-\u001f]/.test(c)) return false;
  return c.split('/').every((m) => m && m !== '.' && m !== '..');
}

/**
 * `git ls-files`, avec la même garde que les commandes git de FORGE : jamais si `.git/config` ferait exécuter quelque
 * chose (fsmonitor, pager, filtre, include…), et fsmonitor / pager / cache des non suivis coupés de toute façon (la
 * configuration globale pourrait en poser).
 * @param {string} dossier @returns {Promise<string[]|null>} null : pas un dépôt git, git absent ou configuration dangereuse
 */
function lsFiles(dossier) {
  if (configGitDangereuse(dossier, lireSync)) return Promise.resolve(null);
  return new Promise((ok) => {
    execFile('git', ['-c', 'core.fsmonitor=false', '-c', 'core.pager=cat', '-c', 'core.untrackedCache=false', '-c', 'core.quotepath=off',
      '--no-pager', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
      cwd: dossier, windowsHide: true, timeout: GIT_DELAI_MS, maxBuffer: GIT_SORTIE_MAX, encoding: 'utf8', shell: false, env: envGit(),
    }, (err, sortie) => {
      if (err) { ok(null); return; }
      ok([...new Set(String(sortie).split('\0').filter(Boolean))]);
    });
  });
}

/**
 * Parcours sans git, en largeur (les niveaux du haut d'abord), arrêté au-delà de `max` fichiers.
 * Les liens symboliques et jonctions sont sautés (lstat les voit comme des liens).
 * @param {string} racine @param {number} max @param {(chemin: string, dossier: boolean) => boolean} ignore
 * @returns {Promise<{chemins: string[], complet: boolean}>}
 */
async function parcourir(racine, max, ignore, dossiersMax = DOSSIERS_MAX) {
  /** @type {string[]} */
  const chemins = [];
  /** @type {string[]} */
  let niveau = [''];
  let dossiersLus = 0;
  const fin = Date.now() + PARCOURS_MAX_MS;
  while (niveau.length) {
    /** @type {string[]} */
    const suivant = [];
    for (const rel of niveau.sort()) {
      // Bornes : trop de dossiers ou trop long (disque réseau, arborescence immense) → arbre partiel.
      if (++dossiersLus > dossiersMax || Date.now() > fin) return { chemins, complet: false };
      let entrees;
      try { entrees = await readdir(rel ? join(racine, ...rel.split('/')) : racine, { withFileTypes: true }); } catch { continue; }
      entrees.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      for (const e of entrees) {
        if (e.isSymbolicLink()) continue;
        const c = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) {
          if (!IGNORES.has(e.name) && !ignore(c, true)) suivant.push(c);
        } else if (e.isFile() && !ignore(c, false)) {
          chemins.push(c);
          if (chemins.length > max) return { chemins, complet: false };
        }
      }
    }
    niveau = suivant;
  }
  return { chemins, complet: true };
}

/**
 * Arbre des fichiers du projet. `projet` doit être un dossier de la liste de FORGE (vérifié par l'appelant).
 * @param {string} projet chemin absolu @param {{max?: number, git?: boolean, dossiersMax?: number}} [o] `git: false` force le parcours
 * @returns {Promise<Arbre>}
 */
export async function lireArbre(projet, o = {}) {
  const max = o.max ?? FICHIERS_MAX;
  const racineReelle = await realpath(projet);
  const prefixe = racineReelle.endsWith(sep) ? racineReelle : racineReelle + sep;
  const dedans = (/** @type {string} */ p) => p === racineReelle || p.toLowerCase().startsWith(prefixe.toLowerCase());

  /** @type {string[]} */
  let candidats;
  /** @type {'git'|'parcours'} */
  let source = 'parcours';
  let total = 0;
  const git = o.git === false ? null : await lsFiles(racineReelle);
  if (git) {
    source = 'git';
    candidats = git.filter((c) => relatifSur(c) && !c.split('/').some((m) => IGNORES.has(m))).sort(parProfondeur);
    total = candidats.length;
  } else {
    let ignore = (/** @type {string} */ _c, /** @type {boolean} */ _d) => false;
    try { ignore = lireGitignore(await readFile(join(racineReelle, '.gitignore'), 'utf8')); } catch { /* pas de .gitignore */ }
    const p = await parcourir(racineReelle, max, ignore, o.dossiersMax);
    candidats = p.chemins.sort(parProfondeur);
    total = p.complet ? candidats.length : -1; // inconnu : parcours arrêté
  }

  // Chaque dossier traversé doit être réellement dans le projet (jonction, lien vers ailleurs : écarté).
  /** @type {Map<string, Promise<boolean>>} */
  const dossiersSurs = new Map();
  const dossierSur = (/** @type {string} */ rel) => {
    let p = dossiersSurs.get(rel);
    if (!p) {
      p = (async () => {
        if (!rel) return true;
        const parent = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
        if (!(await dossierSur(parent))) return false;
        try {
          const complet = join(racineReelle, ...rel.split('/'));
          const st = await lstat(complet);
          if (st.isSymbolicLink() || !st.isDirectory()) return false;
          return dedans(await realpath(complet));
        } catch { return false; }
      })();
      dossiersSurs.set(rel, p);
    }
    return p;
  };

  /** @type {FichierArbre[]} */
  const fichiers = [];
  let i = 0;
  const travailleur = async () => {
    while (i < candidats.length && fichiers.length < max) {
      const c = candidats[i++];
      const dossier = c.includes('/') ? c.slice(0, c.lastIndexOf('/')) : '';
      if (!(await dossierSur(dossier))) continue;
      try {
        const st = await lstat(join(racineReelle, ...c.split('/')));
        if (!st.isFile()) continue; // lien symbolique, dossier (sous-module), supprimé depuis
        if (fichiers.length < max) fichiers.push({ chemin: c, taille: st.size, ext: extname(c).slice(1).toLowerCase() });
      } catch { /* disparu entre-temps */ }
    }
  };
  await Promise.all(Array.from({ length: STAT_PARALLELES }, travailleur));
  fichiers.sort((a, b) => parProfondeur(a.chemin, b.chemin));
  const tronque = total === -1 || candidats.length > max || fichiers.length >= max && i < candidats.length;
  return { fichiers, total: total === -1 ? fichiers.length : total, tronque, source };
}
