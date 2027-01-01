// Charge le registre des univers (page/univers/index.js) et theme.js dans un contexte vm, comme la page :
// manifestes lus sur le disque par le serveur (serveur/univers.js), puis registre, puis moteur de thème.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { lireManifestes } from '../serveur/univers.js';

export const DOSSIER_UNIVERS = fileURLToPath(new URL('../page/univers/', import.meta.url));

/** @param {any[]} [manifestes] entrées {dossier, manifeste} ; défaut : les paquets livrés */
export async function chargerTheme(manifestes) {
  const ctx = /** @type {any} */ ({});
  ctx.globalThis = ctx;
  ctx.FORGE_MANIFESTES = manifestes ?? await lireManifestes(DOSSIER_UNIVERS);
  vm.runInNewContext(readFileSync(new URL('../page/univers/index.js', import.meta.url), 'utf8'), ctx);
  ctx.module = { exports: {} };
  vm.runInNewContext(readFileSync(new URL('../page/theme.js', import.meta.url), 'utf8'), ctx);
  return { Theme: ctx.module.exports, Univers: ctx.Univers };
}
