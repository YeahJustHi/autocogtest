// ===================== History, charts, comparison (section 10) =====================
const PALETTE = ['#4fc3f7', '#ffb74d', '#81c784', '#f06292'];
const PRACTICE_GREY = '#8a8a8a', DEFAULT_PT = '#e0e0e0';
const MEASURES = [{ id: 'composite', label: 'Composite (z)', test: null, get: (s, d) => d.composite }]
  .concat(MAIN.map(m => ({ id: 'z_' + m.test, label: 'z: ' + TEST_NAMES[m.test], test: m.test, get: (s, d) => typeof d.zs[m.test] === 'number' ? d.zs[m.test] : null })))
  .concat(MAIN.map(m => ({ id: m.test + '.' + m.key, label: m.label + ' (main)', test: m.test, get: s => s.tests[m.test] && s.tests[m.test].summary ? s.tests[m.test].summary[m.key] : null })))
  .concat(TESTS.flatMap(t => SUMMARY_KEYS[t].filter(k => !MAIN.some(m => m.test === t && m.key === k)).map(k => ({ id: t + '.' + k, label: TEST_NAMES[t] + ': ' + k, test: t, get: s => s.tests[t] && s.tests[t].summary ? s.tests[t].summary[k] : null }))));
function pointUsable(s, m) { return s.main && s.complete && !s.shortened && (m.test ? testValid(s, m.test) : true); }

function drawChart(cv, pts, yLabel) {
  const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = 300;
  cv.width = W * dpr; cv.height = H * dpr; cv.style.height = H + 'px';
  const g = cv.getContext('2d'); g.scale(dpr, dpr);
  g.fillStyle = '#0b0d12'; g.fillRect(0, 0, W, H);
  const L = 56, R = 12, T = 14, B = 34;
  if (!pts.length) { g.fillStyle = '#888'; g.font = '16px sans-serif'; g.fillText('No data yet', L, H / 2); return; }
  let x0 = Math.min(...pts.map(p => p.x)), x1 = Math.max(...pts.map(p => p.x));
  let y0 = Math.min(...pts.map(p => p.y)), y1 = Math.max(...pts.map(p => p.y));
  if (x0 === x1) { x0 -= 1; x1 += 1; }
  if (y0 === y1) { y0 -= 1; y1 += 1; }
  const padY = (y1 - y0) * 0.08; y0 -= padY; y1 += padY;
  const X = x => L + (x - x0) / (x1 - x0) * (W - L - R), Y = y => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B);
  g.strokeStyle = '#333'; g.fillStyle = '#aaa'; g.font = '12px sans-serif'; g.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const v = y0 + (y1 - y0) * i / 4, y = Y(v);
    g.beginPath(); g.moveTo(L, y); g.lineTo(W - R, y); g.stroke();
    g.fillText(Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(2), 4, y + 4);
  }
  const dateOf = n => { const d = new Date(n * 86400000); return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()); };
  g.fillText(dateOf(Math.round(x0)), L, H - 10);
  const lastLbl = dateOf(Math.round(x1)); g.fillText(lastLbl, W - R - g.measureText(lastLbl).width, H - 10);
  const solid = pts.filter(p => !p.hollow).sort((a, b) => a.x - b.x);
  g.strokeStyle = '#555'; g.lineWidth = 1.5; g.beginPath();
  solid.forEach((p, i) => i ? g.lineTo(X(p.x), Y(p.y)) : g.moveTo(X(p.x), Y(p.y))); g.stroke();
  for (const p of pts) {
    g.beginPath(); g.arc(X(p.x), Y(p.y), 5, 0, Math.PI * 2);
    if (p.hollow) { g.strokeStyle = p.color; g.lineWidth = 2; g.stroke(); } else { g.fillStyle = p.color; g.fill(); }
  }
  if (y0 < 0 && y1 > 0 && /z/.test(yLabel)) { g.strokeStyle = '#777'; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(L, Y(0)); g.lineTo(W - R, Y(0)); g.stroke(); g.setLineDash([]); }
}

