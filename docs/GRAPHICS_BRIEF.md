# Frontier Realms graphics upgrade: brief for the coding agent

You are upgrading the graphics of **Frontier Realms**, a turn-based hex strategy game for phones, in `games/frontier/`. The owner has chosen a look called **Hex Diorama** with antiquity accents. This brief tells you what to build, in what order, and how to prove each step works. Read it all before you change anything.

The research behind these decisions is in `reports/Frontier Realms graphics styles.md`. Read its "Option 2: Hex Diorama", "Age of Empires IV" and "Four decisions" sections. Sources for the techniques are cited there.

## 1. The target look

The map should look like a handcrafted model island sitting in soft afternoon light, photographed from above.

- Each hex is a slab with a slightly beveled top edge. Where land meets lower land or the map edge, its sides drop away as darker earth and rock skirts, so the continent reads as a cut-out piece floating over a warm haze.
- Grass mottles gently between two greens. Neighbouring terrain types blend softly at hex borders instead of meeting at hard seams.
- Creases are softly darkened: hex gaps, mountain bases, the ground under trees. This is baked into vertex colours, not computed per frame.
- One low, warm sun casts soft shadows that are lifted and slightly blue, never black.
- Coasts have a thin cream foam band and a pale shallow-water ring. Open sea is deeper blue.
- Distant tiles fade into a warm tinted haze. At close zoom, the top and bottom screen edges soften slightly, like a miniature photo. At strategic zoom this blur is off.
- Units look like painted toy soldiers: big, chunky, clearly shaped, standing on a team-coloured base disc. They keep a thin outline that stays the same pixel width at every zoom.
- **Antiquity accents** carry the setting: Greek-key (meander) patterns on territory borders, terracotta banners on cities, and red-figure pottery styling for turn banners and victory cards in the UI.

**Reference games** (study these principles, never copy their assets or designs): Dorfromantik, Bad North, Felix Turner's open-source Hex Map Toy (felixturner.github.io/hex-map-wfc), Polytopia for readability, and Age of Empires IV for unit readability.

**Avoid:**
- realism, photo textures, PBR metal
- pastel drift: low-contrast, washed-out colours that hide team colours
- screen-anchored grain or paper texture that "swims" when the camera pans
- blur over units
- parts thinner than about 0.04 tile units
- more than 3 materials per unit
- black shadows
- continuous rendering when nothing is moving

**The readability rule is more important than any effect.** Ownership reads from team colour (base disc, banners, borders). Unit type reads from silhouette. Terrain type reads from value (lightness) as well as hue. Check every milestone in greyscale.

## 2. The codebase you are working in

There is no build step. It is plain HTML and JS served from GitHub Pages. Keep it that way: no bundler, no npm dependencies in the shipped game.

| File | What it does |
|---|---|
| `games/frontier/index.html` | The game. Loads three.js **r128** from cdnjs as a global script, then `core.js`, `unit-styles.js`, `ai.js`, `models.js`, `view3d.js`, `ui.js`. Scripts carry a `?v=4` cache-buster; bump it whenever you change a file. |
| `games/frontier/designer.html` | The owner's private unit designer. Loads three r128, `core.js`, `unit-styles.js`, `models.js`, `workshop.js`. |
| `tools/frontier_designer.py` + `tools/Frontier Designer.bat` | A local server so the designer's "Save to game" can rewrite `js/unit-styles.js`. **Do not change the format of `unit-styles.js`** (`FR.UNIT_STYLES = {civ: {unit: {key: value}}}`) or the validation in `frontier_designer.py` without telling the owner. |
| `js/core.js` | Game rules and data: `FR.CIVS` (with team colours), `FR.UNITS`, `FR.RESOURCES`, the map. Terrain types are `plains`, `forest`, `hills`, `mountain`, `water`. **Do not change game rules.** |
| `js/models.js` | Procedural models. `FR.toon()` toon materials with a 4-step ramp. `FR.buildUnitModel(type, civ, teamColor, styleOverride, outline)` sculpts units from primitives, merges them into one vertex-coloured mesh, and adds an inverted-hull ink outline. Also `FR.buildCityModel` and `FR.buildResourceModel`. Units are driven by style options (`FR.STYLE_OPTIONS`) and saved looks (`FR.getStyle`). |
| `js/view3d.js` | The map renderer. Hex prisms as one `InstancedMesh`. Instanced cones and hemispheres for trees, hills, mountains and clouds (unexplored tiles). Ribbon territory borders. Units, highlights and DOM labels. A full-screen "painterly" pass (Kuwahara filter, depth ink, colour grade, vignette) toggled from the menu (`localStorage` key `frontier-painterly`). It **renders on demand** (`V.request()`), and rebuilds static geometry when `signature(s)` changes. Tile picking raycasts the instanced prisms and returns `instanceId` as the tile index. |
| `js/ui.js` | HUD and menus. It calls `V.request`, `V.invalidate`, `V.centerOn`, `V.fitZoom`, `V.float`, `V.animMove`, `V.animLunge`, `V.setPainterly`. **Keep this API working.** |
| `games/wyoming-wrangler.html` | A different game. **Do not touch it.** |

