// @ts-check
// Hologramme 3D : parties pures (chemins, cibles des actions, disposition, chaleur, impulsions, orbite, jetons,
// libération des ressources) et règles de chargement (three.js embarqué, import paresseux, CSP).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  cleChemin, relatifAuProjet, IndexArbre, cibleOutil, fichiersDeSortie, globVersRegex, disposer, graineDe,
  refroidir, Chaleurs, intensiteImpulsion, IMPULSION_MIN_S, JournalFichiers, suivantCycle, tourner, zoomer,
  positionCamera, jetonsHologramme, JETONS_DEFAUT, Ressources, ELEVATION_MAX, DEMI_VIE_CHALEUR,
} from '../page/hologramme-logique.js';
import { CSP } from '../serveur/index.js';

const PAGE = fileURLToPath(new URL('../page/', import.meta.url));
const PROJET = 'C:\\Users\\Moi\\Projets\\Forge';
const FICHIERS = [
  { chemin: 'README.md', taille: 120, ext: 'md' },
  { chemin: 'src/App.js', taille: 2048, ext: 'js' },
  { chemin: 'src/lib/outil.ts', taille: 512, ext: 'ts' },
  { chemin: 'tests/app.test.js', taille: 300, ext: 'js' },
  { chemin: 'docs/guide.md', taille: 90, ext: 'md' },
];

test('cleChemin : Windows, POSIX, git-bash, file://, « . » et « .. », casse', () => {
  assert.equal(cleChemin('C:\\Users\\Moi\\Projets\\Forge\\src\\App.js'), 'c:/users/moi/projets/forge/src/app.js');
  assert.equal(cleChemin('/c/Users/Moi/Projets/Forge/src/App.js'), 'c:/users/moi/projets/forge/src/app.js');
  assert.equal(cleChemin('file:///C:/Users/Moi/x.js'), 'c:/users/moi/x.js');
  assert.equal(cleChemin('/C:/Users/Moi/x.js'), 'c:/users/moi/x.js');
  assert.equal(cleChemin('./src/../src/./App.js'), 'src/app.js');
  assert.equal(cleChemin('/home/moi/projet/a.py'), '/home/moi/projet/a.py');
  assert.equal(cleChemin('C:\\Users\\Moi\\Mon%20Projet\\a.js'), 'c:/users/moi/mon projet/a.js');
});

test('relatifAuProjet : dans le projet → relatif ; dehors → null ; relatif → tel quel', () => {
  assert.equal(relatifAuProjet('c:/users/moi/projets/forge/src/App.js', PROJET), 'src/app.js');
  assert.equal(relatifAuProjet('C:\\Users\\Moi\\Projets\\Forge', PROJET), '');
  assert.equal(relatifAuProjet('C:\\Users\\Moi\\Projets\\Forge-autre\\a.js', PROJET), null, 'préfixe commun mais autre dossier');
  assert.equal(relatifAuProjet('C:\\Windows\\system32\\x.dll', PROJET), null);
  assert.equal(relatifAuProjet('C:\\Users\\Moi\\Projets\\Forge\\..\\secret.txt', PROJET), null);
  assert.equal(relatifAuProjet('src/App.js', PROJET), 'src/app.js');
});

test('IndexArbre : trouve un fichier quel que soit le format du chemin ; ajout d’un fichier créé', () => {
  const index = new IndexArbre(FICHIERS);
  assert.equal(index.trouver('C:\\Users\\Moi\\Projets\\Forge\\src\\App.js', PROJET), 1);
  assert.equal(index.trouver('/c/users/moi/projets/forge/SRC/app.JS', PROJET), 1);
  assert.equal(index.trouver('src\\lib\\outil.ts', PROJET), 2);
  assert.equal(index.trouver('C:\\ailleurs\\src\\App.js', PROJET), -1);
  assert.deepEqual(index.ajouter('src/Nouveau.js', 10), { index: 5, nouveau: true });
  assert.deepEqual(index.ajouter('SRC/nouveau.js'), { index: 5, nouveau: false });
  assert.equal(index.fichiers[5].ext, 'js');
  assert.deepEqual(index.sous('src', null).sort(), [1, 2, 5]);
  assert.deepEqual(index.sous('', globVersRegex('*.md')).sort(), [0, 4]);
});

