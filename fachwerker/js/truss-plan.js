// Lösungsweg-Planer von Fachwerker Web: bildet den Rechenablauf der Desktop-App BeamBro2D Schritt für Schritt nach
// (Bestimmtheit → Nullstab-Regeln → Lagerreaktionen → Knotenverfahren) und prüft jeden selbst gerechneten Wert gegen
// die globale Lösung aus truss-core.js. Liefert nur Daten (Codes, Zahlen, IDs), keine Texte; das Schema steht in
// docs/web/plan-schema.md.
//
// Desktop-Quellen (siehe docs/web/desktop-kern.md): Nullstäbe FachwerkProjekt.BestimmeNullstaebe (§2.2, Fix L2),
// Lagerreaktionen StatikBerechnung 902-932/1452-1535 (§2.4), Knotenverfahren window 4097-4121/7237-7284/9043-9065
// (§2.5, Fix L1), EinStab/ZweiStab StatikBerechnung 3026-3092/3848-3885/4070-4108 (§2.8).
//
// Vorzeichen: Stabkraft Zug +, Druck −; Reaktionen rx nach rechts +, rz nach oben +; Momente im Uhrzeigersinn + (↻),
// wie StatiCulator Web und die Desktop-Lagerreaktionen. Längen in m, Kräfte in kN, Momente in kNm, Winkel in Grad.
import { nodeMap, indexMap, reactsX, reactsZ, reactionCount, loadComponents, normAngle, otherEnd, nodeLabel, barLabel, supportLetters } from './model.js';

export const PLAN_TOL = 1e-9; // erlaubte Abweichung Planer ↔ Kern, relativ zum Kraftmassstab
const CLEAN = 1e-12; // wie truss-core: |Wert| ≤ CLEAN · grösste Last gilt als 0
const BUDGET = 1.5e-14; // Desktop: Rauschbudget relativ zur Summe der Beträge (kRelativesMaschinenbudget)
const COLLINEAR_DEG = 0.01; // Desktop: kollinear für die Nullstab-Regeln (SindWinkelKollinear)
const SINGULAR_DET = 1e-6; // Desktop: ZweiStab |det| ≤ 1e-6 → keine eindeutige Lösung
const UNLOADED_SIN = 1e-6; // Desktop Fix L1: unbelasteter Zweistab-Knoten nur bei |sin Δα| > 1e-6
const COEF_ZERO = 1e-14; // Desktop: |cos|, |sin| < 1e-14 → 0

// ---------------------------------------------------------------- kleine Helfer

const sign = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);

// Summe mit Desktop-Rauschglättung: |Σ| ≤ Σ|Beiträge| · 1,5e-14 → 0
function smoothSum(values) {
  let sum = 0;
  let abs = 0;
  for (const v of values) {
    sum += v;
    abs += Math.abs(v);
  }
  return Math.abs(sum) <= abs * BUDGET ? 0 : sum;
}

// Zähler aus zwei Produkten mit Glättung wie Desktop-Cramer
function smoothDiff(p, q) {
  const v = p - q;
  return Math.abs(v) <= (Math.abs(p) + Math.abs(q)) * BUDGET ? 0 : v;
}

// Winkel in Grad wie die Desktop-Anzeige (AnzeigeWinkel): Bereich (−180, 180]
export function displayAngle(dx, dz) {
  let a = (Math.atan2(dz, dx) * 180) / Math.PI;
  if (a <= -180) a += 360;
  return a === 0 ? 0 : a; // −0 → 0
}

// Winkel auf [0, 360) für den Kollinear-Vergleich
const full = (a) => {
  let w = a % 360;
  if (w < 0) w += 360;
  return w;
};

function angleDiff(a, b) {
  let d = Math.abs(full(a) - full(b));
  if (d > 180) d = 360 - d;
  return d;
}

// Desktop SindWinkelKollinear: gleiche oder Gegenrichtung bis 0,01°
export const collinear = (a, b) => {
  const d = angleDiff(a, b);
  return d <= COLLINEAR_DEG || Math.abs(d - 180) <= COLLINEAR_DEG;
};

// ---------------------------------------------------------------- Kontext

// Meldungsparameter wie cremona.js: node/nodes/bars sind Anzeigenamen, nodeId/nodeIds/barIds die IDs (Markierung)
export function nameParams(model, { nodeId, nodeIds, barIds, roman = false, ...rest } = {}) {
  const params = { ...rest };
  if (nodeId !== undefined) {
    params.nodeId = nodeId;
    params.node = model.nodes.some((n) => n.id === nodeId) ? nodeLabel(model, nodeId, { roman }) : String(nodeId);
  }
  if (nodeIds) {
    params.nodeIds = nodeIds;
    params.nodes = nodeIds.map((id) => nodeLabel(model, id, { roman }));
  }
  if (barIds) {
    params.barIds = barIds;
    params.bars = barIds.map((id) => (model.bars.some((b) => b.id === id) ? barLabel(model, id) : String(id)));
  }
  return params;
}

// Listen je Knoten in Modellreihenfolge (wie die Desktop-Lesereihenfolge) und Toleranzen aus der globalen Lösung
export function planContext(model, result, { roman = false } = {}) {
  const nodes = nodeMap(model);
  const barIndex = indexMap(model.bars);
  const barsAt = new Map(model.nodes.map((n) => [n.id, []]));
  for (const bar of model.bars) {
    if (barsAt.has(bar.a)) barsAt.get(bar.a).push(bar);
    if (bar.b !== bar.a && barsAt.has(bar.b)) barsAt.get(bar.b).push(bar);
  }
  const loadsAt = new Map(model.nodes.map((n) => [n.id, []]));
  for (const load of model.loads) if (loadsAt.has(load.node)) loadsAt.get(load.node).push(load);
  const supportAt = new Map();
  model.supports.forEach((s, i) => {
    if (!supportAt.has(s.node)) supportAt.set(s.node, i);
  });
  // Kraftmassstab: grösste Last, Stabkraft oder Reaktion
  let forceScale = result && result.scale ? result.scale : 0;
  if (result) {
    for (const v of result.N || []) if (Number.isFinite(v)) forceScale = Math.max(forceScale, Math.abs(v));
    for (const r of result.reactions || []) forceScale = Math.max(forceScale, Math.abs(r.rx || 0), Math.abs(r.rz || 0));
  }
  const loadScale = Math.max(result && result.scale ? result.scale : 0, 1e-300);
  forceScale = Math.max(forceScale, 1e-300);
  return {
    model, result, nodes, barIndex, barsAt, loadsAt, supportAt, roman,
    forceScale,
    tol: PLAN_TOL * forceScale, // Vergleich mit dem Kern, „Reaktion vorhanden“, Querkontrolle
    clean: CLEAN * loadScale, // Ergebniswerte darunter → exakt 0 (wie truss-core)
  };
}

