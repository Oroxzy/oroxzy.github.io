// Gegenrechnung zum Rechenkern: Zufallsmodelle (wie „Beispiel erzeugen“ der Desktop-App, dazu Einspannungen mit
// Innenlagern) werden unabhängig mit dem Weggrössenverfahren (Balkenelemente, konsistente Knotenlasten) gerechnet.
// Bei Balken nach Bernoulli sind dessen Knotenwerte exakt, Lagerkräfte, Momente und Durchbiegungen müssen also
// mit dem Übertragungsverfahren übereinstimmen.
import { runAnalysis, EPSILON } from './beam-core.js';

// Reproduzierbarer Zufall (Mulberry32)
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const roundTo = (value, step) => Math.round(value / step) * step;

export function randomModel(seed) {
  const rnd = random(seed);
  const range = (a, b) => a + (b - a) * rnd();
  const int = (a, b) => Math.floor(range(a, b + 1 - 1e-12));
  const length = roundTo(range(4, 16), 0.05);
  const model = { length, E: 210000 * 1000, I: range(0.000002, 0.00016), A: range(0.0015, 0.018), supports: [], loads: [] };
  const add = (kind, position) => model.supports.push({ kind, position: roundTo(position, 0.05) });
  const pattern = int(0, 5);
  if (pattern === 0) {
    add('hinge', 0);
    add('roller', length);
  } else if (pattern === 1) {
    add('hinge', range(0, length * 0.22));
    add('roller', range(length * 0.72, length));
  } else if (pattern === 2) {
    add('fixed', rnd() < 0.5 ? 0 : length);
  } else if (pattern === 3) {
    add('hinge', 0);
    add('roller', length);
    const count = int(1, 2);
    for (let i = 1; i <= count; i++) add('roller', length * Math.min(0.85, Math.max(0.15, i / (count + 1) + range(-0.08, 0.08))));
  } else if (pattern === 4) {
    // Einspannung links oder beidseitig mit Innenlagern
    add('fixed', 0);
    if (rnd() < 0.5) add('fixed', length);
    else add('roller', range(length * 0.75, length));
    const count = int(0, 3);
    for (let i = 1; i <= count; i++) add('roller', length * (i / (count + 1)) * 0.7 + length * 0.05);
  } else {
    // Kragarme auf beiden Seiten
    add('hinge', range(length * 0.1, length * 0.3));
    add('roller', range(length * 0.6, length * 0.9));
    if (rnd() < 0.5) add('roller', length * 0.45);
  }
  // doppelte Lager entfernen
  model.supports = model.supports.filter((s, i) => !model.supports.slice(0, i).some((o) => Math.abs(o.position - s.position) < 0.01));

  const loadCount = int(1, 5);
  for (let i = 0; i < loadCount; i++) {
    if (rnd() < 0.5) {
      // manchmal genau auf einem Lager
      const onSupport = rnd() < 0.15 ? model.supports[int(0, model.supports.length - 1)].position : null;
      const value = roundTo(range(2, 45), 0.25) * (rnd() < 0.1 ? -1 : 1);
      model.loads.push({ kind: 'point', position: onSupport ?? roundTo(range(0, length), 0.05), value, valueEnd: value, length: 0 });
    } else {
      const l = Math.min(length, Math.max(0.1, roundTo(range(length * 0.08, length * 0.48), 0.05)));
      const position = roundTo(range(0, length - l), 0.05);
      let q0 = roundTo(range(1, 18), 0.25);
      let q1 = rnd() < 2 / 3 ? roundTo(q0 * range(0.35, 1.8), 0.25) : q0;
      if (rnd() < 0.1) {
        q0 = -q0;
        q1 = -q1;
      }
      model.loads.push({ kind: 'distributed', position, value: q0, valueEnd: q1, length: Math.min(l, length - position) });
    }
  }
  if (rnd() < 0.2) {
    const g = roundTo(range(0.15, 1.2), 0.05);
    model.loads.push({ kind: 'distributed', position: 0, value: g, valueEnd: g, length, isSelfWeight: true });
  }
  return model;
}

