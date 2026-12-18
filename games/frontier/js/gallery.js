/* Frontier Realms — unit gallery (test page, not linked from the game).
   Renders every unit type of every civ with FR.buildUnitModel, so it always shows the real models:
   at game-zoom size, at close size, in greyscale, and as flat-black silhouettes.
   ?part=game shows only the game-size sections (used for the phone screenshots). */
(function () {
'use strict';
const FR = window.FR;
const part = new URLSearchParams(location.search).get('part') || 'all';
const PR = Math.min(window.devicePixelRatio || 1, 1.6);    // the game's pixel-ratio cap
const FOV = 30, PITCH = 0.8, UNIT_SCALE = 1.6;              // as in view3d.js
// Pixels per world unit on a 390×844 phone: the game's fitZoom distance, and the close camera's (9)
const PHONE_W = 390, PHONE_H = 844, t = 2 * Math.tan(FOV * Math.PI / 360);
const GAME_DIST = Math.max(14, Math.min(46, 9.5 / (PHONE_W / PHONE_H) / t)), CLOSE_DIST = 9;
const SIZES = {
  game: { dist: GAME_DIST, w: 72, h: 84 },
  close: { dist: CLOSE_DIST, w: 200, h: 300 },
};

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(PR);
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#8f8d86');
// Same lights as the map (view3d.js), with the sun in the same direction relative to the unit
const LI = window.FR_LIGHT || 1;   // r155+ light units: π matches r128's brightness
scene.add(new THREE.HemisphereLight('#ffeacc', '#3d3560', 0.42 * LI));
const sun = new THREE.DirectionalLight('#ffd6a0', 0.72 * LI);
sun.position.set(-10, 22, 14); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0015;
Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 1, far: 60 });
scene.add(sun, sun.target);
const rim = new THREE.DirectionalLight('#5fd3e0', 0.28 * LI); rim.position.set(12, 10, -14); scene.add(rim, rim.target);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), FR.toon('#8f8d86'));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 200);
const black = new THREE.MeshBasicMaterial({ color: '#000000', side: THREE.DoubleSide });

// Frame a cell exactly as the game would: same distance and pitch, field of view cut down to the cell
function aim(size) {
  const pxPerWorld = PHONE_H / (size.dist * t);
  camera.fov = 2 * Math.atan(size.h / pxPerWorld / 2 / size.dist) * 180 / Math.PI;
  camera.aspect = size.w / size.h;
  const tgt = new THREE.Vector3(0, 0.55, 0);
  camera.position.set(0, tgt.y + Math.sin(PITCH) * size.dist, Math.cos(PITCH) * size.dist);
  camera.lookAt(tgt); camera.updateProjectionMatrix();
}

function shoot(model, size, mode) {
  renderer.setSize(size.w, size.h, false);
  aim(size);
  const sil = mode === 'sil';
  ground.visible = !sil;
  scene.background.set(sil ? '#ffffff' : '#8f8d86');
  scene.overrideMaterial = sil ? black : null;
  model.userData.mesh.visible = !sil;   // the silhouette uses the figure-only outline geometry, so the base disc is left out
  renderer.render(scene, camera);
  const c = document.createElement('canvas');
  c.width = Math.round(size.w * PR); c.height = Math.round(size.h * PR);
  c.style.width = size.w + 'px'; c.style.height = size.h + 'px';
  const ctx = c.getContext('2d');
  if (mode === 'grey') ctx.filter = 'grayscale(1)';
  ctx.drawImage(renderer.domElement, 0, 0, c.width, c.height);
  return c;
}

const out = document.getElementById('out');
function section(title, note) {
  const h = document.createElement('h2'); h.textContent = title; out.appendChild(h);
  if (note) { const p = document.createElement('p'); p.className = 'note'; p.textContent = note; out.appendChild(p); }
}
function civRow(civ) {
  const d = document.createElement('div'); d.className = 'civ'; d.textContent = FR.CIVS[civ].name; d.style.color = FR.CIVS[civ].color; out.appendChild(d);
  const r = document.createElement('div'); r.className = 'row'; out.appendChild(r); return r;
}

const models = {};
for (const civ of FR.CIV_ORDER) {
  models[civ] = FR.roster(civ).map(type => {
    const m = FR.buildUnitModel(type, civ, FR.CIVS[civ].color);
    m.scale.setScalar(UNIT_SCALE);
    return { type, m };
  });
}

function grid(sizeKey, mode, title, note) {
  section(title, note);
  for (const civ of FR.CIV_ORDER) {
    const row = civRow(civ);
    for (const { type, m } of models[civ]) {
      scene.add(m);
      const fig = document.createElement('figure');
      fig.appendChild(shoot(m, SIZES[sizeKey], mode));
      const cap = document.createElement('figcaption'); cap.textContent = FR.UNITS[type].name; fig.appendChild(cap);
      row.appendChild(fig);
      scene.remove(m);
    }
  }
}

document.getElementById('note').textContent =
  `Every unit of every civ, built by the game's own model code. "Game size" is the size a unit appears at the normal game zoom on a ` +
  `${PHONE_W}×${PHONE_H} phone (camera distance ${GAME_DIST.toFixed(1)}); "close size" matches the close camera (distance ${CLOSE_DIST}). ` +
  `No painted-look filter is applied here. Saved looks from unit-styles.js are used.`;
