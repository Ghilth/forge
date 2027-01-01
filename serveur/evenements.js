// @ts-check
// Traduction d'une ligne stdout de `claude -p --output-format stream-json`
// en événements pour la page. Fonction pure, sans état.

import { analyserTests } from './missions.js';

/**
 * @typedef {{genre: '+'|'-'|' ', texte: string}} LigneDiff
 * @typedef {{fichier: string, lignes: LigneDiff[]}} DiffUI
 * @typedef {(
 *   {type: 'init', sessionId: string}
 * | {type: 'texte', delta: string}
 * | {type: 'message', texte: string}
 * | {type: 'outil', id: string, parent: string|null, nom: string, resume: string, entree: any}
 * | {type: 'resultat-outil', id: string, parent: string|null, ok: boolean, sortie: string, diff: DiffUI|null, tests?: {reussis: number, echoues: number}}
 * | {type: 'fin', ok: boolean, cout?: number, erreur?: string}
 * | {type: 'utilisateur', texte: string, pieces?: string[]}
 * | {type: 'rapport', rapport: import('./missions.js').Rapport}
 * | {type: 'autorisation-auto', idOutil: string|null, outil: string, raison: 'lecture'|'tests'|'recherche'|'web'|'regle-projet'}
 * )} EvenementUI
 * `utilisateur` : message de l'utilisateur (tapé dans un onglet, ou relu dans la transcription).
 * `tests` (resultat-outil) : bilan de tests lu dans la sortie COMPLÈTE, avant qu'elle soit tronquée à SORTIE_MAX_LIGNES
 * (pytest, jest, node --test impriment leur bilan à la fin) ; absent si rien n'est reconnu.
 * `rapport` : rapport de mission, ajouté par le serveur à la fin d'un tour (conversations.js), jamais par traduire().
 * Les événements relus dans la transcription d'une conversation reprise portent `passe: true`.
 */

export const SORTIE_MAX_LIGNES = 200;
const COMMANDE_MAX = 80;

/** @param {string} texte */
function tronquer(texte) {
  const lignes = texte.split('\n');
  if (lignes.length <= SORTIE_MAX_LIGNES) return texte;
  const masquees = lignes.length - SORTIE_MAX_LIGNES;
  return [...lignes.slice(0, SORTIE_MAX_LIGNES), `… (${masquees} lignes masquées)`].join('\n');
}

/** @param {any} chemin */
function nomFichier(chemin) {
  return String(chemin ?? '').split(/[\\/]/).pop() || '';
}

/** @param {LigneDiff[]} lignes */
function borner(lignes) {
  if (lignes.length <= SORTIE_MAX_LIGNES) return lignes;
  const masquees = lignes.length - SORTIE_MAX_LIGNES;
  return [...lignes.slice(0, SORTIE_MAX_LIGNES), { genre: ' ', texte: `… (${masquees} lignes masquées)` }];
}

/** @param {string} texte @param {'+'|'-'} genre @returns {LigneDiff[]} */
function enLignes(texte, genre) {
  return texte === '' ? [] : texte.split('\n').map((t) => ({ genre, texte: t }));
}

/** @param {string} nom @param {any} entree */
function resumer(nom, entree) {
  const e = entree || {};
  switch (nom) {
    case 'Read': return `Lu ${nomFichier(e.file_path)}`;
    case 'Bash': {
      const c = String(e.command ?? '');
      return 'Commande : ' + (c.length > COMMANDE_MAX ? c.slice(0, COMMANDE_MAX) + '…' : c);
    }
    case 'Edit':
    case 'Write': return `Modifié ${nomFichier(e.file_path)}`;
    case 'Grep':
    case 'Glob': return `Cherché « ${e.pattern ?? ''} »`;
    case 'Agent': return `Sous-agent : ${e.description ?? ''}`;
    default: return nom;
  }
}

