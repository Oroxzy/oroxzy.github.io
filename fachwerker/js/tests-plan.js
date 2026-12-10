// Tests: Lösungsweg-Planer (truss-plan.js) gegen den Kern (truss-core.js) und gegen den Desktop-Ablauf.
// Referenz für die Reihenfolge: docs/web/desktop-kern.md Anhang A.2 und ein unabhängiger Nachbau des Desktop-Ablaufs
// (docs/web/analyse/desktopsim.js, hier als desktopSim auf das Web-Modell übertragen). Zufallsfachwerke aus
// tests-core.js (randomTruss) und dem Generator aus docs/web/analyse/gen.js (hier als genTruss).
import { solveTruss } from './truss-core.js';
import { planSolution, nodeStep } from './truss-plan.js';
import { EXAMPLES } from './examples.js';
import { makeModel, randomTruss, rng } from './tests-core.js';
import { nodeSequence } from './cremona.js';
import { loadComponents, emptyModel, normAngle } from './model.js';
import { MESSAGES, messageText } from './messages.js';
import { setLanguage, lang } from './i18n.js';

const close = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));

// Ablauf eines Plans in der Notation von Anhang A.2: „K0:2(S0,S1)“, „K3:1(S5)“, „K2:F“ (Festlager direkt)
export function planOrder(plan) {
  return plan.steps.map((s) => (s.kind === 'fixed' ? `K${s.node}:F` : `K${s.node}:${s.kind === 'two' ? 2 : 1}(${s.unknown.map((u) => `S${u.bar}`).join(',')})`)).join(' ');
}
export function planZero(plan) {
  return plan.zeroBars.hits.map((h) => `R${h.rule} K${h.node}:${h.bars.map((b) => `S${b}`).join(',')}`).join('; ');
}

// ---------------------------------------------------------------- Nachbau des Desktop-Ablaufs (Orakel)

// Übertragung von docs/web/analyse/desktopsim.js auf das Web-Modell (z oben): eigene Winkel, Desktop-Toleranzen
// (0,001 kN absolut), keine Funktionen aus truss-plan.js. Liefert { zero, order, open }.
export function desktopSim(model, nullstab = true) {
  const K = model.nodes;
  const S = model.bars;
  const F = model.loads;
  const L = model.supports;
  const kn = new Map(K.map((k) => [k.id, k]));
  const st = new Map(S.map((s) => [s.id, { id: s.id, a: s.a, b: s.b, known: false, val: 0, nullstab: false }]));
  const stAt = (id) => S.filter((s) => s.a === id || s.b === id).map((s) => st.get(s.id));
  const fAt = (id) => F.filter((f) => f.node === id);
  const lagerAt = (id) => L.find((l) => l.node === id);
  const isFest = (l) => l.kind === 'fest';
  const isWand = (l) => l.kind === 'los' && (l.side === 'links' || l.side === 'rechts');
  const other = (s, id) => (s.a === id ? s.b : s.a);
  const nw = (w) => {
    let v = w - Math.floor(w / 360) * 360;
    if (v < 0) v += 360;
    return v;
  };
  const ang = (s, id) => {
    const a = kn.get(id);
    const o = kn.get(other(s, id));
    let w = (Math.atan2(o.z - a.z, o.x - a.x) * 180) / Math.PI;
    if (w < 0) w += 360;
    return w;
  };
  const wdiff = (a, b) => {
    let d = Math.abs(nw(a) - nw(b));
    if (d > 180) d = 360 - d;
    return d;
  };
  const koll = (a, b) => {
    const d = wdiff(a, b);
    return d <= 0.01 || Math.abs(d - 180) <= 0.01;
  };
  const cs = (w) => {
    const r = (w * Math.PI) / 180;
    let c = Math.cos(r);
    let s = Math.sin(r);
    if (Math.abs(c) < 1e-14) c = 0;
    if (Math.abs(s) < 1e-14) s = 0;
    return [c, s];
  };
  const fxfz = (f) => {
    const c = loadComponents(f);
    return [c.fx, c.fz];
  };
  const zero = [];
  const reihen = [];
  const reak = new Map();
  if (nullstab) {
    for (const k of K) {
      const id = k.id;
      if (lagerAt(id)) continue;
      const ms = stAt(id);
      const fs = fAt(id);
      if (fs.length === 0 && ms.length === 2 && !koll(ang(ms[0], id), ang(ms[1], id))) {
        ms.forEach((s) => Object.assign(s, { nullstab: true, known: true, val: 0 }));
        zero.push(`R1 K${id}:S${ms[0].id},S${ms[1].id}`);
      }
      if (fs.length === 1 && ms.length === 2 && !koll(ang(ms[0], id), ang(ms[1], id))) {
        const fw = nw(fs[0].angle);
        let n = null;
        if (koll(fw, ang(ms[0], id))) n = ms[1];
        else if (koll(fw, ang(ms[1], id))) n = ms[0];
        if (n) {
          Object.assign(n, { nullstab: true, known: true, val: 0 });
          zero.push(`R2 K${id}:S${n.id}`);
        }
      }
      if (fs.length === 0 && ms.length === 3) {
        const w = ms.map((s) => ang(s, id));
        let n = null;
        if (koll(w[0], w[1])) n = ms[2];
        else if (koll(w[1], w[2])) n = ms[0];
        else if (koll(w[0], w[2])) n = ms[1];
        if (n) {
          Object.assign(n, { nullstab: true, known: true, val: 0 });
          zero.push(`R3 K${id}:S${n.id}`);
        }
      }
    }
  }
  let sfx = 0;
  let sfz = 0;
  F.forEach((f) => {
    const [a, b] = fxfz(f);
    sfx += a;
    sfz += b;
  });
  const fest = L.filter(isFest);
  const los = L.filter((l) => !isFest(l));
  if (fest.length === 1 && los.length === 1) {
    const d = kn.get(fest[0].node);
    const z = kn.get(los[0].node);
    const inv = isWand(los[0]);
    let M = 0;
    F.forEach((f) => {
      const n = kn.get(f.node);
      const [fx, fz] = fxfz(f);
      M += fz * (d.x - n.x) + fx * (n.z - d.z);
    });
    const diff = inv ? d.z - z.z : z.x - d.x;
    let r2x = 0;
    let r2z = 0;
    if (inv) r2x = M / diff;
    else r2z = M / diff;
    reak.set(los[0].node, { rx: r2x, rz: r2z });
    reak.set(fest[0].node, { rx: -(r2x + sfx), rz: -(r2z + sfz) });
  }
  const hatReak = (id) => {
    const r = reak.get(id);
    return !!r && (Math.abs(r.rx) > 0.001 || Math.abs(r.rz) > 0.001);
  };
  const festBraucht = (id) => {
    const l = lagerAt(id);
    return !!l && isFest(l) && !hatReak(id);
  };
  const sums = (id) => {
    let x = 0;
    let z = 0;
    fAt(id).forEach((f) => {
      const [a, b] = fxfz(f);
      x += a;
      z += b;
    });
    stAt(id).forEach((s) => {
      if (s.nullstab || !s.known) return;
      const [c, sn] = cs(ang(s, id));
      x += s.val * c;
      z += s.val * sn;
    });
    const r = reak.get(id);
    if (r) {
      x += r.rx;
      z += r.rz;
    }
    return [x, z];
  };
  const unk = (id) => stAt(id).filter((s) => !s.nullstab && !s.known);
  const berechnet = new Set();
  const fixedDone = new Set();
  const berechneKnoten = (id, pruefe) => {
    if (pruefe && festBraucht(id)) return false;
    const u = unk(id);
    if (u.length > 2) return false;
    const [sx, sz] = sums(id);
    if (u.length === 0) {
      if (festBraucht(id)) {
        const nx = Math.abs(sx) < 0.001 ? 0 : sx;
        const nz = Math.abs(sz) < 0.001 ? 0 : sz;
        reak.set(id, { rx: -nx, rz: -nz });
        if (!fixedDone.has(id)) reihen.push(`K${id}:F`);
        fixedDone.add(id);
        return true;
      }
      return false;
    }
    if (u.length === 1) {
      const [c, s] = cs(ang(u[0], id));
      const v = -(sx * c + sz * s);
      if (Math.abs(sx + v * c) > Math.max(0.001, (Math.abs(sx) + Math.abs(v * c)) * 1.5e-14) || Math.abs(sz + v * s) > Math.max(0.001, (Math.abs(sz) + Math.abs(v * s)) * 1.5e-14)) return false;
      Object.assign(u[0], { known: true, val: v });
      berechnet.add(u[0].id);
      reihen.push(`K${id}:1(S${u[0].id})`);
      return true;
    }
    const [a0, a2] = cs(ang(u[0], id));
    const [a1, a3] = cs(ang(u[1], id));
    const det = a0 * a3 - a1 * a2;
    if (Math.abs(det) <= 1e-6) return false;
    const b0 = -sx;
    const b1 = -sz;
    Object.assign(u[0], { known: true, val: (b0 * a3 - a1 * b1) / det });
    Object.assign(u[1], { known: true, val: (a0 * b1 - b0 * a2) / det });
    berechnet.add(u[0].id);
    berechnet.add(u[1].id);
    reihen.push(`K${id}:2(S${u[0].id},S${u[1].id})`);
    return true;
  };
  const aktiv = (id) => fAt(id).length > 0 || (lagerAt(id) && hatReak(id)) || stAt(id).some((s) => berechnet.has(s.id));
  const unbelZwei = (id) => {
    const u = unk(id);
    if (u.length !== 2 || lagerAt(id) || fAt(id).length > 0) return false;
    return Math.abs(Math.sin(((ang(u[0], id) - ang(u[1], id)) * Math.PI) / 180)) > 1e-6;
  };
  const offen = () => [...st.values()].filter((s) => !s.nullstab && !s.known).length;
  const maxIt = Math.max(10, 2 * S.length);
  let it = 0;
  while (offen() > 0 && it < maxIt) {
    it++;
    const l2 = [];
    const l1 = [];
    for (const k of K) {
      if (!aktiv(k.id) && !unbelZwei(k.id)) continue;
      const n = unk(k.id).length;
      if (n === 2) l2.push(k.id);
      else if (n === 1) l1.push(k.id);
    }
    let ch = false;
    for (const id of l2) if (berechneKnoten(id, true)) ch = true;
    for (const id of l1) if (berechneKnoten(id, true)) ch = true;
    if (!ch && offen() > 0) break;
    if (offen() === 0) for (const k of K) if (festBraucht(k.id)) berechneKnoten(k.id, false);
  }
  if (offen() === 0) for (const k of K) if (festBraucht(k.id)) berechneKnoten(k.id, false);
  return { zero: zero.join('; '), order: reihen.join(' '), open: offen() };
}

