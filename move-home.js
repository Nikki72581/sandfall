/* Moves Sandfall players from the old address to the new one, progress included.
 *
 * Browsers keep saves separate for each web address, so a plain redirect would
 * leave everyone back at level 1. Instead, this runs before the game starts:
 *
 * - On the OLD address it checks that the new one can be reached, then goes
 *   there with the player's saves in the part of the link after "#". That part
 *   stays in the browser and is never sent to a server. If the new address
 *   can't be reached (no connection), the game simply opens here as before.
 * - On the NEW address it merges those saves in, tidies the link and shows a
 *   short note. Merging never replaces further progress with less.
 *
 * The old saves are left where they are, as a backup. Copies installed on a
 * home screen from the old address are left alone: an installed iPhone app
 * keeps its own storage, so moving it could lose progress.
 *
 * Same approach as Untangle's public/move-home.js, with Sandfall's own saves.
 * If you change this file, raise the ?v= numbers (see the README).
 */
(function (root) {
  'use strict';

  var OLD_HOSTS = ['sandfall-ivory.vercel.app'];
  var NEW_HOME = 'https://sandfall.cozyhillgames.com';
  var TAG = '#move=';
  var REACH_MS = 2500;   // how long to wait for the new address to answer
  var LINK_MAX = 100000; // saved pictures take the most room; the newest go first

  var LAST = 'sandfall.move.last'; // the progress already brought over, so it's only merged once
  var KEY = /^sandfall\.[A-Za-z0-9._-]+$/;
  var DAILY_DONE = 'sandfall.daily.completed';
  var SCENE = 'sandfall.scene', UNLOCKED = 'sandfall.unlocked', DONE = 'sandfall.completed', GOLD = 'sandfall.gold', STREAK = 'sandfall.streak';
  var COLS = 180, ROWS = 120;   // the picture, in grains (see scenes.js)
  var DATE = /^\d{4}-\d{2}-\d{2}$/;

  // ---------- Packing the saves into a link ----------
  function collect(storage) {
    var data = {};
    for (var i = 0; i < storage.length; i++) {
      var k = storage.key(i);
      if (KEY.test(k) && k.indexOf('sandfall.move.') !== 0) data[k] = storage.getItem(k);
    }
    return data;
  }
  // A saved picture is 21,600 grains, each a number from 0 (empty) to 48. Written
  // out one character per grain, column by column, without the empty top of each
  // column, it's half the size or less. It opens to exactly the same save.
  var LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  function squeeze(grid) {
    var bin, out = '', x, y, top;
    try { bin = atob(grid); } catch (e) { return null; }
    if (bin.length !== COLS * ROWS) return null;
    for (x = 0; x < COLS; x++) {
      for (top = 0; top < ROWS && !bin.charCodeAt(top * COLS + x); top++);
      out += LETTERS[top >> 6] + LETTERS[top & 63];
      for (y = top; y < ROWS; y++) {
        var v = bin.charCodeAt(y * COLS + x);
        if (v > 63) return null;
        out += LETTERS[v];
      }
    }
    return out;
  }
  function unsqueeze(text) {
    var cells = new Array(COLS * ROWS).fill(0), at = 0, bin = '';
    for (var x = 0; x < COLS; x++) {
      var top = LETTERS.indexOf(text[at]) * 64 + LETTERS.indexOf(text[at + 1]);
      at += 2;
      for (var y = top; y < ROWS; y++) cells[y * COLS + x] = LETTERS.indexOf(text[at++]);
    }
    if (at !== text.length) return null;
    for (var i = 0; i < cells.length; i += 5400) bin += String.fromCharCode.apply(null, cells.slice(i, i + 5400));
    return btoa(bin);
  }
  /** The link is the saves, then each picture after a dot. Newest pictures first, until it's long enough. */
  function pack(data) {
    var small = {}, pictures = [], length = 0;
    Object.keys(data).map(function (k) { return { k: k, save: isSave(k) ? object(data[k]) : {} }; })
      .sort(function (a, b) { return whole(b.save.at) - whole(a.save.at); })
      .forEach(function (item) {
        var picture = typeof item.save.grid === 'string' ? squeeze(item.save.grid) : null;
        if (!picture) { if (!isSave(item.k)) small[item.k] = data[item.k]; return; }
        if (length + picture.length > LINK_MAX) return; // stays at the old address
        length += picture.length;
        item.save.grid = pictures.length;
        pictures.push(picture);
        small[item.k] = JSON.stringify(item.save);
      });
    var bytes = new TextEncoder().encode(JSON.stringify({ v: 1, data: small })), s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return [btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')].concat(pictures).join('.');
  }
  function unpack(text) {
    try {
      var parts = text.split('.');
      var s = atob(parts[0].replace(/-/g, '+').replace(/_/g, '/'));
      var bytes = new Uint8Array(s.length);
      for (var i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
      var parsed = JSON.parse(new TextDecoder().decode(bytes));
      if (!parsed || parsed.v !== 1 || !parsed.data || typeof parsed.data !== 'object') return null;
      var data = {};
      Object.keys(parsed.data).forEach(function (k) {
        var v = parsed.data[k];
        if (!KEY.test(k) || k.indexOf('sandfall.move.') === 0 || typeof v !== 'string') return;
        if (!isSave(k)) { data[k] = v; return; }
        var save = object(v), picture = parts[save.grid + 1];
        save.grid = picture ? unsqueeze(picture) : null;
        if (save.grid) data[k] = JSON.stringify(save);
      });
      return data;
    } catch (e) { return null; }
  }

  // ---------- Merging ----------
  function read(v) {
    try { return JSON.parse(v); } catch (e) { return null; }
  }
  function object(v) {
    v = read(v);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  }
  function whole(v) {
    return Number.isSafeInteger(v) && v > 0 ? v : 0;
  }
  function levelOf(v) { return whole(read(v)); }
  function dates(v) {
    var list = read(v);
    return Array.isArray(list) ? list.filter(function (d) { return typeof d === 'string' && DATE.test(d); }) : [];
  }
  function union(a, b) {
    return a.concat(b).filter(function (x, i, all) { return all.indexOf(x) === i; });
  }
  function numbers(v) {
    var list = read(v);
    return Array.isArray(list) ? list.filter(function (n) { return Number.isSafeInteger(n) && n >= 0; }) : [];
  }
  function isSave(k) { return /^sandfall\.(save\.\d+|daily\.save|practice\.[a-z]+\.save)$/.test(k); }
  /** Grains collected in a saved scene: how far it got. */
  function collected(save) {
    return Array.isArray(save.carts) ? save.carts.reduce(function (n, c) { return n + (Array.isArray(c) ? whole(c[1]) : 0); }, 0) : 0;
  }
  /** The furthest Journey scene reached, worked out the way the game does. `get` reads a key. */
  function placeOf(get) {
    return numbers(get(DONE)).reduce(function (n, d) { return Math.max(n, d + 1); }, Math.max(levelOf(get(SCENE)), levelOf(get(UNLOCKED))));
  }
  function isRecord(k) {
    return k === SCENE || k === UNLOCKED || k === DONE || k === GOLD || k === DAILY_DONE || /^sandfall\.practice\.[a-z]+\.level$/.test(k);
  }
  /** What makes one trip different from another: scenes and levels reached, frames and dailies. */
  function fingerprint(data) {
    return Object.keys(data).filter(function (k) {
      return isRecord(k) && !/^(0|1|\[\])$/.test(data[k]);
    }).sort().map(function (k) { return k + '=' + data[k]; }).join(';');
  }
  /** True when there's something worth mentioning: a finished scene, a scene under way, or a finished daily. */
  function hasProgress(data) {
    return placeOf(function (k) { return data[k] === undefined ? null : data[k]; }) > 0 || dates(data[DAILY_DONE]).length > 0 ||
      Object.keys(data).some(function (k) {
        return isSave(k) ? collected(object(data[k])) > 0 : /^sandfall\.practice\.[a-z]+\.level$/.test(k) && levelOf(data[k]) > 1;
      });
  }
  function merge(storage, data) {
    var handled = {};
    function here(k) { return storage.getItem(k); }
    function there(k) { return data[k] === undefined ? null : data[k]; }
    function put(k, v) {
      if (v === null) storage.removeItem(k);
      else storage.setItem(k, v);
    }
    // A streak goes with the side that is further, but the best one is a record.
    function streak(k, theirs) {
      handled[k] = true;
      var a = object(here(k)), b = object(there(k));
      var best = Math.max(whole(a.bestStreak), whole(a.streak), whole(b.bestStreak), whole(b.streak));
      if (theirs || here(k) === null) put(k, there(k));
      var now = object(here(k));
      if (best > Math.max(whole(now.bestStreak), whole(now.streak))) {
        now.bestStreak = best;
        put(k, JSON.stringify(now));
      }
    }
    function drop(k) { delete data[k]; }

    // Journey: the furthest place, every finished scene and every gold frame.
    var doneHere = numbers(here(DONE)), doneThere = numbers(there(DONE));
    streak(STREAK, placeOf(there) > placeOf(here));
    [SCENE, UNLOCKED].forEach(function (k) {
      handled[k] = true;
      if (levelOf(there(k)) > levelOf(here(k))) put(k, String(levelOf(there(k))));
    });
    [DONE, GOLD].forEach(function (k) {
      handled[k] = true;
      var all = union(numbers(here(k)), numbers(there(k)));
      if (all.length) put(k, JSON.stringify(all));
    });

    // Practice: each difficulty keeps the side that is further, with its scene and streak.
    Object.keys(data).forEach(function (k) {
      var m = /^(sandfall\.practice\.[a-z]+\.)level$/.exec(k);
      if (!m) return;
      handled[k] = true;
      var save = m[1] + 'save', theirs = levelOf(data[k]), mine = Math.max(1, levelOf(here(k)));
      streak(m[1] + 'streak', theirs > mine);
      if (theirs > mine) { put(k, String(theirs)); put(save, there(save)); drop(save); }
      else if (theirs < mine) drop(save);
    });

    if (data[DAILY_DONE] !== undefined) {
      handled[DAILY_DONE] = true;
      var days = union(dates(storage.getItem(DAILY_DONE)), dates(data[DAILY_DONE])).sort();
      if (days.length) storage.setItem(DAILY_DONE, JSON.stringify(days));
    }
    // Scenes under way: the one that got further. A newer day's daily always wins.
    Object.keys(data).filter(isSave).forEach(function (k) {
      handled[k] = true;
      var a = object(here(k)), b = object(data[k]);
      if (Number.isSafeInteger(b.scene) && doneHere.indexOf(b.scene) >= 0 && doneThere.indexOf(b.scene) < 0) return; // finished here since
      if (b.level !== undefined && b.level !== Math.max(1, levelOf(here(k.replace(/save$/, 'level'))))) return;
      var newer = b.date && a.date && b.date !== a.date ? b.date > a.date : collected(b) > collected(a);
      if (here(k) === null || newer) put(k, data[k]);
    });
    // Settings: keep what's here, fill in what's missing.
    Object.keys(data).forEach(function (k) {
      if (!handled[k] && storage.getItem(k) === null) storage.setItem(k, data[k]);
    });
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = { collect: collect, pack: pack, unpack: unpack, merge: merge, fingerprint: fingerprint, hasProgress: hasProgress };
    return;
  }
  if (root.COZY_GAME) return; // inside the Cozy Hill app there's nothing to move

  // ---------- Old address: take the player to the new one ----------
  function leave() {
    var installed = navigator.standalone === true || (root.matchMedia && matchMedia('(display-mode: standalone)').matches);
    if (installed) return;
    var html = document.documentElement;
    var show = function () { html.style.visibility = ''; root.SANDFALL_MOVING = false; };
    root.SANDFALL_MOVING = true;    // analytics waits, so a visit isn't counted at both addresses
    html.style.visibility = 'hidden'; // no flash of the game before it moves
    var gone = false;
    var timer = setTimeout(function () { gone = true; show(); }, REACH_MS);
    fetch(NEW_HOME + '/favicon.svg', { mode: 'no-cors', cache: 'no-store' }).then(function () {
      if (gone) return;
      clearTimeout(timer);
      var saves = '';
      try { saves = TAG + pack(collect(localStorage)); } catch (e) { saves = TAG + pack({}); }
      location.replace(NEW_HOME + '/' + location.search + saves);
      setTimeout(show, 4000); // in case the browser refuses to go
    }).catch(function () { clearTimeout(timer); show(); });
  }

  // ---------- New address: bring the saves in ----------
  function arrive() {
    var data = unpack(location.hash.slice(TAG.length));
    history.replaceState(null, '', location.pathname + location.search);
    if (!data) return;
    var first = true;
    try {
      var print = fingerprint(data);
      var last = localStorage.getItem(LAST);
      first = last === null;
      if (last !== print) {
        merge(localStorage, data);
        localStorage.setItem(LAST, print);
      }
    } catch (e) { return; /* storage blocked or full: nothing to bring in */ }
    if (first) document.addEventListener('DOMContentLoaded', function () { welcome(hasProgress(data)); });
  }
  function welcome(withProgress) {
    var note = document.createElement('div');
    note.className = 'moved-note';
    note.setAttribute('role', 'status');
    var text = document.createElement('p');
    var title = document.createElement('b');
    title.textContent = 'Sandfall has a new home';
    text.append(title, (withProgress ? 'Your progress came with you. ' : '') + 'If you bookmarked the game, save this page instead.');
    var ok = document.createElement('button');
    ok.type = 'button';
    ok.textContent = 'GOT IT';
    ok.addEventListener('click', function () { note.remove(); });
    note.append(text, ok);
    document.body.append(note);
  }

  if (OLD_HOSTS.indexOf(location.hostname) >= 0) leave();
  else if (location.hash.indexOf(TAG) === 0) arrive();
})(typeof window === 'undefined' ? globalThis : window);
