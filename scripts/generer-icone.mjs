// @ts-check
// Icône de FORGE : rend page/icones/forge.svg (forge-petit.svg jusqu'à 32 px) en PNG (16 à 256 px) avec Edge sans fenêtre (--headless
// --screenshot, fond transparent), puis assemble assets/forge.ico (PNG dans l'ICO, aucune dépendance).
//
//   node scripts/generer-icone.mjs          rend les PNG puis assemble l'ICO
//   node scripts/generer-icone.mjs --ico    assemble seulement l'ICO à partir des PNG déjà rendus

import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const TAILLES = [16, 24, 32, 48, 64, 128, 256];

/** Largeur et hauteur lues dans l'en-tête IHDR d'un PNG. @param {Buffer} png */
export function dimensionsPng(png) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (png.length < 24 || !png.subarray(0, 8).equals(signature) || png.toString('ascii', 12, 16) !== 'IHDR') {
    throw new Error('Ce n’est pas un PNG');
  }
  return { largeur: png.readUInt32BE(16), hauteur: png.readUInt32BE(20) };
}

/**
 * Assemble un fichier ICO dont chaque image est un PNG (format accepté par Windows depuis Vista).
 * En-tête ICONDIR (6 octets), une entrée ICONDIRENTRY de 16 octets par image, puis les PNG à la suite.
 * @param {Buffer[]} pngs @returns {Buffer}
 */
export function emballerIco(pngs) {
  if (!pngs.length || pngs.length > 0xffff) throw new Error('Nombre d’images invalide');
  const entete = Buffer.alloc(6);
  entete.writeUInt16LE(0, 0); // réservé
  entete.writeUInt16LE(1, 2); // 1 = icône
  entete.writeUInt16LE(pngs.length, 4);
  const repertoire = Buffer.alloc(16 * pngs.length);
  let decalage = 6 + repertoire.length;
  pngs.forEach((png, i) => {
    const { largeur, hauteur } = dimensionsPng(png);
    if (largeur > 256 || hauteur > 256) throw new Error(`Image trop grande : ${largeur}×${hauteur}`);
    const o = i * 16;
    repertoire.writeUInt8(largeur === 256 ? 0 : largeur, o); // 0 signifie 256
    repertoire.writeUInt8(hauteur === 256 ? 0 : hauteur, o + 1);
    repertoire.writeUInt8(0, o + 2); // pas de palette
    repertoire.writeUInt8(0, o + 3); // réservé
    repertoire.writeUInt16LE(1, o + 4); // plans
    repertoire.writeUInt16LE(32, o + 6); // bits par pixel
    repertoire.writeUInt32LE(png.length, o + 8);
    repertoire.writeUInt32LE(decalage, o + 12);
    decalage += png.length;
  });
  return Buffer.concat([entete, repertoire, ...pngs]);
}

const RACINE = fileURLToPath(new URL('..', import.meta.url));
const SVG = path.join(RACINE, 'page', 'icones', 'forge.svg');
/** Jusqu'à 32 px : dessin simplifié (traits épais, sans halo), lisible dans la barre des tâches. */
const SVG_PETIT = path.join(RACINE, 'page', 'icones', 'forge-petit.svg');
const TAILLE_MAX_PETIT = 32;
const DOSSIER_PNG = path.join(RACINE, 'page', 'icones');
const ICO = path.join(RACINE, 'assets', 'forge.ico');
const nomPng = (/** @type {number} */ t) => path.join(DOSSIER_PNG, `forge-${t}.png`);

const EDGE = [
  path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
];

/** @param {string} exe @param {string[]} args */
function lancer(exe, args) {
  return new Promise((ok, ko) => execFile(exe, args, { timeout: 60_000, windowsHide: true }, (err) => (err ? ko(err) : ok(undefined))));
}

/** Rend le SVG à la taille voulue : page HTML de taille fixe, capture à fond transparent. @param {string} edge @param {string} tmp @param {number} t */
async function rendre(edge, tmp, t) {
  // Fenêtre de 256 px et facteur d'échelle t/256 : le moteur lisse le SVG à la taille exacte (mieux qu'une
  // réduction d'image), sans buter sur la taille minimale des fenêtres sans tête.
  const echelle = t / 256;
  const html = path.join(tmp, `rendu-${t}.html`);
  await fs.writeFile(html, '<!doctype html><html><head><style>html,body{margin:0;padding:0;background:transparent;overflow:hidden}'
    + `img{display:block;width:256px;height:256px}</style></head><body><img src="${pathToFileURL(t <= TAILLE_MAX_PETIT ? SVG_PETIT : SVG).href}"></body></html>`);
  const sortie = nomPng(t);
  await fs.rm(sortie, { force: true });
  await lancer(edge, [
    '--headless', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${path.join(tmp, 'profil')}`,
    '--default-background-color=00000000', `--force-device-scale-factor=${echelle}`, '--window-size=256,256',
    `--screenshot=${sortie}`, pathToFileURL(html).href,
  ]);
  const { largeur, hauteur } = dimensionsPng(await fs.readFile(sortie));
  if (largeur !== t || hauteur !== t) throw new Error(`forge-${t}.png : ${largeur}×${hauteur} au lieu de ${t}×${t}`);
}

async function principal() {
  if (!process.argv.includes('--ico')) {
    const edge = (await Promise.all(EDGE.map((e) => fs.access(e).then(() => e, () => null)))).find(Boolean);
    if (!edge) throw new Error('Microsoft Edge introuvable : impossible de rendre les PNG');
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'forge-icone-'));
    try {
      for (const t of TAILLES) { await rendre(edge, tmp, t); console.log(`forge-${t}.png`); }
    } finally {
      await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
    }
  }
  const pngs = await Promise.all(TAILLES.map((t) => fs.readFile(nomPng(t))));
  await fs.mkdir(path.dirname(ICO), { recursive: true });
  await fs.writeFile(ICO, emballerIco(pngs));
  console.log(`${ICO} (${TAILLES.join(', ')} px)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  principal().catch((err) => { console.error(err.message ?? err); process.exit(1); });
}
