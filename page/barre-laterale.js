// @ts-check
// Barre latérale : projets, ajout d'un projet, historique des conversations (rangé par date, groupes repliables),
// « Nouvelle ». Dans l'univers « Sobre », la liste des projets et les groupes repliables ressemblent à l'explorateur
// de VS Code (sobre.css) ; les univers gardent leur présentation.

import { icone } from './icones.js';
import { dateCompacte } from './editeur-logique.js';
import { cheminCourt } from './projets-logique.js';

/** @typedef {{id: string, titre: string, date: string, depuisApp: boolean}} Session */
/** @typedef {(methode: string, chemin: string, corps?: any) => Promise<{ok: boolean, statut: number, corps: any}>} Api */

const RTF = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });

/** Date ISO → « il y a 5 minutes », « hier »… @param {string} iso @param {number} [maintenant] */
export function dateRelative(iso, maintenant = Date.now()) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const s = Math.round((t - maintenant) / 1000);
  const abs = Math.abs(s);
  if (abs < 60) return 'à l\'instant';
  if (abs < 3600) return RTF.format(Math.round(s / 60), 'minute');
  if (abs < 86400) return RTF.format(Math.round(s / 3600), 'hour');
  if (abs < 86400 * 30) return RTF.format(Math.round(s / 86400), 'day');
  return new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}

export const GROUPES_DATE = ["Aujourd'hui", 'Hier', 'Cette semaine', 'Plus ancien'];

/** Minuit (heure locale) du jour de `t`. @param {number} t */
function minuit(t) { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }

/**
 * Range les sessions (déjà triées) par jour, en heure locale : Aujourd'hui, Hier, Cette semaine (les 7 derniers
 * jours), Plus ancien (dates illisibles comprises). Les groupes vides sont omis ; l'ordre des sessions est gardé.
 * @template {{date: string}} S @param {S[]} sessions @param {number} [maintenant] @returns {{groupe: string, sessions: S[]}[]}
 */
export function grouperParDate(sessions, maintenant = Date.now()) {
  const aujourdhui = minuit(maintenant);
  const JOUR = 86400000;
  /** @type {Map<string, S[]>} */
  const groupes = new Map(GROUPES_DATE.map((g) => [g, []]));
  for (const s of sessions) {
    const t = Date.parse(s.date);
    let g = 'Plus ancien';
    if (!Number.isNaN(t)) {
      const jour = minuit(t);
      if (jour >= aujourdhui) g = "Aujourd'hui";
      else if (jour >= minuit(aujourdhui - JOUR / 2)) g = 'Hier';
      else if (jour > aujourdhui - 7 * JOUR) g = 'Cette semaine';
    }
    /** @type {S[]} */ (groupes.get(g)).push(s);
  }
  return GROUPES_DATE.map((groupe) => ({ groupe, sessions: /** @type {S[]} */ (groupes.get(groupe)) })).filter((g) => g.sessions.length);
}

/** Nom court d'un projet (dernier dossier du chemin). @param {string} chemin */
export function nomProjet(chemin) {
  return String(chemin ?? '').split(/[\\/]/).filter(Boolean).pop() || String(chemin ?? '');
}

const CLE_REPLIES = 'mon-editeur.groupes-replies';

/** Groupes de dates repliés (gardés sur cet ordinateur). @returns {Set<string>} */
function lireReplies() {
  try { const l = JSON.parse(localStorage.getItem(CLE_REPLIES) || '[]'); return new Set(Array.isArray(l) ? l.map(String) : []); } catch { return new Set(); }
}

