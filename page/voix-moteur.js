// @ts-check
// Moteur de la voix LOCALE : micro (getUserMedia) → AudioWorklet (voix-capture.js, 16 kHz) → worker Vosk
// (vendor/vosk/vosk-worker.js, WASM) qui reconnaît avec le modèle français servi par FORGE. Rien ne part sur
// Internet. Plusieurs reconnaisseurs partagent le même modèle : « eveil » (grammaire : le mot d'éveil seulement,
// peu de fausses alertes), « libre » (la commande), « controle » (annule / modifie / envoie), « dictee ».
// Au repos, un filtre d'énergie n'envoie au worker que les passages où quelqu'un parle (CPU presque nul).

export const ECHANTILLONNAGE = 16000;
/** Mots possibles en veille : tout le reste devient « [unk] ». */
// Mots LEURRES : proches de « forge » à l'oreille, ou très courants : ils attirent ce qui n'est pas le mot d'éveil
// (banc d'essai : « Il faudra relancer… » était entendu « eh forge » ; essai réel : réveils à tout moment).
export const LEURRES_EVEIL = [
  // proches de « forge » à l'oreille
  'forges', 'forger', 'forgeron', 'fort', 'forte', 'force', 'forcé', 'port', 'porte', 'porc', 'gorge', 'orge',
  'forme', 'ferme', 'for', 'fore', 'faut', 'il faut', 'faudra', 'il faudra', 'georges', 'orgue', 'sorte', 'corps',
  'charge', 'large', 'fourche', 'loge', 'forum',
  // mots courants (une phrase ordinaire va là plutôt que sur « forge »)
  'alors', 'bon', 'bonjour', 'merci', 'oui', 'non', 'donc', 'voilà', 'comme', 'pour', 'avec', 'mais', 'est', 'et',
  'je', 'tu', 'il', 'elle', 'on', 'nous', 'vous', 'ils', 'le', 'la', 'les', 'un', 'une', 'des', 'de', 'du', 'que',
  'qui', 'quoi', 'ça', 'ce', 'faire', 'fait', 'va', 'vas', 'aller', 'demain', "aujourd'hui", 'maintenant',
];
export const GRAMMAIRE_EVEIL = ['forge', 'hé forge', 'eh forge', 'ok forge', 'okay forge', ...LEURRES_EVEIL, '[unk]'];
export const GRAMMAIRE_CONTROLE = ['forge', 'annule', 'annuler', 'stop', 'arrête', 'non', 'modifie', 'modifier', 'attends',
  'corrige', 'envoie', 'envoyer', 'vas-y', "c'est bon", 'laisse tomber', '[unk]'];
/** Commandes courtes reconnues par grammaire pendant l'écoute (plus sûr que le reconnaisseur libre pour elles). */
export const GRAMMAIRE_COMMANDES = ['forge', 'hé forge', 'ok forge', 'arrête', 'stop', 'nouvelle conversation',
  'ouvre hologramme', 'hologramme', 'mini hud', 'musique', 'pause', 'suivante', 'morceau suivant', 'lis la réponse',
  'répète', 'lis la demande', 'autorise une fois', 'autorise', 'refuse', 'non', 'arrête la musique',
  "arrête d'écouter", '[unk]'];
const PREROLL_MS = 1200;
/** Morceaux de 100 ms regroupés par 3 avant le worker : trois fois moins de résultats partiels à calculer. */
const LOT = 3;
const GARDE_PAROLE_MS = 700;

/**
 * Filtre d'énergie (repos) : seuil = plancher de bruit × 3 (au moins 0,004), plancher suivi lentement.
 * Pur : testable sans navigateur.
 */