SCREENS.history = async (sel = {}) => {
  const sessions = (await db.all('sessions')).sort((a, b) => a.id < b.id ? -1 : 1);
  const exps = await db.all('schedules'), baselines = await db.meta('baselines', []), epochs = await getEpochs();
  const derived = new Map(sessions.map(s => [s.id, derive(s, baselines, epochs)]));
  const mId = sel.measure || (baselines.length ? 'composite' : 'pvt.meanInvRT'), eId = sel.exp != null ? sel.exp : (exps.find(e => !e.archived) || exps[exps.length - 1] || {}).id || '';
  const m = MEASURES.find(x => x.id === mId) || MEASURES[0];
  const e = exps.find(x => x.id === eId) || null;
  const pts = [];
  for (const s of sessions) {
    const y = m.get(s, derived.get(s.id));
    if (typeof y !== 'number' || !isFinite(y)) continue;
    let color = DEFAULT_PT;
    if (s.phase === 'practice') color = PRACTICE_GREY;
    else if (e) { const lk = sessionLink(s, [e]); if (lk) color = PALETTE[lk.a.cond]; }
    pts.push({ x: dayNum(s.localDate) + (s.main ? 0 : 0.15), y, color, hollow: !pointUsable(s, m) });
  }
  const mSel = h('select', { onchange: ev => go('history', { measure: ev.target.value, exp: eId }) }, MEASURES.map(x => h('option', { value: x.id, selected: x.id === mId }, x.label)));
  const eSel = h('select', { onchange: ev => go('history', { measure: mId, exp: ev.target.value }) }, h('option', { value: '' }, '(no experiment)'), exps.map(x => h('option', { value: x.id, selected: x.id === eId }, x.name + (x.archived ? ' (archived)' : ''))));
  const cv = h('canvas', { style: { width: '100%', display: 'block' } });
  const legend = h('div', { class: 'legend small' },
    h('span', null, h('i', { class: 'dot', style: { background: PRACTICE_GREY } }), 'practice'),
    e ? e.conditions.map((c, i) => h('span', null, h('i', { class: 'dot', style: { background: PALETTE[i] } }), condLabel(e, i))) : h('span', null, h('i', { class: 'dot', style: { background: DEFAULT_PT } }), 'session'),
    h('span', null, h('i', { class: 'dot', style: { border: '2px solid #ccc', width: '8px', height: '8px' } }), 'invalid / extra / incomplete (excluded)'));
  show(page('History',
    h('div', { class: 'row' }, mSel, eSel),
    h('div', { class: 'chart-wrap card' }, cv, legend),
    exps.length ? h('div', null, h('h2', null, 'Experiments'), exps.map(x => h('div', { class: 'list-item', onclick: () => go('compare', x.id) }, x.name + ' · ' + x.startDate + ' · ' + x.nights + ' nights' + (x.archived ? ' · archived' : ' · active') + ' →'))) : null,
    h('h2', null, 'Sessions (' + sessions.length + ')'),
    sessions.slice().reverse().map(s => {
      const d = derived.get(s.id);
      return h('div', { class: 'list-item', onclick: () => go('session', s.id) },
        h('b', null, s.localDate), ' ', new Date(s.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), ' · ',
        [s.main ? 'main' : 'extra', s.complete ? null : 'incomplete', s.phase === 'practice' ? 'practice' : null, s.shortened ? 'dev-short' : null, TESTS.some(t => s.tests[t] && !s.tests[t].valid) ? 'has invalid test' : null].filter(Boolean).join(', '),
        d.composite != null ? ' · composite ' + fmt(d.composite) : '');
    })));
  requestAnimationFrame(() => drawChart(cv, pts, m.label));
};

SCREENS.session = async id => {
  const s = await db.get('sessions', id), logDef = await getLogDef(), exps = await db.all('schedules');
  const d = derive(s, await db.meta('baselines', []), await getEpochs());
  const lk = sessionLink(s, exps);
  show(page('Session ' + s.localDate,
    h('table', null, [
      ['Started', new Date(s.startedAt).toLocaleString()], ['Ended', s.endedAt ? new Date(s.endedAt).toLocaleString() : '–'],
      ['Type', (s.main ? 'main' : 'extra') + ', ' + (s.complete ? 'complete' : 'incomplete') + (s.aborted ? ' (aborted)' : '') + (s.shortened ? ', dev-short' : '')],
      ['Phase', s.phase + (s.practiceIndex ? ' (' + s.practiceIndex + ')' : '')],
      ['Alertness / motivation', fmt(s.checkin && s.checkin.alertness) + ' / ' + fmt(s.checkin && s.checkin.motivation)],
      ['Schedule', lk ? lk.e.name + ', night ' + lk.a.night + ': ' + shownAssignment(lk.e, lk.a) + (lk.e.coded && lk.e.unblindedAt ? ' = ' + lk.e.conditions[lk.a.cond] : '') + (lk.a.status ? ' (' + (lk.a.status === 'done' ? 'followed' : 'not followed: ' + lk.a.reason) + ')' : ' (not marked)') : '–'],
      ['Composite', d.bl ? fmt(d.composite) : 'no baseline'],
      ['Versions', 'app ' + s.appVersion + ', config ' + s.configVersion + ', log fields ' + s.logFieldVersion],
      ['Device', (s.device && s.device.screen) + ' @' + (s.device && s.device.dpr) + 'x']
    ].map(([a, b]) => h('tr', null, h('td', null, a), h('td', null, b)))),
    h('h2', null, 'Daily log'),
    h('table', null, logDef.fields.filter(f => s.log && f.id in s.log).map(f => h('tr', null, h('td', null, f.label + (f.deleted ? ' (deleted field)' : '')), h('td', null, fmt(s.log[f.id]))))),
    TESTS.map(t => h('div', { class: 'card' }, h('h3', null, TEST_NAMES[t] + (d.bl && d.zs[t] != null ? ' · z = ' + (d.zs[t] === 'n/a' ? 'n/a' : fmt(d.zs[t])) : '')), summaryTable(t, s.tests[t]))),
    h('button', { onclick: () => go('history') }, '← History')));
};

