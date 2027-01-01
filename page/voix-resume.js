// @ts-check
// Ce que FORGE lit à voix haute : un RÉSUMÉ court d'une réponse de Claude (premières phrases ou titres des puces,
// jamais de code : « bloc de code ») et une version courte d'une carte d'autorisation (la commande entière reste à
// l'écran). Aucun accès au DOM : testé dans Node.

import { niveauRisque, questionAutorisation, LIBELLES_RISQUE } from './risque.js';

const MAX_CARACTERES = 420;

/** Markdown en ligne → texte à dire. @param {string} t */
function enLigne(t) {
  return t
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/[^\s)]*[^\s.,;:!?)]/g, 'lien')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|\W)[*_](\S[^*_]*?)[*_](?=\W|$)/g, '$1$2')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Découpe en phrases (point, ! ou ? suivis d'une espace ; « 1.5 » et « fichier.js » restent entiers). @param {string} t */
export function phrases(t) {
  return t.split(/(?<=[.!?…])\s+(?=[A-ZÀ-ÖØ-Ý0-9«"(])/).map((p) => p.trim()).filter(Boolean);
}

/**
 * Résumé d'une réponse pour la voix : premières phrases (3 au plus) ; si la réponse commence par une liste, les
 * titres des puces (le texte avant « : »). Les blocs de code deviennent « bloc de code ».
 * @param {string} markdown @param {{phrases?: number}} [o]
 */
export function resumeLecture(markdown, o = {}) {
  const nb = o.phrases ?? 3;
  const lignes = String(markdown ?? '').replace(/\r\n/g, '\n').replace(/```[\s\S]*?(```|$)/g, '\n§CODE§\n').split('\n');
  /** @type {string[]} */ const morceaux = [];
  /** @type {string[]} */ let paragraphe = [];
  const fermer = () => { if (paragraphe.length) { morceaux.push(enLigne(paragraphe.join(' '))); paragraphe = []; } };
  /** @type {string[]} */ const puces = [];
  let enListe = false;
  for (const brute of lignes) {
    const l = brute.trim();
    if (!l) { fermer(); continue; }
    if (l === '§CODE§') { fermer(); morceaux.push('Bloc de code.'); continue; }
    if (/^\|/.test(l) || /^[-=]{3,}$/.test(l)) { fermer(); continue; } // tableaux, séparateurs
    const titre = /^#{1,6}\s+(.*)$/.exec(l);
    if (titre) { fermer(); morceaux.push(`${enLigne(titre[1]).replace(/[.:]$/, '')}.`); continue; }
    const puce = /^(?:[-*+]|\d+[.)])\s+(.*)$/.exec(l);
    if (puce) {
      fermer();
      const t = enLigne(puce[1]);
      const court = (t.split(/\s:\s|:\s/)[0] || t).replace(/[.;,]$/, '');
      puces.push(court);
      if (!enListe) { enListe = true; morceaux.push('§PUCES§'); }
      continue;
    }
    if (enListe && /^\s{2,}/.test(brute)) continue; // suite d'une puce
    enListe = false;
    paragraphe.push(l.replace(/^>\s?/, ''));
  }
  fermer();
  /** @type {string[]} */ const dit = [];
  let compte = 0;
  for (const m of morceaux) {
    if (compte >= nb) break;
    if (m === '§PUCES§') {
      if (!puces.length) continue;
      const liste = puces.splice(0, 5);
      dit.push(`${liste.join(' ; ')}.`);
      compte++;
      continue;
    }
    for (const p of phrases(m)) { if (compte >= nb) break; dit.push(p); compte++; }
  }
  let texte = dit.join(' ').replace(/\s+/g, ' ').trim();
  if (texte.length > MAX_CARACTERES) texte = `${texte.slice(0, MAX_CARACTERES).replace(/\s+\S*$/, '')}…`;
  return texte;
}

/**
 * Carte d'autorisation, version courte pour la voix (la commande COMPLÈTE est à l'écran).
 * @param {{outil: string, entree?: any}} demande
 */
export function resumeDemande(demande) {
  const outil = String(demande?.outil ?? '');
  const e = demande?.entree ?? {};
  const niveau = niveauRisque(/** @type {any} */ (demande));
  let objet = '';
  if (typeof e.command === 'string') {
    const c = e.command.replace(/\s+/g, ' ').trim();
    objet = c.length > 70 ? `${c.slice(0, 70).replace(/\s+\S*$/, '')}, la suite est à l’écran` : c;
  } else if (typeof e.file_path === 'string') {
    objet = `fichier ${e.file_path.split(/[\\/]/).pop()}`;
  } else if (typeof e.url === 'string') {
    try { objet = `page ${new URL(e.url).host}`; } catch { objet = 'une page web'; }
  } else if (typeof e.query === 'string') {
    objet = `recherche ${e.query.slice(0, 60)}`;
  }
  const question = questionAutorisation(outil).replace(/\s*\?$/, '');
  const fin = niveau === 'attention' ? 'Action irréversible : seul un clic peut l’autoriser.'
    : `Niveau ${LIBELLES_RISQUE[niveau].toLowerCase()}.`;
  return `${question}${objet ? ` : ${objet}` : ''}. ${fin}`;
}
