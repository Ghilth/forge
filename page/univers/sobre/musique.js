// Sobre — quelques accords de piano électrique, très doux, façon lo-fi (fa majeur, 70 bpm, léger balancement).
// Rien ne s'entend tant que l'on n'a pas lancé la musique soi-même.
export default {
  titre: 'Touches feutrées',
  tempo: 70,
  swing: 0.12,
  tonique: 'F2',
  mode: 'ionien',
  progressions: [[4, 3, 2, 1], [1, 6, 2, 5], [2, 5, 1, 1], [4, 5, 3, 6]],
  instruments: {
    touches: { type: 'cloche', rapport: 1, indice: 0.7, indiceFin: 0.2, decroissance: 3.2, gain: 0.075, reverb: 0.35, pan: -0.1 },
    basse: { type: 'synth', ondes: ['sine', 'triangle'], gain: 0.13, env: { a: 0.01, d: 0.6, s: 0.5, r: 0.4 }, filtre: { type: 'lowpass', f: 400 } },
    aigu: { type: 'cloche', rapport: 1, indice: 0.5, decroissance: 2.5, gain: 0.04, reverb: 0.5, delai: 0.25, pan: 0.2 },
    souffle: { type: 'nappe', bruit: 'craquement', filtre: { type: 'bandpass', f: 2500, q: 0.4 }, gain: 0.03, attaque: 2 },
  },
  couches: {
    touches: { type: 'accords', instrument: 'touches', motifs: ['x-------------..', 'x-------..x-----', 'x------------x--'], notes: 4, centre: 'A3', egrene: 0.018, vel: 0.65, legato: 1 },
    basse: { type: 'basse', instrument: 'basse', motifs: ['1-------....5---', '1-------..1.5---', '1-----------....'], centre: 'F2', vel: 0.7 },
    aigu: { type: 'melodie', instrument: 'aigu', densite: 0.16, mesures: 2, centre: 'C5', vel: 0.55 },
    souffle: { type: 'nappe', instrument: 'souffle' },
  },
  sections: [
    { nom: 'Seul', mesures: 8, couches: ['touches'] },
    { nom: 'Ensemble', mesures: 16, couches: ['touches', 'basse'], facultatives: ['aigu', 'souffle'] },
    { nom: 'Détour', mesures: 16, couches: ['touches', 'basse', 'aigu'], facultatives: ['souffle'] },
  ],
  effets: { reverb: { duree: 2.2, niveau: 0.5 }, delai: { temps: 0.75, retour: 0.3, niveau: 0.35 } },
  gain: 1.1,
};
