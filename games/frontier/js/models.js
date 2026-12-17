/* Frontier Realms — parametric 3D models (units, cities, resources) built from simple shapes.
   Every unit is driven by a "style" (colours, gear, sliders) so the Workshop can reshape it.
   Units are sculpted from many small parts, then merged into one mesh with an ink outline
   (one draw call each), so they stay fast on phones. */
(function () {
'use strict';
const FR = window.FR, U = FR.UNITS;
const STYLE_KEY = 'frontier-styles-v2';

// ── Toon materials (shared ramp gives the painted, banded shading) ──
const ramp = (() => {
  const t = new THREE.DataTexture(new Uint8Array([80, 140, 200, 255]), 4, 1, THREE.LuminanceFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
})();
const matCache = {};
FR.toon = (hex, double) => {
  const k = hex + (double ? 'd' : '');
  return matCache[k] || (matCache[k] = new THREE.MeshToonMaterial({ color: hex, gradientMap: ramp, side: double ? THREE.DoubleSide : THREE.FrontSide }));
};
FR.toonRamp = ramp;
const geoCache = {};
const G = (key, make) => geoCache[key] || (geoCache[key] = make());
const T = FR.toon;
function mk(parent, geo, mat, p, s, r) {
  const m = new THREE.Mesh(geo, mat);
  if (p) m.position.set(p[0], p[1], p[2]);
  if (s) m.scale.set(s[0], s[1], s[2]);
  if (r) m.rotation.set(r[0], r[1], r[2]);
  m.castShadow = true;
  parent.add(m);
  return m;
}
FR.mk = mk;
const SPH = () => G('sph', () => new THREE.SphereGeometry(1, 14, 10));
const LSPH = () => G('lsph', () => new THREE.SphereGeometry(1, 8, 6));
const HEMI = () => G('hemi', () => new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2));
const CYL = () => G('cyl', () => new THREE.CylinderGeometry(1, 1, 1, 12));
const BOX = () => G('box', () => new THREE.BoxGeometry(1, 1, 1));
const CONE = () => G('cone', () => new THREE.ConeGeometry(1, 1, 12));
const PYR = () => G('pyr', () => new THREE.ConeGeometry(1, 1, 4));
const TOR = () => G('tor', () => new THREE.TorusGeometry(1, 0.08, 6, 24));

// Darken (k<1) or lighten (k>1) a hex colour
function shade(hex, k) { const c = new THREE.Color(hex); c.multiplyScalar(k); c.r = Math.min(1, c.r); c.g = Math.min(1, c.g); c.b = Math.min(1, c.b); return '#' + c.getHexString(); }
FR.shade = shade;

// Sculpting helpers
const UP = new THREE.Vector3(0, 1, 0);
// Tapered limb from point a to point b (radius r1 at a, r2 at b)
function seg(g, a, b, r1, r2, mat) {
  const A = new THREE.Vector3(a[0], a[1], a[2]), B = new THREE.Vector3(b[0], b[1], b[2]), d = B.clone().sub(A), len = d.length();
  const k = Math.round(r2 / r1 * 20) / 20;
  const m = new THREE.Mesh(G('seg' + k, () => new THREE.CylinderGeometry(k, 1, 1, 10, 1)), mat);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.scale.set(r1, len, r1);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  m.castShadow = true;
  g.add(m);
  return m;
}
const ball = (g, p, r, mat, s) => mk(g, SPH(), mat, p, s ? [r * s[0], r * s[1], r * s[2]] : [r, r, r]);
const lathe = (key, pts, n) => G(key, () => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n || 16));
const tube = (key, pts, r, n) => G(key, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2]))), n || 18, r, 7, false));

// ── Styles ──
const CIV_STYLE = {
  romans:    { primary: '#a81f1a', secondary: '#e8c35a', metal: '#c9ccd1', skin: '#d9a27a', hair: '#3a2618', crestColor: '#d8282b', shieldColor: '#a81f1a', capeColor: '#8f1a15', horse: '#6b4528', armor: 'segmentata', helmet: 'galea',      shield: 'scutum', beard: 'none',  cape: 'short' },
  greeks:    { primary: '#2d6fc0', secondary: '#f1ece0', metal: '#c8923c', skin: '#dca57c', hair: '#2a1c14', crestColor: '#b3261e', shieldColor: '#c8923c', capeColor: '#a8261f', horse: '#8a6a4a', armor: 'cuirass',    helmet: 'corinthian', shield: 'aspis',  beard: 'full',  cape: 'long' },
  egyptians: { primary: '#f2ede0', secondary: '#2c5fb3', metal: '#d9a521', skin: '#a8704a', hair: '#15100c', crestColor: '#2c5fb3', shieldColor: '#e8dcc4', capeColor: '#2c5fb3', horse: '#e8e0d0', armor: 'linen',      helmet: 'nemes',      shield: 'tower',  beard: 'none',  cape: 'none' },
  persians:  { primary: '#6a3fa0', secondary: '#e2b84a', metal: '#b8bcc4', skin: '#c58f68', hair: '#1a1210', crestColor: '#c79a48', shieldColor: '#8a6a3c', capeColor: '#4a2a78', horse: '#3b2a20', armor: 'scale',      helmet: 'tiara',      shield: 'wicker', beard: 'full',  cape: 'none' },
};
const SLIDER_DEFAULTS = { height: 1, bulk: 1, head: 1, shieldSize: 1, crest: 1, weaponLen: 1 };
const TYPE_STYLE = {
  warrior:  { weapon: 'sword', shield: 'round', armor: 'tunic', cape: 'none' },
  legionary:{ weapon: 'sword' },
  hoplite:  { weapon: 'spear' },
  spearman: { weapon: 'spear' },
  immortal: { weapon: 'spear' },
  archer:   { weapon: 'bow', shield: 'none', cape: 'none' },
  horseman: { weapon: 'spear', shield: 'none', cape: 'none' },
  chariot:  { weapon: 'bow', shield: 'none', cape: 'none' },
  healer:   { weapon: 'staff', shield: 'none', helmet: 'none', armor: 'robe', cape: 'none', beard: 'full' },
  settler:  { weapon: 'pack', shield: 'none', helmet: 'hat', armor: 'tunic', cape: 'short' },
  worker:   { weapon: 'pick', shield: 'none', helmet: 'none', armor: 'tunic', cape: 'none' },
  catapult: {}, galley: {},
};
FR.STYLE_OPTIONS = {
  helmet: [['galea', 'Roman galea'], ['corinthian', 'Greek corinthian'], ['nemes', 'Egyptian nemes'], ['tiara', 'Persian tiara'], ['hat', 'Traveller hat'], ['none', 'Bare head']],
  shield: [['scutum', 'Scutum (curved)'], ['aspis', 'Aspis (round bronze)'], ['tower', 'Tall hide'], ['wicker', 'Wicker spara'], ['round', 'Round wood'], ['none', 'None']],
  weapon: [['sword', 'Sword'], ['spear', 'Spear'], ['bow', 'Bow'], ['staff', 'Healer staff'], ['pick', 'Pick'], ['pack', 'Pack & stick']],
  armor:  [['segmentata', 'Roman plate'], ['cuirass', 'Bronze cuirass'], ['linen', 'Linen kilt'], ['scale', 'Scale coat'], ['robe', 'Long robe'], ['tunic', 'Simple tunic']],
  beard:  [['none', 'Clean shaven'], ['short', 'Short beard'], ['full', 'Full beard']],
  cape:   [['none', 'No cape'], ['short', 'Short cape'], ['long', 'Long cape']],
  colors: [['primary', 'Tunic'], ['secondary', 'Trim'], ['metal', 'Metal'], ['skin', 'Skin'], ['hair', 'Hair'], ['crestColor', 'Crest / headdress'], ['shieldColor', 'Shield'], ['capeColor', 'Cape'], ['horse', 'Horse']],
  sliders: [['height', 'Height', 0.8, 1.25], ['bulk', 'Build', 0.8, 1.35], ['head', 'Head size', 0.8, 1.3], ['shieldSize', 'Shield size', 0.6, 1.5], ['crest', 'Crest height', 0, 2], ['weaponLen', 'Weapon length', 0.6, 1.5]],
};
let saved = {};
try { saved = JSON.parse(localStorage.getItem(STYLE_KEY) || '{}') || {}; } catch (e) { saved = {}; }
FR.defaultStyle = (civ, type) => Object.assign({}, SLIDER_DEFAULTS, CIV_STYLE[civ] || CIV_STYLE.romans, TYPE_STYLE[type] || {});
FR.getStyle = (civ, type) => Object.assign(FR.defaultStyle(civ, type), (saved[civ] || {})[type] || {});
function store() { try { localStorage.setItem(STYLE_KEY, JSON.stringify(saved)); } catch (e) { /* ignore */ } FR.styleVersion = (FR.styleVersion || 0) + 1; }
FR.setStyle = (civ, type, style) => { saved[civ] = saved[civ] || {}; saved[civ][type] = style; store(); };
FR.resetStyle = (civ, type) => { if (saved[civ]) delete saved[civ][type]; store(); };
// Share codes: all saved looks packed into one copy-pasteable string
FR.exportStyles = () => 'FR1:' + btoa(unescape(encodeURIComponent(JSON.stringify(saved))));
FR.importStyles = code => {
  const m = /^FR1:([A-Za-z0-9+/=]+)$/.exec(String(code).trim());
  if (!m) return false;
  try {
    const data = JSON.parse(decodeURIComponent(escape(atob(m[1]))));
    if (!data || typeof data !== 'object') return false;
    for (const civ of Object.keys(data)) if (FR.CIVS[civ] && data[civ] && typeof data[civ] === 'object')
      for (const type of Object.keys(data[civ])) if (U[type]) { saved[civ] = saved[civ] || {}; saved[civ][type] = data[civ][type]; }
    store(); return true;
  } catch (e) { return false; }
};
FR.styleVersion = 0;

