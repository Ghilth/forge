# Voix mains libres (étape 5)

Reconnaissance vocale **locale** : en mode local, le son du micro ne quitte jamais l'ordinateur. La seule requête
sortante de la voix est le téléchargement du modèle, une fois, sur demande (Personnaliser > Voix).

## Choix du moteur

| | Retenu : Vosk (vosk-browser 0.0.8) + `vosk-model-small-fr-0.22` | Écartés |
|---|---|---|
| Où ça tourne | WebAssembly dans un worker d'Edge, servi par FORGE | Web Speech (son envoyé à Microsoft/Google) ; Whisper (modèle 75 Mo et plus, latence de plusieurs secondes sur CPU, pas de flux continu) |
| Flux continu | oui : résultats provisoires toutes les ~100 ms | |
| Grammaire | oui : reconnaisseurs limités à une liste de mots (mot d'éveil, contrôle du compte à rebours, commandes) | |
| Licences | vosk-browser : Apache-2.0 ; Vosk/Kaldi : Apache-2.0 ; modèle : Apache-2.0 | |

Tailles : `page/vendor/vosk/vosk-worker.js` 166 Ko, `vosk.wasm` 3,1 Mo (embarqués, `LICENSE` et `NOTICE` à côté,
reconstruits par `scripts/vendre-vosk.mjs`, qui retire `eval`/`new Function` du code Emscripten) ; modèle :
42,2 Mo (zip), téléchargé dans `%APPDATA%\mon-editeur\modeles\`, jamais versionné.

## Chaîne

```
micro → AudioWorklet (voix-capture.js, 16 kHz mono) → page (voix-moteur.js : lots de 300 ms, porte d'énergie)
      → worker Vosk (plusieurs reconnaisseurs sur le même modèle)
      → automate (voix-automate.js) → interface (voix-ui.js)
```

- **Reconnaisseurs** : `eveil` (grammaire : « forge », « hé forge », « ok forge », une cinquantaine de **leurres** —
  homophones proches : forges, forger, gorge, orge, porte, port, fort, force, forme, ferme, faut, il faudra, Georges…
  et mots très courants — + `[unk]`), `libre` (sans grammaire, pendant l'écoute), `controle` (pendant le compte à
  rebours), et une réécoute par la grammaire des commandes pour les phrases courtes mal comprises (« arras t'es » →
  « arrête » ; jamais « autorise »).
- **Mot d'éveil strict** (essai réel du 31/12 : réveils à tout moment — voisins qui parlent, on parle tout seul,
  musique ou vidéo) : un **énoncé** commence après au moins 0,7 s de silence (la porte d'énergie le découpe, et le
  reconnaisseur d'éveil repart de zéro à chaque silence) ; « forge » doit en être le **premier mot** (« hé / OK »
  permis devant) ; la **confiance Vosk du mot** doit dépasser le seuil ; la phrase doit être **plus forte que le bruit
  de la pièce** (plancher mesuré en continu) — deux fois plus quand la musique de FORGE ou sa voix joue. Le résultat
  provisoire ne fait que proposer un candidat : le résultat final (demandé aussitôt) décide. Une phrase refusée ne
  propose plus rien avant le silence suivant.
- **Sensibilité du mot d'éveil** (Personnaliser > Voix) : Basse (défaut : confiance ≥ 0,78, 6× le bruit), Normale
  (0,70, 4×), Haute (0,60, 3×). Confiances mesurées pour un « Forge » net : 0,81 à 0,83.
- **Raccourci clavier pour parler** : Ctrl+Maj+Espace puis parler, sans mot d'éveil (pièce bruyante) ; dans ce mode,
  rien n'est reconnu au repos.
- **Derniers réveils** (Personnaliser > Voix) : les 20 dernières décisions (texte entendu, confiance, réveil ou
  raison du refus), en mémoire seulement : jamais écrites sur le disque ni envoyées.
- **Repos** : seul `eveil` reçoit du son, et seulement quand la porte d'énergie s'ouvre (300 ms d'avance gardées).
- **Fin de commande** : 1,2 s sans mot nouveau **et** sans voix dans le micro (une machine chargée ne coupe plus une
  phrase en cours), « c'est tout », ou 30 s ; « …, Forge, annule » à la fin abandonne.
- **Compte à rebours** : 3 s visibles avec le texte entier qui partira. Annuler / modifier se comprennent même dans
  un résultat provisoire ou entourés de mots inconnus ; **« envoie » seulement sur un résultat final sans mot
  inconnu** (« ne l'envoie pas » ne l'envoie pas ; « c'est » seul ne compte pas). **FORGE caché** : rien ne part seul,
  il faut dire « envoie » (30 s, puis le texte reste dans la saisie).
- **Anti-écho** : pas d'éveil pendant que FORGE parle ni dans les **3 s** qui suivent ; FORGE ne parle jamais
  pendant l'écoute ni le compte à rebours (sa phrase attend la veille), et ce qui est entendu pendant qu'il parle
  est ignoré. « Forge » pendant une lecture la coupe.
- **Autorisations à la voix** : « une fois » seulement pour le niveau « À vérifier », seulement si **une seule** carte
  attend, seulement sur des résultats définitifs qui disent « autorise », « accepte » ou « valide » ; une action
  irréversible ne peut qu'être refusée ; « Toujours » et « Projet » ne se disent jamais.
- **Voix de FORGE** : `speechSynthesis` avec les voix `localService === true` seulement.
- **Veille** : FORGE caché plus de 10 min (réglable) → micro et worker arrêtés ; reprise au retour.
- **Dictée « maintenir pour parler »** : locale (même modèle, `voix-dictee.js`) dès que le modèle est installé ;
  relâcher le bouton **ferme le micro** (seul le modèle reste chargé 2 min). La dictée « en ligne
  (Microsoft/Google) » reste au choix.

## Vie privée

- Mode local : aucun son, aucune transcription ne sort de l'ordinateur. Rien n'est enregistré sur le disque.
- Le modèle vient de `alphacephei.com` en HTTPS (redirections non chiffrées refusées), taille bornée, reprise par
  `Range`, **empreinte SHA-256 fixée dans le code** et vérifiée avant usage : un fichier différent est supprimé.
- Le serveur ne sert que le nom exact du modèle (`/modeles/vosk-model-small-fr-0.22.zip`), avec le jeton.
- La dictée en ligne, si on la choisit, envoie le son au service du navigateur : c'est dit dans son libellé.

## Sécurité du contenu (CSP)

Ajouts de l'étape 5, et pourquoi :

- Page : `worker-src 'self'` explicite — la reconnaissance tourne dans un worker servi par FORGE, jamais depuis
  `blob:`. Le module AudioWorklet vient de `'self'` (`script-src 'self'`). La page **ne reçoit pas**
  `'wasm-unsafe-eval'` ni `'unsafe-eval'`.
- Worker vocal (`/vendor/vosk/vosk-worker.js`, servi avec sa propre politique `CSP_WORKER_VOIX`) :
  `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'none'`.
  `'wasm-unsafe-eval'` permet de **compiler du WebAssembly**, pas d'évaluer du texte ; le worker ne joint que FORGE
  (WASM et modèle), sans sous-worker. `vosk.wasm` est servi en `application/wasm`.
- La politique du worker est posée d'après le fichier **résolu** (pas le chemin brut de la requête).
- Téléchargement : source HTTPS seulement (http://127.0.0.1 réservé aux tests), reprise acceptée seulement si
  `Content-Range` repart du bon octet, messages d'erreur fixes (aucun chemin du disque vers la page). « Retirer »
  efface aussi la copie que vosk-browser garde dans IndexedDB (`/vosk`).
- Couvert par `tests/modele-vocal.test.js` (CSP, API du modèle, reprise, somme, chemins servis).

## Mesures (banc d'essai, 31/12/2026, sensibilité « Basse »)

`node scripts/banc-voix.mjs <modele.zip> <scenario.wav> <secondes>` : Edge sans fenêtre lit un WAV comme micro
(`--use-file-for-fake-audio-capture`), la vraie chaîne tourne (`BANC_NIVEAU=normale|haute` pour un autre réglage).
Phrases générées par la voix Windows « Hortense » (SAPI, 16 kHz). Machine : 14 cœurs logiques.

**Faux réveils** (`scripts/banc-voix/composer-negatifs.mjs`) : 24 phrases sans le mot d'éveil — homophones
(« Il faudra forger… », « Les forges… », « mal à la gorge », « champ d'orge », « Ferme la porte », « Georges est
parti », « Fort heureusement… », forgeron, forum, orgues…), conversation ordinaire, un journal télévisé de cinq phrases
enchaînées comme une télévision allumée — puis 25 s de musique (ambiance de FORGE), puis deux commandes.
Résultat : **0 faux réveil**, **2/2 commandes réveillent** (aussi en « Haute »). Avant ces règles, « Il faudra… »
réveillait FORGE (« eh forge »).

**Commandes** (`scripts/banc-voix/composer-wav.mjs`) :

| Phrase dite | Entendu (reconnaisseur libre) | Résultat |
|---|---|---|
| « Forge, lance les tests du projet » | « forge lance les tests du projet » | compte à rebours (0,9 s après la fin de la phrase + 1,2 s de silence voulu) |
| « Forge, annule » (pendant le compte) | — | annulé |
| « Forge, arrête » | « forge à ratait » → réécoute « forge arrête » | Claude arrêté (≈ 4 s) |
| « Il faudra relancer le serveur… » | (éveil : « il faudra forcé le faire… ») | rien ne se réveille |
| « Forge, ouvre l'hologramme » | « forge ouvre lolo grammes » | hologramme ouvert (≈ 2,5 s) |
| « Forge, lance les tests du projet » | exact | envoyé après 3 s |

- Confiance du mot « forge » au réveil : 0,81 à 0,84. Carillon ≈ 0,7 s après le début de « Forge ».
- CPU d'Edge (tous processus, % d'un cœur) : écoute active ≈ 30-50 %, veille silencieuse ≈ 7 % (≈ 30 % pendant
  une musique continue, puisque la porte d'énergie reste ouverte).
- Dans l'application complète (décor animé, sans GPU en mode sans fenêtre), la transcription est moins sûre.
