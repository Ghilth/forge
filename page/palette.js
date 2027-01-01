// @ts-check
// Palette de commandes (Ctrl+Maj+P, Ctrl+K, F1) : liste filtrée par recherche floue, au clavier comme à la souris.
// Une entrée peut ouvrir une sous-liste (choisir un projet, un thème…) ; Échap revient en arrière puis ferme.
// Accessibilité : boîte de dialogue modale, champ « combobox » qui pilote une « listbox » (aria-activedescendant).
// Tout texte est posé en textContent (titres de conversations compris).

import { icone } from './icones.js';
import { filtrerFlou, morceauxSurlignes } from './editeur-logique.js';

/**
 * @typedef {Object} Entree
 * @property {string} libelle texte affiché et cherché
 * @property {string} [categorie] préfixe affiché (« Affichage : »), cherché aussi
 * @property {string} [detail] texte secondaire (non cherché)
 * @property {string} [raccourci] touches affichées à droite
 * @property {string} [icone]
 * @property {boolean} [actif] coche (choix courant)
 * @property {() => (Liste|void)} action renvoie une sous-liste, ou rien (la palette se ferme)
 */
/** @typedef {{indication: string, entrees: (requete: string) => Entree[]}} Liste */

let compteur = 0;

export class Palette {
  constructor() {
    this.voile = document.createElement('div');
    this.voile.className = 'palette-voile';
    this.voile.hidden = true;
    this.boite = document.createElement('div');
    this.boite.className = 'palette';
    this.boite.setAttribute('role', 'dialog');
    this.boite.setAttribute('aria-modal', 'true');
    this.boite.setAttribute('aria-label', 'Palette de commandes');
    this.boite.hidden = true;
    this.champ = document.createElement('input');
    this.champ.className = 'palette-champ';
    this.champ.type = 'text';
    this.champ.autocomplete = 'off';
    this.champ.spellcheck = false;
    this.champ.setAttribute('role', 'combobox');
    this.champ.setAttribute('aria-expanded', 'true');
    this.champ.setAttribute('aria-autocomplete', 'list');
    this.liste = document.createElement('ul');
    this.liste.className = 'palette-liste';
    this.liste.id = 'palette-liste';
    this.liste.setAttribute('role', 'listbox');
    this.liste.setAttribute('aria-label', 'Résultats');
    this.champ.setAttribute('aria-controls', this.liste.id);
    this.vide = document.createElement('p');
    this.vide.className = 'palette-vide';
    this.vide.textContent = 'Aucun résultat';
    this.vide.hidden = true;
    this.boite.append(this.champ, this.liste, this.vide);
    document.body.append(this.voile, this.boite);
    /** @type {Liste[]} */ this.pile = [];
    /** @type {{item: Entree, positions: number[]}[]} */ this.resultats = [];
    this.index = 0;
    /** @type {Element|null} */ this.focusAvant = null;

    this.champ.addEventListener('input', () => { this.index = 0; this.#rendre(); });
    this.champ.addEventListener('keydown', (e) => this.#clavier(e));
    this.voile.addEventListener('mousedown', () => this.fermer());
    this.liste.addEventListener('mousedown', (e) => e.preventDefault()); // le focus reste dans le champ
    this.liste.addEventListener('click', (e) => {
      const li = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest('[role="option"]'));
      if (li) this.#executer(Number(li.dataset.index));
    });
    this.liste.addEventListener('mousemove', (e) => {
      const li = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest('[role="option"]'));
      if (li && Number(li.dataset.index) !== this.index) { this.index = Number(li.dataset.index); this.#marquer(false); }
    });
  }

  get ouverte() { return !this.boite.hidden; }

  /** @param {Liste} liste @param {string} [texte] texte de départ */
  ouvrir(liste, texte = '') {
    if (!this.ouverte) this.focusAvant = document.activeElement;
    this.pile = [liste];
    this.#afficher(texte);
  }

  /** @param {string} texte */
  #afficher(texte) {
    const l = this.pile[this.pile.length - 1];
    this.champ.placeholder = l.indication;
    this.champ.setAttribute('aria-label', l.indication);
    this.champ.value = texte;
    this.index = 0;
    this.voile.hidden = false;
    this.boite.hidden = false;
    this.#rendre();
    this.champ.focus();
  }

  fermer() {
    if (!this.ouverte) return;
    // Rend le focus à l'élément d'avant, sauf si l'action l'a déjà posé ailleurs (zone de saisie…).
    const rendre = document.activeElement === this.champ || document.activeElement === document.body;
    this.boite.hidden = true;
    this.voile.hidden = true;
    this.pile = [];
    const f = /** @type {HTMLElement|null} */ (this.focusAvant);
    this.focusAvant = null;
    if (rendre && f && document.contains(f)) f.focus?.();
  }

  #rendre() {
    const l = this.pile[this.pile.length - 1];
    if (!l) return;
    this.resultats = filtrerFlou(this.champ.value, l.entrees(this.champ.value), (x) => (x.categorie ? `${x.categorie} : ${x.libelle}` : x.libelle));
    this.liste.replaceChildren(...this.resultats.map((r, i) => this.#option(r, i)));
    this.vide.hidden = this.resultats.length > 0;
    if (this.index >= this.resultats.length) this.index = Math.max(0, this.resultats.length - 1);
    this.#marquer(true);
  }

  /** @param {{item: Entree, positions: number[]}} r @param {number} i */
  #option(r, i) {
    const e = r.item;
    const li = document.createElement('li');
    li.className = 'palette-option';
    li.id = `palette-option-${++compteur}`;
    li.setAttribute('role', 'option');
    li.dataset.index = String(i);
    const ic = document.createElement('span');
    ic.className = 'palette-icone';
    if (e.icone) ic.append(icone(e.icone));
    const texte = document.createElement('span');
    texte.className = 'palette-texte';
    const complet = e.categorie ? `${e.categorie} : ${e.libelle}` : e.libelle;
    for (const m of morceauxSurlignes(complet, r.positions)) {
      const s = document.createElement(m.trouve ? 'mark' : 'span');
      s.textContent = m.texte;
      texte.append(s);
    }
    li.append(ic, texte);
    if (e.detail) {
      const d = document.createElement('span');
      d.className = 'palette-detail';
      d.textContent = e.detail;
      li.append(d);
    }
    if (e.actif) {
      const c = document.createElement('span');
      c.className = 'palette-coche';
      c.append(icone('check'));
      c.setAttribute('aria-label', 'actuel');
      c.setAttribute('role', 'img');
      li.append(c);
    }
    if (e.raccourci) {
      const k = document.createElement('span');
      k.className = 'palette-raccourci';
      for (const [j, t] of e.raccourci.split('+').entries()) {
        if (j) k.append('+');
        const kbd = document.createElement('kbd');
        kbd.textContent = t;
        k.append(kbd);
      }
      li.append(k);
    }
    return li;
  }

  /** @param {boolean} defiler */
  #marquer(defiler) {
    const options = this.liste.querySelectorAll('[role="option"]');
    options.forEach((o, i) => o.setAttribute('aria-selected', String(i === this.index)));
    const actif = /** @type {HTMLElement|undefined} */ (options[this.index]);
    if (actif) {
      this.champ.setAttribute('aria-activedescendant', actif.id);
      if (defiler) actif.scrollIntoView({ block: 'nearest' });
    } else this.champ.removeAttribute('aria-activedescendant');
  }

  /** @param {KeyboardEvent} e */
  #clavier(e) {
    const n = this.resultats.length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!n) return;
      this.index = (this.index + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
      this.#marquer(true);
    } else if (e.key === 'PageDown' || e.key === 'PageUp') {
      e.preventDefault();
      if (!n) return;
      this.index = Math.min(n - 1, Math.max(0, this.index + (e.key === 'PageDown' ? 8 : -8)));
      this.#marquer(true);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (n) this.#executer(this.index);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (this.pile.length > 1) { this.pile.pop(); this.#afficher(''); } else this.fermer();
    } else if (e.key === 'Tab') {
      e.preventDefault(); // la palette garde le focus (boîte modale à un seul champ)
    } else if (e.key === 'Backspace' && !this.champ.value && this.pile.length > 1) {
      e.preventDefault();
      this.pile.pop();
      this.#afficher('');
    }
  }

  /** @param {number} i */
  #executer(i) {
    const r = this.resultats[i];
    if (!r) return;
    const suite = r.item.action();
    if (suite && this.ouverte) { this.pile.push(suite); this.#afficher(''); return; }
    this.fermer();
  }
}
