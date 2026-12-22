// Schaler – Schalungssystem: Lagerkräfte an den Gurten, Anker (zweihäuptig), Stützbock (einhäuptig) und
// Bauteilnachweise (Schalhaut, Träger, Gurt). Rechenkern ohne DOM.
import { maxPressure, pressureProfile, profileResultants, riseRate, isFlowing, DIN_V_MAX, DIN_H_MAX } from './pressure.js';
import { solveBeam } from './beam.js';
import { TIES, beamValues, anchorCapacity, BRACE_FRAMES, frameEmax, frameRow, framePmax, PANELS, panelStack, usesPanel, panelTieRow, panelTies, lyingTieRow, walerCross, isDokaWaler, dokaWalerRows, layoutTies, evenTies, walerByElement } from './catalog.js';

// Ankerstäbe, Träger, Gurtprofile, Stützböcke und Dübel stehen im Herstellerkatalog (catalog.js)
export { TIES };

// Holzschalungsträger H 20 wie in der Musterlösung 4.1: zul M = 5 kNm und zul Q = 11 kN mal 1.5
export const H20 = { MRd: 7.5, VRd: 16.5, EI: 450 };
export const E_STEEL = 210000; // N/mm²

const roundDown = (value, step) => Math.round(Math.floor(value / step + 1e-9) * step * 1e6) / 1e6;
const round6 = (v) => Math.round(v * 1e6) / 1e6;

// Grundriss für die Steiggeschwindigkeit: Wand L × d oder Stütze a × b
export function planArea(plan) {
  return plan.kind === 'column' ? plan.a * plan.b : plan.L * plan.d;
}

// Länge der Schalung in der Ansicht: Wand L, Stütze die breitere Seite
export const planLength = (plan) => (plan.kind === 'column' ? Math.max(plan.a, plan.b) : plan.L);

// Abstand der Ankerstäbe von der Stützenkante: Spannweite des Gurts ℓ = w + 2·0.20 m wie in der Musterlösung
// Aufgabe 4.1 (Stütze 50 cm, Säulenriegel ℓ = 90 cm); die Anker sitzen aussen an den Ecken, wo sich die Gurte kreuzen
export const COLUMN_TIE_CLEAR = 0.2;

