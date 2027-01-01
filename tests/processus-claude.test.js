// @ts-check
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { ProcessusClaude, construireArgs, cheminDeRegle, reglesADemander, reglagesGeneres } from '../serveur/processus-claude.js';

const FAUX = fileURLToPath(new URL('./faux-claude.js', import.meta.url));
const ENV_FAUX = ['FAUX_FIXTURE', 'FAUX_ECHO', 'FAUX_COUPER', 'FAUX_SORTIE', 'FAUX_STDERR', 'FAUX_SILENCE'];
/** @type {ProcessusClaude[]} */
const vivants = [];

afterEach(async () => {
  for (const k of ENV_FAUX) delete process.env[k];
  await Promise.all(vivants.splice(0).map((p) => p.arreter()));
});

/** @param {object} [extra] */
function creer(extra = {}) {
  const p = new ProcessusClaude({
    executable: process.execPath, argsAvant: [FAUX], projet: process.cwd(), mcpConfig: 'mcp.json', ...extra,
  });
  vivants.push(p);
  return p;
}

/** Collecte les événements jusqu'au premier `fin`. @param {ProcessusClaude} p @returns {Promise<any[]>} */
function jusquaFin(p) {
  return new Promise((resolve) => {
    /** @type {any[]} */
    const evs = [];
    p.on('evenement', (e) => { evs.push(e); if (e.type === 'fin') resolve(evs); });
  });
}

/** @param {string} t */
const texte = (t) => [{ type: 'text', text: t }];

test("construireArgs : arguments fixes, resume, jamais d'option dangereuse", () => {
  // Chemin réseau : ni règle allow ni ask (tout passe par la carte).
  const a = construireArgs({ executable: 'x', projet: '\\\\serveur\\partage', mcpConfig: 'c.json' });
  assert.deepEqual(a, ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
    '--include-partial-messages', '--permission-mode', 'default', '--permission-prompt-tool',
    'mcp__mon_editeur__autoriser', '--settings', '{"permissions":{"ask":["Bash(git:*)","PowerShell(git:*)"]}}', '--mcp-config', 'c.json']);
  const b = construireArgs({ executable: 'x', projet: '.', mcpConfig: 'c.json', sessionId: 'abc', argsAvant: ['f.js'] });
  assert.equal(b[0], 'f.js');
  assert.deepEqual(b.slice(-2), ['--resume', 'abc']);
  for (const interdit of ['--bare', 'bypassPermissions', '--dangerously-skip-permissions', '--setting-sources']) {
    assert.ok(!b.includes(interdit));
  }
  const c = construireArgs({ executable: 'x', projet: '.', mcpConfig: 'c.json', dossiersAjoutes: ['D:/pieces'] });
  const i = c.indexOf('--add-dir');
  assert.deepEqual(c.slice(i, i + 4), ['--add-dir', 'D:/pieces', '--mcp-config', 'c.json']);
  for (const interdit of ['--bare', 'bypassPermissions', '--dangerously-skip-permissions', '--setting-sources']) {
    assert.ok(!c.includes(interdit));
  }
});

test('construireArgs : mode default, seuls lire et modifier dans le projet et les pièces sont pré-autorisés', () => {
  const a = construireArgs({ executable: 'x', projet: 'C:\\Users\\Jean Dupont\\Projet é', mcpConfig: 'c.json',
    dossiersAjoutes: ['C:\\Users\\Jean Dupont\\AppData\\Roaming\\mon-editeur\\pieces'] });
  const i = a.indexOf('--permission-mode');
  assert.equal(a[i + 1], 'default');
  assert.ok(!a.includes('acceptEdits'));
  const regles = a.flatMap((v, k) => (a[k - 1] === '--allowedTools' ? [v] : []));
  assert.deepEqual(regles, [
    'Read(//c/Users/Jean Dupont/Projet é/**)', 'Edit(//c/Users/Jean Dupont/Projet é/**)',
    'Read(//c/Users/Jean Dupont/AppData/Roaming/mon-editeur/pieces/**)', // pièces : lecture seule
  ]);
  assert.equal(a.filter((v) => v === '--allowedTools').length, regles.length);
  // Aucune commande pré-autorisée, ni règle sans chemin (qui vaudrait partout).
  for (const r of regles) assert.match(r, /^(Read|Edit)\(\/\/[^)]+\/\*\*\)$/);
  // Les seules mentions de commandes : les règles ask de git (demander, jamais autoriser).
  assert.ok(!a.some((v, k) => a[k - 1] !== '--settings' && /Bash|PowerShell|WebFetch|WebSearch/.test(v)));
  for (const interdit of ['--bare', 'bypassPermissions', '--dangerously-skip-permissions', '--setting-sources']) {
    assert.ok(!a.includes(interdit));
  }
});

