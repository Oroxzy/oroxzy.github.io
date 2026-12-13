// Tests: Krafteck je Knoten, Knotenschritte, Cremonaplan (cremona.js) und deren Zeichnungen (force-figure.js).
import { solveTruss } from './truss-core.js';
import { clone } from './model.js';
import { EXAMPLES } from './examples.js';
import { forcePolygon, cremonaPlan, nodeSequence, checkPlanar, polygonVariants, orderVariants } from './cremona.js';
import { drawForcePolygon, drawCremona, drawPolygonThumb, niceScale, NICE_STEPS, PX_PER_CM } from './force-figure.js';
import { COLORS, barColor, barColorDark, BAR_MODE_LOAD } from './colors.js';
import { MESSAGES, messageText } from './messages.js';
import { setLanguage } from './i18n.js';
import { makeModel, randomTruss } from './tests-core.js';
import { fontScaleOf, textGrow, sketchMaxHeight, SKETCH_STYLES } from './sketch-style.js';

const mod360 = (a) => ((a % 360) + 360) % 360;
const near = (p, q, tol) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= tol;
const keys = (data) => data.vectors.map((v) => v.key).join(' ');

// Hat der Knoten überhaupt eine Kraft ≠ 0 (Stab, Last, Reaktion)?
function nodeHasForce(model, result, nodeId) {
  if (model.bars.some((b, i) => (b.a === nodeId || b.b === nodeId) && result.N[i] !== 0)) return true;
  if (model.loads.some((l) => l.node === nodeId && l.F !== 0)) return true;
  return result.reactions.some((r) => r.node === nodeId && ((r.rx || 0) !== 0 || (r.rz || 0) !== 0));
}

// Prüft ein Krafteck; liefert eine Liste von Fehlern (leer = gut)
function polygonProblems(model, result, data, clockwise = true) {
  const problems = [];
  const tol = 1e-9 * data.forceScale;
  if (!(data.closure.abs <= tol)) problems.push(`Rest ${data.closure.abs.toExponential(1)}`);
  if (!data.closed) problems.push('nicht geschlossen');
  data.vectors.forEach((v, i) => {
    if (!near(v.to, [v.from[0] + v.fx, v.from[1] + v.fz], tol)) problems.push(`${v.key}: Ecke falsch`);
    if (i && !near(v.from, data.vectors[i - 1].to, tol)) problems.push(`${v.key}: Kette unterbrochen`);
    if (v.kind !== 'bar') return;
    const index = model.bars.findIndex((b) => b.id === v.id);
    const N = result.N[index];
    const expected = N > 0 ? 'tension' : N < 0 ? 'compression' : 'zero';
    if (v.state !== expected) problems.push(`${v.key}: ${v.state} statt ${expected}`);
    // Zug zeigt am Knoten vom Knoten weg (Richtung zum anderen Stabende), Druck zum Knoten hin
    const away = v.fx * v.ux + v.fz * v.uz;
    if ((N > 0 && !(away > 0)) || (N < 0 && !(away < 0))) problems.push(`${v.key}: Richtung passt nicht zu Zug/Druck`);
    if (Math.abs(Math.abs(away) - Math.abs(N)) > tol) problems.push(`${v.key}: Betrag`);
  });
  // äussere Kräfte zuerst (ohne Knotenschritt), Stäbe im Umlaufsinn genau einmal rundherum
  if (!data.step) {
    const lastExt = data.vectors.map((v) => v.kind !== 'bar').lastIndexOf(true);
    const firstBar = data.vectors.findIndex((v) => v.kind === 'bar');
    if (firstBar >= 0 && lastExt > firstBar) problems.push('äussere Kräfte nicht zuerst');
  }
  const bars = data.vectors.filter((v) => v.kind === 'bar');
  if (bars.length > 1) {
    let turn = 0;
    for (let i = 0; i < bars.length; i++) {
      const p = bars[i].pos;
      const q = bars[(i + 1) % bars.length].pos;
      turn += clockwise ? mod360(p - q) : mod360(q - p);
    }
    if (Math.abs(turn - 360) > 1e-6) problems.push(`Stäbe nicht im Umlaufsinn (${turn.toFixed(1)}°)`);
  }
  return problems;
}

function polygonGroup() {
  const checks = [];
  for (const ex of EXAMPLES) {
    const model = ex.model;
    const result = solveTruss(model);
    if (!result.ok) {
      const codes = model.nodes.map((n) => forcePolygon(model, result, n.id)).map((d) => (d.ok ? 'ok' : d.error.code));
      checks.push({ ok: codes.every((c) => c === 'polygonNotSolved'), text: `${ex.title}: nicht lösbar (${result.status}) → polygonNotSolved` });
      continue;
    }
    const fresh = clone(model);
    const freshResult = solveTruss(fresh);
    const problems = [];
    let count = 0;
    let none = 0;
    let deterministic = true;
    let ccwOk = true;
    for (const node of model.nodes) {
      const data = forcePolygon(model, result, node.id);
      if (!nodeHasForce(model, result, node.id)) {
        if (data.ok || data.error.code !== 'polygonNoForces') problems.push(`Knoten ${node.id}: Fehler polygonNoForces erwartet`);
        none++;
        continue;
      }
      if (!data.ok) {
        problems.push(`Knoten ${node.id}: ${data.error.code}`);
        continue;
      }
      count++;
      problems.push(...polygonProblems(model, result, data).map((t) => `Knoten ${node.id}: ${t}`));
      const again = forcePolygon(fresh, freshResult, node.id);
      if (keys(again) !== keys(data)) deterministic = false;
      const ccw = forcePolygon(model, result, node.id, { clockwise: false });
      if (!ccw.ok || polygonProblems(model, result, ccw, false).length) ccwOk = false;
    }
    checks.push({ ok: problems.length === 0, text: `${ex.title}: ${count} Kraftecke schliessen (Rest ≤ 1e-9·Massstab), Zug/Druck wie result, Stäbe im Uhrzeigersinn${none ? `, ${none} Knoten ohne Kräfte gemeldet` : ''}${problems.length ? ` – ${problems.slice(0, 3).join('; ')}` : ''}` });
    checks.push({ ok: deterministic, text: `${ex.title}: Reihenfolge deterministisch (neu gerechnetes Modell gibt dieselbe Folge)` });
    checks.push({ ok: ccwOk, text: `${ex.title}: Kraftecke auch im Gegenuhrzeigersinn geschlossen und richtig umlaufend` });
  }

  // Reihenfolge wie im Skript (Trapezfachwerk, S. 5.12): Knoten 1 = Lager A: A, D1, U1; Knoten 2: D1, F1, dann O1, D2
  const trapez = EXAMPLES.find((e) => e.id === 'trapez').model;
  const r = solveTruss(trapez);
  const nodeA = forcePolygon(trapez, r, 1);
  checks.push({ ok: keys(nodeA) === 'R:0z A:0 A:1', text: `Trapez, Lager A: Krafteck in der Reihenfolge A_z, D1, U1 (${keys(nodeA)})` });
  const step = forcePolygon(trapez, r, 0, { unknown: [6, 7] });
  checks.push({ ok: keys(step) === 'A:0 L:0 A:6 A:7', text: `Trapez Knoten 2 (Knotenschritt): D1, F1 bekannt, O1, D2 gesucht (${keys(step)})` });
  checks.push({ ok: step.step && step.step.known.join() === 'A:0,L:0' && step.step.unknown.join() === 'A:6,A:7', text: 'Knotenschritt nennt bekannte und gesuchte Kräfte' });
  const viaKnown = forcePolygon(trapez, r, 0, { known: [0] });
  checks.push({ ok: keys(viaKnown) === keys(step), text: 'Option known (bekannte Stäbe) gibt dieselbe Reihenfolge wie unknown' });
  const started = forcePolygon(trapez, r, 0, { start: 'A:6' });
  checks.push({ ok: started.ok && started.vectors[0].key === 'A:6' && polygonProblems(trapez, r, started).filter((t) => !/zuerst/.test(t)).length === 0, text: 'Option start beginnt beim gewählten Stab, Krafteck bleibt geschlossen' });
  checks.push({ ok: nodeA.vectors[0].side === 'push' && nodeA.vectors[0].kind === 'reaction', text: 'Reaktion am Lager A drückt von unten (Position aussen)' });

  // Fehlerfälle
  const bad = forcePolygon(trapez, { ok: false, N: [], reactions: [] }, 0);
  checks.push({ ok: !bad.ok && bad.error.code === 'polygonNotSolved', text: 'nicht gelöstes Fachwerk → polygonNotSolved' });
  const missing = forcePolygon(trapez, r, 999);
  checks.push({ ok: !missing.ok && missing.error.code === 'polygonNoNode', text: 'unbekannter Knoten → polygonNoNode' });
  const zeroModel = makeModel({ nodes: [[0, 0], [4, 0], [2, 2], [6, 2]], bars: [[0, 1], [1, 2], [2, 0], [1, 3], [2, 3]], supports: [[0, 'fest', 'unten'], [1, 'los', 'unten']], loads: [[2, 10, 270]] });
  const zr = solveTruss(zeroModel);
  const zp = forcePolygon(zeroModel, zr, 3);
  checks.push({ ok: zr.ok && !zp.ok && zp.error.code === 'polygonNoForces' && zp.error.params.node === '4', text: 'Knoten nur mit Nullstäben → polygonNoForces mit Knotenname' });
  const withZero = forcePolygon(zeroModel, zr, 2);
  checks.push({ ok: withZero.ok && withZero.zeroBars.length === 1 && withZero.vectors.some((v) => v.state === 'zero' && v.F === 0), text: 'Nullstab erscheint im Krafteck mit Länge 0 und wird gemeldet' });
  return { title: `Krafteck je Knoten (${EXAMPLES.length} Beispiele)`, checks };
}

