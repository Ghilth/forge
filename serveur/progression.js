// @ts-check
// Progression du joueur (XP, Mark, série, trophées) : `%APPDATA%\mon-editeur\progression.json`.
// L'état vit en mémoire (une seule instance de FORGE à la fois) : chaque mission est appliquée tout de suite, puis
// l'état est écrit de façon atomique (fichier temporaire + renommage), les écritures étant enchaînées une à une —
// deux missions qui se terminent ensemble ne s'écrasent jamais. Règles : progression-regles.js.

import { readFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { dossierDonnees, ecrireJson } from './config.js';
import { appliquerMission, appliquerEvenementPage, etatInitial, normaliser, profil } from './progression-regles.js';

export const FICHIER_PROGRESSION = 'progression.json';

const DELAIS_RELECTURE = [100, 300, 800];

export class Progression {
  /**
   * `lire` et `delais` : remplaçables par les tests (fichier verrouillé par un antivirus, une synchronisation…).
   * @param {{lire?: (chemin: string) => Promise<string>, delais?: number[]}} [o]
   */
  constructor(o = {}) {
    this.etat = etatInitial();
    /** @type {Promise<void>} */
    this.ecriture = Promise.resolve();
    this.aEcrire = false;
    /** Fichier présent mais illisible (verrouillé) : on garde l'état en mémoire sans jamais l'écraser. */
    this.ecritureBloquee = false;
    this.lire = o.lire ?? ((/** @type {string} */ c) => readFile(c, 'utf8'));
    this.delais = o.delais ?? DELAIS_RELECTURE;
  }

  get chemin() { return join(dossierDonnees(), FICHIER_PROGRESSION); }

  /**
   * Lit le fichier. Absent (ENOENT) : départ à zéro. Présent mais verrouillé (EBUSY, EACCES… : antivirus,
   * synchronisation) : quelques nouvelles tentatives, puis l'état reste en mémoire et le fichier n'est JAMAIS écrasé
   * pendant cette session. Contenu illisible ou d'une autre forme (tableau, nombre…) : mis de côté
   * (`progression.json.illisible-<date>`) avant de repartir de zéro.
   */
  async charger() {
    this.ecritureBloquee = false;
    /** @type {string|undefined} */
    let brut;
    for (let essai = 0; ; essai++) {
      try { brut = await this.lire(this.chemin); break; } catch (err) {
        if (/** @type {any} */ (err)?.code === 'ENOENT') { this.etat = etatInitial(); return; }
        if (essai >= this.delais.length) {
          this.ecritureBloquee = true;
          this.etat = etatInitial();
          console.error(`Progression : ${FICHIER_PROGRESSION} illisible (${/** @type {any} */ (err)?.code ?? err}) ; rien ne sera écrit pendant cette session pour ne pas l'écraser.`);
          return;
        }
        await new Promise((ok) => setTimeout(ok, this.delais[essai]));
      }
    }
    let objet;
    try { objet = JSON.parse(String(brut).replace(/^﻿/, '')); } catch { objet = undefined; }
    if (!objet || typeof objet !== 'object' || Array.isArray(objet)) {
      await rename(this.chemin, `${this.chemin}.illisible-${Date.now()}`).catch(() => {});
      this.etat = etatInitial();
      return;
    }
    this.etat = normaliser(objet);
  }

  /** Programme une écriture (enchaînée après celles en cours ; plusieurs demandes rapprochées n'en font qu'une). */
  #sauver() {
    if (this.ecritureBloquee || this.aEcrire) return this.ecriture;
    this.aEcrire = true;
    this.ecriture = this.ecriture.then(async () => {
      this.aEcrire = false; // une modification arrivée pendant l'écriture en programmera une autre
      await ecrireJson(FICHIER_PROGRESSION, this.etat);
    }).catch((err) => { console.error('Progression : écriture impossible :', err?.message ?? err); });
    return this.ecriture;
  }

  /** Attend que tout soit écrit. */
  async attendre() {
    let avant;
    do { avant = this.ecriture; await avant; } while (avant !== this.ecriture);
  }

  /**
   * Mission terminée (jamais une mission relue d'une transcription). Rend le changement : XP gagnée, niveau,
   * trophées obtenus. @param {import('./missions.js').Rapport} rapport @param {Date} [maintenant]
   */
  enregistrerMission(rapport, maintenant = new Date()) {
    if (rapport.passe) throw new Error('Mission passée : aucune XP');
    const r = appliquerMission(this.etat, rapport, maintenant);
    this.#sauver();
    return r;
  }

  /**
   * Action de la page (liste blanche : univers, musique, vue-detaillee, mini-hud, zen-minute). Jamais d'XP.
   * @param {{type: any, valeur?: any}} ev @param {Set<string>} universConnus @param {Date} [maintenant]
   */
  evenementPage(ev, universConnus, maintenant = new Date()) {
    const r = appliquerEvenementPage(this.etat, ev, { universConnus, maintenant });
    if (r.ok) this.#sauver();
    return r;
  }

  /** @param {Date} [maintenant] */
  profil(maintenant = new Date()) { return profil(this.etat, maintenant); }

  /** Copie complète (export). */
  exporter() { return JSON.parse(JSON.stringify(this.etat)); }

  /** Tout remettre à zéro. */
  reinitialiser() {
    this.etat = etatInitial();
    return this.#sauver();
  }
}
