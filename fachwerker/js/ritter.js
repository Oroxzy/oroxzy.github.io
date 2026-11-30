// Ritterschnitt für Fachwerker Web: drei (oder zwei, Kurs „Schnitt 1–1“) Stäbe schneiden das Fachwerk in zwei Teile;
// an einem Teil liefern die Gleichgewichtsbedingungen die Stabkräfte. Kursmethode: je Unbekannte eine Gleichung mit
// nur dieser Unbekannten – Momente um den Schnittpunkt der beiden anderen Stäbe (Ritterpunkt), bei zwei parallelen
// Stäben ΣV, ΣH bzw. die Projektion senkrecht zu den Parallelen; bei zwei Stäben ΣM um einen Knoten auf dem anderen
// Stab bzw. ΣV/ΣH, wenn der andere waagrecht/senkrecht ist. Drei Stäbe um einen einzigen Knoten sind kein Ritterschnitt. Als Rückfall und zur Kontrolle das 3×3-System wie die Desktop-App
// (RitterSchnittBerechnung: KomponentenNachSchnitt, KreuzendeStaebe, PivotKandidaten, Loese3x3Stabil).
// Alle Werte werden gegen die globale Lösung (truss-core.js) geprüft. Nur Daten, keine Texte (Schema: docs/web/plan-schema.md).
//
// Vorzeichen: Stabkraft Zug + (die Kraft zeigt am Teil vom Innenknoten weg, nach aussen); Momente im Uhrzeigersinn +
// (die Desktop-App rechnet beim Ritterschnitt ↺ positiv, hier wie bei den Lagerreaktionen ↻).
import { indexMap, reactsX, reactsZ, loadComponents, otherEnd, supportLetters } from './model.js';
import { planContext, nameParams } from './truss-plan.js';

const PARALLEL = 1e-9; // |e_i × e_j| darunter: parallele Stäbe
const PIVOT_TOL = 1e-8; // Desktop Loese3x3Stabil: relative Pivotgrenze
const ELIMINATED = 1e-8; // Desktop: Stab ohne Hebel, wenn |M_i| ≤ 1e-8 · max|M|
const EDGE = 1e-9; // barsCrossingLine: Treffer am Stabende zählt nicht (Linie durch einen Knoten)

const sign = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);
const fail = (code, params = {}) => ({ ok: false, error: { code, params } });

// ---------------------------------------------------------------- Geometrie

function point(p) {
  if (Array.isArray(p)) return { x: Number(p[0]), z: Number(p[1]) };
  return { x: Number(p && p.x), z: Number(p && p.z) };
}

// Ausdehnung des Fachwerks (Bezug für Längentoleranzen)
function extent(model) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const n of model.nodes) {
    minX = Math.min(minX, n.x);
    maxX = Math.max(maxX, n.x);
    minZ = Math.min(minZ, n.z);
    maxZ = Math.max(maxZ, n.z);
  }
  return Math.max(maxX - minX, maxZ - minZ, 1e-9);
}

// Wirkungslinie eines Stabs: Punkt A (Knoten a), Einheitsvektor a → b
function barLine(nodes, bar) {
  const A = nodes.get(bar.a);
  const B = nodes.get(bar.b);
  const dx = B.x - A.x;
  const dz = B.z - A.z;
  const L = Math.hypot(dx, dz);
  return { bar: bar.id, x: A.x, z: A.z, ex: dx / L, ez: dz / L, L, A, B };
}

const cross = (a, b) => a.ex * b.ez - a.ez * b.ex;

// Schnittpunkt zweier Wirkungslinien (nicht parallel)
function intersect(l1, l2) {
  const den = cross(l1, l2);
  const t = ((l2.x - l1.x) * l2.ez - (l2.z - l1.z) * l2.ex) / den;
  return { x: l1.x + t * l1.ex, z: l1.z + t * l1.ez };
}

// Abstand eines Punkts von einer Wirkungslinie
const distance = (line, p) => Math.abs((p.x - line.x) * line.ez - (p.z - line.z) * line.ex);

// Moment einer Kraft (fx, fz) im Punkt (x, z) um (px, pz), im Uhrzeigersinn positiv (z oben)
export const momentClockwise = (x, z, fx, fz, px, pz) => (z - pz) * fx - (x - px) * fz;

// Schnittpunkt auf einen Knoten legen, wenn er (fast) dort liegt – dann sind die Hebelarme exakt
function snapToNode(model, p, size) {
  for (const n of model.nodes) {
    if (Math.hypot(n.x - p.x, n.z - p.z) <= 1e-9 * size) return { x: n.x, z: n.z, node: n.id };
  }
  return { x: p.x, z: p.z, node: null };
}

// ---------------------------------------------------------------- 3×3 wie Desktop Loese3x3Stabil

