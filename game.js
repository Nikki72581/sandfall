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
  const COLS = 60, ROWS = 40;          // picture size in grains
  const TRACK_CAP = 5;                 // carts on the track at once
  const LAP_SECONDS = 6.5;             // time to cross the visible track
  const PULL_RATE = 40;                // grains/sec while under matching sand
  const FALL_SPEED = 12;               // cells/sec while a column settles
  const CART_TARGETS = [110, 180];     // small and large cart capacity
  const YARD_COLS = 6, YARD_ROWS = 7;
  const START_SIDINGS = 3, MAX_SIDINGS = 6;

  const SKY = 0, MOUNTAIN = 1, TREE = 2, WATER = 3, HILL = 4, EMBER = 5;
  const SHADE_STEPS = [-0.08, -0.04, 0, 0.045, 0.09];
  const SHADE_WEIGHTS = [0.1, 0.25, 0.3, 0.23, 0.12];
  const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // up, right, down, left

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
  function mix(hex, amt) { // amt > 0 lightens toward white, < 0 darkens
    const n = parseInt(hex.slice(1), 16);
    let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const t = amt < 0 ? 0 : 255, p = Math.abs(amt);
    r = Math.round(r + (t - r) * p); g = Math.round(g + (t - g) * p); b = Math.round(b + (t - b) * p);
    return `rgb(${r},${g},${b})`;
  }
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
  const roleOf = (v) => (v / 5) | 0;
  function roundRect(x, y, w, h, r) {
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

  // ---------- Picture generation ----------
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
    const grid = new Uint8Array(COLS * ROWS);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        let x = (c + 0.5) / COLS;
        const y = (r + 0.5) / ROWS;
        if (flip) x = 1 - x;
        const j = (rng() - 0.5) * 0.03;
        const yy = y + j;
        let role = SKY;
        if (Math.hypot((x - sun.x) * COLS, (y - sun.y) * ROWS) / COLS < sun.r) role = HILL;
        if (yy > 0.24 + (mtn(x) + 0.5) * 0.24) role = MOUNTAIN;
        if (yy > 0.38 + 0.24 * (1 - x) + 0.1 * hill(x)) role = HILL;
        if (yy > 0.52 + 0.2 * (1 - x) + 0.1 * ember(x)) role = EMBER;
        if (yy > 0.54 + 0.24 * x + 0.07 * forest(x)) role = TREE;
        if (yy > 0.78 + 0.08 * x + 0.08 * front(x)) role = HILL;
        if (yy > 0.89 - 0.05 * x + 0.06 * front2(x)) role = EMBER;
        if (y > river.start) {
          const t = (y - river.start) / (1 - river.start);
          const xr = 0.5 + river.amp * Math.sin(t * river.freq + river.phase) * (0.5 + 0.8 * t);
          const w = 0.015 + 0.05 * t + 0.07 * t * t;
          if (Math.abs(x - xr) < w + j * 0.5) role = WATER;
        }
        for (const tr of trees) {
          const top = tr.base - tr.h;
          if (yy > top && yy < tr.base && Math.abs(x - tr.x) < tr.w * (yy - top) / tr.h) { role = TREE; break; }
        }
        grid[r * COLS + c] = role;
      }
    }
    return grid;
  }

  // ---------- Level planning ----------
  // Simulate draining the picture from the bottom to decide which carts exist
  // (color + capacity) in an order that is always playable.
  function planCarts(columns, rng) {
    const cols = columns.map((c) => c.slice());
    let left = cols.reduce((a, c) => a + c.length, 0);
    const seq = [];
    while (left > 0) {
      const exp = new Array(6).fill(0);
      for (const col of cols) if (col.length) exp[roleOf(col[0])]++;
      const role = weighted(rng, exp.map((e) => e * e));
      const target = CART_TARGETS[rng() < 0.5 ? 0 : 1];
      let got = 0;
      while (got < target) {
        const open = [];
        for (let c = 0; c < COLS; c++) if (cols[c].length && roleOf(cols[c][0]) === role) open.push(c);
        if (!open.length) break;
        cols[open[(rng() * open.length) | 0]].shift();
        got++;
      }
      left -= got;
      // Fold tiny leftovers into an earlier cart of the same color.
      if (got < 40) {
        const prev = [...seq].reverse().find((s) => s.role === role && s.cap + got <= 220);
        if (prev) { prev.cap += got; continue; }
      }
      seq.push({ role, cap: got });
    }
    for (const s of seq) s.len = s.cap > 130 ? 3 : 2;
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
    scene: 0, palette: null, shades: [], hex: [], dark: [], tint: [], labels: [],
    columns: [], offsets: new Float32Array(COLS),
    carts: [], yard: null, yardW: 0, yardH: 0,
    sidings: [], ringPhase: 0,
    particles: [], total: 0, collected: 0, cartsFilled: 0,
    complete: false, lastPct: -1, flow: 0,
  };
  const L = {}; // layout, in CSS pixels

  function startScene(index) {
    state.scene = index;
    store.set('sandfall.scene', index);
    const pal = PALETTES[index % PALETTES.length];
    state.palette = pal;
    const seed = 2024 + index * 7919;
    const grid = generatePicture(seed);
    const rng = mulberry32(seed ^ 0x5bd1e995);

    state.shades = [];
    pal.colors.forEach(([, hex]) => SHADE_STEPS.forEach((a) => state.shades.push(mix(hex, a))));
    state.hex = pal.colors.map((c) => c[1]);
    state.labels = pal.colors.map((c) => c[0]);
    state.dark = pal.colors.map(([, h]) => mix(h, luminance(h) > 0.75 ? -0.32 : -0.22));
    state.tint = pal.colors.map(([, h]) => mix(h, luminance(h) > 0.75 ? 0.35 : 0.72));

    state.columns = [];
    for (let c = 0; c < COLS; c++) {
      const col = [];
      for (let r = ROWS - 1; r >= 0; r--) col.push(grid[r * COLS + c] * 5 + weighted(rng, SHADE_WEIGHTS));
      state.columns.push(col);
    }
    state.offsets.fill(0);

    const seq = planCarts(state.columns, rng);
    const { carts, cols, rows } = placeCarts(seq, rng);
    state.yardW = cols; state.yardH = rows;
    state.yard = new Array(cols * rows).fill(null);
    state.carts = carts.map((c, i) => ({
      id: i, role: c.role, cap: c.cap, len: c.len,
      hx: c.hx, hy: c.hy, dir: c.dir, cells: c.cells,
      filled: 0, reserved: 0, acc: 0,
      state: 'yard', shake: 0, anim: null, ring: 0, siding: -1, x: 0, y: 0, alpha: 1,
    }));
    for (const c of state.carts) for (const [x, y] of c.cells) state.yard[y * cols + x] = c;

    state.sidings = new Array(START_SIDINGS).fill(null);
    state.particles = [];
    state.total = COLS * ROWS;
    state.collected = 0;
    state.cartsFilled = 0;
    state.complete = false;
    state.lastPct = -1;
    state.ringPhase = 0;

    $('sceneName').textContent = `${pal.name.toUpperCase()} · COLOR HARVEST`;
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
    // Picture gets up to ~38% of the height, limited by width.
    const cell = Math.max(4, Math.floor(Math.min((W - 24) / COLS, (H * 0.38) / ROWS)));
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
  canvas.addEventListener('pointerdown', (e) => {
    initAudio();
    if (state.complete) return;
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    // Sidings first, then track, then yard.
    for (let i = 0; i < state.sidings.length; i++) {
      const c = state.sidings[i];
      const [sx, sy] = sidingCenter(i);
      if (c && Math.abs(x - sx) < L.sidingW / 2 && Math.abs(y - (sy - 6)) < 30) return tapSiding(c);
    }
    for (const c of state.carts) {
      if (c.state !== 'track' || c.ring > L.ringVisible) continue;
      if (Math.abs(x - c.x) < sideW(c) / 2 + 6 && y > c.y - SIDE_H - 10 && y < c.y + 12) return tapTrack(c);
    }
    const gx = Math.floor((x - L.yardX) / L.g), gy = Math.floor((y - L.yardY) / L.g);
    if (gx >= 0 && gy >= 0 && gx < state.yardW && gy < state.yardH) {
      const c = state.yard[gy * state.yardW + gx];
      if (c && c.state === 'yard') tapYard(c);
    }
  });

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
    const { offsets, columns } = state;
    for (let c = 0; c < COLS; c++) if (offsets[c] > 0) offsets[c] = Math.max(0, offsets[c] - FALL_SPEED * dt);

    const speed = L.trackLen / LAP_SECONDS;
    state.ringPhase += speed * dt;

    for (const c of state.carts) {
      if (c.shake > 0) c.shake = Math.max(0, c.shake - dt);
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
          c.anim.t += dt / 0.7;
          c.y -= 30 * dt; c.alpha = Math.max(0, 1 - c.anim.t);
          if (c.anim.t >= 1) c.state = 'gone';
          break;
        }
      }
    }

    // Particles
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
        state.collected++;
        if (c.filled === c.cap) finishCart(c);
        continue;
      }
      p.x = lerp(p.x0, tx, ease(p.t));
      p.y = p.y0 + (ty - p.y0) * p.t * p.t;
    }
    if (arrivals) updateProgress();
    updateAudio(arrivals, dt);
    checkStuck(dt);
    setHint();

    if (!state.complete && state.collected >= state.total) {
      state.complete = true;
      setTimeout(showComplete, 1000);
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
    if (col < -2 || col > COLS + 1) { c.acc = 0; return; }
    const open = [];
    for (let k = col - 2; k <= col + 2; k++) {
      if (k >= 0 && k < COLS && offsets[k] < 0.35 && bottomRole(k) === c.role) open.push(k);
    }
    if (!open.length) { c.acc = 0; return; }
    c.acc += PULL_RATE * dt;
    while (c.acc >= 1 && c.reserved < c.cap && open.length) {
      const idx = (Math.random() * open.length) | 0;
      const k = open[idx];
      open.splice(idx, 1);
      const v = columns[k].shift();
      offsets[k] += 1;
      c.reserved++;
      c.acc -= 1;
      state.particles.push({
        cart: c, t: 0, dur: 0.32 + Math.random() * 0.14,
        x0: L.picX + (k + 0.5) * L.cell, y0: L.picY + L.picH - L.cell * 0.4,
        x: 0, y: 0, jx: (Math.random() - 0.5) * sideW(c) * 0.5,
        color: state.shades[v], size: Math.max(3, L.cell * 0.7),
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
    for (const p of state.particles) {
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
  }

  function drawPicture() {
    // Frame
    ctx.save();
    ctx.shadowColor = 'rgba(90,70,40,0.14)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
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
    ctx.fillStyle = '#ece3d5';
    for (let y = L.picY + 5; y < L.picY + L.picH; y += 10) {
      for (let x = L.picX + 5; x < L.picX + L.picW; x += 10) ctx.fillRect(x, y, 1.1, 1.1);
    }
    const cell = L.cell, { columns, offsets, shades } = state;
    for (let c = 0; c < COLS; c++) {
      const col = columns[c], off = offsets[c], x = L.picX + c * cell;
      for (let i = 0; i < col.length; i++) {
        ctx.fillStyle = shades[col[i]];
        ctx.fillRect(x, L.picY + (ROWS - 1 - i - off) * cell, cell + 0.5, cell + 0.5);
      }
    }
    ctx.restore();
  }

  function drawTrack() {
    const y = L.trackY;
    // Bed
    roundRect(L.trackX0, y - 3, L.trackLen, 10, 5);
    ctx.fillStyle = '#ece3d6'; ctx.fill();
    // Rails
    ctx.strokeStyle = '#cbbfae'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(L.trackX0 + 6, y + 0.5); ctx.lineTo(L.trackX1 - 6, y + 0.5); ctx.stroke();
    // Sleepers
    ctx.strokeStyle = '#dccfbd'; ctx.lineWidth = 1;
    const off = state.ringPhase % 12;
    for (let x = L.trackX0 + 10 - off + 12; x < L.trackX1 - 8; x += 12) {
      ctx.beginPath(); ctx.moveTo(x, y + 2); ctx.lineTo(x, y + 6); ctx.stroke();
    }
    // Capacity pill
    const n = trackCount();
    const txt = `${n} / ${TRACK_CAP}`;
    ctx.font = `700 12px ${FONT}`;
    const w = ctx.measureText(txt).width + 22;
    roundRect(L.W / 2 - w / 2, L.pillY - 9, w, 18, 9);
    ctx.fillStyle = n >= TRACK_CAP ? '#f3dcd2' : '#fffdf9'; ctx.fill();
    ctx.strokeStyle = '#e4dacb'; ctx.stroke();
    ctx.fillStyle = '#6f685e'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(txt, L.W / 2, L.pillY + 1);
  }

  function drawTunnels() {
    for (const [x, flip] of [[L.trackX0, 1], [L.trackX1, -1]]) {
      ctx.save();
      ctx.translate(x, L.trackY);
      ctx.scale(flip, 1);
      roundRect(-10, -30, 20, 37, 8);
      ctx.fillStyle = '#e9dfd1'; ctx.fill();
      ctx.strokeStyle = '#ddd1c0'; ctx.lineWidth = 1; ctx.stroke();
      ctx.restore();
    }
  }

  function drawYard() {
    roundRect(L.yardX - 8, L.yardY - 8, L.yardW + 16, L.yardH + 16, 16);
    ctx.fillStyle = 'rgba(236, 226, 212, 0.55)'; ctx.fill();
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
        drawTopCart(c, x + s, y);
      } else if (c.state === 'bump') {
        const u = c.anim.dist * Math.sin(Math.PI * Math.min(1, c.anim.t));
        const [x, y] = yardCenter(c, u);
        drawTopCart(c, x, y);
      }
    }
  }

  // Cart from above: colored body, light bin, arrow showing its direction.
  function drawTopCart(c, cx, cy) {
    const g = L.g, horiz = c.dir === 1 || c.dir === 3;
    const w = (horiz ? c.len * g : g) - 6, h = (horiz ? g : c.len * g) - 6;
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
    // body
    ctx.save();
    ctx.shadowColor = 'rgba(70,50,30,0.18)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
    roundRect(x, y, w, h, 7);
    ctx.fillStyle = hex; ctx.fill();
    ctx.restore();
    roundRect(x + 0.5, y + 0.5, w - 1, h - 1, 7);
    ctx.strokeStyle = dark; ctx.lineWidth = 1; ctx.stroke();
    // bin, showing the fill level if it already holds sand
    const inset = Math.max(3.5, g * 0.12);
    roundRect(x + inset, y + inset, w - inset * 2, h - inset * 2, 4);
    ctx.fillStyle = tint; ctx.fill();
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
  }

  // Cart from the side: bucket in its color, filling with sand.
  function drawSideCart(c, x, yBase, alpha = 1, scale = 1) {
    const w = sideW(c) * scale, h = SIDE_H * scale;
    const hex = state.hex[c.role], dark = state.dark[c.role], tint = state.tint[c.role];
    const top = yBase - 4 * scale - h;
    ctx.save();
    ctx.globalAlpha = alpha;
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
    const f = c.filled / c.cap;
    ctx.fillStyle = hex;
    ctx.fillRect(x - w / 2, top + h * (1 - f), w, h * f + 1);
    ctx.restore();
    bucket(); ctx.strokeStyle = dark; ctx.lineWidth = 1.4; ctx.stroke();
    // rim
    roundRect(x - w / 2 - 2, top - 2.5, w + 4, 3.5, 1.5);
    ctx.fillStyle = dark; ctx.fill();
    // wheels
    ctx.fillStyle = '#4b4741';
    for (const fx of [-0.27, 0.27]) {
      ctx.beginPath(); ctx.arc(x + w * fx, yBase - 2 * scale, 3.2 * scale, 0, Math.PI * 2); ctx.fill();
    }
    // percentage
    if (c.state !== 'flying' || c.anim.to !== 'siding') {
      ctx.font = `700 ${Math.round(10 * scale)}px ${FONT}`;
      ctx.fillStyle = '#7d766b'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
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
      roundRect(x, L.sidingY + 2, L.sidingW, L.sidingH - 4, 12);
      ctx.fillStyle = '#fffdf9'; ctx.fill();
      ctx.strokeStyle = '#e4dacb'; ctx.lineWidth = 1; ctx.stroke();
      const [sx, sy] = sidingCenter(i);
      ctx.strokeStyle = '#e8dece'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(sx - L.sidingW / 2 + 8, sy + 0.5); ctx.lineTo(sx + L.sidingW / 2 - 8, sy + 0.5); ctx.stroke();
      const c = state.sidings[i];
      if (c && c.state === 'siding') drawSideCart(c, sx, sy, 1, Math.min(1, (L.sidingW - 10) / sideW(c)));
    }
  }

  // ---------- Completion ----------
  function showComplete() {
    $('doneTitle').textContent = state.palette.name;
    $('doneText').textContent = `${state.total.toLocaleString()} grains sifted into ${state.cartsFilled} carts.`;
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
    const target = audio.muted ? 0 : Math.min(0.045, state.flow * 0.0016);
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
