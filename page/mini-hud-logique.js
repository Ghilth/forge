// @ts-check
// Fonctions pures (importables par Node) du mini-HUD flottant et des alertes Windows :
//   - modeleMiniHud : ce que montre la petite fenêtre pour un état de FORGE ;
//   - decisionNotification : quel événement donne quelle notification, et quand (fenêtre pas au premier plan) ;
//   - titreFenetre : pastille « ● » dans le titre pendant qu'une réponse est attendue ;
//   - doitOuvrirSeul, doitInviter : ouverture automatique du mini-HUD, sans relancer à chaque changement de fenêtre ;
//   - tronquer, libelleOutil, resumeTour : textes courts.
// Une notification Windows reste visible dans le centre de notifications et sur l'écran de verrouillage : elle ne
// porte JAMAIS le texte d'une commande, un chemin, une adresse ni un contenu (jetons, mots de passe…), seulement
// le type d'outil et le niveau de risque.

import { niveauRisque, questionAutorisation, LIBELLES_RISQUE, memorisable } from './risque.js';
import { texteEntree } from './autorisation.js';
import { dureeCourte } from './conversation.js';

/** @typedef {'pret'|'travail'|'attente'|'erreur'} EtatForge */

/** Libellés du statut, en capitales comme les lectures des univers. @type {Record<EtatForge, string>} */
export const LIBELLES_MINI_HUD = { pret: 'PRÊT', travail: 'CLAUDE TRAVAILLE', attente: 'ATTEND VOTRE RÉPONSE', erreur: 'ERREUR' };

export const TITRE_BASE = 'FORGE';
export const TITRE_ATTENTE = '● FORGE — attend votre accord';

/**
 * Texte sur une ligne, coupé à `max` caractères (« … » compris).
 * @param {any} texte @param {number} [max]
 */
