// @ts-check
// Règles de la progression (fonctions pures, sans disque) : XP d'une mission et plafonds, série de jours, statistiques
// et trophées. Le serveur est seul juge : la page ne fait que montrer ce qu'il calcule.
//
// ─── Formule d'XP (README « Missions et trophées ») ───
//   Mission réussie                        10
//   … avec au moins une action de Claude  +10   (une simple question ne rapporte que la base)
//   Fichier modifié                        +5 chacun, 6 fichiers au plus (+30)
//   Tests verts à la fin                  +15
//   Première mission réussie du jour      +10
//   Mission échouée ou arrêtée              0
// Soit 75 XP au plus par mission. Plafonds (anti-farming) : 150 XP par heure glissante, 600 XP par jour.
// Au-delà, la mission compte quand même (statistiques, série, trophées), sans XP.

import { etatNiveau, niveauPourXp } from './niveaux.js';
import { TROPHEES, TROPHEE_PAR_ID } from './trophees.js';
import { testsVerts } from './missions.js';

export const XP = Object.freeze({
  base: 10, action: 10, parFichier: 5, fichiersMax: 6, tests: 15, premiereDuJour: 10,
  plafondHeure: 150, plafondJour: 600,
});
export const MARATHON_MS = 30 * 60 * 1000;
export const ECLAIR_MS = 90 * 1000;
const HEURE_MS = 3600 * 1000;
const JOUR_MS = 24 * HEURE_MS;
const JOURNAL_JOURS = 400;
const RECENTES_MAX = 30;

/** Jour local (heure de l'ordinateur) « AAAA-MM-JJ ». @param {Date} d */
export function jourLocal(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Écart en jours civils entre deux jours « AAAA-MM-JJ » (b − a). Insensible aux changements d'heure. @param {string} a @param {string} b */
export function ecartJours(a, b) {
  const v = (/** @type {string} */ s) => { const [y, m, j] = s.split('-').map(Number); return Date.UTC(y, m - 1, j); };
  return Math.round((v(b) - v(a)) / JOUR_MS);
}

/** Jour « AAAA-MM-JJ » décalé de `n` jours. @param {string} jour @param {number} n */
export function decalerJour(jour, n) {
  const [y, m, j] = jour.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1, j + n));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

/** État vide. */
export function etatInitial() {
  return {
    version: 1,
    xp: 0,
    niveau: 1,
    stats: {
      missions: 0, missionsTotal: 0, echecs: 0, arretees: 0, actions: 0,
      fichiersModifies: 0, lignesAjoutees: 0, lignesRetirees: 0, commandes: 0,
      missionsTestsVerts: 0, testsReussis: 0, tempsMs: 0,
      nocturnes: 0, matinales: 0, marathons: 0, eclairs: 0, grandsChantiers: 0, missionsSousAgents: 0,
      refusDestructifs: 0, phenix: 0, enchainement: 0, enchainementMax: 0, serieMax: 0, niveau: 1,
      /** @type {string[]} */ extensions: [],
      // actions de la page (trophées cosmétiques)
      /** @type {string[]} */ univers: [], /** @type {string[]} */ sourcesMusique: [], vueDetaillee: 0, miniHud: 0, minutesZen: 0,
    },
    /** série : jours consécutifs avec au moins une mission réussie ; un « gel » sauve un jour manqué */
    serie: { jours: 0, dernierJour: /** @type {string|null} */ (null), gels: 0, /** @type {string[]} */ joursGeles: [] },
    dernierResultat: /** @type {string|null} */ (null),
    /** @type {Record<string, string>} id → date d'obtention (ISO) */
    trophees: {},
    /** @type {{t: number, xp: number}[]} gains des dernières 24 h (plafonds) */
    gains: [],
    /** @type {Record<string, {missions: number, xp: number}>} par jour local */
    journal: {},
    /** @type {any[]} dernières missions (résumé) */
    recentes: [],
    dernierZen: 0,
  };
}