const cleanValue = (ctx, v) => (Math.abs(v) <= ctx.clean ? 0 : v);

// Richtung des Stabs vom Knoten zum Nachbarn (z oben), Längen in m
export function barDirection(ctx, bar, nodeId) {
  const from = ctx.nodes.get(nodeId);
  const to = ctx.nodes.get(otherEnd(bar, nodeId));
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const L = Math.hypot(dx, dz);
  let cos = dx / L;
  let sin = dz / L;
  if (Math.abs(cos) < COEF_ZERO) cos = 0;
  if (Math.abs(sin) < COEF_ZERO) sin = 0;
  return { bar: bar.id, other: to.id, dx, dz, L, angle: displayAngle(dx, dz), cos, sin };
}

// Lastkomponenten mit Last-ID
function loadTerm(load) {
  const c = loadComponents(load);
  return { load: load.id, node: load.node, fx: c.fx, fz: c.fz };
}

// Referenzwerte aus der globalen Lösung
const refBar = (ctx, barId) => ctx.result.N[ctx.barIndex.get(barId)];
const refReaction = (ctx, supportIndex) => ctx.result.reactions[supportIndex];

function compare(ctx, mismatches, entry) {
  const ref = entry.ref === null || entry.ref === undefined ? 0 : entry.ref;
  const diff = Math.abs(entry.plan - ref);
  if (!(diff <= ctx.tol)) mismatches.push({ ...entry, ref, diff });
  return diff;
}

// ---------------------------------------------------------------- 1. Bestimmtheit

export function determinacy(model, result) {
  const supports = model.supports.map((s, index) => ({ index, node: s.node, kind: s.kind, side: s.side, count: reactionCount(s) }));
  const k = model.nodes.length;
  const s = model.bars.length;
  const r = supports.reduce((sum, sp) => sum + sp.count, 0);
  const fixed = supports.filter((sp) => sp.kind === 'fest').length;
  const rollers = supports.length - fixed;
  const course = supports.length === 2 && fixed === 1 && rollers === 1;
  const rhs = 2 * k - r;
  const diff = s - rhs;
  const status = result ? result.status : 'empty';
  let verdict;
  // Beweglich, aber keine Last regt die Bewegung an (Kurs Kap. 4 B10/B11: „Bx = 0, da nur senkrechter Stab“):
  // gelöst, die Zählregel geht aber nicht auf (meist s + r < 2k)
  if (status === 'ok' && result.mechanism) verdict = 'mechanismUnloaded';
  else if (status === 'ok') verdict = 'determinate';
  else if (status === 'unstable') verdict = r < 3 ? 'supports' : diff < 0 ? 'under' : 'mechanism';
  else if (status === 'indeterminate') verdict = 'over';
  else verdict = status; // 'empty' | 'invalid' | 'noSupport'
  return {
    k, s, r, fixed, rollers, supports,
    form: course ? 'course' : 'general', // course: s = 2k − 3 (Fest + Los), sonst s = 2k − r
    rhs, diff, verdict, status,
    freeNodes: result && result.mechanism ? result.mechanism.nodes : [], // bewegliche Knoten (labil bzw. unbelastet beweglich)
    mechanism: result ? result.mechanism : null,
    redundant: result ? result.redundant : null,
  };
}

// ---------------------------------------------------------------- 2. Nullstab-Vorprüfung

// Desktop: ein Durchlauf in Knotenreihenfolge, je Knoten Regel 1, 2, 3; nur Knoten ohne Lager; Regel 2 ohne die
// alte Zusatzbedingung „anderer Knoten unbelastet“ (Fix L2). Eine Last mit Betrag 0 zählt als Last (wie Desktop).
// Erkannt wird wie in der Desktop-App mit 0,01°; als Nullstab gilt ein Treffer aber nur, wenn der Stab im Ergebnis
// wirklich 0 ist (gleiche Toleranz wie der Vergleich mit dem Kern). Sonst steht er in nearMisses, z. B. Last mit
// 26.57° statt 26.565° fast in Stabrichtung: Stabkraft klein, aber nicht 0.
function zeroBarCheck(ctx) {
  const hits = [];
  const nearMisses = [];
  const zero = new Map(); // Stab-ID → Index des Treffers
  const mark = (hit, barIds) => {
    const refs = barIds.map((id) => refBar(ctx, id));
    if (refs.some((v) => !(Math.abs(v) <= ctx.tol))) {
      nearMisses.push({ ...hit, refs });
      return;
    }
    hit.already = barIds.filter((id) => zero.has(id));
    for (const id of barIds) if (!zero.has(id)) zero.set(id, hits.length);
    hits.push(hit);
  };
  for (const node of ctx.model.nodes) {
    if (ctx.supportAt.has(node.id)) continue;
    const bars = ctx.barsAt.get(node.id);
    const loads = ctx.loadsAt.get(node.id);
    const dirs = bars.map((bar) => barDirection(ctx, bar, node.id));
    // Regel 1: unbelastet, genau 2 Stäbe, nicht kollinear → beide Nullstäbe
    if (loads.length === 0 && bars.length === 2 && !collinear(dirs[0].angle, dirs[1].angle)) {
      mark({ node: node.id, rule: 1, bars: [bars[0].id, bars[1].id], reason: { angles: [dirs[0].angle, dirs[1].angle] } }, [bars[0].id, bars[1].id]);
    }
    // Regel 2: genau 1 Last, genau 2 Stäbe, nicht kollinear, Last in Richtung eines Stabs → der andere ist Nullstab
    if (loads.length === 1 && bars.length === 2 && !collinear(dirs[0].angle, dirs[1].angle)) {
      const fa = normAngle(loads[0].angle);
      let zeroIdx = -1;
      if (collinear(fa, dirs[0].angle)) zeroIdx = 1;
      else if (collinear(fa, dirs[1].angle)) zeroIdx = 0;
      if (zeroIdx >= 0) {
        const along = bars[1 - zeroIdx].id;
        mark({ node: node.id, rule: 2, bars: [bars[zeroIdx].id], reason: { load: loads[0].id, loadAngle: fa, along } }, [bars[zeroIdx].id]);
      }
    }
    // Regel 3: unbelastet, genau 3 Stäbe, zwei davon kollinear (Prüfreihenfolge 1-2, 2-3, 1-3) → der dritte ist Nullstab
    if (loads.length === 0 && bars.length === 3) {
      let pair = null;
      let third = -1;
      if (collinear(dirs[0].angle, dirs[1].angle)) [pair, third] = [[0, 1], 2];
      else if (collinear(dirs[1].angle, dirs[2].angle)) [pair, third] = [[1, 2], 0];
      else if (collinear(dirs[0].angle, dirs[2].angle)) [pair, third] = [[0, 2], 1];
      if (pair) mark({ node: node.id, rule: 3, bars: [bars[third].id], reason: { pair: [bars[pair[0]].id, bars[pair[1]].id] } }, [bars[third].id]);
    }
  }
  return { hits, nearMisses, zero };
}

