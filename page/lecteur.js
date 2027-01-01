// @ts-check
// Lecteur de musique de FORGE : petit lecteur de l'en-tête (barre d'état dans « Sobre »), panneau de réglages rapides,
// vue « Crédits musicaux », entrées de la palette. Le son lui-même : page/musique.js.
//
// Règles : jamais de lecture sans un geste (clic, touche) ; tout texte venu d'un fichier (titres, noms de vos
// morceaux, crédits) est posé en textContent ; les réglages vivent dans ceux de l'apparence (`musique.*`).

import { icone, iconeHtml } from './icones.js';
import { Musique } from './musique.js';
import { ambianceVoulue, libelleSource } from './musique-logique.js';

/* global Univers, Sons */
/** @type {any} */ const Univers = /** @type {any} */ (globalThis).Univers;
/** @type {any} */ const Sons = /** @type {any} */ (globalThis).Sons;

/** Les trois choix, en mots simples (panneau du lecteur et Personnaliser). */
const CHOIX_MUSIQUE = [
  { id: 'ambiance', icone: 'sparkles', titre: 'La musique de mon univers', aide: 'Créée en direct par FORGE, elle change avec l’univers.' },
  { id: 'radio', icone: 'radio', titre: 'La radio FORGE', aide: 'Des morceaux libres : lofi, jazz, piano…' },
  { id: 'dossier', icone: 'folder', titre: 'Ma musique', aide: 'Les morceaux d’un dossier de mon ordinateur.' },
];

/** Genres de la radio : nom simple et icône (le catalogue garde ses identifiants). @type {Record<string, [string, string]>} */
export const GENRES = {
  lofi: ['Lofi tranquille', 'cafe'], jazz: ['Jazz', 'music'], piano: ['Piano', 'piano'], disco: ['Disco', 'disque'],
  monde: ['Musique du monde', 'globe'], medieval: ['Médiéval', 'crown'], chiptune: ['Jeux vidéo 8-bit', 'manette'],
  synthwave: ['Synthwave', 'couchant'], ragtime: ['Ragtime', 'clock'],
};

/** Options, en mots simples. */
const OPTIONS_MUSIQUE = [
  { id: 'attenuer', titre: 'Baisser la musique quand FORGE parle ou affiche une alerte', aide: 'elle remonte doucement ensuite' },
  { id: 'suivreUnivers', titre: 'Changer de musique quand je change d’univers', aide: 'pour « La musique de mon univers »' },
  { id: 'auDemarrage', titre: 'Lancer la musique à l’ouverture de FORGE', aide: 'dès votre premier clic : Edge ne joue rien avant' },
];

/**
 * @typedef {{id: string, style: string, fichier: string, titre: string, artiste: string, source: string,
 *   licence: string, licenceUrl: string, credit: string, album?: string}} PisteRadio
 */

