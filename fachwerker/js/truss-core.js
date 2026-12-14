// Rechenkern von Fachwerker Web: Gleichgewicht aller Knoten als ein Gleichungssystem (massgebende Lösung).
// Der Lösungsweg (truss-plan.js) rechnet wie die Desktop-App Knoten für Knoten und wird gegen dieses Ergebnis geprüft.
//
// Unbekannte: Stabkräfte N (Zug +) in Reihenfolge model.bars, dann die Lagerkomponenten in Reihenfolge
// model.supports (je Lager erst Rx, dann Rz, soweit vorhanden). Gleichungen: je Knoten ΣFx = 0 und ΣFz = 0.
// Ein Stab zieht bei Zug beide Knoten zueinander: am Knoten a wirkt N·e(a→b), am Knoten b N·e(b→a).
//
// solveTruss(model) → {
//   status: 'ok' | 'empty' | 'invalid' | 'noSupport' | 'unstable' | 'indeterminate',
//   ok, k, s, r,                         Anzahl Knoten, Stäbe, Lagerkomponenten
//   N: number[]                          Stabkräfte in kN je model.bars-Index (Zug +), NaN wenn nicht gelöst
//   reactions: [{ node, kind, side, rx, rz }]  je model.supports-Index; rx/rz null, wo das Lager nicht wirkt
//   loadSum: { fx, fz }                  Summe aller Lasten
//   scale                                grösste Kraft (Last), Bezug für Toleranzen
//   mechanism: null | { nodes: [ids], modes: [[{ node, ux, uz }]] }   bewegliche Knoten bei labilem System; auch bei
//                                        ok === true möglich (Warnung mechanismUnloaded: Bewegung von keiner Last angeregt)
//   redundant: null | { count, bars: [ids] }    überzählige Stäbe/Lager bei statisch unbestimmtem System
//   errors: [{ code, params }], warnings: [{ code, params }]   ohne Text, die Oberfläche übersetzt (messages.js)
//   issues: Eingabefehler aus model.inputIssues()
// }
import { inputIssues, nodeMap, indexMap, reactsX, reactsZ, loadComponents } from './model.js';

const RANK_TOL = 1e-10; // Pivot relativ zum grössten Eintrag (alle Spalten sind Einheitsvektoren)
const CLEAN = 1e-12; // Werte unter CLEAN · Kraftmassstab gelten als 0

// Gleichungssystem A·t = −f aufbauen
export function buildSystem(model) {
  const nodes = model.nodes;
  const k = nodes.length;
  const index = indexMap(nodes);
  const byId = nodeMap(model);
  const cols = [];
  model.bars.forEach((bar, i) => cols.push({ type: 'bar', id: bar.id, index: i }));
  model.supports.forEach((support, i) => {
    if (reactsX(support)) cols.push({ type: 'rx', node: support.node, index: i });
    if (reactsZ(support)) cols.push({ type: 'rz', node: support.node, index: i });
  });
  const n = cols.length;
  const A = Array.from({ length: 2 * k }, () => new Float64Array(n));
  const f = new Float64Array(2 * k);
  cols.forEach((col, j) => {
    if (col.type === 'bar') {
      const bar = model.bars[col.index];
      const a = byId.get(bar.a);
      const b = byId.get(bar.b);
      const ia = index.get(bar.a);
      const ib = index.get(bar.b);
      const L = Math.hypot(b.x - a.x, b.z - a.z);
      const c = (b.x - a.x) / L;
      const s = (b.z - a.z) / L;
      A[2 * ia][j] += c;
      A[2 * ia + 1][j] += s;
      A[2 * ib][j] -= c;
      A[2 * ib + 1][j] -= s;
    } else {
      const i = index.get(col.node);
      A[2 * i + (col.type === 'rx' ? 0 : 1)][j] = 1;
    }
  });
  let fx = 0;
  let fz = 0;
  let scale = 0;
  let total = 0;
  for (const load of model.loads) {
    const i = index.get(load.node);
    if (i === undefined) continue;
    const c = loadComponents(load);
    f[2 * i] += c.fx;
    f[2 * i + 1] += c.fz;
    fx += c.fx;
    fz += c.fz;
    scale = Math.max(scale, Math.abs(load.F));
    total += Math.abs(load.F);
  }
  return { k, n, A, f, cols, index, loadSum: { fx, fz }, scale, total };
}

