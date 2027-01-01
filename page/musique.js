// @ts-check
// FORGE — moteur de musique (WebAudio). Trois sources, un seul circuit :
//   · Ambiance de l'univers : musique générée en direct d'après page/univers/<id>/musique.js (aucun fichier, aucun
//     droit). Notes calculées par musique-logique.js, programmées une mesure à l'avance sur l'horloge WebAudio.
//   · Radio : pistes libres livrées avec FORGE (page/musique/pistes/, crédits dans pistes.json).
//   · Mon dossier : les fichiers audio du dossier choisi, servis par le serveur (jamais un chemin, des identifiants).
//
// Circuit : source → fondu (2 s) → atténuation (alertes, voix) → volume → compresseur → limiteur → sortie.
// Son propre AudioContext : indépendant des sons d'interface (page/sons.js). En pause, plus rien n'est programmé
// et le contexte est suspendu (aucun calcul). Jamais de lecture sans un geste de l'utilisateur.

import { normaliser, genererMesure, dureeMesure, frequence, hasard } from './musique-logique.js';

// ───────────────────────── Synthèse (contexte en ligne ou hors ligne) ─────────────────────────

/** Tampons de bruit par contexte (créés une fois). @type {WeakMap<BaseAudioContext, Record<string, AudioBuffer>>} */
const tampons = new WeakMap();

/** Bruit blanc, rose, craquements de vinyle ou gouttes (2 à 4 s, joués en boucle). */
function tampon(ctx, sorte) {
  let t = tampons.get(ctx);
  if (!t) { t = {}; tampons.set(ctx, t); }
  if (t[sorte]) return t[sorte];
  const sr = ctx.sampleRate;
  const duree = sorte === 'blanc' ? 2 : 4;
  const b = ctx.createBuffer(1, Math.floor(sr * duree), sr);
  const d = b.getChannelData(0);
  const r = hasard(sorte.length * 7919);
  if (sorte === 'blanc') for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
  else if (sorte === 'rose') { // filtre de Paul Kellet (économique)
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < d.length; i++) {
      const w = r() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
    }
  } else if (sorte === 'craquement') { // souffle très bas + petits clics épars
    for (let i = 0; i < d.length; i++) d[i] = (r() * 2 - 1) * 0.02;
    const n = Math.floor(duree * 14);
    for (let k = 0; k < n; k++) {
      const i = Math.floor(r() * (d.length - 40));
      const a = (0.2 + r() * 0.8) * (r() < 0.5 ? -1 : 1);
      for (let j = 0; j < 30; j++) d[i + j] += a * Math.exp(-j / 4);
    }
  } else if (sorte === 'gouttes') { // pluie : bruit doux + impacts serrés
    for (let i = 0; i < d.length; i++) d[i] = (r() * 2 - 1) * 0.12;
    const n = Math.floor(duree * 90);
    for (let k = 0; k < n; k++) {
      const i = Math.floor(r() * (d.length - 200));
      const a = 0.1 + r() * 0.5;
      for (let j = 0; j < 160; j++) d[i + j] += a * (r() * 2 - 1) * Math.exp(-j / 30);
    }
  }
  // limiter à ±1
  let max = 0;
  for (let i = 0; i < d.length; i++) max = Math.max(max, Math.abs(d[i]));
  if (max > 1) for (let i = 0; i < d.length; i++) d[i] /= max;
  t[sorte] = b;
  return b;
}

/**
 * Contexte qui note chaque nœud créé (circuit d'une ambiance : réverbération, écho, envois), pour tout débrancher à
 * l'arrêt — les boucles de retard d'une réverbération ne se libèrent pas seules.
 */
function suiveur(ctx, liste) {
  return new Proxy(ctx, {
    get(t, k) {
      const v = Reflect.get(t, k);
      if (typeof v !== 'function') return v;
      if (typeof k === 'string' && k.startsWith('create')) return (...a) => { const n = v.apply(t, a); liste.push(n); return n; };
      return v.bind(t);
    },
  });
}

/**
 * Réverbération algorithmique (filtres en peigne de Schroeder, amortis) : quelques lignes à retard au lieu d'une
 * convolution, dix fois moins de calcul. Cinq peignes par côté, aux retards premiers entre eux (pas de résonance
 * commune), un filtre passe-bas dans chaque boucle (les aigus s'éteignent d'abord), deux diffuseurs d'entrée.
 * `duree` : temps de chute à −60 dB (s) ; `clarte` : fréquence de l'amortissement (Hz).
 */
export function reverbAlgo(ctxBrut, duree = 2.5, clarte = 4200, noeuds = []) {
  const ctx = suiveur(ctxBrut, noeuds);
  const entree = ctx.createGain(), sortie = ctx.createChannelMerger(2);
  entree.gain.value = 1;
  // diffusion : deux échos très courts mêlés au signal
  const diffuse = ctx.createGain();
  entree.connect(diffuse);
  for (const [r, n] of [[0.0071, 0.5], [0.0113, 0.4]]) {
    const d = ctx.createDelay(0.05), g = ctx.createGain();
    d.delayTime.value = r; g.gain.value = n;
    entree.connect(d).connect(g).connect(diffuse);
  }
  const cotes = [[0.0297, 0.0371, 0.0411, 0.0437, 0.0491], [0.0313, 0.0353, 0.0427, 0.0461, 0.0517]];
  cotes.forEach((retards, canal) => {
    for (const r of retards) {
      const d = ctx.createDelay(0.1), lp = ctx.createBiquadFilter(), fb = ctx.createGain();
      d.delayTime.value = r;
      lp.type = 'lowpass'; lp.frequency.value = clarte; lp.Q.value = -3.01; // en dB : aucune bosse de résonance (boucle stable)
      fb.gain.value = Math.min(0.88, 10 ** ((-3 * r) / Math.max(0.3, duree)));
      const niveau = ctx.createGain(); // un peigne résonne à 1/(1−retour) : on le ramène vers 1
      niveau.gain.value = (1 - fb.gain.value) * 1.2;
      diffuse.connect(d);
      d.connect(lp).connect(fb).connect(d);
      lp.connect(niveau).connect(sortie, 0, canal);
    }
  });
  return { entree, sortie };
}

