// @ts-check
// Compréhension locale des phrases dites en mode mains libres.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normaliser, detecterEveil, analyserIntention, trouverUnivers, sansFinDeCommande, finDeCommande } from '../page/voix-intentions.js';

const UNIVERS = [
  { id: 'hud', nom: 'Hologramme HUD' }, { id: 'cyberpunk', nom: 'Cyberpunk néon' }, { id: 'station', nom: 'Station spatiale' },
  { id: 'terminal', nom: 'Terminal rétro' }, { id: 'sobre', nom: 'Sobre' }, { id: 'zen', nom: 'Jardin zen' },
  { id: 'afrofutur', nom: 'Afrofuturisme béninois' }, { id: 'medieval', nom: 'Forge médiévale' },
  { id: 'synthwave', nom: 'Synthwave années 80' }, { id: 'pixel', nom: 'Jeu vidéo pixel 8-bit' },
  { id: 'abysses', nom: 'Abysses océaniques' }, { id: 'steampunk', nom: 'Steampunk' }, { id: 'cafe', nom: 'Café lofi' },
];
const comprendre = (/** @type {string} */ t) => analyserIntention(detecterEveil(t).reste, { univers: UNIVERS });

test('normalisation : accents, majuscules, apostrophes, ponctuation', () => {
  assert.equal(normaliser('  Hé, FORGE ! Arrête-toi…  '), 'he forge arrete toi');
  assert.equal(normaliser("Change d’univers"), 'change d univers');
});

test('mot d’éveil en tête : Forge, Hé Forge, OK Forge, variantes, petits mots', () => {
  for (const [dit, reste] of [
    ['Forge, lance les tests du projet', 'lance les tests du projet'], ['forge lance les tests', 'lance les tests'],
    ['Hé Forge, arrête', 'arrête'], ['ok forge nouvelle conversation', 'nouvelle conversation'], ['OK Forge', ''],
    ['euh forge musique', 'musique'], ['hey forges pause', 'pause'], ['eh forge, lis la réponse', 'lis la réponse'],
    ['Forger arrête', 'arrête'],
  ]) {
    const r = detecterEveil(dit);
    assert.equal(r.eveil, true, dit);
    assert.equal(r.reste, reste, dit);
  }
  for (const dit of ['la forge médiévale', 'je forge une épée', 'bonjour', '', 'okay', 'les forges']) {
    assert.equal(detecterEveil(dit).eveil, false, dit);
  }
});

test('commandes : au moins 40 tournures', () => {
  /** @type {[string, any][]} */
  const cas = [
    ['Forge, arrête', { type: 'arreter' }], ['Forge, stop', { type: 'arreter' }], ['forge arrête claude', { type: 'arreter' }],
    ['Hé Forge, arrête tout', { type: 'arreter' }], ['forge euh arrête s’il te plaît', { type: 'arreter' }], ['Forge, interromps', { type: 'arreter' }],
    ['Forge, nouvelle conversation', { type: 'nouvelle' }], ['forge ouvre une nouvelle conversation', { type: 'nouvelle' }],
    ['Forge, nouvelle discussion', { type: 'nouvelle' }], ['forge on recommence à zéro', { type: 'nouvelle' }],
    ['Forge, ouvre l’hologramme', { type: 'hologramme' }], ['forge hologramme', { type: 'hologramme' }],
    ['Forge, montre-moi la constellation', { type: 'hologramme' }], ['Forge, affiche l’hologramme du projet', { type: 'hologramme' }],
    ['forge ouvre lolo grammes', { type: 'hologramme' }], ['forge arrêtait', { type: 'arreter' }],
    ['Forge, mini-HUD', { type: 'mini-hud' }], ['forge ouvre le mini hud', { type: 'mini-hud' }], ['Forge, minihud', { type: 'mini-hud' }],
    ['Forge, musique', { type: 'musique', action: 'lecture' }], ['forge lance la musique', { type: 'musique', action: 'lecture' }],
    ['Forge, mets de la musique s’il te plaît', { type: 'musique', action: 'lecture' }],
    ['Forge, pause', { type: 'musique', action: 'pause' }], ['forge coupe la musique', { type: 'musique', action: 'pause' }],
    ['Forge, arrête la musique', { type: 'musique', action: 'pause' }],
    ['Forge, suivante', { type: 'musique', action: 'suivante' }], ['forge morceau suivant', { type: 'musique', action: 'suivante' }],
    ['Forge, change de musique', { type: 'musique', action: 'suivante' }],
    ["Forge, change d'univers pour Cyberpunk", { type: 'univers', id: 'cyberpunk', dit: 'cyberpunk' }],
    ['forge change d’univers pour le jardin zen', { type: 'univers', id: 'zen', dit: 'le jardin zen' }],
    ['Forge, univers station spatiale', { type: 'univers', id: 'station', dit: 'station spatiale' }],
    ['Forge, passe à l’univers synthwave', { type: 'univers', id: 'synthwave', dit: 'synthwave' }],
    ['Forge, change de thème pour sobre', { type: 'univers', id: 'sobre', dit: 'sobre' }],
    ['Forge, change d’univers pour steam punk', { type: 'univers', id: 'steampunk', dit: 'steam punk' }],
    ['Forge, change d’univers pour licorne', { type: 'univers', id: null, dit: 'licorne' }],
    ['Forge, lis la réponse', { type: 'lire-reponse' }], ['forge lis-moi la dernière réponse', { type: 'lire-reponse' }],
    ['Forge, lis ce que Claude a dit', { type: 'lire-reponse' }], ['Forge, répète', { type: 'repeter' }],
    ['forge tu peux répéter', { type: 'repeter' }], ['Forge, redis-le', { type: 'repeter' }],
    ['Forge, lis la demande', { type: 'lire-demande' }], ['forge qu’est-ce qu’il demande', { type: 'lire-demande' }],
    ['Forge, autorise une fois', { type: 'autoriser', portee: 'une-fois' }], ['forge j’autorise', { type: 'autoriser', portee: 'une-fois' }],
    ['Forge, accepte', { type: 'autoriser', portee: 'une-fois' }], ['forge oui autorise cette fois', { type: 'autoriser', portee: 'une-fois' }],
    ['Forge, autorise toujours pour ce projet', { type: 'autoriser', portee: 'projet' }], ['forge toujours pour ce projet', { type: 'autoriser', portee: 'projet' }],
    ['Forge, autorise toujours', { type: 'autoriser', portee: 'toujours' }],
    ['Forge, refuse', { type: 'refuser' }], ['forge non', { type: 'refuser' }], ['Forge, je refuse', { type: 'refuser' }],
    ['forge ne l’autorise pas', { type: 'refuser' }],
    ['Forge, arrête le mode mains libres', { type: 'mains-libres-off' }], ['forge arrête d’écouter', { type: 'mains-libres-off' }],
    ['Forge', { type: 'vide' }], ['Forge, euh', { type: 'vide' }],
  ];
  assert.ok(cas.length >= 40);
  for (const [dit, attendu] of cas) assert.deepEqual(comprendre(dit), attendu, dit);
});

