// @ts-check
// Univers mal formés mais « valides » : textes manquants ou de travers ramenés aux défauts par le registre, et
// moteur d'effets (page/effets.js) qui ne lève jamais d'erreur dans le chemin des événements (fin de tour, autorisation).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { chargerTheme, DOSSIER_UNIVERS } from './aide-univers.js';
import { lireManifestes } from '../serveur/univers.js';

const livres = await lireManifestes(DOSSIER_UNIVERS);
const { Univers } = await chargerTheme(livres);
const plat = (/** @type {any} */ x) => JSON.parse(JSON.stringify(x));
const base = () => JSON.parse(JSON.stringify(livres.find((x) => x.dossier === 'hud')?.manifeste));

test('validerManifeste : textes de travers → forme attendue par le moteur, avec les défauts', () => {
  const m = base();
  m.textes = {
    statut: { pret: 'OK', travail: 3 }, codes: 'x', verrou: 12,
    lectures: [['A', '{statut}'], ['B'], 'C', [1, 2]],
    salut: { titre: 5 },
    celebration: { tests: 'BRAVO', fin: [null, 7] },
    boot: { titre: null, lignes: [['NOYAU', 'OK'], ['seul'], 'texte', [1, 'x'], ['A', 'B', 'C']] },
    decode: 'tourbillon', jauge: 3, inviteSons: [], aideAccent: {},
  };
  const v = Univers.validerManifeste(m, 'hud');
  assert.equal(v.ok, true);
  const t = plat(v.manifeste.textes);
  assert.deepEqual(t.statut, { pret: 'OK' });
  assert.deepEqual(t.codes, {});
  assert.equal(t.verrou, '');
  assert.deepEqual(t.lectures, [['A', '{statut}']]);
  assert.deepEqual(t.salut, { titre: 'FORGE // systèmes prêts', sous: 'On travaille sur quoi ?', brief: 'BRIEF' });
  assert.deepEqual(t.celebration, { tests: ['Tests réussis', ''], fin: ['Terminé', ''] });
  assert.deepEqual(t.boot, { titre: 'FORGE', lignes: [['NOYAU', 'OK']] });
  assert.equal(t.decode, null);
  assert.equal(t.jauge, 'segments');
  assert.equal(typeof t.inviteSons, 'string');
  assert.equal(t.aideAccent, '');

  const sans = base(); sans.textes = { celebration: {}, boot: { lignes: 'non' }, lectures: [['x']] };
  const ts = plat(Univers.validerManifeste(sans, 'hud').manifeste.textes);
  assert.deepEqual(ts.celebration, { tests: ['Tests réussis', ''], fin: ['Terminé', ''] });
  assert.equal(ts.boot, null);
  assert.equal(ts.lectures, null, 'aucune lecture valide : pas d’instruments');
  assert.equal(ts.salut, null);
  assert.equal(Univers.lectures('hud', 'x', { actions: '0', duree: '—', lien: 'OK' }).length > 0, true);
});

/** Faux DOM minimal : tout objet répond à tout (assignations gardées), sans jamais lever d'erreur. */
function faux() {
  const donnees = /** @type {Record<string|symbol, any>} */ ({});
  /** @type {any} */
  const p = new Proxy(function () {}, {
    get(_, k) {
      if (k in donnees) return donnees[k];
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === 'then') return undefined;
      return p;
    },
    set(_, k, v) { donnees[k] = v; return true; },
    apply() { return p; },
    construct() { return p; },
  });
  return p;
}

/**
 * Charge page/effets.js dans un contexte vm avec un paquet BRUT (non normalisé) et des sons/crochets qui lèvent.
 * @param {any} paquetBrut
 */
