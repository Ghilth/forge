// @ts-check
// « Mon dossier de musique » : le dossier choisi dans Personnaliser (gardé dans config.json, vérifié comme un
// projet), la liste de ses fichiers audio (le dossier et ses sous-dossiers directs) et leur lecture en flux avec
// prise en charge des plages (Range : avancer dans un morceau).
//
// Sécurité : la page ne donne jamais de chemin. Elle reçoit des identifiants (empreinte du chemin relatif) et le
// serveur ne sert QUE les fichiers de sa dernière liste ; le chemin réel (liens symboliques résolus) doit rester
// dans le dossier choisi. Aucune autre extension que celles de AUDIO.

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { lireConfig, modifierConfig } from './config.js';

/** @type {Record<string, string>} */
export const AUDIO = {
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav',
  '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac', '.webm': 'audio/webm',
};
const EXTENSIONS = new Set(['.mp3', '.ogg', '.wav', '.m4a', '.flac']);
const MAX_FICHIERS = 2000;

/** @typedef {{id: string, nom: string, dossier: string, taille: number}} FichierMusique */

/**
 * Index id → chemin absolu de la dernière liste, et le dossier (réel) qu'elle décrit. Une liste se construit à part
 * puis remplace l'index d'un coup : deux requêtes simultanées ne voient jamais un index à moitié rempli. Une seule
 * liste à la fois par dossier (les demandes simultanées attendent la même).
 * @type {{dossier: string, ids: Map<string, string>}}
 */
let index = { dossier: '', ids: new Map() };
/** @type {Map<string, Promise<FichierMusique[]>>} */
const enCours = new Map();

/** Pour les tests : l'index courant, ou en poser un (entrées fabriquées). */
export const indexMusique = {
  lire: () => index,
  /** @param {string} dossier @param {Map<string, string>} ids */
  poser: (dossier, ids) => { index = { dossier, ids }; },
};

/** @returns {Promise<string>} le dossier choisi ('' si aucun) */
export async function lireDossierMusique() {
  const c = await lireConfig();
  return typeof c.musique?.dossier === 'string' ? c.musique.dossier : '';
}

/**
 * Enregistre le dossier de musique (vide : aucun). Refusé s'il n'existe pas ou n'est pas un dossier.
 * @param {string} chemin @returns {Promise<string>} le chemin complet enregistré
 */
export async function choisirDossierMusique(chemin) {
  let complet = '';
  if (chemin.trim()) {
    complet = path.resolve(chemin.trim());
    let st;
    try { st = await fsp.stat(complet); } catch { throw new Error('Dossier introuvable'); }
    if (!st.isDirectory()) throw new Error('Dossier introuvable');
  }
  await modifierConfig((c) => ({ ...c, musique: { ...(c.musique || {}), dossier: complet } }));
  index = { dossier: '', ids: new Map() };
  return complet;
}

const idDe = (/** @type {string} */ relatif) => createHash('sha1').update(relatif.toLowerCase()).digest('hex').slice(0, 16);

/**
 * Fichiers audio du dossier (et d'un niveau de sous-dossiers), triés par dossier puis par nom. Met l'index à jour.
 * @param {string} dossier @returns {Promise<FichierMusique[]>}
 */
export function listerMusique(dossier) {
  if (!dossier) { index = { dossier: '', ids: new Map() }; return Promise.resolve([]); }
  let p = enCours.get(dossier);
  if (!p) {
    p = construireListe(dossier).finally(() => enCours.delete(dossier));
    enCours.set(dossier, p);
  }
  return p;
}

/** @param {string} dossier @returns {Promise<FichierMusique[]>} */
async function construireListe(dossier) {
  const racine = await fsp.realpath(dossier);
  /** @type {Map<string, string>} */
  const ids = new Map();
  /** @type {FichierMusique[]} */
  const out = [];
  /** @param {string} rel */
  const parcourir = async (rel, profondeur) => {
    let entrees;
    try { entrees = await fsp.readdir(path.join(racine, rel), { withFileTypes: true }); } catch { return; }
    entrees.sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }));
    for (const e of entrees) {
      if (out.length >= MAX_FICHIERS) return;
      if (e.name.startsWith('.')) continue;
      const relatif = path.join(rel, e.name);
      if (e.isDirectory()) { if (profondeur < 1) await parcourir(relatif, profondeur + 1); continue; }
      if (!e.isFile() || !EXTENSIONS.has(path.extname(e.name).toLowerCase())) continue;
      let taille = 0;
      try { taille = (await fsp.stat(path.join(racine, relatif))).size; } catch { continue; }
      const id = idDe(relatif);
      ids.set(id, path.join(racine, relatif));
      out.push({ id, nom: path.parse(e.name).name, dossier: rel, taille });
    }
  };
  await parcourir('', 0);
  index = { dossier: racine, ids }; // remplacé d'un coup
  return out;
}

