# Sandfall

A calm sand-sorting puzzle. Each scene is a landscape made of 21,600 grains of simulated sand. The grains fall, slide and pour like sand in an hourglass.

## How to play
- **The yard:** carts are packed in a yard. Each has an arrow. Tap a cart and it rolls that way if its path is clear. If another cart is in the way, it bumps and slides back.
- **The track:** freed carts join a looping track under the picture, up to 5 at a time.
- **Collecting sand:** each cart opens a small gate under itself as it passes. Grains of its color pour through in a stream, and the sand above collapses into a funnel. Full carts leave the track.
- **Sidings:** tap a cart on the track to park it on a siding, and tap it again to send it back out. When every siding is full, tapping a track cart sends it back to its old spot in the yard, so you can never get stuck.

**Fast forward:** press and hold any empty spot on the board to run the game at 3x speed; let go to ease back to normal.

**Dark mode:** the moon/sun button in the header switches between light and dark. Until you pick one, the game follows your device's setting, and your choice is remembered.

Plain HTML, CSS and JavaScript. It needs no build step and no dependencies.

## Run locally
Open `index.html` in a browser, or run `npx serve .` from this folder.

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
| `CART_TARGETS` | Small and large cart capacities |
| `YARD_COLS`, `YARD_ROWS` | Starting yard size (it grows if a level needs more room) |
| `START_SIDINGS` | How many sidings you start with |
| `SHADE_STEPS` | Tone steps within each color, used for gradients, ripples and furrows |
| `PALETTES` | Scene names and colors (six scenes, then they repeat with new layouts) |

Levels are generated from a seed and are always solvable. The game simulates draining the picture to decide which carts exist, then packs the yard so a valid release order always exists.