async function chargerEffets(paquetBrut, { effets = null, images = /** @type {Function[]} */ ([]), horloge = { t: 0 }, reduit = false } = {}) {
  const avertissements = /** @type {any[]} */ ([]);
  const ctx = /** @type {any} */ ({
    document: faux(), console: { warn: (...a) => avertissements.push(a), log() {}, error() {} },
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    requestAnimationFrame: (/** @type {Function} */ f) => { images.push(f); return images.length; }, cancelAnimationFrame() {}, addEventListener() {}, removeEventListener() {},
    matchMedia: () => ({ matches: reduit }), performance: { now: () => horloge.t }, innerWidth: 1200, innerHeight: 800,
    sessionStorage: { getItem: () => null, setItem() {} }, getComputedStyle: () => ({ getPropertyValue: () => '' }),
    CustomEvent: class { constructor(/** @type {string} */ t, /** @type {any} */ o) { this.type = t; this.detail = o && o.detail; } },
    MutationObserver: class { observe() {} },
    Promise, Date, Math, String, Object, Array, JSON, Number, WeakMap, Set,
    Sons: {
      jouer() { throw new Error('son cassé'); }, parler() { throw new Error('voix cassée'); },
      configurer() {}, configurerVoix() {}, enregistrer() {},
    },
    Univers: {
      get: () => paquetBrut,
      charger: () => Promise.resolve({ effets: effets || { celebrer() { throw new Error('crochet cassé'); }, monter() { throw new Error('monter'); } }, sons: null }),
      lectures: () => null,
    },
  });
  ctx.globalThis = ctx;
  vm.runInNewContext(readFileSync(new URL('../page/effets.js', import.meta.url), 'utf8'), ctx);
  const E = ctx.Effets;
  E.init({ statut: null, titre: null, fil: null, actions: null, decor: null, lectures: null, celebration: faux(), centre: faux() });
  const anim = { animations: true, celebrations: true, demarrage: true, decor: true, son: true, volume: 0.5, voix: true, voixVitesse: 1, voixNom: '' };
  E.configurer({ univers: 'abime', anim }, { univers: { id: 'abime' } });
  await new Promise((ok) => setImmediate(ok)); // le paquet (et ses crochets cassés) se monte
  return { E, avertissements };
}

test('effets : paquet brut mal formé, sons et crochets qui lèvent → aucun événement ne lève', async () => {
  const cas = [
    { drapeaux: {}, textes: { celebration: {}, boot: { titre: 'X', lignes: [['A'], 'B', 3] }, statut: {}, codes: {} } },
    { drapeaux: {}, textes: { celebration: { tests: 5, fin: null }, boot: { lignes: 'non' }, statut: {}, codes: {} } },
    { drapeaux: {}, textes: { statut: {}, codes: {} } },
  ];
  for (const paquet of cas) {
    const { E, avertissements } = await chargerEffets(paquet);
    for (const type of ['travail-debut', 'tests-ok', 'tour-fini', 'autorisation', 'autorisation-reponse', 'micro-on', 'micro-off', 'erreur', 'frappe', 'inconnu']) {
      assert.doesNotThrow(() => E.signaler(type, { risque: 'attention', ok: true }), type);
    }
    assert.doesNotThrow(() => E.signaler('autorisation', null));
    assert.doesNotThrow(() => E.celebrer('tests-ok'));
    assert.doesNotThrow(() => E.demarrage({ force: true }));
    assert.ok(avertissements.length > 0, 'les erreurs sont signalées dans la console');
  }
});

test('registre : chaque manifeste écarté est signalé dans la console', () => {
  const avertis = /** @type {string[]} */ ([]);
  const abime = base(); delete abime.palette;
  const ctx = /** @type {any} */ ({
    console: { warn: (/** @type {string} */ m) => avertis.push(m) },
    FORGE_MANIFESTES: [{ dossier: 'hud', manifeste: abime }, { dossier: 'casse', erreur: 'univers.json illisible' }, { dossier: 'bon', manifeste: null }],
  });
  ctx.globalThis = ctx;
  vm.runInNewContext(readFileSync(new URL('../page/univers/index.js', import.meta.url), 'utf8'), ctx);
  assert.equal(avertis.length, 3);
  assert.match(avertis[0], /« hud » écarté : .*palette manquante/);
  assert.match(avertis[1], /« casse » écarté : univers\.json illisible/);
  assert.deepEqual(plat(ctx.Univers.rejets().map((/** @type {any} */ r) => r.dossier)), ['hud', 'casse', 'bon']);
});

test('info.calque : durée plafonnée à 1,2 s, retiré tout seul, rien si moins d’animations', async () => {
  for (const reduit of [false, true]) {
    const images = /** @type {Function[]} */ ([]);
    const horloge = { t: 0 };
    const temps = /** @type {number[]} */ ([]);
    let lance = null;
    const effets = { celebrer(/** @type {string} */ _t, /** @type {any} */ info) { lance = info.calque((/** @type {any} */ _g, /** @type {number} */ s) => temps.push(s), { duree: 5 }); } };
    const { E } = await chargerEffets({ drapeaux: {}, textes: { statut: {}, codes: {} } }, { effets, images, horloge, reduit });
    images.length = 0;
    E.celebrer('tests-ok');
    assert.equal(lance, !reduit, reduit ? 'moins d’animations : pas de calque' : 'calque lancé');
    let n = 0;
    while (images.length && n++ < 200) { horloge.t += 100; /** @type {Function} */ (images.shift())(horloge.t); }
    if (reduit) { assert.deepEqual(temps, []); continue; }
    assert.ok(n < 20, 'le calque s’arrête');
    assert.equal(Math.max(...temps), 1.2, 'plafonné à 1,2 s');
  }
});
