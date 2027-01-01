/* Mon éditeur — sons d'interface et voix de l'assistant. Réutilisable tel quel par l'application.
 *
 * Tout est synthétisé avec WebAudio (aucun fichier). Chaque univers a sa palette :
 *   hud = synthé net · cyberpunk = granuleux · station = bips doux · terminal = tics de téléscripteur
 *   sobre = carillons discrets.
 * Les sons ne portent jamais une information seule : ils doublent un état déjà visible.
 * Coupés par défaut (et les navigateurs bloquent l'audio avant un premier geste de toute façon).
 *
 *   Sons.configurer({ actif, volume, univers })
 *   Sons.jouer('succes')            // clic, verrou, debut, fin, succes, alerte, alerteForte,
 *                                   // microOn, microOff, erreur, confirmation, refus, frappe
 *   Sons.configurerVoix({ actif, vitesse, nom }); Sons.parler('Tests terminés.')
 */
(function (racine) {
  'use strict';

  const etat = { actif: false, volume: 0.6, univers: 'sobre' };
  const voix = { actif: false, vitesse: 1.05, nom: '' };
  let ctx = null, sortie = null;

  function contexte() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return ctx; }
    const AC = racine.AudioContext || racine.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 4;
    sortie = ctx.createGain();
    sortie.gain.value = etat.volume;
    sortie.connect(comp).connect(ctx.destination);
    return ctx;
  }

  // ───────── Briques ─────────
  /** Une note : fréquence (ou glissando f→f2), enveloppe courte, filtre facultatif. */
  function note(c, t, { f, f2, type = 'sine', dur = 0.12, gain = 0.08, attaque = 0.006, filtre, q = 1, detune = 0, sale = false }) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attaque);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let n = o;
    if (sale) { const ws = c.createWaveShaper(); ws.curve = courbeSale(); n.connect(ws); n = ws; }
    if (filtre) { const bq = c.createBiquadFilter(); bq.type = filtre.type || 'lowpass'; bq.frequency.value = filtre.f; bq.Q.value = q; n.connect(bq); n = bq; }
    n.connect(g).connect(sortie);
    o.start(t); o.stop(t + dur + 0.05);
  }
  let tamponBruit = null;
  function bruit(c, t, { dur = 0.03, gain = 0.05, f = 3000, type = 'highpass' }) {
    if (!tamponBruit) {
      tamponBruit = c.createBuffer(1, c.sampleRate * 0.5, c.sampleRate);
      const d = tamponBruit.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = c.createBufferSource(), bq = c.createBiquadFilter(), g = c.createGain();
    s.buffer = tamponBruit; bq.type = type; bq.frequency.value = f;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(bq).connect(g).connect(sortie);
    s.start(t, Math.random() * 0.4); s.stop(t + dur + 0.02);
  }
  let courbe = null;
  function courbeSale() {
    if (courbe) return courbe;
    courbe = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = (i / 128) - 1; courbe[i] = Math.round(Math.tanh(x * 3) * 6) / 6; }
    return courbe;
  }
  const arpege = (c, t, freqs, pas, opts) => freqs.forEach((f, i) => note(c, t + i * pas, { f, ...opts }));

  // ───────── Palettes ─────────
  const PALETTES = {
    sobre: {
      clic: () => {},
      verrou: () => {},
      debut: (c, t) => note(c, t, { f: 520, f2: 640, dur: 0.18, gain: 0.04 }),
      fin: (c, t) => arpege(c, t, [660, 880], 0.11, { dur: 0.35, gain: 0.06 }),
      succes: (c, t) => arpege(c, t, [660, 880, 1100], 0.09, { dur: 0.4, gain: 0.06 }),
      alerte: (c, t) => arpege(c, t, [520, 440], 0.14, { dur: 0.25, gain: 0.05 }),
      alerteForte: (c, t) => arpege(c, t, [440, 330], 0.16, { dur: 0.3, gain: 0.06, type: 'triangle' }),
      microOn: (c, t) => note(c, t, { f: 880, dur: 0.07, gain: 0.04 }),
      microOff: (c, t) => note(c, t, { f: 660, dur: 0.07, gain: 0.04 }),
      erreur: (c, t) => note(c, t, { f: 330, f2: 220, dur: 0.3, gain: 0.05, type: 'triangle' }),
      confirmation: (c, t) => note(c, t, { f: 990, dur: 0.12, gain: 0.04 }),
      refus: (c, t) => note(c, t, { f: 400, dur: 0.12, gain: 0.04 }),
    },
    hud: {
      clic: (c, t) => { note(c, t, { f: 2600, dur: 0.03, gain: 0.025 }); note(c, t, { f: 5200, dur: 0.015, gain: 0.01 }); },
      verrou: (c, t) => { note(c, t, { f: 1500, f2: 2300, dur: 0.06, gain: 0.04, type: 'triangle' }); note(c, t + 0.07, { f: 2300, dur: 0.08, gain: 0.035, type: 'triangle' }); },
      debut: (c, t) => { note(c, t, { f: 240, f2: 960, dur: 0.42, gain: 0.05, attaque: 0.05 }); note(c, t + 0.05, { f: 360, f2: 1440, dur: 0.4, gain: 0.025, attaque: 0.05 }); },
      fin: (c, t) => arpege(c, t, [1320, 1760], 0.08, { dur: 0.3, gain: 0.04 }),
      succes: (c, t) => { arpege(c, t, [880, 1108.7, 1318.5, 1760], 0.07, { dur: 0.55, gain: 0.05 }); note(c, t + 0.28, { f: 3520, dur: 0.6, gain: 0.012 }); },
      alerte: (c, t) => [0, 0.22].forEach((d) => note(c, t + d, { f: 330, dur: 0.16, gain: 0.05, type: 'square', filtre: { f: 1200 } })),
      alerteForte: (c, t) => [0, 0.2, 0.4].forEach((d) => note(c, t + d, { f: 196, f2: 174, dur: 0.17, gain: 0.07, type: 'sawtooth', filtre: { f: 900 } })),
      microOn: (c, t) => note(c, t, { f: 1200, f2: 1900, dur: 0.07, gain: 0.04, type: 'triangle' }),
      microOff: (c, t) => note(c, t, { f: 1900, f2: 1200, dur: 0.07, gain: 0.04, type: 'triangle' }),
      erreur: (c, t) => { note(c, t, { f: 440, f2: 180, dur: 0.38, gain: 0.06, type: 'sawtooth', filtre: { f: 1400 } }); },
      confirmation: (c, t) => arpege(c, t, [1760, 2349], 0.06, { dur: 0.12, gain: 0.035 }),
      refus: (c, t) => arpege(c, t, [700, 520], 0.07, { dur: 0.12, gain: 0.035, type: 'triangle' }),
    },
    cyberpunk: {
      clic: (c, t) => { bruit(c, t, { dur: 0.02, gain: 0.04, f: 2500 }); note(c, t, { f: 180, dur: 0.03, gain: 0.03, type: 'square', filtre: { f: 900 } }); },
      verrou: (c, t) => { note(c, t, { f: 900, f2: 1800, dur: 0.07, gain: 0.045, type: 'square', sale: true, filtre: { f: 3000 } }); bruit(c, t + 0.06, { dur: 0.04, gain: 0.03, f: 4000 }); },
      debut: (c, t) => { note(c, t, { f: 110, f2: 440, dur: 0.45, gain: 0.06, type: 'sawtooth', sale: true, filtre: { f: 1600 }, attaque: 0.04 }); note(c, t, { f: 111, f2: 445, dur: 0.45, gain: 0.04, type: 'sawtooth', filtre: { f: 1200 } }); },
      fin: (c, t) => arpege(c, t, [523, 784], 0.09, { dur: 0.25, gain: 0.05, type: 'square', filtre: { f: 2200 } }),
      succes: (c, t) => { arpege(c, t, [392, 523, 659, 1046], 0.065, { dur: 0.4, gain: 0.05, type: 'sawtooth', filtre: { f: 2600 }, q: 4 }); bruit(c, t, { dur: 0.12, gain: 0.025, f: 6000 }); },
      alerte: (c, t) => [0, 0.2].forEach((d) => note(c, t + d, { f: 233, dur: 0.15, gain: 0.06, type: 'square', sale: true, filtre: { f: 1500 } })),
      alerteForte: (c, t) => [0, 0.18, 0.36].forEach((d) => { note(c, t + d, { f: 98, dur: 0.16, gain: 0.08, type: 'sawtooth', sale: true, filtre: { f: 700 } }); bruit(c, t + d, { dur: 0.05, gain: 0.04, f: 1200, type: 'bandpass' }); }),
      microOn: (c, t) => note(c, t, { f: 600, f2: 1400, dur: 0.06, gain: 0.04, type: 'square', filtre: { f: 2500 } }),
      microOff: (c, t) => note(c, t, { f: 1400, f2: 600, dur: 0.06, gain: 0.04, type: 'square', filtre: { f: 2500 } }),
      erreur: (c, t) => { note(c, t, { f: 300, f2: 90, dur: 0.4, gain: 0.07, type: 'sawtooth', sale: true, filtre: { f: 1200 } }); bruit(c, t, { dur: 0.2, gain: 0.03, f: 800, type: 'lowpass' }); },
      confirmation: (c, t) => arpege(c, t, [784, 1175], 0.06, { dur: 0.1, gain: 0.04, type: 'square', filtre: { f: 2600 } }),
      refus: (c, t) => note(c, t, { f: 160, dur: 0.16, gain: 0.05, type: 'square', sale: true, filtre: { f: 900 } }),
    },
    station: {
      clic: (c, t) => note(c, t, { f: 1800, dur: 0.035, gain: 0.018 }),
      verrou: (c, t) => note(c, t, { f: 1046, dur: 0.09, gain: 0.025 }),
      debut: (c, t) => arpege(c, t, [784, 1046], 0.12, { dur: 0.22, gain: 0.03 }),
      fin: (c, t) => arpege(c, t, [1046, 784], 0.14, { dur: 0.3, gain: 0.03 }),
      succes: (c, t) => arpege(c, t, [784, 1046, 1318], 0.13, { dur: 0.45, gain: 0.035 }),
      alerte: (c, t) => [0, 0.3].forEach((d) => note(c, t + d, { f: 587, dur: 0.2, gain: 0.035 })),
      alerteForte: (c, t) => [0, 0.26, 0.52].forEach((d) => note(c, t + d, { f: 440, dur: 0.22, gain: 0.045, type: 'triangle' })),
      microOn: (c, t) => note(c, t, { f: 1318, dur: 0.06, gain: 0.025 }),
      microOff: (c, t) => note(c, t, { f: 988, dur: 0.06, gain: 0.025 }),
      erreur: (c, t) => arpege(c, t, [523, 392], 0.18, { dur: 0.3, gain: 0.04, type: 'triangle' }),
      confirmation: (c, t) => note(c, t, { f: 1318, dur: 0.1, gain: 0.025 }),
      refus: (c, t) => note(c, t, { f: 659, dur: 0.12, gain: 0.025 }),
    },
    terminal: {
      clic: (c, t) => bruit(c, t, { dur: 0.012, gain: 0.05, f: 3500 }),
      frappe: (c, t) => bruit(c, t, { dur: 0.008, gain: 0.025, f: 4500 }),
      verrou: (c, t) => note(c, t, { f: 1000, dur: 0.05, gain: 0.03, type: 'square', filtre: { f: 2000 } }),
      debut: (c, t) => [0, 0.05, 0.1, 0.15].forEach((d) => bruit(c, t + d, { dur: 0.01, gain: 0.05, f: 3000 })),
      fin: (c, t) => note(c, t, { f: 880, dur: 0.18, gain: 0.04, type: 'square', filtre: { f: 1800 } }),
      succes: (c, t) => [0, 0.12, 0.24].forEach((d, i) => note(c, t + d, { f: [880, 880, 1320][i], dur: 0.1, gain: 0.04, type: 'square', filtre: { f: 2000 } })),
      alerte: (c, t) => [0, 0.2].forEach((d) => note(c, t + d, { f: 440, dur: 0.12, gain: 0.05, type: 'square', filtre: { f: 1500 } })),
      alerteForte: (c, t) => [0, 0.16, 0.32, 0.48].forEach((d) => note(c, t + d, { f: 220, dur: 0.12, gain: 0.06, type: 'square', filtre: { f: 1000 } })),
      microOn: (c, t) => note(c, t, { f: 1200, dur: 0.04, gain: 0.03, type: 'square', filtre: { f: 2400 } }),
      microOff: (c, t) => note(c, t, { f: 800, dur: 0.04, gain: 0.03, type: 'square', filtre: { f: 2400 } }),
      erreur: (c, t) => note(c, t, { f: 150, dur: 0.4, gain: 0.06, type: 'square', filtre: { f: 800 } }),
      confirmation: (c, t) => note(c, t, { f: 1320, dur: 0.06, gain: 0.03, type: 'square', filtre: { f: 2400 } }),
      refus: (c, t) => note(c, t, { f: 330, dur: 0.1, gain: 0.04, type: 'square', filtre: { f: 1200 } }),
    },
  };

  let dernierFrappe = 0;
  /** Joue un son de la palette de l'univers courant. force = même si les sons sont coupés (« Écouter »). */
  function jouer(nom, { force = false } = {}) {
    if (!etat.actif && !force) return;
    const pal = PALETTES[etat.univers] || PALETTES.sobre;
    const fn = pal[nom] || (nom === 'frappe' ? null : PALETTES.sobre[nom]);
    if (!fn) return;
    if (nom === 'frappe') { const n = Date.now(); if (n - dernierFrappe < 55) return; dernierFrappe = n; }
    try {
      const c = contexte();
      if (!c) return;
      fn(c, c.currentTime + 0.005);
    } catch { /* pas de son */ }
  }

  function configurer({ actif, volume, univers } = {}) {
    if (typeof actif === 'boolean') etat.actif = actif;
    if (typeof volume === 'number') { etat.volume = Math.max(0, Math.min(1, volume)); if (sortie) sortie.gain.value = etat.volume; }
    if (univers && PALETTES[univers]) etat.univers = univers;
  }

  // ───────── Voix (speechSynthesis) ─────────
  const synth = racine.speechSynthesis || null;
  function voixFrancaises() {
    if (!synth) return [];
    return synth.getVoices().filter((v) => /^fr(-|_|$)/i.test(v.lang)).map((v) => ({ nom: v.name, langue: v.lang, locale: v.localService }));
  }
  function surVoixPretes(rappel) { if (synth && 'onvoiceschanged' in synth) synth.addEventListener('voiceschanged', rappel); }
  function configurerVoix({ actif, vitesse, nom } = {}) {
    if (typeof actif === 'boolean') { voix.actif = actif; if (!actif && synth) synth.cancel(); }
    if (typeof vitesse === 'number') voix.vitesse = vitesse;
    if (typeof nom === 'string') voix.nom = nom;
  }
  /** Lit une courte phrase d'état. Interrompt la précédente : jamais de file qui s'accumule. */
  function parler(texte, { force = false } = {}) {
    if (!synth || (!voix.actif && !force)) return;
    try {
      synth.cancel();
      const u = new SpeechSynthesisUtterance(texte);
      u.lang = 'fr-FR'; u.rate = voix.vitesse; u.volume = Math.max(0.2, etat.volume);
      const v = synth.getVoices().find((x) => x.name === voix.nom) || synth.getVoices().find((x) => /^fr/i.test(x.lang));
      if (v) u.voice = v;
      synth.speak(u);
    } catch { /* pas de voix */ }
  }

  const api = { jouer, configurer, parler, configurerVoix, voixFrancaises, surVoixPretes, PALETTES: Object.keys(PALETTES), get actif() { return etat.actif; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else racine.Sons = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
