// Schaler – Schalungssystem: Lagerkräfte an den Gurten, Anker (zweihäuptig), Stützbock (einhäuptig) und
// Bauteilnachweise (Schalhaut, Träger, Gurt). Rechenkern ohne DOM.
import { maxPressure, pressureProfile, profileResultants, riseRate, isFlowing, rateMethod, DIN_V_MAX, DIN_H_MAX } from './pressure.js';
import { solveBeam, memoKey, maxAbsMoment, governingMoment } from './beam.js';
import { TIES, DESIGN_FACTOR, beamValues, anchorCapacity, BRACE_FRAMES, frameEmax, frameRow, framePmax, PANELS, panelStack, usesPanel, panelTieRow, panelTies, lyingTieRow, walerCross, isDokaWaler, dokaWalerRows, layoutTies, evenTies, walerByElement } from './catalog.js';

// Ankerstäbe, Träger, Gurtprofile, Stützböcke und Dübel stehen im Herstellerkatalog (catalog.js)
export { TIES };

// Holzschalungsträger H 20 wie in der Musterlösung 4.1: zul M = 5 kNm und zul Q = 11 kN mal 1.5
export const H20 = { MRd: 7.5, VRd: 16.5, EI: 450 };
export const E_STEEL = 210000; // N/mm²

// Einfeldträger, Zweifeldträger und Kragarm unter Gleichlast q (Schalhaut zwischen den Trägern, Gurt zwischen den
// Ankern bzw. Böcken und am Wandende), Formeln der Stabstatik
const spanMoment = (q, l) => (q * l * l) / 8; // Einfeldträger: M = q · l² / 8
const TWO_SPAN_SHEAR = 1.25; // Zweifeldträger: Querkraft am Mittellager 1.25 · q · l / 2
const twoSpanShear = (q, l) => (TWO_SPAN_SHEAR * q * l) / 2;
const spanDeflection = (q, l, EI) => (5 * q * l ** 4) / (384 * EI); // Einfeldträger: w = 5 · q · l⁴ / (384 · EI)
const cantileverDeflection = (q, c, EI) => (q * c ** 4) / (8 * EI); // eingespannter Kragarm: w = q · c⁴ / (8 · EI)
const SPACING_STEP = 0.05; // m: Anker- und Bockabstand „berechnen“ wird auf 5 cm abgerundet
const AUTO_STEP = 0.05; // m: Raster der automatischen Gurtlage
const BEAM_SPACING_DEFAULT = 0.4; // m: Trägerabstand in der Ansicht, wenn keiner eingegeben ist

const roundDown = (value, step) => Math.round(Math.floor(value / step + 1e-9) * step * 1e6) / 1e6;
const roundUp = (value, step) => Math.round(Math.ceil(value / step - 1e-9) * step * 1e6) / 1e6;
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
// s = L/n auf 5 cm gerundet, ab- oder aufgerundet: Gültig ist eine Variante mit s ≤ amax, Rand r ≥ 0 und
// Einflussbreite am Rand r + s/2 ≤ amax; von zwei gültigen gilt die mit dem kleineren Rand r (also die aufgerundete),
// solange dabei der Rand mindestens s/4 bleibt (Änderungsprüfung 26.12.: L = 19.01 m, a = 1.00 m gab aufgerundet
// s = 1.00, r = 0.005 m – ein Anker im Stirnbrett; abgerundet s = 0.95, r = 0.48 m). Abgerundet ist r stets ≥ s/2.
// Ist auf 5 cm keine gültig, dasselbe auf 1 cm, sonst genau L/n. Einflussbreite: innen s, am Rand r + s/2 (≤ amax).
// Opus-Prüfung 26.12., F2 (Entscheid des Nutzers „Anker gleichmässiger verteilen“): Bis dahin nur abgerundet, der
// Rest ging an die Ränder. wall-members (L = 12 m) mit a = 1.45 m gab s = 1.30, r = 0.80 m: Der Kragarm am Gurtende
// bestimmte Gurt (101 %) und Ebenheit (141 %), schlechter als mit a = 1.50 m (92 % / 112 %) – ein kleinerer Abstand
// machte das Ergebnis schlechter. Aufgerundet: dieselben neun Anker mit s = 1.35, r = 0.60 m.
// round: 'down' | 'up' | 'exact' (L/n liegt im Raster bzw. step 0), upWhy: warum aufgerundet nicht ging ('a': s > amax,
// 'r': letzte Stelle ausserhalb der Wand, 'e': Rand unter s/4) – für den Lösungsweg.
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
  let round = 'exact';
  let upWhy = null;
  const valid = (sx) => sx <= amax + 1e-9 && (L - (n - 2) * sx) / 2 <= amax + 1e-9 && L - (n - 1) * sx >= -1e-9;
  for (const st of [0.05, 0.01]) {
    const down = roundDown(L / n, st);
    const up = roundUp(L / n, st);
    const edgeOk = (sx) => (L - (n - 1) * sx) / 2 >= sx / 4 - 1e-9;
    const pick = [up, down].find((sx) => valid(sx) && (sx !== up || Math.abs(up - down) < 1e-9 || edgeOk(sx)));
    if (pick === undefined) continue;
    s = pick;
    step = st;
    round = Math.abs(up - down) < 1e-9 ? 'exact' : pick === up ? 'up' : 'down';
    if (round === 'down') upWhy = up > amax + 1e-9 ? 'a' : !valid(up) ? 'r' : 'e';
    break;
  }
  const r = round6((L - (n - 1) * s) / 2);
  const xs = Array.from({ length: n }, (_, i) => round6(r + i * s));
  const edge = round6(r + s / 2);
  return { n, s, r, xs, edge, width: Math.max(s, edge), step, round, upWhy, L, amax };
}

