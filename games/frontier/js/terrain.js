/* Frontier Realms — diorama terrain. Each hex is a bevelled slab with gently bumped top, colours blended into its
   neighbours, sand where land meets water, and earthy skirts where the ground drops away. Built per chunk of
   tiles as one vertex-coloured mesh (one draw call each) with occlusion baked into the colours.
   Props (trees, hill mounds, mountain peaks, clouds over unexplored land) are instanced. */
(function () {
'use strict';
const FR = window.FR, SQ3 = Math.sqrt(3);
const TH = FR.TILE_H = { water: 0.08, plains: 0.28, forest: 0.3, hills: 0.4, mountain: 0.44, fog: 0.52 };
const CHUNK = 8;
const col = h => new THREE.Color(h);
const PAL = {
  plains: [col('#a9c45c'), col('#94b24d')], forest: [col('#6f9a48'), col('#638b40')], hills: [col('#a88a55'), col('#957a4a')],
  mountain: [col('#9a958f'), col('#8a857f')], water: [col('#4a97ad'), col('#4a97ad')], fog: [col('#c3ceda'), col('#c9d3de')],
  sand: col('#e2cf98'), shallow: col('#4a97ad'), deep: col('#245d88'),
  skirtTop: col('#8a6a48'), skirtBot: col('#4f3a2c'), strata: col('#6e5a4a'), fogSide: col('#aab6c4'), fogSideBot: col('#8e9bab'),
};
const CORN = [];
for (let k = 0; k < 6; k++) { const a = Math.PI / 180 * (60 * k - 30); CORN.push([Math.cos(a), Math.sin(a)]); }
// 12 points round a hexagon of corner radius r: even = corner k, odd = middle of edge k
const RING12 = r => Array.from({ length: 12 }, (_, j) => {
  const k = j >> 1, a = CORN[k], b = CORN[(k + 1) % 6];
  return j & 1 ? [(a[0] + b[0]) / 2 * r, (a[1] + b[1]) / 2 * r] : [a[0] * r, a[1] * r];
});
const RA = CORN.map(([x, z]) => [x * 0.33, z * 0.33]), RB = RING12(0.66), RO = RING12(0.93), RE = RING12(1.0);
const BEVEL = 0.04, BOTTOM = -0.35;

FR.tileXZ = (s, i) => { const c = i % s.W, r = (i / s.W) | 0; return [SQ3 * (c + 0.5 * (r & 1)), 1.5 * r]; };

// Smooth value noise (deterministic, position only)
function h2(x, z) { let n = Math.imul((x | 0) + 7919 * (z | 0), 2654435761) ^ 0x5bd1e995; n ^= n >>> 15; n = Math.imul(n, 2246822519); n ^= n >>> 13; return (n >>> 0) / 4294967296; }
function noise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = h2(xi, zi), b = h2(xi + 1, zi), c = h2(xi, zi + 1), d = h2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
FR.noise2 = noise;
// Height bump on the inner top: zero at the centre (units, cities stand there) and at the outer ring (edges meet cleanly)
const bump = (x, z, r) => r <= 0 || r >= 0.93 ? 0 : (noise(x * 1.7, z * 1.7) - 0.5) * 0.04 * Math.sin(Math.PI * r / 0.93);

function kindOf(s, ex, i) { return i < 0 ? null : ex[i] ? s.tiles[i].t : 'fog'; }
function topOf(kind) { return TH[kind]; }
function edgeOf(kind) { return kind === 'water' ? TH.water : kind === 'fog' ? TH.fog - 0.02 : TH[kind] - BEVEL; }

// Colour of a tile's ground at a point (mottled), with a light owner tint on land
const tmp = new THREE.Color(), tmp2 = new THREE.Color();
function ground(kind, x, z, out) {
  const p = PAL[kind], m = kind === 'plains' ? noise(x * 0.8, z * 0.8) : noise(x * 1.4 + 9, z * 1.4) * 0.7;
  return out.copy(p[0]).lerp(p[1], Math.min(1, Math.max(0, (m - 0.2) * 1.7)));
}

// Explored land tile centres within 2 tiles of i (for water colour and the foam band)
function nearLand(s, ex, g, i) {
  const out = [];
  for (const a of g.nb[i]) for (const j of [a, ...g.nb[a]]) if (ex[j] && s.tiles[j].t !== 'water' && !out.some(p => p.j === j)) { const [lx, lz] = FR.tileXZ(s, j); out.push({ j, lx, lz }); }
  return out;
}
// Distance from a point to the nearest of those land tiles' edges
function coastDist(near, x, z) {
  let d2 = 15.21;   // (3 + 0.9)^2
  for (let k = 0; k < near.length; k++) { const dx = x - near[k].lx, dz = z - near[k].lz, q = dx * dx + dz * dz; if (q < d2) d2 = q; }
  return Math.max(0, Math.sqrt(d2) - 0.9);
}

/* Build one chunk's geometry. tint(i) returns an owner colour or null. */
function buildChunk(s, ex, cx, cz, tint) {
  const g = FR.geo(s.W, s.H);
  const r0 = cz * CHUNK, r1 = Math.min(s.H, r0 + CHUNK), q0 = cx * CHUNK, q1 = Math.min(s.W, q0 + CHUNK);
  const cap = (r1 - r0) * (q1 - q0) * 150 * 3;   // 72 top + at most 72 skirt triangles per tile
  const P = new Float32Array(cap * 3), Cc = new Float32Array(cap * 3), Nn = new Float32Array(cap * 3), D = new Float32Array(cap);
  let n3 = 0, n1 = 0;
  const put = (v, cv, nx, ny, nz) => {
    P[n3] = v[0]; P[n3 + 1] = v[1]; P[n3 + 2] = v[2];
    Cc[n3] = cv[0]; Cc[n3 + 1] = cv[1]; Cc[n3 + 2] = cv[2];
    Nn[n3] = nx; Nn[n3 + 1] = ny; Nn[n3 + 2] = nz; n3 += 3;
  };
  const c0 = new THREE.Color(), c1 = new THREE.Color(), c2 = new THREE.Color(), c3 = new THREE.Color(), c4 = new THREE.Color();
  // add one triangle, flipped if needed so it faces `face` (a direction) — tops face up, skirts face out
  function tri(a, b, c, ca, cb, cc, da, db, dc, fx, fy, fz) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    let l = Math.hypot(nx, ny, nz) || 1;
    if (nx * fx + ny * fy + nz * fz < 0) { const tb = b; b = c; c = tb; const tc = cb; cb = cc; cc = tc; const td = db; db = dc; dc = td; l = -l; }
    const ux2 = nx / l, uy2 = ny / l, uz2 = nz / l;   // flat facet normal (crisp bevel edges)
    put(a, ca, ux2, uy2, uz2); put(b, cb, ux2, uy2, uz2); put(c, cc, ux2, uy2, uz2);
    D[n1++] = da; D[n1++] = db; D[n1++] = dc;
  }
  for (let row = r0; row < r1; row++) for (let cl = q0; cl < q1; cl++) {
    const i = row * s.W + cl, kind = kindOf(s, ex, i), [x, z] = FR.tileXZ(s, i), top = topOf(kind), edge = edgeOf(kind);
    const land = kind !== 'water' && kind !== 'fog', water = kind === 'water', fog = kind === 'fog';
    const nk = g.nbd[i].map(n => kindOf(s, ex, n));
    const tc = land ? tint(i) : null;
    const base = (px, pz, out) => { ground(kind, px, pz, out); if (tc) out.lerp(tc, 0.12); return out; };
    const nbCol = (k, px, pz, out) => {   // colour this tile blends toward across edge k (own colour if no blending)
      const n = nk[k];
      if (fog || !n || n === 'fog' || water) return base(px, pz, out);
      if (land && n === 'water') return out.copy(PAL.sand);
      ground(n, px, pz, out); const t2 = tint(g.nbd[i][k]); if (t2 && n !== 'water') out.lerp(t2, 0.12);
      return out;
    };
    const near = water ? nearLand(s, ex, g, i) : null;
    const cd = (px, pz) => water ? coastDist(near, px, pz) : -1;   // -1 marks land for the water shader
    const waterCol = (px, pz, out) => { const d = cd(px, pz); return out.copy(PAL.shallow).lerp(PAL.deep, Math.min(1, Math.max(0, (d - 0.1) / 1.0))); };
    const higher = k => nk[k] && edgeOf(nk[k]) > edge + 0.03;
    // Vertex builders → [pos, colour, coastDist]
    const V = (px, pz, y, c, d) => ({ p: [x + px, y, z + pz], c: [c.r, c.g, c.b], d });
    const center = V(0, 0, top, water ? waterCol(x, z, c0) : base(x, z, c0), cd(x, z));
    const ra = RA.map(([px, pz]) => {
      const r = Math.hypot(px, pz), y = top + (land ? bump(x + px, z + pz, r) : 0);
      const c = water ? waterCol(x + px, z + pz, c0) : base(x + px, z + pz, c0);
      if (kind === 'forest') c.multiplyScalar(0.9);                 // shade under the canopy
      if (kind === 'mountain') c.multiplyScalar(0.88);              // crease at the foot of the peak
      return V(px, pz, y, c, cd(x + px, z + pz));
    });
    const blendAt = (j, px, pz, out) => {   // colour where tiles meet: even j = corner (3 tiles), odd j = edge middle (2)
      const own = base(px, pz, c1);
      if (water) return waterCol(px, pz, out);
      if (j & 1) return out.copy(own).lerp(nbCol(j >> 1, px, pz, c2), 0.5);
      const ka = (j >> 1) + 5, kb = j >> 1;   // the two edges meeting at corner j/2
      const a = nbCol(ka % 6, px, pz, c2), b = nbCol(kb, px, pz, c3);
      return out.copy(own).add(a).add(b).multiplyScalar(1 / 3);
    };
    const wet = j => land && (j & 1 ? nk[j >> 1] === 'water' : nk[((j >> 1) + 5) % 6] === 'water' || nk[j >> 1] === 'water');
    const rb = RB.map(([px, pz], j) => {
      const r = Math.hypot(px, pz), y = top + (land ? bump(x + px, z + pz, r) : 0);
      const c = water ? waterCol(x + px, z + pz, c0) : base(x + px, z + pz, c0);
      if (wet(j)) c.lerp(PAL.sand, 0.3);
      return V(px, pz, y, c, cd(x + px, z + pz));
    });
    const ro = RO.map(([px, pz], j) => {
      const e = blendAt(j, x + px, z + pz, c4);
      const c = water ? e : wet(j) ? base(x + px, z + pz, c0).lerp(PAL.sand, 0.85) : base(x + px, z + pz, c0).lerp(e, 0.6);
      const k1 = j & 1 ? j >> 1 : (j >> 1) + 5, k2 = j >> 1;
      if (land && (higher(k1 % 6) || higher(k2))) c.multiplyScalar(0.92);
      return V(px, pz, top, c, cd(x + px, z + pz));
    });
    const re = RE.map(([px, pz], j) => {
      const c = blendAt(j, x + px, z + pz, c4);
      const k1 = j & 1 ? j >> 1 : (j >> 1) + 5, k2 = j >> 1;
      if (land && (higher(k1 % 6) || higher(k2))) c.multiplyScalar(0.82);   // crease against higher ground
      return V(px, pz, edge, c, cd(x + px, z + pz));
    });
    const T = (a, b, c) => tri(a.p, b.p, c.p, a.c, b.c, c.c, a.d, b.d, c.d, 0, 1, 0);
    for (let k = 0; k < 6; k++) T(center, ra[k], ra[(k + 1) % 6]);
    for (let k = 0; k < 6; k++) {
      const a0 = ra[k], a1 = ra[(k + 1) % 6], b0 = rb[2 * k], bm = rb[2 * k + 1], b1 = rb[(2 * k + 2) % 12];
      T(a0, b0, bm); T(a0, bm, a1); T(a1, bm, b1);
    }
    for (let j = 0; j < 12; j++) {
      const j2 = (j + 1) % 12;
      T(rb[j], ro[j], ro[j2]); T(rb[j], ro[j2], rb[j2]);
      T(ro[j], re[j], re[j2]); T(ro[j], re[j2], ro[j2]);
    }
    // Skirts on edges facing lower ground, water or the map edge
    for (let k = 0; k < 6; k++) {
      const n = nk[k], nEdge = n ? edgeOf(n) : -Infinity;
      if (n && nEdge >= edge - 0.001) continue;
      const bottom = n ? Math.max(BOTTOM, nEdge - 0.03) : BOTTOM, drop = edge - bottom;
      const ox = (CORN[k][0] + CORN[(k + 1) % 6][0]) / 2, oz = (CORN[k][1] + CORN[(k + 1) % 6][1]) / 2;
      const ys = drop > 0.16 ? [edge, edge - 0.07, edge - 0.11, bottom] : [edge, bottom];
      const sideTop = fog ? PAL.fogSide : PAL.skirtTop, sideBot = fog ? PAL.fogSideBot : PAL.skirtBot;
      const colAtY = (y, r) => {
        if (ys.length === 4 && (r === 1 || r === 2)) { const q = fog ? sideTop : PAL.strata, m = fog ? 0.95 : 1; return [q.r * m, q.g * m, q.b * m]; }
        const f = Math.min(1, (edge - y) / 0.6), m = y === bottom && !n ? 0.8 : 1;   // darker at the very bottom of the island
        return [(sideTop.r + (sideBot.r - sideTop.r) * f) * m, (sideTop.g + (sideBot.g - sideTop.g) * f) * m, (sideTop.b + (sideBot.b - sideTop.b) * f) * m];
      };
      const pts = [re[2 * k], re[2 * k + 1], re[(2 * k + 2) % 12]];
      for (let r = 0; r + 1 < ys.length; r++) for (let q = 0; q < 2; q++) {
        const A = pts[q].p, B = pts[q + 1].p;
        const a0 = [A[0], ys[r], A[2]], b0 = [B[0], ys[r], B[2]], a1 = [A[0], ys[r + 1], A[2]], b1 = [B[0], ys[r + 1], B[2]];
        const ct = colAtY(ys[r], r), cb = colAtY(ys[r + 1], r + 1);
        tri(a0, b0, b1, ct, ct, cb, -1, -1, -1, ox, 0, oz); tri(a0, b1, a1, ct, cb, cb, -1, -1, -1, ox, 0, oz);
      }
    }
  }
  if (!n1) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P.slice(0, n3), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(Cc.slice(0, n3), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(Nn.slice(0, n3), 3));
  geo.setAttribute('coast', new THREE.BufferAttribute(D.slice(0, n1), 1));
  // Bounding sphere from the chunk's extent (cheaper than scanning every vertex)
  const [ax, az] = FR.tileXZ(s, r0 * s.W + q0), [bx, bz] = FR.tileXZ(s, (r1 - 1) * s.W + q1 - 1);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3((ax + bx) / 2, 0.1, (az + bz) / 2), Math.hypot(bx - ax + 2.2, bz - az + 2.2, 1) / 2 + 0.6);
  return geo;
}

