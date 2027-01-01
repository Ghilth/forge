// @ts-check
// Fonctions pures (importables par Node) : échappement HTML, rendu d'un diff et sa phrase de résumé.

/** @typedef {{genre: '+'|'-'|' ', texte: string}} LigneDiff */
/** @typedef {{fichier: string, lignes: LigneDiff[]}} DiffUI */

/** @type {Record<string, string>} */
const ENTITES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Texte quelconque → texte sûr dans du HTML (contenu ou attribut entre guillemets). @param {string} texte */
export function echapper(texte) {
  return String(texte ?? '').replace(/[&<>"']/g, (c) => ENTITES[c]);
}

/** @type {Record<string, string>} */
const CLASSES = { '+': 'plus', '-': 'moins', ' ': 'egal' };
/** @type {Record<string, string>} */
const SIGNES = { '+': '+', '-': '−', ' ': ' ' };

/** Icône « fichier » (trait), constante. */
const ICONE_FICHIER = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/></svg>';

/**
 * Diff → HTML échappé : en-tête (nom du fichier), puis une ligne par `<div class="ligne plus|moins|egal">`.
 * C'est le SEUL HTML construit à partir de données que la page insère avec innerHTML.
 * @param {DiffUI} diff @returns {string}
 */
export function rendreDiff(diff) {
  const lignes = Array.isArray(diff?.lignes) ? diff.lignes : [];
  const corps = lignes.map((l) => {
    const genre = CLASSES[l?.genre] ? l.genre : ' ';
    return `<div class="ligne ${CLASSES[genre]}"><span class="signe">${SIGNES[genre]}</span><span class="code">${echapper(l?.texte ?? '')}</span></div>`;
  }).join('');
  return `<div class="diff"><div class="diff-tete"><span class="pilule-fichier diff-fichier">${ICONE_FICHIER}${echapper(diff?.fichier ?? '')}</span></div>`
    + `<div class="diff-defile">${corps}</div></div>`;
}

/** Lignes ajoutées et retirées (la ligne « … lignes masquées » ajoutée par le serveur est neutre). @param {DiffUI} diff */
export function compterDiff(diff) {
  let plus = 0, moins = 0;
  for (const l of Array.isArray(diff?.lignes) ? diff.lignes : []) {
    if (l?.genre === '+') plus++;
    else if (l?.genre === '-') moins++;
  }
  return { plus, moins };
}

/** @param {number} n @param {string} un @param {string} plusieurs */
const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;

/**
 * Phrase simple : « 1 ligne retirée, 4 ajoutées », « 3 lignes ajoutées », « Aucune ligne changée ».
 * @param {DiffUI} diff
 */
export function resumeDiff(diff) {
  const { plus, moins } = compterDiff(diff);
  if (!plus && !moins) return 'Aucune ligne changée';
  const parts = [];
  if (moins) parts.push(pluriel(moins, 'ligne retirée', 'lignes retirées'));
  if (plus) parts.push(moins ? pluriel(plus, 'ajoutée', 'ajoutées') : pluriel(plus, 'ligne ajoutée', 'lignes ajoutées'));
  return parts.join(', ');
}

/**
 * Total des lignes ajoutées / retirées d'un groupe d'actions (Résumé « J'ai modifié N fichiers ») ;
 * `null` si aucune n'a de diff.
 * @param {{diff?: DiffUI|null}[]} actions @returns {{plus: number, moins: number}|null}
 */
export function compterGroupe(actions) {
  const avecDiff = actions.filter((a) => a.diff);
  if (!avecDiff.length) return null;
  return avecDiff.reduce((t, a) => {
    const c = compterDiff(/** @type {DiffUI} */ (a.diff));
    return { plus: t.plus + c.plus, moins: t.moins + c.moins };
  }, { plus: 0, moins: 0 });
}
