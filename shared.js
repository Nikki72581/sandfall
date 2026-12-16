/* Streaks, rewards and haptics shared with Untangle (from its daily.ts, rewards.ts and feedback.ts).
 * Plain JavaScript so this game needs no build step. Use as window.CalmKit. */
var CalmKit = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
  var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

  // entry.ts
  var entry_exports = {};
  __export(entry_exports, {
    BASE_HEARTS: () => BASE_HEARTS,
    BASE_UNDOS: () => BASE_UNDOS,
    CUES: () => CUES,
    EMPTY_REWARDS: () => EMPTY_REWARDS,
    Feedback: () => Feedback,
    HAPTICS: () => HAPTICS,
    MAX_BONUS_HEARTS: () => MAX_BONUS_HEARTS,
    MAX_BONUS_UNDOS: () => MAX_BONUS_UNDOS,
    STREAK_FOR_UNDO: () => STREAK_FOR_UNDO,
    completedDates: () => completedDates,
    dailyDate: () => dailyDate,
    dayName: () => dayName,
    nextDailyTime: () => nextDailyTime,
    dailyStats: () => dailyStats,
    dayOffset: () => dayOffset,
    failLevel: () => failLevel,
    finishLevel: () => finishLevel,
    iosTickSupported: () => iosTickSupported,
    parseRewards: () => parseRewards,
    rewardMessage: () => rewardMessage,
    validDate: () => validDate
  });

  // ../games/untangle/src/daily.ts
  var DAY_MS = 864e5;
  function dailyDate(now = /* @__PURE__ */ new Date()) {
    return now.toISOString().slice(0, 10);
  }
  function dayOffset(date, offset) {
    return dailyDate(new Date(Date.parse(date + "T00:00:00Z") + offset * DAY_MS));
  }
  function validDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const ms = Date.parse(value + "T00:00:00Z");
    return Number.isFinite(ms) && dailyDate(new Date(ms)) === value;
  }
  /** A daily puzzle's date in words: "Tuesday, December 15", or "Dec 15" where space is short. */
  function dayName(date, short = false) {
    return new Date(date + 'T00:00:00Z').toLocaleDateString('en-US', short ? { month: 'short', day: 'numeric', timeZone: 'UTC' } : { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  }

  /** When the next daily arrives (midnight UTC), on the player's own clock: "7:00 PM". */
  function nextDailyTime(now = new Date(), timeZone) {
    return new Date(Date.parse(dayOffset(dailyDate(now), 1) + 'T00:00:00Z')).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone }).replace(/\s/g, '\u00a0');
  }
  function completedDates(value) {
    return Array.isArray(value) ? [...new Set(value.filter(validDate))].sort() : [];
  }
  function dailyStats(value, today = dailyDate()) {
    const dates = completedDates(value).filter((date) => date <= today);
    const done = new Set(dates);
    let longest = 0;
    let run = 0;
    let previous;
    for (const date of dates) {
      run = previous && dayOffset(previous, 1) === date ? run + 1 : 1;
      longest = Math.max(longest, run);
      previous = date;
    }
    let current = 0;
    let cursor = done.has(today) ? today : dayOffset(today, -1);
    while (done.has(cursor)) {
      current++;
      cursor = dayOffset(cursor, -1);
    }
    const calendar = Array.from({ length: 14 }, (_, i) => {
      const date = dayOffset(today, i - 13);
      return { date, complete: done.has(date), today: date === today };
    });
    return { total: dates.length, current, longest, calendar, todayComplete: done.has(today) };
  }

  // ../games/untangle/src/rewards.ts
  var BASE_HEARTS = 3;
  var BASE_UNDOS = 3;
  var MAX_BONUS_HEARTS = 2;
  var MAX_BONUS_UNDOS = 1;
  var STREAK_FOR_UNDO = 3;
  var EMPTY_REWARDS = { bonusHearts: 0, bonusUndos: 0, streak: 0, bestStreak: 0 };
  var count = (v, max = Number.MAX_SAFE_INTEGER) => typeof v === "number" && Number.isInteger(v) && v >= 0 ? Math.min(v, max) : 0;
  function parseRewards(value) {
    if (!value || typeof value !== "object") return { ...EMPTY_REWARDS };
    const v = value;
    const streak = count(v.streak);
    return {
      bonusHearts: count(v.bonusHearts, MAX_BONUS_HEARTS),
      bonusUndos: count(v.bonusUndos, MAX_BONUS_UNDOS),
      streak,
      bestStreak: Math.max(streak, count(v.bestStreak))
    };
  }
  function finishLevel(r, heartsLeft, clean) {
    const kept = Math.max(0, heartsLeft - BASE_HEARTS);
    const bonusHearts = Math.min(MAX_BONUS_HEARTS, kept + (clean ? 1 : 0));
    const streak = clean ? r.streak + 1 : 0;
    const earnedUndo = clean && streak % STREAK_FOR_UNDO === 0;
    return {
      next: {
        bonusHearts,
        bonusUndos: earnedUndo ? MAX_BONUS_UNDOS : 0,
        streak,
        bestStreak: Math.max(r.bestStreak, streak)
      },
      perfect: clean,
      earnedHeart: clean && bonusHearts > kept,
      earnedUndo
    };
  }
  function failLevel(r) {
    return { bonusHearts: 0, bonusUndos: 0, streak: 0, bestStreak: r.bestStreak };
  }
  function rewardMessage(res) {
    if (!res.perfect) {
      return res.next.bonusHearts > 0 ? `${res.next.bonusHearts} bonus ${res.next.bonusHearts === 1 ? "heart carries" : "hearts carry"} over.` : "Clear a level with no blocked taps to earn a bonus heart.";
    }
    const parts = [`Perfect! ${res.next.streak > 1 ? `${res.next.streak} in a row. ` : ""}`];
    parts.push(res.earnedHeart ? "+1 heart for the next level." : "Your bonus hearts are full.");
    if (res.earnedUndo) parts.push(" Streak bonus: +1 undo.");
    return parts.join("");
  }

  // ../games/untangle/src/feedback.ts
  var CUES = {
    clear: [{ hz: 660, at: 0, duration: 0.13, volume: 0.055 }, { hz: 880, at: 0.045, duration: 0.19, volume: 0.035 }],
    blocked: [{ hz: 196, at: 0, duration: 0.095, volume: 0.055 }],
    undo: [{ hz: 587, at: 0, duration: 0.12, volume: 0.035 }, { hz: 440, at: 0.055, duration: 0.13, volume: 0.025 }],
    hint: [{ hz: 784, at: 0, duration: 0.2, volume: 0.035 }],
    complete: [{ hz: 523.25, at: 0, duration: 0.32, volume: 0.045 }, { hz: 659.25, at: 0.09, duration: 0.33, volume: 0.04 }, { hz: 783.99, at: 0.18, duration: 0.4, volume: 0.035 }, { hz: 1046.5, at: 0.27, duration: 0.42, volume: 0.025 }],
    // A perfect level lifts through a major seventh before it settles.
    perfect: [{ hz: 659.25, at: 0, duration: 0.32, volume: 0.045 }, { hz: 783.99, at: 0.08, duration: 0.34, volume: 0.04 }, { hz: 987.77, at: 0.16, duration: 0.38, volume: 0.03 }, { hz: 1046.5, at: 0.28, duration: 0.48, volume: 0.028 }],
    // A streak rings out on open fifths.
    streak: [{ hz: 392, at: 0, duration: 0.5, volume: 0.04 }, { hz: 587.33, at: 0.08, duration: 0.46, volume: 0.038 }, { hz: 783.99, at: 0.17, duration: 0.46, volume: 0.032 }, { hz: 1174.66, at: 0.28, duration: 0.5, volume: 0.024 }]
  };
  var HAPTICS = {
    clear: 12,
    blocked: 24,
    undo: 10,
    hint: 8,
    complete: [15, 45, 20],
    perfect: [15, 40, 15, 25],
    streak: [12, 30, 12, 30, 12]
  };
  function iosTickSupported(userAgent, maxTouchPoints) {
    const ios = /iPhone|iPad|iPod/.test(userAgent) || /Macintosh/.test(userAgent) && maxTouchPoints > 1;
    if (!ios) return false;
    const version = /OS (\d+)_/.exec(userAgent) ?? /Version\/(\d+)/.exec(userAgent);
    return !!version && Number(version[1]) >= 18;
  }
  function tickLabel() {
    const label = document.createElement("label");
    label.dataset.hapticTick = "";
    label.setAttribute("aria-hidden", "true");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    input.tabIndex = -1;
    Object.assign(input.style, { position: "absolute", width: "1px", height: "1px", margin: "0", opacity: "0", visibility: "hidden", pointerEvents: "none" });
    input.addEventListener("click", (e) => e.stopPropagation());
    label.append(input);
    return label;
  }
  var Feedback = class {
    constructor() {
      __publicField(this, "context", null);
      __publicField(this, "gain", null);
      __publicField(this, "lastCue", -Infinity);
      /** iPhone: set when a cue asks for a tick, used up by the tap that is still in progress. */
      __publicField(this, "tickArmed", false);
      __publicField(this, "tickGate", false);
      __publicField(this, "sound", false);
      __publicField(this, "haptics", false);
      __publicField(this, "vibrates", typeof navigator !== "undefined" && typeof navigator.vibrate === "function");
      __publicField(this, "ticks", !this.vibrates && typeof navigator !== "undefined" && iosTickSupported(navigator.userAgent, navigator.maxTouchPoints ?? 0));
    }
    get hapticsSupported() {
      return this.vibrates || this.ticks;
    }
    /** True when haptics are the iPhone's light ticks rather than vibration patterns. */
    get hapticsAreTicks() {
      return this.ticks;
    }
    setSound(on) {
      this.sound = on;
      if (this.context && this.gain) {
        const t = this.context.currentTime;
        this.gain.gain.cancelScheduledValues(t);
        this.gain.gain.setValueAtTime(on ? 0.8 : 0, t);
      }
    }
    setHaptics(on) {
      this.haptics = on;
      if (!on && this.vibrates) {
        try {
          navigator.vibrate(0);
        } catch {
        }
      }
    }
    /** Only called from a user gesture, including the explicit settings preview. */
    play(cue, reduceMotion) {
      if (this.haptics && !reduceMotion && !document.hidden) this.buzz(cue);
      if (!this.sound || document.hidden) return;
      try {
        if (!this.context) {
          const Audio = window.AudioContext ?? window.webkitAudioContext;
          if (!Audio) return;
          this.context = new Audio();
          this.gain = this.context.createGain();
          this.gain.gain.value = 0.8;
          this.gain.connect(this.context.destination);
        }
        const context = this.context;
        if (context.state === "closed") return;
        if (context.state !== "running") {
          const requested = performance.now();
          void context.resume().then(() => {
            if (this.sound && !document.hidden && context.state === "running" && performance.now() - requested < 250) this.tone(cue, context);
          }).catch(() => {
          });
          return;
        }
        this.tone(cue, context);
      } catch {
      }
    }
    /** Vibrate (Android) or tick (iPhone). Haptics must never interrupt gameplay. */
    buzz(cue) {
      try {
        if (this.vibrates) navigator.vibrate(HAPTICS[cue]);
        else if (this.ticks) this.tickArmed = true;
      } catch {
      }
    }
    /**
     * iPhone: let real taps on `el` tick. Safari only ticks when a tap toggles a switch,
     * so the tap passes through a hidden switch's label, and the toggle is cancelled
     * unless that tap played a cue (an arrow tap on the board, or a button's action).
     * A canvas is wrapped in the label (display: contents keeps the layout); anything
     * else, such as a button, gets the label laid over it as a child.
     */
    tickOnTap(el) {
      if (!this.ticks) return;
      this.installTickGate();
      const label = tickLabel();
      if (el instanceof HTMLCanvasElement) {
        label.style.display = "contents";
        el.replaceWith(label);
        label.prepend(el);
        el.addEventListener("click", () => {
        });
      } else {
        Object.assign(label.style, { position: "absolute", inset: "0", borderRadius: "inherit", touchAction: "manipulation" });
        label.style.setProperty("-webkit-tap-highlight-color", "transparent");
        if (getComputedStyle(el).position === "static") el.style.position = "relative";
        el.append(label);
      }
    }
    /** Each tap starts unarmed. The last click listener lets the switch toggle only if the tap armed it. */
    installTickGate() {
      if (this.tickGate) return;
      this.tickGate = true;
      window.addEventListener("pointerdown", () => {
        this.tickArmed = false;
      }, true);
      document.addEventListener("click", (e) => {
        if (!(e.target instanceof Element) || !e.target.closest("label[data-haptic-tick]")) return;
        if (this.tickArmed) this.tickArmed = false;
        else e.preventDefault();
      });
    }
    tone(cue, context) {
      try {
        const time = context.currentTime;
        if (cue !== "complete" && cue !== "perfect" && cue !== "streak" && time - this.lastCue < 0.065) return;
        this.lastCue = time;
        for (const note of CUES[cue]) {
          const start = time + note.at;
          const oscillator = context.createOscillator();
          const envelope = context.createGain();
          oscillator.type = cue === "blocked" ? "triangle" : "sine";
          oscillator.frequency.value = note.hz;
          envelope.gain.setValueAtTime(1e-4, start);
          envelope.gain.exponentialRampToValueAtTime(note.volume, start + 0.012);
          envelope.gain.exponentialRampToValueAtTime(1e-4, start + note.duration);
          oscillator.connect(envelope);
          envelope.connect(this.gain);
          oscillator.onended = () => {
            oscillator.disconnect();
            envelope.disconnect();
          };
          oscillator.start(start);
          oscillator.stop(start + note.duration + 0.015);
        }
      } catch {
      }
    }
  };
  return __toCommonJS(entry_exports);
})();
globalThis.CalmKit = CalmKit;
