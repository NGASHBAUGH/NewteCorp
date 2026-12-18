# Three.js mobile graphics feasibility for Frontier Realms (as of Dec 2026)

Context: Frontier Realms currently uses three.js r128 as a global `<script>` from cdnjs, has no build step, renders on demand, uses MeshToonMaterial, InstancedMesh and a 1024 PCF shadow map on phones, a custom full-screen pass (Kuwahara + depth-Laplacian ink + grade + vignette), and caps pixel ratio at 1.6.

## Q1. Should the game upgrade from r128? How to load modern three with no build step? Which breaking changes matter? Is WebGPU viable on phones?

### Takeaway
Upgrade to a current WebGLRenderer release (r186/r187 in late 2026), loaded through an import map from jsDelivr. Stay on WebGLRenderer, not WebGPURenderer. Two things make this the right call. WebGPURenderer cannot run the game's custom ShaderMaterial pass or EffectComposer/pmndrs passes without a full port to TSL. And WebGPU on phones, though now broadly available, gives no proven speed-up for a scene this small. The upgrade is a real migration: the global build is gone, colour management and lighting defaults changed, and WebGL1 support was dropped.

### Cited Findings
**Versions and dates**
- GitHub releases: r187 (30 Oct 2026, marked "Latest"), r186 (24 Sep 2026), r185 (1 Jul 2026). r187 removed code deprecated in r177. r186 added a SunLight with cascaded shadow maps and made `renderer.dispose()` async. — [three.js releases](https://www.github.com/mrdoob/three.js/releases)
- The wiki migration guide already has a "187 → 188" section, so r188 is in development or was just released. It recommends upgrading "in increments of 10" because deprecation warnings last 10 releases. — [Migration Guide](https://github.com/mrdoob/three.js/wiki/Migration-Guide)
- r183 was dated around Feb–Mar 2026. — [cinevva news](https://app.cinevva.com/tr/news/2026-03-18-threejs-r183-render-pipeline), [newreleases r183](https://newreleases.io/project/github/mrdoob/three.js/release/r183)

**Breaking changes relevant to this game (all from the Migration Guide)** — [Migration Guide](https://github.com/mrdoob/three.js/wiki/Migration-Guide)
- **Global script build:** `build/three.min.js` (UMD) was deprecated in r150 and removed in r161. `examples/js` (non-module addons) was removed in r148. Bare `three` imports in a browser need an import map (r136). So r160 is the last release that can load as a global script.
- **WebGL1:** deprecated in r152 and removed in r163. WebGLRenderer now requires WebGL2.
- **Colour management:** `ColorManagement.enabled` defaults to `true` from r152. `renderer.outputEncoding` became `outputColorSpace` and `texture.encoding` became `texture.colorSpace` (r152), with `sRGBEncoding`/`LinearEncoding` replaced by colour-space constants. Hex colours passed to `Color` are treated as sRGB and converted to linear. Inline tone mapping and colour-space conversion only apply when rendering to screen (r155). When you render into a render target, as the Kuwahara pass does, use `OutputPass` or do the sRGB conversion yourself in the final shader. The shader chunk `encodings_fragment` was renamed `colorspace_fragment` (r154).
- **Lights:** `physicallyCorrectLights` became `useLegacyLights=false` (r150). `useLegacyLights` defaults to `false` and is deprecated from r155, so physically based light units are now the default. The default `decay` for PointLight/SpotLight became 2 (r147). r188 changes ambient/hemisphere specular contribution, but only for Standard/Physical materials.
- **Geometry:** `Geometry` was moved out of core in r125 and the deprecated class was deleted in r141. r128 already uses BufferGeometry in core, so this matters only if the code still uses deprecated helpers.
- **InstancedMesh:** `frustumCulled` defaults to `true` from r151. Call `computeBoundingSphere()` after moving instances, or instanced trees and mountains may disappear at screen edges.
- **Shadows:** `PCFSoftShadowMap` was deprecated for WebGLRenderer in r182, and plain `PCFShadowMap` "is now soft".
- **Render targets / depth:** `DepthTexture` defaults to `UnsignedIntType` (r141). `WebGLMultisampleRenderTarget` was replaced by `WebGLRenderTarget({samples})` (r138). The stencil context attribute defaults to `false` (r163). EffectComposer uses HalfFloat targets by default (r153).
- **ShaderMaterial:** use `glslVersion: THREE.GLSL3` for GLSL ES 3.0 and do not write `#version` yourself (r120). `forceSinglePass` was added (r151). The `uv2` attribute was renamed (r151/r152).

**Loading modern three with no build step**
- Standard pattern: a `<script type="importmap">` maps `"three"` to `https://cdn.jsdelivr.net/npm/three@<version>/build/three.module.js` and `"three/addons/"` to `.../examples/jsm/`. App code then runs in `<script type="module">` with `import * as THREE from 'three'`. — [three.js manual: installation](https://threejs.org/manual/en/installation.html); [forum: npm-free threejs](https://discourse.threejs.org/t/npm-free-threejs/50097/2)
- The import map is required even if you only use addons, because addons import the bare `three` specifier internally. — [forum: importing addons without npm](https://discourse.threejs.org/t/importing-addons-without-npm/44471)
- Load all dependencies from the same three.js version and the same CDN, or the library may load twice. — [threejs.org manual (zh)](https://threejs.org/manual/zh/installation.html)
- A 2026 forum thread shows the pattern pinned to `three@0.182.0`. — [forum thread 89228](https://discourse.threejs.org/t/dont-know-how-to-import-three-js-in-project-three-is-not-defined/89228)

**WebGPU / WebGPURenderer / TSL on phones**
- WebGPU support: Chrome Android since 121 on Android 12+ with Qualcomm/ARM GPUs. Safari 26 on iOS/iPadOS/macOS/visionOS 26. — [web.dev (Nov 2025)](https://web.dev/blog/webgpu-supported-major-browsers)
- caniuse listed iOS Safari 26.0–26.2 as "partial support", and its listing for Chrome Android differs from web.dev's. — [caniuse webgpu](https://caniuse.com/webgpu)
- Utsubo's guide (updated 24 Sep 2026, checked against r186) gives about 87% global caniuse support (Aug 2026). Firefox on Android is still not in stable. iPhones that can't run iOS 26 get no WebGPU. — [Utsubo migration guide](https://www.utsubo.com/blog/webgpu-threejs-migration-guide)
- WebGPURenderer falls back to a WebGL2 backend if WebGPU fails to initialise. `ShaderMaterial`, `RawShaderMaterial` and `onBeforeCompile` do not work on either backend and must be ported to TSL node materials. EffectComposer and pmndrs/postprocessing do not run on it either; the replacement is `RenderPipeline`, named `PostProcessing` until r183. The official manual still calls WebGLRenderer "the recommended choice for pure WebGL 2 applications". WebGPU is "not universally faster", and there are forum reports of slower scenes. — [Utsubo](https://www.utsubo.com/blog/webgpu-threejs-migration-guide)
- One forum user found WebGPURenderer much slower when forced onto its WebGL fallback (r181) and was worried about mobile users. The thread had no visible resolution. — [forum: TSL and webgl2 vs webgpu](https://discourse.threejs.org/t/tsl-and-webgl2-vs-webgpu/87974); [forum: forceWebGL vs WebGLRenderer](https://discourse.threejs.org/t/webgpurenderer-forcewebgl-true-vs-webglrenderer/87805/2)
- Counter-example: Felix Turner's Hex Map Toy (three.js r183, WebGPURenderer + TSL) reports 60fps on desktop and mobile with 4,100+ hex cells, GTAO, tilt-shift DOF, vignette and grain. — [Hex Map WFC article](https://felixturner.github.io/hex-map-wfc/article/); [Gigazine](https://gigazine.net/gsc_news/en/20260312-hex-map-toy)

### Inferences
- **Recommended path:** go straight to a pinned current release, e.g. `three@0.187.0`, via an import map, on WebGLRenderer. Convert the game files to ES modules. The smallest change is to `import * as THREE from 'three'` once and set `window.THREE = THREE` before loading the remaining non-module scripts dynamically. Several smaller hops (r138, r150, r160) are useful when debugging regressions, because r160 still ships a global build.
- **Lighting retune:** after the upgrade, expect the toon look to shift in colour and brightness. Light intensities will need retuning (physical units, and with directional/ambient lights intensity values roughly × π compared with legacy mode). All hard-coded hex colours and the ramp texture need `colorSpace` care: set the ramp DataTexture to NoColorSpace/linear with NearestFilter. The custom final pass must output sRGB itself or be followed by OutputPass.
- **WebGPU:** usable on phones in 2026, since iPhone 12+ can run iOS 26 and mid-range Android 12+ phones have Qualcomm/ARM GPUs. But it only pays off with a full TSL rewrite of the Kuwahara/ink pass and the toon materials. For a turn-based game with fewer than ~100 draw calls, an LLM agent should not take that on now. Revisit once WebGLRenderer becomes the less-maintained path.

### Gaps
- No exact date was found for r188, or for whether it is published yet. The migration guide shows a 187→188 section, but the releases page showed r187 as latest.
- The year on the releases page entries was not shown. 2026 is inferred from the news sources.
- No source gives measured WebGPU vs WebGL frame times on specific mid-range phones.

## Q2. Cost and best practice on mobile for post-processing, AO, DOF, bloom, outlines, AA, shadows, water/wind shaders, fog

### Takeaway
On phones, every full-screen pass costs fill-rate in proportion to pixel count. Mobile advice is consistent: few passes, render expensive ones at half resolution, merge effects into one shader, and use only one real-time shadow caster. The existing single combined pass is already the right architecture. Add effects into it (tilt-shift, AO approximation) instead of chaining a composer.

### Cited Findings
- Three.js forum mobile best practices (Oct–Nov 2026): cap DPR at 2 with `Math.min(devicePixelRatio, 2)`, turn off MSAA when using post-processing, bake static lighting, keep at most one real-time shadow caster (real-time shadows were "the first thing" to slow mid-range phones), keep draw calls under ~1,000 and triangles under ~2M, use KTX2 textures at about 2K max, and avoid runtime allocations. — [forum: mobile best practices](https://discourse.threejs.org/t/what-are-your-best-practices-for-keeping-three-js-scenes-performant-on-mobile-devices/95775)
- Rendering bloom and similar passes at half resolution and upscaling is called "the single most effective" mobile optimisation. The source is a commercial blog, so treat it as unmeasured. — [Digital Strategy Force](https://digitalstrategyforce.com/journal/how-do-you-optimize-threejs-performance-for-mobile-devices/)
- UnrealBloomPass barely passed 20fps on a 2020 Intel MacBook Pro unless the canvas was shrunk. — [forum: unrealBloomPass Safari](https://discourse.threejs.org/t/unrealbloompass-poor-performance-on-macos-safari-with-intel/42606)
- Arm's mobile guidance discusses post-processing effects on mobile and cheaper alternatives. Not read in detail. — [Arm blog](https://developer.arm.com/community/arm-community-blogs/b/mobile-graphics-and-gaming-blog/posts/post-processing-effects-on-mobile-optimization-and-alternatives)
- **pmndrs/postprocessing:** `EffectPass` "automatically organizes and merges any given combination of effects" into fewer render operations, avoiding "the performance penalties of traditional pass chaining". Effects include Bloom, DepthOfField, Outline, ToneMapping, Vignette and antialiasing. The README only documents npm installation. — [postprocessing README 6.39.4](https://cdn.jsdelivr.net/npm/postprocessing@6.39.4/README.md)
- **N8AO:** requires WebGL2, recommends three r161+, and does not support WebGPU. It has 9 quality presets (8–64 AO samples). Half-res mode is typically 2–4× faster. At 1080p on an Apple M5 Max, Medium costs 0.70 ms and Ultra 2.0 ms. For mobile and low-end GPUs it recommends "Performance" mode, which is noisier and less temporally stable. Hardware MSAA doesn't work with AO, so use SMAA. It works with both the three.js EffectComposer (N8AOPass) and pmndrs (N8AOPostPass). — [N8AO GitHub](https://github.com/N8python/n8ao)
- SSAO requires rendering the scene twice; lowering the AO resolution ratio raises FPS. This is from Babylon.js, but the principle applies generally. — [Babylon forum](https://forum.babylonjs.com/t/improve-performance-for-tablet-and-laptop-using-ssao/38455)
- **Hex Map Toy pipeline (r183, WebGPU):** GTAO at half resolution with denoise, then tilt-shift DOF whose strength scales with zoom, then vignette and grain. The shadow frustum is refitted to the visible area every frame, so shadows sharpen when zoomed in. The base render is kept cheap "so GPU budget can go to AO, DOF, and color grading". — [Hex Map WFC article](https://felixturner.github.io/hex-map-wfc/article/)
- **Water in Hex Map Toy:** a four-layer Voronoi sparkle shader was too GPU-heavy and was replaced by a scrolling caustic texture with a noise mask. Coast waves are animated sine bands over a pre-baked, blurred distance-to-coast mask texture. — [Hex Map WFC article](https://felixturner.github.io/hex-map-wfc/article/)
- AA cost comparisons are discussed in a forum thread; FXAA is the cheapest. Not read in full. — [forum: AA performance](https://discourse.threejs.org/t/performance-of-different-antialiasing-techniques/56740)
- `PCFSoftShadowMap` is deprecated for WebGLRenderer in r182, and `PCFShadowMap` is now soft. r186 added SunLight with cascaded shadow maps; where it is available (likely WebGPU/TSL-oriented) was not verified. — [Migration Guide](https://github.com/mrdoob/three.js/wiki/Migration-Guide); [releases](https://www.github.com/mrdoob/three.js/releases)

### Inferences
- **Budget per effect on a mid-range phone at DPR 1.6:** these are rough estimates from the sources above, not measured.
  - Safe: one merged full-screen pass (the existing one); tilt-shift as a separable or 1-pass blur weighted by screen-y/depth inside that pass; fog (free, built into materials); vertex-shader wind on instanced trees (vertex cost only); a texture-scrolling water shader; FXAA folded into the final pass.
  - Use with care: bloom at half or quarter resolution (toon art rarely needs it); N8AO in "Performance" + halfRes, only for still frames, since rendering is on demand.
  - Avoid on phones: full-res SSAO/GTAO, bokeh DOF, SMAA plus a separate composer chain, cascaded shadows, 2048+ shadow maps, Sobel normal pass with an extra normal render (the existing depth-Laplacian ink already does this from the depth texture for free).
- **AO for a hex map:** baked per-vertex AO is effectively free at runtime. Darken hex prism side walls toward the base, and the ground around trees, mountains and units, via vertex colours or an instance attribute. Prefer it over screen-space AO on phones.
- **Shadows:** keep one 1024–2048 directional map, but fit the shadow camera to the visible map area each time the camera moves, as Hex Map Toy does. This gives sharper shadows at no extra cost. With render-on-demand, the shadow map can also be updated only when units move (`shadowMap.autoUpdate=false; needsUpdate=true`).
- **Outlines:** the current depth-Laplacian ink is already the cheap screen-space option. Inverted-hull outlines cost one extra draw per mesh (doubling draw calls, though instancing helps). They are best only for selected units and highlights.

### Gaps
- No primary-source per-millisecond costs were found for bloom, DOF, FXAA or SMAA on specific mobile GPUs (Adreno 6xx/7xx, Mali-G68/G710, Apple A14+).
- No source compares inverted hull vs Sobel outlines on mobile.
- No sources were found on wind vertex shader cost or on whether cascaded shadows (SunLight, r186) are available in WebGLRenderer.

## Q3. Making hex terrain look rich cheaply

### Takeaway
The highest-value cheap techniques are all baked at build time: merge or batch tiles into a few meshes, colour via vertex colours or a tiny palette texture, add per-vertex height noise and bevels, blend terrain colours across hex borders in vertex colours, and instance vegetation with per-instance colour/scale jitter. Then spend the remaining GPU budget on one post pass.

### Cited Findings
- Hex Map Toy uses one shared material and a few BatchedMeshes (2 per grid section, 38 in total for 19 sections). Colour comes from UVs indexing a small shared palette texture, and elevation stored in instance colour blends between a "summer" and a "winter" palette. — [Hex Map WFC article](https://felixturner.github.io/hex-map-wfc/article/)
- loyalj/hex-world: three.js hex-grid library with six terrain types, vertex-colour blending, texture splatting and procedural noise. — [hex-world](https://github.com/loyalj/hex-world)
- crempp/threejs-hex-map: hex tiles with water, hills, mountains, rivers, trees and coast using texture atlases. — [threejs-hex-map](https://www.github.com/crempp/threejs-hex-map)
- gunyakov/three-hex-map (TypeScript, Civ-like; forum post updated 19 Jul 2026): fog of war, animated water with coastal waves, procedural tree placement, simple grass shaders, curved coastlines, organic land-type transitions. — [forum post](https://discourse.threejs.org/t/civ-like-3d-hexagonal-terrain-map-early-stage/92890); [repo](https://github.com/gunyakov/three-hex-map); [demo](https://gunyakov.github.io/three-hex-map/public/index.html)
- Chmood/hexgame: procedural terrain with noise.js and biomes based on elevation and moisture. — [hexgame](https://github.com/Chmood/hexgame)
- Red Blob Games mapgen with hexagons is a reference for biome and elevation generation. — [Red Blob mapgen1 hexagons](https://www.redblobgames.com/x/2543-mapgen1-hexagons/)
- Merging static meshes or using BatchedMesh helps more than shrinking textures when draw calls are the bottleneck. Check `renderer.info.render.calls`. — [forum: mobile best practices](https://discourse.threejs.org/t/what-are-your-best-practices-for-keeping-three-js-scenes-performant-on-mobile-devices/95775)

### Inferences
- **Implementation recipe for an LLM agent:**
  1. Build one merged BufferGeometry per map chunk (e.g. 8×8 hexes) with a subdivided top face (centre + 6 or 12 ring vertices), a small bevel ring, and skirts down to the base.
  2. Write vertex colours from biome. On border vertices, average the colours of the 2–3 adjacent hexes to get soft blending.
  3. Add low-amplitude height noise to inner top vertices only, keeping edges aligned.
  4. Bake AO darkening into the side walls and into vertices near forests and mountains.
  5. Keep MeshToonMaterial with `vertexColors:true`, or move to a single custom toon ShaderMaterial. A cheap procedural detail term, such as value noise × world position at low frequency for grass/dirt mottling, is affordable in the fragment shader. Avoid full triplanar on phones; top-down planar projection is enough for a strategy camera.
  6. Instance trees, rocks and grass tufts with per-instance colour and scale jitter and a vertex wind sway that scales with height.
  7. Chunks give frustum culling; with fewer than ~1,000 hexes and a tilted top-down camera, LOD is mostly unnecessary. Use a cheaper impostor or no vegetation when zoomed far out.
- Re-merge a chunk only when a tile changes (terraforming, roads), not every turn.
- Fog of war is best done as a per-vertex or small DataTexture visibility value sampled in the terrain shader, not as extra meshes.

### Gaps
- No primary-source benchmarks were found for merged-chunk vs InstancedMesh hex rendering on phones.
- Townscaper-like three.js examples were not specifically located.
- No source found on mobile triplanar cost.

## Q4. Render-on-demand vs continuous animation, battery, frame capping, dynamic resolution

### Takeaway
Keep render-on-demand as the default. Animate water, wind and clouds only while the player is interacting, or at a capped rate, and fall back to static frames when idle. Use resolution scaling, not effect removal, as the first quality lever.

### Cited Findings
- The three.js manual has a "rendering on demand" article whose pattern renders only on control change or damping. The fetched URL returned 404 in this session, so its exact wording is not verified; the canonical path may have moved. — [threejs.org manual (404 at time of check)](https://threejs.org/manual/en/rendering-on-demand.html)
- Forum users report disabling post-processing on mobile and ask about FPS limiting in the render loop. — [forum: composer kills performance](https://discourse.threejs.org/t/composer-kills-performance/51680)
- N8AO's accumulation mode refines AO over frames only while the camera is still. This fits render-on-demand: progressively improve a still frame. — [N8AO](https://github.com/N8python/n8ao)

### Inferences
- **Suggested policy:**
  - While dragging, zooming or animating: render at 60 or 30fps with the cheaper effects tier.
  - When idle: render 1–2 refinement frames (higher quality, e.g. AO accumulation or full-res post pass), then stop. Run ambient water and wind at a capped 20–30fps only if the user enables "animated scenery", or pause after N seconds idle.
- **Frame cap:** in `requestAnimationFrame`, skip frames when `now - last < 1000/targetFps`.
- **Dynamic resolution:** measure the average frame time over ~30 frames. If it exceeds the budget, lower `renderer.setPixelRatio` in steps (1.6 → 1.3 → 1.0) or lower the post-pass render-target scale. Raise it again when there is headroom.
- Continuous animation keeps the GPU busy and phones warm, so it should not be the default for a turn-based game. No battery measurement source was found (see Gaps).

### Gaps
- No quantitative battery or thermal measurements for WebGL render-on-demand vs continuous rendering on phones were found.

## Q5. Memory/thermal limits, precision (mediump), WebGL1 vs WebGL2

### Takeaway
Modern three.js requires WebGL2, which iPhone 12+ and 2022–24 Android mid-range devices support. Precision bugs mainly hit custom shaders that read depth. Declare `highp` for float and sampler in the full-screen pass, and test the depth-Laplacian ink on Mali/Adreno and iOS.

### Cited Findings
- WebGL1 support was removed in r163, so WebGLRenderer requires WebGL2. — [Migration Guide](https://github.com/mrdoob/three.js/wiki/Migration-Guide)
- On iOS, a depth-reading water shader lost precision. One user fixed it by declaring `precision highp sampler2D;`. — [forum: depth texture issues on iOS](https://discourse.threejs.org/t/depth-texture-issues-on-ios-devices/32286)
- `mediump float`/`sampler2D` caused artifacts in the Quest 3 browser (a mobile GPU), and switching precision fixed them. — [forum: Quest 3 artifacts](https://discourse.threejs.org/t/texture-artifacts-only-in-meta-quest-3-browser/88506)
- Some mobile devices report highp support but have bugs when using it. — [forum: highp/mediump on Android](https://discourse.threejs.org/t/how-to-gracefully-handle-highp-mediump-switch-for-mobile-android-browsers/77335)
- Chrome guidance: mediump is usually good enough and helps mobile compatibility, for values that don't need highp. — [Chrome dev blog](https://developer.chrome.com/blog/use-mediump-precision-in-webgl-when-possible)
- Background on precision issues. — [WebGLFundamentals](https://webglfundamentals.org/webgl/lessons/webgl-precision-issues.html)
- WebGL1 depth textures are limited to 16/24-bit; WebGL2 allows FloatType depth. — [three.js issue 17865](https://github.com/mrdoob/three.js/issues/17865)
- Avoid runtime allocations (GC hitches), dispose loaders and textures, and keep textures around 2K max in KTX2. — [forum: mobile best practices](https://discourse.threejs.org/t/what-are-your-best-practices-for-keeping-three-js-scenes-performant-on-mobile-devices/95775)

### Inferences
- With r163+, a WebGL1 fallback is impossible. Show a "your browser is too old" message if `canvas.getContext('webgl2')` fails. The affected population of iPhone 12+ and 2022+ Android devices is negligible.
- In the full-screen pass:
  - Use `DepthTexture` with `UnsignedIntType` (the default) or `FloatType` on WebGL2.
  - Linearise depth in highp.
  - Scale the Laplacian threshold by view distance to avoid ink "acne" at far range on mediump-limited GPUs.
- **Memory:** at DPR 1.6 on a 1080×2400 phone the render target is about 1728×3840. Colour (RGBA8) plus depth (32-bit) is roughly 2 × 26.5MB, about 53MB. Any extra full-res target (half-float bloom/AO) adds 26–53MB more. Half-res targets are a quarter of that. This is arithmetic, not a sourced measurement.

### Gaps
- No authoritative per-device memory limits for mobile Safari/Chrome WebGL contexts were found.
- No current (2026) WebGL2 support percentage was fetched; caniuse would provide it.
- No sources were found on thermal throttling curves for WebGL on phones.

## Q6. Open-source examples to learn from

### Takeaway
The best current reference is Felix Turner's Hex Map Toy (MIT, r183 WebGPU/TSL, 2026), with a detailed write-up. WebGL-era hex references include hex-world, threejs-hex-map and gunyakov/three-hex-map.

### Cited Findings
- **Hex Map Toy / hex-map-wfc** (Felix Turner, MIT, ~Mar 2026): [repo](https://github.com/felixturner/hex-map-wfc), [demo](https://felixturner.github.io/hex-map-wfc/), [article](https://felixturner.github.io/hex-map-wfc/article/). Uses WFC generation, BatchedMesh, palette texture, GTAO, tilt-shift, fitted shadows and coast-wave masks. 60fps on mobile, per the author. — [Gigazine](https://gigazine.net/gsc_news/en/20260312-hex-map-toy)
- **gunyakov/three-hex-map**: Civ-like, fog of war, water waves, grass shaders. — [forum](https://discourse.threejs.org/t/civ-like-3d-hexagonal-terrain-map-early-stage/92890)
- **loyalj/hex-world**: vertex-colour blending and splatting. — [GitHub](https://github.com/loyalj/hex-world)
- **crempp/threejs-hex-map**: texture atlases, rivers, coast. — [GitHub](https://www.github.com/crempp/threejs-hex-map)
- **Chmood/hexgame**: noise biomes. — [GitHub](https://github.com/Chmood/hexgame)
- **breeze4/von-grid**: hex grid toolkit for three.js (older). — [GitHub](https://github.com/breeze4/von-grid)
- **Makio64/advanced-threejs-tsl-webgpu-rendering**: TSL/WebGPU rendering techniques. — [GitHub](https://github.com/Makio64/advanced-threejs-tsl-webgpu-rendering)

### Inferences
- Hex Map Toy's techniques port to WebGLRenderer: palette texture, instance-colour elevation blend, coast-distance mask texture for waves, shadow frustum fitting, half-res AO, and tilt-shift scaled by zoom. Only the TSL syntax and the GTAO node would need GLSL equivalents, e.g. N8AO or a custom half-res pass.

### Gaps
- Repos other than Hex Map Toy were not opened to verify their current three.js versions, licences or maintenance status.
- No Townscaper-like three.js showcase was located in this pass.
