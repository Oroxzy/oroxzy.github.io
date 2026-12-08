// Tests für die Böschung (slope.js) und ihre Meldungen (messages-slope.js).
// Referenzfälle: Sollwerte der Desktop-App (GesamtstabilitaetReferenzchecks.xojo_code, Rechenergebnisse), gespiegelt
// (x → −x), weil die Böschung im Web nach links fällt. Alle übrigen Zahlen sind frei gewählt und von Hand bzw. mit
// den geschlossenen Formeln (unendliche Böschung, Culmann) nachgerechnet.
import {
  computeSlope, buildGeometry, analyseCircle, circleSafety, searchCircle, searchBox, groundY,
  infiniteSlope, planarWedge, slopeInput, SLOPE_DEFAULTS, BISHOP, SLICE_ARC, SEARCH_EXTEND, SLOPE_SIA267, designInfo,
} from './slope.js';
import { MESSAGES } from './messages-slope.js';
import { MESSAGES as ALL_MESSAGES, message } from './messages.js';
import { setLanguage } from './i18n.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });
const near = (a, b, tol = 1e-9) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol;
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));
const DEG = Math.PI / 180;
const tan = (deg) => Math.tan(deg * DEG);
const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
const f4 = (x) => (typeof x === 'number' ? x.toFixed(4) : String(x));

const layer = (id, h, gamma, phi, c) => ({ id, side: 'active', h, gamma, phi, c, ME: null });
const slopeModel = ({ H = 6, q = 0, gws = null, layers, slope = {} }) => ({
  v: 1, mode: 'slope', H, q, gws, layers,
  slope: { ...SLOPE_DEFAULTS, ...slope },
});

// Typische Böschung: zwei Schichten, waagrechter GWS, Auflast
const TYPICAL = () => slopeModel({
  H: 6, q: 10, gws: 2,
  layers: [layer(0, 3, 19, 30, 4), layer(1, 5, 20, 26, 10)],
  slope: { angle: 35, water: 'level' },
});
const STEEP_LOAD = () => slopeModel({
  H: 8, q: 20, layers: [layer(0, 4, 20, 32, 15)], slope: { angle: 60, qDist: 2, qWidth: 3 },
});
const WEAK_BELOW = () => slopeModel({
  H: 5, layers: [layer(0, 7, 19, 30, 8), layer(1, 3, 18, 12, 6)], slope: { angle: 22 },
});

// ---------- Referenzgeometrie der Desktop-App, gespiegelt ----------
// Desktop: Gelände (0, 10) → (5, 5), Kreis M (5, 10), R = 5, Bewegung nach rechts. Web: Gelände (−5, 5) → (0, 10),
// M (−5, 10), Bewegung nach links.
function referenceGeo(layers, waterLine = null) {
  return {
    ground: [{ x: -5, y: 5 }, { x: 0, y: 10 }],
    layers,
    water: waterLine ? { kind: 'line', depth: null, line: waterLine } : null,
    load: null, gammaW: 10, minWidth: 0.1,
  };
}
const homogeneous = (c) => [{ id: 0, nr: 1, yTop: 10, yBottom: null, gamma: 18, phi: 30, c }];
// Lamellen wie Desktop: 20 gleich breite, keine Zusatzgrenzen nach dem Mittelpunktswinkel
const DESKTOP = { slices: 20, maxArcStep: 0 };
// grösster Mittelpunktswinkel einer Lamelle [°]
const maxArc = (circle) => Math.max(...circle.slices.map((sl) => {
  const t = (x) => Math.asin(Math.max(-1, Math.min(1, (x - circle.center.x) / circle.R)));
  return (t(sl.xR) - t(sl.xL)) / DEG;
}));
const twoLayers = () => [
  { id: 0, nr: 1, yTop: 10, yBottom: 7, gamma: 17, phi: 32, c: 2 },
  { id: 1, nr: 2, yTop: 7, yBottom: null, gamma: 20, phi: 24, c: 8 },
];

// Prüft die Lamellen eines Kreises gegen die Formeln des Schemas
function sliceChecks(circle, geo) {
  const out = [];
  let ok = true;
  let sumR = 0;
  let sumD = 0;
  let sumW = 0;
  let width = 0;
  for (const s of circle.slices) {
    const tp = tan(s.phi);
    const num = s.c * s.b + Math.max(0, s.W + s.P - s.U) * tp;
    const m = s.cosA + (s.sinA * tp) / (circle.F > 0 ? circle.F : 1);
    const sinA = (s.xM - circle.center.x) / circle.R;
    if (!near(s.num, num, 1e-9 * Math.max(1, num)) || !near(s.mAlpha, m, 1e-12) || !near(s.resist, s.num / s.mAlpha, 1e-9 * Math.max(1, s.resist))
      || !near(s.drive, (s.W + s.P) * s.sinA, 1e-9 * Math.max(1, Math.abs(s.drive))) || !near(s.sinA, sinA, 1e-12) || !near(s.U, s.u * s.b, 1e-9)) ok = false;
    sumR += s.resist;
    sumD += s.drive;
    sumW += s.W;
    width += s.b;
  }
  out.push(check(ok, 'Lamellen: num = c·b + (W + P − U)·tanφ, mα = cosα + sinα·tanφ/F, resist = num/mα, drive = (W + P)·sinα, sinα = (x_M − x_c)/R'));
  out.push(check(near(circle.sums.resist, sumR, 1e-9 * sumR) && near(circle.sums.drive, sumD, 1e-9 * sumD) && near(circle.sums.W, sumW, 1e-9 * sumW),
    'Summen der Lamellen = sums'));
  out.push(check(circle.F === 0 || rel(circle.sums.resist / circle.sums.drive, circle.F) <= 1e-5,
    `Σ resist / Σ drive = F (${f4(circle.sums.resist / circle.sums.drive)} / ${f4(circle.F)})`));
  out.push(check(near(width, circle.entry.x - circle.exit.x, 1e-9), 'Lamellenbreiten ergeben die Breite des Gleitkörpers'));
  // Basis jeder Lamelle in genau einer Schicht
  const layerOk = circle.slices.every((s) => {
    const index = geo.layers.findIndex((l) => l.id === s.id);
    const l = geo.layers[index];
    if (!l || l.phi !== s.phi || l.c !== s.c) return false;
    const yL = circle.center.y - Math.sqrt(Math.max(0, circle.R ** 2 - (s.xL - circle.center.x) ** 2));
    const yR = circle.center.y - Math.sqrt(Math.max(0, circle.R ** 2 - (s.xR - circle.center.x) ** 2));
    return [yL, s.yB, yR].every((y) => (index === 0 || y <= l.yTop + 1e-6) && (l.yBottom === null || y >= l.yBottom - 1e-6));
  });
  out.push(check(layerOk, 'Basis jeder Lamelle liegt in genau einer Schicht (Kennwerte dieser Schicht)'));
  return out;
}

