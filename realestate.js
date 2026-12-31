/**
 * The Real Estate Cash Flow page: rent and costs of each property, by month, quarter or year.
 * index.html passes in the helpers it shares with this page. Rows come from the sheet's Real Estate tab through sheets.js.
 * One row is one item that repeats from one month until another, so a mortgage or a rent is entered once.
 */
window.RealEstate = D => {
  const { $, ic, chip, el, txt, money, val, pct, month, monthName, addM, amount, store, say, ink, per, perOf, perMonths, perList, perName } = D;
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

  let rows = [], bad = [], mem = [], state = 'stale', why = '', turn = 0, reading = null;
  let months = [], at = '', prop = '', sel = null, every = false, open = store('re-items') === 'open', selOpen = true, cur = null;
  // sel is what was picked in the diagram or the totals: {k, cat, prop}
  const view = { w: 0, open: new Set(), zoom: [] };

  const roll = D.scroller($('re-strip'), $('re-slide'));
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
    months = monthsShown();
    if (!months.includes(at)) at = today();
  }
  const props = () => [...new Set(rows.map(r => r.prop))];
  // from the first month with an item to a year from now, or later if an item starts or ends later; a mistyped year must not build hundreds of months
  function monthsShown() {
    const now = today(), used = rows.flatMap(r => [r.from, r.until]).filter(m => m && m >= addM(now, -120) && m <= addM(now, 60)).sort(), end = [addM(now, 12), used.at(-1) || ''].sort()[1], l = [];
    for (let m = [now, used[0] || now].sort()[0]; m <= end; m = addM(m, 1)) l.push(m);
    return l;
  }
  const year = () => at.slice(0, 4), yearMonths = () => Array.from({ length: 12 }, (_, i) => `${year()}-${String(i + 1).padStart(2, '0')}`);
  const period = () => perMonths(at), periodName = () => perName(at);

  function total(ms, p = prop) {
    const t = { inc: 0, lost: 0, run: 0, tax: 0, mor: 0, imp: 0 };
    for (const r of rows) if (!p || r.prop === p) t[r.k] += r.a * ms.filter(m => hits(r, m)).length;
    t.inc -= t.lost; t.out = t.run + t.tax + t.mor + t.imp; t.net = t.inc - t.out;
    for (const k in t) t[k] = cents(t[k]);
    return t;
  }

  // ---- drawing ----
  const TIP = $('tip'), hide = () => { TIP.style.display = 'none'; };
  function draw() {
    if (!D.shown()) return;
    const ready = state === 'ready', some = rows.length + bad.length > 0;
    $('re-msg').hidden = ready && some; $('re-body').hidden = !(ready && some); $('re-edit').hidden = !ready;
    if (!ready || !some) message();
    if (!ready) return;
    if (some) { filters(); chart(); tiles(); flow(); byProperty(); byMonth(); }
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
    const all = props(), pick = p => () => { prop = p; sel = null; closeForm(); draw(); $('re-props').querySelector('[aria-pressed=true]')?.focus(); };
    $('re-props').hidden = all.length < 2;
    $('re-props').replaceChildren(btn('All properties', 'building-2', pick(''), { 'aria-pressed': !prop }), ...all.map(p => btn(p, '', pick(p), { 'aria-pressed': p === prop })));
    $('re-h').textContent = 'Cash flow by ' + per(); D.stepper('re-', months, at, go);
  }

  const step = v => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= v); };
  const compact = v => (v < 0 ? '-' : '') + $('cur').value + Math.abs(v).toLocaleString('en', { notation: 'compact', maximumFractionDigits: 1 });
  // all months, quarters or years in one row that scrolls sideways; the scale beside it stays in place
  function chart() {
    const svg = $('re-chart'), axis = $('re-axis'), full = $('re-cbox').clientWidth; if (!full) return;
    const ms = perList(months), T = ms.map(m => total(perMonths(m))), now = today(), here = perOf(at), slim = full < 560, H = slim ? 240 : 290, A = slim ? 44 : 56, room = full - A;
    const hi = Math.max(0, ...T.map(t => Math.max(t.inc, t.net))), lo = Math.min(0, ...T.map(t => Math.min(-t.out, t.inc, t.net)));
    const s = step(Math.max(1, hi - lo) / 5), top = Math.max(s, Math.ceil(hi / s) * s), low = Math.floor(lo / s) * s;
    const PT = 10, PB = 26, Y = v => PT + (top - v) / (top - low) * (H - PT - PB), band = Math.max(slim ? 64 : 76, room / ms.length), W = band * ms.length, bw = per() === 'month' ? 24 : Math.min(56, Math.round(band * .4));
    svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.replaceChildren(); axis.setAttribute('width', A); axis.setAttribute('height', H); axis.replaceChildren();
    for (let i = Math.round(low / s); i <= Math.round(top / s); i++) { svg.append(el('line', { class: i ? 'rule' : 'zero', x1: 0, x2: W, y1: Y(i * s), y2: Y(i * s) })); axis.append(el('text', { class: 'ax', x: A - 8, y: Y(i * s) + 4, 'text-anchor': 'end' }, compact(cents(i * s)))); }
    const X = i => band * i + band / 2, line = el('g');
    // the end away from zero is rounded, the end on zero is square
    const bar = (x, y0, y1, fill, round) => { const a = Math.min(y0, y1), b = Math.max(y0, y1), r = Math.min(round ? 4 : 0, b - a, bw / 2), up = y1 < y0;
      return el('path', { fill, d: up ? `M${x},${b}V${a + r}Q${x},${a} ${x + r},${a}H${x + bw - r}Q${x + bw},${a} ${x + bw},${a + r}V${b}Z` : `M${x},${a}V${b - r}Q${x},${b} ${x + r},${b}H${x + bw - r}Q${x + bw},${b} ${x + bw},${b - r}V${a}Z` }); };
    ms.forEach((m, i) => {
      const t = T[i], x = X(i) - bw / 2, on = m === here, late = m > now, g = el('g', { class: 'mo' + (late ? ' later' : '') + (on ? ' on' : ''), tabindex: 0, role: 'button', 'data-m': m, 'aria-label': `${perName(m)}: income ${money(t.inc)}, costs ${money(t.out)}, net cash flow ${money(t.net)}` });
      if (on) g.setAttribute('aria-current', 'true');
      g.append(el('rect', { class: 'hit', x: band * i + 1, y: 2, width: band - 2, height: H - 4, rx: 8 }));
      const bars = el('g', { class: 'bars' });
      if (t.inc) bars.append(bar(x, Y(0), Y(t.inc), 'var(--k-inc)', true));
      const parts = COSTS.filter(c => t[c.k] > 0); let sum = 0;
      parts.forEach((c, j) => { const a = Y(-sum) + (j ? 2 : 1), b = Y(-(sum += t[c.k])); if (b - a > .4) bars.append(bar(x, a, b, c.hue, j === parts.length - 1)); });
      g.append(bars, el('text', { class: 'ax' + (on ? ' b' : ''), x: X(i), y: H - 9, 'text-anchor': 'middle' }, perName(m, true)));
      const tip = ev => {
        TIP.replaceChildren(h('b', {}, `${money(t.net)} net`), h('span', {}, perName(m) + (late ? ', expected' : perMonths(m).at(-1) > now ? ', partly expected' : '')), ...[kindOf('inc'), ...COSTS].filter(c => t[c.k]).map(c => h('span', { class: 'tl' }, h('i', { style: `background:${c.hue}` }), c.head, h('em', {}, money(c.k === 'inc' ? t.inc : -t[c.k])))));
        TIP.style.display = 'block'; const r = g.getBoundingClientRect(), px = ev.clientX ?? r.left, py = ev.clientY ?? r.top + 20;
        TIP.style.left = Math.max(8, Math.min(px + 14, innerWidth - TIP.offsetWidth - 8)) + 'px'; TIP.style.top = (py + TIP.offsetHeight + 24 > innerHeight ? Math.max(8, py - TIP.offsetHeight - 12) : py + 16) + 'px'; };
      const choose = () => { hide(); go(on ? at : months.find(x => perOf(x) === m)); svg.querySelector(`[data-m="${m}"]`)?.focus({ preventScroll: true }); };
      g.addEventListener('pointermove', e => { if (e.pointerType !== 'touch') tip(e); }); g.addEventListener('pointerleave', hide); g.addEventListener('focus', () => { if (g.matches(':focus-visible')) tip({}); }); g.addEventListener('blur', hide);
      g.addEventListener('click', choose); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } });
      svg.append(g);
    });
    line.append(el('path', { class: 'net', d: T.map((t, i) => `${i ? 'L' : 'M'}${X(i)},${Y(t.net)}`).join('') }), ...T.map((t, i) => el('circle', { class: 'dot', cx: X(i), cy: Y(t.net), r: slim ? 4 : 5 })));
    svg.append(line); roll.place(per() + here);
    $('re-again').textContent = `Select a ${per()} to see its details.`;
    $('re-later').textContent = `Paler ${per()}s are still to come.`; $('re-later').hidden = ms.at(-1) <= now;
    $('re-key').replaceChildren(...[kindOf('inc'), ...COSTS].filter(c => T.some(t => t[c.k])).map(c => h('span', {}, h('i', { style: `background:${c.hue}` }), c.head)), h('span', {}, h('i', { class: 'kn' }), 'Net cash flow'));
  }

  function tiles() {
    const t = total(period()), base = t.inc, of = v => !v ? 'None ' + (per() === 'month' ? 'this month' : 'in ' + periodName()) : !base ? 'No income' : D.asPct() ? money(v) : pct(v, base) + ' of income';
    const tile = (k, icon, hue, label, v, note, cls) => {
      const b = h('button', { type: 'button', class: cls, 'data-k': k, onclick: () => { pick(k === 'net' ? null : { k }); } }, chip(icon, hue), h('span', {}, label), h('b', {}, val(v, base)), h('small', {}, note));
      if (k !== 'net') b.style.setProperty('--t', ink(hue)); return b; };
    const inc = kindOf('inc'), all = per() === 'year', y = all ? 0 : total(yearMonths()).net, note = (D.asPct() ? money(t.net) + ', ' : '') + (all ? `${money(cents(t.net / 12))} a month on average` : `${money(y)} in all of ${year()}`);
    $('re-tiles').replaceChildren(tile('inc', inc.icon, inc.hue, 'Income', t.inc, t.lost ? `After ${money(t.lost)} lost rent` : D.asPct() ? money(t.inc) : prop || (n => `${n} ${n === 1 ? 'property' : 'properties'}`)(props().length)),
      ...COSTS.map(c => tile(c.k, c.icon, c.hue, c.head, t[c.k], of(t[c.k]))),
      tile('net', t.net < 0 ? 'triangle-alert' : 'wallet', t.net < 0 ? 'var(--bad)' : 'var(--act)', 'Net cash flow', t.net, note, t.net < 0 ? 'short' : 'left'));
    $('re-tiles').setAttribute('aria-label', 'Totals for ' + periodName());
  }

  // the same diagram as on the budget page: rent by property on the left, what it pays for on the right
  function flow() {
    const ms = period(), one = prop || props().length === 1, use = [], gross = {}, lost = {}, part = (o, k, a) => { o[k] = cents((o[k] || 0) + a); };
    for (const r of rows) {
      const a = cents(r.a * ms.filter(m => hits(r, m)).length); if (!a || (prop && r.prop !== prop)) continue;
      if (r.k === 'lost') { part(lost, r.prop, a); continue; }
      if (r.k === 'inc') part(gross, r.prop, a);
      use.push({ inc: r.k === 'inc', ded: false, who: r.prop, path: r.k === 'inc' ? [r.cat] : [kindOf(r.k).head, r.cat, ...(one ? [] : [r.prop])], a });
    }
    for (const p in lost) {
      // more lost rent than rent in a month cannot come off the rent, so the rest is drawn as a cost
      const off = Math.min(lost[p], gross[p] || 0), rest = cents(lost[p] - off);
      if (off) use.push({ inc: true, ded: true, who: p, path: ['Lost rent'], a: off });
      if (rest) use.push({ inc: false, ded: false, who: p, path: ['Lost rent', ...(one ? [] : [p])], a: rest });
    }
    // lost rent is drawn above the first property and below the last, so properties with some go there, where it crosses nothing
    const cuts = [...new Set(use.filter(u => u.ded).map(u => u.who))], place = u => u.who === cuts[0] ? 0 : cuts.length > 1 && u.who === cuts.at(-1) ? 2 : 1;
    use.sort((a, b) => place(a) - place(b));
    const headOf = n => TYPES.find(t => t.head === n), name = prop || (one ? props()[0] : 'All properties');
    $('re-wh').textContent = 'Where the money goes in ' + periodName();
    $('re-box').hidden = $('re-flows').hidden = !use.length;
    if (!use.length) $('re-look').hidden = true;
    $('re-hint').textContent = use.length ? 'Select any part of the diagram to edit what is in it.' : 'No income or costs in ' + periodName() + '.';
    if (use.length) D.diagram({ view, box: $('re-box'), look: $('re-look'), table: $('re-tb'), use, lim: one ? 2 : 3, name, short: one ? name : 'Properties', all: 'All cash flow', whole: 'cash flow', gross: ' (full rent)', balance: ['Net cash flow', 'Net'], icons: ['banknote', 'house', 'building-2'], left: 'Left over',
      cut: 'Lost rent', after: 'after lost rent', title: 'Income', total: 'Total income', heads: 'Costs', spent: 'Total costs', end: 'Net cash flow', iconOf: n => headOf(n)?.icon || 'tag', hue: n => headOf(n).hue, redraw: flow,
      pickInc: () => pick({ k: 'inc' }), pick: n => { const p = n.path.split('\u0001').slice(1); pick(n.col < 2 ? { k: 'inc', prop: p[0], cat: p[1] } : p[0] === 'Lost rent' ? { k: 'lost', prop: p[1] } : { k: headOf(p[0]).k, cat: p[1], prop: p[2] }); },
      pickCut: p => pick({ k: 'lost', prop: p }) });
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
    grid('re-pt', 'Property', all.map(([p, t]) => [btn(p, 'chevron-right', () => { prop = p; sel = null; closeForm(); draw(); $('re-props').scrollIntoView({ block: 'center' }); $('re-props').querySelector('[aria-pressed=true]')?.focus({ preventScroll: true }); }, { class: 'lnk' }), t]), total(ms, ''));
  }
  const byMonth = () => { $('re-mh').textContent = `See every month of ${year()} as a table`; grid('re-mt', 'Month', yearMonths().map(m => [short(m), total([m])]), total(yearMonths())); };

  // ---- items ----
  const when = r => r.rep === 'Once' ? monthName(r.from) : !r.from ? 'Every month' : (r.until ? '' : 'From ') + monthName(r.from) + (r.until ? ' to ' + monthName(r.until) : '');
  function pick(s) { sel = s; every = false; selOpen = true; if (!s) open = true; closeForm(); list(); $('re-edit').scrollIntoView({ block: 'start' }); $('re-et').focus({ preventScroll: true }); }
  function list() {
    const ms = period(), some = rows.length + bad.length > 0, name = sel && (sel.cat || kindOf(sel.k).head);
    const mine = r => (!prop || r.prop === prop) && (!sel || ((r.k === sel.k || (sel.k === 'inc' && !sel.cat && r.k === 'lost')) && (!sel.cat || r.cat === sel.cat) && (!sel.prop || r.prop === sel.prop)));
    const count = r => ms.filter(m => hits(r, m)).length, now = rows.filter(r => mine(r) && count(r)), use = every ? rows.filter(mine) : now, wrong = prop || sel ? [] : bad, shown = sel ? selOpen : open;
    $('re-etx').textContent = (sel ? [sel.prop || prop, sel.cat ? kindOf(sel.k).head : '', name].filter(Boolean).join(' › ') : 'All items' + (prop ? ` for ${prop}` : '')) + (every ? ' in every month' : ` in ${periodName()}`) + ` (${use.length})` + (wrong.length ? `, ${wrong.length} to check` : '');
    $('re-ex').setAttribute('aria-expanded', shown); $('re-eb').hidden = !shown || !some; $('re-et').hidden = !some;
    txt('re-add', sel ? `Add an item under ${name}` : 'Add an item');
    $('re-every').hidden = !some || (!every && rows.filter(mine).length === now.length); txt('re-every', every ? `Only ${periodName()}` : 'Show every month');
    $('re-alltypes').hidden = !sel; $('re-ren').hidden = !prop || !!sel; if (prop) $('re-rn').value = prop;
    const tr = (x, o) => D.itemRow({ tags: [], ...o, edit: () => form(x), del: () => commit([{ row: x.row, was: x.v, now: null }], 'Deleted.'), sure: EVERY[x.v[COL.rep]] ? 'Delete in all months?' : undefined });
    $('re-items').replaceChildren(...wrong.map(({ x, why }) => tr(x, { label: [x.v[COL.prop], x.v[COL.cat]].filter(Boolean).join(' › ') || 'Row ' + x.row, mon: [x.v[COL.from], x.v[COL.until]].filter(Boolean).join(' to '), amt: String(x.v[COL.amt]), why: 'Not counted: ' + why })),
      ...use.map(r => { const t = kindOf(r.k); return tr(r.x, { label: [prop ? '' : r.prop, t.name, r.cat].filter((n, i, l) => n && n !== l[i - 1]).join(' › '), mon: when(r), amt: money(r.k === 'inc' ? r.a : -r.a), sum: count(r) > 1 ? `${money(cents((r.k === 'inc' ? r.a : -r.a) * count(r)))} in ${periodName()}` : '', icon: t.icon, hue: t.hue, tags: [[r.step ? 'repeat' : 'calendar-days', r.rep], ...(r.note ? [['tag', r.note]] : [])] }); }));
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
    cur = x;
    const v = x ? x.v : [sel?.prop || prop || (props().length === 1 ? props()[0] : ''), sel ? kindOf(sel.k).name : 'Income', sel?.cat || '', '', 'Monthly', at, '', ''];
    F(0).value = v[0]; F(1).value = (TYPES.find(t => t.re.test(v[1])) || TYPES[0]).name; F(2).value = v[2]; F(3).value = v[3]; F(4).value = Object.keys(EVERY).find(k => k.toLowerCase() === String(v[4]).toLowerCase()) || 'Monthly';
    F(5).value = month(v[5]) ?? ''; F(6).value = month(v[6]) ?? ''; F(7).value = v[7];
    $('re-dp').replaceChildren(...props().map(p => new Option(p, p)));
    $('re-ft').textContent = x ? 'Edit item' : 'New item'; $('re-err').textContent = ''; $('re-since').value = ''; kind(); span();
    $('re-f').hidden = false; $('re-f').scrollIntoView({ block: 'nearest' }); (x ? F(3) : !F(0).value ? F(0) : F(2).value ? F(3) : F(1)).focus();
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
  function load(again) {
    if (state === 'loading') { draw(); return reading; }
    return reading = fetchRows(again);
  }
  async function fetchRows(again) {
    if (!D.link()) { if (state === 'stale') take({ rows: mem }); else draw(); return; }
    if (!again && state !== 'stale') return draw();
    const id = ++turn, had = state === 'ready'; if (!had) { state = 'loading'; draw(); }
    try { const d = await D.call('getEstate', D.link()); if (id === turn) take(d); }
    catch (e) { if (id !== turn) return; state = /NOTAB/.test(e.message) ? 'none' : 'error'; why = e.message; draw(); }
  }
  /** What the PDF report needs of every property, whatever is chosen on the page. Null if the sheet has no Real Estate tab. */
  async function facts() {
    if (state !== 'ready') await load(state === 'error');
    if (state === 'error') throw new Error(why);
    return state === 'ready' ? { rows, bad, months, props: props(), total, hits, when, TYPES, COSTS } : null;
  }
  async function addTab(data) {
    if (D.busy()) return; const id = turn; D.setBusy(true); say('Adding the Real Estate tab…');
    try { const d = await D.call('addEstateTab', D.link(), data); if (id !== turn) return; take(d); say('Added the Real Estate tab. ' + D.stamp()); }
    catch (e) { say('The tab was not added: ' + e.message, true); } finally { D.setBusy(false); }
  }
  /** A different sheet, file or sample was opened. */
  function reset(sample) {
    turn++; rows = []; bad = []; at = ''; roll.reset(); prop = ''; sel = null; every = false; state = 'stale'; closeForm();
    mem = sample ? SAMPLE.map((v, i) => ({ row: i + 2, v: [...v] })) : [];
  }

  const go = m => { if (!m) return; at = m; closeForm(); draw(); };
  $('re-ex').onclick = () => { if (sel) selOpen = !selOpen; else { open = !open; store('re-items', open ? 'open' : null); } list(); };
  $('re-every').onclick = () => { every = !every; if (sel) selOpen = true; else open = true; list(); };
  $('re-alltypes').onclick = () => { sel = null; open = true; closeForm(); list(); };
  $('re-add').onclick = () => form(null); $('re-cancel').onclick = closeForm; $('re-f').onsubmit = submit;
  F(COL.type).replaceChildren(...TYPES.map(t => new Option(t.name, t.name))); F(COL.type).onchange = kind;
  F(COL.rep).replaceChildren(...Object.keys(EVERY).map(t => new Option(t, t))); F(COL.rep).onchange = span; $('re-since').onchange = span;
  $('re-ren').onsubmit = async e => {
    e.preventDefault(); const to = $('re-rn').value.trim(), was = prop; if (!to || to === was) return; if (to.startsWith('=')) return say('Names cannot start with an equals sign.', true);
    const ops = [...rows.map(r => r.x), ...bad.map(b => b.x)].filter(x => x.v[0] === was).map(x => ({ row: x.row, was: x.v, now: [to, ...plain(x.v).slice(1)] }));
    if (ops.some(o => !(o.now[COL.amt] >= 0))) return say('First correct the items of this property that need checking.', true);
    if (await commit(ops, `Renamed in ${ops.length} ${ops.length === 1 ? 'row' : 'rows'}.`)) { prop = to; draw(); }
  };
  new ResizeObserver(() => { if (state === 'ready' && D.shown() && $('re-box').clientWidth && $('re-box').clientWidth !== view.w) { chart(); flow(); } }).observe($('re-box'));
  // the budget was read again, so read this again too the next time the page is opened
  return { draw, load, reset, facts, at: () => at, stale: () => { if (D.link()) state = 'stale'; } };
};
