/* Frontier Realms — 3D map view (Three.js). Smooth hex terrain, toon shading and a painterly post-process
   (brush-stroke filter, ink outlines, warm/teal grade, paper grain). Characters animate "on twos" (12 fps).
   Renders only when something changes, to save phone batteries. */
(function () {
'use strict';
const FR = window.FR, SQ3 = Math.sqrt(3);
const canvas = document.getElementById('map');
const labelsEl = document.getElementById('labels');
const COARSE = matchMedia('(pointer: coarse)').matches;
const QKEY = 'frontier-painterly';
const V = FR.view = {
  sel: -1, hl: { move: new Map(), attack: [], preview: new Map() }, readyIds: new Set(),
  onTap: null, getState: null, anims: [], floaters: [], raf: 0,
  painterly: localStorage.getItem(QKEY) !== 'off',
  camMode: '', stats: { frameMs: 0, calls: 0, tris: 0, staticMs: 0, frames: 0 },
};
// ?debug=1 shows a performance overlay (frame time, draw calls, triangles, last static rebuild)
V.debug = new URLSearchParams(location.search).get('debug') === '1';
let dbgEl = null;
if (V.debug) {
  dbgEl = document.createElement('div');
  dbgEl.style.cssText = 'position:fixed;left:6px;top:52px;z-index:8;font:11px/1.35 monospace;color:#d8ffd8;background:rgba(0,0,0,.6);padding:4px 6px;border-radius:4px;pointer-events:none;white-space:pre';
  document.body.appendChild(dbgEl);
}

// ── Renderer, scene, camera ──
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });   // MSAA is used when effects are off
renderer.info.autoReset = false;
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;   // r128 look: no output conversion
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;   // shadows are redrawn only when something moves or the map changes
const scene = new THREE.Scene();
// Warm haze behind the island: a vertical gradient, with fog matching its lower tone
const HAZE_TOP = '#efd9b4', HAZE_LOW = '#b8cad4';
scene.background = (() => {
  const c = document.createElement('canvas'); c.width = 2; c.height = 256;
  const x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, HAZE_TOP); gr.addColorStop(0.55, '#d9d3c4'); gr.addColorStop(1, HAZE_LOW);
  x.fillStyle = gr; x.fillRect(0, 0, 2, 256);
  return new THREE.CanvasTexture(c);
})();
scene.fog = new THREE.Fog(HAZE_LOW, 40, 100);
const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 200);
const cam = { target: new THREE.Vector3(), dist: 16, pitch: 0.8 };
V.camera = camera; V.scene = scene; V.renderer = renderer;

const LI = window.FR_LIGHT || 1;   // r155+ light units: π matches r128's brightness
// One low warm sun; a cool sky light lifts the shadows toward blue-grey instead of black
scene.add(new THREE.HemisphereLight('#dfe9ff', '#6b5a48', 0.46 * LI));
const sun = new THREE.DirectionalLight('#ffe2b8', 0.6 * LI);
const SUN_DIR = new THREE.Vector3(-11, 15, 12).normalize();
sun.castShadow = true;
sun.shadow.mapSize.set(COARSE ? 1024 : 2048, COARSE ? 1024 : 2048);
sun.shadow.bias = -0.0012; sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
const rim = new THREE.DirectionalLight('#a9cbe6', 0.14 * LI);
scene.add(rim, rim.target);

