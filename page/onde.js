// @ts-check
// Onde de la dictée : barres qui suivent le VRAI niveau du micro (WebAudio, analyseur local ; aucun son
// n'est enregistré ni envoyé : la reconnaissance elle-même reste celle de micro.js). Sans accès au micro,
// les barres respirent doucement ; en « moins d'animations », elles restent fixes.
// Aucun accès au DOM au chargement du module.

export class OndeMicro {
  /**
   * @param {{barres: HTMLElement, anneau?: HTMLElement|null, temps?: HTMLElement|null, reduit: () => boolean}} o
   * barres : conteneur des barres horizontales ; anneau : rayons autour du bouton micro (univers)
   */
  constructor(o) {
    this.o = o;
    o.barres.replaceChildren(...Array.from({ length: 26 }, () => document.createElement('i')));
    if (o.anneau) o.anneau.replaceChildren(...Array.from({ length: 32 }, () => document.createElement('i')));
    /** @type {MediaStream|null} */ this.flux = null;
    /** @type {AudioContext|null} */ this.ctx = null;
    /** @type {AnalyserNode|null} */ this.analyseur = null;
    this.minuteur = 0;
    this.debut = 0;
    this.actif = false;
  }

  async demarrer() {
    if (this.actif) return;
    this.actif = true;
    this.debut = Date.now();
    this.minuteur = window.setInterval(() => this.#image(), 70);
    this.#image();
    try {
      const flux = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (!this.actif) { flux.getTracks().forEach((t) => t.stop()); return; }
      this.flux = flux;
      this.ctx = new AudioContext();
      this.analyseur = this.ctx.createAnalyser();
      this.analyseur.fftSize = 64;
      this.analyseur.smoothingTimeConstant = 0.7;
      this.ctx.createMediaStreamSource(flux).connect(this.analyseur);
    } catch { /* micro refusé ou absent : barres « au repos » */ }
  }

  arreter() {
    this.actif = false;
    clearInterval(this.minuteur);
    this.flux?.getTracks().forEach((t) => t.stop());
    this.flux = null;
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.analyseur = null;
    for (const b of this.o.barres.children) /** @type {HTMLElement} */ (b).style.height = '';
    if (this.o.anneau) for (const b of this.o.anneau.children) /** @type {HTMLElement} */ (b).style.transform = '';
    if (this.o.temps) this.o.temps.textContent = '0:00';
  }

  #image() {
    const barres = /** @type {HTMLElement[]} */ ([...this.o.barres.children]);
    const rayons = this.o.anneau ? /** @type {HTMLElement[]} */ ([...this.o.anneau.children]) : [];
    const reduit = this.o.reduit();
    /** @type {number[]} niveaux entre 0 et 1, un par barre */
    let niveaux;
    if (this.analyseur) {
      const f = new Uint8Array(this.analyseur.frequencyBinCount);
      this.analyseur.getByteFrequencyData(f);
      niveaux = barres.map((_, i) => (f[Math.min(f.length - 1, 1 + Math.floor((i / barres.length) * (f.length - 2)))] ?? 0) / 255);
    } else {
      const t = (Date.now() - this.debut) / 1000;
      niveaux = barres.map((_, i) => (reduit ? 0.25 : 0.15 + 0.12 * Math.abs(Math.sin(t * 2 + i * 0.6))));
    }
    barres.forEach((b, i) => { b.style.height = `${Math.round(4 + niveaux[i] * 22)}px`; });
    rayons.forEach((b, i) => {
      const n = niveaux[i % niveaux.length] ?? 0.3;
      b.style.transform = `rotate(${i * 11.25}deg) translateY(-23px) scaleY(${(0.25 + n * 0.9).toFixed(2)})`;
    });
    if (this.o.temps) {
      const s = Math.floor((Date.now() - this.debut) / 1000);
      this.o.temps.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    }
  }
}
