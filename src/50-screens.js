// ===================== Router =====================
const SCREENS = {};
function go(name, ...args) { if (IN_SESSION && name !== 'home') return; return SCREENS[name](...args); }
let UPDATE_REG = null, UPDATE_ACCEPTED = false;

// ===================== Home =====================
SCREENS.home = async () => {
  const sessions = await db.all('sessions'), epochs = await getEpochs();
  const lastExport = await db.meta('lastExport', null);
  const pc = practiceCount(sessions, epochs);
  const banners = [];
  if (UPDATE_REG) banners.push(h('div', { class: 'banner info row', style: { justifyContent: 'space-between' } }, 'Update available', h('button', { class: 'primary small', onclick: applyUpdate }, 'Reload')));
  const days = lastExport ? (Date.now() - Date.parse(lastExport)) / 86400000 : null;
  if (sessions.length && (days == null || days > CONFIG.exportReminderDays))
    banners.push(h('div', { class: 'banner' }, lastExport ? 'Last export was ' + Math.floor(days) + ' days ago. ' : 'You have never exported your data. ', h('a', { href: '#', onclick: e => { e.preventDefault(); go('export'); } }, 'Export now')));
  const today = localDate();
  const doneToday = sessions.some(s => s.localDate === today && s.main && s.complete);
  const mainDays = new Set(sessions.filter(s => s.main && s.complete).map(s => s.localDate));
  let streak = 0; for (let d = doneToday ? today : addDays(today, -1); mainDays.has(d); d = addDays(d, -1)) streak++;
  const btn = (label, fn, cls = '') => h('button', { class: cls, onclick: fn }, label);
  show(page('CogTest', banners,
    h('p', { class: 'muted' }, (pc < CONFIG.practiceSessions ? 'Practice phase: ' + pc + ' of ' + CONFIG.practiceSessions + ' sessions done.' : 'Baseline ready.') +
      (doneToday ? ' Today\'s main session is done ✓ (another one would be saved as an extra).' : ' Today\'s session: not done yet.') +
      (streak > 1 ? ' Streak: ' + streak + ' days.' : '')),
    h('div', { class: 'grid' },
      btn('▶ Start session', startSession, 'primary'),
      btn('Training', () => go('training')),
      btn('Practice mode', () => go('practice')),
      btn('Tonight', () => go('tonight')),
      btn('History', () => go('history')),
      btn('Schedule', () => go('schedule')),
      btn('Export', () => go('export')),
      btn('Import', () => go('import')),
      btn('Settings', () => go('settings')),
      btn('Help', () => go('help'))),
    DEV ? h('div', { class: 'card' }, h('h3', null, 'Dev mode'),
      h('div', { class: 'row' },
        h('button', { class: devShortOn() ? 'on' : '', onclick: () => { localStorage.setItem('cogtest-devshort', devShortOn() ? '0' : '1'); go('home'); } }, 'Short tests: ' + (devShortOn() ? 'ON' : 'off')),
        h('button', { onclick: () => go('selftest') }, 'Run self-tests'))) : null,
    h('p', { class: 'muted small', style: { marginTop: '30px' } }, 'v' + APP_VERSION + ' · config ' + CONFIG_VERSION + (DEV ? ' · dev' : ''))));
};

SCREENS.practice = () => show(page('Practice mode', h('p', { class: 'muted' }, 'A short version of one test. Nothing is saved.'),
  h('div', { class: 'grid' }, TESTS.map(t => h('button', { onclick: () => practiceRun(t) }, TEST_NAMES[t])))));

