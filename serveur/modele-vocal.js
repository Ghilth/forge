// @ts-check
// Modèle vocal français (Vosk) : téléchargé UNE fois, sur un clic dans Personnaliser > Voix, depuis sa source
// officielle, dans %APPDATA%\mon-editeur\modeles\. C'est la seule requête sortante de la voix : ensuite, l'écoute
// (mot d'éveil, commandes, dictée locale) se fait entièrement dans la page, avec ce fichier servi par FORGE.
// Reprise après coupure (en-tête Range), taille bornée, somme SHA-256 fixée ici et vérifiée avant usage.

import { stat, mkdir, rename, rm, open } from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { dossierDonnees } from './config.js';

/**
 * vosk-model-small-fr-0.22 (Alpha Cephei, Apache 2.0). Somme relevée le 30/12/2026 sur le fichier de la source
 * officielle (alphacephei.com ne publie pas de somme) : un fichier différent est refusé et supprimé.
 */
export const MODELE_VOCAL = Object.freeze({
  id: 'vosk-model-small-fr-0.22',
  nom: 'Français (Vosk, petit modèle 0.22)',
  url: 'https://alphacephei.com/vosk/models/vosk-model-small-fr-0.22.zip',
  taille: 42233323,
  sha256: 'cabf6180e177eb9b3a9a9d43a437bd5e549f3a7d09525e5d69a3fed787be12ad',
  licence: 'Apache 2.0',
});

/** @typedef {{id: string, nom: string, url: string, taille: number, sha256: string, licence: string}} Modele */

/** Dossier des modèles : `%APPDATA%\mon-editeur\modeles` (lu à chaque appel, comme `dossierDonnees`). */
export function dossierModeles() { return path.join(dossierDonnees(), 'modeles'); }

/** @param {string} fichier @returns {Promise<number>} taille, 0 si absent */
async function tailleDe(fichier) {
  try { return (await stat(fichier)).size; } catch { return 0; }
}

/** @param {string} fichier @returns {Promise<string>} SHA-256 hexadécimal du fichier */
function empreinte(fichier) {
  return new Promise((ok, ko) => {
    const h = createHash('sha256');
    createReadStream(fichier).on('data', (m) => h.update(m)).on('error', ko).on('end', () => ok(h.digest('hex')));
  });
}

/**
 * Message affiché pour une erreur de téléchargement : nos messages tels quels, les erreurs du système (disque, réseau)
 * remplacées par une phrase fixe (aucun chemin de %APPDATA% ne part vers la page). @param {any} err
 */
export function messageErreur(err) {
  const code = String(err?.code ?? '');
  if (code === 'ENOSPC') return 'Disque plein : libérez de la place puis reprenez';
  if (code === 'EACCES' || code === 'EPERM' || code === 'EBUSY') return 'Écriture refusée dans le dossier des modèles';
  if (code.startsWith('E') && code.length > 2) return 'Erreur du disque pendant le téléchargement';
  if (err?.name === 'TypeError' || err?.cause) return 'Connexion impossible : vérifiez Internet puis reprenez';
  const m = String(err?.message ?? '');
  return /[\\/]/.test(m) ? 'Erreur pendant le téléchargement' : m || 'Erreur pendant le téléchargement';
}

export class ModeleVocal {
  /**
   * @param {{dossier?: string, modele?: Modele, recuperer?: typeof fetch, sourceLocalePermise?: boolean}} [o]
   * `dossier`, `modele`, `recuperer` : remplacés par les tests (serveur local, autre somme) ; `sourceLocalePermise` :
   * accepter une source http://127.0.0.1 (tests seulement).
   */
  constructor(o = {}) {
    this.dossierFixe = o.dossier ?? null;
    this.modele = o.modele ?? MODELE_VOCAL;
    this.recuperer = o.recuperer ?? globalThis.fetch;
    this.sourceLocalePermise = o.sourceLocalePermise === true;
    this.enCours = false;
    this.recu = 0;
    /** @type {string|null} */ this.erreur = null;
    /** @type {AbortController|null} */ this.abandon = null;
    /** @type {Promise<void>|null} */ this.tache = null;
    /** le fichier installé a été revérifié depuis le démarrage du serveur */ this.verifie = false;
  }

  get dossier() { return this.dossierFixe ?? dossierModeles(); }
  /** Fichier installé : nom fixe, jamais tiré d'une requête. */
  get fichier() { return path.join(this.dossier, `${this.modele.id}.zip`); }
  get partiel() { return `${this.fichier}.partiel`; }
  /** Adresse où la page le lit (servie par FORGE, jamais Internet). */
  get adresse() { return `/modeles/${this.modele.id}.zip`; }