/** Recolle un état lu sur disque sur l'état initial (champs manquants ou invalides remis à zéro). @param {any} brut */
export function normaliser(brut) {
  const base = etatInitial();
  if (!brut || typeof brut !== 'object') return base;
  const nombre = (/** @type {any} */ v, /** @type {number} */ d) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : d);
  const e = { ...base, ...brut };
  e.xp = nombre(brut.xp, 0);
  e.niveau = niveauPourXp(e.xp);
  /** @type {any} */ const stats = { ...base.stats };
  const s = brut.stats && typeof brut.stats === 'object' ? brut.stats : {};
  for (const [k, v] of Object.entries(base.stats)) {
    stats[k] = Array.isArray(v) ? (Array.isArray(s[k]) ? s[k].filter((x) => typeof x === 'string').slice(0, 100) : []) : nombre(s[k], /** @type {number} */ (v));
  }
  stats.niveau = e.niveau;
  e.stats = stats;
  const se = brut.serie && typeof brut.serie === 'object' ? brut.serie : {};
  e.serie = {
    jours: nombre(se.jours, 0), dernierJour: typeof se.dernierJour === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(se.dernierJour) ? se.dernierJour : null,
    gels: Math.min(1, nombre(se.gels, 0)), joursGeles: Array.isArray(se.joursGeles) ? se.joursGeles.filter((x) => typeof x === 'string').slice(-20) : [],
  };
  const objet = (/** @type {any} */ v) => v && typeof v === 'object' && !Array.isArray(v);
  const dateValide = (/** @type {any} */ v) => typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));
  const texte = (/** @type {any} */ v, /** @type {number} */ max) => (typeof v === 'string' ? v.slice(0, max) : null);
  // Trophées : seulement les ids du catalogue, avec une date lisible.
  e.trophees = {};
  if (objet(brut.trophees)) for (const [id, quand] of Object.entries(brut.trophees)) if (TROPHEE_PAR_ID[id] && dateValide(quand)) e.trophees[id] = quand;
  e.gains = Array.isArray(brut.gains) ? brut.gains.filter((g) => g && Number.isFinite(g.t) && Number.isFinite(g.xp) && g.xp >= 0).slice(-500) : [];
  // Journal : jours « AAAA-MM-JJ » → {missions, xp} entiers positifs.
  e.journal = {};
  if (objet(brut.journal)) {
    for (const [jour, j] of Object.entries(brut.journal)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(jour) && objet(j)) e.journal[jour] = { missions: Math.floor(nombre(j.missions, 0)), xp: Math.floor(nombre(j.xp, 0)) };
    }
  }
  // Dernières missions : champs connus seulement, types vérifiés (ils sont affichés et servent à rouvrir une conversation).
  const RESULTATS = ['reussie', 'echouee', 'arretee', 'inconnu'];
  e.recentes = (Array.isArray(brut.recentes) ? brut.recentes : []).filter((r) => objet(r) && typeof r.objectif === 'string' && dateValide(r.fin))
    .slice(0, RECENTES_MAX).map((r) => ({
      id: texte(r.id, 80) ?? '', objectif: /** @type {string} */ (texte(r.objectif, 200)), fin: r.fin,
      dureeMs: typeof r.dureeMs === 'number' && Number.isFinite(r.dureeMs) && r.dureeMs >= 0 ? r.dureeMs : null,
      resultat: RESULTATS.includes(r.resultat) ? r.resultat : 'inconnu', xp: Math.floor(nombre(r.xp, 0)),
      fichiers: Math.floor(nombre(r.fichiers, 0)), ajouts: Math.floor(nombre(r.ajouts, 0)), retraits: Math.floor(nombre(r.retraits, 0)),
      tests: r.tests === true, projet: texte(r.projet, 1000), sessionId: typeof r.sessionId === 'string' && /^[A-Za-z0-9-]{1,100}$/.test(r.sessionId) ? r.sessionId : null,
    }));
  e.dernierZen = nombre(brut.dernierZen, 0);
  return e;
}

/**
 * XP brute d'une mission, avant plafonds. @param {import('./missions.js').Rapport} r @param {boolean} premiereDuJour
 * @returns {{xp: number, detail: {libelle: string, xp: number}[]}}
 */
