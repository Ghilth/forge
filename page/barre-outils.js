// @ts-check
// Barre d'outils de l'en-tête : chaque fonction de FORGE a son bouton (icône + nom dans l'info-bulle, raccourci entre
// parenthèses). Quand la place manque, les boutons les moins utiles se rangent dans le menu « Plus » (⋯), par ordre
// de priorité, sans jamais se chevaucher. Le menu « Plus » contient de toute façon TOUTES les actions, rangées par
// thème : rien n'est accessible seulement au clavier.

import { icone } from './icones.js';

/**
 * @typedef {{id: string, largeur: number, priorite: number}} OutilMesure
 * @typedef {{categorie?: string, libelle: string, icone: string, raccourci?: string, actif?: boolean,
 *   desactive?: boolean, action: () => void}} EntreeMenu
 */

/**
 * Boutons gardés visibles dans `disponible` pixels, le bouton « Plus » compris (toujours là) : les plus prioritaires
 * d'abord, chacun s'il tient encore (un gros bouton qui ne tient pas laisse sa chance aux plus petits). Les autres
 * passent dans le menu.
 * @param {OutilMesure[]} outils @param {number} disponible @param {number} largeurPlus @param {number} [ecart] espace entre deux boutons
 * @returns {Set<string>} identifiants visibles
 */
export function repartirOutils(outils, disponible, largeurPlus, ecart = 4) {
  let reste = disponible - largeurPlus;
  const visibles = new Set();
  for (const o of [...outils].sort((a, b) => b.priorite - a.priorite)) {
    if (o.largeur <= 0) continue; // masqué pour une autre raison
    const besoin = o.largeur + ecart;
    if (besoin <= reste) { visibles.add(o.id); reste -= besoin; } // un petit bouton moins prioritaire peut encore tenir
  }
  return visibles;
}

/** Texte d'info-bulle : « Mini-HUD (Ctrl+Maj+M) ». @param {string} libelle @param {string} [raccourci] */
export function infobulle(libelle, raccourci) { return raccourci ? `${libelle} (${raccourci})` : libelle; }

/**
 * Menu déroulant d'actions (rôle menu). Flèches, Début/Fin, Entrée, Échap ; se ferme au clic dehors.
 */
export class MenuActions {
  /** @param {{id: string, libelle: string, entrees: () => EntreeMenu[]}} o */
  constructor(o) {
    this.o = o;
    const m = document.createElement('div');
    m.className = 'menu-actions panneau';
    m.id = o.id;
    m.setAttribute('role', 'menu');
    m.setAttribute('aria-label', o.libelle);
    m.hidden = true;
    m.addEventListener('keydown', (e) => this.#clavier(e));
    document.body.append(m);
    this.el = m;
    /** @type {HTMLElement|null} */ this.bouton = null;
    document.addEventListener('pointerdown', (e) => {
      if (m.hidden) return;
      const t = /** @type {Node} */ (e.target);
      if (!m.contains(t) && !this.bouton?.contains(t)) this.fermer(false);
    });
    addEventListener('resize', () => { if (!m.hidden) this.fermer(false); });
  }

  get ouvert() { return !this.el.hidden; }

  /** @param {HTMLElement} bouton @param {{focus?: boolean}} [o] */
  ouvrir(bouton, { focus = true } = {}) {
    this.bouton = bouton;
    this.#rendre();
    this.el.hidden = false;
    bouton.setAttribute('aria-expanded', 'true');
    const r = bouton.getBoundingClientRect();
    const l = this.el.getBoundingClientRect();
    const bas = r.top > innerHeight / 2; // bouton en bas (barre d'état) : menu au-dessus
    this.el.style.left = `${Math.max(8, Math.min(innerWidth - l.width - 8, r.right - l.width))}px`;
    if (bas) { this.el.style.top = ''; this.el.style.bottom = `${innerHeight - r.top + 6}px`; } else { this.el.style.bottom = ''; this.el.style.top = `${r.bottom + 6}px`; }
    this.el.style.maxHeight = `${Math.max(200, (bas ? r.top : innerHeight - r.bottom) - 16)}px`;
    if (focus) /** @type {HTMLElement|null} */ (this.el.querySelector('[role="menuitem"]:not([disabled])'))?.focus();
  }

  /** @param {boolean} [rendreFocus] */
  fermer(rendreFocus = true) {
    if (this.el.hidden) return;
    this.el.hidden = true;
    this.bouton?.setAttribute('aria-expanded', 'false');
    if (rendreFocus) this.bouton?.focus();
  }

  /** @param {HTMLElement} bouton */
  basculer(bouton) { if (this.ouvert) this.fermer(); else this.ouvrir(bouton); }

  #rendre() {
    this.el.replaceChildren();
    let categorie = null;
    for (const e of this.o.entrees()) {
      if (e.categorie && e.categorie !== categorie) {
        categorie = e.categorie;
        const t = document.createElement('p');
        t.className = 'menu-categorie';
        t.setAttribute('role', 'presentation');
        t.textContent = e.categorie;
        this.el.append(t);
      }
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'menu-item';
      b.setAttribute('role', e.actif === undefined ? 'menuitem' : 'menuitemcheckbox');
      if (e.actif !== undefined) b.setAttribute('aria-checked', String(e.actif));
      b.tabIndex = -1;
      b.disabled = Boolean(e.desactive);
      const libelle = document.createElement('span');
      libelle.className = 'menu-libelle';
      libelle.textContent = e.libelle;
      b.append(icone(e.icone), libelle);
      if (e.raccourci) {
        const k = document.createElement('kbd');
        k.className = 'menu-raccourci';
        k.textContent = e.raccourci;
        b.append(k);
      }
      b.addEventListener('click', () => { this.fermer(false); e.action(); });
      this.el.append(b);
    }
  }