  /** État pour Personnaliser > Voix (aucun chemin du disque). */
  async etat() {
    const installe = (await tailleDe(this.fichier)) === this.modele.taille;
    const recu = installe ? this.modele.taille : this.enCours ? this.recu : await tailleDe(this.partiel);
    return {
      id: this.modele.id, nom: this.modele.nom, licence: this.modele.licence, source: new URL(this.modele.url).host,
      taille: this.modele.taille, recu, installe, enCours: this.enCours, erreur: this.erreur,
      adresse: installe ? this.adresse : null,
    };
  }

  /** Lance (ou reprend) le téléchargement en tâche de fond ; sans effet s'il tourne déjà ou si le modèle est là. */
  async demarrer() {
    if (this.enCours) return;
    if ((await tailleDe(this.fichier)) === this.modele.taille) return;
    this.enCours = true;
    this.erreur = null;
    this.abandon = new AbortController();
    this.tache = this.#telecharger(this.abandon.signal)
      .catch((err) => { this.erreur = this.abandon?.signal.aborted ? 'Téléchargement mis en pause' : messageErreur(err); })
      .finally(() => { this.enCours = false; this.abandon = null; });
  }

  /** Met en pause (la partie reçue est gardée : la reprise repart de là). */
  async annuler() {
    this.abandon?.abort();
    await this.tache?.catch(() => {});
  }

  /** Retire le modèle (et toute partie reçue). */
  async supprimer() {
    await this.annuler();
    await rm(this.fichier, { force: true });
    await rm(this.partiel, { force: true });
    this.erreur = null;
    this.recu = 0;
    this.verifie = false;
  }

  /** @param {AbortSignal} signal */
  async #telecharger(signal) {
    const m = this.modele;
    await mkdir(this.dossier, { recursive: true });
    let recu = await tailleDe(this.partiel);
    if (recu > m.taille) { await rm(this.partiel, { force: true }); recu = 0; }
    if (recu < m.taille) {
      const reponse = await this.recuperer(m.url, { headers: recu ? { Range: `bytes=${recu}-` } : {}, redirect: 'follow', signal });
      const adresse = reponse.url || m.url;
      if (!/^https:\/\//.test(adresse) && !(this.sourceLocalePermise && /^http:\/\/127\.0\.0\.1[:/]/.test(adresse))) {
        throw new Error('Redirection refusée (adresse non chiffrée)');
      }
      if (recu && reponse.status === 200) { // la source ignore la reprise : on repart de zéro
        recu = 0;
        await rm(this.partiel, { force: true });
      } else if (recu ? reponse.status !== 206 : reponse.status !== 200) {
        throw new Error(`La source a répondu ${reponse.status}`);
      } else if (recu && !new RegExp(`^bytes ${recu}-`).test(reponse.headers?.get?.('content-range') ?? '')) {
        throw new Error('Reprise refusée : la source ne repart pas du bon endroit');
      }
      if (!reponse.body) throw new Error('Réponse vide');
      this.recu = recu;
      const sortie = createWriteStream(this.partiel, { flags: recu ? 'a' : 'w' });
      const fini = new Promise((ok, ko) => { sortie.on('finish', ok); sortie.on('error', ko); });
      try {
        for await (const morceau of /** @type {any} */ (reponse.body)) {
          this.recu += morceau.length;
          if (this.recu > m.taille) throw new Error('Fichier plus gros que prévu : refusé');
          if (!sortie.write(morceau)) await new Promise((ok) => sortie.once('drain', ok));
        }
      } finally {
        sortie.end();
        await fini;
      }
      if (this.recu !== m.taille) throw new Error('Téléchargement incomplet : relancez pour reprendre');
    }
    // Somme du fichier ENTIER (reprises comprises) avant de l'installer.
    if ((await empreinte(this.partiel)) !== m.sha256) {
      await rm(this.partiel, { force: true });
      this.recu = 0;
      throw new Error('Somme de contrôle incorrecte : fichier supprimé');
    }
    await rename(this.partiel, this.fichier);
    this.verifie = true;
  }

  /**
   * Chemin du fichier à servir, ou null s'il n'est pas installé ou n'a plus la bonne somme (revérifiée une fois
   * par démarrage du serveur ; un fichier abîmé est supprimé).
   */
  async aServir() {
    if ((await tailleDe(this.fichier)) !== this.modele.taille) return null;
    if (!this.verifie) {
      if ((await empreinte(this.fichier)) !== this.modele.sha256) { await rm(this.fichier, { force: true }); return null; }
      this.verifie = true;
    }
    return this.fichier;
  }
}

/** Ouvre le fichier pour l'envoyer (taille connue). @param {string} fichier */
export async function ouvrirModele(fichier) {
  const f = await open(fichier, 'r');
  return { flux: f.createReadStream(), taille: (await f.stat()).size };
}
