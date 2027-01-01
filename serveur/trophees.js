// @ts-check
// Catalogue des trophées. Chacun se débloque quand une statistique de la progression atteint son objectif :
// la règle est la même pour tous (valeur ≥ objectif), ce qui donne aussi la barre de progression.
// Les statistiques sont tenues par progression-regles.js (missions) et par les actions de la page (univers, musique…).
// Les trophées « cachés » ne montrent ni leur nom ni leur condition avant d'être obtenus.
// « Sans filet » compte tout refus d'une commande destructrice, même si la mission est ensuite arrêtée ou échoue :
// le geste qui compte est le refus, souvent suivi d'un arrêt.

/** @typedef {'commun'|'rare'|'epique'|'legendaire'} Rarete */
/**
 * @typedef {{
 *   id: string, nom: string, description: string, icone: string, rarete: Rarete, cache?: boolean,
 *   stat: string, objectif: number, page?: boolean,
 * }} Trophee
 * `stat` : clé de `etat.stats` (nombre, ou liste dont on compte les éléments). `page` : débloqué par une action de
 * la page (cosmétique, jamais d'XP).
 */

export const LIBELLES_RARETE = { commun: 'Commun', rare: 'Rare', epique: 'Épique', legendaire: 'Légendaire' };

/** Nombre d'univers à visiter pour « Explorateur » (les 13 paquets livrés, « Sobre » compris). */
export const NB_UNIVERS = 13;

