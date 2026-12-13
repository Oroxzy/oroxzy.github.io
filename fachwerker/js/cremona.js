// Grafische Statik für Fachwerker Web: Krafteck je Knoten und Cremonaplan (Skript Kapitel 5, 5.7.1).
// Läuft ohne DOM und liefert nur Daten; die Zeichnung macht force-figure.js, die Texte der Fehler messages.js.
//
// Richtungen wie im Kern: x nach rechts, z nach oben, Winkel in Grad ab +x gegen den Uhrzeigersinn.
// Eine Stabkraft wirkt am Knoten mit N·e(Knoten → anderes Stabende): Zug (N > 0) zeigt vom Knoten weg,
// Druck (N < 0) zum Knoten hin. Reaktionen werden als Komponenten A_x, A_z, B_z … aufgetragen.
//
// Umlaufsinn: Jede Kraft greift am Knoten unter einem „Positionswinkel“ an:
// - Stab: Richtung zum anderen Stabende;
// - Last oder Reaktion: die Seite, auf der ihr Pfeil gezeichnet wird – drückend (Pfeil auf den Knoten zu,
//   Position = Wirkrichtung + 180°) oder ziehend (Pfeil vom Knoten weg, Position = Wirkrichtung). Gewählt wird die
//   Seite, die aussen am Fachwerk liegt (wie im Cremonaplan nötig), sonst die drückende.
// Im Uhrzeigersinn folgen die Kräfte mit abnehmendem Positionswinkel aufeinander. Krafteck und Cremonaplan
// benutzen dieselbe Reihenfolge, darum ist jedes Krafteck ein Ausschnitt des Cremonaplans.
//
// forcePolygon(model, result, nodeId, { clockwise, start, known, unknown, order, roman })
//   → { ok, node, label, clockwise, vectors, points, closure, closed, tolerance, scale, forceScale, cyclic, step,
//       variant, crossing }
//   order: eigene Reihenfolge (Schlüssel aller Kräfte des Knotens, aus polygonVariants); passt sie nicht oder gibt es
//   einen Knotenschritt, gilt der Umlaufsinn. variant: die eigene Reihenfolge gilt. crossing: Die Figur überschneidet
//   sich selbst (Seiten kreuzen oder berühren sich, oder eine Kraft läuft auf der vorigen zurück).
//   vectors[i] = { kind: 'load'|'reaction'|'bar', id, index (Stab: Index in model.bars), comp, key, ref, label, fx, fz, F, N, state, known,
//                  pos, side: 'push'|'pull'|'bar', ux, uz, other, from: [x, z], to: [x, z] }
//   state: 'tension' | 'compression' | 'zero' (nur Stäbe; sonst null)
//   key: eindeutig je Kraft ('A:<Stab-ID>', 'L:<Last-ID>', 'R:<Lager-Index>x|z'); ref wie die Skizze (data-ref).
//   step (Knotenschritt, nur mit known/unknown): { known: [keys], unknown: [keys], construct }
// cremonaPlan(model, result, { clockwise, roman })
//   → { ok, clockwise, fields, bars, loadLine, nodes, steps, check, geometry, scale } oder { ok: false, error }
//   fields: [{ label (a, b … aussen, 1, 2 … innen), kind: 'outer'|'inner', x, z (Punkt im Plan, kN), anchor (Lageplan) }]
//   bars: [{ kind: 'bar', id, index, ref, label, N, F, state, fields: [zwei Feldnamen], p, q }]   Strecke p–q im Plan
//   loadLine: [{ kind, id, comp, key, ref, label, node, fx, fz, F, from, to, p, q }]   äussere Kräfte im Umlaufsinn ab a
//   nodes: [{ node, label, items: [{ key, ref, from, to }], fields, samePolygon }]   Krafteck je Knoten im Plan
//   steps: Knotenschritte wie nodeSequence; check: { residual, lengthError, angleError, lineClosure, ok }
// polygonVariants(model, result, nodeId, { clockwise, limit, budgetMs })
//   → { ok, node, label, forces, current: { keys, crossing }, variants: [{ keys, gap, minAngle, area, convex, current }],
//       count, complete }   andere Reihenfolgen ohne Überschneidung, die offensten zuerst (siehe orderVariants)
// orderVariants(vectors [{ key, fx, fz }], { clockwise, limit, budgetMs, current }) → { variants, count, complete, currentKey }
// nodeSequence(model) → { steps: [{ node, known: [Stab-IDs], unknown: [Stab-IDs] }], open, complete }
// checkPlanar(model) → null | { code, params }
import { nodeMap, barsAtNode, loadComponents, barLabel, loadLabel, nodeLabel, supportLetters } from './model.js';

const EPS_DEG = 1e-7; // Winkeltoleranz in Grad (Kraft liegt auf einer Stabrichtung)
const CLOSE = 1e-9; // Schlussfehler relativ zur grössten Kraft

const mod360 = (a) => {
  const m = a % 360;
  return m < 0 ? m + 360 : m;
};
const angleOf = (x, z) => mod360((Math.atan2(z, x) * 180) / Math.PI);
const fail = (code, params = {}) => ({ ok: false, error: { code, params } });

// ---------------------------------------------------------------- Grundlagen

function solved(model, result) {
  return !!(result && result.ok && Array.isArray(result.N) && result.N.length === model.bars.length
    && Array.isArray(result.reactions) && result.reactions.length === model.supports.length
    && result.N.every(Number.isFinite));
}

// Grösste Kraft im ganzen Fachwerk (Bezug für Toleranzen und Nullwerte)
function forceScale(model, result) {
  let s = 0;
  for (const n of result.N) if (Number.isFinite(n)) s = Math.max(s, Math.abs(n));
  for (const load of model.loads) {
    const c = loadComponents(load);
    s = Math.max(s, Math.hypot(c.fx, c.fz));
  }
  for (const r of result.reactions) s = Math.max(s, Math.abs(r.rx || 0), Math.abs(r.rz || 0));
  return s;
}

// Äussere Kräfte: Lasten und Lagerkomponenten ≠ 0 (Reaktionen aus result)
function externalForces(model, result, tiny) {
  const out = [];
  const letters = supportLetters(model);
  model.loads.forEach((load, i) => {
    const c = loadComponents(load);
    const F = Math.hypot(c.fx, c.fz);
    if (!(F > tiny)) return;
    out.push({ kind: 'load', id: load.id, comp: null, key: `L:${load.id}`, ref: `L:${load.id}`, node: load.node, fx: c.fx, fz: c.fz, F, label: loadLabel(model, load.id), rank: i });
  });
  result.reactions.forEach((r, i) => {
    for (const comp of ['x', 'z']) {
      const v = comp === 'x' ? r.rx : r.rz;
      if (v === null || v === undefined || !(Math.abs(v) > tiny)) continue;
      out.push({
        kind: 'reaction', id: i, comp, key: `R:${i}${comp}`, ref: `R:${i}`, node: model.supports[i].node,
        fx: comp === 'x' ? v : 0, fz: comp === 'z' ? v : 0, F: Math.abs(v), label: `${letters[i]}_${comp}`,
        rank: model.loads.length + 2 * i + (comp === 'x' ? 0 : 1),
      });
    }
  });
  return out;
}