// ── Heads, helmets and hair ──
function head(g, st, r) {
  const skin = T(st.skin), hair = T(st.hair), dark = T('#1c1218'), white = T('#f4efe6');
  ball(g, [0, 0, 0], r, skin, [0.95, 1.08, 1]);
  ball(g, [0, -0.38 * r, 0.14 * r], r, skin, [0.74, 0.6, 0.76]);                    // jaw
  ball(g, [0, -0.02 * r, 0.95 * r], r, T(shade(st.skin, 0.92)), [0.15, 0.24, 0.22]); // nose
  [-1, 1].forEach(sd => {
    ball(g, [sd * 0.36 * r, 0.13 * r, 0.8 * r], 0.17 * r, white);
    ball(g, [sd * 0.36 * r, 0.13 * r, 0.92 * r], 0.09 * r, dark);
    mk(g, BOX(), hair, [sd * 0.36 * r, 0.36 * r, 0.86 * r], [0.36 * r, 0.08 * r, 0.1 * r], [0, 0, -sd * 0.22]); // stern brows
    ball(g, [sd * 0.95 * r, 0, 0], r, skin, [0.14, 0.27, 0.2]);                       // ears
  });
  mk(g, BOX(), T(shade(st.skin, 0.6)), [0, -0.47 * r, 0.8 * r], [0.32 * r, 0.04 * r, 0.05 * r]);
  ball(g, [0, 0.12 * r, -0.06 * r], r, hair, [1.0, 0.98, 1.04]).scale.y *= 1;       // hair cap
  if (st.beard === 'short') ball(g, [0, -0.45 * r, 0.22 * r], r, hair, [0.8, 0.55, 0.74]);
  if (st.beard === 'full') {
    ball(g, [0, -0.5 * r, 0.25 * r], r, hair, [0.84, 0.7, 0.78]);
    mk(g, BOX(), hair, [0, -0.95 * r, 0.42 * r], [0.7 * r, 0.75 * r, 0.42 * r], [0.25, 0, 0]);
    for (let k = 0; k < 3; k++) mk(g, BOX(), T(shade(st.hair, 1.6)), [0, (-0.7 - k * 0.22) * r, 0.65 * r - k * 0.05 * r], [0.66 * r, 0.03 * r, 0.05 * r], [0.25, 0, 0]);
  }
}

function crestTube(g, st, r, high) {
  if (st.crest <= 0) return;
  const cg = new THREE.Group(); cg.position.set(0, (high ? 1.3 : 0.95) * r, 0); cg.scale.set(1, 0.4 + st.crest * 0.6, 1); g.add(cg);
  const cr = T(st.crestColor);
  mk(cg, tube('crest', [[0, -0.1, 0.75], [0, 0.42, 0.45], [0, 0.55, 0], [0, 0.42, -0.5], [0, 0.0, -0.95]], 0.2), cr, [0, 0, 0], [r, r, r]);
  mk(cg, tube('crest2', [[0, 0.0, 0.6], [0, 0.62, 0.25], [0, 0.66, -0.2], [0, 0.35, -0.7]], 0.17), T(shade(st.crestColor, 1.25)), [0, 0, 0], [r, r, r]);
}

