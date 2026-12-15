import test from 'node:test';
import assert from 'node:assert/strict';
import { pure } from './harness.mjs';

const { R, Kit } = pure();
const same = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);

test('every third clean run in a row earns a siding for the next scene', () => {
  let bank = R.EMPTY_BANK;
  const earned = [];
  for (let i = 0; i < 7; i++) { const r = R.finishRun(bank, true, bank.siding > 0); earned.push(r.earnedSiding); bank = r.next; }
  same(earned, [false, false, true, false, false, true, false]);
  same(bank, { streak: 7, bestStreak: 7, siding: 0 });
});
test('a run that is not clean starts the count again and takes nothing else', () => {
  same(R.finishRun({ streak: 2, bestStreak: 5, siding: 0 }, false).next, { streak: 0, bestStreak: 5, siding: 0 });
  same(R.finishRun({ streak: 3, bestStreak: 3, siding: 1 }, false, false).next, { streak: 0, bestStreak: 3, siding: 1 }, 'an unused siding waits');
  same(R.finishRun({ streak: 3, bestStreak: 3, siding: 1 }, false, true).next, { streak: 0, bestStreak: 3, siding: 0 });
});
test('damaged banks are read safely', () => {
  for (const v of [null, 3, 'x', [], { streak: -1, siding: 'a', bestStreak: 1.5 }]) same(R.parseBank(v), { streak: 0, bestStreak: 0, siding: 0 });
  same(R.parseBank({ streak: 4, siding: 9 }), { streak: 4, bestStreak: 4, siding: 1 });
});
test('celebration strength', () => {
  same([R.tierOf(false, 0), R.tierOf(true, 1), R.tierOf(true, 2), R.tierOf(true, 3)], ['calm', 'perfect', 'perfect', 'streak']);
});
test('Journey keeps its old save keys', () => {
  assert.equal(R.saveKey('journey', 12), 'sandfall.save.12');
  assert.equal(new Set([R.saveKey('daily'), ...['easy', 'hard'].map((t) => R.saveKey('practice', t)), R.saveKey('journey', 0)]).size, 4);
});
test('yesterday\'s daily stays open until it is solved or a day old', () => {
  const [t, y] = ['2026-12-15', '2026-12-14'];
  assert.equal(R.dailyToOpen(t, y, null, []), t);
  assert.equal(R.dailyToOpen(t, y, { date: y }, []), y);
  assert.equal(R.dailyToOpen(t, y, { date: y }, [y]), t);
  assert.equal(R.dailyToOpen(t, y, { date: '2026-12-12' }, []), t);
});
test('daily streaks', () => {
  const s = Kit.dailyStats(['2026-12-12', '2026-12-13', '2026-12-13', 'junk', '2026-12-10'], '2026-12-14');
  same([s.total, s.current, s.longest], [3, 2, 2]);
});