function modelSize(model) {
  if (!model.nodes.length) return 1;
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const n of model.nodes) {
    x0 = Math.min(x0, n.x);
    x1 = Math.max(x1, n.x);
    z0 = Math.min(z0, n.z);
    z1 = Math.max(z1, n.z);
  }
  return Math.max(Math.hypot(x1 - x0, z1 - z0), 1e-9);
}

// ---------------------------------------------------------------- Planarität

// Abstand-Test: liegt P im Innern der Strecke AB?
function pointOnSegment(P, A, B, tol) {
  const dx = B.x - A.x;
  const dz = B.z - A.z;
  const L = Math.hypot(dx, dz);
  if (!(L > 0)) return false;
  const cross = (dx * (P.z - A.z) - dz * (P.x - A.x)) / L;
  if (Math.abs(cross) > tol) return false;
  const t = (dx * (P.x - A.x) + dz * (P.z - A.z)) / L;
  return t > tol && t < L - tol;
}

// Kreuzen sich zwei Strecken ohne gemeinsamen Knoten (echter Schnitt oder Überdeckung)?
function segmentsCross(A, B, C, D, tol) {
  const side = (P, Q, R) => {
    const dx = Q.x - P.x;
    const dz = Q.z - P.z;
    const L = Math.hypot(dx, dz) || 1;
    return (dx * (R.z - P.z) - dz * (R.x - P.x)) / L;
  };
  const o1 = side(A, B, C);
  const o2 = side(A, B, D);
  const o3 = side(C, D, A);
  const o4 = side(C, D, B);
  const opposite = (p, q) => (p > tol && q < -tol) || (p < -tol && q > tol);
  if (opposite(o1, o2) && opposite(o3, o4)) return true;
  if (Math.abs(o1) <= tol && Math.abs(o2) <= tol) {
    // auf einer Geraden: überlappen die Projektionen?
    const dx = B.x - A.x;
    const dz = B.z - A.z;
    const L = Math.hypot(dx, dz) || 1;
    const t = (P) => (dx * (P.x - A.x) + dz * (P.z - A.z)) / L;
    const lo = Math.max(0, Math.min(t(C), t(D)));
    const hi = Math.min(L, Math.max(t(C), t(D)));
    return hi - lo > tol;
  }
  return false;
}

// Liefert null, wenn kein Stab einen anderen kreuzt und kein Knoten mitten auf einem Stab liegt
export function checkPlanar(model) {
  const nodes = nodeMap(model);
  const tol = 1e-9 * modelSize(model);
  const segs = [];
  for (const bar of model.bars) {
    const A = nodes.get(bar.a);
    const B = nodes.get(bar.b);
    if (A && B) segs.push({ bar, A, B });
  }
  for (const s of segs) {
    for (const n of model.nodes) {
      if (n.id === s.bar.a || n.id === s.bar.b) continue;
      if (pointOnSegment(n, s.A, s.B, tol)) {
        return { code: 'cremonaNodeOnBar', params: { node: nodeLabel(model, n.id), bar: barLabel(model, s.bar.id), nodeId: n.id, barIds: [s.bar.id] } };
      }
    }
  }
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const p = segs[i];
      const q = segs[j];
      if (p.bar.a === q.bar.a || p.bar.a === q.bar.b || p.bar.b === q.bar.a || p.bar.b === q.bar.b) continue;
      if (segmentsCross(p.A, p.B, q.A, q.B, tol)) {
        return { code: 'cremonaCrossing', params: { bars: [barLabel(model, p.bar.id), barLabel(model, q.bar.id)], barIds: [p.bar.id, q.bar.id] } };
      }
    }
  }
  return null;
}

function componentCount(model) {
  const parent = new Map(model.nodes.map((n) => [n.id, n.id]));
  const find = (x) => {
    while (parent.get(x) !== x) {
      parent.set(x, parent.get(parent.get(x)));
      x = parent.get(x);
    }
    return x;
  };
  for (const bar of model.bars) {
    if (!parent.has(bar.a) || !parent.has(bar.b)) continue;
    parent.set(find(bar.a), find(bar.b));
  }
  const roots = new Set(model.nodes.map((n) => find(n.id)));
  return roots.size;
}

// ---------------------------------------------------------------- Ebene Einbettung (Halbkanten)

// Jeder Stab i hat die Halbkanten 2i (a → b) und 2i + 1 (b → a). An jedem Knoten sind die ausgehenden Halbkanten
// nach Winkel geordnet (gegen den Uhrzeigersinn). next(h) folgt dem Feld links von h; so entstehen die Felder
// (Flächen) des Fachwerks. Das Aussenfeld liegt am Knoten ganz links in Richtung 180°.
function buildEmbedding(model) {
  const nodes = nodeMap(model);
  const he = [];
  model.bars.forEach((bar, i) => {
    const A = nodes.get(bar.a);
    const B = nodes.get(bar.b);
    const dx = B.x - A.x;
    const dz = B.z - A.z;
    const L = Math.hypot(dx, dz);
    he.push({ tail: bar.a, head: bar.b, bar: i, angle: angleOf(dx, dz), ux: dx / L, uz: dz / L });
    he.push({ tail: bar.b, head: bar.a, bar: i, angle: angleOf(-dx, -dz), ux: -dx / L, uz: -dz / L });
  });
  const out = new Map(model.nodes.map((n) => [n.id, []]));
  he.forEach((h, i) => out.get(h.tail).push(i));
  for (const list of out.values()) list.sort((p, q) => he[p].angle - he[q].angle || p - q);
  const pos = new Int32Array(he.length);
  for (const list of out.values()) list.forEach((h, k) => { pos[h] = k; });
  const next = (h) => {
    const list = out.get(he[h].head);
    return list[(pos[h ^ 1] - 1 + list.length) % list.length];
  };
  const face = new Int32Array(he.length).fill(-1);
  const faces = [];
  for (let h0 = 0; h0 < he.length; h0++) {
    if (face[h0] >= 0) continue;
    const cycle = [];
    let h = h0;
    do {
      face[h] = faces.length;
      cycle.push(h);
      h = next(h);
    } while (h !== h0 && cycle.length <= he.length);
    faces.push(cycle);
  }
  let left = null;
  const tiny = 1e-9 * modelSize(model);
  for (const n of model.nodes) {
    if (!out.get(n.id).length) continue;
    if (!left || n.x < left.x - tiny || (Math.abs(n.x - left.x) <= tiny && n.z < left.z)) left = n;
  }
  let outer = -1;
  if (left) {
    const list = out.get(left.id);
    let k = list.length - 1;
    for (let j = 0; j < list.length; j++) if (he[list[j]].angle <= 180) k = j;
    outer = face[list[k]];
  }
  return { he, out, pos, next, face, faces, outer, nodes };
}

// Aussenliegende Winkelbereiche am Knoten: [{ start, span }] (gegen den Uhrzeigersinn ab start)
function outerSectors(emb, nodeId) {
  if (!emb) return [];
  const list = emb.out.get(nodeId) || [];
  if (!list.length) return [{ start: 0, span: 360 }];
  const sectors = [];
  list.forEach((h, k) => {
    if (emb.face[h] !== emb.outer) return;
    const start = emb.he[h].angle;
    const span = list.length === 1 ? 360 : mod360(emb.he[list[(k + 1) % list.length]].angle - start) || 360;
    sectors.push({ start, span });
  });
  return sectors;
}

