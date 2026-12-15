'use strict';
// ===================== CONFIG (section 12) =====================
const APP_VERSION = "1.1.0";
const CONFIG_VERSION = 1;
const CONFIG = {
  practiceSessions: 21,
  baselineWindow: 10,
  minTestsForComposite: 3,
  interTestCountdownMs: 10000,
  exportReminderDays: 7,
  pvt: { durationMs: 180000, isiMinMs: 2000, isiMaxMs: 5000, falseStartMs: 100,
         lapseMs: 355, timeoutMs: 30000, feedbackMs: 1000 },
  nback: { n: 2, letters: "BCDFGHJKLMNPQRS", blocks: 3, trialsPerBlock: 25,
           targetsPerBlock: 7, stimMs: 500, soaMs: 2000, breakMs: 10000 },
  rotation: { cells: 6, angles: [0, 60, 120, 180, 240, 300], repeats: 4,
              timeoutMs: 7500, fixationMs: 500, sizeFrac: 0.4 },
  arithmetic: { durationMs: 120000, addMin: 2, addMax: 100,
                mulAMin: 2, mulAMax: 12, mulBMin: 2, mulBMax: 100 },
  timing: { frameWarnMeanMs: 20, longFrameMs: 50 },
  practiceMode: { pvtTrials: 5, nbackTrials: 10, rotationTrials: 6, arithmeticMs: 30000 }
};
const SCHEMA_VERSION = 2;          // backup.json schema (2 adds the training store)
const DB_NAME = 'cogtest';
const TESTS = ['pvt', 'nback', 'rotation', 'arithmetic'];
const TEST_NAMES = { pvt: 'PVT', nback: '2-back', rotation: 'Mental rotation', arithmetic: 'Arithmetic' };
// Main measures (section 8). dir -1 = lower is better, sign flipped in z.
const MAIN = [
  { test: 'pvt', key: 'meanInvRT', dir: 1, label: 'PVT mean 1/RT (1/s)' },
  { test: 'nback', key: 'score', dir: 1, label: '2-back score' },
  { test: 'rotation', key: 'invEff', dir: -1, label: 'Rotation inverse efficiency (ms)' },
  { test: 'arithmetic', key: 'correct', dir: 1, label: 'Arithmetic correct' }
];
const QS = new URLSearchParams(location.search);
const DEV = QS.get('dev') === '1';
// Dev-mode shortened tests (only when ?dev=1 and switched on)
const DEV_SHORT = { pvtMs: 30000, nbackBlocks: 1, rotationTrials: 12, arithmeticMs: 30000, interTestMs: 3000 };

// ===================== Utilities =====================
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function newSeed() { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0]; }
function rint(rng, lo, hi) { return lo + Math.floor(rng() * (hi - lo + 1)); }
function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}
const sleep = ms => new Promise(r => setTimeout(r, Math.max(0, ms)));
const nextFrame = () => new Promise(r => requestAnimationFrame(r));
const pad2 = n => String(n).padStart(2, '0');
function localDate(d = new Date()) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.getUTCFullYear() + '-' + pad2(t.getUTCMonth() + 1) + '-' + pad2(t.getUTCDate());
}
function dayNum(dateStr) { const [y, m, d] = dateStr.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000); }
function fmt(v, dp = 2) { if (v == null || (typeof v === 'number' && !isFinite(v))) return '–'; return typeof v === 'number' ? (Number.isInteger(v) ? String(v) : v.toFixed(dp)) : String(v); }
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

