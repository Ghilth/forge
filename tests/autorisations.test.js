// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Autorisations, ecrireConfigMcp, supprimerConfigMcp } from '../serveur/autorisations.js';

const bash = (command) => ({ outil: 'Bash', entree: { command }, idOutil: 't1' });

test('une-fois : allow avec updatedInput, la demande suivante attend encore', async () => {
  const a = new Autorisations();
  const vues = [];
  a.on('demande', (d) => vues.push(d));
  const p = a.demander(bash('ls'));
  assert.equal(a.enAttente().length, 1);
  assert.equal(a.enAttente()[0].resume, 'Commande : ls');
  assert.equal(a.repondre(vues[0].id, 'une-fois'), true);
  assert.deepEqual(await p, { behavior: 'allow', updatedInput: { command: 'ls' } });
  a.demander(bash('ls'));
  assert.equal(a.enAttente().length, 1);
  assert.equal(vues.length, 2);
});

test('toujours : Bash par commande exacte', async () => {
  const a = new Autorisations();
  let n = 0;
  a.on('demande', () => n++);
  const p = a.demander(bash('ls'));
  a.repondre(a.enAttente()[0].id, 'toujours');
  await p;
  const r = await a.demander(bash('ls'));
  assert.equal(r.behavior, 'allow');
  assert.equal(n, 1);
  a.demander(bash('rm x'));
  assert.equal(n, 2);
  assert.equal(a.enAttente().length, 1);
});

test('toujours : clé = nom de l\'outil hors Bash', async () => {
  const a = new Autorisations();
  const p = a.demander({ outil: 'WebFetch', entree: { url: 'http://a' } });
  a.repondre(a.enAttente()[0].id, 'toujours');
  await p;
  const r = await a.demander({ outil: 'WebFetch', entree: { url: 'http://b' } });
  assert.equal(r.behavior, 'allow');
});

test('autorisation-repondue-une-fois', async () => {
  const a = new Autorisations();
  const fermes = [];
  a.on('close', (id) => fermes.push(id));
  const p = a.demander(bash('ls'));
  const id = a.enAttente()[0].id;
  assert.equal(a.repondre(id, 'non'), true);
  assert.equal(a.repondre(id, 'une-fois'), false);
  assert.equal(a.repondre('inconnu', 'une-fois'), false);
  assert.deepEqual(await p, { behavior: 'deny', message: "Refusé par l'utilisateur" });
  assert.deepEqual(fermes, [id]);
});

test('toutRefuser', async () => {
  const a = new Autorisations();
  const p1 = a.demander(bash('a'));
  const p2 = a.demander(bash('b'));
  const fermes = [];
  a.on('close', (id) => fermes.push(id));
  a.toutRefuser();
  assert.deepEqual(await p1, { behavior: 'deny', message: 'Conversation fermée' });
  assert.equal((await p2).behavior, 'deny');
  assert.equal(a.enAttente().length, 0);
  assert.equal(fermes.length, 2);
});

test('résumé tronqué à 80 caractères', () => {
  const a = new Autorisations();
  a.demander(bash('x'.repeat(200)));
  assert.equal(a.enAttente()[0].resume, 'Commande : ' + 'x'.repeat(80) + ' …');
});

test('résumé des autres outils', () => {
  const a = new Autorisations();
  a.demander({ outil: 'Write', entree: { file_path: 'C:\\a\\b\\fiche.txt' } });
  a.demander({ outil: 'WebFetch', entree: { url: 'http://x.fr' } });
  a.demander({ outil: 'Autre', entree: {} });
  assert.deepEqual(a.enAttente().map((d) => d.resume), ['Write fiche.txt', 'WebFetch http://x.fr', 'Autre']);
});

test('ecrireConfigMcp', async () => {
  const dossier = await mkdtemp(join(tmpdir(), 'me-cfg-'));
  try {
    const env = { url: 'http://127.0.0.1:1', jeton: 'j', conversation: 'c' };
    const chemin = await ecrireConfigMcp(dossier, env);
    const cfg = JSON.parse(await readFile(chemin, 'utf8'));
    const s = cfg.mcpServers.mon_editeur;
    assert.equal(s.command, process.execPath);
    assert.match(s.args[0], /mcp-autoriser\.js$/);
    assert.deepEqual(s.env, { MON_EDITEUR_URL: env.url, MON_EDITEUR_JETON: env.jeton, MON_EDITEUR_CONVERSATION: env.conversation });
  } finally { await rm(dossier, { recursive: true, force: true }); }
});

test('ecrireConfigMcp : écrit puis supprimerConfigMcp efface (idempotent)', async () => {
  const dossier = await mkdtemp(join(tmpdir(), 'me-cfg-'));
  try {
    const chemin = await ecrireConfigMcp(dossier, { url: 'u', jeton: 'j', conversation: 'abc-1_X' });
    await access(chemin);
    await supprimerConfigMcp(chemin);
    await assert.rejects(access(chemin));
    await supprimerConfigMcp(chemin);
  } finally { await rm(dossier, { recursive: true, force: true }); }
});

test('ecrireConfigMcp : identifiant de conversation invalide refusé', async () => {
  const dossier = await mkdtemp(join(tmpdir(), 'me-cfg-'));
  try {
    for (const conversation of ['../x', 'a b', 'é', '']) {
      await assert.rejects(ecrireConfigMcp(dossier, { url: 'u', jeton: 'j', conversation }));
    }
  } finally { await rm(dossier, { recursive: true, force: true }); }
});

test('Bash avec commande non textuelle : jamais mémorisé', async () => {
  const a = new Autorisations();
  const p = a.demander({ outil: 'Bash', entree: { command: 42 } });
  a.repondre(a.enAttente()[0].id, 'toujours');
  assert.equal((await p).behavior, 'allow');
  a.demander({ outil: 'Bash', entree: {} });
  a.demander({ outil: 'Bash', entree: { command: 42 } });
  assert.equal(a.enAttente().length, 2);
});

test('annuler : demande retirée, close « annulee », aucune règle ; signal abandonné → annulée', async () => {
  const a = new Autorisations();
  /** @type {any[]} */
  const closes = [];
  a.on('close', (id, raison) => closes.push({ id, raison }));
  const ac = new AbortController();
  const p = a.demander(bash('ls'), ac.signal);
  const id = a.enAttente()[0].id;
  ac.abort();
  await p;
  assert.equal(a.enAttente().length, 0);
  assert.deepEqual(closes, [{ id, raison: 'annulee' }]);
  assert.equal(a.annuler(id), false);
  assert.equal(a.repondre(id, 'toujours'), false);
  a.demander(bash('ls'));
  assert.equal(a.enAttente().length, 1); // rien n'a été autorisé
});
