// @ts-check
// Habillage « éditeur de code » de FORGE (univers « Sobre », façon VS Code / Cursor) :
//   barre d'activité (vues de la barre latérale, panneau, palette, Personnaliser), vues Conversations / Recherche /
//   Projets, onglet de la conversation, onglets du panneau (Activité, Sortie, Hologramme), séparateur redimensionnable,
//   barre d'état, raccourcis clavier.
// Les univers de science-fiction gardent leur propre présentation : barre d'activité, onglets et barre d'état y sont
// masqués (editeur.css), mais la palette de commandes, le séparateur et les raccourcis Ctrl+B / Ctrl+J y marchent.
// Tout texte venu des données (titres, sorties de commandes) est posé en textContent.

import { icone } from './icones.js';
import { filtrerFlou, morceauxSurlignes, bornerTaille, pasClavier, heureCourte } from './editeur-logique.js';
import { dateRelative, nomProjet } from './barre-laterale.js';

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const CLE_VUE = 'mon-editeur.vue';
const VUES = { conversations: 'Conversations', recherche: 'Recherche', projets: 'Projets' };
const LIBELLES_DETAIL = { resume: 'Résumé', normal: 'Normal', detaille: 'Détaillé' };

/**
 * @typedef {Object} Dependances
 * @property {any} apparence instance d'Apparence (personnaliser.js)
 * @property {import('./barre-laterale.js').BarreLaterale} barre
 * @property {{ouvrir: (liste: any, texte?: string) => void, ouverte: boolean, fermer: () => void}} palette
 * @property {() => any} listeCommandes liste racine de la palette
 * @property {() => void} nouvelle ferme la conversation affichée (demande d'abord si Claude travaille)
 * @property {(s: import('./barre-laterale.js').Session) => void} ouvrirSession
 * @property {() => any} listeThemes sous-liste « thème » de la palette
 * @property {() => any} listeProjets sous-liste « projet » de la palette
 * @property {() => any} listeDetails sous-liste « niveau de détail » de la palette
 * @property {{holo: () => void, musique: () => void, missions: () => void, raccourcis: () => void}} [actions] boutons de la barre d'activité
 */

export class ChromeEditeur {
  /** @param {Dependances} d */
  constructor(d) {
    this.d = d;
    /** @type {((nom: string) => void)|null} appelé à chaque changement d'onglet du panneau (hologramme) */
    this.surOnglet = null;
    this.app = $('app');
    this.laterale = $('laterale');
    this.barreActivite = $('barre-activite');
    /** @type {keyof VUES} */
    this.vue = 'conversations';
    try { const v = localStorage.getItem(CLE_VUE); if (v && v in VUES) this.vue = /** @type {keyof VUES} */ (v); } catch { /* rien */ }
    this.#brancherBarreActivite();
    this.#brancherOnglets();
    this.#brancherPanneau();
    this.#brancherSeparateur();
    this.#brancherRecherche();
    this.#brancherBarreEtat();
    this.#brancherClavier();
    this.poserVue(this.vue, { focus: false });
    this.horloge();
  }

  get sobre() { return document.documentElement.dataset.univers === 'sobre'; }

  // ───────── Barre d'activité et vues ─────────

