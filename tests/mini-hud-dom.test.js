import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installerFauxDom } from './faux-dom.js';
import { construireContenu } from '../page/mini-hud.js';
import { modeleMiniHud } from '../page/mini-hud-logique.js';
import { VueConversation } from '../page/conversation.js';

const PIEGE = '<img src=x onerror="alert(1)">';
const demandeBash = (command, id = 'd1') => ({ id, outil: 'Bash', entree: { command } });

/** Éléments du sous-arbre (racine comprise). */
const tous = (racine) => [racine, ...racine.descendants()];

function hud(actions = {}) {
  const doc = installerFauxDom();
  const appels = [];
  const c = construireContenu(/** @type {any} */ (doc), {
    arreter() { appels.push('arreter'); }, revenir() { appels.push('revenir'); },
    repondre(id, choix) { appels.push(`${id}:${choix}`); return actions.reussir ? actions.reussir() : true; },
  });
  return { c, appels, doc };
}

test('mini-HUD : le texte reçu reste du texte (aucun élément créé par une chaîne HTML)', () => {
  const { c } = hud();
  c.maj(modeleMiniHud({ etat: 'travail', phrase: `Je lance : ${PIEGE}`, tour: { debut: 0, fin: null, actions: 1, testsOk: false }, maintenant: 1000 }));
  assert.equal(c.racine.querySelector('.mh-phrase').textContent, `Je lance : ${PIEGE}`);
  c.maj(modeleMiniHud({ etat: 'attente', demande: demandeBash(`echo ${PIEGE}`), erreur: PIEGE }));
  assert.ok(c.racine.querySelector('.mh-commande').textContent.includes(PIEGE));
  assert.equal(tous(c.racine).filter((e) => e.tagName === 'IMG').length, 0);
  // innerHTML : seulement les icônes (chemins constants du module).
  for (const e of tous(c.racine)) if (e._innerHTML !== null) assert.equal(e.tagName, 'SVG', `innerHTML sur <${e.tagName}>`);
});

test('mini-HUD : un double clic n’envoie qu’une réponse, puis « réponse envoyée »', () => {
  const { c, appels } = hud();
  c.maj(modeleMiniHud({ etat: 'attente', demande: demandeBash('rm -rf build') }));
  const oui = c.racine.querySelector('.mh-choix button[data-choix="une-fois"]');
  const non = c.racine.querySelector('.mh-choix button[data-choix="non"]');
  oui.click();
  oui.click();
  non.click();
  assert.deepEqual(appels, ['d1:une-fois']);
  assert.equal(c.racine.querySelector('.mh-choix').hidden, true);
  assert.equal(c.racine.querySelector('.mh-issue').textContent, 'Autorisé une fois…');
});

test('mini-HUD : réponse non partie → choix de nouveau possibles, message clair', () => {
  let reussit = false;
  const { c, appels } = hud({ reussir: () => reussit });
  c.maj(modeleMiniHud({ etat: 'attente', demande: demandeBash('ls'), connecte: true }));
  const boutons = c.racine.querySelectorAll('.mh-choix button');
  boutons[3].click();
  assert.deepEqual(appels, ['d1:non']);
  assert.ok(boutons.every((b) => !b.disabled), 'boutons rendus');
  assert.equal(c.racine.querySelector('.mh-choix').hidden, false);
  assert.match(c.racine.querySelector('.mh-issue').textContent, /non envoyée/);
  reussit = true;
  boutons[0].click();
  assert.deepEqual(appels, ['d1:non', 'd1:une-fois']);
  assert.equal(c.racine.querySelector('.mh-issue').textContent, 'Autorisé une fois…');
});

test('mini-HUD : sans connexion, choix bloqués et « Reconnexion… » ; nombre d’autres demandes', () => {
  const { c, appels } = hud();
  c.maj(modeleMiniHud({ etat: 'erreur', demande: demandeBash('ls'), connecte: false, autres: 2 }));
  const boutons = c.racine.querySelectorAll('.mh-choix button');
  assert.ok(boutons.every((b) => b.disabled));
  boutons[0].click();
  assert.deepEqual(appels, []);
  assert.match(c.racine.querySelector('.mh-issue').textContent, /^Reconnexion/);
  assert.equal(c.racine.querySelector('.mh-autres').textContent, '(+2 autres en attente)');
  c.maj(modeleMiniHud({ etat: 'attente', demande: demandeBash('ls'), connecte: true }));
  assert.ok(boutons.every((b) => !b.disabled), 'la connexion revient : choix rendus');
  assert.equal(c.racine.querySelector('.mh-issue').hidden, true);
});

