// Sons de l'univers « Terminal rétro » : tics de téléscripteur, ondes carrées filtrées. Synthétisés par le moteur commun (page/sons.js).
// Format : docs/univers.md — la fonction reçoit les briques du moteur et rend la palette (un son = (contexte, instant)).
export default function sons({ note, bruit }) {
  return {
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
  };
}
