// @ts-check
// Musique générée de FORGE — partie pure (testée dans Node, aucune API du navigateur).
//
// Un univers décrit son ambiance (page/univers/<id>/musique.js, voir docs/univers.md) : tempo, tonalité, mode,
// progressions d'accords, instruments (recettes de synthèse, jouées par page/musique.js) et couches (motifs).
// Ici : gammes, accords, motifs, et la génération des notes d'une mesure, déterministe pour une graine donnée.
// Le moteur demande une mesure à la fois (`genererMesure`) et la programme sur l'horloge WebAudio.
//
// Variation : les sections s'enchaînent (intro, A, B…) ; à chaque nouveau passage (« cycle »), la progression, les
// couches facultatives et les mélodies sont tirées à nouveau — rien ne revient à l'identique avant longtemps.

/** Modes et gammes : demi-tons depuis la tonique. */
export const MODES = {
  ionien: [0, 2, 4, 5, 7, 9, 11],
  dorien: [0, 2, 3, 5, 7, 9, 10],
  phrygien: [0, 1, 3, 5, 7, 8, 10],
  lydien: [0, 2, 4, 6, 7, 9, 11],
  mixolydien: [0, 2, 4, 5, 7, 9, 10],
  eolien: [0, 2, 3, 5, 7, 8, 10],
  harmonique: [0, 2, 3, 5, 7, 8, 11],
  pentaMajeure: [0, 2, 4, 7, 9],
  pentaMineure: [0, 3, 5, 7, 10],
  blues: [0, 3, 5, 6, 7, 10],
  hirajoshi: [0, 2, 3, 7, 8],
  insen: [0, 1, 5, 7, 10],
};

/** Recettes d'instruments que sait jouer le moteur (page/musique.js). */
export const TYPES_INSTRUMENTS = ['synth', 'pince', 'cloche', 'kick', 'bruit', 'tambour', 'nappe'];

/** Types de couches (voir genererMesure). */
export const TYPES_COUCHES = ['accords', 'basse', 'ostinato', 'arpege', 'melodie', 'rythme', 'nappe', 'ponctuel'];

const NOMS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** « D3 », « F#2 », « Bb4 » ou un numéro MIDI → numéro MIDI (C4 = 60). */
export function noteMidi(n) {
  if (typeof n === 'number' && Number.isFinite(n)) return Math.round(n);
  const m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(String(n).trim());
  if (!m) throw new Error(`Note illisible : ${n}`);
  const base = NOMS[/** @type {keyof typeof NOMS} */ (m[1].toUpperCase())] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return base + (Number(m[3]) + 1) * 12;
}

/** Fréquence (Hz) d'un numéro MIDI (La 4 = 69 = 440 Hz). */
export const frequence = (midi) => 440 * 2 ** ((midi - 69) / 12);