// ---------------------------------------------------------------- Zufallsgenerator (gen.js, MINSTD)

// Fachwerk zum Startwert seed: Streben zwischen zwei Gurten, Fest- und Loslager an den Enden, jedes zweite gedreht als
// Wandfachwerk (rot), 1–4 Lasten in festen Winkeln. Gerechnet wie gen.js in Pixeln (40 px = 1 Rasterfeld, z nach unten);
// daraus das Web-Modell in m (linker Knoten bei x = 0, unterster bei z = 0, z nach oben, Lastwinkel = Wirkrichtung).
export function genTruss(seed) {
  const M = 2147483647;
  const norm = (s) => {
    const h = 2147483646;
    if (s >= 1 && s <= h) return s;
    let w = s % h;
    if (w < 0) w += h;
    if (w === 0) w = 1;
    return w;
  };
  const st = { z: norm(seed) };
  const next = () => {
    st.z *= 48271;
    st.z -= Math.floor(st.z / M) * M;
    if (st.z < 1) st.z = 1;
    return st.z / M;
  };
  const zi = (mi, ma) => (ma <= mi ? mi : Math.min(ma, mi + Math.floor(next() * (ma - mi + 1))));
  const nw = (w) => {
    let v = w - Math.floor(w / 360) * 360;
    if (v < 0) v += 360;
    return v;
  };
  const p = { knoten: [], staebe: [], kraefte: [] };
  const rasterCm = zi(0, 1) === 0 ? 50 : 100;
  const rot = zi(0, 1) === 1;
  const stufe = zi(1, 5);
  const n = 2 * stufe + 1;
  const ab = 60 + 10 * zi(0, 10);
  const h = 70 + 10 * zi(0, 12);
  const vers = zi(0, 2) === 0;
  let vs = 0;
  let ve = 0;
  if (vers) {
    vs = 10 * zi(-3, 3);
    ve = 10 * zi(-3, 3);
    if (vs === 0) vs = 10;
    if (ve === 0) ve = -10;
    if (ve === vs) ve = -vs;
  }
  for (let i = 0; i < n; i++) {
    const l = 120 + i * ab;
    let q = i % 2 === 0 ? 360 : 360 - h;
    if (i === 0) q += vs;
    else if (i === n - 1) q += ve;
    p.knoten.push({ id: i, x: rot ? q : l, z: rot ? l : q, name: `K${i + 1}` });
  }
  let sid = 0;
  p.staebe.push({ id: sid, startKnotenID: 0, endKnotenID: 1, name: `S${sid + 1}` });
  sid++;
  for (let i = 2; i < n; i++) {
    p.staebe.push({ id: sid, startKnotenID: i - 1, endKnotenID: i, name: `S${sid + 1}` });
    sid++;
    p.staebe.push({ id: sid, startKnotenID: i - 2, endKnotenID: i, name: `S${sid + 1}` });
    sid++;
  }
  zi(0, 1); // Drehpunkt in gen.js – hier ohne Bedeutung, gezogen nur für dieselbe Zahlenfolge
  const maxF = Math.min(4, n - 2);
  const cnt = zi(1, maxF);
  const used = new Set();
  const W = [30, 45, 90, 135, 210, 225, 270, 315];
  for (let k = 0; k < cnt; k++) {
    let kid;
    let v = 0;
    do {
      kid = zi(1, n - 2);
      v++;
    } while (!(!used.has(kid) || v > n * 2));
    if (used.has(kid)) {
      for (let c = 1; c <= n - 2; c++) {
        if (!used.has(c)) {
          kid = c;
          break;
        }
      }
    }
    used.add(kid);
    const b = 5 + 2.5 * zi(0, 22);
    let w = W[zi(0, 7)];
    if (rot) w = nw(w + 90);
    p.kraefte.push({ id: k, knotenID: kid, betrag: b, winkelGrad: w, name: `F${k + 1}` });
  }
  // Pixel → m wie beim Öffnen: linker Knoten bei x = 0, unterster bei z = 0 (auf 1e-12 gerundet)
  const metre = rasterCm / 100 / 40;
  const minX = Math.min(...p.knoten.map((k) => k.x));
  const maxZ = Math.max(...p.knoten.map((k) => k.z));
  const round = (v) => {
    const r = Math.round(v * 1e12) / 1e12;
    return Object.is(r, -0) ? 0 : r;
  };
  const model = emptyModel();
  model.title = `Zufall ${seed}`;
  for (const k of p.knoten) model.nodes.push({ id: k.id, x: round((k.x - minX) * metre), z: round((maxZ - k.z) * metre), name: k.name });
  for (const s of p.staebe) model.bars.push({ id: s.id, a: s.startKnotenID, b: s.endKnotenID, name: s.name });
  const side = rot ? 'links' : 'unten';
  model.supports.push({ node: 0, kind: 'fest', side }, { node: n - 1, kind: 'los', side });
  // gen.js gibt die Herkunftsrichtung an (90° drückt nach unten); im Modell zählt die Wirkrichtung
  for (const f of p.kraefte) model.loads.push({ id: f.id, node: f.knotenID, F: f.betrag, angle: normAngle(f.winkelGrad + 180), name: f.name });
  return { model, rot };
}

// ---------------------------------------------------------------- Prüfungen eines Plans

// Planer = Kern: alle Stäbe und Reaktionen bestimmt, kein mismatch, Werte gleich wie im Ergebnis
function planMatchesCore(model, result, plan) {
  if (plan.status !== 'complete' || plan.mismatches.length) return { ok: false, worst: Infinity };
  let worst = 0;
  plan.bars.forEach((b, i) => {
    worst = Math.max(worst, Math.abs(b.value - result.N[i]) / plan.forceScale);
  });
  plan.reactions.values.forEach((v, i) => {
    const r = result.reactions[i];
    if (r.rx !== null) worst = Math.max(worst, Math.abs(v.rx - r.rx) / plan.forceScale);
    if (r.rz !== null) worst = Math.max(worst, Math.abs(v.rz - r.rz) / plan.forceScale);
  });
  return { ok: worst <= 1e-9, worst };
}

