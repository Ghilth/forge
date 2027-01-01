# Mon éditeur — conception

29/12/2026 · Statut : approuvée par l'utilisateur le 29/12/2026

## Intention

L'utilisateur veut **sa propre application** sur son poste Windows 11 pour travailler avec Claude Code sans VS Code :
discuter, joindre des images et des fichiers, **voir en direct tout ce que fait Claude** (fichiers lus, commandes,
modifications en couleur) et **donner ses instructions à la voix**, en français. Il connaît l'application Claude
officielle (installée le 29/12/2026) et veut malgré tout un outil à lui.

## Objectifs

1. Conversation en continu avec Claude Code dans un dossier de projet (par défaut
   `C:\Users\Utilisateur\Documents\Workspace\mon-projet`), texte qui s'affiche au fil de l'eau.
2. Panneau « Ce que fait Claude » : chaque action dans l'ordre (lecture, recherche, commande et sa sortie,
   modification avec les lignes retirées/ajoutées en couleur), repliable.
3. Images (glisser-déposer, coller, trombone) envoyées à Claude ; autres fichiers joints par leur chemin.
4. Bouton micro « maintenir pour parler » : dictée en français, le texte arrive dans la zone de saisie, modifiable
   avant l'envoi. Jamais d'envoi automatique.
5. Autorisations : Claude lit et modifie seul les fichiers du projet ; pour tout le reste (toute commande, y compris
   suppression ou déplacement de fichiers, modification hors projet, web…), une carte **Autoriser une fois / Toujours pour cette conversation / Refuser** s'affiche.
   *Révisé le 30/12/2026 :* la lecture (git, fichiers du projet), les tests et les recherches web passent sans carte
   (réglables) ; les pages web (WebFetch) gardent une carte par défaut ; la carte offre « Toujours pour ce projet » ;
   les actions irréversibles demandent toujours.
6. Historique : liste des conversations passées du projet, reprise d'une conversation.
7. Bouton **Arrêter** pendant que Claude travaille ; toute erreur s'affiche en clair (jamais de « Claude travaille… »
   sans fin).
8. Lancement par un double-clic sur `Mon editeur.bat` (Bureau) qui démarre le serveur et ouvre la page.
9. Interface entièrement en français.

## Non-objectifs (première version)

- Éditer du code à la main (ce n'est pas un éditeur de texte), explorateur de fichiers, terminal intégré, panneau git.
- Plusieurs conversations en parallèle, worktrees.
- Accès depuis un autre appareil ou le réseau ; plusieurs utilisateurs.
- Dictée locale (Whisper) : prévue plus tard, l'emplacement du micro doit permettre de changer de moteur.

## Anti-objectifs (échec même si « ça marche »)

- Serveur joignable depuis le réseau, ou pilotable par un autre site ouvert dans le navigateur.
- Autorisations contournées (`bypassPermissions`, `--dangerously-skip-permissions`).
- Une modification ou une commande faite par Claude qui n'apparaît pas dans le panneau.
- Un message dicté envoyé sans que l'utilisateur l'ait relu.
- Se connecter à Anthropic autrement que par le Claude Code installé (ni identifiants claude.ai lus ou stockés,
  ni jeton intercepté).

## Contraintes

- Windows 11, Node installé, Claude Code natif installé et connecté à l'abonnement claude.ai de l'utilisateur :
  `C:\Users\Utilisateur\AppData\Local\Microsoft\WinGet\Packages\Anthropic.ClaudeCode_Microsoft.Winget.Source_8wekyb3d8bbwe\claude.exe`
  (version 2.1.332). Lancer **`claude.exe` directement, jamais via un shell ni un `.cmd`**.
- **Pas de clé d'API** : l'application fait travailler le binaire Claude Code non modifié avec la connexion de
  l'utilisateur (conditions : https://code.claude.com/docs/en/legal-and-compliance — « Nor does it prevent an end user
  from signing in to the unmodified Claude Code binary with their own Claude subscription »). Ne pas utiliser `--bare`
  (il ignore la connexion abonnement).
- Usage personnel uniquement ; l'application n'est distribuée à personne.
- Code dans son propre dossier `C:\Users\Utilisateur\Documents\Workspace\mon-editeur`, hors de tout autre projet.

## Approches étudiées

| Approche | Pour | Contre |
|---|---|---|
| **A. Sur mesure, pilote le `claude.exe` installé** *(choisie)* | Inclus dans l'abonnement ; local seulement ; voix intégrée ; fait pour lui | Le plus long à construire |
| B. Reprendre CloudCLI (siteboon/claudecodeui) et ajouter la voix | Beaucoup déjà fait | Gros projet AGPL à maintenir, failles critiques en 2026 (CVE-2026-31975, exécution à distance), écoute sur le réseau |
| C. Agent SDK d'Anthropic avec clé d'API | Voie technique la plus propre | Payant à l'usage en plus de l'abonnement |

