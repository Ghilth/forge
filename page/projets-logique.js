// @ts-check
// Règles des projets partagées par la page et le serveur (aucune dépendance) : nom de dossier sûr pour Windows,
// chemin raccourci pour la liste des projets récents.

const RESERVES = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\..*)?$/i;
export const NOM_MAX = 80;

/**
 * Nom de dossier acceptable sous Windows ? @param {unknown} nom
 * @returns {string|null} message d'erreur, ou null si le nom convient
 */
export function erreurNomProjet(nom) {
  if (typeof nom !== 'string' || !nom.trim()) return 'Donnez un nom au projet';
  if (nom !== nom.trim()) return 'Le nom ne doit pas commencer ni finir par un espace';
  if (nom.length > NOM_MAX) return `Nom trop long (${NOM_MAX} caractères au plus)`;
  if (nom === '.' || nom === '..') return 'Nom réservé';
  // eslint-disable-next-line no-control-regex
  if (/[<>:"/\\|?*\x00-\x1f]/.test(nom)) return 'Ces caractères ne sont pas permis : < > : " / \\ | ? *';
  if (nom.endsWith('.')) return 'Le nom ne doit pas finir par un point';
  if (RESERVES.test(nom)) return 'Nom réservé par Windows (CON, PRN, AUX, NUL, COM1, LPT1…)';
  return null;
}

/**
 * Dossier qui contient le projet, raccourci : « …\Documents\Workspace » plutôt que « C:\Users\…\Documents\Workspace ».
 * @param {string} chemin @param {number} [garder] nombre de dossiers parents gardés
 */
export function cheminCourt(chemin, garder = 2) {
  const morceaux = String(chemin ?? '').split(/[\\/]/).filter(Boolean);
  const parents = morceaux.slice(0, -1);
  if (parents.length <= garder) return parents.join('\\') || String(chemin ?? '');
  return `…\\${parents.slice(-garder).join('\\')}`;
}
