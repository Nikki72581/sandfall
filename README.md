# Sandfall

A calm sand-sorting puzzle. Each scene is a landscape made of 21,600 grains of simulated sand. The grains fall, slide and pour like sand in an hourglass.

## Scenes
There are six landscapes, each with its own palette: **River Valley** (a winding river, pines and hills), **Desert Dusk** (mesas, dunes, saguaros and an oasis), **Coastal Morning** (a cliff with a lighthouse, a sailboat and a beach), **Autumn Orchard** (rows of fruit trees, a farmhouse and a pond), **Northern Night** (an aurora, moonlit peaks mirrored in a lake and a cabin) and **Lavender Fields** (lavender rows running to the horizon, a lone tree and poppies). From scene 7 they come round again ("Desert Dusk II" and so on) with new layouts and the palettes swapped between them, so the first 36 scenes all look different. The landscapes are drawn by the composer functions in `scenes.js` (`desertDusk`, `coastalMorning`, ...).

## Held sideways
On a short, wide screen the board splits in two: the picture, track and sidings on the left, the yard on the right. See `layoutWide` in `game.js`.

## Modes
Pick one in the menu. Each keeps its own place and its own save, and the game opens in the one you used last.

- **Journey:** the numbered scenes, easing in over the first ten. This is the original game; progress from earlier versions carries straight over.
- **Daily:** one scene per UTC date, the same for everyone, a little under full strength. Restart or replay it as often as you like; it counts once. Solving it on consecutive dates builds a streak, shown in **My Progress** with a 14-day calendar. Midnight UTC falls in the evening in the Americas, so a daily you have begun stays open until the next one ends and counts for its own date.
- **Practice:** Easy, Medium, Hard, Expert or Extreme, for as long as you like. Every tier has its own counter, save and streak. The busier tiers get a wider yard, so the carts stay big enough to tap.

There is no Zen mode and there are no hearts: you can never get stuck here, so the whole game already is one.

**Clean runs:** finish a Journey or Practice scene without bumping a cart, using a hint or having a cart sent back to the yard, and the picture gets a gold frame (kept in the gallery for Journey scenes). The small frame beside the progress bar stays gold while the run is clean. Three clean runs in a row add one extra siding to the next scene. Anything else just means no gold frame this time: nothing is taken away, and Restart scene gives you another go. The rules are in `runs.js`.

## Themes
Settings → Theme changes the picture frame and its glass, the track and tunnels, the yard, the carts, the sidings, the drifting pieces and the scenery. All seven have a light and a dark version and can be switched mid-scene: **Classic Paper** (brass rails on warm paper), **Garden** (a mown yard with a leafy hedge), **Candy Shop** (candy-cane rails on pink icing), **Woodland Cabin** (plank yard, timber frame), **Winter Frost** (icy rails across snow), **Zen Stone** (raked gravel, bamboo rails) and **Neon** (glowing rails in a dark yard). The landscapes keep their own sand colors, because the carts have to match the sand. Cart outlines and arrows are worked out from the sand color and the yard, so they always stand out; a test checks every combination.

**Finished artwork (the 2.0 graphics):** all seven themes are built from pictures. **Garden** has an oak frame hung with ivy, short turf, mossy stone tunnels and glazed carts. **Classic Paper** is pressed card with brass rods and card tunnels, and deep slate at night. **Woodland Cabin** has a planked yard in honey oak, shingled roofs over the tunnels and a few autumn leaves. **Winter Frost** is clear ice under settled snow, which turns pale blue at night. **Candy Shop** is matte pastel sweets in pink, lilac and blue, not a full rainbow. **Zen Stone** is raked sand ringed with river stones, with mossy rocks and bamboo rails. **Neon** is glass tubes clipped into brushed metal round a dark glass yard, by day too. The pictures are in `assets/`, the scripts that make them are in `docs/art/`, and `artwork.js` puts the board together from them. `looks.js` still draws a plainer version of each theme, which stands in until its pictures have loaded.

To retune a theme, start with `TOKENS` in `looks.js`. The page's scenery is at the end of the shared part of `style.css`.

## How to play
- **The yard:** carts are packed in a yard. Each has an arrow. Tap a cart and it rolls that way if its path is clear. If another cart is in the way, it bumps and slides back. A cart answers when your finger lifts, so slide off it to change your mind. A finger that lands on a blocked cart right beside a free one takes the free one.
- **The track:** freed carts join a looping track under the picture, up to 5 at a time.
- **Collecting sand:** each cart opens a small gate under itself as it passes. Grains of its color pour through in a stream, and the sand above collapses into a funnel. Full carts leave the track.
- **Sidings:** tap a cart on the track to park it on a siding, and tap it again to send it back out. When every siding is full, tapping a track cart sends it back to its old spot in the yard, so you can never get stuck. If nothing on the track can collect, or carts only shuffle back and forth, an extra siding opens by itself (up to six).