function stepGroup() {
  const checks = [];
  for (const ex of EXAMPLES) {
    const model = ex.model;
    const result = solveTruss(model);
    if (!result.ok) continue;
    const seq = nodeSequence(model);
    const problems = [];
    const seen = new Set();
    for (const st of seq.steps) {
      if (st.unknown.some((id) => seen.has(id))) problems.push(`Knoten ${st.node}: Stab doppelt gesucht`);
      if (st.known.some((id) => !seen.has(id))) problems.push(`Knoten ${st.node}: bekannter Stab war noch nicht bestimmt`);
      st.unknown.forEach((id) => seen.add(id));
      const data = forcePolygon(model, result, st.node, { unknown: st.unknown });
      if (!data.ok) {
        // Knoten mit lauter Nullstäben (ohne Last): kein Krafteck, aber erlaubt
        if (data.error.code !== 'polygonNoForces') problems.push(`Knoten ${st.node}: ${data.error.code}`);
        continue;
      }
      const tol = 1e-9 * data.forceScale;
      const n = data.vectors.length;
      const unknownAtEnd = data.vectors.slice(n - st.unknown.length).every((v) => !v.known) && data.vectors.slice(0, n - st.unknown.length).every((v) => v.known);
      if (!unknownAtEnd) problems.push(`Knoten ${st.node}: Gesuchte nicht am Schluss`);
      const c = data.step.construct;
      if (!c || !c.possible || !(c.miss <= tol)) problems.push(`Knoten ${st.node}: Konstruktion trifft die Ecke nicht`);
      problems.push(...polygonProblems(model, result, { ...data, step: data.step }).map((t) => `Knoten ${st.node}: ${t}`));
    }
    checks.push({ ok: seq.complete && problems.length === 0, text: `${ex.title}: ${seq.steps.length} Knotenschritte mit höchstens 2 Unbekannten, Schnittpunkt der Richtungen = Ecke des Kraftecks${problems.length ? ` – ${problems.slice(0, 3).join('; ')}` : ''}` });
  }
  return { title: 'Knotenschritte: zwei Unbekannte über ihre Richtungen', checks };
}

// Prüft einen Cremonaplan gegen result und gegen die einzelnen Kraftecke
function planProblems(model, result, plan) {
  const problems = [];
  const tol = 1e-9 * plan.scale;
  const fields = new Map(plan.fields.map((f) => [f.label, f]));
  if (fields.size !== plan.fields.length) problems.push('Feldnamen doppelt');
  plan.bars.forEach((b, i) => {
    const N = result.N[i];
    const dx = b.q[0] - b.p[0];
    const dz = b.q[1] - b.p[1];
    if (Math.abs(Math.hypot(dx, dz) - Math.abs(N)) > tol) problems.push(`${b.label}: Länge ≠ |N|`);
    const A = model.nodes.find((n) => n.id === model.bars[i].a);
    const B = model.nodes.find((n) => n.id === model.bars[i].b);
    const L = Math.hypot(B.x - A.x, B.z - A.z);
    if (Math.abs((dx * (B.z - A.z) - dz * (B.x - A.x)) / L) > tol) problems.push(`${b.label}: nicht parallel zum Stab`);
    const expected = N > 0 ? 'tension' : N < 0 ? 'compression' : 'zero';
    if (b.state !== expected) problems.push(`${b.label}: ${b.state}`);
    const fp = fields.get(b.fields[0]);
    const fq = fields.get(b.fields[1]);
    if (!fp || !fq || !near([fp.x, fp.z], b.p, tol) || !near([fq.x, fq.z], b.q, tol)) problems.push(`${b.label}: Felder passen nicht`);
  });
  const line = plan.loadLine;
  let sx = 0;
  let sz = 0;
  line.forEach((s, i) => {
    sx += s.fx;
    sz += s.fz;
    if (!near([s.q[0] - s.p[0], s.q[1] - s.p[1]], [s.fx, s.fz], tol)) problems.push(`${s.label}: Strecke ≠ Kraft`);
    const next = line[(i + 1) % line.length];
    if (s.to !== next.from || !near(s.q, next.p, tol)) problems.push(`${s.label}: Lastlinie unterbrochen`);
  });
  if (Math.hypot(sx, sz) > tol) problems.push('Lastlinie nicht geschlossen');
  if (!line.length || line[0].from !== 'a' || !near(line[0].p, [0, 0], tol)) problems.push('Lastlinie beginnt nicht bei a im Ursprung');
  if (!plan.check.ok) problems.push('Schlusskontrolle');
  // Jedes Krafteck ist ein Ausschnitt des Plans (gleiche Reihenfolge, verschoben um den Punkt des ersten Felds)
  for (const np of plan.nodes) {
    // Kette im Plan: jedes Krafteck schliesst sich über die Felder rund um den Knoten
    np.items.forEach((it, i) => {
      if (it.to !== np.items[(i + 1) % np.items.length].from) problems.push(`Knoten ${np.node}: Kette im Plan unterbrochen`);
    });
    // Folgen die äusseren Kräfte nicht direkt aufeinander, beginnt der Plan zyklisch, forcePolygon mit ihnen
    const start = np.samePolygon ? null : np.items[0].key;
    const data = forcePolygon(model, result, np.node, { clockwise: plan.clockwise, start });
    if (!data.ok) {
      problems.push(`Knoten ${np.node}: ${data.error.code}`);
      continue;
    }
    if (data.vectors.map((v) => v.key).join() !== np.items.map((it) => it.key).join()) problems.push(`Knoten ${np.node}: andere Reihenfolge als im Plan`);
    const origin = fields.get(np.items[0].from);
    data.vectors.forEach((v, i) => {
      const f = fields.get(np.items[i].to);
      if (!near([origin.x + v.to[0], origin.z + v.to[1]], [f.x, f.z], tol)) problems.push(`Knoten ${np.node}: Ecke ${i + 1} nicht im Plan`);
    });
  }
  return problems;
}

