// @ts-check
// Anciens messages d'une conversation reprise, relus dans la transcription de Claude Code
// (`<dossierHistorique(projet)>\<sessionId>.jsonl`, une ligne JSON par entrée ; parfois des dizaines de Mo).

import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { dossierHistorique } from './historique.js';
import { traduireObjet } from './evenements.js';

/** @typedef {import('./evenements.js').EvenementUI} EvenementUI */

export const PASSES_MAX = 2000;
const PIECES_JOINTES = /\n\nFichiers joints :\n([\s\S]*)$/;
const SANS_TEXTE = '(voir les pièces jointes)';
// Traces de commandes du terminal (« /clear », « ! dir »…) et interruptions : pas des messages.
const TRACE_TERMINAL = /^\s*(<(command-|local-command-|bash-)|\[Request interrupted)/;

/** Nom affiché d'une pièce enregistrée par FORGE (`<uuid>-<nom>`). @param {string} chemin */
function nomDePiece(chemin) {
  const base = chemin.trim().split(/[\\/]/).pop() ?? '';
  return base.replace(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-/i, '') || base;
}

/**
 * Message tapé par l'utilisateur → événement `utilisateur`, ou null (ligne à ignorer).
 * @param {any} o ligne `user` de la transcription @returns {EvenementUI|null}
 */
function messageUtilisateur(o) {
  const contenu = o.message?.content;
  /** @type {string[]} */
  const textes = [];
  let images = 0;
  if (typeof contenu === 'string') textes.push(contenu);
  else if (Array.isArray(contenu)) {
    for (const b of contenu) {
      if (b?.type === 'text' && typeof b.text === 'string') textes.push(b.text);
      else if (b?.type === 'image') images++;
    }
  } else return null;
  let texte = textes.join('\n');
  if (TRACE_TERMINAL.test(texte)) return null;
  /** @type {string[]} */
  const pieces = [];
  for (let i = 1; i <= images; i++) pieces.push(images > 1 ? `image ${i}` : 'image');
  const jointes = PIECES_JOINTES.exec(texte);
  if (jointes) {
    texte = texte.slice(0, jointes.index);
    for (const ligne of jointes[1].split('\n')) if (ligne.trim()) pieces.push(nomDePiece(ligne));
  }
  if (texte.trim() === SANS_TEXTE) texte = '';
  if (!texte.trim() && pieces.length === 0) return null;
  return pieces.length ? { type: 'utilisateur', texte, pieces } : { type: 'utilisateur', texte };
}

/**
 * Une ligne de la transcription → événements pour la page (vide si la ligne n'en donne pas).
 * @param {string} ligne @returns {EvenementUI[]}
 */
export function evenementsDeLigne(ligne) {
  let o;
  try { o = JSON.parse(ligne); } catch { return []; }
  if (!o || typeof o !== 'object') return [];
  if (o.type !== 'user' && o.type !== 'assistant') return []; // instantanés, titres, coûts… : sans intérêt ici
  // Sous-agents, injections internes (compétences, rappels), résumés de compactage : jamais affichés.
  if (o.isSidechain || o.isMeta || o.isCompactSummary || o.isVisibleInTranscriptOnly) return [];
  if (o.parent_tool_use_id) return [];
  if (o.type === 'assistant') return traduireObjet(o);
  const contenu = o.message?.content;
  if (Array.isArray(contenu) && contenu.some((b) => b?.type === 'tool_result')) {
    // La transcription range le résultat enrichi sous `toolUseResult`, le flux sous `tool_use_result`.
    if (o.tool_use_result === undefined && o.toolUseResult !== undefined) o.tool_use_result = o.toolUseResult;
    return traduireObjet(o);
  }
  // Notifications de tâches, messages d'autres sessions : pas l'utilisateur.
  if (o.promptSource === 'system' || (o.origin && typeof o.origin === 'object' && o.origin.kind !== 'human')) return [];
  const e = messageUtilisateur(o);
  return e ? [e] : [];
}

const HORODATAGE = /"timestamp"\s*:\s*"([^"]{10,40})"/;

/**
 * Les `max` derniers événements de la transcription, chacun marqué `passe: true`, et l'instant (ms) de chacun
 * (`dates[i]`, null s'il est inconnu) ; listes vides si elle est absente. Lue ligne à ligne (flux), jamais en entier.
 * @param {string} projet @param {string} sessionId @param {number} [max]
 * @returns {Promise<{evenements: EvenementUI[], dates: (number|null)[]}>}
 */
export async function lireHistoriqueDate(projet, sessionId, max = PASSES_MAX) {
  const fichier = path.join(dossierHistorique(projet), `${sessionId}.jsonl`);
  try {
    if (!(await fs.stat(fichier)).isFile()) return { evenements: [], dates: [] };
  } catch {
    return { evenements: [], dates: [] };
  }
  /** @type {EvenementUI[]} */
  const evenements = [];
  /** @type {(number|null)[]} */
  const dates = [];
  const flux = createReadStream(fichier, { encoding: 'utf8' });
  const lecteur = createInterface({ input: flux, crlfDelay: Infinity });
  try {
    await new Promise((ok, ko) => {
      flux.on('error', ko);
      lecteur.on('line', (ligne) => {
        if (!ligne.trim()) return;
        const evs = evenementsDeLigne(ligne);
        if (!evs.length) return;
        const m = HORODATAGE.exec(ligne);
        const t = m ? Date.parse(m[1]) : NaN;
        for (const e of evs) { evenements.push(e); dates.push(Number.isFinite(t) ? t : null); }
        if (evenements.length > 2 * max) {
          evenements.splice(0, evenements.length - max);
          dates.splice(0, dates.length - max);
        }
      });
      lecteur.on('close', () => ok(undefined));
    });
  } catch {
    // Illisible en cours de route : on garde ce qui a été lu.
  } finally {
    lecteur.close();
    flux.destroy();
  }
  return { evenements: evenements.slice(-max).map((e) => ({ ...e, passe: true })), dates: dates.slice(-max) };
}

/**
 * Les `max` derniers événements de la transcription, chacun marqué `passe: true` ; [] si elle est absente.
 * @param {string} projet @param {string} sessionId @param {number} [max]
 * @returns {Promise<EvenementUI[]>}
 */
export async function lireHistorique(projet, sessionId, max = PASSES_MAX) {
  return (await lireHistoriqueDate(projet, sessionId, max)).evenements;
}
