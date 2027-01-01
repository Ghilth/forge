// @ts-check
// Univers (paquets de page/univers/<id>/, voir docs/univers.md) : FORGE lit leurs manifestes et les donne à la page
// en un petit script (/univers/manifestes.js), chargé de façon synchrone avant le thème — pas de flash à l'ouverture.
// La page valide chaque manifeste (page/univers/index.js) ; ici on ne fait que lire les dossiers.

import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const ID_DOSSIER = /^[a-z][a-z0-9-]{1,31}$/;
const TAILLE_MAX = 64 * 1024;

/**
 * Manifestes des univers trouvés dans `dossierUnivers` : `{dossier, manifeste}` ou `{dossier, erreur}`.
 * @param {string} dossierUnivers
 * @returns {Promise<({dossier: string, manifeste: any}|{dossier: string, erreur: string})[]>}
 */
export async function lireManifestes(dossierUnivers) {
  let noms;
  try {
    noms = (await readdir(dossierUnivers, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch { return []; }
  const entrees = await Promise.all(noms.filter((n) => ID_DOSSIER.test(n)).sort().map(async (dossier) => {
    try {
      const brut = await readFile(join(dossierUnivers, dossier, 'univers.json'), 'utf8');
      if (brut.length > TAILLE_MAX) return { dossier, erreur: 'univers.json trop volumineux' };
      return { dossier, manifeste: JSON.parse(brut.replace(/^﻿/, '')) };
    } catch (err) {
      return { dossier, erreur: /** @type {any} */ (err).code === 'ENOENT' ? 'univers.json absent' : 'univers.json illisible' };
    }
  }));
  return entrees;
}

/**
 * Script classique posé dans <head> : `globalThis.FORGE_MANIFESTES = [...]`.
 * JSON.stringify suffit (fichier JavaScript, pas un <script> en ligne) ; « < » est échappé par précaution.
 * @param {string} dossierUnivers
 */
export async function scriptManifestes(dossierUnivers) {
  const json = JSON.stringify(await lireManifestes(dossierUnivers)).replace(/</g, '\\u003c');
  return `// Manifestes des univers (lus par FORGE dans page/univers/*/univers.json).\nglobalThis.FORGE_MANIFESTES = ${json};\n`;
}
