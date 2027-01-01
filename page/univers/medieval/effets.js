// Univers « Forge médiévale » : braises qui montent lentement du foyer (décor), gerbe d'étincelles à la célébration.
// Interface : docs/univers.md.

let arreter = null;

/** Gerbe d'étincelles de l'enclume (≈ 1,15 s), sur le calque du moteur. */
function etincelles(scene, calque) {
  if (!scene || !calque) return;
  const r = scene.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2 + 10;
  const parts = Array.from({ length: 90 }, () => {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.3, v = 220 + Math.random() * 420;
    return { x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vie: 0.5 + Math.random() * 0.6 };
  });
  calque((g, age, dt) => {
    g.globalCompositeOperation = 'lighter';
    g.lineWidth = 1.6;
    for (const p of parts) {
      if (age > p.vie) continue;
      p.vy += 520 * dt; p.vx *= 0.985;
      const x0 = p.x, y0 = p.y;
      p.x += p.vx * dt; p.y += p.vy * dt;
      const f = 1 - age / p.vie;
      g.strokeStyle = `rgba(255, ${150 + Math.round(90 * f)}, ${60 + Math.round(80 * f)}, ${f})`;
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(p.x, p.y); g.stroke();
    }
  }, { duree: 1.15 });
}

export default {
  monter(c) {
    if (!c.decorActif()) return;
    const g2 = c.canvas2d();
    let braises = [];
    const nouvelle = (bas) => ({
      x: Math.random() * innerWidth, y: bas ? innerHeight + Math.random() * 40 : Math.random() * innerHeight,
      v: 14 + Math.random() * 26, r: 0.8 + Math.random() * 1.8, ph: Math.random() * 6.28, oscille: 6 + Math.random() * 14,
      chaleur: Math.random(), vie: 0.55 + Math.random() * 0.45,
    });
    const remplir = () => { braises = Array.from({ length: Math.round(Math.min(70, innerWidth / 22)) }, () => nouvelle(false)); };
    remplir();
    arreter = c.boucle((t, dt) => {
      if (c.redimensionne()) remplir();
      const W = innerWidth, H = innerHeight, k = dt / 1000;
      g2.clearRect(0, 0, W, H);
      g2.globalCompositeOperation = 'lighter';
      for (let i = 0; i < braises.length; i++) {
        const b = braises[i];
        b.y -= b.v * k;
        const haut = 1 - b.y / H; // 0 en bas, 1 en haut
        if (b.y < -10 || haut > b.vie + 0.2) { braises[i] = nouvelle(true); continue; }
        const x = b.x + Math.sin(t * 0.0009 + b.ph) * b.oscille;
        // s'éteint en montant ; scintillement lent (< 1 Hz)
        const a = Math.max(0, 1 - haut / (b.vie + 0.2)) * (0.55 + 0.25 * Math.sin(t * 0.004 + b.ph));
        const vert = 90 + Math.round(110 * b.chaleur);
        g2.fillStyle = `rgba(255, ${vert}, 40, ${a * 0.8})`;
        g2.beginPath(); g2.arc(x, b.y, b.r, 0, Math.PI * 2); g2.fill();
        g2.fillStyle = `rgba(255, ${vert}, 40, ${a * 0.12})`;
        g2.beginPath(); g2.arc(x, b.y, b.r * 4, 0, Math.PI * 2); g2.fill();
      }
      g2.globalCompositeOperation = 'source-over';
    });
  },
  demonter() { arreter?.(); arreter = null; },
  celebrer(type, info) { etincelles(info.scene, info.calque); },
};
