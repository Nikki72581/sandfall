/* Sandfall: a calm sand-sorting puzzle.
 *
 * How it plays:
 *  - Carts sit packed in a yard. Each has an arrow; tap it and it rolls that
 *    way if the path is clear (otherwise it bumps and slides back).
 *  - Freed carts join a looping track under the picture (up to 5 at a time).
 *  - As a cart passes under sand of its color, that sand pours down into it.
 *  - Full carts leave the track. Tap a cart on the track to park it on a
 *    siding; tap a parked cart to send it back out.
 *
 * Plain JS, no dependencies. The other files: scenes.js (landscapes, palettes,
 * difficulty, packing the yard), looks.js (themes), runs.js (clean runs and
 * saves per mode) and shared.js (daily streaks and haptics, shared with the
 * other games).
 */
(() => {
  'use strict';
  const { COLS, ROWS, SHADE_STEPS, SHADES, DIRS, TIERS, TIER_IDS, mulberry32, mixRGB, mix, luminance, lerp, clamp,
    difficulty, sceneTitle, journeySpec, dailySpec, practiceSpec, buildPicture, buildLevel } = globalThis.SandScenes;
  const Looks = globalThis.SandLooks, Runs = globalThis.SandRuns, Kit = globalThis.CalmKit;

  // ---------- Tuning ----------
  const TRACK_CAP = 5;                 // carts on the track at once
  const LAP_SECONDS = 6.5;             // time to cross the visible track
  const PULL_RATE = 380;               // grains/sec through a cart's gate
  const FALL_RATE = 110;               // grain steps/sec (how fast sand falls)
  const SLIDE_CHANCE = 0.72;           // how readily grains slide off a slope
  const PLAY_SPEED = 1.5;              // how fast the game's clock runs in play; everything above is before this
  const FAST_FORWARD = 3;              // times that, while an empty spot is held
  const LAST_CARTS = 5;                // with this few left there's nothing to plan, so they race home
  const HYPER = 10, HYPER_CALM = 4;    // times the play speed; the second is for Reduce Motion
  const GATE = 3;                      // gate half-width under a cart, in grains
  const GRAVITY = 1500;                // px/s² for the falling stream
  const START_SIDINGS = 3, MAX_SIDINGS = 6;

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
  const FONT = "'Cozy Manrope', system-ui, sans-serif";

  // ---------- Helpers ----------
  const ease = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
  const easeOutBack = (t) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;
  const roundRect = (x, y, w, h, r) => Looks.rr(ctx, x, y, w, h, r);
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
    remove(k) { try { localStorage.removeItem(k); } catch { /* private mode */ } },
  };
  function newCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
    return c;
  }

  // A small tile of light and dark specks, laid over sand in the carts.

  // ---------- Theme ----------
  // T holds the colors for everything drawn on the canvas (see looks.js).
  // Reduce Motion on the device turns every decoration off.
  const motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const calm = () => !!motionQuery && motionQuery.matches;
  let look = Looks.lookById(store.get('sandfall.look', 'classic'));
  let T = Looks.tokens(look.id, false);
  let effects = store.get('sandfall.effects', true); // ambient effects
  let largeText = store.get('sandfall.text', 'standard') === 'large';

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
  // `mode` is 'journey', 'daily' or 'practice'. `which` says which scene of it:
  // a scene index, a date, or a practice level (with `tier`).
  const state = {
    mode: 'journey', which: 0, tier: 'easy', title: '',
    scene: 0, palette: null, shades: [], lut: null, hex: [], dark: [], labels: [],
    // grid: 0 = empty, otherwise (role * SHADES + shade) + 1
    grid: new Uint8Array(COLS * ROWS), pressed: null, moving: new Uint8Array(COLS * ROWS),
    dirty: true, stepAcc: 0, parity: 0, sun: { x: 0.8, y: 0.15 },
    carts: [], yard: null, yardW: 0, yardH: 0, hover: null, focus: null,
    sidings: [], ringPhase: 0,
    particles: [], fx: [], bloom: [], waves: [], gold: -1, total: 0, collected: 0, cartsFilled: 0,
    // clean: no bump, no hint, no cart sent back to the yard so far.
    // bonus: this scene started with the extra siding from a streak.
    clean: true, bonus: false, result: null, party: null,
    replay: false,        // a finished Journey scene, opened again from the gallery
    complete: false, lastPct: -1, flow: 0, time: 0, timeScale: 1, fastTarget: 1, paused: false,
    symbols: store.get('sandfall.symbols', false),
  };
  const L = {}; // layout, in CSS pixels

  // The picture lives in a COLS x ROWS buffer, one pixel per grain, and is
  // scaled up crisply when drawn. `ghost` keeps the untouched original.
  let picDirty = true;
  const ghost = newCanvas(COLS * 2, ROWS * 2);
  const shade = newCanvas(COLS, ROWS); // the sand's outline, for the shadow it casts on the back panel

  // Copy the grain grid into the picture buffer. Grains that just moved catch
  // the light for a few frames, which gives flowing sand its shimmer. Open
  // slopes are lit from the top left and shaded on the right.
  let glinting = false;
  //
  // picCode holds what each cell shows: 0 for nothing, otherwise
  // light * TONES + tone + 1, where `light` is one of these.
  const PLAIN = 0, LIT = 1, DIM = 2, GLINT = 3;
  const TONES = 6 * SHADES;
  const picCode = new Uint8Array(COLS * ROWS);
  function renderGrid() {
    if (state.rebuild) return; // the end-of-scene rebuild owns the picture
    const g = state.grid, mv = state.moving;
    let any = false;
    for (let i = 0; i < g.length; i++) {
      const v = g[i];
      if (!v) { picCode[i] = 0; continue; }
      if (mv[i]) { mv[i]--; picCode[i] = GLINT * TONES + v; any = true; continue; }
      const x = i % COLS;
      const light = (i >= COLS && !g[i - COLS]) || (x && !g[i - 1]) ? LIT
        : x < COLS - 1 && !g[i + 1] ? DIM
        : i >= 2 * COLS && !g[i - 2 * COLS] ? GLINT : PLAIN; // just under the surface
      picCode[i] = light * TONES + v;
    }
    glinting = any;
    picDirty = true;
  }

  // ---------- Grains ----------
  // The picture is 180 x 120 cells, and up close each cell is a few real grains
  // of sand: irregular, never in rows, each a little lighter or darker than its
  // neighbours and lit from the top left. Which grain covers which pixel is
  // worked out once per size; after that a frame is one table lookup per pixel.
  const GRAIN_TONES = 16;
  const GRAIN_LIGHT = [-0.17, -0.135, -0.105, -0.08, -0.058, -0.038, -0.02, -0.005, 0.012, 0.032, 0.056, 0.082, 0.112, 0.148, 0.19, 0.42]; // the last is a fleck that catches the light
  const grainMaps = new Map();
  function grainMap(S) { // S: pixels per cell, each way
    if (grainMaps.has(S)) return grainMaps.get(S);
    const W = COLS * S, H = ROWS * S, rnd = mulberry32(17 + S);
    const step = S > 2 ? S / Math.round(S / 2.1) : 1.34; // grains a little over 2 pixels across
    const gw = Math.ceil(W / step) + 2, gh = Math.ceil(H / step) + 2;
    const px = new Float32Array(gw * gh), py = new Float32Array(gw * gh), tone = new Uint8Array(gw * gh), cell = new Uint16Array(gw * gh);
    for (let j = 0, k = 0; j < gh; j++) for (let i = 0; i < gw; i++, k++) {
      px[k] = (i - 0.5 + rnd() * 0.95) * step; py[k] = (j - 0.5 + rnd() * 0.95) * step;
      // a grain may belong to the cell next door, so edges between colors are sandy
      const cx = clamp(((px[k] / S) + (rnd() - 0.5) * 0.7) | 0, 0, COLS - 1), cy = clamp(((py[k] / S) + (rnd() - 0.5) * 0.7) | 0, 0, ROWS - 1);
      cell[k] = cy * COLS + cx;
      tone[k] = rnd() < 0.006 ? GRAIN_TONES - 1 : clamp(Math.round(7.2 + (rnd() + rnd() - 1) * 6.2), 1, GRAIN_TONES - 3);
    }
    const map = new Uint32Array(W * H);
    for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o++) {
      const gi = (x + 0.5) / step + 0.5 | 0, gj = (y + 0.5) / step + 0.5 | 0;
      let best = 0, near = 1e9;
      for (let j = Math.max(0, gj - 1); j <= Math.min(gh - 1, gj + 1); j++) for (let i = Math.max(0, gi - 1); i <= Math.min(gw - 1, gi + 1); i++) {
        const k = j * gw + i, dx = px[k] - x - 0.5, dy = py[k] - y - 0.5, d = dx * dx + dy * dy;
        if (d < near) { near = d; best = k; }
      }
      // rounded: light on its top left, shade on its bottom right
      const side = (px[best] - x - 0.5 + py[best] - y - 0.5) / step;
      const t = tone[best] === GRAIN_TONES - 1 ? GRAIN_TONES - 1 : clamp(Math.round(tone[best] + side * 4.4), 0, GRAIN_TONES - 2);
      map[o] = cell[best] * GRAIN_TONES + t;
    }
    const canvas = newCanvas(W, H), g = canvas.getContext('2d'), img = g.createImageData(W, H);
    const made = { W, H, map, canvas, g, img, out: new Uint32Array(img.data.buffer) };
    grainMaps.set(S, made);
    return made;
  }
  // Every color a pixel can take: what the cell shows, times the grain's own tone.
  function grainColors(pal) {
    const lut = new Uint32Array((4 * TONES + 1) * GRAIN_TONES);
    const lights = [0, 0.2, -0.16, 0.09];
    const toward = (c, p) => c + ((p < 0 ? 0 : 255) - c) * Math.abs(p);
    pal.colors.flatMap(([, hex]) => SHADE_STEPS.map((a) => mixRGB(hex, a))).forEach((rgb, v) => lights.forEach((light, l) => {
      for (let t = 0; t < GRAIN_TONES; t++) lut[(l * TONES + v + 1) * GRAIN_TONES + t] = pack(rgb.map((c) => Math.round(toward(toward(c, light), GRAIN_LIGHT[t]))));
    }));
    return lut;
  }
  function drawGrains(S, codes, lut) {
    const m = grainMap(S), { map, out } = m;
    for (let i = 0; i < out.length; i++) { const k = map[i]; out[i] = lut[codes[k >> 4] << 4 | k & 15]; }
    m.g.putImageData(m.img, 0, 0);
    return m.canvas;
  }
  const pack = ([r, g, b]) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;

  // ---------- Starting a scene ----------
  const specOf = (mode, which, tier) =>
    mode === 'daily' ? dailySpec(which) : mode === 'practice' ? practiceSpec(tier, which) : journeySpec(which);
  const bankKey = () => Runs.bankKey(state.mode, state.tier);
  const bank = () => Runs.parseBank(store.get(bankKey(), null));

  /** The furthest Journey scene reached: the one Continue leads to. */
  const finishedScenes = () => { const d = store.get('sandfall.completed', []); return Array.isArray(d) ? d : []; };
  const journeyPlace = () => Math.max(0, store.get('sandfall.scene', 0) | 0, store.get('sandfall.unlocked', 0) | 0, ...finishedScenes().map((d) => d + 1));

  /** Journey scene `index` (kept short for the browser console and the tests). */
  const startScene = (index, resume = false) => startRun('journey', index, resume);

  function startRun(mode, which, resume = false, tier = state.tier) {
    state.rebuild = null; // before anything draws: the rebuild owns the picture while it's set
    clearTimeout(doneTimer);
    // A finished scene opened again is a side trip: it never moves your place in the Journey.
    const place = journeyPlace();
    Object.assign(state, { mode, which, tier, replay: mode === 'journey' && which < place });
    if (mode === 'journey') { state.scene = which; store.set('sandfall.scene', Math.max(which, place)); }
    const spec = specOf(mode, which, tier);
    const { pal, sun, values, carts, cols, rows } = buildLevel(spec);
    state.title = spec.title;
    state.target = values; // the finished picture, for the rebuild at the end
    state.palette = pal;
    state.sun = sun;

    const tones = pal.colors.flatMap(([, hex]) => SHADE_STEPS.map((a) => mixRGB(hex, a)));
    state.shades = tones.map(([r, g, b]) => `rgb(${r},${g},${b})`);
    state.lut = grainColors(pal);
    state.hex = pal.colors.map((c) => c[1]);
    state.labels = pal.colors.map((c) => c[0]);
    state.dark = pal.colors.map(([, h]) => mix(h, luminance(h) > 0.75 ? -0.45 : -0.22));

    state.grid.set(values);
    state.moving.fill(0);
    state.dirty = true;
    state.stepAcc = 0;
    renderGrid();
    const gctx = ghost.getContext('2d');
    gctx.clearRect(0, 0, ghost.width, ghost.height);
    gctx.drawImage(drawGrains(2, picCode, state.lut), 0, 0);

    state.yardW = cols; state.yardH = rows;
    state.yard = new Array(cols * rows).fill(null);
    state.carts = carts.map((c, i) => ({
      id: i, role: c.role, cap: c.cap, len: c.len,
      hx: c.hx, hy: c.hy, dir: c.dir, cells: c.cells,
      filled: 0, reserved: 0, acc: 0, settle: 0,
      intro: c.intro,
      state: 'yard', shake: 0, anim: null, ring: 0, siding: -1, x: 0, y: 0, alpha: 1,
    }));
    for (const c of state.carts) for (const [x, y] of c.cells) state.yard[y * cols + x] = c;

    state.clean = true;
    state.bonus = mode !== 'daily' && bank().siding > 0; // earned by three clean runs in a row
    state.sidings = new Array(START_SIDINGS + (state.bonus ? 1 : 0)).fill(null);
    state.particles = [];
    state.fx = [];
    state.bloom = []; state.waves = []; state.gold = -1;
    state.result = state.party = null;
    state.hover = state.focus = null;
    dropPress();
    state.total = COLS * ROWS;
    state.collected = 0;
    state.cartsFilled = 0;
    state.complete = false;
    state.lastPct = -1;
    state.ringPhase = 0;
    state.time = 0;
    hint.until = 0;

    barFill.style.background = `linear-gradient(90deg, ${state.hex[1]}, ${state.hex[4]}, ${state.hex[5]})`;
    doneEl.hidden = true;
    layout();
    if (resume) {
      const saved = loadSave();
      if (saved) { if (!applySave(saved)) clearSave(); } // unreadable or from an older version: start fresh
      else if (mode === 'daily' && solvedDays().includes(which)) showFinished();
    }
    updateHeader();
    updateProgress();
    lastSaveSig = saveSignature();
  }

  /** A solved daily: the finished picture over a yard in bloom. */
  function showFinished() {
    for (const c of state.carts) { c.state = 'gone'; c.done = true; c.filled = c.reserved = c.cap; }
    state.yard.fill(null);
    state.collected = state.total;
    state.cartsFilled = state.carts.length;
    state.complete = true;
    state.dirty = false;
    plantBloom('calm');
    state.bloom.forEach((b) => { b.t = 9; });
  }

  // The scene's name under the title, in a shorter form if the screen is narrow.
  function showSceneName() {
    const el = $('sceneName'), name = state.title;
    const forms = state.mode === 'daily' ? [`Daily · ${Kit.dayName(state.which, true)}`]
      : state.mode === 'practice' ? [`Practice ${state.which} · ${TIERS[state.tier].name}`, `${TIERS[state.tier].name} ${state.which}`]
      : [`Scene ${state.scene + 1} · ${name}`, `${state.scene + 1} · ${name}`, `Scene ${state.scene + 1}`];
    for (const f of forms) { el.textContent = f; if (el.scrollWidth <= el.clientWidth) break; }
  }
  // The name, and the little gold frame that stays lit while the run is clean.
  function updateHeader() {
    showSceneName();
    const el = $('cleanMark'), on = state.clean;
    el.hidden = state.mode === 'daily';
    el.classList.toggle('off', !on);
    el.setAttribute('aria-label', on ? 'Clean run so far. Finish this way for a gold frame.' : 'No gold frame this time. Restart the scene for another go.');
    el.title = on ? 'Clean run so far' : 'Not a clean run this time';
  }
  function spoilClean() {
    if (!state.clean) return;
    state.clean = false;
    updateHeader();
  }

  // ---------- Layout ----------
  // The board is laid out in "design units" sized for a desktop-height
  // screen, then the whole thing is scaled down evenly on smaller screens.
  // That keeps the picture, track, carts, yard and sidings in proportion
  // instead of squeezing whatever is left over into the yard.
  const DESIGN_H = 780, DESIGN_MIN_W = 400;
  let maxSharpness = 3; // device pixels per CSS pixel; lowered on a device that can't keep up
  const FRAME_W = 11; // how wide the picture frame is
  function layout() {
    const cssW = stage.clientWidth, cssH = stage.clientHeight;
    if (!cssW || !cssH) return;
    const dpr = Math.min(maxSharpness, window.devicePixelRatio || 1);
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    // Short and wide (a phone held sideways, a low window): two halves side by side.
    const wide = cssH < 520 && cssW > cssH * 1.7;
    const scale = wide ? Math.min(1, cssH / WIDE_H, cssW / WIDE_MIN_W) : Math.min(1, cssH / DESIGN_H, cssW / DESIGN_MIN_W);
    const W = cssW / scale, H = cssH / scale;
    L.W = W; L.H = H; L.dpr = dpr; L.scale = scale; L.wide = wide; L.yardEdge = 0;
    if (wide) { layoutWide(W, H - 6); finishLayout(); return; } // 6: the yard's border reaches past its edge

    // Picture gets up to ~38% of the height (less on very short screens, so the
    // carts stay tappable), limited by width.
    const cell = Math.min((W - 8 - 2 * FRAME_W) / COLS, (H * (scale < 0.7 ? 0.32 : 0.38)) / ROWS);
    L.cell = cell;
    L.picW = cell * COLS; L.picH = cell * ROWS;
    L.frameW = L.picW + 2 * FRAME_W; L.frameH = L.picH + 2 * FRAME_W;
    L.frameX = Math.round((W - L.frameW) / 2); L.frameY = 4;
    L.picX = L.frameX + FRAME_W; L.picY = L.frameY + FRAME_W;

    // Track and yard. Track carts use the yard's own cell size, so a cart is
    // exactly the same size on the track as in the yard. The lane height
    // depends on that size and the yard gets what's left, so settle the two
    // together over a few passes.
    L.trackX0 = L.frameX - 1; L.trackX1 = L.frameX + L.frameW + 1;
    L.trackLen = L.trackX1 - L.trackX0;
    L.tunW = 24;                                      // tunnel hood over each end of the lane
    L.sidingH = 60;
    L.sidingY = H - L.sidingH - 2;
    const yardBottom = L.sidingY - 22;                // room for the SIDINGS label
    const placeLane = (gt) => {
      L.gt = gt;
      L.xOff = 1.5 * gt + 4;                          // so carts start and end inside a tunnel
      L.ringVisible = L.trackLen + 2 * L.xOff;
      // a loop long enough for five of the longest carts end to end
      L.ringLen = Math.max(L.ringVisible * 1.25, TRACK_CAP * (3 * gt + 12));
      L.laneH = gt + 6;
      L.trackY = L.frameY + L.frameH + 17 + L.laneH / 2; // centre line of the lane (room for the symbol key above)
      L.pillY = L.trackY + L.laneH / 2 + pillDrop();
      return L.pillY + Math.max(15, labelSize(14) * 0.72 + 3);                            // top of the yard
    };
    const yardCell = (yardTop) =>
      Math.max(18, Math.floor(Math.min((L.frameW - 22) / state.yardW, (yardBottom - yardTop - 22) / state.yardH, 52)));
    let g = 34;
    for (let pass = 0; pass < 4; pass++) {
      const next = yardCell(placeLane(g));
      if (next === g) break;
      g = next;
    }
    let yardTop = placeLane(g);
    g = Math.min(g, yardCell(yardTop));
    yardTop = placeLane(g);
    L.g = g;
    L.yardW = g * state.yardW; L.yardH = g * state.yardH;
    L.yardX = Math.round((W - L.yardW) / 2);
    L.yardY = Math.round(yardTop + (yardBottom - yardTop - L.yardH) / 2);
    L.ground = { x: L.frameX + 1, y: yardTop, w: L.frameW - 2, h: yardBottom - yardTop };
    finishLayout();
  }

  // Sideways: the picture, track and sidings on the left, the yard at full
  // height on the right, so the carts come out more than twice as big.
  const WIDE_H = 430, WIDE_MIN_W = 900;
  function layoutWide(W, H) {
    const gap = 26, half = Math.min((W - gap) / 2, 620);
    const g = Math.max(18, Math.floor(Math.min((half - 22) / state.yardW, (H - 26) / state.yardH, 52)));
    L.g = L.gt = g;
    L.laneH = g + 6; L.tunW = 24; L.sidingH = 60;
    const below = 17 + L.laneH + 41 + 24 + L.sidingH + 2; // track, its pill, the label and the sidings
    const cell = Math.min((half - 8 - 2 * FRAME_W) / COLS, (H - 4 - 2 * FRAME_W - below) / ROWS);
    L.cell = cell;
    L.picW = cell * COLS; L.picH = cell * ROWS;
    L.frameW = L.picW + 2 * FRAME_W; L.frameH = L.picH + 2 * FRAME_W;
    const yardW = Math.max(g * state.yardW + 22, Math.min(half, L.frameW));
    L.frameX = Math.round((W - L.frameW - gap - yardW) / 2); L.frameY = 4;
    L.picX = L.frameX + FRAME_W; L.picY = L.frameY + FRAME_W;
    L.trackX0 = L.frameX - 1; L.trackX1 = L.frameX + L.frameW + 1;
    L.trackLen = L.trackX1 - L.trackX0;
    L.xOff = 1.5 * g + 4;
    L.ringVisible = L.trackLen + 2 * L.xOff;
    L.ringLen = Math.max(L.ringVisible * 1.25, TRACK_CAP * (3 * g + 12));
    L.trackY = L.frameY + L.frameH + 17 + L.laneH / 2;
    L.pillY = L.trackY + L.laneH / 2 + pillDrop();
    L.sidingY = H - L.sidingH - 2;
    L.ground = { x: L.frameX + L.frameW + gap, y: 4, w: yardW, h: H - 6 };
    L.yardW = g * state.yardW; L.yardH = g * state.yardH;
    L.yardX = Math.round(L.ground.x + (yardW - L.yardW) / 2);
    L.yardY = Math.round(L.ground.y + (L.ground.h - L.yardH) / 2);
    L.yardEdge = L.ground.x - 4; // carts leaving to the left go out of sight here, not across the picture
  }

  function finishLayout() {
    stage.style.setProperty('--coach-right', L.wide ? `${Math.round((L.W - L.ground.x) * L.scale + 8)}px` : '12px');
    // What the menu shows above its title: the picture and the track.
    stage.dataset.focus = [L.frameX - 10, -6, L.frameW + 20, L.trackY + L.laneH / 2 + 24].map((v) => Math.round(v * L.scale)).join(' ');
    layoutSidings();
    sprites.clear();
    if (state.bloom.length) { const was = state.bloom; plantBloom(state.party || 'calm'); state.bloom.forEach((b, i) => { b.t = was[i].t; }); }
  }
  function layoutSidings() {
    const n = state.sidings.length;
    const w = Math.min(3 * L.gt + 18, (L.frameW - (n - 1) * 8) / n);
    const total = n * w + (n - 1) * 8;
    L.sidingW = w;
    L.sidingX = L.wide ? L.frameX + (L.frameW - total) / 2 : (L.W - total) / 2;
    layers = null;
  }
  const sidingCenter = (i) => [L.sidingX + i * (L.sidingW + 8) + L.sidingW / 2, L.sidingY + L.sidingH / 2 - 5];
  const ringX = (ring) => L.trackX0 + 12 - L.xOff + ring;      // lane position -> x
  const entrance = () => [L.trackX0 - 6, L.trackY];

  const sideW = (c) => c.len * L.gt - 7;                       // length of a cart on the track
  const sidingScale = (c) => Math.min(1, (L.sidingW - 16) / (c.len * L.gt));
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

  // Is this point close to the edge of a yard cart? `reach` is in CSS pixels.
  function nearYardCart(c, x, y, reach) {
    const b = cartBox(c, L.g), [cx, cy] = yardCenter(c), r = reach / L.scale;
    return Math.abs(x - cx) < b.w / 2 + r && Math.abs(y - cy) < b.h / 2 + r;
  }
  // What a finger meant. Carts are narrow on a phone, so a tap that lands on a
  // blocked cart, but right beside one that is free to leave, takes the free one.
  // A mouse points exactly, so it gets exactly what is under it.
  const FORGIVE = 8; // CSS pixels
  function meant(x, y, touch) {
    const hit = hitTest(x, y);
    if (!touch || !hit || hit.kind !== 'yard' || freeToLeave(hit.c)) return hit;
    const near = state.carts.filter((c) => c !== hit.c && c.state === 'yard' && nearYardCart(c, x, y, FORGIVE) && freeToLeave(c));
    if (near.length === 1) return { kind: 'yard', c: near[0] };
    return near.length ? { ...hit, unsure: true } : hit; // two would be a guess, so the bump is free
  }

  // A cart answers when the finger lifts, so a press can be taken back by sliding away.
  const SLIDE_OFF = 14; // CSS pixels
  let press = null;     // { id, hit, x, y }
  function dropPress() { press = null; state.pressed = null; }

  // Press and hold an empty spot to fast-forward; let go to ease back.
  // The last few carts all fit on the track, so nothing can jam: they race, wherever they are.
  // Also when the yard and sidings are empty, whatever the count.
  const windingDown = () => !state.complete && tut.step < 0 && (state.carts.filter((c) => !c.done).length <= LAST_CARTS
    || !state.carts.some((c) => ['yard', 'bump', 'siding', 'toSiding', 'toYard'].includes(c.state)));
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
    if (press || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const hit = meant(...pointerPos(e), e.pointerType !== 'mouse');
    state.focus = null;
    if (!hit) {
      holdId = e.pointerId;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* older browsers */ }
      state.fastTarget = FAST_FORWARD;
      return;
    }
    press = { id: e.pointerId, hit, x: e.clientX, y: e.clientY };
    state.pressed = hit.c; // drawn lifted while it's held
    try { canvas.setPointerCapture(e.pointerId); } catch { /* older browsers */ }
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!press || press.id !== e.pointerId) return;
    const { kind, c, unsure } = press.hit;
    dropPress();
    initAudio(); // touch screens only allow sound from the moment the finger lifts
    if (state.complete || state.paused) return;
    // The cart may have moved on by itself meanwhile.
    if (kind === 'siding') tapSiding(c);
    else if (kind === 'track' && c.state === 'track') tapTrack(c);
    else if (kind === 'yard' && c.state === 'yard') tapYard(c, unsure);
  });
  canvas.addEventListener('pointercancel', (e) => { if (press && press.id === e.pointerId) dropPress(); });
  window.addEventListener('blur', dropPress);
  canvas.addEventListener('pointermove', (e) => {
    if (press && press.id === e.pointerId && Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLIDE_OFF) dropPress();
    if (e.pointerType === 'touch') return;
    const hit = state.complete ? null : hitTest(...pointerPos(e));
    state.hover = hit && hit.kind === 'yard' ? hit.c : null;
    canvas.style.cursor = hit ? 'pointer' : 'default';
  });
  canvas.addEventListener('pointerleave', () => { state.hover = null; });

  function trackCount() {
    return state.carts.filter((c) => ['exiting', 'rolling', 'queued', 'track'].includes(c.state)).length;
  }

  // `unsure`: a finger landed between carts, so a bump doesn't end a clean run.
  function tapYard(c, unsure = false) {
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
      if (!unsure) spoilClean();
      buzz('blocked');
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
    buzz('clear');
    const [sx, sy] = yardCenter(c);
    c.x = sx; c.y = sy;
    c.state = 'exiting';
    c.anim = { phase: 'straight', heading: HEADINGS[c.dir], v: 150, vertical: c.dir === 0 || c.dir === 2 };
  }

  function tapTrack(c) {
    buzz('undo');
    const i = state.sidings.indexOf(null);
    if (i < 0) { // sidings full: it goes back to its old yard spot (always free, path still clear)
      c.state = 'toYard';
      c.anim = { phase: 'track', boost: L.trackLen / LAP_SECONDS };
      spoilClean();
      flashHint('SIDINGS FULL · CART SENT BACK TO THE YARD');
      cartSentHome();
      return;
    }
    state.sidings[i] = c;
    c.siding = i;
    c.state = 'toSiding';
    flashHint('PARKING THIS ONE');
    c.anim = { phase: 'track', boost: L.trackLen / LAP_SECONDS };
  }

  function tapSiding(c) {
    if (c.state !== 'siding') return;
    if (trackCount() >= TRACK_CAP) { flashHint('THE TRACK IS FULL'); return; }
    state.sidings[c.siding] = null;
    c.siding = -1;
    buzz('clear');
    c.state = 'rolling';
    c.anim = { v: 40, dirX: L.wide || c.x < L.W / 2 ? -1 : 1, s: sidingScale(c) };
  }

  // Arc a cart to a new spot. s0/s1 scale it on the way (sidings are
  // ---------- Driving ----------
  const HEADINGS = [-Math.PI / 2, 0, Math.PI / 2, Math.PI]; // up, right, down, left
  const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  const offScreen = (c, m) => (L.yardEdge && c.state === 'exiting' && c.x < L.yardEdge - m) || c.x < -m || c.x > L.W + m || c.y < -m || c.y > L.H + m;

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

  function settle(dt, show) {
    if (!state.dirty) { state.stepAcc = 0; if (glinting && show) renderGrid(); return; }
    state.stepAcc += FALL_RATE * dt;
    let moved = false, n = 0;
    while (state.stepAcc >= 1) {
      state.stepAcc -= 1;
      moved = settlePass() || moved;
      if (++n > 60) { state.stepAcc = 0; break; }
    }
    if (n && !moved) state.dirty = false;
    if (show) renderGrid();
  }

  // At high speed a frame is several short steps, so grains and carts never skip past each other.
  const LONGEST_STEP = 0.05;
  function advance(dt) {
    const n = Math.max(1, Math.ceil(dt / LONGEST_STEP - 1e-6));
    for (let i = 1; i <= n; i++) {
      const last = i === n || state.collected + state.particles.length >= state.total;
      step(dt / n, last);
      if (state.complete) return; // the celebration starts on a frame of its own
    }
  }

  // show: draw the sand as it now lies. Only the last step of a frame needs to.
  function step(dt, show = true) {
    state.time += dt;
    settle(dt, show);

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
            a.target = !L.wide && c.x < L.W / 2 ? Math.PI : 0;
          }
          if (a.phase === 'turn') {
            const diff = angleDiff(a.target, a.heading), turn = d / (L.g * 0.9);
            if (Math.abs(diff) <= turn) { a.heading = a.target; a.phase = 'out'; }
            else a.heading += Math.sign(diff) * turn;
          }
          c.x += Math.cos(a.heading) * d;
          c.y += Math.sin(a.heading) * d;
          if (offScreen(c, c.len * L.g)) { joinQueue(c); c.anim = null; }
          break;
        }
        case 'rolling': {
          const a = c.anim;
          a.v = Math.min(520, a.v + 800 * dt);
          c.x += a.dirX * a.v * dt;
          if (offScreen(c, 60)) { joinQueue(c); c.anim = null; }
          break;
        }
        case 'toSiding': {
          const a = c.anim;
          if (a.phase === 'track') {
            if (driveIntoTunnel(c, dt)) {
              const [sx, sy] = sidingCenter(c.siding);
              a.phase = 'in'; a.t = 0; a.x0 = L.wide ? -60 : L.W + 60; a.tx = sx;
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
        case 'queued': {
          const [ex, ey] = entrance(); c.x = ex; c.y = ey;
          // first come, first served
          if (!state.carts.some((o) => o.state === 'queued' && o.turn < c.turn) && entranceFree(c)) { c.state = 'track'; c.ring = 0; c.since = state.time; rumble(c.len); }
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
          c.x += (L.wide ? -1 : 1) * c.anim.v * dt; // sideways, the yard is in the way on the right
          if (offScreen(c, 80)) c.state = 'gone';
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
        if (effects && !calm() && Math.random() < 0.035) {
          state.fx.push({ kind: 'dust', x: tx, y: ty, vx: (Math.random() - 0.5) * 40, vy: -15 - Math.random() * 25,
            g: 60, life: 1, dur: 0.45 + Math.random() * 0.3, size: 0.8 + Math.random(), color: p.color });
        }
        if (c.filled === c.cap) finishCart(c);
        continue;
      }
    }

    // Sparkles, dust and the theme's pieces
    const fx = state.fx;
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      if (f.delay > 0) { f.delay -= dt; continue; }
      f.life -= dt / f.dur;
      if (f.life <= 0) { fx[i] = fx[fx.length - 1]; fx.pop(); continue; }
      f.vy += f.g * dt;
      f.vx *= 1 - Math.min(1, dt * 1.5);
      if (f.drag) { f.vy *= 1 - Math.min(1, dt * f.drag); f.x += Math.cos(f.sway + f.life * 9) * 14 * dt; } // flutters
      f.x += f.vx * dt; f.y += f.vy * dt;
      if (f.spin) f.rot += f.spin * dt;
    }
    for (const b of state.bloom) b.t += dt;
    for (const r of state.waves) r.t += dt;
    if (state.gold >= 0) state.gold += dt;

    if (!state.complete && state.collected >= state.total) finishScene();
    const rebuildPour = stepRebuild(dt);

    if (arrivals) updateProgress();
    updateAudio(arrivals + rebuildPour, dt);
    checkStuck(dt);
    setHint();
  }

  let turns = 0;
  function joinQueue(c) { c.state = 'queued'; c.turn = ++turns; }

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
    if (!effects || calm()) return;
    for (let i = 0; i < 5; i++) pushPiece(x + (Math.random() - 0.5) * 30, y, (Math.random() - 0.5) * 90, -60 - Math.random() * 50, 5 + Math.random() * 3, 1.1 + Math.random() * 0.5);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4, sp = 40 + Math.random() * 50;
      state.fx.push({ kind: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20, g: 40,
        life: 1, dur: 0.6 + Math.random() * 0.4, size: 2 + Math.random() * 2,
        color: i % 3 ? state.hex[role] : '#fff8e8' });
    }
  }

  // ---------- Scene complete ----------
  // When the last cart fills, sand rains back into the empty frame and settles
  // into the finished picture, bottom rows first, while the empty yard below
  // comes into bloom in the theme's own shapes. Then a wash of light, a
  // shower of pieces, and the result card. Tapping skips ahead. The picture is
  // rebuilt in the 180x120 pixel buffer (one pass over the grains a frame), so
  // it's cheap on phones.
  //
  // A clean run gets a gold frame and more of everything; three in a row and
  // beyond get a second wave. Reduce Motion fades the picture in instead and
  // skips the rest. With Ambient effects off there are no flying pieces.
  const REBUILD_SECONDS = 2.8, REBUILD_FALL = 0.32, REBUILD_DROP = 22; // fall time (s) and distance (grains)
  const PARTY = {
    calm:    { bloom: 16, pieces: 60, waves: 1, wait: 1000 },
    perfect: { bloom: 24, pieces: 95, waves: 1, wait: 1700 },
    streak:  { bloom: 32, pieces: 85, waves: 2, wait: 2100 },
  };
  let doneTimer = 0;

  /** The last grain is in. Everything is settled here, so closing the app during the rebuild loses nothing. */
  function finishScene() {
    state.complete = true;
    clearSave();
    let streak = 0;
    if (state.mode === 'daily') {
      store.set('sandfall.daily.completed', Kit.completedDates([...solvedDays(), state.which]));
    } else {
      state.result = Runs.finishRun(bank(), state.clean, state.bonus);
      store.set(bankKey(), state.result.next);
      streak = state.result.next.streak;
    }
    if (state.mode === 'practice') store.set(practiceKey(state.tier), state.which + 1);
    if (state.mode === 'journey') {
      const done = new Set(store.get('sandfall.completed', []));
      done.add(state.scene);
      store.set('sandfall.completed', [...done]);
      store.set('sandfall.unlocked', Math.max(store.get('sandfall.unlocked', 0), state.scene + 1));
      store.set('sandfall.scene', journeyPlace()); // reopening goes on to the next new scene
      if (state.clean) store.set('sandfall.gold', [...new Set([...goldScenes(), state.scene])]);
    }
    if (window.Cozy) window.Cozy.levelDone(state.mode === 'journey' ? state.scene + 1 : 0, { mode: state.mode, tier: state.tier });
    state.party = Runs.tierOf(!!state.result && state.clean, streak);
    endTutorial(false);
    startRebuild();
  }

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
    state.hover = state.focus = null;
    plantBloom(state.party);
  }
  function finishRebuild() {
    const rb = state.rebuild;
    if (!rb || rb.done) return;
    rb.done = true;
    rb.t = REBUILD_SECONDS;
    paintRebuild();
    celebrate();
    buzz(state.party === 'calm' ? 'complete' : state.party);
    doneTimer = setTimeout(showComplete, calm() ? 500 : PARTY[state.party].wait);
  }
  // Returns a pour rate for the sand sound while it runs.
  function stepRebuild(dt) {
    const rb = state.rebuild;
    if (!rb || rb.done) return 0;
    rb.t += calm() ? dt * 2.5 : dt;
    if (rb.t >= REBUILD_SECONDS) { finishRebuild(); return 0; }
    paintRebuild();
    const e = Math.sin(Math.PI * Math.min(1, rb.t / REBUILD_SECONDS));
    return 9 * e * (dt / (1 / 60)); // about as loud as a cart filling
  }
  function paintRebuild() {
    const { t, arrive, done } = state.rebuild;
    const tv = state.target;
    picCode.fill(0);
    if (calm() || done) { // the finished picture (drawPicture fades it in)
      for (let i = 0; i < tv.length; i++) picCode[i] = tv[i];
      picDirty = true;
      return;
    }
    for (let i = 0; i < tv.length; i++) {
      const a = arrive[i];
      if (t >= a) { if (!picCode[i]) picCode[i] = tv[i]; continue; }
      const left = a - t;
      if (left > REBUILD_FALL) continue;
      // still falling: drawn a few rows above where it will land, catching the light
      const j = i - Math.round((left / REBUILD_FALL) ** 2 * REBUILD_DROP) * COLS;
      if (j >= 0 && !picCode[j]) picCode[j] = GLINT * TONES + tv[i];
    }
    picDirty = true;
  }

  // Things spring up across the empty yard as the picture fills above it,
  // scattered evenly and in this scene's own colors.
  function plantBloom(tier) {
    const { x, y, w, h } = L.ground, n = PARTY[tier].bloom, rnd = mulberry32(Math.round(state.sun.x * 1e6));
    const cols = Math.max(3, Math.round(Math.sqrt(n * w / h))), rows = Math.ceil(n / cols);
    const cw = (w - 24) / cols, ch = (h - 22) / rows, spots = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const s = Math.min(58, Math.max(26, Math.min(cw, ch) * (0.72 + rnd() * 0.34)));
      const px = x + 12 + (c + 0.5 + (r % 2 ? 0.22 : -0.22) + (rnd() - 0.5) * 0.34) * cw, py = y + 11 + (r + 0.5 + (rnd() - 0.5) * 0.34) * ch;
      spots.push({
        x: clamp(px, x + s * 0.55, x + w - s * 0.55), y: clamp(py, y + s * 0.5, y + h - s * 0.5), s, kind: (rnd() * 6) | 0, role: (rnd() * 6) | 0,
        a: (rnd() - 0.5) * 0.7, t: calm() ? 9 : -(0.5 + (1 - r / rows) * 1.1 + rnd() * 1),
      });
    }
    state.bloom = spots;
  }

  // A shower of the theme's pieces lifts off the picture and drifts down.
  function celebrate() {
    for (const b of state.bloom) b.t = Math.max(b.t, -Math.random() * 0.3);
    if (state.party !== 'calm') state.gold = calm() ? 9 : 0;
    if (calm()) return;
    const p = PARTY[state.party];
    for (let i = 0; i < p.waves; i++) state.waves.push({ t: -i * 0.5 });
    if (!effects) return;
    for (let wave = 0; wave < p.waves; wave++) {
      for (let i = 0; i < p.pieces; i++) {
        const side = Math.random() * 2 - 1;
        pushPiece(L.frameX + L.frameW / 2 + side * L.frameW * 0.5, L.frameY + L.frameH * (0.15 + Math.random() * 0.8), side * 70 + (Math.random() - 0.5) * 60, -70 - Math.random() * 130,
          6 + Math.random() * 6, 2.6 + Math.random() * 1.6, wave * 0.6 + Math.random() * 0.35);
      }
    }
  }
  // One theme piece that flutters down.
  function pushPiece(x, y, vx, vy, size, dur, delay = 0) {
    const p = Looks.PIECES[look.id];
    const colors = (T.dark ? p.dark : p.light).length ? (T.dark ? p.dark : p.light) : state.hex;
    state.fx.push({ kind: 'piece', shape: p.shapes[(Math.random() * p.shapes.length) | 0], color: colors[(Math.random() * colors.length) | 0],
      x, y, vx, vy, g: p.fall * 2, drag: 1.1, sway: Math.random() * 6, life: 1, dur, delay, size, rot: Math.random() * 6, spin: (Math.random() - 0.5) * 5 });
  }

  // If the track is full, every siding is taken, and nothing on the track
  // can collect, open a new siding so the player is never stuck.
  // The same goes for a puzzle that only shuffles: eight carts sent home with
  // next to no sand collected in between.
  let stuckTimer = 0, sentHome = 0, sandThen = 0;
  function openSiding() {
    state.sidings.push(null);
    layoutSidings();
    stuckTimer = sentHome = 0;
    flashHint('A NEW SIDING OPENED');
  }
  function cartSentHome() {
    if (Math.abs(state.collected - sandThen) > 200) { sentHome = 0; sandThen = state.collected; }
    if (++sentHome >= 8 && state.sidings.length < MAX_SIDINGS) openSiding();
  }
  function checkStuck(dt) {
    const onTrack = state.carts.filter((c) => c.state === 'track');
    const stuck = onTrack.length >= TRACK_CAP && !state.sidings.includes(null) &&
      !onTrack.some((c) => c.reserved < c.cap && roleExposed(c.role));
    stuckTimer = stuck ? stuckTimer + dt : 0;
    if (stuckTimer > 2.5 && state.sidings.length < MAX_SIDINGS) openSiding();

    // Not stuck, but nearly: a full track that has hardly collected anything
    // for a while. Say why, without counting it as asking for a hint.
    if (onTrack.length < TRACK_CAP || state.collected - slowFrom >= state.total * SLOW_SHARE || state.collected < slowFrom || tut.step >= 0) { slowTimer = 0; slowFrom = state.collected; }
    else if ((slowTimer += dt) > SLOW_SECONDS) { slowTimer = 0; slowFrom = state.collected; nudge(); }
  }
  const SLOW_SECONDS = 10, SLOW_SHARE = 0.01; // less than 1% of the picture in this long is slow going
  let slowTimer = 0, slowFrom = 0;
  function nudge() {
    if (!state.sidings.includes(null)) { flashHint('SLOW GOING · THE LIGHT BULB CAN SUGGEST A MOVE'); return; } // moving a cart now could cost a clean run, so let the player choose
    const h = findHint();
    if (h.kind !== 'track') return; // nothing waiting would do better
    showHint(h);
  }

  // ---------- Hints & progress ----------
  let hintFlashUntil = 0;
  // Messages read as ordinary writing, not capitals.
  const sentence = (text) => text.toLowerCase().replace(/(^|· )([a-z])/g, (_, before, letter) => before + letter.toUpperCase());
  function flashHint(text, ms = 2400) {
    hintFlashUntil = performance.now() + ms;
    hintEl.textContent = sentence(text);
    hintEl.classList.add('flash');
  }
  function setHint() {
    if (state.complete) {
      const t = state.rebuild && !state.rebuild.done ? 'The sand finds its way home · Tap to skip' : '';
      hintEl.classList.remove('flash');
      if (hintEl.textContent !== t) hintEl.textContent = t;
      return;
    }
    if (performance.now() < hintFlashUntil) return;
    if (tut.step >= 0) { hintEl.classList.remove('flash'); if (hintEl.textContent) hintEl.textContent = ''; return; }
    hintEl.classList.remove('flash');
    if (state.fastTarget > 1) {
      const t = 'Fast forward · Let go to slow down';
      if (hintEl.textContent !== t) hintEl.textContent = t;
      return;
    }
    const onTrack = state.carts.filter((c) => c.state === 'track');
    const jammed = onTrack.length >= TRACK_CAP && !onTrack.some((c) => roleExposed(c.role));
    const anyOut = onTrack.length || state.carts.some((c) => c.state === 'queued');
    const text = jammed
      ? 'No matching sand below · Tap a track cart to move it'
      : anyOut
      ? 'Carts fill as they pass under matching sand'
      : 'Tap a cart · It rolls where its arrow points';
    if (hintEl.textContent !== text) hintEl.textContent = text;
  }
  function updateProgress() {
    const pct = Math.floor((state.collected / state.total) * 100);
    if (pct === state.lastPct) return;
    state.lastPct = pct;
    barFill.style.width = `${pct}%`;
    pctEl.textContent = `${pct}%`;
  }

  // ---------- Ready-made drawings ----------
  // Everything with texture is drawn once into a hidden canvas and then just
  // copied each frame, so phones keep up: the sand simulation needs the time.
  //  - layers: the whole board without carts, the glass, the tunnel hoods and
  //    the gold frame. Thrown away on a new size, theme, scene or siding.
  //  - sprites: carts, yard flowers and flying pieces, made when first needed.
  let layers = null;
  const sprites = new Map();
  function layer(x, y, w, h, paint) {
    const k = L.dpr * L.scale, c = newCanvas(w * k, h * k), g = c.getContext('2d');
    g.setTransform(k, 0, 0, k, -x * k, -y * k);
    paint(g);
    return { c, x, y, w: c.width / k, h: c.height / k };
  }
  const put = (l) => ctx.drawImage(l.c, l.x, l.y, l.w, l.h);
  function buildLayers() {
    const { frameX: fx, frameY: fy, frameW: fw, frameH: fh, ground: G } = L, off = (L.gt - 6.5) / 2 - 0.5;
    const hoodH = L.laneH + 12, hoods = [[L.trackX0 - 3, 1], [L.trackX1 + 3 - L.tunW, -1]], room = T.art ? 34 : 10; // the pictures reach further over the track
    layers = {
      board: layer(0, 0, L.W, L.H, (g) => {
        Looks.drawFrame(g, fx, fy, fw, fh, FRAME_W, T);
        Looks.drawLane(g, L.trackX0, L.trackY, L.trackLen, L.laneH, off, T);
        Looks.drawYard(g, G.x, G.y, G.w, G.h, T, { x: L.yardX, y: L.yardY, g: L.g, cols: state.yardW, rows: state.yardH }, 5 + state.yardH);
        state.sidings.forEach((_, i) => Looks.drawSiding(g, L.sidingX + i * (L.sidingW + 8), L.sidingY, L.sidingW, L.sidingH, off * sidingScale({ len: 3 }), T, i));
      }),
      glass: layer(L.picX, L.picY, L.picW, L.picH, (g) => { g.translate(L.picX, L.picY); Looks.drawGlass(g, L.picW, L.picH, T, state.sun); }),
      hoods: hoods.map(([x, side]) => layer(x - room, L.trackY - hoodH / 2 - 10, L.tunW + room * 2, hoodH + 22, (g) => Looks.drawHood(g, x, L.trackY - hoodH / 2, L.tunW, hoodH, side, T))),
      over: T.art ? layer(fx - 10, Math.max(0, fy - 10), fw + 20, fh + 20, (g) => Looks.drawOver(g, fx, fy, fw, fh, T)) : null,
      gold: layer(fx - 12, Math.max(0, fy - 12), fw + 24, fh + 24, (g) => Looks.drawGold(g, fx, fy, fw, fh, FRAME_W, look.id === 'cabin')),
    };
    picDirty = true;
  }
  // A small picture centred on 0,0 and `half` design units to each side.
  function sprite(key, half, paint) {
    let s = sprites.get(key);
    if (!s) { s = layer(-half[0], -half[1], half[0] * 2, half[1] * 2, paint); sprites.set(key, s); }
    return s;
  }
  function cartSprite(role, len, dir) {
    const { w, h } = Looks.cartBox(len, dir, L.g);
    return sprite(`cart${role}${len}${dir}${state.symbols}`, [w / 2 + 16, h / 2 + 16], (g) => Looks.drawCart(g, state.hex[role], len, dir, L.g, T, state.symbols));
  }
  const arrowSprite = (role, len, dir) => {
    const { w, h } = Looks.cartBox(len, dir, L.g);
    return sprite(`arrow${role}${len}${dir}${state.symbols}`, [w / 2, h / 2], (g) => Looks.drawSandArrow(g, state.hex[role], len, dir, L.g, T, state.symbols));
  };
  // The sand in a cart's bin, grain by grain: a mound that spreads from the
  // middle until it fills the corners, lit from the top left like the picture.
  const HEAP_STEPS = 16;
  function heapSprite(role, bw, bh, f) {
    const step = Math.max(1, Math.round(f * HEAP_STEPS));
    return sprite(`heap${role}|${bw.toFixed(1)}|${bh.toFixed(1)}|${step}`, [bw / 2, bh / 2], (g) => {
      const hex = state.hex[role], full = step / HEAP_STEPS, k = 0.22 + Math.sqrt(full) * 0.98;
      const rnd = mulberry32(role * 31 + 7), d = clamp(1.5 / (L.dpr * L.scale) + 0.5, 1.05, 1.7), tones = GRAIN_LIGHT.map((a) => mix(hex, a)).concat(mix(hex, -0.3), mix(hex, 0.26));
      Looks.rr(g, -bw / 2, -bh / 2, bw, bh, 4.5); g.clip();
      const rx = (bw / 2) * k, ry = (bh / 2) * Math.min(1.5, k * 1.12);
      g.fillStyle = 'rgba(50,32,14,0.22)'; g.beginPath(); g.ellipse(0.8, 1.4, rx, ry, 0, 0, Math.PI * 2); g.fill();
      for (let y = -bh / 2; y < bh / 2; y += d * 0.9) for (let x = -bw / 2; x < bw / 2; x += d * 0.9) {
        const px = x + rnd() * d, py = y + rnd() * d, ex = px / rx, ey = py / ry, r = ex * ex + ey * ey + (rnd() - 0.5) * 0.34;
        const n = rnd();
        if (r > 1) continue;
        const slope = -(ex * 0.75 + ey) * Math.min(1, r + 0.25); // up to the light, or away from it
        g.fillStyle = tones[n < 0.02 ? GRAIN_TONES - 1 : clamp(Math.round(7 + slope * 5.5 + (rnd() - 0.5) * 6), 0, GRAIN_TONES - 2)];
        g.fillRect(px - d / 2, py - d / 2, d, d);
      }
    });
  }
  function bloomSprite(b) {
    return sprite(`bloom${b.kind}${b.role}`, [38, 38], (g) => Looks.drawBloom(g, b.kind, 50, state.hex[b.role], T));
  }
  function pieceSprite(shape, color) {
    return sprite(`piece${shape}${color}`, [18, 18], (g) => {
      if (Looks.PIECES[look.id].glow) { g.shadowColor = color; g.shadowBlur = 9; }
      Looks.drawPiece(g, shape, 11, color);
    });
  }

  // ---------- Drawing ----------
  function draw() {
    if (!L.W) return;
    if (!layers) buildLayers();
    const k = L.dpr * L.scale;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, L.W, L.H);
    put(layers.board);
    drawMotes();
    drawPicture();
    if (state.symbols && !state.complete) drawBottomKey();
    drawBloomYard();
    drawYardCarts();
    drawSidings();
    // Carts in motion and on the track
    ctx.save();
    ctx.beginPath(); ctx.rect(L.trackX0 + 10, 0, L.trackLen - 20, L.H); ctx.clip();
    for (const c of state.carts) if (onRails(c)) {
      ctx.globalAlpha = c.state === 'toSiding' || c.state === 'toYard' ? 0.5 : 1; // tapped, and on its way off the track
      drawRideCart(c, c.x, c.y, 1, true);
    }
    ctx.restore();
    drawTunnels();
    drawPill();
    if (L.yardEdge) { // sideways: the yard's own carts stay on its half
      ctx.save();
      ctx.beginPath(); ctx.rect(L.yardEdge, 0, L.W - L.yardEdge, L.H); ctx.clip();
      for (const c of state.carts) drawYardTraffic(c);
      ctx.restore();
    } else for (const c of state.carts) drawYardTraffic(c);
    for (const c of state.carts) {
      if (c.state === 'rolling') drawRideCart(c, c.x, c.y, c.anim.s, false, c.anim.dirX < 0 ? 3 : 1);
      if (c.state === 'rollaway') drawRideCart(c, c.x, c.y, c.anim.s, false);
      if (c.state === 'toSiding' && c.anim.phase === 'in') drawRideCart(c, c.x, c.y, sidingScale(c), true);
    }
    // Falling grains, stretched a little as they speed up
    for (const p of state.particles) {
      ctx.fillStyle = p.color;
      const s = p.size * 0.62, fall = s * (1 + p.t * 1.6), j = p.jx * 0.1; // each is a pinch of three
      ctx.fillRect(p.x - s / 2, p.y - s / 2, s, fall);
      ctx.fillRect(p.x + j + s * 0.5, p.y - s * (2.4 + p.t * 2), s * 0.8, fall);
      ctx.fillRect(p.x - j - s * 0.7, p.y + s * 1.7, s * 0.7, fall);
    }
    drawWaves();
    drawFx();
    drawHighlights();
  }

  // Carts driving out of the yard, or backing into it.
  function drawYardTraffic(c) {
    if (c.state === 'exiting') drawTopCartHeading(c, c.x, c.y, c.anim.heading);
    if (c.state === 'toYard' && c.anim.phase === 'in') {
      ctx.save(); ctx.globalAlpha = Math.min(1, c.anim.t / 0.3);
      drawTopCart(c, c.x, c.y);
      ctx.restore();
    }
  }

  let sand = null; // the picture's grains, ready to copy
  function drawPicture() {
    const { picX: x, picY: y, picW: w, picH: h } = L;
    if (picDirty) {
      // as many pixels per cell as the screen can show, up to 4
      const S = clamp(Math.ceil(w * L.dpr * L.scale / COLS - 0.25), 2, 4);
      sand = drawGrains(S, picCode, state.lut);
      const dg = shade.getContext('2d');
      dg.globalCompositeOperation = 'copy';
      dg.drawImage(sand, 0, 0, shade.width, shade.height);
      dg.globalCompositeOperation = 'source-in';
      dg.fillStyle = `rgb(${T.vignette})`;
      dg.fillRect(0, 0, shade.width, shade.height);
      picDirty = false;
    }
    ctx.save();
    roundRect(x, y, w, h, 8);
    ctx.clip();
    const back = ctx.createLinearGradient(0, y, 0, y + h);
    back.addColorStop(0, T.back[0]); back.addColorStop(1, T.back[1]);
    ctx.fillStyle = back;
    ctx.fillRect(x, y, w, h);
    // A faint memory of the original picture shows where sand has gone.
    ctx.globalAlpha = T.dark || look.id === 'neon' ? 0.15 : 0.13;
    ctx.drawImage(ghost, x, y, w, h);
    const fade = state.rebuild && calm() ? ease(clamp(state.rebuild.t / REBUILD_SECONDS, 0, 1)) : 1;
    // the sand stands a little proud of the back panel, so it casts a shadow
    ctx.globalAlpha = 0.2 * fade;
    ctx.drawImage(shade, x + 1.2, y + 1.6, w, h);
    ctx.drawImage(shade, x + 2.8, y + 4.2, w, h);
    ctx.globalAlpha = fade;
    ctx.drawImage(sand, x, y, w, h);
    ctx.globalAlpha = 1;
    ctx.drawImage(layers.glass.c, x, y, w, h);
    ctx.restore();
    if (state.gold >= 0) drawGoldFrame();
    if (layers.over) put(layers.over);
  }
  // The gold frame fades in, then a glint runs once around it.
  function drawGoldFrame() {
    const t = state.gold, a = ease(clamp(t / 0.9, 0, 1));
    ctx.globalAlpha = a; put(layers.gold); ctx.globalAlpha = 1;
    const k = (t - 0.5) / 1.5;
    if (k <= 0 || k >= 1) return;
    const { frameX: fx, frameY: fy, frameW: w, frameH: h } = L, m = FRAME_W / 2;
    let d = ease(k) * 2 * (w + h), x, y;
    if (d < w) [x, y] = [fx + d, fy + m]; else if ((d -= w) < h) [x, y] = [fx + w - m, fy + d];
    else if ((d -= h) < w) [x, y] = [fx + w - d, fy + h - m]; else [x, y] = [fx + m, fy + h - (d - w)];
    const gr = ctx.createRadialGradient(x, y, 0, x, y, 34);
    gr.addColorStop(0, 'rgba(255,252,230,0.95)'); gr.addColorStop(0.3, 'rgba(255,236,170,0.5)'); gr.addColorStop(1, 'rgba(255,220,120,0)');
    ctx.fillStyle = gr; ctx.fillRect(x - 34, y - 34, 68, 68);
  }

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
    const y = L.frameY + L.frameH + 5;
    for (let i = 0; i < groups.length;) {
      let k = i;
      while (k + 1 < groups.length && groups[k + 1] === groups[i]) k++;
      if (groups[i] >= 0) symbolBadge(groups[i], L.picX + ((i + k + 1) / 2) * GROUP * L.cell, y, 6.6);
      i = k + 1;
    }
  }

  // Labels on the board grow on small screens, where the board itself shrinks.
  const labelSize = (px) => Math.round(px * Math.max(largeText ? 1.2 : 1, Math.min(1.35, 11 / (px * L.scale))) * 10) / 10;

  // How far the pill sits below the lane: clear of the carts' percentages, which grow on small screens and with Large text.
  const pillDrop = () => Math.max(26, 10 + labelSize(13) * 0.38 + labelSize(14) * 0.72);

  // How many carts are on the track: one dot per slot.
  function drawPill() {
    const n = state.complete ? 0 : trackCount();
    const txt = `${n} / ${TRACK_CAP}`;
    ctx.font = `700 ${labelSize(14)}px ${FONT}`;
    const tw = ctx.measureText(txt).width, dot = 8;
    const w = tw + 24 + TRACK_CAP * dot + 4, hh = labelSize(14) * 0.72;
    const px = L.frameX + L.frameW / 2 - w / 2;
    roundRect(px, L.pillY - hh, w, hh * 2, hh);
    ctx.fillStyle = n >= TRACK_CAP ? T.pillFull : T.pill; ctx.fill();
    ctx.strokeStyle = T.pillLine || T.line; ctx.lineWidth = 1; ctx.stroke();
    for (let i = 0; i < TRACK_CAP; i++) {
      ctx.beginPath(); ctx.arc(px + 13 + i * dot, L.pillY, 2.7, 0, Math.PI * 2);
      ctx.fillStyle = i < n ? T.dotOn : T.dotOff; ctx.fill();
    }
    ctx.fillStyle = n >= TRACK_CAP ? T.pillFullText : T.pillText; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(txt, px + 13 + TRACK_CAP * dot + 3, L.pillY + 1);
    // while fast-forwarding, a small double arrow beside the pill
    const ff = clamp((state.timeScale - PLAY_SPEED) / (FAST_FORWARD * PLAY_SPEED - PLAY_SPEED), 0, 1);
    if (ff > 0.05) {
      ctx.save();
      ctx.globalAlpha = ff;
      ctx.fillStyle = T.label;
      const fx = px + w + 8, fy = L.pillY;
      for (const o of [0, 7]) {
        ctx.beginPath(); ctx.moveTo(fx + o, fy - 5); ctx.lineTo(fx + o + 7, fy); ctx.lineTo(fx + o, fy + 5); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
  }

  // The hoods over each end of the lane, and a count of carts waiting to roll
  // out of the left one.
  function drawTunnels() {
    for (const h of layers.hoods) put(h);
    const waiting = state.carts.filter((c) => c.state === 'queued');
    if (waiting.length) {
      const bx = L.trackX0 + 10, by = L.trackY - L.laneH / 2 - 9, hex = state.hex[waiting[0].role];
      ctx.beginPath(); ctx.arc(bx, by, 9, 0, Math.PI * 2);
      ctx.fillStyle = hex; ctx.fill();
      ctx.strokeStyle = T.pill; ctx.lineWidth = 2; ctx.stroke();
      ctx.font = `700 13px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = luminance(hex) > 0.55 ? '#33302b' : '#fffdf9';
      ctx.fillText(String(waiting.length), bx, by + 0.5);
    }
  }

  function drawYardCarts() {
    for (const c of state.carts) {
      if (c.state === 'yard') {
        const [x, y] = yardCenter(c);
        const p = calm() ? 1 : clamp((state.time - c.intro) / 0.45, 0, 1);
        if (p <= 0) continue;
        const s = c.shake > 0 ? Math.sin(c.shake * 60) * 2.5 * (c.shake / 0.35) : 0;
        if (p < 1) {
          // drop in with a little overshoot
          ctx.save();
          ctx.globalAlpha = Math.min(1, p * 2.5);
          drawTopCart(c, x, y - (1 - p) * 10, false, easeOutBack(p));
          ctx.restore();
          continue;
        }
        drawTopCart(c, x + s, y, state.hover === c || state.pressed === c);
      } else if (c.state === 'bump') {
        const u = c.anim.dist * Math.sin(Math.PI * Math.min(1, c.anim.t));
        const [x, y] = yardCenter(c, u);
        drawTopCart(c, x, y);
      }
    }
  }

  // Top view at any heading: draw it at the nearest of the four directions,
  // then rotate by what's left over (used while a cart turns).
  function drawTopCartHeading(c, cx, cy, heading) {
    const k = ((Math.round(heading / (Math.PI / 2)) % 4) + 4) % 4; // 0 right, 1 down, 2 left, 3 up
    const dir = [1, 2, 3, 0][k];
    const rest = angleDiff(heading, HEADINGS[dir]);
    ctx.save();
    ctx.translate(cx, cy); ctx.rotate(rest);
    drawTopCart(c, 0, 0, false, 1, dir);
    ctx.restore();
  }

  // The same cart riding the lane or parked on a siding: heading right (or
  // `dir`), with its fill shown underneath.
  function drawRideCart(c, x, y, s = 1, label = true, dir = 1) {
    drawTopCart(c, x, y, false, s, dir);
    if (label && !c.done && (c.state !== 'track' || (x > L.trackX0 + 26 && x < L.trackX1 - 26))) {
      ctx.font = `700 ${labelSize(13)}px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = c.state === 'track' ? T.label : T.slabText;
      const half = c.state === 'track' ? L.laneH / 2 + 8 : (L.gt * s) / 2 + 8;
      ctx.fillText(`${Math.floor(Math.min(1, c.filled / c.cap) * 100)}%`, x, y + half);
    }
  }

  // A cart from above: its ready-made drawing, the sand heaping up in its bin
  // (which buries the arrow as it fills, except in the yard), then its symbol or a checkmark.
  const IN_YARD = ['yard', 'bump', 'exiting'];
  function drawTopCart(c, cx, cy, lifted = false, scale = 1, dir = c.dir) {
    const g = L.g, s = cartSprite(c.role, c.len, dir);
    const { horiz, w, h } = Looks.cartBox(c.len, dir, g);
    const hex = state.hex[c.role], dark = state.dark[c.role];
    ctx.save();
    ctx.translate(cx, cy - (lifted ? 2 : 0));
    if (lifted) scale *= 1.03;
    if (scale !== 1) ctx.scale(scale, scale);
    put(s);
    const inset = Looks.binInset(g), bw = w - inset * 2, bh = h - inset * 2;
    const f = Math.min(1, c.filled / c.cap);
    if (f > 0) {
      put(heapSprite(c.role, bw, bh, f));
      if (IN_YARD.includes(c.state)) put(arrowSprite(c.role, c.len, dir)); // back in the yard, it still has to say where it rolls
    }
    if (state.symbols) {
      const [dx, dy] = DIRS[dir], symR = Math.min((horiz ? bh : bw) * 0.36, 6.5), back = (horiz ? w : h) * 0.5 - inset - 4 - symR * 1.1;
      symbolBadge(c.role, -dx * back, -dy * back, symR);
    }
    if (c.done) { // full: a checkmark badge
      const r = Math.min(9.5, g * 0.34);
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fillStyle = '#fffdf9'; ctx.fill();
      ctx.strokeStyle = dark; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 0.45, r * 0.02); ctx.lineTo(-r * 0.1, r * 0.38); ctx.lineTo(r * 0.5, -r * 0.36);
      ctx.strokeStyle = mix(hex, luminance(hex) > 0.5 ? -0.6 : -0.1);
      ctx.lineWidth = Math.max(1.8, r * 0.26); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
    }
    ctx.restore();
  }

  function drawSidings() {
    ctx.font = `700 ${labelSize(13)}px ${FONT}`;
    ctx.fillStyle = T.label; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillText('Sidings', L.frameX + L.frameW / 2, L.sidingY - 5);
    for (let i = 0; i < state.sidings.length; i++) {
      const c = state.sidings[i];
      if (c && c.state === 'siding') drawRideCart(c, ...sidingCenter(i), sidingScale(c), true);
    }
  }

  // ---------- Decoration ----------
  // A few of the theme's pieces drift slowly across the board as you play.
  // They pass behind the picture and the carts.
  const motes = Array.from({ length: 14 }, () => ({ x: Math.random(), y: Math.random(), v: 0.6 + Math.random() * 0.8, p: Math.random() * 6, s: 0.3 + Math.random() * 0.35, i: (Math.random() * 99) | 0 }));
  function drawMotes() {
    if (!effects || calm()) return;
    const p = Looks.PIECES[look.id], shapes = p.motes || p.shapes, colors = p.motes ? [T.trim] : T.dark ? p.dark : p.light, t = performance.now() / 1000;
    ctx.save();
    for (const m of motes) {
      const y = ((m.y + (t * m.v) / 70) % 1.1) * L.H - 14, x = m.x * L.W + Math.sin(t * 0.35 * m.v + m.p) * 22;
      ctx.globalAlpha = 0.62;
      ctx.save(); ctx.translate(x, y); ctx.rotate(m.p + t * 0.25 * (m.i % 2 ? 1 : -1)); ctx.scale(m.s, m.s);
      put(pieceSprite(shapes[m.i % shapes.length], colors[m.i % colors.length]));
      ctx.restore();
    }
    ctx.restore();
  }
  function drawBloomYard() {
    for (const b of state.bloom) {
      if (b.t <= 0) continue;
      const p = clamp(b.t / 0.6, 0, 1), s = (b.s / 50) * (p < 1 ? Math.max(0.01, easeOutBack(p)) : 1);
      const sway = calm() ? 0 : Math.sin(state.time * 1.1 + b.x) * 0.05;
      ctx.save();
      ctx.translate(b.x, b.y); ctx.rotate(b.a + sway); ctx.scale(s, s);
      put(bloomSprite(b));
      ctx.restore();
    }
  }
  // A wash of light that rolls down from the picture over the board.
  function drawWaves() {
    for (const w of state.waves) {
      const k = w.t / 1.7;
      if (k <= 0 || k >= 1) continue;
      const y = lerp(L.frameY + L.frameH * 0.4, L.H + 90, ease(k)), h = 110, rgb = mixRGB(state.party === 'calm' ? Looks.PIECES[look.id].ring[T.dark ? 1 : 0] : '#f3cd6a', 0.25).join();
      const gr = ctx.createLinearGradient(0, y - h, 0, y + 26);
      gr.addColorStop(0, `rgba(${rgb},0)`); gr.addColorStop(0.8, `rgba(${rgb},${0.26 * (1 - k * 0.6)})`); gr.addColorStop(0.9, `rgba(255,255,250,${0.26 * (1 - k * 0.6)})`); gr.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = gr;
      const x = L.wide ? L.ground.x : 0, wide = L.wide ? L.ground.w : L.W, top = Math.max(y - h, L.wide ? 0 : L.frameY + L.frameH);
      ctx.fillRect(x, top, wide, h + 26);
    }
  }
  function drawFx() {
    for (const f of state.fx) {
      if (f.delay > 0) continue;
      ctx.globalAlpha = Math.min(1, f.life * (f.kind === 'piece' ? 3 : 1.5));
      if (f.kind === 'piece') {
        const s = f.size / 11 * Math.min(1, (1 - f.life) * 12);
        ctx.save();
        ctx.translate(f.x, f.y); ctx.rotate(f.rot); ctx.scale(s, s * (0.55 + 0.45 * Math.abs(Math.cos(f.rot * 1.3 + f.sway))));
        put(pieceSprite(f.shape, f.color));
        ctx.restore();
        continue;
      }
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
  // Daily and Practice (one per tier) have theirs too: see saveKey in runs.js.
  const SAVE_VERSION = 1;
  const saveKey = () => Runs.saveKey(state.mode, state.mode === 'practice' ? state.tier : state.which);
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
      case 'exiting': case 'rolling': case 'queued': where = 'tunnel'; break;
      default: where = 'done';
    }
    if (filled >= c.cap) where = 'done';
    return [where, filled, +(c.ring / L.ringLen).toFixed(4), c.siding];
  }
  function saveSignature() {
    if (!state.carts.length) return '';
    return state.carts.map((c) => `${c.state[0]}${c.reserved}`).join('') + state.sidings.length + state.clean;
  }
  function saveNow() {
    if (!state.carts.length || state.complete) return;
    if (state.clean && !inProgress()) { lastSaveSig = saveSignature(); return; } // nothing to remember yet
    const carts = state.carts.map(snapshotCart);
    const which = state.mode === 'daily' ? { date: state.which } : state.mode === 'practice' ? { level: state.which } : { scene: state.scene };
    store.set(saveKey(), {
      v: SAVE_VERSION, ...which, fp: fingerprint(), at: Date.now(),
      grid: encodeGrid(state.grid), carts, sidings: state.sidings.length, clean: state.clean, bonus: state.bonus,
    });
    lastSaveSig = saveSignature();
  }
  function clearSave() { store.remove(saveKey()); }
  // The save for the scene being started, if there is one.
  function loadSave() {
    const s = store.get(saveKey(), null);
    const fits = s && (state.mode === 'daily' ? s.date : state.mode === 'practice' ? s.level : s.scene) === state.which;
    return fits && s.v === SAVE_VERSION ? s : null;
  }
  // Saves from before per-scene saving used a single key.
  function migrateOldSave() {
    const old = store.get('sandfall.save', null);
    if (old && typeof old.scene === 'number' && !store.get(Runs.saveKey('journey', old.scene), null)) store.set(Runs.saveKey('journey', old.scene), old);
    store.remove('sandfall.save');
  }
  // How far a saved Journey scene got, as a fraction, without loading it.
  function savedProgress(index) {
    const s = store.get(Runs.saveKey('journey', index), null);
    if (!s || s.v !== SAVE_VERSION || s.scene !== index || !Array.isArray(s.carts)) return 0;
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
      state.clean = s.clean !== false; // saves from before clean runs get the benefit of the doubt
      state.bonus = s.bonus === true;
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
        if (where === 'tunnel' || where === 'siding') { joinQueue(c); return; }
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

  // ---------- Result card ----------
  // It sits low and leaves the finished picture in view.
  function showComplete() {
    const tier = state.party, daily = state.mode === 'daily', r = state.result;
    const count = `${state.total.toLocaleString('en-US')} grains in ${state.cartsFilled} carts.`;
    $('doneEyebrow').textContent = daily ? 'Daily · Complete' : tier === 'calm' ? 'Scene complete' : 'Clean run · Scene complete';
    $('doneTitle').textContent = state.mode === 'practice' ? `${TIERS[state.tier].name} ${state.which}` : state.title;
    $('doneText').textContent = daily ? dailyDoneText(count) : `${count} ${Runs.runMessage(r, goldScenes().length > 0)}`;
    const stale = daily && state.which !== today();
    $('nextBtn').textContent = daily ? (stale ? 'Today\'s scene' : 'Back to menu') : state.mode === 'practice' ? 'Next' : state.replay ? `Back to scene ${journeyPlace() + 1}` : 'Next scene';
    $('doneCard').dataset.tier = tier;
    const row = $('doneBadges'), pips = Runs.STREAK_FOR_SIDING;
    row.hidden = !r || !r.clean;
    if (!row.hidden) {
      const { streak } = r.next, lit = r.earnedSiding ? pips : streak % pips;
      row.innerHTML = `<span class="done-chip chip-gold">Gold frame</span>${r.earnedSiding ? '<span class="done-chip chip-undo">+1 siding</span>' : ''}` +
        `<span class="done-pips">${Array.from({ length: pips }, (_, i) => `<i class="${i < lit ? 'on' : ''}" style="--i:${i}"></i>`).join('')}<b>${streak > 1 ? `${streak} in a row` : 'Streak'}</b></span>`;
    }
    doneEl.hidden = false;
    $('nextBtn').focus({ preventScroll: true });
    const notes = { calm: [0, 2, 4], perfect: [0, 2, 4, 5], streak: [0, 2, 4, 5, 4, 5] }[tier];
    notes.forEach((n, i) => setTimeout(() => chime(n), i * 160));
  }
  function dailyDoneText(count) {
    const { current } = Kit.dailyStats(solvedDays(), today());
    return `${count} ${current > 1 ? `${current} days in a row.` : 'Solved for today.'} The next scene arrives at ${Kit.nextDailyTime()}.`;
  }
  $('nextBtn').addEventListener('click', () => {
    initAudio();
    if (state.mode === 'journey') startScene(journeyPlace(), true);
    else if (state.mode === 'practice') loadMode('practice');
    else {
      const stale = state.which !== today();
      loadMode('daily');
      if (!stale) openMenu('title');
    }
    if (menuEl.hidden) cozyGate();
  });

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

  // ---------- Themes, light and dark ----------
  // Light or dark follows the device setting until the player picks one. The
  // theme (looks.js) is a separate choice and works with both.
  const root = document.documentElement;
  const themeBtn = $('themeBtn');
  const darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  let themePref = store.get('sandfall.theme', 'auto'); // 'auto' | 'light' | 'dark'
  function applyTheme() {
    const dark = themePref === 'dark' || (themePref === 'auto' && !!darkQuery && darkQuery.matches);
    T = Looks.tokens(look.id, dark);
    if (!T.art) fetchArt(look.id);
    layers = null;                       // redrawn in the new theme on the next frame
    sprites.clear();
    idle = 0;
    root.dataset.theme = dark ? 'dark' : 'light';
    root.dataset.look = look.id;
    // The little count under the track wears the same paper and words as the guide and cards (menu.css).
    const paper = getComputedStyle(coachEl), own = (name) => paper.getPropertyValue(name).trim();
    T = { ...T, pillFullText: T.pillText, pill: own('--frame') || T.pill, pillText: own('--ink') || T.pillText, pillLine: own('--line') || T.line, dotOn: own('--ch-action') || T.dotOn, dotOff: own('--line') || T.dotOff };
    themeBtn.classList.toggle('is-dark', dark);
    themeBtn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    // matches the top of the card, so the phone's status bar blends into the game
    const meta = document.querySelector('meta[name="theme-color"]');
    if (!menuEl.hidden && !$('menuHelp').hidden) drawHow(); // light or dark changed while it was open
    if (meta) meta.setAttribute('content', (getComputedStyle(root).getPropertyValue('--scene-top') || '').trim() || (dark ? '#23201c' : '#f8f1e7'));
  }
  // The theme's pictures come once, the first time it's shown. The board is painted again when they do.
  function fetchArt(id) {
    if (globalThis.SandArt) SandArt.load(id).then((ok) => { if (ok && look.id === id && !T.art) applyTheme(); });
  }
  function setThemePref(p) {
    themePref = p;
    store.set('sandfall.theme', themePref);
    applyTheme();
  }
  function setLook(id) {
    look = Looks.lookById(id);
    store.set('sandfall.look', look.id);
    state.fx = state.fx.filter((f) => f.kind !== 'piece');
    applyTheme();
  }
  themeBtn.addEventListener('click', () => setThemePref(T.dark ? 'light' : 'dark'));
  const listen = (q, fn) => { if (!q) return; if (q.addEventListener) q.addEventListener('change', fn); else if (q.addListener) q.addListener(fn); };
  listen(darkQuery, () => { if (themePref === 'auto') applyTheme(); });

  function setMuted(m) {
    initAudio();
    audio.muted = m;
    store.set('sandfall.muted', audio.muted);
    showMuted();
    updateAmbience();
  }
  function showMuted() {
    soundBtn.classList.toggle('muted', audio.muted);
    soundBtn.setAttribute('aria-pressed', String(!audio.muted));
  }
  soundBtn.addEventListener('click', () => setMuted(!audio.muted));
  showMuted();

  // Haptics: a light touch on Android, a tick on iPhone. On unless switched off.
  const feedback = new Kit.Feedback();
  feedback.setHaptics(store.get('sandfall.haptics', true));
  function buzz(cue) { if (feedback.haptics && !calm() && !document.hidden) feedback.buzz(cue); }

  // ---------- Guided introduction ----------
  // Five short steps on the first scene. The card rests on the sky of the
  // picture, so it never covers the carts, the track or the sand at the bottom
  // edge; a pulsing outline on the board shows what each step is about. Every
  // step moves on by itself once you've done it (or with Next).
  // How to Play -> Guide me plays it again on the scene you're in.
  const tut = { step: -1, t: 0, target: null, held: 0 };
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
    return { x: c.x, y: c.y, w: (horiz ? c.len * g : g) + 2, h: (horiz ? g : c.len * g) + 2 };
  };
  const TUTORIAL = [
    { // 1: tap a cart whose color is already at the bottom, so it fills straight away
      title: 'Free a cart',
      text: 'Tap the outlined cart. It rolls the way its arrow points and joins the track.',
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
      title: 'Watch it fill',
      text: 'As a cart passes under sand of its own color, the sand pours in.',
      next: true,
      target() {
        const c = state.carts.find((k) => (k.state === 'track' || k.state === 'queued') && !k.done);
        if (!c) return null;
        if (c.state === 'queued') return { x: L.trackX0 + 26, y: L.trackY, w: 38, h: L.laneH + 2 };
        return { ...cartBox({ ...c, dir: 1 }, L.gt), x: clamp(c.x, L.trackX0 + 40, L.trackX1 - 40), y: c.y };
      },
      done: () => tut.t > 2.5 && state.collected - tut.base.collected >= 40,
    },
    { // 3: park a cart
      title: 'Park one for later',
      text: 'If its color isn\'t at the bottom yet, tap a cart on the track to park it on a siding.',
      next: true,
      target: () => ({ x: L.frameX + L.frameW / 2, y: L.sidingY + L.sidingH / 2, w: state.sidings.length * (L.sidingW + 8) - 8, h: L.sidingH }),
      done: () => tutCounts().parked > tut.base.parked,
    },
    { // 4: fast-forward
      title: 'Hurry things along',
      text: 'Press and hold any empty spot to speed up. Let go to slow down.',
      next: true,
      target: () => null,
      done: () => tut.held > 0.8,
    },
    { // 5: wrap up
      title: 'That\'s all there is',
      text: 'Fill every cart to finish the picture. You can never get stuck.',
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
    if (state.complete) return;
    tut.step = 0; tut.t = 0; tut.pick = null; tut.held = 0; tut.target = null; tut.base = tutCounts();
    showCoach();
  }
  function maybeStartTutorial() {
    if (store.get('sandfall.tutorialDone', false) || tut.step >= 0 || state.complete || state.mode !== 'journey') return;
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
    $('coachStep').textContent = `${tut.step + 1} · ${st.title}`;
    $('coachText').textContent = st.text + (st.last && !state.symbols ? ' If some colors look alike, turn on Color symbols in Settings.' : '');
    $('coachNext').hidden = !st.next;
    $('coachNext').textContent = st.last ? 'Play' : 'Next';
    $('coachSkip').hidden = !!st.last;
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

  // Called every frame: move on when the step is done.
  function updateTutorial(dt) {
    if (tut.step < 0) return;
    tut.t += dt;
    if (state.fastTarget > 1) tut.held += dt; else tut.held = 0;
    const st = TUTORIAL[tut.step];
    if (st.done()) { advanceTutorial(); return; }
    tut.target = st.target();
  }

  // Outlines on the board: what the guide is about, the hinted cart, and the
  // cart picked with the keyboard.
  function drawHighlights() {
    if (state.paused) return;
    if (tut.step >= 0 && tut.target) drawHighlightBox(tut.target, true);
    if (hint.cart && performance.now() < hint.until) {
      const b = hintBox();
      if (b) drawHighlightBox(b, true, true);
    }
    const f = document.activeElement === canvas && state.focus && focusBox(state.focus);
    if (f) {
      ctx.strokeStyle = T.focus; ctx.lineWidth = 2.5;
      roundRect(f.x - f.w / 2 - 2, f.y - f.h / 2 - 2, f.w + 4, f.h + 4, 11); ctx.stroke();
    }
  }
  function drawHighlightBox(t, pointer = false, glow = false) {
    const pulse = calm() ? 0.5 : 0.5 + 0.5 * Math.sin(performance.now() / 260), pad = 1.5 + pulse * 3;
    const box = () => roundRect(t.x - t.w / 2 - pad, t.y - t.h / 2 - pad, t.w + pad * 2, t.h + pad * 2, 12);
    const light = T.dark || look.id === 'neon';
    ctx.save();
    if (glow) { // a hint shines, so it can't be taken for the keyboard's plain ring
      ctx.save();
      ctx.shadowColor = light ? '#ffd98a' : '#e8843c'; ctx.shadowBlur = (12 + pulse * 14) * L.dpr;
      ctx.fillStyle = light ? 'rgba(255,217,138,0.22)' : 'rgba(232,132,60,0.2)'; ctx.strokeStyle = ctx.shadowColor; ctx.lineWidth = 6; box(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    ctx.strokeStyle = light ? 'rgba(0,0,0,0.5)' : 'rgba(255,253,247,0.95)'; ctx.lineWidth = 5.5; box(); ctx.stroke();
    ctx.strokeStyle = light ? '#ffe9bd' : '#b3462f'; ctx.lineWidth = 2.6; box(); ctx.stroke();
    if (pointer) { // a small arrow that nods at it
      const y = t.y - t.h / 2 - pad - 7 - pulse * 5;
      ctx.beginPath(); ctx.moveTo(t.x, y + 7); ctx.lineTo(t.x - 9, y - 5); ctx.lineTo(t.x + 9, y - 5); ctx.closePath();
      ctx.lineJoin = 'round'; ctx.lineWidth = 5; ctx.strokeStyle = light ? 'rgba(0,0,0,0.5)' : 'rgba(255,253,247,0.95)'; ctx.stroke();
      ctx.fillStyle = light ? '#ffe9bd' : '#b3462f'; ctx.fill();
    }
    ctx.restore();
  }

  // ---------- Keyboard ----------
  // With the board focused, the arrow keys move between carts, Enter or Space
  // taps one, and holding F fast-forwards.
  function focusBox(c) {
    if (c.state === 'yard' || c.state === 'bump') { const [x, y] = yardCenter(c); return { ...cartBox(c, L.g), x, y }; }
    if (c.state === 'track' && c.ring <= L.ringVisible) return { ...cartBox({ ...c, dir: 1 }, L.gt), x: c.x, y: c.y };
    if (c.state === 'siding') { const [x, y] = sidingCenter(c.siding); return { x, y, w: L.sidingW, h: L.sidingH }; }
    return null;
  }
  function moveFocus(dx, dy) {
    const from = state.focus && focusBox(state.focus);
    let best = null, bestD = Infinity;
    for (const c of state.carts) {
      const b = c !== state.focus && focusBox(c);
      if (!b) continue;
      const ax = b.x - (from ? from.x : L.W / 2), ay = b.y - (from ? from.y : L.yardY);
      const along = ax * dx + ay * dy, off = Math.abs(ax * dy) + Math.abs(ay * dx);
      if (from && along < 4) continue;
      const d = from ? along + off * 2.2 : Math.abs(ax) + Math.abs(ay);
      if (d < bestD) { bestD = d; best = c; }
    }
    if (best) focusCart(best);
  }
  function focusCart(best) {
    state.focus = best;
    const where = best.state === 'track' ? 'on the track' : best.state === 'siding' ? 'parked'
      : `points ${['up', 'right', 'down', 'left'][best.dir]}, ${freeToLeave(best) ? 'path clear' : 'blocked'}`;
    $('say').textContent = `${state.labels[best.role]} cart, ${where}`;
  }
  canvas.addEventListener('keydown', (e) => {
    const d = { ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowLeft: [-1, 0] }[e.key];
    if (state.complete) return;
    if (d) { e.preventDefault(); moveFocus(...d); }
    else if ((e.key === 'Enter' || e.key === ' ') && state.focus) {
      e.preventDefault();
      initAudio();
      const c = state.focus;
      if (c.state === 'yard') tapYard(c); else if (c.state === 'track') tapTrack(c); else if (c.state === 'siding') tapSiding(c);
    } else if (e.key.toLowerCase() === 'f' && !e.metaKey && !e.ctrlKey) state.fastTarget = FAST_FORWARD;
  });
  canvas.addEventListener('keyup', (e) => { if (e.key.toLowerCase() === 'f') state.fastTarget = 1; });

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
    // Of several in that color, take one that can go right now: parked, then
    // free, then boxed in.
    const wanted = most([...parked, ...free, ...state.carts.filter((c) => c.state === 'yard')]);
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
      // Every cart gets one trip round first, or a busy yard just shuffles.
      const tried = visible.filter((c) => !roleExposed(c.role) || !(state.time - c.since < LAP_SECONDS * 1.3));
      const pool = full && tried.some((c) => !inTheWay(c)) ? tried.filter((c) => !inTheWay(c)) : tried;
      const slow = pool.reduce((a, c) => (!a || exp[c.role] < exp[a.role] ? c : a), null);
      if (slow && exp[slow.role] * 4 < exp[wanted.role]) {
        return { cart: slow, kind: 'track', text: 'THIS CART IS BARELY FILLING · TAP IT TO MAKE ROOM' };
      }
    }
    if (room && plenty) {
      if (wanted.state === 'siding') return { cart: wanted, kind: 'siding', text: 'ITS COLOR IS AT THE BOTTOM NOW · TAP TO SEND IT OUT' };
      // boxed in with nowhere left to park: a parked cart that can fill now is
      // a better move, and frees its siding
      const ready = chain.length && !state.sidings.includes(null) && most(parked.filter((c) => exp[c.role] >= PLENTY));
      if (ready) return { cart: ready, kind: 'siding', text: 'ITS COLOR IS AT THE BOTTOM NOW · TAP TO SEND IT OUT' };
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
      // 3b) a cart that can collect is already on its way: give it a moment
      const coming = state.carts.some((c) => ['track', 'queued', 'exiting', 'rolling'].includes(c.state) && c.reserved < c.cap && roleExposed(c.role));
      if (free.length && !coming) return { cart: free[0], kind: 'yard', text: 'NOTHING FREE MATCHES YET · THIS ONE CAN GET THINGS MOVING' };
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
  function showHint(h) {
    hint.cart = h.cart; hint.kind = h.kind; hint.until = performance.now() + HINT_SHOW;
    flashHint(h.text, h.cart ? HINT_SHOW : undefined); // the words stay as long as the outline
  }
  // While it rests the button says so. `disabled` would drop the keyboard focus.
  function restHint(on) {
    hintBtn.classList.toggle('cooling', on);
    hintBtn.setAttribute('aria-disabled', String(on));
  }
  hintBtn.addEventListener('click', () => {
    if (state.complete || state.paused || hintBtn.classList.contains('cooling')) return;
    const h = findHint();
    if (h.cart) { spoilClean(); focusCart(h.cart); } // being told all is well doesn't count. The keyboard starts from the hinted cart
    buzz('hint');
    showHint(h);
    restHint(true);
    setTimeout(() => restHint(false), HINT_COOLDOWN);
  });

  // ---------- Modes ----------
  // Journey: the numbered scenes. Daily: one scene per UTC date. Practice:
  // five steady tiers. Each keeps its own place and its own save.
  const practiceKey = (tier) => `sandfall.practice.${tier}.level`;
  const practiceLevel = (tier) => Math.max(1, store.get(practiceKey(tier), 1) | 0);
  const today = () => Kit.dailyDate(new Date()); // the UTC date
  const solvedDays = () => Kit.completedDates(store.get('sandfall.daily.completed', []));
  const goldScenes = () => { const g = store.get('sandfall.gold', []); return Array.isArray(g) ? g : []; };

  function loadMode(mode, tier = state.tier) {
    store.set('sandfall.mode', mode);
    if (mode === 'daily') {
      const day = today();
      startRun('daily', Runs.dailyToOpen(day, Kit.dayOffset(day, -1), store.get(Runs.saveKey('daily'), null), solvedDays()), true);
    } else if (mode === 'practice') {
      store.set('sandfall.practice.tier', tier);
      startRun('practice', practiceLevel(tier), true, tier);
    } else startRun('journey', journeyPlace(), true);
  }

  // ---------- Main menu & pause ----------
  // One menu serves as the title screen at launch and the pause screen
  // during play. While it's open the game is paused (still drawn, not run).
  const menuEl = $('menu');
  const PANES = ['menuMain', 'menuScenes', 'menuStats', 'menuHelp', 'menuSettings', 'menuGames', 'menuConfirm'];
  let menuMode = 'title';   // 'title' | 'pause'
  let confirmAction = null;
  let opener = null;        // the button that opened a pane, to come back to
  let keepFocus = false;    // false until the first tap, so launch draws no focus ring

  const inProgress = () => !state.complete && (state.collected > 0 || state.carts.some((c) => c.state !== 'yard' && c.state !== 'bump'));

  function showPane(id) {
    const active = document.activeElement;
    if (id !== 'menuMain' && active && $('menuMain').contains(active)) opener = active;
    for (const p of PANES) $(p).hidden = p !== id;
    const pane = $(id);
    pane.scrollTop = 0;
    const back = id === 'menuMain' && opener && !opener.hidden ? opener : null;
    if (id === 'menuMain') opener = null;
    const target = back || pane.querySelector('[tabindex="-1"]') || pane.querySelector('.menu-btn.primary') || pane.querySelector('button:not([hidden]), a[href]');
    if (keepFocus && target) target.focus({ preventScroll: true });
  }
  function openMenu(mode) {
    if (!menuEl.hidden || state.rebuild) return;
    menuMode = mode;
    state.paused = true;
    state.fastTarget = 1;
    dropPress();
    saveNow();
    menuEl.hidden = false;
    for (const el of document.querySelectorAll('#card > :not(#menu)')) el.inert = true;
    refreshMain();
    showPane('menuMain');
  }
  // Inside the Cozy Hill app (window.Cozy), a scene past the free ones opens the
  // app's paywall as play is about to start: when the menu closes or the next
  // scene loads. On the web, web-limit.js points
  // to the app instead.
  // Journey scenes count from 0 here; the app counts levels from 1.
  const cozyGate = () => { const limit = window.Cozy || window.CozyWeb; return !limit || limit.gate(state.mode === 'journey' ? state.which + 1 : state.which, state.mode, state.tier); };

  function closeMenu() {
    if (!cozyGate()) return;
    for (const el of document.querySelectorAll('#card > :not(#menu)')) el.inert = false;
    const hadFocus = menuEl.contains(document.activeElement);
    menuEl.hidden = true;
    state.paused = false;
    if (hadFocus) canvas.focus({ preventScroll: true });
    initAudio();
  }
  const MODE_NOTES = {
    journey: 'Scene after scene, at your own pace. No hearts and no timers: you can never get stuck.',
    daily: '',
    practice: 'Pick a difficulty and stay there. Each one keeps its own place and its own streak.',
  };
  function refreshMain() {
    const { mode } = state, pct = Math.floor((state.collected / state.total) * 100), playing = inProgress(), solved = mode === 'daily' && state.complete;
    const stale = mode === 'daily' && state.which !== today();
    const been = playing || (mode === 'journey' && (state.scene > 0 || store.get('sandfall.completed', []).length > 0)) || (mode === 'practice' && state.which > 1);
    $('mContinueLabel').textContent = solved ? 'Play again' : menuMode === 'pause' && playing ? 'Resume' : playing || (been && mode === 'journey') ? 'Continue' : 'Play';
    const name = mode === 'journey' ? `Scene ${state.scene + 1} · ${state.title}` : mode === 'daily' ? `${state.title}` : `${TIERS[state.tier].name} ${state.which} · ${state.title}`;
    $('mContinueSub').textContent = solved ? `Solved · next scene at ${Kit.nextDailyTime()}` : `${name}${playing && pct > 0 ? ` · ${pct}%` : ''}`;
    $('mRestart').hidden = !playing;
    $('mNew').hidden = mode === 'daily' || !been;
    $('mToday').hidden = !stale;
    $('mPlace').hidden = !state.replay;
    $('mPlace').textContent = `Back to scene ${journeyPlace() + 1}`;
    for (const b of $('modePicker').children) mark(b, b.dataset.mode === mode);
    $('modeDescription').textContent = mode !== 'daily' ? MODE_NOTES[mode]
      : stale ? `${Kit.dayName(state.which)} · Yesterday's scene is still open. It counts for its own day.` : `${Kit.dayName(state.which)} · One scene a day, the same for everyone. The next one arrives at ${Kit.nextDailyTime()}.`;
    $('practicePicker').hidden = mode !== 'practice';
    $('practiceTier').value = state.tier;
    $('menuTag').textContent = menuMode === 'pause' && playing ? 'Paused' : 'A calm sand-sorting puzzle';
    $('guideStart').disabled = state.complete;
  }
  function askConfirm(title, text, yesLabel, action) {
    $('confirmTitle').textContent = title;
    $('confirmText').textContent = text;
    $('confirmYes').textContent = sentence(yesLabel);
    confirmAction = action;
    showPane('menuConfirm');
  }
  function goToScene(i) {
    if (state.mode !== 'journey' || i !== state.scene) {
      saveNow();                 // keep your place in the scene you're leaving
      endTutorial(false);
      store.set('sandfall.mode', 'journey');
      startScene(i, true);
    }
    closeMenu();
  }

  // ---------- My Progress ----------
  function showStats() {
    const stats = Kit.dailyStats(solvedDays(), today());
    $('statTotal').textContent = stats.total;
    $('statCurrent').textContent = stats.current;
    $('statLongest').textContent = stats.longest;
    $('statScenes').textContent = store.get('sandfall.completed', []).length;
    $('statGold').textContent = goldScenes().length;
    $('statPractice').textContent = TIER_IDS.reduce((a, t) => a + practiceLevel(t) - 1, 0);
    $('statClean').textContent = Math.max(Runs.parseBank(store.get('sandfall.streak', null)).bestStreak,
      ...TIER_IDS.map((t) => Runs.parseBank(store.get(Runs.bankKey('practice', t), null)).bestStreak));
    $('dailyCalendar').replaceChildren(...stats.calendar.map((day) => {
      const cell = document.createElement('span');
      cell.className = 'calendar-day' + (day.complete ? ' complete' : '') + (day.today ? ' today' : '');
      cell.textContent = day.date.slice(8);
      cell.title = `${Kit.dayName(day.date)} · ${day.complete ? 'Solved' : 'Not solved'}`;
      cell.setAttribute('aria-label', cell.title + (day.today ? ' · Today' : ''));
      cell.setAttribute('role', 'listitem');
      return cell;
    }));
    showPane('menuStats');
  }

  // ---------- How to play ----------
  // Its pictures: this theme's own carts, track and sidings, with the first scene's colors.
  function drawHow() {
    const { pal, values } = buildPicture(journeySpec(0)), hex = pal.colors.map(([, h]) => h), g = 46, off = (g - 6.5) / 2 - 0.5;
    for (const canvas of $('menuHelp').querySelectorAll('canvas[data-how]')) {
      const c = HowSign.on(canvas), kind = canvas.dataset.how;
      const cart = (role, len, dir, x, y, size = g) => { c.save(); c.translate(x, y); Looks.drawCart(c, hex[role], len, dir, size, T, false); c.restore(); };
      const track = (y) => { Looks.drawLane(c, 16, y, 268, g + 6, off, T); };
      const hoods = (y) => { for (const [x, side] of [[13, 1], [263, -1]]) Looks.drawHood(c, x, y - (g + 18) / 2, 24, g + 18, side, T); };
      if (kind === 'tap') {
        const cell = 50, x0 = 50, y0 = 26, at = (i, j) => [x0 + (i + 0.5) * cell, y0 + (j + 0.5) * cell];
        Looks.drawYard(c, 36, 14, 228, 222, T, { x: x0, y: y0, g: cell, cols: 4, rows: 4 }, 9);
        cart(1, 2, 0, ...at(0, 2.5), cell); cart(2, 3, 1, ...at(2, 0), cell); cart(0, 2, 1, ...at(1.5, 2), cell);
        HowSign.arrow(c, ...at(2.75, 2), 292, at(0, 2)[1]);
        HowSign.touch(c, ...at(1.05, 2));
      } else if (kind === 'fill') {
        // sand pouring from the bottom of the picture
        const role = Math.floor((values[(ROWS - 1) * COLS + 96] - 1) / SHADES);
        Looks.drawFrame(c, 16, -60, 268, 206, FRAME_W, T);
        c.save(); Looks.rr(c, 16 + FRAME_W, -60 + FRAME_W, 268 - 2 * FRAME_W, 206 - 2 * FRAME_W, 8); c.clip();
        c.fillStyle = T.back[1]; c.fillRect(0, 0, 300, 250);
        c.drawImage(drawGrains(2, values, grainColors(pal)), 16 + FRAME_W, 146 - FRAME_W - (268 - 2 * FRAME_W) * ROWS / COLS, 268 - 2 * FRAME_W, (268 - 2 * FRAME_W) * ROWS / COLS); c.restore();
        track(196); cart(role, 3, 1, 158, 196);
        const w = 3 * g - 6.5 - Looks.binInset(g) * 2, h = g - 6.5 - Looks.binInset(g) * 2, heap = heapPicture(hex[role], w, h);
        c.drawImage(heap, 158 - w / 2, 196 - h / 2, w, h);
        const rnd = mulberry32(4); c.fillStyle = hex[role];
        for (let i = 0; i < 90; i++) c.fillRect(158 + (rnd() - 0.5) * 16, 145 + rnd() * 42, 3, 4 + rnd() * 4);
        hoods(196);
      } else {
        track(66); cart(2, 2, 1, 210, 66); hoods(66);
        Looks.drawSiding(c, 20, 148, 122, 78, off, T, 0); Looks.drawSiding(c, 158, 148, 122, 78, off, T, 1);
        cart(1, 2, 1, 81, 187);
        c.save(); c.globalAlpha = 0.35; cart(1, 2, 1, 81, 66); c.restore();
        HowSign.arrow(c, 64, 92, 64, 150); HowSign.arrow(c, 100, 150, 100, 92);
      }
    }
  }
  function heapPicture(color, w, h) {
    const made = newCanvas(w * 2, h * 2), c = made.getContext('2d'), rnd = mulberry32(11), tones = GRAIN_LIGHT.map((a) => mix(color, a));
    c.scale(2, 2); c.translate(w / 2, h / 2); Looks.rr(c, -w / 2, -h / 2, w, h, 4.5); c.clip();
    for (let y = -h / 2; y < h / 2; y += 1.4) for (let x = -w / 2; x < w / 2; x += 1.4) {
      const ex = x / (w * 0.34), ey = y / (h * 0.56), r = ex * ex + ey * ey + (rnd() - 0.5) * 0.34;
      if (r > 1) continue;
      c.fillStyle = tones[clamp(Math.round(7 - (ex * 0.75 + ey) * 5.5 + (rnd() - 0.5) * 6), 0, GRAIN_TONES - 2)]; c.fillRect(x + rnd() - 0.8, y + rnd() - 0.8, 1.7, 1.7);
    }
    return made;
  }

  // ---------- Scene gallery ----------
  // Thumbnails are drawn from each scene's seed on demand (and kept for the
  // session), so finished pictures cost no storage and always match the game.
  const thumbCache = new Map();
  function sceneThumb(index) {
    if (thumbCache.has(index)) return thumbCache.get(index);
    const { pal, values } = buildPicture(journeySpec(index));
    const url = drawGrains(2, values, grainColors(pal)).toDataURL();
    thumbCache.set(index, url);
    return url;
  }
  const LOCK_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';

  function buildSceneList() {
    const list = $('sceneList');
    list.innerHTML = '';
    const done = new Set(store.get('sandfall.completed', [])), gold = new Set(goldScenes());
    const unlocked = journeyPlace(), here = state.mode === 'journey' ? state.scene : unlocked;
    $('galleryCount').textContent = done.size
      ? `${done.size} ${done.size === 1 ? 'PICTURE' : 'PICTURES'} FINISHED${gold.size ? ` · ${gold.size} IN GOLD` : ''}`
      : 'FINISH A SCENE TO START YOUR COLLECTION';
    for (let i = 0; i <= unlocked + 1; i++) {
      const locked = i > unlocked;
      const isDone = done.has(i), current = i === here;
      const f = current && state.mode === 'journey' ? state.collected / state.total : savedProgress(i);
      let status;
      if (locked) status = 'LOCKED';
      else if (current) status = `${state.mode === 'journey' ? 'PLAYING' : 'YOU ARE HERE'}${f > 0 ? ` · ${Math.floor(f * 100)}%` : ''}`;
      else if (f > 0) status = `${Math.floor(f * 100)}%`;
      else if (gold.has(i)) status = 'GOLD FRAME';
      else if (isDone) status = 'FINISHED';
      else status = 'NEW';

      const b = document.createElement('button');
      b.className = 'tile' + (isDone ? ' done' : '') + (gold.has(i) ? ' gold' : '') + (current ? ' current' : '') + (locked ? ' locked' : '');
      b.setAttribute('aria-label', `Scene ${i + 1}, ${sceneTitle(i)}, ${status.toLowerCase()}${gold.has(i) && status !== 'GOLD FRAME' ? ', gold frame' : ''}`);
      b.innerHTML = `
        <span class="tile-img">
          <img alt="" class="loading" data-scene="${i}" />
          ${isDone ? `<span class="tile-badge" aria-hidden="true">${gold.has(i) ? '★' : '✓'}</span>` : ''}
          ${locked ? `<span class="tile-lock">${LOCK_SVG}</span>` : ''}
          ${!locked && f > 0 ? `<span class="tile-bar"><i style="width:${Math.max(3, f * 100)}%"></i></span>` : ''}
        </span>
        <span class="tile-name"><b>${i + 1}</b> ${sceneTitle(i)}</span>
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
      if (!img || $('menuScenes').hidden) return;
      img.src = sceneThumb(+img.dataset.scene);
      img.classList.remove('loading');
      setTimeout(fill, 0);
    };
    setTimeout(fill, 30);
  }

  // ---------- Settings ----------
  function mark(b, on) {
    b.classList.toggle('on', on);
    b.setAttribute(b.getAttribute('role') === 'radio' ? 'aria-checked' : 'aria-pressed', String(on));
  }
  const onOff = (v) => (v ? 'on' : 'off');
  function refreshSettings() {
    const now = {
      segSymbols: onOff(state.symbols), segSound: onOff(!audio.muted), segAmbient: onOff(audio.ambient), segTheme: themePref,
      segText: largeText ? 'large' : 'standard', segHaptics: onOff(feedback.haptics), segEffects: onOff(effects),
    };
    for (const [id, v] of Object.entries(now)) for (const b of $(id).children) mark(b, b.dataset.v === v);
    for (const b of $('segHaptics').children) b.disabled = !feedback.hapticsSupported;
    for (const b of $('lookList').children) {
      mark(b, b.dataset.id === look.id);
      b.tabIndex = b.dataset.id === look.id ? 0 : -1;
    }
  }
  const choose = (id, fn) => $(id).addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (b) { fn(b.dataset.v); refreshSettings(); }
  });
  choose('segSound', (v) => setMuted(v === 'off'));
  choose('segAmbient', (v) => setAmbient(v === 'on'));
  choose('segSymbols', (v) => { state.symbols = v === 'on'; store.set('sandfall.symbols', state.symbols); sprites.clear(); });
  choose('segTheme', setThemePref);
  choose('segText', (v) => {
    largeText = v === 'large';
    store.set('sandfall.text', v);
    if (largeText) root.dataset.text = 'large'; else delete root.dataset.text;
  });
  choose('segHaptics', (v) => { feedback.setHaptics(v === 'on'); store.set('sandfall.haptics', v === 'on'); buzz('clear'); });
  choose('segEffects', (v) => { effects = v === 'on'; store.set('sandfall.effects', effects); });
  $('hapticsNote').textContent = !feedback.hapticsSupported ? 'Haptics are not available on this device or browser.'
    : feedback.hapticsAreTicks ? 'On iPhone, haptics are one light tap as you play (iOS 18 or later). Off when Reduce Motion is active.'
    : 'A light buzz as carts roll out, bump and finish. Off when Reduce Motion is active.';
  $('lookList').replaceChildren(...Looks.LOOKS.map((l) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'look-choice';
    b.dataset.id = l.id;
    b.setAttribute('role', 'radio');
    b.innerHTML = `<span class="look-preview look-${l.id}" aria-hidden="true"></span><span class="look-label"><strong>${l.name}</strong><small>${l.description}</small></span>`;
    b.addEventListener('click', () => { setLook(l.id); refreshSettings(); });
    return b;
  }));
  $('lookList').addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const all = [...$('lookList').children], i = all.findIndex((b) => b.dataset.id === look.id);
    const next = all[(i + step + all.length) % all.length];
    next.click(); next.focus();
  });
  for (const el of [canvas, $('hintBtn'), $('segHaptics').firstElementChild]) feedback.tickOnTap(el);

  // ---------- Menu buttons ----------
  const on = (id, fn) => $(id).addEventListener('click', fn);
  on('pauseBtn', () => openMenu('pause'));
  on('mContinue', () => {
    if (state.mode === 'daily' && state.complete) {
      if (state.which === today()) startRun('daily', state.which); else loadMode('daily');
    }
    closeMenu();
    maybeStartTutorial();
  });
  $('modePicker').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-mode]');
    if (!b || b.dataset.mode === state.mode) return;
    saveNow();
    endTutorial(false);
    loadMode(b.dataset.mode);
    refreshMain();
  });
  $('practiceTier').addEventListener('change', (e) => {
    saveNow();
    endTutorial(false);
    loadMode('practice', e.target.value);
    refreshMain();
  });
  on('mToday', () => askConfirm('Move on to today\'s scene?', state.complete ? 'A new scene is ready.' : 'Yesterday\'s scene will close where you left it.', 'TODAY\'S SCENE', () => {
    clearSave();
    loadMode('daily');
    closeMenu();
  }));
  on('mPlace', () => goToScene(journeyPlace()));
  on('mRestart', () =>
    askConfirm('Restart this scene?', 'Your progress in this scene will be lost. It also starts a fresh clean run.', 'RESTART', () => {
      clearSave();
      endTutorial(false);
      startRun(state.mode, state.which);
      closeMenu();
    }));
  on('mNew', () => {
    if (state.mode === 'practice') {
      const name = TIERS[state.tier].name;
      askConfirm(`Start ${name} again from 1?`, `Only your ${name} practice count and its streak are reset.`, 'START OVER', () => {
        for (const k of [Runs.saveKey('practice', state.tier), practiceKey(state.tier), bankKey()]) store.remove(k);
        startRun('practice', 1);
        closeMenu();
      });
      return;
    }
    askConfirm('Start a new game?', 'This clears your Journey: every finished scene, gold frame and saved place. Daily and Practice are kept.', 'START OVER', () => {
      for (let i = 0; i < 500; i++) store.remove(Runs.saveKey('journey', i));
      for (const k of ['scene', 'completed', 'unlocked', 'gold', 'streak']) store.remove(`sandfall.${k}`);
      startScene(0);
      closeMenu();
    });
  });
  on('mScenes', () => { buildSceneList(); showPane('menuScenes'); });
  on('mStats', showStats);
  on('mHelp', () => { showPane('menuHelp'); drawHow(); });
  on('mSettings', () => { refreshSettings(); showPane('menuSettings'); });
  on('mGames', () => showPane('menuGames'));
  on('guideStart', () => { closeMenu(); startTutorial(); });
  on('confirmYes', () => { const a = confirmAction; confirmAction = null; if (a) a(); });
  const backToMain = () => { refreshMain(); showPane('menuMain'); };
  menuEl.addEventListener('click', (e) => { if (e.target.closest('[data-back]')) backToMain(); });
  window.addEventListener('pointerdown', () => { keepFocus = true; }, { once: true });

  // Esc pauses and resumes on a keyboard; H asks for a hint.
  window.addEventListener('keydown', (e) => {
    keepFocus = true;
    if (!doneEl.hidden || !$('installSheet').hidden) return;
    if (e.key === 'Escape') {
      if (menuEl.hidden) openMenu('pause');
      else if (!$('menuMain').hidden) closeMenu();
      else backToMain();
    } else if (e.key.toLowerCase() === 'h' && !e.metaKey && !e.ctrlKey && menuEl.hidden) hintBtn.click();
  });

  // ---------- Boot ----------
  let idle = 0;
  applyTheme();
  // Resizing empties the canvas, so draw again at once or the board would vanish for a frame.
  new ResizeObserver(() => { layout(); showSceneName(); idle = 0; draw(); }).observe(stage);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { showSceneName(); idle = 0; });
  migrateOldSave();
  {
    const tier = store.get('sandfall.practice.tier', 'easy'), mode = store.get('sandfall.mode', 'journey');
    if (TIER_IDS.includes(tier)) state.tier = tier;
    loadMode(Runs.MODES.includes(mode) ? mode : 'journey');
  }
  openMenu('title');

  // Autosave every few seconds while something is changing, and whenever the
  // app is hidden or closed (switching apps, locking the phone, closing the tab).
  setInterval(() => { if (saveSignature() !== lastSaveSig) saveNow(); }, 3000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { if (!menuEl.hidden && !$('menuMain').hidden) refreshMain(); return; }
    saveNow();
    if (audio.ctx && audio.ctx.state === 'running') audio.ctx.suspend(); // silent in the background; the next tap resumes it
    if (!state.complete) openMenu('pause'); // come back to a paused game, not one that ran without you
  });
  window.addEventListener('pagehide', saveNow);

  // If play runs well under 60 frames a second for a couple of seconds, draw
  // with fewer pixels (never below 1.5x). Smooth matters more than razor sharp.
  let slow = 0;
  function watchSpeed(ms) {
    slow = ms > 24 && ms < 250 ? slow + 1 : Math.max(0, slow - 2);
    if (slow < 90 || L.dpr <= 1.5) return;
    slow = 0;
    maxSharpness = L.dpr > 2 ? 2 : 1.5;
    layout();
  }

  let last = performance.now(), raced = 0; // seconds of hyper speed so far
  function frame(now) {
    if (!state.paused) watchSpeed(now - last);
    const real = Math.min(raced ? 0.1 : 0.05, (now - last) / 1000);
    last = now;
    // Smooth ramps up and down; the celebration and the guide run at their own, slower pace.
    // An ending that drags on, with a cart circling for the last grains, keeps getting faster.
    const racing = windingDown();
    raced = racing ? raced + real : 0;
    const target = racing ? (calm() ? HYPER_CALM : HYPER) * (1 + clamp((raced - 2) / 3, 0, 1.5)) : state.fastTarget;
    const pace = state.complete || tut.step >= 0 ? 1 : PLAY_SPEED;
    state.timeScale += (target * pace - state.timeScale) * Math.min(1, real * (state.complete ? 16 : 6));
    const dt = real * api.speed * state.timeScale;
    if (state.paused) updateAudio(0, real); // let the pouring sound fade out
    else { advance(dt); updateTutorial(real); idle = 0; }
    // behind the menu nothing moves, so a few frames a second are plenty
    if (idle++ % 10 === 0) draw();
    requestAnimationFrame(frame);
  }
  const api = { state, tut, hint, findHint, startTutorial, layout: L, thumb: sceneThumb, title: sceneTitle, startScene, startRun, loadMode, saveNow, step, advance, windingDown, draw, difficulty,
    speed: 1, tapYard, tapTrack, tapSiding, trackCount, openMenu, closeMenu, setLook, setThemePref };
  window.sandfall = api;
  requestAnimationFrame(frame);
})();
