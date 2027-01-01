// @ts-check
// Pièces jointes côté page : sélecteur, glisser-déposer, collage ; vignettes retirables.
// Mêmes limites que le serveur (qui revérifie) : 10 pièces, 5 Mo chacune. Noms toujours en textContent.

import { icone } from './icones.js';

export const TAILLE_MAX = 5 * 1024 * 1024;
export const PIECES_MAX = 10;
const TYPES_IMAGE = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

/** @typedef {{nom: string, type: string, donnees: string}} PieceJointe */

/** Taille lisible : « 184 Ko », « 1,2 Mo ». @param {number} octets */
export function tailleLisible(octets) {
  if (octets >= 1e6) return `${(octets / 1e6).toFixed(1).replace('.', ',')} Mo`;
  return `${Math.max(1, Math.round(octets / 1e3))} Ko`;
}

/** Message de refus (français) ou null. @param {number} dejaLa @param {{name: string, size: number}} fichier */
export function refus(dejaLa, fichier) {
  if (fichier.size === 0) return `« ${fichier.name} » est vide ou est un dossier : elle n'a pas été ajoutée.`;
  if (dejaLa >= PIECES_MAX) return `10 pièces jointes au plus par message : « ${fichier.name} » n'a pas été ajoutée.`;
  if (fichier.size > TAILLE_MAX) return `« ${fichier.name} » dépasse 5 Mo : elle n'a pas été ajoutée.`;
  return null;
}

/** @param {File} f @returns {Promise<string>} base64 sans le préfixe data: */
function lireBase64(f) {
  return new Promise((resolve, reject) => {
    const lecteur = new FileReader();
    lecteur.onload = () => resolve(String(lecteur.result).replace(/^data:[^,]*,/, ''));
    lecteur.onerror = () => reject(new Error(`Lecture de « ${f.name} » impossible`));
    lecteur.readAsDataURL(f);
  });
}

