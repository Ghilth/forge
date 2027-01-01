// Univers « Jardin zen » : quelques pétales qui dérivent très lentement (décor), une feuille d'érable qui tombe à la
// célébration. Dessins originaux. Interface : docs/univers.md.

let arreter = null;

/** Feuille d'érable à sept pointes, centrée sur (0, 0), de rayon r. */
export function feuilleErable(g, r) {
  const pts = 7, ext = [1, 0.78, 0.92, 0.6, 0.92, 0.78, 1];
  g.beginPath();
  for (let i = 0; i <= pts * 2; i++) {
    const a = -Math.PI / 2 + ((i - pts) / (pts * 2)) * Math.PI * 1.7;
    const k = i % 2 === 0 ? ext[(i / 2) % pts] : 0.42;
    const x = Math.cos(a) * r * k, y = Math.sin(a) * r * k;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.closePath();
  g.fill();
  g.beginPath(); g.moveTo(0, r * 0.2); g.lineTo(0, r * 0.95); g.stroke(); // pétiole
}

/** Position d'une chose qui tombe en se balançant (pure, testée) : t en secondes. */
export function chute(t, { x0 = 0, y0 = 0, v = 60, ampl = 30, periode = 2.4 } = {}) {
  const w = (Math.PI * 2) / periode;
  return { x: x0 + Math.sin(t * w) * ampl, y: y0 + v * t, angle: Math.cos(t * w) * 0.6 };
}

/** Une feuille d'érable qui descend devant la célébration (≈ 1,2 s), sur le calque du moteur. */
function feuille(scene, calque) {
  if (!scene || !calque) return;
  const r = scene.getBoundingClientRect();
  const depart = { x0: r.left + r.width * 0.72, y0: r.top - 70, v: 95, ampl: 34, periode: 1.6 };
  calque((g, s) => {
    const p = chute(s, depart);
    const alpha = Math.min(1, s * 4) * Math.max(0, Math.min(1, (1.2 - s) * 3));
    g.translate(p.x, p.y); g.rotate(p.angle + 0.4);
    g.globalAlpha = alpha * 0.9;
    g.fillStyle = '#b8452b'; g.strokeStyle = '#7d2b18'; g.lineWidth = 1.2;
    feuilleErable(g, 17);
  });
}

export default {
  monter(c) {
    if (!c.decorActif()) return;
    const g2 = c.canvas2d();
    let petales = [];
    const nouveau = (haut) => ({
      x: Math.random() * innerWidth, y: haut ? -20 : Math.random() * innerHeight,
      v: 6 + Math.random() * 8, ampl: 18 + Math.random() * 30, periode: 9 + Math.random() * 8,
      ph: Math.random() * 20, r: 3 + Math.random() * 2.5, teinte: Math.random() < 0.5 ? '#d9a7a0' : '#cfb6a2',
    });
    const remplir = () => { petales = Array.from({ length: Math.round(Math.min(9, innerWidth / 200)) }, () => nouveau(false)); };
    remplir();
    arreter = c.boucle((t, dt) => {
      if (c.redimensionne()) remplir();
      const W = innerWidth, H = innerHeight, k = dt / 1000;
      g2.clearRect(0, 0, W, H);
      for (let i = 0; i < petales.length; i++) {
        const p = petales[i];
        p.y += p.v * k;
        if (p.y > H + 20) { petales[i] = nouveau(true); continue; }
        const s = t / 1000 + p.ph;
        const x = p.x + Math.sin((s * Math.PI * 2) / p.periode) * p.ampl + c.souris.cx * 10;
        g2.save();
        g2.translate(x, p.y); g2.rotate(Math.cos((s * Math.PI * 2) / p.periode) * 0.9);
        g2.globalAlpha = 0.45;
        g2.fillStyle = p.teinte;
        g2.beginPath(); g2.ellipse(0, 0, p.r * 1.5, p.r * 0.8, 0, 0, Math.PI * 2); g2.fill();
        g2.restore();
      }
      g2.globalAlpha = 1;
    });
  },
  demonter() { arreter?.(); arreter = null; },
  celebrer(type, info) { feuille(info.scene, info.calque); },
};
