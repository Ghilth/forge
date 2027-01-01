// Hologramme HUD — nappes sombres de synthétiseur et pouls doux du réacteur (ré éolien, 84 bpm).
// Format : docs/univers.md, section « musique.js ».
export default {
  titre: 'Nappes du réacteur',
  tempo: 84,
  tonique: 'D2',
  mode: 'eolien',
  progressions: [[1, 6, 3, 7], [1, 4, 6, 5], [6, 7, 1, 1], [1, 7, 6, 7]],
  accordParMesures: 2,
  instruments: {
    nappe: { type: 'synth', ondes: ['sawtooth', 'sawtooth', 'triangle'], desaccord: 9, gain: 0.11,
      env: { a: 1.8, d: 1, s: 0.85, r: 2.8 }, filtre: { type: 'lowpass', f: 700, q: 0.8 }, reverb: 0.55 },
    pouls: { type: 'synth', ondes: ['triangle'], gain: 0.16, env: { a: 0.005, d: 0.18, s: 0, r: 0.12 },
      filtre: { type: 'lowpass', f: 300, env: 900, duree: 0.15, q: 3 }, delai: 0.18 },
    sub: { type: 'kick', f: 44, depart: 95, chute: 0.09, duree: 0.45, gain: 0.32 },
    arpege: { type: 'synth', ondes: ['square'], gain: 0.05, env: { a: 0.004, d: 0.12, s: 0.2, r: 0.2 },
      filtre: { type: 'lowpass', f: 1400, env: 1500, duree: 0.1 }, delai: 0.4, reverb: 0.3, pan: 0.25 },
    eclat: { type: 'cloche', rapport: 3.5, indice: 1.4, decroissance: 3.5, gain: 0.05, reverb: 0.7, delai: 0.3, pan: -0.3 },
    souffle: { type: 'nappe', bruit: 'rose', filtre: { type: 'bandpass', f: 500, q: 0.6 }, lfo: { f: 0.05, prof: 250 }, gain: 0.05, attaque: 2 },
  },
  couches: {
    nappe: { type: 'accords', instrument: 'nappe', motif: 'x' + '-'.repeat(31), notes: 4, centre: 'D4', vel: 0.75, legato: 1.05, chaque: 2 },
    pouls: { type: 'ostinato', instrument: 'pouls', motifs: ['1.1.1.1.1.1.1.1.', '1.1.1.1.1.1.5.1.', '1.1.8.1.1.1.1.5.'], centre: 'D2', vel: 0.8, flou: 0.18 },
    sub: { type: 'rythme', instrument: 'sub', motifs: ['X.......X.......', 'X.......X.....x.'], vel: 0.9 },
    arpege: { type: 'arpege', instrument: 'arpege', motif: '..x...x...x.x...', ordre: 'hasard', octaves: 2, centre: 'A4', proba: 0.75, vel: 0.7 },
    eclat: { type: 'ponctuel', instrument: 'eclat', proba: 0.025, grille: 4, centre: 'D5', etendue: 7, duree: 3, gamme: 'pentaMineure' },
    souffle: { type: 'nappe', instrument: 'souffle', vel: 0.7 },
  },
  sections: [
    { nom: 'Allumage', mesures: 8, couches: ['nappe', 'souffle'], facultatives: ['eclat'] },
    { nom: 'Veille', mesures: 16, couches: ['nappe', 'pouls', 'souffle'], facultatives: ['eclat', 'sub'] },
    { nom: 'Patrouille', mesures: 16, couches: ['nappe', 'pouls', 'sub', 'arpege', 'souffle'], facultatives: ['eclat'] },
    { nom: 'Dérive', mesures: 8, couches: ['nappe', 'souffle', 'eclat'], facultatives: ['arpege'] },
    { nom: 'Retour', mesures: 16, couches: ['nappe', 'pouls', 'sub', 'souffle'], facultatives: ['arpege', 'eclat'] },
  ],
  effets: { reverb: { duree: 2.4, niveau: 0.7 }, delai: { temps: 0.75, retour: 0.4, niveau: 0.5, coupe: 2200 } },
  gain: 1,
};
