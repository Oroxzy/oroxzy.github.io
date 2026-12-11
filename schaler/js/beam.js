// Schaler – Durchlaufträger mit gelenkigen Stützen und abschnittsweise linearer Streckenlast (ohne DOM).
//
// Gebraucht für den senkrechten Träger der Schalung: Er liegt an den Gurten auf (Stützen), der Frischbetondruck ist
// die Last. Bei zwei Gurten ist das System statisch bestimmt, ab drei Gurten ein Durchlaufträger.
//
// Lagerkräfte und Durchbiegungen: Weggrössenverfahren mit Euler-Bernoulli-Balkenelementen und konsistenten
// Knotenlasten. Bei konstanter Biegesteifigkeit und linearer Last je Element sind die Knotenwerte exakt (die Lösung
// der Biegelinie ist ein Polynom). Schnittgrössen danach aus dem Gleichgewicht am freien unteren Ende:
//   V(s) = Σ R_i (s_i < s) − ∫₀ˢ q dt,   M(s) = Σ R_i·(s − s_i) − ∫₀ˢ q(t)·(s − t) dt
// Vorzeichen: Last q in Richtung +w (vom Beton weg), Lagerkräfte R positiv entgegen der Last. M > 0: Feldmoment,
// M < 0: Stützmoment (auch an den Kragarmen).
// Dazu (Grabenspriessung, trench.js): Einzellasten points [{ s, P }] wie q in Richtung +w und eine Einspannung am
// Ende s = L (fixedEnd, dort ein Lager). Das Gleichgewicht vom freien oberen Ende her bleibt gültig, weil das
// Einspannmoment erst am Ende angreift; M(L) ist dann das Einspannmoment.

const EPS = 1e-9;

// Last als Abschnitte [{ a, b, qa, qb }] aus Punkten [{ s, q }] (gleiche s = Sprung)
function segmentsOf(load) {
  const segs = [];
  for (let i = 0; i < load.length - 1; i++) {
    const p = load[i];
    const n = load[i + 1];
    if (n.s - p.s > EPS) segs.push({ a: p.s, b: n.s, qa: p.q, qb: n.q });
  }
  return segs;
}

// q auf [a, b] innerhalb eines Abschnitts (für Elemente, die ganz in einem Abschnitt liegen)
function qIn(segs, a, b) {
  const mid = (a + b) / 2;
  const seg = segs.find((g) => mid >= g.a - EPS && mid <= g.b + EPS);
  if (!seg) return [0, 0];
  const at = (s) => seg.qa + ((seg.qb - seg.qa) * (s - seg.a)) / (seg.b - seg.a);
  return [at(a), at(b)];
}

// ∫₀ˢ q dt und ∫₀ˢ q(t)·(s − t) dt
function loadIntegrals(segs, s) {
  let Q = 0;
  let Mq = 0;
  for (const g of segs) {
    if (s <= g.a + EPS) break;
    const X = Math.min(s, g.b) - g.a;
    const m = (g.qb - g.qa) / (g.b - g.a);
    const D = s - g.a;
    Q += g.qa * X + (m * X * X) / 2;
    Mq += g.qa * (D * X - (X * X) / 2) + m * ((D * X * X) / 2 - (X * X * X) / 3);
  }
  return { Q, Mq };
}

// Lineares Gleichungssystem (Gauss mit Spaltenpivot); A wird verändert
function solveLinear(A, b) {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-12) return null;
    [A[c], A[p]] = [A[p], A[c]];
    [b[c], b[p]] = [b[p], b[c]];
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / A[c][c];
      if (f === 0) continue;
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let sum = b[r];
    for (let k = r + 1; k < n; k++) sum -= A[r][k] * x[k];
    x[r] = sum / A[r][r];
  }
  return x;
}

