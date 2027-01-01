// @ts-check
// Carte « Autoriser … ? » : niveau de risque (Lecture / À vérifier / Attention), explication en français
// simple, et l'entrée COMPLÈTE de l'outil (jamais le seul résumé tronqué). Tout le texte en textContent.

import { niveauRisque, questionAutorisation, explicationAutorisation, LIBELLES_RISQUE, memorisable, raisonNonMemorisable } from './risque.js';
import { icone } from './icones.js';

/** @typedef {{id: string, outil: string, entree: any, idOutil?: string, resume: string, niveau?: string, memorisable?: boolean, note?: string}} Demande */
/** @typedef {'une-fois'|'toujours'|'projet'|'non'} Choix */

export const ENTREE_MAX = 2000;

/** @type {Record<Choix, string>} */
const ISSUES = {
  'une-fois': 'Autorisé une fois',
  toujours: 'Autorisé pour cette conversation',
  projet: 'Autorisé pour ce projet (règle gardée : Personnaliser > Autorisations)',
  non: 'Refusé — Claude ne fera pas cette action',
};

/** Texte à montrer pour l'entrée d'un outil. @param {string} outil @param {any} entree */
export function texteEntree(outil, entree) {
  if ((outil === 'Bash' || outil === 'PowerShell') && entree && typeof entree.command === 'string') {
    // La commande entière, sans coupe : sa partie dangereuse pourrait se cacher à la fin.
    const desc = typeof entree.description === 'string' && entree.description ? `\n\n# ${entree.description}` : '';
    return entree.command + desc;
  }
  let texte;
  try { texte = JSON.stringify(entree ?? {}, null, 2); } catch { texte = String(entree); }
  if (texte.length > ENTREE_MAX) texte = texte.slice(0, ENTREE_MAX) + '\n… (tronqué)';
  return texte;
}

/** @param {string} tag @param {string} [cls] @param {string} [texte] */
function el(tag, cls, texte) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texte !== undefined) e.textContent = texte;
  return e;
}

/** Contenu du bloc de commande : invite `$`, commande entière, description en commentaire. @param {Demande} demande */
function blocCommande(demande) {
  const pre = el('pre', 'commande');
  const e = demande.entree;
  if ((demande.outil === 'Bash' || demande.outil === 'PowerShell') && e && typeof e.command === 'string') {
    pre.append(el('span', 'invite', demande.outil === 'PowerShell' ? 'PS>' : '$'), document.createTextNode(e.command));
    if (typeof e.description === 'string' && e.description) pre.append(document.createTextNode('\n'), el('span', 'com', `# ${e.description}`));
  } else if (e && typeof e.file_path === 'string' && Object.keys(e).length === 1) {
    pre.textContent = e.file_path;
  } else {
    pre.textContent = texteEntree(String(demande.outil), e);
  }
  return pre;
}

/**
 * Crée la carte ; `repondre(id, choix)` est appelé au clic (une seule fois). S'il renvoie false (réponse non
 * partie : connexion perdue), la carte redevient cliquable.
 * @param {Demande} demande @param {(id: string, choix: Choix) => boolean|void} repondre
 * @param {{dossier?: string|null}} [options] dossier : projet où la commande s'exécute
 * @returns {HTMLElement}
 */
