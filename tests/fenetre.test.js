// @ts-check
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, rm, readFile, writeFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  candidatsNavigateur, trouverNavigateur, argumentsApplication, ouvrirFenetre, dossierProfil,
} from '../serveur/fenetre.js';
import { ArretAuto } from '../serveur/arret-auto.js';
import { emballerIco, dimensionsPng, TAILLES } from '../scripts/generer-icone.mjs';
import { tournerJournal } from '../serveur/journal.js';
import { demarrerServeur, fichierPublic } from '../serveur/index.js';

const ENV = {
  'ProgramFiles(x86)': 'C:\\PF86', ProgramFiles: 'C:\\PF', LOCALAPPDATA: 'C:\\U\\Local',
};
const EDGE86 = 'C:\\PF86\\Microsoft\\Edge\\Application\\msedge.exe';
const CHROME = 'C:\\PF\\Google\\Chrome\\Application\\chrome.exe';

test('navigateur : Edge du registre d’abord, puis dossiers habituels, puis Chrome ; sans doublon', () => {
  const registre = (/** @type {string} */ exe) => (exe === 'msedge.exe' ? 'D:\\Edge\\msedge.exe' : exe === 'chrome.exe' ? CHROME : undefined);
  const liste = candidatsNavigateur(ENV, registre);
  assert.deepEqual(liste.map((n) => n.chemin), [
    'D:\\Edge\\msedge.exe', EDGE86, 'C:\\PF\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\U\\Local\\Microsoft\\Edge\\Application\\msedge.exe',
    CHROME, 'C:\\PF86\\Google\\Chrome\\Application\\chrome.exe', 'C:\\U\\Local\\Google\\Chrome\\Application\\chrome.exe',
  ]);
  assert.deepEqual(liste.map((n) => n.nom), ['edge', 'edge', 'edge', 'edge', 'chrome', 'chrome', 'chrome']);
});

test('navigateur : premier présent sur le disque, Chrome si Edge manque, null sinon', () => {
  assert.deepEqual(trouverNavigateur({ env: ENV, existe: (c) => c === EDGE86 || c === CHROME }), { nom: 'edge', chemin: EDGE86 });
  assert.deepEqual(trouverNavigateur({ env: ENV, existe: (c) => c === CHROME }), { nom: 'chrome', chemin: CHROME });
  assert.equal(trouverNavigateur({ env: ENV, existe: () => false }), null);
  /** @type {string[]} */
  const vus = [];
  trouverNavigateur({ env: ENV, existe: (c) => { vus.push(c); return c.endsWith('chrome.exe'); } });
  assert.equal(vus.slice(0, 3).every((c) => c.endsWith('msedge.exe')), true, 'Edge est cherché avant Chrome');
});

test('mode application : --app, profil dédié, taille de fenêtre', () => {
  const args = argumentsApplication('http://127.0.0.1:4317/?jeton=abc', 'C:\\D\\navigateur');
  assert.equal(args[0], '--app=http://127.0.0.1:4317/?jeton=abc');
  assert.ok(args.includes('--user-data-dir=C:\\D\\navigateur'));
  assert.ok(args.includes('--window-size=1400,900'));
});

/** Faux `spawn` : enregistre les appels ; `echec` = exécutables qui ne démarrent pas. @param {string[]} [echec] */
function fauxLancer(echec = []) {
  /** @type {{exe: string, args: string[], options: any, unref: boolean}[]} */
  const appels = [];
  const lancer = (/** @type {string} */ exe, /** @type {string[]} */ args, /** @type {any} */ options) => {
    const appel = { exe, args, options, unref: false };
    appels.push(appel);
    const e = Object.assign(new EventEmitter(), { unref: () => { appel.unref = true; } });
    setImmediate(() => (echec.includes(exe) ? e.emit('error', new Error('ENOENT')) : e.emit('spawn')));
    return e;
  };
  return { appels, lancer: /** @type {any} */ (lancer) };
}

