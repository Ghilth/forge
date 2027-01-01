// Vérifie le contraste WCAG de chaque préréglage et de chaque univers de FORGE : node scripts/contraste.cjs
// Texte ≥ 4.5 contre tous les fonds où il se pose ; texte sur accent ≥ 4.5 ; accent ≥ 3 contre le fond.
// Univers : en plus, la 2e couleur (néon, lueur) et le texte derrière les lignes de balayage de l'écran
// cathodique, vérifiés avec chaque accent proposé (l'accent recolore l'univers).
// Famille « Sobre » (disposition façon VS Code, page/editeur.css) : en plus, le texte sur la sélection des listes et de
// la palette (--bg-elev-3 ; tout ce qui s'y pose passe en --text : dates, détails, lettres trouvées), et le texte de la barre
// d'état sur ses fonds d'état (accent = Claude travaille, warning = autorisation demandée, danger = erreur).
// Chaque paquet de page/univers/ est vérifié ; un manifeste invalide est signalé et compte comme un échec.
// theme.js et univers/index.js sont des scripts classiques (le package est en "type": "module") : on les exécute dans
// un contexte vm, avec les manifestes lus sur le disque (comme le fait le serveur, serveur/univers.js).
const fs = require('fs'), path = require('path'), vm = require('vm'), { pathToFileURL } = require('url');
const PAGE = path.join(__dirname, '..', 'page');
const DOSSIER_UNIVERS = path.join(PAGE, 'univers');

