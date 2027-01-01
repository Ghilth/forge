/* FORGE — effets des univers : décor animé, démarrage, texte qui « décode », réticule,
 * lectures d'en-tête, jauge, célébrations, et chef d'orchestre des sons et de la voix.
 * Repris de la maquette (maquette/effets.js) ; différences : les lectures d'en-tête affichent de VRAIES
 * valeurs (fournies par `donnees`, jamais de chiffres inventés). innerHTML n'est employé que pour des gabarits
 * constants ou dont chaque valeur insérée est un nombre ou passe par `esc()` ; un texte venu des données
 * (titre, message) est toujours posé en textContent.
 * Les textes (statuts, salutation, célébrations, démarrage…) viennent du manifeste de l'univers, le décor et les
 * célébrations propres à un univers de son paquet (univers/<id>/effets.js, interface décrite dans docs/univers.md),
 * ses sons de univers/<id>/sons.js : ce moteur les charge (Univers.charger) et les branche.
 * L'application appelle seulement
 *   Effets.init({ ...sélecteurs, donnees })  une fois, quand le DOM est prêt ;
 *                                        donnees() → { actions, duree, lien } (textes courts déjà formatés)
 *   Effets.configurer(reglages, etat)    à chaque changement d'apparence (etat = retour de Theme.appliquerTheme)
 *   Effets.signaler(type, detail)        travail-debut, tests-ok, tour-fini, autorisation {risque},
 *                                        autorisation-reponse {ok}, micro-on, micro-off, erreur, frappe,
 *                                        niveau {titre, sous, feter, son}, trophee {son} (missions)
 *   Effets.demarrage({ force })          séquence d'allumage (une fois par session, passable)
 *   Effets.decoder(el, texte)            révèle un titre caractère par caractère
 *
 * Règles tenues ici : le mouvement ne porte jamais d'information seule ; tout est passable (clic/touche) ;
 * rien ne clignote plus de 3 fois par seconde ; transform/opacity seulement ; décor en pause quand l'onglet
 * est caché ; « moins d'animations » (système ou réglage) coupe le mouvement mais garde le style.
 */
