// @ts-check
// Réglages d'autorisation et règles « Toujours pour ce projet », gardés dans `config.json` (`autorisations`,
// `reglesProjets[<projet normalisé>]`), écrits sous verrou (config.js).
// Une règle ne se crée QUE par la réponse à une carte (choix `projet`), jamais par une requête libre.

import path from 'node:path';
import { lookup } from 'node:dns/promises';
import { lireConfig, modifierConfig } from './config.js';
import { classer, motifRegle, scriptDeTest, hoteWeb, adresseLocale, OUTILS_COMMANDE } from './classement.js';

/** @typedef {{outil: string, motif: string, creeLe: string}} Regle */
/**
 * @typedef {{lectureSansDemander: boolean, testsSansDemander: boolean, rechercheSansDemander: boolean,
 *   pagesWebSansDemander: boolean}} Reglages
 */
/** @typedef {'lecture'|'tests'|'recherche'|'web'|'regle-projet'} RaisonAuto */

/**
 * Par défaut (décisions de l'utilisateur, 30/12/2026) : lecture, tests et recherche sans demander ; pages web
 * (WebFetch) par une carte — une page peut porter des instructions, l'adresse peut emporter des données.
 */
export const REGLAGES_DEFAUT = Object.freeze({ lectureSansDemander: true, testsSansDemander: true, rechercheSansDemander: true, pagesWebSansDemander: false });
const CLES = /** @type {(keyof Reglages)[]} */ (Object.keys(REGLAGES_DEFAUT));
export const REGLES_MAX = 300;
/** Catégorie du classement → réglage qui la laisse passer sans carte. */
const REGLAGE_DE = /** @type {Record<string, keyof Reglages>} */ ({ lecture: 'lectureSansDemander', tests: 'testsSansDemander', recherche: 'rechercheSansDemander', web: 'pagesWebSansDemander' });
const DNS_DELAI = 2000;

/** Clé d'un projet : chemin résolu, sans barre finale, en minuscules. @param {string} projet */
export function cleProjet(projet) {
  return path.win32.resolve(projet).replace(/[\\/]+$/, '').toLowerCase();
}

/** @param {any} c @returns {Reglages} */
function reglagesDe(c) {
  const a = c?.autorisations && typeof c.autorisations === 'object' ? c.autorisations : {};
  /** @type {any} */ const r = {};
  for (const k of CLES) {
    // `commandesSures` (première version du 30/12/2026) valait pour la lecture et les tests.
    const ancien = (k === 'lectureSansDemander' || k === 'testsSansDemander') ? a.commandesSures : undefined;
    r[k] = typeof a[k] === 'boolean' ? a[k] : typeof ancien === 'boolean' ? ancien : REGLAGES_DEFAUT[k];
  }
  return r;
}

/** @param {any} c @param {string} projet @returns {Regle[]} */
function reglesDe(c, projet) {
  const l = c?.reglesProjets && typeof c.reglesProjets === 'object' ? c.reglesProjets[cleProjet(projet)] : null;
  return Array.isArray(l) ? l.filter((r) => r && typeof r.outil === 'string' && typeof r.motif === 'string') : [];
}

/** @returns {Promise<Reglages>} */
export async function lireReglages() {
  return reglagesDe(await lireConfig());
}

/** Change les réglages (booléens connus seulement). @param {any} partiel @returns {Promise<Reglages>} */
export async function changerReglages(partiel) {
  const c = await modifierConfig((conf) => {
    const actuels = reglagesDe(conf);
    for (const k of CLES) if (typeof partiel?.[k] === 'boolean') actuels[k] = partiel[k];
    const { commandesSures: _ancien, webSansDemander: _ancienWeb, ...reste } = conf.autorisations ?? {};
    return { ...conf, autorisations: { ...reste, ...actuels } };
  });
  return reglagesDe(c);
}

/** @param {string} projet @returns {Promise<Regle[]>} */
export async function listerRegles(projet) {
  return reglesDe(await lireConfig(), projet);
}

/** @param {string} projet @param {(l: Regle[]) => Regle[]} fn @returns {Promise<Regle[]>} */
async function modifierRegles(projet, fn) {
  const cle = cleProjet(projet);
  const c = await modifierConfig((conf) => {
    const toutes = conf.reglesProjets && typeof conf.reglesProjets === 'object' && !Array.isArray(conf.reglesProjets) ? { ...conf.reglesProjets } : {};
    const l = fn(reglesDe(conf, projet));
    if (l.length) toutes[cle] = l; else delete toutes[cle];
    return { ...conf, reglesProjets: toutes };
  });
  return reglesDe(c, projet);
}

/** @param {string} projet @param {string} outil @param {string} motif */
export function ajouterRegle(projet, outil, motif) {
  return modifierRegles(projet, (l) => (l.some((r) => r.outil === outil && r.motif === motif) || l.length >= REGLES_MAX
    ? l : [...l, { outil, motif, creeLe: new Date().toISOString() }]));
}

/** @param {string} projet @param {string} outil @param {string} motif */
export function retirerRegle(projet, outil, motif) {
  return modifierRegles(projet, (l) => l.filter((r) => !(r.outil === outil && r.motif === motif)));
}

