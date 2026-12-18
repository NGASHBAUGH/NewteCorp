# Frontier Realms screenshots

Repeatable screenshots and frame-time numbers for the Frontier Realms graphics work. Nothing here ships with the game.

## Setup (once)

```
py -3 -m venv tools\shots\.venv
tools\shots\.venv\Scripts\python -m pip install -r tools\shots\requirements.txt
```

It drives the Chrome already installed on this machine, so Playwright doesn't need to download a browser.

## Run

```
tools\shots\.venv\Scripts\python tools\shots\shots.py <label> [--compare <earlier label>] [--no-perf]
```

Images go to `tools/shots/out/<label>/` (git-ignored):

- `phone-*` at 390×844, `desktop-*` at 1280×800
- `painted` / `plain`: the painted look on and off
- cameras: `game`, `close` and `top` with the whole map revealed, `fog` with normal exploration, and `units-game` / `units-close` with one of every unit type for every civ placed around the capital
- `*-gallery.png`: the unit gallery (`games/frontier/gallery.html`)
- `perf.json`: frame times while panning, on a 1080×2400 phone screen with 4× CPU throttle and on desktop, with draw calls, triangles and static rebuild time
- `manifest.json` (image hashes) and `errors.txt` (console errors)

With `--compare`, each image is compared with the same image from the earlier label, and difference images go to `out/<label>/diff/`. A largest difference of 1 counts as the same: that is Chrome blending the see-through HUD bars.

The map seed is fixed (`nile`), and screenshots use software WebGL, so the same code gives the same images every time.

## Test URLs

The game also accepts these directly, for example `games/frontier/index.html?autostart=1&seed=nile&opp=3&cam=close&reveal=1&debug=1`:

| Option | What it does |
|---|---|
| `autostart=1` | starts a fixed game with no start screen. Test games are never saved. |
| `seed`, `size`, `opp`, `civ` | map seed, `small`/`medium`/`large`, number of rivals (1–3), your civ |
| `cam=game\|close\|top` | fixed camera |
| `reveal=1` | whole map explored (test games only) |
| `units=1` | one of every unit type for every civ around your capital |
| `debug=1` | performance overlay (works in normal games too) |

In test games, `window.FR_TEST` has `ready` (a promise for the first complete frame), `state()`, `stats()`, `cam()`, `setCam(mode)`, `placeAllUnits()` and `bench(frames)`.
