/* Frontier Realms — loads three.js (r187, an ES module) and then the game's classic scripts in order.
   The page lists them:  <script type="module" src="js/boot.js?v=N" data-scripts="js/core.js js/ui.js ..."></script>
   Each script gets the same ?v= cache-buster as boot.js itself. */
import * as THREE from 'three';

// Keep r128's colour behaviour: colours are used as written and the canvas gets them unconverted.
// (Option (a) in docs/GRAPHICS_BRIEF.md; light intensities are scaled by FR_LIGHT = π to match r128's units.)
THREE.ColorManagement.enabled = false;
window.THREE = THREE;
window.FR_LIGHT = Math.PI;

const tag = document.querySelector('script[data-scripts]');
const v = new URL(import.meta.url).search;
for (const src of tag.dataset.scripts.trim().split(/\s+/)) {
  const s = document.createElement('script');
  s.src = src + v;
  s.async = false;   // dynamically added scripts run in insertion order only when async is off
  document.body.appendChild(s);
}