/** @param {string} projet */
export function toutRetirer(projet) {
  return modifierRegles(projet, () => []);
}

/**
 * L'hôte se résout-il (même en partie) vers la machine ou le réseau local ? Introuvable ou trop lent : on ne sait
 * pas → oui (la carte demandera). Limite connue : la résolution peut changer entre ce contrôle et la lecture.
 * @param {string} hote @param {(h: string) => Promise<{address: string}[]>} resoudre
 */
async function resoutEnLocal(hote, resoudre) {
  try {
    const adresses = await Promise.race([resoudre(hote), new Promise((_, ko) => setTimeout(() => ko(new Error('délai')), DNS_DELAI))]);
    return !Array.isArray(adresses) || !adresses.length || adresses.some((a) => adresseLocale(a.address));
  } catch { return true; }
}

/** Note de la carte quand un fichier qui décide des tests a changé. @param {Set<string>} f */
const noteScripts = (f) => `Le script de test a changé dans cette conversation (${[...f].slice(0, 3).join(', ')}${f.size > 3 ? '…' : ''}) : relisez avant de lancer.`;

/**
 * Politique d'un projet, branchée sur `Autorisations` : `examiner` classe la demande et dit si elle passe sans carte
 * (`auto`, avec l'entrée à exécuter `updatedInput`) ; `memoriser` crée la règle du projet ; `noterEvenement` suit
 * les fichiers modifiés dans la conversation (sans carte : lecture et modification du projet sont pré-autorisées).
 * @param {string} projet @param {{resoudre?: (h: string) => Promise<{address: string}[]>}} [o]
 */
export function creerPolitique(projet, o = {}) {
  const resoudre = o.resoudre ?? ((/** @type {string} */ h) => lookup(h, { all: true }));
  /** @type {Set<string>} fichiers qui décident des tests ou de la construction, modifiés dans cette conversation */
  const scriptsModifies = new Set();
  return {
    scriptsModifies,
    /** Un événement de Claude : une modification d'un tel fichier est retenue. @param {any} e */
    noterEvenement(e) {
      if (e?.type !== 'outil' || !['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(e.nom)) return;
      const chemin = e.entree?.file_path ?? e.entree?.notebook_path;
      if (typeof chemin === 'string' && scriptDeTest(chemin)) scriptsModifies.add(path.win32.basename(chemin.replace(/\//g, '\\')));
    },
    /** @param {{outil: string, entree: any}} d */
    async examiner(d) {
      const c = classer(d, { projet });
      const sortie = (/** @type {Partial<{niveau: string, memorisable: boolean, auto: RaisonAuto|null, note: string, updatedInput: any}>} */ x) => ({
        niveau: c.niveau, memorisable: c.memorisable, auto: null, ...x,
      });
      if (c.niveau === 'attention') return sortie({});
      // Page web : jamais sans carte si l'hôte mène au réseau local (résolution comprise).
      if (d.outil === 'WebFetch' && c.memorisable) {
        const hote = hoteWeb(d.entree?.url);
        if (!hote || await resoutEnLocal(hote, resoudre)) {
          return sortie({ niveau: 'verifier', memorisable: false, note: 'Cette adresse mène à votre ordinateur ou à votre réseau local.' });
        }
      }
      const conf = await lireConfig();
      const reglages = reglagesDe(conf);
      const commande = OUTILS_COMMANDE.has(d.outil);
      const scripts = commande && scriptsModifies.size > 0;
      if (c.niveau === 'sur') {
        const permis = c.categories.length > 0 && c.categories.every((k) => k && reglages[REGLAGE_DE[k]]);
        if (permis && c.categories.includes('tests') && scripts) {
          return sortie({ niveau: 'verifier', note: noteScripts(scriptsModifies) });
        }
        if (permis) return sortie({ auto: /** @type {RaisonAuto} */ (c.categorie), updatedInput: c.entreeSure ?? d.entree });
      }
      if (c.memorisable) {
        const motif = motifRegle(d.outil, d.entree, projet);
        if (motif !== null && reglesDe(conf, projet).some((r) => r.outil === d.outil && r.motif === motif)) {
          // Une règle sur une commande (`npm run build`…) ne vaut plus si le script a changé dans la conversation.
          if (scripts) return sortie({ niveau: c.niveau === 'sur' ? 'verifier' : c.niveau, note: noteScripts(scriptsModifies) });
          return sortie({ auto: 'regle-projet', updatedInput: c.entreeSure ?? d.entree });
        }
      }
      return sortie({});
    },
    /** @param {{outil: string, entree: any}} d @returns {Promise<boolean>} */
    async memoriser(d) {
      const c = classer(d, { projet }); // reclassée : jamais pour une action irréversible ni un hôte local
      if (c.niveau === 'attention' || !c.memorisable) return false;
      const motif = motifRegle(d.outil, d.entree, projet);
      if (motif === null) return false;
      await ajouterRegle(projet, d.outil, motif);
      return true;
    },
  };
}
