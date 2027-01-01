// Banc d'essai (scripts/banc-voix.mjs) : la vraie chaîne mains libres, micro = WAV injecté par Edge.
import { MainsLibres } from '/voix-mains-libres.js';

const t0 = performance.now();
const t = () => Math.round(performance.now() - t0);
const log = (/** @type {any} */ m) => console.log(JSON.stringify({ t: t(), ...m }));
const params = new URLSearchParams(location.search);
let premierSon = -1;
const ml = new MainsLibres({
  modele: '/modeles/vosk-model-small-fr-0.22.zip',
  niveau: /** @type {any} */ (params.get('niveau') ?? 'basse'),
  surDecision: (d) => log({ decision: d }),
  univers: () => [{ id: 'zen', nom: 'Jardin zen' }],
  agir: (a) => log({ action: a }),
  journal: (r) => { if (r.final || (r.partiel && r.partiel !== '')) log({ reco: r }); },
  surNiveau: () => { if (premierSon < 0) { premierSon = t(); log({ micro: 'premier morceau' }); } },
  surErreur: (m) => log({ erreur: m }),
});
log({ debut: true });
if (params.get('base') === '1') { // mesure de référence : la page seule, mains libres coupé
  log({ pret: true, base: true });
} else ml.allumer().then(() => log({ pret: true, stats: ml.moteur.stats }), (e) => log({ erreur: String(e?.message ?? e) }));
setInterval(() => log({ stats: { ...ml.moteur.stats }, etat: ml.etat }), 5000);
