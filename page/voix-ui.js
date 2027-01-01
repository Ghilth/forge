// @ts-check
// Voix mains libres dans la page : indicateur « J'écoute… » (en-tête), panneau de la commande (transcription en
// direct, compte à rebours visible et annulable), carillon, voix des réponses (voix Windows LOCALES seulement),
// commandes vocales, autorisations à la voix, modèle vocal (Personnaliser > Voix) et pause quand FORGE est caché.
// Tout le texte passe par textContent.

import { MainsLibres } from './voix-mains-libres.js';
import { decisionVocale } from './voix-automate.js';
import { resumeLecture, resumeDemande } from './voix-resume.js';
import { niveauRisque } from './risque.js';
import { ajouterDicte } from './micro.js';
import { icone } from './icones.js';

/** @type {any} */ const Sons = /** @type {any} */ (globalThis).Sons;

const LIBELLES = {
  eteint: 'Mains libres', charge: 'Préparation…', veille: 'J’écoute « Forge »', ecoute: 'Je vous écoute…',
  compte: 'Envoi…', pause: 'En pause (FORGE caché)', erreur: 'Voix indisponible',
};

/** Voix françaises installées sur l'ordinateur (jamais une voix « en ligne »). */
export function voixLocales() {
  const s = globalThis.speechSynthesis;
  if (!s) return [];
  return s.getVoices().filter((v) => v.localService === true && /^fr(-|_|$)/i.test(v.lang));
}

/**
 * @typedef {{saisie: HTMLTextAreaElement, ajusterSaisie: () => void, envoyer: () => void, occupe: () => boolean,
 *   arreterClaude: () => void, nouvelle: () => void, hologramme: () => void, miniHud: () => Promise<boolean>,
 *   musique: {enLecture: () => boolean, basculer: () => void, suivante: () => void},
 *   univers: () => {id: string, nom: string}[], changerUnivers: (id: string) => void,
 *   derniereReponse: () => string|null, demandes: () => {demande: any, repondu: string|null}[],
 *   repondre: (id: string, choix: any) => boolean, baisserMusique: () => void, remonterMusique: () => void}} ActionsVoix
 */

export class VoixUI {
  /**
   * @param {{apparence: any, api: (m: string, c: string, corps?: any) => Promise<any>, bus: EventTarget,
   *   actions: ActionsVoix, toast: (t: string) => void, entete: HTMLElement, composeur: HTMLElement}} o
   */
  constructor(o) {
    this.o = o;
    /** @type {MainsLibres|null} */ this.ml = null;
    /** @type {AudioContext|null} */ this.ctxSon = null;
    /** @type {string} */ this.etat = 'eteint';
    /** état du modèle (serveur) */ this.modele = /** @type {any} */ (null);
    this.pauseCachee = false;
    this.minuteurCache = 0;
    this.minuteurModele = 0;
    this.derniereParole = '';
    this.parle = false;
    this.musiqueBaissee = false;
    this.brouillon = '';
    this.debutCompte = 0;
    this.dureeCompte = 0;
    this.rafCompte = 0;
    /** @type {Set<() => void>} */ this.abonnes = new Set();
    /** 20 dernières décisions du mot d'éveil (mémoire seulement : jamais gardées ni envoyées). @type {any[]} */
    this.reveils = [];
    this.#construire();
    this.#brancher();
    this.chargerModele();
  }

  get r() { return this.o.apparence.r.voix; }

  // ───────── Modèle vocal ─────────

  async chargerModele() {
    const rep = await this.o.api('GET', '/api/voix/modele');
    if (rep.ok) this.modele = rep.corps;
    this.#prevenir();
    if (this.modele?.enCours) this.#suivreTelechargement();
    this.synchroniser();
  }

  /** @param {'telecharger'|'pause'|'supprimer'} action */
  async actionModele(action) {
    if (action === 'supprimer') {
      if (!confirm('Retirer le modèle vocal ? Le mode mains libres et la dictée locale seront indisponibles jusqu’au prochain téléchargement.')) return;
      this.basculer(false);
      try { indexedDB.deleteDatabase('/vosk'); } catch { /* rien à effacer */ }
      const rep = await this.o.api('DELETE', '/api/voix/modele');
      if (rep.ok) this.modele = rep.corps;
    } else {
      const rep = await this.o.api('POST', '/api/voix/modele', { action });
      if (rep.ok) this.modele = rep.corps;
      if (action === 'telecharger') this.#suivreTelechargement();
    }
    this.#prevenir();
  }

