// @ts-check
// Pièces jointes → blocs de contenu pour Claude Code. Images en base64 (mode 'base64') ou
// enregistrées (mode 'chemin', solution de repli) ; autres fichiers toujours enregistrés dans `pieces\`.
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { dossierDonnees } from './config.js';

/** @typedef {{nom: string, type?: string, donnees?: string}} PieceJointe */

export const TAILLE_MAX = 5 * 1024 * 1024;
export const PIECES_MAX = 10;
const TYPES_IMAGE = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/** @param {unknown} nom */
function nettoyerNom(nom) {
  // eslint-disable-next-line no-control-regex
  let n = String(nom ?? '').replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, '').trim().replace(/^\.+/, '');
  if (n.length > 100) {
    const ext = path.extname(n);
    n = ext.length > 0 && ext.length < 20 ? n.slice(0, 100 - ext.length).replace(/[. ]+$/, '') + ext : n.slice(0, 100).replace(/[. ]+$/, '');
  }
  n = n.replace(/[. ]+$/, '');
  return n || 'fichier';
}

/** @param {PieceJointe} p @returns {Buffer} */
function decoder(p) {
  const nom = nettoyerNom(p.nom);
  if (typeof p.donnees !== 'string' || !p.donnees) throw new Error(`Pièce jointe « ${nom} » illisible`);
  if (p.donnees.length % 4 !== 0 || !BASE64.test(p.donnees)) throw new Error(`Pièce jointe « ${nom} » invalide (encodage illisible)`);
  const tampon = Buffer.from(p.donnees, 'base64');
  if (tampon.length > TAILLE_MAX) throw new Error(`« ${nom} » dépasse 5 Mo`);
  return tampon;
}

/** @param {string} nom @param {Buffer} tampon @returns {Promise<string>} */
async function enregistrer(nom, tampon) {
  const dossier = path.join(dossierDonnees(), 'pieces');
  await fs.mkdir(dossier, { recursive: true });
  const chemin = path.join(dossier, `${randomUUID()}-${nettoyerNom(nom)}`);
  await fs.writeFile(chemin, tampon);
  return chemin;
}

/**
 * @param {string} texte
 * @param {PieceJointe[]} pieces
 * @param {'base64'|'chemin'} mode
 * @returns {Promise<any[]>}
 */
export async function construireContenu(texte, pieces, mode) {
  if (!Array.isArray(pieces) || pieces.length === 0) return [{ type: 'text', text: texte }];
  if (pieces.length > PIECES_MAX) throw new Error(`Trop de pièces jointes : 10 pièces au plus par message`);
  // Tout est validé avant d'écrire quoi que ce soit.
  const prets = pieces.map((p) => {
    if (!p || typeof p !== 'object' || typeof p.nom !== 'string') throw new Error('Pièce jointe mal formée');
    const tampon = decoder(p);
    const image = typeof p.type === 'string' && TYPES_IMAGE.has(p.type);
    return { p, tampon, image };
  });
  /** @type {any[]} */
  const images = [];
  /** @type {string[]} */
  const chemins = [];
  for (const { p, tampon, image } of prets) {
    if (image && mode === 'base64') {
      images.push({ type: 'image', source: { type: 'base64', media_type: p.type, data: p.donnees } });
    } else {
      chemins.push(await enregistrer(p.nom, tampon));
    }
  }
  let corps = texte.trim() === '' ? '(voir les pièces jointes)' : texte;
  if (chemins.length) corps += `\n\nFichiers joints :\n${chemins.join('\n')}`;
  return [{ type: 'text', text: corps }, ...images];
}