// beam: { length, supports: [s], load: [{ s, q }], points: [{ s, P }], fixedEnd, EI (kNm², für w; ohne: 1), maxElement,
//         reactionsOnly }
// reactionsOnly: nur die Lagerkräfte (für die automatische Gurtlage; mit maxElement = length genügen die Knoten an
// Enden, Stützen und Knicken der Last – die Knotenwerte sind exakt)
// Liefert { ok, error, reactions: [{ s, R }], F, nodes: [{ s, w }], samples: [{ s, V, M }], Mmax, Mmin, Vmax, wmax }
export function solveBeam({ length, supports, load, points = [], fixedEnd = false, EI = 1, maxElement = null, reactionsOnly = false }) {
  const L = length;
  if (!(L > 0)) return { ok: false, error: 'length' };
  const sup = [...supports].sort((a, b) => a - b);
  if (fixedEnd && !sup.some((s) => Math.abs(s - L) < 1e-6)) sup.push(L);
  if (sup.length < (fixedEnd ? 1 : 2)) return { ok: false, error: 'supports' };
  const pts = points.filter((p) => p.s >= -EPS && p.s <= L + EPS && p.P);
  if (sup.some((s) => s < -EPS || s > L + EPS)) return { ok: false, error: 'outside' };
  for (let i = 1; i < sup.length; i++) if (sup[i] - sup[i - 1] < 1e-6) return { ok: false, error: 'duplicate' };
  const segs = segmentsOf(load);

  // Knoten: Enden, Stützen, Knicke der Last; dazwischen fein unterteilt (für die Biegelinie)
  const keys = [0, L, ...sup, ...[...load, ...pts].map((p) => p.s).filter((s) => s > EPS && s < L - EPS)].sort((a, b) => a - b);
  const base = keys.filter((s, i) => i === 0 || s - keys[i - 1] > 1e-7);
  const hMax = maxElement || L / 120;
  const xs = [];
  for (let i = 0; i < base.length - 1; i++) {
    const a = base[i];
    const b = base[i + 1];
    const n = Math.max(1, Math.ceil((b - a) / hMax - 1e-9));
    for (let k = 0; k < n; k++) xs.push(a + ((b - a) * k) / n);
  }
  xs.push(L);
  const nn = xs.length;
  const nd = 2 * nn;
  const K = Array.from({ length: nd }, () => new Float64Array(nd));
  const F = new Float64Array(nd);
  for (let e = 0; e < nn - 1; e++) {
    const a = xs[e];
    const b = xs[e + 1];
    const l = b - a;
    const k = EI / (l * l * l);
    const ke = [
      [12, 6 * l, -12, 6 * l],
      [6 * l, 4 * l * l, -6 * l, 2 * l * l],
      [-12, -6 * l, 12, -6 * l],
      [6 * l, 2 * l * l, -6 * l, 4 * l * l],
    ];
    const [q1, q2] = qIn(segs, a, b);
    const fe = [(l * (7 * q1 + 3 * q2)) / 20, (l * l * (3 * q1 + 2 * q2)) / 60, (l * (3 * q1 + 7 * q2)) / 20, (-l * l * (2 * q1 + 3 * q2)) / 60];
    const dof = [2 * e, 2 * e + 1, 2 * e + 2, 2 * e + 3];
    for (let r = 0; r < 4; r++) {
      F[dof[r]] += fe[r];
      for (let c = 0; c < 4; c++) K[dof[r]][dof[c]] += k * ke[r][c];
    }
  }
  const nodeOf = (s) => {
    let best = 0;
    for (let i = 1; i < nn; i++) if (Math.abs(xs[i] - s) < Math.abs(xs[best] - s)) best = i;
    return best;
  };
  for (const p of pts) F[2 * nodeOf(p.s)] += p.P;
  const fixed = new Set(sup.map((s) => 2 * nodeOf(s)));
  if (fixedEnd) fixed.add(nd - 1);
  const free = [];
  for (let d = 0; d < nd; d++) if (!fixed.has(d)) free.push(d);
  const A = free.map((r) => free.map((c) => K[r][c]));
  const rhs = free.map((r) => F[r]);
  const uf = solveLinear(A, rhs);
  if (!uf) return { ok: false, error: 'unstable' };
  const u = new Float64Array(nd);
  free.forEach((d, i) => { u[d] = uf[i]; });
  const reactions = sup.map((s) => {
    const d = 2 * nodeOf(s);
    let ku = 0;
    for (let c = 0; c < nd; c++) ku += K[d][c] * u[c];
    return { s, R: -(ku - F[d]) };
  });
  if (reactionsOnly) return { ok: true, reactions };
  const total = loadIntegrals(segs, L + 1).Q + pts.reduce((sum, p) => sum + p.P, 0);

  // Schnittgrössen aus dem Gleichgewicht
  const at = (s, side = 'right') => {
    const { Q, Mq } = loadIntegrals(segs, s);
    let V = -Q;
    let M = -Mq;
    for (const p of pts) {
      if (p.s < s - EPS || (side === 'right' && Math.abs(p.s - s) <= EPS)) V -= p.P;
      if (p.s < s - EPS) M -= p.P * (s - p.s);
    }
    for (const r of reactions) {
      if (r.s < s - EPS || (side === 'right' && Math.abs(r.s - s) <= EPS)) V += r.R;
      if (r.s < s - EPS) M += r.R * (s - r.s);
    }
    return { V, M };
  };
  const samples = [];
  for (let i = 0; i < nn; i++) {
    const s = xs[i];
    const isSup = reactions.some((r) => Math.abs(r.s - s) <= 1e-7) || pts.some((p) => Math.abs(p.s - s) <= 1e-7);
    if (isSup) samples.push({ s, ...at(s, 'left') });
    samples.push({ s, ...at(s, 'right') });
  }
  // Extremwerte von M auch zwischen den Knoten (V = 0)
  const extra = [];
  for (let e = 0; e < nn - 1; e++) {
    const a = xs[e];
    const b = xs[e + 1];
    const va = at(a, 'right').V;
    const vb = at(b, 'left').V;
    if (va * vb < 0) {
      let lo = a;
      let hi = b;
      for (let it = 0; it < 60; it++) {
        const mid = (lo + hi) / 2;
        if (at(mid).V * va > 0) lo = mid; else hi = mid;
      }
      const s = (lo + hi) / 2;
      extra.push({ s, ...at(s) });
    }
  }
  const all = [...samples, ...extra].sort((p, q) => p.s - q.s);
  const pick = (cmp) => all.reduce((best, p) => (cmp(p, best) ? p : best), all[0]);
  const mMax = pick((p, b) => p.M > b.M + 1e-12);
  const mMin = pick((p, b) => p.M < b.M - 1e-12);
  const vAbs = pick((p, b) => Math.abs(p.V) > Math.abs(b.V) + 1e-12);
  const nodes = xs.map((s, i) => ({ s, w: u[2 * i] }));
  const wPick = nodes.reduce((best, p) => (Math.abs(p.w) > Math.abs(best.w) ? p : best), nodes[0]);
  return {
    ok: true,
    length: L,
    reactions,
    F: total,
    nodes,
    samples: all,
    Mmax: { value: Math.max(0, mMax.M), s: mMax.s },
    Mmin: { value: Math.min(0, mMin.M), s: mMin.s },
    Vmax: { value: Math.abs(vAbs.V), s: vAbs.s },
    wmax: { value: Math.abs(wPick.w), s: wPick.s, signed: wPick.w },
    at,
  };
}