// ---------------------------------------------------------------- 3. Lagerreaktionen

function supportReactions(ctx, mismatches, pivotChoice = 'fixed') {
  const { model, nodes, result } = ctx;
  const loads = model.loads.filter((l) => nodes.has(l.node)).map(loadTerm);
  const loadSum = { fx: smoothSum(loads.map((l) => l.fx)), fz: smoothSum(loads.map((l) => l.fz)) };
  const sp = model.supports;
  const fixedIdx = sp.map((s, i) => (s.kind === 'fest' ? i : -1)).filter((i) => i >= 0);
  const rollerIdx = sp.map((s, i) => (s.kind === 'los' ? i : -1)).filter((i) => i >= 0);
  const values = sp.map((s, i) => ({ support: i, node: s.node, rx: null, rz: null }));

  if (sp.length === 2 && fixedIdx.length === 1 && rollerIdx.length === 1) {
    // Fest + Los: ΣM um den Drehpunkt (Desktop: immer das Festlager), dann ΣH und ΣV. Mit pivot 'A' (Kurs „DP: A“)
    // kann der Drehpunkt auch das Loslager sein; dann hat das Festlager zwei Komponenten, und die mit Hebel kommt
    // vorher aus ΣH (bzw. ΣV beim Wandlager).
    const fi = fixedIdx[0];
    const oi = rollerIdx[0];
    let pi = fi;
    if (typeof pivotChoice === 'number' && (pivotChoice === fi || pivotChoice === oi)) pi = pivotChoice;
    else if (typeof pivotChoice === 'string' && pivotChoice !== 'fixed') {
      const idx = supportLetters(model).indexOf(pivotChoice);
      if (idx === fi || idx === oi) pi = idx;
    }
    const qi = pi === fi ? oi : fi;
    const P = nodes.get(sp[pi].node);
    const Q = nodes.get(sp[qi].node);
    const wall = !reactsZ(sp[oi]); // Loslager links/rechts nimmt nur x auf
    const losComp = wall ? 'x' : 'z';
    const R = sp.map(() => ({})); // bekannte Komponenten { x, z } (Planwerte)
    const key = (c) => (c === 'x' ? 'rx' : 'rz');
    const nodeOf = (i) => nodes.get(sp[i].node);
    // Moment einer Einheitskraft in Richtung comp im Knoten N um P (↻ +)
    const unitMoment = (N, comp) => (comp === 'x' ? N.z - P.z : -(N.x - P.x));

    const solveAxis = (axis, support, where) => {
      const c = axis === 'H' ? 'x' : 'z';
      const terms = loads.filter((l) => l[`f${c}`] !== 0).map((l) => ({ kind: 'load', load: l.load, node: l.node, value: l[`f${c}`] }));
      sp.forEach((s, i) => {
        if (i !== support && R[i][c] !== undefined) terms.push({ kind: 'reaction', support: i, node: s.node, comp: c, value: R[i][c] });
      });
      const sum = smoothSum(terms.map((t) => t.value));
      const value = cleanValue(ctx, -sum);
      const ref = refReaction(ctx, support)[key(c)];
      compare(ctx, mismatches, { kind: 'reaction', support, comp: c, plan: value, ref, where });
      R[support][c] = value;
      return { unknown: { support, node: sp[support].node, comp: c }, terms, sum, value, ref };
    };
    const solveMoment = (support, comp) => {
      const terms = [];
      const push = (base, N, fx, fz) => {
        const dx = N.x - P.x;
        const dz = N.z - P.z;
        if (fx !== 0) {
          const moment = dz * fx;
          terms.push({ ...base, comp: 'x', value: fx, force: Math.abs(fx), dir: fx > 0 ? 'right' : 'left', dx, dz, lever: Math.abs(dz), moment, sense: sign(moment) });
        }
        if (fz !== 0) {
          const moment = -dx * fz;
          terms.push({ ...base, comp: 'z', value: fz, force: Math.abs(fz), dir: fz > 0 ? 'up' : 'down', dx, dz, lever: Math.abs(dx), moment, sense: sign(moment) });
        }
      };
      for (const l of loads) push({ kind: 'load', load: l.load, node: l.node }, nodes.get(l.node), l.fx, l.fz);
      // schon bekannte Reaktionen am anderen Lager (die am Drehpunkt haben keinen Hebel)
      sp.forEach((s, i) => {
        if (i === pi) return;
        push({ kind: 'reaction', support: i, node: s.node }, nodeOf(i), R[i].x || 0, R[i].z || 0);
      });
      const known = smoothSum(terms.map((t) => t.moment));
      const N = nodeOf(support);
      const coef = unitMoment(N, comp);
      const distance = comp === 'x' ? N.z - P.z : N.x - P.x;
      const value = cleanValue(ctx, -known / coef);
      const ref = refReaction(ctx, support)[key(comp)];
      compare(ctx, mismatches, { kind: 'reaction', support, comp, plan: value, ref, where: 'moment' });
      R[support][comp] = value;
      return {
        point: { support: pi, node: P.id },
        terms,
        known,
        unknown: { support, node: N.id, comp, lever: Math.abs(distance), coef, sense: sign(coef), distance },
        value,
        ref,
      };
    };

    const out = { method: 'moment', pivot: { support: pi, node: P.id }, other: { support: qi, node: Q.id }, loads, loadSum, order: [] };
    const run = (step) => {
      out.order.push(step[0]);
      if (step[0] === 'M') out.moment = solveMoment(step[1], step[2]);
      else out[step[0] === 'H' ? 'horizontal' : 'vertical'] = solveAxis(step[0], step[1], step[0] === 'H' ? 'horizontal' : 'vertical');
    };
    if (pi === fi) {
      // Desktop: ΣM um das Festlager → Loslager, dann ΣH und ΣV → Festlager
      [['M', oi, losComp], ['H', fi], ['V', fi]].forEach(run);
    } else {
      // Drehpunkt am Loslager: ΣM liefert die Festlager-Komponente quer zum Loslager
      const mComp = wall ? 'x' : 'z';
      const preComp = wall ? 'z' : 'x';
      const preAxis = preComp === 'x' ? 'H' : 'V';
      const losAxis = losComp === 'x' ? 'H' : 'V';
      if (unitMoment(Q, preComp) !== 0) [[preAxis, fi], ['M', fi, mComp], [losAxis, oi]].forEach(run);
      else [['M', fi, mComp], [preAxis, fi], [losAxis, oi]].forEach(run);
    }
    // Kontrolle: ΣM um das andere Lager mit allen Lasten und Reaktionen
    const checkTerms = [];
    for (const l of loads) {
      const n = nodes.get(l.node);
      checkTerms.push((n.z - Q.z) * l.fx - (n.x - Q.x) * l.fz);
    }
    checkTerms.push((P.z - Q.z) * (R[pi].x || 0) - (P.x - Q.x) * (R[pi].z || 0));
    out.check = { point: { support: qi, node: Q.id }, residual: smoothSum(checkTerms) };
    sp.forEach((s, i) => {
      values[i].rx = reactsX(s) ? R[i].x : null;
      values[i].rz = reactsZ(s) ? R[i].z : null;
    });
    out.values = values;
    out.known = new Map(sp.map((s, i) => [i, { rx: R[i].x || 0, rz: R[i].z || 0 }]));
    return out;
  }
  if (sp.length === 2 && fixedIdx.length === 2) {
    // Fest + Fest: r = 4 > 3, Reaktionen erst am Schluss aus dem Knotengleichgewicht („Festlager direkt“)
    return { method: 'fixedDirect', supports: [0, 1], loads, loadSum, values, known: new Map() };
  }
  // Andere Lagerungen: Reaktionen aus dem Gesamtsystem (kein Desktop-Fall)
  const known = new Map();
  result.reactions.forEach((r, i) => {
    values[i].rx = r.rx;
    values[i].rz = r.rz;
    known.set(i, { rx: r.rx || 0, rz: r.rz || 0 });
  });
  return { method: 'global', loads, loadSum, values, known };
}

