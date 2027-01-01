// Sons de l'univers « Abysses océaniques » : ping de sonar (sinusoïde pure, écho plus faible), bulles qui éclatent
// (glissando bref vers l'aigu), chant grave de baleine pour la fin (très discret). Synthétisés par le moteur commun
// (page/sons.js). Format : docs/univers.md.
export default function sons({ note }) {
  /** Ping de sonar et son écho. */
  const ping = (c, t, f = 1180, gain = 0.035) => {
    note(c, t, { f, type: 'sine', dur: 0.55, gain, attaque: 0.004 });
    note(c, t + 0.22, { f, type: 'sine', dur: 0.35, gain: gain * 0.3, attaque: 0.004 });
  };
  /** Bulle : un « bloup » qui monte. */
  const bulle = (c, t, f = 320, gain = 0.03) => note(c, t, { f, f2: f * 2.6, type: 'sine', dur: 0.07, gain, attaque: 0.003 });
  /** Chant de baleine : glissement grave, lent. */
  const baleine = (c, t, gain = 0.03) => {
    note(c, t, { f: 196, f2: 262, type: 'sine', dur: 0.35, gain, attaque: 0.08 });
    note(c, t + 0.28, { f: 262, f2: 174, type: 'sine', dur: 0.5, gain: gain * 0.9, attaque: 0.06 });
  };
  return {
    clic: (c, t) => bulle(c, t, 480, 0.014),
    verrou: (c, t) => ping(c, t, 1400, 0.016),
    debut: (c, t) => { bulle(c, t, 300, 0.025); bulle(c, t + 0.09, 380, 0.02); },
    fin: (c, t) => baleine(c, t, 0.028),
    succes: (c, t) => { ping(c, t, 1180, 0.03); baleine(c, t + 0.18, 0.025); },
    alerte: (c, t) => { ping(c, t, 880, 0.035); },
    alerteForte: (c, t) => [0, 0.3, 0.6].forEach((d) => note(c, t + d, { f: 440, f2: 330, type: 'triangle', dur: 0.24, gain: 0.04 })),
    microOn: (c, t) => bulle(c, t, 420, 0.022),
    microOff: (c, t) => bulle(c, t, 300, 0.02),
    erreur: (c, t) => note(c, t, { f: 220, f2: 140, type: 'sine', dur: 0.45, gain: 0.04 }),
    confirmation: (c, t) => ping(c, t, 1320, 0.022),
    refus: (c, t) => bulle(c, t, 220, 0.025),
  };
}