  /** @param {KeyboardEvent} e */
  #clavier(e) {
    const items = /** @type {HTMLElement[]} */ ([...this.el.querySelectorAll('.menu-item:not([disabled])')]);
    const i = items.indexOf(/** @type {HTMLElement} */ (document.activeElement));
    let n = -1;
    if (e.key === 'ArrowDown') n = (i + 1) % items.length;
    else if (e.key === 'ArrowUp') n = (i - 1 + items.length) % items.length;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = items.length - 1;
    else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); this.fermer(); return; }
    if (n < 0) return;
    e.preventDefault();
    items[n]?.focus();
  }
}

/**
 * Barre d'outils de l'en-tête. `outils` : boutons déjà dans `.entete-actions` (ou créés ici), avec leur priorité.
 */
export class BarreOutils {
  /** @param {{entete: HTMLElement, actions: HTMLElement, entreesMenu: () => EntreeMenu[]}} o */
  constructor(o) {
    this.o = o;
    /** @type {Map<string, {el: HTMLElement, priorite: number}>} */
    this.outils = new Map();
    /** @type {Map<string, number>} largeur naturelle mesurée */
    this.largeurs = new Map();
    this.menu = new MenuActions({ id: 'menu-plus', libelle: 'Toutes les actions', entrees: o.entreesMenu });
    const plus = document.createElement('button');
    plus.type = 'button';
    plus.id = 'outil-plus';
    plus.className = 'icone-btn outil-plus';
    plus.setAttribute('aria-haspopup', 'menu');
    plus.setAttribute('aria-expanded', 'false');
    plus.setAttribute('aria-controls', 'menu-plus');
    plus.setAttribute('aria-label', 'Plus d’actions : toutes les fonctions de FORGE');
    plus.dataset.infobulle = 'Plus d’actions';
    plus.title = 'Plus d’actions : toutes les fonctions de FORGE';
    plus.append(icone('ellipsis'));
    plus.addEventListener('click', () => this.menu.basculer(plus));
    this.plus = plus;
    let attente = 0;
    const planifier = () => { cancelAnimationFrame(attente); attente = requestAnimationFrame(() => this.ajuster()); };
    this.planifier = planifier;
    new ResizeObserver(planifier).observe(o.entete);
    new MutationObserver(planifier).observe(o.actions, { subtree: true, attributes: true, attributeFilter: ['hidden'], childList: true });
    addEventListener('resize', planifier);
    document.fonts?.ready.then(() => { this.largeurs.clear(); planifier(); });
  }

  /**
   * Déclare un bouton de la barre (dans l'ordre d'affichage). @param {string} id @param {HTMLElement} el @param {number} priorite
   */
  declarer(id, el, priorite) {
    el.dataset.outil = id;
    this.outils.set(id, { el, priorite });
  }

  /** Remet les boutons dans l'ordre déclaré, « Plus » à la fin. */
  ranger() {
    for (const { el } of this.outils.values()) if (el.parentElement === this.o.actions) this.o.actions.append(el); // le lecteur vit ailleurs dans « Sobre »
    this.o.actions.append(this.plus);
    this.largeurs.clear();
    this.planifier();
  }

