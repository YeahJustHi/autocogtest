// ===================== Self-tests (section 13, dev mode) =====================
const near = (a, b, tol = 1e-6) => a != null && b != null && Math.abs(a - b) <= tol;
function deleteDB(name) { return new Promise(r => { const q = indexedDB.deleteDatabase(name); q.onsuccess = q.onerror = q.onblocked = () => r(); }); }
const SELFTESTS = [
  ['Same seed → same 2-back sequences, shapes, schedules', () => {
    const a = genNbackBlock(12345), b = genNbackBlock(12345), c = genNbackBlock(12346);
    if (JSON.stringify(a) !== JSON.stringify(b)) return '2-back differs';
    if (JSON.stringify(a.seq) === JSON.stringify(c.seq)) return '2-back ignores seed';
    if (Poly.key(Poly.generate(777)) !== Poly.key(Poly.generate(777))) return 'shape differs';
    if (JSON.stringify(rotationTrialList(99, 48)) !== JSON.stringify(rotationTrialList(99, 48))) return 'rotation trial list differs';
    const sp = { conditions: ['A', 'B', 'C'], nights: 30, blockSize: 6, seed: 4242 };
    if (JSON.stringify(genSchedule(sp)) !== JSON.stringify(genSchedule(sp))) return 'schedule differs';
    return null;
  }],
  ['1,000 2-back blocks follow the sequence rules', () => {
    for (let i = 0; i < 1000; i++) { const s = newSeed(), b = genNbackBlock(s); const e = checkNbackBlock(b, 25, 7); if (e) return 'seed ' + s + ': ' + e; }
    const p = genNbackBlock(5, 10, 3); return checkNbackBlock(p, 10, 3);
  }],
  ['1,000 shapes follow the shape rules', () => {
    const kinds = new Set();
    for (let i = 0; i < 1000; i++) {
      const s = newSeed(), c = Poly.generate(s);
      if (c.length !== 6 || !Poly.connected(c)) return 'seed ' + s + ': not 6 connected cells';
      const k0 = Poly.key(c); let r = c; const rots = [k0];
      for (let j = 1; j < 4; j++) { r = Poly.rot90(r); if (Poly.key(r) === k0) return 'seed ' + s + ': rotational symmetry'; rots.push(Poly.key(r)); }
      if (rots.includes(Poly.key(Poly.mirror(c)))) return 'seed ' + s + ': mirror equals rotation';
      kinds.add([...rots].sort()[0]);
    }
    return { ok: true, note: kinds.size + ' distinct shapes (up to rotation) seen' };
  }],
  ['Rotate / mirror on hand-checked shapes', () => {
    const L = [[0, 0], [0, 1], [0, 2], [1, 2]];
    if (Poly.key(Poly.rot90(L)) !== '0,0;0,1;1,0;2,0') return 'rot90 wrong: ' + Poly.key(Poly.rot90(L));
    if (Poly.key(Poly.mirror(L)) !== '0,2;1,0;1,1;1,2') return 'mirror wrong: ' + Poly.key(Poly.mirror(L));
    if (Poly.key(Poly.rot90(Poly.rot90(Poly.rot90(Poly.rot90(L))))) !== Poly.key(L)) return '4×90° is not identity';
    if (!Poly.reject([[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]])) return '2×3 rectangle not rejected';
    if (!Poly.reject([[0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [0, 5]])) return 'straight line not rejected';
    if (!Poly.reject([[0, 0], [1, 0], [2, 0], [3, 0], [0, 1], [3, 1]])) return 'U shape (mirror-symmetric) not rejected';
    if (Poly.reject([[0, 0], [0, 1], [0, 2], [0, 3], [1, 3], [1, 4]])) return 'asymmetric chiral shape wrongly rejected';
    return null;
  }],
  ['Scoring functions match hand calculations', () => {
    const errs = [];
    const chk = (name, got, exp, tol = 1e-6) => { if (!(exp === null ? got === null : near(got, exp, tol))) errs.push(name + ': got ' + got + ', expected ' + exp); };
    chk('median odd', Stat.median([5, 1, 3]), 3); chk('median even', Stat.median([4, 1, 3, 2]), 2.5);
    const pvt = Score.pvt([{ rt: 200 }, { rt: 250 }, { rt: 400 }, { rt: 500 }, { falseStart: true, rt: null }, { timeout: true, rt: null }].map(t => Object.assign({ falseStart: false, timeout: false }, t)));
    chk('PVT median', pvt.medianRT, 325); chk('PVT mean 1/RT', pvt.meanInvRT, 3.375); chk('PVT slowest 10%', pvt.slow10InvRT, 2);
    chk('PVT lapses', pvt.lapses, 2); chk('PVT false starts', pvt.falseStarts, 1); chk('PVT timeouts', pvt.timeouts, 1);
    chk('d′', Score.dprime(3, 0, 0, 3), 2.300698, 1e-5);
    const nb = Score.nback([...Array(6)].map(() => ({ outcome: 'hit', rt: 500 })).concat([{ outcome: 'miss' }, { outcome: 'fa', rt: 400 }, { outcome: 'fa', rt: 300 }], [...Array(8)].map(() => ({ outcome: 'cr' }))));
    chk('2-back hit rate', nb.hitRate, 6 / 7); chk('2-back FA rate', nb.faRate, 0.2); chk('2-back score', nb.score, 6 / 7 - 0.2);
    chk('2-back d′', nb.dprime, Stat.normInv(6.5 / 8) - Stat.normInv(2.5 / 11)); chk('normInv(0.875)', Stat.normInv(0.875), 1.150349, 1e-5);
    const rot = Score.rotation([[0, 1000], [60, 1300], [120, 1600], [180, 1900]].map(([a, rt]) => ({ angDiff: a, rt, correct: true })).concat([{ angDiff: 0, correct: false, timeout: true }]));
    chk('rotation accuracy', rot.accuracy, 0.8); chk('rotation median correct RT', rot.medianCorrectRT, 1450); chk('inverse efficiency', rot.invEff, 1450 / 0.8); chk('rotation slope', rot.slope, 5);
    const ar = Score.arithmetic([{ type: 'add', rt: 2000, correct: true }, { type: 'add', rt: 3000, correct: true }, { type: 'mul', rt: 4000, correct: false }]);
    chk('arith correct', ar.correct, 2); chk('arith errors', ar.errors, 1); chk('arith median add', ar.medianRT_add, 2500);
    chk('z up', Score.z(12, 10, 2, 1), 1); chk('z flipped', Score.z(12, 10, 2, -1), -1);
    if (Score.z(5, 5, 0, 1) !== 'n/a') errs.push('z with SD 0 should be n/a');
    chk('composite', Score.composite({ pvt: 1, nback: -1, rotation: 0.5, arithmetic: 3 }, { pvt: true, nback: true, rotation: true, arithmetic: false }), 0.5 / 3);
    chk('composite <3 valid', Score.composite({ pvt: 1, nback: 1, rotation: 1, arithmetic: 1 }, { pvt: true, nback: true, rotation: false, arithmetic: false }), null);
    const w = Stat.welch([1, 2, 3, 4, 5], [3, 4, 5, 6, 7]);
    chk('Welch diff', w.diff, 2); chk('Welch df', w.df, 8); chk('Welch lo', w.lo, 2 - 2.306); chk('Welch hi', w.hi, 2 + 2.306);
    chk('t crit df 40', Stat.tcrit(40), 1.96);
    const X = [], y = []; for (let d = 0; d < 12; d++) { const c = d % 2; X.push([1, c, d]); y.push(2 + 3 * c + 0.5 * d); }
    const b = Stat.ols(X, y); chk('trend fit condition', b[1], 3, 1e-9); chk('trend fit day', b[2], 0.5, 1e-9);
    const bl = computeBaseline(Array.from({ length: 21 }, (_, i) => ({ id: 's' + i, tests: { pvt: { summary: { meanInvRT: i } }, nback: { summary: { score: 1 } }, rotation: { summary: { invEff: i * 2 } }, arithmetic: { summary: { correct: 10 } } } })));
    chk('baseline mean (last 10 of 21)', bl.measures.pvt.mean, 15.5); chk('baseline SD', bl.measures.pvt.sd, Stat.sd([11, 12, 13, 14, 15, 16, 17, 18, 19, 20])); chk('baseline SD 0', bl.measures.nback.sd, 0);
    const sch = genSchedule({ conditions: ['A', 'B'], nights: 8, blockSize: 4, seed: 1 });
    for (let k = 0; k < 8; k += 4) { const c = sch.slice(k, k + 4).filter(a => a.cond === 0).length; if (c !== 2) errs.push('schedule block not balanced'); }
    return errs.length ? errs.join('\n') : null;
  }],
  ['CSV quoting (commas, quotes, line breaks)', () => {
    const vals = ['plain', 'a,b', 'say "hi"', 'line1\nline2', 'crlf\r\nx', '', 'ünïcødé ✓'];
    const csv = toCSV(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7'], [vals]);
    if (csvCell('a,b') !== '"a,b"' || csvCell('say "hi"') !== '"say ""hi"""' || csvCell('x\ny') !== '"x\ny"') return 'quoting wrong';
    const back = parseCSV(csv);
    if (back.length !== 2) return 'row count ' + back.length;
    const exp = vals;
    if (JSON.stringify(back[1]) !== JSON.stringify(exp)) return 'round trip mismatch: ' + JSON.stringify(back[1]);
    return null;
  }],
  ['backup.json export → import into empty DB is identical', async () => {
    const A = 'cogtest_selftest_a', B = 'cogtest_selftest_b';
    await deleteDB(A); await deleteDB(B);
    const ha = await openDB(A), hb = await openDB(B);
    try {
      await db.putMany('sessions', [{ id: '2026-01-01T08:00:00.000Z', localDate: '2026-01-01', log: { notes: 'a, "quoted"\nnote' }, tests: { pvt: { valid: true, summary: { meanInvRT: 3.2 } } } }, { id: '2026-01-02T08:00:00.000Z', localDate: '2026-01-02', main: false }], ha);
      await db.putMany('trials', [{ id: 'x|pvt|1|001', sessionId: 'x', test: 'pvt', block: 1, trial: 1, rt: 301.2, falseStart: false }], ha);
      await db.putMany('schedules', [{ id: 'exp-1', name: 'E', conditions: ['A', 'B'], assignments: genSchedule({ conditions: ['A', 'B'], nights: 4, blockSize: 2, seed: 3 }) }], ha);
      await db.setMeta('settings', { hand: 'left', instructions: 'auto' }, ha); await db.setMeta('lastExport', null, ha);
      const bk = JSON.parse(JSON.stringify(await buildBackup(ha)));
      const bad = checkBackup(bk); if (bad) return bad;
      await importBackup(bk, 'merge', hb);
      const a = await buildBackup(ha), b = await buildBackup(hb);
      if (JSON.stringify(a.stores) !== JSON.stringify(b.stores)) return 'databases differ';
      const again = await importBackup(bk, 'merge', hb);
      if (again.added !== 0) return 'merge re-added existing records';
      if (!checkBackup(Object.assign({}, bk, { schemaVersion: 99 }))) return 'newer schema not refused';
      return null;
    } finally { ha.close(); hb.close(); await deleteDB(A); await deleteDB(B); }
  }],
  ['Timer resolution is fine enough for reaction times', () => {
    let min = Infinity, last = performance.now();
    const end = last + 50;
    while (last < end) { const t = performance.now(); if (t > last) { min = Math.min(min, t - last); last = t; } }
    const note = 'smallest clock step ' + min.toFixed(3) + ' ms';
    return min <= 1.01 ? { ok: true, note } : 'clock is coarse (' + note + '). In Firefox this happens with privacy.resistFingerprinting on; turn it off for accurate timing.';
  }],
  ['Simulated responder: PVT RTs within one frame of 300 ms', async () => {
    const { result, trials } = await runPVT({ sim: 300, durationMs: 22000, seed: 2024, hand: 'right' });
    const fr = Math.max(1000 / 60, result.frames.mean || 0);
    const rts = trials.filter(t => t.rt != null).map(t => t.rt);
    if (rts.length < 3) return 'too few trials: ' + rts.length;
    const bad = rts.filter(r => Math.abs(r - 300) > fr);
    const note = rts.length + ' RTs: ' + rts.map(r => r.toFixed(1)).join(', ') + ' (frame ' + fr.toFixed(1) + ' ms; frame mean ' + result.frames.mean + ' ms)';
    return bad.length ? 'out of tolerance. ' + note : { ok: true, note };
  }],
  ['Simulated responder: 2-back and rotation (all correct)', async () => {
    const nb = await runNback({ sim: 300, practice: true, seed: 77, hand: 'right' });
    if (nb.result.summary.hits !== 3 || nb.result.summary.falseAlarms !== 0) return '2-back: ' + JSON.stringify(nb.result.summary);
    const badRT = nb.trials.filter(t => t.outcome === 'hit' && Math.abs(t.rt - 300) > 17);
    if (badRT.length) return '2-back RT off: ' + badRT.map(t => t.rt).join(',');
    const ro = await runRotation({ sim: 300, practice: true, seed: 78 });
    if (ro.result.summary.accuracy !== 1) return 'rotation: ' + JSON.stringify(ro.result.summary);
    return { ok: true, note: '2-back hit RTs ' + nb.trials.filter(t => t.outcome === 'hit').map(t => t.rt).join(', ') + '; rotation RTs ' + ro.trials.map(t => t.rt).join(', ') };
  }]
];
async function runSelfTests(onUpdate) {
  const results = [];
  for (const [name, fn] of SELFTESTS) {
    let r; const t0 = performance.now();
    try { r = await fn(); } catch (e) { r = 'exception: ' + (e && e.stack || e); }
    const ok = r == null || (typeof r === 'object' && r.ok);
    results.push({ name, ok, detail: ok ? (r && r.note) || '' : String(r), ms: Math.round(performance.now() - t0) });
    onUpdate && onUpdate(results);
  }
  return results;
}
SCREENS.selftest = async () => {
  if (!DEV) return go('home');
  const box = h('div');
  const render = rs => box.replaceChildren(h('table', null, rs.map(r => h('tr', null, h('td', { class: r.ok ? 'ok' : 'bad' }, r.ok ? 'PASS' : 'FAIL'), h('td', null, r.name, h('div', { class: 'muted small', style: { whiteSpace: 'pre-wrap' } }, r.detail)), h('td', { class: 'muted small' }, r.ms + ' ms')))));
  show(page('Self-tests', h('p', { class: 'muted' }, 'Running… the simulated responder tests take over the screen for about 40 s.'), box));
  IN_SESSION = true;
  let rs;
  try { rs = await runSelfTests(render); } finally { IN_SESSION = false; }
  const passed = rs.filter(r => r.ok).length;
  window.__selftest = rs;
  show(page('Self-tests', h('h2', { class: passed === rs.length ? 'ok' : 'bad' }, passed + ' of ' + rs.length + ' passed'), box, h('button', { onclick: () => go('selftest') }, 'Run again')));
  render(rs);
};

// ===================== Boot, service worker, updates =====================
function applyUpdate() {
  if (!UPDATE_REG || !UPDATE_REG.waiting) return location.reload();
  UPDATE_ACCEPTED = true; UPDATE_REG.waiting.postMessage('skipWaiting');
}
function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').then(reg => {
    const found = () => { UPDATE_REG = reg; if (!IN_SESSION && document.querySelector('.page h1') && document.querySelector('.page h1').textContent === 'CogTest') go('home'); };
    if (reg.waiting && navigator.serviceWorker.controller) found();
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw && nw.addEventListener('statechange', () => { if (nw.state === 'installed' && navigator.serviceWorker.controller) found(); });
    });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !IN_SESSION) reg.update().catch(() => { }); });
  }).catch(e => console.warn('SW registration failed', e));
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (UPDATE_ACCEPTED) location.reload(); });
}
// Android back button: don't leave the app during a session
history.pushState({ cogtest: 1 }, '');
window.addEventListener('popstate', () => { history.pushState({ cogtest: 1 }, ''); if (!IN_SESSION) go('home'); });

async function boot() {
  try { DBH = await openDB(); }
  catch (e) { show(page('CogTest', h('p', { class: 'bad' }, 'Could not open the database: ' + e.message))); return; }
  if (!(await db.meta('persistAsked', false))) {
    let granted = null;
    try { if (navigator.storage && navigator.storage.persist) granted = await navigator.storage.persist(); } catch (e) { }
    await db.setMeta('persistAsked', true); await db.setMeta('persistResult', granted);
  }
  if (!(await db.meta('settings', null))) await db.setMeta('settings', Object.assign({}, DEFAULT_SETTINGS));
  if (!(await db.meta('logFields', null))) await db.setMeta('logFields', JSON.parse(JSON.stringify(DEFAULT_LOG)));
  await activeExperiment();
  await refreshBaselines(await db.all('sessions'));
  go(DEV && QS.get('selftest') === '1' ? 'selftest' : 'home');
  registerSW();
}
boot();
