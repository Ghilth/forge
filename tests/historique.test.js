// @ts-check
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { encoderChemin, dossierHistorique, listerSessions, texteDansCoupe } from '../serveur/historique.js';
import { marquerSessionApp } from '../serveur/config.js';

/** @type {string} */ let tmp;
beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'me-hist-'));
  process.env.MON_EDITEUR_DONNEES = path.join(tmp, 'donnees');
  process.env.MON_EDITEUR_CLAUDE_HOME = path.join(tmp, 'home');
});
afterEach(async () => {
  delete process.env.MON_EDITEUR_DONNEES;
  delete process.env.MON_EDITEUR_CLAUDE_HOME;
  await fs.rm(tmp, { recursive: true, force: true });
});

test('encoderChemin simple', () => {
  assert.equal(
    encoderChemin('C:\\Users\\Utilisateur\\Documents\\Workspace\\mon-projet'),
    'C--Users-Utilisateur-Documents-Workspace-mon-projet');
});

test('encode-chemin-accents', () => {
  assert.equal(encoderChemin('C:\\Mes Documents\\été'), 'C--Mes-Documents--t-');
  assert.equal(encoderChemin('C:\\v1.2_x'), 'C--v1-2-x');
});

test('dossierHistorique', () => {
  assert.equal(dossierHistorique('C:\\a b'),
    path.join(tmp, 'home', '.claude', 'projects', 'C--a-b'));
});

const ligne = (/** @type {any} */ o) => JSON.stringify(o) + '\n';

test('listerSessions', async () => {
  const projet = 'C:\\Mes Projets\\été';
  const dir = dossierHistorique(projet);
  await fs.mkdir(path.join(dir, 'memory'), { recursive: true });
  const a = path.join(dir, 'aaa.jsonl');
  const b = path.join(dir, 'bbb.jsonl');
  const c = path.join(dir, 'ccc.jsonl');
  const d = path.join(dir, 'ddd.jsonl');
  await fs.writeFile(a,
    ligne({ type: 'summary', summary: 'x' }) +
    ligne({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: '1', content: 'r' }] } }) +
    ligne({ type: 'user', message: { role: 'user', content: 'Bonjour éàç ' + 'x'.repeat(100) } }));
  await fs.writeFile(b,
    'avertissement pas json\n' +
    ligne({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Deuxième' }] } }));
  await fs.writeFile(c, ligne({ type: 'assistant', message: { content: 'rien' } }));
  await fs.writeFile(d, '{pas du json');
  await fs.utimes(a, new Date('2026-01-01'), new Date('2026-01-01'));
  await fs.utimes(b, new Date('2026-02-01'), new Date('2026-02-01'));
  await fs.utimes(c, new Date('2026-03-01'), new Date('2026-03-01'));
  await fs.utimes(d, new Date('2026-04-01'), new Date('2026-04-01'));
  await marquerSessionApp('bbb');

  const r = await listerSessions(projet);
  assert.deepEqual(r.map((s) => s.id), ['ccc', 'bbb', 'aaa']);
  const s = Object.fromEntries(r.map((x) => [x.id, x]));
  assert.equal(s.aaa.titre, ('Bonjour éàç ' + 'x'.repeat(100)).slice(0, 60));
  assert.equal(s.bbb.titre, 'Deuxième');
  assert.equal(s.ccc.titre, 'Sans titre');
  assert.equal(s.bbb.depuisApp, true);
  assert.equal(s.aaa.depuisApp, false);
  assert.equal(s.bbb.date, new Date('2026-02-01').toISOString());
});

test('listerSessions sans dossier', async () => {
  assert.deepEqual(await listerSessions('C:\\inexistant'), []);
});

test('gros fichier : titre trouvé, lecture bornée', async () => {
  const projet = 'C:\gros';
  const dir = dossierHistorique(projet);
  await fs.mkdir(dir, { recursive: true });
  const autre = ligne({ type: 'assistant', message: { content: 'y'.repeat(1000) } });
  await fs.writeFile(path.join(dir, 'gros.jsonl'),
    ligne({ type: 'user', message: { role: 'user', content: 'Premier message' } }) + autre.repeat(1500));
  // 64 Ko valides puis fin illisible : pas ignoré
  const debut = ligne({ type: 'user', message: { role: 'user', content: 'Début sain' } }) + autre.repeat(70);
  await fs.writeFile(path.join(dir, 'queue.jsonl'), debut + '{garbage\n'.repeat(5000));
  const r = Object.fromEntries((await listerSessions(projet)).map((s) => [s.id, s]));
  assert.equal(r.gros.titre, 'Premier message');
  assert.equal(r.queue.titre, 'Début sain');
});

test('premier message avec capture d\'écran (ligne > 64 Ko) : titre lu dans le début coupé', async () => {
  const projet = 'C:/captures';
  const dir = dossierHistorique(projet);
  await fs.mkdir(dir, { recursive: true });
  const image = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'A'.repeat(200 * 1024) } };
  await fs.writeFile(path.join(dir, 'capture.jsonl'),
    ligne({ type: 'permission-mode', permissionMode: 'default' })
    + ligne({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Pourquoi « ça » plante ?\n"vite"' }, image] } })
    + ligne({ type: 'assistant', message: { content: [{ type: 'text', text: 'réponse' }] } }));
  // Fichier qui ne commence QUE par la ligne coupée.
  await fs.writeFile(path.join(dir, 'seule.jsonl'),
    ligne({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Seule ligne' }, image] } }));
  const r = Object.fromEntries((await listerSessions(projet)).map((s) => [s.id, s]));
  assert.equal(r.capture.titre, 'Pourquoi « ça » plante ?\n"vite"');
  assert.equal(r.seule.titre, 'Seule ligne');
});

test('texteDansCoupe : chaîne coupée (même en plein échappement), ligne non user, aucun bloc texte', () => {
  // Début brut de la ligne JSON tel qu'écrit sur disque (échappements compris), coupé en plein texte.
  const debut = String.raw`{"type":"user","message":{"content":[{"type":"text","text":"Bonjour été \"x\"\nsuite`;
  assert.equal(texteDansCoupe(debut), 'Bonjour été "x"\nsuite');
  // Coupé au milieu d'un échappement unicode : la fin illisible est retirée.
  assert.equal(texteDansCoupe(String.raw`{"type":"user","message":{"content":[{"type":"text","text":"Bonjour \u00`), 'Bonjour');
  assert.equal(texteDansCoupe('{"type":"assistant","message":{"content":[{"type":"text","text":"non"'), null);
  assert.equal(texteDansCoupe('{"type":"user","message":{"content":[{"type":"image","source":{"data":"AAAA'), null);
});
