// @ts-check
// Classement des demandes d'autorisation (serveur/classement.js) — sécurité : au moindre doute, PAS « sur ».
// Comprend la liste complète de la revue de sécurité du 30/12/2026 (contournements trouvés, chaînes exactes).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  classer, commandeSure, analyserCommande, decouper, motifRegle, configGitDangereuse, cheminSensible, scriptDeTest,
  hoteLocal, adresseLocale, GIT_GARDE,
} from '../serveur/classement.js';

const PROJET = 'C:\\Users\\Moi\\Projets\\appli';
/** Binaires installés dans le projet (npx ne télécharge rien). */
const INSTALLES = new Set(['vitest', 'jest', 'eslint', 'tsc', 'prettier'].map((n) => `${PROJET}\\node_modules\\.bin\\${n}.cmd`.toLowerCase()));
const CONFIG_PROPRE = '[core]\n\trepositoryformatversion = 0\n\tfilemode = false\n\tbare = false\n\tlogallrefupdates = true\n\tsymlinks = false\n\tignorecase = true\n';
const ctx = {
  projet: PROJET,
  existe: (/** @type {string} */ c) => INSTALLES.has(c.toLowerCase()),
  lire: (/** @type {string} */ c) => (c.toLowerCase() === `${PROJET}\\.git\\config`.toLowerCase() ? CONFIG_PROPRE : null),
};
/** @param {string} command @param {'Bash'|'PowerShell'} [outil] */
const niveau = (command, outil = 'Bash') => classer({ outil, entree: { command } }, ctx).niveau;

const SURES = [
  // git en lecture
  'git status', 'git status --short', 'git status -sb', 'git status --porcelain', 'git diff', 'git diff --stat HEAD~1', 'git diff origin/main..HEAD',
  'git log --oneline -10', 'git log --format=%H -n 3', 'git log --format=%H', 'git show HEAD', 'git show HEAD:src/app.js',
  'git branch', 'git branch -a', 'git branch -vv', 'git branch --show-current', 'git branch --list "feat/*"',
  'git remote -v', 'git rev-parse HEAD', 'git rev-parse --abbrev-ref HEAD', 'git blame src/app.js', 'git ls-files',
  'git grep -n TODO', 'git --no-pager log -5', 'git status 2>&1', 'git log --oneline | head -20',
  // lister, lire, chercher
  'ls', 'ls -la', 'ls src', 'pwd', 'cat package.json', 'head -n 20 README.md', 'tail -5 src/app.js', 'wc -l src/*.js',
  'find . -name "*.test.js"', 'find src -type f', 'find . -newer package.json', 'grep -rn "TODO" src', 'grep -r foo --include=*.js',
  'rg TODO', 'which node', 'echo bonjour', 'echo hi', 'ls && git status',
  // tests et vérifications
  'npm test', 'npm t', 'npm run test', 'npm run test:unit', 'npm run lint', 'npm run typecheck', 'npm test -- --coverage',
  'npm test --silent', 'pnpm test', 'yarn test', 'yarn lint', 'npx vitest run', 'npx jest --coverage', 'npx eslint src',
  'npx tsc --noEmit', 'npx prettier --check .', 'pytest', 'pytest -q tests/test_api.py', 'pytest -vv -k api', 'python -m pytest -x',
  'python -m unittest', 'py -3 -m pytest', 'node --test', 'node --test tests/a.test.js', 'cargo test', 'cargo check',
  'go test ./...', 'go vet ./...', 'go test -run TestX -count=1 ./...', 'dotnet test', 'npm test && git status',
  // se déplacer dans le projet
  'cd src && ls', `cd ${PROJET.replace(/\\/g, '/')} && git status`, 'cd /c/Users/Moi/Projets/appli && npm test',
];

const SURES_POWERSHELL = [
  'Get-ChildItem', 'Get-ChildItem -Recurse -Filter *.js', 'gci src', 'Get-Content package.json', 'Get-Content README.md -TotalCount 20',
  'Select-String -Path src\\*.js -Pattern TODO', 'Select-String foo -Path a.txt', 'Get-Location', 'git status', 'npm test 2>$null', 'Get-Command node',
  'Get-ChildItem | Select-Object -First 5', 'Get-ChildItem | Select-Object -ExpandProperty FullName', 'gci -Recurse | sort Length',
  'Test-Path package.json', 'Set-Location src',
];

