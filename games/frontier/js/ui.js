/* Frontier Realms — UI: selection, panels, tech tree, menus, AI turn sequencing, saving. */
(function () {
'use strict';
const FR = window.FR, V = FR.view, U = FR.UNITS;
const SAVE_KEY = 'frontier-realms-save-v1';
const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ui = FR.ui = { s: null, sel: -1, selUnit: null, selCity: false, busy: false };
V.getState = () => ui.s;
V.onTap = i => ui.onTap(i);

const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tribeTag = (s, p) => `<span class="tag" style="--c:${s.players[p].color}">${esc(s.players[p].name)}</span>`;
const myTurn = () => ui.s && !ui.s.over && ui.s.cur === ui.s.human && !ui.busy;

// ── Save / load ──
function save() { try { if (ui.s) localStorage.setItem(SAVE_KEY, JSON.stringify(ui.s)); } catch (e) { /* storage full or blocked */ } }
function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    return s && s.v === 1 && Array.isArray(s.tiles) && !s.over ? s : null;
  } catch (e) { return null; }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

// ── Toasts ──
function toast(html, kind) {
  const el = document.createElement('div');
  el.className = 'toast' + (kind ? ' ' + kind : '');
  el.innerHTML = html;
  $('toasts').appendChild(el);
  while ($('toasts').children.length > 3) $('toasts').firstChild.remove();
  setTimeout(() => el.classList.add('out'), 2600);
  setTimeout(() => el.remove(), 3000);
}

// ── Selection ──
function clearSel() { ui.sel = -1; ui.selUnit = null; ui.selCity = false; }
ui.onTap = function (i) {
  const s = ui.s;
  if (!s) return;
  if (i < 0) { clearSel(); refresh(); return; }
  const me = s.human, sel = ui.selUnit && s.units.includes(ui.selUnit) ? ui.selUnit : null;
  if (myTurn() && sel && sel.owner === me) {
    const tgt = FR.unitAt(s, i);
    if (tgt && tgt.owner !== me && FR.attackTargets(s, sel).includes(tgt)) { doAttack(sel, tgt); return; }
    if (V.hl.move.has(i)) { doMove(sel, i); return; }
  }
  const unit = s.players[me].explored[i] ? FR.unitAt(s, i) : null;
  const city = s.players[me].explored[i] ? FR.cityAt(s, i) : null;
  if (ui.sel === i) {
    if (unit && city && ui.selUnit) { ui.selUnit = null; ui.selCity = true; }
    else if (unit && city && ui.selCity) { ui.selUnit = unit; ui.selCity = false; }
    else { clearSel(); }
  } else { ui.sel = i; ui.selUnit = unit; ui.selCity = !unit && !!city; }
  refresh();
};

function doMove(u, i) {
  const from = u.tile;
  if (!FR.move(ui.s, u, i)) return;
  V.animMove(u.id, from, i);
  ui.sel = i; ui.selUnit = u; ui.selCity = false;
  const c = FR.cityAt(ui.s, i);
  if (c && c.owner < 0) toast('Village reached — tap <b>Capture</b> to claim it!');
  refresh(); save();
}

function showAttack(ev) {
  V.float(ev.to, `-${ev.dmg}`, '#ff6b6b');
  if (ev.ret) V.float(ev.from, `-${ev.ret}`, '#ff6b6b');
  if (ev.advanced) V.animMove(ev.a, ev.from, ev.to);
}
function doAttack(u, t) {
  const ev = FR.attack(ui.s, u, t);
  showAttack(ev);
  if (ev.killed) toast(`Your ${U[ev.aType].name} defeated the enemy ${U[ev.dType].name}!`, 'good');
  if (ev.died) toast(`Your ${U[ev.aType].name} fell in battle.`, 'bad');
  if (ev.died) clearSel(); else { ui.sel = u.tile; ui.selUnit = u; }
  refresh(); save();
}

// ── Panel ──
function stat(icon, val, title) { return `<span class="stat" title="${title}">${icon} ${val}</span>`; }
function actBtn(act, arg, icon, label, sub, opts) {
  opts = opts || {};
  return `<button class="act${opts.primary ? ' primary' : ''}${opts.locked ? ' locked' : ''}" data-act="${act}" data-arg="${arg}" ${opts.disabled ? 'disabled' : ''} title="${esc(opts.why || '')}">
    <span class="ic">${icon}</span><span class="lb">${label}</span>${sub ? `<span class="sub">${sub}</span>` : ''}</button>`;
}

function unitPanel(s, u) {
  const D = U[u.type], me = s.human, mine = u.owner === me;
  let status = '';
  if (mine && s.cur === me) {
    status = u.moved && u.attacked ? 'Done for this turn' : u.moved ? 'Can still attack' : 'Ready to move';
  }
  let h = `<div class="ph"><span class="big">${D.icon}</span><div><div class="pt">${D.name}</div><div class="ps">${tribeTag(s, u.owner)} ${status ? '· ' + status : ''}</div></div></div>
    <div class="stats">${stat('❤️', `${u.hp}/${D.hp}`, 'Health')}${stat('⚔️', D.atk, 'Attack')}${stat('🛡️', D.def, 'Defense')}${stat('👣', D.move, 'Movement')}${stat('🎯', D.range, 'Range')}
    ${FR.defBonus(s, u) > 1 ? stat('🏰', '×' + FR.defBonus(s, u), 'Defense bonus here') : ''}</div>`;
  if (!mine) {
    if (ui.lastMine) h += `<p class="hint">Select one of your units, then tap this enemy to attack it.</p>`;
    return h;
  }
  const acts = [];
  const c = FR.cityAt(s, u.tile);
  if (c && c.owner !== me) {
    if (FR.canCapture(s, u) && myTurn()) acts.push(actBtn('capture', '', '🏳️', c.owner < 0 ? 'Capture village' : 'Capture city', '', { primary: true }));
    else if (c.owner >= 0 && myTurn()) h += `<p class="hint">Hold this city until your next turn to capture it.</p>`;
  }
  if (c && c.owner === me) acts.push(actBtn('tocity', '', '🏘️', 'City', c.name));
  if (s.tiles[u.tile].res && !s.tiles[u.tile].imp && FR.terrOwner(s, u.tile) === me) acts.push(harvestBtn(s, u.tile));
  if (acts.length) h += `<div class="actions">${acts.join('')}</div>`;
  else if (mine && myTurn() && !u.moved) h += `<p class="hint">Tap a white dot to move. Red rings are enemies you can attack.</p>`;
  return h;
}

function harvestBtn(s, i) {
  const T = s.tiles[i], R = FR.RESOURCES[T.res], h = FR.canHarvest(s, s.human, i);
  return actBtn('harvest', i, R.icon, `${R.verb}`, `💰${R.cost} · +${R.pop} pop`, { disabled: !h.ok || !myTurn(), locked: h.why && h.why.startsWith('Requires'), why: h.why, primary: h.ok && myTurn() });
}

function cityPanel(s, c) {
  const me = s.human;
  if (c.owner < 0) {
    return `<div class="ph"><span class="big">🛖</span><div><div class="pt">Neutral Village</div><div class="ps">Unclaimed</div></div></div>
      <p class="hint">Move any unit onto this village and tap <b>Capture</b> to make it your city.</p>`;
  }
  const need = FR.popNeeded(c);
  let h = `<div class="ph"><span class="big">${c.capital ? '🏛️' : '🏘️'}</span><div><div class="pt">${esc(c.name)}</div>
    <div class="ps">${tribeTag(s, c.owner)} · Level ${c.level}${c.capital ? ' · Capital' : ''}${c.walls ? ' · Walls' : ''}</div></div></div>`;
  if (c.owner !== me) return h + `<p class="hint">An enemy city. Defeat its defenders, then hold the city for a turn to capture it.</p>`;
  h += `<div class="grow"><div class="bar"><i style="width:${Math.round(c.pop / need * 100)}%"></i></div>
    <span>Growth ${c.pop}/${need} → Level ${c.level + 1}</span></div>
    <div class="stats">${stat('💰', '+' + (c.level + (c.capital ? 1 : 0)), 'Gold per turn')}${stat('👥', `${FR.unitsOf(s, me).length}/${FR.unitCap(s, me)}`, 'Units / limit')}</div>`;
  const acts = Object.keys(U).map(k => {
    const r = FR.canTrain(s, c, k);
    return actBtn('train', k, r.locked ? '🔒' : U[k].icon, U[k].name, `💰${U[k].cost}`, { disabled: !r.ok || !myTurn(), locked: r.locked, why: r.why });
  });
  const w = FR.canWalls(s, c);
  if (!c.walls) acts.push(actBtn('walls', c.id, w.locked ? '🔒' : '🧱', 'Walls', `💰${FR.WALL_COST}`, { disabled: !w.ok || !myTurn(), locked: w.locked, why: w.why }));
  const occ = FR.unitAt(s, c.tile);
  h += `<div class="sect">Train units${occ ? ' <small>(move the unit off the city first)</small>' : ''}</div><div class="actions">${acts.join('')}</div>`;
  if (occ && occ.owner === me) h += `<div class="actions">${actBtn('tounit', '', U[occ.type].icon, 'Unit', U[occ.type].name)}</div>`;
  return h;
}

function tilePanel(s, i) {
  const T = s.tiles[i], TT = FR.TERRAIN[T.t], me = s.human;
  let h = `<div class="ph"><span class="big">${{ plains: '🌿', forest: '🌲', hills: '⛰️', mountain: '🏔️', water: '🌊' }[T.t]}</span><div>
    <div class="pt">${TT.name}</div><div class="ps">${T.t === 'water' ? 'Impassable' : T.t === 'mountain' ? 'Needs Climbing · ' : ''}${T.t !== 'water' ? `Defense ×${TT.def}` : ''}${T.terr >= 0 ? ' · ' + tribeTag(s, FR.terrOwner(s, i)) : ''}</div></div></div>`;
  if (T.res) {
    const R = FR.RESOURCES[T.res];
    if (T.imp) h += `<p class="hint">${R.icon} ${R.name} — already harvested.</p>`;
    else if (FR.terrOwner(s, i) === me) h += `<div class="actions">${harvestBtn(s, i)}</div><p class="hint">${R.icon} ${R.name}: grows ${esc(s.cities[T.terr].name)} by ${R.pop}.${FR.canHarvest(s, me, i).why ? ' ' + FR.canHarvest(s, me, i).why + '.' : ''}</p>`;
    else h += `<p class="hint">${R.icon} ${R.name}. Bring it inside your borders to harvest it.</p>`;
  }
  return h;
}

function panelHTML() {
  const s = ui.s, i = ui.sel;
  if (i < 0) return '';
  if (!s.players[s.human].explored[i]) return `<div class="ph"><span class="big">☁️</span><div><div class="pt">Unexplored</div><div class="ps">Send a unit to scout this land</div></div></div>`;
  if (ui.selUnit) return unitPanel(s, ui.selUnit);
  if (ui.selCity) return cityPanel(s, FR.cityAt(s, i));
  return tilePanel(s, i);
}

$('panel').addEventListener('click', e => {
  const b = e.target.closest('button[data-act]');
  if (!b || b.disabled) return;
  const s = ui.s, me = s.human, act = b.dataset.act, arg = b.dataset.arg;
  if (act === 'tocity') { ui.selUnit = null; ui.selCity = true; refresh(); return; }
  if (act === 'tounit') { ui.selUnit = FR.unitAt(s, ui.sel); ui.selCity = false; refresh(); return; }
  if (!myTurn()) return;
  if (act === 'capture') {
    const ev = FR.capture(s, ui.selUnit);
    V.float(s.cities[ev.city].tile, ev.from < 0 ? 'Claimed!' : 'Captured!', '#ffe066');
    toast(`${esc(s.cities[ev.city].name)} is now yours!`, 'good');
    if (ev.eliminated >= 0) toast(`${esc(s.players[ev.eliminated].name)} has been wiped out!`, 'good');
  } else if (act === 'harvest') {
    reportGrowth(FR.harvest(s, me, +arg), true);
  } else if (act === 'train') {
    const c = FR.cityAt(s, ui.sel), u = FR.train(s, c, arg);
    if (u) { V.float(c.tile, U[arg].icon, '#fff'); ui.selUnit = u; ui.selCity = false; }
  } else if (act === 'walls') {
    if (FR.buildWalls(s, s.cities[+arg])) toast('Walls built: triple defense in this city.', 'good');
  }
  refresh(); save(); checkOver();
});

function reportGrowth(evs, mine) {
  for (const ev of evs) {
    const c = ui.s.cities[ev.city];
    if (ev.type === 'grow' && mine) V.float(c.tile, `+${ev.pop} 👥`, '#9ff5b8');
    if (ev.type === 'level' && mine) toast(`🎉 ${esc(c.name)} reached level ${ev.level}! ${ev.reward}`, 'good');
  }
}

// ── Top bar, end-turn button, highlights ──
function readyUnits(s) {
  const ids = new Set();
  if (s.cur !== s.human) return ids;
  for (const u of FR.unitsOf(s, s.human)) {
    if ((!u.moved && FR.reachable(s, u).size) || (!u.attacked && FR.attackTargets(s, u).length) || FR.canCapture(s, u)) ids.add(u.id);
  }
  return ids;
}

function refresh() {
  const s = ui.s;
  if (!s) return;
  const me = s.human, P = s.players[me];
  if (ui.selUnit && !s.units.includes(ui.selUnit)) ui.selUnit = null;
  ui.lastMine = ui.selUnit ? ui.selUnit.owner === me : ui.lastMine;
  V.sel = ui.sel;
  V.hl.move = new Map(); V.hl.attack = []; V.hl.preview = new Map();
  if (ui.selUnit && ui.selUnit.owner === me && myTurn()) {
    V.hl.move = FR.reachable(s, ui.selUnit);
    V.hl.attack = FR.attackTargets(s, ui.selUnit);
    for (const t of V.hl.attack) V.hl.preview.set(t.id, FR.preview(s, ui.selUnit, t));
  }
  V.readyIds = readyUnits(s);

  $('tribe').style.setProperty('--c', P.color);
  $('tribe').textContent = P.name;
  $('gold').innerHTML = `💰 <b>${P.gold}</b> <small>+${FR.income(s, me)}</small>`;
  $('turn').innerHTML = `Turn <b>${s.turn}</b><small>/${s.maxTurns}</small>`;

  const html = panelHTML();
  $('panel').innerHTML = html;
  $('panel').classList.toggle('hidden', !html);
  $('hint').textContent = !myTurn() ? '' : html ? '' : V.readyIds.size ? `${V.readyIds.size} unit${V.readyIds.size > 1 ? 's' : ''} can act` : 'Tap your city or units';
  const end = $('btn-end');
  end.disabled = !myTurn();
  end.innerHTML = ui.busy ? '⏳ Rivals moving…' : `End Turn${V.readyIds.size ? ` <span class="badge">${V.readyIds.size}</span>` : ''}`;
  V.request();
}

// ── Turn flow ──
async function endTurn() {
  if (!myTurn()) return;
  ui.busy = true; clearSel(); refresh();
  FR.endTurn(ui.s);
  await runAI();
}
async function runAI() {
  ui.busy = true; refresh();
  while (!ui.s.over && ui.s.cur !== ui.s.human) {
    const s = ui.s, p = s.cur;
    $('banner').innerHTML = `${tribeTag(s, p)} is making its move…`;
    $('banner').classList.remove('hidden');
    await sleep(420);
    reportAI(FR.aiTurn(s), p);
    refresh();
    await sleep(380);
    FR.endTurn(s);
  }
  $('banner').classList.add('hidden');
  ui.busy = false;
  if (!ui.s.over) {
    const P = ui.s.players[ui.s.human];
    toast(`Turn ${ui.s.turn}: +${FR.income(ui.s, ui.s.human)} gold (now ${P.gold})`);
    if (ui.s.turn === ui.s.maxTurns) toast('Final turn! Make it count.', 'bad');
  }
  refresh(); save(); checkOver();
}
$('btn-end').addEventListener('click', endTurn);

function reportAI(evs, p) {
  const s = ui.s, me = s.human, ex = s.players[me].explored;
  for (const ev of evs) {
    if (ev.type === 'move' && ex[ev.to]) V.animMove(ev.u, ev.from, ev.to);
    if (ev.type === 'attack' && (ex[ev.to] || ev.dOwner === me)) {
      showAttack(ev);
      if (ev.dOwner === me) toast(`${tribeTag(s, p)} ${U[ev.aType].name} hit your ${U[ev.dType].name} (−${ev.dmg})${ev.killed ? ' — it was lost.' : ''}`, 'bad');
    }
    if (ev.type === 'capture') {
      const c = s.cities[ev.city];
      if (ev.from === me) toast(`${tribeTag(s, p)} captured your city ${esc(c.name)}!`, 'bad');
      else if (ex[c.tile]) toast(`${tribeTag(s, p)} claimed ${esc(c.name)}.`);
      if (ev.eliminated >= 0 && ev.eliminated !== me) toast(`${esc(s.players[ev.eliminated].name)} has been wiped out by ${esc(s.players[p].name)}.`);
    }
  }
}

function checkOver() {
  const s = ui.s;
  if (!s || !s.over || ui.shownOver) return;
  ui.shownOver = true;
  localStorage.removeItem(SAVE_KEY);
  const win = s.winner === s.human;
  const ranks = s.players.map(p => ({ p, sc: FR.score(s, p.id) })).sort((a, b) => b.sc - a.sc);
  const title = win ? (s.byScore ? '🏆 Victory by Glory!' : '🏆 Total Conquest!') : (s.players[s.human].alive ? '🌄 The Age Has Ended' : '💀 Your Tribe Has Fallen');
  const sub = win ? (s.byScore ? 'After 30 turns, your realm stands above all others.' : 'Every rival capital has fallen. The frontier is yours.')
    : s.players[s.human].alive ? `${esc(s.players[s.winner].name)} finished with the greatest realm.` : 'Your last city has fallen. Rise again!';
  openModal(`<h2>${title}</h2><p class="muted">${sub}</p>
    <table class="scores">${ranks.map((r, k) => `<tr class="${r.p.id === s.human ? 'me' : ''}"><td>${k + 1}</td><td>${tribeTag(s, r.p.id)}</td><td>${r.p.alive ? r.sc : 'Fallen'}</td></tr>`).join('')}</table>
    <p class="muted small">Map seed: <code>${esc(s.seed)}</code></p>
    <div class="row"><button class="btn primary" data-m="new">New Game</button></div>`, false);
}

// ── Modals ──
function openModal(html, closable) {
  ui.modalLocked = closable === false;
  $('modal-body').innerHTML = html + (closable !== false ? '<button class="close" data-m="close" aria-label="Close">✕</button>' : '');
  $('modal').classList.remove('hidden');
}
function closeModal() { $('modal').classList.add('hidden'); }
$('modal').addEventListener('click', e => {
  if (e.target.id === 'modal') { if (!ui.modalLocked) closeModal(); return; }
  const b = e.target.closest('[data-m],[data-tech]');
  if (!b) return;
  if (b.dataset.tech) {
    if (myTurn() && FR.research(ui.s, ui.s.human, b.dataset.tech)) {
      toast(`🔬 Learned ${FR.TECHS[b.dataset.tech].name}!`, 'good'); save(); refresh(); techModal();
    }
    return;
  }
  const m = b.dataset.m;
  if (m === 'close' || m === 'resume') closeModal();
  if (m === 'new') { closeModal(); showStart(); }
  if (m === 'help') helpModal();
});

function techModal() {
  const s = ui.s, me = s.human;
  const tiers = [1, 2, 3].map(t => {
    const cards = Object.keys(FR.TECHS).filter(id => FR.TECHS[id].tier === t).map(id => {
      const T = FR.TECHS[id], r = FR.canResearch(s, me, id), cost = FR.techCost(s, me, id);
      const cls = r.known ? 'known' : r.locked ? 'locked' : r.ok && myTurn() ? 'ready' : 'avail';
      return `<button class="tech ${cls}" data-tech="${id}" ${cls === 'ready' ? '' : 'disabled'}>
        <span class="ic">${T.icon}</span><b>${T.name}</b><span class="d">${T.desc}</span>
        <span class="c">${r.known ? '✓ Learned' : r.locked ? '🔒 ' + FR.TECHS[T.req].name + ' first' : '💰 ' + cost}</span></button>`;
    }).join('');
    return `<div class="tier"><div class="sect">Tier ${t}</div><div class="techs">${cards}</div></div>`;
  }).join('');
  openModal(`<h2>🔬 Technology</h2><p class="muted small">You have 💰${s.players[me].gold}. Costs rise as your empire grows.</p>${tiers}`);
}
$('btn-tech').addEventListener('click', () => { if (ui.s) techModal(); });

function helpModal() {
  openModal(`<h2>How to Play</h2><ul class="help">
    <li><b>Goal:</b> capture every rival city, or have the highest score after 30 turns.</li>
    <li><b>Move:</b> tap your unit, then tap a white dot. Forests and hills slow you down; enemies stop you next to them.</li>
    <li><b>Attack:</b> with a unit selected, tap an enemy in a red ring. The red label shows the damage you'll deal (☠ = defeat).</li>
    <li><b>Expand:</b> move onto a 🛖 village and tap <b>Capture</b>. Enemy cities must be held for a full turn first.</li>
    <li><b>Grow:</b> tap resources inside your borders to harvest them. Cities level up for more gold, bigger borders and rewards.</li>
    <li><b>Gold:</b> every city earns gold each turn. Spend it on harvesting, units (in a city) and 🔬 technology.</li>
    <li><b>Units:</b> each city supports (level + 1) units. Units that rest for a turn heal.</li>
    <li><b>Map:</b> drag to pan, pinch or scroll to zoom.</li></ul>
    <div class="row"><button class="btn primary" data-m="close">Got it</button></div>`);
}
$('btn-menu').addEventListener('click', () => {
  if (!ui.s) return;
  openModal(`<h2>Menu</h2><div class="col">
    <button class="btn primary" data-m="resume">Resume</button>
    <button class="btn" data-m="help">How to Play</button>
    <button class="btn" data-m="new">New Game</button></div>
    <p class="muted small">Map seed: <code>${esc(ui.s.seed)}</code> · ${ui.s.size} · ${ui.s.difficulty}</p>`);
});

// ── Start screen ──
const opts = { size: 'medium', opponents: '2', difficulty: 'normal' };
function showStart() {
  $('start').classList.remove('hidden');
  $('btn-continue').classList.toggle('hidden', !loadSave());
}
$('start').addEventListener('click', e => {
  const seg = e.target.closest('[data-opt]');
  if (seg) {
    opts[seg.dataset.opt] = seg.dataset.val;
    seg.parentElement.querySelectorAll('[data-opt]').forEach(b => b.classList.toggle('on', b === seg));
    return;
  }
  if (e.target.id === 'btn-new') {
    const seed = $('seed').value.trim();
    startGame(FR.newGame({ size: opts.size, opponents: +opts.opponents, difficulty: opts.difficulty, seed: seed || null }));
    toast('Your tribe awakens. Claim the frontier!');
  } else if (e.target.id === 'btn-continue') {
    const s = loadSave();
    if (s) startGame(s);
  } else if (e.target.id === 'btn-help-start') helpModal();
});

function startGame(s) {
  ui.s = s; ui.busy = false; ui.shownOver = false; clearSel();
  $('start').classList.add('hidden');
  V.fitZoom();
  const cap = s.cities.find(c => c.owner === s.human && c.capital) || FR.citiesOf(s, s.human)[0];
  if (cap) V.centerOn(s, cap.tile);
  refresh(); save();
  if (!s.over && s.cur !== s.human) runAI();
}

ui.startGame = startGame;
showStart();
})();
