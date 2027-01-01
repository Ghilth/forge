import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normaliser, correspondanceFloue, filtrerFlou, morceauxSurlignes, bornerTaille, pasClavier,
  derniereCommande, dateCompacte, heureCourte,
} from '../page/editeur-logique.js';

import { chargerTheme } from './aide-univers.js';

// theme.js est un script classique (page sans module) : on l'exécute dans un contexte vm, avec le registre des univers.
const { Theme } = await chargerTheme();

test('normaliser : casse et accents ignorés', () => {
  assert.equal(normaliser('Écran Préférences'), 'ecran preferences');
  assert.equal(normaliser(null), '');
  assert.equal(normaliser('Œufs'), 'oeufs');
});

test('correspondanceFloue : sous-suite dans l’ordre, sinon null', () => {
  assert.ok(correspondanceFloue('nouv', 'Nouvelle conversation'));
  assert.ok(correspondanceFloue('nc', 'Nouvelle conversation'));
  assert.ok(correspondanceFloue('pref theme', 'Préférences : Changer de thème'), 'espaces et accents ignorés');
  assert.deepEqual(correspondanceFloue('ouvel', 'Nouvelle')?.positions, [1, 2, 3, 4, 5], 'sous-chaîne au milieu d’un mot');
  assert.equal(correspondanceFloue('xyz', 'Nouvelle conversation'), null);
  assert.equal(correspondanceFloue('cn', 'Nouvelle'), null, 'l’ordre compte');
  assert.deepEqual(correspondanceFloue('', 'abc'), { score: 0, positions: [] });
  assert.ok(correspondanceFloue('oeufs notes', 'Lis notes.txt, ajoute « œufs »'), 'mots dans n’importe quel ordre, œ = oe');
  assert.equal(correspondanceFloue('notes lait', 'Lis notes.txt'), null, 'chaque mot doit correspondre');
});

test('correspondanceFloue : positions dans le texte d’origine (accents compris)', () => {
  const m = correspondanceFloue('ecr', 'Écran');
  assert.deepEqual(m?.positions, [0, 1, 2]);
  const n = correspondanceFloue('bl', 'Basculer la barre latérale');
  assert.deepEqual(n?.positions, [0, 9], 'le « l » de « la » (début de mot) plutôt que celui de « Basculer »');
});

test('correspondanceFloue : début de texte et lettres consécutives mieux classés', () => {
  const debut = correspondanceFloue('proj', 'Projets');
  const milieu = correspondanceFloue('proj', 'Changer de projet');
  const initiales = correspondanceFloue('bpa', 'Affichage : Basculer le panneau d’activité');
  assert.ok(debut && milieu && initiales);
  assert.ok(debut.score > milieu.score, 'début du texte');
  assert.ok(milieu.score > initiales.score, 'lettres qui se suivent plutôt qu’initiales');
  assert.equal(correspondanceFloue('theme', 'Liste les fichiers du dossier, puis supprime'), null, 'jamais de lettres éparpillées au milieu des mots');
  assert.equal(correspondanceFloue('proj', 'Personnaliser le rendu des objets'), null);
});

test('filtrerFlou : filtre, trie, garde l’ordre à égalité ; requête vide = tout', () => {
  const items = ['Affichage : Basculer la barre latérale', 'Conversation : Nouvelle conversation', 'Affichage : Basculer le panneau'];
  assert.equal(filtrerFlou('', items, (x) => x).length, 3);
  assert.deepEqual(filtrerFlou('   ', items, (x) => x).map((r) => r.item), items);
  const r = filtrerFlou('bascul', items, (x) => x).map((x) => x.item);
  assert.deepEqual(r, [items[2], items[0]], 'à score égal, le texte le plus court d’abord');
  assert.equal(filtrerFlou('nouvelle', items, (x) => x)[0].item, items[1]);
  assert.deepEqual(filtrerFlou('zzz', items, (x) => x), []);
});

