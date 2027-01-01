import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decouperMarkdown, pointDeCoupe } from '../page/markdown.js';

const EXEMPLES = [
  'Bonjour **toi**.\n\nVoici la liste :\n- un\n- deux\n  suite\n\n1. a\n2. b\n\n## Titre\n\nFin.',
  'Code :\n\n```js\nconst a = 1;\n\nconst b = 2;\n```\n\nAprès le code.\n\n',
  'Ligne\r\n\r\nAutre `code` ligne\r\n- puce\r\n\r\n```\r\nx\r\n\r\ny\r\n```\r\nfin',
  '```\nbloc jamais fermé\n\nencore\n',
  '- a\n\n- b\n\ntexte\n\n\n\nplus loin',
  '',
];

test('pointDeCoupe : couper là ne change pas le découpage', () => {
  for (const t of EXEMPLES) {
    for (let n = 0; n <= t.length; n++) {
      const debut = t.slice(0, n);
      const i = pointDeCoupe(debut);
      assert.deepEqual([...decouperMarkdown(debut.slice(0, i)), ...decouperMarkdown(debut.slice(i))],
        decouperMarkdown(debut), JSON.stringify(debut));
    }
  }
});

test('pointDeCoupe : jamais dans un bloc de code ouvert', () => {
  assert.equal(pointDeCoupe('a\n\n```\nx\n\ny'), 3);
  assert.equal(pointDeCoupe('a\n\n```\nx\n```\n\nz'), 14);
  assert.equal(pointDeCoupe('sans ligne vide'), 0);
});

test('rendu en continu (blocs figés + fin redécoupée) = découpage complet, à chaque morceau', () => {
  for (const t of EXEMPLES) {
    let figes = 0;
    /** @type {any[]} */
    let blocsFiges = [];
    for (let n = 0; n <= t.length; n += 3) {
      const texte = t.slice(0, n);
      const coupe = pointDeCoupe(texte);
      if (coupe > figes) { blocsFiges = [...blocsFiges, ...decouperMarkdown(texte.slice(figes, coupe))]; figes = coupe; }
      assert.deepEqual([...blocsFiges, ...decouperMarkdown(texte.slice(figes))], decouperMarkdown(texte), JSON.stringify(texte));
    }
  }
});
