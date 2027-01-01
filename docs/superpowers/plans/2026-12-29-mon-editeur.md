# Mon éditeur — plan de construction

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Une application locale (serveur Node + page dans Edge/Chrome) pour discuter avec Claude Code, voir ses actions en direct, joindre des images et dicter ses messages.

**Architecture:** Un serveur Node (127.0.0.1, jeton par lancement) lance un `claude.exe` par conversation en mode `-p` stream-json, traduit ses événements en événements d'interface poussés à la page par WebSocket, et relaie les demandes d'autorisation via un mini serveur MCP stdio (`--permission-prompt-tool`). La page est en JavaScript sans framework ni étape de build.

**Tech Stack:** Node 22 (installé : v22.23.5), JavaScript ESM avec `// @ts-check`, une seule dépendance d'exécution `ws`, tests `node --test`. Page : HTML/CSS/JS modules, API Web Speech.

**Spec:** `docs/superpowers/specs/2026-12-29-mon-editeur-design.md`

## Global Constraints

- Racine : `C:\Users\Utilisateur\Documents\Workspace\mon-editeur` (dépôt git à part, jamais dans `mon-projet`).
- `claude.exe` : `C:\Users\Utilisateur\AppData\Local\Microsoft\WinGet\Packages\Anthropic.ClaudeCode_Microsoft.Winget.Source_8wekyb3d8bbwe\claude.exe` (2.1.332), surchargeable par la variable `MON_EDITEUR_CLAUDE`. Lancé par `child_process.spawn` **sans shell**, jamais un `.cmd`.
- Arguments fixes : `-p --input-format stream-json --output-format stream-json --verbose --include-partial-messages --permission-mode acceptEdits --permission-prompt-tool mcp__mon_editeur__autoriser --mcp-config <fichier généré>` (+ `--resume <id>`). Jamais `--bare`, `bypassPermissions`, `--dangerously-skip-permissions`, `--setting-sources`.
- Écoute **127.0.0.1** seulement ; jeton aléatoire (32 octets hex) exigé partout ; `Host` ∈ {`127.0.0.1:<port>`, `localhost:<port>`} ; WebSocket refusé si `Origin` ≠ `http://127.0.0.1:<port>` ou `http://localhost:<port>`.
- Données de l'application : `%APPDATA%\mon-editeur\` (`config.json`, `sessions.json`, `pieces\`).
- Projet par défaut : `C:\Users\Utilisateur\Documents\Workspace\mon-projet`.
- Interface et messages d'erreur **en français**. Message dicté jamais envoyé automatiquement.
- « Toujours pour cette conversation » : en mémoire seulement, jamais écrit sur disque ni dans les réglages Claude.
- UTF-8 partout (stdin/stdout de `claude.exe`, fichiers, réponses HTTP).

## Review Focus

1. `claude.exe` absent, non connecté ou qui plante en cours de tour → la page affiche l'erreur (texte de stderr) et la conversation peut être relancée ; jamais de « Claude travaille… » infini. *(test : Task 4 `processus-mort`)*
2. Page rechargée ou deuxième onglet pendant un tour → l'état revient (messages du tour, autorisation en attente) et une autorisation ne se répond qu'une fois. *(test : Task 6 `reconnexion-rejoue-etat`, `autorisation-repondue-une-fois`)*
3. Sortie énorme (commande qui imprime des Mo, gros fichier écrit) → affichage tronqué avec « … (N lignes masquées) », la page ne gèle pas. *(test : Task 3 `tronque-sortie-longue`)*
4. Accents et espaces dans les chemins et les messages (`Mes Documents`, « éàç ») → aller-retour intact. *(test : Task 2 `encode-chemin-accents`, Task 4 `utf8-aller-retour`)*
5. Ligne stream-json coupée en deux morceaux ou ligne non JSON (avertissement imprimé par la CLI) → ignorée proprement sans casser le flux. *(test : Task 3 `ligne-invalide-ignoree`, Task 4 `ligne-coupee`)*

