// Banc des FAUX RÉVEILS : phrases françaises sans le mot d'éveil (homophones proches de « forge », journal télévisé
// enchaîné comme une télé allumée, musique), puis deux commandes « Forge, … » qui doivent encore réveiller.
// Usage : node composer-negatifs.mjs <dossier neg-NN.wav> <musique.wav (PCM 16 bits)> <dossier des positifs> <sortie.wav>
// Les phrases neg-16 à neg-20 (journal) sont enchaînées sans vrai silence, comme une télévision.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [dossierNeg, musique, dossierPos, sortie] = process.argv.slice(2);
const TAUX = 16000;

/** WAV PCM 16 bits → mono 16 kHz (moyenne des canaux, rééchantillonnage linéaire). @param {string} f */
function lire(f) {
  const b = readFileSync(f);
  let p = 12, canaux = 1, taux = TAUX;
  while (p < b.length) {
    const id = b.toString('ascii', p, p + 4), n = b.readUInt32LE(p + 4);
    if (id === 'fmt ') { canaux = b.readUInt16LE(p + 10); taux = b.readUInt32LE(p + 12); }
    if (id === 'data') {
      const brut = new Int16Array(b.buffer.slice(b.byteOffset + p + 8, b.byteOffset + p + 8 + n));
      const nb = Math.floor(brut.length / canaux);
      const mono = new Float32Array(nb);
      for (let i = 0; i < nb; i++) { let s = 0; for (let c = 0; c < canaux; c++) s += brut[i * canaux + c]; mono[i] = s / canaux; }
      if (taux === TAUX) return Int16Array.from(mono);
      const sortieN = Math.floor((nb * TAUX) / taux);
      return Int16Array.from({ length: sortieN }, (_, i) => {
        const x = (i * taux) / TAUX, a = Math.floor(x), f = x - a;
        return Math.round(mono[a] * (1 - f) + (mono[Math.min(a + 1, nb - 1)] ?? 0) * f);
      });
    }
    p += 8 + n + (n & 1);
  }
  throw new Error(`pas de données : ${f}`);
}
let graine = 11;
const bruit = () => { graine = (graine * 1103515245 + 12345) & 0x7fffffff; return (graine / 0x7fffffff - 0.5) * 30; };
const silence = (/** @type {number} */ s) => Int16Array.from({ length: Math.round(s * TAUX) }, bruit);

/** @type {Int16Array[]} */ const morceaux = [];
/** @type {{phrase: string, debut: number, fin: number, attendu: string}[]} */ const minutage = [];
let t = 0;
const ajouter = (/** @type {Int16Array} */ m, /** @type {string} */ nom = '', attendu = 'rien') => {
  if (nom) minutage.push({ phrase: nom, debut: +t.toFixed(2), fin: +(t + m.length / TAUX).toFixed(2), attendu });
  morceaux.push(m); t += m.length / TAUX;
};

ajouter(silence(3));
const negatifs = readdirSync(dossierNeg).filter((f) => /^neg-\d+\.wav$/.test(f)).sort();
for (const f of negatifs) {
  const n = Number(f.match(/\d+/)?.[0]);
  ajouter(lire(join(dossierNeg, f)), f.replace('.wav', ''));
  ajouter(silence(n >= 16 && n <= 20 ? 0.25 : 1.5)); // journal : enchaîné
}
// Musique : 25 s, niveau moyen.
const mus = lire(musique).slice(0, 25 * TAUX).map((v) => Math.round(v * 0.6));
ajouter(Int16Array.from(mus), 'musique');
ajouter(silence(3));
// Positifs : doivent toujours réveiller.
for (const nom of ['lance-tests', 'hologramme']) {
  ajouter(lire(join(dossierPos, `${nom}.wav`)), nom, 'reveil');
  ajouter(silence(7));
}
ajouter(silence(10));

const total = morceaux.reduce((n, m) => n + m.length, 0);
const pcm = new Int16Array(total);
let o = 0;
for (const m of morceaux) { pcm.set(m, o); o += m.length; }
const tete = Buffer.alloc(44);
tete.write('RIFF', 0); tete.writeUInt32LE(36 + pcm.length * 2, 4); tete.write('WAVE', 8); tete.write('fmt ', 12);
tete.writeUInt32LE(16, 16); tete.writeUInt16LE(1, 20); tete.writeUInt16LE(1, 22); tete.writeUInt32LE(TAUX, 24);
tete.writeUInt32LE(TAUX * 2, 28); tete.writeUInt16LE(2, 32); tete.writeUInt16LE(16, 34); tete.write('data', 36); tete.writeUInt32LE(pcm.length * 2, 40);
writeFileSync(sortie, Buffer.concat([tete, Buffer.from(pcm.buffer)]));
writeFileSync(sortie.replace(/\.wav$/, '.json'), JSON.stringify({ duree: +t.toFixed(2), minutage }, null, 1));
console.log(`${negatifs.length} phrases sans mot d'éveil + musique + 2 commandes ; ${t.toFixed(1)} s`);
