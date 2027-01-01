// @ts-check
// Alertes Windows : notifications du navigateur quand la fenêtre FORGE n'est pas au premier plan (autorisation
// demandée, tour terminé, erreur), et pastille « ● » dans le titre tant qu'une réponse est attendue.
// Coupées par défaut : la permission n'est demandée qu'au clic sur « Activer les notifications » (Personnaliser).
// Jamais de secret dans une notification (elle reste dans le centre de notifications et sur l'écran de
// verrouillage) : le type d'outil et le niveau de risque, un résumé chiffré — ni commande, ni chemin, ni message.
// La notification épinglée « attend votre accord » est fermée dès que la demande n'attend plus (réponse ici ou
// dans le mini-HUD, clôture par le serveur, changement de conversation).

import { decisionNotification, titreFenetre } from './mini-hud-logique.js';

const ICONE = '/icones/forge-128.png';

/** L'API Notification existe-t-elle ? */
export function notificationsDisponibles() {
  return typeof globalThis.Notification === 'function';
}

export class Alertes {
  /**
   * @param {{
   *   voulues: () => boolean,
   *   conversation: () => string|null,
   *   etat: () => import('./mini-hud-logique.js').EtatForge,
   *   arrete: () => boolean,
   *   miniHudOuvert?: () => boolean,
   *   bus: EventTarget,
   * }} o
   */
  constructor(o) {
    this.o = o;
    /** @type {number|null} */ this.dernierTourNotifie = null;
    /** @type {Set<Notification>} */ this.ouvertes = new Set();
    /** @type {Map<string, Notification>} demandes d'accord épinglées, par étiquette de conversation */ this.demandes = new Map();
    const surFocus = () => {
      // De retour dans FORGE : les notifications affichées n'ont plus d'objet.
      if (document.hasFocus() && !document.hidden) for (const n of this.ouvertes) n.close();
      this.majTitre();
    };
    addEventListener('focus', surFocus);
    addEventListener('blur', () => this.majTitre());
    document.addEventListener('visibilitychange', surFocus);
    o.bus.addEventListener('etat', () => {
      if (this.o.etat() !== 'attente') this.fermerDemandes();
      this.majTitre();
    });
  }

  get permises() { return notificationsDisponibles() && Notification.permission === 'granted'; }

  /** La fenêtre FORGE n'est pas au premier plan. */
  get cache() { return document.hidden || !document.hasFocus(); }

  /**
   * Demande la permission (à appeler depuis un clic). @returns {Promise<boolean>} accordée
   */
  async demanderPermission() {
    if (!notificationsDisponibles()) return false;
    if (Notification.permission === 'granted') return true;
    if (Notification.permission === 'denied') return false;
    try { return (await Notification.requestPermission()) === 'granted'; } catch { return false; }
  }

  /** @param {import('./mini-hud-logique.js').EvenementAlerte} evt */
  signaler(evt) {
    const d = decisionNotification(evt, {
      actif: this.o.voulues() && this.permises,
      cache: this.cache,
      conversation: this.o.conversation(),
      dernierTourNotifie: this.dernierTourNotifie,
      miniHudOuvert: this.o.miniHudOuvert?.() ?? false,
    });
    if (!d) return;
    if (d.tour !== null) this.dernierTourNotifie = d.tour;
    let n;
    try {
      n = new Notification(d.titre, {
        body: d.corps, tag: d.tag, icon: ICONE, requireInteraction: d.exigeInteraction,
        // @ts-ignore — renotify : la nouvelle demande refait signe même si elle remplace l'ancienne
        renotify: true, silent: false, lang: 'fr',
      });
    } catch { return; } // refusée par le système : on reste silencieux
    this.ouvertes.add(n);
    if (d.demande) { this.demandes.get(d.tag)?.close(); this.demandes.set(d.tag, n); }
    n.addEventListener('close', () => { this.ouvertes.delete(n); if (this.demandes.get(d.tag) === n) this.demandes.delete(d.tag); });
    n.addEventListener('click', () => { window.focus(); n.close(); });
  }

  /** Ferme les notifications « attend votre accord » encore affichées. */
  fermerDemandes() {
    for (const n of this.demandes.values()) n.close();
    this.demandes.clear();
  }

  majTitre() {
    const titre = titreFenetre({ etat: this.o.etat(), focus: document.hasFocus() && !document.hidden, arrete: this.o.arrete() });
    if (document.title !== titre) document.title = titre;
  }
}
