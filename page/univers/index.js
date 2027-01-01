/* FORGE — registre des univers (paquets) et chargeur. Format des paquets : docs/univers.md.
 *
 * Un univers est un dossier page/univers/<id>/ : univers.json (manifeste), univers.css (styles sous
 * [data-univers="<id>"]), apercu.css (sa carte dans Personnaliser), et en option effets.js (décor, célébrations)
 * et sons.js (palette de sons pour le moteur WebAudio commun).
 *
 * Script classique (comme theme.js) : chargé de façon synchrone dans <head>, avant theme.js, pour que le thème
 * s'applique sans flash. Dans le navigateur il expose `window.Univers` ; dans Node, `module.exports` (tests, outil
 * de contraste). Les manifestes arrivent par /univers/manifestes.js (servi par FORGE, qui lit les dossiers) ;
 * dans Node, on les passe à `construire()`.
 *
 * Partie pure (testée) : validerManifeste, construire, resoudre, evaluerPalette.
 * Partie navigateur : chargerCss (le <link> de l'univers actif), charger (effets.js et sons.js par import()).
 */
(function (racine) {
  'use strict';

  /** Paquets livrés avec FORGE, dans l'ordre d'affichage. Un dossier de plus (univers partagé) se range après. */
  const ORDRE = ['sobre', 'hud', 'cyberpunk', 'station', 'terminal', 'afrofutur', 'medieval', 'synthwave', 'pixel', 'zen', 'abysses', 'steampunk', 'cafe'];
  const FAMILLES = ['Sobre', 'Science-fiction', 'Fun', 'Calme']; // ordre d'affichage dans Personnaliser
  const MODES = ['sombre', 'clair', 'variable'];
  const JETONS = ['bg', 'elev1', 'elev2', 'elev3', 'surface', 'text', 'muted', 'border', 'success', 'warning', 'danger', 'info', 'addBg', 'addFg', 'delBg', 'delFg', 'code'];
  const TYPES = ['lecture', 'commande', 'modif', 'recherche', 'agent'];
  const POLICES = ['titre', 'ui', 'label', 'code'];
  const DRAPEAUX = ['boot', 'decor', 'lueur', 'balayage', 'effets', 'sons', 'musique'];
  const ID_VALIDE = /^[a-z][a-z0-9-]{1,31}$/;
  const HEX = /^#[0-9a-f]{6}$/i;

  /** Sobre minimal : toujours présent, même si son dossier manque (c'est le repli de tout univers invalide). */
  const SOBRE_SECOURS = {
    format: 'forge-univers', version: 1, id: 'sobre', nom: 'Sobre', famille: 'Sobre', mode: 'variable', code: 'STD',
    description: 'Façon éditeur de code : Dark Modern, Light Modern et 11 autres thèmes',
    arrondi: null, polices: null, drapeaux: {}, textes: {}, credits: [],
  };

  // ───────── Validation (pure) ─────────

  const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const texte = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

  /** Un jeton de palette : hex, « accent », « @autre », {l, c|cf, h?} (OKLCH, teinte de l'accent par défaut), ou {proche…}. */
  function jetonValide(v) {
    if (typeof v === 'string') return HEX.test(v) || v === 'accent' || /^@[a-zA-Z0-9]+$/.test(v);
    if (!estObjet(v)) return false;
    if ('proche' in v) return typeof v.proche === 'number' && HEX.test(String(v.si)) && HEX.test(String(v.sinon));
    const n = (x) => typeof x === 'number' && Number.isFinite(x);
    return n(v.l) && v.l >= 0 && v.l <= 1 && (n(v.c) || n(v.cf)) && (v.h === undefined || n(v.h));
  }

  // ───────── Textes (normalisés : le moteur les lit sans jamais vérifier leur forme) ─────────

  const chaine = (v, defaut = '') => (typeof v === 'string' ? v : defaut);
  /** Dictionnaire de textes : seules les valeurs textuelles sont gardées. */
  const dico = (v) => (estObjet(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'string')) : {});
  /** Liste de paires [texte, texte] : tout autre élément est écarté. */
  const paires = (v) => (Array.isArray(v) ? v.filter((l) => Array.isArray(l) && l.length === 2 && l.every((x) => typeof x === 'string')) : []);
  /** Une paire [titre, sous-titre] de célébration : un titre vide prend le défaut. */
  const paireCeleb = (v, defaut) => {
    const a = Array.isArray(v) ? v : [];
    const titre = typeof a[0] === 'string' && a[0].trim() ? a[0] : defaut[0];
    return [titre, typeof a[1] === 'string' ? a[1] : defaut[1]];
  };
  const CELEB_DEFAUT = { tests: ['Tests réussis', ''], fin: ['Terminé', ''] };

  /**
   * Textes d'un manifeste valide, ramenés à la forme exacte que lisent effets.js, app.js et personnaliser.js :
   * un champ manquant ou d'un mauvais type prend sa valeur par défaut (jamais d'erreur au moment d'une célébration).
   */
  function normaliserTextes(t) {
    const c = estObjet(t.celebration) ? t.celebration : {};
    const lectures = Array.isArray(t.lectures) ? paires(t.lectures) : null;
    const boot = estObjet(t.boot) && Array.isArray(t.boot.lignes)
      ? { titre: chaine(t.boot.titre, 'FORGE'), lignes: paires(t.boot.lignes) } : null;
    const salut = estObjet(t.salut)
      ? { titre: chaine(t.salut.titre, 'FORGE // systèmes prêts'), sous: chaine(t.salut.sous, 'On travaille sur quoi ?'), brief: chaine(t.salut.brief, 'BRIEF') }
      : null;
    return {
      statut: dico(t.statut), codes: dico(t.codes),
      verrou: chaine(t.verrou),
      lectures: lectures && lectures.length ? lectures : null,
      salut,
      celebration: { tests: paireCeleb(c.tests, CELEB_DEFAUT.tests), fin: paireCeleb(c.fin, CELEB_DEFAUT.fin) },
      boot,
      decode: ['scramble', 'glitch', 'frappe'].includes(t.decode) ? t.decode : null,
      jauge: t.jauge === 'texte' ? 'texte' : 'segments',
      inviteSons: chaine(t.inviteSons, "Activer les petits sons de l'interface ?"),
      aideAccent: chaine(t.aideAccent),
    };
  }

  /**
   * Vérifie un manifeste. `dossier` = nom du dossier (doit égaler l'id).
   * @returns {{ok: boolean, erreurs: string[], manifeste: object|null}}
   */
  function validerManifeste(m, dossier) {
    const e = [];
    if (!estObjet(m)) return { ok: false, erreurs: ['manifeste illisible'], manifeste: null };
    if (m.format !== 'forge-univers') e.push('format ≠ « forge-univers »');
    if (m.version !== 1) e.push('version ≠ 1');
    if (!ID_VALIDE.test(String(m.id))) e.push('id invalide (minuscules, chiffres, tirets)');
    else if (dossier !== undefined && m.id !== dossier) e.push(`id « ${m.id} » ≠ dossier « ${dossier} »`);
    if (!texte(m.nom, 40)) e.push('nom manquant (40 caractères au plus)');
    if (!texte(m.description, 140)) e.push('description manquante (140 caractères au plus)');
    if (!FAMILLES.includes(m.famille)) e.push(`famille inconnue (${FAMILLES.join(', ')})`);
    if (!MODES.includes(m.mode)) e.push('mode : sombre, clair ou variable');
    if (m.id === 'sobre') {
      // Sobre garde les préréglages de theme.js (Dark Modern, Light Modern…) : pas de palette ici.
    } else {
      if (!HEX.test(String(m.accent))) e.push('accent : couleur #rrggbb');
      if (typeof m.arrondi !== 'number' || m.arrondi < 0 || m.arrondi > 24) e.push('arrondi : nombre de 0 à 24');
      if (m.mode === 'variable') e.push('mode « variable » réservé à Sobre');
      const p = m.palette;
      if (!estObjet(p)) e.push('palette manquante');
      else {
        for (const k of JETONS) if (!jetonValide(p[k])) e.push(`palette.${k} invalide`);
        if (p.accent2 !== undefined && !jetonValide(p.accent2)) e.push('palette.accent2 invalide');
        if (!estObjet(p.kinds)) e.push('palette.kinds manquant');
        else for (const k of TYPES) if (!jetonValide(p.kinds[k])) e.push(`palette.kinds.${k} invalide`);
      }
    }
    if (m.polices !== null && m.polices !== undefined) {
      if (!estObjet(m.polices)) e.push('polices : objet ou null');
      else for (const k of POLICES) if (!texte(m.polices[k], 200) || /[;{}<>]/.test(m.polices[k])) e.push(`polices.${k} invalide`);
    }
    if (m.drapeaux !== undefined && !estObjet(m.drapeaux)) e.push('drapeaux : objet');
    else for (const [k, v] of Object.entries(m.drapeaux || {})) if (DRAPEAUX.includes(k) && typeof v !== 'boolean') e.push(`drapeaux.${k} : vrai ou faux`);
    if (m.textes !== undefined && !estObjet(m.textes)) e.push('textes : objet');
    if (m.nuances !== undefined) {
      const n = m.nuances;
      if (!estObjet(n) || !texte(n.titre, 30) || !Array.isArray(n.liste) || !n.liste.length || n.liste.length > 8
        || !n.liste.every((x) => estObjet(x) && texte(x.nom, 20) && HEX.test(String(x.hex)))) e.push('nuances invalides');
    }
    if (m.apercu !== undefined && (typeof m.apercu !== 'string' || m.apercu.length > 2000)) e.push('apercu : texte (2000 caractères au plus)');
    if (m.contrastesLocaux !== undefined && (!Array.isArray(m.contrastesLocaux) || !m.contrastesLocaux.every((x) => Array.isArray(x) && x.length === 3 && texte(x[0], 60) && HEX.test(String(x[1])) && HEX.test(String(x[2]))))) e.push('contrastesLocaux : liste de [nom, #texte, #fond]');
    if (m.credits !== undefined && (!Array.isArray(m.credits) || !m.credits.every((c) => typeof c === 'string'))) e.push('credits : liste de textes');
    if (e.length) return { ok: false, erreurs: e, manifeste: null };
    const t = m.textes || {};
    return {
      ok: true, erreurs: [],
      manifeste: {
        ...m,
        accroche: m.description, // nom historique (theme.js, palette de commandes)
        polices: m.polices || null,
        arrondi: m.id === 'sobre' ? null : m.arrondi,
        drapeaux: Object.fromEntries(DRAPEAUX.map((k) => [k, !!(m.drapeaux || {})[k]])),
        textes: normaliserTextes(t),
        phosphores: m.nuances ? m.nuances.liste : undefined, // nom historique (outil de contraste)
        credits: m.credits || [],
      },
    };
  }

  // ───────── Registre ─────────

  let paquets = [];
  let parId = {};
  let rejets = [];

  /**
   * Construit le registre à partir des manifestes lus sur le disque : [{dossier, manifeste} | {dossier, erreur}].
   * Les invalides sont écartés (avec la raison dans `rejets()`) ; Sobre est toujours là.
   */
  function construire(entrees) {
    const valides = {};
    rejets = [];
    for (const x of Array.isArray(entrees) ? entrees : []) {
      if (!x || typeof x.dossier !== 'string') continue;
      if (x.erreur) { rejets.push({ dossier: x.dossier, erreurs: [String(x.erreur)] }); continue; }
      const v = validerManifeste(x.manifeste, x.dossier);
      if (v.ok && !valides[v.manifeste.id]) valides[v.manifeste.id] = v.manifeste;
      else if (!v.ok) rejets.push({ dossier: x.dossier, erreurs: v.erreurs });
    }
    // Un paquet écarté se voit aussi dans la console de la page (pas seulement avec scripts/contraste.cjs).
    const con = racine.console;
    if (con && typeof con.warn === 'function') {
      for (const r of rejets) con.warn(`Univers « ${r.dossier} » écarté : ${r.erreurs.join(' ; ')}`);
    }
    if (!valides.sobre) valides.sobre = validerManifeste(SOBRE_SECOURS, 'sobre').manifeste;
    const ids = Object.keys(valides).sort((a, b) => {
      const ia = ORDRE.indexOf(a), ib = ORDRE.indexOf(b);
      return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || a.localeCompare(b);
    });
    paquets = ids.map((id) => valides[id]);
    parId = Object.fromEntries(paquets.map((p) => [p.id, p]));
    return paquets;
  }

  /** Id utilisable : celui demandé s'il est dans le registre, sinon Sobre. */
  function resoudre(id) { return typeof id === 'string' && parId[id] ? id : 'sobre'; }

  // ───────── Palette (pure) ─────────

  /**
   * Palette d'un univers (même forme qu'un préréglage de theme.js) calculée depuis l'accent.
   * `outils` = {versOklch, depuisOklch} (fournis par theme.js).
   */
  function evaluerPalette(recette, accent, outils) {
    const { c, h } = outils.versOklch(accent);
    const cc = Math.min(c, 0.2);
    const out = {};
    const val = (v) => {
      if (typeof v === 'string') return v === 'accent' ? accent : v[0] === '@' ? out[v.slice(1)] : v;
      if ('proche' in v) return Math.abs(((h - v.proche + 540) % 360) - 180) < (v.ecart ?? 45) ? v.si : v.sinon;
      return outils.depuisOklch(v.l, v.cf !== undefined ? cc * v.cf : v.c, v.h ?? h);
    };
    for (const [k, v] of Object.entries(recette)) {
      if (k === 'kinds') out.kinds = Object.fromEntries(Object.entries(v).map(([t, x]) => [t, val(x)]));
      else out[k] = val(v);
    }
    return out;
  }

  // ───────── Chargement (navigateur) ─────────

  const doc = racine.document;
  const css = {}; // id → Promise (le <link> de l'univers)
  const cssCharge = {}; // id → vrai une fois la feuille chargée (ou en échec)
  const modules = {}; // id → Promise<{effets, sons}>
  const URL_PAQUET = (id, fichier) => `/univers/${encodeURIComponent(id)}/${fichier}`;

  /**
   * Pose le <link> de l'univers (une fois). Il se range juste après le script de démarrage du thème, donc AVANT
   * editeur.css et dans le même ordre qu'à l'ouverture. `bloquant` : retarde le premier rendu (aucun flash).
   * @returns {Promise<void>} résolue quand la feuille est chargée (ou en échec : on garde l'univers sans ses styles)
   */
  function chargerCss(id, { bloquant = false } = {}) {
    id = resoudre(id);
    if (css[id]) return css[id];
    if (!doc) return Promise.resolve();
    const l = doc.createElement('link');
    l.rel = 'stylesheet';
    l.href = URL_PAQUET(id, 'univers.css');
    l.dataset.paquet = id;
    if (bloquant) l.setAttribute('blocking', 'render');
    css[id] = new Promise((ok) => { l.onload = l.onerror = () => { cssCharge[id] = true; ok(); }; });
    const ancre = doc.querySelector('script[src="/theme-demarrage.js"]');
    if (ancre && ancre.parentNode) ancre.parentNode.insertBefore(l, ancre.nextSibling);
    else doc.head.appendChild(l);
    return css[id];
  }
  const cssDemande = (id) => !!css[resoudre(id)];
  /** Feuille chargée ? (Node, sans document : toujours vrai.) */
  const cssPret = (id) => !doc || !!cssCharge[resoudre(id)];

  /** Charge effets.js et sons.js de l'univers (selon ses drapeaux). Un échec donne {effets: null, sons: null}. */
  function charger(id) {
    id = resoudre(id);
    if (modules[id]) return modules[id];
    const p = parId[id];
    const imp = (f) => import(URL_PAQUET(id, f)).then((m) => m.default || null, () => null);
    modules[id] = Promise.all([
      p.drapeaux.effets ? imp('effets.js') : null,
      p.drapeaux.sons ? imp('sons.js') : null,
    ]).then(([effets, sons]) => ({ effets, sons }));
    return modules[id];
  }

  /** Feuilles des aperçus (cartes de Personnaliser) : toutes, à l'ouverture du tiroir seulement. */
  let apercusPoses = false;
  function chargerApercus() {
    if (apercusPoses || !doc) return;
    apercusPoses = true;
    for (const p of paquets) {
      if (p.id === 'sobre' || !p.apercu) continue;
      const l = doc.createElement('link');
      l.rel = 'stylesheet'; l.href = URL_PAQUET(p.id, 'apercu.css'); l.dataset.apercu = p.id;
      doc.head.appendChild(l);
    }
  }

  /** Lectures d'en-tête d'un univers : gabarits « {statut} », « {actions} », « {duree} », « {lien} ». */
  function lectures(id, statut, d) {
    const l = (parId[resoudre(id)] || {}).textes?.lectures;
    if (!l) return null;
    const v = { statut, actions: d.actions, duree: d.duree, lien: d.lien };
    return l.map(([k, g]) => [k, g.replace(/\{(statut|actions|duree|lien)\}/g, (_, x) => v[x])]);
  }

  if (racine.FORGE_MANIFESTES) construire(racine.FORGE_MANIFESTES);
  else construire([]);

  const api = {
    ORDRE, FAMILLES, JETONS,
    validerManifeste, construire, resoudre, evaluerPalette, lectures,
    chargerCss, cssDemande, cssPret, charger, chargerApercus,
    liste: () => paquets.slice(),
    get: (id) => parId[id] || null,
    rejets: () => rejets.slice(),
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else racine.Univers = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
