/* Sandfall: the themes.
 *
 * A theme changes everything around the sand: the picture frame and its glass,
 * the track and its tunnels, the yard, the carts, the sidings and what drifts
 * through the air. The landscapes keep their own colors, because the carts
 * have to match the sand. The page's scenery (behind the board) is in style.css.
 *
 * Nothing here runs every frame. game.js draws these once into hidden canvases
 * (on a new scene, a new theme or a new screen size) and then just copies them.
 *
 *   TOKENS            colors per theme, light and dark. Start here to retune.
 *   GROUND, EDGE      the yard's ground and what lines it
 *   FRAME, RAILS ...  the other pieces, one small function per theme
 *   drawCart          a cart from above
 *   drawPiece         one petal, leaf, sprinkle, snowflake... for particles
 *   drawBloom         what grows in the empty yard when a picture is finished
 *   drawPreview       the miniature in Settings
 */
(() => {
  'use strict';
  const { mulberry32, mix, mixRGB, DIRS } = globalThis.SandScenes;
  const TAU = Math.PI * 2;
  const Art = globalThis.SandArt; // pictures for some themes, once they have loaded (artwork.js)

  const LOOKS = [
    { id: 'classic', name: 'Classic Paper', description: 'Brass rails on warm paper' },
    { id: 'garden', name: 'Garden', description: 'A mown yard with a leafy hedge' },
    { id: 'candy', name: 'Candy Shop', description: 'Candy-cane rails on pink icing' },
    { id: 'cabin', name: 'Woodland Cabin', description: 'Plank yard and timber frame' },
    { id: 'winter', name: 'Winter Frost', description: 'Icy rails across fresh snow' },
    { id: 'zen', name: 'Zen Stone', description: 'Raked gravel and bamboo rails' },
    { id: 'neon', name: 'Neon', description: 'Glowing rails in a dark yard' },
  ];
  const lookById = (id) => LOOKS.find((l) => l.id === id) || LOOKS[0];

  // ---------- Colors ----------
  // ground: the yard, top and bottom. edge: what lines it (dark to light).
  // bed, sleeper, rail: the track. back: behind the sand, where it has drained.
  const LIGHT = {
    label: '#5a544b', pill: '#fffdf9', pillFull: '#f6dccf', pillText: '#5a544b', dotOn: '#7a7165', dotOff: '#ded2c0', line: '#d8cbb7',
    back: ['#e6dac6', '#d6c7ae'], glow: '255,244,220', glowA: 0.24, vignette: '70,45,20', shadow: '70,48,24', shadowK: 1, wheel: '#4a443d', slabText: '#5a544b', focus: '#3c3a36',
  };
  const DARK = {
    label: '#b9b0a2', pill: '#2f2a25', pillFull: '#5a382d', pillText: '#d8cebf', dotOn: '#d0c5b4', dotOff: '#554d44', line: '#4a433b',
    back: ['#1c1916', '#141210'], glow: '255,226,180', glowA: 0.13, vignette: '0,0,0', shadow: '0,0,0', shadowK: 2, wheel: '#8b8276', slabText: '#c6bcad', focus: '#fff0d7',
  };
  const TOKENS = {
    // card: the colors artwork.js gives the paper
    classic: {
      light: { ground: ['#f1e8d8', '#e6dac5'], edge: ['#cdbb9f', '#fffaf2', '#f6ecdd'], bed: ['#dccfb9', '#cbbb9f'], sleeper: '#ab9270', rail: '#a5833f', railHi: '#f7e3ab', frame: ['#fffdf8', '#efe4d2'], trim: '#c9a45c', slab: ['#fdf8ef', '#eee3d1'], hood: ['#f6ecdd', '#d6c5aa'], card: { frame: '#fffaf0', yard: '#f7ebd6', bed: '#eadbc1', kraft: ['#d8b88e', '#c6a276'] } },
      dark: { ground: ['#2f4654', '#263a47'], edge: ['#15232c', '#58707d', '#3d5563'], bed: ['#22343f', '#1b2a34'], sleeper: '#7b6448', rail: '#b08d4d', railHi: '#ecd397', frame: ['#42596a', '#2f4452'], trim: '#b8934f', slab: ['#34495a', '#283b48'], hood: ['#8d7253', '#5d4a34'], back: ['#17252f', '#111c25'], card: { frame: '#40535f', yard: '#2e414d', bed: '#21313b', kraft: ['#9c8060', '#84694b'] } },
    },
    garden: {
      light: { ground: ['#d7e5bb', '#c2d79f'], edge: ['#4f7c39', '#6f9d4d', '#9cc477'], bed: ['#d3bf9c', '#bda47c'], sleeper: '#8a6a45', rail: '#77705a', railHi: '#ece4c6', frame: ['#fbf6e6', '#e6dcc0'], trim: '#6f9a4c', slab: ['#efe3c8', '#dccba6'], hood: ['#8fbb68', '#55823f'], back: ['#dde0c4', '#cbd0ab'] },
      dark: { ground: ['#33462f', '#293a27'], edge: ['#1d3a1e', '#3c6a38', '#5f9150'], bed: ['#40382a', '#322b20'], sleeper: '#68543a', rail: '#9c9578', railHi: '#e2dcbc', frame: ['#4a4533', '#353124'], trim: '#5f9150', slab: ['#40392a', '#312c20'], hood: ['#4b7a42', '#264a27'], back: ['#191d14', '#11140e'] },
    },
    candy: {
      light: { ground: ['#fde6ec', '#f8d2de'], edge: ['#e3a3b7', '#ffffff', '#fff1f5'], bed: ['#f0d4a8', '#dfb682'], sleeper: '#a66a43', rail: '#dc3f66', railHi: '#ffffff', frame: ['#ffffff', '#fbdfe8'], trim: '#e2496f', slab: ['#fff4e4', '#f4dcb9'], hood: ['#f49bb3', '#d95f84'], back: ['#f3d9de', '#e6c1ca'] },
      dark: { ground: ['#4c2f3b', '#3d2530'], edge: ['#27151d', '#b98596', '#8d6070'], bed: ['#4b3628', '#39281d'], sleeper: '#7c5238', rail: '#d65677', railHi: '#f3dbe2', frame: ['#63404e', '#472c38'], trim: '#e17c98', slab: ['#4d382b', '#3b2a20'], hood: ['#a95a73', '#6d3349'], back: ['#231820', '#181015'] },
    },
    cabin: {
      light: { ground: ['#e7c99f', '#d8b485'], edge: ['#6e4525', '#a06d3f', '#c18d58'], bed: ['#c8ab82', '#b09067'], sleeper: '#694526', rail: '#56504b', railHi: '#d9d3ca', frame: ['#b98350', '#8c5a30'], trim: '#e3bd85', slab: ['#d9b587', '#c39a68'], hood: ['#a4703f', '#6f4725'], back: ['#e2c9a5', '#cfb084'], slabText: '#49301a' },
      dark: { ground: ['#4d3825', '#3f2d1d'], edge: ['#21150b', '#6a4727', '#8a6036'], bed: ['#33271b', '#281e14'], sleeper: '#6b4a2d', rail: '#a39b90', railHi: '#e8e0d4', frame: ['#754e2b', '#4b3019'], trim: '#c79a5f', slab: ['#49341f', '#392817'], hood: ['#6f4a29', '#3f2913'], back: ['#1e1710', '#15100b'], glow: '255,205,140', glowA: 0.17 },
    },
    winter: {
      light: { ground: ['#e4eff5', '#cfe1eb'], edge: ['#a3c0cf', '#ffffff', '#edf6fa'], bed: ['#cfdfe8', '#b4cad7'], sleeper: '#7c93a1', rail: '#4f9abc', railHi: '#ffffff', frame: ['#f4fafd', '#c2dae6'], trim: '#86b7cd', slab: ['#f3f9fc', '#d9e8f0'], hood: ['#ffffff', '#b9d1de'], back: ['#d3e2ea', '#bcd1dc'], shadow: '40,70,90', vignette: '40,70,95', label: '#46545c', pillText: '#46545c', slabText: '#3f4d55', line: '#b9cdd8', dotOff: '#cfdde5', dotOn: '#5c7482' },
      dark: { ground: ['#334854', '#283a45'], edge: ['#17242c', '#a9c6d4', '#7f9fb0'], bed: ['#22323c', '#1a2730'], sleeper: '#51697a', rail: '#7cc6e2', railHi: '#e9f9ff', frame: ['#5c7a8a', '#34495a'], trim: '#a6d6ea', slab: ['#2f424d', '#24343e'], hood: ['#b6cfdb', '#5f7f91'], back: ['#182127', '#10171b'], label: '#b3c0c7', pill: '#24323a', pillText: '#cfdde4', slabText: '#c3d3db', line: '#4b6270' },
    },
    zen: {
      light: { ground: ['#ece5d6', '#dfd6c3'], edge: ['#80796a', '#aaa392', '#cbc5b6'], bed: ['#d6cdba', '#c6bca6'], sleeper: '#8d8371', rail: '#84904e', railHi: '#d5dca0', frame: ['#c8c2b4', '#9d9686'], trim: '#e8e3d7', slab: ['#e9e3d5', '#d5ccb9'], hood: ['#b5ae9e', '#807967'], back: ['#dad3c3', '#c8bfab'] },
      dark: { ground: ['#3d3a33', '#312e28'], edge: ['#1d1b18', '#67635a', '#858074'], bed: ['#2b2924', '#22201c'], sleeper: '#5d584d', rail: '#97a35f', railHi: '#dce3ac', frame: ['#68645a', '#45423a'], trim: '#8d887b', slab: ['#3a372f', '#2d2a24'], hood: ['#6e6a5f', '#413e37'], back: ['#1b1a17', '#131210'] },
    },
    neon: {
      light: { ground: ['#2d2450', '#221a40'], edge: ['#120c26', '#ff4fb8', '#ffb3e2'], bed: ['#1d1636', '#15102a'], sleeper: '#4b3b86', rail: '#25d3f5', railHi: '#d9faff', frame: ['#332a5a', '#1c1538'], trim: '#ff4fb8', slab: ['#2a2149', '#1f183a'], hood: ['#43367a', '#1c1538'], back: ['#1a1433', '#120d26'], vignette: '10,4,30', glow: '255,210,240', glowA: 0.14, slabText: '#d8cdf5', shadow: '30,14,70', shadowK: 1.6, label: '#4f4766', wheel: '#8f7fd0', focus: '#ffffff' },
      dark: { ground: ['#1c1634', '#130f26'], edge: ['#05030c', '#ff4fb8', '#ffb3e2'], bed: ['#0f0b1f', '#0a0716'], sleeper: '#3c2f70', rail: '#25d3f5', railHi: '#e2fbff', frame: ['#241c44', '#100c22'], trim: '#ff4fb8', slab: ['#1a1431', '#110d22'], hood: ['#352a63', '#130e28'], back: ['#0d0a1b', '#080611'], vignette: '0,0,0', glow: '255,210,240', glowA: 0.1, slabText: '#c9bdf0', label: '#b5abcf', pill: '#1a1431', pillText: '#d8cdf5', line: '#46397c', dotOff: '#3b3163', dotOn: '#8be9ff', wheel: '#7767bd' },
    },
  };
  function tokens(id, dark) {
    const t = TOKENS[lookById(id).id][dark ? 'dark' : 'light'];
    return { ...(dark ? DARK : LIGHT), ...t, id: lookById(id).id, dark, art: Art ? Art.ready(lookById(id).id) : null };
  }
  const shadowOf = (T, a) => `rgba(${T.shadow},${Math.min(0.85, a * T.shadowK)})`;

  // Contrast, as WCAG counts it. Used to pick cart outlines and arrows that
  // always stand out, whatever the sand color and the yard.
  function lum(hex) {
    const [r, g, b] = mixRGB(hex, 0).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const toHex = (rgb) => '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('');
  const shift = (hex, amt) => toHex(mixRGB(hex, amt));
  // The nearest shade of `hex` that reads at `want`:1 against `on`.
  function readable(hex, on, want, startAt = 0.1) {
    const down = lum(on) > 0.2 ? -1 : 1;
    for (const dir of [down, -down]) {
      for (let a = startAt; a <= 0.96; a += 0.05) { const c = shift(hex, dir * a); if (contrast(c, on) >= want) return c; }
    }
    return down < 0 ? '#000000' : '#ffffff';
  }
  /** A cart's colors for one sand color on one theme. */
  function cartColors(hex, T) {
    const neon = T.id === 'neon';
    const bin = neon ? shift(hex, -0.74) : shift(hex, lum(hex) > 0.55 ? 0.45 : 0.74);
    const worst = T.dark || neon ? T.ground[0] : T.ground[1]; // the end of the yard that is closest to the outline
    return {
      hull: hex, bin,
      edge: neon ? readable(hex, worst, 3.6, 0.25) : readable(hex, worst, 3, 0.22),
      arrow: neon ? readable(hex, bin, 7, 0.4) : readable(hex, bin, 4.5, 0.15),
    };
  }

  // ---------- Small drawing helpers ----------
  function rr(g, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  function vgrad(g, y0, y1, stops) {
    const gr = g.createLinearGradient(0, y0, 0, y1);
    stops.forEach((c, i) => gr.addColorStop(i / (stops.length - 1), c));
    return gr;
  }
  const dot = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
  function line(g, pts) { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }
  function leaf(g, x, y, len, a, color, vein) {
    g.save(); g.translate(x, y); g.rotate(a);
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(len * 0.3, -len * 0.42, len * 0.75, -len * 0.36, len, 0);
    g.bezierCurveTo(len * 0.75, len * 0.36, len * 0.3, len * 0.42, 0, 0);
    g.fillStyle = color; g.fill();
    if (vein) { g.strokeStyle = vein; g.lineWidth = Math.max(0.5, len * 0.06); line(g, [[len * 0.12, 0], [len * 0.82, 0]]); }
    g.restore();
  }
  function blossom(g, x, y, r, petals, color, mid, a = 0) {
    g.fillStyle = color;
    for (let i = 0; i < petals; i++) {
      const k = a + (i / petals) * TAU;
      g.beginPath(); g.ellipse(x + Math.cos(k) * r * 0.58, y + Math.sin(k) * r * 0.58, r * 0.5, r * 0.36, k, 0, TAU); g.fill();
    }
    g.fillStyle = mid; dot(g, x, y, r * 0.3);
  }
  // Wood grain along x inside the current clip.
  function grain(g, x, y, w, h, rnd, color, n) {
    g.strokeStyle = color; g.lineWidth = 0.7;
    for (let i = 0; i < n; i++) {
      const yy = y + rnd() * h, a = (rnd() - 0.5) * 3;
      g.globalAlpha = 0.25 + rnd() * 0.5;
      g.beginPath(); g.moveTo(x, yy); g.bezierCurveTo(x + w * 0.3, yy + a, x + w * 0.6, yy - a, x + w, yy + a * 0.4); g.stroke();
    }
    g.globalAlpha = 1;
  }
  // Walk round a rectangle, calling fn(x, y, outwardAngle, i).
  function around(x, y, w, h, gap, fn) {
    let i = 0;
    const side = (len, at, a) => { const n = Math.max(1, Math.round(len / gap)); for (let k = 0; k < n; k++) fn(...at((k + 0.5) / n), a, i++); };
    side(w, (t) => [x + w * t, y], -Math.PI / 2);
    side(h, (t) => [x + w, y + h * t], 0);
    side(w, (t) => [x + w * (1 - t), y + h], Math.PI / 2);
    side(h, (t) => [x, y + h * (1 - t)], Math.PI);
  }

  // ---------- The yard ----------
  // GROUND paints the surface inside the yard's rounded rectangle (already
  // clipped). `c` is the cart grid: {x, y, g, cols, rows}.
  const GROUND = {
    classic(g, x, y, w, h, T, rnd, c) {
      // a paper plan of the yard: fine fibres, and a pressed place for each cart
      g.lineWidth = 0.6;
      for (let i = 0; i < 260; i++) {
        g.strokeStyle = rnd() < 0.5 ? shadowOf(T, 0.06) : `rgba(255,255,255,${T.dark ? 0.04 : 0.4})`;
        const px = x + rnd() * w, py = y + rnd() * h, a = rnd() * TAU, l = 2 + rnd() * 5;
        line(g, [[px, py], [px + Math.cos(a) * l, py + Math.sin(a) * l]]);
      }
      // a shallow pressed place for every cell, so the yard reads as a tray
      for (let i = 0; i < c.cols; i++) for (let k = 0; k < c.rows; k++) {
        const px = c.x + i * c.g + 2, py = c.y + k * c.g + 2, s = c.g - 4;
        rr(g, px, py, s, s, 6); g.fillStyle = vgrad(g, py, py + s, [shadowOf(T, 0.085), shadowOf(T, 0.03)]); g.fill();
        g.save(); rr(g, px, py, s, s, 6); g.clip();
        rr(g, px - 1, py + 0.8, s + 2, s + 3, 6.5); g.strokeStyle = shadowOf(T, 0.13); g.lineWidth = 1.6; g.stroke(); g.restore();
        g.strokeStyle = `rgba(255,255,255,${T.dark ? 0.05 : 0.6})`; g.lineWidth = 0.9; line(g, [[px + 5, py + s + 0.6], [px + s - 5, py + s + 0.6]]);
      }
    },
    garden(g, x, y, w, h, T, rnd, c) {
      // mown stripes, tufts, clover and a few daisies
      for (let i = -3, px = c.x - 3 * c.g; px < x + w; px += c.g, i++) if (i & 1) { g.fillStyle = `rgba(255,255,255,${T.dark ? 0.035 : 0.2})`; g.fillRect(px, y, c.g, h); }
      g.lineWidth = 0.9; g.lineCap = 'round';
      for (let i = 0; i < 420; i++) {
        const px = x + rnd() * w, py = y + rnd() * h, l = 2 + rnd() * 2.6;
        g.strokeStyle = rnd() < 0.55 ? `rgba(70,110,45,${T.dark ? 0.32 : 0.26})` : `rgba(225,240,180,${T.dark ? 0.12 : 0.5})`;
        line(g, [[px - 1, py], [px, py - l], [px + 0.2, py], [px + 1.6, py - l * 0.8]]);
      }
      for (let i = 0; i < 16; i++) {
        const px = x + 14 + rnd() * (w - 28), py = y + 14 + rnd() * (h - 28);
        g.globalAlpha = T.dark ? 0.5 : 0.85;
        if (i % 3) blossom(g, px, py, 2.6, 5, '#fffdf4', '#eab63f', rnd() * 6); else blossom(g, px, py, 2.4, 4, T.dark ? '#b88cc0' : '#d79ad2', '#f5d778', rnd() * 6);
        g.globalAlpha = 1;
      }
      g.lineCap = 'butt';
    },
    candy(g, x, y, w, h, T, rnd) {
      // smooth icing: soft swirls of light, and sprinkles kept pale so carts stand out
      for (let i = 0; i < 7; i++) {
        const px = x + rnd() * w, py = y + rnd() * h, r = 30 + rnd() * 50, gr = g.createRadialGradient(px, py, 0, px, py, r);
        gr.addColorStop(0, `rgba(255,255,255,${T.dark ? 0.05 : 0.5})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(px - r, py - r, r * 2, r * 2);
      }
      const cols = ['#f08aa6', '#7cc6e4', '#f5c25e', '#a990e0', '#7fcfa8'];
      for (let i = 0; i < 90; i++) {
        g.save(); g.translate(x + rnd() * w, y + rnd() * h); g.rotate(rnd() * TAU);
        g.globalAlpha = T.dark ? 0.4 : 0.55;
        g.fillStyle = cols[i % 5]; rr(g, -3, -0.9, 6, 1.8, 0.9); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(-2, -0.7, 4, 0.5);
        g.restore();
      }
    },
    cabin(g, x, y, w, h, T, rnd, c) {
      // long floorboards, each a slightly different tone, with nails and knots
      let k = 0;
      for (let py = c.y - Math.ceil((c.y - y) / c.g) * c.g; py < y + h; py += c.g / 2, k++) {
        g.save(); g.beginPath(); g.rect(x, py, w, c.g / 2); g.clip();
        g.fillStyle = rnd() < 0.5 ? `rgba(255,225,180,${rnd() * (T.dark ? 0.05 : 0.22)})` : `rgba(90,50,15,${rnd() * 0.14})`;
        g.fillRect(x, py, w, c.g / 2);
        grain(g, x, py, w, c.g / 2, rnd, T.dark ? '#2a1b0e' : '#a9794a', 4);
        const joint = x + w * (0.2 + 0.6 * ((k * 0.37) % 1));
        g.fillStyle = shadowOf(T, 0.4); g.fillRect(x, py, w, 1); g.fillRect(joint, py, 1, c.g / 2);
        g.fillStyle = `rgba(255,235,205,${T.dark ? 0.06 : 0.35})`; g.fillRect(x, py + 1, w, 0.8);
        g.fillStyle = shadowOf(T, 0.45); dot(g, joint - 4, py + c.g / 4, 0.9); dot(g, joint + 5, py + c.g / 4, 0.9);
        if (rnd() < 0.3) { g.strokeStyle = shadowOf(T, 0.22); g.lineWidth = 0.8; const kx = x + rnd() * w; for (const r of [2, 4]) { g.beginPath(); g.ellipse(kx, py + c.g / 4, r * 1.7, r * 0.7, 0, 0, TAU); g.stroke(); } }
        g.restore();
      }
    },
    winter(g, x, y, w, h, T, rnd) {
      // drifts of snow, a few sled lines and a glint here and there
      for (let i = 0; i < 12; i++) {
        const px = x + rnd() * w, py = y + rnd() * h, rx = 40 + rnd() * 70, ry = 9 + rnd() * 12;
        g.fillStyle = i % 2 ? `rgba(255,255,255,${T.dark ? 0.06 : 0.55})` : `rgba(110,160,190,${T.dark ? 0.1 : 0.13})`;
        g.beginPath(); g.ellipse(px, py, rx, ry, -0.12, 0, TAU); g.fill();
      }
      g.strokeStyle = `rgba(95,145,175,${T.dark ? 0.25 : 0.2})`; g.lineWidth = 1.2;
      for (const o of [0, 5]) { g.beginPath(); g.moveTo(x, y + h * 0.7 + o); g.bezierCurveTo(x + w * 0.3, y + h * 0.5 + o, x + w * 0.6, y + h * 0.9 + o, x + w, y + h * 0.35 + o); g.stroke(); }
      for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(255,255,255,${0.3 + rnd() * (T.dark ? 0.4 : 0.7)})`; dot(g, x + rnd() * w, y + rnd() * h, 0.5 + rnd() * 0.9); }
    },
    zen(g, x, y, w, h, T, rnd, c) {
      // gravel raked in long waves that part around two stones in the corners
      const stones = [[x + 22, y + h - 22, 15], [x + w - 24, y + 24, 12]];
      for (let i = 0; i < 700; i++) { g.fillStyle = rnd() < 0.5 ? shadowOf(T, 0.1) : `rgba(255,255,255,${T.dark ? 0.05 : 0.45})`; g.fillRect(x + rnd() * w, y + rnd() * h, 1, 1); }
      for (let py = y - 10; py < y + h + 10; py += 6) {
        for (const [o, col] of [[0, shadowOf(T, 0.15)], [1.2, `rgba(255,255,255,${T.dark ? 0.06 : 0.6})`]]) {
          g.strokeStyle = col; g.lineWidth = 1.1; g.beginPath();
          for (let px = x; px <= x + w; px += 6) {
            const yy = py + o + Math.sin((px - x) / w * TAU * 1.2) * 3;
            px === x ? g.moveTo(px, yy) : g.lineTo(px, yy);
          }
          g.stroke();
        }
      }
      for (const [sx, sy, r] of stones) {
        const bg = vgrad(g, y, y + h, T.ground);
        for (let k = 3; k >= 0; k--) {
          g.beginPath(); g.ellipse(sx, sy, r + 5 + k * 5, (r + 5 + k * 5) * 0.86, 0, 0, TAU);
          g.fillStyle = bg; g.fill(); g.strokeStyle = shadowOf(T, 0.16); g.lineWidth = 1.1; g.stroke();
        }
        pebble(g, sx, sy, r, r * 0.78, T, rnd);
        g.fillStyle = T.dark ? 'rgba(110,130,70,0.6)' : 'rgba(130,150,80,0.7)';
        for (let k = 0; k < 9; k++) dot(g, sx - r * 0.3 + (rnd() - 0.5) * r * 0.9, sy + r * 0.35 + (rnd() - 0.5) * r * 0.5, 1.2 + rnd() * 1.5);
      }
    },
    neon(g, x, y, w, h, T, rnd, c) {
      // a dark floor with a faint lit grid, brighter in the middle
      const gr = g.createRadialGradient(x + w / 2, y + h / 2, 0, x + w / 2, y + h / 2, w * 0.6);
      gr.addColorStop(0, 'rgba(130,90,255,0.20)'); gr.addColorStop(1, 'rgba(130,90,255,0)');
      g.fillStyle = gr; g.fillRect(x, y, w, h);
      g.lineWidth = 0.8;
      for (let px = c.x - 4 * c.g; px < x + w; px += c.g) if (px > x) { g.strokeStyle = 'rgba(140,110,255,0.26)'; line(g, [[px, y], [px, y + h]]); }
      for (let py = c.y - 2 * c.g; py < y + h; py += c.g) if (py > y) { g.strokeStyle = 'rgba(80,200,255,0.18)'; line(g, [[x, py], [x + w, py]]); }
      g.fillStyle = 'rgba(190,170,255,0.5)';
      for (let i = 1; i < c.cols; i++) for (let k = 1; k < c.rows; k++) dot(g, c.x + i * c.g, c.y + k * c.g, 0.9);
    },
  };
  function pebble(g, x, y, rx, ry, T, rnd) {
    g.save();
    g.shadowColor = shadowOf(T, 0.3); g.shadowBlur = 5; g.shadowOffsetY = 2;
    const gr = g.createRadialGradient(x - rx * 0.35, y - ry * 0.45, 0, x, y, rx * 1.15);
    gr.addColorStop(0, T.edge[2]); gr.addColorStop(0.6, T.edge[1]); gr.addColorStop(1, T.edge[0]);
    g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, rx, ry, (rnd() - 0.5) * 0.4, 0, TAU); g.fill();
    g.restore();
  }

  // EDGE lines the yard. The border sits on the rectangle's outline.
  const EDGE = {
    classic(g, x, y, w, h, T) { kerb(g, x, y, w, h, T, 5, 15); },
    garden(g, x, y, w, h, T, rnd) {
      g.save(); g.shadowColor = shadowOf(T, 0.35); g.shadowBlur = 5; g.shadowOffsetY = 2;
      g.fillStyle = T.edge[0];
      around(x + 3, y + 3, w - 6, h - 6, 7, (px, py) => dot(g, px, py, 6.2 + rnd() * 1.4));
      g.restore();
      for (const [n, col] of [[1, T.edge[1]], [2, T.edge[2]]]) {
        around(x + 2.5, y + 2.5, w - 5, h - 5, n === 1 ? 4.6 : 7.5, (px, py) => leaf(g, px + (rnd() - 0.5) * 6 - n, py + (rnd() - 0.5) * 6 - n, 5.5 + rnd() * 3, rnd() * TAU, col, n === 2 ? 'rgba(255,255,255,0.3)' : null));
      }
      around(x + 2, y + 2, w - 4, h - 4, 46, (px, py, a, i) => blossom(g, px + (rnd() - 0.5) * 18, py, 3.4, 5, ['#fff6f2', '#f4a9bb', '#f7d067'][i % 3], i % 3 === 2 ? '#c9782f' : '#f0b83f', rnd() * 6));
    },
    candy(g, x, y, w, h, T) {
      // piped icing: a row of soft dollops
      g.save(); g.shadowColor = shadowOf(T, 0.28); g.shadowBlur = 4; g.shadowOffsetY = 2; g.fillStyle = T.edge[2];
      around(x + 3, y + 3, w - 6, h - 6, 11, (px, py) => dot(g, px, py, 6.8));
      g.restore();
      around(x + 3, y + 3, w - 6, h - 6, 11, (px, py) => {
        const gr = g.createRadialGradient(px - 2, py - 2.4, 0, px, py, 6.8);
        gr.addColorStop(0, T.edge[1]); gr.addColorStop(0.65, T.edge[2]); gr.addColorStop(1, T.edge[0]);
        g.fillStyle = gr; dot(g, px, py, 6.6);
      });
      const cols = ['#e2496f', '#4bb3d8', '#f2a93b', '#9277d6', '#45b487'];
      around(x + 3, y + 3, w - 6, h - 6, 33, (px, py, a, i) => {
        g.fillStyle = cols[i % 5]; dot(g, px, py - 0.6, 3); g.fillStyle = 'rgba(255,255,255,0.75)'; dot(g, px - 0.9, py - 1.6, 0.9);
      });
    },
    cabin(g, x, y, w, h, T, rnd) { beams(g, x - 2, y - 2, w + 4, h + 4, 9, T, rnd, T.edge); },
    winter(g, x, y, w, h, T, rnd) {
      // a bank of shovelled snow: uneven lumps that melt into each other
      const lumps = [];
      around(x + 1, y + 1, w - 2, h - 2, 8, (px, py) => lumps.push([px + (rnd() - 0.5) * 4, py + (rnd() - 0.5) * 3, 5 + rnd() * rnd() * 6.5]));
      const pile = (dx, dy, dr, color) => { g.fillStyle = color; g.beginPath(); for (const [px, py, s] of lumps) { const q = Math.max(0.5, s + dr); g.moveTo(px + dx + q, py + dy); g.arc(px + dx, py + dy, q, 0, TAU); } g.fill(); };
      g.save(); g.shadowColor = shadowOf(T, 0.34); g.shadowBlur = 6; g.shadowOffsetY = 3; pile(0, 0, 0, T.dark ? '#7d9cac' : '#c3d8e3'); g.restore();
      pile(-0.5, -1.1, -0.9, T.edge[2]);
      pile(-1, -2, -2.6, T.edge[1]);
      for (let i = 0; i < 40; i++) { const [px, py] = lumps[(rnd() * lumps.length) | 0]; g.fillStyle = '#ffffff'; dot(g, px + (rnd() - 0.5) * 6, py - 1 + (rnd() - 0.5) * 6, 0.7); }
    },
    zen(g, x, y, w, h, T, rnd) {
      around(x + 2, y + 2, w - 4, h - 4, 21, (px, py, a) => {
        const up = Math.abs(Math.cos(a)) > 0.5; // stones on the sides stand upright
        pebble(g, px, py, up ? 5.4 : 9.6 + rnd(), up ? 9.6 + rnd() : 5.2, T, rnd);
      });
    },
    neon(g, x, y, w, h, T) {
      kerb(g, x, y, w, h, { ...T, edge: ['#05030c', '#3b2f6b', '#241b48'] }, 6, 15);
      tube(g, () => rr(g, x, y, w, h, 14), T.trim, 2.2);
    },
  };
  // A raised strip round a rectangle.
  function kerb(g, x, y, w, h, T, size, r) {
    g.save(); g.shadowColor = shadowOf(T, 0.28); g.shadowBlur = 7; g.shadowOffsetY = 2.5;
    rr(g, x, y, w, h, r); g.strokeStyle = T.edge[2]; g.lineWidth = size; g.stroke(); g.restore();
    rr(g, x - size / 2 + 0.5, y - size / 2 + 0.5, w + size - 1, h + size - 1, r + size / 2); g.strokeStyle = T.edge[1]; g.lineWidth = 1; g.stroke();
    rr(g, x + size / 2, y + size / 2, w - size, h - size, r - size / 2); g.strokeStyle = T.edge[0]; g.lineWidth = 1; g.stroke();
  }
  // Four timber beams with mitred corners and pegs.
  function beams(g, x, y, w, h, t, T, rnd, [dark, mid, hi]) {
    g.save(); g.shadowColor = shadowOf(T, 0.4); g.shadowBlur = 8; g.shadowOffsetY = 3;
    rr(g, x, y, w, h, 5); g.rect(x + w - t, y + t, -(w - 2 * t), h - 2 * t); g.fillStyle = mid; g.fill('evenodd'); g.restore();
    const beam = (pts, along, bx, by, len) => {
      g.save(); g.beginPath(); pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.closePath(); g.clip();
      g.translate(bx, by); if (!along) g.transform(0, 1, 1, 0, 0, 0);
      g.fillStyle = vgrad(g, 0, t, [hi, mid, mid, dark]); g.fillRect(0, 0, len, t);
      grain(g, 0, 0, len, t, rnd, dark, 6);
      g.restore();
    };
    beam([[x, y], [x + w, y], [x + w - t, y + t], [x + t, y + t]], true, x, y, w);
    beam([[x, y + h], [x + w, y + h], [x + w - t, y + h - t], [x + t, y + h - t]], true, x, y + h - t, w);
    beam([[x, y], [x + t, y + t], [x + t, y + h - t], [x, y + h]], false, x, y, h);
    beam([[x + w, y], [x + w - t, y + t], [x + w - t, y + h - t], [x + w, y + h]], false, x + w - t, y, h);
    for (const [px, py] of [[x + t / 2, y + t / 2], [x + w - t / 2, y + t / 2], [x + t / 2, y + h - t / 2], [x + w - t / 2, y + h - t / 2]]) {
      g.fillStyle = dark; dot(g, px, py, 2.1); g.fillStyle = hi; dot(g, px - 0.4, py - 0.5, 1.3);
    }
  }
  // A glowing glass tube along a path.
  function tube(g, path, color, width) {
    g.save();
    g.strokeStyle = color; g.shadowColor = color;
    g.globalAlpha = 0.5; g.lineWidth = width * 2.2; g.shadowBlur = 14; path(); g.stroke();
    g.globalAlpha = 1; g.lineWidth = width; g.shadowBlur = 8; path(); g.stroke();
    g.shadowBlur = 0; g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = width * 0.36; path(); g.stroke();
    g.restore();
  }

  function drawYard(g, x, y, w, h, T, grid, seed = 5) {
    const rnd = mulberry32(seed);
    if (T.art) { Art.drawYard(g, x, y, w, h, T, grid, rnd); return; }
    g.save();
    rr(g, x, y, w, h, T.id === 'cabin' ? 4 : 15);
    g.fillStyle = vgrad(g, y, y + h, T.ground); g.fill(); g.clip();
    GROUND[T.id](g, x, y, w, h, T, rnd, grid);
    // the ground sits a little below its border
    for (const [x0, y0, x1, y1, a] of [[x, y, x, y + 16, 0.2], [x, y, x + 14, y, 0.12], [x + w, y, x + w - 12, y, 0.07]]) {
      const gr = g.createLinearGradient(x0, y0, x1, y1);
      gr.addColorStop(0, shadowOf(T, a)); gr.addColorStop(1, `rgba(${T.shadow},0)`);
      g.fillStyle = gr; g.fillRect(x, y, w, h);
    }
    g.restore();
    EDGE[T.id](g, x, y, w, h, T, rnd);
  }

  // ---------- The picture frame ----------
  // Fills the whole rectangle; the picture is drawn over the middle. `t` is
  // how wide the frame is.
  function drawFrame(g, x, y, w, h, t, T) {
    if (T.art) { Art.drawFrame(g, x, y, w, h, t, T); return; }
    const rnd = mulberry32(11), r = T.id === 'cabin' ? 5 : 15;
    g.save(); g.shadowColor = shadowOf(T, 0.3); g.shadowBlur = 18; g.shadowOffsetY = 6;
    rr(g, x, y, w, h, r); g.fillStyle = T.frame[1]; g.fill(); g.restore();
    if (T.id === 'cabin') beams(g, x, y, w, h, t, T, rnd, [shift(T.frame[1], -0.3), T.frame[0], T.edge[2]]);
    else {
      g.save(); rr(g, x, y, w, h, r); g.clip();
      g.fillStyle = vgrad(g, y, y + h, [T.frame[0], T.frame[0], T.frame[1]]); g.fillRect(x, y, w, h);
      FRAME[T.id] && FRAME[T.id](g, x, y, w, h, t, T, rnd);
      g.restore();
      rr(g, x + 0.75, y + 0.75, w - 1.5, h - 1.5, r - 1); g.strokeStyle = `rgba(255,255,255,${T.dark || T.id === 'neon' ? 0.16 : 0.9})`; g.lineWidth = 0.85; g.stroke();
      rr(g, x, y, w, h, r); g.strokeStyle = shadowOf(T, 0.22); g.lineWidth = 0.8; g.stroke();
    }
    // the step down to the glass
    rr(g, x + t - 1.6, y + t - 1.6, w - 2 * t + 3.2, h - 2 * t + 3.2, 8.5); g.strokeStyle = shadowOf(T, 0.26); g.lineWidth = 1.1; g.stroke();
    if (T.id === 'neon') tube(g, () => rr(g, x + t * 0.46, y + t * 0.46, w - t * 0.92, h - t * 0.92, 11), T.trim, 2.2);
    FRAME_TOP[T.id] && FRAME_TOP[T.id](g, x, y, w, h, t, T, rnd);
  }
  const FRAME = {
    classic(g, x, y, w, h, t, T) { // a paper mat with a thin brass fillet
      rr(g, x + t * 0.44, y + t * 0.44, w - t * 0.88, h - t * 0.88, 11); g.strokeStyle = T.trim; g.lineWidth = 1.3; g.stroke();
      rr(g, x + t * 0.44 - 0.9, y + t * 0.44 - 0.9, w - t * 0.88 + 1.8, h - t * 0.88 + 1.8, 12); g.strokeStyle = 'rgba(255,245,215,0.5)'; g.lineWidth = 0.6; g.stroke();
    },
    garden(g, x, y, w, h, t, T, rnd) { grain(g, x, y, w, t, rnd, T.dark ? '#262318' : '#cdbf98', 8); grain(g, x, y + h - t, w, t, rnd, T.dark ? '#262318' : '#cdbf98', 8); },
    candy(g, x, y, w, h, t, T) { // candy-cane stripes
      g.strokeStyle = T.trim; g.lineWidth = 7; g.globalAlpha = T.dark ? 0.75 : 0.85;
      for (let p = -h; p < w + h; p += 18) line(g, [[x + p, y + h + 4], [x + p + h + 8, y - 4]]);
      g.globalAlpha = 1;
      g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = t * 0.28; rr(g, x + t * 0.3, y + t * 0.3, w - t * 0.6, h - t * 0.6, 12); g.stroke();
      g.strokeStyle = 'rgba(120,20,50,0.16)'; g.lineWidth = t * 0.3; rr(g, x + t * 0.8, y + t * 0.8, w - t * 1.6, h - t * 1.6, 10); g.stroke();
    },
    winter(g, x, y, w, h, t, T, rnd) { // clouded ice with fine cracks
      for (let i = 0; i < 46; i++) {
        const a = rnd() * TAU, l = 8 + rnd() * 20, px = x + rnd() * w, py = rnd() < 0.5 ? y + rnd() * t : y + h - rnd() * t;
        g.strokeStyle = `rgba(255,255,255,${0.2 + rnd() * 0.5})`; g.lineWidth = 0.5 + rnd();
        line(g, [[px, py], [px + Math.cos(a) * l, py + Math.sin(a) * l * 0.4]]);
      }
      rr(g, x + t * 0.5, y + t * 0.5, w - t, h - t, 11); g.strokeStyle = T.trim; g.globalAlpha = 0.6; g.lineWidth = 1.2; g.stroke(); g.globalAlpha = 1;
    },
    zen(g, x, y, w, h, t, T, rnd) { // speckled stone
      for (let i = 0; i < 1500; i++) {
        g.fillStyle = rnd() < 0.5 ? shadowOf(T, 0.16) : `rgba(255,255,255,${T.dark ? 0.1 : 0.4})`;
        const s = 0.6 + rnd() * 1.1; g.fillRect(x + rnd() * w, y + rnd() * h, s, s);
      }
      g.strokeStyle = shadowOf(T, 0.3); g.lineWidth = 0.9; // joints between the blocks
      for (const p of [0.22, 0.5, 0.78]) { line(g, [[x + w * p, y], [x + w * p, y + t]]); line(g, [[x + w * (1 - p) + 9, y + h - t], [x + w * (1 - p) + 9, y + h]]); }
      for (const p of [0.35, 0.7]) { line(g, [[x, y + h * p], [x + t, y + h * p]]); line(g, [[x + w - t, y + h * (1 - p)], [x + w, y + h * (1 - p)]]); }
    },
  };
  const FRAME_TOP = {
    garden(g, x, y, w, h, t, T, rnd) { // a vine trails along the top and down both sides
      const path = [];
      for (let s = 0; s <= 1; s += 0.02) path.push([x + t / 2 + Math.sin(s * 22) * 2.2, y + h * (0.72 - 0.69 * s)]);
      for (let s = 0; s <= 1; s += 0.012) path.push([x + t / 2 + s * (w - t), y + t / 2 + Math.sin(s * 40) * 2.2]);
      for (let s = 0; s <= 1; s += 0.03) path.push([x + w - t / 2 + Math.sin(s * 16) * 2.2, y + t / 2 + h * 0.42 * s]);
      g.strokeStyle = T.edge[0]; g.lineWidth = 1.6; g.lineJoin = 'round'; line(g, path);
      path.forEach(([px, py], i) => {
        if (i % 2) return;
        leaf(g, px, py, 6 + rnd() * 3.4, (i % 4 ? 0.9 : -2.2) + (rnd() - 0.5) * 1.6, rnd() < 0.5 ? T.edge[1] : T.edge[2], 'rgba(255,255,255,0.28)');
      });
      for (const [k, c] of [[6, '#f4a9bb'], [40, '#fff8f0'], [66, '#f4a9bb'], [100, '#f7d067'], [128, '#f4a9bb'], [150, '#fff8f0']]) if (path[k]) blossom(g, path[k][0], path[k][1], 4.6, 5, c, '#e9a93a', k);
    },
    candy(g, x, y, w, h, t, T) { // a sweet on each corner
      [['#4bb3d8', x + 8, y + 8], ['#f2a93b', x + w - 8, y + 8], ['#45b487', x + 8, y + h - 8], ['#9277d6', x + w - 8, y + h - 8]].forEach(([c, px, py]) => {
        g.save(); g.shadowColor = shadowOf(T, 0.4); g.shadowBlur = 4; g.shadowOffsetY = 1.5;
        const gr = g.createRadialGradient(px - 2.4, py - 3, 0, px, py, 8); gr.addColorStop(0, shift(c, 0.55)); gr.addColorStop(0.5, c); gr.addColorStop(1, shift(c, -0.2));
        g.fillStyle = gr; dot(g, px, py, 7.4); g.restore();
        g.fillStyle = 'rgba(255,255,255,0.8)'; g.beginPath(); g.ellipse(px - 2.4, py - 3.2, 2, 1.1, -0.6, 0, TAU); g.fill();
      });
    },
    winter(g, x, y, w, h, t, T, rnd) { // snow settled along the top, with a few icicles on the outside
      g.save(); g.shadowColor = shadowOf(T, 0.25); g.shadowBlur = 4; g.shadowOffsetY = 2;
      g.beginPath(); g.moveTo(x + 4, y + 5);
      for (let s = 0; s <= 1.001; s += 0.04) g.lineTo(x + 4 + s * (w - 8), y - 1.5 - Math.abs(Math.sin(s * 13)) * 2.4);
      for (let s = 1; s >= -0.001; s -= 0.02) g.lineTo(x + 3 + s * (w - 6), y + 4.6 + Math.sin(s * 47) * 1.8 + Math.sin(s * 19) * 1.2);
      g.closePath(); g.fillStyle = vgrad(g, y - 4, y + 8, ['#ffffff', T.dark ? '#c3dbe6' : '#e6f1f6']); g.fill(); g.restore();
    },
  };

  /** What hangs in front of the picture and its frame, if anything. */
  function drawOver(g, x, y, w, h, T) { if (T.art) Art.drawOver(g, x, y, w, h, T); }

  // The gold frame that a clean run earns, drawn over the picture's own frame.
  function drawGold(g, x, y, w, h, t, square = false) {
    const R = square ? 4 : 12;
    g.save();
    g.shadowColor = 'rgba(214,160,50,0.75)'; g.shadowBlur = 16;
    const gr = g.createLinearGradient(x, y, x + w, y + h);
    ['#fff1b8', '#d9a53a', '#f8dc86', '#b67f22', '#f6d67a', '#c8922f', '#fff1b8'].forEach((c, i, a) => gr.addColorStop(i / (a.length - 1), c));
    rr(g, x + t / 2, y + t / 2, w - t, h - t, R); g.strokeStyle = gr; g.lineWidth = t; g.stroke();
    g.shadowBlur = 0;
    g.lineWidth = 1; g.strokeStyle = 'rgba(120,78,12,0.6)'; rr(g, x + t - 1, y + t - 1, w - 2 * t + 2, h - 2 * t + 2, square ? 3 : 8); g.stroke(); rr(g, x + 0.5, y + 0.5, w - 1, h - 1, R + 3); g.stroke();
    g.strokeStyle = 'rgba(255,250,220,0.85)'; rr(g, x + t * 0.36, y + t * 0.36, w - t * 0.72, h - t * 0.72, R); g.stroke();
    g.fillStyle = '#fff6cf';
    for (const [px, py] of [[x + 9, y + 9], [x + w - 9, y + 9], [x + 9, y + h - 9], [x + w - 9, y + h - 9]]) { g.fillStyle = '#a8741c'; dot(g, px, py, 3.4); g.fillStyle = '#ffeeb0'; dot(g, px - 0.6, py - 0.7, 2.2); }
    g.restore();
  }

  // Light on the glass over the sand: the sun's glow, shade at the edges where
  // it sits in the frame, and two faint reflections.
  function drawGlass(g, w, h, T, sun) {
    const sx = sun.x * w, sy = sun.y * h;
    let gr = g.createRadialGradient(sx, sy, 0, sx, sy, w * 0.8);
    gr.addColorStop(0, `rgba(${T.glow},${T.glowA})`); gr.addColorStop(0.45, `rgba(${T.glow},${T.glowA * 0.35})`); gr.addColorStop(1, `rgba(${T.glow},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    gr = g.createRadialGradient(w / 2, h * 0.46, h * 0.4, w / 2, h / 2, w * 0.72);
    gr.addColorStop(0, `rgba(${T.vignette},0)`); gr.addColorStop(1, `rgba(${T.vignette},${T.dark ? 0.36 : 0.2})`);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (const [x0, y0, x1, y1, a] of [[0, 0, 0, 9, 0.34], [0, 0, 8, 0, 0.22], [w, 0, w - 6, 0, 0.14], [0, h, 0, h - 4, 0.12]]) {
      gr = g.createLinearGradient(x0, y0, x1, y1);
      gr.addColorStop(0, `rgba(${T.vignette},${a})`); gr.addColorStop(1, `rgba(${T.vignette},0)`);
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }
    const shine = T.dark ? 0.035 : 0.07;
    for (const [a, b, k] of [[0.1, 0.24, 1], [0.275, 0.31, 0.75]]) {
      gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, `rgba(255,255,255,${shine * k * 1.7})`); gr.addColorStop(0.75, `rgba(255,255,255,${shine * k * 0.2})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.moveTo(w * a + h * 0.3, 0); g.lineTo(w * b + h * 0.3, 0); g.lineTo(w * b - h * 0.2, h); g.lineTo(w * a - h * 0.2, h); g.closePath(); g.fill();
    }
    const rnd = mulberry32(23);
    if (T.id === 'winter' && !T.art) { // frost creeping in from the corners
      g.lineCap = 'round';
      for (const [cx, cy, a0] of [[0, 0, 0], [w, 0, Math.PI / 2], [w, h, Math.PI], [0, h, -Math.PI / 2]]) {
        for (let i = 0; i < 9; i++) {
          const a = a0 + ((i + 0.5) / 9) * (Math.PI / 2), l = 14 + rnd() * 24;
          g.strokeStyle = `rgba(255,255,255,${T.dark ? 0.34 : 0.62})`; g.lineWidth = 0.9;
          line(g, [[cx, cy], [cx + Math.cos(a) * l, cy + Math.sin(a) * l]]);
          for (let k = 0.35; k < 1; k += 0.2) for (const s of [-0.8, 0.8]) line(g, [[cx + Math.cos(a) * l * k, cy + Math.sin(a) * l * k], [cx + Math.cos(a) * l * k + Math.cos(a + s) * l * 0.18, cy + Math.sin(a) * l * k + Math.sin(a + s) * l * 0.18]]);
        }
      }
      g.lineCap = 'butt';
    }
    if (T.id === 'neon') {
      gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, 'rgba(255,79,184,0.16)'); gr.addColorStop(0.3, 'rgba(255,79,184,0)'); gr.addColorStop(0.7, 'rgba(37,211,245,0)'); gr.addColorStop(1, 'rgba(37,211,245,0.16)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }
    g.strokeStyle = `rgba(255,255,255,${T.dark ? 0.14 : 0.4})`; g.lineWidth = 1; rr(g, 1, 1, w - 2, h - 2, 7.5); g.stroke();
  }

  // ---------- The track ----------
  // Sleepers and two rails from x to x + w, centred on y. Used by the lane and
  // by every siding. `off` is how far each rail sits from the centre.
  function drawRails(g, x, w, y, off, half, T, rnd, soft = 1) {
    const wide = { cabin: 5.4, candy: 4.6, zen: 5, garden: 4.4 }[T.id] || 3.6;
    for (let px = x + 8; px < x + w - 6; px += 11.5) {
      const jx = T.id === 'cabin' || T.id === 'zen' ? (rnd() - 0.5) * 1.4 : 0, jl = T.id === 'cabin' ? rnd() * 2 : 0;
      g.globalAlpha = soft;
      g.fillStyle = shadowOf(T, 0.16); rr(g, px - wide / 2 + jx, y - half + 4.2, wide, half * 2 - 6, 1.4); g.fill();
      g.fillStyle = T.sleeper; rr(g, px - wide / 2 + jx, y - half + 3 + jl, wide, half * 2 - 6 - jl, 1.4); g.fill();
      g.fillStyle = `rgba(255,255,255,${T.id === 'winter' ? 0.55 : 0.2})`; g.fillRect(px - wide / 2 + jx + 0.5, y - half + 3.6 + jl, 1.1, half * 2 - 7.6 - jl);
      if (T.id === 'candy') { g.fillStyle = 'rgba(255,255,255,0.35)'; for (const s of [-0.5, 0, 0.5]) dot(g, px, y + s * half, 0.7); }
    }
    g.globalAlpha = 1;
    for (const s of [-1, 1]) {
      const ry = y + s * off;
      if (T.id === 'neon') { g.save(); g.globalAlpha = soft; tube(g, () => { g.beginPath(); g.moveTo(x + 3, ry); g.lineTo(x + w - 3, ry); }, T.rail, 1.8); g.restore(); continue; }
      const thick = T.id === 'candy' || T.id === 'zen' ? 3.4 : 2.6;
      g.fillStyle = shadowOf(T, 0.3); rr(g, x + 2, ry - thick / 2 + 1.5, w - 4, thick, thick / 2); g.fill();
      g.save(); rr(g, x + 2, ry - thick / 2, w - 4, thick, thick / 2);
      g.fillStyle = T.id === 'candy' ? T.railHi : vgrad(g, ry - thick / 2, ry + thick / 2, [T.railHi, T.rail, shift(T.rail, -0.25)]); g.fill(); g.clip();
      if (T.id === 'candy') { g.strokeStyle = T.rail; g.lineWidth = 2.8; for (let px = x; px < x + w; px += 7) line(g, [[px, ry + 4], [px + 6, ry - 4]]); g.fillStyle = 'rgba(255,255,255,0.4)'; g.fillRect(x, ry - thick / 2, w, 0.9); }
      if (T.id === 'zen') { g.fillStyle = shift(T.rail, -0.35); for (let px = x + 20; px < x + w; px += 31) g.fillRect(px, ry - 2, 1.2, 4); }
      g.restore();
    }
  }
  function bed(g, x, y, w, h, r, T, rnd, cols) {
    g.save(); rr(g, x, y, w, h, r); g.fillStyle = vgrad(g, y, y + h, cols); g.fill(); g.clip();
    for (let i = 0; i < w * h / 34; i++) { // ballast
      g.fillStyle = rnd() < 0.5 ? shadowOf(T, 0.13) : `rgba(255,255,255,${T.dark || T.id === 'neon' ? 0.05 : 0.35})`;
      dot(g, x + rnd() * w, y + rnd() * h, 0.5 + rnd() * 0.8);
    }
    const gr = g.createLinearGradient(0, y, 0, y + 7); gr.addColorStop(0, shadowOf(T, 0.24)); gr.addColorStop(1, `rgba(${T.shadow},0)`);
    g.fillStyle = gr; g.fillRect(x, y, w, 7);
    g.restore();
    rr(g, x + 0.5, y + 0.5, w - 1, h - 1, r); g.strokeStyle = shadowOf(T, 0.2); g.lineWidth = 1; g.stroke();
  }
  function drawLane(g, x, y, w, h, off, T) {
    const rnd = mulberry32(31);
    if (T.art) { Art.drawLane(g, x, y, w, h, off, T, rnd); return; }
    bed(g, x, y - h / 2, w, h, 8, T, rnd, T.bed);
    drawRails(g, x, w, y, off, h / 2, T, rnd);
    if (T.id === 'garden') for (let i = 0; i < 26; i++) { const px = x + 14 + rnd() * (w - 28), py = y + (rnd() < 0.5 ? -1 : 1) * (h / 2 - 1.5); leaf(g, px, py, 4 + rnd() * 2, rnd() * TAU, T.edge[1 + (i % 2)]); }
    if (T.id === 'winter') for (let i = 0; i < 22; i++) { g.fillStyle = `rgba(255,255,255,${T.dark ? 0.35 : 0.8})`; g.beginPath(); g.ellipse(x + rnd() * w, y + (rnd() < 0.5 ? -1 : 1) * (h / 2 - 1), 6 + rnd() * 7, 1.8, 0, 0, TAU); g.fill(); }
  }
  // The hood over each end of the lane. side 1: opening on its right.
  function drawHood(g, x, y, w, h, side, T) {
    if (T.art) { Art.drawHood(g, x, y, w, h, side, T); return; }
    const rnd = mulberry32(side > 0 ? 41 : 43);
    g.save(); g.shadowColor = shadowOf(T, 0.32); g.shadowBlur = 9; g.shadowOffsetY = 3;
    rr(g, x, y, w, h, 9); g.fillStyle = vgrad(g, y, y + h, T.hood); g.fill(); g.restore();
    g.save(); rr(g, x, y, w, h, 9); g.clip();
    if (T.id === 'garden') for (let i = 0; i < 90; i++) leaf(g, x + rnd() * w, y + rnd() * h, 5 + rnd() * 3.5, rnd() * TAU, T.edge[1 + (i % 2)], i % 4 ? null : 'rgba(255,255,255,0.25)');
    if (T.id === 'cabin') for (let py = y; py < y + h; py += 8) { g.fillStyle = shadowOf(T, 0.38); g.fillRect(x, py, w, 1.1); g.fillStyle = 'rgba(255,225,180,0.2)'; g.fillRect(x, py + 1.1, w, 0.9); grain(g, x, py, w, 8, rnd, T.edge[0], 3); }
    if (T.id === 'candy') { g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 4; for (let p = -h; p < h; p += 13) line(g, [[x - 2, y + p + h], [x + w + 2, y + p + h - w]]); }
    if (T.id === 'zen') for (let i = 0; i < 150; i++) { g.fillStyle = rnd() < 0.5 ? shadowOf(T, 0.2) : 'rgba(255,255,255,0.16)'; g.fillRect(x + rnd() * w, y + rnd() * h, 1.2, 1.2); }
    if (T.id === 'classic') for (const py of [y + h * 0.34, y + h * 0.66]) { g.fillStyle = shadowOf(T, 0.14); g.fillRect(x, py, w, 1); }
    const sheen = g.createLinearGradient(x, y, x, y + h * 0.4); sheen.addColorStop(0, `rgba(255,255,255,${T.dark ? 0.14 : 0.4})`); sheen.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = sheen; g.fillRect(x, y, w, h * 0.4);
    g.restore();
    const mw = 9, mx = side > 0 ? x + w - mw - 2 : x + 2;
    rr(g, mx, y + 7, mw, h - 14, 4.5);
    const m = g.createLinearGradient(side > 0 ? mx : mx + mw, 0, side > 0 ? mx + mw : mx, 0);
    m.addColorStop(0, `rgba(${T.dark || T.id === 'neon' ? '0,0,0' : '48,34,20'},0.85)`); m.addColorStop(1, `rgba(${T.dark || T.id === 'neon' ? '0,0,0' : '48,34,20'},0.35)`);
    g.fillStyle = m; g.fill();
    rr(g, x + 0.5, y + 0.5, w - 1, h - 1, 8.5); g.strokeStyle = shadowOf(T, 0.35); g.lineWidth = 1; g.stroke();
    if (T.id === 'classic') for (const py of [y + 5, y + h - 5]) { g.fillStyle = T.trim; dot(g, x + w / 2, py, 1.5); }
    if (T.id === 'winter') { g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(x + w / 2, y + 2, w * 0.52, 4, 0, 0, TAU); g.fill(); }
    if (T.id === 'neon') tube(g, () => rr(g, x + 2, y + 2, w - 4, h - 4, 7), T.rail, 1.5);
  }

  // A siding: a slab with a short length of rail and a buffer at each end.
  function drawSiding(g, x, y, w, h, off, T, i = 0) {
    if (T.art) { Art.drawSiding(g, x, y, w, h, off, T, i); return; }
    const rnd = mulberry32(61 + i), cy = y + h / 2 - 5, r = T.id === 'cabin' ? 5 : 12;
    g.save(); g.shadowColor = shadowOf(T, 0.22); g.shadowBlur = 8; g.shadowOffsetY = 3;
    rr(g, x, y, w, h, r); g.fillStyle = vgrad(g, y, y + h, T.slab); g.fill(); g.restore();
    g.save(); rr(g, x, y, w, h, r); g.clip();
    if (T.id === 'cabin') grain(g, x, y, w, h, rnd, T.edge[0], 14);
    if (T.id === 'zen') for (let k = 0; k < 120; k++) { g.fillStyle = rnd() < 0.5 ? shadowOf(T, 0.12) : 'rgba(255,255,255,0.14)'; g.fillRect(x + rnd() * w, y + rnd() * h, 1, 1); }
    drawRails(g, x + 6, w - 12, cy, off, Math.min(off + 5, h / 2 - 4), T, rnd, 0.62);
    g.restore();
    for (const bx of [x + 4, x + w - 7]) {
      g.fillStyle = shadowOf(T, 0.3); rr(g, bx, cy - off - 2.5, 3.4, off * 2 + 7, 1.6); g.fill();
      g.fillStyle = T.id === 'neon' ? T.trim : shift(T.sleeper, T.dark ? 0.15 : -0.1); rr(g, bx, cy - off - 3.5, 3, off * 2 + 7, 1.5); g.fill();
    }
    rr(g, x + 0.75, y + 0.75, w - 1.5, h - 1.5, r - 0.5); g.strokeStyle = `rgba(255,255,255,${T.dark || T.id === 'neon' ? 0.1 : 0.7})`; g.lineWidth = 1.2; g.stroke();
    rr(g, x, y, w, h, r); g.strokeStyle = shadowOf(T, 0.3); g.lineWidth = 0.8; g.stroke();
    if (T.id === 'garden') for (const [px, a] of [[x + 6, -1], [x + w - 6, 2.2]]) for (let k = 0; k < 4; k++) leaf(g, px, y + h - 4, 6, a + k * 0.6, T.edge[1 + (k % 2)]);
    if (T.id === 'winter') { g.fillStyle = `rgba(255,255,255,${T.dark ? 0.7 : 1})`; g.beginPath(); g.ellipse(x + w * 0.3, y + 1, w * 0.24, 2.4, 0, 0, TAU); g.ellipse(x + w * 0.72, y + 1, w * 0.18, 2, 0, 0, TAU); g.fill(); }
    if (T.id === 'neon') { g.save(); g.globalAlpha = 0.75; tube(g, () => rr(g, x + 1, y + 1, w - 2, h - 2, 11), '#8f6bff', 1.3); g.restore(); }
  }

  // ---------- Carts ----------
  // A cart from above, centred on 0,0, pointing along `dir`. `size` is one
  // yard cell. The sand inside is added by game.js as it fills.
  const binInset = (size) => Math.max(4.5, size * 0.165);
  function cartBox(len, dir, size) {
    const horiz = dir === 1 || dir === 3;
    return { horiz, w: (horiz ? len * size : size) - 6.5, h: (horiz ? size : len * size) - 6.5 };
  }
  function drawCart(g, hex, len, dir, size, T, symbolRoom = false) {
    if (T.art) { const b = cartBox(len, dir, size), c = cartColors(hex, T); Art.drawCart(g, hex, T, { x: -b.w / 2, y: -b.h / 2, w: b.w, h: b.h, horiz: b.horiz, size, inset: binInset(size), c, mix, arrow: () => drawArrow(g, hex, b, dir, size, T, c, symbolRoom) }); return; }
    const { horiz, w, h } = cartBox(len, dir, size), x = -w / 2, y = -h / 2;
    const c = cartColors(hex, T), id = T.id, neon = id === 'neon', rad = { zen: 11, cabin: 4.5, candy: 10 }[id] || 8;
    const rnd = mulberry32(len * 7 + dir);
    // wheels under both long sides
    const wl = Math.min(11, size * 0.27), wt = 4;
    for (const f of [0.19, 0.81]) for (const side of [0, 1]) {
      const bx = horiz ? x + w * f - wl / 2 : side ? x + w - 1.6 : x - wt + 1.6, by = horiz ? (side ? y + h - 1.6 : y - wt + 1.6) : y + h * f - wl / 2;
      const ww = horiz ? wl : wt, wh = horiz ? wt : wl;
      rr(g, bx, by, ww, wh, 1.8); g.fillStyle = id === 'candy' ? '#fff5f7' : id === 'garden' || id === 'cabin' ? (T.dark ? '#9a7750' : '#6b4a2c') : T.wheel; g.fill();
      if (id === 'candy') { g.save(); g.clip(); g.fillStyle = '#dc3f66'; for (let k = 0; k < wl; k += 4) g.fillRect(horiz ? bx + k : bx, horiz ? by : by + k, horiz ? 2 : ww, horiz ? wh : 2); g.restore(); }
      rr(g, bx, by, ww, wh, 1.8); g.strokeStyle = shadowOf(T, 0.5); g.lineWidth = 0.7; g.stroke();
    }
    // hull
    g.save();
    g.shadowColor = neon ? shift(hex, 0.3) : shadowOf(T, 0.34); g.shadowBlur = neon ? 11 : 9; g.shadowOffsetY = neon ? 0 : 4;
    rr(g, x, y, w, h + (neon ? 0 : 2.4), rad); g.fillStyle = neon ? hex : mix(hex, -0.42); g.fill(); g.restore(); // its side, seen below the top
    g.save(); rr(g, x, y, w, h, rad); g.clip();
    const hull = g.createLinearGradient(x, y, x + w * 0.4, y + h);
    const gloss = id === 'zen' ? 0.14 : 0.3;
    hull.addColorStop(0, mix(hex, gloss)); hull.addColorStop(0.45, hex); hull.addColorStop(1, mix(hex, -0.16));
    g.fillStyle = hull; g.fillRect(x, y, w, h);
    HULL[id] && HULL[id](g, x, y, w, h, T, hex, horiz, rnd, size);
    g.restore();
    // a lit top edge, a shaded lower one, then the outline that sets it off the yard
    rr(g, x + 1.9, y + 1.9, w - 3.8, h - 3.8, rad - 1.6); g.strokeStyle = `rgba(255,255,255,${neon ? 0.3 : id === 'zen' ? 0.28 : 0.5})`; g.lineWidth = 1.1; g.stroke();
    if (neon) { g.save(); g.shadowColor = c.edge; g.shadowBlur = 8; }
    rr(g, x + 0.4, y + 0.4, w - 0.8, h - 0.8, rad); g.strokeStyle = c.edge; g.lineWidth = neon ? 1.8 : 1.5; g.stroke();
    if (neon) g.restore();
    // bin, sunk into the hull
    const inset = binInset(size), bx = x + inset, by = y + inset, bw = w - inset * 2, bh = h - inset * 2;
    g.save(); rr(g, bx, by, bw, bh, 4.5); g.fillStyle = c.bin; g.fill(); g.clip();
    for (const [x0, y0, x1, y1, a] of [[bx, by, bx, by + 7, 0.34], [bx, by, bx + 6, by, 0.24], [bx, by + bh, bx, by + bh - 3, 0.08]]) {
      const gr = g.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, `rgba(45,28,12,${a})`); gr.addColorStop(1, 'rgba(45,28,12,0)');
      g.fillStyle = gr; g.fillRect(bx, by, bw, bh);
    }
    g.restore();
    rr(g, bx, by, bw, bh, 4.5); g.strokeStyle = neon ? c.edge : mix(hex, -0.34); g.globalAlpha = neon ? 0.6 : 0.75; g.lineWidth = 1; g.stroke(); g.globalAlpha = 1;
    rr(g, bx - 0.9, by - 0.6, bw + 1.8, bh + 1.8, 5.2); g.strokeStyle = 'rgba(255,255,255,0.32)'; g.lineWidth = 0.7; g.stroke();
    CART_TOP[id] && CART_TOP[id](g, x, y, w, h, T, hex, horiz, rnd, size);
    drawArrow(g, hex, { horiz, w, h }, dir, size, T, c, symbolRoom);
  }
  // Which way a cart rolls, drawn in its bin.
  function drawArrow(g, hex, { horiz, w, h }, dir, size, T, c, symbolRoom) {
    const neon = T.id === 'neon', inset = binInset(size), bw = w - inset * 2, bh = h - inset * 2;
    const [dx, dy] = DIRS[dir], reach = (horiz ? w : h) * 0.5 - inset - 4.2, hs = Math.min(8, size * 0.21);
    const tail = symbolRoom ? reach - Math.min((horiz ? bh : bw) * 0.36, 6.5) * 2.6 - 2 : reach - 1;
    const tipX = dx * reach, tipY = dy * reach, baseX = tipX - dx * hs * 1.35, baseY = tipY - dy * hs * 1.35;
    const arrow = () => {
      g.lineWidth = Math.max(2.4, size * 0.085); g.lineCap = 'round'; g.lineJoin = 'round';
      line(g, [[-dx * tail, -dy * tail], [baseX, baseY]]);
      g.beginPath(); g.moveTo(tipX, tipY); g.lineTo(baseX - dy * hs, baseY + dx * hs); g.lineTo(baseX + dy * hs, baseY - dx * hs); g.closePath();
      g.lineWidth = 1.5; g.fill(); g.stroke();
    };
    g.save();
    if (neon) { g.shadowColor = shift(hex, 0.45); g.shadowBlur = 7; }
    else { g.save(); g.translate(0, 0.9); g.strokeStyle = g.fillStyle = 'rgba(255,255,255,0.55)'; arrow(); g.restore(); }
    g.strokeStyle = g.fillStyle = c.arrow; arrow();
    g.restore();
  }
  // HULL dresses the cart's rim (clipped to it); CART_TOP sits on top of it.
  const strap = (g, x, y, w, h, horiz, at, size, color) => { g.fillStyle = color; if (horiz) g.fillRect(x + w * at - size / 2, y, size, h); else g.fillRect(x, y + h * at - size / 2, w, size); };
  const HULL = {
    garden(g, x, y, w, h, T, hex, horiz) { // a planter made of slats
      g.fillStyle = mix(hex, -0.22); g.globalAlpha = 0.5;
      const n = horiz ? w : h; for (let p = 7; p < n; p += 7) horiz ? g.fillRect(x + p, y, 0.9, h) : g.fillRect(x, y + p, w, 0.9);
      g.globalAlpha = 1;
    },
    candy(g, x, y, w, h, T, hex, horiz) { // stripes at both ends
      g.save(); g.beginPath(); if (horiz) { g.rect(x, y, 9, h); g.rect(x + w - 9, y, 9, h); } else { g.rect(x, y, w, 9); g.rect(x, y + h - 9, w, 9); } g.clip();
      g.strokeStyle = 'rgba(255,255,255,0.72)'; g.lineWidth = 2.6; for (let p = -h; p < w + h; p += 7) line(g, [[x + p, y + h], [x + p + h, y]]);
      g.restore();
    },
    cabin(g, x, y, w, h, T, hex, horiz, rnd, size) {
      if (horiz) grain(g, x, y, w, h, rnd, mix(hex, -0.3), 12); else { g.save(); g.transform(0, 1, 1, 0, 0, 0); grain(g, y, x, h, w, rnd, mix(hex, -0.3), 12); g.restore(); }
    },
    zen(g, x, y, w, h, T, hex, horiz, rnd) { for (let i = 0; i < w * h / 14; i++) { g.fillStyle = rnd() < 0.55 ? 'rgba(40,30,20,0.15)' : 'rgba(255,255,255,0.2)'; g.fillRect(x + rnd() * w, y + rnd() * h, 1, 1); } },
  };
  const CART_TOP = {
    classic(g, x, y, w, h) { // brass rivets
      for (const [px, py] of [[x + 4, y + 4], [x + w - 4, y + 4], [x + 4, y + h - 4], [x + w - 4, y + h - 4]]) { g.fillStyle = 'rgba(70,45,10,0.45)'; dot(g, px, py + 0.5, 1.5); g.fillStyle = '#f2d79a'; dot(g, px, py, 1.2); }
    },
    garden(g, x, y, w, h, T) { // a sprig on two corners
      const L1 = T.dark ? '#86b268' : '#5f9244', L2 = T.dark ? '#a9cf86' : '#8dbf63';
      for (const [px, py, a] of [[x + 3, y + h - 3, -0.9], [x + w - 3, y + 3, 2.2]]) { leaf(g, px, py, 7.5, a - 0.8, L1); leaf(g, px, py, 7.5, a + 0.8, L1); leaf(g, px, py, 7, a, L2, 'rgba(255,255,255,0.4)'); }
      blossom(g, x + w - 4, y + 4, 2.8, 5, '#fffaf3', '#eab23c');
    },
    candy(g, x, y, w, h) { g.fillStyle = 'rgba(255,255,255,0.75)'; rr(g, x + 11, y + 2, Math.max(6, w * 0.24), 1.7, 0.9); g.fill(); },
    cabin(g, x, y, w, h, T, hex, horiz, rnd, size) { // iron bands across both ends
      const m = binInset(size) * 0.62;
      for (const at of [0, 1]) {
        const p = horiz ? [at ? x + w - m - 1.6 : x + 1.6, y + 1, m, h - 2] : [x + 1, at ? y + h - m - 1.6 : y + 1.6, w - 2, m];
        rr(g, ...p, 1); g.fillStyle = T.dark ? '#26221f' : '#4d4641'; g.fill();
        g.fillStyle = '#cfc6ba'; for (const s of [0.18, 0.82]) dot(g, horiz ? p[0] + m / 2 : x + w * s, horiz ? y + h * s : p[1] + m / 2, 0.95);
      }
    },
    winter(g, x, y, w, h, T, hex, horiz, rnd) { // snow caught on the upper edges
      g.save(); g.shadowColor = 'rgba(40,80,110,0.35)'; g.shadowBlur = 2; g.shadowOffsetY = 1; g.fillStyle = '#fdffff';
      g.beginPath(); g.moveTo(x + 2, y + 3);
      const n = Math.max(3, Math.round(w / 9)); for (let i = 0; i <= n; i++) { const px = x + 2 + (i / n) * (w - 4); g.quadraticCurveTo(px - (w - 4) / n / 2, y + 2.6 + (i % 2 ? 3.6 : 2), px, y + 2.4); }
      g.quadraticCurveTo(x + w - 1, y - 1.4, x + w * 0.6, y - 1.1); g.quadraticCurveTo(x + w * 0.3, y - 2.1, x + 4, y - 0.9); g.quadraticCurveTo(x, y, x + 2, y + 3); g.fill(); g.restore();
    },
  };

  // ---------- Pieces that drift and fall ----------
  const PIECES = {
    classic: { shapes: ['paper'], motes: ['mote'], light: [], dark: [], ring: ['#c0674f', '#d98a72'], fall: 46 },
    garden: { shapes: ['petal', 'leaf', 'petal', 'flower'], light: ['#f2a2b4', '#8fbf62', '#f7d067', '#fff3ee', '#c98ad6'], dark: ['#e7a3b3', '#8db86a', '#e3bf5a', '#efe0d8', '#b98ac4'], ring: ['#7ea85d', '#9ab88a'], fall: 34 },
    candy: { shapes: ['sprinkle', 'sprinkle', 'drop'], light: ['#e2496f', '#3aa6d0', '#f29a2e', '#7d5cc6', '#2fa27a', '#f5a3b8'], dark: ['#e07a96', '#66b4d4', '#e8ab58', '#a78fe0', '#5fbb9c', '#e3a9ba'], ring: ['#e2496f', '#e17c98'], fall: 56 },
    cabin: { shapes: ['maple', 'leaf'], light: ['#d9922e', '#b4452e', '#d27a4a', '#8a5a3c'], dark: ['#e0a24c', '#c4603f', '#d98a5a', '#b8895a'], ring: ['#c07a2e', '#d39a45'], fall: 36 },
    winter: { shapes: ['snow', 'mote', 'snow'], light: ['#7fb0c9', '#a9cfe0', '#ffffff', '#5f9dbb'], dark: ['#ffffff', '#cfe6f1', '#9fd0e6'], ring: ['#4f8fb0', '#8fbfd6'], fall: 22 },
    zen: { shapes: ['petal', 'mote', 'bamboo'], light: ['#e3a9a0', '#8f9a5a', '#d2b77e', '#7eaea3'], dark: ['#e8bcb2', '#b3bf7e', '#f3dfa8', '#b5d6cc'], ring: ['#8a7a5a', '#b9a888'], fall: 24 },
    neon: { shapes: ['star', 'mote', 'spark'], light: ['#e0218f', '#0fa6c9', '#8a4bff', '#e07a00'], dark: ['#ff5fc1', '#4fe3ff', '#b18cff', '#ffd35c', '#7dffb0'], ring: ['#9b3fd6', '#e070ff'], fall: 30, glow: true },
  };
  function drawPiece(g, shape, s, color) {
    g.fillStyle = color;
    switch (shape) {
      case 'paper': g.fillRect(-s / 2, -s * 0.36, s, s * 0.72); g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(-s / 2, -s * 0.36, s * 0.5, s * 0.72); break;
      case 'petal': g.beginPath(); g.moveTo(0, -s * 0.62); g.bezierCurveTo(s * 0.62, -s * 0.5, s * 0.5, s * 0.45, 0, s * 0.62); g.bezierCurveTo(-s * 0.5, s * 0.45, -s * 0.62, -s * 0.5, 0, -s * 0.62); g.fill(); break;
      case 'leaf': leaf(g, -s * 0.7, 0, s * 1.4, 0, color, 'rgba(255,255,255,0.35)'); break;
      case 'bamboo': leaf(g, -s * 0.9, 0, s * 1.8, 0, color); break;
      case 'flower': blossom(g, 0, 0, s * 0.72, 5, color, '#f5cf5a'); break;
      case 'sprinkle': rr(g, -s * 0.7, -s * 0.2, s * 1.4, s * 0.4, s * 0.2); g.fill(); g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(-s * 0.45, -s * 0.14, s * 0.9, s * 0.1); break;
      case 'drop': dot(g, 0, 0, s * 0.45); g.fillStyle = 'rgba(255,255,255,0.65)'; dot(g, -s * 0.14, -s * 0.16, s * 0.13); break;
      case 'maple': g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i / 10) * TAU, r = i % 2 ? s * 0.34 : s * (i === 4 || i === 6 ? 0.55 : 0.82); g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); g.strokeStyle = color; g.lineWidth = s * 0.1; line(g, [[0, 0], [0, s * 0.95]]); break;
      case 'snow': g.strokeStyle = color; g.lineWidth = Math.max(0.8, s * 0.13); g.lineCap = 'round'; for (let i = 0; i < 3; i++) { const a = (i * Math.PI) / 3, cx = Math.cos(a) * s * 0.75, cy = Math.sin(a) * s * 0.75; line(g, [[-cx, -cy], [cx, cy]]); } g.lineCap = 'butt'; break;
      case 'star': case 'spark': { const n = shape === 'star' ? 5 : 4, inner = shape === 'star' ? 0.42 : 0.2; g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + (i * Math.PI) / n, r = s * (i % 2 ? inner : 0.85); g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); break; }
      default: dot(g, 0, 0, s * 0.4);
    }
  }

  // ---------- The yard in bloom ----------
  // When a picture is finished the empty yard fills with these, centred on 0,0
  // and about `s` across. `hex` is one of the scene's own sand colors.
  function drawBloom(g, kind, s, hex, T) {
    if (T.art && Art.drawBloom(g, kind, s, T)) return;
    const r = s * 0.42, soft = shift(hex, 0.3);
    g.save();
    g.shadowColor = T.id === 'neon' ? soft : shadowOf(T, 0.3); g.shadowBlur = T.id === 'neon' ? 12 : 5; g.shadowOffsetY = T.id === 'neon' ? 0 : 2.5;
    const petals = (n, len, wid, col, a0 = 0) => { for (let i = 0; i < n; i++) { const a = a0 + (i / n) * TAU; g.beginPath(); g.ellipse(Math.cos(a) * len * 0.55, Math.sin(a) * len * 0.55, len * 0.5, wid, a, 0, TAU); g.fillStyle = col; g.fill(); } };
    if (T.id === 'classic') { // a folded paper pinwheel or a paper flower
      if (kind % 2) { for (let i = 0; i < 4; i++) { g.save(); g.rotate((i * Math.PI) / 2 + 0.3); g.fillStyle = i % 2 ? soft : hex; g.beginPath(); g.moveTo(0, 0); g.lineTo(r, 0); g.lineTo(r, -r * 0.2); g.quadraticCurveTo(r * 0.6, -r * 0.85, 0, 0); g.fill(); g.restore(); } g.shadowBlur = 0; g.fillStyle = T.trim; dot(g, 0, 0, r * 0.15); }
      else { petals(6, r, r * 0.34, hex); g.shadowBlur = 0; petals(6, r * 0.66, r * 0.2, soft, 0.5); g.fillStyle = T.trim; dot(g, 0, 0, r * 0.17); }
    } else if (T.id === 'garden') {
      for (const a of [0.5, 2.6, 4.4]) leaf(g, 0, 0, r * 1.15, a, T.edge[1], 'rgba(255,255,255,0.3)');
      petals(kind % 2 ? 8 : 5, r * 0.94, r * (kind % 2 ? 0.2 : 0.34), kind % 3 === 2 ? '#fffaf3' : shift(hex, 0.12), kind); g.shadowBlur = 0;
      if (!(kind % 2)) petals(5, r * 0.56, r * 0.17, soft, kind + 0.6);
      g.fillStyle = '#f0b83f'; dot(g, 0, 0, r * 0.23); g.fillStyle = 'rgba(150,90,10,0.35)'; dot(g, r * 0.05, r * 0.06, r * 0.11);
    } else if (T.id === 'candy') {
      if (kind % 2) { // a wrapped sweet
        g.rotate(-0.5); g.fillStyle = soft; for (const d of [-1, 1]) { g.beginPath(); g.moveTo(d * r * 0.45, 0); g.lineTo(d * r * 1.1, -r * 0.42); g.lineTo(d * r * 0.95, 0); g.lineTo(d * r * 1.1, r * 0.42); g.closePath(); g.fill(); }
        g.fillStyle = hex; dot(g, 0, 0, r * 0.6); g.shadowBlur = 0; g.save(); g.beginPath(); g.arc(0, 0, r * 0.6, 0, TAU); g.clip(); g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = r * 0.15; for (let p = -1; p <= 1; p += 0.5) line(g, [[p * r - r * 0.3, r], [p * r + r * 0.3, -r]]); g.restore();
      } else { // a swirled lollipop
        g.fillStyle = '#fffaf8'; dot(g, 0, 0, r * 0.82); g.shadowBlur = 0; g.fillStyle = hex;
        for (let i = 0; i < 6; i++) { g.save(); g.rotate((i / 6) * TAU); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(r * 0.5, -r * 0.1, r * 0.8, r * 0.14); g.arc(0, 0, r * 0.81, 0.17, 0.17 + TAU / 12); g.quadraticCurveTo(r * 0.45, r * 0.22, 0, 0); g.fill(); g.restore(); }
      }
      g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,0.8)'; g.beginPath(); g.ellipse(-r * 0.26, -r * 0.34, r * 0.2, r * 0.1, -0.7, 0, TAU); g.fill();
    } else if (T.id === 'cabin') {
      if (kind % 2) { g.rotate(kind * 0.7); drawPiece(g, 'maple', r * 1.15, ['#d9922e', '#b4452e', '#c9672f'][kind % 3]); g.shadowBlur = 0; g.strokeStyle = 'rgba(255,230,190,0.5)'; g.lineWidth = 0.9; for (const a of [-Math.PI / 2, -0.95, -2.2]) line(g, [[0, 0], [Math.cos(a) * r * 0.65, Math.sin(a) * r * 0.65]]); }
      else { g.fillStyle = '#b8442f'; dot(g, 0, 0, r * 0.82); g.shadowBlur = 0; const gr = g.createRadialGradient(-r * 0.3, -r * 0.35, 0, 0, 0, r * 0.85); gr.addColorStop(0, 'rgba(255,200,170,0.65)'); gr.addColorStop(1, 'rgba(70,10,0,0.25)'); g.fillStyle = gr; dot(g, 0, 0, r * 0.82); g.fillStyle = '#fff4e2'; for (const [a, d, q] of [[0.4, 0.45, 0.15], [1.9, 0.5, 0.12], [3.3, 0.42, 0.17], [4.9, 0.52, 0.13], [0, 0, 0.14]]) dot(g, Math.cos(a) * r * d, Math.sin(a) * r * d, r * q); }
    } else if (T.id === 'winter') {
      const col = T.dark ? '#eefaff' : '#4d93b3'; g.strokeStyle = col; g.lineCap = 'round'; g.lineWidth = Math.max(1.2, r * 0.13);
      for (let i = 0; i < 6; i++) { g.save(); g.rotate((i * Math.PI) / 3 + kind * 0.2); line(g, [[0, 0], [r, 0]]); for (const d of kind % 2 ? [0.5, 0.75] : [0.62]) { line(g, [[r * d, 0], [r * (d + 0.22), -r * 0.24]]); line(g, [[r * d, 0], [r * (d + 0.22), r * 0.24]]); } g.restore(); }
      g.fillStyle = col; dot(g, 0, 0, r * 0.16);
    } else if (T.id === 'zen') {
      if (kind % 3 === 0) { for (const [dx, dy, q] of [[0, r * 0.26, 0.8], [r * 0.05, -r * 0.02, 0.56], [-r * 0.02, -r * 0.28, 0.34]]) pebble(g, dx, dy, r * q, r * q * 0.62, T, mulberry32(kind)); }
      else { g.fillStyle = T.dark ? '#6f8558' : '#8ba06a'; g.beginPath(); g.arc(0, 0, r * 0.95, 0.5, TAU + 0.12); g.lineTo(0, 0); g.fill(); g.shadowBlur = 2; petals(8, r * 0.82, r * 0.2, '#f6d9d4'); petals(8, r * 0.55, r * 0.15, '#fff3f0', 0.4); g.fillStyle = '#ecc45c'; dot(g, 0, 0, r * 0.15); }
    } else {
      const col = ['#ff4fb8', '#25d3f5', '#a77bff', '#ffd35c', '#5dffa5'][kind % 5];
      tube(g, () => { g.beginPath(); if (kind % 3 === 1) { g.moveTo(0, r * 0.7); g.bezierCurveTo(-r * 1.5, -r * 0.3, -r * 0.5, -r * 1.1, 0, -r * 0.35); g.bezierCurveTo(r * 0.5, -r * 1.1, r * 1.5, -r * 0.3, 0, r * 0.7); } else { const n = kind % 3 ? 4 : 5; for (let i = 0; i <= n * 2; i++) { const a = -Math.PI / 2 + (i * Math.PI) / n, q = r * (i % 2 ? 0.4 : 0.9); g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); } } g.closePath(); }, col, 2);
    }
    g.restore();
  }

  // ---------- Settings miniature ----------
  // A corner of the board in this theme: framed sand, a stretch of rail, a cart.
  function drawPreview(canvas, id, dark) {
    const g = canvas.getContext('2d'), T = tokens(id, dark), k = canvas.width / 130;
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, 130, 66);
    const fx = 8, fy = 7, fw = 52, fh = 36, t = 5;
    g.save(); g.translate(fx, fy); g.scale(0.5, 0.5); drawFrame(g, 0, 0, fw * 2, fh * 2, t * 2, T); g.restore();
    g.save(); rr(g, fx + t, fy + t, fw - 2 * t, fh - 2 * t, 3); g.clip();
    const px = fx + t, py = fy + t, pw = fw - 2 * t, ph = fh - 2 * t, C = globalThis.SandScenes.PALETTES[0].colors.map((c) => c[1]);
    g.fillStyle = C[0]; g.fillRect(px, py, pw, ph);
    g.fillStyle = C[4]; dot(g, px + pw * 0.72, py + ph * 0.3, 3.6);
    const hill = (c, a, b, d) => { g.fillStyle = c; g.beginPath(); g.moveTo(px, py + ph * a); g.quadraticCurveTo(px + pw * 0.5, py + ph * b, px + pw, py + ph * d); g.lineTo(px + pw, py + ph); g.lineTo(px, py + ph); g.fill(); };
    hill(C[1], 0.42, 0.2, 0.62); hill(C[5], 0.6, 0.85, 0.5); hill(C[2], 0.78, 0.6, 0.95);
    g.restore();
    g.save(); g.translate(67, 7); g.scale(0.5, 0.5); drawYard(g, 4, 4, 106, 66, T, { x: 8, y: 11, g: 48, cols: 2, rows: 1 }); g.restore();
    g.save(); g.translate(95.5, 25); drawCart(g, C[5], 2, 1, 25, T); g.restore();
    g.save(); g.translate(0, 55); g.scale(0.6, 0.6); drawLane(g, 8, 0, 201, 23, 7.5, T); g.restore();
  }

  globalThis.SandLooks = {
    LOOKS, lookById, tokens, shadowOf, contrast, cartColors, PIECES,
    rr, drawYard, drawFrame, drawOver, drawGold, drawGlass, drawLane, drawHood, drawSiding, drawCart, cartBox, binInset, drawPiece, drawBloom, drawPreview,
  };
})();
