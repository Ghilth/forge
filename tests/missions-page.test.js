// @ts-check
// Page : textes du rapport de mission, carte (aucun HTML venu des données), barre d'XP du mini-HUD.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installerFauxDom } from './faux-dom.js';
import { SuiviMission } from '../serveur/missions.js';
import { profil, etatInitial, appliquerMission } from '../serveur/progression-regles.js';
import { resumeRapport, markdownRapport, dureeLisible, libelleXp, descriptionXp, barresJours, bilanAutorisations } from '../page/rapport-logique.js';
import { carteRapport } from '../page/rapport.js';
import { construireContenu } from '../page/mini-hud.js';
import { modeleMiniHud } from '../page/mini-hud-logique.js';

const PIEGE = '<img src=x onerror="alert(1)">';

/** @param {string} texte */
function rapport(texte = 'Corrige le test', ok = true) {
  const s = new SuiviMission({ texte, debut: 0 });
  s.evenement({ type: 'outil', id: 'a', parent: null, nom: 'Edit', resume: '', entree: { file_path: `C:\\p\\${PIEGE}.js`, old_string: 'a', new_string: 'b' } });
  s.evenement({ type: 'resultat-outil', id: 'a', parent: null, ok: true, sortie: '', diff: { fichier: 'x', lignes: [{ genre: '-', texte: 'a' }, { genre: '+', texte: 'b' }] } });
  s.evenement({ type: 'outil', id: 'b', parent: null, nom: 'Bash', resume: '', entree: { command: `pytest ${PIEGE}` } });
  s.evenement({ type: 'resultat-outil', id: 'b', parent: null, ok: true, sortie: '===== 4 passed in 1s =====', diff: null });
  s.demande();
  s.decision({ outil: 'Bash', entree: { command: 'pytest' } }, 'une-fois');
  const r = s.terminer({ fin: 75_000, ok });
  r.xp = 40;
  r.detailXp = [{ libelle: 'Mission réussie', xp: 10 }, { libelle: 'Tests verts', xp: 15 }];
  return r;
}