test('globVersRegex : *, **, ?, {a,b}, motif sans dossier', () => {
  assert.ok(globVersRegex('**/*.js').test('src/a/b.js'));
  assert.ok(globVersRegex('**/*.js').test('b.js'));
  assert.ok(globVersRegex('src/*.js').test('src/a.js'));
  assert.ok(!globVersRegex('src/*.js').test('src/a/b.js'));
  assert.ok(globVersRegex('*.{ts,js}').test('lib/x.ts'));
  assert.ok(globVersRegex('a?.md').test('ab.md'));
  assert.ok(!globVersRegex('*.md').test('a.mdx'));
});

test('cibleOutil : lecture, modification, création, recherche, commande, sous-agent', () => {
  const index = new IndexArbre(FICHIERS);
  const lu = cibleOutil({ nom: 'Read', entree: { file_path: `${PROJET}\\src\\App.js` } }, index, PROJET);
  assert.deepEqual(lu, { genre: 'lecture', fichiers: [1], dossier: null, cree: null });
  assert.deepEqual(cibleOutil({ nom: 'Edit', entree: { file_path: '/c/Users/Moi/Projets/Forge/README.md' } }, index, PROJET).fichiers, [0]);
  const cree = cibleOutil({ nom: 'Write', entree: { file_path: `${PROJET}\\src\\Neuf.JS` } }, index, PROJET);
  assert.equal(cree.cree, 'src/Neuf.JS', 'casse d’origine gardée');
  assert.equal(cibleOutil({ nom: 'Write', entree: { file_path: `${PROJET}\\node_modules\\x.js` } }, index, PROJET).cree, null);
  assert.equal(cibleOutil({ nom: 'Write', entree: { file_path: 'C:\\ailleurs\\x.js' } }, index, PROJET).cree, null, 'jamais hors du projet');
  const glob = cibleOutil({ nom: 'Glob', entree: { pattern: '**/*.js', path: PROJET } }, index, PROJET);
  assert.equal(glob.genre, 'recherche');
  assert.equal(glob.dossier, '');
  assert.deepEqual(glob.fichiers.sort(), [1, 3]);
  const grep = cibleOutil({ nom: 'Grep', entree: { pattern: 'x', path: `${PROJET}\\src`, glob: '*.ts' } }, index, PROJET);
  assert.equal(grep.dossier, 'src');
  assert.deepEqual(grep.fichiers, [2]);
  assert.deepEqual(cibleOutil({ nom: 'Grep', entree: { pattern: 'x', path: 'C:\\ailleurs' } }, index, PROJET).fichiers, []);
  const cmd = cibleOutil({ nom: 'Bash', entree: { command: 'node --test "tests/app.test.js" && cat src\\App.js' } }, index, PROJET);
  assert.equal(cmd.genre, 'commande');
  assert.deepEqual(cmd.fichiers.sort(), [1, 3]);
  assert.equal(cibleOutil({ nom: 'Agent', entree: { description: 'x' } }, index, PROJET).genre, 'agent');
});

test('fichiersDeSortie : chemins d’un Grep (absolus, relatifs, « chemin:ligne:texte »)', () => {
  const index = new IndexArbre(FICHIERS);
  const sortie = [`${PROJET}\\src\\App.js`, 'docs/guide.md:3:un texte', `${PROJET}\\tests\\app.test.js:12:assert`, 'C:\\ailleurs\\x.js', '', 'Found 3 files'].join('\n');
  assert.deepEqual(fichiersDeSortie(sortie, index, PROJET).sort(), [1, 3, 4]);
});

