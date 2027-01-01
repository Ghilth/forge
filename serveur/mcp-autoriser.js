// @ts-check
// Serveur MCP stdio lancé par claude.exe : relaie les demandes d'autorisation à FORGE.
// stdout ne porte que du JSON-RPC ; tout journal va sur stderr.

import { createInterface } from 'node:readline';
import http from 'node:http';

const URL_BASE = process.env.MON_EDITEUR_URL ?? '';
const JETON = process.env.MON_EDITEUR_JETON ?? '';
const CONVERSATION = process.env.MON_EDITEUR_CONVERSATION ?? '';

const OUTIL = {
  name: 'autoriser',
  description: "Demande à l'utilisateur d'autoriser une action de Claude.",
  inputSchema: {
    type: 'object',
    properties: {
      tool_name: { type: 'string' },
      input: { type: 'object' },
      tool_use_id: { type: 'string' },
    },
    required: ['tool_name', 'input'],
  },
};

/** @param {any} m */
function envoyer(m) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
}

/**
 * POST JSON par `node:http`, SANS délai de réponse : l'utilisateur peut mettre des heures à répondre.
 * (`fetch`/undici coupe au bout de 300 s d'attente des en-têtes : la demande devenait « refusée » en silence.)
 * @param {string} url @param {any} corps @returns {Promise<any>}
 */
function posterSansDelai(url, corps) {
  return new Promise((ok, ko) => {
    const donnees = Buffer.from(JSON.stringify(corps), 'utf8');
    const req = http.request(url, {
      method: 'POST',
      agent: false,
      timeout: 0,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'content-length': donnees.length,
        authorization: `Bearer ${JETON}`,
      },
    }, (res) => {
      /** @type {Buffer[]} */
      const morceaux = [];
      res.on('data', (/** @type {Buffer} */ m) => morceaux.push(m));
      res.on('end', () => {
        if (res.statusCode !== 200) { ko(new Error(`HTTP ${res.statusCode}`)); return; }
        try { ok(JSON.parse(Buffer.concat(morceaux).toString('utf8'))); } catch { ko(new Error('réponse illisible')); }
      });
      res.on('error', ko);
    });
    req.setTimeout(0);
    req.on('error', ko);
    req.end(donnees);
  });
}

/** @param {any} args */
async function demanderAuServeur(args) {
  try {
    const d = await posterSansDelai(`${URL_BASE}/interne/autoriser`, {
      conversation: CONVERSATION,
      outil: args?.tool_name,
      entree: args?.input,
      idOutil: args?.tool_use_id,
    });
    if (d?.behavior !== 'allow' && d?.behavior !== 'deny') throw new Error('réponse inattendue');
    return d;
  } catch (e) {
    console.error('[mcp-autoriser]', e instanceof Error ? e.message : e);
    return { behavior: 'deny', message: 'FORGE injoignable' };
  }
}

/** @param {any} msg */
async function traiter(msg) {
  const { id, method, params } = msg;
  const aId = id !== undefined && id !== null;
  if (!aId) return; // notification : ignorée
  if (method === 'initialize') {
    envoyer({ id, result: {
      protocolVersion: params?.protocolVersion ?? '2025-11-25',
      capabilities: { tools: {} },
      serverInfo: { name: 'mon_editeur', version: '1.0.0' },
    } });
  } else if (method === 'ping') {
    envoyer({ id, result: {} }); // MCP : ping → résultat vide
  } else if (method === 'tools/list') {
    envoyer({ id, result: { tools: [OUTIL] } });
  } else if (method === 'tools/call') {
    const decision = await demanderAuServeur(params?.arguments);
    envoyer({ id, result: { content: [{ type: 'text', text: JSON.stringify(decision) }] } });
  } else {
    envoyer({ id, error: { code: -32601, message: 'Méthode inconnue' } });
  }
}

const lecteur = createInterface({ input: process.stdin, crlfDelay: Infinity });
lecteur.on('line', (ligne) => {
  if (!ligne.trim()) return;
  let msg;
  try { msg = JSON.parse(ligne); } catch { console.error('[mcp-autoriser] ligne non JSON ignorée'); return; }
  if (!msg || typeof msg !== 'object') return;
  traiter(msg).catch((e) => console.error('[mcp-autoriser]', e));
});
lecteur.on('close', () => process.exit(0));
