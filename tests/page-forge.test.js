import { test } from 'node:test';
import assert from 'node:assert/strict';
import { niveauRisque, commandeDestructrice, questionAutorisation, explicationAutorisation } from '../page/risque.js';
import {
  genreOutil, phraseAction, texteDe, grouperResume, phraseGroupe, detailGroupe, estCommandeTest, testsReussis,
  commandeCourte, precisionAction, cheminRelatif,
} from '../page/textes-actions.js';
import { resumeDiff, compterDiff, rendreDiff, compterGroupe } from '../page/diff.js';
import { grouperParDate, nomProjet } from '../page/barre-laterale.js';
import { decouperMarkdown, decouperLigne } from '../page/markdown.js';
import { dureeCourte } from '../page/conversation.js';

const bash = (command) => ({ outil: 'Bash', entree: { command } });

test('niveauRisque : lecture calme, commandes et hors projet à vérifier', () => {
  assert.equal(niveauRisque({ outil: 'Read', entree: { file_path: 'C:\\Users\\x\\.gitconfig' } }), 'lecture');
  assert.equal(niveauRisque({ outil: 'Grep', entree: { pattern: 'x' } }), 'lecture');
  assert.equal(niveauRisque(bash('node -e "console.log(1)"')), 'verifier');
  assert.equal(niveauRisque(bash('git push origin develop')), 'verifier');
  assert.equal(niveauRisque(bash('git log --format=%H -n 3')), 'verifier', '« format » dans une option ne compte pas');
  assert.equal(niveauRisque(bash('npm run format')), 'verifier');
  assert.equal(niveauRisque({ outil: 'Write', entree: { file_path: 'D:\\ailleurs\\a.txt' } }), 'verifier');
  assert.equal(niveauRisque({ outil: 'WebFetch', entree: { url: 'https://example.com' } }), 'verifier');
  assert.equal(niveauRisque({ outil: 'mcp__autre__outil', entree: {} }), 'verifier');
  assert.equal(niveauRisque({ outil: 'PowerShell', entree: { command: 'Get-ChildItem' } }), 'verifier');
});

test('niveauRisque : commandes destructrices → attention', () => {
  for (const c of [
    'rm -rf build', 'rm fichier.txt', 'rmdir /s /q build', 'del /f a.txt', 'cd build && rm -r *',
    'Remove-Item -Recurse -Force .\\dist', 'Get-ChildItem *.log | Remove-Item',
    'git push --force origin main', 'git push -f', 'git push origin +main', 'git push --force-with-lease',
    'git reset --hard HEAD~1', 'git clean -fdx', 'git checkout -- .', 'git branch -D vieux',
    'format D:', 'psql -c "DROP DATABASE prod"', 'echo "drop table eleves;" | sqlite3 a.db',
    'find . -name "*.tmp" -delete', 'sudo rm -rf /tmp/x', 'cmd /c del a.txt', 'powershell -Command Remove-Item a.txt',
    'ls\nrm -rf node_modules',
  ]) {
    assert.equal(niveauRisque(bash(c)), 'attention', c);
  }
  assert.equal(niveauRisque({ outil: 'PowerShell', entree: { command: 'Remove-Item C:\\temp\\x -Recurse' } }), 'attention');
});

test('niveauRisque : destructeurs cachés dans une enveloppe, une boucle ou une redirection → attention', () => {
  for (const c of [
    'gci *.bak | ForEach-Object { Remove-Item $_ }', 'gci | % { ri $_ }', 'echo $(rm -rf x)', 'echo `rm -rf x`',
    'bash -c "rm -rf x"', 'sh -c \'rm x\'', 'iex "Remove-Item x"', 'Invoke-Expression "rm x"',
    'Invoke-Command -ScriptBlock { Remove-Item x }', 'find . -exec rm {} +', 'find . -name a | xargs rm',
    'git -C repo push -f', 'git -c user.name=x push --force', 'git --git-dir=.git reset --hard',
    'cmd /s /c del x', 'cmd /c format D:', 'echo hi > file', 'node build.js >sortie.txt', 'Set-Content x y',
    'Out-File -FilePath a.txt', 'Clear-Content a.txt', 'Move-Item -Force a b', 'robocopy a b /MIR',
    'robocopy a b /purge', 'rsync -a --delete a b', 'cp -f a b', 'cp -rf a b', 'Copy-Item -Force a b',
    'pwsh -NoProfile -c "Remove-Item x"', 'git push -d origin vieille',
  ]) {
    assert.equal(niveauRisque(bash(c)), 'attention', c);
    assert.equal(niveauRisque({ outil: 'PowerShell', entree: { command: c } }), 'attention', c);
  }
});

