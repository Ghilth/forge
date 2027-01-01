// @ts-check
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, copyFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lireHistorique, evenementsDeLigne } from '../serveur/transcription.js';
import { dossierHistorique } from '../serveur/historique.js';

const FIXTURE = fileURLToPath(new URL('./fixtures/transcription.jsonl', import.meta.url));
const SID = '99999999-0000-0000-0000-000000000001';
const PROJET = 'C:\\projet';

/** @type {string} */
let home;
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'me-transcription-'));
  process.env.MON_EDITEUR_CLAUDE_HOME = home;
  await mkdir(dossierHistorique(PROJET), { recursive: true });
});
afterEach(async () => {
  delete process.env.MON_EDITEUR_CLAUDE_HOME;
  await rm(home, { recursive: true, force: true });
});

test('transcription → événements dans l\'ordre, diff reconstruit depuis toolUseResult, lignes parasites ignorées', async () => {
  await copyFile(FIXTURE, join(dossierHistorique(PROJET), `${SID}.jsonl`));
  const evs = await lireHistorique(PROJET, SID);
  assert.deepEqual(evs.map((e) => e.type), ['utilisateur', 'message', 'outil', 'resultat-outil', 'utilisateur', 'message']);
  assert.ok(evs.every((e) => /** @type {any} */ (e).passe === true));
  assert.deepEqual(evs[0], { type: 'utilisateur', texte: 'Corrige le test du panier', passe: true });
  assert.equal(/** @type {any} */ (evs[1]).texte, 'Je regarde le fichier.');
  const outil = /** @type {any} */ (evs[2]);
  assert.equal(outil.id, 'toolu_A');
  assert.equal(outil.nom, 'Edit');
  const res = /** @type {any} */ (evs[3]);
  assert.equal(res.id, 'toolu_A');
  assert.equal(res.ok, true);
  assert.deepEqual(res.diff, {
    fichier: 'panier.py',
    lignes: [
      { genre: ' ', texte: 'def somme():' },
      { genre: '-', texte: '    total = 0' },
      { genre: '+', texte: '    total = 1' },
    ],
  });
  // Message envoyé par FORGE : chemins des pièces → noms, image comptée.
  assert.deepEqual(evs[4], { type: 'utilisateur', texte: 'Et cette capture ?', pieces: ['image', 'notes.txt'], passe: true });
  assert.equal(/** @type {any} */ (evs[5]).texte, "C'est corrigé.");
});

test('transcription absente → [] ; seulement les N derniers événements gardés', async () => {
  assert.deepEqual(await lireHistorique(PROJET, 'absente'), []);
  const lignes = [];
  for (let i = 0; i < 30; i++) {
    lignes.push(JSON.stringify({ type: 'user', message: { role: 'user', content: `message ${i}` }, origin: { kind: 'human' } }));
  }
  await writeFile(join(dossierHistorique(PROJET), 'longue.jsonl'), lignes.join('\n') + '\n', 'utf8');
  const evs = await lireHistorique(PROJET, 'longue', 10);
  assert.equal(evs.length, 10);
  assert.equal(/** @type {any} */ (evs[0]).texte, 'message 20');
  assert.equal(/** @type {any} */ (evs[9]).texte, 'message 29');
});

test('evenementsDeLigne : seul message « pièces jointes » sans texte, interruption et résultat d\'outil de sous-agent ignorés', () => {
  const seul = JSON.stringify({ type: 'user', message: { content: [{ type: 'text', text: '(voir les pièces jointes)' }, { type: 'image', source: {} }, { type: 'image', source: {} }] } });
  assert.deepEqual(evenementsDeLigne(seul), [{ type: 'utilisateur', texte: '', pieces: ['image 1', 'image 2'] }]);
  assert.deepEqual(evenementsDeLigne(JSON.stringify({ type: 'user', message: { content: [{ type: 'text', text: '[Request interrupted by user]' }] } })), []);
  const sousAgent = JSON.stringify({ type: 'user', parent_tool_use_id: 'toolu_P', message: { content: [{ type: 'tool_result', tool_use_id: 'x', content: 'ok' }] } });
  assert.deepEqual(evenementsDeLigne(sousAgent), []);
  assert.deepEqual(evenementsDeLigne('pas du json'), []);
});
