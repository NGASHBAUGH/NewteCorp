/* Frontier Realms — parametric 3D models (units, cities, resources) built from simple shapes.
   Every unit is driven by a "style" (colours, gear, sliders) so the Frontier Designer can reshape it.
   Units are sculpted from many small parts, then merged into one mesh with an ink outline
   (one draw call each), so they stay fast on phones. */
(function () {
'use strict';
const FR = window.FR, U = FR.UNITS;

// ── Toon materials (shared ramp gives the painted, banded shading) ──
const ramp = (() => {
  const t = new THREE.DataTexture(new Uint8Array([80, 140, 200, 255]), 4, 1, THREE.RedFormat);
  t.colorSpace = THREE.NoColorSpace;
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
// LOD < 1 builds a part with fewer sides (the chariot's two horses and driver); its shapes are cached apart
let LOD = 1;
const G = (key, make) => { const k = LOD === 1 ? key : key + '@' + LOD; return geoCache[k] || (geoCache[k] = make()); };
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
// Curve detail: the game uses few sides (units are ~60 px tall on a phone, budget 4k triangles each); the Designer sets FR.detail = 1.6 for its close-up
const DET = FR.detail || 0.78, sd = n => Math.max(3, Math.round(n * DET * LOD));
const SPH = () => G('sph', () => new THREE.SphereGeometry(1, sd(10), sd(7)));
const LSPH = () => G('lsph', () => new THREE.SphereGeometry(1, sd(6), sd(5)));
const HEMI = () => G('hemi', () => new THREE.SphereGeometry(1, sd(10), sd(4), 0, Math.PI * 2, 0, Math.PI / 2));
const CYL = () => G('cyl', () => new THREE.CylinderGeometry(1, 1, 1, sd(10)));
const BOX = () => G('box', () => new THREE.BoxGeometry(1, 1, 1));
const CONE = () => G('cone', () => new THREE.ConeGeometry(1, 1, sd(8)));
const PYR = () => G('pyr', () => new THREE.ConeGeometry(1, 1, 4));
const TOR = () => G('tor', () => new THREE.TorusGeometry(1, 0.08, sd(5), sd(18)));

// Darken (k<1) or lighten (k>1) a hex colour
function shade(hex, k) { const c = new THREE.Color(hex); c.multiplyScalar(k); c.r = Math.min(1, c.r); c.g = Math.min(1, c.g); c.b = Math.min(1, c.b); return '#' + c.getHexString(); }
FR.shade = shade;

// Sculpting helpers
const UP = new THREE.Vector3(0, 1, 0);
// Tapered limb from point a to point b (radius r1 at a, r2 at b)
function seg(g, a, b, r1, r2, mat) {
  const A = new THREE.Vector3(a[0], a[1], a[2]), B = new THREE.Vector3(b[0], b[1], b[2]), d = B.clone().sub(A), len = d.length();
  const k = Math.round(r2 / r1 * 20) / 20;
  const m = new THREE.Mesh(G('seg' + k, () => new THREE.CylinderGeometry(k, 1, 1, sd(7), 1)), mat);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.scale.set(r1, len, r1);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  m.castShadow = true;
  g.add(m);
  return m;
}
// Small balls (eyes, knees, hands: a pixel or two at game zoom) use the low-poly sphere
const ball = (g, p, r, mat, s) => mk(g, r * (s ? Math.max(s[0], s[1], s[2]) : 1) < 0.035 ? LSPH() : SPH(), mat, p, s ? [r * s[0], r * s[1], r * s[2]] : [r, r, r]);
const lathe = (key, pts, n) => G(key, () => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), sd(n || 10)));
const tube = (key, pts, r, n) => G(key, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2]))), sd(n || 12), r, sd(5), false));

