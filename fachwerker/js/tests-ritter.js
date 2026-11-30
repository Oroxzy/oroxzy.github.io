// Tests: Ritterschnitt (ritter.js) gegen den Kern (truss-core.js): Schnitte am Trapezfachwerk und am
// Parallelgurtträger (Prüfung 2, Aufgabe 1), Vorschläge, Schnittlinie aus der Skizze, ungültige Schnitte, Meldungen.
import { solveTruss } from './truss-core.js';
import { ritterCut, barsCrossingLine, suggestCuts, ritterForBar } from './ritter.js';
import { supportLetters } from './model.js';
import { EXAMPLES } from './examples.js';
import { makeModel, randomTruss } from './tests-core.js';
import { fromBb2d } from './bb2d.js';
import { genProject } from './tests-plan.js';
import { MESSAGES, messageText } from './messages.js';
import { setLanguage, lang } from './i18n.js';

const close = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
const example = (id) => EXAMPLES.find((e) => e.id === id);
const sameSet = (a, b) => a.length === b.length && [...a].sort((x, y) => x - y).join() === [...b].sort((x, y) => x - y).join();

// Gleichungen eines Schnitts unabhängig nachrechnen: Hebelarm = Abstand Punkt–Stabachse, Summe der Glieder,
// Wert = −Σ / Koeffizient, Normale senkrecht zu den Parallelen
function equationsConsistent(model, cut) {
  const nodes = new Map(model.nodes.map((n) => [n.id, n]));
  let worst = 0;
  for (const eq of cut.equations) {
    const m = cut.members.find((mm) => mm.bar === eq.bar);
    const sum = eq.terms.reduce((s, t) => s + (eq.type === 'M' ? t.moment : t.value), 0);
    worst = Math.max(worst, Math.abs(sum - eq.known), Math.abs(eq.value + eq.known / eq.unknown.coef));
    if (eq.type === 'M') {
      const lever = Math.abs((eq.point.x - m.x) * m.sin - (eq.point.z - m.z) * m.cos);
      worst = Math.max(worst, Math.abs(lever - eq.unknown.lever));
      for (const t of eq.terms) {
        const n = nodes.get(t.node);
        const lev = t.comp === 'x' ? Math.abs(n.z - eq.point.z) : Math.abs(n.x - eq.point.x);
        worst = Math.max(worst, Math.abs(lev - t.lever), Math.abs(Math.abs(t.moment) - t.force * t.lever));
      }
      // Die beiden anderen Stäbe gehen durch den Momentenpunkt
      for (const id of eq.point.bars) {
        const o = cut.members.find((mm) => mm.bar === id);
        worst = Math.max(worst, Math.abs((eq.point.x - o.x) * o.sin - (eq.point.z - o.z) * o.cos));
      }
    } else {
      for (const id of eq.parallel) {
        const o = cut.members.find((mm) => mm.bar === id);
        worst = Math.max(worst, Math.abs(o.cos * eq.normal.nx + o.sin * eq.normal.nz));
      }
    }
  }
  return worst;
}

function cutOk(model, result, cut) {
  return cut.ok && cut.mismatches.length === 0 && cut.values.every((v) => close(v.value, v.ref, 1e-9)) && equationsConsistent(model, cut) < 1e-9;
}