  /** Mesure et range : ce qui ne tient pas passe dans le menu « Plus ». */
  ajuster() {
    const { entete, actions } = this.o;
    // Les lectures décoratives de l'en-tête (durée, lien, heure) cèdent leur place aux boutons avant tout.
    const lectures = /** @type {HTMLElement|null} */ (entete.querySelector('.lectures'));
    lectures?.classList.remove('replie');
    if (this.#repartir() > 0 && lectures && getComputedStyle(lectures).display !== 'none') {
      lectures.classList.add('replie');
      this.#repartir();
    }
  }

  /** @returns {number} nombre de boutons rangés dans « Plus » */
  #repartir() {
    const { entete, actions } = this.o;
    if (!entete.offsetParent && getComputedStyle(entete).display === 'none') return;
    // Mesure à pleine largeur (tous visibles), une fois par configuration.
    for (const [id, { el }] of this.outils) {
      el.classList.remove('deborde');
      if (el.hidden || el.parentElement !== actions || getComputedStyle(el).display === 'none') { this.largeurs.set(id, 0); continue; }
      const l = el.getBoundingClientRect().width;
      if (l > 0) this.largeurs.set(id, l);
    }
    const style = getComputedStyle(entete);
    let autres = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const ecartEntete = parseFloat(style.columnGap || style.gap) || 0;
    let nb = 0;
    const ligne = actions.getBoundingClientRect();
    for (const c of /** @type {HTMLElement[]} */ ([...entete.children])) {
      if (c === actions || getComputedStyle(c).display === 'none' || getComputedStyle(c).position === 'absolute') continue;
      const r = c.getBoundingClientRect();
      if (r.bottom <= ligne.top + 2 || r.top >= ligne.bottom - 2) continue; // sur une autre ligne (« Sobre » : chemin sous les onglets)
      nb++;
      // Le titre et l'onglet se resserrent, jusqu'à leur largeur minimale (celle de la feuille de style, sinon la nôtre).
      const minCss = parseFloat(getComputedStyle(c).minWidth) || 0;
      autres += c.classList.contains('ariane') ? Math.max(minCss, Math.min(c.scrollWidth, ARIANE_MIN))
        : c.classList.contains('onglets') ? Math.max(minCss, ONGLETS_MIN) : c.getBoundingClientRect().width;
    }
    autres += ecartEntete * nb;
    const ecart = parseFloat(getComputedStyle(actions).columnGap || getComputedStyle(actions).gap) || 4;
    const mesures = [...this.outils].map(([id, { el, priorite }]) => ({ id, priorite, largeur: el.hidden || el.parentElement !== actions ? 0 : (this.largeurs.get(id) ?? 0) }));
    const visibles = repartirOutils(mesures, entete.clientWidth - autres - 2, this.plus.offsetWidth || 34, ecart);
    for (const [id, { el }] of this.outils) el.classList.toggle('deborde', el.parentElement === actions && !el.hidden && !visibles.has(id));
    // Filet : si le titre ne se resserre pas autant que prévu, on range encore, toujours du moins prioritaire au plus.
    const restants = mesures.filter((m) => visibles.has(m.id)).sort((a, b) => a.priorite - b.priorite);
    while (entete.scrollWidth > entete.clientWidth + 1 && restants.length) {
      const m = /** @type {OutilMesure} */ (restants.shift());
      visibles.delete(m.id);
      /** @type {{el: HTMLElement}} */ (this.outils.get(m.id)).el.classList.add('deborde');
    }
    // Puis on rend, du plus prioritaire au moins, ceux qui tiennent réellement (mesure exacte, marges comprises).
    for (const m of mesures.filter((x) => x.largeur > 0 && !visibles.has(x.id)).sort((a, b) => b.priorite - a.priorite)) {
      const el = /** @type {{el: HTMLElement}} */ (this.outils.get(m.id)).el;
      el.classList.remove('deborde');
      if (entete.scrollWidth > entete.clientWidth + 1) el.classList.add('deborde'); else visibles.add(m.id);
    }
    const masques = mesures.filter((m) => m.largeur > 0 && !visibles.has(m.id)).length;
    this.plus.dataset.masques = String(masques);
    this.plus.title = masques ? `Plus d’actions : toutes les fonctions de FORGE (${masques} bouton${masques > 1 ? 's' : ''} rangé${masques > 1 ? 's' : ''} ici faute de place)` : 'Plus d’actions : toutes les fonctions de FORGE';
    return masques;
  }
}

/** Largeur minimale laissée au titre de la conversation dans l'en-tête. */
export const ARIANE_MIN = 180;
/** Largeur minimale de l'onglet de la conversation (« Sobre »). */
export const ONGLETS_MIN = 170;