Choix de l'utilisateur : **A**. Pour la voix, il a choisi **la dictée du navigateur pour commencer** (instantanée,
rien à installer ; la voix part chez Google ou Microsoft), la dictée locale Whisper viendra ensuite.

## Comment (décidé)

### Pilotage de Claude Code
- Un processus `claude.exe` par conversation ouverte, longue durée, dans le dossier du projet :
  `-p --input-format stream-json --output-format stream-json --verbose --include-partial-messages`
  `--permission-mode default --permission-prompt-tool mcp__mon_editeur__autoriser`
  `--allowedTools "Read(//c/<projet>/**)" --allowedTools "Edit(//c/<projet>/**)"` (`Read` seul pour le dossier des pièces jointes)
  `--settings '{"permissions":{"ask":["Edit(//c/<projet>/.claude/**)","Edit(//c/<projet>/.git/**)"]}}'`
  `--mcp-config <config générée>` et `--resume <session_id>` pour reprendre.
  Réf. : https://code.claude.com/docs/en/headless , https://code.claude.com/docs/en/cli-reference
- Messages envoyés sur l'entrée standard, une ligne JSON UTF-8 par message ; images en blocs
  `{type:"image", source:{type:"base64", media_type, data}}` (forme documentée pour le SDK ; **à vérifier en premier**
  sur la CLI brute).
- `session_id` lu dans l'événement `system/init` ; historique lu depuis
  `%USERPROFILE%\.claude\projects\<dossier encodé>\*.jsonl` (titre = premier message, date).
- Modifications : `structuredPatch` / `originalFile` des résultats d'outil Edit/Write pour afficher le diff.

