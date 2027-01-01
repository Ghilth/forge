// @ts-check
// Hologramme 3D du projet : partie pure (importable par Node, testée).
//   - chemins : un chemin d'événement (Windows, POSIX, git-bash, relatif) → fichier de l'arbre, casse ignorée ;
//   - cibles : ce qu'une action de Claude touche (lu, modifié, cherché, commande, sous-agent) ;
//   - disposition : constellation déterministe (graine), calculée en quelques millisecondes ;
//   - chaleur : trace des actions récentes qui s'efface doucement ; impulsions lentes (≤ 2 Hz, jamais de flash) ;
//   - orbite de la caméra, jetons des univers, registre des ressources à libérer.

// ───────── Chemins ─────────

/**
 * Clé de comparaison d'un chemin : « / », minuscules, sans « . » ni « .. », lecteur Windows en « c: ».
 * `/c/Users/x` (git-bash) devient `c:/users/x` ; `file:///C:/x` devient `c:/x`.
 * @param {any} chemin @returns {string}
 */
export function cleChemin(chemin) {
  let c = String(chemin ?? '').trim().replace(/^file:\/\/\/?/i, '').replace(/\\/g, '/');
  try { if (/%[0-9a-f]{2}/i.test(c)) c = decodeURIComponent(c); } catch { /* tel quel */ }
  const gitBash = /^\/([a-zA-Z])(\/|$)/.exec(c);
  if (gitBash) c = `${gitBash[1]}:/${c.slice(3)}`;
  if (/^\/[a-zA-Z]:\//.test(c)) c = c.slice(1);
  const absolu = c.startsWith('/');
  const lecteur = /^[a-zA-Z]:/.test(c) ? c.slice(0, 2).toLowerCase() : '';
  if (lecteur) c = c.slice(2);
  /** @type {string[]} */
  const pile = [];
  for (const m of c.split('/')) {
    if (!m || m === '.') continue;
    if (m === '..') { pile.pop(); continue; }
    pile.push(m.toLowerCase());
  }
  return (lecteur ? `${lecteur}/` : absolu ? '/' : '') + pile.join('/');
}

/** Le chemin est-il absolu (après `cleChemin`) ? @param {string} cle */
const estAbsolue = (cle) => cle.startsWith('/') || /^[a-z]:\//.test(cle) || /^[a-z]:$/.test(cle);

/**
 * Clé RELATIVE au projet (« src/app.js »), ou null si le chemin est hors du projet. Un chemin relatif est pris
 * relativement au projet. Le projet lui-même donne « ».
 * @param {any} chemin @param {string|null|undefined} projet
 */
export function relatifAuProjet(chemin, projet) {
  const c = cleChemin(chemin);
  if (!c) return null;
  if (!estAbsolue(c)) return c;
  if (!projet) return null;
  const p = cleChemin(projet).replace(/\/$/, '');
  if (c === p) return '';
  return c.startsWith(`${p}/`) ? c.slice(p.length + 1) : null;
}

/** @typedef {{chemin: string, taille: number, ext: string}} FichierArbre */

/** Motif glob (Glob, Grep `glob`) → expression régulière sur un chemin relatif. @param {string} motif */
export function globVersRegex(motif) {
  let m = String(motif ?? '').replace(/\\/g, '/').trim();
  if (!m) return /^$/;
  if (m.startsWith('./')) m = m.slice(2);
  const sansDossier = !m.includes('/');
  let re = '';
  for (let i = 0; i < m.length; i++) {
    const c = m[i];
    if (c === '*' && m[i + 1] === '*') {
      if (m[i + 2] === '/') { re += '(?:.*/)?'; i += 2; } else { re += '.*'; i += 1; }
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else if (c === '{') {
      const fin = m.indexOf('}', i);
      if (fin < 0) { re += '\\{'; continue; }
      re += `(?:${m.slice(i + 1, fin).split(',').map((x) => x.replace(/[.+^$()|[\]\\*?]/g, '\\$&')).join('|')})`;
      i = fin;
    } else re += c.replace(/[.+^$()|[\]\\]/g, '\\$&');
  }
  // « *.js » (sans dossier) vise aussi les sous-dossiers, comme le fait l'outil Grep de Claude avec `glob`.
  return new RegExp(`^${sansDossier ? '(?:.*/)?' : ''}${re}$`, 'i');
}

export const CORRESPONDANCES_MAX = 400;

/** Index des fichiers de l'arbre : chemin → numéro de nœud (les fichiers sont les premiers nœuds de la disposition). */
export class IndexArbre {
  /** @param {FichierArbre[]} fichiers */
  constructor(fichiers) {
    /** @type {FichierArbre[]} */
    this.fichiers = [];
    /** @type {Map<string, number>} */
    this.parCle = new Map();
    for (const f of fichiers) this.ajouter(f.chemin, f.taille, f.ext);
  }

  get taille() { return this.fichiers.length; }

  /**
   * Ajoute un fichier (créé par Write). @param {string} chemin relatif @param {number} [taille] @param {string} [ext]
   * @returns {{index: number, nouveau: boolean}}
   */
  ajouter(chemin, taille = 0, ext) {
    const cle = cleChemin(chemin);
    const deja = this.parCle.get(cle);
    if (deja !== undefined) return { index: deja, nouveau: false };
    const propre = String(chemin).replace(/\\/g, '/').replace(/^\.\//, '');
    const nom = propre.split('/').pop() ?? '';
    const e = ext ?? (nom.includes('.') ? nom.split('.').pop()?.toLowerCase() ?? '' : '');
    this.fichiers.push({ chemin: propre, taille, ext: e });
    this.parCle.set(cle, this.fichiers.length - 1);
    return { index: this.fichiers.length - 1, nouveau: true };
  }

  /** Numéro du fichier visé par un chemin d'événement, ou -1. @param {any} chemin @param {string|null} projet */
  trouver(chemin, projet) {
    const rel = relatifAuProjet(chemin, projet);
    if (rel === null) return -1;
    return this.parCle.get(rel) ?? -1;
  }

  /**
   * Fichiers sous un dossier relatif (« » = tout) dont le chemin (relatif à ce dossier) vérifie `re`.
   * @param {string} dossier clé relative @param {RegExp|null} re @param {number} [max]
   */
  sous(dossier, re, max = CORRESPONDANCES_MAX) {
    const pre = dossier ? `${dossier}/` : '';
    /** @type {number[]} */
    const out = [];
    for (const [cle, i] of this.parCle) {
      if (pre && !cle.startsWith(pre)) continue;
      if (re && !re.test(cle.slice(pre.length))) continue;
      out.push(i);
      if (out.length >= max) break;
    }
    return out;
  }
}

// ───────── Ce que touche une action ─────────

/** @typedef {'lecture'|'modif'|'recherche'|'commande'|'agent'|'autre'} GenreHolo */

const GENRES = /** @type {Record<string, GenreHolo>} */ ({
  Read: 'lecture', NotebookRead: 'lecture',
  Edit: 'modif', Write: 'modif', MultiEdit: 'modif', NotebookEdit: 'modif',
  Grep: 'recherche', Glob: 'recherche', LS: 'recherche',
  Bash: 'commande', PowerShell: 'commande', BashOutput: 'commande',
  Agent: 'agent', Task: 'agent',
});

/** @param {string} nom @returns {GenreHolo} */
export function genreHolo(nom) { return GENRES[nom] ?? 'autre'; }

/**
 * @typedef {Object} Cible
 * @property {GenreHolo} genre
 * @property {number[]} fichiers nœuds touchés (lus, modifiés, trouvés)
 * @property {string|null} dossier dossier balayé par une recherche (clé relative ; « » = racine)
 * @property {string|null} cree fichier créé par Write, absent de l'arbre (chemin relatif à ajouter)
 */

/**
 * Ce que touche un événement `outil` (avant son résultat).
 * @param {{nom: string, entree: any}} ev @param {IndexArbre} index @param {string|null} projet @returns {Cible}
 */
export function cibleOutil(ev, index, projet) {
  const genre = genreHolo(ev.nom);
  const e = ev.entree && typeof ev.entree === 'object' ? ev.entree : {};
  /** @type {Cible} */
  const c = { genre, fichiers: [], dossier: null, cree: null };
  if (genre === 'lecture' || genre === 'modif') {
    const chemin = e.file_path ?? e.notebook_path ?? e.path;
    const i = index.trouver(chemin, projet);
    if (i >= 0) c.fichiers.push(i);
    else if (ev.nom === 'Write' || ev.nom === 'NotebookEdit') {
      const rel = relatifAuProjet(chemin, projet);
      // Seulement dans le projet, et jamais sous un dossier ignoré par l'arbre (node_modules, .git…).
      if (rel && !rel.split('/').some((m) => DOSSIERS_IGNORES.has(m))) {
        // Même chemin relatif, avec la casse d'origine (la clé est en minuscules).
        const n = rel.split('/').length;
        c.cree = String(chemin).replace(/\\/g, '/').split('/').filter((m) => m && m !== '.').slice(-n).join('/');
      }
    }
    return c;
  }
  if (genre === 'recherche') {
    const base = e.path === undefined || e.path === null || e.path === '' ? '' : relatifAuProjet(e.path, projet);
    if (base === null) return c; // recherche hors du projet
    const fichierPrecis = base ? index.parCle.get(base) : undefined;
    if (fichierPrecis !== undefined) { c.fichiers.push(fichierPrecis); c.dossier = base.includes('/') ? base.slice(0, base.lastIndexOf('/')) : ''; return c; }
    c.dossier = base;
    if (ev.nom === 'Glob' && e.pattern) c.fichiers = index.sous(base, globVersRegex(e.pattern));
    else if (ev.nom === 'Grep' && e.glob) c.fichiers = index.sous(base, globVersRegex(e.glob));
    return c;
  }
  if (genre === 'commande') {
    // Fichiers du projet cités dans la commande (« node --test tests/a.test.js ») : éclairés comme lus.
    const jetons = String(e.command ?? '').split(/[\s"'`|&;<>()=]+/).filter((x) => x && /[./\\]/.test(x)).slice(0, 60);
    for (const j of jetons) {
      const i = index.trouver(j, projet);
      if (i >= 0 && !c.fichiers.includes(i)) c.fichiers.push(i);
      if (c.fichiers.length >= 20) break;
    }
    return c;
  }
  return c;
}

/**
 * Fichiers cités dans la sortie d'un Grep / Glob (une ligne par chemin, ou « chemin:ligne:texte »).
 * @param {string} sortie @param {IndexArbre} index @param {string|null} projet @returns {number[]}
 */
export function fichiersDeSortie(sortie, index, projet) {
  /** @type {Set<number>} */
  const vus = new Set();
  for (const brute of String(sortie ?? '').split('\n')) {
    if (vus.size >= CORRESPONDANCES_MAX) break;
    const l = brute.trim();
    if (!l) continue;
    let i = index.trouver(l, projet);
    if (i < 0) {
      // « C:\x\a.js:12:texte » : on coupe au premier « : » qui suit le lecteur.
      const debut = /^[a-zA-Z]:[\\/]/.test(l) ? 2 : 0;
      const deuxPoints = l.indexOf(':', debut);
      if (deuxPoints > debut) i = index.trouver(l.slice(0, deuxPoints), projet);
    }
    if (i >= 0) vus.add(i);
  }
  return [...vus];
}

/** Dossiers que l'arbre ne montre jamais (même liste que serveur/arbre-projet.js). */
export const DOSSIERS_IGNORES = new Set(['node_modules', '.git', '.hg', '.svn', 'dist', 'build', 'out', '.venv', 'venv',
  '__pycache__', '.next', '.nuxt', 'coverage', '.cache', '.parcel-cache', '.turbo', '.pytest_cache', '.mypy_cache',
  '.ruff_cache', '.tox', 'target', '.gradle', '.idea', '.vs', '.vscode-test', '.terraform', '.svelte-kit', '.angular',
  '.expo', 'bower_components']);

// ───────── Disposition (constellation déterministe) ─────────

/** Générateur pseudo-aléatoire à graine (mulberry32) : même graine, même constellation. @param {number} graine */
export function aleatoire(graine) {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Graine stable tirée d'un texte (nom du projet). @param {string} texte */
export function graineDe(texte) {
  let h = 2166136261;
  for (let i = 0; i < texte.length; i++) { h ^= texte.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/**
 * @typedef {Object} Disposition
 * @property {Float32Array} positions x, y, z de chaque nœud : les fichiers d'abord (même numéro que l'index), puis les dossiers
 * @property {Int32Array} parents parent de chaque nœud (-1 pour la racine)
 * @property {Uint8Array} profondeurs
 * @property {number} nbFichiers
 * @property {string[]} dossiers chemin relatif de chaque dossier (le premier, « », est la racine)
 * @property {number} rayon rayon de la sphère qui contient tout
 */

const RAYON_DOSSIER = 2.6;
const PAS_PROFONDEUR = 2.3;
const ECART_FICHIER = 1.25;
const APLATI = 0.72; // un hologramme posé sur son socle : plus large que haut

/**
 * Constellation : la racine au centre, chaque dossier une branche qui part dans sa propre portion du ciel (aire
 * proportionnelle à son nombre de fichiers), ses fichiers en grappe au bout. Le ciel est un rectangle (azimut ×
 * hauteur) découpé récursivement, puis enroulé sur des sphères dont le rayon croît avec la profondeur.
 * @param {FichierArbre[]} fichiers @param {number} graine @returns {Disposition}
 */
export function disposer(fichiers, graine) {
  const alea = aleatoire(graine);
  /** @typedef {{cle: string, nom: string, profondeur: number, sous: Map<string, any>, fichiers: number[], poids: number, index: number}} Dossier */
  /** @type {Dossier} */
  const racine = { cle: '', nom: '', profondeur: 0, sous: new Map(), fichiers: [], poids: 0, index: 0 };
  fichiers.forEach((f, i) => {
    const morceaux = f.chemin.split('/');
    morceaux.pop();
    let d = racine;
    for (const m of morceaux) {
      let s = d.sous.get(m);
      if (!s) { s = { cle: d.cle ? `${d.cle}/${m}` : m, nom: m, profondeur: d.profondeur + 1, sous: new Map(), fichiers: [], poids: 0, index: 0 }; d.sous.set(m, s); }
      d = s;
    }
    d.fichiers.push(i);
  });
  const parNom = (/** @type {Dossier} */ a, /** @type {Dossier} */ b) => (a.nom < b.nom ? -1 : a.nom > b.nom ? 1 : 0);
  /** @param {Dossier} d @returns {number} */
  const peser = (d) => { d.poids = d.fichiers.length; for (const s of d.sous.values()) d.poids += peser(s) + 0.5; return Math.max(d.poids, 1); };
  peser(racine);
  /** @type {Dossier[]} */
  const dossiers = [];
  const file = [racine];
  for (let k = 0; k < file.length; k++) {
    const d = file[k];
    d.index = fichiers.length + dossiers.length;
    dossiers.push(d);
    file.push(...[...d.sous.values()].sort(parNom));
  }

  const total = fichiers.length + dossiers.length;
  const positions = new Float32Array(total * 3);
  const parents = new Int32Array(total).fill(-1);
  const profondeurs = new Uint8Array(total);
  let rayon = 1;
  /** @param {number} i @param {number} u @param {number} v @param {number} r */
  const poser = (i, u, v, r) => {
    const theta = u * Math.PI * 2;
    const phi = Math.acos(1 - 2 * (0.08 + v * 0.84)); // pas tout à fait jusqu'aux pôles
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi) * APLATI;
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    rayon = Math.max(rayon, r);
  };
  const rayonDossier = (/** @type {number} */ p) => (p === 0 ? 0 : RAYON_DOSSIER + (p - 1) * PAS_PROFONDEUR);

  /** @param {Dossier} d @param {number} u0 @param {number} v0 @param {number} u1 @param {number} v1 */
  const placer = (d, u0, v0, u1, v1) => {
    const i = d.index;
    profondeurs[i] = Math.min(255, d.profondeur);
    if (d.profondeur > 0) poser(i, (u0 + u1) / 2, (v0 + v1) / 2, rayonDossier(d.profondeur));
    // Parts : les fichiers du dossier (un bloc, au milieu), puis chaque sous-dossier, au prorata de leur poids.
    /** @type {{poids: number, dossier: Dossier|null}[]} */
    const parts = [...d.sous.values()].sort(parNom).map((s) => ({ poids: s.poids + 0.5, dossier: /** @type {Dossier|null} */ (s) }));
    if (d.fichiers.length) parts.splice(Math.floor(parts.length / 2), 0, { poids: d.fichiers.length, dossier: null });
    const somme = parts.reduce((a, p) => a + p.poids, 0) || 1;
    // Découpe le long du côté le plus long (l'azimut compte double : c'est le tour complet).
    const horizontal = (u1 - u0) * 2 >= (v1 - v0);
    let curseur = horizontal ? u0 : v0;
    const longueur = horizontal ? u1 - u0 : v1 - v0;
    for (const p of parts) {
      const t = (p.poids / somme) * longueur;
      const [a0, b0, a1, b1] = horizontal ? [curseur, v0, curseur + t, v1] : [u0, curseur, u1, curseur + t];
      curseur += t;
      if (p.dossier) { parents[p.dossier.index] = i; placer(p.dossier, a0, b0, a1, b1); continue; }
      // Grappe de fichiers : grille légèrement bousculée dans la portion, un peu plus loin que leur dossier.
      const n = d.fichiers.length;
      const aspect = Math.max(0.2, ((a1 - a0) * 2) / Math.max(1e-6, b1 - b0));
      const colonnes = Math.max(1, Math.round(Math.sqrt(n * aspect)));
      const lignes = Math.ceil(n / colonnes);
      const rBase = rayonDossier(d.profondeur) + ECART_FICHIER;
      d.fichiers.forEach((fi, k) => {
        const cx = (k % colonnes + 0.5 + (alea() - 0.5) * 0.6) / colonnes;
        const cy = (Math.floor(k / colonnes) + 0.5 + (alea() - 0.5) * 0.6) / lignes;
        const r = rBase + (alea() - 0.5) * 0.9 + (n > 40 ? (k % 3) * 0.35 : 0);
        poser(fi, a0 + cx * (a1 - a0), b0 + cy * (b1 - b0), r);
        parents[fi] = i;
        profondeurs[fi] = Math.min(255, d.profondeur + 1);
      });
    }
  };
  placer(racine, 0, 0, 1, 1);
  return { positions, parents, profondeurs, nbFichiers: fichiers.length, dossiers: dossiers.map((d) => d.cle), rayon: rayon + 1 };
}

// ───────── Chaleur, impulsions ─────────

export const DEMI_VIE_CHALEUR = 45; // secondes : une action d'il y a 45 s brille à moitié

/** Chaleur restante après `dt` secondes. @param {number} v @param {number} dt @param {number} [demiVie] */
export function refroidir(v, dt, demiVie = DEMI_VIE_CHALEUR) {
  if (v <= 0) return 0;
  if (dt <= 0) return v;
  const r = v * 0.5 ** (dt / demiVie);
  return r < 0.002 ? 0 : r;
}

/** Quantité de chaleur apportée par une action. @type {Record<GenreHolo, number>} */
export const CHALEUR_PAR_GENRE = { lecture: 0.55, modif: 1, recherche: 0.3, commande: 0.4, agent: 0.45, autre: 0.2 };
export const CHALEUR_MAX = 1.6;

/** Chaleurs des nœuds, mises à jour paresseusement (aucun calcul pour un nœud froid). */
export class Chaleurs {
  /** @param {number} capacite */
  constructor(capacite) {
    this.valeurs = new Float32Array(capacite);
    this.dates = new Float64Array(capacite);
    /** genre dominant : 0 lecture, 1 modif, 2 recherche, 3 autre */
    this.genres = new Uint8Array(capacite);
  }

  /** @param {number} capacite */
  agrandir(capacite) {
    if (capacite <= this.valeurs.length) return;
    const v = new Float32Array(capacite); v.set(this.valeurs); this.valeurs = v;
    const d = new Float64Array(capacite); d.set(this.dates); this.dates = d;
    const g = new Uint8Array(capacite); g.set(this.genres); this.genres = g;
  }

  /** @param {number} i @param {number} t secondes */
  valeur(i, t) { return refroidir(this.valeurs[i], t - this.dates[i]); }

  /** @param {number} i @param {GenreHolo} genre @param {number} t secondes */
  chauffer(i, genre, t) {
    if (i < 0 || i >= this.valeurs.length) return;
    const v = Math.min(CHALEUR_MAX, this.valeur(i, t) + CHALEUR_PAR_GENRE[genre]);
    // Une modification reste « modifiée » tant qu'elle n'est pas refroidie : une lecture ne la masque pas.
    const code = genre === 'modif' ? 1 : genre === 'lecture' ? 0 : genre === 'recherche' ? 2 : 3;
    if (code === 1 || this.genres[i] !== 1 || this.valeur(i, t) < 0.3) this.genres[i] = code;
    this.valeurs[i] = v;
    this.dates[i] = t;
  }

  vider() { this.valeurs.fill(0); this.dates.fill(0); this.genres.fill(0); }
}

/**
 * Intensité d'une impulsion (0 → 1 → 0), en une seule bosse lisse : modification 1,2 s, lecture 0,8 s ;
 * « moins d'animations » : 2,5 s et moitié moins forte. Jamais plus de 2 bosses par seconde (rien qui clignote).
 * @param {number} age secondes depuis l'action @param {GenreHolo} genre @param {boolean} reduit
 */
export function intensiteImpulsion(age, genre, reduit) {
  const duree = reduit ? 2.5 : genre === 'modif' ? 1.2 : 0.8;
  if (age < 0 || age >= duree) return 0;
  const bosse = Math.sin(Math.PI * (age / duree));
  return (reduit ? 0.5 : 1) * bosse * bosse;
}
/** Plus courte durée d'une bosse (secondes) : la fréquence d'impulsion la plus haute est 1 / cette valeur. */
export const IMPULSION_MIN_S = 0.8;

// ───────── Journal des actions par fichier ─────────

/** @typedef {{id: string, nom: string, genre: GenreHolo, t: number, statut: 'cours'|'ok'|'ko'}} ActionFichier */

export class JournalFichiers {
  constructor(parFichier = 20) {
    this.parFichier = parFichier;
    /** @type {Map<number, ActionFichier[]>} */
    this.actions = new Map();
    /** @type {Map<number, number>} dernière action par fichier (pour Tab et « Suivre Claude ») */
    this.derniere = new Map();
    /** @type {Map<number, {lu: boolean, modifie: boolean}>} fichiers lus ou modifiés pendant le tour en cours */
    this.tour = new Map();
    /** @type {Map<string, number[]>} fichiers touchés par chaque action */
    this.parAction = new Map();
  }

  /** @param {number} i @param {ActionFichier} a */
  noter(i, a) {
    const l = this.actions.get(i) ?? [];
    if (!l.some((x) => x.id === a.id)) { l.push(a); if (l.length > this.parFichier) l.shift(); }
    this.actions.set(i, l);
    this.derniere.delete(i);
    this.derniere.set(i, a.t); // en fin de Map : la plus récente
    // « Touchés pendant ce tour » : lus (ou cités par une commande) et modifiés ; un fichier seulement trouvé par
    // une recherche n'a pas été ouvert.
    if (a.genre !== 'recherche') {
      const t = this.tour.get(i) ?? { lu: false, modifie: false };
      if (a.genre === 'modif') t.modifie = true; else t.lu = true;
      this.tour.set(i, t);
    }
    const pa = this.parAction.get(a.id) ?? [];
    if (!pa.includes(i)) pa.push(i);
    this.parAction.set(a.id, pa);
  }

  /** @param {string} id @param {'ok'|'ko'} statut */
  clore(id, statut) {
    for (const i of this.parAction.get(id) ?? []) for (const a of this.actions.get(i) ?? []) if (a.id === id) a.statut = statut;
  }

  /** Nœuds récemment actifs, le plus récent d'abord. @param {number} [n] */
  recents(n = 30) { return [...this.derniere.keys()].reverse().slice(0, n); }

  /** Ids des actions qui ont touché un fichier. @param {number} i */
  idsDe(i) { return (this.actions.get(i) ?? []).map((a) => a.id); }

  nouveauTour() { this.tour.clear(); }

  vider() { this.actions.clear(); this.derniere.clear(); this.tour.clear(); this.parAction.clear(); }
}

/** Numéro suivant dans un cycle (Tab, Maj+Tab), ou -1 en sortant du cycle. @param {number[]} liste @param {number} courant @param {1|-1} sens */
export function suivantCycle(liste, courant, sens) {
  if (!liste.length) return -1;
  const k = liste.indexOf(courant);
  if (k < 0) return sens > 0 ? liste[0] : liste[liste.length - 1];
  const n = k + sens;
  return n < 0 || n >= liste.length ? -1 : liste[n];
}

// ───────── Caméra en orbite ─────────

/** @typedef {{azimut: number, elevation: number, distance: number}} Orbite */
export const ELEVATION_MAX = 1.35;

/** @param {Orbite} o @param {number} dAzimut @param {number} dElevation @returns {Orbite} */
export function tourner(o, dAzimut, dElevation) {
  const e = Math.max(-ELEVATION_MAX, Math.min(ELEVATION_MAX, o.elevation + dElevation));
  let a = (o.azimut + dAzimut) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return { ...o, azimut: a, elevation: e };
}

/** @param {Orbite} o @param {number} facteur > 1 éloigne @param {number} min @param {number} max @returns {Orbite} */
export function zoomer(o, facteur, min, max) {
  return { ...o, distance: Math.max(min, Math.min(max, o.distance * facteur)) };
}

/** Position de la caméra autour de `cible`. @param {Orbite} o @param {number[]} cible @returns {[number, number, number]} */
export function positionCamera(o, cible) {
  const c = Math.cos(o.elevation);
  return [cible[0] + o.distance * c * Math.sin(o.azimut), cible[1] + o.distance * Math.sin(o.elevation), cible[2] + o.distance * c * Math.cos(o.azimut)];
}

// ───────── Jetons des univers ─────────

export const FORMES = ['lueur', 'point', 'anneau', 'carre', 'cube'];
export const DECORS = ['grille', 'anneau', 'sol-neon', 'plancton', 'etoiles', 'papier'];
const COULEUR = /^(#[0-9a-f]{6}|accent|accent2|texte|discret|bordure|lecture|modif|recherche|commande|agent)$/i;

/**
 * @typedef {Object} JetonsHolo
 * @property {string} fond « transparent » ou couleur #rrggbb
 * @property {string} noeud @property {string} dossier @property {string} lien
 * @property {string} lecture @property {string} modif @property {string} recherche @property {string} commande @property {string} agent
 * @property {number} lienOpacite @property {number} lueur @property {number} taille @property {number} rotation rad/s
 * @property {'additive'|'normale'} fusion @property {string} forme @property {string[]} decor
 * @property {boolean} balayage lignes horizontales façon écran holographique (calque CSS)
 * @property {number} pixel 1 = net ; 2 à 4 = image rendue en gros pixels (8-bit)
 */

/** Jetons par défaut : lisibles partout ; les couleurs nommées viennent du thème (accent, couleurs des actions). */
export const JETONS_DEFAUT = /** @type {JetonsHolo} */ ({
  fond: 'transparent', noeud: 'accent', dossier: 'texte', lien: 'accent', lecture: 'lecture', modif: 'modif',
  recherche: 'recherche', commande: 'commande', agent: 'agent', lienOpacite: 0.22, lueur: 0.8, taille: 1,
  rotation: 0.05, fusion: 'additive', forme: 'lueur', decor: ['grille'], balayage: false, pixel: 1,
});

/**
 * Jetons d'un univers (`hologramme` de son univers.json), complétés et bornés : une valeur invalide prend le défaut.
 * @param {any} brut @param {Partial<JetonsHolo>} [defaut] @returns {JetonsHolo}
 */
export function jetonsHologramme(brut, defaut = {}) {
  /** @type {any} */
  const d = { ...JETONS_DEFAUT, ...defaut };
  const b = brut && typeof brut === 'object' && !Array.isArray(brut) ? brut : {};
  const couleur = (/** @type {string} */ k) => (typeof b[k] === 'string' && COULEUR.test(b[k]) ? b[k] : d[k]);
  const nombre = (/** @type {string} */ k, /** @type {number} */ min, /** @type {number} */ max) => (typeof b[k] === 'number' && Number.isFinite(b[k]) ? Math.max(min, Math.min(max, b[k])) : d[k]);
  return {
    fond: b.fond === 'transparent' || (typeof b.fond === 'string' && /^#[0-9a-f]{6}$/i.test(b.fond)) ? b.fond : d.fond,
    noeud: couleur('noeud'), dossier: couleur('dossier'), lien: couleur('lien'), lecture: couleur('lecture'),
    modif: couleur('modif'), recherche: couleur('recherche'), commande: couleur('commande'), agent: couleur('agent'),
    lienOpacite: nombre('lienOpacite', 0.03, 0.8), lueur: nombre('lueur', 0, 1.5), taille: nombre('taille', 0.4, 2.5),
    rotation: nombre('rotation', 0, 0.3),
    fusion: b.fusion === 'normale' || b.fusion === 'additive' ? b.fusion : d.fusion,
    forme: FORMES.includes(b.forme) ? b.forme : d.forme,
    decor: Array.isArray(b.decor) ? b.decor.filter((/** @type {any} */ x) => DECORS.includes(x)).slice(0, 4) : d.decor,
    balayage: typeof b.balayage === 'boolean' ? b.balayage : d.balayage,
    pixel: Math.round(nombre('pixel', 1, 4)),
  };
}

// ───────── Ressources à libérer ─────────

/**
 * Tient la liste de tout ce que la scène crée (géométries, matériaux, textures, moteur de rendu, écouteurs,
 * images d'animation, observateurs) et libère tout d'un coup. `liberer()` est sans effet la seconde fois ; ce qui
 * est confié après la libération est libéré aussitôt (un import paresseux qui arrive trop tard ne fuit pas).
 */
export class Ressources {
  constructor() {
    /** @type {{dispose: () => void}[]} */ this.objets = [];
    /** @type {(() => void)[]} */ this.annulations = [];
    this.libere = false;
  }

  /** @template {{dispose: () => void}} T @param {T} objet @returns {T} */
  garder(objet) { if (this.libere) objet.dispose(); else this.objets.push(objet); return objet; }

  /** @param {EventTarget} cible @param {string} type @param {any} fn @param {any} [options] */
  ecouter(cible, type, fn, options) {
    if (this.libere) return;
    cible.addEventListener(type, fn, options);
    this.annulations.push(() => cible.removeEventListener(type, fn, options));
  }

  /** Fonction d'annulation quelconque (cancelAnimationFrame, observer.disconnect…). @param {() => void} fn */
  auRetrait(fn) { if (this.libere) fn(); else this.annulations.push(fn); }

  get enCours() { return this.objets.length + this.annulations.length; }

  /** @returns {{objets: number, annulations: number}} */
  liberer() {
    if (this.libere) return { objets: 0, annulations: 0 };
    this.libere = true;
    const r = { objets: this.objets.length, annulations: this.annulations.length };
    for (const fn of this.annulations.splice(0).reverse()) { try { fn(); } catch { /* déjà retiré */ } }
    for (const o of this.objets.splice(0).reverse()) { try { o.dispose(); } catch { /* déjà libéré */ } }
    return r;
  }
}