function cremonaGroup() {
  const checks = [];
  for (const ex of EXAMPLES) {
    const model = ex.model;
    const result = solveTruss(model);
    const plan = cremonaPlan(model, result);
    if (!result.ok) {
      checks.push({ ok: !plan.ok && plan.error.code === 'cremonaNotSolved', text: `${ex.title}: nicht lösbar (${result.status}) → cremonaNotSolved` });
      continue;
    }
    if (!plan.ok) {
      checks.push({ ok: false, text: `${ex.title}: Cremonaplan ${plan.error.code}` });
      continue;
    }
    const problems = planProblems(model, result, plan);
    const outer = plan.fields.filter((f) => f.kind === 'outer').length;
    checks.push({ ok: problems.length === 0, text: `${ex.title}: Cremonaplan mit ${outer} Aussen- und ${plan.fields.length - outer} Innenfeldern, jeder Stab = Strecke |N| parallel zum Stab, Lastlinie geschlossen, Kraftecke im Plan${problems.length ? ` – ${problems.slice(0, 3).join('; ')}` : ''}` });
    const ccw = cremonaPlan(model, result, { clockwise: false });
    const ccwProblems = ccw.ok ? planProblems(model, result, ccw) : [ccw.error.code];
    checks.push({ ok: ccwProblems.length === 0, text: `${ex.title}: Cremonaplan im Gegenuhrzeigersinn ebenso${ccwProblems.length ? ` – ${ccwProblems.slice(0, 3).join('; ')}` : ''}` });
    const again = cremonaPlan(clone(model), solveTruss(clone(model)));
    checks.push({ ok: JSON.stringify(again) === JSON.stringify(plan), text: `${ex.title}: Cremonaplan deterministisch` });
  }
  // Bow'sche Bezeichnung beim Trapezfachwerk: a, b … aussen ab Lager A im Uhrzeigersinn, 1 … 5 innen von links
  const trapez = EXAMPLES.find((e) => e.id === 'trapez').model;
  const plan = cremonaPlan(trapez, solveTruss(trapez));
  const lineKeys = plan.loadLine.map((s) => s.key).join(' ');
  checks.push({ ok: lineKeys === 'R:0z L:0 L:2 L:4 R:1z L:3 L:1', text: `Trapez: Lastlinie im Uhrzeigersinn ab A (Untergurtlasten hängen aussen) – ${plan.loadLine.map((s) => s.label).join(' ')}` });
  checks.push({ ok: plan.loadLine.map((s) => s.label).join(' ') === 'A_z F1 F2 F3 B_z F4 F5', text: 'Trapez: Lastlinie mit den Namen A_z, F1, F2, F3, B_z, F4, F5' });
  checks.push({ ok: plan.fields.map((f) => f.label).join('') === 'abcdefg12345', text: 'Trapez: Felder a … g aussen, 1 … 5 innen' });
  const d1 = plan.bars.find((b) => b.id === 0);
  checks.push({ ok: d1.fields.join('') === '1b' || d1.fields.join('') === 'b1', text: `Trapez: D1 (S1) trennt Feld b und Feld 1 (${d1.fields.join('–')})` });
  const field1 = plan.fields.find((f) => f.label === '1');
  checks.push({ ok: field1.anchor && field1.anchor.x > 0 && field1.anchor.x < 4 && field1.anchor.z > 0 && field1.anchor.z < 2.5, text: 'Trapez: Feld 1 liegt im ersten Dreieck (Lage für die Beschriftung)' });
  checks.push({ ok: plan.steps.length > 0 && plan.steps[0].node === 1 && plan.stepsComplete, text: 'Konstruktion beginnt am Lager A (Knoten 1) mit zwei Unbekannten' });

  // Zufallsfachwerke (Dreiecksketten, Lasten in beliebiger Richtung)
  let ok = 0;
  let inward = 0;
  const bad = [];
  for (let seed = 1; seed <= 60; seed++) {
    const model = randomTruss(seed * 7919);
    const result = solveTruss(model);
    if (!result.ok) continue;
    const plan = cremonaPlan(model, result);
    if (!plan.ok) {
      if (plan.error.code === 'cremonaLoadInward') inward++;
      else bad.push(`${seed}: ${plan.error.code}`);
      continue;
    }
    const problems = planProblems(model, result, plan);
    if (problems.length) bad.push(`${seed}: ${problems[0]}`);
    else ok++;
  }
  checks.push({ ok: bad.length === 0 && ok >= 40, text: `Zufallsfachwerke: ${ok} Cremonapläne geprüft, ${inward} mit Last nach innen gemeldet${bad.length ? ` – ${bad.slice(0, 3).join('; ')}` : ''}` });
  return { title: 'Cremonaplan (Maxwell-Cremona, Bow\'sche Bezeichnung)', checks };
}

function failureGroup() {
  const checks = [];
  // Quadrat mit beiden Diagonalen, ohne linke Seite: statisch bestimmt, aber die Diagonalen kreuzen sich
  const crossing = makeModel({ nodes: [[0, 0], [2, 0], [0, 2], [2, 2]], bars: [[0, 1], [1, 3], [2, 3], [0, 3], [1, 2]], supports: [[0, 'fest', 'unten'], [1, 'los', 'unten']], loads: [[2, 10, 270]] });
  const cr = solveTruss(crossing);
  const cp = cremonaPlan(crossing, cr);
  checks.push({ ok: cr.ok && !cp.ok && cp.error.code === 'cremonaCrossing' && cp.error.params.bars.join() === 'S4,S5', text: `sich kreuzende Stäbe → cremonaCrossing mit Stabnamen (${cp.ok ? 'ok' : cp.error.params.bars})` });
  const crossPolys = crossing.nodes.every((n) => {
    const d = forcePolygon(crossing, cr, n.id);
    return d.ok && polygonProblems(crossing, cr, d).length === 0;
  });
  checks.push({ ok: crossPolys, text: 'bei sich kreuzenden Stäben gehen die Kraftecke der Knoten trotzdem' });

  // Innerer Knoten mit Last: Quadrat mit Mittelknoten und drei Speichen
  const inner = makeModel({ nodes: [[0, 0], [4, 0], [4, 4], [0, 4], [2, 2]], bars: [[0, 1], [1, 2], [2, 3], [3, 0], [4, 0], [4, 1], [4, 2]], supports: [[0, 'fest', 'unten'], [1, 'los', 'unten']], loads: [[4, 10, 270], [3, 5, 0]] });
  const ir = solveTruss(inner);
  const ip = cremonaPlan(inner, ir);
  checks.push({ ok: ir.ok && !ip.ok && ip.error.code === 'cremonaInteriorLoad' && ip.error.params.node === '5' && ip.error.params.name === 'F1', text: `Last am inneren Knoten → cremonaInteriorLoad (${ip.ok ? 'ok' : `${ip.error.params.name} an Knoten ${ip.error.params.node}`})` });

  // Kerbe: am Knoten in der Kerbe zeigt eine waagrechte Last ins Fachwerk, wie man sie auch ansetzt
  const notch = makeModel({ nodes: [[0, 0], [4, 0], [2, 1], [4, 3], [0, 3]], bars: [[0, 1], [1, 3], [3, 2], [2, 4], [4, 0], [0, 2], [1, 2]], supports: [[0, 'fest', 'unten'], [1, 'los', 'unten']], loads: [[2, 10, 0]] });
  const nr = solveTruss(notch);
  const np = cremonaPlan(notch, nr);
  checks.push({ ok: nr.ok && !np.ok && np.error.code === 'cremonaLoadInward', text: `Last, die sich nicht aussen ansetzen lässt → cremonaLoadInward (${np.ok ? 'ok' : np.error.code})` });
  const notchDown = clone(notch);
  notchDown.loads[0].angle = 270;
  const nd = cremonaPlan(notchDown, solveTruss(notchDown));
  checks.push({ ok: nd.ok, text: 'dieselbe Kerbe mit senkrechter Last (von oben in die Kerbe) geht' });

  // Knoten auf einem Stab ohne Anschluss
  const onBar = makeModel({ nodes: [[0, 0], [4, 0], [2, 3], [2, 0]], bars: [[0, 1], [1, 2], [2, 0], [2, 3]], supports: [], loads: [] });
  const ob = checkPlanar(onBar);
  checks.push({ ok: ob && ob.code === 'cremonaNodeOnBar' && ob.params.node === '4' && ob.params.bar === 'S1', text: 'Knoten mitten auf einem Stab → cremonaNodeOnBar' });
  const trapez = EXAMPLES.find((e) => e.id === 'trapez').model;
  checks.push({ ok: checkPlanar(trapez) === null, text: 'Trapezfachwerk ist eben (keine Kreuzung)' });
  const ns = cremonaPlan(trapez, { ok: false, N: [], reactions: [] });
  checks.push({ ok: !ns.ok && ns.error.code === 'cremonaNotSolved', text: 'nicht gelöst → cremonaNotSolved' });

  // Nullstäbe: im Plan ein Punkt (beide Felder fallen zusammen)
  const zeroModel = makeModel({ nodes: [[0, 0], [4, 0], [2, 2], [6, 2]], bars: [[0, 1], [1, 2], [2, 0], [1, 3], [2, 3]], supports: [[0, 'fest', 'unten'], [1, 'los', 'unten']], loads: [[2, 10, 270]] });
  const zr = solveTruss(zeroModel);
  const zp = cremonaPlan(zeroModel, zr);
  const zeroBars = zp.ok ? zp.bars.filter((b) => b.state === 'zero') : [];
  checks.push({ ok: zp.ok && zeroBars.length === 2 && zeroBars.every((b) => near(b.p, b.q, 1e-12)) && planProblems(zeroModel, zr, zp).length === 0, text: 'Nullstäbe sind im Cremonaplan Punkte' });

  // Alle Fehlercodes haben DE und EN
  const codes = ['polygonNotSolved', 'polygonNoNode', 'polygonNoForces', 'cremonaNotSolved', 'cremonaCrossing', 'cremonaNodeOnBar', 'cremonaDisconnected', 'cremonaInteriorLoad', 'cremonaLoadInward', 'cremonaNoForces', 'cremonaCheck'];
  const sample = { crossing: cp, interior: ip, inward: np };
  const texts = codes.map((code) => {
    const params = Object.values(sample).find((s) => !s.ok && s.error.code === code)?.error.params || { node: '3', bar: 'S1', bars: ['S1', 'S2'], name: 'F1', count: 2 };
    setLanguage('de', { store: false });
    const de = messageText({ code, params });
    setLanguage('en', { store: false });
    const en = messageText({ code, params });
    setLanguage('de', { store: false });
    return { code, de, en };
  });
  const missing = texts.filter((t) => !MESSAGES[t.code] || t.de === t.en || /undefined|NaN/.test(t.de + t.en));
  checks.push({ ok: missing.length === 0, text: `Fehlercodes von Krafteck und Cremonaplan haben DE- und EN-Text${missing.length ? ` – fehlt: ${missing.map((t) => t.code).join(', ')}` : ''}` });
  const crossDe = texts.find((t) => t.code === 'cremonaCrossing');
  checks.push({ ok: crossDe.de.includes('S4, S5') && crossDe.en.includes('S4, S5'), text: `Meldung nennt die Stäbe: ${crossDe.de}` });
  return { title: 'Cremonaplan: nicht mögliche Fälle und Meldungen', checks };
}