SCREENS.help = () => show(page('Help',
  h('h3', null, 'Daily routine'), h('p', null, 'Do one session per day, ideally at the same time. Hold the phone in landscape with both hands. A session is a check-in, four tests (about 12 minutes), and a short daily log.'),
  h('h3', null, 'Practice and baseline'), h('p', null, 'The first ' + CONFIG.practiceSessions + ' complete, valid main sessions are the practice phase. The last ' + CONFIG.baselineWindow + ' of them form your baseline. After that, results show z-scores (higher is always better) and a composite score.'),
  h('h3', null, 'Valid tests'), h('p', null, 'Switching apps, pulling down notifications or locking the screen during a test marks that test invalid. Only the first session each day is the main session; others are saved as extras.'),
  h('h3', null, 'Schedule'), h('p', null, 'Create an experiment in Schedule. Each night has an assigned condition; mark it on the Tonight screen. The session on a given day is linked to the previous night.'),
  h('h3', null, 'Training'), h('p', null, 'Training has adaptive drills for skills used in maths and physics: mental arithmetic, fractions, algebra, matrices, calculus, orders of magnitude and the unit circle. It is separate from the morning test and never affects your baseline. Do the test first, then train, so training does not warm you up for the test.'),
  h('h3', null, 'Your data'), h('p', null, 'Everything is stored only on this phone. Export regularly: it creates sessions.csv, trials.csv, training.csv and backup.json. Import accepts backup.json.'),
  h('h3', null, 'Offline'), h('p', null, 'After installing (browser menu → Install / Add app to Home screen) and opening once online, the app works in airplane mode.'),
  h('h3', null, 'Desktop keys'), h('p', null, 'Space: PVT and 2-back. F / J: Same / Mirror. Number keys, Backspace and Enter: arithmetic.')));

// ===================== Tonight =====================
async function markAssignment(expId, night, status, reason) {
  const e = await db.get('schedules', expId); const i = dayNum(night) - dayNum(e.startDate);
  Object.assign(e.assignments[i], { status, reason: reason || null, markedAt: new Date().toISOString() });
  await db.put('schedules', e);
}
SCREENS.tonight = async () => {
  const e = await activeExperiment(), today = localDate();
  if (!e) return show(page('Tonight', h('p', null, 'No active experiment. Create one in Schedule.'), h('button', { onclick: () => go('schedule') }, 'Schedule')));
  const a = assignmentFor(e, today);
  if (!a) return show(page('Tonight', h('p', null, e.name + ': no assignment tonight (' + (today < e.startDate ? 'starts ' + e.startDate : 'ended') + ').')));
  const status = a.status === 'done' ? h('p', { class: 'ok' }, 'Marked: done as assigned') : a.status === 'not' ? h('p', { class: 'warn' }, 'Marked: not followed (' + a.reason + ')') : null;
  show(page('Tonight', h('p', { class: 'muted' }, e.name + ' · night ' + (a.index + 1) + ' of ' + e.nights + ' · ' + today),
    h('div', { class: 'card', style: { fontSize: '40px', textAlign: 'center', padding: '30px' } }, shownAssignment(e, a)),
    status,
    h('div', { class: 'row' },
      h('button', { class: 'primary', onclick: async () => { await markAssignment(e.id, today, 'done'); go('tonight'); } }, 'Done as assigned'),
      h('button', { onclick: async () => { const r = await promptText('Not followed', 'Short reason:'); if (r == null) return; await markAssignment(e.id, today, 'not', r); go('tonight'); } }, 'Not followed'))));
};