export class Lecteur {
  /**
   * @param {{
   *   apparence: any, bus: EventTarget, jeton: string,
   *   api: (methode: string, chemin: string, corps?: any) => Promise<{ok: boolean, statut: number, corps: any}>,
   * }} o
   */
  constructor(o) {
    this.o = o;
    /** @type {{styles: Record<string, string>, pistes: PisteRadio[]}|null} */ this.catalogue = null;
    /** @type {Promise<any>|null} */ this.chargementCatalogue = null;
    /** @type {{dossier: string, fichiers: {id: string, nom: string, dossier: string, taille: number}[], erreur?: string}} */
    this.dossier = { dossier: '', fichiers: [] };
    /** @type {Map<string, Promise<any>>} */ this.ambiances = new Map();
    this.volumeAvantMuet = 0.25;
    /** @type {Set<() => void>} vues « Que voulez-vous écouter ? » à tenir à jour */ this.vues = new Set();
    this.compteChoix = 0;
    this.erreurDossier = '';
    this.musique = new Musique({ chargerAmbiance: (id) => this.#chargerAmbiance(id) });
    this.#construire();
    this.musique.addEventListener('change', () => { this.maj(); o.bus.dispatchEvent(new Event('musique')); });
    o.bus.addEventListener('apparence', () => this.synchroniser());
    let etatAvant = '';
    o.bus.addEventListener('etat', (e) => {
      const statut = /** @type {any} */ (e).detail?.statut ?? document.getElementById('statut')?.dataset.etat ?? '';
      if (statut === 'attente' && etatAvant !== 'attente') this.musique.baisser(4); // une autorisation est demandée
      etatAvant = statut;
    });
    // Alertes et voix : la musique se fait discrète (option « Baisser la musique pendant les alertes et la voix »).
    Sons?.ecouter?.((/** @type {string} */ type, /** @type {string} */ quoi) => {
      if (type === 'son' && ['alerte', 'alerteForte', 'erreur'].includes(quoi)) this.musique.baisser(3);
      if (type === 'voix') { if (quoi === 'debut') this.musique.baisser(); else this.musique.remonter(); }
    });
    this.synchroniser();
    this.#lancementAuDemarrage();
    addEventListener('pagehide', () => this.musique.fermer());
  }

  get r() { return this.o.apparence.r.musique; }

  // ───────── Données ─────────

  /** pistes.json (une fois). */
  chargerCatalogue() {
    this.chargementCatalogue ??= fetch('/musique/pistes/pistes.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((c) => {
        const pistes = Array.isArray(c?.pistes) ? c.pistes.filter((/** @type {any} */ p) => p && typeof p.fichier === 'string' && /^[a-z0-9-]+\/[a-z0-9._-]+$/i.test(p.fichier)) : [];
        this.catalogue = { styles: c?.styles && typeof c.styles === 'object' ? c.styles : {}, pistes };
        this.maj();
        return this.catalogue;
      })
      .catch(() => { this.catalogue = { styles: {}, pistes: [] }; return this.catalogue; });
    return this.chargementCatalogue;
  }

  /** Styles de la radio qui ont au moins une piste : [[id, libellé]]. */
  stylesRadio() {
    const c = this.catalogue;
    if (!c) return [];
    return Object.entries(c.styles).filter(([id]) => c.pistes.some((p) => p.style === id)).map(([id, nom]) => [id, String(nom)]);
  }

  /** Dossier de musique choisi et ses fichiers (serveur). */
  async chargerDossier() {
    const r = await this.o.api('GET', '/api/musique');
    if (r.ok && r.corps) this.dossier = { dossier: String(r.corps.dossier || ''), fichiers: Array.isArray(r.corps.fichiers) ? r.corps.fichiers : [], erreur: r.corps.erreur };
    return this.dossier;
  }

  /** @param {string} chemin @returns {Promise<{ok: boolean, erreur?: string}>} */
  async choisirDossier(chemin) {
    const r = await this.o.api('POST', '/api/musique/dossier', { chemin });
    if (!r.ok) return { ok: false, erreur: r.corps?.erreur || 'Dossier refusé' };
    this.dossier = { dossier: String(r.corps.dossier || ''), fichiers: Array.isArray(r.corps.fichiers) ? r.corps.fichiers : [] };
    if (this.r.source === 'dossier') this.musique.choisir('dossier', { fournisseur: () => this.#pistesDossier() });
    return { ok: true };
  }

  /** @param {string} id */
  #chargerAmbiance(id) {
    const p = Univers.get(id);
    if (!p || !p.drapeaux?.musique) return Promise.resolve(null);
    if (!this.ambiances.has(id)) {
      this.ambiances.set(id, import(`/univers/${encodeURIComponent(id)}/musique.js`)
        .then((m) => (typeof m.default === 'function' ? m.default() : m.default) || null)
        .catch((err) => { console.warn(`Ambiance de « ${id} » illisible :`, err); return null; }));
    }
    return /** @type {Promise<any>} */ (this.ambiances.get(id));
  }

  async #pistesRadio() {
    const c = await this.chargerCatalogue();
    return c.pistes.filter((p) => p.style === this.r.style)
      .map((p) => ({ id: p.id, titre: p.titre, artiste: p.artiste, url: `/musique/pistes/${p.fichier.split('/').map(encodeURIComponent).join('/')}` }));
  }

  async #pistesDossier() {
    const d = await this.chargerDossier();
    return d.fichiers.map((f) => ({
      id: f.id, titre: f.nom, artiste: f.dossier || 'Mon dossier',
      url: `/api/musique/fichier?id=${encodeURIComponent(f.id)}&jeton=${encodeURIComponent(this.o.jeton)}`,
    }));
  }

  // ───────── Réglages → moteur ─────────

