# FORGE

**Travailler avec Claude Code sans terminal, et y prendre plaisir.** FORGE est une petite application Windows qui
ouvre Claude Code dans une vraie fenêtre.

- **Côté sérieux** : vous écrivez (ou parlez), vous voyez en direct, en français simple, ce que Claude lit, modifie
  et lance, rien de sensible ne se fait sans votre accord, et tout reste sur votre ordinateur.
- **Côté plaisir** : FORGE est né d'une envie toute simple, « avoir du fun quand je travaille, me sentir comme Iron
  Man ». Vous choisissez votre univers (cockpit holographique, néons cyberpunk, synthwave, jeu vidéo 8-bit, jardin
  zen…), vous lancez sa musique, et chaque demande devient une mission qui fait monter votre armure de niveau.

![FORGE au travail : la conversation au centre, une carte demande l'autorisation de lancer « git push origin main », et le panneau de droite résume ce que Claude a fait (fichiers lus, recherche, modifications, tests réussis)](docs/images/conversation-autorisation.png)

## Ce que fait FORGE

**Pour travailler sereinement**

- **Une fenêtre à elle**, sans terminal : double-clic sur l'icône, FORGE s'ouvre (Microsoft Edge en mode application).
- **Cartes d'autorisation** : chaque commande sensible est montrée en entier, avec un niveau (Lecture, À vérifier,
  Attention) ; vous choisissez **Une fois**, **Toujours (cette conversation)**, **Toujours pour ce projet** ou **Non**.
- **« Ce que fait Claude »** : lectures, recherches, modifications (avec les lignes changées), commandes et tests,
  expliqués en mots simples.
- **Rapport de mission** à la fin de chaque demande : ce qui a changé, tests, autorisations, durée.
- **100 % local** : FORGE n'écoute que votre ordinateur et n'envoie rien sur Internet ; seul Claude Code parle aux
  serveurs d'Anthropic, comme dans un terminal.
- **Pièces jointes** (images, captures d'écran avec Ctrl+V, fichiers) et **projets** (« Ouvrir un dossier… »,
  « Nouveau projet… », historique des conversations de chaque projet).

**Pour s'amuser en travaillant**

- **13 univers** qui changent tout d'un coup : couleurs, formes, polices, décor animé, sons, célébrations, textes ;
  chacun a sa propre musique. Science-fiction (Hologramme HUD, Cyberpunk néon, Station spatiale, Terminal rétro), Fun
  (Afrofuturisme béninois, Forge médiévale, Synthwave années 80, Jeu vidéo pixel 8-bit), Calme (Jardin zen, Abysses
  océaniques, Steampunk, Café lofi), et **Sobre**, façon éditeur de code (Dark Modern, Light Modern et 11 autres
  thèmes), pour les jours où l'on veut de la simplicité.
- **Musique** : celle de votre univers, créée en direct par FORGE ; la **radio FORGE**, des morceaux libres vérifiés
  et crédités (lofi, jazz, piano, chiptune, synthwave…) ; ou **votre propre dossier** de musique. Coupée par défaut.
- **Missions, armure et trophées** : chaque demande est une mission qui rapporte de l'XP ; votre armure monte de
  **Mark I** à **Mark L**, votre série de jours brille comme une flamme, et 30 trophées attendent d'être décrochés.
- **Allumage et célébrations** : une séquence de démarrage dans les univers de science-fiction et fun, un réacteur
  (ou une enclume, un ensō…) qui s'anime quand Claude travaille, une célébration quand les tests passent ou qu'un
  palier d'armure tombe.
- **Hologramme 3D** du projet, qui s'allume là où Claude lit et modifie.
- **Voix** : dictée et mode **mains libres** (« Forge, musique », « Forge, univers zen », ou une demande pour
  Claude), reconnus sur l'ordinateur une fois le modèle vocal installé.
- **Mini-HUD** : une petite fenêtre toujours au premier plan pour garder Claude à l'œil pendant que vous faites autre
  chose, et y répondre aux autorisations.

## Travailler en s'amusant

La même conversation, dans six des treize univers. Tout se règle dans **Personnaliser** (ou à la voix : « Forge,
univers synthwave ») ; le texte reste lisible partout, et **Sobre** est là quand vous préférez un éditeur de code tout
simple.

