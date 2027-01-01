// @ts-check
// Hologramme 3D du projet : le contrôleur (toujours chargé, léger). Il tient l'arbre, le journal des actions par
// fichier et leur chaleur même quand la vue est cachée ; la scène three.js (hologramme.js + three.js) n'est importée
// et créée que lorsque l'hologramme est visible, et entièrement libérée quand il ne l'est plus.
// Tout chemin affiché passe par textContent.

import {
  IndexArbre, cibleOutil, fichiersDeSortie, disposer, graineDe, Chaleurs, JournalFichiers, suivantCycle,
  jetonsHologramme, cleChemin, relatifAuProjet, genreHolo,
} from './hologramme-logique.js';
import { LIBELLES_GENRE } from './textes-actions.js';
import { nomProjet } from './barre-laterale.js';

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const CLE_SUIVRE = 'forge.hologramme.suivre';
const EN_ATTENTE_MAX = 500;
const ETIQUETTES_MAX = 12;
const maintenant = () => performance.now() / 1000;

/** @param {number} o */
export function tailleLisible(o) {
  if (!Number.isFinite(o) || o < 0) return '—';
  if (o < 1024) return `${o} o`;
  if (o < 1024 * 1024) return `${(o / 1024).toFixed(o < 10240 ? 1 : 0).replace('.', ',')} Ko`;
  return `${(o / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`;
}

/** @param {number} s secondes */
function ilYa(s) {
  if (s < 5) return 'à l’instant';
  if (s < 60) return `il y a ${Math.round(s)} s`;
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
  return `il y a ${Math.round(s / 3600)} h`;
}

const VERBES = { lecture: 'Lu', modif: 'Modifié', recherche: 'Trouvé par une recherche', commande: 'Cité dans une commande', agent: 'Sous-agent', autre: 'Touché' };

/**
 * @typedef {Object} DependancesHolo
 * @property {(m: string, c: string, corps?: any) => Promise<{ok: boolean, statut: number, corps: any}>} api
 * @property {any} apparence instance d'Apparence (mouvementReduit, toast, basculerActivite)
 * @property {import('./activite.js').VueActivite} activite
 * @property {import('./chrome.js').ChromeEditeur} chrome
 * @property {() => string|null} projet
 * @property {EventTarget} bus événements « apparence »
 */

export class HologrammeUI {
  /** @param {DependancesHolo} d */
  constructor(d) {
    this.d = d;
    this.holo = $('holo');
    this.hote = $('holo-scene');
    /** @type {string|null} projet de l'arbre chargé */
    this.projetArbre = null;
    /** @type {IndexArbre|null} */
    this.index = null;
    /** @type {import('./hologramme-logique.js').Disposition|null} */
    this.disposition = null;
    this.info = { total: 0, tronque: false, source: '' };
    /** @type {Promise<void>|null} */
    this.chargement = null;
    /** @type {any[]} événements arrivés avant l'arbre, rejoués ensuite */
    this.enAttente = [];
    this.journal = new JournalFichiers();
    this.chaleurs = new Chaleurs(64);
    /** @type {Map<string, {nom: string, dossier: number|null}>} actions en cours : id → outil (pour leur résultat) */
    this.outils = new Map();
    /** @type {Set<string>} ids des sous-agents (leurs actions tracent une piste) */
    this.agents = new Set();
    /** @type {Map<string, number>} dossier (clé relative) → nœud */
    this.dossierParCle = new Map();
    /** @type {any} scène three.js (hologramme.js), seulement quand visible */
    this.scene = null;
    this.montage = 0;
    this.plein = false;
    this.selection = -1;
    this.dernierActif = -1;
    try { this.suivreClaude = localStorage.getItem(CLE_SUIVRE) === '1'; } catch { this.suivreClaude = false; }
    this.#brancher();
    this.#majBoutons();
  }

  // ───────── Visibilité : la scène n'existe que si on la voit ─────────

  get visible() {
    if (this.plein) return true;
    return !this.holo.hidden && this.hote.clientWidth > 0 && this.hote.clientHeight > 0;
  }

