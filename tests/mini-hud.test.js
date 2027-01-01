import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  tronquer, libelleOutil, resumeTour, modeleMiniHud, decisionNotification, titreFenetre, doitOuvrirSeul, doitInviter,
  LIBELLES_MINI_HUD, TITRE_ATTENTE, TITRE_BASE,
} from '../page/mini-hud-logique.js';

const bash = (command) => ({ id: 'd1', outil: 'Bash', entree: { command } });
const tour = (o = {}) => ({ debut: 1000, fin: null, actions: 0, testsOk: false, ...o });

test('tronquer : une ligne, coupée avec « … » au maximum demandé', () => {
  assert.equal(tronquer('  a\n  b\tc '), 'a b c');
  assert.equal(tronquer('x'.repeat(80)), 'x'.repeat(80));
  const t = tronquer('y'.repeat(200));
  assert.equal(t.length, 80);
  assert.ok(t.endsWith('…'));
  assert.equal(tronquer(null), '');
  assert.equal(tronquer('abcdef', 4), 'abc…');
});

test('libelleOutil : la nature de l’outil, jamais son entrée', () => {
  assert.equal(libelleOutil('PowerShell'), 'PowerShell');
  assert.equal(libelleOutil('Bash'), 'Bash');
  assert.equal(libelleOutil('Write'), 'Modification de fichier');
  assert.equal(libelleOutil('Read'), 'Lecture');
  assert.equal(libelleOutil('WebFetch'), 'Accès à Internet');
  assert.equal(libelleOutil('mcp__x__y'), 'Outil mcp__x__y');
  assert.equal(libelleOutil('a b<script>'), 'Outil abscript');
  assert.equal(libelleOutil(undefined), 'Outil');
});

test('resumeTour : actions, tests et durée', () => {
  assert.equal(resumeTour(tour({ actions: 12, testsOk: true, fin: 66000 })), '12 actions · tests ✓ · 1 min 05');
  assert.equal(resumeTour(tour({ actions: 1, fin: 9000 })), '1 action · 8 s');
  assert.equal(resumeTour({ actions: 0 }), 'aucune action');
});

test('modeleMiniHud : travail — réacteur animé, phrase, durée, actions, Arrêter', () => {
  const m = modeleMiniHud({ etat: 'travail', phrase: 'Je lance : pytest', tour: tour({ actions: 3 }), maintenant: 66000 });
  assert.equal(m.statut, 'CLAUDE TRAVAILLE');
  assert.equal(m.phrase, 'Je lance : pytest');
  assert.equal(m.duree, '1 min 05');
  assert.equal(m.actions, '3 actions');
  assert.equal(m.anime, true);
  assert.equal(m.arreter, true);
  assert.equal(m.demande, null);
  assert.equal(modeleMiniHud({ etat: 'travail', tour: tour() }).phrase, 'Je réfléchis…');
});

test('modeleMiniHud : attente — commande ENTIÈRE, niveau de risque, choix déjà envoyé', () => {
  const longue = `git push --force origin main ${'&& echo ok '.repeat(30)}`;
  const m = modeleMiniHud({ etat: 'attente', tour: tour({ actions: 2 }), demande: bash(longue), maintenant: 5000 });
  assert.equal(m.statut, 'ATTEND VOTRE RÉPONSE');
  assert.equal(m.phrase, 'Claude attend votre accord');
  assert.equal(m.demande.risque, 'attention');
  assert.equal(m.demande.libelleRisque, 'Attention');
  assert.equal(m.demande.commande, longue, 'jamais tronquée');
  assert.equal(m.demande.invite, '$');
  assert.equal(m.demande.repondu, null);
  assert.equal(m.arreter, true, 'le tour continue : Arrêter reste possible');
  const r = modeleMiniHud({ etat: 'attente', demande: bash('ls'), repondu: 'non' });
  assert.equal(r.demande.risque, 'verifier');
  assert.equal(r.demande.repondu, 'non');
  assert.equal(r.anime, false);
});

