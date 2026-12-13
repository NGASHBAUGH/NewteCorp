/* Frontier Realms — AI tribes. Simple, readable heuristics: grow, expand, defend, attack when the odds are good. */
(function () {
'use strict';
const FR = window.FR, U = FR.UNITS;
const geoOf = s => FR.geo(s.W, s.H);

function enemyNearCities(s, p, rad) {
  const g = geoOf(s);
  for (const c of FR.citiesOf(s, p)) for (const e of s.units) if (e.owner !== p && g.dist(c.tile, e.tile) <= rad) return true;
  return false;
}

// How much enemy attack power could hit tile t next turn
function danger(s, p, t) {
  const g = geoOf(s);
  let d = 0;
  for (const e of s.units) if (e.owner !== p && g.dist(e.tile, t) <= U[e.type].move + U[e.type].range) d += U[e.type].atk;
  return d;
}

function aiHarvest(s, p, evs, reserve) {
  const opts = [];
  for (let i = 0; i < s.tiles.length; i++) {
    const h = FR.canHarvest(s, p, i);
    if (!h.ok) continue;
    const c = s.cities[s.tiles[i].terr];
    opts.push({ i, score: h.pop / h.cost + (h.pop >= FR.popNeeded(c) - c.pop ? 0.5 : 0) });
  }
  opts.sort((a, b) => b.score - a.score);
  for (const o of opts) {
    const h = FR.canHarvest(s, p, o.i);
    if (!h.ok || s.players[p].gold - h.cost < reserve) continue;
    evs.push(...FR.harvest(s, p, o.i));
  }
}

function aiResearch(s, p, evs, reserve) {
  let best = null, bv = 0;
  for (const id in FR.TECHS) {
    const r = FR.canResearch(s, p, id);
    if (!r.avail) continue;
    let v = 0;
    for (const T of s.tiles) {
      if (T.res && !T.imp && T.terr >= 0 && s.cities[T.terr].owner === p && FR.RESOURCES[T.res].tech === id) v += 4 * FR.RESOURCES[T.res].pop;
    }
    for (const k in U) if (U[k].tech === id) v += 3 + Math.min(s.turn, 15) * 0.3;
    if (id === 'climbing' || id === 'masonry') v += 2;
    v /= FR.techCost(s, p, id);
    if (v > bv) { bv = v; best = id; }
  }
  if (best && s.players[p].gold - FR.techCost(s, p, best) >= reserve && FR.research(s, p, best)) {
    evs.push({ type: 'research', p, tech: best });
  }
}

function aiTrain(s, p, evs, want) {
  const g = geoOf(s);
  const cities = FR.citiesOf(s, p).map(c => ({ c, d: Math.min(99, ...s.units.filter(e => e.owner !== p).map(e => g.dist(e.tile, c.tile))) }))
    .sort((a, b) => a.d - b.d).map(x => x.c);
  const villagesLeft = s.cities.some(v => v.owner < 0);
  for (const c of cities) {
    if (FR.unitsOf(s, p).length >= want) break;
    const choices = Object.keys(U).filter(k => FR.canTrain(s, c, k).ok);
    if (!choices.length) continue;
    let pick;
    if (villagesLeft && choices.includes('rider') && FR.rand(s) < 0.5) pick = 'rider';
    else {
      choices.sort((a, b) => U[b].cost - U[a].cost);
      pick = FR.rand(s) < 0.7 ? choices[0] : FR.pick(s, choices);
    }
    FR.train(s, c, pick);
    evs.push({ type: 'train', p, city: c.id, unit: pick });
  }
}

function aiGoal(s, u) {
  const g = geoOf(s), p = u.owner;
  let best = -1, bd = 1e9;
  for (const c of FR.citiesOf(s, p)) {          // defend threatened cities first
    const occ = FR.unitAt(s, c.tile);
    const threatened = s.units.some(e => e.owner !== p && g.dist(e.tile, c.tile) <= 2);
    if (threatened && (!occ || occ === u)) {
      const d = g.dist(u.tile, c.tile) * 0.8;
      if (d <= 4 && d < bd) { bd = d; best = c.tile; }
    }
  }
  for (const c of s.cities) {                    // expand / conquer
    if (c.owner === p) continue;
    const occ = FR.unitAt(s, c.tile);
    if (occ && occ.owner === p && occ !== u) continue;
    const d = g.dist(u.tile, c.tile) * (c.owner < 0 ? 1 : 1.25);
    if (d < bd) { bd = d; best = c.tile; }
  }
  for (const e of s.units) {                     // hunt enemy units
    if (e.owner === p) continue;
    const d = g.dist(u.tile, e.tile) * 1.5 + 1;
    if (d < bd) { bd = d; best = e.tile; }
  }
  return best;
}

function tryAttack(s, u, evs) {
  let best = null, bs = 0;
  for (const t of FR.attackTargets(s, u, true)) {
    const pv = FR.preview(s, u, t);
    let sc = pv.dmg >= t.hp ? 12 + U[t.type].cost : pv.dmg;
    sc -= pv.ret * 1.2;
    if (pv.ret >= u.hp) sc -= 15;
    if (sc > bs) { bs = sc; best = t; }
  }
  if (!best) return false;
  evs.push(FR.attack(s, u, best));
  return true;
}

function aiUnit(s, u, evs) {
  if (FR.canCapture(s, u)) { evs.push(FR.capture(s, u)); return; }
  if (tryAttack(s, u, evs)) return;
  const goal = aiGoal(s, u);
  const reach = FR.reachable(s, u);
  if (goal >= 0 && reach.size) {
    const g = geoOf(s), weak = u.hp < U[u.type].hp / 2;
    const scoreTile = t => {
      let sc = -g.dist(t, goal) * 10 + (FR.TERRAIN[s.tiles[t].t].def - 1) * 6;
      const c = FR.cityAt(s, t);
      if (c && c.owner < 0) sc += 25;
      sc -= danger(s, u.owner, t) * (weak ? 3 : 1);
      return sc;
    };
    let best = u.tile, bs = scoreTile(u.tile);
    for (const [t] of reach) { const sc = scoreTile(t); if (sc > bs) { bs = sc; best = t; } }
    if (best !== u.tile) { const from = u.tile; FR.move(s, u, best); evs.push({ type: 'move', u: u.id, owner: u.owner, from, to: best }); }
  }
  if (!s.units.includes(u)) return;
  if (FR.canCapture(s, u)) { evs.push(FR.capture(s, u)); return; }
  tryAttack(s, u, evs);
}

FR.aiTurn = function (s) {
  const p = s.cur, evs = [], easy = s.difficulty === 'easy';
  const threat = enemyNearCities(s, p, 3);
  const nCities = FR.citiesOf(s, p).length;
  const want = Math.min(FR.unitCap(s, p), nCities + 1 + Math.floor(s.turn / (easy ? 8 : 5)) + (threat ? 2 : 0));
  const short = FR.unitsOf(s, p).length < want;

  if (threat) aiTrain(s, p, evs, want);
  if (!(easy && FR.rand(s) < 0.4)) aiHarvest(s, p, evs, short ? 2 : 0);
  const units = FR.unitsOf(s, p).sort((a, b) => U[b.type].range - U[a.type].range);
  for (const u of units) {
    if (!s.units.includes(u)) continue;
    aiUnit(s, u, evs);
    if (s.over) return evs;
  }
  aiResearch(s, p, evs, short ? 2 : 0);
  aiTrain(s, p, evs, want);
  aiHarvest(s, p, evs, 0);
  return evs;
};
})();
