// @ts-check
// Mains libres : relie le moteur local (voix-moteur.js) à l'automate (voix-automate.js) et au détecteur du mot
// d'éveil. Sans DOM : l'interface (voix-ui.js) et le banc d'essai (scripts/banc-voix) s'y branchent par `agir`.

import { MoteurVoix, GRAMMAIRE_EVEIL, GRAMMAIRE_CONTROLE, GRAMMAIRE_COMMANDES } from './voix-moteur.js';
import { AutomateVoix, DetecteurEveil, sansEveil } from './voix-automate.js';
import { analyserIntention } from './voix-intentions.js';

/** Au-delà de ce nombre de mots, une phrase est une dictée : pas de réécoute. */
const MOTS_REECOUTE = 4;

export class MainsLibres {
  /**
   * @param {{modele: string, agir: (a: import('./voix-automate.js').ActionVoix) => void,
   *   univers?: () => {id: string, nom: string}[], niveau?: 'basse'|'normale'|'haute', declencheur?: 'mot'|'raccourci',
   *   lecture?: () => boolean, cache?: () => boolean, surDecision?: (d: import('./voix-automate.js').DecisionEveil & {quand: number}) => void,
   *   surNiveau?: (rms: number) => void, surErreur?: (m: string) => void, journal?: (m: any) => void,
   *   surEveilPendantVoix?: () => void}} o
   * surEveilPendantVoix : « Forge » entendu pendant que FORGE parle : on se tait (sans écouter de commande).
   */
  constructor(o) {
    this.o = o;
    this.detecteur = new DetecteurEveil(o.niveau ?? 'basse');
    /** « mot » : dire « Forge » ; « raccourci » : Ctrl+Maj+Espace puis parler (pièces bruyantes). */
    this.declencheur = o.declencheur ?? 'mot';
    /** un candidat (partiel) attend le résultat final du reconnaisseur d'éveil */
    this.verification = false;
    /** énoncé (du moteur) déjà refusé : on attend le silence suivant */
    this.refuse = null;
    this.automate = new AutomateVoix({ univers: o.univers, agir: (a) => this.#action(a), verifier: (t) => this.#reecouter(t), cache: o.cache });
    this.moteur = new MoteurVoix({
      modele: o.modele,
      // Tant que la voix est là (porte d'énergie ouverte), la commande n'est pas finie, même si le reconnaisseur
      // prend du retard (machine chargée : sans cela, « Forge, lance les tests » était coupé après « lance »).
      surNiveau: (rms) => { o.surNiveau?.(rms); if (this.moteur?.porte.voixMaintenant(rms)) this.automate.voix(); },
      surErreur: o.surErreur,
      surResultat: (nom, r) => this.#resultat(nom, r),
    });
    this.actif = false;
  }

  get etat() { return this.automate.etat; }

  /** Charge le modèle, ouvre le micro, passe en veille. */
  async allumer() {
    if (this.actif) return;
    this.actif = true;
    try {
      await this.moteur.demarrer();
    } catch (err) { this.actif = false; throw err; }
    if (!this.actif) { this.moteur.arreter(); return; }
    this.moteur.creer('eveil', GRAMMAIRE_EVEIL, { mots: true });
    this.moteur.creer('libre');
    this.moteur.creer('controle', GRAMMAIRE_CONTROLE);
    this.automate.allumer();
    this.#ecouterEveil();
  }

  /** Coupe le micro et le worker (rien ne tourne plus). */
  eteindre() {
    this.actif = false;
    this.automate.eteindre();
    this.moteur.arreter();
  }

  /** @param {'basse'|'normale'|'haute'} niveau */
  regler(niveau) { this.detecteur.regler(niveau); }
  /** @param {'mot'|'raccourci'} d */
  mode(d) {
    if (d === this.declencheur) return;
    this.declencheur = d;
    if (this.actif && this.automate.etat === 'veille') this.#ecouterEveil();
  }
  /** Raccourci clavier : écoute tout de suite, sans mot d'éveil. @returns {boolean} */
  parler() { return this.actif && this.automate.eveil(true); }
  /** Au repos : le reconnaisseur d'éveil n'écoute qu'en mode « mot ». */
  #ecouterEveil() { this.verification = false; this.moteur.alimenter(this.declencheur === 'mot' ? ['eveil'] : []); }
  /** FORGE parle (anti-écho). @param {boolean} oui */
  tts(oui) { this.automate.tts(oui); }

  /** @param {import('./voix-automate.js').ActionVoix} a */
  #action(a) {
    if (a.type === 'etat') {
      // Chaque reconnaisseur est créé (neuf) AVANT d'en avoir besoin : sa création ne retarde pas la réponse.
      if (a.etat === 'ecoute') { this.moteur.alimenter(['libre'], { preroll: true, capturer: true }); this.moteur.creer('controle', GRAMMAIRE_CONTROLE); }
      else if (a.etat === 'compte') { this.moteur.alimenter(['controle']); this.moteur.creer('libre'); }
      else if (a.etat === 'veille') {
        this.moteur.preroll = [];
        this.moteur.creer('eveil', GRAMMAIRE_EVEIL, { mots: true });
        this.#ecouterEveil();
        this.moteur.creer('libre');
      }
    }
    this.o.agir(a);
  }

  /**
   * Phrase courte non comprise : réécoutée avec la grammaire des commandes. Commande entière (sans mot inconnu)
   * ou null. @param {string} texte
   */
  #reecouter(texte) {
    if (texte.split(/ +/).filter(Boolean).length > MOTS_REECOUTE || !this.moteur.capture) return null;
    const lots = this.moteur.capture;
    this.moteur.alimenter([]); // le worker se consacre à la réécoute
    this.moteur.capture = null;
    return this.moteur.reentendre(GRAMMAIRE_COMMANDES, lots, 2500).then((t) => {
      this.o.journal?.({ nom: 'reecoute', final: { text: t ?? '' } });
      if (!t || t.includes('[unk]')) return null;
      const i = analyserIntention(sansEveil(t), { univers: this.o.univers?.() ?? [] });
      // Jamais d'approbation par la réécoute : elle force une phrase dans la liste des commandes (refuser, oui).
      return i.type === 'dictee' || i.type === 'vide' || i.type === 'autoriser' ? null : i;
    });
  }