// ===================== Schedule =====================
function keyCSV(e) { return toCSV(['night', 'code', 'condition'], e.assignments.map((a, i) => [addDays(e.startDate, i), a.code, e.conditions[a.cond]])); }
SCREENS.schedule = async () => {
  const e = await activeExperiment();
  const archived = (await db.all('schedules')).filter(x => x.archived);
  if (e) {
    const today = localDate();
    show(page('Schedule',
      h('div', { class: 'card' }, h('h2', null, e.name),
        h('p', null, 'Conditions: ' + (e.coded && !e.unblindedAt ? '(hidden, coded mode)' : e.conditions.join(', '))),
        h('p', null, e.nights + ' nights from ' + e.startDate + ' · block size ' + e.blockSize + ' · seed ' + e.seed + (e.coded ? ' · coded' + (e.unblindedAt ? ', unblinded ' + e.unblindedAt.slice(0, 10) : '') : '')),
        h('div', { class: 'row' },
          e.coded && !e.unblindedAt ? h('button', { onclick: async () => {
            if (!(await confirmBox('Unblind?', 'This reveals which code is which condition. The time of unblinding is recorded.', 'Unblind', 'danger'))) return;
            e.unblindedAt = new Date().toISOString(); await db.put('schedules', e); go('schedule'); } }, 'Unblind') : null,
          h('button', { class: 'danger', onclick: async () => {
            if (!(await confirmBox('End experiment?', 'It will be archived and stay visible in History. You can then create a new one.', 'End and archive', 'danger'))) return;
            e.archived = true; e.archivedAt = new Date().toISOString(); await db.put('schedules', e); go('schedule'); } }, 'End and archive'))),
      h('table', null, h('tr', null, h('th', null, 'Night'), h('th', null, 'Assignment'), h('th', null, 'Status')),
        e.assignments.map((a, i) => { const n = addDays(e.startDate, i); return h('tr', { style: n === today ? { background: '#1a2733' } : null }, h('td', null, n), h('td', null, e.coded ? a.code + (e.unblindedAt ? ' = ' + e.conditions[a.cond] : '') : e.conditions[a.cond]), h('td', null, a.status === 'done' ? '✓ done' : a.status === 'not' ? '✗ ' + (a.reason || '') : '')); }))));
    return;
  }
  // creation form
  const name = h('input', { type: 'text', placeholder: 'e.g. Magnesium test', style: { width: '100%' } });
  const condBox = h('div');
  const addCond = (v = '') => { if (condBox.children.length >= 4) return; condBox.append(h('div', { class: 'row', style: { margin: '6px 0' } }, h('input', { type: 'text', value: v, placeholder: 'Condition label' }), h('button', { type: 'button', class: 'small', onclick: ev => { if (condBox.children.length > 2) ev.target.parentElement.remove(); } }, '✕'))); };
  addCond('A'); addCond('B');
  const nights = h('input', { type: 'number', value: 28, min: 2, inputmode: 'numeric' });
  const start = h('input', { type: 'date', value: localDate() });
  const block = h('input', { type: 'number', value: 4, min: 2, inputmode: 'numeric' });
  const coded = h('input', { type: 'checkbox' });
  const err = h('div', { class: 'bad' });
  show(page('Schedule', h('h2', null, 'New experiment'),
    h('label', null, 'Name'), name,
    h('label', null, 'Conditions (2–4)'), condBox, h('button', { type: 'button', class: 'small', onclick: () => addCond() }, '+ Add condition'),
    h('label', null, 'Number of nights'), nights,
    h('label', null, 'Start date (first night)'), start,
    h('label', null, 'Block size (multiple of the number of conditions)'), block,
    h('label', null, h('span', null, coded, ' Coded mode (shows only codes like "Packet 07")')),
    err,
    h('button', { class: 'primary', style: { marginTop: '16px' }, onclick: async () => {
      const conds = [...condBox.querySelectorAll('input')].map(i => i.value.trim()).filter(Boolean);
      const n = parseInt(nights.value, 10), bs = parseInt(block.value, 10);
      if (!name.value.trim()) return err.textContent = 'Enter a name.';
      if (conds.length < 2 || conds.length > 4) return err.textContent = 'Enter 2–4 condition labels.';
      if (new Set(conds).size !== conds.length) return err.textContent = 'Condition labels must differ.';
      if (!(n >= 2)) return err.textContent = 'Enter the number of nights.';
      if (!start.value) return err.textContent = 'Pick a start date.';
      if (!(bs >= conds.length) || bs % conds.length) return err.textContent = 'Block size must be a multiple of ' + conds.length + '.';
      const seed = newSeed();
      const ex = { id: 'exp-' + new Date().toISOString(), name: name.value.trim(), conditions: conds, nights: n, startDate: start.value, blockSize: bs, coded: coded.checked, seed,
        assignments: genSchedule({ conditions: conds, nights: n, blockSize: bs, seed }), createdAt: new Date().toISOString(), archived: false, unblindedAt: null, keyShownAt: null };
      if (ex.coded) {
        ex.keyShownAt = new Date().toISOString();
        await db.put('schedules', ex);
        const f = new File([keyCSV(ex)], 'key.csv', { type: 'text/csv' });
        await modal('Code key (shown once)', h('div', null, h('p', { class: 'warn' }, 'Give this to the person preparing the packets. After you close this, the key is hidden until you unblind.'),
          h('table', null, h('tr', null, h('th', null, 'Night'), h('th', null, 'Code'), h('th', null, 'Condition')), ex.assignments.map((a, i) => h('tr', null, h('td', null, addDays(ex.startDate, i)), h('td', null, a.code), h('td', null, conds[a.cond])))),
          h('button', { style: { marginTop: '10px' }, onclick: () => deliver([f]) }, 'Share / download key.csv')), [{ label: 'Close and hide key', value: true, cls: 'primary' }]);
      } else await db.put('schedules', ex);
      go('schedule');
    } }, 'Create experiment'),
    archived.length ? h('div', null, h('h2', null, 'Archived'), archived.map(x => h('p', null, x.name + ' (' + x.startDate + ', ' + x.nights + ' nights) · see History'))) : null));
};

