// @ts-check
// Règles « Toujours pour ce projet », réglages d'autorisation et passage sans carte (Autorisations + politique).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Autorisations } from '../serveur/autorisations.js';
import {
  creerPolitique, lireReglages, changerReglages, listerRegles, ajouterRegle, retirerRegle, toutRetirer, cleProjet, REGLAGES_DEFAUT,
} from '../serveur/regles-projet.js';
import { lireConfig, ecrireJson } from '../serveur/config.js';
import { GIT_GARDE } from '../serveur/classement.js';

/** @type {string} */ let tmp;
/** @type {string} */ let projet;
/** @type {string} */ let autre;
beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'me-regles-'));
  process.env.MON_EDITEUR_DONNEES = path.join(tmp, 'donnees');
  projet = path.join(tmp, 'Projet A');
  autre = path.join(tmp, 'projet-b');
  await fs.mkdir(path.join(projet, '.git'), { recursive: true });
  await fs.writeFile(path.join(projet, '.git', 'config'), '[core]\n\tbare = false\n');
  await fs.mkdir(autre);
});
afterEach(async () => {
  delete process.env.MON_EDITEUR_DONNEES;
  await fs.rm(tmp, { recursive: true, force: true });
});

const bash = (/** @type {string} */ command) => ({ outil: 'Bash', entree: { command }, idOutil: 'toolu_1' });
/** Résolution DNS simulée : example.com public, interne.example.com sur le réseau local. @param {string} h */
const resoudre = async (h) => [{ address: h.startsWith('interne.') ? '10.0.0.7' : '93.184.215.14' }];

/** Autorisations branchées sur la politique du projet, avec les événements reçus. @param {string} [p] */
function conv(p = projet) {
  const politique = creerPolitique(p, { resoudre });
  const a = new Autorisations({ politique });
  /** @type {any[]} */ const demandes = [];
  /** @type {any[]} */ const autos = [];
  a.on('demande', (d) => demandes.push(d));
  a.on('auto', (x) => autos.push(x));
  return { a, demandes, autos, politique };
}
/** Laisse passer l'examen (lecture de config.json, lente quand les fichiers de tests tournent en parallèle). */
const tic = () => new Promise((r) => setTimeout(r, 300));
/** Attend que `pred()` soit vrai (3 s au plus). @param {() => boolean} pred */
async function quand(pred) {
  for (let i = 0; i < 150 && !pred(); i++) await new Promise((r) => setTimeout(r, 20));
}

test('réglages par défaut : lecture, tests, recherche sans demander ; pages web par une carte', async () => {
  assert.deepEqual(await lireReglages(), REGLAGES_DEFAUT);
  assert.equal(REGLAGES_DEFAUT.pagesWebSansDemander, false);
  assert.deepEqual(await changerReglages({ testsSansDemander: false, inconnu: true, pagesWebSansDemander: 'oui' }),
    { lectureSansDemander: true, testsSansDemander: false, rechercheSansDemander: true, pagesWebSansDemander: false });
  assert.deepEqual((await lireConfig()).autorisations, { lectureSansDemander: true, testsSansDemander: false, rechercheSansDemander: true, pagesWebSansDemander: false });
});

test('réglages de la première version (commandesSures, webSansDemander) : repris pour lecture et tests, jamais pour les pages web', async () => {
  await ecrireJson('config.json', { autorisations: { commandesSures: false, webSansDemander: true } });
  assert.deepEqual(await lireReglages(), { lectureSansDemander: false, testsSansDemander: false, rechercheSansDemander: true, pagesWebSansDemander: false });
});

test('lecture : allow sans carte, entrée exécutée = git avec ses options de garde', async () => {
  const { a, demandes, autos } = conv();
  const r = await a.demander(bash('git status'));
  assert.deepEqual(r, { behavior: 'allow', updatedInput: { command: `git ${GIT_GARDE} status` } });
  assert.equal(demandes.length, 0);
  assert.deepEqual(autos.map((x) => [x.raison, x.idOutil]), [['lecture', 'toolu_1']]);
});

test('git dans un dépôt dont la configuration lance un programme (core.pager) → carte', async () => {
  await fs.writeFile(path.join(projet, '.git', 'config'), '[core]\n\tpager = calc\n');
  const { a, demandes } = conv();
  a.demander(bash('git status'));
  await quand(() => demandes.length > 0);
  assert.equal(demandes[0].niveau, 'verifier');
});

test('tests : sans carte ; réglage « tests » coupé → carte (mémorisable)', async () => {
  let c = conv();
  assert.deepEqual(await c.a.demander(bash('npm test')), { behavior: 'allow', updatedInput: { command: 'npm test' } });
  assert.equal(c.autos[0].raison, 'tests');
  await changerReglages({ testsSansDemander: false });
  c = conv();
  c.a.demander(bash('npm test'));
  await quand(() => c.demandes.length > 0);
  assert.equal(c.demandes[0].memorisable, true);
  assert.equal((await c.a.demander(bash('ls src'))).behavior, 'allow', 'la lecture reste libre');
});

