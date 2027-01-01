// @ts-check
// Fonction pure (importable par Node) : niveau de risque d'une demande d'autorisation.
//   lecture   : regarder sans rien changer (calme, bleu)
//   verifier  : commande, modification hors du projet, web, autre outil (ambre)
//   attention : commande destructrice — suppression, écrasement, historique git réécrit (rouge, rayures)
// Le niveau n'est qu'un repère visuel : la commande COMPLÈTE est toujours affichée, et rien n'est autorisé seul.

/** @typedef {'lecture'|'verifier'|'attention'} Risque */

const OUTILS_LECTURE = new Set(['Read', 'NotebookRead', 'Grep', 'Glob', 'LS']);
const OUTILS_COMMANDE = new Set(['Bash', 'PowerShell']);

// Principe : une fausse alerte est acceptable, un « À vérifier » sur une commande destructrice ne l'est pas.
// Chaque MOT de chaque segment est comparé (pas seulement le premier) : les enveloppes (`bash -c "…"`, `iex "…"`,
// `cmd /s /c …`, `find -exec …`, `xargs …`, `% { … }`, `$( … )`) n'ont donc pas besoin d'être toutes connues.

/** Mots qui suppriment ou écrasent, où qu'ils soient (Unix, cmd.exe, PowerShell et leurs alias). */
const DESTRUCTEURS = new Set([
  'rm', 'rmdir', 'rd', 'del', 'erase', 'remove-item', 'ri', 'shred', 'unlink',
  'format-volume', 'diskpart', 'mkfs', 'clear-disk', 'clear-content', 'clc', 'remove-itemproperty',
  'set-content', 'out-file',
]);
/** Mots destructeurs seulement en tête de segment (trop courants ailleurs : `npm run format`). */
const DESTRUCTEURS_EN_TETE = new Set(['format']);
/** Options globales de git suivies d'une valeur (`git -C dossier push`). */
const GIT_OPTIONS_A_VALEUR = new Set(['-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--super-prefix']);

