// @ts-check
// Lecteur (page/musique.js) avec un faux WebAudio : pistes illisibles (disque débranché, 404, format) → arrêt net
// après un tour de liste, jamais de boucle sans fin ; la liste est relue au Play suivant.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const param = () => ({ value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
const noeud = () => ({ gain: param(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), curve: null, connect(n) { return n ?? this; }, disconnect() {} });
class FauxContexte {
  constructor() { this.state = 'running'; this.currentTime = 0; this.destination = noeud(); this.sampleRate = 44100; }
  createGain() { return noeud(); }
  createDynamicsCompressor() { return noeud(); }
  createWaveShaper() { return noeud(); }
  createMediaElementSource() { return noeud(); }
  resume() { return Promise.resolve(); }
  suspend() { return Promise.resolve(); }
  close() { return Promise.resolve(); }
}
/** Faux <audio> : chaque play() échoue comme un fichier introuvable (erreur posée puis évènement « error »). */
class FausseAudio extends EventTarget {
  constructor() { super(); this.attrs = {}; this.error = null; this.lectures = 0; FausseAudio.dernier = this; }
  set src(v) { this.attrs.src = v; this.error = null; }
  getAttribute(k) { return this.attrs[k] ?? null; }
  removeAttribute(k) { delete this.attrs[k]; }
  load() {}
  pause() {}
  play() {
    this.lectures++;
    if (FausseAudio.lisible || (FausseAudio.lisibles && FausseAudio.lisibles.has(this.attrs.src))) { setTimeout(() => this.dispatchEvent(new Event('playing')), 1); return Promise.resolve(); }
    this.error = { code: 4 };
    setTimeout(() => this.dispatchEvent(new Event('error')), 1);
    return Promise.reject(Object.assign(new Error('introuvable'), { name: 'NotSupportedError' }));
  }
}
FausseAudio.lisible = false;
/** @type {any} */ (globalThis).AudioContext = FauxContexte;
/** @type {any} */ (globalThis).Audio = FausseAudio;
/** @type {any} */ (globalThis).window = globalThis;

const { Musique } = await import('../page/musique.js');
const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));

test('pistes toutes illisibles : arrêt après un tour, erreur affichée, liste relue au Play suivant', async () => {
  let lectures = 0;
  const m = new Musique({ chargerAmbiance: async () => null });
  await m.choisir('dossier', { fournisseur: async () => { lectures++; return [1, 2, 3].map((i) => ({ id: String(i), titre: `T${i}`, url: `/x/${i}` })); } });
  await m.jouer();
  await attendre(80);
  assert.equal(m.lecture, false, 'la lecture s’arrête');
  assert.match(m.erreur, /lisible/);
  assert.equal(m.pistes.length, 0, 'liste oubliée');
  const essais = FausseAudio.dernier.lectures;
  assert.ok(essais <= 4, `pas de boucle sans fin (${essais} essais pour 3 pistes)`);
  await attendre(80);
  assert.equal(FausseAudio.dernier.lectures, essais, 'plus rien ne repart tout seul');
  assert.equal(lectures, 1);
  await m.jouer();
  await attendre(80);
  assert.equal(lectures, 2, 'Play suivant : la liste est relue');
  m.fermer();
});

test('une piste illisible au milieu : on passe à la suivante et le compteur repart quand une piste joue', async () => {
  const m = new Musique({ chargerAmbiance: async () => null });
  await m.choisir('radio', { fournisseur: async () => [1, 2].map((i) => ({ id: String(i), titre: `T${i}`, url: `/y/${i}` })) });
  FausseAudio.lisibles = new Set(['/y/2']); // la piste 1 est illisible, la 2 se lit
  await m.jouer();
  await attendre(60);
  assert.equal(m.lecture, true);
  assert.equal(m.echecs, 0);
  assert.equal(m.titre, 'T2');
  FausseAudio.lisibles = null;
  m.fermer();
  assert.equal(m.audio, null);
});
