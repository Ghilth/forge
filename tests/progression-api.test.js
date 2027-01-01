// @ts-check
// API de la progression : jeton exigé, liste blanche des événements de la page, XP calculée par le serveur à la fin
// d'un tour et annoncée sur le WebSocket.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import WebSocket from 'ws';
import { demarrerServeur } from '../serveur/index.js';

const FAUX = fileURLToPath(new URL('./faux-claude.js', import.meta.url));
/** @type {Awaited<ReturnType<typeof demarrerServeur>>} */
let serveur;
let donnees = '';
let projet = '';
/** @type {WebSocket[]} */
const clients = [];

beforeEach(async () => {
  donnees = await mkdtemp(join(tmpdir(), 'me-prog-'));
  projet = await mkdtemp(join(tmpdir(), 'me-prog-projet-'));
  process.env.MON_EDITEUR_DONNEES = donnees;
  process.env.MON_EDITEUR_CLAUDE_HOME = await mkdtemp(join(tmpdir(), 'me-prog-home-'));
  serveur = await demarrerServeur({ port: 0, executable: process.execPath, argsAvant: [FAUX], ouvrirNavigateur: false });
  await api('POST', '/api/projets', { chemin: projet });
});

afterEach(async () => {
  delete process.env.FAUX_FIXTURE;
  for (const c of clients.splice(0)) c.terminate();
  await serveur.fermer();
  await rm(donnees, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  await rm(projet, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

/** @param {string} methode @param {string} chemin @param {any} [corps] @param {{jeton?: string|null}} [o] */
function api(methode, chemin, corps, o = {}) {
  const jeton = o.jeton === undefined ? serveur.jeton : o.jeton;
  /** @type {Record<string, string>} */
  const headers = { Host: `127.0.0.1:${serveur.port}` };
  if (jeton) headers.Authorization = `Bearer ${jeton}`;
  const brut = corps === undefined ? undefined : JSON.stringify(corps);
  if (brut) headers['Content-Type'] = 'application/json';
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: serveur.port, method: methode, path: chemin, headers }, (res) => {
      let t = '';
      res.setEncoding('utf8');
      res.on('data', (m) => { t += m; });
      res.on('end', () => { let c = t; try { c = JSON.parse(t); } catch { /* texte */ } resolve({ statut: res.statusCode ?? 0, corps: /** @type {any} */ (c), entetes: res.headers }); });
    });
    req.on('error', reject);
    if (brut) req.write(brut);
    req.end();
  });
}

function client() {
  const ws = new WebSocket(`ws://127.0.0.1:${serveur.port}/ws?jeton=${serveur.jeton}`, { headers: { Origin: `http://127.0.0.1:${serveur.port}` } });
  clients.push(ws);
  /** @type {any[]} */ const recus = [];
  /** @type {(() => void)[]} */ const veilleurs = [];
  ws.on('message', (d) => { recus.push(JSON.parse(String(d))); veilleurs.splice(0).forEach((f) => f()); });
  return {
    recus,
    ouvert: new Promise((ok, ko) => { ws.once('open', ok); ws.once('error', ko); }),
    /** @param {any} m */ envoyer: (m) => ws.send(JSON.stringify(m)),
    /** @param {(m: any) => boolean} pred */
    attendre(pred, delai = 5000) {
      return new Promise((ok, ko) => {
        const t = setTimeout(() => ko(new Error('délai dépassé')), delai);
        const voir = () => { const m = recus.find(pred); if (m) { clearTimeout(t); ok(m); } else veilleurs.push(voir); };
        voir();
      });
    },
  };
}

test('GET /api/progression : jeton exigé ; profil de départ (Mark I, aucun trophée)', async () => {
  assert.equal((await api('GET', '/api/progression', undefined, { jeton: null })).statut, 401);
  assert.equal((await api('GET', '/api/progression', undefined, { jeton: 'x'.repeat(64) })).statut, 401);
  const r = await api('GET', '/api/progression');
  assert.equal(r.statut, 200);
  assert.equal(r.corps.niveau.mark, 'Mark I');
  assert.equal(r.corps.niveau.xp, 0);
  assert.ok(r.corps.trophees.length >= 30);
  assert.ok(r.corps.trophees.every((/** @type {any} */ t) => t.obtenu === null));
});