export class BarreLaterale {
  /**
   * `surProjet` renvoie false pour refuser le changement (le choix précédent est rétabli).
   * `toast` : court message ; `surNouveauProjet` : ouvre la fenêtre « Nouveau projet ».
   * @param {{api: Api, projetInitial: string|null, surProjet: (projet: string) => boolean,
   *   surOuvrir: (session: Session) => void, surNouvelle: () => void, toast?: (texte: string) => void,
   *   surNouveauProjet?: () => void}} options
   */
  constructor(options) {
    this.o = options;
    this.select = /** @type {HTMLSelectElement} */ (document.getElementById('projet'));
    this.liste = /** @type {HTMLElement} */ (document.getElementById('historique'));
    this.form = /** @type {HTMLFormElement} */ (document.getElementById('form-projet'));
    this.chemin = /** @type {HTMLInputElement} */ (document.getElementById('chemin-projet'));
    this.erreur = /** @type {HTMLElement} */ (document.getElementById('erreur-projet'));
    this.listeProjets = document.getElementById('liste-projets');
    this.racineNom = document.getElementById('racine-nom');
    /** @type {Set<string>} */
    this.replies = lireReplies();
    /** @type {string|null} */
    this.projet = null;
    /** @type {string|null} session mise en avant dans la liste */
    this.courante = null;
    /** @type {Session[]} */
    this.sessions = [];

    /** @type {Map<string, string|null>} chemin → dernière ouverture (ISO) */
    this.ouverts = new Map();
    /** Emplacement proposé pour un nouveau projet (donné par le serveur). */
    this.emplacement = '';
    this.boutonProjet = document.getElementById('bouton-projet');
    this.laterale = document.getElementById('laterale');
    this.select.addEventListener('change', () => this.#choisir(this.select.value));
    this.boutonProjet?.addEventListener('click', () => this.montrerProjets(this.boutonProjet?.getAttribute('aria-expanded') !== 'true'));
    document.getElementById('ouvrir-dossier')?.addEventListener('click', () => { this.ouvrirDossier(); });
    document.getElementById('nouveau-projet')?.addEventListener('click', () => this.o.surNouveauProjet?.());
    document.getElementById('nouvelle')?.addEventListener('click', () => this.o.surNouvelle());
    this.form.addEventListener('submit', (ev) => { ev.preventDefault(); this.#ajouter(); });
  }

  async charger() {
    const r = await this.o.api('GET', '/api/projets');
    if (!r.ok) throw new Error(r.corps?.erreur ?? 'Projets illisibles');
    const projets = /** @type {string[]} */ (r.corps.projets ?? []);
    this.#lireDetails(r.corps);
    this.#remplir(projets);
    const initial = projets.find((p) => p === this.o.projetInitial)
      ?? projets.find((p) => p.toLowerCase() === String(this.o.projetInitial ?? '').toLowerCase()) ?? projets[0] ?? null;
    if (initial) await this.#choisir(initial);
  }

  /** @param {string[]} projets */
  #remplir(projets) {
    this.select.replaceChildren();
    for (const p of projets) {
      const opt = document.createElement('option');
      opt.value = p;
      opt.textContent = nomProjet(p);
      opt.title = p;
      this.select.append(opt);
    }
    if (!this.listeProjets) return;
    this.listeProjets.replaceChildren(...projets.map((p) => {
      const ligne = document.createElement('div');
      ligne.setAttribute('role', 'listitem');
      ligne.className = 'projet-ligne';
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'projet-item';
      b.dataset.projet = p;
      b.title = p;
      const textes = document.createElement('span');
      textes.className = 'projet-textes';
      const nom = document.createElement('span');
      nom.className = 'projet-nom';
      nom.textContent = nomProjet(p);
      const chemin = document.createElement('span');
      chemin.className = 'projet-chemin';
      chemin.textContent = cheminCourt(p);
      textes.append(nom, chemin);
      const date = document.createElement('span');
      date.className = 'projet-date';
      const ouvert = this.ouverts.get(p);
      date.textContent = ouvert ? dateRelative(ouvert) : '';
      b.append(icone('folder'), textes, date);
      b.addEventListener('click', () => { this.choisir(p); });
      const retirer = document.createElement('button');
      retirer.type = 'button';
      retirer.className = 'icone-btn projet-retirer';
      retirer.setAttribute('aria-label', `Retirer « ${nomProjet(p)} » de la liste (ses fichiers restent sur l’ordinateur)`);
      retirer.title = 'Retirer de la liste (les fichiers ne sont pas supprimés)';
      retirer.append(icone('x'));
      retirer.addEventListener('click', () => { this.retirer(p); });
      ligne.append(b, retirer);
      return ligne;
    }));
    this.#marquerProjet();
  }

  #marquerProjet() {
    for (const b of this.listeProjets?.querySelectorAll('.projet-item') ?? []) {
      if (/** @type {HTMLElement} */ (b).dataset.projet === this.projet) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    }
    if (this.racineNom) this.racineNom.textContent = this.projet ? nomProjet(this.projet) : '—';
    const nomBouton = document.getElementById('bouton-projet-nom');
    if (nomBouton) nomBouton.textContent = this.projet ? nomProjet(this.projet) : '—';
    if (this.boutonProjet) this.boutonProjet.title = this.projet ? `${this.projet} — changer de projet, ouvrir un dossier, créer un projet` : 'Choisir un projet';
  }

  /** Dates d'ouverture et emplacement proposé, tels que renvoyés par GET /api/projets. @param {any} corps */
  #lireDetails(corps) {
    if (Array.isArray(corps?.details)) {
      this.ouverts = new Map(corps.details.map((/** @type {any} */ d) => [String(d.chemin), typeof d.ouvert === 'string' ? d.ouvert : null]));
    }
    if (typeof corps?.emplacement === 'string') this.emplacement = corps.emplacement;
  }

