import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signature, lignesResume, clesChangees, CacheNoeuds, placerEnfants } from '../page/rendu-incremental.js';

const act = (id, version = 0, enfants = []) => ({ id, version, enfants });

test('signature : change avec la version de l’action ou d’une sous-action', () => {
  const enfant = act('e', 0);
  const a = act('a', 1, [enfant]);
  const avant = signature(a);
  assert.equal(signature(a), avant);
  enfant.version++;
  assert.notEqual(signature(a), avant);
  assert.equal(signature(act('b', 3)), '3');
});

test('lignesResume + clesChangees : seules les lignes nouvelles ou changées sont à refaire', () => {
  const a = act('a'); const b = act('b'); const c = act('c');
  const g1 = [{ genre: 'lecture', actions: [a, b] }, { genre: 'commande', actions: [c] }];
  const l1 = lignesResume(g1);
  assert.deepEqual(l1.map((l) => l.cle), ['g-a', 'r-c']);
  const avant = new Map(l1.map((l) => [l.cle, l.sig]));
  assert.deepEqual(clesChangees(avant, lignesResume(g1)), [], 'rien n’a changé');
  c.version++; // résultat de la commande
  const d = act('d');
  const g2 = [...g1, { genre: 'modif', actions: [d] }];
  assert.deepEqual(clesChangees(avant, lignesResume(g2)), ['r-c', 'r-d']);
  // Une lecture de plus dans le groupe : la ligne du groupe change.
  const g3 = [{ genre: 'lecture', actions: [a, b, act('x')] }, { genre: 'commande', actions: [c] }];
  assert.deepEqual(clesChangees(avant, lignesResume(g3)), ['g-a', 'r-c']);
});

test('CacheNoeuds : même signature → même nœud, sinon nouveau nœud mis à la place', () => {
  const cache = new CacheNoeuds();
  let fabriques = 0;
  const remplaces = [];
  const fab = () => ({ n: ++fabriques });
  const n1 = cache.prendre('a', '0', fab, (x, y) => remplaces.push([x, y]));
  assert.equal(cache.prendre('a', '0', fab), n1);
  assert.equal(fabriques, 1);
  const n2 = cache.prendre('a', '1', fab, (x, y) => remplaces.push([x, y]));
  assert.notEqual(n2, n1);
  assert.deepEqual(remplaces, [[n1, n2]]);
  assert.deepEqual([...cache.signatures()], [['a', '1']]);
  cache.prendre('b', '0', fab);
  cache.garderSeulement(new Set(['b']));
  assert.deepEqual([...cache.signatures().keys()], ['b']);
  cache.vider();
  assert.equal(cache.signatures().size, 0);
});

test('placerEnfants : n’insère que ce qui manque, retire le reste', () => {
  const parent = {
    childNodes: /** @type {any[]} */ ([]), operations: 0,
    insertBefore(n, ref) {
      this.operations++;
      const i = this.childNodes.indexOf(n); if (i >= 0) this.childNodes.splice(i, 1);
      const j = ref === null ? this.childNodes.length : this.childNodes.indexOf(ref);
      this.childNodes.splice(j, 0, n);
    },
    removeChild(n) { this.operations++; this.childNodes.splice(this.childNodes.indexOf(n), 1); },
  };
  const [a, b, c] = [{}, {}, {}];
  placerEnfants(parent, [a, b]);
  assert.deepEqual(parent.childNodes, [a, b]);
  parent.operations = 0;
  placerEnfants(parent, [a, b, c]);
  assert.deepEqual(parent.childNodes, [a, b, c]);
  assert.equal(parent.operations, 1, 'seul le nouveau nœud est ajouté');
  placerEnfants(parent, [c]);
  assert.deepEqual(parent.childNodes, [c]);
});
