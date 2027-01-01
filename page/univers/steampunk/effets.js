// Univers « Steampunk » : grands engrenages de laiton à peine visibles dans les coins, qui ne tournent (lentement)
// que pendant que Claude travaille ; célébration : bouffées de vapeur. Dessins originaux. Interface : docs/univers.md.

let arreter = null;
let occupe = false;

/** Contour d'un engrenage de `n` dents (rayon extérieur R, pied r), centré sur (0, 0). */
export function engrenage(g, n, R, r) {
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, s = Math.PI / n;
    const pts = [[a - s * 0.55, r], [a - s * 0.35, R], [a + s * 0.35, R], [a + s * 0.55, r], [a + s * 1.45, r]];
    pts.forEach(([t, rr], k) => { const x = Math.cos(t) * rr, y = Math.sin(t) * rr; if (i === 0 && k === 0) g.moveTo(x, y); else g.lineTo(x, y); });
  }
  g.closePath();
  g.moveTo(r * 0.35, 0); g.arc(0, 0, r * 0.35, 0, Math.PI * 2);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.moveTo(Math.cos(a) * r * 0.35, Math.sin(a) * r * 0.35); g.lineTo(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85); }
}

/** Vitesse angulaire d'un engrenage entraîné : inverse et proportionnelle au rapport des dents (pure, testée). */
export function entraine(vitesse, dentsMeneur, dentsMene) { return -vitesse * (dentsMeneur / dentsMene); }

/** Bouffées de vapeur qui montent et s'étalent au-dessus de la célébration (≈ 1,2 s), sur le calque du moteur. */
function vapeur(scene, calque) {
  if (!scene || !calque) return;
  const r = scene.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + 30;
  const bouffees = Array.from({ length: 14 }, (_, i) => ({ x: cx + (i % 2 ? 1 : -1) * (30 + Math.random() * 90), y: cy + Math.random() * 30, vx: (Math.random() - 0.5) * 50, vy: -60 - Math.random() * 70, r: 14 + Math.random() * 16, retard: Math.random() * 0.25 }));
  calque((g, s) => {
    for (const b of bouffees) {
      const u = Math.max(0, s - b.retard);
      if (!u) continue;
      const a = Math.min(1, u * 5) * Math.max(0, 1 - u / 0.95) * 0.32;
      const rr = b.r * (1 + u * 1.6);
      const x = b.x + b.vx * u, y = b.y + b.vy * u;
      const grad = g.createRadialGradient(x, y, 0, x, y, rr);
      grad.addColorStop(0, `rgba(245, 235, 220, ${a})`); grad.addColorStop(1, 'rgba(245, 235, 220, 0)');
      g.fillStyle = grad;
      g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill();
    }
  });
}

export default {
  monter(c) {
    if (!c.decorActif()) return;
    const g2 = c.canvas2d();
    let angle = 0, vitesse = 0;
    // Deux trains d'engrenages : en bas à gauche et en haut à droite (rayons en px, dents)
    const trains = () => [
      { x: 40, y: innerHeight - 30, n: 24, R: 150, r: 132, couleur: '217, 164, 65' },
      { x: 40 + 150 + 88, y: innerHeight - 160, n: 14, R: 94, r: 80, couleur: '196, 106, 60', mene: 24 },
      { x: innerWidth - 20, y: 40, n: 20, R: 120, r: 104, couleur: '217, 164, 65' },
    ];
    let roues = trains();
    arreter = c.boucle((t, dt) => {
      if (c.redimensionne()) roues = trains();
      // La machine démarre et s'arrête en douceur
      const cible = occupe ? 0.12 : 0; // radians par seconde : un tour en ~50 s
      vitesse += (cible - vitesse) * Math.min(1, dt / 1500);
      angle += vitesse * (dt / 1000);
      g2.clearRect(0, 0, innerWidth, innerHeight);
      g2.lineWidth = 2;
      for (const w of roues) {
        const a = w.mene ? entraine(angle, w.mene, w.n) + Math.PI / w.n : angle;
        g2.save();
        g2.translate(w.x, w.y); g2.rotate(a);
        g2.strokeStyle = `rgba(${w.couleur}, ${0.1 + vitesse * 0.5})`;
        g2.fillStyle = `rgba(${w.couleur}, 0.035)`;
        engrenage(g2, w.n, w.R, w.r);
        g2.fill('evenodd'); g2.stroke();
        g2.restore();
      }
    });
  },
  demonter() { arreter?.(); arreter = null; },
  etat(e) { occupe = e === 'occupe'; },
  celebrer(type, info) { vapeur(info.scene, info.calque); },
};
