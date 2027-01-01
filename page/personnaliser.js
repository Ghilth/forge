// @ts-check
// Apparence de FORGE : réglages (theme.js, gardés sur cet ordinateur), tiroir « Personnaliser », disposition
// (barre latérale, panneau d'activité à droite ou en bas), bascule clair/sombre, invitation aux sons, toast.
// Repris de la maquette (maquette/maquette.js). Les gabarits posés en innerHTML ne contiennent que des
// constantes (icônes, préréglages de theme.js) ; les noms saisis (Mes thèmes) et les voix passent en textContent.

import { iconeHtml, icone } from './icones.js';
import { echapper as esc } from './diff.js';
import { bornerTaille, normaliser } from './editeur-logique.js';

/* global Theme, Effets, Sons, Univers */
/** @type {any} */ const Theme = /** @type {any} */ (globalThis).Theme;
/** @type {any} */ const Univers = /** @type {any} */ (globalThis).Univers;
/** @type {any} */ const Effets = /** @type {any} */ (globalThis).Effets;
/** @type {any} */ const Sons = /** @type {any} */ (globalThis).Sons;

/** @param {string} s @param {ParentNode} [r] */
const $ = (s, r = document) => /** @type {HTMLElement} */ (r.querySelector(s));

const CLE_DISPOSITION = 'mon-editeur.disposition';

/** Paquet d'un univers (manifeste validé par le registre). @param {string} id */
const paquet = (id) => Univers.get(id) || Univers.get('sobre');

/**
 * Aperçu d'un univers (manifeste : `apercu`), nettoyé : seulement <i>, <b>, <em>, <span>, <br>, attributs class et
 * data-t, et du texte — un univers partagé ne peut rien glisser d'autre dans le tiroir.
 * @param {string} html @returns {DocumentFragment}
 */
export function apercuNettoye(html) {
  const t = document.createElement('template');
  t.innerHTML = String(html || '');
  const propre = document.createDocumentFragment();
  /** @param {Node} source @param {Node} cible */
  const copier = (source, cible) => {
    for (const n of source.childNodes) {
      if (n.nodeType === 3) { cible.appendChild(document.createTextNode(n.textContent ?? '')); continue; }
      if (n.nodeType !== 1) continue;
      const e = /** @type {Element} */ (n);
      const nom = e.tagName.toLowerCase();
      if (!['i', 'b', 'em', 'span', 'br'].includes(nom)) continue;
      const c = document.createElement(nom);
      const classe = e.getAttribute('class'); if (classe && /^[\w -]{1,120}$/.test(classe)) c.setAttribute('class', classe);
      const dt = e.getAttribute('data-t'); if (dt) c.setAttribute('data-t', dt.slice(0, 60));
      copier(e, c);
      cible.appendChild(c);
    }
  };
  copier(t.content, propre);
  return propre;
}

/** @type {Record<string, (v: number) => string>} */
/** Mots qui mènent à chaque section quand on cherche un réglage (en plus de ce qui y est écrit). */
const MOTS_SECTIONS = {
  univers: 'thème style apparence look ambiance', accent: 'accent couleur teinte bouton', theme: 'clair sombre nuit jour mode thème',
  fond: 'image papier peint arrière-plan fond', texte: 'police taille lettres écriture lire', disposition: 'panneau bulles transparence verre opacité espace place',
  anim: 'animation mouvement notification alerte', musique: 'son audio volume radio musique bruit', voix: 'micro dictée parler voix',
  missions: 'xp niveau trophée série', autor: 'permission sécurité droits accord', mes: 'sauvegarder enregistrer exporter importer réinitialiser',
};

/**
 * Recherche dans Personnaliser : pour chaque section, les réglages qui contiennent tous les mots cherchés (casse et
 * accents ignorés). Une section dont le titre ou les mots-clés correspondent est montrée en entier.
 * @param {string} requete @param {{titre: string, mots: string, reglages: string[]}[]} sections
 * @returns {{section: boolean, reglages: boolean[]}[]}
 */
export function filtrerReglages(requete, sections) {
  const mots = normaliser(requete).split(/\s+/).filter(Boolean);
  const contient = (/** @type {string} */ t) => { const n = normaliser(t); return mots.every((m) => n.includes(m)); };
  return sections.map((s) => {
    if (!mots.length) return { section: true, reglages: s.reglages.map(() => true) };
    if (contient(`${s.titre} ${s.mots}`)) return { section: true, reglages: s.reglages.map(() => true) };
    const reglages = s.reglages.map(contient);
    return { section: reglages.some(Boolean), reglages };
  });
}

const FORMATS = {
  'fond.voile': (v) => (v === 0 ? 'neutre' : v < 0 ? `assombri ${-v} %` : `éclairci ${v} %`),
  'fond.flou': (v) => `${v} px`, 'fond.grain': (v) => `${v} %`,
  'matiere.opacite': (v) => `${Math.round(v * 100)} %`,
  'texte.taille': (v) => `${v} px`, 'texte.interligne': (v) => v.toFixed(2).replace('.', ','),
  'disposition.arrondi': (v) => `${v} px`, 'disposition.largeurBulles': (v) => `${v} car.`,
  'anim.volume': (v) => `${Math.round(v * 100)} %`, 'musique.volume': (v) => (v ? `${Math.round(v * 100)} %` : 'coupé'), 'anim.voixVitesse': (v) => `×${v.toFixed(2).replace('.', ',')}`,
  'voix.vitesse': (v) => `×${v.toFixed(2).replace('.', ',')}`, 'voix.sensibilite': (v) => `${Math.round(v * 100)} %`, 'voix.veilleMinutes': (v) => `${v} min`,
};

/** Groupe de boutons radio : clic + flèches gauche/droite. @param {HTMLElement} groupe @param {(b: HTMLElement) => void} surChoix */
export function segmentClavier(groupe, surChoix) {
  groupe.addEventListener('click', (e) => { const b = /** @type {HTMLElement} */ (e.target).closest('[role="radio"]'); if (b) surChoix(/** @type {HTMLElement} */ (b)); });
  groupe.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const btns = /** @type {HTMLElement[]} */ ([...groupe.querySelectorAll('[role="radio"]')]);
    const i = btns.indexOf(/** @type {HTMLElement} */ (document.activeElement));
    const n = btns[(i + (e.key === 'ArrowRight' ? 1 : -1) + btns.length) % btns.length];
    e.preventDefault(); n.focus(); surChoix(n);
  });
}

/**
 * Section « Autorisations » : réglages et règles du projet, tenus par le serveur (jamais dans localStorage).
 * Chaque fonction rend l'état à jour, ou null (serveur injoignable, aucun projet).
 * @typedef {{lectureSansDemander: boolean, testsSansDemander: boolean, rechercheSansDemander: boolean, pagesWebSansDemander: boolean}} ReglagesAutorisations
 * @typedef {{outil: string, motif: string, creeLe: string}} RegleProjet
 * @typedef {{projet: string, regles: RegleProjet[], reglages: ReglagesAutorisations}|null} EtatAutorisations
 * @typedef {{charger: () => Promise<EtatAutorisations>, regler: (partiel: Partial<ReglagesAutorisations>) => Promise<ReglagesAutorisations|null>,
 *   retirer: (r: RegleProjet) => Promise<EtatAutorisations>, toutRetirer: () => Promise<EtatAutorisations>}} Autorisations
 */

/** Une règle en mots : « Commande : npm run dev », « Pages web du domaine : example.com ». @param {RegleProjet} r */
export function texteRegle(r) {
  if (r.outil === 'Bash' || r.outil === 'PowerShell') return { type: r.outil === 'PowerShell' ? 'PowerShell' : 'Commande', valeur: r.motif };
  if (r.outil === 'WebFetch') return { type: 'Pages web de l’hôte', valeur: r.motif };
  if (r.motif === '*') return { type: 'Outil', valeur: r.outil };
  return { type: r.outil, valeur: r.motif };
}

