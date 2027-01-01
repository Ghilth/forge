// Captures d'écran de la documentation (docs/images/), sans toucher aux vraies données ni appeler Claude :
// dossier de données et « accueil » Claude temporaires, projet de démonstration « mon-site », faux Claude
// (claude-demo.mjs), Microsoft Edge sans fenêtre piloté par le protocole DevTools.
//   node scripts/captures/captures.mjs [dossier de sortie = docs/images]

import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const ici = fileURLToPath(new URL('.', import.meta.url));
const sortie = resolve(process.argv[2] ?? join(ici, '..', '..', 'docs', 'images'));
const EDGE = [
  join(process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  join(process.env.ProgramFiles ?? 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].find((p) => existsSync(p));
if (!EDGE) { console.error('Microsoft Edge introuvable.'); process.exit(1); }
const LARGEUR = 1440;
const HAUTEUR = 900;
const dodo = (/** @type {number} */ ms) => new Promise((ok) => setTimeout(ok, ms));

// Tout dans un dossier temporaire : jamais %APPDATA%\mon-editeur ni le vrai dossier .claude.
const tmp = await mkdtemp(join(tmpdir(), 'forge-captures-'));
process.env.MON_EDITEUR_DONNEES = join(tmp, 'donnees');
process.env.MON_EDITEUR_CLAUDE_HOME = join(tmp, 'accueil');
await mkdir(process.env.MON_EDITEUR_DONNEES, { recursive: true });
// Le projet s'affiche avec son chemin : un lecteur virtuel (subst) cache le nom d'utilisateur du dossier temporaire.
const lecteur = 'PQRSTUVWXYZ'.split('').find((l) => !existsSync(`${l}:\\`));
if (!lecteur) throw new Error('Aucune lettre de lecteur libre pour subst');
await mkdir(join(tmp, 'Projets'), { recursive: true });
execFileSync('subst', [`${lecteur}:`, tmp]);
const projet = `${lecteur}:\\Projets\\mon-site`;
const FICHIERS = {
  'README.md': '# Mon site\n', 'package.json': '{ "name": "mon-site", "scripts": { "test": "node --test" } }\n',
  'index.html': '<!doctype html>\n', 'contact.html': '<!doctype html>\n', 'css/style.css': 'body {}\n', 'css/theme.css': ':root {}\n',
  'js/app.js': 'export function demarrer() {}\n', 'js/menu.js': '\n', 'js/galerie.js': '\n', 'images/logo.svg': '<svg/>\n',
  'images/photo-1.jpg': 'x', 'images/photo-2.jpg': 'x', 'tests/app.test.js': '\n', 'tests/menu.test.js': '\n',
};
for (const [nom, contenu] of Object.entries(FICHIERS)) {
  await mkdir(join(projet, nom, '..'), { recursive: true });
  await writeFile(join(projet, nom), contenu);
}

const { demarrerServeur } = await import('../../serveur/index.js');
const serveur = await demarrerServeur({ port: 0, executable: process.execPath, argsAvant: [join(ici, 'claude-demo.mjs')], ouvrirNavigateur: false });
const PORT_CDP = 9400 + Math.floor(Math.random() * 400);
const edge = spawn(EDGE, [
  '--headless=new', `--remote-debugging-port=${PORT_CDP}`, `--user-data-dir=${join(tmp, 'profil')}`, '--no-first-run',
  `--window-size=${LARGEUR},${HAUTEUR}`, '--hide-scrollbars', '--force-device-scale-factor=1', 'about:blank',
], { stdio: 'ignore' });

/** @type {WebSocket} */ let ws;
let id = 0;
/** @type {Map<number, (r: any) => void>} */ const attentes = new Map();
/** @param {string} method @param {any} [params] @returns {Promise<any>} */
const cdp = (method, params = {}) => new Promise((ok) => { attentes.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
/** @param {string} expression */
const js = async (expression) => (await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;
/** @param {string} expression @param {number} [delai] */
async function attendreQue(expression, delai = 15000) {
  const fin = Date.now() + delai;
  while (Date.now() < fin) { if (await js(`Boolean(${expression})`)) return; await dodo(150); }
  throw new Error(`Délai dépassé : ${expression}`);
}
/** @param {string} params */
async function ouvrir(params) {
  await cdp('Page.navigate', { url: `http://127.0.0.1:${serveur.port}/?jeton=${serveur.jeton}&boot=0${params ? `&${params}` : ''}` });
  await dodo(600);
  await attendreQue("document.readyState === 'complete'");
  await dodo(1800); // polices, univers, animations d'entrée
}
/** @param {string} nom */
async function capturer(nom) {
  const r = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  const png = Buffer.from(r.result.data, 'base64');
  await writeFile(join(sortie, `${nom}.png`), png);
  console.log(`${nom}.png : ${Math.round(png.length / 1024)} Ko`);
}

try {
  let cible;
  for (let i = 0; i < 60 && !cible; i++) {
    await dodo(200);
    try { cible = (await (await fetch(`http://127.0.0.1:${PORT_CDP}/json/list`)).json()).find((/** @type {any} */ x) => x.type === 'page'); } catch { /* pas prêt */ }
  }
  if (!cible) throw new Error('Edge sans fenêtre ne répond pas');
  ws = new WebSocket(cible.webSocketDebuggerUrl);
  await new Promise((ok) => ws.once('open', ok));
  ws.on('message', (d) => { const m = JSON.parse(String(d)); attentes.get(m.id)?.(m); attentes.delete(m.id); });
  await cdp('Emulation.setDeviceMetricsOverride', { width: LARGEUR, height: HAUTEUR, deviceScaleFactor: 1, mobile: false });
  await mkdir(sortie, { recursive: true });

  // 1. Premier lancement : aucun projet, univers « Hologramme HUD ».
  await ouvrir('univers=hud');
  await capturer('accueil-premier-lancement');

  // 2. Le projet de démonstration, un message, et la carte d'autorisation qui attend.
  await writeFile(join(process.env.MON_EDITEUR_DONNEES, 'config.json'), JSON.stringify({ projets: [projet] }));
  await ouvrir('univers=hud');
  await attendreQue("document.getElementById('saisie') && !document.getElementById('saisie').disabled");
  await js(`(() => { const s = document.getElementById('saisie'); s.value = 'Ajoute un bouton « Retour en haut » sur la page d’accueil, lance les tests puis publie.'; s.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await dodo(300);
  await js("document.getElementById('envoyer').click()");
  await attendreQue("document.querySelector('[data-choix=\"une-fois\"]')");
  await dodo(1200);
  await capturer('conversation-autorisation');

  // 3. « Une fois » : la commande passe, le tour finit avec son rapport de mission.
  await js("document.querySelector('[data-choix=\"une-fois\"]').click()");
  await attendreQue("document.querySelector('details.rapport')");
  await dodo(1500);
  // Les bannières « trophée obtenu » (premier lancement : plusieurs à la suite) cacheraient le rapport.
  await js("(() => { const s = document.createElement('style'); s.textContent = '.banniere-trophee { display: none !important; }'; document.head.append(s); })()");
  await js("(() => { const r = [...document.querySelectorAll('details.rapport')].at(-1); r.open = true; r.scrollIntoView({ block: 'center' }); })()");
  await dodo(800);
  await capturer('rapport-de-mission');

  // 4. Même conversation dans l'univers « Sobre » (façon éditeur de code).
  await ouvrir('univers=sobre');
  await attendreQue("document.querySelector('details.rapport')");
  await dodo(800);
  await capturer('mode-sobre');

  // 5. Personnaliser (tiroir des réglages).
  await ouvrir('univers=hud&drawer=1');
  await dodo(800);
  await capturer('personnaliser');

  // 6. L'hologramme 3D du projet, en plein écran.
  await ouvrir('univers=hud&onglet=hologramme&holo=plein');
  await dodo(3000);
  await capturer('hologramme-3d');

  // 7. La même conversation dans d'autres univers, un peu plus petite (galerie du README, moins de 400 Ko chacune).
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1200, height: 750, deviceScaleFactor: 1, mobile: false });
  const SANS_BANNIERES = "(() => { const s = document.createElement('style'); s.textContent = '.banniere-trophee { display: none !important; }'; document.head.append(s); })()";
  for (const u of ['cyberpunk', 'synthwave', 'afrofutur', 'pixel', 'zen', 'cafe']) {
    await ouvrir(`univers=${u}`);
    await attendreQue("document.querySelector('details.rapport')");
    await js(SANS_BANNIERES);
    await dodo(1200);
    await capturer(`univers-${u}`);
  }
  await cdp('Emulation.setDeviceMetricsOverride', { width: LARGEUR, height: HAUTEUR, deviceScaleFactor: 1, mobile: false });

  // 8. Le panneau de musique « Que voulez-vous écouter ? ».
  await ouvrir('univers=synthwave&musique=1');
  await js(SANS_BANNIERES);
  await dodo(800);
  await capturer('musique');

  // 9. Personnaliser, à la hauteur du choix des univers rangés par famille, puis des couleurs.
  await ouvrir('univers=afrofutur&drawer=1&section=univers');
  await js(SANS_BANNIERES);
  await js(`document.querySelector('.famille-univers[aria-label="Science-fiction"] .famille-titre')?.scrollIntoView({ block: 'start' })`);
  await dodo(800);
  await capturer('personnaliser-univers');

  // 10. La salle des trophées après la mission de démonstration.
  await ouvrir('univers=hud&missions=trophees');
  await js(SANS_BANNIERES);
  await dodo(1200);
  await capturer('trophees');
} finally {
  try { ws?.close(); } catch { /* fermé */ }
  edge.kill();
  await dodo(800);
  await serveur.fermer();
  try { execFileSync('subst', [`${lecteur}:`, '/d']); } catch { /* déjà retiré */ }
  await rm(tmp, { recursive: true, force: true }).catch(() => {});
}
process.exit(0);
