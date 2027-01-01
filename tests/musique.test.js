// @ts-check
// Musique générée : gammes, accords, motifs, génération déterministe et variée, ambiances des 13 univers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import {
  MODES, noteMidi, frequence, hasard, accord, voicing, lireMotif, noteDeGamme, notesDeGamme, normaliser, genererMesure,
  position, dureeMesure, TYPES_INSTRUMENTS,
} from '../page/musique-logique.js';

const UNIVERS = fileURLToPath(new URL('../page/univers/', import.meta.url));
const IDS = ['sobre', 'hud', 'cyberpunk', 'station', 'terminal', 'afrofutur', 'medieval', 'synthwave', 'pixel', 'zen', 'abysses', 'steampunk', 'cafe'];
const ambiance = async (id) => (await import(pathToFileURL(join(UNIVERS, id, 'musique.js')).href)).default;

test('notes : noms, numéros MIDI, fréquences', () => {
  assert.equal(noteMidi('C4'), 60);
  assert.equal(noteMidi('A4'), 69);
  assert.equal(noteMidi('F#2'), 42);
  assert.equal(noteMidi('Bb1'), 34);
  assert.equal(noteMidi(50), 50);
  assert.throws(() => noteMidi('H2'));
  assert.equal(frequence(69), 440);
  assert.ok(Math.abs(frequence(60) - 261.63) < 0.01);
});

test('gammes : intervalles justes et octaves', () => {
  assert.deepEqual(MODES.dorien, [0, 2, 3, 5, 7, 9, 10]);
  assert.equal(noteDeGamme(62, 'dorien', 0), 62); // ré
  assert.equal(noteDeGamme(62, 'dorien', 2), 65); // fa (tierce mineure)
  assert.equal(noteDeGamme(62, 'dorien', 5), 71); // si (sixte majeure du dorien)
  assert.equal(noteDeGamme(62, 'dorien', 7), 74); // octave
  assert.equal(noteDeGamme(62, 'dorien', -1), 60); // do en dessous
  assert.equal(noteDeGamme(60, 'lydien', 3), 66); // quarte augmentée
  assert.equal(noteDeGamme(60, 'phrygien', 1), 61); // seconde mineure
  assert.deepEqual(notesDeGamme(60, 'pentaMajeure', 60, 72), [60, 62, 64, 67, 69, 72]);
  for (const [nom, iv] of Object.entries(MODES)) {
    assert.equal(iv[0], 0, nom);
    for (let i = 1; i < iv.length; i++) assert.ok(iv[i] > iv[i - 1] && iv[i] < 12, nom);
  }
});

test('accords : tierces empilées dans la gamme, couleurs forcées', () => {
  assert.deepEqual(accord(60, 'ionien', 1), [60, 64, 67]); // do majeur
  assert.deepEqual(accord(60, 'ionien', 2, 4), [62, 65, 69, 72]); // ré m7
  assert.deepEqual(accord(60, 'ionien', 5, 4), [67, 71, 74, 77]); // sol 7
  assert.deepEqual(accord(57, 'eolien', 5), [64, 67, 71]); // mi mineur (v naturel)
  assert.deepEqual(accord(57, 'eolien', '5M'), [64, 68, 71]); // mi majeur (V de l'harmonique)
  assert.deepEqual(accord(60, 'ionien', '6M'), [69, 73, 76]); // la majeur (V/ii)
  assert.deepEqual(accord(67, 'mixolydien', 7), [77, 81, 84]); // fa majeur (VII bémol du mixolydien)
  assert.deepEqual(accord(60, 'ionien', 'b7'), [70, 74, 77]); // si bémol majeur
  assert.throws(() => accord(60, 'ionien', 'x'));
});

test('voicing : notes rapprochées du centre, triées', () => {
  const v = voicing([60, 64, 67], 72);
  assert.deepEqual(v, [67, 72, 76]);
  for (const n of voicing([50, 53, 57, 60], 64)) assert.ok(Math.abs(n - 64) <= 6);
});

test('motifs : accents, notes douces, tenues, degrés', () => {
  const m = lireMotif('X.x-o..1--5.');
  assert.deepEqual(m.map((k) => k.pas), [0, 2, 4, 7, 10]);
  assert.equal(m[0].vel, 1);
  assert.equal(m[1].longueur, 2);
  assert.ok(m[2].vel < 0.5);
  assert.equal(m[3].degre, 1);
  assert.equal(m[3].longueur, 3);
  assert.equal(m[4].degre, 5);
});