(function (racine) {
  'use strict';

  const doc = racine.document;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (s) => (typeof s === 'string' ? doc.querySelector(s) : s);

  // ───────── Textes de chaque univers (manifeste du paquet) ─────────
  const TEXTES_VIDES = { statut: {}, codes: {}, verrou: '', lectures: null, salut: null, celebration: { tests: ['Terminé', ''], fin: ['Terminé', ''] }, boot: null, decode: null, jauge: 'segments' };
  const VOIX = {
    'tests-ok': 'Tests terminés. Tout est vert.',
    'tour-fini': 'Réponse prête.',
    autorisation: 'Autorisation requise.',
    'autorisation-attention': 'Attention : action irréversible. Autorisation requise.',
    erreur: 'Une erreur est survenue.',
  };
  const TYPES = { lecture: 'LECTURE', commande: 'COMMANDE', modif: 'MODIFICATION', recherche: 'RECHERCHE', agent: 'SOUS-AGENT', web: 'WEB', autre: 'OUTIL' };

  // ───────── État ─────────
  let el = {};
  let reglages = null;
  let univers = 'sobre';
  const paquet = () => (racine.Univers && racine.Univers.get(univers)) || null;
  const T = () => (paquet() && paquet().textes) || TEXTES_VIDES;
  const reduitSysteme = () => racine.matchMedia && racine.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mouvementReduit = () => reduitSysteme() || !reglages || !reglages.anim.animations;

  // ───────── Texte qui décode ─────────
  const GLYPHES = { scramble: 'ABCDEFHKLMNPRSTVXZ0123456789<>/=+#', glitch: '▓▒░█<>/\\|_-=+#@$%&' };
  const finals = new WeakMap();
  const enCours = new Set();
  /** Révèle `texte` dans `el`. Le vrai texte reste lisible par les lecteurs d'écran (span .sr-only). */
  function decoder(cible, texte) {
    const e = $(cible);
    if (!e) return;
    const final = texte != null ? String(texte) : (finals.get(e) || e.textContent);
    finals.set(e, final);
    const mode = T().decode;
    if (!mode || mouvementReduit()) { poserFinal(e, final); return; }
    let vis = e.querySelector(':scope > .decode');
    if (!vis) {
      // Jamais d'innerHTML : le titre peut venir d'un message de l'utilisateur.
      const sr = doc.createElement('span'); sr.className = 'sr-only'; sr.textContent = final;
      vis = doc.createElement('span'); vis.className = 'decode'; vis.setAttribute('aria-hidden', 'true');
      e.replaceChildren(sr, vis);
    } else {
      const sr = e.querySelector(':scope > .sr-only');
      if (sr) sr.textContent = final;
    }
    enCours.add(e);
    const duree = mode === 'frappe' ? Math.min(900, 28 * final.length) : Math.min(650, 260 + 9 * final.length);
    const debut = performance.now();
    const g = GLYPHES[mode] || '';
    // setTimeout plutôt que requestAnimationFrame : ~30 images/s suffisent, et le texte finit même onglet caché.
    const pas = () => {
      if (!enCours.has(e)) return;
      const p = Math.min(1, (performance.now() - debut) / duree);
      const fixe = Math.floor(p * final.length);
      let s = final.slice(0, fixe);
      if (mode === 'frappe') s += p < 1 ? '█' : '';
      else for (let i = fixe; i < final.length; i++) s += /\s/.test(final[i]) ? final[i] : g[(Math.random() * g.length) | 0];
      vis.textContent = s;
      if (p < 1) setTimeout(pas, 33); else { enCours.delete(e); vis.textContent = final; }
    };
    pas();
  }
  function poserFinal(e, final) {
    enCours.delete(e);
    const vis = e.querySelector(':scope > .decode');
    if (vis) vis.textContent = final; else e.textContent = final;
  }
  function toutFinir() { [...enCours].forEach((e) => poserFinal(e, finals.get(e))); }

  // ───────── Lectures d'en-tête et codes des panneaux ─────────
  // Valeurs réelles fournies par l'application (nombre d'actions du tour, durée, état de la liaison).
  let donnees = () => ({ actions: '0', duree: '—', lien: 'OK' });
  let minuteurLectures = null;
  function majLectures() {
    if (!el.lectures) return;
    if (!T().lectures) { el.lectures.replaceChildren(); return; }
    const etat = (el.statut && el.statut.dataset.etat) || 'pret';
    let d;
    try { d = donnees() || {}; } catch { d = {}; }
    const lignes = racine.Univers.lectures(univers, T().statut[etat] || '', { actions: String(d.actions ?? '0'), duree: String(d.duree ?? '—'), lien: String(d.lien ?? '—') });
    const h = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    el.lectures.dataset.etat = etat;
    const morceau = (k, v, cls) => {
      const s = doc.createElement('span'); s.className = cls;
      if (k) { const b = doc.createElement('b'); b.textContent = k; s.append(b); }
      const em = doc.createElement('em'); em.textContent = v; s.append(em);
      return s;
    };
    el.lectures.replaceChildren(...lignes.map(([k, v]) => morceau(k, v, 'lect')), morceau('', h, 'lect lect-heure'));
  }
  function horloge() {
    clearInterval(minuteurLectures);
    minuteurLectures = setInterval(() => {
      if (doc.hidden || univers === 'sobre') return;
      majLectures();
    }, 1000);
  }
  function majCodes() {
    for (const [cle, sel] of Object.entries(el.panneaux || {})) {
      const p = $(sel);
      if (!p) continue;
      let c = p.querySelector(':scope > .code-panneau');
      const texte = T().codes[cle] || '';
      if (!texte) { c && c.remove(); continue; }
      if (!c) { c = doc.createElement('span'); c.className = 'code-panneau'; c.setAttribute('aria-hidden', 'true'); p.prepend(c); }
      c.textContent = texte;
    }
  }

  // ───────── Réticule et jauge (panneau d'activité) ─────────
  let derniereCible = null, rafReticule = 0;
  function planifierReticule() { if (!rafReticule) rafReticule = requestAnimationFrame(() => { rafReticule = 0; majReticule(); majJauge(); }); }
  function majReticule() {
    const ret = el.reticule, zone = el.actions;
    if (!ret || !zone) return;
    const cibles = univers === 'sobre' ? [] : zone.querySelectorAll('.carte[data-statut="cours"], .res-ligne:has(> .statut-cours)');
    const cible = cibles[cibles.length - 1];
    if (!cible) { ret.classList.add('repos'); derniereCible = null; return; }
    const base = el.activite.getBoundingClientRect();
    const vue = zone.getBoundingClientRect();
    const r = (cible.matches('.carte') ? cible.querySelector(':scope > .carte-tete') || cible : cible).getBoundingClientRect();
    if (r.bottom < vue.top || r.top > vue.bottom) { ret.classList.add('repos'); return; }
    const m = 4;
    ret.hidden = false;
    ret.classList.remove('repos');
    ret.style.width = (r.width + 2 * m) + 'px';
    ret.style.height = (r.height + 2 * m) + 'px';
    ret.style.transform = `translate(${r.left - base.left - m}px, ${r.top - base.top - m}px)`;
    const cle = cible.dataset.cle || cible.dataset.id;
    if (cle !== derniereCible) {
      derniereCible = cle;
      const type = (cible.className.match(/\bk-(\w+)/) || [])[1];
      ret.querySelector('.reticule-libelle').textContent = `${T().verrou} · ${TYPES[type] || ''}`;
      const cadre = ret.firstElementChild;
      cadre.classList.remove('verrou'); void cadre.offsetWidth; cadre.classList.add('verrou');
      Sons.jouer('verrou');
    }
  }
  function majJauge() {
    const j = el.jauge, zone = el.actions;
    if (!j || !zone) return;
    const total = zone.querySelectorAll('.statut').length;
    const ok = zone.querySelectorAll('.statut-ok').length;
    const cours = zone.querySelectorAll('.statut-cours').length;
    j.hidden = !total || univers === 'sobre';
    if (j.hidden) return;
    const N = 12, pleins = Math.round((ok / total) * N);
    if (T().jauge === 'texte') {
      j.textContent = `[${'#'.repeat(pleins)}${'.'.repeat(N - pleins)}] ${String(ok).padStart(2, '0')}/${String(total).padStart(2, '0')}`;
      return;
    }
    let s = '';
    for (let i = 0; i < N; i++) s += `<i class="${i < pleins ? 'plein' : i === pleins && cours ? 'actif' : ''}"></i>`;
    j.innerHTML = s + `<b>${Math.round((ok / total) * 100)} %</b>`;
  }

  // ───────── Paquet de l'univers : décor, célébrations, état (univers/<id>/effets.js) ─────────
  // Le moteur garde la main sur ce qui doit être sûr partout : une seule boucle d'animation (≈ 30 images/s), en pause
  // quand la fenêtre est cachée, réduite à une image fixe si moins d'animations ; le paquet ne fait que dessiner.
  let canvas = null, g2 = null, rafDecor = 0, derniereImage = 0, dessin = null, aRedimensionner = false;
  const souris = { x: 0, y: 0, cx: 0, cy: 0 };
  let actif = { id: null, effets: null, cle: '' }; // paquet monté
  let generation = 0;
  const ETATS = { pret: 'pret', travail: 'occupe', attente: 'attente', erreur: 'erreur' };
  const contexte = () => ({
    univers,
    canvas,
    canvas2d: () => g2,
    fond: doc.querySelector('.fond'),
    racine: doc.documentElement,
    souris,
    decorActif: () => !!(paquet() && paquet().drapeaux.decor && reglages && reglages.anim.decor),
    mouvementReduit,
    couleur: (nom) => getComputedStyle(doc.documentElement).getPropertyValue(nom).trim(),
    redimensionne: () => { const r = aRedimensionner; aRedimensionner = false; return r; },
    /** Boucle de dessin du décor : fn(t, dt). Rend une fonction d'arrêt. Une image fixe si moins d'animations. */
    boucle: (fn) => {
      dessin = fn;
      afficherCanvas(true);
      if (mouvementReduit()) { try { fn(0, 0); } catch { /* rien */ } }
      else relancerBoucle();
      return () => {
        if (dessin !== fn) return;
        dessin = null; cancelAnimationFrame(rafDecor); rafDecor = 0; effacerCanvas(); afficherCanvas(false);
      };
    },
  });
  function afficherCanvas(oui) { if (canvas) canvas.classList.toggle('actif', oui); }
  function effacerCanvas() { if (g2 && canvas) g2.clearRect(0, 0, canvas.width, canvas.height); }
  function redimensionner() {
    if (!canvas) return;
    const dpr = Math.min(racine.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr);
    g2.setTransform(dpr, 0, 0, dpr, 0, 0);
    aRedimensionner = true;
    if (dessin && mouvementReduit()) { try { dessin(0, 0); } catch { /* rien */ } }
  }
  function relancerBoucle() { if (!rafDecor && dessin && !doc.hidden && !mouvementReduit()) rafDecor = requestAnimationFrame(boucle); }
  function boucle(t) {
    rafDecor = 0;
    if (!dessin || doc.hidden) return;
    if (t - derniereImage >= 33) { // 30 images/s suffisent à un fond lent
      const dt = Math.min(100, t - (derniereImage || t));
      derniereImage = t;
      souris.cx += (souris.x - souris.cx) * 0.05; souris.cy += (souris.y - souris.cy) * 0.05;
      try { dessin(t, dt); } catch (err) { console.warn(`Univers « ${actif.id} » : décor`, err); dessin = null; return; }
    }
    rafDecor = requestAnimationFrame(boucle);
  }
  /** Appel protégé d'un crochet du paquet : une erreur dans un paquet ne casse jamais l'interface. */
  function crochet(nom, ...args) {
    const e = actif.effets;
    if (e && typeof e[nom] === 'function') {
      try { e[nom](...args); } catch (err) { console.warn(`Univers « ${actif.id} » : ${nom}`, err); }
    }
  }
  /** Monte le paquet de l'univers courant (ou le remonte quand le décor ou les animations changent). */
  function majPaquet() {
    const R = racine.Univers;
    if (!R) return;
    const cle = [univers, !!(reglages && reglages.anim.decor), mouvementReduit()].join('|');
    if (actif.id === univers && actif.cle === cle) return;
    if (actif.id === univers) { // même univers : remonté avec les nouveaux réglages (ou plus tard, s'il charge encore)
      actif.cle = cle;
      if (actif.effets) { crochet('demonter'); crochet('monter', contexte()); }
      return;
    }
    crochet('demonter');
    actif = { id: univers, effets: null, cle };
    const g = ++generation, id = univers;
    R.charger(id).then(({ effets, sons }) => {
      if (sons && racine.Sons) racine.Sons.enregistrer(id, sons);
      if (g !== generation) return; // un autre univers a été choisi entre-temps
      actif.effets = effets;
      crochet('monter', contexte());
      crochet('etat', ETATS[(el.statut && el.statut.dataset.etat) || 'pret'] || 'pret');
    });
  }

  // ───────── Démarrage (une fois par session) ─────────
  let boot = null;
  function demarrage({ force = false } = {}) {
    try { return allumer(force); } catch (err) {
      console.warn('Effets : démarrage', err);
      doc.documentElement.classList.remove('boot-en-cours');
      doc.querySelector('body > .boot')?.remove();
      boot = null;
      return false;
    }
  }
  function allumer(force) {
    const b = T().boot;
    if (!b || !Array.isArray(b.lignes) || !reglages || (!reglages.anim.demarrage && !force) || mouvementReduit()) return false;
    try { if (!force && sessionStorage.getItem('mon-editeur.demarre')) return false; sessionStorage.setItem('mon-editeur.demarre', '1'); } catch { /* rien */ }
    const ov = doc.createElement('div');
    ov.className = 'boot';
    ov.setAttribute('aria-hidden', 'true');
    ov.innerHTML = `<div class="boot-centre"><span class="boot-anneau"><i></i><i></i></span><p class="boot-titre">${esc(b.titre)}</p>
      <ul class="boot-lignes">${b.lignes.filter((l) => Array.isArray(l) && l.length === 2).map(([k, v], i) => `<li style="--i:${i}"><span>${esc(k)}</span><b>${esc(v)}</b></li>`).join('')}</ul>
      <p class="boot-passer">Cliquez ou appuyez sur une touche pour passer</p></div>`;
    doc.body.append(ov);
    const racineEl = doc.documentElement;
    racineEl.classList.add('boot-en-cours');
    Sons.jouer('debut');
    const finir = () => {
      if (!boot) return;
      clearTimeout(boot.t1); clearTimeout(boot.t2);
      removeEventListener('pointerdown', finir, true); removeEventListener('keydown', finir, true);
      racineEl.classList.remove('boot-en-cours');
      ov.remove(); boot = null;
    };
    boot = {
      t1: setTimeout(() => ov.classList.add('fin'), 950),
      t2: setTimeout(finir, 1250),
    };
    addEventListener('pointerdown', finir, true); addEventListener('keydown', finir, true);
    return true;
  }

  // ───────── Célébrations ─────────
  let derniereCelebration = 0, minuteurCeleb = null;
  // Types : « tests-ok », « tour-fini » (textes du manifeste), « niveau » (passage de Mark) et « trophee » (textes
  // fournis par l'application). Un passage de niveau ou un trophée n'est jamais avalé par l'anti-doublon du tour.
  const TYPES_CELEB = { 'tests-ok': 'tests', 'tour-fini': 'fin', niveau: 'niveau', trophee: 'trophee' };
  function celebrer(type, textes) {
    if (!reglages || !reglages.anim.celebrations || !el.celebration) return;
    const n = Date.now();
    const special = type === 'niveau' || type === 'trophee';
    if (!special && n - derniereCelebration < 3500) return; // une seule fête par tour
    derniereCelebration = n;
    const genre = TYPES_CELEB[type] || 'fin';
    const paire = (T().celebration || {})[genre === 'tests' ? 'tests' : 'fin'];
    const titre = String((textes && textes.titre) || (Array.isArray(paire) && paire[0]) || 'Terminé');
    const sous = textes && typeof textes.sous === 'string' ? textes.sous : Array.isArray(paire) && typeof paire[1] === 'string' ? paire[1] : '';
    const c = el.celebration;
    const zone = (el.centre || doc.body).getBoundingClientRect();
    c.style.setProperty('--cx', `${zone.left + zone.width / 2}px`);
    c.style.setProperty('--cy', `${zone.top + zone.height * 0.42}px`);
    c.innerHTML = `<div class="celeb-scene"><span class="celeb-onde"></span><span class="celeb-onde"></span><span class="celeb-onde"></span>
      <span class="celeb-barre"></span><p class="celeb-titre" data-texte="${esc(titre)}"></p>${sous ? `<p class="celeb-sous">${esc(sous)}</p>` : ''}</div>`;
    c.hidden = false;
    c.dataset.type = genre;
    c.classList.remove('joue'); void c.offsetWidth; c.classList.add('joue');
    const t = c.querySelector('.celeb-titre');
    t.textContent = titre;
    if (T().decode) decoder(t, titre);
    crochet('celebrer', genre, { scene: c.querySelector('.celeb-scene'), titre, sous, mouvementReduit: mouvementReduit(), calque });
    clearTimeout(minuteurCeleb);
    minuteurCeleb = setTimeout(() => { c.hidden = true; c.classList.remove('joue'); }, 1250);
  }

  /**
   * Calque de célébration offert aux paquets (info.calque) : un canvas plein écran posé dans la célébration, sans clic
   * intercepté, effacé à chaque image puis retiré tout seul. `dessin(g, s, dt)` reçoit le contexte 2D (déjà à
   * l'échelle : on dessine en pixels CSS), le temps écoulé et le pas en secondes. Durée plafonnée à 1,2 s ; rien si
   * moins d'animations ; un nouveau calque remplace le précédent. `echelle` : pixels du canvas par pixel CSS (défaut :
   * la densité de l'écran, 1,5 au plus ; sous 1, de gros pixels nets). Rend vrai si le calque est lancé.
   */
  let calqueCv = null;
  function calque(dessin, { duree = 1.2, echelle } = {}) {
    if (typeof dessin !== 'function' || mouvementReduit() || !el.celebration) return false;
    if (calqueCv) calqueCv.remove();
    const d = Math.min(1.2, Math.max(0.1, Number(duree) || 1.2));
    const k = Number(echelle) > 0 ? Math.min(Number(echelle), 1.5) : Math.min(racine.devicePixelRatio || 1, 1.5);
    const cv = doc.createElement('canvas');
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = `position:fixed;inset:0;width:100%;height:100%;pointer-events:none${k < 1 ? ';image-rendering:pixelated' : ''}`;
    cv.width = Math.ceil(innerWidth * k); cv.height = Math.ceil(innerHeight * k);
    el.celebration.prepend(cv);
    calqueCv = cv;
    const g = cv.getContext('2d');
    const finir = () => { cv.remove(); if (calqueCv === cv) calqueCv = null; };
    const debut = performance.now();
    let prec = debut;
    const pas = (t) => {
      if (calqueCv !== cv) return;
      const s = Math.max(0, (t - debut) / 1000), dt = Math.min(0.05, Math.max(0, (t - prec) / 1000));
      prec = t;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      g.clearRect(0, 0, cv.width, cv.height);
      g.setTransform(k, 0, 0, k, 0, 0);
      try { dessin(g, Math.min(s, d), dt); } catch (err) { console.warn(`Univers « ${actif.id} » : calque`, err); finir(); return; }
      if (s < d) requestAnimationFrame(pas); else finir();
    };
    requestAnimationFrame(pas);
    return true;
  }

  // ───────── Chef d'orchestre ─────────
  let derniereVoix = 0;
  function parler(cle) {
    const n = Date.now();
    if (cle === 'tour-fini' && n - derniereVoix < 4000) return; // « Tests terminés » vient d'être dit
    derniereVoix = n;
    Sons.parler(VOIX[cle]);
  }
  /** Une étape d'un signal : une erreur (paquet mal formé, son, voix) est signalée sans casser la fin du tour. */
  function sur(type, f) {
    try { f(); } catch (err) { console.warn(`Effets : « ${type} »`, err); }
  }
  function signaler(type, detail = {}) {
    const d = detail && typeof detail === 'object' ? detail : {};
    const jouer = (nom) => sur(type, () => Sons.jouer(nom));
    const dire = (cle) => sur(type, () => parler(cle));
    const feter = (t) => sur(type, () => celebrer(t, d));
    switch (type) {
      case 'travail-debut': jouer('debut'); break;
      case 'tests-ok': jouer('succes'); feter('tests-ok'); dire('tests-ok'); break;
      case 'tour-fini': jouer(Date.now() - derniereCelebration < 3500 ? 'fin' : 'succes'); feter('tour-fini'); dire('tour-fini'); break;
      case 'autorisation':
        jouer(d.risque === 'attention' ? 'alerteForte' : 'alerte');
        dire(d.risque === 'attention' ? 'autorisation-attention' : 'autorisation');
        break;
      case 'autorisation-reponse': jouer(d.ok ? 'confirmation' : 'refus'); break;
      case 'micro-on': jouer('microOn'); break;
      case 'micro-off': jouer('microOff'); break;
      case 'erreur': jouer('erreur'); dire('erreur'); break;
      case 'frappe': jouer('frappe'); break;
      // Missions : passage de Mark (célébration + son) et trophée (son ; la page montre une bannière). La page décide
      // (`feter`, `son`) : rien du tout dans « Sobre » ou quand les célébrations des missions sont coupées.
      case 'niveau': if (d.son !== false) jouer('niveau'); if (d.feter !== false) feter('niveau'); break;
      case 'trophee': if (d.son !== false) jouer('trophee'); break;
      default: break;
    }
    if (doc) sur(type, () => doc.dispatchEvent(new CustomEvent('editeur:evenement', { detail: { type, ...d } })));
  }

  // ───────── Branchements ─────────
  function init(config = {}) {
    el = {
      lectures: $(config.lectures || '#lectures'),
      statut: $(config.statut || '#statut'),
      titre: $(config.titre || '#titre-conv'),
      fil: $(config.fil || '#fil-colonne'),
      actions: $(config.actions || '#actions'),
      activite: $(config.activite || '#activite'),
      reticule: $(config.reticule || '#reticule'),
      jauge: $(config.jauge || '#jauge'),
      centre: $(config.centre || '#centre'),
      celebration: $(config.celebration || '#celebration'),
      panneaux: config.panneaux || { laterale: '#laterale', entete: '#entete', centre: '#centre', activite: '#activite' },
    };
    if (typeof config.donnees === 'function') donnees = config.donnees;
    canvas = $(config.decor || '#decor');
    g2 = canvas && canvas.getContext('2d');
    if (canvas) redimensionner();
    addEventListener('resize', () => { redimensionner(); planifierReticule(); });
    addEventListener('pointermove', (e) => { souris.x = e.clientX / innerWidth - 0.5; souris.y = e.clientY / innerHeight - 0.5; }, { passive: true });
    doc.addEventListener('visibilitychange', () => { if (!doc.hidden) relancerBoucle(); });
    // « Moins d'animations » changé pendant la session : décor et textes qui décodent suivent aussitôt.
    const mqReduit = racine.matchMedia && racine.matchMedia('(prefers-reduced-motion: reduce)');
    if (mqReduit && mqReduit.addEventListener) {
      mqReduit.addEventListener('change', () => { if (mouvementReduit()) toutFinir(); majPaquet(); });
    }
    // Un clic ou une touche termine tout texte en train de se décoder : rien n'est jamais imposé.
    addEventListener('keydown', toutFinir, true);
    addEventListener('pointerdown', toutFinir, true);
    // Petit clic sonore sur les boutons (jamais sur le micro, qui a ses propres sons).
    doc.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('button, [role="radio"], summary, select, label.interrupteur');
      if (b && !b.closest('#micro')) Sons.jouer('clic');
    });
    if (el.statut) new MutationObserver(() => { majLectures(); crochet('etat', ETATS[el.statut.dataset.etat] || 'pret'); }).observe(el.statut, { attributes: true, attributeFilter: ['data-etat'] });
    if (el.titre) {
      new MutationObserver(() => {
        if (enCours.has(el.titre)) return;
        const texte = el.titre.querySelector('.sr-only') ? null : el.titre.textContent;
        if (texte != null && texte !== finals.get(el.titre) && univers !== 'sobre') decoder(el.titre, texte);
        else if (texte != null) finals.set(el.titre, texte);
      }).observe(el.titre, { childList: true, characterData: true, subtree: true });
    }
    if (el.fil) {
      new MutationObserver((muts) => {
        for (const m of muts) for (const n of m.addedNodes) {
          if (n.nodeType !== 1) continue;
          (n.matches('[data-decode]') ? [n] : [...n.querySelectorAll('[data-decode]')]).forEach((x) => decoder(x, x.dataset.decode));
        }
      }).observe(el.fil, { childList: true, subtree: true });
    }
    if (el.actions) {
      new MutationObserver(planifierReticule).observe(el.actions, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-statut', 'data-ouverte'] });
      el.actions.addEventListener('scroll', planifierReticule, { passive: true });
    }
    horloge();
  }

  function configurer(r, etat) {
    reglages = r;
    const avant = univers;
    univers = (etat && etat.univers && etat.univers.id) || r.univers || 'sobre';
    Sons.configurer({ actif: r.anim.son, volume: r.anim.volume, univers });
    Sons.configurerVoix({ actif: r.anim.voix, vitesse: r.anim.voixVitesse, nom: r.anim.voixNom });
    majLectures();
    majCodes();
    majPaquet();
    planifierReticule();
    if (avant !== univers && el.titre && univers !== 'sobre') decoder(el.titre, finals.get(el.titre) || el.titre.textContent);
    if (univers === 'sobre' && el.titre && el.titre.querySelector('.decode')) el.titre.textContent = finals.get(el.titre) || el.titre.textContent;
  }

  const api = {
    init, configurer, signaler, decoder, demarrage, celebrer, majLectures,
    salutation: () => T().salut,
    get univers() { return univers; },
  };
  racine.Effets = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
