// @ts-check
// Univers « Calme » : petites fonctions pures de leurs paquets (effets.js) et palettes de sons complètes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DOSSIER_UNIVERS } from './aide-univers.js';

const url = (/** @type {string} */ id, /** @type {string} */ f) => new URL(`file:///${join(DOSSIER_UNIVERS, id, f).replace(/\\/g, '/')}`).href;
const CALMES = ['zen', 'abysses', 'steampunk', 'cafe'];
const SONS = ['clic', 'verrou', 'debut', 'fin', 'succes', 'alerte', 'alerteForte', 'microOn', 'microOff', 'erreur', 'confirmation', 'refus'];

test('univers « Calme » : famille, sans démarrage, décor et paquet présents', () => {
  for (const id of CALMES) {
    const m = JSON.parse(readFileSync(join(DOSSIER_UNIVERS, id, 'univers.json'), 'utf8'));
    assert.equal(m.famille, 'Calme', id);
    assert.equal(m.drapeaux.boot, false, `${id} : pas de séquence d’allumage (calme)`);
    assert.equal(m.textes.decode, null, `${id} : les titres ne « décodent » pas`);
  }
  assert.equal(JSON.parse(readFileSync(join(DOSSIER_UNIVERS, 'zen', 'univers.json'), 'utf8')).mode, 'clair', 'le jardin zen est clair');
});

test('sons des univers « Calme » : palette complète, doux (gain ≤ 0,08)', async () => {
  for (const id of CALMES) {
    const fabrique = (await import(url(id, 'sons.js'))).default;
    /** @type {number[]} */ const gains = [];
    const note = (/** @type {any} */ _c, /** @type {number} */ _t, /** @type {any} */ o) => { gains.push(o.gain ?? 0.08); };
    const bruit = (/** @type {any} */ _c, /** @type {number} */ _t, /** @type {any} */ o) => { gains.push(o.gain ?? 0.05); };
    const arpege = (/** @type {any} */ c, /** @type {number} */ t, /** @type {number[]} */ f, /** @type {number} */ _p, /** @type {any} */ o) => f.forEach(() => note(c, t, o));
    const palette = fabrique({ note, bruit, arpege, courbeSale: () => null });
    for (const s of SONS) {
      assert.equal(typeof palette[s], 'function', `${id} : son ${s}`);
      palette[s]({}, 0);
    }
    assert.ok(gains.length > 0 && gains.every((g) => g > 0 && g <= 0.08), `${id} : gains doux`);
  }
});

test('jardin zen : la feuille tombe en se balançant', async () => {
  const { chute } = await import(url('zen', 'effets.js'));
  const a = chute(0, { x0: 100, y0: 0, v: 50, ampl: 20, periode: 2 });
  assert.deepEqual([a.x, a.y], [100, 0]);
  const b = chute(0.5, { x0: 100, y0: 0, v: 50, ampl: 20, periode: 2 });
  assert.ok(Math.abs(b.x - 120) < 1e-9, 'au quart de période, au bout du balancement');
  assert.equal(b.y, 25);
});

test('abysses : les lueurs s’éveillent progressivement, sans dépasser la cible', async () => {
  const { approcher } = await import(url('abysses', 'effets.js'));
  assert.equal(approcher(0, 1, 0.5, 1000), 0.5);
  assert.equal(approcher(0.9, 1, 0.5, 1000), 1);
  assert.equal(approcher(1, 0, 0.5, 500), 0.75);
});

test('steampunk : un engrenage entraîné tourne en sens inverse, au rapport des dents', async () => {
  const { entraine, engrenage } = await import(url('steampunk', 'effets.js'));
  assert.equal(entraine(1, 24, 12), -2);
  assert.equal(entraine(-0.5, 10, 20), 0.25);
  let traits = 0;
  const g = { beginPath() {}, moveTo() {}, lineTo() { traits++; }, closePath() {}, arc() {} };
  engrenage(g, 12, 20, 16);
  assert.equal(traits, 12 * 5 - 1 + 6, 'cinq points par dent et six rayons');
});

test('café lofi : la goutte attend sur la vitre, puis glisse', async () => {
  const { vitesseGoutte } = await import(url('cafe', 'effets.js'));
  const d = { attente: 2, glisse: 1 };
  assert.equal(vitesseGoutte(1, d), 0, 'immobile pendant l’attente');
  assert.ok(vitesseGoutte(2.5, d) > 100, 'au milieu de la glissade');
  assert.equal(vitesseGoutte(4, d), 0, 'cycle suivant : de nouveau immobile');
});
