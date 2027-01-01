// @ts-check
// « Ouvrir un dossier… » et « Nouveau projet… » : sélecteur de Windows (remplacé par un faux), création du dossier,
// liste des projets récents.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile, readFile, stat, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { demarrerServeur } from '../serveur/index.js';
import { erreurNomProjet, creerProjet, emplacementParDefaut } from '../serveur/nouveau-projet.js';
import { DialogueDossier, lireSortie, argumentsPowershell, SCRIPT_DIALOGUE } from '../serveur/dialogue-dossier.js';

/** @type {Awaited<ReturnType<typeof demarrerServeur>>} */ let serveur;
/** @type {string} */ let tmp;
/** Faux sélecteur : chaque appel attend que le test le résolve. @type {{env: any, resoudre: (s: string) => void, rejeter: (e: any) => void, tue: boolean}[]} */
let appels = [];
/** @type {string[]} */ let gitInits = [];

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'me-ouvrir- éà '));
  process.env.MON_EDITEUR_DONNEES = join(tmp, 'donnees');
  process.env.MON_EDITEUR_CLAUDE_HOME = join(tmp, 'home');
  appels = [];
  gitInits = [];
  serveur = await demarrerServeur({
    port: 0, ouvrirNavigateur: false,
    dialogueDossier: {
      executer: (env) => {
        /** @type {any} */ const a = { env, tue: false };
        a.fini = new Promise((ok, ko) => { a.resoudre = ok; a.rejeter = ko; });
        appels.push(a);
        return { fini: a.fini, tuer: () => { a.tue = true; a.rejeter(Object.assign(new Error('tué'), { killed: true })); } };
      },
    },
    gitInit: async (d) => { gitInits.push(d); await mkdir(join(d, '.git')); },
  });
});
afterEach(async () => {
  await serveur.fermer();
  delete process.env.MON_EDITEUR_DONNEES;
  delete process.env.MON_EDITEUR_CLAUDE_HOME;
  await rm(tmp, { recursive: true, force: true });
});

/** @param {string} methode @param {string} chemin @param {any} [corps] @param {boolean} [avecJeton] */
async function api(methode, chemin, corps, avecJeton = true) {
  const r = await fetch(`http://127.0.0.1:${serveur.port}${chemin}`, {
    method: methode,
    headers: { ...(avecJeton ? { Authorization: `Bearer ${serveur.jeton}` } : {}), ...(corps ? { 'Content-Type': 'application/json' } : {}) },
    body: corps ? JSON.stringify(corps) : undefined,
  });
  return { statut: r.status, corps: await r.json() };
}
const attendreAppel = async (n = 1) => { for (let i = 0; i < 200 && appels.length < n; i++) await new Promise((r) => setTimeout(r, 5)); return appels[n - 1]; };

test('dialogue : jeton exigé, but vérifié', async () => {
  assert.equal((await api('POST', '/api/dialogue/dossier', { but: 'projet' }, false)).statut, 401);
  assert.equal((await api('POST', '/api/dialogue/dossier', { but: 'autre' })).statut, 400);
  assert.equal(appels.length, 0);
});

test('dialogue : dossier choisi → ajouté à la liste, prochain départ = son parent', async () => {
  const d = join(tmp, 'Mon Projet');
  await mkdir(d);
  const p = api('POST', '/api/dialogue/dossier', { but: 'projet' });
  const a = await attendreAppel();
  assert.match(a.env.FORGE_DOSSIER_TITRE, /Choisir le dossier du projet — FORGE/);
  a.resoudre(`\uFEFFOK:${d}\r\n`);
  const r = await p;
  assert.equal(r.statut, 200);
  assert.equal(r.corps.chemin, d);
  assert.ok(r.corps.projets.includes(d));
  const p2 = api('POST', '/api/dialogue/dossier', { but: 'emplacement' });
  const a2 = await attendreAppel(2);
  assert.equal(a2.env.FORGE_DOSSIER_DEPART, tmp, 'départ : là où était le dernier choix');
  a2.resoudre('ANNULE');
  assert.deepEqual((await p2).corps, { chemin: null });
});

test('dialogue : annulé → null, rien d’ajouté ; une seule fenêtre à la fois (409)', async () => {
  const avant = (await api('GET', '/api/projets')).corps.projets;
  const p = api('POST', '/api/dialogue/dossier', { but: 'projet' });
  const a = await attendreAppel();
  const deuxieme = await api('POST', '/api/dialogue/dossier', { but: 'projet' });
  assert.equal(deuxieme.statut, 409);
  assert.equal(appels.length, 1, 'aucune seconde fenêtre');
  a.resoudre('ANNULE');
  const r = await p;
  assert.deepEqual(r.corps, { chemin: null });
  assert.deepEqual((await api('GET', '/api/projets')).corps.projets, avant);
  // La fenêtre fermée, on peut en rouvrir une.
  const p3 = api('POST', '/api/dialogue/dossier', { but: 'projet' });
  (await attendreAppel(2)).resoudre('ANNULE');
  assert.equal((await p3).statut, 200);
});