test('textes : durée lisible, résumé, autorisations, Markdown du rapport', () => {
  assert.equal(dureeLisible(45_000), '45 s');
  assert.equal(dureeLisible(192_000), '3 min 12 s');
  assert.equal(dureeLisible(3_900_000), '1 h 05');
  assert.equal(dureeLisible(null), '—');
  const r = rapport();
  assert.deepEqual(resumeRapport(r), ['Réussie', '1 min 15 s', '1 fichier (+1 −1)', 'tests verts', '+40 XP']);
  assert.equal(bilanAutorisations(r), '1 demandée · 1 accordée · 0 refusée');
  const md = markdownRapport(r);
  assert.match(md, /^## Rapport de mission — Réussie/);
  assert.match(md, /\*\*Tests :\*\* verts \(4 réussis, 0 échec\)/);
  assert.match(md, /\*\*XP gagnée :\*\* \+40/);
  assert.ok(md.includes('\\<img src=x onerror="alert(1)"\\>') || md.includes('`'), 'objectif échappé en Markdown');
});

test('carte du rapport : objectif, fichiers et commandes posés en texte, innerHTML réservé aux icônes', () => {
  installerFauxDom();
  const carte = carteRapport(rapport(`Fais ${PIEGE}\nsuite`));
  const tous = [carte, ...carte.descendants()];
  assert.equal(tous.filter((e) => e.tagName === 'IMG').length, 0);
  for (const e of tous) if (e._innerHTML !== null) assert.equal(e.tagName, 'SVG', `innerHTML sur <${e.tagName}>`);
  assert.equal(carte.querySelector('.rapport-objectif-texte').textContent, `Fais ${PIEGE}`);
  assert.equal(carte.querySelector('.rapport-xp').textContent, '+40 XP');
  assert.equal(carte.dataset.resultat, 'reussie');
  assert.equal(carte.tagName, 'DETAILS'); // repliable, au clavier comme à la souris
});

test('carte d’une mission passée : marquée, sans XP', () => {
  installerFauxDom();
  const r = { ...rapport(), passe: true, xp: null, detailXp: [] };
  const carte = carteRapport(r);
  assert.equal(carte.dataset.passe, 'oui');
  assert.equal(carte.querySelector('.rapport-xp'), null);
  assert.match(carte.querySelector('.rapport-titre').textContent, /passée/);
});

test('barre d’XP : libellés et description accessibles, histogramme de 30 jours', () => {
  const e = etatInitial();
  appliquerMission(e, rapport(), new Date(2026, 5, 15, 12));
  const p = profil(e, new Date(2026, 5, 15, 13));
  assert.equal(libelleXp(p), `Mark I · ${p.niveau.pct} %`);
  assert.match(descriptionXp(p), /^Mark I — Prototype de garage : \d+ XP, \d+ sur 100 XP vers le palier suivant, série de 1 jour/);
  const b = barresJours(p.jours);
  assert.equal(b.length, 30);
  assert.equal(b[29].hauteur, 1);
  assert.match(b[29].libelle, /1 mission/);
});

test('mini-HUD : Mark et barre d’XP en texte, masqués sans profil', () => {
  const doc = installerFauxDom();
  const c = construireContenu(/** @type {any} */ (doc), { arreter() {}, revenir() {}, repondre() { return true; } });
  c.maj(modeleMiniHud({ etat: 'pret', xp: { texte: 'Mark III', pct: 140, description: 'Mark III — Châssis rivé' } }));
  const xp = c.racine.querySelector('.mh-xp');
  assert.equal(xp.hidden, false);
  assert.equal(c.racine.querySelector('.mh-xp-texte').textContent, 'Mark III');
  assert.equal(xp.getAttribute('aria-label'), 'Mark III — Châssis rivé');
  c.maj(modeleMiniHud({ etat: 'pret', xp: null }));
  assert.equal(xp.hidden, true);
});

// ───────── Sons et célébrations, file des bannières ─────────
import { mock } from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { modeCelebration, bilanCommandes } from '../page/rapport-logique.js';

test('célébration : grande avec son seulement dans un univers, célébrations allumées ; sinon discrète et muette', () => {
  assert.deepEqual(modeCelebration({ celebrations: true }, 'hud'), { feter: true, son: true, discret: false });
  assert.deepEqual(modeCelebration({ celebrations: true }, 'sobre'), { feter: false, son: false, discret: true });
  assert.deepEqual(modeCelebration({ celebrations: false }, 'pixel'), { feter: false, son: false, discret: true });
});

test('commandes : une commande inachevée (ok null) n’est pas un échec', () => {
  const r = /** @type {any} */ ({ commandes: [{ commande: 'a', ok: true }, { commande: 'b', ok: null }, { commande: 'c', ok: false }] });
  assert.deepEqual(bilanCommandes(r), { texte: '1 ok · 1 en échec · 1 inachevée', ok: 1, ko: 1, autres: 1 });
});

test('effets.js : sons « niveau » et « trophee » joués seulement si la page le demande (son), jamais dans Sobre', () => {
  const joues = /** @type {string[]} */ ([]);
  const rien = () => {};
  /** @type {any} */
  const doc = { querySelector: () => null, addEventListener: rien, dispatchEvent: rien, documentElement: {}, hidden: false };
  /** @type {any} */
  const ctx = {
    document: doc, console, setTimeout: () => 0, clearTimeout: rien, setInterval: () => 0, clearInterval: rien,
    requestAnimationFrame: () => 0, cancelAnimationFrame: rien, addEventListener: rien, matchMedia: () => ({ matches: false }),
    performance: { now: () => 0 }, innerWidth: 1000, innerHeight: 800, sessionStorage: { getItem: () => null, setItem: rien },
    getComputedStyle: () => ({ getPropertyValue: () => '' }), CustomEvent: class { constructor(/** @type {string} */ t) { this.type = t; } },
    MutationObserver: class { observe() {} }, Promise, Date, Math, String, Object, Array, JSON, Number, WeakMap, Set,
    Sons: { jouer: (/** @type {string} */ n) => joues.push(n), parler: rien, configurer: rien, configurerVoix: rien, enregistrer: rien },
    Univers: { get: () => null, charger: () => new Promise(() => {}), lectures: () => [] },
  };
  ctx.globalThis = ctx;
  vm.runInNewContext(readFileSync(new URL('../page/effets.js', import.meta.url), 'utf8'), ctx);
  ctx.Effets.init({ statut: null, titre: null, fil: null, actions: null, decor: null, lectures: null, celebration: null, centre: null });
  ctx.Effets.signaler('niveau', { titre: 'Mark II', feter: false, son: false });
  ctx.Effets.signaler('trophee', { son: false });
  assert.deepEqual(joues, []);
  ctx.Effets.signaler('niveau', { titre: 'Mark II', feter: true, son: true });
  ctx.Effets.signaler('trophee', { son: true });
  assert.deepEqual(joues, ['niveau', 'trophee']);
});

/** ProgressionUI sur le faux DOM. @param {string} univers @param {boolean} [celebrations] */
async function progressionUI(univers, celebrations = true) {
  const doc = installerFauxDom();
  Object.assign(doc, { querySelector: () => null, getElementById: () => null, addEventListener() {}, hidden: false, activeElement: null });
  const signaux = /** @type {any[]} */ ([]);
  /** @type {any} */ (globalThis).Effets = { signaler: (/** @type {string} */ t, /** @type {any} */ d) => signaux.push([t, d]) };
  const toasts = /** @type {string[]} */ ([]);
  const { ProgressionUI } = await import('../page/progression.js');
  const ui = new ProgressionUI({
    api: async () => ({ ok: true, statut: 200, corps: null }),
    apparence: { r: { univers, missions: { actif: true, celebrations, barreXp: true } }, toast: (/** @type {string} */ t) => toasts.push(t) },
    vue: /** @type {any} */ ({ inserer() {} }), ouvrirMission() {},
  });
  return { ui, doc, signaux, toasts };
}

/** Profil avec deux trophées obtenus, juste sous Mark II. */
function profilAvec() {
  const e = etatInitial();
  e.xp = 95;
  appliquerMission(e, rapport(), new Date(2026, 5, 15, 12));
  e.trophees['oeil-de-lynx'] = new Date().toISOString();
  return profil(e, new Date(2026, 5, 15, 13));
}

test('passage de Mark : son et grande célébration dans un univers ; dans Sobre, un message et aucun son', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  try {
    for (const [univers, attendu] of /** @type {const} */ ([['hud', true], ['sobre', false]])) {
      const { ui, signaux, toasts } = await progressionUI(univers);
      ui.surMessage({ profil: profilAvec(), gain: 30, niveauMonte: true, trophees: [], mission: 'm1' });
      mock.timers.tick(1500);
      const niveau = signaux.find(([t]) => t === 'niveau');
      assert.equal(niveau[1].son, attendu, univers);
      assert.equal(niveau[1].feter, attendu, univers);
      assert.equal(toasts.length, attendu ? 0 : 1, univers);
    }
  } finally { mock.timers.reset(); }
});

