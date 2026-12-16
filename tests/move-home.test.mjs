// Moving from the old address must never lose progress.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ctx = { module: { exports: {} }, TextEncoder, TextDecoder, btoa, atob, Uint8Array };
vm.runInNewContext(fs.readFileSync(new URL('../move-home.js', import.meta.url), 'utf8'), ctx);
const { collect, pack, unpack, merge, fingerprint, hasProgress } = ctx.module.exports;
const same = (a, b, m) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b, m); // the script runs in its own context

const storage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; }, key: (i) => [...m.keys()][i],
    getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k),
    all: () => Object.fromEntries(m),
  };
};
const trip = (from, to = {}) => { const s = storage(to); merge(s, unpack(pack(collect(storage(from))))); return s.all(); };
const all = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => ['sandfall.' + k, typeof v === 'string' ? v : JSON.stringify(v)]));
// A picture like the game's: 0 is empty, 1 to 48 are grains, with the sand lying at the bottom and a few gaps in it.
const picture = (seed, height = 60) => {
  let a = seed, bin = '';
  const r = () => (a = (a * 48271) % 2147483647) / 2147483647;
  for (let y = 0; y < 120; y++) for (let x = 0; x < 180; x++) bin += String.fromCharCode(y < 120 - height - (x % 7) || r() < 0.02 ? 0 : 1 + Math.floor(r() * 48));
  return btoa(bin);
};
const save = (where, got, seed = 5) => JSON.stringify({ v: 1, ...where, at: 1000 + seed, grid: picture(seed), carts: [['track', got, 0.5, -1], ['yard', 0, 0, -1]], sidings: 3, clean: true });
const streak = (s, best, siding = 0) => ({ streak: s, bestStreak: best, siding });

test('a new visitor gets everything exactly as it was, pictures included', () => {
  const old = all({ scene: 4, unlocked: 4, completed: [0, 1, 2, 3], gold: [1], streak: streak(2, 3), 'save.4': save({ scene: 4 }, 900), 'save.1': save({ scene: 1 }, 50, 9), theme: '"dark"', mode: '"practice"',
    'practice.hard.level': 6, 'practice.hard.streak': streak(1, 1), 'practice.hard.save': save({ level: 6 }, 70, 3), 'daily.completed': ['2026-12-14'], 'daily.save': save({ date: '2026-12-15' }, 40, 8) });
  const r = trip({ ...old, 'moreGames.seen': '1', 'sandfall.move.last': 'x' });
  same(Object.keys(r).sort(), Object.keys(old).sort());
  for (const k of Object.keys(old)) assert.deepEqual(JSON.parse(r[k]), JSON.parse(old[k]), k);
});
test('the Journey keeps the furthest place, every finished scene and every gold frame', () => {
  const r = trip(all({ scene: 6, unlocked: 6, completed: [0, 1, 2, 3, 4, 5], gold: [5], streak: streak(1, 2) }), all({ scene: 1, unlocked: 1, completed: [0], gold: [0], streak: streak(3, 8, 1) }));
  same([r['sandfall.scene'], JSON.parse(r['sandfall.completed']).sort(), JSON.parse(r['sandfall.gold']).sort(), JSON.parse(r['sandfall.streak'])], ['6', [0, 1, 2, 3, 4, 5], [0, 5], streak(1, 8)]);
  const back = trip(all({ scene: 1, completed: [0], streak: streak(1, 9) }), all({ scene: 6, completed: [0, 1, 2, 3, 4, 5], streak: streak(2, 2) }));
  same([back['sandfall.scene'], JSON.parse(back['sandfall.streak'])], ['6', streak(2, 9)]);
});
test('of two saves for one scene, the one that got further is kept', () => {
  const r = (a, b) => JSON.parse(trip(all({ 'save.0': a }), all({ 'save.0': b }))['sandfall.save.0']).carts[0][1];
  assert.equal(r(save({ scene: 0 }, 900), save({ scene: 0 }, 20)), 900);
  assert.equal(r(save({ scene: 0 }, 20), save({ scene: 0 }, 900)), 900);
});
test('a scene finished here since does not come back half done', () => {
  assert.equal(trip(all({ scene: 0, 'save.0': save({ scene: 0 }, 900) }), all({ scene: 1, completed: [0] }))['sandfall.save.0'], undefined);
});
test('Practice keeps the side that is further, with its own scene', () => {
  const ahead = all({ 'practice.easy.level': 5, 'practice.easy.save': save({ level: 5 }, 10) }), behind = all({ 'practice.easy.level': 3, 'practice.easy.save': save({ level: 3 }, 999) });
  for (const r of [trip(ahead, behind), trip(behind, ahead)]) same([r['sandfall.practice.easy.level'], JSON.parse(r['sandfall.practice.easy.save']).level], ['5', 5]);
  assert.equal(trip(all({ 'practice.easy.level': 5 }), behind)['sandfall.practice.easy.save'], undefined, 'no save left over from an earlier level');
});
test('the newer daily in progress is kept', () => {
  const r = (a, b) => JSON.parse(trip(all({ 'daily.save': a }), all({ 'daily.save': b }))['sandfall.daily.save']).date;
  assert.equal(r(save({ date: '2026-12-14' }, 900), save({ date: '2026-12-15' }, 5)), '2026-12-15');
  assert.equal(r(save({ date: '2026-12-15' }, 5), save({ date: '2026-12-14' }, 900)), '2026-12-15');
});
test('many pictures stay within a sensible link, newest first', () => {
  const lots = {};
  for (let i = 0; i < 20; i++) lots[`save.${i}`] = save({ scene: i }, 10, i + 1);
  const link = pack(collect(storage(all(lots))));
  assert.ok(link.length < 130000, `${link.length}`);
  const kept = Object.keys(unpack(link));
  assert.ok(kept.includes('sandfall.save.19') && !kept.includes('sandfall.save.0'));
});

test('damaged or foreign links are ignored', () => {
  for (const bad of ['', '%%%', 'abc', btoa('{"v":2}')]) assert.equal(unpack(bad), null);
  same(unpack(btoa(JSON.stringify({ v: 1, data: { 'evil.key': 'x', 'sandfall.scene': 5 } }))), {});
  same(trip({ 'sandfall.scene': 'banana' }, { 'sandfall.scene': '3' }), { 'sandfall.scene': '3' });
});
test('only real progress changes the fingerprint and the message', () => {
  assert.equal(fingerprint(all({ scene: 3 })), fingerprint(all({ scene: 3, 'practice.easy.level': 1, theme: '"dark"' })));
  assert.notEqual(fingerprint(all({ scene: 3 })), fingerprint(all({ scene: 4 })));
  assert.equal(hasProgress(all({ scene: 0, theme: '"dark"' })), false);
  assert.equal(hasProgress(all({ scene: 0, 'save.0': save({ scene: 0 }, 30) })), true);
});
