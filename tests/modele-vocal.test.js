// @ts-check
// Modèle vocal : API (jeton), téléchargement depuis une « source » locale, somme refusée, reprise (Range),
// confinement des chemins servis, et CSP (page stricte, worker vocal à part).
import { test, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { demarrerServeur, CSP, CSP_WORKER_VOIX } from '../serveur/index.js';

const CONTENU = randomBytes(200_000);
const SHA = createHash('sha256').update(CONTENU).digest('hex');
/** @type {http.Server} */ let source;
let portSource = 0;
/** @type {(string|undefined)[]} en-têtes Range reçus par la source */ let ranges = [];
let corrompre = false;

before(async () => {
  source = http.createServer((req, res) => {
    ranges.push(req.headers.range);
    const corps = corrompre ? Buffer.from(CONTENU).fill(7, 0, 10) : CONTENU;
    const m = /^bytes=(\d+)-$/.exec(req.headers.range ?? '');
    if (m) {
      const debut = Number(m[1]);
      res.writeHead(206, { 'Content-Length': String(corps.length - debut), 'Content-Range': `bytes ${debut}-${corps.length - 1}/${corps.length}` });
      res.end(corps.subarray(debut));
    } else {
      res.writeHead(200, { 'Content-Length': String(corps.length) });
      res.end(corps);
    }
  });
  await new Promise((ok) => source.listen(0, '127.0.0.1', () => ok(undefined)));
  portSource = /** @type {any} */ (source.address()).port;
});
after(() => new Promise((ok) => source.close(() => ok(undefined))));

/** @type {Awaited<ReturnType<typeof demarrerServeur>>} */ let serveur;
/** @type {string} */ let donnees;
/** @type {string} */ let modeles;

beforeEach(async () => {
  ranges = []; corrompre = false;
  donnees = await mkdtemp(join(tmpdir(), 'me-voix-'));
  modeles = join(donnees, 'modeles');
  process.env.MON_EDITEUR_DONNEES = donnees;
  serveur = await demarrerServeur({
    port: 0, ouvrirNavigateur: false,
    modeleVocal: { dossier: modeles, sourceLocalePermise: true, modele: { id: 'modele-test', nom: 'Test', url: `http://127.0.0.1:${portSource}/m.zip`, taille: CONTENU.length, sha256: SHA, licence: 'Apache 2.0' } },
  });
});
afterEach(async () => { await serveur.fermer(); await rm(donnees, { recursive: true, force: true }); });

/** @param {string} methode @param {string} chemin @param {any} [corps] @param {boolean} [avecJeton] */
async function api(methode, chemin, corps, avecJeton = true) {
  const r = await fetch(`http://127.0.0.1:${serveur.port}${chemin}`, {
    method: methode,
    headers: { ...(avecJeton ? { Authorization: `Bearer ${serveur.jeton}` } : {}), ...(corps ? { 'Content-Type': 'application/json' } : {}) },
    body: corps ? JSON.stringify(corps) : undefined,
  });
  const brut = Buffer.from(await r.arrayBuffer());
  let json = null;
  try { json = JSON.parse(brut.toString('utf8')); } catch { /* binaire */ }
  return { statut: r.status, json, brut, entetes: r.headers };
}

async function attendreFin() {
  for (let i = 0; i < 200; i++) {
    const e = (await api('GET', '/api/voix/modele')).json;
    if (!e.enCours) return e;
    await new Promise((ok) => setTimeout(ok, 20));
  }
  throw new Error('téléchargement sans fin');
}

test('API du modèle : jeton exigé, état sans chemin du disque', async () => {
  assert.equal((await api('GET', '/api/voix/modele', undefined, false)).statut, 401);
  assert.equal((await api('POST', '/api/voix/modele', { action: 'telecharger' }, false)).statut, 401);
  assert.equal((await api('DELETE', '/api/voix/modele', undefined, false)).statut, 401);
  const e = (await api('GET', '/api/voix/modele')).json;
  assert.equal(e.installe, false);
  assert.equal(e.recu, 0);
  assert.equal(e.adresse, null);
  assert.ok(!JSON.stringify(e).includes(donnees), 'aucun chemin local');
  assert.equal((await api('POST', '/api/voix/modele', { action: 'autre' })).statut, 400);
  assert.equal(ranges.length, 0, 'rien téléchargé sans demande');
});

test('téléchargement sur demande : somme vérifiée, fichier servi à la page', async () => {
  await api('POST', '/api/voix/modele', { action: 'telecharger' });
  const e = await attendreFin();
  assert.equal(e.installe, true, e.erreur);
  assert.equal(e.adresse, '/modeles/modele-test.zip');
  const f = await api('GET', '/modeles/modele-test.zip');
  assert.equal(f.statut, 200);
  assert.equal(f.entetes.get('content-type'), 'application/zip');
  assert.ok(f.brut.equals(CONTENU));
  assert.equal((await api('GET', '/modeles/modele-test.zip', undefined, false)).statut, 401, 'jeton ou cookie exigé');
  // Déjà installé : un nouveau clic ne retélécharge rien.
  const avant = ranges.length;
  await api('POST', '/api/voix/modele', { action: 'telecharger' });
  assert.equal((await attendreFin()).installe, true);
  assert.equal(ranges.length, avant);
  // Retrait.
  assert.equal((await api('DELETE', '/api/voix/modele')).json.installe, false);
  assert.equal((await api('GET', '/modeles/modele-test.zip')).statut, 404);
});

test('somme différente : refusée, partie reçue supprimée, rien de servi', async () => {
  corrompre = true;
  await api('POST', '/api/voix/modele', { action: 'telecharger' });
  const e = await attendreFin();
  assert.equal(e.installe, false);
  assert.match(e.erreur, /Somme de contrôle incorrecte/);
  assert.deepEqual(await readdir(modeles), []);
  assert.equal((await api('GET', '/modeles/modele-test.zip')).statut, 404);
});

test('reprise : une partie déjà reçue est complétée avec Range', async () => {
  const { mkdir } = await import('node:fs/promises');
  await mkdir(modeles, { recursive: true });
  await writeFile(join(modeles, 'modele-test.zip.partiel'), CONTENU.subarray(0, 120_000));
  assert.equal((await api('GET', '/api/voix/modele')).json.recu, 120_000, 'progression reprise');
  await api('POST', '/api/voix/modele', { action: 'telecharger' });
  const e = await attendreFin();
  assert.equal(e.installe, true, e.erreur);
  assert.deepEqual(ranges, ['bytes=120000-']);
  assert.ok((await api('GET', '/modeles/modele-test.zip')).brut.equals(CONTENU));
});

test('chemins servis : le nom exact du modèle seulement', async () => {
  await api('POST', '/api/voix/modele', { action: 'telecharger' });
  await attendreFin();
  await writeFile(join(donnees, 'config.json'), '{"secret":1}');
  for (const p of ['/modeles/modele-test.zip.partiel', '/modeles/../config.json', '/modeles/%2e%2e%2fconfig.json',
    '/modeles/..%5Cconfig.json', '/modeles/', '/modeles/MODELE-TEST.ZIP', '/modeles/modele-test.zip/']) {
    const r = await api('GET', p);
    assert.equal(r.statut, 404, p);
    assert.ok(!r.brut.toString().includes('secret'), p);
  }
});

test('CSP : page stricte (worker-src self en plus), worker vocal sous sa propre politique, WASM en application/wasm', async () => {
  assert.match(CSP, /script-src 'self';/);
  assert.match(CSP, /worker-src 'self';/);
  assert.ok(!/unsafe-eval|wasm-unsafe-eval|blob:\s*;?[^;]*script|https?:/.test(CSP));
  assert.ok(!/worker-src[^;]*blob:/.test(CSP));
  const page = await api('GET', '/');
  assert.equal(page.entetes.get('content-security-policy'), CSP);
  const w = await api('GET', '/vendor/vosk/vosk-worker.js');
  assert.equal(w.statut, 200);
  assert.equal(w.entetes.get('content-security-policy'), CSP_WORKER_VOIX);
  assert.match(CSP_WORKER_VOIX, /default-src 'none'/);
  assert.match(CSP_WORKER_VOIX, /script-src 'self' 'wasm-unsafe-eval'/);
  assert.ok(!/'unsafe-eval'|https?:|blob:|data:/.test(CSP_WORKER_VOIX));
  assert.ok(!/new Function|\beval\(/.test(w.brut.toString('latin1')), 'aucune évaluation de texte dans le worker');
  const wasm = await api('GET', '/vendor/vosk/vosk.wasm');
  assert.equal(wasm.entetes.get('content-type'), 'application/wasm');
  assert.equal(wasm.entetes.get('content-security-policy'), null);
});

test('source : http://127.0.0.1 refusé sans l’option des tests ; reprise qui ne repart pas du bon octet refusée ; erreurs sans chemin', async () => {
  const { ModeleVocal, messageErreur } = await import('../serveur/modele-vocal.js');
  const barre = String.fromCharCode(92);
  const dossier = await mkdtemp(join(tmpdir(), 'forge-mv-'));
  try {
    const modele = { id: 'm', nom: 'M', url: 'http://127.0.0.1:9/m.zip', taille: 10, sha256: 'x', licence: 'Apache 2.0' };
    const recuperer = async () => new Response(new Uint8Array(10), { status: 200 });
    const mv = new ModeleVocal({ dossier, modele, recuperer: /** @type {any} */ (recuperer) });
    await mv.demarrer(); await mv.tache;
    assert.match(String(mv.erreur), /Redirection refusée/);
    // Reprise : 4 octets déjà reçus, la source répond 206 mais à partir de 0.
    await writeFile(join(dossier, 'm.zip.partiel'), new Uint8Array(4));
    const mauvais = async () => new Response(new Uint8Array(10), { status: 206, headers: { 'content-range': 'bytes 0-9/10' } });
    const mv2 = new ModeleVocal({ dossier, modele: { ...modele, url: 'https://exemple.test/m.zip' }, recuperer: /** @type {any} */ (mauvais) });
    await mv2.demarrer(); await mv2.tache;
    assert.match(String(mv2.erreur), /Reprise refusée/);
  } finally { await rm(dossier, { recursive: true, force: true }); }
  assert.equal(messageErreur(Object.assign(new Error('ENOSPC: '+['C:', 'Users', 'x', 'modeles'].join(barre)), { code: 'ENOSPC' })), 'Disque plein : libérez de la place puis reprenez');
  assert.equal(messageErreur(Object.assign(new Error('EPERM '+['C:', 'x'].join(barre)), { code: 'EPERM' })), 'Écriture refusée dans le dossier des modèles');
  assert.ok(!messageErreur(new Error('open '+['C:', 'Users', 'y'].join(barre))).includes(barre));
  assert.equal(messageErreur(new Error('Somme de contrôle incorrecte : fichier supprimé')), 'Somme de contrôle incorrecte : fichier supprimé');
});

test('CSP du worker vocal posée d’après le fichier résolu', async () => {
  const src = await (await import('node:fs/promises')).readFile(new URL('../serveur/index.js', import.meta.url), 'utf8');
  assert.match(src, /complet === resolve\(racine, CHEMIN_WORKER_VOIX\.slice\(1\)\)/);
  assert.match(src, /pipeline\(flux, res/);
});
