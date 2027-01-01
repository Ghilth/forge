// Univers « Café lofi » : la pluie glisse lentement sur la vitre (gouttes qui hésitent puis coulent, en laissant une
// traînée), devant les lumières floues de la ville (univers.css) ; célébration : un petit cœur qui monte dans la
// vapeur. Dessins originaux. Interface : docs/univers.md.

let arreter = null;

/** Cœur centré sur (0, 0), de largeur ≈ 2r. */
export function coeur(g, r) {
  g.beginPath();
  g.moveTo(0, r * 0.9);
  g.bezierCurveTo(-r * 1.3, 0, -r * 0.9, -r * 1.1, 0, -r * 0.45);
  g.bezierCurveTo(r * 0.9, -r * 1.1, r * 1.3, 0, 0, r * 0.9);
  g.closePath();
}

/** Une goutte sur la vitre : elle attend, puis glisse (pure, testée). Rend la vitesse du moment en px/s. */
export function vitesseGoutte(t, { attente, glisse }) {
  const cycle = attente + glisse, u = ((t % cycle) + cycle) % cycle;
  return u < attente ? 0 : 140 * Math.sin(((u - attente) / glisse) * Math.PI);
}

/** Un cœur qui monte dans la vapeur d'une tasse (≈ 1,2 s), sur le calque du moteur. */
function coeurVapeur(scene, calque) {
  if (!scene || !calque) return;
  const r = scene.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top - 6;
  calque((g, s) => {
    const a = Math.min(1, s * 4) * Math.max(0, Math.min(1, (1.2 - s) * 3));
    g.lineWidth = 2; g.lineCap = 'round';
    for (let k = -1; k <= 1; k++) { // volutes
      g.strokeStyle = `rgba(236, 210, 174, ${0.45 * a})`;
      g.beginPath();
      for (let y = 0; y <= 46; y += 2) {
        const x = cx + k * 16 + Math.sin(y / 8 + s * 5 + k) * 5;
        const yy = cy - y - s * 30;
        if (y === 0) g.moveTo(x, yy); else g.lineTo(x, yy);
      }
      g.stroke();
    }
    g.translate(cx, cy - 60 - s * 40); g.scale(1 + Math.sin(s * 9) * 0.05, 1 + Math.sin(s * 9) * 0.05);
    g.fillStyle = `rgba(240, 112, 95, ${0.9 * a})`;
    coeur(g, 12); g.fill();
  });
}

export default {
  monter(c) {
    if (!c.decorActif()) return;
    const g2 = c.canvas2d();
    let gouttes = [];
    const nouvelle = () => ({ x: Math.random() * innerWidth, y: Math.random() * innerHeight, r: 1.2 + Math.random() * 2.2, attente: 2 + Math.random() * 6, glisse: 1.2 + Math.random() * 1.5, ph: Math.random() * 10, trace: [] });
    const remplir = () => { gouttes = Array.from({ length: Math.round(Math.min(38, innerWidth / 40)) }, nouvelle); };
    remplir();
    arreter = c.boucle((t, dt) => {
      if (c.redimensionne()) remplir();
      const W = innerWidth, H = innerHeight, k = dt / 1000, s = t / 1000;
      g2.clearRect(0, 0, W, H);
      for (let i = 0; i < gouttes.length; i++) {
        const d = gouttes[i];
        const v = vitesseGoutte(s + d.ph, d);
        if (v > 0) { d.y += v * k; d.trace.push([d.x, d.y]); if (d.trace.length > 26) d.trace.shift(); }
        else if (d.trace.length) d.trace.shift();
        if (d.y > H + 10) { gouttes[i] = nouvelle(); gouttes[i].y = -10; continue; }
        if (d.trace.length > 1) { // traînée mouillée, très pâle
          g2.strokeStyle = 'rgba(220, 225, 240, 0.05)';
          g2.lineWidth = d.r * 0.9;
          g2.beginPath(); g2.moveTo(d.trace[0][0], d.trace[0][1]);
          for (const [x, y] of d.trace) g2.lineTo(x, y);
          g2.stroke();
        }
        g2.fillStyle = 'rgba(225, 230, 245, 0.11)';
        g2.beginPath(); g2.ellipse(d.x, d.y, d.r, d.r * 1.25, 0, 0, Math.PI * 2); g2.fill();
        g2.fillStyle = 'rgba(255, 240, 220, 0.16)';
        g2.beginPath(); g2.arc(d.x - d.r * 0.3, d.y - d.r * 0.4, d.r * 0.3, 0, Math.PI * 2); g2.fill();
      }
    });
  },
  demonter() { arreter?.(); arreter = null; },
  celebrer(type, info) { coeurVapeur(info.scene, info.calque); },
};