test('ouvrirFenetre : Edge détaché sans shell ; navigateur par défaut (rundll32, pas explorer) en secours', async () => {
  const url = 'http://127.0.0.1:1/?jeton=abcdefghijklmnop';
  const a = fauxLancer();
  assert.equal(await ouvrirFenetre(url, { navigateur: { nom: 'edge', chemin: EDGE86 }, lancer: a.lancer }), 'edge');
  assert.equal(a.appels.length, 1);
  assert.equal(a.appels[0].exe, EDGE86);
  assert.equal(a.appels[0].options.detached, true);
  assert.equal(a.appels[0].options.shell, false);
  assert.equal(a.appels[0].unref, true);
  assert.ok(a.appels[0].args.includes(`--user-data-dir=${dossierProfil()}`));

  const b = fauxLancer([EDGE86]);
  assert.equal(await ouvrirFenetre(url, { navigateur: { nom: 'edge', chemin: EDGE86 }, lancer: b.lancer }), 'defaut');
  assert.deepEqual(b.appels.map((x) => x.exe), [EDGE86, 'rundll32.exe']);
  assert.deepEqual(b.appels[1].args, ['url.dll,FileProtocolHandler', url], 'l’adresse (avec ?jeton=) passe telle quelle');

  const c = fauxLancer();
  assert.equal(await ouvrirFenetre(url, { navigateur: null, lancer: c.lancer }), 'defaut');
  assert.deepEqual(c.appels.map((x) => x.exe), ['rundll32.exe']);
});

/** Horloge factice pour ArretAuto. */
function fausseHorloge() {
  let maintenant = 0;
  /** @type {{a: number, fn: () => void, id: number}[]} */
  let minuteries = [];
  let id = 0;
  return {
    horloge: {
      setTimeout: /** @type {any} */ ((/** @type {() => void} */ fn, /** @type {number} */ ms) => { const m = { a: maintenant + ms, fn, id: ++id }; minuteries.push(m); return m; }),
      clearTimeout: /** @type {any} */ ((/** @type {any} */ m) => { minuteries = minuteries.filter((x) => x !== m); }),
      maintenant: () => maintenant,
    },
    /** @param {number} ms */
    avancer(ms) {
      const fin = maintenant + ms;
      for (;;) {
        const prochaine = minuteries.filter((m) => m.a <= fin).sort((x, y) => x.a - y.a)[0];
        if (!prochaine) break;
        minuteries = minuteries.filter((m) => m !== prochaine);
        maintenant = prochaine.a;
        prochaine.fn();
      }
      maintenant = fin;
    },
  };
}

test('arrêt automatique : 20 s sans page, une reconnexion (rechargement) annule le compte à rebours', () => {
  const h = fausseHorloge();
  let arrets = 0;
  const a = new ArretAuto({ arreter: () => { arrets++; }, horloge: h.horloge });
  h.avancer(5_000);
  a.connexion(); // la fenêtre s'ouvre
  h.avancer(60_000);
  assert.equal(arrets, 0, 'page connectée : jamais d’arrêt');
  a.deconnexion(); // rechargement
  h.avancer(3_000);
  a.connexion();
  h.avancer(30_000);
  assert.equal(arrets, 0);
  a.connexion(); // deuxième fenêtre
  a.deconnexion();
  h.avancer(30_000);
  assert.equal(arrets, 0, 'il reste une fenêtre');
  a.deconnexion(); // dernière fenêtre fermée
  h.avancer(19_999);
  assert.equal(arrets, 0);
  h.avancer(1);
  assert.equal(arrets, 1);
  h.avancer(100_000);
  assert.equal(arrets, 1, 'une seule fois');
});

test('arrêt automatique : sans aucune page après le lancement, arrêt au bout de 20 s', () => {
  const h = fausseHorloge();
  let arrets = 0;
  new ArretAuto({ arreter: () => { arrets++; }, horloge: h.horloge });
  h.avancer(20_000);
  assert.equal(arrets, 1);
});

