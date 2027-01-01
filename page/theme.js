/* FORGE — moteur de thème (repris tel quel de la maquette).
 *
 * Script classique (pas un module ES : la maquette s'ouvre en file://, où les modules sont bloqués).
 * Dans le navigateur il expose `window.Theme` ; dans Node, `module.exports` (outil de contraste).
 *
 * Démarrage sans flash, dans <head>, AVANT les feuilles de style :
 *   <script src="theme.js"></script>
 *   <script>Theme.appliquerAuDemarrage()</script>
 *
 * Univers (réglage `univers`, attribut data-univers sur <html>) : « sobre » = les préréglages ci-dessous ;
 * « hud », « cyberpunk », « station », « terminal » = palettes calculées depuis l'accent (paletteUnivers),
 * polices embarquées (polices/), styles dans univers.css, effets et sons dans effets.js et sons.js.
 *
 * Palettes reprises (valeurs officielles, licences libres) :
 *   Dark Modern, Light Modern — thèmes par défaut de VS Code (https://github.com/microsoft/vscode, MIT)
 *   Catppuccin (Mocha, Latte) — https://github.com/catppuccin/catppuccin — MIT
 *   Tokyo Night — https://github.com/folke/tokyonight.nvim — Apache-2.0
 *   Rosé Pine — https://github.com/rose-pine/rose-pine-theme — MIT
 *   Dracula — https://draculatheme.com — MIT
 *   Nord — https://www.nordtheme.com — MIT
 *   Gruvbox — https://github.com/morhetz/gruvbox — MIT
 *   Solarized — https://ethanschoonover.com/solarized — MIT
 *   GitHub Primer — https://github.com/primer/primitives — MIT
 * Quelques teintes « muted » / bordures / fonds de diff sont dérivées des palettes pour tenir le contraste AA.
 */
