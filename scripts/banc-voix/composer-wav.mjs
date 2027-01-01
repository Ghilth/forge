// Assemble un scénario de test (phrases WAV 16 kHz mono 16 bits + silences légèrement bruités) en un seul WAV,
// et écrit le minutage des phrases (scenario.json). Usage : node composer-wav.mjs <dossier des WAV> <sortie.wav>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [dossier, sortie] = process.argv.slice(2);
const TAUX = 16000;
/** @param {string} f */
function pcm(f) {
  const b = readFileSync(f);
  let p = 12;
  while (p < b.length) {
    const id = b.toString('ascii', p, p + 4), n = b.readUInt32LE(p + 4);
    if (id === 'data') return new Int16Array(b.buffer.slice(b.byteOffset + p + 8, b.byteOffset + p + 8 + n));
    p += 8 + n + (n & 1);
  }
  throw new Error(`pas de données : ${f}`);
}
let graine = 7;
const bruit = () => { graine = (graine * 1103515245 + 12345) & 0x7fffffff; return (graine / 0x7fffffff - 0.5) * 30; };
const silence = (/** @type {number} */ s) => Int16Array.from({ length: Math.round(s * TAUX) }, bruit);
// « Forge, annule » arrive pendant le compte à rebours de la première commande ; les autres sont espacées de 5 s.
// « phrase-libre » (sans « Forge ») ne doit rien réveiller.
const etapes = [['silence', 3], ['lance-tests'], ['silence', 1.8], ['annule'], ['silence', 5], ['arrete'], ['silence', 5],
  ['phrase-libre'], ['silence', 5],
  ['hologramme'], ['silence', 5], ['lance-tests'], ['silence', 6], ['silence', 25]];
/** @type {Int16Array[]} */ const morceaux = [];
/** @type {{phrase: string, debut: number, fin: number}[]} */ const minutage = [];
let t = 0;
for (const [nom, duree] of etapes) {
  const m = nom === 'silence' ? silence(/** @type {number} */ (duree)) : pcm(join(dossier, `${nom}.wav`));
  if (nom !== 'silence') minutage.push({ phrase: String(nom), debut: +(t / TAUX).toFixed(2), fin: +((t + m.length) / TAUX).toFixed(2) });
  morceaux.push(m); t += m.length;
}
const total = new Int16Array(t);
let o = 0; for (const m of morceaux) { total.set(m, o); o += m.length; }
const entete = Buffer.alloc(44);
entete.write('RIFF', 0); entete.writeUInt32LE(36 + total.byteLength, 4); entete.write('WAVEfmt ', 8);
entete.writeUInt32LE(16, 16); entete.writeUInt16LE(1, 20); entete.writeUInt16LE(1, 22); entete.writeUInt32LE(TAUX, 24);
entete.writeUInt32LE(TAUX * 2, 28); entete.writeUInt16LE(2, 32); entete.writeUInt16LE(16, 34); entete.write('data', 36);
entete.writeUInt32LE(total.byteLength, 40);
writeFileSync(sortie, Buffer.concat([entete, Buffer.from(total.buffer)]));
writeFileSync(sortie.replace(/\.wav$/, '.json'), JSON.stringify({ duree: +(t / TAUX).toFixed(2), minutage }, null, 2));
console.log(JSON.stringify(minutage));