function helmet(g, st, r) {
  const m = T(st.metal), mDark = T(shade(st.metal, 0.7)), sec = T(st.secondary), dark = T('#120c10');
  switch (st.helmet) {
    case 'galea':
      mk(g, HEMI(), m, [0, 0.04 * r, 0], [1.13 * r, 1.12 * r, 1.16 * r]);
      mk(g, TOR(), sec, [0, 0.08 * r, 0], [1.13 * r, 1.16 * r, 1.4 * r], [Math.PI / 2, 0, 0]);                   // brow band
      mk(g, G('neckguard', () => new THREE.CylinderGeometry(1, 1.45, 0.45, 14, 1, true, Math.PI - 1.3, 2.6)), T(st.metal, true), [0, -0.16 * r, -0.05 * r], [r, r, r]);
      [-1, 1].forEach(sd => ball(g, [sd * 0.88 * r, -0.42 * r, 0.32 * r], r, m, [0.12, 0.55, 0.4]));                   // cheek guards
      ball(g, [0, 1.1 * r, 0], 0.16 * r, sec);
      crestTube(g, st, r, false);
      break;
    case 'corinthian':
      ball(g, [0, 0.02 * r, 0.02 * r], r, m, [1.17, 1.22, 1.2]);
      [-1, 1].forEach(sd => mk(g, BOX(), dark, [sd * 0.38 * r, 0.12 * r, 1.12 * r], [0.38 * r, 0.14 * r, 0.12 * r], [0, sd * 0.3, -sd * 0.1]));
      mk(g, BOX(), dark, [0, -0.55 * r, 1.08 * r], [0.14 * r, 0.6 * r, 0.12 * r]);
      mk(g, BOX(), mDark, [0, -0.05 * r, 1.2 * r], [0.11 * r, 0.38 * r, 0.07 * r]);
      mk(g, TOR(), mDark, [0, 0.38 * r, 0.02 * r], [1.14 * r, 1.17 * r, 1.4 * r], [Math.PI / 2, 0, 0]);
      if (st.crest > 0) seg(g, [0, 1.1 * r, 0], [0, 1.45 * r, 0], 0.1 * r, 0.08 * r, m);
      crestTube(g, st, r, true);
      break;
    case 'nemes': {
      const cloth = T(st.crestColor), gold = T(st.metal);
      mk(g, HEMI(), cloth, [0, 0.0, -0.02 * r], [1.16 * r, (1.18 + 0.2 * st.crest) * r, 1.18 * r]);
      mk(g, TOR(), gold, [0, 0.05 * r, 0], [1.15 * r, 1.18 * r, 1.4 * r], [Math.PI / 2, 0, 0]);
      for (let k = 1; k < 4; k++) mk(g, TOR(), gold, [0, (0.05 + k * 0.25) * r, -0.02 * r], [(1.15 - k * 0.12) * r, (1.18 - k * 0.12) * r, 1.1 * r], [Math.PI / 2, 0, 0]);
      [-1, 1].forEach(sd => {
        mk(g, BOX(), cloth, [sd * 0.85 * r, -0.95 * r, 0.25 * r], [0.38 * r, 1.4 * r, 0.16 * r], [0, 0, sd * 0.08]);
        for (let k = 0; k < 4; k++) mk(g, BOX(), gold, [sd * 0.85 * r, (-0.45 - k * 0.32) * r, 0.34 * r], [0.39 * r, 0.06 * r, 0.02 * r], [0, 0, sd * 0.08]);
      });
      mk(g, BOX(), cloth, [0, -0.7 * r, -0.85 * r], [1.25 * r, 1.25 * r, 0.3 * r], [-0.15, 0, 0]);
      seg(g, [0, 0.45 * r, 1.0 * r], [0, 0.78 * r, 1.08 * r], 0.08 * r, 0.05 * r, gold);                                 // uraeus cobra
      ball(g, [0, 0.8 * r, 1.12 * r], 0.09 * r, gold, [1, 0.8, 1.2]);
      break;
    }
    case 'tiara': {
      const felt = T(st.crestColor);
      const k = 0.7 + 0.45 * st.crest;
      mk(g, lathe('tiara', [[0, 0], [1.06, 0], [1.04, 0.55], [0.96, 1.1], [0.7, 1.42], [0, 1.5]], 18), felt, [0, 0.1 * r, -0.02 * r], [r, r * k, r]);
      mk(g, TOR(), T(st.secondary), [0, 0.18 * r, -0.02 * r], [1.07 * r, 1.09 * r, 1.6 * r], [Math.PI / 2, 0, 0]);
      for (let a = 0; a < 7; a++) { const t = Math.PI * 0.6 + a * 0.3; ball(g, [Math.sin(t) * 0.9 * r, -0.4 * r, Math.cos(t) * 0.9 * r], 0.24 * r, T(st.hair)); }
      break;
    }
    case 'hat':
      mk(g, CYL(), T('#8a6a3c'), [0, 0.5 * r, 0], [1.9 * r, 0.08 * r, 1.9 * r]);
      mk(g, HEMI(), T('#a8844e'), [0, 0.5 * r, 0], [0.88 * r, 0.75 * r, 0.88 * r]);
      mk(g, TOR(), T(st.secondary), [0, 0.6 * r, 0], [0.85 * r, 0.85 * r, 1.4 * r], [Math.PI / 2, 0, 0]);
      break;
    default:
      ball(g, [0, 0.5 * r, 0.55 * r], r, T(st.hair), [0.7, 0.3, 0.4]);  // fringe
  }
}

// ── Shields (built around the grip, facing +z) ──
function shield(g, st) {
  const s = st.shieldSize, face = T(st.shieldColor, true), trim = T(st.secondary), metal = T(st.metal);
  switch (st.shield) {
    case 'scutum': {
      mk(g, G('scutum', () => new THREE.CylinderGeometry(0.2, 0.2, 0.34, 16, 1, true, -0.6, 1.2)), face, [0, 0, -0.2 * s], [s, s, s]);
      mk(g, G('scutumRim', () => new THREE.CylinderGeometry(0.197, 0.197, 0.36, 16, 1, true, -0.63, 1.26)), T(st.secondary, true), [0, 0, -0.2 * s], [s, s, s]);
      mk(g, HEMI(), metal, [0, 0, 0.004], [0.042 * s, 0.03 * s, 0.042 * s], [Math.PI / 2, 0, 0]);
      [[0.55, 1], [-0.55, 1], [0.55, -1], [-0.55, -1]].forEach(([a, sy]) => mk(g, BOX(), trim, [Math.sign(a) * 0.04 * s, sy * 0.06 * s, 0.002], [0.01 * s, 0.09 * s, 0.006], [0, 0, a * sy]));
      [-1, 1].forEach(sy => mk(g, BOX(), trim, [0, sy * 0.12 * s, 0], [0.012 * s, 0.07 * s, 0.006]));
      break;
    }
    case 'aspis': {
      const cap = G('cap', () => new THREE.SphereGeometry(1, 20, 6, 0, Math.PI * 2, 0, 0.5));
      mk(g, cap, metal, [0, 0, -0.29 * s], [0.42 * s, 0.33 * s, 0.42 * s], [Math.PI / 2, 0, 0]);
      mk(g, cap, T(st.primary), [0, 0, -0.282 * s], [0.31 * s, 0.33 * s, 0.31 * s], [Math.PI / 2, 0, 0]);
      mk(g, TOR(), T(shade(st.metal, 0.8)), [0, 0, 0.0], [0.2 * s, 0.2 * s, 0.12 * s]);
      [-1, 1].forEach(sd => mk(g, BOX(), trim, [sd * 0.035 * s, -0.01 * s, 0.045 * s], [0.018 * s, 0.13 * s, 0.01], [0, 0, sd * 0.38]));  // Λ
      break;
    }
    case 'tower':
      mk(g, BOX(), face, [0, -0.04 * s, 0], [0.18 * s, 0.28 * s, 0.02]);
      mk(g, CYL(), face, [0, 0.1 * s, 0], [0.09 * s, 0.02, 0.09 * s], [Math.PI / 2, 0, 0]);
      [[0.04, 0.03, 0.04], [-0.05, -0.07, 0.035], [0.03, -0.12, 0.03], [-0.03, 0.1, 0.025]].forEach(([x, y, r]) => ball(g, [x * s, y * s, 0.012], r * s, T('#4a3220'), [1, 0.85, 0.15]));
      mk(g, BOX(), T('#6b4a2e'), [0, -0.18 * s, 0.006], [0.19 * s, 0.015 * s, 0.025]);
      break;
    case 'wicker': {
      const wood = T('#6b4a2e');
      mk(g, BOX(), face, [0, 0, 0], [0.19 * s, 0.34 * s, 0.018]);
      for (let k = -3; k <= 3; k++) mk(g, BOX(), T(shade(st.shieldColor, 0.7)), [0, k * 0.045 * s, 0.011], [0.19 * s, 0.012 * s, 0.006]);
      [-1, 1].forEach(sd => { mk(g, BOX(), wood, [sd * 0.095 * s, 0, 0.012], [0.014 * s, 0.35 * s, 0.014]); mk(g, BOX(), wood, [0, sd * 0.17 * s, 0.012], [0.2 * s, 0.014 * s, 0.014]); });
      mk(g, G('cres', () => new THREE.TorusGeometry(0.04, 0.008, 4, 12, Math.PI)), T(st.secondary), [0, 0.02 * s, 0.018], [s, s, s], [0, 0, Math.PI]);
      break;
    }
    case 'round':
      mk(g, CYL(), T('#8a5a32'), [0, 0, 0], [0.15 * s, 0.025, 0.15 * s], [Math.PI / 2, 0, 0]);
      for (let k = -1; k <= 1; k++) mk(g, BOX(), T('#6b4226'), [k * 0.05 * s, 0, 0.0135], [0.006 * s, 0.28 * s, 0.002]);
      mk(g, TOR(), T(st.metal), [0, 0, 0], [0.15 * s, 0.15 * s, 0.2 * s]);
      mk(g, HEMI(), T(st.metal), [0, 0, 0.012], [0.04 * s, 0.03 * s, 0.04 * s], [Math.PI / 2, 0, 0]);
      break;
  }
}