// ── Styles ──
// Base look of each civilization (colours + default gear).
const CIV_STYLE = {
  romans:    { primary: '#a81f1a', secondary: '#e8c35a', metal: '#c9ccd1', skin: '#d9a27a', hair: '#3a2618', crestColor: '#d8282b', shieldColor: '#a81f1a', capeColor: '#8f1a15', horse: '#6b4528', armor: 'segmentata', helmet: 'galea',      shield: 'scutum', weapon: 'sword',    beard: 'none',  cape: 'short' },
  greeks:    { primary: '#2d6fc0', secondary: '#f1ece0', metal: '#c8923c', skin: '#dca57c', hair: '#2a1c14', crestColor: '#b3261e', shieldColor: '#c8923c', capeColor: '#a8261f', horse: '#8a6a4a', armor: 'cuirass',    helmet: 'corinthian', shield: 'aspis',  weapon: 'spear',    beard: 'full',  cape: 'long' },
  egyptians: { primary: '#f2ede0', secondary: '#2c5fb3', metal: '#d9a521', skin: '#a8704a', hair: '#15100c', crestColor: '#2c5fb3', shieldColor: '#e8dcc4', capeColor: '#2c5fb3', horse: '#e8e0d0', armor: 'linen',      helmet: 'nemes',      shield: 'tower',  weapon: 'khopesh',  beard: 'none',  cape: 'none' },
  persians:  { primary: '#6a3fa0', secondary: '#e2b84a', metal: '#b8bcc4', skin: '#c58f68', hair: '#1a1210', crestColor: '#b0814f', shieldColor: '#8a6a3c', capeColor: '#4a2a78', horse: '#3b2a20', armor: 'scale',      helmet: 'tiara',      shield: 'wicker', weapon: 'pomspear', beard: 'full',  cape: 'none' },
};
// Historically grounded gear each civilization may use. The designer only offers these,
// and any saved look is checked against them, so a Persian can never wear Roman kit.
FR.CIV_GEAR = {
  romans: {
    helmet: [['galea', 'Imperial Gallic galea'], ['montefortino', 'Montefortino (Republic)'], ['centurion', 'Centurion transverse crest'], ['hat', 'Petasus (traveller hat)'], ['none', 'Bare head']],
    shield: [['scutum', 'Curved scutum'], ['oval', 'Oval scutum (Republic)'], ['parma', 'Parma (round)'], ['none', 'None']],
    weapon: [['sword', 'Gladius'], ['pilum', 'Pilum'], ['spear', 'Hasta'], ['bow', 'Bow (sagittarius)'], ['staff', 'Medicus staff'], ['pick', 'Dolabra (pick)'], ['pack', 'Pack & stick']],
    armor:  [['segmentata', 'Lorica segmentata'], ['hamata', 'Lorica hamata (mail)'], ['squamata', 'Lorica squamata (scale)'], ['musculata', 'Musculata (officer)'], ['tunic', 'Tunic']],
    beard:  [['none', 'Clean shaven'], ['short', 'Short beard']],
    cape:   [['none', 'No cloak'], ['short', 'Sagum'], ['long', 'Paludamentum']],
  },
  greeks: {
    helmet: [['corinthian', 'Corinthian'], ['chalcidian', 'Chalcidian'], ['attic', 'Attic'], ['pilos', 'Pilos (Spartan)'], ['boeotian', 'Boeotian (cavalry)'], ['hat', 'Petasos (traveller hat)'], ['none', 'Bare head']],
    shield: [['aspis', 'Aspis (hoplon)'], ['pelte', 'Pelte (peltast)'], ['none', 'None']],
    weapon: [['spear', 'Dory'], ['xiphos', 'Xiphos'], ['kopis', 'Kopis'], ['bow', 'Cretan bow'], ['staff', 'Asclepian staff'], ['pick', 'Pick'], ['pack', 'Pack & stick']],
    armor:  [['cuirass', 'Bronze muscle cuirass'], ['linothorax', 'Linothorax (linen)'], ['tunic', 'Exomis tunic']],
    beard:  [['none', 'Clean shaven'], ['short', 'Short beard'], ['full', 'Full beard']],
    cape:   [['none', 'No cloak'], ['short', 'Chlamys'], ['long', 'Spartan cloak']],
  },
  egyptians: {
    helmet: [['nemes', 'Nemes headcloth'], ['khepresh', 'Khepresh (blue war crown)'], ['khat', 'Khat headcloth'], ['wig', 'Braided wig']],
    shield: [['tower', 'Cowhide shield'], ['bossed', 'Bronze-bossed shield'], ['none', 'None']],
    weapon: [['khopesh', 'Khopesh'], ['spear', 'Spear'], ['epsaxe', 'Epsilon axe'], ['bow', 'Composite bow'], ['staff', 'Healer staff'], ['pick', 'Copper pick'], ['pack', 'Pack & stick']],
    armor:  [['linen', 'Shendyt kilt'], ['corselet', 'Scale corselet'], ['robe', 'Priest robe']],
    beard:  [['none', 'Clean shaven'], ['plaited', 'Plaited beard']],
    cape:   [['none', 'None']],
  },
  persians: {
    helmet: [['tiara', 'Felt tiara'], ['bashlyk', 'Bashlyk hood'], ['fillet', 'Twisted headband']],
    shield: [['wicker', 'Spara (wicker)'], ['taka', 'Taka (violin-shaped)'], ['none', 'None']],
    weapon: [['pomspear', 'Spear, golden pomegranate'], ['akinaka', 'Akinakes'], ['sagaris', 'Sagaris axe'], ['bow', 'Bow & gorytos'], ['staff', 'Healer staff'], ['pick', 'Pick'], ['pack', 'Pack & stick']],
    armor:  [['scale', 'Scale coat'], ['riding', 'Riding coat & trousers'], ['robe', 'Court robe']],
    beard:  [['short', 'Short beard'], ['full', 'Full beard']],
    cape:   [['none', 'No coat'], ['long', 'Kandys']],
  },
};
// Default gear per civ and unit role
const CIV_TYPE = {
  romans: {
    warrior:  { weapon: 'sword', shield: 'parma', armor: 'hamata', helmet: 'montefortino', cape: 'none' },
    legionary:{ weapon: 'sword', shield: 'scutum' },
    spearman: { weapon: 'spear', shield: 'oval', armor: 'hamata', helmet: 'montefortino' },
    archer:   { weapon: 'bow', shield: 'none', armor: 'squamata', helmet: 'montefortino', cape: 'none' },
    horseman: { weapon: 'spear', shield: 'parma', armor: 'hamata', cape: 'short' },
    healer:   { weapon: 'staff', shield: 'none', helmet: 'none', armor: 'tunic', cape: 'none', beard: 'short' },
    settler:  { weapon: 'pack', shield: 'none', helmet: 'hat', armor: 'tunic', cape: 'short' },
    worker:   { weapon: 'pick', shield: 'none', helmet: 'none', armor: 'tunic', cape: 'none' },
  },
  greeks: {
    warrior:  { weapon: 'xiphos', shield: 'pelte', armor: 'tunic', helmet: 'pilos', cape: 'none' },
    hoplite:  { weapon: 'spear', shield: 'aspis' },
    spearman: { weapon: 'spear', shield: 'aspis', armor: 'linothorax', helmet: 'chalcidian', cape: 'none' },
    archer:   { weapon: 'bow', shield: 'none', armor: 'tunic', helmet: 'pilos', cape: 'none' },
    horseman: { weapon: 'spear', shield: 'none', armor: 'linothorax', helmet: 'boeotian', cape: 'short' },
    healer:   { weapon: 'staff', shield: 'none', helmet: 'none', armor: 'tunic', cape: 'short' },
    settler:  { weapon: 'pack', shield: 'none', helmet: 'hat', armor: 'tunic', cape: 'short', beard: 'short' },
    worker:   { weapon: 'pick', shield: 'none', helmet: 'none', armor: 'tunic', cape: 'none', beard: 'short' },
  },
  egyptians: {
    warrior:  { weapon: 'khopesh', shield: 'tower', armor: 'linen', helmet: 'khat' },
    spearman: { weapon: 'spear', shield: 'bossed', armor: 'corselet', helmet: 'khat' },
    archer:   { weapon: 'bow', shield: 'none', armor: 'linen', helmet: 'wig' },
    chariot:  { weapon: 'bow', shield: 'none', armor: 'corselet', helmet: 'khepresh' },
    healer:   { weapon: 'staff', shield: 'none', armor: 'robe', helmet: 'wig' },
    settler:  { weapon: 'pack', shield: 'none', armor: 'linen', helmet: 'khat' },
    worker:   { weapon: 'pick', shield: 'none', armor: 'linen', helmet: 'wig' },
  },
  persians: {
    warrior:  { weapon: 'akinaka', shield: 'taka', armor: 'riding', helmet: 'bashlyk' },
    immortal: { weapon: 'pomspear', shield: 'wicker', armor: 'scale', helmet: 'fillet' },
    archer:   { weapon: 'bow', shield: 'none', armor: 'riding', helmet: 'bashlyk' },
    horseman: { weapon: 'pomspear', shield: 'none', armor: 'riding', helmet: 'bashlyk', cape: 'long' },
    healer:   { weapon: 'staff', shield: 'none', armor: 'robe', helmet: 'tiara' },
    settler:  { weapon: 'pack', shield: 'none', armor: 'riding', helmet: 'bashlyk', cape: 'long' },
    worker:   { weapon: 'pick', shield: 'none', armor: 'riding', helmet: 'fillet', beard: 'short' },
  },
};
// Each unit type has one oversized signature (AoE-style readability): it is what tells the type apart at phone size.
// The scale multiplies the part the Designer shapes; the slider behind it can't be dragged below the minimum.
const SIG = {
  warrior: { shield: 1.25, weapon: 1.2 }, legionary: { shield: 1.3 }, hoplite: { shield: 1.35, weapon: 1.1 },
  spearman: { weapon: 1.6 }, immortal: { weapon: 1.5 }, archer: { weapon: 1.5 }, horseman: { weapon: 1.3 },
  healer: { weapon: 1.45 }, settler: { pack: 1.6 }, worker: { weapon: 1.7 },
};
const SIG_MIN = {
  warrior: { shieldSize: 0.9 }, legionary: { shieldSize: 1 }, hoplite: { shieldSize: 1 },
  spearman: { weaponLen: 1 }, immortal: { weaponLen: 1 }, archer: { weaponLen: 1 }, horseman: { weaponLen: 0.9 },
  healer: { weaponLen: 1 }, worker: { weaponLen: 0.9 },
};
FR.UNIT_SIG = SIG; FR.UNIT_SIG_MIN = SIG_MIN;
const SLIDER_DEFAULTS = { height: 1, bulk: 1, head: 1, shieldSize: 1, crest: 1, weaponLen: 1 };
FR.STYLE_OPTIONS = {
  gear: ['helmet', 'shield', 'weapon', 'armor', 'beard', 'cape'],
  colors: [['primary', 'Tunic'], ['secondary', 'Trim'], ['metal', 'Metal'], ['skin', 'Skin'], ['hair', 'Hair'], ['crestColor', 'Crest / headdress'], ['shieldColor', 'Shield'], ['capeColor', 'Cloak'], ['horse', 'Horse']],
  sliders: [['height', 'Height', 0.8, 1.25], ['bulk', 'Build', 0.8, 1.35], ['head', 'Head size', 0.8, 1.3], ['shieldSize', 'Shield size', 0.6, 1.5], ['crest', 'Crest / headdress height', 0, 2], ['weaponLen', 'Weapon length', 0.6, 1.5]],
};
FR.civGear = civ => FR.CIV_GEAR[civ] || FR.CIV_GEAR.romans;

// Looks are part of the game's code (js/unit-styles.js), written by the Frontier Designer.
// Players can't change them; the designer edits this copy and saves it back to that file.
const saved = JSON.parse(JSON.stringify(FR.UNIT_STYLES || {}));
FR.defaultStyle = (civ, type) => Object.assign({}, SLIDER_DEFAULTS, CIV_STYLE[civ] || CIV_STYLE.romans, (CIV_TYPE[civ] || {})[type] || {});
function sanitize(civ, type, st) {
  const def = FR.defaultStyle(civ, type), gear = FR.civGear(civ);
  for (const k of FR.STYLE_OPTIONS.gear) if (!gear[k].some(o => o[0] === st[k])) st[k] = gear[k].some(o => o[0] === def[k]) ? def[k] : gear[k][0][0];
  for (const [k] of FR.STYLE_OPTIONS.colors) if (!/^#[0-9a-fA-F]{6}$/.test(st[k])) st[k] = def[k];
  for (const [k, , mn, mx] of FR.STYLE_OPTIONS.sliders) st[k] = Math.min(mx, Math.max(mn, +st[k] || def[k], (SIG_MIN[type] || {})[k] || 0));
  return st;
}
FR.sanitizeStyle = sanitize;
FR.getStyle = (civ, type) => sanitize(civ, type, Object.assign(FR.defaultStyle(civ, type), (saved[civ] || {})[type] || {}));
FR.setStyle = (civ, type, style) => { saved[civ] = saved[civ] || {}; saved[civ][type] = sanitize(civ, type, Object.assign({}, style)); FR.styleVersion++; };
FR.resetStyle = (civ, type) => { if (saved[civ]) { delete saved[civ][type]; if (!Object.keys(saved[civ]).length) delete saved[civ]; } FR.styleVersion++; };
FR.allStyles = () => JSON.parse(JSON.stringify(saved));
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
  ball(g, [0, 0.12 * r, -0.06 * r], r, hair, [1.0, 0.98, 1.04]);                    // hair cap
  if (st.beard === 'short') ball(g, [0, -0.45 * r, 0.22 * r], r, hair, [0.8, 0.55, 0.74]);
  if (st.beard === 'full') {
    ball(g, [0, -0.5 * r, 0.25 * r], r, hair, [0.84, 0.7, 0.78]);
    mk(g, BOX(), hair, [0, -0.95 * r, 0.42 * r], [0.7 * r, 0.75 * r, 0.42 * r], [0.25, 0, 0]);
    for (let k = 0; k < 3; k++) mk(g, BOX(), T(shade(st.hair, 1.6)), [0, (-0.7 - k * 0.22) * r, 0.65 * r - k * 0.05 * r], [0.66 * r, 0.03 * r, 0.05 * r], [0.25, 0, 0]);
  }
  if (st.beard === 'plaited') {                // Egyptian ceremonial beard
    seg(g, [0, -0.72 * r, 0.62 * r], [0, -1.3 * r, 0.7 * r], 0.13 * r, 0.1 * r, hair);
    for (let k = 0; k < 3; k++) mk(g, TOR(), T(st.metal), [0, (-0.85 - k * 0.15) * r, 0.65 * r], [0.13 * r, 0.13 * r, 0.6 * r], [Math.PI / 2, 0, 0]);
  }
}