export class Apparence {
  /**
   * @param {{params: URLSearchParams, surChangement?: () => void, surDisposition?: () => void,
   *   demanderNotifications?: () => Promise<boolean>, notificationsDisponibles?: boolean, miniHudDisponible?: boolean,
   *   musique?: {stylesRadio: () => string[][], dossier: () => {dossier: string, fichiers: any[], erreur?: string},
   *     chargerDossier: () => Promise<any>, choisirDossier: (chemin: string) => Promise<{ok: boolean, erreur?: string}>,
   *     chargerCatalogue: () => Promise<any>, basculer: () => any, lecture: () => boolean, ouvrirCredits: () => any,
   *     monter?: (bloc: HTMLElement) => void},
   *   missions?: {ouvrir: (onglet: 'journal'|'trophees') => void, exporter: () => void, reinitialiser: () => Promise<void>},
   *   autorisations?: Autorisations, voix?: {monter: (bloc: HTMLElement, choixVoix: HTMLSelectElement|null, reveils: HTMLElement|null) => void}}} o
   * params : réglages passés dans l'adresse (captures) : univers, preset, mode, accent, fond, verre, anim, panneau, crt, decor.
   */
  constructor(o) {
    this.o = o;
    this.r = Theme.chargerReglages();
    this.#appliquerParams(o.params);
    this.etat = Theme.appliquerTheme(this.r);
    this.disposition = { lat: true, act: true };
    try { Object.assign(this.disposition, JSON.parse(localStorage.getItem(CLE_DISPOSITION) || '{}')); } catch { /* rien */ }
    this.app = $('#app');
    this.tiroir = $('#tiroir');
    this.corps = $('#tiroir-corps');
    /** @type {Element|null} */ this.focusAvant = null;
    /** @type {HTMLElement|null} dernier réglage touché dans le tiroir (gardé à sa place quand un réglage s'applique) */ this.dernierFocusTiroir = null;
    this.minuteurToast = 0;
    this.minuteurInvite = 0;
    /** @type {EtatAutorisations} section « Autorisations » (lue au serveur à l'ouverture du tiroir) */ this.autor = null;
    Theme.surveillerSysteme(() => { if (this.r.mode === 'systeme') this.appliquer({ sauver: false }); });
    this.#brancher();
  }