// ── Map geometry helpers ──
const HEIGHT = FR.TILE_H;   // terrain heights (terrain.js)
V.tilePos = FR.tileXZ;
V.tileTop = (s, i, ex) => ex === false ? HEIGHT.fog : HEIGHT[s.tiles[i].t];
// Border ribbon: a Greek key (meander) drawn from the ribbon's UVs, team colour on a pale ground.
// It fades to a plain team-colour band as the camera pulls back to game zoom, where the key would be sub-pixel.
const borderUniforms = { uDetail: { value: 0 } };
const borderMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
borderMat.onBeforeCompile = sh => {
  sh.uniforms.uDetail = borderUniforms.uDetail;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 bandUv;\nvarying vec2 vBand;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBand = bandUv;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vBand; uniform float uDetail;
// 6x6 cell key, one row per int (bit x = column x): a base line with a squared spiral rising from it
float meander(vec2 b) {
  int x = int(mod(floor(b.x * 6.0), 6.0)), y = int(clamp(floor(b.y * 6.0), 0.0, 5.0));
  int rows[6] = int[6](63, 1, 29, 21, 17, 31);
  return float((rows[y] >> x) & 1);
}`).replace('#include <color_fragment>', `#include <color_fragment>
if (uDetail > 0.0) {
  float k = meander(vec2(vBand.x, 1.0 - vBand.y) * vec2(1.0, 0.86) + vec2(0.0, 0.07));
  vec3 field = mix(diffuseColor.rgb, vec3(0.96, 0.92, 0.82), 0.62);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(field, diffuseColor.rgb * 0.85, k), uDetail);
}`);
};
const CORN = [];
for (let k = 0; k < 6; k++) { const a = Math.PI / 180 * (60 * k - 30); CORN.push([Math.cos(a), Math.sin(a)]); }
function thash(i) { let n = Math.imul(i + 1, 2654435761); n ^= n >>> 15; n = Math.imul(n, 2246822519); n ^= n >>> 13; return (n >>> 0) / 4294967296; }

// Invisible hex prisms, one per tile, used only for tap picking (instanceId = tile index)
const prismGeo = new THREE.CylinderGeometry(1.0, 1.0, 1, 6, 1); prismGeo.translate(0, 0.5, 0);
let tiles = null, staticGroup = null, sig = '', mapKey = '', props = null;
const chunks = new Map();   // "cx,cz" -> { mesh, sig }
const dummy = new THREE.Object3D(), tmpC = new THREE.Color();

function signature(s) {
  const ex = s.players[s.human].explored;
  let out = '';
  for (let i = 0; i < s.tiles.length; i++) {
    const T = s.tiles[i];
    out += ex[i] ? (FR.terrOwner(s, i) + 1) + (T.imp ? 'i' : '') + (T.road ? 'r' : '') + ',' : '.';
  }
  for (const c of s.cities) out += `|${c.owner}${c.level}${c.walls ? 'w' : ''}${c.harbor ? 'h' : ''}${c.capital ? 'c' : ''}`;
  return out + FR.styleVersion;
}

function instanced(geo, mat, list, shadow) {
  if (!list.length) return null;
  const m = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach((it, k) => {
    dummy.position.set(it[0], it[1], it[2]); dummy.scale.set(it[3], it[4], it[5]); dummy.rotation.set(0, it[6] || 0, 0);
    dummy.updateMatrix(); m.setMatrixAt(k, dummy.matrix);
    if (it[7]) m.setColorAt(k, tmpC.set(it[7]));
  });
  m.instanceMatrix.needsUpdate = true;
  if (m.instanceColor) m.instanceColor.needsUpdate = true;
  m.castShadow = shadow !== false; m.receiveShadow = true; m.frustumCulled = false;
  return m;
}

// Terrain chunks: re-meshed only when exploration or ownership changes inside them (or on their border)
function syncChunks(s) {
  const ex = s.players[s.human].explored, CH = FR.terrain.CHUNK;
  const colors = s.players.map(p => new THREE.Color(p.color));
  const tint = i => { const o = FR.terrOwner(s, i); return o >= 0 ? colors[o] : null; };
  for (let cz = 0; cz * CH < s.H; cz++) for (let cx = 0; cx * CH < s.W; cx++) {
    let cs = '';
    for (let r = Math.max(0, cz * CH - 1); r < Math.min(s.H, cz * CH + CH + 1); r++)
      for (let c = Math.max(0, cx * CH - 1); c < Math.min(s.W, cx * CH + CH + 1); c++) { const i = r * s.W + c; cs += ex[i] ? FR.terrOwner(s, i) + 1 : '.'; }
    const key = cx + ',' + cz, old = chunks.get(key);
    if (old && old.sig === cs) continue;
    if (old && old.mesh) { scene.remove(old.mesh); old.mesh.geometry.dispose(); }
    const geo = FR.terrain.buildChunk(s, ex, cx, cz, tint);
    let mesh = null;
    if (geo) { mesh = new THREE.Mesh(geo, FR.terrainMat()); mesh.receiveShadow = true; scene.add(mesh); }
    chunks.set(key, { mesh, sig: cs });
  }
}

function buildStatic(s) {
  const g = FR.geo(s.W, s.H), ex = s.players[s.human].explored;
  if (staticGroup) { scene.remove(staticGroup); staticGroup.traverse(o => { if (o.isInstancedMesh) o.dispose(); else if (o.userData.ownGeo) { o.geometry.dispose(); if (!o.userData.sharedMat) o.material.dispose(); } }); }
  staticGroup = new THREE.Group(); scene.add(staticGroup);
  const key = s.W + 'x' + s.H;
  if (!tiles || mapKey !== key) {
    if (tiles) { scene.remove(tiles); tiles.dispose(); }
    for (const c of chunks.values()) if (c.mesh) { scene.remove(c.mesh); c.mesh.geometry.dispose(); }
    chunks.clear();
    tiles = new THREE.InstancedMesh(prismGeo, new THREE.MeshBasicMaterial(), g.N);
    tiles.visible = false; tiles.frustumCulled = false;   // raycasts still hit hidden meshes
    scene.add(tiles); mapKey = key;
  }
  for (let i = 0; i < g.N; i++) {
    const [x, z] = V.tilePos(s, i);
    dummy.position.set(x, 0, z); dummy.scale.set(1, V.tileTop(s, i, !!ex[i]), 1); dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
    tiles.setMatrixAt(i, dummy.matrix);
  }
  tiles.instanceMatrix.needsUpdate = true; tiles.computeBoundingSphere();
  syncChunks(s);
  props = FR.terrain.buildProps(s, ex, thash, FR.toon('#ffffff'));
  props.meshes.forEach(m => staticGroup.add(m));
  const roads = [];
  for (let i = 0; i < g.N; i++) {
    const T = s.tiles[i];
    if (!ex[i] || !(T.road || T.city >= 0)) continue;
    const [x, z] = V.tilePos(s, i), top = HEIGHT[T.t];
    g.nbd[i].forEach(n => {
      if (n < 0 || !(s.tiles[n].road || s.tiles[n].city >= 0) || !ex[n]) return;
      if (T.city >= 0 && s.tiles[n].city >= 0) return;
      const [nx, nz] = V.tilePos(s, n);
      roads.push([x + (nx - x) * 0.25, top + 0.035, z + (nz - z) * 0.25, 0.12, 0.02, 0.87, Math.atan2(nx - x, nz - z)]);
    });
  }
  const box = FR._box || (FR._box = new THREE.BoxGeometry(1, 1, 1));
  const rm = instanced(box, FR.toon('#b38d5e'), roads, false);
  if (rm) staticGroup.add(rm);

  // Resources, improvements, cities
  for (let i = 0; i < g.N; i++) {
    const T = s.tiles[i];
    if (!ex[i] || !T.res || T.city >= 0) continue;
    const o = FR.terrOwner(s, i);
    const m = FR.buildResourceModel(T.res, T.imp, T.imp && o >= 0 ? s.players[o].color : null);
    const [x, z] = V.tilePos(s, i);
    m.position.set(x + (T.t === 'forest' && !T.imp ? -0.3 : 0), HEIGHT[T.t], z);
    m.scale.setScalar(1.35);
    staticGroup.add(m);
  }
  for (const c of s.cities) {
    if (!ex[c.tile]) continue;
    let dir = null;
    if (c.harbor) { const k = g.nbd[c.tile].findIndex(n => n >= 0 && s.tiles[n].t === 'water'); if (k >= 0) dir = Math.PI / 2 - Math.PI / 3 * k; }
    const civ = c.owner >= 0 ? s.players[c.owner].civ : null;
    const m = FR.buildCityModel(c, civ, c.owner >= 0 ? s.players[c.owner].color : '#888', dir);
    const [x, z] = V.tilePos(s, c.tile);
    m.position.set(x, HEIGHT[s.tiles[c.tile].t], z);
    m.scale.setScalar(1.5);
    staticGroup.add(m);
  }

  // Territory borders: ribbons along edges where ownership changes, carrying a Greek key (see borderMat)
  const pos = [], cols = [], buv = [];
  for (let i = 0; i < g.N; i++) {
    if (!ex[i]) continue;
    const o = FR.terrOwner(s, i);
    if (o < 0) continue;
    const [x, z] = V.tilePos(s, i), y = HEIGHT[s.tiles[i].t] + 0.025;
    tmpC.set(s.players[o].color);
    for (let k = 0; k < 6; k++) {
      const n = g.nbd[i][k];
      if (n >= 0 && FR.terrOwner(s, n) === o) continue;
      const a = CORN[k], b = CORN[(k + 1) % 6], r1 = 0.94, r2 = 0.82;
      const q = [[x + a[0] * r1, z + a[1] * r1], [x + b[0] * r1, z + b[1] * r1], [x + b[0] * r2, z + b[1] * r2], [x + a[0] * r2, z + a[1] * r2]];
      // u: distance along the edge in band widths, v: 0 on the outer side, 1 on the inner
      const ex = q[1][0] - q[0][0], ez = q[1][1] - q[0][1], el = Math.hypot(ex, ez), BW = (r1 - r2) * 0.866;
      const uv = q.map(([px, pz], v) => [((px - q[0][0]) * ex + (pz - q[0][1]) * ez) / el / BW, v < 2 ? 0 : 1]);
      [0, 1, 2, 0, 2, 3].forEach(v => { pos.push(q[v][0], y, q[v][1]); cols.push(tmpC.r, tmpC.g, tmpC.b); buv.push(uv[v][0], uv[v][1]); });
    }
  }
  if (pos.length) {
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    bg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    bg.setAttribute('bandUv', new THREE.Float32BufferAttribute(buv, 2));
    const bm = new THREE.Mesh(bg, borderMat);
    bm.userData.ownGeo = true; bm.userData.sharedMat = true;
    staticGroup.add(bm);
  }

  shadowFit.r = 0;   // refit and redraw shadows
  renderer.shadowMap.needsUpdate = true;
}

// ── Units ──
const unitModels = new Map();
function syncUnits(s, now) {
  const ex = s.players[s.human].explored, alive = new Set();
  for (const u of s.units) {
    alive.add(u.id);
    let e = unitModels.get(u.id);
    if (!e || e.type !== u.type || e.ver !== FR.styleVersion || e.rank !== (u.rank || 0)) {
      if (e) { scene.remove(e.model); FR.disposeUnitModel(e.model); }
      const P = s.players[u.owner];
      e = { model: FR.buildUnitModel(u.type, P.civ, P.color, null, null, u.rank || 0), type: u.type, ver: FR.styleVersion, rank: u.rank || 0 };
      const ud = e.model.userData; ud.mesh.material = markUnit(ud.mesh.material); ud.ink.material = markUnit(ud.ink.material);
      unitModels.set(u.id, e); scene.add(e.model);
    }
    e.model.visible = !!ex[u.tile];
    const [x, z] = V.tilePos(s, u.tile);
    let px = x, pz = z, py = HEIGHT[s.tiles[u.tile].t], face = 0, squash = 0;
    const an = V.anims.find(a => a.uid === u.id);
    if (an) {
      const raw = Math.max(0, Math.min(1, (now - an.t0) / an.dur));
      const t = Math.floor(raw * an.dur / 83) / Math.max(1, Math.floor(an.dur / 83));  // on twos
      const [fx, fz] = V.tilePos(s, an.from), fy = HEIGHT[s.tiles[an.from].t];
      if (an.kind === 'lunge') {
        const [tx, tz] = V.tilePos(s, an.to), k = Math.sin(t * Math.PI) * 0.35;
        face = Math.atan2(tx - fx, tz - fz);
        px = fx + (tx - fx) * k; pz = fz + (tz - fz) * k; py = fy + Math.sin(t * Math.PI) * 0.12;
      } else {
        face = Math.atan2(x - fx, z - fz);
        px = fx + (x - fx) * t; pz = fz + (z - fz) * t; py = fy + (py - fy) * t + Math.sin(t * Math.PI) * 0.25;
        if (raw > 0.82) squash = Math.sin((raw - 0.82) / 0.18 * Math.PI);   // squash on landing
      }
      e.model.visible = !!(ex[u.tile] || ex[an.from]);
    }
    e.model.position.set(px, py, pz);
    e.model.rotation.y = an ? face : 0;
    const done = s.cur === s.human && u.owner === s.human && u.moved && u.attacked;
    // Idle bob for units that can still act, only while frames are being drawn anyway (an animation is running)
    const body = e.model.userData.body, idle = !an && V.anims.length && u.owner === s.human && !u.moved;
    body.position.y = idle ? (Math.sin(now / 260 + u.id * 1.7) * 0.5 + 0.5) * 0.025 : 0;
    body.scale.set(1 + squash * 0.1, 1 - squash * 0.2, 1 + squash * 0.1);
    e.model.scale.setScalar(done ? 1.5 : 1.6);
    e.model.userData.tile = u.tile;
  }
  for (const [id, e] of unitModels) if (!alive.has(id)) { scene.remove(e.model); FR.disposeUnitModel(e.model); unitModels.delete(id); }
}

// ── Highlights ──
const selRing = new THREE.Mesh(new THREE.RingGeometry(0.8, 0.96, 6, 1), new THREE.MeshBasicMaterial({ color: '#ffe066', side: THREE.DoubleSide }));
selRing.rotation.set(-Math.PI / 2, 0, Math.PI / 6); selRing.visible = false; scene.add(selRing);
const MAXDOTS = 80;
const dots = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 20), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 }), MAXDOTS);
dots.count = 0; dots.frustumCulled = false; scene.add(dots);
const rings = [];
function attackRing(k) {
  if (!rings[k]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.04, 6, 28), new THREE.MeshBasicMaterial({ color: '#ff4d4d' })); r.rotation.x = -Math.PI / 2; scene.add(r); rings[k] = r; }
  return rings[k];
}
function syncHighlights(s) {
  if (V.sel >= 0) { const [x, z] = V.tilePos(s, V.sel); selRing.position.set(x, HEIGHT[s.tiles[V.sel].t] + 0.03, z); selRing.visible = true; }
  else selRing.visible = false;
  let k = 0;
  for (const [i] of V.hl.move) {
    if (k >= MAXDOTS) break;
    const [x, z] = V.tilePos(s, i);
    dummy.position.set(x, HEIGHT[s.tiles[i].t] + 0.03, z); dummy.scale.set(1, 1, 1); dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
    dots.setMatrixAt(k++, dummy.matrix);
  }
  dots.count = k; dots.instanceMatrix.needsUpdate = true;
  rings.forEach(r => { r.visible = false; });
  V.hl.attack.forEach((t, j) => { const r = attackRing(j), [x, z] = V.tilePos(s, t.tile); r.position.set(x, HEIGHT[s.tiles[t.tile].t] + 0.05, z); r.visible = true; });
}

// ── DOM labels (city names, health bars, damage previews, floaters) ──
const labelPool = new Map();
const proj = new THREE.Vector3();
function screenOf(x, y, z) {
  proj.set(x, y, z).project(camera);
  return [(proj.x + 1) / 2 * V.w, (1 - proj.y) / 2 * V.h, proj.z < 1];
}
function label(key, cls, html) {
  let el = labelPool.get(key);
  if (!el) { el = document.createElement('div'); el.className = cls; labelsEl.appendChild(el); labelPool.set(key, el); el._html = ''; }
  if (el._html !== html) { el.innerHTML = html; el._html = html; }
  el._used = true;
  return el;
}
function place(el, sx, sy, ok) {
  el.style.display = ok && sx > -100 && sx < V.w + 100 && sy > -60 && sy < V.h + 60 ? '' : 'none';
  el.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px)`;
}
function syncLabels(s, now) {
  for (const el of labelPool.values()) el._used = false;
  const ex = s.players[s.human].explored;
  for (const c of s.cities) {
    if (!ex[c.tile]) continue;
    const [x, z] = V.tilePos(s, c.tile), col = c.owner >= 0 ? s.players[c.owner].color : '#888';
    const html = c.owner >= 0 ? `<i style="background:${col}">${c.level}</i>${c.name}` : 'Village';
    const el = label('c' + c.id, 'clabel', html);
    el.style.borderColor = c.owner >= 0 ? col : 'transparent';
    const [sx, sy, ok] = screenOf(x, HEIGHT[s.tiles[c.tile].t], z + 0.75);
    place(el, sx, sy, ok);
  }
  for (const u of s.units) {
    if (!ex[u.tile]) continue;
    const e = unitModels.get(u.id);
    if (!e) continue;
    const f = Math.max(0, u.hp) / FR.maxHp(u), col = f > 0.6 ? '#5cd68b' : f > 0.3 ? '#ffc94d' : '#ff6b6b';
    const ready = V.readyIds.has(u.id);
    const html = `<b style="width:${Math.round(f * 100)}%;background:${col}"></b>${u.rank ? `<em>${'★'.repeat(u.rank)}</em>` : ''}`;
    const el = label('u' + u.id, 'hpbar' + (ready ? ' ready' : ''), html);
    el.className = 'hpbar' + (ready ? ' ready' : '');
    const p = e.model.position, [sx, sy, ok] = screenOf(p.x, p.y + 1.22, p.z);
    place(el, sx, sy, ok && e.model.visible);
    const pv = V.hl.preview.get(u.id);
    if (pv) {
      const pel = label('p' + u.id, 'preview', pv.dmg >= u.hp ? '☠' : `-${pv.dmg}`);
      place(pel, sx, sy - 22, ok);
    }
  }
  for (const f of V.floaters) {
    const el = label('f' + f.id, 'floater', f.text);
    el.style.color = f.color;
    const [x, z] = V.tilePos(s, f.tile), t = (now - f.t0) / 1000;
    const [sx, sy, ok] = screenOf(x, HEIGHT[s.tiles[f.tile].t] + 0.9 + t * 0.6, z);
    place(el, sx, sy, ok);
    el.style.opacity = String(Math.max(0, 1 - t * t));
  }
  for (const [k, el] of labelPool) if (!el._used) { el.remove(); labelPool.delete(k); }
}

