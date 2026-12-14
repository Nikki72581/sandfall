# Sandfall

A calm sand-sorting puzzle. Each scene is a landscape made of 21,600 grains of simulated sand. The grains fall, slide and pour like sand in an hourglass.

## Scenes
There are six landscapes, each with its own palette: **River Valley** (a winding river, pines and hills), **Desert Dusk** (mesas, dunes, saguaros and an oasis), **Coastal Morning** (a cliff with a lighthouse, a sailboat and a beach), **Autumn Orchard** (rows of fruit trees, a farmhouse and a pond), **Northern Night** (an aurora, moonlit peaks mirrored in a lake and a cabin) and **Lavender Fields** (lavender rows running to the horizon, a lone tree and poppies). From scene 7 they come round again ("Desert Dusk II" and so on) with new layouts and the palettes swapped between them, so the first 36 scenes all look different. The landscapes are drawn by the composer functions in `game.js` (`desertDusk`, `coastalMorning`, ...).

## How to play
- **The yard:** carts are packed in a yard. Each has an arrow. Tap a cart and it rolls that way if its path is clear. If another cart is in the way, it bumps and slides back.
- **The track:** freed carts join a looping track under the picture, up to 5 at a time.
- **Collecting sand:** each cart opens a small gate under itself as it passes. Grains of its color pour through in a stream, and the sand above collapses into a funnel. Full carts leave the track.
- **Sidings:** tap a cart on the track to park it on a siding, and tap it again to send it back out. When every siding is full, tapping a track cart sends it back to its old spot in the yard, so you can never get stuck.

**Hint:** the lightbulb (top left) points at one useful move for a few seconds: the waiting cart (free in the yard or parked) with the most of its color along the bottom, a cart to park when the track is jammed, or a track cart that is barely filling while another color covers the bottom. It then rests for a few seconds before you can ask again.

**First-time walkthrough:** on a new player's first scene, a bubble points at what to do (tap a cart, watch it fill, park one on a siding, hold to fast-forward) and moves on as you do each step. Skip it any time; replay it from Settings → Show tutorial.

**Menu:** the game opens on a title screen (Play / Continue, Scenes, Settings, New game). The pause button (top left) or Esc pauses the game and opens the same menu, with Resume and Restart scene. Switching away from the app also pauses it.

**Scenes gallery:** Scenes in the menu shows your collection: every finished picture (replay any of them), the scene you're on with its progress, and the next locked one. Thumbnails are drawn from each scene's seed, so they take no storage.

**Saving:** progress saves automatically every few seconds and whenever you switch away or close the game, so reopening picks up exactly where you left off. Each scene keeps its own save, so you can switch scenes from the menu without losing your place. Restart scene or finishing a scene clears that scene's save.

**Difficulty:** scenes ease in. Scenes 1–2 use four colors (the least-used colors are folded into their closest neighbour), scenes 3–5 use five, and from scene 6 all six. Carts start bigger, so there are fewer of them (about 14–16 at first), in a roomier yard where fewer carts block each other. By scene 10 everything is at full strength (about 22–25 carts in a tight yard). The curve is set by `difficulty()` in `game.js`.

**Scene complete:** when the last cart fills, sand rains back into the empty frame and settles into the finished picture, bottom rows first, before the Scene Complete card appears. It takes about three seconds; tap to skip.

**Sound:** the sand hisses as it pours, a cart rumbles softly as it rolls out of the tunnel onto the track, and a bell rings when one fills. Taps make no sound. Settings → Ambience adds a soft background pad and breeze (on by default). The mute button silences everything, and nothing plays until you've tapped something. All of it is synthesized with Web Audio, so there are no sound files.

**Fast forward:** press and hold any empty spot on the board to run the game at 3x speed; let go to ease back to normal.

**Colorblind play:** turn on Settings → Color symbols to add a shape for each color (circle, triangle, square, diamond, star, plus) on every cart and in a strip under the picture showing which colors sit along its bottom edge. All six palettes were checked with color-blindness simulations (protanopia, deuteranopia, tritanopia) and adjusted so every pair of colors stays clearly distinct.