  #brancherBarreActivite() {
    const barre = this.barreActivite;
    barre.addEventListener('click', (e) => {
      const b = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest('.ba-btn'));
      if (!b) return;
      this.#focusRoulant(b);
      if (b.dataset.vue) this.activerVue(/** @type {keyof VUES} */ (b.dataset.vue), { basculer: true });
      else this.commande(b.dataset.commande ?? '');
    });
    // Flèches haut/bas, Début/Fin : une seule tabulation pour entrer dans la barre (tabindex roulant).
    barre.addEventListener('keydown', (e) => {
      const btns = /** @type {HTMLElement[]} */ ([...barre.querySelectorAll('.ba-btn')]);
      const i = btns.indexOf(/** @type {HTMLElement} */ (document.activeElement));
      if (i < 0) return;
      let n = -1;
      if (e.key === 'ArrowDown') n = (i + 1) % btns.length;
      else if (e.key === 'ArrowUp') n = (i - 1 + btns.length) % btns.length;
      else if (e.key === 'Home') n = 0;
      else if (e.key === 'End') n = btns.length - 1;
      if (n < 0) return;
      e.preventDefault();
      this.#focusRoulant(btns[n]);
      btns[n].focus();
    });
    // « + » du titre : nouvelle conversation, ou (vue Projets) ouvrir un dossier.
    $('titre-nouvelle').addEventListener('click', () => {
      if (this.vue !== 'projets') { this.d.nouvelle(); return; }
      this.d.barre.ouvrirDossier();
    });
    $('titre-rafraichir').addEventListener('click', () => this.d.barre.rafraichir());
    const racine = $('racine-historique');
    racine.addEventListener('click', () => {
      const ouvrir = racine.getAttribute('aria-expanded') !== 'true';
      racine.setAttribute('aria-expanded', String(ouvrir));
      $('historique').hidden = !ouvrir;
    });
  }

  /** @param {HTMLElement} b */
  #focusRoulant(b) {
    for (const x of this.barreActivite.querySelectorAll('.ba-btn')) /** @type {HTMLElement} */ (x).tabIndex = x === b ? 0 : -1;
  }

  /**
   * Montre une vue de la barre latérale. `basculer` : cliquer la vue déjà affichée masque la barre (comme VS Code).
   * @param {keyof VUES} vue @param {{basculer?: boolean, focus?: boolean}} [o]
   */
  activerVue(vue, { basculer = false, focus = true } = {}) {
    const visible = this.#lateraleVisible();
    if (basculer && visible && this.vue === vue) { this.d.apparence.basculerLaterale(false); return; }
    if (!visible) this.d.apparence.basculerLaterale(true);
    this.poserVue(vue, { focus });
  }

  /** @param {keyof VUES} vue @param {{focus?: boolean}} [o] */
  poserVue(vue, { focus = true } = {}) {
    this.vue = vue;
    try { localStorage.setItem(CLE_VUE, vue); } catch { /* rien */ }
    this.laterale.dataset.vue = vue;
    $('laterale-titre-texte').textContent = VUES[vue];
    $('titre-rafraichir').hidden = vue === 'projets';
    const plus = vue === 'projets' ? 'Ouvrir un dossier…' : 'Nouvelle conversation';
    $('titre-nouvelle').setAttribute('aria-label', plus);
    $('titre-nouvelle').title = plus;
    this.majBarreActivite();
    if (vue === 'recherche') this.#rendreRecherche();
    if (!focus || !this.sobre) return;
    if (vue === 'recherche') /** @type {HTMLInputElement} */ ($('recherche-historique')).focus();
    else if (vue === 'projets') /** @type {HTMLElement|null} */ (this.laterale.querySelector('.projet-item[aria-current="true"], .projet-item'))?.focus();
    else /** @type {HTMLElement|null} */ (this.laterale.querySelector('.histo-item[aria-current="true"], .histo-item'))?.focus();
  }

  #lateraleVisible() {
    const lat = this.app.dataset.lat;
    return lat === 'on' || (lat === 'overlay' && this.app.classList.contains('lat-ouverte'));
  }

  /** Met à jour l'état des boutons de la barre d'activité (appelé aussi quand la disposition change). */
  majBarreActivite() {
    const visible = this.#lateraleVisible();
    for (const b of this.barreActivite.querySelectorAll('.ba-btn')) {
      const el = /** @type {HTMLElement} */ (b);
      if (el.dataset.vue) {
        const on = visible && el.dataset.vue === this.vue;
        el.classList.toggle('actif', on);
        el.setAttribute('aria-pressed', String(on));
      } else if (el.dataset.commande === 'panneau') {
        const on = this.app.dataset.act !== 'off';
        el.classList.toggle('actif', on);
        el.setAttribute('aria-pressed', String(on));
      }
    }
  }

  /** @param {string} nom */
  commande(nom) {
    if (nom === 'panneau') this.d.apparence.basculerActivite();
    else if (nom === 'palette') this.d.palette.ouvrir(this.d.listeCommandes());
    else if (nom === 'perso') this.d.apparence.ouvrirTiroir();
    else if (nom === 'holo' || nom === 'musique' || nom === 'missions' || nom === 'raccourcis') this.d.actions?.[nom]();
  }

  // ───────── Onglet de la conversation ─────────

  #brancherOnglets() {
    $('onglet-fermer').addEventListener('click', () => this.d.nouvelle());
    $('onglet-nouveau').addEventListener('click', () => this.d.nouvelle());
    // Clic milieu sur l'onglet = fermer (comme dans un éditeur).
    $('onglet').addEventListener('auxclick', (e) => { if (e.button === 1) this.d.nouvelle(); });
  }

  /** @param {string} titre */
  poserTitreOnglet(titre) {
    $('onglet-titre').textContent = titre;
    $('onglet').title = titre;
  }

  // ───────── Panneau : onglets Activité / Sortie, fermeture ─────────

  #brancherPanneau() {
    const liste = /** @type {HTMLElement} */ (document.querySelector('.panneau-onglets'));
    const onglets = /** @type {HTMLElement[]} */ ([...liste.querySelectorAll('[role="tab"]')]);
    liste.addEventListener('click', (e) => {
      const b = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest('[role="tab"]'));
      if (b) this.ongletPanneau(b.dataset.onglet ?? 'activite');
    });
    liste.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      const i = onglets.indexOf(/** @type {HTMLElement} */ (document.activeElement));
      const n = e.key === 'Home' ? 0 : e.key === 'End' ? onglets.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + onglets.length) % onglets.length;
      e.preventDefault();
      this.ongletPanneau(onglets[n].dataset.onglet ?? 'activite');
      onglets[n].focus();
    });
    $('panneau-fermer').addEventListener('click', () => this.d.apparence.basculerActivite(false));
  }

  /** @param {string} nom 'activite' | 'sortie' | 'hologramme' */
  ongletPanneau(nom) {
    const section = $('activite');
    section.dataset.onglet = nom;
    for (const t of section.querySelectorAll('.panneau-onglets [role="tab"]')) {
      const on = /** @type {HTMLElement} */ (t).dataset.onglet === nom;
      t.setAttribute('aria-selected', String(on));
      /** @type {HTMLElement} */ (t).tabIndex = on ? 0 : -1;
    }
    $('sortie').hidden = nom !== 'sortie';
    $('holo').hidden = nom !== 'hologramme';
    $('bascule-holo').setAttribute('aria-pressed', String(nom === 'hologramme'));
    this.surOnglet?.(nom);
  }

  /** Onglet affiché dans le panneau. */
  get onglet() { return $('activite').dataset.onglet ?? 'activite'; }

  /** Sortie brute de la dernière commande. @param {{commande: string, sortie: string, statut: string}|null} c */
  poserSortie(c) {
    const pre = $('sortie-texte');
    $('sortie-vide').hidden = Boolean(c);
    pre.hidden = !c;
    if (!c) { pre.replaceChildren(); return; }
    const invite = document.createElement('span');
    invite.className = 'sortie-invite';
    invite.textContent = '> ';
    const commande = document.createElement('span');
    commande.className = 'sortie-commande';
    commande.textContent = c.commande;
    const etat = document.createElement('span');
    etat.className = `sortie-etat sortie-${c.statut}`;
    etat.textContent = c.statut === 'cours' ? '\n(en cours…)\n' : c.statut === 'ko' ? '\n(échec)\n' : c.statut === 'arret' ? '\n(interrompue)\n' : '\n';
    const enBas = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 40;
    pre.replaceChildren(invite, commande, etat, document.createTextNode(c.sortie || (c.statut === 'cours' ? '' : '(aucune sortie)')));
    if (enBas) pre.scrollTop = pre.scrollHeight;
  }

  // ───────── Séparateur du panneau (souris et clavier) ─────────

  #brancherSeparateur() {
    const sep = $('separateur');
    const bas = () => this.app.dataset.act === 'bas';
    sep.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      sep.setPointerCapture(e.pointerId);
      this.app.classList.add('redimension');
      const bouger = (/** @type {PointerEvent} */ ev) => {
        const r = this.app.getBoundingClientRect();
        const taille = bas() ? r.bottom - ev.clientY - this.#hauteurBarreEtat() : r.right - ev.clientX;
        this.poserTaille(taille, { sauver: false });
      };
      const finir = () => {
        sep.removeEventListener('pointermove', bouger);
        this.app.classList.remove('redimension');
        this.poserTaille(this.#tailleActuelle(), { sauver: true });
      };
      sep.addEventListener('pointermove', bouger);
      sep.addEventListener('lostpointercapture', finir, { once: true });
    });
    sep.addEventListener('dblclick', () => {
      const cle = bas() ? 'hauteurPanneau' : 'largeurPanneau';
      this.d.apparence.r.disposition[cle] = null;
      this.d.apparence.appliquer();
    });
    sep.addEventListener('keydown', (e) => {
      const pas = pasClavier(e.key, e.shiftKey);
      if (!pas) return;
      // Panneau à droite : seules ← → comptent ; en bas : ↑ ↓.
      if (bas() !== (e.key === 'ArrowUp' || e.key === 'ArrowDown')) return;
      e.preventDefault();
      this.poserTaille(this.#tailleActuelle() + pas, { sauver: true });
    });
  }

  #hauteurBarreEtat() {
    const b = $('barre-etat');
    return b.offsetParent ? b.getBoundingClientRect().height : 0;
  }

  #tailleActuelle() {
    const r = $('activite').getBoundingClientRect();
    return this.app.dataset.act === 'bas' ? r.height : r.width;
  }

  /** Bornes de la taille du panneau selon la fenêtre. */
  bornes() {
    const bas = this.app.dataset.act === 'bas';
    const { largeur, hauteur } = /** @type {any} */ (globalThis).Theme.PANNEAU;
    const [min, max] = bas ? hauteur : largeur;
    const disponible = bas ? innerHeight : innerWidth - (this.#lateraleVisible() ? this.laterale.getBoundingClientRect().width : 0);
    return { min, max, disponible, resteMin: bas ? 220 : 360 };
  }

  /** @param {number} taille @param {{sauver: boolean}} o */
  poserTaille(taille, { sauver }) {
    const b = this.bornes();
    const v = bornerTaille(taille, { ...b, defaut: b.min });
    const cle = this.app.dataset.act === 'bas' ? 'hauteurPanneau' : 'largeurPanneau';
    this.d.apparence.r.disposition[cle] = v;
    if (sauver) this.d.apparence.appliquer();
    else this.d.apparence.majDisposition();
  }

  /** Valeurs ARIA du séparateur (appelé après chaque mise en page). */
  majSeparateur() {
    const sep = $('separateur');
    const bas = this.app.dataset.act === 'bas';
    const b = this.bornes();
    sep.setAttribute('aria-orientation', bas ? 'horizontal' : 'vertical');
    sep.setAttribute('aria-valuemin', String(b.min));
    sep.setAttribute('aria-valuemax', String(Math.max(b.min, Math.min(b.max, b.disponible - b.resteMin))));
    sep.setAttribute('aria-valuenow', String(Math.round(this.#tailleActuelle())));
    sep.setAttribute('aria-label', bas ? 'Redimensionner le panneau (flèches haut et bas)' : 'Redimensionner le panneau (flèches gauche et droite)');
  }

  // ───────── Vue « Recherche dans l'historique » ─────────

  #brancherRecherche() {
    $('recherche-historique').addEventListener('input', () => this.#rendreRecherche());
    $('recherche-historique').addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); /** @type {HTMLElement|null} */ ($('resultats-recherche').querySelector('button'))?.focus(); }
    });
    $('resultats-recherche').addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const btns = /** @type {HTMLElement[]} */ ([...$('resultats-recherche').querySelectorAll('button')]);
      const i = btns.indexOf(/** @type {HTMLElement} */ (document.activeElement));
      e.preventDefault();
      if (e.key === 'ArrowUp' && i <= 0) { $('recherche-historique').focus(); return; }
      btns[Math.min(btns.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))]?.focus();
    });
  }

  /** Relit la recherche (après un changement de projet ou d'historique). */
  rafraichirRecherche() { if (this.vue === 'recherche') this.#rendreRecherche(); }

  #rendreRecherche() {
    const q = /** @type {HTMLInputElement} */ ($('recherche-historique')).value;
    const zone = $('resultats-recherche');
    const sessions = this.d.barre.sessions;
    const trouves = q.trim() ? filtrerFlou(q, sessions, (s) => s.titre) : [];
    $('recherche-compte').textContent = !q.trim() ? `${sessions.length} conversation${sessions.length > 1 ? 's' : ''} dans ${this.d.barre.projet ? nomProjet(this.d.barre.projet) : 'ce projet'}`
      : trouves.length ? `${trouves.length} résultat${trouves.length > 1 ? 's' : ''}` : 'Aucun résultat';
    zone.replaceChildren(...trouves.slice(0, 200).map(({ item: s, positions }) => {
      const ligne = document.createElement('div');
      ligne.setAttribute('role', 'listitem');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'histo-item resultat-item';
      if (s.id === this.d.barre.courante) b.setAttribute('aria-current', 'true');
      const ic = document.createElement('span');
      ic.className = 'histo-icone';
      ic.append(icone('message'));
      const titre = document.createElement('span');
      titre.className = 'histo-titre';
      titre.title = s.titre;
      for (const m of morceauxSurlignes(s.titre, positions)) {
        const x = document.createElement(m.trouve ? 'mark' : 'span');
        x.textContent = m.texte;
        titre.append(x);
      }
      const meta = document.createElement('span');
      meta.className = 'histo-meta';
      meta.textContent = dateRelative(s.date);
      b.append(ic, titre, meta);
      b.addEventListener('click', () => this.d.ouvrirSession(s));
      ligne.append(b);
      return ligne;
    }));
  }

  // ───────── Barre d'état ─────────

  #brancherBarreEtat() {
    $('be-claude').addEventListener('click', () => this.d.apparence.basculerActivite(true));
    $('be-projet').addEventListener('click', () => this.d.palette.ouvrir(this.d.listeProjets()));
    $('be-detail').addEventListener('click', () => this.d.palette.ouvrir(this.d.listeDetails()));
    $('be-theme').addEventListener('click', () => this.d.palette.ouvrir(this.d.listeThemes()));
    $('be-palette').addEventListener('click', () => this.d.palette.ouvrir(this.d.listeCommandes()));
  }

  /**
   * @param {{etat: 'pret'|'travail'|'attente'|'erreur', occupe: boolean, connecte: boolean, coupe: boolean, projet: string|null,
   *   actions: number|null, detail: string, theme: string}} e
   */
  majBarreEtat(e) {
    const barre = $('barre-etat');
    if (barre.dataset.etat !== e.etat) barre.dataset.etat = e.etat;
    const texte = !e.connecte ? (e.coupe ? 'Claude Code : connexion perdue' : 'Claude Code : connexion…')
      : e.etat === 'travail' ? 'Claude travaille…' : e.etat === 'attente' ? 'Autorisation demandée'
        : e.etat === 'erreur' ? 'Claude Code : erreur' : 'Claude Code';
    $('be-claude-texte').textContent = texte;
    const ic = $('be-claude-icone');
    const nomIcone = !e.connecte ? 'ban' : e.etat === 'travail' ? 'loader' : e.etat === 'attente' ? 'alert' : e.etat === 'erreur' ? 'circle-alert' : 'reacteur';
    if (ic.dataset.nom !== nomIcone) { ic.dataset.nom = nomIcone; ic.replaceChildren(icone(nomIcone)); }
    $('be-projet-texte').textContent = e.projet ? nomProjet(e.projet) : '—';
    $('be-projet').title = e.projet ? `${e.projet} : changer de projet` : 'Changer de projet';
    const actions = $('be-actions');
    actions.hidden = e.actions === null;
    if (e.actions !== null) actions.textContent = `${e.actions} action${e.actions > 1 ? 's' : ''}`;
    $('be-detail-texte').textContent = LIBELLES_DETAIL[/** @type {keyof LIBELLES_DETAIL} */ (e.detail)] ?? e.detail;
    $('be-theme-texte').textContent = e.theme;
    const onglet = $('onglet');
    const travail = e.occupe && e.connecte ? 'oui' : 'non'; // en attente d'une autorisation aussi
    if (onglet.dataset.travail !== travail) onglet.dataset.travail = travail;
    const pastille = $('ba-pastille');
    pastille.hidden = e.etat !== 'travail' && e.etat !== 'attente';
    pastille.dataset.etat = e.etat;
  }

  horloge() {
    const maj = () => { $('be-heure').textContent = heureCourte(new Date()); };
    maj();
    setInterval(maj, 15000);
  }

  // ───────── Raccourcis clavier ─────────

  #brancherClavier() {
    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const touche = e.key.toLowerCase();
      if (e.key === 'F1' || (ctrl && e.shiftKey && touche === 'p') || (ctrl && !e.shiftKey && !e.altKey && touche === 'k')) {
        e.preventDefault();
        if (this.d.palette.ouverte) this.d.palette.fermer();
        else this.d.palette.ouvrir(this.d.listeCommandes());
        return;
      }
      if (this.d.palette.ouverte || !ctrl || e.altKey) return;
      if (!e.shiftKey && touche === 'b') { e.preventDefault(); this.d.apparence.basculerLaterale(); }
      else if (!e.shiftKey && touche === 'j') { e.preventDefault(); this.d.apparence.basculerActivite(); }
      else if (e.shiftKey && touche === 'e' && this.sobre) { e.preventDefault(); this.activerVue('conversations'); }
      else if (e.shiftKey && touche === 'f' && this.sobre) { e.preventDefault(); this.activerVue('recherche'); }
    });
  }
}
