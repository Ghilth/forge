// @ts-check
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { sessionsApp } from './config.js';

/** Chaque unité UTF-16 hors [A-Za-z0-9] devient `-` (constaté sur Claude Code, voir docs/notes-cli.md). */
export function encoderChemin(/** @type {string} */ chemin) {
  return chemin.replace(/[^A-Za-z0-9]/g, '-');
}

/**
 * `<USERPROFILE>\.claude\projects\<chemin encodé>`.
 * `MON_EDITEUR_CLAUDE_HOME` remplace `%USERPROFILE%` (le dossier `.claude` est dessous), lu à chaque appel.
 */
export function dossierHistorique(/** @type {string} */ projet) {
  const base = process.env.MON_EDITEUR_CLAUDE_HOME || process.env.USERPROFILE || os.homedir();
  return path.join(base, '.claude', 'projects', encoderChemin(projet));
}

/** @param {any} contenu @returns {string|null} */
function texteDuMessage(contenu) {
  if (typeof contenu === 'string') return contenu.trim() || null;
  if (Array.isArray(contenu)) {
    const t = contenu.filter((b) => b && b.type === 'text' && typeof b.text === 'string')
      .map((b) => b.text).join('\n').trim();
    return t || null;
  }
  return null;
}

const TAILLE_DEBUT = 64 * 1024;

/**
 * Lit seulement le début du fichier ; la dernière ligne, si le bloc est coupé, est écartée
 * (`coupe` garde alors le texte brut de son début).
 */
async function lireDebut(/** @type {string} */ fichier) {
  const fh = await fs.open(fichier, 'r');
  try {
    const st = await fh.stat();
    const buf = Buffer.alloc(Math.min(TAILLE_DEBUT, st.size));
    const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
    let debut = buf.subarray(0, bytesRead).toString('utf8');
    let coupe = '';
    if (st.size > bytesRead) {
      const fin = debut.lastIndexOf('\n') + 1;
      coupe = debut.slice(fin);
      debut = debut.slice(0, fin);
    }
    return { st, debut, coupe };
  } finally {
    await fh.close();
  }
}

const LIGNE_USER = /"type"\s*:\s*"user"/;
const BLOC_TEXTE = /"type"\s*:\s*"text"\s*,\s*"text"\s*:\s*"/;

/**
 * Titre d'un premier message trop long pour le bloc lu (capture d'écran jointe : la ligne dépasse 64 Ko) :
 * premier `"type":"text","text":"…"` du début brut de la ligne `user`, chaîne JSON décodée (éventuellement tronquée).
 * @param {string} brut @returns {string|null}
 */
export function texteDansCoupe(brut) {
  if (!LIGNE_USER.test(brut)) return null;
  const m = BLOC_TEXTE.exec(brut);
  if (!m) return null;
  const reste = brut.slice(m.index + m[0].length);
  let fin = 0;
  while (fin < reste.length && reste[fin] !== '"') fin += reste[fin] === '\\' ? 2 : 1;
  let chaine = reste.slice(0, Math.min(fin, reste.length));
  // Coupée au milieu d'un échappement (unicode, saut de ligne…) : on raccourcit jusqu'à ce qu'elle se décode.
  for (let essai = 0; essai < 8 && chaine.length > 0; essai++) {
    try { return JSON.parse(`"${chaine}"`).trim() || null; } catch { chaine = chaine.slice(0, -1); }
  }
  return null;
}

/** @returns {Promise<{id:string,titre:string,date:string,depuisApp:boolean}[]>} */
export async function listerSessions(/** @type {string} */ projet) {
  const dir = dossierHistorique(projet);
  let noms;
  try { noms = await fs.readdir(dir); } catch { return []; }
  const app = await sessionsApp();
  const sessions = [];
  for (const nom of noms) {
    if (!nom.endsWith('.jsonl')) continue;
    try {
      const fichier = path.join(dir, nom);
      const { st, debut, coupe } = await lireDebut(fichier);
      let titre = null;
      let valides = 0;
      let lignes = 0;
      for (const l of debut.split('\n')) {
        if (!l.trim()) continue;
        lignes++;
        let o;
        try { o = JSON.parse(l); } catch { continue; }
        valides++;
        if (o && o.type === 'user') titre = texteDuMessage(o.message?.content);
        if (titre) break;
      }
      if (!titre && coupe) titre = texteDansCoupe(coupe);
      if (lignes > 0 && valides === 0 && !titre) continue; // début du fichier corrompu
      const id = nom.slice(0, -'.jsonl'.length);
      sessions.push({
        id,
        titre: titre ? [...titre].slice(0, 60).join('') : 'Sans titre',
        date: st.mtime.toISOString(),
        depuisApp: app.has(id),
      });
    } catch { /* illisible : ignoré */ }
  }
  return sessions.sort((a, b) => b.date.localeCompare(a.date));
}