// ---------------------------------------------------------------- 4. Knotengleichgewicht

// Kursweg eines Knotenschritts (Skript Kap. 5, kurs-fachwerke.md §3.3): ohne Matrix, mit dem spitzen Winkel α zur
// Horizontalen (α = atan(|Δz|/|Δx|), 90° bei senkrechten Stäben) und den Vorzeichen aus der Pfeilrichtung.
// ΣH = 0: Σ Lasten_x + Reaktion_x + Σ sx·cos α·S = 0;  ΣV = 0: Σ Lasten_z + Reaktion_z + Σ sz·sin α·S = 0.
// Unbekannte als Zug; Reihenfolge: erst eine Gleichung mit nur einer Unbekannten, sonst Einsetzen.
function courseStep(ctx, step) {
  const member = (d, known, value, zero) => {
    const dxAbs = Math.abs(d.dx);
    const dzAbs = Math.abs(d.dz);
    const alpha = dxAbs === 0 ? 90 : dzAbs === 0 ? 0 : (Math.atan(dzAbs / dxAbs) * 180) / Math.PI;
    return {
      bar: d.bar, known, value, zero: !!zero,
      dxAbs, dzAbs, alpha,
      cosAlpha: dxAbs / d.L, sinAlpha: dzAbs / d.L,
      sx: sign(d.dx), sz: sign(d.dz), // Vorzeichen der Komponenten (Zug zeigt vom Knoten zum Nachbarn)
    };
  };
  const members = [
    ...step.knownBars.map((k) => member(k, true, k.value, k.zero)),
    ...step.unknown.map((u) => member(u, false, null, false)),
  ];
  const equation = (axis) => {
    const c = axis === 'H' ? 'x' : 'z';
    const terms = [];
    for (const l of step.loads) if (l[`f${c}`] !== 0) terms.push({ kind: 'load', load: l.load, value: l[`f${c}`] });
    if (step.reaction && step.reaction[`r${c}`]) terms.push({ kind: 'reaction', support: step.reaction.support, comp: c, value: step.reaction[`r${c}`] });
    for (const m of members) {
      const s = axis === 'H' ? m.sx : m.sz;
      if (s === 0) continue; // ohne Anteil in dieser Richtung
      if (m.known && m.value === 0) continue; // Nullstab trägt nichts bei
      const trig = axis === 'H' ? m.cosAlpha : m.sinAlpha;
      const factor = (axis === 'H' ? m.alpha === 0 : m.alpha === 90) ? 'one' : axis === 'H' ? 'cos' : 'sin';
      const coef = s * (factor === 'one' ? 1 : trig);
      terms.push({ kind: 'bar', bar: m.bar, known: m.known, sign: s, factor, coef, value: m.known ? m.value * coef : null });
    }
    const constant = smoothSum(terms.filter((t) => t.kind !== 'bar' || t.known).map((t) => t.value));
    const unknowns = terms.filter((t) => t.kind === 'bar' && !t.known).map((t) => ({ bar: t.bar, coef: t.coef }));
    return { axis, terms, constant, unknowns };
  };
  const H = equation('H');
  const V = equation('V');
  const order = [];
  const coefOf = (eq, bar) => (eq.unknowns.find((u) => u.bar === bar) || { coef: 0 }).coef;
  const clean = (v) => cleanValue(ctx, v);
  if (step.kind === 'two') {
    const [b1, b2] = step.unknown.map((u) => u.bar);
    const single = [H, V].filter((eq) => eq.unknowns.length === 1);
    if (single.length) {
      // Eine Gleichung enthält nur eine Unbekannte: direkt lösen, dann in die andere einsetzen
      const first = single[0];
      const second = first === H ? V : H;
      const u = first.unknowns[0];
      const v1 = clean(-first.constant / u.coef);
      order.push({ equation: first.axis, method: 'direct', bar: u.bar, coef: u.coef, constant: first.constant, value: v1 });
      const other = u.bar === b1 ? b2 : b1;
      const cKnown = coefOf(second, u.bar);
      const cOther = coefOf(second, other);
      const constant = smoothSum([second.constant, cKnown * v1]);
      order.push({ equation: second.axis, method: cKnown !== 0 ? 'substitute' : 'direct', bar: other, coef: cOther, constant, value: clean(-constant / cOther), known: cKnown !== 0 ? [{ bar: u.bar, coef: cKnown, value: v1 }] : [] });
    } else {
      // Beide Gleichungen mit beiden Unbekannten: ΣH nach S1 auflösen, in ΣV einsetzen, zurück einsetzen
      const a = coefOf(H, b1);
      const b = coefOf(H, b2);
      const offset = -H.constant / a;
      const factor = -b / a;
      order.push({ equation: 'H', method: 'express', bar: b1, in: b2, offset, factor }); // S1 = offset + factor·S2
      const d = coefOf(V, b1);
      const e = coefOf(V, b2);
      const coef = d * factor + e;
      const constant = smoothSum([V.constant, d * offset]);
      const v2 = clean(-constant / coef);
      order.push({ equation: 'V', method: 'insert', bar: b2, expressed: b1, coef, constant, value: v2 });
      order.push({ method: 'back', bar: b1, value: clean(offset + factor * v2) });
    }
  } else if (step.kind === 'one') {
    const bar = step.unknown[0].bar;
    const ch = coefOf(H, bar);
    const cv = coefOf(V, bar);
    const first = Math.abs(ch) >= Math.abs(cv) ? H : V;
    const second = first === H ? V : H;
    const c1 = first === H ? ch : cv;
    const c2 = first === H ? cv : ch;
    const value = clean(-first.constant / c1);
    order.push({ equation: first.axis, method: 'direct', bar, coef: c1, constant: first.constant, value });
    const residual = smoothSum([second.constant, c2 * value]);
    order.push({ equation: second.axis, method: 'check', bar, coef: c2, constant: second.constant, residual: Math.abs(residual) <= ctx.tol ? 0 : residual });
  } else if (step.kind === 'fixed') {
    // Festlager direkt: R_x = −ΣH der bekannten Kräfte, R_z = −ΣV
    order.push({ equation: 'H', method: 'direct', reaction: 'x', support: step.support, constant: H.constant, value: step.reactionResult.rx });
    order.push({ equation: 'V', method: 'direct', reaction: 'z', support: step.support, constant: V.constant, value: step.reactionResult.rz });
  } else {
    for (const eq of [H, V]) order.push({ equation: eq.axis, method: 'check', residual: Math.abs(eq.constant) <= ctx.tol ? 0 : eq.constant });
  }
  return { members, equations: [H, V], order };
}