Hex layout: `V.tilePos(s, i)` gives pointy-top hexes in odd-row offset coordinates, radius 1 (x = √3·(col + 0.5·(row&1)), z = 1.5·row). `FR.geo(W, H)` gives neighbours (`nb`, and `nbd` in direction order).

## 3. How you must work

1. **Branch.** Work on a branch named `graphics-diorama`. Commit at the end of each milestone with a clear message. Do not push or merge without the owner's OK.
2. **Milestones in order.** Do them in the order of section 6. **Stop after each milestone** and report to the owner: what changed, before and after screenshots, the performance numbers, and anything you are unsure about. Wait for approval before the next one.
3. **Look before you claim.** After every visual change, capture screenshots with the harness from Milestone 0 and actually look at them. In each iteration, first write down what is wrong in the screenshot, then make one group of changes, then re-shoot. Never report a step as done without viewing its renders.
4. **Iteration cap.** If a visual problem is not fixed after 5 iterations, stop and ask the owner. Show the screenshots and the options.
5. **One change group at a time.** Don't mix the three.js upgrade with art changes, or terrain changes with unit changes.
6. **Keep the game playable at every commit.** That includes new game, continue, tap-select, move, attack, city view, end turn, zoom and pan, and the designer.

## 4. Palette (starting values, to tune against screenshots)

All colours are sRGB hex. Check them in greyscale: neighbouring terrain types must differ clearly in lightness, not only in hue.

**Terrain**

| Use | Colour(s) |
|---|---|
| Plains (two-tone mottle) | `#a9c45c`, `#94b24d` |
| Forest floor | `#6f9a48` |
| Tree canopies | olive `#5b8a3f`, cypress `#2f5e3a`, umbrella pine `#3f7245` |
| Trunks | `#5b4126` |
| Hills (dry ochre) | `#c6aa6b`, `#b0935a` |
| Mountain rock | `#8f8b93` (dark face `#6f6b75`) |
| Snow caps | `#f2f0ea` |
| Beach and sand band | `#e2cf98` |
| Skirts | top `#8a6a48` → bottom `#4f3a2c`, rock strata `#6e5a4a` |
| Water | shallow `#5fb3c4`, deep `#2a6f9c` |
| Foam | `#f4f1e6` |
| Unexplored (soft cloud bank) | `#e6ebf0`, shadowed `#c3ceda` |

**Light and atmosphere**

| Use | Colour(s) |
|---|---|
| Background haze gradient | top `#efd9b4`, bottom `#b8cad4` (fog colour matches the lower tone) |
| Sun | `#ffe2b8` |
| Hemisphere light | sky `#dfe9ff`, ground `#6b5a48` |
| Shadow tint | lifted toward `#4a5470`, never pure black |