test('hasard : même graine, même suite ; graines différentes, suites différentes', () => {
  const a = hasard(42), b = hasard(42), c = hasard(43);
  const sa = Array.from({ length: 20 }, a), sb = Array.from({ length: 20 }, b), sc = Array.from({ length: 20 }, c);
  assert.deepEqual(sa, sb);
  assert.notDeepEqual(sa, sc);
  for (const x of sa) assert.ok(x >= 0 && x < 1);
});

/** Description minimale de test. */
const DESC = {
  tempo: 90, tonique: 'A2', mode: 'dorien',
  progressions: [[1, 4, 7, 1], [1, 3, 4, 5], [6, 7, 1, 1]],
  instruments: { p: { type: 'synth' }, b: { type: 'synth' }, m: { type: 'pince' }, d: { type: 'kick' } },
  couches: {
    pad: { type: 'accords', instrument: 'p', motif: 'x---------------' },
    basse: { type: 'basse', instrument: 'b', motif: '1..1..5.8..1....', centre: 'A1' },
    mel: { type: 'melodie', instrument: 'm', densite: 0.5, centre: 'A4' },
    kick: { type: 'rythme', instrument: 'd', motif: 'X...x...X...x...', proba: 0.5 },
  },
  sections: [
    { nom: 'intro', mesures: 4, couches: ['pad'] },
    { nom: 'A', mesures: 16, couches: ['pad', 'basse', 'mel'], facultatives: ['kick'] },
    { nom: 'B', mesures: 8, couches: ['pad', 'kick'], facultatives: ['mel'] },
  ],
};

test('génération : déterministe pour une graine, différente pour une autre', () => {
  const d = normaliser(DESC);
  const une = (g) => Array.from({ length: 40 }, (_, n) => genererMesure(d, n, g).evenements);
  assert.deepEqual(une(7), une(7));
  assert.notDeepEqual(une(7), une(8));
});

test('génération : notes dans la gamme (accords non altérés), dans la mesure, vélocités bornées', () => {
  const d = normaliser(DESC);
  const iv = MODES.dorien;
  for (let n = 0; n < 120; n++) {
    const m = genererMesure(d, n, 99);
    for (const e of m.evenements) {
      assert.ok(e.t >= 0 && e.t < dureeMesure(d) + 0.05, `t=${e.t}`);
      assert.ok(e.vel > 0 && e.vel <= 1);
      assert.ok(e.dur > 0);
      if (e.midi !== undefined) assert.ok(iv.includes((((e.midi - d.tonique) % 12) + 12) % 12), `mesure ${n} : ${e.midi} hors du dorien (${e.couche})`);
    }
  }
});

test('sections et cycles : intro jouée une fois, puis reprise ; variation à chaque cycle', () => {
  const d = normaliser(DESC);
  assert.deepEqual(position(d, 0), { cycle: 0, section: 0, mesure: 0, longueur: 4 });
  assert.equal(position(d, 4).section, 1);
  assert.equal(position(d, 20).section, 2);
  const p = position(d, 28);
  assert.equal(p.cycle, 1);
  assert.equal(p.section, 1, 'le deuxième passage repart de la section A (pas de l’intro)');
  // Même section, cycles différents : la mélodie (et souvent la progression) change.
  const notes = (n) => genererMesure(d, n, 5).evenements.filter((e) => e.couche === 'mel').map((e) => e.midi);
  let differentes = 0;
  for (let k = 0; k < 8; k++) if (JSON.stringify(notes(4 + k)) !== JSON.stringify(notes(28 + k))) differentes++;
  assert.ok(differentes >= 4, `variation d'un cycle à l'autre (${differentes}/8)`);
  // La phrase revient dans la section (motif reconnaissable) : mesures 4 et 8 identiques (même place dans la phrase).
  assert.deepEqual(notes(4), notes(8));
});

test('normaliser : refuse une description inutilisable', () => {
  assert.throws(() => normaliser(null));
  assert.throws(() => normaliser({ ...DESC, tempo: 5 }), /tempo/);
  assert.throws(() => normaliser({ ...DESC, instruments: { p: { type: 'orgue-magique' } } }), /instrument/);
  assert.throws(() => normaliser({ ...DESC, couches: { x: { type: 'accords', instrument: 'absent' } } }), /inconnu/);
  assert.throws(() => normaliser({ ...DESC, sections: [{ nom: 'A', couches: ['fantome'] }] }), /fantome/);
});