function trapezGroup() {
  const checks = [];
  const { model, expected } = example('trapez');
  const result = solveTruss(model);
  // Schnitt durch Obergurt S6 (3–0), Diagonale S8 (2–3), Untergurt S2 (2–4)
  const cut = ritterCut(model, result, [6, 8, 2]);
  checks.push({ ok: cut.ok && sameSet(cut.sides[0].nodes, [0, 1, 2]) && sameSet(cut.sides[1].nodes, [3, 4, 5, 6]), text: 'Trapez S6/S8/S2: trennt links {0, 1, 2} von rechts {3, 4, 5, 6}' });
  checks.push({ ok: cut.side === 0 && cut.sideReason === 'supportA' && cut.reactionSource === 'equilibrium' && !cut.trivial, text: 'Trapez: linker Teil mit Lager A gewählt (Kurs), Reaktion A aus ΣM' });
  const [e6, e8, e2] = [6, 8, 2].map((id) => cut.equations.find((e) => e.bar === id));
  checks.push({ ok: cut.equations.map((e) => e.type).join() === 'M,M,V', text: 'wie im Kurs zuerst die Momentengleichungen, danach ΣV (Diagonale)' });
  checks.push({ ok: e6.type === 'M' && e6.point.node === 2 && sameSet(e6.point.bars, [8, 2]) && close(e6.unknown.lever, 2.5) && close(e6.known, 60), text: 'S6: ΣM um Knoten 2 (Schnittpunkt S8/S2), Hebel 2.5 m, bekannte Momente 60 kNm' });
  checks.push({ ok: e8.type === 'V' && sameSet(e8.parallel, [6, 2]) && e8.normal.nx === 0 && e8.normal.nz === 1, text: 'S8: Gurte parallel → ΣV' });
  checks.push({ ok: e2.type === 'M' && e2.point.node === 3 && close(e2.unknown.lever, 2.5), text: 'S2: ΣM um Knoten 3 (Schnittpunkt S6/S8)' });
  checks.push({ ok: close(e6.value, expected.N[6]) && close(e8.value, expected.N[8]) && close(e2.value, expected.N[2]) && cutOk(model, result, cut), text: `Werte = Kern: S6 = ${e6.value.toFixed(4)}, S8 = ${e8.value.toFixed(4)}, S2 = ${e2.value.toFixed(4)} kN` });
  const terms = e6.terms;
  checks.push({ ok: terms.length === 3 && terms.some((t) => t.kind === 'reaction' && t.comp === 'z' && close(t.moment, 80) && t.sense === 1) && terms.some((t) => t.kind === 'load' && t.node === 0 && close(t.moment, -20) && t.sense === -1) && terms.some((t) => t.kind === 'load' && t.node === 2 && t.lever === 0 && t.sense === 0), text: 'S6: Glieder A_z · 4 ↻ (80), 10 · 2 ↺ (−20), Last an Knoten 2 ohne Hebel' });
  checks.push({ ok: cut.system && cut.system.eliminated === 2 && cut.system.solution.every((v, i) => close(v, result.N[model.bars.findIndex((b) => b.id === cut.bars[i])])), text: `3×3-System (Desktop): Momentenpunkt mit 2 Stäben ohne Hebel, Lösung = Kern (det ${cut.system ? cut.system.det.toFixed(4) : '–'})` });
  const other = ritterCut(model, result, [6, 8, 2], { side: 1 });
  checks.push({ ok: other.ok && other.side === 1 && other.sideReason === 'chosen' && cutOk(model, result, other), text: 'rechter Teil gewählt: gleiche Stabkräfte' });
  // Weitere Schnitte am Trapez
  for (const ids of [[6, 7, 1], [5, 9, 2], [5, 10, 3]]) {
    const c = ritterCut(model, result, ids);
    checks.push({ ok: cutOk(model, result, c), text: `Trapez S${ids.join('/S')}: Werte = Kern (${c.ok ? c.equations.map((e) => e.type).join('/') : c.error.code})` });
  }
  // Kurs Schnitt 1–1 durch D1 und U1 (2 Stäbe): Teil = Knoten A; U1 aus ΣM um Knoten 2 („20 kN · 2 m − U1 · 2,5 m = 0“),
  // D1 aus ΣV (U1 waagrecht fällt weg)
  const c11 = ritterCut(model, result, [0, 1]);
  const u1 = c11.ok ? c11.equations.find((e) => e.bar === 1) : null;
  const d1 = c11.ok ? c11.equations.find((e) => e.bar === 0) : null;
  checks.push({ ok: c11.ok && c11.sides[c11.side].nodes.join() === '1' && c11.sideReason === 'supportA' && u1.type === 'M' && u1.point.node === 0 && close(u1.unknown.lever, 2.5) && u1.terms.length === 1 && close(u1.terms[0].moment, 40) && u1.terms[0].sense === 1 && u1.unknown.sense === -1 && close(u1.value, 16) && d1.type === 'V' && close(d1.value, expected.N[0]) && c11.equations[0].bar === 1 && cutOk(model, result, c11) && c11.system.solution.every((v, i) => close(v, c11.values.find((x) => x.bar === [0, 1][i]).ref)), text: 'Schnitt 1–1 (D1, U1): ΣM um Knoten 2 → U1 = 40/2.5 = 16 kN, dann ΣV → D1 = −25.61 kN' });
  const sug = suggestCuts(model, result);
  checks.push({ ok: sug[0].number === 1 && sameSet(sug[0].bars, [0, 1]) && sameSet(sug[1].bars, [6, 7, 1]) && sameSet(sug[2].bars, [6, 8, 2]), text: `Vorschläge wie im Skript: 1–1 (D1, U1), 2–2 (O1, D2, U1), 3–3 (O1, D3, U2) – ${sug.slice(0, 3).map((c) => c.bars.join('/')).join(', ')}` });
  const fd1 = ritterForBar(model, result, 0);
  checks.push({ ok: fd1.ok && sameSet(fd1.cut.bars, [0, 1]) && fd1.equations.length === 1 && close(fd1.equations[0].value, expected.N[0]), text: 'ritterForBar(D1) nimmt den 2er-Schnitt 1–1' });
  return { title: 'Ritterschnitt: Trapezfachwerk (Kapitel 5)', checks };
}

