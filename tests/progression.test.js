// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NIVEAU_MAX, NOMS_NIVEAUX, xpPourNiveau, niveauPourXp, romain, etatNiveau, libelleMark } from '../serveur/niveaux.js';
import { SuiviMission, analyserTests, objectifDe, insererRapportsPasses, testsVerts } from '../serveur/missions.js';
import {
  XP, etatInitial, appliquerMission, xpBrute, avancerSerie, serieEffective, ecartJours, jourLocal, decalerJour,
  appliquerEvenementPage, profil, normaliser, trenteJours,
} from '../serveur/progression-regles.js';
import { TROPHEES, NB_UNIVERS } from '../serveur/trophees.js';
import { Progression } from '../serveur/progression.js';

// ───────── Fabrique de rapports à partir de faux événements ─────────

let n = 0;
/**
 * @param {{resultat?: 'reussie'|'echouee'|'arretee', fichiers?: string[], tests?: 'ok'|'ko'|null, lecture?: boolean,
 *   agent?: boolean, dureeMs?: number, refusDestructif?: boolean, texte?: string, sansAction?: boolean}} [o]
 */
function mission(o = {}) {
  const debut = 1_000_000;
  const s = new SuiviMission({ texte: o.texte ?? 'Corrige le bug', debut });
  const outil = (/** @type {string} */ nom, /** @type {any} */ entree, /** @type {boolean} */ ok, /** @type {any} */ extra = {}) => {
    const id = `t${n++}`;
    s.evenement({ type: 'outil', id, parent: null, nom, resume: '', entree });
    s.evenement({ type: 'resultat-outil', id, parent: null, ok, sortie: extra.sortie ?? '', diff: extra.diff ?? null });
  };
  if (!o.sansAction && o.lecture !== false) outil('Read', { file_path: 'C:\\p\\a.js' }, true);
  for (const f of o.fichiers ?? []) {
    outil('Edit', { file_path: `C:\\p\\${f}`, old_string: 'a', new_string: 'b\nc' }, true,
      { diff: { fichier: f, lignes: [{ genre: '-', texte: 'a' }, { genre: '+', texte: 'b' }, { genre: '+', texte: 'c' }] } });
  }
  if (o.tests === 'ok') outil('Bash', { command: 'npm test' }, true, { sortie: '# pass 12\n# fail 0' });
  if (o.tests === 'ko') outil('Bash', { command: 'npm test' }, false, { sortie: '# pass 10\n# fail 2' });
  if (o.agent) outil('Agent', { description: 'cherche' }, true);
  if (o.refusDestructif) { s.demande(); s.decision({ outil: 'Bash', entree: { command: 'rm -rf build' } }, 'non'); }
  const resultat = o.resultat ?? 'reussie';
  return s.terminer({
    fin: debut + (o.dureeMs ?? 120_000),
    ok: resultat === 'reussie', erreur: resultat === 'arretee' ? 'Arrêté' : resultat === 'echouee' ? 'boum' : null,
  });
}

const midi = (/** @type {number} */ jour = 15, /** @type {number} */ h = 12, /** @type {number} */ m = 0) => new Date(2026, 5, jour, h, m);

// ───────── Niveaux ─────────

test('niveaux : 50 paliers, courbe 100·(n−1)^1,5, noms uniques, chiffres romains', () => {
  assert.equal(NIVEAU_MAX, 50);
  assert.equal(NOMS_NIVEAUX.length, 50);
  assert.equal(new Set(NOMS_NIVEAUX).size, 50);
  assert.equal(xpPourNiveau(1), 0);
  assert.equal(xpPourNiveau(2), 100);
  assert.equal(xpPourNiveau(5), 800);
  assert.equal(xpPourNiveau(10), 2700);
  assert.equal(xpPourNiveau(50), 34300);
  for (let k = 2; k <= 50; k++) {
    assert.ok(xpPourNiveau(k) > xpPourNiveau(k - 1));
    // les écarts grandissent doucement (courbe lisse, sans mur)
    if (k > 2) assert.ok(xpPourNiveau(k) - xpPourNiveau(k - 1) >= xpPourNiveau(k - 1) - xpPourNiveau(k - 2));
    assert.equal(niveauPourXp(xpPourNiveau(k)), k);
    assert.equal(niveauPourXp(xpPourNiveau(k) - 1), k - 1);
  }
  assert.equal(niveauPourXp(10 ** 9), 50);
  assert.equal(niveauPourXp(-5), 1);
  assert.equal(romain(42), 'XLII');
  assert.equal(romain(50), 'L');
  assert.equal(romain(4), 'IV');
  assert.equal(libelleMark(1), 'Mark I');
  const e = etatNiveau(150);
  assert.deepEqual([e.niveau, e.debut, e.suivant, e.dansNiveau, e.pct], [2, 100, 283, 50, 27]);
  assert.equal(etatNiveau(40000).suivant, null);
  assert.equal(etatNiveau(40000).pct, 100);
});

