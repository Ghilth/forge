// @ts-check
// Automate de la voix mains libres (éveil → écoute → compte à rebours → envoi/annulation, écho), détecteur du mot
// d'éveil, autorisations à la voix et résumés lus à voix haute.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AutomateVoix, DetecteurEveil, decisionVocale, sansEveil, SILENCE_MS, COMPTE_MS, MAX_MS, ECHO_MS, ATTENTE_DEBUT_MS, CALME_MS } from '../page/voix-automate.js';
import { resumeLecture, resumeDemande, phrases } from '../page/voix-resume.js';

/** Horloge simulée : `avancer(ms)` déclenche les minuteurs échus. */
function horlogeFausse() {
  let t = 0, n = 0;
  /** @type {Map<number, {quand: number, f: () => void}>} */ const m = new Map();
  return {
    maintenant: () => t,
    plusTard: (/** @type {() => void} */ f, /** @type {number} */ ms) => { m.set(++n, { quand: t + ms, f }); return n; },
    annuler: (/** @type {number} */ id) => { m.delete(id); },
    avancer(/** @type {number} */ ms) {
      const fin = t + ms;
      for (;;) {
        const prochains = [...m.entries()].filter(([, v]) => v.quand <= fin).sort((a, b) => a[1].quand - b[1].quand);
        if (!prochains.length) break;
        const [id, v] = prochains[0];
        m.delete(id); t = v.quand; v.f();
      }
      t = fin;
    },
  };
}

function monter() {
  const h = horlogeFausse();
  /** @type {any[]} */ const actions = [];
  const a = new AutomateVoix({ agir: (x) => actions.push(x), horloge: h, univers: () => [{ id: 'zen', nom: 'Jardin zen' }] });
  a.allumer();
  const types = () => actions.map((x) => x.type);
  return { a, h, actions, types };
}

test('éveil → capture → 1,2 s de silence → compte à rebours visible 3 s → envoi', () => {
  const { a, h, actions } = monter();
  assert.equal(a.etat, 'veille');
  assert.equal(a.eveil(), true);
  assert.equal(a.etat, 'ecoute');
  assert.ok(actions.some((x) => x.type === 'carillon'));
  a.partiel('forge lance');
  a.partiel('forge lance les tests');
  a.final('forge lance les tests du projet');
  assert.equal(actions.filter((x) => x.type === 'partiel').at(-1).texte, 'lance les tests du projet');
  h.avancer(SILENCE_MS - 100);
  assert.equal(a.etat, 'ecoute', 'pas encore fini');
  h.avancer(200);
  assert.equal(a.etat, 'compte');
  const compte = actions.find((x) => x.type === 'compte');
  assert.deepEqual(compte, { type: 'compte', texte: 'lance les tests du projet', dureeMs: COMPTE_MS });
  assert.ok(!actions.some((x) => x.type === 'envoyer'), 'jamais envoyé sans compte à rebours');
  h.avancer(COMPTE_MS - 200); // le compte a commencé 100 ms plus tôt
  assert.ok(!actions.some((x) => x.type === 'envoyer'));
  h.avancer(100);
  assert.deepEqual(actions.at(-1), { type: 'envoyer', texte: 'lance les tests du projet' });
  assert.equal(a.etat, 'veille');
});

test('compte à rebours : « annule » / « stop », « modifie », clic, et rien d’autre n’y touche', () => {
  for (const [dit, attendu] of [['annule', 'annule'], ['stop', 'annule'], ['modifie', 'garder'], ['envoie', 'envoyer']]) {
    const { a, h, actions } = monter();
    a.eveil(); a.final('Forge, corrige le test'); h.avancer(SILENCE_MS);
    assert.equal(a.etat, 'compte');
    a.controle('bonjour'); // phrase sans rapport : ignorée
    assert.equal(a.etat, 'compte');
    a.controle(dit, { final: true });
    assert.deepEqual(actions.at(-1), { type: attendu, texte: 'corrige le test' }, dit);
    h.avancer(COMPTE_MS * 2);
    assert.ok(!actions.slice(-1).some((x) => x.type === 'envoyer') || attendu === 'envoyer');
    assert.equal(actions.filter((x) => x.type === 'envoyer').length, attendu === 'envoyer' ? 1 : 0, dit);
  }
  const { a, h, actions } = monter();
  a.eveil(); a.final('forge écris un test'); h.avancer(SILENCE_MS);
  a.annuler(); // clic ou Échap
  h.avancer(COMPTE_MS);
  assert.deepEqual(actions.at(-1), { type: 'annule', texte: 'écris un test' });
});

