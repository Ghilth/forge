// @ts-check
// Arbre des fichiers d'un projet (hologramme) : git ls-files, parcours de secours, plafond, liens refusés, API.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, symlink, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import http from 'node:http';
import { lireArbre, lireGitignore } from '../serveur/arbre-projet.js';
import { demarrerServeur } from '../serveur/index.js';

let gitPresent = true;
try { execFileSync('git', ['--version'], { stdio: 'ignore' }); } catch { gitPresent = false; }

/** @type {string} */ let base;
before(async () => { base = await mkdtemp(join(tmpdir(), 'forge-arbre-')); });
after(async () => { await rm(base, { recursive: true, force: true }); });

/** @param {string} dossier @param {Record<string, string>} fichiers */
async function remplir(dossier, fichiers) {
  for (const [c, contenu] of Object.entries(fichiers)) {
    const complet = join(dossier, ...c.split('/'));
    await mkdir(join(complet, '..'), { recursive: true });
    await writeFile(complet, contenu);
  }
}

/** @param {string} nom */
async function dossier(nom) { const d = join(base, nom); await mkdir(d, { recursive: true }); return d; }

/** Jonction (Windows, sans droits d'administrateur) ou lien symbolique de dossier. @param {string} cible @param {string} lien */
async function lienDossier(cible, lien) { await symlink(cible, lien, process.platform === 'win32' ? 'junction' : 'dir'); }

test('lireGitignore : motifs simples, dossiers, ancrage, négation ignorée', () => {
  const ign = lireGitignore('# commentaire\n*.log\n/secret.txt\ntmp/\ndocs/**/brouillon.md\n!garde.log\n');
  assert.equal(ign('a.log', false), true);
  assert.equal(ign('src/b.log', false), true);
  assert.equal(ign('secret.txt', false), true);
  assert.equal(ign('src/secret.txt', false), false, 'ancré à la racine');
  assert.equal(ign('tmp', true), true);
  assert.equal(ign('tmp', false), false, '« tmp/ » ne vise que les dossiers');
  assert.equal(ign('docs/a/b/brouillon.md', false), true);
  assert.equal(ign('docs/brouillon.md', false), true);
  assert.equal(ign('garde.log', false), true, 'négation ignorée : dans le doute, ignoré comme *.log');
  assert.equal(ign('src/app.js', false), false);
});

test('dépôt git : .gitignore respecté (git ls-files), nouveaux fichiers non ignorés inclus', { skip: !gitPresent && 'git absent' }, async () => {
  const d = await dossier('git');
  execFileSync('git', ['init', '-q'], { cwd: d });
  await remplir(d, {
    '.gitignore': 'secret.env\ngenere/\n', 'README.md': '# x', 'src/app.js': 'console.log(1)', 'src/lib/outil.ts': 'x',
    'secret.env': 'MOT=passe', 'genere/sortie.js': 'x', 'node_modules/dep/index.js': 'x',
  });
  execFileSync('git', ['add', 'README.md', '.gitignore'], { cwd: d });
  const a = await lireArbre(d);
  assert.equal(a.source, 'git');
  const chemins = a.fichiers.map((f) => f.chemin).sort();
  assert.deepEqual(chemins, ['.gitignore', 'README.md', 'src/app.js', 'src/lib/outil.ts']);
  const app = a.fichiers.find((f) => f.chemin === 'src/app.js');
  assert.deepEqual(app, { chemin: 'src/app.js', taille: 14, ext: 'js' });
  assert.equal(a.tronque, false);
  assert.ok(!JSON.stringify(a).includes('console.log'), 'jamais le contenu');
});

test('sans git : parcours avec la liste d’ignorés et le .gitignore de la racine', async () => {
  const d = await dossier('parcours');
  await remplir(d, {
    '.gitignore': '*.log\n', 'index.html': '<p>', 'js/a.js': 'a', 'trace.log': 'x', 'node_modules/x/y.js': 'x',
    '.git/config': 'x', 'dist/out.js': 'x', '__pycache__/m.pyc': 'x', '.venv/lib/z.py': 'x', 'sous/.next/k.js': 'x',
  });
  const a = await lireArbre(d, { git: false });
  assert.equal(a.source, 'parcours');
  assert.deepEqual(a.fichiers.map((f) => f.chemin), ['.gitignore', 'index.html', 'js/a.js']);
});

test('plafond : au plus N fichiers, niveaux du haut d’abord, « tronque » signalé', async () => {
  const d = await dossier('plafond');
  /** @type {Record<string, string>} */
  const f = { 'racine.txt': 'r' };
  for (let i = 0; i < 30; i++) f[`profond/a/b/f${String(i).padStart(2, '0')}.txt`] = 'x';
  await remplir(d, f);
  for (const git of [false, true]) {
    if (git && !gitPresent) continue;
    if (git) execFileSync('git', ['init', '-q'], { cwd: d });
    const a = await lireArbre(d, { max: 10, git });
    assert.equal(a.fichiers.length, 10);
    assert.equal(a.tronque, true);
    assert.equal(a.fichiers[0].chemin, 'racine.txt', 'le fichier de la racine reste');
  }
});