// Sind die Tags im SVG-String ausgeglichen und frei von NaN/undefined?
function svgProblems(svg) {
  const problems = [];
  if (!svg.startsWith('<svg') || !svg.endsWith('</svg>')) problems.push('kein svg');
  if (/NaN|undefined|Infinity|\[object/.test(svg)) problems.push('NaN/undefined');
  for (const tag of ['g', 'text', 'svg', 'style']) {
    const open = (svg.match(new RegExp(`<${tag}[\\s>]`, 'g')) || []).length;
    const close = (svg.match(new RegExp(`</${tag}>`, 'g')) || []).length;
    if (open !== close) problems.push(`<${tag}> ${open}/${close}`);
  }
  const box = svg.match(/viewBox="([^"]+)"/);
  if (!box || box[1].split(' ').map(Number).some((v) => !Number.isFinite(v))) problems.push('viewBox');
  return problems;
}

// Sichtbarer Text eines SVG (Tags entfernt, Indizes stehen dann direkt hinter dem Namen: „D1 = −25.61 kN“)
const plainText = (svg) => svg.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');

// Schriftgrössen aller Texte (ohne die Indizes in tspan)
const fontSizes = (svg) => [...svg.matchAll(/<text [^>]*font-size="([\d.]+)"/g)].map((m) => Number(m[1]));

