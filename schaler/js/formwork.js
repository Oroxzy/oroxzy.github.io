// Schaler – Schalungssystem: Lagerkräfte an den Gurten, Anker (zweihäuptig), Stützbock (einhäuptig) und
// Bauteilnachweise (Schalhaut, Träger, Gurt). Rechenkern ohne DOM.
import { maxPressure, pressureProfile, profileResultants, riseRate, isFlowing, DIN_V_MAX, DIN_H_MAX } from './pressure.js';
import { solveBeam } from './beam.js';

// Ankerstäbe (frei zugängliche Herstellerangabe: DYWIDAG Schalungsankersysteme, Stand 12/2025). Tragkraft = zulässige
// Gebrauchslast; beim 26.5-mm-Stab begrenzen Muttern und Muffen (26 E …) auf 250 kN.
export const TIES = {
  dw15: { name: 'DYWIDAG 15 FA (Ø 15 mm)', F: 90 },
  dw20: { name: 'DYWIDAG 20 FA (Ø 20 mm)', F: 160 },
  dw26: { name: 'DYWIDAG 26 FA (Ø 26.5 mm)', F: 250, note: 'Muttern/Muffen 26 E: 250 kN (Stab 283 kN)' },
};

// Holzschalungsträger H 20: Bemessungswerte wie in der frei zugänglichen Musterlösung 4.1 (schalungsplanung.de),
// dort aus zul M = 5 kNm und zul Q = 11 kN mal 1.5
export const H20 = { MRd: 7.5, VRd: 16.5, EI: 450 };

// U-Profile (Profiltabellen DIN 1026-1): h, Steg s [mm], I_y [cm⁴], W_y [cm³], S_y [cm³] je Profil
export const U_PROFILES = {
  U100: { h: 100, s: 6, I: 206, W: 41.2, S: 24.5 },
  U120: { h: 120, s: 7, I: 364, W: 60.7, S: 36.3 },
  U140: { h: 140, s: 7, I: 605, W: 86.4, S: 51.4 },
  U160: { h: 160, s: 7.5, I: 925, W: 116, S: 68.8 },
};
export const E_STEEL = 210000; // N/mm²

const roundDown = (value, step) => Math.round(Math.floor(value / step + 1e-9) * step * 1e6) / 1e6;
const round6 = (v) => Math.round(v * 1e6) / 1e6;

// Grundriss für die Steiggeschwindigkeit: Wand L × d oder Stütze a × b
export function planArea(plan) {
  return plan.kind === 'column' ? plan.a * plan.b : plan.L * plan.d;
}

// Länge der Schalung in der Ansicht: Wand L, Stütze die breitere Seite
export const planLength = (plan) => (plan.kind === 'column' ? Math.max(plan.a, plan.b) : plan.L);

// Abstand der Ankerstäbe von der Stützenkante (nur Zeichnung und Spannweite des Gurts)
export const COLUMN_TIE_CLEAR = 0.1;

// Stellen gleichmässig über eine Länge L verteilen (Anker je Gurt, Stützböcke, Träger), jede Stelle mit höchstens
// amax Einflussbreite: n = ⌈L/amax⌉ Stellen im Abstand s, Randabstand r = (L − (n − 1)·s)/2 auf beiden Seiten.
// s = L/n auf 5 cm abgerundet; wird dadurch der Rand zu breit (r + s/2 > amax), auf 1 cm, sonst genau L/n.
// Einflussbreite: innen s, am Rand r + s/2 (beides ≤ amax).
export function spreadPoints(L, amax) {
  const n = Math.max(1, Math.ceil(L / amax - 1e-9));
  if (n === 1) return { n, s: 0, r: round6(L / 2), xs: [round6(L / 2)], edge: L, width: L, step: 0, L, amax };
  let s = L / n;
  let step = 0;
  for (const st of [0.05, 0.01]) {
    const sx = roundDown(L / n, st);
    if ((L - (n - 2) * sx) / 2 <= amax + 1e-9) {
      s = sx;
      step = st;
      break;
    }
  }
  const r = round6((L - (n - 1) * s) / 2);
  const xs = Array.from({ length: n }, (_, i) => round6(r + i * s));
  const edge = round6(r + s / 2);
  return { n, s, r, xs, edge, width: Math.max(s, edge), step, L, amax };
}