test('niveauRisque : commandes inoffensives → verifier', () => {
  for (const c of [
    'git status', 'ls', 'npm test', 'echo hi >> log', 'node -e "1"', 'npm test 2>&1 | tail',
    'npm test > $null', 'npm test >/dev/null 2>&1', 'cmd /c dir > nul', 'node -e "[1].map(x => x)"',
    'git log -n 3', 'git diff HEAD~1', 'Copy-Item a b', 'cp a b', 'mv a b', 'robocopy a b /E',
    'rsync -a a b', 'git -C repo status',
  ]) {
    assert.equal(niveauRisque(bash(c)), 'verifier', c);
  }
});

test('commandeDestructrice : pas de faux positif sur les mots qui contiennent rm/del', () => {
  // `echo rm` est désormais signalé : chaque mot compte (une fausse alerte vaut mieux qu'un oubli).
  for (const c of ['npm run build', 'node --test', 'git status', 'git restore --staged a.js', 'cat model.py', 'python delete_test.py', 'terraform plan']) {
    assert.equal(commandeDestructrice(c), false, c);
  }
});

test('questions et explications d’autorisation en français simple', () => {
  assert.equal(questionAutorisation('Bash'), 'Autoriser cette commande ?');
  assert.equal(questionAutorisation('Read'), 'Autoriser cette lecture ?');
  assert.equal(questionAutorisation('Edit'), 'Autoriser cette modification ?');
  assert.match(explicationAutorisation(bash('rm -rf build')), /définitive/);
  assert.match(explicationAutorisation(bash('ls')), /lancer une commande/);
});