// ── Effects pass: one full-screen shader. FXAA, tilt-shift (close zoom only, never on units), depth ink edges that
//    fade with distance, a gentle warm/cool grade and a soft vignette. Unit pixels are marked with alpha 0. ──
const FS_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const compMat = new THREE.ShaderMaterial({
  uniforms: { tColor: { value: null }, tDepth: { value: null }, res: { value: new THREE.Vector2() }, cNear: { value: camera.near }, cFar: { value: camera.far },
    tilt: { value: 0 }, inkNear: { value: 30 }, inkFar: { value: 60 } },
  vertexShader: FS_VS,
  fragmentShader: `
    precision highp float;
    uniform sampler2D tColor; uniform highp sampler2D tDepth; uniform vec2 res; uniform float cNear, cFar, tilt, inkNear, inkFar;
    varying vec2 vUv;
    const vec3 LUMA = vec3(0.299, 0.587, 0.114);
    vec3 tex(vec2 uv) { return texture2D(tColor, uv).rgb; }
    // 1 / view depth: flat surfaces have zero Laplacian in screen space, so only real depth breaks draw ink
    float invZ(vec2 uv) { float z = texture2D(tDepth, uv).x * 2.0 - 1.0; return (cFar + cNear - z * (cFar - cNear)) / (2.0 * cNear * cFar); }
    vec3 fxaa(vec2 uv, vec2 px) {
      vec3 nw = tex(uv + vec2(-1.0, -1.0) * px), ne = tex(uv + vec2(1.0, -1.0) * px), sw = tex(uv + vec2(-1.0, 1.0) * px), se = tex(uv + vec2(1.0, 1.0) * px), m = tex(uv);
      float lnw = dot(nw, LUMA), lne = dot(ne, LUMA), lsw = dot(sw, LUMA), lse = dot(se, LUMA), lm = dot(m, LUMA);
      float lo = min(lm, min(min(lnw, lne), min(lsw, lse))), hi = max(lm, max(max(lnw, lne), max(lsw, lse)));
      vec2 dir = vec2(-((lnw + lne) - (lsw + lse)), (lnw + lsw) - (lne + lse));
      float red = max((lnw + lne + lsw + lse) * 0.03125, 1.0 / 128.0), rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + red);
      dir = clamp(dir * rcp, -8.0, 8.0) * px;
      vec3 a = 0.5 * (tex(uv + dir * (1.0 / 3.0 - 0.5)) + tex(uv + dir * (2.0 / 3.0 - 0.5)));
      vec3 b = a * 0.5 + 0.25 * (tex(uv - dir * 0.5) + tex(uv + dir * 0.5));
      float lb = dot(b, LUMA);
      return lb < lo || lb > hi ? a : b;
    }
    void main() {
      vec2 px = 1.0 / res;
      vec4 c0 = texture2D(tColor, vUv);
      vec3 col = fxaa(vUv, px);
      // Tilt-shift: blur grows toward the top and bottom edges, zero in the middle band and on units (alpha 0)
      float w = tilt * smoothstep(0.22, 0.5, abs(vUv.y - 0.5)) * c0.a;
      if (w > 0.01) {
        vec3 acc = col; float n = 1.0;
        for (int k = 0; k < 12; k++) {
          float a = float(k) * 2.39996, r = sqrt(float(k) + 0.5) * w * 1.6;
          vec2 o = vec2(cos(a), sin(a)) * r * px;
          vec4 sm = texture2D(tColor, vUv + o);
          acc += sm.rgb * sm.a; n += sm.a;   // don't smear units into the blur
        }
        col = mix(col, acc / n, min(1.0, w));
      }
      // Ink edges from depth, one pixel wide, fading out with distance
      float wz = invZ(vUv);
      float lap = abs(invZ(vUv - vec2(px.x, 0.0)) + invZ(vUv + vec2(px.x, 0.0)) + invZ(vUv - vec2(0.0, px.y)) + invZ(vUv + vec2(0.0, px.y)) - 4.0 * wz) / wz;
      float edge = smoothstep(0.008, 0.035, lap) * (1.0 - smoothstep(inkNear, inkFar, 1.0 / wz));
      col = mix(col, vec3(0.13, 0.1, 0.12), edge * 0.55);
      // Grade: cool lifted shadows, warm highlights, a touch more colour
      float l = dot(col, LUMA);
      col *= mix(vec3(0.93, 0.96, 1.05), vec3(1.035, 1.0, 0.955), smoothstep(0.15, 0.7, l));
      col = mix(vec3(dot(col, LUMA)), col, 1.06);
      // Soft vignette
      vec2 q = vUv - 0.5;
      col *= mix(0.84, 1.0, smoothstep(0.95, 0.35, length(q * vec2(1.0, 0.85))));
      gl_FragColor = vec4(col, 1.0);
    }`,
  depthTest: false, depthWrite: false,
});
const fsGeo = new THREE.BufferGeometry();
fsGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
fsGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
const postScene = new THREE.Scene(), postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quad = new THREE.Mesh(fsGeo, compMat); quad.frustumCulled = false; postScene.add(quad);
let rt = null;
function rebuildTarget() {
  if (rt) { rt.depthTexture.dispose(); rt.dispose(); }
  const v = renderer.getDrawingBufferSize(new THREE.Vector2());
  rt = new THREE.WebGLRenderTarget(v.x, v.y, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, stencilBuffer: false });
  rt.texture.generateMipmaps = false;
  rt.depthTexture = new THREE.DepthTexture(v.x, v.y);
  rt.depthTexture.type = THREE.UnsignedIntType;
  compMat.uniforms.tColor.value = rt.texture; compMat.uniforms.tDepth.value = rt.depthTexture;
  compMat.uniforms.res.value.set(v.x, v.y);
}
// Unit materials write alpha 0 into the effects target, so the tilt-shift leaves them sharp
const markCache = new Map();
function markUnit(mat) {
  let m = markCache.get(mat);
  if (!m) {
    m = mat.clone();
    m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace(/}\s*$/, '  gl_FragColor.a = 0.0;\n}'); };
    markCache.set(mat, m);
  }
  return m;
}
V.setPainterly = on => { V.painterly = on; localStorage.setItem(QKEY, on ? 'on' : 'off'); V.request(); };

