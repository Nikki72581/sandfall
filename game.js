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
  const COLS = 120, ROWS = 80;         // picture size in grains
  const TRACK_CAP = 5;                 // carts on the track at once
  const LAP_SECONDS = 6.5;             // time to cross the visible track
  const PULL_RATE = 170;               // grains/sec while under matching sand
  const FALL_SPEED = 34;               // cells/sec while a column settles
  const CART_TARGETS = [440, 720];     // small and large cart capacity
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
      ['Sage', '#cfe2d7'], ['Gold', '#eba65d'], ['Rust', '#d16942']] },
    { name: 'Desert Dusk', colors: [
      ['Blush', '#f3d6c9'], ['Lilac', '#a497c0'], ['Plum', '#4d3d60'],
      ['Mist', '#e8e2f0'], ['Dune', '#e7b47a'], ['Clay', '#bf634c']] },
    { name: 'Coastal Morning', colors: [
      ['Foam', '#e8efe9'], ['Slate', '#87a0b3'], ['Moss', '#4d6a49'],
      ['Sea', '#a6d0d2'], ['Straw', '#e5cc8c'], ['Coral', '#df8768']] },
    { name: 'Autumn Orchard', colors: [
      ['Cream', '#f6e7d0'], ['Heather', '#b88a7c'], ['Bark', '#5b3a33'],
      ['Frost', '#d4e3df'], ['Amber', '#e2a33f'], ['Maple', '#b4452e']] },
    { name: 'Northern Night', colors: [
      ['Night', '#2e3a58'], ['Dusk', '#7486ad'], ['Spruce', '#24433f'],
      ['Ice', '#cde4ea'], ['Moon', '#efdca4'], ['Berry', '#9a4f6e']] },
    { name: 'Lavender Fields', colors: [
      ['Haze', '#f2ecf4'], ['Iris', '#6f79a8'], ['Olive', '#56603a'],
      ['Brook', '#b5d3df'], ['Lavender', '#c3a7e0'], ['Poppy', '#d8604f']] },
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
  function generatePicture(seed) {
    const rng = mulberry32(seed);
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

  // ---------- Level planning ----------
  // Simulate draining the picture from the bottom to decide which carts exist
  // (color + capacity) in an order that is always playable.
  function planCarts(columns, rng) {
    const cols = columns.map((c) => c.slice());
    let left = cols.reduce((a, c) => a + c.length, 0);
    const seq = [];
    const minCart = CART_TARGETS[0] * 0.36, maxCart = CART_TARGETS[1] * 1.22;
    while (left > 0) {
      const exp = new Array(6).fill(0);
      for (const col of cols) if (col.length) exp[roleOf(col[0])]++;
      const role = weighted(rng, exp.map((e) => e * e));
      const target = CART_TARGETS[rng() < 0.5 ? 0 : 1];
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
    const big = (CART_TARGETS[0] + CART_TARGETS[1]) / 2;
    for (const s of seq) s.len = s.cap > big ? 3 : 2;
    return seq;
  }

  // Place carts so the planned order can always be released:
  // each newly placed cart's exit path is clear of carts placed before it,
  // and we place in reverse order of release.
  function placeCarts(seq, rng) {
    for (let rows = YARD_ROWS; rows < YARD_ROWS + 8; rows++) {
      for (let attempt = 0; attempt < 40; attempt++) {
        const res = tryPlace(seq, rng, YARD_COLS, rows);
        if (res) return { carts: res, cols: YARD_COLS, rows };
      }
    }
    throw new Error('Could not place carts');
  }
  function tryPlace(seq, rng, W, H) {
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
            const score = blocks * 2.2 + near + rng() * 2.5;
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

  // ---------- State ----------
  const state = {
    scene: 0, palette: null, shades: [], rgb32: null, hex: [], dark: [], tint: [], labels: [],
    columns: [], offsets: new Float32Array(COLS), sun: { x: 0.8, y: 0.15 },
    carts: [], yard: null, yardW: 0, yardH: 0, hover: null,
    sidings: [], ringPhase: 0,
    particles: [], fx: [], total: 0, collected: 0, cartsFilled: 0,
    complete: false, lastPct: -1, flow: 0, time: 0,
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

  function renderColumn(c) {
    const col = state.columns[c], rgb = state.rgb32;
    for (let r = 0; r < ROWS; r++) {
      const i = ROWS - 1 - r;
      picPx[r * COLS + c] = i < col.length ? rgb[col[i]] : 0;
    }
    picDirty = true;
  }

  function startScene(index) {
    state.scene = index;
    store.set('sandfall.scene', index);
    const pal = PALETTES[index % PALETTES.length];
    state.palette = pal;
    const seed = 2024 + index * 7919;
    const { grid, tone, sun } = generatePicture(seed);
    state.sun = sun;
    const rng = mulberry32(seed ^ 0x5bd1e995);

    state.shades = [];
    state.rgb32 = new Uint32Array(pal.colors.length * SHADES);
    pal.colors.forEach(([, hex], ri) => SHADE_STEPS.forEach((a, si) => {
      const [r, g, b] = mixRGB(hex, a);
      state.shades.push(`rgb(${r},${g},${b})`);
      state.rgb32[ri * SHADES + si] = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
    }));
    state.hex = pal.colors.map((c) => c[1]);
    state.labels = pal.colors.map((c) => c[0]);
    state.dark = pal.colors.map(([, h]) => mix(h, luminance(h) > 0.75 ? -0.32 : -0.22));
    state.tint = pal.colors.map(([, h]) => mix(h, luminance(h) > 0.75 ? 0.35 : 0.72));

    state.columns = [];
    for (let c = 0; c < COLS; c++) {
      const col = [];
      for (let r = ROWS - 1; r >= 0; r--) {
        const i = r * COLS + c;
        const shade = clamp(Math.round(tone[i] * (SHADES - 1) + (rng() - 0.5) * 2.6), 0, SHADES - 1);
        col.push(grid[i] * SHADES + shade);
      }
      state.columns.push(col);
    }
    state.offsets.fill(0);
    for (let c = 0; c < COLS; c++) renderColumn(c);
    picCtx.putImageData(picImg, 0, 0);
    picDirty = false;
    const gctx = ghost.getContext('2d');
    gctx.clearRect(0, 0, COLS, ROWS);
    gctx.drawImage(pic, 0, 0);
    state.thumb = ghost.toDataURL();

    const seq = planCarts(state.columns, rng);
    const { carts, cols, rows } = placeCarts(seq, rng);
    state.yardW = cols; state.yardH = rows;
    state.yard = new Array(cols * rows).fill(null);
    state.carts = carts.map((c, i) => ({
      id: i, role: c.role, cap: c.cap, len: c.len,
      hx: c.hx, hy: c.hy, dir: c.dir, cells: c.cells,
      filled: 0, reserved: 0, acc: 0, settle: 0,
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

    $('sceneName').textContent = `SCENE ${index + 1} · ${pal.name.toUpperCase()}`;
    barFill.style.background = `linear-gradient(90deg, ${state.hex[1]}, ${state.hex[4]}, ${state.hex[5]})`;
    doneEl.hidden = true;
    layout();
    updateProgress();
  }

  // ---------- Layout ----------
  function layout() {
    const W = stage.clientWidth, H = stage.clientHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    L.W = W; L.H = H; L.dpr = dpr;

    const sidingH = 70;
    // Picture gets up to ~38% of the height, limited by width. Grain size is
    // snapped to whole device pixels so the sand stays crisp.
    const raw = Math.min((W - 24) / COLS, (H * 0.38) / ROWS);
    const cell = Math.max(1 / dpr, Math.floor(raw * dpr) / dpr);
    L.cell = cell;
    L.picW = cell * COLS; L.picH = cell * ROWS;
    L.frameX = Math.round((W - L.picW - 12) / 2); L.frameY = 2;
    L.frameW = L.picW + 12; L.frameH = L.picH + 12;
    L.picX = L.frameX + 6; L.picY = L.frameY + 6;

    // Track
    L.trackY = L.frameY + L.frameH + 30;              // where cart wheels sit
    L.trackX0 = L.frameX - 2; L.trackX1 = L.frameX + L.frameW + 2;
    L.trackLen = L.trackX1 - L.trackX0;
    L.ringVisible = L.trackLen + 60;                  // includes tunnel overlap
    L.ringLen = L.ringVisible * 1.25;
    L.gap = L.ringLen / (TRACK_CAP + 0.4);
    L.pillY = L.trackY + 20;

    // Yard
    const yardTop = L.pillY + 26;
    const yardBottom = H - sidingH - 10;
    const g = Math.max(18, Math.floor(Math.min((W - 40) / state.yardW, (yardBottom - yardTop - 16) / state.yardH, 50)));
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
    const w = Math.min(66, (L.W - 20 - (n - 1) * 8) / n);
    const total = n * w + (n - 1) * 8;
    L.sidingW = w;
    L.sidingX = (L.W - total) / 2;
  }
  const sidingCenter = (i) => [L.sidingX + i * (L.sidingW + 8) + L.sidingW / 2, L.sidingY + L.sidingH - 22];
  const entrance = () => [L.trackX0 - 6, L.trackY];

  // Size of a cart drawn side-on (on the track, sidings, or in flight).
  const sideW = (c) => (c.len === 3 ? 42 : 32);
  const SIDE_H = 20;

  function yardCenter(c, extra = 0) {
    const [dx, dy] = DIRS[c.dir];
    const mx = c.hx - dx * (c.len - 1) / 2 + dx * extra;
    const my = c.hy - dy * (c.len - 1) / 2 + dy * extra;
    return [L.yardX + (mx + 0.5) * L.g, L.yardY + (my + 0.5) * L.g];
  }

  // ---------- Input ----------
  function pointerPos(e) {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  // What is under a point: a parked cart, a cart on the track, or a yard cart.
  function hitTest(x, y) {
    for (let i = 0; i < state.sidings.length; i++) {
      const c = state.sidings[i];
      const [sx, sy] = sidingCenter(i);
      if (c && Math.abs(x - sx) < L.sidingW / 2 && Math.abs(y - (sy - 6)) < 30) return { kind: 'siding', c };
    }
    for (const c of state.carts) {
      if (c.state !== 'track' || c.ring > L.ringVisible) continue;
      if (Math.abs(x - c.x) < sideW(c) / 2 + 6 && y > c.y - SIDE_H - 10 && y < c.y + 12) return { kind: 'track', c };
    }
    const gx = Math.floor((x - L.yardX) / L.g), gy = Math.floor((y - L.yardY) / L.g);
    if (gx >= 0 && gy >= 0 && gx < state.yardW && gy < state.yardH) {
      const c = state.yard[gy * state.yardW + gx];
      if (c && c.state === 'yard') return { kind: 'yard', c };
    }
    return null;
  }

  canvas.addEventListener('pointerdown', (e) => {
    initAudio();
    if (state.complete) return;
    const hit = hitTest(...pointerPos(e));
    if (!hit) return;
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
    return state.carts.filter((c) => ['exiting', 'flying', 'queued', 'track'].includes(c.state)
      && !(c.state === 'flying' && c.anim.to === 'siding')).length;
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
      tick(220, 0.03);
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
    c.state = 'exiting';
    c.anim = { u: 0, v: 4, end: steps + c.len / 2 + 0.9 };
    tick(520, 0.025);
  }

  function tapTrack(c) {
    const i = state.sidings.indexOf(null);
    if (i < 0) { flashHint('ALL SIDINGS ARE IN USE'); return; }
    state.sidings[i] = c;
    c.siding = i;
    const [tx, ty] = sidingCenter(i);
    flyTo(c, tx, ty, 'siding');
  }

  function tapSiding(c) {
    if (c.state !== 'siding') return;
    if (trackCount() >= TRACK_CAP) { flashHint('THE TRACK IS FULL'); return; }
    state.sidings[c.siding] = null;
    c.siding = -1;
    const [ex, ey] = entrance();
    flyTo(c, ex, ey, 'track');
  }

  function flyTo(c, tx, ty, to) {
    c.anim = { t: 0, dur: 0.5, x0: c.x, y0: c.y, tx, ty, to };
    c.state = 'flying';
  }

  // ---------- Simulation ----------
  const bottomRole = (c) => (state.columns[c].length ? roleOf(state.columns[c][0]) : -1);
  function roleExposed(role) {
    for (let c = 0; c < COLS; c++) if (bottomRole(c) === role) return true;
    return false;
  }

  function step(dt) {
    state.time += dt;
    const { offsets, columns } = state;
    for (let c = 0; c < COLS; c++) if (offsets[c] > 0) offsets[c] = Math.max(0, offsets[c] - FALL_SPEED * dt);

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
          const a = c.anim;
          a.v = Math.min(18, a.v + 60 * dt);
          a.u += a.v * dt;
          const [x, y] = yardCenter(c, a.u);
          c.x = x; c.y = y;
          const out = x < L.yardX - L.g * 0.3 || x > L.yardX + L.yardW + L.g * 0.3 ||
                      y < L.yardY - L.g * 0.3 || y > L.yardY + L.yardH + L.g * 0.3;
          if (a.u >= a.end || out) {
            c.y += SIDE_H / 2; // switch to side view, anchored at the wheels
            const [ex, ey] = entrance();
            flyTo(c, ex, ey, 'track');
          }
          break;
        }
        case 'flying': {
          const a = c.anim;
          a.t += dt / a.dur;
          const t = Math.min(1, a.t), e = ease(t);
          c.x = lerp(a.x0, a.tx, e);
          c.y = lerp(a.y0, a.ty, e) - Math.sin(Math.PI * t) * 26;
          if (t >= 1) c.state = a.to === 'siding' ? 'siding' : 'queued';
          if (t >= 1 && c.state === 'siding' && state.sidings[c.siding] !== c) c.state = 'queued';
          break;
        }
        case 'queued': {
          const [ex, ey] = entrance(); c.x = ex; c.y = ey;
          if (entranceFree()) { c.state = 'track'; c.ring = 0; }
          break;
        }
        case 'track': {
          c.ring += speed * dt;
          if (c.ring >= L.ringLen) c.ring -= L.ringLen;
          c.x = L.trackX0 - 30 + c.ring;
          c.y = L.trackY;
          pull(c, dt, columns, offsets);
          break;
        }
        case 'siding': {
          const [sx, sy] = sidingCenter(c.siding); c.x = sx; c.y = sy;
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
      p.t += dt / p.dur;
      const tx = p.cart.x + p.jx, ty = p.cart.y - SIDE_H * 0.75;
      if (p.t >= 1) {
        ps[i] = ps[ps.length - 1]; ps.pop();
        arrivals++;
        const c = p.cart;
        c.filled++;
        c.settle = Math.min(1, c.settle + 0.05);
        state.collected++;
        if (Math.random() < 0.08) {
          state.fx.push({ kind: 'dust', x: tx, y: ty, vx: (Math.random() - 0.5) * 40, vy: -15 - Math.random() * 25,
            g: 60, life: 1, dur: 0.45 + Math.random() * 0.3, size: 0.8 + Math.random(), color: p.color });
        }
        if (c.filled === c.cap) finishCart(c);
        continue;
      }
      p.x = lerp(p.x0, tx, ease(p.t));
      p.y = p.y0 + (ty - p.y0) * p.t * p.t;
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

    if (arrivals) updateProgress();
    updateAudio(arrivals, dt);
    checkStuck(dt);
    setHint();

    if (!state.complete && state.collected >= state.total) {
      state.complete = true;
      celebrate();
      setTimeout(showComplete, 1200);
    }
  }

  function entranceFree() {
    for (const c of state.carts) {
      if (c.state !== 'track') continue;
      const ahead = c.ring, behind = L.ringLen - c.ring;
      if (ahead < L.gap || behind < L.gap) return false;
    }
    return true;
  }

  function pull(c, dt, columns, offsets) {
    if (c.reserved >= c.cap) return;
    const col = Math.floor((c.x - L.picX) / L.cell);
    // Sand pours from the columns directly above the bucket.
    const reach = Math.max(2, Math.round((sideW(c) * 0.36) / L.cell));
    if (col < -reach || col > COLS + reach) { c.acc = 0; return; }
    const open = [];
    for (let k = col - reach; k <= col + reach; k++) {
      if (k >= 0 && k < COLS && offsets[k] < 0.5 && bottomRole(k) === c.role) open.push(k);
    }
    if (!open.length) { c.acc = 0; return; }
    c.acc += PULL_RATE * dt;
    while (c.acc >= 1 && c.reserved < c.cap && open.length) {
      const idx = (Math.random() * open.length) | 0;
      const k = open[idx];
      open.splice(idx, 1);
      const v = columns[k].shift();
      offsets[k] += 1;
      renderColumn(k);
      c.reserved++;
      c.acc -= 1;
      state.particles.push({
        cart: c, t: 0, dur: 0.3 + Math.random() * 0.16,
        x0: L.picX + (k + 0.5) * L.cell, y0: L.picY + L.picH - L.cell * 0.5,
        x: L.picX + (k + 0.5) * L.cell, y: L.picY + L.picH,
        jx: (Math.random() - 0.5) * sideW(c) * 0.55,
        color: state.shades[v], size: Math.max(1.2, L.cell * 0.95),
      });
    }
  }

  function finishCart(c) {
    if (c.siding >= 0 && state.sidings[c.siding] === c) state.sidings[c.siding] = null;
    c.siding = -1;
    c.state = 'leaving';
    c.anim = { t: 0 };
    state.cartsFilled++;
    chime(c.role);
    sparkle(c.x, c.y - SIDE_H * 0.6, c.role, 16);
  }

  function sparkle(x, y, role, n) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4, sp = 40 + Math.random() * 50;
      state.fx.push({ kind: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20, g: 40,
        life: 1, dur: 0.6 + Math.random() * 0.4, size: 2 + Math.random() * 2,
        color: i % 3 ? state.hex[role] : '#fff8e8' });
    }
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
    hintEl.classList.remove('flash');
    const anyOut = state.carts.some((c) => c.state === 'track' || c.state === 'queued');
    const text = anyOut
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
    const { dpr } = L;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, L.W, L.H);
    drawPicture();
    drawTrack();
    drawYard();
    drawSidings();
    // Carts in motion and on the track
    ctx.save();
    ctx.beginPath(); ctx.rect(L.trackX0, 0, L.trackLen, L.H); ctx.clip();
    for (const c of state.carts) if (c.state === 'track') drawSideCart(c, c.x, c.y, 1);
    ctx.restore();
    drawTunnels();
    for (const c of state.carts) {
      if (c.state === 'queued') drawSideCart(c, L.trackX0 + 24, L.trackY + 30, 0.85, 0.75);
      if (c.state === 'flying' || c.state === 'leaving') drawSideCart(c, c.x, c.y, c.alpha);
      if (c.state === 'exiting') drawTopCart(c, c.x, c.y);
    }
    // Falling grains, stretched a little as they speed up
    for (const p of state.particles) {
      ctx.fillStyle = p.color;
      const s = p.size;
      ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s * (1 + p.t * 1.4));
    }
    drawFx();
  }

  function drawPicture() {
    const { dpr, cell } = L;
    // Frame
    ctx.save();
    ctx.shadowColor = 'rgba(90,70,40,0.16)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 9;
    roundRect(L.frameX, L.frameY, L.frameW, L.frameH, 16);
    ctx.fillStyle = '#fffaf3'; ctx.fill();
    ctx.restore();
    roundRect(L.frameX + 0.5, L.frameY + 0.5, L.frameW - 1, L.frameH - 1, 16);
    ctx.strokeStyle = '#e4dacb'; ctx.lineWidth = 1; ctx.stroke();

    ctx.save();
    roundRect(L.picX, L.picY, L.picW, L.picH, 10);
    ctx.clip();
    ctx.fillStyle = '#fcf9f4';
    ctx.fillRect(L.picX, L.picY, L.picW, L.picH);
    // A faint memory of the original picture shows where sand has gone.
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 0.1;
    ctx.drawImage(ghost, L.picX, L.picY, L.picW, L.picH);
    ctx.globalAlpha = 1;

    if (picDirty) { picCtx.putImageData(picImg, 0, 0); picDirty = false; }
    const { offsets } = state;
    let settled = true;
    for (let c = 0; c < COLS; c++) if (offsets[c] > 0) { settled = false; break; }
    if (settled) {
      ctx.drawImage(pic, L.picX, L.picY, L.picW, L.picH);
    } else {
      for (let c = 0; c < COLS; c++) {
        const y = Math.round((L.picY - offsets[c] * cell) * dpr) / dpr;
        ctx.drawImage(pic, c, 0, 1, ROWS, L.picX + c * cell, y, cell, L.picH);
      }
    }
    ctx.imageSmoothingEnabled = true;

    // Warm light from the sun, and a soft vignette.
    const sx = L.picX + state.sun.x * L.picW, sy = L.picY + state.sun.y * L.picH;
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, L.picW * 0.8);
    glow.addColorStop(0, 'rgba(255,244,220,0.22)');
    glow.addColorStop(0.5, 'rgba(255,244,220,0.06)');
    glow.addColorStop(1, 'rgba(255,244,220,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(L.picX, L.picY, L.picW, L.picH);
    const cx = L.picX + L.picW / 2, cy = L.picY + L.picH / 2;
    const vig = ctx.createRadialGradient(cx, cy, L.picH * 0.35, cx, cy, L.picW * 0.72);
    vig.addColorStop(0, 'rgba(70,45,20,0)');
    vig.addColorStop(1, 'rgba(70,45,20,0.16)');
    ctx.fillStyle = vig;
    ctx.fillRect(L.picX, L.picY, L.picW, L.picH);
    // inner shadow along the top edge, like glass set into the frame
    const top = ctx.createLinearGradient(0, L.picY, 0, L.picY + 8);
    top.addColorStop(0, 'rgba(60,40,20,0.14)');
    top.addColorStop(1, 'rgba(60,40,20,0)');
    ctx.fillStyle = top;
    ctx.fillRect(L.picX, L.picY, L.picW, 8);
    ctx.restore();
  }

  function drawTrack() {
    const y = L.trackY;
    // Ballast bed
    roundRect(L.trackX0, y - 2, L.trackLen, 11, 5);
    const bed = ctx.createLinearGradient(0, y - 2, 0, y + 9);
    bed.addColorStop(0, '#efe6d9'); bed.addColorStop(1, '#e2d6c5');
    ctx.fillStyle = bed; ctx.fill();
    // Sleepers
    ctx.fillStyle = '#d3c2a8';
    for (let x = L.trackX0 + 14; x < L.trackX1 - 10; x += 11) {
      roundRect(x - 2, y + 1, 4, 6, 1); ctx.fill();
    }
    // Rail with a highlight
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#a99a85'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(L.trackX0 + 6, y + 1); ctx.lineTo(L.trackX1 - 6, y + 1); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 0.75;
    ctx.beginPath(); ctx.moveTo(L.trackX0 + 6, y + 0.4); ctx.lineTo(L.trackX1 - 6, y + 0.4); ctx.stroke();
    ctx.lineCap = 'butt';
    // Capacity pill, one dot per slot
    const n = trackCount();
    const txt = `${n} / ${TRACK_CAP}`;
    ctx.font = `700 12px ${FONT}`;
    const tw = ctx.measureText(txt).width;
    const w = tw + 22 + TRACK_CAP * 7 + 4;
    const px = L.W / 2 - w / 2;
    roundRect(px, L.pillY - 9, w, 18, 9);
    ctx.fillStyle = n >= TRACK_CAP ? '#f3dcd2' : '#fffdf9'; ctx.fill();
    ctx.strokeStyle = '#e4dacb'; ctx.lineWidth = 1; ctx.stroke();
    for (let i = 0; i < TRACK_CAP; i++) {
      ctx.beginPath(); ctx.arc(px + 12 + i * 7, L.pillY, 2.3, 0, Math.PI * 2);
      ctx.fillStyle = i < n ? '#8a8378' : '#e4dacb'; ctx.fill();
    }
    ctx.fillStyle = '#6f685e'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(txt, px + 12 + TRACK_CAP * 7 + 4, L.pillY + 1);
  }

  // Small hills the track tunnels through at each end.
  function drawTunnels() {
    for (const [x, flip] of [[L.trackX0, 1], [L.trackX1, -1]]) {
      ctx.save();
      ctx.translate(x, L.trackY);
      ctx.scale(flip, 1);
      ctx.beginPath();
      ctx.moveTo(-16, 9);
      ctx.bezierCurveTo(-16, -30, 14, -34, 16, 9);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, -32, 0, 9);
      g.addColorStop(0, '#efe5d7'); g.addColorStop(1, '#ddd0bd');
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = '#d6c8b4'; ctx.lineWidth = 1; ctx.stroke();
      // dark mouth facing the track
      ctx.beginPath();
      ctx.moveTo(4, 8);
      ctx.lineTo(4, -12);
      ctx.quadraticCurveTo(4, -24, 12, -22);
      ctx.quadraticCurveTo(16, -10, 15.5, 8);
      ctx.closePath();
      const m = ctx.createLinearGradient(4, 0, 16, 0);
      m.addColorStop(0, 'rgba(70,55,40,0.55)'); m.addColorStop(1, 'rgba(70,55,40,0.12)');
      ctx.fillStyle = m; ctx.fill();
      // pebbles
      ctx.fillStyle = '#cfc0aa';
      for (const [px, py, r] of [[-8, -6, 1.4], [-3, -16, 1], [-10, 3, 1.1]]) {
        ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawYard() {
    roundRect(L.yardX - 8, L.yardY - 8, L.yardW + 16, L.yardH + 16, 16);
    ctx.fillStyle = 'rgba(236, 226, 212, 0.55)'; ctx.fill();
    ctx.strokeStyle = 'rgba(214, 200, 180, 0.6)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#e3d8c8';
    for (let y = 1; y < state.yardH; y++) {
      for (let x = 1; x < state.yardW; x++) {
        ctx.beginPath(); ctx.arc(L.yardX + x * L.g, L.yardY + y * L.g, 1.2, 0, Math.PI * 2); ctx.fill();
      }
    }
    for (const c of state.carts) {
      if (c.state === 'yard') {
        const [x, y] = yardCenter(c);
        const s = c.shake > 0 ? Math.sin(c.shake * 60) * 2.5 * (c.shake / 0.35) : 0;
        drawTopCart(c, x + s, y, state.hover === c);
      } else if (c.state === 'bump') {
        const u = c.anim.dist * Math.sin(Math.PI * Math.min(1, c.anim.t));
        const [x, y] = yardCenter(c, u);
        drawTopCart(c, x, y);
      }
    }
  }

  // Cart from above: colored body, light bin, arrow showing its direction.
  function drawTopCart(c, cx, cy, lifted = false) {
    const g = L.g, horiz = c.dir === 1 || c.dir === 3;
    const w = (horiz ? c.len * g : g) - 6, h = (horiz ? g : c.len * g) - 6;
    if (lifted) cy -= 1.5;
    const x = cx - w / 2, y = cy - h / 2;
    const hex = state.hex[c.role], dark = state.dark[c.role], tint = state.tint[c.role];
    // wheels
    ctx.fillStyle = '#4b4741';
    const wl = Math.min(8, g * 0.2);
    if (horiz) {
      for (const fx of [0.22, 0.78]) { roundRect(x + w * fx - wl / 2, y - 2, wl, h + 4, 2); ctx.fill(); }
    } else {
      for (const fy of [0.22, 0.78]) { roundRect(x - 2, y + h * fy - wl / 2, w + 4, wl, 2); ctx.fill(); }
    }
    // body, lit from the top left
    ctx.save();
    ctx.shadowColor = lifted ? 'rgba(70,50,30,0.3)' : 'rgba(70,50,30,0.18)';
    ctx.shadowBlur = lifted ? 10 : 6; ctx.shadowOffsetY = lifted ? 4 : 2;
    roundRect(x, y, w, h, 7);
    const body = ctx.createLinearGradient(x, y, x + w, y + h);
    body.addColorStop(0, mix(hex, 0.18)); body.addColorStop(1, hex);
    ctx.fillStyle = body; ctx.fill();
    ctx.restore();
    roundRect(x + 0.5, y + 0.5, w - 1, h - 1, 7);
    ctx.strokeStyle = dark; ctx.lineWidth = 1; ctx.stroke();
    // bin, with a little shade inside its top edge
    const inset = Math.max(3.5, g * 0.12);
    const bx = x + inset, by = y + inset, bw = w - inset * 2, bh = h - inset * 2;
    roundRect(bx, by, bw, bh, 4);
    ctx.fillStyle = tint; ctx.fill();
    ctx.save();
    roundRect(bx, by, bw, bh, 4); ctx.clip();
    const sh = ctx.createLinearGradient(0, by, 0, by + 5);
    sh.addColorStop(0, 'rgba(60,40,20,0.14)'); sh.addColorStop(1, 'rgba(60,40,20,0)');
    ctx.fillStyle = sh; ctx.fillRect(bx, by, bw, 5);
    ctx.restore();
    // arrow
    const [dx, dy] = DIRS[c.dir];
    const len = (horiz ? w : h) * 0.5 - inset - 3;
    ctx.strokeStyle = dark; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - dx * len, cy - dy * len);
    ctx.lineTo(cx + dx * len, cy + dy * len);
    const hs = Math.min(6, g * 0.16);
    ctx.moveTo(cx + dx * len - dx * hs - dy * hs, cy + dy * len - dy * hs - dx * hs);
    ctx.lineTo(cx + dx * len, cy + dy * len);
    ctx.lineTo(cx + dx * len - dx * hs + dy * hs, cy + dy * len - dy * hs + dx * hs);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }

  // Cart from the side: bucket in its color, filling with a heap of sand.
  function drawSideCart(c, x, yBase, alpha = 1, scale = 1) {
    const w = sideW(c) * scale, h = SIDE_H * scale;
    const hex = state.hex[c.role], dark = state.dark[c.role], tint = state.tint[c.role];
    yBase += c.settle * 1.2 * scale; // sinks a touch as grains land
    const top = yBase - 4 * scale - h;
    ctx.save();
    ctx.globalAlpha = alpha;
    // soft shadow on the rails
    ctx.fillStyle = 'rgba(60,40,20,0.12)';
    ctx.beginPath(); ctx.ellipse(x, yBase + 1, w * 0.5, 2.2 * scale, 0, 0, Math.PI * 2); ctx.fill();
    const bucket = () => {
      ctx.beginPath();
      ctx.moveTo(x - w / 2, top);
      ctx.lineTo(x + w / 2, top);
      ctx.lineTo(x + w / 2 - w * 0.12, top + h);
      ctx.lineTo(x - w / 2 + w * 0.12, top + h);
      ctx.closePath();
    };
    bucket(); ctx.fillStyle = tint; ctx.fill();
    ctx.save(); bucket(); ctx.clip();
    // inside shade, so the empty bucket has depth
    const inner = ctx.createLinearGradient(0, top, 0, top + h);
    inner.addColorStop(0, 'rgba(60,40,20,0.16)'); inner.addColorStop(0.4, 'rgba(60,40,20,0)');
    ctx.fillStyle = inner; ctx.fillRect(x - w / 2, top, w, h);
    const f = c.filled / c.cap;
    if (f > 0) {
      const level = top + h * (1 - f);
      const mound = Math.min(h * 0.28, h * f * 1.2);
      ctx.beginPath();
      ctx.moveTo(x - w / 2, level + mound * 0.35);
      ctx.quadraticCurveTo(x, level - mound, x + w / 2, level + mound * 0.35);
      ctx.lineTo(x + w / 2, top + h + 1);
      ctx.lineTo(x - w / 2, top + h + 1);
      ctx.closePath();
      ctx.fillStyle = hex; ctx.fill();
      ctx.fillStyle = speckle; ctx.fill();
    }
    // glossy highlight down the left side
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(x - w / 2 + w * 0.1, top + 2, 2 * scale, h - 4);
    ctx.restore();
    bucket(); ctx.strokeStyle = dark; ctx.lineWidth = 1.4; ctx.stroke();
    // rim
    roundRect(x - w / 2 - 2, top - 2.5, w + 4, 3.5, 1.5);
    ctx.fillStyle = dark; ctx.fill();
    // wheels that turn as the cart rolls
    const wr = 3.6 * scale, spin = x / wr;
    for (const fx of [-0.27, 0.27]) {
      const wx = x + w * fx, wy = yBase - 2 * scale;
      ctx.fillStyle = '#4b4741';
      ctx.beginPath(); ctx.arc(wx, wy, wr, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#8f877b'; ctx.lineWidth = 0.9;
      ctx.beginPath();
      for (let k = 0; k < 2; k++) {
        const a = spin + k * Math.PI / 2;
        ctx.moveTo(wx - Math.cos(a) * wr * 0.75, wy - Math.sin(a) * wr * 0.75);
        ctx.lineTo(wx + Math.cos(a) * wr * 0.75, wy + Math.sin(a) * wr * 0.75);
      }
      ctx.stroke();
    }
    // percentage, in a color that reads over sand or empty bucket
    if (c.state !== 'flying' || c.anim.to !== 'siding') {
      ctx.font = `700 ${Math.round(10 * scale)}px ${FONT}`;
      const overSand = f > 0.55;
      ctx.fillStyle = overSand ? (luminance(hex) > 0.6 ? dark : 'rgba(255,255,255,0.92)') : '#7d766b';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(`${Math.floor(f * 100)}%`, x, top + h / 2 + 0.5);
    }
    ctx.restore();
  }

  function drawSidings() {
    ctx.font = `700 10px ${FONT}`;
    ctx.fillStyle = '#a69e92'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillText('S I D I N G S', L.W / 2, L.sidingY - 4);
    for (let i = 0; i < state.sidings.length; i++) {
      const x = L.sidingX + i * (L.sidingW + 8);
      ctx.save();
      ctx.shadowColor = 'rgba(90,70,40,0.08)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 2;
      roundRect(x, L.sidingY + 2, L.sidingW, L.sidingH - 4, 12);
      ctx.fillStyle = '#fffdf9'; ctx.fill();
      ctx.restore();
      roundRect(x, L.sidingY + 2, L.sidingW, L.sidingH - 4, 12);
      ctx.strokeStyle = '#e4dacb'; ctx.lineWidth = 1; ctx.stroke();
      const [sx, sy] = sidingCenter(i);
      // a short length of rail with buffer stops
      ctx.strokeStyle = '#ddd0bd'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(sx - L.sidingW / 2 + 8, sy + 0.5); ctx.lineTo(sx + L.sidingW / 2 - 8, sy + 0.5); ctx.stroke();
      ctx.fillStyle = '#d6c8b4';
      for (const ex of [sx - L.sidingW / 2 + 7, sx + L.sidingW / 2 - 9]) { roundRect(ex, sy - 4, 2, 5, 1); ctx.fill(); }
      const c = state.sidings[i];
      if (c && c.state === 'siding') drawSideCart(c, sx, sy, 1, Math.min(1, (L.sidingW - 10) / sideW(c)));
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

  // ---------- Completion ----------
  function showComplete() {
    $('doneTitle').textContent = state.palette.name;
    $('doneText').textContent = `${state.total.toLocaleString()} grains sifted into ${state.cartsFilled} carts.`;
    $('doneImg').src = state.thumb;
    doneEl.hidden = false;
    [0, 2, 4].forEach((n, i) => setTimeout(() => chime(n), i * 160));
  }

  // ---------- Sound ----------
  const audio = { ctx: null, noise: null, muted: store.get('sandfall.muted', false) };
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
      audio.ctx = ac; audio.noise = g;
    } catch { /* no audio */ }
  }
  function updateAudio(arrivals, dt) {
    state.flow += (arrivals / Math.max(dt, 0.001) - state.flow) * Math.min(1, dt * 4);
    if (!audio.ctx) return;
    // grains are 4x smaller now, so each one is quieter
    const target = audio.muted ? 0 : Math.min(0.045, state.flow * 0.0004);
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
  function tick(freq, vol) { // soft click for taps and bumps
    if (!audio.ctx || audio.muted) return;
    const ac = audio.ctx, t = ac.currentTime;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * 0.6, t + 0.12);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.16);
  }

  soundBtn.addEventListener('click', () => {
    initAudio();
    audio.muted = !audio.muted;
    store.set('sandfall.muted', audio.muted);
    soundBtn.classList.toggle('muted', audio.muted);
  });
  $('newBtn').addEventListener('click', () => startScene(state.scene));
  $('nextBtn').addEventListener('click', () => { initAudio(); startScene(state.scene + 1); });

  // ---------- Boot ----------
  new ResizeObserver(() => layout()).observe(stage);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
  startScene(store.get('sandfall.scene', 0));

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000) * api.speed;
    last = now;
    step(dt);
    draw();
    requestAnimationFrame(frame);
  }
  const api = { state, startScene, speed: 1, tapYard, tapTrack, tapSiding, trackCount };
  window.sandfall = api;
  requestAnimationFrame(frame);
})();
