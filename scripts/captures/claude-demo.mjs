// Faux Claude Code pour les captures d'écran (scripts/captures/captures.mjs) : aucun appel à Claude, aucune donnée
// personnelle. Il joue un tour écrit d'avance sur le projet de démonstration « mon-site » : lectures, recherche,
// modifications (avec leur diff), tests, puis une commande qui demande l'autorisation par la carte de FORGE
// (même chemin que le vrai serveur MCP : POST /interne/autoriser).

import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import http from 'node:http';
import { join } from 'node:path';

const SID = '0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d';
const argv = process.argv.slice(2);
const cwd = process.cwd();
const mcp = JSON.parse(readFileSync(argv[argv.indexOf('--mcp-config') + 1], 'utf8')).mcpServers.mon_editeur.env;
const ecrire = (/** @type {any} */ o) => process.stdout.write(JSON.stringify({ session_id: SID, ...o }) + '\n');
const dodo = (/** @type {number} */ ms) => new Promise((ok) => setTimeout(ok, ms));

/** @param {string} texte */
async function parler(texte) {
  for (const mot of texte.split(/(?<= )/)) {
    ecrire({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: mot } } });
    await dodo(12);
  }
  ecrire({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: texte }] } });
}

let n = 0;
/** @param {string} nom @param {any} entree @param {string} sortie @param {any} [resultat] */
async function outil(nom, entree, sortie, resultat) {
  const id = `toolu_demo_${++n}`;
  ecrire({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id, name: nom, input: entree }] } });
  await dodo(250);
  ecrire({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: sortie }] }, ...(resultat ? { tool_use_result: resultat } : {}) });
  await dodo(150);
  return id;
}

/** @param {string} nom @param {any} entree @param {string} id @returns {Promise<any>} */
function autoriser(nom, entree, id) {
  return new Promise((ok) => {
    const corps = Buffer.from(JSON.stringify({ conversation: mcp.MON_EDITEUR_CONVERSATION, outil: nom, entree, idOutil: id }));
    const req = http.request(`${mcp.MON_EDITEUR_URL}/interne/autoriser`, {
      method: 'POST', timeout: 0,
      headers: { 'content-type': 'application/json', 'content-length': corps.length, authorization: `Bearer ${mcp.MON_EDITEUR_JETON}` },
    }, (res) => { let t = ''; res.on('data', (m) => { t += m; }); res.on('end', () => { try { ok(JSON.parse(t)); } catch { ok({ behavior: 'deny' }); } }); });
    req.on('error', () => ok({ behavior: 'deny' }));
    req.end(corps);
  });
}

async function tour() {
  ecrire({ type: 'system', subtype: 'init', cwd });
  await parler('Je regarde d’abord la page d’accueil et son script.');
  await outil('Read', { file_path: join(cwd, 'index.html') }, '<!doctype html>\n<html lang="fr">…</html>');
  await outil('Read', { file_path: join(cwd, 'js', 'app.js') }, 'export function demarrer() { … }');
  await outil('Grep', { pattern: 'footer', path: cwd }, 'index.html:42:  <footer class="pied">');
  await outil('Edit', { file_path: join(cwd, 'index.html'), old_string: '  <footer class="pied">', new_string: '…' }, 'Fichier modifié.', {
    filePath: join(cwd, 'index.html'),
    structuredPatch: [{ oldStart: 40, oldLines: 3, newStart: 40, newLines: 6, lines: [
      '   </main>', '+  <button id="haut" class="retour-haut" aria-label="Retour en haut" hidden>', '+    ↑', '+  </button>',
      '   <footer class="pied">', '     <p>© Mon site</p>'] }],
  });
  await outil('Edit', { file_path: join(cwd, 'js', 'app.js'), old_string: 'x', new_string: 'y' }, 'Fichier modifié.', {
    filePath: join(cwd, 'js', 'app.js'),
    structuredPatch: [{ oldStart: 12, oldLines: 1, newStart: 12, newLines: 6, lines: [
      ' export function demarrer() {', '+  const haut = document.getElementById(\'haut\');',
      '+  addEventListener(\'scroll\', () => { haut.hidden = scrollY < 400; });',
      '+  haut.addEventListener(\'click\', () => scrollTo({ top: 0, behavior: \'smooth\' }));'] }],
  });
  await outil('Bash', { command: 'npm test', description: 'Lancer les tests' },
    '> mon-site@1.0.0 test\n> node --test\n\n# tests 8\n# suites 0\n# pass 8\n# fail 0\n# cancelled 0\n# skipped 0');
  await parler('Les 8 tests passent. Je voudrais maintenant publier la modification sur GitHub : j’ai besoin de votre accord.');
  const id = `toolu_demo_${++n}`;
  const commande = { command: 'git push origin main', description: 'Publier la modification sur GitHub' };
  ecrire({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id, name: 'Bash', input: commande }] } });
  const decision = await autoriser('Bash', commande, id);
  const accorde = decision?.behavior === 'allow';
  ecrire({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, is_error: !accorde,
    content: accorde ? 'To github.com:utilisateur/mon-site.git\n   3f2a1b0..8c4d9e2  main -> main' : 'Refusé par l’utilisateur' }] } });
  await dodo(150);
  await parler(accorde
    ? 'C’est fait : le bouton « Retour en haut » apparaît dès qu’on descend dans la page, et la modification est publiée.'
    : 'D’accord, je ne publie rien. La modification reste sur votre ordinateur.');
  ecrire({ type: 'result', subtype: 'success', is_error: false, result: 'ok', total_cost_usd: 0.04 });
}

let enCours = Promise.resolve();
const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (ligne) => { if (ligne.trim()) enCours = enCours.then(tour); });
rl.on('close', () => enCours.then(() => process.exit(0)));
