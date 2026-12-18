/* Frontier Realms — UI: selection, panels, tech tree, menus, AI turn sequencing, saving. */
(function () {
'use strict';
const FR = window.FR, V = FR.view, U = FR.UNITS;
const SAVE_KEY = 'frontier-realms-save-v2';
const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ui = FR.ui = { s: null, sel: -1, selUnit: null, selCity: false, busy: false };
V.getState = () => ui.s;
V.onTap = i => ui.onTap(i);

const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tribeTag = (s, p) => `<span class="tag" style="--c:${s.players[p].color}">${esc(s.players[p].name)}</span>`;
const myTurn = () => ui.s && !ui.s.over && ui.s.cur === ui.s.human && !ui.busy;
const r1 = n => Math.round(n * 10) / 10;

// ── Save / load ──
function save() { if (ui.test) return; try { if (ui.s) localStorage.setItem(SAVE_KEY, JSON.stringify(ui.s)); } catch (e) { /* storage full or blocked */ } }
function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    return s && s.v === 2 && Array.isArray(s.tiles) && !s.over ? s : null;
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
  if (c && c.owner < 0 && FR.canCapture(ui.s, u)) toast('Village reached — tap <b>Capture</b> to claim it!');
  refresh(); save();
}

function showAttack(ev) {
  V.float(ev.to, `-${ev.dmg}`, '#ff6b6b');
  if (ev.ret) V.float(ev.from, `-${ev.ret}`, '#ff6b6b');
  if (ev.advanced) V.animMove(ev.a, ev.from, ev.to);
  else if (!ev.died) V.animLunge(ev.a, ev.from, ev.to);
}
function promoText(s, pr) { return `${U[pr.type].name} promoted to <b>${FR.RANK_NAMES[pr.rank]}</b> ${'★'.repeat(pr.rank)} — fully healed and stronger!`; }
function doAttack(u, t) {
  const s = ui.s, ev = FR.attack(s, u, t);
  showAttack(ev);
  if (ev.killed) toast(`Your ${U[ev.aType].name} defeated the enemy ${U[ev.dType].name}!`, 'good');
  if (ev.died) toast(`Your ${U[ev.aType].name} fell in battle.`, 'bad');
  if (ev.promoted && ev.promoted.owner === s.human) { toast('⭐ ' + promoText(s, ev.promoted), 'good'); V.float(ev.advanced ? ev.to : ev.from, '⭐', '#ffe066'); }
  if (ev.died) clearSel(); else { ui.sel = u.tile; ui.selUnit = u; }
  refresh(); save();
}

// ── Panel ──
function stat(icon, val, title) { return `<span class="stat" title="${title}">${icon} ${val}</span>`; }
function actBtn(act, arg, icon, label, sub, opts) {
  opts = opts || {};
  return `<button class="act${opts.primary ? ' primary' : ''}${opts.locked ? ' locked' : ''}" data-act="${act}" data-arg="${arg}" ${opts.disabled ? 'disabled' : ''} title="${esc(opts.why || '')}">
    <span class="ic">${icon}</span><span class="lb">${label}</span>${sub ? `<span class="sub">${esc(sub)}</span>` : ''}</button>`;
}
function rankLine(u) {
  const rank = u.rank || 0, kills = u.kills || 0, next = FR.RANKS[rank + 1];
  return `<div class="rank"><span class="stars">${rank ? '★'.repeat(rank) : '☆'}</span> ${FR.RANK_NAMES[rank]}
    <small>${kills} kill${kills === 1 ? '' : 's'}${next !== undefined ? ` · ${next - kills} more to promote` : ' · max rank'}</small></div>`;
}

function unitPanel(s, u) {
  const D = U[u.type], me = s.human, mine = u.owner === me;
  let status = '';
  if (mine && s.cur === me) status = u.moved && u.attacked ? 'Done for this turn' : u.moved ? (D.atk > 0 ? 'Can still attack' : 'Can still act') : 'Ready';
  let h = `<div class="ph"><span class="big">${D.icon}</span><div><div class="pt">${D.name}</div><div class="ps">${tribeTag(s, u.owner)} ${status ? '· ' + status : ''}</div></div></div>
    <div class="stats">${stat('❤️', `${u.hp}/${FR.maxHp(u)}`, 'Health')}${D.atk > 0 ? stat('⚔️', r1(FR.atkOf(u)), 'Attack') : ''}${stat('🛡️', r1(FR.defOf(u)), 'Defense')}${stat('👣', D.move, 'Movement')}${D.range > 1 ? stat('🎯', D.range, 'Range') : ''}
    ${FR.defBonus(s, u) > 1 ? stat('🏰', '×' + r1(FR.defBonus(s, u)), 'Defense bonus here') : ''}${D.heals ? stat('✚', '+' + D.heals, 'Heals neighbours each turn') : ''}${D.regen ? stat('♻️', 'Full', 'Heals to full every turn') : ''}</div>`;
  if (!D.civilian && D.atk > 0) h += rankLine(u);
  if (!mine) {
    if (ui.lastMine) h += `<p class="hint">Select one of your units, then tap this enemy to attack it.</p>`;
    return h;
  }
  const acts = [];
  const c = FR.cityAt(s, u.tile);
  if (c && c.owner !== me) {
    if (FR.canCapture(s, u) && myTurn()) acts.push(actBtn('capture', '', '🏳️', c.owner < 0 ? 'Capture village' : 'Capture city', '', { primary: true }));
    else if (c.owner >= 0 && myTurn() && !D.civilian) h += `<p class="hint">Hold this city until your next turn to capture it.</p>`;
  }
  if (u.type === 'worker') {
    const opts = FR.workerOptions(s, u);
    for (const o of opts) acts.push(actBtn('build', `${o.kind}:${o.tile}`, o.ok ? o.icon : '🔒', o.label, o.ok ? o.sub : o.why, { primary: o.ok && myTurn(), disabled: !o.ok || !myTurn(), locked: !o.ok && /Requires/.test(o.why), why: o.why }));
    h += `<p class="hint">Workers are used up when they build. Move onto a resource inside your borders (or next to fish), or into one of your cities to add Walls or a Harbor.</p>`;
  }
  if (u.type === 'settler') {
    const f = FR.canFound(s, u);
    acts.push(actBtn('found', '', '🏕️', 'Found City', f.ok ? 'Uses the settler' : f.why || '', { primary: f.ok && myTurn(), disabled: !f.ok || !myTurn(), why: f.why }));
    if (!f.ok) h += `<p class="hint">Settle open land at least 3 tiles from any city.</p>`;
  }
  if (c && c.owner === me) acts.push(actBtn('tocity', '', '🏘️', 'City', c.name));
  if (acts.length) h += `<div class="actions">${acts.join('')}</div>`;
  else if (myTurn() && !u.moved) h += `<p class="hint">Tap a white dot to move. Red rings are enemies you can attack.</p>`;
  return h;
}

function cityPanel(s, c) {
  const me = s.human;
  if (c.owner < 0) {
    return `<div class="ph"><span class="big">🛖</span><div><div class="pt">Neutral Village</div><div class="ps">Unclaimed</div></div></div>
      <p class="hint">Move a soldier onto this village and tap <b>Capture</b> to make it your city.</p>`;
  }
  const need = FR.popNeeded(c), civ = FR.civOf(s, c.owner);
  const extras = [c.capital && 'Capital', c.walls && '🧱 Walls', c.harbor && '⚓ Harbor'].filter(Boolean).join(' · ');
  let h = `<div class="ph"><span class="big">${c.capital ? FR.CIVS[civ].emblem : '🏘️'}</span><div><div class="pt">${esc(c.name)}</div>
    <div class="ps">${tribeTag(s, c.owner)} · Level ${c.level}${extras ? ' · ' + extras : ''}</div></div></div>`;
  if (c.owner !== me) return h + `<p class="hint">An enemy city. Defeat its defenders, then hold the city for a turn to capture it.</p>`;
  h += `<div class="grow"><div class="bar"><i style="width:${Math.round(c.pop / need * 100)}%"></i></div>
    <span>Growth ${c.pop}/${need} → Level ${c.level + 1}. Workers grow cities by improving nearby tiles.</span></div>
    <div class="stats">${stat('💰', '+' + (c.level + (c.capital ? 1 : 0)), 'Gold per turn')}${stat('👥', `${FR.unitsOf(s, me).length}/${FR.unitCap(s, me)}`, 'Units / limit')}</div>`;
  const acts = FR.roster(civ).map(k => {
    const r = FR.canTrain(s, c, k), unique = !!U[k].civ;
    return actBtn('train', k, r.locked ? '🔒' : U[k].icon, U[k].name + (unique ? ' ✦' : ''), `💰${FR.unitCost(s, me, k)}`, { disabled: !r.ok || !myTurn(), locked: r.locked, why: r.why });
  });
  const occ = FR.unitAt(s, c.tile);
  h += `<div class="sect">Train units${occ ? ' <small>(move the unit off the city first)</small>' : ''} <small>✦ = ${FR.CIVS[civ].name} unique</small></div><div class="actions">${acts.join('')}</div>`;
  if (occ && occ.owner === me) h += `<div class="actions">${actBtn('tounit', '', U[occ.type].icon, 'Unit', U[occ.type].name)}</div>`;
  return h;
}

function tilePanel(s, i) {
  const T = s.tiles[i], TT = FR.TERRAIN[T.t], me = s.human;
  let h = `<div class="ph"><span class="big">${{ plains: '🌿', forest: '🌲', hills: '⛰️', mountain: '🏔️', water: '🌊' }[T.t]}</span><div>
    <div class="pt">${TT.name}</div><div class="ps">${T.t === 'water' ? 'Boats only' : T.t === 'mountain' ? 'Needs Climbing · ' : ''}${T.t !== 'water' ? `Defense ×${TT.def}` : ''}${T.road ? ' · Road' : ''}${T.terr >= 0 ? ' · ' + tribeTag(s, FR.terrOwner(s, i)) : ''}</div></div></div>`;
  if (T.res) {
    const R = FR.RESOURCES[T.res];
    const pop = R.pop + (R.farm && FR.civOf(s, me) === 'egyptians' ? 1 : 0);
    if (T.imp) h += `<p class="hint">${R.icon} ${R.build} — already built.</p>`;
    else if (FR.terrOwner(s, i) === me) h += `<p class="hint">${R.icon} ${R.name}. Send a 🛠️ <b>Worker</b> here${T.t === 'water' ? ' (to the shore next to it)' : ''} to build a ${R.build}: grows ${esc(s.cities[T.terr].name)} by ${pop}${R.tech && !FR.has(s, me, R.tech) ? `. Needs ${FR.TECHS[R.tech].name}` : ''}.</p>`;
    else h += `<p class="hint">${R.icon} ${R.name}. Bring it inside your borders to use it.</p>`;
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
    if (ev.eliminated >= 0) toast(`${esc(s.players[ev.eliminated].name)} have been wiped out!`, 'good');
  } else if (act === 'build') {
    const [kind, tile] = arg.split(':'), at = ui.selUnit.tile;
    const evs = FR.workerBuild(s, ui.selUnit, kind, +tile);
    if (evs) {
      V.float(+tile, '🔨 ' + evs[0].label, '#ffe9b0');
      toast(`🛠️ ${esc(evs[0].label)} built${kind === 'walls' ? ': triple defense in this city' : kind === 'harbor' ? ': this city can now train Galleys' : ''}.`, 'good');
      reportGrowth(evs, true);
      clearSel(); ui.sel = at; ui.selCity = !!FR.cityAt(s, at);
    }
  } else if (act === 'found') {
    const ev = FR.found(s, ui.selUnit);
    if (ev) {
      const c = s.cities[ev.city];
      V.float(c.tile, '🏕️ ' + c.name, '#ffe066');
      toast(`A new city, <b>${esc(c.name)}</b>, has been founded!`, 'good');
      clearSel(); ui.sel = c.tile; ui.selCity = true;
    }
  } else if (act === 'train') {
    const c = FR.cityAt(s, ui.sel), u = FR.train(s, c, arg);
    if (u) { V.float(u.tile, U[arg].icon, '#fff'); ui.sel = u.tile; ui.selUnit = u; ui.selCity = false; }
  }
  refresh(); save(); checkOver();
});

