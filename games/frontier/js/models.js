/* Frontier Realms — parametric 3D models (units, cities, resources) built from simple shapes.
   Every unit is driven by a "style" (colours, helmet, shield, sliders) so the Workshop can reshape it. */
(function () {
'use strict';
const FR = window.FR, U = FR.UNITS;
const STYLE_KEY = 'frontier-styles-v1';

// ── Toon materials (shared ramp gives the painted, banded shading) ──
const ramp = (() => {
  const t = new THREE.DataTexture(new Uint8Array([90, 150, 210, 255]), 4, 1, THREE.LuminanceFormat);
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
const HEMI = () => G('hemi', () => new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2));
const CYL = () => G('cyl', () => new THREE.CylinderGeometry(1, 1, 1, 12));
const BOX = () => G('box', () => new THREE.BoxGeometry(1, 1, 1));
const CONE = () => G('cone', () => new THREE.ConeGeometry(1, 1, 12));
const PYR = () => G('pyr', () => new THREE.ConeGeometry(1, 1, 4));

// ── Styles ──
const CIV_STYLE = {
  romans:    { primary: '#b3261e', secondary: '#e8c35a', metal: '#c9ccd1', skin: '#d9a27a', crestColor: '#d8282b', shieldColor: '#b3261e', armor: 'metal', helmet: 'galea',      shield: 'scutum' },
  greeks:    { primary: '#2d6fc0', secondary: '#f1ece0', metal: '#c8923c', skin: '#dca57c', crestColor: '#2a2230', shieldColor: '#c8923c', armor: 'metal', helmet: 'corinthian', shield: 'aspis' },
  egyptians: { primary: '#f2ede0', secondary: '#2c5fb3', metal: '#d9a521', skin: '#b27a52', crestColor: '#2c5fb3', shieldColor: '#e8dcc4', armor: 'cloth', helmet: 'nemes',      shield: 'tower' },
  persians:  { primary: '#6a3fa0', secondary: '#e2b84a', metal: '#b8bcc4', skin: '#c58f68', crestColor: '#e2b84a', shieldColor: '#8a6a3c', armor: 'cloth', helmet: 'tiara',      shield: 'wicker' },
};
const SLIDER_DEFAULTS = { height: 1, bulk: 1, shieldSize: 1, crest: 1, weaponLen: 1 };
const TYPE_STYLE = {
  warrior:  { weapon: 'sword', shield: 'round' },
  legionary:{ weapon: 'sword' },
  hoplite:  { weapon: 'spear' },
  spearman: { weapon: 'spear' },
  immortal: { weapon: 'spear' },
  archer:   { weapon: 'bow', shield: 'none' },
  horseman: { weapon: 'spear', shield: 'none' },
  chariot:  { weapon: 'bow', shield: 'none' },
  healer:   { weapon: 'staff', shield: 'none', helmet: 'none', armor: 'cloth' },
  settler:  { weapon: 'pack', shield: 'none', helmet: 'hat', armor: 'cloth' },
  worker:   { weapon: 'pick', shield: 'none', helmet: 'none', armor: 'cloth' },
  catapult: {}, galley: {},
};
FR.STYLE_OPTIONS = {
  helmet: [['galea', 'Roman galea'], ['corinthian', 'Greek corinthian'], ['nemes', 'Egyptian nemes'], ['tiara', 'Persian tiara'], ['hat', 'Traveller hat'], ['none', 'Bare head']],
  shield: [['scutum', 'Scutum (curved)'], ['aspis', 'Aspis (round bronze)'], ['tower', 'Tall hide'], ['wicker', 'Wicker spara'], ['round', 'Round wood'], ['none', 'None']],
  weapon: [['sword', 'Sword'], ['spear', 'Spear'], ['bow', 'Bow'], ['staff', 'Staff'], ['pick', 'Pick'], ['pack', 'Pack']],
  armor:  [['metal', 'Metal armor'], ['cloth', 'Cloth tunic']],
  colors: [['primary', 'Tunic'], ['secondary', 'Trim'], ['metal', 'Metal'], ['skin', 'Skin'], ['crestColor', 'Crest / headdress'], ['shieldColor', 'Shield']],
  sliders: [['height', 'Height', 0.8, 1.25], ['bulk', 'Build', 0.8, 1.35], ['shieldSize', 'Shield size', 0.6, 1.5], ['crest', 'Crest height', 0, 2], ['weaponLen', 'Weapon length', 0.6, 1.5]],
};
let saved = {};
try { saved = JSON.parse(localStorage.getItem(STYLE_KEY) || '{}') || {}; } catch (e) { saved = {}; }
FR.defaultStyle = (civ, type) => Object.assign({}, SLIDER_DEFAULTS, CIV_STYLE[civ] || CIV_STYLE.romans, TYPE_STYLE[type] || {});
FR.getStyle = (civ, type) => Object.assign(FR.defaultStyle(civ, type), (saved[civ] || {})[type] || {});
FR.setStyle = (civ, type, style) => {
  saved[civ] = saved[civ] || {};
  saved[civ][type] = style;
  try { localStorage.setItem(STYLE_KEY, JSON.stringify(saved)); } catch (e) { /* ignore */ }
  FR.styleVersion = (FR.styleVersion || 0) + 1;
};
FR.resetStyle = (civ, type) => { if (saved[civ]) delete saved[civ][type]; FR.setStyle(civ, type, undefined); };
FR.styleVersion = 0;

// ── Figure parts ──
function helmet(g, st, r) {
  const m = T(st.metal), cr = T(st.crestColor), sec = T(st.secondary);
  switch (st.helmet) {
    case 'galea':
      mk(g, HEMI(), m, [0, 0, 0], [r * 1.1, r * 1.05, r * 1.1]);
      [-1, 1].forEach(sd => mk(g, BOX(), m, [sd * r * 0.95, -r * 0.45, r * 0.25], [r * 0.12, r * 0.6, r * 0.5]));
      if (st.crest > 0) mk(g, BOX(), cr, [0, r * (1.05 + 0.35 * st.crest), 0], [r * 0.28, r * 0.7 * st.crest, r * 1.7]);
      break;
    case 'corinthian':
      mk(g, HEMI(), m, [0, 0, 0], [r * 1.12, r * 1.1, r * 1.12]);
      [-1, 1].forEach(sd => mk(g, BOX(), m, [sd * r * 0.7, -r * 0.5, r * 0.65], [r * 0.35, r * 0.8, r * 0.2]));
      mk(g, BOX(), m, [0, -r * 0.3, r * 1.0], [r * 0.15, r * 0.6, r * 0.12]);
      if (st.crest > 0) {
        mk(g, CYL(), m, [0, r * 1.25, 0], [r * 0.1, r * 0.4, r * 0.1]);
        mk(g, BOX(), cr, [0, r * (1.45 + 0.45 * st.crest), -r * 0.1], [r * 0.3, r * 0.9 * st.crest, r * 2.0]);
      }
      break;
    case 'nemes':
      mk(g, HEMI(), sec, [0, 0, 0], [r * 1.12, r * (1.05 + 0.25 * st.crest), r * 1.12]);
      [-1, 1].forEach(sd => mk(g, BOX(), sec, [sd * r * 0.95, -r * 1.0, r * 0.15], [r * 0.4, r * 1.6, r * 0.35]));
      [-1, 1].forEach(sd => mk(g, BOX(), T(st.primary), [sd * r * 0.96, -r * 0.6, r * 0.15], [r * 0.42, r * 0.12, r * 0.37]));
      mk(g, BOX(), sec, [0, -r * 0.7, -r * 0.8], [r * 1.2, r * 1.3, r * 0.3]);
      mk(g, SPH(), T(st.metal), [0, r * 0.75, r * 1.0], [r * 0.15, r * 0.2, r * 0.15]);
      break;
    case 'tiara':
      mk(g, CYL(), cr, [0, r * (0.55 + 0.3 * st.crest), 0], [r * 0.95, r * (0.9 + 0.6 * st.crest), r * 0.95]);
      mk(g, SPH(), T('#2b1d14'), [0, -r * 0.75, r * 0.65], [r * 0.55, r * 0.55, r * 0.35]);
      break;
    case 'hat':
      mk(g, CYL(), T('#a07a45'), [0, r * 0.45, 0], [r * 1.9, r * 0.1, r * 1.9]);
      mk(g, CONE(), T('#c9a35a'), [0, r * 0.9, 0], [r * 0.9, r * 0.9, r * 0.9]);
      break;
    default:
      mk(g, HEMI(), T('#2b1d14'), [0, r * 0.1, -r * 0.05], [r * 1.04, r * 0.95, r * 1.04]);
  }
}

function shield(g, st) {
  const s = st.shieldSize, face = T(st.shieldColor, true), trim = T(st.secondary), metal = T(st.metal);
  switch (st.shield) {
    case 'scutum': {
      const geo = G('scutum', () => new THREE.CylinderGeometry(0.16, 0.16, 0.3, 10, 1, true, -0.65, 1.3));
      mk(g, geo, face, [0, 0, -0.16 * s], [s, s, s]);
      mk(g, BOX(), trim, [0, 0, 0.012], [0.2 * s, 0.018 * s, 0.01]);
      mk(g, SPH(), metal, [0, 0, 0.01], [0.03 * s, 0.03 * s, 0.02 * s]);
      break;
    }
    case 'aspis':
      mk(g, CYL(), metal, [0, 0, 0], [0.16 * s, 0.025, 0.16 * s], [Math.PI / 2, 0, 0]);
      mk(g, CYL(), T(st.primary), [0, 0, 0.014], [0.12 * s, 0.01, 0.12 * s], [Math.PI / 2, 0, 0]);
      mk(g, BOX(), trim, [0, 0, 0.022], [0.025 * s, 0.14 * s, 0.006]);
      break;
    case 'tower':
      mk(g, BOX(), face, [0, -0.03 * s, 0], [0.17 * s, 0.26 * s, 0.02]);
      mk(g, CYL(), face, [0, 0.1 * s, 0], [0.085 * s, 0.02, 0.085 * s], [Math.PI / 2, 0, 0]);
      mk(g, SPH(), T('#6b4a2e'), [0.03 * s, 0.02 * s, 0.012], [0.035 * s, 0.03 * s, 0.005]);
      mk(g, SPH(), T('#6b4a2e'), [-0.04 * s, -0.08 * s, 0.012], [0.03 * s, 0.035 * s, 0.005]);
      break;
    case 'wicker':
      mk(g, BOX(), face, [0, 0, 0], [0.18 * s, 0.32 * s, 0.02]);
      for (let k = -2; k <= 2; k++) mk(g, BOX(), T('#5e4526'), [0, k * 0.06 * s, 0.012], [0.18 * s, 0.012 * s, 0.005]);
      break;
    case 'round':
      mk(g, CYL(), T('#8a5a32'), [0, 0, 0], [0.14 * s, 0.025, 0.14 * s], [Math.PI / 2, 0, 0]);
      mk(g, SPH(), metal, [0, 0, 0.014], [0.035 * s, 0.035 * s, 0.02]);
      break;
  }
}

function weapon(g, st) {
  const L = st.weaponLen, wood = T('#7a5232'), metal = T(st.metal);
  switch (st.weapon) {
    case 'sword':
      mk(g, BOX(), metal, [0, 0.1 * L, 0], [0.022, 0.18 * L, 0.01]);
      mk(g, BOX(), T(st.secondary), [0, 0.01, 0], [0.06, 0.015, 0.02]);
      break;
    case 'spear':
      mk(g, CYL(), wood, [0, 0.12 * L, 0], [0.009, 0.5 * L, 0.009]);
      mk(g, CONE(), metal, [0, 0.4 * L, 0], [0.022, 0.07, 0.022]);
      break;
    case 'bow':
      mk(g, G('bow', () => new THREE.TorusGeometry(0.14, 0.009, 5, 14, Math.PI)), wood, [0, 0.05, 0], [L, L, L], [0, Math.PI / 2, Math.PI / 2]);
      mk(g, CYL(), T('#eee6d0'), [0, 0.05, 0], [0.002, 0.28 * L, 0.002]);
      break;
    case 'staff':
      mk(g, CYL(), wood, [0, 0.12 * L, 0], [0.011, 0.46 * L, 0.011]);
      mk(g, SPH(), T(st.secondary), [0, 0.36 * L, 0], [0.035, 0.035, 0.035]);
      break;
    case 'pick':
      mk(g, CYL(), wood, [0, 0.08 * L, 0], [0.01, 0.26 * L, 0.01]);
      mk(g, BOX(), metal, [0, 0.21 * L, 0], [0.16, 0.025, 0.025]);
      break;
  }
}

// Standing (or seated) person built from a style
function figure(st, seated) {
  const g = new THREE.Group(), h = st.height, b = st.bulk;
  const skin = T(st.skin), prim = T(st.primary), sec = T(st.secondary);
  const torsoMat = st.armor === 'metal' ? T(st.metal) : prim;
  if (!seated) {
    [-1, 1].forEach(sd => {
      mk(g, CYL(), skin, [sd * 0.045 * b, 0.1 * h, 0], [0.034 * b, 0.2 * h, 0.034 * b]);
      mk(g, BOX(), T('#5b3a22'), [sd * 0.045 * b, 0.015, 0.02], [0.05 * b, 0.03, 0.08]);
    });
  } else {
    [-1, 1].forEach(sd => mk(g, CYL(), skin, [sd * 0.08 * b, 0.12 * h, 0.04], [0.032 * b, 0.18 * h, 0.032 * b], [0.4, 0, sd * 0.5]));
  }
  mk(g, G('skirt', () => new THREE.CylinderGeometry(0.09, 0.125, 0.12, 12)), prim, [0, 0.25 * h, 0], [b, h, b]);
  mk(g, G('torso', () => new THREE.CylinderGeometry(0.105, 0.088, 0.17, 12)), torsoMat, [0, 0.385 * h, 0], [b, h, b * 0.92]);
  mk(g, CYL(), sec, [0, 0.31 * h, 0], [0.095 * b, 0.018, 0.095 * b]);
  if (st.armor !== 'metal') mk(g, G('collar', () => new THREE.TorusGeometry(0.075, 0.016, 6, 16)), sec, [0, 0.465 * h, 0], [b, b, b], [Math.PI / 2, 0, 0]);
  else mk(g, BOX(), sec, [0, 0.37 * h, 0.09 * b], [0.12 * b, 0.02, 0.01]);
  [-1, 1].forEach(sd => {
    mk(g, SPH(), prim, [sd * 0.115 * b, 0.45 * h, 0], [0.04 * b, 0.035 * b, 0.04 * b]);
    mk(g, CYL(), skin, [sd * 0.13 * b, 0.37 * h, 0.03], [0.027 * b, 0.15 * h, 0.027 * b], [0.35, 0, sd * 0.25]);
  });
  const r = 0.072 * h;
  const head = new THREE.Group(); head.position.set(0, 0.54 * h, 0); g.add(head);
  mk(head, SPH(), skin, [0, 0, 0], [r, r * 1.05, r]);
  [-1, 1].forEach(sd => mk(head, SPH(), T('#1c1218'), [sd * r * 0.38, r * 0.1, r * 0.9], [r * 0.12, r * 0.14, r * 0.08]));
  helmet(head, st, r);
  if (st.shield && st.shield !== 'none') {
    const sg = new THREE.Group(); sg.position.set(-0.17 * b, 0.33 * h, 0.07); sg.rotation.y = 0.35; g.add(sg); shield(sg, st);
  }
  if (st.weapon === 'pack') {
    mk(g, BOX(), T('#8a6a3c'), [0, 0.38 * h, -0.13 * b], [0.16 * b, 0.18 * h, 0.08]);
    mk(g, CYL(), T(st.secondary), [0, 0.49 * h, -0.13 * b], [0.03, 0.18 * b, 0.03], [0, 0, Math.PI / 2]);
  } else if (st.weapon) {
    const wg = new THREE.Group(); wg.position.set(0.16 * b, 0.29 * h, 0.07); g.add(wg); weapon(wg, st);
  }
  return g;
}

function horse(g, st) {
  const c = T('#7a5232'), dark = T('#3b2618');
  mk(g, SPH(), c, [0, 0.24, 0], [0.11, 0.1, 0.25]);
  [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(([x, z]) => mk(g, CYL(), c, [x * 0.06, 0.1, z * 0.15], [0.022, 0.2, 0.022]));
  mk(g, CYL(), c, [0, 0.35, 0.22], [0.05, 0.2, 0.05], [0.6, 0, 0]);
  mk(g, BOX(), c, [0, 0.43, 0.3], [0.07, 0.07, 0.15], [0.3, 0, 0]);
  mk(g, BOX(), dark, [0, 0.4, 0.17], [0.02, 0.14, 0.1], [0.6, 0, 0]);
  mk(g, CYL(), dark, [0, 0.22, -0.26], [0.02, 0.16, 0.02], [-0.5, 0, 0]);
  mk(g, BOX(), T(st.primary), [0, 0.32, -0.02], [0.18, 0.03, 0.2]);
}

function chariot(g, st) {
  const sub = new THREE.Group(); sub.position.set(0, 0, 0.3); sub.scale.setScalar(0.8); g.add(sub); horse(sub, st);
  mk(g, BOX(), T(st.primary), [0, 0.15, -0.08], [0.26, 0.1, 0.18]);
  mk(g, BOX(), T(st.secondary), [0, 0.21, 0.01], [0.26, 0.03, 0.02]);
  [-1, 1].forEach(sd => {
    mk(g, G('wheel', () => new THREE.TorusGeometry(0.1, 0.014, 5, 14)), T(st.secondary), [sd * 0.15, 0.1, -0.08], null, [0, Math.PI / 2, 0]);
    mk(g, CYL(), T('#5b3a22'), [sd * 0.15, 0.1, -0.08], [0.012, 0.2, 0.012], [0, 0, Math.PI / 2]);
  });
  mk(g, CYL(), T('#5b3a22'), [0, 0.15, 0.12], [0.01, 0.3, 0.01], [Math.PI / 2, 0, 0]);
}

function catapult(g, st, team) {
  const wood = T('#7a5232'), dark = T('#4a3220');
  mk(g, BOX(), wood, [0, 0.1, 0], [0.3, 0.05, 0.42]);
  [-1, 1].forEach(sd => {
    [-1, 1].forEach(fz => mk(g, CYL(), dark, [sd * 0.17, 0.08, fz * 0.14], [0.07, 0.03, 0.07], [0, 0, Math.PI / 2]));
    mk(g, BOX(), wood, [sd * 0.1, 0.22, 0.02], [0.04, 0.22, 0.04]);
  });
  mk(g, BOX(), wood, [0, 0.32, 0.02], [0.24, 0.035, 0.04]);
  mk(g, CYL(), wood, [0, 0.27, -0.08], [0.018, 0.44, 0.018], [-1.0, 0, 0]);
  mk(g, SPH(), dark, [0, 0.45, -0.26], [0.06, 0.04, 0.06]);
  mk(g, BOX(), T(st.metal), [0, 0.18, 0.16], [0.1, 0.08, 0.08]);
  mk(g, BOX(), T(team, true), [0.13, 0.42, 0.12], [0.005, 0.1, 0.12]);
  mk(g, CYL(), dark, [0.13, 0.33, 0.07], [0.006, 0.3, 0.006]);
}

function galley(g, st, team) {
  mk(g, SPH(), T('#7a5232'), [0, 0.06, 0], [0.16, 0.09, 0.42]);
  mk(g, BOX(), T('#5b3a22'), [0, 0.12, 0], [0.2, 0.03, 0.55]);
  mk(g, BOX(), T(st.secondary), [0, 0.12, 0.28], [0.06, 0.06, 0.06]);
  mk(g, CYL(), T('#4a3220'), [0, 0.36, 0], [0.012, 0.5, 0.012]);
  mk(g, BOX(), T(team, true), [0, 0.42, 0.01], [0.34, 0.24, 0.008]);
  mk(g, BOX(), T(st.secondary, true), [0, 0.42, 0.016], [0.34, 0.04, 0.008]);
  for (let k = -2; k <= 2; k++) [-1, 1].forEach(sd => mk(g, BOX(), T('#c9a35a'), [sd * 0.2, 0.08, k * 0.08], [0.16, 0.01, 0.015], [0, 0, sd * 0.4]));
}

FR.buildUnitModel = function (type, civ, team, styleOverride) {
  const st = styleOverride || FR.getStyle(civ, type), D = U[type];
  const root = new THREE.Group();
  const base = mk(root, CYL(), T(team), [0, 0.02, 0], [0.32, 0.04, 0.32]);
  base.castShadow = false;
  const body = new THREE.Group(); root.add(body);
  if (type === 'catapult') catapult(body, st, team);
  else if (type === 'galley') { base.visible = false; galley(body, st, team); }
  else if (D && D.mounted && type === 'chariot') { chariot(body, st); const f = figure(st, false); f.position.set(0, 0.12, -0.1); f.scale.setScalar(0.85); body.add(f); }
  else if (D && D.mounted) { horse(body, st); const f = figure(st, true); f.position.set(0, 0.2, -0.02); f.scale.setScalar(0.85); body.add(f); }
  else body.add(figure(st, false));
  root.userData.body = body;
  return root;
};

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
