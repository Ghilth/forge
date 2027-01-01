// Univers « Jeu vidéo pixel 8-bit » : étoiles carrées qui scintillent lentement et défilent vers la gauche (décor),
// confettis de pixels pour « LEVEL UP ! ». Interface : docs/univers.md.

const COULEURS = ['#fcd848', '#3cbcfc', '#58d858', '#fc88e0', '#f8f8f8', '#fca044'];
let arreter = null;

/** Confettis carrés (≈ 1,1 s) sur le calque du moteur, à demi-résolution : de vrais gros pixels. */
function confettis(scene, calque) {
  if (!scene || !calque) return;
  const r = scene.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const parts = Array.from({ length: 80 }, (_, i) => {
    const a = Math.random() * Math.PI * 2, v = 120 + Math.random() * 320;
    return { x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 180, c: COULEURS[i % COULEURS.length], t: 4 + 2 * (i % 2) };
  });
  const px = (x) => Math.round(x / 2) * 2; // calé sur la grille des gros pixels
  calque((g, age, dt) => {
    for (const p of parts) {
      p.vy += 520 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      g.fillStyle = p.c;
      g.globalAlpha = age > 0.8 ? Math.max(0, 1 - (age - 0.8) / 0.35) : 1;
      g.fillRect(px(p.x), px(p.y), p.t, p.t);
    }
  }, { duree: 1.15, echelle: 0.5 });
}

export default {
  monter(c) {
    if (!c.decorActif()) return;
    const g2 = c.canvas2d();
    let etoiles = [];
    const remplir = () => {
      const n = Math.round(Math.min(110, (innerWidth * innerHeight) / 12000));
      etoiles = Array.from({ length: n }, () => ({ x: Math.random() * innerWidth, y: Math.random() * innerHeight * 0.8, t: Math.random() < 0.2 ? 3 : 2, v: 3 + Math.random() * 6, ph: Math.random() * 6.28, c: Math.random() < 0.15 ? '#fcd848' : '#cfd0ff' }));
    };
    remplir();
    arreter = c.boucle((t, dt) => {
      if (c.redimensionne()) remplir();
      g2.clearRect(0, 0, innerWidth, innerHeight);
      for (const e of etoiles) {
        e.x -= e.v * dt / 1000;
        if (e.x < -4) { e.x = innerWidth + 4; e.y = Math.random() * innerHeight * 0.8; }
        // scintillement par paliers, lent (≈ 0,3 Hz)
        g2.globalAlpha = Math.sin(t * 0.0018 + e.ph) > 0.3 ? 0.75 : 0.3;
        g2.fillStyle = e.c;
        g2.fillRect(Math.round(e.x), Math.round(e.y), e.t, e.t);
      }
      g2.globalAlpha = 1;
    });
  },
  demonter() { arreter?.(); arreter = null; },
  celebrer(type, info) { confettis(info.scene, info.calque); },
};
