// ===================== Training (skill drills, separate from the scored morning session) =====================
// Training never touches sessions/trials, the baseline or experiments. Each run is stored in the `training` store.
const TRAINING = { durations: [60000, 120000, 180000, 300000], defaultMs: 180000, upAfter: 3, downAfter: 2, wrongShowMs: 1800, rightShowMs: 250, mixDrills: 3, mixMs: 120000 };

// ---- formatting helpers ----
const SUP = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
const SUB = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉', '-': '₋' };
const sup = n => String(n).split('').map(c => SUP[c] || c).join('');
const sub = n => String(n).split('').map(c => SUB[c] || c).join('');
const neg = n => n < 0 ? '−' + Math.abs(n) : String(n);
// polynomial in x from coefficients, highest power first: poly([3,-2,5]) = "3x² − 2x + 5"
function poly(coefs, v = 'x') {
  const deg = coefs.length - 1, out = [];
  coefs.forEach((c, i) => {
    if (c === 0) return;
    const p = deg - i, a = Math.abs(c);
    const body = (a === 1 && p > 0 ? '' : String(a)) + (p > 0 ? v : '') + (p > 1 ? sup(p) : '');
    out.push(out.length ? (c < 0 ? ' − ' : ' + ') + body : (c < 0 ? '−' : '') + body);
  });
  return out.length ? out.join('') : '0';
}
const lin = (a, b, v = 'x') => poly([a, b], v);             // ax + b
const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };
const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
const nz = (rng, lo, hi) => { let v; do v = rint(rng, lo, hi); while (v === 0); return v; };
function sci(M, e) { return (M / 10).toFixed(1) + '×10' + sup(e); }        // M = mantissa×10 (10..99)
// floor(log10(num/den)) for positive integers, exact
function floorLog10(num, den) { let k = 0; while (num >= den * 10) { den *= 10; k++; } while (num < den) { num *= 10; k--; } return k; }
const matMul = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, x, k) => s + x * B[k][j], 0)));
const det2 = m => m[0][0] * m[1][1] - m[0][1] * m[1][0];
const det3 = m => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
const randMat = (rng, r, c, lo, hi) => Array.from({ length: r }, () => Array.from({ length: c }, () => rint(rng, lo, hi)));