function reportGrowth(evs, mine) {
  for (const ev of evs) {
    if (ev.type !== 'grow' && ev.type !== 'level') continue;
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
    if ((!u.moved && FR.reachable(s, u).size) || (!u.attacked && FR.attackTargets(s, u).length) || FR.canCapture(s, u)
      || (u.type === 'settler' && FR.canFound(s, u).ok) || (u.type === 'worker' && FR.workerOptions(s, u).some(o => o.ok))) ids.add(u.id);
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
  $('tribe').textContent = `${FR.CIVS[P.civ].emblem} ${P.name}`;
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
ui.refresh = refresh;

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
    $('banner').innerHTML = `${tribeTag(s, p)} are making their move…`;
    $('banner').classList.remove('hidden');
    await sleep(380);
    reportAI(FR.aiTurn(s), p);
    refresh();
    await sleep(420);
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
    if (ev.type === 'move' && (ex[ev.to] || ex[ev.from])) V.animMove(ev.u, ev.from, ev.to);
    if (ev.type === 'attack' && (ex[ev.to] || ev.dOwner === me)) {
      showAttack(ev);
      if (ev.dOwner === me) toast(`${tribeTag(s, p)} ${U[ev.aType].name} hit your ${U[ev.dType].name} (−${ev.dmg})${ev.killed ? ' — it was lost.' : ''}`, 'bad');
      if (ev.promoted && ev.promoted.owner === me) toast('⭐ Your ' + promoText(s, ev.promoted), 'good');
    }
    if (ev.type === 'capture') {
      const c = s.cities[ev.city];
      if (ev.from === me) toast(`${tribeTag(s, p)} captured your city ${esc(c.name)}!`, 'bad');
      else if (ex[c.tile]) toast(`${tribeTag(s, p)} claimed ${esc(c.name)}.`);
      if (ev.eliminated >= 0 && ev.eliminated !== me) toast(`${esc(s.players[ev.eliminated].name)} have been wiped out by the ${esc(s.players[p].name)}.`);
    }
    if (ev.type === 'found' && ex[s.cities[ev.city].tile]) toast(`${tribeTag(s, p)} founded ${esc(s.cities[ev.city].name)}.`);
    if (ev.type === 'build' && ex[ev.tile]) V.float(ev.tile, '🔨', '#ffe9b0');
  }
}