  /** Déplie (ou replie) la liste des projets sous le bouton du projet (univers ; toujours dépliée dans « Sobre »). @param {boolean} ouvrir */
  montrerProjets(ouvrir) {
    this.boutonProjet?.setAttribute('aria-expanded', String(ouvrir));
    if (this.laterale) this.laterale.dataset.projets = ouvrir ? 'ouverts' : 'fermes';
  }

  /**
   * « Ouvrir un dossier… » : le sélecteur de dossier de Windows (ouvert par le serveur), puis le dossier choisi
   * devient le projet. @returns {Promise<boolean>} true si un projet a été choisi
   */
  async ouvrirDossier() {
    const bouton = /** @type {HTMLButtonElement|null} */ (document.getElementById('ouvrir-dossier'));
    if (bouton) bouton.disabled = true;
    this.o.toast?.('La fenêtre de Windows s’ouvre : choisissez le dossier du projet');
    try {
      const r = await this.o.api('POST', '/api/dialogue/dossier', { but: 'projet' });
      if (!r.ok) { this.o.toast?.(r.corps?.erreur ?? `Erreur ${r.statut}`); return false; }
      if (!r.corps?.chemin) return false; // annulé
      return await this.ajouterEtChoisir(String(r.corps.chemin), r.corps.projets);
    } finally {
      if (bouton) bouton.disabled = false;
    }
  }

  /** Après un ajout (dossier ouvert, projet créé) : relit la liste et choisit ce projet. @param {string} chemin @param {string[]} [projets] */
  async ajouterEtChoisir(chemin, projets) {
    const r = await this.o.api('GET', '/api/projets');
    const liste = r.ok ? /** @type {string[]} */ (r.corps.projets ?? []) : (projets ?? []);
    if (r.ok) this.#lireDetails(r.corps);
    this.#remplir(liste);
    this.#connus = new Set(liste);
    const choisi = liste.find((p) => p.toLowerCase() === chemin.toLowerCase());
    if (!choisi) return false;
    await this.#choisir(choisi);
    this.montrerProjets(false);
    return this.projet === choisi;
  }

  /** Retire un projet de la liste (les fichiers restent). @param {string} chemin */
  async retirer(chemin) {
    if (chemin === this.projet && !confirm(`Retirer « ${nomProjet(chemin)} », le projet ouvert, de la liste ? Ses fichiers restent sur l’ordinateur.`)) return;
    const r = await this.o.api('DELETE', `/api/projets?chemin=${encodeURIComponent(chemin)}`);
    if (!r.ok) { this.o.toast?.(r.corps?.erreur ?? `Erreur ${r.statut}`); return; }
    const projets = /** @type {string[]} */ (r.corps.projets ?? []);
    this.#lireDetails(r.corps);
    this.#remplir(projets);
    this.#connus = new Set(projets);
    this.o.toast?.(`« ${nomProjet(chemin)} » retiré de la liste (fichiers intacts)`);
    if (chemin === this.projet && projets[0]) await this.#choisir(projets[0]);
  }

  /** Projets connus (dans l'ordre de la liste). */
  get projets() { return [...this.select.options].map((o) => o.value); }

  /** Choisit un projet (palette, liste des projets). @param {string} projet */
  choisir(projet) { return this.#choisir(projet); }

  /** @param {string} projet */
  async #choisir(projet) {
    const change = projet !== this.projet;
    if (change && !this.o.surProjet(projet)) {
      if (this.projet) this.select.value = this.projet;
      return;
    }
    this.projet = projet;
    this.select.value = projet;
    this.select.title = projet;
    this.#marquerProjet();
    if (change) {
      this.ouverts.set(projet, new Date().toISOString());
      this.o.api('POST', '/api/projets/ouvert', { chemin: projet }).catch(() => {});
    }
    await this.rafraichir();
  }