// ===================== Statistics =====================
const Stat = {
  mean(a) { return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null; },
  sd(a) { if (a.length < 2) return null; const m = Stat.mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); },
  median(a) {
    if (!a.length) return null;
    const s = [...a].sort((x, y) => x - y), n = s.length;
    return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  },
  linfit(xs, ys) {
    const n = xs.length; if (n < 2) return null;
    const mx = Stat.mean(xs), my = Stat.mean(ys);
    let sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) { sxx += (xs[i] - mx) ** 2; sxy += (xs[i] - mx) * (ys[i] - my); }
    if (sxx === 0) return null;
    const slope = sxy / sxx; return { slope, intercept: my - slope * mx };
  },
  // Inverse standard normal CDF (Acklam's algorithm, rel. error < 1.15e-9)
  normInv(p) {
    if (p <= 0 || p >= 1) return p <= 0 ? -Infinity : Infinity;
    const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
    const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
    const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
    const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
    const pl = 0.02425; let q, r;
    if (p < pl) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (p > 1 - pl) { q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    q = p - 0.5; r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  },
  T95: [12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.160, 2.145, 2.131,
        2.120, 2.110, 2.101, 2.093, 2.086, 2.080, 2.074, 2.069, 2.064, 2.060, 2.056, 2.052, 2.048, 2.045, 2.042],
  tcrit(df) { if (!(df >= 1)) return null; if (df > 30) return 1.96; return Stat.T95[Math.floor(df) - 1]; },
  // Welch difference mean(b) - mean(a) with 95% CI
  welch(a, b) {
    if (a.length < 2 || b.length < 2) return null;
    const ma = Stat.mean(a), mb = Stat.mean(b), va = Stat.sd(a) ** 2, vb = Stat.sd(b) ** 2;
    const qa = va / a.length, qb = vb / b.length, se = Math.sqrt(qa + qb);
    const diff = mb - ma;
    if (se === 0) return { diff, se: 0, df: null, t: null, lo: diff, hi: diff };
    const df = (qa + qb) ** 2 / (qa * qa / (a.length - 1) + qb * qb / (b.length - 1));
    const t = Stat.tcrit(df);
    return { diff, se, df, t, lo: diff - t * se, hi: diff + t * se };
  },
  // Ordinary least squares: X rows (with intercept column included), returns coefficients
  ols(X, y) {
    const p = X[0].length, A = Array.from({ length: p }, () => new Array(p + 1).fill(0));
    for (let i = 0; i < X.length; i++) for (let j = 0; j < p; j++) {
      for (let k = 0; k < p; k++) A[j][k] += X[i][j] * X[i][k];
      A[j][p] += X[i][j] * y[i];
    }
    for (let c = 0; c < p; c++) { // Gauss-Jordan with partial pivoting
      let piv = c; for (let r = c + 1; r < p; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
      if (Math.abs(A[piv][c]) < 1e-12) return null;
      [A[c], A[piv]] = [A[piv], A[c]];
      for (let r = 0; r < p; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k <= p; k++) A[r][k] -= f * A[c][k]; }
    }
    return A.map((row, i) => row[p] / A[i][i]);
  }
};

// ===================== Scoring =====================
const Score = {
  pvt(trials, cfg = CONFIG.pvt) {
    const valid = trials.filter(t => !t.falseStart && !t.timeout && t.rt != null);
    const rts = valid.map(t => t.rt);
    const inv = rts.map(r => 1000 / r);
    const slowest = [...rts].sort((a, b) => b - a).slice(0, Math.max(1, Math.round(rts.length * 0.1)));
    return {
      validTrials: rts.length,
      medianRT: Stat.median(rts),
      meanInvRT: Stat.mean(inv),
      slow10InvRT: rts.length ? Stat.mean(slowest.map(r => 1000 / r)) : null,
      lapses: rts.filter(r => r > cfg.lapseMs).length,
      falseStarts: trials.filter(t => t.falseStart).length,
      timeouts: trials.filter(t => t.timeout).length
    };
  },
  dprime(hits, misses, fas, crs) {
    const hr = (hits + 0.5) / (hits + misses + 1), fr = (fas + 0.5) / (fas + crs + 1);
    return Stat.normInv(hr) - Stat.normInv(fr);
  },
  nback(trials) {
    const c = { hit: 0, miss: 0, fa: 0, cr: 0 };
    trials.forEach(t => c[t.outcome]++);
    const nt = c.hit + c.miss, nn = c.fa + c.cr;
    const hitRate = nt ? c.hit / nt : null, faRate = nn ? c.fa / nn : null;
    return {
      hits: c.hit, misses: c.miss, falseAlarms: c.fa, correctRejections: c.cr,
      hitRate, faRate,
      score: hitRate != null && faRate != null ? hitRate - faRate : null,
      dprime: nt && nn ? Score.dprime(c.hit, c.miss, c.fa, c.cr) : null,
      medianHitRT: Stat.median(trials.filter(t => t.outcome === 'hit').map(t => t.rt))
    };
  },
  rotation(trials) {
    const n = trials.length;
    const corr = trials.filter(t => t.correct);
    const accuracy = n ? corr.length / n : null;
    const medianCorrectRT = Stat.median(corr.map(t => t.rt));
    const xs = [], ys = [];
    [0, 60, 120, 180].forEach(a => {
      const m = Stat.median(corr.filter(t => t.angDiff === a).map(t => t.rt));
      if (m != null) { xs.push(a); ys.push(m); }
    });
    const fit = Stat.linfit(xs, ys);
    return {
      trials: n, correct: corr.length, timeouts: trials.filter(t => t.timeout).length,
      accuracy, medianCorrectRT,
      invEff: medianCorrectRT != null && accuracy ? medianCorrectRT / accuracy : null,
      slope: fit ? fit.slope : null
    };
  },
  arithmetic(trials) {
    const corr = trials.filter(t => t.correct);
    const out = { correct: corr.length, errors: trials.length - corr.length, accuracy: trials.length ? corr.length / trials.length : null };
    ['add', 'sub', 'mul', 'div'].forEach(ty => { out['medianRT_' + ty] = Stat.median(corr.filter(t => t.type === ty).map(t => t.rt)); });
    return out;
  },
  z(v, mean, sd, dir) {
    if (v == null || mean == null || sd == null) return null;
    if (sd === 0) return 'n/a';
    return dir * (v - mean) / sd;
  },
  // zs: {test: z|null|'n/a'}, valid: {test: bool}
  composite(zs, valid, minTests = CONFIG.minTestsForComposite) {
    const vt = TESTS.filter(t => valid[t]);
    if (vt.length < minTests) return null;
    const vals = vt.map(t => zs[t]).filter(z => typeof z === 'number');
    return vals.length ? Stat.mean(vals) : null;
  }
};

