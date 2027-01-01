// @ts-check
// Fenêtre « Nouveau projet » : nom (vérifié comme sur le serveur), emplacement (« Parcourir… » ouvre le sélecteur de
// dossier de Windows), « Initialiser git », « Créer un README ». Le serveur crée le dossier, puis FORGE l'ouvre.

import { icone } from './icones.js';
import { erreurNomProjet } from './projets-logique.js';

/** @typedef {import('./barre-laterale.js').Api} Api */

/** @param {string} tag @param {string} [cls] @param {string} [texte] */
function el(tag, cls, texte) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texte !== undefined) e.textContent = texte;
  return e;
}

export class NouveauProjetUI {
  /**
   * @param {{api: Api, emplacement: () => string, surCree: (chemin: string, projets: string[]) => Promise<void>,
   *   toast: (texte: string) => void}} o
   */
  constructor(o) {
    this.o = o;
    const d = /** @type {HTMLDialogElement} */ (el('dialog', 'fenetre-dialogue nouveau-projet'));
    d.id = 'fenetre-nouveau-projet';
    d.setAttribute('aria-labelledby', 'np-titre');
    const form = /** @type {HTMLFormElement} */ (el('form'));
    form.method = 'dialog';
    form.noValidate = true;
    const tete = el('div', 'fd-tete');
    const titre = el('h2', 'fd-titre', 'Nouveau projet');
    titre.id = 'np-titre';
    titre.prepend(icone('folder-plus'));
    const fermer = /** @type {HTMLButtonElement} */ (el('button', 'icone-btn'));
    fermer.type = 'button';
    fermer.setAttribute('aria-label', 'Fermer');
    fermer.title = 'Fermer (Échap)';
    fermer.append(icone('x'));
    fermer.addEventListener('click', () => d.close());
    tete.append(titre, fermer);
    const intro = el('p', 'fd-aide', 'FORGE crée un dossier tout neuf pour votre projet, puis l’ouvre.');

    const lNom = el('label', 'fd-champ');
    lNom.append(el('span', 'fd-libelle', 'Nom du projet'));
    this.nom = /** @type {HTMLInputElement} */ (el('input'));
    this.nom.type = 'text';
    this.nom.id = 'np-nom';
    this.nom.autocomplete = 'off';
    this.nom.spellcheck = false;
    this.nom.placeholder = 'mon-site';
    this.nom.maxLength = 80;
    lNom.append(this.nom);

    const lEmp = el('div', 'fd-champ');
    const libEmp = el('label', 'fd-libelle', 'Emplacement (le dossier qui contiendra le projet)');
    libEmp.setAttribute('for', 'np-emplacement');
    const ligne = el('div', 'fd-ligne');
    this.emplacement = /** @type {HTMLInputElement} */ (el('input'));
    this.emplacement.type = 'text';
    this.emplacement.id = 'np-emplacement';
    this.emplacement.autocomplete = 'off';
    this.emplacement.spellcheck = false;
    this.parcourir = /** @type {HTMLButtonElement} */ (el('button', 'btn btn-contour btn-petit'));
    this.parcourir.type = 'button';
    this.parcourir.append(icone('folder-open'), 'Parcourir…');
    this.parcourir.addEventListener('click', () => { this.#parcourir(); });
    ligne.append(this.emplacement, this.parcourir);
    lEmp.append(libEmp, ligne);

    this.apercu = el('p', 'fd-apercu');
    this.apercu.setAttribute('aria-live', 'polite');

    const options = el('fieldset', 'fd-options');
    options.append(el('legend', 'fd-libelle', 'Options'));
    this.git = this.#case(options, 'np-git', 'Initialiser git', 'pour garder l’historique des modifications', true);
    this.readme = this.#case(options, 'np-readme', 'Créer un README', 'un petit fichier qui présente le projet', true);

    this.erreur = el('p', 'erreur-champ fd-erreur');
    this.erreur.setAttribute('role', 'alert');
    this.erreur.hidden = true;

    const pied = el('div', 'fd-pied');
    const annuler = /** @type {HTMLButtonElement} */ (el('button', 'btn btn-contour', 'Annuler'));
    annuler.type = 'button';
    annuler.addEventListener('click', () => d.close());
    this.creer = /** @type {HTMLButtonElement} */ (el('button', 'btn btn-primaire'));
    this.creer.type = 'submit';
    this.creer.append(icone('check'), 'Créer le projet');
    pied.append(annuler, this.creer);

    form.append(tete, intro, lNom, lEmp, this.apercu, options, this.erreur, pied);
    form.addEventListener('submit', (e) => { e.preventDefault(); this.#creer(); });
    this.nom.addEventListener('input', () => this.#maj());
    this.emplacement.addEventListener('input', () => this.#maj());
    d.append(form);
    document.body.append(d);
    this.dialogue = d;
  }

  /** @param {HTMLElement} parent @param {string} id @param {string} libelle @param {string} aide @param {boolean} coche */
  #case(parent, id, libelle, aide, coche) {
    const l = el('label', 'fd-case');
    const c = /** @type {HTMLInputElement} */ (el('input'));
    c.type = 'checkbox';
    c.id = id;
    c.checked = coche;
    const t = el('span');
    t.append(el('strong', '', libelle), el('span', 'fd-aide', ` — ${aide}`));
    l.append(c, t);
    parent.append(l);
    return c;
  }

  get ouvert() { return this.dialogue.open; }

  /** Ouvre la fenêtre (emplacement proposé : à côté du dernier projet). */
  ouvrir() {
    this.nom.value = '';
    this.emplacement.value = this.o.emplacement();
    this.erreur.hidden = true;
    this.#maj();
    this.dialogue.showModal();
    this.nom.focus();
  }

  fermer() { this.dialogue.close(); }

  #maj() {
    const nom = this.nom.value;
    const msg = nom ? erreurNomProjet(nom) : null;
    const sep = this.emplacement.value.endsWith('\\') ? '' : '\\';
    this.apercu.textContent = msg ?? (nom ? `Dossier créé : ${this.emplacement.value}${sep}${nom}` : '');
    this.apercu.dataset.erreur = msg ? 'oui' : 'non';
    this.nom.setAttribute('aria-invalid', String(Boolean(msg)));
    this.creer.disabled = !nom || Boolean(msg) || !this.emplacement.value.trim();
  }

  async #parcourir() {
    this.parcourir.disabled = true;
    try {
      const r = await this.o.api('POST', '/api/dialogue/dossier', { but: 'emplacement' });
      if (!r.ok) { this.#erreur(r.corps?.erreur ?? `Erreur ${r.statut}`); return; }
      if (r.corps?.chemin) { this.emplacement.value = String(r.corps.chemin); this.#maj(); }
    } finally {
      this.parcourir.disabled = false;
      if (this.ouvert) this.nom.focus();
    }
  }

  /** @param {string} m */
  #erreur(m) { this.erreur.textContent = m; this.erreur.hidden = false; }

  async #creer() {
    const msg = erreurNomProjet(this.nom.value);
    if (msg) { this.#erreur(msg); return; }
    this.creer.disabled = true;
    this.erreur.hidden = true;
    const r = await this.o.api('POST', '/api/projets/nouveau', {
      nom: this.nom.value, emplacement: this.emplacement.value.trim(), git: this.git.checked, readme: this.readme.checked,
    });
    if (!r.ok) { this.#erreur(r.corps?.erreur ?? `Erreur ${r.statut}`); this.#maj(); return; }
    this.dialogue.close();
    if (r.corps.avertissement) this.o.toast(String(r.corps.avertissement));
    await this.o.surCree(String(r.corps.chemin), r.corps.projets ?? []);
  }
}