test('les 13 univers ont une ambiance valide, variée, dans leur gamme', async () => {
  for (const id of IDS) {
    const brut = await ambiance(id);
    const d = normaliser(brut);
    assert.ok(typeof brut.titre === 'string' && brut.titre.length > 2, `${id} : titre`);
    for (const i of Object.values(d.instruments)) assert.ok(TYPES_INSTRUMENTS.includes(i.type));
    const total = d.sections.reduce((s, x) => s + (x.mesures || 16), 0);
    assert.ok(d.sections.some((s) => (s.facultatives || []).length) || d.progressions.length > 1, `${id} : variation`);
    const iv = MODES[d.mode];
    let notes = 0;
    const empreintes = new Set();
    for (let n = 0; n < total * 2; n++) {
      const m = genererMesure(d, n, 2026);
      const altere = /[mMb]/.test(String(m.degre));
      empreintes.add(JSON.stringify(m.evenements.map((e) => [e.couche, e.midi])));
      for (const e of m.evenements) {
        if (e.midi === undefined || altere || ['nappe', 'ponctuel'].includes(d.couches[e.couche].type)) continue;
        if (d.couches[e.couche].gamme) continue; // mélodie dans une gamme voisine (pentatonique du mode)
        notes++;
        assert.ok(iv.includes((((e.midi - d.tonique) % 12) + 12) % 12), `${id} mesure ${n} : ${e.midi} hors gamme (${e.couche})`);
      }
    }
    assert.ok(notes > 0 || id === 'terminal', `${id} : des notes`);
    assert.ok(empreintes.size > total * 0.5, `${id} : la musique ne tourne pas en boucle courte (${empreintes.size} mesures distinctes sur ${total * 2})`);
  }
});

test('paquets : musique.js présent ⇔ drapeau « musique » du manifeste', () => {
  for (const id of readdirSync(UNIVERS, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)) {
    const m = JSON.parse(readFileSync(join(UNIVERS, id, 'univers.json'), 'utf8'));
    assert.equal(existsSync(join(UNIVERS, id, 'musique.js')), !!m.drapeaux?.musique, `${id} : musique.js ⇔ drapeaux.musique`);
  }
});

test('source : ambiance suivie ou gardée, libellés du lecteur', async () => {
  const { ambianceVoulue, libelleSource } = await import('../page/musique-logique.js');
  assert.equal(ambianceVoulue({ suivreUnivers: true, ambiance: 'zen' }, 'hud'), 'hud');
  assert.equal(ambianceVoulue({ suivreUnivers: false, ambiance: 'zen' }, 'hud'), 'zen');
  assert.equal(ambianceVoulue({ suivreUnivers: false, ambiance: '' }, 'hud'), 'hud');
  const noms = { nomUnivers: (id) => ({ hud: 'Hologramme HUD' })[id] ?? id, styles: { lofi: 'Lofi' }, univers: 'hud' };
  assert.equal(libelleSource({ source: 'ambiance', suivreUnivers: true, ambiance: '' }, noms), 'Musique de l’univers Hologramme HUD');
  assert.equal(libelleSource({ source: 'radio', style: 'lofi' }, noms), 'Radio FORGE · Lofi');
  assert.equal(libelleSource({ source: 'dossier' }, noms), 'Ma musique');
});

test('réglages : musique coupée par défaut, valeurs hors bornes ramenées', async () => {
  const { chargerTheme } = await import('./aide-univers.js');
  const { Theme } = await chargerTheme();
  const d = Theme.reglagesParDefaut().musique;
  assert.deepEqual({ ...d }, { source: 'ambiance', style: 'lofi', volume: 0.25, attenuer: true, suivreUnivers: true, auDemarrage: false, ambiance: '' });
  const v = Theme.valider({ musique: { source: 'pirate', style: '../x', volume: 7, attenuer: 'oui', auDemarrage: true, ambiance: 'inexistant' } }).musique;
  assert.equal(v.source, 'ambiance');
  assert.equal(v.style, 'lofi');
  assert.equal(v.volume, 1);
  assert.equal(v.attenuer, true);
  assert.equal(v.auDemarrage, true);
  assert.equal(v.ambiance, '');
  assert.equal(Theme.valider({ musique: { ambiance: 'zen', source: 'radio', style: 'jazz' } }).musique.ambiance, 'zen');
});

