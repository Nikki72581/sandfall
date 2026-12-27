/* Sandfall: finished artwork for the themes.
 *
 * looks.js can draw every theme by itself. A theme listed in FILES also has
 * pictures (made by the scripts in docs/art), and once they have loaded this
 * file builds the board from them instead: real wood, turf, ivy and stone,
 * with the light always from the top left. Until then, or if one can't load,
 * the drawn version shows, so nothing ever waits for a picture.
 *
 * Like looks.js, nothing here runs every frame: game.js paints it once into
 * hidden canvases. Shadows ignore a canvas's scale, so `K` is passed along to
 * keep them the same size on every screen.
 */
(() => {
  'use strict';
  const TAU = Math.PI * 2;
  const FILES = {
    garden: { turf: 'garden/turf', wood: 'garden/oak', plank: 'garden/plank', vine: 'garden/vine-frame', vineTop: 'garden/vine-top', vineLow: 'garden/vine-low', tunnel: 'garden/tunnel', daisy: 'garden/daisy', daisy2: 'garden/daisy-2' },
  };
  const art = {}, loading = {};
  /** Resolves to true when this theme's pictures are all here. */
  function load(id) {
    if (!FILES[id] || typeof Image === 'undefined') return Promise.resolve(false);
    return loading[id] || (loading[id] = Promise.all(Object.entries(FILES[id]).map(([part, name]) => new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve([part, img]); img.onerror = reject;
      img.src = `assets/${name}.webp`;
    }))).then((all) => { art[id] = Object.fromEntries(all); return true; }, () => { delete loading[id]; return false; }));
  }
  const ready = (id) => art[id] || null;

  // ---------- Helpers ----------
  const scaleOf = (g) => { const m = g.getTransform(); return Math.hypot(m.a, m.b); };
  const ink = (T, a) => `rgba(${T.shadow},${Math.min(0.9, a * T.shadowK)})`;
  // Adds a rounded box to the path (rr in looks.js starts a new one).
  function box(g, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function shadow(g, K, color, blur, dx, dy) { g.shadowColor = color; g.shadowBlur = blur * K; g.shadowOffsetX = dx * K; g.shadowOffsetY = dy * K; }
  /** Shade or light along the inside of a rounded box. */
  function inside(g, K, [x, y, w, h, r], color, blur, dx, dy) {
    g.save(); g.beginPath(); box(g, x, y, w, h, r); g.clip();
    shadow(g, K, color, blur, dx, dy); g.fillStyle = '#000';
    g.beginPath(); g.rect(x - 60, y - 60, w + 120, h + 120); box(g, x, y, w, h, r); g.fill('evenodd'); g.restore();
  }
  /** Repeat a picture over a box, `size` across, every other one mirrored so no edge shows. Turned a quarter when `upright`. */
  function tile(g, img, x, y, w, h, size, upright = false, from = 0) {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.translate(x, y); if (upright) { g.transform(0, 1, 1, 0, 0, 0); [w, h] = [h, w]; }
    for (let i = 0, a = -(from % size); a < w; a += size, i++) for (let k = 0, b = -((from * 1.7) % size); b < h; b += size, k++) {
      g.save(); g.translate(i & 1 ? a + size : a, k & 1 ? b + size : b); g.scale(i & 1 ? -1 : 1, k & 1 ? -1 : 1); g.drawImage(img, 0, 0, size + 0.4, size + 0.4); g.restore();
    }
    g.restore();
  }
  const wash = (g, color, x, y, w, h) => { g.fillStyle = color; g.fillRect(x, y, w, h); };

  // A wooden border: four mitred lengths, rounded like a picture moulding.
  function timber(g, K, x, y, w, h, t, r, T, night) {
    const ring = () => { g.beginPath(); box(g, x, y, w, h, r); box(g, x + t, y + t, w - 2 * t, h - 2 * t, Math.max(3, r - t * 0.5)); };
    g.save(); shadow(g, K, ink(T, 0.36), 7, 1.5, 4); ring(); g.fillStyle = '#6b4a2e'; g.fill('evenodd'); g.restore();
    g.save(); ring(); g.clip('evenodd');
    const sides = [
      [[[x, y], [x + w, y], [x + w - t, y + t], [x + t, y + t]], [x, y, w, t], false, [0, y, 0, y + t]],
      [[[x, y + h], [x + w, y + h], [x + w - t, y + h - t], [x + t, y + h - t]], [x, y + h - t, w, t], false, [0, y + h - t, 0, y + h]],
      [[[x, y], [x + t, y + t], [x + t, y + h - t], [x, y + h]], [x, y, t, h], true, [x, 0, x + t, 0]],
      [[[x + w, y], [x + w - t, y + t], [x + w - t, y + h - t], [x + w, y + h]], [x + w - t, y, t, h], true, [x + w - t, 0, x + w, 0]],
    ];
    sides.forEach(([pts, at, upright, across], i) => {
      g.save(); g.beginPath(); pts.forEach(([px, py], k) => (k ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath(); g.clip();
      tile(g, T.art.wood, ...at, 120, upright, 31 * i + 9);
      if (night) wash(g, `rgba(14,9,5,${night})`, ...at);
      const gr = g.createLinearGradient(...across); // lit on its upper or left half, in shade on the other
      gr.addColorStop(0, 'rgba(60,34,14,.30)'); gr.addColorStop(0.14, 'rgba(255,236,205,.34)'); gr.addColorStop(0.42, 'rgba(255,236,205,.06)'); gr.addColorStop(0.72, 'rgba(50,28,10,.16)'); gr.addColorStop(1, 'rgba(40,20,6,.50)');
      wash(g, gr, ...at); g.restore();
    });
    g.restore();
  }
  // A round metal rod lying along x, or a wooden one from `colors`.
  function rod(g, K, x, y, w, thick, T, colors = ['#f4f3ee', '#b9b6ad', '#6f6b62']) {
    g.save(); shadow(g, K, ink(T, 0.5), 2, 0.6, 1.8);
    const gr = g.createLinearGradient(0, y - thick / 2, 0, y + thick / 2); colors.forEach((c, i) => gr.addColorStop(i ? (i === 1 ? 0.5 : 1) : 0.12, c));
    g.fillStyle = gr; g.beginPath(); box(g, x, y - thick / 2, w, thick, thick / 2); g.fill(); g.restore();
  }

  // ---------- The board ----------
  const night = (T, a) => (T.dark ? a : 0);
  function drawFrame(g, x, y, w, h, t, T) { timber(g, scaleOf(g), x, y, w, h, t, 9, T, night(T, 0.34)); }
  /** What hangs over the picture: it goes on after the sand. */
  function drawOver(g, x, y, w, h, T) {
    if (!T.art.vine) return;
    g.save(); shadow(g, scaleOf(g), ink(T, 0.4), 3, 1, 2.5); g.drawImage(T.art.vine, x - w * 0.015, y - h * 0.015, w * 1.03, h * 1.03); g.restore();
  }

  function drawYard(g, x, y, w, h, T, grid, rnd) {
    const K = scaleOf(g), A = T.art;
    g.save(); g.beginPath(); box(g, x, y, w, h, 9); g.clip();
    tile(g, A.turf, x, y, w, h, 150, false, 40);
    if (T.dark) wash(g, 'rgba(8,24,12,.60)', x, y, w, h);
    const gr = g.createRadialGradient(x + w * 0.4, y + h * 0.35, 0, x + w * 0.5, y + h * 0.5, Math.max(w, h) * 0.75);
    gr.addColorStop(0, `rgba(246,250,214,${T.dark ? 0.06 : 0.34})`); gr.addColorStop(1, `rgba(20,50,10,${T.dark ? 0.25 : 0.14})`); wash(g, gr, x, y, w, h);
    for (let i = 0; i < 9; i++) { // a few daisies in the grass, clear of the edges
      const s = 6 + rnd() * 3.5, px = x + 18 + rnd() * (w - 36), py = y + 18 + rnd() * (h - 36);
      g.save(); shadow(g, K, 'rgba(20,40,10,.4)', 1.5, 0.5, 1.2); g.globalAlpha = T.dark ? 0.8 : 0.95; g.translate(px, py); g.rotate(rnd() * TAU); g.drawImage(i % 4 === 3 ? A.daisy2 : A.daisy, -s / 2, -s / 2, s, s); g.restore();
    }
    g.restore();
    inside(g, K, [x, y, w, h, 9], ink(T, 0.55), 9, 2.5, 5);
    const X = x - 4, Y = y - 4, W = w + 8, H = h + 8, u = W / 19, s = 7.4 * u;
    timber(g, K, X, Y, W, H, 9, 11, T, night(T, 0.34));
    g.save(); shadow(g, K, ink(T, 0.4), 3, 1, 2.5);
    g.drawImage(A.vineTop, X - 0.42 * u, Y - 0.62 * u, s, s); g.drawImage(A.vineLow, X + W - s + 0.42 * u, Y + H - s + 0.62 * u, s, s); g.restore();
  }

  function drawLane(g, x, y, w, h, off, T, rnd) {
    const K = scaleOf(g), half = h / 2 - 1;
    const gr = g.createLinearGradient(0, y - half - 3, 0, y + half + 5); // the ground is worn darker under the track
    gr.addColorStop(0, ink(T, 0)); gr.addColorStop(0.25, ink(T, 0.13)); gr.addColorStop(0.8, ink(T, 0.13)); gr.addColorStop(1, ink(T, 0)); wash(g, gr, x + 6, y - half - 3, w - 12, half * 2 + 8);
    const n = Math.round((w - 12) / 13.2), step = (w - 12) / n;
    for (let i = 0; i <= n; i++) {
      const sw = 6.6, sx = x + 6 + i * step - sw / 2 + (rnd() - 0.5) * 0.8, top = y - half + rnd() * 1.4, tall = half * 2 - rnd() * 1.6;
      g.save(); shadow(g, K, ink(T, 0.42), 2.5, 0.8, 2.2); g.fillStyle = '#7a5637'; g.beginPath(); box(g, sx, top, sw, tall, 1.6); g.fill(); g.restore();
      g.save(); g.beginPath(); box(g, sx, top, sw, tall, 1.6); g.clip(); tile(g, T.art.wood, sx, top, sw, tall, 90, true, i * 37 % 90);
      wash(g, `rgba(${rnd() < 0.5 ? '255,226,184' : '50,28,10'},${rnd() * 0.16})`, sx, top, sw, tall); if (T.dark) wash(g, 'rgba(14,9,5,.30)', sx, top, sw, tall); g.restore();
      inside(g, K, [sx, top, sw, tall, 1.6], 'rgba(255,238,210,.55)', 1, 0.7, 0.8); inside(g, K, [sx, top, sw, tall, 1.6], 'rgba(40,20,6,.5)', 1.2, -0.7, -0.9);
    }
    for (const s of [-1, 1]) rod(g, K, x + 3, y + s * off, w - 6, 3.2, T, T.dark ? ['#dcdad2', '#96938a', '#4f4c45'] : undefined);
  }

  // side 1: the mouth is on its right. It reaches a little further over the track than the drawn one.
  function drawHood(g, x, y, w, h, side, T) {
    const K = scaleOf(g), img = T.art.tunnel, H = h + 3, W = H * img.width / img.height, mouth = side > 0 ? x - 1 + W : x + w + 1 - W;
    g.save(); g.translate(mouth - side * 5, y + h / 2); g.scale(1, (h - 8) / 38); // the dark of the tunnel, spilling out over the track
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 19); gr.addColorStop(0, 'rgba(10,7,3,.85)'); gr.addColorStop(0.35, 'rgba(10,7,3,.62)'); gr.addColorStop(1, 'rgba(10,7,3,0)'); g.fillStyle = gr; g.fillRect(-20, -19, 40, 38); g.restore();
    g.save(); shadow(g, K, ink(T, 0.4), 5, 1.5, 3); g.translate(side > 0 ? x - 1 : x + w + 1, y - 1.5); g.scale(side, 1); g.drawImage(img, 0, 0, W, H); g.restore();
    if (T.dark) { g.save(); g.globalCompositeOperation = 'source-atop'; wash(g, 'rgba(6,16,8,.30)', x - 14, y - 10, w + 28, h + 22); g.restore(); }
  }

  function drawSiding(g, x, y, w, h, off, T, i) {
    const K = scaleOf(g), b = [x, y, w, h, 9], cy = y + h / 2 - 5;
    g.save(); shadow(g, K, ink(T, 0.34), 6, 1, 3.5); g.fillStyle = T.slab[1]; g.beginPath(); box(g, ...b); g.fill(); g.restore();
    g.save(); g.beginPath(); box(g, ...b); g.clip(); tile(g, T.dark ? T.art.wood : T.art.plank, x, y, w, h, 130, false, 47 * i + 13); if (T.dark) wash(g, 'rgba(14,9,5,.44)', x, y, w, h); g.restore();
    inside(g, K, b, `rgba(255,248,232,${T.dark ? 0.32 : 0.95})`, 1.6, 1, 1.2); inside(g, K, b, `rgba(70,42,18,${T.dark ? 0.6 : 0.42})`, 2.6, -1, -1.6);
    rod(g, K, x + 9, cy, w - 18, 3.4, T, T.dark ? ['#dcdad2', '#96938a', '#4f4c45'] : undefined);
    for (const px of [x + 7, x + w - 12]) { // brackets
      g.save(); shadow(g, K, ink(T, 0.45), 2, 0.6, 1.4); const gr = g.createLinearGradient(px, 0, px + 5, 0); gr.addColorStop(0, '#b98a5a'); gr.addColorStop(1, '#6b472a'); g.fillStyle = gr; g.beginPath(); box(g, px, cy - 5, 5, 10, 1.8); g.fill(); g.restore();
    }
  }

  // ---------- Carts ----------
  /** The same cart as looks.js draws, in glazed wood: `c` holds its colors, `arrow` draws its arrow. */
  function drawCart(g, hex, T, { x, y, w, h, horiz, size, inset, c, arrow, mix }) {
    const K = scaleOf(g), r = Math.min(9, size * 0.24), wl = Math.min(9.5, size * 0.24), wt = 4.6;
    for (const f of [0.2, 0.8]) for (const s of [0, 1]) { // bronze wheels
      const bx = horiz ? x + w * f - wl / 2 : s ? x + w - 1.8 : x - wt + 1.8, by = horiz ? (s ? y + h - 1.4 : y - wt + 1.8) : y + h * f - wl / 2, ww = horiz ? wl : wt, wh = horiz ? wt : wl;
      g.save(); shadow(g, K, ink(T, 0.4), 2, 0.5, 1.5); const gr = g.createLinearGradient(bx, by, bx + ww, by + wh); gr.addColorStop(0, '#c39468'); gr.addColorStop(0.5, '#855a37'); gr.addColorStop(1, '#4b2f1b'); g.fillStyle = gr; g.beginPath(); box(g, bx, by, ww, wh, 2.2); g.fill(); g.restore();
    }
    g.save(); shadow(g, K, ink(T, 0.46), 5, 1.4, 4); g.fillStyle = mix(hex, -0.42); g.beginPath(); box(g, x, y, w, h + 2, r); g.fill(); g.restore();
    const body = [x, y, w, h, r];
    const gr = g.createLinearGradient(x, y, x + w * 0.35, y + h); gr.addColorStop(0, mix(hex, 0.20)); gr.addColorStop(0.5, hex); gr.addColorStop(1, mix(hex, -0.12));
    g.fillStyle = gr; g.beginPath(); box(g, ...body); g.fill();
    inside(g, K, body, 'rgba(30,14,4,.42)', 3, -1.4, -2); inside(g, K, body, 'rgba(255,255,255,.75)', 2.2, 1.3, 1.6);
    g.strokeStyle = c.edge; g.lineWidth = 1; g.beginPath(); box(g, x + 0.3, y + 0.3, w - 0.6, h - 0.6, r); g.stroke();
    const bin = [x + inset, y + inset, w - inset * 2, h - inset * 2, 4.5];
    g.strokeStyle = 'rgba(255,255,255,.40)'; g.lineWidth = 1; g.beginPath(); box(g, bin[0] - 0.4, bin[1] - 0.2, bin[2] + 1.2, bin[3] + 1.4, 5); g.stroke();
    g.fillStyle = c.bin; g.beginPath(); box(g, ...bin); g.fill();
    inside(g, K, bin, 'rgba(50,26,8,.50)', 3.6, 1.4, 2.4);
    g.strokeStyle = mix(hex, -0.4); g.globalAlpha = 0.7; g.lineWidth = 0.9; g.beginPath(); box(g, ...bin); g.stroke(); g.globalAlpha = 1;
    arrow();
  }

  /** What grows in the yard when a picture is finished. False: looks.js draws it. */
  function drawBloom(g, kind, s, T) {
    const img = kind % 3 === 2 ? T.art.daisy2 : T.art.daisy;
    if (!img) return false;
    g.save(); shadow(g, scaleOf(g), ink(T, 0.4), 4, 1, 3); g.rotate(kind); g.drawImage(img, -s * 0.46, -s * 0.46, s * 0.92, s * 0.92); g.restore(); return true;
  }

  globalThis.SandArt = { load, ready, drawFrame, drawOver, drawYard, drawLane, drawHood, drawSiding, drawCart, drawBloom };
})();