  majVisibilite() {
    if (this.visible) { if (!this.scene && !this.montageEnCours && !this.secoursDefinitif) this.#monter(); } else this.#demonter();
  }

  /** Montre l'onglet Hologramme (panneau ouvert). */
  ouvrir() {
    this.d.apparence.basculerActivite(true);
    this.d.chrome.ongletPanneau('hologramme');
    requestAnimationFrame(() => this.hote.focus({ preventScroll: true }));
  }

  /** Ctrl+Maj+H : ouvre l'hologramme, ou revient à l'activité s'il est déjà affiché. */
  basculer() {
    if (this.plein) { this.pleinEcran(false); return; }
    if (this.d.chrome.onglet === 'hologramme' && this.visible) this.d.chrome.ongletPanneau('activite');
    else this.ouvrir();
  }

  /** @param {boolean} [on] */
  pleinEcran(on = !this.plein) {
    if (on === this.plein) return;
    this.plein = on;
    if (on) {
      this.retourPlein = { parent: this.holo.parentElement, suivant: this.holo.nextSibling, cache: this.holo.hidden, focus: document.activeElement };
      this.holo.hidden = false;
      this.holo.classList.add('holo-plein');
      this.holo.setAttribute('role', 'dialog');
      this.holo.setAttribute('aria-modal', 'true');
      this.holo.setAttribute('aria-label', 'Hologramme du projet, plein écran (Échap pour sortir)');
      document.body.append(this.holo); // hors des panneaux (leur flou crée un repère pour position: fixed)
      this.hote.focus({ preventScroll: true });
    } else {
      const r = this.retourPlein;
      this.holo.classList.remove('holo-plein');
      this.holo.setAttribute('role', 'tabpanel');
      this.holo.removeAttribute('aria-modal');
      this.holo.removeAttribute('aria-label');
      if (r?.parent) r.parent.insertBefore(this.holo, r.suivant);
      this.holo.hidden = this.d.chrome.onglet !== 'hologramme';
      // Le focus revient où il était (bouton, palette fermée : la vue elle-même si elle est encore affichée).
      const avant = /** @type {HTMLElement|null} */ (r?.focus ?? null);
      if (avant && avant.isConnected && avant !== document.body && avant.offsetParent !== null) avant.focus({ preventScroll: true });
      else if (!this.holo.hidden) this.hote.focus({ preventScroll: true });
    }
    $('holo-plein').setAttribute('aria-pressed', String(on));
    // Le canvas a changé de taille (ResizeObserver) ; s'il n'était pas monté (panneau fermé), il l'est maintenant.
    requestAnimationFrame(() => this.majVisibilite());
  }

  /** @param {boolean} [on] */
  suivre(on = !this.suivreClaude) {
    this.suivreClaude = on;
    try { localStorage.setItem(CLE_SUIVRE, on ? '1' : '0'); } catch { /* rien */ }
    this.#majBoutons();
    if (this.scene) this.scene.suivre(on && this.dernierActif >= 0 ? this.dernierActif : -2);
    this.d.apparence.toast(on ? 'Suivre Claude : la vue suit le fichier en cours' : 'Suivre Claude : coupé');
  }

  async #monter() {
    const jeton = ++this.montage;
    this.montageEnCours = true;
    try {
      await this.#assurerArbre();
      if (jeton !== this.montage || !this.visible) return;
      if (!this.index) { this.#attente(this.erreurArbre ?? 'Aucun projet choisi.'); return; }
      this.#attente('Allumage de l’hologramme…');
      const { SceneHologramme } = await import('./hologramme.js');
      if (jeton !== this.montage || !this.visible) return;
      let scene;
      try {
        scene = new SceneHologramme(this.hote, {
          jetons: this.#jetons(),
          reduit: () => this.d.apparence.mouvementReduit,
          surSurvol: (/** @type {number} */ i, /** @type {number} */ x, /** @type {number} */ y) => this.#infobulle(i, x, y),
          surClic: (/** @type {number} */ i) => this.#choisir(i),
          surDoubleClic: (/** @type {number} */ i) => this.#copier(i),
          surPerdu: () => this.#contextePerdu(),
          surRestaure: () => this.#contextePerdu(true),
        });
      } catch {
        this.#secours('La vue 3D n’est pas disponible sur cet ordinateur (WebGL désactivé ou absent) : voici la liste des fichiers touchés.');
        return;
      }
      scene.horloge = maintenant;
      scene.o.surImage = () => this.#etiquettes();
      try {
        scene.poserChaleurs(this.chaleurs);
        const vue = this.vueGardee;
        this.vueGardee = null;
        if (vue) scene.reprendreVue(vue);
        if (this.disposition) scene.poserArbre(this.disposition, this.index.fichiers, { sansEclosion: !!vue });
      } catch {
        // Erreur après la création du contexte (shader refusé…) : tout est libéré, la liste prend le relais.
        scene.liberer();
        this.#secours('La vue 3D n’a pas pu démarrer : voici la liste des fichiers touchés.');
        return;
      }
      this.scene = scene;
      this.hote.dataset.balayage = this.jetons?.balayage ? 'oui' : 'non';
      this.#attente(null);
      this.#secours(null);
      if (this.selection >= 0) scene.selectionner(this.selection);
      if (this.suivreClaude && this.dernierActif >= 0) scene.suivre(this.dernierActif);
    } finally {
      if (jeton === this.montage) this.montageEnCours = false;
    }
  }

  #demonter() {
    this.montage++;
    this.montageEnCours = false;
    if (!this.scene) return;
    this.scene.liberer();
    this.scene = null;
    $('holo-etiquettes').replaceChildren();
    this.etiquettes = null;
    $('holo-infobulle').hidden = true;
  }

