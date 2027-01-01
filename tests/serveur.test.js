// @ts-check
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { mkdtemp, rm, readdir, writeFile, mkdir, copyFile, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import WebSocket from 'ws';
import { demarrerServeur } from '../serveur/index.js';
import { sessionsApp } from '../serveur/config.js';
import { dossierHistorique } from '../serveur/historique.js';

const FAUX = fileURLToPath(new URL('./faux-claude.js', import.meta.url));
const SID = '11111111-2222-3333-4444-555555555555';
const ENV_FAUX = ['FAUX_FIXTURE', 'FAUX_COUPER', 'FAUX_SORTIE', 'FAUX_STDERR', 'FAUX_SILENCE', 'FAUX_ARGS'];

/** @type {Awaited<ReturnType<typeof demarrerServeur>>} */
let serveur;
/** @type {string} */
let donnees;
/** @type {string} */
let projet;
/** @type {WebSocket[]} */
let clients = [];

beforeEach(async () => {
  donnees = await mkdtemp(join(tmpdir(), 'me-donnees-'));
  projet = await mkdtemp(join(tmpdir(), 'me-projet éà '));
  process.env.MON_EDITEUR_DONNEES = donnees;
  process.env.MON_EDITEUR_CLAUDE_HOME = await mkdtemp(join(tmpdir(), 'me-home-'));
  serveur = await demarrerServeur({ port: 0, executable: process.execPath, argsAvant: [FAUX], ouvrirNavigateur: false });
  await api('POST', '/api/projets', { chemin: projet });
});

afterEach(async () => {
  for (const k of ENV_FAUX) delete process.env[k];
  for (const c of clients.splice(0)) c.terminate();
  await serveur.fermer();
  await rm(donnees, { recursive: true, force: true });
  await rm(projet, { recursive: true, force: true });
});

/**
 * Requête HTTP brute (pour maîtriser l'en-tête Host).
 * @param {string} methode @param {string} chemin @param {any} [corps]
 * @param {{jeton?: string|null, host?: string, bearer?: boolean}} [o]
 * @returns {Promise<{statut: number, corps: any, type: string}>}
 */
function api(methode, chemin, corps, o = {}) {
  const jeton = o.jeton === undefined ? serveur.jeton : o.jeton;
  const headers = /** @type {Record<string,string>} */ ({ Host: o.host ?? `127.0.0.1:${serveur.port}` });
  let p = chemin;
  if (jeton !== null) {
    if (o.bearer) headers.Authorization = `Bearer ${jeton}`;
    else p += (p.includes('?') ? '&' : '?') + `jeton=${jeton}`;
  }
  const donneesCorps = corps === undefined ? undefined : JSON.stringify(corps);
  if (donneesCorps) headers['Content-Type'] = 'application/json';
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: serveur.port, method: methode, path: p, headers }, (res) => {
      let t = '';
      res.setEncoding('utf8');
      res.on('data', (m) => { t += m; });
      res.on('end', () => {
        let c = t;
        try { c = JSON.parse(t); } catch { /* texte */ }
        resolve({ statut: res.statusCode ?? 0, corps: c, type: String(res.headers['content-type'] ?? '') });
      });
    });
    req.on('error', reject);
    if (donneesCorps) req.write(donneesCorps);
    req.end();
  });
}

/** Client WebSocket qui garde tous les messages reçus. @param {string} [origin] */
function client(origin) {
  const ws = new WebSocket(`ws://127.0.0.1:${serveur.port}/ws?jeton=${serveur.jeton}`, {
    headers: { Origin: origin ?? `http://127.0.0.1:${serveur.port}` },
  });
  clients.push(ws);
  /** @type {any[]} */
  const recus = [];
  /** @type {Array<() => void>} */
  const veilleurs = [];
  ws.on('message', (d) => { recus.push(JSON.parse(String(d))); veilleurs.splice(0).forEach((f) => f()); });
  const ouvert = new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  return {
    ws, recus, ouvert,
    /** @param {any} m */
    envoyer: (m) => ws.send(typeof m === 'string' ? m : JSON.stringify(m)),
    /** Attend un message satisfaisant `pred` (reçu après l'indice `depuis`). @param {(m: any) => boolean} pred */
    attendre(pred, depuis = 0, delai = 4000) {
      return new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('délai dépassé')), delai);
        const voir = () => {
          const m = recus.slice(depuis).find(pred);
          if (m) { clearTimeout(t); resolve(m); } else veilleurs.push(voir);
        };
        voir();
      });
    },
  };
}

