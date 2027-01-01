// @ts-check
// Fonctions pures (importables par Node) : textes du rapport de mission, de la barre d'XP et du journal de bord.
// Le rapport est calculé par le serveur (serveur/missions.js) ; ici on ne fait que le mettre en mots.

/** @typedef {import('../serveur/missions.js').Rapport} Rapport */

export const LIBELLES_RESULTAT = { reussie: 'Réussie', echouee: 'Échouée', arretee: 'Arrêtée', inconnu: 'Terminée' };
export const LIBELLES_RARETE = { commun: 'Commun', rare: 'Rare', epique: 'Épique', legendaire: 'Légendaire' };

/** @param {number} n @param {string} un @param {string} [plusieurs] */
export function pluriel(n, un, plusieurs) { return `${n} ${n > 1 ? (plusieurs ?? `${un}s`) : un}`; }

/** « 45 s », « 3 min 12 s », « 1 h 05 » ; « — » si inconnue. @param {number|null|undefined} ms */
export function dureeLisible(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—';
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 ? `${m} min ${String(s % 60).padStart(2, '0')} s` : `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

/** Nombre avec espaces fines (« 12 400 »). @param {number} n */
export function nombre(n) { return Math.round(Number(n) || 0).toLocaleString('fr-FR').replace(/[  ]/g, ' '); }

/** « +14 −3 » @param {number} ajouts @param {number} retraits */
export function delta(ajouts, retraits) { return `+${ajouts} −${retraits}`; }

/** Bilan des tests d'un rapport : « 12 réussis, 0 échec » ou « réussis » / « en échec », null sans tests. @param {Rapport} r */
export function bilanTests(r) {
  if (!r.tests.length) return null;
  const t = r.tests[r.tests.length - 1];
  // Même règle que le serveur (testVert) : un bilan « 0 réussi » n'est pas vert.
  const ok = t.ok === true && ((t.reussis === null && t.echoues === null) || ((t.reussis ?? 0) > 0 && (t.echoues ?? 0) === 0));
  if (t.reussis !== null || t.echoues !== null) {
    return { ok, texte: `${pluriel(t.reussis ?? 0, 'réussi')}, ${pluriel(t.echoues ?? 0, 'échec', 'échecs')}` };
  }
  return { ok, texte: t.ok === true ? 'réussis' : t.ok === false ? 'en échec' : 'en cours' };
}

/** Morceaux de la ligne de résumé (toujours visible, carte repliée). @param {Rapport} r @returns {string[]} */
export function resumeRapport(r) {
  /** @type {string[]} */
  const m = [LIBELLES_RESULTAT[r.resultat] ?? 'Terminée'];
  if (r.dureeMs !== null) m.push(dureeLisible(r.dureeMs));
  if (r.modifies.length) m.push(`${pluriel(r.modifies.length, 'fichier')} (${delta(r.ajouts, r.retraits)})`);
  else if (r.lus.length) m.push(`${pluriel(r.lus.length, 'fichier lu', 'fichiers lus')}`);
  const t = bilanTests(r);
  if (t) m.push(t.ok ? 'tests verts' : 'tests en échec');
  if (!r.passe && r.xp !== null) m.push(`+${r.xp} XP`);
  return m;
}

/**
 * Bilan des commandes : « 2 ok · 1 en échec · 1 inachevée » (une commande arrêtée en route n'est pas un échec).
 * @param {Rapport} r
 */
export function bilanCommandes(r) {
  const ok = r.commandes.filter((c) => c.ok === true).length;
  const ko = r.commandes.filter((c) => c.ok === false).length;
  const autres = r.commandes.length - ok - ko;
  if (!r.commandes.length) return { texte: '0', ok, ko, autres };
  return { texte: [`${ok} ok`, `${ko} en échec`, ...(autres ? [pluriel(autres, 'inachevée', 'inachevées')] : [])].join(' · '), ok, ko, autres };
}

/** Bilan des autorisations : « 2 demandées · 1 accordée · 1 refusée · 3 auto ». @param {Rapport} r */
export function bilanAutorisations(r) {
  const a = r.autorisations;
  const auto = Number(a.auto) || 0; // rapports d'avant le 30/12/2026 : pas de compte
  const suffixe = auto ? ` · ${auto} auto` : '';
  if (!a.demandees) return auto ? `aucune demandée · ${auto} auto` : 'aucune demandée';
  return `${pluriel(a.demandees, 'demandée', 'demandées')} · ${pluriel(a.accordees, 'accordée', 'accordées')} · ${pluriel(a.refusees, 'refusée', 'refusées')}${suffixe}`;
}

/** Échappe ce qui ferait du Markdown d'un texte libre (objectif, noms). @param {string} s */
const md = (s) => String(s).replace(/([\\`*_[\]<>|])/g, '\\$1');