// ---- drills ----
// gen(level, rng) returns { parts: [string | {mat}], fields: [labels], grid?: [r,c], answer: [numbers], check?(given), solution: string }
// or a multiple-choice problem { parts, choices: [strings], answerIdx, solution }
const DRILLS = {
  arith: {
    name: 'Mental arithmetic', levels: 6,
    desc: 'Adding, subtracting, multiplying and dividing in your head, up to 3-digit × 2-digit.',
    gen(L, rng) {
      const kinds = [
        ['add2', 'sub2'], ['mul21', 'add3', 'sub3'], ['mul22s', 'sq30'], ['mul22', 'div31'], ['mul31', 'sq99', 'near100'], ['mul32', 'div42', 'sq99']
      ][L - 1];
      const k = pick(rng, kinds); let a, b, ans, op;
      switch (k) {
        case 'add2': a = rint(rng, 10, 99); b = rint(rng, 10, 99); ans = a + b; op = '+'; break;
        case 'sub2': a = rint(rng, 20, 99); b = rint(rng, 10, a - 1); ans = a - b; op = '−'; break;
        case 'add3': a = rint(rng, 100, 999); b = rint(rng, 10, 99); ans = a + b; op = '+'; break;
        case 'sub3': a = rint(rng, 100, 999); b = rint(rng, 10, 99); ans = a - b; op = '−'; break;
        case 'mul21': a = rint(rng, 12, 99); b = rint(rng, 3, 9); ans = a * b; op = '×'; break;
        case 'mul22s': a = rint(rng, 11, 30); b = rint(rng, 11, 30); ans = a * b; op = '×'; break;
        case 'mul22': a = rint(rng, 11, 99); b = rint(rng, 11, 99); ans = a * b; op = '×'; break;
        case 'mul31': a = rint(rng, 101, 999); b = rint(rng, 3, 9); ans = a * b; op = '×'; break;
        case 'mul32': a = rint(rng, 101, 999); b = rint(rng, 11, 99); ans = a * b; op = '×'; break;
        case 'near100': a = rint(rng, 88, 112); b = rint(rng, 88, 112); ans = a * b; op = '×'; break;
        case 'div31': b = rint(rng, 3, 9); ans = rint(rng, 12, 111); a = ans * b; op = '÷'; break;
        case 'div42': b = rint(rng, 11, 49); ans = rint(rng, 12, 99); a = ans * b; op = '÷'; break;
        case 'sq30': a = rint(rng, 11, 30); return { parts: [a + '² ='], fields: [''], answer: [a * a], solution: a + '² = ' + a * a };
        case 'sq99': a = rint(rng, 31, 99); return { parts: [a + '² ='], fields: [''], answer: [a * a], solution: a + '² = ' + a * a };
      }
      return { parts: [a + ' ' + op + ' ' + b + ' ='], fields: [''], answer: [ans], solution: a + ' ' + op + ' ' + b + ' = ' + ans };
    }
  },
  fractions: {
    name: 'Fractions', levels: 4,
    desc: 'Add, subtract, multiply and divide fractions; answer in lowest terms (denominator 1 for whole numbers).',
    gen(L, rng) {
      const maxD = [6, 12, 12, 12][L - 1];
      const ops = [['+'], ['+', '−'], ['×', '÷'], ['+', '−', '×', '÷']][L - 1];
      const fr = () => { const d = rint(rng, 2, maxD); let n = rint(rng, 1, L >= 3 ? d * 2 : d - 1); if (L === 4 && rng() < 0.3) n = -n; return [n, d]; };
      const [a, b] = fr(), [c, d] = fr(), op = pick(rng, ops);
      let n, m;
      if (op === '+') { n = a * d + c * b; m = b * d; } else if (op === '−') { n = a * d - c * b; m = b * d; }
      else if (op === '×') { n = a * c; m = b * d; } else { n = a * d; m = b * c; }
      if (m < 0) { n = -n; m = -m; }
      const g = gcd(n, m) || 1; n /= g; m /= g;
      const f = (x, y) => (x < 0 ? '(−' + (-x) : '') + (x < 0 ? '/' + y + ')' : x + '/' + y);
      return { parts: [f(a, b) + ' ' + op + ' ' + f(c, d) + ' ='], fields: ['numerator', 'denominator'], answer: [n, m], solution: '= ' + neg(n) + '/' + m };
    }
  },
  algebra: {
    name: 'Algebra', levels: 6,
    desc: 'Solve linear equations, expand products, find roots of quadratics, solve 2×2 systems.',
    gen(L, rng) {
      if (L === 1) { const x = rint(rng, -9, 9), a = rint(rng, 2, 9), b = nz(rng, -20, 20); return { parts: [lin(a, b) + ' = ' + neg(a * x + b), 'x = ?'], fields: ['x'], answer: [x], solution: 'x = ' + neg(x) }; }
      if (L === 2) { const x = rint(rng, -9, 9); let a, c; do { a = nz(rng, -9, 9); c = nz(rng, -9, 9); } while (a === c); const b = rint(rng, -15, 15), d = a * x + b - c * x; return { parts: [lin(a, b) + ' = ' + lin(c, d), 'x = ?'], fields: ['x'], answer: [x], solution: 'x = ' + neg(x) }; }
      if (L === 3) { const a = nz(rng, -9, 9), b = nz(rng, -9, 9); return { parts: ['(' + lin(1, a) + ')(' + lin(1, b) + ')', '= x² + _x + _'], fields: ['x coef.', 'constant'], answer: [a + b, a * b], solution: '= ' + poly([1, a + b, a * b]) }; }
      if (L === 4) { const a = nz(rng, -5, 5), b = nz(rng, -9, 9), c = nz(rng, -5, 5), d = nz(rng, -9, 9); return { parts: ['(' + lin(a, b) + ')(' + lin(c, d) + ')', '= _x² + _x + _'], fields: ['x²', 'x', 'constant'], answer: [a * c, a * d + b * c, b * d], solution: '= ' + poly([a * c, a * d + b * c, b * d]) }; }
      if (L === 5) { const r1 = rint(rng, -9, 9), r2 = rint(rng, -9, 9), lo = Math.min(r1, r2), hi = Math.max(r1, r2); return { parts: [poly([1, -(r1 + r2), r1 * r2]) + ' = 0', 'roots, smaller first'], fields: ['x₁', 'x₂'], answer: [lo, hi], solution: 'x = ' + neg(lo) + ', ' + neg(hi) }; }
      let a1, b1, a2, b2; do { a1 = nz(rng, -6, 6); b1 = nz(rng, -6, 6); a2 = nz(rng, -6, 6); b2 = nz(rng, -6, 6); } while (a1 * b2 - a2 * b1 === 0);
      const x = rint(rng, -8, 8), y = rint(rng, -8, 8);
      return { parts: [poly([a1, 0]) + (b1 < 0 ? ' − ' : ' + ') + (Math.abs(b1) === 1 ? '' : Math.abs(b1)) + 'y = ' + neg(a1 * x + b1 * y), poly([a2, 0]) + (b2 < 0 ? ' − ' : ' + ') + (Math.abs(b2) === 1 ? '' : Math.abs(b2)) + 'y = ' + neg(a2 * x + b2 * y)], fields: ['x', 'y'], answer: [x, y], solution: 'x = ' + neg(x) + ', y = ' + neg(y) };
    }
  },
  matrices: {
    name: 'Matrices', levels: 6,
    desc: 'Determinants, matrix × vector and matrix × matrix, 2×2 up to 3×3.',
    gen(L, rng) {
      const [lo, hi] = L <= 2 ? [0, 6] : L <= 5 ? [-5, 5] : [-3, 3];
      if (L === 1) { const A = randMat(rng, 2, 2, lo, hi); return { parts: ['det', { mat: A }, '='], fields: [''], answer: [det2(A)], solution: 'det = ' + neg(det2(A)) }; }
      if (L === 2) { const A = randMat(rng, 2, 2, lo, hi), v = randMat(rng, 2, 1, lo, hi), r = matMul(A, v); return { parts: [{ mat: A }, { mat: v }, '='], fields: ['', ''], grid: [2, 1], answer: r.flat(), solution: '= [' + r.flat().map(neg).join(', ') + ']ᵀ' }; }
      if (L === 3) { const A = randMat(rng, 2, 2, lo, hi), B = randMat(rng, 2, 2, lo, hi), r = matMul(A, B); return { parts: [{ mat: A }, { mat: B }, '='], fields: ['', '', '', ''], grid: [2, 2], answer: r.flat(), solution: '= [' + r.map(x => x.map(neg).join(' ')).join('; ') + ']' }; }
      if (L === 4) { const A = randMat(rng, 3, 3, lo, hi), v = randMat(rng, 3, 1, lo, hi), r = matMul(A, v); return { parts: [{ mat: A }, { mat: v }, '='], fields: ['', '', ''], grid: [3, 1], answer: r.flat(), solution: '= [' + r.flat().map(neg).join(', ') + ']ᵀ' }; }
      if (L === 5) { const A = randMat(rng, 3, 3, lo, hi); return { parts: ['det', { mat: A }, '='], fields: [''], answer: [det3(A)], solution: 'det = ' + neg(det3(A)) }; }
      const A = randMat(rng, 3, 3, lo, hi), B = randMat(rng, 3, 3, lo, hi), r = matMul(A, B);
      return { parts: [{ mat: A }, { mat: B }, '='], fields: Array(9).fill(''), grid: [3, 3], answer: r.flat(), solution: '= [' + r.map(x => x.map(neg).join(' ')).join('; ') + ']' };
    }
  },
  calculus: {
    name: 'Calculus', levels: 6,
    desc: 'Derivatives (power, product and chain rule) evaluated at a point, and definite integrals of polynomials.',
    gen(L, rng) {
      const k = rint(rng, -3, 3);
      if (L === 1) { const a = nz(rng, -6, 6), b = rint(rng, -9, 9), c = rint(rng, -9, 9); const ans = 2 * a * k + b; return { parts: ['f(x) = ' + poly([a, b, c]), "f′(" + neg(k) + ') = ?'], fields: [''], answer: [ans], solution: "f′(x) = " + poly([2 * a, b]) + ' → ' + neg(ans) }; }
      if (L === 2) { const a = nz(rng, -4, 4), b = rint(rng, -6, 6), c = rint(rng, -9, 9), d = rint(rng, -9, 9); const ans = 3 * a * k * k + 2 * b * k + c; return { parts: ['f(x) = ' + poly([a, b, c, d]), "f′(" + neg(k) + ') = ?'], fields: [''], answer: [ans], solution: "f′(x) = " + poly([3 * a, 2 * b, c]) + ' → ' + neg(ans) }; }
      if (L === 3) { const a = nz(rng, -4, 4), b = rint(rng, -5, 5), c = nz(rng, -4, 4), d = rint(rng, -5, 5); const ans = a * (c * k * k + d) + (a * k + b) * 2 * c * k; return { parts: ['f(x) = (' + lin(a, b) + ')(' + poly([c, 0, d]) + ')', "f′(" + neg(k) + ') = ?'], fields: [''], answer: [ans], solution: "f′ = " + a + '(' + poly([c, 0, d]) + ') + (' + lin(a, b) + ')(' + poly([2 * c, 0]) + ') → ' + neg(ans) }; }
      if (L === 4 || L === 5) {
        const a = rint(rng, -3, 3), b = rint(rng, -4, 4), c = rint(rng, -6, 6), up = rint(rng, 1, 4), low = L === 4 ? 0 : rint(rng, -3, up - 1);
        const F = x => a * x ** 3 + b * x ** 2 + c * x, ans = F(up) - F(low);
        const integrand = poly([3 * a, 2 * b, c]);
        return { parts: ['∫' + sub(low) + sup(up) + ' (' + integrand + ') dx = ?'], fields: [''], answer: [ans], solution: 'F(x) = ' + poly([a, b, c, 0]) + ' → ' + neg(ans) };
      }
      const n = rint(rng, 2, 4), a = nz(rng, -3, 3), b = rint(rng, -3, 3), kk = rint(rng, -2, 2);
      const ans = n * a * (a * kk + b) ** (n - 1);
      return { parts: ['f(x) = (' + lin(a, b) + ')' + sup(n), "f′(" + neg(kk) + ') = ?'], fields: [''], answer: [ans], solution: "f′ = " + n + '·' + neg(a) + '·(' + lin(a, b) + ')' + sup(n - 1) + ' → ' + neg(ans) };
    }
  },
  magnitude: {
    name: 'Orders of magnitude', levels: 3,
    desc: 'Scientific notation: find the power of ten of a product or quotient, as in physics estimates.',
    gen(L, rng) {
      const t = () => [rint(rng, 10, 99), rint(rng, -12, 12)];
      const [M1, e1] = t(), [M2, e2] = t();
      if (L === 1) { const n = e1 + e2 + floorLog10(M1 * M2, 100); return { parts: [sci(M1, e1) + ' × ' + sci(M2, e2), '= ?×10ⁿ, n = ?'], fields: ['n'], answer: [n], solution: '≈ ' + ((M1 * M2) / 100 / 10 ** floorLog10(M1 * M2, 100)).toFixed(1) + '×10' + sup(n) }; }
      if (L === 2) { const n = e1 - e2 + floorLog10(M1, M2); return { parts: [sci(M1, e1) + ' ÷ ' + sci(M2, e2), '= ?×10ⁿ, n = ?'], fields: ['n'], answer: [n], solution: '≈ ' + (M1 / M2 / 10 ** floorLog10(M1, M2)).toFixed(1) + '×10' + sup(n) }; }
      const [M3, e3] = t(); const n = e1 + e2 - e3 + floorLog10(M1 * M2, M3 * 10);
      return { parts: ['(' + sci(M1, e1) + ' × ' + sci(M2, e2) + ')', '÷ ' + sci(M3, e3), '= ?×10ⁿ, n = ?'], fields: ['n'], answer: [n], solution: '≈ ' + (M1 * M2 / (M3 * 10) / 10 ** floorLog10(M1 * M2, M3 * 10)).toFixed(1) + '×10' + sup(n) };
    }
  },
  unitcircle: {
    name: 'Unit circle', levels: 3,
    desc: 'Exact sin, cos and tan values at standard angles, in degrees and radians.',
    gen(L, rng) {
      const angles = L === 1 ? [0, 30, 45, 60, 90] : [0, 30, 45, 60, 90, 120, 135, 150, 180, 210, 225, 240, 270, 300, 315, 330];
      const deg = pick(rng, angles), fn = pick(rng, L === 1 ? ['sin', 'cos'] : ['sin', 'cos', 'tan']);
      const ans = trigExact(fn, deg);
      const pool = ['0', '1/2', '√2/2', '√3/2', '1', '−1/2', '−√2/2', '−√3/2', '−1'].concat(fn === 'tan' ? ['√3', '√3/3', '−√3', '−√3/3', 'undefined'] : []);
      const others = shuffle(pool.filter(x => x !== ans), rng).slice(0, 3);
      const choices = shuffle([ans].concat(others), rng);
      const label = L === 3 ? radians(deg) : deg + '°';
      return { parts: [fn + '(' + label + ') = ?'], choices, answerIdx: choices.indexOf(ans), solution: fn + '(' + label + ') = ' + ans };
    }
  }
};
const DRILL_IDS = Object.keys(DRILLS);
function radians(deg) { if (deg === 0) return '0'; const g = gcd(deg, 180), n = deg / g, d = 180 / g; return (n === 1 ? '' : n) + 'π' + (d === 1 ? '' : '/' + d); }
const EXACT = [[0, '0'], [0.5, '1/2'], [Math.SQRT2 / 2, '√2/2'], [Math.sqrt(3) / 2, '√3/2'], [1, '1'], [Math.sqrt(3), '√3'], [Math.sqrt(3) / 3, '√3/3']];
function exactValue(v) { if (!isFinite(v) || Math.abs(v) > 1e6) return 'undefined'; const a = Math.abs(v); const m = EXACT.find(([x]) => Math.abs(x - a) < 1e-9); return m ? (v < -1e-12 && m[1] !== '0' ? '−' : '') + m[1] : null; }
function trigExact(fn, deg) {
  const r = deg * Math.PI / 180, s = Math.round(Math.sin(r) * 1e12) / 1e12, c = Math.round(Math.cos(r) * 1e12) / 1e12;
  if (fn === 'sin') return exactValue(s); if (fn === 'cos') return exactValue(c);
  return c === 0 ? 'undefined' : exactValue(s / c);
}
function checkAnswer(p, given) {
  if (p.choices) return given === p.answerIdx;
  return given.length === p.answer.length && given.every((g, i) => g === p.answer[i]);
}