export function xpBrute(r, premiereDuJour) {
  if (r.resultat !== 'reussie') return { xp: 0, detail: [] };
  /** @type {{libelle: string, xp: number}[]} */
  const detail = [{ libelle: 'Mission réussie', xp: XP.base }];
  if (r.actions > 0) detail.push({ libelle: 'Travail effectué', xp: XP.action });
  const n = Math.min(XP.fichiersMax, r.modifies.length);
  if (n > 0) detail.push({ libelle: `${n} fichier${n > 1 ? 's' : ''} modifié${n > 1 ? 's' : ''}${r.modifies.length > n ? ' (plafond)' : ''}`, xp: n * XP.parFichier });
  if (testsVerts(r.tests)) detail.push({ libelle: 'Tests verts', xp: XP.tests });
  if (premiereDuJour) detail.push({ libelle: 'Première mission du jour', xp: XP.premiereDuJour });
  return { xp: detail.reduce((s, d) => s + d.xp, 0), detail };
}

/** XP encore permise maintenant (plafonds heure et jour). @param {any} etat @param {number} t */
export function xpPermise(etat, t) {
  const heure = etat.gains.filter((/** @type {any} */ g) => t - g.t < HEURE_MS && g.t <= t).reduce((/** @type {number} */ s, /** @type {any} */ g) => s + g.xp, 0);
  const jour = etat.journal[jourLocal(new Date(t))]?.xp ?? 0;
  return Math.max(0, Math.min(XP.plafondHeure - heure, XP.plafondJour - jour));
}

/**
 * Met la série à jour pour une mission réussie le jour `jour`. Rend la série (modifiée sur place).
 * Un jour manqué est sauvé par un gel s'il en reste un ; un gel se gagne tous les 7 jours de série (1 en réserve au plus).
 * @param {{jours: number, dernierJour: string|null, gels: number, joursGeles: string[]}} serie @param {string} jour
 */
export function avancerSerie(serie, jour) {
  if (serie.dernierJour === jour) return serie;
  const ecart = serie.dernierJour ? ecartJours(serie.dernierJour, jour) : Infinity;
  if (ecart < 0) return serie; // horloge reculée : on ne touche à rien
  if (ecart === 1) serie.jours++;
  else if (ecart === 2 && serie.gels > 0 && serie.dernierJour) {
    serie.gels--;
    serie.joursGeles = [...serie.joursGeles, decalerJour(serie.dernierJour, 1)].slice(-20);
    serie.jours++;
  } else serie.jours = 1;
  serie.dernierJour = jour;
  if (serie.jours > 0 && serie.jours % 7 === 0 && serie.gels < 1) serie.gels = 1;
  return serie;
}

/**
 * Série affichée aujourd'hui : intacte si la dernière mission réussie date d'aujourd'hui ou d'hier (ou d'avant-hier
 * avec un gel en réserve, qui sera utilisé à la prochaine mission) ; sinon 0.
 * @param {{jours: number, dernierJour: string|null, gels: number}} serie @param {string} aujourdhui
 */
export function serieEffective(serie, aujourdhui) {
  if (!serie.dernierJour) return { jours: 0, enDanger: false, faiteAujourdhui: false };
  const ecart = ecartJours(serie.dernierJour, aujourdhui);
  if (ecart <= 0) return { jours: serie.jours, enDanger: false, faiteAujourdhui: true };
  if (ecart === 1) return { jours: serie.jours, enDanger: true, faiteAujourdhui: false };
  if (ecart === 2 && serie.gels > 0) return { jours: serie.jours, enDanger: true, faiteAujourdhui: false };
  return { jours: 0, enDanger: false, faiteAujourdhui: false };
}

/** Valeur d'une statistique (les listes comptent leurs éléments). @param {any} etat @param {string} cle */
export function valeurStat(etat, cle) {
  const v = etat.stats[cle];
  return Array.isArray(v) ? v.length : Number(v) || 0;
}

/** Trophées nouvellement atteints (ajoutés à `etat.trophees`). @param {any} etat @param {Date} quand @returns {string[]} */
export function evaluerTrophees(etat, quand) {
  /** @type {string[]} */
  const nouveaux = [];
  for (const t of TROPHEES) {
    if (etat.trophees[t.id]) continue;
    if (valeurStat(etat, t.stat) >= t.objectif) { etat.trophees[t.id] = quand.toISOString(); nouveaux.push(t.id); }
  }
  return nouveaux;
}

/** Extension d'un nom de fichier (« .js »), ou « (sans) ». @param {string} nom */
function extension(nom) {
  const m = /\.([A-Za-z0-9]{1,10})$/.exec(nom);
  return m ? `.${m[1].toLowerCase()}` : '';
}

