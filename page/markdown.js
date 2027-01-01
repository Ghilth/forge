// @ts-check
// Markdown minimal des réponses de Claude, SANS jamais d'innerHTML : le texte est découpé (fonction pure,
// testable dans Node) puis posé nœud par nœud en textContent. Paragraphes, listes, blocs de code, titres,
// `code` et **gras** ; tout le reste s'affiche tel quel.

/** @typedef {{type: 'texte'|'code'|'gras', texte: string}} Bout */
/** @typedef {{type: 'p'|'titre', lignes: Bout[][]} | {type: 'liste', ordonnee: boolean, items: Bout[][]} | {type: 'bloc', texte: string}} Bloc */

/** `code` et **gras** dans une ligne. @param {string} ligne @returns {Bout[]} */
export function decouperLigne(ligne) {
  /** @type {Bout[]} */
  const bouts = [];
  const re = /`([^`]+)`|\*\*([^*]+)\*\*/g;
  let i = 0;
  for (let m = re.exec(ligne); m; m = re.exec(ligne)) {
    if (m.index > i) bouts.push({ type: 'texte', texte: ligne.slice(i, m.index) });
    bouts.push(m[1] !== undefined ? { type: 'code', texte: m[1] } : { type: 'gras', texte: m[2] });
    i = m.index + m[0].length;
  }
  if (i < ligne.length) bouts.push({ type: 'texte', texte: ligne.slice(i) });
  return bouts;
}

const PUCE = /^\s*[-*+]\s+(.*)$/;
const NUMERO = /^\s*\d+[.)]\s+(.*)$/;
const TITRE = /^#{1,6}\s+(.*)$/;

/** Texte → blocs. @param {string} texte @returns {Bloc[]} */
export function decouperMarkdown(texte) {
  const lignes = String(texte ?? '').replace(/\r\n/g, '\n').split('\n');
  /** @type {Bloc[]} */
  const blocs = [];
  /** @type {string[]} */
  let para = [];
  const finirPara = () => {
    if (para.length) blocs.push({ type: 'p', lignes: para.map(decouperLigne) });
    para = [];
  };
  for (let i = 0; i < lignes.length; i++) {
    const l = lignes[i];
    if (/^\s*```/.test(l)) {
      finirPara();
      /** @type {string[]} */
      const code = [];
      for (i++; i < lignes.length && !/^\s*```/.test(lignes[i]); i++) code.push(lignes[i]);
      blocs.push({ type: 'bloc', texte: code.join('\n') });
      continue;
    }
    if (l.trim() === '') { finirPara(); continue; }
    const titre = TITRE.exec(l);
    if (titre) { finirPara(); blocs.push({ type: 'titre', lignes: [decouperLigne(titre[1])] }); continue; }
    const puce = PUCE.exec(l), numero = NUMERO.exec(l);
    if (puce || numero) {
      finirPara();
      const ordonnee = !puce;
      /** @type {Bout[][]} */
      const items = [];
      for (; i < lignes.length; i++) {
        const m = (ordonnee ? NUMERO : PUCE).exec(lignes[i]);
        if (m) items.push(decouperLigne(m[1]));
        else if (lignes[i].trim() !== '' && /^\s{2,}/.test(lignes[i]) && items.length) items[items.length - 1].push({ type: 'texte', texte: ` ${lignes[i].trim()}` });
        else { i--; break; }
      }
      blocs.push({ type: 'liste', ordonnee, items });
      continue;
    }
    para.push(l);
  }
  finirPara();
  return blocs;
}

/** @param {Document} doc @param {HTMLElement} parent @param {Bout[]} bouts */
function poserBouts(doc, parent, bouts) {
  for (const b of bouts) {
    if (b.type === 'texte') parent.append(doc.createTextNode(b.texte));
    else {
      const el = doc.createElement(b.type === 'code' ? 'code' : 'strong');
      el.textContent = b.texte;
      parent.append(el);
    }
  }
}

const SVG = 'http://www.w3.org/2000/svg';
/** Bouton « Copier » d'un bloc de code (icône dessinée nœud par nœud, libellé lisible par les lecteurs d'écran). @param {Document} doc @param {string} texte */
function boutonCopier(doc, texte) {
  const b = doc.createElement('button');
  b.type = 'button';
  b.className = 'copier-code';
  b.title = 'Copier le code';
  const svg = doc.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'ic');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const rect = doc.createElementNS(SVG, 'rect');
  for (const [k, v] of Object.entries({ width: '14', height: '14', x: '8', y: '8', rx: '2' })) rect.setAttribute(k, v);
  const chemin = doc.createElementNS(SVG, 'path');
  chemin.setAttribute('d', 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2');
  svg.append(rect, chemin);
  const libelle = doc.createElement('span');
  libelle.className = 'copier-libelle';
  libelle.textContent = 'Copier';
  b.append(svg, libelle);
  b.addEventListener('click', () => {
    const nav = /** @type {any} */ (doc.defaultView)?.navigator;
    nav?.clipboard?.writeText(texte).then(() => {
      libelle.textContent = 'Copié';
      setTimeout(() => { libelle.textContent = 'Copier'; }, 1500);
    }, () => { libelle.textContent = 'Copie impossible'; });
  });
  return b;
}

/**
 * Remplace le contenu de `conteneur` par le rendu du texte (textContent seulement).
 * @param {HTMLElement} conteneur @param {string} texte
 */
export function rendreMarkdown(conteneur, texte) {
  conteneur.replaceChildren();
  ajouterMarkdown(conteneur, texte);
}

/**
 * Fin du dernier bloc « fermé » : juste après la dernière ligne vide hors bloc de code. Une ligne vide remet le
 * découpage à zéro (paragraphe et liste finis), donc `decouperMarkdown(t)` = blocs de `t.slice(0, i)` suivis de
 * ceux de `t.slice(i)` : pendant l'écriture, seule la fin est à redécouper. Fonction pure.
 * @param {string} texte @returns {number}
 */
export function pointDeCoupe(texte) {
  let dans = false;
  let coupe = 0;
  let debut = 0;
  while (debut <= texte.length) {
    const fin = texte.indexOf('\n', debut);
    if (fin === -1) break; // dernière ligne, pas encore finie
    const ligne = texte.slice(debut, fin);
    if (/^\s*```/.test(ligne)) dans = !dans;
    else if (!dans && ligne.trim() === '') coupe = fin + 1;
    debut = fin + 1;
  }
  return coupe;
}

/** Ajoute au conteneur le rendu du texte, sans effacer ce qui y est déjà. @param {HTMLElement} conteneur @param {string} texte */
export function ajouterMarkdown(conteneur, texte) {
  const doc = conteneur.ownerDocument;
  for (const b of decouperMarkdown(texte)) {
    if (b.type === 'bloc') {
      const boite = doc.createElement('div');
      boite.className = 'bloc-code-boite';
      const pre = doc.createElement('pre');
      pre.className = 'bloc-code';
      pre.textContent = b.texte;
      boite.append(pre, boutonCopier(doc, b.texte));
      conteneur.append(boite);
    } else if (b.type === 'liste') {
      const liste = doc.createElement(b.ordonnee ? 'ol' : 'ul');
      for (const item of b.items) { const li = doc.createElement('li'); poserBouts(doc, li, item); liste.append(li); }
      conteneur.append(liste);
    } else {
      const p = doc.createElement('p');
      if (b.type === 'titre') p.className = 'titre-md';
      b.lignes.forEach((l, i) => { if (i) p.append(doc.createElement('br')); poserBouts(doc, p, l); });
      conteneur.append(p);
    }
  }
}
