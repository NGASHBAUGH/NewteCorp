# Diorama / Toy / Low-Poly Art Directions for Hex Strategy Games (candidate looks for Frontier Realms)

Scope note: about 20 searches and fetches, December 2026. Developer statements were easy to find for Dorfromantik, Polytopia, Townscaper/Bad North, Civ VI/VII and Northgard. Shader-level breakdowns from the original developers were scarce, and most technique detail comes from three.js and web tutorials. Unsourced items are under Gaps or marked as inference.

## Which games define these looks and what are their signature techniques?

### Takeaway
The reference games fall into about five looks: (1) flat, high-contrast low-poly (Polytopia); (2) pastel vertex-colour toy town with soft AO and no textures (Townscaper / Bad North, Oskar Stålberg); (3) soft-lit hex diorama with tile skirts, vertex-colour masks and curated palettes (Dorfromantik); (4) minimal pastel low-poly with soft shadows (Islanders); (5) "tabletop / museum diorama" readable realism (Civ VI, Civ VII). Northgard is a sixth, Settlers-style cartoon look that is more painted. In every case the developers credit palette, value and silhouette discipline more than any one shader.

### Cited Findings
**The Battle of Polytopia (flat low-poly, mobile 4X)**
- Co-founder Felix Ekenstam chose the art style "to match this minimalistic approach... it's mostly to fit the gameplay." — [GamingonPhone interview](https://gamingonphone.com/interviews/midjiwan-interview-delves-into-the-battle-of-polytopias-early-days-concept-stage-monetization-strategies)
- Ekenstam: the game has "very colorful graphics compared to other games, which helps with readability because the contrast is higher" between terrain, fruit and units. — [GamingonPhone interview](https://gamingonphone.com/interviews/midjiwan-interview-delves-into-the-battle-of-polytopias-early-days-concept-stage-monetization-strategies)
- GM Christian Lövstedt: the low-poly look makes it stand out as "a very distinguished graphic look" among 4X games. — [PocketGamer.biz](https://www.pocketgamer.biz/interview/82855/christian-lvstedt-on-the-battle-of-polytopias-journey-to-20-million-downloads/)
- One reviewer describes "big blocky models... Everything is heavily stylized, including the cities, terrain and any units," and notes a weak spot: farmable land and forests "are not necessarily quite so obvious" the first time you meet a biome. — [Save or Quit review](https://saveorquit.com/?p=67480)

**Townscaper and Bad North (Oskar Stålberg / Plausible Concept)**
- Townscaper's rendering was optimised "to minimise aliasing and ensure outlines of shapes and structures continue to look crisp" at any zoom. Stålberg notes that zooming out can make towns look cluttered. — [Game Developer: How Townscaper Works](https://www.gamedeveloper.com/game-platforms/how-townscaper-works-a-story-four-games-in-the-making)
- Townscaper uses Marching-Cubes-style "corner segments" placed by cell corners. Windows are cut into the mesh with a stencil buffer after placement rather than modelled into the tiles. Small props (chimneys, bushes, benches) are placed procedurally by available space. A reskin would need about 500 new tiles. — [Game Developer](https://www.gamedeveloper.com/game-platforms/how-townscaper-works-a-story-four-games-in-the-making)
- Townscaper's palette is player-chosen per block and inspired by colourful Scandinavian vernacular architecture. The abstract style lets players imagine the detail. — [Game Developer](https://www.gamedeveloper.com/game-platforms/how-townscaper-works-a-story-four-games-in-the-making)
- Bad North: about 300 tiles were authored in Maya, edge-scanned for valid connections, and each island is merged into one mesh after generation to "minimise draw calls and graphical overheads." Unnavigable areas get forests so it is "visually clear" the ground is off-limits. — [Game Developer](https://www.gamedeveloper.com/game-platforms/how-townscaper-works-a-story-four-games-in-the-making)
- Plausible Concept calls readability the core value of Bad North's art. The strategy runs on a dynamic simulation the player never sees directly. — [Nintendo UK interview](https://www.nintendo.co.uk/News/2018/April/Interview-Taking-on-hordes-of-invading-Vikings-in-Bad-North-1368315.html) (as summarised in search results; not fetched in full)
- 80.lv described Bad North as looking like "some twisted kids picture book", with tiny, cute units in a small play space. — [80.lv](https://80.lv/articles/bad-north-cure-minimalistic-rts-with-vikings/)
- Stålberg has shown a Unity lighting experiment using signed distance fields, 3D textures and depth-map shadows, which he described as the first time he managed to "have the light bounce". The article does not say which game it was for. — [80.lv](https://80.lv/articles/a-custom-lighting-solution-set-up-in-unity)
- A related cozy builder (compared to Townscaper and Tiny Glade), lit by ex-Frostbite/DICE engineer Björn Ottosson, uses GT-VBAO-based screen-space AO and GI. Ottosson: "it still amazes me how much of a difference ambient occlusion makes." No cost figures were given. — [80.lv](https://80.lv/articles/screen-space-ambient-occlusion-test-for-upcoming-cozy-city-builder)

**Dorfromantik (hex diorama)**
- A single main sun is used, mostly unchanged except for lifting shadow darkness, plus subtle biome-dependent fog. Lighting is treated as "a color decision", with palettes handcrafted "almost as if we were painting an image." Night mode is just swapped colour sets, treated as another biome. — [80.lv Dorfromantik interview](https://80.lv/articles/how-dorfromantik-expands-its-cozy-world-through-minimalist-design)
- Models carry vertex colours in up to five channels used as colour masks over greyscale albedo. Each biome has handpicked colour sets, so buildings adapt without unique textures. Custom Shader Graph shaders; outline textures come from Blender, Substance Painter and fresnel masking; AO maps are also produced. — [80.lv](https://80.lv/articles/how-dorfromantik-expands-its-cozy-world-through-minimalist-design)
- Palettes are checked in greyscale: "readability comes from value, atmosphere from hue and saturation". Colours per asset are limited to avoid "too much visual noise". Silhouettes must read from the slightly top-down game camera, which is the primary benchmark. — [80.lv](https://80.lv/articles/how-dorfromantik-expands-its-cozy-world-through-minimalist-design)
- Mood boards drew on landscape paintings and photography. The team wanted a painted, tactile, board-game feel. Built in Unity with Blender and Affinity. — [Game Developer, Road to IGF](https://www.gamedeveloper.com/disciplines/sparking-joy-through-tile-placement-in-idyllic-village-builder-i-dorfromantik-i-)
- No source found confirms a tilt-shift or depth-of-field effect in Dorfromantik. — [80.lv](https://80.lv/articles/how-dorfromantik-expands-its-cozy-world-through-minimalist-design) (does not mention DOF, water or wind)

**Islanders / Islanders: New Shores (Grizzly Games)**
- Reviewers consistently describe a "minimalist, low-poly visual aesthetic" with a "soothing pastel palette". Some say the look made them place buildings where they looked nice, even at a cost to score. — [Into Indie Games review](https://intoindiegames.com/reviews/islanders-review/); [PC Gamer](https://www.pcgamer.com/islanders-is-a-minimal-chilled-city-builder-out-next-month/)
- New Shores (2025) keeps the low-poly minimalist style and adds a photo mode with filters. A common criticism is that it has only seven biomes. — [Boss Rush review](https://bossrush.net/2025/08/31/game-review-islanders-new-shores-a-compelling-sequel-to-the-hit-casual-city-builder/)

**Civilization VI / VII (tabletop / readable realism)**
- Civ VI's style was meant not to be "cartoony" but to "evoke the Age of Exploration and old cartography maps, while being vibrant and bright". The map was treated as "its own character". Fog of war was redrawn in a hand-drawn cartographic style. — [Twinfinite](https://twinfinite.net/2016/07/civilization-vi-devs-explain-the-games-art-style/); [Wccftech](https://wccftech.com/civilization-vi-interview-with-sarah-darney-and-brian-busatti/)
- Art director Brian Busatti: "Typically in a Civ game you want to see the world as a whole... make sure that things are readable from that distance," with "an emphasis on shape and form" and "different silhouettes to things". — [Game Developer](https://www.gamedeveloper.com/art/making-i-civilization-vi-i-both-playable-and-beautiful)
- Civ VII art director Jason Johnson aims for "readable realism", inspired by "museum dioramas" and board games, with the goal of "the best looking tabletop game on the planet". Warhammer-playing environment artists contributed. — [TechRadar](https://techradar.com/gaming/consoles-pc/civilization-7-interview-preview-gamescom-art-direction)

**Northgard (Shiro Games)**
- Reviewers call it a cartoon look with a colourful map, like a remix of early Settlers games. — [PC Gamer review](https://pcgamer.com/northgard-review); [TechRaptor](https://techraptor.net/gaming/previews/northgard-preview-viking-smoothie)
- Shiro Games (translated from Italian): in an RTS "visibility is the most important thing". Every element should have a purpose, and assets not central to gameplay should be handled discreetly. — [Tom's Hardware Italia interview](https://www.tomshw.it/videogioco/intervista-a-shiro-games)

**Recent (2024-2026) indies**
- Tiny Glade (Pounce Light, 2024) moved to ray-traced global illumination and removed the limit on light count. It is a diorama builder, not hex. — [80.lv](https://80.lv/articles/tiny-glade-to-feature-movable-clutter-unlimited-lighting-sources/)
- 2025 Steam hex strategy titles found: Rogue Hex (Very Positive), Hexateria, Hexbotica, Hexamonia (stylized medieval, Early Access), and WeeWars ("charming low-poly hex tiles", wishlist stage). No source praises any of them specifically for visuals. — [Steam: Rogue Hex discord listing](https://discord.com/game/rogue-hex-1428223160594989148); [Steambase Hexateria](https://steambase.io/games/hexateria/info); [Steam app 3370740 Hexbotica](https://store.steampowered.com/app/3370740)
- A July 2026 three.js + TypeScript "Civ-like" hex map shows animated water and coastal waves, curved coastlines, organic land-type transitions, procedural tree placement and simple custom grass shaders. It confirms the look is achievable in three.js, but the post has no implementation details. — [three.js forum](https://discourse.threejs.org/t/civ-like-3d-hexagonal-terrain-map-early-stage/92890)

### Inferences
- Candidate looks for the owner (4-6 options):
  1. **"Polytopia Bright Low-Poly"**: flat-shaded faceted geometry, saturated contrasting biomes, big chunky units, no post FX. This is the cheapest option and the most phone-readable.
  2. **"Toy Town Pastel"** (Townscaper / Bad North): smooth pastel vertex colour, strong soft AO in creases, no outlines, crisp anti-aliasing, merged meshes.
  3. **"Hex Diorama"** (Dorfromantik): hex tiles with bevels and earthen cliff skirts, an island floating over a gradient background, one sun with lifted shadows, biome fog, curated per-biome palettes, fresnel/rim edges instead of ink outlines.
  4. **"Tabletop Miniatures"** (Civ VI/VII): board-game base plates, slightly realistic materials, painted miniatures, parchment-style fog of war and cartographic map edges.
  5. **"Minimal Pastel Island"** (Islanders): very few colours, soft long shadows, gradient sky and fog, minimal props.
  6. Optionally **"Settlers Cartoon"** (Northgard): saturated, cartoon-proportioned units. This leans on hand-painted textures, so it is harder to do procedurally.
- Frontier Realms already has toon ramp, ink hulls and Kuwahara. Looks 2, 3 and 5 suggest dropping ink outlines in favour of AO plus rim light. Look 1 suggests dropping most post-processing.

### Gaps
- No primary source found for Townscaper's or Bad North's exact AO and lighting implementation. The common claim of "baked AO in vertex colour plus soft shadows" is unverified here.
- No developer source for Polytopia's shading technique or Islanders' lighting.
- Kingdom Two Crowns was not researched. It is pixel art and hand-authored, so it is likely out of scope for procedural geometry. This is from general knowledge, unsourced.
- Hexplore was not found under that name.
- No 2024-2026 hex indie with explicit press praise for visuals was found.

## Techniques: tilt-shift, AO, sky/fog, beveled tiles with skirts, vertex colour, wind sway, stylized water, soft shadows, palette, rim light, outlines

### Takeaway
Most of the diorama feel comes from cheap techniques: curated palettes checked for value, vertex-colour variation, lifted soft shadows, fog/gradient background, and a cheap tilt-shift blur. Expensive screen-space AO or depth-based water foam can be faked (baked vertex AO, height-based shore stripes) and still run well on phones.

### Cited Findings
- **Tilt-shift**: three.js ships HorizontalTiltShiftShader and VerticalTiltShiftShader, a "simple fake tilt-shift effect, modulating two pass Gaussian blur by vertical position" (9 samples per pass, `r` sets the focus line, `h`/`v` = 1/width, 1/height). — [three.js docs](https://threejs.org/docs/pages/module-HorizontalTiltShiftShader.html); [VerticalTiltShiftShader](https://threejs.org/docs/pages/module-VerticalTiltShiftShader.html)
- Non-module `examples/js/shaders/VerticalTiltShiftShader.js` builds exist (usable via script tag in CDN-era three.js). — [unpkg copy](https://app.unpkg.com/bytev-charts@1.0.8/files/lib/plugin/three.js/examples/js/shaders/VerticalTiltShiftShader.js)
- pmndrs `postprocessing` has a TiltShiftEffect. — [pmndrs docs](https://pmndrs.github.io/postprocessing/public/docs/class/src/effects/TiltShiftEffect.js~TiltShiftEffect.html)
- A three.js forum thread suggests starting from the depth-of-field example for a true depth-based tilt-shift. — [three.js forum](https://discourse.threejs.org/t/how-to-have-a-tilt-shift-effect-on-a-3d-scene/40606)
- **Ambient occlusion**: Dorfromantik produces baked AO maps. — [80.lv](https://80.lv/articles/how-dorfromantik-expands-its-cozy-world-through-minimalist-design)
- Ottosson's cozy builder uses screen-space GT-VBAO and says AO makes a huge difference. — [80.lv](https://80.lv/articles/screen-space-ambient-occlusion-test-for-upcoming-cozy-city-builder)
- Fake per-vertex AO computed from neighbouring geometry is a known cheap technique. — [Surface Nets Vertex AO blog](https://jedjoud10.github.io/blog/surface-nets-ao)
- Vertex colour can carry AO data and cut texture count in midcore mobile games. — [Azur Games blog](https://azurgames.com/blog/leveraging-vertex-color-to-dramatically-reduce-texture-count-in-midcore-games)
- **Fog / lighting as colour**: Dorfromantik uses one sun, lifted shadows and subtle biome fog. Lighting is "a color decision". — [80.lv](https://80.lv/articles/how-dorfromantik-expands-its-cozy-world-through-minimalist-design)
- **Vertex colour masks**: Dorfromantik uses up to 5 vertex-colour channels as masks over greyscale albedo, with per-biome palettes. — [80.lv](https://80.lv/articles/how-dorfromantik-expands-its-cozy-world-through-minimalist-design)
- **Stylized water**: the Codrops R3F tutorial dropped depth-texture foam because it was "computationally expensive" and "doesn't work well with transparent materials".
  - Instead it paints a white foam stripe at water height on every object touching the water, synced to the same sine wave and shaped with `smoothstep` (credited to Bruno Simon / Coastal World).
  - Colour gradients are driven by world-space Y: wet sand darkens near the waterline, and grass fades in at higher elevations.
  - Snoise bands form the wave lines and a stepped second noise layer makes foam spots.
  - Wave displacement runs in the vertex shader, and procedural noise replaces textures.
  — [Codrops 2025](https://tympanus.net/codrops/2025/03/04/creating-stylized-water-effects-with-react-three-fiber/)
- A depth-buffer toon-water tutorial (PlayCanvas, portable to three.js) exists. — [Tuts+](https://code.tutsplus.com/creating-toon-water-for-the-web-part-1--cms-30447t)
- One lesson argues depth-aware foam is "a huge believability gain for little cost". This conflicts with the Codrops author's performance finding. — [MasterAllArts](https://masterallarts.pages.dev/learn/threejs-from-zero/s12-06-stylized-water-foam/)
- **Hex terrain references in three.js**:
  - crempp/threejs-hex-map has water, hills, mountains, rivers, coasts and trees, with one texture atlas each for terrain, river and coast tiles. — [GitHub](https://www.github.com/crempp/threejs-hex-map)
  - hex-world has foam boundaries where liquid types meet and chunked rendering. — [GitHub](https://github.com/loyalj/hex-world)
  - Catlike Coding's Hex Map series is a canonical tutorial for hex terrain (elevation terraces, cliffs, water, shores). — [Catlike Coding](https://catlikecoding.com/unity/tutorials/hex-map/part-8/)
- **Draw calls**: Bad North merges each island into one mesh to cut draw calls. — [Game Developer](https://www.gamedeveloper.com/game-platforms/how-townscaper-works-a-story-four-games-in-the-making)
- **Outlines vs none**: Townscaper prioritises crisp anti-aliased silhouettes. Dorfromantik uses fresnel-masked outline textures rather than geometry ink hulls. — [Game Developer](https://www.gamedeveloper.com/game-platforms/how-townscaper-works-a-story-four-games-in-the-making); [80.lv](https://80.lv/articles/how-dorfromantik-expands-its-cozy-world-through-minimalist-design)

### Inferences
- For r128 via CDN, the two tilt-shift passes, plus a cheap gradient-sky background and `THREE.Fog`, cost 2 extra fullscreen passes. That is likely affordable at reduced pixel ratio, and cheaper than the current Kuwahara pass, which samples many more pixels.
- Beveled hex prisms with darker earth "skirts" (side faces coloured by a world-Y gradient, as in the Codrops water tutorial) plus per-vertex colour jitter and baked vertex AO (darken bottom vertices and tile-junction vertices) give much of the Dorfromantik and Townscaper feel for no runtime cost.
- Height-band shore foam (the Codrops trick) works without a depth texture, which suits WebGL1 and mid-range phones.
- Wind-sway vegetation: a vertex-shader sine offset weighted by height. No source fetched specifically; standard technique (unsourced).

### Gaps
- No developer source found on wind-sway, rim lighting or gradient-sky specifics in the named games.
- No measured mobile frame costs found for tilt-shift, SSAO or foam in WebGL.
- No source confirms tilt-shift in Dorfromantik, Townscaper or Islanders. The miniature effect in those games may come from camera FOV, fog and lighting rather than blur.

## Which looks read best on a small phone screen at strategy-game zoom?

### Takeaway
High value contrast between terrain classes, big chunky silhouettes, and few colours per asset are what the developers credit for readability. That favours the Polytopia-style bright low-poly and Dorfromantik-style value-checked palettes. Heavy blur, fog, painterly filtering or pastel-on-pastel looks risk blurring ownership colours and unit identity on a phone.

### Cited Findings
- Polytopia, a phone-first 4X, credits higher contrast between terrain, resources and units for its readability. — [GamingonPhone](https://gamingonphone.com/interviews/midjiwan-interview-delves-into-the-battle-of-polytopias-early-days-concept-stage-monetization-strategies)
- Even Polytopia's biome terrain (farmland vs forest) can be unclear on first sight. — [Save or Quit](https://saveorquit.com/?p=67480)
- Dorfromantik: readability comes from value (checked in greyscale), and silhouettes are validated from the in-game camera angle. — [80.lv](https://80.lv/articles/how-dorfromantik-expands-its-cozy-world-through-minimalist-design)
- Civ VI: readable at whole-map distance through shape, form and distinct silhouettes. — [Game Developer](https://www.gamedeveloper.com/art/making-i-civilization-vi-i-both-playable-and-beautiful)
- Townscaper: zoomed-out views get cluttered and need anti-aliasing work to stay crisp. — [Game Developer](https://www.gamedeveloper.com/game-platforms/how-townscaper-works-a-story-four-games-in-the-making)
- Bad North: forests visually mark impassable terrain, and readability is the core value. — [Game Developer](https://www.gamedeveloper.com/game-platforms/how-townscaper-works-a-story-four-games-in-the-making)
- Northgard: "visibility is the most important thing"; non-gameplay assets stay discreet. — [Tom's Hardware IT](https://www.tomshw.it/videogioco/intervista-a-shiro-games)

### Inferences
- On phones, ownership colours should be carried by large saturated surfaces: banners, base discs or tile borders. The terrain should stay lower-saturation and mid-value so faction colours pop. This applies to whichever look is chosen.
- Tilt-shift should be subtle or off at strategic zoom, so it never blurs units at screen edges. It works best as a "cinematic" feel when zoomed in.
- Ranking for phone readability: (1) Bright Low-Poly, (2) Hex Diorama with value-checked palette, (3) Tabletop Miniatures, (4) Toy Town Pastel and Minimal Pastel, where low contrast can hurt.

### Gaps
- No user studies or published mobile readability tests for these specific styles were found. The ranking is inference from developer statements.
