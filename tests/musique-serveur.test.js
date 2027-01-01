// @ts-check
// « Mon dossier de musique » : liste, lecture en flux avec plages, refus de tout chemin hors du dossier choisi.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, mkdir, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { demarrerServeur } from '../serveur/index.js';
import { lirePlage, cheminDe, indexMusique } from '../serveur/musique.js';

/** @type {Awaited<ReturnType<typeof demarrerServeur>>} */
let serveur;
let donnees = '', musique = '', dehors = '';
const OCTETS = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256));

before(async () => {
  donnees = await mkdtemp(join(tmpdir(), 'me-musique-donnees-'));
  musique = await mkdtemp(join(tmpdir(), 'me-musique é '));
  dehors = await mkdtemp(join(tmpdir(), 'me-musique-dehors-'));
  process.env.MON_EDITEUR_DONNEES = donnees;
  await writeFile(join(musique, 'b-morceau.mp3'), OCTETS);
  await writeFile(join(musique, 'notes.txt'), 'pas de la musique');
  await writeFile(join(musique, '.cache.mp3'), 'caché');
  await mkdir(join(musique, 'Album'));
  await writeFile(join(musique, 'Album', 'a-titre.ogg'), 'OggS....');
  await mkdir(join(musique, 'Album', 'Trop profond'));
  await writeFile(join(musique, 'Album', 'Trop profond', 'c.mp3'), 'x');
  await writeFile(join(dehors, 'secret.mp3'), 'SECRET');
  serveur = await demarrerServeur({ port: 0, ouvrirNavigateur: false });
});

after(async () => {
  await serveur.fermer();
  for (const d of [donnees, musique, dehors]) await rm(d, { recursive: true, force: true });
});

/** @param {string} methode @param {string} chemin @param {any} [corps] @param {Record<string,string>} [entetes] */
async function req(methode, chemin, corps, entetes = {}) {
  const r = await fetch(`http://127.0.0.1:${serveur.port}${chemin}`, {
    method: methode,
    headers: { Authorization: `Bearer ${serveur.jeton}`, ...(corps ? { 'Content-Type': 'application/json' } : {}), ...entetes },
    body: corps ? JSON.stringify(corps) : undefined,
  });
  return r;
}
const fichier = (id, entetes = {}) => fetch(`http://127.0.0.1:${serveur.port}/api/musique/fichier?id=${encodeURIComponent(id)}&jeton=${serveur.jeton}`, { headers: entetes });

test('lirePlage : plages simples, suffixe, ouvertes, invalides', () => {
  assert.equal(lirePlage(undefined, 100), null);
  assert.deepEqual(lirePlage('bytes=0-9', 100), { debut: 0, fin: 9 });
  assert.deepEqual(lirePlage('bytes=90-', 100), { debut: 90, fin: 99 });
  assert.deepEqual(lirePlage('bytes=-10', 100), { debut: 90, fin: 99 });
  assert.deepEqual(lirePlage('bytes=-500', 100), { debut: 0, fin: 99 });
  assert.deepEqual(lirePlage('bytes=50-5000', 100), { debut: 50, fin: 99 });
  for (const x of ['bytes=100-', 'bytes=9-3', 'bytes=-', 'octets=0-1', 'bytes=0-1,5-6', 'bytes=-0']) assert.equal(lirePlage(x, 100), 'invalide', x);
});