// Gauss-Jordan mit Vollpivotisierung auf einer Kopie von M (rows × cols, optional rechte Seiten in extra Spalten).
// Liefert Rang, Pivotzeilen/-spalten und die reduzierte Matrix.
export function eliminate(M, rows, cols, extra = 0, tol = RANK_TOL) {
  const R = M.map((row) => Float64Array.from(row));
  let maxAbs = 0;
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) maxAbs = Math.max(maxAbs, Math.abs(R[i][j]));
  const limit = tol * (maxAbs || 1);
  const usedCol = new Uint8Array(cols);
  const pivots = []; // [{ row, col }]
  let row = 0;
  let minPivot = Infinity;
  let maxPivot = 0;
  while (row < rows) {
    let best = 0;
    let bi = -1;
    let bj = -1;
    for (let i = row; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        if (usedCol[j]) continue;
        const v = Math.abs(R[i][j]);
        if (v > best) {
          best = v;
          bi = i;
          bj = j;
        }
      }
    }
    if (bi < 0 || best <= limit) break;
    minPivot = Math.min(minPivot, best);
    maxPivot = Math.max(maxPivot, best);
    [R[row], R[bi]] = [R[bi], R[row]];
    const p = R[row][bj];
    for (let j = 0; j < cols + extra; j++) R[row][j] /= p;
    for (let i = 0; i < rows; i++) {
      if (i === row) continue;
      const factor = R[i][bj];
      if (factor === 0) continue;
      for (let j = 0; j < cols + extra; j++) R[i][j] -= factor * R[row][j];
    }
    usedCol[bj] = 1;
    pivots.push({ row, col: bj });
    row++;
  }
  return { rank: pivots.length, pivots, R, usedCol, condition: pivots.length ? minPivot / maxPivot : 0 };
}

// Basis des Nullraums von M (rows × cols)
export function nullSpace(M, rows, cols, tol = RANK_TOL) {
  const { pivots, R, usedCol } = eliminate(M, rows, cols, 0, tol);
  const basis = [];
  for (let free = 0; free < cols; free++) {
    if (usedCol[free]) continue;
    const v = new Float64Array(cols);
    v[free] = 1;
    for (const { row, col } of pivots) v[col] = -R[row][free];
    basis.push(v);
  }
  return basis;
}

const tidy = (value, limit) => {
  if (!Number.isFinite(value)) return value;
  if (Math.abs(value) <= limit) return 0;
  return value;
};

export function solveTruss(model) {
  const k = model.nodes.length;
  const s = model.bars.length;
  const base = {
    status: 'ok', ok: false, k, s, r: 0,
    N: model.bars.map(() => NaN),
    reactions: model.supports.map((sp) => ({ node: sp.node, kind: sp.kind, side: sp.side, rx: null, rz: null })),
    loadSum: { fx: 0, fz: 0 }, scale: 0,
    mechanism: null, redundant: null,
    errors: [], warnings: [], issues: inputIssues(model),
  };
  base.r = model.supports.reduce((sum, sp) => sum + (reactsX(sp) ? 1 : 0) + (reactsZ(sp) ? 1 : 0), 0);
  if (k === 0 || s === 0) {
    base.status = 'empty';
    base.errors.push({ code: k === 0 ? 'noNodes' : 'noBars' });
    return base;
  }
  if (base.issues.length) {
    base.status = 'invalid';
    base.errors.push({ code: 'inputErrors', params: { count: base.issues.length } });
    return base;
  }
  const sys = buildSystem(model);
  base.loadSum = sys.loadSum;
  base.scale = sys.scale;
  if (base.r === 0) {
    base.status = 'noSupport';
    base.errors.push({ code: 'noSupport' });
    return base;
  }
  if (!model.loads.length) base.warnings.push({ code: 'noLoads' });

  const rows = 2 * k;
  const n = sys.n;
  // Labil? Bewegungen u mit Aᵀ·u = 0 (kein Stab wird länger, kein Lager bewegt sich)
  const AT = Array.from({ length: n }, (_, j) => Float64Array.from({ length: rows }, (_, i) => sys.A[i][j]));
  const modes = nullSpace(AT, n, rows);
  if (modes.length) {
    const moving = new Set();
    const list = modes.map((u) => {
      let max = 0;
      for (const v of u) max = Math.max(max, Math.abs(v));
      const out = [];
      model.nodes.forEach((node, i) => {
        const ux = u[2 * i] / max;
        const uz = u[2 * i + 1] / max;
        if (Math.hypot(ux, uz) > 1e-6) {
          moving.add(node.id);
          out.push({ node: node.id, ux, uz });
        }
      });
      return out;
    });
    base.mechanism = { nodes: model.nodes.filter((node) => moving.has(node.id)).map((node) => node.id), modes: list };
    // Nur ein einzelner Knoten beweglich, weil alle seine Stäbe und Lagerrichtungen auf einer Linie liegen, und keine
    // Last wirkt quer dazu: z. B. Lager B mit nur einem senkrechten Stab und senkrechtem Loslager (Kurs Kap. 4,
    // B10/B11: „Bx = 0“). Dann lösen und warnen statt abweisen. Ganze bewegliche Felder (Skript Bild 20/21) bleiben labil.
    const local = collinearNodes(model, sys);
    if (base.r >= 3 && local.length === modes.length && !nullSpace(sys.A, rows, n).length) {
      const unloaded = local.every(({ i, px, pz }) => Math.abs(sys.f[2 * i] * px + sys.f[2 * i + 1] * pz) <= 1e-9 * Math.max(sys.scale, 1e-300));
      if (unloaded) {
        const solved = solveSystem(sys, rows, n, base);
        if (solved) {
          const compressed = compressedHolders(model, local, base.N, sys.scale);
          base.warnings.unshift({ code: 'mechanismUnloaded', params: { count: moving.size, ...(compressed.length ? { compressed } : {}) } });
          return base;
        }
      }
    }
    base.status = 'unstable';
    const missing = rows - n;
    if (base.r < 3) base.errors.push({ code: 'supportTooFew', params: { r: base.r } });
    else if (modes.length === 1 && isRigidMotion(model, modes[0])) base.errors.push({ code: 'supportsMechanism', params: { k, s, r: base.r } });
    else if (missing > 0) base.errors.push({ code: 'countLow', params: { k, s, r: base.r, missing } });
    // Zählregel erfüllt (missing = 0) oder sogar überzählig (missing < 0, ein Teil überbestimmt, ein anderer beweglich)
    else base.errors.push({ code: 'mechanism', params: { count: moving.size, k, s, r: base.r, extra: -missing } });
    return base;
  }
  // Statisch unbestimmt? Eigenspannungszustände t mit A·t = 0
  if (n > rows) {
    const states = nullSpace(sys.A, rows, n);
    const bars = new Set();
    for (const t of states) {
      let max = 0;
      for (const v of t) max = Math.max(max, Math.abs(v));
      sys.cols.forEach((col, j) => {
        if (col.type === 'bar' && Math.abs(t[j]) > 1e-6 * max) bars.add(col.id);
      });
    }
    base.redundant = { count: n - rows, bars: model.bars.filter((bar) => bars.has(bar.id)).map((bar) => bar.id) };
    base.status = 'indeterminate';
    base.errors.push({ code: 'countHigh', params: { k, s, r: base.r, extra: n - rows } });
    return base;
  }
  // Quadratisch und regulär: lösen
  solveSystem(sys, rows, n, base);
  return base;
}