// ── Weapons (built around the grip, pointing up +y) ──
function weapon(g, st) {
  const L = st.weaponLen, wood = T('#6b4a2e'), metal = T(st.metal), dark = T('#2a1d14');
  switch (st.weapon) {
    case 'sword':
      seg(g, [0, -0.03, 0], [0, 0.02, 0], 0.009, 0.009, dark);
      ball(g, [0, -0.037, 0], 0.014, T(st.secondary));
      mk(g, BOX(), T(st.secondary), [0, 0.025, 0], [0.045, 0.012, 0.02]);
      mk(g, G('blade', () => new THREE.CylinderGeometry(0.08, 1, 1, 4, 1)), T(shade(st.metal, 1.15)), [0, 0.03 + 0.09 * L, 0], [0.02, 0.18 * L, 0.006]);
      break;
    case 'spear':
      seg(g, [0, -0.22 * L, 0], [0, 0.44 * L, 0], 0.008, 0.007, wood);
      ball(g, [0, 0.5 * L, 0], 1, metal, [0.02, 0.065, 0.007]);
      seg(g, [0, 0.43 * L, 0], [0, 0.45 * L, 0], 0.011, 0.009, metal);
      mk(g, CONE(), metal, [0, -0.25 * L, 0], [0.01, 0.05, 0.01], [Math.PI, 0, 0]);
      break;
    case 'bow':
      mk(g, tube('bow', [[0, -0.19, -0.02], [0, -0.15, 0.03], [0, -0.06, 0.06], [0, 0, 0.065], [0, 0.06, 0.06], [0, 0.15, 0.03], [0, 0.19, -0.02]], 0.008, 22), wood, [0, 0, 0], [L, L, L]);
      seg(g, [0, -0.19 * L, -0.02 * L], [0, 0.19 * L, -0.02 * L], 0.0025, 0.0025, T('#efe6d0'));
      seg(g, [0, -0.02, 0.06 * L], [0, 0.03, 0.065 * L], 0.012, 0.012, T(st.secondary));
      break;
    case 'staff':
      seg(g, [0, -0.25 * L, 0], [0, 0.32 * L, 0], 0.011, 0.009, wood);
      mk(g, tube('snake', Array.from({ length: 9 }, (_, i) => [Math.cos(i * 1.6) * 0.022, 0.05 + i * 0.03, Math.sin(i * 1.6) * 0.022]), 0.007, 30), T('#3f8a4a'), [0, 0, 0], [1, L, 1]);
      ball(g, [0.02, 0.33 * L, 0.012], 0.014, T('#3f8a4a'));
      break;
    case 'pick':
      seg(g, [0, -0.08, 0], [0, 0.22 * L, 0], 0.009, 0.009, wood);
      mk(g, tube('pickhead', [[-0.11, 0.17, 0], [-0.05, 0.22, 0], [0, 0.23, 0], [0.05, 0.22, 0], [0.11, 0.17, 0]], 0.012, 12), metal, [0, 0.0, 0], [1, 1, 1]);
      break;
    case 'stick':
      seg(g, [0, -0.3, 0], [0, 0.18, 0], 0.009, 0.008, wood);
      break;
  }
}