function parallelGroup() {
  const checks = [];
  const { model, expected } = example('pruefung2-a1');
  const result = solveTruss(model);
  // Feld 2: Obergurt 101 (S2), Diagonale 109 (S12), Untergurt 105 (S4)
  const c2 = ritterCut(model, result, [2, 12, 4]);
  const byBar = (cut, id) => cut.equations.find((e) => e.bar === id);
  checks.push({ ok: cut2Ok(c2) && byBar(c2, 12).type === 'V' && byBar(c2, 2).point.node === 4 && byBar(c2, 4).point.node === 1, text: 'Feld 2: Diagonale über ΣV, Obergurt um Knoten 26 (id 4), Untergurt um Knoten 21 (id 1)' });
  function cut2Ok(c) {
    return c.ok && cutOk(model, result, c);
  }
  checks.push({ ok: close(byBar(c2, 2).value, expected.N[2]) && close(byBar(c2, 12).value, expected.N[12]) && close(byBar(c2, 4).value, expected.N[4]), text: `Feld 2 = Sollwerte: 101 = ${expected.N[2]}, 109 = ${expected.N[12].toFixed(4)}, 105 = ${expected.N[4]} kN` });
  const c3 = ritterCut(model, result, [6, 11, 9]);
  checks.push({ ok: cut2Ok(c3) && byBar(c3, 11).type === 'V' && close(byBar(c3, 11).value, expected.N[11]), text: `Feld 3: 102/111/106 = Kern, Diagonale 111 = ${expected.N[11].toFixed(4)} kN über ΣV` });
  checks.push({ ok: c3.side === 0 && c3.sideReason === 'supportA' && c3.reactionSource === 'equilibrium', text: 'Feld 3: linker Teil mit Lager A (Kurs), Reaktion A aus ΣM' });
  // Nur einzelne Stäbe mit Ritter (Prüfungsfrage)
  const only = ritterCut(model, result, [6, 11, 9], { only: 6 });
  checks.push({ ok: only.ok && only.only.join() === '6' && only.equations.length === 1 && only.equations[0].bar === 6 && only.values.length === 1 && cut2Ok(only), text: 'only: nur Obergurt 102 aus dem Schnitt rechnen (eine Gleichung)' });
  checks.push({ ok: ritterCut(model, result, [6, 11, 9], { only: [5] }).error.code === 'ritterOnly', text: 'only mit einem Stab ausserhalb des Schnitts → ritterOnly' });
  // Vorschläge: je Feld ein gerader Schnitt
  const sug = suggestCuts(model, result);
  checks.push({ ok: sug.length >= 4 && sug.slice(0, 4).every((s) => s.line), text: `Vorschläge: ${sug.length}, die ersten 4 mit gerader Schnittlinie` });
  checks.push({ ok: sug.some((s) => sameSet(s.bars, [2, 12, 4])) && sug.some((s) => sameSet(s.bars, [6, 11, 9])), text: 'Vorschläge enthalten die Feldschnitte 101/109/105 und 102/111/106' });
  const xs = sug.filter((s) => s.line).map((s) => (s.line.p.x + s.line.q.x) / 2);
  checks.push({ ok: xs.every((x, i) => i === 0 || x >= xs[i - 1] - 1e-9), text: 'Vorschläge von links nach rechts geordnet' });
  const field2 = sug.find((s) => sameSet(s.bars, [2, 12, 4]));
  checks.push({ ok: field2 && field2.bars.join() === '2,12,4' && field2.line.p.z > field2.line.q.z && barsCrossingLine(model, field2.line.p, field2.line.q).join() === '2,12,4', text: 'Schnittlinie des Vorschlags kreuzt genau diese 3 Stäbe (von oben nach unten: 101, 109, 105)' });
  checks.push({ ok: JSON.stringify(suggestCuts(model, result)) === JSON.stringify(sug), text: 'Vorschläge deterministisch' });
  const target = suggestCuts(model, result, { target: 12 });
  checks.push({ ok: target.length > 0 && target.every((s) => s.bars.includes(12)) && sameSet(target[0].bars, [2, 12, 4]), text: `Vorschläge für Stab 109 (id 12): ${target.length}, alle durch diesen Stab, zuerst der Feldschnitt` });
  checks.push({ ok: suggestCuts(model, result, { limit: 2 }).length === 2 && suggestCuts(model, result, { target: 999 }).length === 0, text: 'Vorschläge begrenzt (limit), unbekannter Zielstab → keine' });
  checks.push({ ok: sug.every((s, i) => s.number === i + 1), text: 'Vorschläge fortlaufend nummeriert (Schnitt 1–1, 2–2 …)' });
  return { title: 'Ritterschnitt: Parallelgurtträger (Prüfung 2, Aufgabe 1)', checks };
}