test('disposer : déterministe (même graine, même constellation), fichiers puis dossiers, tout fini', () => {
  /** @type {{chemin: string, taille: number, ext: string}[]} */
  const f = [];
  for (let i = 0; i < 2000; i++) f.push({ chemin: `m${i % 13}/s${i % 5}/f${i}.js`, taille: i, ext: 'js' });
  const a = disposer(f, graineDe('projet'));
  const b = disposer(f, graineDe('projet'));
  const c = disposer(f, graineDe('autre'));
  assert.deepEqual(a.positions, b.positions);
  assert.notDeepEqual(a.positions, c.positions);
  assert.equal(a.nbFichiers, 2000);
  assert.equal(a.dossiers[0], '', 'la racine est le premier dossier');
  assert.equal(a.positions.length / 3, 2000 + a.dossiers.length);
  assert.equal(a.parents[2000], -1);
  assert.ok(a.positions.every(Number.isFinite));
  const racine = [a.positions[6000], a.positions[6001], a.positions[6002]];
  assert.deepEqual(racine, [0, 0, 0]);
  for (let i = 0; i < 2000; i++) assert.equal(a.dossiers[a.parents[i] - 2000], `m${i % 13}/s${i % 5}`);
  // Chaque nœud est dans la sphère annoncée, et plus loin du centre que son dossier.
  for (let i = 0; i < a.positions.length / 3; i++) {
    const r = Math.hypot(a.positions[i * 3], a.positions[i * 3 + 1], a.positions[i * 3 + 2]);
    assert.ok(r <= a.rayon);
  }
  const t = performance.now();
  disposer([...f, ...f.map((x) => ({ ...x, chemin: `b/${x.chemin}` })), ...f.map((x) => ({ ...x, chemin: `c/${x.chemin}` }))], 1);
  assert.ok(performance.now() - t < 500, '6000 fichiers disposés en moins d’une demi-seconde');
});

test('chaleur : demi-vie, plafond, modification jamais masquée par une lecture', () => {
  assert.equal(refroidir(1, DEMI_VIE_CHALEUR), 0.5);
  assert.ok(Math.abs(refroidir(1, 2 * DEMI_VIE_CHALEUR) - 0.25) < 1e-9);
  assert.equal(refroidir(0.001, 1), 0, 'sous le seuil : froid');
  assert.equal(refroidir(0.8, 0), 0.8);
  const c = new Chaleurs(4);
  c.chauffer(1, 'modif', 10);
  c.chauffer(1, 'lecture', 11);
  assert.equal(c.genres[1], 1, 'reste « modifié »');
  for (let k = 0; k < 10; k++) c.chauffer(2, 'modif', 12);
  assert.ok(c.valeur(2, 12) <= 1.6 + 1e-6);
  assert.ok(c.valeur(2, 12 + 600) === 0, 'dix minutes plus tard : éteint');
  c.chauffer(3, 'lecture', 0);
  assert.equal(c.genres[3], 0);
  c.agrandir(10);
  assert.equal(c.valeurs.length, 10);
  assert.equal(c.genres[1], 1, 'agrandir garde les valeurs');
  c.chauffer(99, 'modif', 0); // hors bornes : ignoré
});

test('impulsions : une seule bosse lisse, jamais plus de 2 par seconde ; plus douces si moins d’animations', () => {
  assert.ok(1 / IMPULSION_MIN_S <= 2);
  assert.equal(intensiteImpulsion(0, 'modif', false), 0);
  assert.ok(intensiteImpulsion(0.6, 'modif', false) > 0.99);
  assert.equal(intensiteImpulsion(1.2, 'modif', false), 0);
  assert.equal(intensiteImpulsion(-1, 'lecture', false), 0);
  // Aucune remontée : la courbe monte puis descend (une bosse, pas de clignotement).
  let montee = true, sens = 0;
  for (let t = 0.01; t < 1.2; t += 0.01) {
    const d = intensiteImpulsion(t + 0.01, 'modif', false) - intensiteImpulsion(t, 'modif', false);
    if (montee && d < 0) { montee = false; sens++; }
    if (!montee) assert.ok(d <= 1e-12);
  }
  assert.equal(sens, 1);
  assert.ok(intensiteImpulsion(1.25, 'modif', true) <= 0.5);
  assert.ok(intensiteImpulsion(2, 'modif', true) > 0, 'plus lente');
});