// ===================== Generators =====================
function genNbackBlock(seed, len = CONFIG.nback.trialsPerBlock, nTargets = CONFIG.nback.targetsPerBlock, n = CONFIG.nback.n, letters = CONFIG.nback.letters) {
  const rng = mulberry32(seed);
  const pos = new Set(shuffle(Array.from({ length: len - n }, (_, i) => i + n), rng).slice(0, nTargets));
  const seq = [];
  for (let i = 0; i < len; i++) {
    if (pos.has(i)) { seq.push(seq[i - n]); continue; }
    let L;
    do { L = letters[Math.floor(rng() * letters.length)]; } while (i >= n && L === seq[i - n]);
    seq.push(L);
  }
  return { seed, seq, targets: seq.map((_, i) => pos.has(i)) };
}
function checkNbackBlock(b, len, nTargets, n = CONFIG.nback.n) {
  if (b.seq.length !== len) return 'length';
  let count = 0;
  for (let i = 0; i < len; i++) {
    const match = i >= n && b.seq[i] === b.seq[i - n];
    if (match !== b.targets[i]) return 'target flag mismatch at ' + i;
    if (b.targets[i] && i < n) return 'target in first positions';
    if (match) count++;
    if (!CONFIG.nback.letters.includes(b.seq[i])) return 'bad letter';
  }
  return count === nTargets ? null : 'target count ' + count;
}

// Polyomino helpers. Cells are [x,y] integer pairs.
const Poly = {
  rot90: cs => cs.map(([x, y]) => [-y, x]),
  mirror: cs => cs.map(([x, y]) => [-x, y]),
  norm(cs) {
    const mx = Math.min(...cs.map(c => c[0])), my = Math.min(...cs.map(c => c[1]));
    return cs.map(([x, y]) => [x - mx, y - my]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  },
  key: cs => Poly.norm(cs).map(c => c.join(',')).join(';'),
  // reasons a shape is rejected, or null if usable
  reject(cs) {
    const k0 = Poly.key(cs), rots = [k0];
    let r = cs;
    for (let i = 1; i < 4; i++) { r = Poly.rot90(r); const k = Poly.key(r); if (k === k0) return 'rotational symmetry'; rots.push(k); }
    if (rots.includes(Poly.key(Poly.mirror(cs)))) return 'mirror equals a rotation';
    return null;
  },
  connected(cs) {
    const set = new Set(cs.map(c => c.join(','))), seen = new Set([cs[0].join(',')]), st = [cs[0]];
    while (st.length) {
      const [x, y] = st.pop();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = (x + dx) + ',' + (y + dy);
        if (set.has(k) && !seen.has(k)) { seen.add(k); st.push([x + dx, y + dy]); }
      }
    }
    return seen.size === cs.length && set.size === cs.length;
  },
  generate(seed, cells = CONFIG.rotation.cells) {
    const rng = mulberry32(seed);
    for (;;) {
      const list = [[0, 0]], set = new Set(['0,0']);
      while (list.length < cells) {
        const [x, y] = list[Math.floor(rng() * list.length)];
        const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(rng() * 4)];
        const k = (x + dx) + ',' + (y + dy);
        if (!set.has(k)) { set.add(k); list.push([x + dx, y + dy]); }
      }
      const n = Poly.norm(list);
      if (!Poly.reject(n)) return n;
    }
  }
};

