// Vérifie le contraste WCAG de chaque préréglage et de chaque univers : node maquette/contraste.cjs
// Texte ≥ 4.5 contre tous les fonds où il se pose ; texte sur accent ≥ 4.5 ; accent ≥ 3 contre le fond.
// Univers : en plus, la 2e couleur (néon, lueur) et le texte derrière les lignes de balayage de l'écran
// cathodique, vérifiés avec chaque accent proposé (l'accent recolore l'univers).
// theme.js est un script classique (le package est en "type": "module") : on l'exécute dans un contexte vm.
const fs = require('fs'), path = require('path'), vm = require('vm');
const ctx = { module: { exports: {} } }; ctx.globalThis = ctx;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'theme.js'), 'utf8'), ctx);
const Theme = ctx.module.exports;

// Lignes de balayage : bandes noires d'opacité SCANLINE posées sur tout l'écran (univers.css, .crt).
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
    'accent/fond': pire(v['--accent'], [v['--bg'], v['--bg-elev-1']]),
    'accentTexte': pire(v['--accent-text'], [v['--bg'], v['--bg-elev-1'], v['--surface']]),
    'diff+': Math.min(Theme.contraste(v['--text'], v['--diff-add-bg']), Theme.contraste(v['--diff-add-fg'], v['--diff-add-bg'])),
    'diff-': Math.min(Theme.contraste(v['--text'], v['--diff-del-bg']), Theme.contraste(v['--diff-del-fg'], v['--diff-del-bg'])),
    'code': Theme.contraste(v['--text'], v['--code-bg']),
    'statuts': Math.min(...['--success-text', '--warning-text', '--danger-text'].map((k) => pire(v[k], [v['--surface'], v['--bg-elev-1']]))),
    'types': Math.min(...['lecture', 'commande', 'modif', 'recherche', 'agent'].map((k) => pire(v[`--kind-${k}-text`], [v['--surface'], v['--bg-elev-1']]))),
  };
  if (r.univers !== 'sobre') m['2e couleur'] = pire(v['--accent-2'], [v['--bg'], v['--bg-elev-1'], v['--surface']]);
  if (crt) {
    // Les bandes assombrissent texte ET fond : on prend le pire cas (texte sous une bande, fond entre deux).
    m['texte CRT'] = pire(assombrir(v['--text'], SCANLINE));
    m['muted CRT'] = pire(assombrir(v['--text-muted'], SCANLINE));
  }
  return { m, accent };
}

const SEUILS = { 'accent/fond': 3, '2e couleur': 4.5 };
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
  for (const [nom, acc] of variantes) {
    const r = Theme.reglagesParDefaut();
    r.univers = u.id; r.accent = acc;
    ligne(nom, r, acc || u.accent, u.id === 'terminal');
  }
  console.log(`\nUnivers « ${u.nom} » (avec chaque accent proposé${u.id === 'terminal' ? ' ; CRT = derrière les lignes de balayage' : ''})`);
  console.table(lignes.splice(0));
}
console.log(echecs ? `${echecs} mesure(s) sous le seuil` : 'Tous les préréglages et tous les univers passent AA (chaque accent compris).');
process.exitCode = echecs ? 1 : 0;