async function principal() {
  // Même lecture des dossiers que le serveur (serveur/univers.js, module ES) : BOM, taille maximale, erreurs nommées.
  const { lireManifestes } = await import(pathToFileURL(path.join(__dirname, '..', 'serveur', 'univers.js')).href);
  const manifestes = await lireManifestes(DOSSIER_UNIVERS);
  const ctx = { FORGE_MANIFESTES: manifestes }; ctx.globalThis = ctx;
  vm.runInNewContext(fs.readFileSync(path.join(DOSSIER_UNIVERS, 'index.js'), 'utf8'), ctx);
  ctx.module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(path.join(PAGE, 'theme.js'), 'utf8'), ctx);
  const Theme = ctx.module.exports;
  const rejets = ctx.Univers.rejets();

  // Lignes de balayage : bandes noires d'opacité SCANLINE posées sur tout l'écran (page/univers.css, .crt).
  const SCANLINE = 0.16;
  const assombrir = (hex, a) => {
    const n = parseInt(hex.slice(1), 16);
    const c = [n >> 16, (n >> 8) & 255, n & 255].map((x) => Math.round(x * (1 - a)));
    return '#' + c.map((x) => x.toString(16).padStart(2, '0')).join('');
  };

  function mesurer(r, crt) {
    const { variables: v, accent } = Theme.calculerVariables(r);
    const fonds = [v['--bg'], v['--bg-elev-1'], v['--bg-elev-2'], v['--surface']];
    const pire = (c, f = fonds) => Math.min(...f.map((x) => Theme.contraste(c, x)));
    const m = {
      'texte/fonds': pire(v['--text']),
      'muted/fonds': pire(v['--text-muted']),
      'surAccent/accent': Theme.contraste(v['--on-accent-js'], v['--accent']),
      'surDanger': Theme.contraste(v['--on-danger'], v['--danger']), // Arrêter, bandeau de connexion, « Une fois » d'une action irréversible
      'surWarning': Theme.contraste(v['--on-warning'], v['--warning']), // barre d'état « autorisation demandée » (Sobre)
      'accent/fond': pire(v['--accent'], [v['--bg'], v['--bg-elev-1']]),
      'accentTexte': pire(v['--accent-text'], [v['--bg'], v['--bg-elev-1'], v['--surface']]),
      'diff+': Math.min(Theme.contraste(v['--text'], v['--diff-add-bg']), Theme.contraste(v['--diff-add-fg'], v['--diff-add-bg'])),
      'diff-': Math.min(Theme.contraste(v['--text'], v['--diff-del-bg']), Theme.contraste(v['--diff-del-fg'], v['--diff-del-bg'])),
      'code': Theme.contraste(v['--text'], v['--code-bg']),
      'statuts': Math.min(...['--success-text', '--warning-text', '--danger-text'].map((k) => pire(v[k], [v['--surface'], v['--bg-elev-1']]))),
      'types': Math.min(...['lecture', 'commande', 'modif', 'recherche', 'agent'].map((k) => pire(v[`--kind-${k}-text`], [v['--surface'], v['--bg-elev-1']]))),
    };
    if (r.univers === 'sobre') {
      m['sélection'] = Theme.contraste(v['--text'], v['--bg-elev-3']);
      m['icônes barre'] = Theme.contraste(v['--text-muted'], v['--bg-elev-1']); // barre d'activité, onglets inactifs (≥ 3)
    }
    if (r.univers !== 'sobre') m['2e couleur'] = pire(v['--accent-2'], [v['--bg'], v['--bg-elev-1'], v['--surface']]);
    if (crt) {
      // Les bandes assombrissent texte ET fond : on prend le pire cas (texte sous une bande, fond entre deux).
      m['texte CRT'] = pire(assombrir(v['--text'], SCANLINE));
      m['muted CRT'] = pire(assombrir(v['--text-muted'], SCANLINE));
    }
    return { m, accent };
  }

  const SEUILS = { 'accent/fond': 3, '2e couleur': 4.5, 'icônes barre': 3 };
  const lignes = [];
  let echecs = 0;
  const court = (x) => x.toFixed(1);
  function ligne(nom, r, accentDemande, crt = false) {
    const { m, accent } = mesurer(r, crt);
    const ko = Object.entries(m).filter(([k, x]) => x < (SEUILS[k] || 4.5)).map(([k]) => k);
    echecs += ko.length;
    lignes.push({ thème: nom, ...Object.fromEntries(Object.entries(m).map(([k, x]) => [k, court(x)])),
      accent: accent.ajuste ? `ajusté →${accent.accent}` : 'tel quel', 'échecs': ko.join(',') || '—' });
  }

  for (const p of Theme.PRESETS) {
    const r = Theme.reglagesParDefaut();
    r.univers = 'sobre'; r.mode = p.mode;
    if (p.mode === 'clair') r.presetClair = p.id; else r.presetSombre = p.id;
    ligne(p.nom, r, p.accent);
  }
  console.log('\nFamille « Sobre »');
  console.table(lignes.splice(0));

  for (const u of Theme.UNIVERS.filter((x) => x.id !== 'sobre')) {
    const variantes = [[u.nom, null]];
    (u.phosphores || []).slice(1).forEach((ph) => variantes.push([`${u.nom} · ${ph.nom}`, ph.hex]));
    Theme.ACCENTS.forEach((a) => variantes.push([`  + ${a.nom}`, a.hex]));
    const crt = !!u.drapeaux.balayage;
    for (const [nom, acc] of variantes) {
      const r = Theme.reglagesParDefaut();
      r.univers = u.id; r.accent = acc;
      ligne(nom, r, acc || u.accent, crt);
    }
    console.log(`\nUnivers « ${u.nom} » — ${u.famille} (avec chaque accent proposé${crt ? ' ; CRT = derrière les lignes de balayage' : ''})`);
    console.table(lignes.splice(0));
    // Surfaces propres à un univers (parchemin, boîte de dialogue…) : déclarées dans son manifeste (contrastesLocaux).
    for (const [nom, texte, fond] of u.contrastesLocaux || []) {
      const ratio = Theme.contraste(texte, fond);
      if (ratio < 4.5) echecs++;
      console.log(`  ${u.nom} · ${nom} : ${ratio.toFixed(1)}:1${ratio < 4.5 ? '  ← sous 4,5' : ''}`);
    }
  }
  for (const x of rejets) { echecs++; console.log(`Paquet « ${x.dossier} » écarté (manifeste invalide) : ${x.erreurs.join(' ; ')}`); }
  console.log(echecs ? `${echecs} mesure(s) sous le seuil` : `Tous les préréglages et les ${Theme.UNIVERS.length - 1} univers passent AA (chaque accent compris).`);
  process.exitCode = echecs ? 1 : 0;
}

principal().catch((err) => { console.error(err); process.exitCode = 1; });
