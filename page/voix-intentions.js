// @ts-check
// Voix mains libres : compréhension LOCALE de ce qui a été dit (aucun service extérieur). Tolérante : accents,
// majuscules, ponctuation, petits mots (« euh », « s'il te plaît »), variantes de la reconnaissance (« forges »).
// Aucun accès au DOM : importable dans Node pour les tests.

/** Petits mots retirés avant de comprendre (jamais du texte dicté envoyé à Claude). */
const REMPLISSAGE = new Set(['euh', 'heu', 'hum', 'hmm', 'ben', 'bah', 'bon', 'alors', 'donc', 'please', 'stp', 'svp', 'merci', 'allez']);
const POLITESSE = /\b(s il te plait|s il vous plait|si tu veux bien|tu peux|est ce que tu peux|peux tu|pourrais tu|je voudrais que tu|j aimerais que tu)\b/g;
/** Mots qui précèdent le mot d'éveil (« Hé Forge », « OK Forge »). */
const AVANT_EVEIL = new Set(['he', 'eh', 'hey', 'ok', 'okay', 'oké', 'oke', 'dis', 'allo', 'ho', 'oh', 'et']);
/** « Forge » et ce que la reconnaissance en fait parfois. */
const EVEIL = new Set(['forge', 'forges', 'forger', 'forgent', 'forgez', 'forj', 'forje', 'forg']);

