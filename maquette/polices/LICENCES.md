# Polices embarquées

Toutes sous **SIL Open Font License 1.1** (texte complet : `OFL.txt`). Fichiers `.woff2` repris
tels quels des paquets [Fontsource](https://fontsource.org) (dépôt `github.com/fontsource/font-files`),
sous-ensembles `latin` et `latin-ext` seulement. Aucune police n'est chargée depuis Internet :
`polices.css` les déclare avec `font-display: swap`, et le navigateur ne télécharge que celles
qu'utilise l'univers affiché. Total ≈ 386 Ko.

| Police | Sert à | Fichiers | Paquet (version) | Source d'origine | Licence |
|---|---|---|---|---|---|
| Orbitron (variable 400–900) | Titres de « Hologramme HUD » | latin | `@fontsource-variable/orbitron` 6.0.0 | github.com/theleagueof/orbitron — © 2018 The Orbitron Project Authors, nom réservé « Orbitron » | OFL 1.1 |
| Exo 2 (variable 100–900) | Texte courant HUD et Cyberpunk | latin, latin-ext | `@fontsource-variable/exo-2` 6.0.1 | github.com/googlefonts/Exo-2.0 — © 2013 The Exo 2 Project Authors | OFL 1.1 |
| Oxanium (variable 200–800) | Titres de « Cyberpunk néon » | latin, latin-ext | `@fontsource-variable/oxanium` 6.0.0 | github.com/sevmeyer/oxanium — © 2019 The Oxanium Project Authors | OFL 1.1 |
| Rajdhani 600 | Étiquettes et boutons HUD / Cyberpunk | latin, latin-ext | `@fontsource/rajdhani` 6.0.0 | © 2014 Indian Type Foundry | OFL 1.1 |
| Barlow 400, 600 | Texte courant « Station spatiale » | latin, latin-ext | `@fontsource/barlow` 6.0.1 | github.com/jpt/barlow — © 2017 The Barlow Project Authors | OFL 1.1 |
| Barlow Condensed 600 | Titres et étiquettes « Station spatiale » | latin, latin-ext | `@fontsource/barlow-condensed` 6.0.1 | github.com/jpt/barlow — © 2017 The Barlow Project Authors | OFL 1.1 |
| VT323 400 | Titres de « Terminal rétro » | latin, latin-ext | `@fontsource/vt323` 6.0.1 | © 2011 The VT323 Project Authors | OFL 1.1 |
| IBM Plex Mono 400, 600 | Tout le texte de « Terminal rétro » | latin, latin-ext | `@fontsource/ibm-plex-mono` 6.0.1 | github.com/IBM/plex — © 2017 IBM Corp., nom réservé « Plex » | OFL 1.1 |
| JetBrains Mono (variable 100–800) | Code dans HUD, Cyberpunk, Station | latin, latin-ext | `@fontsource-variable/jetbrains-mono` 6.0.1 | github.com/JetBrains/JetBrainsMono — © 2020 The JetBrains Mono Project Authors | OFL 1.1 |

Les familles sont déclarées sous des noms préfixés (`GZ Orbitron`, `GZ Exo 2`…) pour ne jamais
entrer en conflit avec une police installée sur l'ordinateur ; les fichiers ne sont pas modifiés
(l'OFL autorise la redistribution des fichiers d'origine avec la licence).