function referenceGroup() {
  const checks = [];
  const cases = [
    { name: 'homogen, c = 5', geo: referenceGeo(homogeneous(5)), soll: 1.3394454965 },
    { name: 'Wasserlinie (−5, 4.5) → (0, 9.5)', geo: referenceGeo(homogeneous(5), [{ x: -5, y: 4.5 }, { x: 0, y: 9.5 }]), soll: 0.8396950926 },
    { name: 'homogen, c = 10', geo: referenceGeo(homogeneous(10)), soll: 1.8089284534 },
    { name: 'zwei Schichten (Grenze y = 7)', geo: referenceGeo(twoLayers()), soll: 1.3352843900 },
  ];
  const results = cases.map((c) => ({ ...c, circle: analyseCircle(c.geo, -5, 10, 5, DESKTOP) }));
  for (const r of results) {
    const F = r.circle ? r.circle.F : null;
    checks.push(check(r.circle && Math.abs(F - r.soll) <= 0.0002, `${r.name}: F = ${F === null ? '–' : F.toFixed(6)} (Desktop ${r.soll}, Toleranz 0.0002)`));
  }
  const [dry, wet, c10, two] = results.map((r) => r.circle);
  if (dry && wet && c10 && two) {
    checks.push(check(dry.slices.length === 20 && wet.slices.length === 20 && c10.slices.length === 20, 'homogen: 20 Lamellen (Grenzen am Rand fallen weg)'));
    checks.push(check(near(dry.entry.x, 0, 1e-9) && near(dry.entry.y, 10, 1e-9) && near(dry.exit.x, -5, 1e-9) && near(dry.exit.y, 5, 1e-9),
      'Eintritt rechts (0, 10), Austritt links (−5, 5)'));
    checks.push(check(dry.arc.length === 81 && near(dry.arc[0].x, -5, 1e-9) && near(dry.arc[80].x, 0, 1e-9) && dry.arc.every((p, i) => i === 0 || p.x > dry.arc[i - 1].x),
      'Bogen: 81 Punkte von links (Austritt) nach rechts (Eintritt)'));
    checks.push(check(dry.slices.every((s) => s.sinA > 0) && dry.sums.drive > 0, 'Bewegung nach links: alle Lamellen rechts vom Mittelpunkt treiben (sin α > 0)'));
    checks.push(check(dry.iterations[0] === BISHOP.F0 && dry.iterations[dry.iterations.length - 1] === dry.F && dry.iterations.length <= BISHOP.maxIterations + 1,
      `Iterationsfolge beginnt mit F₀ = 1.5 und endet mit F (${dry.iterations.length} Werte)`));
    checks.push(check(wet.F < dry.F && wet.slices.some((s) => s.u > 0) && wet.sums.U > 0, 'Wasserlinie: u > 0, F sinkt'));
    checks.push(check(c10.F > dry.F, 'mehr Kohäsion → grösseres F'));
    checks.push(check(two.slices.some((s) => s.phi === 32) && two.slices.some((s) => s.phi === 24), 'zwei Schichten: Lamellen mit φ = 32° und φ = 24°'));
    checks.push(check(two.slices.some((s) => near(s.xL, -1, 1e-9) || near(s.xR, -1, 1e-9)), 'Lamellengrenze am Schnitt Kreis/Schichtgrenze (x = −1)'));
    // Gesamtwichte: Wasser nur über u, nicht über γ′ (W gleich mit und ohne Wasser)
    checks.push(check(near(wet.sums.W, dry.sums.W, 1e-9), 'Lamellengewicht mit Gesamtwichte, u getrennt (W mit Wasser = W ohne Wasser)'));
    for (const [name, circle, geo] of [['homogen', dry, cases[0].geo], ['Wasser', wet, cases[1].geo], ['zwei Schichten', two, cases[3].geo]]) {
      for (const c of sliceChecks(circle, geo)) checks.push(check(c.ok, `${name}: ${c.text}`));
    }
  }
  // Mehr Lamellen ändern F nur wenig (Simpson über die Lamelle)
  const fine = analyseCircle(referenceGeo(homogeneous(5)), -5, 10, 5, { slices: 200, maxArcStep: 0 });
  checks.push(check(fine && rel(fine.F, 1.3394454965) < 2e-3, `200 Lamellen: F = ${fine ? f4(fine.F) : '–'} (nahe am Wert mit 20)`));
  // Standard der Web-App: Zusatzgrenzen nach dem Mittelpunktswinkel (der Referenzkreis tritt lotrecht ein)
  const arc = analyseCircle(referenceGeo(homogeneous(5)), -5, 10, 5, { slices: 20 });
  checks.push(check(arc && arc.slices.length > 20 && maxArc(arc) <= SLICE_ARC.maxArcStep + 1e-9 && maxArc(results[0].circle) > 3 * SLICE_ARC.maxArcStep && rel(arc.F, 1.3394454965) < 5e-4,
    `Standard mit Zusatzgrenzen: ${arc ? arc.slices.length : '–'} Lamellen, höchstens ${arc ? f4(maxArc(arc)) : '–'}° je Lamelle (Desktop bis ${f4(maxArc(results[0].circle))}°), F = ${arc ? f4(arc.F) : '–'}`));
  // Ungültige Kreise
  checks.push(check(analyseCircle(referenceGeo(homogeneous(5)), -5, 10, 0.1) === null, 'Kreis ohne Schnitt mit dem Gelände → null'));
  checks.push(check(analyseCircle(referenceGeo(homogeneous(5)), -5, 10, -1) === null && analyseCircle(referenceGeo(homogeneous(5)), NaN, 10, 5) === null,
    'R ≤ 0 oder NaN → null'));
  checks.push(check(analyseCircle({ ...referenceGeo(homogeneous(5)), minWidth: 5.5 }, -5, 10, 5) === null, 'Gleitkörper schmaler als b_min → null'));
  // Schichten mit Lücke (allgemeiner Kern): Bodensäule nicht gedeckt → Kreis ungültig (Desktop BodenWichteZwischen)
  const gap = [{ id: 0, nr: 1, yTop: 10, yBottom: 8, gamma: 17, phi: 32, c: 2 }, { id: 1, nr: 2, yTop: 7, yBottom: null, gamma: 20, phi: 24, c: 8 }];
  checks.push(check(analyseCircle(referenceGeo(gap), -5, 10, 5, DESKTOP) === null && analyseCircle(referenceGeo(gap), -5, 10, 5) === null, 'Schichten mit Lücke → kein gültiger Gleitkörper'));
  // Lückenlose Schichten in beliebiger Zahl: gleiche Kennwerte in drei Teilschichten ergeben dasselbe F
  const split = [
    { id: 0, nr: 1, yTop: 10, yBottom: 8.2, gamma: 18, phi: 30, c: 5 },
    { id: 1, nr: 2, yTop: 8.2, yBottom: 6.6, gamma: 18, phi: 30, c: 5 },
    { id: 2, nr: 3, yTop: 6.6, yBottom: null, gamma: 18, phi: 30, c: 5 },
  ];
  const splitCircle = analyseCircle(referenceGeo(split), -5, 10, 5, DESKTOP);
  checks.push(check(splitCircle && rel(splitCircle.F, 1.3394454965) <= 1e-3 && splitCircle.slices.length > 20,
    `homogen in drei Teilschichten: F = ${splitCircle ? f4(splitCircle.F) : '–'} (nur andere Lamelleneinteilung, Abweichung < 0.1 %)`));
  return { title: 'Böschung: Referenzfälle der Desktop-App (gespiegelt, Einzelkreis, 20 Lamellen ohne Zusatzgrenzen)', checks };
}

function infiniteGroup() {
  const checks = [];
  // Von Hand: tan 35° = 0.700208, tan 30° = 0.577350, tan 28° = 0.531709
  // F_trocken = 0.700208 / 0.577350 = 1.212795; F_nass = (1 − 10/20)·1.212795 = 0.606398
  const one = infiniteSlope(buildGeometry(slopeModel({ H: 6, layers: [layer(0, 4, 20, 35, 5)], slope: { angle: 30 } })));
  const row = one.rows[0];
  checks.push(check(near(row.Fdry, 1.212795, 1e-6) && near(row.Fwet, 0.606398, 1e-6) && row.m === null && row.Fm === null,
    `F = tan φ / tan β = ${f4(row.Fdry)}, mit Wasser (1 − γ_w/γ)·tan φ / tan β = ${f4(row.Fwet)}`));
  checks.push(check(one.governing.case === 'dry' && near(one.governing.F, 1.212795, 1e-6) && one.beta === 30, 'ohne Wasser massgebend: trocken'));
  // Hangwasser, zwei Schichten: h₁ = 4, d = 1 → m = 3/4; F_m = (1 − 0.75·10/20)·1.212795 = 0.757997
  // Schicht 2: F = 0.531709 / 0.577350 = 0.920948, nass (1 − 10/19)·0.920948 = 0.436238
  const par = infiniteSlope(buildGeometry(slopeModel({
    H: 6, gws: 1, layers: [layer(0, 4, 20, 35, 0), layer(1, 3, 19, 28, 0)], slope: { angle: 30, water: 'parallel' },
  })));
  const [p1, p2] = par.rows;
  checks.push(check(near(p1.m, 0.75, 1e-12) && near(p1.Fm, 0.757997, 1e-6), `Hangwasser: m = (h₁ − d)/h₁ = ${p1.m}, F_m = ${f4(p1.Fm)}`));
  checks.push(check(p2.m === null && near(p2.Fdry, 0.920948, 1e-6) && near(p2.Fwet, 0.436238, 1e-6), `Schicht 2: F_trocken ${f4(p2.Fdry)}, F_nass ${f4(p2.Fwet)}`));
  checks.push(check(par.governing.nr === 2 && par.governing.case === 'wet' && near(par.governing.F, 0.436238, 1e-6), 'massgebend: kleinste Zeile (Schicht 2, nass)'));
  const deep = infiniteSlope(buildGeometry(slopeModel({
    H: 6, gws: 9, layers: [layer(0, 4, 20, 35, 0), layer(1, 3, 19, 28, 0)], slope: { angle: 30, water: 'parallel' },
  })));
  checks.push(check(deep.rows[0].m === 0 && near(deep.rows[0].Fm, deep.rows[0].Fdry, 1e-12), 'Flurabstand > h₁ → m = 0 (F_m = F_trocken)'));
  // Waagrechter Spiegel: erreicht er die Böschung, zählt Wasser
  const lvl = (gws) => infiniteSlope(buildGeometry(slopeModel({ H: 6, gws, layers: [layer(0, 4, 20, 35, 0), layer(1, 3, 19, 28, 0)], slope: { angle: 30, water: 'level' } })));
  const below = lvl(7);
  const low = lvl(5);
  const high = lvl(1);
  checks.push(check(below.rows.every((r) => r.case === 'dry'), 'GWS unter dem Fuss → trocken'));
  checks.push(check(low.rows[0].case === 'dry' && low.rows[1].case === 'wet', 'GWS nur im Bereich der Schicht 2 an der Böschung → Schicht 1 trocken, Schicht 2 nass'));
  checks.push(check(high.rows.every((r) => r.case === 'wet'), 'GWS hoch → beide nass'));
  // Schicht unter dem Fuss schneidet die Böschung nicht
  const under = infiniteSlope(buildGeometry(slopeModel({ H: 3, layers: [layer(0, 4, 20, 35, 0), layer(1, 3, 19, 28, 0)], slope: { angle: 30 } })));
  checks.push(check(under.rows.length === 1 && under.rows[0].nr === 1, 'nur Schichten, die die Böschungsfläche schneiden'));
  // Kohäsion: Hinweis
  const sl = computeSlope(slopeModel({ H: 6, layers: [layer(0, 4, 20, 35, 5)], slope: { angle: 30 } }));
  checks.push(check(sl.warnings.some((w) => w.code === 'slInfiniteNoCohesion'), 'c > 0: Hinweis slInfiniteNoCohesion'));
  return { title: 'Böschung: unendlich lange Böschung', checks };
}

