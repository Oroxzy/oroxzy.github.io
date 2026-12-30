// Tests für die mehrfach verankerte Baugrubenwand (anchored-wall.js) und ihren Anschluss an sheet-pile.js, model.js und
// die Meldungen. Der Durchlaufträger wird gegen Tafelwerte (gleiche Felder, Dreieckslast, Kragarm) und gegen ein zweites
// Verfahren geprüft (Steifigkeitsmatrix mit Balkenelementen, unten in dieser Datei), die Lastfiguren gegen das Beispiel 1
// aus FHWA GEC 4 (Ground Anchors and Anchored Systems, FHWA-IF-99-015, öffentlich). Alle übrigen Beispiele sind eigene.
import {
  addLoads, anchorErrors, clipLoads, computeAnchoredWall, loadFigure, loadForce, loadMoment, momentLine, solveBeam,
  LOAD_FACTOR, MAX_ANCHORS, OVERDIG, PASSIVE_FACTOR, TOE_FACTOR, activeLoads, softerBelow, wallKah,
} from './anchored-wall.js';
import { computeEarthPressure } from './earth-pressure.js';
import { computeSheetPile, solveSheetPileDepth } from './sheet-pile.js';
import { emptyModel, sanitizeModel, inputIssues, isBeamWall, defaultModel, suggestAnchors, resizeAnchors, defaultAnchorCount } from './model.js';
import { message, fieldPathText } from './messages.js';
import './messages-sheet.js';
import { setLanguage, lang } from './i18n.js';
import { sheetSolution } from './solution-sheet.js';
import { drawSketch } from './solution-sketch.js';
import { drawFigure } from './figure.js';
import { sheetHtml, statusOf, refreshRecent, contentKey } from './app.js';
import { termsFor } from './terms.js';
import { fixed } from '../shared/format.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });
const near = (a, b, tol = 1e-6) => typeof a === 'number' && typeof b === 'number' && Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;
const nearAll = (a, b, tol) => a.length === b.length && a.every((v, i) => near(v, b[i], tol));
const f = (v, d = 3) => (Array.isArray(v) ? v.map((x) => f(x, d)).join(' / ') : typeof v === 'number' && Number.isFinite(v) ? v.toFixed(d) : String(v));
const codes = (list) => (list || []).map((item) => item.code);
const has = (r, code) => codes(r.errors).includes(code) || codes(r.warnings).includes(code);

const text = (code, params = {}) => message({ code, params });

const layer = (id, h, gamma, phi, c = 0, side = 'active') => ({ id, side, h, gamma, phi, c, ME: null });
const GROUND = [layer(0, 3, 21, 35), layer(1, 4, 19.5, 27.5), layer(2, 20, 22, 37.5)];
// Eigenes Beispiel: 9 m tief, Kies über Silt über Moräne, Grundwasser auf 4 m, drei Ankerlagen
function wall(changes = {}, sheet = {}, layers = GROUND) {
  const m = emptyModel();
  Object.assign(m, { mode: 'sheetPile', H: 9, T: 4, q: 10, gws: 4, delta: '1/3', alpha: 0, beta: 0 }, changes);
  m.layers = layers.map((l) => ({ ...l }));
  Object.assign(m.sheetPile, { anchored: true, method: 'beam', anchors: [1.5, 4.5, 7.5] }, sheet);
  return m;
}
const uniform = (p, l) => [{ z0: 0, z1: l, p0: p, p1: p }];

// Zweites Verfahren: Balkenelemente mit zwei Unbekannten je Knoten, Last als Knotenkräfte des beidseitig eingespannten
// Elements, Auflager gehalten. Rückgabe { reactions, M: Stützmomente }
function stiffness(supports, loads, per = 12) {
  const cuts = new Set([0, ...supports]);
  for (const s of loads) { cuts.add(s.z0); cuts.add(s.z1); }
  const base = [...cuts].sort((a, b) => a - b);
  const nodes = [base[0]];
  for (let i = 1; i < base.length; i++) for (let k = 1; k <= per; k++) if (base[i] - base[i - 1] > 1e-9) nodes.push(base[i - 1] + ((base[i] - base[i - 1]) * k) / per);
  const size = 2 * nodes.length;
  const K = Array.from({ length: size }, () => new Float64Array(size));
  const F = new Float64Array(size);
  const elements = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i];
    const b = nodes[i + 1];
    const l = b - a;
    const s = loads.find((item) => (a + b) / 2 > item.z0 && (a + b) / 2 < item.z1);
    const p = (z) => (s ? s.p0 + ((s.p1 - s.p0) * (z - s.z0)) / (s.z1 - s.z0) : 0);
    const pa = p(a);
    const pb = p(b);
    const k = [[12, 6 * l, -12, 6 * l], [6 * l, 4 * l * l, -6 * l, 2 * l * l], [-12, -6 * l, 12, -6 * l], [6 * l, 2 * l * l, -6 * l, 4 * l * l]].map((row) => row.map((v) => v / l ** 3));
    const load = [(l * (7 * pa + 3 * pb)) / 20, (l * l * (3 * pa + 2 * pb)) / 60, (l * (3 * pa + 7 * pb)) / 20, (-l * l * (2 * pa + 3 * pb)) / 60];
    const at = [2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 3];
    at.forEach((r, m) => { F[r] += load[m]; at.forEach((c, n) => { K[r][c] += k[m][n]; }); });
    elements.push({ i, k, load, at });
  }
  const held = supports.map((z) => 2 * nodes.findIndex((x) => Math.abs(x - z) < 1e-9));
  const free = [...Array(size).keys()].filter((d) => !held.includes(d));
  const A = free.map((r) => [...free.map((c) => K[r][c]), F[r]]);
  for (let i = 0; i < A.length; i++) {
    let p = i;
    for (let r = i + 1; r < A.length; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]];
    for (let r = i + 1; r < A.length; r++) {
      const q = A[r][i] / A[i][i];
      if (q) for (let c = i; c <= A.length; c++) A[r][c] -= q * A[i][c];
    }
  }
  const x = new Float64Array(size);
  for (let i = A.length - 1; i >= 0; i--) {
    let v = A[i][A.length];
    for (let c = i + 1; c < A.length; c++) v -= A[i][c] * x[free[c]];
    x[free[i]] = v / A[i][i];
  }
  const reactions = held.map((d) => F[d] - K[d].reduce((sum, v, c) => sum + v * x[c], 0));
  // Moment links des Auflagers aus dem Element darüber (am obersten ohne Kragarm: 0)
  const M = held.map((d) => {
    const e = elements[d / 2 - 1];
    return e ? -(e.k[3].reduce((sum, v, n) => sum + v * x[e.at[n]], 0) - e.load[3]) : 0;
  });
  return { reactions, M };
}

function beamGroup() {
  const checks = [];
  const table = [
    [2, [0.375, 1.25, 0.375], [0, -0.125, 0], [9 / 128, 9 / 128]],
    [3, [0.4, 1.1, 1.1, 0.4], [0, -0.1, -0.1, 0], [0.08, 0.025, 0.08]],
    [4, [11 / 28, 32 / 28, 26 / 28, 32 / 28, 11 / 28], [0, -3 / 28, -2 / 28, -3 / 28, 0], [0.0771683, 0.0363520, 0.0363520, 0.0771683]],
  ];
  for (const [n, A, M, span] of table) {
    const b = solveBeam(Array.from({ length: n + 1 }, (_, i) => i * 3), uniform(7, 3 * n));
    checks.push(check(nearAll(b.reactions.map((v) => v / 21), A, 1e-9) && nearAll(b.M.map((v) => v / 63), M, 1e-9) && nearAll(b.spans.map((s) => s.Mmax / 63), span, 1e-6),
      `${n} gleiche Felder, Gleichlast: Tafelwerte (${f(b.reactions.map((v) => v / 21), 4)})`));
  }
  const tri = solveBeam([0, 6], [{ z0: 0, z1: 6, p0: 0, p1: 10 }]);
  checks.push(check(nearAll(tri.reactions, [10, 20], 1e-9) && near(tri.max.M, 360 / (9 * Math.sqrt(3)), 1e-9) && near(tri.max.z, 6 / Math.sqrt(3), 1e-9), `Dreieckslast: 10 / 20, M = q·l²/(9·√3) bei l/√3 (${f(tri.max.M)})`));
  const arm = solveBeam([2, 8], uniform(5, 8));
  checks.push(check(near(arm.M[0], -10, 1e-9) && nearAll(arm.reactions, [40 * 4 / 6, 40 * 2 / 6], 1e-9), 'Kragarm oben: Stützmoment −p·a²/2, Auflagerkräfte aus dem Gleichgewicht'));
  const loads = [{ z0: 0, z1: 1.7, p0: 3, p1: 9 }, { z0: 1.7, z1: 5, p0: 12, p1: 12 }, { z0: 5, z1: 9.4, p0: 20, p1: 4 }];
  const supports = [1.1, 3.4, 4.6, 8, 9.4];
  const a = solveBeam(supports, loads);
  const b = stiffness(supports, loads);
  checks.push(check(nearAll(a.reactions, b.reactions, 1e-4) && nearAll(a.M, b.M, 1e-4), `Ungleiche Felder, Sprünge und Knicke: gleich wie mit Balkenelementen (${f(a.reactions, 2)} gegen ${f(b.reactions, 2)})`));
  checks.push(check(near(a.reactions.reduce((s, v) => s + v, 0), loadForce(loads), 1e-9), 'Summe der Auflagerkräfte = Last'));
  let biggest = 0;
  for (let z = 0; z <= 9.4; z += 0.001) biggest = Math.max(biggest, Math.abs(a.moment(z)));
  checks.push(check(near(biggest, Math.abs(a.max.M), 1e-3) && near(a.moment(a.max.z), a.max.M, 1e-9), `Grösstes Moment = grösster Wert der Momentenlinie (${f(biggest)})`));
  checks.push(check(near(a.moment(9.4), 0, 1e-9) && a.supports.every((z, i) => near(a.moment(z), a.M[i], 1e-9)), 'Momentenlinie trifft alle Stützmomente, am Fuss null'));
  // unten über das letzte Auflager hinaus (Wand ohne Fussauflager, 25.12.2026)
  const both = solveBeam([1, 5], uniform(10, 8));
  checks.push(check(nearAll(both.reactions, [80 * (5 - 4) / 4, 80 * (4 - 1) / 4], 1e-9) && nearAll(both.M, [-5, -45], 1e-9) && near(both.moment(6), -20, 1e-9) && near(both.moment(8), 0, 1e-9),
    `Kragarm oben und unten: Momente um die Auflager, −p·a²/2 (${f(both.reactions, 2)}; ${f(both.M, 2)})`));
  for (const held2 of [[1.1, 3.4, 4.6, 8], [0, 3.4, 8], [2, 4.6, 6, 7.1, 8.8], [1.7, 5]]) {
    const own = solveBeam(held2, loads);
    const other = stiffness(held2, loads);
    checks.push(check(nearAll(own.reactions, other.reactions, 1e-4) && nearAll(own.M, other.M, 1e-4), `Kragarm unten, Auflager ${held2.join('/')}: gleich wie mit Balkenelementen (${f(own.reactions, 2)} gegen ${f(other.reactions, 2)})`));
  }
  return { title: 'Mehrfach verankert: Durchlaufträger', checks };
}

function loadGroup() {
  const checks = [];
  const mixed = [{ z0: 0, z1: 4, p0: -10, p1: 30 }];
  checks.push(check(near(loadForce(clipLoads(mixed, 0, 4)), 45, 1e-9) && clipLoads(mixed, 0, 4)[0].z0 === 1, 'Rechnerischer Zug fällt weg: nur das Dreieck ab 1 m'));
  checks.push(check(near(loadMoment(uniform(4, 5), 5), 50, 1e-9) && near(loadMoment([{ z0: 0, z1: 6, p0: 0, p1: 10 }], 6), 60, 1e-9), 'Moment einer Last um einen Punkt darunter'));
  const sum = addLoads([{ segs: uniform(4, 5) }, { segs: [{ z0: 2, z1: 5, p0: 0, p1: 6 }], f: 2 }], 0, 5);
  checks.push(check(sum.length === 2 && near(sum[1].p1, 16, 1e-9) && near(loadForce(sum), 38, 1e-9), 'Zwei Lasten mit Faktor zusammengezählt, am Knick geteilt'));
  for (const [figure, h, zs] of [['rect', 9, [1.5, 4.5]], ['trap', 9, [1.5, 4.5, 7.5]], ['trap', 6, [1.2]], ['trap', 5, [0, 4]]]) {
    const l = loadFigure(figure, 200, h, zs);
    checks.push(check(near(loadForce(l.segs), 200, 1e-9) && near(l.segs[0].z0, 0) && near(l.segs[l.segs.length - 1].z1, h, 1e-9), `Lastfigur ${figure}, h = ${h} m, Anker ${zs.join('/')}: Summe bleibt 200 kN/m`));
  }
  // FHWA GEC 4, Beispiel 1: H = 10 m, φ = 33°, γ = 18, Anker 2.5 und 6.25 m, Auflast 11 kPa; veröffentlicht: Anker 168 und
  // 172, Fuss 37 kN/m, M 76 kNm/m (vereinfachte Einflussflächen, darum ± 6 kN/m)
  const Ka = Math.tan((28.5 * Math.PI) / 180) ** 2;
  const items = (figure) => addLoads([{ segs: loadFigure(figure, 0.65 * Ka * 18 * 100, 10, [2.5, 6.25]).segs }, { segs: uniform(Ka * 11, 10) }], 0, 10);
  const us = solveBeam([2.5, 6.25, 10], items('trap'));
  checks.push(check(near(us.reactions[0], 168, 7) && near(us.reactions[1], 172, 7) && near(us.reactions[2], 37, 7) && near(Math.abs(us.max.M), 76, 1), `FHWA GEC 4, Beispiel 1 mit Trapez: ${f(us.reactions, 0)} kN/m, M ${f(us.max.M, 0)} kNm/m`));
  const box = solveBeam([2.5, 6.25, 10], items('rect'));
  checks.push(check(box.reactions[1] < us.reactions[1] - 20 && box.reactions[0] > us.reactions[0], 'Das Rechteck gibt der unteren Lage weniger als das Trapez: darum zählt der grössere Wert aus beiden'));
  return { title: 'Mehrfach verankert: Lastfiguren', checks };
}

