// Banc d'essai de la voix locale, sans micro : Edge (sans fenêtre) lit un WAV comme s'il venait du micro
// (--use-file-for-fake-audio-capture), la VRAIE chaîne tourne (AudioWorklet → worker Vosk → automate), et ce
// script relève transcriptions, éveils, latences et CPU d'Edge (tous ses processus).
//   node scripts/banc-voix.mjs <modele.zip> <scenario.wav> [secondes=50]
// scenario.json (minutage, écrit par scripts/banc-voix/composer-wav.mjs) doit être à côté du WAV.

import { mkdtemp, cp, copyFile, mkdir, rm, readFile } from 'node:fs/promises';
import { tmpdir, cpus } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { demarrerServeur } from '../serveur/index.js';

const [zip, wav, secondesTexte] = process.argv.slice(2);
if (!zip || !wav) { console.error('Usage : node scripts/banc-voix.mjs <modele.zip> <scenario.wav> [secondes]'); process.exit(1); }
const SECONDES = Number(secondesTexte ?? 50);
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT_CDP = 9333;
const ici = fileURLToPath(new URL('.', import.meta.url));
const attendre = (/** @type {number} */ ms) => new Promise((ok) => setTimeout(ok, ms));

const tmp = await mkdtemp(join(tmpdir(), 'forge-banc-'));
const page = join(tmp, 'page');
await cp(join(ici, '..', 'page'), page, { recursive: true });
await copyFile(join(ici, 'banc-voix', 'banc.html'), join(page, 'index.html'));
await copyFile(join(ici, 'banc-voix', 'banc.js'), join(page, 'banc.js'));
const modeles = join(tmp, 'modeles');
await mkdir(modeles);
await copyFile(zip, join(modeles, 'vosk-model-small-fr-0.22.zip'));
process.env.MON_EDITEUR_DONNEES = join(tmp, 'donnees');
const serveur = await demarrerServeur({ port: 0, dossierPage: page, modeleVocal: { dossier: modeles } });
const profil = join(tmp, 'profil');

const edge = spawn(EDGE, [
  '--headless=new', `--remote-debugging-port=${PORT_CDP}`, `--user-data-dir=${profil}`, '--no-first-run',
  '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`,
  '--autoplay-policy=no-user-gesture-required', 'about:blank',
], { stdio: 'ignore' });

/** CPU d'Edge (tous les processus du profil du banc) : secondes cumulées. */
function cpuEdge() {
  return new Promise((ok) => {
    const ps = spawn('powershell', ['-NoProfile', '-Command',
      `(Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like '*forge-banc-*' } | ForEach-Object { $_.KernelModeTime + $_.UserModeTime } | Measure-Object -Sum).Sum`]);
    let s = '';
    ps.stdout.on('data', (d) => { s += d; });
    ps.on('close', () => ok(Number(s.trim() || 0) / 1e7));
  });
}

