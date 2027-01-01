// @ts-check
// Dictée : maintenir pour parler (bouton, Espace/Entrée sur le bouton, ou Ctrl+Espace) ; le texte s'ajoute à la
// saisie, jamais d'envoi automatique. Deux moteurs : LOCAL (Vosk, rien ne quitte l'ordinateur, voix-dictee.js) ou
// EN LIGNE (Web Speech : le son part chez Microsoft ou Google). Le choix est relu à chaque pression.

import { creerDictee, ajouterDicte, MSG_INDISPONIBLE } from './micro.js';
import { creerDicteeLocale } from './voix-dictee.js';
import { OndeMicro } from './onde.js';

/** @type {any} */ const Effets = /** @type {any} */ (globalThis).Effets;

/**
 * @param {{bouton: HTMLButtonElement, boite: HTMLElement, provisoire: HTMLElement, barres: HTMLElement,
 *   anneau: HTMLElement, temps: HTMLElement, saisie: HTMLTextAreaElement, reduit: () => boolean,
 *   note: (message: string) => void, local?: {voulue: () => boolean, modele: () => string|null}}} o
 */
export function installerDictee(o) {
  const boutonMicro = /** @type {HTMLButtonElement} */ (o.bouton);
  const boiteDictee = o.boite;
  const provisoire = o.provisoire;
  const TITRE_MICRO = 'Maintenez pour dicter (ou Ctrl+Espace)';
  const onde = new OndeMicro({ barres: o.barres, anneau: o.anneau, temps: o.temps, reduit: o.reduit });
  let ecoute = false;
  /** @param {boolean} v */
  function poserEcoute(v) {
    ecoute = v;
    boutonMicro.classList.toggle('ecoute', v);
    boutonMicro.setAttribute('aria-pressed', String(v));
    boutonMicro.title = v ? "J'écoute… relâchez pour terminer" : TITRE_MICRO;
    boiteDictee.hidden = !v;
    if (v) { provisoire.textContent = ''; onde.demarrer(); Effets.signaler('micro-on'); }
    else { onde.arreter(); Effets.signaler('micro-off'); }
  }
  /** @param {string} prov @param {string} def */
  const surTexte = (prov, def) => {
      if (def) {
        o.saisie.value = ajouterDicte(o.saisie.value, def);
        o.saisie.dispatchEvent(new Event('input', { bubbles: true }));
      }
      provisoire.textContent = prov ? `${prov}…` : '';
  };
  /** @param {string} message */
  const surErreur = (message) => { if (ecoute) poserEcoute(false); o.note(message); };
  const enLigne = creerDictee({ lang: 'fr-FR', surTexte, surErreur });
  const locale = o.local ? creerDicteeLocale({ modele: o.local.modele, surTexte, surErreur }) : null;
  /** @type {{demarrer: () => void, arreter: () => void}|null} */ let enCours = null;
  const choisir = () => (locale && o.local?.voulue() ? locale : enLigne.disponible ? enLigne : null);
  function commencerDictee() {
    if (ecoute) return;
    enCours = choisir();
    if (!enCours) { o.note(MSG_INDISPONIBLE); return; }
    boutonMicro.dataset.moteur = enCours === locale ? 'local' : 'en-ligne';
    poserEcoute(true); enCours.demarrer();
  }
  function finirDictee() { if (!ecoute) return; poserEcoute(false); enCours?.arreter(); o.saisie.focus(); }
  addEventListener('pagehide', () => locale?.fermer());
  if (!enLigne.disponible && !locale) {
    boutonMicro.disabled = true;
    boutonMicro.title = MSG_INDISPONIBLE;
    boutonMicro.setAttribute('aria-label', MSG_INDISPONIBLE);
  } else {
    boutonMicro.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      try { boutonMicro.setPointerCapture(ev.pointerId); } catch { /* ignoré */ }
      commencerDictee();
    });
    boutonMicro.addEventListener('pointerup', finirDictee);
    boutonMicro.addEventListener('pointercancel', finirDictee);
    boutonMicro.addEventListener('lostpointercapture', finirDictee);
    boutonMicro.addEventListener('contextmenu', (ev) => ev.preventDefault());
    boutonMicro.addEventListener('keydown', (ev) => {
      if ((ev.key === ' ' || ev.key === 'Enter') && !ev.repeat) { ev.preventDefault(); commencerDictee(); }
    });
    boutonMicro.addEventListener('keyup', (ev) => { if (ev.key === ' ' || ev.key === 'Enter') { ev.preventDefault(); finirDictee(); } });
    document.addEventListener('keydown', (ev) => {
      if (ev.ctrlKey && !ev.shiftKey && ev.code === 'Space') { ev.preventDefault(); if (!ev.repeat) commencerDictee(); }
    });
    document.addEventListener('keyup', (ev) => {
      if ((ev.code === 'Space' || ev.key === 'Control') && document.activeElement !== boutonMicro) finirDictee();
    });
    window.addEventListener('blur', finirDictee);
  }
}