export function creerCarte(demande, repondre, options = {}) {
  const outil = String(demande.outil);
  const risque = niveauRisque(demande);
  const question = questionAutorisation(outil);
  const carte = el('div', 'autor');
  carte.dataset.demande = demande.id;
  carte.dataset.risque = risque;
  carte.setAttribute('role', 'group');
  carte.setAttribute('aria-label', question);

  // Bandeau des univers (décoratif, aria-hidden ; le texte « décode » dans les univers).
  const alerte = (risque === 'attention' ? 'Alerte · action irréversible' : 'Autorisation requise').toUpperCase();
  const bandeau = el('p', 'autor-alerte');
  bandeau.setAttribute('aria-hidden', 'true');
  const ic = el('span', 'autor-alerte-icone');
  ic.append(icone(risque === 'attention' ? 'octagon' : 'alert'));
  const texteAlerte = el('span', 'autor-alerte-texte', alerte);
  texteAlerte.dataset.decode = alerte;
  bandeau.append(ic, texteAlerte, el('span', 'autor-alerte-code', risque === 'attention' ? 'NIV·3' : risque === 'lecture' ? 'NIV·1' : 'NIV·2'));

  const nomIcone = risque === 'lecture' ? 'eye' : risque === 'attention' ? 'octagon' : 'alert';
  const tete = el('div', 'autor-tete');
  const icTete = el('span', 'autor-icone');
  icTete.append(icone(nomIcone));
  const titres = el('div', 'autor-titres');
  titres.append(el('p', 'autor-question', question), el('p', 'autor-explication', explicationAutorisation(demande)));
  const pastille = el('span', 'risque');
  pastille.append(icone(nomIcone), document.createTextNode(LIBELLES_RISQUE[risque]));
  tete.append(icTete, titres, pastille);

  carte.append(bandeau, tete, blocCommande(demande));
  if (typeof demande.note === 'string' && demande.note) {
    // Pourquoi la carte revient (script de test modifié, adresse locale) : dit par le serveur.
    const note = el('p', 'autor-note');
    note.append(icone('alert'), document.createTextNode(demande.note));
    carte.append(note);
  }
  if (options.dossier && (outil === 'Bash' || outil === 'PowerShell')) {
    const dossier = el('div', 'autor-dossier');
    dossier.append(icone('folder'), document.createTextNode(`dans ${options.dossier}`));
    carte.append(dossier);
  }

  const choix = el('div', 'autor-choix');
  const peutProjet = memorisable(demande);
  /** @type {[Choix, string, string][]} */
  const boutons = [['une-fois', 'Une fois', 'btn btn-primaire'], ['toujours', 'Toujours (cette conversation)', 'btn btn-secondaire'],
    ['projet', 'Toujours pour ce projet', 'btn btn-secondaire'], ['non', 'Non', 'btn btn-contour']];
  for (const [valeur, libelle, classe] of boutons) {
    const b = el('button', classe);
    /** @type {HTMLButtonElement} */ (b).type = 'button';
    b.dataset.choix = valeur;
    if (valeur === 'une-fois') b.append(icone('check'));
    if (valeur === 'projet') b.append(icone('folder'));
    b.append(document.createTextNode(libelle));
    if (valeur === 'projet') {
      if (peutProjet) b.title = 'Ne plus demander pour cette commande exacte dans ce projet, même demain (règles : Personnaliser > Autorisations)';
      else {
        // aria-disabled plutôt que disabled : l'info-bulle reste lisible au survol et au clavier.
        b.setAttribute('aria-disabled', 'true');
        b.dataset.indisponible = 'oui';
        b.title = raisonNonMemorisable(demande);
        b.setAttribute('aria-label', `${libelle} — indisponible : ${b.title}`);
      }
    }
    b.addEventListener('click', () => {
      if (carte.dataset.choix || b.dataset.indisponible) return;
      carte.dataset.choix = valeur;
      const tous = /** @type {HTMLButtonElement[]} */ ([...choix.querySelectorAll('button')]);
      for (const autre of tous) autre.disabled = true;
      if (repondre(demande.id, valeur) === false) {
        delete carte.dataset.choix;
        for (const autre of tous) autre.disabled = false;
      }
    });
    choix.append(b);
  }
  carte.append(choix);
  return carte;
}

/**
 * La demande est close (répondue ici, dans un autre onglet, ou refusée d'office).
 * `annulee` : Claude n'attend plus la réponse (processus arrêté pendant l'attente).
 * @param {HTMLElement} carte @param {boolean} [annulee]
 */
export function clore(carte, annulee = false) {
  if (carte.classList.contains('close')) return;
  carte.classList.add('close');
  carte.querySelector('.autor-choix')?.remove();
  const choix = /** @type {Choix|undefined} */ (carte.dataset.choix);
  const issue = el('div', 'autor-issue');
  const ok = !annulee && (choix === 'une-fois' || choix === 'toujours' || choix === 'projet');
  issue.dataset.issue = ok ? 'ok' : choix === 'non' ? 'non' : 'neutre';
  issue.append(icone(ok ? 'circle-check' : choix === 'non' ? 'ban' : 'circle-alert'));
  issue.append(document.createTextNode(annulee ? 'Demande annulée : Claude ne l’attend plus'
    : choix ? ISSUES[choix] : 'Demande close (répondue dans un autre onglet, ou annulée)'));
  carte.append(issue);
}