// Lage einer äusseren Kraft am Knoten: drückend oder ziehend, möglichst aussen am Fachwerk.
// sortKey ordnet sie zwischen die Stäbe ihres Winkelbereichs (auch wenn sie genau auf einer Stabrichtung liegt).
function placeForce(force, sectors) {
  const dir = angleOf(force.fx, force.fz);
  const push = mod360(dir + 180);
  const tries = [[push, 'push', true], [dir, 'pull', true], [push, 'push', false], [dir, 'pull', false]];
  for (const [angle, side, strict] of tries) {
    for (const s of sectors) {
      let offset = mod360(angle - s.start);
      if (offset >= 360 - EPS_DEG) offset = 0;
      const inside = strict ? offset > EPS_DEG && offset < s.span - EPS_DEG : offset <= s.span + EPS_DEG;
      if (!inside) continue;
      const delta = Math.min(1e-6, s.span / 4);
      const clamped = Math.min(Math.max(offset, delta), s.span - delta);
      return { pos: angle, side, sortKey: mod360(s.start + clamped), outside: true, strict };
    }
  }
  return { pos: push, side: 'push', sortKey: push, outside: false, strict: false };
}

// Alle äusseren Kräfte eines Knotens möglichst im selben Aussenbereich ansetzen (dann folgen sie im Umlauf
// direkt aufeinander und stehen im Krafteck zusammen am Anfang); sonst jede einzeln
function placeAtNode(forces, emb) {
  const sectors = outerSectors(emb, forces[0].node);
  const boundary = sectors.length > 0;
  let best = null;
  if (forces.length > 1 && sectors.length > 1) {
    for (const s of sectors) {
      const placed = forces.map((f) => placeForce(f, [s]));
      if (!placed.every((p) => p.outside)) continue;
      const score = placed.reduce((sum, p) => sum + (p.strict ? 2 : 0) + (p.side === 'push' ? 1 : 0), 0);
      if (!best || score > best.score) best = { placed, score };
    }
  }
  const placed = best ? best.placed : forces.map((f) => placeForce(f, sectors));
  forces.forEach((f, i) => Object.assign(f, placed[i], { boundary }));
}

// Gemeinsame Vorarbeit für ein Ergebnis (zwischengespeichert, solange Modell und Ergebnis dieselben Objekte sind)
const cache = new WeakMap();
function context(model, result) {
  const hit = cache.get(result);
  if (hit && hit.model === model) return hit.ctx;
  const scale = forceScale(model, result);
  const tiny = 1e-12 * Math.max(scale, 1e-300);
  const planarError = checkPlanar(model);
  const components = componentCount(model);
  const emb = planarError ? null : buildEmbedding(model);
  const ext = externalForces(model, result, tiny);
  const byNode = new Map();
  for (const f of ext) {
    if (!byNode.has(f.node)) byNode.set(f.node, []);
    byNode.get(f.node).push(f);
  }
  for (const forces of byNode.values()) placeAtNode(forces, emb);
  const ctx = { scale, tiny, planarError, components, emb, ext, nodes: nodeMap(model) };
  cache.set(result, { model, ctx });
  return ctx;
}

// Kräfte am Knoten, nach Position gegen den Uhrzeigersinn geordnet
function nodeRing(model, result, nodeId, ctx) {
  const node = ctx.nodes.get(nodeId);
  const items = [];
  model.bars.forEach((bar, i) => {
    if (bar.a !== nodeId && bar.b !== nodeId) return;
    const otherId = bar.a === nodeId ? bar.b : bar.a;
    const other = ctx.nodes.get(otherId);
    const dx = other.x - node.x;
    const dz = other.z - node.z;
    const L = Math.hypot(dx, dz);
    const ux = dx / L;
    const uz = dz / L;
    const N = Math.abs(result.N[i]) <= ctx.tiny ? 0 : result.N[i];
    const angle = angleOf(dx, dz);
    items.push({
      kind: 'bar', id: bar.id, comp: null, key: `A:${bar.id}`, ref: `A:${bar.id}`, label: barLabel(model, bar.id),
      fx: N * ux, fz: N * uz, F: Math.abs(N), N, state: N > 0 ? 'tension' : N < 0 ? 'compression' : 'zero',
      pos: angle, side: 'bar', ux, uz, other: otherId, sortKey: angle, kindRank: 0, rank: i,
      h: bar.a === nodeId ? 2 * i : 2 * i + 1,
    });
  });
  for (const f of ctx.ext) {
    if (f.node !== nodeId) continue;
    items.push({
      kind: f.kind, id: f.id, comp: f.comp, key: f.key, ref: f.ref, label: f.label, fx: f.fx, fz: f.fz, F: f.F,
      N: null, state: null, pos: f.pos, side: f.side, ux: f.fx / f.F, uz: f.fz / f.F, other: null,
      sortKey: f.sortKey, kindRank: f.kind === 'load' ? 1 : 2, rank: f.rank,
    });
  }
  items.sort((p, q) => {
    const d = p.sortKey - q.sortKey;
    if (Math.abs(d) > 1e-12) return d;
    return p.kindRank - q.kindRank || p.rank - q.rank;
  });
  return items;
}

// Anzahl Paare in falscher Reihenfolge bezüglich group
function inversions(seq, group) {
  let count = 0;
  for (let i = 0; i < seq.length; i++) for (let j = i + 1; j < seq.length; j++) if (group(seq[i]) > group(seq[j])) count++;
  return count;
}
const rotate = (seq, r) => seq.slice(r).concat(seq.slice(0, r));

// Reihenfolge im Umlaufsinn. Ohne Knotenschritt: äussere Kräfte zuerst, dann die Stäbe; mit Knotenschritt: bekannte
// Kräfte zuerst, die gesuchten zuletzt. Die zyklische Reihenfolge bleibt, wenn es geht; unter gleich guten
// Startpunkten gewinnt der erste ab „12 Uhr“ im Umlaufsinn. regroup = false behält die zyklische Reihenfolge
// in jedem Fall (Krafteck im Cremonaplan muss eine zusammenhängende Kette sein).
function orderAround(ring, { clockwise, start, unknownKeys, regroup = true }) {
  const seq = clockwise ? ring.slice().reverse() : ring.slice();
  if (start !== undefined && start !== null) {
    const i = seq.findIndex((it) => it.key === start || it.ref === start);
    if (i >= 0) return { order: rotate(seq, i), cyclic: true };
  }
  const external = (it) => (it.kind === 'bar' ? 1 : 0);
  const prim = unknownKeys ? (it) => (unknownKeys.has(it.key) ? 1 : 0) : external;
  const sec = unknownKeys ? external : () => 0;
  let best = null;
  for (let r = 0; r < seq.length; r++) {
    const rot = rotate(seq, r);
    const c1 = inversions(rot, prim);
    const c2 = inversions(rot, sec);
    const key = mod360(rot[0].sortKey);
    const c3 = clockwise ? mod360(90 - key) : mod360(key - 90);
    if (!best || c1 < best.c1 || (c1 === best.c1 && (c2 < best.c2 || (c2 === best.c2 && c3 < best.c3 - 1e-9)))) {
      best = { rot, c1, c2, c3 };
    }
  }
  if (!best) return { order: [], cyclic: true };
  if (!regroup) return { order: best.rot, cyclic: true };
  const order = best.rot.map((it, i) => ({ it, i, g: prim(it) }))
    .sort((p, q) => p.g - q.g || p.i - q.i).map((e) => e.it);
  return { order, cyclic: best.c1 === 0 };
}