  /** @param {string} nom @param {{partiel?: string, final?: any}} r */
  #resultat(nom, r) {
    this.o.journal?.({ nom, ...r });
    const a = this.automate;
    if (nom === 'eveil' && a.etat === 'veille' && this.declencheur === 'mot') {
      const n = { ...this.moteur.enonce, lecture: a.parle || !!this.o.lecture?.() };
      if (r.partiel !== undefined) {
        // Candidat : « forge » en tête d'un énoncé assez fort. On demande tout de suite le résultat final (mots et
        // confiances) au lieu d'attendre la fin de la phrase ; c'est lui qui décide.
        if (!this.verification && this.moteur.enonce !== this.refuse && this.detecteur.candidat(r.partiel, n)) { this.verification = true; this.moteur.finir('eveil'); }
        return;
      }
      this.verification = false;
      const d = this.detecteur.final(r.final ?? {}, n);
      // Refusé : plus de candidat avant le prochain silence (la suite de la phrase n'est pas un début d'énoncé).
      if (!d.ok) this.refuse = this.moteur.enonce;
      if (!d.ok && !DetecteurEveil.contient(d.texte)) return; // rien qui ressemble à « forge » : pas de trace
      if (d.ok && a.parle) { this.o.surDecision?.({ ...d, ok: false, raison: 'FORGE parlait : il se tait', quand: Date.now() }); this.o.surEveilPendantVoix?.(); return; }
      if (d.ok && a.echo) { this.o.surDecision?.({ ...d, ok: false, raison: 'garde anti-écho (FORGE vient de parler ou de répondre)', quand: Date.now() }); return; }
      this.o.surDecision?.({ ...d, quand: Date.now() });
      if (d.ok) a.eveil();
    } else if (nom === 'libre' && a.etat === 'ecoute') {
      if (r.partiel !== undefined) a.partiel(r.partiel); else a.final(String(r.final?.text ?? ''));
    } else if (nom === 'controle' && a.etat === 'compte') {
      const t = r.partiel ?? String(r.final?.text ?? '');
      if (t) a.controle(t, { final: r.partiel === undefined });
    }
  }
}