function wedgeGroup() {
  const checks = [];
  // Homogen, trocken, ohne Auflast: geschlossene Formel
  const H = 6;
  const beta = 40;
  const gamma = 18;
  const phi = 28;
  const c = 10;
  const closed = (th) => {
    const G = (gamma / 2) * H * H * (1 / tan(th) - 1 / tan(beta));
    return (G * Math.cos(th * DEG) * tan(phi) + (c * H) / Math.sin(th * DEG)) / (G * Math.sin(th * DEG));
  };
  const geo = buildGeometry(slopeModel({ H, layers: [layer(0, 3, gamma, phi, c)], slope: { angle: beta } }));
  const w = planarWedge(geo);
  checks.push(check(w && !w.atLimit && rel(w.F, closed(w.theta)) < 1e-9, `homogen trocken: F = ((G+P)·cos θ·tan φ + l·c) / ((G+P)·sin θ) = ${w ? f4(w.F) : '–'} bei θ = ${w ? f4(w.theta) : '–'}°`));
  const G = (gamma / 2) * H * H * (1 / tan(w.theta) - 1 / tan(beta));
  checks.push(check(rel(w.G, G) < 1e-9 && w.P === 0 && w.U === 0 && near(w.l, H / Math.sin(w.theta * DEG), 1e-9) && near(w.exit.x, -geo.L + H / tan(w.theta), 1e-9) && w.exit.y === H,
    'G = γ/2·H²·(cot θ − cot β), l = H / sin θ, Austritt auf der Krone'));
  let fMin = Infinity;
  for (let th = 5; th < beta; th += 0.001) fMin = Math.min(fMin, closed(th));
  checks.push(check(w.F <= fMin + 1e-9 && rel(w.F, fMin) < 1e-6, `Minimum gleich dem der fein abgetasteten Formel (${f4(fMin)})`));
  const phiM = Math.atan(tan(phi) / w.F) / DEG;
  checks.push(check(near(w.theta, (beta + phiM) / 2, 1e-4), `Culmann: θ = (β + φ_m)/2 = ${f4((beta + phiM) / 2)}° mit tan φ_m = tan φ / F`));
  // Kritische Höhe nach Culmann: H_c = 4c/γ · sin β · cos φ / (1 − cos(β − φ)) → F = 1 bei θ = (β + φ)/2
  const b2 = 55;
  const p2 = 25;
  const g2 = 19;
  const c2 = 12;
  const Hc = ((4 * c2) / g2) * ((Math.sin(b2 * DEG) * Math.cos(p2 * DEG)) / (1 - Math.cos((b2 - p2) * DEG)));
  const wc = planarWedge(buildGeometry(slopeModel({ H: Hc, layers: [layer(0, 3, g2, p2, c2)], slope: { angle: b2 } })));
  checks.push(check(near(wc.F, 1, 1e-6) && near(wc.theta, (b2 + p2) / 2, 1e-4), `H = H_c = ${f4(Hc)} m → F = ${f4(wc.F)}, θ = ${f4(wc.theta)}° = (β + φ)/2`));
  // c = 0: Minimum am Rand θ → β
  const w0 = planarWedge(buildGeometry(slopeModel({ H: 6, layers: [layer(0, 3, 18, 30, 0)], slope: { angle: 35 } })));
  checks.push(check(w0.atLimit && w0.theta === 35 && near(w0.F, tan(30) / tan(35), 1e-5), `c = 0: atLimit, θ → β, F = ${f4(w0.F)} ≈ tan φ / tan β = ${f4(tan(30) / tan(35))}`));
  checks.push(check(w.scan.length > 5 && w.scan.every((s) => Number.isInteger(s.theta) && s.theta < beta && Number.isFinite(s.F)) && w.scan.every((s) => s.F >= w.F - 1e-9),
    `Abtastung für die Kurve: ${w.scan.length} Werte in 1°-Schritten, alle ≥ F_min`));
  // Zwei Schichten, Wasser, Auflast: Summen und Abschnitte
  const sl = computeSlope(TYPICAL());
  const t = sl.wedge;
  const th = t.theta * DEG;
  const sumN = t.parts.reduce((s, p) => s + p.N, 0);
  const sumR = t.parts.reduce((s, p) => s + p.R, 0);
  const sumL = t.parts.reduce((s, p) => s + p.l, 0);
  checks.push(check(t.parts.length === 2 && near(sumN, t.N, 1e-9) && near(sumR, t.R, 1e-9) && near(sumL, t.l, 1e-9), 'Abschnitte je Schicht: Σ N_i = N, Σ R_i = R, Σ l_i = l'));
  checks.push(check(near(t.N, (t.G + t.P) * Math.cos(th) - t.U, 1e-9) && near(t.T, (t.G + t.P) * Math.sin(th), 1e-9) && near(t.F, t.R / t.T, 1e-12),
    'N = (G + P)·cos θ − U, T = (G + P)·sin θ, F = R / T'));
  checks.push(check(t.parts.every((p) => near(p.R, Math.max(0, p.N) * tan(p.phi) + p.c * p.l, 1e-9)), 'R_i = N_i·tan φ_i + c_i·l_i'));
  const xe = t.exit.x;
  checks.push(check(near(t.P, 10 * Math.max(0, xe - 0), 1e-9), `Auflast auf dem Gleitkörper: P = q·x_Austritt = ${f4(t.P)} kN/m`));
  const dry = computeSlope({ ...TYPICAL(), gws: null }).wedge;
  checks.push(check(t.U > 0 && dry.U === 0 && t.F < dry.F, `Wasser: U = ${f4(t.U)} kN/m, F sinkt (${f4(t.F)} < ${f4(dry.F)})`));
  // Wasserkraft von Hand: waagrechter Spiegel y_w über der ganzen Fuge, Fuge durch den Fuss: u = γ_w·(y_w − y)
  const hw = slopeModel({ H: 4, gws: 0, layers: [layer(0, 3, 20, 30, 5)], slope: { angle: 45 } });
  const ww = computeSlope(hw).wedge;
  // Wasser bis OK Gelände (gekappt am Gelände): u·dl über der Fuge = γ_w·Fläche zwischen Gelände und Fuge / cos θ
  const area = 0.5 * 4 * (4 / tan(ww.theta) - 4 / tan(45)); // Dreieck Fuss–Kante–Austritt: ½ · H · Kronenstück
  checks.push(check(near(ww.U, (10 * area) / Math.cos(ww.theta * DEG), 1e-6), `Wasser bis OK Gelände: U = γ_w·A / cos θ = ${f4(ww.U)} kN/m`));
  return { title: 'Böschung: Starrkörperverfahren (ebene Gleitfuge durch den Fuss)', checks };
}

function bishopGroup() {
  const checks = [];
  // c = 0, homogen, trocken: nicht unter dem Wert der unendlichen Böschung, flache Kreise nahe daran
  const c0 = computeSlope(slopeModel({ H: 6, layers: [layer(0, 3, 18, 34, 0)], slope: { angle: 30 } }));
  const inf = tan(34) / tan(30);
  checks.push(check(c0.ok && c0.F >= inf * (1 - 2e-3) && c0.F <= inf * 1.02, `c = 0: F_min = ${f4(c0.F)} ≥ tan φ / tan β = ${f4(inf)} und nahe daran`));
  checks.push(check(c0.warnings.some((w) => w.code === 'slShallowC0' && w.params.minWidth === 3), 'c = 0: Hinweis slShallowC0 mit b_min = 3 m'));
  checks.push(check(c0.circle.entry.x - c0.circle.exit.x >= c0.geometry.minWidth - 1e-9, 'Gleitkörper mindestens b_min breit'));
  // F steigt mit c
  const byC = [0, 5, 10, 20].map((c) => computeSlope(slopeModel({ H: 6, layers: [layer(0, 3, 18, 30, c)], slope: { angle: 35 } })).F);
  checks.push(check(byC.every((F, i) => i === 0 || F > byC[i - 1]), `F steigt mit c: ${byC.map(f4).join(' < ')}`));
  // Wasser und Auflast senken F
  const base = { H: 6, layers: [layer(0, 3, 19, 30, 6)], slope: { angle: 35 } };
  const Fdry = computeSlope(slopeModel(base)).F;
  const Flevel = computeSlope(slopeModel({ ...base, gws: 2 })).F;
  const Fpar = computeSlope(slopeModel({ ...base, gws: 1, slope: { ...base.slope, water: 'parallel' } })).F;
  const Fload = computeSlope(slopeModel({ ...base, q: 30 })).F;
  const Ffar = computeSlope(slopeModel({ ...base, q: 30, slope: { ...base.slope, qDist: 40 } })).F;
  checks.push(check(Flevel < Fdry && Fpar < Fdry, `Wasser senkt F: trocken ${f4(Fdry)}, GWS ${f4(Flevel)}, Hangwasser ${f4(Fpar)}`));
  checks.push(check(Fload < Fdry && near(Ffar, Fdry, 1e-9), `Auflast an der Kante senkt F (${f4(Fload)}), weit hinten ohne Einfluss (${f4(Ffar)})`));
  // Ohne Scherwiderstand F = 0
  const none = computeSlope(slopeModel({ H: 4, layers: [layer(0, 3, 18, 0, 0)], slope: { angle: 30 } }));
  checks.push(check(none.ok && none.F === 0 && none.circle.iterations.length === 0 && none.warnings.some((w) => w.code === 'slFBelowOne'), 'φ = 0 und c = 0 → F = 0 (rechnerisch instabil)'));
  // Gesamtergebnis der typischen Böschung
  const sl = computeSlope(TYPICAL());
  const circle = sl.circle;
  checks.push(check(sl.ok && sl.governs === 'circle' && sl.F === circle.F && sl.Freq === 1.3 && sl.verdict.ok === (sl.F >= 1.3) && sl.errors.length === 0,
    `zwei Schichten, GWS, Auflast: F = ${f4(sl.F)}, massgebend der Kreis, Nachweis gegen F_erf = 1.3`));
  checks.push(check(sl.warnings.some((w) => w.code === 'slWaterAboveToe') && (sl.F < 1.3) === sl.warnings.some((w) => w.code === 'slFBelowReq'),
    'Warnungen: Wasser über dem Fuss, F < F_erf'));
  for (const c of sliceChecks(circle, sl.geometry)) checks.push(check(c.ok, `gesuchter Kreis: ${c.text}`));
  // Lamellengrenzen: Schnitt mit der Schichtgrenze (y = 3) und Rand der Auflast
  const yb = 3;
  const d = Math.sqrt(circle.R ** 2 - (yb - circle.center.y) ** 2);
  const bounds = circle.slices.map((s) => s.xL).concat(circle.slices[circle.slices.length - 1].xR);
  const crossing = [circle.center.x - d, circle.center.x + d].filter((x) => x > circle.exit.x + 1e-6 && x < circle.entry.x - 1e-6);
  checks.push(check(crossing.length > 0 && crossing.every((x) => bounds.some((b) => near(b, x, 1e-9))), 'Lamellengrenze am Schnitt Kreis/Schichtgrenze'));
  const steep = computeSlope(STEEP_LOAD()).circle;
  const sb = steep.slices.map((s) => s.xL);
  checks.push(check(steep.exit.x < 2 && steep.entry.x > 2 && sb.some((x) => near(x, 2, 1e-9)) && steep.slices.some((s) => s.P > 0) && steep.slices.every((s) => s.xR <= 2 + 1e-9 || s.xL >= 5 - 1e-9 || s.P > 0),
    'Lamellengrenze am Rand der Auflast (x = 2), Auflast nur auf den Lamellen darunter'));
  checks.push(check(near(steep.sums.P, 20 * (Math.min(5, steep.entry.x) - 2), 1e-9), `Σ P = q · belastete Breite = ${f4(steep.sums.P)} kN/m`));
  // Porenwasserdruck: waagrechter GWS am Gelände gekappt
  const uOk = circle.slices.every((s) => {
    const yw = Math.min(6 - 2, s.yG);
    return near(s.u, 10 * Math.max(0, yw - s.yB), 1e-9);
  });
  checks.push(check(uOk, 'u = γ_w · max(0, min(y_w, y_Gelände) − y_Basis) in der Lamellenmitte'));
  const par = computeSlope(slopeModel({ ...base, gws: 1, slope: { ...base.slope, water: 'parallel' } }));
  checks.push(check(par.circle.slices.every((s) => near(s.u, 10 * Math.max(0, s.yG - 1 - s.yB), 1e-9)), 'Hangwasser: u = γ_w · max(0, y_Gelände − d − y_Basis)'));
  // Geometrie nach Schema
  const geo = sl.geometry;
  const L = 6 / tan(35);
  checks.push(check(near(geo.L, L, 1e-12) && near(geo.n, L / 6, 1e-12) && near(geo.toe.x, -L, 1e-12) && geo.toe.y === 0 && geo.crest.x === 0 && geo.crest.y === 6,
    'Geometrie: Fuss (−L, 0), Kante (0, H), n = L/H'));
  checks.push(check(geo.ground.length === 4 && geo.ground[0].x === geo.xMin && geo.ground[3].x === geo.xMax && geo.xMin < -L && geo.xMax > 0 && geo.yMin <= -6,
    `Gelände (x_min, 0), (−L, 0), (0, H), (x_max, H); x ${f4(geo.xMin)} … ${f4(geo.xMax)}, y_min ${f4(geo.yMin)}`));
  checks.push(check(geo.layers[0].yTop === 6 && geo.layers[0].yBottom === 3 && geo.layers[1].yTop === 3 && geo.layers[1].yBottom === null && geo.gammaW === 10 && geo.minWidth === 3,
    'Schichten ab der Krone, unterste unbegrenzt; γ_w = 10, b_min = max(1, 0.5·H)'));
  checks.push(check(geo.load && geo.load.q === 10 && geo.load.x1 === 0 && geo.load.x2 === geo.xMax, 'Auflast ohne Breite bis zum Bildrand'));
  checks.push(check(geo.water.kind === 'level' && geo.water.depth === 2 && geo.water.line.every((p) => p.y <= groundY(geo.ground, p.x) + 1e-12)
    && geo.water.line[geo.water.line.length - 1].y === 4 && geo.water.line[0].x === geo.xMin, 'Wasserlinie über die ganze Breite, am Gelände gekappt'));
  // Alle Kreise der Suche liegen im Bild
  const box = searchBox(geo);
  checks.push(check(circle.center.x >= box.xMin - 1e-9 && circle.center.x <= box.xMax + 1e-9 && circle.center.y >= box.yMin - 1e-9 && circle.center.y <= box.yMax + 1e-9
    && circle.center.y - circle.R >= geo.yMin - 1e-9 && circle.exit.x >= geo.xMin && circle.entry.x <= geo.xMax, 'Kreis im Suchbereich, Unterkante über y_min, Gleitkörper im Bild'));
  checks.push(check(circle.search && circle.search.tested >= circle.search.valid && circle.search.valid > 100
    && ['xMin', 'xMax', 'yMin', 'yMax', 'rMin', 'rMax'].every((k) => Number.isFinite(circle.search.grid[k])),
  `Suchangaben: ${circle.search.tested} Kreise gerechnet, ${circle.search.valid} gültig`));
  return { title: 'Böschung: Lamellenverfahren nach Bishop (Plausibilität)', checks };
}