// ── Body ──
// pose: 'stand' or 'ride'. Coordinates: feet at y=0, facing +z, ~0.66 tall.
function figure(st, pose) {
  const g = new THREE.Group(), h = st.height, b = st.bulk;
  const P = (x, y, z) => [x * b, y * h, z * b];
  const skin = T(st.skin), prim = T(st.primary), sec = T(st.secondary), metal = T(st.metal), leather = T('#4a3020');
  const A = st.armor;
  const covered = A === 'scale' || A === 'robe';                 // sleeves and trousers
  const limbMat = covered ? (A === 'scale' ? T(shade(st.primary, 0.6)) : prim) : skin;
  const armMat = covered ? prim : skin;
  const ride = pose === 'ride';

  // Legs
  const legs = ride
    ? [[-1, P(-0.06, 0.3, 0), P(-0.11, 0.25, 0.09), P(-0.1, 0.12, 0.05)], [1, P(0.06, 0.3, 0), P(0.11, 0.25, 0.09), P(0.1, 0.12, 0.05)]]
    : [[-1, P(-0.045, 0.3, 0), P(-0.052, 0.165, 0.025), P(-0.052, 0.04, 0.005)], [1, P(0.045, 0.3, 0), P(0.056, 0.165, -0.01), P(0.062, 0.04, -0.035)]];
  for (const [sd, hip, knee, ank] of legs) {
    seg(g, hip, knee, 0.036 * b, 0.027 * b, limbMat);
    ball(g, knee, 0.027 * b, limbMat);
    seg(g, knee, ank, 0.027 * b, 0.019 * b, limbMat);
    if (A === 'cuirass') seg(g, [knee[0], knee[1] - 0.005, knee[2] + 0.004], [ank[0], ank[1] + 0.03, ank[2] + 0.004], 0.031 * b, 0.023 * b, metal);  // greaves
    ball(g, [ank[0], Math.max(0.02, ank[1] - 0.02), ank[2] + 0.025], 1, A === 'scale' ? T(st.secondary) : leather, [0.024 * b, 0.02, 0.048]);  // feet
    if (!covered && A !== 'cuirass') seg(g, [ank[0], ank[1] + 0.035, ank[2]], [ank[0], ank[1] + 0.045, ank[2]], 0.021 * b, 0.021 * b, leather);   // sandal ties
  }

  // Lower garment
  const skirt = lathe('skirt', [[0, 0.13], [0.078, 0.13], [0.09, 0.08], [0.106, 0.01], [0.112, 0], [0, 0]]);
  if (A === 'robe') {
    mk(g, lathe('robe', [[0, 0.33], [0.08, 0.33], [0.092, 0.22], [0.118, 0.05], [0.13, 0], [0, 0]]), prim, [0, 0.03 * h, 0], [b, h, b * 0.9]);
    mk(g, TOR(), sec, [0, 0.035 * h, 0], [0.13 * b, 0.117 * b, 0.3], [Math.PI / 2, 0, 0]);
  } else if (A === 'scale') {
    mk(g, lathe('coat', [[0, 0.2], [0.08, 0.2], [0.095, 0.12], [0.115, 0.01], [0.12, 0], [0, 0]]), prim, [0, 0.17 * h, 0], [b, h, b * 0.9]);
    mk(g, TOR(), sec, [0, 0.172 * h, 0], [0.12 * b, 0.108 * b, 0.3], [Math.PI / 2, 0, 0]);
  } else if (A === 'cuirass') {
    mk(g, skirt, T(st.secondary), [0, 0.24 * h, 0], [b * 0.95, h * 0.85, b * 0.85]);
    for (let k = 0; k < 12; k++) {              // pteruges (leather strips)
      const a = k / 12 * Math.PI * 2;
      mk(g, BOX(), T(k % 2 ? shade(st.secondary, 0.85) : st.secondary), [Math.sin(a) * 0.096 * b, 0.3 * h, Math.cos(a) * 0.082 * b], [0.03 * b, 0.075 * h, 0.012]).rotation.set(-0.25, a, 0, 'YXZ');
    }
  } else {
    mk(g, skirt, prim, [0, 0.23 * h, 0], [b, h, b * 0.86]);
    if (A === 'linen') mk(g, PYR(), sec, [0, 0.29 * h, 0.08 * b], [0.04 * b, 0.11 * h, 0.012], [Math.PI, Math.PI / 4, 0]);   // front apron
  }

  // Torso
  const torso = lathe('torso', [[0, 0], [0.08, 0], [0.09, 0.04], [0.105, 0.09], [0.112, 0.12], [0.098, 0.15], [0.05, 0.175], [0, 0.18]]);
  const torsoMat = A === 'segmentata' || A === 'cuirass' ? metal : A === 'linen' ? skin : prim;
  mk(g, torso, torsoMat, [0, 0.34 * h, 0], [b, h, b * 0.78]);
  if (A === 'segmentata') {
    const band = T(shade(st.metal, 0.68));
    [[0.356, 0.087], [0.385, 0.096], [0.414, 0.105], [0.443, 0.11]].forEach(([y, r]) => mk(g, TOR(), band, [0, y * h, 0], [r * b, r * b * 0.8, 0.25], [Math.PI / 2, 0, 0]));
    [-1, 1].forEach(sd => { for (let k = 0; k < 3; k++) mk(g, HEMI(), k % 2 ? band : metal, [sd * (0.085 + k * 0.012) * b, (0.5 - k * 0.025) * h, 0], [0.055 * b, 0.03, 0.06 * b], [0, 0, -sd * (0.5 + k * 0.25)]); });
    mk(g, TOR(), leather, [0, 0.338 * h, 0], [0.085 * b, 0.068 * b, 0.35], [Math.PI / 2, 0, 0]);
    for (let k = -1.5; k <= 1.5; k++) { mk(g, BOX(), leather, [k * 0.018 * b, 0.3 * h, 0.075 * b], [0.008, 0.075 * h, 0.006]); ball(g, [k * 0.018 * b, 0.262 * h, 0.077 * b], 0.006, metal); }
  } else if (A === 'cuirass') {
    [-1, 1].forEach(sd => ball(g, [sd * 0.042 * b, 0.445 * h, 0.064 * b], 1, metal, [0.05 * b, 0.035, 0.03]));
    for (let k = 0; k < 3; k++) mk(g, BOX(), T(shade(st.metal, 0.7)), [0, (0.36 + k * 0.025) * h, 0.074 * b], [0.06 * b, 0.004, 0.006]);
    mk(g, TOR(), T(st.secondary), [0, 0.342 * h, 0], [0.085 * b, 0.068 * b, 0.3], [Math.PI / 2, 0, 0]);
  } else if (A === 'linen') {
    ['metal', 'secondary', 'metal', 'secondary'].forEach((c, k) => mk(g, G('collar', () => new THREE.CylinderGeometry(0.05, 0.1, 0.02, 18, 1, true)), T(st[c], true), [0, (0.505 - k * 0.016) * h, 0], [b * (1 + k * 0.05), h, b * 0.8 * (1 + k * 0.05)]));
    mk(g, TOR(), sec, [0, 0.338 * h, 0], [0.085 * b, 0.068 * b, 0.35], [Math.PI / 2, 0, 0]);
  } else if (A === 'scale') {
    const sc = T(shade(st.secondary, 0.85));
    for (let row = 0; row < 4; row++) for (let k = -2; k <= 2; k++) ball(g, [(k + (row % 2) * 0.5 - 0.25) * 0.03 * b, (0.37 + row * 0.03) * h, (0.08 + row * 0.006) * b], 0.011, sc).geometry = LSPH();
    mk(g, TOR(), sec, [0, 0.505 * h, 0], [0.055 * b, 0.045 * b, 0.4], [Math.PI / 2, 0, 0]);
    mk(g, TOR(), sec, [0, 0.338 * h, 0], [0.085 * b, 0.068 * b, 0.4], [Math.PI / 2, 0, 0]);
  } else {
    mk(g, TOR(), A === 'robe' ? sec : leather, [0, 0.338 * h, 0], [0.085 * b, 0.068 * b, 0.35], [Math.PI / 2, 0, 0]);
  }

  // Cape
  if (st.cape === 'short' || st.cape === 'long') {
    const long = st.cape === 'long', cm = T(st.capeColor, true);
    mk(g, G(long ? 'capeL' : 'capeS', () => new THREE.CylinderGeometry(0.105, long ? 0.15 : 0.125, long ? 0.34 : 0.2, 14, 1, true, Math.PI - 1.25, 2.5)), cm,
       [0, (long ? 0.33 : 0.4) * h, -0.012 * b], [b, h, b * 0.85]);
    [-1, 1].forEach(sd => ball(g, [sd * 0.085 * b, 0.495 * h, 0.04 * b], 0.014, T(st.metal)));
  }

  // Arms: positions depend on what the hands hold
  const hasShield = st.shield && st.shield !== 'none';
  let L, R;   // [elbow, hand] for left (shield) and right (weapon) arms
  if (st.weapon === 'bow') { L = [P(-0.13, 0.46, 0.1), P(-0.06, 0.47, 0.2)]; R = [P(0.17, 0.46, 0.0), P(0.06, 0.47, 0.1)]; }
  else {
    L = hasShield ? [P(-0.16, 0.4, 0.05), P(-0.125, 0.37, 0.12)] : [P(-0.155, 0.39, 0.0), P(-0.155, 0.29, 0.03)];
    if (st.weapon === 'sword') R = [P(0.17, 0.4, 0.03), P(0.15, 0.36, 0.12)];
    else if (st.weapon === 'spear' || st.weapon === 'staff' || st.weapon === 'pack') R = [P(0.17, 0.4, 0.02), P(0.165, 0.38, 0.09)];
    else if (st.weapon === 'pick') R = [P(0.17, 0.42, 0.0), P(0.13, 0.5, 0.04)];
    else R = [P(0.155, 0.39, 0.0), P(0.155, 0.29, 0.03)];
  }
  if (ride) { L = [P(-0.13, 0.39, 0.08), P(-0.06, 0.36, 0.16)]; if (st.weapon !== 'bow' && st.weapon !== 'spear') R = [P(0.13, 0.39, 0.08), P(0.06, 0.36, 0.16)]; }
  [[-1, L], [1, R]].forEach(([sd, [el, hand]]) => {
    const sh = P(sd * 0.118, 0.49, 0);
    ball(g, sh, 0.04 * b, A === 'segmentata' || A === 'cuirass' ? prim : armMat);           // shoulder (tunic sleeve under armour)
    seg(g, sh, el, 0.031 * b, 0.025 * b, armMat);
    ball(g, el, 0.025 * b, armMat);
    seg(g, el, hand, 0.025 * b, 0.02 * b, A === 'robe' || A === 'scale' ? prim : skin);
    if (covered) mk(g, TOR(), sec, hand.map((v, i) => i === 1 ? v + 0.012 : v), [0.022 * b, 0.022 * b, 0.3], [Math.PI / 2, 0, 0]);
    if (A === 'segmentata' || A === 'cuirass') seg(g, [hand[0] + (el[0] - hand[0]) * 0.15, hand[1] + (el[1] - hand[1]) * 0.15, hand[2] + (el[2] - hand[2]) * 0.15], [hand[0] + (el[0] - hand[0]) * 0.5, hand[1] + (el[1] - hand[1]) * 0.5, hand[2] + (el[2] - hand[2]) * 0.5], 0.024 * b, 0.026 * b, leather);  // bracer
    ball(g, hand, 0.023 * b, skin);
  });

  // Neck and head
  seg(g, P(0, 0.5, 0), P(0, 0.56, 0.005), 0.03 * b, 0.027 * b, skin);
  const hd = new THREE.Group(); hd.position.set(0, 0.6 * h, 0.008); hd.scale.setScalar(st.head || 1); g.add(hd);
  const r = 0.062;
  head(hd, st, r);
  helmet(hd, st, r);

  // Gear in the hands
  if (hasShield) {
    const sg = new THREE.Group(); sg.position.set(L[1][0] - 0.005, L[1][1] - 0.03 * h, L[1][2] + 0.04); sg.rotation.y = 0.28; g.add(sg); shield(sg, st);
  }
  if (st.weapon === 'pack') {
    ball(g, P(0, 0.4, -0.12), 1, T('#8a6a3c'), [0.09 * b, 0.12 * h, 0.06]);
    seg(g, P(-0.09, 0.5, -0.12), P(0.09, 0.5, -0.12), 0.035, 0.035, T(st.secondary));
    const wg = new THREE.Group(); wg.position.set(R[1][0], R[1][1], R[1][2]); g.add(wg); weapon(wg, Object.assign({}, st, { weapon: 'stick' }));
  } else if (st.weapon) {
    const wg = new THREE.Group(); wg.position.set(R[1][0], R[1][1], R[1][2]); g.add(wg);
    if (st.weapon === 'sword') wg.rotation.x = 0.9;
    if (st.weapon === 'spear' && ride) wg.rotation.x = 1.25;
    if (st.weapon === 'pick') { wg.rotation.x = -0.9; wg.rotation.z = -0.3; }
    if (st.weapon === 'bow') { wg.position.set(L[1][0], L[1][1], L[1][2]); }
    weapon(wg, st);
  }
  if (st.weapon === 'bow') {   // quiver
    seg(g, P(0.05, 0.33, -0.1), P(-0.05, 0.53, -0.1), 0.025, 0.03, leather);
    for (let k = -1; k <= 1; k++) mk(g, BOX(), T('#efe6d0'), P(-0.055 + k * 0.012, 0.56, -0.1), [0.006, 0.035, 0.012], [0, 0, 0.45]);
  }
  return g;
}