function stageGroup() {
  const checks = [];
  for (const [name, m] of [['Beispiel', wall()], ['Fuss in der Sohle', wall({}, { foot: 'sole' })], ['Kohäsion', wall({}, {}, [layer(0, 30, 20, 25, 12)])], ['ohne Wasser, γ_G 1.35', wall({ gws: null }, { gammaG: 1.35 })],
    ['eine Lage', wall({ H: 5 }, { anchors: [1.2] })], ['fünf Lagen', wall({ H: 12, T: 6 }, { anchors: [1, 3, 5.2, 7.5, 10] })], ['eigene passive Schichten', wall({}, {}, [...GROUND, layer(3, 2, 18, 28, 0, 'passive'), layer(4, 20, 21, 34, 0, 'passive')])]]) {
    const r = computeAnchoredWall(m);
    const beams = r.stages.filter((s) => s.kind === 'beam');
    checks.push(check(r.ok && r.stages.length === 1 + 2 * m.sheetPile.anchors.length, `${name}: Voraushub und je Ankerlage beide Lastfiguren (${codes(r.errors).join(', ') || r.stages.length})`));
    checks.push(check(beams.every((s) => near(s.sumLoad, s.sumReact, 1e-6)), `${name}: Kräfte im Gleichgewicht in jedem Bauzustand`));
    checks.push(check(beams.every((s) => near(s.beam.moment(s.zFoot), 0, 1e-6) && near(loadForce(s.soil), r.gammaG * r.factor * s.E, 1e-6)), `${name}: Moment am Fuss null, umgelagerter Druck = γ_G·f·E_ah`));
    checks.push(check(beams.every((s) => { const b = stiffness(s.beam.supports, s.loads, 6); return nearAll(s.beam.reactions, b.reactions, 1e-3) && nearAll(s.beam.M, b.M, 1e-3); }), `${name}: Auflagerkräfte und Stützmomente gleich wie mit Balkenelementen`));
    checks.push(check(r.maxA.every((a) => beams.every((s) => { const x = s.anchors.find((i) => i.nr === a.nr); return !x || x.A <= a.A + 1e-9; })) && r.stages.every((s) => Math.abs(s.M) <= r.M + 1e-9) && r.A === Math.max(...r.maxA.map((a) => a.A)), `${name}: Hüllwerte sind die grössten aus allen Zuständen`));
    // Einbindetiefe: Momente um z_0 (Lastnullpunkt) bzw. Kräfte bis z_0 (Sohle) im Gleichgewicht, von Hand nachgerechnet
    // mit den Drücken aus earth-pressure.js (Mittelpunktsregel) statt mit den Stücken des Rechenkerns
    const zero = m.sheetPile.foot !== 'sole';
    const own = m.layers.some((l) => l.side === 'passive'); // eigene passive Schichten beginnen erst unter der endgültigen Sohle
    for (const s of beams.filter((x) => (!own || x.last) && x.B > 1e-6 && x.support.D0 > x.zFoot + 1e-6)) {
      const ep = computeEarthPressure({ ...m, H: s.h, T: s.support.D0 - s.h + 0.5, gws: m.gws === null ? null : m.gws });
      const at = (parts, z) => { const p = parts.find((q) => z >= q.top - 1e-12 && z <= q.bottom + 1e-12); return p ? Math.max(0, p.pTop + ((p.pBottom - p.pTop) * (z - p.top)) / (p.bottom - p.top)) : 0; };
      const w = m.gws === null ? 0 : 10 * Math.max(0, s.h - m.gws);
      let force = 0;
      let moment = 0;
      const steps = 4000;
      const dz = (s.support.D0 - s.zFoot) / steps;
      for (let i = 0; i < steps; i++) {
        const z = s.zFoot + (i + 0.5) * dz;
        const p = at(ep.passive.parts, z) / PASSIVE_FACTOR - r.gammaG * (at(ep.active.parts, z) + w);
        force += p * dz;
        moment += p * (s.support.D0 - z) * dz;
      }
      const cohesive = m.layers.some((l) => l.c > 0); // dort zählt der Mindesterddruck je Tiefe, siehe unten
      if (zero) checks.push(check((cohesive || near(moment, s.B * (s.support.D0 - s.zFoot), 0.02 + 1e-3 * moment)) && near(s.support.MR, s.support.MS, 1e-3), `${name}, Zustand ${s.nr} ${s.figure}: Momente um z_0 = ${f(s.support.D0, 2)} m im Gleichgewicht (${f(moment, 1)} / ${f(s.B * (s.support.D0 - s.zFoot), 1)})`));
      else checks.push(check(near(force, s.B, 0.02 + 1e-3 * s.B) && near(s.support.R, s.support.S, 1e-3), `${name}, Zustand ${s.nr} ${s.figure}: Kräfte bis z_0 = ${f(s.support.D0, 2)} m im Gleichgewicht (${f(force, 1)} / ${f(s.B, 1)})`));
      checks.push(check(near(s.Dreq - s.h, (zero ? TOE_FACTOR : 1) * (s.support.D0 - s.h), 1e-9), `${name}, Zustand ${s.nr} ${s.figure}: ${zero ? '20 % mehr' : 'kein Zuschlag'}`));
    }
    const depths = [0.5, 2, 5, 11].map((T) => computeAnchoredWall({ ...m, T }));
    checks.push(check(depths.every((x) => near(x.Treq, r.Treq, 1e-6) && near(x.M, r.M, 1e-6) && near(x.A, r.A, 1e-6)), `${name}: Ergebnis hängt nicht von der eingegebenen Tiefe ab (${depths.map((x) => f(x.Treq, 3)).join(' ')})`));
  }
  const r = computeAnchoredWall(wall());
  // Aktiver Erddruck des Endzustands von Hand: je Schicht K_ah aus dem Kern, σ_v von Hand
  const ep = computeEarthPressure(wall());
  const [k1, k2, k3] = ep.active.parts.filter((p, i, all) => i === 0 || p.nr !== all[i - 1].nr).map((p) => p.pTop / ({ 1: 10, 2: 73, 3: 121 }[p.nr]));
  const E = k1 * (10 + 73) / 2 * 3 + k2 * ((73 + 92.5) / 2 + (92.5 + 121) / 2 * 3) + k3 * (121 + 145) / 2 * 2;
  checks.push(check(near(r.final.E, E, 1e-6), `E_ah bis zur Sohle von Hand: ${f(E, 1)} kN/m`));
  checks.push(check(near(r.final.W, 125, 1e-9) && near(r.final.e, (1.3 * E) / 9, 1e-9), 'Wasser 10·5²/2 = 125 kN/m ohne Zuschlag, Rechteck e = 1.3·E/H'));
  checks.push(check(r.stages.map((s) => s.h).join() === '2,5,5,8,8,9,9', `Aushub je Zustand: ${r.stages.map((s) => s.h).join(' ')}`));
  // Voraushub: Querkraft an der Stelle des grössten Moments null, Moment am Drehpunkt null
  const c = r.stages[0];
  checks.push(check(near(loadForce(clipLoads(c.net, 0, c.Mz, false)), 0, 1e-6) && near(loadMoment(c.net, c.zTurn), 0, 1e-6) && near(c.Dreq, c.h + 1.2 * (c.zTurn - c.h), 1e-9), 'Voraushub: M_max bei Querkraft null, Drehpunkt bei Moment null, Einbindung + 20 %'));
  // Ein Boden, trocken, ohne Auflast: Voraushub von Hand. Netto unter der Sohle: Ka·γ·(h+t) − Kp·γ·t/1.5
  const dry = wall({ gws: null, q: 0, H: 6 }, { anchors: [1.5, 4] }, [layer(0, 30, 20, 30)]);
  const s0 = computeAnchoredWall(dry).stages[0];
  const e0 = computeEarthPressure(dry);
  const Ka = e0.active.parts[0].pBottom / (20 * e0.active.parts[0].bottom);
  const Kp = e0.passive.parts[0].pBottom / (20 * (e0.passive.parts[0].bottom - 6)) / PASSIVE_FACTOR;
  const t = 2 * Math.sqrt(Ka / Kp) / (1 - Math.sqrt(Ka / Kp));
  checks.push(check(near(s0.Mz, 2 + t, 1e-9) && near(Math.abs(s0.M), (Ka * 20 * (2 + t) ** 3) / 6 - (Kp * 20 * t ** 3) / 6, 1e-6), `Voraushub in einem Boden von Hand: M ${f(Math.abs(s0.M), 2)} bei ${f(s0.Mz, 2)} m`));
  const one = computeAnchoredWall(wall({}, { loadFigure: 'rect' }));
  const two = computeAnchoredWall(wall({}, { loadFigure: 'trap' }));
  checks.push(check(one.stages.length === 4 && near(r.A, Math.max(one.A, two.A), 1e-9) && near(r.M, Math.max(one.M, two.M), 1e-9), 'Beide Lastfiguren: der grössere Wert aus Rechteck und Trapez'));
  checks.push(check(r.table.length === 4 && r.table[0].A.length === 0 && r.table.every((t) => t.M <= r.M + 1e-9) && r.maxA.every((a, i) => near(Math.max(...r.table.map((t) => t.A[i] ?? 0)), a.A, 1e-9)), 'Tabelle je Bauzustand passt zu den Hüllwerten'));
  const line = momentLine(r.final);
  checks.push(check(line[0][0] === 0 && near(line[line.length - 1][1], 0, 1e-6) && line.every((p, i) => i === 0 || p[0] >= line[i - 1][0]) && near(Math.max(...line.map((p) => Math.abs(p[1]))), Math.abs(r.final.M), 1e-9), 'Momentenlinie enthält das grösste Moment und endet am Fuss mit null'));
  checks.push(check(r.foot === 'zero' && r.other && r.other.foot === 'sole' && r.other.M < r.M && near(computeAnchoredWall(wall({}, { foot: 'sole' })).M, r.other.M, 1e-9), 'Vorgabe Lastnullpunkt; Vergleich mit dem Auflager in der Sohle liegt bei und ist kleiner'));
  // Lastnullpunkt: dort hebt der Erdwiderstand durch 1.5 den Druck von hinten auf
  const deep = computeEarthPressure(wall({ T: 12 }));
  const at = (parts, z) => { const p = parts.find((q) => z >= q.top && z <= q.bottom); return p.pTop + ((p.pBottom - p.pTop) * (z - p.top)) / (p.bottom - p.top); };
  checks.push(check(r.final.u > 0 && near(at(deep.passive.parts, r.final.zFoot) / PASSIVE_FACTOR, at(deep.active.parts, r.final.zFoot) + 50, 1e-6), `Lastnullpunkt u = ${f(r.final.u, 2)} m: e_ph/1.5 = e_ah + w`));
  // Kohäsion: in jeder Tiefe der grössere Wert aus Erddruck mit Kohäsion und Mindesterddruck (φ = 40°, c = 0)
  const soil = wall({ gws: null, T: 6 }, {}, [layer(0, 30, 19, 25, 15)]);
  const loads = activeLoads(computeEarthPressure(soil));
  const Kc = computeEarthPressure(wall({ gws: null, T: 6 }, {}, [layer(0, 30, 19, 25)])).active.parts[0].K;
  const Km = computeEarthPressure(wall({ gws: null, T: 6 }, {}, [layer(0, 30, 19, 40)])).active.parts[0].K;
  const value = (z) => { const p = loads.find((q) => z >= q.z0 && z <= q.z1); return p ? p.p0 + ((p.p1 - p.p0) * (z - p.z0)) / (p.z1 - p.z0) : NaN; };
  const want = (z) => Math.max(Kc * (10 + 19 * z) - 2 * 15 * Math.sqrt(Kc), Km * (10 + 19 * z));
  checks.push(check([0.3, 2, 4.4, 6, 9, 12].every((z) => near(value(z), want(z), 1e-6)) && loads.some((p) => p.min) && loads.some((p) => !p.min), `Kohäsion: Hüllkurve mit dem Mindesterddruck in jeder Tiefe (${[2, 9].map((z) => `${f(value(z), 2)} / ${f(want(z), 2)}`).join(', ')})`));
  // Dünne feste Lage gleich unter der Sohle: Der Drehpunkt liegt tiefer, nicht im ersten Nulldurchgang
  const thin = computeAnchoredWall(wall({ gws: null }, {}, [layer(0, 9, 20, 30), layer(1, 0.4, 21, 40), layer(2, 30, 18, 20)]));
  checks.push(check(thin.ok && thin.stages.filter((s) => s.kind === 'beam' && s.B > 0).every((s) => near(s.support.MR, s.support.MS, 1e-3) || s.support.D0 === s.zFoot), `Dünne feste Lage unter der Sohle: Gleichgewicht erst darunter (${f(thin.Treq, 2)} m)`));
  // nie kleiner als mit dem Auflager in der Sohle (Moment), quer durch die Eingaben
  const pick = (list, i) => list[i % list.length];
  let less = 0;
  let count = 0;
  for (let i = 0; i < 160; i++) {
    const mm = wall({ H: pick([4, 6, 7.5, 9], i), gws: pick([null, 2, 4, 6], i >> 2), q: pick([0, 10, 25], i) }, { anchors: suggestAnchors(pick([4, 6, 7.5, 9], i), pick([1, 2, 3], i >> 1)) }, [layer(0, pick([2, 5], i >> 3), 19, pick([25, 32], i >> 4)), layer(1, 60, 20, pick([24, 28, 34, 38], i >> 5))]);
    const x = computeAnchoredWall(mm);
    if (!x.ok) continue;
    count++;
    if (x.other && x.other.M > x.M * 1.0001) less++;
  }
  checks.push(check(count > 120 && less === 0, `Moment mit dem Lastnullpunkt nie kleiner als mit dem Auflager in der Sohle (${count} Fälle)`));
  return { title: 'Mehrfach verankert: Bauzustände', checks };
}

// Ein Anker auf 0.2·H in einem Boden: gleiche Grössenordnung wie die Tabelle Kap. 8 (Werte aus dem Modul). Im trockenen
// Boden liegt der neue Weg darüber (Zuschlag 1.3 der Umlagerung, Lastnullpunkt), mit Wasser bis OK Gelände
// sind die Ankerkräfte gleich, das Moment etwas kleiner (eingespannter Fuss)
function compareGroup() {
  const checks = [];
  for (const [H, phi, gws] of [[4, 30, null], [6, 30, null], [6, 35, null], [8, 35, null], [6, 30, 0], [6, 35, 0], [8, 30, 0], [8, 35, 0]]) {
    const m = wall({ H, T: H, gws }, { anchors: [0.2 * H], loadFigure: 'rect' }, [layer(0, 60, 20, phi)]);
    const r = computeAnchoredWall(m);
    const k = computeSheetPile({ ...m, sheetPile: { ...m.sheetPile, method: 'kap8' } });
    const [M, A] = [r.M / k.M, r.A / k.A];
    const ok = gws === null ? M > 1.4 && M < 1.75 && A > 1.35 && A < 1.6 : M > 0.8 && M < 1 && A > 0.95 && A < 1.1;
    checks.push(check(ok, `H = ${H} m, φ = ${phi}°, ${gws === null ? 'trocken' : 'Wasser bis OK Gelände'}: M ${f(M, 2)}-fach, A ${f(A, 2)}-fach der Tabelle`));
  }
  return { title: 'Mehrfach verankert: Vergleich mit der Tabelle Kap. 8', checks };
}

function limitGroup() {
  const checks = [];
  const order = (anchors, H = 9) => codes(anchorErrors(anchors, H)).join();
  checks.push(check(order([1.5, 4.5, 7.5]) === '' && order([]) === 'spAnchorCount' && order([1, 2, 3, 4, 5, 6]) === 'spAnchorCount', '1 bis 5 Ankerlagen'));
  checks.push(check(order([4, 2]) === 'spAnchorOrder' && order([2, 2.1]) === 'spAnchorOrder' && order([NaN, 3]) === 'spAnchorInvalid' && order([2, 9]) === 'spAnchorBelowBase' && order([2, 8.7]) === '', 'Reihenfolge, Abstand und Lage über der Sohle'));
  for (let n = 1; n <= MAX_ANCHORS; n++) for (const H of [3, 6.35, 12]) checks.push(check(suggestAnchors(H, n).length === n && order(suggestAnchors(H, n), H) === '', `Vorschlag für ${n} Lagen bei H = ${H} m ist gültig (${suggestAnchors(H, n).join(' ')})`));
  checks.push(check(resizeAnchors([1.5, 4.5, 7.5], 2, 9).join() === suggestAnchors(9, 2).join() && resizeAnchors([], 3, 9).join() === suggestAnchors(9, 3).join(), 'Andere Anzahl beim Vorschlag: neuer Vorschlag'));
  const more = resizeAnchors([2, 4], 4, 9);
  checks.push(check(more.slice(0, 2).join() === '2,4' && more.length === 4 && order(more) === '' && resizeAnchors([2, 4, 7], 2, 9).join() === '2,4', `Eigene Tiefen bleiben, neue kommen darunter (${more.join(' ')})`));
  checks.push(check([3, 5, 9, 20].map(defaultAnchorCount).join() === '1,2,3,5' && defaultAnchorCount(NaN) === 2, 'Erster Vorschlag: rund 3 m je Lage, höchstens 5'));
  const bad = [
    ['spAnchorNoPressure', wall({ minPressure: false, gws: null }, {}, [layer(0, 30, 19, 25, 60)])],
    ['spAnchorBelowBase', wall({ H: 6 })],
  ];
  for (const [code, m] of bad) {
    const r = computeAnchoredWall(m);
    checks.push(check(!r.ok && codes(r.errors).includes(code), `${code}: keine Bemessung (${codes(r.errors).join(', ')})`));
  }
  checks.push(check(resizeAnchors([1.5, 4.5, 7.5, 8.2], 3, 6).join() === suggestAnchors(6, 3).join() && resizeAnchors([1.5, 4.5, 7.5], 2, 6).join() === '1.5,4.5' && order(resizeAnchors([1.5, 4.5, 7.5], 4, 7), 7) === '', 'Liegt der unterste Anker nicht mehr über der Sohle, werden alle neu verteilt'));
  // Hinweise zum Fussauflager und zum Boden
  const wet = [layer(0, 30, 19, 30)];
  checks.push(check(has(computeAnchoredWall(wall({}, { foot: 'sole' }, wet)), 'spAnchorSole') && !has(computeAnchoredWall(wall({}, {}, wet)), 'spAnchorSole'), 'Auflager in der Sohle gewählt, mit dem Lastnullpunkt deutlich grösser: Hinweis'));
  const soft = computeAnchoredWall(wall({ H: 6, gws: null }, { anchors: [1, 3, 5] }, [layer(0, 6, 20, 32), layer(1, 40, 18, 18)]));
  checks.push(check(has(soft, 'spAnchorSoft') && soft.warnings.find((w) => w.code === 'spAnchorSoft').params.phi === 18 && !has(computeAnchoredWall(wall()), 'spAnchorSoft'), 'Weicher Boden unter der Sohle: Hinweis mit φ'));
  checks.push(check(!has(computeAnchoredWall(wall({ H: 6, gws: null }, { anchors: [1, 3, 5] }, [layer(0, 0.9, 18, 18), layer(1, 40, 21, 34)])), 'spAnchorSoft'), 'Weiche Schicht hinter der Wand unter 1 m dick: kein Hinweis'));
  const at7 = (h) => codes(computeAnchoredWall(wall({ H: 7, gws: null }, { anchors: [1.5, 4.5] }, [layer(0, h, 20, 16)])).warnings).join();
  checks.push(check(at7(7).includes('spAnchorSoft') && at7(7) === at7(7.01), `Schicht endet an der Sohle und wird fortgesetzt: gleicher Hinweis wie knapp darunter (${at7(7)})`));
  const behind = computeAnchoredWall(wall({ H: 7, gws: null }, { anchors: [1.5, 4.5] }, [layer(0, 6.5, 20, 15), layer(1, 30, 20, 34)])).warnings.find((w) => w.code === 'spAnchorSoft');
  const back = (...hs) => has(computeAnchoredWall(wall({ H: 7, gws: null }, { anchors: [1.5, 4.5] }, [...hs.map((h, i) => layer(i, h, 20, 15 + i)), layer(9, 30, 20, 34)])), 'spAnchorSoft');
  checks.push(check(back(1) && back(0.6, 0.5) && !back(0.99), 'Weicher Boden hinter der Wand: ab 1 m, benachbarte Schichten zusammengezählt'));
  checks.push(check(behind && behind.params.behind && behind.params.phi === 15, 'Weicher Boden hinter der Wand: eigener Hinweis'));
  // Feste Lage über weichem Boden: gleiches Ergebnis wie bei durchgehend festem Boden, aber mit Hinweis, sobald sie weniger
  // als 1 m unter der nötigen Tiefe endet; ist sie zu dünn für das Gleichgewicht, gilt der nächste Halt darunter
  const firm = (t, T = 4) => computeAnchoredWall(wall({ H: 8, gws: 5, T }, { anchors: [1.5, 4, 6.3] }, [layer(0, 8, 20, 35), layer(1, t, 21, 35), layer(2, 4, 19, 20), layer(3, 60, 21, 35)]));
  const good = firm(40);
  const need = good.Treq;
  const tight = firm(need - 0.05);
  const gone = firm(2);
  const close = firm(need + 0.5);
  checks.push(check(!has(good, 'spAnchorThin') && near(tight.Treq, need, 1e-6) && near(tight.M, good.M, 1e-6) && has(tight, 'spAnchorThin') && near(close.Treq, need, 1e-6) && has(close, 'spAnchorThin') && !has(firm(need + 1.1), 'spAnchorThin') && gone.Treq > need + 1 && has(gone, 'spAnchorSkip') && !has(good, 'spAnchorSkip'),
    `Dünne feste Lage: T ${f(need, 2)} m mit Hinweis, solange sie trägt; mit 2 m Dicke ${f(gone.Treq, 2)} m und Hinweis auf den tieferen Halt`));
  checks.push(check([1, 4, 12].every((T) => near(firm(need - 0.05, T).Treq, tight.Treq, 1e-6) && codes(firm(need + 0.5, T).warnings).join() === codes(close.warnings).join()), 'Dünne feste Lage: weder Tiefe noch Hinweis hängen von der eingegebenen Tiefe ab'));
  // Schlechterer Boden unter einer festen Lage darf die Wand nie kürzer machen (Prüfung 24.12.2026: 3.91 → 1.98 m)
  const worse = (h) => computeAnchoredWall(wall({ H: 5, gws: null }, { anchors: [1.5] }, [layer(0, 5, 20, 30), layer(1, h, 20, 34), layer(2, 60, 20, 22)]));
  const even = computeAnchoredWall(wall({ H: 5, gws: null }, { anchors: [1.5] }, [layer(0, 5, 20, 30), layer(1, 60, 20, 34)]));
  const shorter = [0.5, 1, 1.5, 2, 2.5, 3, 4].filter((h) => worse(h).Treq < even.Treq - 1e-6 || worse(h).M < even.M - 1e-6);
  checks.push(check(!shorter.length, `Weicher Boden unter der festen Lage: nie kürzer und nie kleineres Moment als durchgehend fest (${shorter.join(' ') || f(worse(1.5).Treq, 2)})`));
  // p_Sohle wirkt erst im Endzustand, auch wenn der vorletzte Aushub schon die Sohle erreicht
  const sole = [6, 6.01].map((H) => computeAnchoredWall(wall({ H, gws: null, pSole: 20 }, { anchors: [1.5, 3.5, 5.5] }, [layer(0, 30, 20, 30)])).Treq);
  checks.push(check(near(sole[0], sole[1], 0.03), `Auflast auf der Sohle zählt nur im Endzustand (${f(sole, 2)} m)`));
  // Schichtgrenze knapp unter einem Aushub, mit eigenen passiven Schichten: Der Rest unter 1 cm geht in der nächsten Schicht auf
  const slivers = [4, 4.005, 4.01, 4.02].map((h) => computeAnchoredWall(wall({ H: 6, gws: null }, { anchors: [1.5, 3.5] }, [layer(0, h, 20, 30), layer(1, 20, 20, 30), layer(2, 30, 20, 30, 0, 'passive')])));
  checks.push(check(slivers.every((x) => x.ok && near(x.Treq, slivers[0].Treq, 1e-6)), `Schichtgrenze knapp unter dem Aushub: gerechnet (${f(slivers.map((x) => x.Treq), 2)})`));
  checks.push(check(resizeAnchors([1.5, 4.5], 3, 5).join() === suggestAnchors(5, 3).join() && resizeAnchors([1.2, 3.9], 1, NaN).join() === '1.2', 'Kein Platz unter dem letzten Anker: neu verteilen; ohne Wandhöhe bleiben eigene Tiefen'));
  const toe = computeAnchoredWall(wall({ H: 6, gws: 1.5 }, { anchors: [1.5] }, [layer(0, 60, 19, 28)]));
  checks.push(check(toe.Treq > 6 && has(toe, 'spAnchorDeepToe') && !has(computeAnchoredWall(wall()), 'spAnchorDeepToe'), `Einbindetiefe grösser als H: Hinweis (${f(toe.Treq, 2)} m)`));
  // Verlangt der Grundbruch mehr als das Fussauflager, hilft ein Anker mehr nicht: Der Hinweis rät dann nur zum Absenken (30.12.2026)
  {
    const deep = (gws, anchors) => computeSheetPile(wall({ H: 7, T: 9, gws }, { anchors }, [layer(0, 40, 20, 32)]));
    const params = (r) => r.warnings.find((w) => w.code === 'spAnchorDeepToe')?.params;
    const [two, three] = [deep(0, [1.5, 4.5]), deep(0, suggestAnchors(7, 3))];
    checks.push(check(two.TgovBy === 'hydraulic' && near(two.Tgov, three.Tgov) && three.Treq < two.Treq && params(two)?.more === false && params(two).water === true
      && !text('spAnchorDeepToe', params(two)).includes('zusätzlichen Anker') && text('spAnchorDeepToe', params(two)).includes('abgesenktem Grundwasser'),
    `Grundbruch massgebend: kein Rat zu einem weiteren Anker (T_massg ${f([two.Tgov, three.Tgov], 2)} m mit 2 und 3 Lagen)`));
    // Rat zu einem weiteren Anker nur, wenn er nachgerechnet hilft (Prüfung 30.12.2026)
    const [one, two2, three2, four] = [1, 2, 3, 4].map((n) => computeSheetPile(wall({ H: 7, T: 9, gws: 2.5 }, { anchors: suggestAnchors(7, n) }, [layer(0, 40, 20, 27)])));
    const worse = [2, 3].map((n) => computeSheetPile(wall({ H: 5.1, T: 9, gws: 0 }, { anchors: suggestAnchors(5.1, n), gammaG: 1.35, foot: 'zero' }, [layer(0, 40, 20, 27.5)])));
    checks.push(check([one, two2, three2].every((r) => r.TgovBy === 'support' && params(r)) && params(one).more && params(two2).more && !params(three2).more && !params(four).more
      && three2.Treq < 0.95 * two2.Treq && four.Treq > 0.95 * three2.Treq && worse[1].Tgov > worse[0].Tgov && params(worse[0]) && !params(worse[0]).more, `Weiterer Anker nur empfohlen, wenn er die Wand um 5 % kürzer macht (T_erf ${f([one.Treq, two2.Treq, three2.Treq, four.Treq], 2)} m)`));
  }
  checks.push(check(has(computeAnchoredWall(wall({}, { anchors: [5.5, 7.5] })), 'spAnchorDigHigh') && !has(computeAnchoredWall(wall({}, { anchors: [4.5, 7.5] })), 'spAnchorDigHigh'), 'Voraushub über 5 m ohne Anker: Hinweis'));
  const slack = computeAnchoredWall(wall({ gws: null }, { anchors: [1, 1.4, 7] }));
  checks.push(check(has(slack, 'spAnchorSlack') && slack.stages.every((s) => s.kind !== 'beam' || s.anchors.every((a) => a.A >= -1e-6)), 'Ein Anker mit rechnerischem Druck trägt nicht mit und wird gemeldet'));
  checks.push(check(has(computeAnchoredWall(wall({ H: 10.5 })), 'spAnchorLarge') && !has(computeAnchoredWall(wall()), 'spAnchorLarge') && has(computeAnchoredWall(wall({}, { anchors: [1, 3, 5, 7] })), 'spAnchorLarge'), 'Hinweis auf die Fachperson ab 10 m Tiefe oder 4 Lagen'));
  checks.push(check(has(computeAnchoredWall(wall({}, {}, [layer(0, 30, 20, 30, 5)])), 'spAnchorCohesion') && !has(computeAnchoredWall(wall()), 'spAnchorCohesion'), 'Hinweis zur Kohäsion nur, wenn es sie gibt'));
  const short = computeAnchoredWall(wall({ T: 1, continueLast: false }, {}, [layer(0, 3, 21, 35), layer(1, 4, 19.5, 27.5), layer(2, 3, 22, 37.5)]));
  checks.push(check(!short.ok && codes(short.errors).includes('spAnchorNoSupport') && short.errors.find((e) => e.code === 'spAnchorNoSupport').params.short, 'Boden zu kurz eingegeben: eigene Meldung statt einer Tiefe'));
  const deep = computeSheetPile(wall({ T: 0.2 }));
  checks.push(check(deep.beam.ok && has(deep, 'spTBelowGov') && near(deep.Treq, computeSheetPile(wall({ T: 8 })).Treq, 1e-6), 'Wand endet über dem Lastnullpunkt: gleiche nötige Tiefe und Hinweis, kein Absturz'));
  // Boden reicht bis zur eingegebenen, aber nicht bis zur massgebenden Tiefe: kein T zum Übernehmen
  const full = computeSheetPile(wall({ T: 1, gws: null }));
  const upTo = (z) => computeSheetPile(wall({ T: 1, continueLast: false, gws: null }, {}, [layer(0, 3, 21, 35), layer(1, 4, 19.5, 27.5), layer(2, 2 + z, 22, 37.5)]));
  const cut = upTo(full.Treq * 0.92); // Gleichgewicht gefunden, der Zuschlag von 20 % reicht aber unter den Boden
  checks.push(check(has(cut, 'spAnchorSoilShort') && !cut.ok && cut.Tgov === null && cut.length === null && cut.M > 0, `Boden endet über dem massgebenden Wandfuss: Meldung statt Tiefe (${codes(cut.errors).join()})`));
  checks.push(check(upTo(full.Treq + 0.01).ok && near(upTo(full.Treq + 0.01).Tgov, full.Tgov, 1e-6), `Boden reicht knapp bis zum Wandfuss: gerechnet (${f(full.Tgov, 2)} m)`));
  const top = computeAnchoredWall(wall({}, { anchors: [0, 4], overdig: 0 }));
  checks.push(check(top.ok && top.stages[0].nr === 1, 'Lage am Wandkopf ohne Voraushub: kein Zustand ohne Anker'));
  return { title: 'Mehrfach verankert: Grenzen und Hinweise', checks };
}

