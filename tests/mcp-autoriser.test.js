// @ts-check
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const SCRIPT = fileURLToPath(new URL('../serveur/mcp-autoriser.js', import.meta.url));
const nettoyage = [];
afterEach(async () => {
  for (const f of nettoyage.splice(0)) await f();
});

async function serveurTest(reponse, delai = 0) {
  const recus = [];
  const srv = http.createServer((req, res) => {
    const morceaux = [];
    req.on('data', (c) => morceaux.push(c));
    req.on('end', () => {
      const corps = JSON.parse(Buffer.concat(morceaux).toString('utf8'));
      recus.push({ url: req.url, auth: req.headers.authorization, corps, entetes: req.headers });
      setTimeout(() => {
        res.setHeader('content-type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(reponse(corps)));
      }, delai);
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  let ferme = false;
  const fermer = () => ferme ? Promise.resolve() : new Promise((r) => { ferme = true; srv.closeAllConnections(); srv.close(r); });
  nettoyage.push(fermer);
  return { port: /** @type {any} */ (srv.address()).port, recus, fermer };
}

function lancer(port) {
  const enfant = spawn(process.execPath, [SCRIPT], {
    env: { ...process.env, MON_EDITEUR_URL: `http://127.0.0.1:${port}`, MON_EDITEUR_JETON: 'jeton-x', MON_EDITEUR_CONVERSATION: 'conv-1' },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  nettoyage.push(async () => { enfant.kill(); });
  enfant.stdout.setEncoding('utf8');
  let tampon = '';
  const attentes = new Map();
  const recus = new Map();
  enfant.stdout.on('data', (d) => {
    tampon += d;
    let i;
    while ((i = tampon.indexOf('\n')) >= 0) {
      const ligne = tampon.slice(0, i); tampon = tampon.slice(i + 1);
      const m = JSON.parse(ligne); // lève si stdout contient autre chose que du JSON
      recus.set(m.id, m);
      attentes.get(m.id)?.(m);
    }
  });
  const envoyer = (m) => enfant.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
  const reponse = (id) => recus.has(id) ? Promise.resolve(recus.get(id)) : new Promise((r) => attentes.set(id, r));
  return { envoyer, reponse };
}

test('sonde, initialize, tools/list', async () => {
  const { port } = await serveurTest(() => ({}));
  const c = lancer(port);
  c.envoyer({ id: 'server-discover-probe-1', method: 'server/discover', params: {} });
  assert.equal((await c.reponse('server-discover-probe-1')).error.code, -32601);
  c.envoyer({ id: 0, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 't' } } });
  const init = await c.reponse(0);
  assert.equal(init.result.protocolVersion, '2025-11-25');
  assert.deepEqual(init.result.capabilities, { tools: {} });
  assert.equal(init.result.serverInfo.name, 'mon_editeur');
  c.envoyer({ method: 'notifications/initialized' });
  c.envoyer({ id: 1, method: 'tools/list' });
  const liste = await c.reponse(1);
  assert.equal(liste.result.tools[0].name, 'autoriser');
  assert.deepEqual(liste.result.tools[0].inputSchema.required, ['tool_name', 'input']);
  c.envoyer({ id: 3, method: 'ping' });
  const ping = await c.reponse(3);
  assert.deepEqual(ping.result, {});
  assert.equal(ping.error, undefined);
  c.envoyer({ id: 2, method: 'inconnue' });
  assert.equal((await c.reponse(2)).error.code, -32601);
});

test('tools/call relayé au serveur avec jeton et corps', async () => {
  const decision = { behavior: 'allow', updatedInput: { command: 'dir' } };
  const s = await serveurTest(() => decision);
  const c = lancer(s.port);
  c.envoyer({ id: 5, method: 'tools/call', params: { name: 'autoriser', arguments: { tool_name: 'Bash', input: { command: 'dir é' }, tool_use_id: 'toolu_1' } } });
  const r = await c.reponse(5);
  assert.deepEqual(JSON.parse(r.result.content[0].text), decision);
  assert.equal(r.result.structuredContent, undefined);
  assert.equal(s.recus[0].url, '/interne/autoriser');
  assert.equal(s.recus[0].auth, 'Bearer jeton-x');
  assert.deepEqual(s.recus[0].corps, { conversation: 'conv-1', outil: 'Bash', entree: { command: 'dir é' }, idOutil: 'toolu_1' });
});

test('plusieurs appels simultanés appariés par id', async () => {
  const s = await serveurTest((b) => ({ behavior: 'deny', message: b.outil }));
  const c = lancer(s.port);
  c.envoyer({ id: 7, method: 'tools/call', params: { name: 'autoriser', arguments: { tool_name: 'A', input: {} } } });
  c.envoyer({ id: 8, method: 'tools/call', params: { name: 'autoriser', arguments: { tool_name: 'B', input: {} } } });
  assert.equal(JSON.parse((await c.reponse(8)).result.content[0].text).message, 'B');
  assert.equal(JSON.parse((await c.reponse(7)).result.content[0].text).message, 'A');
});

test('serveur arrêté : deny FORGE injoignable', async () => {
  const s = await serveurTest(() => ({}));
  await s.fermer();
  const c = lancer(s.port);
  c.envoyer({ id: 9, method: 'tools/call', params: { name: 'autoriser', arguments: { tool_name: 'Bash', input: {} } } });
  const r = await c.reponse(9);
  assert.deepEqual(JSON.parse(r.result.content[0].text), { behavior: 'deny', message: 'FORGE injoignable' });
});

test('tools/call : requête node:http sans délai (pas fetch/undici et son délai de 300 s), longue attente tenue', async () => {
  const decision = { behavior: 'deny', message: 'plus tard' };
  const s = await serveurTest(() => decision, 1500);
  const c = lancer(s.port);
  c.envoyer({ id: 11, method: 'tools/call', params: { name: 'autoriser', arguments: { tool_name: 'Bash', input: {} } } });
  const r = await c.reponse(11);
  assert.deepEqual(JSON.parse(r.result.content[0].text), decision);
  // undici (fetch) envoie toujours sec-fetch-mode et un user-agent ; node:http n'en envoie aucun.
  assert.equal(s.recus[0].entetes['sec-fetch-mode'], undefined);
  assert.equal(s.recus[0].entetes['user-agent'], undefined);
  const source = readFileSync(SCRIPT, 'utf8');
  assert.doesNotMatch(source, /\bfetch\(/);
  assert.match(source, /setTimeout\(0\)/);
});