/**
 * Chemin d'un fichier de la liste, vérifié : connu de l'index, extension audio, chemin réel dans le dossier choisi.
 * @param {string} id @returns {Promise<string|null>}
 */
export async function cheminDe(id) {
  if (typeof id !== 'string' || !/^[0-9a-f]{16}$/.test(id)) return null;
  const dossier = await lireDossierMusique();
  if (!dossier) return null;
  let racine;
  try { racine = await fsp.realpath(dossier); } catch { return null; }
  if (index.dossier !== racine || !index.ids.has(id)) { try { await listerMusique(dossier); } catch { return null; } }
  if (index.dossier !== racine) return null;
  const chemin = index.ids.get(id);
  if (!chemin) return null;
  // Revérifié au moment de servir (le fichier a pu être remplacé par un lien ou une jonction depuis la liste) :
  // chemin réel dans le dossier choisi, extension audio, vrai fichier.
  let reel;
  try { reel = await fsp.realpath(chemin); } catch { return null; }
  const prefixe = racine.endsWith(path.sep) ? racine : racine + path.sep;
  if (!reel.toLowerCase().startsWith(prefixe.toLowerCase())) return null;
  if (!EXTENSIONS.has(path.extname(reel).toLowerCase())) return null;
  try { if (!(await fsp.stat(reel)).isFile()) return null; } catch { return null; }
  return reel;
}

/**
 * Lit l'en-tête Range (une seule plage). @param {string|undefined} entete @param {number} taille
 * @returns {{debut: number, fin: number}|null|'invalide'} null : pas de plage (fichier entier)
 */
export function lirePlage(entete, taille) {
  if (typeof entete !== 'string' || !entete.trim()) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(entete.trim());
  if (!m || (!m[1] && !m[2])) return 'invalide';
  let debut, fin;
  if (!m[1]) { // « bytes=-500 » : les 500 derniers octets
    const n = Number(m[2]);
    if (n === 0) return 'invalide';
    debut = Math.max(0, taille - n);
    fin = taille - 1;
  } else {
    debut = Number(m[1]);
    fin = m[2] ? Math.min(Number(m[2]), taille - 1) : taille - 1;
  }
  if (!Number.isSafeInteger(debut) || debut >= taille || fin < debut) return 'invalide';
  return { debut, fin };
}

/**
 * Envoie un fichier audio, entier ou une plage (206). En-têtes : type exact, Accept-Ranges, pas de cache.
 * @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res
 * @param {string} chemin @param {Record<string, string>} [enTetes]
 */
export async function envoyerAudio(req, res, chemin, enTetes = {}) {
  const st = await fsp.stat(chemin);
  const taille = st.size;
  const type = AUDIO[path.extname(chemin).toLowerCase()] ?? 'application/octet-stream';
  const base = { ...enTetes, 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  const plage = lirePlage(req.headers.range, taille);
  if (plage === 'invalide') {
    res.writeHead(416, { ...base, 'Content-Range': `bytes */${taille}` });
    res.end();
    return;
  }
  const { debut, fin } = plage ?? { debut: 0, fin: taille - 1 };
  res.writeHead(plage ? 206 : 200, {
    ...base, 'Content-Length': String(taille === 0 ? 0 : fin - debut + 1),
    ...(plage ? { 'Content-Range': `bytes ${debut}-${fin}/${taille}` } : {}),
  });
  if (req.method === 'HEAD' || taille === 0) { res.end(); return; }
  await new Promise((ok) => {
    const flux = fs.createReadStream(chemin, { start: debut, end: fin });
    flux.on('error', () => { res.destroy(); ok(undefined); });
    res.on('close', () => { flux.destroy(); ok(undefined); });
    flux.pipe(res);
  });
}