// Automatische Gurtlage: unterster Gurt in u über der Unterkante, oberster in o unter der Oberkante der Schalung.
// Die Gurte dazwischen: Abstände nach oben gleich oder grösser (unten ist der Druck am grössten), auf 5 cm gerundet,
// so gewählt, dass die grösste Gurtkraft möglichst klein wird. Suche in zwei Schritten:
//   1. y_i = u + (H_S − o − u)·t_i^k mit t_i = (i − 1)/(n − 1), k von 1 bis 3 (k > 1: unten dichter)
//   2. Gurt um Gurt auf dem 5-cm-Raster verschieben, solange die grösste Kraft kleiner wird (Abstände ≥ 0.2 m und
//      nach oben nicht kleiner werdend, keine negative Lagerkraft)
// Lagerkräfte exakt aus dem Durchlaufträger (Knoten an Enden, Gurten und Knicken des Druckbilds genügen).
export const AUTO_GAP = 0.2;
export function autoGurts(profile, top, { n, bottom, top: below }) {
  const y0 = round6(bottom);
  const y1 = round6(top - below);
  if (n === 2) return [y0, y1];
  const load = profile.map((p) => ({ s: p.y, q: p.p }));
  const snap = (y) => round6(Math.round(y / 0.05) * 0.05);
  const cost = (ys) => {
    for (let i = 1; i < n; i++) if (ys[i] - ys[i - 1] < AUTO_GAP - 1e-9) return Infinity;
    const b = solveBeam({ length: top, supports: ys, load, maxElement: top, reactionsOnly: true });
    if (!b.ok) return Infinity;
    const R = b.reactions.map((x) => x.R);
    if (R.some((x) => x < -1e-9)) return Infinity;
    return Math.max(...R) + 1e-6 * R.reduce((sum, x) => sum + x * x, 0);
  };
  const place = (k) => Array.from({ length: n }, (_, i) => (i === 0 ? y0 : i === n - 1 ? y1 : snap(y0 + (y1 - y0) * ((i / (n - 1)) ** k))));
  let ys = place(1);
  let best = cost(ys);
  for (let k = 1.02; k <= 3 + 1e-9; k += 0.02) {
    const trial = place(k);
    const c = cost(trial);
    if (c < best - 1e-9) {
      best = c;
      ys = trial;
    }
  }
  const rising = (t) => {
    for (let i = 2; i < n; i++) if (t[i] - t[i - 1] < t[i - 1] - t[i - 2] - 1e-9) return false;
    return true;
  };
  for (let sweep = 0; sweep < 20; sweep++) {
    let moved = false;
    for (let i = 1; i < n - 1; i++) {
      for (let y = snap(ys[i - 1] + AUTO_GAP); y <= ys[i + 1] - AUTO_GAP + 1e-9; y = round6(y + 0.05)) {
        if (Math.abs(y - ys[i]) < 1e-9) continue;
        const trial = [...ys];
        trial[i] = y;
        if (!rising(trial)) continue;
        const c = cost(trial);
        if (c < best - 1e-9) {
          best = c;
          ys = trial;
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
  return ys;
}

// Ganze Rechnung „Schalungsdruck“. model: siehe model.js. Liefert { ok, errors, warnings, ... }
export function computeFormwork(model) {
  const p = model.pressure;
  const H = p.H;
  const top = Math.max(H, p.top || H);
  const out = { H, top, warnings: [] };
  const needsRate = p.method === 'din' || p.method === 'es';
  if (needsRate) {
    out.plan = { ...p.plan, A: planArea(p.plan) };
    out.rate = riseRate(p.rate, out.plan.A, H);
  }
  const gamma = p.method === 'liquid' ? p.liquid.gamma : p.gamma;
  const level = p.method === 'liquid' ? p.liquid.level : H;
  out.pressure = maxPressure({ method: p.method, H, gamma, v: out.rate ? out.rate.v : NaN, din: p.din, es: p.es, liquid: { level } });
  out.profile = pressureProfile(out.pressure, H, top);
  out.resultants = profileResultants(out.profile);

  // Warnungen zum Gültigkeitsbereich
  const pr = out.pressure;
  if (p.method === 'din') {
    if (!isFlowing(pr.cls) && pr.v > DIN_V_MAX + 1e-9) out.warnings.push({ key: 'vMax', v: pr.v });
    if (!isFlowing(pr.cls) && H > DIN_H_MAX + 1e-9) out.warnings.push({ key: 'hMax', H });
    if (pr.k1.how === 'below') out.warnings.push({ key: 'tEBelow', tE: pr.k1.tE });
    if (pr.k1.how === 'above') out.warnings.push({ key: 'tEAbove', tE: pr.k1.tE });
    if (pr.hE < H - 1e-9) out.warnings.push({ key: 'wander', hE: pr.hE });
    if (pr.temp && pr.temp.capped) out.warnings.push({ key: 'tempCap' });
  }
  if (p.method === 'es' && (pr.k.how === 'below' || pr.k.how === 'above')) out.warnings.push({ key: 'esTemp', temp: p.es.temp });
  if (pr.capped) out.warnings.push({ key: 'capped' });

  // Durchlaufträger je m Wandlänge: Last = Druckbild, Stützen = Gurte (eingegeben oder automatisch gelegt)
  const sys = model.system;
  const gurts = sys.gurtMode === 'auto' ? autoGurts(out.profile, top, sys.auto) : [...sys.gurts].sort((a, b) => a - b);
  out.gurts = gurts;
  if (sys.gurtMode === 'auto') out.gurtAuto = { ...sys.auto };
  const load = out.profile.map((pt) => ({ s: pt.y, q: pt.p }));
  const beam = solveBeam({ length: top, supports: gurts, load });
  out.beam = beam;
  if (!beam.ok) return { ...out, ok: false, error: beam.error };
  out.reactions = beam.reactions.map((r, i) => ({ ...r, name: gurtName(i) }));
  out.Rmax = out.reactions.reduce((m, r) => Math.max(m, r.R), 0);
  out.Rmin = out.reactions.reduce((m, r) => Math.min(m, r.R), Infinity);
  if (out.Rmin < -1e-9) out.warnings.push({ key: 'negativeReaction' });
  out.overhangBottom = gurts[0];
  out.overhangTop = top - gurts[gurts.length - 1];

  // Lage in der Ansicht: Anker je Gurt (Wand: verteilt über L, Stütze: aussen an beiden Enden), Stützböcke, Träger
  const plan = model.pressure.plan;
  out.column = plan.kind === 'column';
  out.length = planLength(plan);
  if (sys.kind === 'double') {
    if (out.column) {
      out.ties = columnTieDesign(out.reactions, sys.tie, out.length);
      out.tieRow = { n: 2, xs: [-COLUMN_TIE_CLEAR, out.length + COLUMN_TIE_CLEAR], column: true, L: out.length };
    } else {
      out.ties = tieDesign(out.reactions, sys.tie);
      out.tieRow = spreadPoints(out.length, out.ties.a);
    }
    out.tieCount = (out.column ? 4 : out.tieRow.n) * gurts.length; // Stütze: je Gurtlage zwei Anker in jeder Richtung
  } else {
    out.brace = braceDesign(out.reactions, sys.brace);
    out.braceRow = spreadPoints(out.length, out.brace.e);
  }
  const aT = model.members && model.members.beam.spacing > 0 ? model.members.beam.spacing : 0.4;
  out.beamRow = spreadPoints(out.length, aT);

  if (model.members && model.members.on) out.members = memberChecks(out, model.members, sys);
  out.ok = true;
  return out;
}

export const gurtName = (i) => String.fromCharCode(65 + i); // A, B, C …

// Anker der zweihäuptigen Wand: Abstand aus der Tragkraft (Gebrauchslast, charakteristisch verglichen) oder Kräfte
// bei vorgegebenem Abstand. tie: { type, F (eigene), spacingMode: 'calc' | 'given', spacing }
export function tieDesign(reactions, tie) {
  const F = tie.type === 'custom' ? tie.F : TIES[tie.type].F;
  const rows = reactions.map((r) => {
    const aReq = r.R > 1e-9 ? F / r.R : Infinity;
    return { name: r.name, R: r.R, aReq };
  });
  const governing = rows.reduce((g, r) => (r.aReq < g.aReq ? r : g), rows[0]);
  const aChosen = tie.spacingMode === 'given' ? tie.spacing : roundDown(governing.aReq, 0.05);
  for (const r of rows) {
    r.Z = r.R * aChosen;
    r.eta = r.Z / F;
  }
  return { F, rows, governing, aReq: governing.aReq, a: aChosen, mode: tie.spacingMode, etaMax: Math.max(...rows.map((r) => r.eta)) };
}

// Anker einer Stützenschalung: je Gurt und Richtung zwei Anker aussen neben dem Beton; die Gurtkraft R (je m) wirkt
// auf der Breite w der Stütze (breitere Seite), jeder Anker trägt die Hälfte: Z = R·w/2.
export function columnTieDesign(reactions, tie, w) {
  const F = tie.type === 'custom' ? tie.F : TIES[tie.type].F;
  const rows = reactions.map((r) => ({ name: r.name, R: r.R, Z: (r.R * w) / 2, eta: (r.R * w) / 2 / F }));
  const governing = rows.reduce((g, r) => (r.eta > g.eta ? r : g), rows[0]);
  return { F, rows, governing, column: true, w, mode: 'column', etaMax: governing.eta };
}

// Stützbock der einhäuptigen Wand: Pfosten mit den Gurtkräften, Strebe von der Höhe h_d zum Fusspunkt im
// Abstand b hinter dem Pfosten, Anker am Pfostenfuss (Zug und Schub), hinten Druck auf die Platte.
// brace: { hd, b, anchorF, spacingMode: 'calc' | 'given', spacing }
// Je m Wand: M = Σ R_i·y_i (Kippmoment um den Fuss), S_h = M/h_d, S = S_h·√(b² + h_d²)/b, Z = M/b (Ankerzug =
// Druck hinten), H = Σ R_i (Schub am Anker).
export function braceDesign(reactions, brace) {
  const M = reactions.reduce((s, r) => s + r.R * r.s, 0);
  const H = reactions.reduce((s, r) => s + r.R, 0);
  const { hd, b } = brace;
  const len = Math.hypot(b, hd);
  const Sh = M / hd;
  const S = (Sh * len) / b;
  const Z = M / b;
  const D = Z;
  const eReq = Z > 1e-9 ? brace.anchorF / Z : Infinity;
  const e = brace.spacingMode === 'given' ? brace.spacing : roundDown(eReq, 0.05);
  const per = { M: M * e, H: H * e, Sh: Sh * e, S: S * e, Z: Z * e, D: D * e };
  const above = reactions.filter((r) => r.s > hd + 1e-9).map((r) => r.name);
  return { M, H, hd, b, len, alpha: (Math.atan2(hd, b) * 180) / Math.PI, Sh, S, Z, D, eReq, e, mode: brace.spacingMode, per, eta: per.Z / brace.anchorF, anchorF: brace.anchorF, above };
}

// Bauteilnachweise. Einwirkung: σ mal γ_F (Bemessung), Durchbiegung mit dem charakteristischen Druck.
// members: { gammaF, sheet: { t, fm, fv, E, spacing }, beam: { type: 'h20' | 'timber' | 'custom', … , spacing },
//            waler: { profile, count, fyk, gammaM }, wLimit }
export function memberChecks(fw, m, sys) {
  const gF = m.gammaF;
  const sigma = fw.pressure.sigma;
  const out = { gammaF: gF, sigma, sigmaD: gF * sigma };

  // Schalhaut: Streifen 1 m, Spannweite = Trägerabstand; M als Einfeldträger, V als Zweifeldträger (1.25·q·l/2)
  const sh = m.sheet;
  const l1 = m.beam.spacing;
  const t = sh.t / 1000; // m
  const qd = gF * sigma; // kN/m je m
  const sheet = { l: l1, t, qk: sigma, qd };
  sheet.M = (qd * l1 * l1) / 8;
  sheet.V = (1.25 * qd * l1) / 2;
  sheet.W = (1 * t * t) / 6; // m³/m
  sheet.A = 1 * t;
  sheet.I = (1 * t * t * t) / 12;
  sheet.sigmaM = sheet.M / sheet.W / 1000; // N/mm²
  sheet.tau = (1.5 * sheet.V) / sheet.A / 1000;
  sheet.EI = sh.E * 1000 * sheet.I; // kNm²
  sheet.w = (5 * sigma * l1 ** 4) / (384 * sheet.EI); // m
  sheet.etaM = sheet.sigmaM / sh.fm;
  sheet.etaV = sheet.tau / sh.fv;
  out.sheet = sheet;

  // Träger: Durchlaufträger über die Gurte mit dem echten Druckbild, Last σ·a
  const bm = m.beam;
  let MRd;
  let VRd;
  let EI;
  if (bm.type === 'h20') ({ MRd, VRd, EI } = H20);
  else if (bm.type === 'timber') {
    const b = bm.b / 1000;
    const h = bm.h / 1000;
    MRd = (bm.fm * 1000 * b * h * h) / 6;
    VRd = (bm.fv * 1000 * b * h) / 1.5;
    EI = (bm.E * 1000 * b * h ** 3) / 12;
  } else ({ MRd, VRd, EI } = bm);
  const load = fw.profile.map((pt) => ({ s: pt.y, q: pt.p * l1 }));
  const bk = solveBeam({ length: fw.top, supports: fw.gurts, load, EI });
  const beam = { a: l1, MRd, VRd, EI, ok: bk.ok };
  if (bk.ok) {
    beam.Mk = Math.max(bk.Mmax.value, -bk.Mmin.value);
    beam.MkAt = bk.Mmax.value >= -bk.Mmin.value ? bk.Mmax : bk.Mmin;
    beam.MField = bk.Mmax;
    beam.MSupport = bk.Mmin;
    beam.Vk = bk.Vmax.value;
    beam.VAt = bk.Vmax.s;
    beam.Md = gF * beam.Mk;
    beam.Vd = gF * beam.Vk;
    beam.w = bk.wmax.value;
    beam.wAt = bk.wmax.s;
    beam.etaM = beam.Md / MRd;
    beam.etaV = beam.Vd / VRd;
    beam.solution = bk;
    beam.R = bk.reactions; // je Träger
  }
  out.beam = beam;

  // Gurt: Spannweite = Ankerabstand (zweihäuptig) bzw. Stützbockabstand (einhäuptig); Last = grösste Gurtkraft je m
  const wl = m.waler;
  // Stütze: Spannweite zwischen den Ankern aussen (w + 2·Randabstand), Last vereinfacht auf der ganzen Länge
  const span = sys.kind === 'double' ? (fw.ties.column ? fw.length + 2 * COLUMN_TIE_CLEAR : fw.ties.a) : fw.brace.e;
  const prof = U_PROFILES[wl.profile];
  const n = wl.count;
  const qk = fw.Rmax;
  const qdW = gF * qk;
  const waler = { l: span, qk, qd: qdW, profile: wl.profile, n, prof };
  waler.M = (qdW * span * span) / 8;
  waler.V = (1.25 * qdW * span) / 2;
  waler.I = n * prof.I; // cm⁴
  waler.W = n * prof.W; // cm³
  waler.S = n * prof.S; // cm³
  waler.t = n * prof.s; // mm
  waler.fyd = wl.fyk / wl.gammaM;
  waler.tauRd = waler.fyd / Math.sqrt(3);
  waler.sigma = (waler.M * 1e6) / (waler.W * 1e3); // N/mm²: kNm → Nmm, cm³ → mm³
  waler.tau = (waler.V * 1e3 * waler.S * 1e3) / (waler.I * 1e4 * waler.t); // N/mm²
  waler.sigmaV = Math.sqrt(waler.sigma ** 2 + 3 * waler.tau ** 2);
  waler.EI = (E_STEEL * 1000 * waler.I * 1e-8); // kNm²
  waler.w = (5 * qk * span ** 4) / (384 * waler.EI);
  waler.etaM = waler.sigma / waler.fyd;
  waler.etaV = waler.tau / waler.tauRd;
  waler.etaVM = waler.sigmaV / waler.fyd;
  out.waler = waler;

  // Ebenheit: Summe der Durchbiegungen gegen das zulässige Stichmass
  const wSum = sheet.w + (beam.ok ? beam.w : 0) + waler.w;
  out.flatness = { wSum, limit: m.wLimit / 1000, eta: wSum / (m.wLimit / 1000) };
  out.etaMax = Math.max(sheet.etaM, sheet.etaV, beam.etaM || 0, beam.etaV || 0, waler.etaM, waler.etaV, waler.etaVM, out.flatness.eta);
  return out;
}
