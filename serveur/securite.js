// @ts-check
import { randomBytes, timingSafeEqual } from 'node:crypto';

/** Jeton aléatoire de 32 octets, en hexadécimal (64 caractères). */
export function creerJeton() {
  return randomBytes(32).toString('hex');
}

/** @param {string|undefined} host @param {number} port */
export function hoteAutorise(host, port) {
  return host === `127.0.0.1:${port}` || host === `localhost:${port}`;
}

/** @param {string|undefined} origin @param {number} port */
export function origineAutorisee(origin, port) {
  return origin === `http://127.0.0.1:${port}` || origin === `http://localhost:${port}`;
}

/** Comparaison à temps constant ; jamais d'exception. */
export function jetonValide(/** @type {string|undefined} */ recu, /** @type {string} */ attendu) {
  if (typeof recu !== 'string' || typeof attendu !== 'string') return false;
  const a = Buffer.from(recu, 'utf8');
  const b = Buffer.from(attendu, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