---

## Structure des fichiers

```
mon-editeur/
  package.json              scripts: start, test ; dépendance ws
  Mon editeur.bat           lance le serveur (copié sur le Bureau, Task 10)
  serveur/
    index.js                démarrage : port libre, jeton, http + ws, ouvre le navigateur
    securite.js             jeton, contrôle Host/Origin/jeton
    config.js               projets et sessions de l'app (%APPDATA%)
    historique.js           encodage du chemin → ~/.claude/projects, liste des sessions
    evenements.js           ligne stream-json → événements d'interface
    processus-claude.js     un claude.exe : lancer, écrire, lire, arrêter
    autorisations.js        demandes en attente + règles « toujours » par conversation
    mcp-autoriser.js        serveur MCP stdio lancé par claude.exe, relaie au serveur
    pieces-jointes.js       images → blocs ; autres fichiers → dossier pieces\
    conversations.js        ouvre/ferme les conversations, diffuse aux onglets
  page/
    index.html  style.css  app.js  conversation.js  activite.js  diff.js
    autorisation.js  barre-laterale.js  pieces.js  micro.js
  tests/
    *.test.js  fixtures/*.jsonl  faux-claude.js
  docs/notes-cli.md         résultats de la Task 0
```

---

### Task 0: Vérifier le comportement réel de la CLI (spike jetable)

**Files:**
- Create: `docs/notes-cli.md`, `tests/fixtures/*.jsonl` (sorties réelles enregistrées)
- Script jetable dans le dossier temporaire (non commité)

**Interfaces:**
- Produces: `docs/notes-cli.md` répondant aux 6 questions ; fixtures `texte-simple.jsonl`, `lecture-et-edition.jsonl`, `commande-autorisee.jsonl`, `sous-agent.jsonl`, `image.jsonl`, `erreur.jsonl`.

- [ ] **Step 1:** `git init` dans la racine, `.gitignore` (`node_modules/`), premier commit avec `docs/`.
- [ ] **Step 2:** Dans un dossier de test jetable (copie vide, jamais `mon-projet`), lancer `claude.exe` avec les arguments fixes sauf `--permission-prompt-tool`, envoyer sur stdin `{"type":"user","message":{"role":"user","content":[{"type":"text","text":"Dis bonjour"}]},"parent_tool_use_id":null}` + `\n`, enregistrer stdout. Noter : forme de `system/init` (`session_id`), `stream_event`/`text_delta`, `assistant`, `result`. Le processus attend-il un 2ᵉ message sur stdin (multi-tours) ?
- [ ] **Step 3:** Même chose avec un bloc image base64 (petit PNG). Accepté ? Sinon noter l'erreur → repli « chemin cité » de la spec.
- [ ] **Step 4:** Demander « crée a.txt puis remplace son contenu ». Noter où apparaissent `structuredPatch` / `originalFile` (message `user` → `tool_use_result` ?).
- [ ] **Step 5:** Brancher un MCP stdio minimal (Task 5 en brouillon) en `--permission-prompt-tool`, demander `ls` : noter les arguments reçus par l'outil (`tool_name`, `input`, `tool_use_id`) et vérifier que `{"behavior":"allow","updatedInput":<input>}` / `deny` fonctionnent. Noter le comportement de `--permission-prompts host`.
- [ ] **Step 6:** Demander une tâche avec un sous-agent : les actions du sous-agent arrivent-elles dans le flux avec `parent_tool_use_id` ?
- [ ] **Step 7:** Arrêt : tuer le processus en plein tour, relancer avec `--resume <id>`, vérifier que la conversation continue. Noter aussi le comportement d'un `claude.exe` introuvable / non connecté (stderr, code de sortie).
- [ ] **Step 8:** Écrire `docs/notes-cli.md` (une section par question, extrait réel) ; ranger les sorties nettoyées en fixtures ; commit `docs: comportement réel de la CLI stream-json`.