// Stellen gleichmässig über eine Länge L verteilen (Anker je Gurt, Stützböcke, Träger), jede Stelle mit höchstens
// amax Einflussbreite: n = ⌈L/amax⌉ Stellen im Abstand s, Randabstand r = (L − (n − 1)·s)/2 auf beiden Seiten.
// s = L/n auf 5 cm abgerundet; wird dadurch der Rand zu breit (r + s/2 > amax), auf 1 cm, sonst genau L/n.
// Einflussbreite: innen s, am Rand r + s/2 (beides ≤ amax).
// minN: kleinste Anzahl (Anker je Gurt, Böcke je Wand: 2, sonst dreht die Schalung um die eine Stelle)
export function spreadPoints(L, amax, minN = 1) {
  if (!(amax > 0) || !Number.isFinite(amax)) throw new RangeError(`spreadPoints: Einflussbreite ${amax}`);
  const nNeed = Math.max(1, Math.ceil(L / amax - 1e-9));
  const n = Math.max(minN, nNeed);
  if (n > nNeed) {
    // kürzer als nötig: Stellen gleichmässig, je eine halbe Teilung vom Ende
    const s = round6(L / n);
    return { n, s, r: round6(s / 2), xs: Array.from({ length: n }, (_, i) => round6(s / 2 + i * s)), edge: s, width: s, step: 0, L, amax, raised: true };
  }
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
// Kleinster sinnvoller Anker- bzw. Bockabstand: darunter meldet computeAll einen Eingabefehler (zu schwacher Anker)
export const MIN_SPACING = 0.05;
function tooClose(out, path, design) {
  out.tooClose = { path, design };
  return out;
}

export function computeFormwork(model) {
  const p = model.pressure;
  const H = p.H;
  // Rahmenschalung: Höhe und Ankerlagen aus den Elementen des Herstellers
  const panelData = usesPanel(model) ? PANELS[model.system.panel.type] : null;
  const stack = panelData ? panelStack(panelData, model.system.panel.stack, H) : null;
  // H_S nur aus dem sichtbaren Feld (Frischbeton, Trägerschalung); Flüssigkeit: H ist die Schalungshöhe
  const top = stack ? stack.h : Math.max(H, (p.method !== 'liquid' && p.top) || H);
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
    if (pr.vOut) out.warnings.push({ key: 'vMax', v: pr.v, hydro: pr.hydro });
    // H > 10 m, t_E > 20 h: weitergerechnet und gewarnt – gilt ohnehin γ·H, liegt das Ergebnis auf der sicheren Seite (RA4)
    const exact = !pr.vOut && !pr.capped;
    if (exact && !isFlowing(pr.cls) && H > DIN_H_MAX + 1e-9) out.warnings.push({ key: 'hMax', H });
    if (pr.k1.how === 'below') out.warnings.push({ key: 'tEBelow', tE: pr.k1.tE });
    if (exact && pr.k1.how === 'above') out.warnings.push({ key: 'tEAbove', tE: pr.k1.tE });
    // σ = γ·H (über 7 m/h oder gekappt): das Druckbild ist schon ganz hydrostatisch, das Wandern ändert nichts (Ä-8)
    if (exact && pr.hE < H - 1e-9) out.warnings.push({ key: 'wander', hE: pr.hE });
    if (pr.temp && pr.temp.capped) out.warnings.push({ key: 'tempCap', dT: pr.temp.dT });
  }
  if (p.method === 'es' && (pr.k.how === 'below' || pr.k.how === 'above')) out.warnings.push({ key: 'esTemp', temp: p.es.temp });
  if (pr.capped) out.warnings.push({ key: 'capped', raw: pr.raw, hydro: pr.hydro, outside: p.method === 'din' && ((!isFlowing(pr.cls) && H > DIN_H_MAX + 1e-9) || pr.k1.how === 'above') });

  // Durchlaufträger je m Wandlänge: Last = Druckbild, Stützen = Gurte (eingegeben oder automatisch gelegt)
  const sys = model.system;
  const gurts = stack ? [...stack.z] : sys.gurtMode === 'auto' ? autoGurts(out.profile, top, sys.auto) : [...sys.gurts].sort((a, b) => a - b);
  out.gurts = gurts;
  if (!stack && sys.gurtMode === 'auto') out.gurtAuto = { ...sys.auto };
  if (stack) {
    // Rahmenschalung: der Druck darf den zulässigen Frischbetondruck des Systems nicht überschreiten; das Element
    // trägt ihn zu den Ankerlagen (vereinfacht als Durchlaufträger über die Ankerlagen)
    out.panel = { ...panelData, id: sys.panel.type, stack, auto: sys.panel.stack === 'auto', eta: out.pressure.sigma / panelData.pzul };
  }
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
  // Rahmenschalung mit liegender Aufstockung: deren Anker sitzen an den Stellen der liegenden Elemente
  if (out.panel && out.panel.stack.levels.some((l) => l.lying)) out.lyingRow = lyingTieRow(out.length, out.panel.lying);
  // Gurt je Element (Riegel mit festen Ankerstellen): Anker an den Stellen der Riegel, Ankerkraft aus dem Riegel
  if (walerByElement(model)) out.walerElement = walerElement(model.members.waler, out.length);
  const tieIn = out.walerElement ? { ...sys.tie, spacingMode: 'given', spacing: out.walerElement.aEff } : panelTie(sys.tie, out.panel);
  const rowOf = (a) => (out.panel ? panelTies(out.length, out.panel) : out.walerElement ? elementTieRow(out.length, out.walerElement) : spreadPoints(out.length, a, 2));
  if (sys.kind === 'back') {
    // einhäuptig, rückverankert: Anker durch Schalung und Frischbeton in einen Dübel im Fels oder Bestand
    out.back = anchorCapacity(sys.back.base, tieBar(sys.tie));
    out.ties = tieDesign(out.reactions, tieIn, out.back.F);
    if (out.ties.a < MIN_SPACING) return tooClose(out, 'system.back.base', out.ties);
    out.tieRow = rowOf(out.ties.a);
    out.tieCount = tieCount(out, gurts);
  } else if (sys.kind === 'double') {
    if (out.column) {
      out.ties = columnTieDesign(out.reactions, sys.tie, out.length);
      out.tieRow = { n: 2, xs: [-COLUMN_TIE_CLEAR, out.length + COLUMN_TIE_CLEAR], column: true, L: out.length };
    } else {
      out.ties = tieDesign(out.reactions, tieIn);
      if (out.ties.a < MIN_SPACING) return tooClose(out, sys.tie.type === 'custom' ? 'system.tie.F' : 'system.tie.type', out.ties);
      out.tieRow = rowOf(out.ties.a);
    }
    out.tieCount = out.column ? 4 * gurts.length : tieCount(out, gurts); // Stütze: je Gurtlage zwei Anker in jeder Richtung
  } else {
    const brace = resolveBrace(sys.brace);
    // Einflussbreite je Bock höchstens wie in der Belastungstabelle des Herstellers
    brace.emax = frameEmax(brace.frameData, H, out.pressure.sigma);
    brace.outside = !!brace.emax && !frameRow(brace.frameData, H, out.pressure.sigma);
    brace.pmax = framePmax(brace.frameData, H); // p_max nach der Tabellenzeile der Höhe H (RA3)
    out.brace = braceDesign(out.reactions, brace);
    if (out.brace.e < MIN_SPACING) return tooClose(out, sys.brace.anchor === 'custom' ? 'system.brace.anchorF' : 'system.brace.anchor', out.brace);
    out.braceRow = spreadPoints(out.length, out.brace.e, 2);
    // Grenzen des Herstellers als Nachweis, nicht nur als Hinweis (Prüfrunde 14.12.): Frischbetondruck bis p_max,
    // vorgegebener Bockabstand bis zur grössten Einflussbreite der Belastungstabelle
    const fd = out.brace.frame;
    const lim = [];
    const pLim = out.brace.pmax;
    if (fd && pLim) lim.push({ kind: 'p', eta: out.pressure.sigma / pLim, value: out.pressure.sigma, max: pLim, byH: !!fd.pmax && pLim < fd.pmax - 1e-9, H });
    if (out.brace.emax && out.brace.mode === 'given') lim.push({ kind: 'e', eta: out.brace.e / out.brace.emax, value: out.brace.e, max: out.brace.emax });
    out.brace.limit = lim.length ? { parts: lim, eta: Math.max(...lim.map((x) => x.eta)) } : null;
  }
  // Ansicht: Träger im Abstand a_T bzw. Elementstösse der Rahmenschalung (Standardbreite, Rest am Ende)
  if (out.panel) {
    const tr = panelTieRow(out.length, out.panel.w);
    out.panelRow = { w: tr.w, n: tr.nE, xs: tr.joints };
    out.beamRow = { n: 0, xs: [] };
    out.members = null; // Rahmenschalung: Schalhaut und Rahmen nach Unterlage des Herstellers (p ≤ p_zul)
    // mit Stützböcken: Riegel auf Höhe der Ankerlagen der Elemente (dort ist das Element nach der Unterlage gelagert)
    // tragen die Lagerkräfte zu den Böcken; nachgewiesen wie der Gurt der Trägerschalung über den Bockabstand e
    if (out.brace) {
      out.panelWaler = walerCheck(out, model.members);
      spacingByWaler(out, model, rowOf);
    }
  } else {
    const aT = model.members && model.members.beam.spacing > 0 ? model.members.beam.spacing : 0.4;
    out.beamRow = spreadPoints(out.length, aT);
    out.members = memberChecks(out, model.members, sys); // Schalungsteile unter der Skizze: immer nachgewiesen
    spacingByWaler(out, model, rowOf);
  }
  out.ok = true;
  return out;
}