/** Filtre d'une note : coefficients recalculés une fois par bloc de 128 échantillons (k-rate), pas à chaque échantillon. */
function filtreNote(ctx) {
  const f = ctx.createBiquadFilter();
  try { f.frequency.automationRate = 'k-rate'; f.Q.automationRate = 'k-rate'; } catch { /* navigateur ancien */ }
  return f;
}

/** Une note finie quitte le circuit tout de suite (sans attendre le ramasse-miettes) : graphe léger. */
function liberer(source, sortie) {
  source.onended = () => { try { sortie.disconnect(); } catch { /* déjà */ } };
}

/** Formes d'onde calculées (somme d'harmoniques d'une onde de base), une par contexte et par recette. */
const formes = new WeakMap();
const COEF = {
  sine: (j) => (j === 1 ? 1 : 0),
  triangle: (j) => (j % 2 ? (8 / (Math.PI ** 2 * j * j)) * (((j - 1) / 2) % 2 ? -1 : 1) : 0),
  sawtooth: (j) => (2 / (Math.PI * j)) * (j % 2 ? 1 : -1),
  square: (j) => (j % 2 ? 4 / (Math.PI * j) : 0),
};
function formeOnde(ctx, onde, harmoniques) {
  let m = formes.get(ctx);
  if (!m) { m = new Map(); formes.set(ctx, m); }
  const cle = onde + JSON.stringify(harmoniques);
  if (m.has(cle)) return m.get(cle);
  const N = 40;
  const reel = new Float32Array(N), imag = new Float32Array(N);
  const c = COEF[/** @type {keyof typeof COEF} */ (onde)] || COEF.sine;
  for (const [h, niveau] of harmoniques) for (let j = 1; j * h < N; j++) imag[j * h] += niveau * c(j);
  const w = ctx.createPeriodicWave(reel, imag);
  m.set(cle, w);
  return w;
}

/** Enveloppe ADSR sur un paramètre de gain. */
function enveloppe(g, t, dur, { a = 0.01, d = 0.1, s = 0.7, r = 0.3 } = {}, pic = 1) {
  const p = g.gain;
  p.setValueAtTime(0, t);
  p.linearRampToValueAtTime(pic, t + a);
  p.setTargetAtTime(pic * s, t + a, Math.max(0.005, d / 3));
  const fin = t + Math.max(dur, a + 0.01);
  p.setTargetAtTime(0, fin, Math.max(0.005, r / 4)); // part de la valeur atteinte à cet instant
  return fin + r * 1.2;
}

/**
 * Joue un évènement avec la recette de son instrument. `entree` : le nœud de l'instrument (envois compris).
 * Recettes (docs/univers.md) : synth, pince, cloche, kick, bruit, tambour, nappe.
 */
