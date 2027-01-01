// @ts-check
// Démarrage : serveur HTTP + WebSocket sur 127.0.0.1, jeton par lancement.

import http from 'node:http';
import { pipeline } from 'node:stream';
import { readFile } from 'node:fs/promises';
import { resolve, sep, extname, dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { creerJeton, hoteAutorise, origineAutorisee, jetonValide } from './securite.js';
import { lireProjets, ajouterProjet, detailsProjets, marquerProjetOuvert, retirerProjet, lireDernierDossier, noterDernierDossier } from './config.js';
import { DialogueDossier } from './dialogue-dossier.js';
import { creerProjet, emplacementParDefaut } from './nouveau-projet.js';
import { listerSessions } from './historique.js';
import { trouverClaude, URL_INSTALLATION, MESSAGE_CLAUDE_ABSENT } from './trouver-claude.js';
import { Conversations } from './conversations.js';
import { instanceEnCours, ecrireInstance, supprimerInstance, nettoyerMcp, purgerPieces } from './demarrage.js';
import { ouvrirFenetre } from './fenetre.js';
import { ArretAuto } from './arret-auto.js';
import { installerJournal } from './journal.js';
import { scriptManifestes, lireManifestes } from './univers.js';
import { Progression } from './progression.js';
import { lireReglages, changerReglages, listerRegles, retirerRegle, toutRetirer } from './regles-projet.js';
import { lireArbre } from './arbre-projet.js';
import { ModeleVocal, ouvrirModele } from './modele-vocal.js';
import { AUDIO, envoyerAudio, lireDossierMusique, choisirDossierMusique, listerMusique, cheminDe } from './musique.js';

export const PORT_DEFAUT = 4317;
const PORTS_ESSAYES = 50;
const CORPS_MAX = 1024 * 1024;
const DOSSIER_PAGE_DEFAUT = fileURLToPath(new URL('../page/', import.meta.url));

/** @type {Record<string, string>} */
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

/**
 * Politique de sécurité du contenu des pages : aucun script en ligne ni venu d'ailleurs ; styles en ligne permis
 * (attributs `style` posés par le thème) ; images et sons `data:`/`blob:` (fonds gardés dans IndexedDB) ;
 * WebSocket vers ce serveur seulement. Voix locale (étape 5) : `worker-src 'self'` écrit en clair (la reconnaissance
 * tourne dans un worker servi par FORGE, jamais depuis blob:) ; le module AudioWorklet de capture vient de 'self'
 * (script-src). Le WASM ne se compile QUE dans ce worker, sous sa propre politique (CSP_WORKER_VOIX) : la page garde
 * `script-src 'self'`, sans 'wasm-unsafe-eval' ni 'unsafe-eval'.
 */
export const CSP = [
  "default-src 'self'", "script-src 'self'", "worker-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
  "media-src 'self' blob:", "font-src 'self'", "connect-src 'self' ws://127.0.0.1:* ws://localhost:*",
  "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'",
].join('; ');

/** Worker de reconnaissance vocale (page/vendor/vosk/) : servi avec sa propre politique. */
export const CHEMIN_WORKER_VOIX = '/vendor/vosk/vosk-worker.js';
/**
 * Politique du worker vocal : il lit son WASM et le modèle sur ce serveur (connect-src 'self') ; 'wasm-unsafe-eval'
 * permet de COMPILER du WebAssembly, pas d'évaluer du texte (eval et new Function sont retirés du code d'Emscripten
 * par scripts/vendre-vosk.mjs, et restent interdits). Rien d'autre : ni réseau extérieur, ni sous-worker.
 */
export const CSP_WORKER_VOIX = [
  "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "connect-src 'self'", "worker-src 'none'",
].join('; ');

/**
 * Fichiers servis sans jeton : l'icône et le manifeste, que le navigateur demande sans cookie
 * (le manifeste et ses icônes sont chargés en mode « sans identifiants »). Rien de secret.
 * @param {string} chemin
 */
export function fichierPublic(chemin) {
  return chemin === '/manifest.webmanifest' || /^\/icones\/[a-z0-9-]+\.(?:svg|png|ico)$/.test(chemin);
}

const PAGE_ATTENTE = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>FORGE</title></head>'
  + '<body><p>FORGE : la page n\'est pas encore construite.</p></body></html>';

/** @param {http.ServerResponse} res @param {number} statut @param {any} corps */
function json(res, statut, corps) {
  res.writeHead(statut, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(corps));
}

/** @param {http.IncomingMessage} req @returns {Promise<any>} */
function lireCorps(req) {
  return new Promise((ok, ko) => {
    /** @type {Buffer[]} */
    const morceaux = [];
    let taille = 0;
    req.on('data', (/** @type {Buffer} */ m) => {
      taille += m.length;
      if (taille > CORPS_MAX) { ko(Object.assign(new Error('Requête trop volumineuse'), { statut: 413 })); req.destroy(); return; }
      morceaux.push(m);
    });
    req.on('end', () => {
      try { ok(JSON.parse(Buffer.concat(morceaux).toString('utf8') || '{}')); } catch {
        ko(Object.assign(new Error('Corps JSON invalide'), { statut: 400 }));
      }
    });
    req.on('error', ko);
  });
}

/** Jeton reçu en `?jeton=` ou `Authorization: Bearer`. @param {http.IncomingMessage} req @param {URL} url */
function jetonRecu(req, url) {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer ')) return auth.slice(7);
  return url.searchParams.get('jeton') ?? undefined;
}

export const NOM_COOKIE = 'mon_editeur_jeton';

/** Valeur du cookie du jeton (en-tête Cookie à plusieurs cookies, espaces tolérés). @param {http.IncomingMessage} req */
function cookieJeton(req) {
  const entete = req.headers.cookie;
  if (typeof entete !== 'string') return undefined;
  for (const morceau of entete.split(';')) {
    const i = morceau.indexOf('=');
    if (i === -1) continue;
    if (morceau.slice(0, i).trim() === NOM_COOKIE) return morceau.slice(i + 1).trim();
  }
  return undefined;
}

/**
 * @param {http.IncomingMessage} req @param {http.ServerResponse} res @param {string} dossier @param {string} chemin
 * @param {boolean} tete requête HEAD : en-têtes seulement @param {Record<string,string>} enTetes en-têtes en plus
 */
async function servirFichier(req, res, dossier, chemin, tete, enTetes) {
  const racine = dossier.endsWith(sep) ? dossier : dossier + sep;
  let relatif;
  try { relatif = chemin === '/' ? 'index.html' : decodeURIComponent(chemin.slice(1)); } catch { json(res, 404, { erreur: 'Introuvable' }); return; }
  const complet = resolve(racine, relatif);
  if (!complet.startsWith(racine)) {
    json(res, 404, { erreur: 'Introuvable' });
    return;
  }
  const ext = extname(complet).toLowerCase();
  if (AUDIO[ext]) { // pistes de la radio : en flux, avec les plages (avancer dans un morceau)
    try { await envoyerAudio(req, res, complet, enTetes); } catch { if (!res.headersSent) json(res, 404, { erreur: 'Introuvable' }); }
    return;
  }
  try {
    const contenu = await readFile(complet);
    res.writeHead(200, {
      ...enTetes, 'Content-Type': TYPES[ext] ?? 'application/octet-stream', 'Cache-Control': 'no-store',
      ...(ext === '.html' ? { 'Content-Security-Policy': CSP } : {}),
      ...(complet === resolve(racine, CHEMIN_WORKER_VOIX.slice(1)) ? { 'Content-Security-Policy': CSP_WORKER_VOIX } : {}),
    });
    res.end(tete ? undefined : contenu);
  } catch {
    if (relatif === 'index.html') {
      res.writeHead(200, { ...enTetes, 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-store', 'Content-Security-Policy': CSP });
      res.end(tete ? undefined : PAGE_ATTENTE);
    } else {
      json(res, 404, { erreur: 'Introuvable' });
    }
  }
}

/** @param {http.Server} serveur @param {number} port @returns {Promise<number>} */
function ecouter(serveur, port) {
  return new Promise((ok, ko) => {
    const surErreur = (/** @type {any} */ err) => { serveur.off('listening', surEcoute); ko(err); };
    const surEcoute = () => { serveur.off('error', surErreur); ok(/** @type {import('node:net').AddressInfo} */ (serveur.address()).port); };
    serveur.once('error', surErreur);
    serveur.once('listening', surEcoute);
    serveur.listen(port, '127.0.0.1');
  });
}

/**
 * @param {{
 *   port?: number, executable?: string, argsAvant?: string[], ouvrirNavigateur?: boolean, dossierPage?: string,
 *   trouverClaude?: () => Promise<import('./trouver-claude.js').LanceurClaude|null>,
 *   instance?: boolean, arretAuto?: boolean|{delai?: number, delaiOccupe?: number}, surArret?: () => void,
 *   modeleVocal?: ConstructorParameters<typeof ModeleVocal>[0],
 *   dialogueDossier?: ConstructorParameters<typeof DialogueDossier>[0], gitInit?: (dossier: string) => Promise<void>,
 * }} [options]
 * `executable` + `argsAvant` : Claude Code imposé (tests) ; sinon `trouverClaude` (défaut : recherche sur l'ordinateur).
 * `dossierPage` : dossier des fichiers de la page (défaut `page/`, surchargé par les tests).
 * `instance` : écrit `instance.json` (lancement par le raccourci), supprimé par `fermer()`.
 * `arretAuto` : s'arrête seul quand plus aucune page n'est connectée (fenêtre fermée), voir `arret-auto.js`.
 * `surArret` : appelé une fois le serveur fermé par « Quitter FORGE » ou par l'arrêt automatique.
 * `modeleVocal` : dossier, modèle (adresse, taille, somme) et fetch du modèle vocal (tests).
 * `dialogueDossier`, `gitInit` : sélecteur de dossier de Windows et `git init` remplaçables (tests).
 */
export async function demarrerServeur(options = {}) {
  const jeton = creerJeton();
  let port = 0;
  const dossierPage = resolve(options.dossierPage ?? DOSSIER_PAGE_DEFAUT);
  // Missions, XP et trophées : calculés ici, à la fin de chaque tour (le serveur est seul juge).
  const progression = new Progression();
  await progression.charger();
  // Modèle vocal : téléchargé sur demande seulement (Personnaliser > Voix), puis servi à la page.
  const modeleVocal = new ModeleVocal(options.modeleVocal);
  // « Ouvrir un dossier… » : le sélecteur de Windows, ouvert par le serveur (une seule fenêtre à la fois).
  const dialogue = new DialogueDossier(options.dialogueDossier);
  /** @type {Set<string>|null} univers livrés (trophée « Explorateur ») */
  let universConnus = null;
  /** Message pour tous les onglets connectés (progression). @param {any} message */
  const diffuserTous = (message) => {
    const brut = JSON.stringify(message);
    for (const c of wss.clients) if (c.readyState === 1) { try { c.send(brut); } catch { /* parti */ } }
  };
  const conversations = new Conversations({
    progression,
    diffuserTous,
    executable: options.executable,
    argsAvant: options.argsAvant,
    trouverClaude: options.trouverClaude ?? (() => trouverClaude()),
    url: () => `http://127.0.0.1:${port}`,
    jeton,
  });

  /** @param {http.IncomingMessage} req @param {http.ServerResponse} res */
  async function traiter(req, res) {
    if (!hoteAutorise(req.headers.host, port)) { json(res, 403, { erreur: 'Hôte non autorisé' }); return; }
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
    // Fichiers de la page : le navigateur les demande seul (feuilles, modules importés), sans le jeton
    // de l'URL ; le cookie posé par `GET /?jeton=` les autorise. Jamais pour /api ni /interne.
    const fichier = (req.method === 'GET' || req.method === 'HEAD')
      && !url.pathname.startsWith('/api/') && !url.pathname.startsWith('/interne/');
    const parJeton = jetonValide(jetonRecu(req, url), jeton);
    if (!parJeton && !(fichier && (fichierPublic(url.pathname) || jetonValide(cookieJeton(req), jeton)))) {
      json(res, 401, { erreur: 'Jeton absent ou invalide' });
      return;
    }
    const route = `${req.method} ${url.pathname}`;
    try {
      // Claude Code est-il installé ? (la page affiche sinon comment l'installer)
      if (route === 'GET /api/claude') {
        const lanceur = await conversations.trouverLanceur();
        json(res, 200, lanceur ? { trouve: true } : { trouve: false, message: MESSAGE_CLAUDE_ABSENT, aide: URL_INSTALLATION });
        return;
      }
      if (route === 'GET /api/projets') {
        const projets = await lireProjets();
        json(res, 200, { projets, details: await detailsProjets(), emplacement: emplacementParDefaut(projets) });
        return;
      }
      if (route === 'POST /api/projets/ouvert') {
        const { chemin } = await lireCorps(req);
        if (typeof chemin !== 'string') { json(res, 400, { erreur: 'Chemin manquant' }); return; }
        json(res, 200, { ok: await marquerProjetOuvert(chemin) });
        return;
      }
      if (route === 'DELETE /api/projets') { // retire de la liste seulement : aucun fichier n'est touché
        const chemin = url.searchParams.get('chemin') ?? '';
        try { json(res, 200, { projets: await retirerProjet(chemin), details: await detailsProjets() }); } catch (err) {
          json(res, /** @type {any} */ (err).statut ?? 400, { erreur: /** @type {Error} */ (err).message });
        }
        return;
      }
      // Sélecteur de dossier de Windows. `but` : 'projet' (ajouté à la liste) ou 'emplacement' (chemin seulement).
      if (route === 'POST /api/dialogue/dossier') {
        const { but } = await lireCorps(req);
        if (but !== 'projet' && but !== 'emplacement' && but !== 'musique') { json(res, 400, { erreur: 'But inconnu' }); return; }
        let chemin;
        try {
          chemin = await dialogue.choisir({
            depart: but === 'musique' ? ((await lireDossierMusique()) || join(homedir(), 'Music')) : (await lireDernierDossier()) ?? undefined,
            titre: but === 'projet' ? 'Choisir le dossier du projet — FORGE'
              : but === 'musique' ? 'Choisir le dossier de ma musique — FORGE' : 'Choisir l’emplacement du nouveau projet — FORGE',
          });
        } catch (err) {
          json(res, /** @type {any} */ (err).statut ?? 500, { erreur: /** @type {Error} */ (err).message });
          return;
        }
        if (chemin === null) { json(res, 200, { chemin: null }); return; }
        if (but === 'musique') {
          try {
            const dossier = await choisirDossierMusique(chemin);
            json(res, 200, { chemin: dossier, dossier, fichiers: await listerMusique(dossier) });
          } catch { json(res, 400, { erreur: 'Dossier introuvable ou illisible' }); }
          return;
        }
        await noterDernierDossier(but === 'projet' ? dirname(chemin) : chemin);
        if (but === 'emplacement') { json(res, 200, { chemin }); return; }
        try { json(res, 200, { chemin: resolve(chemin), projets: await ajouterProjet(chemin) }); } catch (err) {
          json(res, 400, { erreur: /** @type {Error} */ (err).message });
        }
        return;
      }
      if (route === 'POST /api/projets/nouveau') {
        const corps = await lireCorps(req);
        try {
          const cree = await creerProjet(corps ?? {}, { gitInit: options.gitInit });
          const projets = await ajouterProjet(cree.chemin);
          await noterDernierDossier(dirname(cree.chemin));
          json(res, 200, { ...cree, projets });
        } catch (err) {
          const statut = /** @type {any} */ (err).statut;
          json(res, statut ?? 500, { erreur: statut ? /** @type {Error} */ (err).message : 'Impossible de créer le dossier du projet' });
        }
        return;
      }
      if (route === 'POST /api/projets') {
        const { chemin } = await lireCorps(req);
        if (typeof chemin !== 'string' || !chemin.trim()) { json(res, 400, { erreur: 'Chemin manquant' }); return; }
        try { json(res, 200, { projets: await ajouterProjet(chemin) }); } catch (err) {
          json(res, 400, { erreur: /** @type {Error} */ (err).message });
        }
        return;
      }
      if (route === 'GET /api/sessions') {
        const projet = url.searchParams.get('projet');
        if (!projet) { json(res, 400, { erreur: 'Projet manquant' }); return; }
        json(res, 200, { sessions: await listerSessions(projet) });
        return;
      }
      // Hologramme : noms et tailles des fichiers d'un projet DE LA LISTE (jamais leur contenu, rien hors du dossier).
      if (route === 'GET /api/projet/arbre') {
        const demande = url.searchParams.get('projet') ?? '';
        const projet = (await lireProjets()).find((x) => x.toLowerCase() === demande.toLowerCase());
        if (!projet) { json(res, 400, { erreur: 'Projet inconnu' }); return; }
        try { json(res, 200, { projet, ...(await lireArbre(projet)) }); } catch { // message fixe
          json(res, 404, { erreur: 'Dossier du projet introuvable' });
        }
        return;
      }
      if (route === 'GET /api/musique') {
        const dossier = await lireDossierMusique();
        try { json(res, 200, { dossier, fichiers: await listerMusique(dossier) }); } catch {
          json(res, 200, { dossier, fichiers: [], erreur: 'Dossier introuvable' });
        }
        return;
      }
      if (route === 'POST /api/musique/dossier') {
        const { chemin } = await lireCorps(req);
        if (typeof chemin !== 'string') { json(res, 400, { erreur: 'Chemin manquant' }); return; }
        try {
          const dossier = await choisirDossierMusique(chemin);
          json(res, 200, { dossier, fichiers: await listerMusique(dossier) });
        } catch { // message fixe : jamais de chemin interne dans la réponse
          json(res, 400, { erreur: 'Dossier introuvable ou illisible' });
        }
        return;
      }
      if (route === 'GET /api/musique/fichier' || route === 'HEAD /api/musique/fichier') {
        // Jeton en `?jeton=` : un élément <audio> n'envoie pas d'en-tête Authorization.
        const chemin = await cheminDe(url.searchParams.get('id') ?? '');
        if (!chemin) { json(res, 404, { erreur: 'Introuvable' }); return; }
        await envoyerAudio(req, res, chemin);
        return;
      }
      // Autorisations : réglages et règles « Toujours pour ce projet ». Une règle ne se CRÉE que par la réponse à
      // une carte (WebSocket, choix `projet`) : ici, on lit et on retire seulement.
      if (route === 'GET /api/regles' || route === 'DELETE /api/regles') {
        const demande = url.searchParams.get('projet') ?? '';
        const projet = (await lireProjets()).find((x) => x.toLowerCase() === demande.toLowerCase());
        if (!projet) { json(res, 400, { erreur: 'Projet inconnu' }); return; }
        if (req.method === 'DELETE') {
          const outil = url.searchParams.get('outil');
          const motif = url.searchParams.get('motif');
          if (url.searchParams.get('tout') === '1') await toutRetirer(projet);
          else if (outil && motif !== null) await retirerRegle(projet, outil, motif);
          else { json(res, 400, { erreur: 'Règle manquante' }); return; }
        }
        json(res, 200, { projet, regles: await listerRegles(projet), reglages: await lireReglages() });
        return;
      }
      if (route === 'POST /api/autorisations/reglages') {
        const corps = await lireCorps(req);
        json(res, 200, { reglages: await changerReglages(corps) });
        return;
      }
      // Voix locale : état du modèle, téléchargement (seule requête sortante, sur clic), pause, retrait.
      if (route === 'GET /api/voix/modele') { json(res, 200, await modeleVocal.etat()); return; }
      if (route === 'POST /api/voix/modele') {
        const { action } = await lireCorps(req);
        if (action === 'telecharger') await modeleVocal.demarrer();
        else if (action === 'pause') await modeleVocal.annuler();
        else { json(res, 400, { erreur: 'Action inconnue' }); return; }
        json(res, 200, await modeleVocal.etat());
        return;
      }
      if (route === 'DELETE /api/voix/modele') { await modeleVocal.supprimer(); json(res, 200, await modeleVocal.etat()); return; }
      // Le fichier du modèle, pour le worker vocal (cookie du jeton, comme les fichiers de la page). Nom exact
      // seulement : aucun chemin n'est tiré de la requête.
      if (fichier && url.pathname.startsWith('/modeles/')) {
        const chemin = url.pathname === modeleVocal.adresse ? await modeleVocal.aServir() : null;
        if (!chemin) { json(res, 404, { erreur: 'Introuvable' }); return; }
        const { flux, taille } = await ouvrirModele(chemin);
        res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': String(taille), 'Cache-Control': 'no-store' });
        if (req.method === 'HEAD') { flux.destroy(); res.end(); return; }
        pipeline(flux, res, () => {});
        return;
      }
      if (route === 'GET /api/progression') { json(res, 200, progression.profil()); return; }
      if (route === 'POST /api/progression/evenement') {
        // Actions de la page (liste blanche) : trophées cosmétiques seulement, jamais d'XP.
        const corps = await lireCorps(req);
        universConnus ??= new Set((await lireManifestes(resolve(dossierPage, 'univers'))).filter((u) => 'manifeste' in u).map((u) => u.dossier));
        const r = progression.evenementPage({ type: corps?.type, valeur: corps?.valeur }, universConnus);
        if (!r.ok) { json(res, 400, { erreur: r.erreur }); return; }
        if (r.trophees.length) diffuserTous({ type: 'progression', gain: 0, niveauMonte: false, trophees: r.trophees, profil: progression.profil() });
        json(res, 200, { ok: true, trophees: r.trophees });
        return;
      }
      if (route === 'GET /api/progression/export') {
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
          'Content-Disposition': 'attachment; filename="forge-progression.json"',
        });
        res.end(JSON.stringify(progression.exporter(), null, 2));
        return;
      }
      if (route === 'POST /api/progression/reinitialiser') {
        const corps = await lireCorps(req);
        if (corps?.confirmer !== true) { json(res, 400, { erreur: 'Confirmation manquante' }); return; }
        await progression.reinitialiser();
        diffuserTous({ type: 'progression', gain: 0, niveauMonte: false, trophees: [], reinitialise: true, profil: progression.profil() });
        json(res, 200, progression.profil());
        return;
      }
      if (route === 'POST /api/quitter') {
        json(res, 200, { ok: true });
        res.on('finish', () => { arreterTout('Quitter FORGE (palette de commandes)'); });
        return;
      }
      if (route === 'POST /interne/autoriser') {
        const { conversation, outil, entree, idOutil } = await lireCorps(req);
        const conv = typeof conversation === 'string' ? conversations.trouver(conversation) : undefined;
        if (!conv) { json(res, 404, { erreur: 'Conversation introuvable' }); return; }
        if (typeof outil !== 'string') { json(res, 400, { erreur: 'Outil manquant' }); return; }
        // Le processus MCP peut disparaître pendant l'attente (Claude arrêté, tué…) : la demande est alors annulée.
        const abandon = new AbortController();
        res.on('close', () => { if (!res.writableFinished) abandon.abort(); });
        const decision = await conv.autorisations.demander(
          { outil, entree, idOutil: typeof idOutil === 'string' ? idOutil : undefined }, abandon.signal);
        if (!abandon.signal.aborted) json(res, 200, decision);
        return;
      }
      if (route === 'GET /univers/manifestes.js' || route === 'HEAD /univers/manifestes.js') {
        const corps = await scriptManifestes(resolve(dossierPage, 'univers'));
        res.writeHead(200, { 'Content-Type': TYPES['.js'], 'Cache-Control': 'no-store' });
        res.end(req.method === 'HEAD' ? undefined : corps);
        return;
      }
      if (fichier) {
        const accueil = url.pathname === '/' || url.pathname === '/index.html';
        const cookie = accueil && jetonValide(url.searchParams.get('jeton') ?? undefined, jeton)
          ? { 'Set-Cookie': `${NOM_COOKIE}=${jeton}; HttpOnly; SameSite=Strict; Path=/` } : {};
        await servirFichier(req, res, dossierPage, url.pathname, req.method === 'HEAD', cookie);
        return;
      }
      json(res, 404, { erreur: 'Introuvable' });
    } catch (err) {
      const statut = /** @type {any} */ (err).statut ?? 500;
      if (!res.headersSent) json(res, statut, { erreur: /** @type {Error} */ (err).message });
    }
  }

  const serveur = http.createServer((req, res) => { traiter(req, res).catch(() => { if (!res.headersSent) json(res, 500, { erreur: 'Erreur interne' }); }); });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 80 * 1024 * 1024 });
  /** @type {ArretAuto|null} */
  let arretAuto = null;

  serveur.on('upgrade', (req, socket, tete) => {
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
    const ok = url.pathname === '/ws' && hoteAutorise(req.headers.host, port)
      && origineAutorisee(req.headers.origin, port)
      && (jetonValide(url.searchParams.get('jeton') ?? undefined, jeton) || jetonValide(cookieJeton(req), jeton));
    if (!ok) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, tete, (ws) => {
      arretAuto?.connexion();
      ws.on('message', (donnees) => { conversations.recevoir(ws, String(donnees)); });
      ws.on('close', () => { conversations.retirerClient(ws); arretAuto?.deconnexion(); });
      ws.on('error', () => {});
    });
  });

  const depart = options.port ?? PORT_DEFAUT;
  for (let i = 0; ; i++) {
    try {
      port = await ecouter(serveur, depart === 0 ? 0 : depart + i);
      break;
    } catch (err) {
      if (/** @type {any} */ (err).code !== 'EADDRINUSE' || depart === 0 || i >= PORTS_ESSAYES - 1) throw err;
    }
  }

  if (options.arretAuto) {
    const reglages = typeof options.arretAuto === 'object' ? options.arretAuto : {};
    arretAuto = new ArretAuto({
      ...reglages, occupe: () => conversations.occupee(),
      arreter: () => arreterTout('plus aucune fenêtre FORGE ouverte'),
    });
  }

  const url = `http://127.0.0.1:${port}/?jeton=${jeton}`;
  if (options.instance) await ecrireInstance({ port, jeton, pid: process.pid });
  if (options.ouvrirNavigateur) ouvrirFenetre(url, { journal: console.log }).catch((err) => console.error('Ouverture de la fenêtre :', err));

  /** @type {Promise<void>|null} */
  let fermeture = null;
  function fermer() {
    arretAuto?.annuler();
    fermeture ??= (async () => {
      await modeleVocal.annuler();
      dialogue.fermer();
      await conversations.fermerTout();
      await progression.attendre();
      for (const c of wss.clients) c.terminate();
      wss.close();
      serveur.closeAllConnections();
      await new Promise((ok) => serveur.close(() => ok(undefined)));
      if (options.instance) await supprimerInstance(process.pid);
    })();
    return fermeture;
  }

  /** « Quitter FORGE » ou fenêtre fermée : tout s'arrête, puis `surArret`. @param {string} raison */
  function arreterTout(raison) {
    if (fermeture) return;
    console.log(`Arrêt : ${raison}`);
    fermer().then(() => options.surArret?.(), (err) => { console.error('Arrêt :', err); options.surArret?.(); });
  }

  return { port, jeton, url, fermer, conversations, arretAuto, progression };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  // Lancée sans console (FORGE.vbs) : tout ce qui s'affiche va aussi dans %APPDATA%\mon-editeur\forge.log.
  installerJournal();
  process.on('uncaughtException', (err) => { console.error('Erreur fatale :', err); process.exit(1); });
  process.on('unhandledRejection', (err) => { console.error('Erreur fatale :', err); process.exit(1); });
  // Raccourci relancé alors que FORGE tourne déjà : une nouvelle fenêtre sur cette instance, sans en démarrer une seconde.
  const existante = await instanceEnCours();
  if (existante) {
    console.log('FORGE est déjà ouvert : nouvelle fenêtre sur l’instance en cours.');
    await ouvrirFenetre(existante, { journal: console.log });
    process.exit(0);
  }
  await nettoyerMcp(); // seule instance : les configs MCP restantes viennent d'un arrêt brutal
  await purgerPieces();
  const s = await demarrerServeur({
    ouvrirNavigateur: true, instance: true, arretAuto: true, surArret: () => { console.log('FORGE arrêté.'); process.exit(0); },
  });
  console.log(`FORGE démarré (processus ${process.pid}) : http://127.0.0.1:${s.port}/`);
  // Adresse avec le jeton : dans la console seulement (FORGE (console)), jamais dans le journal.
  if (process.stdout.isTTY) process.stdout.write(`Adresse complète (si la fenêtre ne s'ouvre pas) : ${s.url}\nCtrl+C pour arrêter.\n`);
  let arret = false;
  const quitter = async () => {
    if (arret) return;
    arret = true;
    await s.fermer();
    process.exit(0);
  };
  process.on('SIGINT', quitter);
  process.on('SIGTERM', quitter);
  process.on('SIGHUP', quitter); // fenêtre de la console fermée
}