// ── Mounts and machines ──
function horse(g, st) {
  const c = T(st.horse), dark = T(shade(st.horse, st.horse > '#a' ? 0.55 : 0.45)), hoof = T('#2a1d14');
  ball(g, [0, 0.27, 0], 1, c, [0.1, 0.105, 0.2]);
  ball(g, [0, 0.285, 0.12], 1, c, [0.098, 0.11, 0.11]);
  ball(g, [0, 0.29, -0.13], 1, c, [0.104, 0.112, 0.12]);
  seg(g, [0, 0.31, 0.16], [0, 0.46, 0.26], 0.066, 0.045, c);
  seg(g, [0, 0.48, 0.255], [0, 0.41, 0.37], 0.043, 0.03, c);
  ball(g, [0, 0.405, 0.372], 0.033, T(shade(st.horse, 0.8)));
  [-1, 1].forEach(sd => {
    mk(g, CONE(), c, [sd * 0.022, 0.525, 0.245], [0.012, 0.04, 0.012], [0.2, 0, sd * 0.25]);
    ball(g, [sd * 0.036, 0.46, 0.3], 0.008, T('#120c10'));
  });
  mk(g, tube('mane', [[0, 0.53, 0.25], [0, 0.49, 0.21], [0, 0.43, 0.17], [0, 0.36, 0.12]], 0.022, 10), dark);
  mk(g, tube('tail', [[0, 0.32, -0.24], [0, 0.3, -0.29], [0, 0.22, -0.31], [0, 0.12, -0.29]], 0.024, 10), dark);
  [[-1, 0.13], [1, 0.13], [-1, -0.14], [1, -0.14]].forEach(([sd, z], k) => {
    const x = sd * 0.056, kz = z + (k < 2 ? 0.02 : -0.015);
    seg(g, [x, 0.25, z], [x, 0.135, kz], 0.03, 0.02, c);
    seg(g, [x, 0.135, kz], [x, 0.035, z], 0.018, 0.015, c);
    mk(g, CYL(), hoof, [x, 0.017, z], [0.019, 0.034, 0.019]);
  });
  mk(g, BOX(), T(st.primary), [0, 0.365, -0.01], [0.21, 0.035, 0.19]);
  mk(g, BOX(), T(st.secondary), [0, 0.35, -0.01], [0.215, 0.012, 0.195]);
  seg(g, [0, 0.43, 0.36], [0, 0.38, 0.2], 0.004, 0.004, T('#2a1d14'));   // reins
}

function chariot(g, st) {
  [-1, 1].forEach(sd => { const sub = new THREE.Group(); sub.position.set(sd * 0.1, 0, 0.3); sub.scale.setScalar(0.72); g.add(sub); horse(sub, st); });
  const body = T(st.primary), trim = T(st.secondary);
  mk(g, BOX(), T('#6b4a2e'), [0, 0.11, -0.1], [0.24, 0.02, 0.18]);
  mk(g, G('cart', () => new THREE.CylinderGeometry(0.13, 0.13, 0.12, 14, 1, true, -Math.PI / 2, Math.PI)), T(st.primary, true), [0, 0.18, -0.1], [1, 1, 0.9]);
  mk(g, G('cartRim', () => new THREE.TorusGeometry(0.13, 0.008, 4, 14, Math.PI)), trim, [0, 0.24, -0.1], [1, 0.9, 1], [-Math.PI / 2, 0, Math.PI]);
  [-1, 1].forEach(sd => {
    const w = new THREE.Group(); w.position.set(sd * 0.15, 0.1, -0.12); w.rotation.y = Math.PI / 2; g.add(w);
    mk(w, TOR(), trim, [0, 0, 0], [0.1, 0.1, 0.25]);
    for (let k = 0; k < 6; k++) mk(w, BOX(), T('#6b4a2e'), [0, 0, 0], [0.006, 0.19, 0.006], [0, 0, k * Math.PI / 6]);
    mk(w, CYL(), T(st.metal), [0, 0, 0], [0.018, 0.03, 0.018], [Math.PI / 2, 0, 0]);
  });
  seg(g, [-0.16, 0.1, -0.12], [0.16, 0.1, -0.12], 0.009, 0.009, T('#4a3220'));
  seg(g, [0, 0.12, -0.02], [0, 0.3, 0.32], 0.009, 0.008, T('#4a3220'));
}

function catapult(g, st, team) {
  const wood = T('#7a5232'), dark = T('#4a3220');
  mk(g, BOX(), wood, [0, 0.1, 0], [0.3, 0.05, 0.42]);
  [-1, 1].forEach(sd => {
    [-1, 1].forEach(fz => mk(g, CYL(), dark, [sd * 0.17, 0.08, fz * 0.14], [0.07, 0.03, 0.07], [0, 0, Math.PI / 2]));
    seg(g, [sd * 0.1, 0.12, 0.12], [sd * 0.1, 0.34, 0.02], 0.02, 0.018, wood);
    seg(g, [sd * 0.1, 0.12, -0.08], [sd * 0.1, 0.34, 0.02], 0.02, 0.018, wood);
  });
  mk(g, BOX(), wood, [0, 0.34, 0.02], [0.24, 0.035, 0.04]);
  seg(g, [0, 0.16, 0.12], [0, 0.46, -0.22], 0.018, 0.014, wood);
  mk(g, HEMI(), dark, [0, 0.46, -0.24], [0.05, 0.035, 0.05], [Math.PI, 0, 0]);
  ball(g, [0, 0.48, -0.24], 0.035, T('#8d8f9e'));
  mk(g, BOX(), T(st.metal), [0, 0.18, 0.16], [0.1, 0.08, 0.08]);
  mk(g, BOX(), T(team, true), [0.13, 0.42, 0.12], [0.005, 0.1, 0.12]);
  mk(g, CYL(), dark, [0.13, 0.33, 0.07], [0.006, 0.3, 0.006]);
}