function compareExperiment(e, sessions, baselines, epochs) {
  const rows = [];
  let excluded = 0;
  for (const s of sessions) {
    if (!s.main || !s.complete || s.shortened) continue;
    const lk = sessionLink(s, [e]); if (!lk) continue;
    if (lk.a.status === 'not') { excluded++; continue; }
    rows.push({ s, cond: lk.a.cond, day: dayNum(s.localDate), d: derive(s, baselines, epochs) });
  }
  const bl = (rows.find(r => r.d.bl) || {}).d ? (rows.find(r => r.d.bl).d.bl) : null;
  const K = e.conditions.length;
  const measures = [{ id: 'composite', label: 'Composite (z)', get: r => r.d.composite, sd: () => 1, dir: 1 }]
    .concat(MAIN.map(m => ({ id: m.test, label: m.label, get: r => testValid(r.s, m.test) ? r.s.tests[m.test].summary[m.key] : null, sd: () => bl ? bl.measures[m.test].sd : null, dir: m.dir })));
  const day0 = rows.length ? Math.min(...rows.map(r => r.day)) : 0;
  const result = measures.map(m => {
    const have = rows.filter(r => typeof m.get(r) === 'number');
    const groups = Array.from({ length: K }, (_, k) => have.filter(r => r.cond === k).map(m.get));
    const per = groups.map(g => ({ n: g.length, mean: Stat.mean(g), sd: Stat.sd(g) }));
    let coefs = null;
    if (have.length > K + 1) coefs = Stat.ols(have.map(r => [1, ...Array.from({ length: K - 1 }, (_, k) => r.cond === k + 1 ? 1 : 0), r.day - day0]), have.map(m.get));
    const diffs = [];
    for (let k = 1; k < K; k++) {
      const w = Stat.welch(groups[0], groups[k]);
      const sd = m.sd();
      diffs.push({ k, welch: w, sdUnits: w && sd ? m.dir * w.diff / sd : null, trend: coefs ? coefs[k] : null });
    }
    return { m, per, diffs };
  });
  return { rows, excluded, result, bl };
}
SCREENS.compare = async id => {
  const e = await db.get('schedules', id);
  const today = localDate(), ended = today >= expEnd(e);
  if (!ended && !e.peekedAt) {
    return show(page('Comparison: ' + e.name, h('p', null, 'Results are hidden until the experiment ends on ' + expEnd(e) + '.'),
      h('button', { onclick: async () => {
        if (!(await confirmBox('Show early?', 'Looking at results before the end makes it tempting to stop at a lucky moment, which biases the result. Show anyway?', 'Show early', 'danger'))) return;
        e.peekedAt = new Date().toISOString(); await db.put('schedules', e); go('compare', id); } }, 'Show early…')));
  }
  const sessions = await db.all('sessions');
  const c = compareExperiment(e, sessions, await db.meta('baselines', []), await getEpochs());
  const L = k => condLabel(e, k);
  show(page('Comparison: ' + e.name,
    e.peekedAt && !ended ? h('div', { class: 'banner' }, 'Viewed early (' + e.peekedAt.slice(0, 10) + '). The experiment is still running.') : null,
    e.coded && !e.unblindedAt ? h('p', { class: 'muted' }, 'Coded experiment: condition names are hidden until you unblind it in Schedule.') : null,
    h('p', { class: 'muted small' }, c.rows.length + ' main, complete sessions linked' + (c.excluded ? ', ' + c.excluded + ' excluded (assignment not followed)' : '') + '. Invalid tests are left out of each measure. Differences are ' + L(1) + (e.conditions.length > 2 ? ' (etc.)' : '') + ' minus ' + L(0) + '.'),
    c.result.map(({ m, per, diffs }) => h('div', { class: 'card' }, h('h3', null, m.label + (m.dir < 0 ? ' (lower is better)' : '')),
      h('table', null, h('tr', null, h('th', null, 'Condition'), h('th', null, 'n'), h('th', null, 'Mean'), h('th', null, 'SD')),
        per.map((p, k) => h('tr', null, h('td', null, h('i', { class: 'dot', style: { background: PALETTE[k] } }), L(k)), h('td', null, p.n), h('td', null, fmt(p.mean, 3)), h('td', null, fmt(p.sd, 3))))),
      h('table', { style: { marginTop: '8px' } }, h('tr', null, h('th', null, 'Difference'), h('th', null, 'Diff [95% CI, Welch]'), h('th', null, 'In baseline SDs (+ = better)'), h('th', null, 'Trend-adjusted')),
        diffs.map(x => h('tr', null, h('td', null, L(x.k) + ' − ' + L(0)), h('td', null, x.welch ? fmt(x.welch.diff, 3) + ' [' + fmt(x.welch.lo, 3) + ', ' + fmt(x.welch.hi, 3) + ']' : 'needs ≥2 per group'),
          h('td', null, fmt(x.sdUnits, 2)), h('td', null, fmt(x.trend, 3))))))),
    h('button', { onclick: () => go('history') }, '← History')));
};