test('morceauxSurlignes : découpe en morceaux trouvés / non trouvés', () => {
  assert.deepEqual(morceauxSurlignes('Projets', [0, 1, 2]), [{ texte: 'Pro', trouve: true }, { texte: 'jets', trouve: false }]);
  assert.deepEqual(morceauxSurlignes('abc', []), [{ texte: 'abc', trouve: false }]);
  assert.deepEqual(morceauxSurlignes('', [0]), []);
});

test('bornerTaille : bornes des réglages et place laissée à l’éditeur', () => {
  assert.equal(bornerTaille(500, { min: 260, max: 900 }), 500);
  assert.equal(bornerTaille(100, { min: 260, max: 900 }), 260);
  assert.equal(bornerTaille(2000, { min: 260, max: 900 }), 900);
  assert.equal(bornerTaille(800, { min: 260, max: 900, disponible: 1000, resteMin: 360 }), 640, 'l’éditeur garde 360 px');
  assert.equal(bornerTaille(800, { min: 260, max: 900, disponible: 400, resteMin: 360 }), 260, 'jamais sous le minimum');
  assert.equal(bornerTaille(Number.NaN, { min: 120, max: 800, defaut: 300 }), 300);
  assert.equal(bornerTaille(undefined, { min: 120, max: 800 }), 120);
  assert.equal(bornerTaille(333.6, { min: 120, max: 800 }), 334, 'pixels entiers');
});

test('pasClavier : flèches vers l’éditeur agrandissent le panneau, Maj = grand pas', () => {
  assert.equal(pasClavier('ArrowLeft', false), 16);
  assert.equal(pasClavier('ArrowUp', true), 64);
  assert.equal(pasClavier('ArrowRight', false), -16);
  assert.equal(pasClavier('ArrowDown', true), -64);
  assert.equal(pasClavier('Enter', false), 0);
});

test('derniereCommande : la plus récente des commandes (Bash, PowerShell)', () => {
  assert.equal(derniereCommande([]), null);
  assert.equal(derniereCommande([{ nom: 'Read', entree: { file_path: 'a' }, statut: 'ok', sortie: 'x' }]), null);
  const actions = [
    { nom: 'Bash', entree: { command: 'npm test' }, statut: 'ok', sortie: '125 tests' },
    { nom: 'Edit', entree: { file_path: 'a.js' }, statut: 'ok', sortie: '' },
    { nom: 'PowerShell', entree: { command: 'Get-ChildItem' }, statut: 'cours', sortie: '' },
  ];
  assert.deepEqual(derniereCommande(actions), { commande: 'Get-ChildItem', sortie: '', statut: 'cours' });
  assert.deepEqual(derniereCommande(new Map([['1', actions[0]]]).values()), { commande: 'npm test', sortie: '125 tests', statut: 'ok' });
  assert.deepEqual(derniereCommande([{ nom: 'Bash', entree: null, statut: 'ko', sortie: undefined }]), { commande: '', sortie: '', statut: 'ko' });
});

test('dateCompacte et heureCourte : textes courts de l’explorateur et de la barre d’état', () => {
  const maintenant = new Date(2026, 11, 30, 15, 0, 0).getTime();
  const iso = (d) => new Date(d).toISOString();
  assert.equal(dateCompacte(iso(maintenant - 20_000), maintenant), 'maint.');
  assert.equal(dateCompacte(iso(maintenant - 13 * 60_000), maintenant), '13 min');
  assert.equal(dateCompacte(iso(maintenant - 2 * 3600_000), maintenant), '2 h');
  assert.equal(dateCompacte(iso(new Date(2026, 11, 29, 23, 0)), maintenant), 'hier');
  assert.equal(dateCompacte(iso(new Date(2026, 11, 26, 10, 0)), maintenant), '4 j');
  assert.match(dateCompacte(iso(new Date(2026, 10, 2, 10, 0)), maintenant), /^2 nov/);
  assert.equal(dateCompacte('pas une date', maintenant), '');
  assert.equal(heureCourte(new Date(2026, 0, 1, 9, 5)), '09:05');
});