// Ein Knotenschritt: bekannte Kräfte, Unbekannte (1 oder 2 Stäbe) oder Lagerreaktion („Festlager direkt“).
// valueOf(barId) → bekannter Wert oder undefined; reactionOf(nodeId) → { support, rx, rz } oder null.
// unknownIds: Stäbe, die gesucht sind (0, 1 oder 2). solveReaction: Lagerreaktion als Unbekannte (Festlager direkt).
function nodeEquation(ctx, nodeId, unknownIds, valueOf, reactionOf, { solveReaction = false, zeroBars = null } = {}) {
  const bars = ctx.barsAt.get(nodeId);
  const loads = ctx.loadsAt.get(nodeId).map(loadTerm);
  const unknownSet = new Set(unknownIds);
  const knownBars = [];
  for (const bar of bars) {
    if (unknownSet.has(bar.id)) continue;
    const d = barDirection(ctx, bar, nodeId);
    const value = valueOf(bar.id);
    knownBars.push({ ...d, value, fx: value * d.cos, fz: value * d.sin, zero: !!(zeroBars && zeroBars.has(bar.id)) });
  }
  const support = ctx.supportAt.has(nodeId) ? ctx.supportAt.get(nodeId) : null;
  const reaction = solveReaction ? null : reactionOf(nodeId);
  const fxParts = [...loads.map((l) => l.fx), ...knownBars.map((b) => b.fx)];
  const fzParts = [...loads.map((l) => l.fz), ...knownBars.map((b) => b.fz)];
  if (reaction) {
    fxParts.push(reaction.rx || 0);
    fzParts.push(reaction.rz || 0);
  }
  const sum = { fx: smoothSum(fxParts), fz: smoothSum(fzParts) };
  const unknown = bars.filter((bar) => unknownSet.has(bar.id)).map((bar) => barDirection(ctx, bar, nodeId));
  const step = {
    node: nodeId,
    kind: solveReaction ? 'fixed' : unknown.length === 2 ? 'two' : unknown.length === 1 ? 'one' : 'balance',
    bars: bars.map((b) => b.id),
    support,
    loads,
    reaction,
    knownBars,
    unknown,
    sum,
    results: [],
  };
  if (solveReaction) {
    // Festlager direkt: R = −ΣF (Desktop setzt ΣF vorher komponentenweise auf 0, wenn es im Rauschen liegt)
    const rx = cleanValue(ctx, -sum.fx);
    const rz = cleanValue(ctx, -sum.fz);
    step.reactionResult = { support, node: nodeId, rx: rx === 0 ? 0 : rx, rz: rz === 0 ? 0 : rz };
    step.course = courseStep(ctx, step);
    return step;
  }
  if (unknown.length === 2) {
    const [u1, u2] = unknown;
    const A = [[u1.cos, u2.cos], [u1.sin, u2.sin]];
    const b = [-sum.fx, -sum.fz];
    const det = A[0][0] * A[1][1] - A[0][1] * A[1][0];
    step.system = { A, b, det };
    if (!(Math.abs(det) > SINGULAR_DET)) {
      step.error = { code: 'planSingular', params: nameParams(ctx.model, { nodeId, barIds: [u1.bar, u2.bar], roman: ctx.roman }) };
      return step;
    }
    // Cramer wie Desktop: S1 = (b0·a3 − a1·b1)/det, S2 = (a0·b1 − b0·a2)/det
    const n1 = smoothDiff(b[0] * A[1][1], A[0][1] * b[1]);
    const n2 = smoothDiff(A[0][0] * b[1], b[0] * A[1][0]);
    step.system.numerators = [n1, n2];
    step.results = [
      { bar: u1.bar, value: cleanValue(ctx, n1 / det) },
      { bar: u2.bar, value: cleanValue(ctx, n2 / det) },
    ];
  } else if (unknown.length === 1) {
    const [u] = unknown;
    // Projektion auf die Stabachse: S = −(ΣFx·cos α + ΣFz·sin α)
    const numerator = smoothDiff(-sum.fx * u.cos, sum.fz * u.sin);
    const value = cleanValue(ctx, numerator);
    // Querkontrolle: Restkraft ΣF + S·e muss verschwinden; quer zum Stab: −ΣFx·sin α + ΣFz·cos α
    const residual = { fx: smoothSum([sum.fx, value * u.cos]), fz: smoothSum([sum.fz, value * u.sin]) };
    const cross = smoothDiff(sum.fz * u.cos, sum.fx * u.sin);
    step.projection = { numerator, value, residual, cross };
    if (!(Math.abs(residual.fx) <= ctx.tol && Math.abs(residual.fz) <= ctx.tol)) {
      step.error = { code: 'planNotParallel', params: nameParams(ctx.model, { nodeId, barIds: [u.bar], roman: ctx.roman }) };
      return step;
    }
    step.results = [{ bar: u.bar, value }];
  } else {
    // Alles bekannt: Kontrolle des Knotengleichgewichts
    step.balance = { fx: sum.fx, fz: sum.fz, ok: Math.abs(sum.fx) <= ctx.tol && Math.abs(sum.fz) <= ctx.tol };
  }
  step.course = courseStep(ctx, step);
  return step;
}