// Zeilenskalierung, vollständige Pivotierung, relative Pivotgrenze. Liefert { ok, x, stability } (stability =
// kleinster relativer Pivot, Desktop „kleinsterRelativerPivot“).
export function solve3x3(A, b, tol = PIVOT_TOL) {
  const M = [];
  let norm = 0;
  for (let i = 0; i < 3; i++) {
    const scale = Math.max(Math.abs(A[i][0]), Math.abs(A[i][1]), Math.abs(A[i][2]));
    if (!(scale > 0) || !Number.isFinite(scale)) return { ok: false, x: null, stability: 0 };
    const row = [A[i][0] / scale, A[i][1] / scale, A[i][2] / scale, b[i] / scale];
    norm = Math.max(norm, Math.abs(row[0]) + Math.abs(row[1]) + Math.abs(row[2]));
    M.push(row);
  }
  const limit = norm * Math.max(tol, 1e-12);
  const perm = [0, 1, 2];
  let smallest = norm;
  for (let k = 0; k < 3; k++) {
    let best = 0;
    let pr = -1;
    let pc = -1;
    for (let i = k; i < 3; i++) {
      for (let j = k; j < 3; j++) {
        const v = Math.abs(M[i][j]);
        if (v > best) {
          best = v;
          pr = i;
          pc = j;
        }
      }
    }
    if (pr < 0 || best <= limit) return { ok: false, x: null, stability: 0 };
    [M[k], M[pr]] = [M[pr], M[k]];
    if (pc !== k) {
      for (const row of M) [row[k], row[pc]] = [row[pc], row[k]];
      [perm[k], perm[pc]] = [perm[pc], perm[k]];
    }
    const p = M[k][k];
    smallest = Math.min(smallest, Math.abs(p));
    for (let i = k + 1; i < 3; i++) {
      const f = M[i][k] / p;
      M[i][k] = 0;
      for (let j = k + 1; j < 4; j++) M[i][j] -= f * M[k][j];
    }
  }
  const y = [0, 0, 0];
  for (let i = 2; i >= 0; i--) {
    let v = M[i][3];
    for (let j = i + 1; j < 3; j++) v -= M[i][j] * y[j];
    y[i] = v / M[i][i];
  }
  const x = [0, 0, 0];
  for (let i = 0; i < 3; i++) x[perm[i]] = y[i] === 0 ? 0 : y[i];
  return { ok: true, x, stability: smallest / norm };
}

const det3 = (A) => A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1]) - A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0]) + A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0]);

// ---------------------------------------------------------------- Schnitt prüfen

// Desktop KomponentenNachSchnitt + KreuzendeStaebe: Knotengruppen ohne die Schnittstäbe; gültig ist eine Gruppe,
// die genau über die Schnittstäbe (2 oder 3) mit dem Rest verbunden ist. Liefert die beiden Teile (links zuerst)
// oder null.
export function cutSides(model, barIds) {
  const cut = new Set(barIds);
  const index = indexMap(model.nodes);
  const adj = model.nodes.map(() => []);
  for (const bar of model.bars) {
    if (cut.has(bar.id)) continue;
    const ia = index.get(bar.a);
    const ib = index.get(bar.b);
    if (ia === undefined || ib === undefined) continue;
    adj[ia].push(ib);
    adj[ib].push(ia);
  }
  const comp = new Array(model.nodes.length).fill(-1);
  let count = 0;
  for (let s = 0; s < model.nodes.length; s++) {
    if (comp[s] >= 0) continue;
    const queue = [s];
    comp[s] = count;
    while (queue.length) {
      const i = queue.shift();
      for (const j of adj[i]) {
        if (comp[j] < 0) {
          comp[j] = count;
          queue.push(j);
        }
      }
    }
    count++;
  }
  if (count < 2) return null;
  const crossing = new Array(count).fill(0);
  for (const bar of model.bars) {
    if (!cut.has(bar.id)) continue;
    const ca = comp[index.get(bar.a)];
    const cb = comp[index.get(bar.b)];
    if (ca === cb) return null; // ein Schnittstab liegt ganz in einem Teil: kein Ritterschnitt
    crossing[ca]++;
    crossing[cb]++;
  }
  const valid = crossing.findIndex((c) => c === cut.size);
  if (valid < 0) return null;
  const inside = model.nodes.filter((n, i) => comp[i] === valid).map((n) => n.id);
  const outside = model.nodes.filter((n, i) => comp[i] !== valid).map((n) => n.id);
  // Links zuerst (kleineres mittleres x), dann unten zuerst
  const byId = new Map(model.nodes.map((n) => [n.id, n]));
  const mean = (ids, key) => ids.reduce((s, id) => s + byId.get(id)[key], 0) / ids.length;
  const order = [inside, outside].sort((p, q) => mean(p, 'x') - mean(q, 'x') || mean(p, 'z') - mean(q, 'z'));
  return { parts: count, sides: order };
}