function crestTube(g, st, r, high, transverse) {
  if (st.crest <= 0) return;
  const cg = new THREE.Group(); cg.position.set(0, (high ? 1.3 : 0.95) * r, 0); cg.scale.set(1, 0.4 + st.crest * 0.6, 1);
  if (transverse) cg.rotation.y = Math.PI / 2;
  g.add(cg);
  mk(cg, tube('crest', [[0, -0.1, 0.75], [0, 0.42, 0.45], [0, 0.55, 0], [0, 0.42, -0.5], [0, 0.0, -0.95]], 0.2), T(st.crestColor), [0, 0, 0], [r, r, r]);
  mk(cg, tube('crest2', [[0, 0.0, 0.6], [0, 0.62, 0.25], [0, 0.66, -0.2], [0, 0.35, -0.7]], 0.17), T(shade(st.crestColor, 1.25)), [0, 0, 0], [r, r, r]);
}
function cheekGuards(g, m, r) { [-1, 1].forEach(sd => ball(g, [sd * 0.88 * r, -0.42 * r, 0.32 * r], r, m, [0.12, 0.55, 0.4])); }
function neckGuard(g, st, r, flare) { mk(g, G('neckguard' + flare, () => new THREE.CylinderGeometry(1, flare, 0.45, 14, 1, true, Math.PI - 1.3, 2.6)), T(st.metal, true), [0, -0.16 * r, -0.05 * r], [r, r, r]); }
function band(g, mat, y, rx, rz, t) { mk(g, TOR(), mat, [0, y, 0], [rx, rz, t || 1.4 * rx], [Math.PI / 2, 0, 0]); }

function helmet(g, st, r) {
  const m = T(st.metal), mDark = T(shade(st.metal, 0.7)), sec = T(st.secondary), dark = T('#120c10');
  switch (st.helmet) {
    case 'galea':
    case 'centurion':
      mk(g, HEMI(), m, [0, 0.04 * r, 0], [1.13 * r, 1.12 * r, 1.16 * r]);
      band(g, sec, 0.08 * r, 1.13 * r, 1.16 * r);
      neckGuard(g, st, r, 1.45);
      cheekGuards(g, m, r);
      ball(g, [0, 1.1 * r, 0], 0.16 * r, sec);
      crestTube(g, st, r, false, st.helmet === 'centurion');
      break;
    case 'montefortino':
      mk(g, HEMI(), m, [0, 0.02 * r, 0], [1.12 * r, 1.3 * r, 1.15 * r]);
      band(g, mDark, 0.02 * r, 1.14 * r, 1.17 * r);
      neckGuard(g, st, r, 1.2);
      cheekGuards(g, m, r);
      ball(g, [0, 1.32 * r, 0], 0.17 * r, m);
      if (st.crest > 0) { const pg = new THREE.Group(); pg.position.set(0, 1.4 * r, 0); pg.scale.set(1, 0.5 + st.crest * 0.5, 1); g.add(pg); mk(pg, tube('plume', [[0, 0, 0], [0, 0.3, -0.25], [0, 0.15, -0.7], [0, -0.3, -0.95]], 0.17), T(st.crestColor), [0, 0, 0], [r, r, r]); }
      break;
    case 'corinthian':
    case 'chalcidian':
      if (st.helmet === 'corinthian') {
        ball(g, [0, 0.02 * r, 0.02 * r], r, m, [1.17, 1.22, 1.2]);
        [-1, 1].forEach(sd => mk(g, BOX(), dark, [sd * 0.38 * r, 0.12 * r, 1.12 * r], [0.38 * r, 0.14 * r, 0.12 * r], [0, sd * 0.3, -sd * 0.1]));
        mk(g, BOX(), dark, [0, -0.55 * r, 1.08 * r], [0.14 * r, 0.6 * r, 0.12 * r]);
      } else {                                   // open face, nasal bar, cheek pieces
        mk(g, HEMI(), m, [0, 0.0, 0], [1.15 * r, 1.22 * r, 1.18 * r]);
        neckGuard(g, st, r, 1.3);
        [-1, 1].forEach(sd => ball(g, [sd * 0.78 * r, -0.38 * r, 0.5 * r], r, m, [0.16, 0.55, 0.45]));
      }
      mk(g, BOX(), mDark, [0, -0.05 * r, 1.2 * r], [0.11 * r, 0.38 * r, 0.07 * r]);
      band(g, mDark, 0.38 * r, 1.14 * r, 1.17 * r);
      if (st.crest > 0) seg(g, [0, 1.1 * r, 0], [0, 1.45 * r, 0], 0.1 * r, 0.08 * r, m);
      crestTube(g, st, r, true, false);
      break;
    case 'attic':
      mk(g, HEMI(), m, [0, 0.02 * r, 0], [1.14 * r, 1.2 * r, 1.17 * r]);
      mk(g, G('peak', () => new THREE.CylinderGeometry(1.0, 1.22, 0.22, 16, 1, true, -0.95, 1.9)), T(st.metal, true), [0, 0.12 * r, 0], [1.1 * r, r, 1.1 * r]);
      neckGuard(g, st, r, 1.35);
      [-1, 1].forEach(sd => ball(g, [sd * 0.86 * r, -0.4 * r, 0.42 * r], r, m, [0.12, 0.55, 0.45]));
      band(g, sec, 0.06 * r, 1.15 * r, 1.18 * r);
      crestTube(g, st, r, false, false);
      break;
    case 'pilos':
      mk(g, lathe('pilos', [[0, 0], [1.12, 0], [1.05, 0.35], [0.7, 1.0], [0.2, 1.42], [0, 1.48]], 18), m, [0, -0.05 * r, 0], [r, r * (0.8 + 0.3 * st.crest), r]);
      band(g, mDark, -0.03 * r, 1.12 * r, 1.12 * r);
      break;
    case 'boeotian':
      mk(g, HEMI(), m, [0, 0.05 * r, 0], [1.08 * r, 1.25 * r, 1.08 * r]);
      mk(g, G('brimB', () => new THREE.CylinderGeometry(1.12, 1.75, 0.5, 18, 1, true)), T(st.metal, true), [0, -0.12 * r, 0], [r, r, r]);
      band(g, mDark, 0.1 * r, 1.1 * r, 1.1 * r);
      break;
    case 'nemes': {
      const cloth = T(st.crestColor), gold = T(st.metal);
      mk(g, HEMI(), cloth, [0, 0.0, -0.02 * r], [1.16 * r, (1.18 + 0.2 * st.crest) * r, 1.18 * r]);
      band(g, gold, 0.05 * r, 1.15 * r, 1.18 * r);
      for (let k = 1; k < 4; k++) mk(g, TOR(), gold, [0, (0.05 + k * 0.25) * r, -0.02 * r], [(1.15 - k * 0.12) * r, (1.18 - k * 0.12) * r, 1.1 * r], [Math.PI / 2, 0, 0]);
      [-1, 1].forEach(sd => {
        mk(g, BOX(), cloth, [sd * 0.85 * r, -0.95 * r, 0.25 * r], [0.38 * r, 1.4 * r, 0.16 * r], [0, 0, sd * 0.08]);
        for (let k = 0; k < 4; k++) mk(g, BOX(), gold, [sd * 0.85 * r, (-0.45 - k * 0.32) * r, 0.34 * r], [0.39 * r, 0.06 * r, 0.02 * r], [0, 0, sd * 0.08]);
      });
      mk(g, BOX(), cloth, [0, -0.7 * r, -0.85 * r], [1.25 * r, 1.25 * r, 0.3 * r], [-0.15, 0, 0]);
      uraeus(g, gold, r, 1.0);
      break;
    }
    case 'khepresh': {
      const gold = T(st.metal);
      mk(g, lathe('khepresh', [[0, 0], [1.06, 0], [1.16, 0.45], [1.22, 0.95], [1.06, 1.4], [0.62, 1.66], [0, 1.7]], 18), T(st.crestColor), [0, -0.1 * r, -0.12 * r], [r, r * (0.8 + 0.25 * st.crest), r * 1.05]);
      for (let k = 0; k < 16; k++) { const a = k * 2.4, y = 0.25 + (k % 4) * 0.28; ball(g, [Math.sin(a) * 1.18 * r, y * r, Math.cos(a) * 1.18 * r - 0.12 * r], 0.07 * r, gold).geometry = LSPH(); }
      band(g, gold, -0.06 * r, 1.07 * r, 1.12 * r);
      uraeus(g, gold, r, 1.08);
      break;
    }
    case 'khat':
      mk(g, HEMI(), T(st.primary), [0, 0.0, -0.02 * r], [1.15 * r, 1.12 * r, 1.18 * r]);
      ball(g, [0, -0.25 * r, -0.85 * r], r, T(st.primary), [0.72, 0.62, 0.58]);
      band(g, T(st.secondary), 0.06 * r, 1.15 * r, 1.18 * r);
      break;
    case 'wig': {
      const hair = T(st.hair);
      ball(g, [0, 0.12 * r, -0.12 * r], r, hair, [1.22, 1.12, 1.15]);
      [-1, 1].forEach(sd => mk(g, BOX(), hair, [sd * 0.98 * r, -0.55 * r, -0.05 * r], [0.32 * r, 1.0 * r, 0.95 * r]));
      mk(g, BOX(), hair, [0, -0.5 * r, -0.75 * r], [1.9 * r, 1.0 * r, 0.4 * r]);
      mk(g, BOX(), hair, [0, 0.52 * r, 0.78 * r], [1.5 * r, 0.26 * r, 0.3 * r]);
      for (let k = -3; k <= 3; k++) mk(g, BOX(), T(shade(st.hair, 2.2)), [k * 0.27 * r, -0.2 * r, -0.97 * r], [0.03 * r, 1.4 * r, 0.03 * r]);
      band(g, T(st.metal), 0.3 * r, 1.2 * r, 1.14 * r, 0.6 * r);
      break;
    }
    case 'tiara': {
      const k = 0.7 + 0.45 * st.crest;
      mk(g, lathe('tiara', [[0, 0], [1.06, 0], [1.04, 0.55], [0.96, 1.1], [0.7, 1.42], [0, 1.5]], 18), T(st.crestColor), [0, 0.1 * r, -0.02 * r], [r, r * k, r]);
      band(g, T(st.secondary), 0.18 * r, 1.07 * r, 1.09 * r, 1.6 * r);
      curls(g, st, r);
      break;
    }
    case 'bashlyk': {
      const felt = T(st.crestColor);
      mk(g, HEMI(), felt, [0, 0.02 * r, -0.04 * r], [1.2 * r, (1.25 + 0.15 * st.crest) * r, 1.2 * r]);
      mk(g, CONE(), felt, [0, (1.25 + 0.15 * st.crest) * r, 0.2 * r], [0.45 * r, 0.6 * r * (0.6 + 0.5 * st.crest), 0.45 * r], [0.75, 0, 0]);
      [-1, 1].forEach(sd => ball(g, [sd * 0.95 * r, -0.35 * r, 0.0], r, felt, [0.28, 0.85, 0.8]));
      ball(g, [0, -0.78 * r, 0.3 * r], r, felt, [0.95, 0.38, 0.75]);               // covers the chin
      mk(g, BOX(), felt, [0, -0.6 * r, -0.85 * r], [1.4 * r, 1.2 * r, 0.3 * r], [-0.15, 0, 0]);
      band(g, T(st.secondary), 0.08 * r, 1.2 * r, 1.2 * r, 0.8 * r);
      break;
    }
    case 'fillet':
      for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; ball(g, [Math.sin(a) * 1.02 * r, (0.35 + (k % 2) * 0.05) * r, Math.cos(a) * 1.02 * r - 0.04 * r], 0.15 * r, T(k % 2 ? st.secondary : st.crestColor)).geometry = LSPH(); }
      ball(g, [0, 0.32 * r, -1.1 * r], 0.17 * r, T(st.secondary));
      curls(g, st, r);
      break;
    case 'hat':
      mk(g, CYL(), T('#8a6a3c'), [0, 0.5 * r, 0], [1.9 * r, 0.08 * r, 1.9 * r]);
      mk(g, HEMI(), T('#a8844e'), [0, 0.5 * r, 0], [0.88 * r, 0.75 * r, 0.88 * r]);
      band(g, T(st.secondary), 0.6 * r, 0.85 * r, 0.85 * r);
      break;
    default:
      ball(g, [0, 0.5 * r, 0.55 * r], r, T(st.hair), [0.7, 0.3, 0.4]);  // fringe
  }
}
function uraeus(g, gold, r, z) {           // rearing cobra on Egyptian headdresses
  seg(g, [0, 0.45 * r, z * r], [0, 0.78 * r, (z + 0.08) * r], 0.08 * r, 0.05 * r, gold);
  ball(g, [0, 0.8 * r, (z + 0.12) * r], 0.09 * r, gold, [1, 0.8, 1.2]);
}
function curls(g, st, r) {                 // Persian curled hair at the back
  for (let a = 0; a < 7; a++) { const t = Math.PI * 0.6 + a * 0.3; ball(g, [Math.sin(t) * 0.9 * r, -0.4 * r, Math.cos(t) * 0.9 * r], 0.24 * r, T(st.hair)); }
}