// ───────── Rapport de mission ─────────

test('rapport : fichiers lus/modifiés (+/−), commandes, tests, autorisations, résultat', () => {
  const r = mission({ fichiers: ['b.py', 'c.ts'], tests: 'ok', agent: true, refusDestructif: true });
  assert.equal(r.objectif, 'Corrige le bug');
  assert.equal(r.resultat, 'reussie');
  assert.equal(r.dureeMs, 120_000);
  assert.deepEqual(r.lus.map((f) => f.nom), ['a.js']);
  assert.deepEqual(r.modifies.map((f) => [f.nom, f.ajouts, f.retraits]), [['b.py', 2, 1], ['c.ts', 2, 1]]);
  assert.deepEqual([r.ajouts, r.retraits], [4, 2]);
  assert.deepEqual(r.commandes, [{ commande: 'npm test', ok: true }]);
  assert.deepEqual(r.tests, [{ commande: 'npm test', ok: true, reussis: 12, echoues: 0 }]);
  assert.deepEqual(r.autorisations, { demandees: 1, accordees: 0, refusees: 1, refusDestructifs: 1, auto: 0 });
  assert.equal(r.sousAgents, 1);
  assert.equal(mission({ resultat: 'arretee' }).resultat, 'arretee');
  assert.equal(mission({ resultat: 'echouee' }).resultat, 'echouee');
  assert.equal(mission({ resultat: 'echouee' }).erreur, 'boum');
});

test('rapport : objectif = première ligne non vide, tronquée ; texte gardé tel quel (aucun HTML interprété ici)', () => {
  assert.equal(objectifDe('\n  Fais ceci  \npuis cela'), 'Fais ceci');
  assert.equal(objectifDe(''), '(pièces jointes)');
  assert.equal(objectifDe('x'.repeat(500)).length, 140);
  assert.equal(objectifDe('<img src=x onerror=alert(1)>'), '<img src=x onerror=alert(1)>');
});

test('tests : sorties de pytest, node --test, jest, vitest, mocha reconnues', () => {
  assert.deepEqual(analyserTests('==== 3 failed, 10 passed in 0.52s ===='), { reussis: 10, echoues: 3 });
  assert.deepEqual(analyserTests('======= 7 passed in 0.10s ======='), { reussis: 7, echoues: 0 });
  assert.deepEqual(analyserTests('==== 1 passed, 2 errors in 1s ===='), { reussis: 1, echoues: 2 });
  assert.deepEqual(analyserTests('ℹ tests 233\nℹ pass 233\nℹ fail 0'), { reussis: 233, echoues: 0 });
  assert.deepEqual(analyserTests('# pass 5\n# fail 1'), { reussis: 5, echoues: 1 });
  assert.deepEqual(analyserTests('Tests:       1 failed, 5 passed, 6 total'), { reussis: 5, echoues: 1 });
  assert.deepEqual(analyserTests(' Tests  1 failed | 4 passed (5)'), { reussis: 4, echoues: 1 });
  assert.deepEqual(analyserTests('\x1b[32m Tests  4 passed (4)\x1b[0m'), { reussis: 4, echoues: 0 });
  assert.deepEqual(analyserTests('  12 passing (3s)\n  1 failing'), { reussis: 12, echoues: 1 });
  assert.equal(analyserTests('rien à voir'), null);
  assert.equal(testsVerts([]), false);
  assert.equal(testsVerts([{ commande: 'pytest', ok: false, reussis: 1, echoues: 1 }, { commande: 'pytest', ok: true, reussis: 2, echoues: 0 }]), true);
});

test('tours relus : un rapport passé par tour avec des actions, sans XP, durée tirée des horodatages', () => {
  const evs = [
    { type: 'utilisateur', texte: 'Lis le fichier', passe: true },
    { type: 'outil', id: 'a', parent: null, nom: 'Read', resume: '', entree: { file_path: 'x.md' }, passe: true },
    { type: 'resultat-outil', id: 'a', parent: null, ok: true, sortie: '', diff: null, passe: true },
    { type: 'message', texte: 'Fait', passe: true },
    { type: 'utilisateur', texte: 'Merci', passe: true },
    { type: 'message', texte: 'De rien', passe: true },
  ];
  const sortie = insererRapportsPasses(evs, [0, 1000, 2000, 65_000, 70_000, 71_000]);
  assert.deepEqual(sortie.map((e) => e.type), ['utilisateur', 'outil', 'resultat-outil', 'message', 'rapport', 'utilisateur', 'message']);
  const r = sortie[4].rapport;
  assert.equal(r.passe, true);
  assert.equal(r.resultat, 'inconnu');
  assert.equal(r.xp, null);
  assert.equal(r.dureeMs, 65_000);
  assert.equal(sortie[4].passe, true);
});

