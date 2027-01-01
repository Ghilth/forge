# Univers de FORGE : le format des paquets

Un **univers** restyle toute l'interface de FORGE : couleurs, formes, polices, décor, mouvement, sons, célébrations,
textes d'accueil. Chaque univers est un **paquet** : un dossier de `page/univers/`. On peut en ajouter un en copiant un
dossier, puis en le modifiant ; FORGE le trouve tout seul au prochain chargement de la page.

> Un paquet contient du CSS et du JavaScript exécutés dans la page de FORGE : n'installez que des univers de confiance.

## Le dossier

```
page/univers/mon-univers/
  univers.json   obligatoire : le manifeste (nom, famille, palette, textes, drapeaux…)
  univers.css    obligatoire : les styles, tous sous :root[data-univers="mon-univers"]
  apercu.css     sa carte dans Personnaliser (si le manifeste a un « apercu »)
  effets.js      facultatif : décor animé, célébration, réaction à l'état de Claude (drapeau « effets »)
  sons.js        facultatif : sa palette de sons (drapeau « sons »)
  musique.js     facultatif : son ambiance musicale générée (drapeau « musique »)
```

Le nom du dossier est l'identifiant de l'univers : minuscules, chiffres et tirets (`mon-univers`), et il doit être
égal au champ `id` du manifeste.

Comment c'est chargé :

- FORGE lit tous les `univers.json` et les donne à la page (`/univers/manifestes.js`) ; le registre
  `page/univers/index.js` les valide. **Un manifeste invalide est écarté** (la raison s'affiche avec
  `node scripts/contraste.cjs`) et un réglage qui pointait vers lui **retombe sur « Sobre »**.
- À l'ouverture, seule la feuille de l'univers affiché est chargée (un `<link>` posé avant le premier rendu, sans
  flash), et ses `effets.js` / `sons.js` par `import()`. Changer d'univers charge le suivant puis bascule ; **la feuille
  d'un univers déjà visité reste chargée** jusqu'au rechargement de la page — sans effet sur les autres, puisque tout
  y est sous son `[data-univers]`. Ouvrir Personnaliser charge en plus tous les `apercu.css` (les cartes).
- Les univers livrés sont rangés dans l'ordre de `ORDRE` (`page/univers/index.js`) ; un dossier de plus se range après.

## `univers.json`

```json
{
  "format": "forge-univers",
  "version": 1,
  "id": "mon-univers",
  "nom": "Mon univers",
  "description": "Une phrase sous le nom, dans Personnaliser et la palette de commandes",
  "famille": "Fun",
  "mode": "sombre",
  "code": "MU-01",
  "accent": "#38d6ff",
  "arrondi": 6,
  "polices": { "titre": "\"GZ Orbitron\", sans-serif", "ui": "system-ui, sans-serif", "label": "system-ui, sans-serif", "code": "ui-monospace, monospace" },
  "palette": { "…": "voir plus bas" },
  "nuances": { "titre": "Phosphore", "liste": [{ "nom": "Vert", "hex": "#33ff66" }] },
  "drapeaux": { "boot": true, "decor": true, "lueur": true, "balayage": false, "effets": true, "sons": true, "musique": true },
  "textes": { "…": "voir plus bas" },
  "apercu": "<i class=\"ap-fond\"></i><i class=\"ap-titre\">MON UNIVERS</i>",
  "credits": ["Polices : … (OFL 1.1)"]
}
```