// ---------- Brute-Force: feines Raster über Austritt x_A, Eintritt x_B und halben Mittelpunktswinkel ψ ----------
// Unabhängig vom Suchraster (dieses läuft über Mittelpunkt und Radius); verankert am Fuss und an der Kante, damit
// Kreise durch den Fuss genau erfasst werden. Gleiche Grenzen wie die Suche (Mittelpunkt im Suchbereich,
// Kreisunterkante über y_min).
function bruteForce(geo, k = 32, dPsi = 3) {
  const box = searchBox(geo);
  const h = box.D / k;
  const L = geo.L;
  const xs = (from, to, anchor) => {
    const out = [];
    for (let x = anchor; x <= to + 1e-9; x += h) if (x >= from - 1e-9) out.push(x);
    for (let x = anchor - h; x >= from - 1e-9; x -= h) if (x <= to + 1e-9) out.push(x);
    return out;
  };
  const As = xs(Math.max(geo.xMin, -L - 1.5 * box.D), 0, -L);
  const Bs = xs(-L, Math.min(geo.xMax, 1.5 * box.D), 0);
  let best = null;
  let count = 0;
  for (const xa of As) {
    const ya = groundY(geo.ground, xa);
    for (const xb of Bs) {
      if (xb - xa < geo.minWidth) continue;
      const yb = groundY(geo.ground, xb);
      const half = Math.hypot(xb - xa, yb - ya) / 2;
      for (let psi = dPsi / 2; psi < 90; psi += dPsi) {
        const d = half / tan(psi);
        const R = half / Math.sin(psi * DEG);
        const xc = (xa + xb) / 2 - ((yb - ya) / (2 * half)) * d;
        const yc = (ya + yb) / 2 + ((xb - xa) / (2 * half)) * d;
        if (xc < box.xMin || xc > box.xMax || yc < box.yMin || yc > box.yMax || yc - R < geo.yMin) continue;
        count++;
        const F = circleSafety(geo, xc, yc, R);
        if (F !== null && (!best || F < best.F)) best = { F, xc, yc, R };
      }
    }
  }
  return { best, count };
}

function searchGroup() {
  const checks = [];
  const cases = [
    ['zwei Schichten, GWS, Auflast', TYPICAL()],
    ['steil 60°, Streifenlast', STEEP_LOAD()],
    ['flach 22°, weiche Schicht unter dem Fuss', WEAK_BELOW()],
  ];
  for (const [name, model] of cases) {
    const sl = computeSlope(model);
    const brute = bruteForce(sl.geometry);
    const dev = (sl.F - brute.best.F) / brute.best.F;
    checks.push(check(sl.ok && brute.best && dev <= 0.005,
      `${name}: Suche F = ${f4(sl.F)} (${sl.circle.search.tested} Kreise), Brute-Force F = ${f4(brute.best.F)} (${brute.count} Kreise), Abweichung ${(dev * 100).toFixed(2)} % ≤ 0.5 %`));
  }
  // Feineres Raster findet kein deutlich kleineres F
  const normal = computeSlope(TYPICAL());
  const finer = computeSlope(TYPICAL(), { gridScale: 2 });
  checks.push(check(finer.ok && normal.F <= finer.F * 1.002, `gridScale 2: F = ${f4(finer.F)} (normal ${f4(normal.F)})`));
  // Deterministisch
  const a = computeSlope(TYPICAL());
  const b = computeSlope(TYPICAL());
  checks.push(check(a.F === b.F && a.circle.center.x === b.circle.center.x && a.circle.center.y === b.circle.center.y && a.circle.R === b.circle.R
    && a.circle.search.tested === b.circle.search.tested && a.circle.slices.length === b.circle.slices.length && a.wedge.F === b.wedge.F,
  'deterministisch: zweimal gerechnet, gleicher Kreis, gleiche Zahl untersuchter Kreise'));
  // Einzelkreis = Ergebnis der Suche
  const again = analyseCircle(a.geometry, a.circle.center.x, a.circle.center.y, a.circle.R);
  checks.push(check(again && again.F === a.F, 'analyseCircle am gefundenen Kreis ergibt dasselbe F'));
  checks.push(check(searchCircle(a.geometry).F === a.F, 'searchCircle(geo) = computeSlope'));
  // Laufzeit (nach einem Aufwärmlauf, Median von drei Läufen)
  computeSlope(TYPICAL());
  const times = [];
  for (let i = 0; i < 3; i++) {
    const t0 = now();
    computeSlope(TYPICAL());
    times.push(now() - t0);
  }
  times.sort((x, y) => x - y);
  checks.push(check(times[1] < 200, `Laufzeit der Suche (zwei Schichten, Wasser): ${times[1].toFixed(0)} ms < 200 ms`));
  return { title: 'Böschung: Suche des massgebenden Gleitkreises', checks };
}

// ---------- Befunde der unabhängigen Nachrechnung ----------
// E4: feste Deckschicht über weicher Schicht ab dem Fuss (kritischer Kreis reicht fast 2·H unter den Fuss).
// Sollwert F = 1.2125 aus einer unabhängigen Nachrechnung (Bishop, 400 Lamellen, feine Suche ohne Tiefengrenze).
const DEEP_SOFT = () => slopeModel({ H: 6, layers: [layer(0, 6, 19, 33, 5), layer(1, 10, 18, 0.1, 25)], slope: { angle: 35 } });
// Weiche Schicht (φ ≈ 0) ab 2 m unter dem Fuss, unbegrenzt tief: bei φ = 0 und β < 53° strebt der kritische Kreis
// in die Tiefe (Taylor), die Suche endet an der Grenze 4·H
const ENDLESS_SOFT = () => slopeModel({ H: 6, layers: [layer(0, 8, 19, 30, 5), layer(1, 10, 18, 0.1, 20)], slope: { angle: 30 } });
// Hangwasser, Gleitkreis knapp neben dem Fuss
const PARALLEL = () => slopeModel({ H: 7, gws: 0.5, layers: [layer(0, 7, 20, 30, 6)], slope: { angle: 25, water: 'parallel' } });
// Taylor: φ = 0, β = 60°, H = 10 m, γ = 20 kN/m³, c = 40 kPa; Stabilitätszahl N = c / (γ·H·F) ≈ 0.191 (Taylor-Diagramm)
const TAYLOR = () => slopeModel({ H: 10, layers: [layer(0, 10, 20, 0, 40)], slope: { angle: 60 } });

