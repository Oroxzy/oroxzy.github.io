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
// Dazu (Grabenverbau, trench.js): Einzellasten points [{ s, P }] wie q in Richtung +w und eine Einspannung am
// Ende s = L (fixedEnd, dort ein Lager). Das Gleichgewicht vom freien oberen Ende her bleibt gültig, weil das
// Einspannmoment erst am Ende angreift; M(L) ist dann das Einspannmoment.

const EPS = 1e-9;
const PIVOT_MIN = 1e-12; // kleinerer Pivot: Gleichungssystem singulär (System verschieblich)
const SNAP_SUPPORT = 1e-4; // m: freier Knoten näher an einem Lager fällt weg (solve)
const SNAP_FREE = 5e-4; // m: freier Knoten näher an einem freien Ende oder am vorigen freien Knoten fällt weg
const SNAP_SUPPORT_RATIO = 30000; // … oder näher als L / 30 000 an einem Lager
const SNAP_FREE_RATIO = 1500; // … oder näher als L / 1500 an einem freien Ende oder am vorigen freien Knoten
const ELEMENTS = 120; // Elemente höchstens L/120 lang (für Biegelinie und Schnittgrössen-Verlauf)
const HALVINGS_V = 60; // Halbierungen für die Stelle V = 0 (grösstes Moment im Feld)
const HALVINGS_W = 50; // Halbierungen für die Stelle w' = 0 (grösste Durchbiegung im Element)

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