ui.checkOver = () => checkOver();   // also used by the screenshot tests
function checkOver() {
  const s = ui.s;
  if (!s || !s.over || ui.shownOver) return;
  ui.shownOver = true;
  if (!ui.test) localStorage.removeItem(SAVE_KEY);
  const win = s.winner === s.human;
  const ranks = s.players.map(p => ({ p, sc: FR.score(s, p.id) })).sort((a, b) => b.sc - a.sc);
  const title = win ? (s.byScore ? '🏆 Victory by Glory!' : '🏆 Total Conquest!') : (s.players[s.human].alive ? '🌄 The Age Has Ended' : '💀 Your Empire Has Fallen');
  const sub = win ? (s.byScore ? `After ${s.maxTurns} turns, your empire stands above all others.` : 'Every rival capital has fallen. The world is yours.')
    : s.players[s.human].alive ? `The ${esc(s.players[s.winner].name)} finished with the greatest empire.` : 'Your last city has fallen. Rise again!';
  openModal(`<h2>${title}</h2><p class="muted">${sub}</p>
    <table class="scores">${ranks.map((r, k) => `<tr class="${r.p.id === s.human ? 'me' : ''}"><td>${k + 1}</td><td>${tribeTag(s, r.p.id)}</td><td>${r.p.alive ? r.sc : 'Fallen'}</td></tr>`).join('')}</table>
    <p class="muted small">Map seed: <code>${esc(s.seed)}</code></p>
    <div class="row"><button class="btn primary" data-m="new">New Game</button></div>`, false, 'pottery');
}

