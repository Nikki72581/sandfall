# Sandfall

A calm sand-sorting puzzle. Each scene is a landscape made of sand.

## How to play
- **The yard:** carts are packed in a yard. Each has an arrow. Tap a cart and it rolls that way if its path is clear. If another cart is in the way, it bumps and slides back.
- **The track:** freed carts join a looping track under the picture, up to 5 at a time.
- **Collecting sand:** when a cart passes under sand of its color at the bottom edge of the picture, the sand pours into it. Full carts leave the track.
- **Sidings:** tap a cart on the track to park it on a siding, and tap it again to send it back out. If you ever get completely stuck, a new siding opens.

Plain HTML, CSS and JavaScript. It needs no build step and no dependencies.

## Run locally
Open `index.html` in a browser, or run `npx serve .` from this folder.

## Deploy to Vercel
- **Dashboard:** push this folder to GitHub, then import it at vercel.com/new. Use the "Other" preset and leave the build command empty.
- **CLI:** run `npx vercel --prod` from this folder.

## Tuning (top of `game.js`)
| Setting | What it does |
|---|---|
| `COLS`, `ROWS` | Picture resolution in grains (120 × 80 = 9,600 grains) |
| `TRACK_CAP` | How many carts fit on the track |
| `LAP_SECONDS` | How long a cart takes to cross the track (higher is calmer) |
| `PULL_RATE` | How fast sand pours into a passing cart |
| `CART_TARGETS` | Small and large cart capacities |
| `YARD_COLS`, `YARD_ROWS` | Starting yard size (it grows if a level needs more room) |
| `START_SIDINGS` | How many sidings you start with |
| `SHADE_STEPS` | Tone steps within each color, used for gradients, ripples and furrows |
| `PALETTES` | Scene names and colors (six scenes, then they repeat with new layouts) |

Levels are generated from a seed and are always solvable. The game simulates draining the picture to decide which carts exist, then packs the yard so a valid release order always exists.
