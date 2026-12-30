/**
 * The Real Estate Cash Flow page: rent and costs of each property, month by month.
 * index.html passes in the helpers it shares with this page. Rows come from the sheet's Real Estate tab through sheets.js.
 * One row is one item that repeats from one month until another, so a mortgage or a rent is entered once.
 */
window.RealEstate = D => {
  const { $, ic, chip, el, money, val, pct, month, monthName, addM, amount, store, say, ink } = D;
  const COL = { prop: 0, type: 1, cat: 2, amt: 3, rep: 4, from: 5, until: 6, note: 7 };
  // key, name of the type in the sheet, heading, icon, colour, how the type may be written in the sheet, usual categories
  const TYPES = [
    { k: 'inc', name: 'Income', head: 'Income', icon: 'banknote', hue: 'var(--k-inc)', re: /^(inc|rent)/i, cats: ['Rent', 'Parking', 'Laundry', 'Service charges'] },
    { k: 'lost', name: 'Lost rent', head: 'Lost rent', icon: 'triangle-alert', hue: 'var(--bad)', re: /^(lost|vacan|unpaid)/i, cats: ['Vacancy', 'Unpaid rent', 'Rent discount'] },
    { k: 'run', name: 'Running cost', head: 'Running costs', icon: 'wrench', hue: 'var(--c0)', re: /^(run|operat|cost|exp)/i, cats: ['Insurance', 'Repairs', 'Property management', 'Building fees', 'Utilities', 'Cleaning', 'Advertising', 'Accounting'] },
    { k: 'tax', name: 'Tax', head: 'Taxes', icon: 'landmark', hue: 'var(--c3)', re: /^tax/i, cats: ['Property tax', 'Income tax on rent'] },
    { k: 'mor', name: 'Mortgage', head: 'Mortgage', icon: 'house', hue: 'var(--k-sav)', re: /^(mort|loan|financ)/i, cats: ['Mortgage payment', 'Extra repayment'] },
    { k: 'imp', name: 'Improvement', head: 'Improvements', icon: 'hammer', hue: 'var(--c4)', re: /^(improv|renov|capital)/i, cats: ['Renovation', 'Roof', 'Heating', 'Kitchen', 'Appliances'] }
  ];
  const COSTS = TYPES.slice(2), kindOf = k => TYPES.find(t => t.k === k);
  const EVERY = { Monthly: 1, Quarterly: 3, Yearly: 12, Once: 0 };
  const SAMPLE = [
    ['Maple Street house', 'Income', 'Rent', 2100, 'Monthly', '2025-07', '2026-06', ''],
    ['Maple Street house', 'Income', 'Rent', 2200, 'Monthly', '2026-07', '', 'New lease'],
    ['Maple Street house', 'Mortgage', 'Mortgage payment', 1180, 'Monthly', '2025-07', '', ''],
    ['Maple Street house', 'Running cost', 'Insurance', 110, 'Monthly', '2025-07', '', ''],
    ['Maple Street house', 'Running cost', 'Property management', 170, 'Monthly', '2025-07', '', ''],
    ['Maple Street house', 'Running cost', 'Repairs', 640, 'Once', '2026-03', '', 'Water heater'],
    ['Maple Street house', 'Tax', 'Property tax', 780, 'Quarterly', '2025-09', '', ''],
    ['Maple Street house', 'Improvement', 'Roof', 5200, 'Once', '2026-09', '', ''],
    ['Lakeview flat', 'Income', 'Rent', 1450, 'Monthly', '2025-07', '', ''],
    ['Lakeview flat', 'Income', 'Parking', 90, 'Monthly', '2025-07', '', ''],
    ['Lakeview flat', 'Lost rent', 'Vacancy', 1450, 'Once', '2026-05', '', 'Between tenants'],
    ['Lakeview flat', 'Mortgage', 'Mortgage payment', 820, 'Monthly', '2025-07', '', ''],
    ['Lakeview flat', 'Running cost', 'Building fees', 260, 'Monthly', '2025-07', '', ''],
    ['Lakeview flat', 'Running cost', 'Insurance', 420, 'Yearly', '2025-10', '', ''],
    ['Lakeview flat', 'Tax', 'Property tax', 1250, 'Yearly', '2025-11', '', ''],
    ['Garden studio', 'Income', 'Rent', 880, 'Monthly', '2026-02', '', ''],
    ['Garden studio', 'Mortgage', 'Mortgage payment', 560, 'Monthly', '2026-01', '', ''],
    ['Garden studio', 'Running cost', 'Building fees', 120, 'Monthly', '2026-01', '', ''],
    ['Garden studio', 'Running cost', 'Repairs', 180, 'Once', '2026-10', '', ''],
    ['Garden studio', 'Tax', 'Property tax', 690, 'Yearly', '2026-11', '', '']
  ];

  let rows = [], bad = [], mem = [], state = 'stale', why = '', turn = 0;
  let year = 0, mon = null, prop = '', type = '', every = false, open = store('re-items') === 'open', cur = null, width = 0;

  const h = (t, a = {}, ...kids) => { const e = document.createElement(t); for (const k in a) if (k === 'class') e.className = a[k]; else if (k.startsWith('on')) e[k] = a[k]; else if (a[k] != null && a[k] !== false) e.setAttribute(k, a[k]); e.append(...kids.filter(x => x != null)); return e; };
  const btn = (label, icon, onclick, a = {}) => h('button', { type: 'button', onclick, ...a }, icon ? ic(icon) : null, label);
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const short = m => new Date(+m.slice(0, 4), +m.slice(5) - 1, 1).toLocaleDateString(undefined, { month: 'short' });
  const apart = (a, b) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5) - +a.slice(5));
  // an amount typed in the sheet as text, such as 1,200, is saved back as a number
  const plain = v => v.map((x, i) => i === COL.amt ? amount(x) : x);
  const cents = x => Math.round(x * 100) / 100;

  /** Does the item fall in this month? */
  const hits = (r, m) => (!r.from || r.from <= m) && (!r.until || m <= r.until) && (r.step === 0 ? r.from === m : r.step === 1 || apart(r.from, m) % r.step === 0);

  function read(data) {
    rows = []; bad = [];
    for (const x of data) {
      const v = x.v, t = TYPES.find(t => t.re.test(v[COL.type])), a = amount(v[COL.amt]), from = month(v[COL.from]), until = month(v[COL.until]);
      const rep = Object.keys(EVERY).find(k => k.toLowerCase() === String(v[COL.rep]).toLowerCase());
      const no = !v[COL.prop] ? 'Property is blank' : !t ? 'Type is not one of ' + TYPES.map(t => t.name).join(', ') : !(a >= 0) ? 'Amount is missing or not a positive number' :
        !rep ? 'Repeats is not Monthly, Quarterly, Yearly or Once' : from === null || until === null ? 'From or Until is not a readable month' :
        !from && rep !== 'Monthly' ? 'From needs a month' : from && until && until < from ? 'Until is before From' : '';
      if (no) bad.push({ x, why: no });
      else rows.push({ x, prop: v[COL.prop], k: t.k, cat: v[COL.cat] || t.name, a, rep, step: EVERY[rep], from, until: rep === 'Once' ? '' : until, note: v[COL.note] });
    }
    if (prop && !rows.some(r => r.prop === prop)) prop = '';
    const ys = years();
    if (!ys.includes(year)) { const y = +today().slice(0, 4); year = ys.includes(y) ? y : ys.at(-1); }
    if (mon === null) mon = year === +today().slice(0, 4) ? today().slice(5) : '';
  }
  const props = () => [...new Set(rows.map(r => r.prop))];
  // years with data, this year and the next; a mistyped year must not build hundreds of them
  function years() {
    const now = +today().slice(0, 4), at = rows.flatMap(r => [r.from, r.until]).filter(Boolean).map(m => +m.slice(0, 4)).filter(y => y > now - 60 && y < now + 60);
    const a = Math.min(now, ...at), b = Math.max(now + 1, ...at);
    return Array.from({ length: b - a + 1 }, (_, i) => a + i);
  }
  const yearMonths = () => Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  const period = () => mon ? [`${year}-${mon}`] : yearMonths();
  const periodName = () => mon ? monthName(`${year}-${mon}`) : String(year);

  function total(ms, p = prop) {
    const t = { inc: 0, lost: 0, run: 0, tax: 0, mor: 0, imp: 0 };
    for (const r of rows) if (!p || r.prop === p) t[r.k] += r.a * ms.filter(m => hits(r, m)).length;
    t.inc -= t.lost; t.out = t.run + t.tax + t.mor + t.imp; t.net = t.inc - t.out;
    for (const k in t) t[k] = cents(t[k]);
    return t;
  }

  // ---- drawing ----
  const TIP = $('tip');
  const hide = () => { TIP.style.display = 'none'; };
  function draw() {
    if (!D.shown()) return;
    const ready = state === 'ready', some = rows.length + bad.length > 0;
    $('re-msg').hidden = ready && some; $('re-body').hidden = !(ready && some); $('re-edit').hidden = !ready;
    if (!ready || !some) message();
    if (!ready) return;
    if (some) { filters(); chart(); tiles(); byProperty(); byMonth(); }
    list();
  }

  function message() {
    const box = $('re-msg'), put = (t, p, ...b) => box.replaceChildren(h('h2', {}, t), h('p', { class: 'soft' }, p), ...(b.length ? [h('div', { class: 'row' }, ...b)] : []));
    const sampleBtn = () => btn('Show sample properties', 'flask-conical', () => { mem = SAMPLE.map((v, i) => ({ row: i + 2, v: [...v] })); take({ rows: mem }); });
    if (state === 'loading' || state === 'stale') return put('Real estate', 'Reading your properties…');
    if (state === 'error') return put('Your properties could not be read', why, btn('Try again', 'refresh-cw', () => load(true), { class: 'main' }));
    if (state === 'none') return put('Set up real estate in your sheet', 'Properties are kept in their own tab, named Real Estate, in the same Google Sheet as your budget. Your other tabs stay as they are.',
      btn('Add an empty Real Estate tab', 'plus', () => addTab([]), { class: 'main' }), btn('Add it with sample properties', 'flask-conical', () => addTab(SAMPLE)));
    put('No properties yet', 'Start with the rent of one property, then add its mortgage, running costs and taxes.', ...(D.link() ? [] : [sampleBtn()]));
  }

  function filters() {
    const all = props(), pick = p => () => { prop = p; closeForm(); draw(); $('re-props').querySelector('[aria-pressed=true]')?.focus(); };
    $('re-props').hidden = all.length < 2;
    $('re-props').replaceChildren(btn('All properties', 'building-2', pick(''), { 'aria-pressed': !prop }), ...all.map(p => btn(p, '', pick(p), { 'aria-pressed': p === prop })));
    const ys = years();
    $('re-year').replaceChildren(...ys.map(y => new Option(y, y, false, y === year)));
    $('re-month').replaceChildren(new Option('Whole year', ''), ...yearMonths().map(m => new Option(new Date(+m.slice(0, 4), +m.slice(5) - 1, 1).toLocaleDateString(undefined, { month: 'long' }), m.slice(5), false, m.slice(5) === mon)));
    $('re-prev').disabled = year <= ys[0]; $('re-next').disabled = year >= ys.at(-1);
  }

  const step = v => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= v); };
  const compact = v => (v < 0 ? '-' : '') + $('cur').value + Math.abs(v).toLocaleString('en', { notation: 'compact', maximumFractionDigits: 1 });
  function chart() {
    const svg = $('re-svg'), W = width = $('re-box').clientWidth; if (!W) return;
    const ms = yearMonths(), T = ms.map(m => total([m])), now = today(), slim = W < 560, H = slim ? 240 : 290;
    const hi = Math.max(0, ...T.map(t => Math.max(t.inc, t.net))), lo = Math.min(0, ...T.map(t => Math.min(-t.out, t.inc, t.net)));
    const s = step(Math.max(1, hi - lo) / 5), top = Math.max(s, Math.ceil(hi / s) * s), low = Math.floor(lo / s) * s;
    const L = slim ? 44 : 60, PT = 10, PB = 26, Y = v => PT + (top - v) / (top - low) * (H - PT - PB), band = (W - L) / 12, bw = Math.min(24, Math.round(band * .5));
    svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.replaceChildren();
    for (let i = Math.round(low / s); i <= Math.round(top / s); i++) svg.append(el('line', { class: i ? 'rule' : 'zero', x1: L, x2: W, y1: Y(i * s), y2: Y(i * s) }), el('text', { class: 'ax', x: L - 8, y: Y(i * s) + 4, 'text-anchor': 'end' }, compact(cents(i * s))));
    const X = i => L + band * i + band / 2, line = el('g');
    // the end away from zero is rounded, the end on zero is square
    const bar = (x, y0, y1, fill, round) => { const a = Math.min(y0, y1), b = Math.max(y0, y1), r = Math.min(round ? 4 : 0, b - a, bw / 2), up = y1 < y0;
      return el('path', { fill, d: up ? `M${x},${b}V${a + r}Q${x},${a} ${x + r},${a}H${x + bw - r}Q${x + bw},${a} ${x + bw},${a + r}V${b}Z` : `M${x},${a}V${b - r}Q${x},${b} ${x + r},${b}H${x + bw - r}Q${x + bw},${b} ${x + bw},${b - r}V${a}Z` }); };
    ms.forEach((m, i) => {
      const t = T[i], x = X(i) - bw / 2, on = m.slice(5) === mon, g = el('g', { class: 'mo' + (m > now ? ' later' : ''), tabindex: 0, role: 'button', 'aria-pressed': on, 'data-m': m, 'aria-label': `${monthName(m)}: income ${money(t.inc)}, costs ${money(t.out)}, net cash flow ${money(t.net)}` });
      g.append(el('rect', { class: 'hit', x: L + band * i + 1, y: 2, width: band - 2, height: H - 4, rx: 8 }));
      const bars = el('g', { class: 'bars' });
      if (t.inc) bars.append(bar(x, Y(0), Y(t.inc), 'var(--k-inc)', true));
      const parts = COSTS.filter(c => t[c.k] > 0); let at = 0;
      parts.forEach((c, j) => { const a = Y(-at) + (j ? 2 : 1), b = Y(-(at += t[c.k])); if (b - a > .4) bars.append(bar(x, a, b, c.hue, j === parts.length - 1)); });
      g.append(bars, el('text', { class: 'ax' + (on ? ' b' : ''), x: X(i), y: H - 9, 'text-anchor': 'middle' }, slim ? short(m).slice(0, 1) : short(m)));
      const tip = ev => {
        TIP.replaceChildren(h('b', {}, `${money(t.net)} net`), h('span', {}, monthName(m) + (m > now ? ', expected' : '')), ...[kindOf('inc'), ...COSTS].filter(c => t[c.k]).map(c => h('span', { class: 'tl' }, h('i', { style: `background:${c.hue}` }), c.head, h('em', {}, money(c.k === 'inc' ? t.inc : -t[c.k])))));
        TIP.style.display = 'block'; const r = g.getBoundingClientRect(), px = ev.clientX ?? r.left, py = ev.clientY ?? r.top + 20;
        TIP.style.left = Math.max(8, Math.min(px + 14, innerWidth - TIP.offsetWidth - 8)) + 'px'; TIP.style.top = (py + TIP.offsetHeight + 24 > innerHeight ? Math.max(8, py - TIP.offsetHeight - 12) : py + 16) + 'px'; };
      const go = () => { mon = on ? '' : m.slice(5); hide(); closeForm(); draw(); svg.querySelector(`[data-m="${m}"]`)?.focus({ preventScroll: true }); };
      g.addEventListener('pointermove', e => { if (e.pointerType !== 'touch') tip(e); }); g.addEventListener('pointerleave', hide); g.addEventListener('focus', () => { if (g.matches(':focus-visible')) tip({}); }); g.addEventListener('blur', hide);
      g.addEventListener('click', go); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      svg.append(g);
    });
    line.append(el('path', { class: 'net', d: T.map((t, i) => `${i ? 'L' : 'M'}${X(i)},${Y(t.net)}`).join('') }), ...T.map((t, i) => el('circle', { class: 'dot', cx: X(i), cy: Y(t.net), r: slim ? 4 : 5 })));
    svg.append(line);
    $('re-later').hidden = ms.at(-1) <= now;
    $('re-key').replaceChildren(...[kindOf('inc'), ...COSTS].filter(c => T.some(t => t[c.k])).map(c => h('span', {}, h('i', { style: `background:${c.hue}` }), c.head)), h('span', {}, h('i', { class: 'kn' }), 'Net cash flow'));
  }

  function tiles() {
    const t = total(period()), base = t.inc, of = v => !v ? 'None ' + (mon ? 'this month' : 'in ' + year) : !base ? 'No income' : D.asPct() ? money(v) : pct(v, base) + ' of income';
    const tile = (k, icon, hue, label, v, note, cls) => {
      const b = h('button', { type: 'button', class: cls, 'data-k': k, onclick: () => { type = k === 'net' ? '' : k; every = false; open = true; closeForm(); list(); show(); } }, chip(icon, hue), h('span', {}, label), h('b', {}, val(v, base)), h('small', {}, note));
      if (k !== 'net') b.style.setProperty('--t', ink(hue)); return b; };
    const inc = kindOf('inc'), y = mon ? total(yearMonths()).net : 0, note = (D.asPct() ? money(t.net) + ', ' : '') + (mon ? `${money(y)} in all of ${year}` : `${money(cents(t.net / 12))} a month on average`);
    $('re-tiles').replaceChildren(tile('inc', inc.icon, inc.hue, 'Income', t.inc, t.lost ? `After ${money(t.lost)} lost rent` : D.asPct() ? money(t.inc) : prop || (n => `${n} ${n === 1 ? 'property' : 'properties'}`)(props().length)),
      ...COSTS.map(c => tile(c.k, c.icon, c.hue, c.head, t[c.k], of(t[c.k]))),
      tile('net', t.net < 0 ? 'triangle-alert' : 'wallet', t.net < 0 ? 'var(--bad)' : 'var(--act)', 'Net cash flow', t.net, note, t.net < 0 ? 'short' : 'left'));
    $('re-tiles').setAttribute('aria-label', 'Totals for ' + periodName());
  }

  // one row for each property or month; on a narrow screen each row becomes a small block
  function grid(id, first, data, foot) {
    const cols = [kindOf('inc'), ...COSTS], line = (name, t, cls) => h('tr', { class: cls }, h('td', {}, name),
      ...cols.map(c => h('td', { class: 'a' + (t[c.k] ? '' : ' z'), 'data-l': c.head }, t[c.k] ? val(t[c.k], t.inc) : '–')), h('td', { class: 'a net' + (t.net < 0 ? ' neg' : ''), 'data-l': 'Net' }, val(t.net, t.inc)));
    $(id).replaceChildren(h('thead', {}, h('tr', {}, h('th', {}, first), ...cols.map(c => h('th', { class: 'a' }, c.head)), h('th', { class: 'a' }, 'Net'))),
      h('tbody', {}, ...data.map(([n, t]) => line(n, t)), ...(foot ? [line('Total', foot, 'sum')] : [])));
  }
  function byProperty() {
    const ms = period(), all = props().map(p => [p, total(ms, p)]);
    $('re-ph').textContent = 'By property in ' + periodName(); $('re-pbox').hidden = !!prop || all.length < 2;
    grid('re-pt', 'Property', all.map(([p, t]) => [btn(p, 'chevron-right', () => { prop = p; closeForm(); draw(); $('re-props').scrollIntoView({ block: 'center' }); $('re-props').querySelector('[aria-pressed=true]')?.focus({ preventScroll: true }); }, { class: 'lnk' }), t]), total(ms, ''));
  }
  const byMonth = () => { $('re-mh').textContent = `See every month of ${year} as a table`; grid('re-mt', 'Month', yearMonths().map(m => [short(m), total([m])]), total(yearMonths())); };

  // ---- items ----
  const when = r => r.rep === 'Once' ? monthName(r.from) : r.rep + (r.from ? ', from ' + monthName(r.from) : '') + (r.until ? ' until ' + monthName(r.until) : '');
  const show = () => { $('re-edit').scrollIntoView({ block: 'start' }); $('re-et').focus({ preventScroll: true }); };
  function list() {
    const ms = period(), mine = r => (!prop || r.prop === prop) && (!type || r.k === type || (type === 'inc' && r.k === 'lost')), some = rows.length + bad.length > 0;
    const now = rows.filter(r => mine(r) && ms.some(m => hits(r, m))), use = every ? rows.filter(mine) : now, wrong = prop || type ? [] : bad;
    $('re-etx').textContent = (type ? kindOf(type).head : 'All items') + (prop ? ` for ${prop}` : '') + (every ? ', every month' : ` in ${periodName()}`) + ` (${use.length})` + (wrong.length ? `, ${wrong.length} to check` : '');
    $('re-ex').setAttribute('aria-expanded', open); $('re-eb').hidden = !open || !some; $('re-et').hidden = !some;
    $('re-every').hidden = !some || (!every && rows.filter(mine).length === now.length); $('re-every').textContent = every ? `Only ${periodName()}` : 'Show items from every month';
    $('re-alltypes').hidden = !type; $('re-ren').hidden = !prop; if (prop) $('re-rn').value = prop;
    const tr = (x, title, sub, amt, icon, hue, problem) => {
      const act = (t, i, f) => btn(t, i, f, { 'aria-label': `${t} ${title}` }), del = act('Delete', 'trash-2', () => {
        if (del.dataset.sure) return commit([{ row: x.row, was: x.v, now: null }], 'Deleted.');
        del.dataset.sure = 1; del.replaceChildren(ic('trash-2'), EVERY[x.v[COL.rep]] ? 'Delete in all months?' : 'Delete for good?'); });
      del.onblur = () => { delete del.dataset.sure; del.replaceChildren(ic('trash-2'), 'Delete'); };
      const edit = act('Edit', 'pencil', () => form(x)); edit.disabled = del.disabled = D.busy();
      return h('li', {}, chip(icon, hue), h('div', { class: 'nm' }, h('span', {}, title), h('small', { class: problem ? 'prob' : '' }, sub)), h('b', {}, amt), h('div', { class: 'row' }, edit, del)); };
    $('re-items').replaceChildren(...wrong.map(({ x, why }) => tr(x, [x.v[COL.prop], x.v[COL.cat]].filter(Boolean).join(' › ') || 'Row ' + x.row, 'Not counted: ' + why, String(x.v[COL.amt]), 'triangle-alert', 'var(--bad)', true)),
      ...use.map(r => { const t = kindOf(r.k); return tr(r.x, (prop ? '' : r.prop + ' › ') + r.cat, [when(r), r.note].filter(Boolean).join(' · '), money(r.k === 'inc' ? r.a : -r.a), t.icon, t.hue); }));
    $('re-none').hidden = use.length + wrong.length > 0;
  }

  const F = i => $('re-i' + i), once = () => F(COL.rep).value === 'Once';
  function kind() {
    const t = TYPES.find(t => t.name === F(COL.type).value);
    $('re-dc').replaceChildren(...[...new Set([...rows.filter(r => r.k === t.k).map(r => r.cat), ...t.cats])].map(c => new Option(c, c)));
    F(COL.cat).placeholder = 'Such as ' + t.cats[0];
  }
  // a changed rent or rate usually starts in some month, so an edit can keep the months before it as they were
  function span() {
    const r = cur && rows.find(r => r.x.row === cur.row), can = r && r.step && !once(), was = $('re-since').value;
    $('re-ls').hidden = !can;
    if (can) { const o = []; for (let m = r.from ? addM(r.from, r.step) : addM(today(), -24), n = 0; m <= addM(today(), 24) && n < 600; m = addM(m, r.step), n++) if (hits(r, m) && m >= addM(today(), -36)) o.push(m);
      $('re-since').replaceChildren(new Option('All its months', ''), ...o.map(m => new Option('Only from ' + monthName(m) + ' on', m))); if (o.includes(was)) $('re-since').value = was; }
    else $('re-since').replaceChildren(new Option('', ''));
    $('re-lf').hidden = !!$('re-since').value; $('re-lu').hidden = once(); $('re-fl').textContent = once() ? 'Month' : F(COL.rep).value === 'Monthly' ? 'From' : 'First month';
  }
  function form(x) {
    cur = x; const at = mon ? `${year}-${mon}` : today();
    const v = x ? x.v : [prop || (props().length === 1 ? props()[0] : ''), type ? kindOf(type).name : 'Income', '', '', 'Monthly', at, '', ''];
    F(0).value = v[0]; F(1).value = (TYPES.find(t => t.re.test(v[1])) || TYPES[0]).name; F(2).value = v[2]; F(3).value = v[3]; F(4).value = Object.keys(EVERY).find(k => k.toLowerCase() === String(v[4]).toLowerCase()) || 'Monthly';
    F(5).value = month(v[5]) ?? ''; F(6).value = month(v[6]) ?? ''; F(7).value = v[7];
    $('re-dp').replaceChildren(...props().map(p => new Option(p, p)));
    $('re-ft').textContent = x ? 'Edit item' : 'New item'; $('re-err').textContent = ''; $('re-since').value = ''; kind(); span();
    $('re-f').hidden = false; $('re-f').scrollIntoView({ block: 'nearest' }); (x ? F(3) : F(0).value ? F(1) : F(0)).focus();
  }
  function closeForm() { $('re-f').hidden = true; cur = null; }

  function submit(e) {
    e.preventDefault(); const err = t => { $('re-err').textContent = t; }, v = Array.from({ length: 8 }, (_, i) => F(i).value.trim()), since = $('re-since').value;
    if (!v[0]) return err('Enter the property.'); if (!v[2]) return err('Enter a category, such as ' + F(2).placeholder.slice(8) + '.');
    if ([0, 2, 7].some(i => v[i].startsWith('='))) return err('Names cannot start with an equals sign.');
    v[3] = amount(v[3]); if (!(v[3] > 0)) return err('Enter an amount above zero.');
    v[5] = month(v[5]); v[6] = month(v[6]); if (v[5] === null || v[6] === null) return err('Write months like 2027-01.');
    if (since) v[5] = since; if (once()) v[6] = '';
    if (!v[5] && v[4] !== 'Monthly') return err(once() ? 'Choose the month.' : 'Choose the first month.');
    if (v[5] && v[6] && v[6] < v[5]) return err('Until is before the first month.');
    const old = cur && plain(cur.v); if (since) old[COL.until] = addM(since, -1);
    commit(since ? [{ row: cur.row, was: cur.v, now: old }, { row: 0, was: null, now: v }] : [{ row: cur ? cur.row : 0, was: cur && cur.v, now: v }], D.link() ? 'Saved.' : 'Updated.');
  }

  // ---- reading and saving ----
  const take = d => { read(d.rows); state = 'ready'; draw(); };
  function keepLocal(ops) {
    for (const o of ops) if (o.now) { if (o.row) mem = mem.map(x => x.row === o.row ? { row: x.row, v: o.now } : x); else mem.push({ row: Math.max(1, ...mem.map(x => x.row)) + 1, v: o.now }); }
    mem = mem.filter(x => !ops.some(o => !o.now && o.row === x.row));
    return { rows: mem };
  }
  async function commit(ops, done) {
    if (D.busy()) return; const id = turn; D.setBusy(true); say('Saving…'); $('re-err').textContent = '';
    try { const d = D.link() ? await D.call('saveEstate', D.link(), ops) : keepLocal(ops); if (id !== turn) return; closeForm(); D.setBusy(false); take(d); say(done + ' ' + D.stamp()); return true; }
    catch (e) {
      const stale = /CHANGED/.test(e.message), t = stale ? 'Someone changed that row in the sheet, so nothing was saved. The latest rows are loaded now. Please make your change again.' : 'Not saved: ' + e.message;
      if (stale) { closeForm(); try { take(await D.call('getEstate', D.link())); } catch { /* the message below already asks to try again */ } }
      say(t, true); $('re-err').textContent = t;
    } finally { D.setBusy(false); }
  }
  /** Reads the tab when the page is opened for the first time, or again when asked. */
  async function load(again) {
    if (!D.link()) { if (state === 'stale') take({ rows: mem }); return; }
    if (state === 'loading' || (!again && state !== 'stale')) return draw();
    const id = ++turn, had = state === 'ready'; if (!had) { state = 'loading'; draw(); }
    try { const d = await D.call('getEstate', D.link()); if (id === turn) take(d); }
    catch (e) { if (id !== turn) return; state = /NOTAB/.test(e.message) ? 'none' : 'error'; why = e.message; draw(); }
  }
  async function addTab(data) {
    if (D.busy()) return; const id = turn; D.setBusy(true); say('Adding the Real Estate tab…');
    try { const d = await D.call('addEstateTab', D.link(), data); if (id !== turn) return; take(d); say('Added the Real Estate tab. ' + D.stamp()); }
    catch (e) { say('The tab was not added: ' + e.message, true); } finally { D.setBusy(false); }
  }
  /** A different sheet, file or sample was opened. */
  function reset(sample) {
    turn++; rows = []; bad = []; year = 0; mon = null; prop = type = ''; every = false; state = 'stale'; closeForm();
    mem = sample ? SAMPLE.map((v, i) => ({ row: i + 2, v: [...v] })) : [];
  }

  $('re-year').onchange = () => { year = +$('re-year').value; closeForm(); draw(); };
  $('re-prev').onclick = () => { year--; closeForm(); draw(); }; $('re-next').onclick = () => { year++; closeForm(); draw(); };
  $('re-month').onchange = () => { mon = $('re-month').value; closeForm(); draw(); };
  $('re-ex').onclick = () => { open = !open; store('re-items', open ? 'open' : null); list(); };
  $('re-every').onclick = () => { every = !every; open = true; list(); };
  $('re-alltypes').onclick = () => { type = ''; open = true; closeForm(); list(); };
  $('re-add').onclick = () => form(null); $('re-cancel').onclick = closeForm; $('re-f').onsubmit = submit;
  F(COL.type).replaceChildren(...TYPES.map(t => new Option(t.name, t.name))); F(COL.type).onchange = kind;
  F(COL.rep).replaceChildren(...Object.keys(EVERY).map(t => new Option(t, t))); F(COL.rep).onchange = span; $('re-since').onchange = span;
  $('re-ren').onsubmit = async e => {
    e.preventDefault(); const to = $('re-rn').value.trim(), was = prop; if (!to || to === was) return; if (to.startsWith('=')) return say('Names cannot start with an equals sign.', true);
    const ops = [...rows.map(r => r.x), ...bad.map(b => b.x)].filter(x => x.v[0] === was).map(x => ({ row: x.row, was: x.v, now: [to, ...plain(x.v).slice(1)] }));
    if (ops.some(o => !(o.now[COL.amt] >= 0))) return say('First correct the items of this property that need checking.', true);
    if (await commit(ops, `Renamed in ${ops.length} ${ops.length === 1 ? 'row' : 'rows'}.`)) { prop = to; draw(); }
  };
  new ResizeObserver(() => { if (state === 'ready' && $('re-box').clientWidth && $('re-box').clientWidth !== width) chart(); }).observe($('re-box'));
  // the budget was read again, so read this again too the next time the page is opened
  return { draw, load, reset, stale: () => { if (D.link()) state = 'stale'; } };
};