function reviewGroup() {
  const checks = [];
  const has = (sl, code) => sl.warnings.some((w) => w.code === code);
  // 1. Suchtiefe: Kreise unter −H, wenn der beste Kreis die Suchtiefe berührt
  const t0 = now();
  const deep = computeSlope(DEEP_SOFT());
  const tDeep = now() - t0;
  const c = deep.circle;
  const bottom = c.center.y - c.R;
  checks.push(check(deep.ok && rel(c.F, 1.2125) <= 0.005,
    `weiche Schicht ab dem Fuss: F = ${f4(c.F)} (Nachrechnung 1.2125, Abweichung ${(100 * (c.F / 1.2125 - 1)).toFixed(2)} % ≤ 0.5 %)`));
  checks.push(check(bottom < -6 && c.search.rounds > 1 && deep.geometry.yMin <= bottom && c.exit.x >= deep.geometry.xMin && c.entry.x <= deep.geometry.xMax && !has(deep, 'slSearchEdge'),
    `Suchbereich erweitert: Kreisunterkante y = ${f4(bottom)} m unter −H, y_min = ${f4(deep.geometry.yMin)} m, ${c.search.rounds} Runden, keine Warnung`));
  const shallow = searchCircle(buildGeometry(DEEP_SOFT()));
  checks.push(check(shallow.F > c.F * 1.005, `ohne Erweiterung (Suchtiefe −H) wäre F = ${f4(shallow.F)} zu gross`));
  for (const x of sliceChecks(c, deep.geometry)) checks.push(check(x.ok, `tiefer Kreis: ${x.text}`));
  // Am Rand trotz Erweiterung: Warnung slSearchEdge
  const endless = computeSlope(ENDLESS_SOFT());
  const edge = endless.warnings.find((w) => w.code === 'slSearchEdge');
  checks.push(check(endless.ok && edge && edge.params.bottom === true && near(endless.geometry.yMin, -SEARCH_EXTEND.depth * 6, 1e-9) && endless.circle.search.edge === 'bottom',
    `weiche Schicht unbegrenzt tief: Warnung slSearchEdge, Suchtiefe bis ${endless.geometry.yMin} m = −${SEARCH_EXTEND.depth}·H, F = ${f4(endless.F)}`));
  checks.push(check(!has(computeSlope(TYPICAL()), 'slSearchEdge') && computeSlope(TYPICAL()).circle.search.rounds === 1, 'gewöhnliche Böschung: keine Erweiterung, keine Warnung'));
  // 2. c = 0: Bereich einmal vergrössert, Hinweis slShallowC0 statt slSearchEdge
  const c0 = computeSlope(slopeModel({ H: 8, layers: [layer(0, 8, 19, 35, 0)], slope: { angle: 30 } }));
  checks.push(check(c0.ok && c0.circle.search.rounds === 2 && c0.geometry.boxScale === 1 + SEARCH_EXTEND.scaleStep && has(c0, 'slShallowC0') && !has(c0, 'slSearchEdge'),
    `c = 0: Suchbereich einmal vergrössert (Faktor ${c0.geometry.boxScale}), F = ${f4(c0.F)}, Hinweis slShallowC0`));
  // 3. Splitterlamelle: Austritt wenige µm neben dem Fuss
  const par = computeSlope(PARALLEL());
  const g = par.geometry;
  const own = analyseCircle(g, -11.404448443566906, 15.32545, 15.744225);
  checks.push(check(own && own.exit.x < g.toe.x && g.toe.x - own.exit.x < 1e-5 && rel(own.F, par.F) < 1e-3,
    `Austritt ${own ? (1e6 * (g.toe.x - own.exit.x)).toFixed(1) : '–'} µm links vom Fuss: Kreis gültig, F = ${own ? f4(own.F) : '–'}`));
  let lost = 0;
  for (let k = 0; k <= 50; k++) {
    const dist = 10 ** (-1 - k / 10); // 0.1 m … 1e−6 m links vom Fuss
    const R = Math.hypot(par.circle.center.x - (g.toe.x - dist), par.circle.center.y);
    if (!analyseCircle(g, par.circle.center.x, par.circle.center.y, R)) lost++;
  }
  checks.push(check(lost === 0, `Kreise mit Austritt 1e−6 … 0.1 m links vom Fuss: ${lost} von 51 verworfen`));
  // 4. Lotrechter Eintritt bei kleinem φ: Zusatzgrenzen nach dem Mittelpunktswinkel
  const taylor = computeSlope(TAYLOR());
  const N = 40 / (20 * 10 * taylor.F);
  checks.push(check(taylor.ok && rel(N, 0.191) <= 0.02, `Taylor φ = 0, β = 60°: F = ${f4(taylor.F)}, N = c/(γ·H·F) = ${N.toFixed(4)} ≈ 0.191 (± 2 %)`));
  // Kreis mit lotrechtem Eintritt an der Kante: φ = 0 → F = c·ℓ / Σ drive mit der Bogenlänge ℓ (exakt)
  const tg = taylor.geometry;
  const [xc, yc, R] = [-4.098798528930649, 10.000604470837938, 10.139858175319716];
  const v = analyseCircle(tg, xc, yc, R);
  const vd = analyseCircle(tg, xc, yc, R, { maxArcStep: 0 });
  const angle = (p) => Math.atan2(p.y - yc, p.x - xc);
  const exact = (40 * R * (angle(v.entry) - angle(v.exit))) / v.sums.drive;
  checks.push(check(v && rel(v.F, exact) <= 0.01 && rel(vd.F, exact) > 0.03 && maxArc(v) <= SLICE_ARC.maxArcStep + 1e-9,
    `lotrechter Eintritt: F = ${f4(v.F)} (exakt ${f4(exact)}, ${v.slices.length} Lamellen); ohne Zusatzgrenzen ${f4(vd.F)}`));
  // Lamellenzahl bleibt überschaubar
  const counts = [TYPICAL(), STEEP_LOAD(), WEAK_BELOW(), DEEP_SOFT(), TAYLOR()].map((m) => computeSlope(m).circle.slices.length);
  checks.push(check(counts.every((n) => n >= 30 && n <= 60), `Lamellen der gefundenen Kreise: ${counts.join(', ')} (30 … 60)`));
  checks.push(check(tDeep < 200, `Laufzeit mit Erweiterung: ${tDeep.toFixed(0)} ms < 200 ms`));
  return { title: 'Böschung: tiefe Kreise, Rand der Suche, Splitterlamellen, lotrechter Eintritt', checks };
}

