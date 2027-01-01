// @ts-check
// Où est Claude Code sur cet ordinateur ? FORGE le cherche seul, dans l'ordre :
//   1. la variable d'environnement MON_EDITEUR_CLAUDE (chemin choisi à la main) ;
//   2. l'installation par winget : %LOCALAPPDATA%\Microsoft\WinGet\Packages\Anthropic.ClaudeCode_*\claude.exe ;
//   3. l'installateur officiel : %USERPROFILE%\.local\bin\claude.exe ;
//   4. l'installation par npm : son claude.exe ; jamais claude.cmd (il faudrait un shell) — pour un ancien paquet
//      sans .exe, FORGE lance directement Node avec son cli.js (aucun shell, aucune injection possible) ;
//   5. `where.exe claude`, en ne gardant que les .exe.
// Rien trouvé : `null` ; la page explique alors comment installer Claude Code.

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';

/** Page officielle d'installation (affichée quand Claude Code manque). */
export const URL_INSTALLATION = 'https://code.claude.com/docs/fr/setup';

/** Message montré quand Claude Code est introuvable (en mots simples). */
export const MESSAGE_CLAUDE_ABSENT = 'Claude Code n’est pas installé sur cet ordinateur (ou FORGE ne le trouve pas). '
  + 'Pour l’installer : ouvrez PowerShell, collez « irm https://claude.ai/install.ps1 | iex » (ou « winget install '
  + 'Anthropic.ClaudeCode ») et appuyez sur Entrée ; ouvrez ensuite une nouvelle fenêtre PowerShell et tapez « claude » '
  + 'pour vous connecter avec votre compte Claude (Pro, Max, Team…). Fermez enfin FORGE et rouvrez-le. '
  + `Aide : ${URL_INSTALLATION}`;

/**
 * @typedef {{executable: string, argsAvant: string[], source: string}} LanceurClaude
 * @typedef {{
 *   env?: Record<string, string|undefined>,
 *   existe?: (chemin: string) => boolean,
 *   lister?: (dossier: string) => string[],
 *   where?: () => Promise<string>,
 *   node?: string,
 * }} OptionsRecherche
 */

const existeParDefaut = (/** @type {string} */ p) => {
  try { return fs.statSync(p).isFile(); } catch { return false; }
};
const listerParDefaut = (/** @type {string} */ d) => {
  try { return fs.readdirSync(d); } catch { return []; }
};
/** `where.exe claude` (3 s au plus ; rien si la commande échoue). @returns {Promise<string>} */
const whereParDefaut = () => new Promise((ok) => {
  execFile('where.exe', ['claude'], { windowsHide: true, timeout: 3000 }, (err, sortie) => ok(err ? '' : String(sortie)));
});

/**
 * Cherche Claude Code. `env`, `existe`, `lister`, `where`, `node` : remplaçables (tests).
 * @param {OptionsRecherche} [o] @returns {Promise<LanceurClaude|null>}
 */
export async function trouverClaude(o = {}) {
  const env = o.env ?? process.env;
  const existe = o.existe ?? existeParDefaut;
  const lister = o.lister ?? listerParDefaut;
  const node = o.node ?? process.execPath;
  const win = path.win32;

  // 1. Choix explicite : respecté tel quel (s'il est faux, le message d'erreur le montrera).
  const explicite = env.MON_EDITEUR_CLAUDE?.trim();
  if (explicite) return { executable: explicite, argsAvant: [], source: 'MON_EDITEUR_CLAUDE' };

  // 2. winget : le nom du dossier contient un suffixe propre à la source (…_Microsoft.Winget.Source_8wekyb3d8bbwe).
  if (env.LOCALAPPDATA) {
    const paquets = win.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Packages');
    const dossiers = lister(paquets).filter((n) => /^Anthropic\.ClaudeCode_/i.test(n)).sort();
    for (const d of dossiers) {
      const exe = win.join(paquets, d, 'claude.exe');
      if (existe(exe)) return { executable: exe, argsAvant: [], source: 'winget' };
    }
  }

  // 3. Installateur officiel (script install.ps1).
  if (env.USERPROFILE) {
    const exe = win.join(env.USERPROFILE, '.local', 'bin', 'claude.exe');
    if (existe(exe)) return { executable: exe, argsAvant: [], source: 'installateur' };
  }

  // 4. npm (npm install -g @anthropic-ai/claude-code) : le .exe, sinon Node + cli.js, jamais claude.cmd.
  if (env.APPDATA) {
    const npm = win.join(env.APPDATA, 'npm');
    const paquet = win.join(npm, 'node_modules', '@anthropic-ai', 'claude-code');
    for (const exe of [win.join(npm, 'claude.exe'), win.join(paquet, 'bin', 'claude.exe')]) {
      if (existe(exe)) return { executable: exe, argsAvant: [], source: 'npm' };
    }
    const cli = win.join(paquet, 'cli.js');
    if (existe(cli)) return { executable: node, argsAvant: [cli], source: 'npm' };
  }

  // 5. Le PATH, par where.exe : seulement un .exe (un .cmd ou .bat demanderait un shell).
  const sortie = await (o.where ?? whereParDefaut)().catch(() => '');
  for (const ligne of sortie.split(/\r?\n/)) {
    const p = ligne.trim();
    if (p && /\.exe$/i.test(p) && existe(p)) return { executable: p, argsAvant: [], source: 'PATH' };
  }
  return null;
}