/** Minuscules, sans accents ni ponctuation, espaces simples. @param {string} t */
export function normaliser(t) {
  return String(t ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[’'`´-]/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Forme comparable d'une commande : normalisée, sans politesse ni petits mots en début ou fin. @param {string} t */
export function simplifier(t) {
  const mots = normaliser(t).replace(POLITESSE, ' ').split(' ').filter((m) => m && m !== 'euh' && m !== 'heu');
  while (mots.length && REMPLISSAGE.has(mots[0])) mots.shift();
  while (mots.length && REMPLISSAGE.has(mots[mots.length - 1])) mots.pop();
  return mots.join(' ');
}

/**
 * Cherche le mot d'éveil en TÊTE de phrase (« Forge, … », « Hé Forge … », « euh OK Forge … »).
 * @param {string} texte @returns {{eveil: boolean, reste: string}} reste : la suite, telle que dite
 */
export function detecterEveil(texte) {
  const mots = String(texte ?? '').trim().split(/\s+/).filter(Boolean);
  let i = 0;
  while (i < mots.length && (REMPLISSAGE.has(normaliser(mots[i])) || AVANT_EVEIL.has(normaliser(mots[i])))) i++;
  if (i < mots.length && EVEIL.has(normaliser(mots[i]))) {
    return { eveil: true, reste: mots.slice(i + 1).join(' ').replace(/^[\s,.;:!?…-]+/, '') };
  }
  return { eveil: false, reste: String(texte ?? '').trim() };
}

/** Retire « c'est tout » (fin de commande dite à voix haute) de la fin d'un texte. @param {string} t */
export function sansFinDeCommande(t) {
  return String(t ?? '').replace(/[\s,.;]*c\s*['’]?\s*est\s+tout[\s.!]*$/i, '').trim();
}
/** Le texte finit par « c'est tout » ? @param {string} t */
export function finDeCommande(t) { return /\bc est tout$/.test(normaliser(t)); }

/** Distance d'édition (petits mots seulement). @param {string} a @param {string} b */
export function distance(a, b) {
  const l = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = l[0]; l[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = l[j];
      l[j] = Math.min(l[j] + 1, l[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = t;
    }
  }
  return l[b.length];
}

/**
 * Trouve un univers d'après un nom dit (« cyberpunk », « le jardin zen », « station »).
 * @param {string} dit @param {{id: string, nom: string}[]} liste @returns {string|null} id
 */
export function trouverUnivers(dit, liste) {
  const d = simplifier(dit).replace(/^(l|le|la|les|un|une|du|de|en|pour|au|univers|theme)\s+/g, '').replace(/^(l|le|la|les)\s+/, '');
  if (!d) return null;
  let meilleur = null, score = Infinity;
  for (const u of liste) {
    const mots = [normaliser(u.id), ...normaliser(u.nom).split(' ').filter((m) => m.length >= 3), normaliser(u.nom)];
    for (const m of mots) {
      const s = m === d ? 0 : (m.startsWith(d) || d.startsWith(m)) && Math.min(m.length, d.length) >= 4 ? 0.5 : distance(m, d);
      if (s < score) { score = s; meilleur = u.id; }
    }
  }
  return score <= Math.max(1, Math.floor(d.length / 4)) ? meilleur : null;
}

/**
 * @typedef {{type: 'vide'} | {type: 'arreter'} | {type: 'nouvelle'} | {type: 'hologramme'} | {type: 'mini-hud'}
 *   | {type: 'musique', action: 'lecture'|'pause'|'suivante'} | {type: 'univers', id: string|null, dit: string}
 *   | {type: 'lire-reponse'} | {type: 'repeter'} | {type: 'lire-demande'}
 *   | {type: 'autoriser', portee: 'une-fois'|'toujours'|'projet'} | {type: 'refuser'}
 *   | {type: 'mains-libres-off'} | {type: 'annuler'} | {type: 'modifier'} | {type: 'envoyer'}
 *   | {type: 'dictee', texte: string}} Intention
 */

/** @type {[RegExp, (m: RegExpMatchArray) => Intention][]} commandes (sur le texte simplifié, phrase entière) */
const COMMANDES = [
  [/^(arrete|arreter|arretez|arretait|arrete toi|stop|stoppe|stopper|interromps|interrompre|halte)( claude| tout| le travail| ca| la| maintenant)?$/, () => ({ type: 'arreter' })],
  [/^((ouvre|ouvrir|commence|demarre|lance|cree|nouvelle?|une nouvelle?)\s)*(nouvelle |nouveau |une nouvelle )?(conversation|discussion|chat|session)( nouvelle)?$|^on recommence( a zero)?$|^recommence a zero$/, () => ({ type: 'nouvelle' })],
  [/^((ouvre|ouvrir|affiche|afficher|montre|montre moi|lance|voir)\s)?(l |le |la )?(hologrammes?|holo|holo ?grammes?|olo ?grammes?|lolo ?grammes?|lolo graham|l holo|constellation)( du projet)?$/, () => ({ type: 'hologramme' })],
  [/^((ouvre|ouvrir|affiche|afficher|montre|lance)\s)?(le )?(mini ?hud|mini h u d|petit hud|mini fenetre|mini ud)$/, () => ({ type: 'mini-hud' })],
  [/^(pause|mets en pause|mettre en pause|musique pause|coupe la musique|arrete la musique|stop la musique|stoppe la musique|silence|chut)$/, () => ({ type: 'musique', action: 'pause' })],
  [/^(suivante?|suivant|musique suivante|morceau suivant|chanson suivante|piste suivante|change de musique|change de morceau|passe au suivant|passe a la suivante|next)$/, () => ({ type: 'musique', action: 'suivante' })],
  [/^(musique|de la musique|lance la musique|mets de la musique|mets la musique|joue de la musique|joue la musique|reprends la musique|remets la musique|play|lecture)$/, () => ({ type: 'musique', action: 'lecture' })],
  [/^(change|changer|passe|passer|mets|mettre|bascule|choisis)?\s?(d |de |l |a l |en |vers l )?(univers|theme|ambiance)( pour| en| vers| a)?\s+(.+)$/, (m) => ({ type: 'univers', id: null, dit: m[5] })],
  [/^(lis|lire|lit|relis|lis moi|lis nous)( moi)?( la| sa| ta)?( derniere)? reponse( de claude)?$|^lis ce que (claude a|tu as|il a) (dit|repondu|ecrit)$|^(resume|resume moi) la reponse$|^qu est ce qu il a (dit|repondu)$/, () => ({ type: 'lire-reponse' })],
  [/^(repete|repeter|repetes|repete ca|repete moi|redis|redis le|redis ca|encore une fois|tu as dit quoi|pardon|quoi)$/, () => ({ type: 'repeter' })],
  [/^(lis|lire|lit|lis moi)( moi)? (la |l )?(demande|autorisation|carte)( d autorisation)?$|^qu est ce qu (il|claude) demande$|^c est quoi (la demande|l autorisation)$/, () => ({ type: 'lire-demande' })],
  [/^(j )?(autorise|autoriser|accepte|accepter|valide|valider)( le| la| l| ca| cette action| la demande)? toujours( pour)? (ce |le )?projet$|^toujours pour ce projet$/, () => ({ type: 'autoriser', portee: 'projet' })],
  [/^(j )?(autorise|autoriser|accepte|accepter|valide|valider)( le| la| l| ca| cette action| la demande)? toujours( pour cette conversation)?$|^toujours( pour cette conversation)?$/, () => ({ type: 'autoriser', portee: 'toujours' })],
  [/^(oui |ok |vas y |d accord )?(j )?(autorise|autoriser|accepte|accepter|valide|valider)( le| la| l| ca| cette action| la demande)?( une fois| pour une fois| cette fois| juste une fois)?$|^(oui )?une fois$/, () => ({ type: 'autoriser', portee: 'une-fois' })],
  [/^(non|non merci|refuse|refuser|je refuse|rejette|rejeter|interdis|interdire|n autorise pas|ne l autorise pas|pas d accord|surtout pas|refuse la demande|refuse ca|non refuse)$/, () => ({ type: 'refuser' })],
  [/^(arrete|coupe|desactive|quitte|sors du|eteins)( le)?( mode)? mains libres$|^(arrete|cesse) d ecouter$|^ne m ecoute plus$|^(va|tu peux aller) dormir$/, () => ({ type: 'mains-libres-off' })],
];

/**
 * Pendant le compte à rebours : seulement annuler / modifier / envoyer. ASYMÉTRIQUE (revue de sécurité) : annuler et
 * modifier se comprennent même dans un résultat provisoire ou entouré de mots inconnus ; « envoyer » seulement sur un
 * résultat final sans mot inconnu (« ne l'envoie pas » donnait « [unk] envoie [unk] »), et jamais « c'est » seul.
 */
const CONTROLES = [
  [/^(annule|annuler|annulez|annulation|stop|stoppe|arrete|arreter|non|laisse tomber|oublie|efface|supprime)( ca| tout| le message| l envoi)?$/, 'annuler'],
  [/^(modifie|modifier|modifies|corrige|corriger|attends|attendez|attend|garde|garde le|je modifie|je corrige|pas encore)( le| ca| le message)?$|^(ne |n )?(l )?envoie pas$|^(ne |n )?l envoie pas( encore)?$/, 'modifier'],
  [/^(envoie|envoyer|envoies|envoie le|envoie ca|vas y|c est bon|c est parti|ok envoie)$/, 'envoyer'],
];

/**
 * Comprend une phrase (sans le mot d'éveil). `contexte` : 'commande' (après « Forge ») ou 'compte' (pendant le
 * compte à rebours avant envoi : seuls annuler / modifier / envoyer comptent, le reste est ignoré → null).
 * @param {string} texte @param {{contexte?: 'commande'|'compte', univers?: {id: string, nom: string}[]}} [o]
 * @returns {Intention|null}
 */
export function analyserIntention(texte, o = {}) {
  const s = simplifier(texte);
  if (o.contexte === 'compte') {
    // « envoyer » : la phrase exacte (non simplifiée : « c'est bon » ne doit pas devenir « c'est »).
    for (const [re, type] of CONTROLES) if (/** @type {RegExp} */ (re).test(type === 'envoyer' ? normaliser(texte) : s)) return /** @type {Intention} */ ({ type });
    return null;
  }
  if (!s) return { type: 'vide' };
  for (const [re, fabrique] of COMMANDES) {
    const m = s.match(re);
    if (m) {
      const i = fabrique(m);
      if (i.type === 'univers') return { ...i, id: trouverUnivers(i.dit, o.univers ?? []) };
      return i;
    }
  }
  const dicte = sansFinDeCommande(texte);
  return dicte ? { type: 'dictee', texte: dicte } : { type: 'vide' };
}