export function tronquer(texte, max = 80) {
  const t = String(texte ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  return `${t.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

/**
 * Nature de l'outil, sans rien de son entrée : « PowerShell », « Modification de fichier »…
 * @param {any} outil
 */
export function libelleOutil(outil) {
  const o = String(outil ?? '');
  if (o === 'Bash' || o === 'PowerShell') return o;
  if (['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(o)) return 'Modification de fichier';
  if (['Read', 'NotebookRead', 'Grep', 'Glob', 'LS'].includes(o)) return 'Lecture';
  if (o === 'WebFetch' || o === 'WebSearch') return 'Accès à Internet';
  // Nom d'un autre outil (MCP…) : seulement des lettres, chiffres, _ et -, court.
  const nom = o.replace(/[^\w-]/g, '').slice(0, 40);
  return nom ? `Outil ${nom}` : 'Outil';
}

/**
 * Résumé d'un tour fini : « 12 actions · tests ✓ · 1 min 05 ».
 * @param {{actions?: number, testsOk?: boolean, debut?: number, fin?: number|null}} tour
 */
export function resumeTour(tour) {
  const n = Math.max(0, Number(tour?.actions) || 0);
  const morceaux = [n === 0 ? 'aucune action' : n === 1 ? '1 action' : `${n} actions`];
  if (tour?.testsOk) morceaux.push('tests ✓');
  if (typeof tour?.debut === 'number' && typeof tour?.fin === 'number') morceaux.push(dureeCourte(tour.fin - tour.debut));
  return morceaux.join(' · ');
}

/**
 * @typedef {Object} EtatMiniHud
 * @property {EtatForge} etat
 * @property {string|null} [phrase] action en cours (« Je lance : pytest… »)
 * @property {{debut: number, fin: number|null, actions: number, testsOk: boolean}|null} [tour]
 * @property {number} [maintenant]
 * @property {{id: string, outil: string, entree?: any, resume?: string, niveau?: string, memorisable?: boolean}|null} [demande] première demande sans réponse
 * @property {string|null} [repondu] choix déjà envoyé pour cette demande (en attente de la clôture)
 * @property {number} [autres] autres demandes en attente derrière la première
 * @property {string|null} [erreur] message d'erreur court
 * @property {boolean} [connecte]
 */

/**
 * Ce que montre le mini-HUD. Tout est du texte : la vue le pose en textContent.
 * @param {EtatMiniHud} s
 */
export function modeleMiniHud(s) {
  const etat = /** @type {EtatForge} */ (LIBELLES_MINI_HUD[s.etat] ? s.etat : 'pret');
  const tour = s.tour ?? null;
  const maintenant = s.maintenant ?? Date.now();
  const duree = tour ? dureeCourte((tour.fin ?? maintenant) - tour.debut) : '';
  const actions = tour ? (tour.actions === 1 ? '1 action' : `${tour.actions} actions`) : '';
  let phrase;
  if (etat === 'attente') phrase = 'Claude attend votre accord';
  else if (etat === 'travail') phrase = tronquer(s.phrase || 'Je réfléchis…', 90);
  else if (etat === 'erreur') phrase = tronquer(s.erreur || (s.connecte === false ? 'Connexion perdue' : 'Claude s’est arrêté sur une erreur'), 90);
  else phrase = tour && tour.fin !== null ? `Terminé · ${resumeTour(tour)}` : 'En attente de votre message';

  let demande = null;
  if (s.demande) {
    const risque = niveauRisque(s.demande);
    const n = Math.max(0, Number(s.autres) || 0);
    demande = {
      id: String(s.demande.id),
      risque,
      libelleRisque: LIBELLES_RISQUE[risque],
      question: questionAutorisation(String(s.demande.outil)),
      // La commande ENTIÈRE (comme la carte) : sa partie dangereuse pourrait se cacher à la fin.
      commande: texteEntree(String(s.demande.outil), s.demande.entree),
      invite: s.demande.outil === 'PowerShell' ? 'PS>' : s.demande.outil === 'Bash' ? '$' : '',
      repondu: s.repondu ?? null,
      memorisable: memorisable(s.demande),
      autres: n === 0 ? '' : `(+${n} ${n === 1 ? 'autre' : 'autres'} en attente)`,
      // Sans liaison, une réponse ne partirait pas : les choix sont bloqués jusqu'au retour de la connexion.
      horsLigne: s.connecte === false,
    };
  }
  return {
    etat,
    statut: LIBELLES_MINI_HUD[etat],
    phrase,
    duree,
    actions,
    anime: etat === 'travail',
    arreter: etat === 'travail' || (etat === 'attente' && tour !== null && tour.fin === null),
    demande,
    // Missions : Mark et avancement vers le palier suivant (null si la barre d'XP est masquée).
    // Voix mains libres : indicateur toujours visible tant que le mode est allumé (« J'écoute… »).
    voix: s.voix && typeof s.voix.libelle === 'string' ? { etat: String(s.voix.etat ?? ''), libelle: s.voix.libelle } : null,
    xp: s.xp && typeof s.xp.texte === 'string' ? { texte: s.xp.texte, pct: Math.max(0, Math.min(100, Number(s.xp.pct) || 0)), description: String(s.xp.description ?? s.xp.texte) } : null,
  };
}

/**
 * @typedef {Object} EvenementAlerte
 * @property {'demande'|'fin'|'erreur'} type
 * @property {{id: string, outil: string, entree?: any, resume?: string}} [demande]
 * @property {{debut: number, fin: number|null, actions: number, testsOk: boolean}|null} [tour]
 * @property {boolean} [ok] fin : le tour a réussi
 * @property {string|null} [erreur] message d'erreur (fin ratée)
 */

/**
 * @typedef {Object} ContexteAlerte
 * @property {boolean} actif notifications voulues (réglage) ET permises par le navigateur
 * @property {boolean} cache la fenêtre FORGE n'est pas au premier plan (document.hidden ou sans le focus)
 * @property {string|null} conversation id de la conversation (étiquette `tag`)
 * @property {number|null} [dernierTourNotifie] début du dernier tour annoncé « terminé » (une fois par tour)
 * @property {boolean} [miniHudOuvert] le mini-HUD montre déjà la fin du tour
 */

/**
 * Notification à montrer pour un événement, ou null. Une notification par conversation (même `tag` : la
 * nouvelle remplace l'ancienne) ; seule la demande d'accord reste affichée jusqu'à un clic.
 * @param {EvenementAlerte} evt @param {ContexteAlerte} ctx
 * @returns {{titre: string, corps: string, tag: string, exigeInteraction: boolean, tour: number|null, demande: boolean}|null}
 */
export function decisionNotification(evt, ctx) {
  if (!ctx.actif || !ctx.cache) return null;
  const tag = `forge-${ctx.conversation ?? 'accueil'}`;
  if (evt.type === 'demande' && evt.demande) {
    const risque = niveauRisque(evt.demande);
    return {
      titre: 'FORGE attend votre accord',
      corps: `${libelleOutil(evt.demande.outil)} · ${LIBELLES_RISQUE[risque]} — ouvrez FORGE pour lire la demande`,
      tag, exigeInteraction: true, tour: null, demande: true,
    };
  }
  if (evt.type === 'fin') {
    if (ctx.miniHudOuvert) return null; // le mini-HUD le montre déjà
    const debut = evt.tour?.debut ?? null;
    if (debut !== null && ctx.dernierTourNotifie === debut) return null; // déjà annoncé
    if (evt.ok) {
      return { titre: 'Claude a terminé', corps: resumeTour(evt.tour ?? {}), tag, exigeInteraction: false, tour: debut, demande: false };
    }
    if (evt.erreur === 'Arrêté') return null; // c'est vous qui l'avez arrêté
    return { titre: 'Erreur dans FORGE', corps: 'Claude s’est arrêté sur une erreur. Ouvrez FORGE pour le détail.', tag, exigeInteraction: false, tour: debut, demande: false };
  }
  if (evt.type === 'erreur') {
    return { titre: 'Erreur dans FORGE', corps: 'Ouvrez FORGE pour le détail.', tag, exigeInteraction: false, tour: null, demande: false };
  }
  return null;
}

/**
 * Titre de la fenêtre : une pastille tant qu'une réponse est attendue et que la fenêtre n'a pas le focus.
 * @param {{etat: EtatForge, focus: boolean, arrete?: boolean}} s
 */
export function titreFenetre(s) {
  if (s.arrete) return 'FORGE (arrêté)';
  if (s.etat === 'attente' && !s.focus) return TITRE_ATTENTE;
  return TITRE_BASE;
}

/**
 * Faut-il tenter d'ouvrir le mini-HUD seul (l'utilisateur quitte FORGE des yeux) ? Pas si vous l'avez fermé
 * pendant ce tour : on ne le rouvre pas à chaque changement de fenêtre.
 * @param {{option: boolean, disponible: boolean, ouvert: boolean, etat: EtatForge, fermeCeTour?: boolean}} s
 */
export function doitOuvrirSeul(s) {
  return s.option && s.disponible && !s.ouvert && !s.fermeCeTour && (s.etat === 'travail' || s.etat === 'attente');
}

/**
 * L'ouverture seule a échoué (pas de geste récent) : montrer le bouton « Cliquez pour garder FORGE à l'œil » ?
 * Une fois par tour au plus, et jamais si le mini-HUD est (ou a déjà été) ouvert pendant ce tour.
 * @param {{ouvert: boolean, ouvertCeTour: boolean, inviteCeTour: boolean}} s
 */
export function doitInviter(s) {
  return !s.ouvert && !s.ouvertCeTour && !s.inviteCeTour;
}