// ── Camera ──
function mapBounds(s) { const [mx, mz] = V.tilePos(s, s.W * s.H - 1); return [SQ3 * s.W, mz]; }
function updateCamera() {
  const s = V.getState && V.getState();
  if (s) { const [bx, bz] = mapBounds(s); cam.target.x = Math.max(0, Math.min(bx, cam.target.x)); cam.target.z = Math.max(-1, Math.min(bz + 1, cam.target.z)); }
  // Furthest zoom keeps a unit (about 1.05 world units tall) at least 26 px high; the top test camera is exempt
  const minUnitDist = 1.05 * V.h / (26 * 2 * Math.tan(camera.fov * Math.PI / 360));
  cam.dist = Math.max(8, Math.min(V.camMode === 'top' ? 200 : Math.min(60, Math.max(14, minUnitDist)), cam.dist));
  camera.position.set(cam.target.x, cam.target.y + Math.sin(cam.pitch) * cam.dist, cam.target.z + Math.cos(cam.pitch) * cam.dist);
  camera.lookAt(cam.target);
  camera.updateMatrixWorld();   // labels project with this frame's camera, not the last one
  // Haze and effects follow the zoom: distant tiles fade into the haze; tilt-shift only when close
  scene.fog.near = cam.dist * 0.95; scene.fog.far = cam.dist * 2.6;
  const u = compMat.uniforms;
  u.tilt.value = Math.max(0, Math.min(1, (20 - cam.dist) / 9));
  borderUniforms.uDetail.value = Math.max(0, Math.min(1, (24 - cam.dist) / 8)); u.inkNear.value = cam.dist * 1.05; u.inkFar.value = cam.dist * 2;
}

