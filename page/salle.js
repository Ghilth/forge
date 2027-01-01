// @ts-check
// Fenêtre « Missions » : deux onglets, « Journal de bord » (Mark, XP, série, chiffres, missions des 30 derniers jours,
// dernières missions) et « Salle des trophées » (grille, silhouettes verrouillées, progression, dates d'obtention).
// Construite avec l'API DOM : les objectifs viennent des messages de l'utilisateur → textContent.

import { icone } from './icones.js';
import {
  LIBELLES_RESULTAT, LIBELLES_RARETE, dureeLisible, nombre, pluriel, barresJours, descriptionXp,
} from './rapport-logique.js';

const NS = 'http://www.w3.org/2000/svg';

/** @param {string} tag @param {string} [cls] @param {string} [texte] */
function el(tag, cls = '', texte = '') {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texte) e.textContent = texte;
  return e;
}

/** @param {string} iso */
function dateCourte(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}
/** @param {string} iso */
function dateHeure(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Barre de progression accessible. @param {number} valeur @param {number} max @param {string} libelle @param {string} [cls] */
export function barre(valeur, max, libelle, cls = '') {
  const b = el('div', `jauge-xp ${cls}`.trim());
  b.setAttribute('role', 'progressbar');
  b.setAttribute('aria-valuemin', '0');
  b.setAttribute('aria-valuemax', String(max));
  b.setAttribute('aria-valuenow', String(Math.min(valeur, max)));
  b.setAttribute('aria-label', libelle);
  const i = el('i');
  i.style.width = `${max > 0 ? Math.min(100, (valeur / max) * 100) : 0}%`;
  b.append(i);
  return b;
}

/**
 * @typedef {Object} OptionsSalle
 * @property {() => any} profil profil courant (GET /api/progression)
 * @property {(r: any) => void} ouvrirMission ouvre la conversation d'une mission récente
 * @property {() => void} exporter
 * @property {() => Promise<void>} reinitialiser
 */

export class Salle {
  /** @param {OptionsSalle} o */
  constructor(o) {
    this.o = o;
    /** @type {HTMLDialogElement|null} */ this.dialogue = null;
    /** @type {'journal'|'trophees'} */ this.onglet = 'journal';
  }

  get ouverte() { return !!this.dialogue?.open; }

  /** @param {'journal'|'trophees'} [onglet] */
  ouvrir(onglet = 'journal') {
    this.onglet = onglet;
    const d = this.#construire();
    if (!d.open) d.showModal();
    this.rendre();
    /** @type {HTMLElement|null} */ (d.querySelector(`[role="tab"][data-onglet="${onglet}"]`))?.focus();
  }

  fermer() { this.dialogue?.close(); }

  #construire() {
    if (this.dialogue) return this.dialogue;
    const d = /** @type {HTMLDialogElement} */ (el('dialog', 'salle panneau'));
    d.id = 'salle-missions';
    d.setAttribute('aria-labelledby', 'salle-titre');
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    const tete = el('div', 'salle-tete');
    const titre = el('h2', '', 'Missions');
    titre.id = 'salle-titre';
    titre.prepend(icone('trophy'));
    const fermer = /** @type {HTMLButtonElement} */ (el('button', 'icone-btn'));
    fermer.type = 'button';
    fermer.setAttribute('aria-label', 'Fermer (Échap)');
    fermer.title = 'Fermer (Échap)';
    fermer.append(icone('x'));
    fermer.addEventListener('click', () => d.close());
    tete.append(titre, fermer);

    const onglets = el('div', 'salle-onglets');
    onglets.setAttribute('role', 'tablist');
    onglets.setAttribute('aria-label', 'Vue');
    for (const [id, libelle, ic] of /** @type {const} */ ([['journal', 'Journal de bord', 'chart'], ['trophees', 'Salle des trophées', 'trophy']])) {
      const b = /** @type {HTMLButtonElement} */ (el('button', 'salle-onglet'));
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.id = `salle-onglet-${id}`;
      b.dataset.onglet = id;
      b.setAttribute('aria-controls', 'salle-corps');
      b.append(icone(ic), document.createTextNode(libelle));
      b.addEventListener('click', () => { this.onglet = id; this.rendre(); });
      onglets.append(b);
    }
    onglets.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      this.onglet = this.onglet === 'journal' ? 'trophees' : 'journal';
      this.rendre();
      /** @type {HTMLElement|null} */ (onglets.querySelector(`[data-onglet="${this.onglet}"]`))?.focus();
    });
    const corps = el('div', 'salle-corps');
    corps.id = 'salle-corps';
    corps.setAttribute('role', 'tabpanel');
    corps.tabIndex = 0;
    d.append(tete, onglets, corps);
    document.body.append(d);
    this.dialogue = d;
    return d;
  }

  /** Redessine l'onglet affiché (après une mission, un trophée…). */
  rendre() {
    const d = this.dialogue;
    if (!d || !d.open) return; // fermée : rien à redessiner (elle le sera à l'ouverture)
    for (const b of d.querySelectorAll('[role="tab"]')) {
      const on = /** @type {HTMLElement} */ (b).dataset.onglet === this.onglet;
      b.setAttribute('aria-selected', String(on));
      /** @type {HTMLElement} */ (b).tabIndex = on ? 0 : -1;
    }
    const corps = /** @type {HTMLElement} */ (d.querySelector('.salle-corps'));
    corps.setAttribute('aria-labelledby', `salle-onglet-${this.onglet}`);
    const p = this.o.profil();
    if (!p) { corps.replaceChildren(el('p', 'champ-aide', 'Chargement…')); return; }
    corps.replaceChildren(...(this.onglet === 'journal' ? this.#journal(p) : this.#trophees(p)));
  }

  /** @param {any} p */
  #journal(p) {
    const n = p.niveau;
    const s = p.stats;
    /** @type {HTMLElement[]} */
    const blocs = [];

    const armure = el('section', 'salle-armure');
    const badge = el('div', 'salle-badge');
    badge.append(icone('shield'), el('span', '', n.mark.replace('Mark ', '')));
    badge.setAttribute('aria-hidden', 'true');
    const infos = el('div', 'salle-armure-infos');
    infos.append(el('p', 'salle-mark', n.mark), el('p', 'salle-nom', n.nom));
    infos.append(barre(n.dansNiveau, n.aFaire ?? 1, descriptionXp(p), 'grande'));
    infos.append(el('p', 'champ-aide', n.suivant === null
      ? `${nombre(n.xp)} XP — dernier palier atteint`
      : `${nombre(n.dansNiveau)} / ${nombre(n.aFaire)} XP vers le palier suivant · ${nombre(n.xp)} XP au total · aujourd’hui ${p.xpAujourdhui} / ${p.plafonds.jour}`));
    armure.append(badge, infos);
    const serie = el('div', 'salle-serie');
    serie.dataset.active = p.serie.jours > 0 ? 'oui' : 'non';
    serie.append(icone('flame'), el('strong', '', String(p.serie.jours)), el('span', '', p.serie.jours > 1 ? 'jours de série' : 'jour de série'));
    const detail = [
      p.serie.faiteAujourdhui ? 'Mission du jour faite' : p.serie.enDanger ? 'Une mission aujourd’hui la prolonge' : 'Réussissez une mission pour l’allumer',
      `record ${p.serie.record}`,
      p.serie.gels ? 'gel de série en réserve (sauve un jour manqué)' : 'gel de série : un tous les 7 jours',
    ];
    serie.append(el('small', '', detail.join(' · ')));
    armure.append(serie);
    blocs.push(armure);

    const chiffres = el('dl', 'salle-chiffres');
    const obtenus = p.trophees.filter((/** @type {any} */ t) => t.obtenu).length;
    for (const [k, v] of [
      ['Missions réussies', nombre(s.missions)], ['Fichiers modifiés', nombre(s.fichiersModifies)],
      ['Lignes ajoutées', nombre(s.lignesAjoutees)], ['Missions aux tests verts', nombre(s.missionsTestsVerts)],
      ['Tests réussis', nombre(s.testsReussis)], ['Commandes lancées', nombre(s.commandes)],
      ['Temps en mission', dureeLisible(s.tempsMs)], ['Trophées', `${obtenus} / ${p.trophees.length}`],
    ]) {
      const c = el('div');
      c.append(el('dt', '', k), el('dd', '', v));
      chiffres.append(c);
    }
    blocs.push(chiffres);

    blocs.push(el('h3', 'salle-sous', 'Missions réussies, 30 derniers jours'));
    blocs.push(graphique(p.jours));

    blocs.push(el('h3', 'salle-sous', 'Dernières missions'));
    if (!p.recentes.length) blocs.push(el('p', 'champ-aide', 'Aucune mission pour l’instant : envoyez un message à Claude pour commencer.'));
    else {
      const ul = el('ul', 'salle-recentes');
      for (const r of p.recentes.slice(0, 12)) {
        const li = el('li');
        li.dataset.resultat = r.resultat;
        const texte = el('div', 'salle-recente-texte');
        texte.append(el('span', 'salle-recente-objectif', r.objectif));
        const meta = [dateHeure(r.fin), LIBELLES_RESULTAT[/** @type {keyof LIBELLES_RESULTAT} */ (r.resultat)] ?? '', dureeLisible(r.dureeMs)];
        if (r.fichiers) meta.push(pluriel(r.fichiers, 'fichier'));
        if (r.tests) meta.push('tests verts');
        texte.append(el('small', '', meta.filter(Boolean).join(' · ')));
        li.append(texte, el('span', 'salle-recente-xp', `+${r.xp} XP`));
        if (r.sessionId && r.projet) {
          const b = /** @type {HTMLButtonElement} */ (el('button', 'btn btn-contour btn-petit'));
          b.type = 'button';
          b.append(icone('message'), document.createTextNode('Ouvrir'));
          b.setAttribute('aria-label', `Ouvrir la conversation : ${r.objectif}`);
          b.addEventListener('click', () => { this.fermer(); this.o.ouvrirMission(r); });
          li.append(b);
        }
        ul.append(li);
      }
      blocs.push(ul);
    }

    const formule = /** @type {HTMLDetailsElement} */ (el('details', 'salle-formule'));
    formule.append(el('summary', '', 'Comment gagner de l’XP ?'));
    const liste = el('ul');
    for (const t of [
      'Mission réussie : 10 XP, +10 si Claude a travaillé (lu, modifié, lancé une commande).',
      '+5 XP par fichier modifié (6 fichiers au plus), +15 XP quand les tests passent à la fin.',
      '+10 XP pour la première mission réussie de la journée.',
      'Rien pour une mission arrêtée ou échouée. Au plus 150 XP par heure et 600 XP par jour : la qualité compte plus que la quantité.',
      'Série : un jour compte dès une mission réussie. Tous les 7 jours, un gel de série vous est offert (il sauve un jour manqué).',
    ]) liste.append(el('li', '', t));
    formule.append(liste);
    blocs.push(formule);

    const actions = el('div', 'salle-actions');
    const exporter = /** @type {HTMLButtonElement} */ (el('button', 'btn btn-contour btn-petit'));
    exporter.type = 'button';
    exporter.append(icone('download'), document.createTextNode('Exporter ma progression'));
    exporter.addEventListener('click', () => this.o.exporter());
    const remettre = /** @type {HTMLButtonElement} */ (el('button', 'btn btn-danger-contour btn-petit'));
    remettre.type = 'button';
    remettre.append(icone('rotate'), document.createTextNode('Tout remettre à zéro'));
    remettre.addEventListener('click', async () => {
      if (!confirm('Remettre à zéro l’XP, le Mark, la série et tous les trophées ? C’est définitif (pensez à exporter avant).')) return;
      await this.o.reinitialiser();
      this.rendre();
    });
    actions.append(exporter, remettre);
    blocs.push(actions);
    return blocs;
  }

  /** @param {any} p */
  #trophees(p) {
    const obtenus = p.trophees.filter((/** @type {any} */ t) => t.obtenu).length;
    const intro = el('p', 'salle-intro');
    intro.append(el('strong', '', `${obtenus} / ${p.trophees.length}`), document.createTextNode(' trophées obtenus. Les trophées cachés se révèlent quand on les décroche.'));
    const grille = el('ul', 'salle-grille');
    // Obtenus d'abord (les plus récents en tête), puis les autres par avancement.
    const tries = [...p.trophees].sort((a, b) => {
      if (!!a.obtenu !== !!b.obtenu) return a.obtenu ? -1 : 1;
      if (a.obtenu) return String(b.obtenu).localeCompare(String(a.obtenu));
      const av = (/** @type {any} */ t) => (t.objectif ? (t.valeur ?? 0) / t.objectif : -1);
      return av(b) - av(a);
    });
    for (const t of tries) {
      const li = el('li', 'trophee');
      li.dataset.rarete = t.rarete ?? 'secret';
      li.dataset.obtenu = t.obtenu ? 'oui' : 'non';
      if (t.cache && !t.obtenu) li.dataset.cache = 'oui';
      const ic = el('span', 'trophee-icone');
      ic.append(icone(t.icone));
      if (!t.obtenu) { const v = el('span', 'trophee-verrou'); v.append(icone('lock')); ic.append(v); }
      ic.setAttribute('aria-hidden', 'true');
      const texte = el('div', 'trophee-texte');
      texte.append(el('p', 'trophee-nom', t.nom), el('p', 'trophee-desc', t.description));
      const pied = el('div', 'trophee-pied');
      pied.append(el('span', 'trophee-rarete', (LIBELLES_RARETE[/** @type {keyof LIBELLES_RARETE} */ (t.rarete)] ?? 'Rareté secrète')));
      if (t.obtenu) pied.append(el('span', 'trophee-date', `Obtenu le ${dateCourte(t.obtenu)}`));
      else if (t.objectif !== null && t.objectif > 1) {
        pied.append(barre(t.valeur ?? 0, t.objectif, `${t.nom} : ${t.valeur ?? 0} sur ${t.objectif}`, 'petite'));
        pied.append(el('span', 'trophee-compte', `${nombre(t.valeur ?? 0)} / ${nombre(t.objectif)}`));
      } else pied.append(el('span', 'trophee-date', t.cache ? '' : 'À décrocher'));
      texte.append(pied);
      li.append(ic, texte);
      li.setAttribute('aria-label', `${t.nom}, ${(LIBELLES_RARETE[/** @type {keyof LIBELLES_RARETE} */ (t.rarete)] ?? 'Rareté secrète')}, ${t.obtenu ? `obtenu le ${dateCourte(t.obtenu)}` : 'pas encore obtenu'}. ${t.description}`);
      grille.append(li);
    }
    return [intro, grille];
  }
}

