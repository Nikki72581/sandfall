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