test('dossier : refusé s’il n’existe pas, liste les fichiers audio sur un niveau', async () => {
  let r = await req('GET', '/api/musique');
  assert.deepEqual(await r.json(), { dossier: '', fichiers: [] });
  r = await req('POST', '/api/musique/dossier', { chemin: join(musique, 'nope') });
  assert.equal(r.status, 400);
  r = await req('POST', '/api/musique/dossier', { chemin: join(musique, 'notes.txt') });
  assert.equal(r.status, 400);
  r = await req('POST', '/api/musique/dossier', { chemin: musique });
  assert.equal(r.status, 200);
  const l = await r.json();
  assert.equal(l.dossier, musique);
  assert.deepEqual(l.fichiers.map((f) => f.nom).sort(), ['a-titre', 'b-morceau']);
  for (const f of l.fichiers) { assert.match(f.id, /^[0-9a-f]{16}$/); assert.ok(!('chemin' in f), 'jamais de chemin complet'); }
  assert.equal(l.fichiers.find((f) => f.nom === 'b-morceau').taille, 1000);
  const r2 = await req('GET', '/api/musique');
  assert.deepEqual((await r2.json()).fichiers, l.fichiers, 'les identifiants restent les mêmes');
});

test('fichier : flux entier, plages (206), plage impossible (416), bon type', async () => {
  const { fichiers } = await (await req('GET', '/api/musique')).json();
  const mp3 = fichiers.find((f) => f.nom === 'b-morceau');
  const ogg = fichiers.find((f) => f.nom === 'a-titre');
  let r = await fichier(mp3.id);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'audio/mpeg');
  assert.equal(r.headers.get('accept-ranges'), 'bytes');
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), OCTETS);
  r = await fichier(mp3.id, { Range: 'bytes=10-19' });
  assert.equal(r.status, 206);
  assert.equal(r.headers.get('content-range'), 'bytes 10-19/1000');
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), OCTETS.subarray(10, 20));
  r = await fichier(mp3.id, { Range: 'bytes=-5' });
  assert.equal(r.status, 206);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), OCTETS.subarray(995));
  r = await fichier(mp3.id, { Range: 'bytes=5000-' });
  assert.equal(r.status, 416);
  assert.equal(r.headers.get('content-range'), 'bytes */1000');
  r = await fichier(ogg.id);
  assert.equal(r.headers.get('content-type'), 'audio/ogg');
});

test('fichier : aucun chemin accepté, identifiant inconnu, sans jeton, fichier disparu', async () => {
  for (const id of ['../secret.mp3', join(dehors, 'secret.mp3'), '..%2F..%2Fsecret', '0000000000000000', 'ABCDEF0123456789', '']) {
    const r = await fichier(id);
    assert.equal(r.status, 404, id);
  }
  const { fichiers } = await (await req('GET', '/api/musique')).json();
  const r = await fetch(`http://127.0.0.1:${serveur.port}/api/musique/fichier?id=${fichiers[0].id}`);
  assert.equal(r.status, 401, 'jeton obligatoire');
  await rm(join(musique, 'Album', 'a-titre.ogg'));
  const disparu = fichiers.find((f) => f.nom === 'a-titre');
  assert.equal((await fichier(disparu.id)).status, 404);
  await writeFile(join(musique, 'Album', 'a-titre.ogg'), 'OggS....');
});

test('cheminDe : une entrée d’index qui sort du dossier (fabriquée) est refusée', async () => {
  const { fichiers } = await (await req('GET', '/api/musique')).json();
  const { dossier } = indexMusique.lire();
  const ids = new Map(indexMusique.lire().ids);
  ids.set('aaaaaaaaaaaaaaaa', join(dehors, 'secret.mp3'));
  ids.set('bbbbbbbbbbbbbbbb', join(musique, 'notes.txt'));
  ids.set('cccccccccccccccc', join(musique, 'Album', '..', '..', join(dehors, 'secret.mp3').slice(join(dehors, '..').length + 1)));
  indexMusique.poser(dossier, ids);
  assert.equal(await cheminDe('aaaaaaaaaaaaaaaa'), null, 'hors du dossier');
  assert.equal(await cheminDe('bbbbbbbbbbbbbbbb'), null, 'pas une extension audio');
  assert.equal(await cheminDe('cccccccccccccccc'), null, 'remontée par « .. »');
  assert.ok(await cheminDe(fichiers[0].id), 'un vrai fichier de la liste passe');
  assert.equal((await fichier('aaaaaaaaaaaaaaaa')).status, 404);
});