function figureGroup() {
  const checks = [];
  const trapez = EXAMPLES.find((e) => e.id === 'trapez').model;
  const r = solveTruss(trapez);
  const plan = cremonaPlan(trapez, r);

  // Krafteck am Lager A mit freigeschnittenem Knoten
  const nodeA = forcePolygon(trapez, r, 1);
  const fa = drawForcePolygon(nodeA, { width: 640, withNode: true });
  const faText = plainText(fa.svg);
  checks.push({ ok: svgProblems(fa.svg).length === 0, text: `Krafteck-SVG wohlgeformt ${svgProblems(fa.svg).join(', ')}` });
  checks.push({ ok: ['A:0', 'A:1', 'R:0', 'P:1'].every((ref) => fa.svg.includes(`data-ref="${ref}"`)), text: 'Krafteck trägt data-ref für Stäbe, Reaktion und Knoten' });
  checks.push({ ok: NICE_STEPS.some((m) => Math.abs(fa.scale / Math.pow(10, Math.floor(Math.log10(fa.scale))) - m) < 1e-9) && faText.includes(`1 cm ≙ ${fa.scale} kN`), text: `Massstab rund und angezeigt (1 cm ≙ ${fa.scale} kN)` });
  checks.push({ ok: Math.abs(fa.pxPerKN - PX_PER_CM / fa.scale) < 1e-9, text: 'Massstab: px pro kN = px pro cm / (kN pro cm)' });
  checks.push({ ok: fa.svg.includes('data-start="1"') && faText.includes('Start'), text: 'Startpunkt markiert' });
  checks.push({ ok: fa.svg.includes(COLORS.tension) && fa.svg.includes(COLORS.compression) && fa.svg.includes(COLORS.reaction) && fa.svg.includes('currentColor'), text: 'Farben aus colors.js: Zug blau, Druck rot, Reaktion grün, Linien mit currentColor' });
  checks.push({ ok: fa.svg.includes('html[data-theme="dark"] .ff-fig:not(.print)') && fa.svg.includes('var(--ff-zug)'), text: 'Hell/Dunkel über CSS-Variablen (Druck und Export hell)' });
  // Namen mit Index: A_z → A mit z, D1 → D mit 1, D1' → D′ mit 1 (Strich direkt am Buchstaben)
  checks.push({ ok: /A<tspan dy="[\d.]+" font-size="[\d.]+">z<\/tspan>/.test(fa.svg) && /D<tspan dy="[\d.]+" font-size="[\d.]+">1<\/tspan>/.test(fa.svg), text: 'Namen mit tiefgestelltem Index (A_z, D₁)' });
  const nodePrime = forcePolygon(trapez, r, 5);
  checks.push({ ok: /D′<tspan dy="[\d.]+" font-size="[\d.]+">1<\/tspan>/.test(drawForcePolygon(nodePrime).svg), text: 'D1\' als D′₁ (Strich direkt am Buchstaben)' });
  checks.push({ ok: faText.includes('D1 = −25.61 kN') && faText.includes('U1 = +16.00 kN') && plainText(drawForcePolygon(nodeA, { decimals: 1 }).svg).includes('D1 = −25.6 kN'), text: 'Beschriftung mit Namen und Stabkraft mit Vorzeichen wie in der Skizze (Zug +, Druck −, FW2-12), Dezimalen wählbar' });
  const read = plainText(drawForcePolygon(nodeA, { readOff: true }).svg);
  checks.push({ ok: read.includes('D1 ≙ −26 kN') && read.includes('U1 ≙ +16 kN'), text: 'abgelesen: ganze kN mit ≙ (D1 ≙ −26 kN)' });
  // Farben nach Stab wie im Kurs: Stab in seiner Farbe (gleich wie Lageplan, dunkel eigene Palette), Lasten orange
  const barStyle = (i) => `color="${barColor(i)}" style="--ff-c:${barColor(i)};--ff-cd:${barColorDark(i)}"`;
  const byBar = drawForcePolygon(nodeA, { colorBy: 'bar', withNode: true }).svg;
  checks.push({ ok: byBar.includes(`${barStyle(0)} data-ref="A:0"`) && byBar.includes(`${barStyle(1)} data-ref="A:1"`) && byBar.includes('.ff-fig:not(.print) .ff-bar{color:var(--ff-cd)}'), text: 'colorBy bar: Stäbe in barColor(Index), im Dunkeln barColorDark(Index)' });
  checks.push({ ok: byBar.includes(`class="ff-plan" color="${BAR_MODE_LOAD}" data-ref="R:0"`) && plainText(byBar).includes('D1 = −25.61 kN (Druck)') && plainText(byBar).includes('U1 = +16.00 kN (Zug)'), text: 'colorBy bar: Lagerkraft orange (BAR_MODE_LOAD), Zug/Druck im Text' });
  const planBar = drawCremona(plan, { colorBy: 'bar' }).svg;
  checks.push({ ok: trapez.bars.every((b, i) => planBar.includes(`${barStyle(i)} data-ref="A:${b.id}"`)) && plainText(planBar).includes('D1 = −25.61 kN') && plainText(planBar).includes('U2 = +28.00 kN'), text: 'colorBy bar: Cremonaplan und Lageplan in denselben Stabfarben, Werte mit Vorzeichen' });
  const mech = forcePolygon(trapez, { ...r, mechanism: { nodes: [0], modes: [] }, warnings: [{ code: 'mechanismUnloaded' }] }, 1);
  checks.push({ ok: mech.ok && mech.closed, text: 'gelöst mit Mechanismus-Warnung: Krafteck geht normal' });
  const fixed = drawForcePolygon(nodeA, { scale: 5 });
  checks.push({ ok: fixed.scale === 5 && plainText(fixed.svg).includes('1 cm ≙ 5 kN'), text: 'fester Kräftemassstab 1 cm ≙ 5 kN' });
  const pts = nodeA.points;
  const spanX = Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0]));
  checks.push({ ok: spanX * fa.pxPerKN <= 640 - 230 - 2 * 60, text: 'automatischer Massstab passt das Krafteck in die Breite' });

  // Knotenschritt mit Konstruktionslinien
  const step = forcePolygon(trapez, r, 0, { unknown: [6, 7] });
  const fs = drawForcePolygon(step, { width: 640, withNode: true });
  checks.push({ ok: svgProblems(fs.svg).length === 0 && (fs.svg.match(/data-construct="1"/g) || []).length === 2 && fs.svg.includes('data-step-note'), text: 'Knotenschritt: zwei Wirkungslinien der Gesuchten und Erklärung' });
  const constructs = [...fs.svg.matchAll(/<g class="([^"]+)" color="([^"]+)"[^>]*data-construct="1"/g)];
  checks.push({ ok: constructs.length === 2 && constructs.every((m) => m[1] === 'ff-hilfe' && m[2] === '#475569') && !fs.svg.includes(COLORS.accent) && !fs.svg.includes('15,118,110'), text: 'Wirkungslinien der Gesuchten neutral grau, kein Petrol (hebt sich von der Zug-Schrift ab)' });
  checks.push({ ok: /class="ff-zug"[^>]*><line[^>]*stroke-width="2.8"/.test(fs.svg + fa.svg), text: 'Kraftpfeile 2.8 px breit (helle Zug-/Druckfarben auf Weiss gut sichtbar)' });
  checks.push({ ok: fs.svg.includes('data-ref="L:0"') && fs.svg.includes('data-unknown="1"'), text: 'Last mit data-ref L:<Last-ID>, gesuchte Kräfte markiert' });
  checks.push({ ok: plainText(fs.svg).includes('Bekannt: D1, F1 · gesucht: O1, D2.'), text: 'Erklärung nennt Bekannte und Gesuchte (mit Index)' });

  // Breiten: nie breiter als verlangt, Schrift mindestens 11 px, Titel umbrochen, keine überdeckten Beschriftungen
  for (const width of [320, 375, 640, 1400]) {
    const problems = [];
    for (const node of trapez.nodes) {
      const d = forcePolygon(trapez, r, node.id);
      const out = drawForcePolygon(d, { width, withNode: true });
      if (out.width !== width || !out.svg.includes(` width="${width}"`)) problems.push(`Knoten ${node.label ?? node.id}: Breite ${out.width}`);
      if (fontSizes(out.svg).some((s) => s < 11)) problems.push(`Knoten ${node.id}: Schrift < 11 px`);
      if (out.crowded) problems.push(`Knoten ${node.id}: ${out.crowded} Beschriftung(en) überdeckt`);
    }
    const c = drawCremona(plan, { width });
    if (c.width !== width) problems.push(`Cremonaplan: Breite ${c.width}`);
    if (fontSizes(c.svg).some((s) => s < 11)) problems.push('Cremonaplan: Schrift < 11 px');
    checks.push({ ok: problems.length === 0, text: `${width} px: Krafteck und Cremonaplan in der Breite, Schrift ≥ 11 px, Krafteck-Beschriftungen frei${problems.length ? ` – ${problems.slice(0, 3).join('; ')}` : ''}` });
  }
  const narrow = drawForcePolygon(nodeA, { width: 320, withNode: true }).svg;
  const titleY = [...narrow.matchAll(/<text x="8" y="([\d.]+)"[^>]*font-weight="600"/g)].map((m) => Number(m[1]));
  checks.push({ ok: titleY.length === 2 && titleY[1] > titleY[0], text: `320 px: Titel des Kraftecks bricht auf 2 Zeilen um (${titleY.length})` });
  const freeY = Number((narrow.match(/<g class="ff-ink" color="[^"]+" data-ref="P:1"><circle cx="[\d.]+" cy="([\d.]+)"/) || [])[1]);
  const startY = Number((narrow.match(/<circle cx="[\d.]+" cy="([\d.]+)" r="5.5"/) || [])[1]);
  checks.push({ ok: freeY > 0 && startY > freeY, text: '320 px: freigeschnittener Knoten steht über dem Krafteck' });
  const compact = drawCremona(plan, { width: 320 });
  const compactText = plainText(compact.svg);
  checks.push({ ok: !compactText.includes('25.61') && compactText.includes('Werte in der Tabelle') && compact.crowded === 0, text: `320 px: Cremonaplan nur mit Namen, Werte in der Tabelle, keine überdeckten Pflichtbeschriftungen (${compact.crowded})` });
  const wide = drawCremona(plan, { width: 800 });
  checks.push({ ok: plainText(wide.svg).includes('Bz = 20.00 kN') && plainText(wide.svg).includes('D1 = −25.61 kN') && wide.crowded === 0, text: `800 px: Cremonaplan schreibt „B_z = 20.00 kN“ wie das Krafteck, Feldbuchstaben frei von Pfeilspitzen (${wide.crowded})` });

  // Cremonaplan
  const fc = drawCremona(plan, { width: 640, node: 1 });
  checks.push({ ok: svgProblems(fc.svg).length === 0, text: `Cremona-SVG wohlgeformt ${svgProblems(fc.svg).join(', ')}` });
  const refs = [...trapez.bars.map((b) => `A:${b.id}`), ...trapez.loads.map((l) => `L:${l.id}`), 'R:0', 'R:1'];
  checks.push({ ok: refs.every((ref) => fc.svg.includes(`data-ref="${ref}"`)), text: 'Cremonaplan trägt data-ref für alle Stäbe, Lasten und Reaktionen' });
  checks.push({ ok: plan.fields.every((f) => fc.svg.includes(`data-field="${f.label}"`)), text: 'Cremonaplan zeigt alle Felder (Punkte und Lageplan)' });
  checks.push({ ok: fc.svg.includes('data-node="1"'), text: 'hervorgehobenes Krafteck eines Knotens im Plan' });
  const noTruss = drawCremona(plan, { withTruss: false });
  checks.push({ ok: svgProblems(noTruss.svg).length === 0 && !noTruss.svg.includes('Lageplan') && noTruss.svg.includes('Cremonaplan'), text: 'Cremonaplan auch ohne Lageplan' });
  checks.push({ ok: drawCremona({ ok: false }).svg === '' && drawForcePolygon(null).svg === '', text: 'ohne Daten: leere Zeichnung' });
  checks.push({ ok: niceScale(3.2) === 4 && niceScale(0.021) === 0.025 && niceScale(10) === 10 && niceScale(11) === 12 && niceScale(6.5) === 8 && niceScale(8.1) === 10 && niceScale(0.13) === 0.15, text: 'runde Massstäbe 1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8 · 10ⁿ' });

  // Alle Beispiele zeichnen, breit und schmal
  const bad = [];
  let crowded = 0;
  for (const ex of EXAMPLES) {
    const res = solveTruss(ex.model);
    if (!res.ok) continue;
    const p = cremonaPlan(ex.model, res);
    if (p.ok) {
      for (const width of [375, 800]) {
        const out = drawCremona(p, { width });
        bad.push(...svgProblems(out.svg).map((t) => `${ex.title} Plan ${width}: ${t}`));
        if (out.width !== width) bad.push(`${ex.title} Plan ${width}: Breite ${out.width}`);
        for (const b of p.bars) if (b.F > 0 && !out.svg.includes(`data-ref="A:${b.id}"`)) bad.push(`${ex.title}: A:${b.id} fehlt`);
      }
    }
    for (const n of ex.model.nodes) {
      const d = forcePolygon(ex.model, res, n.id);
      if (!d.ok) continue;
      for (const width of [375, 800]) {
        const out = drawForcePolygon(d, { withNode: true, width });
        bad.push(...svgProblems(out.svg).map((t) => `${ex.title} Knoten ${n.id}: ${t}`));
        if (out.width !== width) bad.push(`${ex.title} Knoten ${n.id} ${width}: Breite ${out.width}`);
        crowded += out.crowded;
      }
    }
  }
  checks.push({ ok: bad.length === 0, text: `alle Beispiele bei 375 und 800 px: Kraftecke und Cremonapläne als SVG in der verlangten Breite${bad.length ? ` – ${bad.slice(0, 3).join('; ')}` : ''}` });
  checks.push({ ok: crowded <= 6, text: `alle Kraftecke bei 375 und 800 px: ${crowded} Beschriftungen mussten überdecken (Grenze 6)` });

  // Sprachen
  setLanguage('en', { store: false });
  const en1 = plainText(drawForcePolygon(step, { withNode: true }).svg);
  const en2 = plainText(drawCremona(plan).svg);
  setLanguage('de', { store: false });
  const de1 = plainText(drawForcePolygon(step, { withNode: true }).svg);
  const de2 = plainText(drawCremona(plan).svg);
  checks.push({ ok: en1.includes('Force polygon for node') && en1.includes('Scale 1 cm') && en1.includes('Tension: arrow away from node') && en1.includes('Known:'), text: 'Krafteck auf Englisch' });
  checks.push({ ok: de1.includes('Krafteck zu Knoten') && de1.includes('Massstab 1 cm') && de1.includes('Zug: Pfeil vom Knoten weg') && de1.includes('Bekannt:'), text: 'Krafteck auf Deutsch' });
  checks.push({ ok: en2.includes('Cremona diagram') && en2.includes('Space diagram') && en2.includes('Tension') && !en2.includes('Massstab'), text: 'Cremonaplan auf Englisch' });
  checks.push({ ok: de2.includes('Cremonaplan') && de2.includes('Lageplan') && de2.includes('Druck') && !de2.includes('Scale'), text: 'Cremonaplan auf Deutsch' });
  return { title: 'Krafteck und Cremonaplan als SVG', checks };
}

// Prüfrunde 05.12.: Überschriften frei (FW-9), Grund unter Texten auf Linien (FW-10), dichte Pläne nur mit Namen (FW-6)
function layoutGroup() {
  const checks = [];
  // Textkästen aus dem SVG (Breite grob wie force-figure.js textWidth)
  const boxes = (svg) => [...svg.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)" text-anchor="(\w+)" font-size="([\d.]+)"[^>]*>(.*?)<\/text>/g)].map((m) => {
    const t = m[5].replace(/<[^>]+>/g, '');
    const size = Number(m[4]);
    let w = 0;
    for (const ch of t) w += /[0-9.,−\-+ ]/.test(ch) ? 0.56 : /[ilI'′|]/.test(ch) ? 0.3 : /[mwMW≙]/.test(ch) ? 0.85 : 0.6;
    w *= size;
    const x = Number(m[1]);
    const x1 = m[3] === 'start' ? x : m[3] === 'end' ? x - w : x - w / 2;
    return { t, x1, x2: x1 + w, y1: Number(m[2]) - size * 0.8, y2: Number(m[2]) + size * 0.2 };
  });
  const titles = /^(Lageplan mit Feldern|Bow’sche Bezeichnung|Cremonaplan|Umlaufsinn|Werte in der Tabelle)/;
  const hits = [];
  for (const id of ['strukturtest', 'pruefung2-a1', 'vorb2-pruefung', 'la2-a2', 'trapez', 'fachwerk2']) {
    const ex = EXAMPLES.find((e) => e.id === id);
    const result = solveTruss(ex.model);
    for (const width of [335, 351, 600, 874]) {
      const list = boxes(drawCremona(cremonaPlan(ex.model, result, { clockwise: true }), { width }).svg);
      for (const head of list.filter((b) => titles.test(b.t))) {
        for (const other of list) {
          if (other === head || titles.test(other.t)) continue;
          if (Math.min(head.x2, other.x2) - Math.max(head.x1, other.x1) > 2 && Math.min(head.y2, other.y2) - Math.max(head.y1, other.y1) > 2) hits.push(`${id} ${width}: ${head.t.slice(0, 20)} × ${other.t}`);
        }
      }
    }
  }
  checks.push({ ok: !hits.length, text: `Cremonaplan: Überschriften liegen auf keiner Beschriftung (6 Beispiele, 335–874 px)${hits.length ? ` – ${hits.slice(0, 3).join(' | ')}` : ''}` });
  // Texte auf Linien bekommen einen Grund in Kartenfarbe (dunkel: var(--card) über --ff-halo)
  const st = EXAMPLES.find((e) => e.id === 'strukturtest');
  const stSvg = drawCremona(cremonaPlan(st.model, solveTruss(st.model), { clockwise: true }), { width: 874 }).svg;
  const backs = stSvg.match(/<rect class="ff-halo-bg"[^>]*\/><text/g) || [];
  checks.push({ ok: backs.length >= 3 && stSvg.includes('.ff-halo-bg{fill:var(--ff-halo)}'), text: `Parallelgurtträger mit schrägen Lasten: ${backs.length} Beschriftungen auf Linien mit Grund in Kartenfarbe` });
  // dichter Plan (24 Felder): nur Namen, Hinweis auf die Tabelle; kein Beispiel ist dicht
  const pts = [];
  const prs = [];
  for (let i = 0; i <= 24; i++) pts.push([2 * i, 0], [2 * i, 2]);
  for (let i = 0; i <= 24; i++) {
    prs.push([2 * i, 2 * i + 1]);
    if (i < 24) prs.push([2 * i, 2 * i + 2], [2 * i + 1, 2 * i + 3], [2 * i + 1, 2 * i + 2]);
  }
  const loads = [];
  for (let i = 1; i < 24; i++) loads.push([2 * i + 1, 10, 270]);
  const g24 = makeModel({ nodes: pts, bars: prs, supports: [[0, 'fest', 'unten'], [48, 'los', 'unten']], loads });
  const dense = drawCremona(cremonaPlan(g24, solveTruss(g24), { clockwise: true }), { width: 874 });
  const withValue = boxes(dense.svg).filter((b) => / = [-−]?[\d.]+ kN/.test(b.t));
  checks.push({ ok: dense.dense && !withValue.length && dense.svg.includes('Werte in der Tabelle der Stabkräfte'), text: `Träger mit 24 Feldern: Cremonaplan nur mit Namen (${withValue.length} Texte mit Wert)` });
  const denseExamples = EXAMPLES.filter((e) => solveTruss(e.model).ok).filter((e) => {
    const plan = cremonaPlan(e.model, solveTruss(e.model), { clockwise: true });
    return plan.ok && drawCremona(plan, { width: 874 }).dense;
  });
  checks.push({ ok: !denseExamples.length, text: `Beispiele: kein Cremonaplan gilt als dicht (Werte bleiben)${denseExamples.length ? ` – ${denseExamples.map((e) => e.id).join(', ')}` : ''}` });
  return { title: 'Cremonaplan: Überschriften, Grund unter Texten, dichte Pläne (Prüfrunde 05.12.)', checks };
}