export class Pieces {
  /**
   * @param {{zone: HTMLElement, erreur: HTMLElement, selecteur: HTMLInputElement, depot: HTMLElement, saisie: HTMLElement, surLecture?: () => void, surDossier?: () => void}} o
   */
  constructor(o) {
    this.o = o;
    /** @type {{piece: PieceJointe, url: string|null, taille?: string}[]} */
    this.liste = [];
    this.compteDrag = 0;
    /** Lectures de fichiers en cours (FileReader asynchrone). */
    this.enLecture = 0;
    o.selecteur.addEventListener('change', () => { this.ajouter([...(o.selecteur.files ?? [])]); o.selecteur.value = ''; });
    window.addEventListener('dragenter', (ev) => { if (this.#fichiers(ev)) { this.compteDrag++; o.depot.hidden = false; } });
    window.addEventListener('dragleave', (ev) => { if (this.#fichiers(ev) && --this.compteDrag <= 0) { this.compteDrag = 0; o.depot.hidden = true; } });
    window.addEventListener('dragover', (ev) => { if (this.#fichiers(ev)) ev.preventDefault(); });
    window.addEventListener('drop', (ev) => {
      if (!this.#fichiers(ev)) return;
      ev.preventDefault();
      this.compteDrag = 0;
      o.depot.hidden = true;
      // Un dossier déposé : le navigateur n'en donne jamais le chemin, on ne fait pas semblant.
      const items = [...(ev.dataTransfer?.items ?? [])].filter((i) => i.kind === 'file');
      const dossier = items.some((i) => /** @type {any} */ (i).webkitGetAsEntry?.()?.isDirectory);
      if (dossier) {
        this.o.surDossier?.();
        const fichiers = items.filter((i) => !/** @type {any} */ (i).webkitGetAsEntry?.()?.isDirectory).map((i) => i.getAsFile()).filter((f) => f !== null);
        if (fichiers.length) this.ajouter(/** @type {File[]} */ (fichiers));
        return;
      }
      this.ajouter([...(ev.dataTransfer?.files ?? [])]);
    });
    o.saisie.addEventListener('paste', (ev) => {
      const fichiers = [...(/** @type {ClipboardEvent} */ (ev).clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
      if (fichiers.length) { ev.preventDefault(); this.ajouter(fichiers); }
    });
  }

  /** @param {DragEvent} ev */
  #fichiers(ev) { return Array.from(ev.dataTransfer?.types ?? []).includes('Files'); }

  get pieces() { return this.liste.map((e) => e.piece); }
  get noms() { return this.liste.map((e) => e.piece.nom); }

  /** @param {File[]} fichiers */
  async ajouter(fichiers) {
    this.#message('');
    this.enLecture++;
    this.o.surLecture?.();
    try { await this.#ajouterTous(fichiers); } finally { this.enLecture--; this.o.surLecture?.(); }
  }

  /** @param {File[]} fichiers */
  async #ajouterTous(fichiers) {
    for (const f of fichiers) {
      const r = refus(this.liste.length, f);
      if (r) { this.#message(r); continue; }
      try {
        const donnees = await lireBase64(f);
        // Garde-fou si deux ajouts se chevauchent pendant la lecture.
        if (this.liste.length >= PIECES_MAX) { this.#message(refus(PIECES_MAX, f) ?? ''); continue; }
        const type = f.type || 'application/octet-stream';
        const url = TYPES_IMAGE.includes(type) ? URL.createObjectURL(f) : null;
        this.liste.push({ piece: { nom: f.name || 'fichier', type, donnees }, url, taille: tailleLisible(f.size) });
      } catch (err) { this.#message(/** @type {Error} */ (err).message); }
    }
    this.#dessiner();
  }

  /** Retire les pièces de la zone sans libérer leurs aperçus (restituables si l'envoi échoue). */
  detacher() {
    const prises = this.liste;
    this.liste = [];
    this.#dessiner();
    return prises;
  }

  /** Remet des pièces détachées devant celles déjà présentes (dans la limite de 10). @param {{piece: PieceJointe, url: string|null, taille?: string}[]} prises */
  rattacher(prises) {
    this.liste = [...prises, ...this.liste].slice(0, PIECES_MAX);
    this.#dessiner();
  }

  /** Libère les aperçus de pièces détachées dont l'envoi a abouti. @param {{url: string|null}[]} prises */
  liberer(prises) { for (const e of prises) if (e.url) URL.revokeObjectURL(e.url); }

  /** @param {string} texte */
  #message(texte) { this.o.erreur.textContent = texte; this.o.erreur.hidden = !texte; }

  #dessiner() {
    const { zone } = this.o;
    zone.replaceChildren();
    zone.hidden = this.liste.length === 0;
    this.liste.forEach((e, i) => {
      const puce = document.createElement('span');
      puce.className = 'puce-piece';
      if (e.url) {
        const img = document.createElement('img');
        img.src = e.url;
        img.alt = '';
        puce.append(img);
      } else {
        const vis = document.createElement('span');
        vis.className = 'puce-fichier';
        vis.append(icone('file-text'));
        puce.append(vis);
      }
      const info = document.createElement('span');
      info.className = 'puce-info';
      const nom = document.createElement('span');
      nom.className = 'puce-nom';
      nom.textContent = e.piece.nom;
      nom.title = e.piece.nom;
      const taille = document.createElement('span');
      taille.className = 'puce-taille';
      taille.textContent = e.taille ?? '';
      info.append(nom, taille);
      puce.append(info);
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'retirer-piece';
      x.append(icone('x'));
      x.title = `Retirer ${e.piece.nom}`;
      x.setAttribute('aria-label', `Retirer ${e.piece.nom}`);
      x.addEventListener('click', () => {
        const [sorti] = this.liste.splice(i, 1);
        if (sorti.url) URL.revokeObjectURL(sorti.url);
        this.#message('');
        this.#dessiner();
      });
      puce.append(x);
      zone.append(puce);
    });
  }
}
