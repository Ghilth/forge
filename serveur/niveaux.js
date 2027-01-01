// @ts-check
// Niveaux d'armure « Mark I » → « Mark L » (50) : courbe d'XP cumulée et noms. Fonctions pures (importables par la page).
//
// Courbe : il faut 100 × (n − 1)^1,5 XP au total pour atteindre Mark n. Mark II à 100, Mark V à 800, Mark X à 2 700,
// Mark XXV à 11 758, Mark L à 34 300. Chaque palier demande un peu plus que le précédent, sans mur : de Mark II à
// Mark III il faut 183 XP, de Mark XLIX à Mark L un peu plus de 1 000 (deux ou trois bonnes journées).

export const NIVEAU_MAX = 50;

/** Noms des paliers (univers-neutres : une armure qu'on assemble pièce par pièce). Index 0 = Mark I. */
export const NOMS_NIVEAUX = Object.freeze([
  'Prototype de garage', 'Ferraille ambitieuse', 'Châssis rivé', 'Bottes à réaction', 'Armure de poche',
  'Gantelets calibrés', 'Plastron poli', 'Vol stationnaire', 'Radar de bricoleur', 'Blindage d’atelier',
  'Pilote d’essai', 'Turbine silencieuse', 'Coque d’altitude', 'Visière tactique', 'Moteur ionique',
  'Sentinelle du soir', 'Ailes repliables', 'Alliage léger', 'Bouclier réfléchissant', 'Éclaireur supersonique',
  'Pile miniature', 'Cœur stabilisé', 'Exosquelette fin', 'Scaphandre des profondeurs', 'Combinaison stratosphérique',
  'Navigateur d’orage', 'Armure caméléon', 'Gardien du réseau', 'Forge mobile', 'Réacteur double',
  'Chasseur de bogues', 'Cuirasse adaptative', 'Vigie orbitale', 'Ingénieur céleste', 'Nuée de drones',
  'Armure modulaire', 'Bâtisseur de lunes', 'Titan de verre', 'Sentinelle polaire', 'Architecte des étoiles',
  'Colosse discret', 'Constellation armée', 'Comète ferreuse', 'Phare interstellaire', 'Cuirasse quantique',
  'Gardien des vents solaires', 'Forgeron d’univers', 'Armure vivante', 'Légende en orbite', 'Forge absolue',
]);

/** XP cumulée pour atteindre le niveau `n` (1 → 0). @param {number} n */
export function xpPourNiveau(n) {
  const k = Math.max(1, Math.min(NIVEAU_MAX, Math.floor(n)));
  return k <= 1 ? 0 : Math.round(100 * Math.pow(k - 1, 1.5));
}

/** Niveau atteint avec `xp` points (1 à 50). @param {number} xp */
export function niveauPourXp(xp) {
  const x = Number.isFinite(xp) ? Math.max(0, xp) : 0;
  let n = 1;
  while (n < NIVEAU_MAX && xpPourNiveau(n + 1) <= x) n++;
  return n;
}

/** Chiffres romains (1 à 3999). @param {number} n */
export function romain(n) {
  let reste = Math.max(1, Math.min(3999, Math.floor(n)));
  const table = /** @type {[number, string][]} */ ([
    [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
    [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ]);
  let s = '';
  for (const [v, r] of table) while (reste >= v) { s += r; reste -= v; }
  return s;
}

/** « Mark XLII » @param {number} n */
export function libelleMark(n) { return `Mark ${romain(n)}`; }

/** Nom du palier. @param {number} n */
export function nomNiveau(n) { return NOMS_NIVEAUX[Math.max(1, Math.min(NIVEAU_MAX, Math.floor(n))) - 1]; }

/**
 * Où en est-on dans le palier courant ?
 * @param {number} xp
 * @returns {{niveau: number, mark: string, nom: string, xp: number, debut: number, suivant: number|null, dansNiveau: number, aFaire: number|null, pct: number}}
 */
export function etatNiveau(xp) {
  const x = Math.max(0, Math.floor(Number(xp) || 0));
  const niveau = niveauPourXp(x);
  const debut = xpPourNiveau(niveau);
  const suivant = niveau >= NIVEAU_MAX ? null : xpPourNiveau(niveau + 1);
  const dansNiveau = x - debut;
  const aFaire = suivant === null ? null : suivant - debut;
  const pct = aFaire === null ? 100 : Math.min(100, Math.floor((dansNiveau / aFaire) * 100));
  return { niveau, mark: libelleMark(niveau), nom: nomNiveau(niveau), xp: x, debut, suivant, dansNiveau, aFaire, pct };
}
