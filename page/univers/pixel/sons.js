// Sons de l'univers « Jeu vidéo pixel 8-bit » : bips d'ondes carrées façon puce sonore, pièce ramassée pour la fin,
// « power-down » pour l'erreur. Synthétisés par le moteur commun (page/sons.js), aucun fichier. Format : docs/univers.md.
export default function sons({ note, bruit }) {
  const bip = (c, t, f, dur = 0.06, gain = 0.03, f2) => note(c, t, { f, f2, type: 'square', dur, gain, attaque: 0.002 });
  const suite = (c, t, freqs, pas, dur, gain) => freqs.forEach((f, i) => bip(c, t + i * pas, f, dur, gain));
  return {
    clic: (c, t) => bip(c, t, 1318.5, 0.03, 0.02),
    verrou: (c, t) => suite(c, t, [987.8, 1318.5], 0.04, 0.05, 0.025),
    debut: (c, t) => suite(c, t, [523.3, 659.3, 784, 1046.5], 0.05, 0.06, 0.03),
    fin: (c, t) => { bip(c, t, 987.8, 0.07, 0.03); bip(c, t + 0.07, 1318.5, 0.35, 0.03); }, // pièce
    succes: (c, t) => { suite(c, t, [523.3, 659.3, 784, 1046.5, 784, 1046.5], 0.07, 0.08, 0.03); bip(c, t + 0.45, 1568, 0.3, 0.025); }, // niveau gagné
    alerte: (c, t) => suite(c, t, [880, 0, 880], 0.1, 0.08, 0.03),
    alerteForte: (c, t) => [0, 0.16, 0.32].forEach((d) => bip(c, t + d, 220, 0.12, 0.045)),
    microOn: (c, t) => bip(c, t, 1760, 0.04, 0.02),
    microOff: (c, t) => bip(c, t, 1174.7, 0.04, 0.02),
    erreur: (c, t) => { bip(c, t, 784, 0.5, 0.035, 98); bruit(c, t + 0.35, { dur: 0.15, gain: 0.02, f: 600, type: 'lowpass' }); }, // power-down
    confirmation: (c, t) => suite(c, t, [1046.5, 1568], 0.05, 0.06, 0.025),
    refus: (c, t) => suite(c, t, [392, 261.6], 0.07, 0.08, 0.03),
  };
}