// Abstand „rechnen“ (Anker a bzw. Stützbock e): Der Gurt (bei Rahmenschalung der Riegel) spannt über diesen Abstand,
// sein Moment wächst mit a², die Durchbiegung mit a⁴. Hält er mit dem Abstand aus Anker bzw. Bock nicht (Biegung,
// Schub, Vergleich; mit Trägerschalung auch die Ebenheit Σ w ≤ s_zul), gilt der grösste kleinere Abstand in
// 5-cm-Schritten, bei dem alles hält – schrittweise von oben, weil die Randfelder das Ergebnis nicht gleichmässig
// ändern (Prüfrunde 12.12.: a = 1.45 m gab 101 %, a = 1.50 m 92 %). Die Ebenheit zählt nur, wenn Schalhaut und
// Träger allein noch unter s_zul bleiben (sonst hilft kein kleinerer Abstand). Unter WALER_A_MIN wird nicht gesucht.
export const WALER_A_MIN = 0.3;
const A_SEARCH_MAX = 30; // m
function spacingByWaler(out, model, rowOf) {
  const sys = model.system;
  const m = model.members;
  const tie = !!(out.ties && !out.ties.column && !out.walerElement && !out.panel && sys.tie.spacingMode === 'calc');
  const brace = !!(out.brace && sys.brace.spacingMode === 'calc');
  if (!m || (!tie && !brace)) return;
  const mem = out.members;
  const rest = mem ? mem.sheet.w + (mem.beam.ok ? mem.beam.w : 0) : null;
  const wLim = m.wLimit / 1000;
  const flat = !!mem && rest < wLim - 1e-12;
  const trial = (a) => (tie ? { ...out, ties: { ...out.ties, a }, tieRow: rowOf(a) } : { ...out, brace: { ...out.brace, e: a }, braceRow: spreadPoints(out.length, a, 2) });
  const state = (fw) => {
    const w = walerCheck(fw, m);
    const etaW = Math.max(w.etaM, w.etaV, w.etaVM);
    const etaF = flat ? (rest + w.w) / wLim : 0;
    const by = [];
    if (etaW > 1 + 1e-9) by.push('waler');
    if (etaF > 1 + 1e-9) by.push('flatness');
    return { etaW, etaF, by };
  };
  const a0 = tie ? out.ties.a : out.brace.e;
  const s0 = state(out);
  if (!s0.by.length) return;
  let above = s0;
  let a = null;
  // Suche höchstens ab A_SEARCH_MAX: bei sehr grosser Ankertragkraft (a0 = F/R) sonst zehntausende Schritte (RA-1)
  const aTop = Math.min(a0, A_SEARCH_MAX);
  for (let k = aTop < a0 ? 0 : 1; aTop - 0.05 * k >= WALER_A_MIN - 1e-9; k++) {
    const ak = round6(aTop - 0.05 * k);
    const sk = state(trial(ak));
    if (!sk.by.length) {
      a = ak;
      break;
    }
    above = sk;
  }
  // by: was beim nächstgrösseren Schritt (ohne Lösung: beim kleinsten) noch nicht hielt; etaW0, etaF0: Auslastung bei a0
  const info = { a0, a, by: above.by, etaW0: s0.etaW, etaF0: flat ? s0.etaF : null, min: WALER_A_MIN, panel: !!out.panel };
  if (a !== null) {
    if (tie) {
      out.ties = tieAt(out.ties, a);
      out.tieRow = rowOf(a);
      out.tieCount = tieCount(out, out.gurts);
    } else {
      out.brace = braceAt(out.brace, a);
      out.braceRow = spreadPoints(out.length, a, 2);
    }
    if (mem) out.members = memberChecks(out, m, sys);
    else out.panelWaler = walerCheck(out, m);
  }
  if (tie) out.ties.byWaler = info;
  else out.brace.byWaler = info;
}