test('modeleMiniHud : prêt, terminé, erreur', () => {
  assert.equal(modeleMiniHud({ etat: 'pret' }).phrase, 'En attente de votre message');
  const fini = modeleMiniHud({ etat: 'pret', tour: tour({ actions: 4, testsOk: true, fin: 9000 }) });
  assert.equal(fini.phrase, 'Terminé · 4 actions · tests ✓ · 8 s');
  assert.equal(fini.arreter, false);
  assert.equal(fini.duree, '8 s');
  const err = modeleMiniHud({ etat: 'erreur', erreur: 'Processus mort' });
  assert.equal(err.statut, LIBELLES_MINI_HUD.erreur);
  assert.equal(err.phrase, 'Processus mort');
  assert.equal(modeleMiniHud({ etat: 'erreur', connecte: false }).phrase, 'Connexion perdue');
  assert.equal(modeleMiniHud({ etat: /** @type {any} */ ('inconnu') }).statut, 'PRÊT');
});

const ctx = (o = {}) => ({ actif: true, cache: true, conversation: 'c1', dernierTourNotifie: null, ...o });

test('decisionNotification : rien si la fenêtre est au premier plan ou si les alertes sont coupées', () => {
  assert.equal(decisionNotification({ type: 'demande', demande: bash('ls') }, ctx({ cache: false })), null);
  assert.equal(decisionNotification({ type: 'demande', demande: bash('ls') }, ctx({ actif: false })), null);
  assert.equal(decisionNotification({ type: 'fin', ok: true, tour: tour({ fin: 2000 }) }, ctx({ cache: false })), null);
});

test('decisionNotification : demande d’accord — outil et risque seulement, reste affichée', () => {
  const n = decisionNotification({ type: 'demande', demande: { id: 'd', outil: 'PowerShell', entree: { command: 'Remove-Item -Recurse C:\\x' } } }, ctx());
  assert.equal(n.titre, 'FORGE attend votre accord');
  assert.equal(n.corps, 'PowerShell · Attention — ouvrez FORGE pour lire la demande');
  assert.equal(n.tag, 'forge-c1');
  assert.equal(n.exigeInteraction, true);
  assert.equal(n.demande, true);
});

test('decisionNotification : aucun secret, commande, chemin ni adresse dans une notification', () => {
  const secrets = [
    [bash('curl -H "Authorization: Bearer x-tres-secret" https://api.example.com/v1'), ['Bearer', 'secret', 'Authorization', 'curl', 'example']],
    [bash('export TOKEN=ghp_abcdef123456 && npm publish'), ['TOKEN', 'ghp_', 'export', 'npm']],
    [bash('psql postgres://u:pw@db.local:5432/prod'), ['postgres', 'pw@', 'db.local', 'psql']],
    [{ id: 'd', outil: 'Write', entree: { file_path: 'C:\\Users\\moi\\.ssh\\id_rsa', content: 'CLE PRIVEE' } }, ['ssh', 'id_rsa', 'Users', 'CLE']],
    [{ id: 'd', outil: 'WebFetch', entree: { url: 'https://user:motdepasse@site.example/?jeton=abc' } }, ['motdepasse', 'jeton', 'site.example']],
  ];
  for (const [demande, interdits] of secrets) {
    const n = decisionNotification({ type: 'demande', demande }, ctx());
    for (const mot of interdits) assert.ok(!`${n.titre} ${n.corps}`.includes(mot), `« ${mot} » dans « ${n.corps} »`);
  }
  const err = decisionNotification({ type: 'fin', ok: false, erreur: 'ENOENT C:\\Users\\moi\\secret.txt TOKEN=abc', tour: tour({ fin: 2000 }) }, ctx());
  assert.ok(!err.corps.includes('secret') && !err.corps.includes('TOKEN'), 'pas le message brut d’une erreur');
});

test('decisionNotification : tour fini — une fois par tour, résumé sur une ligne', () => {
  const t = tour({ actions: 5, testsOk: true, fin: 9000 });
  const n = decisionNotification({ type: 'fin', ok: true, tour: t }, ctx());
  assert.equal(n.titre, 'Claude a terminé');
  assert.equal(n.corps, '5 actions · tests ✓ · 8 s');
  assert.equal(n.exigeInteraction, false);
  assert.equal(n.tour, 1000);
  assert.equal(decisionNotification({ type: 'fin', ok: true, tour: t }, ctx({ dernierTourNotifie: 1000 })), null, 'pas deux fois');
});