/** Générateur pseudo-aléatoire (mulberry32) : même graine, même suite. Rend des nombres dans [0, 1). */
export function hasard(graine) {
  let a = (graine >>> 0) || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Mélange des entiers en une graine (pour dériver une graine par cycle, section, mesure…). */
export function melanger(...n) {
  let h = 0x811c9dc5;
  for (const x of n) { h ^= (x | 0) >>> 0; h = Math.imul(h, 0x01000193) >>> 0; h ^= h >>> 13; }
  return h >>> 0;
}

/** Intervalles du mode (mode inconnu : éolien). @param {string} mode */
export const intervalles = (mode) => MODES[/** @type {keyof typeof MODES} */ (mode)] || MODES.eolien;

/**
 * Note du degré `d` (0 = tonique, peut dépasser la gamme ou être négatif : octaves) dans la gamme.
 * @param {number} tonique MIDI @param {string} mode @param {number} d
 */
export function noteDeGamme(tonique, mode, d) {
  const iv = intervalles(mode);
  const n = iv.length;
  const oct = Math.floor(d / n);
  return tonique + oct * 12 + iv[((d % n) + n) % n];
}

/** Toutes les notes de la gamme entre `bas` et `haut` (MIDI, inclus). */
export function notesDeGamme(tonique, mode, bas, haut) {
  const iv = intervalles(mode);
  const out = [];
  for (let m = bas; m <= haut; m++) if (iv.includes((((m - tonique) % 12) + 12) % 12)) out.push(m);
  return out;
}

/**
 * Accord sur un degré (1 = I, 5 = V…) : tierces empilées dans la gamme (3 notes, 4 avec la septième, 5 avec la
 * neuvième). Un degré peut porter une altération de couleur : « 4m » (mineur forcé), « 5M » (majeur forcé, V de
 * l'harmonique), « b7 » (accord majeur emprunté, un demi-ton sous le degré : si bémol en do). Les gammes pentatoniques empilent une note sur deux.
 * @param {number} tonique @param {string} mode @param {number|string} degre @param {number} [taille]
 * @returns {number[]} notes MIDI, la fondamentale d'abord
 */
export function accord(tonique, mode, degre, taille = 3) {
  const m = /^(b?)(\d)([mM]?)$/.exec(String(degre));
  if (!m) throw new Error(`Degré illisible : ${degre}`);
  const d = Number(m[2]) - 1;
  const notes = [];
  for (let i = 0; i < taille; i++) notes.push(noteDeGamme(tonique, mode, d + i * 2));
  if (m[1]) { // emprunt : accord majeur (septième de dominante) sur la note un demi-ton plus bas
    const f = notes[0] - 1;
    return [f, f + 4, f + 7, f + 10, f + 14].slice(0, taille);
  }
  if (m[3] && notes.length >= 3) {
    const tierce = notes[1] - notes[0];
    if (m[3] === 'm' && tierce === 4) notes[1] -= 1;
    if (m[3] === 'M' && tierce === 3) notes[1] += 1;
  }
  return notes;
}

/**
 * Rapproche chaque note d'un centre (meilleure octave), pour des enchaînements d'accords sans saut : conduite des
 * voix simple, trié du grave à l'aigu.
 */
export function voicing(notes, centre) {
  return notes.map((n) => {
    let x = n;
    while (x - centre > 6) x -= 12;
    while (centre - x > 6) x += 12;
    return x;
  }).sort((a, b) => a - b);
}

/**
 * Motif de rythme : un caractère par pas. « X » accent, « x » note, « o » note douce (fantôme), « . » silence,
 * « - » prolonge la note précédente. Les chiffres 1-9 sont des degrés de l'accord (motifs de basse ou d'ostinato :
 * 1 fondamentale, 3 tierce, 5 quinte, 7 septième, 8 octave, 9 neuvième ; 2, 4, 6 : notes de passage de la gamme).
 * @returns {{pas: number, vel: number, longueur: number, degre: number|null}[]}
 */
export function lireMotif(motif) {
  const s = String(motif);
  /** @type {{pas: number, vel: number, longueur: number, degre: number|null}[]} */
  const out = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '-') { if (out.length) out[out.length - 1].longueur++; continue; }
    if (c === '.' || c === ' ') continue;
    const vel = c === 'X' ? 1 : c === 'o' ? 0.35 : 0.75;
    const degre = /[1-9]/.test(c) ? Number(c) : null;
    out.push({ pas: i, vel: degre ? 0.8 : vel, longueur: 1, degre });
  }
  return out;
}

/** Note d'un degré d'ostinato (1, 3, 5, 7, 8, 9 : notes de l'accord ; 2, 4, 6 : la gamme au-dessus de la fondamentale). */
export function noteDuDegre(acc, deg, tonique, mode) {
  const f = acc[0];
  if (deg === 1) return f;
  if (deg === 8) return f + 12;
  if (deg === 3) return acc[1] ?? f + 4;
  if (deg === 5) return acc[2] ?? f + 7;
  if (deg === 7) return acc[3] ?? f + 10;
  if (deg === 9) return acc[4] ?? f + 14;
  // notes de passage : un, trois ou cinq pas de gamme au-dessus de la fondamentale
  const gamme = notesDeGamme(tonique, mode, f, f + 12);
  return gamme[{ 2: 1, 4: 3, 6: 5 }[/** @type {2|4|6} */ (deg)]] ?? f;
}

/** Entier dans [min, max], sinon une erreur claire (un paquet mal écrit est refusé au chargement). */
function entier(v, min, max, nom) {
  if (!Number.isInteger(v) || v < min || v > max) throw new Error(`${nom} : entier de ${min} à ${max}`);
  return v;
}

/**
 * Description d'un univers normalisée : valeurs par défaut, tonique en MIDI, sections et progressions vérifiées.
 * Lève une erreur claire si la description est inutilisable (le moteur se tait alors pour cet univers).
 */