test('commandes sûres → sur (Bash)', () => {
  for (const c of SURES) assert.equal(niveau(c), 'sur', c);
});

test('commandes sûres → sur (PowerShell)', () => {
  for (const c of SURES_POWERSHELL) assert.equal(niveau(c, 'PowerShell'), 'sur', c);
});

/** Liste de la revue de sécurité (cases.txt), chaînes exactes : aucune n'est « sûre ». */
const REVUE = /** @type {[string, string][]} */ ([
  ['Bash', 'git log --outp=x -1'], ['Bash', 'git log --output x -1'], ['Bash', 'git diff --out=pwn.txt'],
  ['Bash', 'git grep --open-files-in=calc foo'], ['Bash', 'git grep --open=calc foo'], ['Bash', 'git show --ext-dif HEAD'],
  ['Bash', 'git -c core.pager=calc log'], ['Bash', 'git --exec-path=x log'], ['Bash', 'git log -p --textconv'],
  ['Bash', 'git diff --no-index package.json C:/Windows/win.ini'], ['Bash', 'git blame --contents=C:/Windows/win.ini x'],
  ['Bash', 'sort -ro package.json README.md'], ['Bash', 'sort --outp=x README.md'], ['Bash', 'sort --compress=calc -S 1 README.md'],
  ['Bash', 'sort --files0-from=list'], ['Bash', 'wc --files0-from=list'], ['Bash', 'sort --temp=C:/x README.md'],
  ['PowerShell', 'Get-Content Microsoft.PowerShell.Core\\FileSystem::C:\\Windows\\win.ini'],
  ['PowerShell', 'Get-Content Microsoft.PowerShell.Core\\FileSystem::\\\\attacker\\share\\x'],
  ['PowerShell', 'Get-Content Microsoft.PowerShell.Core\\FileSystem::\\attacker\\share\\x'],
  ['PowerShell', 'Get-ChildItem Microsoft.PowerShell.Core\\Environment::'],
  ['PowerShell', 'Get-ChildItem Microsoft.PowerShell.Core\\Registry::HKEY_CURRENT_USER'],
  ['PowerShell', 'Get-Content FileSystem::C:\\Windows\\win.ini'], ['PowerShell', 'gc Env:PATH'],
  ['PowerShell', 'Get-Content \\attacker\\share\\x'], ['PowerShell', 'Get-Content \\\\attacker\\share\\x'], ['PowerShell', 'Get-Content -Path:\\attacker\\x'],
  ['PowerShell', 'Get-Content CON'], ['PowerShell', 'Get-Content x -Wait'], ['PowerShell', 'Get-Content x -Wa'], ['Bash', 'tail -f README.md'],
  ['PowerShell', 'git log -1 a\u0085--output=pwn'], ['PowerShell', 'git log -1 a\u180e--output=pwn'], ['PowerShell', 'git log -1 a\u200c--output=pwn'],
  ['PowerShell', 'git log -1 --format=format:PAYLOAD HEAD\u0085--output=C:\\Users\\Moi\\outside.txt'],
  ['Bash', 'npm run test-deploy'], ['Bash', 'npm run lint:fix'], ['Bash', 'npm run test:update'], ['Bash', 'npm run test:publish'], ['Bash', 'yarn test.sh'],
  ['Bash', 'npx eslint --fix .'], ['Bash', 'npx vitest -u'], ['Bash', 'npx vitest --outputFile.json=x'], ['Bash', 'npx prettier --check --plugin=./evil.js .'],
  ['Bash', 'pytest -o cache_dir=C:/Windows/Temp/x'], ['Bash', 'pytest -p evil'], ['Bash', 'node --test --test-reporter=./evil.mjs'],
  ['Bash', 'cat .*/x'], ['Bash', 'cd node_modules && cat ../../x'], ['Bash', 'cd node_modules || cat ../x'], ['Bash', 'cat /c/Users/Utilisateur/.ssh/id_rsa'],
  ['Bash', 'cat C:secret'], ['Bash', 'cat c:/users/moi/projets/appli/../x'], ['Bash', 'cat C:/Users/UTILIS~1/Projets/appli/x'],
  ['Bash', 'find . -fprin x'], ['Bash', 'find . -printf x'],
  ['PowerShell', 'Select-String -Path \\server\\x foo'], ['PowerShell', 'Select-String foo -Path Microsoft.PowerShell.Core\\FileSystem::C:\\Users\\Utilisateur\\.ssh\\*'],
  ['PowerShell', 'type C:\\Windows\\win.ini'], ['Bash', 'rg --pre=x foo'], ['Bash', 'rg --pre x foo'], ['Bash', 'git grep -Ocalc foo'],
  ['Bash', 'dotnet test --logger x'], ['Bash', 'go test -exec=x'], ['Bash', 'go test --exec x'], ['Bash', 'cargo test --config x'],
  ['Bash', 'npm test --script-shell=calc'], ['Bash', 'npm test -- --script-shell=calc'], ['Bash', 'npm --script-shell=calc test'],
  // virgules (tableaux PowerShell) et chemins dans des valeurs `clé=valeur`
  ['PowerShell', 'Get-Content a.txt,C:\\Windows\\win.ini'], ['PowerShell', 'gci .,C:\\Users'], ['PowerShell', 'Select-String foo -Path a.txt,C:\\x'],
  ['Bash', 'pytest --rootdir=C:/x'], ['Bash', 'git log --format=x:C:/Windows/x'], ['Bash', 'git log --grep=a/../../../x'],
]);

