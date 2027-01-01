import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rendreDiff, echapper } from '../page/diff.js';

test('rendreDiff : lignes colorées et texte échappé', () => {
  const html = rendreDiff({ fichier: 'a.py', lignes: [{ genre: '-', texte: '<b>x' }, { genre: '+', texte: 'y' }] });
  assert.ok(html.includes('class="ligne moins"'));
  assert.ok(html.includes('&lt;b&gt;x'));
  assert.ok(html.includes('class="ligne plus"'));
  assert.ok(!html.includes('<b>'));
});

test('rendreDiff : ligne inchangée, nom de fichier échappé', () => {
  const html = rendreDiff({ fichier: '<i>"a".py', lignes: [{ genre: ' ', texte: 'z' }] });
  assert.ok(html.includes('class="ligne egal"'));
  assert.ok(!html.includes('<i>'));
  assert.ok(html.includes('&lt;i&gt;&quot;a&quot;.py'));
});

test('echapper : & < > " \' et texte vide', () => {
  assert.equal(echapper(`a&b<c>"d'`), 'a&amp;b&lt;c&gt;&quot;d&#39;');
  assert.equal(echapper(''), '');
  assert.equal(echapper(/** @type {any} */ (null)), '');
});

test('decisionReconnexion : session connue → rouvrir ; tour sans session → perdue ; inactive sans session → oublier ; sinon rien', async () => {
  const { decisionReconnexion } = await import('../page/conversation.js');
  assert.equal(decisionReconnexion({ sessionId: 's1', conversation: 'c1', occupe: true }), 'rouvrir');
  assert.equal(decisionReconnexion({ sessionId: null, conversation: 'c1', occupe: true }), 'perdue');
  assert.equal(decisionReconnexion({ sessionId: null, conversation: null, occupe: true }), 'perdue'); // ouverture en vol
  assert.equal(decisionReconnexion({ sessionId: null, conversation: 'c1', occupe: false }), 'oublier');
  assert.equal(decisionReconnexion({ sessionId: null, conversation: null, occupe: false }), 'rien');
});