test('POST /api/progression/evenement : liste blanche, jamais d’XP, trophée cosmétique annoncé à tous les onglets', async () => {
  assert.equal((await api('POST', '/api/progression/evenement', { type: 'vue-detaillee' }, { jeton: null })).statut, 401);
  const refuse = await api('POST', '/api/progression/evenement', { type: 'xp', valeur: 99999 });
  assert.equal(refuse.statut, 400);
  assert.equal((await api('POST', '/api/progression/evenement', { type: 'univers', valeur: '../secret' })).statut, 400);
  const c = client();
  await c.ouvert;
  const r = await api('POST', '/api/progression/evenement', { type: 'vue-detaillee' });
  assert.equal(r.statut, 200);
  assert.deepEqual(r.corps.trophees, ['oeil-de-lynx']);
  const m = await c.attendre((x) => x.type === 'progression');
  assert.deepEqual(m.trophees, ['oeil-de-lynx']);
  assert.equal(m.gain, 0);
  assert.equal((await api('POST', '/api/progression/evenement', { type: 'univers', valeur: 'hud' })).statut, 200);
  const p = await api('GET', '/api/progression');
  assert.equal(p.corps.niveau.xp, 0);
  assert.deepEqual(p.corps.stats.univers, ['hud']);
});

test('fin de tour : rapport de mission, XP calculée par le serveur, « Premier envol », progression.json écrit', async () => {
  process.env.FAUX_FIXTURE = fileURLToPath(new URL('./fixtures/lecture-et-edition.jsonl', import.meta.url));
  const c = client();
  await c.ouvert;
  c.envoyer({ type: 'ouvrir', projet });
  const o = await c.attendre((m) => m.type === 'ouverte');
  c.envoyer({ type: 'envoyer', conversation: o.conversation, texte: 'Crée puis modifie le fichier\nmerci', pieces: [] });
  const rapport = (await c.attendre((m) => m.type === 'evenement' && m.evenement.type === 'rapport')).evenement.rapport;
  assert.equal(rapport.objectif, 'Crée puis modifie le fichier');
  assert.equal(rapport.resultat, 'reussie');
  assert.equal(rapport.passe, false);
  assert.ok(rapport.modifies.length >= 1);
  assert.ok(rapport.ajouts >= 1);
  assert.equal(rapport.xp, 10 + 10 + 5 * rapport.modifies.length + 10);
  const prog = await c.attendre((m) => m.type === 'progression');
  assert.equal(prog.gain, rapport.xp);
  assert.ok(prog.trophees.includes('premiere-mission'));
  assert.equal(prog.profil.niveau.xp, rapport.xp);
  await serveur.progression.attendre();
  const fichier = JSON.parse(await readFile(join(donnees, 'progression.json'), 'utf8'));
  assert.equal(fichier.xp, rapport.xp);
  // Réinitialiser exige une confirmation explicite.
  assert.equal((await api('POST', '/api/progression/reinitialiser', {})).statut, 400);
  const export_ = await api('GET', '/api/progression/export');
  assert.match(String(export_.entetes['content-disposition']), /attachment/);
  assert.equal(export_.corps.xp, rapport.xp);
  const remis = await api('POST', '/api/progression/reinitialiser', { confirmer: true });
  assert.equal(remis.corps.niveau.xp, 0);
});

/** Fixture de flux claude : init, Edit, `npm test` à > 200 lignes de sortie (bilan à la fin), réponse, fin. */
async function fixtureTests(dossier, { doublerFin = false } = {}) {
  const sid = '11111111-2222-3333-4444-555555555555';
  const longue = [...Array.from({ length: 260 }, (_, i) => `ok ${i + 1} - cas ${i + 1}`), '# tests 260', '# pass 260', '# fail 0'].join('\n');
  const lignes = [
    { type: 'system', subtype: 'init', session_id: sid },
    { type: 'assistant', session_id: sid, message: { content: [{ type: 'tool_use', id: 'e1', name: 'Edit', input: { file_path: 'C:\p\calc.js', old_string: 'a', new_string: 'b' } }] } },
    { type: 'user', session_id: sid, message: { content: [{ type: 'tool_result', tool_use_id: 'e1', content: 'ok', is_error: false }] }, tool_use_result: { filePath: 'C:\p\calc.js', oldString: 'a', newString: 'b' } },
    { type: 'assistant', session_id: sid, message: { content: [{ type: 'tool_use', id: 'b1', name: 'Bash', input: { command: 'npm test' } }] } },
    { type: 'user', session_id: sid, message: { content: [{ type: 'tool_result', tool_use_id: 'b1', content: longue, is_error: false }] } },
    { type: 'assistant', session_id: sid, message: { content: [{ type: 'text', text: 'Fait.' }] } },
    { type: 'result', subtype: 'success', is_error: false, result: 'Fait.', session_id: sid },
    ...(doublerFin ? [{ type: 'result', subtype: 'success', is_error: false, result: 'Encore.', session_id: sid }] : []),
  ];
  const chemin = join(dossier, `fixture-${doublerFin ? 'double' : 'simple'}.jsonl`);
  await writeFile(chemin, lignes.map((l) => JSON.stringify(l)).join('\n') + '\n', 'utf8');
  return chemin;
}

