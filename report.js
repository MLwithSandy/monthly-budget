/**
 * The PDF report: A4 landscape, made in the browser from what the dashboard has already read. Nothing is sent anywhere.
 * index.html passes in the helpers and figures of the budget page, realestate.js those of its page. The PDF is drawn as text and shapes, not
 * as a picture of the screen, so it prints sharply and its text can be searched. lib/ has the PDF writer and the font, read on first use.
 */
window.Report = D => {
  const { money, pct, monthName, addM } = D;
  const W = 297, H = 210, L = 16, R = W - 16, TOP = 43, BOTTOM = 187, SIDE = 66, MAIN = R - L - SIDE - 9;
  const round = v => Math.round(v), cents = v => Math.round(v * 100) / 100, sum = (l, f = x => x) => cents(l.reduce((t, x) => t + f(x), 0));
  const share = (v, t) => t > 0 ? pct(v, t) : '–', whole = (v, t) => { const p = v / t * 100; return p > 0 && p < 1 ? 'under 1%' : Math.round(p) + '%'; };
  const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
  const clip = (s, n = 34) => s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
  const cap = s => s[0].toUpperCase() + s.slice(1);

  // ---- drawing on the page ----
  /** Colours come from the page's own light palette, whatever the reader's screen shows. */
  function palette() {
    const e = document.createElement('i'), c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), known = {};
    e.style.cssText = 'color-scheme:light;display:none'; document.body.append(e);
    const get = k => known[k] ??= (() => { e.style.color = k; c.clearRect(0, 0, 1, 1); c.fillStyle = getComputedStyle(e).color; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); })();
    return { get, done: () => e.remove() };
  }
  const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); no(Error('A part of the report maker did not load. Check your connection and try again.')); }; document.head.append(s); });
  async function parts() {
    if (!window.jspdf) await script('lib/jspdf.umd.min.js?v=4.2.1');
    if (!window.REPORT_FONT) await script('lib/report-font.js?v=1');
  }

  function canvas(title) {
    const doc = new jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true, putOnlyUsedFonts: true }), pal = palette(), F = window.REPORT_FONT;
    for (const s of ['normal', 'bold']) { doc.addFileToVFS(`DMSans-${s}.ttf`, F[s]); doc.addFont(`DMSans-${s}.ttf`, 'DM Sans', s); }
    doc.setLanguage('en'); doc.setProperties({ title, creator: 'monthly-budget dashboard' }); doc.setFont('DM Sans', 'normal');
    const col = k => Array.isArray(k) ? k : pal.get(k), tint = (k, t) => col(k).map(v => Math.round(255 - (255 - v) * t));
    const PT = 25.4 / 72, covered = new Map(), has = ch => { if (!covered.has(ch)) { const n = ch.codePointAt(0); covered.set(ch, F.covers.some(([a, b]) => n >= a && n <= b)); } return covered.get(ch); };
    const plain = s => String(s ?? '').normalize('NFC').replace(/[\u2009\u202f\u2007]/g, '\u00a0').replace(/[\u2010\u2011]/g, '-').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\ufeff]/g, ' '), odd = s => [...s].some(ch => !has(ch));
    // letters that the embedded font lacks, such as Devanagari or emoji, are drawn with the fonts of the device
    const cx = document.createElement('canvas').getContext('2d'), own = (size, bold) => `${bold ? 600 : 400} ${size}px "DM Sans",system-ui,sans-serif`;
    const runs = s => { const l = []; for (const w of s.split(/(?<= )/)) { const o = odd(w); if (l.length && l.at(-1).o === o) l.at(-1).s += w; else l.push({ s: w, o }); } return l; };
    const width = (s, size, bold) => { s = plain(s); if (odd(s)) { const l = runs(s); if (l.length > 1) return l.reduce((t, r) => t + width(r.s, size, bold), 0); cx.font = own(100, bold); return cx.measureText(s).width / 100 * size * PT; } doc.setFont('DM Sans', bold ? 'bold' : 'normal'); return doc.getStringUnitWidth(s) * size * PT; };
    const fit = (s, w, size, bold) => { s = plain(s); if (width(s, size, bold) <= w) return s; const c = [...s]; while (c.length > 1 && width(c.join('').trimEnd() + '…', size, bold) > w) c.pop(); return c.join('').trimEnd() + '…'; };
    const wrap = (s, w, size, bold) => { const out = []; let line = '';
      for (let word of plain(s).split(' ')) { const t = line ? line + ' ' + word : word; if (width(t, size, bold) <= w) { line = t; continue; } if (line) out.push(line);
        while (width(word, size, bold) > w && [...word].length > 1) { const c = [...word]; let n = c.length; while (n > 1 && width(c.slice(0, n).join(''), size, bold) > w) n--; out.push(c.slice(0, n).join('')); word = c.slice(n).join(''); } line = word; }
      if (line) out.push(line); return out; };
    /** y is the baseline. o: size in points, bold, color, align, max (cuts the text to this width) */
    const text = (s, x, y, o = {}) => { const { size = 9.5, bold = false, color = 'var(--ink)', align = 'left', max } = o; s = max ? fit(s, max, size, bold) : plain(s); if (!s) return 0; const w = width(s, size, bold), x0 = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
      if (odd(s)) { const l = runs(s); if (l.length > 1) { let X = x0; for (const r of l) X += text(r.s, X, y, { size, bold, color }); return w; } const k = 6, px = size * k, c = document.createElement('canvas'), g = c.getContext('2d'); g.font = own(px, bold); c.width = Math.ceil(g.measureText(s).width) + 2; c.height = Math.ceil(px * 1.5); g.font = own(px, bold); g.fillStyle = `rgb(${col(color)})`; g.fillText(s, 0, px * 1.1); doc.addImage(c, 'PNG', x0, y - px * 1.1 / k * PT, c.width / k * PT, c.height / k * PT, undefined, 'FAST'); return w; }
      doc.setFont('DM Sans', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...col(color)); doc.text(s, x0, y); return w; };
    /** Text over several lines from the first baseline y; returns the baseline that would follow. */
    const para = (s, x, y, w, o = {}) => { const { size = 9.5, bold = false, lead = 1.42 } = o; for (const l of wrap(s, w, size, bold)) { text(l, x, y, o); y += size * PT * lead; } return y; };
    const rect = (x, y, w, h, k, r = 0) => { if (w <= 0 || h <= 0) return; doc.setFillColor(...col(k)); r = Math.min(r, w / 2, h / 2); r ? doc.roundedRect(x, y, w, h, r, r, 'F') : doc.rect(x, y, w, h, 'F'); };
    const line = (x1, y1, x2, y2, k = 'var(--line)', w = .2) => { doc.setDrawColor(...col(k)); doc.setLineWidth(w); doc.line(x1, y1, x2, y2); };
    const shape = (k, d) => { doc.setFillColor(...col(k)); d(doc); doc.close(); doc.fill(); };
    // a column with its far end rounded and its end on the axis square
    const column = (x, y0, y1, w, k, round = true) => { const h = Math.abs(y1 - y0), r = round ? Math.min(.9, h, w / 2) : 0, s = y1 < y0 ? 1 : -1, q = r * .45; if (h < .05) return;
      shape(k, c => { c.moveTo(x, y0); c.lineTo(x, y1 + s * r); c.curveTo(x, y1 + s * q, x + q, y1, x + r, y1); c.lineTo(x + w - r, y1); c.curveTo(x + w - q, y1, x + w, y1 + s * q, x + w, y1 + s * r); c.lineTo(x + w, y0); }); };
    const bar = (x, y, w, h, k) => { const r = Math.min(.9, w, h / 2), q = r * .45; if (w < .05) return; shape(k, c => { c.moveTo(x, y); c.lineTo(x + w - r, y); c.curveTo(x + w - q, y, x + w, y + q, x + w, y + r); c.lineTo(x + w, y + h - r); c.curveTo(x + w, y + h - q, x + w - q, y + h, x + w - r, y + h); c.lineTo(x, y + h); }); };
    // the dashboard's own icons
    const icons = new Map(), icon = (name, x, y, s, k) => { const id = name + col(k); if (!icons.has(id)) { const c = document.createElement('canvas'), g = c.getContext('2d'), n = 144; c.width = c.height = n; g.scale(n / 24, n / 24); g.strokeStyle = `rgb(${col(k)})`; g.lineWidth = 2; g.lineCap = g.lineJoin = 'round';
        for (const e of document.querySelectorAll(`#i-${name} > *`)) { const a = t => +(e.getAttribute(t) || 0); let p = new Path2D(); if (e.tagName === 'path') p = new Path2D(e.getAttribute('d')); else if (e.tagName === 'circle') p.arc(a('cx'), a('cy'), a('r'), 0, 7); else if (e.tagName === 'rect') p.roundRect(a('x'), a('y'), a('width'), a('height'), a('rx')); else if (e.tagName === 'line') { p.moveTo(a('x1'), a('y1')); p.lineTo(a('x2'), a('y2')); } g.stroke(p); }
        icons.set(id, c.toDataURL('image/png')); }
      doc.addImage(icons.get(id), 'PNG', x, y, s, s, 'i' + [...icons.keys()].indexOf(id), 'FAST'); };
    const badge = (name, x, y, s, k) => { rect(x, y, s, s, tint(k, .14), s * .28); icon(name, x + s * .22, y + s * .22, s * .56, k); };
    return { doc, col, tint, text, para, wrap, width, fit, rect, line, shape, column, bar, icon, badge, done: pal.done };
  }

  // ---- the figures ----
  const TODAY = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  function budgetFacts(ms) {
    const B = D.budget(), use = B.within(ms).filter(r => !(r.inc && B.off.has(r.who))), t = { use, inc: 0, gross: 0, ded: 0, rec: 0, one: 0, sav: 0 }, cats = new Map(), who = new Map();
    for (const r of use) {
      if (r.inc) { const w = who.get(r.who) || { name: r.who, gross: 0, ded: 0, from: new Map() }; who.set(r.who, w); w[r.ded ? 'ded' : 'gross'] += r.a; if (!r.ded) { const s = r.path[0] || 'Income'; w.from.set(s, (w.from.get(s) || 0) + r.a); } t[r.ded ? 'ded' : 'gross'] += r.a; }
      else { t[r.sav ? 'sav' : r.rec ? 'rec' : 'one'] += r.a; const id = (r.sav ? 's' : 'e') + r.path[0], c = cats.get(id) || { name: r.path[0], sav: r.sav, val: 0, kids: new Map() }; cats.set(id, c); c.val += r.a; const k = r.path[1] || r.path[0]; c.kids.set(k, (c.kids.get(k) || 0) + r.a); }
    }
    for (const k of ['gross', 'ded', 'rec', 'one', 'sav']) t[k] = cents(t[k]);
    t.inc = cents(t.gross - t.ded); t.exp = cents(t.rec + t.one); t.gap = cents(t.inc - t.exp - t.sav);
    const kids = m => [...m].map(([name, val]) => ({ name, val: cents(val) })).sort((a, b) => b.val - a.val);
    t.cats = [...cats.values()].map(c => ({ ...c, val: cents(c.val), kids: kids(c.kids), color: B.hue(c.name), icon: D.iconFor(c.name) })).filter(c => c.val > 0).sort((a, b) => b.val - a.val);
    t.spend = t.cats.filter(c => !c.sav); t.saved = t.cats.filter(c => c.sav);
    t.who = [...who.values()].map(w => ({ ...w, net: cents(w.gross - w.ded), gross: cents(w.gross), ded: cents(w.ded), from: kids(w.from) })).sort((a, b) => b.net - a.net);
    // the same item entered for several months, or in several rows, is one item here
    const items = new Map(); for (const r of use) if (!r.inc && !r.sav) { const id = r.path.join('\u0001') + r.rec, i = items.get(id) || { path: r.path, rec: r.rec, a: 0 }; items.set(id, i); i.a = cents(i.a + r.a); }
    t.items = [...items.values()].sort((a, b) => b.a - a.a);
    return t;
  }

  // ---- the report ----
  async function build({ budget: wantBudget, estate: wantEstate, items: wantItems }, est) {
    await parts();
    try { await Promise.all(['400', '600'].map(w => document.fonts.load(w + ' 16px "DM Sans"'))); } catch { /* only for letters the embedded font lacks */ }
    const B = D.budget(), at = D.at(), per = D.per(), ms = D.perMonths(at), name = D.perName(at), many = ms.length, now = TODAY(), ahead = ms.at(-1) > now;
    const span = many > 1 ? `${monthName(ms[0])} to ${monthName(ms.at(-1))}` : name, prevAt = addM(D.perOf(at), -many), prevName = D.perName(prevAt), title = 'Household finance review';
    const P = canvas(`${title}, ${name}`), { doc, text, para, rect, line, tint } = P, SOFT = 'var(--soft)', TEAL = 'var(--act)', DEEP = 'var(--brand)', WHITE = [255, 255, 255], BAD = 'var(--bad)';
    const compact = v => (v < 0 ? '-' : '') + D.cur() + Math.abs(v).toLocaleString('en', { notation: 'compact', maximumFractionDigits: 1 });
    // figures of a period before the first entry would make a false comparison
    const before = months => D.perMonths(prevAt).every(m => m >= months[0]);
    const b = wantBudget && B.rows.length ? budgetFacts(ms) : null, bp = b && before(B.months) ? budgetFacts(D.perMonths(prevAt)) : null;
    const E = wantEstate && est?.rows.length ? est : null, e = E && E.total(ms, ''), ep = E && before(E.months) ? E.total(D.perMonths(prevAt), '') : null;
    if (!b && !E) throw Error('There is nothing to report yet. Add some items first.');
    const props = E ? E.props.map(p => ({ name: p, ...E.total(ms, p) })) : [], costs = E ? E.COSTS.map(c => ({ ...c, val: e[c.k] })).filter(c => c.val > 0) : [];
    const has = b && b.use.length, hasE = E && (e.inc || e.lost || e.out);

    const contents = []; let section = '', exhibit = 0;
    /** Starts a page with its message as the title. key puts it in the table of contents. */
    function page(head, sub, key) {
      doc.addPage('a4', 'landscape');
      const n = doc.getNumberOfPages(); text(section, L, 13, { size: 8, bold: true, color: TEAL });
      const size = [19, 18, 17, 16].find(z => P.width(head, z, true) <= R - L) || 15.5, big = size > 15.5, lines = P.wrap(head, R - L, size, true), two = lines.length > 2 ? [lines[0], P.fit(lines.slice(1).join(' '), R - L, size, true)] : lines; let y = big ? 22.5 : 21; for (const l of two) { text(l, L, y, { size, bold: true, color: DEEP }); y += big ? 8 : 6.6; }
      text(sub, L, y - 1.2, { size: 10.5, color: SOFT, max: R - L });
      if (key) { contents.push({ ...key, section, n }); doc.outline.add(marks[section] ??= doc.outline.add(null, section, { pageNumber: n }), key.t, { pageNumber: n }); }
      return n;
    }
    const marks = {};
    // the period with the highest or lowest value, and how many others share it
    const peak = (l, f, dir) => { const v = l.reduce((m, p) => dir * f(p) > dir * m ? f(p) : m, f(l[0])), same = l.filter(p => Math.abs(f(p) - v) < .005); return D.perName(same[0].m, true) + (same.length > 1 ? ` and ${plural(same.length - 1, 'other ' + per)}` : ''); };
    const show = (t, unit, x = L, y = TOP, w = MAIN) => { exhibit++; const a = text(`Exhibit ${exhibit}`, x, y, { size: 8.5, bold: true, color: TEAL }); text(t, x + a + 2.5, y, { size: 8.5, bold: true, max: w - a - 2.5 }); if (unit) text(unit, x, y + 4.2, { size: 8, color: SOFT, max: w }); };
    const note = s => { const l = P.wrap(s, R - L, 7.5).slice(0, 2); let y = 197 - (l.length - 1) * 3.4; for (const t of l) { text(t, L, y, { size: 7.5, color: SOFT }); y += 3.4; } };
    const src = tab => `Source: ${D.source(tab)}.`, later = () => ahead ? ' Includes planned amounts for months that are not over yet.' : '';
    /** The column at the right of an exhibit: what it shows, then how to read it. */
    function takeaways(points, how) {
      const x = R - SIDE, w = SIDE; rect(x - 4.5, TOP - 3, .35, BOTTOM - TOP + 3, 'var(--line)'); let y = TOP; text('Key takeaways', x, y, { size: 10.5, bold: true, color: TEAL }); y += 6.5;
      const room = how ? BOTTOM - 7 - P.wrap(how, w - 8, 8).length * 4 - 8 : BOTTOM;
      for (const p of points.filter(Boolean)) { const n = P.wrap(p, w - 4, 9.5).length * 4.76; if (y + n > room) break; rect(x, y - 2.1, 1.4, 1.4, TEAL); y = para(p, x + 4, y, w - 4, { size: 9.5 }) + 2.2; }
      if (how) { const l = P.wrap(how, w - 8, 8), h = l.length * 4 + 10; rect(x, BOTTOM - h, w, h, 'var(--plane)', 1.5); text('How to read this', x + 4, BOTTOM - h + 5.6, { size: 8, bold: true }); para(how, x + 4, BOTTOM - h + 10, w - 8, { size: 8, color: SOFT }); }
    }
    const change = (v, p) => { const d = cents(v - p); return !d ? `Same as ${prevName}` : `${d > 0 ? '+' : ''}${money(d)}${p > 0 ? ` (${d > 0 ? '+' : ''}${pct(d, p)})` : ''} vs ${prevName}`; };
    function tiles(list, y, x = L, w = MAIN, per = list.length, h = 27) {
      const g = 3, tw = (w - g * (per - 1)) / per;
      list.forEach((t, i) => { const X = x + (i % per) * (tw + g), Y = y + Math.floor(i / per) * (h + g), solid = t.solid, k = solid ? WHITE : 'var(--ink)', s = solid ? [227, 242, 241] : SOFT; rect(X, Y, tw, h, solid || 'var(--plane)', 2);
        if (solid) P.icon(t.icon, X + 3.5, Y + 3.3, 4.6, WHITE); else P.badge(t.icon, X + 3, Y + 2.8, 5.8, t.color); text(t.label, X + 10.5, Y + 7, { size: 8.5, color: k, max: tw - 13 });
        let z = 15; while (z > 8 && P.width(t.value, z, true) > tw - 6) z -= .5; text(t.value, X + 3, Y + 15.6, { size: z, bold: true, color: k });
        text(t.note || '', X + 3, Y + 20, { size: 7.5, color: s, max: tw - 5 }); text(t.more || '', X + 3, Y + 23.8, { size: 7.5, color: s, max: tw - 5 }); });
    }
    /** A table. cols: {t, w, a: right-aligned, bold, get: r => text, draw: (r, x, y, w) => own drawing}. Returns the y below it. */
    function table(cols, data, x, y, w, o = {}) {
      const { row = 6.6, size = 8.8, foot } = o, unit = w / cols.reduce((t, c) => t + c.w, 0); let X = x; const at = cols.map(c => { const p = [X, c.w * unit]; X += c.w * unit; return p; });
      const put = (c, i, s, yy, z) => text(s, c.a ? at[i][0] + at[i][1] - 1.5 : at[i][0] + 1, yy, { size, max: at[i][1] - 2.5, align: c.a ? 'right' : 'left', ...z });
      const heads = cols.map((c, i) => P.wrap(c.t, at[i][1] - 2.5, 8, true).slice(0, 2)), hh = Math.max(...heads.map(l => l.length)); y += hh * 3.6;
      heads.forEach((l, i) => l.forEach((s, j) => put(cols[i], i, s, y - (l.length - 1 - j) * 3.6, { size: 8, bold: true, color: SOFT }))); y += 2; line(x, y, x + w, y, 'var(--ink)', .35);
      for (const r of data) { cols.forEach((c, i) => c.draw ? c.draw(r, at[i][0], y, at[i][1], row) : put(c, i, c.get(r), y + row / 2 + 1.2, { bold: c.bold, ...(c.style?.(r)) })); y += row; line(x, y, x + w, y); }
      if (foot) { cols.forEach((c, i) => put(c, i, foot[i] ?? '', y + row / 2 + 1.2, { bold: true })); y += row; line(x, y, x + w, y, 'var(--ink)', .35); }
      return y;
    }
    const swatch = (r, x, y, w, h) => { P.badge(r.icon, x + .6, y + (h - 5) / 2, 5, r.color); text(r.name, x + 7.6, y + h / 2 + 1.2, { size: 8.8, bold: true, max: w - 9 }); };
    const meter = (top, get, color) => ({ t: '', draw: (r, x, y, w, h) => P.bar(x + 1, y + h / 2 - 1.5, Math.max(0, get(r)) / top * (w - 4), 3, typeof color === 'function' ? color(r) : color) });
    const legend = (list, x, y) => { for (const [n, k, thin] of list) { thin ? rect(x, y - 1.4, 4, .6, k) : rect(x, y - 2.4, 2.8, 2.8, k, .6); x += (thin ? 5.2 : 4) + text(n, x + (thin ? 5.2 : 4), y, { size: 8 }) + 5; } };
    // one whole split into parts, each block with its share when that fits
    function split(list, x, y, w, h = 9) {
      const T = sum(list, i => i.val), room = w - .6 * (list.length - 1); let X = x;
      for (const i of list) { const s = i.val / T * room, t = whole(i.val, T), c = P.col(i.color), dark = (c[0] * .299 + c[1] * .587 + c[2] * .114) > 150; rect(X, y, s, h, i.color, .8); if (P.width(t, 9, true) + 3 < s) text(t, X + 1.8, y + h / 2 + 1.2, { size: 9, bold: true, color: dark ? [22, 41, 43] : WHITE }); i.x = X; i.w = s; X += s + .6; }
      const each = w / list.length; list.forEach((i, j) => { const lx = x + each * j; rect(lx, y + h + 3.4, 2.8, 2.8, i.color, .6); text(i.name, lx + 4, y + h + 5.8, { size: 8, bold: true, max: each - 6 }); text(`${money(i.val)}, ${share(i.val, T)}`, lx + 4, y + h + 9.8, { size: 8, color: SOFT, max: each - 5 }); });
    }

    // ---- money flow: who earns, what it is spent on, and the items inside ----
    /** src and cats: {name, val, note, color, kids: [{name, val}]}. Bands have one scale; a thin band keeps enough room for its label. */
    function flow(src, cats, middle, gap, ends) {
      const y0 = TOP + 10, HH = BOTTOM - y0 - 1, full = R - L, bw = 3.6, xs = [L + 46, L + 100, L + 150, L + 211].map(x => x + 0), S = Math.max(sum(src, s => s.val), sum(cats, c => c.val)); if (!(S > 0)) return;
      const crowd = (l, n, what) => l.length <= n ? l : [...l.slice(0, n - 1), { name: plural(l.length - n + 1, what[0], what[1]), val: sum(l.slice(n - 1), k => k.val), color: l.slice(n - 1).every(k => k.color === l[0].color) ? l[0].color : 'var(--in)', kids: [], icon: 'tag' }];
      src = crowd([...src], 9, ['other', 'others']); cats = crowd([...cats], 11, ['other category', 'other categories']);
      if (gap < 0) src.push({ name: 'Shortfall', val: -gap, color: BAD, note: 'Not covered by income' }); if (gap > 0) cats.push({ name: ends, val: gap, color: '#0a7a2c', kids: [], icon: 'piggy-bank' });
      // items get what room there is, the largest first; the rest of a category becomes one line
      const pitch = 4.7, lines = Math.floor(HH / pitch) - cats.length * .4, want = cats.map(c => c.kids.length === 1 && c.kids[0].name === c.name ? 0 : c.kids.length), lone = want.filter(n => !n).length; let quota = want.map(n => Math.min(n, 1)), left = lines - lone - sum(quota);
      while (left >= 1 && quota.some((q, i) => q < want[i])) { let i = -1; quota.forEach((q, j) => { if (q < want[j] && (i < 0 || cats[j].val / (q + 1) > cats[i].val / (quota[i] + 1))) i = j; }); quota[i]++; left--; }
      cats.forEach((c, i) => { c.show = want[i] ? crowd(c.kids.map(k => ({ ...k, color: c.color })), quota[i], ['other', 'others']).map(k => ({ ...k, color: c.color })) : []; });
      const total = sum(src, s => s.val), col1 = src.map(n => ({ n, min: 9.5 })), col3 = cats.map(n => ({ n, min: 8 })), col4 = cats.flatMap(c => c.show.length ? c.show.map((n, j) => ({ n, min: pitch, of: c, gap: j ? 0 : 1.6 })) : [{ n: { ...c, blank: true }, min: pitch, of: c, gap: 1.6 }]);
      const tall = (l, K, g) => l.reduce((t, i) => t + Math.max(i.n.val * K, i.min) + (i.gap ?? g), 0);
      let lo = 0, hi = HH / total; for (let i = 0; i < 40; i++) { const K = (lo + hi) / 2; [[col1, 3], [col3, 2.2], [col4, .8]].every(([l, g]) => tall(l, K, g) <= HH) && total * K <= HH * .8 ? lo = K : hi = K; } const K = lo;
      const place = (l, g) => { const free = Math.max(0, HH - tall(l, K, g)) / Math.max(1, l.length), extra = Math.min(free, 7); let y = y0 + (HH - tall(l, K, g) - extra * (l.length - 1)) / 2; for (const i of l) { y += i.gap ?? g; const s = Math.max(i.n.val * K, i.min); i.h = i.n.val * K; i.y = y + (s - i.h) / 2; i.mid = y + s / 2; y += s + extra; } };
      place(col1, 3); place(col4, .8);
      // a category sits beside its items, and no closer to the one above than its label needs
      place(col3, 2.2); col3.forEach(c => { const k = col4.filter(i => i.of === c.n); c.want = (k[0].y + k.at(-1).y + k.at(-1).h) / 2 - c.h / 2; }); let y = y0; for (const c of col3) { const pad = Math.max(0, c.min - c.h) / 2; c.y = Math.max(c.want, y + pad); y = c.y + c.h + pad + 1.2; } y = y0 + HH; for (const c of [...col3].reverse()) { const pad = Math.max(0, c.min - c.h) / 2; c.y = Math.min(c.y, y - pad - c.h); c.mid = c.y + c.h / 2; y = c.y - pad - 1.2; }
      const band = (x1, y1, x2, y2, h, k) => { const m = (x1 + x2) / 2; h = Math.max(h, .25); P.shape(tint(k, .3), c => { c.moveTo(x1, y1); c.curveTo(m, y1, m, y2, x2, y2); c.lineTo(x2, y2 + h); c.curveTo(m, y2 + h, m, y1 + h, x1, y1 + h); }); };
      const box = { h: total * K, y: y0 + (HH - total * K) / 2 }; let q = box.y;
      for (const i of col1) { band(xs[0] + bw, i.y, xs[1], q, i.h, i.n.color); q += i.h; } q = box.y; for (const i of col3) { band(xs[1] + bw, q, xs[2], i.y, i.h, i.n.color); q += i.h; }
      for (const c of col3) { q = c.y; for (const i of col4) if (i.of === c.n && !i.n.blank) { band(xs[2] + bw, q, xs[3], i.y, i.h, c.n.color); q += i.h; } }
      const node = (x, i, k) => rect(x, i.y, bw, Math.max(i.h, .4), k, Math.min(.7, i.h / 3)), T = middle.of || total;
      for (const i of col1) { node(xs[0], i, i.n.color); const w = xs[0] - L - 3, n = i.n.note; text(i.n.name, xs[0] - 2.5, i.mid - (n ? 1.7 : .3), { size: 9, bold: true, align: 'right', max: w }); text(`${money(i.n.val)}, ${share(i.n.val, total)}`, xs[0] - 2.5, i.mid + (n ? 2 : 3.4), { size: 8, align: 'right', max: w }); if (n) text(n, xs[0] - 2.5, i.mid + 5.4, { size: 7, color: SOFT, align: 'right', max: w }); }
      node(xs[1], box, 'var(--ink)'); text(middle.name, xs[1] + bw / 2, box.y - 6, { size: 9, bold: true, align: 'center', max: 46 }); text(money(middle.val), xs[1] + bw / 2, box.y - 2, { size: 9, align: 'center' });
      for (const i of col3) { node(xs[2], i, i.n.color); text(i.n.name, xs[2] + bw + 1.6, i.mid - .4, { size: 9, bold: true, max: xs[3] - xs[2] - bw - 4 }); text(`${money(i.n.val)}, ${share(i.n.val, T)}`, xs[2] + bw + 1.6, i.mid + 3.2, { size: 8, max: xs[3] - xs[2] - bw - 4 }); }
      for (const i of col4) if (!i.n.blank) { rect(xs[3], i.y, 2, Math.max(i.h, .4), i.n.color, Math.min(.6, i.h / 3)); const a = money(i.n.val), aw = text(a, R, i.mid + 1.1, { size: 8, align: 'right' }); text(i.n.name, xs[3] + 3.8, i.mid + 1.1, { size: 8, max: R - xs[3] - 6 - aw }); }
    }

    // ---- columns over time, with the figures lined up underneath ----
    const step = v => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= v * .999); };
    const window12 = months => { const l = D.perList(months.includes(ms[0]) || !months.length ? months : [...months, ms[0]].sort()), i = l.indexOf(D.perOf(at)), end = Math.min(l.length, Math.max(i + 1, 12)); return l.slice(Math.max(0, end - 12), end); };
    /** draw(point, centre, width, Y) draws one period; strip: [label, color, get] are the rows under it. */
    function overTime(pts, hi, lo, strip, draw, over) {
      const x0 = L + 25, w = L + MAIN - x0, band = w / pts.length, y0 = TOP + 13, h = 73, s = step(Math.max(1, hi - lo) / 5), top = Math.max(s, Math.ceil(hi / s - 1e-9) * s), low = Math.floor(lo / s + 1e-9) * s, Y = v => y0 + (top - v) / (top - low) * h, X = i => x0 + band * (i + .5);
      const here = pts.findIndex(p => p.m === D.perOf(at)), foot = y0 + h + 6, rowH = 6.2; if (here >= 0) rect(x0 + band * here + .4, y0 - 2, band - .8, foot - y0 + 5 + strip.length * rowH, 'var(--plane)', 1.5);
      for (let i = Math.round(low / s); i <= Math.round(top / s); i++) { line(x0, Y(i * s), L + MAIN, Y(i * s), i ? 'var(--line)' : SOFT, i ? .15 : .3); text(compact(cents(i * s)), x0 - 2, Y(i * s) + 1, { size: 7.5, color: SOFT, align: 'right' }); }
      pts.forEach((p, i) => { p.late = D.perMonths(p.m)[0] > now; draw(p, X(i), band, Y); }); over?.(X, Y);
      const label = p => many === 1 ? new Date(+p.m.slice(0, 4), +p.m.slice(5) - 1, 1).toLocaleDateString('en', { month: 'short', year: '2-digit' }).replace(' ', ' ’') : D.perName(p.m, true);
      pts.forEach((p, i) => text(label(p), X(i), foot, { size: 7.8, bold: i === here, align: 'center', max: band - .5 }));
      const long = strip.every(([, , get]) => pts.every(p => P.width(money(round(get(p))), 7.8, true) < band - 1)); strip.forEach(([t, k, get], j) => { const y = foot + 2.6 + j * rowH; line(L, y, L + MAIN, y); if (k) rect(L, y + 2, 2.4, 2.4, k, .5); text(t, L + (k ? 3.6 : 0), y + 4.2, { size: 7.8, bold: !k, max: 21 }); pts.forEach((p, i) => { const v = get(p); let z = 7.8; const f = long ? money(round(v)) : compact(v); while (z > 5 && P.width(f, z, !k) > band - .8) z -= .3; text(f, X(i), y + 4.2, { size: z, bold: !k, align: 'center', color: v < 0 && !k ? BAD : 'var(--ink)' }); }); });
      return pts.some(p => p.late);
    }

    // ================= cover, with contents and summary filled in once the pages behind them are known =================
    rect(0, 0, W, H, DEEP); const deco = [['var(--c2)', 26, 30, 16], ['var(--c0)', 60, 62, 26], ['var(--c3)', 104, 112, 11], ['var(--k-sav)', 128, 140, 20], ['var(--c1)', 164, 176, 9]], back = P.col(DEEP), on = (k, t) => P.col(k).map((v, i) => Math.round(back[i] + (v - back[i]) * t)); let q0 = 66;
    for (const [k, y1, y2, h] of deco) { P.shape(on(k, .55), c => { c.moveTo(178, q0); c.curveTo(225, q0, 225, y1, 272, y1); c.lineTo(W, y1); c.lineTo(W, y1 + h); c.lineTo(272, y1 + h); c.curveTo(225, y1 + h, 225, q0 + h, 178, q0 + h); }); q0 += h; } rect(174, 65, 4, q0 - 63, WHITE);
    P.icon('wallet', L + 4, 28, 11, WHITE); para(title, L + 4, 76, 140, { size: 38, bold: true, color: WHITE, lead: 1.12 });
    let cy = 110; cy = para([b && 'Income, spending and savings', E && (b ? 'real estate cash flow' : 'Real estate cash flow')].filter(Boolean).join(', and '), L + 4, cy, 140, { size: 14, color: [213, 232, 230] }) + 6; rect(L + 4, cy - 2, 22, .8, [255, 209, 102]);
    text(name, L + 4, cy + 11, { size: 20, bold: true, color: WHITE, max: 140 }); text(`${D.view()} view${many > 1 ? ', ' + span : ''}`, L + 4, cy + 18, { size: 10.5, color: [213, 232, 230] });
    text(`Prepared on ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`, L + 4, 186, { size: 9.5, color: [213, 232, 230] }); text(cap(D.source()), L + 4, 191.5, { size: 9.5, color: [213, 232, 230], max: 145 }); text('Personal and confidential', L + 4, 197, { size: 9.5, color: [213, 232, 230] });
    doc.addPage('a4', 'landscape'); const tocPage = 2;

    // ---- what the figures say, in one line each ----
    const top = b?.spend[0], bigUp = b && bp ? b.spend.map(c => ({ ...c, d: cents(c.val - (bp.spend.find(x => x.name === c.name)?.val || 0)) })).sort((x, y) => y.d - x.d)[0] : null;
    const budgetHead = !b ? '' : !has ? `No budget items fall in ${name}` : b.inc <= 0 ? `${money(b.exp)} of expenses and ${money(b.sav)} of savings are planned, with no income included` : b.gap < 0 ? `Expenses and savings exceed income by ${money(-b.gap)}, so the plan does not balance` : b.gap === 0 ? 'Every part of income is assigned to expenses or savings' : b.sav > 0 ? `Income covers all expenses and ${money(b.sav)} of savings, and leaves ${money(b.gap)} unassigned` : `Income covers all expenses and leaves ${money(b.gap)}, but no savings are planned`;
    const estateHead = !E ? '' : !hasE ? `No rent or costs fall in ${name}` : e.net < 0 ? `Property costs exceed income by ${money(-e.net)}` : e.net === 0 ? 'Property income and costs balance exactly' : `Properties bring in ${money(e.net)} more than they cost${e.inc > 0 ? `, ${whole(e.net, e.inc)} of their income` : ''}`;
    const losing = props.filter(p => p.net < 0).sort((x, y) => x.net - y.net), best = [...props].sort((x, y) => y.net - x.net)[0];

    // ================= executive summary =================
    section = 'Summary'; page(b && has ? budgetHead : estateHead || budgetHead, `Executive summary, ${name}`, { t: 'Executive summary', d: 'The main messages and headline figures' });
    { const found = []; // [headline, support, page key]
      if (b && has && b.inc > 0) {
        found.push([`Expenses take ${whole(b.exp, b.inc)} of income`, `${money(b.exp)} goes to expenses out of ${money(b.inc)} of income${b.ded ? ' after deductions' : ''}. Recurring items account for ${money(b.rec)}${b.one ? ` and one-off items for ${money(b.one)}` : ', and there are no one-off items'}.`]);
        if (top) found.push([`${clip(top.name)} is the largest expense, at ${whole(top.val, b.exp)} of the total`, b.spend.length > 2 ? `The three largest categories, ${b.spend.slice(0, 3).map(c => clip(c.name, 22)).join(', ')}, make up ${whole(sum(b.spend.slice(0, 3), c => c.val), b.exp)} of all expenses.` : `It comes to ${money(top.val)} in ${name}.`]);
        found.push(b.sav > 0 ? [`Savings are ${whole(b.sav, b.inc)} of income`, `${money(b.sav)} is set aside${b.saved[0].kids[0] ? `, the largest part for ${clip(b.saved[0].kids[0].name)} (${money(b.saved[0].kids[0].val)})` : ''}.${b.gap > 0 ? ` Another ${money(b.gap)} is not assigned to anything yet.` : b.gap < 0 ? ` Income does not cover ${money(-b.gap)} of the plan.` : ''}`] : ['No savings are entered', b.gap > 0 ? `${money(b.gap)} is left over and could be assigned to a goal.` : b.gap < 0 ? 'Income does not cover the expenses, so nothing is left to set aside.' : 'Expenses use all of the income.']);
      } else if (b && has) found.push(['No income is included', `Expenses are ${money(b.exp)} and savings ${money(b.sav)}. Shares of income cannot be shown.`]);
      if (hasE) { found.push([b ? `Real estate ${e.net < 0 ? `costs ${money(-e.net)} more than it earns` : `adds a net cash flow of ${money(e.net)}`}` : `Costs take ${e.inc > 0 ? whole(e.out, e.inc) : 'more than all'} of property income`, `${plural(props.length, 'property', 'properties')} with ${money(e.inc)} of income${e.lost ? `, after ${money(e.lost)} of lost rent,` : ''} and ${money(e.out)} of costs.${b ? ' This is kept separate from the household budget.' : ''}`]);
        if (props.length > 1) found.push([losing.length ? `${plural(losing.length, 'property costs', 'properties cost')} more than ${losing.length === 1 ? 'it earns' : 'they earn'}` : 'No property costs more than it earns', `${clip(best.name)} has the highest net cash flow, ${money(best.net)}${losing[0] ? `, and ${clip(losing[0].name)} the lowest, ${money(losing[0].net)}` : ''}.`]); }
      const w = 160; let y = TOP + 3; found.slice(0, 5).forEach(([t, s], i) => { text(String(i + 1), L, y + 1.6, { size: 20, bold: true, color: TEAL }); let z = para(t, L + 13, y, w - 13, { size: 12, bold: true }); z = para(s, L + 13, z + .2, w - 13, { size: 9.8, color: SOFT }); y += Math.max(found.length > 4 ? 26 : 31, z - y + 4); if (i < Math.min(found.length, 5) - 1) line(L, y - 7.2, L + w, y - 7.2); });
      const x = L + w + 12, pw = R - x, list = []; if (b && has) list.push(['Income and expenses'], ['Total income', b.inc], ['Expenses', b.exp], ['Savings', b.sav], [b.gap < 0 ? 'Shortfall' : 'Left over', b.gap]); if (hasE) list.push(['Real estate'], ['Income', e.inc], ['Costs', e.out], ['Net cash flow', e.net]);
      rect(x, TOP - 5, pw, BOTTOM - TOP + 5, DEEP, 2.5); text('Headline figures', x + 7, TOP + 5, { size: 12, bold: true, color: WHITE }); text(name, x + pw - 7, TOP + 5, { size: 9.5, color: [213, 232, 230], align: 'right' }); let yy = TOP + 17;
      for (const [t, v] of list) if (v === undefined) { text(t, x + 7, yy, { size: 8.5, bold: true, color: [255, 209, 102] }); yy += 9; } else { text(t, x + 7, yy, { size: 9.5, color: [213, 232, 230], max: 30 }); let z = 17; while (P.width(money(v), z, true) > pw - 46) z -= .5; text(money(v), x + pw - 7, yy + .4, { size: z, bold: true, color: WHITE, align: 'right' }); yy += 4.2; line(x + 7, yy, x + pw - 7, yy, on('#ffffff', .25)); yy += list.length > 6 ? 9.3 : 12; if (t === 'Left over' || t === 'Shortfall') yy += 5; }
      note([b && src('Budget'), hasE && !b && src('Real Estate')].filter(Boolean).join(' ') + later() + (b && B.off.size ? ` Income of ${[...B.off].join(', ')} is switched off on the dashboard and left out.` : ''));
    }

    // ---- points to review: simple rules, each explained in the last chapter ----
    { const pts = [], add = (area, t, why, icon = 'triangle-alert', k = 'var(--c1)') => pts.push({ area, t, why, icon, k }), BU = 'Budget', RE = 'Real estate', DA = 'Data';
      if (b && has) {
        if (b.gap < 0) add(BU, `Income falls short by ${money(-b.gap)}`, 'Lower an expense, postpone a one-off item or save less in this period to bring the plan back into balance.', 'triangle-alert', BAD);
        if (b.inc > 0 && !b.sav) add(BU, 'No savings are entered', 'Without an amount set aside, one-off costs have to come out of the same period’s income.', 'piggy-bank');
        if (b.gap > 0 && b.gap / b.inc >= .05) add(BU, `${money(b.gap)} has no purpose yet`, `It is ${whole(b.gap, b.inc)} of income. Assigning it to savings, debt or a planned expense shows its use in the next report.`, 'wallet', TEAL);
        if (top && b.spend.length > 1 && top.val / b.exp >= .35) add(BU, `${clip(top.name)} takes ${whole(top.val, b.exp)} of expenses`, `A change here has the largest effect on the total. Its biggest item is ${clip(top.kids[0].name)}, at ${money(top.kids[0].val)}.`, top.icon, top.color);
        if (bigUp && bigUp.d > 0 && bigUp.d / b.exp >= .02) add(BU, `${clip(bigUp.name)} is ${money(bigUp.d)} higher than in ${prevName}`, 'It is the category that grew most. Check whether the increase is a one-off or will stay.', bigUp.icon, bigUp.color);
        if (b.exp > 0 && b.one / b.exp >= .1) add(BU, `One-off items are ${whole(b.one, b.exp)} of expenses`, 'They do not come back every month, so this period is not typical. A yearly reserve spreads such costs.', 'calendar-days', 'var(--k-one)');
        if (b.who.length > 1 && b.who[0].net / b.inc >= .65) add(BU, `${whole(b.who[0].net, b.inc)} of income comes from one earner (${clip(b.who[0].name, 24)})`, 'The plan depends mostly on this income. Compare it with the money kept aside for emergencies.', 'user', 'var(--k-inc)');
      }
      if (hasE) {
        if (e.net < 0) add(RE, `Net cash flow is ${money(e.net)}`, 'Costs are higher than rent in this period, so the difference has to come from elsewhere.', 'triangle-alert', BAD);
        for (const p of props.length > 1 ? losing.slice(0, 2) : []) { const c = E.COSTS.map(c => ({ ...c, val: p[c.k] })).sort((x, y) => y.val - x.val)[0]; add(RE, `${clip(p.name)} loses ${money(-p.net)}`, `Its largest cost is ${c.head.toLowerCase()}, at ${money(c.val)}. Check whether this repeats or belongs to this period only.`, 'building-2', BAD); }
        if (e.lost) add(RE, `${money(e.lost)} of rent is lost`, `That is ${share(e.lost, cents(e.inc + e.lost))} of the full rent. Vacancy and unpaid rent reduce income while costs go on.`, 'triangle-alert', BAD);
        if (e.net >= 0 && e.inc > 0 && e.out / e.inc >= .8) add(RE, `Costs use ${whole(e.out, e.inc)} of property income`, 'Little is left to absorb a repair or an empty month.', 'house', 'var(--k-sav)');
        if (e.imp && e.imp / e.out >= .2) add(RE, `Improvements are ${whole(e.imp, e.out)} of property costs`, 'They are usually one-off investments. Net cash flow without them would be ' + money(cents(e.net + e.imp)) + '.', 'hammer', 'var(--c4)');
      }
      const wrong = (b ? B.bad.length : 0) + (E ? E.bad.length : 0); if (wrong) add(DA, `${plural(wrong, 'row')} in the sheet could not be counted`, 'The figures leave these out. The dashboard lists them at the bottom of each page, with the reason.', 'sheet', BAD);
      const n = Math.min(pts.length, 8);
      page(n ? `${plural(n, 'point')} ${n === 1 ? 'deserves' : 'deserve'} a closer look` : 'Nothing stands out in this period', `Points to review, ${name}`, { t: 'Points to review', d: 'What stands out, and why it matters' });
      if (n) table([{ t: 'Area', w: 26, get: r => r.area, style: () => ({ color: SOFT }) }, { t: 'What stands out', w: 105, draw: (r, x, y, w, h) => { P.badge(r.icon, x + .5, y + h / 2 - 3.6, 7.2, r.k); const l = P.wrap(r.t, w - 14, 10, true).slice(0, 2); l.forEach((s, i) => text(s, x + 11, y + h / 2 + 1.3 + (i - (l.length - 1) / 2) * 4.6, { size: 10, bold: true })); } }, { t: 'Why it matters', w: 134, draw: (r, x, y, w, h) => { const l = P.wrap(r.why, w - 3, 9.2).slice(0, 3); l.forEach((s, i) => text(s, x + 1, y + h / 2 + 1.2 + (i - (l.length - 1) / 2) * 4.3, { size: 9.2 })); } }], pts.slice(0, 8), L, TOP - 4, R - L, { row: Math.min(20, 134 / n) });
      else para('None of the checks behind this page found anything unusual. The last chapter lists the checks.', L, TOP + 4, 160, { size: 11 });
      note('These points come from fixed checks on the figures, listed under “Definitions and method”. They are prompts for discussion, not financial advice.');
    }

    // ================= income and expenses =================
    if (b && has) {
      section = 'Income & Expense Tracking'; const inc = b.inc > 0, vs = k => bp ? change(b[k], bp[k]) : '', avg = v => many > 1 ? `${money(round(v / many))} a month on average` : '';
      page(!inc ? budgetHead : b.exp > b.inc ? `Expenses alone are ${whole(b.exp, b.inc)} of income` : `Out of every ${D.cur()}100 of income, ${D.cur()}${Math.round(b.exp / b.inc * 100)} goes to expenses and ${D.cur()}${Math.round(b.sav / b.inc * 100)} to savings`, `Household budget at a glance, ${name}`, { t: 'Budget at a glance', d: 'Income, expenses, savings and what is left' });
      show('Totals for ' + name, bp ? `Amounts, and the change from ${prevName}` : 'Amounts and their share of income'); const of = v => inc ? share(v, b.inc) + ' of income' : '', y1 = TOP + 8;
      tiles([{ label: 'Total income', value: money(b.inc), icon: 'banknote', color: 'var(--k-inc)', note: b.ded ? `After ${money(b.ded)} deductions` : avg(b.inc), more: vs('inc') }, { label: 'Recurring expenses', value: money(b.rec), icon: 'repeat', color: 'var(--k-rec)', note: of(b.rec), more: vs('rec') }, { label: 'One-off expenses', value: money(b.one), icon: 'calendar-days', color: 'var(--k-one)', note: of(b.one), more: vs('one') },
        { label: 'Total savings', value: money(b.sav), icon: 'piggy-bank', color: 'var(--k-sav)', note: of(b.sav), more: vs('sav') }, { label: b.gap < 0 ? 'Shortfall' : 'Left over', value: money(Math.abs(b.gap)), icon: b.gap < 0 ? 'triangle-alert' : 'wallet', solid: b.gap < 0 ? BAD : TEAL, note: of(Math.abs(b.gap)), more: b.gap < 0 ? 'More planned than earned' : 'Not yet planned' }, ...(inc ? [{ label: 'Savings rate', value: share(b.sav, b.inc), icon: 'piggy-bank', color: 'var(--k-sav)', note: 'Savings as a share of income', more: bp?.inc > 0 ? `${share(bp.sav, bp.inc)} in ${prevName}` : '' }] : [])], y1, L, MAIN, 3, 27);
      const y2 = y1 + 71; show(b.gap < 0 ? 'What the plan is made of' : 'How income is used', b.gap < 0 ? 'Share of all planned expenses and savings' : 'Share of total income', L, y2);
      const use = [{ name: 'Recurring', val: b.rec, color: 'var(--k-rec)' }, { name: 'One-off', val: b.one, color: 'var(--k-one)' }, { name: 'Savings', val: b.sav, color: 'var(--k-sav)' }, ...(b.gap > 0 ? [{ name: 'Left over', val: b.gap, color: TEAL }] : [])].filter(i => i.val > 0); if (use.length) split(use, L, y2 + 9, MAIN, 11);
      takeaways([inc && `Expenses come to ${money(b.exp)}, or ${share(b.exp, b.inc)} of income.${many > 1 ? ` That is ${money(round(b.exp / many))} a month on average.` : ''}`, b.exp > 0 && `${whole(b.rec, b.exp)} of expenses are recurring. These are the commitments that come back and are hardest to change quickly.`, b.sav > 0 && inc && `The savings rate is ${share(b.sav, b.inc)}: ${money(b.sav)} is set aside.`, b.gap > 0 ? `${money(b.gap)} is left over, which is money without a planned use.` : b.gap < 0 ? `The plan is ${money(-b.gap)} above income.` : 'Income is fully assigned.', bp && `Compared with ${prevName}, expenses are ${b.exp === bp.exp ? 'the same' : `${money(Math.abs(cents(b.exp - bp.exp)))} ${b.exp > bp.exp ? 'higher' : 'lower'}`}.`],
        'Recurring items have no month in the sheet or are entered for several months. All others are one-off. Left over is income minus expenses and savings.');
      note(src('Budget') + later());

      // the flow
      const srcs = b.who.filter(w => w.net > 0).map(w => ({ name: w.name, val: w.net, color: 'var(--k-inc)', note: w.ded ? `after ${money(w.ded)} deductions` : '' })), over = sum(b.who.filter(w => w.net < 0), w => -w.net), cats = b.cats.map(c => ({ ...c })); if (over) cats.push({ name: 'Deductions above pay', val: over, color: 'var(--in)', kids: [], icon: 'receipt' });
      page(top ? `${clip(top.name)}${b.spend[1] ? ` and ${clip(b.spend[1].name)} together take` : ' takes'} ${whole(sum(b.spend.slice(0, 2), c => c.val), b.exp)} of all expenses` : 'All planned money goes to savings', `Where the money goes, ${name}`, { t: 'Where the money goes', d: 'From each earner to every category and item' });
      show('Money flow from income to expenses and savings', `The width of a band is in proportion to its amount. Shares are of ${b.gap < 0 ? 'the total plan' : 'total income'}`, L, TOP, R - L); flow(srcs, cats, { name: b.gap < 0 ? 'Income and shortfall' : 'Total income', val: b.gap < 0 ? cents(b.exp + b.sav) : b.inc }, b.gap, 'Left over'); note(src('Budget') + ' Small items are grouped as “others”.' + later());

      // over time
      const pts = window12(B.months).map(m => ({ m, ...budgetFacts(D.perMonths(m)) }));
      if (pts.length > 1) {
        const short = pts.filter(p => p.gap < 0), hiE = [...pts].sort((x, y) => y.exp - x.exp)[0], loE = [...pts].sort((x, y) => x.exp - y.exp)[0], hiG = [...pts].sort((x, y) => y.gap - x.gap)[0];
        page(short.length === pts.length ? `The plan exceeds income in every ${per} shown` : short.length ? `The plan exceeds income in ${short.length} of ${pts.length} ${per}s` : `Income covers expenses and savings in every ${per} shown`, `Income, expenses and savings by ${per}`, { t: `Development by ${per}`, d: `Income, expenses and savings over ${pts.length} ${per}s` });
        show(`Income, expenses and savings by ${per}`, `${D.perName(pts[0].m, true)} to ${D.perName(pts.at(-1).m, true)}. ${name} is highlighted`); legend([['Income', 'var(--k-inc)'], ['Recurring', 'var(--k-rec)'], ['One-off', 'var(--k-one)'], ['Savings', 'var(--k-sav)']], L + 100, TOP + 4.2);
        overTime(pts, Math.max(...pts.map(p => Math.max(p.inc, p.exp, p.sav))), Math.min(0, ...pts.map(p => p.inc)), [['Income', 'var(--k-inc)', p => p.inc], ['Expenses', 'var(--k-rec)', p => p.exp], ['Savings', 'var(--k-sav)', p => p.sav], ['Left over', null, p => p.gap]], (p, x, band, Y) => {
          const w = Math.min(5, (band - 3) / 3), g = .5, f = k => k, a = x - w * 1.5 - g; P.column(a, Y(0), Y(p.inc), w, f('var(--k-inc)')); P.column(a + w + g, Y(0), Y(p.rec), w, f('var(--k-rec)'), !p.one); if (p.one) P.column(a + w + g, Y(p.rec) - (p.rec ? .4 : 0), Y(p.exp), w, f('var(--k-one)')); P.column(a + 2 * (w + g), Y(0), Y(p.sav), w, f('var(--k-sav)')); });
        takeaways([hiE.exp !== loE.exp ? `Expenses range from ${money(loE.exp)} (${peak(pts, p => p.exp, -1)}) to ${money(hiE.exp)} (${peak(pts, p => p.exp, 1)}).` : `Expenses are the same, ${money(hiE.exp)}, in every ${per}.`, `On average, ${money(round(sum(pts, p => p.exp) / pts.length))} is spent and ${money(round(sum(pts, p => p.sav) / pts.length))} saved each ${per}.`, short.length ? `Short: ${short.slice(0, 4).map(p => `${D.perName(p.m, true)} (${money(p.gap)})`).join(', ')}${short.length > 4 ? ` and ${short.length - 4} more` : ''}.` : `The most left over is ${money(hiG.gap)}, in ${peak(pts, p => p.gap, 1)}.`, `One-off items add ${money(sum(pts, p => p.one))} over the ${per}s shown.`],
          `Each ${per} has one column for income, one for expenses (recurring below, one-off on top) and one for savings. The table lists the same figures.`);
        note(src('Budget') + ` Items without a month count in every month, including months before the first dated entry.${pts.some(p => D.perMonths(p.m).at(-1) > now) ? ` Periods after ${monthName(now)} are planned.` : ''}`);
      }

      // categories
      if (b.spend.length) {
        const all = b.spend.length > 14 ? [...b.spend.slice(0, 13), { name: plural(b.spend.length - 13, 'other category', 'other categories'), val: sum(b.spend.slice(13), c => c.val), color: 'var(--in)', icon: 'tag', kids: [], rest: b.spend.slice(13) }] : b.spend, was = c => sum((c.rest || [c]).map(k => bp?.spend.find(x => x.name === k.name)?.val || 0)), down = bp && b.spend.map(c => ({ ...c, d: cents(c.val - was(c)) })).sort((x, y) => x.d - y.d)[0];
        const three = sum(b.spend.slice(0, 3), c => c.val);
        page(b.spend.length > 3 ? `Three of ${b.spend.length} categories make up ${whole(three, b.exp)} of expenses` : `${clip(top.name)} makes up ${whole(top.val, b.exp)} of expenses`, `Expenses by category, ${name}`, { t: 'Expenses by category', d: 'Size, share and change of each category' });
        show('Expenses by category', 'Largest first'); const sg = v => (v > 0 ? '+' : '') + money(v);
        table([{ t: 'Category', w: 44, draw: swatch }, { ...meter(all.reduce((m, c) => Math.max(m, c.val), 0), c => c.val, c => c.color), w: 42 }, { t: 'Amount', w: 24, a: 1, bold: true, get: c => money(c.val) }, { t: 'Of expenses', w: 20, a: 1, get: c => share(c.val, b.exp) }, { t: 'Of income', w: 20, a: 1, get: c => share(c.val, b.inc) }, ...(bp ? [{ t: 'Change vs ' + prevName, w: 30, a: 1, get: c => { const d = cents(c.val - was(c)); return d ? sg(d) : '–'; } }] : [])], all, L, TOP + 6, MAIN, { row: Math.min(11.5, 118 / (all.length + 1)), foot: ['Total', '', money(b.exp), share(b.exp, b.exp), share(b.exp, b.inc), ...(bp ? [b.exp === bp.exp ? '–' : sg(cents(b.exp - bp.exp))] : [])] });
        takeaways([`${clip(top.name)} is the largest category: ${money(top.val)}, of which ${clip(top.kids[0].name)} is ${money(top.kids[0].val)}.`, b.spend.length > 3 && `The smallest is ${clip(b.spend.at(-1).name)}, at ${money(b.spend.at(-1).val)}.`, bigUp?.d > 0 && `${clip(bigUp.name)} rose most since ${prevName}, by ${money(bigUp.d)}.`, down?.d < 0 && `${clip(down.name)} fell most, by ${money(-down.d)}.`, bp && !(bigUp?.d > 0) && !(down?.d < 0) && `No category changed since ${prevName}.`], 'Categories are Level 1 in the sheet. Savings are not an expense and have their own page.'); note(src('Budget') + later());

        // largest items
        const ten = b.items.slice(0, 12), topSum = sum(ten, i => i.a); let run = 0; const rows = ten.map((i, n) => ({ ...i, n: n + 1, cum: run = cents(run + i.a), color: B.hue(i.path[0]) }));
        page(b.items.length > ten.length ? `The ${ten.length} largest items cover ${whole(topSum, b.exp)} of expenses` : `${plural(b.items.length, 'item')} ${b.items.length === 1 ? 'makes' : 'make'} up all expenses`, `Largest expense items, ${name}`, { t: 'Largest expense items', d: 'The items where a change matters most' });
        show(b.items.length > ten.length ? `The ${ten.length} largest of ${b.items.length} expense items` : 'All expense items', 'The running share adds up the items from the top');
        table([{ t: '', w: 7, get: r => String(r.n), style: () => ({ color: SOFT }) }, { t: 'Item', w: 74, get: r => r.path.at(-1), bold: true, draw: (r, x, y, w, h) => { const a = text(r.path.at(-1), x + 1, y + h / 2 + 1.2, { size: 8.8, bold: true, max: w * .6 }); if (r.path.length > 1) text(r.path.slice(0, -1).join(' › '), x + a + 3, y + h / 2 + 1.2, { size: 7.5, color: SOFT, max: w - a - 5 }); } }, { ...meter(ten[0].a, r => r.a, r => r.color), w: 32 }, { t: 'Type', w: 19, get: r => r.rec ? 'Recurring' : 'One-off' }, { t: 'Amount', w: 23, a: 1, bold: true, get: r => money(r.a) }, { t: 'Running share', w: 22, a: 1, get: r => share(r.cum, b.exp) }], rows, L, TOP + 6, MAIN, { row: Math.min(9.4, 124 / rows.length) });
        const first = ten.find(i => !i.rec); takeaways([`${ten[0].path.at(-1)} alone is ${whole(ten[0].a, b.exp)} of expenses (${money(ten[0].a)}).`, ten.length > 3 && `The top three items add up to ${money(rows[2].cum)}, or ${share(rows[2].cum, b.exp)}.`, first ? `The largest one-off item is ${clip(first.path.at(-1))}, at ${money(first.a)}.` : 'All of these items are recurring.', b.items.length > ten.length && `The other ${b.items.length - ten.length} items add up to ${money(cents(b.exp - topSum))}.`], 'The colour of a bar is the colour of its category. The same item entered in several rows or months counts as one.'); note(src('Budget') + later());
      }

      // income
      if (b.who.length) {
        const lead = b.who[0], rows = b.who.flatMap(w => [{ head: true, name: w.name, w }, ...w.from.map(f => ({ name: f.name, val: f.val, w })), ...(w.ded ? [{ name: 'Deductions', val: -w.ded, w }] : [])]), cut = rows.length > 16 ? rows.slice(0, 16) : rows, main = b.who.flatMap(w => w.from.map(f => ({ ...f, who: w.name }))).sort((x, y) => y.val - x.val)[0];
        page(b.who.length > 1 && inc ? `The largest share of income, ${whole(lead.net, b.inc)}, is entered for “${clip(lead.name, 24)}”` : inc ? `Income is ${money(b.inc)}, all from one earner` : 'Deductions use up all income', `Income by earner and source, ${name}`, { t: 'Income by earner', d: 'Pay, deductions and what each earner brings in' });
        const base = b.who.every(w => w.net > 0) && b.who.length > 1; show('Income by earner and source', 'After deductions, with the sources of each earner'); if (base && b.who.length < 6) split(b.who.map((w, i) => ({ name: w.name, val: w.net, color: P.tint('var(--k-inc)', Math.max(.3, 1 - i * .4)) })), L, TOP + 8, MAIN, 10);
        table([{ t: 'Earner and source', w: 70, draw: (r, x, y, w, h) => text(r.name, x + (r.head ? 1 : 6), y + h / 2 + 1.2, { size: 8.8, bold: r.head, max: w - 8 }) }, { ...meter(Math.max(1, main?.val || 0), r => r.head ? 0 : Math.abs(r.val), r => r.val < 0 ? 'var(--in)' : 'var(--k-inc)'), w: 60 }, { t: 'Amount', w: 28, a: 1, get: r => money(r.head ? r.w.net : r.val), style: r => ({ bold: r.head }) }, { t: 'Of total income', w: 28, a: 1, get: r => r.head ? share(r.w.net, b.inc) : '' }], cut, L, base && b.who.length < 6 ? TOP + 34 : TOP + 6, MAIN, { row: Math.min(8, 86 / (cut.length + 1)), foot: ['Total income', '', money(b.inc), share(b.inc, b.inc)] });
        takeaways([`Gross income is ${money(b.gross)}.${b.ded ? ` Deductions take ${money(b.ded)}, or ${share(b.ded, b.gross)}.` : ' No deductions are entered.'}`, main && `The largest single source is ${clip(main.name)} (${clip(main.who, 24)}), at ${money(main.val)}.`, b.who.length > 1 && inc && lead.net / b.inc >= .5 && 'More than half of the plan depends on one earner.', bp && `Income is ${b.inc === bp.inc ? 'the same as' : `${money(Math.abs(cents(b.inc - bp.inc)))} ${b.inc > bp.inc ? 'higher' : 'lower'} than`} in ${prevName}.`, B.off.size && `Left out on the dashboard: ${[...B.off].join(', ')}.`], 'Deductions, such as taxes taken from pay, are subtracted before anything else. All shares in this report are of income after deductions.'); note(src('Budget') + (cut.length < rows.length ? ` ${rows.length - cut.length} more rows are not shown.` : '') + later());
      }

      // savings
      if (b.sav > 0) {
        const goals = b.saved.flatMap(c => c.kids.map(k => ({ ...k, color: 'var(--k-sav)' }))).sort((x, y) => y.val - x.val), list = goals.length > 10 ? [...goals.slice(0, 9), { name: plural(goals.length - 9, 'other goal'), val: sum(goals.slice(9), g => g.val) }] : goals, rate = pts.filter(p => p.inc > 0).map(p => ({ m: p.m, r: p.sav / p.inc * 100 }));
        page(`${inc ? whole(b.sav, b.inc) + ' of income' : money(b.sav)} is saved, ${goals.length < 2 ? 'all of it' : goals[0].val / b.sav > .5 ? 'most of it' : 'the largest part'} for ${clip(goals[0].name)}`, `Savings, ${name}`, { t: 'Savings', d: 'What is set aside, for what, and the savings rate' });
        show('Savings by goal', 'Largest first'); const rh = Math.min(9, 58 / (list.length + 1)), yb = table([{ t: 'Goal', w: 58, bold: true, get: g => g.name }, { ...meter(goals[0].val, g => g.val, 'var(--k-sav)'), w: 58 }, { t: 'Amount', w: 26, a: 1, bold: true, get: g => money(g.val) }, { t: 'Of savings', w: 22, a: 1, get: g => share(g.val, b.sav) }, { t: 'Of income', w: 22, a: 1, get: g => share(g.val, b.inc) }], list, L, TOP + 6, MAIN, { row: rh, foot: ['Total', '', money(b.sav), share(b.sav, b.sav), share(b.sav, b.inc)] });
        if (rate.length > 1) { const y = Math.max(yb + 12, TOP + 72); show('Savings rate by ' + per, 'Savings as a share of income', L, y); const x0 = L + 12, w = L + MAIN - x0, y0 = y + 12, h = BOTTOM - y0 - 6, s = step(Math.max(1, ...rate.map(r => r.r)) / 3), hi = Math.ceil(Math.max(...rate.map(r => r.r)) / s) * s, band = w / rate.length;
          for (let v = 0; v <= hi + 1e-9; v += s) { const yy = y0 + h - v / hi * h; line(x0, yy, L + MAIN, yy, v ? 'var(--line)' : SOFT, v ? .15 : .3); text(cents(v) + '%', x0 - 2, yy + 1, { size: 7.5, color: SOFT, align: 'right' }); }
          rate.forEach((r, i) => { const x = x0 + band * (i + .5), here = r.m === D.perOf(at), yy = y0 + h - r.r / hi * h; P.column(x - 3, y0 + h, yy, 6, here ? 'var(--k-sav)' : tint('var(--k-sav)', .45)); text(r.r.toFixed(1) + '%', x, yy - 1.4, { size: 7.5, bold: here, align: 'center' }); text(D.perName(r.m, true), x, y0 + h + 4.4, { size: 7.3, bold: here, align: 'center', max: band - .5 }); }); }
        const lo = [...rate].sort((x, y) => x.r - y.r)[0], hi = [...rate].sort((x, y) => y.r - x.r)[0]; takeaways([`${money(b.sav)} is set aside in ${name}${many > 1 ? `, ${money(round(b.sav / many))} a month on average` : ''}.`, goals.length > 1 && `${clip(goals[0].name)} receives ${share(goals[0].val, b.sav)} of savings.`, rate.length > 1 && hi.r - lo.r > .05 && `The savings rate moves between ${lo.r.toFixed(1)}% (${peak(rate, r => r.r, -1)}) and ${hi.r.toFixed(1)}% (${peak(rate, r => r.r, 1)}).`, b.gap > 0 && inc && `Saving what is left over as well would raise the rate to ${share(cents(b.sav + b.gap), b.inc)}.`], 'The savings rate is savings divided by income after deductions. Goals are Level 2 in the sheet.'); note(src('Budget') + later());
      }
    }

    // ================= real estate =================
    if (hasE) {
      section = 'Real Estate Cash Flow'; const inc = e.inc > 0, vs = k => ep ? change(e[k], ep[k]) : '', of = v => !v ? 'None' : inc ? share(v, e.inc) + ' of income' : '', big = [...costs].sort((x, y) => y.val - x.val)[0], fixed = `${plural(props.length, 'property', 'properties')}`;
      page(estateHead, `Real estate at a glance, ${name}`, { t: 'Real estate at a glance', d: 'Rent, costs and net cash flow of all properties' }); show('Totals for ' + name, ep ? `All properties, and the change from ${prevName}` : 'All properties'); const y1 = TOP + 8;
      tiles([{ label: 'Income', value: money(e.inc), icon: 'banknote', color: 'var(--k-inc)', note: e.lost ? `After ${money(e.lost)} lost rent` : fixed, more: vs('inc') }, ...E.COSTS.map(c => ({ label: c.head, value: money(e[c.k]), icon: c.icon, color: c.hue, note: of(e[c.k]), more: vs(c.k) })), { label: 'Net cash flow', value: money(e.net), icon: e.net < 0 ? 'triangle-alert' : 'wallet', solid: e.net < 0 ? BAD : TEAL, note: inc ? share(e.net, e.inc) + ' of income' : '', more: vs('net') }], y1, L, MAIN, 3, 27);
      if (costs.length) { const y2 = y1 + 71, parts = [...costs.map(c => ({ name: c.head, val: c.val, color: c.hue })), ...(e.net > 0 ? [{ name: 'Net cash flow', val: e.net, color: TEAL }] : [])]; show(e.net > 0 ? 'How property income is used' : 'What property costs are made of', e.net > 0 ? 'Share of income after lost rent' : 'Share of all property costs', L, y2); split(parts, L, y2 + 9, MAIN, 11); }
      takeaways([`${fixed} ${props.length === 1 ? 'brings' : 'bring'} in ${money(e.inc)} and ${props.length === 1 ? 'costs' : 'cost'} ${money(e.out)}.`, big && `${big.head} ${/s$/.test(big.head) ? 'are' : 'is'} the largest cost, at ${share(big.val, e.out)} of the total.`, inc && `Costs use ${share(e.out, e.inc)} of property income.`, e.lost > 0 && `Lost rent reduces income by ${money(e.lost)}.`, e.imp > 0 && `Without improvements, net cash flow would be ${money(cents(e.net + e.imp))}.`, many > 1 && `Net cash flow is ${money(round(e.net / many))} a month on average.`], 'Net cash flow is income after lost rent, minus running costs, taxes, mortgage payments and improvements. It is not taxable profit: mortgage payments include repayment of the loan.'); note(src('Real Estate') + ' Not included in the household budget.' + later());

      const one = E.props.length === 1, byCat = k => { const m = new Map(); for (const r of E.rows) if (r.k === k) { const v = r.a * ms.filter(x => E.hits(r, x)).length; if (v) { const n = r.cat; m.set(n, cents((m.get(n) || 0) + v)); } } return [...m].map(([name, val]) => ({ name, val })).sort((x, y) => y.val - x.val); };
      const srcs = props.filter(p => p.inc > 0).map(p => ({ name: p.name, val: p.inc, color: 'var(--k-inc)', note: p.lost ? `after ${money(p.lost)} lost rent` : '' })), over = sum(props.filter(p => p.inc < 0), p => -p.inc), cats = [...costs].sort((x, y) => y.val - x.val).map(c => ({ name: c.head, val: c.val, color: c.hue, icon: c.icon, kids: byCat(c.k) })); if (over) cats.push({ name: 'Lost rent above rent', val: over, color: BAD, kids: [], icon: 'triangle-alert' });
      if (cats.length || srcs.length) { page(big ? `${big.head} ${/s$/.test(big.head) ? 'take' : 'takes'} ${whole(big.val, e.out)} of all property costs` : 'No property costs are entered for this period', `Where the property money goes, ${name}`, { t: 'Where the property money goes', d: 'From each property to every type of cost' });
        show(`Cash flow from ${one ? 'rent' : 'each property'} to costs`, `The width of a band is in proportion to its amount. Shares are of ${e.net < 0 ? 'total costs' : 'income'}`, L, TOP, R - L); flow(srcs, cats, { name: e.net < 0 ? 'Income and shortfall' : 'Property income', val: Math.max(e.inc, e.out) }, e.net, 'Net cash flow'); note(src('Real Estate') + ' Small items are grouped as “others”.' + later()); }

      const pts = window12(E.months).map(m => ({ m, ...E.total(D.perMonths(m), '') }));
      if (pts.length > 1) {
        const neg = pts.filter(p => p.net < 0), hi = [...pts].sort((x, y) => y.net - x.net)[0], lo = [...pts].sort((x, y) => x.net - y.net)[0], C = E.COSTS.filter(c => pts.some(p => p[c.k]));
        page(neg.length ? `Net cash flow is negative in ${neg.length} of ${pts.length} ${per}s` : `Net cash flow is not negative in any ${per} shown`, `Property cash flow by ${per}`, { t: `Property cash flow by ${per}`, d: `Income, costs and net cash flow over ${pts.length} ${per}s` });
        show(`Income, costs and net cash flow by ${per}`, `${D.perName(pts[0].m, true)} to ${D.perName(pts.at(-1).m, true)}`); legend([['Income', 'var(--k-inc)'], ...C.map(c => [c.head, c.hue]), ['Net', 'var(--ink)', 1]], L, TOP + 8.6);
        overTime(pts, Math.max(0, ...pts.map(p => Math.max(p.inc, p.net))), Math.min(0, ...pts.map(p => Math.min(-p.out, p.inc, p.net))), [['Income', 'var(--k-inc)', p => p.inc], ['Costs', 'var(--in)', p => -p.out], ['Net', null, p => p.net]], (p, x, band, Y) => { const w = Math.min(8, band * .5); P.column(x - w / 2, Y(0), Y(p.inc), w, 'var(--k-inc)'); let t = 0; const l = C.filter(c => p[c.k] > 0); l.forEach((c, i) => { const a = Y(-t) + .35; t += p[c.k]; const z = Y(-t); if (z - a > .1) P.column(x - w / 2, a, z, w, c.hue, i === l.length - 1); }); },
          (X, Y) => { pts.forEach((p, i) => { if (i) line(X(i - 1), Y(pts[i - 1].net), X(i), Y(p.net), 'var(--ink)', .5); }); pts.forEach((p, i) => { doc.setFillColor(...P.col('var(--ink)')); doc.setDrawColor(255, 255, 255); doc.setLineWidth(.4); doc.circle(X(i), Y(p.net), 1.2, 'FD'); }); });
        takeaways([hi.net !== lo.net ? `Net cash flow ranges from ${money(lo.net)} (${peak(pts, p => p.net, -1)}) to ${money(hi.net)} (${peak(pts, p => p.net, 1)}).` : `Net cash flow is ${money(hi.net)} in every ${per}.`, `The average is ${money(round(sum(pts, p => p.net) / pts.length))} a ${per}.`, `Over the ${pts.length} ${per}s shown, properties ${sum(pts, p => p.net) < 0 ? 'cost' : 'return'} ${money(Math.abs(sum(pts, p => p.net)))} in total.`, sum(pts, p => p.lost) > 0 && `Lost rent comes to ${money(sum(pts, p => p.lost))} over the same time.`], `Income stands above the line and costs below it. The dark line is what remains. Quarterly and yearly bills fall in the month they are due, which explains many of the dips.`); note(src('Real Estate') + (pts.some(p => D.perMonths(p.m).at(-1) > now) ? ` Periods after ${monthName(now)} are expected amounts.` : ''));
      }

      // properties
      const order = [...props].sort((x, y) => y.net - x.net), most = 14, shown = order.slice(0, most);
      if (props.length > 1) { page(losing.length ? `${plural(losing.length, 'property has', 'properties have')} a negative cash flow` : `${clip(best.name)} contributes the most, ${money(best.net)}`, `Cash flow by property, ${name}`, { t: 'Cash flow by property', d: 'Income, costs and net cash flow of each property' }); show('Income, costs and net cash flow by property', 'Highest net cash flow first');
        const z = v => v ? money(v) : '–', C = E.COSTS, yb = table([{ t: 'Property', w: 40, bold: true, get: p => p.name }, { t: 'Income', w: 21, a: 1, get: p => z(p.inc) }, ...C.map(c => ({ t: c.head, w: c.k === 'imp' ? 24 : 20, a: 1, get: p => z(p[c.k]) })), { t: 'Net cash flow', w: 21, a: 1, bold: true, get: p => money(p.net), style: p => ({ color: p.net < 0 ? BAD : 'var(--ink)' }) }, { t: 'Net of income', w: 18, a: 1, get: p => share(p.net, p.inc) }], shown, L, TOP + 6, MAIN, { row: Math.min(8.5, 62 / (shown.length + 1)), size: 8.2, foot: ['Total', ...['inc', ...C.map(c => c.k), 'net'].map(k => money(e[k])), share(e.net, e.inc)] });
        const y = Math.max(yb + 14, TOP + 60), few = order.slice(0, 7); show('Net cash flow by property', few.length < order.length ? `The ${few.length} highest` : '', L, y); const zero = few.some(p => p.net < 0) ? L + 48 + (MAIN - 70) * (Math.max(0, ...few.map(p => -p.net)) / (Math.max(0, ...few.map(p => -p.net)) + Math.max(0, ...few.map(p => p.net)))) : L + 48, unit = (MAIN - 70) / (Math.max(0, ...few.map(p => -p.net)) + Math.max(0, ...few.map(p => p.net)) || 1), rh = Math.min(11, (BOTTOM - y - 8) / few.length); few.forEach((p, i) => { const yy = y + 8 + i * rh, w = Math.abs(p.net) * unit; text(p.name, L, yy + rh / 2 + 1, { size: 8.8, bold: true, max: 44 }); if (w) rect(p.net < 0 ? zero - w : zero, yy + rh / 2 - 2, w, 4, p.net < 0 ? BAD : TEAL, .8); text(money(p.net), p.net < 0 ? zero + 1.5 : zero + w + 1.5, yy + rh / 2 + 1, { size: 8.5 }); }); line(zero, y + 7, zero, y + 8 + few.length * rh, SOFT, .3);
        takeaways([`${clip(best.name)} has the highest net cash flow, ${money(best.net)}${best.inc > 0 ? `, or ${share(best.net, best.inc)} of its income` : ''}.`, losing[0] ? `${clip(losing[0].name)} is the weakest, at ${money(losing[0].net)}.` : 'Every property pays for itself in this period.', ...order.filter(p => p.lost).slice(0, 2).map(p => `${clip(p.name)} loses ${money(p.lost)} of rent.`), ...order.filter(p => p.imp).slice(0, 2).map(p => `${clip(p.name)} has ${money(p.imp)} of improvements, usually a one-off.`)], '“Net of income” is the part of the rent that remains after all costs. It makes properties of different size comparable.'); note(src('Real Estate') + (order.length > most ? ` ${order.length - most} more properties are in the total but not listed.` : '') + later()); }
    }

    // ================= every item =================
    if (wantItems) {
      section = 'Item lists';
      const lists = (heads, data, cols, t, d, tab) => { const per = 21; for (let i = 0, n = Math.ceil(data.length / per); i < n; i++) { page(heads, `${t}, ${name}${n > 1 ? ` (${i + 1} of ${n})` : ''}`, i ? null : { t, d }); table(cols, data.slice(i * per, i * per + per), L, TOP - 5, R - L, { row: 6.3, size: 8.4 }); note(src(tab) + later()); } };
      if (b && has) { const ty = r => r.ded ? 'Deduction' : r.inc ? 'Income' : r.sav ? 'Savings' : 'Expense', rank = { Income: 0, Deduction: 1, Expense: 2, Savings: 3 }, val = r => r.ded ? -r.a : r.a, order = b.cats.map(c => c.name), data = [...b.use].sort((x, y) => rank[ty(x)] - rank[ty(y)] || (x.inc ? x.who.localeCompare(y.who) : order.indexOf(x.path[0]) - order.indexOf(y.path[0])) || x.path.join('\u0001').localeCompare(y.path.join('\u0001')));
        lists(`${plural(data.length, 'budget item')} ${data.length === 1 ? 'counts' : 'count'} in ${name}`, data, [{ t: 'Type', w: 24, get: ty }, { t: 'Earner', w: 32, get: r => r.inc ? r.who : '' }, { t: 'Item', w: 118, bold: true, get: r => r.path.join(' › ') || 'Income' }, { t: 'When', w: 34, get: r => r.m ? monthName(r.m) : 'Every month' }, { t: 'Frequency', w: 24, get: r => r.inc || r.sav ? '' : r.rec ? 'Recurring' : 'One-off' }, { t: `Amount in ${name}`, w: 33, a: 1, get: r => money(val(r)) }], 'Budget items', 'Every budget item behind the figures', 'Budget'); }
      if (hasE) { const ty = r => E.TYPES.find(t => t.k === r.k), data = E.rows.map(r => ({ ...r, n: ms.filter(m => E.hits(r, m)).length })).filter(r => r.n && r.a).sort((x, y) => E.props.indexOf(x.prop) - E.props.indexOf(y.prop) || E.TYPES.indexOf(ty(x)) - E.TYPES.indexOf(ty(y)) || x.cat.localeCompare(y.cat));
        lists(`${plural(data.length, 'real estate item')} ${data.length === 1 ? 'counts' : 'count'} in ${name}`, data, [{ t: 'Property', w: 52, bold: true, get: r => r.prop }, { t: 'Type', w: 27, get: r => ty(r).name }, { t: 'Category', w: 42, get: r => r.cat }, { t: 'When', w: 58, get: r => E.when(r) }, { t: 'Repeats', w: 20, get: r => r.rep }, { t: 'Note', w: 36, get: r => r.note }, { t: `Amount in ${name}`, w: 30, a: 1, get: r => money(cents((r.k === 'inc' ? r.a : -r.a) * r.n)) }], 'Real estate items', 'Every property item behind the figures', 'Real Estate'); }
    }

    // ================= definitions =================
    section = 'Definitions and method';
    { page('How the figures in this report are worked out', 'Terms, method and the checks behind “Points to review”', { t: 'Definitions and method', d: 'What each term means and how figures are worked out' });
      const defs = [['Period', `${name}${many > 1 ? ` (${span})` : ''}. A quarter or year always covers its whole calendar period, including months still to come.`], ['Total income', 'Income of the earners switched on in the dashboard, minus deductions such as taxes taken from pay.'], ['Recurring and one-off', 'The Frequency column decides. If it is blank, an item is recurring when it has no month or is entered for more than one month.'], ['Savings rate', 'Savings divided by total income.'], ['Left over', 'Total income minus expenses and savings. Below zero it is a shortfall.'],
        ...(E ? [['Property income', 'Rent and other income of a property, minus lost rent such as vacancy.'], ['Net cash flow', 'Property income minus running costs, taxes, mortgage payments and improvements. Items count in the months they are due.']] : []), ['Comparison', `${prevName} is the period just before. It is shown only if entries go back that far.`], ['Rounding', 'Shares are rounded, so they may not add up to exactly 100%.']];
      const w = (R - L - 12) / 2; let y = TOP - 1; text('Terms', L, y, { size: 11, bold: true, color: TEAL }); y += 6; for (const [t, d] of defs) { text(t, L, y, { size: 9, bold: true, max: 36 }); y = Math.max(y + 4.4, para(d, L + 38, y, w - 38, { size: 8.8 })); line(L, y - 1.4, L + w, y - 1.4); y += 3; }
      const x = L + w + 12; y = TOP - 1; text('Checks behind “Points to review”', x, y, { size: 11, bold: true, color: TEAL }); y += 6;
      const checks = [...(b ? ['Expenses and savings are higher than income, or no savings are entered.', 'At least 5% of income is left over.', 'One category takes 35% or more of expenses.', 'The category that grew most rose by at least 2% of all expenses.', 'One-off items are 10% or more of expenses.', 'One of several earners brings in 65% or more of income.'] : []), ...(E ? ['Net cash flow of all properties or of one property is below zero.', 'Rent is lost to vacancy, unpaid rent or a discount.', 'Costs use 80% or more of property income.', 'Improvements are 20% or more of property costs.'] : []), 'A row in the sheet could not be counted.'];
      for (const c of checks) { rect(x, y - 2.1, 1.4, 1.4, TEAL); y = para(c, x + 4, y, w - 4, { size: 8.8 }) + 1.3; }
      y += 4; text('Data', x, y, { size: 11, bold: true, color: TEAL }); y += 6; const bads = [b && B.bad.length && `${plural(B.bad.length, 'budget row')} left out`, E && E.bad.length && `${plural(E.bad.length, 'real estate row')} left out`].filter(Boolean);
      para(`${cap(D.source())}. ${bads.length ? bads.join(', ') + ' because a value is missing or not readable.' : 'All rows were readable.'}${b && B.off.size ? ` Income of ${[...B.off].join(', ')} is left out by choice.` : ''} The report was made by the dashboard in the browser from the entries as they were at that moment. It has not been checked against bank statements.`, x, y, w, { size: 8.8 });
    }

    // ================= contents, and the foot of every page =================
    doc.setPage(tocPage); text('Contents', L, 26, { size: 26, bold: true, color: DEEP }); text(`${title}, ${name}`, L, 33, { size: 10.5, color: SOFT });
    { const secs = [...new Set(contents.map(c => c.section))], gaps = secs.length * 4, rowH = Math.min(9, (BOTTOM - 44 - gaps) / contents.length); let y = 44; line(L, y, R, y, 'var(--ink)', .35);
      for (const s of secs) { contents.filter(c => c.section === s).forEach((c, i) => { const m = y + rowH / 2 + 1.3; if (!i) text(s, L, m, { size: 10, bold: true, color: TEAL, max: 62 }); text(c.t, L + 66, m, { size: 10.5, bold: true, max: 76 }); text(c.d, L + 146, m, { size: 9.5, color: SOFT, max: 100 }); text(String(c.n), R, m, { size: 10.5, bold: true, align: 'right' }); doc.link(L, y, R - L, rowH, { pageNumber: c.n }); y += rowH; }); y += 2; line(L, y, R, y); y += 2; } }
    const pages = doc.getNumberOfPages(); for (let i = 2; i <= pages; i++) { doc.setPage(i); line(L, 200, R, 200); text(`${title}  |  ${name}`, L, 204.5, { size: 7.5, color: SOFT }); text('Personal and confidential', W / 2, 204.5, { size: 7.5, color: SOFT, align: 'center' }); text(String(i), R, 204.5, { size: 8.5, bold: true, align: 'right' }); }
    P.done(); const tag = many === 12 ? ms[0].slice(0, 4) : many === 3 ? `${ms[0].slice(0, 4)}-Q${Math.ceil(+ms[0].slice(5) / 3)}` : ms[0];
    return { blob: doc.output('blob'), file: `Household-finance-review-${tag}.pdf`, pages, skipped: [wantBudget && !b && 'budget', wantEstate && !E && 'real estate'].filter(Boolean) };
  }
  return { build };
};
