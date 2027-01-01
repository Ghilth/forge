// @ts-check
// Fil de la conversation : messages (jamais de HTML venu des données : textContent et markdown.js),
// notes, erreurs, cartes d'autorisation, bandeau « Claude travaille… », état vide.

import { creerCarte, clore } from './autorisation.js';
import { niveauRisque } from './risque.js';
import { rendreMarkdown, ajouterMarkdown, pointDeCoupe } from './markdown.js';
import { icone } from './icones.js';

/** @typedef {import('./autorisation.js').Demande} Demande */
/** @typedef {import('./autorisation.js').Choix} Choix */

/**
 * Que faire à la (re)connexion de la WebSocket ? Fonction pure.
 * - `rouvrir` : on connaît la session, on la redemande au serveur ;
 * - `perdue` : un tour (ou une ouverture) était en cours sans session connue, il ne peut pas être rejoint ;
 * - `oublier` : conversation inactive sans session (rien à rejoindre) : le prochain envoi en ouvrira une ;
 * - `rien` : aucune conversation en cours.
 * @param {{sessionId: string|null, conversation: string|null, occupe: boolean}} e
 * @returns {'rouvrir'|'perdue'|'oublier'|'rien'}
 */
export function decisionReconnexion(e) {
  if (e.sessionId) return 'rouvrir';
  if (e.occupe) return 'perdue';
  if (e.conversation) return 'oublier';
  return 'rien';
}

/** Images reconnues à leur extension (vignette « image » plutôt que « fichier »). @param {string} nom */
function estImage(nom) { return /\.(png|jpe?g|gif|webp)$/i.test(nom); }

/** @param {string} tag @param {string} [cls] @param {string} [texte] */
function el(tag, cls, texte) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texte !== undefined) e.textContent = texte;
  return e;
}

/** @returns {string} heure courante « 14:02 » */
function heure() { return new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); }

/**
 * @typedef {Object} OptionsVue
 * @property {() => HTMLElement} construireVide état vide (salutation, suggestions)
 * @property {(risque: string, demande: Demande) => void} [surDemande] une nouvelle demande d'autorisation s'affiche
 * @property {() => string|null} [dossier] dossier du projet (affiché sous les commandes à autoriser)
 */

/** Demande d'origine de chaque carte (pour le mini-HUD). @type {WeakMap<HTMLElement, Demande>} */
const DEMANDES = new WeakMap();

export class VueConversation {
  /**
   * @param {HTMLElement} fil zone qui défile @param {HTMLElement} colonne colonne des messages
   * @param {(id: string, choix: Choix) => boolean|void} repondre @param {OptionsVue} options
   */
  constructor(fil, colonne, repondre, options) {
    this.fil = fil;
    this.colonne = colonne;
    this.repondre = repondre;
    this.o = options;
    /**
     * Bulle en cours d'écriture ; `figes` = caractères déjà rendus en blocs fermés, `nbFiges` = leurs nœuds.
     * @type {{element: HTMLElement, carte: HTMLElement, texte: string, prevu: boolean, figes: number, nbFiges: number}|null}
     */
    this.brouillon = null;
    /** @type {{element: HTMLElement, debut: number, minuteur: any}|null} */
    this.travail = null;
    this.vider();
  }

  vider() {
    this.colonne.replaceChildren();
    this.brouillon = null;
    /** @type {string|null} texte brut de la dernière réponse de Claude (lu à voix haute sur demande) */
    this.dernierTexte = null;
    if (this.travail) { clearInterval(this.travail.minuteur); this.travail = null; }
    this.colonne.append(this.o.construireVide());
  }

  /** Redessine l'état vide s'il est affiché (changement d'univers, de projet). */
  rafraichirVide() {
    const vide = this.colonne.querySelector(':scope > .vide');
    if (vide) vide.replaceWith(this.o.construireVide());
  }

  get estVide() { return !!this.colonne.querySelector(':scope > .vide'); }