> Si une réponse contredit la spec (ex. images refusées, pas de `parent_tool_use_id`), appliquer le repli prévu par la spec et le signaler à l'utilisateur avant la Task 3.

### Task 1: Socle et sécurité

**Files:**
- Create: `package.json`, `serveur/securite.js`, `tests/securite.test.js`

**Interfaces:**
- Produces:
  - `creerJeton(): string` (64 caractères hex)
  - `hoteAutorise(host: string|undefined, port: number): boolean`
  - `origineAutorisee(origin: string|undefined, port: number): boolean`
  - `jetonValide(recu: string|undefined, attendu: string): boolean` (comparaison à temps constant, `crypto.timingSafeEqual`)

- [ ] **Step 1: Tests**
  - `creerJeton()` → `/^[0-9a-f]{64}$/`, deux appels différents.
  - `hoteAutorise('127.0.0.1:4317',4317)` et `('localhost:4317',4317)` → true ; `('evil.com:4317',4317)`, `('127.0.0.1:80',4317)`, `(undefined,4317)` → false.
  - `origineAutorisee('http://localhost:4317',4317)` → true ; `('http://evil.com',4317)`, `(undefined,4317)` → false.
  - `jetonValide('abc','abc')` → true ; `('abd','abc')`, `(undefined,'abc')`, `('ab','abc')` → false (sans exception).
- [ ] **Step 2:** `npm test` → échec (module absent).
- [ ] **Step 3:** `package.json` (`"type":"module"`, scripts `start: node serveur/index.js`, `test: node --test tests/`, dépendance `ws`), `npm install`, implémenter `securite.js`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: socle et contrôles de sécurité`.

### Task 2: Projets, sessions de l'app et historique

**Files:**
- Create: `serveur/config.js`, `serveur/historique.js`, `tests/config.test.js`, `tests/historique.test.js`

**Interfaces:**
- Produces:
  - `dossierDonnees(): string` → `%APPDATA%\mon-editeur` (variable `MON_EDITEUR_DONNEES` pour les tests)
  - `lireProjets(): Promise<string[]>` (défaut `[CHEMIN_PROJET_DEFAUT]`), `ajouterProjet(chemin: string): Promise<string[]>` (refuse un chemin inexistant ou non-dossier : `Error('Dossier introuvable')`, dédoublonne sans casse)
  - `marquerSessionApp(sessionId: string): Promise<void>`, `sessionsApp(): Promise<Set<string>>`
  - `encoderChemin(chemin: string): string` — chaque caractère non `[A-Za-z0-9]` → `-`
  - `dossierHistorique(projet: string): string` → `%USERPROFILE%\.claude\projects\<encoderChemin(projet)>` (variable `MON_EDITEUR_CLAUDE_HOME` pour les tests)
  - `listerSessions(projet: string): Promise<{id: string, titre: string, date: string, depuisApp: boolean}[]>` — un `.jsonl` = une session, `id` = nom sans extension, `titre` = 60 premiers caractères du premier message utilisateur texte (sinon « Sans titre »), `date` = mtime ISO, tri du plus récent ; fichier illisible ignoré.

- [ ] **Step 1: Tests**
  - `encoderChemin('C:\\Users\\Utilisateur\\Documents\\Workspace\\mon-projet')` → `'C--Users-Utilisateur-Documents-Workspace-mon-projet'`.
  - `encode-chemin-accents` : `encoderChemin('C:\\Mes Documents\\été')` → `'C--Mes-Documents----'` (à confirmer par la Task 0 ; ajuster l'attendu à ce que Claude Code produit réellement).
  - `ajouterProjet` sur un dossier temporaire existant → présent ; deux fois (casse différente) → une seule entrée ; chemin inexistant → rejet « Dossier introuvable ».
  - `listerSessions` sur un dossier de fixtures (2 `.jsonl` + 1 fichier corrompu) → 2 entrées, titres corrects, la plus récente d'abord, `depuisApp` vrai pour celle marquée.
- [ ] **Step 2:** `npm test` → échec.
- [ ] **Step 3:** Implémenter.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: projets et historique des conversations`.