// Lage der Wirkungslinien, direkt geometrisch geprüft (robust gegen Rundungsrauschen):
// 2 Stäbe: nur „auf einer Geraden“ ist unlösbar. 3 Stäbe: alle parallel, zwei auf einer Geraden oder alle durch einen
// Punkt → unlösbar. Zusätzlich die Determinante des auf die Fachwerkgrösse bezogenen 3×3-Systems ohne
// Zeilenskalierung (sonst würde Rauschen von 1e-17 zu einer „regulären“ Zeile).
function cutGeometry(model, nodes, ids) {
  const lines = ids.map((id) => barLine(nodes, model.bars.find((b) => b.id === id)));
  const size = extent(model);
  const pairs = lines.length === 2 ? [[0, 1]] : [[0, 1], [0, 2], [1, 2]];
  const par = pairs.map(([i, j]) => Math.abs(cross(lines[i], lines[j])) < PARALLEL);
  const same = pairs.some(([i, j], n) => par[n] && distance(lines[i], lines[j]) <= 1e-9 * size);
  if (lines.length === 2) return { lines, size, error: same ? 'ritterCollinear' : null };
  if (par.every(Boolean)) return { lines, size, error: 'ritterParallel' };
  if (same) return { lines, size, error: 'ritterCollinear' };
  if (!par.some(Boolean)) {
    const P = intersect(lines[0], lines[1]);
    if (distance(lines[2], P) <= 1e-9 * Math.max(size, Math.hypot(P.x - lines[2].x, P.z - lines[2].z))) return { lines, size, error: 'ritterConcurrent' };
  }
  const cx = lines.reduce((s, l) => s + l.x + (l.ex * l.L) / 2, 0) / 3;
  const cz = lines.reduce((s, l) => s + l.z + (l.ez * l.L) / 2, 0) / 3;
  const A = [lines.map((l) => l.ex), lines.map((l) => l.ez), lines.map((l) => momentClockwise(l.x, l.z, l.ex, l.ez, cx, cz) / size)];
  if (!(Math.abs(det3(A)) > 1e-9)) return { lines, size, error: par.some(Boolean) ? 'ritterParallel' : 'ritterConcurrent' };
  return { lines, size, error: null };
}

// Gemeinsame Prüfung für ritterCut und suggestCuts: { split, geo } oder { error: { code, params } }
function validateCut(model, nodes, ids, roman = false) {
  const split = cutSides(model, ids);
  if (!split) return { error: { code: 'ritterNoSeparation', params: nameParams(model, { barIds: ids, roman }) } };
  // 3 Stäbe um einen einzigen Knoten: Knotengleichgewicht mit 3 Unbekannten, kein Ritterschnitt
  const single = ids.length === 3 ? split.sides.find((s) => s.length === 1) : null;
  if (single) return { error: { code: 'ritterNode', params: nameParams(model, { barIds: ids, nodeId: single[0], roman }) } };
  const geo = cutGeometry(model, nodes, ids);
  if (geo.error) return { error: { code: geo.error, params: nameParams(model, { barIds: ids, roman }) } };
  return { split, geo };
}

// ---------------------------------------------------------------- Ritterschnitt

