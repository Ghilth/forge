import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ajouterDicte, messageErreur, creerDictee } from '../page/micro.js';

test('ajouterDicte sépare par une espace', () => {
  assert.equal(ajouterDicte('', 'bonjour'), 'bonjour');
  assert.equal(ajouterDicte('bonjour', ' le monde'), 'bonjour le monde');
  assert.equal(ajouterDicte('ligne\n', 'suite'), 'ligne\nsuite');
  assert.equal(ajouterDicte('abc', '  '), 'abc');
});

test('messageErreur', () => {
  assert.match(messageErreur('not-allowed'), /Autorisez le micro/);
  assert.equal(messageErreur('no-speech'), '');
  assert.match(messageErreur('network'), /Internet/);
  assert.equal(messageErreur('xyz'), 'Dictée : erreur xyz');
});

test('sans API de navigateur : indisponible', () => {
  assert.equal(creerDictee({ lang: 'fr-FR', surTexte() {}, surErreur() {} }).disponible, false);
});

function fauxMoteur() {
  const instances = [];
  class Faux {
    constructor() { this.arretee = false; this.demarree = false; instances.push(this); }
    start() { if (Faux.echec) throw new Error('boum'); this.demarree = true; }
    stop() { this.arretee = true; }
  }
  Faux.echec = false;
  return { Faux, instances };
}
const resultat = (texte, final) => ({ resultIndex: 0, results: [Object.assign([{ transcript: texte }], { isFinal: final })] });

test('relâcher puis réappuyer vite : une seule instance vivante, l\'ancienne est ignorée', () => {
  const { Faux, instances } = fauxMoteur();
  const textes = [];
  const d = creerDictee({ lang: 'fr-FR', Moteur: Faux, surTexte: (p, f) => textes.push([p, f]), surErreur() {} });
  d.demarrer();
  d.arreter();
  d.demarrer();
  assert.equal(instances.length, 2);
  instances[0].onresult(resultat('vieux', true));
  instances[0].onend();
  assert.equal(instances.length, 2, 'pas de troisième instance');
  assert.deepEqual(textes, []);
  instances[1].onresult(resultat('neuf', true));
  assert.deepEqual(textes, [['', 'neuf']]);
  d.arreter();
  assert.equal(instances[1].arretee, true);
});

test('silence tant que maintenu : redémarre ; redémarrage en échec : erreur signalée', () => {
  const { Faux, instances } = fauxMoteur();
  const erreurs = [];
  const d = creerDictee({ lang: 'fr-FR', Moteur: Faux, surTexte() {}, surErreur: (m) => erreurs.push(m) });
  d.demarrer();
  instances[0].onend();
  assert.equal(instances.length, 2);
  Faux.echec = true;
  instances[1].onend();
  assert.equal(erreurs.length, 1);
});