// Werte des Kurswegs gegen den Kern prüfen (gleiche Toleranz wie alle Planerwerte)
function compareCourse(ctx, mismatches, step) {
  for (const o of step.course.order) {
    if (o.bar !== undefined && o.value !== undefined) compare(ctx, mismatches, { kind: 'bar', bar: o.bar, plan: o.value, ref: refBar(ctx, o.bar), where: 'course', node: step.node });
    if (o.method === 'check' && Math.abs(o.residual) > ctx.tol) mismatches.push({ kind: 'balance', node: step.node, plan: o.residual, ref: 0, diff: Math.abs(o.residual), where: 'course' });
  }
}

// ---------------------------------------------------------------- Planer

// options.nullCheck: Nullstab-Vorprüfung (Desktop-Option, Standard an); options.roman: Knotennamen in Meldungen römisch;
// options.pivot: Drehpunkt für ΣM bei Fest + Los – 'fixed' (Desktop, Festlager), ein Lagerbuchstabe ('A' = Kurs
// „DP: A“) oder ein model.supports-Index;
// options.order: 'course' (Standard, Skript: fortlaufend von Lager A aus, immer der nächste Knoten mit höchstens zwei
// unbekannten Stabkräften, zuerst solche mit zwei – wie nodeSequence in cremona.js) oder 'desktop' (Durchläufe der
// Desktop-App mit Aktivitätsregel und Festlager-Sperre; bleibt sie stehen, geht es mit dem Kursweg weiter).
export function planSolution(model, result, { nullCheck = true, roman = false, pivot = 'fixed', order = 'course' } = {}) {
  const det = determinacy(model, result);
  const plan = {
    ok: !!(result && result.ok),
    status: 'unsolved', // 'complete' | 'stuck' | 'unsolved' (globale Lösung fehlt)
    complete: false,
    order: order === 'desktop' ? 'desktop' : 'course',
    determinacy: det,
    zeroBars: { enabled: !!nullCheck, hits: [], nearMisses: [] },
    reactions: null,
    steps: [],
    skipped: [],
    passes: 0,
    stuck: null,
    bars: [],
    mismatches: [],
    notes: [],
    tol: 0,
    forceScale: 0,
  };
  if (!plan.ok) return plan;

  const ctx = planContext(model, result, { roman });
  plan.tol = ctx.tol;
  plan.forceScale = ctx.forceScale;
  const mismatches = plan.mismatches;

  // Bekannte Stabkräfte: Stab-ID → { value, how, step, rule }
  const known = new Map();
  const zeroBars = new Set();
  if (nullCheck) {
    const { hits, nearMisses } = zeroBarCheck(ctx);
    plan.zeroBars.hits = hits;
    plan.zeroBars.nearMisses = nearMisses;
    hits.forEach((hit, i) => {
      for (const id of hit.bars) {
        if (known.has(id)) continue;
        known.set(id, { value: 0, how: 'zero', rule: hit.rule, hit: i, node: hit.node });
        zeroBars.add(id);
        compare(ctx, mismatches, { kind: 'bar', bar: id, plan: 0, ref: refBar(ctx, id), where: 'zeroRule' });
      }
    });
  }

  const reactions = supportReactions(ctx, mismatches, pivot);
  const react = reactions.known; // Lager-Index → { rx, rz } (Planwerte)
  delete reactions.known;
  plan.reactions = reactions;

  const valueOf = (id) => (known.has(id) ? known.get(id).value : undefined);
  const reactionOf = (nodeId) => {
    if (!ctx.supportAt.has(nodeId)) return null;
    const i = ctx.supportAt.get(nodeId);
    const r = react.get(i);
    if (!r) return null;
    const s = model.supports[i];
    return { support: i, rx: reactsX(s) ? r.rx : null, rz: reactsZ(s) ? r.rz : null };
  };
  const unknownAt = (nodeId) => ctx.barsAt.get(nodeId).filter((bar) => !known.has(bar.id)).map((bar) => bar.id);
  const hasReaction = (nodeId) => {
    if (!ctx.supportAt.has(nodeId)) return false;
    const r = react.get(ctx.supportAt.get(nodeId));
    return !!r && (Math.abs(r.rx || 0) > ctx.tol || Math.abs(r.rz || 0) > ctx.tol);
  };
  // Festlager-Sperre: Festlager ohne (vorhandene) Reaktion wird erst am Schluss direkt berechnet. Ist die direkt
  // berechnete Reaktion 0, rechnet die Desktop-App sie nochmals; der Plan zeigt den Schritt nur einmal.
  const fixedDone = new Set();
  const fixedBlocked = (nodeId) => ctx.supportAt.has(nodeId) && model.supports[ctx.supportAt.get(nodeId)].kind === 'fest' && !hasReaction(nodeId) && !fixedDone.has(nodeId);
  const computed = new Set(); // in der Iteration berechnete Stäbe (Nullstäbe der Vorprüfung zählen nicht)
  const trigger = (nodeId) => {
    if (ctx.loadsAt.get(nodeId).length > 0) return 'load';
    if (hasReaction(nodeId)) return 'reaction';
    if (ctx.barsAt.get(nodeId).some((bar) => computed.has(bar.id))) return 'bars';
    return null;
  };
  // Fix L1: unbelasteter Knoten ohne Lager mit genau 2 nicht kollinearen unbekannten Stäben
  const unloadedTwo = (nodeId) => {
    if (ctx.supportAt.has(nodeId) || ctx.loadsAt.get(nodeId).length > 0) return false;
    const u = ctx.barsAt.get(nodeId).filter((bar) => !known.has(bar.id));
    if (u.length !== 2) return false;
    const a = barDirection(ctx, u[0], nodeId);
    const b = barDirection(ctx, u[1], nodeId);
    return Math.abs(a.cos * b.sin - a.sin * b.cos) > UNLOADED_SIN;
  };
  const skippedSeen = new Set();
  const skip = (pass, nodeId, error) => {
    const key = `${nodeId}:${error.code}`;
    if (skippedSeen.has(key)) return;
    skippedSeen.add(key);
    plan.skipped.push({ pass, node: nodeId, ...error });
  };

  const recordStep = (step, pass, why) => {
    step.pass = pass;
    step.trigger = why;
    const index = plan.steps.length;
    for (const res of step.results) {
      res.ref = refBar(ctx, res.bar);
      res.diff = compare(ctx, mismatches, { kind: 'bar', bar: res.bar, plan: res.value, ref: res.ref, where: 'node', node: step.node });
      known.set(res.bar, { value: res.value, how: step.kind, step: index, node: step.node });
      computed.add(res.bar);
    }
    if (step.reactionResult) {
      const rr = step.reactionResult;
      const ref = refReaction(ctx, rr.support);
      rr.ref = { rx: ref.rx, rz: ref.rz };
      compare(ctx, mismatches, { kind: 'reaction', support: rr.support, comp: 'x', plan: rr.rx, ref: ref.rx, where: 'fixed', node: step.node });
      compare(ctx, mismatches, { kind: 'reaction', support: rr.support, comp: 'z', plan: rr.rz, ref: ref.rz, where: 'fixed', node: step.node });
      react.set(rr.support, { rx: rr.rx, rz: rr.rz });
      fixedDone.add(step.node);
      reactions.values[rr.support].rx = rr.rx;
      reactions.values[rr.support].rz = rr.rz;
    }
    compareCourse(ctx, mismatches, step);
    plan.steps.push(step);
  };

  // BerechneKnoten (window 1561-1596): Sperre, Unbekannte neu zählen, Festlager direkt, EinStab, ZweiStab
  const computeNode = (nodeId, pass, withBlock, why) => {
    if (withBlock && fixedBlocked(nodeId)) return false;
    const u = unknownAt(nodeId);
    if (u.length > 2) return false;
    if (u.length === 0) {
      if (!fixedBlocked(nodeId)) return false;
      recordStep(nodeEquation(ctx, nodeId, [], valueOf, reactionOf, { solveReaction: true, zeroBars }), pass, 'final');
      return true;
    }
    const step = nodeEquation(ctx, nodeId, u, valueOf, reactionOf, { zeroBars });
    if (step.error) {
      skip(pass, nodeId, step.error);
      return false;
    }
    recordStep(step, pass, why);
    return true;
  };
  const openCount = () => model.bars.reduce((n, bar) => n + (known.has(bar.id) ? 0 : 1), 0);
  const finishFixed = (pass) => {
    for (const node of model.nodes) if (fixedBlocked(node.id)) computeNode(node.id, pass, false, 'final');
  };

  // Lösbar im Sinn des Skripts: Lagerkräfte bekannt (bei Fest + Fest erst am Schluss), höchstens zwei unbekannte
  // Stabkräfte, zwei davon nicht auf einer Geraden. Rang 0 = zwei Unbekannte, 1 = eine; null = nicht lösbar.
  const reactionUnknown = (nodeId) => ctx.supportAt.has(nodeId) && !react.has(ctx.supportAt.get(nodeId));
  const failed = new Set();
  const solvableRank = (nodeId) => {
    if (reactionUnknown(nodeId) || failed.has(nodeId)) return null;
    const u = ctx.barsAt.get(nodeId).filter((bar) => !known.has(bar.id));
    if (u.length === 0 || u.length > 2) return null;
    if (u.length === 1) return 1;
    const a = barDirection(ctx, u[0], nodeId);
    const b = barDirection(ctx, u[1], nodeId);
    return Math.abs(a.cos * b.sin - a.sin * b.cos) > UNLOADED_SIN ? 0 : null;
  };
  // Nächster Knoten wie nodeSequence (cremona.js): zuerst zwei Unbekannte, sonst eine, je in Knotenreihenfolge
  const nextNode = () => {
    let pick = null;
    let rank = 2;
    for (const node of model.nodes) {
      const r = solvableRank(node.id);
      if (r === null || r >= rank) continue;
      pick = node.id;
      rank = r;
      if (r === 0) break;
    }
    return pick;
  };
  const aIndex = supportLetters(model).indexOf('A');
  const aNode = aIndex >= 0 ? model.supports[aIndex].node : null;

  let pass = 0;
  if (plan.order === 'course') {
    // Kursweg: beim Lager A beginnen, dann immer der nächste lösbare Knoten; Festlager bei Fest + Fest am Schluss
    let first = true;
    for (let guard = 0; guard < 4 * model.nodes.length + 4; guard++) {
      const id = first && aNode !== null && solvableRank(aNode) !== null ? aNode : nextNode();
      if (id === null) break;
      pass++;
      const why = first && id === aNode ? 'start' : 'next';
      first = false;
      if (!computeNode(id, pass, false, why)) failed.add(id);
    }
    for (const node of model.nodes) {
      if (reactionUnknown(node.id) && unknownAt(node.id).length === 0) {
        recordStep(nodeEquation(ctx, node.id, [], valueOf, reactionOf, { solveReaction: true, zeroBars }), ++pass, 'final');
      }
    }
  } else {
    // Desktop-Durchläufe; steht die Desktop-App still, obwohl ein Knoten lösbar ist (Aktivitätsregel, Festlager mit
    // Reaktion 0), geht es mit dem nächsten lösbaren Knoten weiter (trigger 'fallback')
    const maxPasses = Math.max(10, 2 * model.bars.length) + model.nodes.length;
    while (openCount() > 0 && pass < maxPasses) {
      pass++;
      const two = [];
      const one = [];
      for (const node of model.nodes) {
        let why = trigger(node.id);
        if (!why) {
          if (!unloadedTwo(node.id)) continue;
          why = 'unloadedTwo';
        }
        const n = unknownAt(node.id).length;
        if (n === 2) two.push([node.id, why]);
        else if (n === 1) one.push([node.id, why]);
      }
      let changed = false;
      for (const [id, why] of two) if (computeNode(id, pass, true, why)) changed = true;
      for (const [id, why] of one) if (computeNode(id, pass, true, why)) changed = true;
      if (!changed && openCount() > 0) {
        const id = nextNode();
        if (id === null) break;
        if (computeNode(id, pass, false, 'fallback')) changed = true;
        else failed.add(id);
      }
      if (openCount() === 0) finishFixed(pass);
    }
    if (openCount() === 0) finishFixed(pass);
  }
  // Beweglich, aber unbelastet (Kurs B10/B11): Die freie Gleichung („ΣH: 0 = 0, B_x = 0“) soll im Lösungsweg stehen.
  // Kam ein beweglicher Knoten nicht dran (seine Stäbe wurden an Nachbarknoten bestimmt), dort eine Kontrolle anfügen.
  if (det.verdict === 'mechanismUnloaded' && openCount() === 0) {
    for (const id of det.freeNodes) {
      if (!ctx.nodes.has(id) || plan.steps.some((st) => st.node === id) || reactionUnknown(id)) continue;
      const step = nodeEquation(ctx, id, [], valueOf, reactionOf, { zeroBars });
      recordStep(step, ++pass, 'free');
    }
  }
  plan.passes = pass;

  // Offen geblieben? Dann hat kein Knoten mehr höchstens zwei Unbekannte (Lagerkräfte bei Fest + Fest mitgezählt)
  const open = model.bars.filter((bar) => !known.has(bar.id)).map((bar) => bar.id);
  const missingReactions = model.supports.map((s, i) => i).filter((i) => !react.has(i));
  if (open.length || missingReactions.length) {
    const nodes = [];
    for (const node of model.nodes) {
      const u = unknownAt(node.id);
      const ru = reactionUnknown(node.id);
      if (!u.length && !ru) continue;
      let reason;
      if (ru) reason = 'blocked';
      else if (u.length > 2) reason = 'tooMany';
      else if (u.length === 2 && solvableRank(node.id) === null && !failed.has(node.id)) reason = 'singular';
      else reason = 'notParallel';
      nodes.push({ node: node.id, unknown: u, reason });
    }
    plan.stuck = { openBars: open, missingReactions, nodes };
    plan.status = 'stuck';
    // Meldung nach Grund: kein einfaches Fachwerk | zwei Festlager | kollineare Unbekannte
    const code = nodes.some((n) => n.reason === 'blocked') ? 'planStuckFixed' : nodes.every((n) => n.reason === 'tooMany') ? 'planStuck' : 'planStuckSingular';
    const nodeIds = nodes.filter((n) => (code === 'planStuckSingular' ? n.reason !== 'tooMany' : code === 'planStuckFixed' ? n.reason === 'blocked' : true)).map((n) => n.node);
    plan.notes.push({ code, params: nameParams(model, { barIds: open, nodeIds, count: open.length, roman }) });
  } else {
    plan.status = 'complete';
    plan.complete = true;
  }

  plan.bars = model.bars.map((bar, i) => {
    const k = known.get(bar.id);
    return {
      bar: bar.id,
      value: k ? k.value : null,
      ref: result.N[i],
      how: k ? k.how : null, // 'zero' | 'two' | 'one' | null (offen)
      step: k && k.step !== undefined ? k.step : null,
      rule: k && k.rule ? k.rule : null,
      node: k ? k.node : null,
    };
  });
  // Übersprungene Knoten nur melden, wenn der Weg nicht aufgeht (sonst kommen sie später dran)
  if (!plan.complete) for (const sk of plan.skipped) plan.notes.push({ code: sk.code, params: sk.params });
  if (mismatches.length) plan.notes.push({ code: 'planMismatch', params: { count: mismatches.length } });
  return plan;
}

