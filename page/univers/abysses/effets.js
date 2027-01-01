// Univers « Abysses océaniques » : quelques bulles qui montent lentement, des particules bioluminescentes qui
// dérivent et s'éveillent quand Claude travaille, un anneau de sonar quand une recherche est en cours ; célébration :
// une colonne de bulles qui remonte. Interface : docs/univers.md.

let arreter = null;
let occupe = false;

/** Rapproche doucement une valeur de sa cible (pure, testée) : `vitesse` par seconde, dt en ms. */
export function approcher(valeur, cible, vitesse, dt) {
  const pas = vitesse * (dt / 1000);
  return Math.abs(cible - valeur) <= pas ? cible : valeur + Math.sign(cible - valeur) * pas;
}

function bulle(g, x, y, r, a) {
  g.strokeStyle = `rgba(170, 230, 255, ${a})`;
  g.lineWidth = 1;
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
  g.fillStyle = `rgba(220, 250, 255, ${a * 0.8})`;
  g.beginPath(); g.arc(x - r * 0.35, y - r * 0.35, Math.max(0.6, r * 0.22), 0, Math.PI * 2); g.fill();
}

/** Une colonne de bulles qui monte derrière la célébration (≈ 1,2 s), sur le calque du moteur. */
function colonne(scene, calque) {
  if (!scene || !calque) return;
  const r = scene.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2 + 60;
  const bulles = Array.from({ length: 26 }, () => ({ x: cx + (Math.random() - 0.5) * 220, y: cy + Math.random() * 80, v: 90 + Math.random() * 140, r: 2 + Math.random() * 6, ph: Math.random() * 6 }));
  calque((g, s) => {
    const a = Math.min(1, s * 5) * Math.max(0, Math.min(1, (1.2 - s) * 2.5));
    for (const b of bulles) bulle(g, b.x + Math.sin(s * 5 + b.ph) * 6, b.y - b.v * s, b.r, 0.7 * a);
  });
}

export default {
  monter(c) {
    if (!c.decorActif()) return;
    const g2 = c.canvas2d();
    let bulles = [], lueurs = [];
    let eveil = occupe ? 1 : 0, sonar = null, prochainSonar = 0, dernierCoup = 0, recherche = false;
    const nouvelleBulle = (bas) => ({ x: Math.random() * innerWidth, y: bas ? innerHeight + 20 : Math.random() * innerHeight, v: 12 + Math.random() * 18, r: 1.5 + Math.random() * 4, ph: Math.random() * 6 });
    const remplir = () => {
      bulles = Array.from({ length: Math.round(Math.min(12, innerWidth / 140)) }, () => nouvelleBulle(false));
      lueurs = Array.from({ length: Math.round(Math.min(46, innerWidth / 34)) }, () => ({
        x: Math.random() * innerWidth, y: Math.random() * innerHeight, vx: (Math.random() - 0.5) * 6, vy: (Math.random() - 0.5) * 4,
        r: 0.8 + Math.random() * 1.6, ph: Math.random() * 6, violet: Math.random() < 0.3, z: 0.3 + Math.random() * 0.7,
      }));
    };
    remplir();
    arreter = c.boucle((t, dt) => {
      if (c.redimensionne()) remplir();
      const W = innerWidth, H = innerHeight, k = dt / 1000;
      eveil = approcher(eveil, occupe ? 1 : 0, 0.5, dt); // s'éveille en 2 s, s'endort de même
      if (t - dernierCoup > 500) { dernierCoup = t; recherche = !!document.querySelector('.carte.k-recherche[data-statut="cours"]'); }
      g2.clearRect(0, 0, W, H);
      // Particules bioluminescentes
      g2.globalCompositeOperation = 'lighter';
      for (const p of lueurs) {
        p.x += p.vx * k; p.y += p.vy * k;
        if (p.x < -10) p.x = W + 10; else if (p.x > W + 10) p.x = -10;
        if (p.y < -10) p.y = H + 10; else if (p.y > H + 10) p.y = -10;
        const respir = 0.5 + 0.5 * Math.sin(t * 0.0007 + p.ph);
        const a = (0.08 + 0.16 * respir) * (0.5 + eveil * 0.9) * p.z;
        const coul = p.violet ? '171, 143, 255' : '80, 235, 215';
        const x = p.x + c.souris.cx * 14 * p.z, y = p.y + c.souris.cy * 10 * p.z;
        g2.fillStyle = `rgba(${coul}, ${a})`;
        g2.beginPath(); g2.arc(x, y, p.r, 0, Math.PI * 2); g2.fill();
        g2.fillStyle = `rgba(${coul}, ${a * 0.18})`;
        g2.beginPath(); g2.arc(x, y, p.r * (4 + eveil * 2), 0, Math.PI * 2); g2.fill();
      }
      g2.globalCompositeOperation = 'source-over';
      // Bulles
      for (let i = 0; i < bulles.length; i++) {
        const b = bulles[i];
        b.y -= b.v * k;
        if (b.y < -20) { bulles[i] = nouvelleBulle(true); continue; }
        bulle(g2, b.x + Math.sin(t * 0.0012 + b.ph) * 8, b.y, b.r, 0.22);
      }
      // Sonar : un anneau lent, toutes les 3 s, tant qu'une recherche est en cours
      if (recherche && !sonar && t > prochainSonar) {
        const zone = document.querySelector('.activite')?.getBoundingClientRect();
        sonar = { x: zone ? zone.left + zone.width / 2 : W * 0.8, y: zone ? zone.top + 140 : H * 0.3, debut: t };
        prochainSonar = t + 3000;
      }
      if (sonar) {
        const s = (t - sonar.debut) / 2200;
        if (s >= 1) sonar = null;
        else {
          g2.strokeStyle = `rgba(126, 240, 192, ${0.35 * (1 - s)})`;
          g2.lineWidth = 1.5;
          g2.beginPath(); g2.arc(sonar.x, sonar.y, 20 + s * 420, 0, Math.PI * 2); g2.stroke();
        }
      }
    });
  },
  demonter() { arreter?.(); arreter = null; },
  etat(e) { occupe = e === 'occupe'; },
  celebrer(type, info) { colonne(info.scene, info.calque); },
};