// ── Modals ──
// cls: extra look for the sheet ('pottery' = the red-figure victory card)
function openModal(html, closable, cls) {
  $('modal-body').className = 'sheet' + (cls ? ' ' + cls : '');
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
  if (m === 'civs') civsModal();
  if (m === 'paint') { V.setPainterly(!V.painterly); menuModal(); }
});

function techModal() {
  const s = ui.s, me = s.human;
  const tiers = [1, 2, 3].map(t => {
    const cards = Object.keys(FR.TECHS).filter(id => FR.TECHS[id].tier === t).map(id => {
      const T = FR.TECHS[id], r = FR.canResearch(s, me, id), cost = FR.techCost(s, me, id);
      const known = r.known;
      const cls = known ? 'known' : r.locked ? 'locked' : r.ok && myTurn() ? 'ready' : 'avail';
      return `<button class="tech ${cls}" data-tech="${id}" ${cls === 'ready' ? '' : 'disabled'}>
        <span class="ic">${T.icon}</span><b>${T.name}</b><span class="d">${T.desc}</span>
        <span class="c">${known ? '✓ Learned' : r.locked ? '🔒 ' + FR.TECHS[T.req].name + ' first' : '💰 ' + cost}</span></button>`;
    }).join('');
    return `<div class="tier"><div class="sect">Tier ${t}</div><div class="techs">${cards}</div></div>`;
  }).join('');
  const greek = FR.civOf(s, me) === 'greeks' ? ' Greek academies make every tech 25% cheaper.' : '';
  openModal(`<h2>🔬 Technology</h2><p class="muted small">You have 💰${s.players[me].gold}. Costs rise as your empire grows.${greek}</p>${tiers}`);
}
$('btn-tech').addEventListener('click', () => { if (ui.s) techModal(); });

