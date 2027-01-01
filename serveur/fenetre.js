// @ts-check
// Ouverture de FORGE dans sa propre fenêtre : Microsoft Edge (ou Chrome) en mode application, avec un profil
// dédié (`%APPDATA%\mon-editeur\navigateur`) pour que la fenêtre ait sa propre identité dans la barre des tâches,
// sans onglets ni barre d'adresse. À défaut, le navigateur par défaut.
//
// Pourquoi pas `explorer.exe <url>` : explorer traite son argument comme un chemin, et une adresse qui contient
// `?` (celle de FORGE porte `?jeton=…`) n'ouvre rien, sans erreur (cause de « le navigateur ne s'ouvre pas »).
// `rundll32 url.dll,FileProtocolHandler` passe l'adresse telle quelle au navigateur par défaut.

import { spawn, execFile } from 'node:child_process';
import { accessSync } from 'node:fs';
import path from 'node:path';
import { dossierDonnees } from './config.js';

export const TAILLE_FENETRE = { largeur: 1400, hauteur: 900 };

/** @typedef {{nom: 'edge'|'chrome', chemin: string}} Navigateur */

/**
 * Emplacements à essayer, dans l'ordre : Edge (App Paths du registre, puis dossiers habituels), puis Chrome.
 * @param {NodeJS.ProcessEnv} env @param {(exe: string) => string|undefined} cheminRegistre chemin lu dans App Paths
 * @returns {Navigateur[]}
 */
export function candidatsNavigateur(env, cheminRegistre) {
  const pf86 = env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const pf = env.ProgramFiles || 'C:\\Program Files';
  const local = env.LOCALAPPDATA || '';
  /** @type {Navigateur[]} */
  const liste = [];
  const ajouter = (/** @type {'edge'|'chrome'} */ nom, /** @type {string|undefined} */ chemin) => {
    if (chemin && !liste.some((n) => n.chemin.toLowerCase() === chemin.toLowerCase())) liste.push({ nom, chemin });
  };
  ajouter('edge', cheminRegistre('msedge.exe'));
  ajouter('edge', path.win32.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
  ajouter('edge', path.win32.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
  if (local) ajouter('edge', path.win32.join(local, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
  ajouter('chrome', cheminRegistre('chrome.exe'));
  ajouter('chrome', path.win32.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'));
  ajouter('chrome', path.win32.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'));
  if (local) ajouter('chrome', path.win32.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'));
  return liste;
}

/**
 * Premier navigateur présent sur le disque.
 * @param {{env?: NodeJS.ProcessEnv, cheminRegistre?: (exe: string) => string|undefined, existe?: (chemin: string) => boolean}} [o]
 * @returns {Navigateur|null}
 */
export function trouverNavigateur(o = {}) {
  const existe = o.existe ?? existeSurDisque;
  return candidatsNavigateur(o.env ?? process.env, o.cheminRegistre ?? (() => undefined)).find((n) => existe(n.chemin)) ?? null;
}

/** @param {string} chemin */
function existeSurDisque(chemin) {
  try { accessSync(chemin); return true; } catch { return false; }
}

/** Valeur par défaut de `HKLM|HKCU\…\App Paths\<exe>` (ou undefined). @param {string} exe @returns {Promise<string|undefined>} */
export async function lireAppPaths(exe) {
  for (const ruche of ['HKCU', 'HKLM']) {
    const sortie = await new Promise((ok) => {
      execFile('reg.exe', ['query', `${ruche}\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\${exe}`, '/ve'],
        { windowsHide: true, timeout: 3000 }, (err, stdout) => ok(err ? '' : String(stdout)));
    });
    const m = /REG_(?:EXPAND_)?SZ\s+(.+?)\s*$/m.exec(/** @type {string} */ (sortie));
    if (m) return m[1].replace(/^"|"$/g, '').replace(/%([^%]+)%/g, (t, v) => process.env[v] ?? t);
  }
  return undefined;
}

/** Profil dédié de la fenêtre FORGE. */
export function dossierProfil() {
  return path.join(dossierDonnees(), 'navigateur');
}

/** Arguments du mode application. @param {string} url @param {string} profil */
export function argumentsApplication(url, profil) {
  return [
    `--app=${url}`, `--user-data-dir=${profil}`,
    `--window-size=${TAILLE_FENETRE.largeur},${TAILLE_FENETRE.hauteur}`,
    '--no-first-run', '--no-default-browser-check',
  ];
}

/**
 * Ouvre l'adresse dans une fenêtre FORGE (processus détaché, sans shell) ; renvoie ce qui a été utilisé.
 * @param {string} url
 * @param {{navigateur?: Navigateur|null, lancer?: typeof spawn, journal?: (m: string) => void}} [o]
 * @returns {Promise<'edge'|'chrome'|'defaut'>}
 */
export async function ouvrirFenetre(url, o = {}) {
  const lancer = o.lancer ?? spawn;
  const journal = o.journal ?? (() => {});
  let navigateur = o.navigateur;
  if (navigateur === undefined) {
    const registre = { 'msedge.exe': await lireAppPaths('msedge.exe'), 'chrome.exe': await lireAppPaths('chrome.exe') };
    navigateur = trouverNavigateur({ cheminRegistre: (exe) => registre[/** @type {'msedge.exe'|'chrome.exe'} */ (exe)] });
  }
  if (navigateur) {
    const ok = await detache(lancer, navigateur.chemin, argumentsApplication(url, dossierProfil()));
    if (ok) { journal(`Fenêtre ouverte avec ${navigateur.nom} (${navigateur.chemin})`); return navigateur.nom; }
    journal(`Échec du lancement de ${navigateur.chemin}, navigateur par défaut`);
  } else {
    journal('Ni Edge ni Chrome trouvés : navigateur par défaut');
  }
  await detache(lancer, 'rundll32.exe', ['url.dll,FileProtocolHandler', url]);
  return 'defaut';
}

/** Lance sans attendre la fin ; vrai si le processus a démarré. @param {typeof spawn} lancer @param {string} exe @param {string[]} args */
function detache(lancer, exe, args) {
  return new Promise((ok) => {
    let enfant;
    try {
      enfant = lancer(exe, args, { detached: true, stdio: 'ignore', windowsHide: false, shell: false });
    } catch { ok(false); return; }
    enfant.once('error', () => ok(false));
    enfant.once('spawn', () => { enfant.unref(); ok(true); });
  });
}