function galley(g, st, team) {
  mk(g, lathe('hull', [[0, -0.1], [0.12, -0.06], [0.16, 0.05], [0.165, 0.1]], 16), T('#7a5232'), [0, 0.05, 0], [1, 1, 2.8]);
  mk(g, BOX(), T('#5b3a22'), [0, 0.15, 0], [0.26, 0.02, 0.72]);
  mk(g, CONE(), T(st.metal), [0, 0.06, 0.5], [0.04, 0.12, 0.04], [Math.PI / 2, 0, 0]);
  mk(g, tube('stern', [[0, 0.12, -0.4], [0, 0.22, -0.48], [0, 0.32, -0.44]], 0.025, 8), T('#7a5232'));
  seg(g, [0, 0.15, 0], [0, 0.62, 0], 0.012, 0.009, T('#4a3220'));
  seg(g, [-0.2, 0.58, 0.01], [0.2, 0.58, 0.01], 0.008, 0.008, T('#4a3220'));
  mk(g, G('sail', () => new THREE.CylinderGeometry(0.5, 0.5, 0.26, 12, 1, true, -0.42, 0.84)), T(team, true), [0, 0.44, -0.48], [1, 1, 1]);
  mk(g, BOX(), T(st.secondary, true), [0, 0.44, 0.022], [0.36, 0.05, 0.006]);
  for (let k = -2; k <= 2; k++) [-1, 1].forEach(sd => seg(g, [sd * 0.15, 0.12, k * 0.1], [sd * 0.32, -0.02, k * 0.1 - 0.03], 0.007, 0.006, T('#c9a35a')));
  for (let k = -1; k <= 1; k++) [-1, 1].forEach(sd => mk(g, CYL(), T(k ? st.shieldColor : st.metal), [sd * 0.16, 0.16, k * 0.14], [0.04, 0.012, 0.04], [0, 0, Math.PI / 2]));
}