// Anker bzw. Bock mit kleinerem Abstand: Kräfte je Stelle im Verhältnis (alle linear in a bzw. e)
function tieAt(ties, a) {
  const rows = ties.rows.map((r) => (r.own ? r : { ...r, a, Z: r.R * a, eta: (r.R * a) / ties.F }));
  return { ...ties, rows, a, etaMax: Math.max(...rows.map((r) => r.eta)) };
}
function braceAt(b, e) {
  const k = e / b.e;
  const per = Object.fromEntries(Object.entries(b.per).map(([key, v]) => [key, v * k]));
  return { ...b, e, per, eta: per.FA / b.anchorF };
}

export const gurtName = (i) => String.fromCharCode(65 + i); // A, B, C …

// Stabrechnung eines Riegels mit q = 1 kN/m über seine Anker (Kragarme an beiden Enden): Lagerkräfte je kN/m,
// grösstes Moment, Querkraft und Durchbiegung (diese mit EI [kNm²])
function walerUnit(len, xs, EI) {
  if (xs.length === 1) {
    // ein Anker in der Mitte: zwei Kragarme
    const c = len / 2;
    return { R: [len], M: (c * c) / 2, V: c, w: c ** 4 / (8 * EI), Mfield: 0, Msupport: (c * c) / 2 };
  }
  const bk = solveBeam({ length: len, supports: xs, load: [{ s: 0, q: 1 }, { s: len, q: 1 }], EI });
  return { R: bk.reactions.map((r) => r.R), M: Math.max(bk.Mmax.value, -bk.Mmin.value), Mfield: bk.Mmax.value, Msupport: -bk.Mmin.value, V: bk.Vmax.value, w: bk.wmax.value };
}