// ---- training run UI ----
function renderParts(parts) {
  return h('div', { class: 'tr-prob' }, parts.map(x => typeof x === 'string' ? h('div', null, x) :
    h('div', { class: 'mat', style: { gridTemplateColumns: 'repeat(' + x.mat[0].length + ', auto)' } }, x.mat.flat().map(v => h('span', null, neg(v))))));
}
async function getTrainLevels() { return await db.meta('trainingLevels', {}); }
async function trainingRun(drillId, durationMs, { chain = null } = {}) {
  const D = DRILLS[drillId];
  const levels = await getTrainLevels();
  let level = Math.min(D.levels, Math.max(1, levels[drillId] || 1));
  const startLevel = level;
  const rng = mulberry32(newSeed());
  IN_SESSION = true;
  Device.wantWake = true; await Device.requestWake();
  const items = [];
  const timeEl = h('span'), scoreEl = h('span'), levelEl = h('span');
  const top = h('div', { class: 'tr-top' }, h('span', null, D.name), levelEl, scoreEl, timeEl, h('span', { class: 'tr-quit', 'data-resp': 'quit' }, '✕ stop'));
  const probBox = h('div', { class: 'tr-left' }), right = h('div', { class: 'tr-right' }), fb = h('div', { class: 'tr-fb' });
  stage(top, h('div', { class: 'tr-body' }, probBox, right), fb);
  const t0 = performance.now(), end = t0 + durationMs;
  let quit = false, streak = 0, wrongRun = 0, correct = 0;
  const iv = setInterval(() => { const s = Math.max(0, Math.ceil((end - performance.now()) / 1000)); timeEl.textContent = Math.floor(s / 60) + ':' + pad2(s % 60); }, 200);
  const timeUp = sleep(durationMs).then(() => 'time');
  const sig = makeSignal();
  try {
    while (!quit && performance.now() < end) {
      const p = D.gen(level, rng);
      levelEl.textContent = 'level ' + level + '/' + D.levels; scoreEl.textContent = '✓ ' + correct;
      fb.textContent = ''; fb.className = 'tr-fb';
      probBox.replaceChildren(renderParts(p.parts));
      let given = null;
      if (p.choices) {
        right.replaceChildren(h('div', { class: 'tr-choices' }, p.choices.map((c, i) => h('div', { 'data-resp': 'c' + i }, h('small', null, (i + 1) + '  '), c))));
        Input.set(r => {
          if (r.kind === 'quit') return sig.fire({ quit: true });
          let i = null; if (/^c\d$/.test(r.kind)) i = +r.kind[1]; else if (/^d[1-4]$/.test(r.kind)) i = +r.kind[1] - 1;
          if (i != null && i < p.choices.length) sig.fire({ t: r.t, val: i });
        });
      } else {
        const vals = p.fields.map(() => ''); let cur = 0;
        const boxes = p.fields.map((lab, i) => h('div', { class: 'tr-field' }, lab ? h('small', null, lab) : null, h('span')));
        const draw = () => boxes.forEach((b, i) => { b.lastChild.textContent = vals[i]; b.classList.toggle('cur', i === cur); });
        const fieldWrap = p.grid ? h('div', { class: 'mat in', style: { gridTemplateColumns: 'repeat(' + p.grid[1] + ', auto)' } }, boxes) : h('div', { class: 'row', style: { justifyContent: 'center' } }, boxes);
        probBox.append(fieldWrap); draw();
        boxes.forEach((b, i) => b.setAttribute('data-resp', 'f' + i));
        const keys = ['7', '8', '9', '4', '5', '6', '1', '2', '3'].map(d => h('div', { 'data-resp': 'd' + d }, d));
        keys.push(h('div', { 'data-resp': 'neg' }, '±'), h('div', { 'data-resp': 'd0' }, '0'), h('div', { 'data-resp': 'del' }, '⌫'));
        keys.push(h('div', { 'data-resp': 'enter', class: 'enter', style: { gridColumn: 'span 3' } }, p.fields.length > 1 ? 'next ⏎' : '⏎'));
        right.replaceChildren(h('div', { class: 'numpad tr-pad' }, keys));
        Input.set(r => {
          const k = r.kind;
          if (k === 'quit') return sig.fire({ quit: true });
          if (/^f\d+$/.test(k)) cur = +k.slice(1);
          else if (/^d\d$/.test(k)) { if (vals[cur].replace('−', '').length < 6) vals[cur] += k[1]; }
          else if (k === 'neg') vals[cur] = vals[cur].startsWith('−') ? vals[cur].slice(1) : '−' + vals[cur];
          else if (k === 'del') { if (vals[cur] === '' && cur > 0) cur--; else vals[cur] = vals[cur].slice(0, -1); }
          else if (k === 'enter') {
            if (vals[cur].replace('−', '') === '') return;
            const nextEmpty = vals.findIndex(v => v.replace('−', '') === '');
            if (nextEmpty >= 0) cur = nextEmpty; else return sig.fire({ t: r.t, val: vals.map(v => Number(v.replace('−', '-'))) });
          }
          draw();
        });
      }
      const onset = await nextFrame();
      const r = await Promise.race([sig.wait(null), timeUp]);
      Input.clear();
      if (r === 'time') break;
      if (r.quit) { quit = true; break; }
      const ok = checkAnswer(p, r.val);
      items.push({ level, prompt: p.parts.map(x => typeof x === 'string' ? x : JSON.stringify(x.mat)).join(' | '), answer: p.choices ? p.choices[p.answerIdx] : p.answer.join(' '), given: p.choices ? p.choices[r.val] : r.val.join(' '), correct: ok, rt: Math.round(r.t - onset) });
      if (ok) { correct++; streak++; wrongRun = 0; fb.textContent = '✓'; fb.className = 'tr-fb ok'; }
      else { wrongRun++; streak = 0; fb.replaceChildren(h('div', null, '✗  ' + p.solution)); fb.className = 'tr-fb bad'; }
      scoreEl.textContent = '✓ ' + correct;
      await sleep(ok ? TRAINING.rightShowMs : TRAINING.wrongShowMs);
      if (streak >= TRAINING.upAfter && level < D.levels) { level++; streak = 0; }
      if (wrongRun >= TRAINING.downAfter && level > 1) { level--; wrongRun = 0; }
    }
  } finally { clearInterval(iv); Input.clear(); IN_SESSION = false; Device.wantWake = false; try { if (Device.wakeLock) await Device.wakeLock.release(); } catch (e) { } }
  const elapsed = Math.min(durationMs, performance.now() - t0);
  const rec = { id: new Date().toISOString() + '-' + drillId, drill: drillId, localDate: localDate(), startedAt: new Date(Date.now() - elapsed).toISOString(), durationMs: Math.round(elapsed), plannedMs: durationMs,
    completed: !quit, startLevel, endLevel: level, attempted: items.length, correct, perMin: elapsed > 5000 ? +(correct / (elapsed / 60000)).toFixed(2) : null, appVersion: APP_VERSION, items };
  if (items.length) { await db.put('training', rec); levels[drillId] = level; await db.setMeta('trainingLevels', levels); }
  return trainingSummary(rec, chain);
}
function trainingSummary(rec, chain) {
  const D = DRILLS[rec.drill], wrong = rec.items.filter(x => !x.correct);
  const medRT = Stat.median(rec.items.filter(x => x.correct).map(x => x.rt));
  const next = chain && chain.length ? chain[0] : null;
  show(page('Training: ' + D.name,
    h('div', { class: 'card' },
      h('h2', null, rec.correct + ' correct of ' + rec.attempted + (rec.perMin != null ? ' · ' + rec.perMin + ' per minute' : '')),
      h('p', null, 'Level ' + rec.startLevel + ' → ' + rec.endLevel + ' (of ' + D.levels + ')' + (medRT != null ? ' · median time per correct answer ' + (medRT / 1000).toFixed(1) + ' s' : '')),
      rec.items.length ? null : h('p', { class: 'muted' }, 'Nothing answered, so nothing was saved.')),
    wrong.length ? h('div', null, h('h3', null, 'Review your misses'), h('table', null, h('tr', null, h('th', null, 'Problem'), h('th', null, 'Correct'), h('th', null, 'You')), wrong.map(x => h('tr', null, h('td', null, x.prompt.replace(/\[\[.*?\]\]/g, m => m.replace(/\],\[/g, '; ').replace(/[[\]]/g, ''))), h('td', { class: 'ok' }, x.answer), h('td', { class: 'bad' }, x.given))))) : null,
    h('div', { class: 'row', style: { marginTop: '16px' } },
      next ? h('button', { class: 'primary', onclick: () => trainingRun(next.drill, next.ms, { chain: chain.slice(1) }) }, 'Next: ' + DRILLS[next.drill].name + ' →') : null,
      h('button', { class: next ? '' : 'primary', onclick: () => trainingRun(rec.drill, rec.plannedMs) }, 'Again'),
      h('button', { onclick: () => go('training') }, 'Training menu'))));
}