test('dialogue : délai dépassé (processus tué) = annulé ; échec du processus = 500 sans chemin', async () => {
  const p = api('POST', '/api/dialogue/dossier', { but: 'projet' });
  (await attendreAppel()).rejeter(Object.assign(new Error('timeout'), { killed: true }));
  assert.deepEqual((await p).corps, { chemin: null });
  const p2 = api('POST', '/api/dialogue/dossier', { but: 'projet' });
  (await attendreAppel(2)).rejeter(new Error('C:\\secret\\powershell introuvable'));
  const r = await p2;
  assert.equal(r.statut, 500);
  assert.doesNotMatch(r.corps.erreur, /secret/);
});

test('dialogue : FORGE qui s’arrête ferme la fenêtre ouverte', async () => {
  const p = api('POST', '/api/dialogue/dossier', { but: 'projet' }).catch(() => null);
  const a = await attendreAppel();
  await serveur.fermer();
  assert.equal(a.tue, true);
  await p;
});

test('DialogueDossier : délai et départ par défaut, script constant sans donnée de l’utilisateur', async () => {
  /** @type {any} */ let vu = null;
  const d = new DialogueDossier({ delai: 1234, executer: (env, delai) => { vu = { env, delai }; return { fini: Promise.resolve('ANNULE'), tuer: () => {} }; } });
  assert.equal(await d.choisir({ depart: 'relatif\\x' }), null);
  assert.equal(vu.delai, 1234);
  assert.match(vu.env.FORGE_DOSSIER_DEPART, /Documents$/, 'départ relatif refusé : Documents');
  const args = argumentsPowershell();
  assert.deepEqual(args.slice(0, 3), ['-NoProfile', '-STA', '-NonInteractive']);
  assert.equal(Buffer.from(args[args.length - 1], 'base64').toString('utf16le'), SCRIPT_DIALOGUE);
  assert.match(SCRIPT_DIALOGUE, /\$env:FORGE_DOSSIER_DEPART/);
  assert.match(SCRIPT_DIALOGUE, /OutputEncoding = \[Text\.Encoding\]::UTF8/);
  assert.match(SCRIPT_DIALOGUE, /TopMost = \$true/);
  assert.equal(lireSortie('OK:C:\\Été\\x'), 'C:\\Été\\x');
  assert.equal(lireSortie('ANNULE\r\n'), null);
  assert.throws(() => lireSortie(''));
});

test('noms de projet : sûrs pour Windows', () => {
  for (const ok of ['MonProjet', 'mon-site 2', 'Été.v2', 'a']) assert.equal(erreurNomProjet(ok), null, ok);
  for (const ko of ['', '  ', ' x', 'x ', 'a/b', 'a\\b', 'a:b', 'a*b', 'a?b', 'a"b', 'a<b', 'a|b', 'x.', '.', '..', 'CON', 'nul', 'com1', 'LPT9.txt', 'x'.repeat(81), 'a\nb', 42]) {
    assert.ok(erreurNomProjet(ko), JSON.stringify(ko));
  }
});

test('emplacement par défaut : parent du dernier projet', () => {
  assert.equal(emplacementParDefaut(['C:\\a\\b', 'D:\\w\\p']), 'D:\\w');
  assert.match(emplacementParDefaut([]), /[\\/]Documents$/);
});

test('nouveau projet : crée, ajoute, README et git (sans shell)', async () => {
  const r = await api('POST', '/api/projets/nouveau', { nom: 'Mon Site', emplacement: tmp, git: true, readme: true });
  assert.equal(r.statut, 200, JSON.stringify(r.corps));
  const d = join(tmp, 'Mon Site');
  assert.equal(r.corps.chemin, d);
  assert.ok(r.corps.projets.includes(d));
  assert.equal(await readFile(join(d, 'README.md'), 'utf8'), '# Mon Site\n');
  assert.deepEqual(gitInits, [d]);
  assert.ok((await stat(join(d, '.git'))).isDirectory());
  // Sans options : dossier vide.
  const r2 = await api('POST', '/api/projets/nouveau', { nom: 'Vide', emplacement: tmp });
  assert.equal(r2.statut, 200);
  assert.deepEqual(await readdir(join(tmp, 'Vide')), []);
  assert.equal(gitInits.length, 1);
});