// barIds: 2 oder 3 Stab-IDs (Kurs: Schnitt 1–1 durch D1, U1 am Trapez hat 2 Stäbe).
// options.side: 'auto' (Standard: Teil mit Lager A, ausser der andere Teil hat deutlich weniger Kraftglieder),
// 'A' (immer der Teil mit Lager A), 0/1 (linker/rechter Teil) oder eine Knotenliste (der Teil mit diesen Knoten).
// options.only: Stab-ID oder Liste – nur für diese Stäbe eine Gleichung („nur diese Stäbe mit Ritter“).
// options.roman: Knotennamen in Meldungen römisch. Meldungsparameter wie cremona.js: bars = Namen, barIds = IDs.
export function ritterCut(model, result, barIds, { side: sideChoice = 'auto', only, roman = false } = {}) {
  if (!Array.isArray(barIds) || (barIds.length !== 2 && barIds.length !== 3)) return fail('ritterCount', { count: Array.isArray(barIds) ? barIds.length : 0 });
  const ids = barIds.map(Number);
  const bad = ids.filter((id, i) => !model.bars.some((b) => b.id === id) || ids.indexOf(id) !== i);
  if (bad.length) return fail('ritterBars', nameParams(model, { barIds: bad, roman }));
  const nodes = new Map(model.nodes.map((n) => [n.id, n]));
  if (ids.some((id) => {
    const bar = model.bars.find((b) => b.id === id);
    return !nodes.has(bar.a) || !nodes.has(bar.b) || bar.a === bar.b;
  })) return fail('ritterBars', nameParams(model, { barIds: ids, roman }));
  const valid = validateCut(model, nodes, ids, roman);
  if (valid.error) return { ok: false, error: valid.error };
  const { split, geo } = valid;
  if (!result || !result.ok) return fail('ritterNoResult', {});
  const onlyIds = only === undefined || only === null ? null : (Array.isArray(only) ? only : [only]).map(Number);
  if (onlyIds && (!onlyIds.length || onlyIds.some((id) => !ids.includes(id)))) return fail('ritterOnly', nameParams(model, { barIds: onlyIds, roman }));

  const ctx = planContext(model, result);
  const { size } = geo;
  const sp = model.supports;
  const fixedLoose = sp.length === 2 && sp.filter((s) => s.kind === 'fest').length === 1 && sp.filter((s) => s.kind === 'los').length === 1;

  // Teile beschreiben: Knoten, Lasten, Lager, Anzahl Kraftglieder
  const sides = split.sides.map((nodeIds) => {
    const set = new Set(nodeIds);
    const loads = model.loads.filter((l) => set.has(l.node));
    const supports = sp.map((s, i) => i).filter((i) => set.has(sp[i].node));
    let terms = 0;
    for (const l of loads) {
      const c = loadComponents(l);
      terms += (c.fx !== 0 ? 1 : 0) + (c.fz !== 0 ? 1 : 0);
    }
    for (const i of supports) {
      const r = result.reactions[i];
      terms += (r.rx ? 1 : 0) + (r.rz ? 1 : 0);
    }
    return { nodes: nodeIds, loads: loads.map((l) => l.id), supports, terms, needsGlobal: supports.length > 0 && !fixedLoose };
  });

  // Seite wählen (Kurs: Teil mit Lager A). 'auto': Hat der Teil mit A deutlich mehr Kraftglieder (z. B. Kragarm:
  // 6 statt 1), den kürzeren Teil nehmen; braucht er Lagerkräfte, die nur das Gesamtsystem liefert (Fest + Fest),
  // den Teil ohne Lager.
  const aIndex = supportLetters(model).indexOf('A');
  const withA = aIndex >= 0 ? sides.findIndex((sd) => sd.supports.includes(aIndex)) : -1;
  const fallback = () => {
    const [l, r] = sides;
    if (l.needsGlobal !== r.needsGlobal) return [l.needsGlobal ? 1 : 0, 'reactions'];
    if (l.terms !== r.terms) return [l.terms < r.terms ? 0 : 1, 'fewerTerms'];
    if (l.nodes.length !== r.nodes.length) return [l.nodes.length < r.nodes.length ? 0 : 1, 'fewerNodes'];
    return [0, 'left'];
  };
  let side;
  let sideReason;
  if (sideChoice === 0 || sideChoice === 1) [side, sideReason] = [sideChoice, 'chosen'];
  else if (Array.isArray(sideChoice)) {
    const hit = sides.findIndex((sd) => sideChoice.some((id) => sd.nodes.includes(id)));
    [side, sideReason] = hit >= 0 ? [hit, 'chosen'] : withA >= 0 ? [withA, 'supportA'] : fallback();
  } else if (withA < 0) [side, sideReason] = fallback();
  else if (sideChoice === 'A') [side, sideReason] = [withA, 'supportA'];
  else {
    const a = sides[withA];
    const o = sides[1 - withA];
    if (a.terms - o.terms >= 2 && 2 * o.terms < a.terms) [side, sideReason] = [1 - withA, 'shorter'];
    else if (a.needsGlobal && !o.needsGlobal) [side, sideReason] = [1 - withA, 'reactions'];
    else [side, sideReason] = [withA, 'supportA'];
  }
  const chosen = sides[side];
  const inSide = new Set(chosen.nodes);
  const reactionSource = chosen.supports.length === 0 ? 'none' : fixedLoose ? 'equilibrium' : 'global';

  // Bekannte äussere Kräfte am Teil: Lasten, dann Lagerreaktionen (aus der globalen Lösung)
  const known = [];
  for (const l of model.loads) {
    if (!inSide.has(l.node)) continue;
    const c = loadComponents(l);
    known.push({ kind: 'load', load: l.id, node: l.node, fx: c.fx, fz: c.fz });
  }
  for (const i of chosen.supports) {
    const r = result.reactions[i];
    known.push({ kind: 'reaction', support: i, node: sp[i].node, fx: reactsX(sp[i]) ? r.rx : 0, fz: reactsZ(sp[i]) ? r.rz : 0 });
  }
  const trivial = known.every((f) => f.fx === 0 && f.fz === 0);

  // Schnittstäbe: Innenknoten am Teil, Richtung nach aussen
  const members = ids.map((id, n) => {
    const bar = model.bars.find((b) => b.id === id);
    const inner = inSide.has(bar.a) ? bar.a : bar.b;
    const outer = otherEnd(bar, inner);
    const I = nodes.get(inner);
    const O = nodes.get(outer);
    const dx = O.x - I.x;
    const dz = O.z - I.z;
    const L = Math.hypot(dx, dz);
    let angle = (Math.atan2(dz, dx) * 180) / Math.PI;
    if (angle <= -180) angle += 360;
    return { bar: id, inner, outer, x: I.x, z: I.z, dx, dz, L, angle: angle === 0 ? 0 : angle, cos: dx / L, sin: dz / L, line: geo.lines[n] };
  });

  // Glieder einer Momentengleichung um (px, pz): je Kraftkomponente Kraft · Hebelarm mit Drehsinn
  const momentTerms = (px, pz) => {
    const terms = [];
    for (const f of known) {
      const n = nodes.get(f.node);
      const ref = f.kind === 'load' ? { kind: 'load', load: f.load } : { kind: 'reaction', support: f.support };
      const dz = Math.abs(n.z - pz) <= 1e-12 * size ? 0 : n.z - pz;
      const dx = Math.abs(n.x - px) <= 1e-12 * size ? 0 : n.x - px;
      if (f.fx !== 0) {
        const moment = dz * f.fx;
        terms.push({ ...ref, node: f.node, comp: 'x', value: f.fx, force: Math.abs(f.fx), dir: f.fx > 0 ? 'right' : 'left', lever: Math.abs(dz), moment, sense: sign(moment) });
      }
      if (f.fz !== 0) {
        const moment = -dx * f.fz;
        terms.push({ ...ref, node: f.node, comp: 'z', value: f.fz, force: Math.abs(f.fz), dir: f.fz > 0 ? 'up' : 'down', lever: Math.abs(dx), moment, sense: sign(moment) });
      }
    }
    return terms;
  };
  const sumOf = (values) => {
    let s = 0;
    let a = 0;
    for (const v of values) {
      s += v;
      a += Math.abs(v);
    }
    return Math.abs(s) <= a * 1.5e-14 ? 0 : s;
  };
  const clean = (v) => (Math.abs(v) <= ctx.clean ? 0 : v);
  const mismatches = [];
  const check = (entry) => {
    const diff = Math.abs(entry.plan - entry.ref);
    if (!(diff <= ctx.tol)) mismatches.push({ ...entry, diff });
    return diff;
  };

  // Gleichung ΣM um P für den Stab m; coef = Moment je kN Zug (Hebelarm mit Vorzeichen). Null → kein Hebel.
  const momentEquation = (m, P, others) => {
    const coef = momentClockwise(m.x, m.z, m.cos, m.sin, P.x, P.z);
    if (!(Math.abs(coef) > 1e-9 * size)) return null;
    const terms = momentTerms(P.x, P.z);
    const knownSum = sumOf(terms.map((t) => t.moment));
    const ref = result.N[ctx.barIndex.get(m.bar)];
    const value = clean(-knownSum / coef);
    const diff = check({ kind: 'bar', bar: m.bar, plan: value, ref, where: 'equation' });
    return {
      bar: m.bar, type: 'M',
      point: { x: P.x, z: P.z, node: P.node, bars: others },
      unknown: { bar: m.bar, coef, lever: Math.abs(coef), sense: sign(coef) },
      terms, known: knownSum, value, ref, diff,
    };
  };
  // Gleichung Σ(F · n) = 0 senkrecht zum Stab w (bzw. zu den parallelen Stäben): w fällt weg
  const axisEquation = (m, w, others) => {
    let type;
    let nx;
    let nz;
    if (Math.abs(w.line.ez) < 1e-12) [type, nx, nz] = ['V', 0, 1];
    else if (Math.abs(w.line.ex) < 1e-12) [type, nx, nz] = ['H', 1, 0];
    else {
      type = 'P';
      nx = -w.line.ez;
      nz = w.line.ex;
      if (nz < 0 || (nz === 0 && nx < 0)) [nx, nz] = [-nx, -nz];
    }
    const coef = m.cos * nx + m.sin * nz;
    if (!(Math.abs(coef) > 1e-9)) return null;
    const terms = [];
    for (const f of known) {
      const base = f.kind === 'load' ? { kind: 'load', load: f.load } : { kind: 'reaction', support: f.support };
      const value = type === 'V' ? f.fz : type === 'H' ? f.fx : f.fx * nx + f.fz * nz;
      if (value !== 0) terms.push({ ...base, node: f.node, value, fx: f.fx, fz: f.fz });
    }
    const knownSum = sumOf(terms.map((t) => t.value));
    const ref = result.N[ctx.barIndex.get(m.bar)];
    const value = clean(-knownSum / coef);
    const diff = check({ kind: 'bar', bar: m.bar, plan: value, ref, where: 'equation' });
    return { bar: m.bar, type, normal: { nx, nz }, parallel: others, unknown: { bar: m.bar, coef }, terms, known: knownSum, value, ref, diff };
  };

  // Kursmethode: je Stab eine Gleichung mit nur dieser Unbekannten
  let equations;
  if (members.length === 3) {
    equations = members.map((m, n) => {
      const [j, k] = [0, 1, 2].filter((i) => i !== n).map((i) => members[i]);
      if (Math.abs(cross(j.line, k.line)) >= PARALLEL) return momentEquation(m, snapToNode(model, intersect(j.line, k.line), size), [j.bar, k.bar]);
      return axisEquation(m, j, [j.bar, k.bar]);
    });
  } else {
    // 2 Stäbe (Kurs Schnitt 1–1): Liegt der andere Stab waagrecht bzw. senkrecht, fällt er in ΣV bzw. ΣH weg;
    // sonst ΣM um einen Knoten auf dem anderen Stab (zuerst sein äusseres Ende)
    equations = members.map((m, n) => {
      const w = members[1 - n];
      if ((Math.abs(w.line.ez) < 1e-12 && Math.abs(m.sin) > 1e-12) || (Math.abs(w.line.ex) < 1e-12 && Math.abs(m.cos) > 1e-12)) return axisEquation(m, w, [w.bar]);
      for (const id of [w.outer, w.inner]) {
        const N = nodes.get(id);
        if (distance(m.line, N) > 1e-9 * size) return momentEquation(m, { x: N.x, z: N.z, node: id }, [w.bar]);
      }
      return null;
    });
  }
  if (equations.some((e) => !e)) return fail(members.length === 3 ? 'ritterConcurrent' : 'ritterCollinear', nameParams(model, { barIds: ids, roman }));
  // Wie im Kurs: zuerst die Momentengleichungen, danach ΣV/ΣH (Diagonalen)
  equations = [...equations.filter((e) => e.type === 'M'), ...equations.filter((e) => e.type !== 'M')];

  // Kontrollsystem wie Desktop: 3 Stäbe → ΣFx, ΣFz, ΣM um den Momentenpunkt mit den meisten Stäben ohne Hebel;
  // 2 Stäbe → ΣFx, ΣFz (Cramer)
  const sumFx = sumOf(known.map((f) => f.fx));
  const sumFz = sumOf(known.map((f) => f.fz));
  let best = null;
  if (members.length === 3) {
    const candidates = [];
    for (const n of model.nodes) if (inSide.has(n.id)) candidates.push({ x: n.x, z: n.z, node: n.id, bars: null });
    for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) {
      if (Math.abs(cross(members[a].line, members[b].line)) < PARALLEL) continue;
      const P = snapToNode(model, intersect(members[a].line, members[b].line), size);
      candidates.push({ x: P.x, z: P.z, node: P.node, bars: [members[a].bar, members[b].bar] });
    }
    for (const c of candidates) {
      const mRow = members.map((m) => momentClockwise(m.x, m.z, m.cos, m.sin, c.x, c.z));
      const maxM = Math.max(...mRow.map(Math.abs));
      const row = mRow.map((v) => (Math.abs(v) <= ELIMINATED * maxM ? 0 : v));
      if (!(maxM > 1e-9 * size)) continue;
      const A = [members.map((m) => m.cos), members.map((m) => m.sin), row];
      const mKnown = sumOf(known.map((f) => {
        const nd = nodes.get(f.node);
        return momentClockwise(nd.x, nd.z, f.fx, f.fz, c.x, c.z);
      }));
      const b = [-sumFx, -sumFz, -mKnown];
      const sol = solve3x3(A, b);
      if (!sol.ok) continue;
      const eliminated = row.filter((v) => v === 0).length;
      if (!best || eliminated > best.eliminated || (eliminated === best.eliminated && sol.stability > best.stability)) {
        best = { pivot: c, A, b, det: det3(A), solution: sol.x.map(clean), eliminated, stability: sol.stability, known: { fx: sumFx, fz: sumFz, m: mKnown } };
      }
    }
  } else {
    const A = [[members[0].cos, members[1].cos], [members[0].sin, members[1].sin]];
    const b = [-sumFx, -sumFz];
    const det = A[0][0] * A[1][1] - A[0][1] * A[1][0];
    if (Math.abs(det) > 1e-9) {
      const solution = [clean((b[0] * A[1][1] - A[0][1] * b[1]) / det), clean((A[0][0] * b[1] - b[0] * A[1][0]) / det)];
      best = { pivot: null, A, b, det, solution, eliminated: 0, stability: Math.abs(det), known: { fx: sumFx, fz: sumFz } };
    }
  }
  if (best) best.solution.forEach((v, n) => check({ kind: 'bar', bar: members[n].bar, plan: v, ref: result.N[ctx.barIndex.get(members[n].bar)], where: 'system' }));
  const shown = onlyIds ? equations.filter((e) => onlyIds.includes(e.bar)) : equations;

  return {
    ok: true,
    bars: ids,
    only: onlyIds, // null = alle Stäbe des Schnitts
    sides: sides.map(({ nodes: n, loads, supports, terms }) => ({ nodes: n, loads, supports, terms })),
    side,
    sideA: withA, // Index des Teils mit Lager A (−1: keiner)
    sideReason, // 'supportA' | 'shorter' | 'reactions' | 'fewerTerms' | 'fewerNodes' | 'left' | 'chosen'
    reactionSource, // 'none' | 'equilibrium' (Fest + Los, ΣM) | 'global'
    trivial,
    known,
    sum: { fx: sumFx, fz: sumFz },
    members: members.map(({ line, ...rest }) => rest),
    equations: shown,
    system: best,
    values: shown.map((e) => ({ bar: e.bar, value: e.value, ref: e.ref, diff: e.diff })),
    mismatches,
    tol: ctx.tol,
  };
}