  /** @param {URLSearchParams} params */
  #appliquerParams(params) {
    const r = this.r;
    const pid = params.get('preset');
    if (pid && Theme.PRESET[pid]) {
      const p = Theme.PRESET[pid];
      if (p.mode === 'clair') r.presetClair = pid; else r.presetSombre = pid;
      r.mode = p.mode;
      r.univers = 'sobre';
    }
    if (Theme.UNIVERS_PAR_ID[params.get('univers') ?? '']) r.univers = params.get('univers');
    if (params.get('crt')) r.anim.crt = params.get('crt') === '1';
    if (params.get('decor')) r.anim.decor = params.get('decor') === '1';
    if (['clair', 'sombre', 'systeme'].includes(params.get('mode') ?? '')) r.mode = params.get('mode');
    if (params.get('accent')) r.accent = '#' + String(params.get('accent')).replace('#', '');
    const fond = params.get('fond');
    if (fond) {
      const [type, id] = fond.split(':');
      if (['uni', 'degrade', 'image'].includes(type)) r.fond.type = type;
      if (type === 'degrade' && Theme.DEGRADES[id]) r.fond.degrade = id;
      if (type === 'image' && Theme.IMAGES_INTEGREES[id]) r.fond.image = id;
    }
    if (params.get('verre')) r.matiere.verre = params.get('verre') === '1';
    if (params.get('anim') === '0') r.anim.animations = false;
    if (['droite', 'bas'].includes(params.get('panneau') ?? '')) r.disposition.panneau = params.get('panneau');
    this.r = Theme.valider(r);
  }

  /** Règle une valeur (chemin « disposition.panneau »…) et l'applique. @param {string} chemin @param {any} v */
  regler(chemin, v) { this.#regler(chemin, v); }

  /** Applique (et enregistre) les réglages, prévient les effets et l'application. Résolue une fois appliqués. */
  appliquer({ sauver = true } = {}) {
    const garde = this.#garderTiroir();
    this.r = Theme.valider(this.r);
    const id = this.r.univers;
    if (!Univers.cssPret(id)) {
      // Feuille de l'univers pas encore là : on la charge, puis on applique (l'ancien univers reste affiché d'ici là).
      if (sauver) Theme.sauverReglages(this.r);
      return Univers.chargerCss(id).then(() => { if (this.r.univers === id) return this.appliquer({ sauver: false }); });
    }
    this.etat = Theme.appliquerTheme(this.r);
    if (sauver) Theme.sauverReglages(this.r);
    Effets.configurer(this.r, this.etat);
    this.#majTiroir();
    this.majDisposition();
    this.#majBoutonMode();
    this.o.surChangement?.();
    garde();
    return Promise.resolve();
  }

  /**
   * Le tiroir reste ouvert, à la même place et avec le même focus quand un réglage s'applique (nouvel univers,
   * nouvelles polices, autre taille de texte…) : le réglage touché garde sa position à l'écran. Renvoie la remise
   * en place, à appeler une fois les réglages appliqués.
   */
  #garderTiroir() {
    if (!this.tiroir || this.tiroir.hidden) return () => {};
    const corps = this.corps;
    const actif = /** @type {HTMLElement|null} */ (document.activeElement);
    const ancre = actif && corps.contains(actif) ? actif : this.dernierFocusTiroir?.isConnected ? this.dernierFocusTiroir : null;
    const hautAvant = ancre ? ancre.getBoundingClientRect().top : 0;
    const defilAvant = corps.scrollTop;
    return () => {
      if (this.tiroir.hidden) { this.tiroir.hidden = false; $('#voile-tiroir').hidden = false; }
      this.tiroir.scrollTop = 0; // le tiroir lui-même ne défile jamais (seul son corps défile)
      const recaler = () => {
        if (ancre?.isConnected && ancre.offsetParent) corps.scrollTop += ancre.getBoundingClientRect().top - hautAvant;
        else corps.scrollTop = defilAvant;
      };
      recaler();
      requestAnimationFrame(recaler); // polices et feuille de l'univers posées au rendu suivant
      if (ancre?.isConnected && !this.tiroir.contains(document.activeElement)) ancre.focus({ preventScroll: true });
    };
  }

  get mouvementReduit() {
    return matchMedia('(prefers-reduced-motion: reduce)').matches || !this.r.anim.animations;
  }

  /** @param {string} t */
  toast(t) {
    const el = $('#toast');
    el.textContent = t; el.hidden = false;
    clearTimeout(this.minuteurToast);
    this.minuteurToast = window.setTimeout(() => { el.hidden = true; }, 2600);
  }

  // ───────── Disposition ─────────

  majDisposition() {
    const w = innerWidth;
    const app = this.app;
    app.dataset.lat = w <= 820 ? 'overlay' : this.disposition.lat ? 'on' : 'off';
    app.dataset.act = !this.disposition.act ? 'off' : (this.r.disposition.panneau === 'bas' || w < 1100) ? 'bas' : 'droite';
    // Taille du panneau choisie au séparateur (sinon celle d'origine), resserrée si la fenêtre est petite.
    const { largeurPanneau: lp, hauteurPanneau: hp } = this.r.disposition;
    const [lmin, lmax] = Theme.PANNEAU.largeur, [hmin, hmax] = Theme.PANNEAU.hauteur;
    if (lp === null) app.style.removeProperty('--w-act');
    else app.style.setProperty('--w-act', `${bornerTaille(lp, { min: lmin, max: lmax, disponible: w - (app.dataset.lat === 'on' ? 320 : 48), resteMin: 360 })}px`);
    if (hp === null) app.style.removeProperty('--h-act');
    else app.style.setProperty('--h-act', `${bornerTaille(hp, { min: hmin, max: hmax, disponible: innerHeight, resteMin: 220 })}px`);
    $('#bascule-laterale').setAttribute('aria-pressed', String(w <= 820 ? app.classList.contains('lat-ouverte') : this.disposition.lat));
    const act = $('#bascule-activite');
    act.setAttribute('aria-pressed', String(this.disposition.act));
    act.replaceChildren(icone(app.dataset.act === 'bas' ? 'panel-bottom' : 'panel-right'));
    this.o.surDisposition?.();
  }

  /** Affiche ou masque la barre latérale (tiroir sur écran étroit). @param {boolean} [force] */
  basculerLaterale(force) {
    if (innerWidth <= 820) this.app.classList.toggle('lat-ouverte', force);
    else { this.disposition.lat = force ?? !this.disposition.lat; this.#sauverDisposition(); }
    this.majDisposition();
  }

  /** Affiche ou masque le panneau d'activité. @param {boolean} [force] */
  basculerActivite(force) {
    this.disposition.act = force ?? !this.disposition.act;
    this.#sauverDisposition();
    this.majDisposition();
  }

  #sauverDisposition() { try { localStorage.setItem(CLE_DISPOSITION, JSON.stringify(this.disposition)); } catch { /* rien */ } }

  fermerLateraleMobile() { this.app.classList.remove('lat-ouverte'); this.majDisposition(); }

  #majBoutonMode() {
    const clair = this.etat.mode === 'clair';
    const b = $('#bascule-mode');
    b.replaceChildren(icone(clair ? 'moon' : 'sun'));
    b.setAttribute('aria-label', clair ? 'Passer en thème sombre' : 'Passer en thème clair');
    b.title = b.getAttribute('aria-label') ?? '';
  }

  // ───────── Branchements ─────────

  #brancher() {
    $('#bascule-laterale').addEventListener('click', () => this.basculerLaterale());
    $('#fermer-laterale').addEventListener('click', () => this.fermerLateraleMobile());
    $('#bascule-activite').addEventListener('click', () => this.basculerActivite());
    addEventListener('resize', () => this.majDisposition());
    $('#bascule-mode').addEventListener('click', () => { this.r.mode = this.etat.mode === 'clair' ? 'sombre' : 'clair'; this.appliquer(); });

    $('#ouvrir-perso').addEventListener('click', () => (this.tiroir.hidden ? this.ouvrirTiroir() : this.fermerTiroir()));
    $('#fermer-tiroir').addEventListener('click', () => this.fermerTiroir());
    $('#voile-tiroir').addEventListener('click', () => this.fermerTiroir());
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!this.tiroir.hidden) { e.preventDefault(); this.fermerTiroir(); }
        else if (this.app.classList.contains('lat-ouverte')) this.fermerLateraleMobile();
      }
      if (e.key === 'Tab' && !this.tiroir.hidden) {
        const f = /** @type {HTMLElement[]} */ ([...this.tiroir.querySelectorAll('button, input, select, textarea, [tabindex]:not([tabindex="-1"])')])
          .filter((x) => !(/** @type {any} */ (x).disabled) && x.offsetParent !== null && x.tabIndex !== -1);
        const premier = f[0], dernier = f[f.length - 1];
        if (e.shiftKey && document.activeElement === premier) { e.preventDefault(); dernier.focus(); }
        else if (!e.shiftKey && document.activeElement === dernier) { e.preventDefault(); premier.focus(); }
      }
    });

    // Sons : coupés tant que l'utilisateur ne les allume pas ; une invitation au premier clic, une seule fois.
    addEventListener('pointerdown', (e) => {
      // « Sobre » reste calme : pas d'invitation (les sons s'allument dans Personnaliser).
      if (this.r.univers === 'sobre' || this.r.anim.son || this.r.anim.sonsProposes || !$('#invite-sons').hidden) return;
      if (/** @type {HTMLElement} */ (e.target).closest('#invite-sons, #tiroir')) return;
      $('#invite-sons-titre').textContent = paquet(this.r.univers).textes.inviteSons;
      $('#invite-sons').hidden = false;
      this.minuteurInvite = window.setTimeout(() => this.#fermerInvite(false), 9000);
    }, true);
    $('#invite-sons-oui').addEventListener('click', () => this.#fermerInvite(true));
    $('#invite-sons-non').addEventListener('click', () => this.#fermerInvite(false));
  }

  /** @param {boolean} activer */
  #fermerInvite(activer) {
    clearTimeout(this.minuteurInvite);
    $('#invite-sons').hidden = true;
    this.r.anim.sonsProposes = true;
    if (activer) this.r.anim.son = true;
    this.appliquer();
    if (activer) { Sons.jouer('succes'); this.toast('Sons activés · volume dans Personnaliser'); }
  }

  ouvrirTiroir({ sansAnimation = false } = {}) {
    if (!this.corps.firstElementChild) {
      this.#construireTiroir();
      this.corps.addEventListener('focusin', (e) => { this.dernierFocusTiroir = /** @type {HTMLElement} */ (e.target); });
      const champ = /** @type {HTMLInputElement|null} */ (document.getElementById('recherche-reglages'));
      champ?.addEventListener('input', () => this.#chercher(champ.value));
      champ?.addEventListener('keydown', (e) => { if (e.key === 'Escape' && champ.value) { e.preventDefault(); e.stopPropagation(); champ.value = ''; this.#chercher(''); } });
    }
    if (!this.tiroir.hidden) return; // déjà ouvert : rien ne bouge
    this.focusAvant = document.activeElement;
    if (sansAnimation) this.tiroir.style.animation = 'none';
    this.tiroir.hidden = false; $('#voile-tiroir').hidden = false;
    $('#ouvrir-perso').setAttribute('aria-expanded', 'true');
    this.#majTiroir();
    this.chargerAutorisations();
    // L'univers affiché est visible d'emblée dans la liste (même rangé loin, dans sa famille).
    this.corps.querySelector('.carte-univers[aria-pressed="true"]')?.scrollIntoView({ block: 'center' });
    $('#fermer-tiroir').focus();
  }

  /** Unités cherchables d'une section : réglages « feuilles » (aucun autre réglage dedans). @param {Element} section */
  #reglagesDe(section) {
    const tous = [...section.querySelectorAll('.interrupteur, .champ, .ligne-champs, .univers-liste, .pastilles, .galerie, .voix-modele, .choix-musique, .mes-themes, #form-theme, .sous-section > p.champ-aide')];
    return /** @type {HTMLElement[]} */ (tous.filter((e) => !tous.some((x) => x !== e && e.contains(x))));
  }

  /** Filtre le tiroir (« Chercher un réglage… »). @param {string} requete */
  #chercher(requete) {
    const sections = [...this.corps.querySelectorAll('.section')];
    const unites = sections.map((s) => this.#reglagesDe(s));
    const res = filtrerReglages(requete, sections.map((s, i) => ({
      titre: s.querySelector('.section-titre')?.textContent ?? '', mots: /** @type {HTMLElement} */ (s).dataset.mots ?? '',
      reglages: unites[i].map((u) => u.textContent ?? ''),
    })));
    const actif = Boolean(requete.trim());
    sections.forEach((s, i) => {
      s.classList.toggle('hors-recherche', !res[i].section);
      unites[i].forEach((u, j) => u.classList.toggle('hors-recherche', !res[i].reglages[j]));
      s.querySelectorAll('details.plus-options').forEach((d) => {
        const det = /** @type {HTMLDetailsElement} */ (d);
        if (actif) { if (det.dataset.ouvertAvant === undefined) det.dataset.ouvertAvant = det.open ? '1' : '0'; det.open = true; }
        else if (det.dataset.ouvertAvant !== undefined) { det.open = det.dataset.ouvertAvant === '1'; delete det.dataset.ouvertAvant; }
      });
    });
    const vide = document.getElementById('recherche-reglages-vide');
    if (vide) vide.hidden = !actif || res.some((r) => r.section);
    this.corps.scrollTop = 0;
  }

  fermerTiroir() {
    this.tiroir.hidden = true; $('#voile-tiroir').hidden = true;
    $('#ouvrir-perso').setAttribute('aria-expanded', 'false');
    /** @type {HTMLElement} */ (this.focusAvant || $('#ouvrir-perso')).focus?.();
  }

  /** Fait défiler le tiroir jusqu'à une section (id sans « s- »). @param {string} id */
  allerA(id) {
    const s = this.corps.querySelector(`#s-${CSS.escape(id)}`);
    if (s) this.corps.scrollTop = /** @type {HTMLElement} */ (s).offsetTop - this.corps.offsetTop - 8;
  }

  // ───────── Tiroir « Personnaliser » ─────────

  /** @param {string} chemin */
  #lire(chemin) { return Theme.effectif(this.r, chemin); } // réglages « automatiques » : valeur de l'univers
  /** @param {string} chemin @param {any} v */
  #regler(chemin, v) {
    const k = chemin.split('.'); const fin = /** @type {string} */ (k.pop());
    k.reduce((/** @type {any} */ o, x) => o[x], this.r)[fin] = v;
    this.appliquer();
  }

  /**
   * Case à cocher du tiroir. « Activer les notifications » demande d'abord la permission à Edge (le clic est le
   * geste exigé) ; refusée, la case se décoche et un message dit où la rendre.
   * @param {HTMLInputElement} i
   */
  #basculer(i) {
    const chemin = i.dataset.chemin ?? '';
    if (chemin === 'anim.notifications' && i.checked && this.o.demanderNotifications) {
      this.o.demanderNotifications().then((ok) => {
        if (!ok) { i.checked = false; this.toast('Notifications refusées : autorisez-les pour FORGE dans les paramètres du site (cadenas).'); }
        this.#regler(chemin, ok);
      });
      return;
    }
    this.#regler(chemin, i.checked);
  }

  #apercuSobre() {
    const p = Theme.presetEffectif({ ...this.r, univers: 'sobre' });
    return `<span class="mini" style="background:${p.bg}"><span class="mini-lat" style="background:${p.elev1}"><i style="background:${p.accent}"></i><i style="background:${p.muted}"></i><i style="background:${p.muted}"></i></span>
      <span class="mini-centre"><span class="mini-bulle v" style="background:color-mix(in oklch, ${p.accent} 28%, ${p.surface})"></span><span class="mini-bulle c" style="background:${p.surface};border:1px solid ${p.border}"></span><span class="mini-bouton" style="background:${p.accent}"></span></span></span>`;
  }

  #construireTiroir() {
    const section = (/** @type {string} */ id, /** @type {string} */ ic, /** @type {string} */ titre, /** @type {string} */ contenu) =>
      `<section class="section" id="s-${id}" data-mots="${esc(MOTS_SECTIONS[/** @type {keyof MOTS_SECTIONS} */ (id)] ?? '')}"><h3 class="section-titre">${iconeHtml(ic)}${titre}</h3>${contenu}</section>`;
    const segment = (/** @type {string} */ chemin, /** @type {[string, string, string?][]} */ options, /** @type {string} */ label = '') => `<div class="champ">${label ? `<span class="champ-label">${label}</span>` : ''}
      <div class="segment" role="radiogroup" aria-label="${esc(label || chemin)}" data-chemin="${chemin}">
      ${options.map(([v, l, ic]) => `<button type="button" role="radio" data-valeur="${v}">${ic ? iconeHtml(ic) : ''}${l}</button>`).join('')}</div></div>`;
    const curseur = (/** @type {string} */ chemin, /** @type {string} */ label, /** @type {{min: number, max: number, step?: number, bornes?: string[]}} */ o) => `<div class="champ"><div class="champ-ligne"><label class="champ-label" for="c-${chemin}">${label}</label><span class="champ-valeur" data-valeur-de="${chemin}"></span></div>
      <input type="range" id="c-${chemin}" data-chemin="${chemin}" min="${o.min}" max="${o.max}" step="${o.step || 1}">
      ${o.bornes ? `<div class="bornes"><span>${o.bornes[0]}</span><span>${o.bornes[1]}</span></div>` : ''}</div>`;
    const interrupteur = (/** @type {string} */ chemin, /** @type {string} */ label, aide = '') => `<label class="interrupteur"><span><span class="champ-label">${label}</span>${aide ? `<br><span class="champ-aide">${aide}</span>` : ''}</span>
      <input type="checkbox" data-chemin="${chemin}"><span class="bascule" aria-hidden="true"></span></label>`;

    const presets = Theme.PRESETS.map((/** @type {any} */ p) => `<button class="preset" type="button" data-preset="${p.id}" aria-pressed="false" title="${esc(p.nom)}">
      <span class="mini" style="background:${p.bg}">
        <span class="mini-lat" style="background:${p.elev1}"><i style="background:${p.accent}"></i><i style="background:${p.muted}"></i><i style="background:${p.muted}"></i><i style="background:${p.muted}"></i></span>
        <span class="mini-centre"><span class="mini-bulle v" style="background:color-mix(in oklch, ${p.accent} 28%, ${p.surface})"></span>
        <span class="mini-bulle c" style="background:${p.surface};border:1px solid ${p.border}"></span>
        <span class="mini-bouton" style="background:${p.accent}"></span></span>
      </span>
      <span class="preset-nom">${esc(p.nom)}<span class="preset-mode" title="${p.mode === 'clair' ? 'Clair' : 'Sombre'}">${iconeHtml(p.mode === 'clair' ? 'sun' : 'moon')}</span></span>
    </button>`).join('');
    const accents = '<button class="pastille pastille-auto" type="button" data-accent="" aria-pressed="false" aria-label="Couleur du thème" title="Couleur du thème"></button>'
      + Theme.ACCENTS.map((/** @type {any} */ a) => `<button class="pastille" type="button" data-accent="${a.hex}" style="background:${a.hex};color:${Theme.texteSur(a.hex)}" aria-pressed="false" aria-label="${a.nom}" title="${a.nom}"></button>`).join('')
      + `<label class="pastille pastille-perso" title="Couleur personnalisée">${iconeHtml('plus')}<input type="color" id="accent-perso" aria-label="Couleur personnalisée"></label>`;
    const degrades = Object.entries(Theme.DEGRADES).map(([id, d]) => `<button class="tuile" type="button" data-degrade="${id}" aria-pressed="false"><span>${esc(/** @type {any} */ (d).nom)}</span></button>`).join('');
    const images = `<button class="tuile tuile-import" type="button" id="importer-image">${iconeHtml('upload')}<span>Votre image</span></button>`
      + Object.entries(Theme.IMAGES_INTEGREES).map(([id, nom]) => `<button class="tuile" type="button" data-image="${id}" aria-pressed="false"><span>${esc(String(nom))}</span></button>`).join('')
      + '<button class="tuile" type="button" data-image="perso" aria-pressed="false" hidden><span>La vôtre</span></button>';
    const carte = (/** @type {any} */ u) => `<button class="carte-univers" type="button" data-choix-univers="${esc(u.id)}" aria-pressed="false">
      <span class="apercu-univers" data-apercu="${esc(u.id)}" aria-hidden="true"></span>
      <span class="carte-univers-texte"><span class="carte-univers-nom" data-police="${esc(u.id)}">${esc(u.nom)}</span><span class="carte-univers-accroche">${esc(u.accroche)}</span></span>
    </button>`;
    // Rangés par famille (Sobre, Science-fiction, Fun, Calme), dans l'ordre du registre.
    const univers = Univers.FAMILLES.map((/** @type {string} */ f) => {
      const liste = Theme.UNIVERS.filter((/** @type {any} */ u) => u.famille === f);
      if (!liste.length) return '';
      return `<div class="famille-univers" role="group" aria-label="${esc(f)}"><h4 class="famille-titre">${esc(f)}${liste.length > 1 ? ` <span class="famille-nb">· ${liste.length}</span>` : ''}</h4>
        <div class="univers-grille">${liste.map(carte).join('')}</div></div>`;
    }).join('');
    const reduitSysteme = matchMedia('(prefers-reduced-motion: reduce)').matches;

    const plus = (/** @type {string} */ contenu) => `<details class="plus-options"><summary>${iconeHtml('chevron-right')}Plus d’options</summary><div class="plus-options-corps">${contenu}</div></details>`;

    this.corps.innerHTML = // gabarit constant (aucune donnée saisie)
      section('univers', 'sparkles', 'Ambiance (univers)',
        `<p class="champ-aide">Change tout d’un coup : formes, couleurs, polices, effets et sons. Le texte reste lisible partout.</p>
         <div class="univers-liste" id="univers-liste">${univers}</div>
         <div class="champ" id="bloc-phosphore"><span class="champ-label" id="nuances-titre"></span><div class="segment" role="radiogroup" aria-labelledby="nuances-titre" id="phosphores"></div></div>`
        + plus(`<div id="bloc-crt">${interrupteur('anim.crt', 'Effet vieil écran', 'Fines lignes et bords assombris, comme un écran d’autrefois')}</div>`))
      + section('accent', 'droplet', 'Couleurs',
        `<span class="champ-label">Couleur principale</span><p class="champ-aide">La couleur des boutons et des éléments actifs.</p>
         <p class="champ-aide" id="aide-accent"></p><div class="pastilles" id="pastilles">${accents}</div>
         <div class="champ-ligne"><span class="lisibilite" id="lisibilite"></span><span class="apercu-accent"><span class="btn btn-primaire">Bouton</span></span></div>`)
      + section('theme', 'palette', 'Clair ou sombre',
        segment('mode', [['clair', 'Clair', 'sun'], ['sombre', 'Sombre', 'moon'], ['systeme', 'Comme Windows', 'monitor']])
        + `<span class="champ-label">Thèmes tout prêts</span><div class="galerie" id="galerie">${presets}</div>`)
      + section('fond', 'image', 'Fond d’écran',
        segment('fond.type', [['uni', 'Couleur unie'], ['degrade', 'Dégradé'], ['image', 'Image']])
        + `<div class="champ" id="bloc-degrade"><div class="tuiles">${degrades}</div>${interrupteur('fond.anime', 'Faire bouger le dégradé', 'Il change lentement de place')}</div>
         <div class="champ" id="bloc-image"><div class="tuiles">${images}</div><input type="file" id="fichier-image" accept="image/*" hidden>
         <span class="champ-aide">Cliquez sur « Votre image » ou glissez une image dessus. Elle reste sur cet ordinateur.</span></div>`
        + plus(curseur('fond.voile', 'Fond plus sombre ou plus clair', { min: -60, max: 60, step: 5, bornes: ['plus sombre', 'plus clair'] })
          + curseur('fond.flou', 'Flouter l’image de fond', { min: 0, max: 24, bornes: ['net', 'très flou'] })
          + curseur('fond.grain', 'Effet papier (petits points)', { min: 0, max: 100, step: 5, bornes: ['lisse', 'très visible'] })))
      + section('texte', 'type', 'Texte',
        curseur('texte.taille', 'Taille du texte', { min: 14, max: 20, bornes: ['petit', 'grand'] })
        + plus(curseur('texte.interligne', 'Espace entre les lignes', { min: 1.3, max: 1.9, step: 0.05, bornes: ['serré', 'aéré'] })
          + `<div id="bloc-polices-univers">${interrupteur('texte.policesUnivers', 'Polices de l’univers', 'Décochez pour revenir aux polices de Windows')}</div>`
          + segment('texte.police', [['systeme', 'De Windows'], ['segoe', 'Segoe UI'], ['arrondie', 'Arrondie']], 'Police des textes')
          + segment('texte.code', [['cascadia', 'Cascadia'], ['consolas', 'Consolas'], ['courier', 'Courier']], 'Police du code')
          + interrupteur('texte.ligatures', 'Signes du code combinés', '=> et != s’affichent en un seul signe')))
      + section('disposition', 'layout', 'Disposition',
        segment('disposition.panneau', [['droite', 'À droite', 'panel-right'], ['bas', 'En bas', 'panel-bottom']], 'Où afficher « Ce que fait Claude »')
        + segment('disposition.bulles', [['bulles', 'Bulles'], ['lignes', 'Lignes simples']], 'Présentation des messages')
        + plus(segment('disposition.densite', [['compacte', 'Serré'], ['confortable', 'Normal'], ['spacieuse', 'Aéré']], 'Espacement')
          + curseur('disposition.arrondi', 'Coins arrondis', { min: 0, max: 20, bornes: ['carrés', 'très ronds'] })
          + curseur('disposition.largeurBulles', 'Largeur des messages', { min: 52, max: 96, step: 2, bornes: ['étroits', 'larges'] })
          + interrupteur('matiere.verre', 'Panneaux transparents', 'On devine le fond derrière les panneaux')
          + curseur('matiere.opacite', 'Transparence des panneaux', { min: 0.55, max: 1, step: 0.01, bornes: ['transparents', 'pleins'] })
          + interrupteur('matiere.ombres', 'Ombres douces sous les panneaux')))
      + section('anim', 'sparkles', 'Animations et alertes',
        interrupteur('anim.animations', 'Animations', reduitSysteme ? 'Windows demande moins d’animations : elles restent coupées' : 'Les mouvements de l’interface (coupés si Windows en demande moins)')
        + interrupteur('anim.frappe', 'Réponses écrites au fil de l’eau', 'Le texte de Claude apparaît petit à petit')
        + '<div class="bloc-effets" id="bloc-effets">'
        + interrupteur('anim.decor', 'Fond animé', 'Particules, pluie ou grille : discret, en pause quand FORGE est caché')
        + interrupteur('anim.demarrage', 'Animation d’ouverture', 'Une fois par session ; un clic la passe')
        + interrupteur('anim.celebrations', 'Petite fête quand les tests passent', '1 seconde, ne bloque rien')
        + `</div><div class="sous-section" id="bloc-alertes"><span class="sous-titre">${iconeHtml('bell')}Alertes</span>`
        + interrupteur('anim.notifications', 'Notifications de Windows', 'Quand FORGE attend votre accord, a fini ou a un problème — seulement si sa fenêtre n’est pas devant')
        + interrupteur('anim.miniHudAuto', 'Ouvrir le mini-HUD quand je regarde ailleurs', 'Pendant que Claude travaille. Edge exige un clic : FORGE vous propose alors un bouton')
        + '</div>')
      + section('musique', 'music', 'Sons et musique',
        `<div class="sous-section"><span class="sous-titre">${iconeHtml('volume')}Sons</span>`
        + interrupteur('anim.son', 'Sons des boutons et des alertes', 'Clics, alertes, fin de tâche — chaque univers a les siens')
        + curseur('anim.volume', 'Volume des sons', { min: 0, max: 1, step: 0.05 })
        + `<button class="btn btn-contour btn-petit" type="button" id="tester-son" style="align-self:flex-start">${iconeHtml('volume')}Écouter</button></div>
        <div class="sous-section"><span class="sous-titre">${iconeHtml('message')}FORGE parle</span>`
        + interrupteur('anim.voix', 'Dire à voix haute où en est Claude', '« Tests terminés. Tout est vert. » — phrases courtes, voix de Windows')
        + curseur('anim.voixVitesse', 'Vitesse de la voix', { min: 0.7, max: 1.5, step: 0.05, bornes: ['posée', 'rapide'] })
        + `<div class="champ"><label class="champ-label" for="choix-voix">Voix</label><select class="select" id="choix-voix"></select></div>
         <button class="btn btn-contour btn-petit" type="button" id="tester-voix" style="align-self:flex-start">${iconeHtml('play')}Écouter la voix</button></div>
         <div class="sous-section"><span class="sous-titre">${iconeHtml('music')}Musique</span><div id="bloc-musique-choix"></div></div>`)
      + section('voix', 'mic', 'Voix (parler à FORGE)',
        `<p class="champ-aide voix-note-vie-privee">Votre voix est reconnue <strong>sur cet ordinateur</strong> et ne part jamais ailleurs (sauf la dictée « en ligne », qui passe par Microsoft ou Google).</p>
         <div class="voix-modele" id="voix-modele-bloc"></div>`
        + interrupteur('voix.mainsLibres', 'Mains libres', 'Dites « Forge » puis votre demande : elle part au bout de 3 secondes (dites « annule » pour l’arrêter). Il faut d’abord télécharger la reconnaissance vocale ci-dessus')
        + plus(segment('voix.declencheur', [['mot', 'Dire « Forge »'], ['raccourci', 'Un raccourci clavier']], 'Comment lancer l’écoute')
          + '<p class="champ-aide">Raccourci : <kbd>Ctrl</kbd>+<kbd>Maj</kbd>+<kbd>Espace</kbd>, puis parlez (utile dans une pièce bruyante).</p>'
          + segment('voix.eveil', [['basse', 'Si c’est bien clair'], ['normale', 'Normalement'], ['haute', 'Très facilement']], 'FORGE réagit à « Forge »…')
          + '<p class="champ-aide">« Si c’est bien clair » (conseillé) : dites « Forge » en premier, distinctement. « Très facilement » : réagit plus vite, mais se trompe plus souvent.</p>'
          + segment('voix.dictee', [['auto', 'Sur l’ordinateur si possible'], ['locale', 'Sur l’ordinateur'], ['enligne', 'En ligne (Microsoft/Google)']], 'Bouton micro (dictée)')
          + interrupteur('voix.lireReponses', 'Lire un résumé de chaque réponse', 'Sinon, dites « Forge, lis la réponse ». Voix installées sur Windows')
          + curseur('voix.vitesse', 'Vitesse de lecture', { min: 0.7, max: 1.5, step: 0.05, bornes: ['posée', 'rapide'] })
          + `<div class="champ"><label class="champ-label" for="choix-voix-locale">Voix de lecture</label><select class="select" id="choix-voix-locale"></select></div>`
          + curseur('voix.veilleMinutes', 'Couper le micro quand FORGE est caché depuis', { min: 1, max: 60, step: 1 })
          + `<div class="sous-section"><span class="sous-titre">${iconeHtml('clock')}Ce que FORGE a cru entendre</span><p class="champ-aide">Les 20 dernières fois où FORGE a cru entendre « Forge ». Gardé en mémoire seulement : effacé à la fermeture, jamais envoyé.</p><ul class="voix-reveils" id="voix-reveils"></ul></div>`))
      + section('missions', 'trophy', 'Missions et trophées',
        `<p class="champ-aide">Chaque demande à Claude est une mission : à la fin, un petit bilan, des points d’expérience (XP), des niveaux, des trophées et une série de jours. Tout reste sur cet ordinateur.</p>`
        + `<div class="ligne-champs"><button class="btn btn-contour btn-petit" type="button" id="missions-journal">${iconeHtml('chart')}Journal de bord</button>
           <button class="btn btn-contour btn-petit" type="button" id="missions-trophees">${iconeHtml('trophy')}Salle des trophées</button></div>`
        + interrupteur('missions.actif', 'Afficher missions et trophées', 'Coupé : rien n’apparaît (le compte continue en silence)')
        + plus(interrupteur('missions.celebrations', 'Fêter les passages de niveau', 'Animation et son ; dans « Sobre », un simple message')
          + interrupteur('missions.barreXp', 'Afficher la barre d’expérience', 'Dans l’en-tête, la barre du bas de « Sobre » et le mini-HUD')
          + `<div class="ligne-champs"><button class="btn btn-contour btn-petit" type="button" id="missions-exporter">${iconeHtml('download')}Enregistrer ma progression (fichier)</button>
           <button class="btn btn-danger-contour btn-petit" type="button" id="missions-zero">${iconeHtml('rotate')}Tout remettre à zéro</button></div>`))
      + section('autor', 'shield', 'Autorisations',
        `<p class="champ-aide">Ce que Claude peut faire <strong>sans vous demander</strong>. Supprimer, écraser ou forcer un envoi (git push --force…) demande <strong>toujours</strong> votre accord.</p>
         <label class="interrupteur"><span><span class="champ-label">Lire les fichiers sans demander</span><br><span class="champ-aide">Lister, lire et chercher dans les fichiers du projet, regarder l’historique git</span></span>
           <input type="checkbox" data-reglage="lectureSansDemander"><span class="bascule" aria-hidden="true"></span></label>
         <label class="interrupteur"><span><span class="champ-label">Lancer les tests sans demander</span><br><span class="champ-aide">Attention : cela exécute le code du projet (npm test, pytest…). FORGE redemande si la configuration des tests change</span></span>
           <input type="checkbox" data-reglage="testsSansDemander"><span class="bascule" aria-hidden="true"></span></label>
         <label class="interrupteur"><span><span class="champ-label">Chercher sur le web sans demander</span><br><span class="champ-aide">La recherche part chez le moteur de recherche</span></span>
           <input type="checkbox" data-reglage="rechercheSansDemander"><span class="bascule" aria-hidden="true"></span></label>
         <label class="interrupteur"><span><span class="champ-label">Lire des pages web sans demander</span><br><span class="champ-aide">Coupé au départ : une page peut cacher des instructions piégées pour Claude. Jamais pour votre ordinateur ou votre réseau</span></span>
           <input type="checkbox" data-reglage="pagesWebSansDemander"><span class="bascule" aria-hidden="true"></span></label>
         <div class="sous-section"><span class="sous-titre">${iconeHtml('folder')}Ce que vous avez permis pour ce projet</span>
           <p class="champ-aide" id="autor-projet" aria-live="polite"></p>
           <ul class="mes-themes regles-projet" id="autor-regles"></ul>
           <button class="btn btn-danger-contour btn-petit" type="button" id="autor-tout" style="align-self:flex-start">${iconeHtml('trash')}Tout retirer</button></div>`)
      + section('mes', 'bookmark', 'Mes thèmes',
        `<p class="champ-aide">Gardez l’apparence actuelle sous un nom pour la retrouver plus tard.</p>
         <form class="ligne-champs" id="form-theme"><input type="text" id="nom-theme" placeholder="Nom du thème" maxlength="60" aria-label="Nom du thème"><button class="btn btn-secondaire" type="submit">${iconeHtml('save')}Enregistrer</button></form>
         <ul class="mes-themes" id="mes-themes"></ul>`
        + plus(`<div class="ligne-champs"><button class="btn btn-contour btn-petit" type="button" id="exporter">${iconeHtml('download')}Enregistrer dans un fichier</button>
         <button class="btn btn-contour btn-petit" type="button" id="importer">${iconeHtml('upload')}Ouvrir un fichier</button><input type="file" id="fichier-theme" accept="application/json,.json" hidden></div>
         <button class="btn btn-danger-contour btn-petit" type="button" id="reinitialiser" style="align-self:flex-start">${iconeHtml('rotate')}Tout remettre comme au début</button>`));

    const corps = this.corps;
    const q = (/** @type {string} */ s) => $(s, corps);
    Univers.chargerApercus();
    corps.querySelectorAll('[data-apercu]').forEach((x) => {
      const u = Univers.get(/** @type {HTMLElement} */ (x).dataset.apercu);
      if (u && u.id !== 'sobre' && u.apercu) x.append(apercuNettoye(u.apercu));
    });
    corps.querySelectorAll('.segment[data-chemin]').forEach((g) => segmentClavier(/** @type {HTMLElement} */ (g), (b) => this.#regler(/** @type {HTMLElement} */ (g).dataset.chemin ?? '', b.dataset.valeur)));
    corps.querySelectorAll('input[type="range"][data-chemin]').forEach((i) => i.addEventListener('input', () => this.#regler(/** @type {HTMLInputElement} */ (i).dataset.chemin ?? '', Number(/** @type {HTMLInputElement} */ (i).value))));
    corps.querySelectorAll('input[type="checkbox"][data-chemin]').forEach((i) => i.addEventListener('change', () => this.#basculer(/** @type {HTMLInputElement} */ (i))));
    q('#galerie').addEventListener('click', (e) => {
      const b = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest('[data-preset]')); if (!b) return;
      const p = Theme.PRESET[b.dataset.preset ?? ''];
      if (p.mode === 'clair') this.r.presetClair = p.id; else this.r.presetSombre = p.id;
      if (Theme.modeEffectif(this.r) !== p.mode) this.r.mode = p.mode;
      this.appliquer();
    });
    q('#pastilles').addEventListener('click', (e) => {
      const b = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest('[data-accent]')); if (!b) return;
      this.#regler('accent', b.dataset.accent || null);
    });
    q('#accent-perso').addEventListener('input', (e) => this.#regler('accent', /** @type {HTMLInputElement} */ (e.target).value));
    corps.addEventListener('click', (e) => {
      const cible = /** @type {HTMLElement} */ (e.target);
      const d = /** @type {HTMLElement|null} */ (cible.closest('[data-degrade]')); if (d) { this.r.fond.type = 'degrade'; this.#regler('fond.degrade', d.dataset.degrade); }
      const im = /** @type {HTMLElement|null} */ (cible.closest('[data-image]')); if (im) { this.r.fond.type = 'image'; this.#regler('fond.image', im.dataset.image); }
    });
    const zoneImport = q('#importer-image');
    zoneImport.addEventListener('click', () => q('#fichier-image').click());
    zoneImport.addEventListener('dragover', (e) => { e.preventDefault(); zoneImport.classList.add('survol'); });
    zoneImport.addEventListener('dragleave', () => zoneImport.classList.remove('survol'));
    zoneImport.addEventListener('drop', (e) => {
      e.preventDefault(); e.stopPropagation(); zoneImport.classList.remove('survol');
      const f = e.dataTransfer?.files[0]; if (f) this.#imageChoisie(f);
    });
    q('#fichier-image').addEventListener('change', (e) => {
      const i = /** @type {HTMLInputElement} */ (e.target); const f = i.files?.[0]; if (f) this.#imageChoisie(f); i.value = '';
    });
    q('#tester-son').addEventListener('click', () => Sons.jouer('succes', { force: true }));
    this.o.voix?.monter(/** @type {HTMLElement} */ (q('#voix-modele-bloc')), /** @type {HTMLSelectElement} */ (q('#choix-voix-locale')), /** @type {HTMLElement} */ (q('#voix-reveils')));
    const mi = this.o.missions;
    if (mi) {
      q('#missions-journal').addEventListener('click', () => { this.fermerTiroir(); mi.ouvrir('journal'); });
      q('#missions-trophees').addEventListener('click', () => { this.fermerTiroir(); mi.ouvrir('trophees'); });
      q('#missions-exporter').addEventListener('click', () => mi.exporter());
      q('#missions-zero').addEventListener('click', () => { mi.reinitialiser(); });
    }
    const au = this.o.autorisations;
    if (au) {
      for (const i of /** @type {HTMLInputElement[]} */ ([...corps.querySelectorAll('input[data-reglage]')])) {
        const cle = /** @type {keyof ReglagesAutorisations} */ (i.dataset.reglage);
        i.addEventListener('change', async () => {
          const r = await au.regler({ [cle]: i.checked });
          if (!r) { i.checked = !i.checked; this.toast('Serveur injoignable : réglage non changé'); return; }
          if (this.autor) this.autor.reglages = r;
          this.#majAutorisations();
        });
      }
      q('#autor-tout').addEventListener('click', async () => {
        if (!this.autor?.regles.length) return;
        if (!confirm(`Retirer les ${this.autor.regles.length} règles de ce projet ? Ces actions redemanderont une carte.`)) return;
        const e = await au.toutRetirer();
        if (e) { this.autor = e; this.#majAutorisations(); this.toast('Règles du projet retirées'); }
      });
    } else q('#s-autor').hidden = true;
    const mu = this.o.musique;
    if (mu?.monter) mu.monter(q('#bloc-musique-choix')); // « Que voulez-vous écouter ? » (lecteur.js), tenu à jour par le lecteur
    else q('#s-musique').querySelector('#bloc-musique-choix')?.closest('.sous-section')?.remove();
    q('#tester-voix').addEventListener('click', () => Sons.parler('Tests terminés. Tout est vert.', { force: true }));
    q('#univers-liste').addEventListener('click', (e) => {
      const b = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest('[data-choix-univers]'));
      if (!b || b.dataset.choixUnivers === this.r.univers) return;
      this.r.univers = b.dataset.choixUnivers;
      this.r.accent = null; // chaque univers a sa couleur ; on repart de la sienne
      // Pas de séquence de démarrage depuis le tiroir : elle recouvrait tout l'écran (tiroir compris) pendant le choix.
      this.appliquer();
    });
    segmentClavier(q('#phosphores'), (b) => this.#regler('accent', b.dataset.phosphore));
    const voixSelect = /** @type {HTMLSelectElement} */ (q('#choix-voix'));
    const remplirVoix = () => {
      const defaut = document.createElement('option');
      defaut.value = ''; defaut.textContent = 'Voix française par défaut';
      voixSelect.replaceChildren(defaut, ...Sons.voixFrancaises().map((/** @type {any} */ v) => {
        const o = document.createElement('option'); o.value = v.nom; o.textContent = v.nom; return o;
      }));
      voixSelect.value = this.r.anim.voixNom;
    };
    remplirVoix(); Sons.surVoixPretes(remplirVoix);
    voixSelect.addEventListener('change', () => this.#regler('anim.voixNom', voixSelect.value));
    q('#form-theme').addEventListener('submit', (e) => {
      e.preventDefault();
      const champ = /** @type {HTMLInputElement} */ (q('#nom-theme'));
      const nom = champ.value.trim() || `Thème du ${new Date().toLocaleDateString('fr-FR')}`;
      Theme.enregistrerTheme(nom, this.r); champ.value = '';
      this.#majMesThemes(); this.toast(`« ${nom} » enregistré`);
    });
    q('#exporter').addEventListener('click', () => {
      const blob = new Blob([Theme.exporter(this.r, 'Mon thème')], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'mon-theme.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      this.toast('Thème exporté (mon-theme.json)');
    });
    q('#importer').addEventListener('click', () => q('#fichier-theme').click());
    q('#fichier-theme').addEventListener('change', async (e) => {
      const i = /** @type {HTMLInputElement} */ (e.target); const f = i.files?.[0]; i.value = '';
      if (!f) return;
      try {
        const { nom, reglages } = Theme.importer(await f.text());
        this.r = reglages; this.appliquer(); this.toast(`« ${nom} » importé`);
      } catch { this.toast('Ce fichier n’est pas un thème lisible'); }
    });
    q('#reinitialiser').addEventListener('click', () => {
      if (!confirm('Revenir à l’apparence d’origine ? Vos thèmes enregistrés sont gardés.')) return;
      this.r = Theme.reglagesParDefaut(); this.appliquer(); this.toast('Apparence d’origine rétablie');
    });
    Theme.urlImage().then((/** @type {string|null} */ url) => { if (url) this.#majTuilePerso(url); });
  }

  /** @param {File} f */
  async #imageChoisie(f) {
    try {
      const url = await Theme.enregistrerImage(f);
      this.#majTuilePerso(url);
      this.r.fond.type = 'image'; this.#regler('fond.image', 'perso');
    } catch { this.toast('Image illisible'); }
  }

  /** @param {string} url */
  #majTuilePerso(url) {
    const t = /** @type {HTMLElement|null} */ (this.corps.querySelector('[data-image="perso"]'));
    if (!t) return;
    t.hidden = false; t.style.backgroundImage = `url("${url}")`;
  }

  /** Relit réglages et règles du projet affiché (à l'ouverture du tiroir, au changement de projet). */
  async chargerAutorisations() {
    if (!this.o.autorisations || !this.corps.firstElementChild) return;
    this.autor = await this.o.autorisations.charger();
    this.#majAutorisations();
  }

  #majAutorisations() {
    const corps = this.corps;
    if (!corps.firstElementChild || !this.o.autorisations) return;
    const e = this.autor ?? null;
    for (const i of /** @type {HTMLInputElement[]} */ ([...corps.querySelectorAll('input[data-reglage]')])) {
      i.disabled = !e;
      if (e) i.checked = !!e.reglages[/** @type {keyof ReglagesAutorisations} */ (i.dataset.reglage)];
    }
    const liste = $('#autor-regles', corps);
    const tout = /** @type {HTMLButtonElement} */ ($('#autor-tout', corps));
    $('#autor-projet', corps).textContent = !e ? 'Ouvrez un projet pour voir ses règles.'
      : e.regles.length ? `${e.regles.length} règle${e.regles.length > 1 ? 's' : ''} pour ${e.projet} — choisies avec « Toujours pour ce projet » sur une carte.`
        : `Aucune règle pour ${e.projet}. Sur une carte, « Toujours pour ce projet » en ajoute une (commande exacte).`;
    tout.hidden = !e || !e.regles.length;
    liste.replaceChildren(...(e?.regles ?? []).map((r) => {
      const li = document.createElement('li');
      const t = texteRegle(r);
      const nom = document.createElement('span'); nom.className = 'nom';
      const type = document.createElement('span'); type.className = 'regle-type'; type.textContent = `${t.type} : `;
      const code = document.createElement('code'); code.textContent = t.valeur;
      nom.append(type, code);
      nom.title = `${t.type} : ${t.valeur}${r.creeLe ? ` — depuis le ${new Date(r.creeLe).toLocaleDateString('fr-FR')}` : ''}`;
      const suppr = document.createElement('button');
      suppr.className = 'btn btn-contour btn-petit'; suppr.type = 'button'; suppr.textContent = 'Retirer';
      suppr.setAttribute('aria-label', `Retirer la règle ${t.type} : ${t.valeur}`);
      suppr.addEventListener('click', async () => {
        const nouvel = await this.o.autorisations?.retirer(r);
        if (nouvel) { this.autor = nouvel; this.#majAutorisations(); } else this.toast('Serveur injoignable : règle non retirée');
      });
      li.append(nom, suppr);
      return li;
    }));
  }

  #majMesThemes() {
    const liste = $('#mes-themes', this.corps);
    const themes = Theme.mesThemes();
    if (!themes.length) {
      const p = document.createElement('p'); p.className = 'vide-themes'; p.textContent = 'Aucun thème enregistré pour l’instant.';
      liste.replaceChildren(p);
      return;
    }
    liste.replaceChildren(...themes.map((/** @type {any} */ t) => {
      const li = document.createElement('li');
      const nom = document.createElement('span'); nom.className = 'nom'; nom.textContent = t.nom;
      const appliquer = document.createElement('button');
      appliquer.className = 'btn btn-contour btn-petit'; appliquer.type = 'button'; appliquer.textContent = 'Appliquer';
      appliquer.addEventListener('click', () => { this.r = t.reglages; this.appliquer(); this.toast(`« ${t.nom} » appliqué`); });
      const suppr = document.createElement('button');
      suppr.className = 'icone-btn'; suppr.type = 'button'; suppr.title = 'Supprimer';
      suppr.setAttribute('aria-label', `Supprimer ${t.nom}`);
      suppr.append(icone('trash'));
      suppr.addEventListener('click', () => { Theme.supprimerTheme(t.nom); this.#majMesThemes(); });
      li.append(nom, appliquer, suppr);
      return li;
    }));
  }

  #majTiroir() {
    const corps = this.corps;
    if (!corps.firstElementChild) return;
    const r = this.r, etat = this.etat;
    const q = (/** @type {string} */ s) => $(s, corps);
    const champDe = (/** @type {string} */ chemin, sel = '.champ') => /** @type {HTMLElement} */ (corps.querySelector(`[data-chemin="${chemin}"]`)?.closest(sel));
    const u = r.univers, sobre = u === 'sobre';
    corps.querySelectorAll('[data-choix-univers]').forEach((b) => {
      const on = /** @type {HTMLElement} */ (b).dataset.choixUnivers === u;
      b.setAttribute('aria-pressed', String(on));
      b.querySelector('.coche')?.remove();
      if (on) b.insertAdjacentHTML('beforeend', `<span class="coche">${iconeHtml('check')}</span>`);
    });
    q('[data-apercu="sobre"]').innerHTML = this.#apercuSobre();
    const pq = paquet(u);
    const nuances = pq.nuances || null;
    q('#bloc-phosphore').hidden = !nuances;
    q('#bloc-crt').hidden = !pq.drapeaux.balayage;
    const groupe = q('#phosphores');
    if (nuances && groupe.dataset.univers !== u) {
      groupe.dataset.univers = u;
      q('#nuances-titre').textContent = nuances.titre;
      groupe.replaceChildren(...nuances.liste.map((/** @type {{nom: string, hex: string}} */ ph) => {
        const b = document.createElement('button');
        b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.phosphore = ph.hex.toLowerCase();
        const puce = document.createElement('span'); puce.className = 'puce-couleur'; puce.style.background = ph.hex;
        b.append(puce, document.createTextNode(ph.nom));
        return b;
      }));
    }
    groupe.querySelectorAll('[data-phosphore]').forEach((b) => {
      const on = (r.accent || pq.accent || '').toLowerCase() === /** @type {HTMLElement} */ (b).dataset.phosphore;
      b.setAttribute('aria-checked', String(on)); /** @type {HTMLElement} */ (b).tabIndex = on ? 0 : -1;
    });
    q('#s-theme').hidden = !sobre;
    q('#s-fond').hidden = !sobre;
    q('#aide-accent').textContent = sobre ? '' : pq.textes.aideAccent;
    q('#aide-accent').hidden = sobre;
    q('#bloc-polices-univers').hidden = sobre;
    for (const c of ['texte.police', 'texte.code']) champDe(c).hidden = !sobre && r.texte.policesUnivers;
    champDe('disposition.arrondi').hidden = !sobre;
    q('#bloc-effets').hidden = sobre;
    champDe('anim.decor', '.interrupteur').hidden = !pq.drapeaux.decor;
    champDe('anim.volume').hidden = !r.anim.son;
    champDe('anim.notifications', '.interrupteur').hidden = !this.o.notificationsDisponibles;
    champDe('anim.miniHudAuto', '.interrupteur').hidden = !this.o.miniHudDisponible;
    /** @type {HTMLElement} */ (corps.querySelector('#bloc-alertes')).hidden = !this.o.notificationsDisponibles && !this.o.miniHudDisponible;
    champDe('anim.voixVitesse').hidden = !r.anim.voix;
    /** @type {HTMLElement} */ (q('#choix-voix').closest('.champ')).hidden = !r.anim.voix;
    corps.querySelectorAll('.segment[data-chemin]').forEach((g) => {
      const v = String(this.#lire(/** @type {HTMLElement} */ (g).dataset.chemin ?? ''));
      g.querySelectorAll('[role="radio"]').forEach((b) => {
        const on = /** @type {HTMLElement} */ (b).dataset.valeur === v;
        b.setAttribute('aria-checked', String(on)); /** @type {HTMLElement} */ (b).tabIndex = on ? 0 : -1;
      });
    });
    corps.querySelectorAll('input[type="range"][data-chemin]').forEach((x) => {
      const i = /** @type {HTMLInputElement} */ (x);
      const v = this.#lire(i.dataset.chemin ?? '');
      if (document.activeElement !== i) i.value = String(v);
      i.style.setProperty('--pct', ((v - Number(i.min)) / (Number(i.max) - Number(i.min))) * 100 + '%');
      const lab = corps.querySelector(`[data-valeur-de="${i.dataset.chemin}"]`);
      if (lab) lab.textContent = (FORMATS[i.dataset.chemin ?? ''] || String)(v);
    });
    corps.querySelectorAll('input[type="checkbox"][data-chemin]').forEach((i) => { /** @type {HTMLInputElement} */ (i).checked = !!this.#lire(/** @type {HTMLElement} */ (i).dataset.chemin ?? ''); });
    const actif = etat.preset.id;
    corps.querySelectorAll('[data-preset]').forEach((b) => {
      const on = /** @type {HTMLElement} */ (b).dataset.preset === actif;
      b.setAttribute('aria-pressed', String(on));
      b.querySelector('.coche')?.remove();
      if (on) b.insertAdjacentHTML('beforeend', `<span class="coche">${iconeHtml('check')}</span>`);
    });
    corps.querySelectorAll('[data-accent]').forEach((b) => {
      const on = (/** @type {HTMLElement} */ (b).dataset.accent || null) === (r.accent ? r.accent.toLowerCase() : null);
      b.setAttribute('aria-pressed', String(on));
      b.innerHTML = on ? iconeHtml('check') : '';
    });
    const perso = q('.pastille-perso');
    const estPerso = r.accent && !Theme.ACCENTS.some((/** @type {any} */ a) => a.hex === r.accent.toLowerCase());
    perso.style.background = estPerso ? r.accent : '';
    perso.style.boxShadow = estPerso ? '0 0 0 2px var(--text)' : '';
    /** @type {HTMLInputElement} */ (q('#accent-perso')).value = etat.accent.accent;
    const lis = q('#lisibilite');
    lis.dataset.etat = etat.accent.ajuste ? 'ajuste' : 'ok';
    const ratio = etat.accent.ratio.toFixed(1).replace('.', ',');
    lis.replaceChildren(icone(etat.accent.ajuste ? 'alert' : 'circle-check'),
      document.createTextNode(etat.accent.ajuste ? `Lisibilité ajustée (contraste ${ratio}:1)` : `Lisibilité ✓ (contraste ${ratio}:1)`));
    lis.title = 'Contraste du texte posé sur la couleur d’accent (WCAG AA : 4,5:1 au moins)';
    const clair = etat.mode === 'clair';
    corps.querySelectorAll('[data-degrade]').forEach((b) => {
      const t = /** @type {HTMLElement} */ (b);
      t.style.background = `${Theme.cssDegrade(t.dataset.degrade, clair)}, ${etat.preset.bg}`;
      t.setAttribute('aria-pressed', String(r.fond.type === 'degrade' && r.fond.degrade === t.dataset.degrade));
    });
    corps.querySelectorAll('[data-image]').forEach((b) => {
      const t = /** @type {HTMLElement} */ (b);
      if (t.dataset.image !== 'perso') t.style.backgroundImage = Theme.imageIntegree(t.dataset.image, etat.preset, etat.accent.accent);
      t.setAttribute('aria-pressed', String(r.fond.type === 'image' && r.fond.image === t.dataset.image));
    });
    q('#bloc-degrade').hidden = r.fond.type !== 'degrade';
    q('#bloc-image').hidden = r.fond.type !== 'image';
    if (sobre) for (const c of ['fond.flou', 'fond.grain']) champDe(c).hidden = r.fond.type === 'uni';
    champDe('matiere.opacite').hidden = !r.matiere.verre || (sobre && r.fond.type === 'uni');
    this.#majMesThemes();
  }
}