function jouerNote(ctx, entree, inst, ev, t, rnd) {
  const vel = ev.vel ?? 0.7;
  const f = ev.midi !== undefined ? frequence(ev.midi) : (inst.f ?? 200);
  const gain = (inst.gain ?? 0.2) * vel;
  switch (inst.type) {
    case 'synth': {
      const g = ctx.createGain();
      let n = /** @type {AudioNode} */ (g);
      let filtre = null;
      // Filtre fixe : partagé par tout l'instrument (créé dans creerCircuit) ; filtre qui bouge : un par note.
      if (inst.filtre && (inst.filtre.env || inst.filtre.suivi)) {
        filtre = filtreNote(ctx);
        filtre.type = inst.filtre.type ?? 'lowpass';
        const base = (inst.filtre.f ?? 2000) + (inst.filtre.suivi ?? 0) * f;
        filtre.frequency.setValueAtTime(base, t);
        filtre.Q.value = inst.filtre.q ?? 0.7;
        if (inst.filtre.env) {
          filtre.frequency.setValueAtTime(base + inst.filtre.env * vel, t);
          filtre.frequency.setTargetAtTime(base, t + 0.005, (inst.filtre.duree ?? 0.3) / 3);
        }
      }
      const ondes = inst.ondes ?? ['sine'];
      const fin = enveloppe(g, t, ev.dur, inst.env, gain / Math.sqrt(ondes.length));
      const oscs = ondes.map((onde, i) => {
        const o = ctx.createOscillator();
        o.type = onde;
        o.frequency.setValueAtTime(f * (inst.rapports?.[i] ?? 1), t);
        if (inst.glisse) o.frequency.exponentialRampToValueAtTime(f * (inst.rapports?.[i] ?? 1) * inst.glisse, t + (inst.dureeGlisse ?? ev.dur));
        o.detune.value = ((i % 2 ? 1 : -1) * (inst.desaccord ?? 0) * Math.ceil(i / 2)) + (inst.flottement ? (rnd() * 2 - 1) * inst.flottement : 0);
        o.connect(filtre ?? g);
        o.start(t); o.stop(fin + 0.05);
        return o;
      });
      if (inst.vibrato) {
        const lfo = ctx.createOscillator(), prof = ctx.createGain();
        lfo.frequency.value = inst.vibrato.f ?? 5;
        prof.gain.value = inst.vibrato.prof ?? 6; // cents
        lfo.connect(prof);
        for (const o of oscs) prof.connect(o.detune);
        lfo.start(t); lfo.stop(fin + 0.05);
      }
      if (filtre) filtre.connect(g);
      n.connect(entree);
      liberer(oscs[0], g);
      break;
    }
    case 'pince': { // corde pincée, kalimba, koto, harpe : attaque nette, timbre qui s'assombrit, décroissance
      const g = ctx.createGain(), lp = filtreNote(ctx);
      const dec = inst.decroissance ?? 1.2;
      lp.type = 'lowpass';
      lp.Q.value = inst.q ?? 1;
      lp.frequency.setValueAtTime(Math.min(16000, (inst.brillance ?? 3500) * (0.6 + vel * 0.6)), t);
      lp.frequency.setTargetAtTime(Math.max(f * 1.5, 300), t + 0.002, dec / 5);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain, t + (inst.attaque ?? 0.003));
      g.gain.setTargetAtTime(0, t + (inst.attaque ?? 0.003), dec / 4);
      const etouffe = t + Math.max(ev.dur, 0.05) + (inst.resonance ?? dec);
      const fin = Math.min(t + dec * 1.6, etouffe);
      // Partiels entiers : une seule oscillation (forme d'onde calculée une fois) ; partiels inharmoniques
      // (kalimba, cloche de bois) : un sinus chacun.
      const harmoniques = inst.harmoniques ?? [[1, 1]];
      const entiers = harmoniques.filter(([k]) => Number.isInteger(k));
      const autres = harmoniques.filter(([k]) => !Number.isInteger(k));
      const detune = inst.flottement ? (rnd() * 2 - 1) * inst.flottement : 0;
      if (entiers.length) {
        const o = ctx.createOscillator();
        o.setPeriodicWave(formeOnde(ctx, inst.onde ?? 'triangle', entiers));
        o.frequency.value = f;
        o.detune.value = detune;
        o.connect(lp);
        o.start(t); o.stop(fin + 0.05);
        liberer(o, g);
      }
      for (const [rapport, niveau] of autres) {
        const o = ctx.createOscillator(), gh = ctx.createGain();
        o.frequency.value = f * rapport;
        o.detune.value = detune;
        gh.gain.value = niveau;
        o.connect(gh).connect(lp);
        o.start(t); o.stop(Math.min(fin, t + dec * 0.6) + 0.05); // les partiels aigus s'éteignent plus vite
      }
      lp.connect(g).connect(entree);
      break;
    }
    case 'cloche': { // FM : porteuse + modulante au rapport choisi, indice qui décroît (cloche, verre, piano électrique)
      const g = ctx.createGain(), p = ctx.createOscillator(), m = ctx.createOscillator(), mg = ctx.createGain();
      const dec = inst.decroissance ?? 2;
      p.frequency.value = f;
      m.frequency.value = f * (inst.rapport ?? 3.5);
      const indice = (inst.indice ?? 2) * f * (0.5 + vel * 0.5);
      mg.gain.setValueAtTime(indice, t);
      mg.gain.setTargetAtTime(indice * (inst.indiceFin ?? 0.1), t, dec / 4);
      m.connect(mg).connect(p.frequency);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain, t + (inst.attaque ?? 0.004));
      g.gain.setTargetAtTime(0, t + (inst.attaque ?? 0.004), dec / 4);
      const fin = t + dec * 1.5;
      p.connect(g).connect(entree);
      p.start(t); m.start(t); p.stop(fin); m.stop(fin);
      liberer(p, g);
      break;
    }
    case 'kick': { // grosse caisse : sinus qui plonge
      const g = ctx.createGain(), o = ctx.createOscillator();
      const dur = inst.duree ?? 0.35;
      o.type = 'sine';
      o.frequency.setValueAtTime(inst.depart ?? 140, t);
      o.frequency.exponentialRampToValueAtTime(inst.f ?? 48, t + (inst.chute ?? 0.07));
      g.gain.setValueAtTime(gain, t);
      g.gain.setTargetAtTime(0, t + 0.01, dur / 4);
      o.connect(g).connect(entree);
      o.start(t); o.stop(t + dur * 1.5);
      liberer(o, g);
      break;
    }
    case 'bruit': { // caisse claire, charleston, shaker, tic d'horloge, souffle court
      const s = ctx.createBufferSource(), bq = filtreNote(ctx), g = ctx.createGain();
      const dur = inst.duree ?? 0.08;
      s.buffer = tampon(ctx, inst.bruit ?? 'blanc');
      bq.type = inst.filtre?.type ?? 'highpass';
      bq.frequency.value = (inst.filtre?.f ?? 6000) * (inst.flottementFiltre ? 1 + (rnd() * 2 - 1) * inst.flottementFiltre : 1);
      bq.Q.value = inst.filtre?.q ?? 0.8;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain, t + (inst.attaque ?? 0.002));
      g.gain.setTargetAtTime(0, t + (inst.attaque ?? 0.002), dur / 3);
      s.connect(bq).connect(g).connect(entree);
      s.start(t, rnd() * 1.5); s.stop(t + dur * 2 + 0.02);
      liberer(s, g);
      if (inst.corps) { // caisse claire : un peu de ton
        const o = ctx.createOscillator(), go = ctx.createGain();
        o.type = 'triangle'; o.frequency.setValueAtTime(inst.corps, t); o.frequency.exponentialRampToValueAtTime(inst.corps * 0.6, t + 0.08);
        go.gain.setValueAtTime(gain * 0.6, t); go.gain.setTargetAtTime(0, t, 0.03);
        o.connect(go).connect(entree); o.start(t); o.stop(t + 0.2); liberer(o, go);
      }
      break;
    }
    case 'tambour': { // tambour accordé (tambour parlant, toms, djembé) : hauteur qui glisse selon la pression
      const g = ctx.createGain(), o = ctx.createOscillator();
      const dur = inst.duree ?? 0.4;
      const base = ev.midi !== undefined ? f : (inst.f ?? 160);
      const glisse = inst.glisses ? inst.glisses[Math.floor(rnd() * inst.glisses.length)] : (inst.glisse ?? 1);
      o.type = inst.onde ?? 'sine';
      o.frequency.setValueAtTime(base * (inst.attaqueHaute ?? 1.25), t);
      o.frequency.exponentialRampToValueAtTime(base, t + 0.02);
      if (glisse !== 1) o.frequency.exponentialRampToValueAtTime(base * glisse, t + dur * 0.7);
      g.gain.setValueAtTime(gain, t);
      g.gain.setTargetAtTime(0, t + 0.01, dur / 3.5);
      o.connect(g).connect(entree);
      o.start(t); o.stop(t + dur * 1.4);
      liberer(o, g);
      if (inst.peau) { // frappe sur la peau : petit bruit filtré
        const s = ctx.createBufferSource(), bq = filtreNote(ctx), gs = ctx.createGain();
        s.buffer = tampon(ctx, 'blanc'); bq.type = 'bandpass'; bq.frequency.value = base * 6; bq.Q.value = 1.5;
        gs.gain.setValueAtTime(gain * inst.peau, t); gs.gain.setTargetAtTime(0, t, 0.012);
        s.connect(bq).connect(gs).connect(entree); s.start(t, rnd()); s.stop(t + 0.08); liberer(s, gs);
      }
      break;
    }
    case 'nappe': { // texture continue : pluie, eau, souffle, craquements de vinyle, bourdonnement
      const s = ctx.createBufferSource(), bq = filtreNote(ctx), g = ctx.createGain();
      s.buffer = tampon(ctx, inst.bruit ?? 'rose');
      s.loop = true;
      bq.type = inst.filtre?.type ?? 'lowpass';
      bq.frequency.value = inst.filtre?.f ?? 1200;
      bq.Q.value = inst.filtre?.q ?? 0.7;
      const a = Math.min(inst.attaque ?? 0.8, ev.dur / 3);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain, t + a);
      g.gain.setValueAtTime(gain, t + ev.dur - a);
      g.gain.linearRampToValueAtTime(0, t + ev.dur);
      if (inst.lfo) { // houle lente du filtre (vagues, vent)
        const l = ctx.createOscillator(), lg = ctx.createGain();
        l.frequency.value = inst.lfo.f ?? 0.1;
        lg.gain.value = inst.lfo.prof ?? 300;
        l.connect(lg).connect(bq.frequency);
        l.start(t); l.stop(t + ev.dur + 0.05);
      }
      s.connect(bq).connect(g).connect(entree);
      s.start(t, rnd() * 1.5); s.stop(t + ev.dur + 0.05);
      liberer(s, g);
      break;
    }
    default:
      break;
  }
}