/** Le rapport en Markdown (bouton « Copier le rapport »). @param {Rapport} r */
export function markdownRapport(r) {
  const l = [`## Rapport de mission — ${LIBELLES_RESULTAT[r.resultat] ?? 'Terminée'}`, '', `**Objectif :** ${md(r.objectif)}`, ''];
  if (r.fin) l.push(`- **Date :** ${new Date(r.fin).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}`);
  l.push(`- **Durée :** ${dureeLisible(r.dureeMs)}${r.attenteMs > 1000 ? ` (+ ${dureeLisible(r.attenteMs)} à attendre vos réponses)` : ''}`);
  l.push(`- **Actions de Claude :** ${r.actions}${r.sousAgents ? ` (dont ${pluriel(r.sousAgents, 'sous-agent')})` : ''}`);
  l.push(`- **Fichiers lus :** ${r.lus.length}${r.lus.length ? ` — ${r.lus.map((f) => `\`${f.nom}\``).join(', ')}` : ''}`);
  l.push(`- **Fichiers modifiés :** ${r.modifies.length}${r.modifies.length ? ` (${delta(r.ajouts, r.retraits)})` : ''}`);
  for (const f of r.modifies) l.push(`  - \`${f.nom}\` ${delta(f.ajouts, f.retraits)}`);
  l.push(`- **Commandes :** ${r.commandes.length}${r.commandes.length ? ` (${bilanCommandes(r).texte})` : ''}`);
  for (const c of r.commandes) l.push(`  - ${c.ok === true ? '✅' : c.ok === false ? '❌' : '…'} \`${c.commande.replace(/`/g, "'")}\``);
  const t = bilanTests(r);
  l.push(`- **Tests :** ${t ? `${t.ok ? 'verts' : 'en échec'} (${t.texte})` : 'aucun lancé'}`);
  l.push(`- **Autorisations :** ${bilanAutorisations(r)}`);
  if (r.erreur) l.push(`- **Erreur :** ${md(r.erreur)}`);
  if (!r.passe && r.xp !== null) l.push(`- **XP gagnée :** +${r.xp}${r.detailXp.length ? ` (${r.detailXp.map((d) => `${d.libelle} ${d.xp >= 0 ? '+' : ''}${d.xp}`).join(', ')})` : ''}`);
  if (r.passe) l.push('- *Mission passée, relue dans l’historique.*');
  l.push('', '— FORGE');
  return l.join('\n');
}

/**
 * Comment fêter un passage de Mark ou un trophée : grande célébration et son seulement dans un univers et quand les
 * célébrations des missions sont allumées ; dans « Sobre » ou coupées, un message discret, sans son.
 * @param {{celebrations: boolean}} missions @param {string} univers
 */
export function modeCelebration(missions, univers) {
  const grande = !!missions.celebrations && univers !== 'sobre';
  return { feter: grande, son: grande, discret: !grande };
}

/** Texte court de la barre d'XP : « Mark III · 45 % ». @param {any} p profil */
export function libelleXp(p) {
  return `${p.niveau.mark} · ${p.niveau.suivant === null ? 'max' : `${p.niveau.pct} %`}`;
}

/** Description complète (lecteurs d'écran, info-bulle). @param {any} p profil */
export function descriptionXp(p) {
  const n = p.niveau;
  const suite = n.suivant === null ? 'dernier palier atteint' : `${nombre(n.dansNiveau)} sur ${nombre(n.aFaire)} XP vers le palier suivant`;
  const serie = p.serie.jours ? `, série de ${pluriel(p.serie.jours, 'jour')}${p.serie.enDanger ? ' (à prolonger aujourd’hui)' : ''}` : '';
  return `${n.mark} — ${n.nom} : ${nombre(n.xp)} XP, ${suite}${serie}`;
}

/** Barres du journal (30 jours) : hauteur relative et libellé accessible de chaque jour. @param {{jour: string, missions: number, xp: number}[]} jours */
export function barresJours(jours) {
  const max = Math.max(1, ...jours.map((j) => j.missions));
  return jours.map((j) => {
    const [y, m, d] = j.jour.split('-').map(Number);
    const date = new Date(y, m - 1, d).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
    return { ...j, hauteur: j.missions / max, libelle: `${date} : ${pluriel(j.missions, 'mission')}${j.xp ? `, ${j.xp} XP` : ''}` };
  });
}
