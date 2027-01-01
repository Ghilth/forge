// @ts-check
// Interface de la voix : règles statiques (texte par textContent, voix LOCALES seulement, dictée en ligne nommée,
// raccourci et entrée de palette, arrêt quand FORGE est caché, CSS « moins d'animations »).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const lire = (/** @type {string} */ f) => readFile(new URL(`../page/${f}`, import.meta.url), 'utf8');

test('voix-ui : aucun innerHTML, voix de synthèse locales seulement', async () => {
  const js = await lire('voix-ui.js');
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(js), 'texte par textContent seulement');
  assert.match(js, /localService === true/);
  assert.match(js, /Ctrl\+Maj\+V/);
  assert.match(js, /Voix : mains libres/);
  assert.match(js, /visibilitychange/);
  assert.match(js, /veilleMinutes \* 60000/);
});

test('dictée : locale par Vosk ou « en ligne (Microsoft/Google) », choisie à chaque pression', async () => {
  const ui = await lire('dictee-ui.js');
  assert.match(ui, /creerDicteeLocale/);
  assert.match(ui, /local\?: \{voulue/);
  const perso = await lire('personnaliser.js');
  assert.match(perso, /En ligne \(Microsoft\/Google\)/);
  assert.match(perso, /section\('voix'/);
  const dl = await lire('voix-dictee.js');
  assert.ok(!/fetch\(|XMLHttpRequest|WebSocket/.test(dl), 'la dictée locale n’envoie rien');
});

test('voix.css : animations coupées en « moins d’animations »', async () => {
  const css = await lire('voix.css');
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /mouvement-reduit/);
});

test('index.html charge voix.css', async () => {
  assert.match(await lire('index.html'), /href="\/voix\.css"/);
});