const publicVector = (it) => ({
  kind: it.kind, id: it.id, index: it.kind === 'bar' ? it.rank : null, comp: it.comp, key: it.key, ref: it.ref, label: it.label,
  fx: it.fx, fz: it.fz, F: it.F, N: it.N, state: it.state, known: true,
  pos: it.pos, side: it.side, ux: it.ux, uz: it.uz, other: it.other,
});

// ---------------------------------------------------------------- Krafteck eines Knotens

export function forcePolygon(model, result, nodeId, options = {}) {
  const { clockwise = true, start = null, roman = false } = options;
  if (!solved(model, result)) return fail('polygonNotSolved');
  const node = model.nodes.find((n) => n.id === nodeId);
  if (!node) return fail('polygonNoNode', { node: String(nodeId) });
  const ctx = context(model, result);
  const label = nodeLabel(model, nodeId, { roman });
  const ring = nodeRing(model, result, nodeId, ctx);
  if (!ring.some((it) => it.F > ctx.tiny)) return fail('polygonNoForces', { node: label, nodeId });

  // Knotenschritt: welche Kräfte waren bekannt, welche sind gesucht (Stab-IDs oder Schlüssel wie 'R:0x')
  const asKey = (v) => (typeof v === 'number' ? `A:${v}` : String(v));
  let unknownKeys = null;
  if (Array.isArray(options.unknown)) {
    unknownKeys = new Set(options.unknown.map(asKey));
  } else if (Array.isArray(options.known)) {
    const known = new Set(options.known.map(asKey));
    unknownKeys = new Set(ring.filter((it) => it.kind === 'bar' && !known.has(it.key)).map((it) => it.key));
  }
  if (unknownKeys) unknownKeys = new Set(ring.filter((it) => unknownKeys.has(it.key)).map((it) => it.key));

  // eigene Reihenfolge (andere Variante des Kraftecks): nur ohne Knotenschritt und nur, wenn sie genau die Kräfte des
  // Knotens enthält
  const custom = !unknownKeys && Array.isArray(options.order) ? ringInOrder(ring, options.order) : null;
  const { order, cyclic } = custom ? { order: custom, cyclic: true } : orderAround(ring, { clockwise, start, unknownKeys });
  const vectors = [];
  const points = [[0, 0]];
  let x = 0;
  let z = 0;
  for (const it of order) {
    const v = publicVector(it);
    v.known = !(unknownKeys && unknownKeys.has(it.key));
    v.from = [x, z];
    x += it.fx;
    z += it.fz;
    v.to = [x, z];
    points.push([x, z]);
    vectors.push(v);
  }
  const scale = Math.max(...vectors.map((v) => v.F));
  const tolerance = CLOSE * Math.max(ctx.scale, 1e-300);
  const closure = { fx: x, fz: z, abs: Math.hypot(x, z) };
  const data = {
    ok: true, node: nodeId, label, clockwise, vectors, points, closure, closed: closure.abs <= tolerance,
    tolerance, scale, forceScale: ctx.scale, cyclic, step: null,
    zeroBars: vectors.filter((v) => v.state === 'zero').map((v) => v.id),
    variant: !!custom,
    crossing: figureOf(vectors.filter((v) => v.F > ctx.tiny)).overlaps,
  };
  if (unknownKeys) data.step = stepConstruction(vectors, points);
  return data;
}

// Wie schliesst man das Krafteck mit den gesuchten Kräften? Bekannte Kräfte aneinanderreihen bis P; durch P die
// Richtung der ersten gesuchten Kraft, durch den Startpunkt die Richtung der zweiten: Der Schnittpunkt ist die Ecke.
function stepConstruction(vectors, points) {
  const known = vectors.filter((v) => v.known);
  const unknown = vectors.filter((v) => !v.known);
  const P = points[known.length];
  const step = { known: known.map((v) => v.key), unknown: unknown.map((v) => v.key), construct: null };
  if (!unknown.length) return step;
  if (unknown.length > 2) {
    step.construct = { possible: false, reason: 'tooMany', from: P };
    return step;
  }
  const e1 = [unknown[0].ux, unknown[0].uz];
  if (unknown.length === 1) {
    // Die gesuchte Kraft muss von P zum Startpunkt zeigen; Abstand des Startpunkts von ihrer Wirkungslinie
    const miss = Math.abs(e1[0] * P[1] - e1[1] * P[0]);
    step.construct = { possible: true, from: P, lines: [{ key: unknown[0].key, through: P, dir: e1 }], meet: [0, 0], miss };
    return step;
  }
  const e2 = [unknown[1].ux, unknown[1].uz];
  const det = e1[0] * e2[1] - e1[1] * e2[0];
  const lines = [{ key: unknown[0].key, through: P, dir: e1 }, { key: unknown[1].key, through: [0, 0], dir: e2 }];
  if (Math.abs(det) < 1e-12) {
    step.construct = { possible: false, reason: 'parallel', from: P, lines };
    return step;
  }
  // P + s·e1 + t·e2 = 0
  const s = (-P[0] * e2[1] + P[1] * e2[0]) / det;
  const meet = [P[0] + s * e1[0], P[1] + s * e1[1]];
  const vertex = points[known.length + 1];
  step.construct = { possible: true, from: P, lines, meet, miss: Math.hypot(meet[0] - vertex[0], meet[1] - vertex[1]) };
  return step;
}

// ---------------------------------------------------------------- Andere Reihenfolgen im Krafteck
//
// Die Kräfte am Knoten heben sich auf: Das Krafteck schliesst in JEDER Reihenfolge. Im Umlaufsinn (Standard, wie im
// Cremonaplan) kann es sich aber selbst überschneiden (in den Beispielen bei etwa jedem dritten Knoten mit drei und
// mehr Kräften). Gesucht sind Reihenfolgen ohne Überschneidung, die offensten zuerst: nach der „Luft“ (kleinster
// Abstand zweier nicht benachbarter Seiten, bezogen auf die grösste Kraft), dann nach dem spitzesten Winkel, dann nach
// der Fläche. Nach der Kraftrichtung sortiert ergibt sich die konvexe Figur (grösste Fläche, nie überschnitten); sie
// ist immer dabei. Als dieselbe Figur gelten: anderer Startpunkt, andersherum umfahren (Spiegelbild durch den
// Mittelpunkt; welche Richtung gezeigt wird, bestimmt der Umlaufsinn) und gleich gerichtete Kräfte auf einer Linie in
// anderer Folge.
// Die Suche zählt systematisch auf (erste Kraft fest) und verwirft einen Zweig, sobald eine neue Seite eine frühere
// schneidet oder berührt oder auf der vorigen zurückläuft. Bis etwa 8 Kräfte dauert das Millisekunden; sonst endet sie
// nach budgetMs (complete = false) mit den bis dahin gefundenen. (Die Desktop-App mischte die Kräfte zufällig und
// prüfte jede Mischung einzeln; das dauerte Minuten.)

const GAP_MIN = 1e-6; // Abstand (relativ zur grössten Kraft), unter dem sich Seiten berühren
const VARIANT_LIMIT = 8;
const VARIANT_BUDGET_MS = 120;
const VARIANT_CAP = 20000; // höchstens so viele verschiedene Figuren merken
const clock = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

