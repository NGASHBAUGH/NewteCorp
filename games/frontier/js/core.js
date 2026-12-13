/* Frontier Realms — core rules: RNG, hex geometry, data tables, map generation, game actions.
   Pure game logic (no DOM), so it can be tested headless and reused for seeded weekly challenges. */
(function () {
'use strict';
const FR = window.FR = window.FR || {};

// ── Seeded RNG (state lives in the save so games are reproducible) ──
function rand(s) {
  let a = s.rs = (s.rs + 0x6D2B79F5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
FR.rand = rand;
FR.pick = (s, arr) => arr[Math.floor(rand(s) * arr.length)];
FR.hashSeed = str => { let h = 2166136261; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
function shuffle(s, arr) { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rand(s) * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }

// ── Hex geometry: pointy-top hexes, "odd-r" rectangular layout ──
// Direction k matches hex edge k (E, SE, SW, W, NW, NE) for border drawing.
const DIRS = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
const GEO = {};
FR.geo = function (W, H) {
  const key = W + 'x' + H;
  if (GEO[key]) return GEO[key];
  const N = W * H, q = new Int16Array(N), r = new Int16Array(N), nb = [], nbd = [];
  for (let row = 0; row < H; row++) for (let col = 0; col < W; col++) {
    const i = row * W + col; q[i] = col - ((row - (row & 1)) >> 1); r[i] = row;
  }
  for (let i = 0; i < N; i++) {
    const dirs = DIRS.map(([dq, dr]) => {
      const nq = q[i] + dq, nr = r[i] + dr;
      if (nr < 0 || nr >= H) return -1;
      const col = nq + ((nr - (nr & 1)) >> 1);
      return col < 0 || col >= W ? -1 : nr * W + col;
    });
    nbd.push(dirs); nb.push(dirs.filter(j => j >= 0));
  }
  const dist = (a, b) => { const dq = q[a] - q[b], dr = r[a] - r[b]; return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2; };
  const within = (i, rad) => { const out = []; for (let j = 0; j < N; j++) if (dist(i, j) <= rad) out.push(j); return out; };
  return (GEO[key] = { W, H, N, q, r, nb, nbd, dist, within });
};
const geoOf = s => FR.geo(s.W, s.H);

// ── Data tables ──
FR.TERRAIN = {
  water:    { name: 'Water',    move: 99, def: 1 },
  plains:   { name: 'Plains',   move: 1,  def: 1 },
  forest:   { name: 'Forest',   move: 2,  def: 1.5 },
  hills:    { name: 'Hills',    move: 2,  def: 1.5 },
  mountain: { name: 'Mountain', move: 3,  def: 2, tech: 'climbing' },
};
FR.RESOURCES = {
  fruit: { name: 'Wild Berries', icon: '🫐', terrain: 'plains', tech: null,      cost: 2, pop: 1, verb: 'Forage' },
  game:  { name: 'Wild Game',    icon: '🦌', terrain: 'forest', tech: 'hunting', cost: 2, pop: 1, verb: 'Hunt' },
  fish:  { name: 'Fish',         icon: '🐟', terrain: 'water',  tech: 'fishing', cost: 2, pop: 1, verb: 'Fish' },
  crop:  { name: 'Wild Grain',   icon: '🌾', terrain: 'plains', tech: 'farming', cost: 5, pop: 2, verb: 'Farm' },
  ore:   { name: 'Ore',          icon: '⛏️', terrain: 'hills',  tech: 'mining',  cost: 5, pop: 2, verb: 'Mine' },
};
FR.UNITS = {
  warrior:  { name: 'Warrior',  icon: '⚔️', cost: 2,  hp: 10, atk: 2,   def: 2, move: 1, range: 1, tech: null },
  archer:   { name: 'Archer',   icon: '🏹', cost: 3,  hp: 10, atk: 2,   def: 1, move: 1, range: 2, tech: 'archery' },
  rider:    { name: 'Rider',    icon: '🐎', cost: 3,  hp: 10, atk: 2,   def: 1, move: 2, range: 1, tech: 'riding', vision: 2 },
  spearman: { name: 'Spearman', icon: '🛡️', cost: 4,  hp: 15, atk: 1,   def: 3, move: 1, range: 1, tech: 'masonry' },
  knight:   { name: 'Knight',   icon: '🏇', cost: 8,  hp: 15, atk: 3.5, def: 1, move: 3, range: 1, tech: 'chivalry', vision: 2 },
  catapult: { name: 'Catapult', icon: '☄️', cost: 8,  hp: 10, atk: 4,   def: 0, move: 1, range: 3, tech: 'engineering' },
  champion: { name: 'Champion', icon: '🗡️', cost: 10, hp: 20, atk: 4,   def: 4, move: 1, range: 1, tech: 'smithing' },
};
FR.TECHS = {
  hunting:     { name: 'Hunting',     icon: '🦌', tier: 1, req: null,       desc: 'Hunt wild game in forests' },
  fishing:     { name: 'Fishing',     icon: '🐟', tier: 1, req: null,       desc: 'Fish in lakes and coastal waters' },
  riding:      { name: 'Riding',      icon: '🐎', tier: 1, req: null,       desc: 'Train Riders: fast scouts (move 2)' },
  farming:     { name: 'Farming',     icon: '🌾', tier: 1, req: null,       desc: 'Farm wild grain (+2 population)' },
  mining:      { name: 'Mining',      icon: '⛏️', tier: 1, req: null,       desc: 'Mine ore in the hills (+2 population)' },
  archery:     { name: 'Archery',     icon: '🏹', tier: 2, req: 'hunting',  desc: 'Train Archers: attack from 2 tiles away' },
  masonry:     { name: 'Masonry',     icon: '🧱', tier: 2, req: 'farming',  desc: 'Train Spearmen and build City Walls' },
  climbing:    { name: 'Climbing',    icon: '🧗', tier: 2, req: 'mining',   desc: 'Move through mountains (big defense bonus)' },
  chivalry:    { name: 'Chivalry',    icon: '🏇', tier: 3, req: 'riding',   desc: 'Train Knights: hard-hitting, move 3' },
  smithing:    { name: 'Smithing',    icon: '🗡️', tier: 3, req: 'mining',   desc: 'Train Champions: the strongest infantry' },
  engineering: { name: 'Engineering', icon: '☄️', tier: 3, req: 'climbing', desc: 'Train Catapults: attack from 3 tiles away' },
};
FR.TRIBES = [
  { name: 'Bison Clan', color: '#e8743b' },
  { name: 'Elk Nation', color: '#2fb5a8' },
  { name: 'Hawk Kin',   color: '#9b6dff' },
  { name: 'Wolf Pact',  color: '#e9c33f' },
];
const CITY_NAMES = ['Pine Hollow', 'Red Butte', 'Cold Spring', 'Elk Ford', 'Sage Flats', 'Iron Bluff', 'Antler Rock',
  'Dusty Gap', 'Bear Lodge', 'Crow Hill', 'Tall Grass', 'Stone Creek', 'Eagle Rest', 'Silver Lake', 'Wolf Den',
  'Cedar Draw', 'Hawk Point', 'Coyote Bend', 'Big Sky', 'Lone Pine', 'Badger Hole', 'Willow Bank', 'Granite Peak',
  'Shadow Vale', 'Sunset Mesa', 'Bitter Root', 'Owl Canyon', 'Juniper Ridge', 'Thunder Flats', 'Mesa Verde',
  'Fox Run', 'Raven Gulch', 'Copper Draw', 'Prairie Rose', 'Snake Bend', 'High Plains', 'Quiet Meadow', 'Bluebird Hill'];
const WALL_COST = 5;
FR.WALL_COST = WALL_COST;

// ── Accessors ──
FR.unitAt = (s, i) => { for (const u of s.units) if (u.tile === i) return u; return null; };
FR.cityAt = (s, i) => s.tiles[i].city >= 0 ? s.cities[s.tiles[i].city] : null;
FR.terrOwner = (s, i) => { const c = s.tiles[i].terr; return c >= 0 ? s.cities[c].owner : -1; };
FR.citiesOf = (s, p) => s.cities.filter(c => c.owner === p);
FR.unitsOf = (s, p) => s.units.filter(u => u.owner === p);
FR.has = (s, p, tech) => !tech || !!s.players[p].techs[tech];
FR.unitCap = (s, p) => FR.citiesOf(s, p).reduce((n, c) => n + c.level + 1, 0);
FR.income = (s, p) => FR.citiesOf(s, p).reduce((n, c) => n + c.level + (c.capital ? 1 : 0), 0);
FR.techCost = (s, p, id) => 2 + FR.TECHS[id].tier * 3 + Math.max(0, FR.citiesOf(s, p).length - 1) * 2;
FR.popNeeded = c => c.level + 1;
function passable(s, p, i) {
  const t = s.tiles[i].t;
  if (t === 'water') return false;
  if (t === 'mountain' && !FR.has(s, p, 'climbing')) return false;
  return true;
}
FR.passable = passable;

// ── Map generation ──
function makeNoise(seed) {
  const h = (x, y) => {
    let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed | 0, 1442695041);
    n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16;
    return (n >>> 0) / 4294967296;
  };
  return (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = h(ix, iy), b = h(ix + 1, iy), c = h(ix, iy + 1), d = h(ix + 1, iy + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

function blankState(W, H, seed, o) {
  const n = Math.max(2, Math.min(4, (o.opponents | 0) + 1));
  return {
    v: 1, seed: o.seedLabel, rs: seed | 0, W, H, turn: 1, maxTurns: o.maxTurns, cur: 0, human: 0,
    difficulty: o.difficulty, size: o.size, over: false, winner: -1, byScore: false, nextId: 1,
    tiles: [], cities: [], units: [],
    players: FR.TRIBES.slice(0, n).map((t, i) => ({
      id: i, name: t.name, color: t.color, ai: i !== 0, gold: 5, techs: {}, alive: true, kills: 0,
      explored: new Array(W * H).fill(0),
    })),
    names: [],
  };
}

function genMap(s) {
  const g = geoOf(s), N = g.N, nP = s.players.length;
  const noise = makeNoise(s.rs);
  const cx = (s.W - 1) / 2 + 0.25, cy = (s.H - 1) / 2;
  for (let i = 0; i < N; i++) {
    const col = i % s.W, row = (i / s.W) | 0, x = col + 0.5 * (row & 1), y = row;
    const dx = (x - cx) / (s.W / 2), dy = (y - cy) / (s.H / 2), edge = Math.sqrt(dx * dx + dy * dy);
    const e = noise(x * 0.3, y * 0.3) * 0.65 + noise(x * 0.65 + 31, y * 0.65 + 17) * 0.35 - Math.max(0, edge - 0.7) * 1.0;
    const m = noise(x * 0.35 + 101, y * 0.35 + 57);
    const t = e < 0.3 ? 'water' : e > 0.75 ? 'mountain' : e > 0.63 ? 'hills' : m > 0.56 ? 'forest' : 'plains';
    s.tiles.push({ t, res: null, imp: false, city: -1, terr: -1 });
  }
  const land = s.tiles.filter(t => t.t !== 'water').length;
  if (land < N * 0.45) return false;

  // Capitals: spread out with farthest-point sampling
  const cand = [];
  for (let i = 0; i < N; i++) {
    const col = i % s.W, row = (i / s.W) | 0;
    if (col < 1 || row < 1 || col > s.W - 2 || row > s.H - 2) continue;
    if (s.tiles[i].t === 'plains' || s.tiles[i].t === 'forest' || s.tiles[i].t === 'hills') cand.push(i);
  }
  if (cand.length < nP * 4) return false;
  let best = null, bestScore = -1;
  for (let k = 0; k < 40; k++) {
    const pts = [FR.pick(s, cand)];
    while (pts.length < nP) {
      let bi = -1, bd = -1;
      for (const c of cand) { const d = Math.min(...pts.map(p => g.dist(p, c))); if (d > bd) { bd = d; bi = c; } }
      pts.push(bi);
    }
    let sc = 1e9;
    for (let a = 0; a < nP; a++) for (let b = a + 1; b < nP; b++) sc = Math.min(sc, g.dist(pts[a], pts[b]));
    if (sc > bestScore) { bestScore = sc; best = pts; }
  }
  if (bestScore < Math.max(4, Math.floor(s.W / 3))) return false;

  // All capitals must be connected over land that needs no tech
  const seen = new Uint8Array(N), queue = [best[0]]; seen[best[0]] = 1;
  while (queue.length) {
    const cur = queue.pop();
    for (const n of g.nb[cur]) {
      const t = s.tiles[n].t;
      if (!seen[n] && t !== 'water' && t !== 'mountain') { seen[n] = 1; queue.push(n); }
    }
  }
  if (!best.every(p => seen[p])) return false;

  s.names = shuffle(s, CITY_NAMES.slice());
  best = shuffle(s, best);
  best.forEach((tile, p) => {
    s.tiles[tile].t = 'plains';
    const c = addCity(s, tile, p);
    c.capital = true; c.level = 1;
  });

  // Neutral villages
  const vCand = shuffle(s, [...seen.keys()].filter(i => seen[i] && s.tiles[i].t !== 'water' && s.tiles[i].t !== 'mountain'));
  const target = Math.round(N / 15);
  let placed = 0;
  for (const i of vCand) {
    if (placed >= target) break;
    if (s.cities.some(c => g.dist(c.tile, i) < (c.capital ? 3 : 3))) continue;
    addCity(s, i, -1); placed++;
  }

  // Resources
  for (let i = 0; i < N; i++) {
    const T = s.tiles[i];
    if (T.city >= 0) continue;
    const r = rand(s);
    if (T.t === 'plains') T.res = r < 0.15 ? 'fruit' : r < 0.25 ? 'crop' : null;
    else if (T.t === 'forest') T.res = r < 0.24 ? 'game' : null;
    else if (T.t === 'hills') T.res = r < 0.3 ? 'ore' : null;
    else if (T.t === 'water' && g.nb[i].some(n => s.tiles[n].t !== 'water')) T.res = r < 0.22 ? 'fish' : null;
  }
  // Fair start: every capital gets two berry bushes and one other resource next door
  for (const c of s.cities.filter(c => c.capital)) {
    const ring = shuffle(s, g.nb[c.tile].slice());
    let fruit = ring.filter(i => s.tiles[i].res === 'fruit').length;
    for (const i of ring) {
      if (fruit >= 2) break;
      const T = s.tiles[i];
      if (T.res === 'fruit' || T.t === 'water' || T.t === 'mountain') continue;
      T.t = 'plains'; T.res = 'fruit'; fruit++;
    }
    if (!ring.some(i => ['game', 'crop', 'ore', 'fish'].includes(s.tiles[i].res))) {
      const i = ring.find(i => !s.tiles[i].res && s.tiles[i].t !== 'mountain');
      if (i !== undefined) { const t = s.tiles[i].t; s.tiles[i].res = t === 'forest' ? 'game' : t === 'hills' ? 'ore' : t === 'water' ? 'fish' : 'crop'; }
    }
  }

  // Territory, starting units, vision
  s.cities.forEach(c => { if (c.owner >= 0) claimTerritory(s, c.id, 1); });
  s.cities.filter(c => c.capital).forEach(c => {
    spawnUnit(s, 'warrior', c.owner, c.tile, true);
    FR.reveal(s, c.owner, c.tile, 2);
  });
  return true;
}

function addCity(s, tile, owner) {
  const c = { id: s.cities.length, tile, owner, name: s.names.pop() || 'Outpost', level: owner >= 0 ? 1 : 0, pop: 0, walls: false, capital: false };
  s.cities.push(c);
  s.tiles[tile].city = c.id;
  s.tiles[tile].res = null;
  return c;
}
function claimTerritory(s, cid, rad) {
  for (const j of geoOf(s).within(s.cities[cid].tile, rad)) if (s.tiles[j].terr < 0) s.tiles[j].terr = cid;
}
function spawnUnit(s, type, owner, tile, ready) {
  const u = { id: s.nextId++, type, owner, tile, hp: FR.UNITS[type].hp, moved: !ready, attacked: !ready, rested: false };
  s.units.push(u);
  FR.reveal(s, owner, tile, FR.UNITS[type].vision || 1);
  return u;
}
FR.reveal = (s, p, i, rad) => { const ex = s.players[p].explored; for (const j of geoOf(s).within(i, rad)) ex[j] = 1; };

FR.newGame = function (opts) {
  const o = Object.assign({ size: 'medium', opponents: 2, difficulty: 'normal', seed: null, maxTurns: 30 }, opts || {});
  const dim = { small: 11, medium: 14, large: 18 }[o.size] || 14;
  const label = o.seed == null || o.seed === '' ? String(Math.floor(Math.random() * 1e9)) : String(o.seed);
  o.seedLabel = label;
  const base = FR.hashSeed(label);
  for (let attempt = 0; attempt < 200; attempt++) {
    const s = blankState(dim, dim, base + attempt * 7919, o);
    if (genMap(s)) { FR.startTurn(s); return s; }
  }
  throw new Error('Could not generate a map');
};

// ── Movement & combat ──
FR.reachable = function (s, u) {
  const out = new Map();
  if (u.moved || u.attacked) return out;
  const g = geoOf(s), budget = FR.UNITS[u.type].move;
  const zoc = new Set();
  for (const e of s.units) if (e.owner !== u.owner) for (const n of g.nb[e.tile]) zoc.add(n);
  const occupied = new Set(s.units.map(x => x.tile));
  const cost = new Map([[u.tile, 0]]), open = [u.tile];
  while (open.length) {
    open.sort((a, b) => cost.get(a) - cost.get(b));
    const cur = open.shift(), cc = cost.get(cur);
    if (cur !== u.tile && zoc.has(cur)) continue;           // enemies stop movement next to them
    for (const n of g.nb[cur]) {
      if (!passable(s, u.owner, n) || occupied.has(n)) continue;
      let nc = cc + FR.TERRAIN[s.tiles[n].t].move;
      if (nc > budget) { if (cur === u.tile) nc = budget; else continue; } // can always step one tile
      if (!cost.has(n) || nc < cost.get(n)) { cost.set(n, nc); open.push(n); }
    }
  }
  cost.delete(u.tile);
  return cost;
};

FR.attackTargets = function (s, u, ignoreFog) {
  if (u.attacked) return [];
  const g = geoOf(s), R = FR.UNITS[u.type].range, ex = s.players[u.owner].explored;
  return s.units.filter(e => e.owner !== u.owner && g.dist(u.tile, e.tile) <= R && (ignoreFog || ex[e.tile]));
};

FR.defBonus = function (s, d) {
  let b = FR.TERRAIN[s.tiles[d.tile].t].def;
  const c = FR.cityAt(s, d.tile);
  if (c && c.owner === d.owner) b = Math.max(b, c.walls ? 3 : 1.5);
  return b;
};

FR.preview = function (s, a, d) {
  const A = FR.UNITS[a.type], D = FR.UNITS[d.type];
  const aF = A.atk * (a.hp / A.hp);
  const dF = D.def * (d.hp / D.hp) * FR.defBonus(s, d);
  const tot = aF + dF || 1;
  const dmg = Math.max(1, Math.round(aF / tot * A.atk * 4.5));
  let ret = 0;
  if (d.hp - dmg > 0 && geoOf(s).dist(a.tile, d.tile) <= D.range) ret = Math.round(dF / tot * D.def * 4.5);
  return { dmg, ret };
};

function killUnit(s, u) { const k = s.units.indexOf(u); if (k >= 0) s.units.splice(k, 1); }

FR.move = function (s, u, i) {
  if (!FR.reachable(s, u).has(i)) return false;
  u.tile = i; u.moved = true; u.rested = false;
  FR.reveal(s, u.owner, i, FR.UNITS[u.type].vision || 1);
  return true;
};

FR.attack = function (s, a, d) {
  const pv = FR.preview(s, a, d);
  const ev = { type: 'attack', a: a.id, aType: a.type, aOwner: a.owner, d: d.id, dType: d.type, dOwner: d.owner,
               from: a.tile, to: d.tile, dmg: pv.dmg, ret: 0, killed: false, died: false, advanced: false };
  d.hp -= pv.dmg;
  a.attacked = a.moved = true; a.rested = false;
  if (d.hp <= 0) {
    killUnit(s, d); s.players[a.owner].kills++; ev.killed = true;
    if (FR.UNITS[a.type].range === 1 && passable(s, a.owner, d.tile)) {
      a.tile = d.tile; ev.advanced = true; FR.reveal(s, a.owner, a.tile, FR.UNITS[a.type].vision || 1);
    }
  } else if (pv.ret > 0) {
    a.hp -= pv.ret; ev.ret = pv.ret;
    if (a.hp <= 0) { killUnit(s, a); s.players[d.owner].kills++; ev.died = true; }
  }
  return ev;
};

// ── Cities, economy, tech ──
FR.canCapture = function (s, u) {
  const c = FR.cityAt(s, u.tile);
  if (!c || c.owner === u.owner || u.attacked) return false;
  if (c.owner >= 0 && u.moved) return false;   // enemy cities: must hold the tile for a full turn
  return true;
};

FR.capture = function (s, u) {
  const c = FR.cityAt(s, u.tile), old = c.owner;
  c.owner = u.owner;
  u.moved = u.attacked = true; u.rested = false;
  if (old < 0) { c.level = 1; c.pop = 0; claimTerritory(s, c.id, 1); }
  else c.capital = false;
  FR.reveal(s, u.owner, c.tile, 2);
  const ev = { type: 'capture', city: c.id, from: old, by: u.owner, eliminated: -1 };
  if (old >= 0 && !s.cities.some(x => x.owner === old)) {
    s.players[old].alive = false;
    s.units = s.units.filter(x => x.owner !== old);
    ev.eliminated = old;
  }
  checkWin(s);
  return ev;
};

function checkWin(s) {
  const alive = s.players.filter(p => p.alive);
  if (alive.length === 1) { s.over = true; s.winner = alive[0].id; }
  else if (!s.players[s.human].alive) { s.over = true; s.winner = -1; }
}

FR.canHarvest = function (s, p, i) {
  const T = s.tiles[i];
  if (!T.res || T.imp) return { ok: false };
  const R = FR.RESOURCES[T.res];
  const res = { ok: false, cost: R.cost, pop: R.pop };
  if (FR.terrOwner(s, i) !== p) return Object.assign(res, { why: 'Outside your territory' });
  if (!FR.has(s, p, R.tech)) return Object.assign(res, { why: `Requires ${FR.TECHS[R.tech].name}` });
  const u = FR.unitAt(s, i);
  if (u && u.owner !== p) return Object.assign(res, { why: 'An enemy is standing here' });
  if (s.players[p].gold < R.cost) return Object.assign(res, { why: 'Not enough gold' });
  return Object.assign(res, { ok: true });
};

FR.harvest = function (s, p, i) {
  if (!FR.canHarvest(s, p, i).ok) return [];
  const T = s.tiles[i], R = FR.RESOURCES[T.res];
  s.players[p].gold -= R.cost;
  T.imp = true;
  return addPop(s, s.cities[T.terr], R.pop);
};

function addPop(s, c, n) {
  const evs = [{ type: 'grow', city: c.id, pop: n }];
  c.pop += n;
  while (c.pop >= FR.popNeeded(c)) {
    c.pop -= FR.popNeeded(c);
    c.level++;
    const ev = { type: 'level', city: c.id, level: c.level, owner: c.owner, reward: '' };
    if (c.level === 3) { claimTerritory(s, c.id, 2); FR.reveal(s, c.owner, c.tile, 3); ev.reward = 'Borders expanded'; }
    else if (c.level === 4) { s.players[c.owner].gold += 5; ev.reward = '+5 gold'; }
    else if (c.level >= 5) {
      if (!FR.unitAt(s, c.tile) && FR.unitsOf(s, c.owner).length < FR.unitCap(s, c.owner)) { spawnUnit(s, 'warrior', c.owner, c.tile, false); ev.reward = 'A free Warrior joins'; }
      else { s.players[c.owner].gold += 4; ev.reward = '+4 gold'; }
    } else ev.reward = '+1 gold per turn';
    evs.push(ev);
  }
  return evs;
}

FR.canTrain = function (s, c, type) {
  const p = c.owner, U = FR.UNITS[type];
  if (!FR.has(s, p, U.tech)) return { ok: false, locked: true, why: `Requires ${FR.TECHS[U.tech].name}` };
  if (FR.unitAt(s, c.tile)) return { ok: false, why: 'City tile is occupied' };
  if (FR.unitsOf(s, p).length >= FR.unitCap(s, p)) return { ok: false, why: 'Unit limit reached — grow your cities' };
  if (s.players[p].gold < U.cost) return { ok: false, why: 'Not enough gold' };
  return { ok: true };
};
FR.train = function (s, c, type) {
  if (!FR.canTrain(s, c, type).ok) return null;
  s.players[c.owner].gold -= FR.UNITS[type].cost;
  return spawnUnit(s, type, c.owner, c.tile, false);
};

FR.canWalls = function (s, c) {
  if (c.walls) return { ok: false, why: 'Already walled' };
  if (!FR.has(s, c.owner, 'masonry')) return { ok: false, locked: true, why: 'Requires Masonry' };
  if (s.players[c.owner].gold < WALL_COST) return { ok: false, why: 'Not enough gold' };
  return { ok: true };
};
FR.buildWalls = function (s, c) {
  if (!FR.canWalls(s, c).ok) return false;
  s.players[c.owner].gold -= WALL_COST; c.walls = true; return true;
};

FR.canResearch = function (s, p, id) {
  const T = FR.TECHS[id], P = s.players[p];
  if (P.techs[id]) return { ok: false, known: true };
  if (T.req && !P.techs[T.req]) return { ok: false, locked: true, why: `Requires ${FR.TECHS[T.req].name}` };
  const cost = FR.techCost(s, p, id);
  if (P.gold < cost) return { ok: false, avail: true, cost, why: 'Not enough gold' };
  return { ok: true, avail: true, cost };
};
FR.research = function (s, p, id) {
  const r = FR.canResearch(s, p, id);
  if (!r.ok) return false;
  s.players[p].gold -= r.cost; s.players[p].techs[id] = true; return true;
};

// ── Turn flow ──
FR.startTurn = function (s) {
  const p = s.cur, P = s.players[p];
  const inc = FR.income(s, p) + (P.ai && s.difficulty === 'hard' ? 1 : 0);
  P.gold += inc;
  for (const u of s.units) {
    if (u.owner !== p) continue;
    if (u.rested) {
      const max = FR.UNITS[u.type].hp;
      u.hp = Math.min(max, u.hp + (FR.terrOwner(s, u.tile) === p ? 4 : 2));
    }
    u.moved = false; u.attacked = false; u.rested = true;
  }
  return inc;
};

FR.endTurn = function (s) {
  if (s.over) return;
  let n = s.cur;
  do { n = (n + 1) % s.players.length; if (n === 0) s.turn++; } while (!s.players[n].alive);
  s.cur = n;
  if (s.turn > s.maxTurns) {
    s.over = true; s.byScore = true; s.turn = s.maxTurns;
    s.winner = s.players.filter(p => p.alive).sort((a, b) => FR.score(s, b.id) - FR.score(s, a.id))[0].id;
    return;
  }
  FR.startTurn(s);
};

FR.score = function (s, p) {
  const P = s.players[p];
  if (!P.alive) return 0;
  let sc = 0;
  for (const c of FR.citiesOf(s, p)) sc += c.level * 20 + c.pop * 4 + (c.capital ? 10 : 0) + (c.walls ? 5 : 0);
  sc += Object.keys(P.techs).length * 12 + P.kills * 8 + FR.unitsOf(s, p).length * 3;
  return sc;
};
})();
