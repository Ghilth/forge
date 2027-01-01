// Sons de l'univers « Forge médiévale » : marteau sur l'enclume (choc métallique aux partiels inharmoniques),
// souffle du soufflet (bruit filtré qui monte et retombe), cloche pour la fin. Synthétisés par le moteur commun
// (page/sons.js), aucun fichier. Format : docs/univers.md.
export default function sons({ note, bruit }) {
  /** Coup de marteau : choc bref + partiels métalliques qui sonnent un instant. */
  const enclume = (c, t, base = 880, gain = 0.06) => {
    bruit(c, t, { dur: 0.03, gain: gain * 0.9, f: 2500, type: 'bandpass' });
    [1, 2.76, 5.4, 8.93].forEach((m, i) => note(c, t, { f: base * m, type: 'sine', dur: 0.5 / (i + 1) + 0.08, gain: gain / (i + 1.4), attaque: 0.002 }));
  };
  /** Soufflet : souffle grave qui enfle. */
  const soufflet = (c, t, dur = 0.45, gain = 0.05) => {
    bruit(c, t, { dur, gain, f: 500, type: 'lowpass' });
    bruit(c, t + dur * 0.35, { dur: dur * 0.7, gain: gain * 0.7, f: 900, type: 'bandpass' });
  };
  /** Cloche : partiels de cloche (1, 2, 2.4, 3, 4.2), longue extinction. */
  const cloche = (c, t, f, gain = 0.05) => {
    [[1, 1], [2, 0.6], [2.4, 0.45], [3, 0.3], [4.2, 0.2]].forEach(([m, a]) => note(c, t, { f: f * m, type: 'sine', dur: 0.9 * a + 0.3, gain: gain * a, attaque: 0.003 }));
  };
  return {
    clic: (c, t) => enclume(c, t, 1600, 0.018),
    verrou: (c, t) => enclume(c, t, 1200, 0.03),
    debut: (c, t) => { soufflet(c, t); enclume(c, t + 0.42, 760, 0.05); },
    fin: (c, t) => cloche(c, t, 523.3, 0.045),
    succes: (c, t) => { enclume(c, t, 880, 0.05); enclume(c, t + 0.16, 880, 0.04); cloche(c, t + 0.34, 659.3, 0.05); },
    alerte: (c, t) => { cloche(c, t, 440, 0.04); cloche(c, t + 0.28, 440, 0.035); },
    alerteForte: (c, t) => [0, 0.22, 0.44].forEach((d) => enclume(c, t + d, 330, 0.07)),
    microOn: (c, t) => enclume(c, t, 1400, 0.025),
    microOff: (c, t) => enclume(c, t, 1050, 0.025),
    erreur: (c, t) => { enclume(c, t, 260, 0.06); note(c, t + 0.05, { f: 220, f2: 130, type: 'triangle', dur: 0.4, gain: 0.04 }); },
    confirmation: (c, t) => cloche(c, t, 784, 0.035),
    refus: (c, t) => enclume(c, t, 420, 0.04),
  };
}
