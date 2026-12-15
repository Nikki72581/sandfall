/* Sandfall: the scenes.
 *
 * Everything that decides what a scene is: the six landscapes, their palettes,
 * the difficulty curve, which carts exist and how they are packed in the yard.
 * Nothing here touches the page, so the tests load this file on its own.
 *
 * A scene is described by a small "spec" (see journeySpec, dailySpec and
 * practiceSpec at the end). The same spec always builds the same scene.
 */
(() => {
  'use strict';

  // ---------- Tuning ----------
  const COLS = 180, ROWS = 120;        // picture size in grains
  const CART_TARGETS = [990, 1620];    // small and large cart capacity
  const YARD_COLS = 6, YARD_ROWS = 7;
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
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const roleOf = (v) => (v / SHADES) | 0;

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
  // difficultyAt(d) is the curve itself: 0 is gentlest, 1 is full strength, and a
  // little over 1 is still fine (Practice Extreme uses that).
  const difficulty = (index) => difficultyAt(Math.min(1, index / RAMP_SCENES));
  function difficultyAt(d) {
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
    const [cols, minRows] = diff.yard || [YARD_COLS, YARD_ROWS];
    for (let rows = minRows; rows < minRows + 8; rows++) {
      for (let attempt = 0; attempt < (diff.tries || 40); attempt++) {
        const res = tryPlace(seq, rng, cols, rows, diff);
        if (res) return { carts: res, cols, rows };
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
  // ---------- Which scene to play ----------
  // Journey: the numbered scenes. The seed, landscape, palette and difficulty
  // follow from the number alone, so scene 12 is scene 12 for everyone, always.
  function journeySpec(i) {
    return { seed: 2024 + i * 7919, comp: compositionOf(i), pal: paletteOf(i), diff: difficulty(i), title: sceneTitle(i) };
  }

  // Daily and Practice pair landscapes with palettes the same way the first 36
  // Journey scenes do, so they only use combinations that are known to look good.
  const COUNT = COMPOSITION_NAMES.length;
  const pairSpec = (n) => {
    const k = ((n % (COUNT * COUNT)) + COUNT * COUNT) % (COUNT * COUNT);
    return { comp: compositionOf(k), pal: paletteOf(k) };
  };

  // Daily: one scene per UTC date, at medium-full strength.
  const DAILY_LEVEL = 0.8, DAILY_YARD = [7, 7];
  // Outside Journey, busier scenes get a wider yard instead of a taller one, so
  // the carts stay big enough to tap.
  const steady = (level, yard) => ({ ...difficultyAt(level), yard, tries: 12 });
  function dailySpec(date) {
    const day = Math.round(Date.parse(`${date}T00:00:00Z`) / 864e5);
    const pair = pairSpec(day * 7);
    return { seed: 910007 + day * 104729, ...pair, diff: steady(DAILY_LEVEL, DAILY_YARD), title: COMPOSITION_NAMES[pair.comp] };
  }

  // Practice: five steady tiers, each a fixed spot on the difficulty curve.
  // Extreme goes past full strength: smaller carts (so more of them) and an
  // even tighter yard.
  const TIERS = {
    easy:    { name: 'Easy',    level: 0.1, yard: [6, 7] },
    medium:  { name: 'Medium',  level: 0.42, yard: [6, 7] },
    hard:    { name: 'Hard',    level: 0.75, yard: [7, 7] },
    expert:  { name: 'Expert',  level: 1, yard: [8, 7] },
    extreme: { name: 'Extreme', level: 1.3, yard: [8, 9] },
  };
  const TIER_IDS = Object.keys(TIERS);
  function practiceSpec(tier, n) { // n counts from 1
    const t = Math.max(0, TIER_IDS.indexOf(tier));
    const pair = pairSpec(n - 1 + t * 7);
    return { seed: 5000011 + t * 1300021 + n * 15485, ...pair, diff: steady(TIERS[TIER_IDS[t]].level, TIERS[TIER_IDS[t]].yard), title: COMPOSITION_NAMES[pair.comp] };
  }

  // ---------- Building a scene ----------
  // The finished picture, grain by grain (role * SHADES + shade + 1), plus the
  // random stream that goes on to plan its carts. Used by the game and by the
  // gallery thumbnails, so both always show the same picture.
  function buildPicture(spec) {
    const { seed, pal, diff } = spec;
    const { grid, tone, sun } = generatePicture(seed, spec.comp);
    const rng = mulberry32(seed ^ 0x5bd1e995);
    const roles = mergeRoles(grid, pal.colors, diff.colors);
    const values = new Uint8Array(COLS * ROWS);
    for (let i = 0; i < COLS * ROWS; i++) {
      const shade = clamp(Math.round(tone[i] * (SHADES - 1) + (rng() - 0.5) * 2.6), 0, SHADES - 1);
      values[i] = roles[grid[i]] * SHADES + shade + 1;
    }
    return { pal, sun, values, rng, diff };
  }
  // The picture and its yard full of carts.
  function buildLevel(spec) {
    const { pal, sun, values, rng, diff } = buildPicture(spec);
    const columns = []; // the planner reasons about columns, bottom grain first
    for (let c = 0; c < COLS; c++) {
      const col = [];
      for (let r = ROWS - 1; r >= 0; r--) col.push(values[r * COLS + c] - 1);
      columns.push(col);
    }
    const seq = planCarts(columns, rng, diff.targets);
    const { carts, cols, rows } = placeCarts(seq, rng, diff);
    for (const c of carts) c.intro = 0.1 + (c.hy + c.hx * 0.6) * 0.045 + rng() * 0.06; // staggered drop-in
    return { pal, sun, values, diff, carts, cols, rows };
  }

  globalThis.SandScenes = {
    COLS, ROWS, SHADE_STEPS, SHADES, DIRS, PALETTES, TIERS, TIER_IDS,
    mulberry32, mixRGB, mix, luminance, lerp, clamp,
    difficulty, difficultyAt, sceneTitle, journeySpec, dailySpec, practiceSpec, buildPicture, buildLevel,
  };
})();