**Dark mode:** the moon/sun button in the header switches between light and dark. Until you pick one, the game follows your device's setting, and your choice is remembered.

Plain HTML, CSS and JavaScript. It needs no build step and no dependencies.

## Install it as an app
Sandfall is a Progressive Web App (PWA): you can install it from the browser and it then opens from its own icon, full screen and offline.

- **iPhone / iPad (Safari):** tap **Install app** in the main menu, or tap Share → **Add to Home Screen** → **Add**.
- **Android, Chrome or Edge on a computer:** tap **Install app** in the main menu, or use the install icon in the address bar.

How it works:
- `manifest.webmanifest` tells the browser the app's name, icons, colors and that it should open full screen (`"display": "standalone"`).
- `sw.js` is a service worker: a small script the browser keeps running in the background. It caches the game's files so it loads with no connection. The page is always fetched fresh when you're online, so new deploys show up on the next launch.
- `pwa.js` registers the service worker and shows the install button (the browser's own prompt on Android and desktop, step-by-step instructions on iPhone, which has no install prompt).
- `vercel.json` makes sure browsers always check for a new `sw.js` instead of caching an old one.
- **When releasing a change:** `index.html` loads `game.js`, `style.css` and `pwa.js` with a `?v=` number. Raise it (in `index.html` and in the file list in `sw.js`) whenever those files change, so installed copies never mix a new page with an old cached script.
- Icons are in `icons/` (`icon.svg` is the source; the PNGs are rendered from it).

Service workers only run over https (or on localhost), so offline mode works on the Vercel site, not when opening `index.html` directly from disk.

## Run locally
Open `index.html` in a browser, or run `npx serve .` (or `python3 -m http.server`) from this folder. Use the local server to try offline mode.

## Deploy to Vercel
- **Dashboard:** push this folder to GitHub, then import it at vercel.com/new. Use the "Other" preset and leave the build command empty.
- **CLI:** run `npx vercel --prod` from this folder.

## Tuning (top of `game.js`)
| Setting | What it does |
|---|---|
| `COLS`, `ROWS` | Picture resolution in grains (180 × 120 = 21,600 grains) |
| `FALL_RATE` | How fast grains fall and settle |
| `SLIDE_CHANCE` | How readily grains slide off slopes (lower means steeper, slower piles) |
| `GATE` | How wide the opening under each cart is, in grains |
| `TRACK_CAP` | How many carts fit on the track |
| `LAP_SECONDS` | How long a cart takes to cross the track (higher is calmer) |
| `PULL_RATE` | How fast sand pours into a passing cart |
| `CART_TARGETS` | Small and large cart capacities (scaled per scene by the difficulty curve) |
| `RAMP_SCENES` | How many scenes the difficulty curve takes to reach full strength |
| `REBUILD_SECONDS` | How long the end-of-scene picture rebuild takes |
| `AMB_LEVEL`, `AMB_CHORD_SECONDS` | Ambience volume, and how long each chord lasts |
| `YARD_COLS`, `YARD_ROWS` | Starting yard size (it grows if a level needs more room) |
| `START_SIDINGS` | How many sidings you start with |
| `SHADE_STEPS` | Tone steps within each color, used for gradients, ripples and furrows |
| `PALETTES` | Scene names and colors (six scenes, then they repeat with new layouts) |

Levels are generated from a seed and are always solvable. The game simulates draining the picture to decide which carts exist, then packs the yard so a valid release order always exists. The difficulty curve only changes how many colors, how big the carts and how tight the packing are, never that guarantee.

**Testing solvability:** `window.sandfall` exposes the game for testing. Auto-play a scene from the browser console by calling `sandfall.startScene(i)`, then repeatedly `sandfall.step(1/30)`, and every 0.4 s act on `sandfall.findHint()` (`tapYard`, `tapTrack` or `tapSiding` on its cart) until `sandfall.state.complete`.