/** @type {any[]} */ const journal = [];
try {
  let cible;
  for (let i = 0; i < 50 && !cible; i++) {
    await attendre(200);
    try { cible = (await (await fetch(`http://127.0.0.1:${PORT_CDP}/json/list`)).json()).find((/** @type {any} */ x) => x.type === 'page'); } catch { /* pas prêt */ }
  }
  if (!cible) throw new Error('Edge sans fenêtre ne répond pas');
  const ws = new WebSocket(cible.webSocketDebuggerUrl);
  await new Promise((ok) => ws.once('open', ok));
  let id = 0;
  const envoyer = (/** @type {string} */ method, /** @type {any} */ params = {}) => ws.send(JSON.stringify({ id: ++id, method, params }));
  ws.on('message', (d) => {
    const m = JSON.parse(String(d));
    if (m.method === 'Runtime.consoleAPICalled') {
      const texte = m.params.args.map((/** @type {any} */ a) => a.value ?? a.description).join(' ');
      try { journal.push(JSON.parse(texte)); } catch { journal.push({ texte }); }
    }
    if (m.method === 'Runtime.exceptionThrown') journal.push({ exception: m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text });
    if (m.method === 'Log.entryAdded') journal.push({ log: m.params.entry.text });
  });
  envoyer('Runtime.enable'); envoyer('Log.enable');
  envoyer('Page.navigate', { url: `http://127.0.0.1:${serveur.port}/?jeton=${serveur.jeton}${process.env.BANC_BASE ? '&base=1' : ''}${process.env.BANC_NIVEAU ? `&niveau=${process.env.BANC_NIVEAU}` : ''}` });
  /** @type {{t: number, cpu: number}[]} */ const mesures = [];
  const debut = Date.now();
  while (Date.now() - debut < SECONDES * 1000) {
    mesures.push({ t: Date.now(), cpu: await cpuEdge() });
    await attendre(1500);
  }
  ws.close();
  const scenario = JSON.parse(await readFile(wav.replace(/\.wav$/, '.json'), 'utf8'));
  const premier = journal.find((x) => x.micro);
  const pret = journal.find((x) => x.pret);
  console.log(`Modèle chargé et micro ouvert après ${pret?.t ?? '?'} ms ; premier son à ${premier?.t ?? '?'} ms (page).`);
  for (const x of journal) {
    if (x.action && x.action.type !== 'partiel') console.log(`${String(x.t).padStart(6)} ms  ${JSON.stringify(x.action)}`);
    else if (x.reco?.final) console.log(`${String(x.t).padStart(6)} ms  [${x.reco.nom}] final « ${x.reco.final.text ?? ''} »`);
    else if (x.erreur || x.exception || (x.log && !x.log.includes(' -> ')) || x.texte) console.log(`${String(x.t ?? '').padStart(6)}     ${JSON.stringify(x)}`);
  }
  console.log('Minutage du WAV (s, depuis le premier son) :', JSON.stringify(scenario.minutage));
  if (scenario.minutage.some((/** @type {any} */ m) => m.attendu)) {
    const reveils = journal.filter((x) => x.action?.type === 'etat' && x.action.etat === 'ecoute').map((x) => (x.t - (premier?.t ?? 0)) / 1000);
    const phraseDe = (/** @type {number} */ s) => scenario.minutage.find((/** @type {any} */ m) => s >= m.debut - 0.2 && s <= m.fin + 2.5)?.phrase ?? 'silence';
    const faux = reveils.filter((s) => scenario.minutage.find((/** @type {any} */ m) => m.phrase === phraseDe(s))?.attendu !== 'reveil');
    const attendus = scenario.minutage.filter((/** @type {any} */ m) => m.attendu === 'reveil');
    const vus = attendus.filter((/** @type {any} */ m) => reveils.some((s) => phraseDe(s) === m.phrase && s >= m.debut - 0.2));
    console.log(`Faux réveils : ${faux.length} (${faux.map((s) => `${phraseDe(s)} à ${s.toFixed(1)} s`).join(', ') || 'aucun'}) ; réveils attendus : ${vus.length}/${attendus.length}`);
  }
  for (const x of journal) if (x.decision) console.log(`  décision ${String(x.t).padStart(6)} ms  ${x.decision.ok ? 'RÉVEIL' : 'refus'} « ${x.decision.texte} » conf ${x.decision.conf ?? '—'} (${x.decision.raison})`);
  // CPU : pourcentage d'UN cœur, par fenêtre de temps (depuis le début du banc).
  const fen = (/** @type {number} */ a, /** @type {number} */ b) => {
    const l = mesures.filter((m) => m.t - debut >= a * 1000 && m.t - debut <= b * 1000);
    if (l.length < 2) return null;
    return (100 * (l.at(-1).cpu - l[0].cpu) / ((l.at(-1).t - l[0].t) / 1000)).toFixed(1);
  };
  const decalage = ((premier?.t ?? 0) / 1000);
  const finParole = decalage + scenario.minutage.at(-1).fin + 6;
  console.log(`CPU Edge (% d'un cœur, ${cpus().length} cœurs logiques) : écoute active ${fen(decalage + 2, decalage + scenario.minutage.at(-1).fin)} %, veille silencieuse ${fen(finParole + 2, SECONDES - 1)} %`);
  console.log(`JOURNAL_JSON ${JSON.stringify(journal.filter((x) => !x.stats))}`);
} finally {
  edge.kill();
  await attendre(800);
  spawn('powershell', ['-NoProfile', '-Command', "Get-CimInstance Win32_Process -Filter \"Name='msedge.exe'\" | Where-Object { $_.CommandLine -like '*forge-banc-*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"]).on('close', async () => {
    await serveur.fermer();
    await attendre(500);
    await rm(tmp, { recursive: true, force: true }).catch(() => {});
    process.exit(0);
  });
}
