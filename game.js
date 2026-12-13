/* Sandfall — a calm color-sorting sand game.
 * Plain JS, no dependencies. Every picture is generated from a seed,
 * so each scene is a fresh landscape made of sand grains.
 */
(() => {
  'use strict';

  // ---------- Tuning ----------
  const COLS = 44;              // grains across
  const ROWS = 60;              // grains down
  const MAX_ACTIVE = 3;         // carts that can draw sand at once
  const DRAIN_RATE = 16;        // grains per second per active cart
  const FALL_SPEED = 13;        // cells per second while a column settles
  const CART_SIZES = [40, 56, 72, 96, 120];
  const MIN_CART = 24;          // a leftover smaller than this joins the last cart

  // Roles: what each color is in the picture.
  const SKY = 0, MOUNTAIN = 1, TREE = 2, WATER = 3, HILL = 4, EMBER = 5;
  const TRAY_ORDER = [TREE, MOUNTAIN, WATER, SKY, HILL, EMBER];
  const SHADE_STEPS = [-0.08, -0.04, 0, 0.045, 0.09];
  const SHADE_WEIGHTS = [0.1, 0.25, 0.3, 0.23, 0.12];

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
  const board = $('board');
  const sandCanvas = $('sand');
  const sctx = sandCanvas.getContext('2d');
  const fxCanvas = $('fx');
  const fctx = fxCanvas.getContext('2d');
  const tray = $('tray');
  const hintEl = $('hint');
  const barFill = $('barFill');
  const pctEl = $('pct');
  const sceneNameEl = $('sceneName');
  const doneEl = $('done');
  const soundBtn = $('soundBtn');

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
  function ridge(rng, a, b) { // smooth value in roughly [-0.5, 0.5]
    const n1 = smoothNoise(rng, a), n2 = smoothNoise(rng, b);
    return (x) => 0.7 * n1(x) + 0.3 * n2(x) - 0.5;
  }
  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const t = amt < 0 ? 0 : 255, p = Math.abs(amt);
    r = Math.round(r + (t - r) * p); g = Math.round(g + (t - g) * p); b = Math.round(b + (t - b) * p);
    return `rgb(${r},${g},${b})`;
  }
  function weighted(rng, weights) {
    let x = rng();
    for (let i = 0; i < weights.length; i++) { x -= weights[i]; if (x <= 0) return i; }
    return weights.length - 1;
  }
  const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
  };

  // ---------- Scene generation ----------
  function generateScene(seed) {
    const rng = mulberry32(seed);
    const flip = rng() < 0.5;
    const mtn = ridge(rng, 3, 9), hill = ridge(rng, 2, 7), ember = ridge(rng, 2, 6);
    const forest = ridge(rng, 3, 11), front = ridge(rng, 2, 5), front2 = ridge(rng, 3, 6);
    const sun = { x: 0.66 + rng() * 0.18, y: 0.1 + rng() * 0.05, r: 0.09 + rng() * 0.03 };
    const river = { start: 0.48 + rng() * 0.06, phase: rng() * Math.PI * 2, amp: 0.1 + rng() * 0.07, freq: 4.5 + rng() * 2 };
    const trees = [];
    const nTrees = 12 + Math.floor(rng() * 8);
    for (let i = 0; i < nTrees; i++) {
      const left = rng() < 0.62;
      trees.push({
        x: left ? 0.02 + rng() * 0.34 : 0.66 + rng() * 0.32,
        base: left ? 0.52 + rng() * 0.2 : 0.62 + rng() * 0.16,
        h: 0.09 + rng() * 0.15,
        w: 0.03 + rng() * 0.022,
      });
    }

    const grid = new Uint8Array(COLS * ROWS);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        let x = (c + 0.5) / COLS;
        const y = (r + 0.5) / ROWS;
        if (flip) x = 1 - x;
        const j = (rng() - 0.5) * 0.022; // grainy edges
        const yy = y + j;
        let role = SKY;

        if (Math.hypot((x - sun.x) * COLS, (y - sun.y) * ROWS) / COLS < sun.r) role = HILL;
        if (yy > 0.2 + (mtn(x) + 0.5) * 0.24) role = MOUNTAIN;
        if (yy > 0.36 + 0.26 * (1 - x) + 0.1 * hill(x)) role = HILL;
        if (yy > 0.5 + 0.22 * (1 - x) + 0.1 * ember(x)) role = EMBER;
        if (yy > 0.52 + 0.26 * x + 0.07 * forest(x)) role = TREE;
        if (yy > 0.76 + 0.1 * x + 0.08 * front(x)) role = HILL;
        if (yy > 0.88 - 0.06 * x + 0.07 * front2(x)) role = EMBER;

        if (y > river.start) {
          const t = (y - river.start) / (1 - river.start);
          const xr = 0.5 + river.amp * Math.sin(t * river.freq + river.phase) * (0.5 + 0.8 * t);
          const w = 0.012 + 0.05 * t + 0.09 * t * t;
          if (Math.abs(x - xr) < w + j * 0.6) role = WATER;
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

  function makeQueue(total, rng) {
    const sizes = [];
    let rem = total;
    while (rem > 0) {
      let s = CART_SIZES[Math.floor(rng() * CART_SIZES.length)];
      if (rem - s < MIN_CART) s = rem;
      sizes.push(s);
      rem -= s;
    }
    return sizes;
  }

  // ---------- State ----------
  const state = {
    scene: 0,
    palette: null,
    shades: [],          // fill style per grain value (role * 5 + shade)
    columns: [],         // per column, grains bottom-first
    offsets: new Float32Array(COLS),
    slots: [],
    particles: [],
    total: 0,
    collected: 0,
    cartsFilled: 0,
    complete: false,
    lastPct: -1,
    flow: 0,
  };
  const view = { cell: 8, dpr: 1, colX: [], colW: [], cellD: 8 };

  function startScene(index) {
    state.scene = index;
    store.set('sandfall.scene', index);
    const pal = PALETTES[index % PALETTES.length];
    state.palette = pal;
    const seed = 1337 + index * 7919;
    const grid = generateScene(seed);
    const rng = mulberry32(seed ^ 0x5bd1e995);

    state.shades = [];
    pal.colors.forEach(([, hex]) => SHADE_STEPS.forEach((a) => state.shades.push(shade(hex, a))));

    const totals = new Array(6).fill(0);
    state.columns = [];
    for (let c = 0; c < COLS; c++) {
      const col = [];
      for (let r = ROWS - 1; r >= 0; r--) {
        const role = grid[r * COLS + c];
        totals[role]++;
        col.push(role * 5 + weighted(rng, SHADE_WEIGHTS));
      }
      state.columns.push(col);
    }
    state.offsets.fill(0);
    state.particles = [];
    state.total = COLS * ROWS;
    state.collected = 0;
    state.cartsFilled = 0;
    state.complete = false;
    state.lastPct = -1;

    state.slots = TRAY_ORDER.map((role) => ({
      role,
      label: pal.colors[role][0].toUpperCase(),
      hex: pal.colors[role][1],
      total: totals[role],
      queue: makeQueue(totals[role], rng),
      active: false, waiting: false, done: false,
      cart: null, acc: 0, el: null,
    }));

    sceneNameEl.textContent = `${pal.name.toUpperCase()} · COLOR HARVEST`;
    doneEl.hidden = true;
    buildTray();
    layout();
    updateProgress();
    setHint();
  }

  // ---------- Tray ----------
  function cartScale(cap) {
    return Math.max(0.62, Math.min(1.08, 0.62 + 0.4 * (cap - 30) / (120 - 30)));
  }

  function buildTray() {
    tray.innerHTML = '';
    for (const slot of state.slots) {
      const el = document.createElement('button');
      el.className = 'slot';
      el.type = 'button';
      el.style.setProperty('--c', slot.hex);
      el.innerHTML = `<div class="queue"></div><div class="cart-area"></div>
        <div class="label">${slot.label}</div><div class="count"></div>`;
      el.addEventListener('click', () => onSlotTap(slot));
      slot.el = el;
      slot.areaEl = el.querySelector('.cart-area');
      slot.queueEl = el.querySelector('.queue');
      slot.countEl = el.querySelector('.count');
      tray.appendChild(el);
      nextCart(slot, false);
    }
  }

  function nextCart(slot, animate) {
    slot.areaEl.innerHTML = '';
    if (!slot.queue.length) {
      slot.cart = null;
      slot.done = true;
      setActive(slot, false);
      slot.el.classList.add('done');
      slot.countEl.textContent = '✓';
      slot.queueEl.innerHTML = '';
      slot.el.setAttribute('aria-label', `${slot.label} complete`);
      return;
    }
    const cap = slot.queue.shift();
    const el = document.createElement('div');
    el.className = 'cart' + (animate ? ' arriving' : '');
    el.style.setProperty('--s', cartScale(cap).toFixed(3));
    el.innerHTML = `<div class="rim"></div><div class="bucket-wrap"><div class="bucket"><div class="fill"></div></div></div>
      <div class="wheels"><span></span><span></span></div>`;
    slot.areaEl.appendChild(el);
    const cart = {
      slot, cap, filled: 0, reserved: 0, el,
      fillEl: el.querySelector('.fill'),
      mouthEl: el.querySelector('.bucket-wrap'),
      ready: !animate, leaving: false,
    };
    slot.cart = cart;
    if (animate) {
      requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('arriving')));
      setTimeout(() => { cart.ready = true; }, 420);
    }
    slot.queueEl.innerHTML = '<i></i>'.repeat(Math.min(slot.queue.length, 6));
    updateCount(slot);
  }

  function updateCount(slot) {
    const c = slot.cart;
    if (!c) return;
    slot.countEl.textContent = `${c.filled}/${c.cap}`;
    c.fillEl.style.height = `${(c.filled / c.cap) * 100}%`;
    slot.el.setAttribute('aria-label', `${slot.label} cart, ${c.filled} of ${c.cap}`);
  }

  function setActive(slot, on) {
    slot.active = on;
    slot.el.classList.toggle('active', on);
    slot.el.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (!on) { slot.acc = 0; setWaiting(slot, false); }
  }
  function setWaiting(slot, on) {
    if (slot.waiting === on) return;
    slot.waiting = on;
    slot.el.classList.toggle('waiting', on);
  }

  function onSlotTap(slot) {
    initAudio();
    if (state.complete || slot.done || !slot.cart || !slot.cart.ready || slot.cart.leaving) return;
    if (slot.active) { setActive(slot, false); return; }
    const activeCount = state.slots.filter((s) => s.active).length;
    if (activeCount >= MAX_ACTIVE) {
      flashHint(`UP TO ${MAX_ACTIVE} CARTS AT ONCE · TAP ONE TO RELEASE IT`);
      slot.el.classList.remove('shake');
      void slot.el.offsetWidth;
      slot.el.classList.add('shake');
      return;
    }
    setActive(slot, true);
  }

  function completeCart(cart) {
    const slot = cart.slot;
    cart.leaving = true;
    state.cartsFilled++;
    setActive(slot, false);
    chime(TRAY_ORDER.indexOf(slot.role));
    cart.el.classList.add('leaving');
    setTimeout(() => nextCart(slot, true), 480);
  }

  // ---------- Hints ----------
  let hintFlashUntil = 0;
  function flashHint(text) {
    hintFlashUntil = performance.now() + 2200;
    hintEl.textContent = text;
    hintEl.classList.add('flash');
  }
  function setHint() {
    if (performance.now() < hintFlashUntil) return;
    hintEl.classList.remove('flash');
    let text = 'TAP A COLOR CART TO DRAW MATCHING SAND';
    const flowing = state.slots.some((s) => s.active && !s.waiting);
    const waiting = state.slots.find((s) => s.active && s.waiting);
    if (waiting && !flowing) text = `NO ${waiting.label} AT THE BOTTOM YET · TRY ANOTHER COLOR`;
    else if (flowing) text = 'LET IT POUR';
    if (hintEl.textContent !== text) hintEl.textContent = text;
  }

  function updateProgress() {
    const pct = state.total ? Math.floor((state.collected / state.total) * 100) : 0;
    if (pct === state.lastPct) return;
    state.lastPct = pct;
    barFill.style.width = `${pct}%`;
    pctEl.textContent = `${pct}%`;
  }

  // ---------- Simulation ----------
  function bottomRole(c) {
    const col = state.columns[c];
    return col.length ? (col[0] / 5) | 0 : -1;
  }
  const candidates = [];
  function pickColumn(role) {
    candidates.length = 0;
    for (let c = 0; c < COLS; c++) {
      if (state.offsets[c] < 0.35 && bottomRole(c) === role) candidates.push(c);
    }
    return candidates.length ? candidates[(Math.random() * candidates.length) | 0] : -1;
  }
  function roleExposed(role) {
    for (let c = 0; c < COLS; c++) if (bottomRole(c) === role) return true;
    return false;
  }

  let sandRect = null;
  const cartRects = new Map();
  function rectOf(cart) {
    let r = cartRects.get(cart);
    if (!r) { r = cart.mouthEl.getBoundingClientRect(); cartRects.set(cart, r); }
    return r;
  }

  function spawnParticle(c, value, cart) {
    const cell = view.cell;
    const x0 = sandRect.left + (c + 0.5) * cell;
    const y0 = sandRect.bottom - cell * 0.5;
    const tr = rectOf(cart);
    const dist = Math.hypot(tr.left + tr.width / 2 - x0, tr.top - y0);
    state.particles.push({
      x0, y0, cart,
      jx: 0.3 + Math.random() * 0.4,
      t: 0,
      dur: 0.55 + Math.random() * 0.25 + dist / 1400,
      color: state.shades[value],
      size: Math.max(2, cell * 0.8),
      x: x0, y: y0,
    });
  }

  function step(dt) {
    cartRects.clear();
    sandRect = sandCanvas.getBoundingClientRect();
    const { offsets, columns } = state;

    for (let c = 0; c < COLS; c++) {
      if (offsets[c] > 0) offsets[c] = Math.max(0, offsets[c] - FALL_SPEED * dt);
    }

    // Draw sand into active carts.
    for (const slot of state.slots) {
      const cart = slot.cart;
      if (!slot.active || !cart || cart.leaving) continue;
      if (cart.reserved >= cart.cap) continue;
      slot.acc += DRAIN_RATE * dt;
      let starved = false;
      while (slot.acc >= 1 && cart.reserved < cart.cap) {
        const c = pickColumn(slot.role);
        if (c < 0) { starved = true; slot.acc = Math.min(slot.acc, 1); break; }
        const v = columns[c].shift();
        offsets[c] += 1;
        cart.reserved++;
        slot.acc -= 1;
        spawnParticle(c, v, cart);
      }
      setWaiting(slot, starved && !roleExposed(slot.role));
    }

    // Move falling grains.
    let arrivals = 0;
    const ps = state.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.t += dt / p.dur;
      const tr = rectOf(p.cart);
      const x1 = tr.left + tr.width * p.jx;
      const y1 = tr.top + tr.height * 0.3;
      if (p.t >= 1) {
        ps[i] = ps[ps.length - 1]; ps.pop();
        arrivals++;
        const cart = p.cart;
        cart.filled++;
        state.collected++;
        updateCount(cart.slot);
        if (cart.filled === cart.cap) completeCart(cart);
        continue;
      }
      p.x = p.x0 + (x1 - p.x0) * easeInOutSine(p.t);
      p.y = p.y0 + (y1 - p.y0) * p.t * p.t;
    }

    if (arrivals) updateProgress();
    setHint();
    updateAudio(arrivals, dt);

    if (!state.complete && state.collected >= state.total) {
      state.complete = true;
      setTimeout(showComplete, 900);
    }
  }

  // ---------- Rendering ----------
  function layout() {
    const cs = getComputedStyle(board);
    const availW = board.clientWidth - 16;
    const availH = board.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - 14;
    const cell = Math.max(3, Math.floor(Math.min(availW / COLS, availH / ROWS)));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    view.cell = cell; view.dpr = dpr; view.cellD = cell * dpr;
    sandCanvas.style.width = `${cell * COLS}px`;
    sandCanvas.style.height = `${cell * ROWS}px`;
    sandCanvas.width = Math.round(cell * COLS * dpr);
    sandCanvas.height = Math.round(cell * ROWS * dpr);
    for (let c = 0; c < COLS; c++) {
      view.colX[c] = Math.round(c * view.cellD);
      view.colW[c] = Math.round((c + 1) * view.cellD) - view.colX[c];
    }
    fxCanvas.width = Math.round(window.innerWidth * dpr);
    fxCanvas.height = Math.round(window.innerHeight * dpr);
  }

  function drawSand() {
    const { columns, offsets, shades } = state;
    const cd = view.cellD, h = Math.ceil(cd) + 1;
    sctx.clearRect(0, 0, sandCanvas.width, sandCanvas.height);
    for (let c = 0; c < COLS; c++) {
      const col = columns[c], off = offsets[c], x = view.colX[c], w = view.colW[c];
      for (let i = 0; i < col.length; i++) {
        sctx.fillStyle = shades[col[i]];
        sctx.fillRect(x, Math.round((ROWS - 1 - i - off) * cd), w, h);
      }
    }
  }

  function drawFx() {
    const dpr = view.dpr;
    fctx.setTransform(1, 0, 0, 1, 0, 0);
    fctx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
    if (!state.particles.length) return;
    fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const p of state.particles) {
      fctx.fillStyle = p.color;
      fctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
  }

  // ---------- Completion ----------
  function showComplete() {
    $('doneTitle').textContent = state.palette.name;
    $('doneText').textContent =
      `${state.total.toLocaleString()} grains sifted into ${state.cartsFilled} carts.`;
    doneEl.hidden = false;
    [0, 2, 4].forEach((n, i) => setTimeout(() => chime(n), i * 160));
  }

  // ---------- Sound ----------
  const audio = { ctx: null, noise: null, muted: store.get('sandfall.muted', false) };
  soundBtn.classList.toggle('muted', audio.muted);

  function initAudio() {
    if (audio.ctx) { if (audio.ctx.state === 'suspended') audio.ctx.resume(); return; }
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 0.6;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200;
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(bp).connect(lp).connect(g).connect(ctx.destination);
      src.start();
      audio.ctx = ctx; audio.noise = g;
    } catch { /* audio unavailable */ }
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
    const ctx = audio.ctx, t = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.06, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    g.connect(ctx.destination);
    [[NOTES[i % NOTES.length], 'sine'], [NOTES[i % NOTES.length] * 2, 'triangle']].forEach(([f, type], k) => {
      const o = ctx.createOscillator();
      o.type = type; o.frequency.value = f;
      const og = ctx.createGain(); og.gain.value = k ? 0.25 : 1;
      o.connect(og).connect(g);
      o.start(t); o.stop(t + 1.7);
    });
  }

  soundBtn.addEventListener('click', () => {
    initAudio();
    audio.muted = !audio.muted;
    store.set('sandfall.muted', audio.muted);
    soundBtn.classList.toggle('muted', audio.muted);
  });
  $('newBtn').addEventListener('click', () => startScene(state.scene + 1));
  $('nextBtn').addEventListener('click', () => { initAudio(); startScene(state.scene + 1); });

  // ---------- Boot ----------
  new ResizeObserver(() => layout()).observe(board);
  window.addEventListener('resize', layout);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);

  startScene(store.get('sandfall.scene', 0));

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000) * (window.sandfall ? window.sandfall.speed : 1);
    last = now;
    step(dt);
    drawSand();
    drawFx();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // Exposed for debugging in the console.
  window.sandfall = { state, startScene, speed: 1 };
})();
