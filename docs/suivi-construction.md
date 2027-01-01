# Suivi de construction — décisions et petits défauts restants

Construction du 29-30/12/2026, branche `construction` (13763cf..21b3efb). Copie du journal de construction.

## Décisions prises en cours de route

- Ruling: T0 Step 1 fait par le contrôleur (git init, branche construction) — nécessaire pour le workspace — aucun coût.
- Ruling: encode-chemin-accents : l'attendu est ce que Claude Code produit réellement (vérifié en T0 en créant une session dans un dossier à accents) — spec : ne jamais deviner les chemins — coût : test à corriger.
- Ruling: argsAvant fait partie des options du constructeur ProcessusClaude et de demarrerServeur — plan Step 1 l'exige — aucun.
- Ruling: T7/T8/T9 vérifs « manuelles » faites par un client WebSocket scripté contre le vrai claude.exe ; vérif visuelle par l'utilisateur à la fin — sous-agent sans navigateur — coût : défaut visuel découvert tard.
- Ruling: T9 sans test automatisé accepté — le plan le prévoit, API du navigateur — coût faible.
- Ruling: T10 raccourci Bureau créé (pas une copie) — spec objectif 8 — réversible.
- Task 0: Ruling: nom d'utilisateur « Utilisateur » dans les chemins des fixtures conservé — fixtures = sortie réelle exigée par le plan, dépôt local privé, chemin déjà dans les Global Constraints — coût : anonymiser si le dépôt est partagé un jour.
- Task 2: Ruling: attendu encode-chemin-accents = 'C--Mes-Documents--t-' (règle observée notes-cli §6 : é → - par unité UTF-16), pas '----' du plan — spec : ne jamais deviner — coût nul
- Task 5: Ruling: « résumé Bash tronqué à 80 car. peut cacher la partie dangereuse » — c'est l'affichage : T7 doit montrer la commande complète (entree.command, préformatée) dans la carte avant Une fois/Toujours — porté en T7 — coût : carte plus haute
- Task 6: Ruling: cookie HttpOnly SameSite=Strict posé par GET /?jeton= valide, accepté seulement pour les fichiers statiques GET/HEAD et l'upgrade WS (Host/Origin inchangés) ; /api et /interne exigent toujours Bearer/?jeton= — spec « jeton exigé sur chaque requête » respectée (porté par cookie) — coût : si faux, CSRF limité par SameSite + Origin
- Task 8: dispatched (BASE ff0d704) — Ruling: mode 'base64' (notes-cli §2 : images acceptées)
- Task 9: dispatched (BASE 55ce5db) — Ruling: vérif micro par l'utilisateur à la fin (aucun navigateur avec micro pour l'agent)
- Task 10: dispatched (BASE f48c1a8) — Ruling: l'agent ne lance pas le .bat (ouvrirait un onglet chez l'utilisateur) ; il vérifie la cible du raccourci et un démarrage serveur sans navigateur ; double-clic fait par l'utilisateur
- Ruling: anciens messages d'une conversation reprise inclus dans la vague de correction (pas reporté) — objectif 6 de la spec, trou le plus visible au quotidien — coût : vague plus grosse
- Ruling: --add-dir sur le dossier pieces inclus — supprime une carte d'autorisation par fichier joint ; dossier propre à l'app — coût : Claude peut écrire dans pieces\
- Final: parked — sonde 1,5 s trop courte si l'instance est très occupée → 2e serveur possible — Ruling: rare (boucle d'événements bloquée >1,5 s), à corriger plus tard par process.kill(pid,0) — coût : rare 2e instance
- Final: parked — bulle « Vous » attend l'écho ; si la connexion coupe entre envoi et écho, le texte disparaît jusqu'à la reconstruction — Ruling: le serveur garde le message et la reconstruction le remontre ; à améliorer — coût : confusion passagère
- Final: parked — lireHistorique lit toute la transcription avant le test « déjà ouverte » — Ruling: 134 ms pour 15 Mo, sans effet visible — coût : lecture inutile rare

## Petits défauts notés (non corrigés sauf mention)

Déjà corrigés par la vague finale : échec de taskkill (T4), titre « Sans titre » des conversations commençant par une capture (T2).

- Task 0: minor (deferred): plugins/connecteurs du poste dans les fixtures — les tests T3 ne doivent pas en dépendre
- Task 0: minor (deferred): CRLF (autocrlf) à tolérer : découper sur \r?\n (à rappeler en T3/T4)
- Task 0: minor (deferred): `ls` seul sous acceptEdits non testé
- Task 0: minor (deferred): notes-cli §6 dit que T4 fabrique une entrée kill/resume, le plan T4 n'a pas ce test (couvert par T6 arrêter+--resume)
- Task 1: minor (deferred): tests négatifs non listés (casse Host, [::1], Origin "null"/slash, jeton plus long)
- Task 2: minor (deferred): lireJson confond absent et corrompu ; double lecture dans ajouterProjet ; barre finale non normalisée ; pas de test config absent/corrompu
- Task 2: minor (deferred): 1re ligne > 64 Ko → « Sans titre » ; .tmp orphelin si rename échoue ; test 'C:\gros' mal échappé
- Task 3: minor (deferred): diff attaché au 1er tool_result de la ligne (pas par tool_use_id) ; tronquer/borner dupliqués ; pas de test multi-blocs
- Task 3: minor (deferred): catch global de traduire masque aussi les bugs de programmation (journaliser en mode debug ?)
- Task 4: minor (deferred): échec taskkill ignoré (repli enfant.kill) ; close retardé si un petit-enfant tient stdout (écouter exit + délai) ; error tardif après kill ; tests : multioctet coupé, dernière ligne sans \n, CRLF non couverts ; FAUX_ECHO inutilisé
- Task 5: minor (deferred): réponse JSON-RPC reçue → -32601 ; tests manquants HTTP 500 / corps non JSON / sans arguments / CRLF ; deux demandes identiques restent en attente après « toujours »
- Task 6: minor (deferred): relance --resume pendant un arrêt en cours → 2 processus brièvement (attendre promesseArret) ; erreurs Node en anglais relayées ; /api/sessions accepte tout chemin ; splice O(n) sur 2000 ; listeners de l'ancien processus non retirés
- Task 7: minor (deferred): brouillon/cartes « … » après redémarrage serveur ; course entre deux ouvrir rapides (compteur de requête) ; positions des messages après rognage 2000 ; reconstruction O(n²)/layout par événement ; conversation occupée sans sessionId injoignable ; historique non rafraîchi après reconnexion ; Entrée pendant occupe sans explication ; app.js ~284 lignes
- Task 8: minor (deferred): erreurs disque en anglais (ENOSPC/EACCES) ; type déclaré non vérifié contre le contenu
- Task 8: minor (deferred): JSDoc mal placé au-dessus de restaurerEnvoi ; rattacher slice peut perdre des URL d'aperçu sans revoke
- Task 9: minor (deferred): Ctrl relâché en gardant Espace → espaces insérés ; bouton micro sans usage clavier Entrée/Espace ; pas d'aria-live ; ajout en fin de texte, pas de défilement
- Task 10: minor (deferred): .bat en LF dans l'index (ajouter .gitattributes *.bat eol=crlf) ; Ctrl+C affiche « erreur » ; README : politique d'exécution PowerShell pour creer-raccourci.ps1