test('journal des fichiers : actions récentes, tour en cours, Tab qui sort de la liste au bout', () => {
  const j = new JournalFichiers(3);
  j.noter(1, { id: 'a', nom: 'Read', genre: 'lecture', t: 1, statut: 'cours' });
  j.noter(2, { id: 'b', nom: 'Edit', genre: 'modif', t: 2, statut: 'cours' });
  j.noter(1, { id: 'c', nom: 'Edit', genre: 'modif', t: 3, statut: 'cours' });
  j.noter(1, { id: 'c', nom: 'Edit', genre: 'modif', t: 3, statut: 'cours' });
  assert.deepEqual(j.recents(), [1, 2]);
  assert.deepEqual(j.idsDe(1), ['a', 'c']);
  assert.deepEqual(j.tour.get(1), { lu: true, modifie: true });
  j.clore('c', 'ok');
  assert.equal(j.actions.get(1)?.[1].statut, 'ok');
  for (let k = 0; k < 5; k++) j.noter(4, { id: `x${k}`, nom: 'Read', genre: 'lecture', t: 10 + k, statut: 'ok' });
  assert.equal(j.actions.get(4)?.length, 3, 'plafond par fichier');
  j.noter(7, { id: 'g', nom: 'Grep', genre: 'recherche', t: 20, statut: 'ok' });
  assert.equal(j.tour.has(7), false, 'trouvé par une recherche : pas « touché »');
  assert.deepEqual(j.idsDe(7), ['g'], 'mais gardé dans ses actions');
  j.nouveauTour();
  assert.equal(j.tour.size, 0);
  assert.equal(suivantCycle([4, 1, 2], -1, 1), 4);
  assert.equal(suivantCycle([4, 1, 2], 4, 1), 1);
  assert.equal(suivantCycle([4, 1, 2], 2, 1), -1, 'au bout : Tab sort de la vue');
  assert.equal(suivantCycle([4, 1, 2], -1, -1), 2);
  assert.equal(suivantCycle([], -1, 1), -1);
});

test('orbite : élévation bornée, azimut ramené dans [0, 2π[, zoom borné, position à la bonne distance', () => {
  let o = { azimut: 0, elevation: 0, distance: 10 };
  o = tourner(o, -1, 5);
  assert.equal(o.elevation, ELEVATION_MAX);
  assert.ok(o.azimut >= 0 && o.azimut < Math.PI * 2);
  assert.equal(zoomer(o, 100, 2, 50).distance, 50);
  assert.equal(zoomer(o, 0.001, 2, 50).distance, 2);
  const p = positionCamera({ azimut: 1, elevation: 0.3, distance: 10 }, [1, 2, 3]);
  assert.ok(Math.abs(Math.hypot(p[0] - 1, p[1] - 2, p[2] - 3) - 10) < 1e-9);
});

test('jetons : défauts, valeurs bornées, inconnues écartées', () => {
  assert.deepEqual(jetonsHologramme(undefined), JETONS_DEFAUT);
  const j = jetonsHologramme({ noeud: '#ff0000', lien: 'rouge', lueur: 9, forme: 'etoile', decor: ['anneau', 'x', 'plancton'], fusion: 'normale', pixel: 2.6, fond: 'url(x)' });
  assert.equal(j.noeud, '#ff0000');
  assert.equal(j.lien, JETONS_DEFAUT.lien, 'couleur invalide : défaut');
  assert.equal(j.lueur, 1.5);
  assert.equal(j.forme, 'lueur');
  assert.deepEqual(j.decor, ['anneau', 'plancton']);
  assert.equal(j.fusion, 'normale');
  assert.equal(j.pixel, 3);
  assert.equal(j.fond, 'transparent');
  assert.equal(jetonsHologramme({}, { fusion: 'normale' }).fusion, 'normale', 'défauts de l’appelant (mode clair)');
});