function lineGroup() {
  const checks = [];
  const { model } = example('pruefung2-a1');
  checks.push({ ok: barsCrossingLine(model, { x: 3.75, z: -1 }, { x: 3.75, z: 3.5 }).join() === '4,12,2', text: 'senkrechte Linie in Feld 2 von unten nach oben: Untergurt, Diagonale, Obergurt' });
  checks.push({ ok: barsCrossingLine(model, [3.75, 3.5], [3.75, -1]).join() === '2,12,4', text: 'gleiche Linie von oben nach unten (Punkte als [x, z])' });
  checks.push({ ok: barsCrossingLine(model, { x: 3.75, z: 1 }, { x: 3.75, z: 3.5 }).join() === '12,2', text: 'kurze Linie: nur die gekreuzten Stäbe' });
  // Linie genau durch Knoten 21 (id 1, x = 2.5): Stäbe, die dort enden, zählen nicht
  const through = barsCrossingLine(model, { x: 2.5, z: 3 }, { x: 2.5, z: -1 });
  checks.push({ ok: !through.includes(0) && !through.includes(2) && !through.includes(3) && through.join() === '', text: 'Linie entlang des Pfostens durch Knoten: kein Stab gekreuzt' });
  checks.push({ ok: barsCrossingLine(model, { x: 1, z: 1 }, { x: 1, z: 1 }).length === 0, text: 'Linie der Länge 0 → keine Stäbe' });
  const t = example('trapez').model;
  const ids = barsCrossingLine(t, { x: 5, z: 3 }, { x: 5, z: -0.5 });
  const rt = solveTruss(t);
  checks.push({ ok: ids.join() === '6,8,2' && ritterCut(t, rt, ids).ok, text: 'Trapez: gezogene Linie bei x = 5 m → S6, S8, S2 → gültiger Ritterschnitt' });
  return { title: 'Ritterschnitt: Schnittlinie aus der Skizze (barsCrossingLine)', checks };
}