// Gurt je Element entlang der Wand der Länge L: Riegel der Länge ℓ ab dem linken Ende, der letzte als Ausgleich
// kürzer. Doka: Riegel nach der Zeile layout der Tabelle (Ankerkraft je kN/m: N_R,k / q_R,k). Sonst ties Anker je
// Riegel mit dem Kragarm c, die Felder gleich. Ausgleich ab ℓ/2 mit allen Ankern anteilig, darunter mit so vielen
// Ankern in gleichem Abstand (Rand halber Abstand), dass jeder höchstens so viel Riegel trägt wie im Standardriegel
// im Mittel. aEff: grösste Ankerkraft je kN/m Gurtkraft aus Standardriegel und Ausgleich.
export function walerElement(w, L) {
  let std;
  if (isDokaWaler(w.profile)) {
    const row = dokaWalerRows(w.profile).find((r) => Math.abs(r.len - w.length) < 1e-9 && r.layout === w.layout);
    if (!row) return null;
    const { xs, len } = layoutTies(row.layout);
    std = { doka: true, len, xs, n: xs.length, layout: row.layout, qR: row.qR, NR: row.NR, a: row.NR / row.qR, unit: walerUnit(len, xs, 1) };
  } else {
    const cross = walerCross(w.profile, w.count);
    const EI = E_STEEL * 1000 * cross.I * 1e-8; // kNm²
    const xs = evenTies(w.length, w.ties, w.edge);
    std = { doka: false, len: w.length, xs, n: xs.length, c: w.edge, EI, unit: walerUnit(w.length, xs, EI) };
    std.a = Math.max(...std.unit.R);
  }
  const nE = Math.max(1, Math.ceil(L / std.len - 1e-9));
  const lastLen = round6(L - (nE - 1) * std.len);
  let last = null;
  if (lastLen < std.len - 1e-6) {
    let xs;
    if (lastLen >= std.len / 2 - 1e-9) xs = std.xs.map((x) => round6((x * lastLen) / std.len));
    else {
      const k = Math.max(1, Math.min(std.n, Math.ceil((std.n * lastLen) / std.len - 1e-9)));
      xs = Array.from({ length: k }, (_, i) => round6(((i + 0.5) * lastLen) / k));
    }
    const unit = walerUnit(lastLen, xs, std.doka ? 1 : std.EI);
    last = { len: lastLen, xs, n: xs.length, unit, a: Math.max(...unit.R) };
  }
  const aEff = Math.max(std.a, last ? last.a : 0);
  return { ...std, nE, last, aEff, L };
}

// Ankerstellen der Wand bei Gurten je Element: Riegel der Länge ℓ ab dem linken Ende, je Riegel seine Anker
export function elementTieRow(L, we) {
  const xs = [];
  const parts = [];
  for (let k = 0; k < we.nE; k++) {
    const x0 = k * we.len;
    const isLast = k === we.nE - 1 && we.last;
    const len = isLast ? we.last.len : we.len;
    parts.push([round6(x0), round6(x0 + len)]);
    for (const x of isLast ? we.last.xs : we.xs) xs.push(round6(x0 + x));
  }
  return { n: xs.length, nE: we.nE, len: we.len, perElement: we.n, xs, parts, joints: parts.slice(1).map((q) => q[0]), L, element: true, last: we.last };
}

// Rahmenschalung: Ankerabstand fest = Elementbreite nach Unterlage (die Ankerkraft wird geprüft, nicht der Abstand
// gesucht); Ankerlagen in liegenden Elementen mit Einflussbreite len/2 (zwei Anker je liegendem Element)
const panelTie = (tie, panel) => (panel ? { ...tie, spacingMode: 'given', spacing: panel.a, levelA: panel.stack.levels.map((l) => (l.lying ? panel.lying.len / 2 : panel.a)), levelOwn: panel.stack.levels.map((l) => l.lying) } : tie);

// Anzahl Anker der Wand: je Lage die Stellen der Reihe (liegende Lagen: Reihe der liegenden Elemente)
function tieCount(out, gurts) {
  const levels = out.panel ? out.panel.stack.levels : null;
  return gurts.reduce((n, _, i) => n + (levels && levels[i] && levels[i].lying ? out.lyingRow.n : out.tieRow.n), 0);
}

// Ankerstab aus der Eingabe: Katalog oder eigene Tragkraft
export const tieBar = (tie) => (tie.type === 'custom' ? { name: null, F: tie.F, d: null } : TIES[tie.type]);