// ---------------------------------------------------------------- Schnittlinie aus der Skizze

// Stäbe, deren Inneres die Strecke p–q kreuzt, in Reihenfolge von p nach q. p, q: { x, z } oder [x, z] in m.
// Ein Treffer genau an einem Stabende (Linie durch einen Knoten) zählt nicht.
export function barsCrossingLine(model, p, q) {
  const P = point(p);
  const Q = point(q);
  const rx = Q.x - P.x;
  const rz = Q.z - P.z;
  const rl = Math.hypot(rx, rz);
  if (!(rl > 0)) return [];
  const nodes = new Map(model.nodes.map((n) => [n.id, n]));
  const hits = [];
  model.bars.forEach((bar, order) => {
    const A = nodes.get(bar.a);
    const B = nodes.get(bar.b);
    if (!A || !B) return;
    const sx = B.x - A.x;
    const sz = B.z - A.z;
    const den = rx * sz - rz * sx;
    if (Math.abs(den) <= 1e-12 * rl * Math.hypot(sx, sz)) return;
    const t = ((A.x - P.x) * sz - (A.z - P.z) * sx) / den;
    const u = ((A.x - P.x) * rz - (A.z - P.z) * rx) / den;
    if (t >= 0 && t <= 1 && u > EDGE && u < 1 - EDGE) hits.push({ id: bar.id, t, order });
  });
  hits.sort((a, b) => a.t - b.t || a.order - b.order);
  return hits.map((h) => h.id);
}