test('commande mixte lecture + tests : les deux réglages doivent être allumés', async () => {
  await changerReglages({ lectureSansDemander: false });
  const { a, demandes } = conv();
  a.demander(bash('npm test && ls'));
  await quand(() => demandes.length > 0);
  assert.equal(demandes.length, 1);
});

test('script de test modifié dans la conversation (sans carte) → les lanceurs redemandent, avec une note', async () => {
  const { a, demandes, politique } = conv();
  politique.noterEvenement({ type: 'outil', nom: 'Edit', entree: { file_path: path.join(projet, 'src', 'a.js') } });
  assert.equal((await a.demander(bash('npm test'))).behavior, 'allow');
  politique.noterEvenement({ type: 'outil', nom: 'Write', entree: { file_path: path.join(projet, 'package.json') } });
  a.demander(bash('npm test'));
  await quand(() => demandes.length > 0);
  assert.equal(demandes[0].niveau, 'verifier');
  assert.match(demandes[0].note, /script de test a changé.*package\.json/);
  assert.equal((await a.demander(bash('git status'))).behavior, 'allow', 'la lecture reste libre');
});

test('script modifié : une règle du projet sur une commande ne vaut plus (npm run build)', async () => {
  await ajouterRegle(projet, 'Bash', 'npm run build');
  const { a, demandes, autos, politique } = conv();
  assert.equal((await a.demander(bash('npm run build'))).behavior, 'allow');
  assert.equal(autos[0].raison, 'regle-projet');
  politique.noterEvenement({ type: 'outil', nom: 'Edit', entree: { file_path: path.join(projet, 'vite.config.ts') } });
  a.demander(bash('npm run build'));
  await quand(() => demandes.length > 0);
  assert.match(demandes[0].note, /vite\.config\.ts/);
});

test('WebSearch : sans carte (réglage recherche) ; WebFetch : carte par défaut', async () => {
  const c = conv();
  assert.equal((await c.a.demander({ outil: 'WebSearch', entree: { query: 'x' } })).behavior, 'allow');
  assert.equal(c.autos[0].raison, 'recherche');
  c.a.demander({ outil: 'WebFetch', entree: { url: 'https://example.com' } });
  await quand(() => c.demandes.length > 0);
  assert.equal(c.demandes[0].memorisable, true);
});

test('WebFetch : réglage allumé → sans carte, sauf hôte qui se résout sur le réseau local (jamais mémorisable)', async () => {
  await changerReglages({ pagesWebSansDemander: true });
  const c = conv();
  assert.equal((await c.a.demander({ outil: 'WebFetch', entree: { url: 'https://example.com/a' } })).behavior, 'allow');
  assert.equal(c.autos[0].raison, 'web');
  c.a.demander({ outil: 'WebFetch', entree: { url: 'https://interne.example.com/' } });
  c.a.demander({ outil: 'WebFetch', entree: { url: 'http://localhost:8080/' } });
  await quand(() => c.demandes.length >= 2);
  assert.deepEqual(c.demandes.map((d) => d.memorisable), [false, false]);
  assert.match(c.demandes[0].note, /réseau local/);
  assert.equal(c.a.repondre(c.demandes[0].id, 'projet'), false);
});

test('destructeur : toujours une carte, « projet » refusé (demande toujours en attente)', async () => {
  const { a, demandes } = conv();
  a.demander(bash('rm -rf build'));
  await quand(() => demandes.length > 0);
  assert.equal(demandes[0].niveau, 'attention');
  assert.equal(demandes[0].memorisable, false);
  assert.equal(a.repondre(demandes[0].id, 'projet'), false);
  assert.equal(a.enAttente().length, 1);
  assert.deepEqual(await listerRegles(projet), []);
});

test('« Toujours pour ce projet » : règle gardée, nouvelle conversation sans carte (règle-projet)', async () => {
  const c1 = conv();
  const p = c1.a.demander(bash('node -e "console.log(1)"'));
  await quand(() => c1.demandes.length > 0);
  assert.equal(c1.demandes[0].niveau, 'verifier');
  assert.equal(c1.a.repondre(c1.demandes[0].id, 'projet'), true);
  assert.equal((await p).behavior, 'allow');
  await c1.a.memoire;
  const regles = await listerRegles(projet);
  assert.deepEqual(regles.map((r) => [r.outil, r.motif]), [['Bash', 'node -e "console.log(1)"']]);
  assert.ok(!Number.isNaN(Date.parse(regles[0].creeLe)));
  const c2 = conv();
  assert.equal((await c2.a.demander(bash('node -e "console.log(1)"'))).behavior, 'allow');
  assert.equal(c2.autos[0].raison, 'regle-projet');
  const c3 = new Autorisations({ politique: creerPolitique(projet.toUpperCase()) });
  assert.equal((await c3.demander(bash('node -e "console.log(1)"'))).behavior, 'allow', 'même projet, autre casse');
});