// Rechenschritte in sich stimmig: 2×2-System und Projektion passen zu den gezeigten Zahlen
function stepsConsistent(plan) {
  let worst = 0;
  for (const s of plan.steps) {
    if (s.kind === 'two') {
      const { A, b, det, numerators } = s.system;
      const [x1, x2] = s.results.map((r) => r.value);
      worst = Math.max(worst, Math.abs(A[0][0] * x1 + A[0][1] * x2 - b[0]), Math.abs(A[1][0] * x1 + A[1][1] * x2 - b[1]));
      worst = Math.max(worst, Math.abs(det - (A[0][0] * A[1][1] - A[0][1] * A[1][0])));
      worst = Math.max(worst, Math.abs(numerators[0] / det - x1), Math.abs(numerators[1] / det - x2));
      if (b[0] !== -s.sum.fx || b[1] !== -s.sum.fz) worst = Infinity;
    } else if (s.kind === 'one') {
      const u = s.unknown[0];
      worst = Math.max(worst, Math.abs(s.projection.value + (s.sum.fx * u.cos + s.sum.fz * u.sin)), Math.abs(s.projection.residual.fx), Math.abs(s.projection.residual.fz), Math.abs(s.projection.cross));
    } else if (s.kind === 'fixed') {
      worst = Math.max(worst, Math.abs(s.reactionResult.rx + s.sum.fx), Math.abs(s.reactionResult.rz + s.sum.fz));
    }
    // Kursweg: α = atan(|Δz|/|Δx|), Koeffizienten = Vorzeichen · cos α bzw. sin α, Konstante = Σ bekannte Glieder
    if (s.course) {
      for (const m of s.course.members) {
        const alpha = m.dxAbs === 0 ? 90 : (Math.atan(m.dzAbs / m.dxAbs) * 180) / Math.PI;
        worst = Math.max(worst, Math.abs(alpha - m.alpha) * plan.forceScale);
      }
      for (const eq of s.course.equations) {
        const known = eq.terms.filter((t) => t.kind !== 'bar' || t.known).reduce((sum, t) => sum + t.value, 0);
        worst = Math.max(worst, Math.abs(known - eq.constant));
        if (Math.abs(eq.constant - (eq.axis === 'H' ? s.sum.fx : s.sum.fz)) > 1e-12 * plan.forceScale) worst = Infinity;
        for (const t of eq.terms.filter((tt) => tt.kind === 'bar')) {
          const m = s.course.members.find((mm) => mm.bar === t.bar);
          const expect = (eq.axis === 'H' ? m.sx : m.sz) * (t.factor === 'one' ? 1 : t.factor === 'cos' ? m.cosAlpha : m.sinAlpha);
          worst = Math.max(worst, Math.abs(expect - t.coef) * plan.forceScale);
        }
      }
      for (const o of s.course.order) {
        if (o.value !== undefined && o.bar !== undefined) {
          const r = s.results.find((rr) => rr.bar === o.bar);
          if (r) worst = Math.max(worst, Math.abs(o.value - r.value));
        }
        if (o.method === 'check') worst = Math.max(worst, Math.abs(o.residual));
      }
    }
    // Summe der bekannten Kräfte aus den gezeigten Einzelkräften
    let fx = 0;
    let fz = 0;
    for (const l of s.loads) {
      fx += l.fx;
      fz += l.fz;
    }
    for (const kb of s.knownBars) {
      fx += kb.fx;
      fz += kb.fz;
    }
    if (s.reaction) {
      fx += s.reaction.rx || 0;
      fz += s.reaction.rz || 0;
    }
    worst = Math.max(worst, Math.abs(fx - s.sum.fx), Math.abs(fz - s.sum.fz));
  }
  return worst / Math.max(plan.forceScale, 1e-300);
}

// ---------------------------------------------------------------- Gruppen

// Reihenfolge und Nullstäbe aus desktop-kern.md Anhang A.2 (vollständig mit Stäben aus dem Nachbau desktopsim.js).
// Knoten- und Stab-IDs der Beispiele sind die Desktop-IDs (K0 = Knoten id 0, S0 = Stab id 0).
const A2 = {
  'pruefung2-a1': ['', 'K0:2(S0,S1) K7:2(S7,S10) K2:2(S3,S4) K6:2(S8,S9) K1:2(S2,S12) K5:2(S6,S11) K3:1(S5)'],
  'pruefung2-a2': ['R3 K1:S6; R3 K5:S13; R2 K8:S4', 'K2:2(S7,S8) K8:1(S3) K7:2(S2,S14) K1:1(S10) K0:2(S0,S9) K6:2(S5,S12) K5:1(S1) K3:1(S11)'],
  'kap4-b10': ['R2 K0:S0', 'K0:1(S1) K1:2(S2,S3) K2:F K3:F'],
  'kap4-b11': ['R2 K0:S3; R3 K2:S5', 'K0:1(S0) K1:2(S1,S7) K3:2(S4,S6) K2:1(S2) K4:F K5:F'],
  'kap4-b9': ['', 'K2:2(S0,S1) K0:F K1:F'],
  fachwerk1: ['R3 K1:S11; R3 K6:S7', 'K0:2(S0,S12) K4:2(S3,S4) K3:2(S2,S5) K5:2(S8,S9) K1:1(S1) K7:2(S6,S10)'],
  fachwerk2: ['', 'K4:2(S3,S4) K1:2(S5,S13) K2:2(S2,S12) K0:2(S6,S11) K3:2(S1,S10) K6:2(S7,S8) K5:2(S0,S9) K7:F K8:F'],
  fachwerk3: ['', 'K0:2(S0,S1) K2:2(S3,S4) K1:2(S5,S6) K3:1(S2)'],
  sichel: ['', 'K3:2(S0,S6) K5:2(S3,S4) K2:2(S1,S5) K4:2(S2,S7) K0:1(S8)'],
  trapez: ['', 'K1:2(S0,S1) K5:2(S3,S4) K0:2(S6,S7) K6:2(S5,S10) K2:2(S2,S8) K3:1(S9)'],
  'la1-a4': ['', 'K1:2(S0,S1) K0:F K2:F'],
  'la1-a5': ['', 'K0:2(S0,S1) K1:1(S2)'],
  'la1-a6': ['', 'K3:2(S2,S5) K4:2(S1,S3) K0:2(S0,S4) K1:1(S6)'],
  strukturtest: ['', 'K0:2(S0,S1) K7:2(S7,S10) K2:2(S3,S4) K6:2(S8,S9) K1:2(S2,S12) K5:2(S6,S11) K3:1(S5)'],
};

function exampleGroup() {
  const checks = [];
  const desktop = EXAMPLES.filter((ex) => A2[ex.id]);
  checks.push({ ok: desktop.length === 14, text: `14 Beispiele mit hinterlegtem Sollablauf (${desktop.length}), dazu ${EXAMPLES.length - desktop.length} weitere` });
  for (const ex of EXAMPLES) {
    const result = solveTruss(ex.model);
    const plan = planSolution(ex.model, result, { order: 'desktop' });
    if (ex.expected && ex.expected.mechanism) {
      // Absichtlich labil: nur Bestimmtheit und Mechanismus
      const d = plan.determinacy;
      checks.push({ ok: !plan.ok && plan.status === 'unsolved' && plan.steps.length === 0 && plan.reactions === null && ['mechanism', 'under'].includes(d.verdict) && d.freeNodes.length > 0, text: `${ex.title}: labil – Plan nur mit Bestimmtheit (${d.verdict}, s = ${d.s}, 2k − r = ${d.rhs}, bewegliche Knoten ${d.freeNodes.length})` });
      continue;
    }
    const core = planMatchesCore(ex.model, result, plan);
    let expected = 0;
    plan.bars.forEach((b) => {
      expected = Math.max(expected, Math.abs(b.value - ex.expected.N[b.bar]));
    });
    checks.push({ ok: core.ok && expected < 1e-6, text: `${ex.title}: Planer löst vollständig, kein mismatch, Werte = Kern (${core.worst.toExponential(1)} · F) = Sollwerte (${expected.toExponential(1)} kN)` });
    const sim = desktopSim(ex.model, true);
    if (A2[ex.id]) {
      const [zero, order] = A2[ex.id];
      // Die Vorlage gilt als unverändert, wenn der Desktop-Nachbau den Ablauf aus Anhang A.2 liefert
      const unchanged = sim.zero === zero && sim.order === order;
      checks.push({ ok: unchanged, text: `${ex.title}: unabhängige Vergleichsrechnung liefert den hinterlegten Sollablauf (Beispiel unverändert)` });
      checks.push({ ok: planZero(plan) === zero, text: `${ex.title}: Nullstäbe wie im Sollablauf: ${zero || '–'} (Plan: ${planZero(plan) || '–'})` });
      checks.push({ ok: planOrder(plan) === order, text: `${ex.title}: Knotenreihenfolge wie im Sollablauf: ${order}${planOrder(plan) === order ? '' : ` (Plan: ${planOrder(plan)})`}` });
    } else {
      checks.push({ ok: planZero(plan) === sim.zero && planOrder(plan) === sim.order, text: `${ex.title}: Nullstäbe und Reihenfolge wie die unabhängige Vergleichsrechnung: ${planOrder(plan)}` });
    }
    const sp = ex.model.supports;
    const fixedFixed = sp.length === 2 && sp.every((s) => s.kind === 'fest');
    const fixedLoose = sp.length === 2 && sp.some((s) => s.kind === 'fest') && sp.some((s) => s.kind === 'los');
    checks.push({ ok: plan.reactions.method === (fixedFixed ? 'fixedDirect' : fixedLoose ? 'moment' : 'global'), text: `${ex.title}: Lagerreaktionen ${fixedFixed ? 'Fest + Fest → Festlager direkt' : fixedLoose ? 'Fest + Los → ΣM um das Festlager' : 'aus dem Gesamtsystem'}` });
    const inner = stepsConsistent(plan);
    checks.push({ ok: inner < 1e-12, text: `${ex.title}: Gleichungen der Knotenschritte (2×2-System und ΣH/ΣV mit α) gehen mit den gelieferten Zahlen auf (${inner.toExponential(1)} · F)` });
    // Ohne Nullstab-Prüfung: weiterhin vollständig und gleich wie der Nachbau
    const plain = planSolution(ex.model, result, { nullCheck: false, order: 'desktop' });
    const simPlain = desktopSim(ex.model, false);
    checks.push({ ok: planMatchesCore(ex.model, result, plain).ok && planOrder(plain) === simPlain.order && plain.zeroBars.hits.length === 0, text: `${ex.title}: ohne Nullstab-Prüfung vollständig, Reihenfolge wie die Vergleichsrechnung` });
    // Kurs „DP: A“ und Drehpunkt B: gleiche Reaktionen, kein mismatch
    if (fixedLoose) {
      const viaA = planSolution(ex.model, result, { pivot: 'A' });
      const viaB = planSolution(ex.model, result, { pivot: 'B' });
      checks.push({ ok: planMatchesCore(ex.model, result, viaA).ok && planMatchesCore(ex.model, result, viaB).ok && Math.abs(viaA.reactions.check.residual) < 1e-9 * viaA.forceScale && Math.abs(viaB.reactions.check.residual) < 1e-9 * viaB.forceScale, text: `${ex.title}: ΣM mit DP A (${viaA.reactions.order.join(', ')}) und DP B (${viaB.reactions.order.join(', ')}) = Kern` });
    }
  }
  return { title: 'Lösungsweg-Planer: alle Beispiele in Durchlauf-Reihenfolge (Knotenliste wiederholt durchgehen)', checks };
}

