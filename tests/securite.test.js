import test from 'node:test';
import assert from 'node:assert/strict';
import { creerJeton, hoteAutorise, origineAutorisee, jetonValide } from '../serveur/securite.js';

test('creerJeton: 64 caractères hex, différent à chaque appel', () => {
  const a = creerJeton();
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.notEqual(a, creerJeton());
});

test('hoteAutorise', () => {
  assert.equal(hoteAutorise('127.0.0.1:4317', 4317), true);
  assert.equal(hoteAutorise('localhost:4317', 4317), true);
  assert.equal(hoteAutorise('evil.com:4317', 4317), false);
  assert.equal(hoteAutorise('127.0.0.1:80', 4317), false);
  assert.equal(hoteAutorise(undefined, 4317), false);
});

test('origineAutorisee', () => {
  assert.equal(origineAutorisee('http://localhost:4317', 4317), true);
  assert.equal(origineAutorisee('http://127.0.0.1:4317', 4317), true);
  assert.equal(origineAutorisee('http://evil.com', 4317), false);
  assert.equal(origineAutorisee(undefined, 4317), false);
});

test('jetonValide', () => {
  assert.equal(jetonValide('abc', 'abc'), true);
  assert.equal(jetonValide('abd', 'abc'), false);
  assert.equal(jetonValide(undefined, 'abc'), false);
  assert.equal(jetonValide('ab', 'abc'), false);
});
