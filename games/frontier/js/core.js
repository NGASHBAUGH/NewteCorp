/* Frontier Realms — core rules: RNG, hex geometry, civilizations, data tables, map generation, game actions.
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

// ── Civilizations (bonuses modelled on the real empires) ──
FR.CIVS = {
  romans: {
    name: 'Romans', color: '#c0392b', emblem: '🦅',
    perks: ['Legionaries replace Warriors: tougher in attack and defense',
            'Efficient legions: every unit costs 1 less gold',
            'Roman roads: every city is automatically linked by road'],
    cities: ['Roma', 'Ostia', 'Capua', 'Neapolis', 'Ravenna', 'Verona', 'Mediolanum', 'Pompeii', 'Brundisium', 'Aquileia', 'Florentia', 'Genua'],
  },
  egyptians: {
    name: 'Egyptians', color: '#d9a521', emblem: '☥',
    perks: ['Chariots replace Horsemen: faster to hit hard, sturdier',
            'Gift of the Nile: farms grow cities by +1 extra'],
    cities: ['Thebes', 'Memphis', 'Giza', 'Abydos', 'Luxor', 'Edfu', 'Aswan', 'Heliopolis', 'Amarna', 'Saqqara', 'Karnak', 'Buto'],
  },
  persians: {
    name: 'Persians', color: '#7b4bc4', emblem: '🦁',
    perks: ['Immortals replace Spearmen: heal to full every turn',
            'Tolerant rule: conquered cities keep their level and pay +1 gold',
            'Royal Road: with Construction, each road-linked city pays +1 gold'],
    cities: ['Persepolis', 'Pasargadae', 'Susa', 'Ecbatana', 'Babylon', 'Sardis', 'Bactra', 'Gordion', 'Arbela', 'Hamadan', 'Anshan', 'Rhagae'],
  },
  greeks: {
    name: 'Greeks', color: '#2d7fd3', emblem: '🏛️',
    perks: ['Hoplites replace Warriors: +50% defense beside another Hoplite',
            'Academy: technology costs 25% less'],
    cities: ['Athens', 'Sparta', 'Corinth', 'Argos', 'Delphi', 'Olympia', 'Miletus', 'Syracuse', 'Rhodes', 'Megara', 'Ephesus', 'Thebai'],
  },
};
FR.CIV_ORDER = ['romans', 'egyptians', 'persians', 'greeks'];

// ── Data tables ──
FR.TERRAIN = {
  water:    { name: 'Water',    move: 99, def: 1 },
  plains:   { name: 'Plains',   move: 1,  def: 1 },
  forest:   { name: 'Forest',   move: 2,  def: 1.5 },
  hills:    { name: 'Hills',    move: 2,  def: 1.5 },
  mountain: { name: 'Mountain', move: 3,  def: 2, tech: 'climbing' },
};
FR.RESOURCES = {
  fruit: { name: 'Wild Berries', icon: '🫐', terrain: 'plains',   tech: null,       pop: 1, build: 'Gatherer Hut' },
  crop:  { name: 'Wild Grain',   icon: '🌾', terrain: 'plains',   tech: 'farming',  pop: 2, build: 'Farm', farm: true },
  game:  { name: 'Wild Game',    icon: '🦌', terrain: 'forest',   tech: 'hunting',  pop: 1, build: 'Hunting Camp' },
  fish:  { name: 'Fish',         icon: '🐟', terrain: 'water',    tech: 'fishing',  pop: 1, build: 'Fishery' },
  iron:  { name: 'Iron',         icon: '⛏️', terrain: 'hills',    tech: 'mining',   pop: 2, build: 'Iron Mine' },
  stone: { name: 'Stone',        icon: '🪨', terrain: 'mountain', tech: 'climbing', pop: 2, build: 'Quarry' },
  gold:  { name: 'Gold',         icon: '🪙', terrain: 'mountain', tech: 'climbing', pop: 1, gold: 1, build: 'Gold Mine' },
};
// Base roles; civ-unique units replace a base unit for that civ.
FR.UNITS = {
  warrior:   { name: 'Warrior',   icon: '⚔️', cost: 2, hp: 10, atk: 2,   def: 2,   move: 1, range: 1 },
  legionary: { name: 'Legionary', icon: '🦅', cost: 2, hp: 10, atk: 2.5, def: 2.5, move: 1, range: 1, civ: 'romans',   replaces: 'warrior' },
  hoplite:   { name: 'Hoplite',   icon: '🛡️', cost: 2, hp: 10, atk: 2,   def: 2.5, move: 1, range: 1, civ: 'greeks',   replaces: 'warrior', phalanx: true },
  archer:    { name: 'Archer',    icon: '🏹', cost: 3, hp: 10, atk: 2,   def: 1,   move: 1, range: 2, tech: 'archery' },
  horseman:  { name: 'Horseman',  icon: '🐎', cost: 3, hp: 10, atk: 2,   def: 1,   move: 2, range: 1, tech: 'riding', vision: 2, mounted: true },
  chariot:   { name: 'Chariot',   icon: '🛞', cost: 3, hp: 12, atk: 2.5, def: 1.5, move: 2, range: 1, tech: 'riding', vision: 2, mounted: true, civ: 'egyptians', replaces: 'horseman' },
  spearman:  { name: 'Spearman',  icon: '🔱', cost: 4, hp: 15, atk: 1.5, def: 3,   move: 1, range: 1, tech: 'masonry' },
  immortal:  { name: 'Immortal',  icon: '🦁', cost: 4, hp: 12, atk: 2.5, def: 2.5, move: 1, range: 1, tech: 'masonry', civ: 'persians', replaces: 'spearman', regen: true },
  catapult:  { name: 'Catapult',  icon: '☄️', cost: 7, hp: 10, atk: 4,   def: 0.5, move: 1, range: 3, tech: 'engineering' },
  healer:    { name: 'Healer',    icon: '⚕️', cost: 4, hp: 8,  atk: 0,   def: 1,   move: 1, range: 0, tech: 'medicine', heals: 4 },
  settler:   { name: 'Settler',   icon: '🏕️', cost: 6, hp: 6,  atk: 0,   def: 0.5, move: 1, range: 0, civilian: true },
  worker:    { name: 'Worker',    icon: '🛠️', cost: 3, hp: 6,  atk: 0,   def: 0.5, move: 1, range: 0, civilian: true },
  galley:    { name: 'Galley',    icon: '⛵', cost: 5, hp: 10, atk: 2,   def: 1.5, move: 3, range: 1, tech: 'sailing', naval: true, vision: 2 },
};
FR.BASE_ROSTER = ['warrior', 'worker', 'settler', 'archer', 'horseman', 'spearman', 'healer', 'catapult', 'galley'];
FR.TECHS = {
  hunting:      { name: 'Hunting',      icon: '🦌', tier: 1, req: null,      desc: 'Workers can build Hunting Camps on wild game' },
  fishing:      { name: 'Fishing',      icon: '🐟', tier: 1, req: null,      desc: 'Workers can build Fisheries next to fish' },
  riding:       { name: 'Riding',       icon: '🐎', tier: 1, req: null,      desc: 'Train fast mounted units (move 2)' },
  farming:      { name: 'Farming',      icon: '🌾', tier: 1, req: null,      desc: 'Workers can build Farms on wild grain (+2 pop)' },
  mining:       { name: 'Mining',       icon: '⛏️', tier: 1, req: null,      desc: 'Workers can build Iron Mines in the hills (+2 pop)' },
  archery:      { name: 'Archery',      icon: '🏹', tier: 2, req: 'hunting', desc: 'Train Archers: attack from 2 tiles away' },
  medicine:     { name: 'Medicine',     icon: '⚕️', tier: 2, req: 'farming', desc: 'Train Healers: mend neighbouring units every turn' },
  construction: { name: 'Construction', icon: '🛤️', tier: 2, req: 'farming', desc: 'Roads automatically link your cities (Romans start with this)' },
  masonry:      { name: 'Masonry',      icon: '🧱', tier: 2, req: 'mining',  desc: 'Train Spearmen; Workers can build City Walls' },
  climbing:     { name: 'Climbing',     icon: '🧗', tier: 2, req: 'mining',  desc: 'Cross mountains; Workers can build Quarries and Gold Mines' },
  sailing:      { name: 'Sailing',      icon: '⛵', tier: 2, req: 'fishing', desc: 'Workers can build Harbors; harbor cities train Galleys' },
  engineering:  { name: 'Engineering',  icon: '☄️', tier: 3, req: 'climbing', desc: 'Train Catapults: attack from 3 tiles away' },
};
FR.RANKS = [0, 1, 3, 6];   // kills needed for each veteran rank
const RANK_NAMES = ['Recruit', 'Veteran', 'Elite', 'Legendary'];
FR.RANK_NAMES = RANK_NAMES;

// ── Accessors ──
FR.unitAt = (s, i) => { for (const u of s.units) if (u.tile === i) return u; return null; };
FR.cityAt = (s, i) => s.tiles[i].city >= 0 ? s.cities[s.tiles[i].city] : null;
FR.terrOwner = (s, i) => { const c = s.tiles[i].terr; return c >= 0 ? s.cities[c].owner : -1; };
FR.citiesOf = (s, p) => s.cities.filter(c => c.owner === p);
FR.unitsOf = (s, p) => s.units.filter(u => u.owner === p);
FR.has = (s, p, tech) => !tech || !!s.players[p].techs[tech];
FR.civOf = (s, p) => s.players[p].civ;
FR.unitCap = (s, p) => FR.citiesOf(s, p).reduce((n, c) => n + c.level + 1, 0);
FR.popNeeded = c => c.level + 1;
FR.roster = civ => FR.BASE_ROSTER.map(b => Object.keys(FR.UNITS).find(k => FR.UNITS[k].civ === civ && FR.UNITS[k].replaces === b) || b);
FR.unitCost = (s, p, type) => Math.max(1, FR.UNITS[type].cost - (FR.civOf(s, p) === 'romans' ? 1 : 0));
FR.techCost = (s, p, id) => {
  const base = 2 + FR.TECHS[id].tier * 3 + Math.max(0, FR.citiesOf(s, p).length - 1) * 2;
  return FR.civOf(s, p) === 'greeks' ? Math.ceil(base * 0.75) : base;
};
FR.maxHp = u => FR.UNITS[u.type].hp + (u.rank || 0) * 2;
FR.atkOf = u => FR.UNITS[u.type].atk * (1 + 0.2 * (u.rank || 0));
FR.defOf = u => FR.UNITS[u.type].def * (1 + 0.2 * (u.rank || 0));
FR.hasRoads = (s, p) => FR.civOf(s, p) === 'romans' || FR.has(s, p, 'construction');
FR.coastal = (s, i) => geoOf(s).nb[i].some(n => s.tiles[n].t === 'water');

FR.income = function (s, p) {
  let g = 0;
  const civ = FR.civOf(s, p);
  for (const c of FR.citiesOf(s, p)) {
    g += c.level + (c.capital ? 1 : 0);
    if (civ === 'persians' && c.conquered) g += 1;
    if (civ === 'persians' && !c.capital && s.tiles[c.tile].road && FR.has(s, p, 'construction')) g += 1;
  }
  for (const T of s.tiles) if (T.imp && T.res === 'gold' && T.terr >= 0 && s.cities[T.terr].owner === p) g += FR.RESOURCES.gold.gold;
  return g;
};

function passable(s, p, i, type) {
  const t = s.tiles[i].t;
  if (type && FR.UNITS[type].naval) return t === 'water';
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
    v: 2, seed: o.seedLabel, rs: seed | 0, W, H, turn: 1, maxTurns: o.maxTurns, cur: 0, human: 0,
    difficulty: o.difficulty, size: o.size, over: false, winner: -1, byScore: false, nextId: 1,
    tiles: [], cities: [], units: [], players: [], civPick: o.civ, nPlayers: n,
  };
}

function setupPlayers(s) {
  const others = shuffle(s, FR.CIV_ORDER.filter(c => c !== s.civPick));
  const civs = [s.civPick, ...others].slice(0, s.nPlayers);
  s.players = civs.map((civ, i) => ({
    id: i, civ, name: FR.CIVS[civ].name, color: FR.CIVS[civ].color, ai: i !== 0, gold: 5, techs: {},
    alive: true, kills: 0, explored: new Array(s.W * s.H).fill(0), names: FR.CIVS[civ].cities.slice(),
  }));
}

function genMap(s) {
  const g = geoOf(s), N = g.N;
  setupPlayers(s);
  const nP = s.players.length;
  const noise = makeNoise(s.rs);
  const cx = (s.W - 1) / 2 + 0.25, cy = (s.H - 1) / 2;
  for (let i = 0; i < N; i++) {
    const col = i % s.W, row = (i / s.W) | 0, x = col + 0.5 * (row & 1), y = row;
    const dx = (x - cx) / (s.W / 2), dy = (y - cy) / (s.H / 2), edge = Math.sqrt(dx * dx + dy * dy);
    const e = noise(x * 0.3, y * 0.3) * 0.65 + noise(x * 0.65 + 31, y * 0.65 + 17) * 0.35 - Math.max(0, edge - 0.7) * 1.0;
    const m = noise(x * 0.35 + 101, y * 0.35 + 57);
    const t = e < 0.3 ? 'water' : e > 0.74 ? 'mountain' : e > 0.62 ? 'hills' : m > 0.56 ? 'forest' : 'plains';
    s.tiles.push({ t, res: null, imp: false, city: -1, terr: -1, road: false });
  }
  if (s.tiles.filter(t => t.t !== 'water').length < N * 0.45) return false;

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

  const seen = new Uint8Array(N), queue = [best[0]]; seen[best[0]] = 1;
  while (queue.length) {
    const cur = queue.pop();
    for (const n of g.nb[cur]) {
      const t = s.tiles[n].t;
      if (!seen[n] && t !== 'water' && t !== 'mountain') { seen[n] = 1; queue.push(n); }
    }
  }
  if (!best.every(p => seen[p])) return false;

  best = shuffle(s, best);
  best.forEach((tile, p) => { s.tiles[tile].t = 'plains'; const c = addCity(s, tile, p); c.capital = true; });

  const vCand = shuffle(s, [...seen.keys()].filter(i => seen[i] && s.tiles[i].t !== 'water' && s.tiles[i].t !== 'mountain'));
  const target = Math.round(N / 16);
  let placed = 0;
  for (const i of vCand) {
    if (placed >= target) break;
    if (s.cities.some(c => g.dist(c.tile, i) < 3)) continue;
    addCity(s, i, -1); placed++;
  }

  for (let i = 0; i < N; i++) {
    const T = s.tiles[i];
    if (T.city >= 0) continue;
    const r = rand(s);
    if (T.t === 'plains') T.res = r < 0.15 ? 'fruit' : r < 0.26 ? 'crop' : null;
    else if (T.t === 'forest') T.res = r < 0.24 ? 'game' : null;
    else if (T.t === 'hills') T.res = r < 0.3 ? 'iron' : null;
    else if (T.t === 'mountain') T.res = r < 0.18 ? 'gold' : r < 0.36 ? 'stone' : null;
    else if (T.t === 'water' && g.nb[i].some(n => s.tiles[n].t !== 'water')) T.res = r < 0.22 ? 'fish' : null;
  }
  for (const c of s.cities.filter(c => c.capital)) {
    const ring = shuffle(s, g.nb[c.tile].slice());
    let fruit = ring.filter(i => s.tiles[i].res === 'fruit').length;
    for (const i of ring) {
      if (fruit >= 2) break;
      const T = s.tiles[i];
      if (T.res === 'fruit' || T.t === 'water' || T.t === 'mountain') continue;
      T.t = 'plains'; T.res = 'fruit'; fruit++;
    }
    if (!ring.some(i => ['game', 'crop', 'iron', 'fish'].includes(s.tiles[i].res))) {
      const i = ring.find(i => !s.tiles[i].res && s.tiles[i].t !== 'mountain');
      if (i !== undefined) { const t = s.tiles[i].t; s.tiles[i].res = t === 'forest' ? 'game' : t === 'hills' ? 'iron' : t === 'water' ? 'fish' : 'crop'; }
    }
  }

  s.cities.forEach(c => { if (c.owner >= 0) claimTerritory(s, c.id, 1); });
  s.cities.filter(c => c.capital).forEach(c => {
    const roster = FR.roster(FR.civOf(s, c.owner));
    spawnUnit(s, roster[0], c.owner, c.tile, true);
    const spot = g.nb[c.tile].find(n => passable(s, c.owner, n) && !FR.unitAt(s, n));
    if (spot !== undefined) spawnUnit(s, 'worker', c.owner, spot, true);
    FR.reveal(s, c.owner, c.tile, 2);
  });
  return true;
}

function addCity(s, tile, owner) {
  const name = owner >= 0 ? (s.players[owner].names.shift() || 'Colonia') : 'Village';
  const c = { id: s.cities.length, tile, owner, founder: owner, name, level: owner >= 0 ? 1 : 0, pop: 0,
              walls: false, harbor: false, capital: false, conquered: false };
  s.cities.push(c);
  s.tiles[tile].city = c.id;
  s.tiles[tile].res = null; s.tiles[tile].imp = false;
  return c;
}
function claimTerritory(s, cid, rad) {
  for (const j of geoOf(s).within(s.cities[cid].tile, rad)) if (s.tiles[j].terr < 0) s.tiles[j].terr = cid;
}
function spawnUnit(s, type, owner, tile, ready) {
  const u = { id: s.nextId++, type, owner, tile, hp: FR.UNITS[type].hp, moved: !ready, attacked: !ready, rested: false, kills: 0, rank: 0 };
  s.units.push(u);
  FR.reveal(s, owner, tile, FR.UNITS[type].vision || 1);
  return u;
}
FR.reveal = (s, p, i, rad) => { const ex = s.players[p].explored; for (const j of geoOf(s).within(i, rad)) ex[j] = 1; };

// Roads: shortest land path from each city to its nearest friendly city
function connectRoads(s, p) {
  if (!FR.hasRoads(s, p)) return;
  const g = geoOf(s), mine = FR.citiesOf(s, p);
  if (mine.length < 2) return;
  for (const c of mine) {
    const prev = new Int32Array(g.N).fill(-2), q = [c.tile]; prev[c.tile] = -1;
    let found = -1;
    for (let h = 0; h < q.length && found < 0; h++) {
      const cur = q[h];
      for (const n of g.nb[cur]) {
        if (prev[n] !== -2) continue;
        const t = s.tiles[n].t;
        if (t === 'water' || t === 'mountain') continue;
        prev[n] = cur;
        const oc = FR.cityAt(s, n);
        if (oc && oc.owner === p) { found = n; break; }
        q.push(n);
      }
    }
    for (let k = found; k >= 0; k = prev[k]) s.tiles[k].road = true;
  }
}
FR.connectRoads = connectRoads;

FR.newGame = function (opts) {
  const o = Object.assign({ size: 'medium', opponents: 2, difficulty: 'normal', seed: null, maxTurns: 30, civ: 'romans' }, opts || {});
  if (!FR.CIVS[o.civ]) o.civ = 'romans';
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
const roadish = (s, i) => s.tiles[i].road || s.tiles[i].city >= 0;
FR.reachable = function (s, u) {
  const out = new Map();
  if (u.moved || u.attacked) return out;
  const g = geoOf(s), D = FR.UNITS[u.type], budget = D.move;
  const zoc = new Set();
  for (const e of s.units) if (e.owner !== u.owner && !FR.UNITS[e.type].civilian) for (const n of g.nb[e.tile]) zoc.add(n);
  const occupied = new Set(s.units.map(x => x.tile));
  const cost = new Map([[u.tile, 0]]), open = [u.tile];
  while (open.length) {
    open.sort((a, b) => cost.get(a) - cost.get(b));
    const cur = open.shift(), cc = cost.get(cur);
    if (cur !== u.tile && zoc.has(cur)) continue;
    for (const n of g.nb[cur]) {
      if (!passable(s, u.owner, n, u.type) || occupied.has(n)) continue;
      let step = D.naval ? 1 : FR.TERRAIN[s.tiles[n].t].move;
      if (!D.naval && roadish(s, cur) && roadish(s, n)) step = 0.5;
      let nc = cc + step;
      if (nc > budget) { if (cur === u.tile) nc = budget; else continue; }
      if (!cost.has(n) || nc < cost.get(n)) { cost.set(n, nc); open.push(n); }
    }
  }
  cost.delete(u.tile);
  return cost;
};

FR.attackTargets = function (s, u, ignoreFog) {
  const D = FR.UNITS[u.type];
  if (u.attacked || D.atk <= 0) return [];
  const g = geoOf(s), ex = s.players[u.owner].explored;
  return s.units.filter(e => e.owner !== u.owner && g.dist(u.tile, e.tile) <= D.range && (ignoreFog || ex[e.tile]));
};

FR.defBonus = function (s, d) {
  let b = FR.UNITS[d.type].naval ? 1 : FR.TERRAIN[s.tiles[d.tile].t].def;
  const c = FR.cityAt(s, d.tile);
  if (c && c.owner === d.owner) b = Math.max(b, c.walls ? 3 : 1.5);
  if (FR.UNITS[d.type].phalanx && geoOf(s).nb[d.tile].some(n => { const o = FR.unitAt(s, n); return o && o.owner === d.owner && FR.UNITS[o.type].phalanx; })) b *= 1.5;
  return b;
};

FR.preview = function (s, a, d) {
  const aAtk = FR.atkOf(a), dDef = FR.defOf(d);
  const aF = aAtk * (a.hp / FR.maxHp(a));
  const dF = dDef * (d.hp / FR.maxHp(d)) * FR.defBonus(s, d);
  const tot = aF + dF || 1;
  const dmg = Math.max(1, Math.round(aF / tot * aAtk * 4.5));
  let ret = 0;
  if (d.hp - dmg > 0 && FR.UNITS[d.type].atk > 0 && geoOf(s).dist(a.tile, d.tile) <= FR.UNITS[d.type].range) ret = Math.round(dF / tot * dDef * 4.5);
  return { dmg, ret };
};

function killUnit(s, u) { const k = s.units.indexOf(u); if (k >= 0) s.units.splice(k, 1); }
function addKill(s, u, ev) {
  s.players[u.owner].kills++;
  u.kills = (u.kills || 0) + 1;
  if ((u.rank || 0) < 3 && u.kills >= FR.RANKS[(u.rank || 0) + 1]) {
    u.rank = (u.rank || 0) + 1;
    u.hp = FR.maxHp(u);
    ev.promoted = { id: u.id, rank: u.rank, owner: u.owner, type: u.type };
  }
}

FR.move = function (s, u, i) {
  if (!FR.reachable(s, u).has(i)) return false;
  u.tile = i; u.moved = true; u.rested = false;
  FR.reveal(s, u.owner, i, FR.UNITS[u.type].vision || 1);
  return true;
};

FR.attack = function (s, a, d) {
  const pv = FR.preview(s, a, d);
  const ev = { type: 'attack', a: a.id, aType: a.type, aOwner: a.owner, d: d.id, dType: d.type, dOwner: d.owner,
               from: a.tile, to: d.tile, dmg: pv.dmg, ret: 0, killed: false, died: false, advanced: false, promoted: null };
  d.hp -= pv.dmg;
  a.attacked = a.moved = true; a.rested = false;
  if (d.hp <= 0) {
    killUnit(s, d); ev.killed = true;
    addKill(s, a, ev);
    if (FR.UNITS[a.type].range === 1 && passable(s, a.owner, d.tile, a.type)) {
      a.tile = d.tile; ev.advanced = true; FR.reveal(s, a.owner, a.tile, FR.UNITS[a.type].vision || 1);
    }
  } else if (pv.ret > 0) {
    a.hp -= pv.ret; ev.ret = pv.ret;
    if (a.hp <= 0) { killUnit(s, a); ev.died = true; addKill(s, d, ev); }
  }
  return ev;
};

// ── Cities ──
FR.canCapture = function (s, u) {
  const D = FR.UNITS[u.type];
  if (D.civilian || D.naval) return false;
  const c = FR.cityAt(s, u.tile);
  if (!c || c.owner === u.owner || u.attacked) return false;
  if (c.owner >= 0 && u.moved) return false;
  return true;
};

FR.capture = function (s, u) {
  const c = FR.cityAt(s, u.tile), old = c.owner;
  c.owner = u.owner;
  u.moved = u.attacked = true; u.rested = false;
  if (old < 0) {
    c.level = 1; c.pop = 0; c.name = s.players[u.owner].names.shift() || 'Colonia';
    claimTerritory(s, c.id, 1);
  } else {
    c.capital = false; c.conquered = true;
    if (FR.civOf(s, u.owner) !== 'persians') { c.level = Math.max(1, c.level - 1); c.pop = 0; }
  }
  FR.reveal(s, u.owner, c.tile, 2);
  connectRoads(s, u.owner);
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

function addPop(s, c, n) {
  const evs = [{ type: 'grow', city: c.id, pop: n, owner: c.owner }];
  c.pop += n;
  while (c.pop >= FR.popNeeded(c)) {
    c.pop -= FR.popNeeded(c);
    c.level++;
    const ev = { type: 'level', city: c.id, level: c.level, owner: c.owner, reward: '' };
    if (c.level === 3) { claimTerritory(s, c.id, 2); FR.reveal(s, c.owner, c.tile, 3); ev.reward = 'Borders expanded'; }
    else if (c.level === 4) { s.players[c.owner].gold += 5; ev.reward = '+5 gold'; }
    else if (c.level >= 5) {
      if (!FR.unitAt(s, c.tile) && FR.unitsOf(s, c.owner).length < FR.unitCap(s, c.owner)) {
        spawnUnit(s, FR.roster(FR.civOf(s, c.owner))[0], c.owner, c.tile, false); ev.reward = 'A free soldier joins';
      } else { s.players[c.owner].gold += 4; ev.reward = '+4 gold'; }
    } else ev.reward = '+1 gold per turn';
    evs.push(ev);
  }
  return evs;
}

// ── Worker & settler actions (the unit is used up) ──
// Returns the list of things this worker could build right now: [{kind, tile, label, icon, ok, why}]
FR.workerOptions = function (s, u) {
  const out = [], p = u.owner, g = geoOf(s);
  if (u.type !== 'worker' || u.moved && u.attacked) return out;
  const improve = i => {
    const T = s.tiles[i];
    if (!T.res || T.imp) return;
    const R = FR.RESOURCES[T.res];
    let why = '';
    if (FR.terrOwner(s, i) !== p) why = 'Outside your borders';
    else if (!FR.has(s, p, R.tech)) why = `Requires ${FR.TECHS[R.tech].name}`;
    const pop = R.pop + (R.farm && FR.civOf(s, p) === 'egyptians' ? 1 : 0);
    out.push({ kind: 'improve', tile: i, label: R.build, icon: R.icon, sub: `+${pop} pop${R.gold ? ', +1 gold' : ''}`, ok: !why, why });
  };
  improve(u.tile);
  for (const n of g.nb[u.tile]) if (s.tiles[n].t === 'water' && s.tiles[n].res === 'fish') improve(n);
  const c = FR.cityAt(s, u.tile);
  if (c && c.owner === p) {
    if (!c.walls) out.push({ kind: 'walls', tile: u.tile, label: 'City Walls', icon: '🧱', sub: 'Triple defense', ok: FR.has(s, p, 'masonry'), why: FR.has(s, p, 'masonry') ? '' : 'Requires Masonry' });
    if (!c.harbor && FR.coastal(s, c.tile)) out.push({ kind: 'harbor', tile: u.tile, label: 'Harbor', icon: '⚓', sub: 'Train Galleys', ok: FR.has(s, p, 'sailing'), why: FR.has(s, p, 'sailing') ? '' : 'Requires Sailing' });
  }
  return out;
};

FR.workerBuild = function (s, u, kind, tile) {
  const opt = FR.workerOptions(s, u).find(o => o.kind === kind && o.tile === tile);
  if (!opt || !opt.ok) return null;
  killUnit(s, u);
  if (kind === 'improve') {
    const T = s.tiles[tile], R = FR.RESOURCES[T.res];
    T.imp = true;
    const pop = R.pop + (R.farm && FR.civOf(s, u.owner) === 'egyptians' ? 1 : 0);
    return [{ type: 'build', kind, tile, owner: u.owner, label: R.build }, ...addPop(s, s.cities[T.terr], pop)];
  }
  const c = FR.cityAt(s, tile);
  if (kind === 'walls') c.walls = true;
  if (kind === 'harbor') c.harbor = true;
  return [{ type: 'build', kind, tile, owner: u.owner, label: opt.label }];
};

FR.canFound = function (s, u) {
  if (u.type !== 'settler' || (u.moved && u.attacked)) return { ok: false };
  const T = s.tiles[u.tile], g = geoOf(s);
  if (T.city >= 0 || T.t === 'water' || T.t === 'mountain') return { ok: false, why: 'Cannot settle here' };
  if (s.cities.some(c => g.dist(c.tile, u.tile) < 3)) return { ok: false, why: 'Too close to another city (needs 3 tiles)' };
  const o = FR.terrOwner(s, u.tile);
  if (o >= 0 && o !== u.owner) return { ok: false, why: 'Inside a rival\'s borders' };
  return { ok: true };
};
FR.found = function (s, u) {
  if (!FR.canFound(s, u).ok) return null;
  killUnit(s, u);
  const c = addCity(s, u.tile, u.owner);
  claimTerritory(s, c.id, 1);
  FR.reveal(s, u.owner, c.tile, 2);
  connectRoads(s, u.owner);
  return { type: 'found', city: c.id, owner: u.owner };
};

// ── Training & research ──
FR.canTrain = function (s, c, type) {
  const p = c.owner, U = FR.UNITS[type];
  if (!FR.has(s, p, U.tech)) return { ok: false, locked: true, why: `Requires ${FR.TECHS[U.tech].name}` };
  if (U.naval && !c.harbor) return { ok: false, locked: true, why: 'Needs a Harbor (built by a Worker)' };
  if (FR.unitsOf(s, p).length >= FR.unitCap(s, p)) return { ok: false, why: 'Unit limit reached — grow your cities' };
  if (s.players[p].gold < FR.unitCost(s, p, type)) return { ok: false, why: 'Not enough gold' };
  if (FR.spawnTile(s, c, type) < 0) return { ok: false, why: U.naval ? 'No free water next to the city' : 'City tile is occupied' };
  return { ok: true };
};
FR.spawnTile = function (s, c, type) {
  if (!FR.UNITS[type].naval) return FR.unitAt(s, c.tile) ? -1 : c.tile;
  const n = geoOf(s).nb[c.tile].find(n => s.tiles[n].t === 'water' && !FR.unitAt(s, n));
  return n === undefined ? -1 : n;
};
FR.train = function (s, c, type) {
  if (!FR.canTrain(s, c, type).ok) return null;
  s.players[c.owner].gold -= FR.unitCost(s, c.owner, type);
  return spawnUnit(s, type, c.owner, FR.spawnTile(s, c, type), false);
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
  s.players[p].gold -= r.cost; s.players[p].techs[id] = true;
  if (id === 'construction') connectRoads(s, p);
  return true;
};

// ── Turn flow ──
FR.startTurn = function (s) {
  const p = s.cur, P = s.players[p], g = geoOf(s);
  const inc = FR.income(s, p) + (P.ai && s.difficulty === 'hard' ? 1 : 0);
  P.gold += inc;
  const mine = s.units.filter(u => u.owner === p);
  for (const u of mine) {
    const max = FR.maxHp(u);
    if (FR.UNITS[u.type].regen) u.hp = max;
    else if (u.rested) u.hp = Math.min(max, u.hp + (FR.terrOwner(s, u.tile) === p ? 4 : 2));
  }
  for (const h of mine) {
    if (!FR.UNITS[h.type].heals) continue;
    for (const n of g.nb[h.tile]) { const o = FR.unitAt(s, n); if (o && o.owner === p) o.hp = Math.min(FR.maxHp(o), o.hp + FR.UNITS[h.type].heals); }
  }
  for (const u of mine) { u.moved = false; u.attacked = false; u.rested = true; }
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
  for (const c of FR.citiesOf(s, p)) sc += c.level * 20 + c.pop * 4 + (c.capital ? 10 : 0) + (c.walls ? 5 : 0) + (c.harbor ? 5 : 0);
  for (let i = 0; i < s.tiles.length; i++) if (s.tiles[i].imp && FR.terrOwner(s, i) === p) sc += 3;
  sc += Object.keys(P.techs).length * 12 + P.kills * 8;
  for (const u of FR.unitsOf(s, p)) sc += 3 + (u.rank || 0) * 4;
  return sc;
};
})();