// ---------------------------------------------------------------- Knotenschritt für einen frei gewählten Knoten

// Für Krafteck und „Warum?“: Gleichgewicht am Knoten nodeId, alle übrigen Stabkräfte und alle Reaktionen aus der
// globalen Lösung als bekannt. options.unknown: Stab-IDs (0 bis 2) am Knoten, die gesucht sind; sonst die
// Unbekannten aus dem Planer-Schritt an diesem Knoten, sonst das am besten bestimmte Stabpaar.
// Liefert denselben Aufbau wie ein Planer-Schritt, dazu mismatches; ungültig → { ok: false, error }.
export function nodeStep(model, result, nodeId, { unknown, plan, nullCheck = true, roman = false } = {}) {
  if (!result || !result.ok) return { ok: false, error: { code: 'planNoResult', params: {} } };
  const ctx = planContext(model, result, { roman });
  if (!ctx.nodes.has(nodeId)) return { ok: false, error: { code: 'planNoNode', params: nameParams(model, { nodeId }) } };
  const bars = ctx.barsAt.get(nodeId);
  let ids;
  if (Array.isArray(unknown)) {
    ids = unknown.filter((id) => bars.some((bar) => bar.id === id));
    if (ids.length !== unknown.length || new Set(ids).size !== ids.length) return { ok: false, error: { code: 'planNodeBars', params: nameParams(model, { nodeId, barIds: unknown, roman }) } };
    if (ids.length > 2) return { ok: false, error: { code: 'planTooMany', params: nameParams(model, { nodeId, barIds: ids, count: ids.length, roman }) } };
  } else {
    const p = plan || planSolution(model, result, { nullCheck });
    const own = p.steps.find((st) => st.node === nodeId && (st.kind === 'two' || st.kind === 'one'));
    if (own) ids = own.unknown.map((u) => u.bar);
    else ids = bestPair(ctx, nodeId);
  }
  const valueOf = (id) => result.N[ctx.barIndex.get(id)];
  const reactionOf = (id) => {
    if (!ctx.supportAt.has(id)) return null;
    const i = ctx.supportAt.get(id);
    const r = result.reactions[i];
    return { support: i, rx: r.rx, rz: r.rz };
  };
  const step = nodeEquation(ctx, nodeId, ids, valueOf, reactionOf);
  const mismatches = [];
  for (const res of step.results) {
    res.ref = refBar(ctx, res.bar);
    res.diff = compare(ctx, mismatches, { kind: 'bar', bar: res.bar, plan: res.value, ref: res.ref, where: 'node', node: nodeId });
  }
  if (step.balance && !step.balance.ok) mismatches.push({ kind: 'balance', node: nodeId, plan: Math.hypot(step.balance.fx, step.balance.fz), ref: 0, diff: Math.hypot(step.balance.fx, step.balance.fz) });
  if (step.error) return { ok: false, error: step.error, step };
  if (!step.balance) compareCourse(ctx, mismatches, step);
  return { ok: true, ...step, mismatches, tol: ctx.tol };
}

// Stabpaar am Knoten mit der grössten |det| (bei Gleichstand das erste in Listenreihenfolge); ein Stab → dieser
function bestPair(ctx, nodeId) {
  const bars = ctx.barsAt.get(nodeId);
  if (bars.length <= 1) return bars.map((b) => b.id);
  const dirs = bars.map((bar) => barDirection(ctx, bar, nodeId));
  let best = null;
  let bestDet = -1;
  for (let i = 0; i < dirs.length; i++) {
    for (let j = i + 1; j < dirs.length; j++) {
      const d = Math.abs(dirs[i].cos * dirs[j].sin - dirs[i].sin * dirs[j].cos);
      if (d > bestDet + 1e-12) {
        bestDet = d;
        best = [dirs[i].bar, dirs[j].bar];
      }
    }
  }
  return best;
}