/** Retire `{ } ( ) $( ` et les guillemets, qui collent aux mots sans en changer le sens. @param {string} s */
const nettoyer = (s) => s.replace(/[{}()`"']/g, ' ').replace(/\$(?=\s)/g, ' ');

/** Découpe une ligne de commande en segments (; && || | & retour à la ligne), puis en mots. @param {string} commande */
function segments(commande) {
  return commande.split(/\r?\n|&&|\|\||[;|&]/).map((s) => nettoyer(s).trim()).filter(Boolean)
    .map((s) => s.split(/\s+/).filter(Boolean));
}

/** Nom du programme : sans chemin, sans `.exe`, en minuscules. @param {string} mot */
const programme = (mot) => mot.toLowerCase().replace(/\.exe$/, '').split(/[\\/]/).pop() ?? '';

/** Redirection qui écrase un fichier : `>` (pas `>>`, `2>&1`, `> $null`, `>/dev/null`, `> nul`, ni `=>`). @param {string} c */
export function redirectionEcrase(c) {
  const re = />/g;
  let m;
  while ((m = re.exec(c)) !== null) {
    const i = m.index;
    const avant = c[i - 1] ?? '';
    const apres = c[i + 1] ?? '';
    if (avant === '>' || apres === '>' || avant === '=' || avant === '-' || avant === '<' || apres === '=') continue;
    if (apres === '&') continue; // 2>&1, >&2
    const cible = c.slice(i + 1).trimStart();
    if (/^(\$null|\/dev\/null|nul)(\s|$|[;|&)])/i.test(cible)) continue;
    return true;
  }
  return false;
}

/** Règles d'un programme dont seules certaines options détruisent. @param {string} prog @param {string[]} mots args (casse gardée) */
function appelDestructeur(prog, mots) {
  const args = mots.map((m) => m.toLowerCase());
  if (prog === 'find') return args.includes('-delete');
  if (prog === 'dd') return args.some((a) => a.startsWith('of='));
  if (prog === 'robocopy') return args.some((a) => a === '/mir' || a === '/purge');
  if (prog === 'rsync') return args.some((a) => a.startsWith('--delete') || a === '--remove-source-files');
  if (prog === 'move-item' || prog === 'mi' || prog === 'copy-item' || prog === 'cpi') return args.includes('-force');
  if (prog === 'mv' || prog === 'cp') return args.some((a) => a === '-f' || a === '--force' || (/^-[a-z]+$/.test(a) && a.includes('f')));
  if (prog === 'git') {
    // Options globales (`-C x`, `-c k=v`, `--git-dir=…`) sautées pour trouver la sous-commande.
    let k = 0;
    while (k < args.length && args[k].startsWith('-')) k += GIT_OPTIONS_A_VALEUR.has(args[k]) ? 2 : 1;
    const sous = args[k] ?? '';
    const reste = args.slice(k + 1);
    if (sous === 'push') return reste.some((a) => a === '-f' || a === '--force' || a.startsWith('--force-with-lease') || a === '--mirror' || a === '--delete' || a === '-d' || /^\+/.test(a));
    if (sous === 'reset') return reste.includes('--hard');
    if (sous === 'clean') return true;
    if (sous === 'branch') return mots.slice(k + 1).includes('-D'); // suppression forcée d'une branche
    if (sous === 'checkout') return reste.includes('--') || reste.includes('-f') || reste.includes('.'); // modifications locales jetées
    if (sous === 'restore') return !reste.includes('--staged');
    if (sous === 'stash') return reste.includes('drop') || reste.includes('clear');
    if (sous === 'rm') return true;
  }
  return false;
}

/** @param {string[]} mots tous les mots d'un segment */
function segmentDestructeur(mots) {
  return mots.some((mot, i) => {
    const prog = programme(mot);
    if (DESTRUCTEURS.has(prog)) return true;
    if (DESTRUCTEURS_EN_TETE.has(prog) && (i === 0 || /^[a-z]:\\?$/i.test(mots[i + 1] ?? ''))) return true;
    return appelDestructeur(prog, mots.slice(i + 1));
  });
}

/** La commande supprime, écrase ou réécrit quelque chose de façon définitive ? @param {any} commande */
export function commandeDestructrice(commande) {
  const c = String(commande ?? '');
  if (/\b(drop\s+(database|table|schema)|truncate\s+table)\b/i.test(c)) return true;
  if (redirectionEcrase(c)) return true;
  return segments(c).some(segmentDestructeur);
}

/**
 * Le serveur classe chaque demande (serveur/classement.js, qui réutilise `commandeDestructrice` d'ici) et l'envoie
 * dans `demande.niveau` : un « attention » du serveur l'emporte toujours.
 * @param {{outil: string, entree?: any, niveau?: string}} demande @returns {Risque}
 */
export function niveauRisque(demande) {
  const outil = String(demande?.outil ?? '');
  if (demande?.niveau === 'attention') return 'attention';
  if (OUTILS_COMMANDE.has(outil)) return commandeDestructrice(demande?.entree?.command) ? 'attention' : 'verifier';
  if (OUTILS_LECTURE.has(outil)) return 'lecture';
  return 'verifier';
}

/** Question posée en tête de la carte. @param {string} outil */
export function questionAutorisation(outil) {
  if (OUTILS_COMMANDE.has(outil)) return 'Autoriser cette commande ?';
  if (['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(outil)) return 'Autoriser cette modification ?';
  if (OUTILS_LECTURE.has(outil)) return 'Autoriser cette lecture ?';
  if (outil === 'WebFetch' || outil === 'WebSearch') return 'Autoriser cet accès à Internet ?';
  return `Autoriser l'outil ${outil} ?`;
}

/** Explication en français simple. @param {{outil: string, entree?: any}} demande */
export function explicationAutorisation(demande) {
  const outil = String(demande?.outil ?? '');
  const risque = niveauRisque(demande);
  if (risque === 'attention') return 'Cette commande peut supprimer ou écraser des données de façon définitive (rien ne part à la corbeille). Lisez-la en entier avant de répondre.';
  if (OUTILS_COMMANDE.has(outil)) return 'Claude veut lancer une commande sur votre ordinateur.';
  if (risque === 'lecture') return 'Claude veut lire ceci (hors des règles déjà accordées). Il ne modifiera rien.';
  if (['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(outil)) return 'Claude veut modifier un fichier en dehors du projet.';
  if (outil === 'WebFetch') return 'Claude veut lire une page sur Internet.';
  if (outil === 'WebSearch') return 'Claude veut faire une recherche sur Internet.';
  return `Claude veut utiliser l'outil ${outil}.`;
}

/**
 * « Toujours pour ce projet » est-il possible ? Le serveur le dit (`memorisable`) ; à défaut, jamais pour une action
 * irréversible. @param {{outil: string, entree?: any, niveau?: string, memorisable?: boolean}} demande
 */
export function memorisable(demande) {
  if (niveauRisque(demande) === 'attention') return false;
  return typeof demande?.memorisable === 'boolean' ? demande.memorisable : false;
}

/** Pourquoi « Toujours pour ce projet » est indisponible. @param {{outil: string, entree?: any, niveau?: string}} demande */
export function raisonNonMemorisable(demande) {
  return niveauRisque(demande) === 'attention' ? 'Jamais pour une action irréversible'
    : 'Pas de règle permanente pour ce type d’action (modification hors du projet, .claude, .git)';
}

/** Libellé du niveau. @type {Record<Risque, string>} */
export const LIBELLES_RISQUE = { lecture: 'Lecture', verifier: 'À vérifier', attention: 'Attention' };