**Hint:** the lightbulb (top left) points at one useful move for a few seconds: the waiting cart (parked, or free in the yard) with the most of its color along the bottom, a cart to park when the track is jammed, or a track cart that is barely filling while another color covers the bottom. It then rests for a few seconds before you can ask again. If the track is full and the picture has hardly moved for ten seconds, the game shows the same advice by itself. That doesn't end a clean run.

**Guided introduction:** on a new player's first scene, a card resting on the picture's sky explains what to do (tap a cart, watch it fill, park one on a siding, hold to fast-forward) while an outline on the board shows where. It moves on as you do each step and can be skipped. Play it again from How to Play → Guide me; it works on the scene you're in.

**Menu:** the game opens on a title screen (mode, Play / Continue, Scene Gallery, My Progress, How to Play, Settings, New game). The pause button (top left) or Esc pauses the game and opens the same menu, with Resume and Restart scene. Switching away from the app also pauses it. New game clears only the mode you're in.

**Scene gallery:** your Journey collection: every finished picture (replay any of them without losing your place: Continue still leads to the furthest scene), the scene you're on with its progress, and the next locked one. Clean runs hang in a gold frame. Thumbnails are drawn from each scene's seed, so they take no storage.

**Saving:** progress saves automatically every few seconds and whenever you switch away or close the game, so reopening picks up exactly where you left off. Each scene keeps its own save, so you can switch scenes from the menu without losing your place. Restart scene or finishing a scene clears that scene's save.

**The new address:** players on the old address (sandfall-ivory.vercel.app) are taken to sandfall.cozyhillgames.com with their progress. `move-home.js` does this before the game starts, and never replaces further progress with less. The old saves stay where they are as a backup, and copies installed on a home screen are left alone.

**Difficulty:** scenes ease in. Scenes 1–2 use four colors (the least-used colors are folded into their closest neighbour), scenes 3–5 use five, and from scene 6 all six. Carts start bigger, so there are fewer of them (about 14–16 at first), in a roomier yard where fewer carts block each other. By scene 10 everything is at full strength (about 22–25 carts in a tight yard). The curve is `difficultyAt()` in `scenes.js`.

**Scene complete:** when the last cart fills, sand rains back into the empty frame and settles into the finished picture, bottom rows first, while the empty yard comes into bloom in the theme's own shapes (flowers, sweets, snowflakes, lotuses...). Then a wash of light and a shower of pieces, and the result card, low on the screen so the picture stays in view. Clean runs get the gold frame and more of everything; three in a row and beyond get a second wave. Tap to skip ahead.

**Sound:** the sand hisses as it pours, a cart rumbles softly as it rolls out of the tunnel onto the track, and a bell rings when one fills. Taps make no sound. Settings → Ambience adds a soft background pad and breeze (on by default). The mute button silences everything, and nothing plays until you've tapped something. All of it is synthesized with Web Audio, so there are no sound files.

**Speed:** play runs at `PLAY_SPEED` times the game's own clock, so carts, sand and timing keep their balance. Press and hold any empty spot on the board to go three times faster; let go to ease back. With five or fewer carts left there is nothing to plan, so they race home at hyper speed by themselves, wherever they are, faster still if it drags on (more gently with Reduce Motion).

**Haptics and effects:** Settings → Haptic feedback adds a light buzz (Android) or tick (iPhone, iOS 18 or later) as you play; it is on unless you turn it off. Ambient effects turns the drifting and falling pieces on or off. If the device asks for Reduce Motion, all decoration is off and the finished picture simply fades in.

**Keyboard:** with the board focused, the arrow keys move between carts, Enter or Space taps one, and holding F fast-forwards. H asks for a hint, Esc opens the menu.

**Text size:** Settings → Text size → Large makes labels, notes and buttons bigger.

**Colorblind play:** turn on Settings → Color symbols to add a shape for each color (circle, triangle, square, diamond, star, plus) on every cart and in a strip under the picture showing which colors sit along its bottom edge. All six palettes were checked with color-blindness simulations (protanopia, deuteranopia, tritanopia) and adjusted so every pair of colors stays clearly distinct.

**Dark mode:** the moon/sun button in the header switches between light and dark. Until you pick one, the game follows your device's setting, and your choice is remembered.

Plain HTML, CSS and JavaScript. It needs no build step and no dependencies.

## Files
| File | What's in it |
|---|---|
| `more-games.js`, `more-games.css` | The small picture of a sibling game beside the progress bar, the line that sometimes shows on a finished level's card (its wording and how often), and the menu's link to cozyhillgames.com. The same in all five games |
| `scenes.js` | Landscapes, palettes, the difficulty curve, which carts exist and how the yard is packed; which seed each Journey, Daily and Practice scene uses |
| `artwork.js` | The themes that have finished pictures: loading them and building the board from them |
| `looks.js` | The themes: colors, frames, tracks, yards, carts, particles, and the miniatures in Settings |
| `move-home.js` | The move from the old address: addresses, and how two saves are merged |
| `runs.js` | Clean runs, streaks, and which save belongs to which mode |
| `game.js` | The sand, the carts, input, drawing, sound, saving and the menu |
| `shared.js` | Daily streaks and haptics, the same in all our games (made from Untangle's code; don't edit it here) |
| `style.css` | The look shared by our games, then Sandfall's own rules at the end |
| `tests/` | Run with `node --test tests/*.test.mjs` |

