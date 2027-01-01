// @ts-check
// Arrêt de FORGE quand sa fenêtre se ferme : plus aucune page connectée (WebSocket) depuis 20 s (le temps d'un
// rechargement), ou 60 s si Claude est en plein tour. Dans ce dernier cas le tour est arrêté avec le reste : sans
// page, Claude ne peut de toute façon plus demander d'autorisation.

export const DELAI_SANS_PAGE_MS = 20_000;
export const DELAI_TOUR_EN_COURS_MS = 60_000;

export class ArretAuto {
  /**
   * @param {{
   *   arreter: () => void, occupe?: () => boolean,
   *   delai?: number, delaiOccupe?: number,
   *   horloge?: {setTimeout: typeof setTimeout, clearTimeout: typeof clearTimeout, maintenant: () => number},
   * }} o
   */
  constructor(o) {
    this.arreter = o.arreter;
    this.occupe = o.occupe ?? (() => false);
    this.delai = o.delai ?? DELAI_SANS_PAGE_MS;
    this.delaiOccupe = Math.max(o.delaiOccupe ?? DELAI_TOUR_EN_COURS_MS, this.delai);
    this.horloge = o.horloge ?? { setTimeout, clearTimeout, maintenant: Date.now };
    this.clients = 0;
    /** @type {any} */
    this.minuterie = null;
    this.depuis = 0;
    this.fini = false;
    this.#armer(); // au lancement, aucune page encore : même délai pour laisser la fenêtre s'ouvrir
  }

  connexion() {
    this.clients++;
    this.#desarmer();
  }

  deconnexion() {
    this.clients = Math.max(0, this.clients - 1);
    if (this.clients === 0) this.#armer();
  }

  /** Plus rien à surveiller (arrêt demandé par ailleurs). */
  annuler() {
    this.fini = true;
    this.#desarmer();
  }

  #armer() {
    if (this.fini) return;
    this.#desarmer();
    this.depuis = this.horloge.maintenant();
    this.#attendre(this.delai);
  }

  /** @param {number} ms */
  #attendre(ms) {
    this.minuterie = this.horloge.setTimeout(() => this.#echeance(), ms);
    this.minuterie?.unref?.();
  }

  #echeance() {
    this.minuterie = null;
    if (this.fini || this.clients > 0) return;
    const ecoule = this.horloge.maintenant() - this.depuis;
    if (this.occupe() && ecoule < this.delaiOccupe) { this.#attendre(this.delaiOccupe - ecoule); return; }
    this.fini = true;
    this.arreter();
  }

  #desarmer() {
    if (this.minuterie) this.horloge.clearTimeout(this.minuterie);
    this.minuterie = null;
  }
}