// ===================== Export / Import =====================
SCREENS.export = async () => {
  const last = await db.meta('lastExport', null), msg = h('div');
  const run = async force => {
    msg.textContent = 'Preparing…';
    try {
      const r = await doExport({ forceDownload: force });
      msg.textContent = r.cancelled ? 'Cancelled.' : 'Done. ' + (r.shared.length ? 'Shared: ' + r.shared.map(f => f.name).join(', ') + '. ' : '') + (r.downloaded.length ? 'Downloaded: ' + r.downloaded.map(f => f.name).join(', ') + '.' : '');
      if (!r.cancelled) msg.append(h('p', { class: 'muted small' }, 'If a file did not arrive (some browsers block several downloads at once), tap it here: '),
        h('div', { class: 'row' }, r.files.map(f => h('button', { class: 'small', onclick: () => downloadFile(f) }, f.name))));
    } catch (e) { msg.textContent = 'Export failed: ' + e.message; }
  };
  show(page('Export', h('p', null, 'Creates sessions.csv, trials.csv, training.csv and backup.json. Files go to Android\'s share menu; anything the share menu does not accept (usually the .json) is saved to Downloads.'),
    h('p', { class: 'muted' }, 'Last export: ' + (last ? new Date(last).toLocaleString() : 'never')),
    h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => run(false) }, 'Export via share menu'), h('button', { onclick: () => run(true) }, 'Download all files')), msg));
};
SCREENS.import = () => {
  const file = h('input', { type: 'file', accept: '.json,application/json' }), out = h('div');
  file.addEventListener('change', async () => {
    out.replaceChildren();
    let obj; try { obj = JSON.parse(await file.files[0].text()); } catch (e) { return out.append(h('p', { class: 'bad' }, 'Could not read the file as JSON.')); }
    const bad = checkBackup(obj); if (bad) return out.append(h('p', { class: 'bad' }, bad));
    const p = backupPreview(obj);
    out.append(h('div', { class: 'card' }, h('p', null, 'Schema version ' + obj.schemaVersion + ' · exported ' + (obj.exportedAt || '?')),
      h('p', null, p.sessions + ' sessions' + (p.from ? ' from ' + p.from + ' to ' + p.to : '') + ' · ' + p.trials + ' trials · ' + p.schedules + ' schedules · ' + p.training + ' training runs'),
      h('div', { class: 'row' },
        h('button', { class: 'primary', onclick: async () => { const r = await importBackup(obj, 'merge'); await refreshBaselines(await db.all('sessions')); out.replaceChildren(h('p', { class: 'ok' }, 'Merged: ' + r.added + ' records added, ' + r.skipped + ' already present (skipped).')); } }, 'Merge (default)'),
        h('button', { class: 'danger', onclick: async () => {
          if (!(await typedConfirm('Replace all data?', 'Your current data will first be exported (downloaded), then deleted and replaced by this backup.', 'REPLACE'))) return;
          await doExport({ forceDownload: true });
          const r = await importBackup(obj, 'replace'); await refreshBaselines(await db.all('sessions'));
          out.replaceChildren(h('p', { class: 'ok' }, 'Replaced. ' + r.added + ' records imported.')); } }, 'Replace'))));
  });
  show(page('Import', h('p', null, 'Choose a backup.json file exported by this app.'), file, out));
};

