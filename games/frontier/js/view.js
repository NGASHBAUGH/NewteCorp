/* Frontier Realms — map renderer (Canvas 2D) and touch input (tap, drag to pan, pinch to zoom).
   Draws only when something changes, so it is light on phone batteries. */
(function () {
'use strict';
const FR = window.FR, SQ3 = Math.sqrt(3), S = 40;
const ZMIN = 0.45, ZMAX = 2.6;
const canvas = document.getElementById('map'), ctx = canvas.getContext('2d');
const V = FR.view = {
  S, cam: { x: 0, y: 0, z: 1 }, w: 0, h: 0, dpr: 1, raf: 0,
  anims: [], floaters: [], sel: -1,
  hl: { move: new Map(), attack: [], preview: new Map() },
  onTap: null, getState: null,
};
const CORNERS = [];
for (let k = 0; k < 6; k++) { const a = Math.PI / 180 * (60 * k - 30); CORNERS.push([Math.cos(a), Math.sin(a)]); }
const EMOJI = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",system-ui,sans-serif';
const UI_FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
const TCOL = { plains: '#a9cc5a', forest: '#84b552', hills: '#cdb880', mountain: '#a3a4b2', water: '#3b80c4', shallow: '#5aa6dd' };

// ── Geometry ──
V.tileXY = (s, i) => { const col = i % s.W, row = (i / s.W) | 0; return [S * SQ3 * (col + 0.5 * (row & 1)) + S, S * 1.5 * row + S]; };
V.toWorld = (sx, sy) => [(sx - V.w / 2) / V.cam.z + V.cam.x, (sy - V.h / 2) / V.cam.z + V.cam.y];
V.pickTile = function (s, sx, sy) {
  let [x, y] = V.toWorld(sx, sy); x -= S; y -= S;
  const fq = (SQ3 / 3 * x - y / 3) / S, fr = (2 / 3 * y) / S, fs = -fq - fr;
  let rq = Math.round(fq), rr = Math.round(fr), rs = Math.round(fs);
  const dq = Math.abs(rq - fq), dr = Math.abs(rr - fr), ds = Math.abs(rs - fs);
  if (dq > dr && dq > ds) rq = -rr - rs; else if (dr > ds) rr = -rq - rs;
  const row = rr, col = rq + ((rr - (rr & 1)) >> 1);
  return row < 0 || row >= s.H || col < 0 || col >= s.W ? -1 : row * s.W + col;
};
function mapSize(s) { return [S * SQ3 * (s.W + 0.5) + S * 2, S * 1.5 * (s.H - 1) + S * 4]; }
function clampCam() {
  const s = V.getState && V.getState(); if (!s) return;
  const [mw, mh] = mapSize(s);
  V.cam.x = Math.max(0, Math.min(mw, V.cam.x));
  V.cam.y = Math.max(0, Math.min(mh, V.cam.y));
}
V.centerOn = (s, i) => { const [x, y] = V.tileXY(s, i); V.cam.x = x; V.cam.y = y + 30 / V.cam.z; clampCam(); V.request(); };
V.fitZoom = () => { V.cam.z = Math.max(ZMIN, Math.min(ZMAX, Math.min(V.w, V.h * 0.9) / (S * SQ3 * 6.5))); };

V.resize = function () {
  V.dpr = Math.min(window.devicePixelRatio || 1, 2);
  V.w = window.innerWidth; V.h = window.innerHeight;
  canvas.width = Math.round(V.w * V.dpr); canvas.height = Math.round(V.h * V.dpr);
  V.request();
};
window.addEventListener('resize', V.resize);

// ── Drawing helpers ──
function hexPath(x, y, r) {
  ctx.beginPath();
  for (let k = 0; k < 6; k++) { const c = CORNERS[k]; if (k) ctx.lineTo(x + c[0] * r, y + c[1] * r); else ctx.moveTo(x + c[0] * r, y + c[1] * r); }
  ctx.closePath();
}
function thash(i) { let n = Math.imul(i + 1, 2654435761); n ^= n >>> 15; n = Math.imul(n, 2246822519); n ^= n >>> 13; return (n >>> 0) / 4294967296; }
const shadeCache = new Map();
function shade(hex, f) {
  const key = hex + f.toFixed(2);
  let v = shadeCache.get(key);
  if (!v) {
    const n = parseInt(hex.slice(1), 16), c = k => Math.max(0, Math.min(255, Math.round(((n >> k) & 255) * f)));
    v = `rgb(${c(16)},${c(8)},${c(0)})`; shadeCache.set(key, v);
  }
  return v;
}
function alpha(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; }
function roundRect(x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function drawTerrain(s, i, x, y, g) {
  const T = s.tiles[i], h = thash(i);
  let col = TCOL[T.t];
  if (T.t === 'water' && g.nb[i].some(n => s.tiles[n].t !== 'water')) col = TCOL.shallow;
  hexPath(x, y, S + 0.5);
  ctx.fillStyle = shade(col, 0.93 + Math.round(h * 6) * 0.02); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.09)'; ctx.lineWidth = 1; ctx.stroke();
  if (T.city >= 0) return;
  if (T.t === 'forest') {
    const pts = [[-0.38, -0.02], [0.32, -0.22], [0.08, 0.36], [-0.05, -0.42]];
    for (let k = 0; k < (h > 0.5 ? 4 : 3); k++) {
      const tx = x + pts[k][0] * S, ty = y + pts[k][1] * S, sz = S * (0.2 + thash(i * 7 + k) * 0.06);
      ctx.fillStyle = '#5b4126'; ctx.fillRect(tx - 1.5, ty, 3, sz * 0.5);
      ctx.fillStyle = '#2f7d44';
      ctx.beginPath(); ctx.moveTo(tx, ty - sz * 1.5); ctx.lineTo(tx - sz * 0.8, ty + sz * 0.15); ctx.lineTo(tx + sz * 0.8, ty + sz * 0.15); ctx.fill();
      ctx.fillStyle = '#3d9653';
      ctx.beginPath(); ctx.moveTo(tx, ty - sz * 1.5); ctx.lineTo(tx - sz * 0.15, ty + sz * 0.15); ctx.lineTo(tx + sz * 0.8, ty + sz * 0.15); ctx.fill();
    }
  } else if (T.t === 'hills') {
    ctx.fillStyle = '#b39c62';
    ctx.beginPath(); ctx.ellipse(x - S * 0.22, y + S * 0.12, S * 0.36, S * 0.24, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#bfa86d';
    ctx.beginPath(); ctx.ellipse(x + S * 0.25, y + S * 0.2, S * 0.3, S * 0.2, 0, Math.PI, 0); ctx.fill();
  } else if (T.t === 'mountain') {
    ctx.fillStyle = '#7d7f8f';
    ctx.beginPath(); ctx.moveTo(x - S * 0.58, y + S * 0.4); ctx.lineTo(x - S * 0.02, y - S * 0.6); ctx.lineTo(x + S * 0.58, y + S * 0.4); ctx.fill();
    ctx.fillStyle = '#666878';
    ctx.beginPath(); ctx.moveTo(x - S * 0.02, y - S * 0.6); ctx.lineTo(x + S * 0.58, y + S * 0.4); ctx.lineTo(x + S * 0.12, y + S * 0.4); ctx.fill();
    ctx.fillStyle = '#f4f6fb';
    ctx.beginPath(); ctx.moveTo(x - S * 0.02, y - S * 0.6); ctx.lineTo(x - S * 0.2, y - S * 0.28); ctx.lineTo(x - S * 0.05, y - S * 0.34); ctx.lineTo(x + S * 0.17, y - S * 0.27); ctx.fill();
  } else if (T.t === 'water') {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.6;
    const ox = (h - 0.5) * S * 0.4;
    ctx.beginPath(); ctx.arc(x + ox - S * 0.15, y, S * 0.13, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
    ctx.beginPath(); ctx.arc(x + ox + S * 0.15, y + S * 0.22, S * 0.11, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
  } else if (h > 0.4) {
    ctx.strokeStyle = 'rgba(60,100,30,0.35)'; ctx.lineWidth = 1.4;
    const gx = x + (h - 0.7) * S, gy = y + (thash(i + 99) - 0.5) * S * 0.6;
    ctx.beginPath(); ctx.moveTo(gx - 3, gy); ctx.lineTo(gx - 1, gy - 6); ctx.moveTo(gx + 2, gy); ctx.lineTo(gx + 3, gy - 7); ctx.stroke();
  }
}

function drawFog(i, x, y) {
  hexPath(x, y, S + 0.5);
  ctx.fillStyle = '#1a2c3f'; ctx.fill();
  ctx.fillStyle = '#21364c';
  const h = thash(i);
  ctx.beginPath(); ctx.arc(x - S * 0.2 + h * 8, y + S * 0.05, S * 0.3, 0, 7); ctx.arc(x + S * 0.18, y - S * 0.08 + h * 6, S * 0.26, 0, 7); ctx.fill();
}

function drawHouse(x, y, w, roof) {
  ctx.fillStyle = '#f3e6c8'; ctx.fillRect(x - w / 2, y - w * 0.55, w, w * 0.6);
  ctx.fillStyle = roof;
  ctx.beginPath(); ctx.moveTo(x - w * 0.65, y - w * 0.5); ctx.lineTo(x, y - w * 1.05); ctx.lineTo(x + w * 0.65, y - w * 0.5); ctx.fill();
  ctx.fillStyle = '#5b3d22'; ctx.fillRect(x - w * 0.12, y - w * 0.3, w * 0.24, w * 0.35);
}
const HOUSES = [[0, 0.02], [-0.32, 0.2], [0.32, 0.2], [-0.2, -0.28], [0.22, -0.3]];

function drawCity(s, c, x, y) {
  const owned = c.owner >= 0, col = owned ? s.players[c.owner].color : '#8b8b8b';
  hexPath(x, y, S * 0.8);
  ctx.fillStyle = owned ? alpha(col, 0.35) : 'rgba(120,110,95,0.35)'; ctx.fill();
  if (c.walls) { hexPath(x, y, S * 0.84); ctx.strokeStyle = '#e9e1cf'; ctx.lineWidth = 4; ctx.stroke(); ctx.strokeStyle = '#8f856f'; ctx.lineWidth = 1.2; ctx.stroke(); }
  const n = owned ? Math.min(c.level + 1, 5) : 2;
  const roof = owned ? shade(col, 0.85) : '#9c7b5a';
  const order = [3, 4, 1, 2, 0].slice(5 - n).sort((a, b) => HOUSES[a][1] - HOUSES[b][1]);
  for (const k of order) drawHouse(x + HOUSES[k][0] * S, y + HOUSES[k][1] * S + S * 0.12, S * 0.3, roof);
  if (c.capital) {
    ctx.strokeStyle = '#5b3d22'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x + S * 0.5, y + S * 0.1); ctx.lineTo(x + S * 0.5, y - S * 0.55); ctx.stroke();
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x + S * 0.5, y - S * 0.55); ctx.lineTo(x + S * 0.82, y - S * 0.45); ctx.lineTo(x + S * 0.5, y - S * 0.35); ctx.fill();
  }
  // Name plate
  const label = owned ? `${c.name}` : 'Village';
  ctx.font = `600 ${S * 0.27}px ${UI_FONT}`;
  const tw = ctx.measureText(label).width, lw = tw + (owned ? S * 0.5 : S * 0.24), lx = x - lw / 2, ly = y + S * 0.52;
  roundRect(lx, ly, lw, S * 0.38, S * 0.12);
  ctx.fillStyle = 'rgba(10,20,32,0.82)'; ctx.fill();
  if (owned) { ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.stroke(); }
  ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  if (owned) {
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(lx + S * 0.2, ly + S * 0.19, S * 0.13, 0, 7); ctx.fill();
    ctx.fillStyle = '#10202f'; ctx.font = `800 ${S * 0.2}px ${UI_FONT}`; ctx.textAlign = 'center';
    ctx.fillText(String(c.level), lx + S * 0.2, ly + S * 0.2);
    ctx.font = `600 ${S * 0.27}px ${UI_FONT}`; ctx.textAlign = 'left'; ctx.fillStyle = '#fff';
    ctx.fillText(label, lx + S * 0.38, ly + S * 0.2);
  } else ctx.fillText(label, lx + S * 0.12, ly + S * 0.2);
}

function drawUnit(s, u, x, y, ready, faded) {
  const col = s.players[u.owner].color, r = S * 0.38, cy = y - S * 0.1;
  ctx.globalAlpha = faded ? 0.62 : 1;
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(x, cy + r * 0.95, r * 0.85, r * 0.3, 0, 0, 7); ctx.fill();
  if (ready) { ctx.fillStyle = 'rgba(255,224,102,0.45)'; ctx.beginPath(); ctx.arc(x, cy, r + 5, 0, 7); ctx.fill(); }
  ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, cy, r, 0, 7); ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = ready ? '#ffe066' : '#fff'; ctx.stroke();
  ctx.font = `${S * 0.4}px ${EMOJI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(FR.UNITS[u.type].icon, x, cy + 1);
  const max = FR.UNITS[u.type].hp, f = Math.max(0, u.hp) / max, bw = S * 0.7, by = cy + r + 4;
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(x - bw / 2 - 1, by - 1, bw + 2, 6);
  ctx.fillStyle = f > 0.6 ? '#5cd68b' : f > 0.3 ? '#ffc94d' : '#ff6b6b'; ctx.fillRect(x - bw / 2, by, bw * f, 4);
  ctx.globalAlpha = 1;
}

// ── Main render ──
function draw(now) {
  const s = V.getState && V.getState();
  ctx.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
  ctx.fillStyle = '#0d1b2a'; ctx.fillRect(0, 0, V.w, V.h);
  if (!s) return;
  const z = V.cam.z, g = FR.geo(s.W, s.H);
  ctx.setTransform(V.dpr * z, 0, 0, V.dpr * z, V.dpr * (V.w / 2 - V.cam.x * z), V.dpr * (V.h / 2 - V.cam.y * z));
  const [x0, y0] = V.toWorld(-S * 2, -S * 2), [x1, y1] = V.toWorld(V.w + S * 2, V.h + S * 2);
  const ex = s.players[s.human].explored, myTurn = s.cur === s.human && !s.over;
  const vis = [], pos = [];
  for (let i = 0; i < g.N; i++) {
    const p = V.tileXY(s, i); pos.push(p);
    if (p[0] < x0 || p[0] > x1 || p[1] < y0 || p[1] > y1) continue;
    vis.push(i);
    if (ex[i]) drawTerrain(s, i, p[0], p[1], g); else drawFog(i, p[0], p[1]);
  }
  // Territory tint + borders
  for (const i of vis) {
    if (!ex[i]) continue;
    const o = FR.terrOwner(s, i);
    if (o < 0) continue;
    const [x, y] = pos[i], col = s.players[o].color;
    hexPath(x, y, S); ctx.fillStyle = alpha(col, 0.16); ctx.fill();
    ctx.strokeStyle = col; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    for (let k = 0; k < 6; k++) {
      const j = g.nbd[i][k];
      if (j >= 0 && FR.terrOwner(s, j) === o) continue;
      const a = CORNERS[k], b = CORNERS[(k + 1) % 6], r = S * 0.92;
      ctx.beginPath(); ctx.moveTo(x + a[0] * r, y + a[1] * r); ctx.lineTo(x + b[0] * r, y + b[1] * r); ctx.stroke();
    }
  }
  // Resources
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const i of vis) {
    const T = s.tiles[i];
    if (!ex[i] || !T.res) continue;
    const [x, y] = pos[i];
    if (T.imp) {
      const o = FR.terrOwner(s, i), col = o >= 0 ? s.players[o].color : '#888';
      ctx.fillStyle = alpha(col, 0.85); ctx.beginPath(); ctx.arc(x + S * 0.42, y + S * 0.35, S * 0.13, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `800 ${S * 0.18}px ${UI_FONT}`; ctx.fillText('✓', x + S * 0.42, y + S * 0.36);
      ctx.globalAlpha = 0.5; ctx.font = `${S * 0.3}px ${EMOJI}`; ctx.fillText(FR.RESOURCES[T.res].icon, x, y + S * 0.05); ctx.globalAlpha = 1;
      continue;
    }
    ctx.fillStyle = 'rgba(255,255,255,0.42)'; ctx.beginPath(); ctx.arc(x, y + S * 0.05, S * 0.27, 0, 7); ctx.fill();
    ctx.font = `${S * 0.36}px ${EMOJI}`; ctx.fillText(FR.RESOURCES[T.res].icon, x, y + S * 0.07);
  }
  // Cities
  for (const i of vis) if (ex[i] && s.tiles[i].city >= 0) drawCity(s, s.cities[s.tiles[i].city], pos[i][0], pos[i][1]);
  // Selection + move highlights
  if (V.sel >= 0) { const [x, y] = pos[V.sel]; hexPath(x, y, S * 0.9); ctx.strokeStyle = '#ffe066'; ctx.lineWidth = 3.5; ctx.stroke(); }
  for (const [i] of V.hl.move) {
    const [x, y] = pos[i];
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.arc(x, y, S * 0.13, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1.5; ctx.stroke();
  }
  // Units (with move animation)
  const animOf = new Map(V.anims.map(a => [a.uid, a]));
  for (const u of s.units) {
    if (!ex[u.tile]) continue;
    let [x, y] = pos[u.tile];
    const an = animOf.get(u.id);
    if (an) {
      const t = Math.max(0, Math.min(1, (now - an.t0) / an.dur)), e = t * t * (3 - 2 * t);
      const [fx, fy] = pos[an.from]; x = fx + (x - fx) * e; y = fy + (y - fy) * e - Math.sin(t * Math.PI) * 8;
    }
    if (x < x0 || x > x1 || y < y0 || y > y1) continue;
    const mine = u.owner === s.human;
    const ready = myTurn && mine && (!u.moved || !u.attacked) && V.readyIds && V.readyIds.has(u.id);
    drawUnit(s, u, x, y, ready, myTurn && mine && u.moved && u.attacked);
  }
  // Attack targets + damage preview
  for (const t of V.hl.attack) {
    const [x, y] = pos[t.tile];
    ctx.strokeStyle = '#ff4d4d'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(x, y - S * 0.1, S * 0.5, 0, 7); ctx.stroke();
    const pv = V.hl.preview.get(t.id);
    if (pv) {
      const label = pv.dmg >= t.hp ? '☠' : `-${pv.dmg}`;
      ctx.font = `800 ${S * 0.3}px ${UI_FONT}`;
      const w = ctx.measureText(label).width + S * 0.3;
      roundRect(x - w / 2, y - S * 1.0, w, S * 0.38, S * 0.12); ctx.fillStyle = '#d63a3a'; ctx.fill();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, x, y - S * 0.8);
    }
  }
  // Floating combat text
  for (const f of V.floaters) {
    const t = (now - f.t0) / 900, [x, y] = pos[f.tile];
    ctx.globalAlpha = Math.max(0, 1 - t * t);
    ctx.font = `800 ${S * 0.38}px ${UI_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.strokeText(f.text, x, y - S * 0.6 - t * S * 0.8); ctx.fillStyle = f.color; ctx.fillText(f.text, x, y - S * 0.6 - t * S * 0.8);
    ctx.globalAlpha = 1;
  }
}

function frame(now) {
  V.raf = 0;
  V.anims = V.anims.filter(a => now - a.t0 < a.dur);
  V.floaters = V.floaters.filter(f => now - f.t0 < 900);
  draw(now);
  if (V.anims.length || V.floaters.length) V.request();
}
V.request = () => { if (!V.raf) V.raf = requestAnimationFrame(frame); };
V.animMove = (uid, from, to) => { V.anims.push({ uid, from, to, t0: performance.now(), dur: 200 }); V.request(); };
V.float = (tile, text, color) => { V.floaters.push({ tile, text, color: color || '#fff', t0: performance.now() }); V.request(); };

// ── Input ──
const ptrs = new Map();
let pan = null, pinch = null, dragged = false;
canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (ptrs.size === 1) { pan = { x: e.clientX, y: e.clientY, cx: V.cam.x, cy: V.cam.y }; dragged = false; }
  else if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: V.cam.z, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, cx: V.cam.x, cy: V.cam.y };
    dragged = true;
  }
});
canvas.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && ptrs.size >= 2) {
    const [a, b] = [...ptrs.values()];
    const z = Math.max(ZMIN, Math.min(ZMAX, pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d));
    const wx = (pinch.mx - V.w / 2) / pinch.z + pinch.cx, wy = (pinch.my - V.h / 2) / pinch.z + pinch.cy;
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    V.cam.z = z; V.cam.x = wx - (mx - V.w / 2) / z; V.cam.y = wy - (my - V.h / 2) / z;
    clampCam(); V.request();
  } else if (pan) {
    const dx = e.clientX - pan.x, dy = e.clientY - pan.y;
    if (!dragged && Math.hypot(dx, dy) > 8) dragged = true;
    if (dragged) { V.cam.x = pan.cx - dx / V.cam.z; V.cam.y = pan.cy - dy / V.cam.z; clampCam(); V.request(); }
  }
});
function endPointer(e) {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.delete(e.pointerId);
  if (ptrs.size === 0) {
    if (!dragged && pan && e.type === 'pointerup' && V.onTap) { const s = V.getState(); if (s) V.onTap(V.pickTile(s, e.clientX, e.clientY)); }
    pan = null; pinch = null;
  } else if (ptrs.size === 1) {
    const [p] = [...ptrs.values()];
    pan = { x: p.x, y: p.y, cx: V.cam.x, cy: V.cam.y }; pinch = null;
  }
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  const z = Math.max(ZMIN, Math.min(ZMAX, V.cam.z * Math.exp(-e.deltaY * 0.0015)));
  const [wx, wy] = V.toWorld(e.clientX, e.clientY);
  V.cam.z = z; V.cam.x = wx - (e.clientX - V.w / 2) / z; V.cam.y = wy - (e.clientY - V.h / 2) / z;
  clampCam(); V.request();
}, { passive: false });

V.resize();
})();