// Strecke s = [x1, z1, x2, z2]
function pointSegDist(px, pz, s) {
  const dx = s[2] - s[0];
  const dz = s[3] - s[1];
  const L2 = dx * dx + dz * dz;
  const t = L2 > 0 ? Math.max(0, Math.min(1, ((px - s[0]) * dx + (pz - s[1]) * dz) / L2)) : 0;
  return Math.hypot(px - (s[0] + t * dx), pz - (s[1] + t * dz));
}
const turnOf = (ax, az, bx, bz, cx, cz) => (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
// Abstand zweier Strecken (0, wenn sie sich kreuzen)
function segDist(a, b) {
  const d1 = turnOf(a[0], a[1], a[2], a[3], b[0], b[1]);
  const d2 = turnOf(a[0], a[1], a[2], a[3], b[2], b[3]);
  const d3 = turnOf(b[0], b[1], b[2], b[3], a[0], a[1]);
  const d4 = turnOf(b[0], b[1], b[2], b[3], a[2], a[3]);
  if (d1 * d2 < 0 && d3 * d4 < 0) return 0;
  return Math.min(pointSegDist(a[0], a[1], b), pointSegDist(a[2], a[3], b), pointSegDist(b[0], b[1], a), pointSegDist(b[2], b[3], a));
}
const parallel = (u, v, F) => Math.abs(u.fx * v.fz - u.fz * v.fx) <= 1e-9 * F * F;
// v folgt auf u und läuft auf ihm zurück (Gegenrichtung auf derselben Linie)
const foldsBack = (u, v, F) => parallel(u, v, F) && u.fx * v.fx + u.fz * v.fz < 0;
const sameDirection = (u, v, F) => parallel(u, v, F) && u.fx * v.fx + u.fz * v.fz > 0;

// Figur einer Folge von Kräften (nur Kräfte ≠ 0): gap = Luft (kleinster Abstand nicht benachbarter Seiten / grösste
// Kraft; Dreieck: Infinity), minAngle = spitzester Winkel zwischen zwei aufeinanderfolgenden Seiten (Grad; gerade
// Durchläufe zählen nicht), area = Fläche mit Vorzeichen (> 0: gegen den Uhrzeigersinn umfahren; / grösste Kraft²),
// overlaps = die Figur überschneidet sich (ab drei Kräften; zwei Kräfte liegen immer aufeinander)
function figureOf(vecs) {
  const n = vecs.length;
  const F = Math.max(0, ...vecs.map((v) => Math.hypot(v.fx, v.fz)));
  if (n < 3 || !(F > 0)) return { gap: Infinity, minAngle: 180, area: 0, overlaps: false };
  const segs = [];
  let x = 0;
  let z = 0;
  for (const v of vecs) {
    segs.push([x, z, x + v.fx, z + v.fz]);
    x += v.fx;
    z += v.fz;
  }
  let gap = Infinity;
  for (let a = 0; a < n; a++) for (let b = a + 2; b < n; b++) if (!(a === 0 && b === n - 1)) gap = Math.min(gap, segDist(segs[a], segs[b]));
  let folds = false;
  let minAngle = 180;
  let area = 0;
  for (let k = 0; k < n; k++) {
    const u = vecs[k];
    const v = vecs[(k + 1) % n];
    if (foldsBack(u, v, F)) folds = true;
    const bend = (Math.abs(Math.atan2(u.fx * v.fz - u.fz * v.fx, u.fx * v.fx + u.fz * v.fz)) * 180) / Math.PI;
    const inner = 180 - bend;
    if (inner > 0.5 && inner < 179.5) minAngle = Math.min(minAngle, inner);
    area += segs[k][0] * segs[k][3] - segs[k][2] * segs[k][1];
  }
  return { gap: gap / F, minAngle, area: area / 2 / (F * F), overlaps: folds || gap <= GAP_MIN * F };
}

// Schlüssel der Figur: gleich gerichtete Kräfte hintereinander zu einer Seite zusammengefasst, Seiten gerundet, der
// kleinste Text über alle Startpunkte und beide Umlaufrichtungen
function outlineKey(vecs, F) {
  const n = vecs.length;
  let s = 0;
  while (s < n && sameDirection(vecs[(s + n - 1) % n], vecs[s], F)) s++;
  if (s === n) s = 0;
  const sides = [];
  for (let k = 0; k < n; k++) {
    const v = vecs[(s + k) % n];
    const last = sides[sides.length - 1];
    if (last && sameDirection(last, v, F)) {
      last.fx += v.fx;
      last.fz += v.fz;
    } else {
      sides.push({ fx: v.fx, fz: v.fz });
    }
  }
  const q = F * 1e-6;
  const text = sides.map((v) => `${Math.round(v.fx / q)},${Math.round(v.fz / q)}`);
  let best = null;
  for (const seq of [text, text.slice().reverse()]) {
    for (let r = 0; r < seq.length; r++) {
      const t = rotate(seq, r).join(' ');
      if (best === null || t < best) best = t;
    }
  }
  return best;
}

// offener zuerst: mehr Luft, dann weniger spitze Winkel, dann mehr Fläche
function byOpenness(p, q) {
  if (Math.abs(p.gap - q.gap) > 1e-3) return q.gap - p.gap;
  if (Math.abs(p.minAngle - q.minAngle) > 0.5) return q.minAngle - p.minAngle;
  return q.area - p.area;
}

// Reihenfolgen ohne Überschneidung für Kräfte [{ key, fx, fz }] (die Summe ist null). clockwise: Jede Variante wird so
// gezeigt, dass sie im Uhrzeigersinn (sonst gegen ihn) umfahren wird. current: Schlüssel der heutigen Reihenfolge; ihre
// Figur steht nicht in variants, currentBest sagt, ob sie die offenste ist.
// → { variants: [{ keys, gap, minAngle, area, convex }] (die offensten limit), count (Figuren ohne Überschneidung, die
//     heutige mitgezählt), complete (alle Reihenfolgen geprüft), currentKey, currentBest }
export function orderVariants(vectors, options = {}) {
  const { clockwise = true, limit = VARIANT_LIMIT, budgetMs = VARIANT_BUDGET_MS, current = null } = options;
  const vecs = vectors.filter((v) => Math.hypot(v.fx, v.fz) > 0);
  const n = vecs.length;
  const F = Math.max(0, ...vecs.map((v) => Math.hypot(v.fx, v.fz)));
  const found = new Map(); // Schlüssel der Figur → Variante
  let complete = true;
  if (n < 3 || !(F > 0)) return { variants: [], count: 0, complete, currentKey: null, currentBest: false };
  const add = (idx, convex = false) => {
    const seq = idx.map((i) => vecs[i]);
    const fig = figureOf(seq);
    if (fig.overlaps) return;
    const shape = outlineKey(seq, F);
    const old = found.get(shape);
    if (old) {
      if (convex) old.convex = true;
      return;
    }
    if (found.size >= VARIANT_CAP) {
      complete = false;
      return;
    }
    // im Uhrzeigersinn umfahren heisst Fläche < 0; sonst andersherum (die erste Kraft bleibt vorn)
    const ord = (fig.area < 0) === clockwise ? idx : [idx[0], ...idx.slice(1).reverse()];
    found.set(shape, { shape, keys: ord.map((i) => vecs[i].key), gap: fig.gap, minAngle: fig.minAngle, area: Math.abs(fig.area), convex });
  };
  // konvex: nach der Kraftrichtung sortiert
  const dirs = vecs.map((v) => Math.atan2(v.fz, v.fx));
  add(vecs.map((_, i) => i).sort((a, b) => dirs[a] - dirs[b]), true);

  // alle Reihenfolgen mit der ersten Kraft vorn; ein Zweig endet, sobald die neue Seite eine frühere schneidet oder
  // berührt oder auf der vorigen zurückläuft. Als Nächstes wird zuerst die Kraft mit der kleinsten Drehung gegen den
  // Uhrzeigersinn versucht: Der erste Weg ist die konvexe Figur, die folgenden weichen am Ende wenig davon ab. So
  // liefert auch eine Suche, die bei vielen Kräften nach budgetMs endet, offene Figuren.
  const t0 = clock();
  const eps = GAP_MIN * F;
  const order = [0];
  const used = vecs.map((_, i) => i === 0);
  const segs = [[0, 0, vecs[0].fx, vecs[0].fz]];
  const turnFrom = (a, b) => {
    const d = (dirs[b] - dirs[a]) % (2 * Math.PI);
    return d < 0 ? d + 2 * Math.PI : d;
  };
  let tries = 0;
  const walk = () => {
    const k = order.length;
    const [, , px, pz] = segs[k - 1];
    const last = k === n - 1;
    const prev = order[k - 1];
    const next = [];
    for (let i = 1; i < n; i++) if (!used[i]) next.push(i);
    next.sort((a, b) => turnFrom(prev, a) - turnFrom(prev, b));
    for (const i of next) {
      if (!complete) return;
      if (++tries % 256 === 0 && clock() - t0 > budgetMs) {
        complete = false;
        return;
      }
      const v = vecs[i];
      if (foldsBack(vecs[order[k - 1]], v, F) || (last && foldsBack(v, vecs[0], F))) continue;
      const s = [px, pz, px + v.fx, pz + v.fz];
      let free = true;
      for (let j = last ? 1 : 0; j < k - 1 && free; j++) if (segDist(s, segs[j]) <= eps) free = false;
      if (!free) continue;
      used[i] = true;
      order.push(i);
      segs.push(s);
      if (last) add(order.slice());
      else walk();
      used[i] = false;
      order.pop();
      segs.pop();
    }
  };
  walk();

  let currentKey = null;
  if (Array.isArray(current)) {
    const byKey = new Map(vecs.map((v) => [v.key, v]));
    const seq = current.map((key) => byKey.get(key)).filter(Boolean);
    if (seq.length === n) currentKey = outlineKey(seq, F);
  }
  const all = [...found.values()].sort(byOpenness);
  const variants = all.filter((v) => v.shape !== currentKey).slice(0, limit).map(({ shape, ...v }) => v);
  return { variants, count: all.length, complete, currentKey, currentBest: all.length > 0 && all[0].shape === currentKey };
}

// Startpunkt wie im Umlaufsinn: äussere Kräfte möglichst zuerst, sonst die erste ab „12 Uhr“
function usualStart(seq, clockwise) {
  const external = (it) => (it.kind === 'bar' ? 1 : 0);
  let best = null;
  for (let r = 0; r < seq.length; r++) {
    const rot = rotate(seq, r);
    const c1 = inversions(rot, external);
    const pos = mod360(rot[0].pos);
    const c3 = clockwise ? mod360(90 - pos) : mod360(pos - 90);
    if (!best || c1 < best.c1 || (c1 === best.c1 && c3 < best.c3 - 1e-9)) best = { rot, c1, c3 };
  }
  return best ? best.rot : seq;
}

// Kräfte des Knotens in einer vorgegebenen Reihenfolge (Schlüssel); null, wenn die Liste nicht genau diese Kräfte enthält
function ringInOrder(ring, keys) {
  if (keys.length !== ring.length || new Set(keys).size !== keys.length) return null;
  const byKey = new Map(ring.map((it) => [it.key, it]));
  const out = keys.map((key) => byKey.get(key));
  return out.every(Boolean) ? out : null;
}

// Andere Reihenfolgen für das Krafteck eines Knotens (Schlüssel für forcePolygon({ order })); Kräfte = 0 (Nullstäbe)
// stehen am Ende
export function polygonVariants(model, result, nodeId, options = {}) {
  const { clockwise = true, limit = VARIANT_LIMIT, budgetMs = VARIANT_BUDGET_MS, roman = false } = options;
  const base = forcePolygon(model, result, nodeId, { clockwise, roman });
  if (!base.ok) return base;
  const live = base.vectors.filter((v) => v.F > base.tolerance);
  const rest = base.vectors.filter((v) => !(v.F > base.tolerance)).map((v) => v.key);
  const byKey = new Map(base.vectors.map((v) => [v.key, v]));
  const found = orderVariants(live.map((v) => ({ key: v.key, fx: v.fx, fz: v.fz })), { clockwise, limit, budgetMs, current: live.map((v) => v.key) });
  const variants = found.variants.map((v) => ({ ...v, keys: usualStart(v.keys.map((key) => byKey.get(key)), clockwise).map((it) => it.key).concat(rest) }));
  return {
    ok: true, node: nodeId, label: base.label, forces: live.length,
    current: { keys: base.vectors.map((v) => v.key), crossing: base.crossing, best: found.currentBest },
    variants, count: found.count, complete: found.complete,
  };
}

// ---------------------------------------------------------------- Reihenfolge der Knoten (Cremonaplan, Knotenschritte)

// Wie im Skript: Lagerreaktionen sind bekannt; man beginnt an einem Knoten mit genau zwei unbekannten Stabkräften
// (nicht parallel) und geht weiter, solange ein Knoten höchstens zwei Unbekannte hat. Bei Gleichstand gilt die
// Reihenfolge der Knotenliste.
export function nodeSequence(model) {
  const nodes = nodeMap(model);
  const unknown = new Set(model.bars.map((b) => b.id));
  const dir = (bar, nodeId) => {
    const A = nodes.get(nodeId);
    const B = nodes.get(bar.a === nodeId ? bar.b : bar.a);
    const L = Math.hypot(B.x - A.x, B.z - A.z);
    return [(B.x - A.x) / L, (B.z - A.z) / L];
  };
  const steps = [];
  while (unknown.size) {
    let pick = null;
    for (const node of model.nodes) {
      const open = barsAtNode(model, node.id).filter((b) => unknown.has(b.id));
      if (!open.length || open.length > 2) continue;
      if (open.length === 2) {
        const [p, q] = [dir(open[0], node.id), dir(open[1], node.id)];
        if (Math.abs(p[0] * q[1] - p[1] * q[0]) < 1e-9) continue;
      }
      const rank = open.length === 2 ? 0 : 1;
      if (!pick || rank < pick.rank) pick = { node, open, rank };
      if (rank === 0) break;
    }
    if (!pick) break;
    const known = barsAtNode(model, pick.node.id).filter((b) => !unknown.has(b.id)).map((b) => b.id);
    steps.push({ node: pick.node.id, known, unknown: pick.open.map((b) => b.id) });
    for (const b of pick.open) unknown.delete(b.id);
  }
  const open = model.bars.filter((b) => unknown.has(b.id)).map((b) => b.id);
  return { steps, open, complete: open.length === 0 };
}

// ---------------------------------------------------------------- Cremonaplan

const fieldLetter = (i) => {
  let s = '';
  let n = i;
  do {
    s = String.fromCharCode(97 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
};

// Schwerpunkt eines Felds (Vieleck gegen den Uhrzeigersinn); liegt er ausserhalb, ein Punkt knapp innen
function faceAnchor(points) {
  let area = 0;
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, z1] = points[i];
    const [x2, z2] = points[(i + 1) % points.length];
    const c = x1 * z2 - x2 * z1;
    area += c;
    cx += (x1 + x2) * c;
    cz += (z1 + z2) * c;
  }
  const inside = (x, z) => {
    let hit = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const [xi, zi] = points[i];
      const [xj, zj] = points[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
    }
    return hit;
  };
  if (Math.abs(area) > 1e-15) {
    const c = [cx / (3 * area), cz / (3 * area)];
    if (inside(c[0], c[1])) return c;
  }
  // Ersatz: Mitte der längsten Kante, ein Stück nach innen (links der Kante bei Umlauf gegen den Uhrzeigersinn)
  let best = null;
  for (let i = 0; i < points.length; i++) {
    const [x1, z1] = points[i];
    const [x2, z2] = points[(i + 1) % points.length];
    const L = Math.hypot(x2 - x1, z2 - z1);
    if (!best || L > best.L) best = { L, x: (x1 + x2) / 2, z: (z1 + z2) / 2, nx: -(z2 - z1) / L, nz: (x2 - x1) / L };
  }
  if (!best) return [0, 0];
  for (const f of [0.2, 0.1, 0.05, 0.02]) {
    const p = [best.x + best.nx * best.L * f, best.z + best.nz * best.L * f];
    if (inside(p[0], p[1])) return p;
  }
  return [best.x, best.z];
}

export function cremonaPlan(model, result, options = {}) {
  const { clockwise = true, roman = false } = options;
  if (!solved(model, result)) return fail('cremonaNotSolved');
  const ctx = context(model, result);
  if (ctx.planarError) return { ok: false, error: ctx.planarError };
  if (ctx.components > 1) return fail('cremonaDisconnected', { count: ctx.components });
  if (!ctx.ext.length) return fail('cremonaNoForces');
  for (const f of ctx.ext) {
    if (f.outside) continue;
    const node = nodeLabel(model, f.node, { roman });
    return fail(f.boundary ? 'cremonaLoadInward' : 'cremonaInteriorLoad', { name: f.label, node, nodeId: f.node, ref: f.ref });
  }
  const emb = ctx.emb;
  const sigma = clockwise ? 1 : -1;
  const rings = new Map(model.nodes.map((n) => [n.id, nodeRing(model, result, n.id, ctx)]));
  const ringIndex = new Map(); // Halbkante → Index im Ring ihres Anfangsknotens
  for (const ring of rings.values()) ring.forEach((it, k) => { if (it.kind === 'bar') ringIndex.set(it.h, k); });

  // Aussenfeld im Uhrzeigersinn um das Fachwerk ablaufen; zwischen zwei Halbkanten liegen am Knoten die äusseren
  // Kräfte des durchlaufenen Winkelbereichs. Jede äussere Kraft teilt das Aussenfeld.
  const cycle = emb.faces[emb.outer];
  const events = [];
  for (let i = 0; i < cycle.length; i++) {
    const h = cycle[i];
    events.push({ h });
    const hn = cycle[(i + 1) % cycle.length];
    const ring = rings.get(emb.he[h].head);
    const n = ring.length;
    const iu = ringIndex.get(h ^ 1);
    const iw = ringIndex.get(hn);
    let steps = (iu - iw + n) % n;
    if (steps === 0) steps = n;
    for (let s = 1; s < steps; s++) {
      const it = ring[(iu - s + n) % n];
      if (it.kind !== 'bar') events.push({ force: it, node: emb.he[h].head });
    }
  }
  const stubs = events.filter((e) => e.force);
  if (stubs.length !== ctx.ext.length) return fail('cremonaCheck', { residual: NaN });
  const m = stubs.length;

  // Felder: innen je Fläche, aussen je Abschnitt zwischen zwei äusseren Kräften
  const fieldOf = new Int32Array(emb.he.length).fill(-1);
  const fields = [];
  // Die Abschnitte des Aussenfelds sind die Felder 0 … m − 1, gezählt ab der ersten äusseren Kraft im Ablauf
  const s0 = events.findIndex((e) => e.force);
  for (let k = 0; k < m; k++) fields.push({ kind: 'outer', hs: [] });
  let f = 0;
  for (let k = 1; k <= events.length; k++) {
    const e = events[(s0 + k) % events.length];
    if (e.force) {
      e.before = f;
      e.after = (f + 1) % m;
      f = (f + 1) % m;
    } else {
      fields[f].hs.push(e.h);
      fieldOf[e.h] = f;
    }
  }
  emb.faces.forEach((cyc, fi) => {
    if (fi === emb.outer) return;
    const pts = cyc.map((h) => {
      const n = ctx.nodes.get(emb.he[h].tail);
      return [n.x, n.z];
    });
    const index = fields.length;
    fields.push({ kind: 'inner', hs: cyc, anchor: faceAnchor(pts) });
    for (const h of cyc) fieldOf[h] = index;
  });

  // Bezeichnung: aussen a, b, c … in Umlaufrichtung ab dem Lager A (sonst ab der ersten Last), innen 1, 2, 3 …
  // von links nach rechts (bei gleichem x von oben nach unten)
  const letters = supportLetters(model);
  const startStub = (() => {
    const byLetter = stubs.filter((e) => e.force.kind === 'reaction')
      .sort((p, q) => letters[p.force.id].localeCompare(letters[q.force.id], 'en', { numeric: true }) || events.indexOf(p) - events.indexOf(q));
    if (byLetter.length) {
      const first = letters[byLetter[0].force.id];
      // erste Komponente dieses Lagers im Umlaufsinn
      const own = stubs.filter((e) => e.force.kind === 'reaction' && letters[e.force.id] === first);
      return clockwise ? own[0] : own[own.length - 1];
    }
    return stubs.slice().sort((p, q) => p.force.rank - q.force.rank)[0];
  })();
  const walk = clockwise ? stubs : stubs.slice().reverse();
  const i0 = walk.indexOf(startStub);
  const umlauf = rotate(walk, i0);
  const loadLine = [];
  umlauf.forEach((e) => {
    const from = clockwise ? e.before : e.after;
    const to = clockwise ? e.after : e.before;
    loadLine.push({ e, from, to });
  });
  loadLine.forEach((seg, i) => { fields[seg.from].label = fieldLetter(i); });
  const inner = fields.filter((fl) => fl.kind === 'inner');
  const size = modelSize(model);
  inner.sort((p, q) => {
    const dx = p.anchor[0] - q.anchor[0];
    if (Math.abs(dx) > 1e-6 * size) return dx;
    return q.anchor[1] - p.anchor[1];
  });
  inner.forEach((fl, i) => { fl.label = String(i + 1); });

  // Bedingungen: p(rechts) − p(links) = σ·Kraft auf den Anfangsknoten (Stab) bzw. p(nach) − p(vor) = σ·F (äussere Kraft)
  const edges = Array.from({ length: fields.length }, () => []);
  const constraints = [];
  model.bars.forEach((bar, i) => {
    const h = 2 * i;
    const N = Math.abs(result.N[i]) <= ctx.tiny ? 0 : result.N[i];
    const v = [sigma * N * emb.he[h].ux, sigma * N * emb.he[h].uz];
    constraints.push({ a: fieldOf[h], b: fieldOf[h ^ 1], v });
  });
  for (const e of stubs) constraints.push({ a: e.before, b: e.after, v: [sigma * e.force.fx, sigma * e.force.fz] });
  for (const c of constraints) {
    edges[c.a].push({ to: c.b, v: c.v });
    edges[c.b].push({ to: c.a, v: [-c.v[0], -c.v[1]] });
  }
  const P = fields.map(() => null);
  const startField = loadLine[0].from;
  P[startField] = [0, 0];
  const queue = [startField];
  while (queue.length) {
    const a = queue.shift();
    for (const { to, v } of edges[a]) {
      if (P[to]) continue;
      P[to] = [P[a][0] + v[0], P[a][1] + v[1]];
      queue.push(to);
    }
  }
  if (P.some((p) => !p)) return fail('cremonaCheck', { residual: NaN });

  // Schlusskontrolle: jede Bedingung erfüllt, Strecke = |N| und parallel zum Stab, Lastlinie geschlossen
  let residual = 0;
  for (const c of constraints) {
    residual = Math.max(residual, Math.hypot(P[c.b][0] - P[c.a][0] - c.v[0], P[c.b][1] - P[c.a][1] - c.v[1]));
  }
  const tolerance = CLOSE * Math.max(ctx.scale, 1e-300);
  const fieldLabel = (i) => fields[i].label;
  const bars = model.bars.map((bar, i) => {
    const N = Math.abs(result.N[i]) <= ctx.tiny ? 0 : result.N[i];
    const h = 2 * i;
    const p = P[fieldOf[h]];
    const q = P[fieldOf[h ^ 1]];
    return {
      kind: 'bar', id: bar.id, index: i, ref: `A:${bar.id}`, key: `A:${bar.id}`, label: barLabel(model, bar.id), N, F: Math.abs(N),
      state: N > 0 ? 'tension' : N < 0 ? 'compression' : 'zero',
      fields: [fieldLabel(fieldOf[h]), fieldLabel(fieldOf[h ^ 1])], p, q, a: bar.a, b: bar.b,
    };
  });
  let lengthError = 0;
  let angleError = 0;
  bars.forEach((b, i) => {
    const dx = b.q[0] - b.p[0];
    const dz = b.q[1] - b.p[1];
    lengthError = Math.max(lengthError, Math.abs(Math.hypot(dx, dz) - b.F));
    angleError = Math.max(angleError, Math.abs(dx * emb.he[2 * i].uz - dz * emb.he[2 * i].ux));
  });
  const line = loadLine.map(({ e, from, to }) => {
    const fr = e.force;
    return {
      kind: fr.kind, id: fr.id, comp: fr.comp, key: fr.key, ref: fr.ref, label: fr.label, node: e.node,
      fx: fr.fx, fz: fr.fz, F: fr.F, from: fieldLabel(from), to: fieldLabel(to), p: P[from], q: P[to],
    };
  });
  let sx = 0;
  let sz = 0;
  for (const s of line) {
    sx += s.fx;
    sz += s.fz;
  }
  const lineClosure = Math.hypot(sx, sz);
  const check = {
    residual, lengthError, angleError, lineClosure, tolerance,
    ok: residual <= tolerance && lengthError <= tolerance && angleError <= tolerance && lineClosure <= tolerance,
  };
  if (!check.ok) return fail('cremonaCheck', { residual: Math.max(residual, lengthError, angleError, lineClosure) });

  // Krafteck je Knoten im Plan: Felder rund um den Knoten im Umlaufsinn (gleicher Start wie forcePolygon)
  const stubOf = new Map(stubs.map((e) => [e.force.key, e]));
  const nodes = [];
  for (const node of model.nodes) {
    const ring = rings.get(node.id);
    if (!ring.some((it) => it.F > ctx.tiny)) continue;
    // Gleiche Folge wie forcePolygon, solange die äusseren Kräfte im Umlauf zusammenhängen; sonst zyklisch
    const full = orderAround(ring, { clockwise, start: null, unknownKeys: null });
    const cyclic = full.cyclic;
    const order = cyclic ? full.order : orderAround(ring, { clockwise, start: null, unknownKeys: null, regroup: false }).order;
    const items = order.map((it) => {
      let from;
      let to;
      if (it.kind === 'bar') {
        from = fieldOf[it.h];
        to = fieldOf[it.h ^ 1];
      } else {
        const e = stubOf.get(it.key);
        from = e.before;
        to = e.after;
      }
      if (!clockwise) [from, to] = [to, from];
      return { key: it.key, ref: it.ref, from: fieldLabel(from), to: fieldLabel(to) };
    });
    nodes.push({ node: node.id, label: nodeLabel(model, node.id, { roman }), items, fields: items.map((it) => it.from), samePolygon: cyclic });
  }

  // Lage der Feldbezeichnungen im Lageplan (Modellkoordinaten): innen Schwerpunkt, aussen Punkt mit Richtung nach aussen
  const fieldsOut = fields.map((fl, i) => {
    const out = { label: fl.label, kind: fl.kind, x: P[i][0], z: P[i][1], anchor: null };
    if (fl.kind === 'inner') {
      out.anchor = { x: fl.anchor[0], z: fl.anchor[1], dx: 0, dz: 0 };
    } else if (fl.hs.length) {
      const h = emb.he[fl.hs[Math.floor((fl.hs.length - 1) / 2)]];
      const A = ctx.nodes.get(h.tail);
      const B = ctx.nodes.get(h.head);
      out.anchor = { x: (A.x + B.x) / 2, z: (A.z + B.z) / 2, dx: -h.uz, dz: h.ux };
    } else {
      // zwischen zwei Kräften am selben Knoten: Winkelhalbierende (im Uhrzeigersinn von der ersten zur zweiten)
      const before = stubs.find((e) => e.after === i);
      const after = stubs.find((e) => e.before === i);
      const t1 = before.force.pos;
      const t2 = after.force.pos;
      const mid = (t1 - mod360(t1 - t2) / 2) * (Math.PI / 180);
      const n = ctx.nodes.get(before.node);
      out.anchor = { x: n.x, z: n.z, dx: Math.cos(mid), dz: Math.sin(mid) };
    }
    return out;
  });
  const order = (p, q) => (p.kind === q.kind ? (p.kind === 'outer' ? p.label.length - q.label.length || p.label.localeCompare(q.label) : Number(p.label) - Number(q.label)) : p.kind === 'outer' ? -1 : 1);
  fieldsOut.sort(order);

  const geometry = {
    nodes: model.nodes.map((n) => ({ id: n.id, x: n.x, z: n.z, label: nodeLabel(model, n.id, { roman }) })),
    bars: bars.map((b) => ({ kind: 'bar', id: b.id, index: b.index, a: b.a, b: b.b, label: b.label, state: b.state, N: b.N, F: b.F })),
    externals: ctx.ext.map((fr) => ({
      kind: fr.kind, id: fr.id, comp: fr.comp, key: fr.key, ref: fr.ref, label: fr.label, node: fr.node,
      fx: fr.fx, fz: fr.fz, F: fr.F, pos: fr.pos, side: fr.side,
    })),
  };
  const seq = nodeSequence(model);
  return {
    ok: true, clockwise, fields: fieldsOut, bars, loadLine: line, nodes, steps: seq.steps, stepsComplete: seq.complete,
    check, geometry, scale: ctx.scale,
  };
}
