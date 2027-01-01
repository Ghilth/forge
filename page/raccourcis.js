// @ts-check
// Fenêtre « Raccourcis clavier » (bouton « ? » sous la saisie, menu « Plus », palette, Ctrl+/). Les raccourcis ne
// sont qu'un plus : chaque action a aussi son bouton.

import { icone } from './icones.js';

/** @typedef {{groupe: string, libelle: string, touches: string[][], sobre?: boolean}} Raccourci */

/** Tous les raccourcis de FORGE (une liste de combinaisons par action). @type {Raccourci[]} */
export const RACCOURCIS = [
  { groupe: 'Écrire', libelle: 'Envoyer le message', touches: [['Entrée']] },
  { groupe: 'Écrire', libelle: 'Aller à la ligne', touches: [['Maj', 'Entrée']] },
  { groupe: 'Écrire', libelle: 'Dicter (maintenir)', touches: [['Ctrl', 'Espace']] },
  { groupe: 'Voix', libelle: 'Mains libres : allumer ou couper', touches: [['Ctrl', 'Maj', 'V']] },
  { groupe: 'Voix', libelle: 'Parler maintenant (sans dire « Forge »)', touches: [['Ctrl', 'Maj', 'Espace']] },
  { groupe: 'Fenêtres', libelle: 'Toutes les commandes', touches: [['Ctrl', 'Maj', 'P'], ['Ctrl', 'K'], ['F1']] },
  { groupe: 'Fenêtres', libelle: 'Raccourcis clavier (cette fenêtre)', touches: [['Ctrl', '/']] },
  { groupe: 'Fenêtres', libelle: 'Mini-HUD', touches: [['Ctrl', 'Maj', 'M']] },
  { groupe: 'Fenêtres', libelle: 'Hologramme du projet', touches: [['Ctrl', 'Maj', 'H']] },
  { groupe: 'Fenêtres', libelle: 'Fermer une fenêtre ou un menu', touches: [['Échap']] },
  { groupe: 'Affichage', libelle: 'Barre latérale', touches: [['Ctrl', 'B']] },
  { groupe: 'Affichage', libelle: 'Panneau « Ce que fait Claude »', touches: [['Ctrl', 'J']] },
  { groupe: 'Affichage', libelle: 'Conversations', touches: [['Ctrl', 'Maj', 'E']], sobre: true },
  { groupe: 'Affichage', libelle: 'Rechercher dans l’historique', touches: [['Ctrl', 'Maj', 'F']], sobre: true },
];

/** @param {string} tag @param {string} [cls] @param {string} [texte] */
function el(tag, cls, texte) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texte !== undefined) e.textContent = texte;
  return e;
}

/** @type {HTMLDialogElement|null} */
let dialogue = null;

/** Ouvre (ou crée) la fenêtre des raccourcis. */
export function ouvrirRaccourcis() {
  if (!dialogue) {
    const d = /** @type {HTMLDialogElement} */ (el('dialog', 'fenetre-dialogue fenetre-raccourcis'));
    d.id = 'fenetre-raccourcis';
    d.setAttribute('aria-labelledby', 'raccourcis-titre');
    const corps = el('div', 'fd-corps');
    const tete = el('div', 'fd-tete');
    const titre = el('h2', 'fd-titre', 'Raccourcis clavier');
    titre.id = 'raccourcis-titre';
    titre.prepend(icone('clavier'));
    const fermer = /** @type {HTMLButtonElement} */ (el('button', 'icone-btn'));
    fermer.type = 'button';
    fermer.setAttribute('aria-label', 'Fermer');
    fermer.title = 'Fermer (Échap)';
    fermer.append(icone('x'));
    fermer.addEventListener('click', () => d.close());
    tete.append(titre, fermer);
    corps.append(tete, el('p', 'fd-aide', 'Facultatifs : chaque action a aussi son bouton. Survolez un bouton pour voir son raccourci.'));
    let groupe = '';
    /** @type {HTMLElement|null} */ let dl = null;
    for (const r of RACCOURCIS) {
      if (r.groupe !== groupe) {
        groupe = r.groupe;
        corps.append(el('h3', 'raccourcis-groupe', groupe));
        dl = el('dl', 'raccourcis-liste');
        corps.append(dl);
      }
      const dt = el('dt', '', r.libelle);
      if (r.sobre) dt.append(el('span', 'raccourcis-note', ' (univers « Sobre »)'));
      const dd = el('dd');
      r.touches.forEach((combo, i) => {
        if (i) dd.append(el('span', 'raccourcis-ou', 'ou'));
        combo.forEach((t, j) => { if (j) dd.append('+'); dd.append(el('kbd', '', t)); });
      });
      /** @type {HTMLElement} */ (dl).append(dt, dd);
    }
    d.append(corps);
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    document.body.append(d);
    dialogue = d;
  }
  if (!dialogue.open) dialogue.showModal();
  /** @type {HTMLElement|null} */ (dialogue.querySelector('.icone-btn'))?.focus();
}
