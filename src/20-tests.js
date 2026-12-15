// ===================== Device handling =====================
const Device = {
  wakeLock: null, wantWake: false, lockFailed: false,
  async enter() {
    this.wantWake = true;
    try { if (!document.fullscreenElement && document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch (e) { }
    this.lockFailed = false;
    try { await screen.orientation.lock('landscape'); } catch (e) { this.lockFailed = true; }
    document.body.classList.toggle('need-rotate', this.lockFailed);
    await this.requestWake();
  },
  async requestWake() {
    if (!this.wantWake || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    try { this.wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { }
  },
  async exit() {
    this.wantWake = false;
    document.body.classList.remove('need-rotate');
    try { if (this.wakeLock) await this.wakeLock.release(); } catch (e) { }
    this.wakeLock = null;
    try { screen.orientation.unlock(); } catch (e) { }
    try { if (document.fullscreenElement) await document.exitFullscreen(); } catch (e) { }
  }
};
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') Device.requestWake(); });

// ===================== Input =====================
// Responses come only from pointerdown (primary pointer) and keydown. Never click.
const Input = {
  handler: null, stray: [], run: null,
  set(fn) { this.handler = fn; this.stray = []; },
  clear() { this.handler = null; }
};
document.addEventListener('pointerdown', e => {
  if (!Input.handler) return;
  if (!e.isPrimary) return;                       // ignore second fingers
  if (e.cancelable) e.preventDefault();
  const el = e.target && e.target.closest ? e.target.closest('[data-resp]') : null;
  if (!el) { Input.stray.push({ t: Math.round(e.timeStamp), x: Math.round(e.clientX), y: Math.round(e.clientY) }); return; }
  Input.handler({ kind: el.dataset.resp, t: e.timeStamp, src: e.pointerType || 'synthetic' });
}, { capture: true, passive: false });
const KEYMAP = { ' ': 'tap', 'f': 'same', 'F': 'same', 'j': 'mirror', 'J': 'mirror', 'Enter': 'enter', 'Backspace': 'del', 'Delete': 'del', '-': 'neg', 'Escape': 'quit' };
document.addEventListener('keydown', e => {
  if (!Input.handler || e.repeat) return;
  let kind = KEYMAP[e.key];
  if (!kind && /^[0-9]$/.test(e.key)) kind = 'd' + e.key;
  if (!kind) return;
  e.preventDefault();
  Input.handler({ kind, t: e.timeStamp, src: 'key' });
}, true);
['contextmenu', 'selectstart', 'dblclick'].forEach(ev => document.addEventListener(ev, e => { if (Input.handler || document.querySelector('.stage')) e.preventDefault(); }, true));
document.addEventListener('touchmove', e => { if (document.querySelector('.stage')) e.preventDefault(); }, { passive: false });

// Invalidating events during a test
function onInterrupt(reason) { if (Input.run && !Input.run.aborted) Input.run.abort(reason); }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') onInterrupt('app went to background'); });
window.addEventListener('blur', () => onInterrupt('app lost focus'));
window.addEventListener('pagehide', () => onInterrupt('page hidden'));

// ===================== Run / timing engine =====================
class Aborted extends Error { }
function makeRun() {
  let rej;
  const run = { aborted: false, reason: null };
  run.abortP = new Promise((_, r) => { rej = r; });
  run.abortP.catch(() => { });
  run.abort = reason => { if (run.aborted) return; run.aborted = true; run.reason = reason; rej(new Aborted(reason)); };
  run.wait = p => Promise.race([p, run.abortP]);
  return run;
}
// One-shot signal: wait(ms) resolves with fired value, or null on timeout.
function makeSignal() {
  let res = null, tid = null;
  return {
    fire(v) { if (res) { const f = res; res = null; clearTimeout(tid); f(v); } },
    wait(ms) { return new Promise(r => { res = r; if (ms != null) tid = setTimeout(() => { if (res === r) { res = null; r(null); } }, Math.max(0, ms)); }); }
  };
}
// Resolve on the first animation frame whose timestamp is >= target - half a frame.
async function frameAt(run, target) {
  const lead = target - performance.now() - 12;
  if (lead > 0) await run.wait(sleep(lead));
  for (;;) {
    const ts = await run.wait(nextFrame());
    if (ts >= target - 8) return ts;
  }
}
// Frame-interval monitor for the duration of a test
function frameMonitor() {
  const d = []; let last = null, on = true;
  const loop = ts => { if (!on) return; if (last != null) d.push(ts - last); last = ts; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  return {
    get live() { return d.length ? Stat.mean(d.slice(-120)) : null; },
    stop() {
      on = false;
      return { mean: d.length ? +Stat.mean(d).toFixed(2) : null, max: d.length ? +Math.max(...d).toFixed(1) : null,
               long: d.filter(x => x > CONFIG.timing.longFrameMs).length, n: d.length };
    }
  };
}
// Simulated responder (dev self-test): taps a data-resp element `delay` ms after onset.
function simTap(el, onset, delay) {
  setTimeout(() => {
    const r = el.getBoundingClientRect();
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, pointerId: 1, pointerType: 'touch', clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
  }, Math.max(0, onset + delay - performance.now()));
}

function stage(...kids) { const s = h('div', { class: 'stage' }, ...kids); show(s); return s; }
async function countdownScreen(run, title, ms, sub) {
  const num = h('div', { class: 'big' }), s = stage(h('div', { class: 'center-msg' }, h('div', { style: { fontSize: '28px', marginBottom: '20px' } }, title), num, sub ? h('div', { class: 'muted', style: { marginTop: '20px' } }, sub) : null));
  const end = performance.now() + ms;
  for (let left = Math.ceil(ms / 1000); left > 0; left--) {
    num.textContent = left;
    await (run ? run.wait(sleep(end - (left - 1) * 1000 - performance.now())) : sleep(end - (left - 1) * 1000 - performance.now()));
  }
  return s;
}
function devStat(mon) {
  if (!DEV) return () => { };
  const el = h('div', { class: 'devstat' }); document.body.append(el);
  const iv = setInterval(() => { const m = mon.live; el.textContent = 'frame ' + (m ? m.toFixed(1) : '–') + ' ms'; }, 500);
  return () => { clearInterval(iv); el.remove(); };
}

// Common wrapper: runs a test body, collects frame stats, validity, stray touches.
// ctx: { practice, short, sim, hand, seed, onTrial(trial) }
async function runTest(name, ctx, body) {
  const run = makeRun();
  Input.run = run;
  const mon = frameMonitor(), stopDev = devStat(mon);
  const out = { trials: [], seeds: [], startedAt: new Date().toISOString() };
  let interrupted = null;
  try { await body(run, out); }
  catch (e) { if (e instanceof Aborted) interrupted = e.message; else throw e; }
  finally { Input.clear(); Input.run = null; stopDev(); }
  const frames = mon.stop();
  const reasons = [];
  if (interrupted) reasons.push(interrupted);
  const result = {
    status: interrupted ? 'interrupted' : 'done', valid: !interrupted, reasons,
    frames, timingFlag: frames.mean != null && frames.mean > CONFIG.timing.frameWarnMeanMs,
    stray: Input.stray.slice(), seeds: out.seeds, startedAt: out.startedAt, endedAt: new Date().toISOString(),
    summary: Score[name](out.trials)
  };
  if (result.timingFlag) result.reasons.push('timing: mean frame ' + frames.mean + ' ms');
  return { result, trials: out.trials, interrupted };
}

// ===================== 5.1 PVT =====================
function runPVT(ctx) {
  const cfg = CONFIG.pvt;
  const duration = ctx.short ? DEV_SHORT.pvtMs : (ctx.durationMs || cfg.durationMs);
  const maxStim = ctx.practice ? CONFIG.practiceMode.pvtTrials : Infinity;
  return runTest('pvt', ctx, async (run, out) => {
    const counter = h('div', { class: 'pvt-counter' }), msg = h('div', { class: 'pvt-msg' });
    const tap = h('div', { class: 'tap-area ' + (ctx.hand === 'left' ? 'left' : 'right'), 'data-resp': 'tap' }, 'TAP');
    stage(counter, msg, tap);
    const rng = mulberry32(ctx.seed); out.seeds.push(ctx.seed);
    const sig = makeSignal();
    let state = 'idle';
    Input.set(r => { if (r.kind === 'tap' && (state === 'wait' || state === 'stim')) sig.fire(r); });
    const t0 = await run.wait(nextFrame());
    let n = 0, stims = 0;
    const tooEarly = async () => { msg.textContent = 'Too early'; state = 'idle'; await run.wait(sleep(cfg.feedbackMs)); msg.textContent = ''; };
    while (stims < maxStim) {
      const isi = cfg.isiMinMs + rng() * (cfg.isiMaxMs - cfg.isiMinMs);
      const waitStart = performance.now();
      counter.textContent = ''; state = 'wait';
      const fs = await run.wait(sig.wait(isi - 12));
      if (fs) {
        const tr = { trial: ++n, wait: Math.round(isi), onset: null, response: fs.t, rt: null, falseStart: true, timeout: false, phase: 'wait' };
        out.trials.push(tr); ctx.onTrial && ctx.onTrial(tr);
        await tooEarly(); continue;
      }
      if (performance.now() - t0 >= duration) break;      // no new stimulus after durationMs
      state = 'stim';
      const onset = await frameAt(run, waitStart + isi);
      counter.textContent = '0';
      stims++;
      if (ctx.sim) simTap(tap, onset, ctx.sim);
      let alive = true;
      (function tick(ts) { if (!alive) return; counter.textContent = Math.max(0, Math.floor(ts - onset)); requestAnimationFrame(tick); })(onset);
      const r = await run.wait(sig.wait(cfg.timeoutMs)).finally(() => { alive = false; });
      const tr = { trial: ++n, wait: Math.round(isi), actualWait: +(onset - waitStart).toFixed(1), onset: +onset.toFixed(2) };
      if (!r) {
        Object.assign(tr, { response: null, rt: null, falseStart: false, timeout: true });
        out.trials.push(tr); ctx.onTrial && ctx.onTrial(tr);
        counter.textContent = ''; state = 'idle';
        continue;
      }
      const rt = r.t - onset;
      Object.assign(tr, { response: +r.t.toFixed(2), rt: +rt.toFixed(1), falseStart: rt < cfg.falseStartMs, timeout: false });
      out.trials.push(tr); ctx.onTrial && ctx.onTrial(tr);
      if (tr.falseStart) { counter.textContent = ''; tr.rt = null; tr.fastRt = +rt.toFixed(1); await tooEarly(); continue; }
      counter.textContent = Math.round(rt); state = 'idle';
      await run.wait(sleep(cfg.feedbackMs));
    }
  });
}

// ===================== 5.2 2-back =====================
function runNback(ctx) {
  const cfg = CONFIG.nback;
  const blocks = ctx.practice ? 1 : ctx.short ? DEV_SHORT.nbackBlocks : cfg.blocks;
  const len = ctx.practice ? CONFIG.practiceMode.nbackTrials : cfg.trialsPerBlock;
  const nTargets = ctx.practice ? Math.round(cfg.targetsPerBlock * len / cfg.trialsPerBlock) : cfg.targetsPerBlock;
  return runTest('nback', ctx, async (run, out) => {
    const seedRng = mulberry32(ctx.seed);
    for (let b = 0; b < blocks; b++) {
      const bseed = Math.floor(seedRng() * 4294967296);
      out.seeds.push(bseed);
      const blk = genNbackBlock(bseed, len, nTargets);
      if (b > 0) { Input.set(() => { }); await countdownScreen(run, 'Break. Block ' + (b + 1) + ' of ' + blocks + ' starts in', cfg.breakMs); }
      const letter = h('div', { class: 'nback-letter' });
      const btn = h('div', { class: 'tap-area ' + (ctx.hand === 'left' ? 'left' : 'right'), 'data-resp': 'tap', style: { height: '42vh' } }, 'MATCH');
      stage(letter, btn);
      let cur = null;
      Input.set(r => { if (r.kind === 'tap' && cur && !cur.responded) { cur.responded = true; cur.response = +r.t.toFixed(2); cur.rt = +(r.t - cur.onset).toFixed(1); } });
      const start = await run.wait(nextFrame()) + 100;
      for (let i = 0; i <= len; i++) {
        const planned = start + i * cfg.soaMs;
        const ts = await frameAt(run, planned);
        if (cur) { // close previous trial's response window
          cur.outcome = cur.target ? (cur.responded ? 'hit' : 'miss') : (cur.responded ? 'fa' : 'cr');
          out.trials.push(cur); ctx.onTrial && ctx.onTrial(cur);
        }
        if (i === len) break;
        letter.textContent = blk.seq[i];
        cur = { block: b + 1, trial: i + 1, seed: bseed, letter: blk.seq[i], target: blk.targets[i], onset: +ts.toFixed(2), responded: false, response: null, rt: null };
        if (ctx.sim && blk.targets[i]) simTap(btn, ts, ctx.sim);
        await frameAt(run, ts + cfg.stimMs);
        letter.textContent = '';
      }
      cur = null;
    }
  });
}

// ===================== 5.3 Mental rotation =====================
function drawShape(g, cells, cx, cy, angleDeg, cell) {
  const ccx = Stat.mean(cells.map(c => c[0] + 0.5)), ccy = Stat.mean(cells.map(c => c[1] + 0.5));
  g.save(); g.translate(cx, cy); g.rotate(angleDeg * Math.PI / 180);
  g.fillStyle = '#f5f5f5'; g.strokeStyle = '#000'; g.lineWidth = Math.max(2, cell * 0.06);
  for (const [x, y] of cells) { const px = (x - ccx) * cell, py = (y - ccy) * cell; g.fillRect(px, py, cell, cell); g.strokeRect(px, py, cell, cell); }
  g.restore();
}
function shapeRadius(cells) {
  const ccx = Stat.mean(cells.map(c => c[0] + 0.5)), ccy = Stat.mean(cells.map(c => c[1] + 0.5));
  let m = 0; for (const [x, y] of cells) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) m = Math.max(m, Math.hypot(x + dx - ccx, y + dy - ccy));
  return m;
}
function rotationTrialList(seed, total) {
  const cfg = CONFIG.rotation, rng = mulberry32(seed), list = [];
  for (let r = 0; r < cfg.repeats; r++) for (const a of cfg.angles) for (const m of [false, true]) list.push({ rotAngle: a, mirror: m });
  shuffle(list, rng);
  const out = list.slice(0, total);
  out.forEach(t => { t.seed = Math.floor(rng() * 4294967296); t.startAngle = Math.floor(rng() * 360); t.cells = Poly.generate(t.seed); });
  return out;
}
function runRotation(ctx) {
  const cfg = CONFIG.rotation;
  const total = ctx.practice ? CONFIG.practiceMode.rotationTrials : ctx.short ? DEV_SHORT.rotationTrials : cfg.angles.length * 2 * cfg.repeats;
  return runTest('rotation', ctx, async (run, out) => {
    out.seeds.push(ctx.seed);
    const list = rotationTrialList(ctx.seed, total);
    const cv = h('canvas', { class: 'full' });
    const same = h('button', { class: 'rot-btn l', 'data-resp': 'same' }, 'SAME');
    const mir = h('button', { class: 'rot-btn r', 'data-resp': 'mirror' }, 'MIRROR');
    stage(cv, same, mir);
    const dpr = window.devicePixelRatio || 1;
    const W = Math.round(window.innerWidth * dpr), H = Math.round(window.innerHeight * dpr);
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    const clear = () => { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); };
    const cross = () => { clear(); g.strokeStyle = '#fff'; g.lineWidth = 4 * dpr; const c = 20 * dpr, x = W / 2, y = H * 0.42; g.beginPath(); g.moveTo(x - c, y); g.lineTo(x + c, y); g.moveTo(x, y - c); g.lineTo(x, y + c); g.stroke(); };
    const sig = makeSignal(); let live = false;
    Input.set(r => { if (live && (r.kind === 'same' || r.kind === 'mirror')) sig.fire(r); });
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      const fx = await run.wait(nextFrame()); cross();
      await frameAt(run, fx + cfg.fixationMs);
      const onset = await run.wait(nextFrame());
      clear();
      const cell = (cfg.sizeFrac * H) / (2 * shapeRadius(t.cells));
      drawShape(g, t.cells, W * 0.27, H * 0.42, t.startAngle, cell);
      drawShape(g, t.mirror ? Poly.mirror(t.cells) : t.cells, W * 0.73, H * 0.42, t.startAngle + t.rotAngle, cell);
      live = true;
      if (ctx.sim) simTap(t.mirror ? mir : same, onset, ctx.sim);
      const r = await run.wait(sig.wait(cfg.timeoutMs));
      live = false;
      const tr = { trial: i + 1, seed: t.seed, cells: JSON.stringify(t.cells), startAngle: t.startAngle, rotAngle: t.rotAngle,
        angDiff: Math.min(t.rotAngle, 360 - t.rotAngle), mirror: t.mirror, onset: +onset.toFixed(2) };
      if (r) Object.assign(tr, { response: r.kind, responseTime: +r.t.toFixed(2), rt: +(r.t - onset).toFixed(1), correct: (r.kind === 'mirror') === t.mirror, timeout: false });
      else Object.assign(tr, { response: null, responseTime: null, rt: null, correct: false, timeout: true });
      out.trials.push(tr); ctx.onTrial && ctx.onTrial(tr);
    }
  });
}

// ===================== 5.4 Arithmetic =====================
function runArithmetic(ctx) {
  const cfg = CONFIG.arithmetic;
  const duration = ctx.practice ? CONFIG.practiceMode.arithmeticMs : ctx.short ? DEV_SHORT.arithmeticMs : cfg.durationMs;
  return runTest('arithmetic', ctx, async (run, out) => {
    out.seeds.push(ctx.seed);
    const rng = mulberry32(ctx.seed);
    const prob = h('div', { class: 'arith-problem' }), entry = h('div', { class: 'arith-entry' });
    const keys = ['7', '8', '9', '4', '5', '6', '1', '2', '3'].map(d => h('div', { 'data-resp': 'd' + d }, d));
    keys.push(h('div', { 'data-resp': 'del' }, '⌫'), h('div', { 'data-resp': 'd0' }, '0'), h('div', { 'data-resp': 'enter', class: 'enter' }, '⏎'));
    stage(h('div', { class: 'arith' }, h('div', { class: 'arith-left' }, prob, entry), h('div', { class: 'numpad' }, keys)));
    const t0 = await run.wait(nextFrame());
    const end = t0 + duration;
    let p = null, onset = 0, typed = '', n = 0;
    const sig = makeSignal();
    Input.set(r => {
      if (!p) return;
      if (r.kind.startsWith('d') && r.kind.length === 2) { if (typed.length < 5) typed += r.kind[1]; entry.textContent = typed; }
      else if (r.kind === 'del') { typed = typed.slice(0, -1); entry.textContent = typed; }
      else if (r.kind === 'enter' && typed.length) sig.fire(r);
    });
    const endP = sleep(end - performance.now()).then(() => 'end');
    while (performance.now() < end) {
      p = genProblem(rng, p && p.key);
      typed = ''; entry.textContent = '';
      onset = await run.wait(nextFrame());
      prob.textContent = p.a + ' ' + OPS[p.type] + ' ' + p.b + ' =';
      const r = await run.wait(Promise.race([sig.wait(null), endP]));
      if (r === 'end') break;
      const given = Number(typed);
      const tr = { trial: ++n, type: p.type, a: p.a, b: p.b, answer: p.answer, given, onset: +onset.toFixed(2), responseTime: +r.t.toFixed(2), rt: +(r.t - onset).toFixed(1), correct: given === p.answer };
      out.trials.push(tr); ctx.onTrial && ctx.onTrial(tr);
    }
    p = null;
  });
}
const RUNNERS = { pvt: runPVT, nback: runNback, rotation: runRotation, arithmetic: runArithmetic };