  #enBas(marge = 160) { return this.fil.scrollHeight - this.fil.scrollTop - this.fil.clientHeight < marge; }

  /** @param {HTMLElement} e */
  #ajouter(e) {
    const enBas = this.#enBas();
    this.colonne.querySelector(':scope > .vide')?.remove();
    if (document.documentElement.classList.contains('anime-pret')) e.classList.add('apparait');
    const t = this.travail?.element;
    if (t && t.parentElement === this.colonne) this.colonne.insertBefore(e, t); else this.colonne.append(e);
    if (enBas) this.fil.scrollTop = this.fil.scrollHeight;
    return e;
  }

  /** Ajoute un élément au fil (carte de rapport de mission…), avant l'indicateur de travail. @param {HTMLElement} e */
  inserer(e) { return this.#ajouter(e); }

  #defiler() { if (this.#enBas(200)) this.fil.scrollTop = this.fil.scrollHeight; }

  /** Message de l'utilisateur : texte puis pièces jointes (noms). @param {string} texte @param {string[]} [noms] @param {boolean} [direct] */
  messageUtilisateur(texte, noms = [], direct = false) {
    this.terminerBrouillon();
    const msg = el('div', 'msg msg-vous');
    // Avatar et nom : affichés seulement en « Lignes simples » (en-tête de tour façon chat d'éditeur).
    const avatar = el('span', 'avatar avatar-vous');
    avatar.append(icone('user'));
    const corps = el('div', 'msg-corps');
    const auteur = el('div', 'msg-auteur msg-auteur-vous', 'Vous');
    corps.append(auteur);
    if (noms.length) {
      const pj = el('div', 'pieces-msg');
      for (const nom of noms) {
        const puce = el('span', 'puce-piece');
        const vis = el('span', 'puce-fichier');
        vis.append(icone(estImage(nom) ? 'image' : 'file-text'));
        const info = el('span', 'puce-info');
        info.append(el('span', 'puce-nom', nom), el('span', 'puce-taille', estImage(nom) ? 'Image' : 'Fichier'));
        puce.append(vis, info);
        pj.append(puce);
      }
      corps.append(pj);
    }
    if (texte) corps.append(el('div', 'bulle-vous', texte));
    if (direct) {
      corps.append(el('span', 'msg-heure', heure()));
      auteur.append(document.createTextNode(' '), el('span', 'msg-heure', heure()));
    }
    msg.append(avatar, corps);
    this.#ajouter(msg);
  }

  /** @param {boolean} brouillon @param {boolean} direct */
  #bulleClaude(brouillon, direct) {
    const msg = el('div', `msg msg-claude${brouillon ? ' brouillon' : ''}`);
    const avatar = el('span', 'avatar');
    avatar.append(icone('sparkles', 'ic-sobre'), icone('reacteur', 'ic-univers'));
    const corps = el('div', 'msg-corps');
    const auteur = el('div', 'msg-auteur', 'Claude');
    if (direct) auteur.append(document.createTextNode(' '), el('span', 'msg-heure', heure()));
    const carte = el('div', 'carte-claude');
    corps.append(auteur, carte);
    msg.append(avatar, corps);
    return { msg, carte };
  }

  /** Morceau de réponse en continu. @param {string} delta @param {boolean} [direct] */
  delta(delta, direct = false) {
    if (!this.brouillon) {
      const { msg, carte } = this.#bulleClaude(true, direct);
      this.brouillon = { element: msg, carte, texte: '', prevu: false, figes: 0, nbFiges: 0 };
      this.#ajouter(msg);
    }
    const b = this.brouillon;
    b.texte += delta;
    if (b.prevu) return;
    b.prevu = true;
    // Un rendu par image au plus : un long message reçu en mille morceaux ne se redessine pas mille fois.
    requestAnimationFrame(() => {
      b.prevu = false;
      if (this.brouillon !== b) return;
      // Les blocs déjà fermés (avant la dernière ligne vide hors code) restent tels quels : seule la fin du
      // message est redécoupée et redessinée. Rendu identique à rendreMarkdown(carte, texte).
      b.carte.querySelector('.curseur')?.remove(); // il a pu être posé dans un bloc figé
      while (b.carte.childNodes.length > b.nbFiges) b.carte.lastChild?.remove();
      const coupe = pointDeCoupe(b.texte);
      if (coupe > b.figes) {
        ajouterMarkdown(b.carte, b.texte.slice(b.figes, coupe));
        b.figes = coupe;
        b.nbFiges = b.carte.childNodes.length;
      }
      ajouterMarkdown(b.carte, b.texte.slice(b.figes));
      const dernier = b.carte.querySelector(':scope > :last-child');
      const curseur = el('span', 'curseur');
      (dernier && dernier.tagName === 'P' ? dernier : b.carte).append(curseur);
      this.#defiler();
    });
  }

  /** Message complet : remplace le brouillon, sinon nouvelle bulle. @param {string} texte @param {boolean} [direct] */
  message(texte, direct = false) {
    this.dernierTexte = texte;
    if (this.brouillon) {
      const b = this.brouillon;
      this.brouillon = null;
      rendreMarkdown(b.carte, texte);
      b.element.classList.remove('brouillon');
      this.#defiler();
    } else {
      const { msg, carte } = this.#bulleClaude(false, direct);
      rendreMarkdown(carte, texte);
      this.#ajouter(msg);
    }
  }

  /** Termine la bulle en cours : le prochain delta ouvrira une nouvelle bulle. */
  terminerBrouillon() {
    const b = this.brouillon;
    if (!b) return;
    this.brouillon = null;
    this.dernierTexte = b.texte;
    rendreMarkdown(b.carte, b.texte);
    b.element.classList.remove('brouillon');
  }

  /** @param {'erreur'|'avertissement'|'info'} genre @param {string} texte */
  note(genre, texte) {
    const n = el('div', `note note-${genre}`);
    const ic = el('span', 'note-icone');
    ic.append(icone(genre === 'erreur' ? 'circle-alert' : genre === 'avertissement' ? 'alert' : 'square'));
    n.append(ic, el('p', '', texte));
    this.#ajouter(n);
    return n;
  }

  /** Boîte d'erreur d'un tour : titre, explication, détail technique copiable. @param {string} titre @param {string} texte @param {string} [detail] */
  noteErreur(titre, texte, detail) {
    const n = el('div', 'note note-erreur');
    n.setAttribute('role', 'alert');
    const ic = el('span', 'note-icone');
    ic.append(icone('circle-alert'));
    const corps = el('div');
    corps.append(el('p', 'note-titre', titre), el('p', '', texte));
    if (detail) {
      corps.append(el('pre', '', detail));
      const actions = el('div', 'note-actions');
      const copier = /** @type {HTMLButtonElement} */ (el('button', 'btn btn-contour btn-petit'));
      copier.type = 'button';
      copier.append(icone('copy'), document.createTextNode('Copier le détail'));
      copier.addEventListener('click', () => {
        navigator.clipboard?.writeText(detail).then(() => { copier.lastChild && (copier.lastChild.textContent = 'Copié'); }, () => {});
      });
      actions.append(copier);
      corps.append(actions);
    }
    n.append(ic, corps);
    this.#ajouter(n);
    return n;
  }

  /** @param {Demande} demande @param {boolean} [direct] */
  demande(demande, direct = false) {
    if (this.#carte(demande.id)) return;
    const carte = creerCarte(demande, this.repondre, { dossier: this.o.dossier?.() ?? null });
    DEMANDES.set(carte, demande);
    this.#ajouter(carte);
    if (direct) this.o.surDemande?.(niveauRisque(demande), demande);
  }

  /**
   * Demandes encore sans clôture, dans l'ordre ; `repondu` = choix déjà cliqué (en attente de la clôture).
   * @returns {{demande: Demande, repondu: string|null}[]}
   */
  demandesEnAttente() {
    return [...this.colonne.querySelectorAll('.autor:not(.close)')].flatMap((c) => {
      const d = DEMANDES.get(/** @type {HTMLElement} */ (c));
      return d ? [{ demande: d, repondu: /** @type {HTMLElement} */ (c).dataset.choix ?? null }] : [];
    });
  }

  /**
   * Répond à une demande depuis une autre fenêtre (mini-HUD) par le bouton de sa carte : même chemin qu'un clic
   * ici, donc une seule réponse. @param {string} id @param {Choix} choix
   * @returns {boolean} réponse partie (false : déjà répondue, introuvable, ou non envoyée faute de connexion)
   */
  repondreA(id, choix) {
    const carte = this.#carte(id);
    if (!carte || carte.classList.contains('close') || carte.dataset.choix) return false;
    const b = /** @type {HTMLButtonElement|null} */ (carte.querySelector(`.autor-choix button[data-choix="${choix}"]`));
    if (!b || b.disabled) return false;
    b.click();
    return carte.dataset.choix === choix; // remis à zéro par la carte si l'envoi a échoué
  }

  /** @param {string} id @param {boolean} [annulee] */
  demandeClose(id, annulee = false) {
    const carte = this.#carte(id);
    if (carte) clore(carte, annulee);
  }

  /** Clôt toutes les cartes encore ouvertes (serveur relancé : elles n'existent plus). */
  cloreTout() {
    for (const c of this.colonne.querySelectorAll('.autor:not(.close)')) clore(/** @type {HTMLElement} */ (c));
  }

  /** Demandes d'autorisation encore sans réponse. */
  get demandesOuvertes() { return this.colonne.querySelectorAll('.autor:not(.close)').length; }

  /** @param {string} id @returns {HTMLElement|null} */
  #carte(id) {
    for (const c of this.colonne.querySelectorAll('.autor')) {
      if (/** @type {HTMLElement} */ (c).dataset.demande === id) return /** @type {HTMLElement} */ (c);
    }
    return null;
  }

  /**
   * Bandeau « Claude travaille… » en bas du fil (étape en cours, temps écoulé depuis `debut`).
   * @param {boolean} actif @param {number} [debut] horodatage du début du tour
   */
  poserTravail(actif, debut = Date.now()) {
    if (!actif) {
      if (this.travail) { clearInterval(this.travail.minuteur); this.travail.element.remove(); this.travail = null; }
      return;
    }
    if (this.travail) { this.travail.debut = debut; return; }
    const t = el('div', 'travaille');
    t.setAttribute('role', 'status');
    const orbite = el('span', 'orbite');
    orbite.setAttribute('aria-hidden', 'true');
    orbite.append(el('span'), el('span'), el('i'));
    const textes = el('span', 'travaille-texte');
    textes.append(el('span', 'travaille-titre', 'Claude travaille…'), el('span', 'travaille-etape', 'Je réfléchis…'));
    const temps = el('span', 'travaille-temps', '0 s');
    t.append(orbite, textes, temps);
    if (document.documentElement.classList.contains('anime-pret')) t.classList.add('apparait');
    this.colonne.querySelector(':scope > .vide')?.remove();
    this.colonne.append(t);
    const etat = { element: t, debut, minuteur: /** @type {any} */ (null) };
    const maj = () => { temps.textContent = dureeCourte(Date.now() - etat.debut); };
    maj();
    etat.minuteur = setInterval(maj, 1000);
    this.travail = etat;
    this.#defiler();
  }

  /** @param {string} etape phrase de l'action en cours */
  etapeTravail(etape) {
    const e = this.travail?.element.querySelector('.travaille-etape');
    if (e) e.textContent = etape;
  }
}

/** Durée lisible : « 8 s », « 1 min 05 », « 1 h 02 ». Fonction pure. @param {number} ms */
export function dureeCourte(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${String(s % 60).padStart(2, '0')}`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}
