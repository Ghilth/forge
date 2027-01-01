# FORGE — refonte et fonctions « waouh »

30/12/2026 · Statut : directions validées par l'utilisateur (maquette `maquette/`, branche `theme`).

## Intention
« Je veux avoir du fun quand je travaille, je veux me sentir comme Iron Man. » Mon éditeur devient **FORGE** :
une interface de science-fiction qu'on pilote comme une armure, qui reste lisible et utilisable toute la journée.

## Décisions de l'utilisateur
- Nom : **FORGE** (accueil « FORGE // systèmes prêts »).
- Apparence : la maquette `maquette/` validée (« j'adore ») — 4 univers (Hologramme HUD par défaut, Cyberpunk néon,
  Station spatiale, Terminal rétro) + famille « Sobre » (11 thèmes), panneau Personnaliser (accent, fond, matière,
  texte, disposition, animations et sons, voix, mes thèmes), allumage, réacteur, réticule, célébrations, niveau de
  détail Résumé/Normal/Détaillé, cartes d'activité en français simple, autorisations par niveau de risque.
- Fonctions retenues, dans cet ordre :
  1. **Le look dans le vrai éditeur** (renommage FORGE compris).
  2. **Mini-HUD flottant** (Document Picture-in-Picture : réacteur, statut, Arrêter, autorisation en attente) +
     **notifications Windows** (fin de tour, autorisation demandée, erreur) quand la page n'a pas le focus.
  3. **Missions, niveaux d'armure (Mark I → Mark L), trophées, série de jours**, **rapport de mission** en fin de tour
     (fichiers touchés, tests, durée), **musique d'ambiance** synthétique optionnelle.
  4. **Hologramme 3D du projet** : constellation des fichiers (three.js embarqué), un fichier s'allume quand Claude
     le lit, pulse quand il le modifie ; rotation à la souris.
  5. **Assistant vocal mains libres** : mot d'éveil « Forge » **reconnu 100 % en local** (modèle français
     téléchargé une fois, rien n'est envoyé sur Internet pour l'écoute permanente), réponses lues à voix haute
     (voix Windows locales), sphère qui réagit à la voix.

## Ajouts du 30/12/2026 (décisions de l'utilisateur)
- **Mode « Sobre » = proche des éditeurs de code actuels** (VS Code / Cursor : barre d'activité à gauche, compact,
  palettes Dark Modern / Light Modern, onglets et panneaux familiers). Les univers sont là pour le fun.
- **Univers = paquets** (couleurs, formes, polices, sons, animations, musique) qu'on peut ajouter, plus tard créer et
  partager. Huit univers de plus : Afrofuturisme béninois, Forge médiévale-fantasy, Synthwave années 80, Jeu vidéo
  pixel 8-bit, Jardin zen, Abysses océaniques, Steampunk, Café lofi cosy.
- **Musique** : musique générée en direct par univers (aucun droit) + radio intégrée de morceaux du domaine public ou
  sous licence libre vérifiée (jazz lofi, piano, disco, violon…, crédits affichés) + « votre dossier de musique ».
- **Mode à plusieurs « façon Discord »** : on se connecte à un espace commun, mais chacun travaille avec son propre
  FORGE et son propre abonnement (jamais d'abonnement partagé). Présence (qui est en ligne, son univers), statut de la
  mission de chacun en direct, salons par projet, chat texte, partage en un clic d'un rapport de mission ou d'un diff.
  Nécessite un petit serveur de liaison (sur le réseau local ou en ligne) — à décider à cette étape.
- **Autorisations souples** (les cartes fatiguent sur un vrai projet) : lecture (git en lecture, fichiers du projet),
  tests (« exécute le code du projet ») et recherches web sans carte, chacun derrière son réglage (allumés par défaut)
  et marqués « autorisé automatiquement » dans le panneau ; **pages web (WebFetch) : carte par défaut** (réglage
  « Lire les pages web sans demander » coupé ; « Toujours pour ce projet » par hôte exact ; jamais pour un hôte local
  ou privé) ; bouton **« Toujours pour ce projet »** sur les cartes « À vérifier » (règles gardées par projet, revues
  et retirées dans Personnaliser > Autorisations) ; les actions irréversibles demandent **toujours** et ne se
  mémorisent jamais. Voir `2026-12-29-mon-editeur-design.md` (Autorisations) et `docs/notes-cli.md` §8 / §8 bis.

Ordre : 1 look (en cours) → 1b Sobre façon éditeur de code → 1c huit univers → 2 mini-HUD + notifications →
3 missions/niveaux/trophées + rapport → musique → 4 hologramme 3D → 5 voix mains libres locale → 6 mode à plusieurs.

## Règles qui restent
Toutes celles de `2026-12-29-mon-editeur-design.md` (local seulement, jeton, autorisations jamais contournées,
rien d'envoyé sans relecture… sauf en mode mains libres explicitement activé, où la commande dite après « Forge »
est affichée puis envoyée après un court délai annulable — à préciser à l'étape 5). Lisibilité AA dans chaque
univers, animations coupables, rien qui clignote vite, sons et voix coupés par défaut.