test('« c’est tout » termine tout de suite ; 30 s au plus ; « Forge » seul puis rien', () => {
  let m = monter();
  m.a.eveil(); m.a.partiel('forge résume le README c’est tout');
  assert.equal(m.a.etat, 'compte');
  assert.equal(m.actions.find((x) => x.type === 'compte').texte, 'résume le README');

  m = monter();
  m.a.eveil();
  for (let i = 0; i < 40 && m.a.etat === 'ecoute'; i++) { m.a.partiel(`forge ${'mot '.repeat(i + 1)}`); m.h.avancer(1000); }
  assert.equal(m.a.etat, 'compte', 'coupé à 30 s');
  assert.ok(m.h.maintenant() <= MAX_MS + 1000);

  m = monter();
  m.a.eveil();
  m.h.avancer(ATTENTE_DEBUT_MS);
  assert.equal(m.a.etat, 'veille');
  assert.equal(m.actions.at(-1).type, 'rien-entendu');
});

test('commande vocale : exécutée sans compte à rebours (ce n’est pas un message à Claude)', () => {
  const { a, h, actions } = monter();
  a.eveil(); a.final('forge ouvre l’hologramme'); h.avancer(SILENCE_MS);
  assert.deepEqual(actions.at(-1), { type: 'commande', intention: { type: 'hologramme' } });
  assert.equal(a.etat, 'veille');
  assert.equal(a.eveil(), false, 'la fin de la phrase ne réveille pas FORGE');
  h.avancer(CALME_MS);
  a.eveil(); a.final('Forge change d’univers pour jardin zen'); h.avancer(SILENCE_MS);
  assert.deepEqual(actions.at(-1).intention, { type: 'univers', id: 'zen', dit: 'jardin zen' });
});

test('phrase courte réécoutée par la grammaire des commandes : une commande entière l’emporte, sinon la dictée', async () => {
  const h = horlogeFausse();
  /** @type {any[]} */ const actions = [];
  /** @type {string[]} */ const verifiees = [];
  let reponse = /** @type {any} */ ({ type: 'arreter' });
  const a = new AutomateVoix({ agir: (x) => actions.push(x), horloge: h,
    verifier: (t) => { verifiees.push(t); return Promise.resolve(reponse); } });
  a.allumer();
  a.eveil(); a.final('forge arras t es'); h.avancer(SILENCE_MS);
  assert.equal(a.etat, 'ecoute', 'en attente de la réécoute');
  await Promise.resolve(); await Promise.resolve();
  assert.deepEqual(actions.at(-1), { type: 'commande', intention: { type: 'arreter' } });
  assert.deepEqual(verifiees, ['arras t es']);
  h.avancer(2000);
  reponse = null;
  a.eveil(); a.final('forge écris un test'); h.avancer(SILENCE_MS);
  await Promise.resolve(); await Promise.resolve();
  assert.deepEqual(actions.at(-1), { type: 'compte', texte: 'écris un test', dureeMs: COMPTE_MS });
  h.avancer(COMPTE_MS + 2000);
  a.eveil(); a.final('forge ouvre l’hologramme'); h.avancer(SILENCE_MS);
  assert.equal(verifiees.length, 2, 'commande déjà comprise : pas de réécoute');
});

test('garde anti-écho : pas d’éveil pendant que FORGE parle, ni juste après', () => {
  const { a, h } = monter();
  a.tts(true);
  assert.equal(a.eveil(), false);
  a.tts(false);
  h.avancer(ECHO_MS - 100);
  assert.equal(a.eveil(), false);
  h.avancer(200);
  assert.equal(a.eveil(), true);
});

test('éteindre pendant le compte à rebours : le texte reste dans la saisie, rien ne part', () => {
  const { a, h, actions } = monter();
  a.eveil(); a.final('forge explique ce fichier'); h.avancer(SILENCE_MS);
  a.eteindre();
  assert.equal(a.etat, 'eteint');
  assert.deepEqual(actions.at(-1), { type: 'garder', texte: 'explique ce fichier' });
  h.avancer(COMPTE_MS * 2);
  assert.ok(!actions.some((x) => x.type === 'envoyer'));
  assert.equal(a.eveil(), false, 'éteint : plus d’éveil');
});