(function (racine) {
  'use strict';

  const CLE = 'mon-editeur.theme';
  const CLE_THEMES = 'mon-editeur.mes-themes';
  const VERSION = 2;
  const SOMBRE_TEXTE = '#101218';

  // ───────────────────────── Couleurs ─────────────────────────

  function hexVersRgb(hex) {
    let h = String(hex || '').trim().replace(/^#/, '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    if (!/^[0-9a-f]{6}$/i.test(h)) return null;
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  }
  function rgbVersHex(rgb) {
    return '#' + rgb.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');
  }
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const delin = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

  function luminance(hex) {
    const rgb = hexVersRgb(hex);
    if (!rgb) return 0;
    const [r, g, b] = rgb.map(lin);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  /** Rapport de contraste WCAG 2.x entre deux couleurs hex. */
  function contraste(a, b) {
    const la = luminance(a), lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }
  function versOklch(hex) {
    const [r, g, b] = hexVersRgb(hex).map(lin);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return { l: L, c: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
  }
  function oklchVersRgb(l, c, h) {
    const a = c * Math.cos((h * Math.PI) / 180), b = c * Math.sin((h * Math.PI) / 180);
    const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [
      4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
      -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
      -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
    ].map(delin);
  }
  /** OKLCH → hex, en réduisant la chroma jusqu'à rentrer dans le gamut sRGB. */
  function depuisOklch(l, c, h) {
    for (let cc = c; cc > 0; cc -= 0.004) {
      const rgb = oklchVersRgb(l, cc, h);
      if (rgb.every((v) => v >= -0.001 && v <= 1.001)) return rgbVersHex(rgb);
    }
    return rgbVersHex(oklchVersRgb(l, 0, h));
  }
  const pireContraste = (couleur, fonds) => Math.min(...[].concat(fonds).map((f) => contraste(couleur, f)));

  /**
   * Déplace la clarté OKLCH de `couleur` jusqu'à atteindre `cible` contre tous les `fonds`.
   * Sens : s'éloigner du fond (plus clair sur fond sombre, plus foncé sur fond clair).
   * @returns {{hex: string, ajuste: boolean, ratio: number}}
   */
  function ajusterContraste(couleur, fonds, cible) {
    fonds = [].concat(fonds);
    let ratio = pireContraste(couleur, fonds);
    if (ratio >= cible) return { hex: couleur, ajuste: false, ratio };
    const fondSombre = luminance(fonds[0]) < 0.2;
    const { l, c, h } = versOklch(couleur);
    let hex = couleur;
    for (let i = 1; i <= 100; i++) {
      const nl = Math.min(1, Math.max(0, l + (fondSombre ? 0.01 : -0.01) * i));
      hex = depuisOklch(nl, c, h);
      ratio = pireContraste(hex, fonds);
      if (ratio >= cible || nl === 0 || nl === 1) break;
    }
    return { hex, ajuste: true, ratio };
  }
  /** Couleur de texte la plus lisible sur `fond` : blanc ou presque-noir. */
  function texteSur(fond) {
    return contraste('#ffffff', fond) >= contraste(SOMBRE_TEXTE, fond) ? '#ffffff' : SOMBRE_TEXTE;
  }
  /** Éloigne `couleur` de `texte` (en clarté) jusqu'à `cible`. */
  function eloignerDe(couleur, texte, cible) {
    const { l, c, h } = versOklch(couleur);
    const versBas = luminance(texte) > 0.5;
    let hex = couleur;
    for (let i = 0; i <= 100; i++) {
      const nl = Math.min(1, Math.max(0, l + (versBas ? -0.01 : 0.01) * i));
      hex = depuisOklch(nl, c, h);
      if (contraste(hex, texte) >= cible || nl === 0 || nl === 1) break;
    }
    return hex;
  }

  /**
   * Accent lisible : ≥ 3:1 contre le fond (composant d'interface), texte posé dessus ≥ 4.5:1,
   * et une variante « texte » ≥ 4.5:1 contre les panneaux.
   */
  function preparerAccent(accent, p) {
    const fonds = [p.bg, p.elev1, p.surface];
    const a1 = ajusterContraste(accent, fonds, 3).hex;
    const candidats = [
      ['#ffffff', eloignerDe(a1, '#ffffff', 4.5)],
      [SOMBRE_TEXTE, eloignerDe(a1, SOMBRE_TEXTE, 4.5)],
    ].map(([texte, hex]) => ({
      texte, hex,
      ecart: Math.abs(versOklch(hex).l - versOklch(a1).l),
      ok: contraste(hex, texte) >= 4.5 && pireContraste(hex, fonds) >= 3,
    }));
    const valides = candidats.filter((x) => x.ok).sort((x, y) => x.ecart - y.ecart);
    const choix = valides[0] || candidats.sort((x, y) => contraste(y.hex, y.texte) - contraste(x.hex, x.texte))[0];
    const texte = ajusterContraste(choix.hex, fonds, 4.5).hex;
    return {
      accent: choix.hex,
      surAccent: choix.texte,
      accentTexte: texte,
      ajuste: choix.hex.toLowerCase() !== String(accent).toLowerCase(),
      ratio: contraste(choix.hex, choix.texte),
    };
  }

  // ───────────────────────── Préréglages ─────────────────────────
  // bg = fond de la page, elev1 = panneaux, elev2 = champs / survol, elev3 = éléments actifs,
  // surface = cartes et bulles, code = blocs de code.

  const PRESETS = [
    // Thèmes par défaut de VS Code (theme-defaults, MIT) : éditeur, barres et bordures aux valeurs d'origine ;
    // bg = éditeur, elev1 = barre d'activité / latérale / panneau / barre d'état, elev2 = champs, elev3 = sélection.
    {
      id: 'dark-modern', nom: 'Dark Modern', mode: 'sombre',
      bg: '#1f1f1f', elev1: '#181818', elev2: '#313131', elev3: '#37373d', surface: '#202020',
      text: '#cccccc', muted: '#9d9d9d', border: '#2b2b2b', accent: '#0078d4',
      success: '#2ea043', warning: '#cca700', danger: '#f85149', info: '#3794ff',
      kinds: { lecture: '#4daafc', commande: '#c586c0', modif: '#e2c08d', recherche: '#4ec9b0', agent: '#d7ba7d' },
      addBg: '#23361f', addFg: '#81b88b', delBg: '#4b1f1f', delFg: '#f28b82', code: '#181818',
    },
    {
      id: 'light-modern', nom: 'Light Modern', mode: 'clair',
      bg: '#ffffff', elev1: '#f8f8f8', elev2: '#ffffff', elev3: '#e4e6f1', surface: '#ffffff',
      text: '#3b3b3b', muted: '#616161', border: '#e5e5e5', accent: '#005fb8',
      success: '#2ea043', warning: '#bf8803', danger: '#e51400', info: '#1a85ff',
      kinds: { lecture: '#005fb8', commande: '#af00db', modif: '#895503', recherche: '#267f99', agent: '#a31515' },
      addBg: '#e6f2ca', addFg: '#2b6a0b', delBg: '#ffdcd7', delFg: '#a1260d', code: '#f8f8f8',
    },
    {
      id: 'nuit', nom: 'Nuit FORGE', mode: 'sombre',
      bg: '#0d1118', elev1: '#141a24', elev2: '#1b2331', elev3: '#243042', surface: '#18202c',
      text: '#e8ecf4', muted: '#9ca6b8', border: '#283345', accent: '#f5994b',
      success: '#4cc38a', warning: '#f2b84b', danger: '#f0716c', info: '#6cb6ff',
      kinds: { lecture: '#6cb6ff', commande: '#b392f0', modif: '#f5994b', recherche: '#4fd1c5', agent: '#f283b6' },
      addBg: '#16301f', addFg: '#7ee2a8', delBg: '#3a1b20', delFg: '#ff9b97', code: '#0a0e14',
    },
    {
      id: 'aube', nom: 'Aube', mode: 'clair',
      bg: '#f3ece0', elev1: '#fffcf6', elev2: '#f4ede1', elev3: '#e9dfce', surface: '#fffdf9',
      text: '#29241f', muted: '#645a4f', border: '#e3d8c5', accent: '#2f7d54',
      success: '#2a7a46', warning: '#8f5f00', danger: '#bc3a30', info: '#2f6fb3',
      kinds: { lecture: '#2f6fb3', commande: '#7a4fc0', modif: '#b25e12', recherche: '#127a72', agent: '#b23a7c' },
      addBg: '#dcf0df', addFg: '#1d6b38', delBg: '#fae0dc', delFg: '#a3302a', code: '#f5efe4',
    },
    {
      id: 'mocha', nom: 'Catppuccin Mocha', mode: 'sombre',
      bg: '#11111b', elev1: '#1e1e2e', elev2: '#313244', elev3: '#45475a', surface: '#181825',
      text: '#cdd6f4', muted: '#a6adc8', border: '#313244', accent: '#cba6f7',
      success: '#a6e3a1', warning: '#f9e2af', danger: '#f38ba8', info: '#89b4fa',
      kinds: { lecture: '#89b4fa', commande: '#cba6f7', modif: '#fab387', recherche: '#94e2d5', agent: '#f5c2e7' },
      addBg: '#233229', addFg: '#a6e3a1', delBg: '#3b2330', delFg: '#f38ba8', code: '#11111b',
    },
    {
      id: 'latte', nom: 'Catppuccin Latte', mode: 'clair',
      bg: '#dce0e8', elev1: '#eff1f5', elev2: '#e6e9ef', elev3: '#ccd0da', surface: '#f6f7fa',
      text: '#4c4f69', muted: '#5c5f77', border: '#ccd0da', accent: '#8839ef',
      success: '#40a02b', warning: '#df8e1d', danger: '#d20f39', info: '#1e66f5',
      kinds: { lecture: '#1e66f5', commande: '#8839ef', modif: '#fe640b', recherche: '#179299', agent: '#ea76cb' },
      addBg: '#d9ecd6', addFg: '#40a02b', delBg: '#f5d6dc', delFg: '#d20f39', code: '#e6e9ef',
    },
    {
      id: 'tokyo', nom: 'Tokyo Night', mode: 'sombre',
      bg: '#16161e', elev1: '#1a1b26', elev2: '#24283b', elev3: '#292e42', surface: '#1f2335',
      text: '#c0caf5', muted: '#9aa5ce', border: '#292e42', accent: '#7aa2f7',
      success: '#9ece6a', warning: '#e0af68', danger: '#f7768e', info: '#7dcfff',
      kinds: { lecture: '#7dcfff', commande: '#9d7cd8', modif: '#ff9e64', recherche: '#73daca', agent: '#bb9af7' },
      addBg: '#20303b', addFg: '#9ece6a', delBg: '#37222c', delFg: '#f7768e', code: '#16161e',
    },
    {
      id: 'rosepine', nom: 'Rosé Pine', mode: 'sombre',
      bg: '#191724', elev1: '#1f1d2e', elev2: '#26233a', elev3: '#403d52', surface: '#21202e',
      text: '#e0def4', muted: '#908caa', border: '#2f2c44', accent: '#c4a7e7',
      success: '#9ccfd8', warning: '#f6c177', danger: '#eb6f92', info: '#9ccfd8',
      kinds: { lecture: '#9ccfd8', commande: '#c4a7e7', modif: '#f6c177', recherche: '#31748f', agent: '#ebbcba' },
      addBg: '#1d2d33', addFg: '#9ccfd8', delBg: '#36202e', delFg: '#eb6f92', code: '#16141f',
    },
    {
      id: 'dracula', nom: 'Dracula', mode: 'sombre',
      bg: '#21222c', elev1: '#282a36', elev2: '#343746', elev3: '#44475a', surface: '#2d2f3d',
      text: '#f8f8f2', muted: '#a8b0cf', border: '#3a3d4e', accent: '#bd93f9',
      success: '#50fa7b', warning: '#f1fa8c', danger: '#ff5555', info: '#8be9fd',
      kinds: { lecture: '#8be9fd', commande: '#bd93f9', modif: '#ffb86c', recherche: '#f1fa8c', agent: '#ff79c6' },
      addBg: '#243a2e', addFg: '#50fa7b', delBg: '#44252b', delFg: '#ff6e6e', code: '#191a21',
    },
    {
      id: 'nord', nom: 'Nord', mode: 'sombre',
      bg: '#2e3440', elev1: '#3b4252', elev2: '#434c5e', elev3: '#4c566a', surface: '#353c4a',
      text: '#eceff4', muted: '#c2cad8', border: '#4c566a', accent: '#88c0d0',
      success: '#a3be8c', warning: '#ebcb8b', danger: '#bf616a', info: '#81a1c1',
      kinds: { lecture: '#88c0d0', commande: '#81a1c1', modif: '#d08770', recherche: '#8fbcbb', agent: '#b48ead' },
      addBg: '#3d4a44', addFg: '#a3be8c', delBg: '#4a3a43', delFg: '#d68a91', code: '#2a2f3a',
    },
    {
      id: 'gruvbox', nom: 'Gruvbox Dark', mode: 'sombre',
      bg: '#1d2021', elev1: '#282828', elev2: '#3c3836', elev3: '#504945', surface: '#32302f',
      text: '#ebdbb2', muted: '#bdae93', border: '#3c3836', accent: '#fe8019',
      success: '#b8bb26', warning: '#fabd2f', danger: '#fb4934', info: '#83a598',
      kinds: { lecture: '#83a598', commande: '#d3869b', modif: '#fe8019', recherche: '#8ec07c', agent: '#fabd2f' },
      addBg: '#32361a', addFg: '#b8bb26', delBg: '#3c1f1e', delFg: '#fb4934', code: '#1d2021',
    },
    {
      id: 'solarized', nom: 'Solarized Light', mode: 'clair',
      bg: '#eee8d5', elev1: '#fdf6e3', elev2: '#f5efdc', elev3: '#e4ddc8', surface: '#fffbef',
      text: '#073642', muted: '#4d6168', border: '#e1dac5', accent: '#268bd2',
      success: '#859900', warning: '#b58900', danger: '#dc322f', info: '#2aa198',
      kinds: { lecture: '#268bd2', commande: '#6c71c4', modif: '#cb4b16', recherche: '#2aa198', agent: '#d33682' },
      addBg: '#e6ebc4', addFg: '#5f6e00', delBg: '#f7dccf', delFg: '#b02522', code: '#f5efdc',
    },
    {
      id: 'github', nom: 'GitHub Clair', mode: 'clair',
      bg: '#f6f8fa', elev1: '#ffffff', elev2: '#f6f8fa', elev3: '#eaeef2', surface: '#ffffff',
      text: '#1f2328', muted: '#59636e', border: '#d1d9e0', accent: '#0969da',
      success: '#1a7f37', warning: '#9a6700', danger: '#d1242f', info: '#0969da',
      kinds: { lecture: '#0969da', commande: '#8250df', modif: '#bc4c00', recherche: '#1b7c83', agent: '#bf3989' },
      addBg: '#dafbe1', addFg: '#1a7f37', delBg: '#ffebe9', delFg: '#cf222e', code: '#f6f8fa',
    },
  ];
  const PRESET = Object.fromEntries(PRESETS.map((p) => [p.id, p]));

  const ACCENTS = [
    { nom: 'Orange', hex: '#f5994b' }, { nom: 'Ambre', hex: '#eab308' }, { nom: 'Vert', hex: '#22a06b' },
    { nom: 'Menthe', hex: '#14b8a6' }, { nom: 'Ciel', hex: '#0ea5e9' }, { nom: 'Bleu', hex: '#3b82f6' },
    { nom: 'Indigo', hex: '#6366f1' }, { nom: 'Violet', hex: '#a855f7' }, { nom: 'Rose', hex: '#ec4899' },
    { nom: 'Corail', hex: '#fb7185' },
  ];

  // Dégradés : couleurs mêlées au fond du thème (s'adaptent au clair comme au sombre).
  const DEGRADES = {
    aurore: { nom: 'Aurore', taches: [['#2dd4bf', '12% 18%'], ['#a78bfa', '88% 8%'], ['#22c55e', '70% 95%']] },
    coucher: { nom: 'Coucher de soleil', taches: [['#fb923c', '10% 90%'], ['#f43f5e', '85% 75%'], ['#8b5cf6', '55% 5%']] },
    ocean: { nom: 'Océan', taches: [['#0ea5e9', '15% 10%'], ['#2563eb', '90% 85%'], ['#14b8a6', '40% 100%']] },
    foret: { nom: 'Forêt', taches: [['#22c55e', '8% 85%'], ['#0f766e', '90% 15%'], ['#a3e635', '60% 50%']] },
    neon: { nom: 'Néon', taches: [['#ec4899', '90% 10%'], ['#06b6d4', '10% 80%'], ['#8b5cf6', '50% 50%']] },
  };
  const IMAGES_INTEGREES = { brume: 'Brume', points: 'Points', vagues: 'Vagues' };

  const POLICES_UI = {
    systeme: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    segoe: '"Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif',
    arrondie: '"Segoe UI Variable Display", Nunito, Quicksand, "Varela Round", "Arial Rounded MT Bold", ui-rounded, system-ui, sans-serif',
  };
  const POLICES_CODE = {
    cascadia: '"Cascadia Code", "Cascadia Mono", Consolas, ui-monospace, monospace',
    consolas: 'Consolas, "Cascadia Mono", ui-monospace, monospace',
    courier: '"Courier New", Courier, ui-monospace, monospace',
  };
  const DENSITES = { compacte: 0.78, confortable: 1, spacieuse: 1.25 };

  // ───────────────────────── Univers ─────────────────────────
  // Un univers restyle TOUTE l'interface (formes, traits, polices, effets, sons), pas seulement les couleurs.
  // Chaque univers est un paquet (page/univers/<id>/, format décrit dans docs/univers.md) ; le registre
  // (univers/index.js, chargé avant ce script) donne leurs manifestes : nom, famille, polices, arrondi, et la recette
  // de leur palette, calculée depuis l'accent (l'accent choisi recolore la lueur du HUD, le phosphore du terminal…)
  // puis passée par les mêmes garde-fous de contraste que les préréglages. « sobre » = les préréglages ci-dessus.
  const SOBRE = { id: 'sobre', nom: 'Sobre', famille: 'Sobre', mode: 'variable', accroche: 'Façon éditeur de code', code: 'STD', arrondi: null, polices: null, drapeaux: {}, textes: {} };
  const registre = () => racine.Univers || null;
  function listeUnivers() { const R = registre(); return R ? R.liste() : [SOBRE]; }
  function universDe(id) { const R = registre(); return (R && (R.get(id) || R.get('sobre'))) || SOBRE; }
  const universExiste = (id) => { const R = registre(); return !!(R && typeof id === 'string' && R.get(id)); };

  /** Palette (même forme qu'un préréglage) d'un univers, calculée depuis son accent (recette du manifeste). */
  function paletteUnivers(id, accent) {
    const u = universDe(id);
    const a = hexVersRgb(accent) ? accent : u.accent;
    const base = { id: u.id, nom: u.nom, mode: u.mode === 'clair' ? 'clair' : 'sombre', accent: a };
    return { ...base, ...registre().evaluerPalette(u.palette, a, { versOklch, depuisOklch }) };
  }

  // ───────────────────────── Réglages ─────────────────────────

  function reglagesParDefaut() {
    return {
      version: VERSION,
      univers: universExiste('hud') ? 'hud' : 'sobre', // id d'un paquet de page/univers/ (« sobre » si le paquet manque)
      mode: 'sombre', // 'clair' | 'sombre' | 'systeme' (univers « sobre » seulement)
      presetSombre: 'dark-modern',
      presetClair: 'light-modern',
      accent: null, // null = accent du thème
      fond: { type: 'uni', degrade: 'aurore', anime: false, image: 'brume', voile: 0, flou: 0, grain: 0 },
      matiere: { verre: true, opacite: 0.78, ombres: true },
      texte: { taille: null, interligne: 1.6, police: 'systeme', code: 'cascadia', ligatures: true, policesUnivers: true },
      disposition: { densite: 'confortable', arrondi: null, largeurBulles: 72, panneau: 'droite', bulles: null, largeurPanneau: null, hauteurPanneau: null },
      anim: {
        animations: true, frappe: true,
        decor: true, demarrage: true, celebrations: true, crt: true, // effets des univers
        son: false, volume: 0.6, sonsProposes: false, // sons coupés tant que l'utilisateur ne les a pas allumés
        voix: false, voixVitesse: 1.05, voixNom: '',
        notifications: false, miniHudAuto: false, // alertes Windows et mini-HUD seul : coupés par défaut
      },
      // Musique : jamais lancée sans un geste de l'utilisateur. source : ambiance de l'univers, radio, mon dossier.
      musique: {
        source: 'ambiance', style: 'lofi', volume: 0.25, attenuer: true, suivreUnivers: true, auDemarrage: false,
        ambiance: '', // univers dont on garde l'ambiance quand « Suivre l'univers » est coupé
      },
      // Missions et trophées : affichage seulement (le serveur compte toujours). Dans « Sobre », célébrations discrètes.
      missions: { actif: true, celebrations: true, barreXp: true },
      // Voix locale (étape 5) : mains libres coupé par défaut ; dictée « auto » = locale dès que le modèle est là.
      voix: { mainsLibres: false, sensibilite: 0.5, eveil: 'basse', declencheur: 'mot', lireReponses: false, voixNom: '', vitesse: 1, dictee: 'auto', veilleMinutes: 10 },
    };
  }

  // Réglages « automatiques » (null) : leur valeur suit l'univers tant que l'utilisateur n'y a pas touché.
  // Sobre = proche de VS Code : lecture 14 px, coins à 4 px, messages en lignes simples (sans bulles).
  const AUTO = {
    sobre: { 'texte.taille': 14, 'disposition.arrondi': 4, 'disposition.bulles': 'lignes' },
    univers: { 'texte.taille': 15, 'disposition.arrondi': 12, 'disposition.bulles': 'bulles' },
  };
  /** Valeur effective d'un réglage (chemin « texte.taille »…), réglages automatiques résolus selon l'univers. */
  function effectif(r, chemin) {
    const v = chemin.split('.').reduce((o, k) => (o == null ? o : o[k]), r);
    if (v !== null && v !== undefined) return v;
    return AUTO[r.univers === 'sobre' ? 'sobre' : 'univers'][chemin];
  }
  // Bornes des panneaux redimensionnables (px) ; la page les resserre encore selon la taille de la fenêtre.
  const PANNEAU = { largeur: [260, 900], hauteur: [120, 800] };

  const clamp = (v, min, max, def) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def);
  const choix = (v, liste, def) => (liste.includes(v) ? v : def);
  const bool = (v, def) => (typeof v === 'boolean' ? v : def);
  function couleurValide(v) {
    if (typeof v !== 'string' || v.length > 40) return false;
    if (racine.CSS && racine.CSS.supports) return racine.CSS.supports('color', v) && !!hexVersRgb(v);
    return !!hexVersRgb(v);
  }

  const auto = (v, min, max) => (v === null || v === undefined ? null : clamp(v, min, max, null));
  /** Réglages de la version 1 : les valeurs par défaut d'alors deviennent « automatiques » (suivent l'univers). */
  function migrer(e) {
    if (!e || typeof e !== 'object' || e.version !== 1) return e;
    const m = { ...e, texte: { ...(e.texte || {}) }, disposition: { ...(e.disposition || {}) } };
    if (m.texte.taille === 15) m.texte.taille = null;
    if (m.disposition.arrondi === 12) m.disposition.arrondi = null;
    if (m.disposition.bulles === 'bulles') m.disposition.bulles = null;
    if (m.presetSombre === 'nuit') m.presetSombre = 'dark-modern';
    if (m.presetClair === 'aube') m.presetClair = 'light-modern';
    return m;
  }

  /** Valide un objet de réglages venu de l'extérieur : tout champ invalide retombe sur le défaut. */
  function valider(entree) {
    const d = reglagesParDefaut();
    const e = migrer(entree && typeof entree === 'object' ? entree : {}) || {};
    const f = e.fond || {}, m = e.matiere || {}, t = e.texte || {}, di = e.disposition || {}, a = e.anim || {}
    const mu = e.musique || {};
    const mi = e.missions || {};
    const vo = e.voix || {};
    const sombres = PRESETS.filter((p) => p.mode === 'sombre').map((p) => p.id);
    const clairs = PRESETS.filter((p) => p.mode === 'clair').map((p) => p.id);
    return {
      version: VERSION,
      // Univers absent : celui par défaut ; univers inconnu ou paquet invalide (supprimé, abîmé) : repli sur « Sobre ».
      univers: e.univers === undefined ? d.univers : universExiste(e.univers) ? e.univers : 'sobre',
      mode: choix(e.mode, ['clair', 'sombre', 'systeme'], d.mode),
      presetSombre: choix(e.presetSombre, sombres, d.presetSombre),
      presetClair: choix(e.presetClair, clairs, d.presetClair),
      accent: e.accent === null || e.accent === undefined ? null : couleurValide(e.accent) ? e.accent : null,
      fond: {
        type: choix(f.type, ['uni', 'degrade', 'image'], d.fond.type),
        degrade: choix(f.degrade, Object.keys(DEGRADES), d.fond.degrade),
        anime: bool(f.anime, d.fond.anime),
        image: choix(f.image, [...Object.keys(IMAGES_INTEGREES), 'perso'], d.fond.image),
        voile: clamp(f.voile, -60, 60, d.fond.voile),
        flou: clamp(f.flou, 0, 24, d.fond.flou),
        grain: clamp(f.grain, 0, 100, d.fond.grain),
      },
      matiere: {
        verre: bool(m.verre, d.matiere.verre),
        opacite: clamp(m.opacite, 0.55, 1, d.matiere.opacite),
        ombres: bool(m.ombres, d.matiere.ombres),
      },
      texte: {
        taille: auto(t.taille, 14, 20),
        interligne: clamp(t.interligne, 1.3, 1.9, d.texte.interligne),
        police: choix(t.police, Object.keys(POLICES_UI), d.texte.police),
        code: choix(t.code, Object.keys(POLICES_CODE), d.texte.code),
        ligatures: bool(t.ligatures, d.texte.ligatures),
        policesUnivers: bool(t.policesUnivers, d.texte.policesUnivers),
      },
      disposition: {
        densite: choix(di.densite, Object.keys(DENSITES), d.disposition.densite),
        arrondi: auto(di.arrondi, 0, 20),
        largeurBulles: clamp(di.largeurBulles, 52, 96, d.disposition.largeurBulles),
        panneau: choix(di.panneau, ['droite', 'bas'], d.disposition.panneau),
        bulles: choix(di.bulles, ['bulles', 'lignes'], null),
        largeurPanneau: auto(di.largeurPanneau, ...PANNEAU.largeur),
        hauteurPanneau: auto(di.hauteurPanneau, ...PANNEAU.hauteur),
      },
      anim: {
        animations: bool(a.animations, d.anim.animations),
        frappe: bool(a.frappe, d.anim.frappe),
        decor: bool(a.decor, d.anim.decor),
        demarrage: bool(a.demarrage, d.anim.demarrage),
        celebrations: bool(a.celebrations, d.anim.celebrations),
        crt: bool(a.crt, d.anim.crt),
        son: bool(a.son, d.anim.son),
        volume: clamp(a.volume, 0, 1, d.anim.volume),
        sonsProposes: bool(a.sonsProposes, d.anim.sonsProposes),
        voix: bool(a.voix, d.anim.voix),
        voixVitesse: clamp(a.voixVitesse, 0.7, 1.5, d.anim.voixVitesse),
        voixNom: typeof a.voixNom === 'string' ? a.voixNom.slice(0, 120) : d.anim.voixNom,
        notifications: bool(a.notifications, d.anim.notifications),
        miniHudAuto: bool(a.miniHudAuto, d.anim.miniHudAuto),
      },
      musique: {
        source: choix(mu.source, ['ambiance', 'radio', 'dossier'], d.musique.source),
        style: typeof mu.style === 'string' && /^[a-z0-9-]{1,32}$/.test(mu.style) ? mu.style : d.musique.style,
        volume: clamp(mu.volume, 0, 1, d.musique.volume),
        attenuer: bool(mu.attenuer, d.musique.attenuer),
        suivreUnivers: bool(mu.suivreUnivers, d.musique.suivreUnivers),
        auDemarrage: bool(mu.auDemarrage, d.musique.auDemarrage),
        ambiance: typeof mu.ambiance === 'string' && universExiste(mu.ambiance) ? mu.ambiance : '',
      },
      missions: {
        actif: bool(mi.actif, d.missions.actif),
        celebrations: bool(mi.celebrations, d.missions.celebrations),
        barreXp: bool(mi.barreXp, d.missions.barreXp),
      },
      voix: {
        mainsLibres: bool(vo.mainsLibres, d.voix.mainsLibres),
        sensibilite: clamp(vo.sensibilite, 0, 1, d.voix.sensibilite),
        eveil: choix(vo.eveil, ['basse', 'normale', 'haute'], d.voix.eveil),
        declencheur: choix(vo.declencheur, ['mot', 'raccourci'], d.voix.declencheur),
        lireReponses: bool(vo.lireReponses, d.voix.lireReponses),
        voixNom: typeof vo.voixNom === 'string' ? vo.voixNom.slice(0, 120) : d.voix.voixNom,
        vitesse: clamp(vo.vitesse, 0.7, 1.5, d.voix.vitesse),
        dictee: choix(vo.dictee, ['auto', 'locale', 'enligne'], d.voix.dictee),
        veilleMinutes: clamp(vo.veilleMinutes, 1, 60, d.voix.veilleMinutes),
      },
    };
  }

  function lireStockage(cle) {
    try { return racine.localStorage ? racine.localStorage.getItem(cle) : null; } catch { return null; }
  }
  function ecrireStockage(cle, valeur) {
    try { if (racine.localStorage) racine.localStorage.setItem(cle, valeur); return true; } catch { return false; }
  }
  function chargerReglages() {
    const brut = lireStockage(CLE);
    if (!brut) return reglagesParDefaut();
    try { return valider(JSON.parse(brut)); } catch { return reglagesParDefaut(); }
  }
  function sauverReglages(r) { return ecrireStockage(CLE, JSON.stringify(r)); }

  function modeSysteme() {
    try { return racine.matchMedia && racine.matchMedia('(prefers-color-scheme: light)').matches ? 'clair' : 'sombre'; } catch { return 'sombre'; }
  }
  function modeEffectif(r) { return r.mode === 'systeme' ? modeSysteme() : r.mode; }
  function presetEffectif(r) { return PRESET[modeEffectif(r) === 'clair' ? r.presetClair : r.presetSombre]; }

  // ───────────────────────── Fond ─────────────────────────

  function cssDegrade(id, clair) {
    const d = DEGRADES[id] || DEGRADES.aurore;
    const force = clair ? 50 : 72;
    return d.taches.map(([c, pos], i) =>
      `radial-gradient(${[70, 60, 75][i]}% ${[65, 70, 60][i]}% at ${pos}, color-mix(in oklch, ${c} ${force}%, transparent) 0%, transparent 70%)`
    ).join(', ');
  }
  const svgUrl = (svg) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

  /** Fonds générés (aucun fichier) : teintés avec les couleurs du thème courant. */
  function imageIntegree(id, p, accent) {
    if (id === 'points') {
      return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
<defs><pattern id="p" width="26" height="26" patternUnits="userSpaceOnUse"><circle cx="13" cy="13" r="1.6" fill="${p.text}" fill-opacity=".16"/></pattern>
<radialGradient id="g" cx="78%" cy="12%" r="70%"><stop offset="0" stop-color="${accent}" stop-opacity=".30"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>
<radialGradient id="h" cx="10%" cy="95%" r="60%"><stop offset="0" stop-color="${p.kinds.lecture}" stop-opacity=".22"/><stop offset="1" stop-color="${p.kinds.lecture}" stop-opacity="0"/></radialGradient></defs>
<rect width="1600" height="1000" fill="${p.bg}"/><rect width="1600" height="1000" fill="url(#g)"/><rect width="1600" height="1000" fill="url(#h)"/><rect width="1600" height="1000" fill="url(#p)"/></svg>`);
    }
    if (id === 'vagues') {
      const vague = (y, a, c, o) => `<path d="M0 ${y} C 260 ${y - a}, 520 ${y + a}, 800 ${y} S 1340 ${y - a}, 1600 ${y} V1000 H0Z" fill="${c}" fill-opacity="${o}"/>`;
      return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
<rect width="1600" height="1000" fill="${p.bg}"/>${vague(500, 90, accent, 0.16)}${vague(620, 70, p.kinds.lecture, 0.18)}${vague(750, 110, accent, 0.22)}${vague(870, 60, p.kinds.agent, 0.18)}</svg>`);
    }
    // brume : bruit fractal doux teinté
    return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
<filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".0025 .004" numOctaves="4" seed="7"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1.4 0 0 0 -.45"/></filter>
<rect width="1600" height="1000" fill="${p.bg}"/>
<rect width="1600" height="1000" fill="${accent}" filter="url(#n)" opacity=".35"/>
<rect width="1600" height="1000" fill="${p.kinds.lecture}" filter="url(#n)" opacity=".18" transform="scale(-1 1) translate(-1600 0)"/></svg>`);
  }
  const GRAIN_URL = svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220"><filter id="g"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter><rect width="220" height="220" filter="url(#g)"/></svg>`);

  // Image personnelle : IndexedDB (un Blob, ≤ 1920 px), jamais localStorage.
  let urlImagePerso = null;
  function ouvrirBase() {
    return new Promise((ok, ko) => {
      if (!racine.indexedDB) return ko(new Error('IndexedDB indisponible'));
      const req = racine.indexedDB.open('mon-editeur', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('images');
      req.onsuccess = () => ok(req.result);
      req.onerror = () => ko(req.error);
    });
  }
  async function lireImage() {
    try {
      const base = await ouvrirBase();
      return await new Promise((ok) => {
        const req = base.transaction('images').objectStore('images').get('fond');
        req.onsuccess = () => ok(req.result || null);
        req.onerror = () => ok(null);
      });
    } catch { return null; }
  }
  /** Réduit l'image (≤ 1920 px, WebP ou JPEG) puis la garde dans IndexedDB. */
  async function enregistrerImage(fichier) {
    const bitmap = await createImageBitmap(fichier);
    const echelle = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * echelle);
    canvas.height = Math.round(bitmap.height * echelle);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const versBlob = (type) => new Promise((ok) => canvas.toBlob(ok, type, 0.85));
    let blob = await versBlob('image/webp');
    if (!blob || blob.type !== 'image/webp') blob = await versBlob('image/jpeg');
    const base = await ouvrirBase();
    await new Promise((ok, ko) => {
      const tx = base.transaction('images', 'readwrite');
      tx.objectStore('images').put(blob, 'fond');
      tx.oncomplete = ok; tx.onerror = () => ko(tx.error);
    });
    if (urlImagePerso) URL.revokeObjectURL(urlImagePerso);
    urlImagePerso = URL.createObjectURL(blob);
    return urlImagePerso;
  }
  async function urlImage() {
    if (urlImagePerso) return urlImagePerso;
    const blob = await lireImage();
    if (!blob) return null;
    urlImagePerso = URL.createObjectURL(blob);
    return urlImagePerso;
  }

  // ───────────────────────── Application ─────────────────────────

  let dernierEtat = null;

  /** Calcule toutes les variables CSS d'un jeu de réglages (fonction pure, testable dans Node). */
  function calculerVariables(r) {
    const u = universDe(r.univers);
    const sobre = u.id === 'sobre';
    const mode = sobre ? modeEffectif(r) : u.mode === 'clair' ? 'clair' : 'sombre';
    const p = sobre ? presetEffectif(r) : paletteUnivers(u.id, r.accent || u.accent);
    const acc = preparerAccent(r.accent || p.accent, p);
    const pol = !sobre && r.texte.policesUnivers ? u.polices : null;
    const fonds = [p.surface, p.elev1, p.bg];
    const t = (c) => ajusterContraste(c, fonds, 4.5).hex;
    const v = {
      '--bg': p.bg, '--bg-elev-1': p.elev1, '--bg-elev-2': p.elev2, '--bg-elev-3': p.elev3,
      '--surface': p.surface, '--text': p.text, '--text-muted': p.muted, '--border': p.border,
      '--accent': acc.accent, '--accent-text': acc.accentTexte, '--on-accent-js': acc.surAccent,
      '--success': p.success, '--warning': p.warning, '--danger': p.danger, '--info': p.info,
      '--success-text': t(p.success), '--warning-text': t(p.warning), '--danger-text': t(p.danger),
      '--on-danger': texteSur(p.danger), '--on-warning': texteSur(p.warning),
      '--diff-add-bg': p.addBg, '--diff-del-bg': p.delBg,
      '--diff-add-fg': ajusterContraste(p.addFg, p.addBg, 4.5).hex,
      '--diff-del-fg': ajusterContraste(p.delFg, p.delBg, 4.5).hex,
      '--code-bg': p.code,
      '--font-size': effectif(r, 'texte.taille') + 'px', '--line-height': String(r.texte.interligne),
      '--font-ui': pol ? pol.ui : POLICES_UI[r.texte.police], '--font-code': pol ? pol.code : POLICES_CODE[r.texte.code],
      '--font-titre': pol ? pol.titre : 'var(--font-ui)', '--font-label': pol ? pol.label : 'var(--font-ui)',
      '--glow': acc.accent, '--accent-2': p.accent2 || acc.accent,
      '--densite': String(DENSITES[r.disposition.densite]), '--radius': (sobre ? effectif(r, 'disposition.arrondi') : u.arrondi) + 'px',
      '--bulle-max': r.disposition.largeurBulles + 'ch',
      // Sobre sur fond uni : panneaux opaques (couleurs exactes de l'éditeur) ; verre seulement sur un dégradé ou une image.
      '--panel-opacity': String((sobre && r.fond.type === 'uni') || !r.matiere.verre ? 1 : r.matiere.opacite),
      '--blur': r.matiere.verre ? '18px' : '0px',
      '--bg-dim': String(Math.abs(r.fond.voile) / 100),
      '--bg-dim-color': r.fond.voile < 0 ? '#000000' : '#ffffff',
      '--bg-blur': r.fond.flou + 'px',
      '--grain': String((r.fond.grain / 100) * 0.22),
      '--grain-image': GRAIN_URL,
    };
    for (const [k, c] of Object.entries(p.kinds)) { v[`--kind-${k}`] = c; v[`--kind-${k}-text`] = t(c); }
    let image = 'none';
    if (!sobre) { /* le décor de l'univers remplace le fond (univers.css, effets.js) */ }
    else if (r.fond.type === 'degrade') image = cssDegrade(r.fond.degrade, mode === 'clair');
    else if (r.fond.type === 'image' && r.fond.image !== 'perso') image = imageIntegree(r.fond.image, p, acc.accent);
    v['--fond-image'] = image;
    return { mode, univers: u, preset: p, accent: acc, variables: v };
  }

  /** Applique les réglages à la page (variables + attributs data-*). */
  function appliquerTheme(r, cible) {
    const el = cible || (racine.document && racine.document.documentElement);
    const etat = calculerVariables(r);
    if (!el) return etat;
    for (const [k, val] of Object.entries(etat.variables)) el.style.setProperty(k, val);
    el.style.colorScheme = etat.mode === 'clair' ? 'light' : 'dark';
    const ds = el.dataset;
    ds.mode = etat.mode;
    ds.univers = etat.univers.id;
    ds.preset = etat.preset.id;
    ds.fond = etat.univers.id === 'sobre' ? r.fond.type : 'uni';
    ds.decor = r.anim.decor ? 'oui' : 'non';
    ds.crt = r.anim.crt ? 'oui' : 'non';
    ds.polices = r.texte.policesUnivers ? 'univers' : 'systeme';
    ds.fondAnime = r.fond.anime && ds.fond !== 'uni' ? 'oui' : 'non';
    ds.verre = r.matiere.verre ? 'oui' : 'non';
    ds.ombres = r.matiere.ombres ? 'oui' : 'non';
    ds.anim = r.anim.animations ? 'oui' : 'non';
    ds.ligatures = r.texte.ligatures ? 'oui' : 'non';
    ds.bulles = effectif(r, 'disposition.bulles');
    ds.densite = r.disposition.densite;
    if (etat.univers.id === 'sobre' && r.fond.type === 'image' && r.fond.image === 'perso') {
      urlImage().then((url) => { if (url) el.style.setProperty('--fond-image', `url("${url}")`); });
    }
    dernierEtat = etat;
    return etat;
  }

  /** À appeler dans <head> : applique les réglages enregistrés avant le premier rendu. */
  function appliquerAuDemarrage() {
    const r = chargerReglages();
    appliquerTheme(r);
    return r;
  }

  /** Rappel quand le thème de Windows change (utile en mode « Comme Windows »). */
  function surveillerSysteme(rappel) {
    try { racine.matchMedia('(prefers-color-scheme: light)').addEventListener('change', rappel); } catch { /* rien */ }
  }

  // ───────────────────────── Thèmes enregistrés, export, import ─────────────────────────

  function mesThemes() {
    try { const l = JSON.parse(lireStockage(CLE_THEMES) || '[]'); return Array.isArray(l) ? l.filter((x) => x && typeof x.nom === 'string').map((x) => ({ nom: x.nom.slice(0, 60), reglages: valider(x.reglages) })) : []; } catch { return []; }
  }
  function enregistrerTheme(nom, r) {
    const liste = mesThemes().filter((x) => x.nom !== nom);
    liste.push({ nom: String(nom).slice(0, 60), reglages: valider(r) });
    ecrireStockage(CLE_THEMES, JSON.stringify(liste));
    return liste;
  }
  function supprimerTheme(nom) {
    const liste = mesThemes().filter((x) => x.nom !== nom);
    ecrireStockage(CLE_THEMES, JSON.stringify(liste));
    return liste;
  }
  /** JSON exportable (l'image personnelle n'y est pas : elle reste sur l'ordinateur). */
  function exporter(r, nom) {
    return JSON.stringify({ format: 'mon-editeur-theme', version: VERSION, nom: nom || 'Mon thème', reglages: r }, null, 2);
  }
  /** Lit un JSON exporté ; tout champ invalide retombe sur sa valeur par défaut. */
  function importer(json) {
    const obj = typeof json === 'string' ? JSON.parse(json) : json;
    const source = obj && obj.reglages ? obj.reglages : obj;
    const reglages = valider(source);
    if (reglages.fond.image === 'perso') reglages.fond.image = 'brume';
    return { nom: obj && typeof obj.nom === 'string' ? obj.nom.slice(0, 60) : 'Thème importé', reglages };
  }

  const api = {
    VERSION, paletteUnivers, universDe,
    get UNIVERS() { return listeUnivers(); },
    get UNIVERS_PAR_ID() { return Object.fromEntries(listeUnivers().map((u) => [u.id, u])); },
    PRESETS, PRESET, ACCENTS, DEGRADES, IMAGES_INTEGREES, POLICES_UI, POLICES_CODE, DENSITES,
    reglagesParDefaut, valider, chargerReglages, sauverReglages, appliquerTheme, appliquerAuDemarrage,
    calculerVariables, modeEffectif, presetEffectif, surveillerSysteme, effectif, PANNEAU,
    enregistrerImage, urlImage, imageIntegree, cssDegrade,
    mesThemes, enregistrerTheme, supprimerTheme, exporter, importer,
    contraste, luminance, ajusterContraste, texteSur, preparerAccent, versOklch, depuisOklch,
    get dernierEtat() { return dernierEtat; },
    SNIPPET_HEAD: '<script src="theme.js"></script><script>Theme.appliquerAuDemarrage()</script>',
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else racine.Theme = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
