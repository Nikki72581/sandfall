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
    neon: { metal: 'neon/metal', tunnel: 'neon/tunnel', star1: 'neon/star-1', star2: 'neon/star-2', star3: 'neon/star-3' },
    zen: { stone: 'zen/stone', basalt: 'zen/basalt', skin: 'zen/skin', rake: 'zen/rake', rings: 'zen/rings', pebbles: 'zen/pebbles', rock: 'zen/rock', bamboo: 'zen/bamboo', tunnel: 'zen/tunnel', lotus1: 'zen/lotus-1', lotus2: 'zen/lotus-2', lotus3: 'zen/lotus-3' },
    candy: { icing: 'candy/icing', twist: 'candy/twist', twistUp: 'candy/twist-up', cane: 'candy/cane', drops: 'candy/drops', tunnel: 'candy/tunnel', sweet1: 'candy/swirl-1', sweet2: 'candy/swirl-2', sweet3: 'candy/wrapped' },
    winter: { ice: 'winter/ice', frost: 'winter/frost', bank: 'winter/bank', bankUp: 'winter/bank-up', cap1: 'winter/cap-1', cap2: 'winter/cap-2', cap3: 'winter/cap-3', mound: 'winter/mound', tunnel: 'winter/tunnel', flake1: 'winter/flake-1', flake2: 'winter/flake-2', flake3: 'winter/flake-3' },
    cabin: { honey: 'cabin/honey', plank: 'cabin/plank', wood: 'cabin/walnut', grain: 'cabin/grain', roof: 'cabin/roof', leaf1: 'cabin/leaf-1', leaf2: 'cabin/leaf-2', leaf3: 'cabin/leaf-3' },
    classic: { paper: 'classic/paper', flower1: 'classic/flower-1', flower2: 'classic/flower-2', flower3: 'classic/flower-3' },
    garden: { turf: 'garden/turf', wood: 'garden/oak', plank: 'garden/plank', vine: 'garden/vine-frame', vineTop: 'garden/vine-top', vineLow: 'garden/vine-low', tunnel: 'garden/tunnel', daisy: 'garden/daisy', daisy2: 'garden/daisy-2' },
  };
  const art = {}, loading = {};
  /** Resolves to true when this theme's pictures are all here. */
  function load(id) {
    if (!FILES[id] || typeof Image === 'undefined') return Promise.resolve(false);
    return loading[id] || (loading[id] = Promise.all(Object.entries(FILES[id]).map(([part, name]) => new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => { img.mirror = MIRROR.includes(part); resolve([part, img]); }; img.onerror = reject;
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
    const far = 3000; // what casts it stays well off the canvas, so only its shadow shows
    g.save(); g.beginPath(); box(g, x, y, w, h, r); g.clip();
    shadow(g, K, color, blur, dx + far, dy); g.fillStyle = '#000';
    g.beginPath(); g.rect(x - 60 - far, y - 60, w + 120, h + 120); box(g, x - far, y, w, h, r); g.fill('evenodd'); g.restore();
  }
  const MIRROR = ['wood', 'plank', 'turf', 'honey', 'grain', 'ice', 'icing']; // these show an edge where they repeat, unless every other one is mirrored
  /** Repeat a picture over a box, `size` across. Turned a quarter when `upright`. */
  function tile(g, img, x, y, w, h, size, upright = false, from = 0) {
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.translate(x, y); if (upright) { g.transform(0, 1, 1, 0, 0, 0); [w, h] = [h, w]; }
    for (let i = 0, a = -(from % size); a < w; a += size, i++) for (let k = 0, b = -((from * 1.7) % size); b < h; b += size, k++) {
      const fx = img.mirror && i & 1, fy = img.mirror && k & 1;
      g.save(); g.translate(fx ? a + size : a, fy ? b + size : b); g.scale(fx ? -1 : 1, fy ? -1 : 1); g.drawImage(img, 0, 0, size + 0.4, size + 0.4); g.restore();
    }
    g.restore();
  }
  const night = (T, a) => (T.dark ? a : 0);
  const wash = (g, color, x, y, w, h) => { g.fillStyle = color; g.fillRect(x, y, w, h); };

  /** A picture as it looks at night: tinted in dark mode, as it is by day. */
  const tinted = new Map();
  function evening(T, name, color) {
    const img = T.art[name]; if (!T.dark) return img;
    if (!tinted.has(img)) {
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d');
      g.drawImage(img, 0, 0); g.globalCompositeOperation = 'multiply'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = 'destination-in'; g.drawImage(img, 0, 0); tinted.set(img, c);
    }
    return tinted.get(img);
  }

  // A wooden border: four mitred lengths, rounded like a picture moulding.
  function timber(g, K, x, y, w, h, t, r, T, night, img = T.art.wood) {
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
      tile(g, img, ...at, 120, upright, 31 * i + 9);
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

  // Oak or walnut sleepers and two steel rails.
  function railway(g, x, y, w, h, off, T, rnd) {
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
  // A siding cut from a plank, pale by day and dark by night, with a steel rod to park on.
  function board(g, x, y, w, h, off, T, i) {
    const K = scaleOf(g), b = [x, y, w, h, 9], cy = y + h / 2 - 5;
    g.save(); shadow(g, K, ink(T, 0.34), 6, 1, 3.5); g.fillStyle = T.slab[1]; g.beginPath(); box(g, ...b); g.fill(); g.restore();
    g.save(); g.beginPath(); box(g, ...b); g.clip(); tile(g, T.dark ? T.art.wood : T.art.plank, x, y, w, h, 130, false, 47 * i + 13); if (T.dark) wash(g, 'rgba(14,9,5,.44)', x, y, w, h); g.restore();
    inside(g, K, b, `rgba(255,248,232,${T.dark ? 0.32 : 0.95})`, 1.6, 1, 1.2); inside(g, K, b, `rgba(70,42,18,${T.dark ? 0.6 : 0.42})`, 2.6, -1, -1.6);
    rod(g, K, x + 9, cy, w - 18, 3.4, T, T.dark ? ['#dcdad2', '#96938a', '#4f4c45'] : undefined);
    for (const px of [x + 7, x + w - 12]) { // brackets
      g.save(); shadow(g, K, ink(T, 0.45), 2, 0.6, 1.4); const gr = g.createLinearGradient(px, 0, px + 5, 0); gr.addColorStop(0, '#b98a5a'); gr.addColorStop(1, '#6b472a'); g.fillStyle = gr; g.beginPath(); box(g, px, cy - 5, 5, 10, 1.8); g.fill(); g.restore();
    }
  }

  // A modelled tunnel end. side 1: its mouth is on the right. It reaches a little further over the track than the drawn one.
  function shelter(g, x, y, w, h, side, T, img, dim) {
    const K = scaleOf(g), H = h + 3, W = H * img.width / img.height, mouth = side > 0 ? x - 1 + W : x + w + 1 - W;
    g.save(); g.translate(mouth - side * 5, y + h / 2); g.scale(1, (h - 8) / 38); // the dark of the tunnel, spilling out over the track
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 19); gr.addColorStop(0, 'rgba(10,7,3,.85)'); gr.addColorStop(0.35, 'rgba(10,7,3,.62)'); gr.addColorStop(1, 'rgba(10,7,3,0)'); g.fillStyle = gr; g.fillRect(-20, -19, 40, 38); g.restore();
    g.save(); shadow(g, K, ink(T, 0.4), 5, 1.5, 3); g.translate(side > 0 ? x - 1 : x + w + 1, y - 1.5); g.scale(side, 1); g.drawImage(img, 0, 0, W, H); g.restore();
    if (T.dark) { g.save(); g.globalCompositeOperation = 'source-atop'; wash(g, `rgba(8,12,8,${dim})`, x - 14, y - 10, w + 28, h + 22); g.restore(); }
  }

  // ---------- Garden: oak, ivy, turf and mossy stone ----------
  const GARDEN = {
    frame(g, x, y, w, h, t, T) { timber(g, scaleOf(g), x, y, w, h, t, 9, T, night(T, 0.34)); },
    /** What hangs over the picture: it goes on after the sand. */
    over(g, x, y, w, h, T) {
      g.save(); shadow(g, scaleOf(g), ink(T, 0.4), 3, 1, 2.5); g.drawImage(T.art.vine, x - w * 0.015, y - h * 0.015, w * 1.03, h * 1.03); g.restore();
    },

    yard(g, x, y, w, h, T, grid, rnd) {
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
    },

    lane: railway,

    hood: (g, x, y, w, h, side, T) => shelter(g, x, y, w, h, side, T, T.art.tunnel, 0.30),

    siding: board,
    wheels: ['#c39468', '#855a37', '#4b2f1b'],
    blooms: ['daisy', 'daisy', 'daisy2'],
  };

  // ---------- Classic Paper: pressed card and brass ----------
  /** Card in any color: a rounded box of handmade paper, a little raised unless `sunk`. */
  function card(g, K, b, color, T, { sunk = false, lift = 3, from = 0, edge = 1 } = {}) {
    const [x, y, w, h] = b;
    g.save(); if (!sunk && lift) shadow(g, K, ink(T, 0.30), lift * 2, lift * 0.3, lift); g.fillStyle = color; g.beginPath(); box(g, ...b); g.fill(); g.restore();
    g.save(); g.beginPath(); box(g, ...b); g.clip(); g.globalCompositeOperation = 'multiply'; tile(g, T.art.paper, x, y, w, h, 200, false, from); g.restore();
    const lit = `rgba(255,255,255,${(T.dark ? 0.20 : 0.95) * edge})`, shade = ink(T, 0.34 * edge);
    if (sunk) { inside(g, K, b, shade, 3, 1.2, 1.8); inside(g, K, b, lit, 1, -0.6, -0.8); } else { inside(g, K, b, shade, 2, -0.9, -1.2); inside(g, K, b, lit, 1.4, 0.9, 1.1); }
  }
  /** A card moulding round a box, `t` wide. */
  function moulding(g, K, x, y, w, h, t, r, color, T) {
    const hole = [x + t, y + t, w - 2 * t, h - 2 * t, Math.max(3, r - t * 0.6)], ring = () => { g.beginPath(); box(g, x, y, w, h, r); box(g, ...hole); };
    g.save(); shadow(g, K, ink(T, 0.34), 7, 1.2, 3.6); ring(); g.fillStyle = color; g.fill('evenodd'); g.restore();
    g.save(); ring(); g.clip('evenodd');
    g.save(); g.globalCompositeOperation = 'multiply'; tile(g, T.art.paper, x, y, w, h, 200, false, 20); g.restore();
    inside(g, K, [x, y, w, h, r], ink(T, 0.34), 3, -1.2, -1.6); inside(g, K, [x, y, w, h, r], `rgba(255,255,255,${T.dark ? 0.24 : 1})`, 1.8, 1.1, 1.3);
    for (const [c, d] of [[ink(T, 0.40), -1.4], [`rgba(255,255,255,${T.dark ? 0.16 : 0.9})`, 1.1]]) { g.save(); shadow(g, K, c, 2.4, d, d * 1.2); g.fillStyle = color; g.beginPath(); box(g, ...hole); g.fill(); g.restore(); }
    g.restore();
  }
  const BRASS = ['#fff0bd', '#cfa14a', '#7c5720'], brass = (T) => (T.dark ? ['#f5dfa4', '#b98c40', '#5f4218'] : BRASS);
  // A thin brass line let into the card.
  function fillet(g, K, b, T, thick = 1.8) {
    const [x, y, w, h] = b, c = brass(T), gr = g.createLinearGradient(x, y, x + w, y + h); [0, 1, 2, 1, 0, 1, 2].forEach((k, i) => gr.addColorStop(i / 6, c[k]));
    g.save(); shadow(g, K, ink(T, 0.45), 1.4, 0.5, 0.9); g.strokeStyle = gr; g.lineWidth = thick; g.beginPath(); box(g, ...b); g.stroke(); g.restore();
  }
  function stud(g, K, x, y, r, T) {
    const c = brass(T), gr = g.createRadialGradient(x - r * 0.4, y - r * 0.5, 0, x, y, r); c.forEach((v, i) => gr.addColorStop(i / 2, v));
    g.save(); shadow(g, K, ink(T, 0.5), 1.4, 0.4, 0.9); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.restore();
  }
  const CLASSIC = {
    frame(g, x, y, w, h, t, T) {
      const K = scaleOf(g); moulding(g, K, x, y, w, h, t, 13, T.card.frame, T);
      fillet(g, K, [x + t * 0.52, y + t * 0.52, w - t * 1.04, h - t * 1.04, 9.5], T);
    },
    over() {},
    yard(g, x, y, w, h, T, c) {
      const K = scaleOf(g);
      card(g, K, [x, y, w, h, 12], T.card.yard, T, { sunk: true, edge: 0 });
      for (let i = 0; i < c.cols; i++) for (let k = 0; k < c.rows; k++) { // a pressed place for each cart
        const b = [c.x + i * c.g + 2.6, c.y + k * c.g + 2.6, c.g - 5.2, c.g - 5.2, 5];
        g.fillStyle = ink(T, 0.035); g.beginPath(); box(g, ...b); g.fill(); inside(g, K, b, ink(T, 0.20), 3.4, 1, 1.6); inside(g, K, b, `rgba(255,255,255,${T.dark ? 0.10 : 0.8})`, 1, -0.6, -0.8);
      }
      inside(g, K, [x, y, w, h, 12], ink(T, 0.42), 9, 2, 4);
      moulding(g, K, x - 3, y - 3, w + 6, h + 6, 7.5, 14, T.card.frame, T);
    },
    lane(g, x, y, w, h, off, T, rnd) {
      const K = scaleOf(g), half = h / 2 - 0.5;
      card(g, K, [x + 4, y - half, w - 8, half * 2, 5], T.card.bed, T, { sunk: true, from: 60 });
      const n = Math.round((w - 16) / 12), step = (w - 16) / n;
      for (let i = 0; i <= n; i++) card(g, K, [x + 8 + i * step - 2.7, y - half + 2.4, 5.4, half * 2 - 4.8, 1], T.card.kraft[i % 3 ? 0 : 1], T, { lift: 1.1, from: i * 23 % 170, edge: 0.7 });
      for (const s of [-1, 1]) rod(g, K, x + 4, y + s * off, w - 8, 2.8, T, brass(T));
    },
    hood(g, x, y, w, h, side, T) { // a tunnel of bent card, with a lip and two brass studs
      const K = scaleOf(g), W = w + 5, X = side > 0 ? x : x + w - W, lip = side > 0 ? X + W - 7 : X, mouth = side > 0 ? X + W : X;
      g.save(); g.translate(mouth, y + h / 2); g.scale(1, (h - 8) / 34); const m = g.createRadialGradient(0, 0, 0, 0, 0, 15); m.addColorStop(0, 'rgba(24,14,5,.72)'); m.addColorStop(0.35, 'rgba(24,14,5,.45)'); m.addColorStop(1, 'rgba(24,14,5,0)'); g.fillStyle = m; g.fillRect(-15, -17, 30, 34); g.restore();
      const bent = (b) => { const gr = g.createLinearGradient(0, b[1], 0, b[1] + b[3]); [[0, 'rgba(60,34,10,.26)'], [0.10, 'rgba(255,255,255,.10)'], [0.30, `rgba(255,255,255,${T.dark ? 0.22 : 0.42})`], [0.60, 'rgba(60,34,10,.04)'], [1, 'rgba(50,28,8,.48)']].forEach(([a, c]) => gr.addColorStop(a, c)); g.save(); g.beginPath(); box(g, ...b); g.clip(); wash(g, gr, ...b.slice(0, 4)); g.restore(); };
      const body = [X, y + 1.5, W, h - 3, 8], rim = [lip, y - 1, 7, h + 2, 3.4];
      card(g, K, body, T.card.kraft[0], T, { from: 30 }); bent(body); card(g, K, rim, T.card.kraft[1], T, { lift: 2, from: 90 }); bent(rim);
      for (const s of [0.2, 0.8]) stud(g, K, side > 0 ? X + 8 : X + W - 8, y + h * s, 2, T);
    },
    siding(g, x, y, w, h, off, T, i) {
      const K = scaleOf(g), cy = y + h / 2 - 5;
      card(g, K, [x, y, w, h, 10], T.card.frame, T, { from: 40 * i + 15 });
      const b = [x + 4, y + 4, w - 8, h - 8, 7]; inside(g, K, b, ink(T, 0.16), 1.4, 0.7, 1); g.strokeStyle = `rgba(255,255,255,${T.dark ? 0.08 : 0.7})`; g.lineWidth = 0.8; g.beginPath(); box(g, b[0] - 0.4, b[1] - 0.2, b[2] + 1.2, b[3] + 1.2, 7.4); g.stroke();
      rod(g, K, x + 11, cy, w - 22, 3.2, T, brass(T)); for (const px of [x + 11, x + w - 11]) { const c = brass(T); g.save(); g.translate(px, cy); g.rotate(Math.PI / 2); rod(g, K, -4.6, 0, 9.2, 3.6, T, c); g.restore(); }
    },
    wheels: ['#a9966f', '#6b5a3d', '#352a1a'],
    skin: 'paper',
    blooms: ['flower1', 'flower2', 'flower3'],
  };
  // ---------- Woodland Cabin: honey oak, planks, shingles and autumn leaves ----------
  /** A few fallen leaves: [picture, x, y, size, turn]. */
  function fallen(g, T, leaves) {
    for (const [name, x, y, s, a] of leaves) { g.save(); shadow(g, scaleOf(g), ink(T, 0.5), 2.6, 1, 2.4); g.translate(x, y); g.rotate(a); if (T.dark) g.globalAlpha = 0.94; g.drawImage(T.art[name], -s / 2, -s / 2, s, s); g.restore(); }
  }
  const CABIN = {
    frame(g, x, y, w, h, t, T) {
      const K = scaleOf(g); timber(g, K, x, y, w, h, t, 5, T, night(T, 0.12), T.dark ? T.art.wood : T.art.honey);
      for (const px of [x + t * 0.52, x + w - t * 0.52]) for (const py of [y + t * 0.52, y + h - t * 0.52]) stud(g, K, px, py, 2.3, T);
    },
    over(g, x, y, w, h, T) { fallen(g, T, [['leaf2', x + 30, y + 7, 21, 0.5], ['leaf1', x + 12, y + 13, 25, -0.5]]); },
    yard(g, x, y, w, h, T, c, rnd) {
      const K = scaleOf(g), A = T.art;
      g.save(); g.beginPath(); box(g, x, y, w, h, 5); g.clip();
      let k = 0;
      for (let py = c.y - Math.ceil((c.y - y) / c.g) * c.g; py < y + h; py += c.g, k++) { // floorboards, one to a row of carts
        const end = x + w * (0.18 + 0.64 * ((k * 0.382) % 1));
        for (const [bx, bw] of [[x, end - x], [end, x + w - end]]) {
          tile(g, T.dark ? A.wood : A.plank, bx, py, bw, c.g, 190, false, rnd() * 190); if (T.dark) wash(g, 'rgba(16,9,4,.34)', bx, py, bw, c.g);
          wash(g, rnd() < 0.5 ? `rgba(255,236,205,${rnd() * (T.dark ? 0.05 : 0.16)})` : `rgba(96,54,18,${rnd() * 0.12})`, bx, py, bw, c.g);
        }
        wash(g, ink(T, 0.42), x, py, w, 1.1); wash(g, `rgba(255,242,218,${T.dark ? 0.10 : 0.55})`, x, py + 1.1, w, 0.9); wash(g, ink(T, 0.10), x, py + c.g - 2.5, w, 2.5);
        wash(g, ink(T, 0.42), end - 0.5, py, 1, c.g);
        for (const o of [-4.5, 4.5]) for (const q of [0.26, 0.74]) { g.fillStyle = ink(T, 0.42); g.beginPath(); g.arc(end + o, py + c.g * q, 1, 0, TAU); g.fill(); }
      }
      g.restore();
      inside(g, K, [x, y, w, h, 5], ink(T, 0.5), 9, 2.5, 5);
      const X = x - 4, Y = y - 4, W = w + 8, H = h + 8;
      timber(g, K, X, Y, W, H, 9, 6, T, night(T, 0.12), T.dark ? A.wood : A.honey);
      for (const px of [X + 4.7, X + W - 4.7]) for (const py of [Y + 4.7, Y + H - 4.7]) stud(g, K, px, py, 2, T);
      fallen(g, T, [['leaf3', X + W - 15, Y + H - 15, 24, 0.7], ['leaf2', X + W - 36, Y + H - 7, 17, 2.3]]);
    },
    lane: railway,
    hood: (g, x, y, w, h, side, T) => shelter(g, x, y, w, h, side, T, T.art.roof, 0.22),
    siding: board,
    wheels: ['#8d8780', '#4c4641', '#231f1c'],
    skin: 'grain',
    bolts: true,
    blooms: ['leaf1', 'leaf2', 'leaf3'],
  };
  // ---------- Winter Frost: clear ice under settled snow ----------
  const snow = (T, name) => evening(T, name, '#c6d9e7'); // pale blue at night
  /** Snow settled along a top edge. */
  function settle(g, T, name, x, y, w, h) { g.save(); shadow(g, scaleOf(g), ink(T, 0.34), 1.8, 0.4, 1.2); g.drawImage(snow(T, name), x, y, w, h); g.restore(); }
  /** Ice in a box, or in a ring `t` wide: clouds and fine cracks inside, bright bevelled edges. */
  function ice(g, K, b, T, colors, { t = 0, from = 0, cloud = 0.7, size = 300, lift = 3 } = {}) {
    const [x, y, w, h, r0] = b, hole = [x + t, y + t, w - 2 * t, h - 2 * t, Math.max(4, r0 - t * 0.5)], shape = () => { g.beginPath(); box(g, ...b); if (t) box(g, ...hole); };
    const gr = g.createLinearGradient(x, y, x + w * 0.4, y + h); colors.forEach((c, i) => gr.addColorStop(i / (colors.length - 1), c));
    g.save(); if (lift) shadow(g, K, ink(T, 0.34), lift * 2.2, lift * 0.3, lift); shape(); g.fillStyle = gr; g.fill('evenodd'); g.restore();
    g.save(); shape(); g.clip('evenodd');
    g.save(); g.globalAlpha = cloud; tile(g, T.art.ice, x, y, w, h, size, false, from); g.restore();
    if (t) { inside(g, K, b, `rgba(30,84,120,${T.dark ? 0.55 : 0.42})`, 2.6, -1.1, -1.5); inside(g, K, b, `rgba(255,255,255,${T.dark ? 0.62 : 1})`, 1.6, 1.2, 1.4); }
    if (t) for (const [c, d] of [[`rgba(20,62,94,${T.dark ? 0.6 : 0.42})`, -1.2], [`rgba(255,255,255,${T.dark ? 0.4 : 0.95})`, 1]]) { g.save(); shadow(g, K, c, 2, d, d * 1.2); g.fillStyle = colors[0]; g.beginPath(); box(g, ...hole); g.fill(); g.restore(); }
    if (t) { g.strokeStyle = `rgba(255,255,255,${T.dark ? 0.26 : 0.75})`; g.lineWidth = 1; g.beginPath(); box(g, x + t * 0.5, y + t * 0.5, w - t, h - t, r0 - t * 0.2); g.stroke(); } // light caught inside
    g.restore();
  }
  const ICE = (T) => (T.dark ? ['#4d8099', '#2c5670', '#3d6f8a'] : ['#cfe7f3', '#9fc9de', '#bcdcea']), STEEL = (T) => (T.dark ? ['#e2eef5', '#8ba6b6', '#3f5766'] : ['#ffffff', '#a9bfcc', '#5f7a8a']);
  const WINTER = {
    frame(g, x, y, w, h, t, T) { ice(g, scaleOf(g), [x, y, w, h, 11], T, ICE(T), { t, size: 220 }); },
    over(g, x, y, w, h, T) {
      const s = Math.min(46, w * 0.13);
      g.save(); g.globalAlpha = T.dark ? 0.5 : 0.72; for (const side of [1, -1]) { g.save(); g.translate(side > 0 ? x + 10 : x + w - 10, y + 10); g.scale(side, 1); g.drawImage(T.art.frost, 0, 0, s, s); g.restore(); } g.restore();
      settle(g, T, 'cap3', x + 1, y - 5.5, w - 2, 14.5);
    },
    yard(g, x, y, w, h, T, c) {
      const K = scaleOf(g);
      ice(g, K, [x, y, w, h, 12], T, T.dark ? ['#2f536b', '#1f3e54', '#264a61'] : ['#bcd9e8', '#9dc4d9', '#b0d1e2'], { cloud: T.dark ? 0.34 : 0.8, size: 420, lift: 0 });
      g.save(); g.beginPath(); box(g, x, y, w, h, 12); g.clip(); g.lineCap = 'round'; // two old skate marks
      for (const o of [0, 5]) for (const [k, d] of [[`rgba(255,255,255,${T.dark ? 0.12 : 0.7})`, 0], [ink(T, T.dark ? 0.2 : 0.07), 1]]) { g.strokeStyle = k; g.lineWidth = 1; g.beginPath(); g.moveTo(x - 5, y + h * 0.80 + o + d); g.bezierCurveTo(x + w * 0.3, y + h * 0.62 + o + d, x + w * 0.62, y + h * 0.88 + o + d, x + w + 5, y + h * 0.42 + o * 1.6 + d); g.stroke(); }
      g.restore();
      inside(g, K, [x, y, w, h, 12], ink(T, 0.38), 9, 2, 5);
      const B = 15, X = x - 5, Y = y - 6, W = w + 10, H = h + 12, L = 240, V = [snow(T, 'bankUp'), snow(T, 'bank')];
      const ring = document.createElement('canvas'), k = K, q = ring.getContext('2d'); ring.width = Math.ceil((W + 12) * k); ring.height = Math.ceil((H + 12) * k); q.scale(k, k); q.translate(6 - X, 6 - Y);
      q.save(); q.beginPath(); box(q, X, Y, W, H, 13); q.clip();
      for (const [px, from] of [[X, 0], [X + W - B, 90]]) for (let p = Y - from; p < Y + H; p += L) q.drawImage(V[0], px, p, B, L);
      for (const [py, from] of [[Y, 40], [Y + H - B, 150]]) for (let p = X - from; p < X + W; p += L) q.drawImage(V[1], p, py, L, B);
      q.restore(); for (const [px, py, a] of [[X + 10, Y + 9, 0], [X + W - 10, Y + 9, 1.4], [X + 10, Y + H - 9, 5.4], [X + W - 10, Y + H - 9, 2]]) { q.save(); q.translate(px, py); q.scale(a % 2 > 1 ? -1 : 1, 1); q.drawImage(snow(T, 'mound'), -12.5, -12.5, 25, 25); q.restore(); }
      g.save(); shadow(g, K, ink(T, 0.40), 4, 0.8, 2.4); g.drawImage(ring, X - 6, Y - 6, ring.width / k, ring.height / k); g.restore();
    },
    lane(g, x, y, w, h, off, T, rnd) {
      const K = scaleOf(g), half = h / 2 - 1, gr = g.createLinearGradient(0, y - half - 3, 0, y + half + 5);
      gr.addColorStop(0, ink(T, 0)); gr.addColorStop(0.25, ink(T, 0.10)); gr.addColorStop(0.8, ink(T, 0.10)); gr.addColorStop(1, ink(T, 0)); wash(g, gr, x + 6, y - half - 3, w - 12, half * 2 + 8);
      const n = Math.round((w - 12) / 13.2), step = (w - 12) / n, tie = T.dark ? ['#7793a5', '#4a6679'] : ['#d6e3eb', '#9db5c3'];
      for (let i = 0; i <= n; i++) { // frosted sleepers
        const b = [x + 6 + i * step - 3.2, y - half + rnd(), 6.4, half * 2 - 1 - rnd(), 1.8], c = g.createLinearGradient(b[0], 0, b[0] + 6.4, 0); tie.forEach((v, j) => c.addColorStop(j, v));
        g.save(); shadow(g, K, ink(T, 0.40), 2.4, 0.7, 2); g.fillStyle = c; g.beginPath(); box(g, ...b); g.fill(); g.restore();
        inside(g, K, b, `rgba(255,255,255,${T.dark ? 0.45 : 0.95})`, 1, 0.7, 0.9); inside(g, K, b, ink(T, 0.4), 1.2, -0.6, -0.8);
      }
      for (const s of [-1, 1]) rod(g, K, x + 3, y + s * off, w - 6, 3.2, T, STEEL(T));
    },
    hood: (g, x, y, w, h, side, T) => shelter(g, x, y, w, h, side, T, snow(T, 'tunnel'), 0.12),
    siding(g, x, y, w, h, off, T, i) {
      const K = scaleOf(g), b = [x, y, w, h, 10], cy = y + h / 2 - 5;
      ice(g, K, b, T, T.dark ? ['#34596f', '#23435a'] : ['#e3f0f7', '#c3dce9'], { from: 80 * i + 20, cloud: T.dark ? 0.25 : 0.6, size: 260 });
      inside(g, K, b, `rgba(255,255,255,${T.dark ? 0.42 : 1})`, 1.6, 1, 1.2); inside(g, K, b, `rgba(30,84,120,${T.dark ? 0.6 : 0.36})`, 2.6, -1, -1.6);
      rod(g, K, x + 9, cy, w - 18, 3.4, T, STEEL(T)); for (const px of [x + 9, x + w - 9]) { g.save(); g.translate(px, cy); g.rotate(Math.PI / 2); rod(g, K, -4.6, 0, 9.2, 3.6, T, STEEL(T)); g.restore(); }
      settle(g, T, 'cap2', x + 3, y - 3.5, w - 6, 9);
    },
    top(g, x, y, w, T) { settle(g, T, w < 50 ? 'cap1' : 'cap2', x + 1, y - 2.6, w - 2, 7.2); }, // a little snow riding on each cart
    wheels: ['#a3b4bf', '#566873', '#25323b'],
    blooms: ['flake1', 'flake2', 'flake3'],
  };
  // ---------- Candy Shop: pastel twists, sugared drops and icing ----------
  const sweet = (T, name) => evening(T, name, '#cdbfd8'), DROPS = 5;
  function drop(g, T, k, x, y, r) { const img = sweet(T, 'drops'), s = img.height, d = r * 1.09; g.save(); shadow(g, scaleOf(g), ink(T, 0.40), 2.4, 0.6, 1.8); g.drawImage(img, s * (k % DROPS), 0, s, s, x - d, y - d, d * 2, d * 2); g.restore(); }
  /** Where you are after walking `d` clockwise round a rounded box, and which side that is: 0 top, 1 right, 2 bottom, 3 left. */
  function round([X, Y, W, H, R], d) {
    const sides = [W - 2 * R, H - 2 * R], turn = Math.PI * R / 2, walk = [[X + R, Y, 1, 0], [X + W, Y + R, 0, 1], [X + W - R, Y + H, -1, 0], [X, Y + H - R, 0, -1]];
    for (let side = 0; side < 4; side++) {
      const len = sides[side % 2], [sx, sy, dx, dy] = walk[side]; if (d < len) return [sx + dx * d, sy + dy * d, side, 0]; d -= len;
      if (d < turn) { const a = d / R, ex = sx + dx * len, ey = sy + dy * len; return [ex + dx * R * Math.sin(a) - dy * R * (1 - Math.cos(a)), ey + dy * R * Math.sin(a) + dx * R * (1 - Math.cos(a)), side, a]; } d -= turn;
    }
    return [X + R, Y, 0, 0];
  }
  /** A stick of twisted candy along x or down y, `thick` wide. */
  function stick(g, T, name, x, y, len, thick, up = false) {
    const K = scaleOf(g), img = sweet(T, name), L = thick * (up ? img.height / img.width : img.width / img.height), [w, h] = up ? [thick, len] : [len, thick];
    g.save(); shadow(g, K, ink(T, 0.42), thick * 0.35, 0.6, thick * 0.2); g.fillStyle = T.dark ? '#a88fa6' : '#f3d5da'; g.beginPath(); box(g, x + 0.4, y + 0.4, w - 0.8, h - 0.8, thick / 2); g.fill(); g.restore();
    g.save(); g.beginPath(); box(g, x, y, w, h, thick / 2); g.clip(); for (let p = 0; p < len; p += L) g.drawImage(img, up ? x : x + p, up ? y + p : y, up ? thick : L, up ? L : thick); g.restore();
  }
  /** A slab of icing. */
  function iced(g, K, b, T, color, { size = 260, from = 0, lift = 3, soft = 1 } = {}) {
    const [x, y, w, h] = b;
    g.save(); if (lift) shadow(g, K, ink(T, 0.32), lift * 2, lift * 0.3, lift); g.fillStyle = color; g.beginPath(); box(g, ...b); g.fill(); g.restore();
    g.save(); g.beginPath(); box(g, ...b); g.clip(); g.globalCompositeOperation = 'multiply'; g.globalAlpha = soft; tile(g, T.art.icing, x, y, w, h, size, false, from); g.restore();
  }
  const CANDY = {
    frame(g, x, y, w, h, t, T) {
      const o = t * 0.06, k = t * 0.94;
      for (const px of [x + o, x + w - k - o]) stick(g, T, 'twistUp', px, y + 3, h - 6, k, true);
      for (const py of [y + o, y + h - k - o]) stick(g, T, 'twist', x + 3, py, w - 6, k);
    },
    over(g, x, y, w, h, T) { [[x + 6, y + 6, 1], [x + w - 6, y + 6, 0], [x + 6, y + h - 6, 0], [x + w - 6, y + h - 6, 2]].forEach(([px, py, k]) => drop(g, T, k, px, py, 8.6)); },
    yard(g, x, y, w, h, T, c, rnd) {
      const K = scaleOf(g), b = [x, y, w, h, 13];
      iced(g, K, b, T, T.dark ? '#4a313a' : '#fbe3e8', { size: Math.max(w, h) + 8, lift: 0, soft: T.dark ? 0.8 : 0.75 });
      const hue = T.dark ? ['#b9788d', '#9680b8', '#7590bd', '#7fac9f'] : ['#ee9db6', '#bfa2e2', '#97b9ea', '#a5dccb'];
      for (let i = 0; i < 16; i++) { // a few sprinkles, one to each patch of the yard
        const px = x + w * ((i % 4) + 0.18 + rnd() * 0.64) / 4, py = y + h * (Math.floor(i / 4) + 0.18 + rnd() * 0.64) / 4;
        g.save(); shadow(g, K, ink(T, 0.35), 1, 0.4, 0.9); g.translate(px, py); g.rotate(rnd() * 3.14); g.fillStyle = hue[i % 4]; g.beginPath(); box(g, -3.4, -1, 6.8, 2, 1); g.fill(); g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); box(g, -2.6, -0.7, 5.2, 0.6, 0.3); g.fill(); g.restore();
      }
      inside(g, K, b, ink(T, 0.38), 8, 1.8, 4);
      const X = x + 1, Y = y, W = w - 2, H = h, R = 12, r = 5.3; // sugared drops all round
      const sides = [W - 2 * R, H - 2 * R], turn = Math.PI * R / 2, total = 2 * (sides[0] + sides[1]) + 4 * turn, n = Math.round(total / (r * 2.02) / 6) * 6;
      const order = [0, 4, 1, 4, 2, 4];
      for (let i = 0; i < n; i++) {
        const [px, py] = round([X, Y, W, H, R], total * i / n);
        drop(g, T, order[i % 6], px, py, r);
      }
    },
    lane(g, x, y, w, h, off, T, rnd) {
      const K = scaleOf(g), half = h / 2 - 1, n = Math.round((w - 12) / 13.2), step = (w - 12) / n, c = T.dark ? ['#a5775a', '#6d4a38'] : ['#efc99a', '#cf9a68'];
      iced(g, K, [x + 4, y - half + 1, w - 8, half * 2 - 2, 6], T, T.dark ? '#3a2830' : '#f7e3dc', { lift: 0, soft: 0.6 }); inside(g, K, [x + 4, y - half + 1, w - 8, half * 2 - 2, 6], ink(T, 0.3), 4, 1, 2);
      for (let i = 0; i <= n; i++) { // wafer fingers for sleepers
        const b = [x + 6 + i * step - 3.3, y - half + rnd() * 0.8, 6.6, half * 2 - 1 - rnd() * 0.8, 1.8], gr = g.createLinearGradient(b[0], 0, b[0] + 6.6, 0); c.forEach((v, j) => gr.addColorStop(j, v));
        g.save(); shadow(g, K, ink(T, 0.36), 2.2, 0.7, 1.8); g.fillStyle = gr; g.beginPath(); box(g, ...b); g.fill(); g.restore();
        inside(g, K, b, `rgba(255,246,230,${T.dark ? 0.35 : 0.8})`, 1, 0.7, 0.8); inside(g, K, b, 'rgba(110,62,30,.42)', 1.1, -0.6, -0.8);
      }
      for (const s of [-1, 1]) stick(g, T, 'cane', x + 3, y + s * off - 2, w - 6, 4);
    },
    hood: (g, x, y, w, h, side, T) => shelter(g, x, y, w, h, side, T, sweet(T, 'tunnel'), 0.06),
    siding(g, x, y, w, h, off, T, i) {
      const K = scaleOf(g), b = [x, y, w, h, 11], cy = y + h / 2 - 5;
      iced(g, K, b, T, T.dark ? '#573b45' : ['#fdf0ec', '#f6effb', '#edf3fc'][i % 3], { size: w * 1.6, from: w * 0.2 * (i % 3) });
      inside(g, K, b, `rgba(255,255,255,${T.dark ? 0.26 : 1})`, 1.8, 1, 1.3); inside(g, K, b, ink(T, T.dark ? 0.5 : 0.28), 3, -1.2, -1.8);
      stick(g, T, 'cane', x + 9, cy - 2.4, w - 18, 4.8);
    },
    wheels: ['#fff0f3', '#e9a3b8', '#a8607a'],
    blooms: ['sweet1', 'sweet2', 'sweet3'],
  };
  // ---------- Zen Stone: raked sand, river stones, moss and bamboo ----------
  const calm = (T, name) => evening(T, name, '#99948e');
  const SLAB = (T) => (T.dark ? T.art.basalt : T.art.stone);
  /** A bamboo cane lying along x. */
  function cane(g, T, x, y, len, thick) {
    const K = scaleOf(g), img = evening(T, 'bamboo', '#c9c6b4'), h = thick * 1.25, L = h * img.width / img.height;
    g.save(); shadow(g, K, ink(T, 0.45), 2, 0.6, 1.8); g.fillStyle = '#8f9a50'; g.beginPath(); box(g, x, y - thick / 2, len, thick, 1.2); g.fill(); g.restore();
    g.save(); g.beginPath(); g.rect(x, y - h, len, h * 2); g.clip(); for (let p = 0; p < len; p += L) g.drawImage(img, x + p, y - h / 2, L, h); g.restore();
  }
  const ZEN = {
    frame(g, x, y, w, h, t, T) { // blocks of stone, their joints a little uneven
      const K = scaleOf(g), b = [x, y, w, h, 12], hole = [x + t, y + t, w - 2 * t, h - 2 * t, 6], ring = () => { g.beginPath(); box(g, ...b); box(g, ...hole); };
      g.save(); shadow(g, K, ink(T, 0.36), 7, 1.4, 4); ring(); g.fillStyle = T.dark ? '#54514c' : '#c9c2b5'; g.fill('evenodd'); g.restore();
      g.save(); ring(); g.clip('evenodd'); tile(g, SLAB(T), x, y, w, h, 190, false, 30);
      inside(g, K, b, ink(T, T.dark ? 0.7 : 0.46), 3, -1.3, -1.8); inside(g, K, b, `rgba(255,252,244,${T.dark ? 0.30 : 0.95})`, 2, 1.2, 1.4);
      for (const [c, d] of [[ink(T, 0.5), -1.4], [`rgba(255,252,244,${T.dark ? 0.18 : 0.8})`, 1]]) { g.save(); shadow(g, K, c, 2.2, d, d * 1.2); g.fillStyle = '#888'; g.beginPath(); box(g, ...hole); g.fill(); g.restore(); }
      const joint = (px, py, up) => { for (const [c, o] of [[ink(T, T.dark ? 0.75 : 0.5), 0], [`rgba(255,252,244,${T.dark ? 0.16 : 0.75})`, 1]]) wash(g, c, up ? px + o : px, up ? py : py + o, up ? 1 : t, up ? t : 1); };
      for (const f of [0.24, 0.53, 0.79]) { joint(x + w * f, y, true); joint(x + w * (1 - f + 0.03), y + h - t, true); }
      for (const f of [0.36, 0.69]) { joint(x, y + h * f, false); joint(x + w - t, y + h * (1 - f + 0.02), false); }
      g.restore();
    },
    over() {},
    yard(g, x, y, w, h, T, c, rnd) {
      const K = scaleOf(g), b = [x, y, w, h, 13], A = T.art, S = Math.min(34, w * 0.095), rocks = [[x + w - S * 0.92, y + S * 0.88, S], [x + S * 0.86, y + h - S * 0.84, S * 0.92]];
      const gr = g.createLinearGradient(x, y, x + w * 0.3, y + h); (T.dark ? ['#45413a', '#38342e'] : ['#ece1cd', '#dfd1ba']).forEach((v, i) => gr.addColorStop(i, v));
      g.fillStyle = gr; g.beginPath(); box(g, ...b); g.fill();
      const sand = document.createElement('canvas'), q = sand.getContext('2d'); sand.width = Math.ceil(w * K); sand.height = Math.ceil(h * K); q.scale(K, K); q.translate(-x, -y); // the raking, first on its own
      const L = 336, M = L * A.rake.height / A.rake.width; for (let px = x; px < x + w; px += L) for (let py = y; py < y + h; py += M) q.drawImage(A.rake, px, py, L, M);
      for (const [px, py, s] of rocks) q.drawImage(A.rings, px - s * 1.75, py - s * 1.75, s * 3.5, s * 3.5);
      g.save(); g.beginPath(); box(g, ...b); g.clip(); g.globalCompositeOperation = 'hard-light'; g.globalAlpha = T.dark ? 0.55 : 0.62; g.drawImage(sand, x, y, w, h); g.restore();
      inside(g, K, b, ink(T, 0.42), 9, 2, 5);
      for (const [px, py, s] of rocks) { g.save(); shadow(g, K, ink(T, 0.5), 5, 1.6, 3.6); g.drawImage(calm(T, 'rock'), px - s / 2, py - s / 2, s, s); g.restore(); }
      const path = [x + 1, y + 0.5, w - 2, h - 1, 11], total = 2 * (path[2] + path[3]) - 8 * 11 + Math.PI * 22, img = calm(T, 'pebbles'), cw = img.width / 6, rows = [img.height * 3 / 8, img.height * 5 / 8]; // river stones all round
      const n = Math.round(total / 13.4);
      for (let i = 0; i < n; i++) {
        const [px, py, side, a] = round(path, total * (i + 0.5) / n), up = (side + (a > Math.PI / 4 ? 1 : 0)) % 2, k = (i * 5 + Math.floor(i / 6)) % 6, s = 0.94 + rnd() * 0.12, dw = 16.4 * s, dh = dw * rows[up] / cw;
        g.save(); shadow(g, K, ink(T, 0.46), 2.6, 0.8, 2); g.translate(px, py); g.rotate((rnd() - 0.5) * 0.3 + (a > Math.PI / 4 ? a - Math.PI / 2 : a)); g.drawImage(img, k * cw, up ? rows[0] : 0, cw, rows[up], -dw / 2, -dh / 2, dw, dh); g.restore();
      }
    },
    lane(g, x, y, w, h, off, T, rnd) {
      const K = scaleOf(g), half = h / 2 - 1, n = Math.round((w - 12) / 13.2), step = (w - 12) / n;
      const gr = g.createLinearGradient(0, y - half - 3, 0, y + half + 5); gr.addColorStop(0, ink(T, 0)); gr.addColorStop(0.25, ink(T, 0.12)); gr.addColorStop(0.8, ink(T, 0.12)); gr.addColorStop(1, ink(T, 0)); wash(g, gr, x + 6, y - half - 3, w - 12, half * 2 + 8);
      for (let i = 0; i <= n; i++) { // stone sleepers
        const b = [x + 6 + i * step - 3.4 + (rnd() - 0.5) * 0.6, y - half + rnd() * 1.2, 6.8, half * 2 - 1 - rnd() * 1.2, 2.4];
        g.save(); shadow(g, K, ink(T, 0.42), 2.4, 0.8, 2); g.fillStyle = '#9d968a'; g.beginPath(); box(g, ...b); g.fill(); g.restore();
        g.save(); g.beginPath(); box(g, ...b); g.clip(); tile(g, SLAB(T), ...b.slice(0, 4), 130, false, i * 41 % 130); wash(g, `rgba(${rnd() < 0.5 ? '255,250,238' : '50,40,28'},${0.06 + rnd() * 0.10})`, ...b.slice(0, 4)); g.restore();
        inside(g, K, b, `rgba(255,252,244,${T.dark ? 0.28 : 0.8})`, 1, 0.7, 0.8); inside(g, K, b, ink(T, 0.45), 1.3, -0.7, -0.9);
      }
      for (const s of [-1, 1]) cane(g, T, x + 3, y + s * off, w - 6, 3.6);
    },
    hood: (g, x, y, w, h, side, T) => shelter(g, x, y, w, h, side, T, calm(T, 'tunnel'), 0.06),
    siding(g, x, y, w, h, off, T, i) {
      const K = scaleOf(g), b = [x, y, w, h, 11], cy = y + h / 2 - 5;
      g.save(); shadow(g, K, ink(T, 0.34), 6, 1, 3.5); g.fillStyle = T.slab[1]; g.beginPath(); box(g, ...b); g.fill(); g.restore();
      g.save(); g.beginPath(); box(g, ...b); g.clip(); tile(g, SLAB(T), x, y, w, h, 200, false, 60 * i + 10); if (!T.dark) wash(g, 'rgba(255,250,238,.34)', x, y, w, h); g.restore();
      inside(g, K, b, `rgba(255,252,244,${T.dark ? 0.26 : 0.95})`, 1.8, 1, 1.3); inside(g, K, b, ink(T, T.dark ? 0.6 : 0.4), 2.8, -1.1, -1.7);
      cane(g, T, x + 10, cy, w - 20, 4);
    },
    wheels: ['#9a917f', '#5f584b', '#2f2a22'],
    skin: 'skin',
    blooms: ['lotus1', 'lotus2', 'lotus3'],
  };
  // ---------- Neon: glass tubes in brushed metal ----------
  const PINK = '#ff4fb8', CYAN = '#25d3f5', VIOLET = '#9a6bff';
  const METAL = (T) => (T.dark ? ['#6d6690', '#3a3458', '#544d78'] : ['#d3cfe4', '#918ab0', '#b9b4d0']), GLASS = (T) => (T.dark ? ['#1b1535', '#110d24'] : ['#2c2350', '#1e173c']);
  /** A lit glass tube along `path`, `w` thick, its light spilling on whatever is behind it. */
  function light(g, K, path, color, w, spill = 1) {
    const pale = { [PINK]: '#ffd9f0', [CYAN]: '#dcfaff', [VIOLET]: '#ebe0ff' }[color] || '#ffffff', draw = (c, width, a = 1) => { g.globalAlpha = a; g.strokeStyle = c; g.lineWidth = width; g.beginPath(); path(); g.stroke(); };
    g.save(); g.lineCap = g.lineJoin = 'round';
    g.save(); shadow(g, K, color, 15 * spill, 0, 0); draw(color, w * 1.5, 0.55); shadow(g, K, color, 6 * spill, 0, 0); draw(color, w * 1.2, 0.8); g.restore();
    draw('rgba(255,255,255,.34)', w + 1.3); draw(color, w); draw(pale, w * 0.56); draw('#ffffff', w * 0.24, 0.95); g.restore();
  }
  /** Brushed metal in the shape that `path` makes, with bright bevelled edges. */
  function brushed(g, K, b, T, { t = 0, lift = 3, from = 0 } = {}) {
    const [x, y, w, h, r0] = b, hole = [x + t, y + t, w - 2 * t, h - 2 * t, Math.max(4, r0 - t * 0.6)], shape = () => { g.beginPath(); box(g, ...b); if (t) box(g, ...hole); };
    const gr = g.createLinearGradient(x, y, x + w, y + h); [0, 1, 2, 1, 0, 1, 2].forEach((k, i) => gr.addColorStop(i / 6, METAL(T)[k]));
    g.save(); shadow(g, K, ink(T, 0.42), lift * 2.2, lift * 0.3, lift); shape(); g.fillStyle = gr; g.fill('evenodd'); g.restore();
    g.save(); shape(); g.clip('evenodd'); g.save(); g.globalCompositeOperation = 'multiply'; tile(g, T.art.metal, x, y, w, h, 170, false, from); g.restore();
    inside(g, K, b, 'rgba(14,8,40,.62)', 2.4, -1, -1.4); inside(g, K, b, `rgba(255,255,255,${T.dark ? 0.5 : 0.95})`, 1.4, 1, 1.2);
    if (t) for (const [c, d] of [['rgba(14,8,40,.7)', -1.2], [`rgba(255,255,255,${T.dark ? 0.3 : 0.75})`, 0.9]]) { g.save(); shadow(g, K, c, 1.8, d, d * 1.2); g.fillStyle = '#777'; g.beginPath(); box(g, ...hole); g.fill(); g.restore(); }
    g.restore();
  }
  /** The little clips that hold a tube, standing across it. */
  function clips(g, K, T, at, w) {
    for (const [px, py, up] of at) { const [cw, ch] = up ? [w + 3.4, 3] : [3, w + 3.4], b = [px - cw / 2, py - ch / 2, cw, ch, 1.2], gr = g.createLinearGradient(b[0], b[1], b[0] + (up ? 0 : cw), b[1] + (up ? ch : 0)); METAL(T).slice(0, 2).forEach((c, i) => gr.addColorStop(i, c)); g.save(); shadow(g, K, 'rgba(8,4,26,.7)', 1.6, 0.4, 1); g.fillStyle = gr; g.beginPath(); box(g, ...b); g.fill(); g.restore(); inside(g, K, b, 'rgba(255,255,255,.7)', 0.8, 0.5, 0.6); }
  }
  /** Smoked glass, lit from its edge by the tube round it. */
  function smoked(g, K, b, T, color, depth) {
    const [x, y, w, h] = b, gr = g.createLinearGradient(x, y, x + w * 0.3, y + h); GLASS(T).forEach((c, i) => gr.addColorStop(i, c));
    g.fillStyle = gr; g.beginPath(); box(g, ...b); g.fill(); inside(g, K, b, color, depth, 0, 0);
  }
  const NEON = {
    frame(g, x, y, w, h, t, T) {
      const K = scaleOf(g), m = t * 0.52; brushed(g, K, [x, y, w, h, 12], T, { t });
      light(g, K, () => box(g, x + m, y + m, w - m * 2, h - m * 2, 8), PINK, 2.7, 0.9);
      clips(g, K, T, [0.22, 0.5, 0.78].flatMap((f) => [[x + w * f, y + m, false], [x + w * f, y + h - m, false]]).concat([0.32, 0.68].flatMap((f) => [[x + m, y + h * f, true], [x + w - m, y + h * f, true]])), 2.7);
    },
    over() {},
    yard(g, x, y, w, h, T, c) {
      const K = scaleOf(g), b = [x + 4, y + 4, w - 8, h - 8, 11];
      smoked(g, K, b, T, 'rgba(154,107,255,.62)', 30);
      g.save(); g.beginPath(); box(g, ...b); g.clip(); // a faint grid, one square to a cell, and two soft reflections
      g.strokeStyle = 'rgba(130,190,255,.13)'; g.lineWidth = 0.8; g.beginPath(); for (let px = c.x - c.g * 9; px < x + w; px += c.g) if (px > x) { g.moveTo(px, y); g.lineTo(px, y + h); } for (let py = c.y - c.g * 9; py < y + h; py += c.g) if (py > y) { g.moveTo(x, py); g.lineTo(x + w, py); } g.stroke();
      for (const [f, k] of [[0.06, 0.13], [0.25, 0.04]]) { const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, 'rgba(225,215,255,.075)'); gr.addColorStop(0.7, 'rgba(225,215,255,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(x + w * (f + 0.22), y); g.lineTo(x + w * (f + 0.22 + k), y); g.lineTo(x + w * (f - 0.22 + k), y + h); g.lineTo(x + w * (f - 0.22), y + h); g.fill(); }
      g.restore();
      brushed(g, K, [x - 3, y - 3, w + 6, h + 6, 15], T, { t: 9, from: 40 });
      const m = 1.6; light(g, K, () => box(g, x + m, y + m, w - m * 2, h - m * 2, 11.5), VIOLET, 2.7);
      clips(g, K, T, [0.2, 0.5, 0.8].flatMap((f) => [[x + w * f, y + m, false], [x + w * f, y + h - m, false]]).concat([0.25, 0.5, 0.75].flatMap((f) => [[x + m, y + h * f, true], [x + w - m, y + h * f, true]])), 2.7);
    },
    lane(g, x, y, w, h, off, T) {
      const K = scaleOf(g), half = h / 2 - 1, b = [x + 4, y - half, w - 8, half * 2, 6];
      g.save(); shadow(g, K, ink(T, 0.4), 5, 0.8, 2.6); g.fillStyle = GLASS(T)[1]; g.beginPath(); box(g, ...b); g.fill(); g.restore(); smoked(g, K, b, T, 'rgba(37,211,245,.42)', 11);
      const n = Math.round((w - 16) / 13.2), step = (w - 16) / n, gr = g.createLinearGradient(0, y - half, 0, y + half); ['#8f88b4', '#57507c', '#8f88b4'].forEach((c, i) => gr.addColorStop(i / 2, c));
      for (let i = 0; i <= n; i++) { const s = [x + 8 + i * step - 1.8, y - half + 3, 3.6, half * 2 - 6, 1.6]; g.save(); shadow(g, K, 'rgba(6,3,20,.7)', 2, 0.5, 1.4); g.fillStyle = gr; g.beginPath(); box(g, ...s); g.fill(); g.restore(); inside(g, K, s, 'rgba(255,255,255,.45)', 0.8, 0.6, 0.6); }
      for (const s of [-1, 1]) light(g, K, () => { g.moveTo(x + 5, y + s * off); g.lineTo(x + w - 5, y + s * off); }, CYAN, 2.3, 0.7);
    },
    hood(g, x, y, w, h, side, T) {
      shelter(g, x, y, w, h, side, T, T.dark ? evening(T, 'tunnel', '#a9a2c8') : T.art.tunnel, 0);
      const H = h + 3, W = H * T.art.tunnel.width / T.art.tunnel.height, px = side > 0 ? x - 1 + W * 0.816 : x + w + 1 - W * 0.816; light(g, scaleOf(g), () => { g.moveTo(px, y - 1.5 + H * 0.15); g.lineTo(px, y - 1.5 + H * 0.85); }, CYAN, 2.5, 0.8);
    },
    siding(g, x, y, w, h, off, T, i) {
      const K = scaleOf(g), b = [x, y, w, h, 12], cy = y + h / 2 - 5;
      smoked(g, K, [x + 2, y + 2, w - 4, h - 4, 10], T, 'rgba(154,107,255,.42)', 14); brushed(g, K, b, T, { t: 2.4, from: 50 * i });
      light(g, K, () => { g.moveTo(x + 13, cy); g.lineTo(x + w - 13, cy); }, CYAN, 2.3, 0.7); clips(g, K, T, [[x + 12, cy, false], [x + w - 12, cy, false]], 2.6);
    },
    wheels: ['#d8d4ea', '#7d769e', '#2f2950'],
    glow: true,
    blooms: ['star1', 'star2', 'star3'],
  };
  const BOARD = { garden: GARDEN, classic: CLASSIC, cabin: CABIN, winter: WINTER, candy: CANDY, zen: ZEN, neon: NEON };

  // ---------- Carts ----------
  /** The same cart as looks.js draws, glazed: `c` holds its colors, `arrow` draws its arrow. */
  function drawCart(g, hex, T, { x, y, w, h, horiz, size, inset, c, arrow, mix }) {
    const K = scaleOf(g), r = Math.min(9, size * 0.24), wl = Math.min(9.5, size * 0.24), wt = 4.6;
    for (const f of [0.2, 0.8]) for (const s of [0, 1]) { // bronze wheels
      const bx = horiz ? x + w * f - wl / 2 : s ? x + w - 1.8 : x - wt + 1.8, by = horiz ? (s ? y + h - 1.4 : y - wt + 1.8) : y + h * f - wl / 2, ww = horiz ? wl : wt, wh = horiz ? wt : wl;
      g.save(); shadow(g, K, ink(T, 0.4), 2, 0.5, 1.5); const gr = g.createLinearGradient(bx, by, bx + ww, by + wh); BOARD[T.id].wheels.forEach((v, i) => gr.addColorStop(i / 2, v)); g.fillStyle = gr; g.beginPath(); box(g, bx, by, ww, wh, 2.2); g.fill(); g.restore();
    }
    if (BOARD[T.id].glow) { g.save(); shadow(g, K, mix(hex, 0.28), 11, 0, 0); g.fillStyle = hex; g.beginPath(); box(g, x, y, w, h, r); g.fill(); g.restore(); }
    g.save(); shadow(g, K, ink(T, 0.46), 5, 1.4, 4); g.fillStyle = mix(hex, -0.42); g.beginPath(); box(g, x, y, w, h + 2, r); g.fill(); g.restore();
    const body = [x, y, w, h, r];
    const gr = g.createLinearGradient(x, y, x + w * 0.35, y + h); gr.addColorStop(0, mix(hex, 0.20)); gr.addColorStop(0.5, hex); gr.addColorStop(1, mix(hex, -0.12));
    g.fillStyle = gr; g.beginPath(); box(g, ...body); g.fill();
    const skin = T.art[BOARD[T.id].skin]; // paper or the like, over the paint
    if (skin) { g.save(); g.beginPath(); box(g, ...body); g.clip(); g.globalCompositeOperation = 'multiply'; tile(g, skin, x, y, w, h, BOARD[T.id].skin === 'grain' ? 110 : 200, skin.mirror && !horiz, 50); g.restore(); }
    inside(g, K, body, 'rgba(30,14,4,.42)', 3, -1.4, -2); inside(g, K, body, 'rgba(255,255,255,.75)', 2.2, 1.3, 1.6);
    g.strokeStyle = c.edge; g.lineWidth = 1; g.beginPath(); box(g, x + 0.3, y + 0.3, w - 0.6, h - 0.6, r); g.stroke();
    const bin = [x + inset, y + inset, w - inset * 2, h - inset * 2, 4.5];
    g.strokeStyle = 'rgba(255,255,255,.40)'; g.lineWidth = 1; g.beginPath(); box(g, bin[0] - 0.4, bin[1] - 0.2, bin[2] + 1.2, bin[3] + 1.4, 5); g.stroke();
    g.fillStyle = c.bin; g.beginPath(); box(g, ...bin); g.fill();
    inside(g, K, bin, 'rgba(50,26,8,.50)', 3.6, 1.4, 2.4);
    g.strokeStyle = mix(hex, -0.4); g.globalAlpha = 0.7; g.lineWidth = 0.9; g.beginPath(); box(g, ...bin); g.stroke(); g.globalAlpha = 1;
    if (BOARD[T.id].bolts) for (const px of [x + 4.4, x + w - 4.4]) for (const py of [y + 4.4, y + h - 4.4]) stud(g, K, px, py, 1.35, T);
    if (BOARD[T.id].top) BOARD[T.id].top(g, x, y, w, T);
    arrow();
  }

  /** What grows in the yard when a picture is finished. False: looks.js draws it. */
  function drawBloom(g, kind, s, T) {
    const names = BOARD[T.id].blooms, img = names && T.art[names[kind % names.length]];
    if (!img) return false;
    g.save(); shadow(g, scaleOf(g), ink(T, 0.4), 4, 1, 3); g.rotate(kind); g.drawImage(img, -s * 0.46, -s * 0.46, s * 0.92, s * 0.92); g.restore(); return true;
  }

  globalThis.SandArt = {
    load, ready, drawCart, drawBloom,
    drawFrame: (g, x, y, w, h, t, T) => BOARD[T.id].frame(g, x, y, w, h, t, T),
    drawOver: (g, x, y, w, h, T) => BOARD[T.id].over(g, x, y, w, h, T),
    drawYard: (g, x, y, w, h, T, grid, rnd) => BOARD[T.id].yard(g, x, y, w, h, T, grid, rnd),
    drawLane: (g, x, y, w, h, off, T, rnd) => BOARD[T.id].lane(g, x, y, w, h, off, T, rnd),
    drawHood: (g, x, y, w, h, side, T) => BOARD[T.id].hood(g, x, y, w, h, side, T),
    drawSiding: (g, x, y, w, h, off, T, i) => BOARD[T.id].siding(g, x, y, w, h, off, T, i),
  };
})();