test('mot d’éveil entendu de travers par le reconnaisseur libre : retiré quand même', () => {
  assert.equal(sansEveil('force lance les tests'), 'lance les tests');
  assert.equal(sansEveil('Forge, annule'), 'annule');
  assert.equal(sansEveil('corrige le bug'), 'corrige le bug');
});

test('détecteur du mot d’éveil : « forge » en premier mot, confiance, niveau sonore, sensibilité', () => {
  const d = new DetecteurEveil(); // basse par défaut
  assert.equal(d.niveau, 'basse');
  const fort = { pic: 0.1, plancher: 0.004 };
  // Le partiel ne fait que proposer un candidat.
  assert.equal(d.candidat('forge', fort), true);
  assert.equal(d.candidat('hé forge', fort), true);
  assert.equal(d.candidat('ok forge [unk]', fort), true);
  assert.equal(d.candidat('[unk] forge', fort), false, 'pas en premier mot');
  assert.equal(d.candidat('il faudra forge', fort), false);
  assert.equal(d.candidat('forge', { pic: 0.01, plancher: 0.004 }), false, 'trop faible pour la pièce');
  assert.equal(d.candidat('forge', { pic: 0.03, plancher: 0.004, lecture: true }), false, 'pas plus fort que la musique');
  assert.equal(d.candidat('forge', { pic: 0.06, plancher: 0.004, lecture: true }), true);
  // Le final décide, avec la confiance du mot.
  const r = (/** @type {string} */ t, /** @type {number} */ c) => ({ text: t, result: t.split(' ').map((w) => ({ word: w, conf: w === 'forge' ? c : 1 })) });
  assert.equal(d.final(r('forge', 0.95), fort).ok, true);
  assert.equal(d.final(r('hé forge', 0.95), fort).ok, true);
  const bas = d.final(r('forge', 0.7), fort);
  assert.equal(bas.ok, false);
  assert.match(bas.raison, /confiance/);
  assert.equal(bas.conf, 0.7);
  assert.equal(d.final(r('il faudra forge', 0.99), fort).ok, false, 'au milieu de la phrase : refusé');
  assert.equal(d.final(r('[unk] [unk] forge [unk]', 0.99), fort).ok, false);
  assert.equal(d.final({ text: 'forge' }, fort).ok, false, 'sans confiance : refusé');
  assert.equal(d.final(r('forger', 0.99), fort).ok, false);
  assert.equal(d.final(r('forge', 0.99), { pic: 0.005, plancher: 0.004 }).ok, false, 'trop faible');
  const haute = new DetecteurEveil('haute');
  assert.equal(haute.final(r('forge', 0.62), fort).ok, true);
  const normale = new DetecteurEveil('normale');
  assert.equal(normale.final(r('forge', 0.65), fort).ok, false);
  assert.equal(normale.final(r('forge', 0.75), fort).ok, true);
  assert.equal(new DetecteurEveil(0.5).niveau, 'normale', 'ancien réglage numérique');
  assert.equal(new DetecteurEveil(/** @type {any} */ ('n’importe quoi')).niveau, 'basse');
});

test('raccourci clavier : écoute sans mot d’éveil, même juste après la voix de FORGE', () => {
  const { a, h } = monter();
  a.tts(true); a.tts(false);
  assert.equal(a.eveil(), false, 'garde anti-écho');
  h.avancer(ECHO_MS - 100);
  assert.equal(a.eveil(), false, 'toujours dans les 3 s');
  assert.equal(a.eveil(true), true, 'geste volontaire');
  assert.equal(a.etat, 'ecoute');
  assert.equal(ECHO_MS, 3000);
});

test('« …, Forge, annule » pendant l’écoute : commande abandonnée ; « Forge, annule le commit » reste une demande', () => {
  const m = monter();
  m.a.eveil();
  m.a.partiel('forge lance les tests forge annule'); // provisoire : on attend le définitif
  assert.equal(m.a.etat, 'ecoute');
  m.a.final('forge lance les tests du projet');
  m.a.partiel('forge annule');
  m.a.final('forge annule'); // même texte que le provisoire : l’abandon part quand même
  assert.equal(m.a.etat, 'veille');
  assert.equal(m.actions.at(-1).type, 'abandon');
  m.h.avancer(SILENCE_MS * 3);
  assert.ok(!m.actions.some((x) => x.type === 'compte' || x.type === 'envoyer'));
  const n = monter();
  n.a.eveil();
  n.a.final('forge annule le dernier commit');
  n.h.avancer(SILENCE_MS + 10);
  assert.equal(n.a.etat, 'compte');
});

