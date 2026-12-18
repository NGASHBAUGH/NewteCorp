/* Frontier Designer — the unit editor (designer.html). Pick a civilization and unit, then reshape it with
   sliders, historically matched gear and colours. "Save to game" writes js/unit-styles.js through the
   designer helper that runs only on the owner's computer (tools/frontier_designer.py). Anywhere else the
   page is a read-only preview. */
(function () {
'use strict';
const FR = window.FR, U = FR.UNITS, O = FR.STYLE_OPTIONS;
const $ = id => document.getElementById(id);
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SHAPED = t => t !== 'catapult' && t !== 'galley';   // units built from a human figure
const LABELS = { helmet: 'Headgear', shield: 'Shield', weapon: 'Weapon', armor: 'Armour', beard: 'Beard', cape: 'Cloak' };
const ws = { civ: 'romans', type: null, style: null, dirty: false, canSave: false };
let renderer, scene, camera, model, raf = 0, angle = 0.5, spin = true, drag = null;

// ── 3D preview ──
function initGL() {
  const LI = window.FR_LIGHT || 1;   // r155+ light units
  const cv = $('ws-canvas');
  renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  scene.add(new THREE.HemisphereLight('#ffeacc', '#3d3560', 0.45 * LI));
  const key = new THREE.DirectionalLight('#ffd6a0', 0.75 * LI); key.position.set(-2, 4, 3); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -1.5, right: 1.5, top: 1.5, bottom: -1.5 });
  const rim = new THREE.DirectionalLight('#5fd3e0', 0.35 * LI); rim.position.set(2.5, 2, -3);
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
  request();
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
  if (spin) angle += 0.008;
  const L = camera.userData.look || new THREE.Vector3(0, 0.3, 0), d = camera.userData.dist || 2;
  camera.position.set(Math.sin(angle) * d, L.y + d * 0.16, Math.cos(angle) * d);
  camera.lookAt(L);
  if (model) model.userData.body.scale.y = 1 + Math.sin(Math.floor(now / 83) * 0.35) * 0.012;   // idle breathing, on twos
  renderer.render(scene, camera);
  request();
}
function request() { if (!raf) raf = requestAnimationFrame(frame); }

// ── Controls ──
function select(key) {
  const list = FR.civGear(ws.civ)[key];
  if (list.length < 2) return '';
  return `<label class="ws-f"><span>${LABELS[key]}</span><select data-k="${key}">${list.map(([v, l]) => `<option value="${v}" ${ws.style[key] === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
}
function renderControls() {
  const st = ws.style, shaped = SHAPED(ws.type);
  let h = '';
  if (shaped) {
    h += `<div class="ws-sect">Shape</div>` + O.sliders.map(([k, l, mn, mx]) =>
      `<label class="ws-sl"><span>${l}</span><input type="range" data-k="${k}" min="${mn}" max="${mx}" step="0.01" value="${st[k]}"><b>${Math.round(st[k] * 100)}%</b></label>`).join('');
    h += `<div class="ws-sect">${FR.CIVS[ws.civ].name} gear</div><div class="ws-grid">${O.gear.map(select).join('')}</div>`;
  } else h += `<p class="muted small">Siege engines and ships take their shape from the civilization. You can change their colours.</p>`;
  h += `<div class="ws-sect">Colours</div><div class="ws-colors">${O.colors.filter(([k]) => shaped ? (k !== 'horse' || U[ws.type].mounted) : ['primary', 'secondary', 'metal', 'shieldColor'].includes(k)).map(([k, l]) =>
    `<label class="ws-c"><input type="color" data-k="${k}" value="${st[k]}"><span>${l}</span></label>`).join('')}</div>`;
  $('ws-controls').innerHTML = h;
}
function renderTabs() {
  $('ws-civs').innerHTML = FR.CIV_ORDER.map(k => `<button class="${k === ws.civ ? 'on' : ''}" data-wciv="${k}" style="--c:${FR.CIVS[k].color}">${FR.CIVS[k].emblem} ${FR.CIVS[k].name}</button>`).join('');
  $('ws-units').innerHTML = FR.roster(ws.civ).map(k => `<button class="${k === ws.type ? 'on' : ''}" data-wtype="${k}">${U[k].icon} ${U[k].name}${U[k].civ ? ' ✦' : ''}</button>`).join('');
}
function load(civ, type) {
  ws.civ = civ; ws.type = type; ws.style = FR.getStyle(civ, type);
  renderTabs(); renderControls(); rebuild();
}
function status(t, kind) { const el = $('ws-status'); el.textContent = t; el.className = kind || ''; }
// Keep work-in-progress edits for every unit until they are saved
const pending = new Map();
function remember() { if (ws.dirty) pending.set(ws.civ + '/' + ws.type, ws.style); }
function switchTo(civ, type) {
  remember();
  const p = pending.get(civ + '/' + type);
  load(civ, type);
  if (p) { ws.style = p; renderControls(); rebuild(); }
  ws.dirty = !!p;
  status(pending.size ? `${pending.size} unit${pending.size > 1 ? 's' : ''} with unsaved changes` : '');
}

// ── Saving through the local designer helper ──
async function saveAll() {
  remember();
  for (const [k, st] of pending) { const [civ, type] = k.split('/'); FR.setStyle(civ, type, st); }
  const res = await fetch('/api/styles', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Frontier-Designer': '1' },
    body: JSON.stringify(FR.allStyles()),
  });
  if (!res.ok) throw new Error((await res.text()) || res.status);
  pending.clear(); ws.dirty = false;
}
async function detect() {
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  try { ws.canSave = local && (await fetch('/api/ping', { headers: { 'X-Frontier-Designer': '1' } })).ok; } catch (e) { ws.canSave = false; }
  $('ws-mode').innerHTML = ws.canSave
    ? '✅ <b>Designer connected.</b> "Save to game" updates <code>js/unit-styles.js</code>. Commit and push to publish.'
    : '🔒 <b>Preview only.</b> Unit looks can only be changed with the Frontier Designer on the owner\'s computer.';
  $('ws-mode').className = 'ws-mode ' + (ws.canSave ? 'ok' : 'locked');
  $('ws-save').disabled = $('ws-reset').disabled = !ws.canSave;
}

$('workshop').addEventListener('click', async e => {
  const c = e.target.closest('[data-wciv]'), t = e.target.closest('[data-wtype]'), b = e.target.closest('button');
  if (c) { switchTo(c.dataset.wciv, FR.roster(c.dataset.wciv)[0]); return; }
  if (t) { switchTo(ws.civ, t.dataset.wtype); return; }
  if (!b) return;
  if (b.id === 'ws-spin') { spin = !spin; request(); }
  else if (b.id === 'ws-save' && ws.canSave) {
    status('Saving…');
    try { await saveAll(); status('Saved to the game code. Commit and push to publish it.', 'good'); }
    catch (err) { status('Save failed: ' + err.message, 'bad'); }
  } else if (b.id === 'ws-reset' && ws.canSave) {
    pending.delete(ws.civ + '/' + ws.type);
    FR.resetStyle(ws.civ, ws.type);
    load(ws.civ, ws.type);
    ws.dirty = true; remember();
    status('Back to the original look. Press "Save to game" to keep it.');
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
window.addEventListener('beforeunload', e => { remember(); if (pending.size && ws.canSave) { e.preventDefault(); e.returnValue = ''; } });
window.addEventListener('resize', resize);

initGL();
resize();
load('romans', FR.roster('romans')[0]);
detect();
FR.designer = { load, switchTo, status, saveAll, state: ws };
})();