// Gerade Schnittlinie, die genau diese 2 oder 3 Stäbe kreuzt (und keinen Knoten trifft), oder null.
// Probiert Geraden durch Punkte auf je zwei der Stäbe; liefert eine Strecke, die etwas über die äusseren Treffer reicht.
function straightCut(model, nodes, lines, size) {
  const ids = new Set(lines.map((l) => l.bar));
  const samples = [0.5, 0.3, 0.7, 0.15, 0.85];
  const all = model.bars.map((bar) => barLine(nodes, bar));
  let best = null;
  for (const [i, j] of lines.length === 2 ? [[0, 1]] : [[0, 1], [0, 2], [1, 2]]) {
    for (const s of samples) {
      for (const t of samples) {
        const p = { x: lines[i].x + s * lines[i].L * lines[i].ex, z: lines[i].z + s * lines[i].L * lines[i].ez };
        const q = { x: lines[j].x + t * lines[j].L * lines[j].ex, z: lines[j].z + t * lines[j].L * lines[j].ez };
        let dx = q.x - p.x;
        let dz = q.z - p.z;
        const len = Math.hypot(dx, dz);
        if (len < 1e-9 * size) continue;
        dx /= len;
        dz /= len;
        // Alle Treffer der ganzen Geraden: Stäbe (Inneres) und Knoten
        const events = [];
        let bad = false;
        for (const l of all) {
          const den = dx * l.ez - dz * l.ex;
          if (Math.abs(den) < 1e-12) continue;
          const tt = ((l.x - p.x) * l.ez - (l.z - p.z) * l.ex) / den;
          const uu = ((l.x - p.x) * dz - (l.z - p.z) * dx) / den / l.L; // 0 … 1 entlang des Stabs
          if (uu > EDGE && uu < 1 - EDGE) events.push({ t: tt, bar: l.bar });
        }
        for (const n of model.nodes) {
          const off = (n.x - p.x) * dz - (n.z - p.z) * dx;
          if (Math.abs(off) <= 1e-6 * size) events.push({ t: (n.x - p.x) * dx + (n.z - p.z) * dz, node: n.id });
        }
        events.sort((a, b) => a.t - b.t);
        const own = events.map((e, k) => (e.bar !== undefined && ids.has(e.bar) ? k : -1)).filter((k) => k >= 0);
        if (own.length !== lines.length) continue;
        const first = own[0];
        const last = own[own.length - 1];
        for (let k = first; k <= last; k++) if (!(events[k].bar !== undefined && ids.has(events[k].bar))) bad = true;
        if (bad) continue;
        // Strecke: über die äusseren Treffer hinaus, aber nicht bis zum nächsten fremden Treffer
        const span = events[last].t - events[first].t;
        const reach = Math.max(span * 0.25, 0.05 * size);
        const before = first > 0 ? (events[first].t - events[first - 1].t) / 2 : reach;
        const after = last < events.length - 1 ? (events[last + 1].t - events[last].t) / 2 : reach;
        const t0 = events[first].t - Math.min(reach, before);
        const t1 = events[last].t + Math.min(reach, after);
        let a = { x: p.x + t0 * dx, z: p.z + t0 * dz };
        let b = { x: p.x + t1 * dx, z: p.z + t1 * dz };
        // Von oben nach unten (bei waagrechter Linie von links nach rechts), Stäbe in dieser Reihenfolge
        if (b.z > a.z + 1e-12 || (Math.abs(b.z - a.z) <= 1e-12 && b.x < a.x)) [a, b] = [b, a];
        const along = (e) => (p.x + e.t * dx - a.x) * (b.x - a.x) + (p.z + e.t * dz - a.z) * (b.z - a.z);
        const order = events.slice(first, last + 1).sort((e1, e2) => along(e1) - along(e2)).map((e) => e.bar);
        // Möglichst steile Linie (wie im Skript quer zu den Gurten) bevorzugen
        const steep = Math.abs(dz);
        if (!best || steep > best.steep + 1e-9) best = { p: a, q: b, bars: order, steep };
      }
    }
  }
  return best ? { p: best.p, q: best.q, bars: best.bars } : null;
}