function helpModal() {
  openModal(`<h2>How to Play</h2><ul class="help">
    <li><b>Goal:</b> capture every rival capital, or have the highest score after 30 turns.</li>
    <li><b>Move:</b> tap your unit, then tap a white dot. Forests and hills slow you; roads speed you up; enemies stop you beside them.</li>
    <li><b>Attack:</b> with a unit selected, tap an enemy in a red ring. The red label shows the damage you'll deal (☠ = defeat).</li>
    <li><b>Veterans:</b> every kill counts. At 1, 3 and 6 kills a unit is promoted (★): fully healed, +20% attack and defense, more health.</li>
    <li><b>Workers 🛠️:</b> walk to a resource inside your borders and build a farm, mine, camp or fishery. The worker is used up and the city grows. In a city, workers build Walls or a Harbor.</li>
    <li><b>Settlers 🏕️:</b> walk to open land 3+ tiles from other cities and found a new city.</li>
    <li><b>Healers ⚕️:</b> don't fight; they mend every unit next to them each turn.</li>
    <li><b>Boats ⛵:</b> a city with a Harbor trains Galleys that rule the water.</li>
    <li><b>Villages 🛖:</b> move a soldier onto one and tap <b>Capture</b>. Enemy cities must be held for a full turn first.</li>
    <li><b>Map:</b> drag to pan, pinch or scroll to zoom.</li></ul>
    <div class="row"><button class="btn primary" data-m="close">Got it</button></div>`);
}
function civsModal() {
  openModal(`<h2>The Civilizations</h2>${FR.CIV_ORDER.map(k => civCard(k, false)).join('')}
    <p class="muted small">Gods and more peoples are coming in a later age.</p>`);
}
function menuModal() {
  openModal(`<h2>Menu</h2><div class="col">
    <button class="btn primary" data-m="resume">Resume</button>
    <button class="btn" data-m="paint">✨ Effects: ${V.painterly ? 'On' : 'Off (faster)'}</button>
    <button class="btn" data-m="civs">Civilizations</button>
    <button class="btn" data-m="help">How to Play</button>
    <button class="btn" data-m="new">New Game</button></div>
    ${ui.s ? `<p class="muted small">Map seed: <code>${esc(ui.s.seed)}</code> · ${ui.s.size} · ${ui.s.difficulty}</p>` : ''}`);
}
$('btn-menu').addEventListener('click', () => { if (ui.s) menuModal(); });

