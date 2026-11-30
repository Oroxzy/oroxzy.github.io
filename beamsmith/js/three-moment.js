// Lösungsweg für statisch unbestimmte Durchlaufträger: Dreimomentengleichung (Clapeyron), konstantes EI.
//
// Unbekannt sind die Stützmomente über den Innenlagern und die Einspannmomente. Für jedes Innenlager gilt
//   M_links · l_links + 2 · M · (l_links + l_rechts) + M_rechts · l_rechts = −(ℛ_links + ℒ_rechts),
// an einer Einspannung (gedachtes Feld der Länge 0) 2 · M · l + M_Nachbar · l = −ℒ bzw. −ℛ.
// ℒ und ℛ sind die Belastungsglieder des Feldes als einfacher Balken: ℒ = 6 · A₀ · b_s / l, ℛ = 6 · A₀ · a_s / l
// (A₀ Fläche der Momentenlinie M₀, a_s bzw. b_s Abstand ihres Schwerpunkts vom linken bzw. rechten Lager).
// Für eine Einzellast: ℒ = F·a·b·(l + b)/l, ℛ = F·a·b·(l + a)/l; Gleichlast über das ganze Feld: ℒ = ℛ = q·l³/4.
// Stützmomente an Kragarmen sind bekannt (Gleichgewicht am Kragarm). Danach liefert jedes Feld als einfacher
// Balken mit seinen Randmomenten die Lagerkräfte: V_links = A₀ + (M_rechts − M_links)/l, V_rechts = B₀ − (…)/l.
// Vorzeichen: Momente positiv bei Zug unten (Stützmomente meist negativ), Lasten nach unten positiv.

import { t } from '../shared/i18n.js';

const EPS = 1e-9;

// Gauss–Legendre mit drei Punkten: exakt für Polynome bis 5. Grades (Trapezlast · Gewicht 3. Grades)
const GAUSS = [
  [-Math.sqrt(3 / 5), 5 / 9],
  [0, 8 / 9],
  [Math.sqrt(3 / 5), 5 / 9],
];
function integrate(f, a, b) {
  const half = (b - a) / 2;
  const mid = (a + b) / 2;
  return GAUSS.reduce((sum, [t, w]) => sum + w * f(mid + half * t), 0) * half;
}