function invalidGroup() {
  const checks = [];
  const { model } = example('trapez');
  const result = solveTruss(model);
  const code = (cut) => (cut.ok ? 'ok' : cut.error.code);
  checks.push({ ok: code(ritterCut(model, result, [6])) === 'ritterCount' && ritterCut(model, result, [6]).error.params.count === 1 && code(ritterCut(model, result, [1, 2, 3, 4])) === 'ritterCount' && code(ritterCut(model, result, null)) === 'ritterCount', text: 'nicht 2 oder 3 Stäbe → ritterCount' });
  checks.push({ ok: code(ritterCut(model, result, [6, 8])) === 'ritterNoSeparation', text: '2 Stäbe, die nicht trennen → ritterNoSeparation' });
  checks.push({ ok: code(ritterCut(model, result, [6, 6, 2])) === 'ritterBars' && code(ritterCut(model, result, [6, 8, 99])) === 'ritterBars', text: 'doppelter oder unbekannter Stab → ritterBars' });
  checks.push({ ok: code(ritterCut(model, result, [1, 2, 3])) === 'ritterNoSeparation' && code(ritterCut(model, result, [0, 1, 5])) === 'ritterNoSeparation', text: 'Stäbe trennen das Fachwerk nicht → ritterNoSeparation' });
  // Alle drei Stäbe am Knoten 0 (2, 2.5): schneiden sich in diesem Punkt
  checks.push({ ok: code(ritterCut(model, result, [0, 6, 7])) === 'ritterNode', text: 'drei Stäbe um einen Knoten → ritterNode (Knotengleichgewicht, kein Ritterschnitt)' });
  // Review 1: Stern mit Rundungsrauschen (Raster 1.2 m) – früher „gültig“ mit falschen Werten
  const star = makeModel({ nodes: [[0, 0], [0, 3.6], [3.6, 3.6], [1.2, 2.4]], bars: [[0, 3], [1, 3], [2, 3], [0, 1], [1, 2]], supports: [[0, 'fest', 'unten'], [2, 'los', 'unten']], loads: [[3, 10, 270]] });
  const rstar = solveTruss(star);
  const starFor = ritterForBar(star, rstar, 1);
  checks.push({ ok: code(ritterCut(star, rstar, [0, 1, 2])) === 'ritterNode' && !suggestCuts(star, rstar).some((c) => c.bars.length === 3 && [0, 1, 2].every((id) => c.bars.includes(id))) && starFor.ok && close(starFor.equations[0].value, rstar.N[1]), text: `Stern um Knoten 4: ritterNode, nicht vorgeschlagen; ritterForBar(S2) = ${starFor.ok ? starFor.equations[0].value.toFixed(3) : '?'} kN = Kern` });
  // Drei Stäbe zwischen zwei Teilen, Wirkungslinien durch einen Punkt (4/1) ausserhalb; Koordinaten mit Rauschen
  const f = 0.3;
  const fan = makeModel({ nodes: [[0, 0], [0, 1], [0, 2], [-1, 1], [2, 0.5], [2, 1], [2, 1.5], [2.5, 2]].map(([x, z]) => [f * x + 0.1, f * z + 0.7]), bars: [[0, 1], [1, 2], [0, 3], [3, 2], [1, 3], [4, 5], [5, 6], [4, 7], [6, 7], [5, 7], [0, 4], [1, 5], [2, 6]], supports: [[3, 'fest', 'unten'], [7, 'los', 'unten']], loads: [[6, 10, 270]] });
  checks.push({ ok: code(ritterCut(fan, solveTruss(fan), [10, 11, 12])) === 'ritterConcurrent', text: 'drei Stäbe zwischen zwei Teilen, Wirkungslinien durch einen Punkt (mit Rundungsrauschen) → ritterConcurrent' });
  // Zwei starre Dreiecke, durch drei senkrechte Stäbe verbunden
  const ladder = makeModel({ nodes: [[0, 0], [1, 0], [2, 0], [1, -1], [0, 2], [1, 2], [2, 2], [1, 3]], bars: [[0, 1], [1, 2], [0, 3], [3, 2], [1, 3], [4, 5], [5, 6], [4, 7], [7, 6], [5, 7], [0, 4], [1, 5], [2, 6]], supports: [[3, 'fest', 'unten'], [2, 'los', 'unten']], loads: [[7, 10, 270]] });
  checks.push({ ok: code(ritterCut(ladder, solveTruss(ladder), [10, 11, 12])) === 'ritterParallel', text: 'drei parallele Stäbe → ritterParallel' });
  // Zwei Schnittstäbe auf derselben Geraden z = 0
  const coll = makeModel({ nodes: [[0, 0], [1, 0], [2, 0], [3, 0], [1.5, 2], [1.5, 1]], bars: [[0, 4], [4, 3], [1, 2], [1, 5], [2, 5], [0, 1], [2, 3], [4, 5]], supports: [[0, 'fest', 'unten'], [3, 'los', 'unten']], loads: [[4, 10, 270]] });
  checks.push({ ok: code(ritterCut(coll, solveTruss(coll), [5, 6, 7])) === 'ritterCollinear', text: 'zwei Schnittstäbe auf einer Geraden → ritterCollinear' });
  // Gültiger Schnitt, aber das Fachwerk ist nicht lösbar (labil)
  const sq = makeModel({ nodes: [[0, 0], [2, 0], [4, 0], [0, 2], [2, 2], [4, 2]], bars: [[0, 1], [1, 2], [3, 4], [4, 5], [0, 3], [1, 4], [2, 5], [0, 4]], supports: [[0, 'fest', 'unten'], [2, 'los', 'unten']], loads: [[4, 10, 270]] });
  const rsq = solveTruss(sq);
  checks.push({ ok: !rsq.ok && code(ritterCut(sq, rsq, [0, 2, 7])) === 'ritterNoResult', text: `gültiger Schnitt, Fachwerk ${rsq.status} → ritterNoResult` });
  checks.push({ ok: suggestCuts(sq, rsq).length === 0, text: 'ohne Lösung keine Vorschläge' });
  return { title: 'Ritterschnitt: ungültige Schnitte', checks };
}