// Stützbock aus der Eingabe: Geometrie h_d, b eingegeben (bei einem Bock aus dem Katalog mit b aus dessen
// Belastungstabelle vorbelegt), Tragkraft der Verankerung je Bock aus Anzahl × Tragkraft je Anker (anchor) oder
// eingegeben (anchor = 'custom')
export function resolveBrace(brace) {
  const out = { ...brace };
  const frame = BRACE_FRAMES[brace.frame];
  if (frame) out.frameData = frame;
  // nachgezeichneter Bock: Strebenanschluss h_d aus der Zeichnung des Herstellers
  if (frame && frame.shape) out.hd = frame.shape.hd;
  const cap = anchorCapacity(brace.anchor);
  if (cap) Object.assign(out, { anchorF: brace.count * cap.F, anchorCap: cap, count: brace.count });
  return out;
}

// Anker der zweihäuptigen Wand: Abstand aus der Tragkraft (Gebrauchslast, charakteristisch verglichen) oder Kräfte
// bei vorgegebenem Abstand. tie: { type, F (eigene), spacingMode: 'calc' | 'given', spacing }
export function tieDesign(reactions, tie, Fcap = null) {
  const F = Fcap !== null ? Fcap : tieBar(tie).F;
  const rows = reactions.map((r) => {
    const aReq = r.R > 1e-9 ? F / r.R : Infinity;
    return { name: r.name, R: r.R, aReq };
  });
  // Lagen mit eigenem Abstand (liegende Elemente der Rahmenschalung) für sich: a_L,erf gegen a_L
  const own = rows.map((_, i) => !!(tie.levelOwn && tie.levelOwn[i]));
  const minA = (list) => list.reduce((g, r) => (r.aReq < g.aReq ? r : g), list[0]);
  const std = rows.filter((_, i) => !own[i]);
  const governing = minA(std.length ? std : rows);
  const aChosen = tie.spacingMode === 'given' ? tie.spacing : roundDown(governing.aReq, 0.05);
  rows.forEach((r, i) => {
    r.own = own[i];
    r.a = own[i] ? tie.levelA[i] : aChosen;
    r.Z = r.R * r.a;
    r.eta = r.Z / F;
  });
  const lyRows = rows.filter((_, i) => own[i]);
  const lying = lyRows.length ? { governing: minA(lyRows), aReq: minA(lyRows).aReq, a: lyRows[0].a } : null;
  return { F, rows, governing, aReq: governing.aReq, a: aChosen, lying, mode: tie.spacingMode, etaMax: Math.max(...rows.map((r) => r.eta)) };
}

