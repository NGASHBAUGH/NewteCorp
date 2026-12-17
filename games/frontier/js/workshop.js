/* Frontier Realms — Unit Workshop: pick a civilization and unit, then reshape it with sliders, parts and colours.
   Saved looks are used on the map for every unit of that type in that civilization. */
(function () {
'use strict';
const FR = window.FR, U = FR.UNITS, O = FR.STYLE_OPTIONS;
const $ = id => document.getElementById(id);
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SHAPED = t => t !== 'catapult' && t !== 'galley';   // units built from a human figure
const ws = { civ: 'romans', type: null, style: null, dirty: false, open: false };
let renderer, scene, camera, model, raf = 0, angle = 0.5, spin = true, drag = null;

function initGL() {
  if (renderer) return;
  const cv = $('ws-canvas');
  renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  scene.add(new THREE.HemisphereLight('#ffeacc', '#3d3560', 0.45));
  const key = new THREE.DirectionalLight('#ffd6a0', 0.75); key.position.set(-2, 4, 3); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -1.5, right: 1.5, top: 1.5, bottom: -1.5 });
  const rim = new THREE.DirectionalLight('#5fd3e0', 0.35); rim.position.set(2.5, 2, -3);
  scene.add(key, rim);
  const ground = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1, 0.12, 6), FR.toon('#9cbf55'));
  ground.position.y = -0.06; ground.receiveShadow = true; scene.add(ground);
  cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, a: angle }; spin = false; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => { if (drag) { angle = drag.a + (e.clientX - drag.x) * 0.012; request(); } });
  const up = () => { drag = null; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
}

function resize() {
  const cv = $('ws-canvas'), w = cv.clientWidth || 300, h = cv.clientHeight || 260;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}

function rebuild() {
  if (model) { scene.remove(model); FR.disposeUnitModel(model); }
  model = FR.buildUnitModel(ws.type, ws.civ, FR.CIVS[ws.civ].color, ws.style, 0.003);
  scene.add(model);
  const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3());
  const hgt = Math.max(size.y, size.x * 0.8, 0.5);
  camera.userData.look = new THREE.Vector3(0, hgt * 0.5, 0);
  camera.userData.dist = hgt * 1.75 + 0.15;
  request();
}

function frame(now) {
  raf = 0;
  if (!ws.open) return;
  if (spin) angle += 0.008;
  const L = camera.userData.look || new THREE.Vector3(0, 0.3, 0), d = camera.userData.dist || 2;
  camera.position.set(Math.sin(angle) * d, L.y + d * 0.16, Math.cos(angle) * d);
  camera.lookAt(L);
  // Stepped idle "breathing", on twos like the map animation
  if (model) model.userData.body.scale.y = 1 + Math.sin(Math.floor(now / 83) * 0.35) * 0.012;
  renderer.render(scene, camera);
  request();
}
function request() { if (!raf && ws.open) raf = requestAnimationFrame(frame); }

