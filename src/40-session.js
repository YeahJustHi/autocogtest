// ===================== UI helpers =====================
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) for (const k in props) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) { if (c == null || c === false) continue; el.append(c instanceof Node ? c : String(c)); }
  return el;
}
const APP = () => document.getElementById('app');
function show(node) { APP().replaceChildren(node); window.scrollTo(0, 0); }
function page(title, ...kids) {
  return h('div', { class: 'page' }, h('div', { class: 'row', style: { justifyContent: 'space-between' } }, h('h1', null, title), title !== 'CogTest' ? h('button', { class: 'small', onclick: () => go('home') }, '← Home') : null), ...kids);
}
function modal(title, body, buttons) {
  return new Promise(res => {
    const bg = h('div', { class: 'modal-bg' });
    const btns = buttons.map(b => h('button', { class: b.cls || '', onclick: () => { if (b.check && !b.check()) return; bg.remove(); res(b.value); } }, b.label));
    bg.append(h('div', { class: 'modal' }, h('h2', null, title), body, h('div', { class: 'row', style: { marginTop: '16px' } }, btns)));
    document.body.append(bg);
  });
}
const alertBox = (title, text) => modal(title, h('p', null, text), [{ label: 'OK', value: true, cls: 'primary' }]);
const confirmBox = (title, text, yes = 'Yes', cls = 'primary') => modal(title, h('p', null, text), [{ label: 'Cancel', value: false }, { label: yes, value: true, cls }]);
async function typedConfirm(title, text, word) {
  const inp = h('input', { type: 'text', autocapitalize: 'characters', placeholder: 'Type ' + word });
  const ok = await modal(title, h('div', null, h('p', null, text), h('p', null, 'Type ', h('b', null, word), ' to confirm.'), inp),
    [{ label: 'Cancel', value: false }, { label: 'Confirm', value: true, cls: 'danger', check: () => inp.value.trim() === word }]);
  return ok;
}
async function promptText(title, text, placeholder = '') {
  const inp = h('input', { type: 'text', placeholder, style: { width: '100%' } });
  const ok = await modal(title, h('div', null, h('p', null, text), inp), [{ label: 'Cancel', value: false }, { label: 'OK', value: true, cls: 'primary', check: () => inp.value.trim().length > 0 }]);
  return ok ? inp.value.trim() : null;
}

// ===================== Instructions =====================
const INSTR = {
  pvt: {
    full: ['Keep your eyes on the top of the screen.', 'A counter will appear at random moments and start counting up.',
      'As soon as you see it, tap the large TAP area under your thumb (desktop: Space).',
      'Don\'t tap before the counter appears: that counts as "Too early".', 'This lasts about 3 minutes.'],
    short: 'Tap as soon as the counter appears.'
  },
  nback: {
    full: ['Letters appear one at a time in the centre.', 'Tap MATCH (desktop: Space) when the letter is the same as the one shown TWO letters before.',
      'Example: B, K, B → tap on the second B.', 'Don\'t tap for other letters. Only your first tap per letter counts.',
      'There are 3 blocks of 25 letters with a 10-second break between them.'],
    short: 'Tap MATCH when the letter matches the one 2 back.'
  },
  rotation: {
    full: ['Two shapes appear side by side.', 'The right shape is either the SAME shape turned around, or a MIRROR image of it turned around.',
      'Tap SAME (left thumb, desktop: F) or MIRROR (right thumb, desktop: J).', 'Be as quick and as accurate as you can. Each pair disappears after 7.5 seconds.'],
    short: 'SAME (left, F) or MIRROR (right, J)?'
  },
  arithmetic: {
    full: ['Solve as many problems as you can in 2 minutes.', 'Type the answer on the number pad on the right (desktop: number keys), then press ⏎ (Enter).',
      'Use ⌫ to fix a typo before you press Enter. A wrong answer is counted and the next problem appears.'],
    short: 'Solve as many as you can: type the answer, then ⏎.'
  }
};
function instructionScreen(test, full, { practice = false } = {}) {
  return new Promise(res => {
    const it = INSTR[test];
    show(h('div', { class: 'page' },
      h('h1', null, (practice ? 'Practice: ' : '') + TEST_NAMES[test]),
      full ? h('ul', { style: { fontSize: '22px', lineHeight: '1.5' } }, it.full.map(l => h('li', null, l))) : h('p', { style: { fontSize: '26px' } }, it.short),
      practice ? h('p', { class: 'muted' }, 'Practice data is not saved.') : null,
      h('button', { class: 'primary', style: { fontSize: '24px', padding: '18px 40px', marginTop: '20px' }, onclick: res }, 'Begin')));
  });
}