  /** Appelé à chaque changement d'apparence : source, style, univers suivi, volume, atténuation. */
  synchroniser() {
    const m = this.r;
    const univers = ambianceVoulue(m, this.o.apparence.r.univers);
    this.musique.regler({ volume: m.volume, attenuer: m.attenuer });
    const cle = `${m.source}|${m.source === 'radio' ? m.style : m.source === 'ambiance' ? univers : ''}`;
    if (cle !== this.cleSource) {
      this.cleSource = cle;
      if (m.source === 'ambiance') this.musique.choisir('ambiance', { univers });
      else if (m.source === 'radio') this.musique.choisir('radio', { fournisseur: () => this.#pistesRadio() });
      else this.musique.choisir('dossier', { fournisseur: () => this.#pistesDossier() });
    }
    this.#placer();
    this.maj();
  }

  /** @param {string} chemin @param {any} v */
  regler(chemin, v) { this.o.apparence.regler(`musique.${chemin}`, v); }

  basculer() { if (!this.musique.lecture) this.chargerCatalogue(); return this.musique.basculer(); }
  suivante() { return this.musique.suivante(); }

  muet() {
    if (this.r.volume > 0) { this.volumeAvantMuet = this.r.volume; this.regler('volume', 0); } else this.regler('volume', this.volumeAvantMuet || 0.25);
  }

  /** « Lancer la musique au démarrage » : au premier geste dans FORGE (les navigateurs refusent avant). */
  #lancementAuDemarrage() {
    if (!this.r.auDemarrage) return;
    const lancer = (/** @type {Event} */ e) => {
      removeEventListener('pointerdown', lancer, true); removeEventListener('keydown', lancer, true);
      // Un premier geste sur le lecteur lui-même (Play) : c'est lui qui lance, sinon on lancerait puis couperait.
      const t = /** @type {Node|null} */ (e.target);
      if (t && (this.el.racine.contains(t) || this.panneau.contains(t))) return;
      if (this.r.auDemarrage && !this.musique.lecture) this.basculer();
    };
    addEventListener('pointerdown', lancer, true);
    addEventListener('keydown', lancer, true);
  }

  // ───────── Affichage ─────────

  /** Ce qu'affichent le lecteur, la palette et le mini-HUD. */
  etatAffiche() {
    const e = this.musique.etat();
    const source = libelleSource(this.r, {
      styles: { ...(this.catalogue?.styles ?? {}), ...Object.fromEntries(Object.entries(GENRES).map(([k, v]) => [k, v[0]])) }, univers: this.o.apparence.r.univers,
      nomUnivers: (id) => Univers.get(id)?.nom ?? id,
    });
    const titre = e.erreur ? e.erreur : e.titre ? (e.artiste ? `${e.titre} — ${e.artiste}` : e.titre) : source;
    return { lecture: e.lecture, titre, source, erreur: !!e.erreur };
  }

  #construire() {
    const el = (/** @type {string} */ tag, /** @type {string} */ cls = '', /** @type {string} */ texte = '') => {
      const e = document.createElement(tag); if (cls) e.className = cls; if (texte) e.textContent = texte; return e;
    };
    const racine = el('div', 'lecteur');
    racine.setAttribute('role', 'group');
    racine.setAttribute('aria-label', 'Musique');
    racine.dataset.lecture = 'non';
    const jouer = /** @type {HTMLButtonElement} */ (el('button', 'icone-btn lecteur-jouer'));
    jouer.type = 'button';
    jouer.addEventListener('click', () => this.basculer());
    const suivante = /** @type {HTMLButtonElement} */ (el('button', 'icone-btn lecteur-suivante'));
    suivante.type = 'button';
    suivante.setAttribute('aria-label', 'Morceau suivant');
    suivante.title = 'Morceau suivant';
    suivante.append(icone('skip-forward'));
    suivante.addEventListener('click', () => this.suivante());
    // Volume : le haut-parleur coupe ou remet le son, la glissière règle le volume.
    const volume = el('span', 'lecteur-volume-compact');
    const hautParleur = /** @type {HTMLButtonElement} */ (el('button', 'icone-btn lecteur-hp'));
    hautParleur.type = 'button';
    hautParleur.addEventListener('click', () => this.muet());
    const glissiere = /** @type {HTMLInputElement} */ (el('input', 'lecteur-glissiere'));
    glissiere.type = 'range'; glissiere.min = '0'; glissiere.max = '1'; glissiere.step = '0.05';
    glissiere.setAttribute('aria-label', 'Volume de la musique');
    glissiere.addEventListener('input', () => this.regler('volume', Number(glissiere.value)));
    volume.append(hautParleur, glissiere);
    const titre = /** @type {HTMLButtonElement} */ (el('button', 'lecteur-titre'));
    titre.type = 'button';
    titre.setAttribute('aria-haspopup', 'dialog');
    titre.setAttribute('aria-expanded', 'false');
    const note = el('span', 'lecteur-note');
    note.append(icone('music'));
    const fenetre = el('span', 'lecteur-fenetre');
    const texte = el('span', 'lecteur-texte', 'Aucune musique');
    fenetre.append(texte);
    titre.append(note, fenetre);
    titre.addEventListener('click', () => (this.panneau.hidden ? this.ouvrirPanneau() : this.fermerPanneau()));
    racine.append(jouer, suivante, volume, titre);
    this.el = { racine, jouer, suivante, titre, texte, fenetre, hautParleur, glissiere };
    // Le panneau vit dans <body> (position fixe) : l'en-tête et la barre d'état sont des contextes d'empilement
    // que les panneaux voisins recouvriraient.
    this.panneau = this.#construirePanneau();
    document.body.append(this.panneau);
    addEventListener('resize', () => { if (!this.panneau.hidden) this.#positionner(); });
    new ResizeObserver(() => this.#majDefilement()).observe(fenetre);
  }

  #construirePanneau() {
    const p = document.createElement('div');
    p.className = 'lecteur-panneau panneau';
    p.setAttribute('role', 'dialog');
    p.setAttribute('aria-label', 'Choisir la musique');
    p.hidden = true;
    const corps = document.createElement('div');
    p.append(corps);
    this.monterChoix(corps, { dansPanneau: true });
    p.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); this.fermerPanneau(); this.el.titre.focus(); } });
    document.addEventListener('pointerdown', (e) => {
      const cible = /** @type {Node} */ (e.target);
      if (!p.hidden && !this.el.racine.contains(cible) && !p.contains(cible) && !(/** @type {HTMLElement} */ (e.target)).closest?.('.barre-activite, #menu-plus, .tuiles-vide')) this.fermerPanneau();
    });
    return p;
  }