function reactionGroup() {
  const checks = [];
  const get = (id) => EXAMPLES.find((e) => e.id === id).model;
  // Trapezfachwerk: ΣM um A (Knoten 1, links unten), alle Lasten nach unten rechts von A → ↻
  const trapez = get('trapez');
  const pt = planSolution(trapez, solveTruss(trapez));
  const m = pt.reactions.moment;
  checks.push({ ok: pt.reactions.pivot.node === 1 && pt.reactions.other.node === 5 && m.unknown.comp === 'z' && m.unknown.node === 5 && pt.reactions.order.join() === 'M,H,V', text: 'Trapez: Drehpunkt Festlager (Knoten 1), gesucht B_z am Loslager (Knoten 5); Reihenfolge ΣM, ΣH, ΣV' });
  checks.push({ ok: m.terms.length === 5 && m.terms.every((t) => t.comp === 'z' && t.dir === 'down' && t.sense === 1 && close(t.moment, t.force * t.lever)), text: 'Trapez: 5 Glieder Kraft · Hebelarm, alle ↻ positiv' });
  checks.push({ ok: close(m.known, 240) && close(m.unknown.lever, 12) && m.unknown.sense === -1 && close(m.unknown.distance, 12) && close(m.value, 20), text: `Trapez: ΣM = 240 − B_z · 12 = 0 → B_z = 20 kN (${m.value})` });
  checks.push({ ok: pt.reactions.horizontal.value === 0 && pt.reactions.horizontal.terms.length === 0 && close(pt.reactions.vertical.value, 20) && Math.abs(pt.reactions.check.residual) < 1e-12, text: 'Trapez: ΣH → A_x = 0 (keine Horizontalkräfte), ΣV → A_z = 20 kN, Kontrolle ΣM um B = 0' });
  // Loslager zuerst in der Liste: Drehpunkt bleibt das Festlager
  const a5 = get('la1-a5');
  const p5 = planSolution(a5, solveTruss(a5));
  checks.push({ ok: p5.reactions.pivot.support === 1 && p5.reactions.pivot.node === 1 && close(p5.reactions.moment.value, -25) && close(p5.reactions.horizontal.value, -20) && close(p5.reactions.vertical.value, 25), text: 'Dreiecksfachwerk: Loslager zuerst in der Liste – Drehpunkt trotzdem das Festlager; R = (0; −25), (−20; 25)' });
  // Wandlager (Loslager links): Unbekannte ist R_x, Hebelarm senkrecht
  const a2 = get('pruefung2-a2');
  const p2 = planSolution(a2, solveTruss(a2));
  checks.push({ ok: p2.reactions.moment.unknown.comp === 'x' && close(p2.reactions.moment.unknown.lever, 5) && close(p2.reactions.moment.value, 60) && close(p2.reactions.horizontal.value, -60) && close(p2.reactions.vertical.value, -30), text: 'Kragfachwerk an der Wand: Wandlager → ΣM liefert R_x = 60 kN (Hebel 5 m), dann A = (−60; −30)' });
  checks.push({ ok: p2.reactions.horizontal.terms.some((t) => t.kind === 'reaction' && t.support === p2.reactions.other.support) && !p2.reactions.vertical.terms.some((t) => t.kind === 'reaction'), text: 'Kragfachwerk an der Wand: ΣH enthält die Wandlager-Reaktion, ΣV nicht' });
  const f3 = get('fachwerk3');
  const p3 = planSolution(f3, solveTruss(f3));
  const t3 = p3.reactions.moment.terms;
  checks.push({ ok: t3.length === 1 && t3[0].sense === -1 && close(t3[0].moment, -800) && close(p3.reactions.moment.value, 100), text: 'Fachwerk mit Last nach oben: Last 100 kN dreht ↺ (−800 kNm) → Wandlager R_x = 100 kN' });
  // Schräge Lasten: je Komponente ein Glied
  const sk = get('strukturtest');
  const ps = planSolution(sk, solveTruss(sk));
  const comps = ps.reactions.moment.terms.filter((t) => t.load === 3);
  checks.push({ ok: comps.length === 2 && comps.some((t) => t.comp === 'x') && comps.some((t) => t.comp === 'z') && Math.abs(ps.reactions.check.residual) < 1e-10, text: 'Parallelgurtträger mit schrägen Lasten: schräge Last → zwei Glieder (F_x · Δz und F_z · Δx), Kontrolle ΣM = 0' });
  // Fest + Fest: Reaktionen aus dem Knotengleichgewicht
  const v = makeModel({ nodes: [[0, 0], [5, -5], [10, 0]], bars: [[0, 1], [1, 2]], supports: [[0, 'fest', 'unten'], [2, 'fest', 'unten']], loads: [[1, 10, 270]] });
  const pv = planSolution(v, solveTruss(v));
  const rv = pv.reactions.values;
  checks.push({ ok: pv.reactions.method === 'fixedDirect' && planOrder(pv) === 'K1:2(S0,S1) K0:F K2:F' && close(rv[0].rx, -5) && close(rv[0].rz, 5) && close(rv[1].rx, 5) && close(rv[1].rz, 5) && pv.mismatches.length === 0, text: 'Fest + Fest (hängender V-Träger): Knoten 1, dann beide Festlager direkt R = −ΣF = (∓5; +5)' });
  // Mehr als zwei Lager: Reaktionen aus dem Gesamtsystem
  const three = makeModel({ nodes: [[0, 0], [2, 0], [4, 0], [1, 1], [3, 1]], bars: [[0, 1], [1, 2], [0, 3], [3, 1], [1, 4], [4, 2]], supports: [[0, 'fest', 'unten'], [1, 'los', 'unten'], [2, 'los', 'unten']], loads: [[3, 10, 270], [4, 10, 270]] });
  const r3 = solveTruss(three);
  const p3b = planSolution(three, r3);
  checks.push({ ok: r3.ok && p3b.reactions.method === 'global' && planMatchesCore(three, r3, p3b).ok, text: `drei Lager: Reaktionen aus dem Gesamtsystem, Knotenverfahren vollständig (${r3.status})` });
  // Kurs „DP: A“: In LA-1 A5 ist A das Loslager – ΣM um A liefert B_z, dann ΣH (B_x) und ΣV (A_z)
  const pA = planSolution(a5, solveTruss(a5), { pivot: 'A' });
  checks.push({ ok: pA.reactions.pivot.support === 0 && pA.reactions.order.join() === 'M,H,V' && pA.reactions.moment.unknown.support === 1 && pA.reactions.moment.unknown.comp === 'z' && close(pA.reactions.moment.value, 25) && close(pA.reactions.moment.known, 100) && close(pA.reactions.vertical.value, -25) && pA.mismatches.length === 0, text: 'Dreiecksfachwerk mit DP A (Loslager): ΣM = 20·5 − B_z·4 = 0 → B_z = 25 kN, dann ΣH und ΣV' });
  // DP am Loslager, Festlager tiefer: erst ΣH (A_x hat einen Hebel), dann ΣM mit bekanntem A_x
  const pB = planSolution(sk, solveTruss(sk), { pivot: 'B' });
  checks.push({ ok: pB.reactions.order.join() === 'H,M,V' && pB.reactions.moment.terms.some((t) => t.kind === 'reaction' && t.comp === 'x') && pB.mismatches.length === 0 && Math.abs(pB.reactions.check.residual) < 1e-10, text: 'Parallelgurtträger mit schrägen Lasten, DP B: ΣH zuerst, A_x als bekanntes Glied in ΣM (Hebel 1.25 m), Kontrolle ΣM um A = 0' });
  // Wandlager als Drehpunkt: ΣV zuerst, ΣM liefert A_x
  const pW = planSolution(a2, solveTruss(a2), { pivot: p2.reactions.other.support });
  checks.push({ ok: pW.reactions.pivot.support === p2.reactions.other.support && pW.reactions.moment.unknown.comp === 'x' && pW.mismatches.length === 0 && planMatchesCore(a2, solveTruss(a2), pW).ok, text: `Kragfachwerk an der Wand, DP am Wandlager: ${pW.reactions.order.join(', ')}, ΣM liefert A_x, = Kern` });
  return { title: 'Lösungsweg-Planer: Lagerreaktionen (ΣM, ΣH, ΣV, Wandlager, Fest + Fest, DP wählbar)', checks };
}