// Arithmetic problems
function genProblem(rng, prevKey, cfg = CONFIG.arithmetic) {
  for (;;) {
    const type = ['add', 'sub', 'mul', 'div'][Math.floor(rng() * 4)];
    let a, b, answer;
    if (type === 'add') { a = rint(rng, cfg.addMin, cfg.addMax); b = rint(rng, cfg.addMin, cfg.addMax); answer = a + b; }
    else if (type === 'sub') { const x = rint(rng, cfg.addMin, cfg.addMax), y = rint(rng, cfg.addMin, cfg.addMax); a = x + y; b = x; answer = y; }
    else if (type === 'mul') { a = rint(rng, cfg.mulAMin, cfg.mulAMax); b = rint(rng, cfg.mulBMin, cfg.mulBMax); answer = a * b; }
    else { const m = rint(rng, cfg.mulAMin, cfg.mulAMax), k = rint(rng, cfg.mulBMin, cfg.mulBMax); a = m * k; b = m; answer = k; }
    const key = type + ':' + a + ':' + b;
    if (key !== prevKey) return { type, a, b, answer, key };
  }
}
const OPS = { add: '+', sub: '−', mul: '×', div: '÷' };

// Balanced block schedule
function genSchedule({ conditions, nights, blockSize, seed }) {
  const k = conditions.length, rng = mulberry32(seed), order = [];
  while (order.length < nights) {
    const block = [];
    for (let i = 0; i < blockSize; i++) block.push(i % k);
    shuffle(block, rng);
    order.push(...block);
  }
  order.length = nights;
  const codes = shuffle(Array.from({ length: nights }, (_, i) => i + 1), rng);
  const w = String(nights).length < 2 ? 2 : String(nights).length;
  return order.map((c, i) => ({ cond: c, code: 'Packet ' + String(codes[i]).padStart(w, '0') }));
}

// ===================== IndexedDB =====================
function idbReq(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
function txDone(t) { return new Promise((res, rej) => { t.oncomplete = () => res(); t.onerror = t.onabort = () => rej(t.error); }); }
const STORES = ['sessions', 'trials', 'schedules', 'meta', 'training'];
function openDB(name = DB_NAME) {
  return new Promise((res, rej) => {
    const r = indexedDB.open(name, 2);
    r.onupgradeneeded = () => {
      const d = r.result, has = n => d.objectStoreNames.contains(n);
      if (!has('sessions')) d.createObjectStore('sessions', { keyPath: 'id' });
      if (!has('trials')) d.createObjectStore('trials', { keyPath: 'id' }).createIndex('sessionId', 'sessionId');
      if (!has('schedules')) d.createObjectStore('schedules', { keyPath: 'id' });
      if (!has('meta')) d.createObjectStore('meta', { keyPath: 'key' });
      if (!has('training')) d.createObjectStore('training', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
let DBH = null;
const db = {
  all(store, h = DBH) { return idbReq(h.transaction(store).objectStore(store).getAll()); },
  get(store, key, h = DBH) { return idbReq(h.transaction(store).objectStore(store).get(key)); },
  put(store, val, h = DBH) { const t = h.transaction(store, 'readwrite'); t.objectStore(store).put(val); return txDone(t); },
  putMany(store, vals, h = DBH) { const t = h.transaction(store, 'readwrite'); const s = t.objectStore(store); vals.forEach(v => s.put(v)); return txDone(t); },
  byIndex(store, idx, key, h = DBH) { return idbReq(h.transaction(store).objectStore(store).index(idx).getAll(key)); },
  clear(stores = STORES, h = DBH) { const t = h.transaction(stores, 'readwrite'); stores.forEach(s => t.objectStore(s).clear()); return txDone(t); },
  async meta(key, def, h = DBH) { const r = await db.get('meta', key, h); return r ? r.value : def; },
  setMeta(key, value, h = DBH) { return db.put('meta', { key, value }, h); }
};
const DEFAULT_SETTINGS = { hand: 'right', instructions: 'auto' };
const DEFAULT_LOG = { version: 1, fields: [
  { id: 'bedtime', label: 'Bedtime', type: 'time' },
  { id: 'waketime', label: 'Wake time', type: 'time' },
  { id: 'notes', label: 'Notes', type: 'text' }
] };
async function getSettings() { return Object.assign({}, DEFAULT_SETTINGS, await db.meta('settings', {})); }
async function getLogDef() { return await db.meta('logFields', null) || JSON.parse(JSON.stringify(DEFAULT_LOG)); }
