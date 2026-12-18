# Age of Empires IV: unit art direction and readability, and what transfers to Frontier Realms (mobile hex 4X, procedural units)

Labels used throughout:
- **[DEV]**: a developer statement, from an official post or an interview quote.
- **[FAN]**: community or forum opinion.
- **[PRESS]**: a journalist's paraphrase.
- **[INFERENCE]**: my own reasoning, not sourced.

Research cut-off: December 2026. The sources are few and thin. No GDC talk, ArtStation breakdown or 80.lv article by Relic on AoE4 unit art turned up, so many specific questions below are listed as gaps.

## 1. What Relic / World's Edge said about AoE4's art direction

### Takeaway
Art director Zach Schläppi described a style built on four ideas:
- It is a "celebratory", clean and historical look.
- Readability and playability are the top visual priority.
- Units get less fine detail and buildings get painterly detail.
- Colour palettes come from the earlier Age games and carry into the team colours.

I could find no source for the phrase "living painting". Do not attribute it to Relic.

### Cited Findings
- [DEV] Schläppi (credited as art director) said the approach was "taking the best elements of the previous Age of Empires games" and that "We had to really give it a little more sophistication and more depth in terms of colour" — [MobileSyrup interview, Apr 2021](https://mobilesyrup.com/2021/04/10/age-of-empires-iv-relic-developer-interview/)
- [DEV] Schläppi on readability: "We wanted to open it up so that it was easier to read the battlefield", and "It helps clean itself up and makes it very clear, readable" — [MobileSyrup](https://mobilesyrup.com/2021/04/10/age-of-empires-iv-relic-developer-interview/)
- [DEV] **Units and buildings get different levels of detail.** Schläppi: "we reduced the amount of detail for small items like soldiers and units", "We also allow for painterly type detail for the buildings", and "we use painterly texture so that it's still readable and consistent on lower-end 1080p monitors" — [MobileSyrup](https://mobilesyrup.com/2021/04/10/age-of-empires-iv-relic-developer-interview/)
- [DEV] Palette and team colour: "taking those colours, those palettes and applying them to the team colors" — [MobileSyrup](https://mobilesyrup.com/2021/04/10/age-of-empires-iv-relic-developer-interview/). Press coverage reports that Schläppi described "direct color pulls from Age of Empires 2" used as "the accent color anchor" — [Windows Central](https://windowscentral.com/age-empires-4-preview-event-interview). That quote comes from search-result text only; the article body could not be retrieved to verify it.
- [DEV] Tone: "it's still historical, but it's not old and rundown", "maintaining the celebratory view of history the franchise is known for" — [MobileSyrup](https://mobilesyrup.com/2021/04/10/age-of-empires-iv-relic-developer-interview/)
- [DEV] Schläppi (titled creative director in that report): "Readability and playability are top on our list in terms of the visual direction". The team helps "players recognise units much more quickly, like enlarging the weapons". Units are separated from the environment through colour. The team aims for "a consistent footprint between each civilisation" for buildings of the same function — [GamePressure, reporting a Q&A also covered by PCGamesN](https://www.gamepressure.com/newsroom/age-of-empires-4-takes-flak-for-visuals-devs-respond/z13167)
- [DEV] Adam Isgreen (World's Edge creative director) said Ensemble's original aim was a "bright and inviting world", which he used to defend AoE4's saturation — [GamePressure](https://www.gamepressure.com/newsroom/age-of-empires-4-takes-flak-for-visuals-devs-respond/z13167)
- [DEV] Game director Quinn Duffy on history in gameplay: "turning it into some element of gameplay that can be kind of abstracted and understood by players" — [MobileSyrup](https://mobilesyrup.com/2021/04/10/age-of-empires-iv-relic-developer-interview/)
- [FAN, second-hand] A June 2021 forum post says the developers tuned unit colours and texture frequency for "maximum conveyablity" and made units more saturated than their surroundings. The poster also says reviewers were consulted on readability — [AoE forums, "REVERT the Unit Saturation/Brightness"](https://forums.ageofempires.com/t/revert-the-unit-saturation-brightness/134192). This is not a primary developer source.

### Inferences
- [INFERENCE] The core principle is **detail budgeting**. Units are simplified, saturated and carry big signals. Buildings and terrain carry the texture and painterly detail. Unit colour separates units from the ground.
- [INFERENCE] "Timeless or celebratory history" here means clean, well-kept and bright gear, not grimy realism. That suits a stylised procedural look with vertex colours and ink outlines.

### Gaps
- No source found for "living painting", and no GDC, ArtStation or 80.lv talk by Relic on unit art.
- Sperasoft, the outsourcer, has ArtStation pages for its Sultans Ascend Byzantine and Japanese units ([Byzantine units](https://sperasoft.artstation.com/projects/9EoBrL)), but the page returned 403, so its workflow details are unread.

## 2. Unit scale, silhouettes, exaggerated weapons, team colour, civ identity, age progression

### Takeaway
The only confirmed developer techniques are these:
- enlarged weapons for fast recognition
- units more saturated than the environment
- reduced detail on units
- team colours drawn from the series palette
- consistent building footprints across civs

Scale (units large relative to buildings) is clearly deliberate in practice, but I found no developer number for it. Team colour covers a large share of each unit, and that coverage is the most criticised readability choice.

### Cited Findings
- [DEV] Enlarged weapons serve recognition: "like enlarging the weapons" — [GamePressure](https://www.gamepressure.com/newsroom/age-of-empires-4-takes-flak-for-visuals-devs-respond/z13167)
- [FAN] Several threads say units are oversized next to buildings. One poster cites the official companion book as showing the scale is by design, without quoting it — [AoE forums, scale threads](https://forums.ageofempires.com/t/seriously-the-size-of-the-aoe4-house-is-too-weird/191808?page=2). Defenders say bigger units help identification when zoomed out, since "identifying units usually becomes an issue before identifying buildings" (paraphrase) — same source.
- [FAN] Players say production buildings such as the Barracks were shrunk before release after competitive-player input, without rescaling the art — [AoE forums, "Reverse the unit scaling decision"](https://forums.ageofempires.com/t/reverse-the-unit-scaling-decision/221467). This is unverified, and no patch note was found.
- [FAN] One user argues that making weapons bigger does not by itself make units visible, because distinct silhouettes matter more and weapons are only part of the silhouette — [AoE forums, "Graphics overhaul"](https://forums.ageofempires.com/t/graphics-overhaul/258419)
- [FAN] Age progression: players note visual changes on upgrade, the Knight being the most visible. Others complain that many upgrades only add "Elite" or "Hardened" to the name with little visual change — [AoE forums, "It feels really boring... when upgrading military"](https://forums.ageofempires.com/t/it-feels-really-boring-and-unimpressive-when-upgrading-military/173222). A separate bug report says the German skirmisher's look does not change at Imperial — [AoE forums](https://forums.ageofempires.com/t/german-skirmishers-appearance-doesnt-change-after-upgrade-to-imperial-level/121713.md)
- [DEV, AoE2 DE, comparison point] Official notes say every elite unique unit in AoE2 DE got a distinct visual from its non-elite version — [ageofempires.com sneak peek](https://ageofempires.com/news/a-sneak-peek-at-new-content-coming-to-age-of-empires-ii-definitive-edition)
- [DEV] Dynasties of the East (released Nov 4, 2025) added four variant civilizations (Golden Horde, Macedonian Dynasty, Sengoku Daimyo, Tughlaq Dynasty), each "with unique units" — [ageofempires.com DotE page](https://www.ageofempires.com/games/age-of-empires-iv/dynasties-of-the-east/); [pre-order announcement](https://www.ageofempires.com/news/pre-order-dynasties-of-the-east-and-age-of-empires-iv-coming-to-playstation/). No art-specific developer commentary was found.

### Inferences
- [INFERENCE] AoE4's per-civ identity follows a "shared role, different gear" pattern. Buildings of the same function keep the same footprint across civs, and by analogy units of the same role keep a similar silhouette class, with differences carried by headgear, shields and palette. The developers stated this only for building footprints. Applying it to units is my extrapolation.
- [INFERENCE] The upgrade complaints suggest players notice and value visible tier changes. Where those changes are missing, players read it as unimpressive.

### Gaps
- No official unit-to-building scale factor, polycount, LOD count or texture-resolution figure was found.
- No official statement on how the team-colour mask is authored. The generic RTS technique of a mask in the diffuse alpha ([Polycount discussion](https://polycount.com/discussion/comment/2777781)) is general practice and not confirmed for AoE4.
- No developer statement found on per-age visual progression rules in AoE4.
- Whether the textures are hand-painted or PBR is unconfirmed. The developers say "painterly texture", mainly about buildings. Players described Season Five (2023) lighting adding ambient occlusion and making metals look "more like metal than plastic", which suggests physically based materials ([AoE forums, S5 graphics](https://forums.ageofempires.com/t/new-graphics-for-aoe4-s5-are-insane/230133)), but these are user observations only.

## 3. Community and press critique of readability, and how patches responded

### Takeaway
The main criticisms are:
- Team colour dominates units, so same-player units blur together.
- Team-coloured areas are flat and untextured.
- Some player colours are too similar to each other (yellow, brown and orange; green and yellow).
- Units look cartoony and oversized.

Patches dealt with camera zoom, projectiles, health bars, the colour picker and new colours. I found no patch that reduced team-colour coverage.

### Cited Findings
- [FAN] Sept 2021 thread, cross-posted from Reddit: "too much player color and less of unit specific color/design". It compares AoE2's easy-to-tell-apart militia line and says it "becomes difficult to distinguish one unit from another of same player". Replies say "player color should be a highlight, not the dominant color" (paraphrase) and ask for texture — [AoE forums](https://forums.ageofempires.com/t/the-units-in-aoe4-have-too-much-player-color-and-less-of-unit-specific-color-design/173295)
- [FAN] Team colour covers a larger share of each unit than before, and team-coloured parts have no texture — [AoE forums, REVERT saturation](https://forums.ageofempires.com/t/revert-the-unit-saturation-brightness/134192)
- [FAN] Some colour pairs are hard to tell apart: yellow, brown and orange, and green and yellow. Players also report red-green colour-weakness issues — [Units are Difficult to Distinguish](https://forums.ageofempires.com/t/units-are-difficult-to-distinguish/64796?page=3); [Red-Green Color Weakness](https://forums.ageofempires.com/t/red-green-color-weakness/184221)
- [FAN] Specific unit pairs are confused, for example the Cho-Ko-Nu and the Chinese crossbowman — [AoE forums](https://forums.ageofempires.com/t/it-is-difficult-to-distinguish-cho-ko-nu-from-chinese-crossbow/175787)
- [FAN, counterpoint] High saturation is blamed for the "cartoony" feel — [AoE forums](https://forums.ageofempires.com/t/the-units-in-aoe4-have-too-much-player-color-and-less-of-unit-specific-color-design/173295)
- [DEV] The Season Two update (July 12, 2022) said: "Zooming out further caused issues with unit selection and readability, while not offering much benefit". The panoramic camera became an option. Trebuchet and cannon arcs were lowered "to make them easier to read". Projectiles were slowed "so the projectiles can be seen with the human eye". A player colour picker was added, which needs the "Unique" colour option to take effect — [ageofempires.com Update 17718](https://www.ageofempires.com/news/age-of-empires-iv-update-17718/)
- [DEV] Unit health bars stay at 90% opacity even when damaged, as part of an "on-going effort to improve the visibility of unit selections" (patch 5.1.148, per search-result summary) — [ageofempires.com patch 10.1.48](https://www.ageofempires.com/news/age-of-empires-iv-patch-10-1-48/). This was not fetched directly, so verify the patch number.
- [DEV] Patch 16.1 added two player colours, magenta and dark green (per search summary) — [ageofempires.com Update 16.1.9737](https://www.ageofempires.com/news/age-of-empires-iv-update-16-1-9737-and-yue-feis-legacy-dlc-release-preview/)
- [FAN] Players say the panoramic zoom makes units too hard to tell apart — [forum search results](https://forums.ageofempires.com/t/time-to-re-consider-zoom-restriction/279857)

### Inferences
- [INFERENCE] Relic treated readability as a camera, distance and feedback problem (zoom limits, health bars, slower projectiles) and kept the unit colour scheme. That suggests large team-colour areas were a deliberate competitive-clarity trade-off, bought at the cost of telling unit types apart within one army.
- [INFERENCE] Two questions need separate answers: whose unit is this (team colour) and what unit is this (silhouette plus a role-specific accent colour). AoE4 is strong on the first and criticised on the second.

### Gaps
- No official response specifically to the "too much player colour" critique was found.
- No full accessibility or colour-blind patch history was compiled.

## 4. Transferable rules for Frontier Realms' procedural unit generator (all [INFERENCE])

These are my own rules for a phone screen at hex zoom (a unit is roughly 30–60 px tall). They borrow principles, not AoE4 designs. The numbers are starting points to playtest, not industry standards.

1. **Detail budget.** Units get few, large features. Drop any primitive that is smaller than about 3–4 px at default zoom, or merge it into a bigger shape. Put the fine detail into terrain and buildings instead. This follows Schläppi's "reduced the amount of detail" on units versus "painterly" buildings.
2. **Heroic scale.** Render units well above realistic scale against cities and improvements, for example a unit at about 50–70% of hex height. Keep one consistent unit-to-building ratio across the game so it reads as intentional. This follows AoE4's deliberate unit scale.
3. **Exaggerated class signifiers.** Each class gets one oversized signature element, scaled 1.3–1.8× realistic:
   - a long spear for the hoplite and spearman
   - a tall bow for the archer
   - a big oval shield for the legionary
   - a crest or tall hat for the immortal
   - a wheel and car mass for the chariot
   - a sling arm for the catapult
   - a staff or satchel for the healer
   - tools for the worker
   - a bundle or flag for the settler

   The Unit Workshop's size sliders should clamp so the signature can never shrink below this. This follows "enlarging the weapons".
4. **Silhouette test in CI or the editor.** Render each unit class as a flat black silhouette at target pixel size. Two automated checks:
   - (a) Every pair of classes must differ by at least about 15–20% in silhouette (IoU < 0.8).
   - (b) Workshop customisation must not push a unit's silhouette closer to another class than to its own default.
5. **Team colour as a large but bounded region.** Team colour should cover about 20–35% of a unit's visible pixels, enough to read ownership at a glance. Put it on large, camera-facing surfaces such as the shield face, tunic or cloak, and crest or plume. Keep weapons, skin and metal neutral, so a role accent colour can always show. Both halves come from AoE4: its big team-colour areas worked for ownership, and their dominance was criticised.
6. **Team colour slots are fixed per unit, and the Workshop cannot remove them.** Players may choose which pieces carry the team colour and its shade, but the minimum coverage (rule 5) is enforced. Ownership readability is a gameplay contract, not a cosmetic.
7. **Value separation from terrain.** Unit colours should be more saturated, or offset in value, against each biome's ground. Check this automatically by measuring the luminance contrast between the unit's mean colour and the hex terrain colour. The ink outline is the safety net and should stay at a fixed pixel width regardless of zoom. This follows "units more saturated than the environment" and readability through colour separation.
8. **Player palette design.** Pick player colours for maximal hue and value separation, avoiding pairs like yellow and orange and brown, or green and yellow. Offer a colour-blind-safe set and a "unique vs team colours" mode. This follows AoE4 forum complaints and the colours AoE4 added later.
9. **Shared role, civ-specific gear.** Units of the same role share a body plan and footprint across civs (spearman, hoplite and immortal are all "spear infantry"). Civ identity comes from headgear, shield shape, trim and secondary palette, for example Roman red and bronze, Greek bronze and blue, Egyptian linen and gold, Persian patterned cloth. This follows the "consistent footprint" across civs; the Frontier Realms palettes are original suggestions.
10. **Visible progression.** Veterancy and age tiers should change the silhouette or a large area, not just stats:
    - Tier 1: a cloth or leather version.
    - Tier 2: add a metal helmet or a crest.
    - Tier 3: a larger shield or plume, and a metallic trim colour.

    A tiny on-model token, such as a chevron on the shield or a banner pole, adds redundancy. This follows player dissatisfaction with name-only upgrades and AoE2 DE's distinct elite visuals.
11. **Camera bounds tuned for readability.** Set the minimum zoom-out so the smallest unit stays at least about 24–28 px tall. Beyond that, switch to icon or banner tokens rather than shrinking meshes further. This follows Relic's Season Two zoom limit.
12. **Separate "whose" from "what".** Make ownership readable from team colour plus a base ring or banner, and unit type readable from silhouette plus a neutral or role-accent colour. Test both with and without colour (greyscale screenshots) so no unit depends on colour alone.

### Gaps
- The pixel thresholds, coverage percentages and IoU values above are untested proposals. They should be checked on target devices, such as a mid-range Android phone at 1080p, and with colour-blind simulation.