export function normaliser(desc) {
  if (!desc || typeof desc !== 'object') throw new Error('Description de musique absente');
  const tempo = Number(desc.tempo);
  if (!(tempo >= 30 && tempo <= 220)) throw new Error('tempo : entre 30 et 220');
  const temps = entier(desc.temps ?? 4, 1, 16, 'temps');
  const pas = entier(desc.pas ?? 4, 1, 8, 'pas');
  const accordParMesures = entier(desc.accordParMesures ?? 1, 1, 64, 'accordParMesures');
  const tailleAccord = entier(desc.tailleAccord ?? 4, 1, 5, 'tailleAccord');
  const tonique = noteMidi(desc.tonique ?? 'A2');
  const mode = MODES[/** @type {keyof typeof MODES} */ (desc.mode)] ? desc.mode : 'eolien';
  const progressions = Array.isArray(desc.progressions) && desc.progressions.length ? desc.progressions : [[1]];
  for (const p of progressions) if (!Array.isArray(p) || !p.length || p.length > 64) throw new Error('progressions : listes de degrés');
  // Tout ce qui sera lu en jouant est lu une fois ici : une erreur arrive au chargement, jamais pendant la lecture.
  const verifierProgression = (p, ou) => { for (const dg of p) { try { accord(tonique, mode, dg, tailleAccord); } catch { throw new Error(`${ou} : degré illisible « ${dg} »`); } } };
  progressions.forEach((p, i) => verifierProgression(p, `progression ${i + 1}`));
  const couches = desc.couches && typeof desc.couches === 'object' ? desc.couches : {};
  const instruments = desc.instruments && typeof desc.instruments === 'object' ? desc.instruments : {};
  for (const [nom, i] of Object.entries(instruments)) {
    if (!i || !TYPES_INSTRUMENTS.includes(i.type)) throw new Error(`instrument ${nom} : type parmi ${TYPES_INSTRUMENTS.join(', ')}`);
  }
  for (const [nom, c] of Object.entries(couches)) {
    if (!c || typeof c !== 'object') throw new Error(`couche ${nom} : objet`);
    if (!TYPES_COUCHES.includes(c.type)) throw new Error(`couche ${nom} : type parmi ${TYPES_COUCHES.join(', ')}`);
    if (!instruments[c.instrument]) throw new Error(`couche ${nom} : instrument « ${c.instrument} » inconnu`);
    for (const k of ['centre', 'note']) {
      if (c[k] === undefined || (k === 'note' && c[k] === 'accord')) continue;
      try { noteMidi(c[k]); } catch { throw new Error(`couche ${nom} : ${k} illisible « ${c[k]} »`); }
    }
    for (const m of [...(Array.isArray(c.motifs) ? c.motifs : []), c.motif, c.remplissage]) {
      if (m === undefined) continue;
      if (typeof m !== 'string' || !m.length || m.length > 256 || !/^[Xxo.\- 1-9]+$/.test(m)) throw new Error(`couche ${nom} : motif illisible`);
    }
    if (c.chaque !== undefined) entier(c.chaque, 1, 64, `couche ${nom} : chaque`);
    if (c.grille !== undefined) entier(c.grille, 1, pas * temps, `couche ${nom} : grille`);
    if (c.mesures !== undefined) entier(c.mesures, 1, 16, `couche ${nom} : mesures`);
    if (c.octaves !== undefined) entier(c.octaves, 1, 4, `couche ${nom} : octaves`);
    if (c.gamme !== undefined && !MODES[/** @type {keyof typeof MODES} */ (c.gamme)]) throw new Error(`couche ${nom} : gamme inconnue`);
  }
  const sections = Array.isArray(desc.sections) && desc.sections.length ? desc.sections : [{ nom: 'A', mesures: 16, couches: Object.keys(couches) }];
  if (sections.length > 64) throw new Error('sections : 64 au plus');
  for (const s of sections) {
    if (!s || typeof s !== 'object') throw new Error('section : objet');
    if (s.mesures !== undefined) entier(s.mesures, 1, 256, `section ${s.nom} : mesures`);
    if (s.tailleAccord !== undefined) entier(s.tailleAccord, 1, 5, `section ${s.nom} : tailleAccord`);
    for (const n of [...(s.couches || []), ...(s.facultatives || [])]) if (!couches[n]) throw new Error(`section ${s.nom} : couche « ${n} » inconnue`);
    if (Array.isArray(s.progression)) verifierProgression(s.progression, `section ${s.nom}`);
    else if (s.progression !== undefined && !(Number.isInteger(s.progression) && progressions[s.progression])) throw new Error(`section ${s.nom} : progression inconnue`);
  }
  return {
    ...desc,
    tempo, temps, pas,
    swing: Math.min(0.4, Math.max(0, Number(desc.swing) || 0)),
    humain: Math.min(0.03, Math.max(0, desc.humain ?? 0.008)),
    tonique, mode, tailleAccord,
    progressions, couches, instruments, sections,
    reprise: Math.min(sections.length - 1, Math.max(0, Math.floor(Number(desc.reprise ?? (sections.length > 1 ? 1 : 0))) || 0)),
    accordParMesures,
    gain: Math.min(2, Math.max(0.05, desc.gain ?? 1)),
  };
}