/**
 * Enregistre une mission terminée. Modifie `etat` et rend ce qui a changé. Une mission relue d'une transcription
 * (`passe`) ne passe jamais ici.
 * @param {any} etat @param {import('./missions.js').Rapport} r @param {Date} [maintenant]
 */
export function appliquerMission(etat, r, maintenant = new Date()) {
  const t = maintenant.getTime();
  const jour = jourLocal(maintenant);
  const s = etat.stats;
  const niveauAvant = etat.niveau;
  etat.gains = etat.gains.filter((/** @type {any} */ g) => t - g.t < JOUR_MS && g.t <= t);
  const reussie = r.resultat === 'reussie';
  const premiereDuJour = reussie && !(etat.journal[jour]?.missions > 0);
  const brut = xpBrute(r, premiereDuJour);
  const permise = xpPermise(etat, t);
  const gain = Math.min(brut.xp, permise);
  const plafonne = gain < brut.xp;

  s.missionsTotal++;
  s.actions += r.actions;
  s.commandes += r.commandes.length;
  s.refusDestructifs += r.autorisations.refusDestructifs;
  if (r.dureeMs) s.tempsMs += r.dureeMs;
  if (reussie) {
    s.missions++;
    if (etat.dernierResultat === 'echouee') s.phenix++;
    s.enchainement++;
    s.enchainementMax = Math.max(s.enchainementMax, s.enchainement);
    s.fichiersModifies += r.modifies.length;
    s.lignesAjoutees += r.ajouts;
    s.lignesRetirees += r.retraits;
    for (const f of r.modifies) {
      const ext = extension(f.nom);
      if (ext && !s.extensions.includes(ext) && s.extensions.length < 100) s.extensions.push(ext);
    }
    if (testsVerts(r.tests)) s.missionsTestsVerts++;
    s.testsReussis += r.tests.reduce((n, x) => n + (x.reussis ?? 0), 0);
    // Oiseau de nuit : de 23 h à 5 h ; lève-tôt : de 5 h à 7 h (heure de l'ordinateur).
    const h = maintenant.getHours();
    if (h >= 23 || h < 5) s.nocturnes++;
    else if (h < 7) s.matinales++;
    if ((r.dureeMs ?? 0) > MARATHON_MS) s.marathons++;
    if (r.modifies.length > 0 && testsVerts(r.tests) && r.dureeMs !== null && r.dureeMs < ECLAIR_MS) s.eclairs++;
    if (r.modifies.length >= 10) s.grandsChantiers++;
    if (r.sousAgents > 0) s.missionsSousAgents++;
    avancerSerie(etat.serie, jour);
    s.serieMax = Math.max(s.serieMax, etat.serie.jours);
  } else if (r.resultat === 'echouee') { s.echecs++; s.enchainement = 0; }
  else if (r.resultat === 'arretee') s.arretees++;
  if (r.resultat !== 'arretee') etat.dernierResultat = r.resultat;

  etat.xp += gain;
  etat.niveau = niveauPourXp(etat.xp);
  s.niveau = etat.niveau;
  if (gain > 0) etat.gains.push({ t, xp: gain });
  const j = etat.journal[jour] ?? { missions: 0, xp: 0 };
  etat.journal[jour] = { missions: j.missions + (reussie ? 1 : 0), xp: j.xp + gain };
  const jours = Object.keys(etat.journal).sort();
  for (const k of jours.slice(0, Math.max(0, jours.length - JOURNAL_JOURS))) delete etat.journal[k];

  const detail = plafonne
    ? [...brut.detail, { libelle: permise === 0 ? 'Plafond atteint (heure ou jour)' : 'Plafond horaire ou journalier', xp: gain - brut.xp }]
    : brut.detail;
  etat.recentes = [{
    id: r.id, objectif: r.objectif, fin: maintenant.toISOString(), dureeMs: r.dureeMs, resultat: r.resultat, xp: gain,
    fichiers: r.modifies.length, ajouts: r.ajouts, retraits: r.retraits, tests: testsVerts(r.tests),
    projet: r.projet, sessionId: r.sessionId,
  }, ...etat.recentes].slice(0, RECENTES_MAX);
  const trophees = evaluerTrophees(etat, maintenant);
  return {
    gain, detail, plafonne, niveauAvant, niveauApres: etat.niveau, niveauMonte: etat.niveau > niveauAvant, trophees,
  };
}