// ===================== Session flow (section 4) =====================
let IN_SESSION = false;
function devShortOn() { return DEV && localStorage.getItem('cogtest-devshort') === '1'; }
function saveTrial(sessionId, test, tr) {
  const rec = Object.assign({ id: sessionId + '|' + test + '|' + (tr.block || 1) + '|' + String(tr.trial).padStart(3, '0'), sessionId, test, block: tr.block || 1 }, tr);
  db.put('trials', rec).catch(e => console.error(e));
}
function scaleQuestion(title, lo, hi, loLabel, hiLabel) {
  return new Promise(res => {
    const btns = []; for (let i = lo; i <= hi; i++) btns.push(h('button', { onclick: () => res(i) }, String(i)));
    show(h('div', { class: 'page' }, h('h1', null, title), h('div', { class: 'scale' }, btns),
      h('div', { class: 'row muted', style: { justifyContent: 'space-between', marginTop: '10px' } }, h('span', null, lo + ' = ' + loLabel), h('span', null, hi + ' = ' + hiLabel))));
  });
}
async function startSession() {
  if (IN_SESSION) return;
  IN_SESSION = true;
  try {
    await Device.enter();
    const sessions = await db.all('sessions'), epochs = await getEpochs(), settings = await getSettings(), logDef = await getLogDef();
    const today = localDate(), shortened = devShortOn();
    const main = !shortened && !sessions.some(s => s.localDate === today && s.main && s.complete);
    const pc = practiceCount(sessions, epochs);
    const exps = await db.all('schedules');
    const lk = sessionLink({ localDate: today }, exps);
    const full = settings.instructions === 'full' || (settings.instructions === 'auto' && sessions.filter(s => !s.shortened).length < 3);
    const s = {
      id: new Date().toISOString(), localDate: today, startedAt: new Date().toISOString(), endedAt: null,
      appVersion: APP_VERSION, configVersion: CONFIG_VERSION, logFieldVersion: logDef.version,
      device: { ua: navigator.userAgent, screen: screen.width + 'x' + screen.height, viewport: innerWidth + 'x' + innerHeight, dpr: window.devicePixelRatio || 1 },
      seed: newSeed(), checkin: {}, log: {},
      schedule: lk ? { experimentId: lk.e.id, experiment: lk.e.name, night: lk.a.night, assignment: shownAssignment(lk.e, lk.a), cond: lk.a.cond, followed: lk.a.status || null } : null,
      phase: pc < CONFIG.practiceSessions ? 'practice' : 'post-practice', practiceIndex: pc < CONFIG.practiceSessions ? pc + 1 : null,
      main, complete: false, aborted: false, shortened, orientationLocked: !Device.lockFailed, tests: {}
    };
    await db.put('sessions', s);
    if (!(await db.meta('firstSessionDate', null))) await db.setMeta('firstSessionDate', today);
    s.checkin.alertness = await scaleQuestion('How alert do you feel right now?', 1, 9, 'very alert', 'very drowsy');
    s.checkin.motivation = await scaleQuestion('How motivated are you for this session?', 1, 5, 'not at all', 'very');
    await db.put('sessions', s);
    const seedRng = mulberry32(s.seed);
    const testSeeds = TESTS.map(() => Math.floor(seedRng() * 4294967296));
    for (let i = 0; i < TESTS.length; i++) {
      const t = TESTS[i];
      await instructionScreen(t, full);
      await countdownScreen(null, TEST_NAMES[t] + ' starts in', 3000);
      s.tests[t] = { status: 'running', valid: false, reasons: ['not finished'], startedAt: new Date().toISOString() };
      await db.put('sessions', s);
      const { result, interrupted } = await RUNNERS[t]({ seed: testSeeds[i], hand: settings.hand, short: shortened, onTrial: tr => saveTrial(s.id, t, tr) });
      s.tests[t] = result;
      await db.put('sessions', s);
      if (interrupted) {
        const c = await modal('Test interrupted', h('p', null, TEST_NAMES[t] + ' was marked invalid (' + interrupted + '). Its data is kept.'),
          [{ label: 'Abort session', value: 'abort', cls: 'danger' }, { label: i < 3 ? 'Continue with next test' : 'Continue', value: 'go', cls: 'primary' }]);
        if (c === 'abort') { s.aborted = true; break; }
        await Device.enter();
      }
      if (i < TESTS.length - 1) await countdownScreen(null, 'Next: ' + TEST_NAMES[TESTS[i + 1]] + ' in', shortened ? DEV_SHORT.interTestMs : CONFIG.interTestCountdownMs, 'Rest your eyes.');
    }
    if (!s.aborted) {
      const exps2 = await db.all('schedules');
      s.log = await logScreen(await getLogDef(), sessionLink(s, exps2));
      s.logFieldVersion = (await getLogDef()).version;
      const lk2 = sessionLink(s, await db.all('schedules'));
      if (lk2 && s.schedule) s.schedule.followed = lk2.a.status || null;
      s.complete = true;
    }
    s.endedAt = new Date().toISOString();
    await db.put('sessions', s);
    if (s.complete && s.main) { // only one main session per day: earlier unfinished ones become extras
      for (const o of await db.all('sessions')) if (o.id !== s.id && o.localDate === s.localDate && o.main && !o.complete) { o.main = false; await db.put('sessions', o); }
    }
    await refreshBaselines(await db.all('sessions'));
    await Device.exit();
    IN_SESSION = false;
    await resultsScreen(s);
  } catch (e) {
    console.error(e);
    IN_SESSION = false; await Device.exit();
    await alertBox('Error', String(e && e.message || e));
    go('home');
  }
}

