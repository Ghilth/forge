// Sons de l'univers « Station spatiale » : bips doux, sinusoïdes calmes. Synthétisés par le moteur commun (page/sons.js).
// Format : docs/univers.md — la fonction reçoit les briques du moteur et rend la palette (un son = (contexte, instant)).
export default function sons({ note, arpege }) {
  return {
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
  };
}