// Automatische Gurtlage: unterster Gurt in u über der Unterkante, oberster in o unter der Oberkante der Schalung.
// Die Gurte dazwischen: Abstände nach oben gleich oder grösser (unten ist der Druck am grössten), auf 5 cm gerundet,
// so gewählt, dass die grösste Gurtkraft möglichst klein wird. Suche in zwei Schritten:
//   1. y_i = u + (H_S − o − u)·t_i^k mit t_i = (i − 1)/(n − 1), k von 1 bis 3 (k > 1: unten dichter)
//   2. Gurt um Gurt auf dem 5-cm-Raster verschieben, solange die grösste Kraft kleiner wird (Abstände ≥ 0.2 m und
//      nach oben nicht kleiner werdend, keine negative Lagerkraft)
// Lagerkräfte exakt aus dem Durchlaufträger (Knoten an Enden, Gurten und Knicken des Druckbilds genügen).
export const AUTO_GAP = 0.2;
// Die Suche braucht einige hundert Stabrechnungen. Das letzte Ergebnis bleibt darum gemerkt: Beim Tausch eines Teils
// (fixit.js: Gurt, Anker, Bock …) bleiben Druckbild und Vorgaben gleich, die Gurtlage also auch.
let lastAuto = null;
export function autoGurts(profile, top, { n, bottom, top: below }) {
  const key = memoKey([top, n, bottom, below, ...profile.flatMap((p) => [p.y, p.p])]);
  if (!lastAuto || lastAuto.key !== key) lastAuto = { key, ys: searchGurts(profile, top, { n, bottom, top: below }) };
  return [...lastAuto.ys];
}
function searchGurts(profile, top, { n, bottom, top: below }) {
  const y0 = round6(bottom);
  const y1 = round6(top - below);
  if (n === 2) return [y0, y1];
  const load = profile.map((p) => ({ s: p.y, q: p.p }));
  const snap = (y) => round6(Math.round(y / AUTO_STEP) * AUTO_STEP);
  const rate = (ys) => {
    for (let i = 1; i < n; i++) if (ys[i] - ys[i - 1] < AUTO_GAP - 1e-9) return Infinity;
    const b = solveBeam({ length: top, supports: ys, load, maxElement: top, reactionsOnly: true });
    if (!b.ok) return Infinity;
    const R = b.reactions.map((x) => x.R);
    if (R.some((x) => x < -1e-9)) return Infinity;
    return Math.max(...R) + 1e-6 * R.reduce((sum, x) => sum + x * x, 0);
  };
  // dieselbe Lage kommt in der Suche oft mehrfach vor (auf 5 cm gerundet fallen viele k zusammen): einmal rechnen
  const rated = new Map();
  const cost = (ys) => {
    const key = memoKey(ys);
    if (!rated.has(key)) rated.set(key, rate(ys));
    return rated.get(key);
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
      for (let y = snap(ys[i - 1] + AUTO_GAP); y <= ys[i + 1] - AUTO_GAP + 1e-9; y = round6(y + AUTO_STEP)) {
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
// Lagerkraft unter −PUSH_TOL kN/m: negativ (Gurt zieht zur Wand, Anker bekäme Druck); Werte um 0 zählen nicht
export const PUSH_TOL = 1e-6;
// Rahmenschalung: ab wann eine negative Lagerkraft als negative Ankerlage zählt (Warnung „Rechnung zu grob“ und „!“;
// Änderungsprüfung 24.12., Fund 3a): kleiner als −max(0.05 kN/m, 1 % der grössten Lagerkraft). Bei Trägerschalung und
// Stütze gilt die Grenze seit der Rechenrunde 24.12. (5) nicht mehr – dort fällt der Anker aus (tensionOnly). 0.05 kN/m: Die Lagerkräfte stehen mit zwei
// Stellen da, darunter liest man „0.00“ bzw. „−0.0x“; bei 1 m Ankerabstand sind das 50 N, weniger als das Gewicht des
// Ankers und weit unter der Kraft, mit der die Ankermutter angezogen ist. 1 %: genauer ist das Modell nicht (Druckbild
// aus Geraden, EI über die Höhe gleich, starre Lager) – ein Vorzeichen innerhalb dieser Grenze sagt nichts.
export const PUSH_ABS = 0.05;
export const PUSH_REL = 0.01;
export const pushLimit = (Rmax) => Math.max(PUSH_ABS, PUSH_REL * Math.max(0, Rmax || 0));

// Anker als reine Zuglager (Entscheid der Leitung 24.12., Rechenrunde (5)): Der Träger liegt als Durchlaufträger auf den
// Gurten, jeder Gurt hängt an Ankern, und ein Ankerstab nimmt nur Zug auf. Bekäme ein Gurt mit allen Lagern gerechnet
// Druck (R < 0: der Träger will dort zum Beton hin), hält ihn der Anker nicht – der Gurt fällt aus, der Träger wird
// ohne ihn neu gerechnet, und das so lange, bis kein verbleibender Gurt mehr Druck bekommt. Vorher gab jede solche
// Lage ✕ „Anker auf Druck“; das traf rund die Hälfte aller Füllstände während des Betonierens (wall-din mit
// H = 1.4 m bei H_S = 3.6 m: C = −0.32 kN/m), obwohl die volle Schalung ✓ war.
// Dazu die Gegenprobe am ausgefallenen Gurt: Bewegt sich der Träger dort im umgelagerten System vom Beton weg (w > 0),
// zöge er den Anker wieder straff – der Gurt trägt dann doch und kommt zurück ins System. Das trifft zu, wenn zwei
// Gurte zugleich ausfielen, aber einer allein genügt hätte (rund 7 % der Fälle mit Ausfall). So gilt am Ende an jedem
// Gurt: R ≥ 0 mit w = 0 oder R = 0 mit w ≤ 0 – die Lösung des Trägers auf einseitigen Lagern, und die ist eindeutig.
// Grenzen rein numerisch: R < −max(1e-6 kN/m; 1e-9 · max|R|), w > 1e-9 · max|w|.
// Bleiben weniger als zwei Gurte, trägt das System nur an den Gurten nicht (unstable): Dann stehen die Werte mit allen
// Lagern da. computeFormwork rechnet in diesem Fall mit einem Fusslager weiter (foot, unten); ✕ „nicht tragfähig“
// bleibt nur, wenn auch damit kein System entsteht.
// Liefert { beam (Ergebnis von solveBeam für die tragenden Gurte), active: [true | false je Gurt],
//           drop: [R, mit dem der Gurt ausfiel, oder null], unstable }
export const pushEps = (reactions) => Math.max(PUSH_TOL, 1e-9 * reactions.reduce((m, r) => Math.max(m, Math.abs(r.R)), 0));
// foot (Rechenrunde 24.12. (6)): zusätzlich ein waagrechtes Lager am Schalungsfuss (y = 0, hält in beide Richtungen,
// kein Moment) – nur für den Fall, dass das System ohne es nicht trägt (computeFormwork). Das Fusslager fällt nie aus;
// die Gurte bleiben Zuglager. Ein Gurt bei y = 0 liegt an derselben Stelle: Er fällt aus, das Fusslager hält dort – mit
// der Fusskraft als der Kraft, die er bekäme (sie ist dann negativ; wäre sie Zug, trüge der Gurt selbst und das System
// wäre ohne Fusslager tragfähig).
// Das Ergebnis trägt dann foot: { s: 0, R } und beam.reactions[0] ist das Fusslager.
export const FOOT_EPS = 1e-6;
export function tensionOnly(length, gurts, load, foot = false) {
  const n = gurts.length;
  const all = gurts.map(() => true);
  const fixed = foot ? [0] : [];
  const k0 = fixed.length;
  const usable = gurts.map((s) => !foot || s > FOOT_EPS);
  const run = (act) => (!foot && act.every(Boolean)
    ? solveBeam({ length, supports: gurts, load })
    : solveBeam({ length, supports: [...fixed, ...gurts.filter((_, i) => act[i])], load, probes: gurts.filter((_, i) => !act[i] && usable[i]) }));
  const full = solveBeam({ length, supports: gurts, load });
  const none = { beam: full, active: all, drop: gurts.map(() => null), unstable: false };
  if (!full.ok || (!foot && !full.reactions.some((r) => r.R < -pushEps(full.reactions)))) return none;
  const fail = { ...none, unstable: true };
  const act = [...usable];
  const drop = gurts.map(() => null);
  const seen = new Set();
  // single: Der Wechsel „alle negativen raus, der mit dem grössten w zurück“ hat sich im Kreis gedreht – dann je
  // Durchgang nur ein Gurt, der mit dem kleinsten Index (Regel von Murty). Kam in 400 000 Zufallsfällen nicht vor.
  let single = false;
  for (let pass = 0; pass < 8 * n + 16; pass++) {
    const key = act.map(Number).join('');
    if (seen.has(key)) {
      if (single) return fail;
      single = true;
      seen.clear();
    }
    seen.add(key);
    const on = [];
    const off = [];
    act.forEach((a, i) => (a ? on : usable[i] ? off : []).push(i));
    if (on.length + k0 < 2) return fail;
    const b = run(act);
    if (!b.ok) return fail;
    const eps = pushEps(b.reactions);
    const neg = on.filter((_, k) => b.reactions[k0 + k].R < -eps);
    const wTol = 1e-9 * b.nodes.reduce((m, p) => Math.max(m, Math.abs(p.w)), 0);
    const back = neg.length && !single ? [] : off.map((i, k) => ({ i, w: b.probes[k].w })).filter((p) => p.w > wTol);
    if (!neg.length && !back.length) {
      if (!foot) return { beam: b, active: act, drop, unstable: false };
      const F = b.reactions[0].R;
      // Gurt am Fuss, der Zug bekäme: kein Fall für das Fusslager
      if (usable.includes(false) && F >= 0) return fail;
      return { beam: b, active: act, drop: drop.map((R, i) => (usable[i] ? R : F)), unstable: false, foot: { s: 0, R: F } };
    }
    const out = (i) => {
      act[i] = false;
      drop[i] = b.reactions[k0 + on.indexOf(i)].R;
    };
    const In = (i) => {
      act[i] = true;
      drop[i] = null;
    };
    if (single) {
      const first = Math.min(...neg, ...back.map((p) => p.i));
      if (neg.includes(first)) out(first); else In(first);
    } else if (neg.length) neg.forEach(out);
    else In(back.reduce((g, p) => (p.w > g.w ? p : g)).i);
  }
  return fail;
}
// Fusslager, Grenzfall „Fuss nachgiebig“ (Rechenrunde 24.12. (9), Entscheid der Leitung): Wie steif der Schalungsfuss
// hält, ist nicht bekannt. Mit dem festen Fusslager (tensionOnly, foot) nimmt der Fuss den Ankern Last ab; am Ende des
// Fusslagers sprangen darum die Kräfte (wall-din, Gurte 0.6 / 3.0 m: H = 1.799999 m A = 34.14, H = 1.80 m A = 40.50
// kN/m). Der andere Grenzfall ist die Federsteifigkeit k → 0: Der Fuss gibt nach, bis das Gleichgewicht stimmt, der
// Träger dreht dabei als Ganzes um einen einzigen Gurt, und alle übrigen Gurte werden schlaff (ihre Anker nehmen nur
// Zug). Welcher Gurt, sagt die Kinematik: Wandert der Fuss nach aussen (F ≥ 0, das Fusslager hält wie ein Anker), gehen
// bei einer Drehung um Gurt P alle Punkte über P nach innen (schlaff) und alle unter P nach aussen – unter P darf darum
// kein Gurt liegen, P ist der unterste. Wandert der Fuss nach innen (F < 0), ist es umgekehrt: P ist der oberste.
// Beides ist statisch bestimmt (Fuss gelenkig und Gurt P), die Kräfte hängen nicht von k ab:
//   A_P = F_res · y_res / y_P,   F = F_res − A_P   (F ≥ 0 genau dann, wenn die Resultierende unter y_P liegt).
// Liegt die Resultierende zwischen unterstem und oberstem Gurt, trägt das System ohne Fusslager – dann wird diese
// Funktion nicht gebraucht. Ein Gurt bei y = 0 liegt im Fusslager und zählt nicht.
// Durchbiegung in diesem Fall: Wie weit der Fuss nachgibt, ist offen (bei k → 0 beliebig weit) – die Schiefstellung
// des ganzen Trägers ist keine Unebenheit. Gemessen wird darum in der Lage mit der kleinsten Nachgiebigkeit, bei der
// noch allein Fuss und Gurt P tragen: Der Fuss ist so weit gewandert, dass der nächste Gurt T gerade wieder anliegt
// (Kraft null). Die Biegelinie zählt dann wie überall gegenüber der Ebene der Anker (w = 0 an P und T), der Weg des
// Fusses eingeschlossen. Mit der Geraden durch Fuss und P als Bezug (Auftrag der Leitung) sprang die Ebenheit am Ende
// des Fusslagers – dort gilt ohne Fusslager die Ebene der Gurte, und beide Bezüge unterscheiden sich um eine Drehung
// (wall-din, Gurte 0.6 / 3.0 m, H = 1.799999 / 1.80 m: Träger 1.89 / 1.02 mm; 5 von 92 Zufallsübergängen wechselten
// so zwischen ✕ und ✓). T: Mit w0 gegenüber der Geraden Fuss–P und dem Weg δ des Fusses verschiebt sich ein Gurt in
// der Höhe y um w0(y) + δ · (1 − y / y_P); δ ist der kleinste Betrag, bei dem kein anderer Gurt nach aussen geht.
// Geht schon bei δ = 0 kein anderer Gurt nach aussen (touch = −1; dann trägt auch mit festem Fuss nur Gurt P), ist die
// Biegelinie gegenüber der Geraden Fuss–P bekannt. Dieselbe Biegelinie (gleiche Kräfte, gleiche Krümmung) lässt sich
// auch gegen die Ebene der Anker durch P und den Gurt messen, der als erster anläge, wenn der Träger um P zurückdrehte
// (back) – beide Bezüge unterscheiden sich nur um eine Drehung des ganzen Trägers, und die ist keine Unebenheit. Es
// gilt darum der kleinere der beiden Werte (Änderungsprüfung 6, Nachtrag). Am Ende des Fusslagers (Fusskraft → 0)
// ist die Ebene P–back genau der Bezug des Systems ohne Fusslager; mit der Geraden Fuss–P allein sprang dort die
// Ebenheit: wall-din mit Gurten 0.66 / 0.77 m, H_S = 2.32 m, s_zul = 8 mm, a = 0.5 m: H = 2.2918 m 80 % ✓ (ohne
// Fusslager, Bezug A–B), H = 2.30 m 110 % ✕ (mit Fusslager, Bezug Fuss–B) – dieselbe Form, nur anders angelegt.
// Liefert { beam (solveBeam über [0, y_P]; zwei Lager: Kräfte aus dem Gleichgewicht), pivot (Index des Gurts),
//           R: Fusskraft, A: Kraft im Gurt P, touch: Index von T oder −1, back: Index oder −1 } oder null.
export function softFoot(length, gurts, load) {
  const idx = gurts.map((s, i) => (s > FOOT_EPS ? i : -1)).filter((i) => i >= 0);
  if (!idx.length) return null;
  const at = (i) => {
    const others = idx.filter((j) => j !== i);
    const b = solveBeam({ length, supports: [0, gurts[i]], load, probes: others.map((j) => gurts[j]) });
    if (!b.ok) return null;
    const F = b.reactions[0].R;
    const yP = gurts[i];
    const wTol = 1e-9 * b.nodes.reduce((m, p) => Math.max(m, Math.abs(p.w)), 0);
    // Weg des Fusses, ab dem Gurt j schlaff ist: nach aussen (F ≥ 0) mindestens, nach innen (F < 0) höchstens c_j
    let touch = -1;
    let delta = 0;
    // back: Geht bei δ = 0 kein anderer Gurt nach aussen (touch = −1), der Gurt, der als erster anläge, wenn der Fuss
    // gegen seine Kraft wanderte (kleinstes |c_j|) – die Lage des Systems ohne Fusslager, sobald die Fusskraft null wird
    let back = -1;
    let cBack = Infinity;
    others.forEach((j, k) => {
      const lever = 1 - gurts[j] / yP;
      if (Math.abs(lever) < 1e-12 || (F >= 0 ? lever > 0 : lever < 0)) return;
      const c = -b.probes[k].w / lever;
      if (F >= 0 ? c > delta + wTol : c < delta - wTol) { delta = c; touch = j; }
      if (Math.abs(c) < cBack) { cBack = Math.abs(c); back = j; }
    });
    if (touch >= 0) back = -1;
    return { beam: b, pivot: i, R: F, A: b.reactions[1].R, touch, back };
  };
  const lo = at(idx[0]);
  if (!lo) return null;
  const eps = pushEps(lo.beam.reactions);
  if (idx.length === 1 || lo.R >= -eps) return lo;
  const hi = at(idx[idx.length - 1]);
  if (!hi) return lo;
  // Resultierende über dem obersten Gurt: F < 0. Dazwischen (nur numerisch am Rand möglich): der Fall mit kleinerem |F|
  return hi.R <= eps || Math.abs(hi.R) < Math.abs(lo.R) ? hi : lo;
}
// Ankerabstand „berechnen“ höchstens die Wandlänge L (Änderungsprüfung 4, Fund 5): Bei kleiner Gurtkraft gab
// a = F_zul / R Werte wie 414.70 m (wall-members mit H = 0.25 m). Ab a ≥ L sitzen ohnehin zwei Anker je Gurt
// (spreadPoints, minN = 2); gerechnet und gezeigt wird darum a = L, die Ankerkraft Z = R · L liegt auf der sicheren
// Seite (wirklich R · L / 2). aCalc: der Abstand aus dem Anker allein. Nicht bei Rahmenschalung und Gurt je Element
// (Ankerstellen des Herstellers) und nicht beim vorgegebenen Abstand.
function capSpacing(t, out) {
  if (t.mode !== 'calc' || out.panel || out.walerElement || !(t.a > out.length + 1e-9)) return t;
  t.aCalc = t.a;
  t.capped = true;
  t.a = out.length;
  for (const r of t.rows) if (!r.own) {
    r.a = t.a;
    r.Z = r.R * r.a;
    r.eta = (t.k * r.Z) / t.F;
  }
  t.etaMax = Math.max(...t.rows.map((r) => r.eta));
  return t;
}
// Bockabstand „berechnen“ ebenso höchstens L (Opus-Prüfung 26.12., F4, Entscheid des Nutzers „Bockabstand höchstens
// Wandlänge“): e = Tragkraft / F_A war nur durch e_max der Belastungstabelle begrenzt, also nicht beim eigenen Bock und
// bei Böcken ohne Tabelle (single-brace, eigener Bock, L = 1.25 m, H = 1.0 m: e = 10.15 m, Anker des Stützbocks
// 99.7 % massgebend; mit e = L 12 %). Ab e ≥ L stehen ohnehin zwei Böcke an der Wand (spreadPoints, minN = 2);
// gerechnet und gezeigt wird e = L, Kräfte je Bock und η mit e = L (sichere Seite, wirklich trägt jeder L/2).
// eFree: der Abstand aus Anker und Tabelle allein (eCalc bzw. e_max), ohne die Begrenzung.
function capBrace(b, out) {
  if (b.mode !== 'calc' || !(b.e > out.length + 1e-9)) return b;
  return { ...braceAt(b, out.length), eFree: b.e, capped: true };
}
// Abstand aus dem Anker allein, ohne die Begrenzung auf die Wandlänge: Daran misst sich „Anker zu schwach“ (unter
// MIN_SPACING). Mit a = L meldete eine Wand mit L < 5 cm den Fehler, obwohl der Anker 1.27 m erlaubte
// (Änderungsprüfung 5, Fund 1: wall-din mit L = 0.04 m). Beim Bock ebenso (eFree).
const rawSpacing = (t) => (t.capped ? t.aCalc : t.a);
const rawBrace = (b) => (b.capped ? b.eFree : b.e);
function tooClose(out, path, design) {
  out.tooClose = { path, design };
  return out;
}

// opt.footOnly: nur bis zum statischen System rechnen (für die Frage „trüge dieselbe Schalung voll gefüllt ohne
// Fusslager?“, unten) – das Ergebnis trägt dann nur Druckbild, Lagerkräfte und foot.
export function computeFormwork(model, opt = {}) {
  const p = model.pressure;
  const H = p.H;
  // Rahmenschalung: Höhe und Ankerlagen aus den Elementen des Herstellers
  const panelData = usesPanel(model) ? PANELS[model.system.panel.type] : null;
  const stack = panelData ? panelStack(panelData, model.system.panel.stack, H) : null;
  // H_S nur aus dem sichtbaren Feld (Frischbeton, Trägerschalung); Flüssigkeit: H ist die Schalungshöhe
  const top = stack ? stack.h : Math.max(H, (p.method !== 'liquid' && p.top) || H);
  // Opus-Prüfung 26.12., F3: zulässige Herstellerwerte (Anker, Doka-Riegel, Stützbock, p_zul) enthalten γ_F = 1.5 –
  // bei γ_F > 1.5 im Verhältnis γ_F/1.5 verschärft (wie der Katalogträger), darunter unverändert
  const kZul = zulScale(model.members);
  const out = { H, top, warnings: [], kZul };
  const needsRate = rateMethod(p.method);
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
    // Opus-Prüfung 26.12., F1: Die Temperaturkorrektur der DIN 18218 gilt nur bis ΔT = 10 K (F1–F4) bzw. 5 K (F5, F6,
    // SVB), sonst ist das Erstarrungsende neu zu bestimmen – DIN 18218:2010, S. 10, nach S. Bouvier, Kalkulation von
    // Betonarbeiten, Masterarbeit TU Graz 2011, Abschn. 6.3.2, S. 88
    // (https://diglib.tugraz.at/download.php?id=576a77e81033d&location=browse); ebenso die Hilfe des
    // PERI-Schalungslastenrechners. Kälter (Zuschlag): Warnung mit „!“, der wirkliche Druck kann darüber liegen; gilt
    // ohnehin γ·H (exact falsch), liegt das Ergebnis auf der sicheren Seite – dann wie wärmer (Abschlag) nur ein Hinweis
    const tLim = isFlowing(pr.cls) ? 5 : 10;
    if (pr.temp && !pr.temp.off && Math.abs(pr.temp.dT) > tLim + 1e-9) out.warnings.push({ key: 'tempRange', dT: pr.temp.dT, limit: tLim, colder: pr.temp.dT < 0, safe: !exact, capped: !!pr.temp.capped });
    else if (pr.temp && pr.temp.capped) out.warnings.push({ key: 'tempCap', dT: pr.temp.dT });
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
    out.panel = { ...panelData, id: sys.panel.type, stack, auto: sys.panel.stack === 'auto', k: kZul, eta: (kZul * out.pressure.sigma) / panelData.pzul };
  }
  const load = out.profile.map((pt) => ({ s: pt.y, q: pt.p }));
  // Trägerschalung und Stütze mit Ankern (zweihäuptig, rückverankert): Anker als reine Zuglager (tensionOnly).
  // Rahmenschalung: Lager in beide Richtungen wie bisher (zugelassene Ankeranordnung des Herstellers, Entscheid 24.12.);
  // Stützbock: der Gurt ist am Pfosten angeschlossen, kein Anker.
  let tensile = !stack && (sys.kind === 'double' || sys.kind === 'back') ? tensionOnly(top, gurts, load) : null;
  // Fusslager (Entscheid der Leitung 24.12., Rechenrunde (6)): Trägt das System ohne die Druckanker nicht (weniger als
  // zwei tragende Gurte – z. B. bei tiefem Betonspiegel, wenn die Resultierende unter dem untersten Gurt liegt), hält
  // in Wirklichkeit der Schalungsfuss am Anschluss (Kicker, Vorbetonage, Bodenplatte). Dann – und nur dann – wird mit
  // einem waagrechten Lager bei y = 0 gerechnet (Zug und Druck, kein Moment), die Gurte weiter als Zuglager. Die
  // Fusskraft ist nicht nachgewiesen: „!“ im Kopf und Hinweis am Feld. Vorher gaben 92 von 384 Füllständen der
  // Beispiele ✕ „nicht tragfähig“ – jede Betonage läuft durch diese Füllstände. Eine Toleranz gibt es dabei
  // nicht mehr (Änderungsprüfung 4, Fund 1): Bis zur Rechenrunde (7) blieb ein System, dessen Druckkraft unter
  // max(0.05 kN/m; 1 %) lag, ohne Fusslager stehen („kaum Last“, ✓) – wall-din mit Gurten 0.6 / 3.0 m gab bei
  // H = 1.72 m „!“ mit Fuss 5.55 und A = 30.46 kN/m, bei H = 1.73 m ✓ mit A = 37.77 und B = −0.36 kN/m. Ein ✓ für ein
  // System, das nur mit Druck im Anker trägt, ist unsicher; jetzt gilt das Fusslager, sobald das Restsystem nicht trägt.
  if (tensile && tensile.unstable && tensile.beam.ok) {
    const withFoot = tensionOnly(top, gurts, load, true);
    if (!withFoot.unstable && withFoot.foot) tensile = withFoot;
  }
  const beam = tensile ? tensile.beam : solveBeam({ length: top, supports: gurts, load });
  out.beam = beam;
  if (!beam.ok) return { ...out, ok: false, error: beam.error };
  // supports: die tragenden Gurte (ohne die ausgefallenen); reactions: alle Gurte, ausgefallene mit R = 0, out und
  // Rdrop (Kraft, mit der sie ausfielen)
  // foot: Fusslager { s: 0, R, low } – low: Es liegt am tiefen Spiegel, d. h. dieselbe Schalung trägt voll gefüllt
  // (Beton bis zur Schalungsoberkante bzw. Flüssigkeit bis zur Schalungshöhe) ohne Fusslager. Sonst liegt es an den
  // Gurten (Änderungsprüfung 4, Fund 3: wall-din H = 3.5 m, H_S = 3.6 m, Gurte 2.5 / 3.4 m hiess „Betonspiegel tief“).
  out.level = Math.min(level, top);
  if (tensile && tensile.foot) {
    let low = false;
    if (out.level < top - 1e-9 && !opt.footOnly) {
      const filled = p.method === 'liquid' ? { ...p, H: top, liquid: { ...p.liquid, level: top } } : { ...p, H: top, top: null };
      const full = computeFormwork({ ...model, pressure: filled }, { footOnly: true });
      low = !!full.reactions && !full.foot && !full.unstable;
    }
    out.foot = { ...tensile.foot, low };
  }
  out.supports = [...(out.foot ? [0] : []), ...gurts.filter((_, i) => !tensile || tensile.active[i])];
  let at = out.foot ? 1 : 0;
  out.reactions = gurts.map((s, i) => (!tensile || tensile.active[i] ? { ...beam.reactions[at++], name: gurtName(i) } : { s, R: 0, name: gurtName(i), out: true, Rdrop: tensile.drop[i] }));
  // Fusslager als Hülle aus zwei Grenzfällen (Rechenrunde 24.12. (9)): „Fuss fest“ (fixed: das System oben) und „Fuss
  // nachgiebig“ (soft: softFoot). Je Grösse gilt der ungünstigere Fall: Gurtkraft max, Fusskraft mit dem grösseren
  // Betrag (mit Vorzeichen); Träger und Ebenheit in memberChecks. Die Gurtkräfte der Hülle geben zusammen mehr als die
  // Resultierende – Anker, Gurt und Ankerabstand „berechnen“ rechnen mit ihnen. Ausgefallen (out) ist ein Gurt nur,
  // wenn er in beiden Fällen nichts trägt (outFixed: nur im festen Fall ausgefallen). same: Beide Fälle sind dasselbe
  // System (im festen Fall trägt nur Gurt P). shown: der Fall mit dem grösseren Moment – ihn zeigen Schnittgrössen und
  // Biegelinie (out.beam, members.beam.solution).
  const soft = out.foot ? softFoot(top, gurts, load) : null;
  if (soft) {
    const fixedR = out.reactions.map((r) => r.R);
    const same = tensile.active[soft.pivot] && tensile.active.every((a, i) => i === soft.pivot || !a);
    const Ff = out.foot.R;
    out.reactions = out.reactions.map((r, i) => {
      const Rs = i === soft.pivot ? Math.max(0, soft.A) : 0;
      const one = { s: r.s, R: Math.max(r.R, Rs), name: r.name, fixed: r.R, soft: Rs, by: Rs > r.R + 1e-9 ? 'soft' : 'fixed' };
      if (r.out) Object.assign(one, { Rdrop: r.Rdrop, ...(i === soft.pivot ? { outFixed: true } : { out: true }) });
      return one;
    });
    const softF = !same && Math.abs(soft.R) > Math.abs(Ff) + 1e-9;
    const shown = !same && maxAbsMoment(soft.beam) > maxAbsMoment(beam) + 1e-12 ? 'soft' : 'fixed';
    out.foot = {
      ...out.foot,
      R: softF ? soft.R : Ff,
      by: softF ? 'soft' : 'fixed',
      same,
      shown,
      fixed: { R: Ff, supports: out.supports, reactions: fixedR, beam },
      soft: { R: soft.R, A: soft.A, pivot: soft.pivot, name: gurtName(soft.pivot), s: gurts[soft.pivot], top: soft.pivot !== gurts.findIndex((s) => s > FOOT_EPS), supports: [0, gurts[soft.pivot]], reactions: gurts.map((_, i) => (i === soft.pivot ? Math.max(0, soft.A) : 0)), beam: soft.beam, touch: soft.touch, touchName: soft.touch >= 0 ? gurtName(soft.touch) : null, touchS: soft.touch >= 0 ? gurts[soft.touch] : null, back: soft.back, backName: soft.back >= 0 ? gurtName(soft.back) : null, backS: soft.back >= 0 ? gurts[soft.back] : null },
    };
    if (shown === 'soft') out.beam = soft.beam;
  }
  out.dropped = out.reactions.filter((r) => r.out);
  out.unstable = !!(tensile && tensile.unstable);
  out.Rmax = out.reactions.reduce((m, r) => Math.max(m, r.R), 0);
  out.Rmin = out.reactions.reduce((m, r) => Math.min(m, r.R), Infinity);
  if (out.Rmin < -PUSH_TOL) out.warnings.push({ key: 'negativeReaction' });
  if (out.dropped.length) out.warnings.push({ key: 'droppedTies' });
  if (out.foot) out.warnings.push({ key: 'footSupport' });
  if (opt.footOnly) return out;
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
    out.ties = capSpacing(tieDesign(out.reactions, tieIn, out.back.F, kZul), out);
    if (rawSpacing(out.ties) < MIN_SPACING) return tooClose(out, 'system.back.base', out.ties);
    out.tieRow = rowOf(out.ties.a);
    out.tieCount = tieCount(out, gurts);
  } else if (sys.kind === 'double') {
    if (out.column) {
      out.ties = columnTieDesign(out.reactions, sys.tie, out.length, kZul);
      out.tieRow = { n: 2, xs: [-COLUMN_TIE_CLEAR, out.length + COLUMN_TIE_CLEAR], column: true, L: out.length };
    } else {
      out.ties = capSpacing(tieDesign(out.reactions, tieIn, null, kZul), out);
      if (rawSpacing(out.ties) < MIN_SPACING) return tooClose(out, sys.tie.type === 'custom' ? 'system.tie.F' : 'system.tie.type', out.ties);
      out.tieRow = rowOf(out.ties.a);
    }
    out.tieCount = out.column ? 4 * gurts.length : tieCount(out, gurts); // Stütze: je Gurtlage zwei Anker in jeder Richtung
  } else {
    const brace = resolveBrace(sys.brace);
    // Einflussbreite je Bock höchstens wie in der Belastungstabelle des Herstellers
    // emax, pmax: Grenzen mit dem Lastbeiwert (Tabellenwert · 1.5/γ_F bei γ_F > 1.5, Opus-Prüfung 26.12., F3);
    // emaxTab, pmaxTab: die Werte der Tabelle
    brace.k = kZul;
    brace.emaxTab = frameEmax(brace.frameData, H, out.pressure.sigma);
    brace.emax = brace.emaxTab ? brace.emaxTab / kZul : brace.emaxTab;
    brace.outside = !!brace.emax && !frameRow(brace.frameData, H, out.pressure.sigma);
    brace.pmaxTab = framePmax(brace.frameData, H); // p_max nach der Tabellenzeile der Höhe H (RA3)
    brace.pmax = brace.pmaxTab ? brace.pmaxTab / kZul : brace.pmaxTab;
    out.brace = capBrace(braceDesign(out.reactions, brace), out);
    if (rawBrace(out.brace) < MIN_SPACING) return tooClose(out, sys.brace.anchor === 'custom' ? 'system.brace.anchorF' : 'system.brace.anchor', out.brace);
    out.braceRow = spreadPoints(out.length, out.brace.e, 2);
    // Grenzen des Herstellers als Nachweis, nicht nur als Hinweis (Prüfrunde 14.12.): Frischbetondruck bis p_max,
    // vorgegebener Bockabstand bis zur grössten Einflussbreite der Belastungstabelle
    const fd = out.brace.frame;
    const lim = [];
    const pLim = out.brace.pmax;
    if (fd && pLim) lim.push({ kind: 'p', eta: out.pressure.sigma / pLim, value: out.pressure.sigma, max: pLim, tab: out.brace.pmaxTab, byH: !!fd.pmax && out.brace.pmaxTab < fd.pmax - 1e-9, H });
    if (out.brace.emax && out.brace.mode === 'given') lim.push({ kind: 'e', eta: out.brace.e / out.brace.emax, value: out.brace.e, max: out.brace.emax, tab: out.brace.emaxTab });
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
    const aT = model.members && model.members.beam.spacing > 0 ? model.members.beam.spacing : BEAM_SPACING_DEFAULT;
    out.beamRow = spreadPoints(out.length, aT);
    out.members = memberChecks(out, model.members, sys); // Schalungsteile unter der Skizze: immer nachgewiesen
    spacingByWaler(out, model, rowOf);
  }
  // Anker auf Druck. Trägerschalung und Stütze (Rechenrunde 24.12. (5)): Der Anker fällt aus, gerechnet ist ohne ihn
  // (tensionOnly, oben) – Hinweis, kein ✕. Trägt das System nur an den Gurten nicht, rechnet es seit der Rechenrunde
  // 24.12. (6) mit einem Fusslager (out.foot, oben): „!“ statt ✕. unstable bleibt nur, wenn auch damit kein System
  // entsteht (kam in 48 000 Zufallsfällen nicht vor): Dann stehen in pushed die Lagen, die mit allen Lagern gerechnet
  // Druck bekämen (jede negative Kraft, ohne Toleranz – Änderungsprüfung 4, Fund 1), und die Nachweiszeile heisst
  // „System ohne Druckanker nicht tragfähig“. „Kaum Last“ steht bei Trägerschalung und Stütze nur noch für
  // eine Kraft, die rechnerisch null ist (|R| unter pushEps, z. B. −2e-9 kN/m, gezeigt als 0.00): Der Gurt trägt dann
  // nichts und fällt auch nicht aus – dort stimmt der Hinweis. Eine Toleranz für wirklich negative Kräfte gibt es
  // nicht mehr.
  // Rahmenschalung (Entscheid 24.12.): kein ✕, keine Umlagerung. Dort gelten die zugelassene Ankeranordnung und der
  // zulässige Frischbetondruck des Herstellers; der Durchlaufträger über die Ankerlagen ist für die steifen Elemente
  // zu grob (410 von 16 776 Standard-Aufbauten zeigten sonst ✕, z. B. MANTO 1.20 m voll betoniert). Lagen unter
  // −pushLimit stehen in coarse: Warnung und „!“ im Kopf; Kräfte um null nur Hinweis „kaum Last“.
  if (out.ties) {
    const pick = (lim) => out.reactions.filter((r) => r.R < -lim).map((r) => ({ name: r.name, s: r.s, R: r.R }));
    out.pushed = !out.panel && out.unstable ? pick(1e-9) : [];
    out.coarse = out.panel ? pick(pushLimit(out.Rmax)) : [];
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
  const rest = mem ? mem.sheet.w + (mem.beam.ok ? mem.beam.wFlat : 0) : null;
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
  // auf die Wandlänge begrenzter Abstand (capSpacing): weiter im 5-cm-Raster suchen, wie ohne Begrenzung
  const aTop = Math.min((tie ? out.ties.capped : out.brace.capped) ? roundDown(a0, SPACING_STEP) : a0, A_SEARCH_MAX);
  for (let k = aTop < a0 ? 0 : 1; aTop - SPACING_STEP * k >= WALER_A_MIN - 1e-9; k++) {
    const ak = round6(aTop - SPACING_STEP * k);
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
  const rows = ties.rows.map((r) => (r.own ? r : { ...r, a, Z: r.R * a, eta: (ties.k * r.R * a) / ties.F }));
  return { ...ties, rows, a, etaMax: Math.max(...rows.map((r) => r.eta)) };
}
function braceAt(b, e) {
  const k = e / b.e;
  const per = Object.fromEntries(Object.entries(b.per).map(([key, v]) => [key, v * k]));
  return { ...b, e, per, eta: (b.k * per.FA) / b.anchorF };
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
  return { R: bk.reactions.map((r) => r.R), M: maxAbsMoment(bk), Mfield: bk.Mmax.value, Msupport: -bk.Mmin.value, V: bk.Vmax.value, w: bk.wmax.value };
}

// Durchbiegung des durchlaufenden Gurts am Wandende [m]: Gurt der Länge len über die Stellen xs (Anker bzw. Böcke),
// Kragarme an beiden Enden, Gleichlast q [kN/m], EI [kNm²]. Stützmomente aus der Dreimomentengleichung (Clapeyron,
// tridiagonal – auch bei hunderten Ankern schnell), dann die Verdrehung θ am Endlager:
//   M_0 = −q · c_l² / 2, M_n = −q · c_r² / 2,
//   M_{i−1} · l_i + 2 · M_i · (l_i + l_{i+1}) + M_{i+1} · l_{i+1} = −q · (l_i³ + l_{i+1}³) / 4,
//   θ_0 = (q · l_1³ / 24 + M_0 · l_1 / 3 + M_1 · l_1 / 6) / EI,   w_Ende = q · c⁴ / (8 · EI) − θ_0 · c (rechts ebenso).
// Liefert den grösseren Betrag beider Enden. Kontrolle in tests.js gegen solveBeam.
export function walerEndDeflection(len, xs, q, EI) {
  const n = xs.length - 1;
  if (n < 1) return 0;
  const l = xs.slice(1).map((x, i) => x - xs[i]); // l[i]: Feld zwischen Stelle i und i + 1
  const cL = xs[0];
  const cR = len - xs[n];
  const M = new Array(n + 1).fill(0);
  M[0] = (-q * cL * cL) / 2;
  M[n] = (-q * cR * cR) / 2;
  if (n > 1) {
    const m = n - 1;
    const cp = new Array(m).fill(0);
    const dp = new Array(m).fill(0);
    for (let k = 0; k < m; k++) {
      const i = k + 1;
      const a = l[i - 1];
      const b = 2 * (l[i - 1] + l[i]);
      const c = l[i];
      let rhs = (-q * (l[i - 1] ** 3 + l[i] ** 3)) / 4;
      if (i === 1) rhs -= a * M[0];
      if (i === n - 1) rhs -= c * M[n];
      const den = b - (k > 0 ? a * cp[k - 1] : 0);
      cp[k] = c / den;
      dp[k] = (rhs - (k > 0 ? a * dp[k - 1] : 0)) / den;
    }
    for (let k = m - 1; k >= 0; k--) M[k + 1] = dp[k] - (k < m - 1 ? cp[k] * M[k + 2] : 0);
  }
  const thL = ((q * l[0] ** 3) / 24 + (M[0] * l[0]) / 3 + (M[1] * l[0]) / 6) / EI;
  const thR = ((q * l[n - 1] ** 3) / 24 + (M[n] * l[n - 1]) / 3 + (M[n - 1] * l[n - 1]) / 6) / EI;
  const wL = cantileverDeflection(q, cL, EI) - thL * cL;
  const wR = cantileverDeflection(q, cR, EI) - thR * cR;
  return Math.max(Math.abs(wL), Math.abs(wR));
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
// k: Lastbeiwert für die zulässige Tragkraft, max(γ_F; 1.5)/1.5 (Opus-Prüfung 26.12., F3): η = k · Z / F, a_erf = F / (k · R)
export function tieDesign(reactions, tie, Fcap = null, k = 1) {
  const F = Fcap !== null ? Fcap : tieBar(tie).F;
  const rows = reactions.map((r) => {
    const aReq = r.R > 1e-9 ? F / (k * r.R) : Infinity;
    return { name: r.name, R: r.R, aReq, ...(r.out ? { out: true } : {}) };
  });
  // Lagen mit eigenem Abstand (liegende Elemente der Rahmenschalung) für sich: a_L,erf gegen a_L
  const own = rows.map((_, i) => !!(tie.levelOwn && tie.levelOwn[i]));
  const minA = (list) => list.reduce((g, r) => (r.aReq < g.aReq ? r : g), list[0]);
  const std = rows.filter((_, i) => !own[i]);
  const governing = minA(std.length ? std : rows);
  const aChosen = tie.spacingMode === 'given' ? tie.spacing : roundDown(governing.aReq, SPACING_STEP);
  rows.forEach((r, i) => {
    r.own = own[i];
    r.a = own[i] ? tie.levelA[i] : aChosen;
    r.Z = r.R * r.a;
    r.eta = (k * r.Z) / F;
  });
  const lyRows = rows.filter((_, i) => own[i]);
  const lying = lyRows.length ? { governing: minA(lyRows), aReq: minA(lyRows).aReq, a: lyRows[0].a } : null;
  return { F, k, rows, governing, aReq: governing.aReq, a: aChosen, lying, mode: tie.spacingMode, etaMax: Math.max(...rows.map((r) => r.eta)) };
}

// Anker einer Stützenschalung: je Gurt und Richtung zwei Anker aussen neben dem Beton; die Gurtkraft R (je m) wirkt
// auf der Breite w der Stütze (breitere Seite), jeder Anker trägt die Hälfte: Z = R·w/2.
export function columnTieDesign(reactions, tie, w, k = 1) {
  const F = tieBar(tie).F;
  const rows = reactions.map((r) => ({ name: r.name, R: r.R, Z: (r.R * w) / 2, eta: (k * r.R * w) / 2 / F, ...(r.out ? { out: true } : {}) }));
  const governing = rows.reduce((g, r) => (r.eta > g.eta ? r : g), rows[0]);
  return { F, k, rows, governing, column: true, w, mode: 'column', etaMax: governing.eta };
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
  // k: Lastbeiwert für die zulässige Ankerkraft (Opus-Prüfung 26.12., F3), emax bereits mit 1.5/γ_F
  const k = Number.isFinite(brace.k) ? brace.k : 1;
  const eReq = anchor.FA > 1e-9 ? brace.anchorF / (k * anchor.FA) : Infinity;
  const eCalc = roundDown(eReq, SPACING_STEP);
  const emax = brace.emax || null;
  // mit dem Lastbeiwert verschärfte Tabellengrenze (k > 1) für „berechnen“ ebenfalls auf 5 cm abgerundet
  const eLim = emax && k > 1 + 1e-9 ? roundDown(emax, SPACING_STEP) : emax;
  const e = brace.spacingMode === 'given' ? brace.spacing : eLim ? Math.min(eCalc, eLim) : eCalc;
  const per = { M: M * e, H: H * e, Sh: Sh * e, S: S * e, Z: Z * e, D: D * e, FA: anchor.FA * e };
  if (anchor.U !== undefined) Object.assign(per, { U: anchor.U * e, UV: anchor.UV * e, UH: anchor.UH * e });
  if (anchor.press !== undefined) per.press = anchor.press * e;
  const above = reactions.filter((r) => r.s > hd + 1e-9).map((r) => r.name);
  return { M, H, hd, b, len, alpha: (Math.atan2(hd, b) * 180) / Math.PI, Sh, S, Z, D, anchor, eReq, eCalc, e, mode: brace.spacingMode, per, k, eta: (k * per.FA) / brace.anchorF, anchorF: brace.anchorF, above, frame: brace.frameData || null, cap: brace.anchorCap || null, count: brace.anchorCap ? brace.count : null, emax, eLim, pmax: brace.pmax || null, emaxTab: brace.emaxTab || null, pmaxTab: brace.pmaxTab || null, outside: !!brace.outside, limited: brace.spacingMode !== 'given' && !!eLim && eCalc > eLim + 1e-9 };
}

// Lastbeiwert für den Vergleich mit einem zulässigen Herstellerwert (R_d = 1.5 · zul): mindestens 1.5
export const zulFactor = (gammaF) => Math.max(gammaF, DESIGN_FACTOR);
// Verschärfung der zulässigen Herstellerwerte (Anker, Doka-Riegel, Stützbock, p_zul der Rahmenschalung) im Verhältnis
// max(γ_F; 1.5)/1.5 (Opus-Prüfung 26.12., F3): Sie enthalten 1.5; γ_F ≤ 1.5 ändert nichts. Ohne Bauteileingabe 1.
export const zulScale = (m) => (m && Number.isFinite(m.gammaF) ? zulFactor(m.gammaF) / DESIGN_FACTOR : 1);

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
  sheet.M = spanMoment(qd, l1);
  sheet.V = twoSpanShear(qd, l1);
  sheet.W = (1 * t * t) / 6; // m³/m
  sheet.A = 1 * t;
  sheet.I = (1 * t * t * t) / 12;
  sheet.sigmaM = sheet.M / sheet.W / 1000; // N/mm²
  sheet.tau = (1.5 * sheet.V) / sheet.A / 1000;
  sheet.EI = sh.E * 1000 * sheet.I; // kNm²
  sheet.w = spanDeflection(sigma, l1, sheet.EI); // m
  sheet.etaM = sheet.sigmaM / sh.fm;
  sheet.etaV = sh.fv > 0 ? sheet.tau / sh.fv : null; // ohne freien Schubwert nicht nachgewiesen
  out.sheet = sheet;

  // Träger: Durchlaufträger über die Gurte mit dem echten Druckbild, Last σ·a
  const bm = m.beam;
  let MRd;
  let VRd;
  let EI;
  const cat = beamValues(bm.type);
  // Katalogträger: zulässige Werte des Herstellers, mit γ_F = 1.5 ermittelt (PERI VT 20, Datenblatt: „Die zulässigen
  // Werte sind mit γM = 1,3 / kmod = 0,9 / γF = 1,5 ermittelt“; Doka H20: zul. M = 5 kNm, zul. Q = 11 kN). Verglichen
  // wird darum E_k ≤ zul, also η = E_k/zul · max(γ_F/1.5; 1): Ein γ_F unter 1.5 hebt den zulässigen Wert nicht an
  // (Rechenrunde 24.12., K1: H20 top mit V_k = 11.88 kN bei γ_F = 1.0 vorher 72 %, jetzt 108 %); darüber wirkt es.
  const gB = cat ? zulFactor(gF) : gF;
  if (cat) ({ MRd, VRd, EI } = cat);
  else if (bm.type === 'timber') {
    const b = bm.b / 1000;
    const h = bm.h / 1000;
    MRd = (bm.fm * 1000 * b * h * h) / 6;
    VRd = (bm.fv * 1000 * b * h) / 1.5;
    EI = (bm.E * 1000 * b * h ** 3) / 12;
  } else ({ MRd, VRd, EI } = bm);
  const load = fw.profile.map((pt) => ({ s: pt.y, q: pt.p * l1 }));
  // supports: die tragenden Gurte (Anker als reine Zuglager: ohne die ausgefallenen, siehe tensionOnly)
  // wet: Spiegel unter der Oberkante – die Durchbiegung für die Ebenheit zählt nur bis dorthin (unten)
  const wet = fw.level !== undefined && fw.level < fw.top - 1e-9 ? fw.level : null;
  const solveOn = (supports) => solveBeam({ length: fw.top, supports, load, EI, ...(wet !== null ? { wUpTo: wet } : {}) });
  // wbs: Stäbe, aus denen die Durchbiegung kommt (sonst derselbe) – je Grösse der grössere Wert; line: der Stab mit
  // der grösseren Durchbiegung bis zum Spiegel (seine Biegelinie zeigt die Skizze), ref: sein Bezug
  const flatOf = (b) => (b.wmaxUpTo ? b.wmaxUpTo : b.wmax);
  const valuesOf = (b, wbs = [{ b, ref: 'supports' }]) => {
    const wAll = wbs.reduce((g, x) => (x.b.wmax.value > g.b.wmax.value ? x : g));
    const wLow = wbs.reduce((g, x) => (flatOf(x.b).value > flatOf(g.b).value ? x : g));
    return { Mk: maxAbsMoment(b), MkAt: governingMoment(b), MField: b.Mmax, MSupport: b.Mmin, Vk: b.Vmax.value, VAt: b.Vmax.s, w: wAll.b.wmax.value, wAt: wAll.b.wmax.s, wFlat: flatOf(wLow.b).value, wFlatAt: flatOf(wLow.b).s, nodes: wLow.b.nodes, ref: wLow.ref };
  };
  let bk = solveOn(fw.supports || fw.gurts);
  // Fusslager: zweiter Grenzfall „Fuss nachgiebig“ (Träger auf Fuss und Gurt P, computeFormwork) – je Grösse der
  // ungünstigere Wert; cases: beide Fälle und wer massgebend ist (by), für den Lösungsweg.
  // Durchbiegung dieses Falls gegenüber der Ebene der Anker (softFoot): derselbe Träger, gelagert an Gurt P und am
  // Gurt T, der gerade wieder anliegt, die Fusskraft als Einzellast bei y = 0 – gleiche Schnittgrössen, T bekommt die
  // Kraft null, und die Biegelinie ist die um den Weg des Fusses gedrehte. Ohne T: Gerade durch Fuss und P.
  // Ohne T (kein anderer Gurt geht nach aussen; auch wenn beide Fälle dasselbe System sind): Gerade durch Fuss und P
  // oder Ebene durch P und den Gurt back, der als erster anläge (softFoot) – dieselbe Biegelinie, anders angelegt; es
  // gilt der Bezug mit der kleineren Durchbiegung bis zum Spiegel.
  const sfAny = fw.foot && fw.foot.soft ? fw.foot.soft : null;
  const sf = sfAny && !fw.foot.same ? sfAny : null;
  const two = sf ? solveOn(sf.supports) : null;
  const tilted = (yT) => {
    const b = solveBeam({ length: fw.top, supports: [sfAny.s, yT].sort((a, c) => a - c), load, points: [{ s: 0, P: -sfAny.R * l1 }], EI, ...(wet !== null ? { wUpTo: wet } : {}) });
    return b.ok ? b : null;
  };
  // Biegelinien des Stabs auf Fuss und P (chord): gedreht bis T anliegt, sonst Gerade Fuss–P und Ebene P–back
  const softLines = (chord) => {
    if (sfAny.touch >= 0) { const t = tilted(sfAny.touchS); return t ? [{ b: t, ref: 'touch' }] : [{ b: chord, ref: 'chord' }]; }
    const t = sfAny.back >= 0 ? tilted(sfAny.backS) : null;
    return [t && flatOf(t).value < flatOf(chord).value ? { b: t, ref: 'back' } : { b: chord, ref: 'chord' }];
  };
  let cases = null;
  if (bk.ok && two && two.ok) {
    const fixed = valuesOf(bk);
    const soft = valuesOf(two, softLines(two));
    const by = Object.fromEntries(['Mk', 'Vk', 'w', 'wFlat'].map((k) => [k, soft[k] > fixed[k] + 1e-12 ? 'soft' : 'fixed']));
    cases = { fixed, soft, by };
    // gezeigter Fall „nachgiebig“: Schnittgrössen und Lagerkräfte des Stabs auf Fuss und P
    if (fw.foot.shown === 'soft') bk = two;
  }
  const beam = { a: l1, MRd, VRd, EI, ok: bk.ok, cat, gammaF: gB, gammaFloor: gB > gF + 1e-9 };
  if (bk.ok) {
    // beide Fälle dasselbe System (same): der Stab ist der auf Fuss und P – Durchbiegung mit beiden Bezügen
    const own = valuesOf(bk, sfAny && fw.foot.same ? softLines(bk) : undefined);
    const pick = (k) => (cases ? cases[cases.by[k]] : own);
    beam.Mk = pick('Mk').Mk;
    beam.MkAt = pick('Mk').MkAt;
    beam.MField = pick('Mk').MField;
    beam.MSupport = pick('Mk').MSupport;
    beam.Vk = pick('Vk').Vk;
    beam.VAt = pick('Vk').VAt;
    beam.Md = gB * beam.Mk;
    beam.Vd = gB * beam.Vk;
    beam.w = pick('w').w;
    beam.wAt = pick('w').wAt;
    if (cases) beam.cases = cases;
    // Für die Ebenheit zählt die Durchbiegung nur dort, wo Beton bzw. Flüssigkeit an der Schalhaut liegt (0 … Spiegel):
    // Das unbelastete Trägerende über dem Spiegel formt keine Betonfläche (Rechenrunde 24.12. (6): wall-members mit
    // H ≈ 1.9 … 2.0 m gab Ebenheit 101 % aus w = 1.67 mm am freien oberen Ende). Voll gefüllt: wFlat = w.
    beam.wFlat = pick('wFlat').wFlat;
    beam.wFlatAt = pick('wFlat').wFlatAt;
    beam.etaM = beam.Md / MRd;
    beam.etaV = beam.Vd / VRd;
    // wLine: Biegelinie für die Skizze – die des Falls und Bezugs, aus dem die Durchbiegung für die Ebenheit kommt
    // (Änderungsprüfung 6, Fund 4: die Skizze zeigte 22.5 mm aus dem Fall mit dem grösseren Moment, der Nachweis
    // rechnete mit 32.7 mm aus dem anderen). case: 'fixed' | 'soft' (null ohne Hülle), ref: 'supports' | 'chord' |
    // 'touch' | 'back'
    beam.wLine = { nodes: pick('wFlat').nodes, case: cases ? cases.by.wFlat : null, ref: pick('wFlat').ref };
    beam.solution = bk;
    beam.R = bk.reactions; // je Träger
  }
  out.beam = beam;

  const waler = walerCheck(fw, m);
  out.waler = waler;

  // Ebenheit: Summe der Durchbiegungen gegen das zulässige Stichmass
  const wSum = sheet.w + (beam.ok ? beam.wFlat : 0) + waler.w;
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
  // Genau zwei Stellen in der Wand, auch ohne „raised“ (a knapp unter L): ebenfalls der wirkliche Abstand s. Sonst
  // rechnete a = 1.20 m bei L = 1.22 m mit l = 1.20 m (Ebenheit 107 %), a = 1.22 m aber mit l = 0.61 m (85 %) – bei
  // denselben zwei Ankern (Rechenrunde 24.12., L-5). Ab drei Stellen bleibt l = a (s ≤ a, sichere Seite).
  const pair = !raised && !!row0 && !row0.panel && !row0.element && row0.n === 2 && row0.s > 0 && row0.s < (fw.ties ? fw.ties.a : fw.brace.e) - 1e-9;
  const span = fw.ties && fw.ties.column ? fw.length + 2 * COLUMN_TIE_CLEAR : raised || pair ? row0.s : fw.ties ? fw.ties.a : fw.brace.e;
  const qk = fw.Rmax;
  const qdW = gF * qk;
  const we = fw.walerElement;
  let waler;
  if (we && we.doka) {
    // Doka-Riegel: charakteristische Gurtkraft gegen die zulässige Riegellast der Tabelle; keine Steifigkeit
    // veröffentlicht, darum keine Durchbiegung des Riegels in Σ w
    // Ausgleich am Wandende (nicht in der Tabelle): nur wenn sein Moment je kN/m grösser ist, die Riegellast im
    // Verhältnis der Momente abgemindert
    // Lastbeiwert wie beim Katalogträger (Opus-Prüfung 26.12., F3): q_R,k ist zulässig, mit 1.5 ermittelt
    const kW = zulScale(m);
    const eta0 = (kW * qk) / we.qR;
    const ratio = we.last ? we.last.unit.M / we.unit.M : 0;
    const etaLast = ratio > 1 + 1e-9 ? eta0 * ratio : null;
    const eta = Math.max(eta0, etaLast || 0);
    waler = { element: true, doka: true, l: we.len, len: we.len, layout: we.layout, n: we.n, xs: we.xs, last: we.last, qk, qR: we.qR, NR: we.NR, profile: wl.profile, k: kW, eta0, ratio, etaLast, eta, etaM: eta, etaV: 0, etaVM: 0, w: 0 };
  } else {
    const cross = walerCross(wl.profile, wl.count);
    waler = { l: we ? we.len : span, qk, qd: qdW, profile: wl.profile, n: cross.n, prof: cross.prof, maker: cross.maker, raised: !we && raised, pair: !we && pair };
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
      waler.M = spanMoment(qdW, span);
      waler.V = twoSpanShear(qdW, span);
      waler.w = spanDeflection(qk, span, waler.EI);
      // Kragarm am Wandende: Randabstand c der äussersten Anker- bzw. Bockstelle (bis a − s/2, also mehr als a/2
      // möglich); grösserer Wert gilt (Prüfrunde 11.12.: vorher nur das Feld l = a)
      const row = row0; // Reihe der Anker bzw. Böcke wie oben
      const c = row && Number.isFinite(row.r) ? row.r : 0;
      if (c > 0) {
        waler.c = c;
        waler.Mc = (qdW * c * c) / 2;
        waler.Vc = qdW * c;
        waler.wc = cantileverDeflection(qk, c, waler.EI);
        waler.cantM = waler.Mc > waler.M + 1e-12;
        waler.cantV = waler.Vc > waler.V + 1e-12;
        waler.cantW = waler.wc > waler.w + 1e-15;
        waler.M = Math.max(waler.M, waler.Mc);
        waler.V = Math.max(waler.V, waler.Vc);
        waler.w = Math.max(waler.w, waler.wc);
        // Rechenrunde 24.12. (2), Punkt 4: q · c⁴ / (8 · EI) gilt für den eingespannten Kragarm. Am durchlaufenden Gurt
        // dreht sich das Endlager mit, das Wandende biegt sich stärker durch (wall-din: 1.118 → 1.304 mm). Darum dazu
        // die Durchbiegung am Wandende aus dem Durchlaufträger über die wirklichen Stellen (row.xs) mit beiden
        // Kragarmen; der grössere Wert gilt. M und V bleiben wie bisher (sichere Seite), ebenso Z = R · a.
        if (Array.isArray(row.xs) && row.xs.length >= 2) {
          const wEnd = walerEndDeflection(fw.length, row.xs, qk, waler.EI);
          if (wEnd > waler.w + 1e-15) Object.assign(waler, { w: wEnd, wEnd, contW: true, cantW: false, stations: row.xs.length });
        }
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
