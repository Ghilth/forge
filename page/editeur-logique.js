// @ts-check
// Logique pure de la disposition « éditeur de code » (aucun accès au DOM, testable dans Node) :
// recherche floue de la palette de commandes, bornes des panneaux redimensionnables, dernière commande lancée.

/** Minuscules sans accents ni signes diacritiques (« Écran » → « ecran »). @param {string} s */
export function normaliser(s) {
  return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae');
}

const SEPARATEUR = /[\s\-_./\:·›»«()[\]'’"]/;

/**
 * Correspondance floue façon palette de VS Code (accents et casse ignorés). Chaque mot de la requête doit
 * correspondre, dans n'importe quel ordre (« oeufs notes » trouve « Lis notes.txt, ajoute œufs ») :
 *  1. le mot apparaît tel quel dans le texte (« ouvel » dans « Nouvelle ») ;
 *  2. sinon, chaque lettre suit la précédente ou commence un mot (« nc » → « Nouvelle conversation ») —
 *     jamais des lettres éparpillées au milieu des mots.
 * Le score favorise le début du texte, les débuts de mot et les lettres qui se suivent.
 * @param {string} requete @param {string} texte
 * @returns {{score: number, positions: number[]}|null} null si rien ne correspond
 */
export function correspondanceFloue(requete, texte) {
  const mots = normaliser(requete).split(/\s+/).filter(Boolean);
  const t = normaliser(texte);
  if (!mots.length) return { score: 0, positions: [] };
  // normalize('NFD') peut allonger le texte (lettre + accent) : correspondance des indices avec le texte d'origine.
  /** @type {number[]} */
  const indices = [];
  const original = String(texte ?? '');
  for (let i = 0; i < original.length; i++) {
    const n = normaliser(original[i]).length;
    for (let k = 0; k < n; k++) indices.push(i);
  }
  const debutMot = (/** @type {number} */ k) => k === 0 || SEPARATEUR.test(t[k - 1]);
  /** Score d'un mot trouvé aux positions `pos` (indices dans le texte normalisé). @param {number[]} pos @param {number} bonus */
  const noter = (pos, bonus) => {
    let score = bonus;
    pos.forEach((p, i) => {
      score += 1;
      if (i > 0 && p === pos[i - 1] + 1) score += 5;
      if (p === 0) score += 8; else if (debutMot(p)) score += 6;
    });
    return score;
  };
  let score = -t.length * 0.01; // à égalité, le texte le plus court gagne
  /** @type {number[]} */
  const toutes = [];
  for (const q of mots) {
    const m = unMot(q, t, debutMot);
    if (!m) return null;
    score += noter(m.pos, m.bonus);
    toutes.push(...m.pos);
  }
  return { score, positions: [...new Set(toutes.map((p) => indices[p] ?? p))].sort((a, b) => a - b) };
}

/**
 * Positions d'un mot de la requête dans le texte normalisé, ou null.
 * @param {string} q @param {string} t @param {(k: number) => boolean} debutMot
 * @returns {{pos: number[], bonus: number}|null}
 */
function unMot(q, t, debutMot) {
  // 1. Sous-chaîne contiguë (de préférence en début de mot).
  let meilleure = -1;
  for (let k = t.indexOf(q); k !== -1; k = t.indexOf(q, k + 1)) {
    if (meilleure === -1) meilleure = k;
    if (debutMot(k)) { meilleure = k; break; }
  }
  if (meilleure !== -1) return { pos: Array.from(q, (_, i) => meilleure + i), bonus: 4 };
  // 2. Débuts de mot et lettres consécutives (recherche en profondeur, la suite immédiate d'abord).
  /** @type {number[]} */
  const pos = [];
  const chercher = (/** @type {number} */ i, /** @type {number} */ depuis) => {
    if (i === q.length) return true;
    if (i > 0 && t[depuis] === q[i]) { pos.push(depuis); if (chercher(i + 1, depuis + 1)) return true; pos.pop(); }
    for (let k = depuis; k < t.length; k++) {
      if (t[k] !== q[i] || !debutMot(k) || (i > 0 && k === depuis)) continue;
      pos.push(k);
      if (chercher(i + 1, k + 1)) return true;
      pos.pop();
    }
    return false;
  };
  return chercher(0, 0) ? { pos, bonus: 0 } : null;
}



/**
 * Filtre et trie une liste par correspondance floue sur `texteDe(item)` ; l'ordre d'origine départage.
 * Requête vide : la liste telle quelle.
 * @template T @param {string} requete @param {T[]} items @param {(item: T) => string} texteDe
 * @returns {{item: T, positions: number[]}[]}
 */
export function filtrerFlou(requete, items, texteDe) {
  if (!normaliser(requete).trim()) return items.map((item) => ({ item, positions: [] }));
  return items
    .map((item, ordre) => ({ item, ordre, m: correspondanceFloue(requete, texteDe(item)) }))
    .filter((x) => x.m !== null)
    .sort((a, b) => /** @type {any} */ (b.m).score - /** @type {any} */ (a.m).score || a.ordre - b.ordre)
    .map((x) => ({ item: x.item, positions: /** @type {any} */ (x.m).positions }));
}

/**
 * Découpe un texte en morceaux surlignés ou non (positions = indices des caractères trouvés).
 * @param {string} texte @param {number[]} positions @returns {{texte: string, trouve: boolean}[]}
 */
export function morceauxSurlignes(texte, positions) {
  const set = new Set(positions);
  /** @type {{texte: string, trouve: boolean}[]} */
  const morceaux = [];
  for (let i = 0; i < texte.length; i++) {
    const trouve = set.has(i);
    const dernier = morceaux[morceaux.length - 1];
    if (dernier && dernier.trouve === trouve) dernier.texte += texte[i];
    else morceaux.push({ texte: texte[i], trouve });
  }
  return morceaux;
}

/**
 * Taille d'un panneau redimensionnable : bornée par les réglages (min, max) et par la place disponible
 * (l'éditeur garde au moins `resteMin` px). Valeur illisible → `defaut`.
 * @param {number|undefined} valeur @param {{min: number, max: number, disponible?: number, resteMin?: number, defaut?: number}} o
 */
export function bornerTaille(valeur, { min, max, disponible = Infinity, resteMin = 0, defaut = min }) {
  const v = typeof valeur === 'number' && Number.isFinite(valeur) ? valeur : defaut;
  const plafond = Math.max(min, Math.min(max, disponible - resteMin));
  return Math.round(Math.min(plafond, Math.max(min, v)));
}

/** Pas du clavier pour le séparateur (flèches : 16 px, Maj : 64 px). @param {string} touche @param {boolean} maj */
export function pasClavier(touche, maj) {
  const pas = maj ? 64 : 16;
  if (touche === 'ArrowLeft' || touche === 'ArrowUp') return pas;
  if (touche === 'ArrowRight' || touche === 'ArrowDown') return -pas;
  return 0;
}

const OUTILS_COMMANDE = new Set(['Bash', 'PowerShell']);

/**
 * Dernière commande lancée (Bash, PowerShell), sous-agents compris, dans l'ordre d'arrivée.
 * @param {Iterable<{nom: string, entree: any, statut: string, sortie: string|undefined}>} actions
 * @returns {{commande: string, sortie: string, statut: string}|null}
 */
export function derniereCommande(actions) {
  let derniere = null;
  for (const a of actions) if (OUTILS_COMMANDE.has(a.nom)) derniere = a;
  if (!derniere) return null;
  const e = derniere.entree && typeof derniere.entree === 'object' ? derniere.entree : {};
  return { commande: String(e.command ?? ''), sortie: String(derniere.sortie ?? ''), statut: derniere.statut };
}

/**
 * Date très courte pour une ligne d'explorateur : « maint. », « 13 min », « 2 h », « hier », « 3 j », « 12 déc. ».
 * @param {string} iso @param {number} [maintenant]
 */
export function dateCompacte(iso, maintenant = Date.now()) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const s = Math.max(0, Math.round((maintenant - t) / 1000));
  if (s < 60) return 'maint.';
  if (s < 3600) return `${Math.round(s / 60)} min`;
  const jour = (/** @type {number} */ x) => { const d = new Date(x); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const ecartJours = Math.round((jour(maintenant) - jour(t)) / 86400000);
  if (ecartJours === 0) return `${Math.floor(s / 3600)} h`;
  if (ecartJours === 1) return 'hier';
  if (ecartJours < 7) return `${ecartJours} j`;
  return new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

/** Heure courte « 14:05 » pour la barre d'état. @param {Date} d */
export function heureCourte(d) {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