// ───────── XP ─────────

test('XP : base, travail, fichiers plafonnés à 6, tests verts, première du jour ; rien si échouée ou arrêtée', () => {
  assert.equal(xpBrute(mission({ sansAction: true }), false).xp, XP.base);
  assert.equal(xpBrute(mission(), false).xp, 20);
  assert.equal(xpBrute(mission({ fichiers: ['a.js', 'b.js'] }), false).xp, 30);
  assert.equal(xpBrute(mission({ fichiers: Array.from({ length: 9 }, (_, i) => `f${i}.js`) }), false).xp, 20 + 30);
  assert.equal(xpBrute(mission({ tests: 'ok' }), false).xp, 35);
  assert.equal(xpBrute(mission({ tests: 'ko' }), false).xp, 20);
  assert.equal(xpBrute(mission(), true).xp, 30);
  assert.equal(xpBrute(mission({ fichiers: Array.from({ length: 9 }, (_, i) => `f${i}.js`), tests: 'ok' }), true).xp, 75);
  assert.equal(xpBrute(mission({ resultat: 'echouee', fichiers: ['a.js'] }), true).xp, 0);
  assert.equal(xpBrute(mission({ resultat: 'arretee', fichiers: ['a.js'] }), true).xp, 0);
});

test('XP : première mission du jour seulement une fois par jour local', () => {
  const e = etatInitial();
  assert.equal(appliquerMission(e, mission(), midi(15, 9)).gain, 30);
  assert.equal(appliquerMission(e, mission(), midi(15, 11)).gain, 20);
  assert.equal(appliquerMission(e, mission(), midi(16, 0, 5)).gain, 30); // minuit passé : nouveau jour
});

test('XP : plafond de 150 par heure glissante, puis 600 par jour (anti-farming)', () => {
  const e = etatInitial();
  const gros = () => mission({ fichiers: Array.from({ length: 6 }, (_, i) => `f${i}.js`), tests: 'ok' });
  let total = 0;
  for (let i = 0; i < 5; i++) total += appliquerMission(e, gros(), midi(15, 8, i)).gain;
  assert.equal(total, 150);
  const r = appliquerMission(e, gros(), midi(15, 8, 30));
  assert.equal(r.gain, 0);
  assert.equal(r.plafonne, true);
  assert.equal(e.stats.missions, 6); // la mission compte quand même
  // Des centaines de petites questions sur la journée : jamais plus de 600.
  for (let h = 9; h < 23; h++) for (let m = 0; m < 60; m += 3) appliquerMission(e, mission({ sansAction: true }), midi(15, h, m));
  assert.equal(e.journal[jourLocal(midi(15))].xp, 600);
  assert.equal(e.xp, 600);
  // Le lendemain, on repart.
  assert.ok(appliquerMission(e, gros(), midi(16, 9)).gain > 0);
});

test('XP : passage de niveau annoncé', () => {
  const e = etatInitial();
  e.xp = 95;
  const r = appliquerMission(e, mission(), midi(15, 10));
  assert.equal(r.niveauAvant, 1);
  assert.equal(r.niveauApres, 2);
  assert.equal(r.niveauMonte, true);
});

// ───────── Série ─────────

test('série : jours consécutifs, cassée après un trou, gel gagné à 7 jours et utilisé pour un seul jour manqué', () => {
  const s = { jours: 0, dernierJour: null, gels: 0, joursGeles: [] };
  avancerSerie(s, '2026-06-01');
  avancerSerie(s, '2026-06-01');
  assert.equal(s.jours, 1);
  for (let j = 2; j <= 7; j++) avancerSerie(s, `2026-06-0${j}`);
  assert.equal(s.jours, 7);
  assert.equal(s.gels, 1);
  avancerSerie(s, '2026-06-09'); // le 8 manqué : gel utilisé
  assert.equal(s.jours, 8);
  assert.equal(s.gels, 0);
  assert.deepEqual(s.joursGeles, ['2026-06-08']);
  avancerSerie(s, '2026-06-11'); // le 10 manqué, plus de gel
  assert.equal(s.jours, 1);
  avancerSerie(s, '2026-06-10'); // horloge reculée : rien
  assert.equal(s.jours, 1);
});

