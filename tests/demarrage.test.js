// @ts-check
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile, readFile, readdir, utimes, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import { demarrerServeur } from '../serveur/index.js';
import {
  cheminInstance, instanceEnCours, ecrireInstance, supprimerInstance, nettoyerMcp, purgerPieces,
} from '../serveur/demarrage.js';

/** @type {string} */
let donnees;

beforeEach(async () => {
  donnees = await mkdtemp(join(tmpdir(), 'me-demarrage-'));
  process.env.MON_EDITEUR_DONNEES = donnees;
});

afterEach(async () => {
  await rm(donnees, { recursive: true, force: true });
});

const existe = (/** @type {string} */ p) => access(p).then(() => true, () => false);

test('instance en cours : fichier écrit au démarrage, sonde → adresse de l\'instance, fichier supprimé à la fermeture', async () => {
  assert.equal(await instanceEnCours(), null); // pas de fichier
  const s = await demarrerServeur({ port: 0, ouvrirNavigateur: false, instance: true });
  try {
    const i = JSON.parse(await readFile(cheminInstance(), 'utf8'));
    assert.deepEqual(i, { port: s.port, jeton: s.jeton, pid: process.pid });
    assert.equal(await instanceEnCours(), s.url);
  } finally {
    await s.fermer();
  }
  assert.equal(await existe(cheminInstance()), false);
  assert.equal(await instanceEnCours(), null);
});

test('sans option instance : aucun fichier (tests, usage interne)', async () => {
  const s = await demarrerServeur({ port: 0, ouvrirNavigateur: false });
  await s.fermer();
  assert.equal(await existe(cheminInstance()), false);
});

test('fichier périmé : port fermé, mauvais jeton, serveur muet ou fichier illisible → null', async () => {
  // Port libéré : l'ancienne instance est morte.
  const s = await demarrerServeur({ port: 0, ouvrirNavigateur: false });
  const { port, jeton } = s;
  await s.fermer();
  await ecrireInstance({ port, jeton, pid: 999999 });
  assert.equal(await instanceEnCours(), null);

  // Une instance vivante, mais pas ce jeton.
  const s2 = await demarrerServeur({ port: 0, ouvrirNavigateur: false });
  try {
    await ecrireInstance({ port: s2.port, jeton: 'a'.repeat(64), pid: 1 });
    assert.equal(await instanceEnCours(), null);
  } finally {
    await s2.fermer();
  }

  // Un programme qui accepte la connexion mais ne répond jamais : abandon au bout du délai.
  const muet = http.createServer(() => {});
  await new Promise((r) => muet.listen(0, '127.0.0.1', () => r(undefined)));
  try {
    await ecrireInstance({ port: /** @type {any} */ (muet.address()).port, jeton: 'b'.repeat(64), pid: 1 });
    const debut = Date.now();
    assert.equal(await instanceEnCours(200), null);
    assert.ok(Date.now() - debut < 1500);
  } finally {
    muet.closeAllConnections();
    await new Promise((r) => muet.close(() => r(undefined)));
  }

  await writeFile(cheminInstance(), '{pas du json', 'utf8');
  assert.equal(await instanceEnCours(), null);
});

test('supprimerInstance : seulement si le fichier désigne encore ce processus', async () => {
  await ecrireInstance({ port: 1234, jeton: 'c'.repeat(64), pid: 42 });
  await supprimerInstance(41);
  assert.equal(await existe(cheminInstance()), true);
  await supprimerInstance(42);
  assert.equal(await existe(cheminInstance()), false);
  await supprimerInstance(42); // absent : sans erreur
});

test('nettoyerMcp : supprime les mcp/*.json restants, garde le reste ; dossier absent toléré', async () => {
  await nettoyerMcp();
  const mcp = join(donnees, 'mcp');
  await mkdir(mcp, { recursive: true });
  await writeFile(join(mcp, 'mcp-a.json'), '{}');
  await writeFile(join(mcp, 'mcp-b.json'), '{}');
  await writeFile(join(mcp, 'autre.txt'), 'x');
  await nettoyerMcp();
  assert.deepEqual(await readdir(mcp), ['autre.txt']);
});

test('purgerPieces : supprime les pièces de plus de 7 jours seulement', async () => {
  await purgerPieces();
  const pieces = join(donnees, 'pieces');
  await mkdir(pieces, { recursive: true });
  await writeFile(join(pieces, 'vieux.txt'), 'x');
  await writeFile(join(pieces, 'recent.txt'), 'y');
  const huitJours = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
  await utimes(join(pieces, 'vieux.txt'), huitJours, huitJours);
  await purgerPieces();
  assert.deepEqual(await readdir(pieces), ['recent.txt']);
});
