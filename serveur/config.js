// @ts-check
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/** Dossier des données de l'app : `%APPDATA%\mon-editeur` (ou `MON_EDITEUR_DONNEES`, lu à chaque appel). */
export function dossierDonnees() {
  const v = process.env.MON_EDITEUR_DONNEES;
  if (v) return v;
  const appdata = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(appdata, 'mon-editeur');
}

/** Erreurs passagères de Windows (fichier ouvert au même instant par un autre lecteur, antivirus). */
const PASSAGERES = new Set(['EPERM', 'EACCES', 'EBUSY']);
const ESSAIS = 8;
const attendre = (/** @type {number} */ ms) => new Promise((ok) => setTimeout(ok, ms));

/**
 * Lit un fichier JSON ; absent ou illisible → `defaut`. `strict` (lire-modifier-écrire) : une erreur passagère qui
 * dure est levée plutôt que de rendre `defaut` (on réécrirait alors un fichier vide par-dessus le vrai).
 * @param {string} nom @param {any} defaut @param {boolean} [strict]
 */
async function lireJson(nom, defaut, strict = false) {
  for (let essai = 1; ; essai++) {
    try {
      return JSON.parse(await fs.readFile(path.join(dossierDonnees(), nom), 'utf8'));
    } catch (err) {
      const code = /** @type {any} */ (err).code;
      if (PASSAGERES.has(code) && essai < ESSAIS) { await attendre(15 * essai); continue; }
      if (strict && PASSAGERES.has(code)) throw err;
      return defaut;
    }
  }
}

let compteurTmp = 0;
/**
 * Écriture atomique (fichier temporaire puis renommage). Sous Windows, le renommage échoue (EPERM) si un lecteur a le
 * fichier ouvert à cet instant : nouvelles tentatives.
 * @param {string} nom @param {any} valeur
 */
