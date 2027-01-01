// Univers « Hologramme HUD » : particules qui montent lentement (canvas), balayage très pâle, grille en parallaxe.
// Interface des effets d'un paquet : docs/univers.md (monter, demonter, celebrer, etat).

let arreter = null;
let ctx = null;

export default {
  monter(c) {
    ctx = c;
    if (!c.decorActif()) return;
    const g2 = c.canvas2d();
    let parts = [];
    const remplir = () => {
      const n = Math.round(Math.min(90, (innerWidth * innerHeight) / 18000));
      parts = Array.from({ length: n }, () => ({ x: Math.random() * innerWidth, y: Math.random() * innerHeight, z: 0.25 + Math.random() * 0.75, v: 4 + Math.random() * 10, ph: Math.random() * 6.28 }));
    };
    remplir();
    const grille = c.fond.querySelector('.fond-grille');
    arreter = c.boucle((t, dt) => {
      const W = innerWidth, H = innerHeight, s = c.souris, lueur = c.couleur('--glow') || '#38d6ff';
      if (parts.length === 0 || c.redimensionne()) remplir();
      for (const p of parts) { p.y -= p.v * p.z * dt / 1000; if (p.y < -4) { p.y = H + 4; p.x = Math.random() * W; } }
      g2.clearRect(0, 0, W, H);
      g2.fillStyle = lueur;
      for (const p of parts) {
        g2.globalAlpha = (0.10 + 0.32 * p.z) * (0.55 + 0.45 * Math.sin(t * 0.0006 + p.ph)); // scintillement lent (< 0,2 Hz)
        const taille = 0.6 + 1.5 * p.z;
        g2.fillRect(p.x + s.cx * 14 * p.z, p.y + s.cy * 10 * p.z, taille, taille);
      }
      // balayage horizontal très lent et très pâle
      const yb = ((t / 14000) % 1) * (H + 240) - 120;
      const grad = g2.createLinearGradient(0, yb - 120, 0, yb + 120);
      grad.addColorStop(0, 'transparent'); grad.addColorStop(0.5, lueur); grad.addColorStop(1, 'transparent');
      g2.globalAlpha = 0.035; g2.fillStyle = grad; g2.fillRect(0, yb - 120, W, 240);
      g2.globalAlpha = 1;
      if (grille) grille.style.transform = `translate3d(${s.cx * -8}px, ${s.cy * -6}px, 0)`;
    });
  },
  demonter() {
    arreter?.(); arreter = null;
    const grille = ctx?.fond.querySelector('.fond-grille');
    if (grille) grille.style.transform = '';
    ctx = null;
  },
};