// Kursweg je Knoten (kurs-fachwerke.md §3.3): spitzer Winkel α, ΣH/ΣV mit cos α und sin α, erst die Gleichung mit
// einer Unbekannten, sonst Einsetzen; Matrix/Cramer nur als Zusatz
function courseGroup() {
  const checks = [];
  const get = (id) => EXAMPLES.find((e) => e.id === id).model;
  const trapez = get('trapez');
  const pt = planSolution(trapez, solveTruss(trapez));
  const c0 = pt.steps[0].course; // Knoten 1 (A): D1 schräg, U1 waagrecht
  const d1 = c0.members.find((mm) => mm.bar === 0);
  const u1 = c0.members.find((mm) => mm.bar === 1);
  checks.push({ ok: close(d1.alpha, (Math.atan(2.5 / 2) * 180) / Math.PI) && d1.sx === 1 && d1.sz === 1 && u1.alpha === 0 && u1.sz === 0, text: `Trapez Knoten 1: α(D1) = atan(2.5/2) = ${d1.alpha.toFixed(2)}°, U1 waagrecht (α = 0)` });
  const [H, V] = c0.equations;
  checks.push({ ok: H.unknowns.length === 2 && V.unknowns.length === 1 && V.terms.some((t) => t.kind === 'reaction' && t.value === 20) && H.terms.find((t) => t.bar === 1).factor === 'one' && V.terms.find((t) => t.bar === 0).factor === 'sin', text: 'ΣH: D1·cos α + U1 = 0; ΣV: A_z + D1·sin α = 0' });
  checks.push({ ok: c0.order[0].equation === 'V' && c0.order[0].method === 'direct' && close(c0.order[0].value, -25.6124969497) && c0.order[1].equation === 'H' && c0.order[1].method === 'substitute' && close(c0.order[1].value, 16), text: 'zuerst ΣV (eine Unbekannte): D1 = −20/sin α = −25.61 kN, dann ΣH mit D1 eingesetzt: U1 = 16 kN' });
  const one = pt.steps.find((s) => s.kind === 'one').course;
  checks.push({ ok: one.order.length === 2 && one.order[0].method === 'direct' && one.order[1].method === 'check' && one.order[1].residual === 0, text: 'ein unbekannter Stab: eine Gleichung lösen, die andere als Kontrolle (= 0)' });
  // Beide Unbekannten schräg (LA-1 A4, Knoten 2): ΣH nach S1 auflösen, in ΣV einsetzen
  const a4 = get('la1-a4');
  const p4 = planSolution(a4, solveTruss(a4));
  const c4 = p4.steps[0].course;
  checks.push({ ok: c4.order.map((o) => o.method).join() === 'express,insert,back' && close(c4.order[1].value, -26.83281573) && close(c4.order[2].value, -30), text: 'Zweistab zwischen zwei Wänden: beide Stäbe schräg → aus ΣH ausdrücken, in ΣV einsetzen, zurückrechnen (S2 = −26.83, S1 = −30)' });
  // Festlager direkt: Reaktion aus ΣH und ΣV am Knoten
  const pf = planSolution(get('kap4-b9'), solveTruss(get('kap4-b9')));
  const fixed = pf.steps.find((s) => s.kind === 'fixed').course;
  checks.push({ ok: fixed.order.every((o) => o.method === 'direct' && o.reaction) && fixed.order.length === 2, text: 'Festlager direkt: R_x aus ΣH, R_z aus ΣV' });
  // Kurs Kap. 4 B10 mit A fest und B los: s + r = 7 < 8, trotzdem im Gleichgewicht (keine Last quer zum Stab an B)
  const b10 = JSON.parse(JSON.stringify(get('kap4-b10')));
  b10.supports = [{ node: 3, kind: 'fest', side: 'unten' }, { node: 2, kind: 'los', side: 'unten' }];
  const rb = solveTruss(b10);
  const pb = planSolution(b10, rb);
  checks.push({ ok: rb.ok && rb.warnings.some((w) => w.code === 'mechanismUnloaded') && pb.determinacy.verdict === 'mechanismUnloaded' && pb.determinacy.diff === -1 && pb.determinacy.freeNodes.includes(2), text: `Rechteck mit Diagonale, Fest + Los: gelöst mit Warnung, verdict mechanismUnloaded, s − (2k − r) = ${pb.determinacy.diff}, beweglich Knoten ${pb.determinacy.freeNodes.join(', ')}` });
  // Kursreihenfolge: V2 kommt schon am Nachbarknoten, an B steht am Schluss die Kontrolle mit ΣH: 0 = 0
  const atB = pb.steps.find((s) => s.node === 2);
  const hB = atB ? atB.course.order.find((o) => o.equation === 'H') : null;
  checks.push({ ok: planMatchesCore(b10, rb, pb).ok && atB && atB.kind === 'balance' && atB.trigger === 'free' && hB.method === 'check' && hB.residual === 0 && atB.course.equations[0].terms.length === 0, text: 'Rechteck mit Diagonale (Reihenfolge ab Lager A): an B Kontrolle ΣH: 0 = 0 (B_x = 0, da nur senkrechter Stab); Plan = Kern' });
  const pbD = planSolution(b10, rb, { order: 'desktop' });
  const atBD = pbD.steps.find((s) => s.node === 2);
  checks.push({ ok: planMatchesCore(b10, rb, pbD).ok && atBD && atBD.course.order[0].equation === 'V' && atBD.course.order[1].equation === 'H' && atBD.course.order[1].method === 'check' && atBD.course.order[1].residual === 0 && atBD.course.order[1].coef === 0, text: 'Rechteck mit Diagonale (Durchlauf-Reihenfolge): an B liefert ΣV den Pfosten, ΣH lautet 0 = 0' });
  // nodeStep liefert ebenfalls den Kursweg
  const ns = nodeStep(trapez, solveTruss(trapez), 1);
  checks.push({ ok: ns.ok && ns.course && ns.course.order[0].equation === 'V' && ns.mismatches.length === 0, text: 'nodeStep liefert auch den Rechenweg von Hand (α, ΣH, ΣV) mit' });
  return { title: 'Lösungsweg-Planer: Rechenweg von Hand je Knoten (α, ΣH, ΣV, Einsetzen) und Rechteck mit Diagonale auf Fest + Los', checks };
}

// Einfaches Fachwerk nach Henneberg: Dreieck, dann je ein neuer Knoten mit zwei Stäben an vorhandene Knoten.
// Rückwärts hat immer ein Knoten höchstens zwei Unbekannte – das Knotenverfahren darf nie stecken bleiben.
// Fest- und Loslager an zufälligen Knoten (Loslager auf allen vier Seiten), wenige Lasten (Reaktionen oft 0).
export function hennebergTruss(seed) {
  const random = rng(seed);
  const n = 4 + Math.floor(random() * 8);
  const nodes = [[0, 0], [3, 0], [1.5, 2]];
  const bars = [[0, 1], [1, 2], [2, 0]];
  for (let i = 3; i < n; i++) {
    const a = Math.floor(random() * i);
    let b = Math.floor(random() * i);
    if (b === a) b = (a + 1) % i;
    nodes.push([random() * 8 - 1, random() * 6 - 1]);
    bars.push([a, i], [b, i]);
  }
  const f = Math.floor(random() * n);
  let l = Math.floor(random() * n);
  if (l === f) l = (f + 1) % n;
  const sides = ['unten', 'oben', 'links', 'rechts'];
  const loads = [];
  const count = 1 + Math.floor(random() * 2);
  for (let j = 0; j < count; j++) loads.push([Math.floor(random() * n), 1 + Math.round(random() * 50), [0, 90, 180, 270, Math.round(random() * 360)][Math.floor(random() * 5)]]);
  return makeModel({ nodes, bars, supports: [[f, 'fest', 'unten'], [l, 'los', sides[Math.floor(random() * 4)]]], loads });
}