function allExamplesGroup() {
  const checks = [];
  let total = 0;
  let bad = 0;
  let straight = 0;
  let sideOk = 0;
  let single = 0;
  let singleBad = 0;
  for (const ex of EXAMPLES) {
    const result = solveTruss(ex.model);
    const sug = suggestCuts(ex.model, result);
    const aIndex = supportLetters(ex.model).indexOf('A');
    for (const s of sug) {
      total++;
      if (s.line) straight++;
      const cut = ritterCut(ex.model, result, s.bars);
      if (!cutOk(ex.model, result, cut)) bad++;
      // Kurs: gerechnet wird am Teil mit Lager A
      // Kurs: Teil mit Lager A; bei deutlich weniger Gliedern am anderen Teil dieser (shorter)
      const other = cut.ok ? cut.sides[1 - cut.side] : null;
      if (cut.ok && ((cut.sideReason === 'supportA' && cut.sides[cut.side].supports.includes(aIndex))
        || (cut.sideReason === 'shorter' && other.supports.includes(aIndex) && other.terms - cut.sides[cut.side].terms >= 2)
        || (cut.sideReason === 'reactions' && cut.reactionSource === 'none'))) sideOk++;
      if (cut.ok && cut.system === null && cut.bars.length === 3) bad++;
    }
    // „Nur dieser Stab“: jeder Stab, durch den ein Schnitt geht
    for (const bar of ex.model.bars) {
      if (!sug.some((s) => s.bars.includes(bar.id))) continue;
      single++;
      const one = ritterForBar(ex.model, result, bar.id);
      if (!(one.ok && one.equations.length === 1 && one.equations[0].bar === bar.id && cutOk(ex.model, result, one))) singleBad++;
    }
  }
  checks.push({ ok: total >= 30 && bad === 0, text: `${EXAMPLES.length} Beispiele: ${total} vorgeschlagene Schnitte, alle gültig und = Kern (${bad} Fehler)` });
  checks.push({ ok: straight >= total * 0.8, text: `${straight} von ${total} mit gerader Schnittlinie` });
  checks.push({ ok: sideOk === total, text: `Teil mit Lager A, ausser der andere Teil ist deutlich kürzer bzw. braucht keine Lagerkräfte – ${sideOk}/${total}` });
  checks.push({ ok: single > 50 && singleBad === 0, text: `ritterForBar: ${single} Stäbe einzeln mit ihrem Drehpunkt gerechnet = Kern (${singleBad} Fehler)` });
  return { title: 'Ritterschnitt: Vorschläge an allen Beispielen', checks };
}