test('thème : Dark Modern et Light Modern, valeurs de VS Code, par défaut dans « Sobre »', () => {
  const dark = Theme.PRESET['dark-modern'];
  const light = Theme.PRESET['light-modern'];
  assert.equal(dark.mode, 'sombre');
  assert.deepEqual([dark.bg, dark.elev1, dark.text, dark.border, dark.accent], ['#1f1f1f', '#181818', '#cccccc', '#2b2b2b', '#0078d4']);
  assert.equal(light.mode, 'clair');
  assert.deepEqual([light.bg, light.elev1, light.text, light.border, light.accent], ['#ffffff', '#f8f8f8', '#3b3b3b', '#e5e5e5', '#005fb8']);
  assert.equal(Theme.PRESETS.length, 13, 'les 11 autres thèmes restent');
  const r = Theme.reglagesParDefaut();
  assert.equal(r.presetSombre, 'dark-modern');
  assert.equal(r.presetClair, 'light-modern');
  r.univers = 'sobre';
  const { variables: v, accent } = Theme.calculerVariables(r);
  assert.equal(v['--bg'], '#1f1f1f');
  assert.equal(v['--accent'], '#0078d4', 'l’accent bleu de VS Code passe tel quel');
  assert.equal(accent.surAccent, '#ffffff');
});

test('thème : réglages automatiques selon l’univers (lecture 14 px et lignes dans « Sobre »)', () => {
  const r = Theme.reglagesParDefaut();
  r.univers = 'sobre';
  assert.equal(Theme.effectif(r, 'texte.taille'), 14);
  assert.equal(Theme.effectif(r, 'disposition.bulles'), 'lignes');
  assert.equal(Theme.effectif(r, 'disposition.arrondi'), 4);
  assert.equal(Theme.calculerVariables(r).variables['--font-size'], '14px');
  r.univers = 'hud';
  assert.equal(Theme.effectif(r, 'texte.taille'), 15);
  assert.equal(Theme.effectif(r, 'disposition.bulles'), 'bulles');
  r.texte.taille = 18;
  assert.equal(Theme.effectif(r, 'texte.taille'), 18, 'un choix de l’utilisateur l’emporte partout');
  const v = Theme.valider({ texte: { taille: 99 }, disposition: { bulles: 'bizarre', largeurPanneau: 5000, hauteurPanneau: 'x' } });
  assert.equal(v.texte.taille, 20);
  assert.equal(v.disposition.bulles, null);
  assert.equal(v.disposition.largeurPanneau, 900);
  assert.equal(v.disposition.hauteurPanneau, null);
});

test('thème : les réglages de la version 1 gardés aux anciens défauts passent en automatique', () => {
  const ancien = { version: 1, univers: 'sobre', presetSombre: 'nuit', presetClair: 'aube', texte: { taille: 15 }, disposition: { arrondi: 12, bulles: 'bulles' } };
  const v = Theme.valider(ancien);
  assert.equal(v.version, 2);
  assert.equal(v.presetSombre, 'dark-modern');
  assert.equal(v.presetClair, 'light-modern');
  assert.equal(v.texte.taille, null);
  assert.equal(v.disposition.arrondi, null);
  assert.equal(v.disposition.bulles, null);
  const choisi = Theme.valider({ version: 1, presetSombre: 'dracula', texte: { taille: 17 }, disposition: { bulles: 'lignes' } });
  assert.equal(choisi.presetSombre, 'dracula', 'un vrai choix est gardé');
  assert.equal(choisi.texte.taille, 17);
  assert.equal(choisi.disposition.bulles, 'lignes');
  assert.equal(Theme.valider({ version: 2, presetSombre: 'nuit' }).presetSombre, 'nuit', 'version 2 : rien n’est migré');
});
