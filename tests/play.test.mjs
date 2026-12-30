// Plays real scenes to the end, through the game's own simulation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { game, autoPlay } from './harness.mjs';

const plays = [['journey', 0], ['journey', 10], ['daily', '2026-12-14'], ['daily', '2027-07-21'],
  ...['easy', 'medium', 'hard', 'expert', 'extreme'].map((t, i) => ['practice', 1 + i * 5, t]),
  ['practice', 17, 'extreme']];
const { api } = game(); // Extreme 17 once kept a hint-follower shuffling carts for ever
for (const [mode, which, tier] of plays) {
  test(`${mode} ${tier || ''} ${which} can be finished`, () => {
    api.startRun(mode, which, false, tier);
    const t = autoPlay(api);
    assert.ok(t !== null, 'finished');
    assert.equal(api.state.collected, 21600);
  });
}

test('a finished Journey scene unlocks the next, and a clean one is gold', () => {
  const { api, read } = game();
  api.startScene(0);
  autoPlay(api, 1500, 0.97);
  api.state.clean = true;
  autoPlay(api);
  const clean = api.state.clean;
  assert.deepEqual([read('sandfall.scene'), read('sandfall.completed'), read('sandfall.unlocked')], [1, [0], 1]);
  assert.deepEqual(read('sandfall.gold'), clean ? [0] : null);
  assert.equal(read('sandfall.streak').streak, clean ? 1 : 0);
  assert.equal(read('sandfall.save.0'), null);
});
test('the extra siding is used once', () => {
  const { api } = game({ 'sandfall.streak': { streak: 3, bestStreak: 3, siding: 1 } });
  assert.equal(api.state.sidings.length, 4);
  api.loadMode('daily');
  assert.equal(api.state.sidings.length, 3, 'never in Daily');
});
test('a bump, a hint or a cart sent back ends a clean run, and nothing else does', () => {
  const { api } = game();
  const free = api.findHint().cart;
  api.tapYard(free);
  assert.ok(api.state.clean);
  api.tapYard(api.state.carts.find((c) => {
    const [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][c.dir], { yard, yardW, yardH } = api.state;
    for (let x = c.hx + dx, y = c.hy + dy; x >= 0 && y >= 0 && x < yardW && y < yardH; x += dx, y += dy) if (yard[y * yardW + x]) return c.state === 'yard';
    return false;
  }));
  assert.ok(!api.state.clean);
});
test('each mode keeps its own save, and a daily counts once', () => {
  const now = Date.parse('2026-12-14T20:00:00Z');
  const { api, read } = game({}, now);
  const part = {};
  for (const [mode, tier] of [['journey'], ['daily'], ['practice', 'easy'], ['practice', 'extreme']]) {
    api.loadMode(mode, tier); autoPlay(api, 200, 0.12); api.openMenu('pause'); api.closeMenu();
    api.saveNow(); part[mode + tier] = api.state.carts.reduce((a, c) => a + c.reserved, 0);
  }
  for (const [mode, tier] of [['practice', 'easy'], ['journey'], ['practice', 'extreme'], ['daily']]) {
    api.loadMode(mode, tier);
    assert.equal(api.state.carts.reduce((a, c) => a + c.reserved, 0), part[mode + tier], mode + tier);
  }
  for (let i = 0; i < 2; i++) { autoPlay(api); assert.deepEqual(read('sandfall.daily.completed'), ['2026-12-14']); api.startRun('daily', '2026-12-14'); }
  assert.equal(read('sandfall.scene'), 0);
});
test('a daily left open over midnight UTC can be finished for its own day', () => {
  const a = game({}, Date.parse('2026-12-14T23:50:00Z'));
  a.api.loadMode('daily'); autoPlay(a.api, 200, 0.1); a.api.saveNow();
  const saved = Object.fromEntries([...a.data].map(([k, v]) => [k, JSON.parse(v)]));
  const b = game(saved, Date.parse('2026-12-15T00:20:00Z'));
  assert.equal(b.api.state.which, '2026-12-14');
  assert.ok(b.api.state.collected > 0);
  const c = game(saved, Date.parse('2026-12-16T00:20:00Z'));
  assert.equal(c.api.state.which, '2026-12-16');
});

test('replaying a finished scene keeps your place in the Journey', () => {
  const { api, read } = game({ 'sandfall.scene': 9, 'sandfall.unlocked': 9, 'sandfall.completed': [0, 1, 2, 3, 4, 5, 6, 7, 8] });
  assert.ok(!api.state.replay);
  api.startScene(0);
  assert.ok(api.state.replay);
  assert.equal(read('sandfall.scene'), 9);
  autoPlay(api);
  assert.equal(read('sandfall.scene'), 9);
  api.loadMode('journey');
  assert.equal(api.state.scene, 9);
});
test('a place lost to an earlier replay is found again', () => {
  const { api } = game({ 'sandfall.scene': 1, 'sandfall.unlocked': 9, 'sandfall.completed': [0, 1, 2, 3, 4, 5, 6, 7, 8] });
  assert.equal(api.state.scene, 9);
});