// ── Merge a sculpted group into one vertex-coloured mesh plus an ink outline ──
const unitMat = new THREE.MeshToonMaterial({ color: '#ffffff', vertexColors: true, gradientMap: ramp, side: THREE.DoubleSide });
const outlineMats = {};
FR.outlineMat = w => outlineMats[w] || (outlineMats[w] = new THREE.ShaderMaterial({
  uniforms: { w: { value: w }, col: { value: new THREE.Color('#1a1020') } },
  vertexShader: 'uniform float w; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * normal); mv.xyz += n * w * -mv.z; gl_Position = projectionMatrix * mv; }',
  fragmentShader: 'uniform vec3 col; void main(){ gl_FragColor = vec4(col, 1.0); }',
  side: THREE.BackSide,
}));
function bake(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const m4 = new THREE.Matrix4(), nm = new THREE.Matrix3(), v = new THREE.Vector3();
  let n = 0;
  const parts = [];
  group.traverse(o => {
    if (!o.isMesh) return;
    const src = o.geometry, geo = src.index ? (src.userData.ni || (src.userData.ni = src.toNonIndexed())) : src;
    parts.push([o, geo]); n += geo.attributes.position.count;
  });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let i = 0;
  for (const [o, geo] of parts) {
    m4.multiplyMatrices(inv, o.matrixWorld); nm.getNormalMatrix(m4);
    const P = geo.attributes.position, N = geo.attributes.normal, c = o.material.color;
    for (let k = 0; k < P.count; k++, i++) {
      v.fromBufferAttribute(P, k).applyMatrix4(m4); pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
      v.fromBufferAttribute(N, k).applyMatrix3(nm).normalize(); nor[i * 3] = v.x; nor[i * 3 + 1] = v.y; nor[i * 3 + 2] = v.z;
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

// outline: ink width (fraction of distance). The map uses a thin line, the Workshop a thicker one.
FR.buildUnitModel = function (type, civ, team, styleOverride, outline) {
  const st = Object.assign(FR.defaultStyle(civ, type), styleOverride || FR.getStyle(civ, type)), D = U[type];
  const root = new THREE.Group();
  const base = mk(root, CYL(), T(shade(team, 0.6)), [0, 0.012, 0], [0.25, 0.024, 0.25]);
  base.castShadow = false;
  mk(root, TOR(), T(team), [0, 0.026, 0], [0.26, 0.26, 0.5], [Math.PI / 2, 0, 0]).castShadow = false;
  const raw = new THREE.Group();
  if (type === 'catapult') catapult(raw, st, team);
  else if (type === 'galley') { base.visible = false; root.children[1].visible = false; galley(raw, st, team); }
  else if (type === 'chariot') { chariot(raw, st); const f = figure(st, 'stand'); f.position.set(0, 0.12, -0.12); f.scale.setScalar(0.8); raw.add(f); }
  else if (D && D.mounted) { horse(raw, st); const f = figure(st, 'ride'); f.position.set(0, 0.385 - 0.3 * st.height * 0.85, -0.02); f.scale.setScalar(0.85); raw.add(f); }
  else raw.add(figure(st, 'stand'));
  const geo = bake(raw);
  const body = new THREE.Group(); root.add(body);
  const mesh = new THREE.Mesh(geo, unitMat); mesh.castShadow = true; mesh.userData.baked = true; body.add(mesh);
  const ink = new THREE.Mesh(geo, FR.outlineMat(outline || 0.0011)); body.add(ink);
  root.userData.body = body;
  return root;
};
// Free the merged geometry of a model that is no longer used
FR.disposeUnitModel = m => m.traverse(o => { if (o.userData.baked) o.geometry.dispose(); });

// ── Cities ──
function house(g, civ, x, z, s) {
  const p = new THREE.Group(); p.position.set(x, 0, z); p.scale.setScalar(s); g.add(p);
  if (civ === 'romans') { mk(p, BOX(), T('#efe2c4'), [0, 0.07, 0], [0.16, 0.14, 0.14]); mk(p, PYR(), T('#b5532e'), [0, 0.18, 0], [0.13, 0.09, 0.12], [0, Math.PI / 4, 0]); }
  else if (civ === 'greeks') { mk(p, BOX(), T('#f4f1ea'), [0, 0.07, 0], [0.16, 0.14, 0.14]); mk(p, PYR(), T('#c26a3d'), [0, 0.17, 0], [0.13, 0.07, 0.12], [0, Math.PI / 4, 0]); }
  else if (civ === 'egyptians') { mk(p, BOX(), T('#e2c48e'), [0, 0.08, 0], [0.17, 0.16, 0.15]); mk(p, BOX(), T('#cfae73'), [0, 0.17, 0], [0.18, 0.02, 0.16]); mk(p, BOX(), T('#2c5fb3'), [0, 0.1, 0.076], [0.05, 0.08, 0.005]); }
  else if (civ === 'persians') { mk(p, BOX(), T('#e8d9b8'), [0, 0.07, 0], [0.16, 0.14, 0.14]); mk(p, HEMI(), T('#3aa6a0'), [0, 0.14, 0], [0.07, 0.08, 0.07]); }
  else { mk(p, CYL(), T('#b08a5a'), [0, 0.06, 0], [0.08, 0.12, 0.08]); mk(p, CONE(), T('#d9b56a'), [0, 0.17, 0], [0.11, 0.12, 0.11]); }
}
function landmark(g, civ) {
  const p = new THREE.Group(); p.position.set(0, 0, -0.22); g.add(p);
  if (civ === 'romans') {
    mk(p, G('colos', () => new THREE.CylinderGeometry(0.26, 0.28, 0.17, 20, 1, true)), T('#d9c49a', true), [0, 0.085, 0]);
    mk(p, CYL(), T('#c2ab7e'), [0, 0.01, 0], [0.26, 0.02, 0.26]);
  } else if (civ === 'egyptians') {
    mk(p, PYR(), T('#e6c27a'), [0, 0.2, 0], [0.3, 0.4, 0.3], [0, Math.PI / 4, 0]);
    mk(p, PYR(), T('#f2d36b'), [0, 0.37, 0], [0.06, 0.07, 0.06], [0, Math.PI / 4, 0]);
  } else if (civ === 'greeks') {
    mk(p, BOX(), T('#f4f1ea'), [0, 0.02, 0], [0.42, 0.04, 0.28]);
    for (let k = -2; k <= 2; k++) mk(p, CYL(), T('#ffffff'), [k * 0.085, 0.12, 0.1], [0.018, 0.17, 0.018]);
    mk(p, BOX(), T('#f4f1ea'), [0, 0.12, -0.03], [0.36, 0.17, 0.16]);
    mk(p, PYR(), T('#e8e2d4'), [0, 0.25, 0], [0.3, 0.09, 0.22], [0, Math.PI / 4, 0]);
  } else if (civ === 'persians') {
    mk(p, BOX(), T('#e8d9b8'), [0, 0.1, 0], [0.36, 0.2, 0.22]);
    [-1, 1].forEach(sd => mk(p, CYL(), T('#c9b98f'), [sd * 0.12, 0.13, 0.12], [0.02, 0.26, 0.02]));
    mk(p, HEMI(), T('#3aa6a0'), [0, 0.2, 0], [0.13, 0.15, 0.13]);
    mk(p, SPH(), T('#e2b84a'), [0, 0.36, 0], [0.025, 0.025, 0.025]);
  }
}
const HOUSE_SPOTS = [[0.28, 0.18], [-0.3, 0.16], [0.02, 0.36], [0.34, -0.14], [-0.34, -0.16], [-0.08, 0.06]];

FR.buildCityModel = function (c, civ, team, harborDir) {
  const g = new THREE.Group();
  const neutral = c.owner < 0;
  const n = neutral ? 2 : Math.min(c.level + 1, 6);
  for (let k = 0; k < n; k++) house(g, neutral ? null : civ, HOUSE_SPOTS[k][0], HOUSE_SPOTS[k][1], 0.9 + (k % 2) * 0.15);
  if (!neutral && c.capital) landmark(g, civ);
  if (!neutral) {
    mk(g, CYL(), T('#4a3220'), [0.5, 0.2, -0.2], [0.012, 0.4, 0.012]);
    mk(g, BOX(), T(team, true), [0.58, 0.34, -0.2], [0.16, 0.1, 0.008]);
  }
  if (c.walls) {
    for (let k = 0; k < 6; k++) {
      const a = Math.PI / 3 * k, r = 0.76;
      mk(g, BOX(), T('#b9b2a2'), [Math.sin(a) * r, 0.07, Math.cos(a) * r], [0.74, 0.14, 0.07], [0, a, 0]);
      mk(g, BOX(), T('#a39b8a'), [Math.sin(a + Math.PI / 6) * 0.86, 0.12, Math.cos(a + Math.PI / 6) * 0.86], [0.11, 0.24, 0.11]);
    }
  }
  if (c.harbor && harborDir != null) {
    const d = new THREE.Group(); d.rotation.y = harborDir; g.add(d);
    mk(d, BOX(), T('#8a6a3c'), [0, 0.02, 0.85], [0.14, 0.03, 0.5]);
    mk(d, CYL(), T('#4a3220'), [0.08, 0.1, 1.0], [0.015, 0.2, 0.015]);
  }
  return g;
};

// ── Resources & improvements ──
FR.buildResourceModel = function (res, improved, team) {
  const g = new THREE.Group();
  const R = (x, z, f) => { const p = new THREE.Group(); p.position.set(x, 0, z); g.add(p); f(p); };
  if (!improved) {
    if (res === 'fruit') { mk(g, SPH(), T('#4f8f3a'), [0, 0.1, 0], [0.16, 0.12, 0.16]); [[0.08, 0.13, 0.1], [-0.07, 0.15, 0.08], [0.02, 0.2, -0.05], [-0.1, 0.09, -0.06]].forEach(p => mk(g, SPH(), T('#5b4bc4'), p, [0.03, 0.03, 0.03])); }
    else if (res === 'crop') { for (let k = 0; k < 5; k++) mk(g, CONE(), T('#e6c25a'), [(k % 3 - 1) * 0.1, 0.09, (k > 2 ? 0.08 : -0.06)], [0.035, 0.18, 0.035]); }
    else if (res === 'game') { mk(g, SPH(), T('#9a6a3c'), [0, 0.16, 0], [0.06, 0.06, 0.13]); mk(g, SPH(), T('#9a6a3c'), [0, 0.24, 0.12], [0.04, 0.04, 0.05]); [-1, 1].forEach(sd => { mk(g, CYL(), T('#9a6a3c'), [sd * 0.03, 0.07, 0.07], [0.012, 0.14, 0.012]); mk(g, CYL(), T('#9a6a3c'), [sd * 0.03, 0.07, -0.07], [0.012, 0.14, 0.012]); mk(g, CYL(), T('#e8dcc4'), [sd * 0.035, 0.31, 0.11], [0.006, 0.09, 0.006], [0, 0, sd * 0.5]); }); }
    else if (res === 'fish') { [[0.1, 0.05], [-0.12, -0.08]].forEach(([x, z]) => { mk(g, SPH(), T('#d9e6f2'), [x, 0.02, z], [0.08, 0.03, 0.035]); mk(g, CONE(), T('#f08a4b'), [x - 0.09, 0.02, z], [0.03, 0.05, 0.03], [0, 0, Math.PI / 2]); }); }
    else if (res === 'iron') { mk(g, G('rock', () => new THREE.DodecahedronGeometry(1, 0)), T('#5d5f6b'), [0, 0.08, 0], [0.14, 0.1, 0.13]); mk(g, SPH(), T('#a5522e'), [0.06, 0.14, 0.06], [0.04, 0.03, 0.03]); }
    else if (res === 'stone') { [[0, 0], [0.12, 0.05], [-0.1, 0.07]].forEach(([x, z], k) => mk(g, BOX(), T('#c9c4b8'), [x, 0.05 + (k ? 0 : 0.04), z], [0.12, 0.1, 0.1], [0, k, 0])); }
    else if (res === 'gold') { mk(g, G('rock', () => new THREE.DodecahedronGeometry(1, 0)), T('#6b6658'), [0, 0.08, 0], [0.13, 0.1, 0.12]); [[0.06, 0.14, 0.05], [-0.05, 0.12, 0.08]].forEach(p => mk(g, G('oct', () => new THREE.OctahedronGeometry(1, 0)), T('#f2c440'), p, [0.035, 0.035, 0.035])); }
    return g;
  }
  if (res === 'crop' || res === 'fruit') {
    for (let k = -1; k <= 1; k++) mk(g, BOX(), T(res === 'crop' ? '#e3b94a' : '#6aa84f'), [k * 0.18, 0.02, 0.1], [0.15, 0.04, 0.42]);
    R(0.0, -0.3, p => house(p, null, 0, 0, 0.8));
  } else if (res === 'game') {
    mk(g, CONE(), T('#c9a35a'), [0, 0.12, 0], [0.14, 0.24, 0.14]);
    mk(g, CONE(), T('#e86a2c'), [0.22, 0.05, 0.1], [0.05, 0.1, 0.05]);
  } else if (res === 'fish') {
    mk(g, SPH(), T('#7a5232'), [0, 0.04, 0], [0.07, 0.04, 0.18]);
    mk(g, CYL(), T('#4a3220'), [0.18, 0.1, 0.12], [0.012, 0.22, 0.012]);
  } else {
    mk(g, BOX(), T('#2a2228'), [0, 0.08, 0], [0.2, 0.16, 0.12]);
    mk(g, BOX(), T('#8a6a3c'), [0, 0.17, 0.065], [0.24, 0.03, 0.03]);
    [-1, 1].forEach(sd => mk(g, BOX(), T('#8a6a3c'), [sd * 0.1, 0.08, 0.065], [0.03, 0.17, 0.03]));
    const pile = res === 'gold' ? '#f2c440' : res === 'stone' ? '#c9c4b8' : '#5d5f6b';
    mk(g, SPH(), T(pile), [0.2, 0.04, 0.16], [0.08, 0.05, 0.08]);
  }
  if (team) mk(g, CYL(), T(team), [-0.25, 0.18, 0.2], [0.006, 0.36, 0.006]);
  return g;
};
})();
