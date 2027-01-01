// @ts-check
// Fonctions pures (importables par Node) : ce que fait Claude, dit en français simple.
// Une action = un événement `outil` (puis son `resultat-outil`) venu du serveur.

/** @typedef {'lecture'|'modif'|'commande'|'recherche'|'agent'|'web'|'autre'} Genre */
/** Morceau de phrase : texte simple, ou nom de fichier / commande (affiché en police de code). */
/** @typedef {{texte: string, code?: boolean}} Morceau */
/**
 * @typedef {Object} Action
 * @property {string} id
 * @property {string} nom nom de l'outil (Read, Bash…)
 * @property {any} entree
 * @property {'cours'|'ok'|'ko'|'arret'} statut
 * @property {Action[]} [enfants]
 */

/** @type {Record<string, Genre>} */
const GENRES = {
  Read: 'lecture', NotebookRead: 'lecture',
  Edit: 'modif', Write: 'modif', MultiEdit: 'modif', NotebookEdit: 'modif',
  Bash: 'commande', PowerShell: 'commande', BashOutput: 'commande',
  Grep: 'recherche', Glob: 'recherche', LS: 'recherche',
  Agent: 'agent', Task: 'agent',
  WebFetch: 'web', WebSearch: 'web',
};

/** Libellé du badge de type (les univers le mettent en capitales). @type {Record<Genre, string>} */
export const LIBELLES_GENRE = {
  lecture: 'Lecture', modif: 'Modification', commande: 'Commande', recherche: 'Recherche',
  agent: 'Sous-agent', web: 'Web', autre: 'Outil',
};

/** @param {string} nom @returns {Genre} */
export function genreOutil(nom) {
  return GENRES[nom] ?? 'autre';
}

/** Dernier élément d'un chemin Windows ou POSIX. @param {any} chemin */
export function nomFichier(chemin) {
  return String(chemin ?? '').split(/[\\/]/).filter(Boolean).pop() || String(chemin ?? '');
}

/** Dossier d'un chemin (sans le nom du fichier). @param {any} chemin */
export function dossierDe(chemin) {
  const morceaux = String(chemin ?? '').split(/[\\/]/);
  morceaux.pop();
  return morceaux.join('/');
}

export const COMMANDE_COURTE = 60;

/** Première ligne de la commande, coupée à 60 caractères (la commande entière reste dans la carte). @param {any} commande */
export function commandeCourte(commande) {
  const lignes = String(commande ?? '').trim().split('\n');
  let c = lignes[0] ?? '';
  const coupee = lignes.length > 1 || c.length > COMMANDE_COURTE;
  if (c.length > COMMANDE_COURTE) c = c.slice(0, COMMANDE_COURTE);
  return coupee ? `${c.trimEnd()}…` : c;
}

/** Hôte d'une adresse web (ou l'adresse telle quelle). @param {any} url */
function hote(url) {
  try { return new URL(String(url)).host || String(url); } catch { return String(url ?? ''); }
}

/** @param {string} t @returns {Morceau} */
const txt = (t) => ({ texte: t });
/** @param {string} t @returns {Morceau} */
const code = (t) => ({ texte: t, code: true });

/**
 * Phrase d'une action, au présent (en cours) ou au passé composé (`fait`).
 * @param {{nom: string, entree: any}} a @param {boolean} fait @returns {Morceau[]}
 */
export function phraseAction(a, fait) {
  const e = a.entree && typeof a.entree === 'object' ? a.entree : {};
  const nom = String(a.nom ?? '');
  switch (genreOutil(nom)) {
    case 'lecture':
      return [txt(fait ? "J'ai lu " : 'Je lis '), code(nomFichier(e.file_path ?? e.notebook_path ?? e.path ?? ''))];
    case 'modif':
      return [txt(fait ? "J'ai modifié " : 'Je modifie '), code(nomFichier(e.file_path ?? e.notebook_path ?? ''))];
    case 'commande':
      if (nom === 'BashOutput') return [txt(fait ? "J'ai lu la sortie d'une commande" : "Je lis la sortie d'une commande")];
      return [txt(fait ? "J'ai lancé : " : 'Je lance : '), code(commandeCourte(e.command))];
    case 'recherche':
      if (nom === 'LS') return [txt(fait ? "J'ai listé " : 'Je liste '), code(nomFichier(e.path ?? '') || '.')];
      return [txt(`${fait ? "J'ai cherché" : 'Je cherche'} « ${String(e.pattern ?? '')} »`)];
    case 'agent':
      return [txt(`${fait ? "J'ai délégué" : 'Je délègue'} : ${String(e.description ?? e.prompt ?? 'une tâche').split('\n')[0]}`)];
    case 'web':
      if (nom === 'WebSearch') return [txt(`${fait ? "J'ai cherché" : 'Je cherche'} sur le web « ${String(e.query ?? '')} »`)];
      return [txt(fait ? "J'ai consulté " : 'Je consulte '), code(hote(e.url))];
    default:
      return [txt(nom || 'Action')];
  }
}