// Daily log form (section 4 step 3 / section 11)
function fieldInput(f, value, lk) {
  if (f.type === 'number') return h('input', { type: 'number', inputmode: 'decimal', min: f.min, max: f.max, step: f.step || 'any', value: value != null ? value : '' });
  if (f.type === 'time') return h('input', { type: 'time', value: value || '' });
  if (f.type === 'text') return h('textarea', { value: value || '' });
  if (f.type === 'yesno' || f.type === 'choice') {
    const opts = f.type === 'yesno' ? ['yes', 'no'] : (f.options || []);
    const wrap = h('div', { class: 'row' }); wrap.value = value != null ? value : '';
    opts.forEach(o => { const b = h('button', { type: 'button', class: o === wrap.value ? 'on' : '', onclick: () => { wrap.value = wrap.value === o ? '' : o; [...wrap.children].forEach(c => c.classList.toggle('on', c.textContent === wrap.value)); } }, o); wrap.append(b); });
    return wrap;
  }
  if (f.type === 'condition') {
    const wrap = h('div'); wrap.value = lk ? shownAssignment(lk.e, lk.a) : '';
    if (!lk) { wrap.append(h('div', { class: 'muted' }, 'No schedule assignment for last night.')); return wrap; }
    wrap.append(h('div', { style: { fontSize: '22px' } }, wrap.value + '  ', h('span', { class: 'muted small' }, '(' + lk.e.name + ', night of ' + lk.a.night + ')')));
    if (!lk.a.status) {
      const row = h('div', { class: 'row', style: { marginTop: '8px' } }, h('span', { class: 'muted' }, 'Was it followed?'),
        h('button', { type: 'button', class: 'small', onclick: async () => { await markAssignment(lk.e.id, lk.a.night, 'done'); row.replaceWith(h('div', { class: 'ok' }, 'Marked: done as assigned')); } }, 'Done as assigned'),
        h('button', { type: 'button', class: 'small', onclick: async () => { const r = await promptText('Not followed', 'Short reason:'); if (r == null) return; await markAssignment(lk.e.id, lk.a.night, 'not', r); row.replaceWith(h('div', { class: 'warn' }, 'Marked: not followed (' + r + ')')); } }, 'Not followed'));
      wrap.append(row);
    } else wrap.append(h('div', { class: lk.a.status === 'done' ? 'ok' : 'warn' }, lk.a.status === 'done' ? 'Done as assigned' : 'Not followed: ' + (lk.a.reason || '')));
    return wrap;
  }
  return h('input', { type: 'text', value: value || '' });
}
function logScreen(logDef, lk) {
  return new Promise(res => {
    const fields = logDef.fields.filter(f => !f.deleted);
    const inputs = fields.map(f => ({ f, el: fieldInput(f, null, lk) }));
    const err = h('div', { class: 'bad' });
    show(page('Daily log', h('p', { class: 'muted' }, 'Testing is done. Fill in today\'s log.'),
      inputs.map(({ f, el }) => h('div', null, h('label', null, f.label + (f.type === 'number' && (f.min != null || f.max != null) ? ' (' + (f.min ?? '') + '–' + (f.max ?? '') + ')' : '')), el)),
      err,
      h('button', { class: 'primary', style: { marginTop: '20px' }, onclick: () => {
        const out = {};
        for (const { f, el } of inputs) {
          let v = el.value;
          if (f.type === 'number') {
            if (v === '') v = null; else { v = Number(v); if (!isFinite(v) || (f.min != null && f.min !== '' && v < f.min) || (f.max != null && f.max !== '' && v > f.max)) { err.textContent = f.label + ': value out of range.'; return; } }
          }
          out[f.id] = v === '' ? null : v;
        }
        res(out);
      } }, 'Save log')));
  });
}

