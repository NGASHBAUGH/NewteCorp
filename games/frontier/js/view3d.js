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
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.info.autoReset = false;
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;   // r128 look: no output conversion
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#163049');
scene.fog = new THREE.Fog('#163049', 55, 120);
const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 200);
const cam = { target: new THREE.Vector3(), dist: 16, pitch: 0.8 };
V.camera = camera; V.scene = scene; V.renderer = renderer;

const LI = window.FR_LIGHT || 1;   // r155+ light units: π matches r128's brightness
scene.add(new THREE.HemisphereLight('#ffeacc', '#3d3560', 0.42 * LI));
const sun = new THREE.DirectionalLight('#ffd6a0', 0.72 * LI);
sun.castShadow = true;
sun.shadow.mapSize.set(COARSE ? 1024 : 2048, COARSE ? 1024 : 2048);
sun.shadow.bias = -0.0015;
scene.add(sun, sun.target);
const rim = new THREE.DirectionalLight('#5fd3e0', 0.28 * LI);
scene.add(rim, rim.target);

// ── Map geometry helpers ──
const HEIGHT = FR.TILE_H;   // terrain heights (terrain.js)
V.tilePos = FR.tileXZ;
V.tileTop = (s, i, ex) => ex === false ? HEIGHT.fog : HEIGHT[s.tiles[i].t];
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
  if (staticGroup) { scene.remove(staticGroup); staticGroup.traverse(o => { if (o.isInstancedMesh) o.dispose(); else if (o.userData.ownGeo) { o.geometry.dispose(); o.material.dispose(); } }); }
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

  // Territory borders: ribbons along edges where ownership changes
  const pos = [], cols = [];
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
      [0, 1, 2, 0, 2, 3].forEach(v => { pos.push(q[v][0], y, q[v][1]); cols.push(tmpC.r, tmpC.g, tmpC.b); });
    }
  }
  if (pos.length) {
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    bg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    const bm = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    bm.userData.ownGeo = true;
    staticGroup.add(bm);
  }

  // Shadow camera covers the whole map
  const [mx, mz] = V.tilePos(s, g.N - 1), cx = mx / 2, cz = mz / 2, R = Math.max(mx, mz) * 0.75 + 3;
  sun.position.set(cx - 10, 22, cz + 14); sun.target.position.set(cx, 0, cz);
  Object.assign(sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 80 });
  sun.shadow.camera.updateProjectionMatrix();
  rim.position.set(cx + 12, 10, cz - 14); rim.target.position.set(cx, 0, cz);
}

// ── Units ──
const unitModels = new Map();
function syncUnits(s, now) {
  const ex = s.players[s.human].explored, alive = new Set();
  for (const u of s.units) {
    alive.add(u.id);
    let e = unitModels.get(u.id);
    if (!e || e.type !== u.type || e.ver !== FR.styleVersion) {
      if (e) { scene.remove(e.model); FR.disposeUnitModel(e.model); }
      const P = s.players[u.owner];
      e = { model: FR.buildUnitModel(u.type, P.civ, P.color), type: u.type, ver: FR.styleVersion };
      unitModels.set(u.id, e); scene.add(e.model);
    }
    e.model.visible = !!ex[u.tile];
    const [x, z] = V.tilePos(s, u.tile);
    let px = x, pz = z, py = HEIGHT[s.tiles[u.tile].t], face = 0;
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
      }
      e.model.visible = !!(ex[u.tile] || ex[an.from]);
    }
    e.model.position.set(px, py, pz);
    e.model.rotation.y = an ? face : 0;
    const done = s.cur === s.human && u.owner === s.human && u.moved && u.attacked;
    e.model.userData.body.position.y = 0;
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