// ===================== Settings =====================
SCREENS.settings = async () => {
  const st = await getSettings(), logDef = await getLogDef();
  const persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null;
  const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null;
  const save = async patch => { await db.setMeta('settings', Object.assign(st, patch)); go('settings'); };
  const opt = (cur, val, label, key) => h('button', { class: cur === val ? 'on' : '', onclick: () => save({ [key]: val }) }, label);
  const epochs = await getEpochs();
  show(page('Settings',
    h('h2', null, 'Dominant hand'), h('div', { class: 'row' }, opt(st.hand, 'left', 'Left', 'hand'), opt(st.hand, 'right', 'Right', 'hand')),
    h('h2', null, 'Instruction screens'), h('div', { class: 'row' }, opt(st.instructions, 'auto', 'Full for first 3 sessions', 'instructions'), opt(st.instructions, 'full', 'Always full', 'instructions'), opt(st.instructions, 'short', 'Always short', 'instructions')),
    h('h2', null, 'Daily log fields'), h('p', { class: 'muted small' }, 'Field list version ' + logDef.version), logEditor(logDef),
    h('h2', null, 'Storage'),
    h('p', null, 'Persistent storage: ', persisted == null ? 'not supported' : persisted ? h('span', { class: 'ok' }, 'granted') : h('span', { class: 'warn' }, 'not granted '),
      persisted === false ? h('button', { class: 'small', onclick: async () => { await navigator.storage.persist(); go('settings'); } }, 'Ask again') : null),
    h('p', null, 'Storage used: ' + (est ? (est.usage / 1024).toFixed(0) + ' KB of ' + (est.quota / 1048576).toFixed(0) + ' MB available' : 'unknown')),
    h('h2', null, 'Baseline'),
    h('p', { class: 'muted small' }, epochs.length > 1 ? 'Re-baselines: ' + epochs.slice(1).map(e => e.date + ' (' + e.reason + ')').join('; ') : 'No re-baseline yet.'),
    h('button', { onclick: async () => {
      const r = await promptText('Re-baseline', 'Starts a new practice phase of ' + CONFIG.practiceSessions + ' sessions. Old data is kept. Reason (e.g. new phone):');
      if (r == null) return;
      if (!(await confirmBox('Start new practice phase?', 'Reason: ' + r, 'Re-baseline', 'danger'))) return;
      const eps = await db.meta('epochs', []);
      eps.push({ start: new Date().toISOString(), date: localDate(), reason: r });
      await db.setMeta('epochs', eps); await refreshBaselines(await db.all('sessions')); go('settings');
    } }, 'Re-baseline…'),
    h('h2', null, 'Delete all data'),
    h('button', { class: 'danger', onclick: async () => {
      const ex = await modal('Export first?', h('p', null, 'Do you want to export your data before deleting it?'), [{ label: 'Cancel', value: 'cancel' }, { label: 'Skip export', value: 'skip' }, { label: 'Export first', value: 'export', cls: 'primary' }]);
      if (ex === 'cancel') return;
      if (ex === 'export') await doExport({ forceDownload: true });
      if (!(await typedConfirm('Delete all data?', 'This removes every session, trial, schedule and setting from this phone.', 'DELETE'))) return;
      await db.clear(); await db.setMeta('persistAsked', true); go('home');
    } }, 'Delete all data…'),
    h('p', { class: 'muted small', style: { marginTop: '30px' } }, 'App ' + APP_VERSION + ' · config ' + CONFIG_VERSION + ' · backup schema ' + SCHEMA_VERSION)));
};
const FIELD_TYPES = { number: 'Number', yesno: 'Yes/no', time: 'Time', choice: 'Choice list', text: 'Text', condition: 'Condition (from schedule)' };
function logEditor(logDef) {
  const saveDef = async () => { logDef.version++; await db.setMeta('logFields', logDef); go('settings'); };
  const visible = logDef.fields.filter(f => !f.deleted);
  const move = async (f, d) => {
    const vi = visible.indexOf(f), other = visible[vi + d]; if (!other) return;
    const a = logDef.fields.indexOf(f), b = logDef.fields.indexOf(other);
    [logDef.fields[a], logDef.fields[b]] = [logDef.fields[b], logDef.fields[a]]; await saveDef();
  };
  return h('div', null,
    visible.map((f, i) => h('div', { class: 'row card', style: { justifyContent: 'space-between' } },
      h('span', null, h('b', null, f.label), ' ', h('span', { class: 'muted small' }, FIELD_TYPES[f.type] + (f.type === 'number' ? ' ' + (f.min ?? '') + '–' + (f.max ?? '') + ' step ' + (f.step ?? 'any') : '') + (f.type === 'choice' ? ': ' + (f.options || []).join(' / ') : ''))),
      h('span', { class: 'row' },
        h('button', { class: 'small', disabled: i === 0, onclick: () => move(f, -1) }, '↑'),
        h('button', { class: 'small', disabled: i === visible.length - 1, onclick: () => move(f, 1) }, '↓'),
        h('button', { class: 'small', onclick: async () => { const r = await fieldDialog(f); if (r) { Object.assign(f, r); await saveDef(); } } }, 'Edit'),
        h('button', { class: 'small danger', onclick: async () => { if (await confirmBox('Delete field?', '"' + f.label + '" will be hidden from new sessions. Its old data is kept.', 'Delete', 'danger')) { f.deleted = true; f.deletedAt = new Date().toISOString(); await saveDef(); } } }, '✕')))),
    h('button', { onclick: async () => { const r = await fieldDialog(null); if (r) { logDef.fields.push(Object.assign({ id: 'f' + Date.now().toString(36) }, r)); await saveDef(); } } }, '+ Add field'));
}
async function fieldDialog(f) {
  f = f || { label: '', type: 'number' };
  const label = h('input', { type: 'text', value: f.label, style: { width: '100%' } });
  const type = h('select', null, Object.entries(FIELD_TYPES).map(([k, v]) => h('option', { value: k, selected: k === f.type }, v)));
  const min = h('input', { type: 'number', value: f.min ?? '', placeholder: 'min' }), max = h('input', { type: 'number', value: f.max ?? '', placeholder: 'max' }), step = h('input', { type: 'number', value: f.step ?? '', placeholder: 'step' });
  const opts = h('textarea', { value: (f.options || []).join('\n'), placeholder: 'One option per line' });
  const numBox = h('div', null, h('label', null, 'Min / max / step'), h('div', { class: 'row' }, min, max, step));
  const optBox = h('div', null, h('label', null, 'Options'), opts);
  const sync = () => { numBox.style.display = type.value === 'number' ? '' : 'none'; optBox.style.display = type.value === 'choice' ? '' : 'none'; };
  type.addEventListener('change', sync); sync();
  const ok = await modal(f.id ? 'Edit field' : 'New field', h('div', null, h('label', null, 'Label'), label, h('label', null, 'Type'), type, numBox, optBox),
    [{ label: 'Cancel', value: false }, { label: 'Save', value: true, cls: 'primary', check: () => label.value.trim() && (type.value !== 'choice' || opts.value.trim()) }]);
  if (!ok) return null;
  const num = v => v === '' ? null : Number(v);
  const r = { label: label.value.trim(), type: type.value };
  if (r.type === 'number') Object.assign(r, { min: num(min.value), max: num(max.value), step: num(step.value) });
  if (r.type === 'choice') r.options = opts.value.split('\n').map(s => s.trim()).filter(Boolean);
  return r;
}