// ---------------------------------------------------------------- Vorschläge

// Brücken (Stäbe, ohne die das Netz zerfällt) im Fachwerk ohne die Stäbe in skip; iterativ nach Tarjan.
// adj[i] = [[j, Stab-Index], …] in Modellreihenfolge. Liefert Stab-Indizes.
function bridges(adj, skip) {
  const n = adj.length;
  const disc = new Int32Array(n).fill(-1);
  const low = new Int32Array(n);
  const out = [];
  let time = 0;
  for (let root = 0; root < n; root++) {
    if (disc[root] >= 0) continue;
    const stack = [[root, -1, 0]]; // Knoten, Stab-Index der Ankunft, nächster Nachbar
    disc[root] = low[root] = time++;
    while (stack.length) {
      const top = stack[stack.length - 1];
      const [v, via] = top;
      if (top[2] < adj[v].length) {
        const [w, e] = adj[v][top[2]++];
        if (skip.has(e) || e === via) continue;
        if (disc[w] < 0) {
          disc[w] = low[w] = time++;
          stack.push([w, e, 0]);
        } else low[v] = Math.min(low[v], disc[w]);
      } else {
        stack.pop();
        if (stack.length) {
          const u = stack[stack.length - 1][0];
          low[u] = Math.min(low[u], low[v]);
          if (low[v] > disc[u]) out.push(via);
        }
      }
    }
  }
  return out;
}