export async function ecrireJson(nom, valeur) {
  await fs.mkdir(dossierDonnees(), { recursive: true });
  const cible = path.join(dossierDonnees(), nom);
  const tmp = `${cible}.${process.pid}.${compteurTmp++}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(valeur, null, 2), 'utf8');
  for (let essai = 1; ; essai++) {
    try { await fs.rename(tmp, cible); return; } catch (err) {
      if (!PASSAGERES.has(/** @type {any} */ (err).code) || essai >= ESSAIS) { await fs.rm(tmp, { force: true }); throw err; }
      await attendre(15 * essai);
    }
  }
}

/** Chaîne de promesses par fichier : les lire-modifier-écrire ne se chevauchent pas. */
const verrous = new Map();
/**
 * @template T
 * @param {string} nom @param {any} defaut
 * @param {(valeur: any) => Promise<{valeur: any, resultat: T}>} fn
 * @returns {Promise<T>}
 */
function modifierJson(nom, defaut, fn) {
  const cle = path.join(dossierDonnees(), nom);
  const suite = (verrous.get(cle) ?? Promise.resolve()).then(async () => {
    const { valeur, resultat } = await fn(await lireJson(nom, defaut, true));
    await ecrireJson(nom, valeur);
    return resultat;
  });
  verrous.set(cle, suite.catch(() => {}));
  return suite;
}

/** Toute la configuration (`config.json`, objet vide si absente). @returns {Promise<any>} */
export async function lireConfig() {
  const c = await lireJson('config.json', {});
  return c && typeof c === 'object' && !Array.isArray(c) ? c : {};
}

/** Modifie `config.json` sous verrou. @param {(c: any) => any} fn @returns {Promise<any>} la nouvelle configuration */
export function modifierConfig(fn) {
  return modifierJson('config.json', {}, async (c) => {
    const valeur = fn(c && typeof c === 'object' && !Array.isArray(c) ? c : {});
    return { valeur, resultat: valeur };
  });
}

/** Projets de la liste (vide au premier lancement : la page propose « Ouvrir un dossier… »). @returns {Promise<string[]>} */
export async function lireProjets() {
  const c = await lireJson('config.json', {});
  return Array.isArray(c.projets) ? c.projets.filter((p) => typeof p === 'string' && p) : [];
}

/** @param {string} chemin @returns {Promise<string[]>} */
export async function ajouterProjet(chemin) {
  const complet = path.resolve(chemin);
  let st;
  try { st = await fs.stat(complet); } catch { throw new Error('Dossier introuvable'); }
  if (!st.isDirectory()) throw new Error('Dossier introuvable');
  return modifierJson('config.json', {}, async (c) => {
    const projets = Array.isArray(c.projets) ? c.projets.filter((/** @type {any} */ p) => typeof p === 'string' && p) : [];
    if (!projets.some((p) => p.toLowerCase() === complet.toLowerCase())) projets.push(complet);
    return { valeur: { ...c, projets }, resultat: projets };
  });
}

/** @typedef {{chemin: string, nom: string, ouvert: string|null}} DetailProjet */

/** Clé (sans casse) d'un chemin de projet. @param {string} chemin */
const cleProjet = (chemin) => path.resolve(chemin).toLowerCase();

/**
 * Projets avec leur nom et leur dernière ouverture (liste « Projets récents »), dans l'ordre de la liste.
 * @returns {Promise<DetailProjet[]>}
 */
export async function detailsProjets() {
  const c = await lireConfig();
  const ouverts = c.projetsOuverts && typeof c.projetsOuverts === 'object' ? c.projetsOuverts : {};
  return (await lireProjets()).map((p) => ({
    chemin: p, nom: path.basename(p) || p, ouvert: typeof ouverts[cleProjet(p)] === 'string' ? ouverts[cleProjet(p)] : null,
  }));
}

/** Note l'ouverture d'un projet de la liste (date affichée dans « Projets récents »). @param {string} chemin */
export async function marquerProjetOuvert(chemin) {
  const projets = await lireProjets();
  if (!projets.some((p) => p.toLowerCase() === path.resolve(chemin).toLowerCase())) return false;
  await modifierConfig((c) => ({ ...c, projetsOuverts: { ...(c.projetsOuverts ?? {}), [cleProjet(chemin)]: new Date().toISOString() } }));
  return true;
}

/**
 * Retire un projet de la liste (ses fichiers ne sont jamais touchés). Le dernier projet ne se retire pas.
 * @param {string} chemin @returns {Promise<string[]>}
 */
export function retirerProjet(chemin) {
  const cle = cleProjet(chemin);
  return modifierJson('config.json', {}, async (c) => {
    const projets = Array.isArray(c.projets) ? c.projets.filter((/** @type {any} */ p) => typeof p === 'string' && p) : [];
    const reste = projets.filter((p) => cleProjet(p) !== cle);
    if (reste.length === projets.length) throw Object.assign(new Error('Projet inconnu'), { statut: 404 });
    if (!reste.length) throw Object.assign(new Error('Gardez au moins un projet dans la liste'), { statut: 409 });
    const ouverts = { ...(c.projetsOuverts ?? {}) };
    delete ouverts[cle];
    return { valeur: { ...c, projets: reste, projetsOuverts: ouverts }, resultat: reste };
  });
}

/** Dernier dossier choisi dans le sélecteur de Windows (point de départ du suivant), ou null. @returns {Promise<string|null>} */
export async function lireDernierDossier() {
  const c = await lireConfig();
  return typeof c.dernierDossier === 'string' && path.isAbsolute(c.dernierDossier) ? c.dernierDossier : null;
}

/** @param {string} dossier */
export async function noterDernierDossier(dossier) {
  await modifierConfig((c) => ({ ...c, dernierDossier: dossier }));
}

/** @param {string} sessionId */
export async function marquerSessionApp(sessionId) {
  await modifierJson('sessions.json', [], async (l) => {
    const ids = new Set(Array.isArray(l) ? l : []);
    ids.add(sessionId);
    return { valeur: [...ids], resultat: undefined };
  });
}

/** @returns {Promise<Set<string>>} */
export async function sessionsApp() {
  const l = await lireJson('sessions.json', []);
  return new Set(Array.isArray(l) ? l : []);
}