### Task 3: Traduction des événements stream-json

**Files:**
- Create: `serveur/evenements.js`, `tests/evenements.test.js` (utilise `tests/fixtures/`)

**Interfaces:**
- Produces: `traduire(ligne: string): EvenementUI[]`, avec `EvenementUI` =
  - `{type:'init', sessionId}`
  - `{type:'texte', delta}` (morceau de réponse en cours) / `{type:'message', texte}` (message assistant complet)
  - `{type:'outil', id, parent: string|null, nom, resume, entree}` — `resume` lisible en français : « Lu fichier.py », « Commande : pytest », « Modifié panier.py », « Cherché « x » », « Sous-agent : <description> », sinon le nom de l'outil
  - `{type:'resultat-outil', id, parent, ok: boolean, sortie: string, diff: DiffUI|null}` ; `DiffUI = {fichier, lignes: {genre:'+'|'-'|' ', texte}[]}` construit depuis `structuredPatch` (ou `old_string`/`new_string` en repli)
  - `{type:'fin', ok, cout?: number, erreur?: string}` (message `result`)
  - `[]` pour toute ligne vide, non JSON ou de type inconnu
- Constante : `SORTIE_MAX_LIGNES = 200` ; au-delà, `sortie` garde les 200 premières lignes + `… (N lignes masquées)` ; même règle pour `diff.lignes`.

- [ ] **Step 1: Tests** (sur les fixtures de la Task 0)
  - `texte-simple.jsonl` → contient `init` avec le `sessionId` de la fixture, au moins un `texte`, un `fin` `ok: true`.
  - `lecture-et-edition.jsonl` → un `outil` « Lu … », un `resultat-outil` avec `diff.fichier` = `a.txt` et au moins une ligne `-` et une `+`.
  - `sous-agent.jsonl` → les outils internes ont `parent` = id de l'outil sous-agent (ou, si la Task 0 a montré l'absence, le test vérifie la carte résumé).
  - `tronque-sortie-longue` : résultat d'outil de 5 000 lignes → 201 lignes, la dernière `… (4800 lignes masquées)`.
  - `ligne-invalide-ignoree` : `traduire('')`, `traduire('Warning: x')`, `traduire('{"type":"inconnu"}')` → `[]`.
