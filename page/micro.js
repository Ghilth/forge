// @ts-check
// Dictée vocale. Interface de moteur : le moteur actuel est celui du navigateur (Web Speech) ;
// un moteur local (Whisper) pourra la remplacer plus tard sans toucher à app.js.
// Aucun accès au DOM ici : le module reste importable dans Node pour les tests.

/**
 * @typedef {Object} OptionsDictee
 * @property {string} lang
 * @property {(provisoire: string, definitif: string) => void} surTexte provisoire = texte en cours de reconnaissance ; definitif = nouveau morceau confirmé ('' s'il n'y en a pas)
 * @property {(message: string) => void} surErreur
 */

export const MSG_INDISPONIBLE = 'Dictée indisponible dans ce navigateur : ouvrez FORGE dans Edge ou Chrome, ou utilisez Win + H';
export const MSG_MICRO_REFUSE = "Autorisez le micro pour cette page (icône à gauche de l'adresse)";
export const MSG_RESEAU = 'Dictée indisponible : pas de connexion Internet (la dictée du navigateur passe par Internet)';

/**
 * Ajoute un morceau dicté à un texte, avec une espace de séparation si besoin.
 * @param {string} base @param {string} ajout
 */
export function ajouterDicte(base, ajout) {
  const morceau = ajout.trim();
  if (!morceau) return base;
  if (!base || /\s$/.test(base)) return base + morceau;
  return `${base} ${morceau}`;
}

/** @param {string} code */
export function messageErreur(code) {
  if (code === 'not-allowed' || code === 'service-not-allowed') return MSG_MICRO_REFUSE;
  if (code === 'network') return MSG_RESEAU;
  if (code === 'no-speech' || code === 'aborted') return '';
  return `Dictée : erreur ${code}`;
}

/** @param {OptionsDictee & {Moteur?: any}} options Moteur : injectable pour les tests */
export function creerDictee({ lang, surTexte, surErreur, Moteur: MoteurFourni }) {
  const Moteur = MoteurFourni || /** @type {any} */ (globalThis).SpeechRecognition || /** @type {any} */ (globalThis).webkitSpeechRecognition;
  if (!Moteur) return { disponible: false, demarrer() {}, arreter() {} };

  /** @type {any} instance courante ; les évènements des autres sont ignorés */
  let reco = null;
  let tenu = false; // l'utilisateur maintient le bouton ou la touche

  function lancer() {
    const moi = new Moteur();
    moi.lang = lang;
    moi.continuous = true;
    moi.interimResults = true;
    moi.onresult = (/** @type {any} */ e) => {
      if (reco !== moi) return;
      let provisoire = '';
      let definitif = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const texte = e.results[i][0].transcript;
        if (e.results[i].isFinal) definitif += texte; else provisoire += texte;
      }
      surTexte(provisoire, definitif);
    };
    moi.onerror = (/** @type {any} */ e) => {
      if (reco !== moi) return;
      const message = messageErreur(String(e.error));
      if (message) { tenu = false; surErreur(message); }
    };
    moi.onend = () => {
      if (reco !== moi) return; // instance périmée
      reco = null;
      if (tenu) {
        try { lancer(); return; } catch { tenu = false; surErreur('Dictée : impossible de redémarrer'); }
      }
      surTexte('', ''); // efface le provisoire restant
    };
    reco = moi;
    try { moi.start(); } catch (err) { reco = null; throw err; }
  }

  return {
    disponible: true,
    demarrer() {
      if (tenu) return;
      tenu = true;
      try { lancer(); } catch { tenu = false; surErreur('Dictée : impossible de démarrer'); }
    },
    arreter() {
      tenu = false;
      if (reco) { try { reco.stop(); } catch { /* déjà arrêtée */ } }
    },
  };
}