test('cheminDeRegle : POSIX, lecteur en minuscule, chemin douteux → pas de règle', () => {
  assert.equal(cheminDeRegle('D:\\x\\y\\'), '//d/x/y/**');
  assert.equal(cheminDeRegle('C:/a b/c'), '//c/a b/c/**');
  // Résolu d'abord : relatif → absolu depuis le dossier courant, `..` retirés.
  assert.equal(cheminDeRegle('relatif'), cheminDeRegle(join(process.cwd(), 'relatif')));
  assert.match(cheminDeRegle('relatif') ?? '', /^\/\/[a-z]\/.*\/relatif\/\*\*$/);
  assert.equal(cheminDeRegle('C:\\a\\..\\b'), '//c/b/**');
  // Chemins réseau (UNC) : pas de règle.
  assert.equal(cheminDeRegle('\\\\serveur\\partage\\projet'), null);
  assert.equal(cheminDeRegle('//serveur/partage/projet'), null);
  assert.equal(cheminDeRegle('\\\\?\\C:\\projet'), null);
  assert.equal(cheminDeRegle('C:\\a,b'), null);
  assert.equal(cheminDeRegle('C:\\dossier (2)'), null);
  assert.equal(cheminDeRegle('C:\\x*'), null);
});

test("envoi d'un message : init puis fin, sessionId, occupe", async () => {
  const p = creer();
  p.demarrer();
  const fini = jusquaFin(p);
  assert.equal(p.occupe, false);
  p.envoyer(texte('salut'));
  assert.equal(p.occupe, true);
  const evs = await fini;
  assert.equal(evs[0].type, 'init');
  assert.equal(evs.at(-1).type, 'fin');
  assert.equal(evs.at(-1).ok, true);
  assert.equal(p.sessionId, '11111111-2222-3333-4444-555555555555');
  assert.equal(p.occupe, false);
});

test('ligne-coupee : une ligne en deux morceaux donne un seul événement', async () => {
  process.env.FAUX_COUPER = '1';
  const p = creer();
  p.demarrer();
  const fini = jusquaFin(p);
  p.envoyer(texte('coupé'));
  const evs = await fini;
  const messages = evs.filter((e) => e.type === 'message');
  assert.equal(messages.length, 1);
  assert.equal(messages[0].texte, 'coupé');
});

test('utf8-aller-retour : « éàç 你好 » intact', async () => {
  const p = creer();
  p.demarrer();
  const fini = jusquaFin(p);
  p.envoyer(texte('éàç 你好'));
  const evs = await fini;
  assert.equal(evs.find((e) => e.type === 'message').texte, 'éàç 你好');
});

