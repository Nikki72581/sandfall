// Loads the real game files in Node. `pure()` gives the parts with no page;
// `game()` runs game.js against a stand-in page that draws nothing, so the
// tests play the same simulation the browser does.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const file = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

for (const f of ['shared.js', 'scenes.js', 'looks.js', 'runs.js']) vm.runInThisContext(file(f), { filename: f });
export const pure = () => ({ S: globalThis.SandScenes, K: globalThis.SandLooks, R: globalThis.SandRuns, Kit: globalThis.CalmKit });

export function game(saved = {}, now) {
  // anything the page is asked for answers with itself
  const any = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? [][Symbol.iterator].bind([]) : any), apply: () => any, construct: () => any, set: () => true });
  const classes = () => ({ add() {}, remove() {}, toggle() {}, contains: () => false });
  const els = new Map();
  const el = (id) => {
    const o = { id, hidden: false, style: { setProperty() {} }, dataset: {}, classList: classes(), children: [], textContent: '', innerHTML: '', width: 0, height: 0,
      clientWidth: 362, clientHeight: 705, scrollWidth: 0, firstElementChild: null,
      addEventListener() {}, setAttribute() {}, getAttribute: () => null, replaceChildren() {}, append() {}, appendChild() {}, focus() {}, contains: () => false,
      querySelector: () => null, querySelectorAll: () => [], getContext: () => new Proxy({}, { get: (t, k) => k in t ? t[k] : k === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : any, set: (t, k, v) => { t[k] = v; return true; } }) };
    return o;
  };
  const data = new Map(Object.entries(saved).map(([k, v]) => [k, JSON.stringify(v)]));
  const document = { getElementById: (id) => { if (!els.has(id)) els.set(id, el(id)); return els.get(id); }, createElement: () => el(''), documentElement: el('html'),
    querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, hidden: false };
  const RealDate = Date;
  class FakeDate extends RealDate { constructor(...a) { a.length ? super(...a) : super(now ?? RealDate.now()); } static now() { return now ?? RealDate.now(); } }
  const page = {
    document, Date: FakeDate, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, requestAnimationFrame() {},
    localStorage: { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) },
    ResizeObserver: class { observe() {} }, HTMLCanvasElement: class {},
    addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), getComputedStyle: () => ({ getPropertyValue: () => '' }),
  };
  page.window = page;
  new Function(...Object.keys(page), file('game.js'))(...Object.values(page));
  return { api: page.sandfall, data, read: (k) => (data.has(k) ? JSON.parse(data.get(k)) : null) };
}

/** Play the current scene by following the hints, as the README describes. Returns the seconds it took, or null. */
export function autoPlay(api, limit = 1500, stopAt = 2) {
  let next = 0;
  for (let t = 0; t < limit; t += 1 / 30) {
    api.step(1 / 30);
    if (api.state.complete || api.state.collected / api.state.total >= stopAt) return t;
    if (t < next) continue;
    next = t + 0.4;
    const { cart, kind } = api.findHint();
    if (cart) ({ yard: api.tapYard, track: api.tapTrack, siding: api.tapSiding })[kind](cart);
  }
  return null;
}
