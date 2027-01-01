// Sons de l'univers « Afrofuturisme béninois » : frappes de percussion dont la hauteur glisse (façon tambour qui
// parle), et un carillon boisé de marimba pour la fin. Synthétisés par le moteur commun (page/sons.js), aucun fichier.
// Format : docs/univers.md.
export default function sons({ note, bruit }) {
  /** Frappe de tambour : peau (glissando vers le bas ou le haut) + petit choc de la main. */
  const tambour = (c, t, f, f2, gain = 0.07, dur = 0.22) => {
    note(c, t, { f, f2, type: 'sine', dur, gain, attaque: 0.004 });
    note(c, t, { f: f * 2.01, f2: f2 * 2.01, type: 'triangle', dur: dur * 0.5, gain: gain * 0.25, attaque: 0.003 });
    bruit(c, t, { dur: 0.025, gain: gain * 0.4, f: 1800, type: 'bandpass' });
  };
  /** Lame de marimba : fondamentale boisée + harmonique à 4× qui s'éteint vite. */
  const lame = (c, t, f, gain = 0.06) => {
    note(c, t, { f, type: 'sine', dur: 0.5, gain, attaque: 0.003 });
    note(c, t, { f: f * 3.93, type: 'sine', dur: 0.09, gain: gain * 0.35, attaque: 0.002 });
  };
  return {
    clic: (c, t) => tambour(c, t, 420, 360, 0.03, 0.07),
    verrou: (c, t) => { tambour(c, t, 300, 380, 0.04, 0.12); },
    debut: (c, t) => { tambour(c, t, 180, 120); tambour(c, t + 0.14, 220, 300); tambour(c, t + 0.28, 260, 190, 0.06); },
    fin: (c, t) => { lame(c, t, 587.3); lame(c, t + 0.12, 784); },
    succes: (c, t) => { lame(c, t, 523.3); lame(c, t + 0.1, 659.3); lame(c, t + 0.2, 784); lame(c, t + 0.34, 1046.5, 0.05); },
    alerte: (c, t) => { tambour(c, t, 260, 330, 0.06, 0.16); tambour(c, t + 0.2, 260, 330, 0.06, 0.16); },
    alerteForte: (c, t) => [0, 0.17, 0.34].forEach((d) => tambour(c, t + d, 150, 95, 0.08, 0.2)),
    microOn: (c, t) => tambour(c, t, 380, 520, 0.035, 0.08),
    microOff: (c, t) => tambour(c, t, 520, 380, 0.035, 0.08),
    erreur: (c, t) => { tambour(c, t, 200, 110, 0.07, 0.35); tambour(c, t + 0.18, 160, 80, 0.06, 0.4); },
    confirmation: (c, t) => { lame(c, t, 880, 0.045); lame(c, t + 0.08, 1174.7, 0.04); },
    refus: (c, t) => tambour(c, t, 240, 170, 0.05, 0.16),
  };
}
