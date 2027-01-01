// @ts-check
// Personnaliser dans un vrai navigateur (Edge sans fenêtre, piloté par le protocole DevTools) : le tiroir reste
// ouvert, à sa place et avec le focus quand on change d'univers, de thème, de couleur, un interrupteur ou un curseur.
// Passé si Edge n'est pas installé (ou FORGE_SANS_NAVIGATEUR=1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { demarrerServeur } from '../serveur/index.js';
import { filtrerReglages } from '../page/personnaliser.js';

const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((c) => existsSync(c));
const attendre = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

test('recherche dans Personnaliser : mots sans accents ni casse, titre et mots-clés de section', () => {
  const sections = [
    { titre: 'Couleurs', mots: 'accent teinte', reglages: ['Couleur principale', 'Bouton'] },
    { titre: 'Texte', mots: 'police', reglages: ['Taille du texte', 'Police du code'] },
  ];
  assert.deepEqual(filtrerReglages('', sections).map((s) => s.section), [true, true]);
  assert.deepEqual(filtrerReglages('ACCENT', sections)[0], { section: true, reglages: [true, true] }, 'mot-clé de la section : tout montré');
  const r = filtrerReglages('taille', sections);
  assert.equal(r[0].section, false);
  assert.deepEqual(r[1].reglages, [true, false]);
  assert.equal(filtrerReglages('polïce code', sections)[1].section, true, 'accents ignorés');
  assert.equal(filtrerReglages('zzz', sections).some((s) => s.section), false);
});

