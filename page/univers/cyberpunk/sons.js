// Sons de l'univers « Cyberpunk néon » : granuleux, ondes carrées saturées et souffle. Synthétisés par le moteur commun (page/sons.js).
// Format : docs/univers.md — la fonction reçoit les briques du moteur et rend la palette (un son = (contexte, instant)).
export default function sons({ note, bruit, arpege }) {
  return {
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
  };
}