grid('game', 'color', 'Game size');
grid('game', 'grey', 'Game size, greyscale', 'Unit types must still be told apart without colour.');
grid('game', 'sil', 'Game size, silhouettes', 'Flat black, base disc hidden: the outline shape alone.');
if (part === 'all') {
  grid('close', 'color', 'Close size');
  grid('close', 'grey', 'Close size, greyscale');
}

// ── Readability checks (graphics brief, milestone 4) ──
// Triangles per unit (budget 4k); silhouette overlap between unit types of a civ (IoU over 0.8 = too alike);
// team-colour share of the unit's pixels (target 20-35%); luminance contrast against the ground colours.
const GROUND = { plains: '#a9c45c', forest: '#6f9a48', hills: '#a88a55', mountain: '#9a958f', sand: '#e2cf98' };
const flat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
const lum = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
function pixels(c) { return c.getContext('2d').getImageData(0, 0, c.width, c.height).data; }
function silMask(m) { const d = pixels(shoot(m, SIZES.game, 'sil')), k = new Uint8Array(d.length / 4); for (let i = 0; i < k.length; i++) k[i] = d[i * 4] < 128 ? 1 : 0; return k; }
function flatStats(m, team) {
  const size = SIZES.game; renderer.setSize(size.w, size.h, false); aim(size);
  // Flat vertex colours plus the ink outline, as the player sees the unit's shape
  const mesh = m.userData.mesh, own = mesh.material;
  scene.overrideMaterial = null; ground.visible = false; scene.background.set('#ffffff'); mesh.material = flat; mesh.visible = true;
  renderer.render(scene, camera);
  mesh.material = own; ground.visible = true; scene.background.set('#8f8d86');
  const c = document.createElement('canvas'); c.width = Math.round(size.w * PR); c.height = Math.round(size.h * PR);
  c.getContext('2d').drawImage(renderer.domElement, 0, 0, c.width, c.height);
  // Team colour: same colour direction as the team colour (any brightness), so skin or leather don't count
  const d = pixels(c), tc = new THREE.Color(team), tn = Math.hypot(tc.r, tc.g, tc.b);
  const grounds = Object.entries(GROUND).map(([g, hex]) => { const gc = new THREE.Color(hex); return [g, lum(gc.r * 255, gc.g * 255, gc.b * 255)]; });
  const stand = grounds.map(() => 0);
  let n = 0, nt = 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
    if (r > 0.98 && g > 0.98 && b > 0.98) continue;
    n++;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), cos = (r * tc.r + g * tc.g + b * tc.b) / (Math.hypot(r, g, b) * tn || 1);
    if (cos > 0.985 && mx > 0.08 && (mx - mn) / (mx || 1) > 0.3) nt++;
    const L = lum(d[i], d[i + 1], d[i + 2]);
    grounds.forEach(([, gl], k) => { if (Math.abs(L - gl) > 0.15) stand[k]++; });
  }
  // Contrast: share of the unit's pixels at least 0.15 lighter or darker than the ground, on its worst ground
  let minC = 9, minG = '';
  grounds.forEach(([g], k) => { const f = stand[k] / Math.max(1, n); if (f < minC) { minC = f; minG = g; } });
  return { team: nt / Math.max(1, n), contrast: minC, against: minG };
}
const checks = { units: [], pairs: [] };
for (const civ of FR.CIV_ORDER) {
  const masks = [];
  for (const { type, m } of models[civ]) {
    scene.add(m);
    const tris = m.userData.mesh.geometry.attributes.position.count / 3;
    const fs = flatStats(m, FR.CIVS[civ].color);
    masks.push([type, silMask(m)]);
    scene.remove(m);
    checks.units.push({ civ, type, tris, team: +fs.team.toFixed(3), contrast: +fs.contrast.toFixed(3), against: fs.against });
  }
  for (let i = 0; i < masks.length; i++) for (let j = i + 1; j < masks.length; j++) {
    const A = masks[i][1], B = masks[j][1]; let and = 0, or = 0;
    for (let k = 0; k < A.length; k++) { and += A[k] & B[k]; or += A[k] | B[k]; }
    checks.pairs.push({ civ, a: masks[i][0], b: masks[j][0], iou: +(and / Math.max(1, or)).toFixed(3) });
  }
}
window.GALLERY_CHECKS = checks;
if (part === 'all') {
  section('Readability checks', 'Triangles (budget 4,000); team-colour share (target 20-35%); contrast = share of pixels 0.15+ lighter or darker than the ground, on the worst ground (target 50%+); silhouette pairs over 0.8 overlap are flagged.');
  const t = document.createElement('table'); t.className = 'checks';
  t.innerHTML = '<tr><th>Civ</th><th>Unit</th><th>Tris</th><th>Team %</th><th>Contrast</th></tr>' + checks.units.map(u =>
    `<tr><td>${u.civ}</td><td>${u.type}</td><td${u.tris > 4000 ? ' class=bad' : ''}>${u.tris}</td><td${u.team < 0.2 || u.team > 0.35 ? ' class=bad' : ''}>${Math.round(u.team * 100)}</td><td${u.contrast < 0.5 ? ' class=bad' : ''}>${Math.round(u.contrast * 100)}% (${u.against})</td></tr>`).join('');
  out.appendChild(t);
  const bad = checks.pairs.filter(p => p.iou > 0.8);
  const p = document.createElement('p'); p.className = 'note';
  p.textContent = bad.length ? 'Too alike: ' + bad.map(b => `${b.civ} ${b.a}/${b.b} ${b.iou}`).join(', ') : 'No silhouette pair overlaps more than 0.8.';
  out.appendChild(p);
}
window.GALLERY_READY = true;
})();
