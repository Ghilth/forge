// Univers « Afrofuturisme béninois » : motifs géométriques de bronze qui dérivent lentement (losanges à degrés,
// triangles, disques à rayons, bandes de dents de scie). Motifs originaux. Interface : docs/univers.md.

const BRONZE = ['#c48446', '#dc9158', '#f2b544', '#d2603a'];
let arreter = null;

/** Un motif tracé au trait, centré sur (0, 0), de rayon r. */
function motif(g, type, r) {
  g.beginPath();
  if (type === 0) { // losange à degrés
    for (const k of [1, 0.62, 0.28]) { g.moveTo(0, -r * k); g.lineTo(r * k, 0); g.lineTo(0, r * k); g.lineTo(-r * k, 0); g.closePath(); }
  } else if (type === 1) { // triangle et son reflet
    g.moveTo(-r, r * 0.55); g.lineTo(0, -r * 0.9); g.lineTo(r, r * 0.55); g.closePath();
    g.moveTo(-r * 0.5, r * 0.55); g.lineTo(0, -r * 0.1); g.lineTo(r * 0.5, r * 0.55);
  } else if (type === 2) { // disque à rayons
    g.arc(0, 0, r, 0, Math.PI * 2); g.moveTo(r * 0.55, 0); g.arc(0, 0, r * 0.55, 0, Math.PI * 2);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.moveTo(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62); g.lineTo(Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92); }
  } else { // bande de dents de scie
    g.moveTo(-r, r * 0.3);
    for (let i = 0; i < 6; i++) { const x = -r + (i * 2 * r) / 6; g.lineTo(x + r / 6, -r * 0.3); g.lineTo(x + (2 * r) / 6, r * 0.3); }
  }
  g.stroke();
}

export default {
  monter(c) {
    if (!c.decorActif()) return;
    const g2 = c.canvas2d();
    let formes = [];
    const remplir = () => {
      const n = Math.round(Math.min(22, (innerWidth * innerHeight) / 70000));
      formes = Array.from({ length: n }, (_, i) => ({
        x: Math.random() * innerWidth, y: Math.random() * innerHeight,
        r: 18 + Math.random() * 46, type: i % 4, couleur: BRONZE[i % BRONZE.length],
        vx: (Math.random() - 0.5) * 7, vy: -2 - Math.random() * 5, a: Math.random() * 6.28, va: (Math.random() - 0.5) * 0.06,
        alpha: 0.12 + Math.random() * 0.14, z: 0.4 + Math.random() * 0.6,
      }));
    };
    remplir();
    arreter = c.boucle((t, dt) => {
      if (c.redimensionne()) remplir();
      const W = innerWidth, H = innerHeight, s = c.souris, k = dt / 1000;
      g2.clearRect(0, 0, W, H);
      g2.lineWidth = 1.5;
      for (const f of formes) {
        f.x += f.vx * k; f.y += f.vy * k; f.a += f.va * k;
        if (f.y < -80) { f.y = H + 80; f.x = Math.random() * W; }
        if (f.x < -80) f.x = W + 80; else if (f.x > W + 80) f.x = -80;
        g2.save();
        g2.translate(f.x + s.cx * 12 * f.z, f.y + s.cy * 8 * f.z);
        g2.rotate(f.a);
        g2.globalAlpha = f.alpha;
        g2.strokeStyle = f.couleur;
        motif(g2, f.type, f.r);
        g2.restore();
      }
      g2.globalAlpha = 1;
    });
  },
  demonter() { arreter?.(); arreter = null; },
};