export class PorteParole {
  constructor() { this.plancher = 0.002; this.ouverte = false; this.derniere = -Infinity; }
  /** @param {number} rms @param {number} t ms @returns {boolean} quelqu'un parle (ou vient de parler) */
  niveau(rms, t) {
    if (rms < this.plancher) this.plancher = this.plancher * 0.9 + rms * 0.1;
    else this.plancher = Math.min(0.05, this.plancher * 1.002 + 0.000002);
    if (rms > Math.max(0.004, this.plancher * 3)) this.derniere = t;
    this.ouverte = t - this.derniere < GARDE_PAROLE_MS;
    return this.ouverte;
  }
  /** Voix dans CE morceau (sans la garde de 700 ms) : pour prolonger l'écoute d'une commande. @param {number} rms */
  voixMaintenant(rms) { return rms > Math.max(0.004, this.plancher * 3); }
}

export class MoteurVoix {
  /**
   * @param {{modele: string, surResultat: (nom: string, r: {partiel?: string, final?: any}) => void,
   *   surNiveau?: (rms: number) => void, surErreur?: (message: string) => void, echelle?: number}} o
   * echelle : facteur des échantillons (Kaldi attend l'échelle 16 bits).
   */
  constructor(o) {
    this.o = o;
    this.echelle = o.echelle ?? 32768;
    /** @type {Worker|null} */ this.worker = null;
    /** @type {AudioContext|null} */ this.ctx = null;
    /** @type {MediaStream|null} */ this.flux = null;
    /** @type {AudioWorkletNode|null} */ this.noeud = null;
    /** @type {Map<string, string>} nom → identifiant du reconnaisseur actuel (les résultats d'un ancien sont ignorés) */ this.ids = new Map();
    this.compteur = 0;
    /** @type {Float32Array[]} morceaux en attente du lot */ this.attente = [];
    /** @type {Float32Array[]|null} son de la commande en cours (pour une réécoute) */ this.capture = null;
    /** @type {any} réécoute en cours */ this.verif = null;
    this.rmsLot = 0;
    /** @type {Set<string>} reconnaisseurs alimentés */ this.cibles = new Set();
    /** @type {Float32Array[]} dernière seconde et demie */ this.preroll = [];
    this.porte = new PorteParole();
    this.ouvertAvant = false;
    /** énoncé en cours au repos : niveau le plus fort, bruit de la pièce à son début */
    this.enonce = { pic: 0, plancher: 0.002 };
    this.pret = false;
    /** statistiques (mesures) */ this.stats = { morceaux: 0, envoyes: 0 };
  }

  /** Charge le modèle et ouvre le micro. @returns {Promise<void>} */
  async demarrer() {
    await this.chargerModele();
    await this.ouvrirMicro();
  }

  /** Charge le modèle dans le worker (une fois). @returns {Promise<void>} */
  chargerModele() {
    if (this.chargement) return this.chargement;
    this.chargement = this.#charger().catch((err) => { this.arreter(); throw err; });
    return this.chargement;
  }

  async #charger() {
    const worker = new Worker('/vendor/vosk/vosk-worker.js');
    this.worker = worker;
    const charge = new Promise((ok, ko) => {
      worker.onmessage = (e) => {
        const m = e.data;
        if (!m) return;
        if (m.event === 'load') { if (m.result) ok(undefined); else ko(new Error('Modèle vocal illisible')); return; }
        if (m.event === 'error') { if (!this.pret) ko(new Error(String(m.error))); else this.o.surErreur?.(String(m.error)); return; }
        const nom = typeof m.recognizerId === 'string' ? m.recognizerId.split('#')[0] : '';
        if (!nom || this.ids.get(nom) !== m.recognizerId) return; // reconnaisseur remplacé : son reste est périmé
        if (nom === 'verif') { this.#reponseVerif(m); return; }
        if (m.event === 'partialresult') this.o.surResultat(nom, { partiel: String(m.result?.partial ?? '') });
        else if (m.event === 'result') this.o.surResultat(nom, { final: m.result ?? {} });
      };
      worker.onerror = (e) => { e.preventDefault?.(); ko(new Error('Le moteur vocal n’a pas pu démarrer')); };
    });
    worker.postMessage({ action: 'set', key: 'logLevel', value: -1 });
    worker.postMessage({ action: 'load', modelUrl: this.o.modele });
    await charge;
  }