test('dictée : tout le reste part dans la saisie tel que dit (accents gardés), « c’est tout » retiré', () => {
  assert.deepEqual(comprendre('Forge, lance les tests du projet'), { type: 'dictee', texte: 'lance les tests du projet' });
  assert.deepEqual(comprendre('Forge, explique-moi le fichier serveur, c’est tout'), { type: 'dictee', texte: 'explique-moi le fichier serveur' });
  assert.deepEqual(comprendre('forge arrête de modifier le fichier index'), { type: 'dictee', texte: 'arrête de modifier le fichier index' });
  assert.deepEqual(comprendre('Forge, ouvre le fichier README et résume-le'), { type: 'dictee', texte: 'ouvre le fichier README et résume-le' });
  assert.deepEqual(comprendre('Forge, c’est tout'), { type: 'vide' });
  assert.equal(sansFinDeCommande('corrige le bug. C\'est tout.'), 'corrige le bug');
  assert.equal(finDeCommande('corrige le bug c’est tout'), true);
  assert.equal(finDeCommande('c’est tout ce que je veux savoir sur'), false);
});

test('compte à rebours : seulement annuler, modifier, envoyer', () => {
  const c = (/** @type {string} */ t) => analyserIntention(t, { contexte: 'compte' });
  for (const t of ['annule', 'Annuler !', 'stop', 'non', 'laisse tomber', 'euh annule ça']) assert.deepEqual(c(t), { type: 'annuler' }, t);
  for (const t of ['modifie', 'attends', 'je corrige', 'garde-le']) assert.deepEqual(c(t), { type: 'modifier' }, t);
  for (const t of ['envoie', 'vas-y', 'c’est bon']) assert.deepEqual(c(t), { type: 'envoyer' }, t);
  for (const t of ['bonjour tout le monde', '', 'lance les tests', 'c’est', 'oui', 'go']) assert.equal(c(t), null, t);
  for (const t of ['ne l’envoie pas', 'n’envoie pas']) assert.deepEqual(c(t), { type: 'modifier' }, t);
});

test('univers : noms approchés', () => {
  assert.equal(trouverUnivers('cyber punk', UNIVERS), 'cyberpunk');
  assert.equal(trouverUnivers('le café', UNIVERS), 'cafe');
  assert.equal(trouverUnivers('pixel', UNIVERS), 'pixel');
  assert.equal(trouverUnivers('abysse', UNIVERS), 'abysses');
  assert.equal(trouverUnivers('médiéval', UNIVERS), 'medieval');
  assert.equal(trouverUnivers('xyz', UNIVERS), null);
});

test('grammaire du mot d’éveil : leurres proches de « forge » (« il faudra » n’éveille pas FORGE)', async () => {
  const { GRAMMAIRE_EVEIL, LEURRES_EVEIL } = await import('../page/voix-moteur.js');
  const { DetecteurEveil } = await import('../page/voix-automate.js');
  assert.ok(GRAMMAIRE_EVEIL.includes('forge') && GRAMMAIRE_EVEIL.includes('[unk]'));
  for (const l of LEURRES_EVEIL) {
    assert.ok(GRAMMAIRE_EVEIL.includes(l), l);
    assert.equal(DetecteurEveil.contient(l), false, `${l} ne contient pas le mot d’éveil`);
  }
});

test('porte d’énergie : voix « maintenant » sans garde, porte ouverte avec 700 ms de garde', async () => {
  const { PorteParole } = await import('../page/voix-moteur.js');
  const p = new PorteParole();
  for (let t = 0; t < 1000; t += 100) p.niveau(0.001, t); // bruit de fond
  assert.equal(p.voixMaintenant(0.001), false);
  assert.equal(p.voixMaintenant(0.05), true);
  assert.equal(p.niveau(0.05, 1000), true);
  assert.equal(p.niveau(0.001, 1500), true, 'garde');
  assert.equal(p.voixMaintenant(0.001), false, 'mais plus de voix maintenant');
  assert.equal(p.niveau(0.001, 1800), false);
});