**Team colours.** Keep `FR.CIVS` colours: Romans `#c0392b`, Egyptians `#d9a521`, Persians `#7b4bc4`, Greeks `#2d7fd3`. Check that the four colours stay distinct from each other and from every terrain colour, in normal vision and in a deuteranopia simulation. If gold (Egyptians) disappears against hills or sand, change its value, not its hue family. Tell the owner before changing a civ colour.

**Accents**

| Use | Colour(s) |
|---|---|
| Terracotta | `#b5552b` |
| Pottery black | `#1c1512` |
| Meander line | `#f1e3c4` on the team colour |

## 5. Budgets

Measure these on a medium map with about 40 units visible. Show numbers in a debug overlay enabled by `?debug=1`: frame time, `renderer.info.render.calls`, triangles, and the last static rebuild time.

| What | Target |
|---|---|
| Draw calls | ≤ 150 at default zoom |
| Frame time while panning | ≤ 16 ms on desktop Chrome with 4× CPU throttle and a 1080×2400 phone viewport. Real-device numbers come from the owner. |
| Full static rebuild (`buildStatic`) | ≤ 60 ms on a large map. Prefer rebuilding only the changed chunks. |
| Terrain triangles | ≤ 200k on a large map |
| Triangles per unit | ≤ 4k |
| Triangles per city | ≤ 6k |
| Per-frame work | No per-frame allocations in the render loop. No geometry rebuilt per frame. |
| Post-processing | **One** full-screen pass at most |
| Shadows | One shadow-casting light. Shadow map 1024 on phones. Set `shadowMap.autoUpdate = false` and refresh shadows only when something moves or the static map rebuilds. |
| Render mode | Render-on-demand stays the default. Ambient animation (water shimmer, wind) runs only while the camera or units are moving, or behind a menu setting capped at 30 fps. |
| Pixel ratio | Keep the current caps. Add a dynamic step-down (current cap → 1.3 → 1.0) if frame time stays over budget. |

## 6. Milestones

### Milestone 0: Screenshot harness and baseline (no visual changes)

Build the tools you need to see your own work.

- **URL debug parameters** in `index.html`, read in `ui.js` or `view3d.js`:
  - `?seed=abc&size=medium&autostart=1` starts a deterministic new game without the start screen.
  - `?cam=game|close|top` sets a fixed camera: the normal game zoom, a close 3/4 view of the capital, and a top-down overview.
  - `?reveal=1` marks the whole map explored. This is for screenshots only and must never be reachable from normal play.
  - `?debug=1` shows the performance overlay from section 5.
- **`window.FR_TEST`** exposes the current state and a `ready` promise that resolves after the first complete render, plus a function to place one of each unit type for each civ near the capital (test-only).
- **`games/frontier/gallery.html`** (`noindex`) is a unit museum: every unit type for every civ in a grid on a neutral ground, at game-zoom size and at close size. It also shows the same grid in greyscale, and a flat-black silhouette sheet. Build it on `FR.buildUnitModel` so it always reflects the real models.
- **`tools/shots/`** holds a small Playwright script with its own `package.json`, so nothing is added to the game itself. It serves the repo locally, captures every fixed camera plus the gallery at 390×844 (phone) and 1280×800, and saves the images to `tools/shots/out/<label>/`. Add `out/` to `.gitignore`.
- Capture a **baseline** set from the current code, both with the painted look on and off. Every later milestone compares against it.

**Done when** one command produces the full screenshot set, it's the same image every time for the same seed, and the game behaves exactly as before.

### Milestone 1: Upgrade three.js from r128 to r187 (keep the look)

This is a technical migration. It must not change the art. Do it before any art work.

- **Load three as a module.** Use an import map in `index.html` and `designer.html` (and `gallery.html`) pinning `three` and `three/addons/` to the same jsDelivr version, `three@0.187.0`. A small `js/boot.js` module imports `* as THREE`, sets `window.THREE = THREE`, then loads the existing non-module scripts **in their current order** by inserting `<script>` tags one after another, keeping the `?v=` cache-buster. Keep the rest of the code as global scripts for now.
  - The global `three.min.js` build no longer exists after r160, which is why you can't keep the cdnjs script tag.