  /** Reconstruit la scène (nouvel univers, nouvelles couleurs) en gardant la vue (caméra, suivi) et la sélection. */
  reconstruire() {
    if (!this.scene) return;
    this.vueGardee = this.scene.etatVue();
    this.#demonter();
    this.majVisibilite();
  }

  /**
   * Contexte WebGL perdu (ou rendu par le navigateur) : la scène est reconstruite, vue gardée. Deux pertes en une
   * minute : on s'arrête à la liste accessible (pilote instable), jusqu'au rechargement de la page.
   * @param {boolean} [restaure]
   */
  #contextePerdu(restaure = false) {
    if (!this.scene) return;
    if (!restaure) {
      const t = Date.now();
      this.pertes = [...(this.pertes ?? []).filter((x) => t - x < 60000), t];
    }
    this.vueGardee = this.scene.etatVue();
    this.#demonter();
    if ((this.pertes?.length ?? 0) >= 2) {
      this.secoursDefinitif = true;
      this.#secours('La vue 3D a été interrompue deux fois par la carte graphique : voici la liste des fichiers touchés. Rechargez la page pour réessayer.');
      return;
    }
    setTimeout(() => this.majVisibilite(), 400);
  }

  /** Ce dont dépend la scène : univers, mode clair / sombre, accent. */
  #cleApparence() {
    const r = document.documentElement;
    return `${r.dataset.univers}|${r.dataset.mode}|${getComputedStyle(r).getPropertyValue('--accent').trim()}`;
  }

  #jetons() {
    const racine = document.documentElement;
    const m = /** @type {any} */ (globalThis).Univers?.get?.(racine.dataset.univers);
    const clair = racine.dataset.mode === 'clair';
    // Sur un fond clair, une lueur additive disparaît : encre (fusion normale) par défaut.
    const defaut = clair ? { fusion: /** @type {const} */ ('normale'), forme: 'point', lueur: 0, decor: ['grille'] } : {};
    const j = jetonsHologramme(m?.hologramme, defaut);
    if (clair && j.fusion === 'additive') j.fusion = 'normale';
    this.jetons = j;
    return j;
  }

  // ───────── Arbre du projet ─────────

  /** Projet changé : on oublie tout (l'arbre sera relu à la prochaine action ou ouverture). */
  surProjet() {
    this.#demonter();
    this.index = null;
    this.disposition = null;
    this.projetArbre = null;
    this.chargement = null;
    this.erreurArbre = null;
    this.enAttente = [];
    this.journal.vider();
    this.chaleurs.vider();
    this.outils.clear();
    this.agents.clear();
    this.selection = -1;
    this.dernierActif = -1;
    this.#fermerFiche();
    this.#majListe();
    this.#majInfo();
    this.majVisibilite();
  }

  #assurerArbre() {
    const projet = this.d.projet();
    if (!projet) return Promise.resolve();
    if (this.projetArbre === projet && this.chargement) return this.chargement;
    this.projetArbre = projet;
    this.chargement = (async () => {
      const r = await this.d.api('GET', `/api/projet/arbre?projet=${encodeURIComponent(projet)}`);
      if (this.projetArbre !== projet) return;
      if (!r.ok || !Array.isArray(r.corps?.fichiers)) {
        this.erreurArbre = `Arbre du projet illisible : ${r.corps?.erreur ?? 'serveur injoignable'}`;
        this.chargement = null; // on réessaiera
        this.projetArbre = null;
        return;
      }
      this.erreurArbre = null;
      this.index = new IndexArbre(r.corps.fichiers);
      this.info = { total: Number(r.corps.total) || r.corps.fichiers.length, tronque: Boolean(r.corps.tronque), source: String(r.corps.source ?? '') };
      this.#disposer();
      const attente = this.enAttente.splice(0);
      for (const [e, direct] of attente) this.surEvenement(e, direct);
    })();
    return this.chargement;
  }

  /** @param {(d: import('./hologramme-logique.js').Disposition) => Int32Array} [source] anciens numéros (arbre relu) */
  #disposer(source) {
    if (!this.index) return;
    const avant = this.disposition;
    if (!source && avant) {
      // Fichier ajouté (Write) : les fichiers gardent leur numéro, les dossiers se retrouvent par leur chemin.
      const dossiers = new Map(avant.dossiers.map((cle, k) => [cle, avant.nbFichiers + k]));
      source = (d) => {
        const s = new Int32Array(d.positions.length / 3).fill(-1);
        for (let j = 0; j < d.nbFichiers && j < avant.nbFichiers; j++) s[j] = j;
        d.dossiers.forEach((cle, k) => { s[d.nbFichiers + k] = dossiers.get(cle) ?? -1; });
        return s;
      };
    }
    const t = performance.now();
    this.disposition = disposer(this.index.fichiers, graineDe(cleChemin(this.projetArbre ?? '')));
    this.dureeDisposition = performance.now() - t;
    this.chaleurs.agrandir(this.index.taille + 256);
    this.dossierParCle.clear();
    this.disposition.dossiers.forEach((cle, k) => this.dossierParCle.set(cleChemin(cle), this.disposition.nbFichiers + k));
    this.#majInfo();
    $('holo-etiquettes').replaceChildren();
    this.etiquettes = null; // nouveaux dossiers : étiquettes refaites
    this.scene?.poserArbre(this.disposition, this.index.fichiers, source ? { source: source(this.disposition) } : {});
  }

  /**
   * Relit l'arbre du projet (après une commande) et reporte journal, chaleurs et sélection sur les nouveaux numéros ;
   * les nœuds gardés glissent de leur ancienne place, les nouveaux partent de leur dossier. Rien si rien n'a changé.
   */
  async #relireArbre() {
    const projet = this.projetArbre;
    if (!projet || !this.index || !this.disposition) return;
    const r = await this.d.api('GET', `/api/projet/arbre?projet=${encodeURIComponent(projet)}`);
    if (projet !== this.projetArbre || !this.index || !this.disposition || !r.ok || !Array.isArray(r.corps?.fichiers)) return;
    const ancien = this.index;
    const ancienneDispo = this.disposition;
    const neuf = new IndexArbre(r.corps.fichiers);
    // Les fichiers créés par Claude et pas encore suivis restent visibles s'ils existent encore (git les liste aussi).
    const memes = neuf.taille === ancien.taille && neuf.fichiers.every((f, i) => cleChemin(f.chemin) === cleChemin(ancien.fichiers[i].chemin));
    if (memes) return;
    /** ancien numéro → nouveau (-1 : disparu) */
    const versNeuf = new Int32Array(ancien.taille).fill(-1);
    ancien.fichiers.forEach((f, i) => { versNeuf[i] = neuf.parCle.get(cleChemin(f.chemin)) ?? -1; });
    const chaleurs = new Chaleurs(neuf.taille + 256);
    for (let i = 0; i < ancien.taille; i++) {
      const j = versNeuf[i];
      if (j < 0) continue;
      chaleurs.valeurs[j] = this.chaleurs.valeurs[i]; chaleurs.dates[j] = this.chaleurs.dates[i]; chaleurs.genres[j] = this.chaleurs.genres[i];
    }
    const journal = new JournalFichiers(this.journal.parFichier);
    for (const [i] of this.journal.derniere) {
      const j = versNeuf[i] ?? -1;
      if (j < 0) continue;
      for (const a of this.journal.actions.get(i) ?? []) journal.noter(j, { ...a });
      const tour = this.journal.tour.get(i);
      if (tour) journal.tour.set(j, { ...tour }); else journal.tour.delete(j);
    }
    const remap = (/** @type {number} */ i) => (i >= 0 && i < ancien.taille ? versNeuf[i] : -1);
    this.selection = remap(this.selection);
    this.dernierActif = remap(this.dernierActif);
    this.index = neuf;
    this.chaleurs = chaleurs;
    this.journal = journal;
    this.info = { total: Number(r.corps.total) || neuf.taille, tronque: Boolean(r.corps.tronque), source: String(r.corps.source ?? '') };
    this.scene?.poserChaleurs(chaleurs);
    this.scene?.selectionner(this.selection);
    // Ancien numéro de chaque nœud de la nouvelle constellation (fichiers par chemin, dossiers par clé).
    const ancienParCle = new Map(ancien.fichiers.map((f, i) => [cleChemin(f.chemin), i]));
    const dossierAncien = new Map(ancienneDispo.dossiers.map((cle, k) => [cleChemin(cle), ancienneDispo.nbFichiers + k]));
    this.#disposer((d) => {
      const source = new Int32Array(d.positions.length / 3).fill(-1);
      neuf.fichiers.forEach((f, j) => { source[j] = ancienParCle.get(cleChemin(f.chemin)) ?? -1; });
      d.dossiers.forEach((cle, k) => { source[d.nbFichiers + k] = dossierAncien.get(cleChemin(cle)) ?? -1; });
      return source;
    });
    this.#majListe();
    if (this.selection < 0) this.#fermerFiche(); else this.#ficheSiOuverte();
  }

  #majInfo() {
    const n = this.index?.taille ?? 0;
    const texte = !this.index ? '' : `${n.toLocaleString('fr-FR')} fichier${n > 1 ? 's' : ''}${this.info.tronque ? ` (sur ${this.info.total.toLocaleString('fr-FR')}, les premiers niveaux)` : ''}`;
    $('holo-info').textContent = texte;
    $('holo-info').title = this.info.source === 'git' ? 'Fichiers du dépôt git (.gitignore respecté)' : this.info.source ? 'Fichiers du dossier (node_modules, dist… écartés)' : '';
  }

  // ───────── Événements de Claude ─────────

  /** @param {any} e événement du serveur @param {boolean} direct false pendant la relecture d'une conversation */
  surEvenement(e, direct) {
    const type = e?.type;
    if (type === 'utilisateur') { if (direct) { this.journal.nouveauTour(); this.#majListe(); } return; }
    if (type === 'fin') {
      if (direct && this.suivreClaude) this.scene?.suivre(-2);
      if (direct && this.arbrePerime) { // une commande a pu créer, supprimer ou renommer des fichiers
        this.arbrePerime = false;
        clearTimeout(this.minuteurRelecture);
        this.minuteurRelecture = window.setTimeout(() => { this.#relireArbre(); }, 800);
      }
      return;
    }
    if (type !== 'outil' && type !== 'resultat-outil') return;
    if (!this.index) {
      if (this.enAttente.length < EN_ATTENTE_MAX) this.enAttente.push([e, direct]);
      this.#assurerArbre();
      return;
    }
    const projet = this.projetArbre;
    const t = maintenant();
    if (type === 'outil') {
      const nom = String(e.nom ?? '');
      if (genreHolo(nom) === 'agent') this.agents.add(String(e.id));
      if (genreHolo(nom) === 'commande' && direct) this.arbrePerime = true;
      const cible = cibleOutil({ nom, entree: e.entree }, this.index, projet);
      if (cible.cree) {
        const r = this.index.ajouter(cible.cree);
        if (r.nouveau) { cible.fichiers.push(r.index); this.#disposer(); }
      }
      const dossier = cible.dossier === null ? null : this.dossierParCle.get(cible.dossier) ?? null;
      this.outils.set(String(e.id), { nom, dossier });
      this.#appliquer(String(e.id), nom, cible.genre, cible.fichiers, t, direct, { dossier, parent: e.parent });
      return;
    }
    // Résultat : statut des actions, et fichiers trouvés par une recherche (sortie de Grep / Glob).
    const id = String(e.id);
    this.journal.clore(id, e.ok ? 'ok' : 'ko');
    const outil = this.outils.get(id);
    if (outil && genreHolo(outil.nom) === 'recherche' && e.ok) {
      const trouves = fichiersDeSortie(String(e.sortie ?? ''), this.index, projet);
      if (trouves.length) this.#appliquer(id, outil.nom, 'recherche', trouves, t, direct, { dossier: outil.dossier, parent: e.parent });
    }
    if (this.selection >= 0) this.#ficheSiOuverte();
  }

  /**
   * @param {string} id @param {string} nom @param {import('./hologramme-logique.js').GenreHolo} genre
   * @param {number[]} fichiers @param {number} t @param {boolean} direct
   * @param {{dossier: number|null, parent: any}} o
   */
  #appliquer(id, nom, genre, fichiers, t, direct, o) {
    for (const i of fichiers) this.journal.noter(i, { id, nom, genre, t, statut: 'cours' });
    if (fichiers.length && genre !== 'recherche') this.#majListe();
    if (!direct) return;
    for (const i of fichiers) this.chaleurs.chauffer(i, genre, t);
    const agent = o.parent !== null && o.parent !== undefined && this.agents.has(String(o.parent));
    if (fichiers.length && (genre === 'lecture' || genre === 'modif')) this.dernierActif = fichiers[0];
    if (this.scene) {
      this.scene.action(genre, fichiers, { dossier: o.dossier ?? undefined, agent });
      if (this.suivreClaude && (genre === 'lecture' || genre === 'modif') && fichiers.length) this.scene.suivre(fichiers[0]);
    }
    if (genre === 'recherche') this.#majListe();
  }

  // ───────── Survol, choix, copie ─────────

  /** Chemin relatif d'un nœud (fichier, ou dossier suivi de « / »). @param {number} i */
  #chemin(i) {
    if (!this.index || !this.disposition || i < 0) return '';
    if (i < this.disposition.nbFichiers) return this.index.fichiers[i]?.chemin ?? '';
    const cle = this.disposition.dossiers[i - this.disposition.nbFichiers];
    return cle ? `${cle}/` : `${nomProjet(this.projetArbre ?? '')}/`;
  }

  /** @param {number} i */
  #derniereAction(i) {
    const l = this.journal.actions.get(i);
    const a = l?.[l.length - 1];
    return a ? `${VERBES[a.genre] ?? 'Touché'} ${ilYa(maintenant() - a.t)}` : null;
  }

  /** @param {number} i @param {number} x @param {number} y */
  #infobulle(i, x, y) {
    const b = $('holo-infobulle');
    if (i < 0 || !this.index || !this.disposition) { b.hidden = true; return; }
    const lignes = [this.#chemin(i)];
    if (i < this.disposition.nbFichiers) lignes.push(tailleLisible(this.index.fichiers[i]?.taille ?? 0));
    else lignes.push('dossier');
    const derniere = this.#derniereAction(i);
    lignes.push(derniere ?? 'pas encore touché pendant cette séance');
    const [chemin, ...reste] = lignes;
    const c = document.createElement('strong');
    c.textContent = chemin;
    const r = document.createElement('span');
    r.textContent = reste.join(' · ');
    b.replaceChildren(c, r);
    b.hidden = false;
    const w = this.hote.clientWidth, h = this.hote.clientHeight;
    const bw = b.offsetWidth, bh = b.offsetHeight;
    b.style.left = `${Math.max(4, Math.min(w - bw - 4, x + 14))}px`;
    b.style.top = `${Math.max(4, Math.min(h - bh - 4, y + 14))}px`;
  }

  /** Clic : fiche du nœud (actions récentes, filtre de l'activité). @param {number} i */
  #choisir(i) {
    this.selection = i;
    this.scene?.selectionner(i);
    if (i < 0) { this.#fermerFiche(); return; }
    this.#ouvrirFiche(i);
    $('holo-annonce').textContent = `${this.#chemin(i)} choisi`;
  }

  /** Fichiers (nœuds) sous un dossier. @param {number} i */
  #fichiersSous(i) {
    if (!this.index || !this.disposition) return [];
    if (i < this.disposition.nbFichiers) return [i];
    const cle = cleChemin(this.disposition.dossiers[i - this.disposition.nbFichiers] ?? '');
    return this.index.sous(cle, null, 100000);
  }

  /** @param {number} i */
  #ouvrirFiche(i) {
    if (!this.index || !this.disposition) return;
    const fichier = i < this.disposition.nbFichiers;
    $('holo-fiche-chemin').textContent = this.#chemin(i);
    const sous = this.#fichiersSous(i);
    $('holo-fiche-meta').textContent = fichier ? tailleLisible(this.index.fichiers[i]?.taille ?? 0)
      : `Dossier · ${sous.length} fichier${sous.length > 1 ? 's' : ''}`;
    /** @type {import('./hologramme-logique.js').ActionFichier[]} */
    const actions = [];
    for (const f of sous) actions.push(...(this.journal.actions.get(f) ?? []));
    actions.sort((a, b) => b.t - a.t);
    const vus = new Set();
    const ul = $('holo-fiche-actions');
    const items = [];
    for (const a of actions) {
      if (vus.has(a.id)) continue;
      vus.add(a.id);
      if (items.length >= 8) break;
      const li = document.createElement('li');
      li.dataset.genre = a.genre;
      const etiquette = document.createElement('span');
      etiquette.className = 'holo-genre';
      etiquette.textContent = LIBELLES_GENRE[a.genre] ?? a.nom;
      const texte = document.createElement('span');
      texte.textContent = `${a.nom} · ${ilYa(maintenant() - a.t)}${a.statut === 'ko' ? ' · échec' : a.statut === 'cours' ? ' · en cours' : ''}`;
      li.append(etiquette, texte);
      items.push(li);
    }
    if (!items.length) {
      const li = document.createElement('li');
      li.className = 'holo-fiche-vide';
      li.textContent = 'Claude n’y a pas encore touché pendant cette séance.';
      items.push(li);
    }
    ul.replaceChildren(...items);
    /** @type {HTMLButtonElement} */ ($('holo-filtrer')).disabled = vus.size === 0;
    $('holo-fiche').hidden = false;
  }

  #ficheSiOuverte() { if (!$('holo-fiche').hidden && this.selection >= 0) this.#ouvrirFiche(this.selection); }

  #fermerFiche() { $('holo-fiche').hidden = true; }

  #filtrer() {
    if (this.selection < 0) return;
    const ids = new Set();
    for (const f of this.#fichiersSous(this.selection)) for (const id of this.journal.idsDe(f)) ids.add(id);
    if (!ids.size) return;
    if (this.plein) this.pleinEcran(false);
    this.d.activite.filtrer(ids, this.#chemin(this.selection));
    this.d.apparence.basculerActivite(true);
    this.d.chrome.ongletPanneau('activite');
  }

  /** Double-clic : copie le chemin complet. @param {number} i */
  async #copier(i) {
    const rel = this.#chemin(i);
    if (!rel || !this.projetArbre) return;
    const sep = this.projetArbre.includes('\\') ? '\\' : '/';
    const complet = `${this.projetArbre.replace(/[\\/]+$/, '')}${sep}${rel.replace(/\/$/, '').split('/').join(sep)}`;
    try { await navigator.clipboard.writeText(complet); this.d.apparence.toast('Chemin copié'); } catch { this.d.apparence.toast('Copie impossible'); }
  }

  // ───────── Étiquettes (dossiers du premier niveau, fichier choisi) ─────────

  #etiquettes() {
    const s = this.scene;
    const d = this.disposition;
    if (!s || !d || !this.index) return;
    const boite = $('holo-etiquettes');
    if (!this.etiquettes) {
      // Dossiers du premier niveau, les plus gros d'abord.
      const premiers = d.dossiers.map((cle, k) => ({ cle, i: d.nbFichiers + k })).filter((x) => x.cle && !x.cle.includes('/'));
      const taille = (/** @type {string} */ cle) => this.index?.sous(cleChemin(cle), null, 100000).length ?? 0;
      premiers.sort((a, b) => taille(b.cle) - taille(a.cle));
      // Chaque étiquette se pose au centre de la grappe de ses fichiers (pas sur le nœud du dossier, près du centre).
      this.etiquettes = premiers.slice(0, ETIQUETTES_MAX).map((x) => {
        const e = document.createElement('span');
        e.className = 'holo-etiquette';
        e.textContent = x.cle;
        boite.append(e);
        const fichiers = this.index?.sous(cleChemin(x.cle), null, 100000) ?? [];
        const c = [0, 0, 0];
        for (const f of fichiers) for (let k = 0; k < 3; k++) c[k] += d.positions[f * 3 + k] / Math.max(1, fichiers.length);
        return { e, i: x.i, centre: fichiers.length ? c : null, l: /** @type {number|undefined} */ (undefined) };
      });
      this.etiquetteChoix = document.createElement('span');
      this.etiquetteChoix.className = 'holo-etiquette holo-etiquette-choix';
      boite.append(this.etiquetteChoix);
    }
    // Le fichier choisi (ou suivi) d'abord ; puis les dossiers : une étiquette qui en recouvre une autre descend
    // d'une ligne (au plus 4 fois).
    /** @type {{x: number, y: number, l: number}[]} */
    const posees = [];
    /** @param {HTMLElement} e @param {{x: number, y: number, visible: boolean}} p @param {number} l */
    const poser = (e, p, l) => {
      let y = p.y;
      for (let essai = 0; essai < 4 && posees.some((o) => Math.abs(o.y - y) < 17 && p.x < o.x + o.l + 4 && o.x < p.x + l + 4); essai++) y += 17;
      if (p.visible) posees.push({ x: p.x, y, l });
      const x = Math.round(p.x * 2) / 2, yy = Math.round(y * 2) / 2; // au demi-pixel : rien à écrire si rien ne bouge
      const a = /** @type {any} */ (e);
      if (a.holoX !== x || a.holoY !== yy) { a.holoX = x; a.holoY = yy; e.style.transform = `translate(${x}px, ${yy}px)`; }
      if (e.hidden !== !p.visible) e.hidden = !p.visible;
    };
    const c = /** @type {HTMLElement} */ (this.etiquetteChoix);
    const i = this.selection >= 0 ? this.selection : this.suivreClaude ? this.dernierActif : -1;
    if (i >= 0 && i < (d.positions.length / 3)) {
      const texte = this.#chemin(i).split('/').filter(Boolean).pop() ?? '';
      if (c.textContent !== texte) { c.textContent = texte; c.hidden = false; this.largeurChoix = c.offsetWidth || 80; }
      poser(c, s.ecran(i), this.largeurChoix ?? 80);
    } else if (!c.hidden) c.hidden = true;
    for (const x of this.etiquettes) {
      x.l ??= x.e.offsetWidth || 60;
      poser(x.e, x.centre ? s.ecranPoint(x.centre) : s.ecran(x.i), x.l);
    }
  }

  // ───────── Liste accessible (et repli sans WebGL) ─────────

  #majListe() {
    const ul = $('holo-liste-items');
    if (!this.index) { ul.replaceChildren(); return; }
    const lignes = [...this.journal.tour.entries()].map(([i, t]) => ({ chemin: this.index?.fichiers[i]?.chemin ?? '', ...t }))
      .filter((x) => x.chemin).sort((a, b) => (a.chemin < b.chemin ? -1 : 1));
    $('holo-liste-note').textContent = lignes.length ? `${lignes.length} fichier${lignes.length > 1 ? 's' : ''}` : 'Aucun fichier touché pour l’instant.';
    ul.replaceChildren(...lignes.map((x) => {
      const li = document.createElement('li');
      const code = document.createElement('code');
      code.textContent = x.chemin;
      li.append(code);
      for (const [vrai, cls, texte] of /** @type {[boolean, string, string][]} */ ([[x.lu, 'lu', 'lu'], [x.modifie, 'modifie', 'modifié']])) {
        if (!vrai) continue;
        const b = document.createElement('span');
        b.className = `holo-badge holo-badge-${cls}`;
        b.textContent = texte;
        li.append(' ', b);
      }
      return li;
    }));
  }

  /** @param {string|null} message null : la scène 3D marche */
  #secours(message) {
    const liste = $('holo-liste');
    liste.classList.toggle('sr-only', !message);
    liste.classList.toggle('holo-liste-visible', !!message);
    if (message) { this.#attente(message); this.#majListe(); }
  }

  /** @param {string|null} texte */
  #attente(texte) {
    const p = $('holo-attente');
    p.hidden = !texte;
    p.textContent = texte ?? '';
  }

  #majBoutons() {
    $('holo-suivre').setAttribute('aria-pressed', String(this.suivreClaude));
  }

  // ───────── Branchements ─────────

  #brancher() {
    new ResizeObserver(() => this.majVisibilite()).observe(this.hote);
    this.d.chrome.surOnglet = () => this.majVisibilite();
    $('bascule-holo').addEventListener('click', () => this.basculer());
    $('holo-suivre').addEventListener('click', () => this.suivre());
    $('holo-plein').addEventListener('click', () => this.pleinEcran());
    $('holo-recentrer').addEventListener('click', () => { this.selection = -1; this.scene?.recentrer(); this.#fermerFiche(); });
    $('holo-fiche-fermer').addEventListener('click', () => this.#choisir(-1));
    $('holo-filtrer').addEventListener('click', () => this.#filtrer());
    $('holo-copier').addEventListener('click', () => { if (this.selection >= 0) this.#copier(this.selection); });
    this.cleApparence = this.#cleApparence();
    this.d.bus.addEventListener('apparence', () => {
      clearTimeout(this.minuteurApparence);
      this.minuteurApparence = window.setTimeout(() => {
        const cle = this.#cleApparence();
        if (cle === this.cleApparence) return; // fond, sons, police… : la scène ne change pas
        this.cleApparence = cle;
        this.reconstruire();
      }, 120);
    });
    document.addEventListener('keydown', (e) => {
      if (this.plein && e.key === 'Tab' && !e.defaultPrevented) { this.#pieger(e); return; }
      if (e.defaultPrevented) return;
      if (this.plein && e.key === 'Escape') { e.preventDefault(); this.pleinEcran(false); return; }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'h') { e.preventDefault(); this.basculer(); }
    });
    this.hote.addEventListener('keydown', (e) => this.#clavier(e));
  }

  /** Plein écran : Tab et Maj+Tab restent dans la vue (barre, scène, fiche). @param {KeyboardEvent} e */
  #pieger(e) {
    const focusables = /** @type {HTMLElement[]} */ ([...this.holo.querySelectorAll('button, [tabindex="0"]')])
      .filter((x) => !(/** @type {HTMLButtonElement} */ (x).disabled) && x.offsetParent !== null);
    if (!focusables.length) return;
    const premier = focusables[0], dernier = focusables[focusables.length - 1];
    const ici = /** @type {HTMLElement|null} */ (document.activeElement);
    if (!ici || !this.holo.contains(ici)) { e.preventDefault(); premier.focus(); }
    else if (!e.shiftKey && ici === dernier) { e.preventDefault(); premier.focus(); }
    else if (e.shiftKey && ici === premier) { e.preventDefault(); dernier.focus(); }
  }

  /** Clavier sur la vue : flèches, +/−, Tab parmi les fichiers récemment actifs, Entrée, Échap. @param {KeyboardEvent} e */
  #clavier(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const s = this.scene;
    const pas = e.shiftKey ? 0.35 : 0.12;
    if (e.key === 'ArrowLeft') { e.preventDefault(); s?.tourner(-pas, 0); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); s?.tourner(pas, 0); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); s?.tourner(0, pas * 0.6); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); s?.tourner(0, -pas * 0.6); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); s?.zoomer(0.85); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); s?.zoomer(1.18); }
    else if (e.key === 'Tab') {
      // Tab parcourt les fichiers récemment actifs ; au bout de la liste, Tab sort de la vue (jamais de piège).
      const n = suivantCycle(this.journal.recents(), this.selection, e.shiftKey ? -1 : 1);
      if (n < 0) { this.#choisir(-1); return; }
      e.preventDefault();
      this.#choisir(n);
      if (s && !this.suivreClaude) s.cibleVoulue = [...this.#position(n)];
    } else if (e.key === 'Enter' && this.selection >= 0) { e.preventDefault(); this.#ouvrirFiche(this.selection); }
    else if (e.key === 'Escape' && !this.plein && this.selection >= 0) { e.preventDefault(); this.#choisir(-1); s?.recentrer(); }
  }

  /** @param {number} i @returns {number[]} */
  #position(i) {
    const p = this.disposition?.positions;
    return p ? [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]] : [0, 0, 0];
  }
}

export { relatifAuProjet };