// ── Start screen ──
const opts = { size: 'medium', opponents: '2', difficulty: 'normal', civ: localStorage.getItem('frontier-civ') || 'romans' };
if (!FR.CIVS[opts.civ]) opts.civ = 'romans';
function civCard(k, pickable) {
  const C = FR.CIVS[k];
  return `<${pickable ? 'button' : 'div'} class="civ${pickable && k === opts.civ ? ' on' : ''}" ${pickable ? `data-civ="${k}"` : ''} style="--c:${C.color}">
    <span class="em">${C.emblem}</span><span class="cn">${C.name}</span>
    <ul>${C.perks.map(p => `<li>${esc(p)}</li>`).join('')}</ul></${pickable ? 'button' : 'div'}>`;
}
function renderCivs() { $('civs').innerHTML = FR.CIV_ORDER.map(k => civCard(k, true)).join(''); }
function showStart() {
  renderCivs();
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
  const cv = e.target.closest('[data-civ]');
  if (cv) { opts.civ = cv.dataset.civ; localStorage.setItem('frontier-civ', opts.civ); renderCivs(); return; }
  const id = e.target.closest('button') && e.target.closest('button').id;
  if (id === 'btn-new') {
    const seed = $('seed').value.trim();
    startGame(FR.newGame({ size: opts.size, opponents: +opts.opponents, difficulty: opts.difficulty, seed: seed || null, civ: opts.civ }));
    toast(`The ${FR.CIVS[opts.civ].name} rise. Build your empire!`);
  } else if (id === 'btn-continue') {
    const s = loadSave();
    if (s) startGame(s);
  } else if (id === 'btn-help-start') helpModal();
});

function startGame(s) {
  ui.s = s; ui.busy = false; ui.shownOver = false; clearSel();
  $('start').classList.add('hidden');
  V.fitZoom();
  const cap = s.cities.find(c => c.owner === s.human && c.capital) || FR.citiesOf(s, s.human)[0];
  if (cap) V.centerOn(s, cap.tile);
  V.invalidate();
  refresh(); save();
  if (!s.over && s.cur !== s.human) runAI();
}

ui.startGame = startGame;

// ── Test mode for the screenshot tools ──
// ?autostart=1&seed=abc&size=medium[&opp=3&civ=romans&cam=game|close|top&reveal=1&units=1]
// starts a fixed game with no start screen. Test games are never saved, so they can't touch a real save,
// and ?reveal=1 (whole map explored) only exists here.
const Q = new URLSearchParams(location.search);
if (Q.get('autostart') === '1') {
  ui.test = true;
  const s = FR.newGame({ size: Q.get('size') || 'medium', opponents: Math.max(1, Math.min(3, +Q.get('opp') || 2)), difficulty: 'normal',
    seed: Q.get('seed') || 'frontier', civ: Q.get('civ') || 'romans' });
  if (Q.get('reveal') === '1') s.players[s.human].explored.fill(1);
  const T = window.FR_TEST = {
    state: () => ui.s,
    stats: () => Object.assign({}, V.stats),
    cam: () => V.getCam(),
    setCam: mode => V.setCam(mode, ui.s),
    bench: (n, step) => V.bench(n || 60, step),
    // One of each unit type for every civ in the game, on free tiles spiralling out from the capital
    placeAllUnits() {
      const st = ui.s, g = FR.geo(st.W, st.H), cap = st.cities.find(c => c.owner === st.human && c.capital);
      const seen = new Set([cap.tile]), order = [cap.tile];
      for (let h = 0; h < order.length; h++) for (const n of g.nb[order[h]]) if (!seen.has(n)) { seen.add(n); order.push(n); }
      const used = new Set(st.units.map(u => u.tile).concat(st.cities.map(c => c.tile)));
      const free = naval => order.find(i => !used.has(i) && (st.tiles[i].t === 'water') === naval && st.tiles[i].t !== 'mountain');
      let placed = 0;
      for (const P of st.players) for (const type of FR.roster(P.civ)) {
        const i = free(!!FR.UNITS[type].naval);
        if (i === undefined) continue;
        used.add(i);
        st.units.push({ id: st.nextId++, type, owner: P.id, tile: i, hp: FR.UNITS[type].hp, moved: true, attacked: true, rested: false, kills: 0, rank: 0 });
        st.players[st.human].explored[i] = 1; placed++;
      }
      V.invalidate(); refresh();
      return placed;
    },
  };
  startGame(s);
  if (Q.get('cam')) V.setCam(Q.get('cam'), s);
  if (Q.get('units') === '1') T.placeAllUnits();
  T.ready = new Promise(res => V.whenRendered(() => requestAnimationFrame(() => res(true))));
} else showStart();
})();