function sheetGroup() {
  const checks = [];
  const m = wall({ T: 5 });
  const r = computeSheetPile(m);
  checks.push(check(r.ok && r.method === 'beam' && r.beam.ok && r.A === r.beam.A && r.M === r.beam.M && r.coef.ready && !r.need.length, 'computeSheetPile rechnet den Durchlaufträger, ohne Beiwerte'));
  checks.push(check(near(r.W.S240, (r.M * 1000) / 160, 1e-9) && r.profiles.some((p) => p.steel === 'S240' && p.name && p.W >= r.W.S240), `W_erf aus dem grössten Moment (${f(r.W.S240, 0)} cm³/m)`));
  checks.push(check(near(r.Tgov, Math.max(r.Treq, r.hydraulic.treq), 1e-9) && near(r.length, 9 + r.Tgov, 1e-9) && ['support', 'hydraulic'].includes(r.TgovBy), `Massgebende Tiefe aus Fussauflager und Grundbruch (${f(r.Tgov, 2)} m, ${r.TgovBy})`));
  checks.push(check(has(computeSheetPile(wall({ T: 1 })), 'spTBelowGov') && !has(computeSheetPile(wall({ T: 20 })), 'spTBelowGov'), 'Zu kleine Einbindetiefe wird gemeldet'));
  checks.push(check(!has(r, 'spLayered') && !has(r, 'spCohesion') && !has(r, 'spCoefMissing'), 'Keine Meldung aus Kap. 8 über Schichten oder Beiwerte'));
  checks.push(check(has(computeSheetPile(wall({ beta: 10 })), 'spAnchorAngles') && !has(computeSheetPile(wall({ beta: 10 })), 'spAnglesNotZero'), 'Geneigtes Gelände: eigene Meldung'));
  const deeper = solveSheetPileDepth(wall({ T: 1 }));
  checks.push(check(deeper.ok && deeper.T >= r.Tgov - 1e-6 && deeper.T < r.Tgov + 0.02, `„Übernehmen“ setzt die massgebende Tiefe (${f(deeper.T, 2)} m)`));
  // Ohne verankert zählt method nicht
  const free = wall({}, { anchored: false });
  checks.push(check(!isBeamWall(free) && computeSheetPile(free).method === 'kap8' && isBeamWall(m) && !isBeamWall({ ...m, mode: 'active' }), 'Der Rechenweg zählt nur bei verankerter Wand'));
  return { title: 'Mehrfach verankert: Anschluss an die Spundwand', checks };
}

function modelGroup() {
  const checks = [];
  const base = defaultModel().sheetPile;
  checks.push(check(base.method === 'kap8' && base.anchors.length === 0 && base.overdig === OVERDIG && base.loadFactor === LOAD_FACTOR && base.foot === 'zero' && base.loadFigure === 'both', 'Standard: Tabelle Kap. 8, Werte wie im Rechenkern'));
  const old = sanitizeModel({ ...wall(), sheetPile: { anchored: true, u: 0.2 } });
  checks.push(check((old.model || old).sheetPile.method === 'kap8' && (old.model || old).sheetPile.anchors.length === 0, 'Älterer Stand ohne die Felder: rechnet wie bisher'));
  const back = sanitizeModel(JSON.parse(JSON.stringify(wall())));
  checks.push(check(JSON.stringify((back.model || back).sheetPile.anchors) === '[1.5,4.5,7.5]' && (back.model || back).sheetPile.method === 'beam', 'Speichern und laden behält Ankerlagen und Rechenweg'));
  // „Zuletzt“ aus einer früheren Fassung ohne die neuen Felder: gleicher Schlüssel wie dieselbe Aufgabe heute
  const today = sanitizeModel(defaultModel());
  const before = JSON.parse(JSON.stringify(today));
  for (const key of ['method', 'anchors', 'overdig', 'loadFactor', 'loadFigure', 'foot']) delete before.sheetPile[key];
  const [entry] = refreshRecent([{ key: 'alt', model: before, title: 'x' }, { model: before }, null]);
  checks.push(check(entry && entry.key === contentKey(today) && entry.title === 'x' && refreshRecent([{ key: 'a', model: before }, { model: before }]).length === 1 && refreshRecent('x').length === 0, '„Zuletzt“ nach dem Update: dieselbe Aufgabe wird wiedererkannt'));
  const issues = (m) => inputIssues(m, { coefFromTable: false }).map((i) => i.field);
  checks.push(check(!issues(wall()).length, `Beispiel ohne Eingabefehler (${issues(wall()).join()})`));
  checks.push(check(issues(wall({}, { anchors: [1.5, NaN] })).includes('sheetPile.anchors.1') && issues(wall({}, { overdig: 5 })).includes('sheetPile.overdig') && issues(wall({}, { loadFactor: 0.5 })).includes('sheetPile.loadFactor'), 'Leere oder unmögliche Werte melden sich am Feld'));
  return { title: 'Mehrfach verankert: Modell', checks };
}

