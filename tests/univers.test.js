// @ts-check
// Univers en paquets : manifestes livrés, validation, registre (repli sur « Sobre »), lecture des dossiers, route du serveur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chargerTheme, DOSSIER_UNIVERS } from './aide-univers.js';
import { lireManifestes, scriptManifestes } from '../serveur/univers.js';
import { demarrerServeur } from '../serveur/index.js';

const livres = await lireManifestes(DOSSIER_UNIVERS);
const { Theme, Univers } = await chargerTheme(livres);
/** Objets nés dans le contexte vm : recopiés pour les comparer. @param {any} x */
const plat = (x) => JSON.parse(JSON.stringify(x));
const manifeste = (/** @type {string} */ id) => JSON.parse(JSON.stringify(livres.find((x) => x.dossier === id)?.manifeste));

test('paquets livrés : manifestes valides, fichiers présents selon leurs drapeaux', () => {
  assert.deepEqual(plat(Univers.rejets()), [], 'aucun paquet écarté');
  const ids = Univers.liste().map((/** @type {any} */ u) => u.id);
  assert.deepEqual(plat(ids.slice(0, 5)), ['sobre', 'hud', 'cyberpunk', 'station', 'terminal'], 'ordre du registre');
  for (const u of Univers.liste()) {
    const d = join(DOSSIER_UNIVERS, u.id);
    assert.ok(existsSync(join(d, 'univers.css')), `${u.id} : univers.css`);
    if (u.apercu) assert.ok(existsSync(join(d, 'apercu.css')), `${u.id} : apercu.css`);
    assert.equal(existsSync(join(d, 'effets.js')), u.drapeaux.effets, `${u.id} : effets.js ⇔ drapeaux.effets`);
    assert.equal(existsSync(join(d, 'sons.js')), u.drapeaux.sons, `${u.id} : sons.js ⇔ drapeaux.sons`);
    // Feuille d'un paquet : tout sous son propre [data-univers] (jamais un autre univers, jamais le socle).
    const css = readFileSync(join(d, 'univers.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const autres = [...css.matchAll(/data-univers="([a-z0-9-]+)"/g)].map((m) => m[1]).filter((x) => x !== u.id);
    assert.deepEqual(autres, [], `${u.id} : univers.css ne vise que lui-même`);
  }
});

test('validerManifeste : erreurs claires, rien d’accepté à moitié', () => {
  assert.equal(Univers.validerManifeste(manifeste('hud'), 'hud').ok, true);
  const cas = /** @type {[string, (m: any) => void, RegExp][]} */ ([
    ['id ≠ dossier', (m) => { m.id = 'autre'; }, /dossier/],
    ['jeton de palette manquant', (m) => { delete m.palette.bg; }, /palette\.bg/],
    ['couleur invalide', (m) => { m.palette.kinds.agent = 'rouge'; }, /kinds\.agent/],
    ['famille inconnue', (m) => { m.famille = 'Horreur'; }, /famille/],
    ['police qui tente d’injecter du CSS', (m) => { m.polices.ui = 'x; } body { display: none'; }, /polices\.ui/],
    ['mode variable hors Sobre', (m) => { m.mode = 'variable'; }, /variable/],
    ['format', (m) => { m.format = 'autre'; }, /format/],
    ['drapeau non booléen', (m) => { m.drapeaux.decor = 'oui'; }, /drapeaux\.decor/],
  ]);
  for (const [nom, abimer, attendu] of cas) {
    const m = manifeste('hud');
    abimer(m);
    const v = Univers.validerManifeste(m, 'hud');
    assert.equal(v.ok, false, nom);
    assert.equal(v.manifeste, null, nom);
    assert.match(v.erreurs.join(' ; '), attendu, nom);
  }
  assert.equal(Univers.validerManifeste(null, 'x').ok, false);
  assert.equal(Univers.validerManifeste('texte', 'x').ok, false);
});

test('registre : paquet absent ou invalide écarté, repli sur « Sobre » (toujours présent)', async () => {
  const abime = manifeste('cyberpunk'); delete abime.palette;
  const { Theme: T, Univers: U } = await chargerTheme([
    { dossier: 'hud', manifeste: manifeste('hud') },
    { dossier: 'cyberpunk', manifeste: abime },
    { dossier: 'cassé', erreur: 'univers.json illisible' },
  ]);
  assert.deepEqual(plat(U.liste().map((/** @type {any} */ u) => u.id)), ['sobre', 'hud'], 'Sobre de secours ajouté, cyberpunk écarté');
  assert.deepEqual(plat(U.rejets().map((/** @type {any} */ r) => r.dossier)), ['cyberpunk', 'cassé']);
  assert.equal(U.resoudre('cyberpunk'), 'sobre');
  assert.equal(U.resoudre('hud'), 'hud');
  assert.equal(U.resoudre(undefined), 'sobre');
  assert.equal(T.valider({ univers: 'cyberpunk' }).univers, 'sobre', 'réglage gardé vers un paquet invalide → Sobre');
  assert.equal(T.valider({ univers: 'n-existe-pas' }).univers, 'sobre');
  assert.equal(T.valider({}).univers, 'hud', 'sans réglage : l’univers par défaut');
  const r = T.reglagesParDefaut(); r.univers = 'cyberpunk';
  assert.equal(T.calculerVariables(r).univers.id, 'sobre', 'le calcul retombe aussi sur Sobre');
  const { Theme: T2 } = await chargerTheme([]);
  assert.equal(T2.reglagesParDefaut().univers, 'sobre', 'sans paquet HUD, le défaut est Sobre');
});

test('evaluerPalette : hex, accent, référence, OKLCH relatif à l’accent, choix selon la teinte', () => {
  const outils = { versOklch: Theme.versOklch, depuisOklch: Theme.depuisOklch };
  const p = Univers.evaluerPalette({ a: '#123456', b: 'accent', c: '@a', d: { l: 0.5, c: 0.1 }, e: { proche: 330, si: '#000001', sinon: '#000002' }, kinds: { lecture: '@b' } }, '#ff2bd6', outils);
  assert.equal(p.a, '#123456');
  assert.equal(p.b, '#ff2bd6');
  assert.equal(p.c, '#123456');
  assert.match(p.d, /^#[0-9a-f]{6}$/);
  assert.equal(p.e, '#000001', 'magenta (≈ 330°) est proche de 330°');
  assert.equal(p.kinds.lecture, '#ff2bd6');
});

test('lectures d’en-tête : gabarits remplis avec les vraies valeurs', () => {
  assert.deepEqual(plat(Univers.lectures('hud', 'EN LIGNE', { actions: '3', duree: '12 s', lien: 'OK' }).slice(0, 2)), [['SYS·CLAUDE', '◉ EN LIGNE'], ['ACTIONS', '3']]);
  assert.equal(Univers.lectures('sobre', 'x', { actions: '0', duree: '—', lien: 'OK' }), null);
});

test('lireManifestes / scriptManifestes : dossiers lus, erreurs nommées, script sans « < »', async () => {
  const d = await mkdtemp(join(tmpdir(), 'forge-univers-'));
  try {
    await mkdir(join(d, 'bon'));
    await writeFile(join(d, 'bon', 'univers.json'), '﻿{"id":"bon","nom":"</script>"}');
    await mkdir(join(d, 'abime'));
    await writeFile(join(d, 'abime', 'univers.json'), '{ pas du json');
    await mkdir(join(d, 'vide'));
    await mkdir(join(d, 'Majuscules'));
    await writeFile(join(d, 'fichier.txt'), 'x');
    const l = await lireManifestes(d);
    assert.deepEqual(l.map((x) => x.dossier), ['abime', 'bon', 'vide'], 'noms de dossier invalides ignorés');
    assert.deepEqual(l.find((x) => x.dossier === 'abime'), { dossier: 'abime', erreur: 'univers.json illisible' });
    assert.deepEqual(l.find((x) => x.dossier === 'vide'), { dossier: 'vide', erreur: 'univers.json absent' });
    assert.equal(/** @type {any} */ (l.find((x) => x.dossier === 'bon')).manifeste.id, 'bon', 'BOM toléré');
    const s = await scriptManifestes(d);
    assert.match(s, /^\/\/ .*\nglobalThis\.FORGE_MANIFESTES = \[/);
    assert.ok(!s.includes('</script>'));
    assert.deepEqual(await lireManifestes(join(d, 'absent')), []);
  } finally { await rm(d, { recursive: true, force: true }); }
});

test('serveur : /univers/manifestes.js (avec le jeton), paquets servis', async () => {
  const s = await demarrerServeur({ port: 0, ouvrirNavigateur: false });
  try {
    const sans = await fetch(`http://127.0.0.1:${s.port}/univers/manifestes.js`);
    assert.equal(sans.status, 401);
    const r = await fetch(`http://127.0.0.1:${s.port}/univers/manifestes.js`, { headers: { Authorization: `Bearer ${s.jeton}` } });
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type') ?? '', /javascript/);
    const ctx = /** @type {any} */ ({});
    new Function('globalThis', await r.text())(ctx);
    assert.ok(ctx.FORGE_MANIFESTES.some((/** @type {any} */ x) => x.dossier === 'terminal' && x.manifeste.id === 'terminal'));
    const css = await fetch(`http://127.0.0.1:${s.port}/univers/hud/univers.css`, { headers: { Authorization: `Bearer ${s.jeton}` } });
    assert.equal(css.status, 200);
    const page = await (await fetch(`http://127.0.0.1:${s.port}/?jeton=${s.jeton}`)).text();
    const ordre = ['/univers/manifestes.js', '/univers/index.js', '/theme.js', '/univers.css', '/theme-demarrage.js', '/editeur.css'].map((x) => page.indexOf(x));
    assert.ok(ordre.every((x, i) => x > 0 && (i === 0 || x > ordre[i - 1])), 'manifestes → registre → thème → socle → feuille de l’univers → editeur.css');
  } finally { await s.fermer(); }
});