// Sinnvolle Schnitte durch 2 oder 3 Stäbe: gültig (trennt in zwei Teile, lösbar, kein Knoten mit 3 Stäben allein),
// bevorzugt mit gerader Schnittlinie; mit target nur Schnitte durch diesen Stab. Jeder Stab eines gültigen Schnitts ist
// eine Brücke im Fachwerk ohne die anderen: darum je Stab i die Brücken j > i (2er-Schnitte) und je Stabpaare (i, j) die
// Brücken k > j (3er-Schnitte) – so wird jeder Schnitt genau einmal gefunden. Deterministisch (Stabreihenfolge),
// höchstens limit Vorschläge, höchstens budget geprüfte Stabpaare. Option two: false lässt die 2er-Schnitte weg.
// Liefert [{ number, bars, line: { p, q } | null, sides: [[Knoten-IDs], [Knoten-IDs]] }].
export function suggestCuts(model, result, { target, limit = 12, budget = 20000, two = true } = {}) {
  if (!result || !result.ok) return [];
  const nodes = new Map(model.nodes.map((n) => [n.id, n]));
  const bars = model.bars;
  const size = extent(model);
  const index = indexMap(model.nodes);
  const adj = model.nodes.map(() => []);
  bars.forEach((bar, e) => {
    const ia = index.get(bar.a);
    const ib = index.get(bar.b);
    if (ia === undefined || ib === undefined || ia === ib) return;
    adj[ia].push([ib, e]);
    adj[ib].push([ia, e]);
  });
  const found = [];
  const seen = new Set();
  const consider = (ids) => {
    const key = ids.map((id) => bars.findIndex((b) => b.id === id)).sort((x, y) => x - y).join();
    if (seen.has(key)) return;
    seen.add(key);
    const valid = validateCut(model, nodes, ids);
    if (valid.error) return;
    const { split, geo } = valid;
    const line = straightCut(model, nodes, geo.lines, size);
    const n = geo.lines.length;
    const mid = line
      ? { x: (line.p.x + line.q.x) / 2, z: (line.p.z + line.q.z) / 2 }
      : { x: geo.lines.reduce((s, l) => s + l.x + (l.ex * l.L) / 2, 0) / n, z: geo.lines.reduce((s, l) => s + l.z + (l.ez * l.L) / 2, 0) / n };
    found.push({ bars: line ? line.bars : ids.slice(), line: line ? { p: line.p, q: line.q } : null, sides: split.sides, key: ids.map((id) => bars.findIndex((b) => b.id === id)), mid });
  };
  let pairs = 0;
  if (target !== undefined && target !== null) {
    const ti = bars.findIndex((b) => b.id === target);
    if (ti < 0) return [];
    if (two) for (const j of bridges(adj, new Set([ti]))) if (j !== ti) consider([target, bars[j].id]);
    for (let j = 0; j < bars.length && pairs < budget; j++) {
      if (j === ti) continue;
      pairs++;
      for (const k of bridges(adj, new Set([ti, j]))) {
        if (k !== ti && k !== j) consider([target, bars[j].id, bars[k].id]);
      }
    }
  } else {
    if (two) for (let i = 0; i < bars.length; i++) for (const j of bridges(adj, new Set([i]))) if (j > i) consider([bars[i].id, bars[j].id]);
    for (let i = 0; i < bars.length && pairs < budget; i++) {
      for (let j = i + 1; j < bars.length && pairs < budget; j++) {
        pairs++;
        for (const k of bridges(adj, new Set([i, j]))) {
          if (k > j) consider([bars[i].id, bars[j].id, bars[k].id]);
        }
      }
    }
  }
  const round = (v) => Math.round(v * 1e6) / 1e6;
  const byKey = (a, b) => {
    const ka = a.key.slice().sort((x, y) => x - y);
    const kb = b.key.slice().sort((x, y) => x - y);
    for (let i = 0; i < Math.max(ka.length, kb.length); i++) if ((ka[i] ?? -1) !== (kb[i] ?? -1)) return (ka[i] ?? -1) - (kb[i] ?? -1);
    return 0;
  };
  found.sort((a, b) => (a.line ? 0 : 1) - (b.line ? 0 : 1)
    || round(a.mid.x) - round(b.mid.x)
    || round(b.mid.z) - round(a.mid.z)
    || byKey(a, b));
  return found.slice(0, limit).map(({ bars: b, line, sides }, i) => ({ number: i + 1, bars: b, line, sides }));
}

// „Nur dieser Stab mit Ritter“ (Prüfungsfrage): sucht einen Schnitt durch barId und rechnet nur dessen Gleichung.
// Bevorzugt ΣM um einen Knoten (Drehpunkt DP), dann ΣM um einen freien Punkt, dann ΣV/ΣH (parallele Gurte),
// zuletzt die schräge Projektion; bei Gleichstand die kürzere Gleichung (weniger Glieder), dann die Reihenfolge von
// suggestCuts (gerade Linie, von links). options.side wie bei ritterCut (Standard 'auto').
// Liefert ritterCut(…, { only: [barId] }) mit cut: { number, bars, line } und alternatives (Anzahl Schnitte).
export function ritterForBar(model, result, barId, { side, roman = false } = {}) {
  if (!model.bars.some((b) => b.id === barId)) return fail('ritterBars', nameParams(model, { barIds: [barId], roman }));
  if (!result || !result.ok) return fail('ritterNoResult', {});
  const cuts = suggestCuts(model, result, { target: barId, limit: Infinity });
  let best = null;
  let bestRank = Infinity;
  for (const cut of cuts) {
    const c = ritterCut(model, result, cut.bars, { only: [barId], side, roman });
    if (!c.ok) continue;
    const eq = c.equations[0];
    const rank = (eq.type === 'M' ? (eq.point.node !== null ? 0 : 1) : eq.type === 'P' ? 3 : 2) * 1000 + Math.min(eq.terms.length, 999);
    if (rank < bestRank) {
      best = { ...c, cut: { number: cut.number, bars: cut.bars, line: cut.line }, alternatives: cuts.length };
      bestRank = rank;
    }
  }
  return best || fail('ritterNoCut', nameParams(model, { barIds: [barId], roman }));
}
