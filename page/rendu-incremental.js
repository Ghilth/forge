// @ts-check
// Rendu incrémental du panneau d'activité (fonctions pures, importables par Node) : chaque carte garde son
// nœud tant que sa signature ne change pas. Reconstruire tout le panneau à chaque événement d'outil effaçait
// la sélection, le défilement des blocs `pre`, le focus clavier, et refaisait des centaines de diffs.

/**
 * Signature d'une action et de ses descendants : change dès que l'une d'elles change (`version`).
 * @param {{version: number, enfants: any[]}} a @returns {string}
 */
export function signature(a) {
  return a.enfants.length ? `${a.version}[${a.enfants.map(signature).join(',')}]` : String(a.version);
}

/**
 * Clé et signature de chaque ligne du Résumé (groupe d'actions semblables ou action seule).
 * @param {{genre: string, actions: {id: string, version: number, enfants: any[]}[]}[]} groupes
 * @returns {{cle: string, sig: string}[]}
 */
export function lignesResume(groupes) {
  return groupes.map((g) => (g.actions.length > 1
    ? { cle: `g-${g.actions[0].id}`, sig: `${g.genre}:${g.actions.map(signature).join(',')}` }
    : { cle: `r-${g.actions[0].id}`, sig: signature(g.actions[0]) }));
}

/**
 * Lignes nouvelles ou changées entre deux rendus (clé → signature).
 * @param {Map<string, string>} avant @param {{cle: string, sig: string}[]} apres @returns {string[]}
 */
export function clesChangees(avant, apres) {
  return apres.filter((l) => avant.get(l.cle) !== l.sig).map((l) => l.cle);
}

/**
 * Nœuds gardés par clé : `prendre` rend le nœud connu si la signature n'a pas changé, sinon en fabrique un
 * et le met à la place de l'ancien (`remplacer`).
 * @template N
 */
export class CacheNoeuds {
  constructor() {
    /** @type {Map<string, {sig: string, noeud: N}>} */
    this.m = new Map();
  }

  /** @param {string} cle @param {string} sig @param {() => N} fabriquer @param {(ancien: N, neuf: N) => void} [remplacer] @returns {N} */
  prendre(cle, sig, fabriquer, remplacer) {
    const e = this.m.get(cle);
    if (e && e.sig === sig) return e.noeud;
    const neuf = fabriquer();
    if (e && remplacer) remplacer(e.noeud, neuf);
    this.m.set(cle, { sig, noeud: neuf });
    return neuf;
  }

  /** Signatures connues (pour `clesChangees`). @returns {Map<string, string>} */
  signatures() {
    return new Map([...this.m].map(([k, v]) => [k, v.sig]));
  }

  /** Oublie les clés qui ne sont plus affichées. @param {Set<string>} gardees */
  garderSeulement(gardees) {
    for (const k of this.m.keys()) if (!gardees.has(k)) this.m.delete(k);
  }

  vider() { this.m.clear(); }
}

/**
 * Met les enfants de `parent` dans l'ordre voulu sans toucher à ceux déjà en place (le plus souvent :
 * seulement des ajouts à la fin). Les nœuds en trop restent en queue puis sont retirés.
 * @param {{childNodes: ArrayLike<any>, insertBefore: (n: any, ref: any) => any, removeChild: (n: any) => any}} parent
 * @param {any[]} voulus
 */
export function placerEnfants(parent, voulus) {
  voulus.forEach((n, i) => {
    const actuel = parent.childNodes[i];
    if (actuel !== n) parent.insertBefore(n, actuel ?? null);
  });
  while (parent.childNodes.length > voulus.length) parent.removeChild(parent.childNodes[parent.childNodes.length - 1]);
}