| | |
|---|---|
| ![La conversation de démonstration dans l'univers « Cyberpunk néon » : rose néon, cadres biseautés, ville sous la pluie en fond](docs/images/univers-cyberpunk.png) | ![La même conversation dans « Synthwave années 80 » : fond violet, grille de néon et titres en italique rose](docs/images/univers-synthwave.png) |
| ![La même conversation dans « Afrofuturisme béninois » : nuit d'indigo, bronze et or, frises de motifs d'appliqué](docs/images/univers-afrofutur.png) | ![La même conversation dans « Jeu vidéo pixel 8-bit » : boîtes de dialogue de jeu de rôle et police pixelisée](docs/images/univers-pixel.png) |
| ![La même conversation dans « Jardin zen » : papier de riz clair, un ensō à la place de l'avatar de Claude, accents rouges](docs/images/univers-zen.png) | ![La même conversation dans « Café lofi » : tons café, crème et caramel, titres manuscrits](docs/images/univers-cafe.png) |

**La musique.** Un clic sur le titre (ou la note) du lecteur ouvre **Que voulez-vous écouter ?** : la musique de
votre univers (synthétisée en direct, aucun fichier, aucun droit ; « Suivant » tire une autre variation), la radio
FORGE (douze morceaux du domaine public ou sous Creative Commons, vérifiés sur leur page d'origine, auteurs affichés
dans « Qui a fait ces morceaux ? ») ou vos propres fichiers. La musique baisse toute seule quand FORGE vous parle ou
affiche une alerte.

**La personnalisation.** Au-delà de l'univers : couleur principale, clair ou sombre, fond d'écran (dégradé ou votre
image), taille du texte, polices, animations, sons. Vos réglages s'enregistrent comme thèmes, à exporter et importer ;
et un univers entier n'est qu'un dossier, que l'on peut copier pour créer le sien ([docs/univers.md](docs/univers.md)).

**La progression.** Une mission réussie rapporte de l'XP (plafonnée, pour que cela reste un jeu et pas une course),
les paliers d'armure sont célébrés par l'univers, et la **Salle des trophées** garde quelques surprises cachées. Parmi
les trophées visibles : Oiseau de nuit, Explorateur (les 13 univers), DJ (trois sources de musique)… Tout peut se
masquer dans Personnaliser, sans rien perdre.

| | |
|---|---|
| ![Le panneau « Que voulez-vous écouter ? » : la musique de mon univers, la radio FORGE ou ma musique, avec le volume et les options](docs/images/musique.png) | ![Personnaliser, section Ambiance : les univers rangés par famille, Science-fiction puis Fun, avec leur aperçu](docs/images/personnaliser-univers.png) |
| ![La Salle des trophées : trois trophées obtenus après la première mission, les autres verrouillés avec leur progression](docs/images/trophees.png) | ![Rapport de mission : résultat, durée, fichiers modifiés, tests verts, autorisations demandées et accordées, XP gagnée](docs/images/rapport-de-mission.png) |

Et le reste de FORGE :

| | |
|---|---|
| ![Premier lancement : l'accueil de FORGE propose « Ouvrir un dossier… » et « Nouveau projet… »](docs/images/accueil-premier-lancement.png) | ![La même conversation dans l'univers « Sobre », façon éditeur de code](docs/images/mode-sobre.png) |

![L'hologramme 3D d'un petit projet de site web : dossiers et fichiers reliés autour d'un socle lumineux](docs/images/hologramme-3d.png)

## Installation

Il vous faut : **Windows 10 ou 11**, **Microsoft Edge** (déjà installé sur Windows), **Node.js 22 ou plus récent**, et **Claude Code**
installé et connecté à votre compte Claude (abonnement Pro, Max, Team… : le plan gratuit n'inclut pas Claude Code).

En bref :

1. Installez Node.js (version LTS, 22 ou plus) : dans PowerShell, `winget install OpenJS.NodeJS.LTS` (ou https://nodejs.org).
2. Installez Claude Code : `irm https://claude.ai/install.ps1 | iex` (ou `winget install Anthropic.ClaudeCode`), puis
   tapez `claude` une fois pour vous connecter.
3. Téléchargez FORGE (`git clone https://github.com/Ghilth/forge` ou bouton **Code > Download ZIP**), ouvrez le dossier
   dans PowerShell et tapez `npm install`.
4. Clic droit sur `scripts\creer-raccourci.ps1` > **Exécuter avec PowerShell** : l'icône FORGE arrive sur le Bureau.

Le guide pas à pas (avec mise à jour, désinstallation et solutions aux problèmes courants) :
**[docs/installation.md](docs/installation.md)**.

## Confidentialité et sécurité

- **100 % local** : FORGE tourne sur votre ordinateur et n'écoute que lui (adresse `127.0.0.1`) ; aucun autre
  appareil du réseau ne peut s'y connecter. Seul Claude Code parle aux serveurs d'Anthropic, comme dans un terminal.
- **Un jeton secret par lancement** : la page ne répond qu'à la fenêtre ouverte par FORGE.
- **Rien de sensible sans carte** : commandes, fichiers hors du projet, pages web, actions irréversibles
  (`rm`, `git push --force`…) passent par une carte d'autorisation ; les actions irréversibles ne sont jamais
  autorisées d'office ni mémorisables. Détail plus bas, section **Autorisations**.
- **Vos données restent chez vous** : réglages, règles d'autorisation et progression dans `%APPDATA%\mon-editeur` ;
  les conversations sont celles de Claude Code (`%USERPROFILE%\.claude`). FORGE lui-même n'envoie rien sur
  Internet (seul le modèle vocal se télécharge, quand vous le demandez).
- **Voix** : avec le modèle vocal installé, la dictée et le mode mains libres restent sur l'ordinateur ; sans lui,
  la dictée passe par le service en ligne du navigateur (voir **Limites connues**).

## Lancer FORGE

1. Double-cliquez sur l'icône **FORGE** (Bureau ou menu Démarrer).
2. La fenêtre FORGE s'ouvre directement : une vraie fenêtre à elle, sans onglets ni barre d'adresse (Microsoft Edge en mode application, avec un profil réservé à FORGE ; Chrome si Edge manque). Aucune fenêtre noire, aucune adresse à copier.
3. **Fermez la fenêtre FORGE pour arrêter FORGE** : le serveur s'arrête seul 20 secondes après la fermeture de la dernière fenêtre (le temps de recharger la page sans tout perdre). Si Claude était en plein travail, FORGE attend 60 secondes, puis arrête aussi Claude : sans fenêtre, il ne pourrait plus vous demander d'autorisation.

On peut aussi quitter par la palette de commandes (**Ctrl+Maj+P**) : **Quitter FORGE** (après confirmation, la fenêtre affiche « FORGE est arrêté. Vous pouvez fermer cette fenêtre. »).

Si FORGE est déjà ouvert, double-cliquer à nouveau sur l'icône ouvre une fenêtre de plus sur le même FORGE (aucune seconde copie ne démarre).

**Épingler à la barre des tâches** : menu Démarrer > clic droit sur **FORGE** > « Épingler à la barre des tâches ».

La première fois, des composants s'installent (il faut Internet ; un message l'annonce). Si Node.js manque, un message vous propose de l'installer : https://nodejs.org

Si l'icône disparaît : clic droit sur `scripts/creer-raccourci.ps1` > « Exécuter avec PowerShell » (il recrée `FORGE` sur le Bureau et dans le menu Démarrer, et retire l'ancien raccourci « Mon éditeur » s'il pointait vers ce dossier).

## Si rien ne s'ouvre

- Lancez **FORGE (console)** : double-cliquez sur `FORGE.bat` dans le dossier de FORGE. Une fenêtre noire montre ce qui se passe et l'adresse complète de la page, à coller dans un navigateur si la fenêtre FORGE ne vient pas.
- Le journal de FORGE est dans `%APPDATA%\mon-editeur\forge.log` (collez ce chemin dans l'Explorateur). Il repart de zéro au-delà de 1 Mo (l'ancien est gardé dans `forge.log.1`).

## Première utilisation

Au premier lancement, aucun projet n'est ouvert : choisissez le dossier sur lequel Claude va travailler. Ensuite, pour
changer de projet, cliquez son nom en haut de la barre latérale (vue **Projets** dans « Sobre ») :

- **Ouvrir un dossier…** : la fenêtre « Choisir un dossier » de Windows s'ouvre (comme dans VS Code), devant FORGE ;
  le dossier choisi devient le projet ouvert. Elle repart du dernier endroit choisi et se ferme seule au bout de
  5 minutes. Aussi dans l'état vide de « Sobre », le menu **⋯** et la palette.
- **Nouveau projet…** : nom du projet, emplacement (**Parcourir…** ouvre la même fenêtre de Windows ; proposé : à côté
  du dernier projet), « Initialiser git » et « Créer un README ». FORGE crée le dossier (jamais par-dessus un dossier
  qui n'est pas vide), l'ouvre et commence une nouvelle conversation.
- **Projets récents** : nom, dossier parent et dernière ouverture ; la croix **Retirer de la liste** ne supprime
  aucun fichier.
- **Ajouter par chemin** (plus discret) : pour coller un chemin à la main.

Un dossier glissé sur la fenêtre n'est pas ajouté (le navigateur n'en donne jamais le chemin) : FORGE rappelle
« Ouvrir un dossier… ».

## Boutons et raccourcis

Tout se fait à la souris : chaque fonction a son bouton, avec son nom (et son raccourci) dans l'info-bulle. La barre
d'outils de l'en-tête : **+** nouvelle conversation, **Mains libres**, lecteur de musique, Mark et XP, **Mini-HUD**,
**Hologramme**, **Personnaliser**, **Toutes les commandes**, panneau « Ce que fait Claude », et **⋯** (toutes les
actions de FORGE, rangées par thème : projet, voix, affichage, musique, missions, réglages, raccourcis, Quitter
FORGE). Quand la fenêtre rétrécit, les boutons les moins utiles passent dans **⋯** (une pastille dit combien), sans
jamais se chevaucher. Dans « Sobre », la barre d'activité ajoute Hologramme, Musique, Missions et Raccourcis clavier,
et l'écran vide propose de grandes tuiles (nouvelle conversation, ouvrir un dossier, nouveau projet, hologramme,
musique, mains libres…).

Les raccourcis restent, mais ne s'affichent plus sous la zone de saisie : le bouton **?** (ou **Ctrl+/**) ouvre la
fenêtre **Raccourcis clavier**.

## Parler à Claude

- **Entrée** envoie le message, **Maj+Entrée** passe à la ligne.
- **Micro** : maintenez le bouton enfoncé, ou utilisez **Ctrl+Espace**, et parlez. Une onde suit votre voix et le texte arrive dans la zone de saisie, vous pouvez le corriger. **Rien n'est envoyé tant que vous ne cliquez pas sur Envoyer.** Dès que le modèle vocal est installé, cette dictée est **locale** (rien ne quitte l'ordinateur) ; sinon c'est la « dictée en ligne » du navigateur (Microsoft ou Google). Choix dans Personnaliser > Voix.
- **Pièces jointes** : bouton trombone, glisser-déposer, ou **Ctrl+V** pour coller une capture d'écran (vignettes retirables avant l'envoi). Claude lit les fichiers joints sans vous demander d'autorisation.
- Les suggestions de l'écran d'accueil remplissent la zone de saisie ; elles ne partent pas seules.

## Autorisations

Quand Claude veut faire une action sensible, une carte apparaît avec un niveau :

- **Lecture** (calme) : regarder sans rien changer.
- **À vérifier** (ambre) : une commande, une modification hors du projet, un accès à Internet.
- **Attention** (rouge, rayures) : une commande qui supprime ou écrase définitivement (rm, del, Remove-Item, git push --force, git reset --hard, git clean, DROP DATABASE…).

La commande est toujours affichée **en entier**. Quatre choix : **Une fois**, **Toujours (cette conversation)** (rien n'est enregistré sur le disque), **Toujours pour ce projet** (gardé d'un jour à l'autre, voir plus bas), **Non**.

**Ce qui ne demande jamais** (chaque catégorie a son réglage dans **Personnaliser > Autorisations**) :
- lire et modifier (créer, écrire, éditer) les fichiers **du projet** et les pièces jointes ;
- **Lecture sans demander** (allumé par défaut) : git en lecture (`status`, `diff`, `log`, `show`, `branch` pour lister, `remote -v`, `rev-parse`, `blame`, `ls-files`, `grep`), lister, lire et chercher dans les fichiers du projet (`ls`, `cat`, `head`, `tail`, `wc`, `grep`, `rg`, `find` sans action, `Get-ChildItem`, `Get-Content`, `Select-String`…), `cd` dans le projet. FORGE ajoute à chaque git `-c core.fsmonitor=false -c core.pager=cat --no-pager` (et `--no-ext-diff --no-textconv` pour `diff`, `log`, `show`) : c'est cette commande-là qui s'exécute. Si `.git/config` du projet fait lancer un programme à git (`core.pager`, `core.fsmonitor`, `diff.*.textconv`, `filter.*`, `include`…), git repasse par la carte ;
- **Lancer les tests sans demander — exécute le code du projet** (allumé par défaut) : `npm test`, `npm run test`, `test:unit`, `test:ci`, `lint`, `typecheck` (noms **exacts** : pas `test:update`, `lint:fix`, `test-deploy`), `pytest`, `python -m pytest`, `python -m unittest`, `node --test`, `cargo test|check`, `go test|vet`, `dotnet test`, `npx vitest run|jest|eslint|tsc --noEmit|prettier --check` déjà installés dans le projet. Une carte revient, avec la note « le script de test a changé dans cette conversation », si Claude a modifié `package.json`, `.npmrc`, `conftest.py`, `pytest.ini`, `pyproject.toml`, une configuration `*.config.js`/`vitest`/`jest`, `build.rs`, un `.csproj`, `Makefile`… ;
- **Recherches web sans demander** (WebSearch, allumé par défaut) ;
- ce que vous avez accepté avec **Toujours pour ce projet**.

Une commande n'est « sûre » que si **chaque** morceau l'est, avec des options **exactes** (une option inconnue ou abrégée, et la carte revient), sans `;`, `>` (sauf `2>&1`), `$`, accent grave, virgule, caractère non ASCII, ni chemin hors du projet. Liste complète et raisons : `docs/notes-cli.md` §8 et §8 bis.

Ces actions apparaissent quand même dans le panneau « Ce que fait Claude », avec un badge **autorisé automatiquement · lecture / tests / recherche web / page web / règle du projet**, et le rapport de mission les compte (« N auto »).

**Pages web (WebFetch) : une carte par défaut** (décision de l'utilisateur, 30/12/2026). Une page peut contenir des instructions qui tentent d'orienter Claude, et l'adresse demandée peut emporter des informations vers l'extérieur. « Toujours pour ce projet » mémorise l'**hôte exact** (`docs.example.com`, pas ses sous-domaines). Le réglage « Lire les pages web sans demander » (coupé par défaut) les laisse passer. Jamais sans carte, ni mémorisable, pour votre ordinateur ou votre réseau local (`localhost`, `127.*`, `10.*`, `172.16-31.*`, `192.168.*`, `169.254.*`, `::1`, `*.local`, ou un nom qui s'y résout).

**Ce qui demande toujours une carte** : toute autre commande (`npm install`, `npm run build`, `npm run dev`, `node fichier.js`, `node -e`, `python -c`, `git push`, `git commit`, `curl`…) ; lire ou modifier un fichier **hors du projet** ; les outils d'autres serveurs MCP.

**Ce qui demande toujours, sans exception** : les actions **irréversibles** (niveau Attention : `rm`, `del`, `Remove-Item`, `git push --force`, `git reset --hard`, `git clean`, `git branch -D`, une redirection `>` qui écrase un fichier…). Jamais autorisées automatiquement, et « Toujours pour ce projet » y est indisponible (« Jamais pour une action irréversible »). Pas de règle permanente non plus pour un fichier hors du projet, ni pour `.git\`, `.claude\`, `.vscode\`, `.github\workflows\`, `package.json`, `.npmrc` et les configurations de tests.

**Toujours pour ce projet** : la règle porte sur la **commande exacte** (une lettre de plus et la carte revient), l'hôte exact pour une page web, le chemin pour un fichier, l'entrée complète exacte pour un autre outil (jamais « tout l'outil »). Elle est gardée dans `%APPDATA%\mon-editeur\config.json` et vaut pour toutes les conversations de ce projet, même les jours suivants ; une règle sur une commande ne vaut plus si un script de test a changé dans la conversation. Pour la retirer : **Personnaliser > Autorisations > Règles de ce projet** (**Retirer**, ou **Tout retirer**).

Exception : ce que vos propres réglages Claude Code autorisent déjà (`~\.claude\settings.json`, `.claude\settings*.json` du projet) ne redemande rien — la carte n'apparaît pas, l'action reste visible dans le panneau. Une règle d'autorisation large dans vos réglages (par exemple `Bash` ou `PowerShell`) laisse donc passer des commandes sans carte.

**Limites à connaître (autorisations)** :
- Une règle `allow` de **vos propres** réglages Claude Code pour git (par exemple `Bash(git:*)` ou `Bash(git status)`) passe avant la règle « demander » de FORGE : git ne passe alors plus par FORGE, qui ne lit plus `.git/config` ni n'ajoute ses options de garde.
- **Pages web** : FORGE vérifie à chaque demande que le nom ne se résout pas vers votre ordinateur ou votre réseau local, mais un nom peut changer de résolution entre ce contrôle et la lecture (« DNS rebinding »). C'est une raison de plus pour laisser « Lire les pages web sans demander » coupé.
- **Tests** : lancer les tests exécute le code du projet, y compris les fichiers de test que Claude vient d'écrire ou de modifier. La carte revient quand un script ou une configuration de tests change (`package.json`, `conftest.py`, `tsconfig*.json`, `.env*`, `*.pth`, `sitecustomize.py`, `node_modules/.bin/…`…), pas quand un simple fichier de test change. Coupez « Lancer les tests sans demander » si vous voulez relire chaque lancement.

## Suivre Claude

L'en-tête montre l'état (**Prêt**, **Claude travaille**, **Attend votre réponse**, **Erreur**). Le panneau **Ce que fait Claude** raconte chaque action en français simple (« Je lis… », « J'ai modifié… », « Je lance : … »), avec son type et son état (en cours, ✓, ✗). Trois niveaux : **Résumé** (actions semblables regroupées), **Normal** (cartes à ouvrir : commande entière, sortie, modifications en couleur avec une phrase du genre « 1 ligne retirée, 4 ajoutées »), **Détaillé** (tout ouvert). Le bouton **Arrêter** interrompt Claude. Si vous changez de conversation pendant qu'il travaille, FORGE vous demande d'abord s'il faut l'arrêter.

Les boutons de l'en-tête masquent la barre latérale ou le panneau d'activité ; le panneau se place à droite ou en bas (Personnaliser > Disposition) et se redimensionne en tirant son bord (ou au clavier : tabulation jusqu'au bord, puis flèches ; double-clic pour revenir à la taille d'origine). La taille est gardée.

## Hologramme

Une **constellation 3D des fichiers du projet** : chaque fichier est un point lumineux, chaque dossier une branche (son nœud au départ, ses fichiers en grappe au bout), la racine au centre. Quand Claude **lit** un fichier, il s'allume (couleur d'accent de l'univers) ; quand il le **modifie**, il pulse en couleur chaude avec une onde ; une **recherche** envoie un faisceau sur le dossier fouillé et balaie les fichiers trouvés ; une **commande** fait partir une onde de la racine (et allume les fichiers qu'elle cite) ; un **sous-agent** trace une piste le long des branches. Les fichiers gardent une **chaleur** qui s'efface doucement (moitié en 45 s) : on voit d'un coup d'œil où Claude a travaillé. Un fichier créé par Claude apparaît dans la constellation.

- **Ouvrir** : onglet **Hologramme** du panneau (à côté d'Activité et Sortie en « Sobre »), bouton orbite de l'en-tête du panneau dans les univers, palette (« Hologramme : ouvrir », « … : plein écran », « … : suivre Claude ») ou **Ctrl+Maj+H** (qui revient aussi à l'activité). **Plein écran** : bouton de la barre de l'hologramme, Échap pour sortir.
- **Souris** : glisser pour tourner, molette (ou pincer) pour zoomer ; survoler un point montre son chemin, sa taille et la dernière action ; **clic** = fiche du fichier (ses actions récentes, « Filtrer l'activité » pour ne voir qu'elles dans le panneau, « Copier le chemin ») ; **double-clic** = copie le chemin complet. Un clic sur un dossier vise tous ses fichiers.
- **Clavier** (la vue a le focus) : flèches pour tourner (Maj : plus vite), **+** / **−** pour zoomer, Entrée ouvre la fiche, Échap désélectionne. Dans la vue, **Tab** / **Maj+Tab** ne parcourent que les fichiers **récemment touchés** par Claude (pas tous les fichiers ; pour un autre, la souris) ; au bout de la liste, Tab passe à la suite de la page. En plein écran, le focus reste dans l'hologramme (barre, vue, fiche) et revient où il était en sortant.
- **Suivre Claude** : la vue glisse vers le fichier en cours, puis revient à l'ensemble à la fin du tour (réglage gardé).
- **Lecteurs d'écran, ou WebGL absent** : la liste « Fichiers touchés pendant ce tour » (badges **lu** / **modifié**) remplace la vue.

Après un tour où Claude a lancé une commande (qui a pu créer, supprimer ou renommer des fichiers), l'arbre est relu et la constellation se réorganise en douceur. Si la carte graphique interrompt la vue, elle se reconstruit (même vue) ; à la deuxième interruption en une minute, la liste accessible la remplace jusqu'au rechargement de la page. Rien n'est redessiné quand rien ne bouge (moins d'animations, aucune action en cours).

L'arbre vient du serveur (`GET /api/projet/arbre`, jeton exigé, projets de la liste seulement) : **noms et tailles, jamais le contenu**. Dans un dépôt git, ce sont les fichiers de `git ls-files` (le `.gitignore` est respecté ; lancé sans shell, fsmonitor et pager coupés, et pas du tout si le `.git/config` du projet ferait exécuter quelque chose) ; sinon, le dossier est parcouru sans `node_modules`, `.git`, `dist`, `build`, `.venv`, `__pycache__`, `.next`, `coverage`… (et avec le `.gitignore` de la racine ; 20 000 dossiers et 4 s au plus). Au plus 5 000 fichiers (les premiers niveaux d'abord). Les liens symboliques et jonctions ne sont jamais suivis hors du projet.

La scène (three.js r184, MIT, embarqué dans `page/vendor/three/`, 750 Ko) n'est chargée que lorsque l'hologramme est visible, et tout est libéré quand il se cache (onglet changé, panneau fermé). Un seul appel de dessin pour tous les points, un pour les liens, un pour les effets ; pas de post-traitement. Avec « moins d'animations » : pas de rotation automatique, transitions lentes, impulsions douces (jamais plus de 2 par seconde : rien ne clignote). Chaque univers a son style (socle tournant et lignes de balayage du HUD, sol néon de Synthwave, encre sur papier du Jardin zen, cubes du Pixel, plancton des Abysses, points nets de Sobre…) : jetons `hologramme` de `docs/univers.md`.

## Voix mains libres

Parlez à FORGE sans toucher le clavier, **entièrement sur cet ordinateur** : le son du micro est reconnu par un modèle Vosk français qui tourne dans Edge ; il ne part nulle part.

1. **Une fois** : Personnaliser > **Voix** > **Télécharger le modèle vocal** (42 Mo, une seule fois, depuis alphacephei.com ; reprise après coupure, empreinte SHA-256 vérifiée). Il est rangé dans `%APPDATA%\mon-editeur\modeles` et servi par FORGE lui-même.
2. Allumez le mode : bouton **Mains libres** de l'en-tête (la petite sphère), palette « Voix : mains libres », ou **Ctrl+Maj+V**. Edge demande le micro la première fois.
3. Dites **« Forge »** : un carillon, la sphère s'anime (« Je vous écoute… ») et ce que vous dites s'affiche en direct au-dessus de la saisie. Arrêtez-vous de parler (ou dites « c'est tout ») : votre demande arrive dans la saisie avec un **compte à rebours de 3 secondes** visible.
   - Pendant ces 3 secondes : **« annule »** (ou Échap, ou le bouton **Annuler**) efface, **« modifie »** (ou **Modifier**) garde le texte pour le corriger au clavier, **Envoyer maintenant** n'attend pas. Sans rien dire, le message part.
   - « …, Forge, annule » dit à la fin d'une phrase abandonne la commande avant même le compte à rebours.

**Réveil strict** : « Forge » doit être le **premier mot**, dit après un court silence, net et plus fort que le bruit de la pièce (et que la musique ou la voix de FORGE). Personnaliser > Voix : **Sensibilité du mot d’éveil** Basse (par défaut) / Normale / Haute, et **Derniers réveils** (ce que FORGE a entendu et pourquoi il s’est réveillé ou non, gardé en mémoire seulement). Pièce bruyante : choisissez **Raccourci clavier pour parler**, puis **Ctrl+Maj+Espace** et parlez, sans mot d’éveil.

**Sécurité** : FORGE ne parle jamais pendant qu’il vous écoute ; « envoie » n’est compris que dit clairement ; si FORGE est caché, rien ne part seul après le compte à rebours : dites « Forge… envoie ».

**Commandes vocales** (exécutées tout de suite, ce ne sont pas des messages à Claude) : « Forge, arrête » (arrête Claude), « nouvelle conversation », « ouvre l'hologramme », « mini-HUD », « musique » / « pause » / « morceau suivant », « univers zen » (ou un autre nom d'univers), « lis la réponse », « répète », « lis la demande », « coupe le mode mains libres ».

**Autorisations à la voix** : « Forge, autorise une fois » ne vaut que pour une carte « À vérifier » ; pour une action irréversible, la voix peut seulement **refuser** (« Forge, refuse ») ; « Toujours » et « Projet » ne se disent jamais : ils restent au clic.

**Lecture à voix haute** : « lis la réponse » lit le résumé de la dernière réponse (jamais le code) ; option « Lire le résumé de chaque réponse ». Seules les voix **installées sur Windows** sont utilisées (jamais une voix en ligne). La musique baisse pendant l'écoute et pendant la lecture. Quand FORGE parle, dire « Forge » le fait taire ; cliquer sur la sphère aussi.

**Économie** : au repos, rien n'est calculé dans le silence ; quand FORGE est caché depuis 10 minutes (réglable), le micro et la reconnaissance s'arrêtent, et reprennent au retour. Détails techniques, licences et mesures : [docs/voix.md](docs/voix.md).

## Mini-HUD : garder FORGE à l'œil

Quand vous travaillez dans une autre fenêtre, une petite fenêtre **toujours au premier plan** (320 × 200) montre où en est Claude : le réacteur de votre univers, l'état (**PRÊT**, **CLAUDE TRAVAILLE**, **ATTEND VOTRE RÉPONSE**, **ERREUR**), l'action en cours (« Je lance : pytest… »), la durée du tour et le nombre d'actions, avec **Arrêter** et **Revenir à FORGE**.

Quand Claude demande une autorisation, le mini-HUD affiche le niveau de risque, la commande **entière** (elle défile) et les réponses **Une fois / Toujours (cette conversation) / Projet (toujours) / Non** (« Projet » est caché pour une action irréversible). La réponse passe par la carte de la fenêtre principale : une seule réponse compte, et la carte se met à jour partout. Si la connexion au serveur est perdue, les choix sont bloqués (« Reconnexion… ») ; une réponse qui n'a pas pu partir le dit, et les boutons redeviennent cliquables. Plusieurs demandes à la fois : « (+N autres en attente) ».

Pour l'ouvrir : le bouton **Mini-HUD** de l'en-tête (icône d'une petite fenêtre dans une grande), la palette (« Ouvrir le mini-HUD ») ou **Ctrl+Maj+M**. Fermez-le par sa croix. Il suit l'univers et les réglages d'animation.

**Ouverture automatique** (Personnaliser > Animations, sons et alertes > « Ouvrir le mini-HUD automatiquement quand je quitte FORGE des yeux », coupée par défaut) : Edge n'ouvre une fenêtre flottante que juste après un clic ou une touche dans FORGE (environ 5 secondes). Si vous changez de fenêtre aussitôt après **Envoyer**, le mini-HUD s'ouvre seul ; sinon FORGE affiche le bouton « Cliquez pour garder FORGE à l'œil », qui l'ouvre d'un clic (une fois par tour au plus ; si vous fermez le mini-HUD pendant un tour, il n'est plus proposé avant le message suivant). Le mini-HUD n'existe que dans Edge et Chrome récents (Document Picture-in-Picture) : ailleurs, le bouton et l'option sont masqués.

## Notifications Windows

Personnaliser > Animations, sons et alertes > **Activer les notifications** (coupé par défaut ; Edge demande alors la permission). Quand la fenêtre FORGE n'est pas au premier plan, Windows vous prévient :

- **FORGE attend votre accord** : le type d'action et son niveau de risque (« PowerShell · Attention »), **jamais la commande** : une notification reste lisible dans le centre de notifications et sur l'écran de verrouillage. Elle reste affichée jusqu'à ce que vous répondiez (ici ou dans le mini-HUD), puis disparaît d'elle-même.
- **Claude a terminé** : nombre d'actions, « tests ✓ » si des tests sont passés, durée (une seule fois par tour ; pas de notification si le mini-HUD est ouvert, il le montre déjà).
- **Erreur dans FORGE** : sans le détail (il est dans FORGE).

Cliquer sur une notification ramène FORGE au premier plan. Une nouvelle notification de la même conversation remplace la précédente, et en revenant dans FORGE elles disparaissent. Jamais de commande, de chemin, de contenu de fichier ni de secret dans une notification. Tant qu'une réponse est attendue et que FORGE n'a pas le focus, le titre de la fenêtre devient « ● FORGE — attend votre accord ».

Si Edge a refusé les notifications : cadenas à gauche de l'adresse (ou ⋯ > Paramètres du site) > Notifications > Autoriser.

## Musique

**Coupée par défaut, jamais lancée sans un clic.** Le petit lecteur est dans l'en-tête (dans la barre du bas en mode
Sobre) : grand bouton lecture/pause, **Suivant**, haut-parleur (couper le son) et volume, puis le titre (« Aucune
musique » tant que rien ne joue). Cliquer le titre (ou la note) ouvre **Que voulez-vous écouter ?**, trois grands
choix :

- **La musique de mon univers** : créée en direct par FORGE (aucun fichier, aucun droit), elle change avec
  l'univers : nappes du réacteur (HUD), basse et pluie (Cyberpunk), koto et ruisseau (Zen), chiptune (Pixel), lofi
  (Café)… « Suivant » tire une autre variation. On peut aussi garder la musique d'un autre univers.
- **La radio FORGE** : des morceaux libres livrés avec FORGE, par genre : Lofi tranquille, Jazz, Piano, Disco,
  Musique du monde, Médiéval, Jeux vidéo 8-bit, Synthwave, Ragtime. Titre et artiste affichés.
- **Ma musique** : **Choisir mon dossier…** ouvre la fenêtre de Windows ; vos fichiers (mp3, ogg, wav, m4a, flac ;
  le dossier et ses sous-dossiers directs) restent où ils sont.

Options, en mots simples : « Baisser la musique quand FORGE parle ou affiche une alerte » (activé), « Changer de
musique quand je change d'univers » (activé), « Lancer la musique à l'ouverture de FORGE » (coupé ; Edge ne joue rien
avant un premier clic). **Qui a fait ces morceaux ?** : auteurs et licences (domaine public ou Creative Commons,
vérifiés sur leur page d'origine ; aussi `page/musique/pistes/CREDITS.md`). Le même panneau est dans Personnaliser >
**Sons et musique**, la palette et le menu **⋯** ; le mini-HUD garde lecture/pause et titre.

## Missions et trophées

Chaque message envoyé à Claude est une **mission**, jusqu'à la fin de sa réponse. À la fin, un **rapport de mission**
s'ajoute sous la réponse : une ligne de résumé (résultat, durée, fichiers modifiés avec leurs lignes +/−, tests, XP),
qui se déplie pour l'objectif (la première ligne de votre message), les fichiers lus et modifiés, les commandes
(réussies ou non), les tests reconnus (pytest, npm test, node --test, vitest, jest, mocha : nombre de réussis et
d'échecs quand la sortie le dit), les autorisations demandées, accordées et refusées, et le détail de l'XP.
**Copier le rapport** le met en Markdown dans le presse-papiers. Les conversations reprises de l'historique ont aussi
leurs rapports (marqués « passée », sans XP de nouveau).

**XP** (calculée par le serveur, jamais par la page) :

| | XP |
|---|---|
| Mission réussie | 10 |
| … où Claude a vraiment travaillé (lu, modifié, lancé une commande) | +10 |
| Par fichier modifié (6 au plus) | +5 |
| Tests verts à la fin (au moins un test passé, aucun échec) | +15 |
| Première mission réussie du jour | +10 |
| Mission arrêtée ou échouée | 0 |

La durée d'une mission ne compte pas le temps passé à attendre votre réponse à une autorisation. Soit 75 XP au plus par mission, avec deux plafonds contre le « farming » : **150 XP par heure** (glissante) et
**600 XP par jour**. Au-delà, la mission compte quand même (statistiques, série, trophées), sans XP.

**Niveaux d'armure** : de **Mark I** (« Prototype de garage ») à **Mark L** (« Forge absolue »), 50 paliers ; il faut
100 × (n − 1)^1,5 XP au total pour Mark n (Mark II à 100, Mark X à 2 700, Mark L à 34 300). Le passage d'un palier est
célébré par l'univers (et son son, si les sons sont allumés) ; dans « Sobre », un simple message. La barre d'XP est
dans l'en-tête des univers, dans la barre d'état de « Sobre » et, en petit, dans le mini-HUD.

**Série** : jours consécutifs (heure de l'ordinateur) avec au moins une mission réussie, flamme et compteur à côté de
la barre d'XP. Tous les 7 jours de série, un **gel de série** vous est offert (un en réserve au plus) : il sauve
automatiquement un seul jour manqué.

**Trophées** : 30, de quatre raretés (commun, rare, épique, légendaire), dont quelques-uns cachés jusqu'à ce qu'on les
décroche (ni leur nom, ni leur rareté, ni leur condition ne sont montrés avant). Missions (1, 10, 100, 1 000), tests
verts, séries de 3, 7 et 30 jours, Oiseau de nuit (entre 23 h et 5 h), Lève-tôt (entre 5 h et 7 h), Chef d'orchestre (sous-agent), Polyglotte
(5 extensions modifiées), Marathon (plus de 30 min), paliers Mark V, X, XXV et L, Explorateur (les 13 univers), DJ
(trois sources de musique), Œil de lynx (vue Détaillé), Pilote automatique (mini-HUD), Zen (une heure dans le Jardin
zen)… Un trophée obtenu s'annonce par une bannière (discrète dans « Sobre »).

La fenêtre **Missions** (bouton de la barre d'XP, palette : « Journal de bord », « Salle des trophées », ou
Personnaliser > Missions et trophées) a deux onglets : **Journal de bord** (Mark, XP, série, chiffres, missions des
30 derniers jours, dernières missions avec un bouton pour rouvrir leur conversation) et **Salle des trophées** (grille,
silhouettes verrouillées, progression, dates d'obtention).

Personnaliser > **Missions et trophées** : tout afficher ou non (coupé, rien n'apparaît mais le compte continue, trophées
de la page compris),
célébrer les passages de niveau, afficher la barre d'XP ; exporter la progression (`forge-progression.json`) ou tout
remettre à zéro (avec confirmation, tous les onglets sont prévenus). Si `progression.json` est verrouillé au démarrage
(antivirus, synchronisation), FORGE réessaie puis n'écrit plus rien pendant la session plutôt que de l'écraser ; un
fichier illisible est mis de côté (`progression.json.illisible-<date>`). Les données sont dans `%APPDATA%\mon-editeur\progression.json`.

## Palette de commandes

**Ctrl+Maj+P**, **Ctrl+K** ou **F1** ouvrent la palette, dans tous les univers : tapez quelques lettres (« nouv », « theme », « panneau »…) puis **Entrée**. On y trouve : nouvelle conversation, ouvrir une conversation de l'historique (en tapant une partie de son titre), changer de projet, changer d'univers ou de thème, basculer la barre latérale (**Ctrl+B**) ou le panneau (**Ctrl+J**), niveau de détail, ouvrir le mini-HUD (**Ctrl+Maj+M**), Personnaliser. **Échap** revient en arrière, puis ferme.

## Mode « Sobre » : comme un éditeur de code

L'univers **Sobre** ressemble à VS Code ou Cursor, pour s'y retrouver tout de suite :

- **Barre d'activité** à gauche : Conversations (**Ctrl+Maj+E**), Rechercher dans l'historique (**Ctrl+Maj+F**), Projets, Activité de Claude (**Ctrl+J**), et en bas la palette et Personnaliser. Cliquer la vue déjà ouverte masque la barre latérale. Au clavier : une tabulation pour y entrer, puis flèches haut/bas.
- **Barre latérale** façon explorateur : conversations rangées par date dans des groupes repliables.
- **Onglet** de la conversation ouverte (● quand Claude travaille, × pour la fermer, + pour une nouvelle) et fil d'Ariane projet › conversation.
- **Panneau** à onglets : **Activité** (ce que fait Claude) et **Sortie** (la sortie brute de la dernière commande).
- **Barre d'état** en bas : état de Claude Code, projet, actions du tour, niveau de détail, thème, heure. Elle se colore quand Claude travaille (bleu), attend une autorisation (ambre) ou s'arrête sur une erreur (rouge).
- Thèmes **Dark Modern** et **Light Modern** (ceux de VS Code) par défaut, et les 11 autres. Messages en lignes simples, sans bulles ; texte de lecture en 14 px (réglable dans Personnaliser > Texte).
- Calme : pas de séquence de démarrage, ni de décor animé, ni d'invitation aux sons.

Les univers de science-fiction gardent leur propre allure (leur en-tête d'instruments remplace la barre d'activité et la barre d'état) ; la palette, Ctrl+B, Ctrl+J et le redimensionnement du panneau y marchent aussi.

## Personnaliser

Bouton **Personnaliser** : en haut, **Chercher un réglage…** (« police », « couleur », « son »…). Sections, les plus
utilisées d'abord : Ambiance (univers), Couleurs (« Couleur principale — la couleur des boutons et des éléments
actifs »), Clair ou sombre et Fond d'écran (« Sobre »), Texte, Disposition, Animations et alertes, Sons et musique,
Voix, Missions, Autorisations, Mes thèmes. Chaque réglage a un nom simple et une ligne d'explication ; les réglages
rares sont repliés sous **Plus d'options**. Le tiroir reste ouvert, à la même place, pendant qu'on essaie (avant, un
interrupteur faisait « disparaître » son contenu). Univers rangés par famille — Science-fiction (Hologramme HUD, Cyberpunk néon, Station spatiale, Terminal rétro), Fun (Afrofuturisme béninois, Forge médiévale, Synthwave années 80, Jeu vidéo pixel 8-bit), Calme (Jardin zen, Abysses océaniques, Steampunk, Café lofi), ou Sobre, façon éditeur de code (Dark Modern, Light Modern et 11 autres thèmes), couleur d'accent, fond (dégradé, image à vous), matière, texte, disposition, animations (allumage, décor, célébrations), sons et voix (coupés par défaut), alertes (notifications Windows, mini-HUD automatique : coupées par défaut). Tout est gardé sur cet ordinateur ; vos thèmes s'enregistrent, s'exportent et s'importent.

![Personnaliser : recherche d'un réglage et choix de l'univers (Sobre, Hologramme HUD, Cyberpunk néon, Station spatiale, Terminal rétro…)](docs/images/personnaliser.png)

## Historique

La barre latérale liste les conversations du projet, rangées par date (Aujourd'hui, Hier, Cette semaine, Plus ancien). Un badge **FORGE** ou **ailleurs** indique où elle a été commencée. En reprenant une conversation, ses anciens messages s'affichent (les 2000 derniers éléments). Pour reprendre une conversation « ailleurs », fermez-la d'abord dans l'autre programme.

## Limites connues

- **Dictée en ligne** : sans le modèle vocal (ou si vous la choisissez), la dictée passe par le service de votre navigateur (Google ou Microsoft) : **le son quitte l'ordinateur**. Avec le modèle installé, la dictée et le mode mains libres restent locaux.
- **Reconnaissance locale** : le petit modèle français se trompe parfois (« arrête » entendu « arrêtait ») ; les phrases courtes sont réécoutées avec la liste des commandes, et rien n'est envoyé sans compte à rebours.
- Les fichiers joints (hors images) sont copiés dans `%APPDATA%\mon-editeur\pieces` (Claude les lit sans demander d'autorisation) et effacés après 7 jours.
- L'application n'est accessible que depuis **cet ordinateur**.

## Pour les développeurs

```
npm test                    # tests
npm start                   # lance le serveur (ouvre la fenêtre FORGE, s'arrête quand elle se ferme)
node scripts/generer-icone.mjs  # rend page/icones/forge.svg en PNG (Edge sans fenêtre) et assemble assets/forge.ico
node scripts/contraste.cjs  # contraste AA de chaque thème et de chaque univers
node scripts/captures/captures.mjs  # refait les captures de docs/images (données temporaires, faux Claude, Edge sans fenêtre)
```

Claude Code est cherché par `serveur/trouver-claude.js` (variable `MON_EDITEUR_CLAUDE` pour imposer un chemin, puis
winget, l'installateur officiel, npm et le PATH) ; `MON_EDITEUR_DONNEES` remplace le dossier des données.

Chaque univers est un **paquet** (`page/univers/<id>/` : manifeste `univers.json`, styles, effets, sons et musique facultatifs), chargé seulement quand il est affiché. Format et règles pour en créer un : `docs/univers.md`.

Les données (`config.json`, `sessions.json`, `progression.json`, `pieces\`) sont dans `%APPDATA%\mon-editeur`. Paramètres d'adresse utiles pour les captures (en plus du jeton) : `univers`, `preset`, `mode`, `accent`, `boot=0|1`, `drawer=1`, `section`, `detail`, `panneau`, `projet`, `session`, `vue` (conversations, recherche, projets), `onglet=sortie|hologramme`, `holo=plein`, `palette=1` (et `requete`), `missions=journal|trophees`, `projets=1`, `nouveau-projet=1`, `raccourcis=1`, `musique=1`.

« Ouvrir un dossier… » : la page ne peut pas connaître le chemin d'un dossier choisi dans le navigateur, c'est donc le serveur qui ouvre la fenêtre de Windows (`POST /api/dialogue/dossier`, jeton exigé, une seule fenêtre à la fois, 409 sinon) par un PowerShell caché (`serveur/dialogue-dossier.js`) : script **constant** passé en `-EncodedCommand`, dossier de départ et titre par l'environnement, boîte moderne IFileOpenDialog possédée par une fenêtre invisible « toujours au premier plan », sortie UTF-8, tuée au bout de 5 minutes ou à l'arrêt de FORGE. « Nouveau projet… » : `POST /api/projets/nouveau` (`serveur/nouveau-projet.js` : nom sûr pour Windows, mêmes règles que la page dans `page/projets-logique.js`, enfant direct de l'emplacement, `git init` sans shell avec l'environnement épuré de FORGE). Barre d'outils : `page/barre-outils.js` (priorités, menu « ⋯ »), raccourcis : `page/raccourcis.js`. `tests/tiroir-navigateur.test.js` pilote un vrai Edge sans fenêtre (passé s'il manque, ou avec `FORGE_SANS_NAVIGATEUR=1`). Conception : `docs/superpowers/specs/2026-12-29-mon-editeur-design.md` et `docs/superpowers/specs/2026-12-30-forge-design.md` ; maquette validée dans `maquette/`.

## Licence

FORGE est publié sous la **[PolyForm Noncommercial License 1.0.0](LICENSE.md)**. C'est un logiciel à **code source
disponible** : vous pouvez lire, utiliser, modifier et partager le code, mais ce n'est pas de l'« open source » au sens
strict, car l'usage commercial n'est pas libre.

- **Gratuit** pour un usage personnel, éducatif (écoles, universités, élèves), associatif (associations à but non
  lucratif) et pour la recherche.
- **Pas d'utilisation commerciale** : personne ne peut vendre FORGE, l'intégrer dans un produit ou un service payant,
  ni l'utiliser dans une entreprise à but lucratif. FORGE n'est pas à vendre : c'est un projet à partager.
- **Contributions bienvenues** : voir [CONTRIBUTING.md](CONTRIBUTING.md).
- En partageant FORGE (modifié ou non), gardez le fichier `LICENSE.md` et sa ligne « Required Notice ».

Les composants d'autres auteurs livrés avec FORGE gardent leur propre licence : polices (SIL Open Font License,
`page/polices/OFL.txt` et `LICENCES.md`), reconnaissance vocale Vosk (Apache-2.0, `page/vendor/vosk/LICENSE` et
`NOTICE`), three.js (MIT, `page/vendor/three/LICENSE`), morceaux de la radio (CC0, domaine public ou CC BY 4.0, un par
un dans `page/musique/pistes/CREDITS.md`) et la bibliothèque `ws` installée par npm (MIT).