/**
 * Circuit d'une ambiance : un nœud par instrument (niveau, panoramique, envois vers réverbération et écho).
 * @param {BaseAudioContext} ctx @param {AudioNode} sortie @param {ReturnType<typeof normaliser>} d
 */
export function creerCircuit(ctxBrut, sortie, d) {
  /** @type {AudioNode[]} */
  const noeuds = [];
  const ctx = suiveur(ctxBrut, noeuds);
  const total = ctx.createGain();
  total.gain.value = d.gain;
  total.connect(sortie);
  const e = d.effets || {};
  const rv = reverbAlgo(ctxBrut, Math.min(4, e.reverb?.duree ?? 2.5), e.reverb?.clarte ?? 4200, noeuds);
  const reverb = rv.entree;
  const retourReverb = ctx.createGain();
  retourReverb.gain.value = e.reverb?.niveau ?? 0.6;
  rv.sortie.connect(retourReverb).connect(total);
  const delai = ctx.createDelay(2);
  delai.delayTime.value = Math.min(1.9, (e.delai?.temps ?? 0.75) * 60 / d.tempo);
  const retour = ctx.createGain(), coupe = ctx.createBiquadFilter(), sortieDelai = ctx.createGain();
  retour.gain.value = Math.min(0.75, e.delai?.retour ?? 0.35);
  coupe.type = 'lowpass'; coupe.frequency.value = e.delai?.coupe ?? 3000;
  sortieDelai.gain.value = e.delai?.niveau ?? 0.5;
  delai.connect(coupe).connect(retour).connect(delai);
  coupe.connect(sortieDelai).connect(total);
  sortieDelai.connect(reverb);
  /** @type {Record<string, AudioNode>} */
  const entrees = {};
  for (const [nom, inst] of Object.entries(d.instruments)) {
    const g = ctx.createGain();
    g.gain.value = 1;
    let n = /** @type {AudioNode} */ (g);
    let entree = /** @type {AudioNode} */ (g);
    if (inst.type === 'synth' && inst.filtre && !inst.filtre.env && !inst.filtre.suivi) { // filtre fixe partagé
      const f = ctx.createBiquadFilter();
      f.type = inst.filtre.type ?? 'lowpass'; f.frequency.value = inst.filtre.f ?? 2000; f.Q.value = inst.filtre.q ?? 0.7;
      f.connect(g);
      entree = f;
    }
    if (inst.pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = inst.pan; g.connect(p); n = p; }
    n.connect(total);
    if (inst.reverb) { const s = ctx.createGain(); s.gain.value = inst.reverb; n.connect(s).connect(reverb); }
    if (inst.delai) { const s = ctx.createGain(); s.gain.value = inst.delai; n.connect(s).connect(delai); }
    entrees[nom] = entree;
  }
  /** @type {Map<string, AudioBuffer[]>|null} frappes pré-calculées (posées dès qu'elles sont prêtes) */
  const frappes = null;
  const deconnecter = () => { for (const n of noeuds) { try { n.disconnect(); } catch { /* déjà */ } } noeuds.length = 0; };
  return { total, entrees, frappes, deconnecter };
}