// Knotenlasten eines Elements [a, b], in dem die Last knickt oder springt: ∫ N_i · q ds über jedes Teilstück der
// Last, mit drei Gauss-Punkten (genau bis Grad 5; N_i kubisch, q linear). Reihenfolge wie die Freiheitsgrade
// (w₁, φ₁, w₂, φ₂).
const GAUSS3 = [[-Math.sqrt(0.6), 5 / 9], [0, 8 / 9], [Math.sqrt(0.6), 5 / 9]];
function loadVector(segs, a, b) {
  const l = b - a;
  const fe = [0, 0, 0, 0];
  for (const g of segs) {
    const x1 = Math.max(a, g.a);
    const x2 = Math.min(b, g.b);
    if (!(x2 > x1)) continue;
    const m = (g.qb - g.qa) / (g.b - g.a);
    for (const [t, wt] of GAUSS3) {
      const s = (x1 + x2) / 2 + (t * (x2 - x1)) / 2;
      const q = g.qa + m * (s - g.a);
      const x = (s - a) / l;
      const k = (wt * (x2 - x1)) / 2 * q;
      fe[0] += k * (1 - 3 * x * x + 2 * x ** 3);
      fe[1] += k * l * (x - 2 * x * x + x ** 3);
      fe[2] += k * (3 * x * x - 2 * x ** 3);
      fe[3] += k * l * (x ** 3 - x * x);
    }
  }
  return fe;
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
    if (Math.abs(A[p][c]) < PIVOT_MIN) return null;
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

// Die Steifigkeitsmatrix des Balkens ist ein Band: Jeder Freiheitsgrad (w, φ je Knoten) hängt nur an den Nachbarknoten,
// also höchstens BAND_L = 3 Plätze unter und über der Diagonale. Mit Spaltenpivot (Zeilentausch innerhalb des Bands)
// wächst die obere Breite auf BAND_L + BAND_L = BAND_U = 6. Gespeichert wird je Zeile r nur die Spalten r − 3 … r + 6
// (BAND_W = 10 Werte).
const BAND_L = 3;
const BAND_U = 6;
const BAND_W = BAND_L + BAND_U + 1;

const allFinite = (list) => {
  for (let i = 0; i < list.length; i++) if (!Number.isFinite(list[i])) return false;
  return true;
};

// Dasselbe Gleichungssystem wie solveLinear, nur im Band gerechnet: gleiche Pivotwahl, gleiche Rechenschritte in
// gleicher Reihenfolge – ausgelassen sind allein die Schritte mit den Nullen ausserhalb des Bands (x − f·0 = x), das
// Ergebnis ist darum Bit für Bit gleich, braucht aber n·10 statt n² Speicher und n·3·7 statt n³/3 Schritte.
// A: Band als Float64Array(n · BAND_W), A(r, k) steht in A[r·BAND_W + k − r + BAND_L]; A und b werden verändert.
// Liefert null (wie solveLinear) bei einem Pivot unter PIVOT_MIN und undefined, wenn eine Zahl nicht endlich wird (dann
// gilt die Überlegung mit den Nullen nicht: 0 · ∞ = NaN) – der Aufrufer rechnet in dem Fall mit solveLinear.
function solveBanded(A, b) {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    const rEnd = Math.min(n - 1, c + BAND_L);
    const kEnd = Math.min(n - 1, c + BAND_U);
    let p = c;
    for (let r = c + 1; r <= rEnd; r++) if (Math.abs(A[r * BAND_W + c - r + BAND_L]) > Math.abs(A[p * BAND_W + c - p + BAND_L])) p = r;
    if (Math.abs(A[p * BAND_W + c - p + BAND_L]) < PIVOT_MIN) return allFinite(A) && allFinite(b) ? null : undefined;
    const rowC = c * BAND_W - c + BAND_L; // A(c, k) = A[rowC + k]
    if (p !== c) {
      const rowP = p * BAND_W - p + BAND_L;
      for (let k = c; k <= kEnd; k++) {
        const t = A[rowC + k];
        A[rowC + k] = A[rowP + k];
        A[rowP + k] = t;
      }
      const t = b[c];
      b[c] = b[p];
      b[p] = t;
    }
    for (let r = c + 1; r <= rEnd; r++) {
      const rowR = r * BAND_W - r + BAND_L;
      const f = A[rowR + c] / A[rowC + c];
      if (f === 0) continue;
      for (let k = c; k <= kEnd; k++) A[rowR + k] -= f * A[rowC + k];
      b[r] -= f * b[c];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    const rowR = r * BAND_W - r + BAND_L;
    const kEnd = Math.min(n - 1, r + BAND_U);
    let sum = b[r];
    for (let k = r + 1; k <= kEnd; k++) sum -= A[rowR + k] * x[k];
    x[r] = sum / A[rowR + r];
  }
  return allFinite(A) && allFinite(b) && allFinite(x) ? x : undefined;
}

// Grösstes Moment dem Betrag nach (Feld- oder Stützmoment) und wo es liegt: sol = Ergebnis von solveBeam
export const maxAbsMoment = (sol) => Math.max(sol.Mmax.value, -sol.Mmin.value);
export const governingMoment = (sol) => (sol.Mmax.value >= -sol.Mmin.value ? sol.Mmax : sol.Mmin);

// Die letzten MEMO_MAX Ergebnisse bleiben gemerkt (Schlüssel: alle Eingaben, die die Rechnung liest). Die Suche nach
// einem passenden Teil (fixit.js) rechnet dutzendfach dieselbe Wand mit anderem Gurt, Anker oder Bock – Druckbild,
// Gurtlage und damit dieser Stab bleiben dabei gleich. Die Ergebnisse werden nur gelesen, nie verändert (dasselbe
// Objekt kann darum in mehreren Rechnungen stehen). Ohne reactionsOnly: die Gurtsuche rechnet hunderte verschiedene
// kleine Stäbe, dort lohnt das Merken nicht.
const MEMO_MAX = 24;
const memo = new Map();
// Schlüssel für gemerkte Ergebnisse aus einer Liste von Eingaben (Zahlen, Text): gleiche Schlüssel nur bei genau
// gleichen Werten – −0 ≠ 0, NaN bleibt NaN, '1' ≠ 1. Auch für formwork.js und trench.js.
const keyPart = (x) => (typeof x === 'number' ? (Object.is(x, -0) ? '-0' : String(x)) : `${typeof x}:${String(x)}`);
export const memoKey = (values) => values.map(keyPart).join('\u0001');
function beamKey({ length, supports, load, points = [], fixedEnd = false, EI = 1, maxElement = null, probes = [], wUpTo = null }) {
  const parts = [length, fixedEnd ? 1 : 0, EI, maxElement, supports.length, load.length, ...supports];
  for (const p of load) parts.push(p.s, p.q);
  for (const p of points) parts.push(p.s, p.P);
  if (probes.length) parts.push('probes', ...probes);
  if (wUpTo !== null) parts.push('wUpTo', wUpTo);
  return memoKey(parts);
}

// beam: { length, supports: [s], load: [{ s, q }], points: [{ s, P }], fixedEnd, EI (kNm², für w; ohne: 1), maxElement,
//         reactionsOnly, probes: [s] }
// probes: Stellen, an denen die Durchbiegung gebraucht wird (dort liegt dann ein Knoten; für ausgefallene Zuglager in
// formwork.js) – das Ergebnis trägt dazu probes: [{ s, w }]. Ohne probes rechnet der Stab genau wie bisher.
// reactionsOnly: nur die Lagerkräfte (für die automatische Gurtlage; mit maxElement = length genügen die Knoten an
// Enden, Stützen und Knicken der Last – die Knotenwerte sind exakt)
// wUpTo: Stelle s, bis zu der die grösste Durchbiegung zusätzlich gesucht wird (Ebenheit nur im betonierten Bereich,
// formwork.js) – das Ergebnis trägt dazu wmaxUpTo: { value, s, signed }. Ohne wUpTo rechnet der Stab genau wie bisher.
// Liefert { ok, error, reactions: [{ s, R }], F, nodes: [{ s, w }], samples: [{ s, V, M }], Mmax, Mmin, Vmax, wmax }
export function solveBeam(beam) {
  if (beam.reactionsOnly) return solve(beam);
  const key = beamKey(beam);
  let result = memo.get(key);
  if (result) memo.delete(key); // wieder nach hinten: zuletzt gebraucht
  else {
    result = solve(beam);
    if (memo.size >= MEMO_MAX) memo.delete(memo.keys().next().value);
  }
  memo.set(key, result);
  return result;
}
function solve({ length, supports, load, points = [], fixedEnd = false, EI = 1, maxElement = null, reactionsOnly = false, probes = [], wUpTo = null }) {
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
  const keys = [0, L, ...sup, ...[...load, ...pts, ...probes.map((s) => ({ s })), ...(wUpTo !== null ? [{ s: wUpTo }] : [])].map((p) => p.s).filter((s) => s > EPS && s < L - EPS)].sort((a, b) => a - b);
  // Kurze Elemente (Änderungsprüfung 6): Liegen zwei Knoten sehr nah beieinander, ist die Steifigkeit des Elements
  // dazwischen (EI / l³) so gross, dass die übrigen Einträge der Matrix in der Rundung untergehen. Zwei freie Knoten im
  // Abstand 0.01 mm (Lastknick neben einer Probestelle: Spiegel knapp unter einer Gurthöhe) gaben Lagerkräfte und
  // Durchbiegung bis 20 % daneben, bei 0.1 mm 7e-4, ab 0.5 mm unter 1e-5; neben einem Lager ist es gutmütiger
  // (0.01 mm: 3e-7, 0.1 µm: 4e-4). Darum fällt ein Knoten, der kein Lager und kein Ende ist, weg, wenn er näher als
  // SNAP_SUPPORT an einem Lager oder näher als SNAP_FREE an einem freien Ende oder am vorigen freien Knoten liegt.
  // Lager und Enden stehen immer genau an ihrer Stelle (Änderungsprüfung 7, Fund 3: ein freier Knoten 1 nm … 0.1 µm
  // über einem Lager nahm dessen Platz ein, links vom Lager fehlte dann die Querkraft). Lasten und Schnittgrössen
  // rechnen mit den wirklichen Stellen (at, loadIntegrals), und die Knotenlasten eines Elements, in dem die Last
  // knickt oder springt, sind genau über die Teilstücke integriert (loadVector; Fund 2: ohne Knoten am Sprung war die
  // Last um Δq · d verschoben). Die Knotenwerte sind damit genau; nur der Verlauf zwischen den zwei Knoten dieses
  // einen Elements nimmt die Last geradlinig an, und eine Probestelle ohne eigenen Knoten wird mit Wert und Neigung
  // des nächsten Knotens abgelesen. Knoten mit grösserem Abstand bleiben genau, wie sie waren.
  // Der Fehler hängt am Verhältnis Stablänge / Elementlänge (hoch drei): Abstände darum auch bezogen auf L
  // (Änderungsprüfung 7: Probestelle 0.51 mm neben einem Lastknick bei L = 7.4 m gab 2.5e-5)
  const snapSup = Math.max(SNAP_SUPPORT, L / SNAP_SUPPORT_RATIO);
  const snapFree = Math.max(SNAP_FREE, L / SNAP_FREE_RATIO);
  const base = [];
  let lastFree = -Infinity;
  for (const s of keys) {
    if (s === 0 || s === L || sup.includes(s)) {
      // dieselbe Stelle (bis 0.1 µm, z. B. ein Lager am Ende): ein Knoten, wie bisher
      if (!base.length || s - base[base.length - 1] > 1e-7) base.push(s);
      continue;
    }
    if (sup.some((x) => Math.abs(x - s) < snapSup)) continue;
    if (s < snapFree || L - s < snapFree || s - lastFree < snapFree) continue;
    lastFree = s;
    base.push(s);
  }
  const hMax = maxElement || L / ELEMENTS;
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
  // Steifigkeitsmatrix im Band: K(i, j) mit |i − j| ≤ BAND_L steht in K[i·KW + j − i + BAND_L]
  const KW = 2 * BAND_L + 1;
  const K = new Float64Array(nd * KW);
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
    // Knick oder Sprung der Last im Element (sein Knoten fiel weg): Knotenlasten genau, Stück für Stück
    const fe = segs.some((g) => (g.a > a + EPS && g.a < b - EPS) || (g.b > a + EPS && g.b < b - EPS))
      ? loadVector(segs, a, b)
      : [(l * (7 * q1 + 3 * q2)) / 20, (l * l * (3 * q1 + 2 * q2)) / 60, (l * (3 * q1 + 7 * q2)) / 20, (-l * l * (2 * q1 + 3 * q2)) / 60];
    const dof = [2 * e, 2 * e + 1, 2 * e + 2, 2 * e + 3];
    for (let r = 0; r < 4; r++) {
      F[dof[r]] += fe[r];
      for (let c = 0; c < 4; c++) K[dof[r] * KW + dof[c] - dof[r] + BAND_L] += k * ke[r][c];
    }
  }
  const nodeOf = (s) => {
    let best = 0;
    for (let i = 1; i < nn; i++) if (Math.abs(xs[i] - s) < Math.abs(xs[best] - s)) best = i;
    return best;
  };
  // Einzellast: an ihrem Knoten; hat sie keinen eigenen (er fiel weg, s. oben), genau auf die zwei Knoten ihres
  // Elements verteilt (P · N_i) – sonst wäre sie um den Abstand zum nächsten Knoten verschoben
  for (const p of pts) {
    const i = nodeOf(p.s);
    if (Math.abs(xs[i] - p.s) <= 1e-7) { F[2 * i] += p.P; continue; }
    const e = Math.min(nn - 2, xs[i] <= p.s ? i : i - 1);
    const l = xs[e + 1] - xs[e];
    const x = (p.s - xs[e]) / l;
    F[2 * e] += p.P * (1 - 3 * x * x + 2 * x ** 3);
    F[2 * e + 1] += p.P * l * (x - 2 * x * x + x ** 3);
    F[2 * e + 2] += p.P * (3 * x * x - 2 * x ** 3);
    F[2 * e + 3] += p.P * l * (x ** 3 - x * x);
  }
  const fixed = new Set(sup.map((s) => 2 * nodeOf(s)));
  if (fixedEnd) fixed.add(nd - 1);
  const free = [];
  for (let d = 0; d < nd; d++) if (!fixed.has(d)) free.push(d);
  // Gleichungssystem der freien Freiheitsgrade: bleibt ein Band (gestrichene Zeilen und Spalten rücken nur zusammen)
  const nf = free.length;
  const pos = new Int32Array(nd).fill(-1); // Platz des Freiheitsgrads unter den freien
  for (let i = 0; i < nf; i++) pos[free[i]] = i;
  const A = new Float64Array(nf * BAND_W);
  for (let i = 0; i < nf; i++) {
    const d = free[i];
    for (let c = Math.max(0, d - BAND_L); c <= Math.min(nd - 1, d + BAND_L); c++) if (pos[c] >= 0) A[i * BAND_W + pos[c] - i + BAND_L] = K[d * KW + c - d + BAND_L];
  }
  let uf = solveBanded(A, free.map((r) => F[r]));
  // nicht endliche Zahlen (kommt mit geprüften Eingaben nicht vor): volle Matrix wie bisher, auch für die Lagerkräfte
  const full = uf === undefined;
  const kAt = (r, c) => (Math.abs(r - c) <= BAND_L ? K[r * KW + c - r + BAND_L] : 0);
  if (full) uf = solveLinear(free.map((r) => free.map((c) => kAt(r, c))), free.map((r) => F[r]));
  if (!uf) return { ok: false, error: 'unstable' };
  const u = new Float64Array(nd);
  free.forEach((d, i) => { u[d] = uf[i]; });
  const reactions = sup.map((s) => {
    const d = 2 * nodeOf(s);
    let ku = 0;
    const c0 = full ? 0 : Math.max(0, d - BAND_L);
    const c1 = full ? nd - 1 : Math.min(nd - 1, d + BAND_L);
    for (let c = c0; c <= c1; c++) ku += kAt(d, c) * u[c];
    return { s, R: -(ku - F[d]) };
  });
  // Zwei Lager ohne Einspannung: statisch bestimmt – die Lagerkräfte folgen aus dem Gleichgewicht allein (Summe der
  // Kräfte, Momente um das erste Lager), unabhängig von der Biegelinie und damit von jeder Rundung der Matrix
  if (sup.length === 2 && !fixedEnd) {
    const { Q, Mq } = loadIntegrals(segs, L + 1);
    // Mq = ∫ q · (L + 1 − t) dt → Moment der Last um s = 0: Q · (L + 1) − Mq
    const sumP = pts.reduce((t, p) => t + p.P, 0);
    const mom0 = Q * (L + 1) - Mq + pts.reduce((t, p) => t + p.P * p.s, 0);
    const R1 = (mom0 - (Q + sumP) * sup[0]) / (sup[1] - sup[0]);
    reactions[0].R = Q + sumP - R1;
    reactions[1].R = R1;
  }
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
      for (let it = 0; it < HALVINGS_V; it++) {
        const mid = (lo + hi) / 2;
        if (at(mid).V * va > 0) lo = mid; else hi = mid;
      }
      const s = (lo + hi) / 2;
      extra.push({ s, ...at(s) });
    }
  }
  // Einzellast ohne eigenen Knoten: Schnittgrössen links und rechts von ihr (dort springt V, knickt M)
  for (const p of pts) if (!xs.includes(p.s)) extra.push({ s: p.s, ...at(p.s, 'left') }, { s: p.s, ...at(p.s, 'right') });
  // Last wechselt im Abschnitt das Vorzeichen: dort hat V ein Extremum (kommt mit Druck ≥ 0 nicht vor)
  for (const g of segs) if (g.qa * g.qb < 0) { const s = g.a + ((g.b - g.a) * g.qa) / (g.qa - g.qb); extra.push({ s, ...at(s) }); }
  const all = [...samples, ...extra].sort((p, q) => p.s - q.s);
  const pick = (cmp) => all.reduce((best, p) => (cmp(p, best) ? p : best), all[0]);
  const mMax = pick((p, b) => p.M > b.M + 1e-12);
  const mMin = pick((p, b) => p.M < b.M - 1e-12);
  const vAbs = pick((p, b) => Math.abs(p.V) > Math.abs(b.V) + 1e-12);
  const nodes = xs.map((s, i) => ({ s, w: u[2 * i] }));
  let wPick = nodes.reduce((best, p) => (Math.abs(p.w) > Math.abs(best.w) ? p : best), nodes[0]);
  const upTo = wUpTo === null ? null : wUpTo + EPS;
  let wLow = upTo === null ? null : nodes.filter((p) => p.s <= upTo).reduce((best, p) => (Math.abs(p.w) > Math.abs(best.w) ? p : best), nodes[0]);
  // Durchbiegung an einer Stelle, die ihren Knoten an einen Nachbarn verloren hat (höchstens snapFree daneben): vom
  // nächsten Knoten aus mit dessen Wert und Neigung, dazu Krümmung und ihre Änderung aus den Schnittgrössen
  // (EI·w'' = −M, EI·w''' = −V; Rest ~ q · d⁴ / 24 EI)
  const wNear = (s) => {
    const i = nodeOf(s);
    const d = s - xs[i];
    if (d === 0) return u[2 * i];
    return u[2 * i] + u[2 * i + 1] * d - (at(xs[i]).M * d * d) / (2 * EI) - (at(xs[i] + d / 2).V * d ** 3) / (6 * EI);
  };
  if (wLow && wUpTo > 0 && wUpTo < L) { const w = wNear(wUpTo); if (Math.abs(w) > Math.abs(wLow.w)) wLow = { s: wUpTo, w }; }
  // Grösste Durchbiegung auch zwischen den Knoten (Rechenrunde 24.12., A-2: bei vielen kurzen Feldern lag sie bis
  // 1.8 % über dem grössten Knotenwert). Im Element ist die Biegelinie exakt: Hermite-Polynom der Knotenwerte plus
  // die Lösung des beidseits eingespannten Stabs unter der linearen Last (EI·w'''' = q):
  //   w_p = l⁴/EI · ξ²·(1 − ξ)² · (q1/24 + (q2 − q1)·(ξ + 2)/120),   ξ = (s − a)/l
  // Extremum dort, wo die Neigung w' das Vorzeichen wechselt (Bisektion).
  for (let e = 0; e < nn - 1; e++) {
    const t1 = u[2 * e + 1];
    const t2 = u[2 * e + 3];
    if (!(t1 * t2 < 0)) continue;
    const a = xs[e];
    const l = xs[e + 1] - a;
    const w1 = u[2 * e];
    const w2 = u[2 * e + 2];
    const [q1, q2] = qIn(segs, a, xs[e + 1]);
    const c = (l ** 4) / EI;
    const dq = q2 - q1;
    const wAt = (x) => (1 - 3 * x * x + 2 * x ** 3) * w1 + (x - 2 * x * x + x ** 3) * l * t1 + (3 * x * x - 2 * x ** 3) * w2 + (x ** 3 - x * x) * l * t2
      + c * x * x * (1 - x) ** 2 * (q1 / 24 + (dq * (x + 2)) / 120);
    // l · dw/ds
    const slope = (x) => (6 * x * x - 6 * x) * w1 + (1 - 4 * x + 3 * x * x) * l * t1 + (6 * x - 6 * x * x) * w2 + (3 * x * x - 2 * x) * l * t2
      + c * ((q1 / 24) * (2 * x - 6 * x * x + 4 * x ** 3) + (dq / 120) * (5 * x ** 4 - 9 * x * x + 4 * x));
    let lo = 0;
    let hi = 1;
    for (let it = 0; it < HALVINGS_W; it++) {
      const mid = (lo + hi) / 2;
      if (slope(mid) * t1 > 0) lo = mid; else hi = mid;
    }
    const x = (lo + hi) / 2;
    const w = wAt(x);
    if (Math.abs(w) > Math.abs(wPick.w)) wPick = { s: a + x * l, w };
    if (wLow && a + x * l <= upTo && Math.abs(w) > Math.abs(wLow.w)) wLow = { s: a + x * l, w };
  }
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
    ...(wLow ? { wmaxUpTo: { value: Math.abs(wLow.w), s: wLow.s, signed: wLow.w } } : {}),
    ...(probes.length ? { probes: probes.map((s) => ({ s, w: wNear(s) })) } : {}),
  };
}