/** @type {readonly Trophee[]} */
export const TROPHEES = Object.freeze([
  { id: 'premiere-mission', nom: 'Premier envol', description: 'Réussir votre première mission.', icone: 'rocket', rarete: 'commun', stat: 'missions', objectif: 1 },
  { id: 'dix-missions', nom: 'Rodage', description: 'Réussir 10 missions.', icone: 'wrench', rarete: 'commun', stat: 'missions', objectif: 10 },
  { id: 'cent-missions', nom: 'Vétéran de l’atelier', description: 'Réussir 100 missions.', icone: 'medal', rarete: 'rare', stat: 'missions', objectif: 100 },
  { id: 'mille-missions', nom: 'Légende de la forge', description: 'Réussir 1 000 missions.', icone: 'crown', rarete: 'legendaire', stat: 'missions', objectif: 1000 },
  { id: 'premiers-tests', nom: 'Feu vert', description: 'Terminer une mission avec des tests qui passent.', icone: 'circle-check', rarete: 'commun', stat: 'missionsTestsVerts', objectif: 1 },
  { id: 'banc-essai', nom: 'Banc d’essai', description: '50 missions terminées avec des tests verts.', icone: 'flask', rarete: 'epique', stat: 'missionsTestsVerts', objectif: 50 },
  { id: 'serie-3', nom: 'Sur la lancée', description: 'Une série de 3 jours d’affilée.', icone: 'flame', rarete: 'commun', stat: 'serieMax', objectif: 3 },
  { id: 'serie-7', nom: 'Semaine de feu', description: 'Une série de 7 jours d’affilée.', icone: 'flame', rarete: 'rare', stat: 'serieMax', objectif: 7 },
  { id: 'serie-30', nom: 'Flamme éternelle', description: 'Une série de 30 jours d’affilée.', icone: 'flame', rarete: 'legendaire', stat: 'serieMax', objectif: 30 },
  { id: 'noctambule', nom: 'Oiseau de nuit', description: 'Réussir une mission entre 23 h et 5 h du matin.', icone: 'moon', rarete: 'rare', stat: 'nocturnes', objectif: 1 },
  { id: 'leve-tot', nom: 'Lève-tôt', description: 'Réussir une mission entre 5 h et 7 h du matin.', icone: 'sun', rarete: 'rare', stat: 'matinales', objectif: 1 },
  { id: 'sans-filet', nom: 'Sans filet', description: 'Refuser une commande destructrice.', icone: 'shield', rarete: 'rare', cache: true, stat: 'refusDestructifs', objectif: 1 },
  { id: 'chef-orchestre', nom: 'Chef d’orchestre', description: 'Une mission menée avec un sous-agent.', icone: 'bot', rarete: 'rare', stat: 'missionsSousAgents', objectif: 1 },
  { id: 'polyglotte', nom: 'Polyglotte', description: 'Modifier des fichiers de 5 extensions différentes.', icone: 'languages', rarete: 'rare', stat: 'extensions', objectif: 5 },
  { id: 'marathon', nom: 'Marathon', description: 'Une mission de plus de 30 minutes.', icone: 'clock', rarete: 'epique', stat: 'marathons', objectif: 1 },
  { id: 'eclair', nom: 'Éclair', description: 'Une mission réussie en moins d’une minute et demie : fichier modifié et tests verts.', icone: 'zap', rarete: 'commun', cache: true, stat: 'eclairs', objectif: 1 },
  { id: 'grand-chantier', nom: 'Grand chantier', description: 'Une mission qui modifie 10 fichiers ou plus.', icone: 'layers', rarete: 'epique', stat: 'grandsChantiers', objectif: 1 },
  { id: 'artisan', nom: 'Artisan', description: '100 fichiers modifiés au total.', icone: 'pencil', rarete: 'rare', stat: 'fichiersModifies', objectif: 100 },
  { id: 'mille-lignes', nom: 'Mille lignes', description: '1 000 lignes ajoutées au total.', icone: 'file-text', rarete: 'rare', stat: 'lignesAjoutees', objectif: 1000 },
  { id: 'sans-accroc', nom: 'Sans accroc', description: '10 missions réussies de suite, sans échec entre elles.', icone: 'target', rarete: 'rare', stat: 'enchainementMax', objectif: 10 },
  { id: 'phenix', nom: 'Phénix', description: 'Réussir une mission juste après un échec.', icone: 'sparkles', rarete: 'rare', cache: true, stat: 'phenix', objectif: 1 },
  { id: 'mark-5', nom: 'Armure assemblée', description: 'Atteindre Mark V.', icone: 'shield', rarete: 'commun', stat: 'niveau', objectif: 5 },
  { id: 'mark-10', nom: 'Blindage renforcé', description: 'Atteindre Mark X.', icone: 'shield', rarete: 'rare', stat: 'niveau', objectif: 10 },
  { id: 'mark-25', nom: 'Alliage stellaire', description: 'Atteindre Mark XXV.', icone: 'shield', rarete: 'epique', stat: 'niveau', objectif: 25 },
  { id: 'mark-50', nom: 'Forge absolue', description: 'Atteindre Mark L, le dernier palier.', icone: 'crown', rarete: 'legendaire', stat: 'niveau', objectif: 50 },
  { id: 'explorateur', nom: 'Explorateur', description: `Visiter les ${NB_UNIVERS} univers.`, icone: 'globe', rarete: 'epique', stat: 'univers', objectif: NB_UNIVERS, page: true },
  { id: 'dj', nom: 'DJ', description: 'Écouter de la musique depuis 3 sources (ambiance, radio, votre dossier).', icone: 'music', rarete: 'rare', stat: 'sourcesMusique', objectif: 3, page: true },
  { id: 'oeil-de-lynx', nom: 'Œil de lynx', description: 'Passer le panneau d’activité en vue « Détaillé ».', icone: 'eye', rarete: 'commun', stat: 'vueDetaillee', objectif: 1, page: true },
  { id: 'pilote-auto', nom: 'Pilote automatique', description: 'Ouvrir le mini-HUD.', icone: 'pip', rarete: 'commun', stat: 'miniHud', objectif: 1, page: true },
  { id: 'zen', nom: 'Zen', description: 'Travailler une heure dans l’univers Jardin zen.', icone: 'leaf', rarete: 'epique', stat: 'minutesZen', objectif: 60, page: true },
]);

export const TROPHEE_PAR_ID = Object.freeze(Object.fromEntries(TROPHEES.map((t) => [t.id, t])));
