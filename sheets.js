/**
 * Google sign-in, and reading and saving the budget sheet, straight from the browser.
 * Requests go from this page to Google as the person who signed in, so they reach only sheets that person can open.
 * The access token is kept in memory only: every visit, and every reload, asks for the Google account again.
 */
window.BudgetSheets = (() => {
  const TAB = 'Budget';
  const COLS = ['Month', 'Type', 'Who', 'Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5', 'Level 6', 'Level 7', 'Amount', 'Frequency'];
  const MONTH = 0, AMOUNT = 10, FREQ = 11; // Frequency is optional in the sheet; it is added the first time it is needed
  const SHEETS = 'https://www.googleapis.com/auth/spreadsheets';
  const API = 'https://sheets.googleapis.com/v4/spreadsheets/';
  let token = '', expires = 0, email = '';

  /** Must start from a click, because Google opens a window. */
  function signIn() {
    if (token && Date.now() < expires) return Promise.resolve();
    if (!window.google?.accounts?.oauth2) return Promise.reject(new Error('Google sign-in did not load. Check your connection or ad blocker, then reload the page.'));
    return new Promise((ok, no) => {
      google.accounts.oauth2.initTokenClient({
        client_id: window.BUDGET_CLIENT_ID,
        scope: 'openid email profile ' + SHEETS,
        callback: r => {
          if (r.error) return no(new Error(r.error === 'access_denied' ? 'Google sign-in was declined.' : 'Google sign-in failed: ' + (r.error_description || r.error)));
          if (!google.accounts.oauth2.hasGrantedAllScopes(r, SHEETS)) return no(new Error('Access to Google Sheets was not ticked. Sign in again and allow it.'));
          token = r.access_token;
          expires = Date.now() + (Number(r.expires_in) - 60) * 1000;
          ok();
        },
        error_callback: e => no(new Error(e.type === 'popup_closed' ? 'The Google sign-in window was closed.' :
          e.type === 'popup_failed_to_open' ? 'The browser blocked the Google sign-in window. Allow pop-ups for this page and try again.' : 'Google sign-in failed.'))
      }).requestAccessToken(email ? { prompt: '', login_hint: email } : { prompt: 'select_account' });
    });
  }

  const forget = () => { token = ''; expires = 0; email = ''; };

  async function api(url, body) {
    const r = await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + token, ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body)
    });
    if (r.ok) return r.json();
    if (r.status === 401) { token = ''; throw new Error('Your Google sign-in has expired. Try again to sign in.'); }
    const why = (await r.json().catch(() => ({}))).error?.message || 'error ' + r.status;
    if (/has not been used|is disabled/i.test(why)) throw new Error('The Google Sheets API is not turned on for this dashboard yet.');
    if (r.status === 403 || r.status === 404) throw new Error('Google could not open or change that sheet with this account. Check the link, and that the sheet is shared with you. (' + why + ')');
    throw new Error(why);
  }

  async function whoami() {
    const w = await api('https://openidconnect.googleapis.com/v1/userinfo');
    email = w.email || '';
    return { name: w.name || '', email };
  }

  function idOf(link) {
    const m = /\/spreadsheets\/(?:u\/\d+\/)?d\/([\w-]{20,})/.exec(String(link));
    if (!m || m[1] === 'e') throw new Error('That is not a Google Sheet link.');
    return m[1];
  }
  const a1 = title => "'" + title.replace(/'/g, "''") + "'";
  const book = id => api(API + id + '?fields=spreadsheetUrl,properties.title,sheets.properties');

  /** Uses the tab named Budget if it has the headings, otherwise the first tab that does. */
  async function open(link) {
    const id = idOf(link), b = await book(id);
    const tabs = b.sheets.map(s => s.properties).filter(p => p.gridProperties?.rowCount).sort((x, y) => (y.title === TAB) - (x.title === TAB));
    const q = new URLSearchParams(tabs.map(p => ['ranges', a1(p.title) + '!1:1']));
    const heads = tabs.length ? (await api(API + id + '/values:batchGet?' + q)).valueRanges : [];
    for (let i = 0; i < tabs.length; i++) {
      const head = (heads[i].values?.[0] || []).map(h => String(h).trim().toLowerCase());
      const at = COLS.map(c => head.indexOf(c.toLowerCase()));
      if (at.every((c, j) => c >= 0 || j === FREQ)) return { id, at, tab: tabs[i], url: b.spreadsheetUrl, name: b.properties.title };
    }
    throw new Error('NOTAB');
  }

  const values = async (t, render) => (await api(API + t.id + '/values/' + encodeURIComponent(a1(t.tab.title)) +
    '?valueRenderOption=' + render + '&dateTimeRenderOption=SERIAL_NUMBER')).values || [];

  // Real dates arrive as days since 30 Dec 1899
  const asMonth = x => typeof x === 'number' && x > 20000 && x < 80000 ? new Date(Date.UTC(1899, 11, 30) + x * 864e5).toISOString().slice(0, 7) : String(x).trim();
  const cell = (x = '', i) => i === MONTH ? asMonth(x) : i === AMOUNT && typeof x === 'number' ? x : String(x).trim();

  function parse(t, grid) {
    const rows = grid.slice(1).map((r, i) => ({ row: i + 2, v: t.at.map((c, j) => c < 0 ? '' : cell(r[c], j)) })).filter(r => r.v.some(x => x !== ''));
    return { rows, url: t.url, name: t.name };
  }
  const read = async t => parse(t, await values(t, 'UNFORMATTED_VALUE'));

  // Text is written as literal text, so nothing typed on the page can turn into a formula or a date
  const put = (sheetId, row, col, x, text) => ({
    updateCells: {
      start: { sheetId, rowIndex: row, columnIndex: col },
      rows: [{ values: [{ userEnteredValue: x === '' ? {} : typeof x === 'number' ? { numberValue: x } : { stringValue: x }, ...(text && { userEnteredFormat: { numberFormat: { type: 'TEXT' } } }) }] }],
      fields: 'userEnteredValue' + (text ? ',userEnteredFormat.numberFormat' : '')
    }
  });

  function check(v) {
    if (v.length !== COLS.length) throw new Error('The item is incomplete.');
    if (v.some((x, i) => i !== AMOUNT && (typeof x !== 'string' || /^\s*=/.test(x)))) throw new Error('Names cannot start with an equals sign.');
    if (/^note/i.test(v[1]) && v[AMOUNT] === '') return;
    if (typeof v[AMOUNT] !== 'number' || !(v[AMOUNT] >= 0) || !isFinite(v[AMOUNT])) throw new Error('Amount must be a positive number.');
  }

  /** ops: [{row, was, now}]. row 0 adds a row; now null deletes one. All are checked first, then sent as one all-or-nothing update. */
  async function save(link, ops) {
    const t = await open(link), sheetId = t.tab.sheetId, size = t.tab.gridProperties;
    const [grid, raw] = await Promise.all([values(t, 'UNFORMATTED_VALUE'), values(t, 'FORMULA')]);
    const live = new Map(parse(t, grid).rows.map(r => [r.row, r.v]));
    for (const op of ops) {
      if (op.row && JSON.stringify(live.get(op.row)) !== JSON.stringify(op.was)) throw new Error('CHANGED');
      if (!op.now) continue;
      check(op.now);
      if (op.row) op.now.forEach((x, i) => {
        if (x !== op.was[i] && t.at[i] >= 0 && String(raw[op.row - 1]?.[t.at[i]] ?? '').startsWith('=')) throw new Error(COLS[i] + ' in row ' + op.row + ' is a formula. Change it in the sheet.');
      });
    }
    const requests = [];
    if (t.at[FREQ] < 0 && ops.some(op => op.now && op.now[FREQ])) {
      const c = t.at[FREQ] = Math.max(...grid.map(r => r.length));
      if (c >= size.columnCount) requests.push({ appendDimension: { sheetId, dimension: 'COLUMNS', length: 1 } });
      requests.push(put(sheetId, 0, c, COLS[FREQ], true));
    }
    const cells = (row, now, was) => now.forEach((x, i) => { if (t.at[i] >= 0 && x !== (was ? was[i] : '')) requests.push(put(sheetId, row, t.at[i], x, i !== AMOUNT)); });
    ops.filter(op => op.now && op.row).forEach(op => cells(op.row - 1, op.now, op.was));
    const add = ops.filter(op => op.now && !op.row), first = grid.length;
    if (first + add.length > size.rowCount) requests.push({ appendDimension: { sheetId, dimension: 'ROWS', length: first + add.length - size.rowCount } });
    add.forEach((op, i) => cells(first + i, op.now));
    ops.filter(op => !op.now).sort((a, b) => b.row - a.row).forEach(op =>
      requests.push({ deleteDimension: { range: { sheetId, dimension: 'ROWS', startIndex: op.row - 1, endIndex: op.row } } }));
    if (requests.length) await api(API + t.id + ':batchUpdate', { requests });
    return read(t);
  }

  /** Adds a tab with the headings and made-up rows. Runs only when the person presses the button for it. */
  async function addBudgetTab(link) {
    const id = idOf(link), used = (await book(id)).sheets.map(s => s.properties);
    let title = TAB, sheetId = 1;
    for (let n = 2; used.some(p => p.title.toLowerCase() === title.toLowerCase()); n++) title = TAB + ' ' + n;
    while (used.some(p => p.sheetId === sheetId)) sheetId++;
    const rows = [COLS, ...BudgetSheets.sample].map((r, n) => ({
      values: r.map((x, i) => ({
        userEnteredValue: x === '' ? {} : typeof x === 'number' ? { numberValue: x } : { stringValue: x },
        userEnteredFormat: { numberFormat: i === AMOUNT ? { type: 'NUMBER', pattern: '#,##0.00' } : { type: 'TEXT' }, textFormat: { bold: !n } }
      }))
    }));
    await api(API + id + ':batchUpdate', {
      requests: [
        { addSheet: { properties: { sheetId, title, gridProperties: { rowCount: 1000, columnCount: COLS.length, frozenRowCount: 1 } } } },
        { updateCells: { start: { sheetId, rowIndex: 0, columnIndex: 0 }, rows, fields: 'userEnteredValue,userEnteredFormat' } }
      ]
    });
    return read(await open(link));
  }

  // One set for the sheet, shared by everyone who opens it: a row for each preference
  const PREFS = ['Include income from', 'Levels shown', 'Appearance', 'Currency', 'Values shown as'];
  const PREF_HEAD = ['Preference', 'Value'];

  async function prefsTab(id) {
    const all = (await book(id)).sheets.map(s => s.properties), tabs = all.filter(p => p.gridProperties?.rowCount);
    const q = new URLSearchParams(tabs.map(p => ['ranges', a1(p.title) + '!1:1']));
    const heads = tabs.length ? (await api(API + id + '/values:batchGet?' + q)).valueRanges : [];
    for (let i = 0; i < tabs.length; i++) {
      const head = (heads[i].values?.[0] || []).map(h => String(h).trim().toLowerCase());
      if (!PREF_HEAD.every((h, c) => head[c] === h.toLowerCase())) continue;
      const grid = await values({ id, tab: tabs[i] }, 'UNFORMATTED_VALUE');
      const rows = PREFS.map(p => grid.findIndex((g, n) => n && String(g[0] ?? '').trim().toLowerCase() === p.toLowerCase()));
      return { all, sheetId: tabs[i].sheetId, rows, v: rows.map(r => r < 0 ? '' : String(grid[r][1] ?? '').trim()) };
    }
    return { all };
  }

  /** The saved preferences in the order of PREFS, or null if there are none yet. */
  const getPrefs = async link => (await prefsTab(idOf(link))).v || null;

  /** Saves in the background, so it never opens a sign-in window: an expired sign-in is reported instead. */
  async function savePrefs(link, now) {
    if (!token || Date.now() >= expires) throw new Error('EXPIRED');
    const id = idOf(link), t = await prefsTab(id), requests = [];
    const line = (v, bold) => ({ values: v.map(x => ({ userEnteredValue: { stringValue: x }, userEnteredFormat: { numberFormat: { type: 'TEXT' }, ...(bold && { textFormat: { bold } }) } })) });
    if (!t.v) {
      let title = 'Preferences', sheetId = 2;
      for (let n = 2; t.all.some(p => p.title.toLowerCase() === title.toLowerCase()); n++) title = 'Preferences ' + n;
      while (t.all.some(p => p.sheetId === sheetId)) sheetId++;
      requests.push(
        { addSheet: { properties: { sheetId, title, gridProperties: { rowCount: 50, columnCount: 2, frozenRowCount: 1 } } } },
        { updateCells: { start: { sheetId, rowIndex: 0, columnIndex: 0 }, rows: [line(PREF_HEAD, true), ...PREFS.map((p, i) => line([p, now[i]]))], fields: 'userEnteredValue,userEnteredFormat' } });
    } else {
      now.forEach((x, i) => { if (t.rows[i] >= 0 && x !== t.v[i]) requests.push(put(t.sheetId, t.rows[i], 1, x, true)); });
      const add = PREFS.flatMap((p, i) => t.rows[i] < 0 ? [line([p, now[i]])] : []);
      if (add.length) requests.push({ appendCells: { sheetId: t.sheetId, rows: add, fields: 'userEnteredValue,userEnteredFormat.numberFormat' } });
    }
    if (requests.length) await api(API + id + ':batchUpdate', { requests });
  }

  const actions = { getData: async link => read(await open(link)), addBudgetTab, save };
  return {
    ready: !!window.BUDGET_CLIENT_ID,
    call: async (fn, link, ops) => { idOf(link); await signIn(); return actions[fn](link, ops); },
    whoami, forget, getPrefs, savePrefs
  };
})();
