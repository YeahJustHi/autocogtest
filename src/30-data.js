// ===================== Baseline, z-scores, composite (section 8) =====================
async function getEpochs(h = DBH) { const e = await db.meta('epochs', [], h); return e.length ? e : [{ start: '', date: null, reason: 'initial' }]; }
function epochOf(s, epochs) { let e = epochs[0]; for (const x of epochs) if (s.startedAt >= x.start) e = x; return e; }
function testValid(s, t) { return !!(s.tests && s.tests[t] && s.tests[t].valid && s.tests[t].summary); }
function sessionValid(s) { return s.complete && TESTS.every(t => testValid(s, t)); }
function qualifies(s, epoch, epochs) { return s.main && !s.shortened && sessionValid(s) && epochOf(s, epochs) === epoch; }
function practiceCount(sessions, epochs, cv = CONFIG_VERSION) {
  const ep = epochs[epochs.length - 1];
  return sessions.filter(s => s.configVersion === cv && qualifies(s, ep, epochs)).length;
}
function computeBaseline(qualifying) {
  const win = qualifying.slice(CONFIG.practiceSessions - CONFIG.baselineWindow, CONFIG.practiceSessions);
  const measures = {};
  MAIN.forEach(m => {
    const v = win.map(s => s.tests[m.test].summary[m.key]).filter(x => typeof x === 'number');
    measures[m.test] = { key: m.key, mean: Stat.mean(v), sd: Stat.sd(v), n: v.length };
  });
  return { sessionIds: win.map(s => s.id), measures };
}
// Recomputes the cached baselines list (one per epoch x CONFIG_VERSION that has finished its practice phase)
async function refreshBaselines(sessions) {
  const epochs = await getEpochs();
  const out = [];
  for (const ep of epochs) {
    const versions = [...new Set(sessions.map(s => s.configVersion))];
    for (const cv of versions) {
      const q = sessions.filter(s => s.configVersion === cv && qualifies(s, ep, epochs)).sort((a, b) => a.startedAt < b.startedAt ? -1 : 1);
      if (q.length >= CONFIG.practiceSessions) out.push(Object.assign({ configVersion: cv, epochStart: ep.start, computedAt: new Date().toISOString() }, computeBaseline(q)));
    }
  }
  const old = await db.meta('baselines', []);
  // keep computedAt stable if nothing changed
  out.forEach(b => { const o = old.find(x => x.configVersion === b.configVersion && x.epochStart === b.epochStart && JSON.stringify(x.sessionIds) === JSON.stringify(b.sessionIds)); if (o) b.computedAt = o.computedAt; });
  await db.setMeta('baselines', out);
  return out;
}
function baselineFor(s, baselines, epochs) {
  const ep = epochOf(s, epochs);
  return baselines.find(b => b.epochStart === ep.start && b.configVersion === s.configVersion) || null; // version lock
}
function derive(s, baselines, epochs) {
  const bl = baselineFor(s, baselines, epochs);
  const zs = {}, valid = {};
  TESTS.forEach(t => { valid[t] = testValid(s, t); });
  if (!bl) return { bl: null, zs, valid, composite: null };
  MAIN.forEach(m => {
    const v = s.tests[m.test] && s.tests[m.test].summary ? s.tests[m.test].summary[m.key] : null;
    zs[m.test] = valid[m.test] ? Score.z(v, bl.measures[m.test].mean, bl.measures[m.test].sd, m.dir) : null;
  });
  return { bl, zs, valid, composite: Score.composite(zs, valid) };
}

// ===================== Schedules (section 9) =====================
function expEnd(e) { return addDays(e.startDate, e.nights); } // date of the session after the last night
function assignmentFor(e, night) {
  const i = dayNum(night) - dayNum(e.startDate);
  return i >= 0 && i < e.assignments.length ? Object.assign({ index: i, night }, e.assignments[i]) : null;
}
function condLabel(e, cond) { return e.coded && !e.unblindedAt ? 'Group ' + (cond + 1) : e.conditions[cond]; }
function shownAssignment(e, a) { return e.coded ? a.code : e.conditions[a.cond]; }
// session on date D links to the night of D-1
function sessionLink(s, exps) {
  const night = addDays(s.localDate, -1);
  for (const e of exps) { const a = assignmentFor(e, night); if (a) return { e, a }; }
  return null;
}
async function activeExperiment() {
  const exps = await db.all('schedules');
  const today = localDate();
  for (const e of exps) if (!e.archived && today > expEnd(e)) { e.archived = true; e.archivedAt = new Date().toISOString(); await db.put('schedules', e); }
  return exps.find(e => !e.archived) || null;
}

