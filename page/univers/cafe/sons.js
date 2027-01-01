// Sons de l'univers « Café lofi » : craquement de vinyle très bref au clic, tintement de tasse (deux partiels aigus,
// courts), accord doux et chaud pour la fin. Aucune boucle de pluie (la musique viendra plus tard). Synthétisés par
// le moteur commun (page/sons.js). Format : docs/univers.md.
export default function sons({ note, bruit, arpege }) {
  /** Craquement de vinyle : un grain de bruit de quelques millisecondes. */
  const craque = (c, t, gain = 0.02) => bruit(c, t, { dur: 0.008, gain, f: 3500, type: 'highpass' });
  /** Tintement de tasse en céramique. */
  const tinte = (c, t, f = 2350, gain = 0.03) => {
    note(c, t, { f, type: 'sine', dur: 0.28, gain, attaque: 0.002 });
    note(c, t, { f: f * 1.51, type: 'sine', dur: 0.18, gain: gain * 0.5, attaque: 0.002 });
  };
  /** Accord chaud, doux (sinusoïdes filtrées, comme un piano électrique lointain). */
  const accord = (c, t, freqs, gain = 0.022) => arpege(c, t, freqs, 0.06, { type: 'triangle', dur: 0.55, gain, attaque: 0.02, filtre: { f: 1400, type: 'lowpass' } });
  return {
    clic: (c, t) => craque(c, t, 0.018),
    verrou: (c, t) => craque(c, t, 0.022),
    debut: (c, t) => accord(c, t, [349.2, 440, 523.3], 0.018),
    fin: (c, t) => tinte(c, t, 2350, 0.028),
    succes: (c, t) => { tinte(c, t, 2350, 0.026); tinte(c, t + 0.12, 2640, 0.022); accord(c, t + 0.2, [392, 493.9, 587.3, 740], 0.02); },
    alerte: (c, t) => accord(c, t, [523.3, 440], 0.026),
    alerteForte: (c, t) => [0, 0.24, 0.48].forEach((d) => note(c, t + d, { f: 392, type: 'triangle', dur: 0.2, gain: 0.04, filtre: { f: 1200, type: 'lowpass' } })),
    microOn: (c, t) => tinte(c, t, 2800, 0.016),
    microOff: (c, t) => tinte(c, t, 2100, 0.016),
    erreur: (c, t) => accord(c, t, [311.1, 261.6], 0.03),
    confirmation: (c, t) => tinte(c, t, 2640, 0.02),
    refus: (c, t) => craque(c, t, 0.03),
  };
}
