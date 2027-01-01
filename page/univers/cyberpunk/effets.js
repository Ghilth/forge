// Univers « Cyberpunk néon » : ligne d'horizon générée une fois (SVG en fond CSS, aucun fichier).
// La pluie et le glitch sont en CSS (univers.css). Interface des effets d'un paquet : docs/univers.md.

let faite = false;

function couche(hasard, fond, hMin, hMax, fenetres, enseignes) {
  let x = 0, s = '';
  const W = 1600, H = 420;
  while (x < W) {
    const w = 34 + hasard() * 80, h = hMin + hasard() * (hMax - hMin);
    s += `<rect x="${x.toFixed(0)}" y="${(H - h).toFixed(0)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}" fill="${fond}"/>`;
    if (hasard() < 0.25) s += `<rect x="${(x + w / 2 - 1).toFixed(0)}" y="${(H - h - 26).toFixed(0)}" width="2" height="26" fill="${fond}"/>`;
    for (let fy = H - h + 10; fy < H - 8; fy += 9) for (let fx = x + 5; fx < x + w - 6; fx += 8) {
      if (hasard() < fenetres) s += `<rect x="${fx.toFixed(0)}" y="${fy.toFixed(0)}" width="3" height="4" fill="${['#ff3fd8', '#2ff3ff', '#ffe95c', '#b98cff'][(hasard() * 4) | 0]}" opacity="${(0.25 + hasard() * 0.5).toFixed(2)}"/>`;
    }
    if (enseignes && hasard() < 0.18) {
      const c = hasard() < 0.5 ? '#ff2bd6' : '#19f0ff';
      s += `<rect x="${(x + 6).toFixed(0)}" y="${(H - h + 14).toFixed(0)}" width="5" height="${(30 + hasard() * 50).toFixed(0)}" fill="${c}" filter="url(#n)"/>`;
    }
    x += w + hasard() * 6;
  }
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="420" viewBox="0 0 1600 420"><defs><filter id="n" x="-2" y="-1" width="5" height="3"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>${s}</svg>`)}")`;
}

export default {
  monter(c) {
    const ville = c.fond.querySelector('.fond-ville');
    if (faite || !ville) return;
    faite = true;
    let graine = 7;
    const hasard = () => ((graine = (graine * 16807) % 2147483647) / 2147483647);
    ville.querySelector('.loin').style.backgroundImage = couche(hasard, '#1d0c33', 140, 360, 0.08, false);
    ville.querySelector('.pres').style.backgroundImage = couche(hasard, '#090313', 70, 250, 0.05, true);
  },
  demonter() { /* la ville reste dessinée (masquée par la feuille hors de cet univers) */ },
};