### Autorisations
- Mode `default` (30/12/2026, décision de l'utilisateur) : `acceptEdits` acceptait aussi d'office les commandes de
  fichiers dans le dossier de travail (un `Remove-Item calcul.bak` est passé sans carte). Seules la lecture (`Read`,
  qui couvre Glob/Grep) et la modification (`Edit`, qui couvre Write/MultiEdit/NotebookEdit) **dans le projet**, et
  la seule lecture du **dossier des pièces jointes**, sont pré-autorisées, par règles de chemin absolu (`//c/…/**`,
  voir `docs/notes-cli.md`). Exception : écrire dans `projet/.claude/**` ou `projet/.git/**` (réglages, hooks, qui
  feraient exécuter des commandes plus tard sans carte) passe **toujours** par la carte (règles `ask` passées par
  `--settings`) ; `CLAUDE.md` reste libre.
  **Toute commande** (Bash, PowerShell, y compris suppression ou déplacement), tout accès web et toute modification
  hors projet passent par la carte. Un chemin contenant `, ( ) [ ] { } * ?` ne reçoit pas de règle : la carte demande.
  Les réglages de l'utilisateur s'appliquent toujours : une règle `allow` de ses settings peut laisser passer une
  commande sans carte.
- Un petit serveur MCP (stdio) fourni par l'application expose l'outil `autoriser`. Claude Code l'appelle pour chaque
  action non pré-autorisée ; il relaie la demande à la page et **attend la réponse** de l'utilisateur,
  puis renvoie `{"behavior":"allow"}` ou `{"behavior":"deny","message":…}`.
- « Toujours pour cette conversation » : mémorisé par l'application pour cet outil (et cette commande pour Bash) le
  temps de la conversation.
- **Autorisations souples (30/12/2026, décisions de l'utilisateur : les cartes fatiguent sur un vrai projet ; revue de
  sécurité le même jour).** Le serveur classe chaque demande (`serveur/classement.js`, listes blanches de caractères,
  de programmes et d'options exactes) : **sûre** → sans carte si le réglage de sa catégorie est allumé
  (Personnaliser > Autorisations) : **Lecture** (git en lecture, lister, lire ; allumé), **Lancer les tests** (exécute
  le code du projet ; allumé, mais une carte revient si un script de test a changé dans la conversation),
  **Recherches web** (WebSearch ; allumé), **Pages web** (WebFetch ; **coupé par défaut**, décision du 30/12/2026 :
  carte, « Toujours pour ce projet » par hôte exact, jamais pour un hôte local ou privé). Badge « autorisé
  automatiquement » dans le panneau. **À vérifier** → carte avec **« Toujours pour ce projet »** (commande exacte,
  hôte exact, chemin, ou entrée exacte ; gardée dans `config.json` par projet, retirable dans Personnaliser) ;
  **attention** (destructrice) → carte **toujours**, jamais automatique ni mémorisable. Toute commande git passe par
  FORGE (règles `ask` `Bash(git:*)`, `PowerShell(git:*)`), qui lit `.git/config` et ajoute des options de garde.
  Détail et tableau des entrées : `docs/notes-cli.md` §8 et §8 bis.
- Page fermée ou pas de réponse : la demande reste en attente ; si la conversation est fermée, refus.

### Voix
- API Web Speech du navigateur (`SpeechRecognition`, `lang = "fr-FR"`, résultats intermédiaires affichés), bouton
  maintenir pour parler (et touche clavier équivalente). Page à ouvrir dans **Edge ou Chrome** ; si l'API manque,
  le bouton l'explique et rappelle `Win + H`.
- Le moteur de dictée est derrière une petite interface (démarrer / arrêter / texte reçu) pour brancher Whisper plus
  tard.

### Sécurité
- Le serveur écoute sur **127.0.0.1 uniquement**.
- Un jeton aléatoire généré à chaque lancement, passé dans l'adresse ouverte par le `.bat`, exigé sur chaque requête
  et sur la connexion temps réel ; en-tête `Host` vérifié (`127.0.0.1:<port>` / `localhost:<port>`) contre le
  rebinding DNS ; aucune requête d'une autre origine acceptée.
- Aucun secret stocké ; les pièces jointes non-images vont dans un dossier temporaire de l'application.

### Écran

```
┌──────────────┬───────────────────────────────┬─────────────────────────┐
│ Projet ▾     │ Conversation                  │ Ce que fait Claude      │
│ mon-projet     │                               │ 📄 Lu  cours_service.py  │
│              │ Vous : corrige le bug du quiz │ 🔎 Cherché « tirage »    │
│ Historique   │ Claude : J'ai trouvé…         │ ▶ pytest -k quiz   ✓    │
│ • Bug panier │                               │ ✏️ panier.js             │
│ • Cours PDF  │ ┌ Autoriser cette commande ? ┐│   - ancienne ligne      │
│ + Nouvelle   │ │ git push origin develop    ││   + nouvelle ligne      │
│              │ │ [Une fois][Toujours][Non]  ││                         │
├──────────────┴─┴────────────────────────────┴┴─────────────────────────┤
│ [📎] [🎤 Maintenir pour parler]  Votre message…     [Arrêter] [Envoyer] │
└────────────────────────────────────────────────────────────────────────┘
```

### Précisions (choix du concepteur, à corriger par l'utilisateur s'il le souhaite)
- **Réglages existants conservés** : `claude.exe` garde les réglages de l'utilisateur et du projet (`~\.claude\settings.json`,
  `.claude\settings*.json`, `CLAUDE.md`, hooks, serveurs MCP du projet) — Claude se comporte comme dans le terminal.
  Conséquence : une action **déjà autorisée par ces réglages ne montre pas de carte** ; elle apparaît quand même dans
  le panneau. Ne pas passer `--setting-sources` pour les exclure. « Toujours pour cette conversation » n'écrit
  **jamais** de règle durable.
- **Historique** : toutes les conversations du projet sont listées (terminal, VS Code, application officielle comprises),
  avec un repère pour celles créées par Mon éditeur (liste tenue par l'application). Reprendre une conversation venue
  d'ailleurs affiche un avertissement : « fermez-la dans l'autre programme avant de continuer ». Une même conversation
  n'est jamais ouverte deux fois dans Mon éditeur.
- **Projets** : liste tenue par l'application (fichier de config local), `mon-projet` par défaut ; « Ajouter un projet »
  = chemin d'un dossier existant (saisi ou collé), vérifié par le serveur. Ne jamais déduire les chemins des noms
  encodés de `~\.claude\projects` ; le dossier d'historique se calcule à partir du chemin choisi. « Dans le projet »
  (lectures et modifications acceptées d'office) = ce dossier et ses sous-dossiers (règles `Read`/`Edit` de chemin).
- **Sous-agents** : leurs actions (lectures, commandes, modifications) s'affichent **imbriquées** sous la carte du
  sous-agent quand le flux les fournit (`parent_tool_use_id`) ; si le flux ne les donne pas, la carte du sous-agent
  montre son résumé et le constructeur le signale.
- **Images** : si la CLI refuse les blocs base64 sur l'entrée standard, repli accepté : l'image est enregistrée dans le
  dossier temporaire de l'application et son chemin est cité dans le message (Claude la lit avec son outil Read).

## Laissé au constructeur

- Langage et outils (TypeScript conseillé), framework de la page, découpage des fichiers, transport temps réel
  (WebSocket ou SSE), port.
- Présentation exacte des cartes d'action, couleurs, raccourcis clavier.
- Comment arrêter un tour (requête d'interruption de la CLI si elle existe, sinon arrêt du processus puis reprise
  par `--resume`).
- Tests : au minimum, le décodage des événements stream-json, le relais d'autorisation et le contrôle jeton/Host.
