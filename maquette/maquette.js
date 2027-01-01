/* Mon éditeur — maquette cliquable : fausses données et interactions.
 * Rien ici n'appelle un serveur. Le moteur de thème (theme.js) est le vrai, réutilisable.
 * Paramètres d'URL pour les captures : preset, mode, accent, fond (uni | degrade:aurore | image:vagues),
 * verre (0/1), detail (resume | normal | detaille), demo (stream | destructif | lecture | erreur | vide),
 * drawer (1), section (id d'une section du tiroir), pieces (1), anim (0), panneau (droite | bas),
 * univers (sobre | hud | cyberpunk | station | terminal), boot (0 = sans démarrage, 1 = le forcer), crt (0/1), decor (0/1).
 * Effets visuels, sons et voix : effets.js et sons.js (Effets.signaler(...) aux moments clés).
 */
(function () {
  'use strict';

  // ───────── Icônes (style Lucide, trait 1.75) ─────────
  const P = {
    sparkles: '<path d="M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0l1.58 6.14a2 2 0 0 0 1.44 1.44l6.14 1.58a.5.5 0 0 1 0 .96l-6.14 1.58a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/>',
    folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
    'folder-plus': '<path d="M12 10v6"/><path d="M9 13h6"/><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    'chevron-right': '<path d="m9 18 6-6-6-6"/>',
    palette: '<circle cx="13.5" cy="6.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="17.5" cy="10.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="8.5" cy="7.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="6.5" cy="12.5" r="1.1" fill="currentColor" stroke="none"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.65-.75 1.65-1.69 0-.44-.18-.84-.44-1.13-.29-.29-.44-.65-.44-1.13a1.64 1.64 0 0 1 1.67-1.67h2c3.05 0 5.55-2.5 5.55-5.55C21.97 6.01 17.46 2 12 2z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    monitor: '<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/>',
    'panel-left': '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/>',
    'panel-right': '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M15 3v18"/>',
    'panel-bottom': '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 15h18"/>',
    'file-text': '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
    file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
    terminal: '<path d="m4 17 6-6-6-6"/><path d="M12 19h8"/>',
    pencil: '<path d="M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/><path d="m15 5 4 4"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    bot: '<path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    paperclip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
    mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/>',
    send: '<path d="M14.54 21.69a.5.5 0 0 0 .94-.02l6.5-19a.5.5 0 0 0-.64-.64l-19 6.5a.5.5 0 0 0-.02.94l7.93 3.18a2 2 0 0 1 1.11 1.11z"/><path d="m21.85 2.15-10.94 10.94"/>',
    square: '<rect width="14" height="14" x="5" y="5" rx="2"/>',
    eye: '<path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    octagon: '<path d="M12 16h.01"/><path d="M12 8v4"/><path d="M15.31 2a2 2 0 0 1 1.42.59l4.68 4.68A2 2 0 0 1 22 8.69v6.62a2 2 0 0 1-.59 1.42l-4.68 4.68a2 2 0 0 1-1.42.59H8.69a2 2 0 0 1-1.42-.59l-4.68-4.68A2 2 0 0 1 2 15.31V8.69a2 2 0 0 1 .59-1.42l4.68-4.68A2 2 0 0 1 8.69 2z"/>',
    'circle-alert': '<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
    flask: '<path d="M10 2v7.31"/><path d="M14 9.3V2"/><path d="M8.5 2h7"/><path d="M14 9.3a6.5 6.5 0 1 1-4 0"/><path d="M5.52 16h12.96"/>',
    play: '<path d="M6 3l14 9-14 9z"/>',
    message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z"/>',
    lightbulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
    branch: '<path d="M6 3v12"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>',
    external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    loader: '<path d="M21 12a9 9 0 1 1-6.22-8.56"/>',
    ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
    'circle-check': '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
    rotate: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    save: '<path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    droplet: '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>',
    image: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/>',
    layers: '<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
    type: '<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/>',
    layout: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M9 21V9"/>',
    volume: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>',
    bookmark: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    reacteur: '<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="4.4"/><path d="M12 2.5v3.2M12 18.3v3.2M2.5 12h3.2M18.3 12h3.2M5.3 5.3l2.2 2.2M16.5 16.5l2.2 2.2M5.3 18.7l2.2-2.2M16.5 7.5l2.2-2.2"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/>',
  };
  const icone = (nom, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${P[nom] || ''}</svg>`;
  const poserIcones = (racine = document) => racine.querySelectorAll('[data-icone]').forEach((el) => {
    el.insertAdjacentHTML('afterbegin', icone(el.dataset.icone)); el.removeAttribute('data-icone');
  });

  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const base = (chemin) => chemin.split(/[\\/]/).pop();
  const dossier = (chemin) => chemin.split(/[\\/]/).slice(0, -1).join('/');
  const html = (s) => { const t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstElementChild; };
  const mouvementReduit = () => matchMedia('(prefers-reduced-motion: reduce)').matches || !r.anim.animations;

  /** Markdown minimal (texte de la maquette) : paragraphes, listes, `code`, **gras**. */
  function md(texte) {
    const inline = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    return texte.split(/\n{2,}/).map((bloc) => {
      const lignes = bloc.split('\n');
      if (lignes.every((l) => l.startsWith('- '))) return `<ul>${lignes.map((l) => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>`;
      return `<p>${lignes.map(inline).join('<br>')}</p>`;
    }).join('');
  }

  // ───────── Réglages + paramètres d'URL ─────────
  document.documentElement.classList.add('demarrage');
  let r = Theme.chargerReglages();
  const params = new URLSearchParams(location.search);
  (function appliquerParams() {
    const pid = params.get('preset');
    if (pid && Theme.PRESET[pid]) {
      const p = Theme.PRESET[pid];
      if (p.mode === 'clair') r.presetClair = pid; else r.presetSombre = pid;
      r.mode = p.mode;
      r.univers = 'sobre'; // un préréglage appartient à la famille « Sobre »
    }
    if (Theme.UNIVERS_PAR_ID[params.get('univers')]) r.univers = params.get('univers');
    if (params.get('crt')) r.anim.crt = params.get('crt') === '1';
    if (params.get('decor')) r.anim.decor = params.get('decor') === '1';
    if (['clair', 'sombre', 'systeme'].includes(params.get('mode'))) r.mode = params.get('mode');
    if (params.get('accent')) r.accent = '#' + params.get('accent').replace('#', '');
    const fond = params.get('fond');
    if (fond) {
      const [type, id] = fond.split(':');
      if (['uni', 'degrade', 'image'].includes(type)) r.fond.type = type;
      if (type === 'degrade' && Theme.DEGRADES[id]) r.fond.degrade = id;
      if (type === 'image' && Theme.IMAGES_INTEGREES[id]) r.fond.image = id;
    }
    if (params.get('verre')) r.matiere.verre = params.get('verre') === '1';
    if (params.get('anim') === '0') r.anim.animations = false;
    if (['droite', 'bas'].includes(params.get('panneau'))) r.disposition.panneau = params.get('panneau');
    r = Theme.valider(r);
  })();

  let etatTheme = Theme.appliquerTheme(r);

  function appliquer({ sauver = true } = {}) {
    r = Theme.valider(r);
    etatTheme = Theme.appliquerTheme(r);
    if (sauver) Theme.sauverReglages(r);
    Effets.configurer(r, etatTheme);
    majTiroir();
    majDisposition();
    majBoutonMode();
  }
  Theme.surveillerSysteme(() => { if (r.mode === 'systeme') appliquer({ sauver: false }); });

  // ───────── Fausses données ─────────
  const HISTORIQUE = [
    { groupe: "Aujourd'hui", titre: 'Bug du tirage des quiz', quand: 'il y a 2 min', app: true, id: 'h1' },
    { groupe: "Aujourd'hui", titre: "Traduire la page d'accueil", quand: 'il y a 3 h', app: false, id: 'h2' },
    { groupe: 'Hier', titre: "Ajouter l'export CSV des classes", quand: 'hier, 17:40', app: true, id: 'h3' },
    { groupe: 'Hier', titre: 'Pourquoi le serveur redémarre ?', quand: 'hier, 10:12', app: false, id: 'h4' },
    { groupe: 'Cette semaine', titre: 'Graphique des ventes du mois', quand: 'lundi', app: true, id: 'h5' },
    { groupe: 'Cette semaine', titre: 'Revoir le README', quand: 'dimanche', app: true, id: 'h6' },
  ];

  const DIFF = {
    fichier: 'backend/app/services/quiz_service.py',
    morceaux: [
      { ancien: 86, nouveau: 86, titre: 'async def _questions_du_passage(redis, quiz, apprenant_id):', lignes: [
        [' ', 'async def _questions_du_passage(redis, quiz, apprenant_id):'],
        [' ', '    cle = f"quiz:tirage:{quiz.id}:{apprenant_id}"'],
        ['-', '    tirage = random.sample(quiz.questions, quiz.nb_questions_tirees)'],
        ['+', '    ids = [q["id"] for q in quiz.questions]'],
        ['+', '    n = min(quiz.nb_questions_tirees or len(ids), len(ids))'],
        ['+', '    tirage = random.sample(ids, n)'],
        [' ', '    deja = await redis.set(cle, json.dumps(tirage), nx=True, ex=DUREE)'],
      ] },
      { ancien: 131, nouveau: 133, titre: '', lignes: [
        [' ', '    if deja is None:'],
        ['+', '        tirage = json.loads(await redis.get(cle))'],
        [' ', '    return [q for q in quiz.questions if q["id"] in tirage]'],
      ] },
    ],
  };
  const PYTEST = `============================= test session starts =============================
collected 214 items / 202 deselected / 12 selected

app/tests/test_quiz.py ........                                          [ 66%]
app/tests/test_quiz_tirage.py ....                                       [100%]

====================== 12 passed, 202 deselected in 3.41s ======================`;
  const GREP = `7 résultats dans 3 fichiers
app/services/quiz_service.py:88:    tirage = random.sample(quiz.questions, …)
app/services/quiz_service.py:131:    if deja is None:
app/services/quiz_service.py:142:def _oublier_passage(redis, quiz_id, apprenant_id):
app/routers/quiz.py:57:    # tirage mémorisé : recharger ne retire pas
app/tests/test_quiz_tirage.py:12:def test_tirage_stable_au_rechargement(client):
app/tests/test_quiz_tirage.py:31:def test_banque_plus_petite_que_le_tirage(client):
app/tests/test_quiz_tirage.py:48:def test_soumission_efface_le_tirage(client):`;

  const scenarioActions = () => [
    { id: 'a1', type: 'lecture', cible: 'backend/app/services/quiz_service.py', sortie: '412 lignes lues', duree: 650 },
    { id: 'a2', type: 'lecture', cible: 'backend/app/routers/quiz.py', sortie: '186 lignes lues', duree: 500 },
    { id: 'a3', type: 'lecture', cible: 'backend/app/tests/test_quiz_tirage.py', sortie: '94 lignes lues', duree: 500 },
    { id: 'a4', type: 'recherche', motif: 'tirage', dans: 'backend/app', sortie: GREP, nb: 7, duree: 700 },
    { id: 'a5', type: 'agent', but: 'vérifier les autres usages du tirage', sortie: 'Aucun autre endroit ne refait de tirage : revision_service relit les questions par leur id, le schéma QuizResponse ne change pas.', duree: 600,
      enfants: [
        { id: 'a5a', type: 'lecture', cible: 'backend/app/services/revision_service.py', sortie: '238 lignes lues', duree: 600 },
        { id: 'a5b', type: 'lecture', cible: 'backend/app/schemas/quiz.py', sortie: '121 lignes lues', duree: 500 },
      ] },
    { id: 'a6', type: 'modif', cible: 'backend/app/services/quiz_service.py', diff: DIFF, duree: 900 },
    { id: 'a7', type: 'commande', commande: 'pytest -k quiz', dans: 'backend', sortie: PYTEST, resultat: '12 tests réussis', duree: 1700, tests: true },
  ];

  const TEXTE_DEBUT = "Je regarde ça : je commence par lire le service des quiz et ses tests.";
  const TEXTE_FIN = `J'ai trouvé le bug. Quand un quiz a moins de questions que le nombre à tirer (\`nb_questions_tirees\`), \`random.sample\` plantait. Et un élève qui rechargeait la page recevait parfois un **nouveau** tirage.

Ce que j'ai changé dans \`quiz_service.py\` :

- le tirage ne demande jamais plus de questions que la banque n'en contient ;
- le tirage mémorisé dans Redis est relu au rechargement, au lieu d'en refaire un.

Les 12 tests du quiz passent. Je voudrais maintenant envoyer ces changements sur GitHub — j'ai besoin de votre accord.`;

  // ───────── État ─────────
  let actions = [];
  let detail = ['resume', 'normal', 'detaille'].includes(params.get('detail')) ? params.get('detail') : 'resume';
  const ouvertes = new Set();
  let travail = null; // { jeton, debut, element, minuteur }
  let pieces = [];
  let statut = 'pret';
  const disposition = { lat: true, act: true };
  try { Object.assign(disposition, JSON.parse(localStorage.getItem('mon-editeur.disposition') || '{}')); } catch { /* rien */ }

  const fil = $('#fil');
  const colonne = $('#fil-colonne');

  // ───────── Barre latérale ─────────
  function rendreHistorique(courant = 'h1') {
    const nav = $('#historique');
    let groupe = '';
    nav.innerHTML = HISTORIQUE.map((h) => {
      const tete = h.groupe !== groupe ? `<div class="histo-groupe">${esc((groupe = h.groupe))}</div>` : '';
      const badge = h.app ? `<span class="badge badge-app">Mon éditeur</span>` : `<span class="badge badge-ailleurs">${icone('external')}ailleurs</span>`;
      return `${tete}<button class="histo-item" type="button" data-id="${h.id}" ${h.id === courant ? 'aria-current="true"' : ''}>
        <span class="histo-titre">${esc(h.titre)}</span><span class="histo-meta">${esc(h.quand)} ${badge}</span></button>`;
    }).join('');
  }
  $('#historique').addEventListener('click', (e) => {
    const b = e.target.closest('.histo-item');
    if (!b) return;
    rendreHistorique(b.dataset.id);
    if (b.dataset.id === 'h1') { etatInitial(); fermerLateraleMobile(); return; }
    const h = HISTORIQUE.find((x) => x.id === b.dataset.id);
    $('#titre-conv').textContent = h.titre;
    toast(`Maquette : seule « ${HISTORIQUE[0].titre} » est remplie`);
  });
  $('#nouvelle').addEventListener('click', () => { etatVide(); fermerLateraleMobile(); });
  $('#projet').addEventListener('change', (e) => { $('#ariane-projet').textContent = e.target.value; });

  // ───────── Statut ─────────
  const LIBELLES_STATUT = { pret: 'Prêt', travail: 'Claude travaille…', attente: 'Attend votre réponse', erreur: 'Erreur' };
  function poserStatut(s) {
    statut = s;
    const el = $('#statut');
    el.dataset.etat = s;
    el.innerHTML = `<span class="puce"></span>${LIBELLES_STATUT[s]}`;
  }

  // ───────── Conversation ─────────
  function defiler(force = false) {
    const enBas = fil.scrollHeight - fil.scrollTop - fil.clientHeight < 160;
    if (force || enBas) fil.scrollTop = fil.scrollHeight;
  }
  function ajouter(el) {
    const t = colonne.querySelector('.travaille');
    colonne.querySelector('.vide')?.remove();
    if (document.documentElement.classList.contains('anime-pret')) el.classList.add('apparait');
    if (t) colonne.insertBefore(el, t); else colonne.append(el);
    defiler(true);
    return el;
  }
  const heure = () => new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  function puceHtml(p, retirable) {
    const visuel = p.image ? `<img src="${p.image}" alt="">` : `<span class="puce-fichier">${icone('file-text')}</span>`;
    const retirer = retirable ? `<button class="retirer-piece" type="button" data-retirer="${p.id}" aria-label="Retirer ${esc(p.nom)}" title="Retirer">${icone('x')}</button>` : '';
    return `<span class="puce-piece">${visuel}<span class="puce-info"><span class="puce-nom">${esc(p.nom)}</span><span class="puce-taille">${esc(p.taille)}</span></span>${retirer}</span>`;
  }
  function ajouterVous(texte, pj = [], h = heure()) {
    const pjHtml = pj.length ? `<div class="pieces-msg">${pj.map((p) => puceHtml(p, false)).join('')}</div>` : '';
    return ajouter(html(`<div class="msg msg-vous"><div class="msg-corps">${pjHtml}${texte ? `<div class="bulle-vous">${md(texte)}</div>` : ''}<span class="msg-heure">${h}</span></div></div>`));
  }
  function ajouterClaude(texte, { brouillon = false, h = heure() } = {}) {
    const el = html(`<div class="msg msg-claude ${brouillon ? 'brouillon' : ''}"><span class="avatar">${icone('sparkles', 'ic-sobre')}${icone('reacteur', 'ic-univers')}</span>
      <div class="msg-corps"><div class="msg-auteur">Claude <span class="msg-heure">${h}</span></div><div class="carte-claude"></div></div></div>`);
    $('.carte-claude', el).innerHTML = md(texte) + (brouillon ? '<span class="curseur"></span>' : '');
    return ajouter(el);
  }
  function ajouterNote(type, contenu) {
    return ajouter(html(`<div class="note note-${type}">${contenu}</div>`));
  }

  // ───────── Autorisations ─────────
  const RISQUES = {
    lecture: { libelle: 'Lecture', icone: 'eye' },
    verifier: { libelle: 'À vérifier', icone: 'alert' },
    attention: { libelle: 'Attention', icone: 'octagon' },
  };
  const DESTRUCTIF = /\brm\s+-\w*[rf]|\bgit\s+push\b.*(--force|\s-f\b)|\bdel\s|\brmdir\b|Remove-Item|git\s+reset\s+--hard|\bformat\s+[a-z]:/i;
  function risqueDe(d) {
    if (d.outil === 'Bash') return DESTRUCTIF.test(d.commande) ? 'attention' : 'verifier';
    if (d.outil === 'Read') return 'lecture';
    return 'verifier';
  }
  function ajouterAutorisation(d) {
    const risque = risqueDe(d);
    const R = RISQUES[risque];
    const question = d.outil === 'Bash' ? 'Autoriser cette commande ?' : d.outil === 'Read' ? 'Autoriser cette lecture ?' : 'Autoriser cette modification ?';
    const corps = d.outil === 'Bash'
      ? `<span class="invite">$</span>${esc(d.commande)}${d.description ? `\n<span class="com"># ${esc(d.description)}</span>` : ''}`
      : esc(d.chemin);
    const alerte = (risque === 'attention' ? 'Alerte · action irréversible' : 'Autorisation requise').toUpperCase();
    const niveau = risque === 'attention' ? 'NIV·3' : risque === 'lecture' ? 'NIV·1' : 'NIV·2';
    const el = html(`<div class="autor" data-risque="${risque}" role="group" aria-label="${esc(question)}">
      <p class="autor-alerte" aria-hidden="true"><span class="autor-alerte-icone">${icone(risque === 'attention' ? 'octagon' : 'alert')}</span><span class="autor-alerte-texte" data-decode="${esc(alerte)}">${esc(alerte)}</span><span class="autor-alerte-code">${niveau}</span></p>
      <div class="autor-tete">
        <span class="autor-icone">${icone(R.icone)}</span>
        <div class="autor-titres"><p class="autor-question">${esc(question)}</p><p class="autor-explication">${esc(d.explication)}</p></div>
        <span class="risque">${icone(R.icone)}${R.libelle}</span>
      </div>
      <pre class="commande">${corps}</pre>
      <div class="autor-dossier">${icone('folder')}dans ${esc(d.dossier)}</div>
      <div class="autor-choix">
        <button class="btn btn-primaire" type="button" data-choix="une-fois">${icone('check')}Une fois</button>
        <button class="btn btn-secondaire" type="button" data-choix="toujours">Toujours (cette conversation)</button>
        <button class="btn btn-contour" type="button" data-choix="non">Non</button>
      </div></div>`);
    el.querySelector('.autor-choix').addEventListener('click', (e) => {
      const b = e.target.closest('[data-choix]');
      if (!b || el.classList.contains('close')) return;
      const choix = b.dataset.choix;
      el.classList.add('close');
      el.querySelector('.autor-choix').remove();
      const issue = choix === 'non'
        ? { cls: 'non', ic: 'ban', txt: d.refus || 'Refusé — Claude ne fera pas cette action' }
        : { cls: 'ok', ic: 'circle-check', txt: choix === 'toujours' ? 'Autorisé pour cette conversation' : 'Autorisé une fois' };
      el.append(html(`<div class="autor-issue" data-issue="${issue.cls}">${icone(issue.ic)}${esc(issue.txt)}</div>`));
      Effets.signaler('autorisation-reponse', { ok: choix !== 'non' });
      if (d.apres) d.apres(choix !== 'non');
      else poserStatut('pret');
    });
    poserStatut('attente');
    ajouter(el);
    Effets.signaler('autorisation', { risque });
    return el;
  }
  const autorisationPush = () => ({
    outil: 'Bash', commande: 'git push origin develop', description: 'Envoyer les corrections sur GitHub',
    explication: 'Claude veut envoyer vos changements sur GitHub (branche develop). Les autres pourront les voir.',
    dossier: 'C:\\Users\\Utilisateur\\Documents\\Workspace\\mon-projet',
    refus: "Refusé — rien n'a été envoyé sur GitHub",
    apres: async (ok) => {
      if (!ok) { poserStatut('pret'); return; }
      const a = { id: 'a8', type: 'commande', commande: 'git push origin develop', dans: '.', sortie: 'To github.com:utilisateur/mon-projet.git\n   7e1c8cb..9f2a41d  develop -> develop', resultat: 'envoyé sur GitHub', statut: 'cours' };
      demarrerTravail('Je lance : git push origin develop');
      actions.push(a); rendreActivite();
      await pause(1100);
      a.statut = 'ok'; rendreActivite();
      arreterTravail();
      ajouterClaude("C'est envoyé sur GitHub, sur la branche `develop`. Vous pouvez tester la correction sur la préprod dès que le déploiement est fini.");
      Effets.signaler('tour-fini');
    },
  });

  // ───────── « Claude travaille… » ─────────
  function demarrerTravail(etape = 'Je réfléchis…') {
    if (travail) { majEtape(etape); return travail; }
    const el = html(`<div class="travaille" role="status"><span class="orbite" aria-hidden="true"><span></span><span></span><i></i></span>
      <span class="travaille-texte"><span class="travaille-titre">Claude travaille…</span><span class="travaille-etape"></span></span>
      <span class="travaille-temps">0 s</span></div>`);
    el.classList.add('apparait');
    colonne.append(el);
    travail = { jeton: { arrete: false }, debut: Date.now(), element: el };
    travail.minuteur = setInterval(() => { $('.travaille-temps', el).textContent = Math.round((Date.now() - travail.debut) / 1000) + ' s'; }, 500);
    majEtape(etape);
    poserStatut('travail');
    Effets.signaler('travail-debut');
    $('#envoyer').hidden = true;
    $('#arreter').hidden = false;
    defiler(true);
    return travail;
  }
  function majEtape(t) { if (travail) $('.travaille-etape', travail.element).textContent = t; }
  function arreterTravail() {
    if (!travail) return;
    clearInterval(travail.minuteur);
    travail.element.remove();
    travail = null;
    $('#envoyer').hidden = false;
    $('#arreter').hidden = true;
    if (statut === 'travail') poserStatut('pret');
  }
  class Arret extends Error {}
  function pause(ms) {
    const jeton = travail && travail.jeton;
    return new Promise((ok, ko) => setTimeout(() => (jeton && jeton.arrete ? ko(new Arret()) : ok()), ms));
  }
  const verifier = (jeton) => { if (jeton.arrete) throw new Arret(); };

  async function ecrire(texte, jeton) {
    const el = ajouterClaude('', { brouillon: true });
    const carte = $('.carte-claude', el);
    if (!r.anim.frappe) {
      await pause(350); verifier(jeton);
    } else {
      const pas = Effets.univers === 'terminal' ? 2 : 3; // le terminal tape un peu plus posément
      for (let i = 0; i <= texte.length; i += pas) {
        verifier(jeton);
        if (i % 6 === 0) Effets.signaler('frappe');
        carte.innerHTML = md(texte.slice(0, i)) + '<span class="curseur"></span>';
        const p = carte.querySelector('p:last-of-type, li:last-child');
        if (p) p.append(carte.querySelector('.curseur'));
        defiler();
        await new Promise((ok) => setTimeout(ok, 16));
      }
    }
    carte.innerHTML = md(texte);
    el.classList.remove('brouillon');
    return el;
  }

  async function jouerAction(a, jeton) {
    a.statut = 'cours';
    majEtape(phrase(a, false));
    rendreActivite();
    if (a.enfants) {
      const enfants = a.enfants; a.enfants = [];
      await pause(400); verifier(jeton);
      for (const e of enfants) { a.enfants.push(e); await jouerAction(e, jeton); }
    }
    await pause(a.duree || 600); verifier(jeton);
    a.statut = 'ok';
    rendreActivite();
    if (a.tests) Effets.signaler('tests-ok', { resultat: a.resultat });
  }

  async function scenario() {
    viderTout();
    $('#titre-conv').textContent = 'Bug du tirage des quiz';
    ajouterVous('Corrige le bug du tirage des quiz et lance les tests', [pieceImage()]);
    const { jeton } = demarrerTravail();
    try {
      await pause(700);
      await ecrire(TEXTE_DEBUT, jeton);
      for (const a of scenarioActions()) { actions.push(a); await jouerAction(a, jeton); }
      majEtape("J'écris ma réponse…");
      await ecrire(TEXTE_FIN, jeton);
      arreterTravail();
      Effets.signaler('tour-fini');
      ajouterAutorisation(autorisationPush());
    } catch (e) {
      if (!(e instanceof Arret)) throw e;
    }
  }

  function arreter() {
    if (!travail) return;
    travail.jeton.arrete = true;
    const marquer = (l) => l.forEach((a) => { if (a.statut === 'cours') a.statut = 'arret'; if (a.enfants) marquer(a.enfants); });
    marquer(actions);
    colonne.querySelectorAll('.brouillon').forEach((b) => { b.classList.remove('brouillon'); b.querySelector('.curseur')?.remove(); });
    arreterTravail();
    rendreActivite();
    ajouterNote('info', `<span class="note-icone">${icone('square')}</span><p>Vous avez arrêté Claude. Ce qui était déjà fait reste fait.</p>`);
  }
  $('#arreter').addEventListener('click', arreter);

  async function repondreFaux(texte) {
    const { jeton } = demarrerTravail();
    const a = { id: 'r' + Date.now(), type: 'lecture', cible: 'README.md', sortie: '64 lignes lues', duree: 700 };
    try {
      await pause(500);
      actions.push(a); await jouerAction(a, jeton);
      await ecrire(`Bien reçu : « ${texte.slice(0, 80)}${texte.length > 80 ? '…' : ''} ».\n\nCeci est une **maquette** : la vraie réponse de Claude s'affichera ici, au fil de l'eau, comme maintenant.`, jeton);
      arreterTravail();
      Effets.signaler('tour-fini');
    } catch (e) { if (!(e instanceof Arret)) throw e; }
  }

  // ───────── Panneau d'activité ─────────
  const TYPES = {
    lecture: { libelle: 'Lecture', icone: 'file-text' },
    commande: { libelle: 'Commande', icone: 'terminal' },
    modif: { libelle: 'Modification', icone: 'pencil' },
    recherche: { libelle: 'Recherche', icone: 'search' },
    agent: { libelle: 'Sous-agent', icone: 'bot' },
  };
  function compteDiff(diff) {
    let plus = 0, moins = 0;
    diff.morceaux.forEach((m) => m.lignes.forEach(([s]) => { if (s === '+') plus++; if (s === '-') moins++; }));
    return { plus, moins };
  }
  const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;
  function phraseDiff(diff) {
    const { plus, moins } = compteDiff(diff);
    const parts = [];
    if (moins) parts.push(pluriel(moins, 'ligne retirée', 'lignes retirées'));
    if (plus) parts.push(moins ? pluriel(plus, 'ajoutée', 'ajoutées') : pluriel(plus, 'ligne ajoutée', 'lignes ajoutées'));
    return parts.join(', ');
  }
  /** Phrase en français simple. fait = au passé (résumé), sinon au présent (titre de carte). */
  function phrase(a, fait, htmlOk = false) {
    const c = (s) => (htmlOk ? `<code>${esc(s)}</code>` : s);
    switch (a.type) {
      case 'lecture': return fait ? `J'ai lu ${c(base(a.cible))}` : `Je lis ${c(base(a.cible))}`;
      case 'recherche': return fait ? `J'ai cherché « ${esc(a.motif)} » : ${a.nb} résultats` : `Je cherche « ${esc(a.motif)} »`;
      case 'agent': return fait ? `Un sous-agent a ${esc(a.but.replace(/^vérifier/, 'vérifié'))}` : `Je délègue à un sous-agent : ${esc(a.but)}`;
      case 'modif': {
        const { plus, moins } = compteDiff(a.diff);
        return fait ? `J'ai modifié ${c(base(a.cible))} (+${plus} −${moins})` : `Je modifie ${c(base(a.cible))}`;
      }
      case 'commande':
        if (fait) return a.tests ? `J'ai lancé les tests : ${a.resultat}` : `J'ai lancé ${c(a.commande)} : ${a.resultat}`;
        return `Je lance : ${c(a.commande)}`;
      default: return '';
    }
  }
  function statutHtml(s) {
    if (s === 'ok') return `<span class="statut statut-ok" title="Réussi" aria-label="Réussi">${icone('check')}</span>`;
    if (s === 'ko') return `<span class="statut statut-ko" title="Échec" aria-label="Échec">${icone('x')}</span>`;
    if (s === 'arret') return `<span class="statut statut-arret" title="Interrompu" aria-label="Interrompu">${icone('square')}</span>`;
    return `<span class="statut statut-cours" title="En cours" aria-label="En cours">${icone('loader')}</span>`;
  }
  function tuile(type, petit = false) { return `<span class="res-icone">${icone(TYPES[type].icone)}</span>`; }

  // Résumé : une phrase par action ; les lectures qui se suivent sont regroupées.
  function rendreResume(liste) {
    const groupes = [];
    for (const a of liste) {
      const der = groupes[groupes.length - 1];
      if (a.type === 'lecture' && der && der.type === 'lecture' && der.items.every((x) => x.statut === 'ok') && a.statut !== 'cours') der.items.push(a);
      else groupes.push({ type: a.type, items: [a] });
    }
    return groupes.map((g) => {
      const a = g.items[0];
      if (g.type === 'lecture' && g.items.length > 1) {
        const cle = 'g-' + a.id;
        return `<div class="res-ligne k-lecture${neuf(cle)}" data-cle="${cle}">${tuile('lecture')}<div class="res-texte"><div class="res-phrase">J'ai lu ${g.items.length} fichiers</div>
          <div class="res-sous">${g.items.map((x) => esc(base(x.cible))).join(' · ')}</div></div>${statutHtml('ok')}</div>`;
      }
      const fait = a.statut !== 'cours';
      let sous = '';
      if (a.type === 'lecture') sous = esc(dossier(a.cible));
      if (a.type === 'modif') sous = esc(phraseDiff(a.diff));
      if (a.type === 'commande') sous = `<code>${esc(a.commande)}</code> dans ${esc(a.dans)}`;
      if (a.type === 'recherche') sous = `dans ${esc(a.dans)}`;
      let enfants = '';
      if (a.type === 'agent' && a.enfants && a.enfants.length) {
        enfants = `<div class="res-enfants">${a.enfants.map((e) => `<div class="res-ligne k-${e.type}${neuf('r-' + e.id)}" data-cle="r-${e.id}">${tuile(e.type)}<div class="res-texte"><div class="res-phrase">${phrase(e, e.statut !== 'cours', true)}</div></div>${statutHtml(e.statut)}</div>`).join('')}</div>`;
      }
      const txt = a.statut === 'arret' ? `${phrase(a, false, true)} <span class="res-sous">(interrompu)</span>` : phrase(a, fait, true);
      return `<div class="res-ligne k-${a.type}${neuf('r-' + a.id)}" data-cle="r-${a.id}">${tuile(a.type)}<div class="res-texte"><div class="res-phrase">${txt}</div>${sous ? `<div class="res-sous">${sous}</div>` : ''}${enfants}</div>${statutHtml(a.statut)}</div>`;
    }).join('');
  }

  function diffHtml(diff) {
    const { plus, moins } = compteDiff(diff);
    const morceaux = diff.morceaux.map((m) => {
      let na = m.ancien, nn = m.nouveau;
      const lignes = m.lignes.map(([s, code]) => {
        const cls = s === '+' ? 'ajout' : s === '-' ? 'retrait' : '';
        const num = s === '-' ? na++ : s === '+' ? nn++ : (na++, nn++);
        const signe = s === '+' ? '+' : s === '-' ? '−' : '';
        return `<div class="ligne ${cls}"><span class="num">${num}</span><span class="signe">${signe}</span><span class="code">${esc(code)}</span></div>`;
      }).join('');
      return `<div class="diff-morceau">Ligne ${m.nouveau}${m.titre ? ' · ' + esc(m.titre.slice(0, 40)) + (m.titre.length > 40 ? '…' : '') : ''}</div><div>${lignes}</div>`;
    }).join('');
    return `<div class="resume-diff">${esc(phraseDiff(diff))[0].toUpperCase() + esc(phraseDiff(diff)).slice(1)} <span class="plus-moins"><span class="p">+${plus}</span> <span class="m">−${moins}</span></span></div>
      <div class="diff"><div class="diff-tete"><span class="pilule-fichier">${icone('file')}${esc(base(diff.fichier))}</span><span class="champ-aide">${esc(dossier(diff.fichier))}</span></div>
      <div class="diff-defile">${morceaux}</div></div>`;
  }
  function brut(texte) {
    return `<pre class="brut">${esc(texte).replace(/(\d+ passed)/, '<span class="ok">$1</span>')}</pre>`;
  }
  function corpsCarte(a) {
    switch (a.type) {
      case 'lecture': return `<div class="etiquette">Fichier</div>${brut(a.cible)}${a.sortie && a.statut !== 'cours' ? `<div class="etiquette">Résultat</div>${brut(a.sortie)}` : ''}`;
      case 'recherche': return `<div class="etiquette">Recherche</div>${brut(`grep -rn "${a.motif}" ${a.dans}`)}${a.statut !== 'cours' ? `<div class="etiquette">Résultats</div>${brut(a.sortie)}` : ''}`;
      case 'commande': return `<div class="etiquette">Commande · dans ${esc(a.dans)}</div>${brut('$ ' + a.commande)}${a.statut === 'ok' ? `<div class="etiquette">Sortie</div>${brut(a.sortie)}` : ''}`;
      case 'modif': return a.statut === 'cours' ? `<div class="etiquette">Fichier</div>${brut(a.cible)}` : diffHtml(a.diff);
      case 'agent': return `<div class="etiquette">Mission</div><div>${esc(a.but[0].toUpperCase() + a.but.slice(1))}</div>${a.statut === 'ok' ? `<div class="etiquette">Réponse du sous-agent</div><div class="res-sous" style="white-space:normal">${esc(a.sortie)}</div>` : ''}`;
      default: return '';
    }
  }
  function metaCarte(a) {
    const T = TYPES[a.type];
    let info = '';
    if (a.type === 'lecture') info = esc(dossier(a.cible));
    if (a.type === 'modif') { const { plus, moins } = compteDiff(a.diff); info = `<span class="plus-moins"><span class="p">+${plus}</span> <span class="m">−${moins}</span></span>`; }
    if (a.type === 'commande') info = a.statut === 'ok' ? esc(a.resultat) : 'dans ' + esc(a.dans);
    if (a.type === 'recherche') info = a.statut === 'ok' ? `${a.nb} résultats` : 'dans ' + esc(a.dans);
    if (a.type === 'agent') info = a.enfants ? pluriel(a.enfants.length, 'action', 'actions') : '';
    if (a.statut === 'arret') info = 'interrompu';
    return `<span class="type">${T.libelle}</span>${info ? `<span>${info}</span>` : ''}`;
  }
  function carteHtml(a) {
    const ouverte = detail === 'detaille' || ouvertes.has(a.id);
    const enfants = a.enfants && a.enfants.length ? `<div class="enfants">${a.enfants.map(carteHtml).join('')}</div>` : '';
 return `<div class="carte k-${a.type}${neuf('c-' + a.id)}" data-cle="c-${a.id}" data-id="${a.id}" data-statut="${a.statut}" data-ouverte="${ouverte ? 'oui' : 'non'}">
      <button class="carte-tete" type="button" aria-expanded="${ouverte}">${tuile(a.type)}<span class="carte-texte"><span class="carte-titre">${phrase(a, false, true)}</span>
      <span class="carte-meta">${metaCarte(a)}</span></span>${statutHtml(a.statut)}<span class="chevron">${icone('chevron-right')}</span></button>
      ${ouverte ? `<div class="carte-corps">${corpsCarte(a)}</div>` : ''}</div>${enfants}`;
  }

  const dejaVus = new Set();
  const neuf = (cle) => (dejaVus.has(cle) || !document.documentElement.classList.contains('anime-pret') ? '' : ' nouveau');
  function rendreActivite() {
    const conteneur = $('#actions');
    const tout = [];
    const aplatir = (l) => l.forEach((a) => { tout.push(a); if (a.enfants) aplatir(a.enfants); });
    aplatir(actions);
    const enCours = tout.filter((a) => a.statut === 'cours').length;
    const echecs = tout.filter((a) => a.statut === 'ko').length;
    $('#activite-compte').textContent = !tout.length ? 'Rien pour l’instant'
      : `${pluriel(tout.length, 'action', 'actions')} · ${enCours ? `${enCours} en cours` : echecs ? pluriel(echecs, 'échec', 'échecs') : 'tout a réussi'}`;
    if (!actions.length) {
      conteneur.innerHTML = `<div class="actions-vide">${icone('layers')}<p>Les lectures, commandes et modifications de Claude apparaîtront ici, en français simple.</p></div>`;
      return;
    }
    const enBas = conteneur.scrollHeight - conteneur.scrollTop - conteneur.clientHeight < 80;
    conteneur.innerHTML = detail === 'resume' ? rendreResume(actions) : actions.map(carteHtml).join('');
    conteneur.querySelectorAll('[data-cle]').forEach((el) => dejaVus.add(el.dataset.cle));
    if (enBas || travail) conteneur.scrollTop = conteneur.scrollHeight;
  }
  $('#actions').addEventListener('click', (e) => {
    const tete = e.target.closest('.carte-tete');
    if (!tete || detail === 'detaille') return;
    const id = tete.parentElement.dataset.id;
    if (ouvertes.has(id)) ouvertes.delete(id); else ouvertes.add(id);
    rendreActivite();
    $(`.carte[data-id="${id}"] > .carte-tete`)?.focus();
  });
  function poserDetail(d) {
    detail = d;
    document.querySelectorAll('#niveau-detail [data-detail]').forEach((b) => {
      b.setAttribute('aria-checked', String(b.dataset.detail === d));
      b.tabIndex = b.dataset.detail === d ? 0 : -1;
    });
    rendreActivite();
  }
  segmentClavier($('#niveau-detail'), (b) => poserDetail(b.dataset.detail));

  /** Groupe de boutons radio : clic + flèches gauche/droite. */
  function segmentClavier(groupe, surChoix) {
    groupe.addEventListener('click', (e) => { const b = e.target.closest('[role="radio"]'); if (b) surChoix(b); });
    groupe.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const btns = [...groupe.querySelectorAll('[role="radio"]')];
      const i = btns.indexOf(document.activeElement);
      const n = btns[(i + (e.key === 'ArrowRight' ? 1 : -1) + btns.length) % btns.length];
      e.preventDefault(); n.focus(); surChoix(n);
    });
  }

  // ───────── Composeur ─────────
  const saisie = $('#saisie');
  function ajusterSaisie() { saisie.style.height = 'auto'; saisie.style.height = Math.min(saisie.scrollHeight, innerHeight * 0.4) + 'px'; }
  saisie.addEventListener('input', ajusterSaisie);
  saisie.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); envoyer(); }
  });
  $('#composeur').addEventListener('submit', (e) => { e.preventDefault(); envoyer(); });
  function envoyer() {
    const texte = saisie.value.trim();
    if ((!texte && !pieces.length) || travail) return;
    if (colonne.querySelector('.vide')) $('#titre-conv').textContent = texte.slice(0, 48) || 'Nouvelle conversation';
    ajouterVous(texte, pieces);
    saisie.value = ''; ajusterSaisie();
    pieces = []; rendrePieces();
    repondreFaux(texte || 'pièces jointes');
  }

  let vignetteCache = null;
  function vignette() {
    if (vignetteCache) return vignetteCache;
    const c = document.createElement('canvas'); c.width = 160; c.height = 110;
    const g = c.getContext('2d');
    g.fillStyle = '#1b2230'; g.fillRect(0, 0, 160, 110);
    g.fillStyle = '#273246'; g.fillRect(0, 0, 160, 14);
    ['#ff5f57', '#febc2e', '#28c840'].forEach((col, i) => { g.fillStyle = col; g.beginPath(); g.arc(9 + i * 9, 7, 2.6, 0, 7); g.fill(); });
    const lignes = [[12, 60, '#7aa2f7'], [12, 90, '#c0caf5'], [20, 70, '#9ece6a'], [20, 100, '#c0caf5'], [12, 50, '#bb9af7']];
    lignes.forEach(([x, w, col], i) => { g.fillStyle = col; g.globalAlpha = .8; g.fillRect(x, 24 + i * 11, w, 4); });
    g.globalAlpha = 1; g.fillStyle = 'rgba(247,118,142,.25)'; g.fillRect(0, 82, 160, 18);
    g.fillStyle = '#f7768e'; g.fillRect(12, 89, 110, 4);
    return (vignetteCache = c.toDataURL('image/png'));
  }
  const pieceImage = () => ({ id: 'p' + Math.random().toString(36).slice(2, 7), nom: 'erreur-quiz.png', taille: '184 Ko', image: vignette() });
  const pieceFichier = () => ({ id: 'p' + Math.random().toString(36).slice(2, 7), nom: 'notes-du-bug.md', taille: '2 Ko' });
  function rendrePieces() {
    const zone = $('#pieces');
    zone.hidden = !pieces.length;
    zone.innerHTML = pieces.map((p) => puceHtml(p, true)).join('');
  }
  $('#pieces').addEventListener('click', (e) => {
    const b = e.target.closest('[data-retirer]');
    if (!b) return;
    pieces = pieces.filter((p) => p.id !== b.dataset.retirer); rendrePieces(); saisie.focus();
  });
  $('#joindre').addEventListener('click', () => {
    pieces.push(pieces.some((p) => p.image) ? pieceFichier() : pieceImage());
    rendrePieces();
  });
  function ajouterFichiers(liste) {
    for (const f of liste) {
      const taille = f.size > 1e6 ? (f.size / 1e6).toFixed(1).replace('.', ',') + ' Mo' : Math.max(1, Math.round(f.size / 1e3)) + ' Ko';
      pieces.push({ id: 'p' + Math.random().toString(36).slice(2, 7), nom: f.name, taille, image: f.type.startsWith('image/') ? URL.createObjectURL(f) : null });
    }
    rendrePieces();
  }
  let profondeurDepot = 0;
  addEventListener('dragenter', (e) => { if ($('#tiroir').hidden && e.dataTransfer?.types.includes('Files')) { profondeurDepot++; $('#depot').hidden = false; } });
  addEventListener('dragleave', () => { if (--profondeurDepot <= 0) { profondeurDepot = 0; $('#depot').hidden = true; } });
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', (e) => {
    e.preventDefault(); profondeurDepot = 0; $('#depot').hidden = true;
    if ($('#tiroir').hidden && e.dataTransfer?.files.length) ajouterFichiers(e.dataTransfer.files);
  });

  // Dictée (simulée) : onde animée, texte provisoire grisé, validé au relâchement.
  const PHRASE_DICTEE = 'lance les tests du dossier backend et dis-moi lesquels échouent';
  let dictee = null;
  const onde = $('#onde');
  onde.innerHTML = '<i></i>'.repeat(26);
  function demarrerDictee() {
    if (dictee) return;
    const debut = Date.now();
    const mots = PHRASE_DICTEE.split(' ');
    $('#dictee').hidden = false;
    $('#micro').classList.add('ecoute');
    $('#micro').setAttribute('aria-pressed', 'true');
    Effets.signaler('micro-on');
    const anneau = $('#micro-anneau');
    if (!anneau.children.length) anneau.innerHTML = '<i></i>'.repeat(32);
    const rayons = [...anneau.children];
    let n = 0, t = 0;
    const barres = [...onde.children];
    const anime = () => {
      t++;
      barres.forEach((b, i) => {
        const h = mouvementReduit() ? 8 + ((i * 7) % 12) : 5 + Math.abs(Math.sin(t * 0.45 + i * 0.7)) * 14 + Math.random() * 9;
        b.style.height = h.toFixed(0) + 'px';
      });
      // Onde circulaire autour du micro (univers) : transform seulement.
      rayons.forEach((b, i) => {
        const h = mouvementReduit() ? 0.5 : 0.25 + Math.abs(Math.sin(t * 0.5 + i * 0.55)) * 0.55 + Math.random() * 0.25;
        b.style.transform = `rotate(${i * 11.25}deg) translateY(-23px) scaleY(${h.toFixed(2)})`;
      });
      $('#dictee-temps').textContent = `0:${String(Math.floor((Date.now() - debut) / 1000)).padStart(2, '0')}`;
    };
    anime();
    dictee = {
      onde: setInterval(anime, 90),
      mots: setInterval(() => { if (n < mots.length) $('#dictee-texte').textContent = mots.slice(0, ++n).join(' ') + '…'; }, 260),
      texte: () => mots.slice(0, Math.max(n, 1)).join(' '),
    };
  }
  function arreterDictee() {
    if (!dictee) return;
    clearInterval(dictee.onde); clearInterval(dictee.mots);
    const texte = dictee.texte();
    dictee = null;
    $('#dictee').hidden = true; $('#dictee-texte').textContent = '';
    $('#micro').classList.remove('ecoute');
    $('#micro').setAttribute('aria-pressed', 'false');
    Effets.signaler('micro-off');
    saisie.value = saisie.value && !/\s$/.test(saisie.value) ? `${saisie.value} ${texte}` : saisie.value + texte;
    ajusterSaisie(); saisie.focus();
  }
  const micro = $('#micro');
  micro.addEventListener('pointerdown', (e) => { e.preventDefault(); micro.setPointerCapture(e.pointerId); demarrerDictee(); });
  micro.addEventListener('pointerup', arreterDictee);
  micro.addEventListener('pointercancel', arreterDictee);
  micro.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); demarrerDictee(); } });
  micro.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') arreterDictee(); });
  addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.code === 'Space') { e.preventDefault(); if (dictee) arreterDictee(); else demarrerDictee(); }
  });

  // ───────── Sons : invitation au premier clic (coupés tant qu'on ne les allume pas) ─────────
  const INVITES_SONS = {
    hud: "Activer les sons de l'armure ?", cyberpunk: 'Brancher le son du lien neural ?', station: 'Activer les bips de la station ?',
    terminal: 'Activer les sons du terminal ?', sobre: "Activer les petits sons de l'interface ?",
  };
  let minuteurInvite = null;
  function fermerInvite(activer) {
    clearTimeout(minuteurInvite);
    $('#invite-sons').hidden = true;
    r.anim.sonsProposes = true;
    if (activer) r.anim.son = true;
    appliquer();
    if (activer) { Sons.jouer('succes'); toast('Sons activés · volume dans Personnaliser'); }
  }
  addEventListener('pointerdown', (e) => {
    if (r.anim.son || r.anim.sonsProposes || !$('#invite-sons').hidden || e.target.closest('#invite-sons, #tiroir')) return;
    $('#invite-sons-titre').textContent = INVITES_SONS[r.univers] || INVITES_SONS.sobre;
    $('#invite-sons').hidden = false;
    minuteurInvite = setTimeout(() => fermerInvite(false), 9000);
  }, true);
  $('#invite-sons-oui').addEventListener('click', () => fermerInvite(true));
  $('#invite-sons-non').addEventListener('click', () => fermerInvite(false));

  // ───────── États de la démo ─────────
  function viderTout() {
    if (travail) { travail.jeton.arrete = true; arreterTravail(); }
    colonne.replaceChildren();
    actions = []; ouvertes.clear();
    rendreActivite();
    poserStatut('pret');
  }
  function etatInitial() {
    viderTout();
    $('#titre-conv').textContent = 'Bug du tirage des quiz';
    ajouterVous('Corrige le bug du tirage des quiz et lance les tests', [pieceImage()], '14:02');
    ajouterClaude(TEXTE_DEBUT, { h: '14:02' });
    actions = scenarioActions();
    const fini = (l) => l.forEach((a) => { a.statut = 'ok'; if (a.enfants) fini(a.enfants); });
    fini(actions);
    ouvertes.add('a6');
    rendreActivite();
    ajouterClaude(TEXTE_FIN, { h: '14:04' });
    ajouterAutorisation(autorisationPush());
    fil.scrollTop = fil.scrollHeight;
  }
  function etatVide() {
    viderTout();
    $('#titre-conv').textContent = 'Nouvelle conversation';
    rendreHistorique('');
    const sugg = [
      ['lightbulb', 'Explique-moi ce projet'],
      ['wrench', 'Corrige les tests qui échouent'],
      ['search', 'Où est gérée la connexion des élèves ?'],
      ['branch', "Résume ce qui a changé depuis hier"],
    ];
    const salut = Effets.salutation(); // null dans « Sobre »
    const projet = `<p>Projet <strong>${esc($('#projet').value)}</strong>. Parlez ou écrivez : Claude lit, modifie et lance des commandes, et vous demande avant toute action sensible.</p>`;
    const boutons = sugg.map(([ic, t], i) => `<button class="suggestion" type="button" data-texte="${esc(t)}">${salut ? `<span class="brief" aria-hidden="true">${esc(salut.brief)} ${String(i + 1).padStart(2, '0')}</span>` : ''}${icone(ic)}<span class="suggestion-texte">${esc(t)}</span></button>`).join('');
    colonne.append(html(salut
      ? `<div class="vide vide-univers">
      <span class="vide-logo"><span class="vide-anneaux" aria-hidden="true"><i></i><i></i><i></i></span>${icone('sparkles', 'ic-sobre')}${icone('reacteur', 'ic-univers')}</span>
      <h2 data-decode="${esc(salut.titre)}"><span class="sr-only">${esc(salut.titre)}</span><span class="decode" aria-hidden="true"></span></h2>
      <p class="vide-sous">${esc(salut.sous)}</p>${projet}
      <div class="suggestions">${boutons}</div></div>`
      : `<div class="vide">
      <span class="vide-logo">${icone('sparkles')}</span>
      <h2>Bonjour ! On travaille sur quoi ?</h2>${projet}
      <div class="suggestions">${boutons}</div>
    </div>`));
    if (document.documentElement.classList.contains('anime-pret')) colonne.lastElementChild.classList.add('apparait');
    colonne.querySelectorAll('.suggestion').forEach((b) => b.addEventListener('click', () => { saisie.value = b.dataset.texte; envoyer(); }));
  }
  function demo(type) {
    if (type === 'stream') return scenario();
    if (type === 'vide') return etatVide();
    if (type === 'erreur') {
      if (travail) arreter();
      Effets.signaler('erreur');
      ajouterNote('erreur', `<span class="note-icone">${icone('circle-alert')}</span><div><p class="note-titre">Claude s'est arrêté sur une erreur</p>
        <p>Le programme Claude Code s'est fermé sans prévenir. Votre conversation est gardée : vous pouvez réessayer.</p>
        <pre>claude: exited with code 1 — API Error: 529 {"type":"overloaded_error"}</pre>
        <div class="note-actions"><button class="btn btn-primaire btn-petit" type="button">${icone('rotate')}Réessayer</button><button class="btn btn-contour btn-petit" type="button">${icone('copy')}Copier le détail</button></div></div>`);
      poserStatut('erreur');
      return;
    }
    if (type === 'destructif') {
      ajouterClaude("Pour repartir d'une compilation propre, je voudrais supprimer le dossier `build`.");
      ajouterAutorisation({
        outil: 'Bash', commande: 'rm -rf build', description: 'Supprimer le dossier de compilation',
        explication: 'Cette commande supprime définitivement le dossier build et tout ce qu’il contient. Rien ne part à la corbeille.',
        dossier: 'C:\\Users\\Utilisateur\\Documents\\Workspace\\mon-projet\\frontend', refus: "Refusé — rien n'a été supprimé",
      });
      return;
    }
    if (type === 'lecture') {
      ajouterClaude('Je voudrais vérifier votre configuration Git (nom et email utilisés pour les commits).');
      ajouterAutorisation({
        outil: 'Read', chemin: 'C:\\Users\\Utilisateur\\.gitconfig',
        explication: 'Claude veut lire un fichier hors du projet. Il ne le modifiera pas.',
        dossier: 'C:\\Users\\Utilisateur', refus: "Refusé — Claude ne lira pas ce fichier",
      });
    }
  }
  const menuDemo = $('#demo-menu');
  const boutonDemo = $('#demo-btn');
  function basculerMenu(ouvrir) {
    menuDemo.hidden = !ouvrir;
    boutonDemo.setAttribute('aria-expanded', String(ouvrir));
    if (ouvrir) menuDemo.querySelector('button').focus();
  }
  boutonDemo.addEventListener('click', () => basculerMenu(menuDemo.hidden));
  menuDemo.addEventListener('click', (e) => {
    const b = e.target.closest('[data-demo]');
    if (!b) return;
    basculerMenu(false); boutonDemo.focus();
    demo(b.dataset.demo);
  });
  menuDemo.addEventListener('keydown', (e) => {
    const btns = [...menuDemo.querySelectorAll('button')];
    const i = btns.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); btns[(i + 1) % btns.length].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); btns[(i - 1 + btns.length) % btns.length].focus(); }
    if (e.key === 'Escape') { basculerMenu(false); boutonDemo.focus(); }
  });
  document.addEventListener('click', (e) => { if (!menuDemo.hidden && !e.target.closest('.demo')) basculerMenu(false); });

  // ───────── Disposition et en-tête ─────────
  const app = $('#app');
  function majDisposition() {
    const w = innerWidth;
    app.dataset.lat = w <= 820 ? 'overlay' : disposition.lat ? 'on' : 'off';
    app.dataset.act = !disposition.act ? 'off' : (r.disposition.panneau === 'bas' || w < 1100) ? 'bas' : 'droite';
    $('#bascule-laterale').setAttribute('aria-pressed', String(w <= 820 ? app.classList.contains('lat-ouverte') : disposition.lat));
    $('#bascule-activite').setAttribute('aria-pressed', String(disposition.act));
    const ic = app.dataset.act === 'bas' ? 'panel-bottom' : 'panel-right';
    $('#bascule-activite').innerHTML = icone(ic);
  }
  function sauverDisposition() { try { localStorage.setItem('mon-editeur.disposition', JSON.stringify(disposition)); } catch { /* rien */ } }
  $('#bascule-laterale').addEventListener('click', () => {
    if (innerWidth <= 820) app.classList.toggle('lat-ouverte');
    else { disposition.lat = !disposition.lat; sauverDisposition(); }
    majDisposition();
  });
  function fermerLateraleMobile() { app.classList.remove('lat-ouverte'); majDisposition(); }
  $('#fermer-laterale').addEventListener('click', fermerLateraleMobile);
  $('#bascule-activite').addEventListener('click', () => { disposition.act = !disposition.act; sauverDisposition(); majDisposition(); });
  addEventListener('resize', majDisposition);

  function majBoutonMode() {
    const clair = etatTheme.mode === 'clair';
    const b = $('#bascule-mode');
    b.innerHTML = icone(clair ? 'moon' : 'sun');
    b.setAttribute('aria-label', clair ? 'Passer en thème sombre' : 'Passer en thème clair');
    b.title = b.getAttribute('aria-label');
  }
  $('#bascule-mode').addEventListener('click', () => {
    r.mode = etatTheme.mode === 'clair' ? 'sombre' : 'clair';
    appliquer();
  });

  let minuteurToast = null;
  function toast(t) {
    const el = $('#toast');
    el.textContent = t; el.hidden = false;
    clearTimeout(minuteurToast);
    minuteurToast = setTimeout(() => { el.hidden = true; }, 2600);
  }

  // ───────── Tiroir « Personnaliser » ─────────
  const tiroir = $('#tiroir');
  const corps = $('#tiroir-corps');
  const lire = (chemin) => chemin.split('.').reduce((o, k) => o[k], r);
  const ecrireR = (chemin, v) => { const k = chemin.split('.'); const fin = k.pop(); k.reduce((o, x) => o[x], r)[fin] = v; };
  function regler(chemin, v) { ecrireR(chemin, v); appliquer(); }

  const section = (id, ic, titre, contenu) => `<section class="section" id="s-${id}"><h3 class="section-titre">${icone(ic)}${titre}</h3>${contenu}</section>`;
  const segment = (chemin, options, label) => `<div class="champ">${label ? `<span class="champ-label">${label}</span>` : ''}
    <div class="segment" role="radiogroup" aria-label="${esc(label || chemin)}" data-chemin="${chemin}">
    ${options.map(([v, l, ic]) => `<button type="button" role="radio" data-valeur="${v}">${ic ? icone(ic) : ''}${l}</button>`).join('')}</div></div>`;
  const curseur = (chemin, label, o) => `<div class="champ"><div class="champ-ligne"><label class="champ-label" for="c-${chemin}">${label}</label><span class="champ-valeur" data-valeur-de="${chemin}"></span></div>
    <input type="range" id="c-${chemin}" data-chemin="${chemin}" min="${o.min}" max="${o.max}" step="${o.step || 1}">
    ${o.bornes ? `<div class="bornes"><span>${o.bornes[0]}</span><span>${o.bornes[1]}</span></div>` : ''}</div>`;
  const interrupteur = (chemin, label, aide = '') => `<label class="interrupteur"><span><span class="champ-label">${label}</span>${aide ? `<br><span class="champ-aide">${aide}</span>` : ''}</span>
    <input type="checkbox" data-chemin="${chemin}"><span class="bascule" aria-hidden="true"></span></label>`;
  const FORMATS = {
    'fond.voile': (v) => (v === 0 ? 'neutre' : v < 0 ? `assombri ${-v} %` : `éclairci ${v} %`),
    'fond.flou': (v) => `${v} px`, 'fond.grain': (v) => `${v} %`,
    'matiere.opacite': (v) => `${Math.round(v * 100)} %`,
    'texte.taille': (v) => `${v} px`, 'texte.interligne': (v) => v.toFixed(2).replace('.', ','),
    'disposition.arrondi': (v) => `${v} px`, 'disposition.largeurBulles': (v) => `${v} car.`,
    'anim.volume': (v) => `${Math.round(v * 100)} %`, 'anim.voixVitesse': (v) => `×${v.toFixed(2).replace('.', ',')}`,
  };

  // Aperçus cinématiques des univers (décor seulement, aria-hidden) : chacun dans ses couleurs et ses polices.
  const APERCUS = {
    hud: '<i class="ap-grille"></i><i class="ap-anneau"><b></b></i><i class="ap-cadre"></i><i class="ap-texte">SYS·CLAUDE<br><em>◉ EN LIGNE</em></i><i class="ap-segments"><b></b><b></b><b></b><b></b><b></b><b></b><b class="vide"></b><b class="vide"></b></i>',
    cyberpunk: '<i class="ap-ville"></i><i class="ap-pluie"></i><i class="ap-neon" data-t="NEURAL.LINK">NEURAL.LINK</i><i class="ap-tag">ONLINE</i>',
    station: '<i class="ap-regle"></i><i class="ap-code">COMMS-02</i><i class="ap-valeur">LIAISON NOMINALE</i><i class="ap-points"><b></b><b></b><b></b><b class="eteint"></b></i><i class="ap-trait"></i>',
    terminal: '<i class="ap-texte">&gt; MU-TH-UR 6000<br>&gt; PRÊT<span class="ap-curseur"></span></i>',
  };
  function apercuSobre() {
    const p = Theme.presetEffectif({ ...r, univers: 'sobre' });
    return `<span class="mini" style="background:${p.bg}"><span class="mini-lat" style="background:${p.elev1}"><i style="background:${p.accent}"></i><i style="background:${p.muted}"></i><i style="background:${p.muted}"></i></span>
      <span class="mini-centre"><span class="mini-bulle v" style="background:color-mix(in oklch, ${p.accent} 28%, ${p.surface})"></span><span class="mini-bulle c" style="background:${p.surface};border:1px solid ${p.border}"></span><span class="mini-bouton" style="background:${p.accent}"></span></span></span>`;
  }

  function construireTiroir() {
    const presets = Theme.PRESETS.map((p) => `<button class="preset" type="button" data-preset="${p.id}" aria-pressed="false" title="${esc(p.nom)}">
      <span class="mini" style="background:${p.bg}">
        <span class="mini-lat" style="background:${p.elev1}"><i style="background:${p.accent}"></i><i style="background:${p.muted}"></i><i style="background:${p.muted}"></i><i style="background:${p.muted}"></i></span>
        <span class="mini-centre"><span class="mini-bulle v" style="background:color-mix(in oklch, ${p.accent} 28%, ${p.surface})"></span>
        <span class="mini-bulle c" style="background:${p.surface};border:1px solid ${p.border}"></span>
        <span class="mini-bouton" style="background:${p.accent}"></span></span>
      </span>
      <span class="preset-nom">${esc(p.nom)}<span class="preset-mode" title="${p.mode === 'clair' ? 'Clair' : 'Sombre'}">${icone(p.mode === 'clair' ? 'sun' : 'moon')}</span></span>
    </button>`).join('');
    const accents = `<button class="pastille pastille-auto" type="button" data-accent="" aria-pressed="false" aria-label="Couleur du thème" title="Couleur du thème"></button>` +
      Theme.ACCENTS.map((a) => `<button class="pastille" type="button" data-accent="${a.hex}" style="background:${a.hex};color:${Theme.texteSur(a.hex)}" aria-pressed="false" aria-label="${a.nom}" title="${a.nom}"></button>`).join('') +
      `<label class="pastille pastille-perso" title="Couleur personnalisée">${icone('plus')}<input type="color" id="accent-perso" aria-label="Couleur personnalisée"></label>`;
    const degrades = Object.entries(Theme.DEGRADES).map(([id, d]) => `<button class="tuile" type="button" data-degrade="${id}" aria-pressed="false"><span>${esc(d.nom)}</span></button>`).join('');
    const images = `<button class="tuile tuile-import" type="button" id="importer-image">${icone('upload')}<span>Votre image</span></button>` +
      Object.entries(Theme.IMAGES_INTEGREES).map(([id, nom]) => `<button class="tuile" type="button" data-image="${id}" aria-pressed="false"><span>${esc(nom)}</span></button>`).join('') +
      `<button class="tuile" type="button" data-image="perso" aria-pressed="false" hidden><span>La vôtre</span></button>`;

    const univers = Theme.UNIVERS.map((u) => `<button class="carte-univers" type="button" data-choix-univers="${u.id}" aria-pressed="false">
      <span class="apercu-univers" data-apercu="${u.id}" aria-hidden="true">${u.id === 'sobre' ? '' : APERCUS[u.id]}</span>
      <span class="carte-univers-texte"><span class="carte-univers-nom" data-police="${u.id}">${esc(u.nom)}</span><span class="carte-univers-accroche">${esc(u.accroche)}</span></span>
    </button>`).join('');
    const phosphores = Theme.UNIVERS_PAR_ID.terminal.phosphores.map((ph) => `<button type="button" role="radio" data-phosphore="${ph.hex}"><span class="puce-couleur" style="background:${ph.hex}"></span>${ph.nom}</button>`).join('');

    corps.innerHTML =
      section('univers', 'sparkles', 'Univers',
        `<p class="champ-aide">Tout change : formes, traits, polices, effets et sons. Le texte reste lisible partout.</p>
         <div class="univers-liste" id="univers-liste">${univers}</div>
         <div class="champ" id="bloc-phosphore"><span class="champ-label">Phosphore</span><div class="segment" role="radiogroup" aria-label="Couleur du phosphore" id="phosphores">${phosphores}</div></div>
         <div id="bloc-crt">${interrupteur('anim.crt', 'Effet écran cathodique', 'Lignes de balayage, coins assombris, lueur du phosphore')}</div>`) +
      section('theme', 'palette', 'Thème',
        segment('mode', [['clair', 'Clair', 'sun'], ['sombre', 'Sombre', 'moon'], ['systeme', 'Comme Windows', 'monitor']]) +
        `<div class="galerie" id="galerie">${presets}</div>`) +
      section('accent', 'droplet', "Couleur d'accent",
        `<p class="champ-aide" id="aide-accent"></p><div class="pastilles" id="pastilles">${accents}</div>
         <div class="champ-ligne"><span class="lisibilite" id="lisibilite"></span><span class="apercu-accent"><span class="btn btn-primaire">Bouton</span></span></div>`) +
      section('fond', 'image', 'Fond',
        segment('fond.type', [['uni', 'Uni'], ['degrade', 'Dégradé'], ['image', 'Image']]) +
        `<div class="champ" id="bloc-degrade"><div class="tuiles">${degrades}</div>${interrupteur('fond.anime', 'Animation lente', 'Le dégradé dérive doucement')}</div>
         <div class="champ" id="bloc-image"><div class="tuiles">${images}</div><input type="file" id="fichier-image" accept="image/*" hidden>
         <span class="champ-aide">Glissez une image sur la tuile, ou cliquez. Elle reste sur cet ordinateur.</span></div>` +
        curseur('fond.voile', 'Assombrir / éclaircir', { min: -60, max: 60, step: 5, bornes: ['plus sombre', 'plus clair'] }) +
        curseur('fond.flou', 'Flou', { min: 0, max: 24 }) +
        curseur('fond.grain', 'Grain', { min: 0, max: 100, step: 5 })) +
      section('matiere', 'layers', 'Matière',
        interrupteur('matiere.verre', 'Verre dépoli', 'Les panneaux laissent deviner le fond') +
        curseur('matiere.opacite', 'Opacité des panneaux', { min: 0.55, max: 1, step: 0.01 }) +
        interrupteur('matiere.ombres', 'Ombres douces')) +
      section('texte', 'type', 'Texte',
        curseur('texte.taille', 'Taille', { min: 14, max: 20, bornes: ['A', 'A+'] }) +
        curseur('texte.interligne', 'Interligne', { min: 1.3, max: 1.9, step: 0.05 }) +
        `<div id="bloc-polices-univers">${interrupteur('texte.policesUnivers', 'Polices de l’univers', 'Décochez pour revenir aux polices de Windows')}</div>` +
        segment('texte.police', [['systeme', 'Système'], ['segoe', 'Segoe UI'], ['arrondie', 'Arrondie']], "Police de l'interface") +
        segment('texte.code', [['cascadia', 'Cascadia'], ['consolas', 'Consolas'], ['courier', 'Courier']], 'Police du code') +
        interrupteur('texte.ligatures', 'Ligatures du code', '=> et != dessinés en un seul signe')) +
      section('disposition', 'layout', 'Disposition',
        segment('disposition.densite', [['compacte', 'Compacte'], ['confortable', 'Confortable'], ['spacieuse', 'Spacieuse']], 'Densité') +
        curseur('disposition.arrondi', 'Arrondis', { min: 0, max: 20, bornes: ['carré', 'très rond'] }) +
        curseur('disposition.largeurBulles', 'Largeur des bulles', { min: 52, max: 96, step: 2 }) +
        segment('disposition.panneau', [['droite', 'À droite', 'panel-right'], ['bas', 'En bas', 'panel-bottom']], "Panneau « Ce que fait Claude »") +
        segment('disposition.bulles', [['bulles', 'Bulles'], ['lignes', 'Lignes simples']], 'Messages')) +
      section('anim', 'sparkles', 'Animations et sons',
        interrupteur('anim.animations', 'Animations', matchMedia('(prefers-reduced-motion: reduce)').matches ? 'Windows demande moins d’animations : elles restent coupées' : 'Coupées d’office si Windows demande moins d’animations') +
        interrupteur('anim.frappe', 'Effet de frappe', 'Les réponses s’écrivent au fil de l’eau') +
        `<div class="bloc-effets" id="bloc-effets">` +
        interrupteur('anim.decor', 'Décor animé', 'Particules, pluie, grille : lent et pâle, en pause quand la fenêtre est cachée') +
        interrupteur('anim.demarrage', 'Séquence de démarrage', 'Une fois par session, passable d’un clic') +
        interrupteur('anim.celebrations', 'Célébrations', '« Mission accomplie » quand les tests passent (1 s, jamais bloquant)') +
        `</div><div class="sous-section"><span class="sous-titre">${icone('volume')}Sons</span>` +
        interrupteur('anim.son', 'Sons de l’interface', 'Clics, verrouillage, alertes, fin de tâche — chaque univers a les siens') +
        curseur('anim.volume', 'Volume', { min: 0, max: 1, step: 0.05 }) +
        `<button class="btn btn-contour btn-petit" type="button" id="tester-son" style="align-self:flex-start">${icone('volume')}Écouter</button></div>
        <div class="sous-section"><span class="sous-titre">${icone('message')}Voix de l’assistant</span>` +
        interrupteur('anim.voix', 'Lire les états à voix haute', '« Tests terminés. Tout est vert. » — phrases courtes seulement') +
        curseur('anim.voixVitesse', 'Vitesse', { min: 0.7, max: 1.5, step: 0.05, bornes: ['posée', 'rapide'] }) +
        `<div class="champ"><label class="champ-label" for="choix-voix">Voix</label><select class="select" id="choix-voix"></select></div>
         <button class="btn btn-contour btn-petit" type="button" id="tester-voix" style="align-self:flex-start">${icone('play')}Écouter la voix</button></div>`) +
      section('mes', 'bookmark', 'Mes thèmes',
        `<form class="ligne-champs" id="form-theme"><input type="text" id="nom-theme" placeholder="Nom du thème" maxlength="60" aria-label="Nom du thème"><button class="btn btn-secondaire" type="submit">${icone('save')}Enregistrer</button></form>
         <ul class="mes-themes" id="mes-themes"></ul>
         <div class="ligne-champs"><button class="btn btn-contour btn-petit" type="button" id="exporter">${icone('download')}Exporter</button>
         <button class="btn btn-contour btn-petit" type="button" id="importer">${icone('upload')}Importer</button><input type="file" id="fichier-theme" accept="application/json,.json" hidden></div>
         <button class="btn btn-danger-contour btn-petit" type="button" id="reinitialiser" style="align-self:flex-start">${icone('rotate')}Réinitialiser tout</button>`);

    corps.querySelectorAll('.segment[data-chemin]').forEach((g) => segmentClavier(g, (b) => regler(g.dataset.chemin, b.dataset.valeur)));
    corps.querySelectorAll('input[type="range"][data-chemin]').forEach((i) => i.addEventListener('input', () => regler(i.dataset.chemin, Number(i.value))));
    corps.querySelectorAll('input[type="checkbox"][data-chemin]').forEach((i) => i.addEventListener('change', () => regler(i.dataset.chemin, i.checked)));
    $('#galerie').addEventListener('click', (e) => {
      const b = e.target.closest('[data-preset]'); if (!b) return;
      const p = Theme.PRESET[b.dataset.preset];
      if (p.mode === 'clair') r.presetClair = p.id; else r.presetSombre = p.id;
      if (Theme.modeEffectif(r) !== p.mode) r.mode = p.mode;
      appliquer();
    });
    $('#pastilles').addEventListener('click', (e) => {
      const b = e.target.closest('[data-accent]'); if (!b) return;
      regler('accent', b.dataset.accent || null);
    });
    $('#accent-perso').addEventListener('input', (e) => regler('accent', e.target.value));
    corps.addEventListener('click', (e) => {
      const d = e.target.closest('[data-degrade]'); if (d) { r.fond.type = 'degrade'; regler('fond.degrade', d.dataset.degrade); }
      const im = e.target.closest('[data-image]'); if (im) { r.fond.type = 'image'; regler('fond.image', im.dataset.image); }
    });
    const zoneImport = $('#importer-image');
    zoneImport.addEventListener('click', () => $('#fichier-image').click());
    zoneImport.addEventListener('dragover', (e) => { e.preventDefault(); zoneImport.classList.add('survol'); });
    zoneImport.addEventListener('dragleave', () => zoneImport.classList.remove('survol'));
    zoneImport.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); zoneImport.classList.remove('survol'); const f = e.dataTransfer.files[0]; if (f) imageChoisie(f); });
    $('#fichier-image').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) imageChoisie(f); e.target.value = ''; });
    $('#tester-son').addEventListener('click', () => Sons.jouer('succes', { force: true }));
    $('#tester-voix').addEventListener('click', () => Sons.parler('Tests terminés. Tout est vert.', { force: true }));
    $('#univers-liste').addEventListener('click', (e) => {
      const b = e.target.closest('[data-choix-univers]'); if (!b || b.dataset.choixUnivers === r.univers) return;
      r.univers = b.dataset.choixUnivers;
      r.accent = null; // chaque univers a sa couleur ; on repart de la sienne
      appliquer();
      if (r.univers !== 'sobre') Effets.demarrage({ force: true });
    });
    segmentClavier($('#phosphores'), (b) => regler('accent', b.dataset.phosphore));
    const voixSelect = $('#choix-voix');
    const remplirVoix = () => {
      const l = Sons.voixFrancaises();
      voixSelect.innerHTML = `<option value="">Voix française par défaut</option>` + l.map((v) => `<option value="${esc(v.nom)}">${esc(v.nom)}</option>`).join('');
      voixSelect.value = r.anim.voixNom;
    };
    remplirVoix(); Sons.surVoixPretes(remplirVoix);
    voixSelect.addEventListener('change', () => regler('anim.voixNom', voixSelect.value));
    $('#form-theme').addEventListener('submit', (e) => {
      e.preventDefault();
      const nom = $('#nom-theme').value.trim() || `Thème du ${new Date().toLocaleDateString('fr-FR')}`;
      Theme.enregistrerTheme(nom, r); $('#nom-theme').value = '';
      majMesThemes(); toast(`« ${nom} » enregistré`);
    });
    $('#mes-themes').addEventListener('click', (e) => {
      const b = e.target.closest('[data-action]'); if (!b) return;
      const nom = b.closest('li').dataset.nom;
      if (b.dataset.action === 'appliquer') { r = Theme.mesThemes().find((x) => x.nom === nom).reglages; appliquer(); toast(`« ${nom} » appliqué`); }
      else { Theme.supprimerTheme(nom); majMesThemes(); }
    });
    $('#exporter').addEventListener('click', () => {
      const blob = new Blob([Theme.exporter(r, 'Mon thème')], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'mon-theme.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      toast('Thème exporté (mon-theme.json)');
    });
    $('#importer').addEventListener('click', () => $('#fichier-theme').click());
    $('#fichier-theme').addEventListener('change', async (e) => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      try {
        const { nom, reglages } = Theme.importer(await f.text());
        r = reglages; appliquer(); toast(`« ${nom} » importé`);
      } catch { toast('Ce fichier n’est pas un thème lisible'); }
    });
    $('#reinitialiser').addEventListener('click', () => {
      if (!confirm('Revenir à l’apparence d’origine ? Vos thèmes enregistrés sont gardés.')) return;
      r = Theme.reglagesParDefaut(); appliquer(); toast('Apparence d’origine rétablie');
    });
    Theme.urlImage().then((url) => { if (url) majTuilePerso(url); });
  }
  async function imageChoisie(f) {
    try {
      const url = await Theme.enregistrerImage(f);
      majTuilePerso(url);
      r.fond.type = 'image'; regler('fond.image', 'perso');
    } catch { toast('Image illisible'); }
  }
  function majTuilePerso(url) {
    const t = corps.querySelector('[data-image="perso"]');
    if (!t) return;
    t.hidden = false; t.style.backgroundImage = `url("${url}")`;
  }
  function majMesThemes() {
    const l = Theme.mesThemes();
    $('#mes-themes').innerHTML = l.length ? l.map((t) => `<li data-nom="${esc(t.nom)}"><span class="nom">${esc(t.nom)}</span>
      <button class="btn btn-contour btn-petit" type="button" data-action="appliquer">Appliquer</button>
      <button class="icone-btn" type="button" data-action="supprimer" aria-label="Supprimer ${esc(t.nom)}" title="Supprimer">${icone('trash')}</button></li>`).join('')
      : '<p class="vide-themes">Aucun thème enregistré pour l’instant.</p>';
  }

  function majTiroir() {
    if (!corps.firstElementChild) return;
    const u = r.univers, sobre = u === 'sobre';
    corps.querySelectorAll('[data-choix-univers]').forEach((b) => {
      const on = b.dataset.choixUnivers === u;
      b.setAttribute('aria-pressed', String(on));
      b.querySelector('.coche')?.remove();
      if (on) b.insertAdjacentHTML('beforeend', `<span class="coche">${icone('check')}</span>`);
    });
    corps.querySelector('[data-apercu="sobre"]').innerHTML = apercuSobre();
    $('#bloc-phosphore').hidden = u !== 'terminal';
    $('#bloc-crt').hidden = u !== 'terminal';
    corps.querySelectorAll('#phosphores [data-phosphore]').forEach((b) => {
      const on = (r.accent || Theme.UNIVERS_PAR_ID.terminal.accent).toLowerCase() === b.dataset.phosphore;
      b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1;
    });
    $('#s-theme').hidden = !sobre;
    $('#s-fond').hidden = !sobre;
    $('#aide-accent').textContent = { sobre: '', hud: 'Recolore la lueur des hologrammes, du réticule et du réacteur.', cyberpunk: 'Le néon principal ; le second néon s’accorde tout seul.', station: 'La couleur des voyants et des valeurs.', terminal: 'Couleur du phosphore (tout l’écran en découle).' }[u];
    $('#aide-accent').hidden = sobre;
    $('#bloc-polices-univers').hidden = sobre;
    for (const c of ['texte.police', 'texte.code']) corps.querySelector(`[data-chemin="${c}"]`).closest('.champ').hidden = !sobre && r.texte.policesUnivers;
    corps.querySelector('[data-chemin="disposition.arrondi"]').closest('.champ').hidden = !sobre;
    $('#bloc-effets').hidden = sobre;
    corps.querySelector('[data-chemin="anim.decor"]').closest('.interrupteur').hidden = !['hud', 'cyberpunk'].includes(u);
    corps.querySelector('[data-chemin="anim.volume"]').closest('.champ').hidden = !r.anim.son;
    corps.querySelector('[data-chemin="anim.voixVitesse"]').closest('.champ').hidden = !r.anim.voix;
    $('#choix-voix').closest('.champ').hidden = !r.anim.voix;
    corps.querySelectorAll('.segment[data-chemin]').forEach((g) => {
      const v = String(lire(g.dataset.chemin));
      g.querySelectorAll('[role="radio"]').forEach((b) => { b.setAttribute('aria-checked', String(b.dataset.valeur === v)); b.tabIndex = b.dataset.valeur === v ? 0 : -1; });
    });
    corps.querySelectorAll('input[type="range"][data-chemin]').forEach((i) => {
      const v = lire(i.dataset.chemin);
      if (document.activeElement !== i) i.value = v;
      i.style.setProperty('--pct', ((v - i.min) / (i.max - i.min)) * 100 + '%');
      const lab = corps.querySelector(`[data-valeur-de="${i.dataset.chemin}"]`);
      if (lab) lab.textContent = (FORMATS[i.dataset.chemin] || String)(v);
    });
    corps.querySelectorAll('input[type="checkbox"][data-chemin]').forEach((i) => { i.checked = !!lire(i.dataset.chemin); });
    const actif = etatTheme.preset.id;
    corps.querySelectorAll('[data-preset]').forEach((b) => {
      const on = b.dataset.preset === actif;
      b.setAttribute('aria-pressed', String(on));
      b.querySelector('.coche')?.remove();
      if (on) b.insertAdjacentHTML('beforeend', `<span class="coche">${icone('check')}</span>`);
    });
    corps.querySelectorAll('[data-accent]').forEach((b) => {
      const on = (b.dataset.accent || null) === (r.accent ? r.accent.toLowerCase() : null);
      b.setAttribute('aria-pressed', String(on));
      b.innerHTML = on ? icone('check') : '';
    });
    const perso = corps.querySelector('.pastille-perso');
    const estPerso = r.accent && !Theme.ACCENTS.some((a) => a.hex === r.accent.toLowerCase());
    perso.style.background = estPerso ? r.accent : '';
    perso.style.boxShadow = estPerso ? '0 0 0 2px var(--text)' : '';
    $('#accent-perso').value = etatTheme.accent.accent;
    const lis = $('#lisibilite');
    lis.dataset.etat = etatTheme.accent.ajuste ? 'ajuste' : 'ok';
    lis.innerHTML = etatTheme.accent.ajuste
      ? `${icone('alert')}Lisibilité ajustée (contraste ${etatTheme.accent.ratio.toFixed(1).replace('.', ',')}:1)`
      : `${icone('circle-check')}Lisibilité ✓ (contraste ${etatTheme.accent.ratio.toFixed(1).replace('.', ',')}:1)`;
    lis.title = 'Contraste du texte posé sur la couleur d’accent (WCAG AA : 4,5:1 au moins)';
    const clair = etatTheme.mode === 'clair';
    corps.querySelectorAll('[data-degrade]').forEach((b) => {
      b.style.background = `${Theme.cssDegrade(b.dataset.degrade, clair)}, ${etatTheme.preset.bg}`;
      b.setAttribute('aria-pressed', String(r.fond.type === 'degrade' && r.fond.degrade === b.dataset.degrade));
    });
    corps.querySelectorAll('[data-image]').forEach((b) => {
      if (b.dataset.image !== 'perso') b.style.backgroundImage = Theme.imageIntegree(b.dataset.image, etatTheme.preset, etatTheme.accent.accent);
      b.setAttribute('aria-pressed', String(r.fond.type === 'image' && r.fond.image === b.dataset.image));
    });
    $('#bloc-degrade').hidden = r.fond.type !== 'degrade';
    $('#bloc-image').hidden = r.fond.type !== 'image';
    if (sobre) for (const c of ['fond.flou', 'fond.grain']) corps.querySelector(`[data-chemin="${c}"]`).closest('.champ').hidden = r.fond.type === 'uni';
    corps.querySelector('[data-chemin="matiere.opacite"]').closest('.champ').hidden = !r.matiere.verre && r.fond.type === 'uni';
    majMesThemes();
  }

  let focusAvant = null;
  function ouvrirTiroir() {
    focusAvant = document.activeElement;
    tiroir.hidden = false; $('#voile-tiroir').hidden = false;
    $('#ouvrir-perso').setAttribute('aria-expanded', 'true');
    majTiroir();
    $('#fermer-tiroir').focus();
  }
  function fermerTiroir() {
    tiroir.hidden = true; $('#voile-tiroir').hidden = true;
    $('#ouvrir-perso').setAttribute('aria-expanded', 'false');
    (focusAvant || $('#ouvrir-perso')).focus();
  }
  $('#ouvrir-perso').addEventListener('click', () => (tiroir.hidden ? ouvrirTiroir() : fermerTiroir()));
  $('#fermer-tiroir').addEventListener('click', fermerTiroir);
  $('#voile-tiroir').addEventListener('click', fermerTiroir);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!tiroir.hidden) { e.preventDefault(); fermerTiroir(); }
      else if (app.classList.contains('lat-ouverte')) fermerLateraleMobile();
    }
    if (e.key === 'Tab' && !tiroir.hidden) {
      const f = [...tiroir.querySelectorAll('button, input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((x) => !x.disabled && x.offsetParent !== null && x.tabIndex !== -1);
      const premier = f[0], dernier = f[f.length - 1];
      if (e.shiftKey && document.activeElement === premier) { e.preventDefault(); dernier.focus(); }
      else if (!e.shiftKey && document.activeElement === dernier) { e.preventDefault(); premier.focus(); }
    }
  });

  // ───────── Démarrage ─────────
  Effets.init();
  Effets.configurer(r, etatTheme);
  poserIcones();
  rendreHistorique();
  construireTiroir();
  poserDetail(detail);
  majDisposition();
  majBoutonMode();
  const d = params.get('demo');
  if (d === 'vide') etatVide();
  else if (d === 'stream') scenario();
  else { etatInitial(); if (d) demo(d); }
  if (params.get('pieces') === '1') { pieces = [pieceImage(), pieceFichier()]; rendrePieces(); }
  if (params.get('drawer') === '1') {
    tiroir.style.animation = 'none'; // ouvert dès le chargement : rien à faire glisser
    ouvrirTiroir();
    const s = params.get('section');
    if (s && $('#s-' + s)) corps.scrollTop = $('#s-' + s).offsetTop - corps.offsetTop - 8;
  }
  ajusterSaisie();
  setTimeout(() => document.documentElement.classList.replace('demarrage', 'anime-pret'), 400);
  // Séquence d'allumage : une fois par session (boot=0 la saute, boot=1 la force, pour les captures).
  if (params.get('boot') !== '0' && params.get('drawer') !== '1') Effets.demarrage({ force: params.get('boot') === '1' });
})();