test('fichier remplacé par une jonction après la liste (TOCTOU) : refusé', async () => {
  const piege = join(musique, 'piege.mp3');
  await writeFile(piege, 'vrai fichier');
  const { fichiers } = await (await req('GET', '/api/musique')).json();
  const f = fichiers.find((x) => x.nom === 'piege');
  assert.ok(f);
  assert.equal((await fichier(f.id)).status, 200);
  await rm(piege);
  await symlink(dehors, piege, 'junction'); // jonction de répertoire : permise sans droits d'administrateur
  try {
    assert.equal((await fichier(f.id)).status, 404, 'la jonction mène hors du dossier');
    assert.equal(await cheminDe(f.id), null);
  } finally {
    await rm(piege, { recursive: false, force: true }).catch(() => {});
  }
  // jonction vers un dossier DANS le dossier choisi : ce n'est pas un fichier, refusé aussi
  await symlink(join(musique, 'Album'), piege, 'junction');
  try { assert.equal(await cheminDe(f.id), null, 'un dossier n’est jamais servi'); } finally { await rm(piege, { force: true }).catch(() => {}); }
});

test('listes simultanées : index cohérent, mêmes identifiants', async () => {
  const listes = await Promise.all(Array.from({ length: 12 }, () => req('GET', '/api/musique').then((r) => r.json())));
  for (const l of listes) assert.deepEqual(l.fichiers, listes[0].fichiers);
  const resultats = await Promise.all(listes[0].fichiers.map((x) => fichier(x.id).then((r) => r.status)));
  for (const st of resultats) assert.equal(st, 200);
});

test('fichier : cookie seul refusé (401), HEAD sans corps, plages multiples refusées (416)', async () => {
  const { fichiers } = await (await req('GET', '/api/musique')).json();
  const id = fichiers.find((x) => x.nom === 'b-morceau').id;
  const cookie = await fetch(`http://127.0.0.1:${serveur.port}/api/musique/fichier?id=${id}`, { headers: { Cookie: `mon_editeur_jeton=${serveur.jeton}` } });
  assert.equal(cookie.status, 401, 'les routes /api exigent le jeton, jamais le cookie');
  const tete = await fetch(`http://127.0.0.1:${serveur.port}/api/musique/fichier?id=${id}&jeton=${serveur.jeton}`, { method: 'HEAD' });
  assert.equal(tete.status, 200);
  assert.equal(tete.headers.get('content-length'), '1000');
  assert.equal(tete.headers.get('content-type'), 'audio/mpeg');
  assert.equal((await tete.arrayBuffer()).byteLength, 0);
  assert.equal((await fichier(id, { Range: 'bytes=0-1,5-6' })).status, 416);
});

test('dossier refusé : message fixe, sans chemin interne', async () => {
  const r = await req('POST', '/api/musique/dossier', { chemin: join(donnees, 'nulle-part') });
  assert.equal(r.status, 400);
  const corps = await r.json();
  assert.equal(corps.erreur, 'Dossier introuvable ou illisible');
  await req('POST', '/api/musique/dossier', { chemin: musique }); // on remet le dossier pour la suite
});

test('pistes de la radio : servies en flux avec plages, type audio', async () => {
  const r = await fetch(`http://127.0.0.1:${serveur.port}/musique/pistes/ragtime/joplin-maple-leaf-rag-1906-us-marine-band.ogg?jeton=${serveur.jeton}`, { headers: { Range: 'bytes=0-3' } });
  assert.equal(r.status, 206);
  assert.equal(r.headers.get('content-type'), 'audio/ogg');
  assert.equal(Buffer.from(await r.arrayBuffer()).toString('latin1'), 'OggS');
  const p = await fetch(`http://127.0.0.1:${serveur.port}/musique/pistes/pistes.json?jeton=${serveur.jeton}`);
  assert.equal(p.status, 200);
  assert.ok((await p.json()).pistes.length > 0);
});
