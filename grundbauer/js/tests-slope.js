// Tests für die Böschung (slope.js) und ihre Meldungen (messages-slope.js).
// Referenzfälle: Sollwerte der Desktop-App (GesamtstabilitaetReferenzchecks.xojo_code, Rechenergebnisse), gespiegelt
// (x → −x), weil die Böschung im Web nach links fällt. Alle übrigen Zahlen sind frei gewählt und von Hand bzw. mit
// den geschlossenen Formeln (unendliche Böschung, Culmann) nachgerechnet.
import {
  computeSlope, buildGeometry, analyseCircle, circleSafety, searchCircle, searchBox, groundY,
  infiniteSlope, planarWedge, slopeInput, SLOPE_DEFAULTS, BISHOP, SLICE_ARC, SEARCH_EXTEND, SLOPE_SIA267, designInfo,
  OWN_CIRCLE, OWN_CIRCLE_REASONS, ownCircleInput,
  FREE_SURFACE, SPENCER, CRACK, FREE_SEARCH, FREE_COHESIVE_PHI, freeMinThickness, freeSurfaceInput, analysePolyline, searchFreeSurface,
} from './slope.js';
import { MESSAGES } from './messages-slope.js';
import { MESSAGES as ALL_MESSAGES, message, fieldPathText } from './messages.js';
import { setLanguage } from './i18n.js';
import { EXAMPLES } from './examples.js';
import { sanitizeModel, GAMMA_W } from './model.js';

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
    slOwnCircleInvalid: { reason: 'drive', x: 4, y: 7, R: 3, field: 'slope.ownCircle.x' },
    slOwnCircleLower: { F: 1.18, Fmin: 1.26, narrow: true, deep: false, outside: false, minWidth: 3, design: false },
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

// ---------- Eigener Gleitkreis (model.slope.ownCircle) ----------
// Alle Kreise und Böden frei gewählt. Bishop von Hand: dieselbe gedämpfte Fixpunktiteration mit den Lamellen des
// Kerns (W, P, U, α, φ, c), unabhängig vom Kern bis zur Maschinengenauigkeit gerechnet (der Kern hört bei 1e−6 auf).
const withOwn = (model, oc) => ({ ...model, slope: { ...model.slope, ownCircle: oc } });
function bishopByHand(slices) {
  let F = 1.5;
  for (let k = 0; k < 5000; k++) {
    let r = 0;
    let d = 0;
    for (const s of slices) {
      const tp = tan(s.phi);
      const num = s.c * s.b + Math.max(0, s.W + s.P - s.U) * tp;
      r += num / (s.cosA + (s.sinA * tp) / F);
      d += (s.W + s.P) * s.sinA;
    }
    const next = r / d;
    if (Math.abs(next - F) <= 1e-13 * Math.abs(F)) return next;
    F = (F + next) / 2;
  }
  return F;
}
// SL ohne eigenen Kreis und ohne seine Meldungen (der Rest muss gleich bleiben)
const withoutOwn = (sl) => {
  const copy = { ...sl, warnings: sl.warnings.filter((w) => !/^slOwnCircle/.test(w.code)) };
  delete copy.ownCircle;
  return JSON.stringify(copy);
};
// dünne weiche Deckschicht ohne Kohäsion: schmale Kreise darin sind ungünstiger als jeder Kreis ab b_min
const SOFT_TOP = () => slopeModel({ H: 6, layers: [layer(0, 0.7, 18, 21, 0), layer(1, 10, 20, 37, 12)], slope: { angle: 34 } });
const SOFT_TOP_OWN = { x: -0.16, y: 7.24, R: 1.84 };
// Sand ohne Kohäsion: ein sehr flacher Kreis mit fernem Mittelpunkt kommt der unendlichen Böschung näher als die Suche
const SAND = () => slopeModel({ H: 6, layers: [layer(0, 10, 18, 32, 0)], slope: { angle: 33.69 } });
const SAND_FAR = { x: -59.97, y: 86.21, R: 100.15 };