test('bannières de trophée : une seule à la fois, 8 s, en pause au focus clavier, sans son dans Sobre', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  try {
    const { ui, doc, signaux } = await progressionUI('sobre');
    const p = profilAvec();
    ui.surMessage({ profil: p, gain: 0, niveauMonte: false, trophees: ['premiere-mission'] });
    ui.surMessage({ profil: p, gain: 0, niveauMonte: false, trophees: ['oeil-de-lynx'] }); // arrive aussitôt après
    const bannieres = () => doc.body.querySelectorAll('.banniere-trophee');
    mock.timers.tick(500);
    assert.equal(bannieres().length, 1, 'jamais deux bannières');
    assert.equal(bannieres()[0].querySelector('.banniere-nom').textContent, 'Premier envol');
    assert.equal(bannieres()[0].dataset.discret, 'oui');
    assert.deepEqual(signaux.filter(([t]) => t === 'trophee').map(([, d]) => d.son), [false]);
    const voir = bannieres()[0].querySelector('button');
    assert.equal(voir.tagName, 'BUTTON', '« Voir » est un vrai bouton, atteignable au clavier');
    bannieres()[0].dispatchEvent({ type: 'focusin' });
    mock.timers.tick(20_000);
    assert.equal(bannieres().length, 1, 'en pause tant que le focus est dessus');
    assert.equal(bannieres()[0].querySelector('.banniere-nom').textContent, 'Premier envol');
    voir.dispatchEvent({ type: 'keydown', key: 'Escape' });
    mock.timers.tick(300);
    assert.equal(bannieres().length, 1);
    assert.equal(bannieres()[0].querySelector('.banniere-nom').textContent, 'Œil de lynx');
    mock.timers.tick(7900);
    assert.equal(bannieres().length, 1, 'toujours là avant 8 s');
    mock.timers.tick(400);
    mock.timers.tick(400);
    assert.equal(bannieres().length, 0, bannieres().map((b) => b.querySelector('.banniere-nom').textContent + b.classList.contains('sortie')).join());
  } finally { mock.timers.reset(); }
});

test('missions masquées : les actions de la page sont quand même signalées ; une remise à zéro vide la mémoire', async (t) => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] }); // minuteur des minutes Zen
  t.after(() => mock.timers.reset());
  const { ui } = await progressionUI('hud');
  const envois = /** @type {any[]} */ ([]);
  ui.o.api = async (/** @type {string} */ _m, /** @type {string} */ _c, /** @type {any} */ corps) => { envois.push(corps); return { ok: true, statut: 200, corps: null }; };
  ui.o.apparence.r.missions.actif = false;
  ui.signaler('vue-detaillee');
  ui.signaler('vue-detaillee');
  assert.deepEqual(envois, [{ type: 'vue-detaillee' }]);
  ui.surMessage({ profil: profil(etatInitial()), reinitialise: true, trophees: [] });
  ui.signaler('vue-detaillee');
  assert.equal(envois.length, 2, 'après une remise à zéro, le trophée peut se regagner');
});

test('rapport : autorisations accordées automatiquement comptées à part (« auto »)', () => {
  const s = new SuiviMission({ texte: 'tests', debut: 0 });
  s.auto('commande-sure');
  s.auto('regle-projet');
  let r = s.terminer({ fin: 1000, ok: true });
  assert.deepEqual(r.autorisations, { demandees: 0, accordees: 0, refusees: 0, refusDestructifs: 0, auto: 2 });
  assert.equal(bilanAutorisations(r), 'aucune demandée · 2 auto');
  s.demande('x', 10); s.decision({ outil: 'Bash', entree: { command: 'node x.js' } }, 'projet');
  r = s.terminer({ fin: 2000, ok: true });
  assert.equal(bilanAutorisations(r), '1 demandée · 1 accordée · 0 refusée · 2 auto');
  // Rapport d'avant (sans compte auto) : inchangé.
  assert.equal(bilanAutorisations(/** @type {any} */ ({ autorisations: { demandees: 0, accordees: 0, refusees: 0, refusDestructifs: 0 } })), 'aucune demandée');
});