// Reihenfolge wie im Skript: von Lager A aus, immer der nächste Knoten mit höchstens zwei Unbekannten (wie
// nodeSequence in cremona.js); keine Stillstände der Desktop-App (fachliches Review, Befunde 2 und 3)
function courseOrderGroup() {
  const checks = [];
  const trapez = EXAMPLES.find((e) => e.id === 'trapez').model;
  const pt = planSolution(trapez, solveTruss(trapez));
  checks.push({ ok: pt.order === 'course' && pt.steps.map((s) => s.node).join() === '1,0,2,3,4,5' && pt.steps[0].trigger === 'start', text: 'Trapez: Knoten 1 (A) → 2 → 3 → 4 → 3′ → 1′ (Standard: Reihenfolge ab Lager A)' });
  let same = 0;
  let solved = 0;
  let bad = 0;
  for (const ex of EXAMPLES) {
    const result = solveTruss(ex.model);
    if (!result.ok) continue;
    solved++;
    const plan = planSolution(ex.model, result);
    if (!planMatchesCore(ex.model, result, plan).ok || stepsConsistent(plan) > 1e-12) bad++;
    const plain = planSolution(ex.model, result, { nullCheck: false });
    const seq = nodeSequence(ex.model).steps.map((s) => s.node).join();
    if (plain.steps.filter((s) => s.kind === 'one' || s.kind === 'two').map((s) => s.node).join() === seq) same++;
  }
  checks.push({ ok: bad === 0, text: `${solved} lösbare Beispiele in der Reihenfolge ab Lager A: vollständig, kein mismatch, Gleichungen gehen auf (${bad} Fehler)` });
  checks.push({ ok: same === solved, text: `Reihenfolge ab Lager A = Reihenfolge der Kraftecke (nodeSequence) bei ${same} von ${solved} Beispielen (ohne Nullstab-Prüfung)` });
  // Review 2a: Loslager mit Reaktion 0 – die Desktop-Aktivitätsregel fand keinen Startknoten
  const a = makeModel({ nodes: [[0, 1], [6, 1], [0, 0], [1, 0], [6, 2]], bars: [[0, 1], [1, 2], [0, 2], [3, 1], [3, 2], [4, 3], [4, 0]], supports: [[3, 'fest', 'unten'], [4, 'los', 'unten']], loads: [[0, 10, 315]] });
  const ra = solveTruss(a);
  const fineA = ['course', 'desktop'].every((order) => {
    const p = planSolution(a, ra, { order });
    return planMatchesCore(a, ra, p).ok && !p.notes.length;
  });
  checks.push({ ok: ra.ok && ra.reactions[1].rz === 0 && fineA, text: 'Loslager mit B_z = 0: beide Reihenfolgen vollständig, keine Meldung „kein einfaches Fachwerk“' });
  // Review 2b: Festlager mit Reaktion 0 – die Desktop-Festlager-Sperre gilt nur bei Fest + Fest
  const b = makeModel({ nodes: [[0, 0], [2, 0], [4, 0], [2, 2]], bars: [[0, 1], [1, 2], [1, 3], [2, 3], [0, 3]], supports: [[0, 'fest', 'unten'], [3, 'los', 'unten']], loads: [[3, 10, 270]] });
  const rb = solveTruss(b);
  const pbC = planSolution(b, rb);
  const pbD = planSolution(b, rb, { order: 'desktop' });
  checks.push({ ok: planMatchesCore(b, rb, pbC).ok && planMatchesCore(b, rb, pbD).ok && pbC.steps[0].node === 0 && !pbC.steps.some((s) => s.kind === 'fixed') && pbD.steps.some((s) => s.trigger === 'fallback' || s.kind === 'fixed'), text: `Festlager mit Reaktion 0: Reihenfolge ab Lager A beginnt an A (${planOrder(pbC)}), Durchlauf-Reihenfolge mit Weiterführung (${planOrder(pbD)})` });
  // Review 3: Last mit 26.57° statt 26.565° fast in Stabrichtung – kein Nullstab, keine Abweichung
  const c = makeModel({ nodes: [[0, 0], [4, 0], [2, 1]], bars: [[0, 2], [1, 2], [0, 1]], supports: [[0, 'fest', 'unten'], [1, 'los', 'unten']], loads: [[2, 20, 206.57]] });
  const rc = solveTruss(c);
  const pc = planSolution(c, rc);
  checks.push({ ok: pc.zeroBars.hits.length === 0 && pc.zeroBars.nearMisses.length === 1 && pc.zeroBars.nearMisses[0].rule === 2 && Math.abs(pc.zeroBars.nearMisses[0].refs[0]) > 1e-3 && planMatchesCore(c, rc, pc).ok && !pc.notes.length, text: `Last 26.57° ≈ Stabrichtung → kein Nullstab (Stabkraft ${pc.zeroBars.nearMisses.length ? pc.zeroBars.nearMisses[0].refs[0].toFixed(5) : '?'} kN, nearMisses), kein „weicht ab“` });
  // Henneberg-Fachwerke: nie stecken, nie eine Abweichung
  let total = 0;
  let stuck = 0;
  let mism = 0;
  let zeroReaction = 0;
  for (let seed = 1; seed <= 600; seed++) {
    const model = hennebergTruss(seed);
    const result = solveTruss(model);
    if (!result.ok || result.mechanism) continue;
    total++;
    if (result.reactions.some((r) => r.rx === 0 && r.rz === 0) || result.reactions.some((r) => (r.rx === null && r.rz === 0) || (r.rz === null && r.rx === 0))) zeroReaction++;
    for (const order of ['course', 'desktop']) {
      const p = planSolution(model, result, { order });
      if (p.status !== 'complete') stuck++;
      mism += p.mismatches.length;
    }
  }
  checks.push({ ok: total > 400 && stuck === 0 && mism === 0, text: `${total} Henneberg-Fachwerke (darunter ${zeroReaction} mit einer Lagerreaktion 0) × beide Reihenfolgen (ab Lager A, Durchläufe): nie stecken, kein mismatch (${stuck} stecken, ${mism} Abweichungen)` });
  // Meldung beim Steckenbleiben nach Grund
  const span = { ...randomTruss(5) };
  span.bars = span.bars.filter((x) => x.id !== 0);
  span.supports = [{ node: 0, kind: 'fest', side: 'unten' }, { node: (span.nodes.length - 1) / 2, kind: 'fest', side: 'unten' }];
  const ps = planSolution(span, solveTruss(span));
  checks.push({ ok: ps.status === 'stuck' && ps.notes.some((n) => n.code === 'planStuckFixed') && !ps.notes.some((n) => n.code === 'planStuck'), text: 'Fest + Fest an beiden Enden: Meldung planStuckFixed (Lagerkräfte unbekannt), nicht „kein einfaches Fachwerk“' });
  return { title: 'Lösungsweg-Planer: Reihenfolge ab Lager A, kein Steckenbleiben, Nullstab-Toleranz', checks };
}

function zeroRuleGroup() {
  const checks = [];
  const get = (id) => EXAMPLES.find((e) => e.id === id).model;
  const p10 = planSolution(get('kap4-b10'), solveTruss(get('kap4-b10')));
  const h10 = p10.zeroBars.hits[0];
  checks.push({ ok: h10.rule === 2 && h10.node === 0 && h10.bars[0] === 0 && h10.reason.along === 1 && h10.reason.load === 0, text: 'Rechteck mit Diagonale, Regel 2: Last in Richtung von S1 → S0 Nullstab (ohne Zusatzbedingung „anderer Knoten unbelastet“)' });
  const p1 = planSolution(get('fachwerk1'), solveTruss(get('fachwerk1')));
  const h1 = p1.zeroBars.hits[0];
  checks.push({ ok: h1.rule === 3 && h1.node === 1 && h1.bars[0] === 11 && h1.reason.pair.join() === '0,1', text: 'Trapezträger, oben gelagert: Regel 3, S0 und S1 kollinear → S11 Nullstab' });
  checks.push({ ok: p1.bars.find((b) => b.bar === 11).how === 'zero' && p1.bars.find((b) => b.bar === 11).rule === 3 && p1.bars.find((b) => b.bar === 11).value === 0, text: 'Nullstab aus der Vorprüfung in der Stabübersicht (how = zero, Regel 3, Wert 0)' });
  // Regel 1 und Fix L1 (desktop-kern.md A.3): Festlager mit Reaktion 0, unbelasteter Zweistab-Knoten
  const a3 = makeModel({ nodes: [[0, 0], [1, 0], [0.5, 1], [1.5, 1]], bars: [[0, 1], [0, 2], [1, 2], [1, 3], [2, 3]], supports: [[0, 'fest', 'unten'], [1, 'los', 'unten']], loads: [[1, 10, 270]] });
  const r3 = solveTruss(a3);
  const with1 = planSolution(a3, r3, { order: 'desktop' });
  checks.push({ ok: with1.zeroBars.hits.length === 1 && with1.zeroBars.hits[0].rule === 1 && with1.zeroBars.hits[0].bars.join() === '3,4' && planMatchesCore(a3, r3, with1).ok, text: 'Fachwerk mit unbelastetem Zweistab-Knoten 3: Regel 1 → S3, S4 Nullstäbe, Plan vollständig' });
  const without = planSolution(a3, r3, { nullCheck: false, order: 'desktop' });
  checks.push({ ok: without.steps[0].node === 3 && without.steps[0].trigger === 'unloadedTwo' && planMatchesCore(a3, r3, without).ok, text: 'dasselbe ohne Nullstab-Prüfung: Start am unbelasteten Zweistab-Knoten 3' });
  const fixedSteps = without.steps.filter((s) => s.kind === 'fixed');
  checks.push({ ok: fixedSteps.length === 1 && fixedSteps[0].node === 0 && fixedSteps[0].trigger === 'final' && fixedSteps[0].reactionResult.rx === 0 && fixedSteps[0].reactionResult.rz === 0, text: 'dasselbe: Festlager mit Reaktion 0 gesperrt, am Schluss einmal direkt R = −ΣF = 0' });
  checks.push({ ok: planOrder(without) === desktopSim(a3, false).order && planOrder(with1) === desktopSim(a3, true).order, text: 'dasselbe: Reihenfolge wie die Vergleichsrechnung (mit und ohne Nullstab-Prüfung)' });
  return { title: 'Lösungsweg-Planer: Nullstab-Regeln, unbelasteter Zweistab-Knoten, Festlager-Sperre', checks };
}