// Bewegt sich das ganze Fachwerk als starrer Körper (Verschiebung + Drehung)? Dann halten die Lager es nicht,
// z. B. wenn die Wirkungslinie des Loslagers durch das Festlager geht.
function isRigidMotion(model, u) {
  // u_i = (a − ω·z_i, b + ω·x_i): kleinste Quadrate für a, b, ω
  const n = model.nodes.length;
  let sx = 0;
  let sz = 0;
  let sxx = 0;
  let szz = 0;
  let su = 0;
  let sv = 0;
  let sxv = 0;
  let szu = 0;
  model.nodes.forEach((node, i) => {
    sx += node.x;
    sz += node.z;
    sxx += node.x * node.x;
    szz += node.z * node.z;
    su += u[2 * i];
    sv += u[2 * i + 1];
    sxv += node.x * u[2 * i + 1];
    szu += node.z * u[2 * i];
  });
  const mx = sx / n;
  const mz = sz / n;
  const denom = sxx - n * mx * mx + (szz - n * mz * mz);
  const omega = denom > 0 ? ((sxv - mx * sv) - (szu - mz * su)) / denom : 0;
  const a = su / n + omega * mz;
  const b = sv / n - omega * mx;
  let rest = 0;
  let size = 0;
  model.nodes.forEach((node, i) => {
    rest = Math.max(rest, Math.abs(u[2 * i] - (a - omega * node.z)), Math.abs(u[2 * i + 1] - (b + omega * node.x)));
    size = Math.max(size, Math.abs(u[2 * i]), Math.abs(u[2 * i + 1]));
  });
  return rest <= 1e-7 * Math.max(size, 1e-300);
}

// Knoten, deren Stäbe und Lagerkomponenten alle parallel sind (mindestens eine Bindung): Sie können sich quer dazu
// frei bewegen. Liefert je Knoten den Index und die freie Richtung (px, pz).
// Knoten (IDs) eines unbelasteten Mechanismus, deren haltende Stäbe gedrückt sind (RE-4, Entscheid 14.12.2026): Weicht
// der Knoten quer aus, drehen sich die Stäbe mit; ihre Kräfte geben dann eine Querkraft Σ N/L · w (Zug +). Ist Σ N/L < 0,
// treibt die Stabkraft den Knoten weiter weg – das Gleichgewicht ist labil. Bei Zug holt sie ihn zurück (stabil).
// Lagerkräfte und Lasten behalten ihre Richtung und tragen dazu nichts bei.
export function compressedHolders(model, local, N, scale) {
  const nodes = nodeMap(model);
  const out = [];
  for (const { i } of local) {
    const node = model.nodes[i];
    let k = 0;
    model.bars.forEach((bar, j) => {
      if (bar.a !== node.id && bar.b !== node.id) return;
      const A = nodes.get(bar.a);
      const B = nodes.get(bar.b);
      const L = A && B ? Math.hypot(B.x - A.x, B.z - A.z) : 0;
      if (L > 0 && Number.isFinite(N[j])) k += N[j] / L;
    });
    if (k < -1e-9 * Math.max(scale, 1e-300)) out.push(node.id);
  }
  return out;
}