test('arrêt automatique : Claude en plein tour → 60 s ; tour fini entre-temps → arrêt aussitôt après 20 s', () => {
  const h = fausseHorloge();
  let arrets = 0;
  let occupe = true;
  const a = new ArretAuto({ arreter: () => { arrets++; }, occupe: () => occupe, horloge: h.horloge });
  a.connexion();
  a.deconnexion();
  h.avancer(59_999);
  assert.equal(arrets, 0);
  h.avancer(1);
  assert.equal(arrets, 1, 'tour arrêté avec le reste après 60 s');

  const h2 = fausseHorloge();
  let arrets2 = 0;
  occupe = true;
  const b = new ArretAuto({ arreter: () => { arrets2++; }, occupe: () => occupe, horloge: h2.horloge });
  h2.avancer(20_000);
  assert.equal(arrets2, 0);
  b.connexion(); // la page revient pendant le délai prolongé
  h2.avancer(100_000);
  assert.equal(arrets2, 0);
  b.deconnexion();
  occupe = false;
  h2.avancer(20_000);
  assert.equal(arrets2, 1);
});

test('arrêt automatique : annuler() empêche tout arrêt', () => {
  const h = fausseHorloge();
  let arrets = 0;
  const a = new ArretAuto({ arreter: () => { arrets++; }, horloge: h.horloge });
  a.annuler();
  a.deconnexion();
  h.avancer(100_000);
  assert.equal(arrets, 0);
});

/** PNG minimal (signature + IHDR) aux dimensions voulues. @param {number} l @param {number} h */
function faussePng(l, h) {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'ascii');
  b.writeUInt32BE(l, 16);
  b.writeUInt32BE(h, 20);
  return b;
}

test('ICO : en-tête, répertoire (256 → 0, tailles et décalages), PNG recopiés à la suite', () => {
  const pngs = [faussePng(16, 16), faussePng(32, 32), Buffer.concat([faussePng(256, 256), Buffer.alloc(10, 7)])];
  const ico = emballerIco(pngs);
  assert.equal(ico.readUInt16LE(0), 0);
  assert.equal(ico.readUInt16LE(2), 1);
  assert.equal(ico.readUInt16LE(4), 3);
  let attendu = 6 + 16 * 3;
  pngs.forEach((png, i) => {
    const o = 6 + 16 * i;
    const cote = dimensionsPng(png).largeur;
    assert.equal(ico.readUInt8(o), cote === 256 ? 0 : cote);
    assert.equal(ico.readUInt8(o + 1), cote === 256 ? 0 : cote);
    assert.equal(ico.readUInt16LE(o + 4), 1);
    assert.equal(ico.readUInt16LE(o + 6), 32);
    assert.equal(ico.readUInt32LE(o + 8), png.length);
    assert.equal(ico.readUInt32LE(o + 12), attendu);
    assert.ok(ico.subarray(attendu, attendu + png.length).equals(png));
    attendu += png.length;
  });
  assert.equal(ico.length, attendu);
  assert.throws(() => emballerIco([Buffer.from('pas un png')]));
  assert.throws(() => emballerIco([faussePng(512, 512)]));
  assert.throws(() => emballerIco([]));
});

test('ICO livré : assets/forge.ico contient les 7 tailles, en PNG', async () => {
  const ico = await readFile(new URL('../assets/forge.ico', import.meta.url));
  assert.equal(ico.readUInt16LE(4), TAILLES.length);
  const cotes = TAILLES.map((_, i) => ico.readUInt8(6 + 16 * i) || 256);
  assert.deepEqual(cotes, TAILLES);
  const premier = ico.readUInt32LE(6 + 12);
  assert.deepEqual(dimensionsPng(ico.subarray(premier)), { largeur: 16, hauteur: 16 });
});

/** @type {string} */
let dossier;
beforeEach(async () => { dossier = await mkdtemp(join(tmpdir(), 'me-fenetre-')); process.env.MON_EDITEUR_DONNEES = dossier; });
afterEach(async () => { await rm(dossier, { recursive: true, force: true }); });