// ===================== CSV / export / import (section 7) =====================
function csvCell(v) {
  if (v == null) return '';
  if (typeof v === 'number' && !isFinite(v)) return '';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function toCSV(header, rows) { return [header, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n'; }
function parseCSV(text) { // used by self-tests
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\r') { }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows;
}
const SUMMARY_KEYS = {
  pvt: ['validTrials', 'medianRT', 'meanInvRT', 'slow10InvRT', 'lapses', 'falseStarts', 'timeouts'],
  nback: ['hits', 'misses', 'falseAlarms', 'correctRejections', 'hitRate', 'faRate', 'score', 'dprime', 'medianHitRT'],
  rotation: ['trials', 'correct', 'timeouts', 'accuracy', 'medianCorrectRT', 'invEff', 'slope'],
  arithmetic: ['correct', 'errors', 'accuracy', 'medianRT_add', 'medianRT_sub', 'medianRT_mul', 'medianRT_div']
};
async function buildSessionsCSV(h = DBH) {
  const sessions = (await db.all('sessions', h)).sort((a, b) => a.id < b.id ? -1 : 1);
  const logDef = await db.meta('logFields', null, h) || DEFAULT_LOG;
  const baselines = await db.meta('baselines', [], h), epochs = await getEpochs(h), exps = await db.all('schedules', h);
  const labelCount = {};
  logDef.fields.forEach(f => labelCount[f.label] = (labelCount[f.label] || 0) + 1);
  const logCols = logDef.fields.map(f => ({ id: f.id, name: 'log: ' + f.label + (labelCount[f.label] > 1 || f.deleted ? ' [' + f.id + (f.deleted ? ', deleted' : '') + ']' : '') }));
  const header = ['id', 'local_date', 'start', 'end', 'app_version', 'config_version', 'logfield_version', 'user_agent', 'screen', 'pixel_ratio',
    'alertness', 'motivation', 'phase', 'main', 'complete', 'shortened_dev', 'experiment', 'night', 'assignment', 'condition', 'followed', 'not_followed_reason'];
  TESTS.forEach(t => { header.push(t + '_valid', t + '_reasons', t + '_frame_mean', t + '_frame_max', t + '_frames_over50'); SUMMARY_KEYS[t].forEach(k => header.push(t + '_' + k)); });
  TESTS.forEach(t => header.push('z_' + t)); header.push('composite');
  logCols.forEach(c => header.push(c.name));
  const rows = sessions.map(s => {
    const lk = sessionLink(s, exps), d = derive(s, baselines, epochs);
    const r = [s.id, s.localDate, s.startedAt, s.endedAt, s.appVersion, s.configVersion, s.logFieldVersion, s.device && s.device.ua, s.device && s.device.screen, s.device && s.device.dpr,
      s.checkin && s.checkin.alertness, s.checkin && s.checkin.motivation, s.phase, s.main ? 'main' : 'extra', s.complete ? 'complete' : 'incomplete', s.shortened ? 'yes' : '',
      lk ? lk.e.name : '', lk ? lk.a.night : '', lk ? shownAssignment(lk.e, lk.a) : '', lk && (!lk.e.coded || lk.e.unblindedAt) ? lk.e.conditions[lk.a.cond] : '',
      lk ? (lk.a.status === 'done' ? 'yes' : lk.a.status === 'not' ? 'no' : '') : '', lk ? lk.a.reason || '' : ''];
    TESTS.forEach(t => {
      const x = s.tests && s.tests[t];
      r.push(x ? (x.valid ? 'yes' : 'no') : '', x ? (x.reasons || []).join('; ') : '', x && x.frames ? x.frames.mean : '', x && x.frames ? x.frames.max : '', x && x.frames ? x.frames.long : '');
      SUMMARY_KEYS[t].forEach(k => r.push(x && x.summary ? x.summary[k] : ''));
    });
    TESTS.forEach(t => r.push(d.zs[t] === 'n/a' ? 'n/a' : d.zs[t]));
    r.push(d.composite);
    logCols.forEach(c => r.push(s.log ? s.log[c.id] : ''));
    return r;
  });
  return toCSV(header, rows);
}
async function buildTrialsCSV(h = DBH) {
  const trials = (await db.all('trials', h)).sort((a, b) => a.id < b.id ? -1 : 1);
  const first = ['id', 'sessionId', 'test', 'block', 'trial'];
  const keys = new Set(); trials.forEach(t => Object.keys(t).forEach(k => keys.add(k)));
  const header = first.concat([...keys].filter(k => !first.includes(k)).sort());
  return toCSV(header, trials.map(t => header.map(k => typeof t[k] === 'boolean' ? (t[k] ? 'yes' : 'no') : t[k])));
}
async function buildBackup(h = DBH) {
  const stores = {};
  for (const s of STORES) stores[s] = await db.all(s, h);
  return { schemaVersion: SCHEMA_VERSION, app: 'cogtest', appVersion: APP_VERSION, configVersion: CONFIG_VERSION, exportedAt: new Date().toISOString(), stores };
}
async function exportFiles(h = DBH) {
  const day = localDate();
  return [
    new File([await buildSessionsCSV(h)], 'cogtest-sessions-' + day + '.csv', { type: 'text/csv' }),
    new File([await buildTrialsCSV(h)], 'cogtest-trials-' + day + '.csv', { type: 'text/csv' }),
    new File([await buildTrainingCSV(h)], 'cogtest-training-' + day + '.csv', { type: 'text/csv' }),
    new File([JSON.stringify(await buildBackup(h))], 'cogtest-backup-' + day + '.json', { type: 'application/json' })
  ];
}
function downloadFile(f) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
// Share sheet first (Web Share with files); anything the browser refuses to share is downloaded instead.
async function deliver(files, { forceDownload = false } = {}) {
  let shared = [], downloaded = [];
  if (!forceDownload && navigator.canShare) {
    const ok = files.filter(f => { try { return navigator.canShare({ files: [f] }); } catch (e) { return false; } });
    if (ok.length) {
      try { await navigator.share({ files: ok, title: 'CogTest export' }); shared = ok; }
      catch (e) { if (e.name === 'AbortError') return { cancelled: true, shared, downloaded }; }
    }
  }
  for (const f of files) if (!shared.includes(f)) { downloadFile(f); downloaded.push(f); await sleep(400); }
  return { cancelled: false, shared, downloaded };
}
async function doExport(opts) {
  const files = await exportFiles();
  const r = await deliver(files, opts);
  if (!r.cancelled) await db.setMeta('lastExport', new Date().toISOString());
  r.files = files;
  return r;
}
function checkBackup(obj) {
  if (!obj || typeof obj !== 'object' || obj.app !== 'cogtest' || !obj.stores) return 'Not a CogTest backup file.';
  if (typeof obj.schemaVersion !== 'number') return 'Backup has no schema version.';
  if (obj.schemaVersion > SCHEMA_VERSION) return 'Backup schema version ' + obj.schemaVersion + ' is newer than this app supports (' + SCHEMA_VERSION + ').';
  for (const s of STORES) if (!Array.isArray(obj.stores[s]) && !(s === 'training' && obj.schemaVersion < 2)) return 'Backup is missing the "' + s + '" store.';
  return null;
}
function backupPreview(obj) {
  const dates = obj.stores.sessions.map(s => s.localDate).filter(Boolean).sort();
  return { sessions: obj.stores.sessions.length, from: dates[0] || null, to: dates[dates.length - 1] || null, schedules: obj.stores.schedules.length, trials: obj.stores.trials.length, training: (obj.stores.training || []).length };
}
async function importBackup(obj, mode, h = DBH) {
  let added = 0, skipped = 0;
  if (mode === 'replace') await db.clear(STORES, h);
  for (const s of STORES) {
    const keyName = s === 'meta' ? 'key' : 'id';
    const existing = new Set(mode === 'replace' ? [] : (await db.all(s, h)).map(r => r[keyName]));
    const toAdd = (obj.stores[s] || []).filter(r => { if (existing.has(r[keyName])) { skipped++; return false; } return true; });
    if (toAdd.length) await db.putMany(s, toAdd, h);
    added += toAdd.length;
  }
  return { added, skipped };
}