function specialGroup() {
  const checks = [];
  // Nicht einfaches Fachwerk: zwei Dreiecke, drei Verbindungsstäbe – jeder Knoten hat 3 unbekannte Stäbe
  const cx = makeModel({ nodes: [[0, 0], [6, 0], [3, 5], [1.5, 1], [4, 1.2], [3.4, 3]], bars: [[0, 1], [1, 2], [2, 0], [3, 4], [4, 5], [5, 3], [0, 3], [1, 4], [2, 5]], supports: [[0, 'fest', 'unten'], [1, 'los', 'unten']], loads: [[2, 10, 270]] });
  const rc = solveTruss(cx);
  const pc = planSolution(cx, rc);
  checks.push({ ok: rc.ok && pc.ok && pc.status === 'stuck' && !pc.complete && pc.steps.length === 0, text: `nicht einfaches Fachwerk: Kern löst (${rc.status}), Knotenverfahren bleibt stecken` });
  checks.push({ ok: pc.stuck.openBars.length === 9 && pc.stuck.nodes.length === 6 && pc.stuck.nodes.every((n) => n.reason === 'tooMany' && n.unknown.length === 3) && pc.notes.some((n) => n.code === 'planStuck'), text: 'stuck: 9 offene Stäbe, 6 Knoten mit je 3 Unbekannten, Meldung planStuck' });
  checks.push({ ok: pc.reactions.method === 'moment' && pc.mismatches.length === 0 && desktopSim(cx).open === 9, text: 'stuck: Lagerreaktionen trotzdem gerechnet, kein mismatch; die Vergleichsrechnung bleibt ebenso stecken' });
  // Knotenschritt für einen frei gewählten Knoten (alle anderen Stabkräfte aus dem Kern)
  const ns = nodeStep(cx, rc, 2);
  checks.push({ ok: ns.ok && ns.kind === 'two' && ns.results.length === 2 && ns.mismatches.length === 0 && ns.results.every((r) => close(r.value, r.ref)), text: 'nodeStep am Knoten 2 des nicht einfachen Fachwerks: 2×2-System = Kern' });
  const n1 = nodeStep(cx, rc, 0, { unknown: [6] });
  checks.push({ ok: n1.ok && n1.kind === 'one' && n1.knownBars.length === 2 && n1.reaction && close(n1.results[0].value, rc.N[6]), text: 'nodeStep mit einer gewählten Unbekannten: Projektion, Lagerreaktion als bekannte Kraft' });
  const n0 = nodeStep(cx, rc, 4, { unknown: [] });
  checks.push({ ok: n0.ok && n0.kind === 'balance' && n0.balance.ok, text: 'nodeStep ohne Unbekannte: Kontrolle ΣFx = ΣFz = 0' });
  checks.push({ ok: nodeStep(cx, rc, 4, { unknown: [3, 4, 7] }).error.code === 'planTooMany' && nodeStep(cx, rc, 99).error.code === 'planNoNode' && nodeStep(cx, rc, 4, { unknown: [0] }).error.code === 'planNodeBars', text: 'nodeStep: 3 Unbekannte, fehlender Knoten, fremder Stab → Fehlercodes' });
  const trapez = EXAMPLES.find((e) => e.id === 'trapez').model;
  const rt = solveTruss(trapez);
  const own = nodeStep(trapez, rt, 2);
  checks.push({ ok: own.ok && own.unknown.map((u) => u.bar).join() === '2,8' && own.mismatches.length === 0, text: 'nodeStep ohne Wahl: Unbekannte wie im Planer-Schritt an diesem Knoten (S2, S8)' });
  // Nur Bestimmtheit, wenn der Kern nicht löst
  const square = (bars) => makeModel({ nodes: [[0, 0], [0, 1], [1, 1], [1, 0]], bars, supports: [[0, 'fest', 'unten'], [3, 'los', 'unten']], loads: [[2, 10, 270]] });
  const under = square([[0, 3], [0, 1], [1, 2], [2, 3]]);
  const pu = planSolution(under, solveTruss(under));
  checks.push({ ok: !pu.ok && pu.status === 'unsolved' && pu.steps.length === 0 && pu.reactions === null && pu.determinacy.verdict === 'under' && pu.determinacy.form === 'course' && pu.determinacy.rhs === 5 && pu.determinacy.diff === -1, text: 'labil (Quadrat ohne Diagonale): nur Bestimmtheit, s = 4 < 2k − 3 = 5' });
  const over = square([[0, 3], [0, 1], [1, 2], [2, 3], [0, 2], [1, 3]]);
  const po = planSolution(over, solveTruss(over));
  checks.push({ ok: po.status === 'unsolved' && po.determinacy.verdict === 'over' && po.determinacy.diff === 1 && po.determinacy.redundant.count === 1, text: 'unbestimmt (Quadrat mit zwei Diagonalen): verdict over, 1 zu viel' });
  const ok = planSolution(square([[0, 3], [0, 1], [1, 2], [2, 3], [0, 2]]), solveTruss(square([[0, 3], [0, 1], [1, 2], [2, 3], [0, 2]])));
  checks.push({ ok: ok.determinacy.verdict === 'determinate' && ok.determinacy.k === 4 && ok.determinacy.s === 5 && ok.determinacy.r === 3 && ok.determinacy.fixed === 1 && ok.determinacy.rollers === 1 && ok.status === 'complete', text: 'bestimmt (Quadrat mit einer Diagonale): s = 5 = 2 · 4 − 3 (Form für Fest + Los)' });
  const ff = planSolution(EXAMPLES.find((e) => e.id === 'kap4-b9').model, solveTruss(EXAMPLES.find((e) => e.id === 'kap4-b9').model));
  checks.push({ ok: ff.determinacy.form === 'general' && ff.determinacy.r === 4 && ff.determinacy.rhs === 2, text: 'Fest + Fest: allgemeine Form s = 2k − r mit r = 4' });
  const mech = makeModel({ nodes: [[0, 1], [1, 1], [2, 1], [3, 1], [3, 0], [2, 0], [1, 0], [0, 0]], bars: [[7, 0], [7, 6], [1, 6], [0, 1], [0, 6], [7, 1], [6, 5], [1, 2], [2, 5], [5, 4], [3, 4], [2, 3], [5, 3]], supports: [[7, 'fest', 'unten'], [4, 'los', 'unten']], loads: [[2, 10, 270]] });
  const pm = planSolution(mech, solveTruss(mech));
  checks.push({ ok: pm.status === 'unsolved' && pm.determinacy.verdict === 'mechanism' && pm.determinacy.diff === 0, text: 'Mechanismus (drei Felder, das mittlere ohne Diagonale): Zählregel erfüllt, verdict mechanism' });
  return { title: 'Lösungsweg-Planer: nicht einfaches Fachwerk, nodeStep, Bestimmtheit', checks };
}

