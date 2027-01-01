// @ts-check
// Lancement : une seule instance à la fois (instance.json), ménage des fichiers laissés par un arrêt brutal.

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { dossierDonnees } from './config.js';

export const DELAI_SONDE_MS = 1500;
export const AGE_MAX_PIECES_MS = 7 * 24 * 60 * 60 * 1000;

/** `<dossierDonnees()>\instance.json` : `{port, jeton, pid}` de l'instance en cours. */
export function cheminInstance() {
  return path.join(dossierDonnees(), 'instance.json');
}

/** @returns {Promise<{port: number, jeton: string, pid: number}|null>} */
async function lireInstance() {
  try {
    const o = JSON.parse(await fs.readFile(cheminInstance(), 'utf8'));
    if (!Number.isInteger(o?.port) || o.port <= 0 || o.port > 65535) return null;
    if (typeof o.jeton !== 'string' || !/^[A-Za-z0-9_-]{16,200}$/.test(o.jeton)) return null;
    return { port: o.port, jeton: o.jeton, pid: Number(o.pid) };
  } catch {
    return null;
  }
}

/** @param {number} port @param {string} jeton @param {number} delai @returns {Promise<boolean>} */
function repond(port, jeton, delai) {
  return new Promise((ok) => {
    const req = http.request({
      host: '127.0.0.1', port, method: 'GET', path: '/api/projets', agent: false,
      headers: { Host: `127.0.0.1:${port}`, Authorization: `Bearer ${jeton}` },
    }, (res) => { res.resume(); ok(res.statusCode === 200); });
    const minuterie = setTimeout(() => { req.destroy(); ok(false); }, delai);
    req.on('close', () => clearTimeout(minuterie));
    req.on('error', () => ok(false));
    req.end();
  });
}

/**
 * Une instance de FORGE tourne-t-elle déjà (fichier présent ET serveur qui répond avec ce jeton) ?
 * @param {number} [delai] @returns {Promise<string|null>} l'adresse à ouvrir, ou null
 */
export async function instanceEnCours(delai = DELAI_SONDE_MS) {
  const i = await lireInstance();
  if (!i) return null;
  return (await repond(i.port, i.jeton, delai)) ? `http://127.0.0.1:${i.port}/?jeton=${i.jeton}` : null;
}

/** @param {{port: number, jeton: string, pid: number}} instance */
export async function ecrireInstance(instance) {
  await fs.mkdir(dossierDonnees(), { recursive: true });
  await fs.writeFile(cheminInstance(), JSON.stringify(instance), { encoding: 'utf8', mode: 0o600 });
}

/** Supprime instance.json s'il désigne encore ce processus. @param {number} pid */
export async function supprimerInstance(pid) {
  try {
    const o = JSON.parse(await fs.readFile(cheminInstance(), 'utf8'));
    if (o?.pid === pid) await fs.rm(cheminInstance(), { force: true });
  } catch { /* absent ou illisible : rien à faire */ }
}

/** Configs MCP (elles contiennent un jeton périmé) laissées par un arrêt brutal. À n'appeler qu'au lancement. */
export async function nettoyerMcp() {
  const dossier = path.join(dossierDonnees(), 'mcp');
  let noms;
  try { noms = await fs.readdir(dossier); } catch { return; }
  await Promise.all(noms.filter((n) => n.endsWith('.json')).map((n) => fs.rm(path.join(dossier, n), { force: true }).catch(() => {})));
}

/** Pièces jointes de plus de 7 jours. @param {number} [maintenant] */
export async function purgerPieces(maintenant = Date.now()) {
  const dossier = path.join(dossierDonnees(), 'pieces');
  let noms;
  try { noms = await fs.readdir(dossier); } catch { return; }
  for (const n of noms) {
    const chemin = path.join(dossier, n);
    try {
      const st = await fs.stat(chemin);
      if (st.isFile() && maintenant - st.mtimeMs > AGE_MAX_PIECES_MS) await fs.rm(chemin, { force: true });
    } catch { /* fichier occupé ou disparu : ignoré */ }
  }
}
