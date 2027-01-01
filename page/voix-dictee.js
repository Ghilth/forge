// @ts-check
// Dictée LOCALE (maintenir pour parler) avec le modèle Vosk : même interface que la dictée du navigateur
// (micro.js : disponible, demarrer, arreter ; surTexte(provisoire, definitif)), mais rien ne quitte l'ordinateur.
// Relâcher le bouton FERME le micro (pistes et contexte audio) ; seul le worker garde le modèle chargé deux minutes
// (il met ~2 s à se charger), puis s'arrête aussi.

import { MoteurVoix } from './voix-moteur.js';

const GARDER_MS = 120000;

/**
 * @param {{modele: () => string|null, surTexte: (provisoire: string, definitif: string) => void,
 *   surErreur: (message: string) => void, surNiveau?: (rms: number) => void}} o
 */
export function creerDicteeLocale(o) {
  /** @type {MoteurVoix|null} */ let moteur = null;
  /** @type {Promise<void>|null} */ let pret = null;
  let tenu = false;
  let minuteur = 0;

  function moteurPret() {
    const url = o.modele();
    if (!url) return Promise.reject(new Error('Modèle vocal absent : Personnaliser > Voix'));
    if (pret) return pret;
    moteur = new MoteurVoix({
      modele: url,
      surNiveau: o.surNiveau,
      surErreur: (m) => o.surErreur(`Dictée locale : ${m}`),
      surResultat: (nom, r) => {
        if (nom !== 'dictee') return;
        if (r.partiel !== undefined) { if (tenu) o.surTexte(r.partiel, ''); return; }
        const t = String(r.final?.text ?? '').trim();
        o.surTexte('', t);
      },
    });
    pret = moteur.chargerModele().catch((err) => { moteur = null; pret = null; throw err; });
    return pret;
  }

  function couper() { moteur?.arreter(); moteur = null; pret = null; }

  return {
    disponible: true,
    local: true,
    demarrer() {
      if (tenu) return;
      tenu = true;
      clearTimeout(minuteur);
      moteurPret().then(() => (tenu ? moteur?.ouvrirMicro() : undefined)).then(() => {
        if (!moteur || !tenu) return; // relâché pendant le chargement : rien n'a été entendu
        moteur.creer('dictee');
        moteur.alimenter(['dictee']);
      }, (err) => { tenu = false; o.surErreur(String(err?.message ?? err)); });
    },
    arreter() {
      if (!tenu) return;
      tenu = false;
      if (moteur?.pret) { moteur.alimenter([]); moteur.finir('dictee'); }
      moteur?.fermerMicro(); // plus de micro ouvert sans indicateur
      clearTimeout(minuteur);
      minuteur = window.setTimeout(couper, GARDER_MS);
    },
    /** Tout arrêter (page quittée, modèle retiré). */
    fermer() { tenu = false; clearTimeout(minuteur); couper(); },
  };
}