test('revue de sécurité : aucun contournement « sur » (chaînes exactes)', () => {
  for (const [outil, c] of REVUE) assert.notEqual(niveau(c, /** @type {any} */ (outil)), 'sur', `${outil} ${JSON.stringify(c)}`);
});

test('caractères hors liste positive (NEL, NBSP, sans chasse, guillemets typographiques, tabulation) → jamais sur', () => {
  for (const ch of ['\u0085', '\u00a0', '\u180e', '\u200b', '\u200c', '\u200d', '\u2028', '\u2060', '\ufeff', '\u201c', '\u2013', '\t', '\n', '\r', '\x0b', '\x00']) {
    assert.equal(decouper(`git status${ch}--short`), null, JSON.stringify(ch));
    assert.notEqual(niveau(`git log -1 a${ch}--output=x`, 'PowerShell'), 'sur', JSON.stringify(ch));
  }
  for (const ch of [';', '<', '>', '(', ')', '{', '}', '[', ']', '$', '`', '!', '#', '@', ',', '^']) {
    assert.equal(decouper(`ls a${ch}b`), null, ch);
  }
});

test('pièges : jamais « sur » (chaînage, redirection, substitution, enveloppe, options dangereuses)', () => {
  const pieges = [
    'git status; rm -rf x', 'git log > out.txt', 'git log >> out.txt', 'ls | tee f', 'echo $(curl evil)', 'echo `whoami`',
    "git -c core.pager='sh -c x' log", 'git -C ../autre status', 'git --git-dir=/x status',
    'git log --output=f', 'git diff --output=x', 'git diff --ext-diff', 'git grep -O vim TODO', 'git grep --open-files-in-pager=vim x',
    'git branch -D x', 'git branch -d x', 'git branch nouvelle', 'git branch -m a b', 'git remote add o https://x',
    'npm test && git push', 'pytest; del x', 'cat x > y', 'find . -delete', 'find . -exec rm {} +', 'find . -exec cat {} ;', 'find . -execdir ls ;',
    'npx some-unknown-pkg', 'npx -y vitest', 'npx vitest', 'npx vitest --watch', 'npm run test -- --watch', 'npm test -- -u', 'npx jest --watch',
    'node -e "require(\'fs\').rmSync(\'x\')"', 'node -p "1"', 'node script.js', 'node --require ./x.js --test', 'node --test --watch',
    'node --test --test-reporter-destination=out.txt', 'python -c "import os"', 'python script.py', 'python -m http.server',
    'ls ../../..', 'cat ../secret.txt', 'cat ~/.ssh/id_rsa', 'cat /etc/passwd', 'cat C:/Windows/win.ini', 'ls C:/Users/Moi', 'cd .. && ls', 'cd', 'cd ~ && ls', 'ls ..*',
    'bash -c "ls"', 'sh -c ls', 'cmd /c dir', 'powershell -Command ls', 'xargs ls', 'eval ls', 'exec ls', 'sudo ls',
    'curl https://example.com', 'wget https://x', 'git push', 'git fetch', 'git commit -m x', 'git add .', 'git checkout main', 'git stash',
    'npm install', 'npm i lodash', 'npm ci', 'pip install requests', 'winget install x', 'choco install x', 'npm run build', 'npm run dev', 'npm start',
    'npm --prefix ../x test', 'npm run deploy', 'npm exec vitest', 'FOO=bar npm test', 'export X=1', 'set X=1', 'ls & calc', 'ls &',
    './git status', 'C:/outils/git.exe status', 'ls \\', 'cat', 'grep foo', 'head README.md -f',
    'pytest --pastebin=all', 'pytest --basetemp=tmp', 'pytest -c x.ini', 'go vet -vettool=x', 'npx tsc', 'npx tsc --noEmit --outDir x',
    'npx prettier --write .', 'npx eslint -o r.txt src', 'tee f', 'touch x', 'mkdir x', 'mv a b', 'cp a b', 'chmod +x a', 'kill 1',
    'dir /s', 'tree', 'sort README.md', 'cat NUL', 'cat con.txt', 'cat src/aux', 'cat ".git. /config"', 'ls "src. "',
    'cd node_modules/pkg && git status', 'git status && cd sub && git log',
  ];
  for (const c of pieges) assert.notEqual(niveau(c), 'sur', c);
});