test('compte à rebours ASYMÉTRIQUE : annuler/modifier tolérants, « envoyer » seulement final et sans mot inconnu', () => {
  const avecCompte = () => { const m = monter(); m.a.eveil(); m.a.final('forge corrige le test'); m.h.avancer(SILENCE_MS); assert.equal(m.a.etat, 'compte'); return m; };
  for (const [dit, o] of /** @type {[string, any][]} */ ([['[unk] envoie [unk]', { final: true }], ["[unk] c'est bon [unk]", { final: true }],
    ['envoie', { final: false }], ['c est', { final: true }], ['oui', { final: true }], ['go', { final: true }]])) {
    const m = avecCompte();
    m.a.controle(dit, o);
    assert.equal(m.a.etat, 'compte', `« ${dit} » n’envoie pas`);
  }
  for (const [dit, attendu] of [['ne l envoie pas', 'garder'], ["n'envoie pas", 'garder'], ['[unk] annule [unk]', 'annule'], ['[unk] non [unk]', 'annule'], ['modifie', 'garder']]) {
    const m = avecCompte();
    m.a.controle(dit); // provisoire
    assert.equal(m.actions.at(-1).type, attendu, dit);
  }
});

test('écho : la voix de FORGE n’entre ni dans la commande ni dans le compte à rebours', () => {
  const m = monter();
  m.a.eveil();
  m.a.tts(true);
  m.a.final('tests terminés tout est vert');
  m.a.tts(false);
  m.a.final('forge corrige le test');
  m.h.avancer(SILENCE_MS);
  assert.equal(m.actions.find((x) => x.type === 'compte').texte, 'corrige le test');
  m.a.tts(true);
  m.a.controle('stop', { final: true });
  m.a.tts(false);
  m.a.controle('non', { final: true }); // dans les 3 s qui suivent : écho possible
  assert.equal(m.a.etat, 'compte');
});

test('approbation à la voix : jamais d’un provisoire, ni de « permis » ; « autorise » définitif seulement', () => {
  const m = monter();
  m.a.eveil(); m.a.partiel('forge autorise'); m.h.avancer(SILENCE_MS + 10);
  assert.ok(!m.actions.some((x) => x.type === 'commande' && x.intention.type === 'autoriser'), 'provisoire');
  const n = monter();
  n.a.eveil(); n.a.final('forge permis'); n.h.avancer(SILENCE_MS + 10);
  assert.ok(!n.actions.some((x) => x.type === 'commande' && x.intention.type === 'autoriser'), 'permis');
  const o = monter();
  o.a.eveil(); o.a.final('forge autorise une fois'); o.h.avancer(SILENCE_MS + 10);
  assert.deepEqual(o.actions.at(-1), { type: 'commande', intention: { type: 'autoriser', portee: 'une-fois' } });
});

test('FORGE caché : le compte à rebours ne part pas seul, il faut dire « envoie » (sinon le texte reste)', () => {
  let cache = true;
  const h = horlogeFausse();
  /** @type {any[]} */ const actions = [];
  const a = new AutomateVoix({ agir: (x) => actions.push(x), horloge: h, cache: () => cache });
  a.allumer(); a.eveil(); a.final('forge corrige le test'); h.avancer(SILENCE_MS + 10);
  h.avancer(COMPTE_MS + 10);
  assert.equal(actions.at(-1).type, 'confirmer');
  assert.ok(!actions.some((x) => x.type === 'envoyer'));
  a.controle('forge envoie', { final: true });
  assert.equal(actions.at(-1).type, 'envoyer');
  a.eveil(true); a.final('forge relance'); h.avancer(SILENCE_MS + 10); h.avancer(COMPTE_MS + 10);
  h.avancer(30000);
  assert.equal(actions.at(-1).type, 'garder', '30 s sans réponse : gardé dans la saisie, pas envoyé');
  cache = false;
});
