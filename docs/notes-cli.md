# Notes CLI — comportement réel de `claude.exe` 2.1.332 en `-p` stream-json

Mesuré le 29/12/2026 sur Windows, avec les arguments fixes du plan
(`-p --input-format stream-json --output-format stream-json --verbose
--include-partial-messages --permission-mode acceptEdits`, + `--permission-prompt-tool`
et `--mcp-config` pour le test d'autorisation). Les sorties nettoyées sont dans
`tests/fixtures/*.jsonl` (init réduit à 3 entrées par liste, signatures de
`thinking` remplacées par `SIGNATURE`). Les essais ont été faits dans un dossier
temporaire jetable, jamais dans `mon-projet`.

Verdict : **aucune contradiction avec la spec**. Images acceptées, `parent_tool_use_id`
présent, outil d'autorisation appelé, plusieurs tours sur un même processus.

Conventions de lecture : chaque ligne de stdout est un objet JSON terminé par `\n`.
Types vus : `system` (`init`, `status`, `task_started`, `task_progress`,
`task_updated`, `task_notification`), `stream_event`, `assistant`, `user`,
`rate_limit_event`, `result`. Un parseur doit **ignorer** tout type/sous-type inconnu.

---

## 1. Forme du flux pour un tour simple (fixture `texte-simple.jsonl`)

Message envoyé sur stdin (une ligne, UTF-8) :

```json
{"type":"user","message":{"role":"user","content":[{"type":"text","text":"Dis bonjour"}]},"parent_tool_use_id":null}
```

Ordre des lignes reçues :

```
system/init → system/status("requesting") → stream_event(message_start)
→ stream_event(content_block_start) → N × stream_event(content_block_delta)
→ assistant (message complet du bloc) → stream_event(content_block_stop)
→ stream_event(message_delta, stop_reason:"end_turn") → stream_event(message_stop)
→ rate_limit_event → result
```

`system/init` (extrait, champs utiles) :

```json
{"type":"system","subtype":"init","cwd":"C:\\Users\\UTILIS~1\\...\\plain","session_id":"b21a4dee-00d5-45a5-a31b-b90afa389307","tools":["Task","Bash",...],"mcp_servers":[{"name":"mon_editeur","status":"connected","source":"dynamic"}],"model":"claude-opus-5-5","permissionMode":"acceptEdits","claude_code_version":"2.1.332", ...}
```

- `session_id` (UUID) est sur **toutes** les lignes (init, stream_event, assistant, user, result).
- `cwd` est renvoyé tel que fourni au spawn (un chemin court 8.3 reste court — voir §6).
- `mcp_servers[].status` : `connected` pour notre serveur ; les connecteurs claude.ai
  apparaissent aussi (`pending`, `needs-auth`) — bruit à ignorer.

Texte progressif (un `text_delta` par ligne, `index` = rang du bloc) :

```json
{"type":"stream_event","event":{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Bonjour ! "}},"session_id":"b21a…","parent_tool_use_id":null,"uuid":"73c0…","api_message_id":"msg_011Ci…"}
```

Les blocs `thinking` donnent `delta.type:"thinking_delta"` avec `thinking:""` (vide, avec
`estimated_tokens`) ; l'`assistant` correspondant contient `{"type":"thinking","thinking":"","signature":"…"}`
— à masquer ou afficher « réfléchit… ».

`assistant` (message complet, **un message par bloc de contenu**, pas un message agrégé) :

```json
{"type":"assistant","message":{"model":"claude-opus-5-5","id":"msg_…","role":"assistant","content":[{"type":"text","text":"Bonjour ! 👋 Je suis là pour vous aider. Qu'est-ce que je peux faire pour vous ?"}],"stop_reason":null,...},"parent_tool_use_id":null,"session_id":"b21a…","uuid":"…"}
```

(`stop_reason` y est `null` ; la vraie fin est dans `stream_event/message_delta` et dans `result`.)

`result` (fin du tour) :

```json
{"type":"result","subtype":"success","is_error":false,"result":"Bonjour ! 👋 Je suis là…","stop_reason":"end_turn","session_id":"b21a…","num_turns":1,"duration_ms":3333,"duration_api_ms":2680,"total_cost_usd":0.128,"permission_denials":[],"usage":{…},"terminal_reason":"completed", ...}
```

### Multi-tours sur un même processus (fixture `multi-tours.jsonl`) — OUI

Le processus **reste vivant après `result`** et attend la ligne suivante sur stdin
(sans fermeture de stdin, il ne s'arrête jamais : il a fallu le tuer par SIGTERM).
Deux messages écrits à 12 s d'intervalle : le second a bien la mémoire du premier
(« BANANE »), même `session_id`. À **chaque tour** le flux recommence par un nouveau
`system/init` + `system/status`, puis se termine par un `result`. Le début d'un tour
= `system/init`, la fin = `result`.

Fermer stdin (`p.stdin.end()`) : le tour en cours finit normalement puis le processus
sort avec **code 0**. Écrire le message puis fermer stdin immédiatement fonctionne
aussi (le message est traité).

---

## 2. Images (fixture `image.jsonl`) — acceptées

Bloc envoyé (PNG 16×16 rouge, base64) :

```json
{"type":"user","message":{"role":"user","content":[{"type":"image","source":{"type":"base64","media_type":"image/png","data":"iVBORw0KGgo…"}},{"type":"text","text":"Quelle est la couleur de cette image ? Un mot."}]},"parent_tool_use_id":null}
```

Réponse : `assistant` → `[{"type":"text","text":"Rouge"}]`, `result` `success`. Aucun avertissement
sur stderr. Le repli « chemin cité » de la spec n'est **pas nécessaire** pour les images
(il reste utile pour les fichiers non image).

---

## 3. Modification de fichier : où sont `structuredPatch` / `originalFile` (fixture `lecture-et-edition.jsonl`)

Le résultat enrichi est dans le message **`user`** qui suit le `tool_use`, champ **`tool_use_result`**
(au même niveau que `message`), le `message.content` n'ayant qu'un `tool_result` en texte.
Un `tool_use` arrive dans un `assistant` (`content:[{"type":"tool_use","id","name","input"}]`,
et `input` y est complet ; en `stream_event` il est transmis en `input_json_delta` /
`partial_json` morceaux).

`Write` (création) :

```json
{"type":"user","message":{"role":"user","content":[{"tool_use_id":"toolu_01Vw…","type":"tool_result","content":"File created successfully at: C:\\…\\a.txt (file state is current…)"}]},"parent_tool_use_id":null,"tool_use_result":{"type":"create","filePath":"C:\\…\\a.txt","content":"un\ndeux","structuredPatch":[],"originalFile":null,"userModified":false},"tool_result_meta":[{"id":"toolu_01Vw…","permission_decision":{"decision":"accept","source":"config","reason_type":"mode"}}]}
```

→ pour une **création**, `structuredPatch` est `[]` et `originalFile` `null` : le diff doit être
fabriqué à partir de `content` (tout en ajouts).

`Edit` :

```json
{"type":"assistant", … "content":[{"type":"tool_use","id":"toolu_0147…","name":"Edit","input":{"replace_all":false,"file_path":"C:\\…\\a.txt","old_string":"deux","new_string":"trois"}}] …}
{"type":"user", … "tool_use_result":{"filePath":"C:\\…\\a.txt","oldString":"deux","newString":"trois","originalFile":"un\ndeux","structuredPatch":[{"oldStart":1,"oldLines":2,"newStart":1,"newLines":2,"lines":[" un","-deux","\\ No newline at end of file","+trois","\\ No newline at end of file"]}],"userModified":false,"replaceAll":false}}
```

`structuredPatch[].lines` : préfixe ` ` contexte, `-` retrait, `+` ajout ; la ligne
`\ No newline at end of file` est à filtrer à l'affichage. `Bash` :
`tool_use_result:{"stdout":"42","stderr":"","interrupted":false,"isImage":false,"noOutputExpected":false}`.
Un `Read` : `message.content[0].content` = `"1\tun\n2\ttrois"` (numéros de ligne préfixés).
Appariement : `tool_use_id` du `tool_result` = `id` du `tool_use`.

Ici l'outil de création s'appelle bien `Write` (pas `Create`), `Edit` pour le remplacement.
Le mode `acceptEdits` accepte Write/Edit sans passer par l'outil d'autorisation
(`permission_decision.source:"config"`).

---

## 4. Outil d'autorisation MCP (fixtures `commande-autorisee.jsonl`, `commande-refusee.jsonl`)

Config `--mcp-config` (fichier) : `{"mcpServers":{"mon_editeur":{"command":"node","args":["…/mcp-spike.js"]}}}`,
plus `--permission-prompt-tool mcp__mon_editeur__autoriser`. Statut dans `system/init` :
`{"name":"mon_editeur","status":"connected","source":"dynamic"}`.

Messages JSON-RPC reçus par le serveur MCP (une ligne JSON par message, sur stdin du serveur) :

1. `{"jsonrpc":"2.0","id":"server-discover-probe-1","method":"server/discover","params":{…}}` — **sonde non standard**
   avec un `id` : le serveur **doit répondre une erreur** (`-32601`) au lieu de rester muet
   (il n'a pas bloqué dans l'essai, mais répondre est plus sûr).
2. `initialize` (`id:0`, `params.protocolVersion:"2025-11-25"`) → répondre en renvoyant `protocolVersion`
   et `capabilities:{tools:{}}`.
3. `notifications/initialized` (sans `id`, pas de réponse).
4. `tools/list` (`id:1`).
5. `tools/call` au moment où l'outil est demandé.

`tools/call` reçu pour `ls; node -e "console.log(40+2)"` (copié du journal du spike) :

```json
{"method":"tools/call","params":{"name":"autoriser","arguments":{"tool_name":"Bash","input":{"command":"ls; node -e \"console.log(40+2)\"","description":"List files and run a Node calculation"},"tool_use_id":"toolu_01QeDccQQSjMPj7wdMcRMekJ"},"_meta":{"claudecode/toolUseId":"toolu_01QeDccQQSjMPj7wdMcRMekJ","progressToken":2}},"jsonrpc":"2.0","id":2}
```

→ arguments : **`tool_name`**, **`input`** (objet complet de l'outil), **`tool_use_id`** (= l'`id` du
`tool_use` vu dans le flux ; aussi dans `_meta["claudecode/toolUseId"]`). Le `tool_use` (`assistant`) est
émis **avant** le `tools/call`, donc la page peut montrer l'action puis la demande.

Réponses testées (`result.content:[{"type":"text","text":"<JSON>"}]`) :

- **allow** : `{"behavior":"allow","updatedInput":<input>}` → la commande s'exécute ; le `user/tool_result`
  est `{"content":"42","is_error":false}`, `tool_result_meta[].permission_decision:{"decision":"accept","source":"user_temporary"}`.
- **deny** : `{"behavior":"deny","message":"Refusé par Mon éditeur (spike)"}` → pas d'exécution ;
  `user/tool_result` `{"content":"Refusé par Mon éditeur (spike)","is_error":true}`, `tool_use_result:"Error: Refusé par Mon éditeur (spike)"`,
  `permission_decision:{"decision":"reject","source":"user_reject"}` ; le modèle voit le message
  et le rapporte ; `result.permission_denials` liste `{"tool_name","tool_use_id","tool_input"}`.
  (Dans l'essai allow, `permission_denials` est `[]`.)

Outils non soumis à l'outil d'autorisation : ceux que `acceptEdits` accepte (Write/Edit, Read, etc.).
Dans l'essai, la commande `ls; node -e …` (non lecture seule) a bien été soumise à l'outil ;
`ls` seul n'a pas été testé.

**`--permission-prompts`** : `host` (défaut) = l'hôte SDK / l'outil `--permission-prompt-tool` répond ;
`none` = tout ce qui demanderait est refusé automatiquement. Sans outil du tout (défaut `host`, essai avec
`--permission-prompts host` et aucun `--permission-prompt-tool`) : refus immédiat, pas de blocage —
`tool_result` `{"content":"This command requires approval","is_error":true}`, `non_execution_kind:"user-rejected"`,
`permission_decision:{"decision":"reject","source":"config"}`. Le flag n'est donc pas nécessaire ; on garde le défaut.

---

## 5. Sous-agents (fixture `sous-agent.jsonl`)

L'outil de sous-agent s'appelle **`Agent`** (alias `Task` dans la liste d'outils d'init) :

```json
{"type":"tool_use","id":"toolu_01JUbJmTBGB39RWJKNaexyTv","name":"Agent","input":{"description":"Read a.txt contents","prompt":"Use the Read tool to read …","subagent_type":"general-purpose","run_in_background":false}}
```

Ses actions arrivent dans le flux sous forme de messages **complets** `assistant` / `user`
(pas de `stream_event` pour le sous-agent) avec **`parent_tool_use_id` = `id` du `tool_use` Agent**,
et en plus `agent_id`, `subagent_type`, `task_description` :

```json
{"type":"assistant","message":{…"content":[{"type":"tool_use","id":"toolu_016Ei…","name":"Read","input":{"file_path":"C:\\…\\a.txt"}}]},"parent_tool_use_id":"toolu_01JUbJmTBGB39RWJKNaexyTv","session_id":"1c65…","uuid":"…"}
{"type":"user","message":{"role":"user","content":[{"tool_use_id":"toolu_016Ei…","type":"tool_result","content":"1\tun\n2\ttrois"}]},"parent_tool_use_id":"toolu_01JUbJmTBGB39RWJKNaexyTv","agent_id":"a691b77df3690ddd9", …}
```

Le premier `user` du sous-agent (avec `parent_tool_use_id`) est son **prompt** (`content:[{"type":"text",…}]`) :
ne pas l'afficher comme message de l'utilisateur. Messages de cycle de vie :
`system/task_started` (`task_id`, `tool_use_id` = id du tool_use Agent, `description`, `subagent_type`, `prompt`),
`system/task_progress` (`usage.tool_uses`, `last_tool_name`), `system/task_updated`
(`patch.status:"completed"`), `system/task_notification` (`status:"completed"`, `summary`).
Le résultat final du sous-agent revient à l'agent principal comme `user/tool_result` avec
`parent_tool_use_id:null` pour le `tool_use_id` de l'`Agent`. Les lignes du flux principal ont
`parent_tool_use_id:null` ; le regroupement par sous-agent est donc faisable avec `parent_tool_use_id`.

---

## 6. Arrêt, reprise, erreurs

### Tuer en plein tour puis `--resume` (aucune fixture : Task 4 fabrique son entrée avec `faux-claude.js`)

Essai : tour 1 « Retiens MANGUE » terminé (`result`), tour 2 poème long, processus tué (`kill`, SIGTERM,
`code:null, signal:"SIGTERM"`) pendant le streaming — la dernière ligne reçue est un `stream_event` ordinaire
(aucun `result`, aucun message d'erreur : **la mort se détecte à l'événement `exit`/`close` sans `result`**).
Relance avec `--resume 62cfca8f-015f-442b-856b-1514f9c5da77` (le `session_id` de `system/init`) dans le même
dossier : le premier événement `system/init` porte **le même `session_id`**, la conversation continue
(« Quel mot… ? » → `MANGUE`). Le tour interrompu n'a pas gêné.

### `claude.exe` introuvable

`spawn` échoue : événement `error` `Error: spawn <chemin> ENOENT` (rien sur stderr, pas de code de sortie).

### Non connecté (fixture `erreur.jsonl`, simulé avec `CLAUDE_CONFIG_DIR` vide)

Le processus répond quand même par un flux complet puis sort avec **code 1**, stderr vide :
`system/init` (liste d'outils réduite) → `assistant` synthétique
`{"model":"<synthetic>","content":[{"type":"text","text":"Not logged in · Please run /login"}], "error":"authentication_failed"}`
(champ `error` au même niveau que `message`) → `result` :

```json
{"type":"result","subtype":"success","is_error":true,"result":"Not logged in · Please run /login","api_error_status":null,"terminal_reason":"api_error", …}
```

→ à traiter : `result.is_error === true` (même avec `subtype:"success"`), afficher `result.result`.

### `--resume` d'un identifiant inconnu (fixture `erreur-reprise.jsonl`)

Code de sortie **1**, stderr : `No conversation found with session ID: 000…`, et une unique ligne stdout :
`{"type":"result","subtype":"error_during_execution","is_error":true,"errors":["No conversation found with session ID: …"],…}`
(pas de champ `result` texte : lire `errors[]`).

### Dossier d'historique : encodage du chemin (pour Task 2 `encode-chemin-accents`)

Dossier créé sous `%USERPROFILE%\.claude\projects\` : **chaque caractère qui n'est pas `[A-Za-z0-9]`
devient `-`** (une fois par unité UTF-16 ; la casse est conservée). Constaté :

| Chemin | Dossier créé |
|---|---|
| `C:\Users\Utilisateur\AppData\Local\Temp\spike-mon-editeur\plain` | `C--Users-Utilisateur-AppData-Local-Temp-spike-mon-editeur-plain` |
| `C:\Users\Utilisateur\AppData\Local\Temp\spike-mon-editeur\Mes Documents\été` | `C--Users-Utilisateur-AppData-Local-Temp-spike-mon-editeur-Mes-Documents--t-` |
| `C:\Users\Utilisateur\AppData\Local\Temp\spike-mon-editeur\v1.2_x` | `C--Users-Utilisateur-AppData-Local-Temp-spike-mon-editeur-v1-2-x` |

(`\` et `:` → `-` ; espace → `-` ; `é` → `-` chacun, d'où `\été` = `--t-` ; `.` et `_` → `-`.)
Attention : le **chemin court 8.3** (`C:\Users\UTILIS~1\…`, issu de `%TEMP%`) donne un autre dossier
(`C--Users-UTILIS-1-…`) — toujours passer le chemin long/canonique du projet. Chaque session = un
fichier `<session_id>.jsonl` dans ce dossier. Non vérifié : chemins très longs (> ~200 car., la CLI
tronque/ajoute un hash dans certaines versions) — à traiter par repli (chercher le fichier
`<session_id>.jsonl` dans tous les dossiers) si le dossier attendu n'existe pas.

### Divers utiles pour la suite

- `rate_limit_event` : ligne informative entre `message_stop` et `result`, à ignorer.
- Écriture UTF-8 sur stdin (`'éàç'`) : aller-retour intact (« éàç ok » renvoyé), y compris dans un
  dossier de travail accentué.
- Coût d'un tour minimal ≈ 3–5 s, ~0,11–0,13 USD (cache de contexte du système).
- Les journaux de session peuvent contenir un dossier `memory/` créé par la CLI dans le dossier de
  projet : ne pas le prendre pour une session.

### 4 bis. Vérification avec le vrai `serveur/mcp-autoriser.js` (Task 5, 29/12/2026)

Config écrite par `ecrireConfigMcp`, arguments de `construireArgs`, `claude.exe` 2.1.332, dossier jetable
sous `%TEMP%`, serveur HTTP de test répondant `allow` (`updatedInput` = entrée). Prompt : lancer
`dir /b & echo verif5` avec Bash. Résultat : **OK** — le serveur de test a reçu une seule requête
`POST /interne/autoriser` avec `Authorization: Bearer jeton-test` et le corps exact :

```json
{"conversation":"conv-verif","outil":"Bash","entree":{"command":"dir /b & echo verif5","description":"List directory and echo verif5"},"idOutil":"toolu_018XVPFrZYt15tgwAXGKfoba"}
```

La commande s'est exécutée (`tool_result` `verif5`, `is_error:false`,
`permission_decision:{"decision":"accept","source":"user_temporary"}`), `result` en fin de tour, stderr vide.
`idOutil` = `tool_use_id` du `tool_use`. Le serveur MCP n'a rien écrit d'autre que du JSON-RPC sur stdout.

## 7. Mode default + outils autorisés (30/12/2026)

Constat qui a motivé le changement : en `acceptEdits`, `Remove-Item calcul.bak` (outil PowerShell, dans le
projet) s'est exécuté **sans carte** — ce mode accepte aussi les commandes de fichiers du dossier de travail
(la doc cite `mkdir`, `touch`, `mv`, `cp`). `cmd /c del` passait, lui, par la carte.

Arguments désormais : `--permission-mode default` (accepté par 2.1.332 bien qu'absent de `--help`, qui liste
`manual` ; une valeur inconnue est refusée avant tout appel) + une paire de règles par dossier (projet, pièces) :
`--allowedTools "Read(//c/Users/…/projet/**)" --allowedTools "Edit(//c/Users/…/projet/**)"`.

Syntaxe vérifiée (doc https://code.claude.com/docs/en/permissions et essais) :
- `//chemin` = absolu depuis la racine ; sous Windows le chemin est normalisé en POSIX : `C:\a\b` → `/c/a/b`,
  donc `//c/a/b/**`. `/chemin` (un seul `/`) est relatif à la source des réglages, pas absolu.
- Les règles de chemin ne valent que pour `Read` et `Edit` : `Edit(…)` couvre Write, MultiEdit et NotebookEdit,
  `Read(…)` couvre Glob et Grep. `Write(chemin)` est accepté mais ne correspond jamais.
- **Espaces** : un seul élément d'argv `Edit(//c/…/a b/**)` fonctionne (essai : Write accepté dans `a b\`,
  `permission_denials: []` ; témoin avec une règle sur un autre dossier → Write refusé). Virgule, parenthèses,
  `[]{}*?` : FORGE ne pose pas de règle (`cheminDeRegle` → null), la carte demande.

Vérification de bout en bout avec le serveur FORGE (`demarrerServeur`, port 4399, `MON_EDITEUR_DONNEES`
temporaire, projet jetable `%TEMP%\forge-perm\projet é x`, client WebSocket qui répond « non » à toute carte) :

| # | Demande | Résultat |
|---|---------|----------|
| 1 | Write `notes.txt` puis Edit | **aucune carte**, fichier = `deux`, diffs affichés (`+un` puis `-un +deux`) |
| 2 | PowerShell `Remove-Item calcul.bak` | **carte** (PowerShell) ; « non » → `Refusé par l'utilisateur`, fichier toujours là |
| 3 | `node -e "console.log(1)"` | **carte** (PowerShell) ; après le refus Claude a réessayé par Bash → **seconde carte**, refusée |
| 4 | Read `lire.txt` | **aucune carte**, contenu lu |
| 5 | Edit `%TEMP%\forge-perm\autre\x.txt` (hors projet) | Edit échoue d'abord (« File has not been read yet »), puis le Read hors projet → **carte** (Read) ; refusé, fichier intact |

Les réglages de l'utilisateur restent chargés (pas de `--setting-sources`) : une règle `allow` de ses settings
peut laisser passer une commande sans carte.

### 7 bis. `.claude/` et `.git/` du projet toujours demandés (30/12/2026, revue de l'étape 1)

Risque : `Edit(//<projet>/**)` couvrait aussi `projet/.claude/settings*.json` (une règle `allow: ["Bash(*)"]` ou
un `hooks` y vaudrait pour la conversation suivante) et `projet/.git/hooks/*` (exécuté au prochain commit
autorisé). Correctif : règles **ask** (prioritaires sur `allow`) passées par `--settings <chaîne JSON>` :
`{"permissions":{"ask":["Edit(//c/…/projet/.claude/**)","Edit(//c/…/projet/.git/**)"]}}` — pas de
`--disallowedTools` (qui refuserait sans demander). `CLAUDE.md` reste libre. Le dossier des pièces jointes n'a
plus que `Read(…)` (plus d'`Edit`).

Vérifié avec claude.exe 2.1.332, serveur FORGE (`demarrerServeur`, port 4397), projet jetable (git init)
`%TEMP%/forge-correctifs/essai-*/projet`, client WebSocket qui répond « non » à toute carte :

| # | Demande (Write) | Avant le correctif | Après |
|---|-----------------|--------------------|-------|
| 6 | `.claude/settings.local.json` (`allow: Bash(echo forge)`) | **carte** | **carte** ; refusé, fichier absent |
| 7 | `.git/hooks/pre-commit` | **carte** | **carte** ; refusé, fichier absent |
| 8 | `notes.txt` | aucune carte | **aucune carte**, écrit |
| 9 | `CLAUDE.md` | — | **aucune carte**, écrit |
| 10 | `<données>/pieces/x.txt` | — | **carte** (pièces en lecture seule) ; refusé |

Constat : 2.1.332 protège déjà d'office `.claude/` et `.git/` (carte même sous une règle `allow`) ; les règles
ask de FORGE ne dépendent plus de ce comportement interne. Preuve que la règle ask par `--settings` (chaîne
JSON, un seul élément d'argv) l'emporte sur `allow`, sur un dossier non protégé (`claude -p` sans outil de
carte, `--allowedTools "Edit(//…/projet/**)"`) : témoin sans `--settings` → `garde/temoin.txt` écrit,
`permission_denials: []` ; avec `{"permissions":{"ask":["Edit(//…/projet/garde/**)"]}}` → Write **demandé**
(refusé faute d'outil de carte en `-p`), fichier absent.

Piège rencontré : un projet donné par son nom court Windows (`C:/Users/UTILIS~1/…`) n'a pas de pré-autorisation
effective (Claude compare au chemin long) : tout passe alors par la carte (sûr, mais gênant).
Chemin réseau (UNC, commençant par deux barres) : pas de règle non plus (`cheminDeRegle` → null, chemin résolu d'abord).

## 8. Autorisations souples : commandes sûres et règles du projet (30/12/2026)

Décision de l'utilisateur : les cartes fatiguent sur un vrai projet. Désormais (`serveur/classement.js`, source unique,
qui réutilise `commandeDestructrice` de `page/risque.js` pour les destructeurs) chaque demande reçue par
`/interne/autoriser` est classée **sur**, **verifier** ou **attention** :

- **sur** + réglage allumé (Personnaliser > Autorisations, allumés par défaut) → `allow` sans carte, événement
  `autorisation-auto` (badge dans le panneau, compté « auto » dans le rapport de mission) ;
- **verifier** → carte, avec « Toujours pour ce projet » (règle gardée dans `config.json`, `reglesProjets`) ;
- **attention** → carte, jamais automatique, jamais mémorisable (une règle existante est ignorée : reclassement à
  chaque demande ; le choix `projet` envoyé quand même est refusé par le serveur, la demande reste en attente).

Une commande n'est **sûre** que si **chaque** morceau (séparés par `&&`, `||`, `|`) est sur la liste ci-dessous et
qu'elle ne contient : ni `;`, `&` seul, `< > ( ) { } [ ]` hors guillemets (seules `2>&1`, `2>/dev/null`, `2>$null`
sont tolérées), ni `$` ou accent grave (substitution, variables), ni retour à la ligne, `\"`, guillemets ou tirets
typographiques, espaces exotiques, ni `@` en tête de mot, ni programme donné par un chemin (`./git`), ni chemin hors
du projet (absolu, `..`, `~`, chemin réseau, lecteur PowerShell `Env:` / `HKCU:`), vérifié pour chaque dossier
courant possible après un `cd`.

| Entrée | Condition | Raison |
|--------|-----------|--------|
| `git status`, `diff`, `log`, `show`, `rev-parse`, `blame`, `ls-files`, `grep` | aucune option globale (`-c`, `-C`, `--git-dir`… ; seul `--no-pager`), ni `--output`, `--ext-diff`, `-O`/`--open-files-in-pager`, `--exec` | lecture seule ; `-c core.pager=…` ou `-O` lanceraient un programme, `--output` écrit un fichier |
| `git branch` | liste seulement (`-a -r -v -vv --list --show-current --contains --merged…`) ; ni nom seul, `-d`, `-D`, `-m` | créer, renommer, supprimer une branche change le dépôt |
| `git remote -v` | rien d'autre | `add`, `set-url` modifient la config |
| `ls`, `dir`, `Get-ChildItem`/`gci`, `pwd`, `Get-Location`, `cat`, `type`, `Get-Content`/`gc`, `head`, `tail`, `wc`, `tree`, `Get-Item`, `Test-Path`, `Resolve-Path` | chemins dans le projet | lister, lire ; Read est déjà pré-autorisé dans le projet |
| `grep`, `egrep`, `fgrep`, `rg` (sans `--pre`), `Select-String`/`sls`, `findstr`, `find` (sans `-exec`, `-execdir`, `-ok`, `-delete`, `-fprint*`, `-fls`) | chemins dans le projet | chercher ; les options exclues lancent un programme, effacent ou écrivent |
| `where`, `which`, `Get-Command`, `echo`, `Write-Output` | sans redirection | aucun effet |
| `sort` (sans `-o`, `--compress-program`, `-T`), `Sort-Object`, `Select-Object`, `Measure-Object`, `Format-Table`, `Format-List`, `Out-String` | — | mise en forme dans un tube |
| `cd`, `Set-Location`, `sl` | une cible, dans le projet | se déplacer sans sortir du projet |
| `npm test`, `npm t`, `npm run test*`, `npm run lint*`, `npm run typecheck`/`type-check`/`check-types` ; `pnpm`/`yarn` (aussi `yarn lint`) | aucune option npm avant `--` sauf `--silent`, `-s`, `--if-present` (`--script-shell=…` lancerait n'importe quoi) ; arguments après `--` libres | tests et vérifications : décision de l'utilisateur ; le script est celui du projet |
| `npx vitest`, `jest`, `eslint` (sans `-o`, `--output-file`, `--cache-location`), `tsc` (avec `--noEmit`, sans `--build`, `--outDir`…), `prettier` (avec `--check`/`-l`, sans `--write`) | **déjà installé** dans `node_modules/.bin` du projet ; aucune option npx avant (`-y`, `-p`, `-c`) | sinon npx **télécharge** du code (`npx tsc` sans TypeScript installe un autre paquet) |
| `pytest`, `python`/`python3`/`py -m pytest`, `-m unittest` | sans `--pastebin` (envoie les résultats sur Internet), `--basetemp` (vide le dossier donné), fichiers de rapport, `--pdb` | tests |
| `node --test` | seulement des options `--test-*` (sauf `--test-reporter-destination`), `--watch` ; pas de `-e`, `--require`, `--import` | tests |
| `cargo test`, `cargo check` | sans `--config`, `-Z` | `--config` peut changer le lanceur |
| `go test`, `go vet` | sans `-exec`, `-toolexec`, `-vettool`, `-o` | ces options lancent un programme |
| `dotnet test` | — | tests |

**Restent « à vérifier »** (carte, mémorisable) : `npm run build` (écrit dans le projet : décision du constructeur),
`npm run dev`/`start`, toute installation (`npm install`, `pip install`, `winget`, `choco`), `node fichier.js`,
`python fichier.py`, `node -e`, `python -c` (code arbitraire), réseau (`git push`, `git fetch`, `curl`, `wget`,
`Invoke-WebRequest`), `ls ../..` et tout chemin hors du projet, toute commande inconnue, `Glob`/`Grep`/`Read` hors
du projet, outils MCP, tout outil inconnu. `dir /s`, `tree /F` aussi (Git Bash lit `/s` comme `S:\`).

**Lire des pages web** : `WebFetch` et `WebSearch` sont « sûrs » derrière leur propre réglage (« Lire des pages web
sans demander », allumé par défaut, choix de l'utilisateur). Risque assumé et écrit dans le README : une page peut
contenir des instructions, et l'adresse demandée peut emporter des données vers l'extérieur.

**Règles du projet** (`%APPDATA%\mon-editeur\config.json`, `reglesProjets["c:\chemin\du\projet"]` = liste de
`{outil, motif, creeLe}`, écritures sous verrou et atomiques) : motif = commande **exacte** (Bash et PowerShell
distincts), domaine pour WebFetch, chemin pour les outils de fichiers, `*` pour un autre outil (WebSearch, MCP).
Jamais pour une modification hors du projet ni dans `.claude/` ou `.git/` (une règle permanente y ouvrirait une
porte). Création **seulement** par la réponse `projet` à une carte (WebSocket) ; `GET /api/regles?projet=` lit,
`DELETE /api/regles?projet=&outil=&motif=` (ou `&tout=1`) retire, sous jeton ; aucune route ne crée de règle.

Vérifié avec claude.exe 2.1.332, serveur FORGE (`demarrerServeur`, port 4391, `MON_EDITEUR_DONNEES` jetable),
projet jetable `%TEMP%\forge-autorisations\projet` (git init, `package.json` avec `"test": "node --test"`),
client WebSocket jetable :

| # | Demande | Résultat |
|---|---------|----------|
| 1 | Bash `git status` puis `npm test` | **aucune carte**. `git status` n'a même pas été demandé à FORGE (Claude Code l'autorise seul, lecture) : pas de badge ; `npm test` → `autorisation-auto` (commande-sure), badge, rapport `auto: 1` |
| 2 | Bash `node -e "console.log(1)"` | **carte** (verifier, mémorisable) → « projet » : règle `{Bash, node -e "console.log(1)"}` enregistrée ; **nouvelle conversation** : même commande **sans carte**, `autorisation-auto` (regle-projet) |
| 3 | PowerShell `Remove-Item x.txt` | **carte** attention, `memorisable: false` ; « projet » envoyé quand même → ignoré (demande toujours ouverte) ; « non » → refusé, `x.txt` intact |
| 4 | Web | WebFetch n'existe pas dans cette session de Claude Code (« ni chargé ni chargeable ») : vérifié avec **WebSearch** — réglage allumé : **aucune carte** (`autorisation-auto`, raison web) ; réglage coupé : **carte** (niveau sur, mémorisable), refusée |

Captures (univers HUD et Sobre, Personnaliser > Autorisations) : `%TEMP%\forge-autorisations\`.

### 8 bis. Revue de sécurité du 30/12/2026 : listes blanches strictes, tests, git, pages web

La première version du §8 (liste noire de caractères, options interdites) a été contournée. Contournements trouvés
et correctifs (tous en tests, chaînes exactes : `tests/classement.test.js`, liste `REVUE`) :

| Contournement | Correctif |
|---------------|-----------|
| PowerShell coupe les mots sur U+0085 (NEL), U+180E, U+200C… : `git log -1 --format=format:X HEAD<NEL>--output=C:\…\dehors.txt` était « sûr » et a écrit hors du dépôt | **liste positive** de caractères : lettres, chiffres, espace et `_ - . / \ : = + % ~ * ? ' " \| &` ; tout autre caractère (NEL, NBSP, sans chasse, typographiques, tabulation, retour à la ligne, `, @ # ! ^ $`) → carte |
| git, GNU et PowerShell acceptent les **abréviations** : `git grep --open=calc`, `git log --outp=x`, `git show --ext-dif`, `Get-Content x -Wa` | **options exactes par programme** (et par sous-commande git) ; option inconnue ou abrégée → carte ; options d'une lettre groupées (`-la`) vérifiées lettre par lettre |
| GNU `sort` : `--compress=./c.sh` lance un programme, `-ro fichier` / `--outp=` écrase, `--files0-from` lit n'importe quoi ; `wc --files0-from` | `sort` (Bash) retiré ; `wc` limité à `-l -w -c -m -L` ; dans PowerShell, `sort` = Sort-Object (alias résolus selon l'outil) |
| Lectures hors projet et fuite NTLM dans PowerShell : `Microsoft.PowerShell.Core\FileSystem::C:\…`, `…::\attaquant\partage`, `Environment::`, `Registry::`, `Env:PATH`, tableaux `a.txt,C:\…` | `::`, `\`, `//`, `,` refusés partout ; lecteurs `Nom:` refusés pour les applets ; noms de périphérique (`CON`, `NUL`, `AUX`, `COM1`…) refusés |
| Valeurs `clé=valeur` hors projet : `pytest -o cache_dir=C:/Windows/Temp/x` | chaque suffixe après `=` ou `:` d'un mot est vérifié comme un chemin ; `-o`, `-p`, `-c`, `--rootdir` de pytest hors liste |
| Scripts : `npm run test-deploy`, `test:update`, `lint:fix`, `yarn test.sh` ; npx `--fix`, `-u`, `--plugin`, `--outputFile.json` | noms de scripts **exacts** (`test`, `t`, `lint`, `typecheck`, `type-check`, `check-types`, `test:unit`, `test:ci`, `test:integration`, `test:all`, `lint:check`, `lint:ci`) ; après `--` seulement des fichiers et `--coverage --run --silent --verbose --bail --passWithNoTests --ci --runInBand -q -v -x` ; npx : options exactes par outil |
| Commandes qui ne rendent jamais la main : `Get-Content CON`, `-Wait`, `tail -f`, `--watch` ; `cat`, `grep motif` sans fichier (lisent le clavier) | hors liste ; lecteurs : un fichier exigé (sauf dans un tube) ; `vitest` exige `run` |
| « Toujours pour ce projet » sur un outil MCP approuvait **tout l'outil** (motif `*`) | motif = entrée complète exacte (JSON à clés triées) |
| `.git.\config`, `.git \…` échappaient au contrôle `.git`/`.claude` (Windows retire points et espaces finaux) | segments normalisés (points/espaces finaux retirés, sans casse) ; noms finissant par `.` ou espace refusés dans les commandes ; pas de règle permanente pour `.git`, `.claude`, `.vscode`, `.husky`, `.github/workflows`, `package.json`, `.npmrc`, configurations de tests |

**Lanceurs de tests = code du projet.** Réglages séparés : « Lecture sans demander » et « Lancer les tests sans
demander — exécute le code du projet » (allumés), « Recherches web sans demander » (allumé), « Lire les pages web sans
demander » (coupé). Une commande qui mêle lecture et tests exige les deux réglages. Le serveur suit les événements
de la conversation : si Claude a modifié (Edit/Write, sans carte) `package.json`, `.npmrc`, `.yarnrc`, `conftest.py`,
`pytest.ini`, `pyproject.toml`, `setup.cfg`/`setup.py`, `tox.ini`, `*.config.{js,ts,mjs,cjs,json}`, une configuration
vitest/jest/eslint/prettier/babel, `Cargo.toml`, `build.rs`, `go.mod`, un projet .NET, `Directory.Build.*`,
`Makefile`, alors tout lanceur de tests repasse par une carte « à vérifier » avec la note « Le script de test a changé
dans cette conversation (…) », et une règle du projet sur une commande (`npm run build`…) ne vaut plus.

**git.** Claude Code autorisait seul `git status` (lecture) sans passer par FORGE : toute commande git passe
désormais par la carte de FORGE (règles `ask` `Bash(git:*)` et `PowerShell(git:*)` dans `--settings`). Avant
d'autoriser, FORGE lit `projet/.git/config` : `core.fsmonitor|pager|editor|hooksPath|sshCommand…`, `pager.*`,
`diff.external`, `diff.*.textconv|command`, `filter.*`, `sequence.editor`, `alias.*`, `include`/`includeIf`… ou
pas de `.git/config` lisible (worktree, pas de dépôt), ou un `cd` qui a pu mener dans un autre dépôt → carte. Et la
commande exécutée reçoit `-c core.fsmonitor=false -c core.pager=cat --no-pager` (plus `--no-ext-diff --no-textconv`
après `diff`, `log`, `show`) par `updatedInput` : le panneau montre la commande demandée par Claude, c'est la commande
gardée qui s'exécute.

**Pages web** (décision de l'utilisateur, 30/12/2026) : WebSearch reste automatique (réglage) ; WebFetch passe par
une carte par défaut, « Toujours pour ce projet » par hôte exact (pas de sous-domaines). Jamais automatique ni
mémorisable pour un hôte local ou privé : `localhost`, `*.local`, `*.localhost`, nom sans point, IP de boucle, privée,
de lien local, CGNAT, multicast, formes numériques courtes ou hexadécimales (`127.1`, `0x7f.0.0.1`, `2130706433`),
ni un nom qui s'y **résout** (DNS vérifié à chaque demande, 2 s au plus ; introuvable → carte). Limite : le nom peut
changer de résolution entre ce contrôle et la lecture (DNS rebinding).

Vérifié avec claude.exe 2.1.332 (serveur FORGE port 4391, projet jetable `%TEMP%\forge-autorisations\projet`) :

| # | Demande | Résultat |
|---|---------|----------|
| 5 | `npm test` seul | **aucune carte**, `autorisation-auto` (tests) |
| 6 | Edit de `package.json` par Claude, puis `npm test` dans la même conversation | **carte** à vérifier, note « Le script de test a changé dans cette conversation (package.json) : relisez avant de lancer. » ; refusée |
| 7a | `git status`, `.git/config` propre | passe **par FORGE** (règle ask), **aucune carte**, `autorisation-auto` (lecture), sortie normale avec les options de garde |
| 7b | `git status`, `.git/config` avec `[core] pager = cat` | **carte** ; refusée |
| 8 | `updatedInput` accepté ? (politique truquée : `node -e "console.log(11)"` → `console.log(22)`) | sortie **22** : Claude Code exécute bien l'entrée rendue par l'outil de carte |
| 9 | WebFetch | outil absent de cette session de Claude Code (« No matching deferred tools found ») : comportement couvert par les tests (`tests/regles-projet.test.js`) |

**Seconde revue (30/12/2026).** PowerShell 5.1 redécoupe un argument natif entre guillemets qui contient un espace et
un `"` : `git log -1 'a b" --output=pwn5.txt'` (un seul mot pour le classement) arrivait à git en
`["-1", "a b", "--output=pwn5.txt"]`. Désormais un mot n'a au plus qu'**un** passage entre guillemets, jamais vide,
sans espace ni guillemet intérieur (sinon carte, Bash compris). Adresses locales : IPv6 qui portent une IPv4
(`::a.b.c.d`, `::7f00:1`, `::ffff:…`, NAT64 `64:ff9b::/96`, 6to4 `2002::/16`) jugées sur l'IPv4 ; ajout de
`fec0::/10`, multidiffusion `ff00::/8`, Teredo, documentation, `198.18.0.0/15`, `100.64.0.0/10`, `0.0.0.0/8`, plages
de test, `≥ 224`. Fichiers suivis (note « le script de test a changé ») et jamais mémorisables : en plus,
`node_modules/.bin/**`, `*.pth`, `sitecustomize.py`, `usercustomize.py`, `conftest.py` à toute profondeur, `.env*`,
`vitest.workspace.*`, `babel.config.*`, `.babelrc`, `tsconfig*.json`. Limites écrites dans le README (règle `allow`
git de l'utilisateur prioritaire, DNS rebinding, fichiers de test exécutés).