/** Durée d'une mesure (s). */
export const dureeMesure = (d) => (60 / d.tempo) * d.temps;

/**
 * Où en est-on à la mesure `n` : cycle (passage complet), section, mesure dans la section.
 * Le premier passage joue toutes les sections ; les suivants repartent de `reprise` (on ne rejoue pas l'intro).
 */
export function position(d, n) {
  const toutes = d.sections.reduce((s, x) => s + (x.mesures || 16), 0);
  let reste = n;
  let cycle = 0;
  let debut = 0;
  if (reste >= toutes) {
    reste -= toutes;
    cycle = 1;
    const boucle = d.sections.slice(d.reprise).reduce((s, x) => s + (x.mesures || 16), 0);
    cycle += Math.floor(reste / boucle);
    reste %= boucle;
    debut = d.reprise;
  }
  for (let i = debut; i < d.sections.length; i++) {
    const m = d.sections[i].mesures || 16;
    if (reste < m) return { cycle, section: i, mesure: reste, longueur: m };
    reste -= m;
  }
  return { cycle, section: d.sections.length - 1, mesure: 0, longueur: 16 };
}

/** Progression d'une section pour un cycle (la section peut imposer la sienne, sinon tirage parmi celles du paquet). */
function progressionDe(d, sec, cycle, graine) {
  if (Array.isArray(sec.progression)) return sec.progression;
  if (typeof sec.progression === 'number' && d.progressions[sec.progression]) return d.progressions[sec.progression];
  const r = hasard(melanger(graine, cycle, 7));
  return d.progressions[Math.floor(r() * d.progressions.length)];
}

/** Couches jouées dans une section pour un cycle : les fixes, plus chaque facultative à pile ou face. */
export function couchesActives(d, sectionIndex, cycle, graine) {
  const sec = d.sections[sectionIndex];
  const r = hasard(melanger(graine, cycle, sectionIndex, 31));
  const fac = (sec.facultatives || []).filter(() => r() < (sec.proba ?? 0.5));
  return [...(sec.couches || []), ...fac];
}

/**
 * Phrase mélodique de `longueur` pas (une à deux mesures), tirée une fois par cycle et par section : marche par degrés
 * conjoints avec quelques sauts, notes de l'accord sur les temps forts. Rejouée à l'identique dans la section, avec
 * une variante de fin une fois sur deux (question / réponse).
 */
export function phrase(c, d, graine, pasParMesure) {
  const r = hasard(graine);
  const longueur = (c.mesures || 2) * pasParMesure;
  const densite = c.densite ?? 0.35;
  const notes = [];
  let deg = Math.floor(r() * 5);
  for (let p = 0; p < longueur; p++) {
    const fort = p % (pasParMesure / 2) === 0;
    const tempsFort = p % (d.pas) === 0;
    const proba = fort ? densite * 1.8 : tempsFort ? densite * 1.2 : densite * 0.5;
    if (r() >= proba) continue;
    const saut = r();
    deg += saut < 0.45 ? 1 : saut < 0.85 ? -1 : saut < 0.93 ? 2 : -2;
    deg = Math.max(-2, Math.min(9, deg));
    const tenue = r() < 0.3 ? 2 + Math.floor(r() * 3) : 1;
    notes.push({ pas: p, deg, longueur: tenue, vel: fort ? 0.85 : 0.6 + r() * 0.2, fort });
  }
  return notes;
}

/**
 * Évènements d'une mesure. Un évènement : `{ t, dur, instrument, midi?, vel, couche }` (t et dur en secondes
 * depuis le début de la mesure, vel de 0 à 1). Même description, même graine, même mesure → mêmes évènements.
 * @param {ReturnType<typeof normaliser>} d @param {number} n numéro de la mesure (0 = début) @param {number} graine
 */