test('sortie de tests de plus de 200 lignes : bilan lu en entier, tests verts, « Éclair » (caché) révélé par l’API', async () => {
  const avant = await api('GET', '/api/progression');
  assert.ok(!JSON.stringify(avant.corps.trophees).includes('"eclair"'), 'trophée caché : id masqué avant');
  process.env.FAUX_FIXTURE = await fixtureTests(donnees);
  const c = client();
  await c.ouvert;
  c.envoyer({ type: 'ouvrir', projet });
  const o = await c.attendre((m) => m.type === 'ouverte');
  c.envoyer({ type: 'envoyer', conversation: o.conversation, texte: 'Corrige et teste', pieces: [] });
  const rapport = (await c.attendre((m) => m.type === 'evenement' && m.evenement.type === 'rapport')).evenement.rapport;
  assert.deepEqual(rapport.tests, [{ commande: 'npm test', ok: true, reussis: 260, echoues: 0 }]);
  assert.ok(rapport.detailXp.some((/** @type {any} */ d) => d.libelle === 'Tests verts'));
  const prog = await c.attendre((m) => m.type === 'progression');
  assert.ok(prog.trophees.includes('eclair'));
  assert.ok(prog.trophees.includes('premiers-tests'));
  const apres = await api('GET', '/api/progression');
  const eclair = apres.corps.trophees.find((/** @type {any} */ t) => t.id === 'eclair');
  assert.equal(eclair.nom, 'Éclair');
  assert.ok(eclair.obtenu);
});

test('pas de double XP : deux onglets, reconnexion, conversation rouverte ; une seconde « fin » sans mission ne compte pas', async () => {
  process.env.FAUX_FIXTURE = await fixtureTests(donnees, { doublerFin: true });
  const c1 = client();
  const c2 = client();
  await Promise.all([c1.ouvert, c2.ouvert]);
  c1.envoyer({ type: 'ouvrir', projet });
  const o = await c1.attendre((m) => m.type === 'ouverte');
  c1.envoyer({ type: 'envoyer', conversation: o.conversation, texte: 'Une seule mission', pieces: [] });
  await c1.attendre((m) => m.type === 'progression');
  const sid = (await c1.attendre((m) => m.type === 'evenement' && m.evenement.type === 'init')).evenement.sessionId;
  await new Promise((r) => setTimeout(r, 300)); // la seconde « fin » arrive
  c2.envoyer({ type: 'ouvrir', projet, sessionId: sid }); // deuxième onglet sur la même conversation
  const o2 = await c2.attendre((m) => m.type === 'ouverte');
  assert.equal(o2.etat.evenements.filter((/** @type {any} */ e) => e.type === 'rapport').length, 1);
  assert.equal(c1.recus.filter((m) => m.type === 'progression').length, 1);
  assert.equal(c2.recus.filter((m) => m.type === 'progression').length, 1, 'diffusée une fois à chaque onglet');
  // Reconnexion, puis conversation fermée et rouverte : rien n'est recompté.
  const c3 = client();
  await c3.ouvert;
  c3.envoyer({ type: 'ouvrir', projet, sessionId: sid });
  await c3.attendre((m) => m.type === 'ouverte');
  c3.envoyer({ type: 'fermer', conversation: o.conversation });
  await new Promise((r) => setTimeout(r, 200));
  c3.envoyer({ type: 'ouvrir', projet, sessionId: sid });
  await c3.attendre((m) => m.type === 'ouverte' && m.conversation !== o.conversation);
  const p = await api('GET', '/api/progression');
  assert.equal(p.corps.stats.missionsTotal, 1);
  assert.equal(serveur.progression.etat.stats.missionsTotal, 1);
});

test('remise à zéro : corps vide ou null refusé (400, jamais 500), annoncée à tous les onglets', async () => {
  const brut = (/** @type {string} */ corps) => new Promise((ok, ko) => {
    const req = http.request({ host: '127.0.0.1', port: serveur.port, method: 'POST', path: '/api/progression/reinitialiser',
      headers: { Host: `127.0.0.1:${serveur.port}`, Authorization: `Bearer ${serveur.jeton}`, 'Content-Type': 'application/json' } }, (res) => { res.resume(); ok(res.statusCode); });
    req.on('error', ko);
    req.end(corps);
  });
  assert.equal(await brut('null'), 400);
  assert.equal(await brut(''), 400);
  assert.equal(await brut('[]'), 400);
  const c = client();
  await c.ouvert;
  assert.equal((await api('POST', '/api/progression/reinitialiser', { confirmer: true })).statut, 200);
  const m = await c.attendre((x) => x.type === 'progression');
  assert.equal(m.reinitialise, true);
  assert.equal(m.profil.niveau.xp, 0);
});