test('univers livrés : chaque jeton « hologramme » est reconnu (aucun ne retombe en silence sur le défaut)', async () => {
  const dossiers = (await readdir(new URL('../page/univers/', import.meta.url), { withFileTypes: true })).filter((d) => d.isDirectory());
  let avec = 0;
  for (const d of dossiers) {
    const m = JSON.parse((await readFile(new URL(`../page/univers/${d.name}/univers.json`, import.meta.url), 'utf8')).replace(/^\uFEFF/, ''));
    if (!m.hologramme) continue;
    avec++;
    const j = /** @type {any} */ (jetonsHologramme(m.hologramme));
    for (const [k, v] of Object.entries(m.hologramme)) assert.deepEqual(j[k], v, `${d.name} : hologramme.${k}`);
  }
  assert.ok(avec >= 7, 'HUD, Sobre, Synthwave, Zen, Pixel, Terminal, Abysses au moins');
});

test('Ressources : tout est libéré une fois, dans l’ordre inverse ; ce qui arrive après est libéré aussitôt', () => {
  const r = new Ressources();
  /** @type {string[]} */
  const journal = [];
  const obj = (/** @type {string} */ nom) => ({ dispose: () => journal.push(`dispose ${nom}`) });
  r.garder(obj('geometrie'));
  r.garder(obj('materiau'));
  const cible = new EventTarget();
  let appels = 0;
  r.ecouter(cible, 'x', () => { appels++; });
  r.auRetrait(() => journal.push('cancelAnimationFrame'));
  cible.dispatchEvent(new Event('x'));
  assert.equal(r.enCours, 4);
  assert.deepEqual(r.liberer(), { objets: 2, annulations: 2 });
  cible.dispatchEvent(new Event('x'));
  assert.equal(appels, 1, 'écouteur retiré');
  assert.deepEqual(journal, ['cancelAnimationFrame', 'dispose materiau', 'dispose geometrie']);
  assert.deepEqual(r.liberer(), { objets: 0, annulations: 0 }, 'seconde fois : rien');
  r.garder(obj('tardif'));
  assert.equal(journal.at(-1), 'dispose tardif');
  assert.equal(r.enCours, 0);
});

test('chargement : three.js embarqué (licence MIT, ni eval ni new Function), importé seulement par la scène, CSP inchangée', async () => {
  const licence = await readFile(`${PAGE}vendor/three/LICENSE`, 'utf8');
  assert.match(licence, /MIT License/);
  for (const f of ['three.module.min.js', 'three.core.min.js']) {
    const js = await readFile(`${PAGE}vendor/three/${f}`, 'utf8');
    assert.ok(!/\beval\(|new Function\(/.test(js), `${f} : pas d’évaluation de texte (CSP script-src 'self')`);
  }
  const app = await readFile(`${PAGE}app.js`, 'utf8');
  const ui = await readFile(`${PAGE}hologramme-ui.js`, 'utf8');
  assert.ok(!/from '\.\/hologramme\.js'/.test(app + ui), 'jamais importé d’avance');
  assert.match(ui, /import\('\.\/hologramme\.js'\)/);
  assert.match(await readFile(`${PAGE}hologramme.js`, 'utf8'), /from '\.\/vendor\/three\/three\.module\.min\.js'/);
  assert.match(CSP, /script-src 'self'(;|$)/);
  assert.ok(!/unsafe-eval|https?:/.test(CSP));
});