// Ground height under a point inside tile i (props sit on it)
function surfaceY(s, ex, i, x, z) {
  const kind = kindOf(s, ex, i), [cx, cz] = FR.tileXZ(s, i), r = Math.hypot(x - cx, z - cz);
  return topOf(kind) + (kind !== 'water' && kind !== 'fog' ? bump(x, z, r) : 0);
}

// Toon material that also uses vertex colours (the peaks' light and dark faces)
let VCM = null;
const vcMat = () => VCM || (VCM = new THREE.MeshToonMaterial({ color: '#ffffff', vertexColors: true, gradientMap: FR.toonRamp }));
// Terrain material: toon shading plus, on water (coast >= 0), a cream foam band along the shore with a gently
// moving edge and a faint shimmer. uTime only advances while frames are already being drawn.
FR.terrainUniforms = { uTime: { value: 0 } };
FR.terrainMat = () => {
  if (FR._terrainMat) return FR._terrainMat;
  const m = new THREE.MeshToonMaterial({ color: '#ffffff', vertexColors: true, gradientMap: FR.toonRamp });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = FR.terrainUniforms.uTime;
    sh.vertexShader = 'attribute float coast;\nvarying float vCoast;\nvarying vec3 vWPos;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n  vCoast = coast;\n  vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'uniform float uTime;\nvarying float vCoast;\nvarying vec3 vWPos;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  if (vCoast >= 0.0) {
    float wob = sin(vWPos.x * 2.1 + uTime * 0.9) * 0.5 + sin(vWPos.z * 2.7 - uTime * 0.7) * 0.5;
    float edge = 0.085 + 0.025 * wob;
    float foam = 1.0 - smoothstep(edge, edge + 0.045, vCoast);
    float glint = sin(vWPos.x * 3.1 + vWPos.z * 1.3 + uTime * 1.3) * sin(vWPos.z * 2.6 - vWPos.x * 0.7 - uTime);
    diffuseColor.rgb *= 1.0 + 0.05 * glint * smoothstep(0.1, 0.6, vCoast);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.957, 0.945, 0.902), foam * 0.9);
  }`);
  };
  return (FR._terrainMat = m);
};

// Shared prop geometry
const PG = {};
function propGeo() {
  if (PG.trunk) return PG;
  PG.trunk = new THREE.CylinderGeometry(0.7, 1, 1, 5).translate(0, 0.5, 0);
  PG.crown = new THREE.SphereGeometry(1, 7, 5);
  PG.cypress = new THREE.ConeGeometry(1, 1, 6).translate(0, 0.5, 0);
  PG.mound = new THREE.SphereGeometry(1, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2);
  PG.cloud = new THREE.SphereGeometry(1, 9, 6);
  // Faceted peak: alternate faces light and dark rock (multiplied by the per-instance colour)
  const peak = new THREE.ConeGeometry(1, 1, 6, 2).toNonIndexed().translate(0, 0.5, 0);
  const pc = [], pos = peak.attributes.position;
  for (let f = 0; f < pos.count / 3; f++) {
    const cxz = [0, 1, 2].reduce((a, v) => [a[0] + pos.getX(f * 3 + v), a[1] + pos.getZ(f * 3 + v)], [0, 0]);
    const lit = Math.cos(Math.atan2(cxz[1], cxz[0]) + 2.4) > 0 ? 1 : 0.8;   // faces turned from the sun read darker
    for (let v = 0; v < 3; v++) pc.push(lit, lit, lit);
  }
  peak.setAttribute('color', new THREE.Float32BufferAttribute(pc, 3));
  peak.computeVertexNormals();
  PG.peak = peak;
  // Snow cap: the top of the same cone, with a ragged lower edge
  PG.snow = new THREE.ConeGeometry(1, 1, 6, 1).translate(0, 0.5, 0);
  return PG;
}

/* Instanced props for the explored map. thash(i) gives per-tile variety. Returns { meshes, peakTiles } */
function buildProps(s, ex, thash, mat) {
  const g = propGeo(), L = { trunk: [], crown: [], cypress: [], mound: [], peak: [], snow: [], cloud: [] }, peakTiles = [];
  const jit = (hex, i, amt) => tmp.set(hex).multiplyScalar(1 - amt / 2 + thash(i) * amt).getHex();
  for (let i = 0; i < s.tiles.length; i++) {
    const T = s.tiles[i], [x, z] = FR.tileXZ(s, i), h = thash(i);
    if (!ex[i]) {
      for (let k = 0; k < 3; k++) {
        const a = h * 6.28 + k * 2.1, r = 0.42 + thash(i * 3 + k) * 0.12, sz = 0.42 + thash(i * 5 + k) * 0.18;
        L.cloud.push([x + Math.cos(a) * r, TH.fog + 0.08 + thash(i + k * 13) * 0.08, z + Math.sin(a) * r, sz, sz * 0.5, sz * 0.9, 0, k === 1 ? '#c3ceda' : '#e6ebf0']);
      }
      L.cloud.push([x, TH.fog + 0.14, z, 0.4, 0.2, 0.4, 0, '#edf1f5']);
      continue;
    }
    if (T.city >= 0) continue;
    const at = (dx, dz) => surfaceY(s, ex, i, x + dx, z + dz) - 0.01;
    if (T.t === 'forest') {
      const spots = [[-0.58, 0.05], [0.56, -0.1], [-0.3, -0.55], [0.28, -0.6], [0.05, 0.64]];
      const n = 3 + Math.floor(h * 2.99);
      for (let k = 0; k < n; k++) {
        if (T.res && k === 0) continue;
        const [dx, dz] = spots[k], px = x + dx, pz = z + dz, y = at(dx, dz), sz = 0.8 + thash(i * 7 + k) * 0.4, kind = thash(i * 11 + k);
        if (kind < 0.34) {        // cypress: tall dark spire
          L.trunk.push([px, y, pz, 0.035, 0.08 * sz, 0.035, 0, '#5b4126']);
          L.cypress.push([px, y + 0.06 * sz, pz, 0.12 * sz, 0.78 * sz, 0.12 * sz, h * 5, jit('#2f5e3a', i + k, 0.14)]);
        } else if (kind < 0.67) { // umbrella pine: tall trunk, flat wide crown
          L.trunk.push([px, y, pz, 0.035, 0.36 * sz, 0.035, 0, '#5b4126']);
          L.crown.push([px, y + 0.4 * sz, pz, 0.3 * sz, 0.11 * sz, 0.3 * sz, h * 5, jit('#3f7245', i + k, 0.14)]);
        } else {                  // olive: short trunk, round silvery crown
          L.trunk.push([px, y, pz, 0.045, 0.14 * sz, 0.045, 0, '#5b4126']);
          L.crown.push([px, y + 0.24 * sz, pz, 0.24 * sz, 0.18 * sz, 0.24 * sz, h * 5, jit('#5b8a3f', i + k, 0.16)]);
        }
      }
    } else if (T.t === 'hills') {
      const mounds = [[-0.25, 0.1, 0.42, 0.22], [0.3, -0.2, 0.34, 0.17], [0.05, 0.45, 0.26, 0.12]];
      for (let k = 0; k < (h > 0.45 ? 3 : 2); k++) {
        const [dx, dz, r, ht] = mounds[k], sz = 0.9 + thash(i * 3 + k) * 0.25;
        L.mound.push([x + dx, at(dx, dz) - 0.02, z + dz, r * sz, ht * sz, r * 0.85 * sz, h * 4 + k, jit(k % 2 ? '#957a4a' : '#a88a55', i * 2 + k, 0.1)]);
      }
    } else if (T.t === 'mountain') {
      const sz = 0.85 + h * 0.3, rot = h * 3;
      L.peak.push([x, at(0, 0), z, 0.62 * sz, 1.0 * sz, 0.62 * sz, rot, jit('#8f8b93', i, 0.1)]); peakTiles.push(i);
      L.snow.push([x, at(0, 0) + 0.66 * sz, z, 0.215 * sz, 0.345 * sz, 0.215 * sz, rot, '#f2f0ea']);
      const side = [[-0.42, 0.28, 0.42], [0.45, 0.2, 0.36]];
      for (let k = 0; k < (h > 0.4 ? 2 : 1); k++) {
        const [dx, dz, f] = side[k], s2 = sz * f * (0.9 + thash(i + k) * 0.25);
        L.peak.push([x + dx, at(dx, dz) - 0.02, z + dz, 0.62 * s2 * 1.2, 1.0 * s2 * 1.4, 0.62 * s2 * 1.2, rot + k, jit('#7f7b85', i + 9 * k, 0.12)]); peakTiles.push(i);
      }
    }
  }
  const dummy = new THREE.Object3D(), meshes = [];
  const inst = (geo, list, shadow, m) => {
    if (!list.length) return null;
    const im = new THREE.InstancedMesh(geo, m || mat, list.length);
    list.forEach((it, k) => {
      dummy.position.set(it[0], it[1], it[2]); dummy.scale.set(it[3], it[4], it[5]); dummy.rotation.set(0, it[6] || 0, 0);
      dummy.updateMatrix(); im.setMatrixAt(k, dummy.matrix); im.setColorAt(k, tmp2.set(it[7] || '#ffffff'));
    });
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.castShadow = shadow; im.receiveShadow = true; im.frustumCulled = false;
    meshes.push(im); return im;
  };
  inst(g.trunk, L.trunk, true); inst(g.crown, L.crown, true); inst(g.cypress, L.cypress, true);
  inst(g.mound, L.mound, true);
  const peaks = inst(g.peak, L.peak, true, vcMat());
  inst(g.snow, L.snow, true);
  inst(g.cloud, L.cloud, false);
  return { meshes, peaks, peakTiles };
}

FR.terrain = { CHUNK, buildChunk, buildProps, surfaceY, kindOf, PAL };
})();