// The track filled with the carts whose colors the bottom edge has least of.
// With `trickle`, they are ones that do still collect a few grains.
function crowd(api, trickle = false) {
  const role = (v) => Math.floor((v - 1) / 8), { state } = api;
  for (let tries = 0; tries < 400 && state.carts.filter((c) => c.state === 'track').length < 5; tries++) {
    const bottom = new Array(6).fill(0);
    for (let x = 0; x < 180; x++) { const v = state.grid[119 * 180 + x]; if (v) bottom[role(v)]++; }
    const free = state.carts.filter((c) => {
      if (c.state !== 'yard') return false;
      const [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][c.dir];
      for (let x = c.hx + dx, y = c.hy + dy; x >= 0 && y >= 0 && x < state.yardW && y < state.yardH; x += dx, y += dy) if (state.yard[y * state.yardW + x]) return false;
      return true;
    }).sort((a, b) => (trickle ? (bottom[a.role] || 999) - (bottom[b.role] || 999) : bottom[a.role] - bottom[b.role]));
    if (free[0] && api.trackCount() < 5) api.tapYard(free[0]);
    for (let i = 0; i < 15; i++) api.step(1 / 30);
  }
}
for (const trickle of [false, true]) {
  test(`a full track ${trickle ? 'at a trickle' : 'with no match'} gets a nudge, and it does not spoil a clean run`, () => {
    let trickled = 0;
    for (const scene of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const { api } = game();
      api.startScene(scene);
      crowd(api, trickle);
      const { state } = api, pace = [state.collected];
      for (let t = 0; t < 120 && !api.hint.cart; t += 1 / 30) { api.step(1 / 30); pace.push(state.collected); }
      if (!api.hint.cart) { assert.ok(trickle, 'a jam is always explained'); continue; }
      assert.equal(api.hint.kind, 'track', 'it points at a cart to park');
      assert.ok(state.clean, 'the run is still clean');
      const lately = pace.at(-1) - pace.at(-Math.min(pace.length, 300));
      assert.ok(lately < 216, 'only when it really is slow');
      if (lately > 0) trickled++;
    }
    if (trickle) assert.ok(trickled >= 1, 'including while a few grains still fall');
  });
}
test('following the hints never needs a nudge to rescue it', () => {
  const { api } = game();
  let nudges = 0;
  api.startScene(1);
  let next = 0;
  for (let t = 0; t < 600 && !api.state.complete; t += 1 / 30) {
    api.step(1 / 30);
    if (api.hint.cart) { nudges++; api.hint.cart = null; }
    if (t < next) continue;
    next = t + 0.4;
    const { cart, kind } = api.findHint();
    if (cart) ({ yard: api.tapYard, track: api.tapTrack, siding: api.tapSiding })[kind](cart);
  }
  assert.ok(api.state.complete);
  assert.equal(nudges, 0);
});

test('a finger that lands between carts can bump one without ending a clean run', () => {
  const { api } = game({ 'sandfall.scene': 8, 'sandfall.unlocked': 8 });
  const blocked = (unsure) => {
    for (const c of api.state.carts) {
      if (c.state !== 'yard') continue;
      api.tapYard(c, unsure);
      if (c.state === 'bump') return c;
    }
    return null;
  };
  assert.ok(blocked(true));
  assert.equal(api.state.clean, true);
  assert.ok(blocked(false));
  assert.equal(api.state.clean, false);
});

test('with five carts left the ending races, even while one is still waiting in the yard', () => {
  const { api } = game({ 'sandfall.tutorialDone': true });
  api.startRun('practice', 1, false, 'easy');
  const { state } = api;
  assert.equal(api.windingDown(), false);
  state.carts.slice(5).forEach((c) => { c.done = true; });
  assert.ok(state.carts.slice(0, 5).every((c) => c.state === 'yard'));
  assert.equal(api.windingDown(), true);
  state.complete = true;
  assert.equal(api.windingDown(), false);
});

test('a board can be finished at hyper speed, with no sand lost', () => {
  const { api } = game({ 'sandfall.tutorialDone': true });
  api.startRun('practice', 2, false, 'easy');
  const { state } = api;
  for (let t = 0; t < 1500 && !state.complete; t += 0.25) {
    api.advance(0.25);
    const { cart, kind } = api.findHint();
    if (cart) ({ yard: api.tapYard, track: api.tapTrack, siding: api.tapSiding })[kind](cart);
  }
  assert.ok(state.complete);
  assert.equal(state.collected, state.total);
  assert.ok(state.carts.every((c) => c.filled === c.cap));
});