function vueAvec(repondre) {
  const doc = installerFauxDom();
  const fil = doc.createElement('div');
  const colonne = doc.createElement('div');
  fil.append(colonne);
  return new VueConversation(/** @type {any} */ (fil), /** @type {any} */ (colonne), repondre, {
    construireVide: () => /** @type {any} */ (doc.createElement('div')),
  });
}

test('repondreA : même chemin que la carte, une seule réponse', () => {
  const envois = [];
  const vue = vueAvec((id, choix) => { envois.push(`${id}:${choix}`); return true; });
  vue.demande(demandeBash('git push --force'));
  assert.equal(vue.demandesEnAttente().length, 1);
  assert.equal(vue.repondreA('d1', 'toujours'), true);
  assert.equal(vue.repondreA('d1', 'non'), false, 'déjà répondue');
  assert.deepEqual(envois, ['d1:toujours']);
  assert.equal(vue.demandesEnAttente()[0].repondu, 'toujours');
  assert.equal(vue.repondreA('inconnue', 'non'), false);
});

test('repondreA : envoi raté → false, carte de nouveau cliquable, puis réponse possible', () => {
  let connecte = false;
  const envois = [];
  const vue = vueAvec((id, choix) => { if (!connecte) return false; envois.push(`${id}:${choix}`); return true; });
  vue.demande(demandeBash('ls'));
  assert.equal(vue.repondreA('d1', 'une-fois'), false);
  const carte = vue.colonne.querySelector('.autor');
  assert.equal(carte.dataset.choix, undefined);
  assert.ok(carte.querySelectorAll('.autor-choix button').every((b) => !b.disabled));
  assert.equal(vue.demandesEnAttente()[0].repondu, null);
  connecte = true;
  assert.equal(vue.repondreA('d1', 'une-fois'), true);
  assert.deepEqual(envois, ['d1:une-fois']);
});

test('carte : « Toujours pour ce projet » si le serveur le permet, indisponible (info-bulle) pour une action irréversible', () => {
  const envois = [];
  const vue = vueAvec((id, choix) => { envois.push(`${id}:${choix}`); return true; });
  vue.demande({ ...demandeBash('rm -rf build', 'd1'), niveau: 'attention', memorisable: false });
  vue.demande({ ...demandeBash('node -e "1"', 'd2'), niveau: 'verifier', memorisable: true });
  const [c1, c2] = vue.colonne.querySelectorAll('.autor');
  const p1 = c1.querySelector('.autor-choix button[data-choix="projet"]');
  const p2 = c2.querySelector('.autor-choix button[data-choix="projet"]');
  assert.equal(p1.getAttribute('aria-disabled'), 'true');
  assert.equal(p1.title, 'Jamais pour une action irréversible');
  p1.click();
  assert.equal(vue.repondreA('d1', 'projet'), false);
  assert.deepEqual(envois, []);
  assert.equal(p2.getAttribute('aria-disabled'), null);
  assert.equal(vue.repondreA('d2', 'projet'), true);
  assert.deepEqual(envois, ['d2:projet']);
});

test('carte : sans avis du serveur, pas de « Toujours pour ce projet » (prudence)', () => {
  const vue = vueAvec(() => true);
  vue.demande(demandeBash('node x.js'));
  const b = vue.colonne.querySelector('.autor-choix button[data-choix="projet"]');
  assert.equal(b.getAttribute('aria-disabled'), 'true');
});

test('mini-HUD : bouton « Projet » caché si la demande n’est pas mémorisable', () => {
  const { c, appels } = hud();
  c.maj(modeleMiniHud({ etat: 'attente', demande: { ...demandeBash('Remove-Item x'), niveau: 'attention', memorisable: true }, connecte: true }));
  const projet = c.racine.querySelector('.mh-choix button[data-choix="projet"]');
  assert.equal(projet.hidden, true, 'attention : jamais, même si le serveur se trompait');
  c.maj(modeleMiniHud({ etat: 'attente', demande: { ...demandeBash('node x.js', 'd2'), niveau: 'verifier', memorisable: true }, connecte: true }));
  assert.equal(projet.hidden, false);
  projet.click();
  assert.deepEqual(appels, ['d2:projet']);
  assert.equal(c.racine.querySelector('.mh-issue').textContent, 'Autorisé pour ce projet…');
});
