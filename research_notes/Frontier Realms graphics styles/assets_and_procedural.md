# Free Assets vs Procedural Modeling for Frontier Realms (units, buildings, terrain) + Briefing an LLM Agent

## 1. Which free CC0/permissive low-poly packs fit a hex strategy game (late 2026)?

### Takeaway
KayKit Medieval Hexagon Pack (CC0, glTF, one shared gradient-atlas texture, 200+ free models with tiles, rivers, coasts, buildings in four team colours) is the best drop-in for terrain and buildings. Kenney Hexagon Kit/Castle Kit and Quaternius Ultimate Fantasy RTS (CC0, glTF, buildings at several evolution stages) are strong complements. All of these packs are medieval rather than ancient, and none provides antiquity units (legionary, hoplite, chariot, galley). For units, assets would replace a parametric system the Workshop depends on, not improve it.

### Cited Findings
**KayKit Medieval Hexagon Pack (Kay Lousberg)**
- License: CC0 1.0. The page says "free for personal and commercial use, no attribution required", and asks that unmodified copies not be resold. — [itch.io page](https://kaylousberg.itch.io/kaykit-medieval-hexagon)
- Formats: FBX, glTF and OBJ. The Source tier adds a .blend file. — [itch.io page](https://kaylousberg.itch.io/kaykit-medieval-hexagon)
- Over 200 models in the free tier. The Extra tier adds 150+ assets, including units, vehicles, horses and 3 alternate textures. — [itch.io page](https://kaylousberg.itch.io/kaykit-medieval-hexagon)
- Texturing uses a single 1024x1024 gradient atlas, which can be downsampled to 128x128. Models are described as "low poly optimized", with no polygon counts published. — [itch.io page](https://kaylousberg.itch.io/kaykit-medieval-hexagon)
- Content: hex tiles for roads, rivers, oceans/lakes and coasts. Buildings include blacksmith, lumbermill, church, tavern, market, windmill, watermill, mine, well, houses, barracks and archery range, each in blue, red, green and yellow. Nature props include trees, rocks, hills, mountains and clouds. — [itch.io page](https://kaylousberg.itch.io/kaykit-medieval-hexagon)
- Download sizes: Free 33 MB, Extra 53 MB, Source 61 MB. Free is name-your-own-price. The page lists two different prices for Extra ($4.99+ vs $9.99+) and for Source ($7.49+ vs $14.99+), so check before buying. — [itch.io page](https://kaylousberg.itch.io/kaykit-medieval-hexagon)

**KayKit Adventurers / Skeletons / Character Animations**
- Adventurers is CC0, with 4 rigged, textured, animated characters and 25+ weapons/accessories. The itch page says 4 (+2 in the Extra tier). Source counts differ. Formats are FBX, OBJ, DAE and glTF. A GitHub repo exists: KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0. — [Godot Asset Library](https://godotengine.org/asset-library/asset/2129); [itch.io](https://kaylousberg.itch.io/kaykit-adventurers)
- The 75 animations come from a separate free CC0 pack, KayKit Character Animations, in FBX and glTF. — [OpenGameArt](https://opengameart.org/content/kaykit-character-animations); [itch.io](https://kaylousberg.itch.io/kaykit-character-animations)
- A Skeletons pack is also listed. — [Godot Asset Library](https://godotengine.org/asset-library/asset/2566)

**Kenney**
- Hexagon Kit: CC0, 70 assets, labelled "Animated", tagged hexagon/terrain/building. Version 2.0 is dated 23 Jan 2024 (first release May 2020). — [kenney.nl](https://kenney.nl/assets/hexagon-kit)
- Castle Kit: CC0, 75 assets, castle/medieval with variations. Version 2.0 is dated 27 Mar 2024. — [kenney.nl](https://kenney.nl/assets/castle-kit)

**Quaternius**
- Ultimate Fantasy RTS: CC0 ("free to use in personal and commercial projects"). It has 128 models, "a collection of buildings in different evolution stages, along with nature assets". Formats are FBX, OBJ, Blend and glTF. It is not animated and not textured (flat materials). The direct download is free. Patreon credits unlock "Source" kits. — [quaternius.com](https://quaternius.com/packs/ultimatefantasyrts.html)
- Other relevant packs: Characters – Fantasy Races, Modular Character Outfits – Fantasy and Universal Base Characters (all rigged and retargetable); RPG Character Pack, Animated Knight Pack and Ultimate Animated Character Pack (animated); Universal Animation Library 1 and 2 (humanoid retarget); Medieval Village MegaKit; Ultimate Modular Ruins Pack; Modular Weapons Pack; Stylized Nature MegaKit. — [quaternius.com](https://quaternius.com/)

**Poly Pizza**
- Aggregates free low-poly models under CC0 and CC-BY. CC-BY 4.0 models require creator credit. A REST API (api.poly.pizza, free key, X-Auth-Token header) can filter by format (glb/fbx/obj) and triangle count and returns a per-model license field. This comes from a third-party skill page, not official docs. — [Tessl skill page](https://tessl.io/registry/skills/github/jasonkneen/tiny-world-builder/poly-pizza-api)
- Catalogue size conflicts. The official fact sheet (older) says "over 7000" models. A 2026 guide says over 10,600, mostly CC-BY with some CC0. — [Poly Pizza press](https://poly.pizza/docs/press); [Cinevva guide](https://app.cinevva.com/guides/free-3d-model-sites)
- OpenGameArt and itch.io host CC0 low-poly collections, but quality and style are inconsistent. — [OpenGameArt 3D CC0](https://opengameart.org/content/3d-assets-cc0); [itch.io cc0 low-poly tag](https://itch.io/game-assets/tag-cc0/tag-low-poly)

### Inferences
- Antiquity fit is the main mismatch. KayKit and Kenney buildings (church, windmill, tavern) and Quaternius RTS buildings are medieval European. Rocks, trees, mountains, hex water and coasts are theme-neutral and can be reused directly. Temples, ziggurats, pyramids, insulae, triremes and chariots would still have to be made procedurally or by hand.
- The best mix is likely CC0 assets for terrain, nature and generic props (hex tiles, trees, rocks, mountains, waves), with procedural units and city buildings kept. That preserves the Unit Workshop, which a fixed asset cannot offer.
- Mixing styles is a real risk: KayKit uses a textured gradient atlas, Quaternius uses flat materials, and the current procedural units use vertex colours with inverted-hull outlines. Pick one pack family for consistency, or apply one shared toon/outline material to every imported mesh to unify them.
- Prefer CC0 (KayKit, Kenney, Quaternius) over Poly Pizza's CC-BY models to avoid tracking attribution. If CC-BY models are used, keep a credits file.

### Gaps
- Per-model triangle counts for KayKit, Kenney and Quaternius were not published on the pages fetched.
- Kenney pages did not state file formats. Kenney kits typically ship GLB/FBX/OBJ, but this was not verified.
- Whether the KayKit Extra-tier "units" include anything antiquity-like was not verified. I found no CC0 pack specifically for classical antiquity (Roman/Greek/Egyptian).
- I found no reliable source with a late-2026 release that would change these rankings.

## 2. Loading glTF in Three.js r128 without a build step; compression; team colours

### Takeaway
r128 still ships classic, non-module loaders under `examples/js/`, so GLTFLoader can be added with a plain `<script>` tag after three.min.js. Draco and meshopt both work in r128 (meshopt needs r122+). For team colours on a shared asset, palette/atlas swatch swapping (KayKit style) or per-team cloned materials is the established pattern.

### Cited Findings
- The pre-module setup loads `https://unpkg.com/three@0.128.0/examples/js/loaders/GLTFLoader.js` after r128 `three.min.js`. Loading the loader script before three.js causes "THREE.GLTFLoader is not a constructor" or reference errors. — [three.js forum](https://discourse.threejs.org/t/trying-to-use-gltfloader-but-it-keeps-giving-me-reference-errors-what-am-i-doing-wrong/82984); [forum: not a constructor](https://discourse.threejs.org/t/three-gltfloader-is-not-a-constructor/25681.md)
- Draco: create a DRACOLoader, call `setDecoderPath`, and pass it with `gltfLoader.setDRACOLoader`. It picks JS or WASM automatically. 404s for `draco_decoder.wasm` / `draco_wasm_wrapper.js` are a common failure when the decoder path is wrong. — [GLTFLoader docs](https://threejs.org/docs/examples/en/loaders/GLTFLoader.html); [forum](https://discourse.threejs.org/t/cant-load-glb-model-as-draco-decoder-wasm-and-draco-wasm-wrapper-js-not-found/27832.md)
- Meshopt is supported in r122+ via `GLTFLoader.setMeshoptDecoder`. `gltfpack -i in.gltf -o out.glb` compresses meshes, `-cc` compresses harder, and `-tc` writes KTX2/Basis textures, which need KTX2Loader with a transcoder path. — [meshoptimizer gltfpack README](https://raw.githubusercontent.com/zeux/meshoptimizer/master/gltf/README.md); [forum KTX2+Draco](https://discourse.threejs.org/t/how-to-add-both-ktx2loader-and-dracoloader-for-compressed-glb/46726)
- Forum users note r128 from a CDN is old (current was r176 at the time of the post). Newer versions use ES modules and import maps. — [forum](https://discourse.threejs.org/t/three-gltfloader-no-dracoloader-instance-provided/32568)
- KayKit models pick colours through UVs on a tiny palette texture, not vertex colours, so a colour swap only changes the swatch. Palette textures can be one pixel per colour. — [Godot forum](https://forum.godotengine.org/t/vertex-colours-is-it-only-for-low-poly/139778?page=2)
- An "Atlas Recolor" tool exists (Godot) for partial recolours of KayKit, TinyTreats and Kenney atlas textures, which shows the approach is common. — [Godot Asset Library](https://godotengine.org/asset-library/asset/4780)
- In three.js you can swap materials per mesh after load. Deciding which sub-meshes get the team material is app-specific. — [three.js forum](https://discourse.threejs.org/t/how-to-change-the-color-of-two-objects-or-parts-of-them-gltf/33093)
- glTF textures can appear with different colour or gamma than in Blender. In r128, set `renderer.outputEncoding = THREE.sRGBEncoding` and make sure base-colour textures are sRGB. — [three.js forum](https://discourse.threejs.org/t/gltf-image-texture-imported-into-three-js-uses-different-color-space-than-in-blender/42710.md)

### Inferences
- Recommended r128 recipe: three.min.js, then examples/js/loaders/GLTFLoader.js (plus examples/js/libs/meshopt_decoder.js if meshopt is used). Pin everything to the same `@0.128.0` version.
- For low-poly packs of a few hundred KB each, Draco/KTX2 may add more decoder weight (the Draco WASM is a few hundred KB) than it saves. Meshopt (`gltfpack -cc`) plus the 128x128 downsampled atlas is probably the best trade-off on mobile.
- Team colours: for KayKit, recolour a per-team copy of the 128px atlas in a canvas, or shift UVs into a team swatch row. For flat-material packs (Quaternius), clone the material named "Team"/"Main" per civ. Cache one geometry and use InstancedMesh/merged meshes per tile type to keep draw calls low.
- Upgrading three.js (e.g. to an r16x+ import-map setup) would unlock BatchedMesh and newer loaders, but it is a separate migration (encoding → colorSpace, removal of examples/js in r148+).

### Gaps
- I could not confirm the exact r128 path of the classic meshopt decoder and KTX2Loader scripts in examples/js. Verify against the r128 tag in the three.js repo.
- I found no three.js example specific to recolouring the KayKit atlas.

## 3. Procedural alternatives that look much better than primitive-stacking

### Takeaway
The two proven upgrade paths are (a) SDF modelling with smooth unions, meshed by marching cubes and decimated per part, which gives organic, blended bodies, and (b) disciplined stylised low-poly: lathe and extrude profiles, bevels, chibi proportions, flat shading, a strict palette and shared materials. Either can stay parametric, so the Unit Workshop survives. Procedural animation (bob, sway, squash and stretch) can be done on a transform hierarchy without skinning.

### Cited Findings
- "Secret Table", a three.js browser game, builds all characters, hands, props and the room in code: SDF fields go through marching cubes and are then clustered and decimated per body part so fingers do not fuse. A 10-player table plus room stays around 200 draw calls, using InstancedMesh, shared materials and render-on-demand. — [three.js forum](https://discourse.threejs.org/t/secret-table-a-first-person-3d-social-deduction-game-in-the-browser-every-asset-procedural/94512)
- A three.js SDF modelling editor (Xiamo) exports meshes with marching cubes. — [three.js forum](https://discourse.threejs.org/t/xiamo-sdf-modeling-editor-with-threejs/60253)
- An SDFGeometry thread covers generating meshes from SDFs online and locally. — [three.js forum](https://discourse.threejs.org/t/generation-of-sdfgeometry-online-and-locally/83262.md)
- Codrops has a tutorial on building stylised 3D characters in three.js from code primitives with a group hierarchy, suited to simple procedural animation. — [Codrops](https://tympanus.net/codrops/2021/10/04/creating-3d-characters-in-three-js/)
- A KIT colloquium paper covers modelling 3D surfaces algorithmically with SDFs for procedural content generation. — [KIT PDF](https://www.gik.kit.edu/downloads/Jakob-Thomsen-Geod-Kolloquium-modeling_3D_surfaces_algorithmically_exploring_SDFs_for_PCG1.pdf)

### Inferences
- **SDF path for units.** Define the body as a smooth union of capsules and ellipsoids (torso, head, limbs), mesh it once per (civ, unit type, Workshop settings), cache the result, then merge on hard-surface gear (shield, helmet crest, spear). Workshop sliders still work because they become SDF parameters. The cost is a meshing step at load or on Workshop change: a 32³–48³ grid per unit is cheap on desktop but needs testing on mid-range phones. Bake in a worker if needed, and use flat shading or `toNonIndexed()` plus computeVertexNormals for a faceted look.
- **Cheaper upgrades that keep the current pipeline:**
  - LatheGeometry for helmets, amphorae, columns and towers.
  - ExtrudeGeometry with bevel for shields (scutum, hoplon, aspis), blades and banners.
  - Chibi proportions: head about 1/3 of height, oversized weapon and shield, readable silhouette from the game's top-down camera.
  - One limited palette per civ with 2–3 team-colour slots.
  - Flat shading with a hemisphere light and a single directional light, plus the existing inverted-hull outline.
  - A subtle ground contact shadow.
- **Procedural animation without rigs:** keep head, torso, arms, weapon and shield as separate pivots in a group, or use per-vertex weights in one merged mesh driven by a tiny vertex shader. Animate idle breathing (scale.y about 1±0.02 sine), walk bob (|sin| hop plus squash on landing), weapon sway, attack lunge with anticipation and overshoot, and death tilt-and-sink. A two-or-three-bone procedural SkinnedMesh is also possible: assign skinIndex/skinWeight by body part when building the merged geometry.
- Merging into one vertex-coloured mesh per unit (current approach) remains correct for draw calls. Animation then needs either the shader-weight trick or keeping a few sub-meshes per unit.

### Gaps
- I found no published devlog benchmarking SDF meshing time on mobile for strategy-game units.
- I found no authoritative source specifically on chibi/strategy-unit proportions or on squash and stretch without rigs in three.js. The recommendations above are standard animation practice, not cited.

## 4. Procedural buildings for ancient cities and growth by level

### Takeaway
Code-only classical architecture at scale is proven in three.js. A 2025–26 procedurally generated Forbidden City has columns, platforms, brackets, roofs and railings all from code, and uses BatchedMesh to cut draw calls by 66.5%. Classical temples suit pattern-based generation (stylobate, column grid, entablature, pediment). Quaternius's RTS pack shows the "evolution stage" model for city growth.

### Cited Findings
- Forbidden City in three.js r162: 332 buildings, every platform, column, dougong bracket, roof and railing generated in code. BatchedMesh merging cut draw calls by 66.5% and triangles by 57.1%. The total payload is about 13 MB, mostly textures, with JS at 0.28 MB gzipped. Mobile gets lower shadow resolution and pixel ratio. The repo is on GitHub. — [three.js forum](https://discourse.threejs.org/t/procedurally-generated-forbidden-city-full-first-person-walkthrough-zero-external-3d-models/95838)
- A three.js skill builds pagodas, castles and domes from parameters, including hip roofs with flying eaves from a single profile. — [ui-skills threejs-towers](https://www.ui-skills.com/skills/mengto/threejs-towers)
- Academic reconstruction of ancient architecture uses procedural "patterns", prefabricated layouts for columns, walls and roof. — [Heidelberg Propylaeum](https://books.ub.uni-heidelberg.de/propylaeum/catalog/view/1449/3090/132621)
- Blender column generators produce colonnades, porticoes, peristyles, tholos temples, hypostyle halls and walls. These could be baked to glTF. — [Superhive Classic Column Generator](https://superhivemarket.com/products/classic-column-generator)
- three.js ships a SkyscraperGenerator addon (r186) as a reference pattern for generator classes. — [unpkg](https://app.unpkg.com/three@0.186.1/files/examples/jsm/generators/city/SkyscraperGenerator.js)
- Quaternius Ultimate Fantasy RTS models buildings "in different evolution stages", the same idea as city level growth. — [quaternius.com](https://quaternius.com/packs/ultimatefantasyrts.html)

### Inferences
- **Building grammar per civ:**
  - **Romans:** red-tile gable roofs, arches, insula blocks (2–4 storeys, ochre/white), basilica, aqueduct segment.
  - **Greeks:** peripteral temple on a 3-step stylobate, white/cream with blue/red pediment accents, stoa.
  - **Egyptians:** mudbrick flat-roof houses, pylons, obelisk, step/true pyramid (ConeGeometry with 4 radial segments) on sandstone tones.
  - **Persians:** ziggurat-like terraces and apadana halls with tall slender columns and bull capitals.
  - **Shared parts:** a column (lathe profile, InstancedMesh), a gable roof (extruded triangle), stepped platforms (stacked boxes with small bevel/inset).
- **Growth by level:** a seeded layout on the city hex (centre landmark, then ring slots). Each level adds N houses, upgrades the landmark (shrine → temple → great temple) and raises walls (palisade → stone → towers). A harbor adds a quay plus galley. Seed from the city id so the layout is stable across reloads.
- Merge static city geometry per city (or BatchedMesh after a three.js upgrade) and use InstancedMesh for repeated columns and houses across the map.

### Gaps
- I found no open-source generator specific to Greco-Roman or Egyptian city layouts in three.js.
- The Forbidden City post does not say whether an LLM was used.

## 5. Briefing an LLM coding agent to produce good-looking procedural 3D art

### Takeaway
What works is a staged, spec-first workflow with a closed visual feedback loop. Write a quality contract and component spec, build in passes (blockout → silhouette → form → materials → lighting → optimisation), render headless screenshots from fixed review cameras after each pass, and gate progress on explicit criteria. Bound the iterations and escalate rather than loop. Common failures are one-shot meshes, floating parts, silhouettes that only work from one angle, and declaring success without looking.

### Cited Findings
- img2threejs (an agent skill for rebuilding a reference image as procedural three.js):
  - Stages: validate the reference, write a quality contract, spec (hierarchy, materials, pivots, sockets), build in passes (blockout, structure, form, material, lighting, interaction, optimisation), then verify each pass against a render.
  - Run one correction group per loop, in a fixed order (camera → silhouette → face → clothing → accessory → materials → lighting), and recapture after each.
  - Pass only with a vision score ≥0.7 and every critical feature above threshold. Deterministic geometric checks run before vision judgment, and vision never overrides a hard failure.
  - Use deterministic seeds. Every child part needs a declared parent socket (no floating parts). Match the silhouette first and lock proportions early (head units). Check from at least 2 angles.
  - Loop limits escalate to the user on oscillation or plateau.
  - Repo star counts differ between listings (4.2k vs 22.2k), so treat popularity as unverified.
  - [skillsllm img2threejs](https://skillsllm.com/skill/img2threejs); [skills.browseract](https://skills.browseract.com/skills/img2threejs-img2threejs-img2threejs)
- A three.js forum project: the agent renders, screenshots, analyses visually and auto-corrects light, camera or geometry when it spots a flaw or exceeds a performance budget. Performance claims are self-reported. — [three.js forum](https://discourse.threejs.org/t/we-built-an-ai-agent-driven-3d-engine-on-top-of-three-js-that-can-self-correct-by-taking-screenshots/97791)
- A Claude Code + three.js guide recommends asking for code-generated models, a visible frame-time readout during development, and a test hook such as `window.game.state` so a Playwright script can drive input and check that state changes. — [apimodels.app](https://apimodels.app/claude-code-threejs)
- A screenshot feedback loop for UI work requires the agent to render, screenshot and inspect its own output before it may say "done", because tests alone missed visual breakage. — [DEV Community](https://dev.to/yureki_lab/how-i-gave-my-ai-coding-agent-eyes-a-screenshot-feedback-loop-for-ui-work-jce)
- ai-3d-animator-skill offers art-style presets and headless Playwright export for three.js. — [GitHub](https://github.com/matinsizen/ai-3d-animator-skill)

### Inferences
**A good brief for Frontier Realms should contain:**
1. **Style target in words and references.** For example: "chunky chibi low-poly, flat-shaded, Civ VI-meets-Polytopia readability; heads about 1/3 of height; weapons and shields oversized by 1.5x." Also say what to avoid: realism, thin parts under about 0.04 tile units, more than 3 materials.
2. **Palette as hex codes.** Per civ, give primary and secondary team slots plus shared neutrals (skin, bronze, iron, leather, wood, stone, roof tile). For example: Rome #A32020 / #E0B040; Greece #2E5FA8 / #F2EFE6; Egypt #D8B04A / #2A8C8C; Persia #6B3FA0 / #C9A13B. Add a rule that team colour must cover at least 25% of the visible top-down area.
3. **Proportions and dimensions in tile units.** Hex radius = 1; a unit fits a 0.5 × 0.5 × 0.7 box; buildings stay within ring slots.
4. **Parametric contract.** The function signature (`buildUnit(type, civ, workshopOptions) → THREE.Group`), and which Workshop options must stay supported.
5. **Performance budget.** Triangles per unit (e.g. ≤1.5k), per city (≤8k), draw calls per frame on a 60-unit map, a mobile fps target, and build time per unit (in ms).
6. **Acceptance screenshots.** Fixed camera presets: game camera, close-up 3/4 view, front, top-down, and a lineup of all units by civ in one image. A screenshot script (Playwright, `page.screenshot` of the canvas, preserveDrawingBuffer or toDataURL) runs headless with a deterministic seed and a paused clock.
7. **A "museum" debug page.** For example `?gallery=units`, rendering every unit × civ in a grid, so one screenshot reviews everything.
8. **Pass order and stop rules.** Work silhouette first and one change group per iteration; set a max number of iterations; the agent must look at the screenshot and state what is wrong before editing.

**Common failure modes to call out explicitly:**
- Floating or intersecting parts.
- Z-fighting between coplanar primitives.
- Everything the same size, so no readable silhouette at game zoom.
- Colours too dark or desaturated under the game lighting (sRGB/encoding mistakes).
- Outlines breaking on thin parts.
- Details invisible from the actual top-down camera.
- Per-frame geometry rebuilds causing GC stalls.
- Draw-call explosions from unmerged meshes.
- Regressions to the Workshop options.
- The agent claiming success without viewing renders.

**Decision summary (inference):** improve the procedural pipeline for units and buildings, since it keeps the Workshop and fits antiquity themes. Mix in CC0 assets (KayKit or Kenney hex terrain, Quaternius or KayKit nature) for terrain and props, where theming is neutral and quality gains are cheapest.

### Gaps
- I found no rigorous study comparing the quality of LLM-generated procedural 3D across briefing styles. The evidence is practitioner write-ups and agent-skill docs.
- The example hex codes above are suggestions, not sourced from the game.