  #suivreTelechargement() {
    clearTimeout(this.minuteurModele);
    const suivre = async () => {
      const rep = await this.o.api('GET', '/api/voix/modele');
      if (rep.ok) this.modele = rep.corps;
      this.#prevenir();
      if (this.modele?.enCours) this.minuteurModele = window.setTimeout(suivre, 500);
      else if (this.modele?.installe) this.o.toast('Modèle vocal installé : la voix fonctionne sans Internet.');
    };
    this.minuteurModele = window.setTimeout(suivre, 300);
  }

  /** Personnaliser s'abonne aux changements (progression, état). @param {() => void} f */
  abonner(f) { this.abonnes.add(f); return () => this.abonnes.delete(f); }
  #prevenir() { for (const f of this.abonnes) { try { f(); } catch { /* tiroir fermé */ } } this.#majIndicateur(); }

  /** Adresse du modèle servi par FORGE (null s'il n'est pas installé). */
  get adresseModele() { return this.modele?.installe ? this.modele.adresse : null; }

  /** Dictée « maintenir pour parler » : locale si choisie, ou « auto » avec le modèle installé. */
  get dicteeLocale() { return this.r.dictee === 'locale' || (this.r.dictee === 'auto' && !!this.adresseModele); }

  // ───────── Mains libres ─────────

  /** Allume / coupe le mode mains libres (bouton, Ctrl+Maj+V, palette, voix). @param {boolean} [force] */
  basculer(force) {
    const voulu = force ?? !this.r.mainsLibres;
    if (voulu && !this.adresseModele) {
      this.o.toast('Téléchargez d’abord le modèle vocal français (Personnaliser > Voix).');
      this.o.apparence.ouvrirTiroir();
      this.o.apparence.allerA('voix');
      return;
    }
    this.o.apparence.regler('voix.mainsLibres', voulu); // → surChangement → synchroniser()
  }

  /** Accorde le moteur aux réglages (appelé à chaque changement d'apparence). */
  synchroniser() {
    const voulu = this.r.mainsLibres && !!this.adresseModele && !this.pauseCachee;
    if (voulu && !this.ml) this.#allumer();
    else if (!voulu && this.ml) this.#eteindre();
    this.ml?.regler(this.r.eveil);
    this.ml?.mode(this.r.declencheur);
    this.#majIndicateur();
  }

  async #allumer() {
    const ml = new MainsLibres({
      modele: /** @type {string} */ (this.adresseModele),
      niveau: this.r.eveil,
      declencheur: this.r.declencheur,
      lecture: () => this.o.actions.musique.enLecture(),
      surDecision: (d) => this.#noterReveil(d),
      cache: () => document.hidden,
      univers: () => this.o.actions.univers(),
      agir: (a) => this.#action(a),
      surNiveau: (rms) => this.#niveau(rms),
      surErreur: (m) => console.warn('Voix :', m),
      surEveilPendantVoix: () => this.taire(),
    });
    this.ml = ml;
    this.#poserEtat('charge');
    try {
      await ml.allumer();
      if (this.ml !== ml) return;
      ml.tts(this.parle);
    } catch (err) {
      if (this.ml !== ml) return;
      this.ml = null;
      ml.eteindre();
      const refuse = /** @type {any} */ (err)?.name === 'NotAllowedError';
      this.o.toast(refuse ? 'Micro refusé : autorisez-le pour FORGE (cadenas à gauche de l’adresse).' : `Voix indisponible : ${/** @type {Error} */ (err).message}`);
      this.o.apparence.regler('voix.mainsLibres', false);
      this.#poserEtat('eteint');
    }
  }

  #eteindre() {
    const ml = this.ml;
    this.ml = null;
    ml?.eteindre(); // une commande en compte à rebours reste dans la saisie (action « garder »)
    this.#cacherPanneau();
    this.#musique(false);
    this.#poserEtat(this.pauseCachee && this.r.mainsLibres ? 'pause' : 'eteint');
  }

  /** @param {import('./voix-automate.js').ActionVoix} a */
  #action(a) {
    const s = this.o.actions.saisie;
    switch (a.type) {
      case 'etat':
        this.#poserEtat(a.etat);
        this.#musique(a.etat === 'ecoute' || a.etat === 'compte');
        if (a.etat === 'ecoute') { this.taire(); this.#montrerPanneau('ecoute', ''); }
        if (a.etat === 'veille' || a.etat === 'eteint') {
          this.#cacherPanneau();
          const t = this.enAttenteDeDire;
          this.enAttenteDeDire = '';
          if (t && a.etat === 'veille') setTimeout(() => this.dire(t), 300);
        }
        break;
      case 'confirmer': // FORGE caché : rien ne part sans un « envoie » dit explicitement
        this.#carillon([880, 880]);
        this.titre.textContent = 'FORGE était caché : dites « Forge… envoie » pour envoyer, ou « annule ». Rien ne part seul.';
        cancelAnimationFrame(this.rafCompte);
        break;
      case 'carillon': this.#carillon([660, 990]); break;
      case 'partiel': this.texte.textContent = a.texte ? `${a.texte}…` : ''; break;
      case 'rien-entendu': this.#carillon([440]); break;
      case 'commande': this.executer(a.intention); break;
      case 'compte':
        this.brouillon = s.value;
        s.value = ajouterDicte(s.value, a.texte);
        this.o.actions.ajusterSaisie();
        this.#montrerPanneau('compte', s.value, a.dureeMs); // le texte entier qui partira, brouillon compris
        break;
      case 'envoyer':
        this.#cacherPanneau();
        if (this.o.actions.occupe()) { this.dire('Claude travaille encore : votre message attend dans la saisie.'); break; }
        this.o.actions.envoyer();
        break;
      case 'annule':
        s.value = this.brouillon; this.o.actions.ajusterSaisie();
        this.#carillon([520, 390]);
        break;
      case 'garder': s.focus(); break;
      case 'abandon': this.#cacherPanneau(); this.#carillon([520, 390]); break;
    }
  }

  /** Exécute une commande vocale. @param {import('./voix-intentions.js').Intention} i */
  executer(i) {
    const ac = this.o.actions;
    switch (i.type) {
      case 'arreter':
        if (ac.occupe()) { ac.arreterClaude(); this.dire('J’arrête Claude.'); } else this.dire('Claude ne travaille pas.');
        break;
      case 'nouvelle': ac.nouvelle(); this.dire('Nouvelle conversation.'); break;
      case 'hologramme': ac.hologramme(); break;
      case 'mini-hud':
        ac.miniHud().then((ok) => { if (!ok) this.dire('Le mini-HUD s’ouvre d’un clic, ou avec Contrôle Majuscule M.'); });
        break;
      case 'musique':
        if (i.action === 'suivante') ac.musique.suivante();
        else if ((i.action === 'lecture') !== ac.musique.enLecture()) ac.musique.basculer();
        break;
      case 'univers': {
        const u = ac.univers().find((x) => x.id === i.id);
        if (!u) { this.dire(`Je ne connais pas l’univers ${i.dit}.`); break; }
        ac.changerUnivers(u.id);
        this.dire(`Univers ${u.nom}.`);
        break;
      }
      case 'lire-reponse': this.lireReponse(); break;
      case 'repeter': this.dire(this.derniereParole || 'Je n’ai encore rien dit.'); break;
      case 'lire-demande': {
        const d = ac.demandes().find((x) => !x.repondu);
        this.dire(d ? resumeDemande(d.demande) : 'Aucune demande en attente.');
        break;
      }
      case 'autoriser': case 'refuser': {
        const attente = ac.demandes().filter((x) => !x.repondu);
        if (i.type === 'autoriser' && attente.length > 1) { this.dire('Plusieurs demandes attendent : répondez au clic.'); break; }
        const d = attente[0];
        const dec = decisionVocale(d ? niveauRisque(d.demande) : null, i);
        if (d && dec.repondre && !ac.repondre(d.demande.id, dec.repondre)) { this.dire('La réponse n’a pas pu partir.'); break; }
        if (dec.dire) this.dire(dec.dire);
        break;
      }
      case 'mains-libres-off': this.basculer(false); this.dire('Mains libres coupé.'); break;
    }
  }

  /** Lit le résumé de la dernière réponse de Claude. */
  lireReponse() {
    const t = this.o.actions.derniereReponse();
    const r = t ? resumeLecture(t) : '';
    this.dire(r || 'Pas encore de réponse à lire.');
  }

  /** Fin d'un tour : lecture automatique si l'option est cochée. @param {string|null} texte */
  surFin(texte) {
    if (!this.r.lireReponses || !texte) return;
    const r = resumeLecture(texte);
    if (r) this.dire(r);
  }

  // ───────── Voix de l'assistant (synthèse locale) ─────────

  /** Dit une phrase avec une voix LOCALE (réglages de Personnaliser > Voix). @param {string} texte */
  dire(texte) {
    const synth = globalThis.speechSynthesis;
    if (!synth || !texte) return;
    // Jamais pendant l'écoute ou le compte à rebours (revue de sécurité) : la phrase serait captée dans la commande
    // ou prise pour « non », « stop », « c'est bon ». Elle attend le retour en veille.
    if (this.etat === 'ecoute' || this.etat === 'compte') { this.enAttenteDeDire = texte; return; }
    this.derniereParole = texte;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(texte);
    const locales = voixLocales();
    const v = locales.find((x) => x.name === this.r.voixNom) ?? locales[0];
    if (!v) { this.o.toast('Aucune voix française installée sur cet ordinateur (Paramètres Windows > Heure et langue > Voix).'); return; }
    u.voice = v; u.lang = v.lang; u.rate = this.r.vitesse; u.volume = 0.9;
    u.onstart = () => this.#parle(true);
    u.onend = u.onerror = () => this.#parle(false);
    synth.speak(u);
  }

  /** Se tait (clic sur l'indicateur, « Forge » pendant une lecture, nouvelle écoute). */
  taire() {
    if (!this.parle) return;
    globalThis.speechSynthesis?.cancel();
    this.#parle(false);
  }

  /** @param {boolean} oui */
  #parle(oui) {
    if (this.parle === oui) return;
    this.parle = oui;
    this.ml?.tts(oui);
    this.indicateur.classList.toggle('parle', oui);
    if (oui) this.o.actions.baisserMusique(); else this.o.actions.remonterMusique();
  }

  /** @param {boolean} oui musique baissée pendant l'écoute et le compte à rebours */
  #musique(oui) {
    if (oui === this.musiqueBaissee) return;
    this.musiqueBaissee = oui;
    if (oui) this.o.actions.baisserMusique(); else this.o.actions.remonterMusique();
  }

  /** @param {number[]} notes */
  #carillon(notes) {
    try {
      this.ctxSon ??= new AudioContext();
      const c = this.ctxSon, t0 = c.currentTime + 0.01;
      notes.forEach((f, i) => {
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'sine'; o.frequency.value = f;
        const t = t0 + i * 0.11;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.14, t + 0.015); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.25);
      });
    } catch { /* pas de son */ }
  }

  // ───────── Affichage ─────────

  #construire() {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'voix-indicateur';
    b.id = 'voix-indicateur';
    b.dataset.etat = 'eteint';
    b.setAttribute('aria-pressed', 'false');
    const sphere = document.createElement('span');
    sphere.className = 'voix-sphere';
    sphere.setAttribute('aria-hidden', 'true');
    sphere.append(document.createElement('i'), document.createElement('i'));
    const libelle = document.createElement('span');
    libelle.className = 'voix-libelle';
    b.append(sphere, libelle);
    this.indicateur = b;
    this.libelle = libelle;
    this.o.entete.querySelector('.entete-actions')?.prepend(b);

    const p = document.createElement('div');
    p.className = 'voix-panneau';
    p.id = 'voix-panneau';
    p.hidden = true;
    p.setAttribute('role', 'status');
    p.setAttribute('aria-live', 'polite');
    const orbe = document.createElement('span');
    orbe.className = 'voix-sphere voix-orbe';
    orbe.setAttribute('aria-hidden', 'true');
    orbe.append(document.createElement('i'), document.createElement('i'));
    const corps = document.createElement('div');
    corps.className = 'voix-corps';
    const titre = document.createElement('p');
    titre.className = 'voix-titre';
    const texte = document.createElement('p');
    texte.className = 'voix-texte';
    const barre = document.createElement('div');
    barre.className = 'voix-barre';
    barre.append(document.createElement('i'));
    const boutons = document.createElement('div');
    boutons.className = 'voix-boutons';
    /** @param {string} cls @param {string} t @param {string} ic @param {() => void} f */
    const bouton = (cls, t, ic, f) => {
      const x = document.createElement('button');
      x.type = 'button'; x.className = `btn btn-petit ${cls}`;
      x.append(icone(ic), document.createTextNode(t));
      x.addEventListener('click', f);
      boutons.append(x);
      return x;
    };
    bouton('btn-primaire', 'Envoyer maintenant', 'send', () => this.ml?.automate.envoyer());
    bouton('btn-secondaire', 'Modifier', 'pencil', () => this.ml?.automate.garder());
    bouton('btn-contour', 'Annuler (Échap)', 'x', () => this.ml?.automate.annuler());
    corps.append(titre, texte, barre, boutons);
    p.append(orbe, corps);
    this.o.composeur.prepend(p);
    Object.assign(this, { panneau: p, titre, texte, barre, boutons, orbe });
    this.#majIndicateur();
  }

  #brancher() {
    this.indicateur.addEventListener('click', () => { if (this.parle) this.taire(); else this.basculer(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.etat === 'compte') { e.preventDefault(); e.stopPropagation(); this.ml?.automate.annuler(); return; }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.code === 'Space') { // parler sans mot d'éveil
        e.preventDefault();
        if (e.repeat) return;
        if (!this.ml) { this.basculer(true); return; }
        this.taire();
        if (!this.ml.parler()) this.o.toast('FORGE écoute déjà, ou n’est pas encore prêt.');
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'v' && !e.defaultPrevented) {
        e.preventDefault(); this.basculer();
      }
    }, true);
    document.addEventListener('visibilitychange', () => {
      clearTimeout(this.minuteurCache);
      if (document.hidden) {
        this.minuteurCache = window.setTimeout(() => { this.pauseCachee = true; this.synchroniser(); }, this.r.veilleMinutes * 60000);
      } else if (this.pauseCachee) { this.pauseCachee = false; this.synchroniser(); }
    });
    // La voix des états (effets.js) compte aussi pour l'anti-écho.
    Sons?.ecouter?.((/** @type {string} */ type, /** @type {string} */ quoi) => { if (type === 'voix') this.ml?.tts(quoi === 'debut'); });
    addEventListener('pagehide', () => { this.ml?.eteindre(); this.ml = null; });
  }

  /** @param {string} e */
  #poserEtat(e) { this.etat = e; this.#majIndicateur(); this.o.bus.dispatchEvent(new Event('etat')); }

  #majIndicateur() {
    const b = this.indicateur;
    if (!b) return;
    const e = this.etat;
    b.dataset.etat = e;
    const on = this.r.mainsLibres;
    b.setAttribute('aria-pressed', String(on));
    const libelle = e === 'veille' && this.r.declencheur === 'raccourci' ? 'Prêt : Ctrl+Maj+Espace' : /** @type {any} */ (LIBELLES)[e] ?? '';
    this.libelle.textContent = libelle;
    const aide = on ? 'Mains libres allumé : dites « Forge » puis votre demande. Cliquez pour couper (Ctrl+Maj+V). Le son reste sur cet ordinateur.'
      : 'Mode mains libres (Ctrl+Maj+V) : dites « Forge » puis votre demande — reconnaissance 100 % locale';
    b.title = aide;
    b.setAttribute('aria-label', `${libelle} — ${aide}`);
  }

  /** @param {number} rms */
  #niveau(rms) {
    const n = Math.min(1, Math.sqrt(rms) * 3.2);
    const v = this.o.apparence.mouvementReduit ? 0 : Math.round(n * 20) / 20;
    if (document.hidden || v === this.niveauAffiche) return;
    this.niveauAffiche = v;
    this.indicateur.style.setProperty('--niveau', v.toFixed(2));
    this.orbe.style.setProperty('--niveau', v.toFixed(2));
  }

  /** @param {'ecoute'|'compte'} mode @param {string} texte @param {number} [dureeMs] */
  #montrerPanneau(mode, texte, dureeMs = 0) {
    const p = /** @type {HTMLElement} */ (this.panneau);
    p.hidden = false;
    p.dataset.mode = mode;
    this.boutons.hidden = mode !== 'compte';
    this.barre.hidden = mode !== 'compte';
    this.texte.textContent = texte;
    cancelAnimationFrame(this.rafCompte);
    if (mode === 'ecoute') { this.titre.textContent = 'Je vous écoute… (« c’est tout » pour finir)'; return; }
    this.debutCompte = performance.now();
    this.dureeCompte = dureeMs;
    const plein = /** @type {HTMLElement} */ (this.barre.firstElementChild);
    const image = () => {
      const reste = Math.max(0, this.dureeCompte - (performance.now() - this.debutCompte));
      this.titre.textContent = `Envoi dans ${Math.ceil(reste / 1000)} s — dites « annule » ou « modifie »`;
      plein.style.width = `${(100 * reste) / this.dureeCompte}%`;
      if (reste > 0 && p.dataset.mode === 'compte') this.rafCompte = requestAnimationFrame(image);
    };
    image();
  }

  #cacherPanneau() {
    cancelAnimationFrame(this.rafCompte);
    if (this.panneau) { this.panneau.hidden = true; delete this.panneau.dataset.mode; }
  }

  // ───────── Derniers réveils (réglage du mot d'éveil) ─────────

  /** @param {import('./voix-automate.js').DecisionEveil & {quand: number}} d */
  #noterReveil(d) {
    this.reveils.unshift(d);
    this.reveils.length = Math.min(this.reveils.length, 20);
    this.#prevenir();
  }

  /** @param {HTMLElement} liste */
  #monterReveils(liste) {
    const maj = () => {
      if (!liste.isConnected) return;
      if (!this.reveils.length) {
        const vide = document.createElement('li');
        vide.className = 'champ-aide';
        vide.textContent = 'Rien pour l’instant.';
        liste.replaceChildren(vide);
        return;
      }
      liste.replaceChildren(...this.reveils.map((d) => {
        const li = document.createElement('li');
        li.className = d.ok ? 'voix-reveil ok' : 'voix-reveil';
        const heure = new Date(d.quand).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        const conf = d.conf === null || d.conf === undefined ? '' : ` · confiance ${d.conf.toFixed(2)}`;
        li.textContent = `${heure} — « ${d.texte} »${conf} — ${d.ok ? 'réveillé' : `refusé : ${d.raison}`}`;
        return li;
      }));
    };
    this.abonner(maj);
    maj();
  }

  // ───────── Personnaliser > Voix ─────────

  /**
   * Monte l'état du modèle vocal (téléchargement, progression, retrait) et la liste des voix LOCALES.
   * @param {HTMLElement} bloc @param {HTMLSelectElement|null} choixVoix
   */
  monterReglages(bloc, choixVoix, reveils = null) {
    if (reveils) this.#monterReveils(reveils);
    const el = (/** @type {string} */ tag, cls = '', texte = '') => {
      const x = document.createElement(tag); if (cls) x.className = cls; if (texte) x.textContent = texte; return x;
    };
    const ligne = el('p', 'champ-aide');
    ligne.setAttribute('aria-live', 'polite');
    const barre = el('div', 'voix-progression');
    barre.setAttribute('role', 'progressbar');
    barre.setAttribute('aria-label', 'Téléchargement du modèle vocal');
    barre.setAttribute('aria-valuemin', '0'); barre.setAttribute('aria-valuemax', '100');
    const plein = el('i'); barre.append(plein);
    const boutons = el('div', 'ligne-champs');
    /** @param {string} t @param {string} ic @param {string} cls @param {() => void} f */
    const bouton = (t, ic, cls, f) => {
      const b = /** @type {HTMLButtonElement} */ (el('button', `btn btn-petit ${cls}`));
      b.type = 'button'; b.append(icone(ic), document.createTextNode(t)); b.addEventListener('click', f); boutons.append(b); return b;
    };
    const telecharger = bouton('Télécharger le modèle vocal', 'download', 'btn-secondaire', () => this.actionModele('telecharger'));
    const pause = bouton('Pause', 'pause', 'btn-contour', () => this.actionModele('pause'));
    const retirer = bouton('Retirer le modèle', 'trash', 'btn-danger-contour', () => this.actionModele('supprimer'));
    bloc.replaceChildren(ligne, barre, boutons);
    const mo = (/** @type {number} */ n) => `${(n / 1e6).toFixed(1).replace('.', ',')} Mo`;
    const maj = () => {
      if (!bloc.isConnected) return;
      const m = this.modele;
      if (!m) { ligne.textContent = 'État du modèle inconnu (FORGE injoignable).'; barre.hidden = true; boutons.hidden = true; return; }
      boutons.hidden = false;
      const pct = m.taille ? Math.floor((100 * m.recu) / m.taille) : 0;
      barre.hidden = m.installe || (!m.enCours && !m.recu);
      plein.style.width = `${pct}%`;
      barre.setAttribute('aria-valuenow', String(pct));
      if (m.installe) ligne.textContent = `${m.nom} installé (${mo(m.taille)}, licence ${m.licence}). Mains libres et dictée locale fonctionnent sans Internet.`;
      else if (m.enCours) ligne.textContent = `Téléchargement depuis ${m.source} : ${mo(m.recu)} sur ${mo(m.taille)} (${pct} %)…`;
      else if (m.recu) ligne.textContent = `${m.erreur ? `${m.erreur}. ` : ''}${mo(m.recu)} sur ${mo(m.taille)} reçus : la reprise repart de là.`;
      else ligne.textContent = `${m.nom} : ${mo(m.taille)} à télécharger une fois depuis ${m.source} (licence ${m.licence}), vérifié par empreinte SHA-256.${m.erreur ? ` ${m.erreur}.` : ''}`;
      telecharger.hidden = m.installe || m.enCours;
      if (telecharger.lastChild) telecharger.lastChild.textContent = m.recu && !m.installe ? 'Reprendre le téléchargement' : 'Télécharger le modèle vocal';
      pause.hidden = !m.enCours;
      retirer.hidden = m.enCours || (!m.installe && !m.recu);
    };
    this.abonner(maj);
    maj();
    if (!choixVoix) return;
    const remplir = () => {
      const defaut = el('option', '', 'Première voix française de Windows');
      /** @type {HTMLOptionElement} */ (defaut).value = '';
      const options = voixLocales().map((v) => { const o = /** @type {HTMLOptionElement} */ (el('option', '', v.name)); o.value = v.name; return o; });
      choixVoix.replaceChildren(defaut, ...options);
      choixVoix.value = options.some((o) => o.value === this.r.voixNom) ? this.r.voixNom : '';
    };
    remplir();
    globalThis.speechSynthesis?.addEventListener?.('voiceschanged', remplir);
    choixVoix.addEventListener('change', () => this.o.apparence.regler('voix.voixNom', choixVoix.value));
  }

  /** Pour le mini-HUD : null quand le mode est coupé. */
  etatMiniHud() {
    if (!this.r.mainsLibres && this.etat === 'eteint') return null;
    return { etat: this.etat, libelle: /** @type {any} */ (LIBELLES)[this.etat] ?? '' };
  }

  /** Entrées de la palette de commandes. */
  entreesPalette() {
    return [
      { categorie: 'Voix', libelle: 'Voix : mains libres', detail: 'dites « Forge » puis votre demande (100 % local)', raccourci: 'Ctrl+Maj+V', icone: 'mic', actif: this.r.mainsLibres, action: () => this.basculer() },
      { categorie: 'Voix', libelle: 'Voix : parler maintenant', detail: 'sans mot d’éveil (pièce bruyante)', raccourci: 'Ctrl+Maj+Espace', icone: 'mic', action: () => { if (this.ml) { this.taire(); this.ml.parler(); } else this.basculer(true); } },
      { categorie: 'Voix', libelle: 'Voix : lire la dernière réponse', icone: 'volume', action: () => this.lireReponse() },
      { categorie: 'Voix', libelle: 'Voix : se taire', icone: 'volume-x', action: () => this.taire() },
      { categorie: 'Voix', libelle: 'Voix : réglages et modèle vocal…', icone: 'settings', action: () => { this.o.apparence.ouvrirTiroir(); this.o.apparence.allerA('voix'); } },
    ];
  }
}