Textures are drawn once into hidden canvases and copied each frame (see "Ready-made drawings" in `game.js`), so phones have time for the sand. A device that still can't keep up gets a slightly less sharp board.

## Install it as an app
Sandfall is a Progressive Web App (PWA): you can install it from the browser and it then opens from its own icon, full screen and offline.

- **iPhone / iPad (Safari):** tap **Install app** in the main menu, or tap Share → **Add to Home Screen** → **Add**.
- **Android, Chrome or Edge on a computer:** tap **Install app** in the main menu, or use the install icon in the address bar.

How it works:
- `manifest.webmanifest` tells the browser the app's name, icons, colors and that it should open full screen (`"display": "standalone"`).
- `sw.js` is a service worker: a small script the browser keeps running in the background. It caches the game's files so it loads with no connection. The page is always fetched fresh when you're online, so new deploys show up on the next launch.
- `pwa.js` registers the service worker and shows the install button (the browser's own prompt on Android and desktop, step-by-step instructions on iPhone, which has no install prompt).
- `vercel.json` makes sure browsers always check for a new `sw.js` instead of caching an old one.
- **When releasing a change:** `index.html` loads `style.css` and every script with a `?v=` number. Raise it (in `index.html`, and in the file list and `VERSION` in `sw.js`) whenever those files change, so installed copies never mix a new page with an old cached script. A new file also has to be added to that list, or the game won't start offline.
- Icons are in `icons/` (made by `docs/art/icons.py` in the cozy-hill-games repo).

Service workers only run over https (or on localhost), so offline mode works on the Vercel site, not when opening `index.html` directly from disk.

## Run locally
Open `index.html` in a browser, or run `npx serve .` (or `python3 -m http.server`) from this folder. Use the local server to try offline mode.

## Deploy to Vercel
- **Dashboard:** push this folder to GitHub, then import it at vercel.com/new. Use the "Other" preset and leave the build command empty.
- **CLI:** run `npx vercel --prod` from this folder.

## Tuning (top of `game.js`, `scenes.js` and `runs.js`)
| Setting | What it does |
|---|---|
| `COLS`, `ROWS` | Picture resolution in grains (180 × 120 = 21,600 grains) |
| `FALL_RATE` | How fast grains fall and settle |
| `SLIDE_CHANCE` | How readily grains slide off slopes (lower means steeper, slower piles) |
| `GATE` | How wide the opening under each cart is, in grains |
| `TRACK_CAP` | How many carts fit on the track |
| `LAP_SECONDS` | How long a cart takes to cross the track (higher is calmer) |
| `PULL_RATE` | How fast sand pours into a passing cart |
| `PLAY_SPEED` | How fast the whole game runs in play. Changing it doesn't change how hard a scene is |
| `LAST_CARTS`, `HYPER` | From how few carts the ending speeds up, and how much |
| `CART_TARGETS` | Small and large cart capacities (scaled per scene by the difficulty curve) |
| `RAMP_SCENES` | How many scenes the difficulty curve takes to reach full strength |
| `REBUILD_SECONDS` | How long the end-of-scene picture rebuild takes |
| `PARTY` | How much blooms, falls and shines at the end, per strength |
| `TIERS`, `DAILY_LEVEL` | Where each Practice tier and Daily sit on the difficulty curve, and their yard size |
| `STREAK_FOR_SIDING` | How many clean runs in a row earn an extra siding |
| `AMB_LEVEL`, `AMB_CHORD_SECONDS` | Ambience volume, and how long each chord lasts |
| `YARD_COLS`, `YARD_ROWS` | Starting yard size (it grows if a level needs more room) |
| `START_SIDINGS` | How many sidings you start with |
| `SHADE_STEPS` | Tone steps within each color, used for gradients, ripples and furrows |
| `PALETTES` | Scene names and colors (six scenes, then they repeat with new layouts) |

Levels are generated from a seed and are always solvable. The game simulates draining the picture to decide which carts exist, then packs the yard so a valid release order always exists. The difficulty curve only changes how many colors, how big the carts and how tight the packing are, never that guarantee.

**Testing:** `node --test tests/*.test.mjs` checks that Journey scenes are unchanged (saves depend on it), that a year of dailies and every Practice tier can always be released, the clean-run rules, cart contrast on every theme, and plays whole scenes to the end through the game's own simulation by following the hints.

`window.sandfall` exposes the game in the browser console. Auto-play a scene by calling `sandfall.startScene(i)` or `sandfall.startRun('practice', 3, false, 'hard')`, then repeatedly `sandfall.step(1/30)`, and every 0.4 s act on `sandfall.findHint()` (`tapYard`, `tapTrack` or `tapSiding` on its cart) until `sandfall.state.complete`.