  async #ajouter() {
    const chemin = this.chemin.value.trim();
    this.erreur.hidden = true;
    if (!chemin) return;
    const r = await this.o.api('POST', '/api/projets', { chemin });
    if (!r.ok) {
      this.erreur.textContent = r.corps?.erreur ?? `Erreur ${r.statut}`;
      this.erreur.hidden = false;
      return;
    }
    const projets = /** @type {string[]} */ (r.corps.projets ?? []);
    this.chemin.value = '';
    /** @type {HTMLDetailsElement|null} */ (this.form.closest('details'))?.removeAttribute('open');
    // Le serveur a pu normaliser le chemin : on choisit le nouveau, sinon le plus proche.
    const nouveau = projets.find((p) => !this.#connus.has(p)) ?? projets.find((p) => p.toLowerCase() === chemin.toLowerCase());
    if (nouveau) await this.ajouterEtChoisir(nouveau, projets);
    else { this.#remplir(projets); this.#connus = new Set(projets); if (this.projet) this.select.value = this.projet; }
  }

  /** @type {Set<string>} */
  #connus = new Set();

  /** Relit l'historique du projet choisi. */
  async rafraichir() {
    if (!this.projet) return;
    this.#connus = new Set([...this.select.options].map((o) => o.value));
    const projet = this.projet;
    const r = await this.o.api('GET', `/api/sessions?projet=${encodeURIComponent(projet)}`);
    if (projet !== this.projet) return; // changé entre-temps
    this.liste.replaceChildren();
    if (!r.ok) { this.sessions = []; this.#vide(r.corps?.erreur ?? 'Historique illisible'); return; }
    this.sessions = /** @type {Session[]} */ (r.corps.sessions ?? []);
    if (this.sessions.length === 0) { this.#vide('Aucune conversation pour ce projet.'); return; }
    for (const g of grouperParDate(this.sessions)) {
      const replie = this.replies.has(g.groupe);
      const bloc = document.createElement('div');
      bloc.className = 'histo-bloc';
      const titre = document.createElement('button');
      titre.type = 'button';
      titre.className = 'histo-groupe';
      titre.setAttribute('aria-expanded', String(!replie));
      const nom = document.createElement('span');
      nom.className = 'histo-groupe-nom';
      nom.textContent = g.groupe;
      const nb = document.createElement('span');
      nb.className = 'histo-groupe-nb';
      nb.textContent = String(g.sessions.length);
      nb.setAttribute('aria-label', `${g.sessions.length} conversation${g.sessions.length > 1 ? 's' : ''}`);
      titre.append(icone('chevron-down', 'chevron-groupe'), nom, nb);
      const items = document.createElement('div');
      items.className = 'histo-items';
      items.hidden = replie;
      for (const s of g.sessions) items.append(this.#element(s));
      titre.addEventListener('click', () => {
        const ouvrir = items.hidden;
        items.hidden = !ouvrir;
        titre.setAttribute('aria-expanded', String(ouvrir));
        if (ouvrir) this.replies.delete(g.groupe); else this.replies.add(g.groupe);
        try { localStorage.setItem(CLE_REPLIES, JSON.stringify([...this.replies])); } catch { /* rien */ }
      });
      bloc.append(titre, items);
      this.liste.append(bloc);
    }
  }

  /** Titre connu d'une session, ou null. @param {string|null} id */
  titreDe(id) { return this.sessions.find((s) => s.id === id)?.titre ?? null; }

  /** @param {string} texte */
  #vide(texte) {
    const p = document.createElement('p');
    p.className = 'histo-vide';
    p.textContent = texte;
    this.liste.append(p);
  }

  /** @param {Session} s */
  #element(s) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'histo-item';
    b.dataset.session = s.id;
    if (s.id === this.courante) b.setAttribute('aria-current', 'true');
    const ic = document.createElement('span');
    ic.className = 'histo-icone';
    ic.append(icone('message'));
    const titre = document.createElement('span');
    titre.className = 'histo-titre';
    titre.textContent = s.titre;
    titre.title = s.titre;
    const meta = document.createElement('span');
    meta.className = 'histo-meta';
    const date = document.createElement('span');
    date.className = 'date-longue';
    date.textContent = dateRelative(s.date);
    const court = document.createElement('span');
    court.className = 'date-courte';
    court.textContent = dateCompacte(s.date);
    court.title = dateRelative(s.date);
    const badge = document.createElement('span');
    badge.className = s.depuisApp ? 'badge badge-app' : 'badge badge-ailleurs';
    if (!s.depuisApp) badge.append(icone('external'));
    badge.append(document.createTextNode(s.depuisApp ? 'FORGE' : 'ailleurs'));
    badge.title = s.depuisApp ? 'Commencée dans FORGE' : 'Commencée dans un autre programme (terminal, VS Code…)';
    meta.append(date, court, badge);
    b.append(ic, titre, meta);
    b.addEventListener('click', () => this.o.surOuvrir(s));
    return b;
  }

  /** Met en avant la conversation affichée. @param {string|null} sessionId */
  marquer(sessionId) {
    this.courante = sessionId;
    for (const b of this.liste.querySelectorAll('.histo-item')) {
      const on = Boolean(sessionId) && /** @type {HTMLElement} */ (b).dataset.session === sessionId;
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    }
  }
}