- **Toon ramp.** `THREE.LuminanceFormat` was removed. Rebuild the toon ramp `DataTexture` with `RedFormat`, keeping `NearestFilter` and no mipmaps. Set its colour space to `NoColorSpace`.
- **Keep the old colour look.** Colour management is on by default since r152, and light units changed. The goal of this milestone is to look the same as the baseline. Either:
  - (a) set `THREE.ColorManagement.enabled = false` and output linear, matching r128's behaviour, **or**
  - (b) keep colour management on, then retune light intensities (roughly ×π for the directional and hemisphere lights) and make the custom full-screen pass output sRGB.

  Choose (a) first: it is lower risk. Write down which you chose.
- **Check the APIs `view3d.js`, `models.js` and `workshop.js` use** against the r128 → r187 migration guide (github.com/mrdoob/three.js/wiki/Migration-Guide). This covers `DepthTexture`, `WebGLRenderTarget`, `InstancedMesh` (frustum culling is now on by default; the code already sets `frustumCulled = false`), shadow types, and any removed geometry helpers.
- **Stay on `WebGLRenderer`. Do not use WebGPU or TSL.** WebGL1 support is gone in r163+, which is accepted.
- **Before and after screenshots must match closely** in colour and lighting, apart from small shading differences. Test the designer page too, including "Save to game" through `tools/Frontier Designer.bat`.

**Done when** the game and designer work on r187, the screenshots match the baseline, and there are no console errors.

**Stop and report.** Ask the owner to test on their phone before you go on.

### Milestone 2: Diorama terrain mesher

Replace the instanced hex prisms and per-tile cones with merged, baked terrain.

- **Chunked mesh.** Build the terrain as merged `BufferGeometry` per chunk, about 8×8 tiles. Each chunk is one draw call with vertex colours and one shared toon material.
- **Each hex** has:
  - a top face subdivided into a centre fan plus an outer ring
  - a bevel ring about 0.06 wide, sloping down about 0.04
  - skirts on any side that faces lower ground, water or the map edge, running down to below sea level
  - skirt vertex colours graded from the top skirt colour to the bottom one, with a slightly darker strata band
- **Heights.** Keep the current `HEIGHT` table as the base. Add small seeded noise (±0.02) to inner top vertices only, so neighbouring edges still meet cleanly.
- **Border blending.** On vertices of the top's outer ring, blend toward the neighbour's terrain colour (about 30%). Coast land tiles get the sand band colour on the edge facing water.
- **Baked ambient occlusion** in vertex colour: darken skirt bottoms, bevel vertices next to higher neighbours, and vertices near mountains and forest trunks. Keep it subtle: 10–25%.
- **Water.** Water hexes are low, flat, and coloured shallow near land and deep away from it. Store a per-vertex "distance to coast" attribute. That attribute drives the foam band in Milestone 3.
- **Props.** Keep them instanced, with per-instance colour and size jitter from the existing `thash`:
  - forests get a mix of olive, cypress and umbrella pine shapes, 3–5 per tile
  - hills get two or three soft mounds
  - mountains get a faceted peak with a snow cap and one or two smaller side peaks
  - all props sit on the actual vertex height
- **Unexplored tiles** stay hidden under a soft cloud bank made of puffier, overlapping instanced clouds in the cloud colours. Keep it cheap. Clouds must fully hide unexplored terrain and anything on it.
- **Keep what works.** Roads, resources, improvements, cities and territory borders keep working and sit at the correct heights. For borders, keep the ribbon for now; the meander comes in Milestone 5.
- **Picking.** Tapping a tile must still return the right tile index. Either keep an invisible proxy `InstancedMesh` of the old prisms for raycasting, or pick analytically: intersect the ray with the plane at the right height, then convert to a hex. Test taps on tile edges and on mountains.
- **Rebuild only what changed.** The `signature()` check currently rebuilds everything. Split terrain chunks (which rarely change) from ownership tint, borders, roads and improvements (which change often), so a turn's changes don't re-mesh the whole map.