const dodo = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/** Ouvre une nouvelle conversation et fait un tour complet. */
async function conversationAvecUnTour() {
  const c1 = client();
  await c1.ouvert;
  c1.envoyer({ type: 'ouvrir', projet });
  const ouverte = await c1.attendre((m) => m.type === 'ouverte');
  c1.envoyer({ type: 'envoyer', conversation: ouverte.conversation, texte: 'bonjour éàç', pieces: [] });
  await c1.attendre((m) => m.type === 'evenement' && m.evenement.type === 'fin');
  return { c1, conversation: ouverte.conversation, ouverte };
}

test('requête sans jeton → 401, Host étranger → 403, Bearer accepté', async () => {
  const sans = await api('GET', '/api/projets', undefined, { jeton: null });
  assert.equal(sans.statut, 401);
  assert.equal(typeof sans.corps.erreur, 'string');
  const faux = await api('GET', '/api/projets', undefined, { jeton: 'x'.repeat(64) });
  assert.equal(faux.statut, 401);
  const hote = await api('GET', '/api/projets', undefined, { host: 'evil.com' });
  assert.equal(hote.statut, 403);
  const bearer = await api('GET', '/api/projets', undefined, { bearer: true });
  assert.equal(bearer.statut, 200);
  assert.ok(bearer.corps.projets.includes(projet));
  assert.match(bearer.type, /application\/json; charset=utf-8/);
});

test("GET / sert la page ; url avec le jeton", async () => {
  assert.equal(serveur.url, `http://127.0.0.1:${serveur.port}/?jeton=${serveur.jeton}`);
  const r = await api('GET', '/');
  assert.equal(r.statut, 200);
  assert.match(r.type, /text\/html; charset=utf-8/);
  const hors = await api('GET', '/../package.json');
  assert.notEqual(hors.statut, 200);
});

test('WebSocket : Origin étrangère refusée, jeton manquant refusé', async () => {
  const c = client('http://evil.com');
  await assert.rejects(c.ouvert);
  const ws = new WebSocket(`ws://127.0.0.1:${serveur.port}/ws`, { headers: { Origin: `http://127.0.0.1:${serveur.port}` } });
  clients.push(ws);
  await assert.rejects(new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); }));
});

test('POST /api/projets chemin inexistant → 400 Dossier introuvable', async () => {
  const r = await api('POST', '/api/projets', { chemin: join(projet, 'nexiste-pas') });
  assert.equal(r.statut, 400);
  assert.deepEqual(r.corps, { erreur: 'Dossier introuvable' });
});

test('GET /api/sessions : liste (vide) du projet', async () => {
  const r = await api('GET', `/api/sessions?projet=${encodeURIComponent(projet)}`);
  assert.equal(r.statut, 200);
  assert.deepEqual(r.corps.sessions, []);
});

test("ouvrir + envoyer → ouverte, événements, fin ; session marquée « depuis l'app »", async () => {
  const { c1, ouverte } = await conversationAvecUnTour();
  assert.equal(ouverte.projet, projet);
  assert.equal(ouverte.depuisAilleurs, false);
  assert.deepEqual(ouverte.etat, { evenements: [], demandes: [], occupe: false });
  const evs = c1.recus.filter((m) => m.type === 'evenement').map((m) => m.evenement);
  assert.deepEqual(evs[0], { type: 'utilisateur', texte: 'bonjour éàç' });
  assert.equal(evs[1].type, 'init');
  assert.ok(evs.some((e) => e.type === 'message' && e.texte === 'bonjour éàç'));
  assert.equal(evs.findLast((/** @type {any} */ e) => e.type === 'fin').ok, true);
  // Le rapport de mission suit la fin du tour (XP calculée par le serveur).
  assert.equal(evs.at(-1).type, 'rapport');
  assert.equal(evs.at(-1).rapport.resultat, 'reussie');
  assert.equal(evs.at(-1).rapport.objectif, 'bonjour éàç');
  await dodo(50);
  assert.ok((await sessionsApp()).has(SID));
});