// ---------------------------------------------------------------- Tausendertrennung (Restpunkt Prüfrunde 2)
// Werte ab 1 000 wie in den Ergebnistabellen mit schmalem Leerzeichen (U+202F): Beschriftung, abgelesen, Massstab
function groupingGroup() {
  const checks = [];
  const T = '\u202f';
  const LONG = /(^|[^\d.A-Za-z])\d{4,}/;
  // Texte einzeln (Indizes als eigene Wörter), damit benachbarte Zahlen nicht zu einer langen verschmelzen
  const spaced = (svg) => svg.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&');
  const numbers = (text) => (text.match(/[−+]?\d{1,3}(?:\u202f\d{3})+(?:\.\d+)?/g) || []).join(' ');
  const model = clone(EXAMPLES.find((e) => e.id === 'trapez').model);
  model.loads.forEach((l) => { l.F *= 100; });
  const r = solveTruss(model);
  const plan = cremonaPlan(model, r);
  const nodeA = forcePolygon(model, r, 1);
  const seen = {};
  for (const lang of ['de', 'en']) {
    setLanguage(lang, { store: false });
    const svgs = [drawForcePolygon(nodeA, { width: 640, withNode: true, scale: 500 }).svg, drawForcePolygon(nodeA, { readOff: true }).svg, drawCremona(plan, { width: 800 }).svg];
    const [fa, read, pc] = svgs.map(plainText);
    const want = [
      [fa, `D1 = −2${T}561.25 kN`], [fa, `U1 = +1${T}600.00 kN`], [fa, `Az = 2${T}000.00 kN`], [fa, `1${T}500 kN`],
      [read, `D1 ≙ −2${T}561 kN`], [read, `Az ≙ 2${T}000 kN`],
      [pc, `U2 = +2${T}800.00 kN`], [pc, 'D3 = −640.31 kN'], [pc, `1${T}000 kN`],
    ];
    const missing = want.filter(([text, part]) => !text.includes(part)).map(([, part]) => part);
    const long = svgs.map(spaced).find((t) => LONG.test(t));
    seen[lang] = svgs.map((svg) => numbers(plainText(svg))).join(' | ');
    checks.push({ ok: !missing.length && !long, text: `Trapez ×100 (${lang}): Krafteck, abgelesen und Cremonaplan getrennt (D1 = −2 561.25 kN, D1 ≙ −2 561 kN, Massstab 1 500 kN)${missing.length ? ` – fehlt: ${missing.join(', ')}` : ''}${long ? ` – ohne Trennung: ${long.match(LONG)[0]}` : ''}` });
  }
  setLanguage('de', { store: false });
  checks.push({ ok: seen.de === seen.en && seen.de.length > 0, text: 'Trapez ×100: dieselben getrennten Zahlen in DE und EN' });
  // längere Beschriftungen: nicht mehr Überdeckungen als mit den Lasten im Original
  const crowd = (m) => {
    const s = solveTruss(m);
    const polygons = m.nodes.map((n) => forcePolygon(m, s, n.id)).filter((d) => d.ok);
    const p = cremonaPlan(m, s);
    return [343, 800].reduce((sum, width) => sum + polygons.reduce((t, d) => t + drawForcePolygon(d, { withNode: true, width }).crowded, 0), 0)
      + (p.ok ? [343, 800, 1400].reduce((sum, width) => sum + drawCremona(p, { width }).crowded, 0) : 0);
  };
  const before = crowd(EXAMPLES.find((e) => e.id === 'trapez').model);
  const after = crowd(model);
  checks.push({ ok: after === 0 && before === 0, text: `Trapez ×100: Krafteck je Knoten (343/800 px) und Cremonaplan (343/800/1400 px) ohne Überdeckung (${after}, Original ${before})` });
  return { title: 'Krafteck und Cremonaplan: Tausendertrennung (Restpunkt Prüfrunde 2)', checks };
}