function ownCircleGroup() {
  const checks = [];
  checks.push(check(OWN_CIRCLE.lower === 1e-4 && Object.isFrozen(OWN_CIRCLE) && Object.isFrozen(OWN_CIRCLE_REASONS)
    && ['input', 'cuts', 'above', 'empty', 'drive', 'mAlpha', 'water', 'iteration', 'other'].every((r) => OWN_CIRCLE_REASONS.includes(r)),
  'Konstanten: Toleranz des Vergleichs 1e−4, Gründe eines ungültigen Kreises'));

  // ohne eigenen Kreis: kein Feld, Ergebnis gleich wie mit ownCircle: null bzw. ohne das Feld
  const base = computeSlope(TYPICAL());
  const noField = TYPICAL();
  delete noField.slope.ownCircle;
  checks.push(check(!('ownCircle' in base) && JSON.stringify(computeSlope(withOwn(TYPICAL(), null))) === JSON.stringify(base)
    && JSON.stringify(computeSlope(noField)) === JSON.stringify(base) && ownCircleInput(TYPICAL()) === null && ownCircleInput({ slope: { ownCircle: [1, 2, 3] } }) === null,
  'ohne eigenen Kreis (null oder ohne Feld): kein sl.ownCircle, Ergebnis Zeichen für Zeichen gleich'));

  // eigener Kreis = gesuchter Kreis: gleiches F, Rest des Ergebnisses unverändert
  const c = base.circle;
  const same = computeSlope(withOwn(TYPICAL(), { x: c.center.x, y: c.center.y, R: c.R }));
  const so = same.ownCircle;
  checks.push(check(so && so.valid && so.F === c.F && so.compare && so.compare.F === c.F && Math.abs(so.compare.dF) < 1e-12 && !so.compare.lower
    && so.slices.length === c.slices.length && JSON.stringify(so.arc) === JSON.stringify(c.arc) && so.search === null && so.reason === null,
  `eigener Kreis = gesuchter Kreis: F_eigen = F = ${f4(so && so.F)}, gleiche Lamellen und gleicher Bogen`));
  checks.push(check(withoutOwn(same) === JSON.stringify(base) && !same.warnings.some((w) => /^slOwn/.test(w.code)) && same.F === base.F && same.verdict.ok === base.verdict.ok,
    'mit eigenem Kreis bleibt der Rest des Ergebnisses (Suche, F_min, Urteil, Meldungen) Zeichen für Zeichen gleich'));

  // tiefer Kreis mit Wasser und Auflast: F wie analyseCircle und wie Bishop von Hand
  const deep = computeSlope(withOwn(TYPICAL(), { x: -3, y: 8, R: 12 }));
  const dc = deep.ownCircle;
  const byCore = analyseCircle(deep.geometry, -3, 8, 12, { anyWidth: true });
  checks.push(check(dc && dc.valid && byCore && dc.F === byCore.F && rel(dc.F, bishopByHand(dc.slices)) < 1e-5 && dc.sums.U > 0 && dc.sums.P > 0,
    `M (−3 | 8), R = 12: F_eigen = ${f4(dc && dc.F)} = analyseCircle = Bishop von Hand (${f4(dc && bishopByHand(dc.slices))}); mit U und P`));
  checks.push(...sliceChecks(dc, deep.geometry).map((x) => check(x.ok, `M (−3 | 8), R = 12: ${x.text}`)));
  checks.push(check(near(dc.width, dc.entry.x - dc.exit.x, 1e-12) && dc.minWidth === deep.geometry.minWidth && !dc.compare.narrow && dc.compare.dF > 0 && !dc.compare.lower
    && near(dc.entry.y, 6, 1e-9) && near(dc.exit.y, 0, 1e-9) && dc.exit.x < deep.geometry.toe.x,
  `M (−3 | 8), R = 12: Eintritt auf der Krone, Austritt vor dem Fuss, Breite ${f4(dc.width)} m, F_eigen > F_min`));

  // Kreis unter dem Fuss, schmaler als b_min: gültig (b_min gilt nicht), die Suche nähme ihn nicht
  const toeC = { x: -8.27, y: 1.5, R: 1.65 };
  const low = computeSlope(withOwn(TYPICAL(), toeC));
  const lc = low.ownCircle;
  checks.push(check(lc && lc.valid && lc.width < low.geometry.minWidth && lc.compare.narrow && Math.min(...lc.arc.map((p) => p.y)) < -0.1 && lc.exit.x < low.geometry.toe.x
    && analyseCircle(low.geometry, toeC.x, toeC.y, toeC.R) === null && analyseCircle(low.geometry, toeC.x, toeC.y, toeC.R, { anyWidth: true }).F === lc.F,
  `M (−8.27 | 1.5), R = 1.65: unter dem Fuss, Breite ${f4(lc && lc.width)} m < b_min = ${f4(low.geometry.minWidth)} m – gültig, F_eigen = ${f4(lc && lc.F)}; mit b_min ungültig`));
  checks.push(check(lc && rel(lc.F, bishopByHand(lc.slices)) < 1e-5 && lc.sums.U > 0 && sliceChecks(lc, low.geometry).every((x) => x.ok),
    'Kreis unter dem Fuss: Bishop von Hand, Lamellen nach den Formeln, Wasser unter dem Spiegel'));

  // Hangwasser und Bermen: dieselben Regeln wie die Suche
  const PARALLEL_OWN = computeSlope(withOwn(PARALLEL(), { x: -8, y: 12, R: 13 }));
  const po = PARALLEL_OWN.ownCircle;
  checks.push(check(po && po.valid && po.sums.U > 0 && po.F === analyseCircle(PARALLEL_OWN.geometry, -8, 12, 13, { anyWidth: true }).F && rel(po.F, bishopByHand(po.slices)) < 1e-5,
    `Hangwasser, M (−8 | 12), R = 13: F_eigen = ${f4(po && po.F)} (U > 0, wie analyseCircle und von Hand)`));
  const bermOwn = computeSlope(withOwn(BERMED(), { x: -3, y: 8, R: 5.3 }));
  const bo = bermOwn.ownCircle;
  const berm1 = bermOwn.geometry.berms[0];
  checks.push(check(bo && bo.valid && near(bo.exit.y, berm1.y, 1e-9) && bo.exit.x > berm1.xL && bo.exit.x < berm1.xR && near(bo.entry.y, 6, 1e-9)
    && bo.F === analyseCircle(bermOwn.geometry, -3, 8, 5.3, { anyWidth: true }).F && sliceChecks(bo, bermOwn.geometry).every((x) => x.ok),
  `Berme, M (−3 | 8), R = 5.3: Austritt auf der Berme, Eintritt auf der Krone, F_eigen = ${f4(bo && bo.F)}`));

  // SIA 267: Bemessungswerte auch für den eigenen Kreis; c = 0, q = 0 → F_eigen,d = F_eigen / 1.2 am selben Kreis
  const plain = SIA_PLAIN[0][1]();
  const pk = computeSlope(plain);
  const pc = { x: pk.circle.center.x, y: pk.circle.center.y, R: pk.circle.R };
  const ownK = computeSlope(withOwn(plain, pc)).ownCircle;
  const sd = computeSlope(withOwn(sia(plain), pc));
  checks.push(check(ownK.valid && sd.ownCircle.valid && rel(sd.ownCircle.F, ownK.F / 1.2) < 1e-6 && sd.ownCircle.F === analyseCircle(sd.geometry, pc.x, pc.y, pc.R, { anyWidth: true }).F
    && sd.F === computeSlope(sia(plain)).F && sd.verdict.Freq === 1,
  `SIA 267, c = 0, q = 0: F_eigen,d = ${f4(sd.ownCircle.F)} = F_eigen/1.2 = ${f4(ownK.F)}/1.2; Nachweis unverändert`));

  // ungünstiger als die Suche: Hinweis, Urteil und F_min bleiben
  const softBase = computeSlope(SOFT_TOP());
  const soft = computeSlope(withOwn(SOFT_TOP(), SOFT_TOP_OWN));
  const st = soft.ownCircle;
  const lowerWarn = soft.warnings.find((w) => w.code === 'slOwnCircleLower');
  checks.push(check(st && st.valid && st.compare.lower && st.compare.narrow && !st.compare.deep && !st.compare.outside && st.F < soft.F - 0.1
    && soft.F === softBase.F && JSON.stringify(soft.verdict) === JSON.stringify(softBase.verdict) && withoutOwn(soft) === JSON.stringify(softBase)
    && lowerWarn && lowerWarn.params.F === st.F && lowerWarn.params.Fmin === soft.F && lowerWarn.params.narrow === true && lowerWarn.params.design === false,
  `weiche Deckschicht: F_eigen = ${f4(st && st.F)} < F_min = ${f4(soft.F)} (schmaler als b_min) – Hinweis slOwnCircleLower, Urteil und F_min unverändert`));
  checks.push(check(st && rel(st.F, bishopByHand(st.slices)) < 1e-5 && st.slices.every((s) => s.id === 0),
    'weiche Deckschicht: Bishop von Hand, alle Lamellen in der Deckschicht'));
  const far = computeSlope(withOwn(SAND(), SAND_FAR));
  const fo = far.ownCircle;
  checks.push(check(fo && fo.valid && fo.compare.lower && fo.compare.deep && fo.compare.outside && !fo.compare.narrow && fo.F < far.F && fo.F > far.infinite.governing.F - 1e-3
    && far.warnings.some((w) => w.code === 'slOwnCircleLower' && w.params.outside && w.params.deep),
  `Sand, ferner Mittelpunkt: F_eigen = ${f4(fo && fo.F)} < F_min = ${f4(far.F)} (Mittelpunkt ausserhalb, unter der Suchtiefe), nahe F_∞ = ${f4(far.infinite.governing.F)}`));

  // ungültige Kreise: Grund und Meldung am Feld, die übrige Rechnung läuft weiter
  const bad = [
    ['über dem Gelände', { x: -4, y: 20, R: 5 }, 'cuts'],
    ['ganz im Boden', { x: -4, y: -20, R: 5 }, 'cuts'],
    ['Mittelpunkt tief am Fuss', { x: -2, y: 3, R: 6 }, 'cuts'],
    ['Mittelpunkt rechts auf der Krone', { x: 8, y: 7, R: 4 }, 'drive'],
    ['x keine Zahl', { x: NaN, y: 5, R: 3 }, 'input'],
    ['R = 0', { x: 1, y: 5, R: 0 }, 'input'],
    ['R fehlt', { x: 1, y: 5, R: null }, 'input'],
  ];
  for (const [name, oc, reason] of bad) {
    const s = computeSlope(withOwn(TYPICAL(), oc));
    const o = s.ownCircle;
    const w = s.warnings.find((x) => x.code === 'slOwnCircleInvalid');
    checks.push(check(o && !o.valid && o.reason === reason && o.F === null && o.slices.length === 0 && o.arc.length === 0 && o.compare === null
      && w && w.params.reason === reason && w.params.field === 'slope.ownCircle.x' && s.ok && withoutOwn(s) === JSON.stringify(base),
    `ungültig (${name}): Grund „${o && o.reason}“, Meldung am Feld x_M, Suche und Urteil unverändert`));
  }
  // analyseCircle mit why: derselbe Grund; ohne anyWidth wie bisher
  const why = {};
  checks.push(check(analyseCircle(base.geometry, 8, 7, 4, { anyWidth: true, why }) === null && why.reason === 'drive'
    && analyseCircle(base.geometry, -4, 20, 5, { anyWidth: true, why }) === null && why.reason === 'cuts',
  'analyseCircle(…, { anyWidth, why }): Grund in why.reason'));

  // Meldungen: jeder Grund in DE und EN, ungünstiger Kreis mit Gründen und Index d
  for (const reason of [...OWN_CIRCLE_REASONS, 'unbekannt']) {
    setLanguage('de', { store: false });
    const de = message({ code: 'slOwnCircleInvalid', params: { reason, x: -3.5, y: 9, R: 11.25 } });
    setLanguage('en', { store: false });
    const en = message({ code: 'slOwnCircleInvalid', params: { reason, x: -3.5, y: 9, R: 11.25 } });
    setLanguage('de', { store: false });
    checks.push(check(de.includes('−3.5 | 9') && de.includes('R = 11.25 m') && de.includes('Suche und Nachweis gelten unverändert') && en.includes('Own slip circle') && de !== en
      && !/undefined|NaN|\[object/.test(de + en), `slOwnCircleInvalid (${reason}): „${de}“`));
  }
  setLanguage('de', { store: false });
  const msgLower = (p) => message({ code: 'slOwnCircleLower', params: { F: 1.2312, Fmin: 1.2348, minWidth: 2.5, design: false, ...p } }, { decimals: 2 });
  const m1 = msgLower({ narrow: true });
  const m2 = msgLower({ deep: true, outside: true });
  const m3 = msgLower({});
  const m4 = msgLower({ design: true, narrow: true });
  checks.push(check(m1.includes('F_eigen = 1.231 < F_min = 1.235') && m1.includes('b_min = 2.5 m') && m1.includes('Das Urteil bleibt beim gesuchten Kreis'),
    `slOwnCircleLower: Zahlen mit so vielen Stellen, dass sie sich unterscheiden („${m1}“)`));
  checks.push(check(m2.includes('Der Kreis reicht unter die Suchtiefe; sein Mittelpunkt liegt ausserhalb des Suchbereichs') && m3.includes('nicht gefunden') && m4.includes('F_eigen,d') && m4.includes('F_d = '),
    'slOwnCircleLower: Gründe (Suchtiefe, Suchbereich, nicht gefunden) und Index d mit SIA 267'));
  return { title: 'Böschung: eigener Gleitkreis', checks };
}

// ---------- Freie Gleitfläche nach Spencer ----------
const withFree = (model, on = true) => ({ ...model, slope: { ...model.slope, freeSurface: on } });
// dünne weiche Schicht knapp unter dem Fuss (frei gewählt): eine Fläche darin ist deutlich ungünstiger als jeder Kreis
const WEAK_LAYER = () => slopeModel({ H: 6, layers: [layer(0, 6.5, 19, 31, 6), layer(1, 0.5, 18.5, 13, 2), layer(2, 10, 20.5, 34, 15)], slope: { angle: 30 } });
// φ der Schicht auf Höhe y (Oberkante gehört zur Schicht darüber, wie layerAt knapp über y)
const phiAtY = (geo, y) => {
  const l = geo.layers.find((k) => y + 1e-7 <= k.yTop + 1e-12 && (k.yBottom === null || y + 1e-7 > k.yBottom));
  return l ? l.phi : 0;
};
// Q einer Lamelle aus F und θ nach der Formel des Auftrags (unabhängig vom Löser):
// Q = [c·b/(F·cos α) + (V·cos α − u·b/cos α)·tan φ/F − V·sin α] / [cos(α − θ)·(1 + tan(α − θ)·tan φ/F)]
// H: waagrechte Kraft zum Austritt hin auf die Lamelle (Wasser im Zugriss, nur an der letzten Lamelle)
function spencerQ(s, F, thetaDeg, H = 0) {
  const a = s.alpha * DEG;
  const t = thetaDeg * DEG;
  const tp = tan(s.phi);
  const V = s.W + s.P;
  const num = (s.c * s.b) / (F * Math.cos(a)) + ((V * Math.cos(a) - H * Math.sin(a) - (s.u * s.b) / Math.cos(a)) * tp) / F - V * Math.sin(a) - H * Math.cos(a);
  return num / (Math.cos(a - t) * (1 + (Math.tan(a - t) * tp) / F));
}
// Prüfungen einer Fläche: Lamellen nach den Formeln, Gleichgewicht von Hand, Zwischenkräfte, Lage, Zulässigkeit
function freeChecks(f, geo, name) {
  const out = [];
  if (!f) return [check(false, `${name}: keine freie Fläche`)];
  const th = f.theta * DEG;
  // Zugriss mit Wasser: P_w = ½·γ_w·h_w² waagrecht zum Austritt hin auf die letzte Lamelle, Angriff h_w / 3 über dem Rissgrund
  const ck = f.crack || null;
  const Pw = ck ? 0.5 * GAMMA_W * ck.water * ck.water : 0;
  const lastS = f.slices[f.slices.length - 1];
  let ok = true;
  let width = 0;
  let sumQ = 0;
  let sumM = 0;
  for (const s of f.slices) {
    const a = s.alpha * DEG;
    const tp = tan(s.phi);
    const V = s.W + s.P;
    const l = s.b / s.cosA;
    const H = s === lastS ? Pw : 0;
    const Q = spencerQ(s, f.F, f.theta, H);
    const scale = Math.max(1, V);
    if (!near(s.l, l, 1e-12 * Math.max(1, l)) || !near(s.resist, s.c * l + (V * s.cosA - H * s.sinA - s.u * l) * tp, 1e-9 * scale) || !near(s.drive, V * s.sinA + H * s.cosA, 1e-9 * scale)
      || !near(s.den, Math.cos(a - th) + (Math.sin(a - th) * tp) / f.F, 1e-12) || !near(s.Q, Q, 1e-8 * scale)
      || !near(s.N, V * s.cosA - s.Q * Math.sin(a - th) - H * s.sinA, 1e-8 * scale) || !near(s.S, V * s.sinA + s.Q * Math.cos(a - th) + H * s.cosA, 1e-8 * scale)
      || !near(s.S, (s.c * l + (s.N - s.u * l) * tp) / f.F, 1e-7 * scale)
      || !near(s.tanA, s.sinA / s.cosA, 1e-12) || !near(s.alpha, Math.atan(s.tanA) / DEG, 1e-9) || !near(s.U, s.u * s.b, 1e-9) || !(s.h > 0)
      || !near(s.xB, s.xM, 0) || !(s.den > 0)) ok = false;
    width += s.b;
    sumQ += Q;
    sumM += Q * ((s.xB - f.point.x) * Math.sin(th) - (s.yB - f.point.y) * Math.cos(th));
  }
  // Wasser im Riss greift am Riss an, nicht an der Basismitte der letzten Lamelle
  if (Pw > 0) sumM += Pw * (ck.yBottom + ck.water / 3 - lastS.yB);
  const V = f.sums.V;
  out.push(check(ok, `${name}: Lamellen – Q nach der Formel aus F und θ, N = V·cos α − Q·sin(α − θ), S = V·sin α + Q·cos(α − θ) = (c·l + (N − u·l)·tan φ)/F${Pw > 0 ? `, an der letzten Lamelle mit P_w = ${f4(Pw)} kN/m aus dem Riss` : ''}`));
  // Gleichgewicht des ganzen Körpers von Hand mit N, S und V (ohne Q) und dem Wasser im Riss: Σ F_x, Σ F_y und Σ M um den
  // Bezugspunkt
  let Fx = -Pw;
  let Fy = 0;
  let M = Pw > 0 ? Pw * (ck.yBottom + ck.water / 3 - f.point.y) : 0;
  for (const s of f.slices) {
    const fx = -s.N * s.sinA + s.S * s.cosA;
    const fy = s.N * s.cosA + s.S * s.sinA - (s.W + s.P);
    Fx += fx;
    Fy += fy;
    M += (s.xB - f.point.x) * fy - (s.yB - f.point.y) * fx;
  }
  const big = V * Math.max(1, f.width);
  out.push(check(Math.abs(sumQ) <= 1e-6 * V && Math.abs(sumM) <= 1e-6 * big && Math.abs(Fx) <= 1e-6 * V && Math.abs(Fy) <= 1e-6 * V && Math.abs(M) <= 1e-6 * big
    && Math.abs(f.residuals.force) <= 1e-6 * V && Math.abs(f.residuals.moment) <= 1e-6 * big && near(f.residuals.force, sumQ, 1e-6 * V),
  `${name}: Gleichgewicht von Hand – Σ Q = ${sumQ.toExponential(1)}, Σ M = ${sumM.toExponential(1)}; mit N, S, V: Σ F_x = ${Fx.toExponential(1)}, Σ F_y = ${Fy.toExponential(1)}, Σ M = ${M.toExponential(1)} (bei Σ V = ${f4(V)} kN/m)`));
  // Zwischenkräfte: beginnen am Austritt mit 0, Z_k = Z_(k−1) + Q_k, enden am Eintritt bei 0
  const z = f.interslice;
  let zOk = z.length === f.slices.length + 1 && z[0].Z === 0 && z[0].E === 0 && z[0].X === 0 && near(z[0].x, f.exit.x, 0);
  for (let k = 1; zOk && k < z.length; k++) {
    const s = f.slices[k - 1];
    if (!near(z[k].Z, z[k - 1].Z + s.Q, 1e-9 * Math.max(1, Math.abs(z[k].Z))) || !near(z[k].x, s.xR, 0)
      || !near(z[k].E, z[k].Z * Math.cos(th), 1e-9 * Math.max(1, Math.abs(z[k].Z))) || !near(z[k].X, z[k].Z * Math.sin(th), 1e-9 * Math.max(1, Math.abs(z[k].Z)))) zOk = false;
  }
  const zMax = Math.max(...z.map((q) => Math.abs(q.Z)));
  out.push(check(zOk && Math.abs(z[z.length - 1].Z) <= 1e-6 * V && zMax > 0 && near(z[z.length - 1].x, f.entry.x, 1e-9),
    `${name}: Zwischenkräfte Z = 0 am Austritt, kumulativ, Z = ${z[z.length - 1].Z.toExponential(1)} am Eintritt (grösstes |Z| = ${f4(zMax)} kN/m), E = Z·cos θ, X = Z·sin θ`));
  const last = f.iterations[f.iterations.length - 1];
  out.push(check(f.method === 'spencer' && f.iterations.length >= 1 && last && near(last.theta, f.theta, 1e-9) && near(last.Ff, f.F, 1e-12) && rel(last.Fm, last.Ff) <= 1e-8
    && Math.abs(f.theta) <= SPENCER.maxTheta && f.F > 0,
  `${name}: Iteration (θ | F_f | F_m) endet bei θ = ${f.theta.toFixed(2)}° mit F_f = F_m = F = ${f4(f.F)} (${f.iterations.length} Schritte)`));
  // Lage und Zulässigkeit
  const ex = f.nodes[0];
  const en = f.nodes[f.nodes.length - 1];
  // ohne Riss endet die Fläche oben auf dem Gelände; mit Riss am Rissgrund lotrecht unter dem Eintritt (oben am Riss)
  const top = ck ? near(en.y, ck.yBottom, 0) && near(en.x, ck.x, 0) && near(f.entry.y, groundY(geo.ground, ck.x), 1e-6) && near(f.entry.y, ck.yTop, 0)
    && near(ck.depth, ck.yTop - ck.yBottom, 1e-12) && ck.depth > 0 && ck.water >= 0
    : near(en.y, groundY(geo.ground, en.x), 1e-6);
  let shape = f.nodes.length >= 2 && near(ex.y, groundY(geo.ground, ex.x), 1e-6) && top && near(f.entry.x, en.x, 0) && near(f.exit.x, ex.x, 0);
  let rankine = true;
  let prev = -Infinity;
  for (let i = 1; i < f.nodes.length; i++) {
    const a = f.nodes[i - 1];
    const b = f.nodes[i];
    const t = (b.y - a.y) / (b.x - a.x);
    const alpha = Math.atan(t) / DEG;
    const phi = phiAtY(geo, (a.y + b.y) / 2);
    if (!(b.x > a.x) || t < prev - 1e-9 || Math.abs(alpha) > FREE_SURFACE.maxAlpha + 1e-9 || b.y < geo.yMin - 1e-9) shape = false;
    if (alpha > 45 + phi / 2 + 1e-6 || alpha < -(45 - phi / 2) - 1e-6) rankine = false;
    prev = t;
  }
  const inside = f.slices.every((x) => x.yG > x.yB && x.xL >= ex.x - 1e-12 && x.xR <= en.x + 1e-12)
    && f.slices.every((x) => {
      const l = geo.layers.find((k) => k.id === x.id);
      return l && x.yB <= (l.yTop + 1e-7) && (l.yBottom === null || x.yB >= l.yBottom - 1e-7);
    });
  // Lücken zwischen den Lamellen nur dort, wo ein Splitter (b/cos α ≤ 1e−5 der Breite) wegfällt, wie bei Bishop
  let gaps = true;
  for (let k = 1; k < f.slices.length; k++) if (f.slices[k].xL - f.slices[k - 1].xR > 1e-5 * f.width + 1e-12) gaps = false;
  out.push(check(shape && rankine && inside && gaps && Math.abs(width - f.width) <= 1e-4 * f.width && near(f.width, f.entry.x - f.exit.x, 1e-12) && f.width >= geo.minWidth - 1e-9,
    `${name}: Enden auf dem Gelände, Neigung nimmt zum Eintritt nie ab, |α| ≤ 85° und innerhalb der Grenzwinkel nach Rankine, unter dem Gelände, Basis in ihrer Schicht, Lamellen lückenlos (bis auf Splitter), Breite ≥ b_min`));
  // Zug von Hand: N′ = N − u·l je Basis, Σ negative / Σ positive N′, −E_min / E_max an den inneren Grenzen
  let neg = 0;
  let pos = 0;
  let nOk = true;
  for (const s of f.slices) {
    if (!near(s.Neff, s.N - s.u * s.l, 1e-9 * Math.max(1, Math.abs(s.N)))) nOk = false;
    if (s.Neff < 0) neg -= s.Neff;
    else pos += s.Neff;
  }
  const innerE = f.interslice.slice(1, -1).map((q) => q.E);
  const Emin = Math.min(...innerE);
  const Emax = Math.max(...innerE);
  const tz = f.tension;
  const tN = pos > 0 ? neg / pos : 0;
  const tE = Emin < 0 ? -Emin / Emax : 0;
  out.push(check(nOk && tz && near(tz.negN, neg, 1e-9 * Math.max(1, pos)) && near(tz.posN, pos, 1e-9 * Math.max(1, pos)) && near(tz.N, tN, 1e-9) && near(tz.Emin, Emin, 0) && near(tz.Emax, Emax, 0)
    && near(tz.E, tE, 1e-12) && tz.limitN === SPENCER.tensionN && tz.limitE === SPENCER.tensionE && tz.ok === (tz.N <= SPENCER.tensionN && tz.E <= SPENCER.tensionE),
  `${name}: Zug – N′ = N − u·l, Σ N′<0 / Σ N′>0 = ${tz ? tz.N.toFixed(4) : "…"} (≤ ${SPENCER.tensionN}), −E_min / E_max = ${tz ? tz.E.toFixed(3) : "…"} (≤ ${SPENCER.tensionE}) → ${tz && tz.ok ? "zulässig" : "zu viel Zug"}`));
  const t = thicknessByHand(geo, f.nodes);
  out.push(check(near(f.thickness, t, 1e-9) && near(f.minThickness, geo.minWidth / 5, 1e-12) && f.thickness >= f.minThickness - 1e-9,
    `${name}: Dicke t = ${f4(t)} m ≥ t_min = b_min / 5 = ${f4(f.minThickness)} m`));
  return out;
}
// Dicke des Gleitkörpers von Hand: grösster lotrechter Abstand Gelände − Fläche an den Knoten und Geländeknicken
function thicknessByHand(geo, nodes) {
  const x0 = nodes[0].x;
  const x1 = nodes[nodes.length - 1].x;
  const yAt = (x) => {
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1];
      const b = nodes[i];
      if (x >= a.x && x <= b.x) return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
    }
    return NaN;
  };
  const xs = nodes.map((q) => q.x).concat(geo.ground.map((q) => q.x).filter((x) => x > x0 && x < x1));
  return Math.max(...xs.map((x) => groundY(geo.ground, x) - yAt(x)));
}
// Bishop-Kreis der Suche als feines Polygon (48 gleiche Winkelteile)
function circlePolygon(sl, options = {}) {
  const c = sl.circle;
  const t0 = Math.atan2(c.exit.x - c.center.x, c.center.y - c.exit.y);
  const t1 = Math.atan2(c.entry.x - c.center.x, c.center.y - c.entry.y);
  const nodes = [c.exit];
  for (let k = 1; k < 48; k++) {
    const t = t0 + ((t1 - t0) * k) / 48;
    nodes.push({ x: c.center.x + c.R * Math.sin(t), y: c.center.y - c.R * Math.cos(t) });
  }
  nodes.push(c.entry);
  return analysePolyline(sl.geometry, nodes, options);
}

