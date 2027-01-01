// @ts-check
// Hologramme 3D du projet : la scène three.js (chargée seulement quand l'hologramme est visible, voir hologramme-ui.js).
// Un appel de dessin pour tous les nœuds (Points, ou un InstancedMesh de cubes pour « Pixel »), un pour les liens,
// un pour les effets (ondes, balayages, pistes de sous-agent) ; lueurs par sprites additifs, sans post-traitement.
// Tout ce qui est créé passe par `Ressources` et est libéré par `liberer()` (moteur de rendu, contexte WebGL compris).

import * as THREE from './vendor/three/three.module.min.js';
import {
  Ressources, intensiteImpulsion, tourner, zoomer, positionCamera, refroidir, CHALEUR_MAX,
} from './hologramme-logique.js';

/** @typedef {import('./hologramme-logique.js').JetonsHolo} JetonsHolo */
/** @typedef {import('./hologramme-logique.js').Disposition} Disposition */
/** @typedef {import('./hologramme-logique.js').GenreHolo} GenreHolo */

// Les shaders écrivent les couleurs du thème telles quelles (sRGB) : pas de conversion de couleurs.
THREE.ColorManagement.enabled = false;

const CAPACITE_EFFETS = 384;
/**
 * Fusion « additive » qui ne noircit jamais le fond de la page : les shaders écrivent des couleurs prémultipliées
 * (couleur × intensité, intensité) et tout s'ajoute (le canvas est transparent, prémultiplié).
 * @param {boolean} additif
 */
const fusion = (additif) => (additif
  ? { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor }
  : { blending: THREE.NormalBlending });
const DEPLACEMENT_CLIC = 5; // px : au-delà, c'est une rotation, pas un clic
const RAYON_SURVOL = 16; // px
const FORMES = { lueur: 0, point: 1, anneau: 2, carre: 3, cube: 4 };
/** Taille du sprite selon la forme : la lueur n'occupe qu'un tiers de son sprite (le reste est son halo). */
const TAILLE_FORME = { lueur: 1, point: 0.4, anneau: 0.62, carre: 0.42, cube: 1 };
const TYPES_EFFET = { onde: 0, balayage: 1, piste: 2, racine: 3 };
const DUREES_EFFET = [1.6, 1.4, 1.1, 2.0]; // par type (secondes)

// ───────── Shaders (GLSL compilé par WebGL : ni eval ni new Function) ─────────

const NOEUDS_VS = /* glsl */`
attribute float aTaille;
attribute float aChaleur;
attribute float aGenre;
attribute float aImpulsion;
attribute float aDossier;
attribute float aSelection;
uniform float uEchelle;
uniform float uTaille;
varying float vChaleur;
varying float vGenre;
varying float vImpulsion;
varying float vDossier;
varying float vSelection;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float t = aTaille * uTaille * (1.0 + 0.55 * min(aChaleur, 1.6) + 1.1 * aImpulsion + 0.9 * aSelection);
  gl_PointSize = clamp(t * uEchelle * 0.11 / max(-mv.z, 0.1), 1.5, 72.0);
  gl_Position = projectionMatrix * mv;
  vChaleur = aChaleur; vGenre = aGenre; vImpulsion = aImpulsion; vDossier = aDossier; vSelection = aSelection;
}`;

const NOEUDS_FS = /* glsl */`
uniform vec3 uFichier;
uniform vec3 uDossierC;
uniform vec3 uLecture;
uniform vec3 uModif;
uniform vec3 uRecherche;
uniform vec3 uAutre;
uniform float uLueur;
uniform float uForme;
uniform float uAdditif;
varying float vChaleur;
varying float vGenre;
varying float vImpulsion;
varying float vDossier;
varying float vSelection;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p);
  float coeur; float halo;
  if (uForme < 0.5) {            // lueur : cœur net + halo doux
    coeur = smoothstep(0.17, 0.09, d);
    halo = pow(max(0.0, 1.0 - d * 2.0), 2.6) * uLueur * 0.55;
  } else if (uForme < 1.5) {     // point net (VS Code, encre)
    coeur = smoothstep(0.5, 0.40, d); halo = 0.0;
  } else if (uForme < 2.5) {     // anneau de phosphore
    coeur = smoothstep(0.08, 0.0, abs(d - 0.32)) + smoothstep(0.1, 0.04, d) * 0.6;
    halo = pow(max(0.0, 1.0 - d * 2.0), 3.0) * uLueur * 0.6;
  } else {                       // carré
    vec2 q = abs(p);
    coeur = step(max(q.x, q.y), 0.38); halo = 0.0;
  }
  float a = clamp(coeur + halo, 0.0, 1.0);
  if (a < 0.01) discard;
  vec3 g = vGenre < 0.5 ? uLecture : vGenre < 1.5 ? uModif : vGenre < 2.5 ? uRecherche : uAutre;
  vec3 base = mix(uFichier, uDossierC, vDossier);
  float h = clamp(vChaleur, 0.0, 1.0);
  vec3 c = mix(base, g, h);
  c += (g * 0.6 + 0.25) * vImpulsion * uAdditif;   // une modification « chauffe à blanc » doucement
  c = mix(c, vec3(1.0), 0.35 * vSelection * uAdditif);
  float repos = mix(0.55, 0.95, vDossier);
  float alpha = a * clamp(repos + 0.45 * h + vImpulsion + vSelection, 0.0, 1.0);
  gl_FragColor = uAdditif > 0.5 ? vec4(c * alpha, alpha * 0.6) : vec4(c, alpha);
}`;