/** Types d'événements que la page peut signaler (cosmétiques : jamais d'XP). */
export const EVENEMENTS_PAGE = Object.freeze(['univers', 'musique', 'vue-detaillee', 'mini-hud', 'zen-minute']);
export const SOURCES_MUSIQUE = Object.freeze(['ambiance', 'radio', 'dossier']);
const ZEN_INTERVALLE_MS = 50 * 1000;

/**
 * Action de la page (univers visité, source de musique, vue Détaillé, mini-HUD, minute passée dans Zen).
 * @param {any} etat @param {{type: any, valeur?: any}} ev @param {{universConnus: Set<string>, maintenant?: Date}} o
 * @returns {{ok: true, trophees: string[]}|{ok: false, erreur: string}}
 */
export function appliquerEvenementPage(etat, ev, o) {
  const maintenant = o.maintenant ?? new Date();
  const s = etat.stats;
  switch (ev?.type) {
    case 'univers': {
      const id = String(ev.valeur ?? '');
      if (!o.universConnus.has(id)) return { ok: false, erreur: 'Univers inconnu' };
      if (!s.univers.includes(id)) s.univers.push(id);
      break;
    }
    case 'musique': {
      const src = String(ev.valeur ?? '');
      if (!SOURCES_MUSIQUE.includes(src)) return { ok: false, erreur: 'Source inconnue' };
      if (!s.sourcesMusique.includes(src)) s.sourcesMusique.push(src);
      break;
    }
    case 'vue-detaillee': s.vueDetaillee = 1; break;
    case 'mini-hud': s.miniHud = 1; break;
    case 'zen-minute': {
      // Une minute au plus toutes les 50 s : la page ne peut pas « remplir » l'heure d'un coup.
      const t = maintenant.getTime();
      if (t - etat.dernierZen < ZEN_INTERVALLE_MS) return { ok: true, trophees: [] };
      etat.dernierZen = t;
      s.minutesZen = Math.min(100000, s.minutesZen + 1);
      break;
    }
    default: return { ok: false, erreur: 'Type d’événement refusé' };
  }
  return { ok: true, trophees: evaluerTrophees(etat, maintenant) };
}

/** Les 30 derniers jours (le plus ancien d'abord) : missions réussies et XP. @param {any} etat @param {Date} maintenant */
export function trenteJours(etat, maintenant) {
  const aujourdhui = jourLocal(maintenant);
  return Array.from({ length: 30 }, (_, i) => {
    const jour = decalerJour(aujourdhui, i - 29);
    const j = etat.journal[jour];
    return { jour, missions: j?.missions ?? 0, xp: j?.xp ?? 0 };
  });
}

/** Ce que voit la page (GET /api/progression). @param {any} etat @param {Date} [maintenant] */
export function profil(etat, maintenant = new Date()) {
  const aujourdhui = jourLocal(maintenant);
  const se = serieEffective(etat.serie, aujourdhui);
  return {
    niveau: etatNiveau(etat.xp),
    serie: { ...se, gels: etat.serie.gels, record: etat.stats.serieMax },
    stats: { ...etat.stats, extensions: [...etat.stats.extensions], univers: [...etat.stats.univers], sourcesMusique: [...etat.stats.sourcesMusique] },
    xpAujourdhui: etat.journal[aujourdhui]?.xp ?? 0,
    plafonds: { heure: XP.plafondHeure, jour: XP.plafondJour },
    jours: trenteJours(etat, maintenant),
    recentes: etat.recentes,
    // Un trophée caché non obtenu ne révèle rien : ni son id, ni sa rareté, ni sa condition.
    trophees: TROPHEES.map((t, i) => {
      const obtenu = etat.trophees[t.id] ?? null;
      const masque = t.cache && !obtenu;
      return {
        id: masque ? `cache-${i}` : t.id, rarete: masque ? null : t.rarete, cache: !!t.cache, obtenu,
        nom: masque ? 'Trophée caché' : t.nom,
        description: masque ? 'Continuez à travailler : il se révélera.' : t.description,
        icone: masque ? 'lock' : t.icone,
        valeur: masque ? null : Math.min(valeurStat(etat, t.stat), t.objectif), objectif: masque ? null : t.objectif,
      };
    }),
  };
}