test('decisionNotification : erreur générique ; arrêt volontaire silencieux ; rien de « fin » si le mini-HUD est ouvert', () => {
  const n = decisionNotification({ type: 'fin', ok: false, erreur: 'E'.repeat(300), tour: tour({ fin: 2000 }) }, ctx());
  assert.equal(n.titre, 'Erreur dans FORGE');
  assert.equal(decisionNotification({ type: 'fin', ok: true, tour: tour({ fin: 2000 }) }, ctx({ miniHudOuvert: true })), null);
  assert.equal(decisionNotification({ type: 'fin', ok: false, erreur: 'x', tour: tour({ fin: 2000 }) }, ctx({ miniHudOuvert: true })), null);
  assert.ok(decisionNotification({ type: 'demande', demande: bash('ls') }, ctx({ miniHudOuvert: true })), 'la demande d’accord, si');
  assert.equal(decisionNotification({ type: 'fin', ok: false, erreur: 'Arrêté', tour: tour() }, ctx()), null);
  assert.equal(decisionNotification({ type: 'erreur', erreur: 'Connexion perdue' }, ctx({ conversation: null })).tag, 'forge-accueil');
});

test('titreFenetre : pastille seulement en attente et sans le focus', () => {
  assert.equal(titreFenetre({ etat: 'attente', focus: false }), TITRE_ATTENTE);
  assert.equal(titreFenetre({ etat: 'attente', focus: true }), TITRE_BASE);
  assert.equal(titreFenetre({ etat: 'travail', focus: false }), TITRE_BASE);
  assert.equal(titreFenetre({ etat: 'attente', focus: false, arrete: true }), 'FORGE (arrêté)');
});

test('doitOuvrirSeul : seulement si l’option est voulue, l’API présente et Claude occupé', () => {
  const base = { option: true, disponible: true, ouvert: false, etat: 'travail' };
  assert.equal(doitOuvrirSeul(base), true);
  assert.equal(doitOuvrirSeul({ ...base, etat: 'attente' }), true);
  assert.equal(doitOuvrirSeul({ ...base, etat: 'pret' }), false);
  assert.equal(doitOuvrirSeul({ ...base, option: false }), false);
  assert.equal(doitOuvrirSeul({ ...base, disponible: false }), false);
  assert.equal(doitOuvrirSeul({ ...base, ouvert: true }), false);
  assert.equal(doitOuvrirSeul({ ...base, fermeCeTour: true }), false, 'fermé par vous pendant ce tour : pas rouvert');
});

test('doitInviter : une fois par tour, jamais si le mini-HUD est ou a été ouvert pendant ce tour', () => {
  const base = { ouvert: false, ouvertCeTour: false, inviteCeTour: false };
  assert.equal(doitInviter(base), true);
  assert.equal(doitInviter({ ...base, ouvert: true }), false);
  assert.equal(doitInviter({ ...base, ouvertCeTour: true }), false);
  assert.equal(doitInviter({ ...base, inviteCeTour: true }), false);
});

test('modeleMiniHud : autres demandes en attente, choix bloqués sans connexion', () => {
  assert.equal(modeleMiniHud({ etat: 'attente', demande: bash('ls'), autres: 0 }).demande.autres, '');
  assert.equal(modeleMiniHud({ etat: 'attente', demande: bash('ls'), autres: 1 }).demande.autres, '(+1 autre en attente)');
  assert.equal(modeleMiniHud({ etat: 'attente', demande: bash('ls'), autres: 3 }).demande.autres, '(+3 autres en attente)');
  assert.equal(modeleMiniHud({ etat: 'attente', demande: bash('ls'), connecte: true }).demande.horsLigne, false);
  assert.equal(modeleMiniHud({ etat: 'erreur', demande: bash('ls'), connecte: false }).demande.horsLigne, true);
});