test('reconnexion-rejoue-etat : même conversation, état rejoué, un seul processus', async () => {
  const { conversation } = await conversationAvecUnTour();
  const c2 = client();
  await c2.ouvert;
  c2.envoyer({ type: 'ouvrir', projet, sessionId: SID });
  const o2 = await c2.attendre((m) => m.type === 'ouverte');
  assert.equal(o2.conversation, conversation);
  assert.equal(o2.sessionId, SID);
  assert.equal(o2.depuisAilleurs, false);
  assert.ok(o2.etat.evenements.length > 0);
  assert.equal(o2.etat.evenements.at(-2).type, 'fin');
  assert.equal(o2.etat.evenements.at(-1).type, 'rapport');
  assert.equal(serveur.conversations.nbLancements, 1);
  // Le 2ᵉ client reçoit aussi les tours suivants.
  const n = c2.recus.length;
  c2.envoyer({ type: 'envoyer', conversation, texte: 'encore', pieces: [] });
  await c2.attendre((m) => m.type === 'evenement' && m.evenement.type === 'fin', n);
  assert.equal(serveur.conversations.nbLancements, 1);
});

test('message tapé : événement utilisateur diffusé à tous les onglets et rejoué à la reconnexion', async () => {
  const { c1, conversation } = await conversationAvecUnTour();
  const c2 = client();
  await c2.ouvert;
  c2.envoyer({ type: 'ouvrir', projet, sessionId: SID });
  const o2 = await c2.attendre((m) => m.type === 'ouverte');
  assert.deepEqual(o2.etat.evenements[0], { type: 'utilisateur', texte: 'bonjour éàç' });
  const n = c2.recus.length;
  const piece = { nom: 'notes.txt', type: 'text/plain', donnees: Buffer.from('x').toString('base64') };
  c1.envoyer({ type: 'envoyer', conversation, texte: 'encore', pieces: [piece] });
  const u = await c2.attendre((m) => m.type === 'evenement' && m.evenement.type === 'utilisateur', n);
  assert.deepEqual(u.evenement, { type: 'utilisateur', texte: 'encore', pieces: ['notes.txt'] });
  await c2.attendre((m) => m.type === 'evenement' && m.evenement.type === 'fin', n);
});

test('conversation reprise : anciens messages relus dans la transcription, en tête et marqués passe', async () => {
  const AUTRE = '99999999-0000-0000-0000-000000000001';
  await mkdir(dossierHistorique(projet), { recursive: true });
  await copyFile(fileURLToPath(new URL('./fixtures/transcription.jsonl', import.meta.url)), join(dossierHistorique(projet), `${AUTRE}.jsonl`));
  const c = client();
  await c.ouvert;
  c.envoyer({ type: 'ouvrir', projet, sessionId: AUTRE });
  const o = await c.attendre((m) => m.type === 'ouverte');
  const evs = o.etat.evenements;
  assert.deepEqual(evs.map((/** @type {any} */ e) => e.type), ['utilisateur', 'message', 'outil', 'resultat-outil', 'rapport', 'utilisateur', 'message']);
  assert.ok(evs.every((/** @type {any} */ e) => e.passe === true));
  // Rapport reconstruit du tour passé : le fichier modifié, sans XP.
  assert.equal(evs[4].rapport.passe, true);
  assert.equal(evs[4].rapport.xp, null);
  assert.deepEqual(evs[4].rapport.modifies.map((/** @type {any} */ f) => f.nom), ['panier.py']);
  assert.equal(evs[3].diff.fichier, 'panier.py');
  assert.equal(o.etat.occupe, false);
  // Un tour en direct s'ajoute après, sans marque.
  c.envoyer({ type: 'envoyer', conversation: o.conversation, texte: 'suite', pieces: [] });
  await c.attendre((m) => m.type === 'evenement' && m.evenement.type === 'fin');
  const c2 = client();
  await c2.ouvert;
  c2.envoyer({ type: 'ouvrir', projet, sessionId: SID });
  const o2 = await c2.attendre((m) => m.type === 'ouverte');
  assert.equal(o2.etat.evenements[7].type, 'utilisateur');
  assert.equal(o2.etat.evenements[7].passe, undefined);
});

test('claude.exe reçoit --add-dir sur le dossier des pièces jointes, créé au besoin', async () => {
  process.env.FAUX_ARGS = join(donnees, 'args.json');
  await conversationAvecUnTour();
  const args = JSON.parse(await readFile(process.env.FAUX_ARGS, 'utf8'));
  const i = args.indexOf('--add-dir');
  assert.ok(i > 0);
  assert.equal(args[i + 1], join(donnees, 'pieces'));
  assert.ok((await stat(join(donnees, 'pieces'))).isDirectory());
});

