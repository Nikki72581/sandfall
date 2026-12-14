/* Sandfall — a calm sand-sorting puzzle.
 *
 * How it plays:
 *  - Carts sit packed in a yard. Each has an arrow; tap it and it rolls that
 *    way if the path is clear (otherwise it bumps and slides back).
 *  - Freed carts join a looping track under the picture (up to 5 at a time).
 *  - As a cart passes under sand of its color, that sand pours down into it.
 *  - Full carts leave the track. Tap a cart on the track to park it on a
 *    siding; tap a parked cart to send it back out.
 *
 * Plain JS, no dependencies. Every scene is generated from a seed.
 */
(() => {
  'use strict';

  // ---------- Tuning ----------
  const COLS = 180, ROWS = 120;        // picture size in grains
  const TRACK_CAP = 5;                 // carts on the track at once
  const LAP_SECONDS = 6.5;             // time to cross the visible track
  const PULL_RATE = 380;               // grains/sec through a cart's gate
  const FALL_RATE = 110;               // grain steps/sec (how fast sand falls)
  const SLIDE_CHANCE = 0.72;           // how readily grains slide off a slope
  const GATE = 3;                      // gate half-width under a cart, in grains
  const GRAVITY = 1500;                // px/s² for the falling stream
  const CART_TARGETS = [990, 1620];    // small and large cart capacity
  const YARD_COLS = 6, YARD_ROWS = 7;
  const START_SIDINGS = 3, MAX_SIDINGS = 6;

  const SKY = 0, MOUNTAIN = 1, TREE = 2, WATER = 3, HILL = 4, EMBER = 5;
  // Each grain value is role * SHADES + shade; shades are subtle tone steps.
  const SHADE_STEPS = [-0.11, -0.075, -0.045, -0.018, 0.008, 0.035, 0.065, 0.1];
  const SHADES = SHADE_STEPS.length;
  const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // up, right, down, left

  // Role order in each palette: sky, mountain, tree, water, hill, ember.
  const PALETTES = [
    { name: 'River Valley', colors: [
      ['Sand', '#f0e2cb'], ['Teal', '#7eaea3'], ['Pine', '#2f5d52'],
      ['Sage', '#b8d6d0'], ['Gold', '#eba65d'], ['Rust', '#d16942']] },
    { name: 'Desert Dusk', colors: [
      ['Blush', '#f3d6c9'], ['Lilac', '#a497c0'], ['Plum', '#4d3d60'],
      ['Mist', '#e8e2f0'], ['Dune', '#e7b47a'], ['Clay', '#bf634c']] },
    { name: 'Coastal Morning', colors: [
      ['Foam', '#e8efe9'], ['Slate', '#87a0b3'], ['Moss', '#4d6a49'],
      ['Sea', '#a6d0d2'], ['Straw', '#e5cc8c'], ['Coral', '#df8768']] },
    { name: 'Autumn Orchard', colors: [
      ['Cream', '#f6e7d0'], ['Heather', '#b88a7c'], ['Bark', '#5b3a33'],
      ['Frost', '#b9d4d2'], ['Amber', '#e2a33f'], ['Maple', '#b4452e']] },
    { name: 'Northern Night', colors: [
      ['Night', '#2e3a58'], ['Dusk', '#7486ad'], ['Spruce', '#23534d'],
      ['Ice', '#cde4ea'], ['Moon', '#efdca4'], ['Berry', '#a6436c']] },
    { name: 'Lavender Fields', colors: [
      ['Haze', '#f2ecf4'], ['Iris', '#6f79a8'], ['Olive', '#4a542f'],
      ['Brook', '#aacdda'], ['Lavender', '#c3a7e0'], ['Poppy', '#e2735f']] },
  ];

  // ---------- DOM ----------
  const $ = (id) => document.getElementById(id);
  const stage = $('stage');
  const canvas = $('game');
  const ctx = canvas.getContext('2d');
  const hintEl = $('hint');
  const barFill = $('barFill');
  const pctEl = $('pct');
  const doneEl = $('done');
  const soundBtn = $('soundBtn');
  const FONT = "'Cormorant Garamond', Georgia, serif";

  // ---------- Helpers ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function smoothNoise(rng, segs) {
    const p = Array.from({ length: segs + 1 }, rng);
    return (x) => {
      const f = Math.max(0, Math.min(0.99999, x)) * segs;
      const i = Math.floor(f), t = f - i, s = t * t * (3 - 2 * t);
      return p[i] + (p[i + 1] - p[i]) * s;
    };
  }
  function ridge(rng, a, b) {
    const n1 = smoothNoise(rng, a), n2 = smoothNoise(rng, b);
    return (x) => 0.7 * n1(x) + 0.3 * n2(x) - 0.5;
  }
  function mixRGB(hex, amt) { // amt > 0 lightens toward white, < 0 darkens
    const n = parseInt(hex.slice(1), 16);
    const r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const t = amt < 0 ? 0 : 255, p = Math.abs(amt);
    return [Math.round(r + (t - r) * p), Math.round(g + (t - g) * p), Math.round(b + (t - b) * p)];
  }
  function mix(hex, amt) { const [r, g, b] = mixRGB(hex, amt); return `rgb(${r},${g},${b})`; }
  function luminance(hex) {
    const n = parseInt(hex.slice(1), 16);
    return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  }
  function weighted(rng, weights) {
    const sum = weights.reduce((a, b) => a + b, 0);
    let x = rng() * sum;
    for (let i = 0; i < weights.length; i++) { x -= weights[i]; if (x <= 0) return i; }
    return weights.length - 1;
  }
  const ease = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
  const easeOutBack = (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const roleOf = (v) => (v / SHADES) | 0;
  function roundRect(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
    remove(k) { try { localStorage.removeItem(k); } catch { /* private mode */ } },
  };

  // A small tile of light and dark specks, laid over sand in the carts.
  const speckle = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 40;
    const g = c.getContext('2d');
    const r = mulberry32(7);
    for (let i = 0; i < 220; i++) {
      g.fillStyle = r() < 0.5 ? `rgba(255,255,255,${0.15 + r() * 0.2})` : `rgba(40,25,10,${0.08 + r() * 0.12})`;
      g.fillRect((r() * 40) | 0, (r() * 40) | 0, 1, 1);
    }
    return ctx.createPattern(c, 'repeat');
  })();

  // ---------- Picture generation ----------
  // Returns each cell's role (which color) and tone (0..1, light within that
  // color), so the sand shows gradients, ripples and furrows, not just noise.
  // Each scene uses one of six landscapes ("compositions"), and from scene 7
  // on they come round again with new layouts and a different palette.
  const COMPOSITION_NAMES = ['River Valley', 'Desert Dusk', 'Coastal Morning', 'Autumn Orchard', 'Northern Night', 'Lavender Fields'];
  const ROMAN = ['', ' II', ' III', ' IV', ' V', ' VI', ' VII', ' VIII', ' IX', ' X'];
  const compositionOf = (i) => i % COMPOSITION_NAMES.length;
  const paletteOf = (i) => PALETTES[(i + Math.floor(i / PALETTES.length)) % PALETTES.length];
  function sceneTitle(i) {
    const cycle = Math.floor(i / COMPOSITION_NAMES.length);
    return COMPOSITION_NAMES[compositionOf(i)] + (cycle < ROMAN.length ? ROMAN[cycle] : ` ${cycle + 1}`);
  }

  function generatePicture(seed, comp = 0) {
    const rng = mulberry32(seed);
    if (comp > 0) return paintComposition(COMPOSERS[comp](rng), rng);
    const flip = rng() < 0.5;
    const mtn = ridge(rng, 3, 9), hill = ridge(rng, 2, 7), ember = ridge(rng, 2, 6);
    const forest = ridge(rng, 3, 11), front = ridge(rng, 2, 5), front2 = ridge(rng, 3, 6);
    const sun = { x: 0.7 + rng() * 0.16, y: 0.13 + rng() * 0.06, r: 0.065 + rng() * 0.02 };
    const river = { start: 0.46 + rng() * 0.06, phase: rng() * Math.PI * 2, amp: 0.1 + rng() * 0.06, freq: 4 + rng() * 2 };
    const trees = [];
    const nTrees = 10 + Math.floor(rng() * 6);
    for (let i = 0; i < nTrees; i++) {
      const left = rng() < 0.6;
      trees.push({
        x: left ? 0.02 + rng() * 0.32 : 0.68 + rng() * 0.3,
        base: left ? 0.55 + rng() * 0.2 : 0.62 + rng() * 0.16,
        h: 0.12 + rng() * 0.18,
        w: 0.022 + rng() * 0.016,
      });
    }
    const clouds = [];
    const nClouds = 2 + Math.floor(rng() * 3);
    for (let i = 0; i < nClouds; i++) {
      const cx = 0.08 + rng() * 0.55, cy = 0.06 + rng() * 0.14, w = 0.07 + rng() * 0.08;
      // a cloud is a few overlapping puffs
      for (let k = 0; k < 3; k++) clouds.push({ x: cx + (k - 1) * w * 0.55, y: cy - (k === 1 ? 0.015 : 0), w: w * (k === 1 ? 0.6 : 0.45), h: 0.022 + (k === 1 ? 0.012 : 0) });
    }
    const lightDir = sun.x > 0.5 ? 1 : -1; // in flipped space the sun is always right

    const grid = new Uint8Array(COLS * ROWS);
    const tone = new Float32Array(COLS * ROWS);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        let x = (c + 0.5) / COLS;
        const y = (r + 0.5) / ROWS;
        if (flip) x = 1 - x;
        const j = (rng() - 0.5) * 0.02;
        const yy = y + j;

        // Sky: lighter toward the horizon and around the sun, with clouds.
        let role = SKY;
        const sd = Math.hypot((x - sun.x) * COLS, (y - sun.y) * ROWS) / COLS;
        let t = 0.18 + 0.5 * Math.min(1, y / 0.42) + Math.max(0, 0.3 - sd * 1.4);
        for (const cl of clouds) {
          const d = ((x - cl.x) / cl.w) ** 2 + ((y - cl.y) / cl.h) ** 2;
          if (d < 1) t = Math.max(t, 1 - d * 0.25 - (y - cl.y) * 4);
        }
        if (rng() < 0.004) t = 1; // the odd bright speck (stars at night)
        if (sd < sun.r) { role = HILL; t = 0.95 - (sd / sun.r) * 0.45; }

        const mB = 0.24 + (mtn(x) + 0.5) * 0.24;
        if (yy > mB) {
          role = MOUNTAIN;
          const slope = (mtn(x + 0.008) - mtn(x - 0.008)) * 60 * lightDir;
          t = 0.5 + clamp(slope, -0.4, 0.4) - (yy - mB) * 1.2 + (yy - mB < 0.02 ? 0.35 : 0);
        }
        const hB = 0.38 + 0.24 * (1 - x) + 0.1 * hill(x);
        if (yy > hB) { role = HILL; t = 0.55 + 0.3 * Math.sin((yy - hB) * 70) - (yy - hB) * 0.6; }
        const eB = 0.52 + 0.2 * (1 - x) + 0.1 * ember(x);
        if (yy > eB) { role = EMBER; t = 0.6 + 0.25 * Math.sin((yy - eB) * 55 + x * 6) - (yy - eB) * 0.8; }
        const fB = 0.54 + 0.24 * x + 0.07 * forest(x);
        if (yy > fB) { role = TREE; t = 0.62 - (yy - fB) * 2.2 + (rng() < 0.12 ? 0.3 : 0); }
        const frB = 0.78 + 0.08 * x + 0.08 * front(x);
        if (yy > frB) { role = HILL; t = 0.65 + 0.25 * Math.sin((yy - frB) * 80) - (yy - frB) * 1.2; }
        const f2B = 0.89 - 0.05 * x + 0.06 * front2(x);
        if (yy > f2B) { role = EMBER; t = 0.7 + 0.2 * Math.sin((yy - f2B) * 90 - x * 8) - (yy - f2B) * 2; }

        if (y > river.start) {
          const k = (y - river.start) / (1 - river.start);
          const xr = 0.5 + river.amp * Math.sin(k * river.freq + river.phase) * (0.5 + 0.8 * k);
          const w = 0.015 + 0.05 * k + 0.07 * k * k;
          const dx = Math.abs(x - xr);
          if (dx < w + j * 0.5) {
            role = WATER;
            // glints run across the current; banks are a touch darker
            const ripple = Math.sin(y * ROWS * 1.6 + x * 23 + river.phase * 3);
            t = 0.45 + (ripple > 0.72 ? 0.5 : 0) - (dx / w) * 0.25 + k * 0.1;
          }
        }
        for (const tr of trees) {
          const top = tr.base - tr.h;
          const half = tr.w * (yy - top) / tr.h;
          if (yy > top && yy < tr.base && Math.abs(x - tr.x) < half) {
            role = TREE;
            const side = (x - tr.x) / Math.max(half, 1e-3) * lightDir; // lit on the sun side
            t = 0.35 + side * 0.3 + (1 - (yy - top) / tr.h) * 0.25;
            break;
          }
        }
        grid[r * COLS + c] = role;
        tone[r * COLS + c] = t;
      }
    }
    return { grid, tone, sun: { x: flip ? 1 - sun.x : sun.x, y: sun.y } };
  }

  // ---------- More landscapes ----------
  // Each composer sets up its layout from the random stream, then paints one
  // cell at a time: o.role is which of the six colours, o.t its shade (0..1).
  // Distances are in picture widths (the picture is 1.5x wider than tall).
  const dist = (x, y, cx, cy) => Math.hypot(x - cx, (y - cy) / 1.5);
  function paintComposition(scene, rng) {
    const grid = new Uint8Array(COLS * ROWS);
    const tone = new Float32Array(COLS * ROWS);
    const o = { role: SKY, t: 0 };
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        let x = (c + 0.5) / COLS;
        const y = (r + 0.5) / ROWS;
        if (scene.flip) x = 1 - x;
        const j = (rng() - 0.5) * 0.02; // grainy edges
        o.role = SKY; o.t = 0.5;
        scene.paint(x, y, j, o, rng);
        grid[r * COLS + c] = o.role;
        tone[r * COLS + c] = clamp(o.t, 0, 1);
      }
    }
    const sun = scene.sun;
    return { grid, tone, sun: { x: scene.flip ? 1 - sun.x : sun.x, y: sun.y } };
  }

  // Sky lighter toward the horizon and around the sun, with puffy clouds.
  function makeSky(rng, sun, horizon, nClouds) {
    const clouds = [];
    for (let i = 0; i < nClouds; i++) {
      const cx = 0.08 + rng() * 0.6, cy = 0.06 + rng() * 0.16, w = 0.07 + rng() * 0.08;
      for (let k = 0; k < 3; k++) clouds.push({ x: cx + (k - 1) * w * 0.55, y: cy - (k === 1 ? 0.015 : 0), w: w * (k === 1 ? 0.6 : 0.45), h: 0.022 + (k === 1 ? 0.012 : 0) });
    }
    return (x, y) => {
      const sd = dist(x, y, sun.x, sun.y);
      let t = 0.18 + 0.5 * Math.min(1, y / horizon) + Math.max(0, 0.3 - sd * 1.4);
      for (const cl of clouds) {
        const d = ((x - cl.x) / cl.w) ** 2 + ((y - cl.y) / cl.h) ** 2;
        if (d < 1) t = Math.max(t, 1 - d * 0.25 - (y - cl.y) * 4);
      }
      return t;
    };
  }

  // Desert Dusk: flat-topped mesas against a low sun, rippled dunes, saguaros
  // and a small oasis on the desert floor.
  function desertDusk(rng) {
    const flip = rng() < 0.5;
    const H = 0.55 + rng() * 0.03;
    const sun = { x: 0.3 + rng() * 0.35, y: H - 0.14 - rng() * 0.05, r: 0.1 + rng() * 0.03 };
    const mesas = [];
    for (let x0 = 0.02 + rng() * 0.1; x0 < 0.82 && mesas.length < 3;) {
      const w = 0.14 + rng() * 0.2;
      mesas.push({ x0, x1: x0 + w, top: 0.27 + rng() * 0.12 });
      x0 += w + 0.08 + rng() * 0.2;
    }
    const floorN = ridge(rng, 3, 9), d1 = ridge(rng, 2, 6), d2 = ridge(rng, 2, 5);
    const d1p = rng() * 6, d2p = rng() * 6;
    const cacti = [];
    for (let i = 0, n = 4 + Math.floor(rng() * 3); i < n; i++) {
      cacti.push({ x: 0.05 + rng() * 0.9, base: 0.72 + rng() * 0.2, h: 0.1 + rng() * 0.1, aL: 0.35 + rng() * 0.3, aR: 0.25 + rng() * 0.35 });
    }
    const pool = { x: 0.3 + rng() * 0.4, y: H + 0.05 + rng() * 0.02, rx: 0.15 + rng() * 0.05, ry: 0.028 };
    const sky = makeSky(rng, sun, H, 1 + Math.floor(rng() * 2));
    const saguaro = (x, yy, k) => {
      const w = 0.011, armY = k.base - k.h * k.aL, armY2 = k.base - k.h * k.aR;
      if (Math.abs(x - k.x) < w && yy < k.base && yy > k.base - k.h + (Math.abs(x - k.x) > w * 0.6 ? 0.004 : 0)) return true;
      if (x < k.x && x > k.x - 0.032 && Math.abs(yy - armY) < 0.008) return true;            // left arm, out
      if (Math.abs(x - (k.x - 0.03)) < 0.009 && yy < armY && yy > armY - k.h * 0.35) return true; // and up
      if (x > k.x && x < k.x + 0.03 && Math.abs(yy - armY2) < 0.008) return true;
      if (Math.abs(x - (k.x + 0.028)) < 0.009 && yy < armY2 && yy > armY2 - k.h * 0.28) return true;
      return false;
    };
    return { flip, sun, paint(x, y, j, o) {
      const yy = y + j;
      o.t = sky(x, y);
      const sd = dist(x, y, sun.x, sun.y);
      if (sd < sun.r) { o.role = HILL; o.t = 0.95 - (sd / sun.r) * 0.4; }
      for (const m of mesas) {
        const below = yy - m.top;
        if (below < 0 || yy > H + 0.03) continue;
        const flare = below > 0.1 ? (below - 0.1) * 0.9 : 0; // steep walls that spread into scree
        const l = m.x0 - flare, r = m.x1 + flare;
        if (x < l || x > r) continue;
        const across = (x - l) / (r - l);
        const away = sun.x < (m.x0 + m.x1) / 2 ? across : 1 - across; // the side turned from the sun
        o.role = away > 0.7 ? TREE : MOUNTAIN;
        o.t = 0.5 + 0.18 * Math.sin(yy * ROWS * 0.85) - below * 0.9 + (below < 0.012 ? 0.35 : 0) - (away > 0.7 ? 0.1 : 0);
      }
      const fl = H + 0.012 * floorN(x);
      if (yy > fl) { o.role = HILL; o.t = 0.45 + 0.15 * Math.sin(x * 40 + yy * 30) - (yy - fl) * 0.4; }
      const pd = ((x - pool.x) / pool.rx) ** 2 + ((yy - pool.y) / pool.ry) ** 2;
      if (pd < 1) { o.role = WATER; o.t = 0.55 + (Math.sin(x * 120) > 0.7 ? 0.35 : 0) - pd * 0.2; }
      const c1 = 0.66 + 0.05 * Math.sin(x * 6 + d1p) + 0.04 * d1(x);
      if (yy > c1) { o.role = EMBER; o.t = 0.62 + 0.2 * Math.sin((yy - c1) * 95 + x * 18) - (yy - c1) * 1.2 + (yy - c1 < 0.012 ? 0.3 : 0); }
      for (const k of cacti) if (saguaro(x, yy, k)) { o.role = TREE; o.t = 0.35 + (x > k.x ? 0.2 : 0); }
      const c2 = 0.84 + 0.05 * Math.sin(x * 5 + d2p) + 0.04 * d2(x);
      if (yy > c2) { o.role = HILL; o.t = 0.7 + 0.2 * Math.sin((yy - c2) * 110 - x * 22) - (yy - c2) * 1.5 + (yy - c2 < 0.012 ? 0.25 : 0); }
    } };
  }

  // Coastal Morning: a sea horizon with a glittering sun path, a headland,
  // a cliff with a striped lighthouse, a sailboat and a sandy beach.
  function coastalMorning(rng) {
    const flip = rng() < 0.5;
    const H = 0.47 + rng() * 0.04;
    const sun = { x: 0.6 + rng() * 0.22, y: H - 0.1 - rng() * 0.08, r: 0.06 + rng() * 0.015 };
    const head = ridge(rng, 3, 8), headStart = 0.5 + rng() * 0.1;
    const edgeN = ridge(rng, 4, 10);
    const cliffX = 0.3 + rng() * 0.06, cliffTop = 0.34 + rng() * 0.05;
    const lh = { x: 0.1 + rng() * 0.08, h: 0.19 + rng() * 0.04 };
    const boat = { x: 0.48 + rng() * 0.26, y: H + 0.08 + rng() * 0.07 };
    const beachN = ridge(rng, 2, 5), bp = rng() * 6;
    const sky = makeSky(rng, sun, H, 2 + Math.floor(rng() * 2));
    const groundAt = (x) => cliffTop + 0.015 * Math.sin(x * 20);
    return { flip, sun, paint(x, y, j, o, r) {
      const yy = y + j;
      o.t = sky(x, y);
      const sd = dist(x, y, sun.x, sun.y);
      if (sd < sun.r) { o.role = HILL; o.t = 0.95 - (sd / sun.r) * 0.4; }
      if (x > headStart) {
        const top = H - 0.015 - 0.12 * Math.min(1, (x - headStart) * 4) * (0.65 + head(x));
        if (yy > top && y < H + 0.004) { o.role = MOUNTAIN; o.t = 0.45 + (yy - top < 0.01 ? 0.25 : 0); }
      }
      if (y >= H) { // the sea
        const k = (y - H) / (1 - H);
        o.role = WATER;
        o.t = 0.3 + k * 0.25 + (Math.sin(y * ROWS * 1.1 + Math.sin(x * 9 + y * 20) * 2.2) > 0.8 ? 0.45 : 0);
        if (Math.abs(x - sun.x) < 0.025 + k * 0.07 && r() < 0.4) o.t = 1; // glitter under the sun
      }
      const edge = cliffX + 0.05 * edgeN(y) + Math.max(0, y - cliffTop) * 0.18;
      const top = groundAt(x);
      if (x < edge && yy > top) {
        if (yy - top < 0.055) { o.role = TREE; o.t = 0.62 - (yy - top) * 6; }                 // grassy top
        else { o.role = EMBER; o.t = 0.45 + 0.22 * Math.sin(yy * ROWS * 0.7 + x * 8) + (x > edge - 0.015 ? 0.25 : 0); } // rock strata
      }
      const ly = groundAt(lh.x) + 0.004 - yy; // height above the lighthouse's footing
      const half = 0.022 - 0.008 * Math.min(1, ly / lh.h);
      if (ly > 0 && ly < lh.h && Math.abs(x - lh.x) < half) {
        o.role = Math.floor(ly / (lh.h / 6)) % 2 ? EMBER : SKY;
        o.t = x > lh.x ? 0.85 : 0.5;
      } else if (ly >= lh.h && ly < lh.h + 0.035 && Math.abs(x - lh.x) < 0.016) {
        o.role = HILL; o.t = 0.98;                                                              // the lamp
      } else if (ly >= lh.h + 0.035 && ly < lh.h + 0.065 && Math.abs(x - lh.x) < 0.02 * (1 - (ly - lh.h - 0.035) / 0.03)) {
        o.role = TREE; o.t = 0.3;                                                               // the cap
      }
      const hy = yy - (boat.y - 0.014);
      if (hy > 0 && hy < 0.014 && Math.abs(x - boat.x) < 0.045 - hy * 1.4) { o.role = TREE; o.t = 0.3; }
      const sy = boat.y - 0.016 - yy;
      if (sy > 0 && sy < 0.1 && x > boat.x - 0.002 && x < boat.x + 0.04 * (1 - sy / 0.1)) { o.role = SKY; o.t = 0.95; }
      if (sy > 0 && sy < 0.075 && x < boat.x - 0.004 && x > boat.x - 0.025 * (1 - sy / 0.075)) { o.role = EMBER; o.t = 0.7; }
      const bTop = 0.85 + 0.035 * Math.sin(x * 4 + bp) + 0.03 * beachN(x);
      if (yy > bTop) {
        if (yy - bTop < 0.014) { o.role = WATER; o.t = 0.95; }                                // foam line
        else { o.role = HILL; o.t = 0.55 + 0.15 * Math.sin(x * 50 + yy * 40) + (yy - bTop) * 0.8; }
      }
    } };
  }

  // Autumn Orchard: rolling hills, a field with rows of round fruit trees
  // in perspective, a farmhouse and a pond.
  function autumnOrchard(rng) {
    const flip = rng() < 0.5;
    const H = 0.42 + rng() * 0.04;
    const sun = { x: 0.62 + rng() * 0.22, y: 0.12 + rng() * 0.06, r: 0.06 + rng() * 0.015 };
    const far = ridge(rng, 3, 8), mid = ridge(rng, 2, 6);
    const pond = { x: 0.15 + rng() * 0.25, y: 0.69 + rng() * 0.04, rx: 0.12 + rng() * 0.05, ry: 0.035 };
    const house = { x: 0.55 + rng() * 0.3, base: H + 0.08, w: 0.05, h: 0.045 };
    const trees = [];
    [[0.58, 0.024], [0.71, 0.034], [0.88, 0.05]].forEach(([ty, tr]) => {
      for (let tx = rng() * tr * 3; tx < 1 + tr; tx += tr * (3.2 + rng() * 1.4)) {
        trees.push({ x: tx, y: ty - tr, r: tr * (0.9 + rng() * 0.2), seed: rng() * 6 });
      }
    });
    const sky = makeSky(rng, sun, H, 2 + Math.floor(rng() * 2));
    return { flip, sun, paint(x, y, j, o, r) {
      const yy = y + j;
      o.t = sky(x, y);
      const sd = dist(x, y, sun.x, sun.y);
      if (sd < sun.r) { o.role = HILL; o.t = 0.95 - (sd / sun.r) * 0.4; }
      const hTop = H - 0.07 + 0.08 * (far(x) + 0.5);
      if (yy > hTop) { o.role = MOUNTAIN; o.t = 0.55 - (yy - hTop) * 1.5 + (yy - hTop < 0.01 ? 0.2 : 0); }
      const fTop = H + 0.03 + 0.03 * mid(x);
      if (yy > fTop) { o.role = HILL; o.t = 0.5 + 0.25 * Math.sin(3 / (yy - fTop + 0.04) + x * 2) - (yy - fTop) * 0.4; } // furrows
      const pd = ((x - pond.x) / pond.rx) ** 2 + ((yy - pond.y) / pond.ry) ** 2;
      if (pd < 1) { o.role = WATER; o.t = 0.6 + (Math.sin(x * 90 + yy * 40) > 0.75 ? 0.3 : 0) - pd * 0.2; }
      const hx = x - house.x, hb = house.base - yy;
      if (Math.abs(hx) < house.w / 2 && hb > 0 && hb < house.h) {
        o.role = WATER; o.t = hx > 0 ? 0.8 : 0.55;                                         // white walls
        if (Math.abs(hx) < 0.007 && hb < house.h * 0.55) { o.role = EMBER; o.t = 0.4; }     // door
      }
      if (hb >= house.h && hb < house.h + 0.04 && Math.abs(hx) < (house.w / 2 + 0.008) * (1 - (hb - house.h) / 0.04)) { o.role = TREE; o.t = 0.4; } // roof
      for (const t of trees) {
        if (Math.abs(x - t.x) < t.r * 0.16 && yy > t.y && yy < t.y + t.r * 1.35) { o.role = TREE; o.t = 0.35; continue; } // trunk
        const a = Math.atan2(yy - t.y, (x - t.x) * 1.5);
        const d = dist(x, yy, t.x, t.y) / (t.r * (1 + 0.1 * Math.sin(a * 5 + t.seed)));
        if (d < 1) {
          o.role = EMBER;
          o.t = 0.5 + (x - t.x) / t.r * 0.25 - (yy - t.y) / t.r * 0.15;
          if (r() < 0.07) { o.role = HILL; o.t = 0.9; }                                          // fruit
        }
      }
    } };
  }

  // Northern Night: stars, an aurora and the moon over snowy peaks that are
  // mirrored in a still lake, spruces on the shore and a cabin with a lit window.
  function northernNight(rng) {
    const flip = rng() < 0.5;
    const L = 0.6 + rng() * 0.03;
    const sun = { x: 0.65 + rng() * 0.17, y: 0.14 + rng() * 0.06, r: 0.05 + rng() * 0.012 }; // the moon
    const peaks = ridge(rng, 6, 16);
    const summits = [];
    for (let px = -0.05 + rng() * 0.1; px < 1.1; px += 0.14 + rng() * 0.16) {
      summits.push({ x: px, h: 0.1 + rng() * 0.2, w: 0.12 + rng() * 0.12 });
    }
    const ap = rng() * 6, ap2 = rng() * 6;
    const spruces = [];
    for (let tx = rng() * 0.05; tx < 1; tx += 0.025 + rng() * 0.05) {
      if (rng() < 0.8) spruces.push({ x: tx, h: 0.05 + rng() * 0.09, w: 0.016 + rng() * 0.01 });
    }
    const bankN = ridge(rng, 2, 5);
    const cabin = { x: 0.15 + rng() * 0.25, w: 0.1, h: 0.055 };
    // sharp summits: the highest of several triangles, roughened a little
    const mTop = (x) => {
      let h = 0.03;
      for (const p of summits) h = Math.max(h, p.h * (1 - Math.abs(x - p.x) / p.w));
      return L - 0.03 - h - 0.012 * peaks(x);
    };
    const bankTop = (x) => 0.87 + 0.035 * bankN(x);
    return { flip, sun, paint(x, y, j, o, r) {
      const yy = y + j;
      o.role = SKY; o.t = 0.12 + 0.4 * Math.min(1, y / 0.55);
      if (y < L && r() < 0.012) o.t = 1;                                                     // stars
      const a = 0.12 + 0.07 * Math.sin(x * 5 + ap) + 0.03 * Math.sin(x * 13 + ap2);
      const th = 0.05 + 0.025 * Math.sin(x * 7 + ap2);
      if (y > a && y < a + th) { o.role = EMBER; o.t = 0.35 + 0.5 * (Math.sin(x * 70) * 0.5 + 0.5) * (1 - (y - a) / th); } // aurora curtains
      const sd = dist(x, y, sun.x, sun.y);
      if (sd < sun.r) { o.role = HILL; o.t = 0.95 - (sd / sun.r) * 0.35; }
      const m = mTop(x);
      const paintPeak = (yv, dim) => {
        if (m < L - 0.12 && yv - m < 0.03 + 0.02 * Math.sin(x * 40)) { o.role = WATER; o.t = 0.85 - dim; } // snow on the high tops
        else { o.role = MOUNTAIN; o.t = 0.5 + (mTop(x - 0.006) - mTop(x + 0.006)) * 25 - (yv - m) * 1.2 - dim; } // lit on one face
      };
      if (yy > m && y < L) paintPeak(yy, 0);
      if (y >= L) { // the lake mirrors everything above it, a little darker
        const ym = 2 * L - y;
        o.role = SKY; o.t = 0.1 + 0.3 * Math.min(1, ym / 0.55);
        if (ym > m) paintPeak(ym, 0.25);
        if (Math.sin(y * ROWS * 2.2 + x * 6) > 0.93) o.t += 0.2;                            // ripples
        if (Math.abs(x - sun.x) < 0.018 + (y - L) * 0.1 && Math.sin(y * ROWS * 1.4) > -0.2) { o.role = HILL; o.t = 0.75; } // moonlight
      }
      for (const s of spruces) {
        const up = L + 0.006 - yy;
        if (up > 0 && up < s.h && Math.abs(x - s.x) < s.w * (1 - up / s.h) * (0.75 + 0.25 * Math.abs(Math.sin(up * 160)))) { o.role = TREE; o.t = 0.3 + (x > s.x ? 0.15 : 0); }
      }
      const bt = bankTop(x);
      if (yy > bt) { o.role = WATER; o.t = 0.6 + 0.2 * Math.sin(x * 30 + yy * 50) - (yy - bt) * 0.5; } // snowy bank
      const cb = bankTop(cabin.x) + 0.01 - yy, cx = x - cabin.x;
      if (Math.abs(cx) < cabin.w / 2 && cb > 0 && cb < cabin.h) {
        o.role = EMBER; o.t = 0.4 + 0.15 * Math.sin(yy * ROWS * 1.6);                          // log walls
        if (Math.abs(cx - cabin.w * 0.18) < 0.012 && cb > cabin.h * 0.3 && cb < cabin.h * 0.75) { o.role = HILL; o.t = 0.95; } // lit window
      }
      if (cb >= cabin.h && cb < cabin.h + 0.045 && Math.abs(cx) < (cabin.w / 2 + 0.012) * (1 - (cb - cabin.h) / 0.045)) {
        o.role = cb - cabin.h < 0.008 ? TREE : WATER; o.t = 0.85;                                // snowy roof
      }
    } };
  }

  // Lavender Fields: rows of lavender running to the horizon, a lone tree on
  // the hills, a farmhouse, a brook and poppies in the foreground.
  function lavenderFields(rng) {
    const flip = rng() < 0.5;
    const H = 0.5 + rng() * 0.04;
    const sun = { x: 0.62 + rng() * 0.2, y: H - 0.07 - rng() * 0.05, r: 0.055 + rng() * 0.015 };
    const far = ridge(rng, 3, 8);
    const vp = { x: 0.35 + rng() * 0.3, y: H - 0.03 };
    const freq = 11 + rng() * 4;
    const tree = { x: 0.6 + rng() * 0.25, r: 0.045 };
    const house = { x: 0.12 + rng() * 0.25, w: 0.07, h: 0.04 };
    const bp = rng() * 6;
    const sky = makeSky(rng, sun, H, 3 + Math.floor(rng() * 2));
    const hillTop = (x) => H - 0.03 - 0.07 * (far(x) + 0.5);
    return { flip, sun, paint(x, y, j, o, r) {
      const yy = y + j;
      o.t = sky(x, y);
      const sd = dist(x, y, sun.x, sun.y);
      if (sd < sun.r) { o.role = EMBER; o.t = 0.8 - (sd / sun.r) * 0.3; }                    // a low, rosy sun
      const ht = hillTop(x);
      if (yy > ht) { o.role = MOUNTAIN; o.t = 0.55 - (yy - ht) * 1.5 + (yy - ht < 0.008 ? 0.2 : 0); }
      const tb = hillTop(tree.x) + 0.004;                                                       // the lone tree
      if (Math.abs(x - tree.x) < 0.006 && yy < tb && yy > tb - 0.05) { o.role = TREE; o.t = 0.25; }
      if (dist(x, yy, tree.x, tb - 0.065) < tree.r) { o.role = TREE; o.t = 0.4 + (x - tree.x) * 6; }
      const hb = hillTop(house.x) + 0.012 - yy, hx = x - house.x;
      if (Math.abs(hx) < house.w / 2 && hb > 0 && hb < house.h) { o.role = WATER; o.t = hx > 0 ? 0.85 : 0.6; }
      if (hb >= house.h && hb < house.h + 0.035 && Math.abs(hx) < (house.w / 2 + 0.008) * (1 - (hb - house.h) / 0.035)) { o.role = EMBER; o.t = 0.5; }
      if (yy > H) { // rows converging on the horizon
        const u = (x - vp.x) / (yy - vp.y);
        const sv = Math.sin(u * freq);
        const near = Math.min(1, (yy - H) / 0.45);
        if (sv > -0.25 + 0.2 * (1 - near)) { o.role = HILL; o.t = 0.4 + 0.3 * sv + (r() < 0.2 ? 0.25 : 0); }
        else { o.role = TREE; o.t = 0.35 + near * 0.2; }
        const xr = 0.12 + 0.06 * Math.sin(yy * 14 + bp) + (yy - H) * 0.25;                  // the brook
        if (yy > H + 0.12 && Math.abs(x - xr) < 0.01 + (yy - H) * 0.03) { o.role = WATER; o.t = 0.6 + (Math.sin(yy * 200) > 0.6 ? 0.3 : 0); }
        if (yy > 0.78 && r() < (yy - 0.78) * 0.18) { o.role = EMBER; o.t = 0.85; }          // poppies
      }
    } };
  }

  const COMPOSERS = [null, desertDusk, coastalMorning, autumnOrchard, northernNight, lavenderFields];

  // ---------- Difficulty ----------
  // Scenes ease in. Early ones use fewer colors (the smallest color is folded
  // into its closest neighbour), bigger carts (so fewer of them) and a roomier
  // yard where fewer carts block each other. From scene RAMP_SCENES + 1 on,
  // everything is at full strength: six colors, smaller carts, a tight yard.
  // None of this touches solvability: the planner and the yard packing below
  // guarantee a release order whatever the settings.
  const RAMP_SCENES = 9;
  function difficulty(index) {
    const d = Math.min(1, index / RAMP_SCENES);
    return {
      d,
      colors: d < 0.2 ? 4 : d < 0.55 ? 5 : 6,    // scenes 1-2: 4, 3-5: 5, then 6
      targets: CART_TARGETS.map((t) => Math.round(t * lerp(1.45, 0.88, d))),
      blockW: lerp(0.6, 2.8, d),                  // how much packing favours carts that block others
      nearW: lerp(0.25, 1.1, d),                  // how much it favours hugging neighbours
    };
  }
  // Fold the least-used colors into their nearest neighbour until only
  // `keep` remain. Returns a role -> role map.
  function mergeRoles(grid, colors, keep) {
    const map = [0, 1, 2, 3, 4, 5];
    const count = new Array(6).fill(0);
    for (const v of grid) count[v]++;
    const rgb = colors.map(([, hex]) => mixRGB(hex, 0));
    let active = map.filter((r) => count[r] > 0);
    while (active.length > keep) {
      const r = active.reduce((a, b) => (count[b] < count[a] ? b : a));
      let best = -1, bestD = Infinity;
      for (const o of active) {
        if (o === r) continue;
        const dd = (rgb[r][0] - rgb[o][0]) ** 2 + (rgb[r][1] - rgb[o][1]) ** 2 + (rgb[r][2] - rgb[o][2]) ** 2;
        if (dd < bestD) { bestD = dd; best = o; }
      }
      for (let k = 0; k < 6; k++) if (map[k] === r) map[k] = best;
      count[best] += count[r]; count[r] = 0;
      active = active.filter((a) => a !== r);
    }
    return map;
  }

  // ---------- Level planning ----------
  // Simulate draining the picture from the bottom to decide which carts exist
  // (color + capacity) in an order that is always playable.
  function planCarts(columns, rng, targets = CART_TARGETS) {
    const cols = columns.map((c) => c.slice());
    let left = cols.reduce((a, c) => a + c.length, 0);
    const seq = [];
    const minCart = targets[0] * 0.36, maxCart = targets[1] * 1.22;
    while (left > 0) {
      const exp = new Array(6).fill(0);
      for (const col of cols) if (col.length) exp[roleOf(col[0])]++;
      const role = weighted(rng, exp.map((e) => e * e));
      const target = targets[rng() < 0.5 ? 0 : 1];
      let got = 0;
      const open = [];
      for (let c = 0; c < COLS; c++) if (cols[c].length && roleOf(cols[c][0]) === role) open.push(c);
      while (got < target && open.length) {
        const i = (rng() * open.length) | 0;
        const col = cols[open[i]];
        col.shift();
        got++;
        if (!col.length || roleOf(col[0]) !== role) { open[i] = open[open.length - 1]; open.pop(); }
      }
      left -= got;
      // Fold tiny leftovers into an earlier cart of the same color.
      if (got < minCart) {
        const prev = [...seq].reverse().find((s) => s.role === role && s.cap + got <= maxCart);
        if (prev) { prev.cap += got; continue; }
      }
      seq.push({ role, cap: got });
    }
    const big = (targets[0] + targets[1]) / 2;
    for (const s of seq) s.len = s.cap > big ? 3 : 2;
    return seq;
  }

  // Place carts so the planned order can always be released:
  // each newly placed cart's exit path is clear of carts placed before it,
  // and we place in reverse order of release.
  function placeCarts(seq, rng, diff = difficulty(RAMP_SCENES)) {
    for (let rows = YARD_ROWS; rows < YARD_ROWS + 8; rows++) {
      for (let attempt = 0; attempt < 40; attempt++) {
        const res = tryPlace(seq, rng, YARD_COLS, rows, diff);
        if (res) return { carts: res, cols: YARD_COLS, rows };
      }
    }
    throw new Error('Could not place carts');
  }
  function tryPlace(seq, rng, W, H, diff) {
    const occ = new Array(W * H).fill(null);
    const placed = [];
    const inB = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
    for (let i = seq.length - 1; i >= 0; i--) {
      const s = seq[i];
      let best = null, bestScore = -Infinity;
      for (let hy = 0; hy < H; hy++) {
        for (let hx = 0; hx < W; hx++) {
          for (let d = 0; d < 4; d++) {
            const [dx, dy] = DIRS[d];
            const cells = [];
            let ok = true;
            for (let k = 0; k < s.len; k++) {
              const x = hx - dx * k, y = hy - dy * k;
              if (!inB(x, y) || occ[y * W + x]) { ok = false; break; }
              cells.push([x, y]);
            }
            if (!ok) continue;
            let px = hx + dx, py = hy + dy;
            while (inB(px, py)) { if (occ[py * W + px]) { ok = false; break; } px += dx; py += dy; }
            if (!ok) continue;
            // Score: block earlier carts' paths, hug neighbours, stay compact.
            let blocks = 0, near = 0;
            for (const p of placed) {
              const [pdx, pdy] = DIRS[p.dir];
              let x = p.hx + pdx, y = p.hy + pdy;
              while (inB(x, y)) {
                if (cells.some(([cx, cy]) => cx === x && cy === y)) { blocks++; break; }
                x += pdx; y += pdy;
              }
            }
            for (const [cx, cy] of cells) {
              for (const [ax, ay] of DIRS) {
                const nx = cx + ax, ny = cy + ay;
                if (!inB(nx, ny)) near += 0.5; else if (occ[ny * W + nx]) near++;
              }
            }
            const score = blocks * diff.blockW + near * diff.nearW + rng() * 2.5;
            if (score > bestScore) { bestScore = score; best = { hx, hy, dir: d, cells }; }
          }
        }
      }
      if (!best) return null;
      const cart = { ...s, ...best };
      for (const [x, y] of best.cells) occ[y * W + x] = cart;
      placed.push(cart);
    }
    return placed;
  }

  // ---------- Theme ----------
  // Colors for everything drawn on the canvas. `shadowOf(a)` is a soft shadow of
  // strength a (warm brown in light mode, deeper and neutral in dark mode).
  const THEMES = {
    light: {
      frame: '#fffaf3', frameShadow: 'rgba(90,70,40,0.16)', line: '#e4dacb', picBg: '#fcf9f4',
      glow: '255,244,220', glowA: 0.22, vignette: 'rgba(70,45,20,0.16)', glass: 'rgba(60,40,20,0.14)',
      bed0: '#efe6d9', bed1: '#e2d6c5', sleeper: '#d3c2a8', rail: '#a99a85', railHi: 'rgba(255,255,255,0.7)',
      pill: '#fffdf9', pillFull: '#f3dcd2', dotOn: '#8a8378', dotOff: '#e4dacb', pillText: '#6f685e',
      tunnel0: '#efe5d7', tunnel1: '#ddd0bd', tunnelEdge: '#d6c8b4', mouth: '70,55,40', pebble: '#cfc0aa',
      yard: 'rgba(236,226,212,0.55)', yardEdge: 'rgba(214,200,180,0.6)', yardDot: '#e3d8c8',
      wheel: '#45413b', chassis: '#4b4741', tyre: '#3f3b36',
      label: '#a69e92', siding: '#fffdf9', sidingRail: '#ddd0bd', buffer: '#d6c8b4',
      shadowRGB: '60,40,20', shadowK: 1,
    },
    dark: {
      frame: '#2b2723', frameShadow: 'rgba(0,0,0,0.5)', line: '#3d3731', picBg: '#1d1a17',
      glow: '255,226,180', glowA: 0.12, vignette: 'rgba(0,0,0,0.32)', glass: 'rgba(0,0,0,0.4)',
      bed0: '#38322b', bed1: '#2c2823', sleeper: '#4a4238', rail: '#8c7f6d', railHi: 'rgba(255,255,255,0.16)',
      pill: '#2c2824', pillFull: '#4a2f27', dotOn: '#c2b8a8', dotOff: '#4a433b', pillText: '#cfc5b6',
      tunnel0: '#3b352e', tunnel1: '#2d2924', tunnelEdge: '#4b443a', mouth: '0,0,0', pebble: '#51483d',
      yard: 'rgba(48,43,37,0.6)', yardEdge: 'rgba(78,70,60,0.7)', yardDot: '#433c34',
      wheel: '#6b645a', chassis: '#5d574f', tyre: '#5a544c',
      label: '#7f766b', siding: '#2a2622', sidingRail: '#4a433a', buffer: '#5a5146',
      shadowRGB: '0,0,0', shadowK: 2.2,
    },
  };
  let T = THEMES.light;
  const shadowOf = (a) => `rgba(${T.shadowRGB},${Math.min(0.85, a * T.shadowK)})`;

  // ---------- Color symbols ----------
  // An optional shape for each of the six colors, so carts and sand can be
  // matched without relying on color alone.
  const SYMBOL_NAMES = ['circle', 'triangle', 'square', 'diamond', 'star', 'plus'];
  function drawSymbol(role, x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    switch (role) {
      case 0: ctx.arc(x, y, r * 0.82, 0, Math.PI * 2); break;
      case 1: ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.98, y + r * 0.72); ctx.lineTo(x - r * 0.98, y + r * 0.72); break;
      case 2: ctx.rect(x - r * 0.72, y - r * 0.72, r * 1.44, r * 1.44); break;
      case 3: ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.85, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r * 0.85, y); break;
      case 4:
        for (let k = 0; k < 10; k++) {
          const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? r * 0.45 : r * 1.05;
          ctx[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        }
        break;
      default: {
        const t = r * 0.3;
        ctx.rect(x - r, y - t, r * 2, t * 2); ctx.rect(x - t, y - r, t * 2, r * 2);
      }
    }
    ctx.closePath();
    ctx.fill();
  }
  // A symbol on a small light disc, readable over sand or color.
  function symbolBadge(role, x, y, r) {
    ctx.beginPath(); ctx.arc(x, y, r * 1.25, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,253,249,0.92)'; ctx.fill();
    drawSymbol(role, x, y, r * 0.78, state.dark[role]);
  }

  // ---------- State ----------
  const state = {
    scene: 0, palette: null, shades: [], rgb32: null, hex: [], dark: [], tint: [], labels: [],
    // grid: 0 = empty, otherwise (role * SHADES + shade) + 1
    grid: new Uint8Array(COLS * ROWS), moving: new Uint8Array(COLS * ROWS),
    dirty: true, stepAcc: 0, parity: 0, glint32: null, sun: { x: 0.8, y: 0.15 },
    carts: [], yard: null, yardW: 0, yardH: 0, hover: null,
    sidings: [], ringPhase: 0,
    particles: [], fx: [], total: 0, collected: 0, cartsFilled: 0,
    complete: false, lastPct: -1, flow: 0, time: 0, timeScale: 1, fastTarget: 1, paused: false,
    symbols: store.get('sandfall.symbols', false),
  };
  const L = {}; // layout, in CSS pixels

  // The picture lives in a COLS x ROWS buffer, one pixel per grain, and is
  // scaled up crisply when drawn. `ghost` keeps the untouched original.
  const pic = document.createElement('canvas');
  pic.width = COLS; pic.height = ROWS;
  const picCtx = pic.getContext('2d');
  const picImg = picCtx.createImageData(COLS, ROWS);
  const picPx = new Uint32Array(picImg.data.buffer);
  let picDirty = true;
  const ghost = document.createElement('canvas');
  ghost.width = COLS; ghost.height = ROWS;

  // Copy the grain grid into the picture buffer. Grains that just moved
  // catch the light for a few frames, which gives flowing sand its shimmer.
  let glinting = false;
  function renderGrid() {
    if (state.rebuild) return; // the end-of-scene rebuild owns the picture
    const g = state.grid, mv = state.moving, rgb = state.rgb32, gl = state.glint32;
    let any = false;
    for (let i = 0; i < g.length; i++) {
      const v = g[i];
      if (!v) { picPx[i] = 0; continue; }
      if (mv[i]) { mv[i]--; picPx[i] = gl[v - 1]; any = true; } else picPx[i] = rgb[v - 1];
    }
    glinting = any;
    picDirty = true;
  }

  // A scene's finished picture, grain by grain (role * SHADES + shade + 1),
  // plus the random stream that goes on to plan its carts. Used by the game
  // and by the gallery thumbnails, so both always show the same picture.
  function buildPicture(index) {
    const pal = paletteOf(index);
    const seed = 2024 + index * 7919;
    const { grid, tone, sun } = generatePicture(seed, compositionOf(index));
    const rng = mulberry32(seed ^ 0x5bd1e995);
    const diff = difficulty(index);
    const roles = mergeRoles(grid, pal.colors, diff.colors);
    const values = new Uint8Array(COLS * ROWS);
    for (let i = 0; i < COLS * ROWS; i++) {
      const shade = clamp(Math.round(tone[i] * (SHADES - 1) + (rng() - 0.5) * 2.6), 0, SHADES - 1);
      values[i] = roles[grid[i]] * SHADES + shade + 1;
    }
    return { pal, sun, values, rng, diff };
  }
  function paletteRGB32(pal) {
    const out = new Uint32Array(pal.colors.length * SHADES);
    pal.colors.forEach(([, hex], ri) => SHADE_STEPS.forEach((a, si) => {
      const [r, g, b] = mixRGB(hex, a);
      out[ri * SHADES + si] = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
    }));
    return out;
  }

  function startScene(index, resume = false) {
    state.rebuild = null; // before anything draws: the rebuild owns the picture while it's set
    state.scene = index;
    store.set('sandfall.scene', index);
    const { pal, sun, values, rng, diff } = buildPicture(index);
    state.target = values; // the finished picture, for the rebuild at the end
    state.palette = pal;
    state.sun = sun;

    state.shades = [];
    state.rgb32 = new Uint32Array(pal.colors.length * SHADES);
    state.glint32 = new Uint32Array(pal.colors.length * SHADES);
    pal.colors.forEach(([, hex], ri) => SHADE_STEPS.forEach((a, si) => {
      const [r, g, b] = mixRGB(hex, a);
      state.shades.push(`rgb(${r},${g},${b})`);
      state.rgb32[ri * SHADES + si] = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
      const [gr, gg, gb] = [r, g, b].map((ch) => Math.min(255, Math.round(ch + (255 - ch) * 0.1 + 3)));
      state.glint32[ri * SHADES + si] = ((255 << 24) | (gb << 16) | (gg << 8) | gr) >>> 0;
    }));
    state.hex = pal.colors.map((c) => c[1]);
    state.labels = pal.colors.map((c) => c[0]);
    state.dark = pal.colors.map(([, h]) => mix(h, luminance(h) > 0.75 ? -0.32 : -0.22));
    state.tint = pal.colors.map(([, h]) => mix(h, luminance(h) > 0.75 ? 0.35 : 0.72));

    state.grid.set(values);
    state.moving.fill(0);
    state.dirty = true;
    state.stepAcc = 0;
    // The planner reasons about columns (bottom grain first).
    const planCols = [];
    for (let c = 0; c < COLS; c++) {
      const col = [];
      for (let r = ROWS - 1; r >= 0; r--) col.push(state.grid[r * COLS + c] - 1);
      planCols.push(col);
    }
    renderGrid();
    picCtx.putImageData(picImg, 0, 0);
    picDirty = false;
    const gctx = ghost.getContext('2d');
    gctx.clearRect(0, 0, COLS, ROWS);
    gctx.drawImage(pic, 0, 0);
    state.thumb = ghost.toDataURL();

    const seq = planCarts(planCols, rng, diff.targets);
    const { carts, cols, rows } = placeCarts(seq, rng, diff);
    state.yardW = cols; state.yardH = rows;
    state.yard = new Array(cols * rows).fill(null);
    state.carts = carts.map((c, i) => ({
      id: i, role: c.role, cap: c.cap, len: c.len,
      hx: c.hx, hy: c.hy, dir: c.dir, cells: c.cells,
      filled: 0, reserved: 0, acc: 0, settle: 0,
      intro: 0.1 + (c.hy + c.hx * 0.6) * 0.045 + rng() * 0.06, // staggered drop-in
      state: 'yard', shake: 0, anim: null, ring: 0, siding: -1, x: 0, y: 0, alpha: 1,
    }));
    for (const c of state.carts) for (const [x, y] of c.cells) state.yard[y * cols + x] = c;

    state.sidings = new Array(START_SIDINGS).fill(null);
    state.particles = [];
    state.fx = [];
    state.hover = null;
    state.total = COLS * ROWS;
    state.collected = 0;
    state.cartsFilled = 0;
    state.complete = false;
    state.lastPct = -1;
    state.ringPhase = 0;
    state.time = 0;

    $('sceneName').textContent = `SCENE ${index + 1} · ${sceneTitle(index).toUpperCase()}`;
    barFill.style.background = `linear-gradient(90deg, ${state.hex[1]}, ${state.hex[4]}, ${state.hex[5]})`;
    doneEl.hidden = true;
    layout();
    if (resume) {
      const saved = loadSave(index);
      if (saved && !applySave(saved)) clearSave(); // unreadable or from an older version: start fresh
    }
    updateProgress();
    lastSaveSig = saveSignature();
  }

  // ---------- Layout ----------
  // The board is laid out in "design units" sized for a desktop-height
  // screen, then the whole thing is scaled down evenly on smaller screens.
  // That keeps the picture, track, carts, yard and sidings in proportion
  // instead of squeezing whatever is left over into the yard.
  const DESIGN_H = 780, DESIGN_MIN_W = 400;
  function layout() {
    const cssW = stage.clientWidth, cssH = stage.clientHeight;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    const scale = Math.min(1, cssH / DESIGN_H, cssW / DESIGN_MIN_W);
    const W = cssW / scale, H = cssH / scale;
    L.W = W; L.H = H; L.dpr = dpr; L.scale = scale;

    const sidingH = 70;
    // Picture gets up to ~38% of the height, limited by width.
    const cell = Math.min((W - 24) / COLS, (H * 0.38) / ROWS);
    L.cell = cell;
    L.picW = cell * COLS; L.picH = cell * ROWS;
    L.frameX = Math.round((W - L.picW - 12) / 2); L.frameY = 2;
    L.frameW = L.picW + 12; L.frameH = L.picH + 12;
    L.picX = L.frameX + 6; L.picY = L.frameY + 6;

    // Track and yard. Track carts use the yard's own cell size, so a cart is
    // exactly the same size on the track as in the yard. The lane height
    // depends on that size and the yard gets what's left, so settle the two
    // together over a few passes.
    L.trackX0 = L.frameX - 2; L.trackX1 = L.frameX + L.frameW + 2;
    L.trackLen = L.trackX1 - L.trackX0;
    L.tunW = 24;                                      // tunnel hood over each end of the lane
    const yardBottom = H - sidingH - 10;
    const placeLane = (gt) => {
      L.gt = gt;
      L.xOff = 1.5 * gt + 4;                          // so carts start and end inside a tunnel
      L.ringVisible = L.trackLen + 2 * L.xOff;
      // a loop long enough for five of the longest carts end to end
      L.ringLen = Math.max(L.ringVisible * 1.25, TRACK_CAP * (3 * gt + 12));
      L.laneH = gt + 6;
      L.trackY = L.frameY + L.frameH + 19 + L.laneH / 2; // centre line of the lane (room for the symbol key above)
      L.pillY = L.trackY + L.laneH / 2 + 24;
      return L.pillY + 22;                            // top of the yard
    };
    const yardCell = (yardTop) =>
      Math.max(18, Math.floor(Math.min((W - 40) / state.yardW, (yardBottom - yardTop - 16) / state.yardH, 50)));
    let g = 34;
    for (let pass = 0; pass < 4; pass++) {
      const next = yardCell(placeLane(g));
      if (next === g) break;
      g = next;
    }
    const yardTop = placeLane(g);
    g = Math.min(g, yardCell(yardTop));
    L.gt = g;
    L.g = g;
    L.yardW = g * state.yardW; L.yardH = g * state.yardH;
    L.yardX = Math.round((W - L.yardW) / 2);
    L.yardY = Math.round(yardTop + Math.max(0, (yardBottom - yardTop - L.yardH) / 2));

    // Sidings
    L.sidingY = H - sidingH + 6;
    L.sidingH = sidingH - 10;
    layoutSidings();
  }
  function layoutSidings() {
    const n = state.sidings.length;
    const w = Math.min(3 * L.gt + 18, (L.W - 20 - (n - 1) * 8) / n);
    const total = n * w + (n - 1) * 8;
    L.sidingW = w;
    L.sidingX = (L.W - total) / 2;
  }
  const sidingCenter = (i) => [L.sidingX + i * (L.sidingW + 8) + L.sidingW / 2, L.sidingY + L.sidingH / 2 - 4];
  const ringX = (ring) => L.trackX0 + 12 - L.xOff + ring;      // lane position -> x
  const entrance = () => [L.trackX0 - 6, L.trackY];

  // Length of a cart as drawn on the track and sidings (yard shape, track scale).
  const sideW = (c) => c.len * L.gt - 7;
  const SIDE_H = 23, WHEEL_R = 4.6;
  const CART_MOUTH = WHEEL_R * 1.15 + SIDE_H * 0.75; // wheels to where sand lands
  const sidingScale = (c) => Math.min(1, (L.sidingW - 14) / (c.len * L.gt));
  // On the lane: riding, heading into a tunnel to park, or leaving full.
  const onRails = (c) => c.state === 'track' || c.state === 'departing' ||
    ((c.state === 'toSiding' || c.state === 'toYard') && c.anim && c.anim.phase === 'track');

  function yardCenter(c, extra = 0) {
    const [dx, dy] = DIRS[c.dir];
    const mx = c.hx - dx * (c.len - 1) / 2 + dx * extra;
    const my = c.hy - dy * (c.len - 1) / 2 + dy * extra;
    return [L.yardX + (mx + 0.5) * L.g, L.yardY + (my + 0.5) * L.g];
  }

  // ---------- Input ----------
  function pointerPos(e) {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left) / L.scale, (e.clientY - r.top) / L.scale];
  }
  // What is under a point: a parked cart, a cart on the track, or a yard cart.
  function hitTest(x, y) {
    for (let i = 0; i < state.sidings.length; i++) {
      const c = state.sidings[i];
      const [sx, sy] = sidingCenter(i);
      if (c && Math.abs(x - sx) < L.sidingW / 2 && Math.abs(y - sy) < L.sidingH / 2) return { kind: 'siding', c };
    }
    for (const c of state.carts) {
      if (c.state !== 'track' || c.ring > L.ringVisible) continue;
      if (Math.abs(x - c.x) < sideW(c) / 2 + 6 && Math.abs(y - c.y) < L.gt / 2 + 10) return { kind: 'track', c };
    }
    const gx = Math.floor((x - L.yardX) / L.g), gy = Math.floor((y - L.yardY) / L.g);
    if (gx >= 0 && gy >= 0 && gx < state.yardW && gy < state.yardH) {
      const c = state.yard[gy * state.yardW + gx];
      if (c && c.state === 'yard') return { kind: 'yard', c };
    }
    return null;
  }

  // Press and hold an empty spot to fast-forward; let go to ease back.
  const FAST_FORWARD = 3;
  let holdId = null;
  function endHold(e) {
    if (holdId === null || (e && e.pointerId !== undefined && e.pointerId !== holdId)) return;
    holdId = null;
    state.fastTarget = 1;
  }
  canvas.addEventListener('pointerup', endHold);
  canvas.addEventListener('pointercancel', endHold);
  canvas.addEventListener('lostpointercapture', endHold);
  window.addEventListener('blur', () => endHold());
  canvas.addEventListener('contextmenu', (e) => e.preventDefault()); // no long-press menu

  canvas.addEventListener('pointerdown', (e) => {
    initAudio();
    if (state.rebuild && !state.rebuild.done) { finishRebuild(); return; } // tap skips the rebuild
    if (state.complete) return;
    const hit = hitTest(...pointerPos(e));
    if (!hit) {
      holdId = e.pointerId;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* older browsers */ }
      state.fastTarget = FAST_FORWARD;
      return;
    }
    if (hit.kind === 'siding') tapSiding(hit.c);
    else if (hit.kind === 'track') tapTrack(hit.c);
    else tapYard(hit.c);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const hit = state.complete ? null : hitTest(...pointerPos(e));
    state.hover = hit && hit.kind === 'yard' ? hit.c : null;
    canvas.style.cursor = hit ? 'pointer' : 'default';
  });
  canvas.addEventListener('pointerleave', () => { state.hover = null; });

  function trackCount() {
    return state.carts.filter((c) => ['exiting', 'rolling', 'flying', 'queued', 'track'].includes(c.state)
      && !(c.state === 'flying' && c.anim.to !== 'track')).length;
  }

  function tapYard(c) {
    const [dx, dy] = DIRS[c.dir];
    let x = c.hx + dx, y = c.hy + dy, steps = 0, blocker = null;
    while (x >= 0 && y >= 0 && x < state.yardW && y < state.yardH) {
      const o = state.yard[y * state.yardW + x];
      if (o) { blocker = o; break; }
      steps++; x += dx; y += dy;
    }
    if (blocker) {
      c.state = 'bump';
      c.anim = { t: 0, dist: steps + 0.22 };
      blocker.shake = 0.35;
      flashHint('THAT CART IS BLOCKED · FREE THE ONE IN FRONT FIRST');
      return;
    }
    if (trackCount() >= TRACK_CAP) {
      c.shake = 0.35;
      flashHint('THE TRACK IS FULL · TAP A CART ON THE TRACK TO PARK IT');
      return;
    }
    for (const [cx, cy] of c.cells) state.yard[cy * state.yardW + cx] = null;
    if (state.hover === c) state.hover = null;
    const [sx, sy] = yardCenter(c);
    c.x = sx; c.y = sy;
    c.state = 'exiting';
    c.anim = { phase: 'straight', heading: HEADINGS[c.dir], v: 150, vertical: c.dir === 0 || c.dir === 2 };
  }

  function tapTrack(c) {
    const i = state.sidings.indexOf(null);
    if (i < 0) { // sidings full: it goes back to its old yard spot (always free, path still clear)
      c.state = 'toYard';
      c.anim = { phase: 'track', boost: L.trackLen / LAP_SECONDS };
      flashHint('SIDINGS FULL · CART SENT BACK TO THE YARD');
      return;
    }
    state.sidings[i] = c;
    c.siding = i;
    c.state = 'toSiding';
    c.anim = { phase: 'track', boost: L.trackLen / LAP_SECONDS };
  }

  function tapSiding(c) {
    if (c.state !== 'siding') return;
    if (trackCount() >= TRACK_CAP) { flashHint('THE TRACK IS FULL'); return; }
    state.sidings[c.siding] = null;
    c.siding = -1;
    c.state = 'rolling';
    c.anim = { v: 40, dirX: c.x < L.W / 2 ? -1 : 1, s: sidingScale(c) };
  }

  // Arc a cart to a new spot. s0/s1 scale it on the way (sidings are
  // smaller); morph cross-fades from the top view as it leaves the yard.
  function flyTo(c, tx, ty, to, s0 = 1, s1 = 1, morph = false) {
    const dur = clamp(Math.hypot(tx - c.x, ty - c.y) / 650, 0.42, 0.75);
    c.anim = { t: 0, dur, x0: c.x, y0: c.y, tx, ty, to, s0, s1, morph };
    c.state = 'flying';
  }

  // ---------- Driving ----------
  const HEADINGS = [-Math.PI / 2, 0, Math.PI / 2, Math.PI]; // up, right, down, left
  const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  const offScreen = (c, m) => c.x < -m || c.x > L.W + m || c.y < -m || c.y > L.H + m;

  // Ride along the track into the right-hand tunnel, without passing the
  // cart in front. Returns true once the cart is out of sight.
  function driveIntoTunnel(c, dt) {
    const a = c.anim, cruise = L.trackLen / LAP_SECONDS;
    a.boost = Math.min(cruise * 3.2, a.boost + 700 * dt);
    let next = c.ring + a.boost * dt;
    for (const o of state.carts) {
      if (o === c || !onRails(o) || o.ring <= c.ring) continue;
      next = Math.min(next, Math.max(c.ring, o.ring - (sideW(o) + sideW(c)) / 2 - 6));
    }
    c.ring = next;
    c.x = ringX(c.ring);
    c.y = L.trackY;
    return c.ring > L.ringVisible + 10;
  }

  // ---------- Simulation ----------
  const BOTTOM = (ROWS - 1) * COLS;
  const gridRole = (v) => ((v - 1) / SHADES) | 0;
  function roleExposed(role) {
    const g = state.grid;
    for (let x = 0; x < COLS; x++) { const v = g[BOTTOM + x]; if (v && gridRole(v) === role) return true; }
    return false;
  }

  // Falling-sand automaton, like an hourglass: each grain drops straight
  // down if it can, otherwise it may slide diagonally off the grain beneath
  // it. Scanning bottom-up means a grain never moves twice in one pass.
  function settlePass() {
    const g = state.grid, mv = state.moving;
    let moved = false;
    state.parity ^= 1;
    for (let y = ROWS - 2; y >= 0; y--) {
      const ltr = ((y + state.parity) & 1) === 0;
      const row = y * COLS;
      for (let i = 0; i < COLS; i++) {
        const x = ltr ? i : COLS - 1 - i;
        const idx = row + x;
        const v = g[idx];
        if (!v) continue;
        const below = idx + COLS;
        if (!g[below]) { g[below] = v; g[idx] = 0; mv[below] = 4; moved = true; continue; }
        const canL = x > 0 && !g[below - 1];
        const canR = x < COLS - 1 && !g[below + 1];
        if ((canL || canR) && Math.random() < SLIDE_CHANCE) {
          let d = canL ? -1 : 1;
          if (canL && canR) {
            // slide toward the deeper hollow; otherwise flow with this pass,
            // so neighbouring grains move together in sheets
            const deepL = y < ROWS - 2 && !g[below + COLS - 1];
            const deepR = y < ROWS - 2 && !g[below + COLS + 1];
            d = deepL !== deepR ? (deepL ? -1 : 1) : (ltr ? 1 : -1);
          }
          g[below + d] = v; g[idx] = 0; mv[below + d] = 4; moved = true;
        }
      }
    }
    return moved;
  }

  function settle(dt) {
    if (!state.dirty) { state.stepAcc = 0; if (glinting) renderGrid(); return; }
    state.stepAcc += FALL_RATE * dt;
    let moved = false, n = 0;
    while (state.stepAcc >= 1) {
      state.stepAcc -= 1;
      moved = settlePass() || moved;
      if (++n > 60) { state.stepAcc = 0; break; }
    }
    if (n && !moved) state.dirty = false;
    renderGrid();
  }

  function step(dt) {
    state.time += dt;
    settle(dt);

    const speed = L.trackLen / LAP_SECONDS;
    state.ringPhase += speed * dt;

    for (const c of state.carts) {
      if (c.shake > 0) c.shake = Math.max(0, c.shake - dt);
      if (c.settle > 0) c.settle = Math.max(0, c.settle - dt * 5);
      switch (c.state) {
        case 'yard': break;
        case 'bump': {
          c.anim.t += dt / 0.36;
          if (c.anim.t >= 1) { c.state = 'yard'; c.anim = null; }
          break;
        }
        case 'exiting': {
          // Drive out the way the arrow points. Carts heading up or down turn
          // toward the nearer side once they clear the yard. Off screen, they
          // wait in the tunnel and roll out onto the track.
          const a = c.anim;
          a.v = Math.min(620, a.v + 1000 * dt);
          const d = a.v * dt;
          if (a.phase === 'straight' && a.vertical &&
              (c.y < L.yardY - L.g * 0.8 || c.y > L.yardY + L.yardH + L.g * 0.8)) {
            a.phase = 'turn';
            a.target = c.x < L.W / 2 ? Math.PI : 0;
          }
          if (a.phase === 'turn') {
            const diff = angleDiff(a.target, a.heading), turn = d / (L.g * 0.9);
            if (Math.abs(diff) <= turn) { a.heading = a.target; a.phase = 'out'; }
            else a.heading += Math.sign(diff) * turn;
          }
          c.x += Math.cos(a.heading) * d;
          c.y += Math.sin(a.heading) * d;
          if (offScreen(c, c.len * L.g)) { c.state = 'queued'; c.anim = null; }
          break;
        }
        case 'rolling': {
          const a = c.anim;
          a.v = Math.min(520, a.v + 800 * dt);
          c.x += a.dirX * a.v * dt;
          if (offScreen(c, 60)) { c.state = 'queued'; c.anim = null; }
          break;
        }
        case 'toSiding': {
          const a = c.anim;
          if (a.phase === 'track') {
            if (driveIntoTunnel(c, dt)) {
              const [sx, sy] = sidingCenter(c.siding);
              a.phase = 'in'; a.t = 0; a.x0 = L.W + 60; a.tx = sx;
              c.x = a.x0; c.y = sy;
            }
          } else {
            a.t = Math.min(1, a.t + dt / 0.8);
            c.x = lerp(a.x0, a.tx, 1 - (1 - a.t) ** 3); // roll in and ease to a stop
            if (a.t >= 1) c.state = 'siding';
          }
          break;
        }
        case 'toYard': {
          const a = c.anim;
          if (a.phase === 'track') {
            if (driveIntoTunnel(c, dt)) {
              // reverse back into its old spot along its own lane
              const [dx, dy] = DIRS[c.dir];
              let x = c.hx + dx, y = c.hy + dy, steps = 0;
              while (x >= 0 && y >= 0 && x < state.yardW && y < state.yardH) { steps++; x += dx; y += dy; }
              a.phase = 'in'; a.t = 0; a.u0 = steps + c.len / 2 + 0.9;
            }
          } else {
            a.t = Math.min(1, a.t + dt / 0.9);
            a.u = a.u0 * (1 - a.t) ** 3;
            [c.x, c.y] = yardCenter(c, a.u);
            if (a.t >= 1) {
              c.state = 'yard';
              for (const [cx, cy] of c.cells) state.yard[cy * state.yardW + cx] = c;
            }
          }
          break;
        }
        case 'flying': {
          const a = c.anim;
          a.t += dt / a.dur;
          const t = Math.min(1, a.t), e = ease(t);
          c.x = lerp(a.x0, a.tx, e);
          c.y = lerp(a.y0, a.ty, e) - Math.sin(Math.PI * t) * 30;
          if (t >= 1 && a.to === 'yard') {
            c.state = 'yard';
            for (const [cx, cy] of c.cells) state.yard[cy * state.yardW + cx] = c;
            break;
          }
          if (t >= 1) c.state = a.to === 'siding' ? 'siding' : 'queued';
          if (t >= 1 && c.state === 'siding' && state.sidings[c.siding] !== c) c.state = 'queued';
          break;
        }
        case 'queued': {
          const [ex, ey] = entrance(); c.x = ex; c.y = ey;
          if (entranceFree(c)) { c.state = 'track'; c.ring = 0; rumble(c.len); }
          break;
        }
        case 'track': {
          c.ring += speed * dt;
          if (c.ring >= L.ringLen) c.ring -= L.ringLen;
          c.x = ringX(c.ring);
          c.y = L.trackY;
          pull(c, dt);
          break;
        }
        case 'siding': {
          const [sx, sy] = sidingCenter(c.siding); c.x = sx; c.y = sy;
          break;
        }
        case 'departing': { // full: carry on into the exit tunnel and never come back
          if (driveIntoTunnel(c, dt)) c.state = 'gone';
          break;
        }
        case 'rollaway': { // full while parked: roll off the side of the screen
          c.anim.v = Math.min(520, c.anim.v + 800 * dt);
          c.x += c.anim.v * dt;
          if (offScreen(c, 80)) c.state = 'gone';
          break;
        }
        case 'leaving': {
          c.anim.t += dt / 0.8;
          c.y -= 34 * dt; c.alpha = Math.max(0, 1 - c.anim.t);
          if (c.anim.t >= 1) c.state = 'gone';
          break;
        }
      }
    }

    // Grains in flight
    let arrivals = 0;
    const ps = state.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      const tx = p.cart.x + p.jx, ty = p.cart.y;
      p.vy += GRAVITY * dt;
      p.y += p.vy * dt;
      p.x += p.vx * dt;
      p.x += (tx - p.x) * Math.min(1, dt * 7); // stay over the bucket mouth
      p.age += dt;
      p.t = Math.min(1, p.vy / 700);           // used to stretch fast grains
      if (p.y >= ty || p.age > 1.2) {
        ps[i] = ps[ps.length - 1]; ps.pop();
        arrivals++;
        const c = p.cart;
        c.filled++;
        c.settle = Math.min(1, c.settle + 0.05);
        state.collected++;
        if (Math.random() < 0.035) {
          state.fx.push({ kind: 'dust', x: tx, y: ty, vx: (Math.random() - 0.5) * 40, vy: -15 - Math.random() * 25,
            g: 60, life: 1, dur: 0.45 + Math.random() * 0.3, size: 0.8 + Math.random(), color: p.color });
        }
        if (c.filled === c.cap) finishCart(c);
        continue;
      }
    }

    // Sparkles, dust and confetti
    const fx = state.fx;
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      f.life -= dt / f.dur;
      if (f.life <= 0) { fx[i] = fx[fx.length - 1]; fx.pop(); continue; }
      f.vy += f.g * dt;
      f.vx *= 1 - Math.min(1, dt * 1.5);
      f.x += f.vx * dt; f.y += f.vy * dt;
      if (f.spin) f.rot += f.spin * dt;
    }

    if (!state.complete && state.collected >= state.total) {
      state.complete = true;
      clearSave();
      store.set('sandfall.scene', state.scene + 1); // reopening goes on to the next scene
      const done = new Set(store.get('sandfall.completed', []));
      done.add(state.scene);
      store.set('sandfall.completed', [...done]);
      store.set('sandfall.unlocked', Math.max(store.get('sandfall.unlocked', 0), state.scene + 1));
      endTutorial(false);
      startRebuild();
    }
    const rebuildPour = stepRebuild(dt);

    if (arrivals) updateProgress();
    updateAudio(arrivals + rebuildPour, dt);
    checkStuck(dt);
    setHint();
  }

  // Room to roll out of the left tunnel: clear of carts ahead, and of carts
  // coming round the hidden part of the loop, by their actual lengths.
  function entranceFree(joining) {
    for (const o of state.carts) {
      if (!onRails(o)) continue;
      const need = (sideW(o) + sideW(joining)) / 2 + 12;
      if (o.ring < need || L.ringLen - o.ring < need) return false;
    }
    return true;
  }

  // A cart on the track opens a small gate in the bottom of the picture.
  // Matching grains drop through it in a thin stream, and the sand above
  // collapses into the gap and forms a funnel, like an hourglass.
  function pull(c, dt) {
    if (c.reserved >= c.cap) return;
    const gx = Math.round((c.x - L.picX) / L.cell - 0.5);
    if (gx < -GATE || gx > COLS + GATE) { c.acc = 0; return; }
    const g = state.grid;
    const open = [];
    for (let k = gx - GATE; k <= gx + GATE; k++) {
      if (k < 0 || k >= COLS) continue;
      const v = g[BOTTOM + k];
      if (v && gridRole(v) === c.role) open.push(k);
    }
    if (!open.length) { c.acc = Math.min(c.acc, 1); return; }
    c.acc = Math.min(c.acc + PULL_RATE * dt, 16);
    const speed = L.trackLen / LAP_SECONDS;
    while (c.acc >= 1 && c.reserved < c.cap && open.length) {
      const i = (Math.random() * open.length) | 0;
      const k = open[i];
      open.splice(i, 1);
      const v = g[BOTTOM + k];
      g[BOTTOM + k] = 0;
      state.dirty = true;
      c.reserved++;
      c.acc -= 1;
      state.particles.push({
        cart: c, age: 0, t: 0,
        x: L.picX + (k + 0.5) * L.cell, y: L.picY + L.picH,
        vx: speed, vy: 20 + Math.random() * 40,
        jx: (Math.random() - 0.5) * sideW(c) * 0.55,
        color: state.shades[v - 1], size: Math.max(1.2, L.cell * 0.95),
      });
    }
  }

  function finishCart(c) {
    if (c.siding >= 0 && state.sidings[c.siding] === c) state.sidings[c.siding] = null;
    c.siding = -1;
    c.done = true;                 // drawn with a checkmark from now on
    state.cartsFilled++;
    chime(c.role);
    sparkle(c.x, c.y, c.role, 18);
    if (onRails(c)) {
      c.state = 'departing';
      c.anim = { boost: L.trackLen / LAP_SECONDS };
    } else {
      const sc = c.state === 'siding' || c.state === 'toSiding' ? sidingScale(c) : 1;
      c.state = 'rollaway';
      c.anim = { v: 60, s: sc };
    }
  }

  function sparkle(x, y, role, n) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4, sp = 40 + Math.random() * 50;
      state.fx.push({ kind: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20, g: 40,
        life: 1, dur: 0.6 + Math.random() * 0.4, size: 2 + Math.random() * 2,
        color: i % 3 ? state.hex[role] : '#fff8e8' });
    }
  }

  // ---------- Scene complete: the picture rebuilds itself ----------
  // When the last cart fills, sand rains back into the empty frame and
  // settles into the finished picture, bottom rows first, before the Scene
  // Complete card appears. Tapping skips to the end. It all happens in the
  // 180x120 pixel buffer (one pass over the grains a frame), so it's cheap
  // on phones.
  const REBUILD_SECONDS = 2.8, REBUILD_FALL = 0.32, REBUILD_DROP = 22; // fall time (s) and distance (grains)
  function startRebuild() {
    const arrive = new Float32Array(COLS * ROWS);
    const wave = Math.random() * Math.PI * 2;
    const span = REBUILD_SECONDS - REBUILD_FALL - 0.25;
    for (let r = 0; r < ROWS; r++) {
      const fromBottom = (ROWS - 1 - r) / (ROWS - 1);
      for (let c = 0; c < COLS; c++) {
        // bottom rows land first; a gentle wave across makes it look poured, not wiped
        const k = clamp(fromBottom * 0.82 + 0.1 * Math.sin(c / COLS * Math.PI * 2 + wave) + Math.random() * 0.06, 0, 1);
        arrive[r * COLS + c] = REBUILD_FALL + k * span;
      }
    }
    state.rebuild = { t: 0, arrive, done: false };
    state.hover = null;
  }
  function finishRebuild() {
    const rb = state.rebuild;
    if (!rb || rb.done) return;
    rb.done = true;
    rb.t = REBUILD_SECONDS;
    paintRebuild();
    celebrate();
    setTimeout(showComplete, 650);
  }
  // Returns a pour rate for the sand sound while it runs.
  function stepRebuild(dt) {
    const rb = state.rebuild;
    if (!rb || rb.done) return 0;
    rb.t += dt;
    if (rb.t >= REBUILD_SECONDS) { finishRebuild(); return 0; }
    paintRebuild();
    const e = Math.sin(Math.PI * Math.min(1, rb.t / REBUILD_SECONDS));
    return 9 * e * (dt / (1 / 60)); // about as loud as a cart filling
  }
  function paintRebuild() {
    const { t, arrive } = state.rebuild;
    const tv = state.target, rgb = state.rgb32, gl = state.glint32;
    picPx.fill(0);
    for (let i = 0; i < tv.length; i++) {
      const a = arrive[i];
      if (t >= a) { if (!picPx[i]) picPx[i] = rgb[tv[i] - 1]; continue; }
      const left = a - t;
      if (left > REBUILD_FALL) continue;
      // still falling: drawn a few rows above where it will land, catching the light
      const j = i - Math.round((left / REBUILD_FALL) ** 2 * REBUILD_DROP) * COLS;
      if (j >= 0 && !picPx[j]) picPx[j] = gl[tv[i] - 1];
    }
    picDirty = true;
  }

  // Grains of every color rain down over the board.
  function celebrate() {
    for (let i = 0; i < 160; i++) {
      const role = (Math.random() * 6) | 0;
      state.fx.push({ kind: 'confetti', x: Math.random() * L.W, y: -10 - Math.random() * L.H * 0.4,
        vx: (Math.random() - 0.5) * 30, vy: 40 + Math.random() * 60, g: 50,
        life: 1, dur: 2.6 + Math.random() * 1.4, size: 3 + Math.random() * 3,
        rot: Math.random() * 6, spin: (Math.random() - 0.5) * 8, color: state.hex[role] });
    }
  }

  // If the track is full, every siding is taken, and nothing on the track
  // can collect, open a new siding so the player is never stuck.
  let stuckTimer = 0;
  function checkStuck(dt) {
    const onTrack = state.carts.filter((c) => c.state === 'track');
    const stuck = onTrack.length >= TRACK_CAP && !state.sidings.includes(null) &&
      !onTrack.some((c) => c.reserved < c.cap && roleExposed(c.role));
    stuckTimer = stuck ? stuckTimer + dt : 0;
    if (stuckTimer > 2.5 && state.sidings.length < MAX_SIDINGS) {
      state.sidings.push(null);
      layoutSidings();
      stuckTimer = 0;
      flashHint('A NEW SIDING OPENED');
    }
  }

  // ---------- Hints & progress ----------
  let hintFlashUntil = 0;
  function flashHint(text) {
    hintFlashUntil = performance.now() + 2400;
    hintEl.textContent = text;
    hintEl.classList.add('flash');
  }
  function setHint() {
    if (performance.now() < hintFlashUntil) return;
    if (tut.step >= 0) { hintEl.classList.remove('flash'); if (hintEl.textContent) hintEl.textContent = ''; return; }
    hintEl.classList.remove('flash');
    if (state.fastTarget > 1) {
      const t = 'FAST FORWARD · LET GO TO SLOW DOWN';
      if (hintEl.textContent !== t) hintEl.textContent = t;
      return;
    }
    const onTrack = state.carts.filter((c) => c.state === 'track');
    const jammed = onTrack.length >= TRACK_CAP && !onTrack.some((c) => roleExposed(c.role));
    const anyOut = onTrack.length || state.carts.some((c) => c.state === 'queued');
    const text = jammed
      ? 'NO MATCHING SAND BELOW · TAP A TRACK CART TO MOVE IT'
      : anyOut
      ? 'CARTS FILL AS THEY PASS UNDER MATCHING SAND'
      : 'TAP A CART · IT ROLLS WHERE ITS ARROW POINTS';
    if (hintEl.textContent !== text) hintEl.textContent = text;
  }
  function updateProgress() {
    const pct = Math.floor((state.collected / state.total) * 100);
    if (pct === state.lastPct) return;
    state.lastPct = pct;
    barFill.style.width = `${pct}%`;
    pctEl.textContent = `${pct}%`;
  }

  // ---------- Drawing ----------
  function draw() {
    const k = L.dpr * L.scale;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, L.W, L.H);
    drawPicture();
    if (state.symbols) drawBottomKey();
    drawTrack();
    drawYard();
    drawSidings();
    // Carts in motion and on the track
    ctx.save();
    ctx.beginPath(); ctx.rect(L.trackX0 + 10, 0, L.trackLen - 20, L.H); ctx.clip();
    for (const c of state.carts) if (onRails(c)) drawRideCart(c, c.x, c.y, 1, true);
    ctx.restore();
    drawTunnels();
    for (const c of state.carts) {
      if (c.state === 'flying') drawFlying(c);
      if (c.state === 'exiting') drawTopCartHeading(c, c.x, c.y, c.anim.heading);
      if (c.state === 'rolling') drawRideCart(c, c.x, c.y, c.anim.s, false, c.anim.dirX < 0 ? 3 : 1);
      if (c.state === 'rollaway') drawRideCart(c, c.x, c.y, c.anim.s, false);
      if (c.state === 'toSiding' && c.anim.phase === 'in') drawRideCart(c, c.x, c.y, sidingScale(c), true);
      if (c.state === 'toYard' && c.anim.phase === 'in') {
        ctx.save(); ctx.globalAlpha = Math.min(1, c.anim.t / 0.3);
        drawTopCart(c, c.x, c.y);
        ctx.restore();
      }
    }
    // Falling grains, stretched a little as they speed up
    for (const p of state.particles) {
      ctx.fillStyle = p.color;
      const s = p.size;
      ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s * (1 + p.t * 1.4));
    }
    drawFx();
    drawCoachHighlight();
  }

  function drawPicture() {
    // Frame
    ctx.save();
    ctx.shadowColor = T.frameShadow; ctx.shadowBlur = 26; ctx.shadowOffsetY = 9;
    roundRect(L.frameX, L.frameY, L.frameW, L.frameH, 16);
    ctx.fillStyle = T.frame; ctx.fill();
    ctx.restore();
    roundRect(L.frameX + 0.5, L.frameY + 0.5, L.frameW - 1, L.frameH - 1, 16);
    ctx.strokeStyle = T.line; ctx.lineWidth = 1; ctx.stroke();

    ctx.save();
    roundRect(L.picX, L.picY, L.picW, L.picH, 10);
    ctx.clip();
    ctx.fillStyle = T.picBg;
    ctx.fillRect(L.picX, L.picY, L.picW, L.picH);
    // A faint memory of the original picture shows where sand has gone.
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 0.1;
    ctx.drawImage(ghost, L.picX, L.picY, L.picW, L.picH);
    ctx.globalAlpha = 1;

    if (picDirty) { picCtx.putImageData(picImg, 0, 0); picDirty = false; }
    ctx.drawImage(pic, L.picX, L.picY, L.picW, L.picH);
    ctx.imageSmoothingEnabled = true;

    // Warm light from the sun, and a soft vignette.
    const sx = L.picX + state.sun.x * L.picW, sy = L.picY + state.sun.y * L.picH;
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, L.picW * 0.8);
    glow.addColorStop(0, `rgba(${T.glow},${T.glowA})`);
    glow.addColorStop(0.5, `rgba(${T.glow},${T.glowA * 0.27})`);
    glow.addColorStop(1, `rgba(${T.glow},0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(L.picX, L.picY, L.picW, L.picH);
    const cx = L.picX + L.picW / 2, cy = L.picY + L.picH / 2;
    const vig = ctx.createRadialGradient(cx, cy, L.picH * 0.35, cx, cy, L.picW * 0.72);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, T.vignette);
    ctx.fillStyle = vig;
    ctx.fillRect(L.picX, L.picY, L.picW, L.picH);
    // inner shadow along the top edge, like glass set into the frame
    const top = ctx.createLinearGradient(0, L.picY, 0, L.picY + 8);
    top.addColorStop(0, T.glass);
    top.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = top;
    ctx.fillRect(L.picX, L.picY, L.picW, 8);
    ctx.restore();
  }

  // The lane seen from above: a bed, sleepers across it and two rails that
  // line up with the cart wheels.
  // Which colors sit along the bottom edge of the picture, as symbols just
  // below it: the bottom row in groups of 8 grains, by majority, with one
  // symbol per run of the same color.
  function drawBottomKey() {
    const g = state.grid, B = (ROWS - 1) * COLS, GROUP = 8;
    const groups = [];
    for (let x0 = 0; x0 < COLS; x0 += GROUP) {
      const n = [0, 0, 0, 0, 0, 0];
      let best = -1, bestN = 0;
      for (let x = x0; x < Math.min(COLS, x0 + GROUP); x++) {
        const v = g[B + x];
        if (!v) continue;
        const r = ((v - 1) / SHADES) | 0;
        if (++n[r] > bestN) { bestN = n[r]; best = r; }
      }
      groups.push(bestN >= 3 ? best : -1);
    }
    const y = L.frameY + L.frameH + 9.5;
    for (let i = 0; i < groups.length;) {
      let k = i;
      while (k + 1 < groups.length && groups[k + 1] === groups[i]) k++;
      if (groups[i] >= 0) symbolBadge(groups[i], L.picX + ((i + k + 1) / 2) * GROUP * L.cell, y, 6.2);
      i = k + 1;
    }
  }

  function drawTrack() {
    const y = L.trackY, hh = L.laneH / 2;
    roundRect(L.trackX0, y - hh, L.trackLen, L.laneH, 7);
    const bed = ctx.createLinearGradient(0, y - hh, 0, y + hh);
    bed.addColorStop(0, T.bed0); bed.addColorStop(1, T.bed1);
    ctx.fillStyle = bed; ctx.fill();
    ctx.fillStyle = T.sleeper;
    for (let x = L.trackX0 + 12; x < L.trackX1 - 10; x += 10) {
      roundRect(x - 1.5, y - hh + 3, 3, L.laneH - 6, 1); ctx.fill();
    }
    const rOff = (L.gt - 7) / 2 + 0.5;
    ctx.lineCap = 'round';
    for (const sgn of [-1, 1]) {
      ctx.strokeStyle = T.rail; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(L.trackX0 + 6, y + sgn * rOff); ctx.lineTo(L.trackX1 - 6, y + sgn * rOff); ctx.stroke();
      ctx.strokeStyle = T.railHi; ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.moveTo(L.trackX0 + 6, y + sgn * rOff - 0.6); ctx.lineTo(L.trackX1 - 6, y + sgn * rOff - 0.6); ctx.stroke();
    }
    ctx.lineCap = 'butt';
    // Capacity pill, one dot per slot
    const n = trackCount();
    const txt = `${n} / ${TRACK_CAP}`;
    ctx.font = `700 12px ${FONT}`;
    const tw = ctx.measureText(txt).width;
    const w = tw + 22 + TRACK_CAP * 7 + 4;
    const px = L.W / 2 - w / 2;
    roundRect(px, L.pillY - 9, w, 18, 9);
    ctx.fillStyle = n >= TRACK_CAP ? T.pillFull : T.pill; ctx.fill();
    ctx.strokeStyle = T.line; ctx.lineWidth = 1; ctx.stroke();
    for (let i = 0; i < TRACK_CAP; i++) {
      ctx.beginPath(); ctx.arc(px + 12 + i * 7, L.pillY, 2.3, 0, Math.PI * 2);
      ctx.fillStyle = i < n ? T.dotOn : T.dotOff; ctx.fill();
    }
    ctx.fillStyle = T.pillText; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(txt, px + 12 + TRACK_CAP * 7 + 4, L.pillY + 1);
    // while fast-forwarding, a small double arrow beside the pill
    const ff = clamp((state.timeScale - 1) / (3 - 1), 0, 1);
    if (ff > 0.05) {
      ctx.save();
      ctx.globalAlpha = ff;
      ctx.fillStyle = T.dotOn;
      const fx = px + w + 8, fy = L.pillY;
      for (const o of [0, 7]) {
        ctx.beginPath(); ctx.moveTo(fx + o, fy - 5); ctx.lineTo(fx + o + 7, fy); ctx.lineTo(fx + o, fy + 5); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
  }

  // A clean rounded portal over each end of the lane, with a dark opening
  // on the side facing the track.
  function drawTunnels() {
    const hh = L.laneH / 2 + 6, w = L.tunW;
    for (const [x0, side] of [[L.trackX0 - 4, 1], [L.trackX1 + 4 - w, -1]]) {
      ctx.save();
      ctx.shadowColor = shadowOf(0.16); ctx.shadowBlur = 8; ctx.shadowOffsetY = 2;
      roundRect(x0, L.trackY - hh, w, hh * 2, 9);
      const g = ctx.createLinearGradient(0, L.trackY - hh, 0, L.trackY + hh);
      g.addColorStop(0, T.tunnel0); g.addColorStop(1, T.tunnel1);
      ctx.fillStyle = g; ctx.fill();
      ctx.restore();
      roundRect(x0 + 0.5, L.trackY - hh + 0.5, w - 1, hh * 2 - 1, 8.5);
      ctx.strokeStyle = T.tunnelEdge; ctx.lineWidth = 1; ctx.stroke();
      const mw = 9, mx = side > 0 ? x0 + w - mw - 3 : x0 + 3;
      roundRect(mx, L.trackY - L.laneH / 2 + 1, mw, L.laneH - 2, 4);
      const m = ctx.createLinearGradient(side > 0 ? mx : mx + mw, 0, side > 0 ? mx + mw : mx, 0);
      m.addColorStop(0, `rgba(${T.mouth},0.55)`); m.addColorStop(1, `rgba(${T.mouth},0.1)`);
      ctx.fillStyle = m; ctx.fill();
    }
    // Carts waiting to roll out of the left tunnel
    const waiting = state.carts.filter((c) => c.state === 'queued');
    if (waiting.length) {
      const bx = L.trackX0 + 8, by = L.trackY - L.laneH / 2 - 16;
      ctx.beginPath(); ctx.arc(bx, by, 8, 0, Math.PI * 2);
      ctx.fillStyle = state.hex[waiting[0].role]; ctx.fill();
      ctx.strokeStyle = T.pill; ctx.lineWidth = 2; ctx.stroke();
      ctx.font = `700 11px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = luminance(state.hex[waiting[0].role]) > 0.6 ? '#4b4741' : '#fffdf9';
      ctx.fillText(String(waiting.length), bx, by + 0.5);
    }
  }

  function drawYard() {
    roundRect(L.yardX - 8, L.yardY - 8, L.yardW + 16, L.yardH + 16, 16);
    ctx.fillStyle = T.yard; ctx.fill();
    ctx.strokeStyle = T.yardEdge; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = T.yardDot;
    for (let y = 1; y < state.yardH; y++) {
      for (let x = 1; x < state.yardW; x++) {
        ctx.beginPath(); ctx.arc(L.yardX + x * L.g, L.yardY + y * L.g, 1.2, 0, Math.PI * 2); ctx.fill();
      }
    }
    for (const c of state.carts) {
      if (c.state === 'yard') {
        const [x, y] = yardCenter(c);
        const p = clamp((state.time - c.intro) / 0.45, 0, 1);
        if (p <= 0) continue;
        const s = c.shake > 0 ? Math.sin(c.shake * 60) * 2.5 * (c.shake / 0.35) : 0;
        if (p < 1) {
          // drop in with a little overshoot
          const k = easeOutBack(p);
          ctx.save();
          ctx.globalAlpha = Math.min(1, p * 2.5);
          ctx.translate(x, y - (1 - p) * 10); ctx.scale(k, k); ctx.translate(-x, -y);
          drawTopCart(c, x, y);
          ctx.restore();
          continue;
        }
        drawTopCart(c, x + s, y, state.hover === c);
      } else if (c.state === 'bump') {
        const u = c.anim.dist * Math.sin(Math.PI * Math.min(1, c.anim.t));
        const [x, y] = yardCenter(c, u);
        drawTopCart(c, x, y);
      }
    }
  }

  // Cart from above: wheels at the corners, a lit body, a recessed bin and
  // a bold arrow showing which way it rolls.
  // Top view at any heading: draw it at the nearest of the four directions,
  // then rotate by what's left over (used while a cart turns).
  function drawTopCartHeading(c, cx, cy, heading) {
    const k = ((Math.round(heading / (Math.PI / 2)) % 4) + 4) % 4; // 0 right, 1 down, 2 left, 3 up
    const dir = [1, 2, 3, 0][k];
    const rest = angleDiff(heading, HEADINGS[dir]);
    const proxy = Object.create(c);
    proxy.dir = dir;
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(rest);
    drawTopCart(proxy, 0, 0);
    ctx.restore();
  }

  // The same cart riding the lane or parked on a siding: yard shape at track
  // scale, heading right (or `dir`), with its fill shown underneath.
  function drawRideCart(c, x, y, s = 1, label = true, dir = 1) {
    const proxy = Object.create(c);
    proxy.dir = dir;
    drawTopCart(proxy, x, y, false, L.gt * s);
    if (label && !c.done) {
      ctx.font = `700 ${Math.round(10 * Math.max(0.85, s))}px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = T.pillText;
      ctx.fillText(`${Math.floor(Math.min(1, c.filled / c.cap) * 100)}%`, x, y + (L.gt * s) / 2 + 10);
    }
  }

  function drawTopCart(c, cx, cy, lifted = false, gSize = L.g) {
    const g = gSize, horiz = c.dir === 1 || c.dir === 3;
    const w = (horiz ? c.len * g : g) - 7, h = (horiz ? g : c.len * g) - 7;
    if (lifted) cy -= 1.5;
    const x = cx - w / 2, y = cy - h / 2;
    const hex = state.hex[c.role], dark = state.dark[c.role], tint = state.tint[c.role];
    // wheels poke out on both long sides
    const wl = Math.min(10, g * 0.26), wt = 3.4;
    for (const f of [0.2, 0.8]) {
      for (const side of [0, 1]) {
        if (horiz) roundRect(x + w * f - wl / 2, side ? y + h - 1 : y - wt + 1, wl, wt, 1.5);
        else roundRect(side ? x + w - 1 : x - wt + 1, y + h * f - wl / 2, wt, wl, 1.5);
        ctx.fillStyle = T.wheel; ctx.fill();
      }
    }
    // body, lit from the top left
    ctx.save();
    ctx.shadowColor = lifted ? shadowOf(0.32) : shadowOf(0.2);
    ctx.shadowBlur = lifted ? 12 : 6; ctx.shadowOffsetY = lifted ? 5 : 2.5;
    roundRect(x, y, w, h, 8);
    const body = ctx.createLinearGradient(x, y, x + w * 0.6, y + h);
    body.addColorStop(0, mix(hex, 0.2)); body.addColorStop(1, mix(hex, -0.04));
    ctx.fillStyle = body; ctx.fill();
    ctx.restore();
    roundRect(x + 0.5, y + 0.5, w - 1, h - 1, 8);
    ctx.strokeStyle = dark; ctx.lineWidth = 1.2; ctx.stroke();
    roundRect(x + 2, y + 2, w - 4, h - 4, 6.5);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1; ctx.stroke();
    // bin, shaded inside its top and left walls
    const inset = Math.max(4.5, g * 0.16);
    const bx = x + inset, by = y + inset, bw = w - inset * 2, bh = h - inset * 2;
    ctx.save();
    roundRect(bx, by, bw, bh, 4.5);
    ctx.fillStyle = tint; ctx.fill();
    ctx.clip();
    const sh = ctx.createLinearGradient(bx, by, bx + 6, by + 6);
    sh.addColorStop(0, 'rgba(60,40,20,0.2)'); sh.addColorStop(1, 'rgba(60,40,20,0)');
    ctx.fillStyle = sh; ctx.fillRect(bx, by, bw, bh);
    ctx.restore();
    roundRect(bx, by, bw, bh, 4.5);
    ctx.strokeStyle = dark; ctx.globalAlpha *= 0.5; ctx.lineWidth = 1; ctx.stroke();
    ctx.globalAlpha /= 0.5;
    // arrow: a shaft and a filled head
    const [dx, dy] = DIRS[c.dir];
    const len = (horiz ? w : h) * 0.5 - inset - 4;
    const hs = Math.min(7, g * 0.19);
    const symR = Math.min((horiz ? bh : bw) * 0.36, 6.5);            // symbol at the back of the bin
    const tail = state.symbols ? len - symR * 2.6 - 2 : len;
    const tipX = cx + dx * len, tipY = cy + dy * len;
    const baseX = tipX - dx * hs * 1.3, baseY = tipY - dy * hs * 1.3;
    ctx.strokeStyle = dark; ctx.fillStyle = dark;
    ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - dx * tail, cy - dy * tail);
    ctx.lineTo(baseX, baseY);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(baseX - dy * hs, baseY + dx * hs);
    ctx.lineTo(baseX + dy * hs, baseY - dx * hs);
    ctx.closePath();
    ctx.lineWidth = 1.2; ctx.fill(); ctx.stroke();
    ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
    // sand heaping up in the bin, burying the arrow as it fills
    const f = Math.min(1, c.filled / c.cap);
    if (f > 0) {
      ctx.save();
      roundRect(bx, by, bw, bh, 4.5); ctx.clip();
      const hx = bx + bw / 2, hy = by + bh / 2, k = Math.sqrt(f) * 0.74;
      const rx = Math.max(1.5, bw * k), ry = Math.max(1.5, bh * k);
      const heap = ctx.createRadialGradient(hx - rx * 0.2, hy - ry * 0.35, 0, hx, hy, Math.max(rx, ry));
      heap.addColorStop(0, mix(hex, 0.22)); heap.addColorStop(0.7, hex); heap.addColorStop(1, mix(hex, -0.12));
      ctx.beginPath(); ctx.ellipse(hx, hy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = heap; ctx.fill();
      ctx.fillStyle = speckle; ctx.fill();
      ctx.restore();
    }
    if (state.symbols) symbolBadge(c.role, cx - dx * (len - symR * 1.1), cy - dy * (len - symR * 1.1), symR);
    // full: a checkmark badge
    if (c.done) {
      const r = Math.min(9, g * 0.34);
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = '#fffdf9'; ctx.fill();
      ctx.strokeStyle = dark; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.45, cy + r * 0.02);
      ctx.lineTo(cx - r * 0.1, cy + r * 0.38);
      ctx.lineTo(cx + r * 0.5, cy - r * 0.36);
      ctx.lineWidth = Math.max(1.6, r * 0.24); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
      ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
    }
  }

  // Cart from the side: a tapered mine cart with a window showing its sand,
  // which heaps above the rim as it nears full.
  function drawSideCart(c, x, yBase, alpha = 1, scale = 1) {
    const w = sideW(c) * scale, h = SIDE_H * scale, wr = WHEEL_R * scale;
    const hex = state.hex[c.role], dark = state.dark[c.role], tint = state.tint[c.role];
    yBase += c.settle * 1.2 * scale; // sinks a touch as grains land
    const bottom = yBase - wr * 1.15, top = bottom - h, taper = w * 0.09;
    const f = c.filled / c.cap;
    ctx.save();
    ctx.globalAlpha = alpha;
    // soft shadow on the rails
    ctx.fillStyle = shadowOf(0.13);
    ctx.beginPath(); ctx.ellipse(x, yBase + 1.5, w * 0.52, 2.4 * scale, 0, 0, Math.PI * 2); ctx.fill();
    // chassis
    roundRect(x - w * 0.42, bottom - 1.5 * scale, w * 0.84, 3.5 * scale, 1.5 * scale);
    ctx.fillStyle = T.chassis; ctx.fill();
    // body
    const body = () => {
      const r = 3.5 * scale;
      ctx.beginPath();
      ctx.moveTo(x - w / 2, top);
      ctx.lineTo(x + w / 2, top);
      ctx.arcTo(x + w / 2 - taper, bottom, x, bottom, r);
      ctx.arcTo(x - w / 2 + taper, bottom, x - w / 2, top, r);
      ctx.closePath();
    };
    body();
    const grad = ctx.createLinearGradient(0, top, 0, bottom);
    grad.addColorStop(0, mix(hex, 0.16)); grad.addColorStop(0.55, hex); grad.addColorStop(1, mix(hex, -0.14));
    ctx.fillStyle = grad; ctx.fill();
    ctx.strokeStyle = dark; ctx.lineWidth = 1.2; ctx.stroke();
    // window into the bucket
    const ins = 3.3 * scale;
    const wx0 = x - w / 2 + ins + taper * 0.35, wx1 = x + w / 2 - ins - taper * 0.35;
    const wy0 = top + ins * 0.9, wy1 = bottom - ins * 1.1;
    const ww = wx1 - wx0, wh = wy1 - wy0;
    ctx.save();
    roundRect(wx0, wy0, ww, wh, 2.5 * scale);
    ctx.fillStyle = tint; ctx.fill();
    ctx.clip();
    const inner = ctx.createLinearGradient(0, wy0, 0, wy0 + wh);
    inner.addColorStop(0, 'rgba(60,40,20,0.2)'); inner.addColorStop(0.45, 'rgba(60,40,20,0)');
    ctx.fillStyle = inner; ctx.fillRect(wx0, wy0, ww, wh);
    if (f > 0) {
      const level = wy0 + wh * (1 - Math.min(1, f));
      const mound = Math.min(wh * 0.3, wh * f * 1.2) * (f >= 1 ? 0 : 1);
      ctx.beginPath();
      ctx.moveTo(wx0, level + mound * 0.35);
      ctx.quadraticCurveTo(x, level - mound, wx1, level + mound * 0.35);
      ctx.lineTo(wx1, wy1 + 1);
      ctx.lineTo(wx0, wy1 + 1);
      ctx.closePath();
      ctx.fillStyle = hex; ctx.fill();
      ctx.fillStyle = speckle; ctx.fill();
      // a lighter crust along the top of the sand
      ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(wx0, level + mound * 0.35 + 0.5);
      ctx.quadraticCurveTo(x, level - mound + 0.5, wx1, level + mound * 0.35 + 0.5);
      ctx.stroke();
    }
    ctx.restore();
    roundRect(wx0, wy0, ww, wh, 2.5 * scale);
    ctx.strokeStyle = dark; ctx.lineWidth = 1; ctx.stroke();
    // rivets along the bottom band
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (const k of [-0.3, 0, 0.3]) {
      ctx.beginPath(); ctx.arc(x + w * k, bottom - ins * 0.55, 0.85 * scale, 0, Math.PI * 2); ctx.fill();
    }
    // sand heaped above the rim as the cart nears full
    if (f > 0.8) {
      const hh = (Math.min(1, f) - 0.8) / 0.2 * 7 * scale;
      ctx.beginPath();
      ctx.moveTo(x - w / 2 + 2 * scale, top - 1);
      ctx.quadraticCurveTo(x, top - 1 - hh * 2, x + w / 2 - 2 * scale, top - 1);
      ctx.closePath();
      ctx.fillStyle = hex; ctx.fill();
      ctx.fillStyle = speckle; ctx.fill();
    }
    // rim
    roundRect(x - w / 2 - 2 * scale, top - 3 * scale, w + 4 * scale, 4 * scale, 2 * scale);
    ctx.fillStyle = dark; ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.fillRect(x - w / 2, top - 2.4 * scale, w, 0.9 * scale);
    // wheels that turn as the cart rolls
    const spin = x / wr;
    for (const fx of [-0.29, 0.29]) {
      const wx = x + w * fx, wy = yBase - wr;
      ctx.beginPath(); ctx.arc(wx, wy, wr, 0, Math.PI * 2);
      ctx.fillStyle = T.tyre; ctx.fill();
      ctx.strokeStyle = '#a59b8e'; ctx.lineWidth = 0.9 * scale;
      ctx.beginPath(); ctx.arc(wx, wy, wr * 0.62, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      for (let k = 0; k < 3; k++) {
        const a = spin + (k * Math.PI) / 3;
        ctx.moveTo(wx - Math.cos(a) * wr * 0.62, wy - Math.sin(a) * wr * 0.62);
        ctx.lineTo(wx + Math.cos(a) * wr * 0.62, wy + Math.sin(a) * wr * 0.62);
      }
      ctx.stroke();
      ctx.beginPath(); ctx.arc(wx, wy, wr * 0.24, 0, Math.PI * 2);
      ctx.fillStyle = '#d8cfc2'; ctx.fill();
    }
    ctx.restore();
  }

  // A cart in the air. Leaving the yard it turns from the top view into the
  // side view; heading for the track it ducks into the tunnel.
  function drawFlying(c) {
    const a = c.anim, t = Math.min(1, a.t);
    let alpha = 1, sc = lerp(a.s0, a.s1, ease(t));
    if ((a.to === 'track' || a.to === 'yard') && t > 0.72) {
      const k = (t - 0.72) / 0.28;
      alpha = 1 - k; sc *= 1 - 0.2 * k;
    }
    if (a.morph && t < 0.35) {
      const k = t / 0.35;
      const tx = c.x, ty = c.y - SIDE_H / 2, s = 1 - 0.35 * k;
      ctx.save();
      ctx.globalAlpha = 1 - k;
      ctx.translate(tx, ty); ctx.scale(s, s); ctx.translate(-tx, -ty);
      drawTopCart(c, tx, ty);
      ctx.restore();
      alpha *= k;
    }
    drawSideCart(c, c.x, c.y, alpha, sc);
  }

  function drawSidings() {
    ctx.font = `700 10px ${FONT}`;
    ctx.fillStyle = T.label; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillText('S I D I N G S', L.W / 2, L.sidingY - 4);
    for (let i = 0; i < state.sidings.length; i++) {
      const x = L.sidingX + i * (L.sidingW + 8);
      ctx.save();
      ctx.shadowColor = shadowOf(0.08); ctx.shadowBlur = 8; ctx.shadowOffsetY = 2;
      roundRect(x, L.sidingY + 2, L.sidingW, L.sidingH - 4, 12);
      ctx.fillStyle = T.siding; ctx.fill();
      ctx.restore();
      roundRect(x, L.sidingY + 2, L.sidingW, L.sidingH - 4, 12);
      ctx.strokeStyle = T.line; ctx.lineWidth = 1; ctx.stroke();
      const [sx, sy] = sidingCenter(i);
      // a short length of rail with buffer stops
      const rOff = (L.gt - 7) / 2 * 0.9 + 0.5;
      ctx.strokeStyle = T.sidingRail; ctx.lineWidth = 1.4;
      for (const sgn of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(sx - L.sidingW / 2 + 7, sy + sgn * rOff); ctx.lineTo(sx + L.sidingW / 2 - 7, sy + sgn * rOff); ctx.stroke();
      }
      ctx.fillStyle = T.buffer;
      for (const ex of [sx - L.sidingW / 2 + 5, sx + L.sidingW / 2 - 7]) { roundRect(ex, sy - rOff - 1, 2, rOff * 2 + 2, 1); ctx.fill(); }
      const c = state.sidings[i];
      if (c && c.state === 'siding') drawRideCart(c, sx, sy, sidingScale(c), true);
    }
  }

  function drawFx() {
    for (const f of state.fx) {
      ctx.globalAlpha = Math.min(1, f.life * 1.5);
      ctx.fillStyle = f.color;
      if (f.kind === 'spark') {
        // four-point star
        const s = f.size * (0.4 + f.life * 0.6);
        ctx.beginPath();
        ctx.moveTo(f.x, f.y - s * 1.6);
        ctx.quadraticCurveTo(f.x, f.y, f.x + s * 1.6, f.y);
        ctx.quadraticCurveTo(f.x, f.y, f.x, f.y + s * 1.6);
        ctx.quadraticCurveTo(f.x, f.y, f.x - s * 1.6, f.y);
        ctx.quadraticCurveTo(f.x, f.y, f.x, f.y - s * 1.6);
        ctx.fill();
      } else if (f.kind === 'confetti') {
        ctx.save();
        ctx.translate(f.x, f.y); ctx.rotate(f.rot);
        ctx.fillRect(-f.size / 2, -f.size / 2, f.size, f.size * 0.8);
        ctx.restore();
      } else {
        ctx.globalAlpha *= 0.6;
        ctx.fillRect(f.x - f.size / 2, f.y - f.size / 2, f.size, f.size);
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---------- Saving progress ----------
  // The level itself (picture, carts, yard layout) is rebuilt from the scene's
  // seed, so a save only records what changes during play: the sand still in
  // the picture, and where each cart is and how full it is. A cart caught
  // mid-move is saved where it was heading (or back in the yard / the tunnel).
  // Each scene has its own save, so moving between scenes keeps your place in each.
  const SAVE_VERSION = 1;
  const saveKey = (i) => `sandfall.save.${i}`;
  let lastSaveSig = '';

  // Identifies this exact level, so a save can't be applied to a level that a
  // future update generates differently.
  function fingerprint() {
    let h = 7;
    for (const c of state.carts) h = (Math.imul(h, 31) + c.cap * 7 + c.len * 3 + c.role * 13 + c.hx * 5 + c.hy) >>> 0;
    return `${COLS}x${ROWS}:${state.carts.length}:${h}`;
  }
  function encodeGrid(g) {
    let bin = '';
    for (let i = 0; i < g.length; i += 0x8000) bin += String.fromCharCode.apply(null, g.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function decodeGrid(str) {
    const bin = atob(str);
    if (bin.length !== COLS * ROWS) return null;
    const g = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) g[i] = bin.charCodeAt(i);
    return g;
  }
  // [where, grains in it, position on the loop (0..1), siding]
  function snapshotCart(c) {
    const filled = c.reserved; // grains already out of the picture are as good as in the cart
    let where;
    switch (c.state) {
      case 'yard': case 'bump': case 'toYard': where = 'yard'; break;
      case 'track': where = 'track'; break;
      case 'siding': case 'toSiding': where = 'siding'; break;
      case 'exiting': case 'rolling': case 'queued': case 'flying': where = 'tunnel'; break;
      default: where = 'done';
    }
    if (filled >= c.cap) where = 'done';
    return [where, filled, +(c.ring / L.ringLen).toFixed(4), c.siding];
  }
  function saveSignature() {
    if (!state.carts.length) return '';
    return state.carts.map((c) => `${c.state[0]}${c.reserved}`).join('') + state.sidings.length;
  }
  function saveNow() {
    if (!state.carts.length || state.complete) return;
    const carts = state.carts.map(snapshotCart);
    store.set(saveKey(state.scene), {
      v: SAVE_VERSION, scene: state.scene, fp: fingerprint(), at: Date.now(),
      grid: encodeGrid(state.grid), carts, sidings: state.sidings.length,
    });
    lastSaveSig = saveSignature();
  }
  function clearSave(index = state.scene) { store.remove(saveKey(index)); }
  function loadSave(index) {
    const s = store.get(saveKey(index), null);
    return s && s.v === SAVE_VERSION && s.scene === index ? s : null;
  }
  // Saves from before per-scene saving used a single key.
  function migrateOldSave() {
    const old = store.get('sandfall.save', null);
    if (old && typeof old.scene === 'number' && !store.get(saveKey(old.scene), null)) store.set(saveKey(old.scene), old);
    store.remove('sandfall.save');
  }
  // How far a saved scene got, as a fraction, without loading it.
  function savedProgress(index) {
    const s = loadSave(index);
    if (!s || !Array.isArray(s.carts)) return 0;
    return s.carts.reduce((a, c) => a + (c[1] | 0), 0) / (COLS * ROWS);
  }
  // Check everything first; only then change the game. Returns false if the
  // save doesn't fit this level.
  function applySave(s) {
    try {
      if (s.fp !== fingerprint() || !Array.isArray(s.carts) || s.carts.length !== state.carts.length) return false;
      const grid = decodeGrid(s.grid);
      if (!grid) return false;
      let left = 0;
      for (const v of grid) { if (v > 6 * SHADES) return false; if (v) left++; }
      let inCarts = 0;
      s.carts.forEach((sc, i) => { inCarts += clamp(sc[1] | 0, 0, state.carts[i].cap); });
      if (left + inCarts !== state.total) return false; // every grain accounted for

      state.grid.set(grid);
      state.moving.fill(0);
      state.dirty = true;
      state.yard.fill(null);
      state.sidings = new Array(clamp(s.sidings | 0, START_SIDINGS, MAX_SIDINGS)).fill(null);
      layoutSidings();
      let done = 0;
      s.carts.forEach(([where, filled, ringF, siding], i) => {
        const c = state.carts[i];
        c.filled = c.reserved = clamp(filled | 0, 0, c.cap);
        c.intro = -1; // no drop-in animation when resuming
        c.anim = null;
        if (where === 'done' || c.filled >= c.cap) { c.state = 'gone'; c.done = true; done++; return; }
        if (where === 'track') { c.state = 'track'; c.ring = clamp(+ringF || 0, 0, 0.999) * L.ringLen; return; }
        if (where === 'siding' && siding >= 0 && siding < state.sidings.length && !state.sidings[siding]) {
          c.state = 'siding'; c.siding = siding; state.sidings[siding] = c; return;
        }
        if (where === 'tunnel' || where === 'siding') { c.state = 'queued'; return; }
        c.state = 'yard';
      });
      for (const c of state.carts) {
        if (c.state === 'yard') for (const [x, y] of c.cells) state.yard[y * state.yardW + x] = c;
      }
      state.collected = inCarts;
      state.cartsFilled = done;
      renderGrid();
      return true;
    } catch {
      return false;
    }
  }

  // ---------- Completion ----------
  function showComplete() {
    $('doneTitle').textContent = sceneTitle(state.scene);
    $('doneText').textContent = `${state.total.toLocaleString()} grains sifted into ${state.cartsFilled} carts.`;
    $('doneImg').src = state.thumb;
    doneEl.hidden = false;
    [0, 2, 4].forEach((n, i) => setTimeout(() => chime(n), i * 160));
  }

  // ---------- Sound ----------
  // Everything is synthesized with Web Audio, so there are no sound files.
  // Nothing plays until the player has tapped something (browsers require
  // it anyway), and the mute button silences it all. Taps make no sound.
  //  - pour: filtered noise that follows how much sand is falling
  //  - chime: a soft bell when a cart fills
  //  - rumble: a low roll when a cart comes out of the tunnel onto the track
  //  - ambience: an optional slow pad and a breath of wind (Settings → Ambience)
  const audio = {
    ctx: null, noise: null, noiseBuf: null, amb: null,
    muted: store.get('sandfall.muted', false),
    ambient: store.get('sandfall.ambient', true),
  };
  soundBtn.classList.toggle('muted', audio.muted);
  function initAudio() {
    if (audio.ctx) { if (audio.ctx.state === 'suspended') audio.ctx.resume(); return; }
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      const len = ac.sampleRate * 2;
      const buf = ac.createBuffer(1, len, ac.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 0.6;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200;
      const g = ac.createGain(); g.gain.value = 0;
      src.connect(bp).connect(lp).connect(g).connect(ac.destination);
      src.start();
      audio.ctx = ac; audio.noise = g; audio.noiseBuf = buf;
      startAmbience();
    } catch { /* no audio */ }
  }
  function updateAudio(arrivals, dt) {
    state.flow += (arrivals / Math.max(dt, 0.001) - state.flow) * Math.min(1, dt * 4);
    if (!audio.ctx) return;
    // grains are tiny, so each one is quiet
    const target = audio.muted ? 0 : Math.min(0.045, state.flow * 0.00018);
    audio.noise.gain.setTargetAtTime(target, audio.ctx.currentTime, 0.12);
  }
  const NOTES = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
  function chime(i) {
    if (!audio.ctx || audio.muted) return;
    const ac = audio.ctx, t = ac.currentTime;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.06, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    g.connect(ac.destination);
    [[NOTES[i % NOTES.length], 'sine', 1], [NOTES[i % NOTES.length] * 2, 'triangle', 0.25]].forEach(([f, type, v]) => {
      const o = ac.createOscillator(); o.type = type; o.frequency.value = f;
      const og = ac.createGain(); og.gain.value = v;
      o.connect(og).connect(g); o.start(t); o.stop(t + 1.7);
    });
  }

  // A cart rolling out of the tunnel: low, soft noise that swells and fades
  // as it passes, with a faint wobble like wheels on rail joints. Longer
  // carts rumble a little deeper.
  function rumble(len) {
    if (!audio.ctx || audio.muted) return;
    const ac = audio.ctx, t = ac.currentTime, dur = 1.1;
    const src = ac.createBufferSource();
    src.buffer = audio.noiseBuf;
    src.playbackRate.value = 0.5;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(len > 2 ? 150 : 190, t);
    lp.frequency.linearRampToValueAtTime(len > 2 ? 100 : 130, t + dur);
    lp.Q.value = 0.8;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.18);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const wob = ac.createOscillator(); wob.frequency.value = 7 + Math.random() * 2;
    const wobG = ac.createGain(); wobG.gain.value = 0.07;
    wob.connect(wobG).connect(g.gain);
    src.connect(lp).connect(g).connect(ac.destination);
    const off = Math.random() * 0.8; // somewhere in the 2 s noise loop, leaving room for the whole roll
    src.start(t, off, dur + 0.05); wob.start(t); wob.stop(t + dur + 0.05);
  }

  // Ambience: three soft voices that drift slowly between gentle chords,
  // plus a whisper of wind that rises and falls. Very quiet by design.
  const AMB_CHORDS = [
    [130.81, 196.0, 329.63],  // C  G  E
    [110.0, 164.81, 261.63],  // A  E  C
    [87.31, 174.61, 261.63],  // F  F  C
    [98.0, 146.83, 293.66],   // G  D  D
  ];
  const AMB_LEVEL = 0.05, AMB_CHORD_SECONDS = 9;
  function startAmbience() {
    const ac = audio.ctx;
    const master = ac.createGain(); master.gain.value = 0;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    master.connect(lp).connect(ac.destination);
    const voices = AMB_CHORDS[0].map((f, i) => {
      const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const o2 = ac.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f * 1.003; // slow beating
      const g = ac.createGain(); g.gain.value = i === 0 ? 0.42 : 0.3;
      const g2 = ac.createGain(); g2.gain.value = 0.12;
      // each voice breathes at its own pace
      const lfo = ac.createOscillator(); lfo.frequency.value = 0.05 + i * 0.023;
      const lfoG = ac.createGain(); lfoG.gain.value = 0.12;
      lfo.connect(lfoG).connect(g.gain);
      o.connect(g).connect(master); o2.connect(g2).connect(master);
      o.start(); o2.start(); lfo.start();
      return { o, o2 };
    });
    // wind: slowed noise through a low band, swelling now and then
    const wind = ac.createBufferSource(); wind.buffer = audio.noiseBuf; wind.loop = true; wind.playbackRate.value = 0.35;
    const wbp = ac.createBiquadFilter(); wbp.type = 'bandpass'; wbp.frequency.value = 420; wbp.Q.value = 0.7;
    const wg = ac.createGain(); wg.gain.value = 0.18;
    const wl = ac.createOscillator(); wl.frequency.value = 0.07;
    const wlG = ac.createGain(); wlG.gain.value = 0.14;
    wl.connect(wlG).connect(wg.gain);
    wind.connect(wbp).connect(wg).connect(master);
    wind.start(); wl.start();
    let chord = 0;
    setInterval(() => {
      if (!audio.ctx || audio.ctx.state !== 'running') return;
      chord = (chord + 1) % AMB_CHORDS.length;
      const t = ac.currentTime;
      voices.forEach((v, i) => {
        const f = AMB_CHORDS[chord][i];
        v.o.frequency.setTargetAtTime(f, t, 1.6);   // glide, never jump
        v.o2.frequency.setTargetAtTime(f * 1.003, t, 1.6);
      });
    }, AMB_CHORD_SECONDS * 1000);
    audio.amb = master;
    updateAmbience();
  }
  function updateAmbience() {
    if (!audio.amb) return;
    const on = audio.ambient && !audio.muted;
    audio.amb.gain.setTargetAtTime(on ? AMB_LEVEL : 0, audio.ctx.currentTime, on ? 2.5 : 0.4); // fade in slowly
  }
  function setAmbient(on) {
    audio.ambient = on;
    store.set('sandfall.ambient', on);
    initAudio();
    updateAmbience();
  }

  // Dark mode: follows the device setting until the player picks one.
  const themeBtn = $('themeBtn');
  const darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  let themePref = store.get('sandfall.theme', 'auto'); // 'auto' | 'light' | 'dark'
  function applyTheme() {
    const dark = themePref === 'dark' || (themePref === 'auto' && !!darkQuery && darkQuery.matches);
    T = dark ? THEMES.dark : THEMES.light;
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    themeBtn.classList.toggle('is-dark', dark);
    themeBtn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    const meta = document.querySelector('meta[name="theme-color"]');
    // matches the card, so the phone's status bar blends into the game
    if (meta) meta.setAttribute('content', dark ? '#23201c' : '#f8f1e7');
  }
  function setThemePref(p) {
    themePref = p;
    store.set('sandfall.theme', themePref);
    applyTheme();
  }
  themeBtn.addEventListener('click', () => setThemePref(T === THEMES.dark ? 'light' : 'dark'));
  if (darkQuery) {
    const onChange = () => { if (themePref === 'auto') applyTheme(); };
    if (darkQuery.addEventListener) darkQuery.addEventListener('change', onChange);
    else if (darkQuery.addListener) darkQuery.addListener(onChange);
  }
  applyTheme();

  function setMuted(m) {
    initAudio();
    audio.muted = m;
    store.set('sandfall.muted', audio.muted);
    soundBtn.classList.toggle('muted', audio.muted);
    updateAmbience();
  }
  soundBtn.addEventListener('click', () => setMuted(!audio.muted));
  $('nextBtn').addEventListener('click', () => { initAudio(); startScene(state.scene + 1); });

  // ---------- First-time walkthrough ----------
  // Five short steps shown over the game while you play. Each one points at
  // something and moves on by itself once you've done it (or with Next).
  const tut = { step: -1, t: 0, target: null, start: null, held: 0 };
  const coachEl = $('coach');
  const freeToLeave = (c) => {
    const [dx, dy] = DIRS[c.dir];
    let x = c.hx + dx, y = c.hy + dy;
    while (x >= 0 && y >= 0 && x < state.yardW && y < state.yardH) {
      if (state.yard[y * state.yardW + x]) return false;
      x += dx; y += dy;
    }
    return true;
  };
  const cartBox = (c, gSize) => {
    const horiz = c.dir === 1 || c.dir === 3, g = gSize;
    return { x: c.x, y: c.y, w: (horiz ? c.len * g : g) + 4, h: (horiz ? g : c.len * g) + 4 };
  };
  const TUTORIAL = [
    { // 1: tap a cart whose color is already at the bottom, so it fills straight away
      text: 'Tap this cart. It rolls out the way its arrow points and joins the track.',
      next: false,
      target() {
        let c = tut.pick && tut.pick.state === 'yard' ? tut.pick : null;
        if (!c) {
          const free = state.carts.filter((k) => k.state === 'yard' && freeToLeave(k));
          c = tut.pick = free.find((k) => roleExposed(k.role)) || free[0] || null;
        }
        if (!c) return null;
        const [x, y] = yardCenter(c);
        c.x = x; c.y = y;
        return cartBox(c, L.g);
      },
      done: () => tutCounts().out > tut.base.out,
    },
    { // 2: watch it fill
      text: 'As a cart passes under sand of its own color, the sand pours in.',
      next: true,
      target() {
        const c = state.carts.find((k) => (k.state === 'track' || k.state === 'queued') && !k.done);
        if (!c) return null;
        if (c.state === 'queued') return { x: L.trackX0 + 20, y: L.trackY, w: 40, h: L.laneH + 8 };
        return { ...cartBox({ ...c, dir: 1 }, L.gt), x: c.x, y: c.y };
      },
      done: () => tut.t > 2.5 && state.collected - tut.base.collected >= 40,
    },
    { // 3: park a cart
      text: 'If a cart\'s color isn\'t at the bottom yet, tap it on the track to park it here.',
      next: true,
      target: () => ({ x: L.W / 2, y: L.sidingY + L.sidingH / 2 - 2, w: state.sidings.length * (L.sidingW + 8) + 4, h: L.sidingH + 4 }),
      done: () => tutCounts().parked > tut.base.parked,
    },
    { // 4: fast-forward
      text: 'Press and hold any empty spot to speed things up. Let go to slow down.',
      next: true,
      target: () => null,
      done: () => tut.held > 0.8,
    },
    { // 5: wrap up
      text: 'That\'s it! Fill every cart to finish the picture.',
      next: true, last: true,
      target: () => null,
      done: () => false,
    },
  ];

  // Each step waits for something new since it began (so a replay mid-game works).
  function tutCounts() {
    let out = 0, parked = 0;
    for (const c of state.carts) {
      if (c.state !== 'yard' && c.state !== 'bump') out++;
      if (c.state === 'siding' || c.state === 'toSiding') parked++;
    }
    return { out, parked, collected: state.collected };
  }
  function startTutorial() {
    tut.step = 0; tut.t = 0; tut.pick = null; tut.held = 0; tut.base = tutCounts();
    showCoach();
  }
  function maybeStartTutorial() {
    if (store.get('sandfall.tutorialDone', false) || tut.step >= 0 || state.complete) return;
    const fresh = state.scene === 0 && !inProgress() && store.get('sandfall.completed', []).length === 0;
    if (fresh) startTutorial();
  }
  function endTutorial(markDone = true) {
    if (tut.step < 0) return;
    tut.step = -1;
    coachEl.hidden = true;
    if (markDone) store.set('sandfall.tutorialDone', true);
  }
  function showCoach() {
    const st = TUTORIAL[tut.step];
    $('coachStep').textContent = `${tut.step + 1} OF ${TUTORIAL.length}`;
    let text = st.text;
    if (st.last && !state.symbols) text += ' Tip: turn on Color symbols in Settings if some colors are hard to tell apart.';
    $('coachText').textContent = text;
    $('coachNext').hidden = !st.next;
    $('coachNext').textContent = st.last ? 'START PLAYING' : 'NEXT';
    coachEl.hidden = false;
  }
  function advanceTutorial() {
    if (tut.step < 0) return;
    if (TUTORIAL[tut.step].last) { endTutorial(); return; }
    tut.step++; tut.t = 0; tut.held = 0; tut.base = tutCounts();
    showCoach();
  }
  $('coachNext').addEventListener('click', advanceTutorial);
  $('coachSkip').addEventListener('click', () => endTutorial());

  // Called every frame: move on when the step is done, keep the bubble by its target.
  function updateTutorial(dt) {
    if (tut.step < 0) return;
    tut.t += dt;
    if (state.fastTarget > 1) tut.held += dt; else tut.held = 0;
    const st = TUTORIAL[tut.step];
    if (st.done()) { advanceTutorial(); return; }
    tut.target = st.target();
    placeCoach(tut.target);
  }
  function placeCoach(t) {
    const s = L.scale, sw = stage.clientWidth, sh = stage.clientHeight;
    const bw = coachEl.offsetWidth, bh = coachEl.offsetHeight;
    let left, top, cls;
    if (!t) { // no target: float over the middle of the yard
      left = (sw - bw) / 2; top = (L.yardY + L.yardH * 0.35) * s - bh / 2; cls = 'center';
    } else {
      const cx = t.x * s, topEdge = (t.y - t.h / 2) * s, botEdge = (t.y + t.h / 2) * s;
      if (botEdge + 14 + bh < sh - 8 && t.y < L.H * 0.62) { top = botEdge + 14; cls = 'below'; }
      else { top = topEdge - 14 - bh; cls = 'above'; }
      left = clamp(cx - bw / 2, 8, sw - bw - 8);
      coachEl.style.setProperty('--caret', `${clamp(cx - left, 18, bw - 18)}px`);
    }
    top = clamp(top, 4, sh - bh - 4);
    if (coachEl.dataset.cls !== cls) { coachEl.classList.remove('above', 'below', 'center'); coachEl.classList.add(cls); coachEl.dataset.cls = cls; }
    const l = `${Math.round(left)}px`, tp = `${Math.round(top)}px`;
    if (coachEl.style.left !== l) coachEl.style.left = l;
    if (coachEl.style.top !== tp) coachEl.style.top = tp;
  }
  // A soft pulsing outline around whatever the current step points at.
  function drawCoachHighlight() {
    if (state.paused) return;
    if (tut.step >= 0 && tut.target) drawHighlightBox(tut.target);
    if (hint.cart && performance.now() < hint.until) {
      const b = hintBox();
      if (b) drawHighlightBox(b);
    }
  }
  function drawHighlightBox(t) {
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 260);
    ctx.save();
    ctx.strokeStyle = T === THEMES.dark ? 'rgba(255,240,215,0.9)' : 'rgba(60,58,54,0.85)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.lineDashOffset = -performance.now() / 60;
    const pad = 4 + pulse * 3;
    roundRect(t.x - t.w / 2 - pad, t.y - t.h / 2 - pad, t.w + pad * 2, t.h + pad * 2, 12);
    ctx.stroke();
    ctx.restore();
  }

  // ---------- Hint button ----------
  // Points at one useful move for a few seconds, then cools down briefly.
  const HINT_SHOW = 4500, HINT_COOLDOWN = 6000;
  const hint = { cart: null, kind: '', until: 0 };
  const hintBtn = $('hintBtn');
  // How many grains of each color sit along the bottom edge: a cart can only
  // collect its color where it touches the bottom, so a color with just a
  // grain or two showing fills a cart at a trickle.
  const PLENTY = 6;
  function bottomCounts() {
    const n = new Array(6).fill(0);
    for (let k = 0; k < COLS; k++) { const v = state.grid[BOTTOM + k]; if (v) n[gridRole(v)]++; }
    return n;
  }
  function findHint() {
    const room = trackCount() < TRACK_CAP;
    const exp = bottomCounts();
    const onTrack = state.carts.filter((c) => c.state === 'track');
    const visible = onTrack.filter((c) => c.ring <= L.ringVisible - 20);
    const free = state.carts.filter((c) => c.state === 'yard' && freeToLeave(c));
    const parked = state.sidings.filter((c) => c && c.state === 'siding');
    const most = (list) => list.reduce((a, c) => (!a || exp[c.role] > exp[a.role] ? c : a), null);
    // The cart the bottom edge is waiting for: the parked or yard cart, free
    // or not, whose color covers the most of the bottom. If it's boxed in,
    // `chain` lists the carts in its way, out to one that is free to leave,
    // and `lanes` the yard cells their paths cross.
    const wanted = most([...state.carts.filter((c) => c.state === 'yard'), ...parked]);
    const plenty = !!wanted && exp[wanted.role] >= PLENTY * 3;
    const chain = [], lanes = new Set();
    if (plenty && wanted.state === 'yard') {
      for (let k = wanted; k && chain.length < 40;) {
        const [dx, dy] = DIRS[k.dir];
        let next = null;
        for (let x = k.hx + dx, y = k.hy + dy; x >= 0 && y >= 0 && x < state.yardW && y < state.yardH; x += dx, y += dy) {
          lanes.add(y * state.yardW + x);
          const o = state.yard[y * state.yardW + x];
          if (o && !next) next = o;
        }
        if (!next) break;
        chain.push(next);
        k = next;
      }
    }
    const inTheWay = (c) => c.cells.some(([x, y]) => lanes.has(y * state.yardW + x));
    // 1) the track is full and nothing on it can collect: park one (not one
    //    that would go home into the wanted cart's way)
    if (!room && !onTrack.some((c) => c.reserved < c.cap && roleExposed(c.role))) {
      const ok = (k) => state.sidings.includes(null) || !inTheWay(k);
      const c = visible.find((k) => !roleExposed(k.role) && ok(k)) || visible.find(ok) || visible[0];
      if (c) return { cart: c, kind: 'track', text: 'THE TRACK IS JAMMED · TAP THIS CART TO PARK IT' };
    }
    // 1b) the track is full of carts that are barely filling, while the wanted
    //     cart's color covers the bottom: park the slowest to make room. With
    //     the sidings full a parked cart goes home to the yard, so don't pick
    //     one whose home is in the wanted cart's way.
    if (!room && visible.length && plenty) {
      const full = !state.sidings.includes(null);
      const pool = full && visible.some((c) => !inTheWay(c)) ? visible.filter((c) => !inTheWay(c)) : visible;
      const slow = pool.reduce((a, c) => (exp[c.role] < exp[a.role] ? c : a));
      if (exp[slow.role] * 4 < exp[wanted.role]) {
        return { cart: slow, kind: 'track', text: 'THIS CART IS BARELY FILLING · TAP IT TO MAKE ROOM' };
      }
    }
    if (room && plenty) {
      if (wanted.state === 'siding') return { cart: wanted, kind: 'siding', text: 'ITS COLOR IS AT THE BOTTOM NOW · TAP TO SEND IT OUT' };
      if (!chain.length) return { cart: wanted, kind: 'yard', text: 'THIS CART\'S COLOR IS AT THE BOTTOM · TAP IT' };
      return { cart: chain[chain.length - 1], kind: 'yard', text: 'THIS CART IS IN THE WAY · TAP IT TO CLEAR A PATH' };
    }
    if (room) {
      // 2) whichever waiting cart has the most of its color at the bottom:
      //    a parked one goes back out, a free yard one rolls out
      const best = most([...parked.filter((c) => exp[c.role] >= PLENTY), ...free.filter((c) => roleExposed(c.role))]);
      if (best && best.state === 'siding') return { cart: best, kind: 'siding', text: 'ITS COLOR IS AT THE BOTTOM NOW · TAP TO SEND IT OUT' };
      if (best) return { cart: best, kind: 'yard', text: 'THIS CART\'S COLOR IS AT THE BOTTOM · TAP IT' };
      // 3) only a trickle of a parked cart's color shows, and nothing else can go
      const trickle = parked.find((c) => roleExposed(c.role));
      if (trickle && !free.length) return { cart: trickle, kind: 'siding', text: 'ITS COLOR IS AT THE BOTTOM NOW · TAP TO SEND IT OUT' };
      if (free.length) return { cart: free[0], kind: 'yard', text: 'NOTHING FREE MATCHES YET · THIS ONE CAN GET THINGS MOVING' };
    }
    // 4) things are working: suggest speeding up
    return { cart: null, kind: '', text: 'ALL GOOD · HOLD AN EMPTY SPOT TO SPEED THINGS UP' };
  }
  function hintBox() {
    const c = hint.cart;
    if (!c) return null;
    if (hint.kind === 'yard' && c.state === 'yard') { const [x, y] = yardCenter(c); return { ...cartBox(c, L.g), x, y }; }
    if (hint.kind === 'track' && c.state === 'track') return { ...cartBox({ ...c, dir: 1 }, L.gt), x: c.x, y: c.y };
    if (hint.kind === 'siding' && c.state === 'siding') { const [x, y] = sidingCenter(c.siding); return { x, y, w: L.sidingW + 4, h: L.sidingH }; }
    hint.until = 0; // the player already made the move
    return null;
  }
  hintBtn.addEventListener('click', () => {
    if (state.complete) return;
    const h = findHint();
    hint.cart = h.cart; hint.kind = h.kind; hint.until = performance.now() + HINT_SHOW;
    flashHint(h.text);
    hintBtn.classList.add('cooling');
    setTimeout(() => hintBtn.classList.remove('cooling'), HINT_COOLDOWN);
  });

  // ---------- Main menu & pause ----------
  // One menu serves as the title screen at launch and the pause screen
  // during play. While it's open the game is paused (still drawn, not run).
  const menuEl = $('menu');
  const panes = { main: $('menuMain'), scenes: $('menuScenes'), settings: $('menuSettings'), games: $('menuGames'), confirm: $('menuConfirm') };
  let menuMode = 'title';   // 'title' | 'pause'
  let confirmAction = null;

  const sceneName = sceneTitle;
  const inProgress = () => state.collected > 0 || state.carts.some((c) => c.state !== 'yard');

  function showPane(name) {
    for (const [k, el] of Object.entries(panes)) el.hidden = k !== name;
  }
  function openMenu(mode) {
    if (!menuEl.hidden) return;
    menuMode = mode;
    state.paused = true;
    state.fastTarget = 1;
    saveNow();
    refreshMain();
    showPane('main');
    menuEl.hidden = false;
  }
  function closeMenu() {
    menuEl.hidden = true;
    state.paused = false;
    initAudio();
  }
  function refreshMain() {
    const pct = Math.floor((state.collected / state.total) * 100);
    const started = inProgress() || state.scene > 0 || store.get('sandfall.completed', []).length > 0;
    $('mContinueLabel').textContent = menuMode === 'pause' ? 'RESUME' : started ? 'CONTINUE' : 'PLAY';
    $('mContinueSub').textContent = `Scene ${state.scene + 1} · ${sceneName(state.scene)}${pct > 0 ? ` · ${pct}%` : ''}`;
    $('mRestart').hidden = !(menuMode === 'pause' && inProgress());
    $('mNew').hidden = !started;
    $('menuTag').textContent = menuMode === 'pause' ? 'PAUSED' : 'A CALM SAND-SORTING PUZZLE';
  }
  function askConfirm(title, text, yesLabel, action) {
    $('confirmTitle').textContent = title;
    $('confirmText').textContent = text;
    $('confirmYes').textContent = yesLabel;
    confirmAction = action;
    showPane('confirm');
  }
  function goToScene(i) {
    if (i !== state.scene) {
      saveNow();                 // keep your place in the scene you're leaving
      startScene(i, true);
    }
    closeMenu();
  }

  // ---------- Scene gallery ----------
  // Thumbnails are drawn from each scene's seed on demand (and kept for the
  // session), so finished pictures cost no storage and always match the game.
  const thumbCache = new Map();
  function sceneThumb(index) {
    if (thumbCache.has(index)) return thumbCache.get(index);
    const { pal, values } = buildPicture(index);
    const rgb = paletteRGB32(pal);
    const c = document.createElement('canvas');
    c.width = COLS; c.height = ROWS;
    const cx = c.getContext('2d');
    const img = cx.createImageData(COLS, ROWS);
    const px = new Uint32Array(img.data.buffer);
    for (let i = 0; i < values.length; i++) px[i] = rgb[values[i] - 1];
    cx.putImageData(img, 0, 0);
    const url = c.toDataURL();
    thumbCache.set(index, url);
    return url;
  }
  const LOCK_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';

  function buildSceneList() {
    const list = $('sceneList');
    list.innerHTML = '';
    const done = new Set(store.get('sandfall.completed', []));
    const unlocked = Math.max(store.get('sandfall.unlocked', 0), state.scene, ...[...done].map((d) => d + 1));
    $('galleryCount').textContent = done.size
      ? `${done.size} ${done.size === 1 ? 'PICTURE' : 'PICTURES'} FINISHED`
      : 'FINISH A SCENE TO START YOUR COLLECTION';
    for (let i = 0; i <= unlocked + 1; i++) {
      const locked = i > unlocked;
      const isDone = done.has(i), current = i === state.scene;
      const f = current ? state.collected / state.total : savedProgress(i);
      let status;
      if (locked) status = 'LOCKED';
      else if (current) status = `PLAYING${f > 0 ? ` · ${Math.floor(f * 100)}%` : ''}`;
      else if (f > 0) status = `${Math.floor(f * 100)}%`;
      else if (isDone) status = 'FINISHED · PLAY AGAIN';
      else status = 'NEW';

      const b = document.createElement('button');
      b.className = 'tile' + (isDone ? ' done' : '') + (current ? ' current' : '') + (locked ? ' locked' : '');
      b.setAttribute('aria-label', `Scene ${i + 1}, ${sceneName(i)}, ${status.toLowerCase()}`);
      b.innerHTML = `
        <span class="tile-img">
          <img alt="" class="loading" data-scene="${i}" />
          ${isDone ? '<span class="tile-badge" aria-hidden="true">✓</span>' : ''}
          ${locked ? `<span class="tile-lock">${LOCK_SVG}</span>` : ''}
          ${!locked && f > 0 ? `<span class="tile-bar"><i style="width:${Math.max(3, f * 100)}%"></i></span>` : ''}
        </span>
        <span class="tile-name"><b>${i + 1}</b> ${sceneName(i)}</span>
        <span class="tile-status">${status}</span>`;
      b.addEventListener('click', () => {
        if (!locked) { goToScene(i); return; }
        $('galleryCount').textContent = `FINISH SCENE ${i} TO UNLOCK THIS ONE`;
        b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake');
      });
      list.appendChild(b);
    }
    const cur = list.querySelector('.current');
    if (cur) requestAnimationFrame(() => cur.scrollIntoView({ block: 'nearest' }));
    // Draw the pictures one at a time after the gallery is showing.
    const imgs = [...list.querySelectorAll('img[data-scene]')];
    const fill = () => {
      const img = imgs.shift();
      if (!img || panes.scenes.hidden) return;
      img.src = sceneThumb(+img.dataset.scene);
      img.classList.remove('loading');
      setTimeout(fill, 0);
    };
    setTimeout(fill, 30);
  }

  function refreshSettings() {
    for (const b of $('segSymbols').children) b.classList.toggle('on', b.dataset.v === (state.symbols ? 'on' : 'off'));
    for (const b of $('segSound').children) b.classList.toggle('on', b.dataset.v === (audio.muted ? 'off' : 'on'));
    for (const b of $('segAmbient').children) b.classList.toggle('on', b.dataset.v === (audio.ambient ? 'on' : 'off'));
    for (const b of $('segTheme').children) b.classList.toggle('on', b.dataset.v === themePref);
  }
  $('segSound').addEventListener('click', (e) => {
    const v = e.target.dataset && e.target.dataset.v;
    if (v) { setMuted(v === 'off'); refreshSettings(); }
  });
  $('segAmbient').addEventListener('click', (e) => {
    const v = e.target.dataset && e.target.dataset.v;
    if (v) { setAmbient(v === 'on'); refreshSettings(); }
  });
  $('segSymbols').addEventListener('click', (e) => {
    const v = e.target.dataset && e.target.dataset.v;
    if (v) { state.symbols = v === 'on'; store.set('sandfall.symbols', state.symbols); refreshSettings(); }
  });
  $('segTheme').addEventListener('click', (e) => {
    const v = e.target.dataset && e.target.dataset.v;
    if (v) { setThemePref(v); refreshSettings(); }
  });

  $('pauseBtn').addEventListener('click', () => openMenu('pause'));
  $('mContinue').addEventListener('click', () => { closeMenu(); maybeStartTutorial(); });
  $('mTutorial').addEventListener('click', () => { closeMenu(); startTutorial(); });
  $('mRestart').addEventListener('click', () =>
    askConfirm('Restart this scene?', 'Your progress in this scene will be lost.', 'RESTART', () => {
      clearSave();
      startScene(state.scene);
      closeMenu();
    }));
  $('mNew').addEventListener('click', () =>
    askConfirm('Start a new game?', 'This clears all your saved progress and starts again from Scene 1.', 'START OVER', () => {
      for (let i = 0; i < 500; i++) clearSave(i);
      store.remove('sandfall.completed');
      store.remove('sandfall.unlocked');
      startScene(0);
      closeMenu();
    }));
  $('mScenes').addEventListener('click', () => { buildSceneList(); showPane('scenes'); });
  $('mSettings').addEventListener('click', () => { refreshSettings(); showPane('settings'); });
  $('mGames').addEventListener('click', () => showPane('games'));
  $('confirmYes').addEventListener('click', () => { const a = confirmAction; confirmAction = null; if (a) a(); });
  menuEl.addEventListener('click', (e) => { if (e.target.closest('[data-back]')) { refreshMain(); showPane('main'); } });

  // Esc pauses and resumes on a keyboard.
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (menuEl.hidden) openMenu('pause');
    else if (!panes.main.hidden) closeMenu();
    else { refreshMain(); showPane('main'); }
  });

  // ---------- Boot ----------
  new ResizeObserver(() => layout()).observe(stage);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
  migrateOldSave();
  startScene(store.get('sandfall.scene', 0), true);
  openMenu('title');

  // Autosave every few seconds while something is changing, and whenever the
  // app is hidden or closed (switching apps, locking the phone, closing the tab).
  setInterval(() => { if (saveSignature() !== lastSaveSig) saveNow(); }, 3000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    saveNow();
    if (audio.ctx && audio.ctx.state === 'running') audio.ctx.suspend(); // silent in the background; the next tap resumes it
    if (!state.complete) openMenu('pause'); // come back to a paused game, not one that ran without you
  });
  window.addEventListener('pagehide', saveNow);

  let last = performance.now();
  function frame(now) {
    const real = Math.min(0.05, (now - last) / 1000);
    last = now;
    state.timeScale += (state.fastTarget - state.timeScale) * Math.min(1, real * 6); // smooth ramp
    const dt = real * api.speed * state.timeScale;
    if (state.paused) updateAudio(0, real); // let the pouring sound fade out
    else { step(dt); updateTutorial(real); }
    draw();
    requestAnimationFrame(frame);
  }
  const api = { state, tut, hint, findHint, startTutorial, layout: L, thumb: (i) => sceneThumb(i), title: (i) => sceneTitle(i), startScene, step, difficulty, speed: 1, tapYard, tapTrack, tapSiding, trackCount, openMenu, closeMenu };
  window.sandfall = api;
  requestAnimationFrame(frame);
})();