test('pistes.json : chaque piste existe, licence vérifiée et crédit présent, budget tenu', () => {
  const dossier = fileURLToPath(new URL('../page/musique/pistes/', import.meta.url));
  const c = JSON.parse(readFileSync(join(dossier, 'pistes.json'), 'utf8'));
  let total = 0;
  for (const p of c.pistes) {
    assert.ok(c.styles[p.style], `${p.id} : style connu`);
    assert.ok(existsSync(join(dossier, p.fichier)), `${p.id} : fichier présent`);
    assert.match(p.licence, /^(CC0 1\.0|CC BY 4\.0|Domaine public)$/, `${p.id} : licence acceptée`);
    assert.match(p.licenceUrl, /^https:\/\/creativecommons\.org\//);
    assert.match(p.source, /^https:\/\//);
    assert.ok(p.credit.length > 10);
    if (p.licence === 'CC BY 4.0') assert.ok(p.credit.includes(p.artiste) && p.credit.includes('creativecommons.org/licenses/by/4.0'), `${p.id} : crédit CC BY complet`);
    total += readFileSync(join(dossier, p.fichier)).length;
  }
  assert.ok(total < 62 * 1024 * 1024, `budget : ${(total / 1048576).toFixed(1)} Mo`);
  const credits = readFileSync(join(dossier, 'CREDITS.md'), 'utf8');
  for (const p of c.pistes) assert.ok(credits.includes(p.source), `${p.id} : dans CREDITS.md`);
});

test('normaliser : valeurs du paquet vérifiées au chargement (jamais de mesure de durée nulle)', () => {
  for (const [modif, motif] of [
    [{ temps: 0 }, /temps/], [{ temps: 2.5 }, /temps/], [{ temps: 40 }, /temps/], [{ pas: 0 }, /pas/], [{ pas: '4' }, /pas/],
    [{ accordParMesures: 0 }, /accordParMesures/], [{ progressions: [[1, 'x9']] }, /degré/], [{ tonique: 'Z9' }, /Note/],
    [{ sections: [{ nom: 'A', mesures: 0, couches: ['pad'] }] }, /mesures/],
    [{ sections: [{ nom: 'A', couches: ['pad'], progression: 9 }] }, /progression/],
    [{ couches: { ...DESC.couches, pad: { type: 'accords', instrument: 'p', centre: 'pas-une-note' } } }, /centre/],
    [{ couches: { ...DESC.couches, pad: { type: 'accords', instrument: 'p', motif: '' } } }, /motif/],
    [{ couches: { ...DESC.couches, pad: { type: 'accords', instrument: 'p', chaque: 0 } } }, /chaque/],
    [{ couches: { ...DESC.couches, bip: { type: 'ponctuel', instrument: 'm', grille: 0 } } }, /grille/],
  ]) assert.throws(() => normaliser({ ...DESC, ...modif }), motif, JSON.stringify(modif));
});

test('motif plus long que la mesure : la note tient plusieurs mesures (pas comprimée)', () => {
  const d = normaliser({ ...DESC, couches: { ...DESC.couches, pad: { type: 'accords', instrument: 'p', motif: 'x' + '-'.repeat(31), chaque: 2, legato: 1 } } });
  const mesure = dureeMesure(d);
  const evs = genererMesure(d, 0, 1).evenements.filter((e) => e.couche === 'pad');
  assert.ok(evs.length > 0);
  for (const e of evs) assert.ok(Math.abs(e.dur - 2 * mesure) < 0.01, `durée ${e.dur} ≈ 2 mesures (${2 * mesure})`);
  assert.equal(genererMesure(d, 1, 1).evenements.filter((e) => e.couche === 'pad').length, 0, 'chaque: 2 : rien la mesure suivante');
  // Un motif court est toujours étiré sur toute la mesure
  const d2 = normaliser({ ...DESC, couches: { ...DESC.couches, pad: { type: 'accords', instrument: 'p', motif: 'x...', legato: 1 } } });
  const e2 = genererMesure(d2, 0, 1).evenements.filter((e) => e.couche === 'pad');
  assert.ok(Math.abs(e2[0].dur - dureeMesure(d2) / 4) < 0.01);
});