// Anker einer Stützenschalung: je Gurt und Richtung zwei Anker aussen neben dem Beton; die Gurtkraft R (je m) wirkt
// auf der Breite w der Stütze (breitere Seite), jeder Anker trägt die Hälfte: Z = R·w/2.
export function columnTieDesign(reactions, tie, w) {
  const F = tieBar(tie).F;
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
  // Verankerung am Fuss je m Wand, immer schräg (Ankerhülse in der Bodenplatte, Winkel φ): Der Anker nimmt H und Z
  // gemeinsam auf (MEVA STB, Vorbemerkungen „Umlenkkräfte“). Senkrecht gibt es nicht mehr (Nutzer 14.12.2026): Ein
  // senkrechter Anker nimmt nur Z, H bliebe ohne Nachweis, und keine Unterlage der Hersteller zeigt ihn.
  //   Kraftwinkel α = arctan(Z/H); α ≤ φ: F_A = H/cos φ (Rest von Z drückt den Fuss auf die Platte)
  //   α > φ: F_A = √(H² + Z²), der Stab knickt an der Plattenoberkante um β = α − φ → Umlenkkraft U = 2·F_A·sin(β/2)
  const phi = Number.isFinite(brace.anchorAngle) ? brace.anchorAngle : 45;
  const rad = (x) => (x * Math.PI) / 180;
  const alphaF = (Math.atan2(Z, H) * 180) / Math.PI; // Kraftwinkel der Fussresultierenden
  const anchor = { phi, alphaF };
  if (alphaF <= phi + 1e-9) {
    anchor.FA = H / Math.cos(rad(phi));
    anchor.flat = true;
    anchor.press = H * Math.tan(rad(phi)) - Z; // zusätzlicher Druck des Fusses auf die Platte
  } else {
    anchor.FA = Math.hypot(H, Z);
    anchor.beta = alphaF - phi;
    anchor.U = 2 * anchor.FA * Math.sin(rad(anchor.beta) / 2);
    anchor.gamma = 90 - (alphaF + phi) / 2; // Richtung von U über der Waagrechten
    anchor.UV = anchor.U * Math.sin(rad(anchor.gamma));
    anchor.UH = anchor.U * Math.cos(rad(anchor.gamma));
  }
  const eReq = anchor.FA > 1e-9 ? brace.anchorF / anchor.FA : Infinity;
  const eCalc = roundDown(eReq, 0.05);
  const emax = brace.emax || null;
  const e = brace.spacingMode === 'given' ? brace.spacing : emax ? Math.min(eCalc, emax) : eCalc;
  const per = { M: M * e, H: H * e, Sh: Sh * e, S: S * e, Z: Z * e, D: D * e, FA: anchor.FA * e };
  if (anchor.U !== undefined) Object.assign(per, { U: anchor.U * e, UV: anchor.UV * e, UH: anchor.UH * e });
  if (anchor.press !== undefined) per.press = anchor.press * e;
  const above = reactions.filter((r) => r.s > hd + 1e-9).map((r) => r.name);
  return { M, H, hd, b, len, alpha: (Math.atan2(hd, b) * 180) / Math.PI, Sh, S, Z, D, anchor, eReq, eCalc, e, mode: brace.spacingMode, per, eta: per.FA / brace.anchorF, anchorF: brace.anchorF, above, frame: brace.frameData || null, cap: brace.anchorCap || null, count: brace.anchorCap ? brace.count : null, emax, pmax: brace.pmax || null, outside: !!brace.outside, limited: brace.spacingMode !== 'given' && !!emax && eCalc > emax + 1e-9 };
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
  sheet.etaV = sh.fv > 0 ? sheet.tau / sh.fv : null; // ohne freien Schubwert nicht nachgewiesen
  out.sheet = sheet;

  // Träger: Durchlaufträger über die Gurte mit dem echten Druckbild, Last σ·a
  const bm = m.beam;
  let MRd;
  let VRd;
  let EI;
  const cat = beamValues(bm.type);
  if (cat) ({ MRd, VRd, EI } = cat);
  else if (bm.type === 'timber') {
    const b = bm.b / 1000;
    const h = bm.h / 1000;
    MRd = (bm.fm * 1000 * b * h * h) / 6;
    VRd = (bm.fv * 1000 * b * h) / 1.5;
    EI = (bm.E * 1000 * b * h ** 3) / 12;
  } else ({ MRd, VRd, EI } = bm);
  const load = fw.profile.map((pt) => ({ s: pt.y, q: pt.p * l1 }));
  const bk = solveBeam({ length: fw.top, supports: fw.gurts, load, EI });
  const beam = { a: l1, MRd, VRd, EI, ok: bk.ok, cat };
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

  const waler = walerCheck(fw, m);
  out.waler = waler;

  // Ebenheit: Summe der Durchbiegungen gegen das zulässige Stichmass
  const wSum = sheet.w + (beam.ok ? beam.w : 0) + waler.w;
  out.flatness = { wSum, limit: m.wLimit / 1000, eta: wSum / (m.wLimit / 1000) };
  out.etaMax = Math.max(sheet.etaM, sheet.etaV || 0, beam.etaM || 0, beam.etaV || 0, waler.etaM, waler.etaV, waler.etaVM, out.flatness.eta);
  return out;
}