function collinearNodes(model, sys) {
  const dirs = model.nodes.map(() => []);
  sys.cols.forEach((col, j) => {
    for (let i = 0; i < model.nodes.length; i++) {
      const ax = sys.A[2 * i][j];
      const az = sys.A[2 * i + 1][j];
      if (ax !== 0 || az !== 0) dirs[i].push([ax, az]);
    }
  });
  const out = [];
  dirs.forEach((list, i) => {
    if (!list.length) return;
    const [dx, dz] = list[0];
    const len = Math.hypot(dx, dz);
    const parallel = list.every(([ex, ez]) => Math.abs(dx * ez - dz * ex) <= 1e-9 * len * Math.hypot(ex, ez));
    if (parallel) out.push({ i, px: -dz / len, pz: dx / len });
  });
  return out;
}

// A·t = −f lösen (quadratisch oder überbestimmt und widerspruchsfrei), Werte in base eintragen.
// Liefert false, wenn das System keinen vollen Spaltenrang hat oder die Probe nicht aufgeht.
function solveSystem(sys, rows, n, base) {
  const M = sys.A.map((row, i) => {
    const out = new Float64Array(n + 1);
    out.set(row);
    out[n] = -sys.f[i];
    return out;
  });
  const { rank, pivots, R, condition } = eliminate(M, rows, n, 1);
  if (rank < n) return false;
  const t = new Float64Array(n);
  for (const { row, col } of pivots) t[col] = R[row][n];
  // Probe: Restkraft an jedem Knoten
  let residual = 0;
  for (let i = 0; i < rows; i++) {
    let sum = sys.f[i];
    for (let j = 0; j < n; j++) sum += sys.A[i][j] * t[j];
    residual = Math.max(residual, Math.abs(sum));
  }
  if (rows > n && residual > 1e-8 * Math.max(1, sys.scale)) return false;
  const limit = CLEAN * Math.max(sys.scale, 1e-300);
  sys.cols.forEach((col, j) => {
    const v = tidy(t[j], limit);
    if (col.type === 'bar') base.N[col.index] = v;
    else base.reactions[col.index][col.type] = v;
  });
  base.residual = residual;
  base.condition = condition;
  if (residual > 1e-8 * Math.max(1, sys.scale)) base.warnings.push({ code: 'residual', params: { residual } });
  // Sehr flaches Fachwerk: grösste Stabkraft mehr als 1000-mal so gross wie alle Lasten zusammen
  // (oder numerisch schlecht gestellt). Bezug ist die Summe der Lasten, nicht die grösste Einzellast:
  // Bei langen Trägern mit vielen Lasten ist die Gurtkraft gross, ohne dass ein Winkel flach ist.
  let maxN = 0;
  for (let j = 0; j < n; j++) maxN = Math.max(maxN, Math.abs(t[j]));
  const total = sys.total ?? sys.scale;
  if (condition < 1e-6 || (total > 0 && maxN > 1000 * total)) base.warnings.push({ code: 'nearlyUnstable', params: { condition, ratio: total > 0 ? maxN / total : 0 } });
  base.status = 'ok';
  base.ok = true;
  return true;
}

// Restkraft am Knoten aus Lasten, Stabkräften und Reaktionen (für Kontrolle und Krafteck)
export function nodeBalance(model, result, nodeId) {
  let fx = 0;
  let fz = 0;
  const byId = nodeMap(model);
  const node = byId.get(nodeId);
  for (const load of model.loads) {
    if (load.node !== nodeId) continue;
    const c = loadComponents(load);
    fx += c.fx;
    fz += c.fz;
  }
  model.bars.forEach((bar, i) => {
    if (bar.a !== nodeId && bar.b !== nodeId) return;
    const other = byId.get(bar.a === nodeId ? bar.b : bar.a);
    const L = Math.hypot(other.x - node.x, other.z - node.z);
    fx += (result.N[i] * (other.x - node.x)) / L;
    fz += (result.N[i] * (other.z - node.z)) / L;
  });
  result.reactions.forEach((reaction) => {
    if (reaction.node !== nodeId) return;
    fx += reaction.rx || 0;
    fz += reaction.rz || 0;
  });
  return { fx, fz };
}