test('session reprise hors app → depuisAilleurs', async () => {
  const c = client();
  await c.ouvert;
  c.envoyer({ type: 'ouvrir', projet, sessionId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' });
  const o = await c.attendre((m) => m.type === 'ouverte');
  assert.equal(o.depuisAilleurs, true);
  assert.equal(o.sessionId, 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee');
});

test('autorisation-repondue-une-fois : diffusée aux deux, réponse unique, demande-close', async () => {
  const { c1, conversation } = await conversationAvecUnTour();
  const c2 = client();
  await c2.ouvert;
  c2.envoyer({ type: 'ouvrir', projet, sessionId: SID });
  await c2.attendre((m) => m.type === 'ouverte');
  const n1 = c1.recus.length; const n2 = c2.recus.length;

  const reponse = api('POST', '/interne/autoriser',
    { conversation, outil: 'Bash', entree: { command: 'node outil.js' }, idOutil: 't1' }, { bearer: true });
  const d1 = await c1.attendre((m) => m.type === 'demande', n1);
  const d2 = await c2.attendre((m) => m.type === 'demande', n2);
  assert.equal(d1.conversation, conversation);
  assert.equal(d1.demande.id, d2.demande.id);
  assert.equal(d1.demande.outil, 'Bash');

  // Un onglet rechargé retrouve la demande en attente.
  const c3 = client();
  await c3.ouvert;
  c3.envoyer({ type: 'ouvrir', projet, sessionId: SID });
  const o3 = await c3.attendre((m) => m.type === 'ouverte');
  assert.equal(o3.etat.demandes.length, 1);

  c1.envoyer({ type: 'autoriser', conversation, id: d1.demande.id, choix: 'une-fois' });
  const r = await reponse;
  assert.equal(r.statut, 200);
  assert.deepEqual(r.corps, { behavior: 'allow', updatedInput: { command: 'node outil.js' } });
  await c1.attendre((m) => m.type === 'demande-close' && m.id === d1.demande.id, n1);
  await c2.attendre((m) => m.type === 'demande-close' && m.id === d1.demande.id, n2);

  const avant = c2.recus.length;
  c2.envoyer({ type: 'autoriser', conversation, id: d1.demande.id, choix: 'non' });
  await dodo(100);
  assert.equal(c2.recus.slice(avant).filter((m) => m.type === 'demande-close').length, 0);
});

test('/interne/autoriser abandonnée par le processus MCP → demande annulée, demande-close annulee', async () => {
  const { c1, conversation } = await conversationAvecUnTour();
  const n = c1.recus.length;
  const req = http.request({
    host: '127.0.0.1', port: serveur.port, method: 'POST', path: '/interne/autoriser',
    headers: { Host: `127.0.0.1:${serveur.port}`, Authorization: `Bearer ${serveur.jeton}`, 'Content-Type': 'application/json' },
  });
  req.on('error', () => {});
  req.end(JSON.stringify({ conversation, outil: 'Bash', entree: { command: 'node outil.js' } }));
  const d = await c1.attendre((m) => m.type === 'demande', n);
  req.destroy(); // le processus MCP meurt sans réponse
  const close = await c1.attendre((m) => m.type === 'demande-close', n);
  assert.equal(close.id, d.demande.id);
  assert.equal(close.annulee, true);
  assert.equal(serveur.conversations.trouver(conversation)?.autorisations.enAttente().length, 0);
});

test('/interne/autoriser : jeton exigé, conversation inconnue → 404', async () => {
  const sans = await api('POST', '/interne/autoriser', { conversation: 'x', outil: 'Bash', entree: {} }, { jeton: null });
  assert.equal(sans.statut, 401);
  const inconnue = await api('POST', '/interne/autoriser', { conversation: 'x', outil: 'Bash', entree: {} }, { bearer: true });
  assert.equal(inconnue.statut, 404);
  assert.equal(typeof inconnue.corps.erreur, 'string');
});

test("envoyer pendant un tour → erreur ; arrêter puis relance", async () => {
  process.env.FAUX_SILENCE = '1';
  const c = client();
  await c.ouvert;
  c.envoyer({ type: 'ouvrir', projet });
  const { conversation } = await c.attendre((m) => m.type === 'ouverte');
  c.envoyer({ type: 'envoyer', conversation, texte: 'un', pieces: [] });
  c.envoyer({ type: 'envoyer', conversation, texte: 'deux', pieces: [] });
  const err = await c.attendre((m) => m.type === 'erreur');
  assert.deepEqual(err, { type: 'erreur', conversation, message: 'Claude est déjà en train de répondre' });

  c.envoyer({ type: 'arreter', conversation });
  const fin = await c.attendre((m) => m.type === 'evenement' && m.evenement.type === 'fin');
  assert.deepEqual(fin.evenement, { type: 'fin', ok: false, erreur: 'Arrêté' });

  delete process.env.FAUX_SILENCE;
  const n = c.recus.length;
  c.envoyer({ type: 'envoyer', conversation, texte: 'trois', pieces: [] });
  const fin2 = await c.attendre((m) => m.type === 'evenement' && m.evenement.type === 'fin', n);
  assert.equal(fin2.evenement.ok, true);
  assert.equal(serveur.conversations.nbLancements, 2);
});

test('processus mort → fin en erreur, relance au prochain envoi', async () => {
  process.env.FAUX_SORTIE = '3';
  process.env.FAUX_STDERR = 'non connecté';
  const c = client();
  await c.ouvert;
  c.envoyer({ type: 'ouvrir', projet });
  const { conversation } = await c.attendre((m) => m.type === 'ouverte');
  c.envoyer({ type: 'envoyer', conversation, texte: 'un', pieces: [] });
  const fin = await c.attendre((m) => m.type === 'evenement' && m.evenement.type === 'fin');
  assert.equal(fin.evenement.ok, false);
  assert.match(fin.evenement.erreur, /non connecté/);
  delete process.env.FAUX_SORTIE;
  delete process.env.FAUX_STDERR;
  const n = c.recus.length;
  c.envoyer({ type: 'envoyer', conversation, texte: 'deux', pieces: [] });
  const fin2 = await c.attendre((m) => m.type === 'evenement' && m.evenement.type === 'fin', n);
  assert.equal(fin2.evenement.ok, true);
});

test('messages invalides → erreur, le serveur tient', async () => {
  const c = client();
  await c.ouvert;
  c.envoyer('pas du json');
  await c.attendre((m) => m.type === 'erreur');
  c.envoyer({ type: 'inconnu' });
  await c.attendre((m) => m.type === 'erreur', 1);
  c.envoyer({ type: 'envoyer', conversation: 'nope', texte: 'x', pieces: [] });
  const e = await c.attendre((m) => m.type === 'erreur', 2);
  assert.equal(typeof e.message, 'string');
  c.envoyer({ type: 'ouvrir', projet: 'C:\\pas\\un\\projet' });
  await c.attendre((m) => m.type === 'erreur', 3);
  c.envoyer({ type: 'ouvrir', projet, sessionId: '../../x' });
  await c.attendre((m) => m.type === 'erreur', 4);
  const r = await api('GET', '/api/projets');
  assert.equal(r.statut, 200);
});

test('fermer la conversation supprime la config MCP ; fermer() du serveur aussi', async () => {
  const c = client();
  await c.ouvert;
  c.envoyer({ type: 'ouvrir', projet });
  const { conversation } = await c.attendre((m) => m.type === 'ouverte');
  c.envoyer({ type: 'ouvrir', projet });
  await c.attendre((m) => m.type === 'ouverte' && m.conversation !== conversation);
  const dossierMcp = join(donnees, 'mcp');
  assert.equal((await readdir(dossierMcp)).length, 2);
  c.envoyer({ type: 'fermer', conversation });
  await dodo(100);
  assert.deepEqual(await readdir(dossierMcp), [`mcp-${c.recus.at(-1).conversation}.json`]);
  await serveur.fermer();
  assert.deepEqual(await readdir(dossierMcp), []);
});

/** Requête brute avec en-têtes libres. @param {number} port @param {string} chemin @param {Record<string,string>} headers */
function brut(port, chemin, headers) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method: 'GET', path: chemin,
      headers: { Host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      let t = '';
      res.setEncoding('utf8');
      res.on('data', (m) => { t += m; });
      res.on('end', () => resolve({ statut: res.statusCode ?? 0, headers: res.headers, corps: t }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('cookie du jeton : posé par GET /?jeton=, accepté pour les fichiers de la page et le WebSocket seulement', async () => {
  const page = await mkdtemp(join(tmpdir(), 'me-page-'));
  await writeFile(join(page, 'app.js'), 'export const x = 1;\n', 'utf8');
  await writeFile(join(page, 'index.html'), '<!doctype html><title>t</title>', 'utf8');
  const s = await demarrerServeur({ port: 0, executable: process.execPath, argsAvant: [FAUX], ouvrirNavigateur: false, dossierPage: page });
  try {
    const r = /** @type {any} */ (await brut(s.port, `/?jeton=${s.jeton}`, {}));
    assert.equal(r.statut, 200);
    const cookie = String(r.headers['set-cookie']?.[0] ?? '');
    assert.match(cookie, new RegExp(`^mon_editeur_jeton=${s.jeton};`));
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
    assert.match(cookie, /Path=\//);
    assert.doesNotMatch(cookie, /Secure/);

    const bon = `autre=1; mon_editeur_jeton=${s.jeton}; theme=sombre`;
    const avec = /** @type {any} */ (await brut(s.port, '/app.js', { Cookie: bon }));
    assert.equal(avec.statut, 200);
    assert.match(String(avec.headers['content-type']), /text\/javascript; charset=utf-8/);
    assert.equal((/** @type {any} */ (await brut(s.port, '/app.js', {}))).statut, 401);
    assert.equal((/** @type {any} */ (await brut(s.port, '/app.js', { Cookie: `mon_editeur_jeton=${'0'.repeat(64)}` }))).statut, 401);
    assert.equal((/** @type {any} */ (await brut(s.port, '/api/projets', { Cookie: bon }))).statut, 401);
    assert.equal((/** @type {any} */ (await brut(s.port, '/app.js', { Cookie: bon, Host: 'evil.com' }))).statut, 403);

    const ouvrirWs = (/** @type {string} */ origin) => {
      const ws = new WebSocket(`ws://127.0.0.1:${s.port}/ws`, { headers: { Origin: origin, Cookie: bon } });
      clients.push(ws);
      return new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
    };
    await ouvrirWs(`http://127.0.0.1:${s.port}`);
    await assert.rejects(ouvrirWs('http://evil.com'));
  } finally {
    await s.fermer();
    await rm(page, { recursive: true, force: true });
  }
});

test('pages servies avec une politique CSP stricte, polices en font/woff2, aucun script en ligne dans index.html', async () => {
  const page = await mkdtemp(join(tmpdir(), 'me-page-'));
  await writeFile(join(page, 'index.html'), '<!doctype html><title>t</title>', 'utf8');
  await writeFile(join(page, 'a.woff2'), 'x', 'utf8');
  await writeFile(join(page, 'app.js'), '', 'utf8');
  const s = await demarrerServeur({ port: 0, executable: process.execPath, argsAvant: [FAUX], ouvrirNavigateur: false, dossierPage: page });
  try {
    const r = /** @type {any} */ (await brut(s.port, `/?jeton=${s.jeton}`, {}));
    const csp = String(r.headers['content-security-policy']);
    for (const d of ["default-src 'self'", "script-src 'self'", "object-src 'none'", "base-uri 'none'",
      "frame-ancestors 'none'", 'connect-src \'self\' ws://127.0.0.1:* ws://localhost:*', 'img-src \'self\' data: blob:']) {
      assert.ok(csp.includes(d), d);
    }
    assert.doesNotMatch(csp, /script-src[^;]*unsafe/);
    const cookie = `mon_editeur_jeton=${s.jeton}`;
    const police = /** @type {any} */ (await brut(s.port, '/a.woff2', { Cookie: cookie }));
    assert.equal(police.headers['content-type'], 'font/woff2');
    const js = /** @type {any} */ (await brut(s.port, '/app.js', { Cookie: cookie }));
    assert.equal(js.headers['content-security-policy'], undefined, 'CSP sur les documents seulement');
  } finally {
    await s.fermer();
    await rm(page, { recursive: true, force: true });
  }
  // La vraie page : aucun <script> sans src, aucun gestionnaire on…= en ligne.
  const html = await readFile(fileURLToPath(new URL('../page/index.html', import.meta.url)), 'utf8');
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i);
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
});

// ───────── Autorisations souples (30/12/2026) : commandes sûres, règles « Toujours pour ce projet » ─────────

test('commande sûre : allow sans carte, événement autorisation-auto diffusé', async () => {
  const { c1, conversation } = await conversationAvecUnTour();
  const n = c1.recus.length;
  const r = await api('POST', '/interne/autoriser',
    { conversation, outil: 'Bash', entree: { command: 'npm test' }, idOutil: 'toolu_auto' }, { bearer: true });
  assert.deepEqual(r.corps, { behavior: 'allow', updatedInput: { command: 'npm test' } });
  const e = await c1.attendre((m) => m.type === 'evenement' && m.evenement.type === 'autorisation-auto', n);
  assert.deepEqual(e.evenement, { type: 'autorisation-auto', idOutil: 'toolu_auto', outil: 'Bash', raison: 'tests' });
  assert.equal(c1.recus.slice(n).filter((m) => m.type === 'demande').length, 0);
});

test('réglage « Lancer les tests » coupé par l’API → carte', async () => {
  const reglage = await api('POST', '/api/autorisations/reglages', { testsSansDemander: false }, { bearer: true });
  assert.deepEqual(reglage.corps.reglages, { lectureSansDemander: true, testsSansDemander: false, rechercheSansDemander: true, pagesWebSansDemander: false });
  const { c1, conversation } = await conversationAvecUnTour();
  const n = c1.recus.length;
  const reponse = api('POST', '/interne/autoriser', { conversation, outil: 'Bash', entree: { command: 'npm test' } }, { bearer: true });
  const d = await c1.attendre((m) => m.type === 'demande', n);
  assert.equal(d.demande.niveau, 'sur');
  c1.envoyer({ type: 'autoriser', conversation, id: d.demande.id, choix: 'non' });
  assert.equal((await reponse).corps.behavior, 'deny');
});

test('« Toujours pour ce projet » par la carte : règle listée, nouvelle conversation sans carte, retrait par DELETE', async () => {
  const { c1, conversation } = await conversationAvecUnTour();
  const n = c1.recus.length;
  const entree = { command: 'node -e "console.log(1)"' };
  const reponse = api('POST', '/interne/autoriser', { conversation, outil: 'Bash', entree }, { bearer: true });
  const d = await c1.attendre((m) => m.type === 'demande', n);
  assert.equal(d.demande.memorisable, true);
  c1.envoyer({ type: 'autoriser', conversation, id: d.demande.id, choix: 'projet' });
  assert.equal((await reponse).corps.behavior, 'allow');
  const q = `/api/regles?projet=${encodeURIComponent(projet)}`;
  let liste;
  for (let i = 0; i < 150; i++) { liste = await api('GET', q, undefined, { bearer: true }); if (liste.corps.regles.length) break; await dodo(20); }
  assert.equal(liste?.statut, 200);
  assert.deepEqual(liste?.corps.regles.map((/** @type {any} */ r) => [r.outil, r.motif]), [['Bash', entree.command]]);

  // Nouvelle conversation du même projet : plus de carte.
  const c2 = client();
  await c2.ouvert;
  c2.envoyer({ type: 'ouvrir', projet });
  const o2 = await c2.attendre((m) => m.type === 'ouverte');
  const r2 = await api('POST', '/interne/autoriser', { conversation: o2.conversation, outil: 'Bash', entree }, { bearer: true });
  assert.equal(r2.corps.behavior, 'allow');
  const auto = await c2.attendre((m) => m.type === 'evenement' && m.evenement.type === 'autorisation-auto');
  assert.equal(auto.evenement.raison, 'regle-projet');

  const sansJeton = await api('DELETE', `${q}&tout=1`, undefined, { jeton: null });
  assert.equal(sansJeton.statut, 401);
  const retrait = await api('DELETE', `${q}&outil=Bash&motif=${encodeURIComponent(entree.command)}`, undefined, { bearer: true });
  assert.deepEqual(retrait.corps.regles, []);
});

test('règles : jeton exigé, projet inconnu refusé, aucune création par requête libre', async () => {
  const q = `/api/regles?projet=${encodeURIComponent(projet)}`;
  assert.equal((await api('GET', q, undefined, { jeton: null })).statut, 401);
  assert.equal((await api('GET', '/api/regles?projet=C%3A%5Cinconnu', undefined, { bearer: true })).statut, 400);
  assert.equal((await api('POST', q, { outil: 'Bash', motif: 'rm -rf x' }, { bearer: true })).statut, 404);
  assert.equal((await api('PUT', q, { outil: 'Bash', motif: 'x' }, { bearer: true })).statut, 404);
  assert.equal((await api('DELETE', q, undefined, { bearer: true })).statut, 400, 'règle manquante');
  assert.equal((await api('POST', '/api/autorisations/reglages', { testsSansDemander: false }, { jeton: null })).statut, 401);
  const r = await api('GET', q, undefined, { bearer: true });
  assert.deepEqual(r.corps.regles, []);
  assert.deepEqual(r.corps.reglages, { lectureSansDemander: true, testsSansDemander: true, rechercheSansDemander: true, pagesWebSansDemander: false });
});

test('carte « attention » : le choix projet est ignoré, la demande attend toujours', async () => {
  const { c1, conversation } = await conversationAvecUnTour();
  const n = c1.recus.length;
  const reponse = api('POST', '/interne/autoriser', { conversation, outil: 'PowerShell', entree: { command: 'Remove-Item x' } }, { bearer: true });
  const d = await c1.attendre((m) => m.type === 'demande', n);
  assert.equal(d.demande.niveau, 'attention');
  assert.equal(d.demande.memorisable, false);
  c1.envoyer({ type: 'autoriser', conversation, id: d.demande.id, choix: 'projet' });
  await dodo(100);
  assert.equal(serveur.conversations.trouver(conversation)?.autorisations.enAttente().length, 1);
  c1.envoyer({ type: 'autoriser', conversation, id: d.demande.id, choix: 'non' });
  assert.equal((await reponse).corps.behavior, 'deny');
  const r = await api('GET', `/api/regles?projet=${encodeURIComponent(projet)}`, undefined, { bearer: true });
  assert.deepEqual(r.corps.regles, []);
});

test('script de test modifié par Claude dans la conversation → npm test redemande, avec la note', async () => {
  process.env.FAUX_FIXTURE = join(donnees, 'edition.jsonl');
  const ligne = (/** @type {any} */ o) => JSON.stringify(o);
  await writeFile(process.env.FAUX_FIXTURE, [
    ligne({ type: 'system', subtype: 'init', session_id: SID }),
    ligne({ type: 'assistant', session_id: SID, message: { role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_e', name: 'Edit', input: { file_path: join(projet, 'package.json'), old_string: 'a', new_string: 'b' } }] } }),
    ligne({ type: 'result', subtype: 'success', is_error: false, session_id: SID, result: 'ok' }),
  ].join('\n') + '\n');
  const { c1, conversation } = await conversationAvecUnTour();
  const n = c1.recus.length;
  const reponse = api('POST', '/interne/autoriser', { conversation, outil: 'Bash', entree: { command: 'npm test' } }, { bearer: true });
  const d = await c1.attendre((m) => m.type === 'demande', n);
  assert.match(d.demande.note, /package\.json/);
  c1.envoyer({ type: 'autoriser', conversation, id: d.demande.id, choix: 'non' });
  assert.equal((await reponse).corps.behavior, 'deny');
});

test('Claude Code absent : /api/claude l’annonce et un message reçoit l’explication, sans plantage', async () => {
  await serveur.fermer();
  let appels = 0;
  /** @type {any} */
  let trouve = null;
  serveur = await demarrerServeur({ port: 0, ouvrirNavigateur: false, trouverClaude: async () => { appels++; return trouve; } });
  const r = await api('GET', '/api/claude');
  assert.equal(r.statut, 200);
  assert.equal(r.corps.trouve, false);
  assert.match(r.corps.message, /winget install Anthropic\.ClaudeCode/);
  assert.match(r.corps.aide, /^https:\/\//);
  const c1 = client();
  await c1.ouvert;
  c1.envoyer({ type: 'ouvrir', projet });
  const ouverte = await c1.attendre((m) => m.type === 'ouverte');
  c1.envoyer({ type: 'envoyer', conversation: ouverte.conversation, texte: 'bonjour', pieces: [] });
  const erreur = await c1.attendre((m) => m.type === 'erreur');
  assert.match(erreur.message, /n’est pas installé/);
  // Installé pendant que FORGE tourne : trouvé au message suivant, puis gardé.
  trouve = { executable: process.execPath, argsAvant: [FAUX], source: 'test' };
  const depuis = c1.recus.length;
  c1.envoyer({ type: 'envoyer', conversation: ouverte.conversation, texte: 'encore', pieces: [] });
  await c1.attendre((m) => m.type === 'evenement' && m.evenement.type === 'fin', depuis);
  const avant = appels;
  assert.equal((await api('GET', '/api/claude')).corps.trouve, true);
  assert.equal(appels, avant);
});
