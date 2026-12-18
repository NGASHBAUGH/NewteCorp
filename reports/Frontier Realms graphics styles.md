# Pick a look that phones can read

Frontier Realms has five realistic graphics upgrades, and the best one for a mobile-first hex 4X is a **"Hex Diorama" look** in the style of Dorfromantik and Felix Turner's Hex Map Toy. It means beveled hex tiles with earthen skirts, value-checked biome palettes, baked vertex ambient occlusion, one fitted sun shadow, tinted fog and a subtle zoom-scaled tilt-shift. Optionally it can blend into a parchment "living map" when zoomed out, as Crusader Kings 3 does. The other four options are Bright Faceted Low-Poly (Polytopia), Tabletop Miniatures (Civ VI/VII), Ink-and-Wash Illustrated (Sable/Moebius plus watercolour) and Antiquity Period Art (red-figure pottery, fresco, mosaic). The diorama wins because nearly all of its richness is baked into geometry and vertex colours at build time, so it costs almost nothing per frame. It also carries over the developers' main readability lesson: "readability comes from value, atmosphere from hue and saturation" ([80.lv](https://80.lv/articles/how-dorfromantik-expands-its-cozy-world-through-minimalist-design)). Hex Map Toy, an open-source three.js hex map, reports 60fps on mobile with this family of effects ([Hex Map WFC article](https://felixturner.github.io/hex-map-wfc/article/)). Whichever look the owner picks, three decisions apply. First, move off r128 to a pinned current three.js (r187) through an import map, staying on WebGLRenderer rather than WebGPU. Second, keep procedural units, because the Unit Workshop depends on them, and use CC0 assets only for theme-neutral props. Third, retire or downscale the full-resolution Kuwahara pass, which is likely the most expensive thing the game renders and adds the least. This report gives each option's look, references, techniques, cost and risks, then a comparison table, the cross-cutting decisions, and what the implementation brief for an LLM coding agent must contain. Unless a sentence carries a citation, it is analysis by this report and not a sourced fact. Effort and cost ratings are judgements, because no phone benchmarks for these techniques were found.

## Shipped games agree that palette and silhouette matter more than shaders

Every developer source in the notes credits colour discipline, value contrast and silhouette over any single effect, and that sets the bar for all five options. Polytopia, the closest comparison as a phone-first 4X, credits its readability to "very colorful graphics... the contrast is higher" between terrain, resources and units ([GamingonPhone](https://gamingonphone.com/interviews/midjiwan-interview-delves-into-the-battle-of-polytopias-early-days-concept-stage-monetization-strategies)). Dorfromantik's team checks palettes in greyscale, limits colours per asset to avoid "too much visual noise", and judges silhouettes from the slightly top-down game camera ([80.lv](https://80.lv/articles/how-dorfromantik-expands-its-cozy-world-through-minimalist-design)). Civ VI's art director stressed "shape and form" and "different silhouettes" so the world reads at whole-map distance ([Game Developer](https://www.gamedeveloper.com/art/making-i-civilization-vi-i-both-playable-and-beautiful)). Shedworks found that on Sable's flat-shaded art, **distance fog "had the largest overall impact"** on readability, followed by lighting and outlines that fade with distance ([Game Developer](https://www.gamedeveloper.com/marketing/how-shedworks-refined-the-art-of-sable-in-pursuit-of-readability)).

This matters because Frontier Realms' current stack puts its effort in the other place. A full-screen Kuwahara filter abstracts the image after it is rendered, when the cheaper fix would be abstraction built into the colours. On a phone, noisy filters compete with unit icons and hex borders. Screen-anchored grain also "shower-doors" over terrain while panning, a known weakness of screen-space stylisation ([Zaidi et al., TU Delft](https://publications.graphics.tudelft.nl/rails/active_storage/blobs/redirect/eyJfcmFpbHMiOnsibWVzc2FnZSI6IkJBaHBBbW9WIiwiZXhwIjpudWxsLCJwdXIiOiJibG9iX2lkIn19--d70c2dea6bd4624f488839ab2ff0d4ba327ea90e/zaidi-tvcg2026.pdf)). Every option below therefore follows the same rule: put richness in world-anchored geometry, vertex colour and material terms, and keep at most one merged full-screen pass.

The game's existing architecture is already close to mobile best practice in two respects: render-on-demand, and a single combined post pass rather than a chain of composer passes. Current three.js forum guidance is consistent. Cap DPR at 2, keep at most one real-time shadow caster (the first thing to slow mid-range phones), bake static lighting, and avoid runtime allocations ([three.js forum](https://discourse.threejs.org/t/what-are-your-best-practices-for-keeping-three-js-scenes-performant-on-mobile-devices/95775)). None of the options needs to abandon that design.

## Five distinct looks, from cheapest to most stylised

### Option 1: Bright Faceted Low-Poly, a clean board for small screens

**What it looks like.** Imagine Polytopia moved into antiquity. Hex tiles are crisp faceted prisms in saturated, clearly separated biome colours: emerald grassland, mustard desert, cobalt sea, slate-grey mountains drawn as chunky 4-sided pyramids. Each face is flat-shaded, so tiles read like cut gemstones under one sun. Units are oversized chibi figures with big heads, huge scutum or hoplon shields and plumed helmets, standing on solid team-colour discs. There is no paper grain, blur or painterly filter, just clean geometry, a soft gradient sky and hard, honest shadows.

**References.** The Battle of Polytopia, whose co-founder chose the style "to fit the gameplay" and which its GM calls "a very distinguished graphic look" among 4X games ([GamingonPhone](https://gamingonphone.com/interviews/midjiwan-interview-delves-into-the-battle-of-polytopias-early-days-concept-stage-monetization-strategies); [PocketGamer.biz](https://www.pocketgamer.biz/interview/82855/christian-lvstedt-on-the-battle-of-polytopias-journey-to-20-million-downloads/)).

**Key techniques.** Faceted geometry (`toNonIndexed()` plus recomputed normals), a strict per-civ palette with team colour on large surfaces, and the existing toon ramp, possibly reduced to two bands. The Kuwahara pass is removed. Inverted hulls are kept on units only, and the scene gets a plain gradient background plus `THREE.Fog`.

**Feasibility, performance and effort.** This is the cheapest option and the closest to what already exists. It is largely subtractive work plus a palette and proportions pass. Runtime cost is lower than today because the Kuwahara pass disappears. Effort is low, roughly days of agent work (inference).

**Readability.** This is the best of all options, the ranking the diorama notes give from developer statements.

**Risks.** It looks generic: it is the most "seen before" option and is easily mistaken for a Polytopia clone. Biome identity can still be unclear, as a Polytopia reviewer noted for farmland versus forest ([Save or Quit](https://saveorquit.com/?p=67480)). It gives up the current "painterly" identity entirely.

### Option 2: Hex Diorama, a handcrafted island on a tabletop

**What it looks like.** The map reads as a handcrafted model sitting in soft light. Each hex is a gently beveled slab with a thin lip, and its sides drop away as darker earth-and-rock skirts, so the whole continent looks like a cut-out island floating over a warm gradient haze. Grass tiles mottle subtly between two greens. Neighbouring biomes blend softly at the borders instead of meeting at hard seams. Crevices between hexes, the bases of mountains and the ground under olive groves are softly darkened. One low sun casts lifted, coloured shadows. Coasts carry a thin white foam band that pulses with the waves, and the sea scrolls with faint caustics. At normal zoom the top and bottom screen edges soften with a miniature-photo blur. Units stand like painted toys with a soft rim of light instead of heavy ink lines. Optionally, when the player pinches far out, the terrain fades into a parchment map with ink borders and faction colour washes. That is the "living map" idea, borrowed from Option 3.

**References.** Dorfromantik: one sun with lifted shadow darkness, subtle biome fog, lighting treated as "a color decision", up to five vertex-colour mask channels with per-biome palettes, baked AO maps and fresnel-masked edges instead of geometric outlines ([80.lv](https://80.lv/articles/how-dorfromantik-expands-its-cozy-world-through-minimalist-design)). Felix Turner's Hex Map Toy: palette texture, half-res GTAO, tilt-shift scaled by zoom, shadow frustum refitted to the visible area, and coast waves from a pre-baked distance-to-coast mask ([Hex Map WFC article](https://felixturner.github.io/hex-map-wfc/article/)). Bad North and Townscaper: islands merged into one mesh to "minimise draw calls", and crisp anti-aliased silhouettes ([Game Developer](https://www.gamedeveloper.com/game-platforms/how-townscaper-works-a-story-four-games-in-the-making)).

**Key techniques.** Most of the work is baked at build time:

- One merged BufferGeometry per 8×8 chunk, with a subdivided top face, a bevel ring and skirts.
- Biome vertex colours, averaged across neighbours on border vertices.
- Low-amplitude height noise on inner top vertices.
- Baked vertex AO on skirts and near forests and mountains. Per-vertex AO is a known cheap technique ([Surface Nets Vertex AO](https://jedjoud10.github.io/blog/surface-nets-ao)), and vertex colour carrying AO is a documented mobile texture saver ([Azur Games](https://azurgames.com/blog/leveraging-vertex-color-to-dramatically-reduce-texture-count-in-midcore-games)).
- Instanced trees and rocks with per-instance colour and scale jitter, plus vertex-shader wind.

Shore foam uses the Codrops height-band trick rather than depth-texture foam, which that author dropped as "computationally expensive" ([Codrops](https://tympanus.net/codrops/2025/03/04/creating-stylized-water-effects-with-react-three-fiber/)). Tilt-shift follows three.js's two-pass fake, a Gaussian blur modulated by vertical position ([three.js docs](https://threejs.org/docs/pages/module-HorizontalTiltShiftShader.html)), folded into the existing single pass.

**Feasibility.** It is high. Every component has a WebGL-portable precedent, and Hex Map Toy's techniques port from TSL to GLSL except the GTAO node, for which baked vertex AO is the phone-safe substitute.

**Performance.** Runtime cost is low to moderate (inference): baked work is free per frame, and tilt-shift and fog fold into the existing pass. Fitting the shadow camera to the view sharpens shadows at no extra cost. With render-on-demand, `shadowMap.autoUpdate=false` refreshes shadows only when something moves.

**Effort.** Medium. The terrain mesher is the main rewrite. Units need only a palette and proportion pass plus rim light.

**Readability.** Strong, provided the palette is checked in greyscale and faction colour lives on banners, base discs and borders against mid-value, lower-saturation terrain.

**Risks.** Pastel drift is the main one. The Townscaper-style "toy town pastel" variant ranks lowest on phone readability in the notes because low contrast blurs ownership colours. Tilt-shift must be weak or off at strategic zoom so it never blurs units at screen edges. Stålberg also notes zoomed-out views of such detailed scenes get cluttered ([Game Developer](https://www.gamedeveloper.com/game-platforms/how-townscaper-works-a-story-four-games-in-the-making)). The optional parchment zoom-out answers that clutter directly.

### Option 3: Tabletop Miniatures and Living Map, painted figures on a campaign table

**What it looks like.** The world is a campaign table in a general's tent. Units are painted metal or wood miniatures on bevelled bronze base plates, catching a warm specular glint on helmets and shield bosses. Cities are small architectural models: a Greek peripteral temple on a three-step stylobate, red-tile Roman insulae, Egyptian pylons and obelisks. Fog of war is drawn as hand-inked cartographic parchment, with compass roses at the map edge. Zoom out past a threshold and the 3D terrain melts into a flat paper map with ink coastlines, faction colour washes and token-like unit icons.

**References.** Civ VI aimed to "evoke the Age of Exploration and old cartography maps, while being vibrant and bright" and redrew fog of war in a cartographic style ([Twinfinite](https://twinfinite.net/2016/07/civilization-vi-devs-explain-the-games-art-style/)). Civ VII's art director targets "readable realism" inspired by "museum dioramas" and board games, aiming for "the best looking tabletop game on the planet" ([TechRadar](https://techradar.com/gaming/consoles-pc/civilization-7-interview-preview-gamescom-art-direction)). Crusader Kings 3 switches to a flat paper map at a zoom threshold (`FLAT_MAP_ZOOM_STEP`) ([Steam Workshop](https://steamcommunity.com/sharedfiles/filedetails/comments/2971618522); [GameWatcher](https://gamewatcher.com/news/crusader-kings-3-map)).

**Key techniques.** Materials need more than a pure toon ramp: a toon diffuse term plus a stylised specular or matcap term for "painted metal". Bases are made with ExtrudeGeometry and bevels. A procedural city grammar per civ uses lathe columns and extruded gables, the pattern proven at scale by a procedurally generated Forbidden City in three.js. That project merged geometry with BatchedMesh and cut draw calls by 66.5% ([three.js forum](https://discourse.threejs.org/t/procedurally-generated-forbidden-city-full-first-person-walkthrough-zero-external-3d-models/95838)). The paper map is a second terrain shading mode blended in over a zoom range rather than a hard switch, since CK3 modders report an abrupt brightness pop at the transition ([Steam Workshop](https://steamcommunity.com/sharedfiles/filedetails/comments/2971618522)).

**Feasibility and cost.** Feasible, but the "realism" half pulls against procedural flat-colour geometry. Convincing painted metal usually comes from textures and specular, which are not in the current toolset. Performance is moderate (inference): specular is cheap, but city models add triangles. The living-map layer is roughly one extra material branch.

**Effort.** Medium-high, because cities and materials both need real work.

**Readability.** Good when zoomed out, thanks to the paper map with icons, and only fair close up, where realism adds noise.

**Risks.** It invites direct comparison with Civ VII's large art budget, and it can land in an uncanny middle between toy and real.

### Option 4: Ink-and-Wash Illustrated, a living Moebius or watercolour page

**What it looks like.** The game looks like a hand-inked illustration that moves. Terrain is soft flat colour with visible paper tooth anchored to the ground, so it does not slide when panning. Pigment pools and darkens toward every hex edge, as watercolour does where a brush stroke stops. Confident dark ink lines trace silhouettes and creases, wobbling slightly as if drawn freehand and "boiling" at a stepped 8 to 12 frames per second. The darkest shadow band fills with fixed diagonal pencil hatching. Distant hexes fade into tinted haze, and their outlines thin away instead of popping. Units stay crisp, with solid flat colour and clean outlines, drawn on top of the painterly world.

**References.** Sable, with Moebius-style flat shading, biome-tinted fog and distance-faded outlines ([Game Developer](https://www.gamedeveloper.com/marketing/how-shedworks-refined-the-art-of-sable-in-pursuit-of-readability)). Valkyria Chronicles' CANVAS engine, whose pencil streaks run in a fixed diagonal screen direction according to a fan reconstruction ([caelk part 7](https://caelk.hatenadiary.org/entry/20140816/1408178260)). Maxime Heckel's three.js "Moebius" post-process ([blog](https://blog.maximeheckel.com/posts/moebius-style-post-processing)).

**Key techniques.** Bousseau-style watercolour modulation darkens or lightens colour with grayscale textures for paper grain, low-frequency turbulence and edge darkening ([Bousseau tutorial, INRIA](https://artis.inrialpes.fr/Membres/Adrien.Bousseau/watercolor_tutorial/tutorial2.pdf)). Here it is applied in the terrain material in world space, not in screen space. Hex-edge pooling uses the analytic distance to the hex edge in the fragment shader, with no gradient pass needed. Ink comes from the existing depth-Laplacian or a Sobel on depth, plus hash-driven UV wobble ([Maxime Heckel](https://blog.maximeheckel.com/posts/moebius-style-post-processing)), with opacity fading by distance. Hatching uses a tonal art map ([Praun et al., SIGGRAPH 2001](https://gfx.cs.princeton.edu/proj/hatching/hatching.pdf)) or Valkyria-style fixed-angle stripes in the darkest toon band.

**Feasibility.** High, and it is the natural evolution of the current pipeline: the toon ramp is already the Lake et al. 1D-ramp technique ([Utah library](https://www.sci.utah.edu/~kpotter/Library/Papers/lake:2000:SRTA/index.html)), and the depth-Laplacian ink already exists.

**Performance.** Low to moderate if Kuwahara is removed (inference). Adding a Sobel normal pass would need an extra scene render, which the feasibility notes advise against on phones. The depth-only edge detector should stay.

**Effort.** Medium. Most of the work is shader tuning, and getting thresholds right takes iteration.

**Readability.** Good on terrain if contrast is held and units are kept unfiltered. It is weaker than Options 1 and 2 because grain and hatching compete with small icons.

**Risks.** Temporal instability is the main risk. Screen-space lines flicker while panning, and normal-based outlines vanish on some facings and need per-scene thresholds ([Maxime Heckel](https://blog.maximeheckel.com/posts/moebius-style-post-processing)). Practitioner forums report outline flicker under camera motion ([Unreal forum](https://forums.unrealengine.com/t/how-to-fix-flickering-outlines/2721231)). Small-screen noise is the second risk.

### Option 5: Antiquity Period Art, a world painted on a kylix

**What it looks like.** The world takes on the visual language of the civilisations themselves. The base map is warm plaster or papyrus in earth pigments: ochre, Egyptian blue, malachite green. Hex borders carry a Greek-key meander. Terrain can be drawn as Roman mosaic, with each hex broken into world-anchored tesserae of flat colour divided by pale grout lines. Units and faction banners become red-figure or black-figure silhouettes: a glaze-black hoplite with incised light inner lines against terracotta. This could be the whole look, or a signature mode used for the zoomed-out map, turn transitions, victory screens and the Unit Workshop backdrop.

**References.** The historical rules are fixed and simple. Black-figure developed in Corinth around 700 BC and dominated Athens from about 625 BCE, before the reversed red-figure technique replaced it around 530 BCE ([World History Encyclopedia](https://www.worldhistory.org/Black-Figure_Pottery/)). Pentiment shows that "period art" is chiefly line quality and flat colour, and that fully hand-drawn art is "way too time-consuming" to revise ([Game Developer](https://gamedeveloper.com/art/deep-dive-the-art-of-pentiment)). The research found **no shipped 3D strategy game that uses pottery, mosaic, fresco or papyrus as its main render style**, and no developer interview for the obvious 2D reference, Apotheon.

**Key techniques.** Posterisation to two tones, unit silhouettes with light inner lines, a meander pattern in the hex-edge shader, world-space hex or Voronoi tessellation for mosaic, and a procedural plaster or paper noise texture.

**Feasibility and cost.** The techniques are all procedural and cheap, but nobody has shipped the look in a 3D strategy game, so there is no recipe to follow. Performance is low. Effort is medium as an accent mode and high as the main look, because of design iteration rather than code.

**Readability.** Poor as the primary map. Two tones collapse terrain classes, and small mosaic cells turn to noise on a phone. It is excellent as an accent.

**Risks.** As a main look it is the riskiest option, but it is also the most distinctive. It is strongest when layered on top of Option 2 or 4 rather than chosen alone.

## Side-by-side, the diorama gives the most per millisecond

| | 1. Bright Low-Poly | 2. Hex Diorama | 3. Tabletop + Living Map | 4. Ink & Wash | 5. Period Art |
|---|---|---|---|---|---|
| Core references | Polytopia | Dorfromantik, Hex Map Toy, Bad North | Civ VI/VII, CK3 paper map | Sable, Valkyria, Heckel Moebius | Greek pottery, mosaic, Pentiment (2D) |
| Proven in three.js? | Yes (trivial) | Yes (Hex Map Toy, three-hex-map) | Partly (procedural architecture yes; living map no) | Yes (Heckel post-process) | No precedent found |
| Runtime cost on mid phone* | Lowest (drop Kuwahara) | Low–moderate (mostly baked) | Moderate | Low–moderate (if Kuwahara dropped) | Low |
| Implementation effort* | Low | Medium | Medium–high | Medium | Medium (accent) / high (main) |
| Small-screen readability* | Best | Strong (if value-checked) | Good far, fair near | Good terrain, weaker icons | Poor as main, great as accent |
| Distinctiveness* | Low | Medium–high | Medium | High | Very high |
| Fit with Unit Workshop | Excellent | Excellent | Good (needs base-plate and material work) | Excellent | Needs silhouette mode per unit |
| Fate of Kuwahara pass | Remove | Remove; reuse pass for tilt-shift, fog, FXAA | Remove or reserve for paper map | Replace with world-space watercolour | Remove |
| Main risk | Generic, Polytopia clone | Pastel drift, over-blur | Uncanny toy/real middle | Line flicker, noise | Unreadable terrain |

*Starred rows are this report's estimates, inferred from developer statements and technique descriptions. No mobile frame-time benchmarks for these techniques were found.

**Recommendation.** Choose **Option 2, Hex Diorama**. Hold the parchment living map from Option 3 as a phase-two zoom-out layer, and borrow Option 5's meander borders, terracotta banners and red-figure turn cards as antiquity accents. The diorama has the best ratio of visual gain to runtime cost because its gains are baked. Its readability rests on a documented, checkable rule: greyscale value checks plus game-camera silhouettes. It has an open-source WebGL-portable reference, and it leaves the Unit Workshop untouched. If the owner values keeping the current "painterly" identity above everything else, **Option 4** is the strong alternative. It reuses the toon ramp and depth ink and fixes the Kuwahara problems by moving watercolour into world space, but it carries more flicker and small-screen risk. Option 1 is the right fallback only if performance on the weakest target phones turns out to be the binding constraint.

## Four decisions apply whichever look wins

**Upgrade three.js to r187 via an import map, but stay on WebGLRenderer.** r128 is old: r187 was released 30 October 2026 ([three.js releases](https://www.github.com/mrdoob/three.js/releases)). The global `three.min.js` build was removed in r161 and the non-module `examples/js` addons in r148, so **r160 is the last release that loads as a plain script tag** ([Migration Guide](https://github.com/mrdoob/three.js/wiki/Migration-Guide)). The no-build path is a `<script type="importmap">` mapping `three` and `three/addons/` to the same pinned jsDelivr version, with app code in `<script type="module">` ([three.js manual](https://threejs.org/manual/en/installation.html)). The map is required even for addons alone, because addons import the bare `three` specifier ([forum](https://discourse.threejs.org/t/importing-addons-without-npm/44471)). This works on GitHub Pages without a build step.

The lowest-risk migration is a single module entry point that imports THREE, sets `window.THREE`, and then loads the existing non-module game files in order. Hops through r150 and r160 are useful for isolating regressions, since the guide advises upgrading "in increments of 10".

The migration has real breakage to plan for. WebGL1 was removed in r163. Colour management is on by default from r152: hex colours are treated as sRGB, and a custom final pass that renders through a render target must output sRGB itself or be followed by OutputPass. Physically based light units became the default, so toon light intensities need retuning. InstancedMesh frustum culling defaults to on from r151, which hides instanced trees at screen edges unless bounding spheres are recomputed ([Migration Guide](https://github.com/mrdoob/three.js/wiki/Migration-Guide)).

WebGPURenderer is not worth it now. `ShaderMaterial`, `onBeforeCompile` and EffectComposer do not run on it, so the Kuwahara/ink pass and the toon materials would need a full port to TSL. The official manual still recommends WebGLRenderer for WebGL2 apps, and WebGPU is "not universally faster" ([Utsubo guide](https://www.utsubo.com/blog/webgpu-threejs-migration-guide)).

Staying on r128 is defensible only for Option 1. Classic GLTFLoader still loads by script tag there ([three.js forum](https://discourse.threejs.org/t/trying-to-use-gltfloader-but-it-keeps-giving-me-reference-errors-what-am-i-doing-wrong/82984)). But BatchedMesh, which the Forbidden City and Hex Map Toy both rely on, only exists after the upgrade.

**Keep procedural units, and improve the technique rather than replace it.** No CC0 pack provides antiquity units such as legionaries, hoplites, chariots or triremes. The best packs, KayKit Medieval Hexagon (CC0, glTF, one gradient atlas, 200+ free models), Kenney Hexagon and Castle kits, and Quaternius Ultimate Fantasy RTS, are medieval European ([KayKit](https://kaylousberg.itch.io/kaykit-medieval-hexagon); [Kenney](https://kenney.nl/assets/hexagon-kit); [Quaternius](https://quaternius.com/packs/ultimatefantasyrts.html)). A fixed asset would also break the Unit Workshop.

The upgrade path for units is LatheGeometry for helmets, amphorae and columns, beveled ExtrudeGeometry for shields and blades, chibi proportions (head about a third of height, oversized shield), and 2 to 3 team-colour slots per civ. An ambitious later step is SDF smooth-union bodies meshed by marching cubes, which the all-procedural three.js game "Secret Table" uses while staying near 200 draw calls ([three.js forum](https://discourse.threejs.org/t/secret-table-a-first-person-3d-social-deduction-game-in-the-browser-every-asset-procedural/94512)). SDF meshing time on mid-range phones is unmeasured.

City buildings should follow a per-civ procedural grammar with growth by level, seeded from the city id. CC0 assets fit only theme-neutral props: rocks, trees, mountains and possibly hex water tiles. Even then, KayKit's textured atlas, Quaternius's flat materials and the game's vertex colours clash unless one shared toon material is applied to everything imported. For Options 1, 2 and 4, a fully procedural terrain mesher is simpler and more consistent than importing tiles. That is this report's judgement.

**Retire the full-resolution Kuwahara pass, but keep the single-pass architecture.** Kuwahara cost grows with kernel size. Blender's own guidance is to downscale, filter and upscale ([Blender manual](https://www.blender.org/manual/en/compositing/types/filter/kuwahara.html)). At the current DPR cap of 1.6, a 1080×2400 phone renders about 1728×3840 pixels per frame. That arithmetic makes Kuwahara likely the single most expensive pass, although no phone benchmark confirms it.

The toon bands already abstract colour, so Kuwahara adds the least of anything in the pipeline. Keep the one merged full-screen shader and refill it with the chosen look's cheap effects: tilt-shift weighted by screen-y, distance fog tint, vignette, the depth ink with distance fade, and FXAA. Keeping them in one pass follows the same principle as pmndrs's EffectPass, which merges effects to avoid "the performance penalties of traditional pass chaining" ([postprocessing README](https://cdn.jsdelivr.net/npm/postprocessing@6.39.4/README.md)).

Inverted-hull outlines cost an extra draw per mesh. Keep them for units and selections, and let terrain edges come from the depth ink or from baked hex-edge darkening. In the full-screen pass, declare `highp` for depth reads, because mediump depth sampling has caused artifacts on iOS and mobile GPUs ([forum: iOS depth](https://discourse.threejs.org/t/depth-texture-issues-on-ios-devices/32286)).

**Make readability and battery rules part of the art direction.** Faction colour should live on large saturated surfaces (banners, base discs, territory borders) over mid-value, lower-saturation terrain. Keep render-on-demand as the default. Run ambient water and wind animation only during interaction or at a capped 20 to 30fps behind a setting. Use dynamic resolution as the first quality lever, stepping pixel ratio 1.6 → 1.3 → 1.0 when frame time exceeds budget. These rules are this report's proposals; no battery or thermal measurements were found.

## What the implementation brief for an LLM coding agent must contain

The briefing evidence comes from practitioner write-ups and agent-skill documentation, not controlled studies. Those sources still agree on one point: agents produce good procedural art only inside a closed visual feedback loop, where they render, screenshot and inspect before claiming success. The img2threejs skill formalises this as a quality contract, then a spec, then build passes from blockout through silhouette, form, materials and lighting to optimisation. Each pass is verified against a render. Deterministic geometric checks run before any vision judgement, every child part must declare a parent socket, and loop limits escalate to the user on oscillation ([skillsllm img2threejs](https://skillsllm.com/skill/img2threejs)). A UI-focused account found tests alone missed visual breakage until the agent had to screenshot its own output ([DEV Community](https://dev.to/yureki_lab/how-i-gave-my-ai-coding-agent-eyes-a-screenshot-feedback-loop-for-ui-work-jce)). A Claude Code and three.js guide adds a visible frame-time readout and a `window.game.state` test hook so Playwright can drive the game ([apimodels.app](https://apimodels.app/claude-code-threejs)).

Based on those sources, the brief for the chosen look should contain the following. The list itself is this report's synthesis.

**1. The style target.** A one-paragraph description, the reference games, an explicit "avoid" list (realism, parts thinner than about 0.04 tile units, more than 3 materials per unit, screen-anchored grain), and the readability rules from the previous section.

**2. The palette as hex codes.** Shared neutrals and per-biome sets, two or three team slots per civ, and a requirement that the palette pass a greyscale value check.

**3. Dimensions in tile units.** For example: hex radius 1, unit within a 0.5×0.5×0.7 box, buildings within ring slots.

**4. The parametric contract.** The `buildUnit(type, civ, workshopOptions)` signature and every Workshop option that must keep working, with a regression gallery.

**5. A performance budget.** Triangles per unit and per city, draw calls on a 60-unit map (checked via `renderer.info.render.calls`), a frame-time target on a named mid-range phone, per-unit build time, no per-frame allocations, and the single-pass post rule.

**6. The migration plan and its known breakages.** If upgrading: pinned version, import-map snippet, colour-space handling for the ramp texture (NoColorSpace with NearestFilter) and the final pass, light retuning, and InstancedMesh bounding spheres. Make it a separate first milestone with before-and-after screenshots, before any art work starts.

**7. Acceptance screenshots.** Fixed cameras for the game view, a close 3/4 view, top-down and a unit lineup per civ, captured headless with a deterministic seed and paused clock. Add a `?gallery=units` museum page so one screenshot reviews every unit for every civ.

**8. Pass order and stop rules.** Terrain mesher first, then palette and lighting, then units, then post. One change group per iteration. The agent must state what is wrong in a screenshot before editing, and gets a maximum iteration count before escalating.

**9. Named failure modes to check every pass.** Floating or intersecting parts, z-fighting, uniform sizes with no silhouette at game zoom, colours too dark from sRGB mistakes, outlines breaking on thin parts, details invisible from the game camera, geometry rebuilt per frame, draw-call explosions, Workshop regressions, and claiming success without viewing renders.

## Conclusion

The research changes where the upgrade effort should go. The current pipeline spends its budget on a screen-space painterly filter, while every documented success in this genre spends it on baked colour, value contrast and silhouette. That is why the recommended diorama look is a better-looking target and also a cheaper one per frame than the status quo. The binding risks are not GPU cost. They are a migration off r128 that quietly shifts every colour and light, and an agent that declares victory without looking. Both are addressed with process: migrate as its own screenshot-verified milestone, then iterate art against fixed cameras and a unit gallery.

The most underexploited opportunity is the antiquity setting itself. No shipped 3D strategy game appears to render its world in pottery, fresco or mosaic language, so Frontier Realms can own that identity cheaply through accents (meander borders, red-figure turn cards, a parchment living map) layered on a readable diorama base, without betting the main map on an untested style. Three things remain unknown and should be measured early on a real mid-range phone: actual pass costs, SDF meshing time if that path is pursued, and whether r187's colour pipeline keeps the toon ramp's character after retuning.