// Prüfungsvorbereitung „Var. Ritter“ (kurs-fachwerke.md §3.4): 35 (DP 23), 40 (ΣV), 33 (DP 25)
function courseGroup() {
  const checks = [];
  const ex = example('vorb2-pruefung');
  if (!ex) return { title: 'Ritterschnitt: Prüfungsvorbereitung (Var. Ritter)', checks: [{ ok: false, text: 'Beispiel vorb2-pruefung fehlt' }] };
  const { model } = ex;
  const result = solveTruss(model);
  const byName = (name) => model.bars.find((b) => b.name === name).id;
  const nodeName = (id) => (id === null ? '–' : model.nodes.find((n) => n.id === id).name);
  for (const [bar, kind, dp] of [['35', 'M', '23'], ['40', 'V', null], ['33', 'M', '25']]) {
    const c = ritterForBar(model, result, byName(bar));
    const eq = c.ok ? c.equations[0] : null;
    const value = ex.course && ex.course.N ? ex.course.N[bar] : undefined;
    checks.push({ ok: c.ok && eq.type === kind && (dp === null || nodeName(eq.point.node) === dp) && c.mismatches.length === 0 && (value === undefined || Math.abs(eq.value - value) < 0.05 * Math.max(1, Math.abs(value))), text: `Stab ${bar}: ${kind === 'M' ? `ΣM um DP ${dp}` : 'ΣV (parallele Gurte)'} → ${c.ok ? eq.value.toFixed(2) : c.error.code} kN (Kurs ${value})` });
  }
  checks.push({ ok: ritterForBar(model, result, 999).error.code === 'ritterBars', text: 'ritterForBar mit unbekanntem Stab → ritterBars' });
  // Ein Stab ohne 3er-Schnitt (Dreieck)
  // Seitenwahl (Review 14): Stab 35 – Teil mit A hätte 6 Glieder, der Kragarm 2
  const id35 = byName('35');
  const auto35 = ritterForBar(model, result, id35);
  const a35 = ritterCut(model, result, auto35.cut.bars, { side: 'A', only: id35 });
  const list35 = ritterCut(model, result, auto35.cut.bars, { side: a35.sides[a35.side].nodes.slice(0, 1), only: id35 });
  checks.push({ ok: auto35.sideReason === 'shorter' && auto35.sides[auto35.side].terms < auto35.sides[1 - auto35.side].terms && auto35.sideA === 1 - auto35.side && a35.sideReason === 'supportA' && a35.side === auto35.sideA && list35.side === a35.side && list35.sideReason === 'chosen' && close(a35.equations[0].value, auto35.equations[0].value), text: `Stab 35: kürzerer Teil (${auto35.sides[auto35.side].terms} statt ${auto35.sides[1 - auto35.side].terms} Glieder, sideReason shorter); side 'A' und Knotenliste wählen den Teil mit A, gleicher Wert` });
  // Nicht einfaches Fachwerk: Stab ohne 2er- oder 3er-Schnitt
  const cx = makeModel({ nodes: [[0, 0], [6, 0], [3, 5], [1.5, 1], [4, 1.2], [3.4, 3]], bars: [[0, 1], [1, 2], [2, 0], [3, 4], [4, 5], [5, 3], [0, 3], [1, 4], [2, 5]], supports: [[0, 'fest', 'unten'], [1, 'los', 'unten']], loads: [[2, 10, 270]] });
  checks.push({ ok: ritterForBar(cx, solveTruss(cx), 0).error.code === 'ritterNoCut', text: 'Stab ohne Schnitt mit 2 oder 3 Stäben → ritterNoCut' });
  return { title: 'Ritterschnitt: Prüfungsvorbereitung (Var. Ritter) und ritterForBar', checks };
}

