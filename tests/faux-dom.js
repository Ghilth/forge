// Tout petit DOM de test (aucune dépendance) : de quoi construire le mini-HUD et les cartes d'autorisation sous Node.
// Le texte reste du texte : `textContent` ne crée jamais d'élément. Seul `innerHTML` analyserait du HTML — ici il est
// noté (`_innerHTML`) sans rien créer, pour qu'un test puisse vérifier qui l'utilise (les icônes, et elles seules).

const camel = (nom) => nom.replace(/-([a-z])/g, (_, c) => c.toUpperCase());

class FauxNoeud {
  constructor(doc) { this.ownerDocument = doc; this.parentNode = null; this.childNodes = []; }
  get parentElement() { return this.parentNode instanceof FauxElement ? this.parentNode : null; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
}

class FauxTexte extends FauxNoeud {
  constructor(doc, texte) { super(doc); this.nodeType = 3; this.data = String(texte); }
  get textContent() { return this.data; }
  set textContent(v) { this.data = String(v); }
}

export class FauxElement extends FauxNoeud {
  constructor(doc, tag) {
    super(doc);
    this.nodeType = 1;
    this.tagName = tag.toUpperCase();
    this.attributs = new Map();
    this.dataset = {};
    this.classes = new Set();
    this.ecouteurs = new Map();
    this.style = { setProperty() {}, removeProperty() {} };
    this.hidden = false;
    this.disabled = false;
    this._innerHTML = null;
    this.scrollTop = 0; this.scrollHeight = 0; this.clientHeight = 0;
    const el = this;
    this.classList = {
      add: (...c) => c.forEach((x) => el.classes.add(x)),
      remove: (...c) => c.forEach((x) => el.classes.delete(x)),
      contains: (c) => el.classes.has(c),
      toggle: (c, f) => { const on = f ?? !el.classes.has(c); if (on) el.classes.add(c); else el.classes.delete(c); return on; },
    };
  }
  get className() { return [...this.classes].join(' '); }
  set className(v) { this.classes = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get children() { return this.childNodes.filter((n) => n instanceof FauxElement); }
  get firstElementChild() { return this.children[0] ?? null; }
  setAttribute(n, v) {
    if (n === 'class') this.className = v;
    else if (n.startsWith('data-')) this.dataset[camel(n.slice(5))] = String(v);
    else this.attributs.set(n, String(v));
  }
  getAttribute(n) {
    if (n === 'class') return this.className;
    if (n.startsWith('data-')) return this.dataset[camel(n.slice(5))] ?? null;
    return this.attributs.get(n) ?? null;
  }
  removeAttribute(n) { if (n.startsWith('data-')) delete this.dataset[camel(n.slice(5))]; else this.attributs.delete(n); }
  #adopter(n) {
    const noeud = typeof n === 'string' ? new FauxTexte(this.ownerDocument, n) : n;
    noeud.remove();
    noeud.parentNode = this;
    return noeud;
  }
  append(...n) { for (const x of n) this.childNodes.push(this.#adopter(x)); }
  prepend(...n) { this.childNodes.unshift(...n.map((x) => this.#adopter(x))); }
  appendChild(n) { this.append(n); return n; }
  insertBefore(n, ref) {
    const noeud = this.#adopter(n);
    const i = this.childNodes.indexOf(ref);
    if (i === -1) this.childNodes.push(noeud); else this.childNodes.splice(i, 0, noeud);
    return n;
  }
  removeChild(n) { this.childNodes = this.childNodes.filter((x) => x !== n); n.parentNode = null; return n; }
  replaceChildren(...n) { for (const x of this.childNodes) x.parentNode = null; this.childNodes = []; this.append(...n); }
  replaceWith(n) { const p = this.parentNode; if (p) { p.insertBefore(n, this); this.remove(); } }
  get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
  set textContent(v) { this.replaceChildren(); if (String(v) !== '') this.append(String(v)); }
  set innerHTML(v) { this.replaceChildren(); this._innerHTML = String(v); }
  get innerHTML() { return this._innerHTML ?? ''; }
  addEventListener(type, f) { if (!this.ecouteurs.has(type)) this.ecouteurs.set(type, []); this.ecouteurs.get(type).push(f); }
  removeEventListener(type, f) { this.ecouteurs.set(type, (this.ecouteurs.get(type) ?? []).filter((x) => x !== f)); }
  dispatchEvent(ev) { for (const f of this.ecouteurs.get(ev.type) ?? []) f(ev); return true; }
  /** Comme un navigateur : un bouton désactivé ne reçoit pas le clic. */
  click() { if (this.disabled) return; this.dispatchEvent({ type: 'click', target: this }); }
  focus() {}
  /** Tous les descendants éléments, dans l'ordre du document. */
  *descendants() { for (const c of this.children) { yield c; yield* c.descendants(); } }
  querySelectorAll(selecteur) { return [...this.descendants()].filter((e) => correspond(e, selecteur, this)); }
  querySelector(selecteur) { return this.querySelectorAll(selecteur)[0] ?? null; }
  closest(selecteur) { let e = this; while (e instanceof FauxElement) { if (correspond(e, selecteur, null)) return e; e = e.parentNode; } return null; }
}

/** Un sélecteur simple : balise, .classe, [attr="v"], :not(…). @param {FauxElement} e @param {string} s */
function simple(e, s) {
  const re = /([a-z][a-z0-9-]*)|\.([\w-]+)|\[([\w-]+)(?:="?([^"\]]*)"?)?\]|:not\(([^)]*)\)/giy;
  let ok = true;
  let pos = 0;
  while (pos < s.length) {
    re.lastIndex = pos;
    const m = re.exec(s);
    if (!m) throw new Error(`Sélecteur non pris en charge par le faux DOM : ${s}`);
    pos = re.lastIndex;
    if (m[1] && e.tagName !== m[1].toUpperCase()) ok = false;
    if (m[2] && !e.classes.has(m[2])) ok = false;
    if (m[3]) { const v = e.getAttribute(m[3]); if (v === null || (m[4] !== undefined && v !== m[4])) ok = false; }
    if (m[5] !== undefined && simple(e, m[5])) ok = false;
  }
  return ok;
}

/** Sélecteur avec descendants (espace) et `:scope > x`. */
function correspond(e, selecteur, portee) {
  const s = selecteur.trim();
  if (s.startsWith(':scope >')) return e.parentNode === portee && simple(e, s.slice(8).trim());
  const parts = s.split(/\s+/);
  if (!simple(e, parts[parts.length - 1])) return false;
  let i = parts.length - 2;
  let a = e.parentNode;
  while (i >= 0 && a instanceof FauxElement) { if (simple(a, parts[i])) i--; a = a.parentNode; }
  return i < 0;
}

export class FauxDocument {
  constructor() {
    this.documentElement = new FauxElement(this, 'html');
    this.head = new FauxElement(this, 'head');
    this.body = new FauxElement(this, 'body');
    this.documentElement.append(this.head, this.body);
  }
  createElement(tag) { return new FauxElement(this, tag); }
  createElementNS(_ns, tag) { return new FauxElement(this, tag); }
  createTextNode(t) { return new FauxTexte(this, t); }
  importNode(n) { return n; }
}

/** Installe un faux `document` global (les modules de page s'en servent au moment de l'appel). */
export function installerFauxDom() {
  const doc = new FauxDocument();
  globalThis.document = /** @type {any} */ (doc);
  return doc;
}
