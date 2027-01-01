// FORGE — capture du micro pour la voix locale (AudioWorklet, chargé depuis 'self').
// Mélange en mono, ramène à 16 kHz (moyenne sur la fenêtre : filtre passe-bas simple), envoie des morceaux de
// 100 ms et leur niveau (RMS). Le son ne sort jamais de l'ordinateur : il va au worker de reconnaissance.

const CIBLE = 16000;
const MORCEAU = 1600; // 100 ms à 16 kHz

class CaptureForge extends AudioWorkletProcessor {
  constructor() {
    super();
    this.rapport = sampleRate / CIBLE;
    this.pos = 0; // position (en échantillons d'entrée) du prochain échantillon de sortie
    this.somme = 0;
    this.nb = 0;
    this.tampon = new Float32Array(MORCEAU);
    this.rempli = 0;
    this.actif = true;
    this.port.onmessage = (e) => { if (e.data === 'arret') this.actif = false; };
  }

  process(entrees) {
    if (!this.actif) return false;
    const entree = entrees[0];
    if (!entree || !entree.length) return true;
    const canaux = entree.length;
    const n = entree[0].length;
    for (let i = 0; i < n; i++) {
      let v = 0;
      for (let c = 0; c < canaux; c++) v += entree[c][i];
      this.somme += v / canaux;
      this.nb++;
      this.pos += 1;
      if (this.pos >= this.rapport) {
        this.pos -= this.rapport;
        this.tampon[this.rempli++] = this.somme / this.nb;
        this.somme = 0; this.nb = 0;
        if (this.rempli === MORCEAU) {
          let e = 0;
          for (let k = 0; k < MORCEAU; k++) e += this.tampon[k] * this.tampon[k];
          const pcm = this.tampon;
          this.port.postMessage({ pcm, rms: Math.sqrt(e / MORCEAU) }, [pcm.buffer]);
          this.tampon = new Float32Array(MORCEAU);
          this.rempli = 0;
        }
      }
    }
    return true;
  }
}

registerProcessor('capture-forge', CaptureForge);