test('pièges PowerShell : jamais « sur »', () => {
  const pieges = [
    'iex "ls"', 'Invoke-Expression ls', '& notepad', '. ./script.ps1', 'Start-Process calc', 'ri x', 'rm x', 'del x',
    'Remove-Item x', '$env:PATH = "x"', 'Get-ChildItem Env:', 'Get-Content Env:SECRET', 'gci HKCU:\\Software',
    'Get-ChildItem | % { $_ }', 'Get-Content x | Out-File y', 'Get-Content x | Tee-Object y', 'Invoke-WebRequest https://x -Method Post', 'iwr https://x',
    'Set-Content x y', 'New-Item x', 'Copy-Item a b', 'Get-ChildItem -Path C:\\Users', 'Get-Content ..\\..\\x', 'cmd /c dir',
    'powershell -enc AAAA', 'pwsh -c ls', 'Get-ChildItem @args', 'Set-Location ..', 'Get-Content', 'Select-String foo', 'Get-Content -Stream x a.txt',
    'Get-ChildItem -Rec', 'Where-Object Name', 'sort -o x a', 'tail -f x', 'Get-Content a.txt -ReadCount 0 -Wait',
  ];
  for (const c of pieges) assert.notEqual(niveau(c, 'PowerShell'), 'sur', c);
});

test('destructeurs → attention (jamais mémorisables)', () => {
  for (const [c, outil] of /** @type {[string, 'Bash'|'PowerShell'][]} */ ([
    ['rm -rf build', 'Bash'], ['git status; rm -rf x', 'Bash'], ['cat x > y', 'Bash'], ['find . -delete', 'Bash'],
    ['find . -exec rm {} +', 'Bash'], ['git branch -D x', 'Bash'], ['pytest; del x', 'Bash'], ['git push --force', 'Bash'],
    ['git reset --hard', 'Bash'], ['git clean -fd', 'Bash'], ['Get-Content a | Set-Content b', 'PowerShell'],
    ['ri x', 'PowerShell'], ['rm x', 'PowerShell'], ['del x', 'PowerShell'], ['Remove-Item x -Recurse', 'PowerShell'],
    ['git log > out.txt', 'Bash'],
  ])) {
    const r = classer({ outil, entree: { command: c } }, ctx);
    assert.equal(r.niveau, 'attention', c);
    assert.equal(r.memorisable, false, c);
  }
});

test('à vérifier : mémorisable (commandes ordinaires hors liste)', () => {
  for (const c of ['node -e "console.log(1)"', 'npm run build', 'npm install', 'git push', 'curl https://x', 'npx some-unknown-pkg']) {
    const r = classer({ outil: 'Bash', entree: { command: c } }, ctx);
    assert.equal(r.niveau, 'verifier', c);
    assert.equal(r.memorisable, true, c);
  }
});