/**
 * Programme les notes de la mesure `n` à l'instant `t0` (horloge du contexte). Rend sa durée.
 * @param {BaseAudioContext} ctx @param {ReturnType<typeof creerCircuit>} circuit @param {ReturnType<typeof normaliser>} d
 */
export function programmerMesure(ctx, circuit, d, n, graine, t0) {
  const m = genererMesure(d, n, graine);
  const rnd = hasard(graine ^ (n * 2654435761));
  for (const ev of m.evenements) {
    const inst = d.instruments[ev.instrument];
    const entree = circuit.entrees[ev.instrument];
    if (!inst || !entree) continue;
    try {
      const frappes = circuit.frappes?.get(ev.instrument);
      if (frappes && ev.midi === undefined) jouerFrappe(ctx, entree, frappes[Math.floor(rnd() * frappes.length)], ev, t0 + ev.t);
      else jouerNote(ctx, entree, inst, ev, t0 + ev.t, rnd);
    } catch { /* note impossible : on continue */ }
  }
  return { duree: dureeMesure(d), mesure: m };
}

// ───────── Frappes pré-calculées ─────────
// Les percussions sans hauteur (grosse caisse, caisse claire, charleston, shaker, tambours) sont calculées une fois au
// lancement de l'ambiance (quelques variantes chacune), puis rejouées comme de courts échantillons : deux nœuds par
// frappe au lieu de quatre à six, et aucun filtre à recalculer. C'est le gros des notes d'un groove.

const PERCUSSIONS = ['kick', 'bruit', 'tambour'];
const VARIANTES = 3;

/** Durée utile d'une frappe (s). */
const dureeFrappe = (inst) => Math.min(1.5, inst.type === 'kick' ? (inst.duree ?? 0.35) * 1.5
  : inst.type === 'tambour' ? (inst.duree ?? 0.4) * 1.4 : (inst.duree ?? 0.08) * 2 + 0.25);

/**
 * Calcule les frappes de chaque percussion (hors ligne, à la fréquence du contexte). Rend Map nom → AudioBuffer[].
 * @param {number} frequenceEch @param {ReturnType<typeof normaliser>} d
 */
export async function precalculerFrappes(frequenceEch, d) {
  const liste = Object.entries(d.instruments).filter(([, i]) => PERCUSSIONS.includes(i.type));
  if (!liste.length || typeof OfflineAudioContext === 'undefined') return new Map();
  const cases = [];
  let t = 0;
  for (const [nom, inst] of liste) {
    const n = inst.type === 'tambour' && inst.glisses ? inst.glisses.length : VARIANTES;
    for (let v = 0; v < n; v++) { cases.push({ nom, inst, v, n, t, duree: dureeFrappe(inst) }); t += dureeFrappe(inst) + 0.05; }
  }
  const ctx = new OfflineAudioContext(1, Math.ceil((t + 0.1) * frequenceEch), frequenceEch);
  for (const c of cases) {
    // rnd fixé : la variante v choisit son glissando (tambours) ou sa portion de bruit (les autres)
    const fixe = (c.v + 0.5) / c.n;
    jouerNote(ctx, ctx.destination, c.inst, { vel: 1, dur: c.duree }, c.t + 0.001, () => fixe);
  }
  const rendu = await ctx.startRendering();
  const source = rendu.getChannelData(0);
  /** @type {Map<string, AudioBuffer[]>} */
  const frappes = new Map();
  for (const c of cases) {
    const debut = Math.floor(c.t * frequenceEch), long = Math.ceil(c.duree * frequenceEch);
    const b = new AudioBuffer({ length: long, sampleRate: frequenceEch, numberOfChannels: 1 });
    b.copyToChannel(source.subarray(debut, debut + long), 0);
    if (!frappes.has(c.nom)) frappes.set(c.nom, []);
    /** @type {AudioBuffer[]} */ (frappes.get(c.nom)).push(b);
  }
  return frappes;
}

/** Rejoue une frappe pré-calculée (la vélocité règle le niveau). */
function jouerFrappe(ctx, entree, tampon, ev, t) {
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = tampon;
  g.gain.value = ev.vel ?? 0.7;
  s.connect(g).connect(entree);
  s.start(t);
  liberer(s, g);
}

/** Chaîne de sortie : volume → compresseur → limiteur. Rend { entree, volume }. */
export function chaineMaitre(ctx, destination) {
  const volume = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18; comp.knee.value = 8; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.3;
  const lim = ctx.createDynamicsCompressor();
  lim.threshold.value = -4; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.12;
  const plafond = ctx.createGain();
  plafond.gain.value = 0.8; // marge : le limiteur de WebAudio n'est pas un plafond strict
  // Écrêteur doux final : linéaire jusqu'à 0,6, puis s'arrondit sans jamais dépasser 0,88 (−1,1 dBFS).
  const ecreteur = ctx.createWaveShaper();
  const n = 2048, courbe = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x);
    courbe[i] = Math.sign(x) * (a <= 0.6 ? a : 0.6 + 0.28 * Math.tanh((a - 0.6) / 0.28));
  }
  ecreteur.curve = courbe;
  volume.connect(comp).connect(lim).connect(plafond).connect(ecreteur).connect(destination);
  return { entree: volume, volume };
}

