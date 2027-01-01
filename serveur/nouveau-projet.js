// @ts-check
// « Nouveau projet… » : crée le dossier d'un projet (nom sûr pour Windows, dans un emplacement existant), avec un
// README et un dépôt git si on le demande. `git init` est lancé sans shell, avec l'environnement épuré de FORGE.

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { envGit } from './arbre-projet.js';

export { erreurNomProjet, NOM_MAX } from '../page/projets-logique.js';
import { erreurNomProjet } from '../page/projets-logique.js';

/** Emplacement proposé : le dossier parent du dernier projet, sinon Documents (qui existe sur tout Windows). @param {string[]} projets */
export function emplacementParDefaut(projets) {
  const dernier = projets[projets.length - 1];
  return dernier ? path.dirname(dernier) : path.join(os.homedir(), 'Documents');
}

/** @param {string} dossier @returns {Promise<void>} */
function gitInit(dossier) {
  return new Promise((ok, ko) => {
    execFile('git', ['-c', 'core.fsmonitor=false', '--no-pager', 'init', '-q'], {
      cwd: dossier, windowsHide: true, timeout: 15000, encoding: 'utf8', shell: false, env: envGit(),
    }, (err) => { if (err) ko(err); else ok(); });
  });
}

/**
 * Crée le dossier du projet. Erreurs : `statut` 400 (nom, emplacement), 409 (dossier déjà là et non vide).
 * @param {{nom: unknown, emplacement: unknown, git?: unknown, readme?: unknown}} demande
 * @param {{gitInit?: (dossier: string) => Promise<void>}} [o] `gitInit` remplaçable (tests)
 * @returns {Promise<{chemin: string, git: boolean, readme: boolean, avertissement?: string}>}
 */
export async function creerProjet(demande, o = {}) {
  const erreur = (/** @type {string} */ m, statut = 400) => Object.assign(new Error(m), { statut });
  const msg = erreurNomProjet(demande.nom);
  if (msg) throw erreur(msg);
  const nom = /** @type {string} */ (demande.nom);
  const emplacement = demande.emplacement;
  if (typeof emplacement !== 'string' || !path.isAbsolute(emplacement)) throw erreur('Choisissez un emplacement (chemin complet)');
  if (emplacement.split(/[\\/]/).includes('..')) throw erreur('Emplacement invalide');
  const parent = path.resolve(emplacement);
  let st;
  try { st = await fs.stat(parent); } catch { throw erreur('Emplacement introuvable'); }
  if (!st.isDirectory()) throw erreur('Emplacement introuvable');
  const chemin = path.join(parent, nom);
  // Confinement : le projet est un enfant direct de l'emplacement, rien d'autre.
  if (path.dirname(chemin) !== parent || path.basename(chemin) !== nom) throw erreur('Nom invalide');
  try {
    const existant = await fs.stat(chemin);
    if (!existant.isDirectory()) throw erreur('Un fichier porte déjà ce nom à cet emplacement', 409);
    if ((await fs.readdir(chemin)).length) throw erreur('Ce dossier existe déjà et n’est pas vide : utilisez « Ouvrir un dossier… »', 409);
  } catch (err) {
    if (/** @type {any} */ (err).statut) throw err;
    await fs.mkdir(chemin);
  }
  const readme = demande.readme === true;
  if (readme) await fs.writeFile(path.join(chemin, 'README.md'), `# ${nom}\n`, { encoding: 'utf8', flag: 'wx' });
  let git = false;
  /** @type {string|undefined} */
  let avertissement;
  if (demande.git === true) {
    try { await (o.gitInit ?? gitInit)(chemin); git = true; } catch { avertissement = 'Dossier créé, mais git n’a pas pu l’initialiser (git est-il installé ?)'; }
  }
  return { chemin, git, readme, ...(avertissement ? { avertissement } : {}) };
}