  /** Ouvre le micro (modèle déjà chargé). @returns {Promise<void>} */
  async ouvrirMicro() {
    if (this.flux || !this.worker) return;
    try {
      const flux = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      if (!this.worker || this.flux) { flux.getTracks().forEach((t) => t.stop()); return; } // arrêté ou déjà ouvert
      this.flux = flux;
      this.ctx = new AudioContext();
      const ctx = this.ctx;
      const reprendre = () => { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); };
      if (ctx.state === 'suspended') {
        const geste = () => { reprendre(); if (ctx.state !== 'suspended' || this.ctx !== ctx) { removeEventListener('pointerdown', geste, true); removeEventListener('keydown', geste, true); } };
        addEventListener('pointerdown', geste, true);
        addEventListener('keydown', geste, true);
      }
      ctx.addEventListener('statechange', () => { if (this.ctx === ctx && ctx.state === 'suspended') reprendre(); });
      await this.ctx.audioWorklet.addModule('/voix-capture.js');
      this.noeud = new AudioWorkletNode(this.ctx, 'capture-forge', { numberOfInputs: 1, numberOfOutputs: 0 });
      this.noeud.port.onmessage = (e) => this.#morceau(e.data.pcm, e.data.rms);
      this.ctx.createMediaStreamSource(flux).connect(this.noeud);
      this.pret = true;
    } catch (err) {
      this.fermerMicro(); // le modèle reste chargé
      throw err;
    }
  }

  /**
   * Ferme le micro et le contexte audio, garde le worker et son modèle chargés (dictée : relâcher le bouton éteint
   * vraiment le micro, la dictée suivante repart sans recharger le modèle).
   */
  fermerMicro() {
    this.pret = false;
    try { this.noeud?.port.postMessage('arret'); } catch { /* fermé */ }
    this.noeud?.disconnect();
    this.noeud = null;
    this.flux?.getTracks().forEach((t) => t.stop());
    this.flux = null;
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.attente = [];
  }

  /** Coupe tout : micro, contexte audio, worker (mémoire du modèle rendue). */
  arreter() {
    this.chargement = null;
    this.pret = false;
    try { this.noeud?.port.postMessage('arret'); } catch { /* fermé */ }
    this.noeud?.disconnect();
    this.noeud = null;
    this.flux?.getTracks().forEach((t) => t.stop());
    this.flux = null;
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.worker?.terminate();
    this.worker = null;
    this.ids.clear();
    this.cibles.clear();
    this.preroll = [];
    this.attente = [];
  }

  /**
   * Crée (ou recrée, remis à zéro) un reconnaisseur. @param {string} nom @param {string[]} [grammaire]
   * @param {{mots?: boolean}} [o] mots : confiance de chaque mot dans les résultats finaux
   */
  creer(nom, grammaire, o = {}) {
    if (!this.worker) return;
    const ancien = this.ids.get(nom);
    if (ancien) this.worker.postMessage({ action: 'remove', recognizerId: ancien });
    const id = `${nom}#${++this.compteur}`;
    this.ids.set(nom, id);
    this.worker.postMessage({ action: 'create', recognizerId: id, sampleRate: ECHANTILLONNAGE, grammar: grammaire ? JSON.stringify(grammaire) : undefined });
    if (o.mots) this.worker.postMessage({ action: 'set', key: 'words', recognizerId: id, value: true });
  }

  /** Reconnaisseurs qui reçoivent le son. `preroll` : leur donne d'abord la seconde et demie passée. @param {string[]} noms @param {{preroll?: boolean}} [o] */
  alimenter(noms, o = {}) {
    this.cibles = new Set(noms.filter((n) => this.ids.has(n)));
    this.capture = o.capturer ? [...this.preroll] : null;
    if (o.preroll) for (const pcm of this.preroll) for (const n of this.cibles) this.#envoyer(n, pcm);
  }

  /**
   * Réécoute un son déjà capté avec une grammaire (phrase courte mal comprise) : texte reconnu, ou null après
   * `delaiMs`. Chaque morceau envoyé reçoit une réponse, puis le résultat final : on les compte.
   * @param {string[]} grammaire @param {Float32Array[]} lots @param {number} [delaiMs] @returns {Promise<string|null>}
   */
  reentendre(grammaire, lots, delaiMs = 3000) {
    if (!this.worker || !lots.length) return Promise.resolve(null);
    this.verif?.ok(null);
    this.creer('verif', grammaire);
    return new Promise((ok) => {
      const v = { ok: (/** @type {string|null} */ t) => { if (this.verif === v) { this.verif = null; clearTimeout(minuteur); ok(t); } }, attendues: lots.length + 1, textes: /** @type {string[]} */ ([]) };
      const minuteur = setTimeout(() => v.ok(null), delaiMs);
      this.verif = v;
      for (const p of lots) this.#envoyer('verif', p);
      this.finir('verif');
    });
  }

  /** @param {any} m */
  #reponseVerif(m) {
    const v = this.verif;
    if (!v) return;
    if (m.event === 'result' && m.result?.text) v.textes.push(String(m.result.text));
    if (m.event === 'error' || --v.attendues <= 0) v.ok(v.textes.join(' ').trim());
  }

  /** Demande le résultat final d'un reconnaisseur (il vide sa mémoire). @param {string} nom */
  finir(nom) { const id = this.ids.get(nom); if (this.worker && id) this.worker.postMessage({ action: 'retrieveFinalResult', recognizerId: id }); }

  /** @param {string} nom @param {Float32Array} pcm */
  #envoyer(nom, pcm) {
    this.stats.envoyes++;
    const copie = pcm.slice(); // l'original reste dans l'avance (preroll) ; la copie est transférée, pas reclonée
    this.worker?.postMessage({ action: 'audioChunk', recognizerId: this.ids.get(nom), data: copie, sampleRate: ECHANTILLONNAGE }, [copie.buffer]);
  }

  /** @param {Float32Array} brut @param {number} rms */
  #morceau(brut, rms) {
    this.stats.morceaux++;
    this.o.surNiveau?.(rms);
    this.attente.push(brut);
    this.rmsLot = Math.max(this.rmsLot, rms);
    if (this.attente.length < LOT) return;
    const pcm = new Float32Array(this.attente.reduce((n, m) => n + m.length, 0));
    let o = 0;
    for (const m of this.attente) { pcm.set(m, o); o += m.length; }
    this.attente = [];
    rms = this.rmsLot;
    this.rmsLot = 0;
    if (this.echelle !== 1) for (let i = 0; i < pcm.length; i++) pcm[i] *= this.echelle;
    this.preroll.push(pcm);
    while (this.preroll.length > PREROLL_MS / (100 * LOT)) this.preroll.shift();
    if (!this.cibles.size) return;
    // Au repos (seulement « eveil ») : rien n'est calculé dans le silence ; à la reprise, 300 ms d'avance.
    const repos = this.cibles.size === 1 && this.cibles.has('eveil');
    if (repos) {
      // Un ÉNONCÉ = une ouverture de la porte (après au moins 700 ms de silence) : à sa fermeture, le reconnaisseur
      // d'éveil rend son résultat final et repart de zéro (sinon « il faudra … forge » s'enchaînait d'une phrase à
      // l'autre). Son niveau le plus fort et le bruit de la pièce mesuré avant lui servent au mot d'éveil.
      const parle = this.porte.niveau(rms, performance.now());
      if (!parle) {
        if (this.ouvertAvant) { this.ouvertAvant = false; this.finir('eveil'); }
        return;
      }
      if (!this.ouvertAvant) {
        this.ouvertAvant = true;
        this.enonce = { pic: 0, plancher: this.porte.plancher };
        for (const p of this.preroll.slice(-2, -1)) this.#envoyer('eveil', p);
      }
      this.enonce.pic = Math.max(this.enonce.pic, rms);
    } else this.porte.niveau(rms, performance.now());
    if (this.capture && this.capture.length < 100) this.capture.push(pcm); // 30 s au plus
    for (const n of this.cibles) this.#envoyer(n, pcm);
  }
}