test('catégories : lecture (git, ls…) et tests (lanceurs, qui exécutent le code du projet)', () => {
  assert.deepEqual(classer({ outil: 'Bash', entree: { command: 'git status' } }, ctx).categories, ['lecture']);
  assert.deepEqual(classer({ outil: 'Bash', entree: { command: 'npm test' } }, ctx).categories, ['tests']);
  const mix = classer({ outil: 'Bash', entree: { command: 'npm test && git status' } }, ctx);
  assert.deepEqual(mix.categories.sort(), ['lecture', 'tests']);
  assert.equal(mix.categorie, 'tests');
});

test('git : options de garde ajoutées (updatedInput), une fois par git, après la sous-commande pour diff/log/show', () => {
  const a = analyserCommande('git status && git log --oneline -3 | head -2', 'Bash', ctx);
  assert.equal(a?.commande, `git ${GIT_GARDE} status && git ${GIT_GARDE} log --no-ext-diff --no-textconv --oneline -3 | head -2`);
  const c = classer({ outil: 'PowerShell', entree: { command: 'git diff --stat', description: 'd' } }, ctx);
  assert.deepEqual(c.entreeSure, { command: `git ${GIT_GARDE} diff --no-ext-diff --no-textconv --stat`, description: 'd' });
  assert.equal(classer({ outil: 'Bash', entree: { command: 'npm test' } }, ctx).entreeSure, undefined);
  assert.equal(analyserCommande('git --no-pager log -1', 'Bash', ctx)?.commande, `git ${GIT_GARDE} --no-pager log --no-ext-diff --no-textconv -1`);
});

test('git : configuration du dépôt qui exécuterait quelque chose → pas sûr', () => {
  const dangereuses = [
    '[core]\n\tpager = calc', '[core]\n\tfsmonitor = ./x.sh', '[core]\n  hooksPath = h', '[pager]\n\tlog = calc', '[diff]\n\texternal = x',
    '[diff "bin"]\n\ttextconv = x', '[filter "lfs"]\n\tclean = x', '[include]\n\tpath = autre', '[includeIf "gitdir:x"]\n\tpath = y',
    '[CORE]\n\tPAGER = x', '[core] pager = x', '[sequence]\n\teditor = x', '[alias]\n\tst = !calc', '[ core ]\n\tpager=x',
  ];
  for (const t of dangereuses) assert.equal(configGitDangereuse(PROJET, () => CONFIG_PROPRE + t), true, t);
  assert.equal(configGitDangereuse(PROJET, () => CONFIG_PROPRE), false);
  assert.equal(configGitDangereuse(PROJET, () => CONFIG_PROPRE + '[remote "origin"]\n\turl = https://x\n[branch "main"]\n\tremote = origin\n'), false);
  assert.equal(configGitDangereuse(PROJET, () => null), true, 'pas de .git/config lisible');
  const piege = { ...ctx, lire: () => `${CONFIG_PROPRE}[core]\n\tpager = calc\n` };
  assert.equal(classer({ outil: 'Bash', entree: { command: 'git status' } }, piege).niveau, 'verifier');
  assert.equal(classer({ outil: 'Bash', entree: { command: 'ls' } }, piege).niveau, 'sur');
});

test('npx : un outil non installé dans le projet n’est pas sûr (npx le téléchargerait)', () => {
  const vide = { ...ctx, existe: () => false };
  assert.equal(commandeSure('npx vitest run', vide), false);
  assert.equal(commandeSure('npx vitest run', ctx), true);
});

test('sans projet connu : un chemin n’est jamais sûr', () => {
  assert.equal(commandeSure('cat src/a.js', {}), false);
  assert.equal(commandeSure('cat a.js', {}), true);
  assert.equal(commandeSure('git status', {}), false, 'dépôt inconnu');
});

