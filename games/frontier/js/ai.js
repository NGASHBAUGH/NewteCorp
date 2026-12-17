/* Frontier Realms — AI tribes. Readable heuristics: improve land, settle, expand, defend, attack when the odds are good. */
(function () {
'use strict';
const FR = window.FR, U = FR.UNITS;
const geoOf = s => FR.geo(s.W, s.H);
const isMil = t => !U[t].civilian && U[t].atk > 0;

function enemyNearCities(s, p, rad) {
  const g = geoOf(s);
  for (const c of FR.citiesOf(s, p)) for (const e of s.units) if (e.owner !== p && isMil(e.type) && g.dist(c.tile, e.tile) <= rad) return true;
  return false;
}
function danger(s, p, t) {
  const g = geoOf(s);
  let d = 0;
  for (const e of s.units) if (e.owner !== p && isMil(e.type) && g.dist(e.tile, t) <= U[e.type].move + U[e.type].range) d += FR.atkOf(e);
  return d;
}

// Land a worker could improve: returns list of {stand, kind, tile}
function workerJobs(s, p) {
  const g = geoOf(s), jobs = [];
  for (let i = 0; i < s.tiles.length; i++) {
    const T = s.tiles[i];
    if (!T.res || T.imp || FR.terrOwner(s, i) !== p || !FR.has(s, p, FR.RESOURCES[T.res].tech)) continue;
    if (T.t === 'water') { for (const n of g.nb[i]) if (FR.passable(s, p, n)) jobs.push({ stand: n, kind: 'improve', tile: i }); }
    else if (FR.passable(s, p, i)) jobs.push({ stand: i, kind: 'improve', tile: i });
  }
  for (const c of FR.citiesOf(s, p)) {
    if (!c.harbor && FR.has(s, p, 'sailing') && FR.coastal(s, c.tile)) jobs.push({ stand: c.tile, kind: 'harbor', tile: c.tile });
    if (!c.walls && FR.has(s, p, 'masonry') && enemyNearCitiesOne(s, p, c, 3)) jobs.push({ stand: c.tile, kind: 'walls', tile: c.tile });
  }
  return jobs;
}
function enemyNearCitiesOne(s, p, c, rad) { const g = geoOf(s); return s.units.some(e => e.owner !== p && isMil(e.type) && g.dist(e.tile, c.tile) <= rad); }

function settleSite(s, p, from) {
  const g = geoOf(s);
  let best = -1, bs = -1e9;
  for (let i = 0; i < s.tiles.length; i++) {
    const T = s.tiles[i];
    if (T.city >= 0 || T.t === 'water' || T.t === 'mountain') continue;
    if (s.cities.some(c => g.dist(c.tile, i) < 3)) continue;
    const o = FR.terrOwner(s, i);
    if (o >= 0 && o !== p) continue;
    let sc = -g.dist(from, i) * 2;
    for (const n of g.nb[i]) if (s.tiles[n].res) sc += 3;
    if (FR.coastal(s, i)) sc += 1;
    if (sc > bs) { bs = sc; best = i; }
  }
  return best;
}

function moveToward(s, u, goal, evs, avoidDanger) {
  const reach = FR.reachable(s, u);
  if (goal < 0 || !reach.size) return;
  const g = geoOf(s), weak = u.hp < FR.maxHp(u) / 2 || U[u.type].civilian;
  const score = t => {
    let sc = -g.dist(t, goal) * 10 + (U[u.type].naval ? 0 : (FR.TERRAIN[s.tiles[t].t].def - 1) * 6);
    const c = FR.cityAt(s, t);
    if (c && c.owner < 0 && FR.canCapture(s, Object.assign({}, u, { tile: t, moved: false, attacked: false }))) sc += 25;
    if (avoidDanger !== false) sc -= danger(s, u.owner, t) * (weak ? 4 : 1);
    return sc;
  };
  let best = u.tile, bs = score(u.tile);
  for (const [t] of reach) { const sc = score(t); if (sc > bs) { bs = sc; best = t; } }
  if (best !== u.tile) { const from = u.tile; FR.move(s, u, best); evs.push({ type: 'move', u: u.id, owner: u.owner, from, to: best }); }
}

function militaryGoal(s, u) {
  const g = geoOf(s), p = u.owner;
  let best = -1, bd = 1e9;
  if (!U[u.type].naval) {
    for (const c of FR.citiesOf(s, p)) {
      const occ = FR.unitAt(s, c.tile);
      if (enemyNearCitiesOne(s, p, c, 2) && (!occ || occ === u)) {
        const d = g.dist(u.tile, c.tile) * 0.8;
        if (d <= 4 && d < bd) { bd = d; best = c.tile; }
      }
    }
    for (const c of s.cities) {
      if (c.owner === p) continue;
      const occ = FR.unitAt(s, c.tile);
      if (occ && occ.owner === p && occ !== u) continue;
      const d = g.dist(u.tile, c.tile) * (c.owner < 0 ? 1 : 1.25);
      if (d < bd) { bd = d; best = c.tile; }
    }
  }
  for (const e of s.units) {
    if (e.owner === p) continue;
    if (U[u.type].naval && s.tiles[e.tile].t !== 'water' && !FR.coastal(s, e.tile)) continue;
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

function actWorker(s, u, evs) {
  const g = geoOf(s);
  const here = FR.workerOptions(s, u).filter(o => o.ok);
  if (here.length) { evs.push(...FR.workerBuild(s, u, here[0].kind, here[0].tile)); return; }
  const jobs = workerJobs(s, u.owner).filter(j => { const o = FR.unitAt(s, j.stand); return !o || o === u; });
  if (!jobs.length) return;
  jobs.sort((a, b) => g.dist(u.tile, a.stand) - g.dist(u.tile, b.stand));
  moveToward(s, u, jobs[0].stand, evs);
  if (!s.units.includes(u)) return;
  const now = FR.workerOptions(s, u).filter(o => o.ok);
  if (now.length) evs.push(...FR.workerBuild(s, u, now[0].kind, now[0].tile));
}

function actSettler(s, u, evs) {
  if (FR.canFound(s, u).ok) { evs.push(FR.found(s, u)); return; }
  const site = settleSite(s, u.owner, u.tile);
  if (site < 0) return;
  moveToward(s, u, site, evs);
  if (s.units.includes(u) && FR.canFound(s, u).ok) evs.push(FR.found(s, u));
}

function actHealer(s, u, evs) {
  const g = geoOf(s);
  let goal = -1, worst = 0;
  for (const o of FR.unitsOf(s, u.owner)) {
    if (o === u) continue;
    const missing = FR.maxHp(o) - o.hp;
    if (missing > worst) { worst = missing; goal = o.tile; }
  }
  if (goal < 0) { const c = FR.citiesOf(s, u.owner)[0]; goal = c ? c.tile : -1; }
  if (goal >= 0 && g.dist(u.tile, goal) > 1) moveToward(s, u, goal, evs);
}

function actMilitary(s, u, evs) {
  if (FR.canCapture(s, u)) { evs.push(FR.capture(s, u)); return; }
  if (tryAttack(s, u, evs)) return;
  moveToward(s, u, militaryGoal(s, u), evs);
  if (!s.units.includes(u)) return;
  if (FR.canCapture(s, u)) { evs.push(FR.capture(s, u)); return; }
  tryAttack(s, u, evs);
}

function aiResearch(s, p, evs, reserve) {
  let best = null, bv = 0;
  const roster = FR.roster(FR.civOf(s, p));
  for (const id in FR.TECHS) {
    if (!FR.canResearch(s, p, id).avail) continue;
    let v = 0;
    for (const T of s.tiles) if (T.res && !T.imp && T.terr >= 0 && s.cities[T.terr].owner === p && FR.RESOURCES[T.res].tech === id) v += 4 * FR.RESOURCES[T.res].pop;
    for (const k of roster) if (U[k].tech === id && isMil(k)) v += 3 + Math.min(s.turn, 15) * 0.3;
    if (id === 'construction') v += FR.civOf(s, p) === 'persians' ? 5 : 2;
    if (id === 'climbing' || id === 'masonry' || id === 'medicine') v += 2;
    if (id === 'sailing') v += FR.citiesOf(s, p).some(c => FR.coastal(s, c.tile)) ? 2 : 0;
    v /= FR.techCost(s, p, id);
    if (v > bv) { bv = v; best = id; }
  }
  if (best && s.players[p].gold - FR.techCost(s, p, best) >= reserve && FR.research(s, p, best)) evs.push({ type: 'research', p, tech: best });
}

function aiProduce(s, p, evs, threat) {
  const civ = FR.civOf(s, p), roster = FR.roster(civ), mine = () => FR.unitsOf(s, p);
  const count = t => mine().filter(u => u.type === t).length;
  const mil = () => mine().filter(u => isMil(u.type)).length;
  const nCities = FR.citiesOf(s, p).length;
  const wantMil = nCities + 1 + Math.floor(s.turn / (s.difficulty === 'easy' ? 8 : 5)) + (threat ? 2 : 0);
  for (const c of FR.citiesOf(s, p)) {
    const opts = roster.filter(t => FR.canTrain(s, c, t).ok);
    if (!opts.length) continue;
    let pick = null;
    const jobs = workerJobs(s, p).length;
    if (threat && mil() < wantMil) pick = bestMilitary(s, opts);
    else if (jobs > count('worker') && count('worker') < 2 && opts.includes('worker')) pick = 'worker';
    else if (opts.includes('settler') && count('settler') === 0 && nCities < 7 && s.turn > 4 && !s.cities.some(v => v.owner < 0) && settleSite(s, p, c.tile) >= 0) pick = 'settler';
    else if (opts.includes('healer') && count('healer') === 0 && mil() >= 4) pick = 'healer';
    else if (opts.includes('galley') && count('galley') < 1 && FR.rand(s) < 0.3) pick = 'galley';
    else if (mil() < wantMil) pick = bestMilitary(s, opts);
    if (pick) { FR.train(s, c, pick); evs.push({ type: 'train', p, city: c.id, unit: pick }); }
  }
}
function bestMilitary(s, opts) {
  const m = opts.filter(t => isMil(t) && !U[t].naval);
  if (!m.length) return null;
  m.sort((a, b) => U[b].cost - U[a].cost);
  return FR.rand(s) < 0.7 ? m[0] : FR.pick(s, m);
}

FR.aiTurn = function (s) {
  const p = s.cur, evs = [];
  const threat = enemyNearCities(s, p, 3);
  if (threat) aiProduce(s, p, evs, true);
  const order = t => U[t].civilian ? 2 : U[t].range > 1 ? 0 : 1;
  const units = FR.unitsOf(s, p).sort((a, b) => order(a.type) - order(b.type));
  for (const u of units) {
    if (!s.units.includes(u)) continue;
    if (u.type === 'worker') actWorker(s, u, evs);
    else if (u.type === 'settler') actSettler(s, u, evs);
    else if (U[u.type].heals) actHealer(s, u, evs);
    else actMilitary(s, u, evs);
    if (s.over) return evs;
  }
  if (!(s.difficulty === 'easy' && FR.rand(s) < 0.3)) aiResearch(s, p, evs, 3);
  aiProduce(s, p, evs, threat);
  return evs;
};
})();