function textGroup() {
  const checks = [];
  const before = lang();
  const list = [
    ['spAnchorCount', { max: 5 }], ['spAnchorInvalid', { nr: 2 }], ['spAnchorBelowBase', { nr: 3, z: 8.9, H: 9, min: 0.3 }], ['spAnchorOrder', { nr: 2, z: 1, above: 2, min: 0.3 }],
    ['spAnchorAngles', { names: ['beta'] }], ['spAnchorNoPressure'], ['spAnchorNoZero', { h: 9 }], ['spAnchorPreDig', { h: 3 }], ['spAnchorNoSupport', { short: true }],
    ['spAnchorNoSupport', { short: false, depth: 64 }], ['spAnchorSlack', { nr: [2], stages: [3] }], ['spAnchorSlack', { nr: [1, 2], stages: [2, 3] }], ['spAnchorFootPull', { stages: [1, 3] }],
    ['spAnchorFree'], ['spAnchorFreeTip', { nr: 2, below: true }], ['spAnchorFreeTip', { nr: 1, below: false }], ['spAnchorFreeOnly', { water: true }], ['spAnchorFreeOnly', { water: false }], ['spAnchorSlack', { nr: [1], stages: [3], free: true }], ['spAnchorCohesion', { free: true }],
    ['spAnchorCohesion'], ['spAnchorLarge', { H: 12, n: 2 }], ['spAnchorLarge', { H: 9, n: 4 }],
    ['spAnchorSole', { A: 200, M: 90 }], ['spAnchorSoft', { phi: 18 }], ['spAnchorSoft', { phi: 15, behind: true }], ['spAnchorThin', { z: [13.2], stages: [3] }], ['spAnchorThin', { z: [13.32, 8.82, 8.8201], stages: [2, 3] }], ['spAnchorSkip', { z: 15.4, stages: [2, 3] }], ['spAnchorDeepToe', { T: 9.5, H: 9 }], ['spAnchorDeepToe', { T: 9.5, H: 9, more: true, water: true }], ['spAnchorCohesion', { deep: true }], ['spAnchorDigHigh', { h: 6, max: 5 }], ['spAnchorSoilShort', { depth: 14, covered: 12 }],
  ];
  try {
    const texts = {};
    for (const code of ['de', 'en']) {
      setLanguage(code);
      texts[code] = list.map(([name, params]) => text(name, params));
      checks.push(check(texts[code].every((t) => t && !/undefined|NaN|spAnchor|\[object/.test(t) && !t.includes('ß')), `${code}: alle Meldungen vollständig`));
      checks.push(check(list.every(([name]) => !/undefined|NaN/.test(text(name))), `${code}: auch ohne Angaben lesbar`));
      checks.push(check(!/undefined/.test(fieldPathText('sheetPile.anchors.1')) && fieldPathText('sheetPile.anchors.1').includes('2'), `${code}: Feldname „${fieldPathText('sheetPile.anchors.1')}“`));
    }
    checks.push(check(texts.de.every((t, i) => t !== texts.en[i]), 'Deutsch und Englisch verschieden'));
    setLanguage('de');
    checks.push(check(text('spAnchorThin', { z: [13.32, 8.82, 8.8201], stages: [2, 3] }).includes('in 8.82 und 13.32 m Tiefe'), 'Dünne feste Lage: Tiefe je Bauzustand, gleiche nur einmal'));
    checks.push(check(text('spAnchorSoilShort', { depth: 8.8004, covered: 8.8 }).includes('8.81 m') && text('spAnchorDeepToe', { T: 11.794, H: 8 }).includes('11.80 m') && !/Grundwasser|Anker/.test(text('spAnchorDeepToe', { T: 11.8, H: 8 })) && /zusätzlichen Anker oder abgesenktem Grundwasser/.test(text('spAnchorDeepToe', { T: 11.8, H: 8, more: true, water: true })), 'Tiefen aufgerundet, Rat nur, wo er passt'));
    checks.push(check(text('spAnchorSlack', { nr: [1, 2], stages: [2, 3] }).startsWith('Anker 1 und 2 bekommen in den Bauzuständen 2 und 3') && text('spAnchorSlack', { nr: [2], stages: [3] }).startsWith('Anker 2 bekommt in Bauzustand 3'), 'Einzahl und Mehrzahl'));
  } finally {
    setLanguage(before);
  }
  return { title: 'Mehrfach verankert: Meldungen DE/EN', checks };
}

// Lösungsweg von Hand nachrechnen, nur mit den gezeigten Zahlen (Prüfrunde 26-12 Runde 2: Beiwerte, Spannungen, Last,
// Auflagerkräfte und Momente am Fuss standen ohne Herkunft da)
function traceGroup() {
  const checks = [];
  const before = lang();
  const num = (s) => Number(String(s).replace(/[−–]/g, '-').replace(/[^\d.\-]/g, ''));
  const cellsOf = (html) => [...html.matchAll(/<table[\s\S]*?<\/table>/g)].map((m) => [...m[0].matchAll(/<tr[\s\S]*?<\/tr>/g)].map((r) => [...r[0].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => c[1].replace(/<[^>]+>/g, '').trim())));
  const stepOf = (html, title) => html.split(/(?=<section class="sol-step)/).find((part) => part.includes(title)) || '';
  const close = (a, b, tol = 0.01) => Math.abs(a - b) <= Math.max(0.06, Math.abs(b) * tol);
  try {
    setLanguage('de');
    for (const name of ['Beispiel', 'fünf Anker', 'nur Rechteck', 'γ_G 1.35, Kopfüberstand', 'ohne Auflast und Wasser', 'Fuss in der Sohle', 'mit Kohäsion', 'ohne Fussauflager', 'ohne Fussauflager, zwei Anker', 'ohne Fussauflager, fünf Anker', 'ohne Fussauflager, nur Trapez, γ_G 1.35', 'ohne Fussauflager, Anker fällt aus']) try {
      const m = VARIANTS[name]();
      const r = computeSheetPile(m);
      const wall = r.beam;
      const html = sheetSolution(m, null, r, { mode: 'exam', decimals: 2 }).html;
      // Erddruck: K_ah aus φ und δ, jede Zeile e = K · σ_v (− 2c√K) und die Kraft
      const pressure = stepOf(html, 'Aktiver Erddruck bis zur Sohle');
      const [coef, table] = cellsOf(pressure);
      const head = (t, key) => t[0].findIndex((c) => c.startsWith(key));
      const rad = Math.PI / 180;
      const K = (phi, delta, sign) => Math.cos(phi * rad) ** 2 / (1 + sign * Math.sqrt((Math.sin((phi + delta) * rad) * Math.sin(phi * rad)) / Math.cos(delta * rad))) ** 2;
      const alone = wall.foot === 'none'; // ohne Fussauflager zählt der Erdwiderstand nicht, K_ph steht nicht da
      const bad = coef.slice(1).filter((row) => Math.abs(K(num(row[head(coef, 'φ')]), num(row[head(coef, 'δ')]), 1) - num(row[head(coef, 'Kah')])) > 0.0011
        || (alone ? head(coef, 'Kph') >= 0 : Math.abs(K(num(row[head(coef, 'φ')]), num(row[head(coef, 'δp')]), -1) - num(row[head(coef, 'Kph')])) > 0.006));
      checks.push(check(coef.length > 1 && !bad.length, `${name}: K_ah und K_ph der Tabelle aus φ und δ nachgerechnet`));
      const c = m.layers[0].c || 0;
      const rows = table.slice(1).filter((row) => !/Mindest/.test(row[0]));
      checks.push(check(rows.length && rows.every((row) => close(Math.max(0, num(row[4]) * num(row[3]) - 2 * c * Math.sqrt(num(row[4]))), num(row[6]))), `${name}: e_unten = K_ah · σ_v in jeder Zeile`));
      // Träger: Last → Kragmoment → Kräfte
      const beam = stepOf(html, 'Durchlaufträger im Endzustand');
      const tables = cellsOf(beam);
      const load = tables[0].slice(1).filter((row) => /\d/.test(row[0]) && row[1]).map((row) => [...row[0].split('–').map(num), num(row[1]), num(row[2])]);
      // ein Anker, der nicht mitträgt, hat kein Stützmoment („–“) und keine Kraft
      const support = tables[tables.length - 1].slice(1).filter((row) => !/^–$/.test(row[2])).map((row) => row.map(num));
      const total = load.reduce((s, [a, b, p, q]) => s + ((p + q) / 2) * (b - a), 0);
      checks.push(check(close(total, support.reduce((s, row) => s + row[3], 0)), `${name}: Last der Tabelle = Summe der Auflagerkräfte (${total.toFixed(1)} kN/m)`));
      const moment = (z) => load.reduce((s, [a, b, p, q]) => { const e = Math.min(b, z); if (e <= a) return s; const l = e - a; const pe = p + ((q - p) * l) / (b - a); return s + p * l * (z - a - l / 2) + ((pe - p) / 2) * l * (z - a - (2 * l) / 3); }, 0);
      // Unterschied grosser Zahlen: erlaubt ist die Rundung der gezeigten Werte, 2 ‰ des Lastmoments
      checks.push(check(support.every((row, i) => Math.abs(support.slice(0, i).reduce((s, up) => s + up[3] * (row[1] - up[1]), 0) - moment(row[1]) - row[2]) <= Math.max(0.06, 0.002 * moment(row[1]))), `${name}: Stützmomente aus Kräften und Last nachgerechnet`));
      // Fuss: Moment bzw. Kraft jeder Zeile aus den gezeigten Drücken
      const foot = stepOf(html, 'Einbindetiefe für das Fussauflager');
      if (!alone && wall.TreqStage.kind === 'beam') {
        const t = cellsOf(foot)[0].slice(1);
        const z0 = wall.TreqStage.support.D0;
        const wrong = t.filter((row) => !/Σ/.test(row[0])).filter((row) => {
          const [a, b] = row[1].split('–').map(num);
          const [p, q] = [num(row[2]), num(row[3])];
          const l = b - a;
          const value = wall.foot === 'zero' ? p * l * (z0 - a - l / 2) + ((q - p) / 2) * l * (z0 - a - (2 * l) / 3) : ((p + q) / 2) * l;
          return !close(value, num(row[4]), 0.015);
        });
        checks.push(check(t.length >= 1 && !wrong.length, `${name}: ${wall.foot === 'zero' ? 'Momente' : 'Kräfte'} unter dem Fussauflager aus den gezeigten Drücken nachgerechnet`));
      }
      // Grösstes Moment mit eingesetzten Zahlen, f als Angabe, Druck der Lastfigur je Bauzustand
      const text2 = plainHtml(html);
      checks.push(check(/Umlagerung f = 1\.3/.test(text2) && wall.stages.filter((s) => s.kind === 'beam').every((s) => stepOf(html, !alone ? 'Alle Bauzustände' : wall.finals.length > 1 ? 'Beide Lastfiguren' : 'Lastfigur im Endzustand').includes(alone && wall.finals.length < 2 ? `{${fixed(s.e, 2)}` : `>${fixed(s.e, 2)}<`))
        && (wall.Mstage.kind === 'cantilever' || new RegExp(`M_L = [\\s\\S]*${fixed(wall.Mstage.M, 2)}`).test(stepOf(html, 'Massgebende Kräfte und Moment'))), `${name}: f, e je Bauzustand und die Rechnung zu M_max stehen da`));
    } catch (error) {
      checks.push(check(false, `${name}: eine Tabelle zum Nachrechnen fehlt (${error.message})`));
    }
    const explain = sheetSolution(VARIANTS.Beispiel(), null, computeSheetPile(VARIANTS.Beispiel()), { mode: 'explain', decimals: 2 }).html;
    const without = ['Aktiver Erddruck bis zur Sohle', 'Durchlaufträger im Endzustand', 'Massgebende Kräfte und Moment', 'Einbindetiefe für das Fussauflager'].filter((title) => !/class="why/.test(stepOf(explain, title)));
    checks.push(check(!without.length, `„Erklärt“: jeder Schritt der verankerten Wand hat ein „Warum?“${without.length ? ` – fehlt: ${without.join()}` : ''}`));
  } finally {
    setLanguage(before);
  }
  return { title: 'Mehrfach verankert: Lösungsweg mit den gezeigten Zahlen nachgerechnet', checks };
}

// Lösungsweg, Ergebniskarte und Skizzen: viele Varianten in beiden Sprachen und allen Stufen
const VARIANTS = {
  Beispiel: () => wall(),
  'ein Anker': () => wall({ H: 4, gws: null }, { anchors: [1.2] }),
  'fünf Anker': () => wall({ H: 14, T: 6 }, { anchors: [1.5, 4, 6.5, 9, 11.5] }, [layer(0, 40, 20, 32.5)]),
  'Fuss in der Sohle': () => wall({}, { foot: 'sole' }),
  'Fuss in der Sohle, γ_G 1.35, ein Anker': () => wall({ H: 5 }, { foot: 'sole', gammaG: 1.35, anchors: [1.2] }),
  'nur Rechteck': () => wall({}, { loadFigure: 'rect' }),
  'γ_G 1.35, Kopfüberstand': () => wall({}, { gammaG: 1.35, u: 0.5 }),
  'ohne Auflast und Wasser': () => wall({ q: 0, gws: null }),
  'Wasser unter der Sohle': () => wall({ gws: 11 }),
  'Einbindung 0': () => wall({ T: 0 }),
  'Anker zu nah': () => wall({}, { anchors: [1, 1.1, 7] }),
  'Anker unter der Sohle': () => wall({}, { anchors: [1.5, 9.5] }),
  'Ankertiefe leer': () => wall({}, { anchors: [1.5, NaN] }),
  'Anker fällt aus': () => wall({ gws: null }, { anchors: [1, 1.4, 7] }),
  'mit Kohäsion': () => wall({}, {}, [layer(0, 30, 20, 27.5, 5)]),
  'Boden endet zu früh': () => wall({ T: 1, continueLast: false, gws: null }, {}, [layer(0, 3, 21, 35), layer(1, 4, 19.5, 27.5), layer(2, 4.6, 22, 37.5)]),
  'ohne Fussauflager': () => wall({}, { foot: 'none' }),
  'ohne Fussauflager, zwei Anker': () => wall({ H: 5, T: 0, gws: null }, { foot: 'none', anchors: [1, 3.5] }),
  'ohne Fussauflager, fünf Anker': () => wall({ H: 9, gws: 6 }, { foot: 'none', anchors: [0.8, 2.6, 4.4, 6.2, 8] }, [layer(0, 4, 19, 27.5, 5), layer(1, 20, 21, 35, 5)]),
  'ohne Fussauflager, nur Trapez, γ_G 1.35': () => wall({ gws: null }, { foot: 'none', loadFigure: 'trap', gammaG: 1.35, u: 0.4 }),
  'ohne Fussauflager, Anker auf OK Gelände': () => wall({ H: 5, gws: null }, { foot: 'none', anchors: [0, 3.4], loadFigure: 'rect' }),
  'ohne Fussauflager, Anker fällt aus': () => wall({ H: 8, gws: null }, { foot: 'none', anchors: [1, 1.4, 6] }),
  'ohne Fussauflager, kippt': () => wall({ H: 5, gws: null }, { foot: 'none', anchors: [0.6, 1.6] }),
  'ohne Fussauflager, ein Anker': () => wall({ H: 4, gws: null }, { foot: 'none', anchors: [2] }),
  'sehr weicher Boden': () => wall({ H: 8 }, {}, [layer(0, 60, 17, 17.5)]),
};
const plainHtml = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

function outputGroup() {
  const checks = [];
  const before = lang();
  try {
    for (const code of ['de', 'en']) {
      setLanguage(code);
      const bad = [];
      const thin = [];
      const wrongSum = [];
      for (const [name, make] of Object.entries(VARIANTS)) {
        const m = make();
        const r = computeSheetPile(m);
        const steps = new Set();
        for (const mode of ['overview', 'exam', 'explain']) for (const decimals of [0, 2, 4]) {
          const out = sheetSolution(m, null, r, { mode, decimals, start: 3, sketch: {} });
          if (/NaN|undefined|\[object|Infinity|\bnull (?!\.|auf|below)/.test(plainHtml(out.html).replace(/Moment (?:der Kragwand )?null|wieder null|Querkraft null|von hinten null|bei null/g, '')) || /liess sich nicht erstellen|could not be created/.test(out.html)) bad.push(`${name}/${mode}/${decimals}: ${(plainHtml(out.html).match(/.{30}(?:NaN|undefined|\[object|Infinity|\bnull|liess sich|could not).{20}/) || [''])[0]}`);
          if ((out.html.match(/class="sol-step"/g) || []).length !== out.steps) thin.push(`${name}/${mode}: Schrittzahl`);
          steps.add(out.steps);
        }
        if (steps.size !== 1) thin.push(`${name}: je Stufe andere Schritte (${[...steps].join()})`);
        if (r.beam && r.beam.ok && Math.min(...steps) < 9) thin.push(`${name}: nur ${Math.min(...steps)} Schritte`);
        const card = sheetHtml(r, { T: m.T });
        if (/NaN|undefined|\[object|Infinity|>null</.test(plainHtml(card))) bad.push(`${name}/Karte`);
        for (const stage of (r.beam && r.beam.stages) || []) if (stage.kind === 'beam' && !near(stage.anchors.reduce((s, a) => s + a.A, 0) + (stage.free ? 0 : stage.B), stage.sumLoad, 1e-6)) wrongSum.push(`${name}/${stage.nr}`);
      }
      checks.push(check(!bad.length, `${code}: ${Object.keys(VARIANTS).length} Varianten ohne „NaN“ und „undefined“ in Lösungsweg und Karte${bad.length ? ` – ${bad.slice(0, 4).join(' | ')}` : ''}`));
      checks.push(check(!thin.length, `${code}: in jeder Stufe gleich viele Schritte, gerechnete Fälle mindestens 9${thin.length ? ` – ${thin.slice(0, 5).join(' | ')}` : ''}`));
      checks.push(check(!wrongSum.length, `${code}: ΣA + B = Last in jedem Zustand${wrongSum.length ? ` – ${wrongSum.join()}` : ''}`));
    }
    setLanguage('de');
    const m = wall();
    const r = computeSheetPile(m);
    const html = sheetSolution(m, null, r, { mode: 'explain', decimals: 2 }).html;
    const text2 = plainHtml(html);
    checks.push(check(r.beam.maxA.every((a) => text2.includes(fixed(a.A, 2))) && text2.includes(fixed(r.M, 2)) && text2.includes(fixed(r.W.S355, 2)), 'Lösungsweg zeigt jede Ankerkraft, M_max und W_erf der Rechnung'));
    const solved = (model) => plainHtml(sheetSolution(model, null, computeSheetPile(model), { mode: 'explain', decimals: 2 }).html);
    const off = solved(wall({ gws: null }, { anchors: [1, 1.4, 7] }));
    checks.push(check(/Balken auf 3 Stützen/.test(off) && /trägt nicht mit; der Kragarm geht darüber hinweg/.test(off) && /A\d\u2060–\u2060Fuss/.test(off.replace(/A (\d) /g, 'A$1')), 'Ausgefallener Anker: Stützen und Felder nur mit den tragenden Ankern'));
    const loaded = solved(wall({ H: 7, gws: null, pSole: 10 }, { anchors: [1.5, 4.5] }, [layer(0, 60, 20, 36)]));
    checks.push(check(/dank der Auflast auf der Sohle/.test(loaded) && !/dank Kohäsion|Warum liegt das Fussauflager nicht in der Sohle/.test(loaded), 'Fussauflager in der Sohle: richtiger Grund, keine widersprüchliche Frage'));
    checks.push(check(/Massgebend ist der Voraushub/.test(solved(wall({ H: 5, gws: null }, { anchors: [3.4] }, [layer(0, 60, 20, 30)]))), 'Bestimmt der Voraushub die Tiefe, steht das am Schluss'));
    const card = plainHtml(sheetHtml(r, { T: m.T }));
    checks.push(check(r.beam.maxA.every((a) => card.includes(fixed(a.A, 2))) && /Vorbemessung, keine Ausführungsstatik/.test(card) && /Zum Vergleich mit Fussauflager in der Sohle/.test(card), 'Karte: alle Ankerkräfte, Vergleich der Fussauflager und der feste Satz zur Vorbemessung'));
    checks.push(check(!/Kap\. 8|H′/.test(text2) && !/Kap\. 8/.test(card), 'Weder Lösungsweg noch Karte berufen sich auf die Tabelle Kap. 8'));
    // Skizzen in allen Stilen, dazu die Hauptskizze mit einem Bild je Anker
    const empty = [];
    for (const [name, make] of Object.entries(VARIANTS)) {
      const model = make();
      const sheet = computeSheetPile(model);
      if (!sheet.beam || !sheet.beam.ok) continue;
      for (const kind of ['wallStages', 'wallLoad', 'wallMoment', 'wallFoot']) for (const style of ['simple', 'hatch', 'book', 'sepia', 'accent']) {
        const svg = drawSketch(kind, { sheet, model, decimals: 2 }, { style, uid: 'x' });
        const last = sheet.beam.TreqStage;
        const none = kind === 'wallFoot' && (!last || sheet.beam.foot === 'none' || last.kind !== 'beam' || last.Dreq - last.h <= 0.05);
        if (none ? svg : !svg || /NaN|undefined|Infinity/.test(svg)) empty.push(`${name}/${kind}/${style}`);
      }
    }
    checks.push(check(!empty.length, `Skizzen aller Varianten in 5 Stilen${empty.length ? ` – ${empty.slice(0, 6).join(' | ')}` : ''}`));
    // Momentenskizze: jeder Anker hat seinen Namen, auch eng beieinander (24.12.2026: A_4 fehlte, A_3 stand beim vierten Anker)
    // tief liegende ebenso: Dort reicht die Momentenlinie bis an den Rand, und die Namen stehen trotzdem alle rechts
    const nameless = [];
    let drawn = 0;
    for (const [H, anchors, gws] of [[8, [1, 2, 3, 4, 5]], [8, [1, 1.8, 2.6, 3.4, 4.2]], [9, [1.5, 4.5, 7.5]], [6, [1, 2, 3]], [16, [2, 5, 8, 11, 14]], [5, [2]],
      [9, [5, 6, 7, 8], 6], [9, [6, 7]], [9, [5, 6, 7]], [8, [3.7, 4]], [12, [8, 9, 10, 11]], [14, [9.65, 11, 12.35, 13.7]]]) {
      for (const soil of [[layer(0, 60, 20, 32)], [layer(0, 3, 21, 35), layer(1, 4, 19.5, 27.5), layer(2, 60, 22, 35)]]) {
        const tightWall = wall({ H, T: 6, gws: gws || null }, { anchors }, soil);
        const sheet = computeSheetPile(tightWall);
        for (const style of ['simple', 'hatch', 'book', 'sepia', 'accent']) for (const room of [0, 300, 278]) {
          const svg = drawSketch('wallMoment', { sheet, model: tightWall, decimals: 2 }, { style, uid: 'x', room }) || '';
          if (!svg) continue;
          drawn++;
          const width = Number((svg.match(/viewBox="0 0 ([\d.]+)/) || [])[1]);
          const at = [...svg.matchAll(/<text([^>]*)>([\s\S]*?)<\/text>/g)].map((x) => ({ x: Number((x[1].match(/\bx="([\d.-]+)"/) || [])[1]), y: Number((x[1].match(/\by="([\d.-]+)"/) || [])[1]), text: plainHtml(x[2].replace(/<\/?tspan[^>]*>/g, '')) }));
          const names = anchors.map((z, i) => at.find((x) => x.text === `A${i + 1}`));
          if (names.some((n) => !n || n.x < width - 34) || names.some((n, i) => i && n.y <= names[i - 1].y)) nameless.push(`H ${H}, Anker ${anchors.join('/')}, ${style}, ${room || 'frei'}: ${names.map((n) => (n ? `${n.x}|${n.y}` : 'fehlt')).join(' ')}`);
        }
      }
    }
    checks.push(check(drawn > 200 && !nameless.length, `Momentenskizze: Jeder Anker ist rechts angeschrieben, in der richtigen Reihenfolge (${drawn} Bilder)${nameless.length ? ` – nicht bei ${nameless.length}: ${nameless.slice(0, 4).join(' · ')}` : ''}`));
    const fig = drawFigure(m, computeEarthPressure(m), { sheetPile: r }, { width: 900 });
    const figure = typeof fig === 'string' ? fig : fig.svg;
    const names = plainHtml(figure.replace(/<\/?tspan[^>]*>/g, ''));
    checks.push(check((figure.match(/gb-anchor-head/g) || []).length === 3 && [1, 2, 3].every((nr) => names.includes(`A${nr} = ${fixed(r.beam.maxA[nr - 1].A, 2)}`)), `Hauptskizze: drei Anker mit ihren Kräften (${(names.match(/A\d = [\d.]+/g) || []).join(', ')})`));
  } finally {
    setLanguage(before);
  }
  return { title: 'Mehrfach verankert: Lösungsweg, Karte und Skizzen', checks };
}

// Zweite Prüfrunde (24.12.2026): Lösungsweg von Hand nachrechenbar und ohne doppelte Zeichen
function readingGroup() {
  const checks = [];
  const before = lang();
  const run = (m, mode) => { const r = computeSheetPile(m); return { r, html: sheetSolution(m, null, r, { mode, decimals: 2 }).html }; };
  const stepOf = (html, title) => html.split(/(?=<section class="sol-step)/).find((part) => part.includes(title)) || '';
  const raw = (html) => html.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  const results = (html) => [...html.matchAll(/<[^>]*class="sol-res[^"]*"[^>]*>[\s\S]*?<\/(?:p|div)>/g)].map((m) => raw(m[0]));
  try {
    setLanguage('de');
    const base = run(VARIANTS.Beispiel(), 'exam');
    const all = plainHtml(base.html);
    // Mindesterddruck und Kohäsion: Die Tiefe des Wechsels ist aus den gezeigten Zahlen vorgerechnet (Rechenprüfung 26.12.2026)
    const turned = wall({ H: 8, gws: null, minPressure: true }, { anchors: [1.5, 4.5] }, [layer(0, 40, 20, 26, 12), layer(1, 40, 20, 30, 0, 'passive')]);
    const push = raw(stepOf(run(turned, 'exam').html, 'Aktiver Erddruck bis zur Sohle'));
    const sv = push.match(/\\sigma_\{v\} = [\s\S]*?\\dfrac\{2 \\cdot ([\d.]+) \\cdot \\sqrt\{([\d.]+)\}\}\{([\d.]+) - ([\d.]+)\} \S+ ([\d.]+)/);
    const zt = push.match(/z = z_[\s\S]*? = ([\d.]+) \+ \\dfrac\{([\d.]+) - ([\d.]+)\}\{([\d.]+)\} \S+ ([\d.]+)/);
    const [s1, z1] = [sv && (2 * sv[1] * Math.sqrt(sv[2])) / (sv[3] - sv[4]), zt && Number(zt[1]) + (zt[2] - zt[3]) / zt[4]];
    checks.push(check(sv && zt && Math.abs(s1 - sv[5]) < 0.001 && Math.abs(z1 - zt[5]) < 0.001 && zt[2] === sv[5] && push.includes('Der Wechsel liegt dort, wo beide Drücke gleich gross sind') && /K<sub>ah,min<\/sub> = 0\.\d{3} folgt aus der Formel für K<sub>ah<\/sub> mit φ<sub>min<\/sub> = 40° und δ<sub>min<\/sub> = δ\/φ · 40° = \d+\.\d\d°/.test(push) && push.includes('wechselt der massgebende Druck, gerechnet weiter unten'),
      `Wechsel zum Mindesterddruck: σ_v = ${sv ? sv[5] : '–'}, z = ${zt ? zt[5] : '–'} aus den gezeigten Zahlen`));
    const loose = raw(stepOf(run({ ...turned, minPressure: false }, 'exam').html, 'Aktiver Erddruck bis zur Sohle'));
    checks.push(check(!loose.includes('Der Wechsel liegt'), 'ohne Mindesterddruck: kein Wechsel vorgerechnet'));
    // Ohne Mindesterddruck beginnt die Tabelle unter der Zugzone: die Tiefe ist vorgerechnet (Lesertest 26.12.2026)
    {
      const a = loose.match(/\\sigma_\{v\} = \\dfrac\{2 \\cdot c\}\{\\sqrt\{K_\{ah\}\}\} = \\dfrac\{2 \\cdot ([\d.]+)\}\{\\sqrt\{([\d.]+)\}\} \S+ ([\d.]+)/);
      const b = loose.match(/z = z_[\s\S]*? = ([\d.]+) \+ \\dfrac\{([\d.]+) - ([\d.]+)\}\{([\d.]+)\} \S+ ([\d.]+)/);
      checks.push(check(a && b && Math.abs((2 * a[1]) / Math.sqrt(a[2]) - a[3]) < 0.001 && b[2] === a[3] && Math.abs(Number(b[1]) + (b[2] - b[3]) / b[4] - b[5]) < 0.006 && loose.includes(`Schicht 1 beginnt in der Tabelle erst bei ${b[5]} m`) && !push.includes('beginnt in der Tabelle erst'),
        `Druckbeginn ohne Mindesterddruck: σ_v = ${a ? a[3] : '–'}, z = ${b ? b[5] : '–'} aus den gezeigten Zahlen`));
      // Voraushub, den die Kohäsion allein hält: kein Moment, keine Stelle mit Querkraft null
      const stiff = (minPressure, mode = 'exam', front = 15) => { const r = run(wall({ H: 5, gws: null, q: 0, minPressure }, { anchors: [1.5, 3.5] }, [layer(0, 40, 20, 25, 15), layer(1, 40, 20, 25, front, 'passive')]), mode); return { pre: r.r.beam.stages.find((s) => s.kind === 'cantilever'), html: plainHtml(r.html) }; };
      const [calm, least] = [stiff(false), stiff(true)];
      checks.push(check(calm.pre.M === 0 && calm.html.includes(`Bis h = ${fixed(calm.pre.h, 2)} m drückt der Boden nicht auf sie, die Kohäsion hält ihn: kein Moment.`) && !/Voraushub: Die Wand steht als Kragwand im Boden\. Das grösste/.test(calm.html) && least.pre.M !== 0 && !least.html.includes('kein Moment.'), 'Voraushub ohne Druck auf die Wand: Satz „kein Moment“'));
      // Tabelle unter der Sohle: Zeilen „Mindest“ und die Tiefe des Wechsels
      checks.push(check(/e ah ?, Mindest/.test(least.html) && /Ab \d\.\d+ m ist hinten der Druck mit Kohäsion grösser als der Mindesterddruck\./.test(least.html) && !/, Mindest/.test(calm.html), 'Drücke unter der Sohle: Zeilen „Mindest“, Tiefe des Wechsels genannt'));
      const told = stiff(true, 'explain', 0).html;
      checks.push(check(!told.includes('beginnt bei null') && told.includes('hält der Boden vor der Wand noch weniger, als von hinten drückt'), 'Gleich unter der Sohle: kein „beginnt bei null“ (Kohäsion vor der Wand)'));
    }
    // Mindesterddruck in der ganzen Schicht: kein Wechsel, die Herkunft von K_ah,min steht trotzdem da
    const full = wall({ H: 8, gws: null, minPressure: true }, { anchors: [1.5, 4.5] }, [layer(0, 4, 20, 26, 40), layer(1, 40, 20, 30, 0), layer(2, 40, 20, 30, 0, 'passive')]);
    const whole = raw(stepOf(run(full, 'exam').html, 'Aktiver Erddruck bis zur Sohle'));
    checks.push(check(!whole.includes('Der Wechsel liegt') && /K<sub>ah,min<\/sub> = 0\.\d{3} folgt aus der Formel für K<sub>ah<\/sub> mit φ<sub>min<\/sub> = 40° und δ<sub>min<\/sub>/.test(whole) && !loose.includes('K<sub>ah,min</sub>'),
      'Mindesterddruck ohne Wechsel: Herkunft von K_ah,min genannt'));
    const beam = stepOf(base.html, 'Durchlaufträger im Endzustand');
    checks.push(check(results(beam).some((t) => t.includes('\\mathord{\\sum A + B} = ')), 'Übersicht: «∑A + B» bleibt als Ganzes stehen'));
    checks.push(check(new RegExp(`ist ebenfalls ${fixed(base.r.beam.final.sumLoad, 2)}`).test(plainHtml(beam)), 'Kontrolle der Kräfte nennt die Last, mit der sie verglichen wird'));
    checks.push(check(raw(beam).includes('F_K = e_R \\cdot z_1 = ') && raw(beam).includes('a_K = \\frac{z_1}{2} = '), 'Kragarm: F_K und a_K mit Rechnung'));
    const load = stepOf(base.html, 'Lastfigur im Endzustand').replace(/<p class="sol-note">[\s\S]*?<\/p>/g, ''); // in „Prüfung“ ausgeblendet
    checks.push(check(new RegExp(`z_F = ${fixed(base.r.beam.final.zFoot, 2)} m`).test(plainHtml(load).replace(/z F/g, 'z_F')) || new RegExp(`z_F = ${fixed(base.r.beam.final.zFoot, 2)}`).test(raw(load)), 'Stufe Prüfung nennt die Tiefe des Fussauflagers z_F'));
    checks.push(check(!/also u =|i\.e\. u =/.test(plainHtml(run(VARIANTS.Beispiel(), 'explain').html)), 'u ist nur der Kopfüberstand'));
    checks.push(check(!/derselben Summe/.test(plainHtml(run(VARIANTS.Beispiel(), 'explain').html)) && /Ihre Summe ist f-mal/.test(plainHtml(run(VARIANTS.Beispiel(), 'explain').html)), 'Lastfigur: ihre Summe ist f-mal E_ah'));
    checks.push(check(!/A_max = [\d.]+ kN\/m, M_max/.test(all) && !/A max = [\d.]+ kN\/m, M max/.test(all), 'Vergleich mit dem anderen Fussauflager ohne zweite Werte für A_max und M_max'));
    // Schlussurteil: Nachweiszeile mit ✓ oder ✗ in jeder Stufe
    for (const [T, ok] of [[9, true], [0.5, false]]) {
      const end = stepOf(run(wall({ T }), 'overview').html, 'Massgebende Einbindetiefe');
      checks.push(check(results(end).some((t) => t.includes(`T = ${fixed(T, 2)}`) && t.includes(ok ? '\\ge' : ' < ') && (ok ? /✓|checkmark/ : /✗|✕|×|times/).test(t)), `Eingegebene Tiefe T = ${T} m: Nachweiszeile ${ok ? 'erfüllt' : 'nicht erfüllt'}`));
    }
    // γ_G ≠ 1: w ist der Wasserdruck, erst γ_G · w ist die Last
    const g = stepOf(run(VARIANTS['γ_G 1.35, Kopfüberstand'](), 'exam').html, 'Lastfigur im Endzustand');
    checks.push(check(raw(g).includes('w = \\gamma_w \\cdot (h - z_{\\text{GWS}})') && /\\gamma_G \\cdot w = /.test(raw(g)), 'γ_G = 1.35: w ohne γ_G, danach γ_G · w'));
    const one = plainHtml(run(wall({ H: 5, T: 4 }, { anchors: [1.5] }), 'explain').html);
    checks.push(check(!/zwischen den Ankern|die Lagen dazwischen/.test(one) && /auf der Höhe des Ankers/.test(one), 'Ein einziger Anker: kein «zwischen den Ankern»'));
    const heave = stepOf(run(wall({ T: 9 }), 'explain').html, 'Erforderliche Einbindetiefe (hydraulischer Grundbruch)');
    checks.push(check(heave.indexOf('L_{\\text{hyd}} = ') > 0 && heave.indexOf('L_{\\text{hyd}} = ') < heave.indexOf('class="why"'), 'L_hyd steht vor dem Kasten «Warum»'));
    // Skizzen mit den Zeichen der Rechnung
    const svg = (kind, sheet, model, extra = {}) => plainHtml(drawSketch(kind, { sheet, model, decimals: 2, ...extra }, { style: 'hatch', uid: 'r' }).replace(/<\/?tspan[^>]*>/g, ''));
    const m = VARIANTS.Beispiel();
    const [rect, trap] = ['rect', 'trap'].map((figure) => base.r.beam.finals.find((s) => s.figure === figure));
    checks.push(check(/eR = [\d.]+/.test(svg('wallLoad', base.r, m, { stage: rect })) && /eT = [\d.]+/.test(svg('wallLoad', base.r, m, { stage: trap })), 'Skizze der Last: e_R und e_T wie in der Rechnung'));
    checks.push(check(new RegExp(`Mmax = [\\d.]+ \\(z = ${fixed(base.r.beam.Mstage.Mz, 2)}\\)`).test(svg('wallMoment', base.r, m)), 'Skizze der Momente nennt die Tiefe des grössten Moments'));
    const foot = svg('wallFoot', base.r, m);
    checks.push(check(!foot || (/zF = [\d.]+/.test(foot) && /z0 = [\d.]+/.test(foot)), 'Skizze zum Fussauflager: z_F und z_0'));
    // Karte: grösserer Wert aus zwei Lastfiguren nur, wenn beide gerechnet sind
    const both = plainHtml(sheetHtml(base.r, { T: m.T }));
    const single = VARIANTS['nur Rechteck']();
    checks.push(check(/der grössere Wert aus Rechteck und Trapez/.test(both) && !/der grössere Wert aus Rechteck und Trapez/.test(plainHtml(sheetHtml(computeSheetPile(single), { T: single.T }))), 'Karte erklärt, warum Tabelle und Bild verschiedene Kräfte zeigen'));
    setLanguage('en');
    const en = plainHtml(run(VARIANTS.Beispiel(), 'explain').html) + plainHtml(sheetHtml(base.r, { T: m.T }));
    checks.push(check(!/first dig|first excavation/i.test(en) && /initial excavation/i.test(en), 'Englisch: Bauzustand 0 heisst überall «initial excavation»'));
  } finally {
    setLanguage(before);
  }
  return { title: 'Mehrfach verankert: Lösungsweg lesbar und nachrechenbar', checks };
}

// Zweite Prüfrunde (24.12.2026), unsichere Seite: Urteil bei zu kurzer Wand, Vergleich beim Auflager in der Sohle
function safetyGroup() {
  const checks = [];
  const before = lang();
  const available = { earth: true, sheet: true, wall: true };
  const head = (m) => { const sheet = computeSheetPile(m); return { sheet, s: statusOf(m, { ep: computeEarthPressure(m), sheet, wall: null, crashed: [] }, available) }; };
  const ground = [layer(0, 30, 20, 30)];
  try {
    for (const lng of ['de', 'en']) {
      setLanguage(lng);
      const why = lng === 'de' ? 'Einbindetiefe reicht nicht' : 'Embedment is not enough';
      for (const [T, ok] of [[2, false], [0, false], [9, true]]) {
        const { sheet, s } = head(wall({ H: 8, T, gws: null }, { anchors: [1.5, 4, 6.5] }, ground));
        const card = plainHtml(sheetHtml(sheet, { T }));
        checks.push(check(ok ? s.level !== 'bad' && !s.html.includes(why) : s.level === 'bad' && s.html.startsWith(`${why}: T = ${fixed(T, 2)} m`), `${lng}, T = ${T} m bei T_massg = ${fixed(sheet.Tgov, 2)} m: Kopfzeile ${ok ? 'ohne' : 'mit'} ✗ und Grund`));
        checks.push(check(new RegExp(`T = ${fixed(T, 2)} m <`).test(card.replace(/&lt;/g, '<')) === !ok, `${lng}, T = ${T} m: Karte ${ok ? 'ohne' : 'mit'} ✗ bei der Einbindetiefe`));
      }
    }
    setLanguage('de');
    // Auflager in der Sohle: Die Tiefe aus den Kräften allein ist kleiner als die mit Momentengleichgewicht – nie still
    const m = wall({ H: 9.4, T: 3.1, q: 20, gws: null }, { anchors: [1.6, 4.4, 7.2], foot: 'sole' }, ground);
    const { sheet, s } = head(m);
    const zero = computeAnchoredWall({ ...m, sheetPile: { ...m.sheetPile, foot: 'zero' } });
    const hint = sheet.warnings.concat(sheet.beam ? sheet.beam.warnings : []).find((w) => w.code === 'spAnchorSole');
    checks.push(check(zero.Treq > 1.15 * sheet.Treq && hint && near(hint.params.T, zero.Treq, 1e-9) && s.level === 'warn', `Auflager in der Sohle, T_erf ${fixed(sheet.Treq, 2)} statt ${fixed(zero.Treq, 2)} m: Hinweis nennt beide Tiefen, kein ✓`));
    checks.push(check(message(hint, { decimals: 2 }).includes('T_erf = ') && /T erf = [\d.]+ m\. Umstellen|T_?erf = [\d.]+ m\. Umstellen/.test(plainHtml(sheetHtml(sheet, { T: m.T })).replace(/\s+/g, ' ')), 'Hinweis und Vergleich in der Karte nennen die Einbindetiefe'));
    checks.push(check(/bei einer Einbindetiefe von [\d.]+ m/.test(plainHtml(sheetSolution(m, null, sheet, { mode: 'exam', decimals: 2 }).html)), 'Vergleich im Lösungsweg nennt die Einbindetiefe'));
    // Moment unter dem Fussauflager: Gleichgewicht von Hand (Rechteckregel mit 1 mm), unabhängig von toeMoment
    const deep = wall({ H: 8, T: 6, gws: 8 }, { anchors: [1.5, 4, 6.5] }, ground);
    const r = computeAnchoredWall(deep);
    const numeric = (stage) => {
      const p = stage.pressures;
      const sum = (segs, z) => segs.reduce((v, x) => (z > x.z0 && z <= x.z1 ? v + x.p0 + ((x.p1 - x.p0) * (z - x.z0)) / (x.z1 - x.z0) : v), 0);
      let [V, M, low, at] = [stage.B, 0, 0, 0];
      const dz = 0.001;
      for (let z = stage.zFoot + dz / 2; z < stage.D0; z += dz) {
        const q = sum(p.passive, z) / PASSIVE_FACTOR - r.gammaG * (sum(p.active, z) + sum(p.water, z));
        M -= V * dz - (q * dz * dz) / 2;
        V -= q * dz;
        if (M < low) { low = M; at = z + dz / 2; }
      }
      return { low, at, end: M };
    };
    const big = r.Mstage;
    const own = numeric(big);
    checks.push(check(big.atToe && near(r.M, 53.62, 0.01) && near(r.Mz, 9.8, 0.01) && near(own.low, r.Msigned, 0.1) && near(own.at, r.Mz, 0.01) && Math.abs(own.end) < 0.1, `Grösstes Moment unter dem Fussauflager: ${fixed(r.Msigned, 2)} kNm/m in ${fixed(r.Mz, 2)} m (bis 24.12.2026: 43.37), am Drehpunkt wieder null`));
    checks.push(check(r.stages.filter((stage) => stage.toe).every((stage) => near(numeric(stage).low, stage.toe.M, Math.max(0.1, 0.003 * Math.abs(stage.toe.M)))), 'Moment unter dem Fussauflager in jedem Bauzustand wie die eigene Integration'));
    const line = momentLine(big);
    checks.push(check(near(line[line.length - 1][0], big.D0, 1e-9) && near(line[line.length - 1][1], 0, 1e-6) && near(Math.min(...line.map((q) => q[1])), big.M, 1e-9), 'Momentenlinie reicht bis zum Drehpunkt'));
    checks.push(check(computeAnchoredWall({ ...deep, sheetPile: { ...deep.sheetPile, foot: 'sole' } }).stages.every((stage) => !stage.toe), 'Auflager in der Sohle: kein Einspannmoment'));
    const way = sheetSolution(deep, null, computeSheetPile(deep), { mode: 'exam', decimals: 2 }).html;
    checks.push(check(/unter dem Fussauflager in der Tiefe z = 9\.80/.test(plainHtml(way)) && /M = \\dfrac\{M_\{Eph\}\}/.test(way) && /Moment um z \[kNm\/m\]/.test(plainHtml(way)), 'Lösungsweg zeigt die Rechnung zum Moment unter dem Fussauflager'));
    // Voraushub: weiche Schicht unter einer festen. Die Querkraft wird mehrmals null, es zählt das grösste Moment (eigene
    // Rechteckregel mit 1 mm, unabhängig von cantileverStage)
    const dig = (stage, gammaG) => {
      const p = stage.pressures;
      const sum = (segs, z) => segs.reduce((v, x) => (z > x.z0 && z <= x.z1 ? v + x.p0 + ((x.p1 - x.p0) * (z - x.z0)) / (x.z1 - x.z0) : v), 0);
      let [V, M, top, at] = [0, 0, 0, 0];
      const dz = 0.001;
      for (let z = dz / 2; z < stage.zTurn; z += dz) {
        const q = gammaG * (sum(p.active, z) + sum(p.water, z)) - sum(p.passive, z) / PASSIVE_FACTOR;
        M += V * dz + (q * dz * dz) / 2;
        V += q * dz;
        if (M > top) { top = M; at = z + dz / 2; }
      }
      return { top, at };
    };
    for (const [name, m2, want] of [
      ['weiche Schicht unter fester', wall({ H: 4, T: 6, gws: null }, { anchors: [2], gammaG: 1.35 }, [layer(0, 4, 20, 33), layer(1, 2, 18, 15), layer(2, 40, 21, 34)]), 117.97],
      ['ein Boden', wall({ H: 6, T: 6, gws: null }, { anchors: [2] }, ground), null],
    ]) {
      const pre = computeAnchoredWall(m2).stages.find((stage) => stage.kind === 'cantilever');
      const own2 = dig(pre, m2.sheetPile.gammaG);
      checks.push(check(near(-pre.M, own2.top, 0.3) && near(pre.Mz, own2.at, 0.02) && (want === null || near(-pre.M, want, 0.3)), `Voraushub, ${name}: M = ${fixed(-pre.M, 2)} kNm/m in ${fixed(pre.Mz, 2)} m wie die eigene Integration (${fixed(own2.top, 2)})`));
    }
    // Steht die Wand im Voraushub gar nicht, wächst das Moment bis zum Ende der Suche: Diese Zahl darf nie als M_max dastehen
    const falls = computeAnchoredWall(wall({ H: 5, T: 6, gws: null }, { anchors: [1.5], gammaG: 1.35, foot: 'sole' }, [layer(0, 3, 20, 30), layer(1, 1, 21, 32), layer(2, 40, 17, 8)]));
    const free0 = falls.stages.find((stage) => stage.kind === 'cantilever');
    checks.push(check(codes(falls.errors).includes('spAnchorNoSupport') && free0.zTurn === null && falls.M < 200 && free0.Mz < 6, `Voraushub ohne Halt im weichen Boden: Fehler, und M_max = ${fixed(falls.M, 2)} kNm/m bleibt das der Bauzustände (nicht das Moment am Ende der Suche)`));
    // Voraushub bei zu kurz eingegebenem Boden oder ohne Halt weiter unten (Entscheid 25.12.2026): Auch dann zählt das grösste
    // Moment, nicht die erste Stelle ohne Querkraft. Von Hand: Rechteckregel mit 1 mm bis zum Ende des Bodens, Maximum nur
    // dort, wo die Querkraft null wird
    const peakAt = (stage, gammaG) => {
      const p = stage.pressures;
      const sum = (segs, z) => segs.reduce((v, x) => (z > x.z0 && z <= x.z1 ? v + x.p0 + ((x.p1 - x.p0) * (z - x.z0)) / (x.z1 - x.z0) : v), 0);
      let [V, M, top, at, first] = [0, 0, 0, 0, null];
      const dz = 0.001;
      for (let z = dz / 2; z < stage.D && M > -1e-9; z += dz) {
        const q = gammaG * (sum(p.active, z) + sum(p.water, z)) - sum(p.passive, z) / PASSIVE_FACTOR;
        M += V * dz + (q * dz * dz) / 2;
        if (V > 0 && V + q * dz <= 0) {
          if (first === null) first = M;
          if (M > top) { top = M; at = z + dz / 2; }
        }
        V += q * dz;
      }
      return { top, at, first };
    };
    for (const [name, changes, sheetOf, layers, want] of [
      ['15° unter 33°, Boden endet in 6 m', { H: 4, T: 2 }, {}, [layer(0, 4, 20, 33), layer(1, 1, 18, 15), layer(2, 1, 21, 34)], 83.71],
      ['10° unter 33°, Boden endet in 8 m', { H: 3, T: 2 }, {}, [layer(0, 4, 20, 33), layer(1, 3, 18, 10), layer(2, 1, 21, 34)], 331.01],
      ['kein Halt in 3° darunter', { H: 3, T: 6, continueLast: true }, { anchors: [1], foot: 'sole' }, [layer(0, 3, 20, 33), layer(1, 2, 18, 8), layer(2, 0.5, 21, 34), layer(3, 40, 17, 3)], 42.78],
    ]) {
      const m2 = wall({ gws: null, continueLast: false, ...changes }, { anchors: [2], gammaG: 1.35, ...sheetOf }, layers);
      const pre = computeAnchoredWall(m2).stages.find((stage) => stage.kind === 'cantilever');
      const own3 = peakAt(pre, 1.35);
      checks.push(check(pre.zTurn === null && near(-pre.M, own3.top, 0.3) && near(pre.Mz, own3.at, 0.02) && near(-pre.M, want, 0.02) && own3.top > own3.first + 10,
        `Voraushub, ${name}: M = ${fixed(-pre.M, 2)} kNm/m in ${fixed(pre.Mz, 2)} m wie die eigene Integration (${fixed(own3.top, 2)}), nicht die erste Stelle (${fixed(own3.first, 2)})`));
    }
    // Glatte Wand: vorne nie mehr Reibung als hinten (Entscheid 25.12.2026). Ohne Reibung ist K_ph = tan²(45° + φ/2)
    {
      const at = (delta) => { const mm = wall({ H: 8, T: 6, gws: null, delta }, { anchors: [1.5, 4, 6.5] }, ground); return { mm, r: computeAnchoredWall(mm), ep: computeEarthPressure(mm) }; };
      const KphOf = (one) => one.r.stages[0].pressures.passive.reduce((v, x) => Math.max(v, (x.p1 - x.p0) / (x.z1 - x.z0)), 0) / 20; // e_ph wächst mit γ·K_ph
      const [smooth, third, rough] = ['0', '1/3', '2/3'].map(at);
      const flat = Math.tan(((45 + 30 / 2) * Math.PI) / 180) ** 2;
      const rad = Math.PI / 180;
      const inclined = Math.cos(30 * rad) ** 2 / (1 - Math.sqrt((Math.sin(40 * rad) * Math.sin(30 * rad)) / Math.cos(10 * rad))) ** 2;
      checks.push(check(near(KphOf(smooth), flat, 0.006) && near(KphOf(third), inclined, 0.006) && near(KphOf(rough), inclined, 0.006), `Mehrere Anker: K_ph = ${fixed(KphOf(smooth), 3)} bei glatter Wand (tan²(45° + φ/2) = ${fixed(flat, 3)}), sonst ${fixed(KphOf(third), 3)} mit φ/3`));
      checks.push(check(smooth.r.Treq > third.r.Treq + 1 && smooth.r.M > third.r.M, `Glatte Wand braucht mehr Einbindetiefe: ${fixed(smooth.r.Treq, 2)} statt ${fixed(third.r.Treq, 2)} m`));
      checks.push(check(near(smooth.ep.passive.parts[0].Kexact, flat, 1e-6) && smooth.ep.passive.parts[0].delta === 0 && near(third.ep.passive.parts[0].Kexact, inclined, 1e-6), 'Karte und Skizze (Erddruck) rechnen mit demselben K_ph wie der Lösungsweg'));
      for (const [lng, zero, usual] of [['de', 'Eine glatte Wand hat auch vorne keine Reibung', 'δ_p* = φ/3'], ['en', 'A smooth wall has no friction in front either', 'δ_p* = φ/3']]) {
        setLanguage(lng);
        const text = (one) => sheetSolution(one.mm, null, computeSheetPile(one.mm), { mode: 'exam', decimals: 2 }).html.replace(/<sub>([^<]*)<\/sub>/g, '_$1').replace(/<[^>]+>/g, '');
        checks.push(check(text(smooth).includes(zero) && !text(smooth).includes(usual) && text(third).includes(usual) && !text(third).includes(zero), `Lösungsweg sagt, welche Wandreibung vorne gilt (${lng})`));
      }
      setLanguage('de');
      // Kragwand und ein Anker nach Kap. 8 bleiben bei φ/3 (Tabelle der Schule)
      const kap8 = emptyModel();
      Object.assign(kap8, { mode: 'sheetPile', H: 4, T: 4, gws: null, delta: '0' });
      kap8.layers = ground.map((l) => ({ ...l }));
      checks.push(check(near(computeEarthPressure(kap8).passive.parts[0].Kexact, inclined, 1e-6), 'Spundwand nach Tabelle: vorne weiterhin φ/3'));
    }
    // aufgerundete Tiefen: danach überall dieselbe Zahl
    let odd = '';
    let seen = 0;
    for (const [H, T, gws, gammaG] of [[7.5, 6, 2, 1.35], [6.8, 3, null, 1], [9, 4, 4, 1], [8.3, 9, 3.1, 1.35], [10.2, 5, 5.5, 1], [5.6, 2.4, 1.2, 1]]) {
      const mm = wall({ H, T, gws }, { anchors: [1.5, H * 0.6], gammaG }, ground);
      const html = sheetSolution(mm, null, computeSheetPile(mm), { mode: 'exam', decimals: 2 }).html.replace(/<table[\s\S]*?<\/table>/g, '');
      for (const g of html.matchAll(/\\Rightarrow\\; \\underline\{\\underline\{(\d+\.\d\d)/g)) {
        seen++;
        const down = (Number(g[1]) - 0.01).toFixed(2);
        const rest = html.slice(g.index + g[0].length);
        if (new RegExp(`[^0-9.]${down.replace('.', '\\.')}(?![0-9])`).test(rest)) odd = `${g[1]} und danach ${down} (H = ${H})`;
      }
    }
    checks.push(check(seen > 3 && !odd, `Aufgerundete Tiefe wird überall gleich weiterverwendet (${seen} Stellen) ${odd}`));
  } finally {
    setLanguage(before);
  }
  return { title: 'Mehrfach verankert: Urteil auf der sicheren Seite', checks };
}

// Wand ohne Auflager im Boden, nur Endzustand (Entscheid des Nutzers 25.12.2026)
function freeGroup() {
  const checks = [];
  const before = lang();
  const one = [layer(0, 60, 20, 30)];
  const none = (changes, sheet, layers = one) => wall({ T: 0, q: 0, gws: null, ...changes }, { foot: 'none', ...sheet }, layers);
  try {
    setLanguage('de');
    // Von Hand: K_ah = 0.304 (φ = 30°, δ = 10°), E_ah = 0.304 · 20 · 6²/2 = 109.44, e_R = 1.3 · 109.44 / 6 = 23.71 kN/m²;
    // A_2 = p·H·(H/2 − z_1)/(z_2 − z_1), M über Anker 2 = −p · 1.6²/2
    const r = computeSheetPile(none({ H: 6 }, { anchors: [1.2, 4.4], loadFigure: 'rect' }));
    const p = (1.3 * 0.304 * 20 * 18) / 6;
    const A2 = (p * 6 * (3 - 1.2)) / 3.2;
    checks.push(check(r.beam.ok && near(r.beam.maxA[1].A, A2, 0.01) && near(r.beam.maxA[0].A, p * 6 - A2, 0.01) && near(r.M, (p * 1.6 ** 2) / 2, 0.01) && near(r.beam.Mz, 4.4),
      `Zwei Anker, Rechteck von Hand: A = ${f(p * 6 - A2, 2)} / ${f(A2, 2)} kN/m, M = ${f((p * 1.6 ** 2) / 2, 2)} kNm/m (App ${f(r.beam.maxA.map((a) => a.A), 2)}, ${f(r.M, 2)})`));
    // Trapez von Hand: e_T = 1.3 · E_ah / (h − z_1/3 − (h − z_2)/3), Kragarm unten 2/3 · e_T · l mit Schwerpunkt 13/36 · l
    const t = computeSheetPile(none({ H: 6 }, { anchors: [1.2, 4.4], loadFigure: 'trap' })).beam;
    const eT = (1.3 * 109.44) / (6 - 0.4 - 1.6 / 3);
    checks.push(check(near(t.final.e, eT, 0.01) && near(t.final.anchors[1].M, -((2 / 3) * eT * 1.6 * (13 / 36) * 1.6), 0.01), `Trapez: e_T = ${f(eT, 2)} kN/m², Kragmoment am letzten Anker ${f(t.final.anchors[1].M, 2)} kNm/m`));
    // Gegen Balkenelemente, mit Wasser und Schichten
    const off = [];
    for (const [H, anchors, gws] of [[9, [1.5, 4.5, 7.5], 4], [9, [1, 3, 5, 7], 2], [12, [1.5, 4, 6.5, 9, 11], null], [5, [1, 3.5], 3], [7, [0, 3, 5.5], null]]) {
      const b = computeAnchoredWall(none({ H, gws, q: 10 }, { anchors }, GROUND));
      if (!b.ok || b.finals.length !== 2) { off.push(`H ${H}: ${codes(b.errors).join()}`); continue; }
      for (const s of b.finals) {
        // H 9 mit vier Ankern: Der lange Kragarm unten hebt Anker 3 ab, er trägt nicht mit
        const held = s.anchors.filter((a) => !a.slack);
        const other = stiffness(held.map((a) => a.z), s.loads);
        if (!nearAll(held.map((a) => a.A), other.reactions, 1e-3) || !nearAll(held.map((a) => a.M), other.M, 1e-3) || other.reactions.some((v) => v < 0) || !near(loadForce(s.loads), other.reactions.reduce((x, v) => x + v, 0), 1e-3)) off.push(`H ${H}, ${s.figure}`);
      }
    }
    checks.push(check(!off.length, `Zwei bis fünf Anker mit Wasser und Schichten: gleich wie mit Balkenelementen${off.length ? ` – ${off.join(' · ')}` : ''}`));
    // Nur der Endzustand, keine Einbindetiefe, Vergleich mit dem Fussauflager
    const m = none({ H: 9, q: 10 }, { anchors: [1.5, 4.5, 7.5] }, GROUND);
    const s = computeSheetPile(m);
    const zero = computeSheetPile({ ...m, sheetPile: { ...m.sheetPile, foot: 'zero' } });
    checks.push(check(s.beam.stages.every((x) => x.nr === 3 && x.free && x.B === null) && s.beam.table.length === 1 && s.Treq === 0 && s.Tgov === 0 && s.TgovBy === 'free' && s.length === 9 && !s.beam.toe,
      'Nur der Endzustand; ohne Grundbruch keine Einbindetiefe, Profillänge = H'));
    checks.push(check(s.beam.other.foot === 'zero' && near(s.beam.other.A, zero.beam.A, 1e-9) && near(s.beam.other.M, zero.M, 1e-9), 'Vergleich: dieselben Werte wie mit Fussauflager im Lastnullpunkt'));
    checks.push(check(codes(s.warnings).filter((c) => c === 'spAnchorFreeOnly').length === 1 && !has(zero, 'spAnchorFreeOnly') && codes(s.warnings).every((c) => !/Foot|Thin|Skip|DeepToe|Sole|DigHigh/.test(c)), `Hinweis zu den Bauzuständen genau einmal, keiner zum Fuss (${codes(s.warnings).join(', ')})`));
    const deep = computeSheetPile({ ...m, T: 6, continueLast: false });
    checks.push(check(near(deep.beam.A, s.beam.A, 1e-9) && near(deep.M, s.M, 1e-9) && deep.Tgov === 0, 'Die eingegebene Einbindetiefe ändert nichts'));
    const wet = computeSheetPile(none({ H: 9, gws: 6, T: 4 }, { anchors: [1.5, 4.5, 7.5] }, GROUND));
    checks.push(check(wet.TgovBy === 'hydraulic' && wet.Tgov === wet.hydraulic.treq && wet.Treq === 0 && wet.warnings.some((w) => w.code === 'spAnchorFreeOnly' && w.params.water), `Mit Grundwasser über der Sohle bleibt die Tiefe aus dem hydraulischen Grundbruch (${f(wet.Tgov, 2)} m)`));
    // Fehler: eine Lage, kippende Wand
    checks.push(check(codes(computeSheetPile(none({ H: 4 }, { anchors: [2] })).errors).join() === 'spAnchorFree', 'Nur eine Lage: eigene Meldung'));
    const low = computeSheetPile(none({ H: 5 }, { anchors: [0.6, 1.6] }));
    const high = computeSheetPile(none({ H: 5 }, { anchors: [3.2, 4.2] }));
    checks.push(check(low.errors.length === 1 && low.errors[0].params.below && low.errors[0].params.nr === 2 && !high.errors[0].params.below && high.errors[0].params.nr === 1 && !has(low, 'spAnchorFreeOnly') && low.M === null,
      'Last unter der untersten oder über der obersten Lage: Fehler am richtigen Anker, kein Ergebnis'));
    checks.push(check(message(low.errors[0]).includes('unter der untersten Lage') && message(high.errors[0]).includes('über der obersten Lage'), 'Die Meldung nennt die richtige Seite'));
    // zwei Anker gleich weit über und unter der Mitte: beide tragen die halbe Last
    const even = computeAnchoredWall(none({ H: 6 }, { anchors: [2, 4], loadFigure: 'rect' }));
    checks.push(check(near(even.maxA[0].A, even.maxA[1].A, 1e-9), 'Symmetrische Lagen: gleiche Kräfte'));
    // Modell: bleibt beim Speichern erhalten, Unbekanntes fällt auf die Vorgabe, Voraushub zählt nicht
    const back = sanitizeModel(JSON.parse(JSON.stringify(m)));
    checks.push(check((back.model || back).sheetPile.foot === 'none' && !inputIssues({ ...m, sheetPile: { ...m.sheetPile, overdig: 9 } }, { coefFromTable: false }).length, 'Speichern und laden behält die Wahl; das ausgeblendete Δ sperrt nichts'));
    const depth = JSON.stringify(termsFor('beam').find((x) => /massg/.test(x.sym)).text);
    checks.push(check(/die grösste Tiefe, die ein Nachweis verlangt/.test(depth) && /the largest depth that a check requires/.test(depth), 'Begriff T_massg passt auch ohne Fussauflager, wo die Statik keine Tiefe verlangt'));
    // Lagen nahe beieinander: Fällt eine nach der anderen aus, blieb früher die falsche weg (Prüfung 25.12.2026). Richtig ist die
    // Auswahl, in der alle tragenden ziehen und keine weggelassene ziehen würde, wenn man sie dazunimmt (Balkenelemente)
    const wrong = [];
    for (const [foot, H, anchors, changes, phi, figure, want] of [['none', 10.8, [0.6, 0.9, 4.3, 6.6], { q: 10 }, 30, 'rect', [100.73, 0, 0, 402.91]], ['zero', 11.4, [0.5, 0.8, 3.4, 4.9, 7.1], { q: 20, gws: 4.7 }, 30.5, 'rect', [76.98, 0, 0, 0, 726.32]]]) {
      const b = computeAnchoredWall(none({ H, ...changes }, { anchors, foot }, [layer(0, 90, 20, phi)]));
      const st = b.finals.find((x) => x.figure === figure);
      const toe = foot === 'none' ? [] : [st.zFoot];
      const own = st.anchors.filter((a) => !a.slack).map((a) => a.z);
      const pulls = stiffness([...own, ...toe], st.loads).reactions.slice(0, own.length).every((v) => v >= -1e-3);
      const left = anchors.filter((z) => !own.includes(z)).every((z) => { const more = [...own, z].sort((x, y) => x - y); return stiffness([...more, ...toe], st.loads).reactions[more.indexOf(z)] <= 1e-3; });
      if (!nearAll(st.anchors.map((a) => a.A), want, 0.02) || !pulls || !left) wrong.push(`${foot}, H ${H}: ${f(st.anchors.map((a) => a.A), 2)}`);
    }
    checks.push(check(!wrong.length, `Lagen nahe beieinander: Es fallen die richtigen aus, mit und ohne Fussauflager${wrong.length ? ` – ${wrong.join(' · ')}` : ''}`));
    // Hinweis bei Grundwasser über der Sohle: Die Wand muss tiefer reichen, und der Druck dort fehlt in den Kräften
    const wetText = message(wet.warnings.find((w) => w.code === 'spAnchorFreeOnly'));
    checks.push(check(/muss die Wand tiefer reichen/.test(wetText) && /können darum zu klein sein/.test(wetText) && !/Grundwasser/.test(message(s.warnings.find((w) => w.code === 'spAnchorFreeOnly'))), 'Grundwasser über der Sohle: Der Hinweis sagt, dass die Kräfte zu klein sein können'));
    // Oberste Lage auf OK Gelände: ganze Sätze, und M_1 = 0 steht da
    const flush = none({ H: 9 }, { anchors: [0, 4, 7.5] });
    const words2 = plainHtml(sheetSolution(flush, null, computeSheetPile(flush), { mode: 'exam', decimals: 2 }).html);
    checks.push(check(/also ist M ?1 = 0\. Das Kragmoment M ?3 ist schon bekannt/.test(words2) && /bei Anker 3 steht statt V ?j\+1,o/.test(words2), 'Lage auf OK Gelände: Sätze zum Kragmoment und zu den Kräften vollständig'));
    // Unterer Kragarm mit Wasser oder über einen ausgefallenen Anker: Kraft und Moment aus der Last darunter, mit den gezeigten
    // Zahlen nachgerechnet (Prüfung 25.12.2026: Der Hebelarm stand ohne Herkunft da)
    const odd = [];
    for (const [name, changes, sheetOf, layers] of [['Wasser über dem Anker', { H: 9, gws: 6, T: 6 }, { anchors: [1.5, 4.5, 7.5] }, GROUND], ['Wasser unter dem Anker', { H: 5, gws: 4.2, T: 4 }, { anchors: [1, 3.5], loadFigure: 'trap', gammaG: 1.35 }], ['letzter Anker fällt aus', { H: 7.4 }, { anchors: [1, 6, 7] }]]) {
      for (const decimals of [2, 3]) {
        const model = none(changes, sheetOf, layers);
        const sheet = computeSheetPile(model);
        const html = sheetSolution(model, null, sheet, { mode: 'exam', decimals }).html;
        // vom Text zum Kragarm bis zum Stützmoment des Ankers
        const part = html.slice(html.indexOf('Kragarm unter Anker'));
        const first = (part.match(/<table[\s\S]*?<\/table>/) || [''])[0];
        const lines = [...first.matchAll(/<tr[\s\S]*?<\/tr>/g)].map((x) => [...x[0].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => c[1].replace(/<[^>]+>/g, ''))).filter((c) => /\d/.test(c[0] || ''));
        // vorgerechnet ist die Lastfigur mit der grössten Ankerkraft
        const top = (x) => Math.max(...x.anchors.map((v) => v.A));
        const anchor = [...sheet.beam.finals].sort((x, y) => top(y) - top(x))[0].anchors.filter((v) => !v.slack).pop();
        const [F, M] = lines.reduce(([x, y], c) => { const [a, b2] = c[0].split('–').map((v) => Number(v.replace(/[^\d.]/g, ''))); const [p0, p1, l] = [Number(c[1]), Number(c[2]), b2 - a]; const o = a - anchor.z; return [x + ((p0 + p1) / 2) * l, y + p0 * l * (o + l / 2) + ((p1 - p0) / 2) * l * (o + (2 * l) / 3)]; }, [0, 0]);
        const end = part.indexOf(`M_{${anchor.nr}} = -`);
        const shown = part.slice(end, end + 300);
        const FU = Number((part.slice(0, end).match(/F_U = [\s\S]*?([\d.]+)\\,/) || [])[1]);
        if (!lines.length || end < 0 || !near(M, -anchor.M, 0.02 + 0.003 * M) || !near(F, FU, 0.02 + 0.002 * F) || !shown.includes(`${fixed(-anchor.M, decimals)}\\,`) || part.slice(0, end).includes('a<sub>U</sub>')) odd.push(`${name} (${decimals}): M ${f(M, 2)} / ${f(anchor.M, 2)}, F_U ${f(F, 2)} / ${f(FU, 2)}`);
      }
    }
    checks.push(check(!odd.length, `Unterer Kragarm: F_U und M aus der Last darunter nachgerechnet${odd.length ? ` – ${odd.join(' · ')}` : ''}`));
    // Knick der Lastfigur zwischen den Lagen (z = 7.1333 m): Die vorgerechnete Zeile geht mit den gezeigten Zahlen auf, sonst steht „≈“
    const broken = none({ H: 7.4 }, { anchors: [1, 6, 7] });
    const sums = [0, 1, 2, 3, 4].map((decimals) => {
      const html = sheetSolution(broken, null, computeSheetPile(broken), { mode: 'exam', decimals }).html;
      const row = html.slice(html.indexOf('Kragarm unter Anker')).match(/([\d.]+) \\cdot \\mathord\{\(([\d.]+) - ([\d.]+)\)\} \+ \\dfrac\{([\d.]+) - [\d.]+\}\{2\} \\cdot \\mathord\{\([\d. -]+\)\} (=|\\approx) \\mathord\{([\d.]+) - ([\d.]+)\}/);
      if (!row) return 'fehlt';
      const [p0, z1, z0, p1, R, D] = [1, 2, 3, 4, 6, 7].map((i) => Number(row[i]));
      const off = Math.max(Math.abs(p0 * (z1 - z0) - R), Math.abs(((p0 - p1) / 2) * (z1 - z0) - D));
      return off <= (row[5] === '=' ? 0.5 * 10 ** -(row[6].split('.')[1] || '').length + 1e-9 : 0.02) ? '' : row[0];
    });
    checks.push(check(sums.every((x) => !x), `Unterer Kragarm: Rechteck und Dreieck gehen mit den gezeigten Zahlen auf (0 bis 4 Stellen)${sums.filter(Boolean).length ? ` – ${sums.filter(Boolean)[0]}` : ''}`));
    // Rechteck allein: Die Kraft im Moment ist dieselbe Zahl wie in der Zeile davor (stand als 86.271 neben 86.27)
    const plain = none({ H: 7.2 }, { anchors: [0.4, 5.2, 6.1], loadFigure: 'rect' });
    const twice = [0, 1, 2, 3, 4].map((decimals) => {
      const html = sheetSolution(plain, null, computeSheetPile(plain), { mode: 'exam', decimals }).html;
      const part = html.slice(html.indexOf('Kragarm unter Anker'));
      const F = (part.match(/F_U = [\d.]+ \\cdot \\mathord\{\([\d. -]+\)\} (?:=|\\approx) ([\d.]+)/) || [])[1];
      const M = (part.match(/M_\{2\} = -([\d.]+) \\cdot/) || [])[1];
      return F && F === M ? '' : `${decimals} Stellen: F_U ${F}, im Moment ${M}`;
    }).filter(Boolean);
    checks.push(check(!twice.length, `Unterer Kragarm, Rechteck: im Moment steht dieselbe Kraft wie in der Zeile davor${twice.length ? ` – ${twice.join(' · ')}` : ''}`));
    checks.push(check(/zeigt nur eine davon/.test(plainHtml(sheetHtml(s, { T: 0 }))) && !/Bild links/.test(plainHtml(sheetHtml(s, { T: 0 }))), 'Karte: „das Bild mit der Last“ stimmt auch am Handy, wo die Bilder untereinander stehen'));
    // Texte: nichts von Fussauflager, Bauzustand-Nummern oder nötiger Tiefe, wo es sie nicht gibt
    for (const [code, words] of [['de', { stage: /Bauzustand \d|Voraushub/, final: 'Endzustand', head: 'nur Endzustand', card: 'Bemessung im Endzustand', compare: 'mit allen Bauzuständen und Fussauflager im Lastnullpunkt', T: 'Einbindetiefe', part: 'System und Last ' }],
      ['en', { stage: /[Ss]tage \d|[Ii]nitial/, final: 'inal stage', head: 'final stage only', card: 'Design in the final stage', compare: 'with all construction stages and the toe support', T: 'mbedment', part: 'System and load ' }]]) {
      setLanguage(code);
      const way = plainHtml(sheetSolution(m, null, s, { mode: 'explain', decimals: 2, sketch: {} }).html);
      const card = plainHtml(sheetHtml(s, { T: 0 }));
      const line = (model, sheet) => plainHtml(statusOf(model, { ep: computeEarthPressure(model), sheet, wall: null, crashed: [] }, { earth: true, sheet: true, wall: true }).html);
      const head = line(m, s);
      checks.push(check(!words.stage.test(way) && !/T_? ?(?:erf|req)\b|\bB\b = |z_? ?F\b/.test(way) && way.includes(words.final), `${code}: Lösungsweg ohne Bauzustand-Nummern, T_erf und Fussauflager`));
      checks.push(check(way.includes(words.part) && !/V j \+1/.test(way), `${code}: Überschrift „${words.part}“ ohne Bauzustände`));
      checks.push(check(card.includes(words.card) && card.includes(words.compare) && !/kN\/m B |\bB kN/.test(card), `${code}: Karte im Endzustand, ohne Spalte B, mit Vergleich`));
      checks.push(check(head.includes(words.head) && !head.includes(words.T) && line({ ...m, gws: 6, T: 6 }, computeSheetPile({ ...m, gws: 6, T: 6 })).includes(words.T), `${code}: Kopfzeile nennt „${words.head}“, die Einbindetiefe nur beim Grundbruch`));
    }
  } catch (error) {
    checks.push(check(false, `bricht ab: ${error.message}`));
  } finally {
    setLanguage(before);
  }
  return { title: 'Mehrfach verankert: ohne Auflager im Boden', checks };
}

// Rechenprüfung 26.12.2026: Boden hinter der Wand bis zum Fuss, Schichtrest von genau 1 cm, und was im Lösungsweg fehlte
// oder nur im Normalfall stimmte. visible: der Lösungsweg der Stufe Prüfung ohne die dort ausgeblendeten Sätze
function followGroup() {
  const checks = [];
  const before = lang();
  const visible = (m, decimals = 2, sheet = computeSheetPile(m)) => plainHtml(sheetSolution(m, null, sheet, { mode: 'exam', decimals }).html.replace(/<p class="sol-note">[\s\S]*?<\/p>/g, '')).replace(/&#39;/g, "'").replace(/&lt;/g, '<');
  const tex = (m, decimals = 2) => sheetSolution(m, null, computeSheetPile(m), { mode: 'exam', decimals }).html.replace(/&amp;/g, '&').replace(/&#39;/g, "'");
  const warn = (m, code) => (computeSheetPile(m).warnings || []).find((w) => w.code === code);
  const both = (make, fn) => ['de', 'en'].map((code) => { setLanguage(code); return fn(make()); });
  const sand = (phi = 31) => [layer(0, 60, 20, phi)];
  try {
    setLanguage('de');
    // eigene Schichten vor der Wand, Boden hinter der Wand endet über dem nötigen Fuss: früher T_erf ohne Fehler, Übernehmen scheiterte
    const short = (deep) => wall({ H: 6, T: 2.5, gws: null, continueLast: false }, { anchors: [1.6, 4.2] }, [layer(0, deep, 20, 31), layer(1, 14, 20, 31, 0, 'passive')]);
    const ends = computeSheetPile(short(8.7));
    const item = ends.errors.find((e) => e.code === 'spAnchorSoilShort');
    checks.push(check(item && near(item.params.covered, 8.7, 1e-9) && item.params.depth > 8.7 && ends.length === null, `Boden hinter der Wand endet auf 8.70 m, Fuss tiefer: Fehler statt Länge (${codes(ends.errors).join() || 'keiner'})`));
    checks.push(check(computeSheetPile(short(12)).ok && computeSheetPile({ ...short(8.7), continueLast: true }).ok && solveSheetPileDepth(short(12)).ok, 'Reicht der Boden (oder wird er fortgesetzt), rechnet und übernimmt die App'));
    checks.push(check(item && /der eingegebene Boden hinter der Wand aber nur bis 8\.70 m/.test(message(item)) && !/(hinter|vor) der Wand/.test(text('spAnchorSoilShort', { depth: 9, covered: 8.7 })), 'Boden zu kurz: Die Meldung sagt, auf welcher Seite'));
    const shallow = computeSheetPile(wall({ H: 6, T: 1, gws: 1, continueLast: false }, { anchors: [1.6, 4.2], foot: 'none' }, [layer(0, 30, 20, 31), layer(1, 2.5, 20, 31, 0, 'passive')])).errors.find((e) => e.code === 'spAnchorSoilShort');
    checks.push(check(shallow && shallow.params.side === 'front' && near(shallow.params.covered, 8.5, 1e-9) && /der eingegebene Boden vor der Wand aber nur bis 8\.50 m/.test(message(shallow)), 'Boden vor der Wand zu kurz: ebenso'));
    // Aushub genau 1 cm über der Sohle: Der Rest der aktiven Schicht vor der Wand zählt mit seinem eigenen Boden
    const crumb = computeAnchoredWall(wall({ H: 4.31, gws: null }, { anchors: [1.3, 3.3], overdig: 1 }, [layer(0, 60, 21, 36, 15), layer(1, 3, 18, 31, 5, 'passive'), layer(2, 60, 20, 26, 5, 'passive')]));
    const stage = crumb.stages.find((s) => s.nr === 1);
    const [first, second] = stage.pressures.ep.passive.parts;
    checks.push(check(near(stage.h, 4.3, 1e-9) && first.phi === 36 && near(first.h, 0.01, 1e-9) && second.phi === 31 && near(second.top, 4.31, 1e-9), `Rest von genau 1 cm vor der Wand bleibt eine eigene Schicht (φ = ${first.phi}°, ${f(first.h)} m)`));

    // Meldungen, die nur im Normalfall stimmten
    const slip = { nr: [1, 3], stages: [2, 4], each: [{ nr: 1, stages: [2] }, { nr: 3, stages: [4] }] };
    const [slipDe, slipEn] = both(() => slip, (p) => text('spAnchorSlack', p));
    checks.push(check(/^Anker 1 \(Bauzustand 2\) und Anker 3 \(Bauzustand 4\) bekommen rechnerisch Druck/.test(slipDe) && /^Anchor 1 \(stage 2\) and Anchor 3 \(stage 4\) are calculated/.test(slipEn), `Druck in verschiedenen Zuständen: je Anker sein Zustand (${slipDe})`));
    setLanguage('de');
    checks.push(check(/^Anker 1 und 3 bekommen in den Bauzuständen 2 und 4 /.test(text('spAnchorSlack', { ...slip, each: [{ nr: 1, stages: [2, 4] }, { nr: 3, stages: [2, 4] }] })), 'Fallen sie gemeinsam aus, bleibt der kurze Satz'));
    const [pullDe, pullEn] = both(() => ({ stages: [2] }), (p) => text('spAnchorFootPull', p));
    checks.push(check(/unterste tragende Anker/.test(pullDe) && /lowest anchor carrying load/.test(pullEn), 'Fusskraft negativ: gemeint ist der unterste tragende Anker'));
    setLanguage('de');
    const two = (layers) => wall({ H: 6, gws: null }, { anchors: [1.5, 4] }, layers);
    const sticky = [
      ['nur oben', [layer(0, 2, 19, 27, 9), layer(1, 60, 20, 33)], /^Kohäsion senkt den Erddruck\. /],
      ['nur vor der Wand', [layer(0, 60, 20, 33), layer(1, 60, 20, 28, 9, 'passive')], /^Kohäsion erhöht den Erdwiderstand, darum genügt rechnerisch meist eine kleinere Einbindetiefe\. /],
      ['überall', [layer(0, 60, 20, 30, 9)], /^Kohäsion senkt den Erddruck und erhöht den Erdwiderstand, darum genügt rechnerisch meist eine kleinere Einbindetiefe\. /],
    ].filter(([, layers, want]) => !want.test(message(warn(two(layers), 'spAnchorCohesion') || { code: 'spAnchorCohesion' })));
    checks.push(check(!sticky.length, `Kohäsion: Die Meldung sagt nur, was sie hier bewirkt${sticky.length ? ` – falsch: ${sticky.map(([name]) => name).join(', ')}` : ''}`));
    checks.push(check(!warn(two([layer(0, 30, 20, 33), layer(1, 60, 20, 28, 9)]), 'spAnchorCohesion'), 'Kohäsion erst weit unter dem Wandfuss: keine Meldung'));
    // beginnt der bindige Boden genau in der Sohle und braucht es darum keinen Fuss, gehört die Meldung erst recht hin
    const clay = wall({ H: 6, T: 1, q: 0, gws: null }, { anchors: [3.2], overdig: 0 }, [layer(0, 6, 20, 40), layer(1, 60, 20, 24, 35)]);
    const held = computeSheetPile(clay);
    checks.push(check(held.beam.Treq < 0.01 && /erhöht den Erdwiderstand, darum genügt rechnerisch meist eine kleinere Einbindetiefe/.test(message(warn(clay, 'spAnchorCohesion') || { code: 'spAnchorCohesion' })), `Ton ab der Sohle, T_erf ${f(held.beam.Treq, 2)} m nur dank Kohäsion: Meldung da`));
    // ohne Fussauflager endet die Last in der Sohle: Ton darunter wirkt nicht mit
    checks.push(check(!warn(wall({ H: 6, gws: null }, { anchors: [1.5, 4], foot: 'none' }, [layer(0, 6, 20, 33), layer(1, 60, 20, 25, 20)]), 'spAnchorCohesion'), 'Ohne Fussauflager, Ton ab der Sohle: keine Meldung'));
    // über φ = 40° schaltet Kohäsion den grösseren Mindesterddruck ein: keine kleinere Tiefe versprechen
    const dense = (c) => wall({ H: 7.3, gws: null }, { anchors: [2, 5] }, [layer(0, 60, 20, 42, c)]);
    checks.push(check(computeSheetPile(dense(1)).beam.Treq > computeSheetPile(dense(0)).beam.Treq && !/kleinere Einbindetiefe/.test(message(warn(dense(1), 'spAnchorCohesion'))), 'φ 42° mit 1 kN/m² Kohäsion: Tiefe grösser, Meldung verspricht keine kleinere'));
    const [highDe, highEn] = both(() => dense(1), (m) => message(warn(m, 'spAnchorCohesion')));
    checks.push(check(computeSheetPile(dense(1)).beam.final.E > computeSheetPile(dense(0)).beam.final.E && /gilt hinter der Wand der Mindesterddruck/.test(highDe) && !/senkt den Erddruck/.test(highDe) && /minimum earth pressure/.test(highEn) && !/lowers/.test(highEn), 'φ 42° mit Kohäsion: Der Druck steigt, die Meldung sagt nicht „senkt“'));
    setLanguage('de');

    // genau φ = 40°: der Druck bleibt gleich; gemischt: er sinkt nur in den Schichten unter 40°
    const E = (layers) => computeSheetPile(two(layers)).beam.final.E;
    const told = (layers) => message(warn(two(layers), 'spAnchorCohesion'));
    checks.push(check(near(E([layer(0, 60, 20, 40, 9)]), E([layer(0, 60, 20, 40)]), 1e-9) && /Ab φ = 40° ist er nicht kleiner/.test(told([layer(0, 60, 20, 40, 9)])) && E([layer(0, 5, 20, 43, 6), layer(1, 60, 20, 29, 6)]) > E([layer(0, 5, 20, 43), layer(1, 60, 20, 29)]) && /^Kohäsion senkt den Erddruck nur in Schichten mit φ unter 40°/.test(told([layer(0, 5, 20, 43, 6), layer(1, 60, 20, 29, 6)])), 'Kohäsion bei φ = 40° und in gemischten Schichten: Die Meldung verspricht keinen kleineren Druck'));
    // Voraushub bestimmt Moment und Tiefe: beide Rechnungen mit Drücken, γ_G und Kontrolle
    const dig = () => wall({ H: 5.2, gws: 4, T: 5 }, { anchors: [3.3], gammaG: 1.35, overdig: 0.4 }, sand());
    const r = computeSheetPile(dig());
    const pre = r.beam.stages[0];
    const turn = (segs, z) => loadMoment(clipLoads(segs, 0, z), z);
    const [mEa, mEp] = [turn(pre.pressures.active, pre.Mz), turn(pre.pressures.passive, pre.Mz)];
    checks.push(check(r.beam.Mstage === pre && r.beam.TreqStage === pre && near(1.35 * mEa - mEp / PASSIVE_FACTOR, Math.abs(pre.M), 1e-6), 'Beispiel: Der Voraushub bestimmt Moment und Tiefe'));
    const [digDe, digEn] = both(dig, (m) => visible(m));
    const digTex = tex(dig());
    checks.push(check(digTex.includes(`1.35 \\cdot ${fixed(mEa, 2)}`) && digTex.includes(`\\dfrac{${fixed(mEp, 2)}}{1.5}`), `Voraushub: |M| aus M_Eah = ${f(mEa, 2)} mit γ_G und M_Eph = ${f(mEp, 2)} durch 1.5`));
    checks.push(check(/Kontrolle: M ?R = M ?S = [\d.]+ kNm\/m ✓/.test(digDe) && /Check: M ?R = M ?S = [\d.]+ kNm\/m ✓/.test(digEn) && digDe.includes(`z 0 = ${fixed(pre.zTurn, 2)} m`), 'Voraushub: Tiefe z_0 mit Kontrolle der Momente'));
    // ist er nicht massgebend, nennt der Satz γ_G und die ungerundete Tiefe
    const [smallDe, smallEn] = both(() => wall({}, { gammaG: 1.35 }), (m) => visible(m));
    checks.push(check(/Druck von hinten, mal γ ?G ?, mit [\d.]+ kNm\/m, der Erdwiderstand durch 1\.5 hält/.test(smallDe) && /\(gerechnet mit der ungerundeten Tiefe\)/.test(smallDe) && /times γ ?G ?,/.test(smallEn), 'Voraushub: γ_G, der Teiler 1.5 und die ungerundete Tiefe stehen im Satz'));

    // ausgefallener Anker: vor der Feldtabelle gesagt, mit der Kraft, die er bekäme
    const gone = () => wall({ H: 8, gws: null }, { anchors: [1.2, 1.7, 5.4], loadFigure: 'trap' }, sand(33));
    const [end] = computeSheetPile(gone()).beam.finals;
    const push = end.slack.length === 1 ? solveBeam([1.2, 1.7, 5.4, end.zFoot], end.loads).reactions[end.slack[0] - 1] : null;
    checks.push(check(end.slack.join() === '1' && push < 0 && near(end.push, push, 1e-9), `Kraft des ausgefallenen Ankers, wenn er mittrüge: ${f(push, 2)} kN/m`));
    const [goneDe, goneEn] = both(gone, (m) => visible(m));
    const say = `Anker 1 bekäme Druck (−${fixed(-push, 2)} kN/m, wenn alle mittrügen) und trägt nicht mit`;
    checks.push(check(goneDe.includes(say) && goneDe.indexOf(say) < goneDe.indexOf('Feld j') && goneEn.includes(`Anchor 1 would be in compression (−${fixed(-push, 2)} kN/m if all of them carried load)`), 'Ausgefallener Anker: sichtbarer Satz mit der Druckkraft vor der Feldtabelle'));
    checks.push(check(/Am ersten tragenden Anker steht das Kragmoment/.test(goneDe) && /sind die nächsten Stützen, die mittragen/.test(goneDe) && /obersten und der untersten gesetzten Lage/.test(goneDe), 'Ausgefallener Anker: Kragmoment, Nachbarstützen und Trapez richtig bezogen'));
    checks.push(check(/der Kragarm geht darüber hinweg/.test(goneDe) && /the cantilever passes over it/.test(goneEn), 'Oberster Anker fällt aus: Darüber geht der Kragarm, nicht das Feld'));
    setLanguage('de');
    const never = visible(wall({ H: 7, gws: null }, { anchors: [4.2, 4.7] }, sand(42)));
    checks.push(check(/trägt in keinem Zustand mit/.test(never), 'Anker, der nie trägt: kein Bauzustand als Herkunft der 0'));

    // Formel der Ankerkräfte am ersten Anker, Lage auf OK Gelände
    const [flushDe, flushEn] = both(() => wall({ H: 6, gws: null }, { anchors: [0, 3] }, sand(33)), (m) => visible(m));
    checks.push(check(/Am ersten Anker ist M ?1 = 0/.test(flushDe) && /bei Anker 1 entfallen V ?j,u und das Glied mit M ?j−1/.test(flushDe) && !/steht das Kragmoment/.test(flushDe) && /at the first anchor M ?1 = 0/.test(flushEn), 'Lage auf OK Gelände: kein Kragmoment, die wegfallenden Glieder sind genannt'));
    setLanguage('de');
    const basic = visible(wall());
    checks.push(check(/F ?K des Kragarms, und das Glied mit M ?j−1 entfällt/.test(basic), 'Erster Anker: Auch das Glied mit M_j−1 entfällt'));

    // Lastfigur, Annahmen, Vergleich, Tiefen je Zustand
    const only = visible(wall({}, { loadFigure: 'trap' }));
    checks.push(check(/Trapez e ?T : Anstieg von 0 bis 2\/3 von z ?1 , Abfall auf 0 über die untersten 2\/3 der Höhe zwischen dem letzten Anker und der Sohle/.test(only) && !/Rechteck e ?R :|Gerechnet wird mit beiden/.test(only), 'Nur Trapez: Form beschrieben, bis zur Sohle'));
    checks.push(check(/Erdwiderstand zählt überall geteilt durch 1\.5/.test(basic) && /davor \(Annahme\)/.test(basic), 'Teiler 1.5 und δ_p* als Annahme genannt'));
    checks.push(check(/\(grösste Werte aller Bauzustände; die Tiefe dort aus dem Gleichgewicht der Kräfte, ohne den Zuschlag von 20 %\)/.test(basic), 'Vergleich mit dem Auflager in der Sohle sagt, woher seine Zahlen kommen'));
    checks.push(check(/Aushub je 0\.50 m unter die nächste Ankerlage/.test(visible(wall({}, { foot: 'none' }))), 'Ohne Fussauflager: Der Vergleich nennt den Voraushub Δ'));
    checks.push(check(/t = 1\.2 · \(z ?0 − h\); beim Voraushub ist z ?0 die Tiefe/.test(basic) && /t = z ?0 − h, beim Voraushub 1\.2 · /.test(visible(wall({}, { foot: 'sole' }))), 'Tabelle h + t: Regel für t in jeder Zeile'));
    checks.push(check(/Massgebend: Bauzustand \d, [A-Z][a-z]+ \(h = [\d.]+ m, B = [\d.]+ kN\/m\)/.test(basic), 'Einbindetiefe: massgebender Zustand mit seiner Fusskraft in jeder Stufe'));
    checks.push(check(!/in keinem Zustand das grösste/.test(Object.values(VARIANTS).map((make) => visible(make())).join(' ')), 'Moment unter dem Fuss: „nicht grösser als im Träger“ (gleich gross ist möglich)'));

    // Kohäsion vor der Wand, Mindesterddruck, Auflast auf der Sohle
    const stick = visible(two([layer(0, 6, 20, 33), layer(1, 60, 20, 30, 30)]));
    checks.push(check(/e ?ph = K ?ph · σ ?v \+ 2 · c · √K ?ph/.test(stick) && /Schichten mit Kohäsion: K ?ah/.test(stick), 'Kohäsion erst unter der Sohle: Glieder hinten und vorne genannt'));
    checks.push(check(/Der Lastnullpunkt liegt hier in jedem Zustand schon in der Sohle, darum sind die Ankerkräfte gleich/.test(visible(wall({ H: 4, gws: null }, { anchors: [1.2] }, [layer(0, 60, 20, 30, 25)]))), 'Lastnullpunkt überall in der Sohle: Der Vergleich sagt, dass die Ankerkräfte gleich sind'));
    checks.push(check(/Mindesterddruck \(φ = 40° ohne Kohäsion, K ?ah = 0\.\d{3}\) ist in den Schichten mit Kohäsion bis zur Sohle überall kleiner/.test(visible(two([layer(0, 60, 20, 24, 1)]))), 'Mindesterddruck eingeschaltet, nirgends massgebend: gesagt'));
    checks.push(check(/Auflast auf der Sohle 15 kN\/m² \(zählt nur im Endzustand\)/.test(visible(wall({ pSole: 15 }))), 'Auflast auf der Sohle steht bei den Eingaben'));
    // Fussauflager an einer Schichtgrenze: die Drücke darüber und darunter
    const edge = wall({ H: 6, gws: null }, { anchors: [1.5, 4] }, [layer(0, 6.4, 20, 24), layer(1, 60, 21, 40)]);
    const numbers = visible(edge).match(/Gleich darüber ist e ?ph \/1\.5 = ([\d.]+) kN\/m² noch kleiner als γ ?G · e ?ah = ([\d.]+) kN\/m², gleich darunter ist e ?ph \/1\.5 = ([\d.]+) kN\/m² grösser als γ ?G · e ?ah = ([\d.]+)/);
    checks.push(check(near(computeSheetPile(edge).beam.final.zFoot, 6.4, 1e-9) && numbers && Number(numbers[1]) < Number(numbers[2]) && Number(numbers[3]) > Number(numbers[4]), `Fussauflager auf der Schichtgrenze: ${numbers ? numbers.slice(1).join(' / ') : 'keine Zahlen'}`));

    // zweiter Leser 26.12.2026: Trapez ohne Anstieg, Auflager in der Sohle mit Zahlen, Kragarm über einen ausgefallenen Anker
    checks.push(check(/Höhe zwischen dem letzten Anker und der Sohle, darüber gleich gross\./.test(flushDe) && /Sohle, dazwischen gleich gross\./.test(basic), 'Trapez ohne Anstieg: „darüber“ statt „dazwischen gleich gross“'));
    const under = (segs, z) => { const q = segs.find((x) => z > x.z0 && z <= x.z1); return q ? q.p0 + ((q.p1 - q.p0) * (z - q.z0)) / (q.z1 - q.z0) : 0; };
    const loaded = wall({ H: 6, gws: null, pSole: 25 }, { anchors: [1.5, 4], gammaG: 1.35 }, sand(33));
    const atBase = computeSheetPile(loaded).beam.final;
    const [Kp, eaBase] = [atBase.pressures.ep.passive.parts[0].K, under(atBase.pressures.active, 6 + 1e-6)];
    const loadedTex = tex(loaded);
    checks.push(check(atBase.u === 0 && near(under(atBase.pressures.passive, 6 + 1e-6), Kp * 25, 1e-3) && loadedTex.includes(`${fixed(Kp, 3)} \\cdot 25.00`) && loadedTex.includes(`= ${fixed((Kp * 25) / PASSIVE_FACTOR, 2)}`) && loadedTex.includes(`= ${fixed(1.35 * eaBase, 2)}`) && (Kp * 25) / PASSIVE_FACTOR > 1.35 * eaBase,
      `Lastnullpunkt in der Sohle: e_ph/1.5 = ${f((Kp * 25) / PASSIVE_FACTOR, 2)} gegen γ_G · e_ah = ${f(1.35 * eaBase, 2)} mit Rechnung`));
    const normal = computeSheetPile(wall()).beam.finals.reduce((a, b) => (Math.max(...b.anchors.map((x) => x.A)) > Math.max(...a.anchors.map((x) => x.A)) + 1e-9 ? b : a));
    const normalFigure = normal.figure === 'rect' ? 'Rechteck' : 'Trapez';
    checks.push(check(/Trägt Anker 1 nicht mit, reicht der Kragarm bis zum nächsten Anker/.test(goneDe) && !/Trägt Anker 1 nicht mit/.test(basic), 'Kragarm über einen ausgefallenen obersten Anker: Satz nur, wenn es vorkommt'));
    checks.push(check(basic.includes(`Gezeigt ist das ${normalFigure}: Es führt im Endzustand zur grössten Ankerkraft`) && !/Gezeigt ist das/.test(only), 'Zwei Lastfiguren: gesagt, welche gezeigt ist und warum'));
    // grösstes Moment an einem Anker: z ist dort die eingegebene Tiefe, nicht gerundet
    const peak = wall({ H: 8, gws: null }, { anchors: [1.4, 4, 6.7], loadFigure: 'trap' }, [layer(0, 2.8, 21, 34), layer(1, 4.5, 20, 27), layer(2, 60, 22, 35)]);
    const top = computeSheetPile(peak).beam.Mstage;
    checks.push(check(top.anchors.some((a) => near(a.z, top.Mz, 1e-9)) && !/z ist gerundet/.test(visible(peak)) && /z ist gerundet/.test(visible(wall({ H: 5, gws: null }, { anchors: [1.2], loadFigure: 'trap' }, sand()))), `Grösstes Moment am Anker (z = ${f(top.Mz, 2)} m): kein „z ist gerundet“`));
    // hinten hält sich der Ton selbst, vorne beginnt der Widerstand bei null: kein „mehr als den Druck“ mit 0 gegen 0
    const both0 = [2, 4].map((n) => visible(wall({ H: 6, gws: null, minPressure: false }, { anchors: [1.5, 4] }, [layer(0, 6, 20, 33), layer(1, 60, 20, 30, 60), layer(2, 60, 20, 30, 0, 'passive')]), n));
    checks.push(check(both0.every((words) => /Gleich unter der Sohle drückt von hinten nichts mehr/.test(words) && !/mehr als den Druck von hinten/.test(words)), 'Lastnullpunkt in der Sohle, 0 gegen 0: der Satz sagt es richtig'));
    // ausgefallene Anker: ein Kragarm, ein Feld oder beides
    const two2 = visible(wall({ H: 10, gws: null }, { anchors: [1, 3, 3.4, 5.6, 6] }, sand(30)));
    const mixed = visible(wall({ H: 10, gws: null }, { anchors: [1, 1.4, 4, 4.4, 7], foot: 'none', loadFigure: 'trap' }, sand(30)));
    checks.push(check(/Anker 3 und 4 bekämen Druck und tragen nicht mit; das Feld geht darüber hinweg/.test(two2) && /Anker 1 und 4 bekämen Druck und tragen nicht mit; Kragarm und Feld gehen darüber hinweg/.test(mixed), 'Zwei ausgefallene Anker: Feld, Kragarm oder beides'));
    const pairs = (H, anchors) => visible(wall({ H, gws: null }, { anchors, foot: 'none', loadFigure: 'rect' }, sand(28)));
    checks.push(check(/Anker 1 und 4 bekämen Druck und tragen nicht mit; die Kragarme gehen darüber hinweg/.test(pairs(6.5, [0.5, 1, 5.5, 6])) && /Anker 2 und 4 bekämen Druck und tragen nicht mit; die Felder gehen darüber hinweg/.test(pairs(8.5, [1, 1.8, 2.2, 5.2, 6.2])), 'Ausgefallene Anker oben und unten oder in zwei Feldern: Mehrzahl'));
    // die Kontrolle nennt die Teile der ganzen Last, und ihre gezeigten Zahlen geben sie
    const pieces = loadForce(clipLoads(normal.loads, 0, normal.anchors[0].z, false)) + normal.beam.spans.reduce((s, span) => s + loadForce(span.load), 0);
    checks.push(check(/\(F ?K \+ alle V der Felder\) ist ebenfalls/.test(basic) && near(pieces, normal.sumLoad, 1e-6), `Ganze Last = F_K + alle V: ${f(pieces, 2)} kN/m`));
    // Vergleich mit gleichen Werten: nicht „So viel macht diese Annahme aus“
    const calm = wall({ H: 3.2, gws: null, pSole: 22 }, { anchors: [1.6], foot: 'sole' }, sand());
    const same = computeSheetPile(calm).beam;
    const [calmDe, calmEn] = both(() => calm, (m) => visible(m));
    checks.push(check(near(same.other.A, same.maxA[0].A, 1e-9) && near(same.other.M, same.M, 1e-9) && near(same.other.Treq, same.Treq, 1e-9) && /Diese Annahme ändert hier nichts an den massgebenden Werten/.test(calmDe) && /does not change the governing values/.test(calmEn) && /So viel macht diese Annahme aus/.test(basic),
      'Vergleich der Fussauflager: „So viel macht es aus“ nur, wenn sich ein Wert ändert'));
    // zweite Änderungsprüfung: gleiche grösste Werte, aber eine Lage bekommt eine andere Kraft; T zählt aufgerundet, wie es dasteht
    setLanguage('de');
    const main = computeSheetPile(wall());
    const [As, Mm, Tr] = [main.beam.maxA.map((a) => a.A), main.beam.M, main.beam.Treq];
    const compared = (change, decimals = 2) => visible(wall(), decimals, { ...main, beam: { ...main.beam, other: { ...main.beam.other, A: Math.max(...As), M: Mm, Treq: Tr, all: As, ...change } } });
    const low = As.indexOf(Math.min(...As));
    checks.push(check(/Diese Annahme ändert hier nichts/.test(compared({})) && /Diese Werte bleiben gleich, einzelne Anker bekommen aber eine andere Kraft/.test(compared({ all: As.map((A, i) => (i === low ? A - 5 : A)) })),
      'Vergleich: „ändert nichts“ nur, wenn auch jede einzelne Lage gleich bleibt'));
    checks.push(check(/So viel macht diese Annahme aus/.test(compared({ Treq: Math.floor(Tr) + 0.2 }, 0)) === (Math.ceil(Tr) !== Math.floor(Tr) + 1) && /So viel macht diese Annahme aus/.test(compared({ Treq: Math.ceil(Tr) + 0.2 }, 0)), 'Vergleich mit 0 Stellen: T zählt so, wie es aufgerundet dasteht'));
    setLanguage('de');

    // „=“ nur, wenn die gezeigten Zahlen gleich sind; 0 Stellen: weitergerechnet wird mit genug Ziffern
    const lines = Object.values(VARIANTS).flatMap((make) => [...tex(make()).matchAll(/\\dfrac\{e_\{ph\}\}\{1\.5\} = \\dfrac\{([\d.]+)\}\{1\.5\} (=|\\approx) (\d+\.\d+)/g)]);
    const lie = lines.filter(([, ep, sign, value]) => (fixed(Number(ep) / 1.5, 2) === value) !== (sign === '='));
    checks.push(check(lines.length > 5 && !lie.length, `e_ph/1.5 im Lastnullpunkt: „=“ und „≈“ passen zu den Zahlen (${lines.length} Zeilen${lie.length ? `, falsch: ${lie[0][0]}` : ''})`));
    const tiny = wall({ H: 1.3, gws: null, T: 1 }, { anchors: [0.5], overdig: 0.4 }, sand());
    const own = computeSheetPile(tiny).beam.finals.reduce((a, b) => (b.anchors[0].A > a.anchors[0].A + 1e-9 ? b : a));
    const minusA = tex(tiny, 0).match(/B = \\sum p - A_1 = \{?\\?[a-z]*\{?([\d.]+) - ([\d.]+)\}?\}? (?:=|\\approx) ([\d.]+)/);
    checks.push(check(minusA && Math.abs(Number(minusA[1]) - Number(minusA[2]) - Number(minusA[3])) < 0.11 && near(Number(minusA[3]), own.B, 0.02), `0 Stellen: B = Σp − A geht mit den gezeigten Zahlen auf (${minusA ? minusA.slice(1).join(' / ') : 'keine Zeile'})`));
  } catch (error) {
    checks.push(check(false, `bricht ab: ${error.message}`));
  } finally {
    setLanguage(before);
  }
  return { title: 'Mehrfach verankert: Lösungsweg nachvollziehbar (Rechenprüfung 26.12.2026)', checks };
}

// Entscheide des Nutzers vom 26.12.2026 nach der Rechenprüfung: Hinweise und Sätze, keine Zahl ändert sich. Je Schwelle knapp darunter,
// genau darauf und knapp darüber
function noteGroup() {
  const checks = [];
  const before = lang();
  const visible = (m, mode = 'exam') => plainHtml(sheetSolution(m, null, computeSheetPile(m), { mode, decimals: 2 }).html.replace(/<p class="sol-note">[\s\S]*?<\/p>/g, ''));
  const find = (m, code) => (computeSheetPile(m).warnings || []).find((w) => w.code === code);
  const both = (item, decimals = 2) => ['de', 'en'].map((code) => { setLanguage(code); const out = item ? message(item, { decimals }) : ''; setLanguage('de'); return out; });
  const sand = (phi = 31) => [layer(0, 60, 20, phi)];
  const dry = (H, anchors, layers, sheet = {}, more = {}) => wall({ H, gws: null, T: 9, ...more }, { anchors, ...sheet }, layers);
  try {
    setLanguage('de');
    // 1. Boden im unteren Drittel deutlich weicher: K_ah mehr als 1.5-mal so gross wie im Mittel darüber
    const top = 39;
    const pair = (phi) => dry(7.5, [1, 3, 5.4], [layer(0, 5.2, 20, top), layer(1, 60, 20, phi)]);
    const wrong = [];
    let hits = 0;
    for (let phi = 20; phi <= 39; phi += 0.25) {
      const expected = wallKah(pair(phi), phi) > 1.5 * wallKah(pair(phi), top) + 1e-9;
      if (expected) hits++;
      if (Boolean(find(pair(phi), 'spAnchorSofter')) !== expected) wrong.push(phi);
    }
    checks.push(check(hits > 5 && hits < 70 && !wrong.length, `Weicher Boden unten: Hinweis genau ab K_ah über 1.5-mal so gross (${hits} von 77 Winkeln)${wrong.length ? ` – falsch bei ${wrong[0]}°` : ''}`));
    const [softDe, softEn] = both(find(pair(23), 'spAnchorSofter'));
    checks.push(check(softDe.includes(`K_ah = ${wallKah(pair(23), 23).toFixed(3)}, darüber im Mittel ${wallKah(pair(23), top).toFixed(3)}`) && /können zu klein sein/.test(softDe) && /clearly softer than above/.test(softEn), `Hinweis mit beiden Beiwerten (${softDe.slice(0, 120)}…)`));
    checks.push(check(!find(dry(7.5, [1, 3, 5.4], [layer(0, 7.5, 20, top), layer(1, 60, 20, 23)]), 'spAnchorSofter') && !find(dry(7.5, [1, 3, 5.4], [layer(0, 2, 20, top), layer(1, 2, 20, 23), layer(2, 60, 20, top)]), 'spAnchorSofter')
      && !find(dry(7.5, [1, 3, 5.4], [layer(0, 7.2, 20, top), layer(1, 60, 20, 23)]), 'spAnchorSofter') && find(dry(7.5, [1, 3, 5.4], [layer(0, 7.1, 20, top), layer(1, 60, 20, 23)]), 'spAnchorSofter'),
    'Weicher Boden erst unter der Sohle, nur weiter oben oder dünner als 5 % von H: kein Hinweis'));
    const cut = (list) => JSON.stringify(softerBelow(dry(7.5, [1, 3, 5.4], list)), (key, v) => (typeof v === 'number' ? Number(v.toFixed(9)) : v));
    checks.push(check(cut([layer(0, 5.2, 20, top), layer(1, 60, 20, 23)]) === cut([layer(0, 1.1, 20, top), layer(1, 4.1, 20, top), layer(2, 0.9, 20, 23), layer(3, 0.2, 20, 23), layer(4, 60, 20, 23)]), 'Gleicher Boden, anders in Schichten geteilt: gleicher Hinweis'));
    // mehrere Schichten darüber: das Mittel nach Dicke, von Hand nachgerechnet
    const three = dry(7.5, [1, 3, 5.4], [layer(0, 2, 20, 41), layer(1, 3.5, 20, 33), layer(2, 60, 20, 21)]);
    const [k1, k2, k3] = [41, 33, 21].map((phi) => wallKah(three, phi));
    const meanK = (2 * k1 + 3.5 * k2) / 5.5;
    const seen = softerBelow(three);
    checks.push(check(k3 > 1.5 * meanK && seen && near(seen.above, meanK, 1e-9) && seen.K === k3 && !softerBelow(dry(7.5, [1, 3, 5.4], [layer(0, 0.4, 20, 41), layer(1, 4.4, 20, 26), layer(2, 60, 20, 23)])), `Drei Schichten: verglichen wird mit dem Mittel aller Schichten darüber (${f(meanK)}), nicht mit der festesten`));
    const under = (phi) => dry(7.5, [1, 3, 5.4], [layer(0, 5.2, 20, top), layer(1, 2.3, 20, phi), layer(2, 60, 20, 17)]);
    checks.push(check(/Auch im unteren Drittel der Wand/.test(both(find(under(23), 'spAnchorSoft'))[0]) && !find(under(23), 'spAnchorSofter') && !/Auch im unteren Drittel/.test(both(find(under(top), 'spAnchorSoft'))[0]), 'Dazu φ < 20° unter der Sohle: ein Hinweis mit beidem, nicht zwei'));

    // 2. Sehr kleine Einbindetiefe: unter 0.5 m oder unter 0.10 · H
    const small = [];
    for (const H of [3.6, 4.9, 5.1, 6.4, 8.2]) for (const z of [0.3, 0.4, 0.5, 0.55]) for (const phi of [30, 36, 42, 46]) {
      const m = dry(H, [Number((z * H).toFixed(2))], sand(phi));
      const r = computeSheetPile(m);
      if (!r.ok) continue;
      const limit = Math.max(0.5, 0.1 * H);
      const item = r.warnings.find((w) => w.code === 'spDepthSmall');
      small.push({ ok: Boolean(item) === (r.Tgov < limit - 1e-9), hit: Boolean(item), shown: [0, 2, 4].every((d) => !item || Number(message(item, { decimals: d }).match(/von ([\d.]+) m/)[1]) < limit), T: r.Tgov, H });
    }
    const off = small.find((s) => !s.ok || !s.shown);
    checks.push(check(small.some((s) => s.hit) && small.some((s) => !s.hit) && !off, `Sehr kleine Einbindetiefe: Hinweis genau unter der Schwelle, die gezeigte Zahl liegt darunter (${small.filter((s) => s.hit).length} von ${small.length})${off ? ` – falsch: H ${off.H}, T ${f(off.T)}` : ''}`));
    checks.push(check(!find(dry(6, [1.4, 3.8], sand(44), { foot: 'none' }), 'spDepthSmall'), 'Ohne Fussauflager (T_erf = 0) kein Hinweis zur kleinen Einbindetiefe'));

    // 3. nur eine Lage
    const [oneDe, oneEn] = both(find(dry(5.5, [1.9], sand(32)), 'spAnchorOne'));
    checks.push(check(/Bei nur einer Lage mit Kap\. 8 vergleichen/.test(oneDe) && oneDe.includes('0.2 · H = 1.1 m') && /compare with chapter 8/.test(oneEn) && !find(dry(5.5, [1.1, 3.4], sand(32)), 'spAnchorOne'), 'Eine Lage: mit Kap. 8 vergleichen; ab zwei Lagen kein Hinweis'));

    // 4. Mindesterddruck über φ = 40°: ein Satz im Lösungsweg erklärt den Sprung, in jeder Stufe
    const jump = (phi, c, minPressure = true) => dry(6, [1.4, 3.8], [layer(0, 60, 20, phi, c)], {}, { minPressure });
    const why = /φ = 43° liegt über 40°\. Darum ist der Mindesterddruck \(K ?ah = ([\d.]+)\) hier grösser als der Druck ganz ohne Kohäsion \(K ?ah = ([\d.]+)\)/;
    const [, K40, K] = visible(jump(43, 2)).match(why) || [];
    checks.push(check(K40 === wallKah(jump(43, 2), 40).toFixed(3) && K === wallKah(jump(43, 2), 43).toFixed(3) && ['explain', 'normal'].every((mode) => why.test(visible(jump(43, 2), mode))), `Mindesterddruck bei φ = 43°: Der Satz nennt beide Beiwerte (${K40} gegen ${K})`));
    checks.push(check([jump(40, 2), jump(39, 2), jump(43, 0), jump(43, 2, false)].every((m) => !/liegt über 40°/.test(visible(m))), 'Kein Satz bei φ ≤ 40°, ohne Kohäsion oder ohne Mindesterddruck'));

    // 5. Kohäsion trägt fast alles: E_ah unter 10 % des Werts ohne Kohäsion
    const lean = (c, minPressure = false) => dry(6, [1.4, 3.8], [layer(0, 60, 20, 28, c)], {}, { minPressure });
    const E = (c) => computeSheetPile(lean(c)).beam.final.E;
    let [lo, hi] = [0, 60]; // c, bei dem E_ah genau 10 % erreicht
    for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; const r = computeSheetPile(lean(mid)); if (r.beam.final && r.beam.final.E > 0.1 * E(0)) lo = mid; else hi = mid; }
    const little = (c, min) => (find(lean(c, min), 'spAnchorCohesion') || { params: {} }).params.little;
    checks.push(check(lo > 5 && !little(lo - 0.01) && little(hi + 0.01) && !little(hi + 0.01, true), `Kohäsion trägt fast alles: Hinweis ab c = ${f(hi, 2)} kN/m², nicht mit Mindesterddruck`));
    const [leanDe, leanEn] = both(find(lean(hi + 1), 'spAnchorCohesion'));
    checks.push(check(leanDe.includes(`statt ${fixed(E(0), 2)} kN/m ohne Kohäsion`) && /„Mindesterddruck“ einschalten/.test(leanDe) && /switch on “Minimum earth pressure”/.test(leanEn) && computeSheetPile(lean(hi + 1)).warnings.every((w) => w.code !== 'spDepthSmall'), 'Der Hinweis nennt beide Kräfte und die Abhilfe, ohne zweiten Hinweis zur kleinen Einbindetiefe'));

    // 8. Auflast auf der Sohle
    const [loadDe, loadEn] = both(find(dry(6, [1.4, 3.8], sand(), {}, { pSole: 12 }), 'spSoleLoad'));
    checks.push(check(/12 kN\/m²\) erhöht den Erdwiderstand vor der Wand.*Nur ansetzen, wenn sie dauernd da ist\.$/.test(loadDe) && /Only use it if it is always there\.$/.test(loadEn) && !find(dry(6, [1.4, 3.8], sand()), 'spSoleLoad'), 'Auflast auf der Sohle: nur ansetzen, wenn sie dauernd da ist'));
    checks.push(check(/geht sie nicht ein/.test(both(find(dry(6, [1.4, 3.8], sand(), { foot: 'none' }, { pSole: 12 }), 'spSoleLoad'))[0]), 'Ohne Fussauflager zählt die Auflast auf der Sohle nicht, der Hinweis sagt es'));
    // eingebautes Beispiel: keiner der neuen Hinweise
    checks.push(check(['spAnchorSofter', 'spDepthSmall', 'spAnchorOne', 'spSoleLoad'].every((code) => !find(defaultModel('sheetPile'), code)), 'Das Startbeispiel bekommt keinen der neuen Hinweise'));
  } catch (error) {
    checks.push(check(false, `bricht ab: ${error.message}`));
  } finally {
    setLanguage(before);
  }
  return { title: 'Mehrfach verankert: Hinweise nach den Entscheiden vom 26.12.2026', checks };
}

export function testGroups() {
  return [beamGroup(), freeGroup(), loadGroup(), stageGroup(), compareGroup(), limitGroup(), sheetGroup(), modelGroup(), textGroup(), outputGroup(), traceGroup(), readingGroup(), safetyGroup(), followGroup(), noteGroup()];
}