test('processus-mort : sortie code 1 pendant un tour → fin ok:false puis mort', async () => {
  process.env.FAUX_SORTIE = '1';
  process.env.FAUX_STDERR = 'Not logged in';
  const p = creer();
  p.demarrer();
  /** @type {any[]} */
  const ordre = [];
  const fini = new Promise((resolve) => {
    p.on('evenement', (e) => { if (e.type === 'fin') ordre.push(e); });
    p.on('mort', (m) => { ordre.push({ type: 'mort', ...m }); resolve(undefined); });
  });
  p.envoyer(texte('x'));
  await fini;
  assert.equal(ordre[0].type, 'fin');
  assert.equal(ordre[0].ok, false);
  assert.match(ordre[0].erreur, /Not logged in/);
  assert.equal(ordre[1].type, 'mort');
  assert.equal(ordre[1].code, 1);
  assert.equal(p.occupe, false);
  assert.throws(() => p.envoyer(texte('encore')), /n'est pas démarré/);
});

test('arreter : processus terminé, arrete émis, pas de mort, idempotent', async () => {
  const p = creer();
  p.demarrer();
  let arrete = 0;
  let mort = 0;
  p.on('arrete', () => arrete++);
  p.on('mort', () => mort++);
  await p.arreter();
  await p.arreter();
  assert.equal(arrete, 1);
  assert.equal(mort, 0);
});

test('arreter : taskkill en échec → le processus est tué quand même, arreter() se termine', async () => {
  const p = creer({ taskkill: 'commande-qui-n-existe-pas-mon-editeur' });
  p.demarrer();
  await new Promise((r) => setTimeout(r, 100)); // pid attribué
  let arrete = 0;
  p.on('arrete', () => arrete++);
  await p.arreter();
  assert.equal(arrete, 1);
  assert.ok(p.enfant && (p.enfant.exitCode !== null || p.enfant.signalCode !== null));
});

test('arreter pendant un tour : fin ok:false « Arrêté »', async () => {
  process.env.FAUX_SILENCE = '1';
  const p = creer();
  p.demarrer();
  /** @type {any[]} */
  const fins = [];
  p.on('evenement', (e) => { if (e.type === 'fin') fins.push(e); });
  p.envoyer(texte('x'));
  await p.arreter();
  assert.equal(fins.at(-1).ok, false);
  assert.equal(fins.at(-1).erreur, 'Arrêté');
});

test('exécutable introuvable : fin ok:false puis mort, sans exception', async () => {
  const p = new ProcessusClaude({ executable: 'C:/introuvable/claude.exe', projet: process.cwd(), mcpConfig: 'm.json' });
  vivants.push(p);
  /** @type {any[]} */
  const recu = [];
  const fini = new Promise((resolve) => {
    p.on('evenement', (e) => recu.push(e));
    p.on('mort', (m) => { recu.push({ type: 'mort', ...m }); resolve(undefined); });
  });
  p.demarrer();
  try { p.envoyer(texte('x')); } catch { /* peut déjà être mort */ }
  await fini;
  assert.match(recu.at(-1).stderr, /Claude Code introuvable/);
  assert.equal(recu.at(-1).code, null);
});

test('écrire dans projet/.claude et projet/.git passe toujours par la carte (règles ask via --settings)', () => {
  const a = construireArgs({ executable: 'x', projet: 'C:\\Users\\Jean Dupont\\Projet é', mcpConfig: 'c.json',
    dossiersAjoutes: ['C:\\pieces'] });
  const i = a.indexOf('--settings');
  assert.ok(i > 0);
  const reglages = JSON.parse(a[i + 1]);
  assert.deepEqual(reglages, { permissions: { ask: [
    'Edit(//c/Users/Jean Dupont/Projet é/.claude/**)', 'Edit(//c/Users/Jean Dupont/Projet é/.git/**)',
    'Bash(git:*)', 'PowerShell(git:*)',
  ] } });
  // Rien d'autre dans ces réglages : ni allow, ni hooks, ni contournement.
  assert.deepEqual(Object.keys(reglages), ['permissions']);
  assert.deepEqual(Object.keys(reglages.permissions), ['ask']);
  // CLAUDE.md reste une modification normale.
  assert.ok(!a[i + 1].includes('CLAUDE.md'));
  // Pas de --disallowedTools : on demande, on ne refuse pas.
  assert.ok(!a.includes('--disallowedTools'));
  assert.equal(a.filter((v) => v === '--settings').length, 1);
});

test('reglesADemander / reglagesGeneres : chemin douteux ou relatif → aucune règle (rien de pré-autorisé non plus)', () => {
  assert.deepEqual(reglesADemander('D:\\x\\'), ['Edit(//d/x/.claude/**)', 'Edit(//d/x/.git/**)']);
  assert.deepEqual(reglesADemander('C:\\dossier (2)'), []);
  assert.deepEqual(JSON.parse(reglagesGeneres('C:\\dossier (2)')), { permissions: { ask: ['Bash(git:*)', 'PowerShell(git:*)'] } });
  const a = construireArgs({ executable: 'x', projet: 'C:\\dossier (2)', mcpConfig: 'c.json' });
  assert.ok(!a.includes('--allowedTools'));
});