| Champ | Sens |
|---|---|
| `famille` | Groupe dans Personnaliser : `Science-fiction`, `Fun`, `Calme` ou `Sobre`. |
| `mode` | `sombre` ou `clair` (`variable` est réservé à Sobre, qui suit ses préréglages). |
| `accent` | Couleur d'accent par défaut ; l'utilisateur peut la changer (la palette en découle). |
| `arrondi` | Rayon des coins (`--radius`), de 0 à 24 px. |
| `polices` | Piles CSS pour `titre`, `ui` (texte courant), `label` (étiquettes, boutons), `code` ; `null` = polices de Windows. Les polices embarquées sont déclarées dans `page/polices.css` (familles préfixées `GZ …`, fichiers OFL dans `page/polices/`, licences dans `LICENCES.md`). Un paquet peut aussi embarquer les siennes dans son dossier avec un `@font-face` dans son `univers.css`. |
| `nuances` | Facultatif : quelques accents proposés à part dans Personnaliser (le phosphore du Terminal). |
| `drapeaux.boot` | La séquence d'allumage (textes `textes.boot`). |
| `drapeaux.decor` | Un décor animé (Personnaliser montre alors l'interrupteur « Décor animé »). |
| `drapeaux.lueur` | Indicatif : l'univers utilise des lueurs (`--glow`). |
| `drapeaux.balayage` | Lignes de balayage d'écran cathodique : l'outil de contraste vérifie le texte derrière elles ; Personnaliser montre « Effet écran cathodique » (`data-crt`). |
| `drapeaux.effets` / `drapeaux.sons` / `drapeaux.musique` | Le paquet a un `effets.js` / un `sons.js` / un `musique.js`. |
| `contrastesLocaux` | Facultatif : `[["nom", "#texte", "#fond"], …]`, les couleurs fixes d'une surface propre à l'univers (parchemin, boîte de dialogue…) ; `contraste.cjs` exige 4,5:1. |
| `apercu` | Petit gabarit HTML de sa carte dans Personnaliser. Seuls `<i>`, `<b>`, `<em>`, `<span>`, `<br>`, les attributs `class` et `data-t`, et du texte sont gardés. Styles dans `apercu.css`, sous `[data-apercu="mon-univers"]`. |

### La palette

Mêmes jetons qu'un thème de « Sobre ». Chaque jeton est :

- une couleur `"#rrggbb"` ;
- `"accent"` : la couleur d'accent choisie ;
- `"@autre"` : la valeur d'un jeton déjà défini plus haut (par exemple `"@accent2"`) ;
- `{ "l": 0.13, "c": 0.03 }` : une couleur OKLCH de clarté `l` et de chroma `c`, **dans la teinte de l'accent** (`"h"` pour
  une teinte fixe ; `"cf": 0.8` à la place de `c` = 80 % de la chroma de l'accent) — la palette suit alors l'accent ;
- `{ "proche": 200, "ecart": 45, "si": "#ff2bd6", "sinon": "#19f0ff" }` : `si` quand l'accent est à moins de `ecart`
  degrés de la teinte `proche`, sinon `sinon` (second néon du Cyberpunk).

Jetons : `bg` (fond), `elev1` (panneaux), `elev2` (champs, survol), `elev3` (éléments actifs), `surface` (cartes, bulles),
`text`, `muted`, `border`, `accent2` (facultatif, seconde couleur), `success`, `warning`, `danger`, `info`,
`kinds` (`lecture`, `commande`, `modif`, `recherche`, `agent` : couleurs des types d'action), `addBg`, `addFg`, `delBg`,
`delFg` (diff), `code` (blocs de code).

Le moteur ajuste ensuite l'accent et les couleurs de texte pour tenir le contraste AA. **Vérifiez toujours** avec
`node scripts/contraste.cjs` : il mesure chaque univers avec chaque accent proposé, et doit finir sans échec.

### Les textes

```json
"textes": {
  "statut": { "pret": "EN LIGNE", "travail": "ACTIF", "attente": "EN ATTENTE", "erreur": "DÉFAUT" },
  "codes": { "laterale": "NAV·01", "centre": "COM·02", "activite": "TLM·03" },
  "verrou": "VERROUILLÉ",
  "lectures": [["SYS·CLAUDE", "◉ {statut}"], ["ACTIONS", "{actions}"], ["DURÉE", "{duree}"], ["LIAISON", "{lien}"]],
  "salut": { "titre": "FORGE // systèmes prêts", "sous": "Que construisons-nous aujourd’hui ?", "brief": "BRIEF" },
  "celebration": { "tests": ["MISSION ACCOMPLIE", "TOUS LES TESTS AU VERT"], "fin": ["TÂCHE TERMINÉE", "SYSTÈMES PRÊTS"] },
  "boot": { "titre": "FORGE // INITIALISATION", "lignes": [["NOYAU CLAUDE", "OK"], ["LIAISON LOCALE", "OK"]] },
  "decode": "scramble",
  "jauge": "segments",
  "inviteSons": "Activer les sons de l'armure ?",
  "aideAccent": "Recolore la lueur des hologrammes."
}
```

- `statut` : mots des lectures d'en-tête (décoratifs ; l'état réel reste annoncé par la pastille en français simple).
- `codes` : petites étiquettes posées dans les coins des panneaux (`.code-panneau`).
- `verrou` : libellé du réticule qui suit l'action en cours.
- `lectures` : instruments de l'en-tête ; `{statut}`, `{actions}`, `{duree}`, `{lien}` sont remplacés par les **vraies**
  valeurs (jamais de chiffres inventés).
- `salut` : l'écran d'accueil (`brief` préfixe les suggestions : « BRIEF 01 »).
- `celebration` : titre et sous-titre quand les tests passent (`tests`) ou qu'un tour se termine (`fin`).
- `decode` : comment les titres apparaissent : `scramble`, `glitch`, `frappe` ou rien.
- `jauge` : `segments` (barre de segments) ou `texte` (`[######....] 06/10`).

### Les styles (`univers.css`)

- Tout sous `:root[data-univers="mon-univers"]` (le test `tests/univers.test.js` refuse une feuille qui vise un autre
  univers). Le socle commun à tous les univers non « Sobre » est dans `page/univers.css` (étiquettes en capitales,
  lectures d'en-tête, réticule, jauge, démarrage, célébrations…) : votre feuille le complète ou le contredit.
- Toujours les jetons (`var(--text)`, `var(--accent)`, `var(--surface)`…), jamais une couleur de texte en dur qui n'ait
  pas été vérifiée. Couleurs fixes permises pour le décor (fonds, motifs, lueurs sans texte).
- Mouvement : `transform` et `opacity`, rapide pour l'interface, lent pour le décor ; **rien ne clignote plus de 3 fois
  par seconde** ; le garde-fou « moins d'animations » de `theme.css` coupe tout sans retirer le style.
- Éléments utiles : `.fond-base`, `.fond-voile`, `.fond-grain`, `.fond-grille`, `.fond-anneaux`, `.fond-decor` (le canvas
  du décor), les panneaux `.laterale`, `.entete`, `.centre`, `.activite`, `.tiroir`, les messages `.carte-claude`,
  `.bulle-vous`, `.avatar`, les autorisations `.autor` (`[data-risque="lecture|verifier|attention"]` ; « attention » =
  action irréversible, à garder rouge et évidente), la pastille `.pastille-statut[data-etat]`, les cartes d'activité
  `.carte`, le composeur `.composeur`, la palette `.palette`, la célébration `.celeb-scene`, `.celeb-titre`.
- **Hologramme** : la barre `.holo-barre`, la vue `.holo-scene` (lignes `.holo-balayage`), les étiquettes
  `.holo-etiquette`, l'infobulle `.holo-infobulle`, la fiche `.holo-fiche` (`page/hologramme.css`) ; la scène elle-même se
  règle par les jetons `hologramme` du manifeste (plus bas).
- **Mini-HUD** (fenêtre flottante de 320 × 200, `page/mini-hud.css`) : votre feuille y est recopiée, avec
  `<html class="mini-hud">` et le même `data-univers`. Son réacteur est votre indicateur `.orbite` (celui de « Claude
  travaille… »), réduit (`zoom`) et figé hors travail : dessinez-le pour qu'il reste lisible à 26-40 px. Le contenu est
  sous `.mh[data-etat="pret|travail|attente|erreur"]` (`.mh-statut`, `.mh-phrase`, `.mh-commande`, `.mh-choix .btn`).

## `effets.js`

Un module ES dont l'export par défaut a tout ou partie de ces fonctions (une erreur dans un paquet ne casse jamais
l'interface : elle est attrapée et signalée dans la console) :

```js
export default {
  monter(ctx) {},          // l'univers devient actif (et à chaque changement du décor ou des animations)
  demonter() {},           // l'univers est quitté : tout retirer, tout arrêter
  celebrer(type, info) {}, // type « tests », « fin », « niveau » (passage de Mark) ou « trophee » ;
                           // info = { scene, titre, sous, mouvementReduit, calque }
  etat(e) {},              // « pret », « occupe », « attente » (autorisation demandée) ou « erreur »
};
```

`ctx` donne :

| | |
|---|---|
| `univers` | L'identifiant de l'univers monté (le nom de son dossier). |
| `canvas`, `canvas2d()` | Le canvas plein écran du décor et son contexte 2D (déjà à la bonne taille). |
| `boucle(fn)` | Lance le dessin du décor : `fn(t, dt)` est appelée ≈ 30 fois par seconde, **en pause quand la fenêtre est cachée** et **une seule fois (image fixe) si moins d'animations**. Rend la fonction d'arrêt. |
| `decorActif()` | Vrai si le paquet a un décor et que l'utilisateur ne l'a pas coupé. |
| `mouvementReduit()` | Moins d'animations demandé (Windows ou Personnaliser). |
| `couleur('--glow')` | Valeur d'une variable CSS du thème. |
| `souris` | `{ cx, cy }` : position lissée de la souris (de −0,5 à 0,5), pour une parallaxe douce. |
| `redimensionne()` | Vrai une fois après un redimensionnement de la fenêtre. |
| `fond`, `racine` | L'élément `.fond` et `<html>`. |

`info.calque(dessin, { duree, echelle })` pose un canvas plein écran dans la célébration et rappelle
`dessin(g, s, dt)` à chaque image (contexte 2D déjà effacé et à l'échelle : on dessine en pixels CSS ; `s` = secondes
écoulées, `dt` = pas en secondes). Le moteur s'occupe du reste : durée plafonnée à 1,2 s, densité de l'écran (1,5 au
plus ; `echelle: 0.5` pour de gros pixels nets), aucun clic intercepté, rien si moins d'animations, canvas retiré à la
fin et remplacé si une autre célébration arrive. Rend vrai si le calque est lancé.

```js
celebrer(type, { scene, calque }) {
  const r = scene.getBoundingClientRect();
  calque((g, s) => { g.globalAlpha = 1 - s / 1.2; g.fillRect(r.left, r.top - s * 80, 12, 12); });
}
```

Règles : décor lent et pâle (il ne doit jamais attirer l'œil plus que le texte), rien qui clignote vite, célébrations
de moins d'1,2 s et jamais bloquantes (pas de clic intercepté), rien quand `mouvementReduit()`.

## `sons.js`

Un module ES dont l'export par défaut est une fonction qui reçoit les briques du moteur WebAudio commun
(`page/sons.js`) et rend la palette :

```js
export default function sons({ note, bruit, arpege, courbeSale }) {
  return {
    clic: (c, t) => note(c, t, { f: 2600, dur: 0.03, gain: 0.025 }),
    succes: (c, t) => arpege(c, t, [880, 1108.7, 1318.5], 0.07, { dur: 0.5, gain: 0.05 }),
    // …
  };
}
```

Sons : `clic` (bouton), `verrou` (le réticule se pose), `debut` (Claude commence, allumage), `fin` et `succes`
(tour terminé, tests au vert), `alerte` et `alerteForte` (autorisation, action irréversible), `microOn` / `microOff`,
`erreur`, `confirmation` / `refus` (réponse à une autorisation), `frappe` (facultatif : pendant que Claude écrit),
`niveau` (passage de Mark) et `trophee` (trophée obtenu), facultatifs : la palette de base en a.
Un son absent prend celui de la palette de base. `note(c, t, { f, f2, type, dur, gain, attaque, filtre: { f, type }, q,
detune, sale })` joue une note (glissando `f → f2`), `bruit(c, t, { dur, gain, f, type })` un souffle filtré,
`arpege(c, t, [fréquences], pas, options)` une suite de notes. Les sons sont **coupés par défaut** ; ils doublent
toujours un état déjà visible, jamais une information seule. Restez courts (≤ 0,6 s) et doux (`gain` ≤ 0,08).

## `musique.js`

L'ambiance musicale de l'univers, **composée en direct** par le moteur de FORGE (`page/musique.js`, notes calculées par
`page/musique-logique.js`) : aucun fichier audio, aucun droit. Un module ES dont l'export par défaut est un objet de
données (ou une fonction sans argument qui le rend). Rien n'est joué tant que l'utilisateur n'a pas lancé la musique.

```js
export default {
  titre: 'Nappes du réacteur',        // affiché dans le lecteur
  tempo: 84,                          // 30 à 220 bpm
  temps: 4, pas: 4,                   // 4 temps de 4 pas : 16 pas par mesure (défauts)
  swing: 0.1,                         // 0 à 0,4 : contretemps retardés (lofi, groove)
  humain: 0.008,                      // flottement aléatoire des attaques, en secondes (0,03 au plus)
  tonique: 'D2', mode: 'eolien',      // ionien, dorien, phrygien, lydien, mixolydien, eolien, harmonique,
                                      // pentaMajeure, pentaMineure, blues, hirajoshi, insen
  progressions: [[1, 6, 3, 7], [1, 4, 6, 5]], // degrés ; '5M' majeur forcé, '4m' mineur forcé, 'b7' accord emprunté
  accordParMesures: 2,                // un accord toutes les 2 mesures
  tailleAccord: 4,                    // 3 notes, 4 (septièmes) ou 5 (neuvièmes)
  instruments: {
    nappe: { type: 'synth', ondes: ['sawtooth', 'sawtooth'], desaccord: 9, env: { a: 1.8, d: 1, s: 0.8, r: 2.8 },
             filtre: { type: 'lowpass', f: 700 }, gain: 0.1, reverb: 0.5 },
  },
  couches: { nappe: { type: 'accords', instrument: 'nappe', motif: 'x---------------', centre: 'D4' } },
  sections: [
    { nom: 'Intro', mesures: 8, couches: ['nappe'] },
    { nom: 'A', mesures: 16, couches: ['nappe', 'basse'], facultatives: ['arpege'], progression: 0 },
  ],
  reprise: 1,                         // après le premier passage, on repart de cette section (pas de l'intro)
  effets: { reverb: { duree: 2.5, niveau: 0.6, clarte: 4200 }, delai: { temps: 0.75, retour: 0.35, niveau: 0.5, coupe: 3000 } },
  gain: 1,                            // niveau d'ensemble (0,05 à 2), pour s'aligner sur les autres univers
};
```

**Instruments** (recettes de synthèse ; pour tous : `gain`, `pan` de −1 à 1, envois `reverb` et `delai` de 0 à 1) :

| `type` | Pour | Réglages |
|---|---|---|
| `synth` | nappes, basses, arpèges, mélodies, bourdons, chants de baleine, bulles | `ondes` (sine, triangle, sawtooth, square ; 1 à 3), `rapports` (multiplicateur de fréquence par onde), `desaccord` (cents), `env` {a, d, s, r}, `filtre` {type, f, q, env (Hz ajoutés à l'attaque), duree, suivi}, `vibrato` {f, prof en cents}, `glisse` (rapport de fréquence atteint) et `dureeGlisse` |
| `pince` | luth, harpe, koto, kalimba, marimba, piano | `onde`, `harmoniques` [[rapport, niveau]…] (rapports entiers : une seule forme d'onde ; inharmoniques : un sinus chacun), `decroissance`, `brillance` (Hz), `q`, `flottement` (cents) |
| `cloche` | cloches, verre, piano électrique (synthèse FM) | `rapport`, `indice`, `indiceFin`, `decroissance` |
| `kick` | grosse caisse | `depart` puis `f` (Hz), `chute`, `duree` |
| `bruit` | caisse claire, charleston, shaker, tic-tac | `bruit` (blanc, rose, craquement, gouttes), `filtre`, `duree`, `corps` (Hz : un peu de ton), `flottementFiltre` |
| `tambour` | tambour parlant, toms, djembé, conga | `f`, `glisses` (rapports tirés au hasard : la hauteur monte ou descend), `duree`, `attaqueHaute`, `peau` |
| `nappe` | pluie, eau, vent, vinyle, ventilation | `bruit`, `filtre`, `lfo` {f, prof}, `attaque` |

**Couches** (ce que joue un instrument ; pour toutes : `instrument`, `vel`, `flou` (écart de vélocité), `legato`,
`proba` (chance de chaque note), `octave`, `centre` (note autour de laquelle se placent les notes), `chaque` et
`decalage` (une mesure sur N), `remplissage` (motif de la dernière mesure d'une section)) :

| `type` | Joue | Motif et réglages |
|---|---|---|
| `accords` | l'accord en cours, rapproché du `centre` (`notes`, `egrene` en secondes pour un accord égrené) | `motif` ou `motifs` (un tiré par mesure) : `X` accent, `x` note, `o` note douce, `.` silence, `-` tenue ; un motif plus long que la mesure s'étire (`'x' + '-'.repeat(31)` avec `chaque: 2` : une note de deux mesures) |
| `basse`, `ostinato` | des degrés de l'accord | chiffres : `1` fondamentale, `3` tierce, `5` quinte, `7` septième, `8` octave, `9` neuvième, `2 4 6` notes de passage |
| `arpege` | les notes de l'accord à tour de rôle | `ordre` (montant, descendant, aller-retour, hasard), `octaves` |
| `melodie` | une phrase tirée à chaque passage, rejouée dans la section (question et réponse) | `densite`, `mesures` (longueur de la phrase), `gamme` (la pentatonique du mode, par exemple) |
| `rythme` | des frappes (percussions) | motif ; les accents `X` restent même quand `proba` est sous 1 |
| `nappe` | une note tenue par mesure, qui chevauche la suivante (texture, bourdon) | `note` (fixe, sinon la tonique ; `'accord'` : la fondamentale de l'accord), `chevauchement` |
| `ponctuel` | des notes rares tirées dans la gamme (bulles, bips, baleines, cloches) | `proba` par pas, `grille`, `etendue`, `duree` (en temps) |

**Variation** : les sections s'enchaînent ; à chaque nouveau passage, la progression (si la section n'impose pas la
sienne), les couches `facultatives` (pile ou face, `proba` de la section) et les mélodies sont tirées à nouveau. Une
même graine rend la même musique (tests) ; le lecteur en tire une par séance et « Suivante » en tire une autre.

**Règles** : douce (le moteur limite le niveau ; visez un RMS d'environ −20 dBFS à volume plein avec `gain`), peu de
notes simultanées (un filtre qui bouge coûte une note entière ; un filtre fixe est partagé par l'instrument), une
réverbération algorithmique commune (pas de convolution). Vérifier : `npm test` (description valide, notes dans la
gamme, musique qui ne tourne pas en boucle courte), puis écouter l'univers avec le lecteur de l'en-tête. Le lecteur se
restyle sous votre `[data-univers]` : `.lecteur`, `.lecteur-titre`, `.lecteur-panneau`.

## L'hologramme (`hologramme`)

Facultatif : le style de la constellation 3D du projet (onglet **Hologramme**, `page/hologramme.js`). Un univers sans ce
champ prend les défauts (lueurs à l'accent, grille au sol) ; un univers clair passe toujours en fusion `normale` (une
lueur additive disparaît sur un fond clair). Une valeur invalide prend le défaut, sans erreur.

```json
"hologramme": { "noeud": "accent", "dossier": "texte", "lien": "accent", "lecture": "accent", "lienOpacite": 0.2,
  "lueur": 1, "fusion": "additive", "forme": "lueur", "decor": ["anneau", "grille"], "balayage": true, "rotation": 0.06 }
```

| Jeton | Sens | Défaut |
|---|---|---|
| `noeud`, `dossier`, `lien` | Couleurs des fichiers au repos, des dossiers, des liens | `accent`, `texte`, `accent` |
| `lecture`, `modif`, `recherche`, `commande`, `agent` | Couleur d'un fichier lu (il s'allume), modifié (impulsion chaude + onde), trouvé par une recherche, cité par une commande, piste d'un sous-agent | la couleur du même type d'action (`--kind-…`) |
| `lienOpacite` | Opacité des liens au repos (0,03 à 0,8) | 0,22 |
| `lueur` | Force du halo autour des points (0 à 1,5) | 0,8 |
| `taille` | Taille des points (0,4 à 2,5) | 1 |
| `fusion` | `additive` (lumière : les points s'ajoutent, pour les fonds sombres) ou `normale` (encre, pour les fonds clairs et les graphes nets) | `additive` |
| `forme` | `lueur` (cœur net + halo), `point` (disque net), `anneau` (phosphore), `carre`, `cube` (un cube ombré par nœud, voxels) | `lueur` |
| `decor` | Jusqu'à 4 parmi `grille` (cercles au sol), `anneau` (socle à graduations qui tourne), `sol-neon` (sol quadrillé qui défile), `plancton` (particules qui dérivent et luisent), `etoiles` (champ d'étoiles lointain) | `["grille"]` |
| `balayage` | Lignes horizontales d'écran holographique par-dessus la vue (immobiles) | `false` |
| `pixel` | 1 = net ; 2 à 4 = image rendue en gros pixels (8-bit) | 1 |
| `rotation` | Vitesse de la rotation automatique, en radians par seconde (0 à 0,3) ; jamais avec « moins d'animations » | 0,05 |
| `fond` | `transparent` (le fond du panneau, avec un léger halo d'accent) ou une couleur `#rrggbb` | `transparent` |

Couleurs : `#rrggbb`, ou un nom qui suit le thème : `accent`, `accent2`, `texte`, `discret`, `bordure`, `lecture`,
`modif`, `recherche`, `commande`, `agent`. Les libellés de l'hologramme (dossiers, infobulle, fiche) sont du HTML
ordinaire aux couleurs du thème : le contrôle de contraste de l'univers les couvre.

## Recettes (tirées des univers livrés)

Tout passe par l'interface ci-dessus ; aucun univers n'a de cas particulier dans le cœur de FORGE.

- **Univers clair** (`"mode": "clair"`, « Jardin zen ») : le moteur passe `data-mode="clair"` et les ombres claires ;
  la feuille n'a qu'à garder des panneaux pâles et des traits d'encre. `contraste.cjs` mesure de la même façon.
- **Remplacer un libellé décoratif** : le bandeau `.autor-alerte` est `aria-hidden` ; on peut cacher
  `.autor-alerte-texte` et poser son propre texte en `::after` (« Alerte de profondeur », plaque « Danger » du
  Steampunk), ou ajouter un sceau / un pense-bête en pseudo-élément. La question, l'explication et la pastille `.risque`
  restent : c'est elles que l'on lit, et **rien ne doit passer dessus**, à aucune largeur (le panneau peut être étroit,
  le chemin du dossier long, la commande courte). Un décor posé à une position fixe recouvre tôt ou tard le texte :
  mettez-le dans le flux (le sceau du Jardin zen est le `::after` du bandeau, la plaque du Steampunk le premier élément
  de la carte), ou réservez-lui sa place (le pense-bête du Café lofi : `padding-right` du bandeau). Déclarez les couleurs de ces surfaces dans
  `contrastesLocaux`.
- **Réagir à un type d'action** : les cartes d'activité portent `k-<type>` et `data-statut` ; « Abysses » fait partir un
  ping de sonar de `.carte.k-recherche[data-statut="cours"] .res-icone` (CSS) et son décor regarde le même sélecteur.
- **Jauge autrement qu'en segments** : les segments `.jauge i.plein` se remplissent dans l'ordre ;
  `.jauge:has(> i:nth-child(6).plein)` vaut donc « au moins la moitié ». Le Steampunk en tire l'aiguille d'un manomètre.
- **Animation d'un tracé** : une variable `@property` (nom propre à l'univers) animée dans un masque `conic-gradient`
  dessine l'ensō du Jardin zen ; « moins d'animations » le fige comme le reste.
- **Décor qui suit Claude** : `etat(e)` reçoit « occupe » ; le décor rapproche doucement son intensité de la cible
  (les lueurs des Abysses s'éveillent en 2 s, les engrenages du Steampunk démarrent et s'arrêtent en douceur).
- **Famille « Calme »** : pas de séquence d'allumage (`boot: false`), titres sans effet (`decode: null`), décor lent et
  pâle, célébration d'un seul geste (une feuille, des bulles, de la vapeur, un cœur), sons doux.

## Vérifier un univers

1. `npm test` (manifestes valides, fichiers présents, feuille bien délimitée).
2. `node scripts/contraste.cjs` : AA partout, avec chaque accent.
3. Regarder l'univers : `…&univers=mon-univers&boot=0` dans l'adresse (accueil, une conversation, une autorisation
   « Attention », Personnaliser), et avec « moins d'animations ».