test('journal : au-delà de la taille maximale, il repart de zéro (ancien gardé en .1)', async () => {
  const chemin = join(dossier, 'forge.log');
  await writeFile(chemin, 'x'.repeat(100));
  tournerJournal(chemin, 1000);
  assert.equal((await stat(chemin)).size, 100, 'sous la limite : intact');
  tournerJournal(chemin, 50);
  assert.equal((await stat(`${chemin}.1`)).size, 100);
  await assert.rejects(stat(chemin));
});

test('fichiers publics : icônes et manifeste seulement', () => {
  assert.equal(fichierPublic('/manifest.webmanifest'), true);
  assert.equal(fichierPublic('/icones/forge.svg'), true);
  assert.equal(fichierPublic('/icones/forge-32.png'), true);
  assert.equal(fichierPublic('/index.html'), false);
  assert.equal(fichierPublic('/app.js'), false);
  assert.equal(fichierPublic('/icones/../app.js'), false);
  assert.equal(fichierPublic('/icones/x.js'), false);
});

test('serveur : manifeste et icône servis sans jeton avec le bon type ; le reste exige le jeton', async () => {
  const s = await demarrerServeur({ port: 0, ouvrirNavigateur: false });
  try {
    const base = `http://127.0.0.1:${s.port}`;
    const m = await fetch(`${base}/manifest.webmanifest`);
    assert.equal(m.status, 200);
    assert.match(String(m.headers.get('content-type')), /^application\/manifest\+json/);
    assert.equal((await m.json()).name, 'FORGE');
    const i = await fetch(`${base}/icones/forge.svg`);
    assert.equal(i.status, 200);
    assert.equal(i.headers.get('content-type'), 'image/svg+xml');
    assert.equal((await fetch(`${base}/app.js`)).status, 401);
    const page = await (await fetch(`${base}/?jeton=${s.jeton}`)).text();
    assert.match(page, /rel="icon" href="\/icones\/forge\.svg"/);
    assert.match(page, /rel="manifest" href="\/manifest\.webmanifest"/);
  } finally {
    await s.fermer();
  }
});

test('serveur : « Quitter FORGE » (POST /api/quitter, jeton exigé) ferme tout puis appelle surArret', async () => {
  /** @type {() => void} */
  let signaler = () => {};
  const arrete = new Promise((ok) => { signaler = () => ok(undefined); });
  const s = await demarrerServeur({ port: 0, ouvrirNavigateur: false, instance: true, surArret: () => signaler() });
  const base = `http://127.0.0.1:${s.port}`;
  assert.equal((await fetch(`${base}/api/quitter`, { method: 'POST' })).status, 401);
  const r = await fetch(`${base}/api/quitter`, { method: 'POST', headers: { Authorization: `Bearer ${s.jeton}` } });
  assert.equal(r.status, 200);
  await arrete;
  await assert.rejects(stat(join(dossier, 'instance.json')), 'instance.json supprimé');
  await assert.rejects(fetch(`${base}/api/projets`, { headers: { Authorization: `Bearer ${s.jeton}` } }), 'serveur fermé');
});

test('serveur : arrêt automatique quand la dernière page se déconnecte', async () => {
  const { WebSocket } = await import('ws');
  /** @type {() => void} */
  let signaler = () => {};
  const arrete = new Promise((ok) => { signaler = () => ok(undefined); });
  const s = await demarrerServeur({ port: 0, ouvrirNavigateur: false, arretAuto: { delai: 150, delaiOccupe: 300 }, surArret: () => signaler() });
  const ws = new WebSocket(`ws://127.0.0.1:${s.port}/ws?jeton=${s.jeton}`, { headers: { Origin: `http://127.0.0.1:${s.port}` } });
  await new Promise((ok, ko) => { ws.once('open', ok); ws.once('error', ko); });
  await new Promise((ok) => setTimeout(ok, 300));
  assert.equal(s.arretAuto?.fini, false, 'page connectée : toujours en marche');
  ws.close();
  const debut = Date.now();
  await arrete;
  assert.ok(Date.now() - debut >= 100);
});