// ── Painterly post-process (shares its look with the Wyoming Wrangler shader) ──
const FS_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const compMat = new THREE.ShaderMaterial({
  uniforms: { tColor: { value: null }, tDepth: { value: null }, res: { value: new THREE.Vector2() }, cNear: { value: camera.near }, cFar: { value: camera.far }, radius: { value: 1 } },
  vertexShader: FS_VS,
  fragmentShader: `
    uniform sampler2D tColor; uniform sampler2D tDepth; uniform vec2 res; uniform float cNear; uniform float cFar; uniform float radius;
    varying vec2 vUv;
    float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
    float vnoise(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.0-2.0*f);
      return mix(mix(hash(i), hash(i+vec2(1.0,0.0)), f.x), mix(hash(i+vec2(0.0,1.0)), hash(i+vec2(1.0,1.0)), f.x), f.y); }
    float invDepth(vec2 uv){ float z = texture2D(tDepth, uv).x*2.0-1.0; return (cFar + cNear - z*(cFar-cNear)) / (2.0*cNear*cFar); }
    void sector(vec2 uv, vec2 off, vec2 px, inout vec3 best, inout float bestVar){
      vec3 m = vec3(0.0); vec3 s = vec3(0.0);
      for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) {
        vec3 c = texture2D(tColor, uv + (off + vec2(float(i), float(j)))*px).rgb; m += c; s += c*c;
      }
      m /= 9.0; s = abs(s/9.0 - m*m);
      float v = s.r + s.g + s.b;
      if (v < bestVar) { bestVar = v; best = m; }
    }
    void main(){
      vec2 px = radius / res, fc = gl_FragCoord.xy;
      vec2 wob = (vec2(vnoise(fc*0.09), vnoise(fc*0.09 + 31.0)) - 0.5) * 2.0 * px;
      vec2 uv = vUv + wob;
      vec3 col = vec3(0.0); float bv = 1e9;
      sector(uv, vec2(-2.0,-2.0), px, col, bv); sector(uv, vec2(0.0,-2.0), px, col, bv);
      sector(uv, vec2(-2.0, 0.0), px, col, bv); sector(uv, vec2(0.0, 0.0), px, col, bv);
      float lw = max(1.0, res.y / 900.0);
      vec2 e = lw / res, jit = (vec2(vnoise(fc*0.05), vnoise(fc*0.05 + 17.0)) - 0.5) * 1.2 / res;
      float wc = invDepth(vUv + jit);
      float lap = abs(invDepth(vUv+jit-vec2(e.x,0.0)) + invDepth(vUv+jit+vec2(e.x,0.0)) + invDepth(vUv+jit-vec2(0.0,e.y)) + invDepth(vUv+jit+vec2(0.0,e.y)) - 4.0*wc) / wc;
      float edge = smoothstep(0.006, 0.03, lap) * (0.7 + 0.3*vnoise(fc*0.03));
      float l = dot(col, vec3(0.299,0.587,0.114));
      col *= mix(vec3(0.66,0.80,1.02), vec3(1.06,1.0,0.9), smoothstep(0.1, 0.6, l));
      float l2 = dot(col, vec3(0.299,0.587,0.114));
      col = mix(vec3(l2), col, 1.15);
      col = (col - 0.5) * 1.06 + 0.5;
      col = mix(col, vec3(0.08,0.05,0.11), edge * 0.85);
      col *= 0.94 + 0.08 * (vnoise(fc*0.8)*0.5 + vnoise(fc*0.25)*0.5);
      vec2 q = vUv - 0.5;
      col = mix(col * vec3(0.45,0.35,0.55), col, smoothstep(0.95, 0.3, length(q*vec2(1.0,0.9))));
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
  compMat.uniforms.radius.value = COARSE ? 0.8 : 1;
}
V.setPainterly = on => { V.painterly = on; localStorage.setItem(QKEY, on ? 'on' : 'off'); V.request(); };

// ── Camera ──
function mapBounds(s) { const [mx, mz] = V.tilePos(s, s.W * s.H - 1); return [SQ3 * s.W, mz]; }
function updateCamera() {
  const s = V.getState && V.getState();
  if (s) { const [bx, bz] = mapBounds(s); cam.target.x = Math.max(0, Math.min(bx, cam.target.x)); cam.target.z = Math.max(-1, Math.min(bz + 1, cam.target.z)); }
  cam.dist = Math.max(8, Math.min(V.camMode === 'top' ? 200 : 60, cam.dist));
  camera.position.set(cam.target.x, cam.target.y + Math.sin(cam.pitch) * cam.dist, cam.target.z + Math.cos(cam.pitch) * cam.dist);
  camera.lookAt(cam.target);
  camera.updateMatrixWorld();   // labels project with this frame's camera, not the last one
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
    scene.fog.near = 55 + cam.dist; scene.fog.far = 120 + cam.dist;   // the overview sits far back; keep it out of the haze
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
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, COARSE ? 1.6 : 1.5));
  renderer.setSize(V.w, V.h, false);
  camera.aspect = V.w / V.h; camera.updateProjectionMatrix();
  rebuildTarget(); V.request();
};
window.addEventListener('resize', V.resize);

// ── Render loop (on demand) ──
let lastSigCheck = '';
let renderedCbs = [];
function frame() {
  const now = performance.now();   // same clock the animations start on
  V.raf = 0;
  const s = V.getState && V.getState();
  V.anims = V.anims.filter(a => now - a.t0 < a.dur + 30);
  V.floaters = V.floaters.filter(f => now - f.t0 < 1000);
  renderer.info.reset();
  updateCamera();
  if (s) {
    const sg = signature(s);
    if (sg !== sig) { sig = sg; const t0 = performance.now(); buildStatic(s); V.stats.staticMs = performance.now() - t0; }
    syncUnits(s, now); syncHighlights(s); syncLabels(s, now);
  }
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