// Weggrössenverfahren: v nach oben, θ gegen den Uhrzeigersinn positiv; Lasten im Modell nach unten positiv.
export function stiffnessSolve(model) {
  const L = model.length;
  const EI = model.E * model.I;
  const raw = [0, L, ...model.supports.map((s) => s.position)];
  for (const load of model.loads) {
    raw.push(load.position);
    if (load.kind === 'distributed') raw.push(load.position + load.length);
  }
  raw.sort((a, b) => a - b);
  const nodes = [];
  for (const x of raw) if (!nodes.length || x - nodes[nodes.length - 1] > 1e-9) nodes.push(x);
  const n = nodes.length * 2;
  const K = Array.from({ length: n }, () => new Array(n).fill(0));
  const F = new Array(n).fill(0);
  const nodeAt = (x) => nodes.findIndex((p) => Math.abs(p - x) <= 1e-9);
  const qAt = (x) => {
    let q = 0;
    for (const load of model.loads) {
      if (load.kind !== 'distributed') continue;
      if (x >= load.position - 1e-12 && x <= load.position + load.length + 1e-12) q += load.value + ((load.valueEnd - load.value) * (x - load.position)) / load.length;
    }
    return q;
  };
  for (let e = 0; e < nodes.length - 1; e++) {
    const a = nodes[e];
    const b = nodes[e + 1];
    const l = b - a;
    const c = EI / l ** 3;
    const k = [
      [12, 6 * l, -12, 6 * l],
      [6 * l, 4 * l * l, -6 * l, 2 * l * l],
      [-12, -6 * l, 12, -6 * l],
      [6 * l, 2 * l * l, -6 * l, 4 * l * l],
    ];
    const dofs = [2 * e, 2 * e + 1, 2 * e + 2, 2 * e + 3];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) K[dofs[i]][dofs[j]] += c * k[i][j];
    // Streckenlast im Element linear (Kanten sind Knoten): knapp innerhalb auswerten, damit Sprünge nicht stören
    const inset = Math.min(1e-10, l / 4);
    const qa = -qAt(a + inset);
    const qb = -qAt(b - inset);
    const fe = [
      qa * (7 * l) / 20 + qb * (3 * l) / 20,
      qa * (l * l) / 20 + qb * (l * l) / 30,
      qa * (3 * l) / 20 + qb * (7 * l) / 20,
      -qa * (l * l) / 30 - qb * (l * l) / 20,
    ];
    for (let i = 0; i < 4; i++) F[dofs[i]] += fe[i];
  }
  for (const load of model.loads) if (load.kind !== 'distributed') F[2 * nodeAt(load.position)] -= load.value;
  const fixed = new Set();
  for (const s of model.supports) {
    const i = nodeAt(s.position);
    fixed.add(2 * i);
    if (s.kind === 'fixed') fixed.add(2 * i + 1);
  }
  const free = [...Array(n).keys()].filter((i) => !fixed.has(i));
  const Kff = free.map((i) => free.map((j) => K[i][j]));
  const Ff = free.map((i) => F[i]);
  const uf = gauss(Kff, Ff);
  const u = new Array(n).fill(0);
  free.forEach((i, k) => { u[i] = uf[k]; });
  const reaction = (dof) => K[dof].reduce((s, kij, j) => s + kij * u[j], 0) - F[dof];
  const supports = model.supports.map((s) => {
    const i = nodeAt(s.position);
    return { position: s.position, R: reaction(2 * i), C: s.kind === 'fixed' ? reaction(2 * i + 1) : 0 };
  });
  return { nodes, w: nodes.map((_, i) => -u[2 * i]), supports };
}

function gauss(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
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

// M(x) aus dem Gleichgewicht am linken Teil (Feldmoment positiv) mit den Lagerkräften der Gegenrechnung
function momentFromLeft(model, supports, x) {
  let m = 0;
  for (const s of supports) {
    if (s.position < x - 1e-12) m += s.R * (x - s.position);
    if (s.C && s.position < x - 1e-12) m -= s.C; // Einspannmoment links (gegen den Uhrzeigersinn positiv)
  }
  for (const load of model.loads) {
    if (load.kind !== 'distributed') {
      if (load.position < x - 1e-12) m -= load.value * (x - load.position);
      continue;
    }
    const a = load.position;
    const b = Math.min(load.position + load.length, x);
    if (b <= a) continue;
    // ∫ q(s)(x − s) ds mit q linear
    const k = (load.valueEnd - load.value) / load.length;
    const qa = load.value;
    const len = b - a;
    const d = x - a;
    m -= qa * (d * len - (len * len) / 2) + k * ((d * len * len) / 2 - (len * len * len) / 3);
  }
  return m;
}

export function crossCheck(count = 60, seed0 = 1) {
  const checks = [];
  let compared = 0;
  for (let seed = seed0; seed < seed0 + count; seed++) {
    const model = randomModel(seed);
    const result = runAnalysis(model);
    if (!result) {
      checks.push({ ok: false, text: `Modell ${seed}: nicht berechenbar (${model.supports.map((s) => `${s.kind}@${s.position}`).join(', ')})` });
      continue;
    }
    compared++;
    const ref = stiffnessSolve(model);
    const scale = Math.max(1, ...model.loads.map((l) => Math.abs(l.value) * Math.max(1, l.length || 0)));
    const wScale = Math.max(1e-6, ...ref.w.map(Math.abs));
    let worstR = 0;
    let worstM = 0;
    let worstW = 0;
    for (const s of ref.supports) {
      worstR = Math.max(worstR, Math.abs(result.supportReactions.get(s.position) - s.R) / scale);
    }
    for (const x of ref.nodes) {
      for (const probe of [x - 1e-4, x + 1e-4]) {
        if (probe < 0 || probe > model.length) continue;
        worstM = Math.max(worstM, Math.abs(result.momentAt(probe) - momentFromLeft(model, ref.supports, probe)) / (scale * model.length));
      }
    }
    ref.nodes.forEach((x, i) => { worstW = Math.max(worstW, Math.abs(result.deflectionAt(x) - ref.w[i]) / wScale); });
    const ok = worstR < 1e-7 && worstM < 1e-6 && worstW < 1e-6;
    checks.push({ ok, text: `Modell ${seed} (${model.supports.length} Lager, ${model.loads.length} Lasten): Lagerkräfte ${worstR.toExponential(1)}, M ${worstM.toExponential(1)}, w ${worstW.toExponential(1)} (relativ)` });
  }
  checks.push({ ok: compared >= count * 0.95, text: `${compared} von ${count} Zufallsmodellen verglichen` });
  return checks;
}

export { EPSILON };