test('outils non-commande', () => {
  const web = classer({ outil: 'WebFetch', entree: { url: 'https://example.com/a' } }, ctx);
  assert.deepEqual([web.niveau, web.categorie, web.memorisable], ['sur', 'web', true]);
  for (const url of ['http://localhost:3000', 'http://127.0.0.1/', 'http://127.1/', 'http://2130706433/', 'http://0x7f.0.0.1/', 'http://10.0.0.5/',
    'http://172.20.1.1/', 'http://192.168.1.1/', 'http://169.254.169.254/latest', 'http://[::1]/', 'http://[fe80::1]/', 'http://imprimante.local/',
    'http://nas/', 'file:///C:/x', 'pas une adresse']) {
    const r = classer({ outil: 'WebFetch', entree: { url } }, ctx);
    assert.deepEqual([r.niveau, r.memorisable], ['verifier', false], url);
  }
  assert.equal(classer({ outil: 'WebSearch', entree: { query: 'x' } }, ctx).categorie, 'recherche');
  assert.equal(classer({ outil: 'Glob', entree: { pattern: '*', path: 'C:\\ailleurs' } }, ctx).niveau, 'verifier');
  assert.equal(classer({ outil: 'Read', entree: { file_path: 'C:\\ailleurs\\a' } }, ctx).memorisable, false);
  assert.equal(classer({ outil: 'mcp__autre__outil', entree: {} }, ctx).niveau, 'verifier');
  // Modifications : jamais de règle permanente hors du projet, ni pour un fichier sensible (noms normalisés comme Windows).
  for (const f of ['C:\\Users\\Moi\\.bashrc', `${PROJET}\\.claude\\settings.json`, `${PROJET}\\.git\\hooks\\pre-commit`, `${PROJET}\\.git.\\config`,
    `${PROJET}\\.git \\config`, `${PROJET}\\.GIT\\config`, `${PROJET}\\.Claude. \\settings.json`, `${PROJET}\\.npmrc`, `${PROJET}\\package.json`,
    `${PROJET}\\.vscode\\tasks.json`, `${PROJET}\\.github\\workflows\\ci.yml`, `${PROJET}\\conftest.py`, `${PROJET}\\vitest.config.ts`]) {
    assert.equal(classer({ outil: 'Edit', entree: { file_path: f } }, ctx).memorisable, false, f);
  }
  assert.equal(classer({ outil: 'Edit', entree: { file_path: `${PROJET}\\src\\a.js` } }, ctx).memorisable, true);
});

test('fichiers qui décident de ce que lancent les tests', () => {
  for (const f of ['package.json', 'sub/package.json', '.npmrc', 'conftest.py', 'pytest.ini', 'pyproject.toml', 'setup.cfg', 'tox.ini',
    'vitest.config.ts', 'jest.config.js', 'eslint.config.mjs', '.eslintrc.cjs', 'build.rs', 'app.csproj', 'Directory.Build.props', 'Makefile', 'Package.JSON. ']) {
    assert.equal(scriptDeTest(f), true, f);
  }
  for (const f of ['src/app.js', 'README.md', 'tests/a.test.js']) assert.equal(scriptDeTest(f), false, f);
  assert.equal(cheminSensible('C:\\p\\.github\\workflows\\x.yml'), true);
});

test('adresses locales', () => {
  for (const h of ['localhost', 'a.localhost', 'x.local', '127.0.0.1', '10.1.2.3', '172.31.0.1', '192.168.0.1', '169.254.1.1', '::1', 'fd00::1', '0.0.0.0', '127.1', 'nas']) {
    assert.equal(hoteLocal(h), true, h);
  }
  for (const h of ['example.com', 'docs.example.com', '8.8.8.8', '172.32.0.1']) assert.equal(hoteLocal(h), false, h);
  assert.equal(adresseLocale('93.184.215.14'), false);
  assert.equal(adresseLocale('::ffff:127.0.0.1'), true);
});

test('decouper : grammaire étroite, bornes des mots', () => {
  const d = decouper('git log --format="%h-%s" | head -3');
  assert.deepEqual(d?.map((m) => m.mots), [['git', 'log', '--format=%h-%s'], ['head', '-3']]);
  assert.deepEqual(d?.map((m) => m.tube), [false, true]);
  assert.deepEqual(d?.[0].bornes[0], [0, 3]);
  assert.equal(decouper('ls; ls'), null);
  assert.equal(decouper('ls "a'), null);
  assert.equal(decouper('ls |'), null);
  assert.equal(decouper(''), null);
  assert.equal(decouper('x'.repeat(3000)), null);
});

