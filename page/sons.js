/* FORGE — sons d'interface et voix de l'assistant. Réutilisable tel quel par l'application.
 *
 * Tout est synthétisé avec WebAudio (aucun fichier). Chaque univers apporte sa palette dans son paquet
 * (page/univers/<id>/sons.js, enregistrée par effets.js) ; la palette de base (« Sobre », carillons discrets)
 * comble ce qui manque.
 * Les sons ne portent jamais une information seule : ils doublent un état déjà visible.
 * Coupés par défaut (et les navigateurs bloquent l'audio avant un premier geste de toute façon).
 *
 *   Sons.configurer({ actif, volume, univers })
 *   Sons.enregistrer('hud', fabrique)  // fabrique(briques) → palette
 *   Sons.jouer('succes')            // clic, verrou, debut, fin, succes, alerte, alerteForte,
 *                                   // microOn, microOff, erreur, confirmation, refus, frappe, niveau, trophee
 *   Sons.configurerVoix({ actif, vitesse, nom }); Sons.parler('Tests terminés.')
 *   Sons.ecouter((type, quoi) => …)  // 'son' + nom joué, 'voix' + 'debut'|'fin' (atténuation de la musique)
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
  // Palette de base (celle de « Sobre » : carillons discrets) : sert aussi de repli pour tout son qu'un univers ne
  // définit pas. Les univers apportent la leur dans leur paquet (page/univers/<id>/sons.js, voir docs/univers.md) :
  // une fonction qui reçoit les briques ci-dessus et rend { clic, verrou, debut, fin, succes, alerte, alerteForte,
  // microOn, microOff, erreur, confirmation, refus, frappe? }.
  const BASE = {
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
    // Missions (repli commun à tous les univers, qui peuvent les redéfinir) : passage de Mark, trophée obtenu.
    niveau: (c, t) => { arpege(c, t, [523.3, 659.3, 784, 1046.5], 0.09, { dur: 0.45, gain: 0.05, type: 'triangle' }); note(c, t + 0.38, { f: 1568, dur: 0.7, gain: 0.03 }); },
    trophee: (c, t) => { arpege(c, t, [880, 1318.5], 0.08, { dur: 0.5, gain: 0.045 }); note(c, t + 0.16, { f: 1760, dur: 0.35, gain: 0.02, type: 'triangle' }); },
  };
  const PALETTES = { sobre: BASE };
  const BRIQUES = { note, bruit, arpege, courbeSale };

  /** Enregistre la palette d'un univers (fabrique = export par défaut de son sons.js). */
  function enregistrer(id, fabrique) {
    if (typeof id !== 'string' || typeof fabrique !== 'function') return false;
    try {
      const p = fabrique(BRIQUES);
      if (!p || typeof p !== 'object') return false;
      PALETTES[id] = Object.fromEntries(Object.entries(p).filter(([, fn]) => typeof fn === 'function'));
      return true;
    } catch { return false; }
  }

  // Auditeurs (la musique s'atténue pendant une alerte ou une phrase de la voix) : ('son', nom) ou ('voix', 'debut'|'fin').
  const auditeurs = new Set();
  function ecouter(fn) { if (typeof fn === 'function') auditeurs.add(fn); return () => auditeurs.delete(fn); }
  function prevenir(type, quoi) { for (const fn of auditeurs) { try { fn(type, quoi); } catch { /* auditeur cassé */ } } }

  let dernierFrappe = 0;
  /** Joue un son de la palette de l'univers courant. force = même si les sons sont coupés (« Écouter »). */
  function jouer(nom, { force = false } = {}) {
    if (!etat.actif && !force) return;
    const pal = PALETTES[etat.univers] || BASE;
    const fn = pal[nom] || (nom === 'frappe' ? null : BASE[nom]);
    if (!fn) return;
    if (nom === 'frappe') { const n = Date.now(); if (n - dernierFrappe < 55) return; dernierFrappe = n; }
    try {
      const c = contexte();
      if (!c) return;
      fn(c, c.currentTime + 0.005);
      prevenir('son', nom);
    } catch { /* pas de son */ }
  }

  function configurer({ actif, volume, univers } = {}) {
    if (typeof actif === 'boolean') etat.actif = actif;
    if (typeof volume === 'number') { etat.volume = Math.max(0, Math.min(1, volume)); if (sortie) sortie.gain.value = etat.volume; }
    if (typeof univers === 'string') etat.univers = univers; // sa palette peut arriver un peu après (import du paquet)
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
      u.onstart = () => prevenir('voix', 'debut');
      u.onend = u.onerror = () => prevenir('voix', 'fin');
      synth.speak(u);
    } catch { /* pas de voix */ }
  }

  const api = { jouer, configurer, enregistrer, parler, ecouter, configurerVoix, voixFrancaises, surVoixPretes, get PALETTES() { return Object.keys(PALETTES); }, get actif() { return etat.actif; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else racine.Sons = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