/**
 * Rendu hors ligne d'une ambiance (vérifications, aperçus WAV) : `secondes` de musique, volume plein.
 * @param {any} desc description brute du paquet @returns {Promise<AudioBuffer>}
 */
export async function rendreHorsLigne(desc, secondes = 20, graine = 1, frequenceEch = 44100) {
  const d = normaliser(desc);
  const ctx = new OfflineAudioContext(2, Math.ceil(secondes * frequenceEch), frequenceEch);
  const { entree } = chaineMaitre(ctx, ctx.destination);
  const circuit = creerCircuit(ctx, entree, d);
  circuit.frappes = await precalculerFrappes(frequenceEch, d);
  // Comme en direct : les mesures sont programmées au fil du rendu, 3 s à l'avance (pauses du rendu toutes les secondes).
  let t = 0.05, n = 0;
  const avancer = (maintenant) => { while (t < Math.min(secondes, maintenant + 3)) t += programmerMesure(ctx, circuit, d, n++, graine, t).duree; };
  avancer(0);
  for (let s = 1; s < secondes - 0.5; s++) ctx.suspend(s).then(() => { avancer(s); ctx.resume(); });
  return ctx.startRendering();
}

// ───────────────────────── Ambiance en direct ─────────────────────────

/** Programme une ambiance mesure après mesure, un peu à l'avance (l'horloge WebAudio est exacte ; les minuteurs non). */
class Ambiance {
  /**
   * @param {AudioContext} ctx @param {AudioNode} sortie @param {any} desc @param {number} graine
   * @param {(err: Error) => void} [surErreur] appelée une fois si la programmation échoue (l'ambiance s'arrête)
   */
  constructor(ctx, sortie, desc, graine, surErreur) {
    this.ctx = ctx;
    this.surErreur = surErreur;
    this.d = normaliser(desc);
    this.graine = graine;
    this.circuit = creerCircuit(ctx, sortie, this.d);
    precalculerFrappes(ctx.sampleRate, this.d).then((f) => { this.circuit.frappes = f; }, () => {});
    this.n = 0;
    this.prochaine = ctx.currentTime + 0.12;
    this.minuteur = 0;
    /** @type {string} */ this.section = '';
  }

  demarrer() {
    if (this.minuteur) return; // déjà lancée, ou arrêtée (-1)
    this.prochaine = Math.max(this.prochaine, this.ctx.currentTime + 0.12);
    this.#avancer();
    // Fenêtre cachée : les minuteurs ralentissent à 1 s ; on programme donc 3 s à l'avance.
    this.minuteur = setInterval(() => this.#avancer(), 250);
  }

  #avancer() {
    try {
      let tours = 0;
      while (this.minuteur !== -1 && this.prochaine < this.ctx.currentTime + 3) {
        const { duree, mesure } = programmerMesure(this.ctx, this.circuit, this.d, this.n, this.graine, this.prochaine);
        if (!(duree > 0) || ++tours > 64) throw new Error('Mesure de durée nulle');
        this.section = mesure.section;
        this.prochaine += duree;
        this.n++;
      }
    } catch (err) { // jamais d'exception depuis le minuteur (toutes les 250 ms) : l'ambiance s'arrête et le dit
      this.arreter();
      this.surErreur?.(/** @type {Error} */ (err));
    }
  }

  /** Plus rien n'est programmé ; le circuit est débranché (les notes déjà prévues se taisent avec lui). */
  arreter() {
    clearInterval(this.minuteur);
    this.minuteur = -1;
    this.circuit.deconnecter();
  }
}

// ───────────────────────── Lecteur ─────────────────────────

export const FONDU = 2; // secondes
const ATTENUATION = 0.3; // niveau pendant une alerte ou la voix

/**
 * @typedef {{id: string, titre: string, artiste?: string, url: string, style?: string}} Piste
 * @typedef {'ambiance'|'radio'|'dossier'} Source
 */

/**
 * Le lecteur de FORGE : une source à la fois, fondus de 2 s, atténuation pendant les alertes et la voix.
 * Évènement `change` (EventTarget) à chaque changement d'état : `etat()` dit tout ce qu'affichent les lecteurs.
 */
export class Musique extends EventTarget {
  /** @param {{chargerAmbiance: (univers: string) => Promise<any|null>}} o */
  constructor(o) {
    super();
    this.o = o;
    /** @type {AudioContext|null} */ this.ctx = null;
    /** @type {GainNode|null} */ this.fondu = null;
    /** @type {GainNode|null} */ this.attenuation = null;
    /** @type {GainNode|null} */ this.volumeNoeud = null;
    /** @type {Source} */ this.source = 'ambiance';
    this.univers = 'sobre';
    this.volume = 0.25;
    this.attenuer = true;
    this.lecture = false;
    /** @type {Ambiance|null} */ this.ambiance = null;
    /** @type {HTMLAudioElement|null} */ this.audio = null;
    /** @type {Piste[]} */ this.pistes = [];
    this.index = 0;
    this.titre = '';
    this.artiste = '';
    this.erreur = '';
    this.graine = (Date.now() ^ (Math.random() * 1e9)) >>> 0;
    this.attenuations = 0;
    this.minuteurPause = 0;
    this.minuteurAttenuation = 0;
    this.minuteurVoix = 0;
    this.echecs = 0; // pistes illisibles d'affilée
    this.jeton = 0; // chaque lancement a son numéro : un lancement dépassé ne touche plus à rien
    /** @type {() => Promise<Piste[]>} */ this.fournisseur = async () => [];
  }