// ── Controls ──
function select(key, list) {
  return `<label class="ws-f"><span>${key[0].toUpperCase() + key.slice(1)}</span><select data-k="${key}">${list.map(([v, l]) => `<option value="${v}" ${ws.style[key] === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
}
function renderControls() {
  const st = ws.style, shaped = SHAPED(ws.type);
  let h = '';
  if (shaped) {
    h += `<div class="ws-sect">Shape</div>` + O.sliders.map(([k, l, mn, mx]) =>
      `<label class="ws-sl"><span>${l}</span><input type="range" data-k="${k}" min="${mn}" max="${mx}" step="0.01" value="${st[k]}"><b>${Math.round(st[k] * 100)}%</b></label>`).join('');
    h += `<div class="ws-sect">Gear</div><div class="ws-grid">${select('helmet', O.helmet)}${select('shield', O.shield)}${select('weapon', O.weapon)}${select('armor', O.armor)}${select('beard', O.beard)}${select('cape', O.cape)}</div>`;
  } else h += `<p class="muted small">Siege engines and ships take their colours from your civilization. Change the trim and metal below.</p>`;
  h += `<div class="ws-sect">Colours</div><div class="ws-colors">${O.colors.filter(([k]) => shaped ? (k !== 'horse' || U[ws.type].mounted) : ['primary', 'secondary', 'metal', 'shieldColor'].includes(k)).map(([k, l]) =>
    `<label class="ws-c"><input type="color" data-k="${k}" value="${st[k]}"><span>${l}</span></label>`).join('')}</div>`;
  h += `<div class="ws-sect">Share your looks</div><p class="muted small">A share code holds every look you have saved. Paste it on another phone or send it to a friend.</p>
    <div class="ws-grid"><button class="btn" id="ws-export">📋 Copy code</button><button class="btn" id="ws-import">📥 Load code</button></div>`;
  $('ws-controls').innerHTML = h;
}
function renderTabs() {
  $('ws-civs').innerHTML = FR.CIV_ORDER.map(k => `<button class="${k === ws.civ ? 'on' : ''}" data-wciv="${k}" style="--c:${FR.CIVS[k].color}">${FR.CIVS[k].emblem} ${FR.CIVS[k].name}</button>`).join('');
  $('ws-units').innerHTML = FR.roster(ws.civ).map(k => `<button class="${k === ws.type ? 'on' : ''}" data-wtype="${k}">${U[k].icon} ${U[k].name}${U[k].civ ? ' ✦' : ''}</button>`).join('');
}
function load(civ, type) {
  ws.civ = civ; ws.type = type; ws.style = FR.getStyle(civ, type); ws.dirty = false;
  renderTabs(); renderControls(); rebuild(); status('');
}
function status(t) { $('ws-status').textContent = t; }

$('workshop').addEventListener('click', e => {
  const c = e.target.closest('[data-wciv]'), t = e.target.closest('[data-wtype]'), b = e.target.closest('button');
  if (c) { load(c.dataset.wciv, FR.roster(c.dataset.wciv)[0]); return; }
  if (t) { load(ws.civ, t.dataset.wtype); return; }
  if (!b) return;
  if (b.id === 'ws-close') FR.closeWorkshop();
  else if (b.id === 'ws-save') {
    FR.setStyle(ws.civ, ws.type, Object.assign({}, ws.style)); ws.dirty = false;
    status(`Saved — every ${FR.CIVS[ws.civ].name} ${U[ws.type].name} now looks like this.`);
    if (FR.view) FR.view.request();
  } else if (b.id === 'ws-reset') {
    FR.resetStyle(ws.civ, ws.type); load(ws.civ, ws.type); status('Back to the original look.');
    if (FR.view) FR.view.request();
  } else if (b.id === 'ws-spin') { spin = !spin; request(); }
  else if (b.id === 'ws-export') {
    const code = FR.exportStyles();
    const done = () => status('Share code copied.');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(done, () => prompt('Copy this share code:', code));
    else prompt('Copy this share code:', code);
  } else if (b.id === 'ws-import') {
    const code = prompt('Paste a share code:');
    if (code == null) return;
    if (FR.importStyles(code)) { load(ws.civ, ws.type); status('Looks loaded.'); if (FR.view) FR.view.request(); }
    else status('That code did not work. Check it was copied in full.');
  }
});
$('ws-controls').addEventListener('input', e => {
  const k = e.target.dataset.k;
  if (!k) return;
  ws.style[k] = e.target.type === 'range' ? +e.target.value : e.target.value;
  if (e.target.type === 'range') e.target.nextElementSibling.textContent = Math.round(ws.style[k] * 100) + '%';
  ws.dirty = true; status('Unsaved changes');
  rebuild();
});

FR.openWorkshop = function (civ) {
  initGL();
  $('workshop').classList.remove('hidden');
  ws.open = true; spin = true;
  resize();
  load(FR.CIVS[civ] ? civ : 'romans', FR.roster(FR.CIVS[civ] ? civ : 'romans')[0]);
};
FR.closeWorkshop = function () {
  if (ws.dirty && !confirm('Leave without saving your changes?')) return;
  ws.open = false; $('workshop').classList.add('hidden');
  if (FR.view) FR.view.request();
};
window.addEventListener('resize', () => { if (ws.open) { resize(); request(); } });
})();
