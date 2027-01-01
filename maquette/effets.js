/* Mon éditeur — effets des univers : décor animé, démarrage, texte qui « décode », réticule,
 * lectures d'en-tête, jauge, célébrations, et chef d'orchestre des sons et de la voix.
 * Réutilisable par l'application : elle appelle seulement
 *   Effets.init({ ...sélecteurs })       une fois, quand le DOM est prêt
 *   Effets.configurer(reglages, etat)    à chaque changement d'apparence (etat = retour de Theme.appliquerTheme)
 *   Effets.signaler(type, detail)        travail-debut, tests-ok, tour-fini, autorisation {risque},
 *                                        autorisation-reponse {ok}, micro-on, micro-off, erreur, frappe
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

  // ───────── Textes de chaque univers ─────────
  const TEXTES = {
    sobre: {
      statut: {}, codes: {}, verrou: '', lectures: null,
      salut: null, celebration: { tests: ['Tests réussis', ''], fin: ['Terminé', ''] },
    },
    hud: {
      statut: { pret: 'EN LIGNE', travail: 'ACTIF', attente: 'EN ATTENTE', erreur: 'DÉFAUT' },
      codes: { laterale: 'NAV·01', centre: 'COM·02', activite: 'TLM·03' },
      verrou: 'VERROUILLÉ',
      lectures: (s, lien) => [['SYS·CLAUDE', `◉ ${s}`], ['LIEN NEURAL', `${lien} %`]],
      salut: {
        titre: 'Bonjour. Tous les systèmes sont opérationnels.',
        sous: 'Que construisons-nous aujourd’hui ?',
        brief: 'BRIEF',
      },
      celebration: { tests: ['MISSION ACCOMPLIE', 'TOUS LES TESTS AU VERT'], fin: ['MISSION ACCOMPLIE', 'TÂCHE TERMINÉE'] },
      boot: { titre: 'INITIALISATION DES SYSTÈMES', lignes: [['NOYAU CLAUDE', 'OK'], ['LIEN NEURAL', '98 %'], ['INTERFACE HOLOGRAPHIQUE', 'EN LIGNE']] },
      decode: 'scramble',
    },
    cyberpunk: {
      statut: { pret: 'ONLINE', travail: 'EXEC', attente: 'EN ATTENTE', erreur: 'CRASH' },
      codes: { laterale: '//NAV', centre: '//CHAT', activite: '//LOG' },
      verrou: 'CIBLE',
      lectures: (s, lien) => [['NEURAL.LINK', `▲ ${lien}%`], ['NET://CLAUDE', s]],
      salut: {
        titre: 'Lien neural établi. La ville dort, pas nous.',
        sous: 'Quelle est la cible ce soir ?',
        brief: 'JOB',
      },
      celebration: { tests: ['TRANSFERT TERMINÉ', 'TESTS // 100 % VERT'], fin: ['TRANSFERT TERMINÉ', 'JOB TERMINÉ'] },
      boot: { titre: 'NEURAL.LINK // POIGNÉE DE MAIN', lignes: [['DÉCHIFFREMENT', 'OK'], ['ICE', 'CONTOURNÉ'], ['CLAUDE.EXE', 'EN LIGNE']] },
      decode: 'glitch',
    },
    station: {
      statut: { pret: 'NOMINAL', travail: 'EN COURS', attente: 'ATTENTE OPÉRATEUR', erreur: 'ANOMALIE' },
      codes: { laterale: 'NAV-01', centre: 'COMMS-02', activite: 'TELEM-03' },
      verrou: 'SUIVI',
      lectures: (s, lien) => [['COMMS-02', s], ['LIAISON', `${lien} %`]],
      salut: {
        titre: 'Bonjour. Station nominale, tous les modules répondent.',
        sous: 'Quel est le programme du jour ?',
        brief: 'PROG',
      },
      celebration: { tests: ['SÉQUENCE NOMINALE', 'TESTS VALIDÉS'], fin: ['SÉQUENCE NOMINALE', 'OPÉRATION TERMINÉE'] },
      boot: { titre: 'SÉQUENCE DE DÉMARRAGE', lignes: [['ALIMENTATION', 'OK'], ['COMMS-02', 'OK'], ['MODULE CLAUDE', 'NOMINAL']] },
      decode: null,
    },
    terminal: {
      statut: { pret: 'PRÊT', travail: 'TRAITEMENT', attente: 'ATTENTE', erreur: 'ERREUR' },
      codes: { laterale: '[ FICHIERS ]', entete: '', centre: '[ SESSION ]', activite: '[ JOURNAL ]' },
      verrou: 'EN COURS',
      lectures: (s, lien) => [['MU-TH-UR 6000', s], ['SIGNAL', `${lien}%`]],
      salut: {
        titre: '> SYSTÈME PRÊT. TOUS LES MODULES RÉPONDENT.',
        sous: 'EN ATTENTE D’INSTRUCTIONS',
        brief: 'TÂCHE',
      },
      celebration: { tests: ['>> OPÉRATION TERMINÉE', 'TESTS : 0 ÉCHEC'], fin: ['>> OPÉRATION TERMINÉE', 'FIN DE TRAITEMENT'] },
      boot: { titre: 'MU-TH-UR 6000 — AMORÇAGE', lignes: [['MÉMOIRE', '640 Ko OK'], ['INTERFACE', 'OK'], ['CLAUDE', 'EN LIGNE']] },
      decode: 'frappe',
    },
  };
  const VOIX = {
    'tests-ok': 'Tests terminés. Tout est vert.',
    'tour-fini': 'Réponse prête.',
    autorisation: 'Autorisation requise.',
    'autorisation-attention': 'Attention : action irréversible. Autorisation requise.',
    erreur: 'Une erreur est survenue.',
  };
  const TYPES = { lecture: 'LECTURE', commande: 'COMMANDE', modif: 'MODIFICATION', recherche: 'RECHERCHE', agent: 'SOUS-AGENT' };

  // ───────── État ─────────
  let el = {};
  let reglages = null;
  let univers = 'sobre';
  const T = () => TEXTES[univers] || TEXTES.sobre;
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
      e.innerHTML = `<span class="sr-only">${esc(final)}</span><span class="decode" aria-hidden="true"></span>`;
      vis = e.lastChild;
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
  let lien = 98, minuteurLectures = null;
  function majLectures() {
    if (!el.lectures) return;
    const fn = T().lectures;
    if (!fn) { el.lectures.innerHTML = ''; return; }
    const etat = (el.statut && el.statut.dataset.etat) || 'pret';
    const lignes = fn(T().statut[etat] || '', lien);
    const h = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    el.lectures.dataset.etat = etat;
    el.lectures.innerHTML = lignes.map(([k, v]) => `<span class="lect"><b>${esc(k)}</b><em>${esc(v)}</em></span>`).join('') +
      `<span class="lect lect-heure"><em>${h}</em></span>`;
  }
  function horloge() {
    clearInterval(minuteurLectures);
    let n = 0;
    minuteurLectures = setInterval(() => {
      if (doc.hidden || univers === 'sobre') return;
      if (++n % 4 === 0) lien = Math.max(94, Math.min(99, lien + Math.round(Math.random() * 2 - 1)));
      const heure = el.lectures && el.lectures.querySelector('.lect-heure em');
      if (heure && n % 4) heure.textContent = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      else majLectures();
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
    if (univers === 'terminal') {
      j.textContent = `[${'#'.repeat(pleins)}${'.'.repeat(N - pleins)}] ${String(ok).padStart(2, '0')}/${String(total).padStart(2, '0')}`;
      return;
    }
    let s = '';
    for (let i = 0; i < N; i++) s += `<i class="${i < pleins ? 'plein' : i === pleins && cours ? 'actif' : ''}"></i>`;
    j.innerHTML = s + `<b>${Math.round((ok / total) * 100)} %</b>`;
  }

  // ───────── Décor : un seul canvas (HUD), le reste en CSS ─────────
  let canvas = null, g2 = null, parts = [], raf = 0, derniereImage = 0, lueur = '#38d6ff';
  const souris = { x: 0, y: 0, cx: 0, cy: 0 };
  function decorActif() { return univers === 'hud' && reglages && reglages.anim.decor; }
  function redimensionner() {
    if (!canvas) return;
    const dpr = Math.min(racine.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr);
    g2.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(Math.min(90, (innerWidth * innerHeight) / 18000));
    parts = Array.from({ length: n }, () => ({ x: Math.random() * innerWidth, y: Math.random() * innerHeight, z: 0.25 + Math.random() * 0.75, v: 4 + Math.random() * 10, ph: Math.random() * 6.28 }));
  }
  function dessiner(t) {
    const W = innerWidth, H = innerHeight;
    g2.clearRect(0, 0, W, H);
    souris.cx += (souris.x - souris.cx) * 0.05; souris.cy += (souris.y - souris.cy) * 0.05;
    g2.fillStyle = lueur;
    for (const p of parts) {
      const a = (0.10 + 0.32 * p.z) * (0.55 + 0.45 * Math.sin(t * 0.0006 + p.ph)); // scintillement lent (< 0,2 Hz)
      g2.globalAlpha = a;
      const x = p.x + souris.cx * 14 * p.z, y = p.y + souris.cy * 10 * p.z;
      const s = 0.6 + 1.5 * p.z;
      g2.fillRect(x, y, s, s);
    }
    // balayage horizontal très lent et très pâle
    const yb = ((t / 14000) % 1) * (H + 240) - 120;
    const grad = g2.createLinearGradient(0, yb - 120, 0, yb + 120);
    grad.addColorStop(0, 'transparent'); grad.addColorStop(0.5, lueur); grad.addColorStop(1, 'transparent');
    g2.globalAlpha = 0.035; g2.fillStyle = grad; g2.fillRect(0, yb - 120, W, 240);
    g2.globalAlpha = 1;
    if (el.grille) el.grille.style.transform = `translate3d(${souris.cx * -8}px, ${souris.cy * -6}px, 0)`;
  }
  function boucle(t) {
    raf = 0;
    if (!decorActif() || doc.hidden) return;
    const dt = Math.min(100, t - (derniereImage || t));
    if (t - derniereImage >= 33) { // 30 images/s suffisent à un fond lent
      for (const p of parts) { p.y -= p.v * p.z * dt / 1000; if (p.y < -4) { p.y = innerHeight + 4; p.x = Math.random() * innerWidth; } }
      derniereImage = t;
      dessiner(t);
    }
    raf = requestAnimationFrame(boucle);
  }
  function majDecor() {
    if (!canvas) return;
    cancelAnimationFrame(raf); raf = 0;
    if (!decorActif()) { g2.clearRect(0, 0, canvas.width, canvas.height); if (el.grille) el.grille.style.transform = ''; return; }
    lueur = getComputedStyle(doc.documentElement).getPropertyValue('--glow').trim() || lueur;
    if (!parts.length) redimensionner();
    if (mouvementReduit()) { dessiner(0); return; } // image fixe : le style reste, le mouvement part
    raf = requestAnimationFrame(boucle);
  }

  /** Ligne d'horizon du Cyberpunk : générée une fois (SVG en fond CSS, aucun fichier). */
  let villeFaite = false;
  function genererVille() {
    if (villeFaite || !el.ville) return;
    villeFaite = true;
    let graine = 7;
    const hasard = () => ((graine = (graine * 16807) % 2147483647) / 2147483647);
    const couche = (fond, hMin, hMax, fenetres, enseignes) => {
      let x = 0, s = '';
      const W = 1600, H = 420;
      while (x < W) {
        const w = 34 + hasard() * 80, h = hMin + hasard() * (hMax - hMin);
        s += `<rect x="${x.toFixed(0)}" y="${(H - h).toFixed(0)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}" fill="${fond}"/>`;
        if (hasard() < 0.25) s += `<rect x="${(x + w / 2 - 1).toFixed(0)}" y="${(H - h - 26).toFixed(0)}" width="2" height="26" fill="${fond}"/>`;
        for (let fy = H - h + 10; fy < H - 8; fy += 9) for (let fx = x + 5; fx < x + w - 6; fx += 8) {
          if (hasard() < fenetres) s += `<rect x="${fx.toFixed(0)}" y="${fy.toFixed(0)}" width="3" height="4" fill="${['#ff3fd8', '#2ff3ff', '#ffe95c', '#b98cff'][(hasard() * 4) | 0]}" opacity="${(0.25 + hasard() * 0.5).toFixed(2)}"/>`;
        }
        if (enseignes && hasard() < 0.18) {
          const c = hasard() < 0.5 ? '#ff2bd6' : '#19f0ff';
          s += `<rect x="${(x + 6).toFixed(0)}" y="${(H - h + 14).toFixed(0)}" width="5" height="${(30 + hasard() * 50).toFixed(0)}" fill="${c}" filter="url(#n)"/>`;
        }
        x += w + hasard() * 6;
      }
      return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="420" viewBox="0 0 1600 420"><defs><filter id="n" x="-2" y="-1" width="5" height="3"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>${s}</svg>`)}")`;
    };
    el.ville.querySelector('.loin').style.backgroundImage = couche('#1d0c33', 140, 360, 0.08, false);
    el.ville.querySelector('.pres').style.backgroundImage = couche('#090313', 70, 250, 0.05, true);
  }

  // ───────── Démarrage (une fois par session) ─────────
  let boot = null;
  function demarrage({ force = false } = {}) {
    const b = T().boot;
    if (!b || !reglages || (!reglages.anim.demarrage && !force) || mouvementReduit()) return false;
    try { if (!force && sessionStorage.getItem('mon-editeur.demarre')) return false; sessionStorage.setItem('mon-editeur.demarre', '1'); } catch { /* rien */ }
    const ov = doc.createElement('div');
    ov.className = 'boot';
    ov.setAttribute('aria-hidden', 'true');
    ov.innerHTML = `<div class="boot-centre"><span class="boot-anneau"><i></i><i></i></span><p class="boot-titre">${esc(b.titre)}</p>
      <ul class="boot-lignes">${b.lignes.map(([k, v], i) => `<li style="--i:${i}"><span>${esc(k)}</span><b>${esc(v)}</b></li>`).join('')}</ul>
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
  function celebrer(type) {
    if (!reglages || !reglages.anim.celebrations || !el.celebration) return;
    const n = Date.now();
    if (n - derniereCelebration < 3500) return; // une seule fête par tour
    derniereCelebration = n;
    const [titre, sous] = T().celebration[type === 'tests-ok' ? 'tests' : 'fin'];
    const c = el.celebration;
    const zone = (el.centre || doc.body).getBoundingClientRect();
    c.style.setProperty('--cx', `${zone.left + zone.width / 2}px`);
    c.style.setProperty('--cy', `${zone.top + zone.height * 0.42}px`);
    c.innerHTML = `<div class="celeb-scene"><span class="celeb-onde"></span><span class="celeb-onde"></span><span class="celeb-onde"></span>
      <span class="celeb-barre"></span><p class="celeb-titre" data-texte="${esc(titre)}"></p>${sous ? `<p class="celeb-sous">${esc(sous)}</p>` : ''}</div>`;
    c.hidden = false;
    c.classList.remove('joue'); void c.offsetWidth; c.classList.add('joue');
    const t = c.querySelector('.celeb-titre');
    t.textContent = titre;
    if (T().decode) decoder(t, titre);
    clearTimeout(minuteurCeleb);
    minuteurCeleb = setTimeout(() => { c.hidden = true; c.classList.remove('joue'); }, 1250);
  }

  // ───────── Chef d'orchestre ─────────
  let derniereVoix = 0;
  function parler(cle) {
    const n = Date.now();
    if (cle === 'tour-fini' && n - derniereVoix < 4000) return; // « Tests terminés » vient d'être dit
    derniereVoix = n;
    Sons.parler(VOIX[cle]);
  }
  function signaler(type, detail = {}) {
    switch (type) {
      case 'travail-debut': Sons.jouer('debut'); break;
      case 'tests-ok': Sons.jouer('succes'); celebrer('tests-ok'); parler('tests-ok'); break;
      case 'tour-fini': Sons.jouer(Date.now() - derniereCelebration < 3500 ? 'fin' : 'succes'); celebrer('tour-fini'); parler('tour-fini'); break;
      case 'autorisation':
        Sons.jouer(detail.risque === 'attention' ? 'alerteForte' : 'alerte');
        parler(detail.risque === 'attention' ? 'autorisation-attention' : 'autorisation');
        break;
      case 'autorisation-reponse': Sons.jouer(detail.ok ? 'confirmation' : 'refus'); break;
      case 'micro-on': Sons.jouer('microOn'); break;
      case 'micro-off': Sons.jouer('microOff'); break;
      case 'erreur': Sons.jouer('erreur'); parler('erreur'); break;
      case 'frappe': Sons.jouer('frappe'); break;
      default: break;
    }
    if (doc) doc.dispatchEvent(new CustomEvent('editeur:evenement', { detail: { type, ...detail } }));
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
      ville: $(config.ville || '.fond-ville'),
      grille: $(config.grille || '.fond-grille'),
      panneaux: config.panneaux || { laterale: '#laterale', entete: '#entete', centre: '#centre', activite: '#activite' },
    };
    canvas = $(config.decor || '#decor');
    g2 = canvas && canvas.getContext('2d');
    addEventListener('resize', () => { redimensionner(); majDecor(); planifierReticule(); });
    addEventListener('pointermove', (e) => { souris.x = e.clientX / innerWidth - 0.5; souris.y = e.clientY / innerHeight - 0.5; }, { passive: true });
    doc.addEventListener('visibilitychange', () => { if (!doc.hidden) majDecor(); });
    // Un clic ou une touche termine tout texte en train de se décoder : rien n'est jamais imposé.
    addEventListener('keydown', toutFinir, true);
    addEventListener('pointerdown', toutFinir, true);
    // Petit clic sonore sur les boutons (jamais sur le micro, qui a ses propres sons).
    doc.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('button, [role="radio"], summary, select, label.interrupteur');
      if (b && !b.closest('#micro')) Sons.jouer('clic');
    });
    if (el.statut) new MutationObserver(majLectures).observe(el.statut, { attributes: true, attributeFilter: ['data-etat'] });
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
    if (univers === 'cyberpunk') genererVille();
    majLectures();
    majCodes();
    majDecor();
    planifierReticule();
    if (avant !== univers && el.titre && univers !== 'sobre') decoder(el.titre, finals.get(el.titre) || el.titre.textContent);
    if (univers === 'sobre' && el.titre && el.titre.querySelector('.decode')) el.titre.textContent = finals.get(el.titre) || el.titre.textContent;
  }

  const api = {
    init, configurer, signaler, decoder, demarrage, celebrer,
    salutation: () => T().salut,
    get univers() { return univers; },
    TEXTES,
  };
  racine.Effets = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
