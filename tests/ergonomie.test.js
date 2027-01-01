// @ts-check
// Ergonomie : barre d'outils (priorités, menu « Plus »), raccourcis seulement en info-bulle, projets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { repartirOutils, infobulle } from '../page/barre-outils.js';
import { RACCOURCIS } from '../page/raccourcis.js';
import { cheminCourt, erreurNomProjet } from '../page/projets-logique.js';
import { erreurNomProjet as erreurServeur } from '../serveur/nouveau-projet.js';

const html = await readFile(new URL('../page/index.html', import.meta.url), 'utf8');

test('repartirOutils : les plus prioritaires d’abord, « Plus » toujours compté', () => {
  const outils = [
    { id: 'a', largeur: 36, priorite: 90 }, { id: 'b', largeur: 100, priorite: 40 },
    { id: 'c', largeur: 36, priorite: 70 }, { id: 'd', largeur: 36, priorite: 60 },
  ];
  assert.deepEqual([...repartirOutils(outils, 1000, 34)].sort(), ['a', 'b', 'c', 'd'], 'tout tient');
  assert.deepEqual([...repartirOutils(outils, 34 + 40 * 3, 34)].sort(), ['a', 'c', 'd'], 'le moins prioritaire part');
  assert.deepEqual([...repartirOutils(outils, 34 + 40, 34)], ['a']);
  assert.deepEqual([...repartirOutils(outils, 20, 34)], [], 'rien ne tient : tout dans le menu');
});

test('repartirOutils : un gros bouton qui ne tient pas laisse la place aux petits, masqués ignorés', () => {
  const outils = [{ id: 'gros', largeur: 200, priorite: 90 }, { id: 'petit', largeur: 30, priorite: 10 }, { id: 'cache', largeur: 0, priorite: 99 }];
  assert.deepEqual([...repartirOutils(outils, 34 + 100, 34)], ['petit'], 'la place restante sert au petit');
  assert.deepEqual([...repartirOutils(outils, 34 + 240, 34)], ['gros', 'petit']);
  assert.ok(!repartirOutils(outils, 1000, 34).has('cache'));
});

test('info-bulles : le raccourci entre parenthèses', () => {
  assert.equal(infobulle('Mini-HUD', 'Ctrl+Maj+M'), 'Mini-HUD (Ctrl+Maj+M)');
  assert.equal(infobulle('Personnaliser'), 'Personnaliser');
});

test('saisie : plus de raccourcis affichés, un bouton « ? » ouvre la liste', () => {
  const composeur = html.slice(html.indexOf('<form class="composeur"'), html.indexOf('</form>', html.indexOf('<form class="composeur"')));
  assert.doesNotMatch(composeur, /<kbd>/, 'aucune touche affichée sous la saisie');
  assert.doesNotMatch(composeur, /class="raccourcis"/);
  assert.match(composeur, /id="aide-raccourcis"[^>]*aria-label="Raccourcis clavier \(Ctrl\+\/\)"/);
});

test('barre d’outils : chaque fonction a un bouton nommé, raccourci dans l’info-bulle', () => {
  for (const id of ['outil-nouvelle', 'outil-holo', 'outil-palette', 'ouvrir-minihud', 'ouvrir-perso', 'bascule-activite', 'bascule-laterale']) {
    const m = html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>`));
    assert.ok(m, id);
    assert.match(m[0], /aria-label="[^"]+"/, `${id} : nom lu`);
    assert.match(m[0], /title="[^"]+"/, `${id} : info-bulle`);
  }
  for (const c of ['holo', 'musique', 'missions', 'raccourcis', 'palette', 'perso']) assert.match(html, new RegExp(`data-commande="${c}"[^>]*aria-label="[^"]+"`), `barre d’activité : ${c}`);
  assert.match(html, /id="outil-holo"[^>]*title="Hologramme 3D du projet \(Ctrl\+Maj\+H\)"/);
});

test('raccourcis : liste complète (dictée, voix, palette, panneaux)', () => {
  const tout = RACCOURCIS.map((r) => `${r.libelle} ${r.touches.map((t) => t.join('+')).join(' ')}`).join('\n');
  for (const attendu of ['Ctrl+Espace', 'Ctrl+Maj+V', 'Ctrl+Maj+P', 'Ctrl+/', 'Ctrl+Maj+M', 'Ctrl+Maj+H', 'Ctrl+B', 'Ctrl+J', 'Maj+Entrée']) {
    assert.ok(tout.includes(attendu), attendu);
  }
});

test('projets : boutons visibles « Ouvrir un dossier… » et « Nouveau projet… », ajout par chemin en option', () => {
  assert.match(html, /id="ouvrir-dossier"[^>]*>.*Ouvrir un dossier…/);
  assert.match(html, /id="nouveau-projet"[^>]*>.*Nouveau projet…/);
  assert.match(html, /<summary>.*Ajouter par chemin<\/summary>/);
});

test('cheminCourt : dossier parent raccourci', () => {
  assert.equal(cheminCourt('C:\\Users\\moi\\Documents\\Workspace\\site'), '…\\Documents\\Workspace');
  assert.equal(cheminCourt('C:\\site'), 'C:');
  assert.equal(cheminCourt('D:\\a\\b'), 'D:\\a');
});

test('nom de projet : mêmes règles dans la page et sur le serveur', () => {
  for (const n of ['ok', 'CON', 'a:b', ' x', 'x.', '']) assert.equal(erreurNomProjet(n), erreurServeur(n), n);
});