// Shadows cover only the ground the camera sees (crisper than the whole map); refit when the view moves a lot
let shadowFit = { r: 0, x: 0, z: 0 };
const fitRay = new THREE.Raycaster(), fitNdc = new THREE.Vector2(), fitPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.3), fitHit = new THREE.Vector3();
function fitShadow(s) {
  const [bx, bz] = mapBounds(s);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [nx, ny] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    fitRay.setFromCamera(fitNdc.set(nx, ny), camera);
    if (!fitRay.ray.intersectPlane(fitPlane, fitHit)) fitHit.copy(fitRay.ray.direction).multiplyScalar(150).add(fitRay.ray.origin);
    x0 = Math.min(x0, fitHit.x); x1 = Math.max(x1, fitHit.x); z0 = Math.min(z0, fitHit.z); z1 = Math.max(z1, fitHit.z);
  }
  x0 = Math.max(x0, -2); x1 = Math.min(x1, bx + 2); z0 = Math.max(z0, -2); z1 = Math.min(z1, bz + 2);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = Math.max(4, Math.hypot(x1 - x0, z1 - z0) / 2 + 1.5);
  const f = shadowFit;
  if (f.r && Math.abs(r - f.r) < f.r * 0.15 && Math.hypot(cx - f.x, cz - f.z) < f.r * 0.12) return false;
  shadowFit = { r, x: cx, z: cz };
  const R = r * 1.15;   // slack so small pans don't refit every frame
  sun.target.position.set(cx, 0, cz); sun.position.copy(SUN_DIR).multiplyScalar(45).add(sun.target.position);
  Object.assign(sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 100 });
  sun.shadow.camera.updateProjectionMatrix(); sun.target.updateMatrixWorld();
  rim.position.set(cx + 12, 10, cz - 14); rim.target.position.set(cx, 0, cz); rim.target.updateMatrixWorld();
  return true;
}
V.centerOn = (s, i) => { const [x, z] = V.tilePos(s, i); cam.target.set(x, 0, z + 0.8); V.request(); };
// Show about 7 tiles across in portrait, ~9 rows tall in landscape
V.fitZoom = () => { const t = 2 * Math.tan(camera.fov * Math.PI / 360), a = V.w / V.h; cam.dist = Math.max(14, Math.min(46, a < 1 ? 9.5 / a / t : 12 / t)); };
// Fixed test cameras (?cam=game|close|top): normal game zoom on the capital, a close 3/4 view of it, a top-down overview
V.setCam = (mode, s) => {
  const cap = s.cities.find(c => c.owner === s.human && c.capital) || s.cities[0];
  V.camMode = mode; cam.pitch = 0.8;
  if (mode === 'top') {
    const [bx, bz] = mapBounds(s), t = Math.tan(camera.fov * Math.PI / 360), a = V.w / V.h;
    cam.pitch = 1.45; cam.target.set(bx / 2, 0, bz / 2);
    cam.dist = Math.max((bz + 2) / 2 / t, (bx + 2) / 2 / t / a) + 1;
  } else {
    V.fitZoom();
    if (mode === 'close') cam.dist = 9;
    if (cap) V.centerOn(s, cap.tile);
  }
  V.request();
};
V.getCam = () => ({ x: cam.target.x, z: cam.target.z, dist: cam.dist, pitch: cam.pitch });
V.resize = function () {
  V.w = window.innerWidth; V.h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, PR_STEPS[prStep]));
  renderer.setSize(V.w, V.h, false);
  camera.aspect = V.w / V.h; camera.updateProjectionMatrix();
  rebuildTarget(); V.request();
};
window.addEventListener('resize', V.resize);