**Done when** the diorama terrain renders, every terrain type is distinguishable in greyscale screenshots, picking works, and the budgets in section 5 are met.

**Stop and report.**

### Milestone 3: Lighting, atmosphere, water and the new post pass

- **Lighting.** Use the sun, hemisphere and rim lights from the palette. Fit the shadow camera tightly to the visible area, recomputed when the camera moves significantly, so shadows are crisper without a bigger map. Lift shadows with the hemisphere and ambient light so they read as cool and soft, not black.
- **Background and fog.** A vertical gradient background (a full-screen quad or the scene background texture) from the haze colours, with linear fog matching its lower tone.
- **Water.** The water material reads the distance-to-coast attribute to draw:
  - a foam band, with a gently moving edge when animating
  - a shallow-to-deep colour ramp
  - a faint scrolling shimmer from a small procedural or tiny tiling texture

  This only animates while frames are already rendering (see budgets). Don't use a depth-texture foam technique.
- **Replace the Kuwahara pass.** Rewrite the full-screen shader in `view3d.js` as **one** pass that does, in order:
  1. FXAA
  2. a tilt-shift blur weighted by screen y, scaled by zoom: zero at strategic zoom, gentle when close, never over the screen-centre band where units are
  3. the existing depth-ink edges, made thinner and faded out with distance
  4. a slight warm/cool colour grade
  5. a soft vignette

  Remove the screen-space paper grain. Declare `highp` precision for the depth reads.
- **Menu toggle.** The menu button becomes "✨ Effects: On / Off (faster)". Reuse the `frontier-painterly` storage key so existing preferences carry over. With effects off, render straight to screen with the renderer's built-in antialiasing (MSAA).

**Done when** screenshots show the diorama atmosphere, greyscale checks pass, units are never blurred, and frame time is no worse than the baseline with the painted look on.

**Stop and report.**

### Milestone 4: Units that read at phone size

Apply the unit rules from the report's Age of Empires IV section. They are principles: do not reproduce Age of Empires units. Keep the existing procedural approach and the designer's options, and change proportions and colour placement inside `models.js`.

1. **Detail budget.** Drop or merge any part smaller than about 3–4 px at game zoom; the gallery at game size shows which. Fine detail belongs on cities and terrain, not units.
2. **Heroic scale.** Units stand about 50–70% of a hex's on-screen height at default game zoom. Use one fixed unit-to-city ratio for all units. Tune the scale factor used in `syncUnits` and check it against the city models.
3. **One oversized signature per unit type**, 1.3–1.8× realistic size:

   | Unit type | Signature |
   |---|---|
   | legionary | big curved oval shield |
   | hoplite, spearman | long spear |
   | archer | tall bow |
   | immortal | tall headdress |
   | horseman | horse mass and lance |
   | chariot | wheel and car |
   | catapult | throwing arm |
   | galley | sail and oars |
   | healer | staff and satchel |
   | worker | tools |
   | settler | bundle and flag |
   | warrior | a big shield or club, distinct from the legionary |

   Designer sliders (`shieldSize`, `weaponLen` and others) are clamped so a signature can't shrink below its minimum.
4. **Silhouette test.** The gallery renders each type as a flat black silhouette at game size. Compute the pairwise overlap (intersection over union) between types of the same civ, and flag any pair above 0.8. Also flag any designer style that makes a unit closer to another type than to its own default.
5. **Team colour coverage.** Team colour covers about 20–35% of a unit's visible pixels, on large camera-facing surfaces: shield face, tunic or cloak, crest. Weapons, skin and metal stay neutral. The gallery measures and reports the coverage for each unit.
6. **Locked team colour.** The designer can move team colour between pieces and change its shade, but a style can't drop below the minimum coverage. Enforce this in `FR.getStyle`'s sanitize step, not only in the UI.
7. **Contrast with the ground.** Each unit's average colour must clearly differ in lightness or saturation from every terrain top colour. The gallery checks this. The outline stays one constant pixel width at every zoom: scale the outline shader's offset by distance.
8. **Base disc.** A team-colour base disc sits under every unit: a flat bevelled disc with a darker rim. This is the main way ownership reads.
9. **Same body plan per role across civs.** Civ identity comes from headgear, shield shape, trim and secondary colours, not from a different body.
10. **Visible veterancy.** Units have `u.rank` (stars). Each rank changes something big: plume or crest growth, metal trim, shield emblem. The existing star label stays as well.
11. **Minimum on-screen size.** Clamp the minimum zoom so units stay at least about 24–28 px tall. The token mode beyond that comes in phase two.
12. **Ownership and type stay separate.** Greyscale screenshots must still let you tell every unit type apart.