function randomGroup() {
  const checks = [];
  let solved = 0;
  let bad = 0;
  let worst = 0;
  let orderDiff = 0;
  let inner = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const model = randomTruss(seed);
    const result = solveTruss(model);
    if (!result.ok) continue;
    solved++;
    for (const nullCheck of [true, false]) {
      const plan = planSolution(model, result, { nullCheck, order: 'desktop' });
      const core = planMatchesCore(model, result, plan);
      if (!core.ok) bad++;
      worst = Math.max(worst, core.worst);
      inner = Math.max(inner, stepsConsistent(plan));
      const sim = desktopSim(model, nullCheck);
      if (sim.order !== planOrder(plan) || sim.zero !== planZero(plan)) orderDiff++;
    }
    // Drehpunkt am Loslager B
    if (!planMatchesCore(model, result, planSolution(model, result, { pivot: 'B' })).ok) bad++;
  }
  checks.push({ ok: solved === 300 && bad === 0, text: `300 Zufallsfachwerke (randomTruss) × mit/ohne Nullstab-Prüfung und mit DP B: Planer vollständig, kein mismatch (${bad} Fehler)` });
  checks.push({ ok: worst < 1e-9, text: `Planer = Kern, grösste Abweichung ${worst.toExponential(1)} · F` });
  checks.push({ ok: orderDiff === 0, text: `Knotenreihenfolge und Nullstäbe wie die Vergleichsrechnung (${orderDiff} Abweichungen)` });
  checks.push({ ok: inner < 1e-12, text: `Knotenschritte in sich stimmig (${inner.toExponential(1)} · F)` });
  return { title: 'Lösungsweg-Planer: Zufallsfachwerke (randomTruss)', checks };
}

// Zufallsfachwerke mit anderer Lagerung: Fest + Fest als Kragträger (zwei Festlager nebeneinander, unterer Gurtstab
// dazwischen entfernt), Fest + Fest an beiden Enden (Desktop bleibt stecken: die gesperrten Lagerknoten fehlen als
// Startknoten) und Fest + Wandlager am letzten Obergurtknoten
function supportVariantGroup() {
  const checks = [];
  const count = { cantilever: [0, 0], span: [0, 0], wall: [0, 0] }; // [gelöst, Fehler]
  let stuckSame = 0;
  for (let seed = 1; seed <= 150; seed++) {
    const base = randomTruss(seed);
    const fields = (base.nodes.length - 1) / 2;
    const variants = {
      cantilever: { ...base, bars: base.bars.filter((b) => b.id !== 0), supports: [{ node: 0, kind: 'fest', side: 'unten' }, { node: 1, kind: 'fest', side: 'unten' }] },
      span: { ...base, bars: base.bars.filter((b) => b.id !== 0), supports: [{ node: 0, kind: 'fest', side: 'unten' }, { node: fields, kind: 'fest', side: 'unten' }] },
      wall: { ...base, supports: [{ node: 0, kind: 'fest', side: 'unten' }, { node: base.nodes.length - 1, kind: 'los', side: 'rechts' }] },
    };
    for (const [key, model] of Object.entries(variants)) {
      const result = solveTruss(model);
      if (!result.ok) {
        count[key][1]++;
        continue;
      }
      count[key][0]++;
      const plan = planSolution(model, result, { order: 'desktop' });
      const sim = desktopSim(model);
      if ((plan.status === 'stuck') === (sim.open > 0)) stuckSame++;
      const fine = key === 'span'
        ? plan.status === 'stuck' && plan.mismatches.length === 0 && plan.stuck.missingReactions.length === 2
        : planMatchesCore(model, result, plan).ok && planOrder(plan) === sim.order
          && (key !== 'wall' || planMatchesCore(model, result, planSolution(model, result, { pivot: 1 })).ok); // DP am Wandlager
      if (!fine) count[key][1]++;
    }
  }
  checks.push({ ok: count.cantilever[0] === 150 && count.cantilever[1] === 0, text: `150 × Fest + Fest als Kragträger: vollständig, Festlager direkt, Reihenfolge wie die Vergleichsrechnung (${count.cantilever[1]} Fehler)` });
  checks.push({ ok: count.wall[0] === 150 && count.wall[1] === 0, text: `150 × Festlager + Wandlager (Loslager rechts): ΣM liefert R_x, vollständig, wie die Vergleichsrechnung (${count.wall[1]} Fehler)` });
  checks.push({ ok: count.span[0] === 150 && count.span[1] === 0, text: `150 × Fest + Fest an beiden Enden: Kern löst, Knotenverfahren bleibt wie die Vergleichsrechnung stecken, Reaktionen offen (${count.span[1]} Fehler)` });
  checks.push({ ok: stuckSame === 450, text: `Planer bleibt genau dann stecken, wenn die Vergleichsrechnung stecken bleibt (${stuckSame}/450)` });
  return { title: 'Lösungsweg-Planer: Zufallsfachwerke mit Fest + Fest und Wandlager', checks };
}

function generatorGroup() {
  const checks = [];
  let solved = 0;
  let bad = 0;
  let worst = 0;
  let orderDiff = 0;
  let walls = 0;
  let zeroHits = 0;
  for (let i = 1; i <= 300; i++) {
    const { model, rot } = genTruss(i * 7919);
    const result = solveTruss(model);
    if (!result.ok) continue;
    solved++;
    if (rot) walls++;
    for (const nullCheck of [true, false]) {
      const plan = planSolution(model, result, { nullCheck, order: 'desktop' });
      const core = planMatchesCore(model, result, plan);
      if (!core.ok) bad++;
      worst = Math.max(worst, core.worst);
      zeroHits += plan.zeroBars.hits.length;
      const sim = desktopSim(model, nullCheck);
      if (sim.order !== planOrder(plan) || sim.zero !== planZero(plan)) orderDiff++;
    }
  }
  checks.push({ ok: solved === 300 && bad === 0, text: `300 Fachwerke aus dem Zufallsgenerator (Startwerte 7919·i) × mit/ohne Nullstab-Prüfung: Planer vollständig, kein mismatch (${bad} Fehler)` });
  checks.push({ ok: worst < 1e-9, text: `Planer = Kern, grösste Abweichung ${worst.toExponential(1)} · F` });
  checks.push({ ok: orderDiff === 0, text: `Reihenfolge und Nullstäbe wie die Vergleichsrechnung (${orderDiff} Abweichungen, ${zeroHits} Nullstab-Treffer)` });
  checks.push({ ok: walls > 50, text: `darunter ${walls} gedrehte Fachwerke mit Wandlager (Fest links + Los links)` });
  return { title: 'Lösungsweg-Planer: Fachwerke aus dem Zufallsgenerator', checks };
}

function messageGroup() {
  const checks = [];
  const codes = ['planStuck', 'planStuckFixed', 'planStuckSingular', 'planMismatch', 'planSingular', 'planNotParallel', 'planNoResult', 'planNoNode', 'planNodeBars', 'planTooMany'];
  const params = { barIds: [1, 2], bars: ['S2', 'S3'], nodeIds: [3], nodes: ['4'], nodeId: 4, node: '5', count: 2 };
  const texts = {};
  for (const language of ['de', 'en']) {
    setLanguage(language, { store: false });
    texts[language] = codes.map((code) => (MESSAGES[code] ? messageText({ code, params }) : ''));
  }
  setLanguage('de', { store: false });
  checks.push({ ok: lang() === 'de', text: 'Sprache nach dem Test wieder Deutsch' });
  codes.forEach((code, i) => {
    const de = texts.de[i];
    const en = texts.en[i];
    checks.push({ ok: !!de && !!en && de !== en && !/undefined|NaN/.test(de + en), text: `Meldung ${code}: DE „${de.slice(0, 60)}…“ / EN „${en.slice(0, 60)}…“` });
  });
  // Die Module setzen Namen ein (wie cremona.js): bars/node = Anzeigenamen, barIds/nodeId = IDs
  const cx = makeModel({ nodes: [[0, 0], [6, 0], [3, 5], [1.5, 1], [4, 1.2], [3.4, 3]], bars: [[0, 1], [1, 2], [2, 0], [3, 4], [4, 5], [5, 3], [0, 3], [1, 4], [2, 5]], supports: [[0, 'fest', 'unten'], [1, 'los', 'unten']], loads: [[2, 10, 270]] });
  cx.bars[0].name = 'U1';
  const stuck = planSolution(cx, solveTruss(cx), { roman: true }).notes.find((n) => n.code === 'planStuck');
  checks.push({ ok: stuck && stuck.params.bars[0] === 'U1' && stuck.params.bars[1] === 'S2' && stuck.params.barIds[0] === 0 && stuck.params.nodes[0] === 'I' && messageText(stuck).includes('U1, S2'), text: `planStuck mit Namen (U1, S2 …; Knoten römisch ${stuck ? stuck.params.nodes.join(', ') : ''})` });
  const tooMany = nodeStep(cx, solveTruss(cx), 3, { unknown: [3, 5, 6] });
  checks.push({ ok: tooMany.error.params.node === '4' && tooMany.error.params.nodeId === 3 && messageText(tooMany.error).includes('Knoten 4') && messageText(tooMany.error).includes('ΣH = 0 und ΣV = 0'), text: `nodeStep-Fehler mit Knotennamen: „${messageText(tooMany.error)}“` });
  return { title: 'Lösungsweg-Planer: Meldungen DE/EN', checks };
}

export function testGroups() {
  return [exampleGroup(), reactionGroup(), courseGroup(), courseOrderGroup(), zeroRuleGroup(), specialGroup(), randomGroup(), supportVariantGroup(), generatorGroup(), messageGroup()];
}
