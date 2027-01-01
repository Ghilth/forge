// @ts-check
// Carte « Rapport de mission » affichée à la fin d'un tour, dans la conversation : repliée (une ligne de résumé),
// dépliable (objectif, durée, fichiers, commandes, tests, autorisations, XP) et copiable en Markdown.
// Tout texte venu des données (objectif = message de l'utilisateur, noms de fichiers, commandes) est posé en
// textContent ; innerHTML n'est employé que par les icônes (chemins constants).

import { icone } from './icones.js';
import {
  LIBELLES_RESULTAT, resumeRapport, dureeLisible, delta, bilanTests, bilanAutorisations, bilanCommandes, markdownRapport, pluriel,
} from './rapport-logique.js';

/** @typedef {import('../serveur/missions.js').Rapport} Rapport */

/** @param {string} tag @param {string} [cls] @param {string} [texte] */
function el(tag, cls = '', texte = '') {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texte) e.textContent = texte;
  return e;
}

const ICONES_RESULTAT = { reussie: 'circle-check', echouee: 'circle-alert', arretee: 'square', inconnu: 'flag' };

/**
 * @param {Rapport} r
 * @param {{copier?: (texte: string) => Promise<void>|void, sobre?: boolean}} [o]
 * @returns {HTMLDetailsElement}
 */
export function carteRapport(r, o = {}) {
  const carte = /** @type {HTMLDetailsElement} */ (el('details', 'rapport'));
  carte.dataset.resultat = r.resultat;
  carte.dataset.passe = r.passe ? 'oui' : 'non';
  carte.dataset.mission = r.id;

  const tete = el('summary', 'rapport-tete');
  const ic = el('span', 'rapport-icone');
  ic.append(icone(ICONES_RESULTAT[r.resultat] ?? 'flag'));
  const titre = el('span', 'rapport-titre', r.passe ? 'Rapport de mission (passée)' : 'Rapport de mission');
  const resume = el('span', 'rapport-resume');
  const morceaux = resumeRapport(r).filter((m) => !/XP$/.test(m));
  resume.textContent = morceaux.join(' · ');
  tete.append(ic, titre, resume);
  if (!r.passe && r.xp !== null) {
    const xp = el('span', 'rapport-xp', `+${r.xp} XP`);
    if (r.plafonne) xp.title = 'Plafond d’XP atteint pour l’heure ou la journée';
    tete.append(xp);
  }
  const chevron = el('span', 'rapport-chevron');
  chevron.append(icone('chevron-down'));
  tete.append(chevron);

  const corps = el('div', 'rapport-corps');
  const objectif = el('p', 'rapport-objectif');
  objectif.append(el('span', 'rapport-etiquette', 'Objectif'), el('span', 'rapport-objectif-texte', r.objectif));
  corps.append(objectif);

  const grille = el('dl', 'rapport-grille');
  /** @param {string} cle @param {string} valeur @param {string} [ton] */
  const ligne = (cle, valeur, ton) => {
    const bloc = el('div', 'rapport-cellule');
    if (ton) bloc.dataset.ton = ton;
    bloc.append(el('dt', '', cle), el('dd', '', valeur));
    grille.append(bloc);
  };
  ligne('Résultat', LIBELLES_RESULTAT[r.resultat] ?? 'Terminée', r.resultat === 'reussie' ? 'ok' : r.resultat === 'echouee' ? 'ko' : '');
  ligne('Durée', r.attenteMs > 1000 ? `${dureeLisible(r.dureeMs)} (+ ${dureeLisible(r.attenteMs)} d’attente)` : dureeLisible(r.dureeMs));
  ligne('Actions', r.sousAgents ? `${r.actions} (${pluriel(r.sousAgents, 'sous-agent')})` : String(r.actions));
  ligne('Fichiers lus', String(r.lus.length));
  ligne('Fichiers modifiés', r.modifies.length ? `${r.modifies.length} (${delta(r.ajouts, r.retraits)})` : '0');
  const cmd = bilanCommandes(r);
  ligne('Commandes', cmd.texte, cmd.ko ? 'ko' : '');
  const t = bilanTests(r);
  ligne('Tests', t ? `${t.ok ? 'Verts' : 'En échec'} (${t.texte})` : 'Aucun', t ? (t.ok ? 'ok' : 'ko') : '');
  ligne('Autorisations', bilanAutorisations(r));
  corps.append(grille);

  if (r.modifies.length) {
    corps.append(el('h4', 'rapport-sous', 'Fichiers modifiés'));
    const ul = el('ul', 'rapport-liste');
    for (const f of r.modifies) {
      const li = el('li');
      const nom = el('code', '', f.nom);
      nom.title = f.chemin;
      const d = el('span', 'rapport-delta');
      d.append(el('span', 'plus', `+${f.ajouts}`), document.createTextNode(' '), el('span', 'moins', `−${f.retraits}`));
      d.setAttribute('aria-label', `${pluriel(f.ajouts, 'ligne ajoutée', 'lignes ajoutées')}, ${pluriel(f.retraits, 'retirée', 'retirées')}`);
      li.append(icone('pencil'), nom, d);
      ul.append(li);
    }
    corps.append(ul);
  }
  if (r.commandes.length) {
    corps.append(el('h4', 'rapport-sous', 'Commandes'));
    const ul = el('ul', 'rapport-liste');
    for (const c of r.commandes) {
      const li = el('li');
      li.dataset.ok = c.ok === true ? 'oui' : c.ok === false ? 'non' : 'inconnu';
      const etat = el('span', 'rapport-etat', c.ok === true ? 'OK' : c.ok === false ? 'Échec' : 'Inachevée');
      li.append(icone('terminal'), el('code', '', c.commande), etat);
      ul.append(li);
    }
    corps.append(ul);
  }
  if (r.erreur) corps.append(el('p', 'rapport-erreur', r.erreur));

  if (!r.passe && r.xp !== null && r.detailXp.length) {
    corps.append(el('h4', 'rapport-sous', 'Expérience'));
    const ul = el('ul', 'rapport-liste rapport-xp-detail');
    for (const d of r.detailXp) {
      const li = el('li');
      li.append(el('span', '', d.libelle), el('span', 'rapport-points', `${d.xp >= 0 ? '+' : ''}${d.xp} XP`));
      ul.append(li);
    }
    corps.append(ul);
  } else if (r.passe) {
    corps.append(el('p', 'rapport-note', 'Mission relue dans l’historique : son XP a déjà été comptée (ou n’existait pas encore).'));
  } else if (r.resultat !== 'reussie') {
    corps.append(el('p', 'rapport-note', 'Pas d’XP pour une mission arrêtée ou échouée.'));
  }

  const actions = el('div', 'rapport-actions');
  const copier = /** @type {HTMLButtonElement} */ (el('button', 'btn btn-contour btn-petit'));
  copier.type = 'button';
  const libelle = el('span', '', 'Copier le rapport');
  copier.append(icone('copy'), libelle);
  copier.addEventListener('click', async () => {
    const texte = markdownRapport(r);
    try {
      if (o.copier) await o.copier(texte); else await navigator.clipboard.writeText(texte);
      libelle.textContent = 'Copié';
    } catch { libelle.textContent = 'Copie impossible'; }
    setTimeout(() => { libelle.textContent = 'Copier le rapport'; }, 2000);
  });
  actions.append(copier);
  corps.append(actions);

  carte.append(tete, corps);
  return carte;
}