// ---- training screens ----
SCREENS.training = async () => {
  const levels = await getTrainLevels(), runs = await db.all('training');
  let ms = Number(localStorage.getItem('cogtest-trainms')) || TRAINING.defaultMs;
  const lastByDrill = {}; runs.forEach(r => { if (!lastByDrill[r.drill] || r.startedAt > lastByDrill[r.drill].startedAt) lastByDrill[r.drill] = r; });
  const best = {}; runs.forEach(r => { if (r.perMin != null && r.durationMs >= 55000) best[r.drill] = Math.max(best[r.drill] || 0, r.perMin); });
  const durRow = h('div', { class: 'row' }, h('span', { class: 'muted' }, 'Length:'), TRAINING.durations.map(d => h('button', { class: 'small' + (d === ms ? ' on' : ''), onclick: () => { localStorage.setItem('cogtest-trainms', d); go('training'); } }, d / 60000 + ' min')));
  const mix = DRILL_IDS.slice().sort((a, b) => ((lastByDrill[a] || {}).startedAt || '') < ((lastByDrill[b] || {}).startedAt || '') ? -1 : 1).slice(0, TRAINING.mixDrills).map(d => ({ drill: d, ms: TRAINING.mixMs }));
  const streak = trainingStreak(runs);
  show(page('Training',
    h('p', { class: 'muted' }, 'Skill drills with instant feedback. They adapt: 3 right in a row moves you up a level, 2 wrong in a row moves you down. Training is kept apart from your morning test and is never scored against your baseline.'),
    h('div', { class: 'banner info small' }, 'Note: practising mental arithmetic will also raise your Arithmetic test score over time. That is expected. If an experiment uses that score, train the same amount in every condition.'),
    streak ? h('p', null, 'Training streak: ' + streak + ' day' + (streak > 1 ? 's' : '')) : null,
    h('div', { class: 'card' }, h('h3', null, 'Daily mix'), h('p', { class: 'muted small' }, mix.map(m => DRILLS[m.drill].name).join(' → ') + ' · ' + TRAINING.mixMs / 60000 + ' min each (the drills you did least recently)'),
      h('button', { class: 'primary', onclick: () => trainingRun(mix[0].drill, mix[0].ms, { chain: mix.slice(1) }) }, 'Start daily mix')),
    durRow,
    h('div', { class: 'grid', style: { marginTop: '10px' } }, DRILL_IDS.map(id => {
      const D = DRILLS[id], lv = Math.min(D.levels, levels[id] || 1), last = lastByDrill[id];
      const setLv = async v => { const L2 = await getTrainLevels(); L2[id] = v; await db.setMeta('trainingLevels', L2); go('training'); };
      return h('div', { class: 'card' }, h('h3', null, D.name), h('p', { class: 'muted small' }, D.desc),
        h('div', { class: 'row small' }, 'Level', h('button', { class: 'small', disabled: lv <= 1, onclick: () => setLv(lv - 1) }, '−'), h('b', null, lv + '/' + D.levels), h('button', { class: 'small', disabled: lv >= D.levels, onclick: () => setLv(lv + 1) }, '+')),
        h('p', { class: 'muted small' }, last ? 'Last: ' + last.localDate + ', ' + last.correct + ' correct' + (best[id] ? ' · best ' + best[id] + '/min' : '') : 'Not tried yet'),
        h('button', { class: 'primary', onclick: () => trainingRun(id, ms) }, 'Start'));
    })),
    h('button', { style: { marginTop: '16px' }, onclick: () => go('trainhistory') }, 'Training progress →')));
};
function trainingStreak(runs) {
  const days = new Set(runs.map(r => r.localDate)); let d = localDate(), n = 0;
  if (!days.has(d)) d = addDays(d, -1);
  while (days.has(d)) { n++; d = addDays(d, -1); }
  return n;
}
SCREENS.trainhistory = async (drill = DRILL_IDS[0]) => {
  const runs = (await db.all('training')).filter(r => r.drill === drill && r.perMin != null).sort((a, b) => a.startedAt < b.startedAt ? -1 : 1);
  const sel = h('select', { onchange: e => go('trainhistory', e.target.value) }, DRILL_IDS.map(id => h('option', { value: id, selected: id === drill }, DRILLS[id].name)));
  const c1 = h('canvas', { style: { width: '100%', display: 'block' } }), c2 = h('canvas', { style: { width: '100%', display: 'block' } });
  const all = await db.all('training');
  const days = new Set(all.map(r => r.localDate)).size, mins = all.reduce((s, r) => s + r.durationMs, 0) / 60000;
  show(page('Training progress', h('p', { class: 'muted' }, 'All drills: ' + all.length + ' runs on ' + days + ' days, ' + mins.toFixed(0) + ' minutes in total.'), sel,
    h('h3', null, 'Correct answers per minute'), h('div', { class: 'card' }, c1),
    h('h3', null, 'Level reached'), h('div', { class: 'card' }, c2),
    h('p', { class: 'muted small' }, 'Each point is one run. Runs at a higher level are harder, so read the two charts together.'),
    h('table', null, h('tr', null, h('th', null, 'Date'), h('th', null, 'Correct'), h('th', null, 'Per min'), h('th', null, 'Level')), runs.slice().reverse().slice(0, 30).map(r => h('tr', null, h('td', null, r.localDate), h('td', null, r.correct + '/' + r.attempted), h('td', null, r.perMin), h('td', null, r.startLevel + '→' + r.endLevel))))));
  const x = (r, i) => dayNum(r.localDate) + (i % 5) * 0.12;
  requestAnimationFrame(() => {
    drawChart(c1, runs.map((r, i) => ({ x: x(r, i), y: r.perMin, color: PALETTE[0], hollow: r.durationMs < 55000 })), 'per min');
    drawChart(c2, runs.map((r, i) => ({ x: x(r, i), y: r.endLevel, color: PALETTE[1], hollow: false })), 'level');
  });
};
async function buildTrainingCSV(h_ = DBH) {
  const runs = (await db.all('training', h_)).sort((a, b) => a.id < b.id ? -1 : 1);
  const header = ['run_id', 'drill', 'local_date', 'run_started', 'run_duration_ms', 'run_completed', 'item', 'level', 'prompt', 'correct_answer', 'given', 'correct', 'rt_ms'];
  const rows = [];
  runs.forEach(r => r.items.forEach((it, i) => rows.push([r.id, r.drill, r.localDate, r.startedAt, r.durationMs, r.completed ? 'yes' : 'no', i + 1, it.level, it.prompt, it.answer, it.given, it.correct ? 'yes' : 'no', it.rt])));
  return toCSV(header, rows);
}