  /** Contexte et chaîne créés au premier geste (les navigateurs l'exigent de toute façon). */
  #contexte() {
    if (this.ctx) return this.ctx;
    const AC = globalThis.AudioContext || /** @type {any} */ (globalThis).webkitAudioContext;
    if (!AC) throw new Error('Audio indisponible');
    this.ctx = new AC({ latencyHint: 'playback' });
    const { entree, volume } = chaineMaitre(this.ctx, this.ctx.destination);
    this.volumeNoeud = volume;
    volume.gain.value = this.volume;
    this.attenuation = this.ctx.createGain();
    this.attenuation.connect(entree);
    this.fondu = this.ctx.createGain();
    this.fondu.gain.value = 0;
    this.fondu.connect(this.attenuation);
    return this.ctx;
  }

  etat() {
    return {
      lecture: this.lecture, source: this.source, univers: this.univers, titre: this.titre, artiste: this.artiste,
      erreur: this.erreur, volume: this.volume, pistes: this.pistes.length,
    };
  }

  #signaler() { this.dispatchEvent(new Event('change')); }

  /** @param {{volume?: number, attenuer?: boolean}} o */
  regler({ volume, attenuer } = {}) {
    if (typeof attenuer === 'boolean') this.attenuer = attenuer;
    if (typeof volume === 'number' && Number.isFinite(volume)) {
      this.volume = Math.max(0, Math.min(1, volume));
      if (this.ctx && this.volumeNoeud) this.volumeNoeud.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
      this.#signaler();
    }
  }

  /**
   * Choisit la source (sans lancer la lecture). Si elle jouait, la nouvelle prend la suite après un fondu.
   * @param {Source} source @param {{univers?: string, fournisseur?: () => Promise<Piste[]>}} [o]
   */
  async choisir(source, o = {}) {
    const change = source !== this.source || (!!o.univers && o.univers !== this.univers && source === 'ambiance') || !!o.fournisseur;
    this.source = source;
    if (o.univers) this.univers = o.univers;
    if (o.fournisseur) { this.fournisseur = o.fournisseur; this.pistes = []; this.index = 0; }
    if (!change) return;
    if (this.lecture) {
      const j = ++this.jeton;
      await this.#fonduSortie(0.8);
      if (j !== this.jeton || !this.lecture) return;
      this.#couper();
      await this.#lancer();
    } else {
      this.titre = ''; this.artiste = ''; this.erreur = '';
      this.#signaler();
    }
  }

  /** Lecture (geste de l'utilisateur). */
  async jouer() {
    if (this.lecture) return;
    clearTimeout(this.minuteurPause);
    const ctx = this.#contexte();
    this.lecture = true;
    this.erreur = '';
    this.#signaler();
    if (ctx.state !== 'running') await ctx.resume().catch(() => {});
    this.#couper(); // une pause en cours de fondu : on repart proprement
    await this.#lancer();
  }

  /** Pause : fondu de 2 s, puis plus rien n'est programmé et le contexte est suspendu. */
  pause() {
    if (!this.lecture) return;
    this.lecture = false;
    this.jeton++;
    this.#signaler();
    this.#fonduSortie(FONDU);
    clearTimeout(this.minuteurPause);
    this.minuteurPause = window.setTimeout(() => {
      if (this.lecture) return;
      this.#couper();
      this.ctx?.suspend().catch(() => {});
    }, FONDU * 1000 + 100);
  }

  basculer() { if (this.lecture) { this.pause(); return Promise.resolve(); } return this.jouer(); }

  /** Morceau suivant (radio, dossier) ; ambiance : nouvelle variation (autre graine). */
  async suivante() {
    if (this.source === 'ambiance') this.graine = (Math.imul(this.graine, 1103515245) + 12345) >>> 0;
    else this.index++;
    if (!this.lecture) { await this.jouer(); return; }
    const j = ++this.jeton;
    await this.#fonduSortie(0.6);
    if (j !== this.jeton || !this.lecture) return;
    this.#couper();
    await this.#lancer();
  }

  async #lancer() {
    const ctx = this.#contexte();
    const j = ++this.jeton;
    try {
      if (this.source === 'ambiance') {
        const desc = await this.o.chargerAmbiance(this.univers);
        if (j !== this.jeton || !this.lecture) return;
        if (!desc) { this.titre = 'Silence (cet univers n’a pas d’ambiance)'; this.artiste = ''; this.#signaler(); return; }
        this.ambiance = new Ambiance(ctx, /** @type {GainNode} */ (this.fondu), desc, this.graine, (err) => {
          console.warn(`Ambiance de « ${this.univers} » arrêtée :`, err);
          this.erreur = 'Ambiance illisible';
          this.lecture = false;
          this.#signaler();
        });
        this.ambiance.demarrer();
        this.titre = desc.titre || `Ambiance ${this.univers}`;
        this.artiste = ''; // composée en direct par FORGE (dit par la source : « Ambiance … »)
      } else {
        if (!this.pistes.length) { this.pistes = melangerPistes(await this.fournisseur(), this.graine); this.index = 0; }
        if (j !== this.jeton || !this.lecture) return;
        if (!this.pistes.length) {
          this.erreur = this.source === 'dossier' ? 'Aucun fichier audio dans votre dossier' : 'Aucune piste pour ce style';
          this.titre = ''; this.artiste = '';
          this.lecture = false;
          this.#signaler();
          return;
        }
        const n = this.pistes.length;
        const p = this.pistes[((this.index % n) + n) % n];
        const audio = this.#audio();
        audio.src = p.url;
        this.titre = p.titre; this.artiste = p.artiste ?? '';
        this.#signaler();
        try { await audio.play(); } catch (err) {
          if (j !== this.jeton || !this.lecture) return;
          if (/** @type {any} */ (err)?.name === 'NotAllowedError') throw err; // pas de geste : on s'arrête
          if (!a2ErreurEnCours(audio)) this.#pisteEnEchec(); // sinon l'évènement « error » s'en charge
          return;
        }
        if (j !== this.jeton || !this.lecture) return;
      }
      this.erreur = '';
      this.#fonduEntree();
    } catch {
      if (j !== this.jeton) return;
      this.erreur = 'Lecture impossible';
      this.lecture = false;
    }
    this.#signaler();
  }

  #audio() {
    if (this.audio) return this.audio;
    const a = new Audio();
    a.preload = 'auto';
    a.addEventListener('ended', () => { if (this.lecture) { this.index++; this.#couper(); this.#lancer(); } });
    a.addEventListener('playing', () => { this.echecs = 0; });
    a.addEventListener('error', () => { if (this.lecture && a.getAttribute('src')) this.#pisteEnEchec(); });
    const ctx = this.#contexte();
    ctx.createMediaElementSource(a).connect(/** @type {GainNode} */ (this.fondu));
    this.audio = a;
    return a;
  }

  /**
   * Une piste ne se lit pas (disque débranché, fichier disparu, format inconnu) : on passe à la suivante, mais après
   * autant d'échecs d'affilée qu'il y a de pistes, on s'arrête en le disant, et la liste sera relue au prochain Play.
   */
  #pisteEnEchec() {
    this.echecs++;
    this.index++;
    if (this.echecs >= Math.max(1, this.pistes.length)) {
      this.erreur = this.source === 'dossier' ? 'Aucun morceau lisible dans votre dossier' : 'Aucune piste lisible';
      this.lecture = false;
      this.echecs = 0;
      this.pistes = [];
      this.jeton++;
      this.#couper();
      this.#signaler();
      return;
    }
    this.erreur = 'Piste illisible, la suivante…';
    this.#signaler();
    this.#couper();
    this.#lancer();
  }

  #fonduEntree() {
    const ctx = /** @type {AudioContext} */ (this.ctx), g = /** @type {GainNode} */ (this.fondu).gain;
    g.cancelScheduledValues(ctx.currentTime);
    g.setValueAtTime(g.value, ctx.currentTime);
    g.linearRampToValueAtTime(1, ctx.currentTime + FONDU);
  }

  /** @param {number} duree @returns {Promise<void>} */
  #fonduSortie(duree) {
    if (!this.ctx || !this.fondu) return Promise.resolve();
    const ctx = this.ctx, g = this.fondu.gain;
    g.cancelScheduledValues(ctx.currentTime);
    g.setValueAtTime(g.value, ctx.currentTime);
    g.linearRampToValueAtTime(0, ctx.currentTime + duree);
    return new Promise((ok) => setTimeout(ok, duree * 1000));
  }

  #couper() {
    this.ambiance?.arreter();
    this.ambiance = null;
    if (this.audio && this.audio.getAttribute('src')) { this.audio.pause(); this.audio.removeAttribute('src'); this.audio.load(); }
  }

  /**
   * Baisse la musique le temps d'une alerte ou d'une phrase de la voix (si l'option est cochée).
   * `duree` (s) : remonte seule après ce délai ; sinon, attend `remonter()`.
   */
  baisser(duree = 0) {
    if (!this.attenuer || !this.ctx || !this.attenuation || !this.lecture) return;
    const g = this.attenuation.gain, t = this.ctx.currentTime;
    if (!duree) { // voix : si sa fin ne nous parvient jamais, on remonte quand même après 30 s
      this.attenuations++;
      clearTimeout(this.minuteurVoix);
      this.minuteurVoix = window.setTimeout(() => { this.attenuations = 0; this.remonter(true); }, 30000);
    }
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(ATTENUATION, t + 0.25);
    clearTimeout(this.minuteurAttenuation);
    if (duree) this.minuteurAttenuation = window.setTimeout(() => this.remonter(true), duree * 1000);
  }

  /** @param {boolean} [fin] la fin d'une alerte minutée (ne décompte pas une voix en cours) */
  remonter(fin = false) {
    if (!this.ctx || !this.attenuation) return;
    if (!fin) this.attenuations = Math.max(0, this.attenuations - 1);
    if (this.attenuations > 0) return;
    clearTimeout(this.minuteurVoix);
    const g = this.attenuation.gain, t = this.ctx.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(1, t + 1.5);
  }

  /** Tout arrêter (page quittée). */
  fermer() {
    this.lecture = false;
    this.jeton++;
    clearTimeout(this.minuteurPause);
    clearTimeout(this.minuteurAttenuation);
    clearTimeout(this.minuteurVoix);
    this.#couper();
    this.audio = null;
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.fondu = this.attenuation = this.volumeNoeud = null;
  }
}

/** L'élément audio a déjà signalé son erreur (évènement « error » parti ou à venir) ? */
function a2ErreurEnCours(audio) { return !!audio.error; }

/** Ordre de lecture mélangé (même graine, même ordre). @template T @param {T[]} l @param {number} graine @returns {T[]} */
export function melangerPistes(l, graine) {
  const a = l.slice();
  const r = hasard(graine);
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