// Grösse wie die Systemskizze: für die gezeigte Breite neu angeordnet (nicht gestreckt, auch breiter als 960 px), mit
// dem Schrift-Zoom wachsen Schrift und Pfeile halb so stark mit (shared textGrow), schmal wie die Skizze
function sizeGroup() {
  const checks = [];
  const trapez = clone(EXAMPLES.find((e) => e.id === 'trapez').model);
  const r = solveTruss(trapez);
  const plan = cremonaPlan(trapez, r, { clockwise: true });
  const poly = forcePolygon(trapez, r, 1);
  const dims = (svg) => {
    const vb = svg.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
    return { vbW: vb[2], vbH: vb[3], w: Number(svg.match(/ width="([\d.]+)"/)[1]), h: Number(svg.match(/ height="([\d.]+)"/)[1]) };
  };
  // Schrift auf dem Bildschirm (ohne die Indizes): Grösse in der Zeichnung mal gezeigt/angeordnet
  const shownMin = (svg) => {
    const d = dims(svg);
    return Math.min(...[...svg.matchAll(/<text [^>]*font-size="([\d.]+)"/g)].map((m) => Number(m[1]))) * (d.w / d.vbW);
  };
  const wide = [1100, 1364, 1600].map((width) => [width, dims(drawCremona(plan, { width }).svg), dims(drawForcePolygon(poly, { width, withNode: true }).svg)]);
  checks.push({ ok: wide.every(([width, c, p]) => c.w === width && c.vbW === width && p.w === width && p.vbW === width), text: `breit (1100–1600 px): Cremonaplan und Krafteck in voller Breite angeordnet, nicht gestreckt (${wide.map(([w, c]) => `${w}→${c.vbW}`).join(', ')})` });
  const same = [320, 640, 1400].every((width) => drawCremona(plan, { width, fontScale: 1 }).svg === drawCremona(plan, { width }).svg && drawForcePolygon(poly, { width, withNode: true, fontScale: 1 }).svg === drawForcePolygon(poly, { width, withNode: true }).svg);
  checks.push({ ok: same, text: 'Schrift 100 %: wie ohne Schriftfaktor' });
  const z = drawCremona(plan, { width: 800, fontScale: 1.3 });
  const zd = dims(z.svg);
  const grow = 1 + 0.3 * 0.5;
  checks.push({ ok: zd.w === 800 && zd.vbW === Math.round(800 / grow) && Math.abs(zd.h - zd.vbH * grow) <= 1 && z.width === 800, text: `Schrift 130 %: gezeigt 800 px, angeordnet ${zd.vbW} px (Schrift und Pfeile × ${grow} wie in der Skizze)` });
  const zp = dims(drawForcePolygon(poly, { width: 800, withNode: true, fontScale: 1.3 }).svg);
  checks.push({ ok: zp.w === 800 && zp.vbW === Math.round(800 / grow), text: 'Schrift 130 %: Krafteck ebenso' });
  // schmal wie die Skizze: gezeigte Breite durch den Schriftfaktor unter 520 px → nur Namen
  const values = (svg) => plainText(svg).includes('25.61');
  checks.push({ ok: values(drawCremona(plan, { width: 700 }).svg) && values(drawCremona(plan, { width: 700, fontScale: 1.3 }).svg) && !values(drawCremona(plan, { width: 600, fontScale: 1.3 }).svg) && values(drawCremona(plan, { width: 600 }).svg), text: 'schmal wie die Skizze: 600 px bei 130 % nur Namen, bei 100 % mit Werten' });
  // Schrift auf dem Bildschirm mindestens 11 px, in jeder Breite und bei 100 % und 130 %
  const small = [];
  for (const fontScale of [1, 1.3]) {
    for (const width of [280, 320, 375, 520, 714, 960, 1364, 1600]) {
      const c = drawCremona(plan, { width, fontScale }).svg;
      const p = drawForcePolygon(poly, { width, withNode: true, fontScale }).svg;
      if (shownMin(c) < 11 - 1e-9) small.push(`Cremona ${width}/${fontScale}: ${shownMin(c).toFixed(1)}`);
      if (shownMin(p) < 11 - 1e-9) small.push(`Krafteck ${width}/${fontScale}: ${shownMin(p).toFixed(1)}`);
      if (svgProblems(c).length || svgProblems(p).length) small.push(`${width}/${fontScale}: ${svgProblems(c).concat(svgProblems(p)).join(', ')}`);
    }
  }
  checks.push({ ok: small.length === 0, text: `Schrift ≥ 11 px in allen Breiten (280–1600 px) bei 100 % und 130 %${small.length ? ` – ${small.slice(0, 3).join('; ')}` : ''}` });
  // Grösse mit der Breite (Nutzerwunsch 12.12.: Pläne blieben in jeder Fenstergrösse gleich gross): feine runde
  // Massstäbe, Höhe am Bildschirm bis 80 % der Fensterhöhe, Lageplan mit der Höhenregel der Skizze
  const steps = [...NICE_STEPS, 10];
  checks.push({ ok: steps.every((m, i) => i === 0 || m / steps[i - 1] <= 4 / 3 + 1e-9), text: `Massstabsstufen höchstens 4/3 auseinander (Plan füllt den Platz zu mindestens 75 %): ${NICE_STEPS.join(', ')}` });
  const VIEW = 950;
  const bad = [];
  let n = 0;
  for (const ex of EXAMPLES) {
    const model = clone(ex.model);
    const res = solveTruss(model);
    const cp = res.ok ? cremonaPlan(model, res) : null;
    if (!cp || !cp.ok) continue;
    n++;
    const zs = cp.fields.map((f) => f.z);
    const spanZ = Math.max(...zs) - Math.min(...zs);
    const k = [600, 900, 1364].map((width) => drawCremona(cp, { width, fontScale: 1, viewHeight: VIEW }).pxPerKN);
    if (!(k[0] <= k[1] && k[1] <= k[2] && k[2] >= 1.5 * k[0])) bad.push(`${ex.id}: ${k.map((v) => v.toFixed(2)).join(' → ')} px/kN`);
    const print = drawCremona(cp, { width: 1364, fontScale: 1 });
    const low = drawCremona(cp, { width: 1364, fontScale: 1, viewHeight: 500 });
    const tall = drawCremona(cp, { width: 1364, fontScale: 1, viewHeight: VIEW });
    if (spanZ * print.pxPerKN > 560 + 1e-6 || low.svg !== print.svg) bad.push(`${ex.id}: ohne Fensterhöhe ${(spanZ * print.pxPerKN).toFixed(0)} px hoch`);
    if (spanZ * tall.pxPerKN > 0.8 * VIEW + 1e-6) bad.push(`${ex.id}: ${(spanZ * tall.pxPerKN).toFixed(0)} px hoch, mehr als 80 % von ${VIEW}`);
    // Lageplan: Knoten höchstens so hoch wie in der Skizze (sketchMaxHeight)
    for (const width of [375, 1364]) {
      const svg = drawCremona(cp, { width, fontScale: 1 }).svg;
      const ys = [...svg.slice(0, svg.indexOf('Cremonaplan (Gesamt')).matchAll(/<circle [^>]*cy="([\d.-]+)"[^>]*r="4.5"/g)].map((m) => Number(m[1]));
      if (ys.length && Math.max(...ys) - Math.min(...ys) > sketchMaxHeight(width) + 0.5) bad.push(`${ex.id}: Lageplan ${width} px zu hoch`);
    }
  }
  checks.push({ ok: n >= 20 && bad.length === 0, text: `${n} Beispiele: Kräfteplan wächst mit der Breite (600 → 1364 px mindestens × 1.5), am Bildschirm bis 80 % der Fensterhöhe, ohne sie (Druck) höchstens 560 px; Lageplan höchstens so hoch wie die Skizze${bad.length ? ` – ${bad.slice(0, 3).join('; ')}` : ''}` });
  const k8 = clone(EXAMPLES.find((e) => e.id === 'kap4-b8').model);
  const k8plan = cremonaPlan(k8, solveTruss(k8));
  const k8h = [375, 1364].map((width) => {
    const svg = drawCremona(k8plan, { width, fontScale: 1 }).svg;
    const ys = [...svg.slice(0, svg.indexOf('Cremonaplan (Gesamt')).matchAll(/<circle [^>]*cy="([\d.-]+)"[^>]*r="4.5"/g)].map((m) => Number(m[1]));
    return Math.max(...ys) - Math.min(...ys);
  });
  checks.push({ ok: Math.abs(k8h[0] - 220) < 0.5 && Math.abs(k8h[1] - 480) < 0.5, text: `hoher Lageplan (kap4-b8) wie die Skizze 220 / 480 px hoch bei 375 / 1364 px (${k8h.map((h) => h.toFixed(0)).join(' / ')})` });
  checks.push({ ok: textGrow(1) === 1 && textGrow(1.5) === 1.25 && fontScaleOf({ fontScale: 1.3 }) === 1.3 && fontScaleOf({ fontScale: 9 }) === 3 && (typeof document !== 'undefined' || fontScaleOf({}) === 1), text: 'Schriftfaktor gemeinsam mit der Skizze (js/sketch-style.js): 150 % → Schrift × 1.25' });
  return { title: 'Krafteck und Cremonaplan: Grösse wie die Skizze', checks };
}

// ---------------------------------------------------------------- andere Reihenfolgen im Krafteck

// Fläche mit Vorzeichen der Ecken (> 0: gegen den Uhrzeigersinn umfahren)
const signedArea = (points) => {
  let a = 0;
  for (let k = 0; k + 1 < points.length; k++) a += points[k][0] * points[k + 1][1] - points[k + 1][0] * points[k][1];
  return a / 2;
};
// Kreuzen sich zwei nicht benachbarte Seiten echt? (unabhängig von cremona.js gerechnet; Kräfte = 0 zählen nicht,
// Rundungsreste an gemeinsamen Ecken auch nicht)
function selfCrossing(data) {
  const vecs = data.vectors.filter((v) => v.F > data.tolerance);
  const n = vecs.length;
  const pts = [[0, 0]];
  for (const v of vecs) pts.push([pts[pts.length - 1][0] + v.fx, pts[pts.length - 1][1] + v.fz]);
  const tol = 1e-9 * data.scale * data.scale;
  const side = (a, b, c) => {
    const s = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    return Math.abs(s) <= tol ? 0 : s;
  };
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const [p, q, r, t] = [pts[i], pts[i + 1], pts[j], pts[j + 1]];
      if (side(p, q, r) * side(p, q, t) < 0 && side(r, t, p) * side(r, t, q) < 0) return true;
    }
  }
  return false;
}
// gleiche Folge bis auf Startpunkt und Richtung
const cyclicKey = (keys) => {
  let best = null;
  for (const seq of [keys, keys.slice().reverse()]) {
    for (let r = 0; r < seq.length; r++) {
      const t = seq.slice(r).concat(seq.slice(0, r)).join(' ');
      if (best === null || t < best) best = t;
    }
  }
  return best;
};