function randomGroup() {
  const checks = [];
  let cuts = 0;
  let bad = 0;
  let withLine = 0;
  let withCuts = 0;
  let triangles = 0;
  let trusses = 0;
  const count = (model, sug) => {
    if (sug.length) withCuts++;
    if (model.nodes.length === 3 && sug.length === 0) triangles++;
    if (sug.some((s) => s.line)) withLine++;
  };
  for (let seed = 1; seed <= 100; seed++) {
    const model = randomTruss(seed);
    const result = solveTruss(model);
    if (!result.ok) continue;
    trusses++;
    const sug = suggestCuts(model, result, { limit: 6 });
    count(model, sug);
    for (const s of sug) {
      cuts++;
      if (!cutOk(model, result, ritterCut(model, result, s.bars))) bad++;
    }
  }
  for (let i = 1; i <= 60; i++) {
    const model = fromBb2d(genProject(i * 7919).project).model;
    const result = solveTruss(model);
    if (!result.ok) continue;
    trusses++;
    const sug = suggestCuts(model, result, { limit: 6 });
    count(model, sug);
    for (const s of sug) {
      cuts++;
      if (!cutOk(model, result, ritterCut(model, result, s.bars))) bad++;
    }
  }
  checks.push({ ok: trusses === 160 && cuts > 300 && bad === 0, text: `${trusses} Zufallsfachwerke (randomTruss, Desktop-Generator): ${cuts} Schnitte, alle = Kern (${bad} Fehler)` });
  checks.push({ ok: withLine === withCuts && withCuts + triangles === trusses, text: `jedes Zufallsfachwerk mit Ritterschnitt hat einen geraden (${withLine}/${withCuts}); ${triangles} Dreiecke ohne 3er-Schnitt` });
  return { title: 'Ritterschnitt: Zufallsfachwerke gegen den Kern', checks };
}

function messageGroup() {
  const checks = [];
  const codes = ['ritterCount', 'ritterNode', 'ritterBars', 'ritterNoSeparation', 'ritterParallel', 'ritterCollinear', 'ritterConcurrent', 'ritterNoResult', 'ritterOnly', 'ritterNoCut'];
  const params = { count: 2, barIds: [3, 4, 5], nodeId: 7, node: '8' };
  const texts = {};
  for (const language of ['de', 'en']) {
    setLanguage(language, { store: false });
    texts[language] = codes.map((code) => (MESSAGES[code] ? messageText({ code, params }) : ''));
  }
  setLanguage('de', { store: false });
  codes.forEach((code, i) => {
    const de = texts.de[i];
    const en = texts.en[i];
    checks.push({ ok: !!de && !!en && de !== en && !/undefined|NaN/.test(de + en), text: `Meldung ${code}: DE „${de.slice(0, 60)}…“ / EN „${en.slice(0, 60)}…“` });
  });
  checks.push({ ok: lang() === 'de', text: 'Sprache nach dem Test wieder Deutsch' });
  const { model } = example('pruefung2-a1');
  const err = ritterCut(model, solveTruss(model), [0, 2, 4]).error;
  checks.push({ ok: err.code === 'ritterNoSeparation' && err.params.bars.join() === '100,101,105' && err.params.barIds.join() === '0,2,4' && messageText(err).includes('100, 101, 105'), text: `Meldung mit Stabnamen: „${messageText(err)}“` });
  return { title: 'Ritterschnitt: Meldungen DE/EN', checks };
}

export function testGroups() {
  return [trapezGroup(), parallelGroup(), lineGroup(), invalidGroup(), allExamplesGroup(), courseGroup(), randomGroup(), messageGroup()];
}