// Gurt bzw. Riegel: Spannweite = Ankerabstand (zweihäuptig) bzw. Stützbockabstand (einhäuptig, auch die Riegel der
// Rahmenschalung auf Höhe ihrer Ankerlagen); Last = grösste Gurtkraft je m. m: Eingabe members (gammaF, waler)
export function walerCheck(fw, m) {
  const gF = m.gammaF;
  const wl = m.waler;
  // Stütze: Spannweite zwischen den Ankern aussen (w + 2·Randabstand), Last vereinfacht auf der ganzen Länge
  // Wand kürzer als zwei Abstände (je Gurt trotzdem zwei Stellen, raised): Spannweite = wirklicher Abstand s < a bzw. e.
  // Mit a spannte der Gurt weiter, als die Wand lang ist (Prüfrunde 12.12.: niedrige Wand, a = 13.5 m bei L = 3 m)
  const row0 = fw.ties ? (fw.ties.column ? null : fw.tieRow) : fw.braceRow;
  const raised = !!(row0 && row0.raised);
  const span = fw.ties && fw.ties.column ? fw.length + 2 * COLUMN_TIE_CLEAR : raised ? row0.s : fw.ties ? fw.ties.a : fw.brace.e;
  const qk = fw.Rmax;
  const qdW = gF * qk;
  const we = fw.walerElement;
  let waler;
  if (we && we.doka) {
    // Doka-Riegel: charakteristische Gurtkraft gegen die zulässige Riegellast der Tabelle; keine Steifigkeit
    // veröffentlicht, darum keine Durchbiegung des Riegels in Σ w
    // Ausgleich am Wandende (nicht in der Tabelle): nur wenn sein Moment je kN/m grösser ist, die Riegellast im
    // Verhältnis der Momente abgemindert
    const eta0 = qk / we.qR;
    const ratio = we.last ? we.last.unit.M / we.unit.M : 0;
    const etaLast = ratio > 1 + 1e-9 ? eta0 * ratio : null;
    const eta = Math.max(eta0, etaLast || 0);
    waler = { element: true, doka: true, l: we.len, len: we.len, layout: we.layout, n: we.n, xs: we.xs, last: we.last, qk, qR: we.qR, NR: we.NR, profile: wl.profile, eta0, ratio, etaLast, eta, etaM: eta, etaV: 0, etaVM: 0, w: 0 };
  } else {
    const cross = walerCross(wl.profile, wl.count);
    waler = { l: we ? we.len : span, qk, qd: qdW, profile: wl.profile, n: cross.n, prof: cross.prof, maker: cross.maker, raised: !we && raised };
    waler.I = cross.I; // cm⁴
    waler.W = cross.W; // cm³
    waler.S = cross.S; // cm³
    waler.t = cross.t; // mm
    waler.EI = (E_STEEL * 1000 * waler.I * 1e-8); // kNm²
    if (we) {
      // je Element: Stabrechnung des Riegels (Kragarme, Felder) mit q_d bzw. q_k; Ausgleichsriegel ebenso, der
      // grössere Wert gilt
      const u = we.last ? { M: Math.max(we.unit.M, we.last.unit.M), V: Math.max(we.unit.V, we.last.unit.V), w: Math.max(we.unit.w, we.last.unit.w) } : we.unit;
      Object.assign(waler, { element: true, len: we.len, c: we.c, ties: we.n, xs: we.xs, unit: we.unit, last: we.last, lastGoverns: !!(we.last && we.last.unit.M > we.unit.M + 1e-12) });
      waler.M = qdW * u.M;
      waler.V = qdW * u.V;
      waler.w = qk * u.w;
    } else {
      waler.M = (qdW * span * span) / 8;
      waler.V = (1.25 * qdW * span) / 2;
      waler.w = (5 * qk * span ** 4) / (384 * waler.EI);
      // Kragarm am Wandende: Randabstand c der äussersten Anker- bzw. Bockstelle (bis a − s/2, also mehr als a/2
      // möglich); grösserer Wert gilt (Prüfrunde 11.12.: vorher nur das Feld l = a)
      const row = fw.ties ? (fw.ties.column ? null : fw.tieRow) : fw.braceRow;
      const c = row && Number.isFinite(row.r) ? row.r : 0;
      if (c > 0) {
        waler.c = c;
        waler.Mc = (qdW * c * c) / 2;
        waler.Vc = qdW * c;
        waler.wc = (qk * c ** 4) / (8 * waler.EI);
        waler.cantM = waler.Mc > waler.M + 1e-12;
        waler.cantV = waler.Vc > waler.V + 1e-12;
        waler.cantW = waler.wc > waler.w + 1e-15;
        waler.M = Math.max(waler.M, waler.Mc);
        waler.V = Math.max(waler.V, waler.Vc);
        waler.w = Math.max(waler.w, waler.wc);
      }
    }
    waler.fyd = wl.fyk / wl.gammaM;
    waler.tauRd = waler.fyd / Math.sqrt(3);
    waler.sigma = (waler.M * 1e6) / (waler.W * 1e3); // N/mm²: kNm → Nmm, cm³ → mm³
    waler.tau = (waler.V * 1e3 * waler.S * 1e3) / (waler.I * 1e4 * waler.t); // N/mm²
    waler.sigmaV = Math.sqrt(waler.sigma ** 2 + 3 * waler.tau ** 2);
    waler.etaM = waler.sigma / waler.fyd;
    waler.etaV = waler.tau / waler.tauRd;
    waler.etaVM = waler.sigmaV / waler.fyd;
  }
  return waler;
}