test('Personnaliser : le tiroir reste ouvert, à sa place et avec le focus pendant les réglages', { skip: !EDGE || process.env.FORGE_SANS_NAVIGATEUR === '1', timeout: 120000 }, async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'me-tiroir-'));
  process.env.MON_EDITEUR_DONNEES = join(tmp, 'donnees');
  process.env.MON_EDITEUR_CLAUDE_HOME = join(tmp, 'home');
  const projet = join(tmp, 'projet');
  await mkdir(projet, { recursive: true });
  await mkdir(process.env.MON_EDITEUR_DONNEES, { recursive: true });
  await writeFile(join(process.env.MON_EDITEUR_DONNEES, 'config.json'), JSON.stringify({ projets: [projet] }));
  const serveur = await demarrerServeur({ port: 0, ouvrirNavigateur: false });
  const profil = join(tmp, 'edge');
  const edge = spawn(/** @type {string} */ (EDGE), ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${profil}`,
    '--remote-debugging-port=0', '--window-size=1280,900', 'about:blank'], { stdio: 'ignore' });
  /** @type {WebSocket|null} */ let ws = null;
  try {
    let port = 0;
    for (let i = 0; i < 100 && !port; i++) {
      await attendre(100);
      try { port = Number((await readFile(join(profil, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); } catch { /* pas encore */ }
    }
    assert.ok(port, 'Edge a démarré');
    /** @type {any} */ let cible = null;
    for (let i = 0; i < 50 && !cible; i++) {
      try { cible = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((/** @type {any} */ t) => t.type === 'page'); } catch { /* pas prêt */ }
      if (!cible) await attendre(100);
    }
    ws = new WebSocket(cible.webSocketDebuggerUrl);
    await new Promise((ok, ko) => { /** @type {WebSocket} */ (ws).once('open', ok); /** @type {WebSocket} */ (ws).once('error', ko); });
    let n = 0;
    /** @type {Map<number, (m: any) => void>} */ const attente = new Map();
    ws.on('message', (d) => { const m = JSON.parse(String(d)); attente.get(m.id)?.(m); attente.delete(m.id); });
    const cmd = (/** @type {string} */ method, params = {}) => new Promise((ok) => { const id = ++n; attente.set(id, ok); /** @type {WebSocket} */ (ws).send(JSON.stringify({ id, method, params })); });
    const evaluer = async (/** @type {string} */ expr) => {
      const r = /** @type {any} */ (await cmd('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true }));
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
      return r.result?.result?.value;
    };
    const cliquer = async (/** @type {number} */ x, /** @type {number} */ y) => {
      for (const type of ['mousePressed', 'mouseReleased']) await cmd('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    };
    await cmd('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await cmd('Page.navigate', { url: `${serveur.url}&boot=0&univers=hud` });
    for (let i = 0; i < 60; i++) { await attendre(100); if (await evaluer('return !!document.getElementById("ouvrir-perso") && document.readyState === "complete"').catch(() => false)) break; }
    await attendre(500);
    await evaluer('window.confirm = () => false; document.getElementById("ouvrir-perso").click();');
    await attendre(600);

    /** Clique un réglage à la souris et vérifie le tiroir après coup. @param {string} sel @param {string} nom */
    const essayer = async (sel, nom) => {
      const avant = await evaluer(`const e = document.querySelector(${JSON.stringify(sel)}); e.closest('details')?.setAttribute('open', '');
        e.scrollIntoView({ block: 'center' }); await new Promise((r) => setTimeout(r, 80)); const r = e.getBoundingClientRect();
        return { x: r.x + Math.min(r.width / 2, 20), y: r.y + r.height / 2, haut: r.top };`);
      await cliquer(avant.x, avant.y);
      await attendre(700);
      const apres = await evaluer(`const t = document.getElementById('tiroir'); const e = document.querySelector(${JSON.stringify(sel)});
        const r = t.getBoundingClientRect(); const ici = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return { cache: t.hidden, visible: getComputedStyle(t).display !== 'none' && !!ici?.closest('#tiroir'), haut: e.getBoundingClientRect().top,
          focus: !!document.activeElement?.closest('#tiroir'), univers: document.documentElement.dataset.univers };`);
      assert.equal(apres.cache, false, `${nom} : tiroir toujours ouvert`);
      assert.ok(apres.visible, `${nom} : tiroir visible, rien par-dessus`);
      assert.ok(apres.focus, `${nom} : le focus reste dans le tiroir`);
      assert.ok(Math.abs(apres.haut - avant.haut) < 24, `${nom} : le réglage reste à sa place (${avant.haut} → ${apres.haut})`);
      return apres;
    };
    assert.equal((await essayer('[data-choix-univers="synthwave"]', 'univers Synthwave')).univers, 'synthwave');
    assert.equal((await essayer('[data-choix-univers="zen"]', 'univers Jardin zen')).univers, 'zen');
    await essayer('#pastilles [data-accent]:not([data-accent=""])', 'couleur principale');
    await essayer('label.interrupteur:has(> input[data-chemin="texte.ligatures"])', 'interrupteur');
    await essayer('[data-chemin="disposition.bulles"] [data-valeur="lignes"]', 'choix « Lignes simples »');
    await essayer('#c-texte\\.taille', 'curseur de taille');
    assert.equal((await essayer('[data-choix-univers="sobre"]', 'univers Sobre')).univers, 'sobre');
    await essayer('.preset[data-preset]:nth-child(2)', 'thème tout prêt');
    await essayer('[data-chemin="fond.type"] [data-valeur="degrade"]', 'fond dégradé');
    await essayer('[data-degrade]', 'dégradé');
    // Recherche : seules les sections qui parlent de police restent.
    const recherche = await evaluer(`const c = document.getElementById('recherche-reglages'); c.value = 'police'; c.dispatchEvent(new Event('input'));
      const vis = (id) => !document.getElementById(id).classList.contains('hors-recherche');
      return { texte: vis('s-texte'), univers: vis('s-univers'), autor: vis('s-autor') };`);
    assert.deepEqual(recherche, { texte: true, univers: false, autor: false });
  } finally {
    ws?.close();
    edge.kill();
    await serveur.fermer();
    delete process.env.MON_EDITEUR_DONNEES;
    delete process.env.MON_EDITEUR_CLAUDE_HOME;
    await attendre(300);
    await rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
});
