# Sandfall

A calm color-sorting sand game. Every scene is a landscape made of sand grains. Tap a cart whose color matches the sand at the bottom of the picture, and the sand pours into it.

Plain HTML, CSS and JavaScript. It needs no build step and no dependencies.

## Run locally
Open `index.html` in a browser, or run `npx serve .` from this folder.

## Deploy to Vercel
- **Dashboard:** push this folder to a GitHub repo, then go to vercel.com/new and import the repo. Leave Framework Preset set to "Other" and leave the build command empty.
- **CLI:** run `npx vercel` from this folder (use `npx vercel --prod` for production).

## Tuning (top of `game.js`)
| Setting | What it does |
|---|---|
| `COLS`, `ROWS` | Picture resolution in grains |
| `MAX_ACTIVE` | How many carts can draw sand at once |
| `DRAIN_RATE` | Grains per second per cart (lower is calmer) |
| `CART_SIZES` | The cart capacities that get mixed into each color's queue |
| `PALETTES` | Scene names and the six colors per scene |

Scenes are generated from a seed, so scene N looks the same for everyone. Progress through scenes and the mute setting are saved in localStorage.