/** @param {any} tur tool_use_result @returns {DiffUI|null} */
function construireDiff(tur) {
  if (!tur || typeof tur !== 'object' || !tur.filePath) return null;
  const fichier = nomFichier(tur.filePath);
  /** @type {LigneDiff[]} */
  let lignes = [];
  if (Array.isArray(tur.structuredPatch) && tur.structuredPatch.length > 0) {
    for (const bloc of tur.structuredPatch) {
      for (const l of Array.isArray(bloc?.lines) ? bloc.lines : []) {
        if (typeof l !== 'string') continue;
        if (l.startsWith(String.fromCharCode(92))) continue; // ligne « No newline at end of file »
        const g = l[0] === '+' || l[0] === '-' ? l[0] : ' ';
        lignes.push({ genre: /** @type {'+'|'-'|' '} */ (g), texte: l.slice(1) });
      }
    }
  } else if (tur.type === 'create' && typeof tur.content === 'string') {
    lignes = enLignes(tur.content, '+');
  } else if (typeof tur.oldString === 'string' && typeof tur.newString === 'string') {
    lignes = [...enLignes(tur.oldString, '-'), ...enLignes(tur.newString, '+')];
  } else {
    return null;
  }
  return { fichier, lignes: borner(lignes) };
}

/** @param {any} contenu */
function texteDuResultat(contenu) {
  if (typeof contenu === 'string') return contenu;
  if (Array.isArray(contenu)) {
    return contenu.filter((b) => b && b.type === 'text').map((b) => b.text ?? '').join('\n');
  }
  return '';
}

/** @param {any} o blocs de contenu valides (objets) d'un message */
function listeDeBlocs(o) {
  const c = o?.message?.content;
  return Array.isArray(c) ? c.filter((b) => b && typeof b === 'object') : [];
}

/**
 * @param {string} ligne une ligne de stdout
 * @returns {EvenementUI[]}
 */
export function traduire(ligne) {
  try {
    return traduireLigne(ligne);
  } catch {
    return [];
  }
}

/** @param {string} ligne @returns {EvenementUI[]} */
function traduireLigne(ligne) {
  let o;
  try {
    o = JSON.parse(String(ligne).trim());
  } catch {
    return [];
  }
  return traduireObjet(o);
}

/**
 * Même traduction pour une ligne déjà lue (objet JSON) ; ne lève jamais.
 * @param {any} o @returns {EvenementUI[]}
 */
export function traduireObjet(o) {
  try {
    return traduireO(o);
  } catch {
    return [];
  }
}

/** @param {any} o @returns {EvenementUI[]} */
function traduireO(o) {
  if (!o || typeof o !== 'object') return [];
  const parent = o.parent_tool_use_id ?? null;
  /** @type {EvenementUI[]} */
  const ev = [];

  switch (o.type) {
    case 'system':
      if (o.subtype === 'init' && o.session_id) ev.push({ type: 'init', sessionId: o.session_id });
      break;
    case 'stream_event': {
      const d = o.event?.delta;
      if (!parent && o.event?.type === 'content_block_delta' && d?.type === 'text_delta' && d.text) {
        ev.push({ type: 'texte', delta: d.text });
      }
      break;
    }
    case 'assistant':
      for (const b of listeDeBlocs(o)) {
        if (b.type === 'text' && b.text && !parent) {
          ev.push({ type: 'message', texte: b.text });
        } else if (b.type === 'tool_use') {
          ev.push({ type: 'outil', id: b.id, parent, nom: b.name, resume: resumer(b.name, b.input), entree: b.input });
        }
      }
      break;
    case 'user': {
      const diff = construireDiff(o.tool_use_result);
      let premier = true;
      for (const b of listeDeBlocs(o)) {
        if (b.type !== 'tool_result') continue; // prompt d'un sous-agent, etc.
        const complete = texteDuResultat(b.content);
        /** @type {EvenementUI} */
        const r = {
          type: 'resultat-outil',
          id: b.tool_use_id,
          parent,
          ok: !b.is_error,
          sortie: tronquer(complete),
          diff: premier ? diff : null,
        };
        const tests = analyserTests(complete);
        if (tests) r.tests = tests;
        ev.push(r);
        premier = false;
      }
      break;
    }
    case 'result': {
      const ok = !o.is_error;
      /** @type {EvenementUI} */
      const fin = { type: 'fin', ok };
      if (typeof o.total_cost_usd === 'number') fin.cout = o.total_cost_usd;
      if (!ok) {
        fin.erreur = (typeof o.result === 'string' && o.result) ||
          (Array.isArray(o.errors) && o.errors.join('\n')) || 'Erreur inconnue';
      }
      ev.push(fin);
      break;
    }
    default:
      break;
  }
  return ev;
}
