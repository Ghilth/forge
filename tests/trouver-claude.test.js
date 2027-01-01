// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trouverClaude, MESSAGE_CLAUDE_ABSENT, URL_INSTALLATION } from '../serveur/trouver-claude.js';

const ENV = {
  LOCALAPPDATA: 'C:\\Users\\Utilisateur\\AppData\\Local',
  USERPROFILE: 'C:\\Users\\Utilisateur',
  APPDATA: 'C:\\Users\\Utilisateur\\AppData\\Roaming',
};
const WINGET = 'C:\\Users\\Utilisateur\\AppData\\Local\\Microsoft\\WinGet\\Packages';
const EXE_WINGET = `${WINGET}\\Anthropic.ClaudeCode_Microsoft.Winget.Source_8wekyb3d8bbwe\\claude.exe`;
const EXE_NATIF = 'C:\\Users\\Utilisateur\\.local\\bin\\claude.exe';
const NPM = 'C:\\Users\\Utilisateur\\AppData\\Roaming\\npm';
const CLI_NPM = `${NPM}\\node_modules\\@anthropic-ai\\claude-code\\cli.js`;

/**
 * Faux disque : `fichiers` existent ; `lister` rend les dossiers de winget.
 * @param {string[]} fichiers @param {{env?: any, where?: string}} [o]
 */
function faux(fichiers, o = {}) {
  const ensemble = new Set(fichiers.map((f) => f.toLowerCase()));
  return {
    env: o.env ?? ENV,
    existe: (/** @type {string} */ p) => ensemble.has(p.toLowerCase()),
    lister: (/** @type {string} */ d) => (d.toLowerCase() === WINGET.toLowerCase()
      ? [...new Set(fichiers.filter((f) => f.toLowerCase().startsWith(WINGET.toLowerCase() + '\\')).map((f) => f.slice(WINGET.length + 1).split('\\')[0]))]
      : []),
    where: async () => o.where ?? '',
    node: 'C:\\Program Files\\nodejs\\node.exe',
  };
}

test('MON_EDITEUR_CLAUDE passe avant tout le reste', async () => {
  const r = await trouverClaude(faux([EXE_WINGET], { env: { ...ENV, MON_EDITEUR_CLAUDE: 'D:\\outils\\claude.exe' } }));
  assert.deepEqual(r, { executable: 'D:\\outils\\claude.exe', argsAvant: [], source: 'MON_EDITEUR_CLAUDE' });
});

test('installation winget trouvée, quel que soit le suffixe du dossier', async () => {
  const r = await trouverClaude(faux([EXE_WINGET, EXE_NATIF]));
  assert.equal(r?.executable, EXE_WINGET);
  assert.equal(r?.source, 'winget');
  const autre = `${WINGET}\\Anthropic.ClaudeCode_autre\\claude.exe`;
  assert.equal((await trouverClaude(faux([autre])))?.executable, autre);
});

test('dossier winget sans claude.exe : ignoré', async () => {
  const r = await trouverClaude(faux([`${WINGET}\\Anthropic.ClaudeCode_x\\lisezmoi.txt`, EXE_NATIF]));
  assert.equal(r?.executable, EXE_NATIF);
});

test('installateur officiel : %USERPROFILE%\\.local\\bin\\claude.exe', async () => {
  const r = await trouverClaude(faux([EXE_NATIF]));
  assert.deepEqual(r, { executable: EXE_NATIF, argsAvant: [], source: 'installateur' });
});

test('npm : le claude.exe du paquet, sinon Node + cli.js — jamais claude.cmd', async () => {
  assert.equal((await trouverClaude(faux([`${NPM}\\claude.cmd`, `${NPM}\\claude.exe`])))?.executable, `${NPM}\\claude.exe`);
  const r = await trouverClaude(faux([`${NPM}\\claude.cmd`, CLI_NPM]));
  assert.deepEqual(r, { executable: 'C:\\Program Files\\nodejs\\node.exe', argsAvant: [CLI_NPM], source: 'npm' });
  assert.equal(await trouverClaude(faux([`${NPM}\\claude.cmd`])), null);
});

test('where.exe : seul un .exe existant est retenu', async () => {
  const exe = 'D:\\bin\\claude.exe';
  const r = await trouverClaude(faux([exe], { where: `D:\\bin\\claude.cmd\r\n${exe}\r\n` }));
  assert.deepEqual(r, { executable: exe, argsAvant: [], source: 'PATH' });
  assert.equal(await trouverClaude(faux([], { where: 'D:\\bin\\claude.cmd\r\nD:\\bin\\claude.bat\r\n' })), null);
  assert.equal(await trouverClaude(faux([], { where: 'D:\\absent\\claude.exe' })), null);
});

test('rien du tout (variables absentes, where en échec) : null', async () => {
  const o = faux([], { env: {} });
  o.where = async () => { throw new Error('where absent'); };
  assert.equal(await trouverClaude(o), null);
});

test('message d’installation en français, avec la commande et le lien officiel', () => {
  assert.match(MESSAGE_CLAUDE_ABSENT, /installé/);
  assert.match(MESSAGE_CLAUDE_ABSENT, /winget install Anthropic\.ClaudeCode/);
  assert.ok(MESSAGE_CLAUDE_ABSENT.includes(URL_INSTALLATION));
  assert.match(URL_INSTALLATION, /^https:\/\//);
});