/** Texte brut d'une phrase. @param {Morceau[]} morceaux */
export function texteDe(morceaux) {
  return morceaux.map((m) => m.texte).join('');
}

/**
 * Chemin relatif au projet (« src/a », « racine du projet ») ; hors du projet, le chemin entier.
 * @param {any} chemin @param {string|null} [projet]
 */
export function cheminRelatif(chemin, projet) {
  const c = String(chemin ?? '').replace(/\\/g, '/').replace(/\/+$/, '');
  if (!projet) return c;
  const p = String(projet).replace(/\\/g, '/').replace(/\/+$/, '');
  if (c.toLowerCase() === p.toLowerCase()) return 'racine du projet';
  if (c.toLowerCase().startsWith(`${p.toLowerCase()}/`)) return c.slice(p.length + 1);
  return c;
}

/** Ligne secondaire du résumé (dossier, commande…) ou ''. @param {{nom: string, entree: any}} a @param {string|null} [projet] */
export function precisionAction(a, projet = null) {
  const e = a.entree && typeof a.entree === 'object' ? a.entree : {};
  switch (genreOutil(String(a.nom ?? ''))) {
    case 'lecture':
    case 'modif': return cheminRelatif(dossierDe(e.file_path ?? e.notebook_path ?? ''), projet);
    case 'recherche': return e.path ? `dans ${cheminRelatif(e.path, projet)}` : '';
    default: return '';
  }
}

/** Une commande de tests (pytest, npm test, node --test, vitest, jest) ? @param {any} commande */
export function estCommandeTest(commande) {
  return /(^|[\s;&|(])(pytest|npm\s+(run\s+)?test|node\s+--test|vitest|jest|npx\s+(vitest|jest))\b/.test(String(commande ?? ''));
}

/** L'action est une commande de tests réussie. @param {{nom: string, entree: any, statut: string}} a */
export function testsReussis(a) {
  return genreOutil(String(a.nom)) === 'commande' && a.statut === 'ok' && estCommandeTest(a.entree?.command);
}

/** Genres regroupés en mode Résumé quand ils se suivent. */
const GROUPABLES = new Set(['lecture', 'modif', 'commande', 'recherche', 'web']);

/**
 * Mode Résumé : les actions de premier niveau qui se suivent, de même genre et toutes terminées avec succès,
 * forment un groupe (« J'ai lu 3 fichiers »). Une action en cours, en échec ou un sous-agent reste seul.
 * @template {Action} A @param {A[]} liste @returns {{genre: Genre, actions: A[]}[]}
 */
export function grouperResume(liste) {
  /** @type {{genre: Genre, actions: A[]}[]} */
  const groupes = [];
  for (const a of liste) {
    const genre = genreOutil(a.nom);
    const der = groupes[groupes.length - 1];
    const groupable = GROUPABLES.has(genre) && a.statut === 'ok';
    if (groupable && der && der.genre === genre && der.actions.every((x) => x.statut === 'ok')) der.actions.push(a);
    else groupes.push({ genre, actions: [a] });
  }
  return groupes;
}

/** @param {number} n @param {string} un @param {string} plusieurs */
export function pluriel(n, un, plusieurs) {
  return `${n} ${n > 1 ? plusieurs : un}`;
}

/** Phrase d'un groupe de plusieurs actions. @param {Genre} genre @param {number} n */
export function phraseGroupe(genre, n) {
  switch (genre) {
    case 'lecture': return `J'ai lu ${pluriel(n, 'fichier', 'fichiers')}`;
    case 'modif': return `J'ai modifié ${pluriel(n, 'fichier', 'fichiers')}`;
    case 'commande': return `J'ai lancé ${pluriel(n, 'commande', 'commandes')}`;
    case 'recherche': return `J'ai fait ${pluriel(n, 'recherche', 'recherches')}`;
    case 'web': return `J'ai consulté ${pluriel(n, 'page web', 'pages web')}`;
    default: return pluriel(n, 'action', 'actions');
  }
}

/** Détail d'un groupe : les fichiers / commandes concernés, séparés par « · ». @param {{nom: string, entree: any}[]} actions */
export function detailGroupe(actions) {
  return actions.map((a) => {
    const m = phraseAction(a, true);
    const c = m.find((x) => x.code);
    return c ? c.texte : texteDe(m);
  }).join(' · ');
}