Also give units a small idle life, only while frames are already rendering: a gentle breathing bob and a "squash on landing" at the end of a move. No skeleton rigs.

**Done when:**
- the gallery shows every unit for every civ, with coverage, contrast and silhouette checks passing or explained
- the designer still edits and saves, and saved looks from `unit-styles.js` still load
- the game-camera screenshots show unit types you can tell apart at phone size

**Stop and report.**

### Milestone 5: Cities and antiquity accents

- **Cities.** Write a small per-civ procedural grammar in `buildCityModel`, seeded from the city id. A city grows with `c.level` from a few houses into a dense cluster with one landmark. Walls (`c.walls`), the harbor (`c.harbor`, facing the given direction) and capital status (`c.capital`) must still show.

  | Civ | Building language |
  |---|---|
  | Romans | red-tile roofs, an arch or forum |
  | Greeks | white walls, a columned temple on stepped base |
  | Egyptians | flat roofs, pylon gate, obelisk, small pyramid for the capital |
  | Persians | stepped terraces, a columned hall, patterned banners |

  Use `LatheGeometry` for columns and domes, `ExtrudeGeometry` for gables and walls, and merge each city into one or two meshes. Every city gets a **terracotta banner in team colour**.
- **Territory borders** become a clean ribbon in team colour with a pale Greek-key meander pattern. Draw the pattern procedurally in the fragment shader from UVs along the border, not as a texture image. Keep it readable at game zoom; if the pattern turns to noise there, fade it to a plain line.
- **UI accents** in CSS and SVG only, not 3D:
  - turn banners and victory or defeat cards styled as red-figure pottery: terracotta ground, black figures and meander bands
  - a matching meander divider in modals

  Keep the existing UI layout and text.

**Done when** cities read clearly by civ and size in game-camera screenshots, borders are readable, the UI accents fit, and the budgets hold.

**Stop and report.** This ends the approved scope.

### Phase two (do not start without the owner's approval): parchment living map

When the player zooms out past a threshold, blend the terrain over a zoom range (never a hard switch) into a flat parchment map:
- ink coastlines
- faction colour washes over territory
- small banner tokens in place of unit models

This is also where the 24–28 px minimum unit size from rule 11 hands over to tokens. Write up a short plan and wait for approval.

## 7. Failure modes to check after every milestone

- floating or intersecting parts, and z-fighting between bevels, roads and borders
- colours too dark or washed out from colour-space mistakes
- things that vanish at the screen edges because of frustum culling
- outlines breaking on thin parts
- details invisible from the game camera
- tilt-shift blurring units
- terrain types only distinguishable by hue
- team colour swamping a unit so unit types blur together
- unit types converging in silhouette
- rank upgrades with no visible change
- geometry rebuilt every frame, draw calls exploding, or the render loop running continuously while idle
- broken tap picking
- designer regressions (editing, saving, loading `unit-styles.js`)
- console errors
- reporting success without having looked at the screenshots

## 8. What to send the owner at each stop

1. One paragraph saying what changed and why.
2. Before and after screenshots at phone size for the game camera and close camera, plus the gallery once units are touched.
3. The performance overlay numbers next to the baseline.
4. Known issues and open questions, especially anything that needs a decision or real-phone testing.