test('lien symbolique ou jonction vers l’extérieur : jamais suivi (git comme parcours)', async () => {
  const dehors = await dossier('dehors');
  await remplir(dehors, { 'secret.txt': 'secret' });
  const d = await dossier('liens');
  await remplir(d, { 'a.txt': 'a' });
  await lienDossier(dehors, join(d, 'lien'));
  const parcours = await lireArbre(d, { git: false });
  assert.deepEqual(parcours.fichiers.map((f) => f.chemin), ['a.txt']);
  if (gitPresent) {
    execFileSync('git', ['init', '-q'], { cwd: d });
    const g = await lireArbre(d);
    assert.equal(g.source, 'git');
    assert.deepEqual(g.fichiers.map((f) => f.chemin), ['a.txt'], 'git liste lien/secret.txt : FORGE l’écarte');
  }
});

test('.git/config dangereux (fsmonitor) : git n’est pas lancé, parcours à la place, rien n’est exécuté', { skip: !gitPresent && 'git absent' }, async () => {
  const d = await dossier('fsmonitor');
  execFileSync('git', ['init', '-q'], { cwd: d });
  await remplir(d, { 'a.txt': 'a', 'b/c.txt': 'c' });
  const temoin = join(d, 'EXECUTE.txt');
  const cmd = `node -e "require('fs').writeFileSync(process.argv[1], 'x')" ${JSON.stringify(temoin)}`;
  execFileSync('git', ['config', 'core.fsmonitor', cmd], { cwd: d });
  const a = await lireArbre(d);
  assert.equal(a.source, 'parcours', 'configuration dangereuse : pas de git');
  assert.deepEqual(a.fichiers.map((f) => f.chemin).sort(), ['a.txt', 'b/c.txt']);
  await assert.rejects(access(temoin), 'le fsmonitor n’a jamais tourné');
});

test('parcours borné : au-delà du nombre de dossiers, arbre partiel signalé, coupure déterministe', async () => {
  const d = await dossier('bornes');
  /** @type {Record<string, string>} */
  const f = {};
  for (let i = 0; i < 12; i++) f[`d${String(i).padStart(2, '0')}/x.txt`] = 'x';
  await remplir(d, f);
  const a = await lireArbre(d, { git: false, dossiersMax: 5 });
  const b = await lireArbre(d, { git: false, dossiersMax: 5 });
  assert.equal(a.tronque, true);
  assert.deepEqual(a.fichiers, b.fichiers);
  assert.deepEqual(a.fichiers.map((x) => x.chemin), ['d00/x.txt', 'd01/x.txt', 'd02/x.txt', 'd03/x.txt'], 'la racine + 4 dossiers');
});

/** @param {number} port @param {string} chemin @param {string|null} jeton */
function get(port, chemin, jeton) {
  return new Promise((ok, ko) => {
    const headers = /** @type {Record<string,string>} */ ({ Host: `127.0.0.1:${port}` });
    if (jeton) headers.Authorization = `Bearer ${jeton}`;
    http.get({ host: '127.0.0.1', port, path: chemin, headers }, (res) => {
      let t = '';
      res.setEncoding('utf8');
      res.on('data', (m) => { t += m; });
      res.on('end', () => ok({ statut: res.statusCode, corps: JSON.parse(t || '{}') }));
    }).on('error', ko);
  });
}

test('API /api/projet/arbre : jeton exigé, projets de la liste seulement', async () => {
  const donnees = await dossier('donnees');
  const ancien = process.env.MON_EDITEUR_DONNEES;
  process.env.MON_EDITEUR_DONNEES = donnees;
  const projet = await dossier('projet-api');
  await remplir(projet, { 'main.py': 'print(1)', 'pkg/mod.py': 'x' });
  const autre = await dossier('pas-dans-la-liste');
  const s = await demarrerServeur({ port: 0, ouvrirNavigateur: false });
  try {
    await new Promise((ok, ko) => {
      const corps = JSON.stringify({ chemin: projet });
      const req = http.request({ host: '127.0.0.1', port: s.port, method: 'POST', path: '/api/projets', headers: {
        Host: `127.0.0.1:${s.port}`, Authorization: `Bearer ${s.jeton}`, 'Content-Type': 'application/json' } }, (res) => { res.resume(); res.on('end', ok); });
      req.on('error', ko);
      req.end(corps);
    });
    const q = (/** @type {string} */ p) => `/api/projet/arbre?projet=${encodeURIComponent(p)}`;
    assert.equal(/** @type {any} */ (await get(s.port, q(projet), null)).statut, 401);
    assert.equal(/** @type {any} */ (await get(s.port, q(projet), 'mauvais')).statut, 401);
    const inconnu = /** @type {any} */ (await get(s.port, q(autre), s.jeton));
    assert.equal(inconnu.statut, 400);
    const parent = /** @type {any} */ (await get(s.port, q(join(projet, '..')), s.jeton));
    assert.equal(parent.statut, 400, 'le dossier parent n’est pas un projet');
    const ok = /** @type {any} */ (await get(s.port, q(projet.toUpperCase()), s.jeton));
    assert.equal(ok.statut, 200, 'casse ignorée (Windows)');
    assert.deepEqual(ok.corps.fichiers.map((/** @type {any} */ f) => f.chemin).sort(), ['main.py', 'pkg/mod.py']);
    assert.ok(ok.corps.fichiers.every((/** @type {any} */ f) => !f.chemin.includes(':') && !f.chemin.startsWith('/')), 'chemins relatifs');
  } finally {
    await s.fermer();
    if (ancien === undefined) delete process.env.MON_EDITEUR_DONNEES; else process.env.MON_EDITEUR_DONNEES = ancien;
  }
});