// ── Shields (built around the grip, facing +z) ──
const CAP = () => G('cap', () => new THREE.SphereGeometry(1, 20, 6, 0, Math.PI * 2, 0, 0.5));
function shield(g, st) {
  const s = st.shieldSize, face = T(st.shieldColor, true), trim = T(st.secondary), metal = T(st.metal);
  const boss = (r, z) => mk(g, HEMI(), metal, [0, 0, z || 0.004], [r * s, 0.03 * s, r * s], [Math.PI / 2, 0, 0]);
  switch (st.shield) {
    case 'scutum': {
      mk(g, G('scutum', () => new THREE.CylinderGeometry(0.2, 0.2, 0.34, 16, 1, true, -0.6, 1.2)), face, [0, 0, -0.2 * s], [s, s, s]);
      mk(g, G('scutumRim', () => new THREE.CylinderGeometry(0.197, 0.197, 0.36, 16, 1, true, -0.63, 1.26)), T(st.secondary, true), [0, 0, -0.2 * s], [s, s, s]);
      boss(0.042);
      [[0.55, 1], [-0.55, 1], [0.55, -1], [-0.55, -1]].forEach(([a, sy]) => mk(g, BOX(), trim, [Math.sign(a) * 0.04 * s, sy * 0.06 * s, 0.002], [0.01 * s, 0.09 * s, 0.006], [0, 0, a * sy]));
      [-1, 1].forEach(sy => mk(g, BOX(), trim, [0, sy * 0.12 * s, 0], [0.012 * s, 0.07 * s, 0.006]));
      break;
    }
    case 'oval':                          // Republican oval scutum with a wooden spine
      mk(g, CAP(), face, [0, 0, -0.29 * s], [0.33 * s, 0.33 * s, 0.6 * s], [Math.PI / 2, 0, 0]);
      mk(g, TOR(), trim, [0, 0, 0.0], [0.158 * s, 0.287 * s, 0.15]);
      mk(g, BOX(), T(shade(st.shieldColor, 0.7)), [0, 0, 0.038 * s], [0.025 * s, 0.5 * s, 0.012]);
      boss(0.045, 0.04 * s);
      break;
    case 'parma':
      mk(g, CYL(), face, [0, 0, 0], [0.12 * s, 0.022, 0.12 * s], [Math.PI / 2, 0, 0]);
      mk(g, TOR(), metal, [0, 0, 0.004], [0.12 * s, 0.12 * s, 0.2]);
      boss(0.035, 0.012);
      break;
    case 'aspis':
      mk(g, CAP(), metal, [0, 0, -0.29 * s], [0.42 * s, 0.33 * s, 0.42 * s], [Math.PI / 2, 0, 0]);
      mk(g, CAP(), T(st.primary), [0, 0, -0.282 * s], [0.31 * s, 0.33 * s, 0.31 * s], [Math.PI / 2, 0, 0]);
      mk(g, TOR(), T(shade(st.metal, 0.8)), [0, 0, 0.0], [0.2 * s, 0.2 * s, 0.12 * s]);
      [-1, 1].forEach(sd => mk(g, BOX(), trim, [sd * 0.035 * s, -0.01 * s, 0.045 * s], [0.018 * s, 0.13 * s, 0.01], [0, 0, sd * 0.38]));  // Λ
      break;
    case 'pelte':                         // crescent-shaped wicker shield of the peltasts
      mk(g, G('pelte', () => new THREE.TorusGeometry(0.085, 0.055, 6, 20, Math.PI * 1.3)), face, [0, 0, 0], [s, s, 0.25 * s], [0, 0, -Math.PI * 1.15]);
      ball(g, [0, -0.03 * s, 0.012], 0.02 * s, trim);
      break;
    case 'tower':
      mk(g, BOX(), face, [0, -0.04 * s, 0], [0.18 * s, 0.28 * s, 0.02]);
      mk(g, CYL(), face, [0, 0.1 * s, 0], [0.09 * s, 0.02, 0.09 * s], [Math.PI / 2, 0, 0]);
      [[0.04, 0.03, 0.04], [-0.05, -0.07, 0.035], [0.03, -0.12, 0.03], [-0.03, 0.1, 0.025]].forEach(([x, y, r]) => ball(g, [x * s, y * s, 0.012], r * s, T('#4a3220'), [1, 0.85, 0.15]));
      mk(g, BOX(), T('#6b4a2e'), [0, -0.18 * s, 0.006], [0.19 * s, 0.015 * s, 0.025]);
      break;
    case 'bossed':
      mk(g, BOX(), face, [0, -0.03 * s, 0], [0.15 * s, 0.22 * s, 0.02]);
      mk(g, CYL(), face, [0, 0.08 * s, 0], [0.075 * s, 0.02, 0.075 * s], [Math.PI / 2, 0, 0]);
      mk(g, BOX(), metal, [0, -0.14 * s, 0.006], [0.16 * s, 0.015 * s, 0.025]);
      mk(g, TOR(), metal, [0, 0.08 * s, 0.006], [0.075 * s, 0.075 * s, 0.2]);
      boss(0.04, 0.012);
      break;
    case 'wicker': {
      const wood = T('#6b4a2e');
      mk(g, BOX(), face, [0, 0, 0], [0.19 * s, 0.34 * s, 0.018]);
      for (let k = -3; k <= 3; k++) mk(g, BOX(), T(shade(st.shieldColor, 0.7)), [0, k * 0.045 * s, 0.011], [0.19 * s, 0.012 * s, 0.006]);
      [-1, 1].forEach(sd => { mk(g, BOX(), wood, [sd * 0.095 * s, 0, 0.012], [0.014 * s, 0.35 * s, 0.014]); mk(g, BOX(), wood, [0, sd * 0.17 * s, 0.012], [0.2 * s, 0.014 * s, 0.014]); });
      mk(g, G('cres', () => new THREE.TorusGeometry(0.04, 0.008, 4, 12, Math.PI)), T(st.secondary), [0, 0.02 * s, 0.018], [s, s, s], [0, 0, Math.PI]);
      break;
    }
    case 'taka':                          // violin-shaped wicker shield seen at Persepolis
      [[0.1, 0.1], [-0.1, 0.115]].forEach(([y, r]) => mk(g, CYL(), face, [0, y * s, 0], [r * s, 0.02, r * s], [Math.PI / 2, 0, 0]));
      mk(g, BOX(), face, [0, 0, 0], [0.13 * s, 0.2 * s, 0.02]);
      for (let k = -4; k <= 4; k++) mk(g, BOX(), T(shade(st.shieldColor, 0.7)), [0, k * 0.045 * s, 0.011], [(0.2 - Math.abs(Math.abs(k) - 2.2) * 0.02) * s, 0.01 * s, 0.006]);
      [[0.1, 0.1], [-0.1, 0.115]].forEach(([y, r]) => mk(g, TOR(), T(st.secondary), [0, y * s, 0.004], [r * s, r * s, 0.15]));
      break;
  }
}

