/* Sandfall: clean runs, streaks and which save belongs to which mode.
 *
 * Small pure functions with no page in sight, so tests/runs.test.mjs can check
 * them directly. The day counting for Daily comes from shared.js (CalmKit).
 */
(() => {
  'use strict';

  const MODES = ['journey', 'daily', 'practice'];
  const STREAK_FOR_SIDING = 3; // clean runs in a row that earn an extra siding
  const EMPTY_BANK = { streak: 0, bestStreak: 0, siding: 0 };

  const whole = (v) => (Number.isInteger(v) && v > 0 ? v : 0);
  /** Read a stored bank, whatever state it is in. */
  function parseBank(v) {
    if (!v || typeof v !== 'object') return { ...EMPTY_BANK };
    const streak = whole(v.streak);
    return { streak, bestStreak: Math.max(streak, whole(v.bestStreak)), siding: whole(v.siding) ? 1 : 0 };
  }

  /**
   * A scene is finished. A clean run (no bump, no hint, no cart sent back to
   * the yard) extends the streak, and every third one in a row earns an extra
   * siding for the next scene. Anything else just starts the count again.
   * `usedSiding`: this scene was played with the extra siding. If it wasn't
   * (say, an older save was finished first), the siding waits for the next one.
   */
  function finishRun(bank, clean, usedSiding = false) {
    const b = parseBank(bank);
    const streak = clean ? b.streak + 1 : 0;
    const earnedSiding = clean && streak % STREAK_FOR_SIDING === 0;
    const kept = usedSiding ? 0 : b.siding;
    return {
      clean, earnedSiding,
      next: { streak, bestStreak: Math.max(b.bestStreak, streak), siding: earnedSiding || kept ? 1 : 0 },
    };
  }

  /** The friendly line on the result card. `known`: the player already has a gold frame, so no need to explain it again. */
  function runMessage(result, known = false) {
    if (!result.clean) return known ? 'A lovely picture.' : 'Finish a scene without a bump, a hint or a cart sent back, and it gets a gold frame.';
    const { streak } = result.next;
    return (streak > 1 ? `A clean run, ${streak} in a row.` : 'A clean run.') +
      (result.earnedSiding ? ' Your next scene has an extra siding.' : '');
  }

  /** How big the celebration is: every finish, a clean run, or three and more in a row. */
  const tierOf = (clean, streak) => (!clean ? 'calm' : streak >= STREAK_FOR_SIDING ? 'streak' : 'perfect');

  // Journey keeps the keys it has always had: one save per scene.
  const saveKey = (mode, which) =>
    mode === 'daily' ? 'sandfall.daily.save'
    : mode === 'practice' ? `sandfall.practice.${which}.save`
    : `sandfall.save.${which}`;
  const bankKey = (mode, tier) => (mode === 'practice' ? `sandfall.practice.${tier}.streak` : 'sandfall.streak');

  /**
   * Which date Daily should open on. Normally today, but a scene begun
   * yesterday and not finished stays open: midnight UTC falls in the middle of
   * the evening in much of the world.
   */
  function dailyToOpen(today, yesterday, saved, completed) {
    return saved && saved.date === yesterday && !completed.includes(yesterday) ? yesterday : today;
  }

  globalThis.SandRuns = { MODES, STREAK_FOR_SIDING, EMPTY_BANK, parseBank, finishRun, runMessage, tierOf, saveKey, bankKey, dailyToOpen };
})();