test('genreOutil : types des actions', () => {
  assert.equal(genreOutil('Read'), 'lecture');
  for (const n of ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']) assert.equal(genreOutil(n), 'modif');
  assert.equal(genreOutil('Bash'), 'commande');
  assert.equal(genreOutil('PowerShell'), 'commande');
  assert.equal(genreOutil('Grep'), 'recherche');
  assert.equal(genreOutil('Glob'), 'recherche');
  assert.equal(genreOutil('Agent'), 'agent');
  assert.equal(genreOutil('Task'), 'agent');
  assert.equal(genreOutil('WebFetch'), 'web');
  assert.equal(genreOutil('WebSearch'), 'web');
  assert.equal(genreOutil('TodoWrite'), 'autre');
});

test('phraseAction : présent, puis passé quand le résultat arrive', () => {
  const lire = { nom: 'Read', entree: { file_path: 'C:\\p\\backend\\quiz_service.py' } };
  assert.equal(texteDe(phraseAction(lire, false)), 'Je lis quiz_service.py');
  assert.equal(texteDe(phraseAction(lire, true)), "J'ai lu quiz_service.py");
  assert.ok(phraseAction(lire, false).some((m) => m.code && m.texte === 'quiz_service.py'));
  assert.equal(texteDe(phraseAction({ nom: 'Edit', entree: { file_path: '/a/b.js' } }, false)), 'Je modifie b.js');
  assert.equal(texteDe(phraseAction({ nom: 'Write', entree: { file_path: '/a/b.js' } }, true)), "J'ai modifié b.js");
  assert.equal(texteDe(phraseAction({ nom: 'Bash', entree: { command: 'node -e "console.log(1)"' } }, false)), 'Je lance : node -e "console.log(1)"');
  assert.equal(texteDe(phraseAction({ nom: 'Bash', entree: { command: 'npm test' } }, true)), "J'ai lancé : npm test");
  assert.equal(texteDe(phraseAction({ nom: 'Grep', entree: { pattern: 'tirage' } }, false)), 'Je cherche « tirage »');
  assert.equal(texteDe(phraseAction({ nom: 'Glob', entree: { pattern: '**/*.js' } }, true)), "J'ai cherché « **/*.js »");
  assert.equal(texteDe(phraseAction({ nom: 'Agent', entree: { description: 'vérifier les usages' } }, false)), 'Je délègue : vérifier les usages');
  assert.equal(texteDe(phraseAction({ nom: 'WebFetch', entree: { url: 'https://code.claude.com/docs' } }, false)), 'Je consulte code.claude.com');
  assert.equal(texteDe(phraseAction({ nom: 'WebSearch', entree: { query: 'vitest' } }, true)), "J'ai cherché sur le web « vitest »");
  assert.equal(texteDe(phraseAction({ nom: 'TodoWrite', entree: {} }, false)), 'TodoWrite');
});

test('commandeCourte : première ligne, 60 caractères au plus', () => {
  assert.equal(commandeCourte('ls -la'), 'ls -la');
  assert.equal(commandeCourte('echo a\necho b'), 'echo a…');
  assert.equal(commandeCourte('x'.repeat(80)), `${'x'.repeat(60)}…`);
  assert.equal(precisionAction({ nom: 'Read', entree: { file_path: 'C:\\p\\src\\a.js' } }), 'C:/p/src');
  assert.equal(precisionAction({ nom: 'Read', entree: { file_path: 'C:\\p\\src\\a.js' } }, 'C:\\P'), 'src');
  assert.equal(precisionAction({ nom: 'Edit', entree: { file_path: 'C:\\p\\a.js' } }, 'C:\\p'), 'racine du projet');
  assert.equal(cheminRelatif('D:\\ailleurs\\x', 'C:\\p'), 'D:/ailleurs/x');
});

test('grouperResume : actions semblables qui se suivent regroupées, en cours / échec / sous-agent seuls', () => {
  const a = (id, nom, statut = 'ok') => ({ id, nom, entree: { file_path: `/x/${id}.py`, command: 'ls' }, statut });
  const g = grouperResume([a('1', 'Read'), a('2', 'Read'), a('3', 'Read'), a('4', 'Grep'), a('5', 'Read'), a('6', 'Read', 'ko'), a('7', 'Read'), a('8', 'Read', 'cours'), a('9', 'Agent'), a('10', 'Agent')]);
  assert.deepEqual(g.map((x) => [x.genre, x.actions.map((y) => y.id)]), [
    ['lecture', ['1', '2', '3']], ['recherche', ['4']], ['lecture', ['5']], ['lecture', ['6']], ['lecture', ['7']], ['lecture', ['8']],
    ['agent', ['9']], ['agent', ['10']],
  ]);
  assert.equal(phraseGroupe('lecture', 3), "J'ai lu 3 fichiers");
  assert.equal(phraseGroupe('commande', 2), "J'ai lancé 2 commandes");
  assert.equal(phraseGroupe('modif', 2), "J'ai modifié 2 fichiers");
  assert.equal(detailGroupe(g[0].actions), '1.py · 2.py · 3.py');
});

test('estCommandeTest / testsReussis : MISSION ACCOMPLIE seulement pour des tests réussis', () => {
  for (const c of ['pytest -k quiz', 'npm test', 'npm run test', 'node --test "tests/**/*.test.js"', 'npx vitest run', 'cd backend && pytest', 'jest --watchAll=false']) {
    assert.ok(estCommandeTest(c), c);
  }
  for (const c of ['npm run build', 'node -e "console.log(1)"', 'echo test', 'git log']) assert.ok(!estCommandeTest(c), c);
  assert.ok(testsReussis({ nom: 'Bash', entree: { command: 'npm test' }, statut: 'ok' }));
  assert.ok(!testsReussis({ nom: 'Bash', entree: { command: 'npm test' }, statut: 'ko' }));
  assert.ok(!testsReussis({ nom: 'Read', entree: { command: 'npm test' }, statut: 'ok' }));
});

test('resumeDiff : phrase simple à partir des lignes', () => {
  const d = (...genres) => ({ fichier: 'a.py', lignes: genres.map((g) => ({ genre: g, texte: 'x' })) });
  assert.equal(resumeDiff(d('-', '+', '+', '+', '+', ' ')), '1 ligne retirée, 4 ajoutées');
  assert.equal(resumeDiff(d('+')), '1 ligne ajoutée');
  assert.equal(resumeDiff(d('+', '+', '+')), '3 lignes ajoutées');
  assert.equal(resumeDiff(d('-', '-')), '2 lignes retirées');
  assert.equal(resumeDiff(d('-', '+')), '1 ligne retirée, 1 ajoutée');
  assert.equal(resumeDiff(d(' ')), 'Aucune ligne changée');
  assert.equal(resumeDiff(/** @type {any} */ (null)), 'Aucune ligne changée');
  assert.deepEqual(compterDiff(d('-', '+', '+')), { plus: 2, moins: 1 });
});

test('rendreDiff : en-tête du fichier et lignes dans .diff-defile, tout échappé', () => {
  const html = rendreDiff({ fichier: 'a<b>.py', lignes: [{ genre: '+', texte: '<script>' }] });
  assert.ok(html.includes('class="diff-defile"'));
  assert.ok(html.includes('a&lt;b&gt;.py'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(!html.includes('<script>'));
});

test('grouperParDate : Aujourd’hui / Hier / Cette semaine / Plus ancien (heure locale)', () => {
  const maintenant = new Date(2026, 11, 30, 15, 0).getTime();
  const iso = (j, h = 10) => new Date(2026, 11, j, h, 0).toISOString();
  const sessions = [
    { id: 'a', date: iso(30, 9) }, { id: 'b', date: iso(30, 0) }, { id: 'c', date: iso(29, 23) }, { id: 'd', date: iso(29, 1) },
    { id: 'e', date: iso(26) }, { id: 'f', date: iso(24) }, { id: 'g', date: iso(23) }, { id: 'h', date: 'pas une date' },
  ];
  assert.deepEqual(grouperParDate(sessions, maintenant).map((g) => [g.groupe, g.sessions.map((s) => s.id)]), [
    ["Aujourd'hui", ['a', 'b']], ['Hier', ['c', 'd']], ['Cette semaine', ['e', 'f']], ['Plus ancien', ['g', 'h']],
  ]);
  assert.deepEqual(grouperParDate([{ id: 'x', date: iso(30) }], maintenant).map((g) => g.groupe), ["Aujourd'hui"]);
  assert.deepEqual(grouperParDate([], maintenant), []);
  assert.equal(nomProjet('C:\\Users\\x\\mon-projet'), 'mon-projet');
});

test('decouperMarkdown : paragraphes, listes, blocs de code, `code` et **gras**, sans HTML', () => {
  const b = decouperMarkdown("Bonjour **toi**\nsuite `a<b>`\n\n- un\n- deux\n\n1. premier\n2. second\n\n```js\nconst x = '<i>';\n```\n# Titre");
  assert.deepEqual(b.map((x) => x.type), ['p', 'liste', 'liste', 'bloc', 'titre']);
  assert.deepEqual(/** @type {any} */ (b[0]).lignes[0], [{ type: 'texte', texte: 'Bonjour ' }, { type: 'gras', texte: 'toi' }]);
  assert.deepEqual(/** @type {any} */ (b[0]).lignes[1], [{ type: 'texte', texte: 'suite ' }, { type: 'code', texte: 'a<b>' }]);
  assert.equal(/** @type {any} */ (b[1]).ordonnee, false);
  assert.equal(/** @type {any} */ (b[2]).ordonnee, true);
  assert.equal(/** @type {any} */ (b[3]).texte, "const x = '<i>';");
  assert.deepEqual(decouperLigne('<b>gras</b>'), [{ type: 'texte', texte: '<b>gras</b>' }]);
  assert.deepEqual(decouperMarkdown(''), []);
});

test('dureeCourte', () => {
  assert.equal(dureeCourte(8400), '8 s');
  assert.equal(dureeCourte(65000), '1 min 05');
  assert.equal(dureeCourte(3720000), '1 h 02');
  assert.equal(dureeCourte(-5), '0 s');
});

test('compterGroupe : total +/− d’un groupe de modifications, null sans diff', () => {
  const d = (lignes) => ({ diff: { fichier: 'a', lignes } });
  assert.deepEqual(compterGroupe([
    d([{ genre: '+', texte: 'a' }, { genre: '+', texte: 'b' }]),
    d([{ genre: '-', texte: 'x' }, { genre: '+', texte: 'y' }, { genre: ' ', texte: 'z' }]),
    { diff: null },
  ]), { plus: 3, moins: 1 });
  assert.equal(compterGroupe([{ diff: null }, {}]), null);
});