const LIENS_VS = /* glsl */`
attribute float aChaleur;
varying float vChaleur;
void main() { vChaleur = aChaleur; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const LIENS_FS = /* glsl */`
uniform vec3 uCouleur;
uniform vec3 uChaud;
uniform float uOpacite;
uniform float uAdditif;
varying float vChaleur;
void main() {
  float h = clamp(vChaleur, 0.0, 1.0);
  vec3 c = mix(uCouleur, uChaud, h);
  float a = clamp(uOpacite + 0.6 * h, 0.0, 1.0);
  gl_FragColor = uAdditif > 0.5 ? vec4(c * a, a * 0.5) : vec4(c, a);
}`;

const EFFETS_VS = /* glsl */`
attribute float aDebut;
attribute float aType;
attribute vec3 aCouleur;
attribute float aEchelle;
uniform float uTemps;
uniform float uEchelle;
uniform vec4 uDurees;
varying float vAge;
varying float vType;
varying vec3 vCouleur;
void main() {
  float duree = aType < 0.5 ? uDurees.x : aType < 1.5 ? uDurees.y : aType < 2.5 ? uDurees.z : uDurees.w;
  float age = (uTemps - aDebut) / duree;
  vAge = age; vType = aType; vCouleur = aCouleur;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float taille = aType < 0.5 ? mix(10.0, 70.0, age) : aType < 1.5 ? mix(6.0, 26.0, age) : aType < 2.5 ? 9.0 : mix(20.0, 160.0, age);
  gl_PointSize = (age < 0.0 || age > 1.0) ? 0.0 : clamp(taille * aEchelle * uEchelle / max(-mv.z, 0.1) * 0.08, 1.0, 256.0);
  gl_Position = projectionMatrix * mv;
}`;

const EFFETS_FS = /* glsl */`
uniform float uAdditif;
varying float vAge;
varying float vType;
varying vec3 vCouleur;
void main() {
  if (vAge < 0.0 || vAge > 1.0) discard;
  float d = length(gl_PointCoord - 0.5);
  float a;
  if (vType < 0.5 || vType > 2.5) a = smoothstep(0.06, 0.0, abs(d - 0.44)) * (1.0 - vAge);   // onde
  else if (vType < 1.5) a = smoothstep(0.5, 0.0, d) * sin(3.14159 * vAge) * 0.8;               // balayage
  else a = smoothstep(0.5, 0.05, d) * (1.0 - vAge);                                             // piste
  if (a < 0.01) discard;
  gl_FragColor = uAdditif > 0.5 ? vec4(vCouleur * a, a * 0.6) : vec4(vCouleur, a);
}`;

const PLANCTON_VS = /* glsl */`
attribute float aGraine;
uniform float uTemps;
uniform float uEchelle;
varying float vLueur;
void main() {
  vec3 p = position + vec3(sin(uTemps * 0.11 + aGraine * 6.0), sin(uTemps * 0.07 + aGraine * 9.0) * 0.6, cos(uTemps * 0.09 + aGraine * 4.0)) * 0.8;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vLueur = 0.35 + 0.35 * sin(uTemps * 0.6 + aGraine * 40.0);
  gl_PointSize = clamp(3.0 * uEchelle / max(-mv.z, 0.1) * 0.08, 1.0, 6.0);
  gl_Position = projectionMatrix * mv;
}`;

const PLANCTON_FS = /* glsl */`
uniform vec3 uCouleur;
varying float vLueur;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d) * vLueur;
  gl_FragColor = vec4(uCouleur * a, a * 0.5);
}`;

const CUBES_VS = /* glsl */`
attribute float aSelection;
varying vec3 vCouleur;
varying float vOmbre;
void main() {
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  vOmbre = normal.y > 0.5 ? 1.0 : normal.y < -0.5 ? 0.45 : (abs(normal.x) > 0.5 ? 0.78 : 0.62);
  vCouleur = instanceColor;
  gl_Position = projectionMatrix * mv;
}`;

const CUBES_FS = /* glsl */`
varying vec3 vCouleur;
varying float vOmbre;
void main() { gl_FragColor = vec4(vCouleur * vOmbre, 1.0); }`;

// ───────── Couleurs du thème ─────────

const VARIABLES = {
  accent: '--accent', accent2: '--accent-2', texte: '--text', discret: '--text-muted', bordure: '--border',
  lecture: '--kind-lecture', modif: '--kind-modif', recherche: '--kind-recherche', commande: '--kind-commande', agent: '--kind-agent',
};

/** Couleur CSS quelconque (hex, rgb(), oklch()…) → THREE.Color, en passant par un canvas 2D. */
/** @type {CanvasRenderingContext2D|null} un seul petit canvas pour toute la vie de la page */
let pinceau = null;
function lecteurCouleurs() {
  if (!pinceau) {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    pinceau = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d', { willReadFrequently: true }));
  }
  const g = pinceau;
  const style = getComputedStyle(document.documentElement);
  /** @param {string} jeton @param {string} [secours] */
  return (jeton, secours = '#7fdcff') => {
    let v = jeton;
    if (!jeton.startsWith('#')) v = style.getPropertyValue(VARIABLES[/** @type {keyof VARIABLES} */ (jeton)] ?? '').trim() || secours;
    g.clearRect(0, 0, 1, 1);
    g.fillStyle = secours;
    g.fillStyle = v;
    g.fillRect(0, 0, 1, 1);
    const [r, v2, b] = g.getImageData(0, 0, 1, 1).data;
    return new THREE.Color(r / 255, v2 / 255, b / 255);
  };
}

// ───────── La scène ─────────

/**
 * @typedef {Object} OptionsScene
 * @property {JetonsHolo} jetons
 * @property {() => boolean} reduit moins d'animations
 * @property {(i: number, x: number, y: number) => void} [surSurvol] i = -1 : plus rien sous la souris
 * @property {(i: number) => void} [surClic]
 * @property {(i: number) => void} [surDoubleClic]
 * @property {() => void} [surPerdu] contexte WebGL perdu
 * @property {() => void} [surRestaure] contexte WebGL rendu par le navigateur
 * @property {() => void} [surImage] après chaque image dessinée
 */

export class SceneHologramme {
  /** @param {HTMLElement} hote @param {OptionsScene} o */
  constructor(hote, o) {
    this.hote = hote;
    this.o = o;
    this.r = new Ressources();
    // Une erreur en cours de route (shader, effets…) ne laisse ni canvas, ni contexte WebGL, ni écouteur derrière elle.
    try { this.#initialiser(hote, o); } catch (err) { this.r.liberer(); throw err; }
  }

  /** @param {HTMLElement} hote @param {OptionsScene} o */
  #initialiser(hote, o) {
    this.j = o.jetons;
    const couleur = lecteurCouleurs();
    this.couleurs = {
      fichier: couleur(this.j.noeud), dossier: couleur(this.j.dossier), lien: couleur(this.j.lien),
      lecture: couleur(this.j.lecture), modif: couleur(this.j.modif), recherche: couleur(this.j.recherche),
      commande: couleur(this.j.commande), agent: couleur(this.j.agent), accent: couleur('accent'),
    };
    this.additif = this.j.fusion === 'additive';
    const canvas = document.createElement('canvas');
    canvas.className = 'holo-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    // Lève une erreur si WebGL est indisponible : l'appelant montre alors la liste accessible.
    this.rendu = new THREE.WebGLRenderer({ canvas, antialias: this.j.pixel === 1, alpha: true, powerPreference: 'low-power', preserveDrawingBuffer: false });
    this.r.auRetrait(() => { this.rendu.dispose(); this.rendu.forceContextLoss(); canvas.remove(); });
    this.rendu.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.rendu.setClearColor(this.j.fond === 'transparent' ? 0x000000 : new THREE.Color(this.j.fond), this.j.fond === 'transparent' ? 0 : 1);
    hote.prepend(canvas);
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(48, 1, 0.1, 500);
    this.orbite = { azimut: 0.6, elevation: 0.42, distance: 30 };
    this.cible = [0, 0, 0];
    this.cibleVoulue = [0, 0, 0];
    this.distanceVoulue = 30;
    this.distanceBase = 30;
    this.temps = 0;
    this.derniereInteraction = -1e9;
    this.suivi = -1;
    this.selection = -1;
    this.survol = -1;
    /** @type {Map<number, {debut: number, genre: GenreHolo}>} */
    this.impulsions = new Map();
    this.effetSuivant = 0;
    this.racine = 0;
    this.n = 0; // nœuds affichés
    this.nbFichiers = 0;
    /** @type {Float32Array|null} */ this.depart = null;
    /** @type {Float32Array|null} */ this.arrivee = null;
    this.transition = 1;
    this.#creerEffets();
    this.#ecouter();
    const ro = new ResizeObserver(() => this.#redimensionner());
    ro.observe(hote);
    this.r.auRetrait(() => ro.disconnect());
    this.#redimensionner();
    this.image = 0;
    const boucle = (/** @type {number} */ ms) => {
      this.image = requestAnimationFrame(boucle);
      this.#pas(ms / 1000);
    };
    this.image = requestAnimationFrame(boucle);
    this.r.auRetrait(() => cancelAnimationFrame(this.image));
    // Contexte WebGL perdu (pilote réinitialisé, veille, trop de contextes) : l'interface reconstruit la scène.
    this.r.ecouter(canvas, 'webglcontextlost', (/** @type {Event} */ e) => { e.preventDefault(); this.perdu = true; queueMicrotask(() => this.o.surPerdu?.()); });
    this.r.ecouter(canvas, 'webglcontextrestored', () => { queueMicrotask(() => this.o.surRestaure?.()); });
  }

  // ───────── Arbre ─────────

  /**
   * Pose (ou remplace) la constellation. Les nœuds déjà là glissent vers leur nouvelle place.
   * @param {Disposition} d @param {import('./hologramme-logique.js').FichierArbre[]} fichiers
   * @param {{source?: Int32Array, sansEclosion?: boolean}} [o] `source[i]` : ancien numéro du nœud i (-1 : nouveau) ;
   *   `sansEclosion` : la vue est reprise telle quelle (scène reconstruite)
   */
  poserArbre(d, fichiers, o = {}) {
    const n = d.positions.length / 3;
    const ancien = this.positions;
    const ancienN = this.n;
    this.disposition = d;
    this.n = n;
    this.nbFichiers = d.nbFichiers;
    this.racine = d.nbFichiers; // premier dossier = racine
    this.distanceBase = Math.max(12, d.rayon * 2.05);
    if (o.sansEclosion) { /* la vue reprise garde sa distance */ } else if (!this.dejaPose) { this.orbite.distance = this.distanceBase * 1.25; this.distanceVoulue = this.distanceBase; }
    else this.distanceVoulue = this.distanceBase;
    // Positions : départ = ancienne place (fichiers et dossiers gardés par numéro), sinon la racine.
    const depart = new Float32Array(n * 3);
    if (o.sansEclosion) {
      depart.set(d.positions);
    } else if (ancien && this.dejaPose) {
      const centre = [0, 0, 0];
      for (let i = 0; i < n; i++) {
        const k = o.source ? o.source[i] : i < d.nbFichiers ? (i < this.ancienNbFichiers ? i : -1) : this.ancienNbFichiers + (i - d.nbFichiers);
        if (k >= 0 && k < ancienN) depart.set(ancien.subarray(k * 3, k * 3 + 3), i * 3);
        else { // nouveau nœud : il part de son dossier (ou du centre)
          const p = d.parents[i];
          const kp = p >= 0 && o.source ? o.source[p] : -1;
          depart.set(kp >= 0 && kp < ancienN ? ancien.subarray(kp * 3, kp * 3 + 3) : centre, i * 3);
        }
      }
    } else {
      for (let i = 0; i < n * 3; i++) depart[i] = d.positions[i] * 0.05; // éclosion depuis le centre
    }
    this.ancienNbFichiers = d.nbFichiers;
    this.depart = depart;
    this.arrivee = d.positions;
    this.positions = new Float32Array(depart);
    this.transition = o.sansEclosion ? 1 : 0;
    this.dejaPose = true;
    this.sale = true;
    this.#construireNoeuds(fichiers);
    this.#construireLiens();
    this.#construireDecor();
  }

  #construireNoeuds(/** @type {import('./hologramme-logique.js').FichierArbre[]} */ fichiers) {
    const d = /** @type {Disposition} */ (this.disposition);
    const n = this.n;
    this.#retirer('noeuds');
    const tailles = new Float32Array(n);
    const dossier = new Float32Array(n);
    const nbEnfants = new Float32Array(n);
    for (let i = 0; i < n; i++) if (d.parents[i] >= 0) nbEnfants[d.parents[i]]++;
    for (let i = 0; i < n; i++) {
      if (i < d.nbFichiers) {
        const t = fichiers[i]?.taille ?? 0;
        tailles[i] = 3.2 + Math.min(3.4, Math.log10(1 + t) * 0.75);
      } else {
        dossier[i] = 1;
        tailles[i] = (i === this.racine ? 13 : 6.5) + Math.min(7, Math.sqrt(nbEnfants[i]) * 0.9);
      }
    }
    this.chaleursNoeuds = new Float32Array(n);
    this.genresNoeuds = new Float32Array(n);
    this.impulsionsNoeuds = new Float32Array(n);
    this.selectionNoeuds = new Float32Array(n);
    this.taillesNoeuds = tailles;
    this.cleSelection = null;
    this.chaleurSale = true;
    if (this.j.forme === 'cube') { this.#construireCubes(tailles, dossier); return; }
    const g = new THREE.BufferGeometry();
    const attr = (/** @type {string} */ nom, /** @type {Float32Array} */ t, /** @type {number} */ k, dyn = false) => {
      const a = new THREE.BufferAttribute(t, k);
      if (dyn) a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(nom, a);
      return a;
    };
    this.aPosition = attr('position', /** @type {Float32Array} */ (this.positions), 3, true);
    attr('aTaille', tailles, 1);
    attr('aDossier', dossier, 1);
    this.aChaleur = attr('aChaleur', this.chaleursNoeuds, 1, true);
    this.aGenre = attr('aGenre', this.genresNoeuds, 1, true);
    this.aImpulsion = attr('aImpulsion', this.impulsionsNoeuds, 1, true);
    this.aSelection = attr('aSelection', this.selectionNoeuds, 1, true);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), d.rayon * 1.2);
    const c = this.couleurs;
    const m = new THREE.ShaderMaterial({
      vertexShader: NOEUDS_VS, fragmentShader: NOEUDS_FS, transparent: true, depthWrite: false,
      ...fusion(this.additif),
      uniforms: {
        uEchelle: { value: 400 }, uTaille: { value: this.j.taille * (TAILLE_FORME[/** @type {keyof TAILLE_FORME} */ (this.j.forme)] ?? 1) },
        uFichier: { value: c.fichier }, uDossierC: { value: c.dossier }, uLecture: { value: c.lecture },
        uModif: { value: c.modif }, uRecherche: { value: c.recherche }, uAutre: { value: c.commande },
        uLueur: { value: this.j.lueur }, uForme: { value: FORMES[/** @type {keyof FORMES} */ (this.j.forme)] ?? 0 },
        uAdditif: { value: this.additif ? 1 : 0 },
      },
    });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    pts.renderOrder = 1; // par-dessus les liens (fusion normale : Sobre, Zen)
    this.#ajouter('noeuds', pts, g, m);
    this.materiauNoeuds = m;
  }

  /** « Pixel » : un cube par nœud (InstancedMesh, un seul appel de dessin), ombré face par face. @param {Float32Array} tailles @param {Float32Array} dossier */
  #construireCubes(tailles, dossier) {
    const n = this.n;
    const g = new THREE.BoxGeometry(1, 1, 1);
    const m = new THREE.ShaderMaterial({ vertexShader: CUBES_VS, fragmentShader: CUBES_FS });
    const mesh = new THREE.InstancedMesh(g, m, n);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    this.cubes = mesh;
    this.cubesDossier = dossier;
    this.#ajouter('noeuds', mesh, g, m);
    this.#majCubes(true);
  }

  #majCubes(toutes = false) {
    const mesh = this.cubes;
    if (!mesh) return;
    const p = /** @type {Float32Array} */ (this.positions);
    const mat = new THREE.Matrix4();
    const c = new THREE.Color();
    const cl = this.couleurs;
    const genres = [cl.lecture, cl.modif, cl.recherche, cl.commande];
    for (let i = 0; i < this.n; i++) {
      const h = Math.min(1, this.chaleursNoeuds[i]);
      const imp = this.impulsionsNoeuds[i];
      const sel = this.selectionNoeuds[i];
      if (!toutes && h === 0 && imp === 0 && sel === 0 && !this.cubesSales?.[i] && this.transition >= 1) continue;
      const dossier = /** @type {Float32Array} */ (this.cubesDossier)[i];
      const s = (dossier ? 0.034 : 0.05) * this.taillesNoeuds[i] * this.j.taille * (1 + 0.5 * h + 0.8 * imp + 0.6 * sel);
      mat.makeScale(s, s, s).setPosition(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
      mesh.setMatrixAt(i, mat);
      c.copy(dossier ? cl.dossier : cl.fichier).multiplyScalar(dossier ? 1 : 0.75).lerp(genres[this.genresNoeuds[i]] ?? cl.lecture, h);
      if (imp > 0 || sel > 0) c.lerp(new THREE.Color(1, 1, 1), 0.3 * Math.max(imp, sel));
      mesh.setColorAt(i, c);
    }
    this.cubesSales = new Uint8Array(this.n);
    for (let i = 0; i < this.n; i++) if (this.chaleursNoeuds[i] > 0 || this.impulsionsNoeuds[i] > 0 || this.selectionNoeuds[i] > 0) this.cubesSales[i] = 1;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  #construireLiens() {
    const d = /** @type {Disposition} */ (this.disposition);
    this.#retirer('liens');
    /** @type {number[]} */
    const paires = [];
    for (let i = 0; i < this.n; i++) if (d.parents[i] >= 0) paires.push(i, d.parents[i]);
    this.paires = Int32Array.from(paires);
    const g = new THREE.BufferGeometry();
    this.liensPositions = new Float32Array(paires.length * 3);
    this.liensChaleur = new Float32Array(paires.length);
    const aP = new THREE.BufferAttribute(this.liensPositions, 3);
    aP.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', aP);
    const aC = new THREE.BufferAttribute(this.liensChaleur, 1);
    aC.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aChaleur', aC);
    this.aLiensPosition = aP;
    this.aLiensChaleur = aC;
    const m = new THREE.ShaderMaterial({
      vertexShader: LIENS_VS, fragmentShader: LIENS_FS, transparent: true, depthWrite: false,
      ...fusion(this.additif),
      uniforms: {
        uCouleur: { value: this.couleurs.lien }, uChaud: { value: this.couleurs.lecture },
        uOpacite: { value: this.j.lienOpacite }, uAdditif: { value: this.additif ? 1 : 0 },
      },
    });
    const lignes = new THREE.LineSegments(g, m);
    lignes.frustumCulled = false;
    this.#ajouter('liens', lignes, g, m);
    this.#majLiensPositions();
  }

  #majLiensPositions() {
    const p = /** @type {Float32Array} */ (this.positions);
    const lp = this.liensPositions;
    const paires = this.paires;
    if (!lp || !paires) return;
    for (let k = 0; k < paires.length; k++) {
      const i = paires[k];
      lp[k * 3] = p[i * 3]; lp[k * 3 + 1] = p[i * 3 + 1]; lp[k * 3 + 2] = p[i * 3 + 2];
    }
    if (this.aLiensPosition) this.aLiensPosition.needsUpdate = true;
  }

  // ───────── Décor (socle, grille, plancton…) ─────────

  #construireDecor() {
    this.#retirer('decor');
    const d = /** @type {Disposition} */ (this.disposition);
    const R = d.rayon;
    const sol = -R * 0.85;
    const groupe = new THREE.Group();
    this.decor = groupe;
    const cl = this.couleurs;
    const ligne = (/** @type {number[]} */ pts, /** @type {THREE.Color} */ couleur, /** @type {number} */ opacite) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const m = new THREE.LineBasicMaterial({ color: couleur, transparent: true, opacity: opacite, depthWrite: false, blending: this.additif ? THREE.AdditiveBlending : THREE.NormalBlending, premultipliedAlpha: false });
      this.r.garder(g); this.r.garder(m);
      const l = new THREE.LineSegments(g, m);
      l.frustumCulled = false;
      return l;
    };
    const cercle = (/** @type {number[]} */ pts, /** @type {number} */ r, /** @type {number} */ y, segments = 96, tirets = false) => {
      for (let k = 0; k < segments; k++) {
        if (tirets && k % 2) continue;
        const a0 = (k / segments) * Math.PI * 2, a1 = ((k + 1) / segments) * Math.PI * 2;
        pts.push(Math.cos(a0) * r, y, Math.sin(a0) * r, Math.cos(a1) * r, y, Math.sin(a1) * r);
      }
    };
    for (const nom of this.j.decor) {
      if (nom === 'grille') {
        /** @type {number[]} */ const pts = [];
        for (let k = 1; k <= 5; k++) cercle(pts, (R * 1.2 * k) / 5, sol, 96);
        for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; pts.push(Math.cos(a) * R * 0.24, sol, Math.sin(a) * R * 0.24, Math.cos(a) * R * 1.2, sol, Math.sin(a) * R * 1.2); }
        groupe.add(ligne(pts, cl.lien, this.additif ? 0.16 : 0.22));
      } else if (nom === 'anneau') {
        // Socle holographique : anneaux à graduations, qui tournent lentement en sens contraires.
        /** @type {number[]} */ const a = [];
        cercle(a, R * 1.05, sol, 128);
        cercle(a, R * 1.12, sol, 64, true);
        for (let k = 0; k < 72; k++) { const t = (k / 72) * Math.PI * 2; const l = k % 6 ? 0.03 : 0.08; a.push(Math.cos(t) * R * 1.16, sol, Math.sin(t) * R * 1.16, Math.cos(t) * R * (1.16 + l), sol, Math.sin(t) * R * (1.16 + l)); }
        const anneau = ligne(a, cl.accent, 0.55);
        anneau.userData.rotation = 0.06;
        /** @type {number[]} */ const b = [];
        cercle(b, R * 0.62, sol + 0.02, 48, true);
        cercle(b, R * 0.3, sol + 0.02, 64);
        const interieur = ligne(b, cl.accent, 0.4);
        interieur.userData.rotation = -0.11;
        groupe.add(anneau, interieur);
      } else if (nom === 'sol-neon') {
        // Sol quadrillé qui défile vers l'horizon (Synthwave).
        /** @type {number[]} */ const pts = [];
        const L = R * 3, pas = R / 4;
        for (let x = -L; x <= L + 1e-6; x += pas) pts.push(x, sol, -L, x, sol, L);
        for (let z = -L; z <= L + 1e-6; z += pas) pts.push(-L, sol, z, L, sol, z);
        const s = ligne(pts, cl.accent, 0.5);
        s.userData.defile = pas;
        groupe.add(s);
        /** @type {number[]} */ const h = [];
        cercle(h, R * 3, sol, 160);
        groupe.add(ligne(h, cl.agent, 0.5));
      } else if (nom === 'plancton' || nom === 'etoiles') {
        const nb = nom === 'plancton' ? 700 : 500;
        const pos = new Float32Array(nb * 3);
        const graine = new Float32Array(nb);
        let a = 12345;
        const alea = () => { a = (a * 1103515245 + 12345) >>> 0; return a / 4294967296; };
        for (let k = 0; k < nb; k++) {
          const r = R * (nom === 'plancton' ? 0.4 + alea() * 1.6 : 3 + alea() * 2);
          const t = alea() * Math.PI * 2, ph = Math.acos(2 * alea() - 1);
          pos[k * 3] = r * Math.sin(ph) * Math.cos(t); pos[k * 3 + 1] = r * Math.cos(ph) * 0.8; pos[k * 3 + 2] = r * Math.sin(ph) * Math.sin(t);
          graine[k] = alea();
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        g.setAttribute('aGraine', new THREE.BufferAttribute(graine, 1));
        const m = new THREE.ShaderMaterial({
          vertexShader: PLANCTON_VS, fragmentShader: PLANCTON_FS, transparent: true, depthWrite: false, ...fusion(true),
          uniforms: { uTemps: { value: 0 }, uEchelle: { value: 400 }, uCouleur: { value: nom === 'plancton' ? cl.recherche : cl.discret ?? cl.dossier } },
        });
        this.r.garder(g); this.r.garder(m);
        const p = new THREE.Points(g, m);
        p.frustumCulled = false;
        p.userData.plancton = m;
        groupe.add(p);
      }
    }
    this.scene.add(groupe);
    this.parties.decor = { objet: groupe };
  }

  // ───────── Effets (ondes, balayages, pistes) ─────────

  #creerEffets() {
    this.parties = /** @type {Record<string, {objet: THREE.Object3D, g?: THREE.BufferGeometry, m?: THREE.Material}>} */ ({});
    this.r.auRetrait(() => { for (const k of Object.keys(this.parties)) this.#retirer(k); });
    const n = CAPACITE_EFFETS;
    const g = new THREE.BufferGeometry();
    this.ePos = new Float32Array(n * 3);
    this.eDebut = new Float32Array(n).fill(-1e6);
    this.eType = new Float32Array(n);
    this.eCouleur = new Float32Array(n * 3);
    this.eEchelle = new Float32Array(n).fill(1);
    const attr = (/** @type {string} */ nom, /** @type {Float32Array} */ t, /** @type {number} */ k) => {
      const a = new THREE.BufferAttribute(t, k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(nom, a); return a;
    };
    this.eAttrs = [attr('position', this.ePos, 3), attr('aDebut', this.eDebut, 1), attr('aType', this.eType, 1), attr('aCouleur', this.eCouleur, 3), attr('aEchelle', this.eEchelle, 1)];
    const m = new THREE.ShaderMaterial({
      vertexShader: EFFETS_VS, fragmentShader: EFFETS_FS, transparent: true, depthWrite: false,
      ...fusion(this.additif),
      uniforms: { uTemps: { value: 0 }, uEchelle: { value: 400 }, uDurees: { value: new THREE.Vector4(...DUREES_EFFET) }, uAdditif: { value: this.additif ? 1 : 0 } },
    });
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    p.renderOrder = 2;
    this.materiauEffets = m;
    this.#ajouter('effets', p, g, m);
    // Faisceau d'une recherche : une ligne du « scanner » (au-dessus) vers le dossier balayé.
    const gf = new THREE.BufferGeometry();
    this.faisceauPos = new Float32Array(6);
    gf.setAttribute('position', new THREE.BufferAttribute(this.faisceauPos, 3));
    const mf = new THREE.LineBasicMaterial({ color: this.couleurs.recherche, transparent: true, opacity: 0, depthWrite: false, blending: this.additif ? THREE.AdditiveBlending : THREE.NormalBlending });
    const faisceau = new THREE.Line(gf, mf);
    faisceau.frustumCulled = false;
    this.faisceau = { mat: mf, debut: -1e6 };
    this.#ajouter('faisceau', faisceau, gf, mf);
  }

  /** @param {number} i nœud @param {number} type @param {THREE.Color} couleur @param {number} [retard] s @param {number} [echelle] */
  #effet(i, type, couleur, retard = 0, echelle = 1) {
    if (i < 0 || i >= this.n || !this.positions) return;
    const k = this.effetSuivant;
    this.effetSuivant = (k + 1) % CAPACITE_EFFETS;
    this.ePos.set(this.positions.subarray(i * 3, i * 3 + 3), k * 3);
    this.eDebut[k] = this.temps + retard;
    this.eType[k] = type;
    this.eCouleur[k * 3] = couleur.r; this.eCouleur[k * 3 + 1] = couleur.g; this.eCouleur[k * 3 + 2] = couleur.b;
    this.eEchelle[k] = echelle;
    for (const a of this.eAttrs) a.needsUpdate = true;
    this.finEffets = Math.max(this.finEffets ?? 0, this.temps + retard + DUREES_EFFET[type]);
  }

  /** Point libre (pistes entre deux nœuds). @param {number[]} p @param {number} type @param {THREE.Color} couleur @param {number} retard */
  #effetEn(p, type, couleur, retard) {
    const k = this.effetSuivant;
    this.effetSuivant = (k + 1) % CAPACITE_EFFETS;
    this.ePos[k * 3] = p[0]; this.ePos[k * 3 + 1] = p[1]; this.ePos[k * 3 + 2] = p[2];
    this.eDebut[k] = this.temps + retard;
    this.eType[k] = type;
    this.eCouleur[k * 3] = couleur.r; this.eCouleur[k * 3 + 1] = couleur.g; this.eCouleur[k * 3 + 2] = couleur.b;
    this.eEchelle[k] = 1;
    for (const a of this.eAttrs) a.needsUpdate = true;
    this.finEffets = Math.max(this.finEffets ?? 0, this.temps + retard + DUREES_EFFET[type]);
  }

  /**
   * Une action de Claude sur des nœuds : lecture (s'allume), modification (impulsion chaude + onde), recherche
   * (faisceau et balayage des fichiers trouvés), commande (onde à la racine), sous-agent (piste depuis la racine).
   * @param {GenreHolo} genre @param {number[]} noeuds @param {{dossier?: number, agent?: boolean}} [o]
   */
  action(genre, noeuds, o = {}) {
    const reduit = this.o.reduit();
    const cl = this.couleurs;
    for (const i of noeuds) this.impulsions.set(i, { debut: this.temps, genre });
    this.chaleurSale = true;
    if (genre === 'modif') for (const i of noeuds.slice(0, 8)) this.#effet(i, TYPES_EFFET.onde, cl.modif, 0, reduit ? 0.7 : 1.3);
    if (genre === 'lecture' && !reduit) for (const i of noeuds.slice(0, 4)) this.#effet(i, TYPES_EFFET.onde, cl.lecture, 0, 0.6);
    if (genre === 'recherche') {
      const cible = o.dossier ?? this.racine;
      this.#faisceau(cible);
      // Balayage : les fichiers trouvés s'éclairent les uns après les autres, dans l'ordre de leur azimut.
      const p = /** @type {Float32Array} */ (this.positions);
      const tries = noeuds.slice(0, 120).sort((a, b) => Math.atan2(p[a * 3 + 2], p[a * 3]) - Math.atan2(p[b * 3 + 2], p[b * 3]));
      const pas = reduit ? 0 : Math.min(0.02, 0.9 / Math.max(1, tries.length));
      tries.forEach((i, k) => this.#effet(i, TYPES_EFFET.balayage, cl.recherche, k * pas));
      if (!noeuds.length) this.#effet(cible, TYPES_EFFET.onde, cl.recherche, 0, 1.2);
    }
    if (genre === 'commande') this.#effet(this.racine, TYPES_EFFET.racine, cl.commande, 0, reduit ? 0.6 : 1);
    if (o.agent || genre === 'agent') for (const i of noeuds.slice(0, 3)) this.#piste(this.racine, i, cl.agent);
    if (genre === 'agent' && !noeuds.length) this.#effet(this.racine, TYPES_EFFET.racine, cl.agent, 0, 0.8);
  }

  /** @param {number} dossier */
  #faisceau(dossier) {
    if (!this.positions || dossier < 0 || dossier >= this.n) return;
    const d = /** @type {Disposition} */ (this.disposition);
    this.faisceauPos.set([0, d.rayon * 1.25, 0], 0);
    this.faisceauPos.set(this.positions.subarray(dossier * 3, dossier * 3 + 3), 3);
    const g = /** @type {THREE.BufferGeometry} */ (this.parties.faisceau.g);
    g.attributes.position.needsUpdate = true;
    this.faisceau.debut = this.temps;
  }

  /** Piste d'un sous-agent : une traînée de points qui suit la branche, de la racine au fichier. @param {number} de @param {number} a @param {THREE.Color} c */
  #piste(de, a, c) {
    const d = /** @type {Disposition} */ (this.disposition);
    const p = /** @type {Float32Array} */ (this.positions);
    /** @type {number[]} */
    const chemin = [];
    for (let i = a; i >= 0 && chemin.length < 32; i = d.parents[i]) chemin.unshift(i);
    if (chemin[0] !== de) chemin.unshift(de);
    const reduit = this.o.reduit();
    let t = 0;
    for (let k = 0; k + 1 < chemin.length; k++) {
      const i = chemin[k], j = chemin[k + 1];
      const etapes = 6;
      for (let s = 0; s < etapes; s++) {
        const f = s / etapes;
        this.#effetEn([p[i * 3] + (p[j * 3] - p[i * 3]) * f, p[i * 3 + 1] + (p[j * 3 + 1] - p[i * 3 + 1]) * f, p[i * 3 + 2] + (p[j * 3 + 2] - p[i * 3 + 2]) * f], TYPES_EFFET.piste, c, t);
        t += reduit ? 0 : 0.035;
      }
    }
  }

  // ───────── État affiché ─────────

  /** Chaleurs (mises à jour par le contrôleur, à chaque image). @param {import('./hologramme-logique.js').Chaleurs} ch */
  poserChaleurs(ch) { this.chaleurs = ch; this.chaleurSale = true; }

  /** @param {number} i -1 : aucun */
  suivre(i) { this.suivi = i; this.sale = true; }

  /** @param {number} i -1 : aucune */
  selectionner(i) { this.selection = i; this.sale = true; }

  /** Recentre la vue (bouton « Recentrer »). */
  recentrer() { this.cibleVoulue = [0, 0, 0]; this.distanceVoulue = this.distanceBase; this.selection = -1; this.sale = true; }

  /** Rotation au clavier. @param {number} dAz @param {number} dEl */
  tourner(dAz, dEl) { this.orbite = tourner(this.orbite, dAz, dEl); this.derniereInteraction = this.temps; this.sale = true; }

  /** Vue actuelle (caméra, suivi), pour la reprendre dans une scène reconstruite. */
  etatVue() {
    return { orbite: { ...this.orbite }, cible: [...this.cible], cibleVoulue: [...this.cibleVoulue], distanceVoulue: this.distanceVoulue, suivi: this.suivi };
  }

  /** @param {{orbite: any, cible: number[], cibleVoulue: number[], distanceVoulue: number, suivi: number}} v */
  reprendreVue(v) {
    this.orbite = { ...v.orbite }; this.cible = [...v.cible]; this.cibleVoulue = [...v.cibleVoulue];
    this.distanceVoulue = v.distanceVoulue; this.suivi = v.suivi; this.dejaPose = true; this.sale = true;
  }

  /** @param {number} facteur */
  zoomer(facteur) {
    this.distanceVoulue = Math.max(this.distanceBase * 0.18, Math.min(this.distanceBase * 2.6, this.distanceVoulue * facteur));
    this.derniereInteraction = this.temps;
    this.sale = true;
  }

  /** Position à l'écran d'un nœud (pour l'infobulle et les étiquettes). @param {number} i @returns {{x: number, y: number, visible: boolean}} */
  ecran(i) {
    const p = /** @type {Float32Array} */ (this.positions);
    return this.ecranPoint([p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]);
  }

  /** Position à l'écran d'un point de la scène. @param {number[]} p @returns {{x: number, y: number, visible: boolean}} */
  ecranPoint(p) {
    const v = new THREE.Vector3(p[0], p[1], p[2]).project(this.camera);
    return { x: (v.x + 1) / 2 * this.largeur, y: (1 - v.y) / 2 * this.hauteur, visible: v.z < 1 && v.z > -1 };
  }

  // ───────── Souris, doigts, molette ─────────

  #ecouter() {
    const c = this.canvas;
    /** @type {Map<number, {x: number, y: number}>} */
    const doigts = new Map();
    let deplace = 0;
    let ecartPrecedent = 0;
    this.r.ecouter(c, 'pointerdown', (/** @type {PointerEvent} */ e) => {
      c.setPointerCapture(e.pointerId);
      doigts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      deplace = 0;
      ecartPrecedent = 0;
      this.derniereInteraction = this.temps;
    });
    this.r.ecouter(c, 'pointermove', (/** @type {PointerEvent} */ e) => {
      const avant = doigts.get(e.pointerId);
      if (!avant) { this.#survoler(e); return; }
      const dx = e.clientX - avant.x, dy = e.clientY - avant.y;
      doigts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (doigts.size === 2) {
        const [a, b] = [...doigts.values()];
        const ecart = Math.hypot(a.x - b.x, a.y - b.y);
        if (ecartPrecedent) this.zoomer(ecartPrecedent / Math.max(1, ecart));
        ecartPrecedent = ecart;
        deplace += 10;
        return;
      }
      deplace += Math.abs(dx) + Math.abs(dy);
      if (deplace > DEPLACEMENT_CLIC) {
        this.orbite = tourner(this.orbite, -dx * 0.0075, dy * 0.006);
        this.derniereInteraction = this.temps;
        this.sale = true;
        if (this.survol !== -1) { this.survol = -1; this.o.surSurvol?.(-1, 0, 0); }
      }
    });
    const fin = (/** @type {PointerEvent} */ e) => {
      const etait = doigts.delete(e.pointerId);
      if (etait && e.type === 'pointerup' && deplace <= DEPLACEMENT_CLIC && doigts.size === 0) {
        const i = this.#sous(e);
        this.o.surClic?.(i);
      }
    };
    this.r.ecouter(c, 'pointerup', fin);
    this.r.ecouter(c, 'pointercancel', fin);
    this.r.ecouter(c, 'pointerleave', () => { if (!doigts.size && this.survol !== -1) { this.survol = -1; this.o.surSurvol?.(-1, 0, 0); } });
    this.r.ecouter(c, 'dblclick', (/** @type {MouseEvent} */ e) => { const i = this.#sous(e); if (i >= 0) this.o.surDoubleClic?.(i); });
    this.r.ecouter(c, 'wheel', (/** @type {WheelEvent} */ e) => {
      e.preventDefault();
      this.zoomer(Math.exp(Math.max(-1, Math.min(1, e.deltaY / 300)) * 0.35));
    }, { passive: false });
  }

  /** Nœud sous le pointeur (le plus proche à l'écran, dans un rayon de 16 px), ou -1. @param {MouseEvent} e */
  #sous(e) {
    if (!this.positions || !this.n) return -1;
    const r = this.canvas.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const m = new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    const e2 = m.elements;
    const p = this.positions;
    let meilleur = -1, dist = RAYON_SURVOL * RAYON_SURVOL, prof = Infinity;
    for (let i = 0; i < this.n; i++) {
      const px = p[i * 3], py = p[i * 3 + 1], pz = p[i * 3 + 2];
      const w = e2[3] * px + e2[7] * py + e2[11] * pz + e2[15];
      if (w <= 0.1) continue;
      const sx = ((e2[0] * px + e2[4] * py + e2[8] * pz + e2[12]) / w + 1) / 2 * r.width;
      const sy = (1 - (e2[1] * px + e2[5] * py + e2[9] * pz + e2[13]) / w) / 2 * r.height;
      const d2 = (sx - x) ** 2 + (sy - y) ** 2;
      if (d2 < dist || (d2 === dist && w < prof)) { dist = d2; meilleur = i; prof = w; }
    }
    return meilleur;
  }

  /** @param {PointerEvent} e */
  #survoler(e) {
    const i = this.#sous(e);
    if (i === this.survol && i === -1) return;
    this.survol = i;
    this.sale = true;
    const r = this.canvas.getBoundingClientRect();
    this.o.surSurvol?.(i, e.clientX - r.left, e.clientY - r.top);
  }

  // ───────── Image par image ─────────

  #redimensionner() {
    const w = Math.max(1, this.hote.clientWidth), h = Math.max(1, this.hote.clientHeight);
    this.largeur = w; this.hauteur = h;
    const dpr = Math.min(window.devicePixelRatio || 1, 2) / this.j.pixel;
    this.rendu.setPixelRatio(dpr);
    this.rendu.setSize(w, h, true);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // Taille des points en pixels : proportionnelle à la hauteur de la vue (même allure à toute taille).
    this.echelle = (h * dpr) / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    this.sale = true;
  }

  /** @param {number} s secondes (horloge de requestAnimationFrame) */
  #pas(s) {
    if (this.perdu) return;
    const dt = this.precedent === undefined ? 0 : Math.min(0.1, s - this.precedent);
    this.precedent = s;
    this.temps += dt;
    const reduit = this.o.reduit();
    let bouge = this.sale === true;
    this.sale = false;
    // Transition des positions (éclosion, nouvel arbre) : lente si moins d'animations.
    if (this.transition < 1 && this.depart && this.arrivee && this.positions) {
      this.transition = Math.min(1, this.transition + dt / (reduit ? 2.4 : 1.1));
      const t = this.transition, e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
      const p = this.positions, a = this.depart, b = this.arrivee;
      for (let k = 0; k < p.length; k++) p[k] = a[k] + (b[k] - a[k]) * e;
      if (this.aPosition) this.aPosition.needsUpdate = true;
      this.#majLiensPositions();
      if (this.cubes) this.#majCubes(true);
      bouge = true;
    }
    // Caméra : rotation automatique lente (jamais si moins d'animations, ni juste après un geste, ni en suivi).
    const auto = !reduit && this.j.rotation > 0 && this.temps - this.derniereInteraction > 4 && this.suivi < 0;
    if (auto) { this.orbite = tourner(this.orbite, this.j.rotation * dt, 0); bouge = true; }
    const lissage = 1 - Math.exp(-dt * (reduit ? 1.2 : 3));
    if (this.suivi >= 0 && this.suivi < this.n && this.positions) {
      const p = this.positions;
      this.cibleVoulue = [p[this.suivi * 3], p[this.suivi * 3 + 1], p[this.suivi * 3 + 2]];
    } else if (this.suivi === -2) this.cibleVoulue = [0, 0, 0];
    let ecart = Math.abs(this.distanceVoulue / this.orbite.distance - 1) * 10;
    for (let k = 0; k < 3; k++) ecart += Math.abs(this.cibleVoulue[k] - this.cible[k]);
    if (ecart > 0.02) {
      for (let k = 0; k < 3; k++) this.cible[k] += (this.cibleVoulue[k] - this.cible[k]) * lissage;
      this.orbite = zoomer(this.orbite, 1 + (this.distanceVoulue / this.orbite.distance - 1) * lissage, 1, 400);
      bouge = true;
    } else if (ecart > 0) { // presque arrivée : on pose la caméra (puis plus rien à dessiner)
      this.cible = [...this.cibleVoulue];
      this.orbite = { ...this.orbite, distance: this.distanceVoulue };
      bouge = true;
    }
    if (bouge) {
      const pc = positionCamera(this.orbite, this.cible);
      this.camera.position.set(pc[0], pc[1], pc[2]);
      this.camera.lookAt(this.cible[0], this.cible[1], this.cible[2]);
      this.camera.updateMatrixWorld();
    }
    if (this.#majNoeuds(reduit)) bouge = true;
    // Effets, faisceau, décor.
    const af = this.temps - this.faisceau.debut;
    const faisceau = af >= 0 && af <= 1.4;
    if (faisceau || this.faisceau.mat.opacity !== 0) {
      this.faisceau.mat.opacity = faisceau ? Math.sin(Math.PI * (af / 1.4)) * (this.additif ? 0.7 : 0.5) : 0;
      bouge = true;
    }
    if (this.temps < (this.finEffets ?? 0) + 0.05) bouge = true;
    let decorAnime = false;
    if (this.decor && !reduit) {
      for (const o of this.decor.children) {
        if (o.userData.rotation) { o.rotation.y += o.userData.rotation * dt; decorAnime = true; }
        if (o.userData.defile) { o.position.z = (this.temps * 0.8) % o.userData.defile; decorAnime = true; }
        if (o.userData.plancton) decorAnime = true;
      }
    }
    // Rien ne bouge (moins d'animations, aucune action en cours, caméra posée) : aucune image dessinée.
    if (!bouge && !decorAnime) return;
    const echelle = this.echelle ?? 400;
    if (this.materiauNoeuds) this.materiauNoeuds.uniforms.uEchelle.value = echelle;
    this.materiauEffets.uniforms.uTemps.value = this.temps;
    this.materiauEffets.uniforms.uEchelle.value = echelle;
    if (this.decor) {
      for (const o of this.decor.children) {
        if (o.userData.plancton) { o.userData.plancton.uniforms.uTemps.value = reduit ? 0 : this.temps; o.userData.plancton.uniforms.uEchelle.value = echelle; }
      }
    }
    this.rendu.render(this.scene, this.camera);
    this.images = (this.images ?? 0) + 1;
    this.o.surImage?.();
  }

  /**
   * Chaleur, impulsions et sélection → attributs, envoyés seulement quand ils changent (la chaleur, qui baisse
   * lentement, au plus 10 fois par seconde). @param {boolean} reduit @returns {boolean} quelque chose a changé
   */
  #majNoeuds(reduit) {
    if (!this.n || !this.chaleursNoeuds) return false;
    const d = /** @type {Disposition} */ (this.disposition);
    const chal = this.chaleursNoeuds, gen = this.genresNoeuds;
    const imp = /** @type {Float32Array} */ (this.impulsionsNoeuds), sel = /** @type {Float32Array} */ (this.selectionNoeuds);
    let change = false;
    // Chaleur : les dossiers prennent la plus forte de leurs fichiers (la branche s'éclaire jusqu'à la racine).
    const ch = this.chaleurs;
    if (ch && (this.chaleurSale || (this.etaitChaud && this.temps >= (this.prochaineChaleur ?? 0)))) {
      this.chaleurSale = false;
      this.prochaineChaleur = this.temps + 0.1;
      const t = this.horloge?.() ?? 0;
      for (let i = d.nbFichiers; i < this.n; i++) chal[i] = 0;
      let chaud = false;
      for (let i = 0; i < d.nbFichiers; i++) {
        const v = Math.min(CHALEUR_MAX, ch.valeur(i, t));
        chal[i] = v;
        gen[i] = ch.genres[i];
        if (v > 0) {
          chaud = true;
          for (let p = d.parents[i]; p >= 0; p = d.parents[p]) if (chal[p] < v * 0.6) chal[p] = v * 0.6; else break;
        }
      }
      if (chaud || this.etaitChaud) {
        change = true;
        if (this.aChaleur) { this.aChaleur.needsUpdate = true; this.aGenre.needsUpdate = true; }
        if (this.paires && this.liensChaleur) {
          for (let k = 0; k < this.paires.length; k += 2) { const v = chal[this.paires[k]]; this.liensChaleur[k] = v; this.liensChaleur[k + 1] = v * 0.7; }
          this.aLiensChaleur.needsUpdate = true;
        }
      }
      this.etaitChaud = chaud;
    }
    if (this.impulsions.size) {
      for (const [i, x] of this.impulsions) {
        const v = i < this.n ? intensiteImpulsion(this.temps - x.debut, x.genre, reduit) : 0;
        if (v <= 0 && this.temps - x.debut > 3) { this.impulsions.delete(i); if (i < this.n) imp[i] = 0; continue; }
        imp[i] = v;
      }
      if (this.aImpulsion) this.aImpulsion.needsUpdate = true;
      change = true;
    }
    const cle = `${this.selection}|${this.survol}`;
    if (cle !== this.cleSelection) {
      this.cleSelection = cle;
      sel.fill(0);
      if (this.selection >= 0 && this.selection < this.n) sel[this.selection] = 1;
      if (this.survol >= 0 && this.survol < this.n) sel[this.survol] = Math.max(sel[this.survol], 0.6);
      if (this.aSelection) this.aSelection.needsUpdate = true;
      change = true;
    }
    if (change && this.cubes) this.#majCubes();
    return change;
  }

  // ───────── Rangement ─────────

  /** @param {string} nom @param {THREE.Object3D} objet @param {THREE.BufferGeometry} g @param {THREE.Material} m */
  #ajouter(nom, objet, g, m) {
    this.parties[nom] = { objet, g, m };
    this.scene.add(objet);
  }

  /** @param {string} nom */
  #retirer(nom) {
    const p = this.parties?.[nom];
    if (!p) return;
    this.scene.remove(p.objet);
    p.g?.dispose();
    p.m?.dispose();
    if (nom === 'decor') {
      p.objet.traverse((o) => { const x = /** @type {any} */ (o); x.geometry?.dispose?.(); x.material?.dispose?.(); });
      this.decor = undefined;
    }
    if (nom === 'noeuds') { this.cubes = undefined; this.materiauNoeuds = undefined; this.aPosition = undefined; this.aChaleur = undefined; }
    delete this.parties[nom];
  }

  /** Libère tout : géométries, matériaux, moteur de rendu et contexte WebGL, écouteurs, boucle d'animation. */
  liberer() { return this.r.liberer(); }

  /** Nombre d'objets three.js encore en mémoire GPU (mesure des fuites). */
  get memoire() { return this.rendu.info.memory; }
}

export { refroidir };