function freeGroup() {
  const checks = [];
  checks.push(check(Object.isFrozen(FREE_SURFACE) && Object.isFrozen(SPENCER) && Object.isFrozen(FREE_SEARCH) && FREE_SURFACE.maxAlpha === 85
    && SPENCER.tolerance === 1e-9 && SPENCER.searchTolerance === 1e-7 && SPENCER.maxTheta === 60 && SPENCER.minDen === 1e-9 && SPENCER.scan === 5 && SPENCER.maxIterations === 60
    && SPENCER.tensionN === 0.05 && SPENCER.tensionE === 0.5 && FREE_COHESIVE_PHI === 5
    && FREE_SEARCH.segments === 6 && FREE_SEARCH.refine === 12 && FREE_SEARCH.spencer === 2 && FREE_SEARCH.roughTol > FREE_SEARCH.spencerTol && FREE_SEARCH.spencerTol > FREE_SEARCH.tol,
  'Konstanten: steilster Abschnitt 85°; Spencer Toleranz 1e−9 (Suche 1e−7), |θ| ≤ 60°, Nenner > 1e−9 (wie m_α bei Bishop), Abtasten in 5°; Zug N′ ≤ 5 %, E ≥ −50 %; Hinweis slFreeCohesive bis φ = 5°; Suche 6 → 12 Abschnitte, 2 Kandidaten aus der Grobsuche'));

  // Umschalter aus: kein Feld, Ergebnis Zeichen für Zeichen gleich (auch ohne das Feld und mit Unsinn)
  const base = computeSlope(TYPICAL());
  const noField = TYPICAL();
  delete noField.slope.freeSurface;
  checks.push(check(!('free' in base) && base.governs === 'circle' && JSON.stringify(computeSlope(withFree(TYPICAL(), false))) === JSON.stringify(base) && JSON.stringify(computeSlope(noField)) === JSON.stringify(base)
    && JSON.stringify(computeSlope(withFree(TYPICAL(), 'true'))) === JSON.stringify(base) && !freeSurfaceInput(withFree(TYPICAL(), 1)) && freeSurfaceInput(withFree(TYPICAL())) && !freeSurfaceInput(null)
    && JSON.stringify(computeSlope({ ...TYPICAL(), slope: { ...TYPICAL().slope, janbu: true } })) === JSON.stringify(base),
  'Umschalter aus (false, ohne Feld, kein Wahrheitswert, altes Feld janbu): kein sl.free, Ergebnis Zeichen für Zeichen gleich'));

  // eingeschaltet: Kreis, Starrkörper und Überschlag bleiben; massgebend das kleinere F
  const on = computeSlope(withFree(TYPICAL()));
  const j = on.free;
  checks.push(check(on.ok && j && JSON.stringify(on.circle) === JSON.stringify(base.circle) && JSON.stringify(on.wedge) === JSON.stringify(base.wedge) && JSON.stringify(on.infinite) === JSON.stringify(base.infinite)
    && on.F === Math.min(j.F, on.circle.F) && on.governs === (j.F < on.circle.F ? 'free' : 'circle') && on.verdict.F === on.F && on.verdict.ok === (on.F >= on.Freq) && j.design === false,
  `zwei Schichten, GWS, Auflast: F_Kreis = ${f4(on.circle.F)}, F_Spencer = ${f4(j && j.F)} (θ = ${j && j.theta.toFixed(2)}°) → massgebend ${on.governs}`));
  checks.push(...freeChecks(j, on.geometry, 'zwei Schichten, GWS, Auflast'));
  checks.push(check(j.crack === null && j.tension.ok, 'ohne zu viel Zug kein Zugriss (crack: null), die Fläche endet oben auf dem Gelände'));
  const KINDS = ['circle', 'grid', 'layer', 'rankine', 'wedge'];
  checks.push(check(j.sums.U > 0 && j.sums.P > 0 && near(j.sums.V, j.sums.W + j.sums.P, 1e-9) && j.slices.some((x) => x.u > 0) && j.slices.some((x) => x.P > 0) && KINDS.includes(j.start)
    && j.search.starts === j.search.kinds.length && j.search.kinds.every((k) => KINDS.includes(k)) && j.search.valid <= j.search.tested && j.search.spencerValid <= j.search.spencerTested
    && j.search.candidates >= 1 && j.search.kinds.includes('layer') && j.search.kinds.includes('wedge') && j.search.kinds.includes('rankine'),
  `Wasser und Auflast wirken (U = ${f4(j.sums.U)}, P = ${f4(j.sums.P)}); Startflächen ${j.search.kinds.join(', ')}, beste aus „${j.start}“; ${j.search.candidates} Kandidaten für Spencer`));
  // deterministisch
  checks.push(check(JSON.stringify(computeSlope(withFree(TYPICAL())).free) === JSON.stringify(j), 'deterministisch: zweimal gerechnet, dieselbe Fläche'));

  // ebene Fläche durch den Fuss: Spencer = Starrkörper (homogen; θ = Neigung der Fläche)
  const plane = slopeModel({ H: 7, q: 12, layers: [layer(0, 12, 19.5, 29, 7)], slope: { angle: 38, qDist: 1.5 } });
  const ps = computeSlope(plane);
  const pj = analysePolyline(ps.geometry, [ps.geometry.toe, ps.wedge.exit]);
  checks.push(check(pj && rel(pj.F, ps.wedge.F) < 1e-6 && near(pj.theta, ps.wedge.theta, 1e-6) && near(pj.sums.P, ps.wedge.P, 1e-9),
    `ebene Gleitfuge durch den Fuss: F_Spencer = ${f4(pj && pj.F)} = F_Keil = ${f4(ps.wedge.F)}, θ = ${pj && pj.theta.toFixed(4)}° = Neigung der Fuge (homogen mit Auflast)`));
  checks.push(...freeChecks(pj, ps.geometry, 'ebene Gleitfuge'));

  // Spencer am Bishop-Kreis (feines Polygon, ohne die Regeln der Suche) liegt nahe bei Bishop (≤ 2 %, bei φ = 0 ≤ 0.2 %)
  const clay = (angle) => slopeModel({ H: 5, layers: [layer(0, 10, 18, 0, 26)], slope: { angle } });
  for (const [name, model, tol] of [['zwei Schichten, GWS, Auflast', TYPICAL(), 0.02], ['steil mit Streifenlast', STEEP_LOAD(), 0.02], ['weiche Schicht darunter', WEAK_BELOW(), 0.02],
    ['Hangwasser', PARALLEL(), 0.02], ['Ton φ = 0, β = 30°', clay(30), 0.002], ['Ton φ = 0, β = 45°', clay(45), 0.002]]) {
    const sl = computeSlope(model);
    const sc = circlePolygon(sl, { anyWidth: true });
    checks.push(check(sc && Math.abs(sc.F / sl.circle.F - 1) <= tol && sc.theta > 0 && sc.tension.ok,
      `${name}: Spencer am Bishop-Kreis (48 Abschnitte) F = ${f4(sc && sc.F)} (θ = ${sc && sc.theta.toFixed(2)}°), Bishop ${f4(sl.circle.F)} – Abweichung ${sc ? ((sc.F / sl.circle.F - 1) * 100).toFixed(2) : '…'} % (≤ ${tol * 100} %); Zug zulässig (N ${sc ? sc.tension.N.toFixed(3) : '…'}, E ${sc ? sc.tension.E.toFixed(3) : '…'})`));
    if (name.startsWith('Ton')) checks.push(...freeChecks(sc, sl.geometry, `${name}, Kreis`).slice(0, 4));
  }
  // steiler Ton (Taylor, φ = 0, β = 60°): am Bishop-Kreis gibt es kein θ mit F_f = F_m (F_f bleibt über F_m)
  const taylor = computeSlope(TAYLOR());
  const whyT0 = {};
  checks.push(check(circlePolygon(taylor, { anyWidth: true, why: whyT0 }) === null && whyT0.reason === 'iteration',
    'Taylor (φ = 0, β = 60°): Spencer hat am Bishop-Kreis keine Lösung → null (Grund „iteration“)'));

  // Zug (Duncan & Wright): Spencer hat oft mehrere Lösungen (θ, F); die mit θ < 0 hat viel Zug. Mit Prüfung (Suche,
  // analysePolyline ohne anyWidth) gilt bei θ < 0 oder zu viel Zug die zulässige Lösung mit dem kleinsten Zug, ohne
  // zulässige keine (Grund „tension“). Steile Böschung β = 45°, H = 5 m, c = 20, φ = 5° (Fuss bei x = −5, Krone bei 0)
  const stiff = slopeModel({ H: 5, layers: [layer(0, 10, 18, 5, 20)], slope: { angle: 45 } });
  const sgeo = computeSlope(stiff).geometry;
  const poly = (pts) => pts.map(([x, y]) => ({ x, y: y === null ? groundY(sgeo.ground, x) : y }));
  const tz = (r) => (r ? `F = ${f4(r.F)}, θ = ${r.theta.toFixed(2)}°, N ${r.tension.N.toFixed(3)}, E ${r.tension.E.toFixed(3)}` : "…");
  for (const [pts, why] of [[[[-7, null], [-4, -2], [3, null]], "N′ > 5 %"], [[[-6, null], [-3, -2], [5, null]], "θ < 0"]]) {
    const any = analysePolyline(sgeo, poly(pts), { anyWidth: true });
    const chk = analysePolyline(sgeo, poly(pts));
    checks.push(check(any && chk && any.theta < -10 && chk.theta > 10 && chk.F > 1.4 * any.F && chk.tension.ok && chk.tension.N < any.tension.N && chk.tension.E < any.tension.E
      && (why === "θ < 0" ? any.tension.ok : any.tension.N > SPENCER.tensionN),
    `Polygonzug ${JSON.stringify(pts)}: ohne Prüfung (anyWidth) ${tz(any)} – ${why}; mit Prüfung die andere Lösung ${tz(chk)}`));
    if (chk) checks.push(...freeChecks(chk, sgeo, `Polygonzug ${JSON.stringify(pts)}`).slice(0, 4));
  }
  // Zugriss (CRACK): Dieselbe Fläche hat ohne Riss nur eine Lösung, mit zu viel Zug zwischen den Lamellen (E < 0 zum
  // Eintritt hin). Mit Prüfung bekommt sie einen lotrechten Riss am Nulldurchgang von E (aus der Lösung ohne Riss, nächst
  // θ = 0), höchstens so tief wie die Zugzone nach Rankine (eine Schicht, trocken: z_0 = 2·c / (γ·tan(45° − φ/2))); der
  // Gleitkörper endet am Riss.
  checks.push(check(Object.isFrozen(CRACK) && CRACK.rounds === 3 && CRACK.minDepth === 0.01, 'Zugriss: höchstens 3 Runden, Riss ab 1 cm Tiefe'));
  const z0 = (c, gamma, phi) => (2 * c) / (gamma * Math.tan((45 - phi / 2) * DEG));
  const zeroE = (f) => {
    const z = f.interslice.slice(1, -1);
    let k = z.length - 1;
    if (!(z[k].E < 0)) return NaN;
    while (k >= 0 && !(z[k].E > 0)) k--;
    return k < 0 ? NaN : z[k].x + (z[k].E / (z[k].E - z[k + 1].E)) * (z[k + 1].x - z[k].x);
  };
  const zPts = [[-5, null], [-4, 0], [3, null]];
  const zAny = analysePolyline(sgeo, poly(zPts), { anyWidth: true });
  const zCr = analysePolyline(sgeo, poly(zPts));
  const zc = zCr && zCr.crack;
  checks.push(check(zAny && !zAny.tension.ok && zAny.tension.E > SPENCER.tensionE && !zAny.crack && zc && zc.rounds === 1 && near(zc.x, zeroE(zAny), 1e-6)
    && zc.depth < z0(20, 18, 5) && zc.water === 0 && zc.Pw === 0 && zCr.tension.ok && near(zCr.entry.x, zc.x, 0) && zCr.width < zAny.width,
  `Polygonzug [[−5, Gelände], [−4, 0], [3, Gelände]]: ohne Riss ${tz(zAny)} (zu viel Zug); mit Prüfung Zugriss bei x = ${zc ? zc.x.toFixed(3) : '…'} (Nulldurchgang von E), ${zc ? zc.depth.toFixed(3) : '…'} m tief (≤ z_0 = ${z0(20, 18, 5).toFixed(3)} m), trocken → ${tz(zCr)}`));
  checks.push(...freeChecks(zCr, sgeo, 'Polygonzug mit Zugriss'));
  // reicht der Nulldurchgang tiefer als z_0, liegt der Riss dort, wo er genau z_0 tief ist (c = 10: z_0 = 1.213 m)
  const soft = computeSlope(slopeModel({ H: 5, layers: [layer(0, 10, 18, 5, 10)], slope: { angle: 45 } })).geometry;
  const softPoly = zPts.map(([x, y]) => ({ x, y: y === null ? groundY(soft.ground, x) : y }));
  const sAny = analysePolyline(soft, softPoly, { anyWidth: true });
  const sCr = analysePolyline(soft, softPoly);
  const sc = sCr && sCr.crack;
  checks.push(check(sAny && !sAny.tension.ok && sc && near(sc.depth, z0(10, 18, 5), 1e-4) && sc.x > zeroE(sAny) + 0.1 && sCr.tension.ok,
    `c = 10: Nulldurchgang von E bei x = ${sAny ? zeroE(sAny).toFixed(3) : '…'} läge tiefer als die Zugzone – Riss bei x = ${sc ? sc.x.toFixed(3) : '…'}, ${sc ? sc.depth.toFixed(4) : '…'} m = z_0 = ${z0(10, 18, 5).toFixed(4)} m → ${tz(sCr)}`));
  checks.push(...freeChecks(sCr, soft, 'Zugriss bis z_0'));
  // Wasser im Riss (β = 50°, c = 15, φ = 25°, GWS 1.5 m unter der Krone): die Suche findet eine Fläche mit Riss bis unter
  // den Wasserspiegel; P_w = ½·γ_w·h_w², h_w vom Rissgrund bis zum Wasserspiegel, Rissgrund in der Zugzone mit σ′_v
  const wetSl = computeSlope(withFree(slopeModel({ H: 5, gws: 1.5, layers: [layer(0, 10, 18, 25, 15)], slope: { angle: 50 } })));
  const wc = wetSl.free && wetSl.free.crack;
  const hw = wc ? Math.min(5 - 1.5, wc.yTop) - wc.yBottom : NaN;
  const svEff = wc ? 18 * wc.depth - GAMMA_W * hw : NaN;
  checks.push(check(wc && hw > 0 && near(wc.water, hw, 1e-9) && near(wc.Pw, 0.5 * GAMMA_W * hw * hw, 1e-9) && near(wc.yH, wc.yBottom + hw / 3, 1e-12)
    && svEff * Math.tan((45 - 25 / 2) * DEG) <= 2 * 15 + 1e-6 && wetSl.free.tension.ok && wetSl.F === Math.min(wetSl.free.F, wetSl.circle.F),
  `Wasser im Riss: Riss ${wc ? wc.depth.toFixed(3) : '…'} m tief, h_w = ${f4(hw)} m bis zum Wasserspiegel, P_w = ½·γ_w·h_w² = ${wc ? f4(wc.Pw) : '…'} kN/m; σ′_v·tan(45° − φ/2) = ${f4(svEff * Math.tan(32.5 * DEG))} ≤ 2·c = 30 → F_Spencer = ${f4(wetSl.free && wetSl.free.F)}, F_Kreis = ${f4(wetSl.circle.F)}`));
  checks.push(...freeChecks(wetSl.free, wetSl.geometry, 'Zugriss mit Wasser'));
  // Suche (Nachrechnung 08.12.2026): vorher F = 1.005 mit θ = −47.9° (N′ −271 kN/m, E −399 kN/m), jetzt zulässig
  const stiffOn = computeSlope(withFree(stiff));
  const stj = stiffOn.free;
  checks.push(check(stj && stj.tension.ok && stj.theta > -10 && stj.F > 0.85 * stiffOn.circle.F && stiffOn.F === Math.min(stj.F, stiffOn.circle.F),
    `β = 45°, c = 20, φ = 5°: F_Spencer = ${f4(stj && stj.F)} (θ = ${stj && stj.theta.toFixed(2)}°, N ${stj ? stj.tension.N.toFixed(3) : "…"}, E ${stj ? stj.tension.E.toFixed(3) : "…"}), F_Kreis = ${f4(stiffOn.circle.F)} – kein Zweig mit viel Zug mehr`));
  checks.push(...freeChecks(stj, stiffOn.geometry, "β = 45°, c = 20, φ = 5°"));

  // dünne weiche Schicht: die freie Fläche läuft darin und ist massgebend
  const weakK = computeSlope(WEAK_LAYER());
  const weak = computeSlope(withFree(WEAK_LAYER()));
  const wj = weak.free;
  const along = wj ? wj.slices.filter((x) => x.nr === 2 && Math.abs(x.alpha) < 1e-6 && near(x.yB, -1, 1e-9)) : [];
  checks.push(check(wj && weak.governs === 'free' && weak.F === wj.F && wj.F < 0.92 * weak.circle.F && weakK.F === weak.circle.F && along.length >= 3
    && along.reduce((sum, x) => sum + x.b, 0) > 3,
  `weiche Schicht: F_Spencer = ${f4(wj && wj.F)} < F_Kreis = ${f4(weak.circle.F)} – massgebend die freie Fläche; ${along.length} Lamellen waagrecht auf der Unterkante der weichen Schicht (y = −1 m)`));
  checks.push(...freeChecks(wj, weak.geometry, 'weiche Schicht'));
  // Hinweis slFreeCohesive nur, wenn die freie Fläche massgebend ist und an allen Lamellenbasen φ ≤ 5° gilt
  const cohesive = (sl) => sl.warnings.some((w) => w.code === 'slFreeCohesive');
  const clayOnSand = slopeModel({ H: 5, layers: [layer(0, 3, 18, 0, 26), layer(1, 10, 20, 30, 5)], slope: { angle: 30 } });
  const mixed = computeSlope(withFree(clayOnSand));
  checks.push(check(!cohesive(weak) && !cohesive(computeSlope(withFree(SAND()))) && computeSlope(withFree(SAND())).governs === 'circle'
    && mixed.free && (mixed.free.slices.some((x) => x.phi > FREE_COHESIVE_PHI) || mixed.governs === 'circle') && !cohesive(mixed) && !cohesive(computeSlope(clay(30))),
  `kein Hinweis slFreeCohesive: weiche Schicht, Sand (Kreis massgebend), Ton auf Reibungsboden (Basis teils mit φ > 5°; massgebend ${mixed.governs}), Ton ohne Umschalter`));
  // Warnungen mit dem massgebenden F: F_erf zwischen beiden Werten
  const req = (model, Freq) => ({ ...model, slope: { ...model.slope, Freq } });
  const wOff = computeSlope(req(WEAK_LAYER(), 1.35));
  const wOn = computeSlope(withFree(req(WEAK_LAYER(), 1.35)));
  const wWarn = wOn.warnings.find((w) => w.code === 'slFBelowReq');
  checks.push(check(wOff.verdict.ok && !wOff.warnings.some((w) => w.code === 'slFBelowReq') && !wOn.verdict.ok && wWarn && wWarn.params.F === wOn.free.F && wOn.verdict.F === wOn.free.F,
    `F_erf = 1.35: ohne freie Fläche erfüllt (F_Kreis = ${f4(wOff.F)}), mit nicht (F = ${f4(wOn.F)}) – slFBelowReq mit dem F der freien Fläche`));

  // Zulässigkeit
  const geo = weak.geometry;
  const g = (x) => ({ x, y: groundY(geo.ground, x) });
  const why = {};
  const good = [g(-11), { x: -8, y: -0.8 }, { x: -3, y: -0.8 }, g(1.5)];
  checks.push(check(analysePolyline(geo, good) && analysePolyline(geo, [g(-11), { x: -8, y: -0.8 }, { x: -6, y: -0.2 }, { x: -3, y: -0.8 }, g(1.5)], { why }) === null && why.reason === 'input'
    && analysePolyline(geo, [g(-11), { x: -8, y: -0.8 }, { x: -3, y: -0.8 }, { x: 1.5, y: 5 }]) === null
    && analysePolyline(geo, [g(-11), { x: -8, y: -0.8 }, { x: -3, y: -0.8 }, { x: -2.99, y: 0.2 }, g(-2.9)], { anyWidth: true }) === null
    && analysePolyline(geo, [{ x: -8, y: -0.8 }, g(-11), g(1.5)]) === null,
  'zulässig: Knick nach oben in den Gleitkörper, Ende nicht auf dem Gelände, Abschnitt steiler als 85°, x nicht steigend → null (Grund „input“)'));
  const narrow = [g(-5.6), { x: -5.2, y: 2.3 }, g(-4.9)];
  checks.push(check(analysePolyline(geo, narrow) === null && analysePolyline(geo, narrow, { anyWidth: true }) && narrow[2].x - narrow[0].x < geo.minWidth,
    'schmaler als b_min: nur mit anyWidth gerechnet'));
  checks.push(check(analysePolyline(geo, [g(-11), g(1.5)], { why }) === null && why.reason === 'above',
    'Gerade vom Vorland zur Krone schneidet die Böschung am Fuss: ungültig (Grund „above“)'));
  // ohne Startfläche (kein Kreis, kein Starrkörper, eine Schicht): die zusammengesetzten Flächen auf Höhe des Fusses genügen
  checks.push(check(searchFreeSurface(null) === null && searchFreeSurface({}) === null, 'searchFreeSurface ohne Geometrie: null'));

  // Grenzwinkel nach Rankine (fachlich zu bestätigende Annahme): α ≤ 45° + φ/2 zum Eintritt, α ≥ −(45° − φ/2) zum Austritt
  // Ton φ = 0, H = 5 m: Schüssel von (−20 | 0) zur Krone (10 | 5), Boden waagrecht in y
  const clayGeo = computeSlope(clay(30)).geometry;
  const cg = (x) => ({ x, y: groundY(clayGeo.ground, x) });
  const bowl = (y) => [cg(-20), { x: -10, y }, { x: 0, y }, cg(10)];
  const whyR = {};
  const steep = analysePolyline(clayGeo, bowl(-6), { why: whyR });
  const steepAny = analysePolyline(clayGeo, bowl(-6), { anyWidth: true });
  const flatBowl = analysePolyline(clayGeo, bowl(-4));
  checks.push(check(steep === null && whyR.reason === 'input' && steepAny && flatBowl && Math.atan(11 / 10) / DEG > 45 && Math.atan(9 / 10) / DEG < 45,
    `Grenzwinkel bei φ = 0: Eintritt mit ${(Math.atan(11 / 10) / DEG).toFixed(1)}° > 45° unzulässig (Grund „input“), nur mit anyWidth gerechnet (F = ${f4(steepAny && steepAny.F)}); mit ${(Math.atan(9 / 10) / DEG).toFixed(1)}° zulässig (F = ${f4(flatBowl && flatBowl.F)})`));
  // φ = 30°: Eintritt bis 60°, Austritt bis −30°
  const sandGeo = buildGeometry(SAND());
  const sg = (x) => ({ x, y: groundY(sandGeo.ground, x) });
  // Vorland (−12 | 0) → (−4 | −2) → (0 | −2) → Krone, 8 m Anstieg unter deg
  const backAt = (deg) => [sg(-12), { x: -4, y: -2 }, { x: 0, y: -2 }, sg(8 / Math.tan(deg * DEG))];
  const fan = [55, 63].map((deg) => analysePolyline(sandGeo, backAt(deg)));
  checks.push(check(phiAtY(sandGeo, 2) === 32 && fan[0] && fan[1] === null && analysePolyline(sandGeo, backAt(63), { anyWidth: true }),
    'Sand φ = 32°: Eintritt mit 55° zulässig, mit 63° nicht (Grenze 45° + 16° = 61°)'));

  // Mindestdicke t_min = b_min / 5 (fachlich zu bestätigende Annahme): max(0.2 m, 10 % der Höhe des niedrigsten Teils)
  const lowGeo = buildGeometry(slopeModel({ H: 1.5, layers: [layer(0, 10, 18, 30, 5)], slope: { angle: 30 } }));
  checks.push(check(sandGeo.minWidth === 3 && freeMinThickness(sandGeo) === 0.6 && lowGeo.minWidth === 1 && freeMinThickness(lowGeo) === 0.2
    && freeMinThickness(null) === 0 && freeMinThickness({}) === 0 && !('minThickness' in sandGeo),
  't_min = b_min / 5: H = 6 m → 3/5 = 0.6 m, H = 1.5 m → 1/5 = 0.2 m (wie b_min = max(1, 0.5·h_min)); kein neues Feld in Geo'));
  // Fläche parallel zur Böschung (1 : 1.5, Fuss (−9 | 0)), 0.3 m bzw. 0.7 m lotrecht darunter, 7.3 m breit (≥ b_min = 3 m);
  // Enden flach genug für die Grenzwinkel (Austritt 11° bzw. 25°, Eintritt 57° bzw. 46° ≤ 61°)
  const parallelTo = (depth) => [sg(-8.5), { x: -7, y: sg(-7).y - depth }, { x: -2, y: sg(-2).y - depth }, sg(-1.2)];
  const whyT = {};
  const thin = analysePolyline(sandGeo, parallelTo(0.3), { why: whyT });
  const thinAny = analysePolyline(sandGeo, parallelTo(0.3), { anyWidth: true });
  const thick = analysePolyline(sandGeo, parallelTo(0.7));
  checks.push(check(thin === null && whyT.reason === 'input' && thinAny && near(thinAny.thickness, 0.3, 1e-9) && thinAny.minThickness === 0.6
    && thick && near(thick.thickness, 0.7, 1e-9) && thick.minThickness === 0.6 && near(thick.width, 7.3, 1e-12),
  `dünner als t_min: 0.3 m unter der Böschung unzulässig (Grund „input“), nur mit anyWidth gerechnet (t = ${f4(thinAny && thinAny.thickness)} m); 0.7 m zulässig`));
  // gleiche Prüfung wie die Suche: keine zulässige Fläche dünner als t_min
  const sandOn = computeSlope(withFree(SAND()));
  const sj0 = sandOn.free;
  const Finf = sandOn.infinite.governing.F;
  checks.push(check(sj0 && sj0.thickness >= sj0.minThickness - 1e-9 && sj0.minThickness === 0.6 && sj0.F > Finf && sj0.F < 1.05 * Finf
    && sj0.sums.W > 10 && sandOn.F === Math.min(sandOn.circle.F, sj0.F),
  `Sand (c = 0): F_Spencer = ${f4(sj0 && sj0.F)} knapp über F_∞ = ${f4(Finf)} (unter +5 %), t = ${f4(sj0 && sj0.thickness)} m ≥ t_min = 0.6 m, ΣW = ${f4(sj0 && sj0.sums.W)} kN/m; massgebend ${sandOn.governs}`));
  checks.push(...freeChecks(sj0, sandOn.geometry, 'Sand (c = 0)'));

  // Ton φ = 0 (β = 30°, 45°, 60°), Stand 08.12.2026: β = 30° und 45° liefern tiefe Flächen mit fast waagrechten
  // Zwischenkräften unter dem Kreis (Eigenheit des Grenzgleichgewichts bei φ = 0, offen); β = 60° siehe unten
  for (const angle of [30, 45]) {
    const cs = computeSlope(withFree(clay(angle)));
    const cj = cs.free;
    const hint = cs.warnings.filter((w) => w.code === 'slFreeCohesive');
    checks.push(check(cj && cs.F === Math.min(cs.circle.F, cj.F) && cj.F > 0.75 * cs.circle.F && Math.abs(cj.theta) < 10 && cs.governs === 'free'
      && hint.length === 1 && hint[0].params.F === cj.F && hint[0].params.Fcircle === cs.circle.F && hint[0].params.design === false && hint[0].params.phiMax === 5,
    `Ton φ = 0, β = ${angle}°: F_Spencer = ${f4(cj && cj.F)} (θ = ${cj && cj.theta.toFixed(2)}°, t = ${f4(cj && cj.thickness)} m), F_Kreis = ${f4(cs.circle.F)} – ${cj ? ((cj.F / cs.circle.F - 1) * 100).toFixed(1) : '…'} % (massgebend ${cs.governs}); Hinweis slFreeCohesive mit F und F_Kreis`));
    const csD = computeSlope(withFree(sia(clay(angle))));
    const hintD = csD.warnings.find((w) => w.code === 'slFreeCohesive');
    checks.push(check(csD.governs === 'free' && csD.free.slices.every((x) => x.phi === 0) && hintD && hintD.params.design === true && hintD.params.F === csD.free.F && hintD.params.Fcircle === csD.circle.F,
      `Ton φ = 0, β = ${angle}°, SIA 267 (φ_d = 0): F_d = ${f4(csD.F)} der freien Fläche, Hinweis slFreeCohesive mit design`));
    checks.push(...freeChecks(cj, cs.geometry, `Ton φ = 0, β = ${angle}°`));
  }
  // Prüfrunde 10.12.2026: mit den Startflächen nach Rankine und der ebenen Gleitfuge in der Feinsuche findet Spencer hier
  // eine Fläche mit Zugriss z₀ = 2c/γ (unabhängig im Gleichgewicht nachgerechnet); vorher slFreeNone und F_Kreis massgebend
  const c60 = computeSlope(withFree(clay(60)));
  checks.push(check(c60.ok && c60.free && c60.governs === 'free' && c60.free.F < 0.9 * c60.circle.F && c60.free.crack && Math.abs(c60.free.crack.depth - (2 * 26) / 18) < 0.02
    && !c60.warnings.some((w) => w.code === 'slFreeNone') && c60.warnings.some((w) => w.code === 'slFreeCohesive'),
  `Ton φ = 0, β = 60°: freie Fläche mit Zugriss ${f4(c60.free && c60.free.crack && c60.free.crack.depth)} m ≈ 2c/γ, F_Spencer = ${f4(c60.free && c60.free.F)} < F_Kreis = ${f4(c60.circle.F)}, Hinweis slFreeCohesive`));
  // γ = γ_w unter Wasser: Kreise fallen nicht mehr als „Auftrieb grösser als Gewicht“ weg, F stetig gegenüber γ = 10.05
  // (Prüfrunde 10.12.2026: vorher F = 4.08 „erfüllt“ bzw. slNoCircle)
  const wet = (gamma, gws) => computeSlope(slopeModel({ H: 6, gws, layers: [layer(0, 30, gamma, 30, 8)], slope: { angle: 30 } }));
  const w10 = wet(10, 2);
  const w1005 = wet(10.05, 2);
  const w0 = wet(10, 0);
  checks.push(check(w10.ok && w1005.ok && Math.abs(w10.F - w1005.F) < 0.01 && w10.F < 1.05 && w0.ok && w0.F < 1 && !w0.warnings.some((w) => w.code === 'slNoCircle'),
    `γ = 10 unter Wasser (GWS 2 m): F = ${f4(w10.F)}, mit γ = 10.05: ${f4(w1005.F)}; GWS 0: F = ${f4(w0.F)} statt slNoCircle`));
  // steile bindige Böschung: die Feinsuche beginnt auch bei der ebenen Gleitfuge (Gegenfläche des Prüfers: F = 1.2077)
  const steepC = computeSlope(slopeModel({ H: 8, layers: [layer(0, 50, 20, 32, 15)], slope: { angle: 60, freeSurface: true } }));
  checks.push(check(steepC.free && steepC.free.F <= 1.21 && steepC.F === steepC.free.F, `H 8, β 60°, φ 32°, c 15: F_Spencer = ${f4(steepC.free && steepC.free.F)} ≤ 1.21 (vorher 1.241)`));
  // Grenze des Hinweises φ ≤ 5° (in der App ist φ = 0 nicht eingebbar): β = 30°, H = 5 m; mit SIA 267 zählt φ_d
  for (const [c, phi, want] of [[26, 0.1, true], [20, 5, true], [15, 10, false]]) {
    const m = slopeModel({ H: 5, layers: [layer(0, 10, 18, phi, c)], slope: { angle: 30 } });
    const r = computeSlope(withFree(m));
    const h = r.warnings.filter((w) => w.code === "slFreeCohesive");
    const maxPhi = r.free ? Math.max(...r.free.slices.map((x) => x.phi)) : NaN;
    checks.push(check(r.governs === "free" && h.length === (want ? 1 : 0) && (!want || (h[0].params.phiMax === FREE_COHESIVE_PHI && h[0].params.F === r.free.F && h[0].params.design === false)),
      `β = 30°, c = ${c}, φ = ${phi}°: frei massgebend (F = ${f4(r.free && r.free.F)}, Kreis ${f4(r.circle.F)}), φ an den Basen bis ${maxPhi}° → ${want ? "Hinweis" : "kein Hinweis"} slFreeCohesive`));
    if (phi === 5) {
      const rd = computeSlope(withFree(sia(m)));
      const hd = rd.warnings.find((w) => w.code === "slFreeCohesive");
      const phiD = rd.free ? rd.free.slices[0].phi : NaN;
      checks.push(check(rd.governs === "free" && hd && hd.params.design === true && near(phiD, Math.atan(Math.tan(5 * DEG) / 1.2) / DEG, 1e-9),
        `β = 30°, c = 20, φ = 5°, SIA 267: φ_d = ${phiD.toFixed(2)}° ≤ 5° → Hinweis slFreeCohesive mit design`));
    }
  }

  // Beispiele mit freier Fläche (Stand 08.12.2026, 4 Stellen)
  const WANT = {
    'boeschung-lehm': [1.5847, 1.2220], 'boeschung-gws-auflast': [1.3752, 1.0608], 'boeschung-hangwasser': [1.8770, 1.4957],
    'boeschung-berme': [1.2972, 1.0129], 'boeschung-weiche-schicht': [1.4338, 1.1343],
  };
  const slopeExamples = EXAMPLES.filter((e) => e.group === 'slope');
  for (const ex of slopeExamples) {
    const want = WANT[ex.id];
    const m = sanitizeModel(JSON.parse(JSON.stringify(ex.model)));
    const k = computeSlope(withFree(m));
    const d = computeSlope(withFree(sia(m)));
    const same = want && k.free && d.free && Math.abs(k.free.F - want[0]) < 1e-4 && Math.abs(d.free.F - want[1]) < 1e-4
      && k.free.thickness >= k.free.minThickness && d.free.thickness >= d.free.minThickness && k.F === Math.min(k.circle.F, k.free.F) && d.F === Math.min(d.circle.F, d.free.F)
      && ![k, d].some((r) => r.warnings.some((w) => w.code === 'slFreeCohesive'));
    checks.push(check(same, `Beispiel ${ex.id}: F_Spencer = ${f4(k.free && k.free.F)} (Kreis ${f4(k.circle.F)}), F_d = ${f4(d.free && d.free.F)} (Kreis ${f4(d.circle.F)}); Soll ${want ? want.join(' | ') : 'kein Sollwert'}; kein Hinweis slFreeCohesive`));
  }
  checks.push(check(slopeExamples.length === Object.keys(WANT).length, `${slopeExamples.length} Beispiele der Böschung, alle mit Sollwert`));
  const sandD = computeSlope(withFree(sia(SAND())));
  checks.push(check(sandD.free && sandD.free.thickness >= sandD.free.minThickness - 1e-9 && sandD.free.F > sandD.infinite.governing.F && sandD.free.F < 1.05 * sandD.infinite.governing.F,
    `Sand (c = 0), SIA 267: F_Spencer,d = ${f4(sandD.free && sandD.free.F)} knapp über F_∞,d = ${f4(sandD.infinite.governing.F)}`));

  // SIA 267: Bemessungswerte auch für Spencer; c = 0, q = 0 an derselben Fläche F_d = F/1.2 und gleiches θ
  // (tan φ_d / F_d = tan φ / F: alle Q bleiben gleich)
  const plain = SIA_PLAIN[0][1]();
  const pk = computeSlope(withFree(plain));
  const pd = computeSlope(withFree(sia(plain)));
  const sameK = analysePolyline(pk.geometry, pk.free.nodes);
  const sameD = analysePolyline(pd.geometry, pk.free.nodes);
  checks.push(check(pd.free && pd.design && rel(sameD.F, sameK.F / 1.2) < 1e-6 && near(sameD.theta, sameK.theta, 1e-5)
    && pd.free.F <= sameD.F + 1e-9 && pd.verdict.Freq === 1 && pd.free.slices.every((x) => near(x.phi, phiDesign(x.nr === 1 ? 34 : 31), 1e-9)),
  `SIA 267, c = 0, q = 0: an derselben Fläche F_Spencer,d = ${f4(sameD.F)} = F_Spencer/1.2 = ${f4(sameK.F)}/1.2, θ gleich (${sameD.theta.toFixed(3)}°); Suche mit φ_d`));
  const full = computeSlope(withFree(sia(SIA_FULL())));
  checks.push(check(full.free && full.F === Math.min(full.circle.F, full.free.F) && full.free.slices.some((x) => x.P > 0) && full.free.design === true
    && full.free.slices.every((x) => { const l = full.design.layers.find((k) => k.nr === x.nr); return near(x.phi, l.phiD, 1e-12) && near(x.c, l.cD, 1e-12); }),
  `SIA 267 mit c, q und GWS: Lamellen mit φ_d und c_d, F_d = ${f4(full.F)} (${full.governs}); sl.free.design = true (Bemessungswerte)`));
  checks.push(...freeChecks(full.free, full.geometry, 'SIA 267 mit c, q, GWS'));

  // Bermen und Hangwasser
  const berm = computeSlope(withFree(BERMED()));
  checks.push(check(berm.free && berm.F === Math.min(berm.circle.F, berm.free.F), `Berme: F_Spencer = ${f4(berm.free && berm.free.F)}, F_Kreis = ${f4(berm.circle.F)}`));
  checks.push(...freeChecks(berm.free, berm.geometry, 'Berme'));
  const hang = computeSlope(withFree(PARALLEL()));
  checks.push(check(hang.free && hang.free.sums.U > 0, `Hangwasser: F_Spencer = ${f4(hang.free && hang.free.F)} mit U = ${f4(hang.free && hang.free.sums.U)}`));
  checks.push(...freeChecks(hang.free, hang.geometry, 'Hangwasser'));

  // eine feinere Suche findet kein deutlich kleineres F
  const heavy = searchFreeSurface(weak.geometry, { circle: weak.circle, wedge: weak.wedge, search: { segments: 8, refine: 16, refineBest: 3, roughTol: 5e-3, spencerTol: 1e-3, tol: 5e-4 } });
  checks.push(check(heavy && heavy.F >= wj.F * (1 - 0.01), `feinere Suche (8/16 Abschnitte, feinere Toleranzen): F = ${f4(heavy && heavy.F)}, normal ${f4(wj.F)} (höchstens 1 % kleiner)`));

  // eigener Kreis: verglichen wird mit dem massgebenden F (compare.governs, Meldung nennt die freie Fläche)
  const oc = weak.circle;
  const ownOn = computeSlope(withOwn(withFree(WEAK_LAYER()), { x: oc.center.x, y: oc.center.y, R: oc.R }));
  const ownOff = computeSlope(withOwn(WEAK_LAYER(), { x: oc.center.x, y: oc.center.y, R: oc.R }));
  checks.push(check(ownOn.ownCircle.compare.governs === 'free' && ownOn.ownCircle.compare.F === ownOn.free.F && !ownOn.ownCircle.compare.lower
    && !('governs' in ownOff.ownCircle.compare) && ownOff.ownCircle.compare.F === oc.F,
  'eigener Kreis mit freier Fläche: Vergleich mit dem massgebenden F (compare.governs = „free“); ohne Umschalter kein Feld governs'));
  // weiche Deckschicht (c = 0): der schmale eigene Kreis darin (schmaler als b_min) bleibt ungünstiger als die freie
  // Fläche; slOwnCircleLower nennt sie
  const softOn = computeSlope(withOwn(withFree(SOFT_TOP()), SOFT_TOP_OWN));
  const sj = softOn.free;
  const softWarn = softOn.warnings.find((w) => w.code === 'slOwnCircleLower');
  checks.push(check(sj && softOn.governs === 'free' && sj.F < softOn.circle.F && softOn.ownCircle.compare.F === sj.F && softOn.ownCircle.compare.lower && softOn.ownCircle.compare.narrow
    && softWarn && softWarn.params.governs === 'free' && softWarn.params.Fmin === sj.F,
  `weiche Deckschicht: F_Spencer = ${f4(sj && sj.F)} < F_Kreis = ${f4(softOn.circle.F)}; der schmale eigene Kreis (F_eigen = ${f4(softOn.ownCircle.F)}) bleibt ungünstiger – slOwnCircleLower mit governs „free“`));
  setLanguage('de', { store: false });
  const mj = message({ code: 'slOwnCircleLower', params: { F: 1.2312, Fmin: 1.2348, minWidth: 2.5, design: false, narrow: true, governs: 'free' } }, { decimals: 2 });
  const mn = message({ code: 'slFreeNone', params: {} });
  setLanguage('en', { store: false });
  const mjEn = message({ code: 'slOwnCircleLower', params: { F: 1.2312, Fmin: 1.2348, minWidth: 2.5, design: false, narrow: true, governs: 'free' } }, { decimals: 2 });
  const mnEn = message({ code: 'slFreeNone', params: {} });
  const fieldEn = fieldPathText('slope.freeSurface');
  const mcEn = message({ code: 'slFreeCohesive', params: { F: 1.32691, Fcircle: 1.59814, design: false, phiMax: 5 } }, { decimals: 2 });
  setLanguage('de', { store: false });
  const mc = message({ code: 'slFreeCohesive', params: { F: 1.32691, Fcircle: 1.59814, design: false, phiMax: 5 } }, { decimals: 2 });
  const mcD = message({ code: 'slFreeCohesive', params: { F: 1.0, Fcircle: 1.004, design: true, phiMax: 5 } }, { decimals: 2 });
  const mc0 = message({ code: 'slFreeCohesive', params: { F: 1.32691, Fcircle: 1.59814, design: false } }, { decimals: 2 });
  checks.push(check(mc.startsWith('Die freie Gleitfläche liegt ganz in Boden mit φ ≤ 5° (fast nur Kohäsion).') && mc.includes('der Gleitkreis nach Bishop (F = 1.60) gilt hier als zuverlässiger')
    && mc.endsWith('Massgebend bleibt zur sicheren Seite die freie Gleitfläche.') && mcD.includes('(F_d = 1.004)') && mcD.includes('mit φ_d ≤ 5° (fast nur Kohäsion)') && mc0 === mc
    && mcEn.includes('(Bishop, F = 1.60)') && mcEn.includes('soil with φ ≤ 5° (almost cohesion only)') && MESSAGES.slFreeCohesive,
  `Meldung slFreeCohesive („${mc}“), mit SIA 267 F_d und so vielen Stellen, dass sich F_Kreis vom F der Fläche unterscheidet`));
  checks.push(check(mj.includes('der freien Gleitfläche nach Spencer') && mj.includes('F_eigen = 1.231 < F_min = 1.235') && mjEn.includes('free slip surface (Spencer)')
    && mn.includes('Freie Gleitfläche nach Spencer') && mn.includes('Massgebend bleibt der Gleitkreis nach Bishop') && mnEn.includes('no admissible slip surface') && MESSAGES.slFreeNone
    && !MESSAGES.slJanbuNone && fieldPathText('slope.freeSurface') === 'Freie Gleitfläche (Spencer)' && fieldEn === 'Free slip surface (Spencer)',
  `Meldungen: slOwnCircleLower mit freier Fläche („${mj}“), slFreeNone, Feldname „Freie Gleitfläche (Spencer)“`));

  // Laufzeit: Zuschlag für die freie Fläche (nach einem Aufwärmlauf, Median von drei Läufen)
  computeSlope(withFree(TYPICAL()));
  const extra = [];
  for (let i = 0; i < 3; i++) {
    const t0 = now();
    computeSlope(TYPICAL());
    const t1 = now();
    computeSlope(withFree(TYPICAL()));
    extra.push(now() - t1 - (t1 - t0));
  }
  extra.sort((x, y) => x - y);
  checks.push(check(extra[1] < 250, `Laufzeit der Suche (zwei Schichten, Wasser, Auflast): +${extra[1].toFixed(0)} ms < 250 ms`));
  return { title: 'Böschung: freie Gleitfläche nach Spencer', checks };
}

export function testGroups() {
  return [referenceGroup(), infiniteGroup(), wedgeGroup(), bishopGroup(), searchGroup(), reviewGroup(), errorGroup(), bermGroup(), siaGroup(), ownCircleGroup(), freeGroup()];
}
