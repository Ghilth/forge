// @ts-check
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { dossierDonnees, lireProjets, ajouterProjet, marquerSessionApp, sessionsApp } from '../serveur/config.js';

/** @type {string} */ let tmp;
beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'me-config-'));
  process.env.MON_EDITEUR_DONNEES = path.join(tmp, 'donnees');
  process.env.MON_EDITEUR_CLAUDE_HOME = path.join(tmp, 'home');
});
afterEach(async () => {
  delete process.env.MON_EDITEUR_DONNEES;
  delete process.env.MON_EDITEUR_CLAUDE_HOME;
  await fs.rm(tmp, { recursive: true, force: true });
});

test('dossierDonnees suit la variable', () => {
  assert.equal(dossierDonnees(), path.join(tmp, 'donnees'));
});

test('premier lancement : aucun projet (la page propose « Ouvrir un dossier… »)', async () => {
  assert.deepEqual(await lireProjets(), []);
});

test('premier projet ajouté : seul dans la liste', async () => {
  const d = path.join(tmp, 'premier');
  await fs.mkdir(d);
  assert.deepEqual(await ajouterProjet(d), [path.resolve(d)]);
  assert.deepEqual(await lireProjets(), [path.resolve(d)]);
});

test('ajouterProjet ajoute et dédoublonne sans casse', async () => {
  const d = path.join(tmp, 'MonProjet');
  await fs.mkdir(d);
  await ajouterProjet(d);
  const r = await ajouterProjet(d.toUpperCase());
  assert.equal(r.filter((p) => p.toLowerCase() === d.toLowerCase()).length, 1);
  assert.ok((await lireProjets()).includes(path.resolve(d)));
});

test('ajouterProjet refuse inexistant et fichier', async () => {
  await assert.rejects(ajouterProjet(path.join(tmp, 'absent')), { message: 'Dossier introuvable' });
  const f = path.join(tmp, 'f.txt');
  await fs.writeFile(f, 'x');
  await assert.rejects(ajouterProjet(f), { message: 'Dossier introuvable' });
});

test('sessions de l\'app', async () => {
  assert.equal((await sessionsApp()).size, 0);
  await marquerSessionApp('abc');
  await marquerSessionApp('abc');
  await marquerSessionApp('def');
  assert.deepEqual([...(await sessionsApp())].sort(), ['abc', 'def']);
});

test('marquerSessionApp concurrents : aucune perte', async () => {
  const ids = Array.from({ length: 20 }, (_, i) => `s${i}`);
  await Promise.all(ids.map((i) => marquerSessionApp(i)));
  assert.deepEqual([...(await sessionsApp())].sort(), [...ids].sort());
});

test('ajouterProjet concurrents : aucune perte', async () => {
  const dirs = [];
  for (let i = 0; i < 20; i++) {
    const d = path.join(tmp, `p${i}`);
    await fs.mkdir(d);
    dirs.push(d);
  }
  await Promise.all(dirs.map((d) => ajouterProjet(d)));
  const l = (await lireProjets()).map((p) => p.toLowerCase());
  for (const d of dirs) assert.ok(l.includes(path.resolve(d).toLowerCase()));
});

test('écriture : un renommage refusé un instant (EPERM, lecteur concurrent) est retenté ; lectures parallèles sans perte', async () => {
  const { modifierConfig, lireConfig } = await import('../serveur/config.js');
  await modifierConfig((c) => ({ ...c, n: 0 }));
  // Beaucoup de lectures pendant des écritures : aucune modification ne doit se perdre.
  const lectures = [];
  for (let i = 0; i < 40; i++) {
    lectures.push(lireConfig());
    await modifierConfig((c) => ({ ...c, n: (c.n ?? 0) + 1 }));
  }
  await Promise.all(lectures);
  assert.equal((await lireConfig()).n, 40);
});
