// Sons de l'univers « Steampunk » : cliquet (petits chocs métalliques en série), sifflement de vapeur (souffle aigu
// filtré), cloche de laiton pour la fin. Synthétisés par le moteur commun (page/sons.js). Format : docs/univers.md.
export default function sons({ note, bruit }) {
  /** Cliquet : n petits chocs secs. */
  const cliquet = (c, t, n = 3, gain = 0.02) => {
    for (let i = 0; i < n; i++) {
      bruit(c, t + i * 0.045, { dur: 0.012, gain, f: 4200, type: 'bandpass' });
      note(c, t + i * 0.045, { f: 2400, type: 'square', dur: 0.015, gain: gain * 0.25, filtre: { f: 3000, type: 'lowpass' } });
    }
  };
  /** Vapeur : souffle aigu qui retombe. */
  const vapeur = (c, t, dur = 0.4, gain = 0.03) => {
    bruit(c, t, { dur, gain, f: 5200, type: 'highpass' });
    bruit(c, t + 0.05, { dur: dur * 0.8, gain: gain * 0.6, f: 2500, type: 'bandpass' });
  };
  /** Cloche de laiton : partiels de cloche, extinction moyenne. */
  const cloche = (c, t, f, gain = 0.04) => {
    [[1, 1], [2.02, 0.5], [2.74, 0.35], [4.1, 0.18]].forEach(([m, a]) => note(c, t, { f: f * m, type: 'sine', dur: 0.8 * a + 0.25, gain: gain * a, attaque: 0.003 }));
  };
  return {
    clic: (c, t) => cliquet(c, t, 1, 0.014),
    verrou: (c, t) => cliquet(c, t, 2, 0.016),
    debut: (c, t) => { vapeur(c, t, 0.3, 0.022); cliquet(c, t + 0.25, 3, 0.016); },
    fin: (c, t) => cloche(c, t, 659.3, 0.035),
    succes: (c, t) => { vapeur(c, t, 0.35, 0.025); cloche(c, t + 0.2, 784, 0.04); },
    alerte: (c, t) => { cloche(c, t, 523.3, 0.03); cloche(c, t + 0.26, 523.3, 0.026); },
    alerteForte: (c, t) => { vapeur(c, t, 0.5, 0.04); [0.1, 0.32, 0.54].forEach((d) => note(c, t + d, { f: 392, type: 'triangle', dur: 0.18, gain: 0.04 })); },
    microOn: (c, t) => cliquet(c, t, 2, 0.016),
    microOff: (c, t) => cliquet(c, t, 1, 0.016),
    erreur: (c, t) => { vapeur(c, t, 0.3, 0.03); note(c, t + 0.05, { f: 220, f2: 140, type: 'triangle', dur: 0.4, gain: 0.04 }); },
    confirmation: (c, t) => cloche(c, t, 1046.5, 0.022),
    refus: (c, t) => cliquet(c, t, 2, 0.02),
  };
}
