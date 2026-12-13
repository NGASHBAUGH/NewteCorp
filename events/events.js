/* =========================================
   EVENTS PAGE
   Data:  config.json (home, radius, categories) + data/events.json
          (built by `python -m pipeline`)
   State: your interested/going/skip marks and filters live in localStorage.
   ========================================= */
(() => {
  'use strict';

  const TZ = 'America/Los_Angeles';
  const STORE_STATUS = 'events.status.v1';
  const STORE_FILTERS = 'events.filters.v1';

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const fmt = {
    dow:   new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' }),
    day:   new Intl.DateTimeFormat('en-US', { timeZone: TZ, day: 'numeric' }),
    mon:   new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short' }),
    time:  new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }),
    short: new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric' }),
    monthYear: new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'long', year: 'numeric' }),
    ym:    new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit' }),
    ymd:   new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }),
  };
  const monthKey = (d) => fmt.ym.format(d); // "2027-01"

  // ---------- State ----------
  let config = null;
  let events = [];
  let generatedAt = null;
  const status = load(STORE_STATUS, {});
  const filters = Object.assign(
    { hiddenCategories: [], radius: null, status: 'all', q: '' },
    load(STORE_FILTERS, {})
  );

  function load(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  }
  function save() {
    localStorage.setItem(STORE_STATUS, JSON.stringify(status));
    localStorage.setItem(STORE_FILTERS, JSON.stringify(filters));
  }

  // ---------- Boot ----------
  async function init() {
    try {
      const [cfgRes, evRes] = await Promise.all([fetch('config.json'), fetch('data/events.json')]);
      if (!cfgRes.ok || !evRes.ok) throw new Error(`HTTP ${cfgRes.status}/${evRes.status}`);
      config = await cfgRes.json();
      const data = await evRes.json();
      generatedAt = data.generatedAt;
      events = data.events.map((e) => ({ ...e, _start: new Date(e.start), _end: e.end ? new Date(e.end) : null }));
    } catch (err) {
      $('list').innerHTML = `<div class="error">
        <p><strong>Couldn't load event data.</strong></p>
        <p>Browsers block <code>fetch</code> on <code>file://</code> pages. Serve the site instead:<br>
        <code>python -m http.server</code> from the repo root, then open <code>http://localhost:8000/events/</code></p>
        <p style="margin-top:.5rem;font-size:.8rem">${esc(err.message)}</p></div>`;
      return;
    }

    filters.radius ??= config.radiusMiles;
    $('heroSub').textContent =
      `Dancing, live music, trivia and more within ${config.radiusMiles} miles of ${config.home.name}, over the next ${config.horizonMonths} months.`;

    bindControls();
    render();
  }

  // ---------- Filtering ----------
  const catById = () => Object.fromEntries(config.categories.map((c) => [c.id, c]));

  function horizon() {
    const now = new Date();
    const end = new Date(now);
    end.setMonth(end.getMonth() + config.horizonMonths);
    return { now, end };
  }

  /** Every filter except the category one, so the chip counts stay meaningful. */
  function baseFiltered() {
    const { now, end } = horizon();
    const q = filters.q.trim().toLowerCase();
    return events.filter((e) => {
      if ((e._end || e._start) < now || e._start > end) return false;
      if (e.distanceMiles != null && e.distanceMiles > filters.radius) return false;
      const st = status[e.id];
      if (filters.status === 'all' && st === 'skip') return false;
      if (filters.status !== 'all' && st !== filters.status) return false;
      if (q) {
        const hay = `${e.title} ${e.venue?.name} ${e.venue?.city} ${e.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  // ---------- Render ----------
  function render() {
    const base = baseFiltered();
    const visible = base.filter((e) => !filters.hiddenCategories.includes(e.category));
    renderChips(base);
    renderStats(visible);
    renderMonths(visible);
    renderList(visible);
    renderFooter();
  }

  const isOn = (id) => !filters.hiddenCategories.includes(id);

  function renderChips(base) {
    const counts = {};
    base.forEach((e) => { counts[e.category] = (counts[e.category] || 0) + 1; });
    $('categoryChips').innerHTML = config.categories.map((c) => `
      <button class="chip ${isOn(c.id) ? 'on' : ''}" style="--c:${c.color}"
              data-cat="${c.id}" aria-pressed="${isOn(c.id)}">
        <span aria-hidden="true">${c.icon}</span>${esc(c.label)}<span class="count">${counts[c.id] || 0}</span>
      </button>`).join('') +
      `<button class="chip" style="--c:var(--brown-mid)" data-cat="__all">All</button>`;
  }

  function renderStats(visible) {
    const going = events.filter((e) => status[e.id] === 'going').length;
    const interested = events.filter((e) => status[e.id] === 'interested').length;
    const next = visible[0];
    $('stats').innerHTML = `
      <span class="stat"><strong>${visible.length}</strong> showing</span>
      <span class="stat"><strong>${interested}</strong> interested</span>
      <span class="stat"><strong>${going}</strong> going</span>
      ${next ? `<span class="stat">Next: <strong>${esc(fmt.short.format(next._start))}</strong> · ${esc(next.title)}</span>` : ''}`;
  }

  function renderMonths(visible) {
    const counts = {};
    visible.forEach((e) => { const k = monthKey(e._start); counts[k] = (counts[k] || 0) + 1; });
    const max = Math.max(1, ...Object.values(counts));
    const cells = [];
    const d = new Date();
    d.setDate(1);
    for (let i = 0; i < config.horizonMonths; i++) {
      const k = monthKey(d);
      const n = counts[k] || 0;
      cells.push(`<button class="month-cell" data-month="${k}" ${n ? '' : 'disabled'}
                    title="${esc(fmt.monthYear.format(d))}: ${n} event${n === 1 ? '' : 's'}">
          <span class="month-bar"><span style="height:${n ? Math.max(12, (n / max) * 100) : 0}%"></span></span>
          <span>${fmt.mon.format(d)}</span><span class="n">${n || '·'}</span>
        </button>`);
      d.setMonth(d.getMonth() + 1);
    }
    $('monthStrip').innerHTML = cells.join('');
  }

  function renderList(visible) {
    if (!visible.length) {
      const msg = events.length
        ? 'Nothing matches these filters. Try widening the radius or turning more categories on.'
        : 'No events yet. Run the pipeline to pull some in.';
      $('list').innerHTML = `<div class="empty">${msg}</div>`;
      return;
    }
    const cats = catById();
    const groups = new Map();
    visible.forEach((e) => {
      const k = monthKey(e._start);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(e);
    });
    $('list').innerHTML = [...groups].map(([k, list]) => `
      <section class="month-group" id="m-${k}">
        <h2>${esc(fmt.monthYear.format(list[0]._start))} <small>${list.length} event${list.length === 1 ? '' : 's'}</small></h2>
        ${list.map((e) => card(e, cats[e.category] || cats.other)).join('')}
      </section>`).join('');
  }

  const NEW_DAYS = 7;
  const isNew = (e) => !e.sample && e.firstSeen && Date.now() - new Date(e.firstSeen) < NEW_DAYS * 864e5;

  // Changed in the last week, at least an hour after it was first found
  const isUpdated = (e) => !e.sample && e.modifiedAt && e.firstSeen &&
    Date.now() - new Date(e.modifiedAt) < NEW_DAYS * 864e5 &&
    new Date(e.modifiedAt) - new Date(e.firstSeen) > 3600e3;

  function card(e, cat) {
    const st = status[e.id] || '';
    const multiDay = e._end && fmt.ymd.format(e._end) !== fmt.ymd.format(e._start);
    const when = multiDay
      ? `${fmt.short.format(e._start)} – ${fmt.short.format(e._end)}${e.allDay ? '' : ', ' + fmt.time.format(e._start)}`
      : e.allDay ? 'All day'
      : `${fmt.time.format(e._start)}${e._end ? ' – ' + fmt.time.format(e._end) : ''}`;
    const dist = e.distanceMiles == null ? 'distance unknown' : `${Math.round(e.distanceMiles)} mi`;
    const title = e.url
      ? `<a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.title)} ↗</a>`
      : esc(e.title);
    const btn = (s, label) =>
      `<button class="act ${s}" data-id="${esc(e.id)}" data-set="${s}" aria-pressed="${st === s}">${label}</button>`;

    return `
      <article class="card ${st} ${e.status === 'missing' ? 'missing' : ''}" style="--c:${cat.color}">
        <div class="date" aria-hidden="true">
          <div class="dow">${fmt.dow.format(e._start)}</div>
          <div class="day">${fmt.day.format(e._start)}</div>
          <div class="mon">${fmt.mon.format(e._start)}</div>
        </div>
        <div class="body">
          <h3>${title}</h3>
          <div class="meta">
            <span>🕒 ${esc(when)}</span>
            ${e.venue?.name || e.venue?.city ? `<span title="${esc(e.venue.address || '')}">📍 ${esc([e.venue.name, e.venue.city].filter(Boolean).join(', '))}</span>` : ''}
            <span>🚗 ${dist}</span>
            ${e.price ? `<span>🎟 ${esc(e.price)}</span>` : ''}
          </div>
          ${e.description ? `<p class="desc">${esc(e.description)}</p>` : ''}
          <div class="tags">
            <span class="pill">${cat.icon} ${esc(cat.label)}</span>
            ${e.status === 'missing' ? '<span class="pill warn" title="A source that used to list this event no longer does">possibly cancelled</span>' : ''}
            ${isNew(e) ? '<span class="pill new">new</span>' : isUpdated(e) ? '<span class="pill new" title="Details changed recently">updated</span>' : ''}
            ${e.sample ? '<span class="pill ghost">sample</span>' : ''}
          </div>
        </div>
        <div class="actions">
          ${btn('interested', '★ Interested')}
          ${btn('going', '✓ Going')}
          ${btn('skip', '✕ Skip')}
          <button class="act" data-ics="${esc(e.id)}">+ Calendar</button>
        </div>
      </article>`;
  }

  function renderFooter() {
    const when = generatedAt ? new Date(generatedAt).toLocaleString() : 'never';
    $('footer').textContent =
      `${events.length} events in data · last updated ${when} · distances are straight-line from ${config.home.name}`;
  }

  // ---------- Calendar export (.ics) ----------
  function downloadIcs(e) {
    const stamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const text = (s) => String(s || '').replace(/[\\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
    const end = e._end || new Date(e._start.getTime() + 2 * 3600e3);
    // All-day: DATE values, DTEND exclusive (the day after the last day)
    const ymd = (d) => fmt.ymd.format(d).replace(/-/g, '');
    const dayAfter = (d) => { const x = new Date(d); x.setDate(x.getDate() + 1); return x; };
    const times = e.allDay
      ? [`DTSTART;VALUE=DATE:${ymd(e._start)}`, `DTEND;VALUE=DATE:${ymd(dayAfter(end))}`]
      : [`DTSTART:${stamp(e._start)}`, `DTEND:${stamp(end)}`];
    const ics = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//nathanashbaugh//events//EN',
      'BEGIN:VEVENT',
      `UID:${e.id}@nathanashbaugh-events`,
      `DTSTAMP:${stamp(new Date())}`,
      ...times,
      `SUMMARY:${text(e.title)}`,
      `LOCATION:${text([e.venue?.name, e.venue?.address || e.venue?.city].filter(Boolean).join(', '))}`,
      `DESCRIPTION:${text([e.description, e.price, e.url].filter(Boolean).join('\n'))}`,
      e.url ? `URL:${e.url}` : null,
      'END:VEVENT', 'END:VCALENDAR',
    ].filter(Boolean).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    a.download = `${e.title.replace(/[^\w]+/g, '-').toLowerCase()}.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---------- Events ----------
  function bindControls() {
    const radius = $('radius');
    radius.value = filters.radius;
    $('radiusOut').textContent = filters.radius;
    radius.addEventListener('input', () => {
      filters.radius = Number(radius.value);
      $('radiusOut').textContent = filters.radius;
      save(); render();
    });

    const search = $('search');
    search.value = filters.q;
    search.addEventListener('input', () => { filters.q = search.value; save(); render(); });

    const seg = $('statusFilter');
    const syncSeg = () => seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.status === filters.status));
    syncSeg();
    seg.addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      filters.status = b.dataset.status;
      syncSeg(); save(); render();
    });

    $('categoryChips').addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-cat]');
      if (!b) return;
      const id = b.dataset.cat;
      const all = config.categories.map((c) => c.id);
      if (id === '__all') filters.hiddenCategories = [];
      else if (ev.shiftKey || ev.metaKey || ev.ctrlKey) filters.hiddenCategories = all.filter((c) => c !== id); // solo
      else if (isOn(id)) filters.hiddenCategories = [...filters.hiddenCategories, id];
      else filters.hiddenCategories = filters.hiddenCategories.filter((c) => c !== id);
      save(); render();
    });

    $('monthStrip').addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-month]');
      if (b) document.getElementById(`m-${b.dataset.month}`)?.scrollIntoView({ behavior: 'smooth' });
    });

    $('list').addEventListener('click', (ev) => {
      const set = ev.target.closest('[data-set]');
      if (set) {
        const { id, set: s } = set.dataset;
        if (status[id] === s) delete status[id]; else status[id] = s;
        save(); render();
        return;
      }
      const ics = ev.target.closest('[data-ics]');
      if (ics) downloadIcs(events.find((e) => e.id === ics.dataset.ics));
    });
  }

  init();
})();
