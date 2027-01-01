// Apparence appliquée avant le premier rendu (chargé de façon synchrone dans <head>, après theme.js et les feuilles
// communes) : aucun flash. Fichier à part plutôt qu'un <script> en ligne : la politique CSP de la page n'en autorise aucun.
// La feuille de l'univers affiché se pose juste après ce script (donc avant editeur.css), en bloquant le premier rendu ;
// celle d'un univers demandé dans l'adresse (`?univers=`, captures) aussi, pour qu'il s'affiche d'emblée.
(function () {
  const r = Theme.appliquerAuDemarrage();
  Univers.chargerCss(r.univers, { bloquant: true });
  let demande = null;
  try { demande = new URLSearchParams(location.search).get('univers'); } catch { /* rien */ }
  if (demande && Univers.get(demande)) Univers.chargerCss(demande, { bloquant: true });
})();