// ── Render loop (on demand) ──
let lastSigCheck = '';
let renderedCbs = [], unitSig = '', lastT = 0, slowFrames = 0, prStep = 0;
const PR_STEPS = [COARSE ? 1.6 : 1.5, 1.3, 1.0];
function frame() {
  const now = performance.now();   // same clock the animations start on
  V.raf = 0;
  const s = V.getState && V.getState();
  V.anims = V.anims.filter(a => now - a.t0 < a.dur + 30);
  V.floaters = V.floaters.filter(f => now - f.t0 < 1000);
  renderer.info.reset();
  updateCamera();
  FR.terrainUniforms.uTime.value = now / 1000;   // water foam and shimmer move only while frames are drawn
  if (s) {
    const sg = signature(s);
    if (sg !== sig) { sig = sg; const t0 = performance.now(); buildStatic(s); V.stats.staticMs = performance.now() - t0; }
    syncUnits(s, now); syncHighlights(s); syncLabels(s, now);
    let us = FR.styleVersion + ';';
    for (const u of s.units) us += u.id + ':' + u.tile + ',';
    if (fitShadow(s) || us !== unitSig || V.anims.length) { unitSig = us; renderer.shadowMap.needsUpdate = true; }
  }
  // Step the pixel ratio down (cap → 1.3 → 1.0) if back-to-back frames stay slow
  if (lastT && now - lastT < 100) {
    slowFrames = now - lastT > 24 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
    if (slowFrames > 40 && prStep < PR_STEPS.length - 1) { prStep++; slowFrames = 0; V.resize(); }
  }
  lastT = now;
  if (V.painterly) {
    renderer.setRenderTarget(rt); renderer.render(scene, camera);
    renderer.setRenderTarget(null); renderer.render(postScene, postCam);
  } else { renderer.setRenderTarget(null); renderer.render(scene, camera); }
  const st = V.stats;
  st.frameMs = performance.now() - now; st.calls = renderer.info.render.calls; st.tris = renderer.info.render.triangles; st.frames++;
  if (dbgEl) dbgEl.textContent = `frame ${st.frameMs.toFixed(1)} ms (cpu)\ncalls ${st.calls}\ntris ${(st.tris / 1000).toFixed(1)}k\nstatic ${st.staticMs.toFixed(1)} ms\nunits ${unitModels.size}`;
  if (s && renderedCbs.length) { const cbs = renderedCbs; renderedCbs = []; cbs.forEach(f => f()); }
  if (V.anims.length || V.floaters.length) V.request();
}
// Test hooks: run a callback after the next complete frame; time N frames while panning (GPU work included)
V.whenRendered = f => { renderedCbs.push(f); V.request(); };
V.bench = (n, panStep) => {
  const gl = renderer.getContext(), px = new Uint8Array(4), times = [];
  const t0x = cam.target.x;
  for (const c of chunks.values()) c.sig = 'x';
  sig = ''; frame();   // time one full rebuild, terrain chunks included
  const fullMs = V.stats.staticMs;
  sig = ''; frame();   // and a typical turn rebuild (chunks unchanged)
  for (let k = 0; k < n; k++) {
    cam.target.x = t0x + Math.sin(k / n * Math.PI * 2) * (panStep || 3);
    const t = performance.now();
    frame();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);   // wait for the GPU
    times.push(performance.now() - t);
  }
  cam.target.x = t0x; frame();
  times.sort((a, b) => a - b);
  const avg = times.reduce((a, b) => a + b, 0) / n;
  return { frames: n, avgMs: +avg.toFixed(2), p95Ms: +times[Math.floor(n * 0.95)].toFixed(2), maxMs: +times[n - 1].toFixed(2), calls: V.stats.calls, tris: V.stats.tris, staticMs: +V.stats.staticMs.toFixed(2), fullRebuildMs: +fullMs.toFixed(2), units: unitModels.size, pixelRatio: renderer.getPixelRatio(), painterly: V.painterly };
};
V.request = () => { if (!V.raf) V.raf = requestAnimationFrame(frame); };
V.invalidate = () => { sig = ''; V.request(); };
V.animMove = (uid, from, to) => { V.anims = V.anims.filter(a => a.uid !== uid); V.anims.push({ uid, from, to, kind: 'move', t0: performance.now(), dur: 330 }); V.request(); };
V.animLunge = (uid, from, to) => { V.anims = V.anims.filter(a => a.uid !== uid); V.anims.push({ uid, from, to, kind: 'lunge', t0: performance.now(), dur: 330 }); V.request(); };
let floatId = 0;
V.float = (tile, text, color) => { V.floaters.push({ id: floatId++, tile, text, color: color || '#fff', t0: performance.now() }); V.request(); };

