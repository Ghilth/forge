// Sons de l'univers « Synthwave années 80 » : arpèges de synthé analogique (dents de scie filtrées, légèrement
// désaccordées), laser rétro pour le clic. Synthétisés par le moteur commun (page/sons.js), aucun fichier.
// Format : docs/univers.md.
export default function sons({ note, arpege }) {
  /** Note de synthé : deux dents de scie désaccordées dans un passe-bas. */
  const synthe = (c, t, f, { dur = 0.16, gain = 0.035, filtre = 2400 } = {}) => {
    note(c, t, { f, type: 'sawtooth', dur, gain, filtre: { f: filtre }, q: 3, detune: -7 });
    note(c, t, { f, type: 'sawtooth', dur, gain: gain * 0.8, filtre: { f: filtre }, q: 3, detune: 7 });
  };
  const arp = (c, t, freqs, pas, o) => freqs.forEach((f, i) => synthe(c, t + i * pas, f, o));
  return {
    clic: (c, t) => note(c, t, { f: 2200, f2: 380, type: 'square', dur: 0.06, gain: 0.02, filtre: { f: 3000 } }), // laser
    verrou: (c, t) => note(c, t, { f: 600, f2: 1800, type: 'square', dur: 0.08, gain: 0.025, filtre: { f: 3500 } }),
    debut: (c, t) => arp(c, t, [220, 277.2, 329.6, 440], 0.06, { dur: 0.14 }),
    fin: (c, t) => arp(c, t, [659.3, 523.3], 0.09, { dur: 0.24 }),
    succes: (c, t) => { arp(c, t, [440, 554.4, 659.3, 880], 0.07, { dur: 0.2 }); synthe(c, t + 0.3, 1108.7, { dur: 0.5, gain: 0.03, filtre: 3200 }); },
    alerte: (c, t) => [0, 0.2].forEach((d) => synthe(c, t + d, 349.2, { dur: 0.14, gain: 0.04, filtre: 1600 })),
    alerteForte: (c, t) => [0, 0.18, 0.36].forEach((d) => note(c, t + d, { f: 196, f2: 165, type: 'sawtooth', dur: 0.16, gain: 0.06, filtre: { f: 1000 } })),
    microOn: (c, t) => note(c, t, { f: 800, f2: 1600, type: 'square', dur: 0.06, gain: 0.025, filtre: { f: 3000 } }),
    microOff: (c, t) => note(c, t, { f: 1600, f2: 800, type: 'square', dur: 0.06, gain: 0.025, filtre: { f: 3000 } }),
    erreur: (c, t) => note(c, t, { f: 440, f2: 110, type: 'sawtooth', dur: 0.45, gain: 0.05, filtre: { f: 1400 } }),
    confirmation: (c, t) => arpege(c, t, [880, 1318.5], 0.06, { type: 'square', dur: 0.08, gain: 0.025, filtre: { f: 3000 } }),
    refus: (c, t) => synthe(c, t, 196, { dur: 0.16, gain: 0.04, filtre: 1000 }),
  };
}