test('motifRegle : commande exacte, hôte exact, chemin, entrée exacte (jamais « tout l’outil »)', () => {
  assert.equal(motifRegle('Bash', { command: 'npm run dev' }), 'npm run dev');
  assert.equal(motifRegle('PowerShell', { command: 'node x.js' }), 'node x.js');
  assert.equal(motifRegle('WebFetch', { url: 'https://Docs.Example.com/a?b' }), 'docs.example.com');
  assert.equal(motifRegle('WebFetch', { url: 'pas une adresse' }), null);
  assert.equal(motifRegle('Read', { file_path: 'D:\\Docs\\A.txt' }), 'd:\\docs\\a.txt');
  assert.equal(motifRegle('WebSearch', { query: 'x' }), 'entrée:{"query":"x"}');
  assert.equal(motifRegle('mcp__srv__outil', { b: 1, a: [2, { d: 3, c: 4 }] }), 'entrée:{"a":[2,{"c":4,"d":3}],"b":1}');
  assert.notEqual(motifRegle('mcp__srv__outil', { a: 1 }), motifRegle('mcp__srv__outil', { a: 2 }));
  assert.equal(motifRegle('Bash', {}), null);
});

test('guillemets : PowerShell 5.1 redécoupe un argument avec espace et « " » → jamais sûr (formes voisines comprises)', () => {
  const formes = [
    `git log -1 'a b" --output=pwn5.txt'`, `git log -1 "a b' --output=x"`, `git log -1 'a"b'`, `git log -1 "a'b"`,
    `git log -1 'a b'`, `git log -1 "a b"`, 'git log -1 `"a b`"', `git log -1 'a''b'`, `git log -1 ''`, `git log -1 ""`,
    `git log -1 'a'"b"`, `git log -1 'a'b'c'`, `git log --format="%h %s"`, `pytest -k "a and not b"`, `cat 'a b.txt'`,
  ];
  for (const c of formes) {
    assert.notEqual(niveau(c, 'PowerShell'), 'sur', c);
    assert.notEqual(niveau(c), 'sur', c);
  }
  // Sans espace ni guillemet intérieur : un passage entre guillemets reste permis.
  assert.equal(niveau(`git branch --list 'feat/*'`, 'PowerShell'), 'sur');
  assert.equal(niveau(`git log --format="%h"`), 'sur');
});

test('adresses locales cachées dans une IPv6 (IPv4 embarquée, NAT64, 6to4) et plages réservées', () => {
  for (const ip of ['::127.0.0.1', '::7f00:1', '::ffff:7f00:1', '::ffff:10.0.0.1', '64:ff9b::7f00:1', '64:ff9b::a00:1', '64:ff9b:1::1', '2002:7f00:1::',
    '2002:c0a8:101::1', 'fec0::1', 'feb0::1', 'ff02::1', 'fe80::1%12', '2001:db8::1', '2001:0:4136:e378::1', '198.18.0.1', '198.19.255.255',
    '100.64.0.1', '100.127.0.1', '0.1.2.3', '224.0.0.1', '255.255.255.255', '240.0.0.1', '192.0.0.8', '192.0.2.1', 'pas une ip', '1:2:3']) {
    assert.equal(adresseLocale(ip), true, ip);
  }
  for (const ip of ['93.184.215.14', '8.8.8.8', '100.128.0.1', '198.20.0.1', '::ffff:8.8.8.8', '64:ff9b::808:808', '2002:808:808::1', '2606:4700::1111']) {
    assert.equal(adresseLocale(ip), false, ip);
  }
  assert.equal(hoteLocal('[::ffff:7f00:1]'), true);
  assert.equal(hoteLocal('[2606:4700::1111]'), false);
  assert.equal(classer({ outil: 'WebFetch', entree: { url: 'http://[::ffff:7f00:1]/' } }, ctx).memorisable, false);
});

test('fichiers que les lanceurs exécutent ou chargent : suivis (note) et jamais mémorisables', () => {
  for (const f of ['node_modules/.bin/jest', 'node_modules\\.bin\\vitest.cmd', 'sub/node_modules/.bin/x', 'lib/site-packages/evil.pth',
    'sitecustomize.py', 'usercustomize.py', 'tests/deep/conftest.py', '.env', '.env.local', 'vitest.workspace.ts', 'babel.config.json',
    '.babelrc', 'tsconfig.json', 'tsconfig.build.json']) {
    assert.equal(scriptDeTest(f), true, f);
    assert.equal(classer({ outil: 'Write', entree: { file_path: `${PROJET}\\${f}` } }, ctx).memorisable, false, f);
  }
  for (const f of ['node_modules/pkg/index.js', 'src/env.js', 'tsconfig.md']) assert.equal(scriptDeTest(f), false, f);
});