test('nouveau projet : refus (jeton, nom, emplacement, confinement, dossier non vide)', async () => {
  assert.equal((await api('POST', '/api/projets/nouveau', { nom: 'x', emplacement: tmp }, false)).statut, 401);
  assert.equal((await api('POST', '/api/projets/nouveau', { nom: 'a/b', emplacement: tmp })).statut, 400);
  assert.equal((await api('POST', '/api/projets/nouveau', { nom: '..', emplacement: tmp })).statut, 400);
  assert.equal((await api('POST', '/api/projets/nouveau', { nom: 'x', emplacement: 'relatif' })).statut, 400);
  assert.equal((await api('POST', '/api/projets/nouveau', { nom: 'x', emplacement: join(tmp, 'absent') })).statut, 400);
  assert.equal((await api('POST', '/api/projets/nouveau', { nom: 'x', emplacement: `${tmp}\\..\\${'autre'}` })).statut, 400);
  const plein = join(tmp, 'Plein');
  await mkdir(plein);
  await writeFile(join(plein, 'a.txt'), 'x');
  const r = await api('POST', '/api/projets/nouveau', { nom: 'Plein', emplacement: tmp });
  assert.equal(r.statut, 409);
  assert.match(r.corps.erreur, /pas vide/);
  await writeFile(join(tmp, 'fichier'), 'x');
  assert.equal((await api('POST', '/api/projets/nouveau', { nom: 'fichier', emplacement: tmp })).statut, 409);
  // Dossier existant mais vide : accepté.
  await mkdir(join(tmp, 'VideExistant'));
  assert.equal((await api('POST', '/api/projets/nouveau', { nom: 'VideExistant', emplacement: tmp })).statut, 200);
});

test('creerProjet : git en échec → dossier gardé, avertissement', async () => {
  const r = await creerProjet({ nom: 'G', emplacement: tmp, git: true }, { gitInit: async () => { throw new Error('git absent'); } });
  assert.equal(r.git, false);
  assert.match(r.avertissement ?? '', /git/);
});

test('creerProjet : vrai git init, sans shell', async (t) => {
  const r = await creerProjet({ nom: 'VraiGit', emplacement: tmp, git: true });
  if (!r.git) { t.skip('git absent'); return; }
  assert.ok((await stat(join(tmp, 'VraiGit', '.git'))).isDirectory());
});

test('projets récents : détails, date d’ouverture, retirer sans toucher aux fichiers', async () => {
  const a = join(tmp, 'A');
  const b = join(tmp, 'B');
  await mkdir(a); await mkdir(b);
  await writeFile(join(b, 'garde.txt'), 'x');
  await api('POST', '/api/projets', { chemin: a });
  await api('POST', '/api/projets', { chemin: b });
  assert.equal((await api('POST', '/api/projets/ouvert', { chemin: b })).corps.ok, true);
  assert.equal((await api('POST', '/api/projets/ouvert', { chemin: join(tmp, 'inconnu') })).corps.ok, false);
  const l = (await api('GET', '/api/projets')).corps;
  const db = l.details.find((/** @type {any} */ x) => x.chemin === b);
  assert.equal(db.nom, 'B');
  assert.ok(Date.parse(db.ouvert) > 0);
  assert.equal(l.details.find((/** @type {any} */ x) => x.chemin === a).ouvert, null);
  assert.equal(l.emplacement, tmp);
  const r = await api('DELETE', `/api/projets?chemin=${encodeURIComponent(b.toUpperCase())}`);
  assert.equal(r.statut, 200);
  assert.ok(!r.corps.projets.includes(b));
  assert.equal(await readFile(join(b, 'garde.txt'), 'utf8'), 'x', 'fichiers intacts');
  assert.equal((await api('DELETE', `/api/projets?chemin=${encodeURIComponent(b)}`)).statut, 404);
  assert.equal((await api('DELETE', `/api/projets?chemin=x`, undefined, false)).statut, 401);
});

test('projets récents : le dernier projet ne se retire pas', async () => {
  assert.deepEqual((await api('GET', '/api/projets')).corps.projets, [], 'premier lancement : liste vide');
  const d = join(tmp, 'Unique');
  await mkdir(d);
  await api('POST', '/api/projets', { chemin: d });
  const seul = (await api('GET', '/api/projets')).corps.projets;
  assert.equal(seul.length, 1);
  for (const p of seul.slice(1)) await api('DELETE', `/api/projets?chemin=${encodeURIComponent(p)}`);
  const r = await api('DELETE', `/api/projets?chemin=${encodeURIComponent(seul[0])}`);
  assert.equal(r.statut, 409);
});

test('dialogue « musique » : le dossier choisi devient le dossier de musique (fichiers listés)', async () => {
  const d = join(tmp, 'Ma Musique');
  await mkdir(d);
  await writeFile(join(d, 'chanson.mp3'), 'x');
  const p = api('POST', '/api/dialogue/dossier', { but: 'musique' });
  const a = await attendreAppel();
  assert.match(a.env.FORGE_DOSSIER_TITRE, /musique/);
  a.resoudre(`OK:${d}`);
  const r = await p;
  assert.equal(r.statut, 200);
  assert.equal(r.corps.fichiers.length, 1);
  assert.equal((await api('GET', '/api/musique')).corps.fichiers.length, 1);
  assert.ok(!(await api('GET', '/api/projets')).corps.projets.includes(d), 'pas ajouté aux projets');
});