function errorGroup() {
  const checks = [];
  const codes = new Set();
  const run = (model, text, code) => {
    let sl = null;
    let crashed = null;
    try {
      sl = computeSlope(model);
    } catch (error) {
      crashed = error;
    }
    const ok = !crashed && sl && sl.ok === false && sl.errors.length > 0 && (!code || sl.errors.some((e) => e.code === code)) && sl.circle === null;
    if (sl) for (const e of [...sl.errors, ...sl.warnings]) codes.add(e.code);
    checks.push(check(ok, `${text} → ${crashed ? `Absturz ${crashed.message}` : sl.errors.map((e) => e.code).join(', ')}`));
  };
  const good = () => slopeModel({ H: 5, layers: [layer(0, 3, 19, 30, 5)], slope: { angle: 35 } });
  const withLayer = (patch) => {
    const m = good();
    Object.assign(m.layers[0], patch);
    return m;
  };
  run(slopeModel({ H: 5, layers: [] }), 'keine Schicht', 'slNoLayer');
  run({ ...good(), layers: [{ ...layer(0, 3, 19, 30, 5), side: 'passive' }] }, 'nur passive Schicht', 'slNoLayer');
  for (const angle of [0, 90, NaN, 4.9, 85.1, -30, 'x']) run(slopeModel({ H: 5, layers: [layer(0, 3, 19, 30, 5)], slope: { angle } }), `Neigung ${String(angle)}`, 'slAngleInvalid');
  for (const H of [0, -2, NaN, undefined]) run({ ...good(), H }, `H = ${String(H)}`, 'slValueInvalid');
  run({ ...good(), q: -1 }, 'q < 0', 'slValueInvalid');
  run({ ...good(), gws: -1 }, 'GWS < 0', 'slValueInvalid');
  run({ ...good(), gws: NaN }, 'GWS NaN', 'slValueInvalid');
  run(slopeModel({ H: 5, layers: [layer(0, 3, 19, 30, 5)], slope: { qDist: -1 } }), 'Abstand der Auflast < 0', 'slValueInvalid');
  run(slopeModel({ H: 5, layers: [layer(0, 3, 19, 30, 5)], slope: { qWidth: 0 } }), 'Breite der Auflast 0', 'slValueInvalid');
  run(slopeModel({ H: 5, layers: [layer(0, 3, 19, 30, 5)], slope: { Freq: 0 } }), 'F_erf = 0', 'slValueInvalid');
  run(slopeModel({ H: 5, layers: [layer(0, 3, 19, 30, 5)], slope: { Freq: NaN } }), 'F_erf NaN', 'slValueInvalid');
  for (const [patch, text] of [[{ gamma: 0 }, 'γ = 0'], [{ gamma: NaN }, 'γ NaN'], [{ phi: -1 }, 'φ < 0'], [{ phi: 90 }, 'φ = 90°'], [{ c: -2 }, 'c < 0'], [{ c: NaN }, 'c NaN'], [{ h: 0 }, 'h = 0']]) {
    run(withLayer(patch), `Schicht: ${text}`, 'slLayerInvalid');
  }
  for (const [model, text] of [[null, 'Modell null'], [undefined, 'Modell fehlt'], [{}, 'leeres Modell'], ['Böschung', 'Text statt Modell']]) run(model, text, null);
  const bad = computeSlope({ ...good(), H: -1 });
  checks.push(check(bad.geometry === null && bad.infinite === null && bad.wedge === null && bad.F === null && bad.verdict === null && bad.governs === null,
    'ungültige Eingabe: keine Geometrie, keine Ergebnisse, nie still 0'));
  checks.push(check(slopeInput({ ...good(), H: -1 }).input === null && buildGeometry({ ...good(), H: -1 }) === null, 'slopeInput/buildGeometry: ungültig → null'));
  checks.push(check(searchCircle(null) === null && analyseCircle(null, 0, 0, 1) === null && planarWedge(null) === null && infiniteSlope(null) === null,
    'Kern ohne Geometrie → null (keine Ausnahme)'));
  // Fehlendes oder unvollständiges model.slope: Standardwerte
  const noSlope = good();
  delete noSlope.slope;
  const d = computeSlope(noSlope);
  checks.push(check(d.ok && d.geometry.beta === 33.7 && d.Freq === 1.3 && d.geometry.water === null && d.geometry.load === null, 'ohne model.slope: β = 33.7°, F_erf = 1.3'));
  const partial = { ...good(), q: 5, slope: { angle: 40 } };
  const p = computeSlope(partial);
  checks.push(check(p.ok && p.geometry.beta === 40 && p.Freq === 1.3 && p.geometry.load.x1 === 0 && p.geometry.load.x2 === p.geometry.xMax, 'unvollständiges model.slope: übrige Standardwerte'));
  const unknownWater = computeSlope({ ...good(), gws: 1, slope: { angle: 35, water: 'irgendwas' } });
  checks.push(check(unknownWater.ok && unknownWater.geometry.water.kind === 'level', 'unbekannte Wasserart → waagrechter GWS'));
  const cNull = computeSlope(withLayer({ c: null }));
  checks.push(check(cNull.ok && cNull.geometry.layers[0].c === 0, 'c leer → 0'));
  for (const sl of [d, p, cNull, computeSlope(TYPICAL()), computeSlope(slopeModel({ H: 4, layers: [layer(0, 3, 18, 0, 0)], slope: { angle: 30 } }))]) {
    for (const e of [...sl.errors, ...sl.warnings]) codes.add(e.code);
  }
  codes.add('slNoCircle');

  // Meldungen: jeder verwendete Code hat DE und EN, auch mit echten Parametern
  const sample = {
    slNoLayer: {}, slAngleInvalid: { value: 90, min: 5, max: 85 }, slValueInvalid: { name: 'qWidth', value: 0 },
    slLayerInvalid: { layer: 2, name: 'phi', value: -1 }, slNoCircle: {}, slComputeFailed: { message: 'x' }, slWaterAboveToe: { depth: 2, H: 6 },
    slInfiniteNoCohesion: {}, slShallowC0: { minWidth: 3 }, slFBelowOne: { F: 0.85 }, slFBelowReq: { F: 1.21, Freq: 1.3 }, slFdBelowOne: { F: 0.93 },
    slSearchEdge: { bottom: true, yMin: -24 },
    slBermInvalid: { berm: 1, name: 'b', value: 0 }, slBermAboveCrest: { berm: 1, z: 7, H: 6 }, slBermOrder: { berm: 2, z: 2, below: 3 },
    slBermAngleInvalid: { berm: 1, value: 90, min: 5, max: 85 },
  };
  const required = ['slNoLayer', 'slAngleInvalid', 'slNoCircle', 'slWaterAboveToe', 'slInfiniteNoCohesion', 'slShallowC0', 'slFBelowOne', 'slFBelowReq'];
  checks.push(check(required.every((code) => typeof MESSAGES[code] === 'function'), 'Meldungen des Schemas vorhanden'));
  checks.push(check([...codes].every((code) => typeof MESSAGES[code] === 'function' && ALL_MESSAGES[code] === MESSAGES[code]),
    `alle Codes der Rechnung haben einen Text (${[...codes].sort().join(', ')})`));
  for (const code of Object.keys(MESSAGES)) {
    const params = sample[code] || {};
    setLanguage('de', { store: false });
    const de = message({ code, params }, { decimals: 2 });
    setLanguage('en', { store: false });
    const en = message({ code, params }, { decimals: 2 });
    setLanguage('de', { store: false });
    checks.push(check(code.startsWith('sl') && de && en && de !== en && !/undefined|NaN|\[object/.test(de + en), `${code}: „${de}“ / „${en}“`));
  }
  setLanguage('de', { store: false });
  checks.push(check(message({ code: 'slFBelowReq', params: { F: 1.2149, Freq: 1.3 } }, { decimals: 2 }).includes('1.21'), 'F in der Meldung mit den Nachkommastellen der Ergebnisse'));
  {
    const fd = message({ code: 'slFdBelowOne', params: { F: 0.9349 } }, { decimals: 2 });
    checks.push(check(fd.includes('F_d = 0.93') && fd.includes('1.00') && fd.includes('SIA 267'), `slFdBelowOne: F_d mit den Stellen der Ergebnisse gegen 1.00 („${fd}“)`));
  }
  const side = message({ code: 'slSearchEdge', params: { bottom: false, yMin: -6 } }, { decimals: 2 });
  checks.push(check(message({ code: 'slSearchEdge', params: { bottom: true, yMin: -24 } }, { decimals: 2 }).includes('−24') && side && !side.includes('−6'),
    'slSearchEdge: Suchtiefe nur bei Kreisunterkante am Rand genannt'));
  return { title: 'Böschung: Fehlerfälle und Meldungen', checks };
}

// ---------- Bermen ----------
// Böschung mit Berme: H = 6 m, unten 45° bis z = 3 m, Berme 2 m, oben 1 : 1.25 (tan = 0.8)
const BERM_UP = Math.atan(0.8) / DEG;
const BERMED = (extra = {}) => slopeModel({
  H: 6, layers: [layer(0, 2.5, 19, 30, 2), layer(1, 10, 20, 28, 8)],
  ...extra,
  slope: { angle: 45, berms: [{ z: 3, b: 2, angle: BERM_UP }], ...(extra.slope || {}) },
});
// Fläche eines Polygons (Gausssche Trapezformel)
const area = (pts) => Math.abs(pts.reduce((sum, p, i) => { const q = pts[(i + 1) % pts.length]; return sum + p.x * q.y - q.x * p.y; }, 0)) / 2;

function bermGroup() {
  const checks = [];
  // Ohne Bermen: ein Teil, keine Berme, Gelände wie bisher
  const plain = buildGeometry(TYPICAL());
  checks.push(check(plain.parts.length === 1 && plain.berms.length === 0 && plain.ground.length === 4
    && near(plain.parts[0].x0, -plain.L) && near(plain.parts[0].x1, 0) && near(plain.n, plain.L / plain.H, 1e-12) && near(plain.minWidth, Math.max(1, 0.5 * plain.H)),
  'ohne Bermen: ein Böschungsteil, Gelände (x_min, 0), (−L, 0), (0, H), (x_max, H), n = L/H, b_min = max(1, H/2)'));

  // Geometrie mit einer Berme
  const g = buildGeometry(BERMED());
  const L = 3 / tan(45) + 2 + 3 / 0.8;
  const pts = g.ground.slice(1, -1).map((q) => [q.x, q.y]);
  const want = [[-L, 0], [-L + 3, 3], [-3.75, 3], [0, 6]];
  checks.push(check(near(g.L, L, 1e-9) && pts.length === 4 && pts.every(([x, y], i) => near(x, want[i][0], 1e-9) && near(y, want[i][1], 1e-12)),
    `eine Berme: L = 3 + 2 + 3.75 = ${f4(g.L)} m, Gelände Fuss → (−5.75 | 3) → (−3.75 | 3) → Kante`));
  checks.push(check(g.parts.length === 2 && g.berms.length === 1 && near(g.parts[1].beta, BERM_UP) && near(g.parts[1].n, 1.25, 1e-12)
    && near(g.berms[0].xL, -5.75, 1e-9) && near(g.berms[0].xR, -3.75, 1e-9) && g.berms[0].b === 2 && g.berms[0].y === 3 && near(g.beta, 45) && near(g.n, 1, 1e-12),
  'Teile und Bermen nach Schema (unten β = 45°, oben 1 : 1.25)'));
  checks.push(check(near(g.minWidth, 1.5), `Mindestbreite aus dem niedrigsten Teil: max(1, 3/2) = ${f4(g.minWidth)} m`));
  // Neigung darüber leer = wie β
  const same = buildGeometry(BERMED({ slope: { berms: [{ z: 3, b: 2, angle: null }] } }));
  checks.push(check(near(same.parts[1].beta, 45) && near(same.L, 8, 1e-9), 'Neigung über der Berme leer = wie β (L = 3 + 2 + 3)'));
  // zwei Bermen
  const two = buildGeometry(BERMED({ slope: { berms: [{ z: 2, b: 1, angle: null }, { z: 4, b: 1.5, angle: 30 }] } }));
  checks.push(check(two.parts.length === 3 && two.berms.length === 2 && near(two.L, 2 + 1 + 2 + 1.5 + 2 / tan(30), 1e-9) && two.ground.length === 8,
    `zwei Bermen: drei Teile, L = ${f4(two.L)} m, Gelände mit 8 Punkten`));

  // Waagrechter Wasserspiegel: am Gelände gekappt, auch über die Berme
  const atBerm = buildGeometry(BERMED({ gws: 3 })).water.line.map((q) => [q.x, q.y]);
  checks.push(check(atBerm.length === 4 && near(atBerm[1][0], -L) && near(atBerm[2][0], -5.75, 1e-9) && near(atBerm[2][1], 3) && near(atBerm[3][1], 3),
    'GWS auf Höhe der Berme: Linie Vorland → Fuss → Berme → waagrecht'));
  const upper = buildGeometry(BERMED({ gws: 1.5 })).water.line.map((q) => [q.x, q.y]);
  checks.push(check(upper.length === 6 && near(upper[4][0], -3.75 + 1.5 * 1.25, 1e-9) && near(upper[4][1], 4.5),
    'GWS im oberen Teil: Linie folgt Böschung und Berme, schneidet den oberen Teil bei x = −1.875'));
  const plainWater = buildGeometry(slopeModel({ H: 6, gws: 2, layers: [layer(0, 9, 19, 30, 4)], slope: { angle: 35 } })).water.line;
  checks.push(check(plainWater.length === 4 && near(plainWater[2].x, -(6 / tan(35)) + (4 / 6) * (6 / tan(35)), 1e-9),
    'ohne Bermen: Wasserlinie wie bisher (vier Punkte)'));

  // Unendliche Böschung: je Schicht der steilste Teil, den sie schneidet
  const geoInf = buildGeometry(slopeModel({ H: 6, layers: [layer(0, 2, 19, 30, 0), layer(1, 10, 20, 28, 0)], slope: { angle: 45, berms: [{ z: 3, b: 2, angle: 30 }] } }));
  const inf = infiniteSlope(geoInf);
  checks.push(check(near(inf.rows[0].beta, 30) && near(inf.rows[1].beta, 45) && near(inf.beta, 45)
    && near(inf.rows[0].Fdry, tan(30) / tan(30), 1e-12) && near(inf.rows[1].Fdry, tan(28) / tan(45), 1e-12),
  'unendliche Böschung: oberste Schicht nur im oberen Teil (30°), die untere schneidet beide Teile (45°)'));

  // Starrkörper: steiler unterer Teil, die Fuge tritt auf der Berme aus; homogen und trocken nachgerechnet
  const steep = buildGeometry(slopeModel({ H: 6, layers: [layer(0, 20, 20, 30, 5)], slope: { angle: 60, berms: [{ z: 3, b: 3, angle: 60 }] } }));
  const w = planarWedge(steep);
  const exitOk = w && near(w.exit.y, 3, 1e-9) && w.exit.x > steep.berms[0].xL - 1e-9 && w.exit.x < steep.berms[0].xR + 1e-9;
  let byHand = NaN;
  if (w) {
    const toe = { x: -steep.L, y: 0 };
    const body = [toe, { x: steep.berms[0].xL, y: 3 }, { x: w.exit.x, y: 3 }];
    const G = 20 * area(body);
    const th = w.theta * DEG;
    byHand = (G * Math.cos(th) * tan(30) + (3 / Math.sin(th)) * 5) / (G * Math.sin(th));
    checks.push(check(near(w.G, G, 1e-6 * G) && near(w.l, 3 / Math.sin(th), 1e-9), `Starrkörper: G = γ·Fläche = ${f4(G)} kN/m, l = y_e / sin θ`));
  }
  checks.push(check(exitOk && near(w.F, byHand, 1e-9), `Starrkörper: Austritt auf der Berme (y = 3), F = ${f4(w && w.F)} = Handrechnung ${f4(byHand)}`));
  checks.push(check(w && w.theta < 60, 'Starrkörper: θ unter der Neigung des untersten Teils'));

  // Ganze Rechnung mit Berme: gültig, Kreis liegt im Gelände, F nicht über dem eines Kreises vom Fuss auf die Berme
  const t0 = now();
  const sl = computeSlope(BERMED({ q: 10, slope: { angle: 45, qDist: 1, berms: [{ z: 3, b: 2, angle: BERM_UP }] } }));
  const ms = now() - t0;
  const c = sl.circle;
  const onGround = c && near(groundY(sl.geometry.ground, c.entry.x), c.entry.y, 1e-6) && near(groundY(sl.geometry.ground, c.exit.x), c.exit.y, 1e-6);
  checks.push(check(sl.ok && onGround && Number.isFinite(sl.F) && sl.F > 0.5 && sl.F < 3, `Rechnung mit Berme: F = ${f4(sl.F)}, Ein- und Austritt auf dem Gelände (${ms.toFixed(0)} ms)`));
  let viaBerm = Infinity;
  for (let xc = -12; xc <= -4; xc += 0.5) for (let yc = 3; yc <= 14; yc += 0.5) {
    const R = Math.hypot(xc - sl.geometry.toe.x, yc);
    const F = circleSafety(sl.geometry, xc, yc, R);
    if (F !== null) viaBerm = Math.min(viaBerm, F);
  }
  checks.push(check(sl.F <= viaBerm + 1e-6, `Suche nicht schlechter als Kreise durch den Fuss (bestes Raster F = ${f4(viaBerm)})`));
  // Schmale Berme mit gleicher Neigung: die Suche findet fast dasselbe wie ohne Berme (der massgebende Kreis geht
  // durch den Fuss, der um die Bermenbreite nach links rückt – darum die Suche vergleichen, nicht einen festen Kreis)
  const thin = computeSlope(slopeModel({ H: 6, layers: [layer(0, 9, 19, 30, 4)], slope: { angle: 35, berms: [{ z: 3, b: 1e-7, angle: null }] } }));
  const plain2 = computeSlope(slopeModel({ H: 6, layers: [layer(0, 9, 19, 30, 4)], slope: { angle: 35 } }));
  checks.push(check(thin.ok && plain2.ok && Math.abs(thin.F - plain2.F) < 1e-4 && Math.abs(thin.wedge.F - plain2.wedge.F) < 1e-6,
    `Berme der Breite 1e−7 m: Kreis und Starrkörper wie ohne Berme (F = ${f4(thin.F)} / ${f4(plain2.F)})`));

  // Fehler der Eingabe
  const codes = (berms, H = 6) => slopeInput(slopeModel({ H, layers: [layer(0, 9, 19, 30, 4)], slope: { angle: 35, berms } })).errors.map((e) => e.code);
  checks.push(check(codes([{ z: 6, b: 2 }]).includes('slBermAboveCrest') && codes([{ z: 0, b: 2 }]).includes('slBermInvalid'), 'Berme auf oder über der Krone bzw. am Fuss: Fehler'));
  checks.push(check(codes([{ z: 3, b: 2 }, { z: 2, b: 1 }]).includes('slBermOrder') && codes([{ z: 3, b: 0 }]).includes('slBermInvalid'), 'Bermen nicht aufsteigend bzw. ohne Breite: Fehler'));
  checks.push(check(codes([{ z: 3, b: 2, angle: 90 }]).includes('slBermAngleInvalid') && codes([{ z: 3, b: 2, angle: null }]).length === 0, 'Neigung über der Berme ausserhalb 5 … 85°: Fehler; leer erlaubt'));
  checks.push(check(slopeInput(slopeModel({ H: 6, layers: [layer(0, 9, 19, 30, 4)], slope: { angle: 35, berms: [1, 2, 3, 4].map((k) => ({ z: k, b: 1 })) } })).input.berms.length === 3,
    'höchstens drei Bermen'));
  return { title: 'Böschung: Bermen', checks };
}

// ---------- Bemessungswerte nach SIA 267 ----------
// tan φ_d = tan φ / 1.2, c_d = c / 1.5, q_d = 1.3 · q, Nachweis F_d ≥ 1.0. Ohne c und q skaliert jeder Kreis genau
// mit 1/1.2 (m_α bleibt gleich, wenn F und tan φ beide durch 1.2 geteilt werden): F_d = F/1.2 am selben Kreis.
const sia = (model) => ({ ...model, slope: { ...model.slope, method: 'sia267' } });
const phiDesign = (phi) => Math.atan(tan(phi) / 1.2) / DEG;
// c = 0, q = 0: trocken mit zwei Schichten, GWS, Hangwasser, Berme; frei gewählte Werte
const SIA_PLAIN = [
  ['trocken, zwei Schichten', () => slopeModel({ H: 6, layers: [layer(0, 3, 19, 34, 0), layer(1, 8, 20, 31, 0)], slope: { angle: 27 } })],
  ['waagrechter GWS über dem Fuss', () => slopeModel({ H: 7, gws: 2.5, layers: [layer(0, 10, 20, 33, 0)], slope: { angle: 24 } })],
  ['Hangwasser', () => slopeModel({ H: 5, gws: 1, layers: [layer(0, 10, 21, 32, 0)], slope: { angle: 22, water: 'parallel' } })],
  ['Berme', () => slopeModel({ H: 6, layers: [layer(0, 2.5, 19, 33, 0), layer(1, 10, 20, 31, 0)], slope: { angle: 32, berms: [{ z: 3, b: 1.5, angle: 28 }] } })],
];
// mit Kohäsion, Auflast und GWS: der Kreis darf sich verschieben
const SIA_FULL = () => slopeModel({ H: 6, q: 15, gws: 3, layers: [layer(0, 3, 19, 29, 5), layer(1, 8, 20, 27, 12)], slope: { angle: 33, qDist: 1, qWidth: 4 } });
// homogen, trocken, c = 0: F ≈ 1.09 (≥ 1, < F_erf 1.3), F_d ≈ 0.91 (< 1)
const SIA_LOW = () => slopeModel({ H: 5, layers: [layer(0, 10, 19, 30, 0)], slope: { angle: 28 } });

function siaGroup() {
  const checks = [];
  checks.push(check(SLOPE_SIA267.gammaPhi === 1.2 && SLOPE_SIA267.gammaC === 1.5 && SLOPE_SIA267.gammaQ === 1.3 && SLOPE_SIA267.Freq === 1 && Object.isFrozen(SLOPE_SIA267),
    'Teilsicherheiten γ_φ = 1.2, γ_c = 1.5, γ_Q = 1.3, Grenze F_d ≥ 1.0'));

  // Eingabe: Bemessungswerte je Schicht und Auflast (TYPICAL: φ 30/26°, c 4/10 kN/m², q = 10 kN/m²)
  const { input, errors } = slopeInput(sia(TYPICAL()));
  const d = input && input.design;
  const [l1, l2] = input ? input.layers : [];
  checks.push(check(errors.length === 0 && d && d.method === 'sia267' && input.Freq === 1 && d.Freq === 1 && d.layers.length === 2,
    'slopeInput mit method = sia267: input.design, F_erf fest 1.0'));
  checks.push(check(near(l1.phi, 25.693380904498554, 1e-9) && near(l1.phi, phiDesign(30), 1e-12) && l1.phiK === 30 && near(l1.c, 4 / 1.5, 1e-12) && l1.cK === 4,
    `Schicht 1 von Hand: φ_d = arctan(tan 30° / 1.2) = ${f4(l1 && l1.phi)}°, c_d = 4 / 1.5 = ${f4(l1 && l1.c)} kN/m²`));
  checks.push(check(near(l2.phi, phiDesign(26), 1e-12) && l2.phiK === 26 && near(l2.c, 10 / 1.5, 1e-12) && l2.cK === 10 && l2.gamma === 20 && l2.h === 5,
    'Schicht 2: φ_d und c_d, γ und Dicke unverändert'));
  checks.push(check(near(input.q, 13, 1e-12) && input.qK === 10 && near(d.qD, 13, 1e-12) && d.qK === 10 && near(d.layers[0].phiD, l1.phi, 0) && d.layers[1].cK === 10,
    'Auflast q_d = 1.3 · 10 = 13 kN/m²; sl.design trägt φ/φ_d, c/c_d, q/q_d'));
  const geoD = buildGeometry(sia(TYPICAL()));
  const geoK = buildGeometry(TYPICAL());
  checks.push(check(near(geoD.layers[0].phi, phiDesign(30), 1e-12) && geoD.layers[0].phiK === 30 && geoD.layers[1].cK === 10 && near(geoD.load.q, 13, 1e-12) && geoD.load.qK === 10
    && geoD.layers[0].gamma === geoK.layers[0].gamma && JSON.stringify(geoD.water) === JSON.stringify(geoK.water) && JSON.stringify(geoD.ground) === JSON.stringify(geoK.ground),
  'Geometrie: Schichten mit φ_d, c_d (dazu phiK, cK), Auflast q_d (dazu qK); Gelände, Wasser und γ wie charakteristisch'));
  checks.push(check(!('phiK' in geoK.layers[0]) && !('cK' in geoK.layers[0]) && !('qK' in geoK.load) && !('design' in slopeInput(TYPICAL()).input),
    'charakteristisch: keine Felder phiK, cK, qK, design (Ergebnis wie bisher)'));
  checks.push(check(JSON.stringify(designInfo([{ id: 3, nr: 1, phi: 0, c: 0 }], 0)) === JSON.stringify({ method: 'sia267', gammaPhi: 1.2, gammaC: 1.5, gammaQ: 1.3, Freq: 1, layers: [{ id: 3, nr: 1, phiK: 0, phiD: 0, cK: 0, cD: 0 }], qK: 0, qD: 0 }),
    'designInfo: φ = 0, c = 0, q = 0 bleiben 0'));

  // F_erf zählt nicht: leer oder ungültig ist kein Fehler
  const badFreq = sia(slopeModel({ H: 6, layers: [layer(0, 9, 19, 30, 4)], slope: { angle: 35, Freq: -2 } }));
  const ownFreq = slopeModel({ H: 6, layers: [layer(0, 9, 19, 30, 4)], slope: { angle: 35, Freq: -2 } });
  checks.push(check(slopeInput(badFreq).errors.length === 0 && slopeInput(ownFreq).errors.some((e) => e.code === 'slValueInvalid' && e.params.name === 'Freq'),
    'F_erf = −2: mit SIA 267 kein Fehler (Grenze fest 1.0), charakteristisch ein Fehler'));
  // ohne Schicht: kein Ergebnis, aber sl.design mit Grenze 1.0
  const empty = computeSlope(sia(slopeModel({ H: 6, layers: [] })));
  checks.push(check(!empty.ok && empty.Freq === 1 && empty.design && empty.design.method === 'sia267' && empty.design.layers.length === 0 && !('design' in computeSlope(slopeModel({ H: 6, layers: [] }))),
    'ohne Schicht: kein Ergebnis, sl.design mit F_erf 1.0 (charakteristisch ohne sl.design)'));

  // c = 0, q = 0: F_d = F/1.2 am selben Kreis, für alle drei Verfahren
  for (const [name, mk] of SIA_PLAIN) {
    const k = computeSlope(mk());
    const s = computeSlope(sia(mk()));
    const ok = k.ok && s.ok && k.circle && s.circle;
    const same = ok && near(s.circle.center.x, k.circle.center.x, 1e-6) && near(s.circle.center.y, k.circle.center.y, 1e-6) && near(s.circle.R, k.circle.R, 1e-6);
    checks.push(check(ok && same && rel(s.F, k.F / 1.2) < 1e-5,
      `c = 0, q = 0, ${name}: F_Kreis,d = ${f4(s.F)} = F/1.2 = ${f4(k.F)}/1.2 am selben Kreis`));
    checks.push(check(ok && rel(s.infinite.governing.F, k.infinite.governing.F / 1.2) < 1e-12 && rel(s.wedge.F, k.wedge.F / 1.2) < 1e-7,
      `c = 0, q = 0, ${name}: F_∞,d = F_∞/1.2 (${f4(s.infinite.governing.F)}), F_Keil,d = F_Keil/1.2 (${f4(s.wedge.F)})`));
    checks.push(check(ok && s.verdict.Freq === 1 && s.verdict.ok === (s.F >= 1) && s.design && s.geometry.parts.length === k.geometry.parts.length,
      `${name}: Urteil F_d ≥ 1.0 (${s.verdict.ok ? 'erfüllt' : 'nicht erfüllt'})`));
  }

  // von Hand: unendliche Böschung, homogen und trocken, F_∞,d = tan φ_d / tan β = tan 30° / (1.2 · tan 28°)
  const lowK = computeSlope(SIA_LOW());
  const lowD = computeSlope(sia(SIA_LOW()));
  checks.push(check(near(lowD.infinite.governing.F, tan(30) / (1.2 * tan(28)), 1e-12) && near(lowD.infinite.governing.F, 0.9048649425331318, 1e-12),
    `von Hand: F_∞,d = tan 30° / (1.2 · tan 28°) = ${f4(lowD.infinite.governing.F)}`));
  // Warnungen: F_d < 1 → slFdBelowOne (nicht „rechnerisch instabil“, nicht F_erf)
  const codesOf = (sl) => sl.warnings.map((w) => w.code);
  checks.push(check(lowD.ok && lowD.F < 1 && !lowD.verdict.ok && codesOf(lowD).includes('slFdBelowOne') && !codesOf(lowD).includes('slFBelowOne') && !codesOf(lowD).includes('slFBelowReq'),
    `F_d = ${f4(lowD.F)} < 1: Warnung slFdBelowOne, keine slFBelowOne/slFBelowReq`));
  checks.push(check(lowK.ok && lowK.F >= 1 && codesOf(lowK).includes('slFBelowReq') && !codesOf(lowK).includes('slFdBelowOne'),
    `charakteristisch F = ${f4(lowK.F)} < F_erf 1.3: wie bisher slFBelowReq, kein slFdBelowOne`));
  const okD = computeSlope(sia(SIA_PLAIN[2][1]()));
  checks.push(check(okD.ok && okD.F >= 1 && okD.verdict.ok && !codesOf(okD).some((c) => /^slF/.test(c)), `F_d = ${f4(okD.F)} ≥ 1: Nachweis erfüllt, keine Warnung zu F`));

  // mit c und q: am selben Kreis F_d < F, die Suche findet mit Bemessungswerten höchstens dieses F_d
  const fullK = computeSlope(SIA_FULL());
  const fullD = computeSlope(sia(SIA_FULL()));
  if (fullK.ok && fullD.ok) {
    const c = fullK.circle;
    const atK = circleSafety(fullD.geometry, c.center.x, c.center.y, c.R);
    const byHand = analyseCircle(fullD.geometry, c.center.x, c.center.y, c.R);
    checks.push(check(atK !== null && atK < c.F && fullD.F <= atK + 1e-9 && fullD.F < fullK.F,
      `c > 0, q > 0: am Kreis von F = ${f4(c.F)} gilt F_d = ${f4(atK)}; die Suche findet F_d = ${f4(fullD.F)} ≤ ${f4(atK)}`));
    checks.push(check(fullK.F / fullD.F > 1.25, `c > 0, q > 0: F/F_d = ${f4(fullK.F / fullD.F)} deutlich über 1.2 (c wird stärker abgemindert als tan φ, q erhöht)`));
    // eine Lamelle mit Auflast: P aus q_d = 1.3 · 15
    const sP = byHand && byHand.slices.find((s) => s.P > 0);
    checks.push(check(sP && near(sP.P, 1.3 * 15 * sP.b, 1e-9) && (near(sP.phi, phiDesign(29), 1e-12) || near(sP.phi, phiDesign(27), 1e-12)),
      `Lamelle unter der Auflast: P = q_d · b = 19.5 · ${f4(sP && sP.b)} kN/m, φ = φ_d`));
    checks.push(check(fullD.wedge.F < fullK.wedge.F && fullD.infinite.governing.F < fullK.infinite.governing.F,
      `Starrkörper und Überschlag kleiner: F_Keil,d = ${f4(fullD.wedge.F)} < ${f4(fullK.wedge.F)}, F_∞,d = ${f4(fullD.infinite.governing.F)} < ${f4(fullK.infinite.governing.F)}`));
  } else {
    checks.push(check(false, 'c > 0, q > 0: computeSlope ohne Kreis'));
  }
  return { title: 'Böschung: Bemessungswerte nach SIA 267', checks };
}

export function testGroups() {
  return [referenceGroup(), infiniteGroup(), wedgeGroup(), bishopGroup(), searchGroup(), reviewGroup(), errorGroup(), bermGroup(), siaGroup()];
}