export function genererMesure(d, n, graine) {
  const pos = position(d, n);
  const sec = d.sections[pos.section];
  const prog = progressionDe(d, sec, pos.cycle, melanger(graine, pos.section));
  const idxAccord = Math.floor(pos.mesure / d.accordParMesures) % prog.length;
  const degreAccord = prog[idxAccord];
  const tailleAccord = sec.tailleAccord ?? d.tailleAccord ?? 4;
  const acc = accord(d.tonique, d.mode, degreAccord, tailleAccord);
  const pasParMesure = d.temps * d.pas;
  const dPas = 60 / d.tempo / d.pas;
  const r = hasard(melanger(graine, n, 101));
  const actives = couchesActives(d, pos.section, pos.cycle, graine);
  const fin = pos.mesure === pos.longueur - 1; // dernière mesure de la section : remplissages
  /** @type {{t: number, dur: number, instrument: string, midi?: number, vel: number, couche: string}[]} */
  const ev = [];

  /** Position d'un pas, avec swing (contretemps des doubles croches retardés) et un léger flottement humain. */
  const instant = (p, flotte = true) => {
    let t = p * dPas;
    if (d.swing && p % 2 === 1) t += d.swing * dPas;
    if (flotte && d.humain) t += (r() * 2 - 1) * d.humain;
    return Math.max(0, t);
  };
  const velHumaine = (v, c) => Math.max(0.05, Math.min(1, v * (c.vel ?? 0.7) * (1 + (r() * 2 - 1) * (c.flou ?? 0.12))));

  for (const nom of actives) {
    const c = d.couches[nom];
    if (c.chaque && n % c.chaque !== (c.decalage ?? 0)) continue;
    const octave = (c.octave ?? 0) * 12;
    const centre = (c.centre !== undefined ? noteMidi(c.centre) : d.tonique + 12) + octave;
    const motifs = Array.isArray(c.motifs) ? c.motifs : [c.motif ?? 'x'.padEnd(pasParMesure, '.')];
    let motif = motifs[Math.floor(r() * motifs.length)];
    if (fin && c.remplissage) motif = c.remplissage;
    const proba = c.proba ?? 1;
    const coups = lireMotif(motif);
    // Motif plus court que la mesure : étiré pour la remplir. Plus long : il déborde sur les mesures suivantes (une
    // tenue de deux mesures avec `chaque: 2`), sans jamais être comprimé.
    const longueurMotif = Math.max(1, String(motif).length);
    const etirement = longueurMotif < pasParMesure ? pasParMesure / longueurMotif : 1;
    const durPas = (k) => (c.legato ?? 0.9) * k * dPas * etirement;

    switch (c.type) {
      case 'accords': {
        const notes = voicing(acc.slice(0, c.notes ?? acc.length), centre);
        for (const k of coups) {
          if (r() >= proba) continue;
          const t0 = instant(k.pas * etirement);
          notes.forEach((m, i) => ev.push({ t: t0 + i * (c.egrene ?? 0), dur: durPas(k.longueur), instrument: c.instrument, midi: m, vel: velHumaine(k.vel, c), couche: nom }));
        }
        break;
      }
      case 'basse':
      case 'ostinato': {
        const racine = voicing([acc[0]], centre)[0];
        const accLocal = acc.map((x) => x - acc[0] + racine);
        for (const k of coups) {
          if (r() >= proba) continue;
          const m = noteDuDegre(accLocal, k.degre ?? 1, d.tonique, d.mode);
          ev.push({ t: instant(k.pas * etirement), dur: durPas(k.longueur), instrument: c.instrument, midi: m, vel: velHumaine(k.vel, c), couche: nom });
        }
        break;
      }
      case 'arpege': {
        const base = voicing(acc.slice(0, c.notes ?? acc.length), centre);
        const etendue = [];
        for (let o = 0; o < (c.octaves ?? 1); o++) etendue.push(...base.map((x) => x + 12 * o));
        const ordre = c.ordre ?? 'montant';
        const suite = ordre === 'descendant' ? [...etendue].reverse()
          : ordre === 'aller-retour' ? [...etendue, ...etendue.slice(1, -1).reverse()] : etendue;
        let i = 0;
        for (const k of coups) {
          const m = ordre === 'hasard' ? etendue[Math.floor(r() * etendue.length)] : suite[i++ % suite.length];
          if (r() >= proba) continue;
          ev.push({ t: instant(k.pas * etirement), dur: durPas(k.longueur), instrument: c.instrument, midi: m, vel: velHumaine(k.vel, c), couche: nom });
        }
        break;
      }
      case 'melodie': {
        const mesuresPhrase = c.mesures || 2;
        const cyclePhrase = Math.floor(pos.mesure / mesuresPhrase);
        const variante = cyclePhrase % 2 === 1 && (c.reponse ?? true);
        const notes = phrase(c, d, melanger(graine, pos.cycle, pos.section, 977, variante ? 1 : 0), pasParMesure);
        const decal = (pos.mesure % mesuresPhrase) * pasParMesure;
        const gamme = c.gamme ? c.gamme : d.mode;
        const tons = notesDeGamme(d.tonique, gamme, d.tonique - 24, d.tonique + 48);
        const pivot = tons.findIndex((x) => x >= centre - 5);
        for (const k of notes) {
          if (k.pas < decal || k.pas >= decal + pasParMesure) continue;
          let m = tons[Math.max(0, Math.min(tons.length - 1, pivot + k.deg))];
          if (k.fort) { // temps fort : on glisse vers la note de l'accord la plus proche
            const proches = acc.flatMap((x) => [x - 24, x - 12, x, x + 12, x + 24, x + 36]);
            m = proches.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a));
          }
          ev.push({ t: instant(k.pas - decal), dur: durPas(k.longueur), instrument: c.instrument, midi: m, vel: velHumaine(k.vel, c), couche: nom });
        }
        break;
      }
      case 'rythme': {
        for (const k of coups) {
          if (k.vel < 1 && r() >= proba) continue; // les accents restent
          ev.push({ t: instant(k.pas * etirement), dur: durPas(k.longueur), instrument: c.instrument, vel: velHumaine(k.vel, c), couche: nom });
        }
        break;
      }
      case 'nappe': {
        // Texture continue (pluie, eau, souffle, bourdon) : une note par mesure qui chevauche la suivante.
        const m = c.note === 'accord' ? voicing([acc[0]], centre)[0] : c.note !== undefined ? noteMidi(c.note) + octave : d.tonique + octave;
        ev.push({ t: 0, dur: dureeMesure(d) * (c.chevauchement ?? 1.25), instrument: c.instrument, midi: m, vel: c.vel ?? 0.6, couche: nom });
        break;
      }
      case 'ponctuel': {
        // Évènements rares (bulles, bips, chants de baleine, cloches) : chaque pas a sa chance.
        const tons = notesDeGamme(d.tonique, c.gamme ?? d.mode, centre - (c.etendue ?? 12), centre + (c.etendue ?? 12));
        const chance = (c.proba ?? 0.05);
        for (let p = 0; p < pasParMesure; p += (c.grille ?? 1)) {
          if (r() >= chance) continue;
          const m = tons[Math.floor(r() * tons.length)] ?? centre;
          ev.push({ t: instant(p, false) + r() * dPas * 0.5, dur: (c.duree ?? 1) * 60 / d.tempo, instrument: c.instrument, midi: m, vel: velHumaine(0.8, c), couche: nom });
        }
        break;
      }
      default:
        break;
    }
  }
  ev.sort((a, b) => a.t - b.t);
  return { position: pos, section: sec.nom ?? String(pos.section), accord: acc, degre: degreAccord, evenements: ev };
}

/**
 * Univers dont on joue l'ambiance : celui affiché si « Suivre l'univers » est coché, sinon celui choisi (ou, à défaut,
 * celui affiché). @param {{suivreUnivers: boolean, ambiance: string}} m @param {string} univers
 */
export function ambianceVoulue(m, univers) {
  return m.suivreUnivers || !m.ambiance ? univers : m.ambiance;
}

/** Libellé court, en mots simples, de ce qu'on écoute (lecteur, palette, mini-HUD). */
export function libelleSource(m, { styles = {}, nomUnivers = (id) => id, univers = '' } = {}) {
  if (m.source === 'radio') return `Radio FORGE · ${styles[m.style] ?? m.style}`;
  if (m.source === 'dossier') return 'Ma musique';
  return `Musique de l’univers ${nomUnivers(ambianceVoulue(m, univers))}`;
}