// ── Input: tap, drag to pan, pinch / wheel to zoom ──
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pick(sx, sy) {
  const s = V.getState && V.getState();
  if (!s || !tiles) return -1;
  ndc.set(sx / V.w * 2 - 1, -(sy / V.h) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const models = [];
  for (const e of unitModels.values()) if (e.model.visible) models.push(e.model);
  const hu = ray.intersectObjects(models, true)[0];
  if (hu) { let o = hu.object; while (o && o.userData.tile === undefined) o = o.parent; if (o) return o.userData.tile; }
  const ht = ray.intersectObject(tiles)[0];
  const hp = props && props.peaks ? ray.intersectObject(props.peaks)[0] : null;   // tapping a peak selects its mountain
  if (hp && (!ht || hp.distance < ht.distance)) return props.peakTiles[hp.instanceId];
  return ht ? ht.instanceId : -1;
}
V.pick = pick;   // test hook
const ptrs = new Map();
let pan = null, pinch = null, dragged = false;
function worldPerPixel() { return 2 * cam.dist * Math.tan(camera.fov * Math.PI / 360) / V.h; }
canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 1) { pan = { x: e.clientX, y: e.clientY, tx: cam.target.x, tz: cam.target.z }; dragged = false; }
  else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, dist: cam.dist }; dragged = true; }
});
canvas.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && ptrs.size >= 2) {
    const [a, b] = [...ptrs.values()];
    cam.dist = pinch.dist * pinch.d / (Math.hypot(a.x - b.x, a.y - b.y) || 1); V.request();
  } else if (pan) {
    const dx = e.clientX - pan.x, dy = e.clientY - pan.y;
    if (!dragged && Math.hypot(dx, dy) > 8) dragged = true;
    if (dragged) { const k = worldPerPixel(); cam.target.x = pan.tx - dx * k; cam.target.z = pan.tz - dy * k / Math.sin(cam.pitch); V.request(); }
  }
});
function endPointer(e) {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId);
  if (ptrs.size === 0) {
    if (!dragged && pan && e.type === 'pointerup' && V.onTap) V.onTap(pick(e.clientX, e.clientY));
    pan = null; pinch = null;
  } else if (ptrs.size === 1) { const [p] = [...ptrs.values()]; pan = { x: p.x, y: p.y, tx: cam.target.x, tz: cam.target.z }; pinch = null; }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', e => { e.preventDefault(); cam.dist *= Math.exp(e.deltaY * 0.0012); V.request(); }, { passive: false });

V.resize();
})();
