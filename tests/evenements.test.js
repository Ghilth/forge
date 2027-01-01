import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { traduire, SORTIE_MAX_LIGNES } from '../serveur/evenements.js';

function fixture(nom) {
  const brut = readFileSync(new URL(`./fixtures/${nom}.jsonl`, import.meta.url), 'utf8');
  return brut.split(/\r?\n/).filter(Boolean).flatMap((l) => traduire(l));
}

test('texte-simple : init, texte, fin ok', () => {
  const ev = fixture('texte-simple');
  const init = ev.find((e) => e.type === 'init');
  assert.equal(init.sessionId, 'b21a4dee-00d5-45a5-a31b-b90afa389307');
  assert.ok(ev.some((e) => e.type === 'texte' && e.delta.length > 0));
  assert.ok(ev.some((e) => e.type === 'message' && e.texte.includes('Bonjour')));
  const fin = ev.find((e) => e.type === 'fin');
  assert.equal(fin.ok, true);
  assert.equal(typeof fin.cout, 'number');
});

test('lecture-et-edition : outil et diff', () => {
  const ev = fixture('lecture-et-edition');
  const outils = ev.filter((e) => e.type === 'outil');
  assert.ok(outils.some((o) => o.nom === 'Write' && o.resume === 'Modifié a.txt'));
  assert.ok(outils.some((o) => o.nom === 'Edit' && o.resume === 'Modifié a.txt'));
  const res = ev.filter((e) => e.type === 'resultat-outil');
  // création : diff fabriqué depuis content
  const creation = res[0].diff;
  assert.equal(creation.fichier, 'a.txt');
  assert.deepEqual(creation.lignes, [
    { genre: '+', texte: 'un' },
    { genre: '+', texte: 'deux' },
  ]);
  // édition : structuredPatch, sans la ligne « No newline »
  const edition = res[1].diff;
  assert.equal(edition.fichier, 'a.txt');
  assert.ok(edition.lignes.some((l) => l.genre === '-' && l.texte === 'deux'));
  assert.ok(edition.lignes.some((l) => l.genre === '+' && l.texte === 'trois'));
  assert.ok(!edition.lignes.some((l) => l.texte.includes('No newline')));
  assert.equal(res[1].id, outils[1].id);
});

test('sous-agent : outils internes rattachés au parent', () => {
  const ev = fixture('sous-agent');
  const agent = ev.find((e) => e.type === 'outil' && e.nom === 'Agent');
  assert.equal(agent.parent, null);
  assert.equal(agent.resume, 'Sous-agent : Read a.txt contents');
  const interne = ev.find((e) => e.type === 'outil' && e.nom === 'Read');
  assert.equal(interne.parent, agent.id);
  assert.match(interne.resume, /^Lu a\.txt$/);
  // le prompt du sous-agent n'est pas un résultat d'outil
  const resInterne = ev.filter((e) => e.type === 'resultat-outil' && e.parent === agent.id);
  assert.equal(resInterne.length, 1);
  assert.equal(resInterne[0].sortie.includes('trois'), true);
  // pas de texte en flux pour un sous-agent, résultat de l'Agent sans diff
  const resAgent = ev.find((e) => e.type === 'resultat-outil' && e.id === agent.id);
  assert.equal(resAgent.parent, null);
  assert.equal(resAgent.diff, null);
});

test('commandes : résumé, refus en erreur', () => {
  const ok = fixture('commande-autorisee');
  assert.ok(ok.some((e) => e.type === 'outil' && e.nom === 'Bash' && e.resume.startsWith('Commande : ')));
  const refus = fixture('commande-refusee');
  const r = refus.find((e) => e.type === 'resultat-outil');
  assert.equal(r.ok, false);
  assert.match(r.sortie, /Refusé/);
});

test('erreur : is_error fait fin.ok false malgré subtype success', () => {
  const fin = fixture('erreur').find((e) => e.type === 'fin');
  assert.equal(fin.ok, false);
  assert.match(fin.erreur, /Not logged in/);
  const reprise = fixture('erreur-reprise').find((e) => e.type === 'fin');
  assert.equal(reprise.ok, false);
  assert.match(reprise.erreur, /No conversation found/);
});

test('pensée vide ignorée, CRLF toléré', () => {
  const ev = fixture('sous-agent');
  assert.ok(!ev.some((e) => e.type === 'message' && e.texte === ''));
  assert.deepEqual(traduire('{"type":"inconnu"}\r'), []);
});

test('tronque-sortie-longue', () => {
  const sortie = Array.from({ length: 5000 }, (_, i) => `ligne ${i}`).join('\n');
  const ligne = JSON.stringify({
    type: 'user',
    parent_tool_use_id: null,
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: sortie }] },
  });
  const [ev] = traduire(ligne);
  const lignes = ev.sortie.split('\n');
  assert.equal(SORTIE_MAX_LIGNES, 200);
  assert.equal(lignes.length, 201);
  assert.equal(lignes[200], '… (4800 lignes masquées)');
  assert.equal(lignes[0], 'ligne 0');
});

test('diff tronqué aussi, repli old_string/new_string absent de tool_use_result', () => {
  const contenu = Array.from({ length: 300 }, (_, i) => `l${i}`).join('\n');
  const [ev] = traduire(JSON.stringify({
    type: 'user',
    parent_tool_use_id: null,
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: 'ok' }] },
    tool_use_result: { type: 'create', filePath: 'C:/x/gros.txt', content: contenu, structuredPatch: [], originalFile: null },
  }));
  assert.equal(ev.diff.lignes.length, 201);
  assert.equal(ev.diff.lignes[200].texte, '… (100 lignes masquées)');
});

test('ligne-invalide-ignoree', () => {
  assert.deepEqual(traduire(''), []);
  assert.deepEqual(traduire('Warning: x'), []);
  assert.deepEqual(traduire('{"type":"inconnu"}'), []);
  assert.deepEqual(traduire('{"type":"assistant"'), []);
});

test('résumés : commande longue tronquée, Grep, repli nom', () => {
  const mk = (nom, input) => traduire(JSON.stringify({
    type: 'assistant', parent_tool_use_id: null,
    message: { content: [{ type: 'tool_use', id: 'x', name: nom, input }] },
  }))[0];
  assert.equal(mk('Bash', { command: 'a'.repeat(200) }).resume, 'Commande : ' + 'a'.repeat(80) + '…');
  assert.equal(mk('Grep', { pattern: 'foo' }).resume, 'Cherché « foo »');
  assert.equal(mk('Glob', { pattern: '*.js' }).resume, 'Cherché « *.js »');
  assert.equal(mk('WebFetch', {}).resume, 'WebFetch');
  assert.equal(mk('Read', { file_path: 'C:\\a\\b\\fichier.py' }).resume, 'Lu fichier.py');
});

test('forme-inattendue-sans-exception', () => {
  const lignes = [
    '{"type":"assistant","message":{"content":[null]}}',
    '{"type":"user","message":{"content":[null]}}',
    '{"type":"user","message":null}',
    '{"type":"result"}',
    '{"type":"assistant","message":{"content":"texte"}}',
    '{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"t","content":null}]},"tool_use_result":{"filePath":"a","structuredPatch":[{"lines":[1,null]}]}}',
    'null',
    '42',
  ];
  for (const l of lignes) assert.ok(Array.isArray(traduire(l)), l);
});