- [ ] **Step 2:** `npm test` → échec.
- [ ] **Step 3:** Implémenter `traduire`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: traduction des événements de Claude Code`.

### Task 4: Processus claude.exe

**Files:**
- Create: `serveur/processus-claude.js`, `tests/faux-claude.js`, `tests/processus-claude.test.js`

**Interfaces:**
- Consumes: `traduire` (Task 3).
- Produces: `class ProcessusClaude extends EventEmitter`
  - `constructor({executable: string, projet: string, sessionId?: string, mcpConfig: string})`
  - `demarrer(): void` — `spawn(executable, args, {cwd: projet, shell: false, windowsHide: true})`, stdout lu ligne par ligne (tampon pour lignes coupées), chaque ligne → `traduire` → `emit('evenement', e)` ; stderr accumulé (8 Ko max)
  - `envoyer(contenu: BlocContenu[]): void` — écrit `{"type":"user","message":{"role":"user","content":contenu},"parent_tool_use_id":null}\n` en UTF-8 ; `occupe` passe à `true` jusqu'à l'événement `fin`
  - `arreter(): Promise<void>` — tue le processus (`taskkill /pid <pid> /T /F` sous Windows), puis `emit('arrete')`
  - `emit('mort', {code, stderr})` si le processus sort sans `arreter()` ; si un tour était en cours, émet aussi `{type:'fin', ok:false, erreur: <stderr ou « Claude Code s'est arrêté (code N) »>}`
  - propriétés `sessionId` (depuis `init`), `occupe: boolean`
- `tests/faux-claude.js` : script Node qui rejoue une fixture sur stdout à chaque ligne reçue sur stdin ; options d'environnement pour sortir avec un code d'erreur, écrire sur stderr, couper une ligne en deux écritures, renvoyer l'entrée reçue.

- [ ] **Step 1: Tests** (avec `executable = process.execPath` et `faux-claude.js` en premier argument — prévoir `argsAvant` dans le constructeur pour ce cas)
  - envoi d'un message → reçoit `init` puis `fin` ; `sessionId` renseigné ; `occupe` vrai puis faux.
  - `ligne-coupee` : une ligne JSON écrite en deux morceaux → un seul événement correct.
  - `utf8-aller-retour` : message « éàç 你好 » renvoyé intact.
  - `processus-mort` : faux-claude sort code 1 avec stderr « Not logged in » pendant un tour → événement `fin` `ok:false` dont `erreur` contient « Not logged in », puis `mort`.
  - `arreter()` → processus terminé, `arrete` émis, aucun `mort`.
- [ ] **Step 2:** `npm test` → échec.
- [ ] **Step 3:** Implémenter.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: pilotage d'un processus claude.exe`.

### Task 5: Autorisations et serveur MCP

**Files:**
- Create: `serveur/autorisations.js`, `serveur/mcp-autoriser.js`, `tests/autorisations.test.js`, `tests/mcp-autoriser.test.js`

**Interfaces:**
- Produces:
  - `class Autorisations extends EventEmitter` (une par conversation)
    - `demander({outil: string, entree: object, idOutil?: string}): Promise<{behavior:'allow', updatedInput: object} | {behavior:'deny', message: string}>` — si une règle « toujours » couvre la demande, résout `allow` aussitôt ; sinon crée `{id, outil, entree, resume}` en attente et `emit('demande', d)`
    - `repondre(id: string, choix: 'une-fois'|'toujours'|'non'): boolean` — `false` si déjà répondue ou inconnue ; `non` → message « Refusé par l'utilisateur »
    - `enAttente(): Demande[]` ; `toutRefuser(): void` (fermeture de la conversation : message « Conversation fermée »)
    - Règle « toujours » : clé = nom de l'outil ; pour `Bash`, clé = `Bash:` + la commande exacte
  - `mcp-autoriser.js` : exécutable `node serveur/mcp-autoriser.js` ; lit `MON_EDITEUR_URL` (ex. `http://127.0.0.1:4317`), `MON_EDITEUR_JETON`, `MON_EDITEUR_CONVERSATION` ; JSON-RPC 2.0 ligne par ligne sur stdio : `initialize` (protocolVersion renvoyée = celle reçue, `capabilities.tools`), `notifications/initialized` (ignorée), `tools/list` (un outil `autoriser`, schéma `{tool_name: string, input: object, tool_use_id?: string}`), `tools/call` → `POST {URL}/interne/autoriser` (`Authorization: Bearer <jeton>`, corps `{conversation, outil, entree, idOutil}`, **sans délai d'expiration**) → répond `{content:[{type:'text', text: JSON.stringify(decision)}]}` sans `structuredContent` ; erreur réseau → décision `deny` « Mon éditeur injoignable ».
  - `ecrireConfigMcp(dossier: string, env: {url, jeton, conversation}): Promise<string>` (dans `autorisations.js`) — écrit `{"mcpServers":{"mon_editeur":{"command": process.execPath, "args":[<chemin absolu mcp-autoriser.js>], "env": env}}}` et renvoie son chemin.

- [ ] **Step 1: Tests**
  - `demander` puis `repondre(id,'une-fois')` → `allow` avec `updatedInput` = entrée ; nouvelle demande identique → de nouveau en attente.
  - `repondre(id,'toujours')` sur `Bash {command:'ls'}` → demande suivante `ls` résolue sans `demande` émise ; `Bash {command:'rm x'}` → en attente.
  - `autorisation-repondue-une-fois` : deux `repondre` sur le même id → `true` puis `false`, promesse résolue une seule fois.
  - `toutRefuser()` → promesses en attente résolues `deny` « Conversation fermée ».
  - MCP : lancer `mcp-autoriser.js` contre un petit serveur HTTP de test ; `initialize` → réponse avec `capabilities.tools` ; `tools/list` → outil `autoriser` ; `tools/call` → le serveur de test reçoit le bon jeton et le bon corps, et la réponse MCP contient le texte JSON de la décision ; serveur de test arrêté → `deny` « Mon éditeur injoignable ».
- [ ] **Step 2:** `npm test` → échec.
- [ ] **Step 3:** Implémenter.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Vérification réelle : refaire le Step 5 de la Task 0 avec ce `mcp-autoriser.js` (serveur de test répondant `allow`) ; noter le résultat dans `docs/notes-cli.md`.
- [ ] **Step 6:** Commit `feat: relais des autorisations par MCP`.

### Task 6: Serveur, conversations et WebSocket

**Files:**
- Create: `serveur/pieces-jointes.js` (squelette utilisé ici, complété Task 8), `serveur/conversations.js`, `serveur/index.js`, `tests/serveur.test.js`

**Interfaces:**
- Consumes: Tasks 1–5.
- Produces:
  - `demarrerServeur({port?: number, executable?: string, argsAvant?: string[], ouvrirNavigateur?: boolean}): Promise<{port, jeton, url, fermer(): Promise<void>}>` — `url` = `http://127.0.0.1:<port>/?jeton=<jeton>` ; port 4317, sinon le suivant libre.
  - HTTP (tous exigent Host valide + jeton en `?jeton=` ou `Authorization: Bearer`) : `GET /` et fichiers de `page/` (le jeton de la page est lu dans l'URL par `app.js`) ; `GET /api/projets` ; `POST /api/projets {chemin}` ; `GET /api/sessions?projet=` ; `POST /interne/autoriser` (réservé au MCP). Réponses d'erreur `{erreur: string}` en français.
  - WebSocket `/ws?jeton=` (Origin vérifiée). Messages page → serveur : `{type:'ouvrir', projet, sessionId?}`, `{type:'envoyer', conversation, texte, pieces: PieceJointe[]}`, `{type:'arreter', conversation}`, `{type:'autoriser', conversation, id, choix}`, `{type:'fermer', conversation}`. Serveur → page : `{type:'ouverte', conversation, projet, sessionId, depuisAilleurs: boolean, etat}`, `{type:'evenement', conversation, evenement: EvenementUI}`, `{type:'demande', conversation, demande}`, `{type:'demande-close', conversation, id}`, `{type:'erreur', conversation?, message}`.
  - `conversation` = identifiant interne (UUID) ; une session déjà ouverte → on renvoie la même conversation (jamais deux processus pour une session) ; `etat` = `{evenements: EvenementUI[] du tour en cours et des tours de cette ouverture, demandes: en attente, occupe}` pour la reconnexion.
  - `depuisAilleurs` = session reprise qui n'est pas dans `sessionsApp()`.
  - Arrêter = `ProcessusClaude.arreter()` puis relance avec `--resume <sessionId>` au prochain envoi.

- [ ] **Step 1: Tests** (faux-claude, `ouvrirNavigateur:false`)
  - requête sans jeton → 401 ; `Host: evil.com` → 403 ; WebSocket avec `Origin: http://evil.com` → refusé.
  - `ouvrir` + `envoyer` → la page reçoit `ouverte`, des `evenement` puis un `fin` ; la session est marquée « depuis l'app ».
  - `reconnexion-rejoue-etat` : 2ᵉ client WebSocket qui `ouvre` la même session → même `conversation`, `etat.evenements` non vide, un seul processus lancé.
  - `POST /interne/autoriser` → les deux clients reçoivent `demande` ; le client 1 répond → la requête HTTP reçoit `allow`, les deux clients reçoivent `demande-close` ; réponse du client 2 ignorée.
  - `POST /api/projets` chemin inexistant → 400 `{erreur:'Dossier introuvable'}`.
- [ ] **Step 2:** `npm test` → échec.
- [ ] **Step 3:** Implémenter ; `index.js` appelle `demarrerServeur({ouvrirNavigateur:true})` et ouvre l'URL par `explorer.exe "<url>"` (ou `start` équivalent sans shell utilisateur).
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `feat: serveur local, conversations et temps réel`.

### Task 7: La page — conversation, activité, autorisations, historique

**Files:**
- Create: `page/index.html`, `page/style.css`, `page/app.js`, `page/conversation.js`, `page/activite.js`, `page/diff.js`, `page/autorisation.js`, `page/barre-laterale.js`, `tests/page-diff.test.js`

**Interfaces:**
- Consumes: protocole WebSocket et API HTTP de la Task 6, `EvenementUI` de la Task 3.
- Produces: `rendreDiff(diff: DiffUI): string` (HTML échappé, une ligne par `<div class="ligne plus|moins|egal">`) dans `page/diff.js`, importable par Node pour le test ; `echapper(texte: string): string`.

Disposition (spec, section « Écran ») : barre latérale (projets ▾, historique avec repère « Mon éditeur » / « ailleurs », « + Nouvelle »), conversation au centre (texte en continu, cartes d'autorisation dans le fil), panneau « Ce que fait Claude » à droite (une carte par `outil`, repliable, sortie et diff dans le `resultat-outil`, sous-actions imbriquées sous leur `parent`), barre du bas (📎, 🎤, zone de saisie, Arrêter visible seulement si `occupe`, Envoyer ; Entrée envoie, Maj+Entrée = nouvelle ligne). Avertissement à l'ouverture si `depuisAilleurs` : « Cette conversation vient d'un autre programme. Fermez-la là-bas avant de continuer. » Connexion perdue → bandeau « Connexion au serveur perdue — relancez Mon éditeur » et tentatives de reconnexion toutes les 3 s.

- [ ] **Step 1: Test** `rendreDiff({fichier:'a.py', lignes:[{genre:'-',texte:'<b>x'},{genre:'+',texte:'y'}]})` contient `class="ligne moins"`, `&lt;b&gt;x`, `class="ligne plus"`, et aucun `<b>`.
- [ ] **Step 2:** `npm test` → échec.
- [ ] **Step 3:** Implémenter la page. Tout texte venu de Claude passe par `echapper` (jamais `innerHTML` brut) ; la réponse de Claude est affichée en texte préformaté (pas de rendu Markdown dans cette version).
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Vérification manuelle avec le vrai Claude** sur un dossier jetable : `npm start` ; poser une question → texte en continu ; demander de créer puis modifier un fichier → carte « Modifié » avec diff coloré ; demander `dir` → carte d'autorisation, « Une fois » → la commande passe ; « Non » → Claude dit qu'il a été refusé ; Arrêter en plein tour → arrêt, puis un nouveau message continue la même conversation ; recharger la page en plein tour → l'état revient ; l'historique liste la conversation.
- [ ] **Step 6:** Commit `feat: interface de conversation et d'activité`.

### Task 8: Images et fichiers joints

**Files:**
- Modify: `serveur/pieces-jointes.js`, `page/app.js`
- Create: `page/pieces.js`, `tests/pieces-jointes.test.js`

**Interfaces:**
- Produces:
  - Page → serveur : `PieceJointe = {nom: string, type: string, donnees: string /* base64 */}` ; images acceptées `image/png|jpeg|gif|webp`, 5 Mo max par image, 10 pièces max par message (refus affiché dans la page avant l'envoi).
  - `construireContenu(texte: string, pieces: PieceJointe[], mode: 'base64'|'chemin'): Promise<BlocContenu[]>` — images en blocs `{type:'image', source:{type:'base64', media_type, data}}` si `mode='base64'` (choisi d'après `docs/notes-cli.md`), sinon enregistrées dans `pieces\` ; autres fichiers toujours enregistrés dans `%APPDATA%\mon-editeur\pieces\<uuid>-<nom nettoyé>` et cités en fin de texte : « Fichiers joints : <chemins> ». Le bloc texte vient en premier.
  - Nom nettoyé : caractères `<>:"/\|?*` et contrôles retirés, 100 caractères max.
- Page : trombone (sélecteur), glisser-déposer sur toute la fenêtre, coller une image (Ctrl+V) ; vignettes retirables au-dessus de la zone de saisie.

- [ ] **Step 1: Tests**
  - image PNG en mode `base64` → `[texte, image]` avec `media_type:'image/png'`.
  - même image en mode `chemin` → fichier écrit dans `pieces\`, son chemin cité dans le texte.
  - fichier `rap<port>.pdf` → nom nettoyé `rapport.pdf`, chemin cité.
  - image de 6 Mo ou 11 pièces → rejet `Error` au message français.
- [ ] **Step 2:** `npm test` → échec.
- [ ] **Step 3:** Implémenter.
- [ ] **Step 4:** `npm test` → PASS ; vérification manuelle : coller une capture d'écran et demander « que vois-tu ? » → Claude la décrit.
- [ ] **Step 5:** Commit `feat: images et fichiers joints`.

### Task 9: Dictée vocale

**Files:**
- Create: `page/micro.js`
- Modify: `page/app.js`, `page/index.html`

**Interfaces:**
- Produces (interface de moteur, pour brancher Whisper plus tard) : `creerDictee({lang:'fr-FR', surTexte(provisoire: string, definitif: string): void, surErreur(message: string): void}): {disponible: boolean, demarrer(): void, arreter(): void}` — moteur actuel : `window.SpeechRecognition || window.webkitSpeechRecognition`, `continuous = true`, `interimResults = true`.
- Comportement : bouton 🎤 maintenu (souris ou doigt) **ou** touche `Ctrl+Espace` maintenue → écoute ; le texte provisoire s'affiche en gris dans la zone de saisie, le définitif s'ajoute au texte existant ; au relâchement, arrêt ; **jamais d'envoi**. Indisponible → bouton grisé, info-bulle « Dictée indisponible dans ce navigateur : ouvrez Mon éditeur dans Edge ou Chrome, ou utilisez Win + H ». Micro refusé → « Autorisez le micro pour cette page (icône à gauche de l'adresse) ».

- [ ] **Step 1:** Implémenter `micro.js` et le branchement (pas de test automatisé : API du navigateur).
- [ ] **Step 2: Vérification manuelle** dans Edge puis Chrome : maintenir, dire « lance les tests pytest du dossier backend », relâcher → texte dans la zone, rien n'est envoyé ; corriger puis Envoyer.
- [ ] **Step 3:** Commit `feat: dictée vocale`.

### Task 10: Lanceur et mise en service

**Files:**
- Create: `Mon editeur.bat`, `README.md`

**Interfaces:**
- `Mon editeur.bat` : `cd /d "%~dp0"` puis `node serveur\index.js` ; si Node manque, message français et `pause`.
- Copie sur le Bureau : un raccourci `.lnk` « Mon éditeur » vers le `.bat` (créé par PowerShell `WScript.Shell`), pas une copie du `.bat` (sinon `%~dp0` pointe le Bureau).

- [ ] **Step 1:** Écrire le `.bat` et `README.md` (lancer, ajouter un projet, dicter, limites : dictée par Google/Microsoft, Whisper prévu).
- [ ] **Step 2:** Créer le raccourci sur le Bureau.
- [ ] **Step 3: Vérification de bout en bout** : double-clic → la page s'ouvre dans le navigateur par défaut ; sur `mon-projet`, demander « résume le README » (lecture seule) ; vérifier l'activité, une autorisation, l'historique, une image, la dictée ; `npm test` → tout PASS.
- [ ] **Step 4:** Commit `feat: lanceur Mon éditeur`.