test('série affichée : intacte aujourd’hui et hier, en danger la veille, perdue ensuite', () => {
  const s = { jours: 4, dernierJour: '2026-06-10', gels: 0 };
  assert.deepEqual(serieEffective(s, '2026-06-10'), { jours: 4, enDanger: false, faiteAujourdhui: true });
  assert.equal(serieEffective(s, '2026-06-11').jours, 4);
  assert.equal(serieEffective(s, '2026-06-11').enDanger, true);
  assert.equal(serieEffective(s, '2026-06-12').jours, 0);
  assert.equal(serieEffective({ ...s, gels: 1 }, '2026-06-12').jours, 4);
  assert.equal(serieEffective({ jours: 0, dernierJour: null, gels: 0 }, '2026-06-12').jours, 0);
});

test('jours : heure locale, fins de mois et changements d’heure sans effet (jours civils)', () => {
  assert.equal(jourLocal(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
  assert.equal(jourLocal(new Date(2026, 0, 6, 0, 1)), '2026-01-06');
  assert.equal(ecartJours('2026-03-28', '2026-03-30'), 2); // week-end du changement d'heure en Europe
  assert.equal(ecartJours('2026-10-24', '2026-10-26'), 2);
  assert.equal(ecartJours('2026-12-31', '2027-01-01'), 1);
  assert.equal(ecartJours('2028-02-28', '2028-03-01'), 2); // année bissextile
  assert.equal(decalerJour('2026-03-01', -1), '2026-02-28');
  // Deux missions de part et d'autre de minuit (heure de l'ordinateur) : deux jours de série.
  const e = etatInitial();
  appliquerMission(e, mission(), new Date(2026, 2, 28, 23, 50));
  appliquerMission(e, mission(), new Date(2026, 2, 29, 0, 10));
  assert.equal(e.serie.jours, 2);
  assert.equal(trenteJours(e, new Date(2026, 2, 29, 12)).length, 30);
  assert.equal(trenteJours(e, new Date(2026, 2, 29, 12)).at(-1).missions, 1);
});

// ───────── Trophées ─────────

const UNIVERS = new Set(['abysses', 'afrofutur', 'cafe', 'cyberpunk', 'hud', 'medieval', 'pixel', 'sobre', 'station', 'steampunk', 'synthwave', 'terminal', 'zen']);

/** Pour chaque trophée : la suite d'actions qui doit le débloquer. @type {Record<string, (e: any) => void>} */
const SCENARIOS = {
  'premiere-mission': (e) => appliquerMission(e, mission(), midi()),
  'dix-missions': (e) => { for (let i = 0; i < 10; i++) appliquerMission(e, mission(), midi(15, 8, i)); },
  'cent-missions': (e) => { for (let i = 0; i < 100; i++) appliquerMission(e, mission(), midi(15, 8, i % 60)); },
  'mille-missions': (e) => { for (let i = 0; i < 1000; i++) appliquerMission(e, mission({ lecture: false }), midi(15, 8)); },
  'premiers-tests': (e) => appliquerMission(e, mission({ tests: 'ok' }), midi()),
  'banc-essai': (e) => { for (let i = 0; i < 50; i++) appliquerMission(e, mission({ tests: 'ok' }), midi(15, 8)); },
  'serie-3': (e) => { for (let j = 1; j <= 3; j++) appliquerMission(e, mission(), midi(j)); },
  'serie-7': (e) => { for (let j = 1; j <= 7; j++) appliquerMission(e, mission(), midi(j)); },
  'serie-30': (e) => { for (let j = 0; j < 30; j++) appliquerMission(e, mission(), new Date(2026, 4, 10 + j, 12)); },
  noctambule: (e) => appliquerMission(e, mission(), midi(15, 23, 20)),
  'leve-tot': (e) => appliquerMission(e, mission(), midi(15, 6, 30)),
  'sans-filet': (e) => appliquerMission(e, mission({ refusDestructif: true, resultat: 'arretee' }), midi()),
  'chef-orchestre': (e) => appliquerMission(e, mission({ agent: true }), midi()),
  polyglotte: (e) => appliquerMission(e, mission({ fichiers: ['a.js', 'b.py', 'c.css', 'd.md', 'e.json'] }), midi()),
  marathon: (e) => appliquerMission(e, mission({ dureeMs: 31 * 60_000 }), midi()),
  eclair: (e) => { appliquerMission(e, mission({ fichiers: ['a.js'], dureeMs: 20_000 }), midi(15, 9)); assert.equal(e.trophees.eclair, undefined); appliquerMission(e, mission({ fichiers: ['a.js'], tests: 'ok', dureeMs: 80_000 }), midi(15, 10)); },
  'grand-chantier': (e) => appliquerMission(e, mission({ fichiers: Array.from({ length: 10 }, (_, i) => `f${i}.js`) }), midi()),
  artisan: (e) => { for (let i = 0; i < 10; i++) appliquerMission(e, mission({ fichiers: Array.from({ length: 10 }, (_, k) => `f${k}.js`) }), midi(15, 8)); },
  'mille-lignes': (e) => { for (let i = 0; i < 25; i++) appliquerMission(e, mission({ fichiers: Array.from({ length: 20 }, (_, k) => `f${k}.js`) }), midi(15, 8)); },
  'sans-accroc': (e) => { for (let i = 0; i < 10; i++) appliquerMission(e, mission(), midi(15, 8, i)); },
  phenix: (e) => { appliquerMission(e, mission({ resultat: 'echouee' }), midi(15, 8)); appliquerMission(e, mission(), midi(15, 9)); },
  'mark-5': (e) => { e.xp = 790; appliquerMission(e, mission(), midi()); },
  'mark-10': (e) => { e.xp = 2690; appliquerMission(e, mission(), midi()); },
  'mark-25': (e) => { e.xp = 11750; appliquerMission(e, mission(), midi()); },
  'mark-50': (e) => { e.xp = 34290; appliquerMission(e, mission(), midi()); },
  explorateur: (e) => { for (const u of UNIVERS) appliquerEvenementPage(e, { type: 'univers', valeur: u }, { universConnus: UNIVERS }); },
  dj: (e) => { for (const s of ['ambiance', 'radio', 'dossier']) appliquerEvenementPage(e, { type: 'musique', valeur: s }, { universConnus: UNIVERS }); },
  'oeil-de-lynx': (e) => appliquerEvenementPage(e, { type: 'vue-detaillee' }, { universConnus: UNIVERS }),
  'pilote-auto': (e) => appliquerEvenementPage(e, { type: 'mini-hud' }, { universConnus: UNIVERS }),
  zen: (e) => { for (let i = 0; i < 60; i++) appliquerEvenementPage(e, { type: 'zen-minute' }, { universConnus: UNIVERS, maintenant: new Date(2026, 5, 15, 10, i) }); },
};

test('trophées : une trentaine, ids uniques, raretés et icônes, quelques cachés', () => {
  assert.ok(TROPHEES.length >= 30);
  assert.equal(new Set(TROPHEES.map((t) => t.id)).size, TROPHEES.length);
  assert.ok(TROPHEES.some((t) => t.cache));
  for (const t of TROPHEES) {
    assert.ok(['commun', 'rare', 'epique', 'legendaire'].includes(t.rarete), t.id);
    assert.ok(t.nom && t.description && t.icone && t.objectif > 0, t.id);
    assert.ok(t.stat in etatInitial().stats, `${t.id} : statistique ${t.stat} inconnue`);
  }
  assert.equal(NB_UNIVERS, UNIVERS.size);
});

for (const t of TROPHEES) {
  test(`trophée « ${t.nom} » (${t.id}) : débloqué par sa suite d’actions, pas avant`, () => {
    const scenario = SCENARIOS[t.id];
    assert.ok(scenario, `scénario manquant pour ${t.id}`);
    const vierge = etatInitial();
    appliquerMission(vierge, mission({ resultat: 'echouee' }), midi(20, 12));
    assert.equal(vierge.trophees[t.id], undefined);
    const e = etatInitial();
    scenario(e);
    assert.ok(e.trophees[t.id], `${t.id} non débloqué`);
  });
}

test('trophées : la mission arrêtée ou échouée ne rapporte ni « Premier envol » ni série', () => {
  const e = etatInitial();
  appliquerMission(e, mission({ resultat: 'arretee' }), midi());
  appliquerMission(e, mission({ resultat: 'echouee' }), midi());
  assert.equal(e.trophees['premiere-mission'], undefined);
  assert.equal(e.serie.jours, 0);
  assert.equal(e.xp, 0);
});

test('événements de la page : liste blanche, jamais d’XP, univers inconnu refusé, minutes Zen limitées', () => {
  const e = etatInitial();
  const o = { universConnus: UNIVERS };
  assert.deepEqual(appliquerEvenementPage(e, { type: 'xp', valeur: 1000 }, o), { ok: false, erreur: 'Type d’événement refusé' });
  assert.equal(appliquerEvenementPage(e, { type: 'univers', valeur: 'inexistant' }, o).ok, false);
  assert.equal(appliquerEvenementPage(e, { type: 'musique', valeur: 'spotify' }, o).ok, false);
  const t = new Date(2026, 5, 15, 10, 0, 0);
  for (let i = 0; i < 100; i++) appliquerEvenementPage(e, { type: 'zen-minute' }, { ...o, maintenant: t });
  assert.equal(e.stats.minutesZen, 1);
  assert.equal(e.xp, 0);
});

test('profil : trophées cachés masqués tant qu’ils ne sont pas obtenus, barres de progression', () => {
  const e = etatInitial();
  appliquerMission(e, mission({ fichiers: ['a.js', 'b.py'] }), midi());
  const p = profil(e, midi());
  // Cachés : ni id, ni rareté, ni condition tant qu'ils ne sont pas obtenus.
  const caches = p.trophees.filter((t) => t.cache);
  assert.ok(caches.length >= 3);
  for (const c of caches) {
    assert.match(c.id, /^cache-\d+$/);
    assert.equal(c.rarete, null);
    assert.equal(c.nom, 'Trophée caché');
    assert.equal(c.valeur, null);
  }
  assert.ok(!JSON.stringify(p.trophees).includes('sans-filet'));
  e.stats.refusDestructifs = 1;
  appliquerMission(e, mission(), midi(15, 14));
  const revele = profil(e, midi()).trophees.find((t) => t.id === 'sans-filet');
  assert.equal(revele.nom, 'Sans filet');
  assert.equal(revele.rarete, 'rare');
  const poly = p.trophees.find((t) => t.id === 'polyglotte');
  assert.deepEqual([poly.valeur, poly.objectif], [2, 5]);
  assert.ok(p.trophees.find((t) => t.id === 'premiere-mission').obtenu);
  assert.equal(p.serie.jours, 1);
  assert.equal(p.recentes.length, 1);
  assert.equal(p.jours.length, 30);
});

test('normaliser : un fichier abîmé ou trafiqué retombe sur des valeurs sûres', () => {
  const e = normaliser({ xp: -50, stats: { missions: 'beaucoup', extensions: ['.js', 3] }, serie: { gels: 9 }, trophees: [] });
  assert.equal(e.xp, 0);
  assert.equal(e.stats.missions, 0);
  assert.deepEqual(e.stats.extensions, ['.js']);
  assert.equal(e.serie.gels, 1);
  assert.deepEqual(e.trophees, {});
  assert.equal(normaliser({ xp: 3000 }).niveau, 10);
});

// ───────── Stockage ─────────

test('progression.json : écritures atomiques, mises à jour simultanées toutes gardées, fichier illisible mis de côté', async () => {
  const dossier = await mkdtemp(join(tmpdir(), 'me-progression-'));
  const avant = process.env.MON_EDITEUR_DONNEES;
  process.env.MON_EDITEUR_DONNEES = dossier;
  try {
    const p = new Progression();
    await p.charger();
    await Promise.all(Array.from({ length: 40 }, async (_, i) => {
      await new Promise((r) => setTimeout(r, i % 5));
      p.enregistrerMission(mission(), midi(15, 9, i));
      p.evenementPage({ type: 'mini-hud' }, UNIVERS);
    }));
    await p.attendre();
    assert.deepEqual((await readdir(dossier)).filter((f) => f.endsWith('.tmp')), []);
    const relu = new Progression();
    await relu.charger();
    assert.equal(relu.etat.stats.missionsTotal, 40);
    assert.equal(relu.etat.xp, p.etat.xp);
    assert.ok(relu.etat.trophees['pilote-auto']);
    assert.throws(() => p.enregistrerMission({ ...mission(), passe: true }), /aucune XP/);
    // Fichier abîmé : gardé à part, rien n'est écrasé.
    await writeFile(join(dossier, 'progression.json'), '{ pas du json', 'utf8');
    const abime = new Progression();
    await abime.charger();
    assert.equal(abime.etat.xp, 0);
    assert.ok((await readdir(dossier)).some((f) => f.startsWith('progression.json.illisible-')));
    await abime.reinitialiser();
    assert.equal(JSON.parse(await readFile(join(dossier, 'progression.json'), 'utf8')).xp, 0);
  } finally {
    if (avant === undefined) delete process.env.MON_EDITEUR_DONNEES; else process.env.MON_EDITEUR_DONNEES = avant;
    await rm(dossier, { recursive: true, force: true });
  }
});

// ───────── Correctifs de la revue ─────────

test('heures : oiseau de nuit de 23 h à 5 h, lève-tôt de 5 h à 7 h', () => {
  const e = etatInitial();
  appliquerMission(e, mission(), midi(15, 4, 30));
  assert.deepEqual([e.stats.nocturnes, e.stats.matinales], [1, 0]);
  appliquerMission(e, mission(), midi(15, 5, 30));
  assert.deepEqual([e.stats.nocturnes, e.stats.matinales], [1, 1]);
  appliquerMission(e, mission(), midi(15, 7, 0));
  assert.deepEqual([e.stats.nocturnes, e.stats.matinales], [1, 1]);
});

test('tests : « # pass 0 / # fail 0 » n’est pas vert ; bilan lu sur la sortie complète (> 200 lignes) par traduire()', async () => {
  const { traduire, SORTIE_MAX_LIGNES } = await import('../serveur/evenements.js');
  assert.equal(testsVerts([{ commande: 'node --test', ok: true, reussis: 0, echoues: 0 }]), false);
  assert.equal(testsVerts([{ commande: 'node --test', ok: true, reussis: null, echoues: null }]), true);
  const longue = [...Array.from({ length: 300 }, (_, i) => `ok ${i + 1} - test ${i + 1}`), '# tests 300', '# pass 300', '# fail 0'].join('\n');
  const [res] = traduire(JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', content: longue, is_error: false }] } }));
  assert.ok(res.sortie.split('\n').length <= SORTIE_MAX_LIGNES + 1, 'sortie tronquée');
  assert.ok(!res.sortie.includes('# pass 300'));
  assert.deepEqual(res.tests, { reussis: 300, echoues: 0 });
  const s = new SuiviMission({ texte: 'tests', debut: 0 });
  s.evenement({ type: 'outil', id: 't1', parent: null, nom: 'Bash', resume: '', entree: { command: 'npm test' } });
  s.evenement(res);
  const r = s.terminer({ fin: 1000, ok: true });
  assert.deepEqual([r.tests[0].reussis, r.tests[0].echoues], [300, 0]);
  assert.equal(testsVerts(r.tests), true);
});

test('rapport : saut de ligne final, MultiEdit sans diff, attente d’autorisation hors durée, refus général non compté', () => {
  const s = new SuiviMission({ texte: 'x', debut: 0 });
  const outil = (/** @type {string} */ id, /** @type {string} */ nom, /** @type {any} */ entree) => {
    s.evenement({ type: 'outil', id, parent: null, nom, resume: '', entree });
    s.evenement({ type: 'resultat-outil', id, parent: null, ok: true, sortie: '', diff: null });
  };
  outil('a', 'Write', { file_path: 'C:\\p\\a.txt', content: 'un\ndeux\n' });
  outil('b', 'MultiEdit', { file_path: 'C:\\p\\b.txt', edits: [{ old_string: 'x', new_string: 'y\nz' }, { old_string: 'p\nq', new_string: '' }] });
  s.demande('d1', 1000);
  s.demande('d2', 2000); // deux demandes qui se chevauchent : une seule période d'attente
  s.decision({ outil: 'Edit', entree: {} }, 'une-fois');
  s.finAttente('d1', 30_000);
  s.finAttente('d2', 61_000); // annulée (Claude arrêté) : fin d'attente, ni accordée ni refusée
  const r = s.terminer({ fin: 120_000, ok: true });
  assert.deepEqual(r.modifies.map((f) => [f.nom, f.ajouts, f.retraits]), [['a.txt', 2, 0], ['b.txt', 2, 3]]);
  assert.equal(r.attenteMs, 60_000);
  assert.equal(r.dureeMs, 60_000);
  assert.deepEqual(r.autorisations, { demandees: 2, accordees: 1, refusees: 0, refusDestructifs: 0, auto: 0 });
  // Marathon : le temps d'attente ne compte pas.
  const e = etatInitial();
  appliquerMission(e, { ...r, dureeMs: 20 * 60_000, attenteMs: 40 * 60_000 }, midi());
  assert.equal(e.stats.marathons, 0);
});

test('autorisations : un refus général (Claude arrêté) ne compte ni comme accordé ni comme refusé', async () => {
  const { Autorisations } = await import('../serveur/autorisations.js');
  const a = new Autorisations();
  const s = new SuiviMission({ texte: 'x', debut: 0 });
  a.on('demande', (d) => s.demande(d.id, 10));
  a.on('decision', (d, choix) => s.decision(d, choix));
  a.on('close', (id) => s.finAttente(id, 50));
  const p1 = a.demander({ outil: 'Bash', entree: { command: 'rm -rf build' } });
  const p2 = a.demander({ outil: 'Bash', entree: { command: 'ls' } });
  a.repondre(a.enAttente()[0].id, 'non');
  a.toutRefuser();
  await Promise.all([p1, p2]);
  const r = s.terminer({ fin: 100, ok: false, erreur: 'Arrêté' });
  assert.deepEqual(r.autorisations, { demandees: 2, accordees: 0, refusees: 1, refusDestructifs: 1, auto: 0 });
  assert.equal(r.attenteMs, 40);
});

test('normaliser : entrées de journal, de missions récentes et de trophées vérifiées une à une', () => {
  const e = normaliser({
    journal: { '2026-06-01': { missions: 2, xp: 40 }, pas_un_jour: { missions: 1 }, '2026-06-02': 'x', '2026-06-03': { missions: -4, xp: 'beaucoup' } },
    recentes: [
      { id: 'm1', objectif: 'ok', fin: '2026-06-01T10:00:00.000Z', resultat: 'reussie', xp: 20, sessionId: 'abc-1', projet: 'C:\\p', dureeMs: 5 },
      { objectif: 3, fin: 'hier' }, 'texte', null,
      { objectif: 'sans date' },
      { id: 'm2', objectif: 'piège', fin: '2026-06-01T11:00:00.000Z', resultat: '<script>', sessionId: '../../etc', xp: -9, dureeMs: -1 },
    ],
    trophees: { 'premiere-mission': '2026-06-01T10:00:00.000Z', inexistant: '2026-06-01T10:00:00.000Z', 'dix-missions': 'jamais' },
  });
  assert.deepEqual(Object.keys(e.journal).sort(), ['2026-06-01', '2026-06-03']);
  assert.deepEqual(e.journal['2026-06-03'], { missions: 0, xp: 0 });
  assert.equal(e.recentes.length, 2);
  assert.equal(e.recentes[1].resultat, 'inconnu');
  assert.equal(e.recentes[1].sessionId, null);
  assert.equal(e.recentes[1].xp, 0);
  assert.equal(e.recentes[1].dureeMs, null);
  assert.deepEqual(Object.keys(e.trophees), ['premiere-mission']);
});

test('chargement : fichier verrouillé (EBUSY) → nouvelles tentatives puis rien n’est écrit ; absent → départ à zéro ; mauvaise forme → mis de côté', async () => {
  const dossier = await mkdtemp(join(tmpdir(), 'me-verrou-'));
  const avant = process.env.MON_EDITEUR_DONNEES;
  process.env.MON_EDITEUR_DONNEES = dossier;
  const erreurOriginale = console.error;
  console.error = () => {};
  try {
    await writeFile(join(dossier, 'progression.json'), JSON.stringify({ xp: 5000 }), 'utf8');
    let essais = 0;
    const verrouille = new Progression({ lire: async () => { essais++; throw Object.assign(new Error('occupé'), { code: 'EBUSY' }); }, delais: [1, 1, 1] });
    await verrouille.charger();
    assert.equal(essais, 4);
    assert.equal(verrouille.ecritureBloquee, true);
    verrouille.enregistrerMission(mission(), midi());
    await verrouille.reinitialiser();
    await verrouille.attendre();
    assert.equal(JSON.parse(await readFile(join(dossier, 'progression.json'), 'utf8')).xp, 5000, 'progression réelle intacte');
    // Verrou passager : la deuxième lecture réussit.
    let n = 0;
    const passager = new Progression({ lire: async (c) => { if (n++ === 0) throw Object.assign(new Error('x'), { code: 'EACCES' }); return readFile(c, 'utf8'); }, delais: [1] });
    await passager.charger();
    assert.equal(passager.ecritureBloquee, false);
    assert.equal(passager.etat.xp, 5000);
    // Absent : départ à zéro, écritures permises.
    const absent = new Progression({ lire: async () => { throw Object.assign(new Error('absent'), { code: 'ENOENT' }); } });
    await absent.charger();
    assert.equal(absent.ecritureBloquee, false);
    // JSON valide mais d'une autre forme : mis de côté, pas écrasé en silence.
    for (const forme of ['[1,2,3]', '42', 'null', '"texte"']) {
      await writeFile(join(dossier, 'progression.json'), forme, 'utf8');
      const p = new Progression();
      await p.charger();
      assert.equal(p.etat.xp, 0);
      assert.equal(p.ecritureBloquee, false);
    }
    assert.ok((await readdir(dossier)).filter((f) => f.startsWith('progression.json.illisible-')).length >= 1);
  } finally {
    console.error = erreurOriginale;
    if (avant === undefined) delete process.env.MON_EDITEUR_DONNEES; else process.env.MON_EDITEUR_DONNEES = avant;
    await rm(dossier, { recursive: true, force: true });
  }
});