/** Histogramme des 30 derniers jours (SVG en ligne), avec une liste lisible par les lecteurs d'écran. @param {any[]} jours */
export function graphique(jours) {
  const barres = barresJours(jours);
  const total = barres.reduce((s, j) => s + j.missions, 0);
  const actifs = barres.filter((j) => j.missions > 0).length;
  const bloc = el('figure', 'salle-graphique');
  const L = 600, H = 80, pas = L / 30, l = pas * 0.66;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${L} ${H + 18}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `${pluriel(total, 'mission réussie', 'missions réussies')} en 30 jours, ${pluriel(actifs, 'jour actif', 'jours actifs')}`);
  const ligne = document.createElementNS(NS, 'line');
  for (const [k, v] of Object.entries({ x1: 0, x2: L, y1: H + 0.5, y2: H + 0.5, class: 'axe' })) ligne.setAttribute(k, String(v));
  svg.append(ligne);
  barres.forEach((j, i) => {
    const h = j.missions ? Math.max(4, j.hauteur * (H - 6)) : 2;
    const r = document.createElementNS(NS, 'rect');
    r.setAttribute('x', String(i * pas + (pas - l) / 2));
    r.setAttribute('y', String(H - h));
    r.setAttribute('width', String(l));
    r.setAttribute('height', String(h));
    r.setAttribute('rx', '2');
    r.setAttribute('class', j.missions ? (i === 29 ? 'barre aujourdhui' : 'barre') : 'barre vide');
    const t = document.createElementNS(NS, 'title');
    t.textContent = j.libelle;
    r.append(t);
    svg.append(r);
  });
  const leg = document.createElementNS(NS, 'text');
  leg.setAttribute('x', '0'); leg.setAttribute('y', String(H + 15)); leg.setAttribute('class', 'legende');
  leg.textContent = 'il y a 30 jours';
  const leg2 = document.createElementNS(NS, 'text');
  leg2.setAttribute('x', String(L)); leg2.setAttribute('y', String(H + 15)); leg2.setAttribute('class', 'legende'); leg2.setAttribute('text-anchor', 'end');
  leg2.textContent = 'aujourd’hui';
  svg.append(leg, leg2);
  const legende = el('figcaption', 'champ-aide', `${pluriel(total, 'mission réussie', 'missions réussies')} · ${pluriel(actifs, 'jour actif', 'jours actifs')} sur 30`);
  const liste = el('ul', 'sr-only');
  for (const j of barres) if (j.missions) liste.append(el('li', '', j.libelle));
  bloc.append(svg, legende, liste);
  return bloc;
}