// ── Weapons (built around the grip, pointing up +y) ──
const BLADE = () => G('blade', () => new THREE.CylinderGeometry(0.08, 1, 1, 4, 1));
function grip(g, st, dark, pommel) {
  seg(g, [0, -0.03, 0], [0, 0.02, 0], 0.009, 0.009, dark);
  ball(g, [0, -0.037, 0], 0.014, T(pommel || st.secondary));
}
function weapon(g, st) {
  const L = st.weaponLen, wood = T('#6b4a2e'), metal = T(st.metal), bright = T(shade(st.metal, 1.15)), dark = T('#2a1d14');
  const spearShaft = () => { seg(g, [0, -0.22 * L, 0], [0, 0.44 * L, 0], 0.008, 0.007, wood); ball(g, [0, 0.5 * L, 0], 1, metal, [0.02, 0.065, 0.007]); seg(g, [0, 0.43 * L, 0], [0, 0.45 * L, 0], 0.011, 0.009, metal); };
  switch (st.weapon) {
    case 'sword':                            // gladius
      grip(g, st, dark);
      mk(g, BOX(), T(st.secondary), [0, 0.025, 0], [0.045, 0.012, 0.02]);
      mk(g, BLADE(), bright, [0, 0.03 + 0.09 * L, 0], [0.02, 0.18 * L, 0.006]);
      break;
    case 'xiphos':                           // leaf-shaped blade
      grip(g, st, dark, st.metal);
      mk(g, BOX(), metal, [0, 0.025, 0], [0.05, 0.01, 0.016]);
      ball(g, [0, 0.03 + 0.1 * L, 0], 1, bright, [0.022, 0.11 * L, 0.005]);
      break;
    case 'kopis':                            // forward-curving chopper
      grip(g, st, dark, st.metal);
      mk(g, tube('kopis', [[0, 0.02, 0], [0.004, 0.09, 0], [0.018, 0.16, 0], [0.006, 0.22, 0]], 0.014, 12), bright, [0, 0, 0], [1, L, 0.35]);
      break;
    case 'khopesh':                          // sickle sword
      grip(g, st, dark, st.metal);
      seg(g, [0, 0.02, 0], [0, 0.09 * L, 0], 0.008, 0.008, metal);
      mk(g, tube('khopesh', [[0, 0.09, 0], [0.004, 0.14, 0], [0.03, 0.19, 0], [0.07, 0.2, 0], [0.095, 0.17, 0]], 0.014, 14), bright, [0, 0, 0], [L, L, 0.4]);
      break;
    case 'akinaka':                          // short Persian sword
      grip(g, st, dark, st.secondary);
      mk(g, BOX(), T(st.secondary), [0, -0.04, 0], [0.04, 0.012, 0.016]);
      mk(g, G('akiGuard', () => new THREE.CylinderGeometry(0.02, 0.008, 0.02, 8)), T(st.secondary), [0, 0.028, 0], [1.2, 1, 0.6]);
      mk(g, BLADE(), bright, [0, 0.03 + 0.065 * L, 0], [0.018, 0.13 * L, 0.006]);
      break;
    case 'spear':
      spearShaft();
      mk(g, CONE(), metal, [0, -0.25 * L, 0], [0.01, 0.05, 0.01], [Math.PI, 0, 0]);
      break;
    case 'pomspear':                         // Immortal spear with golden pomegranate counterweight
      spearShaft();
      ball(g, [0, -0.235 * L, 0], 0.024, T('#e8b830'));
      mk(g, CONE(), T('#e8b830'), [0, -0.265 * L, 0], [0.012, 0.025, 0.012], [Math.PI, 0, 0]);
      break;
    case 'pilum':
      seg(g, [0, -0.25 * L, 0], [0, 0.26 * L, 0], 0.009, 0.009, wood);
      ball(g, [0, 0.27 * L, 0], 0.016, dark);
      seg(g, [0, 0.27 * L, 0], [0, 0.52 * L, 0], 0.004, 0.004, metal);
      mk(g, PYR(), bright, [0, 0.54 * L, 0], [0.009, 0.035, 0.009]);
      break;
    case 'epsaxe':                           // Egyptian epsilon axe
      seg(g, [0, -0.1, 0], [0, 0.26 * L, 0], 0.009, 0.008, wood);
      ball(g, [0, 0.22 * L, 0.045], 1, T(shade(st.metal, 0.95)), [0.006, 0.055, 0.045]);
      for (let k = -1; k <= 1; k++) mk(g, BOX(), metal, [0, 0.22 * L + k * 0.025, 0.012], [0.008, 0.006, 0.03]);
      break;
    case 'sagaris':                          // Persian battle axe with a back spike
      seg(g, [0, -0.15, 0], [0, 0.26 * L, 0], 0.008, 0.008, wood);
      mk(g, BOX(), bright, [0, 0.23 * L, 0.03], [0.006, 0.035, 0.04]);
      mk(g, CONE(), metal, [0, 0.23 * L, -0.035], [0.01, 0.05, 0.01], [-Math.PI / 2, 0, 0]);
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
const PLATE = ['segmentata', 'cuirass', 'musculata'];          // rigid metal on the chest
function figure(st, pose, sig) {
  sig = sig || {};
  const g = new THREE.Group(), h = st.height, b = st.bulk;
  const P = (x, y, z) => [x * b, y * h, z * b];
  const skin = T(st.skin), prim = T(st.primary), sec = T(st.secondary), metal = T(st.metal), leather = T('#4a3020');
  const A = st.armor;
  const covered = A === 'scale' || A === 'robe' || A === 'riding';  // sleeves and trousers
  const greek = A === 'cuirass' || A === 'linothorax';
  const limbMat = covered ? (A === 'robe' ? prim : T(shade(st.primary, 0.6))) : skin;
  const armMat = covered ? prim : skin;
  const ride = pose === 'ride';
  const belt = (mat) => mk(g, TOR(), mat, [0, 0.338 * h, 0], [0.085 * b, 0.068 * b, 0.35], [Math.PI / 2, 0, 0]);
  const studs = (mat, rows) => { for (let row = 0; row < rows; row++) for (let k = -2; k <= 2; k++) ball(g, [(k + (row % 2) * 0.5 - 0.25) * 0.03 * b, (0.37 + row * 0.03) * h, (0.08 + row * 0.006) * b], 0.011, mat).geometry = LSPH(); };
  const pteruges = (c1, c2, y, len) => { for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; mk(g, BOX(), T(k % 2 ? c2 : c1), [Math.sin(a) * 0.096 * b, y * h, Math.cos(a) * 0.082 * b], [0.03 * b, len * h, 0.012]).rotation.set(-0.25, a, 0, 'YXZ'); } };

  // Legs
  const legs = ride
    ? [[-1, P(-0.06, 0.3, 0), P(-0.11, 0.25, 0.09), P(-0.1, 0.12, 0.05)], [1, P(0.06, 0.3, 0), P(0.11, 0.25, 0.09), P(0.1, 0.12, 0.05)]]
    : [[-1, P(-0.045, 0.3, 0), P(-0.052, 0.165, 0.025), P(-0.052, 0.04, 0.005)], [1, P(0.045, 0.3, 0), P(0.056, 0.165, -0.01), P(0.062, 0.04, -0.035)]];
  for (const [, hip, knee, ank] of legs) {
    seg(g, hip, knee, 0.036 * b, 0.027 * b, limbMat);
    ball(g, knee, 0.027 * b, limbMat);
    seg(g, knee, ank, 0.027 * b, 0.019 * b, limbMat);
    if (greek) seg(g, [knee[0], knee[1] - 0.005, knee[2] + 0.004], [ank[0], ank[1] + 0.03, ank[2] + 0.004], 0.031 * b, 0.023 * b, metal);  // greaves
    ball(g, [ank[0], Math.max(0.02, ank[1] - 0.02), ank[2] + 0.025], 1, covered && A !== 'robe' ? T(st.secondary) : leather, [0.024 * b, 0.02, 0.048]);  // feet
    if (!covered && !greek) seg(g, [ank[0], ank[1] + 0.035, ank[2]], [ank[0], ank[1] + 0.045, ank[2]], 0.021 * b, 0.021 * b, leather);   // sandal ties
  }

  // Lower garment
  const skirt = lathe('skirt', [[0, 0.13], [0.078, 0.13], [0.09, 0.08], [0.106, 0.01], [0.112, 0], [0, 0]]);
  if (A === 'robe') {
    mk(g, lathe('robe', [[0, 0.33], [0.08, 0.33], [0.092, 0.22], [0.118, 0.05], [0.13, 0], [0, 0]]), prim, [0, 0.03 * h, 0], [b, h, b * 0.9]);
    mk(g, TOR(), sec, [0, 0.035 * h, 0], [0.13 * b, 0.117 * b, 0.3], [Math.PI / 2, 0, 0]);
  } else if (A === 'scale' || A === 'riding') {
    mk(g, lathe('coat', [[0, 0.2], [0.08, 0.2], [0.095, 0.12], [0.115, 0.01], [0.12, 0], [0, 0]]), prim, [0, 0.17 * h, 0], [b, h, b * 0.9]);
    mk(g, TOR(), sec, [0, 0.172 * h, 0], [0.12 * b, 0.108 * b, 0.3], [Math.PI / 2, 0, 0]);
  } else if (A === 'cuirass') {
    mk(g, skirt, sec, [0, 0.24 * h, 0], [b * 0.95, h * 0.85, b * 0.85]);
    pteruges(st.secondary, shade(st.secondary, 0.85), 0.3, 0.075);
  } else if (A === 'linothorax') {
    mk(g, skirt, sec, [0, 0.24 * h, 0], [b * 0.95, h * 0.85, b * 0.85]);
    pteruges(st.secondary, shade(st.secondary, 0.85), 0.31, 0.06);
    pteruges(shade(st.secondary, 0.92), shade(st.secondary, 0.8), 0.27, 0.06);
  } else if (A === 'musculata') {
    mk(g, skirt, prim, [0, 0.23 * h, 0], [b, h, b * 0.86]);
    pteruges(shade(st.primary, 0.75), shade(st.secondary, 0.9), 0.3, 0.075);
  } else {
    mk(g, skirt, prim, [0, 0.23 * h, 0], [b, h, b * 0.86]);
    if (A === 'linen' || A === 'corselet') mk(g, PYR(), sec, [0, 0.29 * h, 0.08 * b], [0.04 * b, 0.11 * h, 0.012], [Math.PI, Math.PI / 4, 0]);   // front apron
    if (A === 'hamata' || A === 'squamata') mk(g, lathe('mailhem', [[0, 0.06], [0.09, 0.06], [0.104, 0], [0, 0]]), T(shade(st.metal, A === 'hamata' ? 0.7 : 0.85)), [0, 0.29 * h, 0], [b, h, b * 0.86]);
  }

  // Torso
  const torso = lathe('torso', [[0, 0], [0.08, 0], [0.09, 0.04], [0.105, 0.09], [0.112, 0.12], [0.098, 0.15], [0.05, 0.175], [0, 0.18]]);
  const torsoMat = PLATE.includes(A) ? metal : A === 'hamata' ? T(shade(st.metal, 0.72)) : A === 'squamata' ? T(shade(st.metal, 0.88))
    : A === 'corselet' ? T(shade(st.metal, 0.8)) : A === 'linen' ? skin : A === 'linothorax' ? sec : prim;
  mk(g, torso, torsoMat, [0, 0.34 * h, 0], [b, h, b * 0.78]);
  const shoulderPlates = (c1, c2) => [-1, 1].forEach(sd => { for (let k = 0; k < 3; k++) mk(g, HEMI(), T(k % 2 ? c2 : c1), [sd * (0.085 + k * 0.012) * b, (0.5 - k * 0.025) * h, 0], [0.055 * b, 0.03, 0.06 * b], [0, 0, -sd * (0.5 + k * 0.25)]); });
  if (A === 'segmentata') {
    const bandM = T(shade(st.metal, 0.68));
    [[0.356, 0.087], [0.385, 0.096], [0.414, 0.105], [0.443, 0.11]].forEach(([y, r]) => mk(g, TOR(), bandM, [0, y * h, 0], [r * b, r * b * 0.8, 0.25], [Math.PI / 2, 0, 0]));
    shoulderPlates(st.metal, shade(st.metal, 0.68));
  } else if (A === 'cuirass' || A === 'musculata') {
    [-1, 1].forEach(sd => ball(g, [sd * 0.042 * b, 0.445 * h, 0.064 * b], 1, metal, [0.05 * b, 0.035, 0.03]));
    for (let k = 0; k < 3; k++) mk(g, BOX(), T(shade(st.metal, 0.7)), [0, (0.36 + k * 0.025) * h, 0.074 * b], [0.06 * b, 0.004, 0.006]);
    if (A === 'musculata') mk(g, TOR(), sec, [0, 0.4 * h, 0], [0.1 * b, 0.08 * b, 0.25], [Math.PI / 2, 0, 0]);   // officer's sash
  } else if (A === 'hamata') {
    shoulderPlates(shade(st.metal, 0.72), shade(st.metal, 0.6));        // doubled mail on the shoulders
  } else if (A === 'squamata' || A === 'corselet') {
    studs(T(A === 'squamata' ? st.secondary : st.metal), 4);
  } else if (A === 'linothorax') {
    [-1, 1].forEach(sd => mk(g, BOX(), sec, [sd * 0.06 * b, 0.505 * h, 0], [0.05 * b, 0.012, 0.13 * b], [0, 0, -sd * 0.25]));
    studs(metal, 2);
  } else if (A === 'linen') {
    ['metal', 'secondary', 'metal', 'secondary'].forEach((c, k) => mk(g, G('collar', () => new THREE.CylinderGeometry(0.05, 0.1, 0.02, 18, 1, true)), T(st[c], true), [0, (0.505 - k * 0.016) * h, 0], [b * (1 + k * 0.05), h, b * 0.8 * (1 + k * 0.05)]));
  } else if (A === 'scale') {
    studs(T(shade(st.secondary, 0.85)), 4);
    mk(g, TOR(), sec, [0, 0.505 * h, 0], [0.055 * b, 0.045 * b, 0.4], [Math.PI / 2, 0, 0]);
  } else if (A === 'riding') {
    mk(g, BOX(), sec, [0.03 * b, 0.43 * h, 0.075 * b], [0.012, 0.16 * h, 0.006], [0, 0, 0.3]);   // wrap-over coat edge
  }
  if (A === 'corselet') mk(g, G('collar', () => new THREE.CylinderGeometry(0.05, 0.1, 0.02, 18, 1, true)), T(st.secondary, true), [0, 0.505 * h, 0], [b, h, b * 0.8]);
  belt(A === 'robe' || A === 'scale' || A === 'riding' || A === 'linen' || A === 'corselet' || A === 'linothorax' ? sec : leather);
  if (A === 'segmentata' || A === 'hamata' || A === 'squamata') for (let k = -1.5; k <= 1.5; k++) { mk(g, BOX(), leather, [k * 0.018 * b, 0.3 * h, 0.075 * b], [0.008, 0.075 * h, 0.006]); ball(g, [k * 0.018 * b, 0.262 * h, 0.077 * b], 0.006, metal); }

  // Cloak
  if (st.cape === 'short' || st.cape === 'long') {
    const long = st.cape === 'long', cm = T(st.capeColor, true);
    mk(g, G(long ? 'capeL' : 'capeS', () => new THREE.CylinderGeometry(0.105, long ? 0.15 : 0.125, long ? 0.34 : 0.2, 14, 1, true, Math.PI - 1.25, 2.5)), cm,
       [0, (long ? 0.33 : 0.4) * h, -0.012 * b], [b, h, b * 0.85]);
    [-1, 1].forEach(sd => ball(g, [sd * 0.085 * b, 0.495 * h, 0.04 * b], 0.014, T(st.metal)));
  }

  // Arms: positions depend on what the hands hold
  const hasShield = st.shield && st.shield !== 'none';
  const W = st.weapon, oneHand = ['sword', 'xiphos', 'kopis', 'khopesh', 'akinaka', 'epsaxe', 'sagaris'].includes(W);
  let L, R;   // [elbow, hand] for left (shield) and right (weapon) arms
  if (W === 'bow') { L = [P(-0.13, 0.46, 0.1), P(-0.06, 0.47, 0.2)]; R = [P(0.17, 0.46, 0.0), P(0.06, 0.47, 0.1)]; }
  else {
    L = hasShield ? [P(-0.16, 0.4, 0.05), P(-0.125, 0.37, 0.12)] : [P(-0.155, 0.39, 0.0), P(-0.155, 0.29, 0.03)];
    if (oneHand) R = [P(0.17, 0.4, 0.03), P(0.15, 0.36, 0.12)];
    else if (['spear', 'pomspear', 'pilum', 'staff', 'pack'].includes(W)) R = [P(0.17, 0.4, 0.02), P(0.165, 0.38, 0.09)];
    else if (W === 'pick') R = [P(0.17, 0.42, 0.0), P(0.13, 0.5, 0.04)];
    else R = [P(0.155, 0.39, 0.0), P(0.155, 0.29, 0.03)];
  }
  if (ride) { L = [P(-0.13, 0.39, 0.08), P(-0.06, 0.36, 0.16)]; if (W !== 'bow' && !['spear', 'pomspear', 'pilum'].includes(W)) R = [P(0.13, 0.39, 0.08), P(0.06, 0.36, 0.16)]; }
  const bracer = PLATE.includes(A);
  [[-1, L], [1, R]].forEach(([sd, [el, hand]]) => {
    const sh = P(sd * 0.118, 0.49, 0);
    ball(g, sh, 0.04 * b, PLATE.includes(A) || A === 'hamata' || A === 'squamata' ? (A === 'hamata' ? T(shade(st.metal, 0.72)) : prim) : armMat);
    seg(g, sh, el, 0.031 * b, 0.025 * b, armMat);
    ball(g, el, 0.025 * b, armMat);
    seg(g, el, hand, 0.025 * b, 0.02 * b, covered ? prim : skin);
    if (covered) mk(g, TOR(), sec, hand.map((v, i) => i === 1 ? v + 0.012 : v), [0.022 * b, 0.022 * b, 0.3], [Math.PI / 2, 0, 0]);
    if (bracer) {
      const at = f => hand.map((v, i) => v + (el[i] - v) * f);
      seg(g, at(0.15), at(0.5), 0.024 * b, 0.026 * b, leather);
    }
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
    const sg = new THREE.Group(); sg.position.set(L[1][0] - 0.005, L[1][1] - 0.03 * h, L[1][2] + 0.04); sg.rotation.y = 0.28; sg.scale.setScalar(sig.shield || 1); g.add(sg); shield(sg, st);
  }
  if (W === 'pack') {
    const pk = sig.pack || 1;
    ball(g, P(0, 0.4 + 0.05 * (pk - 1), -0.12 - 0.05 * (pk - 1)), 1, T('#8a6a3c'), [0.09 * b * pk, 0.12 * h * pk, 0.06 * pk]);
    seg(g, P(-0.09 * pk, 0.5 + 0.08 * (pk - 1), -0.12 - 0.05 * (pk - 1)), P(0.09 * pk, 0.5 + 0.08 * (pk - 1), -0.12 - 0.05 * (pk - 1)), 0.035 * pk, 0.035 * pk, T(st.secondary));
    const wg = new THREE.Group(); wg.position.set(R[1][0], R[1][1], R[1][2]); g.add(wg); weapon(wg, Object.assign({}, st, { weapon: 'stick' }));
  } else if (W) {
    const wg = new THREE.Group(); wg.position.set(R[1][0], R[1][1], R[1][2]); wg.scale.setScalar(sig.weapon || 1); g.add(wg);
    if (oneHand) wg.rotation.x = 0.9;
    if (['spear', 'pomspear', 'pilum'].includes(W) && ride) wg.rotation.x = 0.45;   // raised lance: a lowered one points at the camera and vanishes
    if (W === 'pick') { wg.rotation.x = -0.9; wg.rotation.z = -0.3; }
    if (W === 'bow') wg.position.set(L[1][0], L[1][1], L[1][2]);
    weapon(wg, st);
  }
  if (W === 'bow') {   // quiver (Persian gorytos is the same idea)
    seg(g, P(0.05, 0.33, -0.1), P(-0.05, 0.53, -0.1), 0.025, 0.03, leather);
    for (let k = -1; k <= 1; k++) mk(g, BOX(), T('#efe6d0'), P(-0.055 + k * 0.012, 0.56, -0.1), [0.006, 0.035, 0.012], [0, 0, 0.45]);
  }
  if (W === 'akinaka' || W === 'sagaris') ball(g, P(0.075, 0.31, 0.05), 1, leather, [0.018, 0.05, 0.012]);   // scabbard on the belt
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

function chariot(g, st, team) {
  [-1, 1].forEach(sd => { const sub = new THREE.Group(); sub.position.set(sd * 0.1, 0, 0.3); sub.scale.setScalar(0.72); g.add(sub); horse(sub, Object.assign({}, st, { primary: team })); });   // team-colour blankets
  const body = T(st.primary), trim = T(st.secondary);
  mk(g, BOX(), T('#6b4a2e'), [0, 0.11, -0.1], [0.24, 0.02, 0.18]);
  mk(g, G('cart', () => new THREE.CylinderGeometry(0.13, 0.13, 0.12, 14, 1, true, -Math.PI / 2, Math.PI)), T(team, true), [0, 0.18, -0.1], [1, 1, 0.9]);   // team-colour car
  mk(g, G('cartRim', () => new THREE.TorusGeometry(0.13, 0.008, 4, 14, Math.PI)), trim, [0, 0.24, -0.1], [1, 0.9, 1], [-Math.PI / 2, 0, Math.PI]);
  [-1, 1].forEach(sd => {
    const w = new THREE.Group(); w.position.set(sd * 0.15, 0.1, -0.12); w.rotation.y = Math.PI / 2; g.add(w);
    mk(w, TOR(), trim, [0, 0, 0], [0.1, 0.1, 0.25]);
    for (let k = 0; k < 4; k++) mk(w, BOX(), T('#6b4a2e'), [0, 0, 0], [0.008, 0.19, 0.008], [0, 0, k * Math.PI / 4]);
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
  mk(g, G('sail', () => new THREE.CylinderGeometry(0.5, 0.5, 0.34, 12, 1, true, -0.46, 0.92)), T(team, true), [0, 0.42, -0.48], [1, 1, 1]);
  mk(g, BOX(), T(st.secondary, true), [0, 0.44, 0.022], [0.36, 0.05, 0.006]);
  [-1, 1].forEach(sd => mk(g, BOX(), T(team), [sd * 0.164, 0.12, 0], [0.014, 0.06, 0.66]));   // team-colour gunwale bands
  mk(g, BOX(), T(team, true), [0.06, 0.64, 0], [0.12, 0.05, 0.005]);                           // pennant
  for (let k = -2; k <= 2; k++) [-1, 1].forEach(sd => seg(g, [sd * 0.15, 0.12, k * 0.1], [sd * 0.32, -0.02, k * 0.1 - 0.03], 0.007, 0.006, T('#c9a35a')));
  for (let k = -1; k <= 1; k++) [-1, 1].forEach(sd => mk(g, CYL(), T(k ? team : st.metal), [sd * 0.17, 0.17, k * 0.14], [0.055, 0.014, 0.055], [0, 0, Math.PI / 2]));   // shields along the rail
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
  group.traverseVisible(o => {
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

// One mesh for a whole static model (city, resource): one draw call instead of one per part
const staticMat = new THREE.MeshToonMaterial({ color: '#ffffff', vertexColors: true, gradientMap: ramp, side: THREE.DoubleSide });
// Merged shapes are cached by what they look like, so a map rebuild reuses them instead of merging again
const staticGeo = new Map();
function bakeStatic(key, make) {
  let geo = staticGeo.get(key);
  if (!geo) { geo = bake(make()); staticGeo.set(key, geo); }
  const m = new THREE.Mesh(geo, staticMat);
  m.castShadow = true;
  return m;
}
// Join two baked geometries
function joinGeo(a, b) {
  const out = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'color']) {
    const A = a.attributes[k].array, B = b.attributes[k].array, arr = new Float32Array(A.length + B.length);
    arr.set(A); arr.set(B, A.length);
    out.setAttribute(k, new THREE.BufferAttribute(arr, 3));
  }
  out.computeBoundingSphere();
  return out;
}

// outline: ink width (fraction of distance). The map uses a thin line, the Workshop a thicker one.
// rank: veteran rank 0-3, shown as gold pips on the front of the base
FR.buildUnitModel = function (type, civ, team, styleOverride, outline, rank) {
  const st = styleOverride ? sanitize(civ, type, Object.assign(FR.defaultStyle(civ, type), styleOverride)) : FR.getStyle(civ, type), D = U[type];
  const root = new THREE.Group();
  // Team-colour base disc and ring (not on boats); merged into the body mesh but left out of the ink outline
  const baseG = new THREE.Group();
  if (type !== 'galley') {
    // Bevelled team-colour disc with a dark rim, so the unit reads against any ground
    mk(baseG, lathe('baseTop', [[0, 0.05], [0.2, 0.05], [0.225, 0.035], [0.225, 0.02], [0, 0.02]], 12), T(team));
    mk(baseG, lathe('baseRim', [[0.2, 0.0], [0.275, 0.0], [0.275, 0.022], [0.255, 0.042], [0.218, 0.046], [0.2, 0.046]], 12), T(shade(team, 0.42)));
    for (let k = 0; k < (rank || 0); k++) {
      const a = (k - ((rank || 0) - 1) / 2) * 0.42;
      mk(baseG, G('pip', () => new THREE.OctahedronGeometry(1, 0)), T('#f4c84a'), [Math.sin(a) * 0.25, 0.055, Math.cos(a) * 0.25], [0.04, 0.035, 0.04], [0, a, 0]);
    }
  }
  const raw = new THREE.Group();
  if (type === 'catapult') catapult(raw, st, team);
  else if (type === 'galley') galley(raw, st, team);
  else if (type === 'chariot') { LOD = 0.65; try { chariot(raw, st, team); const f = figure(st, 'stand', SIG[type]); f.position.set(0, 0.12, -0.12); f.scale.setScalar(0.8); raw.add(f); } finally { LOD = 1; } }
  else if (D && D.mounted) { horse(raw, st); const f = figure(st, 'ride', SIG[type]); f.position.set(0, 0.385 - 0.3 * st.height * 0.85, -0.02); f.scale.setScalar(0.85); raw.add(f); }
  else raw.add(figure(st, 'stand', SIG[type]));
  const geo = bake(raw);
  const body = new THREE.Group(); root.add(body);
  const mesh = new THREE.Mesh(baseG.children.length ? joinGeo(bake(baseG), geo) : geo, unitMat);
  mesh.castShadow = true; mesh.userData.baked = true; body.add(mesh);
  const ink = new THREE.Mesh(geo, FR.outlineMat(outline || 0.0011)); body.add(ink);
  if (mesh.geometry !== geo) ink.userData.baked = true;
  Object.assign(root.userData, { body, mesh, ink });
  return root;
};
// Free the merged geometry of a model that is no longer used
FR.disposeUnitModel = m => m.traverse(o => { if (o.userData.baked) o.geometry.dispose(); });

// ── Cities ──
function house(g, civ, x, z, s, rot) {
  const p = new THREE.Group(); p.position.set(x, 0, z); p.scale.setScalar(s); p.rotation.y = rot || 0; g.add(p);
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
// City grammar: each civ lays its town out its own way, seeded by the city id so a city keeps its look,
// and grows with its level. Walls, harbour, capital landmark and a terracotta banner in team colour.
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function column(g, x, z, h, mat) { mk(g, CYL(), mat, [x, h / 2, z], [0.018, h, 0.018]); mk(g, BOX(), mat, [x, h + 0.008, z], [0.04, 0.016, 0.04]); }
function palm(g, x, z, r) {
  seg(g, [x, 0, z], [x + 0.02, 0.22, z], 0.012, 0.009, T('#8a6a3c'));
  for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2 + r; mk(g, CONE(), T('#4f8f3a'), [x + 0.02 + Math.sin(a) * 0.05, 0.21, z + Math.cos(a) * 0.05], [0.025, 0.11, 0.012], [Math.PI / 2 - 0.5, a, 0]); }
}
// Candidate house spots, best first, for each civ's layout
function citySpots(civ, R) {
  const out = [];
  if (civ === 'romans') {                                   // orthogonal grid around the forum
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) out.push([i * 0.19 + (R() - 0.5) * 0.02, j * 0.19 + (R() - 0.5) * 0.02, 0]);
  } else if (civ === 'egyptians') {                         // rows along the river axis
    for (let j = -3; j <= 3; j++) for (const i of [-1, 1, -2, 2]) out.push([i * 0.17 + (R() - 0.5) * 0.03, j * 0.18 + (R() - 0.5) * 0.04, 0]);
  } else if (civ === 'persians') {                          // rings around a garden court
    for (const [r, n] of [[0.32, 7], [0.52, 11]]) { const o = R() * 6; for (let k = 0; k < n; k++) { const a = o + k / n * Math.PI * 2; out.push([Math.sin(a) * r, Math.cos(a) * r, -a]); } }
  } else {                                                  // Greeks and villages: scattered up the hillside
    for (let k = 0; k < 40; k++) { const a = R() * Math.PI * 2, r = 0.18 + Math.sqrt(R()) * 0.42; out.push([Math.sin(a) * r, Math.cos(a) * r, (R() - 0.5) * 1.2]); }
  }
  out.forEach(o => { o[3] = Math.hypot(o[0], o[1]) + (R() - 0.5) * 0.12; });   // near the centre first, a little shuffled
  return out.sort((a, b) => a[3] - b[3]);
}
function cityParts(c, civ, team, harborDir) {
  const g = new THREE.Group();
  const neutral = c.owner < 0, L = Math.min(c.level, 8), R = rng((c.id + 1) * 7919 + (civ || 'v').length * 31);
  const keep = [];                                          // reserved circles [x, z, r]
  const free = (x, z, r) => Math.hypot(x, z) < 0.64 && keep.every(([a, b, q]) => Math.hypot(x - a, z - b) > q + r);
  if (!neutral && c.capital) keep.push([0, -0.22, 0.3]);
  if (!neutral) keep.push([0.48, -0.2, 0.08]);              // banner
  if (c.harbor && harborDir != null) keep.push([Math.sin(harborDir) * 0.55, Math.cos(harborDir) * 0.55, 0.16]);
  const big = !neutral && L >= 3, bigger = !neutral && L >= 5;
  // Civic buildings that appear as the city grows
  if (big) {
    if (civ === 'romans') {                                 // forum: paved square with a colonnade
      const fx = c.capital ? 0.18 : 0, fz = c.capital ? 0.2 : 0;
      mk(g, BOX(), T('#d9cfb8'), [fx, 0.008, fz], [0.3, 0.016, 0.24]);
      for (let k = -2; k <= 2; k++) column(g, fx + k * 0.065, fz - 0.1, 0.12, T('#f2ead8'));
      keep.push([fx, fz, 0.2]);
    } else if (civ === 'greeks') {                          // stoa: long roofed colonnade
      const a = R() * Math.PI, x = Math.sin(a) * 0.3, z = Math.cos(a) * 0.3 + (c.capital ? 0.12 : 0), p = new THREE.Group(); p.position.set(x, 0, z); p.rotation.y = a; g.add(p);
      for (let k = -3; k <= 3; k++) column(p, k * 0.05, 0.04, 0.1, T('#ffffff'));
      mk(p, BOX(), T('#f4f1ea'), [0, 0.115, 0], [0.38, 0.03, 0.14]); mk(p, BOX(), T('#c26a3d'), [0, 0.14, 0], [0.4, 0.02, 0.16]);
      keep.push([x, z, 0.22]);
    } else if (civ === 'egyptians') {                       // pair of obelisks
      [-1, 1].forEach(sd => { mk(g, BOX(), T('#e6cf9a'), [sd * 0.1, 0.12, 0.3], [0.035, 0.24, 0.035]); mk(g, PYR(), T('#f2d36b'), [sd * 0.1, 0.26, 0.3], [0.03, 0.04, 0.03], [0, Math.PI / 4, 0]); });
      keep.push([0, 0.3, 0.16]);
    } else if (civ === 'persians') {                        // paradise garden with a pool
      mk(g, BOX(), T('#6aa84f'), [0, 0.006, c.capital ? 0.18 : 0], [0.26, 0.012, 0.26]);
      mk(g, BOX(), T('#3a8fc0'), [0, 0.014, c.capital ? 0.18 : 0], [0.08, 0.008, 0.2]);
      keep.push([0, c.capital ? 0.18 : 0, 0.18]);
    }
  }
  if (bigger) {
    if (civ === 'romans') {                                 // aqueduct arches along one edge
      const a = R() * Math.PI * 2, p = new THREE.Group(); p.position.set(Math.sin(a) * 0.56, 0, Math.cos(a) * 0.56); p.rotation.y = a + Math.PI / 2; g.add(p);
      for (let k = -2; k <= 2; k++) mk(p, BOX(), T('#cdbf9f'), [k * 0.08, 0.09, 0], [0.025, 0.18, 0.04]);
      mk(p, BOX(), T('#cdbf9f'), [0, 0.19, 0], [0.38, 0.03, 0.045]);
    } else if (civ === 'greeks') {                          // theatre cut into the slope
      const a = R() * Math.PI * 2, x = Math.sin(a) * 0.42, z = Math.cos(a) * 0.42;
      if (free(x, z, 0.12)) { for (let k = 0; k < 3; k++) mk(g, G('theatre' + k, () => new THREE.TorusGeometry(0.06 + k * 0.03, 0.014, 3, 10, Math.PI)), T('#ece6d8'), [x, 0.015 + k * 0.022, z], [1, 1, 1], [-Math.PI / 2, 0, a]); keep.push([x, z, 0.14]); }
    } else if (civ === 'egyptians') {
      for (let k = 0; k < 3; k++) { const a = R() * Math.PI * 2, r = 0.5 + R() * 0.12; palm(g, Math.sin(a) * r, Math.cos(a) * r, R()); }
    } else if (civ === 'persians') {                        // gate towers
      const a = R() * Math.PI * 2;
      [-1, 1].forEach(sd => { const b = a + sd * 0.25; mk(g, BOX(), T('#d8c49a'), [Math.sin(b) * 0.56, 0.12, Math.cos(b) * 0.56], [0.07, 0.24, 0.07], [0, b, 0]); mk(g, BOX(), T('#3aa6a0'), [Math.sin(b) * 0.56, 0.25, Math.cos(b) * 0.56], [0.08, 0.02, 0.08], [0, b, 0]); });
    }
  }
  // Houses
  const n = neutral ? 2 : Math.min(2 + L * 2, 14);
  let placed = 0;
  for (const [x, z, rot] of citySpots(neutral ? null : civ, R)) {
    if (placed >= n) break;
    const sc = 0.78 + R() * 0.3;
    if (!free(x, z, 0.085 * sc)) continue;
    house(g, neutral ? null : civ, x, z, sc, civ === 'romans' ? 0 : rot);
    keep.push([x, z, 0.085 * sc]); placed++;
  }
  if (!neutral && c.capital) landmark(g, civ);
  if (!neutral) {                                           // terracotta banner in team colour
    const tc = T('#b5532e');
    mk(g, CYL(), tc, [0.48, 0.22, -0.2], [0.014, 0.44, 0.014]);
    mk(g, SPH(), tc, [0.48, 0.45, -0.2], [0.025, 0.025, 0.025]);
    mk(g, BOX(), tc, [0.565, 0.385, -0.2], [0.18, 0.016, 0.012]);
    mk(g, BOX(), T(team, true), [0.565, 0.32, -0.2], [0.16, 0.12, 0.008]);
    mk(g, BOX(), tc, [0.565, 0.255, -0.2], [0.17, 0.014, 0.012]);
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
}
FR.buildCityModel = (c, civ, team, harborDir) => bakeStatic(
  ['city', c.id, c.owner < 0 ? '-' : civ, Math.min(c.level, 8), !!c.walls, !!c.capital, c.harbor ? harborDir : '', team].join('|'),
  () => cityParts(c, civ, team, harborDir));

// ── Resources & improvements ──
FR.buildResourceModel = (res, improved, team) => bakeStatic(['res', res, !!improved, team || ''].join('|'), () => resourceParts(res, improved, team));
function resourceParts(res, improved, team) {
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
}
})();
