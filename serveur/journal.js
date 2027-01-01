// @ts-check
// Journal de FORGE : lancée sans console (FORGE.vbs), ses messages vont dans `%APPDATA%\mon-editeur\forge.log`.
// Au-delà de ~1 Mo, le fichier repart de zéro (l'ancien est gardé dans forge.log.1).

import fs from 'node:fs';
import path from 'node:path';
import { format } from 'node:util';
import { dossierDonnees } from './config.js';

export const TAILLE_MAX_JOURNAL = 1024 * 1024;

export function cheminJournal() {
  return path.join(dossierDonnees(), 'forge.log');
}

/** Renomme le journal en `.1` s'il dépasse la taille maximale. @param {string} chemin @param {number} [max] */
export function tournerJournal(chemin, max = TAILLE_MAX_JOURNAL) {
  try {
    if (fs.statSync(chemin).size >= max) fs.renameSync(chemin, `${chemin}.1`);
  } catch { /* absent : rien à faire */ }
}

/**
 * Recopie console.log / console.error dans le journal (horodaté), en plus de la console si elle existe.
 * @param {{chemin?: string, max?: number}} [o]
 */
export function installerJournal(o = {}) {
  const chemin = o.chemin ?? cheminJournal();
  const max = o.max ?? TAILLE_MAX_JOURNAL;
  fs.mkdirSync(path.dirname(chemin), { recursive: true });
  tournerJournal(chemin, max);
  let ecrits = 0;
  /** @param {string} niveau @param {any[]} args */
  const ecrire = (niveau, args) => {
    const ligne = `${new Date().toISOString()} ${niveau} ${format(...args)}\n`;
    try {
      ecrits += Buffer.byteLength(ligne);
      if (ecrits > max / 8) { ecrits = 0; tournerJournal(chemin, max); }
      fs.appendFileSync(chemin, ligne, 'utf8');
    } catch { /* disque plein, fichier verrouillé : tant pis pour le journal */ }
  };
  const log = console.log.bind(console);
  const erreur = console.error.bind(console);
  const avecConsole = Boolean(process.stdout.isTTY);
  console.log = (...args) => { ecrire('INFO', args); if (avecConsole) log(...args); };
  console.error = (...args) => { ecrire('ERREUR', args); if (avecConsole) erreur(...args); };
  return chemin;
}
