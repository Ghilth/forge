// Sons de l'univers « Jardin zen » : goutte d'eau (sinusoïde qui remonte vite), bloc de bois (choc court, filtré),
// bol chantant (partiels inharmoniques qui s'éteignent lentement). Synthétisés par le moteur commun (page/sons.js).
// Format : docs/univers.md.
export default function sons({ note, bruit }) {
  /** Goutte qui tombe dans l'eau : un « plic » qui remonte. */
  const goutte = (c, t, f = 900, gain = 0.035) => note(c, t, { f, f2: f * 2.1, dur: 0.09, gain, attaque: 0.002 });
  /** Bloc de bois (mokugyo) : choc sec et creux. */
  const bois = (c, t, f = 720, gain = 0.03) => {
    note(c, t, { f, type: 'triangle', dur: 0.07, gain, attaque: 0.001, filtre: { f: 1800, type: 'lowpass' } });
    bruit(c, t, { dur: 0.012, gain: gain * 0.5, f: 1400, type: 'bandpass' });
  };
  /** Bol chantant : fondamentale et partiels inharmoniques, attaque douce. */
  const bol = (c, t, f = 392, gain = 0.03) => {
    [[1, 1], [2.71, 0.45], [5.15, 0.2]].forEach(([m, a]) => note(c, t, { f: f * m, type: 'sine', dur: 0.9 * a + 0.3, gain: gain * a, attaque: 0.02, detune: m === 1 ? 4 : 0 }));
  };
  return {
    clic: (c, t) => bois(c, t, 980, 0.014),
    verrou: (c, t) => goutte(c, t, 1100, 0.018),
    debut: (c, t) => goutte(c, t, 820, 0.03),
    fin: (c, t) => bol(c, t, 392, 0.028),
    succes: (c, t) => { goutte(c, t, 900, 0.025); bol(c, t + 0.12, 523.3, 0.03); },
    alerte: (c, t) => { bois(c, t, 640, 0.03); bois(c, t + 0.22, 640, 0.026); },
    alerteForte: (c, t) => [0, 0.2, 0.4].forEach((d) => bois(c, t + d, 480, 0.045)),
    microOn: (c, t) => goutte(c, t, 1000, 0.022),
    microOff: (c, t) => goutte(c, t, 760, 0.02),
    erreur: (c, t) => { bois(c, t, 360, 0.04); note(c, t + 0.06, { f: 260, f2: 200, type: 'sine', dur: 0.35, gain: 0.025 }); },
    confirmation: (c, t) => bois(c, t, 860, 0.022),
    refus: (c, t) => bois(c, t, 520, 0.022),
  };
}