// ===================== Results (section 4 step 4) =====================
function summaryTable(test, x) {
  if (!x) return h('p', { class: 'muted' }, 'Not run.');
  const sm = x.summary || {};
  const rows = SUMMARY_KEYS[test].map(k => h('tr', null, h('td', null, k), h('td', null, fmt(sm[k], k.includes('Rate') || k === 'accuracy' || k === 'score' ? 3 : 2))));
  return h('div', null,
    h('div', { class: x.valid ? 'ok' : 'bad' }, x.valid ? 'Valid' : 'Invalid: ' + (x.reasons || []).join('; ')),
    x.timingFlag ? h('div', { class: 'warn' }, 'Timing problem flagged') : null,
    (DEV && x.frames) ? h('div', { class: 'muted small' }, 'frames: mean ' + x.frames.mean + ' ms, max ' + x.frames.max + ' ms, >50 ms: ' + x.frames.long + ' of ' + x.frames.n + ' · stray touches: ' + (x.stray || []).length) : null,
    h('table', null, rows));
}
async function resultsScreen(s) {
  const baselines = await db.meta('baselines', []), epochs = await getEpochs();
  const d = derive(s, baselines, epochs);
  // change vs the average of up to 7 previous main sessions (same config version, valid test)
  const prev = (await db.all('sessions')).filter(o => o.id < s.id && o.main && o.complete && !o.shortened && o.configVersion === s.configVersion).sort((a, b) => a.id < b.id ? 1 : -1);
  const vsRecent = t => {
    const m = MAIN.find(x => x.test === t), cur = testValid(s, t) ? s.tests[t].summary[m.key] : null;
    const vals = prev.filter(o => testValid(o, t)).slice(0, 7).map(o => o.tests[t].summary[m.key]).filter(v => typeof v === 'number');
    if (cur == null || vals.length < 2) return null;
    const avg = Stat.mean(vals), diff = cur - avg, better = m.dir * diff > 0;
    return h('span', { class: better ? 'ok' : 'warn', style: { fontSize: '16px' } }, '  ' + (diff >= 0 ? '+' : '') + fmt(diff, 3) + ' vs your last ' + vals.length + ' (' + (better ? 'better' : 'worse') + ')');
  };
  const main = id => MAIN.find(m => m.test === id);
  show(page('Results',
    h('p', null, s.localDate + ' · ' + (s.main ? 'main session' : 'extra session') + ' · ' + (s.complete ? 'complete' : 'incomplete') +
      (s.main && s.phase === 'practice' && s.practiceIndex ? ' · practice ' + s.practiceIndex + ' of ' + CONFIG.practiceSessions : '') + (s.shortened ? ' · DEV short' : '')),
    d.bl ? h('div', { class: 'card' }, h('h2', null, 'Composite: ' + (d.composite == null ? 'n/a (fewer than ' + CONFIG.minTestsForComposite + ' valid tests)' : fmt(d.composite))),
      h('table', null, MAIN.map(m => h('tr', null, h('td', null, TEST_NAMES[m.test]), h('td', null, 'z = ' + (d.zs[m.test] === 'n/a' ? 'n/a' : fmt(d.zs[m.test]))))))) :
      h('p', { class: 'muted' }, 'z-scores and the composite appear once the baseline exists (after ' + CONFIG.practiceSessions + ' complete, valid main sessions).'),
    TESTS.map(t => h('div', { class: 'card' }, h('h3', null, TEST_NAMES[t] + ' · main: ' + fmt(s.tests[t] && s.tests[t].summary ? s.tests[t].summary[main(t).key] : null, 3), vsRecent(t)), summaryTable(t, s.tests[t]))),
    h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => go('home') }, 'Done'), h('button', { onclick: () => go('training') }, 'Train now →'))));
}

// ===================== Practice mode =====================
async function practiceRun(test) {
  const settings = await getSettings();
  IN_SESSION = true;
  await Device.enter();
  try {
    await instructionScreen(test, true, { practice: true });
    await countdownScreen(null, 'Practice ' + TEST_NAMES[test] + ' starts in', 3000);
    const { result } = await RUNNERS[test]({ practice: true, seed: newSeed(), hand: settings.hand });
    await Device.exit();
    show(page('Practice: ' + TEST_NAMES[test], h('p', { class: 'muted' }, 'Not saved.'), summaryTable(test, result),
      h('div', { class: 'row', style: { marginTop: '16px' } }, h('button', { onclick: () => practiceRun(test) }, 'Again'), h('button', { class: 'primary', onclick: () => go('practice') }, 'Back'))));
  } finally { IN_SESSION = false; await Device.exit(); }
}