function solveLinear(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    if (Math.abs(M[c][c]) < 1e-14) return null;
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

// Lasten als Liste (nach unten positiv): Einzellasten und Abschnitte von Streckenlasten
function loadList(resolved) {
  const list = [];
  for (const p of resolved.points) {
    if (p.horizontal) continue;
    list.push({ kind: 'F', label: p.label, ref: `L:${p.source}`, x: p.x, F: -p.fz });
  }
  for (const q of resolved.qloads) {
    list.push({ kind: 'q', label: q.label, ref: `L:${q.source}`, x1: q.x1, x2: q.x2, q1: -q.qz, q2: -(q.qz2 ?? q.qz), trapez: q.trapez });
  }
  return list;
}

const qAt = (load, x) => load.q1 + ((load.q2 - load.q1) * (x - load.x1)) / (load.x2 - load.x1);

// Resultierende und Moment um x0 (im Uhrzeigersinn positiv) aller Lasten im Bereich [a, b]
function loadsResultant(loads, a, b, x0) {
  let force = 0;
  let moment = 0;
  const parts = [];
  for (const load of loads) {
    if (load.kind === 'F') {
      if (load.x < a - EPS || load.x > b + EPS) continue;
      force += load.F;
      moment += load.F * (load.x - x0);
      parts.push({ label: load.label, ref: load.ref, force: load.F, lever: load.x - x0 });
      continue;
    }
    const c = Math.max(a, load.x1);
    const d = Math.min(b, load.x2);
    if (d - c <= EPS) continue;
    const f = integrate((x) => qAt(load, x), c, d);
    const m = integrate((x) => qAt(load, x) * (x - x0), c, d);
    force += f;
    moment += m;
    parts.push({ label: load.label, ref: load.ref, force: f, lever: Math.abs(f) > EPS ? m / f : (c + d) / 2 - x0, partial: c > load.x1 + EPS || d < load.x2 - EPS });
  }
  return { force, moment, parts };
}

// Feld als einfacher Balken: Belastungsglieder ℒ, ℛ und Auflagerkräfte A₀, B₀
function spanTerms(loads, xa, xb) {
  const l = xb - xa;
  let L = 0;
  let R = 0;
  let A0 = 0;
  let B0 = 0;
  const items = [];
  for (const load of loads) {
    if (load.kind === 'F') {
      // Lasten genau auf einem Lager gehen direkt ins Lager, nicht ins Feld
      if (load.x <= xa + EPS || load.x >= xb - EPS) continue;
      const a = load.x - xa;
      const b = l - a;
      const Li = (load.F * a * b * (l + b)) / l;
      const Ri = (load.F * a * b * (l + a)) / l;
      L += Li;
      R += Ri;
      A0 += (load.F * b) / l;
      B0 += (load.F * a) / l;
      items.push({ kind: 'F', label: load.label, ref: load.ref, F: load.F, a, b, L: Li, R: Ri });
      continue;
    }
    const c = Math.max(xa, load.x1);
    const d = Math.min(xb, load.x2);
    if (d - c <= EPS) continue;
    const q = (x) => qAt(load, x);
    const s = (x) => x - xa;
    const Li = integrate((x) => (q(x) * s(x) * (l - s(x)) * (2 * l - s(x))) / l, c, d);
    const Ri = integrate((x) => (q(x) * s(x) * (l * l - s(x) * s(x))) / l, c, d);
    L += Li;
    R += Ri;
    A0 += integrate((x) => (q(x) * (l - s(x))) / l, c, d);
    B0 += integrate((x) => (q(x) * s(x)) / l, c, d);
    const full = c <= xa + EPS && d >= xb - EPS;
    const uniform = Math.abs(load.q1 - load.q2) <= EPS;
    items.push({ kind: 'q', label: load.label, ref: load.ref, q: q((c + d) / 2), q1: q(c), q2: q(d), c: c - xa, d: d - xa, full, uniform, L: Li, R: Ri });
  }
  const area = (L + R) / 6; // Fläche der M₀-Linie
  return { l, L, R, A0, B0, area, as: Math.abs(L + R) > EPS ? (R * l) / (L + R) : l / 2, items };
}

export function threeMomentSteps(resolved, reactions, beam) {
  const xs = resolved.axis.map((p) => p.x);
  const xmin = Math.min(...xs);
  const xmax = Math.max(...xs);
  const loads = loadList(resolved);
  const supports = resolved.supports
    .map((s, index) => ({ name: s.name, type: s.type, x: s.x, ref: `S:${index}` }))
    .sort((a, b) => a.x - b.x);
  const k = supports.length;

  // Momente über den Lagern: unbekannt (Innenlager, Einspannung), 0 (Endlager am Trägerende) oder bekannt (Kragarm)
  const moments = supports.map((s, j) => {
    const first = j === 0;
    const last = j === k - 1;
    if (!first && !last) return { kind: 'unknown' };
    if (s.type === 'einspannung') return { kind: 'unknown', clamp: true };
    const overhang = first ? s.x - xmin : xmax - s.x;
    if (overhang <= EPS) return { kind: 'zero', value: 0 };
    // Kragmoment aus dem Gleichgewicht am Kragarm (Zug oben: negativ)
    // ohne Einzellasten genau auf dem Lager: die gehen direkt ins Lager
    const range = first ? [xmin, s.x] : [s.x, xmax];
    const res = loadsResultant(loads.filter((load) => load.kind !== 'F' || Math.abs(load.x - s.x) > EPS), range[0], range[1], s.x);
    const value = first ? res.moment : -res.moment;
    return { kind: 'overhang', value, side: first ? 'left' : 'right', length: overhang, parts: res.parts, force: res.force };
  });

  const spans = [];
  for (let i = 0; i < k - 1; i++) {
    spans.push({ number: i + 1, left: supports[i].name, right: supports[i + 1].name, xa: supports[i].x, xb: supports[i + 1].x, ...spanTerms(loads, supports[i].x, supports[i + 1].x) });
  }

  // Gleichungen: eine je unbekanntem Moment
  const unknownIndex = [];
  moments.forEach((m, j) => { if (m.kind === 'unknown') unknownIndex.push(j); });
  const equations = unknownIndex.map((j) => {
    const coeff = new Map();
    const add = (index, value) => coeff.set(index, (coeff.get(index) || 0) + value);
    let rhs;
    let kind;
    if (j === 0) {
      const s = spans[0];
      add(0, 2 * s.l);
      add(1, s.l);
      rhs = -s.L;
      kind = 'clamp-left';
    } else if (j === k - 1) {
      const s = spans[k - 2];
      add(k - 2, s.l);
      add(k - 1, 2 * s.l);
      rhs = -s.R;
      kind = 'clamp-right';
    } else {
      const left = spans[j - 1];
      const right = spans[j];
      add(j - 1, left.l);
      add(j, 2 * (left.l + right.l));
      add(j + 1, right.l);
      rhs = -(left.R + right.L);
      kind = 'inner';
    }
    // bekannte Momente auf die rechte Seite
    let rhsKnown = rhs;
    for (const [index, c] of coeff) if (moments[index].kind !== 'unknown') rhsKnown -= c * moments[index].value;
    return { support: j, kind, coeff, rhs, rhsKnown };
  });
  const A = equations.map((eq) => unknownIndex.map((j) => eq.coeff.get(j) || 0));
  const solution = solveLinear(A, equations.map((eq) => eq.rhsKnown));
  if (!solution) return { ok: false, error: t('Das Gleichungssystem der Dreimomentengleichung ist nicht lösbar.') };
  unknownIndex.forEach((j, i) => { moments[j].value = solution[i]; });

  // Lagerkräfte aus den Feldern als einfache Balken mit Randmomenten
  const parts = supports.map(() => []);
  spans.forEach((s, i) => {
    const ml = moments[i].value;
    const mr = moments[i + 1].value;
    const delta = (mr - ml) / s.l;
    s.ml = ml;
    s.mr = mr;
    s.Vl = s.A0 + delta;
    s.Vr = s.B0 - delta;
    parts[i].push({ from: `Feld ${s.number}`, side: 'right', value: s.Vl, A0: s.A0, delta });
    parts[i + 1].push({ from: `Feld ${s.number}`, side: 'left', value: s.Vr, B0: s.B0, delta: -delta });
  });
  moments.forEach((m, j) => {
    if (m.kind === 'overhang') parts[j].push({ from: 'Kragarm', side: m.side, value: m.force, parts: m.parts });
  });
  // Einzellasten genau auf einem Lager
  for (const load of loads) {
    if (load.kind !== 'F') continue;
    const j = supports.findIndex((s) => Math.abs(s.x - load.x) <= EPS);
    if (j >= 0) parts[j].push({ from: load.label, side: 'on', value: load.F, ref: load.ref });
  }
  const supportResults = supports.map((s, j) => {
    const total = parts[j].reduce((sum, p) => sum + p.value, 0);
    const reaction = reactions.find((r) => r.name === s.name);
    return { ...s, parts: parts[j], total, moment: moments[j], reaction };
  });
  const loadTotal = loadsResultant(loads, xmin - 1, xmax + 1, 0).force;
  const sumV = supportResults.reduce((sum, s) => sum + s.total, 0) - loadTotal;
  // Abweichung zum Rechenkern der Desktop-App (Kontrolle)
  const coreDeviation = Math.max(0, ...supportResults.map((s) => (s.reaction ? Math.abs(s.reaction.Rz - s.total) : 0)));

  return {
    ok: true,
    degree: unknownIndex.length,
    supports: supportResults,
    spans,
    equations,
    unknowns: unknownIndex,
    loadTotal,
    check: { residual: sumV },
    coreDeviation,
    EI: beam ? beam.E * beam.I : null,
  };
}