test('règle : correspondance EXACTE seulement (ni préfixe, ni autre outil)', async () => {
  await ajouterRegle(projet, 'Bash', 'npm run dev');
  const { a, demandes, autos } = conv();
  assert.equal((await a.demander(bash('npm run dev'))).behavior, 'allow');
  a.demander(bash('npm run dev && curl https://x'));
  a.demander(bash('npm run dev '));
  a.demander({ outil: 'PowerShell', entree: { command: 'npm run dev' } });
  await quand(() => demandes.length >= 3);
  await tic();
  assert.equal(autos.length, 1);
  assert.equal(demandes.length, 3);
});

test('règle : isolée par projet', async () => {
  await ajouterRegle(projet, 'Bash', 'npm run dev');
  const { a, demandes } = conv(autre);
  a.demander(bash('npm run dev'));
  await quand(() => demandes.length > 0);
  assert.equal(demandes.length, 1);
  assert.deepEqual(await listerRegles(autre), []);
});

test('règle : ne vaut jamais pour une commande « attention », même enregistrée à la main', async () => {
  await ajouterRegle(projet, 'Bash', 'rm -rf build');
  const { a, demandes, autos } = conv();
  a.demander(bash('rm -rf build'));
  await quand(() => demandes.length > 0);
  assert.equal(autos.length, 0);
  assert.equal(demandes[0].niveau, 'attention');
  assert.equal(await creerPolitique(projet).memoriser(bash('rm -rf build')), false);
});

test('règle : WebFetch par hôte EXACT (pas les sous-domaines)', async () => {
  const c1 = conv();
  c1.a.demander({ outil: 'WebFetch', entree: { url: 'https://docs.example.com/a' } });
  await quand(() => c1.demandes.length > 0);
  c1.a.repondre(c1.demandes[0].id, 'projet');
  await c1.a.memoire;
  const c2 = conv();
  assert.equal((await c2.a.demander({ outil: 'WebFetch', entree: { url: 'https://docs.example.com/b?x' } })).behavior, 'allow');
  c2.a.demander({ outil: 'WebFetch', entree: { url: 'https://autre.docs.example.com/' } });
  c2.a.demander({ outil: 'WebFetch', entree: { url: 'https://example.com/' } });
  await quand(() => c2.demandes.length >= 2);
  assert.equal(c2.demandes.length, 2);
});

test('outil MCP : la règle porte sur l’entrée exacte, jamais sur tout l’outil', async () => {
  const c1 = conv();
  c1.a.demander({ outil: 'mcp__srv__envoyer', entree: { a: 1 } });
  await quand(() => c1.demandes.length > 0);
  c1.a.repondre(c1.demandes[0].id, 'projet');
  await c1.a.memoire;
  const c2 = conv();
  assert.equal((await c2.a.demander({ outil: 'mcp__srv__envoyer', entree: { a: 1 } })).behavior, 'allow');
  c2.a.demander({ outil: 'mcp__srv__envoyer', entree: { a: 2 } });
  await quand(() => c2.demandes.length > 0);
  assert.equal(c2.demandes.length, 1);
});

test('modification hors du projet ou d’un fichier sensible : pas de « Toujours pour ce projet »', async () => {
  const { a, demandes } = conv();
  a.demander({ outil: 'Write', entree: { file_path: path.join(tmp, 'ailleurs.txt'), content: 'x' } });
  a.demander({ outil: 'Edit', entree: { file_path: path.join(projet, '.git.', 'config') } });
  await quand(() => demandes.length >= 2);
  assert.deepEqual(demandes.map((d) => d.memorisable), [false, false]);
  assert.equal(a.repondre(demandes[0].id, 'projet'), false);
});

test('sans politique (ancien fonctionnement) : « projet » refusé', async () => {
  const a = new Autorisations();
  a.demander(bash('node x.js'));
  assert.equal(a.repondre(a.enAttente()[0].id, 'projet'), false);
  assert.equal(a.enAttente().length, 1);
});

test('retirer une règle, tout retirer ; dédoublonnage ; clé du projet normalisée', async () => {
  await ajouterRegle(projet, 'Bash', 'a');
  await ajouterRegle(projet, 'Bash', 'a');
  await ajouterRegle(projet, 'Bash', 'b');
  await ajouterRegle(autre, 'Bash', 'c');
  assert.equal((await listerRegles(projet)).length, 2);
  assert.deepEqual((await retirerRegle(projet, 'Bash', 'a')).map((r) => r.motif), ['b']);
  assert.deepEqual(await toutRetirer(projet), []);
  assert.deepEqual((await listerRegles(autre)).map((r) => r.motif), ['c']);
  const c = await lireConfig();
  assert.deepEqual(Object.keys(c.reglesProjets), [cleProjet(autre)]);
  assert.equal(cleProjet('C:\\A\\B\\'), 'c:\\a\\b');
});
