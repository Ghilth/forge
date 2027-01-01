// @ts-check
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { construireContenu } from '../serveur/pieces-jointes.js';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** @type {string} */ let tmp;
beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'me-pieces-'));
  process.env.MON_EDITEUR_DONNEES = tmp;
});
afterEach(async () => {
  delete process.env.MON_EDITEUR_DONNEES;
  await fs.rm(tmp, { recursive: true, force: true });
});

const b64 = (/** @type {string} */ s) => Buffer.from(s, 'utf8').toString('base64');

test('image PNG en mode base64 : texte puis bloc image', async () => {
  const r = await construireContenu('Regarde', [{ nom: 'a.png', type: 'image/png', donnees: PNG }], 'base64');
  assert.equal(r.length, 2);
  assert.deepEqual(r[0], { type: 'text', text: 'Regarde' });
  assert.deepEqual(r[1], { type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG } });
});

test('image en mode chemin : fichier écrit dans pieces, chemin cité', async () => {
  const r = await construireContenu('Regarde', [{ nom: 'a.png', type: 'image/png', donnees: PNG }], 'chemin');
  assert.equal(r.length, 1);
  const m = /Fichiers joints :\n(.+)$/.exec(r[0].text);
  assert.ok(m, r[0].text);
  const chemin = m[1];
  assert.ok(chemin.startsWith(path.join(tmp, 'pieces')));
  assert.match(path.basename(chemin), /^[0-9a-f-]{36}-a\.png$/);
  assert.deepEqual(await fs.readFile(chemin), Buffer.from(PNG, 'base64'));
});

test('fichier rap<port>.pdf : nom nettoyé rapport.pdf, chemin cité', async () => {
  const r = await construireContenu('Lis', [{ nom: 'rap<port>.pdf', type: 'application/pdf', donnees: b64('%PDF') }], 'base64');
  assert.equal(r.length, 1);
  const chemin = /Fichiers joints :\n(.+)$/.exec(r[0].text)?.[1] ?? '';
  assert.match(path.basename(chemin), /^[0-9a-f-]{36}-rapport\.pdf$/);
  assert.equal(await fs.readFile(chemin, 'utf8'), '%PDF');
});

test('nom : séparateurs, contrôles retirés, 100 caractères max', async () => {
  const nom = `..\a/b:c"d|e?f*g\u0001${'x'.repeat(200)}.txt`;
  const r = await construireContenu('t', [{ nom, type: 'text/plain', donnees: b64('x') }], 'base64');
  const base = path.basename(/Fichiers joints :\n(.+)$/.exec(r[0].text)?.[1] ?? '');
  const propre = base.slice(37);
  assert.ok(propre.length <= 100);
  assert.doesNotMatch(propre, /[<>:"/\|?*\u0001]/);
});

test('texte vide avec pièces : texte de remplacement', async () => {
  const r = await construireContenu('', [{ nom: 'a.png', type: 'image/png', donnees: PNG }], 'base64');
  assert.equal(r[0].text, '(voir les pièces jointes)');
});

test('plusieurs fichiers : un chemin par ligne', async () => {
  const r = await construireContenu('t', [
    { nom: 'a.txt', type: 'text/plain', donnees: b64('1') },
    { nom: 'b.txt', type: 'text/plain', donnees: b64('2') },
  ], 'base64');
  assert.equal(r[0].text.split('\n').filter((l) => l.endsWith('.txt')).length, 2);
});

test('rejet : image de 6 Mo', async () => {
  const gros = Buffer.alloc(6 * 1024 * 1024, 1).toString('base64');
  await assert.rejects(construireContenu('t', [{ nom: 'g.png', type: 'image/png', donnees: gros }], 'base64'), /5 Mo/);
});

test('rejet : fichier de 6 Mo', async () => {
  const gros = Buffer.alloc(6 * 1024 * 1024, 1).toString('base64');
  await assert.rejects(construireContenu('t', [{ nom: 'g.zip', type: 'application/zip', donnees: gros }], 'base64'), /5 Mo/);
});

test('rejet : 11 pièces', async () => {
  const pieces = Array.from({ length: 11 }, (_, i) => ({ nom: `${i}.png`, type: 'image/png', donnees: PNG }));
  await assert.rejects(construireContenu('t', pieces, 'base64'), /10 pièces/);
});

test('10 pièces acceptées', async () => {
  const pieces = Array.from({ length: 10 }, (_, i) => ({ nom: `${i}.png`, type: 'image/png', donnees: PNG }));
  assert.equal((await construireContenu('t', pieces, 'base64')).length, 11);
});

test('rejet : base64 invalide', async () => {
  await assert.rejects(construireContenu('t', [{ nom: 'a.png', type: 'image/png', donnees: 'pas du base64 !!' }], 'base64'), /illisible|invalide/);
});

test('rejet : pièce mal formée', async () => {
  await assert.rejects(construireContenu('t', [/** @type {any} */ ({ nom: 'a.png' })], 'base64'), /pièce/i);
});

test('image de type hors liste (svg) : traitée comme fichier', async () => {
  const r = await construireContenu('t', [{ nom: 'a.svg', type: 'image/svg+xml', donnees: b64('<svg/>') }], 'base64');
  assert.equal(r.length, 1);
  assert.match(r[0].text, /Fichiers joints/);
});

test('sans pièces : texte seul inchangé', async () => {
  assert.deepEqual(await construireContenu('salut', [], 'base64'), [{ type: 'text', text: 'salut' }]);
});

test('nom avec vraies barres obliques inverses retirées', async () => {
  const bs = String.fromCharCode(92); // une vraie barre oblique inverse
  const r = await construireContenu('t', [{ nom: `..${bs}..${bs}x`, type: 'text/plain', donnees: b64('x') }], 'base64');
  const base = path.basename(/Fichiers joints :\n(.+)$/.exec(r[0].text)?.[1] ?? '');
  assert.match(base, /^[0-9a-f-]{36}-x$/);
});

test('nom tronqué à 100 sans point ni espace final', async () => {
  const nom = `${'a'.repeat(98)}. .txt`;
  const r = await construireContenu('t', [{ nom, type: 'text/plain', donnees: b64('x') }], 'base64');
  const propre = path.basename(/Fichiers joints :\n(.+)$/.exec(r[0].text)?.[1] ?? '').slice(37);
  assert.ok(propre.length <= 100);
  assert.doesNotMatch(propre.replace(/\.txt$/, ''), /[. ]$/);
});
