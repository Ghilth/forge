// Sons de l'univers « Hologramme HUD » : synthé net, aigu et propre. Synthétisés par le moteur commun (page/sons.js).
// Format : docs/univers.md — la fonction reçoit les briques du moteur et rend la palette (un son = (contexte, instant)).
export default function sons({ note, arpege }) {
  return {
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
  };
}