  /**
   * « Que voulez-vous écouter ? » : trois grandes cartes, puis ce qui va avec le choix (genre de la radio, univers,
   * dossier), ce qui joue, le volume et les options en mots simples. Monté dans le panneau du lecteur ET dans
   * Personnaliser > Sons et musique : les deux restent à jour (`maj`).
   * @param {HTMLElement} conteneur @param {{dansPanneau?: boolean}} [o]
   */
  monterChoix(conteneur, { dansPanneau = false } = {}) {
    const n = ++this.compteChoix;
    conteneur.classList.add('choix-musique');
    conteneur.innerHTML = /* gabarit constant */ `
      <p class="mu-question" id="mu-question-${n}">Que voulez-vous écouter ?</p>
      <div class="mu-cartes" role="radiogroup" aria-labelledby="mu-question-${n}">
        ${CHOIX_MUSIQUE.map((c) => `<button type="button" class="mu-carte" role="radio" data-source="${c.id}" aria-checked="false">
          ${iconeHtml(c.icone)}<span class="mu-carte-texte"><strong>${c.titre}</strong><span>${c.aide}</span></span></button>`).join('')}
      </div>
      <div class="mu-detail" data-pour="ambiance">
        <label class="mu-libelle" for="mu-univers-${n}">Musique de quel univers ?</label>
        <select class="select" id="mu-univers-${n}" data-r="ambiance"></select>
      </div>
      <div class="mu-detail" data-pour="radio">
        <span class="mu-libelle" id="mu-genre-${n}">Quel genre ?</span>
        <div class="mu-genres" role="radiogroup" aria-labelledby="mu-genre-${n}" data-r="genres"></div>
      </div>
      <div class="mu-detail" data-pour="dossier">
        <button type="button" class="btn btn-secondaire btn-petit" data-action="dossier">${iconeHtml('folder-open')}Choisir mon dossier…</button>
        <p class="mu-aide" data-r="dossier" aria-live="polite"></p>
      </div>
      <div class="mu-encours">
        <span class="mu-encours-icone">${iconeHtml('music')}</span>
        <span class="mu-encours-texte"><strong data-r="titre"></strong><span data-r="artiste"></span></span>
      </div>
      <div class="mu-commandes">
        <button type="button" class="btn btn-primaire mu-jouer" data-action="jouer"></button>
        <button type="button" class="btn btn-contour mu-suivant" data-action="suivant">${iconeHtml('skip-forward')}Suivant</button>
      </div>
      <div class="mu-volume">
        <button type="button" class="icone-btn" data-action="muet"></button>
        <input type="range" min="0" max="1" step="0.05" data-r="volume" aria-label="Volume de la musique">
        <span class="mu-volume-texte" data-r="volume-texte"></span>
      </div>
      <div class="mu-options">
        ${OPTIONS_MUSIQUE.map((o) => `<label class="fd-case"><input type="checkbox" data-option="${o.id}"><span><strong>${o.titre}</strong><span class="fd-aide"> — ${o.aide}</span></span></label>`).join('')}
      </div>
      <div class="mu-pied">
        <button type="button" class="btn btn-contour btn-petit" data-action="credits">${iconeHtml('file-text')}Qui a fait ces morceaux ?</button>
        ${dansPanneau ? `<button type="button" class="btn btn-contour btn-petit" data-action="reglages">${iconeHtml('settings')}Tous les réglages</button>` : ''}
      </div>`;
    const q = (/** @type {string} */ s) => /** @type {HTMLElement} */ (conteneur.querySelector(s));
    const cartes = q('.mu-cartes');
    cartes.addEventListener('click', (e) => {
      const b = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest('[data-source]'));
      if (b) this.choisirSource(/** @type {any} */ (b.dataset.source));
    });
    cartes.addEventListener('keydown', (e) => {
      const k = /** @type {KeyboardEvent} */ (e).key;
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(k)) return;
      e.preventDefault();
      const ordre = CHOIX_MUSIQUE.map((c) => c.id);
      const i = ordre.indexOf(this.r.source);
      this.regler('source', ordre[(i + (k === 'ArrowRight' || k === 'ArrowDown' ? 1 : -1) + ordre.length) % ordre.length]);
      /** @type {HTMLElement|null} */ (cartes.querySelector(`[data-source="${this.r.source}"]`))?.focus();
    });
    q('[data-r="genres"]').addEventListener('click', (e) => {
      const b = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest('[data-genre]'));
      if (b) { this.o.apparence.r.musique.style = b.dataset.genre; this.regler('source', 'radio'); }
    });
    const amb = /** @type {HTMLSelectElement} */ (q('[data-r="ambiance"]'));
    amb.addEventListener('change', () => {
      if (amb.value === '') this.regler('suivreUnivers', true);
      else { this.o.apparence.r.musique.ambiance = amb.value; this.regler('suivreUnivers', false); }
    });
    const vol = /** @type {HTMLInputElement} */ (q('[data-r="volume"]'));
    vol.addEventListener('input', () => this.regler('volume', Number(vol.value)));
    conteneur.querySelectorAll('[data-option]').forEach((c) => c.addEventListener('change', () => {
      const i = /** @type {HTMLInputElement} */ (c);
      this.regler(/** @type {string} */ (i.dataset.option), i.checked);
    }));
    conteneur.addEventListener('click', (e) => {
      const a = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest('[data-action]'))?.dataset.action;
      if (a === 'jouer') this.basculer();
      else if (a === 'suivant') this.suivante();
      else if (a === 'muet') this.muet();
      else if (a === 'dossier') { this.choisirDossierWindows(); }
      else if (a === 'credits') { this.fermerPanneau(); this.ouvrirCredits(); }
      else if (a === 'reglages') { this.fermerPanneau(); this.o.apparence.ouvrirTiroir(); this.o.apparence.allerA('musique'); }
    });
    this.vues.add(() => this.#majChoix(conteneur));
    this.#majChoix(conteneur);
  }

  /** Choisit ce qu'on écoute ; « Ma musique » sans dossier ouvre aussitôt le sélecteur de Windows. @param {'ambiance'|'radio'|'dossier'} source */
  choisirSource(source) {
    this.regler('source', source);
    if (source === 'radio') this.chargerCatalogue();
    if (source === 'dossier') this.chargerDossier().then((d) => { if (!d.dossier) this.choisirDossierWindows(); else this.maj(); });
  }

  /** « Choisir mon dossier… » : le sélecteur de dossier de Windows (ouvert par le serveur). */
  async choisirDossierWindows() {
    const r = await this.o.api('POST', '/api/dialogue/dossier', { but: 'musique' });
    if (!r.ok) { this.erreurDossier = r.corps?.erreur || 'Dossier refusé'; this.maj(); return; }
    if (!r.corps?.chemin) return; // annulé
    this.erreurDossier = '';
    this.dossier = { dossier: String(r.corps.dossier || ''), fichiers: Array.isArray(r.corps.fichiers) ? r.corps.fichiers : [] };
    this.regler('source', 'dossier');
    this.musique.choisir('dossier', { fournisseur: () => this.#pistesDossier() });
    this.maj();
  }

  ouvrirPanneau() {
    this.chargerCatalogue();
    if (this.r.source === 'dossier') this.chargerDossier().then(() => this.maj());
    this.panneau.hidden = false;
    this.el.titre.setAttribute('aria-expanded', 'true');
    this.maj();
    this.#positionner();
    /** @type {HTMLElement|null} */ (this.panneau.querySelector('.mu-carte[aria-checked="true"]'))?.focus();
  }

  fermerPanneau() {
    this.panneau.hidden = true;
    this.el.titre.setAttribute('aria-expanded', 'false');
  }

  /** Sous le lecteur (au-dessus dans la barre d'état), aligné à droite, toujours dans la fenêtre. */
  #positionner() {
    const p = this.panneau;
    const ancre = this.el.titre.getBoundingClientRect();
    const visible = ancre.width > 0 && !this.el.racine.classList.contains('deborde');
    if (!visible) { // lecteur rangé dans « Plus » : panneau au milieu, sous l'en-tête
      p.dataset.place = 'entete';
      p.style.bottom = ''; p.style.top = '64px'; p.style.right = `${Math.max(8, (innerWidth - p.offsetWidth) / 2)}px`;
      return;
    }
    const r = this.el.racine.getBoundingClientRect();
    const b = r.width > 0 ? r : ancre;
    const bas = this.el.racine.dataset.place === 'barre-etat';
    p.dataset.place = bas ? 'barre-etat' : 'entete';
    p.style.right = `${Math.max(8, innerWidth - b.right)}px`;
    if (bas) { p.style.top = ''; p.style.bottom = `${innerHeight - b.top + 6}px`; } else { p.style.bottom = ''; p.style.top = `${b.bottom + 8}px`; }
  }

  /** Dans « Sobre », le lecteur vit dans la barre d'état ; ailleurs, dans l'en-tête. */
  #placer() {
    const sobre = this.o.apparence.r.univers === 'sobre';
    const cible = sobre ? document.getElementById('barre-etat') : document.querySelector('.entete-actions');
    if (!cible) return;
    if (this.el.racine.parentElement === cible) return;
    if (sobre) cible.insertBefore(this.el.racine, document.getElementById('be-heure'));
    else cible.insertBefore(this.el.racine, document.getElementById('xp-entete') ?? document.getElementById('ouvrir-minihud')); // place prévue dans la barre d'outils
    this.el.racine.dataset.place = sobre ? 'barre-etat' : 'entete';
  }

  maj() {
    const a = this.etatAffiche();
    const { racine, jouer, texte, titre, hautParleur, glissiere } = this.el;
    racine.dataset.lecture = a.lecture ? 'oui' : 'non';
    racine.dataset.erreur = a.erreur ? 'oui' : 'non';
    jouer.replaceChildren(icone(a.lecture ? 'pause' : 'play'));
    jouer.setAttribute('aria-label', a.lecture ? 'Mettre la musique en pause' : `Écouter : ${a.source}`);
    jouer.title = jouer.getAttribute('aria-label') ?? '';
    jouer.setAttribute('aria-pressed', String(a.lecture));
    const court = a.lecture || a.erreur ? a.titre : 'Aucune musique';
    if (texte.textContent !== court) { texte.textContent = court; this.#majDefilement(); }
    titre.title = a.lecture ? `${a.titre} (${a.source}) — choisir la musique` : 'Aucune musique — cliquez pour choisir quoi écouter';
    titre.setAttribute('aria-label', a.lecture ? `Musique : ${a.titre}. Choisir la musique` : 'Aucune musique. Choisir quoi écouter');
    const v = this.r.volume;
    hautParleur.replaceChildren(icone(v ? 'volume' : 'volume-x'));
    hautParleur.setAttribute('aria-label', v ? 'Couper le son de la musique' : 'Remettre le son de la musique');
    hautParleur.title = `${hautParleur.getAttribute('aria-label')} (volume ${Math.round(v * 100)} %)`;
    if (document.activeElement !== glissiere) glissiere.value = String(v);
    glissiere.style.setProperty('--pct', `${v * 100}%`);
    for (const f of this.vues) f();
  }

  /** Titre trop long : il défile lentement (rien si moins d'animations : il est coupé avec « … »). */
  #majDefilement() {
    const { fenetre, texte } = this.el;
    const trop = texte.scrollWidth - fenetre.clientWidth;
    fenetre.dataset.defile = trop > 4 ? 'oui' : 'non';
    fenetre.style.setProperty('--decal', `${-Math.max(0, trop + 16)}px`);
    fenetre.style.setProperty('--duree-defile', `${Math.max(8, (trop + 16) / 18)}s`);
  }

  /** @param {HTMLElement} c */
  #majChoix(c) {
    if (!c.isConnected && c !== this.panneau?.firstElementChild) return;
    const m = this.r;
    c.querySelectorAll('[data-source]').forEach((b) => {
      const on = /** @type {HTMLElement} */ (b).dataset.source === m.source;
      b.setAttribute('aria-checked', String(on)); /** @type {HTMLElement} */ (b).tabIndex = on ? 0 : -1;
    });
    c.querySelectorAll('[data-pour]').forEach((d) => { /** @type {HTMLElement} */ (d).hidden = /** @type {HTMLElement} */ (d).dataset.pour !== m.source; });
    // Genres de la radio : puces avec des noms simples.
    const genres = /** @type {HTMLElement} */ (c.querySelector('[data-r="genres"]'));
    const ids = this.stylesRadio().map(([id]) => id);
    if (genres.dataset.cle !== ids.join(',')) {
      genres.dataset.cle = ids.join(',');
      genres.replaceChildren(...ids.map((id) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'mu-genre';
        b.setAttribute('role', 'radio');
        b.dataset.genre = id;
        const [nom, ic] = GENRES[id] ?? [this.catalogue?.styles[id] ?? id, 'music'];
        const t = document.createElement('span');
        t.textContent = nom;
        b.append(icone(ic), t);
        return b;
      }));
      if (!ids.length) genres.textContent = 'Chargement des genres…';
    }
    genres.querySelectorAll('[data-genre]').forEach((b) => b.setAttribute('aria-checked', String(/** @type {HTMLElement} */ (b).dataset.genre === m.style)));
    const amb = /** @type {HTMLSelectElement} */ (c.querySelector('[data-r="ambiance"]'));
    const avecMusique = Univers.liste().filter((/** @type {any} */ u) => u.drapeaux?.musique).map((/** @type {any} */ u) => [u.id, u.nom]);
    remplirSelect(amb, [['', `Celui affiché en ce moment (${Univers.get(this.o.apparence.r.univers)?.nom ?? ''})`], ...avecMusique], m.suivreUnivers ? '' : (m.ambiance || ''));
    const dossier = /** @type {HTMLElement} */ (c.querySelector('[data-r="dossier"]'));
    const nb = this.dossier.fichiers.length;
    dossier.textContent = this.erreurDossier ? `${this.erreurDossier}. Choisissez un autre dossier.`
      : this.dossier.dossier ? `${nb} morceau${nb > 1 ? 'x' : ''} dans ${this.dossier.dossier}. Vos fichiers restent où ils sont.`
        : 'Aucun dossier choisi pour l’instant.';
    const a = this.etatAffiche();
    const e = this.musique.etat();
    /** @type {HTMLElement} */ (c.querySelector('[data-r="titre"]')).textContent = a.erreur ? a.titre : a.lecture ? (e.titre || a.source) : 'Aucune musique pour l’instant';
    /** @type {HTMLElement} */ (c.querySelector('[data-r="artiste"]')).textContent = a.erreur ? '' : a.lecture ? (e.artiste || a.source) : `Prêt : ${a.source}`;
    const jouer = /** @type {HTMLElement} */ (c.querySelector('[data-action="jouer"]'));
    jouer.replaceChildren(icone(a.lecture ? 'pause' : 'play'), document.createTextNode(a.lecture ? 'Pause' : 'Écouter'));
    const vol = /** @type {HTMLInputElement} */ (c.querySelector('[data-r="volume"]'));
    if (document.activeElement !== vol) vol.value = String(m.volume);
    vol.style.setProperty('--pct', `${m.volume * 100}%`);
    /** @type {HTMLElement} */ (c.querySelector('[data-r="volume-texte"]')).textContent = m.volume ? `${Math.round(m.volume * 100)} %` : 'son coupé';
    const muet = /** @type {HTMLElement} */ (c.querySelector('[data-action="muet"]'));
    muet.replaceChildren(icone(m.volume ? 'volume' : 'volume-x'));
    muet.setAttribute('aria-label', m.volume ? 'Couper le son de la musique' : 'Remettre le son de la musique');
    muet.title = muet.getAttribute('aria-label') ?? '';
    c.querySelectorAll('[data-option]').forEach((i) => { /** @type {HTMLInputElement} */ (i).checked = !!/** @type {any} */ (m)[/** @type {string} */ (/** @type {HTMLElement} */ (i).dataset.option)]; });
  }

  // ───────── Crédits ─────────

  async ouvrirCredits() {
    let d = /** @type {HTMLDialogElement|null} */ (document.getElementById('credits-musique'));
    if (!d) {
      d = document.createElement('dialog');
      d.id = 'credits-musique';
      d.className = 'credits-musique panneau';
      d.setAttribute('aria-labelledby', 'credits-titre');
      d.addEventListener('click', (e) => { if (e.target === d) d?.close(); });
      document.body.append(d);
    }
    const c = await this.chargerCatalogue();
    const el = (/** @type {string} */ tag, /** @type {string} */ cls = '', /** @type {string} */ texte = '') => {
      const e = document.createElement(tag); if (cls) e.className = cls; if (texte) e.textContent = texte; return e;
    };
    const lien = (/** @type {string} */ url, /** @type {string} */ texte) => {
      const a = /** @type {HTMLAnchorElement} */ (el('a', '', texte));
      if (/^https:\/\//.test(url)) { a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      return a;
    };
    const tete = el('div', 'credits-tete');
    const h = el('h2', '', 'Qui a fait ces morceaux ?');
    h.id = 'credits-titre';
    const fermer = /** @type {HTMLButtonElement} */ (el('button', 'icone-btn'));
    fermer.type = 'button'; fermer.setAttribute('aria-label', 'Fermer (Échap)'); fermer.title = 'Fermer (Échap)';
    fermer.append(icone('x'));
    fermer.addEventListener('click', () => d?.close());
    tete.append(h, fermer);
    const intro = el('p', 'champ-aide', 'La musique des univers est inventée et jouée en direct par FORGE. '
      + 'Les morceaux de la radio sont libres d’utilisation (domaine public ou licence libre, vérifiée sur leur page d’origine) ; voici leurs auteurs.');
    const corps = el('div', 'credits-corps');
    for (const [style, nom] of Object.entries(c.styles)) {
      const pistes = c.pistes.filter((p) => p.style === style);
      if (!pistes.length) continue;
      const bloc = el('section', 'credits-style');
      bloc.append(el('h3', '', GENRES[style]?.[0] ?? String(nom)));
      const ul = el('ul');
      for (const p of pistes) {
        const li = el('li');
        const ligne = el('p', 'credits-piste');
        ligne.append(el('strong', '', p.titre), document.createTextNode(` — ${p.artiste}${p.album ? ` (${p.album})` : ''}`));
        const infos = el('p', 'credits-infos');
        infos.append(lien(p.licenceUrl, p.licence), document.createTextNode(' · '), lien(p.source, 'Source'));
        const credit = el('p', 'credits-texte', p.credit);
        li.append(ligne, infos, credit);
        ul.append(li);
      }
      bloc.append(ul);
      corps.append(bloc);
    }
    if (!corps.childElementCount) corps.append(el('p', 'champ-aide', 'Aucune piste livrée.'));
    d.replaceChildren(tete, intro, corps);
    if (!d.open) d.showModal();
    fermer.focus();
  }

  // ───────── Palette ─────────

  /** Sous-liste « Que voulez-vous écouter ? » de la palette. */
  listeSources() {
    this.chargerCatalogue();
    return {
      indication: 'Que voulez-vous écouter ?',
      entrees: () => {
        const m = this.r, ici = this.o.apparence.r.univers;
        /** @type {any[]} */
        const l = [{ categorie: 'La musique de mon univers', libelle: `Celle de l’univers affiché (${Univers.get(ici)?.nom ?? ''})`, detail: 'créée en direct par FORGE', icone: 'sparkles',
          actif: m.source === 'ambiance' && m.suivreUnivers, action: () => { this.regler('suivreUnivers', true); this.regler('source', 'ambiance'); } }];
        for (const u of Univers.liste().filter((/** @type {any} */ x) => x.drapeaux?.musique)) {
          l.push({ categorie: 'La musique de mon univers', libelle: `Musique de l’univers ${u.nom}`, icone: 'sparkles', actif: m.source === 'ambiance' && !m.suivreUnivers && m.ambiance === u.id,
            action: () => { this.o.apparence.r.musique.ambiance = u.id; this.o.apparence.r.musique.suivreUnivers = false; this.regler('source', 'ambiance'); } });
        }
        for (const [id] of this.stylesRadio()) {
          const [nom, ic] = GENRES[id] ?? [id, 'music'];
          l.push({ categorie: 'La radio FORGE', libelle: `Radio : ${nom}`, icone: ic, actif: m.source === 'radio' && m.style === id,
            action: () => { this.o.apparence.r.musique.style = id; this.regler('source', 'radio'); } });
        }
        l.push({ categorie: 'Ma musique', libelle: 'Ma musique (un dossier de mon ordinateur)', detail: this.dossier.dossier || 'à choisir', icone: 'folder',
          actif: m.source === 'dossier', action: () => this.choisirSource('dossier') });
        l.push({ categorie: 'Ma musique', libelle: 'Choisir mon dossier de musique…', icone: 'folder-open', action: () => { this.choisirDossierWindows(); } });
        return l;
      },
    };
  }

  /** Entrées de la palette de commandes. */
  entreesPalette() {
    const a = this.etatAffiche();
    return [
      { categorie: 'Musique', libelle: a.lecture ? 'Mettre la musique en pause' : 'Écouter de la musique', detail: a.lecture ? a.titre : a.source, icone: a.lecture ? 'pause' : 'play', action: () => { this.basculer(); } },
      { categorie: 'Musique', libelle: 'Morceau suivant', icone: 'skip-forward', action: () => { this.suivante(); } },
      { categorie: 'Musique', libelle: 'Que voulez-vous écouter ?…', detail: a.source, icone: 'music', action: () => this.listeSources() },
      { categorie: 'Musique', libelle: this.r.volume ? 'Couper le son de la musique' : 'Remettre le son de la musique', icone: this.r.volume ? 'volume-x' : 'volume', action: () => { this.muet(); } },
      { categorie: 'Musique', libelle: 'Qui a fait ces morceaux ?', icone: 'file-text', action: () => { this.ouvrirCredits(); } },
    ];
  }
}

/** @param {HTMLSelectElement} s @param {string[][]} options [valeur, libellé] @param {string} valeur */
function remplirSelect(s, options, valeur) {
  const cle = JSON.stringify(options);
  if (s.dataset.cle !== cle) {
    s.dataset.cle = cle;
    s.replaceChildren(...options.map(([v, l]) => { const o = document.createElement('option'); o.value = v; o.textContent = l; return o; }));
  }
  s.value = valeur;
}
