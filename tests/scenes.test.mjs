import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { pure } from './harness.mjs';

const { S, K, Kit } = pure();

/** Every grain has a cart, and there is an order in which every cart can leave. */
function check(spec, label) {
  const { values, carts, cols, rows } = S.buildLevel(spec);
  const need = new Array(6).fill(0), room = new Array(6).fill(0);
  for (const v of values) need[((v - 1) / S.SHADES) | 0]++;
  for (const c of carts) room[c.role] += c.cap;
  assert.deepEqual(room, need, `${label}: carts hold exactly the sand`);
  const yard = new Map();
  for (const c of carts) for (const [x, y] of c.cells) { assert.ok(!yard.has(y * cols + x), `${label}: no overlap`); yard.set(y * cols + x, c); }
  const left = new Set(carts);
  for (let moved = true; moved && left.size;) {
    moved = false;
    for (const c of left) {
      const [dx, dy] = S.DIRS[c.dir];
      let x = c.hx + dx, y = c.hy + dy;
      while (x >= 0 && y >= 0 && x < cols && y < rows && !yard.has(y * cols + x)) { x += dx; y += dy; }
      if (x >= 0 && y >= 0 && x < cols && y < rows) continue;
      for (const [cx, cy] of c.cells) yard.delete(cy * cols + cx);
      left.delete(c); moved = true;
    }
  }
  assert.equal(left.size, 0, `${label}: every cart can leave`);
  return carts.length;
}

test('Journey scenes are the same puzzles they have always been', () => {
  // Fingerprint of scenes 1-60, taken from the version before Daily and Practice.
  // If this fails, players' saves and finished scenes no longer match.
  const h = createHash('sha256');
  for (let i = 0; i < 60; i++) {
    const l = S.buildLevel(S.journeySpec(i));
    h.update(Buffer.from(l.values)).update(JSON.stringify([l.cols, l.rows, l.carts.map((c) => [c.role, c.cap, c.len, c.hx, c.hy, c.dir])]));
  }
  assert.equal(h.digest('hex').slice(0, 16), 'da39dc5be5c91c8c');
});
test('Journey scenes 1-60 can be released', () => { for (let i = 0; i < 60; i++) check(S.journeySpec(i), `scene ${i + 1}`); });
test('a year of dailies', () => {
  const seen = new Set();
  for (let d = 0, day = '2026-12-01'; d < 366; d++, day = Kit.dayOffset(day, 1)) {
    const spec = S.dailySpec(day);
    check(spec, day);
    seen.add(`${spec.comp}${spec.pal.name}`);
  }
  assert.equal(seen.size, 36, 'every landscape and palette pairing turns up');
});
for (const tier of S.TIER_IDS) {
  test(`practice ${tier}, 1-30`, () => { for (let n = 1; n <= 30; n++) check(S.practiceSpec(tier, n), `${tier} ${n}`); });
}
test('practice gets busier from tier to tier', () => {
  const avg = S.TIER_IDS.map((t) => { let a = 0; for (let n = 1; n <= 12; n++) a += S.buildLevel(S.practiceSpec(t, n)).carts.length; return a / 12; });
  for (let i = 1; i < avg.length; i++) assert.ok(avg[i] > avg[i - 1], avg.join(' '));
});
test('carts and arrows stand out on every yard, light and dark', () => {
  for (const { id } of K.LOOKS) for (const dark of [false, true]) {
    const T = K.tokens(id, dark);
    for (const pal of S.PALETTES) for (const [name, hex] of pal.colors) {
      const c = K.cartColors(hex, T), at = `${name} on ${id} ${dark ? 'dark' : 'light'}`;
      assert.ok(K.contrast(c.arrow, c.bin) >= 4.5, `${at}: arrow`);
      for (const ground of T.ground) assert.ok(Math.max(K.contrast(c.edge, ground), K.contrast(hex, ground)) >= 3, `${at}: outline`);
    }
  }
});
