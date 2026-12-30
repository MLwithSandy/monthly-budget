/**
 * The other ways to draw the money flow: steps, map and ring. index.html draws the flow itself and passes in the helpers.
 * Each one shows a part of the budget, x.root: all of it, or what is inside one item. V is the same description that the flow gets.
 */
window.Charts = D => {
  const { h, el, ic, pct, fmt, tip, SEP } = D;
  const hide = () => { document.getElementById('tip').style.display = 'none'; };

  // what the three have in common: the categories from large to small, then what is left, each with what a click and the pointer do
  function parts(x) {
    const { V, root, whole, inc, gap } = x, val = fmt(x);
    const one = n => ({ n, name: n.name, v: n.val, color: n.color, icon: V.iconOf(n.name), say: x.trail(n), go: () => V.pick(n) });
    // inside one category everything has its colour, so there the items go from strong to pale
    const list = n => n.kids.filter(k => k.path !== 'pool' + SEP + '\u0002').sort((a, b) => b.val - a.val).map(one).map((p, i) => whole || n !== root ? p : { ...p, color: `color-mix(in oklab,${p.color} ${Math.max(34, 100 - i * 17)}%,var(--bg))` });
    const rest = whole && gap ? { name: gap < 0 ? 'Shortfall' : V.end, v: Math.abs(gap), color: gap < 0 ? 'var(--bad)' : 'var(--done)', icon: gap < 0 ? 'triangle-alert' : 'piggy-bank', say: gap < 0 ? 'Shortfall' : V.end, rest: true } : null;
    return { val, list, items: list(root), rest, share: x.other };
  }
  // a part of a diagram: a button, or plain when there is nothing to edit behind it
  function part(p, val, cls, ...kids) {
    const b = h(p.go ? 'button' : 'div', cls + (p.go ? ' n k' : ''), ...kids);
    if (p.go) { b.type = 'button'; b.onclick = () => { hide(); p.go(); }; } else b.setAttribute('role', 'img');
    b.setAttribute('aria-label', `${p.say}, ${val(p.v)}`); b.style.setProperty('--k', p.color); tip(b, p.v, p.say, p.more);
    return b;
  }

  /* Money steps: starts at income and steps down to what is left, below zero if there is a shortfall. Upright with room for the names, otherwise one row for each step. */
  function steps(x) {
    const { V, root, whole, inc, gap, src } = x, { val, items, rest, share } = parts(x);
    const from = whole ? { name: V.title, v: inc, color: 'var(--deep)', icon: 'wallet', say: V.total, go: V.pickInc, more: src.length > 1 ? src.map(w => `${w.name} ${val(w.val)}`).join(', ') : ' ' }
      : { name: root.name, v: root.val, color: 'var(--deep)', icon: V.iconOf(root.name), say: x.trail(root), go: () => V.pick(root) };
    let at = from.v; const all = [{ ...from, a: from.v, b: 0, end: from.v }, ...items.map(p => { const a = at; at -= p.v; return { ...p, a, b: at, end: at, minus: true }; }), ...(rest ? [{ ...rest, a: Math.max(gap, 0), b: Math.min(gap, 0) }] : [])];
    const top = Math.max(...all.map(p => p.a), 0), low = Math.min(...all.map(p => p.b), 0), span = top - low || 1, pos = v => (top - v) / span * 100;
    const up = x.w / all.length >= Math.max(88, ...all.map(p => D.wide('−' + val(p.v), '600 15px') + 8)), box = h('div', 'steps ' + (up ? 'up' : 'rows'));
    all.forEach((p, i) => {
      const bar = h('i', 'bar'), track = h('span', 'track', bar), am = h('span', 'am', (p.minus ? '−' : '') + val(p.v)), nm = h('span', 'nm', ic(p.icon), h('span', '', p.name)), start = pos(p.a), size = Math.max((p.a - p.b) / span * 100, .5);
      if (up) {
        bar.style.top = start + '%'; bar.style.height = size + '%'; am.style.bottom = 100 - start + '%'; track.append(am);
        if (i < all.length - 1 && p.end != null) { const l = h('i', 'join'); l.style.top = pos(p.end) + '%'; track.append(l); }
        box.append(part(p, val, 'step1', track, nm, h('small', '', i || !whole ? share(p.v) : '')));
      } else {
        bar.style.right = start + '%'; bar.style.width = size + '%';
        if (low < 0) { const z = h('i', 'zero'); z.style.right = pos(0) + '%'; track.append(z); }
        box.append(part(p, val, 'step1', nm, am, track));
      }
    });
    if (up) { const z = h('i', 'base'); z.style.setProperty('--at', pos(0) / 100); box.append(z); }
    x.box.replaceChildren(box);
  }

  // cuts a rectangle into tiles whose areas follow the amounts, as close to squares as they go
  function tiles(items, x, y, w, hh) {
    const k = w * hh / items.reduce((t, i) => t + i.v, 0), out = []; let left = items.filter(i => i.v > 0).sort((a, b) => b.v - a.v);
    while (left.length && w > 0 && hh > 0) {
      const side = Math.min(w, hh); let n = 0, sum = 0, best = Infinity;
      while (n < left.length) { const s = sum + left[n].v * k, worst = Math.max(side * side * left[0].v * k / s / s, s * s / (side * side * left[n].v * k)); if (worst > best) break; best = worst; sum = s; n++; }
      const deep = sum / side; let o = 0;
      for (const i of left.slice(0, n)) { const e = i.v * k / deep; out.push(w >= hh ? [i, x, y + o, deep, e] : [i, x + o, y, e, deep]); o += e; }
      if (w >= hh) { x += deep; w -= deep; } else { y += deep; hh -= deep; }
      left = left.slice(n);
    }
    return out;
  }
  /* Budget map: a tile for each category with its items as smaller tiles inside. */
  function map(x) {
    const { val, list, items, rest } = parts(x), W = x.w, H = W < 560 ? Math.round(W * 1.9) : Math.max(440, Math.min(640, Math.round(W * .62))), box = h('div', 'map'), check = [];
    const put = (e, a, b, w, hh, g) => { e.style.cssText += `;left:${a + g}px;top:${b + g}px;width:${Math.max(1, w - 2 * g)}px;height:${Math.max(1, hh - 2 * g)}px`; box.append(e); check.push(e); };
    box.style.height = H + 'px';
    const shown = [...items, ...(rest && x.gap > 0 ? [rest] : [])];
    if (shown.length) for (const [p, a, b, w, hh] of tiles(shown, 0, 0, W, H)) {
      const kids = p.n ? list(p.n) : [], wide = w > 180, head = wide ? 32 : 50, e = part(p, val, 'cat', h('span', 'tx', h('span', 'nm', p.name), h('b', '', val(p.v)))), room = kids.length && w > 44 && hh > head + 26;
      e.classList.toggle('wide', wide); if (room) e.style.setProperty('--head', head + 'px'); put(e, a, b, w, hh, 2.5);
      if (room) for (const [q, c, d, u, v] of tiles(kids, a + 12, b + head + 2, w - 18, hh - head - 8)) put(part(q, val, 'item', h('span', 'tx', h('span', 'nm', q.name), h('b', '', val(q.v)))), c, d, u, v, 1.5);
    }
    x.box.replaceChildren(box, ...(x.whole ? [x.sums()] : []));
    // text that does not fit its tile gets smaller, then goes; the tile keeps its name for the pointer and for screen readers
    const over = e => { const t = e.firstChild, r = e.getBoundingClientRect(), s = t.getBoundingClientRect(), head = parseFloat(e.style.getPropertyValue('--head')) || r.height; return t.scrollWidth > t.clientWidth + 1 || s.height > Math.min(head, r.height) + 1 || [...t.children].some(c => c.scrollWidth > c.clientWidth + 1); };
    for (const c of ['small', 'mute']) check.filter(over).forEach(e => e.classList.add(c));
  }

  /* Budget ring: categories inside, their items outside. With room the items are named beside it, otherwise the categories are listed below. */
  function ring(x) {
    const { V, root, whole, inc, out, gap } = x, { val, list, items, rest, share } = parts(x), named = x.w >= 760, W = named ? Math.min(x.w, 900) : Math.min(x.w, 420), H = named ? 540 : W;
    const cx = W / 2, cy = H / 2, R2 = named ? Math.min(218, W / 2 - 185) : W / 2 - 4, R1 = R2 * .81, R0 = R2 * .47, all = [...items, ...(rest && gap > 0 ? [rest] : [])], total = all.reduce((t, p) => t + p.v, 0) || 1;
    const at = (r, a) => [cx + r * Math.sin(a), cy - r * Math.cos(a)], svg = el('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': 'Ring' }), texts = [], lab = [];
    const arc = (r, R, a, b) => { b = Math.min(b, a + 2 * Math.PI - .0001); const l = b - a > Math.PI ? 1 : 0; return `M${at(R, a)}A${R},${R} 0 ${l} 1 ${at(R, b)}L${at(r, b)}A${r},${r} 0 ${l} 0 ${at(r, a)}Z`; };
    const slice = (p, cls, d) => { const e = el('path', { class: cls + (p.go ? ' n k' : ''), d, tabindex: p.go ? 0 : -1, role: p.go ? 'button' : 'img', 'aria-label': `${p.say}, ${val(p.v)}` }); e.style.setProperty('--k', p.color); tip(e, p.v, p.say);
      if (p.go) { const go = () => { hide(); p.go(); }; e.addEventListener('click', go); e.addEventListener('keydown', k => { if (k.key === 'Enter' || k.key === ' ') { k.preventDefault(); go(); } }); } svg.append(e); return e; };
    let a = 0;
    for (const p of all) {
      const b = a + p.v / total * 2 * Math.PI, m = (a + b) / 2, e = slice(p, 'in1', arc(R0, R1 - 2, a, b)), kids = p.n ? list(p.n) : []; let q = a;
      for (const k of kids) { const z = q + k.v / total * 2 * Math.PI; slice(k, 'out1', arc(R1 + 1, R2, q, z)); lab.push({ a: (q + z) / 2, r: R2, t: k.name, v: k.v }); q = z; }
      // the name goes inside if all four corners of the text lie within the slice
      const [mx, my] = at((R0 + R1) / 2, m), w = Math.max(D.wide(p.name, '700 14px'), D.wide(val(p.v), '500 14px')) / 2 + 3, fits = [[-w, -17], [w, -17], [-w, 17], [w, 17]].every(([i, j]) => { const X = mx + i - cx, Y = my + j - cy, r = Math.hypot(X, Y); let t = Math.atan2(X, -Y); if (t < 0) t += 2 * Math.PI; return r > R0 && r < R1 && t > a && t < b; });
      if (named && fits) texts.push([e, mx, my, p]); else lab.push({ a: m, r: kids.length ? R2 : R1, t: p.name, v: p.v, cat: true });
      a = b;
    }
    x.box.replaceChildren(h('div', 'ring', svg));
    for (const [e, X, Y, p] of texts) {
      const c = D.rgb(getComputedStyle(e).fill).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4), light = .2126 * c[0] + .7152 * c[1] + .0722 * c[2] > .24, f = `fill:${light ? '#101d1f' : '#fff'}`;
      svg.append(el('text', { x: X, y: Y - 3, class: 't1', style: f + ';font-weight:700' }, p.name), el('text', { x: X, y: Y + 14, class: 't1', style: f }, val(p.v)));
    }
    if (named) for (const side of [1, -1]) {
      // as many names as fit beside the ring, categories and large items first, spread so that none overlap
      const step = 23, l = lab.filter(o => (Math.sin(o.a) >= 0 ? 1 : -1) === side).sort((p, q) => !!q.cat - !!p.cat || q.v - p.v).slice(0, Math.floor((H - 20) / step)).filter(o => o.cat || o.v / total > .011).map(o => ({ ...o, y: cy - (R2 + 26) * Math.cos(o.a) })).sort((p, q) => p.y - q.y || side * (p.a - q.a));
      l.forEach((o, i) => { o.y = Math.max(o.y, i ? l[i - 1].y + step : 14); });
      for (let i = l.length - 1; i >= 0; i--) l[i].y = Math.min(l[i].y, i < l.length - 1 ? l[i + 1].y - step : H - 12);
      const ex = cx + side * (R2 + 40), room = W / 2 - R2 - 48;
      for (const o of l) {
        let t = o.t; const v = val(o.v), f = (o.cat ? 700 : 400) + ' 14px', max = room - D.wide(v, '600 14px') - 8; if (D.wide(t, f) > max) { while (t && D.wide(t + '…', f) > max) t = t.slice(0, -1); t = t.trimEnd() + '…'; }
        const s = el('text', { x: ex + side * 6, y: o.y + 5, 'text-anchor': side > 0 ? 'start' : 'end', style: o.cat ? 'font-weight:700' : '' }, t + ' '); s.append(el('tspan', { 'font-weight': 600 }, v));
        svg.append(el('path', { class: 'lead', d: `M${at(o.r + 1, o.a)}L${at(R2 + 18, o.a)}L${ex},${o.y}` }), s);
      }
    }
    // the middle says what the whole ring stands for
    const mid = !whole ? [root.name, val(root.val), share(root.val)] : gap < 0 ? [V.spent, val(out), 'More than income'] : [V.title, val(inc), gap ? `${V.end} ${pct(gap, inc)}` : ''], big = Math.min(named ? 30 : 24, (R0 * 1.7) / D.wide(mid[1], '700 10px') * 10);
    const fit = t => { let s = 14; while (s > 9 && D.wide(t, `500 ${s}px`) > R0 * 1.62) s -= .5; return s; };
    svg.append(el('text', { x: cx, y: cy - 20, class: 't1', style: `font-size:${fit(mid[0])}px` }, mid[0]), el('text', { x: cx, y: cy + 9, class: 't1', style: `font-size:${big}px;font-weight:700` }, mid[1]), el('text', { x: cx, y: cy + 31, class: 't1', style: `font-size:${fit(mid[2])}px;fill:var(--soft)` }, mid[2]));
    if (!named) x.box.append(h('div', 'legend', ...all.filter(p => !p.rest || !whole).map(p => part(p, val, 'lg', h('i'), h('span', 'nm', p.name), h('span', 'am', val(p.v))))));
    if (whole) x.box.append(x.sums());
  }
  return { steps, map, ring };
};