function variantGroup() {
  const checks = [];
  let nodes = 0;
  let crossing = 0;
  let rescued = 0;
  let shown = 0;
  let slowest = 0;
  const bad = [];
  for (const ex of EXAMPLES) {
    const model = clone(ex.model);
    const result = solveTruss(model);
    if (!result.ok) continue;
    for (const node of model.nodes) {
      for (const clockwise of [true, false]) {
        const t0 = Date.now();
        const pv = polygonVariants(model, result, node.id, { clockwise });
        slowest = Math.max(slowest, Date.now() - t0);
        if (!pv.ok || pv.forces < 4) continue;
        const where = `${ex.id} Knoten ${pv.label}${clockwise ? '' : ' ↺'}`;
        const base = forcePolygon(model, result, node.id, { clockwise });
        if (pv.current.crossing !== base.crossing || pv.current.keys.join(' ') !== keys(base)) bad.push(`${where}: heutige Reihenfolge falsch gemeldet`);
        if (selfCrossing(base) && !base.crossing) bad.push(`${where}: Kreuzung nicht erkannt`);
        if (clockwise) {
          nodes++;
          if (base.crossing) crossing++;
          if (base.crossing && pv.variants.length) rescued++;
          shown += pv.variants.length;
        }
        if (!pv.complete && pv.forces <= 8) bad.push(`${where}: Suche bei ${pv.forces} Kräften nicht vollständig`);
        if (!pv.current.best && !pv.variants.some((v) => v.convex)) bad.push(`${where}: konvexe Figur fehlt`);
        const seen = new Set();
        pv.variants.forEach((v, i) => {
          const d = forcePolygon(model, result, node.id, { clockwise, order: v.keys });
          if (!d.ok || !d.variant) {
            bad.push(`${where}: Variante ${i + 1} nicht übernommen`);
            return;
          }
          if (!d.closed) bad.push(`${where}: Variante ${i + 1} offen`);
          if (d.crossing || selfCrossing(d)) bad.push(`${where}: Variante ${i + 1} überschneidet sich`);
          if ((signedArea(d.points) < 0) !== clockwise) bad.push(`${where}: Variante ${i + 1} falsch umfahren`);
          if (d.vectors.length !== base.vectors.length) bad.push(`${where}: Variante ${i + 1} mit ${d.vectors.length} statt ${base.vectors.length} Kräften`);
          if (i > 0 && v.gap > pv.variants[i - 1].gap + 1e-3) bad.push(`${where}: Variante ${i + 1} offener als die davor`);
          const ck = cyclicKey(v.keys.filter((k) => d.vectors.find((x) => x.key === k).F > d.tolerance));
          if (seen.has(ck)) bad.push(`${where}: Variante ${i + 1} doppelt`);
          seen.add(ck);
        });
      }
    }
  }
  checks.push({ ok: nodes >= 60 && crossing >= 20 && rescued === crossing && bad.length === 0, text: `${nodes} Knoten mit vier und mehr Kräften: ${crossing} Kraftecke im Umlaufsinn überschneiden sich, für alle gibt es andere Reihenfolgen (${shown} Bilder); jede Variante schliesst, überschneidet sich nicht, wird im gewählten Umlaufsinn umfahren, steht einmal da (auch nicht gespiegelt), offenste zuerst, konvexe Figur dabei${bad.length ? ` – ${bad.slice(0, 3).join('; ')}` : ''}` });
  checks.push({ ok: slowest <= 400, text: `Suche je Knoten schnell: langsamster Knoten ${slowest} ms (Grenze 120 ms Suche, dann die bis dahin besten)` });

  // gerade Strecken: gleich gerichtete Kräfte in anderer Folge sind dieselbe Figur; zurücklaufende Kräfte überschneiden
  const v = (key, fx, fz) => ({ key, fx, fz });
  const square = orderVariants([v('a', 1, 0), v('b', 0, 1), v('c', -1, 0), v('d', 0, -1)], { current: ['a', 'b', 'c', 'd'] });
  checks.push({ ok: square.count === 1 && square.variants.length === 0 && square.currentBest && square.complete, text: 'Quadrat aus vier Kräften: nur eine Figur ohne Überschneidung (die heutige, am offensten)' });
  const twin = orderVariants([v('a', 1, 0), v('b', 1, 0), v('c', 0, 1), v('d', -2, 0), v('e', 0, -1)], { current: ['a', 'b', 'c', 'd', 'e'] });
  checks.push({ ok: twin.count === 1 && twin.variants.length === 0, text: `zwei gleich gerichtete Kräfte hintereinander: dieselbe Figur, nicht doppelt (${twin.count})` });
  // viele Kräfte: Suche endet nach budgetMs mit den bis dahin besten, die konvexe Figur ist dabei
  const many = [];
  let sx = 0;
  let sz = 0;
  for (let i = 0; i < 13; i++) {
    const a = (i * 2.399963) % (2 * Math.PI);
    const r = 3 + ((i * 7) % 5);
    many.push(v(`k${i}`, r * Math.cos(a), r * Math.sin(a)));
    sx += r * Math.cos(a);
    sz += r * Math.sin(a);
  }
  many.push(v('k13', -sx, -sz));
  const t1 = Date.now();
  const big = orderVariants(many, { budgetMs: 40, limit: 8 });
  const ms = Date.now() - t1;
  checks.push({ ok: !big.complete && big.variants.length === 8 && big.variants.some((x) => x.convex) && ms < 400, text: `14 Kräfte: Suche nach 40 ms beendet (${ms} ms), 8 Figuren, die konvexe dabei` });
  // eine Reihenfolge, die nicht zum Knoten passt, gilt nicht; mit Knotenschritt gilt der Umlaufsinn
  const tm = clone(EXAMPLES.find((e) => e.id === 'trapez').model);
  const tr = solveTruss(tm);
  const tn = tm.nodes.find((n) => forcePolygon(tm, tr, n.id).label === '2');
  const plain = forcePolygon(tm, tr, tn.id);
  const wrong = forcePolygon(tm, tr, tn.id, { order: keys(plain).split(' ').slice(1) });
  const dup = forcePolygon(tm, tr, tn.id, { order: [...keys(plain).split(' ').slice(1), keys(plain).split(' ')[1]] });
  const step = forcePolygon(tm, tr, tn.id, { order: keys(plain).split(' ').reverse(), known: [] });
  checks.push({ ok: plain.crossing && !wrong.variant && keys(wrong) === keys(plain) && !dup.variant && !step.variant, text: 'Trapez Knoten 2: heutiges Krafteck überschneidet sich; falsche Reihenfolge (fehlende oder doppelte Kraft) und Knotenschritt behalten den Umlaufsinn' });
  // kleine Bilder im Zeichenstil, Schrift mindestens 11 px
  const pv = polygonVariants(tm, tr, tn.id);
  const thumbs = SKETCH_STYLES.map((st) => {
    const data = forcePolygon(tm, tr, tn.id, { order: pv.variants[0].keys });
    return { st, svg: drawPolygonThumb(data, { style: st, colorBy: 'sign' }).svg };
  });
  const thumbBad = thumbs.filter(({ svg }) => {
    const sizes = [...svg.matchAll(/<text [^>]*font-size="([\d.]+)"/g)].map((m) => Number(m[1]));
    return !svg.startsWith('<svg') || /NaN|undefined/.test(svg) || (svg.match(/<path d="M/g) || []).length !== 4 || !sizes.length || Math.min(...sizes) < 11;
  });
  checks.push({ ok: pv.variants.length >= 1 && thumbBad.length === 0, text: `kleine Bilder in allen ${thumbs.length} Zeichenstilen: vier Pfeile, Namen mindestens 11 px` });
  const titled = drawForcePolygon(forcePolygon(tm, tr, tn.id, { order: pv.variants[0].keys }), { width: 640 }).svg;
  checks.push({ ok: titled.includes('andere Reihenfolge') && !titled.includes('im Uhrzeigersinn'), text: 'Krafteck in anderer Reihenfolge: „andere Reihenfolge“ im Titel statt des Umlaufsinns' });
  return { title: 'Krafteck: andere Reihenfolgen ohne Überschneidung', checks };
}

export function testGroups() {
  return [polygonGroup(), stepGroup(), cremonaGroup(), failureGroup(), figureGroup(), layoutGroup(), groupingGroup(), sizeGroup(), variantGroup()];
}
