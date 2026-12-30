// Tests für die Böschung (slope.js) und ihre Meldungen (messages-slope.js).
// Referenzfälle: Sollwerte der Desktop-App (GesamtstabilitaetReferenzchecks.xojo_code, Rechenergebnisse), gespiegelt
// (x → −x), weil die Böschung im Web nach links fällt. Alle übrigen Zahlen sind frei gewählt und von Hand bzw. mit
// den geschlossenen Formeln (unendliche Böschung, Culmann) nachgerechnet.
import {
  computeSlope, buildGeometry, analyseCircle, circleSafety, searchCircle, searchBox, groundY,
  searchThinLayers, THIN, infiniteSlope, planarWedge, slopeInput, SLOPE_DEFAULTS, BISHOP, SLICE_ARC, SEARCH_EXTEND, SLOPE_SIA267, designInfo,
  OWN_CIRCLE, OWN_CIRCLE_REASONS, ownCircleInput,
  FREE_SURFACE, SPENCER, CRACK, FREE_SEARCH, FREE_COHESIVE_PHI, FREE_CLOSE, freeMinThickness, freeSurfaceInput, analysePolyline, searchFreeSurface,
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
  // mit c (Entscheid vom 21.12.2026, N1): z = 6 m (die unterste Schicht reicht bis zum Fuss), sin 30° · cos 30° = 0.433013,
  // Anteil 5 / (20 · 6 · 0.433013) = 0.096225, zusammen 1.309020
  checks.push(check(one.governing.case === 'dry' && near(row.F, 1.212795, 1e-6) && row.z === 6 && near(row.dFc, 0.096225, 1e-6) && near(one.governing.F, 1.309020, 1e-6) && one.governing.counts === false && one.beta === 30,
    `ohne Wasser massgebend: trocken; mit Kohäsion F∞ = F + c / (γ · z · sin β · cos β) = ${f4(one.governing.F)}, nur Überschlag`));
  // je Schicht ihre Höhe in der Böschungsfläche: 1.5 m, dann 6 − 1.5 = 4.5 m; F∞ = kleinste Zeile mit c
  const two = infiniteSlope(buildGeometry(slopeModel({ H: 6, layers: [layer(0, 1.5, 19, 28, 6), layer(1, 9, 20, 24, 12)], slope: { angle: 35 } })));
  const sc = Math.sin(35 * DEG) * Math.cos(35 * DEG);
  const hand2 = [tan(28) / tan(35) + 6 / (19 * 1.5 * sc), tan(24) / tan(35) + 12 / (20 * 4.5 * sc)];
  checks.push(check(near(two.rows[0].z, 1.5, 1e-9) && near(two.rows[1].z, 4.5, 1e-9) && two.rows.every((r, i) => near(r.Fc, hand2[i], 1e-9)) && near(two.governing.F, Math.min(...hand2), 1e-9),
    `zwei Schichten mit Kohäsion: F∞ = ${hand2.map(f4).join(' und ')}, massgebend ${f4(two.governing.F)} (Schicht ${two.governing.nr})`));
  // gleicher Boden in zwei Schichten zählt als eine: z und F∞ wie ungeteilt
  const cut = infiniteSlope(buildGeometry(slopeModel({ H: 6, layers: [layer(0, 2, 20, 35, 5), layer(1, 7, 20, 35, 5)], slope: { angle: 30 } })));
  checks.push(check(cut.rows.length === 2 && cut.rows.every((r) => near(r.z, 6, 1e-9) && near(r.Fc, 1.309020, 1e-6)), 'gleicher Boden in zwei Schichten: F∞ wie ungeteilt'));
  // Hangwasser mit Flurabstand: z = h₁ wie die Gleitfläche von F_m
  const mc = infiniteSlope(buildGeometry(slopeModel({ H: 6, gws: 1, layers: [layer(0, 4, 20, 35, 5), layer(1, 3, 19, 28, 8)], slope: { angle: 30, water: 'parallel' } }))).rows[0];
  checks.push(check(mc.case === 'm' && mc.z === 4 && near(mc.Fc, 0.757997 + 5 / (20 * 4 * Math.sin(30 * DEG) * Math.cos(30 * DEG)), 1e-6), `Hangwasser: F∞ = F_m + Anteil aus c mit z = h₁ = ${f4(mc.Fc)}`));
  // Hangwasser, zwei Schichten: h₁ = 4, d = 1 → m = 3/4; F_m = (1 − 0.75·10/20)·1.212795 = 0.757997
  // Schicht 2: F = 0.531709 / 0.577350 = 0.920948, nass (1 − 10/19)·0.920948 = 0.436238. Mit Flurabstand bleibt es bei
  // F_nass: Eine Dicke je Schicht (Prüfrunde 26-12, A32R2) machte F∞ von der Teilung des Bodens abhängig (A33R)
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
  // m nur, wenn die Unterkante der obersten Schicht in der Böschungsfläche liegt (Entscheid vom 21.12.2026): derselbe Boden
  // als 12 m oder 7 + 5 m gibt dasselbe F∞ (vorher 1.07 und 1.38); liegt die Unterkante über dem Fuss, bleibt m
  const split = (hs, phi2 = 45) => infiniteSlope(buildGeometry(slopeModel({ H: 6, gws: 2, layers: hs.map((h, i) => layer(i, h, 20, i ? phi2 : 45, 0)), slope: { angle: 25, water: 'parallel' } })));
  const [s12, s75, s48, s48b] = [split([12]), split([7, 5]), split([4, 8]), split([4, 8], 44)];
  const fw = (1 - GAMMA_W / 20) * tan(45) / tan(25);
  const fw44 = (1 - GAMMA_W / 20) * tan(44) / tan(25);
  checks.push(check(near(s12.governing.F, fw, 1e-12) && near(s75.governing.F, fw, 1e-12) && s75.rows.length === 1 && s75.rows[0].m === null && s75.governing.case === 'wet'
    && s48.rows.every((r) => r.m === null) && near(s48.governing.F, fw, 1e-12)
    && s48b.rows[0].case === 'm' && near(s48b.rows[0].m, 0.5, 1e-12) && near(s48b.governing.F, fw44, 1e-12) && s48b.governing.nr === 2,
  `Hangwasser, d = 2: 12 m, 7 + 5 m und 4 + 8 m (gleicher Boden) F∞ = F_w = ${f4(fw)}; 4 m über anderem Boden mit m = 0.5 (F_m ${f4(s48b.rows[0].Fm)}), massgebend F_w der Schicht 2 = ${f4(fw44)}`));
  // Unterkante genau am Fuss: nicht in der Böschungsfläche, kein m (6 + 5 m); mit c reicht z bis zum Fuss wie ungeteilt
  const atToe = split([6, 5]);
  const cz = (hs) => infiniteSlope(buildGeometry(slopeModel({ H: 6, gws: 2, layers: hs.map((h, i) => layer(i, h, 20, 30, 20)), slope: { angle: 25, water: 'parallel' } })));
  const [c12, c75] = [cz([12]), cz([7, 5])];
  checks.push(check(atToe.rows[0].m === null && atToe.governing.case === 'wet' && near(atToe.governing.F, fw, 1e-12)
    && near(c75.rows[0].z, 6, 1e-12) && near(c75.governing.F, c12.governing.F, 1e-12) && near(c12.governing.F, (1 - GAMMA_W / 20) * tan(30) / tan(25) + 20 / (20 * 6 * Math.sin(25 * DEG) * Math.cos(25 * DEG)), 1e-9),
  `Unterkante am Fuss: F_w; mit c (nur Überschlag) z = H wie ungeteilt: F∞ = ${f4(c12.governing.F)}`));
  // oberster Boden über zwei Schichten (2 + 1 m) über anderem Boden: beide Zeilen F_m mit h₁ = 3 m wie zusammengelegt (vorher die
  // untere Teilschicht F_w, das einzige Mal, dass F∞ steigt – auf den Wert der zusammengelegten Schicht)
  const top2 = (hs) => infiniteSlope(buildGeometry(slopeModel({ H: 6, gws: 1.75, layers: [...hs.map((h, i) => layer(i, h, 18, 30, 0)), layer(hs.length, 20, 20, 40, 0)], slope: { angle: 30, water: 'parallel' } })));
  const [t21, t3] = [top2([2, 1]), top2([3])];
  checks.push(check(t21.rows.slice(0, 2).every((r) => r.case === 'm' && near(r.m, 1.25 / 3, 1e-12) && near(r.z, 3, 1e-12)) && near(t21.governing.F, t3.governing.F, 1e-12)
    && t21.rows.slice(0, 2).every((r) => near(r.Fm, t3.rows[0].Fm, 1e-12)) && near(t3.rows[0].Fm, (1 - (1.25 / 3) * GAMMA_W / 18) * tan(30) / tan(30), 1e-9),
  `gleicher Boden 2 + 1 m: beide Zeilen F_m = ${f4(t21.rows[1].Fm)} mit h₁ = 3 m wie 3 m`));
  // gleicher Boden zählt als eine auch mit Bermen verschiedener Neigung (Neigung, Wasser, m): F∞ unabhängig von der Teilung. Spiegel
  // 3 m über dem Fuss: unterer Teil nass 0.5 · tan 40 / tan 18.435 = 1.26, oberer trocken tan 40 / tan 35 = 1.20 (Entscheid vom 26.12.2026)
  const bermSplit = (hs, water, gws) => computeSlope(slopeModel({ H: 6, gws, layers: hs.map((h, i) => layer(i, h, 20, 40, 0)), slope: { angle: 18.435, water, Freq: 1, berms: [{ z: 5, b: 2, angle: 35 }] } }));
  const bs = [[12], [1, 11], [2, 10], [5.5, 6.5]].flatMap((hs) => [['level', 3], ['parallel', 0.5], ['level', null]].map(([w, d]) => [hs.join('+') + ' ' + w + (d === null ? ' trocken' : ''), bermSplit(hs, w, d).infinite.governing.F]));
  const ref = (k) => bs.filter(([n]) => n.endsWith(k));
  checks.push(check(['level', 'parallel', 'trocken'].every((k) => ref(k).every(([, F]) => near(F, ref(k)[0][1], 1e-12))) && near(ref('level')[0][1], tan(40) / tan(35), 1e-9) && near(ref('parallel')[0][1], 0.5 * tan(40) / tan(35), 1e-9),
    `Bermen 1 : 3 / 35°: gleicher Boden geteilt gibt dasselbe F∞ (${bs.map(([n, F]) => n + ' ' + f4(F)).join(', ')})`));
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
    slWedgeLower: { F: 1.69, Fwedge: 0.97, Freq: 1.3, governs: 'circle', design: false, width: 0.35, minWidth: 1, narrow: true },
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

  // Unendliche Böschung: ohne Wasser zählt je Schicht der steilste Teil, den sie schneidet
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
  // Hangwasser ohne Kohäsion: Seit dem Entscheid vom 21.12.2026 (Frage 9) zählt F∞,d im Urteil (vorher F_d = F_Kreis,d
  // = 1.16 erfüllt); mit c = 1 zählt F∞,d nicht, der Kreis bleibt massgebend und erfüllt
  const infD = computeSlope(sia(SIA_PLAIN[2][1]()));
  checks.push(check(infD.governs === 'infinite' && infD.F === infD.infinite.governing.F && infD.F < 1 && infD.circle.F >= 1 && codesOf(infD).includes('slFdBelowOne'),
    `Hangwasser, c = 0: F_d = F_∞,d = ${f4(infD.F)} < 1 (F_Kreis,d = ${f4(infD.circle.F)}), slFdBelowOne`));
  const okD = computeSlope(sia(slopeModel({ H: 5, gws: 1, layers: [layer(0, 10, 21, 32, 1)], slope: { angle: 22, water: 'parallel' } })));
  checks.push(check(okD.ok && okD.F >= 1 && okD.verdict.ok && okD.governs === 'circle' && !codesOf(okD).some((c) => /^slF/.test(c)), `Hangwasser, c = 1: F_d = ${f4(okD.F)} ≥ 1: Nachweis erfüllt, keine Warnung zu F`));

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
// dünne weiche Deckschicht ohne Kohäsion: schmale Kreise darin sind ungünstiger als jeder Kreis ab b_min. Seit dem
// Entscheid vom 21.12.2026 (Frage 9) zählt dafür F∞ der Deckschicht im Urteil; SOFT_TOP_C hat etwas Kohäsion (c = 0.2, F∞
// zählt nicht): Dort sucht die App seit N1/N3 (21.12.2026) selbst schmale Kreise und findet einen ungünstigeren.
// EDGE_LOAD: Auflast an der Kante, ein Boden. Ein schmaler Keil unter der Auflast (schmaler als b_min) ist ungünstiger als F_min
const EDGE_LOAD = () => slopeModel({ H: 6, q: 60, layers: [layer(0, 10, 19, 36, 5)], slope: { angle: 26.57 } });
const EDGE_OWN = { x: -0.16, y: 6.12, R: 0.34 };
const SOFT_TOP = () => slopeModel({ H: 6, layers: [layer(0, 0.7, 18, 21, 0), layer(1, 10, 20, 37, 12)], slope: { angle: 34 } });
const SOFT_TOP_C = () => slopeModel({ H: 6, layers: [layer(0, 0.7, 18, 21, 0.2), layer(1, 10, 20, 37, 12)], slope: { angle: 34 } });
const SOFT_TOP_OWN = { x: -1.46, y: 10.38, R: 5.05 };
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

  // ungünstiger als die Suche: Hinweis, Urteil und F_min bleiben (schmaler Körper unter der Auflast an der Kante)
  const softBase = computeSlope(EDGE_LOAD());
  const soft = computeSlope(withOwn(EDGE_LOAD(), EDGE_OWN));
  const st = soft.ownCircle;
  const lowerWarn = soft.warnings.find((w) => w.code === 'slOwnCircleLower');
  checks.push(check(st && st.valid && st.compare.lower && st.compare.narrow && !st.compare.deep && !st.compare.outside && st.F < soft.F - 0.1
    && soft.F === softBase.F && JSON.stringify(soft.verdict) === JSON.stringify(softBase.verdict) && withoutOwn(soft) === JSON.stringify(softBase)
    && lowerWarn && lowerWarn.params.F === st.F && lowerWarn.params.Fmin === soft.F && lowerWarn.params.narrow === true && lowerWarn.params.design === false,
  `Auflast an der Kante: F_eigen = ${f4(st && st.F)} < F_min = ${f4(soft.F)} (schmaler als b_min) – Hinweis slOwnCircleLower, Urteil und F_min unverändert`));
  checks.push(check(st && rel(st.F, bishopByHand(st.slices)) < 1e-5 && st.slices.every((s) => s.id === 0),
    'Auflast an der Kante: Bishop von Hand'));
  // dünne weiche Deckschicht mit c = 0.2: Die Suche findet selbst einen schmalen Kreis, der eigene liegt darüber (vorher 1.40 < 1.86)
  const cover = computeSlope(withOwn(SOFT_TOP_C(), SOFT_TOP_OWN));
  checks.push(check(cover.ownCircle.valid && !cover.ownCircle.compare.lower && cover.governs === 'circle' && cover.circle.search.thin && cover.F < 0.85 && !cover.warnings.some((w) => w.code === 'slOwnCircleLower'),
    `weiche Deckschicht (c = 0.2): F_min = ${f4(cover.F)} aus einem schmalen Kreis < F_eigen = ${f4(cover.ownCircle.F)} – kein Hinweis`));
  // Deckschicht ohne Kohäsion (Entscheid vom 21.12.2026, Frage 9): F∞ der Deckschicht ist massgebend und kleiner als der
  // schmale eigene Kreis – kein Widerspruch mehr, kein Hinweis (vorher F_eigen 1.24 < F_min rund 1.7 mit slOwnCircleLower)
  const soft0 = computeSlope(withOwn(SOFT_TOP(), SOFT_TOP_OWN));
  const st0 = soft0.ownCircle;
  checks.push(check(soft0.governs === 'infinite' && soft0.F === soft0.infinite.governing.F && near(soft0.F, tan(21) / tan(34), 1e-12)
    && st0 && st0.valid && st0.compare.narrow && !st0.compare.lower && st0.compare.governs === 'infinite' && st0.F > soft0.F && st0.F < soft0.circle.F
    && !soft0.warnings.some((w) => w.code === 'slOwnCircleLower'),
  `Deckschicht c = 0: F_min = F_∞ = ${f4(soft0.F)} < F_eigen = ${f4(st0 && st0.F)} < F_Kreis = ${f4(soft0.circle.F)} – kein Hinweis slOwnCircleLower`));
  // Sand: F∞ ist massgebend und liegt unter dem flachen fernen Kreis (vorher F_eigen 0.9389 < F_min = F_Kreis 0.9400 mit
  // slOwnCircleLower); die Gründe (ausserhalb, unter der Suchtiefe) stehen weiter in compare
  const far = computeSlope(withOwn(SAND(), SAND_FAR));
  const fo = far.ownCircle;
  checks.push(check(fo && fo.valid && !fo.compare.lower && fo.compare.deep && fo.compare.outside && !fo.compare.narrow && fo.compare.governs === 'infinite'
    && far.governs === 'infinite' && far.F === far.infinite.governing.F && fo.F > far.F && fo.F < far.circle.F && fo.F < far.F + 2e-3
    && !far.warnings.some((w) => w.code === 'slOwnCircleLower'),
  `Sand, ferner Mittelpunkt: F_min = F_∞ = ${f4(far.F)} < F_eigen = ${f4(fo && fo.F)} < F_Kreis = ${f4(far.circle.F)} (Mittelpunkt ausserhalb, unter der Suchtiefe), kein Hinweis`));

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
    checks.push(check(de.includes('−3.5 | 9') && de.includes('R = 11.25 m') && de.includes('Suche und Nachweis gelten unverändert') && en.includes('Your own slip circle') && de !== en
      && !/undefined|NaN|\[object/.test(de + en), `slOwnCircleInvalid (${reason}): „${de}“`));
  }
  setLanguage('de', { store: false });
  const msgLower = (p) => message({ code: 'slOwnCircleLower', params: { F: 1.2312, Fmin: 1.2348, minWidth: 2.5, design: false, ...p } }, { decimals: 2 });
  const m1 = msgLower({ narrow: true });
  const m2 = msgLower({ deep: true, outside: true });
  const m3 = msgLower({});
  const m4 = msgLower({ design: true, narrow: true });
  const m5 = msgLower({ crown: true });
  checks.push(check(m1.includes('F_eigen = 1.231 < F_min = 1.235') && m1.includes('b_min = 2.5 m') && m1.includes('Das Urteil bleibt bei ihm'),
    `slOwnCircleLower: Zahlen mit so vielen Stellen, dass sie sich unterscheiden („${m1}“)`));
  checks.push(check(m2.includes('Der Kreis reicht unter die Suchtiefe; sein Mittelpunkt liegt ausserhalb des Suchbereichs') && m3.includes('nicht gefunden') && m4.includes('F_eigen,d') && m4.includes('F_d = ')
    && m5.includes('Der Gleitkörper liegt ganz auf der Krone (Grundbruch unter der Last, kein Böschungsbruch) – solche Kreise lässt die Suche aus'),
  'slOwnCircleLower: Gründe (Suchtiefe, Suchbereich, Krone, nicht gefunden) und Index d mit SIA 267'));
  return { title: 'Böschung: eigener Gleitkreis', checks };
}

// ---------- Freie Gleitfläche nach Spencer ----------
// Ebener Keil durch den Böschungsfuss unter alpha, oben begrenzt durch einen lotrechten Riss im Abstand d vom Fuss, eine
// Schicht, waagrechter Wasserspiegel in der Tiefe gws unter der Krone, Wasser im Riss: F aus dem Gleichgewicht längs und quer
// zur Gleitfläche, Porenwasserdruck auf der Basis von Hand aufsummiert. Unabhängig vom Code der App
function crackedWedge({ H, beta, gamma, phi, c, gws, alpha, d }) {
  const rad = Math.PI / 180;
  const [sin, cos, tan] = [Math.sin(alpha * rad), Math.cos(alpha * rad), Math.tan(alpha * rad)];
  const face = H / Math.tan(beta * rad);
  const yw = H - gws;
  const W = gamma * (H * d - (H * face) / 2 - (d * d * tan) / 2);
  const hw = Math.max(0, yw - d * tan);
  const Pw = (10 * hw * hw) / 2;
  let U = 0;
  const n = 2000;
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) * d) / n;
    U += (10 * Math.max(0, Math.min(yw, x * Math.tan(beta * rad)) - x * tan) * d) / n / cos;
  }
  return ((c * d) / cos + (W * cos - U - Pw * sin) * Math.tan(phi * rad)) / (W * sin + Pw * cos);
}
const withFree = (model, on = true) => ({ ...model, slope: { ...model.slope, freeSurface: on } });
// Freie Fläche unter dem Kreis massgebend – oder, seit dem Entscheid vom 21.12.2026 (Frage 9), F∞ einer Schicht ohne
// Kohäsion an der Böschungsfläche oder (N1/N3) ein schmaler Kreis in einer dünnen Schicht noch kleiner. Die Tests der Suche prüfen dann F_Spencer selbst (sl.free.F).
const freeOrInf = (sl) => Boolean(sl.free) && (sl.governs === 'free' ? sl.F === sl.free.F
  : sl.governs === 'circle' ? Boolean(sl.circle.search.thin) && sl.F === sl.circle.F && sl.F < sl.free.F
    : sl.governs === 'infinite' && sl.infinite.governing.counts && sl.F === sl.infinite.governing.F && sl.F < sl.free.F && sl.free.F < sl.circle.F);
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
  out.push(check(zOk && Math.abs(z[z.length - 1].Z) <= 1e-6 * V && zMax > 0 && near(z[z.length - 1].x, f.entry.x, 1.01e-5 * f.width), // Splitterlamellen fallen weg
    `${name}: Zwischenkräfte Z = 0 am Austritt, kumulativ, Z = ${z[z.length - 1].Z.toExponential(1)} am Eintritt (grösstes |Z| = ${f4(zMax)} kN/m), E = Z·cos θ, X = Z·sin θ`));
  // an einer Zuggrenze gilt die Rechnung der Suche mit ihrer Toleranz
  const last = f.iterations[f.iterations.length - 1];
  out.push(check(f.method === 'spencer' && f.iterations.length >= 1 && last && near(last.theta, f.theta, 1e-9) && near(last.Ff, f.F, 1e-12) && rel(last.Fm, last.Ff) <= 1.01 * SPENCER.searchTolerance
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
  // Zug von Hand: N′ = N − u·l je Basis, an der letzten ohne den Anteil −P_w·sin α des Wassers im Riss, Σ negative / Σ positive N′, −E_min / E_max an den inneren Grenzen
  let neg = 0;
  let pos = 0;
  let nOk = true;
  for (const s of f.slices) {
    if (!near(s.Neff, s.N - s.u * s.l, 1e-9 * Math.max(1, Math.abs(s.N)))) nOk = false;
    const Nt = s.Neff + (f.crack && s === f.slices[f.slices.length - 1] ? f.crack.Pw * s.sinA : 0);
    if (Nt < 0) neg -= Nt;
    else pos += Nt;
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
  checks.push(check(Object.isFrozen(FREE_SURFACE) && Object.isFrozen(SPENCER) && Object.isFrozen(FREE_SEARCH) && FREE_SURFACE.maxAlpha === 85 && FREE_SURFACE.strip === 0.02
    && SPENCER.tolerance === 1e-9 && SPENCER.searchTolerance === 1e-7 && SPENCER.maxTheta === 60 && SPENCER.minDen === 1e-9 && SPENCER.scan === 5 && SPENCER.maxIterations === 60
    && SPENCER.tensionN === 0.05 && SPENCER.tensionE === 0.5 && SPENCER.minTheta === -10 && SPENCER.minM === 0.05 && FREE_COHESIVE_PHI === 5
    && FREE_SEARCH.segments === 6 && FREE_SEARCH.refine === 12 && FREE_SEARCH.spencer === 3 && FREE_SEARCH.roughTol > FREE_SEARCH.spencerTol && FREE_SEARCH.spencerTol > FREE_SEARCH.tol
    && FREE_SEARCH.spencerCut > FREE_SEARCH.spencerTol && FREE_SEARCH.spencerKeep >= FREE_SEARCH.refineJoint && FREE_SEARCH.jointFrom >= 1 && FREE_SEARCH.minGain < 1e-4,
  'Konstanten: steilster Abschnitt 85°, Tiefe ≥ 2 % des Abstands zum näheren Ende; Spencer Toleranz 1e−9 (Suche 1e−7), |θ| ≤ 60°, Nenner > 1e−9 (wie m_α bei Bishop), Abtasten in 5°; Zug N′ ≤ 5 %, E ≥ −50 %, θ ≥ −10°, m_θ ≥ 0.05; Hinweis slFreeCohesive bis φ = 5°; Suche 6 → 12 Abschnitte, 3 Kandidaten aus der Grobsuche'));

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
  // ohne Kohäsion gibt es keine Zugzone: kein Riss, die Fläche endet oben auf dem Gelände
  const dry = computeSlope(withFree(slopeModel({ H: 6, layers: [layer(0, 15, 19, 33, 0)], slope: { angle: 30 } })));
  checks.push(check(j.tension.ok && dry.free && dry.free.crack === null && near(dry.free.nodes[dry.free.nodes.length - 1].y, groundY(dry.geometry.ground, dry.free.entry.x), 1e-9), `c = 0: kein Zugriss (crack: null), die Fläche endet oben auf dem Gelände (F = ${f4(dry.free && dry.free.F)})`));
  const KINDS = ['circle', 'grid', 'layer', 'rankine', 'wedge', 'plane', 'edge'];
  checks.push(check(j.sums.U > 0 && j.sums.P > 0 && near(j.sums.V, j.sums.W + j.sums.P, 1e-9) && j.slices.some((x) => x.u > 0) && j.slices.some((x) => x.P > 0) && KINDS.includes(j.start)
    && j.search.starts === j.search.kinds.length && j.search.kinds.every((k) => KINDS.includes(k)) && j.search.valid <= j.search.tested && j.search.spencerValid <= j.search.spencerTested
    && j.search.candidates >= 1 && j.search.kinds.includes('layer') && j.search.kinds.includes('wedge') && j.search.kinds.includes('rankine'),
  `Wasser und Auflast wirken (U = ${f4(j.sums.U)}, P = ${f4(j.sums.P)}); Startflächen ${j.search.kinds.join(', ')}, beste aus „${j.start}“; ${j.search.candidates} Kandidaten für Spencer`));
  // deterministisch
  checks.push(check(JSON.stringify(computeSlope(withFree(TYPICAL())).free) === JSON.stringify(j), 'deterministisch: zweimal gerechnet, dieselbe Fläche'));

  // ebene Fläche durch den Fuss: Spencer = Starrkörper (homogen; θ = Neigung der Fläche)
  const plane = slopeModel({ H: 7, q: 12, layers: [layer(0, 12, 19.5, 29, 7)], slope: { angle: 38, qDist: 1.5 } });
  const ps = computeSlope(plane);
  const pj = analysePolyline(ps.geometry, [ps.geometry.toe, ps.wedge.exit], { crack: null });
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

  // Spencer hat meist zwei Lösungen (θ, F); im unteren Ast liegt θ oft weit unter 0. Mit Prüfung (Suche, analysePolyline
  // ohne anyWidth) gilt die auf dem oberen Ast (F_f steigt mit θ durch F_m), mit zu viel Zug (Duncan & Wright) keine (Grund
  // „tension“). Steile Böschung β = 45°, H = 5 m, c = 20, φ = 5° (Fuss bei x = −5, Krone bei 0)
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
  // Oberer Ast in der Suche: Bis zur Prüfrunde 20.12.2026 nutzte sie Flächen aus, deren untere Lösung mit θ ≪ 0 knapp in den
  // Zuggrenzen lag (hier F_d rund 12 % unter dem Kreis), und F stieg nicht mehr mit c. Die Schlussrechnung hält das
  // Gleichgewicht auch bei grossen Kräften und kleinem F ein, und nahe am Pol einer Lamelle (m_θ → 0) gibt es keine Lösung
  const byC = (c) => computeSlope(withFree(slopeModel({ H: 7, gws: 3.5, layers: [layer(0, 10, 19.5, 39, c)], slope: { angle: 51, method: 'sia267' } })));
  const rowC = [10, 12, 14, 16, 18].map(byC);
  checks.push(check(rowC.every((z, k) => z.free && z.free.theta > 0 && z.F > 0.95 * z.circle.F && (k === 0 || z.F > rowC[k - 1].F + 0.02)),
    `H 7, β = 51°, φ 39°, GWS 3.5, SIA 267: F_d steigt mit c = 10 … 18 (${rowC.map((z) => `${f4(z.F)} bei θ ${z.free ? z.free.theta.toFixed(0) : '…'}°`).join(' | ')}), nie mehr als 5 % unter dem Kreis`));
  for (const [name, z] of [
    ['H 70, β = 72°, Hangwasser', computeSlope(withFree(slopeModel({ H: 70, gws: 10, layers: [layer(0, 10, 28, 30, 6)], slope: { angle: 72, water: 'parallel', method: 'sia267' } })))],
    ['H 1.2, β = 68°, dünne Schicht über φ 56°', computeSlope(withFree(slopeModel({ H: 1.2, layers: [layer(0, 0.2, 11, 38, 14), layer(1, 10, 18, 56, 8)], slope: { angle: 68 } })))],
  ]) {
    const j = z.free;
    const size = j ? j.slices.reduce((t, q) => t + Math.abs(q.Q) * Math.hypot(q.xM - j.point.x, q.yB - j.point.y), 0) : NaN;
    checks.push(check(j && Math.abs(j.residuals.force) < 1e-6 && Math.abs(j.residuals.moment) < 1e-7 * size && Math.min(...j.slices.map((q) => q.den)) > 0.049,
      `${name}: Gleichgewicht ΣQ = ${j ? j.residuals.force.toExponential(1) : '…'}, ΣQ·a = ${j ? j.residuals.moment.toExponential(1) : '…'} (Σ|Q·a| ${size.toExponential(1)}), kleinstes m_θ ${j ? Math.min(...j.slices.map((q) => q.den)).toFixed(3) : '…'}`));
  }
  // Zugriss (CRACK): Der Gleitkörper darf oben an einem lotrechten Riss enden, höchstens so tief wie die Zugzone nach Rankine
  // (eine Schicht, trocken: z_0 = 2·c / (γ·tan(45° − φ/2))). Es gilt der Ort mit dem kleinsten F, und nur, wenn F damit
  // kleiner ist als ohne Riss. Vergleich: dieselbe Fläche mit 400 vorgegebenen Rissorten
  checks.push(check(Object.isFrozen(CRACK) && CRACK.minDepth === 0.01 && CRACK.steps === 24 && CRACK.places === 6 && CRACK.tol === 1e-3, 'Zugriss: Riss ab 1 cm Tiefe, Zugzone in 24 Schritten abgetastet, je Bereich 6 Orte, der beste auf 1/1000 genau'));
  const z0 = (c, gamma, phi) => (2 * c) / (gamma * Math.tan((45 - phi / 2) * DEG));
  const scanCracks = (geo, nodes) => {
    const x0 = nodes[0].x;
    const x1 = nodes[nodes.length - 1].x;
    const rows = Array.from({ length: 400 }, (_, k) => analysePolyline(geo, nodes, { crack: x1 - ((x1 - x0) * (k + 0.5)) / 400 })).filter(Boolean);
    return { n: rows.length, best: rows.reduce((a, b) => (a && a.F <= b.F ? a : b), null), deepest: Math.max(0, ...rows.map((r) => r.crack.depth)) };
  };
  // höchstens so gross wie der beste vorgegebene Ort (und kaum kleiner: zwischen zwei Orten liegt der Riss nur genauer)
  const worst = (f, scan) => f && f.crack && scan.n > 5 && f.F <= scan.best.F * (1 + 1e-6) && f.F > scan.best.F * 0.99;
  const zPts = [[-5, null], [-4, 0.5], [3, null]];
  const zAny = analysePolyline(sgeo, poly(zPts), { anyWidth: true });
  const zNone = analysePolyline(sgeo, poly(zPts), { crack: null });
  const zCr = analysePolyline(sgeo, poly(zPts));
  const zc = zCr && zCr.crack;
  const zScan = scanCracks(sgeo, poly(zPts));
  checks.push(check(zAny && !zAny.tension.ok && zAny.tension.E > SPENCER.tensionE && !zAny.crack && zNone === null && worst(zCr, zScan)
    && zc.depth <= z0(20, 18, 5) + 1e-9 && zScan.deepest <= z0(20, 18, 5) + 1e-9 && zc.water === 0 && zc.Pw === 0 && zCr.tension.ok && near(zCr.entry.x, zc.x, 0) && zCr.width < zAny.width,
  `Polygonzug [[−5, Gelände], [−4, 0.5], [3, Gelände]]: ohne Riss ${tz(zAny)} (zu viel Zug); mit Zugriss bei x = ${zc ? zc.x.toFixed(3) : '…'}, ${zc ? zc.depth.toFixed(3) : '…'} m tief (≤ z_0 = ${z0(20, 18, 5).toFixed(3)} m) → ${tz(zCr)}, kleinstes F von ${zScan.n} Rissorten ${f4(zScan.best && zScan.best.F)}`));
  checks.push(...freeChecks(zCr, sgeo, 'Polygonzug mit Zugriss'));
  const soft = computeSlope(slopeModel({ H: 5, layers: [layer(0, 10, 18, 5, 10)], slope: { angle: 45 } })).geometry;
  const softPoly = zPts.map(([x, y]) => ({ x, y: y === null ? groundY(soft.ground, x) : y }));
  const sCr = analysePolyline(soft, softPoly);
  const softScan = scanCracks(soft, softPoly);
  checks.push(check(worst(sCr, softScan) && sCr.crack.depth <= z0(10, 18, 5) + 1e-9 && softScan.deepest <= z0(10, 18, 5) + 1e-9 && softScan.deepest > 0.9 * z0(10, 18, 5) && sCr.tension.ok,
    `c = 10: Riss ${sCr && sCr.crack ? sCr.crack.depth.toFixed(4) : '…'} m, höchstens z_0 = ${z0(10, 18, 5).toFixed(4)} m (tiefster Ort ${softScan.deepest.toFixed(4)} m) → ${tz(sCr)}`));
  checks.push(...freeChecks(sCr, soft, 'Zugriss, c = 10'));
  // Ohne Riss gibt es an dieser Fläche keine Lösung. Die Zugzone reicht bis in die zweite Schicht, σ′_v·tan(45° − φ/2) = 2·c →
  // z = 2 + (2·16 / tan 36° − 2·19) / 20 m
  const two = computeSlope(slopeModel({ H: 5.5, layers: [layer(0, 2, 19, 36, 25), layer(1, 10, 20, 18, 16)], slope: { angle: 56 } })).geometry;
  const twoPoly = [[-3.7, null], [-2, 0.3], [2.5, null]].map(([x, y]) => ({ x, y: y === null ? groundY(two.ground, x) : y }));
  const whyTwo = {};
  const tAny = analysePolyline(two, twoPoly, { anyWidth: true, why: whyTwo });
  const tCr = analysePolyline(two, twoPoly);
  const twoScan = scanCracks(two, twoPoly);
  const depth2 = 2 + (32 / Math.tan(36 * DEG) - 38) / 20;
  checks.push(check(tAny === null && whyTwo.reason === 'iteration' && worst(tCr, twoScan) && tCr.crack.depth <= depth2 + 1e-9 && twoScan.deepest <= depth2 + 1e-9 && twoScan.deepest > 0.98 * depth2 && tCr.tension.ok,
    `ohne Riss keine Lösung (Grund „${whyTwo.reason}“): Riss ${tCr && tCr.crack ? tCr.crack.depth.toFixed(4) : '…'} m, Zugzone ${depth2.toFixed(4)} m → ${tCr ? tz(tCr) : '…'}`));
  checks.push(...freeChecks(tCr, two, 'Zugriss ohne Lösung am ganzen Körper'));
  // Auflast nur auf 1 m der Krone: Die Zugzone nach Rankine hat zwei Bereiche, einen hinter der Auflast und einen weiter links
  // in der festen Deckschicht. Alle zählen
  const part = computeSlope(slopeModel({ H: 0.5, q: 50, layers: [layer(0, 0.17, 18, 40, 100), layer(1, 0.15, 18, 30, 20), layer(2, 0.115, 18, 30, 10), layer(3, 0.6, 16, 1, 10)], slope: { angle: 10, qDist: 0, qWidth: 1 } })).geometry;
  const partPoly = [[-1.675, null], [-0.868, -0.271], [-0.27, -0.606], [-0.007, -0.75], [0.624, -0.125], [1.248, null]].map(([x, y]) => ({ x, y: y === null ? groundY(part.ground, x) : y }));
  const stCr = analysePolyline(part, partPoly);
  const partScan = scanCracks(part, partPoly);
  checks.push(check(worst(stCr, partScan) && stCr.F < 1 && stCr.tension.ok,
    `Auflast auf 1 m der Krone: Riss bei x = ${stCr && stCr.crack ? stCr.crack.x.toFixed(3) : '…'} m, ${stCr && stCr.crack ? stCr.crack.depth.toFixed(3) : '…'} m tief → ${stCr ? tz(stCr) : '…'}`));
  checks.push(...freeChecks(stCr, part, 'Zugriss bei zwei Bereichen der Zugzone'));
  // Der Riss kann auch unter der Berme liegen
  const bench = computeSlope(withFree(slopeModel({ H: 7, layers: [layer(0, 2, 17, 9, 8), layer(1, 2, 19, 24, 30), layer(2, 4, 20, 30, 12)], slope: { angle: 80, berms: [{ z: 5.5, b: 4.5, angle: null }] } })));
  checks.push(check(bench.free && bench.free.crack && bench.free.crack.x < 0 && bench.governs === 'free' && bench.F < 1 && bench.circle.F > 1.1,
    `Berme z 5.5, β 80°: F_Spencer = ${f4(bench.free && bench.free.F)} mit Riss unter der Berme bei x = ${bench.free && bench.free.crack ? bench.free.crack.x.toFixed(2) : '…'} m (Kreis ${f4(bench.circle.F)})`));
  // Fast lotrechte Böschung in Ton (φ = 0): Mit Zugriss hält sie höchstens rund 2.67·c/γ = 4.2 m (Terzaghi), bei 5 m also
  // F < 1. Der Kreis kennt keinen Riss (1.29); vorher fand die Suche hier keine freie Fläche und meldete F = 1.29
  const cut = computeSlope(withFree(slopeModel({ H: 5, layers: [layer(0, 20, 19, 0, 30)], slope: { angle: 85 } })));
  checks.push(check(cut.free && cut.free.crack && cut.free.crack.depth <= 60 / 19 + 1e-9 && cut.free.crack.depth > 2.5 && cut.F === cut.free.F && cut.F < 0.95 && cut.F > 0.8 && cut.circle.F > 1.2,
    `β = 85°, φ = 0, c 30, H 5: F_Spencer = ${f4(cut.free && cut.free.F)} mit Riss ${cut.free && cut.free.crack ? cut.free.crack.depth.toFixed(3) : '…'} m ≤ 2·c/γ = 3.158 m (Kreis ohne Riss ${f4(cut.circle.F)})`));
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
  // Der Riss zählt auch, wenn die Fläche ohne ihn eine brauchbare Lösung hat: es gilt das kleinere F (vorher nur ohne Riss)
  const both = computeSlope(slopeModel({ H: 6, layers: [layer(0, 20, 19, 25, 10)], slope: { angle: 45 } })).geometry;
  const bothPoly = [[-6, null], [-2, 1.6], [3.5, null]].map(([x, y]) => ({ x, y: y === null ? groundY(both.ground, x) : y }));
  const bNone = analysePolyline(both, bothPoly, { crack: null });
  const bMin = analysePolyline(both, bothPoly);
  const bScan = scanCracks(both, bothPoly);
  checks.push(check(bNone && bNone.tension.ok && !bNone.crack && worst(bMin, bScan) && bMin.F < bNone.F,
    `ohne Riss brauchbar (${bNone ? tz(bNone) : '…'}), mit Riss ${bMin && bMin.crack ? bMin.crack.depth.toFixed(3) : '…'} m kleiner: ${bMin ? tz(bMin) : '…'}; kleinstes F von ${bScan.n} Rissorten ${f4(bScan.best && bScan.best.F)}`));
  // Prüfrunde 20.12.2026: steile bindige Böschungen mit Wasser. Der Riss stand zu tief oder fehlte, F_frei lag über dem Kreis,
  // und der höhere Kreis galt (frei vorher). Frei gewählte Werte
  for (const [name, values, limit, old, circle] of [
    ['β 70°, GWS 3.2', { H: 6.5, gws: 3.2, layers: [layer(0, 20, 19, 24, 24)], slope: { angle: 70, water: 'level' } }, 1.0551, 1.3508, 1.2081],
    ['β 75°, GWS 2.8, Auflast', { H: 5.5, q: 5, gws: 2.8, layers: [layer(0, 20, 18.5, 22, 24)], slope: { angle: 75, water: 'level' } }, 1.0597, 1.3641, 1.2368],
    ['β 80°, GWS 3.5 parallel', { H: 7.5, gws: 3.5, layers: [layer(0, 20, 19.5, 26, 35)], slope: { angle: 80, water: 'parallel' } }, 1.1122, 1.5956, 1.2908],
  ]) {
    const z = computeSlope(withFree(slopeModel(values)));
    checks.push(check(z.free && z.free.crack && z.governs === 'free' && z.F <= limit * 1.002 && near(z.circle.F, circle, 1e-4),
      `steil, bindig, ${name}: F_Spencer = ${f4(z.free && z.free.F)} mit Riss ${z.free && z.free.crack ? z.free.crack.depth.toFixed(2) : '…'} m, Soll ${f4(limit)} (vorher ${f4(old)}), Kreis ${f4(z.circle.F)}`));
    checks.push(...freeChecks(z.free, z.geometry, `steil, bindig, ${name}`));
  }
  // Die Schlussrechnung verwarf eine gefundene Fläche, wenn sie nur mit Riss rechenbar war: Dann galt eine mit höherem F
  // (hier unter der Berme, F vorher 0.9472)
  const bench2 = computeSlope(withFree(slopeModel({ H: 8, layers: [layer(0, 2.5, 18, 12, 14), layer(1, 2, 19, 22, 28), layer(2, 10, 20, 31, 10)], slope: { angle: 78, berms: [{ z: 5, b: 3.5, angle: null }] } })));
  checks.push(check(bench2.free && bench2.free.crack && bench2.governs === 'free' && bench2.F <= 0.8737 * 1.002, `Berme z 5, β 78°: F_Spencer = ${f4(bench2.free && bench2.free.F)}, Soll 0.8737 (vorher 0.9472), Kreis ${f4(bench2.circle.F)}`));
  checks.push(...freeChecks(bench2.free, bench2.geometry, 'Berme z 5, β 78°'));
  // Bindige Schicht über Sand: Nur von einem Startpunkt mit anfangs viel grösserem F führt der Weg in die tiefste Mulde. Die
  // Suche liess ihn weg, und F = 1.58 galt als „erfüllt“ (Änderungsprüfung 20.12.2026)
  const crust = computeSlope(withFree(slopeModel({ H: 4.5, gws: 3.6, layers: [layer(0, 1.25, 17.5, 0.1, 34), layer(1, 3, 19, 16, 22), layer(2, 13.5, 17, 28.5, 0)], slope: { angle: 22 } })));
  // (Frage 9 und N1/N3: der Sand tritt am Fuss 0.25 m hoch in der Böschungsfläche aus, F∞ nass = 0.553, ein schmaler Kreis darin
  // liegt noch darunter – u mit der lotrechten Wasserhöhe – und ist massgebend)
  checks.push(check(freeOrInf(crust) && crust.free.F <= 0.746 * 1.005, `bindige Schicht über Sand, β 22°: F_Spencer = ${f4(crust.free && crust.free.F)}, Soll 0.746 (vorher 1.58), Kreis ${f4(crust.circle.F)}; massgebend ${crust.governs} ${f4(crust.F)}`));
  checks.push(...freeChecks(crust.free, crust.geometry, 'bindige Schicht über Sand'));
  // Solche Startpunkte dürfen keine andere Fläche verdrängen (gleicher Tag: 1.803 statt 1.763 und 0.973 statt 0.919)
  for (const [name, limit, old, model] of [
    ['Lehm über Sand mit Auflast, β 50°', 1.7627, 1.803, { H: 2.5, q: 28, layers: [layer(0, 2.5, 19.5, 24, 37), layer(1, 3.5, 17.5, 25, 0), layer(2, 5, 19, 27, 12)], slope: { angle: 50, qDist: 2, qWidth: 5 } }],
    ['Lehm über Sand mit Wasser, β 33°', 0.9193, 0.973, { H: 2.5, q: 5, gws: 2.2, layers: [layer(0, 2.25, 19, 25, 24), layer(1, 1, 19.5, 36, 0)], slope: { angle: 33, qDist: 2 } }],
  ]) {
    const z = computeSlope(withFree(slopeModel(model)));
    // mit Wasser: Der Sand tritt unten in der Böschungsfläche aus, ein schmaler Kreis darin ist massgebend (N1/N3)
    checks.push(check(freeOrInf(z) && z.free.F <= limit * 1.005, `${name}: F_Spencer = ${f4(z.free && z.free.F)}, Soll ${f4(limit)} (verdrängt: ${f4(old)}); massgebend ${z.governs} ${f4(z.F)}`));
  }
  // Änderungsprüfung 20.12.2026: Verfeinert sass die Suche fest, oder eine Fläche ging bei der Auswahl verloren (erste zwei Fälle);
  // zusätzlich mitlaufende Flächen dürfen dabei keine bessere verdrängen (dritter)
  const stiffClay = (H, gws, angle, [phi0, c0], [phi1, c1], c2) => ({ H, gws, layers: [layer(0, 4.25, 20.5, phi0, c0), layer(1, 1.25, 19, phi1, c1), layer(2, 6.5, 18, 20, c2)], slope: { angle, method: 'sia267' } });
  const softSeam = (H, angle) => ({ H, gws: 0.8, layers: [layer(0, 2.8, 21, 30, 60), layer(1, 0.55, 18, 11, 6.5), layer(2, 8, 18, 27, 48)], slope: { angle, method: 'sia267' } });
  for (const [name, limit, old, ok, model] of [
    ['Lehm über weicher Schicht, β 61°', 0.333, 0.3884, false, softSeam(3.05, 61)],
    ['Lehm über dünner schwacher Schicht, β 83°', 0.3156, 0.5196, false, stiffClay(4.85, 1.3, 83, [26, 29], [28, 2], 27)],
    // ohne Kohäsion bei β 85°: F∞ = tan 60° / tan 85° = 0.15 ist massgebend, nicht erfüllt (Frage 9; vorher F_Spencer erfüllt)
    ['Reibungsboden, H 0.5 m, β 85°', 1.5349, 1.5806, false, { H: 0.5, layers: [layer(0, 5, 20, 60, 0)], slope: { angle: 85 } }],
  ]) {
    const z = computeSlope(withFree(slopeModel(model)));
    checks.push(check(freeOrInf(z) && z.free.F <= limit * 1.005 && z.verdict.ok === ok, `${name}: F_Spencer = ${f4(z.free && z.free.F)}, Soll ${f4(limit)} (mit der früheren Auswahl ${f4(old)}); massgebend ${z.governs} ${f4(z.F)}, ${ok ? '' : 'nicht '}erfüllt`));
    checks.push(...freeChecks(z.free, z.geometry, name));
  }
  // Wasser im Riss zählt bei der Zugprüfung nicht mit: Mit seinem Anteil am N′ der letzten Lamelle hing es an der Lamellenzahl, ob
  // eine Fläche galt (F mit 20, 30, 60 Lamellen: 0.546, 0.632, 1.174 und 0.555, 0.951, 1.476; Änderungsprüfung 20.12.2026)
  for (const [name, limit, model] of [
    ['steifer Lehm über dünner schwacher Schicht, β 82°', 0.406, stiffClay(4.75, 1.1, 82, [27, 76], [27, 4.5], 48)],
    ['Lehm über weicher Schicht, β 60°', 0.264, softSeam(3.25, 60)],
  ]) {
    const [few, mid, many] = [20, 30, 60].map((slices) => computeSlope(withFree(slopeModel(model)), { slices }));
    const Fs = [few, mid, many].map((z) => z.F);
    checks.push(check(mid.free && mid.free.crack && mid.free.crack.Pw > 0 && !mid.verdict.ok && Fs.every((F) => Math.abs(F / limit - 1) <= 0.03),
      `${name}, Wasser im Riss: F mit 20, 30, 60 Lamellen = ${Fs.map(f4).join(', ')} (Soll ${f4(limit)} ± 3 %), nicht erfüllt`));
    checks.push(...freeChecks(mid.free, mid.geometry, name));
  }
  // Ebener Keil durch den Fuss mit Wasser im Riss, geschlossen gerechnet (F hängt dort nicht von der Neigung der Zwischenkraft
  // ab): Die Suche darf nicht darüber liegen. Sie fand ihn nicht und gab 0.847 und 1.071 (Änderungsprüfung 20.12.2026)
  for (const p of [
    { H: 4, beta: 85, gamma: 18, phi: 24, c: 16, gws: 1, alpha: 41, d: 2 },
    { H: 4.5, beta: 85, gamma: 17.5, phi: 12, c: 26, gws: 1.5, alpha: 34, d: 2.25 },
    { H: 5.5, beta: 80, gamma: 19.5, phi: 14, c: 28, gws: 1.5, alpha: 34, d: 2.75 },
  ]) {
    const F = crackedWedge(p);
    const z = computeSlope(withFree(slopeModel({ H: p.H, gws: p.gws, layers: [layer(0, 30, p.gamma, p.phi, p.c)], slope: { angle: p.beta } })));
    const label = `Keil mit Wasser im Riss, H ${p.H} m, β ${p.beta}°, φ ${p.phi}°, c ${p.c}`;
    checks.push(check(z.free && z.free.crack && z.free.crack.Pw > 0 && z.F <= F * 1.001 && z.F > 0.95 * F, `${label}: F = ${f4(z.F)} ≤ ebener Keil ${f4(F)}`));
    checks.push(...freeChecks(z.free, z.geometry, label));
  }
  // Die ebenen Startflächen laufen getrennt von den übrigen: Zusammen mit ihnen verdrängten sie in einzelnen Fällen die am Ende
  // tiefste Fläche, einmal bis „erfüllt“ (1.0195 statt 0.9926). Und eine flache Ebene in einer weichen Schicht am Fuss einer steilen
  // Wand, die das Gelände im Bild nicht mehr erreicht, fehlte (1.660 statt höchstens 0.958; von Hand gerechneter Keil unter 8°, 2.45 m
  // bis zum Riss). Sollwerte: unabhängige Spencer-Rechnung derselben Flächen (Änderungsprüfung 20.12.2026)
  for (const [name, limit, model] of [
    ['eine Schicht, SIA 267', 0.9935, { H: 7.6, gws: 0.6, layers: [layer(0, 30, 19.4, 25, 69.5)], slope: { angle: 75, method: 'sia267' } }],
    ['weiche Schicht unter der Mitte', 0.5295, { H: 6.8, gws: 1.77, q: 16, layers: [layer(0, 5.24, 19.3, 32, 38), layer(1, 0.7, 18, 17, 2), layer(2, 10, 21, 34, 15)], slope: { angle: 78 } }],
    ['weiche Schicht am Fuss', 0.958, { H: 4.4, gws: 2.16, layers: [layer(0, 4.05, 18.5, 29, 33), layer(1, 0.4, 18, 13, 5), layer(2, 10, 21, 34, 15)], slope: { angle: 84 } }],
    // dünne Naht unter fester Schicht: Eine flache Ebene verdrängte die gerade, von der aus die Suche entlang der Naht 1.592
    // fand – 1.62, „erfüllt“ bei F_erf 1.6 (Änderungsprüfung 20.12.2026)
    ['dünne Naht', 1.5930, { H: 5.5, q: 0, gws: null, layers: [layer(0, 4.75, 20, 32, 39), layer(1, 0.3, 17.5, 18, 8), layer(2, 30, 20, 28.5, 27)], slope: { angle: 73.5, Freq: 1.6 } }],
    // nur gerade und übrige Ebenen getrennt (ohne die Gruppe aller zusammen) fanden hier 0.882 statt 0.485
    ['Sandschicht unter Lehm', 0.4860, { H: 4.25, q: 36, gws: 4, layers: [layer(0, 3.4, 20, 20, 13), layer(1, 3.15, 18, 30, 0), layer(2, 6.5, 18, 21, 28)], slope: { angle: 58, qDist: 2.5 } }],
  ]) {
    const z = computeSlope(withFree(slopeModel(model)));
    // Sandschicht unter Lehm: F∞ nass der Sandschicht ist massgebend (Frage 9)
    checks.push(check(freeOrInf(z) && z.free.F <= limit && z.verdict && !z.verdict.ok, `Ebene Startflächen, ${name}: F_Spencer = ${f4(z.free && z.free.F)} ≤ ${f4(limit)}, massgebend ${z.governs} ${f4(z.F)}, nicht erfüllt`));
    checks.push(...freeChecks(z.free, z.geometry, `ebene Startflächen, ${name}`));
  }
  // Knick unter dem vorderen Rand der Auflast (Entscheid „Suche erweitern“ vom 25.12.2026): Die Suche verschob ihre Knoten in Schritten
  // und traf den Rand nie genau. Sollwerte: unabhängige Suche mit eigener Spencer-Rechnung (Prüfrunde 24.12.2026) bzw. Raster über
  // Austritt, Tiefe und Eintritt; alt: was die Suche vorher gab
  const sand = (qDist, extra = {}) => slopeModel({ H: 5, q: 33, layers: [layer(0, 50, 19, 31.5, 0)], slope: { angle: 18.43, qDist, ...extra } });
  for (const [qDist, limit, old] of [[0, 1.0780, 1.1393], [0.5, 1.2890, 1.3825], [1, 1.4570, 1.5765], [1.5, 1.5280, 1.8389], [2, 1.4700, 1.8389], [3, 1.6170, 1.8389]]) {
    const z = computeSlope(withFree(sand(qDist)));
    const j2 = z.free;
    const name = `Sand 1:3, Auflast ab ${qDist} m`;
    checks.push(check(j2 && z.governs === 'free' && j2.start === 'edge' && z.F <= limit && j2.nodes.some((p) => Math.abs(p.x - qDist) < 1e-9) && j2.exit.x <= 1e-9 && j2.entry.x > qDist,
      `${name}: F = ${f4(z.F)} ≤ ${f4(limit)} (vorher ${f4(old)}), Knick genau unter dem Lastrand, Austritt x = ${f4(j2 && j2.exit.x)} höchstens an der Kante`));
    checks.push(...freeChecks(j2, z.geometry, name));
    // F kann durch die Flächen mit Knick nur sinken; ohne sie bleibt die Suche, wie sie war
    const [without, withIt] = [{ edges: 0 }, {}].map((search) => searchFreeSurface(z.geometry, { circle: z.circle, wedge: z.wedge, search }));
    checks.push(check(without && withIt && without.start !== 'edge' && withIt.start === 'edge' && withIt.F <= without.F && without.search.spencerTested < withIt.search.spencerTested,
      `${name}: gleiche Vorgaben, ohne Schritt 7 F = ${f4(without && without.F)}, mit ihm ${f4(withIt && withIt.F)} – nie grösser`));
  }
  // Schmale Lasten (Änderungsprüfung 25.12.2026): Die Suche blieb an b_min, t_min und am Grenzwinkel hängen, weil Knick, Eintritt und
  // Austritt nicht im passenden Verhältnis zusammen gingen, und die Schritte richteten sich nach der Länge der ganzen Böschung.
  // Sollwerte: Flächen aus der unabhängigen Suche des Prüfers; vorher: was die erste Fassung von Schritt 7 gab
  for (const [name, limit, old, model] of [
    ['Breite 0.2 m', 1.2640, 1.3947, { H: 10, q: 150, layers: [layer(0, 50, 18, 30, 0)], slope: { angle: 20, qDist: 2, qWidth: 0.2 } }],
    ['Breite 0.3 m', 1.2800, 1.4249, { H: 10, q: 100, layers: [layer(0, 50, 18, 30, 0)], slope: { angle: 20, qDist: 2, qWidth: 0.3 } }],
    ['Breite 0.3 m, c = 2', 1.2530, 1.3033, { H: 8, q: 150, layers: [layer(0, 50, 19, 34, 2)], slope: { angle: 20, qDist: 1.5, qWidth: 0.3 } }],
    ['Breite 3 m', 1.2975, 1.3029, { H: 6, q: 40, layers: [layer(0, 50, 19, 28, 0)], slope: { angle: 15, qDist: 1.5, qWidth: 3 } }],
  ]) {
    const z = computeSlope(withFree(slopeModel(model)));
    checks.push(check(z.governs === 'free' && z.free.start === 'edge' && z.F <= limit && !z.verdict.ok, `Last mit begrenzter Breite, ${name}: F = ${f4(z.F)} ≤ ${f4(limit)} (vorher ${f4(old)}, „erfüllt“), nicht erfüllt`));
    checks.push(...freeChecks(z.free, z.geometry, `Last mit begrenzter Breite, ${name}`));
  }
  // Zweite Änderungsprüfung 25.12.2026: Die Starttiefen liessen t_min aus, und die Suche hielt wenige Millimeter vor t_min und dem
  // Grenzwinkel an (Zeilen 1 bis 8). Bei schmalen Lasten nahe der Kante fehlte die Form, die schon vor dem Rand ansteigt (Zeilen 9
  // bis 14). Schranke: 0.1 % über dem kleinsten bekannten F (früherer Stand oder unabhängige Suche des Prüfers)
  for (const [H, angle, gamma, phi, c, q, qDist, qWidth, known, old, method] of [
    [15, 10, 20, 35, 0, 540, 20, 0.5, 1.2991, 1.3160],
    [7, 12, 18.7, 35.8, 0, 330, 11, 0.2, 1.2951, 1.3117],
    [26, 10, 18, 28, 0, 227, 12.5, 1, 1.2942, 1.3080],
    [27.01, 10.8, 17.5, 25.6, 0, 136, 12.33, 0.53, 2.3296, 2.5116],
    [24.83, 8.4, 18.7, 23.2, 0, 136, 18.82, 1.42, 1.0843, 1.0978, 'sia267'],
    [5, 12, 19, 31.5, 0, 33, 4, 0.2, 2.2103, 2.2347],
    [10, 20, 18, 30, 0, 150, 0.3, 0.5, 0.7886, 0.7974],
    [5, 26.57, 19, 31.5, 0, 33, 0, 0.2, 0.9976, 1.0059],
    [19.97, 30.7, 16.6, 33.6, 0.8, 827, 2.4, 0.1, 1.0958, 1.1390],
    [10.95, 15.1, 17.7, 28.7, 0, 165, 1.3, 0.2, 1.2773, 1.3047],
    [23.48, 15.9, 16.4, 25, 0, 84, 3.47, 1.01, 1.4455, 1.5034],
    [11.95, 20.2, 17.8, 31.5, 0, 195, 1.36, 0.1, 1.4897, 1.6192],
    [8.13, 17.4, 17.9, 38.1, 0, 522, 1.42, 0.08, 1.1654, 1.1912],
    [10, 12, 18, 30, 0, 150, 1, 0.05, 2.4899, 2.6779],
  ]) {
    const z = computeSlope(withFree(slopeModel({ H, q, layers: [layer(0, 80, gamma, phi, c)], slope: { angle, qDist, qWidth, ...(method ? { method } : {}) } })));
    const name = `Last ${qWidth} m breit, ${qDist} m hinter der Kante, H = ${H} m`;
    checks.push(check(z.free.start === 'edge' && z.F <= known * 1.001, `${name}: F = ${f4(z.F)} ≤ ${f4(known * 1.001)} (vorher ${f4(old)})`));
    checks.push(...freeChecks(z.free, z.geometry, name));
  }
  // Dritte Änderungsprüfung 25.12.2026. Hohe Böschung mit einem niedrigen Teil an einer Berme (Zeilen 1 bis 4): Die Starttiefen
  // richteten sich nach H statt nach t_min und begannen zu tief. Sehr schmale Last kurz hinter der Kante (übrige Zeilen): Es fehlte
  // die Startfläche mit einem Knick genau unter der Kante. Fünf Zeilen ab H = 50 m, vierte Änderungsprüfung: oberster Teil 0.15 bis
  // 0.4 m hoch über einer Berme, Last (fast) an der Kante; es fehlte die Startfläche knapp unter dem Fuss dieses Teils durch, F war
  // mit den neuen Starttiefen dort grösser als vorher (0.7615 statt 0.7047). Letzte drei Zeilen, fünfte Änderungsprüfung: Austritt
  // knapp vor dem vorderen Rand der Berme bzw. kurz vor dem Fuss des obersten Teils; das kleinste F liegt dort genau an der
  // Grenze der Zulässigkeit, und feste Breiten trafen sie nicht.
  // Schranke: 0.2 % über dem F der unabhängigen Suche; ok: Urteil bei F_erf 1.3
  for (const [H, angle, gamma, phi, q, qDist, qWidth, berm, known, old, ok] of [
    [80, 18, 19, 38, 30, 0, 0.5, [79, 3], 1.0240, 1.3230, false],
    [60, 15, 19, 35, 10, 1, null, [1, 2], 2.0360, 2.6132, true],
    [51.18, 16.13, 19, 30.6, 24.1, 0.44, 0.03, [49.08, 3.97], 1.7284, 1.9367, true],
    [71.96, 18, 19, 34, 20, 0.2, 0.1, [70, 2], 1.2145, 1.2665, false],
    [6, 16, 19, 32, 100, 0.4, 0.2, null, 1.0065, 1.0308, false],
    [4, 18, 19, 36, 60, 0.3, 0.1, null, 1.2917, 1.3070, false],
    [4, 15, 19, 30, 120, 0.2, 0.05, null, 1.0732, 1.0889, false],
    [8, 18.43, 19, 32, 800, 0.8, 0.05, null, 0.9042, 0.9264, false],
    [5, 18, 19, 34, 100, 0.5, 0.1, null, 1.1884, 1.1984, false],
    [5, 20, 19, 34, 150, 0.3, 0.1, null, 0.9522, 0.9600, false],
    [6, 18, 19, 34, 100, 0.3, 0.1, null, 1.3268, 1.3555, true],
    [3.54, 8.64, 19, 30.1, 6.7, 0.11, 0.18, null, 2.6153, 2.6807, true],
    [50, 26, 19, 35, 20, 0, null, [49.6, 3, 40], 0.7020, 0.7047, false],
    [20, 26, 19, 40, 20, 0, null, [19.6, 3, 40], 0.8419, 0.9203, false],
    [20, 26, 19, 40, 20, 0, null, [19.6, 3, 30], 1.0109, 1.0277, false],
    [20, 26, 19, 38, 20, 0, null, [19.7, 3, 40], 0.8032, 0.8237, false],
    [99, 14, 19, 26, 7, 0.02, 2.2, [98.85, 1.5], 1.2183, 1.4555, false],
    [12, 36, 20, 32, 33, 0, null, [11.8, 1.3, 45], 0.5687, 0.5833, false],
    [7, 36, 19, 38, 25, 0, null, [6.3, 0.25, 43], 0.6971, 0.7013, false],
    [8, 34, 19, 36, 20, 0, null, [7.2, 0.55, 43], 0.6732, 0.6832, false],
  ]) {
    const berms = berm ? [{ z: berm[0], b: berm[1], angle: berm[2] ?? null }] : [];
    const z = computeSlope(withFree(slopeModel({ H, q, layers: [layer(0, 80, gamma, phi, 0)], slope: { angle, qDist, qWidth, berms, Freq: 1.3 } })));
    const name = `${berm ? `Berme auf ${berm[0]} m, ` : ''}Last ${qWidth ? `${qWidth} m breit, ` : ''}${qDist} m hinter der Kante, H = ${H} m`;
    checks.push(check(z.governs === 'free' && z.free.start === 'edge' && z.F <= known * 1.002 && z.verdict.ok === ok, `${name}: F = ${f4(z.F)} ≤ ${f4(known * 1.002)} (vorher ${f4(old)}), ${ok ? 'erfüllt' : 'nicht erfüllt'}`));
    checks.push(...freeChecks(z.free, z.geometry, name));
  }
  // Sechste Änderungsprüfung 26.12.2026: oberster Teil über einer Berme steiler als 45° + φ/2, Boden mit etwas Kohäsion. Die Knicke in
  // der Tiefe t_min sind dort unzulässig; es fehlten die Startflächen, die vom Fuss dieses Teils bis unter den Lastrand gehen.
  // Schranke: 0.2 % über dem kleinsten bekannten F (unabhängige Suche); das Urteil bei F_erf 1.3 war in fünf Zeilen zu günstig
  for (const [H, angle, gamma, phi, c, q, qDist, qWidth, [z0, b0, steep], known, old] of [
    [5.47, 33.7, 20.8, 34.7, 2.7, 16.7, 0.05, 0.3, [4.643, 2.04, 73], 1.1788, 1.3192],
    [3.4, 41.3, 21.8, 36.7, 3, 7.5, 0, null, [2.564, 3.84, 79.5], 1.2765, 1.3248],
    [2.11, 37.8, 20.2, 33.2, 1.7, 17.9, 0.13, 0.06, [1.34, 4, 76.4], 1.1803, 1.3301],
    [4.56, 31.9, 16.2, 39.2, 2, 10.8, 0.12, 4.26, [3.796, 2.99, 77.4], 1.2820, 1.3649],
    [2, 30, 19, 35, 2.7, 10, 0.1, null, [1.25, 1.5, 80], 1.2678, 1.3181],
    [2, 30, 19, 35, 1, 10, 0, null, [1.25, 1.5, 70], 0.9444, 1.0346],
  ]) {
    const z = computeSlope(withFree(slopeModel({ H, q, layers: [layer(0, 80, gamma, phi, c)], slope: { angle, qDist, qWidth, berms: [{ z: z0, b: b0, angle: steep }], Freq: 1.3 } })));
    const name = `Steiler oberster Teil (${steep}°) über einer Berme, c = ${c}, H = ${H} m`;
    checks.push(check(z.governs === 'free' && z.free.start === 'edge' && z.F <= known * 1.002 && !z.verdict.ok, `${name}: F = ${f4(z.F)} ≤ ${f4(known * 1.002)} (vorher ${f4(old)}), nicht erfüllt`));
    checks.push(...freeChecks(z.free, z.geometry, name));
  }
  // weit hinter der Kante wirkt die Last nicht mehr; ohne Last gibt es keine solchen Startflächen
  const far = computeSlope(withFree(sand(8)));
  const none = computeSlope(withFree(slopeModel({ H: 5, layers: [layer(0, 50, 19, 31.5, 0)], slope: { angle: 18.43 } })));
  checks.push(check(far.free && far.free.start !== 'edge' && none.free && !none.free.search.kinds.includes('edge') && rel(far.F, none.F) < 1e-6,
    `Auflast ab 8 m: F = ${f4(far.F)} wie ohne Auflast ${f4(none.F)}; ohne Auflast keine Startfläche „edge“`));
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
  // Sand: massgebend ist seit Frage 9 F∞ (vorher der Kreis), die freie Fläche liegt darüber
  checks.push(check(!cohesive(weak) && !cohesive(computeSlope(withFree(SAND()))) && computeSlope(withFree(SAND())).governs === 'infinite'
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
    // F∞ zählt seit Frage 9 im Urteil mit (vorher min(F_Kreis, F_Spencer))
    && sj0.sums.W > 10 && sandOn.F === Math.min(sandOn.circle.F, sj0.F, Finf) && sandOn.governs === 'infinite',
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
  // eine Fläche mit Zugriss z₀ = 2c/γ und F = 1.295 (unabhängig im Gleichgewicht nachgerechnet); vorher slFreeNone und
  // F_Kreis massgebend. Seit dem 20.12.2026 eine tiefere wie bei β = 30° und 45°, ohne Riss und mit kleinem Zug
  const c60 = computeSlope(withFree(clay(60)));
  checks.push(check(c60.ok && c60.free && c60.governs === 'free' && c60.free.F <= 1.295 && c60.free.F > 0.75 * c60.circle.F && Math.abs(c60.free.theta) < 10
    && !c60.warnings.some((w) => w.code === 'slFreeNone') && c60.warnings.some((w) => w.code === 'slFreeCohesive'),
  `Ton φ = 0, β = 60°: freie Fläche mit θ = ${c60.free && c60.free.theta.toFixed(2)}°, F_Spencer = ${f4(c60.free && c60.free.F)} ≤ 1.295 (Fläche mit Zugriss) < F_Kreis = ${f4(c60.circle.F)}, Hinweis slFreeCohesive`));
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

  // Beispiele mit freier Fläche (Stand 20.12.2026 mit Riss am ungünstigsten Ort, 4 Stellen; vorher 1.5846 | 1.2221,
  // 1.3750 | 1.0606, 1.8769 | 1.4953, 1.2982 | 1.0128, 1.4335 | 1.1342)
  const WANT = {
    'boeschung-lehm': [1.5693, 1.2118], 'boeschung-gws-auflast': [1.3745, 1.0602], 'boeschung-hangwasser': [1.8730, 1.4913],
    'boeschung-berme': [1.2873, 1.0061], 'boeschung-weiche-schicht': [1.4255, 1.1306],
  };
  // Nebenmulden: Mit Schritten nur je Knoten blieb die Suche höher stehen (alt: F vorher). Frei gewählte Werte
  for (const [name, values, best, old] of [
    ['steil, drei bindige Schichten', { H: 4, layers: [layer(0, 2, 18, 25, 20), layer(1, 2, 18, 22, 8), layer(2, 10, 18, 20, 15)], slope: { angle: 50 } }, 1.3162, 1.3932],
    ['Krone bindig, darunter weich, GWS', { H: 6, gws: 3, layers: [layer(0, 4, 20, 20, 20), layer(1, 10, 18, 22, 5)], slope: { angle: 35, water: 'level' } }, 0.8693, 0.9432],
    ['weichere Schicht in der Mitte', { H: 8, layers: [layer(0, 4, 18, 25, 12), layer(1, 4, 19, 22, 5), layer(2, 10, 20, 30, 12)], slope: { angle: 40 } }, 1.0138, 1.0519],
  ]) {
    const z = computeSlope(withFree(slopeModel(values)));
    checks.push(check(z.free && z.governs === 'free' && z.F <= best * 1.005, `Nebenmulde, ${name}: F_Spencer = ${f4(z.free && z.free.F)}, Soll ${f4(best)} (vorher ${f4(old)}), Kreis ${f4(z.circle.F)}`));
    checks.push(...freeChecks(z.free, z.geometry, `Nebenmulde, ${name}`));
  }
  // Prüfrunde 20.12.2026: Nur mit gemeinsamen Bewegungen blieb die Suche hier höher stehen (F vorher > Soll, Urteil gekippt)
  for (const [name, values, best, old] of [
    ['steil, zwei bindige Schichten', { H: 5.5, layers: [layer(0, 2, 18.5, 30, 20), layer(1, 10, 19.5, 32.5, 15)], slope: { angle: 70 } }, 1.2745, 1.3777],
    ['dünne weiche Schicht', { H: 5.5, layers: [layer(0, 4.6, 17.5, 28, 12), layer(1, 0.3, 17, 9, 4), layer(2, 10, 22, 39, 8)], slope: { angle: 57 } }, 0.9871, 1.2154],
  ]) {
    const z = computeSlope(withFree(slopeModel(values)));
    checks.push(check(z.free && z.governs === 'free' && z.F <= best * 1.001, `${name}: F_Spencer = ${f4(z.free && z.free.F)}, Soll ${f4(best)} (zwischenzeitlich ${f4(old)}), Kreis ${f4(z.circle.F)}`));
    checks.push(...freeChecks(z.free, z.geometry, name));
  }
  // Prüfrunde 20.12.2026: Die Suche endet hier genau an der Zuggrenze. Die Schlussrechnung fand keine Lösung, die freie
  // Fläche fiel weg (slFreeNone), und der höhere Kreis galt: F_d = 1.027 „erfüllt“ bzw. F = 1.059 ohne slFBelowOne
  for (const [name, m, limit] of [
    ['H 4, φ 3°, c 18, SIA 267', sia(slopeModel({ H: 4, layers: [layer(0, 15, 19, 3, 18)], slope: { angle: 45 } })), 0.96],
    ['H 6, φ 2°, c 19', slopeModel({ H: 6, layers: [layer(0, 15, 19, 2, 19)], slope: { angle: 45 } }), 0.97],
  ]) {
    const z = computeSlope(withFree(m));
    checks.push(check(z.free && z.governs === 'free' && z.F <= limit && !z.warnings.some((w) => w.code === 'slFreeNone') && z.warnings.some((w) => w.code === (z.design ? 'slFdBelowOne' : 'slFBelowOne')),
      `${name}: freie Fläche F = ${f4(z.free && z.free.F)} ≤ ${limit} massgebend (Kreis ${f4(z.circle.F)}), Hinweis F < 1`));
  }
  // Dasselbe, aber die Schlussrechnung setzte an der gefundenen Fläche einen Riss und gab dafür ein höheres F aus (1.5156)
  const edge = computeSlope(withFree(slopeModel({ H: 3.5, layers: [layer(0, 20, 20, 5, 18)], slope: { angle: 50 } })));
  checks.push(check(edge.free && edge.governs === 'free' && edge.F <= 1.425 && edge.free.tension.ok,
    `H 3.5, β 50°, φ 5°, c 18: F_Spencer = ${f4(edge.free && edge.free.F)} ≤ 1.425 wie in der Suche (Kreis ${f4(edge.circle.F)})`));
  checks.push(...freeChecks(edge.free, edge.geometry, 'Fläche an der Zuggrenze'));
  // Streifenregel: Ohne Kohäsion lief die Fläche als dünner Keil weit vor den Fuss. Jetzt an jedem Knoten tief genug
  const strip = computeSlope(withFree(slopeModel({ H: 6, layers: [layer(0, 20, 20, 32, 0)], slope: { angle: 50 } })));
  const deepEnough = (z) => z.free.nodes.every((p) => groundY(z.geometry.ground, p.x) - p.y >= FREE_SURFACE.strip * Math.min(p.x - z.free.nodes[0].x, z.free.nodes[z.free.nodes.length - 1].x - p.x) - 1e-6);
  checks.push(check(strip.free && deepEnough(strip) && strip.free.F > strip.circle.F,
    `H 6, β 50°, φ 32°, c 0: freie Fläche F = ${f4(strip.free && strip.free.F)} tritt bei x = ${f4(strip.free && strip.free.nodes[0].x)} m aus (vorher Streifen bis weit vor den Fuss), Kreis ${f4(strip.circle.F)}`));
  const gs = strip.geometry;
  const nearGround = [{ x: -12, y: groundY(gs.ground, -12) }, { x: -5, y: -0.1 }, { x: 2, y: groundY(gs.ground, 2) }];
  const whyS = {};
  const whyAny = {};
  analysePolyline(gs, nearGround, { anyWidth: true, why: whyAny });
  checks.push(check(analysePolyline(gs, nearGround, { why: whyS }) === null && whyS.reason === 'input' && whyAny.reason !== 'input',
    'Streifen 0.1 m tief ab 7 m vor dem Fuss: für die Suche unzulässig (Grund „input“), mit anyWidth nicht'));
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
  // Auflast an der Kante: der schmale eigene Kreis (schmaler als b_min) bleibt ungünstiger als die freie Fläche;
  // slOwnCircleLower nennt sie. Deckschicht mit c = 0: Seit Frage 9 (21.12.2026) ist F∞ der Deckschicht massgebend und der
  // eigene Kreis liegt darüber (compare.governs „infinite“, kein Hinweis)
  const softOn = computeSlope(withOwn(withFree(EDGE_LOAD()), EDGE_OWN));
  const sj = softOn.free;
  const softWarn = softOn.warnings.find((w) => w.code === 'slOwnCircleLower');
  checks.push(check(sj && softOn.governs === 'free' && sj.F < softOn.circle.F && softOn.ownCircle.compare.F === sj.F && softOn.ownCircle.compare.lower && softOn.ownCircle.compare.narrow
    && softWarn && softWarn.params.governs === 'free' && softWarn.params.Fmin === sj.F,
  `Auflast an der Kante: F_Spencer = ${f4(sj && sj.F)} < F_Kreis = ${f4(softOn.circle.F)}; der schmale eigene Kreis (F_eigen = ${f4(softOn.ownCircle.F)}) bleibt ungünstiger – slOwnCircleLower mit governs „free“`));
  const softOn0 = computeSlope(withOwn(withFree(SOFT_TOP()), SOFT_TOP_OWN));
  checks.push(check(softOn0.governs === 'infinite' && freeOrInf(softOn0) && softOn0.ownCircle.compare.governs === 'infinite' && softOn0.ownCircle.compare.F === softOn0.F
    && !softOn0.ownCircle.compare.lower && !softOn0.warnings.some((w) => w.code === 'slOwnCircleLower'),
  `weiche Deckschicht (c = 0): F_min = F_∞ = ${f4(softOn0.F)} < F_Spencer = ${f4(softOn0.free && softOn0.free.F)} < F_Kreis = ${f4(softOn0.circle.F)}; eigener Kreis ${f4(softOn0.ownCircle.F)} darüber, kein Hinweis`));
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
  // Grenze 400 ms (Entscheid 21.12.2026, Frage 8): Die getrennte Suche von den ebenen Flächen aus behebt drei Fälle auf der
  // unsicheren Seite und kostet dafür rund 40 % Rechenzeit (Zuschlag 190 … 440 ms); ein zu hohes F wiegt schwerer.
  checks.push(check(extra[1] < 400, `Laufzeit der Suche (zwei Schichten, Wasser, Auflast): +${extra[1].toFixed(0)} ms < 400 ms`));
  return { title: 'Böschung: freie Gleitfläche nach Spencer', checks };
}

// ---------- Dünne schwache Deckschicht und Kreise am Fuss (Prüfrunde 19.12.2026) ----------
// Das grobe Raster trifft die schmale Mulde solcher Kreise nicht. Sollwerte: Suche mit dreifach feinem Raster und eigener
// Bishop des Prüfers; das Ergebnis darf höchstens 1 % darüber liegen. alt: was die Suche vorher gab. Fünfter Wert (N1/N3,
// 21.12.2026): Soll mit schmalen Kreisen in der dünnen Deckschicht, dichte Zufallssuche mit 200 Lamellen; die Suche ab b_min allein
// muss weiter das alte Soll finden.
const MISSED = [
  ['zwei Bermen, 1 m Deckschicht', { H: 9, layers: [layer(0, 1, 19, 28, 1), layer(1, 30, 20, 30, 25)], slope: { angle: 35, berms: [{ z: 3, b: 2, angle: null }, { z: 6, b: 3, angle: 65 }] } }, 1.1296, 2.4633, 0.8058],
  ['eine Berme, kohäsionslose Deckschicht, Auflast', { H: 9.5, q: 20, layers: [layer(0, 1, 21, 29, 0), layer(1, 3.5, 20, 38, 27), layer(2, 30, 20, 24, 29)], slope: { angle: 24, berms: [{ z: 5, b: 1.5, angle: null }] } }, 1.0944, 2.5852, 0.7856],
  ['Kreis um den Fuss, Mittelpunkt unter H/2', { H: 3, q: 15, layers: [layer(0, 1, 19, 37, 15), layer(1, 1.5, 20, 30, 6), layer(2, 30, 21, 38, 0)], slope: { angle: 30, berms: [{ z: 1.5, b: 2.5, angle: 25 }] } }, 1.5131, 2.2168],
  ['Kreis um den Fuss des oberen Teils', { H: 5.5, q: 10, layers: [layer(0, 1.5, 20, 28, 20), layer(1, 30, 18, 37, 0)], slope: { angle: 30, berms: [{ z: 3, b: 3, angle: 50 }] } }, 0.9656, 1.3057],
  ['ohne Berme, Grundwasser', { H: 9, q: 20, gws: 7, layers: [layer(0, 1, 19, 24, 2), layer(1, 30, 19, 38, 0)], slope: { angle: 40 } }, 0.3619, 0.4504],
  // dünne weiche Zwischenschicht (20.12.2026): Der Kreis tritt in ihr aus; auch ein dreimal so feines Raster fand ihn nicht.
  // Soll: eigene Bishop-Rechnung mit 1500 Lamellen und örtlicher Nachsuche, beim letzten Fall (Auflast) dichte Suche
  ['weiche Zwischenschicht 0.8 m, zwei Bermen', { H: 10.5, layers: [layer(0, 3, 21, 33, 18), layer(1, 0.8, 18, 14, 0), layer(2, 30, 20, 36, 8)], slope: { angle: 36, berms: [{ z: 3.2, b: 3, angle: null }, { z: 5.8, b: 1.2, angle: 42 }] } }, 0.7147, 1.2342],
  ['weiche Zwischenschicht 0.6 m am Fuss', { H: 11.5, layers: [layer(0, 9.5, 21, 29, 8), layer(1, 0.6, 18, 14, 0), layer(2, 30, 19, 36, 10)], slope: { angle: 25, berms: [{ z: 2.8, b: 1.5, angle: 35 }] } }, 0.8743, 1.1264],
  ['weiche Zwischenschicht 0.6 m, Kreis kleiner als 1 m', { H: 8, layers: [layer(0, 4.6, 20, 34, 16), layer(1, 0.6, 18, 12, 0), layer(2, 30, 21, 32, 8)], slope: { angle: 35, berms: [{ z: 2.2, b: 2.5, angle: 40 }, { z: 5.2, b: 1.8, angle: 38 }] } }, 0.7763, 1.2904],
  ['weiche Zwischenschicht 0.4 m, drei Bermen, Streifenlast', { H: 4.2, q: 10, layers: [layer(0, 3.3, 20, 32, 8), layer(1, 0.4, 18, 10, 2.5), layer(2, 20, 21, 34, 20)], slope: { angle: 34, qWidth: 2, Freq: 1.5, berms: [{ z: 1.8, b: 0.6, angle: null }, { z: 2.2, b: 3.7, angle: 33 }, { z: 3.2, b: 1.3, angle: 60 }] } }, 1.7437, 2.0147],
  // steile Böschung, weiche Schicht am Fuss (20.12.2026): Der Kreis tritt vor dem Fuss aus, geht unter ihm durch und oben fast
  // lotrecht hinein. Soll: eigene Suche mit zufälligen Startkreisen
  ['steil, weiche Schicht 2 m am Fuss', { H: 7, layers: [layer(0, 5.4, 20, 34, 20), layer(1, 2, 18, 12, 0), layer(2, 30, 20, 33, 8)], slope: { angle: 54 } }, 0.5210, 0.6826],
  // bester Kreis am Rand des Suchbereichs (20.12.2026): Ein Kreis Zentimeter daneben verhinderte die Erweiterung. Soll: Suche im
  // erweiterten Bereich, Kreis mit eigener Bishop-Rechnung bestätigt
  ['steil, zwei Bermen, Kreis am Rand des Suchbereichs', { H: 3.4, layers: [layer(0, 0.34, 18.6, 22.3, 0), layer(1, 0.69, 18.9, 0, 34.6), layer(2, 1.2, 18.6, 24.9, 24.3)], slope: { angle: 77.5, berms: [{ z: 0.33, b: 2, angle: 22.3 }, { z: 1.12, b: 0.4, angle: null }] } }, 1.2337, 1.3064],
  ['Berme, weiche Schichten, Auflast, Kreis am Rand', { H: 2.4, q: 56, gws: 2.54, layers: [layer(0, 1.64, 19.3, 0, 16.6), layer(1, 1.78, 10, 20.5, 11.8), layer(2, 0.97, 10, 18.1, 0), layer(3, 2.14, 10, 22.4, 22.5), layer(4, 0.71, 19.2, 0, 29.6)], slope: { angle: 27.9, qDist: 4.4, berms: [{ z: 1.38, b: 3.7, angle: null }] } }, 1.2906, 1.3097],
  ['steil, Kreis nur in der kohäsionslosen Deckschicht, am Rand', { H: 3.6, layers: [layer(0, 3.06, 21.5, 64.7, 0), layer(1, 0.87, 17.5, 43, 13.9), layer(2, 10, 17.3, 74, 23.1)], slope: { angle: 68.4 } }, 1.2424, 1.3162],
  // die ungünstigste Mulde steht im Raster erst weiter hinten (20.12.2026)
  ['steil, drei Bermen, Hangwasser, Auflast', { H: 12, q: 45, gws: 1, layers: [layer(0, 4.5, 18.5, 20, 14), layer(1, 11.5, 19.5, 37, 34)], slope: { angle: 71, water: 'parallel', qDist: 1.5, qWidth: 17, berms: [{ z: 3, b: 3, angle: null }, { z: 5.5, b: 4, angle: null }, { z: 10, b: 3, angle: null }] } }, 1.1944, 1.2656],
  // ein anderer Kreis am Rand des Suchbereichs wird erst mit der Erweiterung ungünstiger als der beste (20.12.2026)
  ['vier Schichten, drei Bermen, tiefer Kreis', { H: 10, q: 60, layers: [layer(0, 6.5, 21, 3, 55), layer(1, 9, 19, 28, 18), layer(2, 9.5, 22, 34, 5), layer(3, 10, 17, 2, 28)], slope: { angle: 42, berms: [{ z: 3, b: 4.5, angle: null }, { z: 7, b: 4, angle: null }, { z: 8, b: 3, angle: null }] } }, 1.7670, 1.9548],
  // rein reibend und steil: F sinkt auch bei Faktor 2 bis 4 noch
  ['rein reibend, steil, zwei Schichten', { H: 4.5, layers: [layer(0, 2, 19, 23, 0), layer(1, 30, 21, 36, 0)], slope: { angle: 63 } }, 0.2998, 0.3500],
  ['steil, eine Berme, weiche Schicht am Fuss', { H: 8.5, layers: [layer(0, 6.2, 20, 31, 16), layer(1, 4.5, 18, 16, 0), layer(2, 30, 21, 35, 10)], slope: { angle: 52, berms: [{ z: 4.5, b: 2.5, angle: null }] } }, 0.3388, 0.5410],
];
function missedGroup() {
  const checks = [];
  for (const [name, values, wide, old, thin] of MISSED) {
    const s = computeSlope(slopeModel(values));
    const best = thin ?? wide;
    const width = s.circle && s.circle.search.thin ? s.circle.search.thin.minWidth : s.geometry.minWidth;
    if (thin) {
      const alone = searchCircle(s.geometry);
      checks.push(check(alone.F <= wide * 1.01 && alone.F > s.F && s.circle.search.thin && s.circle.search.thin.from === 1 && s.circle.search.thin.to === 1,
        `${name}: Suche ab b_min allein F = ${f4(alone.F)}, Soll ${f4(wide)}; schmaler Kreis in Schicht 1 darunter`));
    }
    // 2e−5: Bei F um 0.3 ändert sich F je Iterationsschritt kaum noch, der Rest der Gleichung ist rund fünfmal kleiner
    checks.push(check(s.ok && s.F <= best * 1.01 && rel(s.circle.F, bishopByHand(s.circle.slices)) < 2e-5 && s.circle.entry.x - s.circle.exit.x >= width - 1e-9,
      `${name}: F = ${f4(s.F)}, Soll ${f4(best)} (früher ${f4(old)}), Breite ≥ ${f4(width)} m`));
  }
  // Der Kreis berührt eine Schichtgrenze und tritt lotrecht ein: waagrechtes Verschieben findet den Rest (vorher 0.25 % höher)
  const edgeSlide = computeSlope(slopeModel({ H: 2.4, gws: 2.58, layers: [layer(0, 1.61, 19.1, 30, 22), layer(1, 0.44, 18.8, 18.6, 3), layer(2, 10, 19.8, 30.3, 15)], slope: { angle: 52.2 } }));
  checks.push(check(edgeSlide.F <= 2.2394, `Kreis auf zwei Grenzen zugleich: F = ${f4(edgeSlide.F)}, Soll 2.2393 (vorher 2.2450)`));
  // Hinweis zum Rand des Suchbereichs bleibt, wenn der beste Kreis trotz Erweiterung am Rand liegt
  const rimmed = computeSlope(slopeModel({ H: 3.6, layers: [layer(0, 3.06, 21.5, 64.7, 0), layer(1, 0.87, 17.5, 43, 13.9), layer(2, 10, 17.3, 74, 23.1)], slope: { angle: 68.4 } }));
  checks.push(check(near(rimmed.geometry.boxScale, SEARCH_EXTEND.scale) && rimmed.circle.search.edge === 'side' && rimmed.warnings.some((w) => w.code === 'slSearchEdge'), `Kreis am Rand trotz Erweiterung: ${rimmed.circle.search.rounds} Runden, Hinweis steht`));
  // Kohäsionslose Deckschicht über bindigem Boden: Der Bereich wächst, bis der Kreis nicht mehr am Rand liegt; kein Hinweis nötig
  const cover = computeSlope(slopeModel({ H: 6, layers: [layer(0, 0.7, 18, 21, 0), layer(1, 10, 20, 37, 12)], slope: { angle: 34 } }));
  checks.push(check(cover.F <= 1.6801 && cover.circle.search.edge === null && cover.geometry.boxScale < SEARCH_EXTEND.scale && !cover.warnings.some((w) => w.code === 'slSearchEdge'),
    `Deckschicht ohne Kohäsion: F = ${f4(cover.F)} (mit Faktor 2 noch 1.6964), Faktor ${cover.geometry.boxScale}, kein Hinweis`));
  // Eigener Kreis, der alle Regeln erfüllt und ungünstiger ist: Die Suche verfeinert auch von ihm aus, F_min liegt nie darüber
  const hard = slopeModel({ H: 5.5, layers: [layer(0, 3.7, 20, 29, 14), layer(1, 0.4, 18, 12, 0), layer(2, 30, 20, 32, 10)], slope: { angle: 39, berms: [{ z: 2.3, b: 1.1, angle: null }] } });
  const without = computeSlope(hard);
  const oc = { x: -5.689, y: 2.3, R: 0.9 };
  const own = computeSlope(withOwn(hard, oc));
  // Die 0.4 m dicke Schicht ohne Kohäsion tritt in der Böschungsfläche aus: Seit Frage 9 (21.12.2026) ist F∞ = 0.26
  // massgebend; geprüft wird darum F_Kreis (vorher F_min = F_Kreis)
  checks.push(check(without.circle.F > own.ownCircle.F + OWN_CIRCLE.lower && own.circle.search.own === true && own.circle.F <= own.ownCircle.F + 1e-9 && !own.ownCircle.compare.lower
    && own.governs === 'infinite' && own.F === own.infinite.governing.F && without.F === own.F
    && !own.warnings.some((w) => w.code === 'slOwnCircleLower'), `eigener Kreis innerhalb der Regeln: F_Kreis ${f4(without.circle.F)} → ${f4(own.circle.F)} ≤ F_eigen = ${f4(own.ownCircle.F)}, kein Widerspruch mehr (F_min = F_∞ = ${f4(own.F)})`));
  return { title: 'Böschung: schmale Mulden der Kreissuche', checks };
}

// ---------- F∞ im Urteil und „knapp erfüllt“ (Entscheide vom 21.12.2026: Frage 9, Vorschlag 5) ----------
// Für jede Schicht ohne Kohäsion, die in der Böschungsfläche austritt, zählt F∞ zum Urteil; massgebend ist das kleinste F
// aus Kreis (freier Fläche) und diesen F∞. Alle Zahlen frei gewählt, F∞ von Hand mit tan φ / tan β.
function infiniteVerdictGroup() {
  const checks = [];
  const codes = (sl) => sl.warnings.map((w) => w.code);
  const warnF = (sl, code) => (sl.warnings.find((w) => w.code === code) || { params: {} }).params.F;
  // 1.5 m Kies (c = 0) über Lehm: F∞ = tan 34° / tan 40° der Kiesschicht ist massgebend; der Lehm hat ein kleineres F∞,
  // das als Überschlag ohne Kohäsion nicht zählt
  const gravel = () => slopeModel({ H: 8, layers: [layer(0, 1.5, 19, 34, 0), layer(1, 20, 20, 28, 30)], slope: { angle: 40 } });
  const g = computeSlope(gravel());
  const gi = g.infinite;
  const Fg = tan(34) / tan(40);
  checks.push(check(gi.rows.length === 2 && gi.rows[0].counts === true && gi.rows[1].counts === false && gi.rows[1].F < gi.rows[0].F
    && gi.governing.nr === 1 && gi.governing.counts === true && near(gi.governing.F, Fg, 1e-12),
  `Kies über Lehm: Zeilen zählen nur ohne Kohäsion (Schicht 1 ja, Schicht 2 nein); massgebende Zeile Schicht 1, F∞ = tan 34° / tan 40° = ${f4(gi.governing.F)}`));
  checks.push(check(g.ok && g.governs === 'infinite' && g.F === gi.governing.F && g.F < g.circle.F && g.verdict.F === g.F && g.verdict.ok === false
    && !('close' in g.verdict) && codes(g).includes('slFBelowOne') && codes(g).includes('slFBelowReq') && warnF(g, 'slFBelowReq') === g.F && warnF(g, 'slFBelowOne') === g.F
    && codes(g).includes('slShallowC0') && codes(g).includes('slInfiniteNoCohesion'),
  `Kies über Lehm: F_min = F∞ = ${f4(g.F)} < F_Kreis = ${f4(g.circle.F)}, governs „infinite“, nicht erfüllt; slFBelowOne/slFBelowReq mit F∞`));
  // SIA 267: F∞,d = tan φ_d / tan β mit tan φ_d = tan φ / 1.2
  const gd = computeSlope(sia(gravel()));
  checks.push(check(gd.governs === 'infinite' && near(gd.F, Fg / 1.2, 1e-12) && gd.verdict.Freq === 1 && !gd.verdict.ok && codes(gd).includes('slFdBelowOne') && warnF(gd, 'slFdBelowOne') === gd.F,
    `Kies über Lehm, SIA 267: F_d = F∞,d = ${f4(gd.F)} = F∞ / 1.2, slFdBelowOne`));
  // F∞ der Schicht ohne Kohäsion zählt, auch wenn das Urteil erfüllt ist (Sand oben, F∞ 1.45 knapp unter dem Kreis)
  const top = computeSlope(slopeModel({ H: 6, layers: [layer(0, 1, 18.5, 36, 0), layer(1, 20, 19.5, 20, 8)], slope: { angle: 26.57 } }));
  checks.push(check(top.governs === 'infinite' && near(top.F, tan(36) / tan(26.57), 1e-12) && top.F < top.circle.F && top.verdict.ok && !codes(top).includes('slFBelowReq'),
    `Sand über Ton, 1 : 2: F_min = F∞ = ${f4(top.F)} < F_Kreis = ${f4(top.circle.F)}, erfüllt`));
  // Kreis kleiner als F∞ (waagrechter GWS im Sand): der Kreis bleibt massgebend, die Zeile zählt trotzdem
  const lvl = computeSlope(slopeModel({ H: 6, gws: 4, layers: [layer(0, 10, 19, 33, 0)], slope: { angle: 25 } }));
  checks.push(check(lvl.governs === 'circle' && lvl.F === lvl.circle.F && lvl.infinite.governing.counts && lvl.infinite.governing.F > lvl.F,
    `Sand mit GWS: F_Kreis = ${f4(lvl.F)} < F∞ = ${f4(lvl.infinite.governing.F)} – der Kreis bleibt massgebend`));
  // nur Schichten mit Kohäsion: F∞ bleibt Überschlag und zählt nicht, auch wenn er viel kleiner ist
  const coh = computeSlope(TYPICAL());
  checks.push(check(coh.governs === 'circle' && coh.F === coh.circle.F && coh.infinite.governing.counts === false && coh.infinite.governing.F < coh.F
    && coh.infinite.rows.every((r) => r.counts === false),
  `nur Schichten mit Kohäsion: F∞ = ${f4(coh.infinite.governing.F)} zählt nicht, F_min = F_Kreis = ${f4(coh.F)}`));
  // Ton (φ 5°, c 20) über Sand: Die kleinste zählende Zeile ist massgebend, nicht die kleinste überhaupt
  const ts = computeSlope(slopeModel({ H: 5, layers: [layer(0, 2, 18, 5, 20), layer(1, 20, 19, 30, 0)], slope: { angle: 30 } }));
  checks.push(check(ts.infinite.governing.nr === 2 && ts.infinite.rows[0].F < ts.infinite.governing.F && near(ts.F, 1, 1e-12) && ts.governs === 'infinite',
    `Ton über Sand: massgebend Schicht 2 (F∞ = tan 30° / tan 30° = ${f4(ts.F)}), nicht Schicht 1 mit Kohäsion (${f4(ts.infinite.rows[0].F)})`));
  // zwei Schichten ohne Kohäsion mit gleichem F∞: die obere ist massgebend
  const two = computeSlope(slopeModel({ H: 5, layers: [layer(0, 2, 18, 31, 0), layer(1, 20, 20, 31, 0)], slope: { angle: 30 } }));
  checks.push(check(two.infinite.rows.every((r) => r.counts) && two.infinite.governing.nr === 1 && two.governs === 'infinite' && near(two.F, tan(31) / tan(30), 1e-12),
    `zwei Sandschichten, gleiches F∞ = ${f4(two.F)}: Schicht 1 massgebend`));
  // Hangwasser: zählt mit dem Wert, den der Überschlag ohnehin rechnet (oberste Schicht mit m: F_m)
  const hang = computeSlope(slopeModel({ H: 5, gws: 1, layers: [layer(0, 2, 19.5, 33, 0), layer(1, 20, 20.5, 24, 15)], slope: { angle: 22, water: 'parallel' } }));
  const hr = hang.infinite.rows[0];
  checks.push(check(hr.case === 'm' && hr.counts && hang.governs === 'infinite' && hang.F === hr.Fm && near(hr.Fm, (1 - hr.m * GAMMA_W / 19.5) * tan(33) / tan(22), 1e-9),
    `Hangwasser: F_min = F_m = (1 − m·γ_w/γ)·tan φ / tan β = ${f4(hang.F)} (m = ${f4(hr.m)})`));
  // eigener Kreis bei massgebendem F∞: Vergleich mit F∞ (compare.governs „infinite“), Hinweis mit der Schicht
  const ownG = computeSlope(withOwn(gravel(), { x: g.circle.center.x, y: g.circle.center.y, R: g.circle.R }));
  checks.push(check(ownG.ownCircle.compare.governs === 'infinite' && ownG.ownCircle.compare.F === ownG.F && !ownG.ownCircle.compare.lower && ownG.F === g.F,
    `eigener Kreis (= gesuchter Kreis): Vergleich mit F∞ = ${f4(ownG.F)} (compare.governs „infinite“), nicht ungünstiger`));
  // freie Fläche bei massgebendem F∞: governs „infinite“, F_Spencer bleibt im Ergebnis
  const gf = computeSlope(withFree(gravel()));
  checks.push(check(gf.governs === 'infinite' && gf.F === g.F && (gf.free === null || gf.free.F > gf.F) && gf.verdict.close === false,
    `Kies über Lehm mit freier Fläche: F_min = F∞ = ${f4(gf.F)}, F_Spencer = ${f4(gf.free && gf.free.F)}, close = false`));
  // „knapp erfüllt“ (Vorschlag 5): weiche Schicht, freie Fläche massgebend mit F = 1.286
  const weakReq = (Freq) => computeSlope(withFree({ ...WEAK_LAYER(), slope: { ...WEAK_LAYER().slope, Freq } }));
  const w128 = weakReq(1.28);
  const w125 = weakReq(1.25);
  const w13 = weakReq(1.3);
  const wOff = computeSlope({ ...WEAK_LAYER(), slope: { ...WEAK_LAYER().slope, Freq: 1.28 } });
  checks.push(check(w128.governs === 'free' && w128.verdict.ok && w128.verdict.close === true && w128.F < FREE_CLOSE * 1.28
    && w125.verdict.ok && w125.verdict.close === false && w125.F >= FREE_CLOSE * 1.25 && !w13.verdict.ok && w13.verdict.close === false
    && !('close' in wOff.verdict) && !w128.warnings.some((w) => w.code === 'slFreeClose'),
  `knapp erfüllt: F_Spencer = ${f4(w128.F)}: F_erf 1.28 → close, 1.25 → nicht (F ≥ 1.02·F_erf), 1.30 → nicht erfüllt; ohne Umschalter kein Feld close, keine Warnung`));
  checks.push(check(FREE_CLOSE === 1.02, `FREE_CLOSE = ${FREE_CLOSE}`));
  // Meldungen DE/EN
  setLanguage('de', { store: false });
  const close = message({ code: 'slFreeClose', params: {} });
  const none = message({ code: 'slFreeNone', params: { layer: 2 } });
  const lower = message({ code: 'slOwnCircleLower', params: { F: 0.7123, Fmin: 0.7345, minWidth: 4, design: false, narrow: true, governs: 'infinite', layer: 1 } }, { decimals: 2 });
  const shallow = message({ code: 'slShallowC0', params: { minWidth: 3 } });
  const shallowP = message({ code: 'slShallowC0', params: { minWidth: 3, parallel: true } });
  setLanguage('en', { store: false });
  const closeEn = message({ code: 'slFreeClose', params: {} });
  const noneEn = message({ code: 'slFreeNone', params: { layer: 2 } });
  const lowerEn = message({ code: 'slOwnCircleLower', params: { F: 0.7123, Fmin: 0.7345, minWidth: 4, design: false, narrow: true, governs: 'infinite', layer: 1 } }, { decimals: 2 });
  const shallowEn = message({ code: 'slShallowC0', params: { minWidth: 3 } });
  setLanguage('de', { store: false });
  checks.push(check(close === 'Knapp erfüllt – die Suche ist auf rund 1 % genau.' && closeEn === 'Only just satisfied – the search is accurate to about 1 %.'
    && none.endsWith('Massgebend ist die unendlich lange Böschung (Schicht 2).') && noneEn.endsWith('The infinite slope (layer 2) governs.')
    && lower.includes('F_eigen = 0.71 < F_min = 0.73 der unendlich langen Böschung (Schicht 1).') && lower.endsWith('Das Urteil bleibt bei der unendlich langen Böschung.')
    && lowerEn.includes('of the infinite slope (layer 1).') && lowerEn.endsWith('The verdict stays with the infinite slope.')
    && shallow.endsWith('F∞ dieser Schichten zählt darum im Urteil mit.') && shallowP.endsWith('F∞ dieser Schichten zählt im Urteil mit.') && shallowEn.endsWith('F∞ of these layers therefore counts in the verdict.'),
  `Meldungen: slFreeClose („${close}“), slFreeNone mit Schicht, slOwnCircleLower bei F∞, slShallowC0 mit dem Satz zum Urteil – DE und EN`));
  return { title: 'Böschung: F∞ im Urteil (Schichten ohne Kohäsion) und „knapp erfüllt“', checks };
}

// ---------- Schmale Kreise in dünnen Schichten (N1/N3 der Prüfrunde 26-12, Entscheid vom 21.12.2026: „nur zeigen, Kreise“) ----------
// F∞ mit Kohäsion ist nur ein Überschlag; für das Urteil sucht die App Kreise, die ganz in einer dünnen Schicht bleiben, ab der
// halben Höhe, mit der die Schicht in der Böschungsfläche ansteht (sonst ab b_min). Vorher sprang F zwischen c = 0 und c = 0.2
// von 0.58 auf 1.86.
function thinLayersGroup() {
  const checks = [];
  const COVER = (c, h = 0.7, x = {}) => slopeModel({ H: 6, layers: [layer(0, h, 20, 21, c), layer(1, 10, 20, 28, 20)], slope: { angle: 33.69 }, ...x });
  const F = (m) => computeSlope(m).F;
  const inZone = (sl) => {
    const c = sl.circle;
    const t = c.search.thin;
    const bottom = sl.geometry.layers.find((l) => l.nr === t.to).yBottom;
    const low = c.center.x > c.exit.x && c.center.x < c.entry.x ? c.center.y - c.R : c.exit.y;
    return low >= bottom - 1e-6 && c.entry.x - c.exit.x >= t.minWidth - 1e-9 && rel(c.F, bishopByHand(c.slices)) < 2e-5 && c.slices.every((s) => s.nr >= t.from && s.nr <= t.to);
  };
  // Deckschicht 0.7 m, φ 21°: F steigt mit c stetig von F∞ an (Werte: Rechnung vom 21.12.2026, dichte Zufallssuche bestätigt)
  const cs = [0, 0.001, 0.01, 0.05, 0.2, 0.5, 1, 2];
  const sls = cs.map((c) => computeSlope(COVER(c)));
  const Fs = sls.map((s) => s.F);
  checks.push(check(near(Fs[0], tan(21) / tan(33.69), 1e-12) && sls[0].governs === 'infinite' && Fs[1] < Fs[0] * 1.03 && Fs.every((v, i) => i === 0 || v > Fs[i - 1])
    && near(Fs[4], 0.829, 2e-3) && near(Fs[6], 1.364, 4e-3),
  `Deckschicht 0.7 m: F bei c = ${cs.join(' / ')} kN/m²: ${Fs.map((v) => v.toFixed(3)).join(' / ')} – ohne Sprung bei c = 0 (vorher 0.576 → rund 1.7)`));
  checks.push(check(sls.slice(1).every((s) => s.governs === 'circle' && s.circle.search.thin && s.circle.search.thin.from === 1 && s.circle.search.thin.to === 1 && near(s.circle.search.thin.minWidth, 0.35, 1e-9) && inZone(s)),
    'Kreis ganz in Schicht 1, mindestens 0.35 m breit, F mit Bishop von Hand'));
  // bei c = 0 (trocken) bleibt der grosse Kreis stehen: Ein schmaler läge nur als Splitter an der Oberfläche bei F∞
  checks.push(check(!sls[0].circle.search.thin && sls[0].circle.search.thinTested >= 0 && sls[0].circle.entry.x - sls[0].circle.exit.x >= 3 - 1e-9 && sls[0].circle.F > Fs[0], 'c = 0, trocken: F∞ massgebend, Kreis ab b_min gezeigt'));
  // mit genug Kohäsion ist wieder der grosse Kreis massgebend, derselbe wie von der Suche ab b_min allein
  const stiff = computeSlope(COVER(5));
  checks.push(check(!stiff.circle.search.thin && stiff.F === searchCircle(stiff.geometry).F, `c = 5: Kreis ab b_min, F = ${f4(stiff.F)}`));
  // N3: 0.5 m Sand an der Krone, c = 0.01 (vorher 2.37)
  const crest = computeSlope(slopeModel({ H: 6, layers: [layer(0, 0.5, 19, 34, 0.01), layer(1, 10, 20, 28, 20)], slope: { angle: 33.69 } }));
  checks.push(check(crest.circle.search.thin && inZone(crest) && near(crest.F, 1.065, 3e-3) && crest.verdict.ok === false, `0.5 m Sand an der Krone, c = 0.01: F = ${f4(crest.F)}, Soll 1.065 (vorher 2.373)`));
  // gleicher Boden in zwei Schichten: dasselbe F und derselbe F∞, auch mit Auflast an der Kante
  for (const q of [0, 10]) {
    const whole = computeSlope(COVER(0.5, 0.7, { q }));
    const cut = computeSlope(slopeModel({ H: 6, q, layers: [layer(0, 0.3, 20, 21, 0.5), layer(1, 0.4, 20, 21, 0.5), layer(2, 10, 20, 28, 20)], slope: { angle: 33.69 } }));
    checks.push(check(rel(cut.F, whole.F) < 2e-3 && rel(cut.infinite.governing.F, whole.infinite.governing.F) < 1e-9 && cut.circle.search.thin.from === 1 && cut.circle.search.thin.to === 2,
      `q = ${q}: Deckschicht geteilt 0.3 + 0.4 m: F = ${f4(cut.F)} wie ungeteilt ${f4(whole.F)}, F∞ gleich, Kreis in den Schichten 1 bis 2`));
  }
  // Die Mindestbreite gilt nur im Böschungsteil, aus dem sie kommt (Fehler bis 30.12.2026): Schicht 2 steht unter der Berme nur 0.5 m an
  // (0.25 m breit), die Suche dieser Zone lief aber bis an die Krone und liess dort 0.25 statt 0.6 m gelten: F = 0.554 bei 1 : 1.5,
  // weniger als mit dem steileren 1 : 1.45. Endet Schicht 2 auf der Berme, ist derselbe Bruch an der Krone gleich ungünstig
  const crown = (n, h2) => computeSlope(slopeModel({
    H: 6, q: 8, layers: [layer(0, 1.2, 18.5, 31, 0), layer(1, h2, 20, 36, 0), layer(2, 6, 20.5, 38, 4)],
    slope: { angle: 14.036, berms: [{ z: 3, b: 2, angle: Math.round((Math.atan(1 / n) / DEG) * 1000) / 1000 }], method: 'sia267' },
  }));
  const [k1, k2, k3, kEnd] = [crown(1.45, 2.3), crown(1.5, 2.3), crown(1.55, 2.3), crown(1.5, 1.8)];
  checks.push(check([k1, k2, k3].every((s) => s.circle.search.thin && near(s.circle.search.thin.minWidth, 0.6, 1e-9) && inZone(s) && s.circle.exit.y > 3) && k1.F < k2.F && k2.F < k3.F && near(k2.F, 0.651, 2e-3) && rel(k2.F, kEnd.F) < 1e-3,
    `Bruch an der Krone über einer Berme: oben 1 : 1.45 / 1.5 / 1.55 → F = ${[k1, k2, k3].map((s) => f4(s.F)).join(' / ')} (vorher 0.554 bei 1 : 1.5), gleich mit Schicht 2 bis auf die Berme ${f4(kEnd.F)}`));
  // Auflast mit Abstand (berichtigt am 30.12.2026): Der Kreis von der Kante bis unter die Last wird bei jedem Abstand gefunden, F steigt
  // mit ihm ohne Sprung. Vorher fehlte der Startkreis, sobald der Abstand die Mindestbreite 0.45 m überschritt (0.8 m: 1.43 statt 1.11).
  // Soll: eigene Rechnung ohne App-Code (Rastersuche mit Bishop, Austritt in der Böschung oder an der Kante)
  const SETBACK = { 0.3: 0.8432, 0.42: 0.8945, 0.6: 1.0018, 0.8: 1.1095, 1: 1.2088, 1.2: 1.3020, 2: 1.6375 };
  for (const berms of [[], [{ z: 3, b: 1.5, angle: null }]]) {
    const dists = Object.keys(SETBACK).map(Number).sort((a, b) => a - b).filter((d) => !berms.length || d <= 1);
    const setback = dists.map((qDist) => computeSlope(slopeModel({ H: 7, q: 35, layers: [layer(0, 0.9, 19, 32, 0), layer(1, 10, 18.5, 35, 0)], slope: { angle: 16, berms, qDist, method: 'sia267' } })));
    checks.push(check(setback.every((s, i) => s.governs === 'circle' && s.circle.search.thin && near(s.circle.search.thin.minWidth, 0.45, 1e-9) && inZone(s) && s.circle.entry.x > s.geometry.load.x1 && s.circle.exit.x < 1e-3 && rel(s.F, SETBACK[dists[i]]) < 1e-3),
      `Auflast mit Abstand ${dists.join(' / ')} m${berms.length ? ', mit Berme' : ''}: F = ${setback.map((s) => f4(s.F)).join(' / ')} (eigene Rechnung ${dists.map((d) => f4(SETBACK[d])).join(' / ')})`));
  }
  // Ganz auf der Krone zählt auch ein Kreis ab b_min nicht (Gegenprüfung vom 30.12.2026): Das Raster traf ihn nur bei einzelnen
  // Abständen, F sprang dort um 9 % nach unten. Der eigene Kreis darf dort liegen, der Hinweis nennt den Grund. Soll wie oben
  const crownModel = (qDist, extra = {}) => slopeModel({ H: 5.5, q: 40, layers: [layer(0, 1.2, 17.5, 34.5, 1), layer(1, 1.5, 21, 32, 7), layer(2, 20, 18, 32.5, 3)],
    slope: { angle: 30, berms: [{ z: 4.2, b: 2.25, angle: null }], qDist, method: 'sia267', ...extra } });
  const CROWN = { 1.2: 1.3704, 1.3: 1.3819, 1.7: 1.3819 };
  const back = Object.keys(CROWN).map((d) => computeSlope(crownModel(Number(d))));
  checks.push(check(back.every((s, i) => rel(s.F, Object.values(CROWN)[i]) < 1e-3 && s.circle.exit.x < 1e-6),
    `Auflast ${Object.keys(CROWN).join(' / ')} m hinter der Kante: F = ${back.map((s) => f4(s.F)).join(' / ')} (eigene Rechnung ${Object.values(CROWN).join(' / ')}), kein Kreis ganz auf der Krone`));
  const own = { on: true, x: 1.05, y: 5.82, R: 0.6 };
  const onCrown = computeSlope(crownModel(1.3, { ownCircle: own }));
  const oc = onCrown.ownCircle;
  const note = onCrown.warnings.find((w) => w.code === 'slOwnCircleLower');
  checks.push(check(oc && oc.valid && oc.exit.x > 0.1 && oc.compare.crown && oc.compare.lower && onCrown.F === back[1].F && note && note.params.crown === true
    && analyseCircle(onCrown.geometry, own.x, own.y, own.R) === null && !back[1].warnings.some((w) => w.code === 'slOwnCircleLower'),
  `eigener Kreis ganz auf der Krone: F_eigen = ${f4(oc && oc.F)} mit Grund „crown“, Urteil unverändert`));
  // Last weit hinter der Kante über weicher Schicht: Der flache Kreis von der Schichtgrenze bzw. vom Fuss bis unter die Last hat den Mittelpunkt
  // über dem Suchbereich (setbackSearch; vorher 0.954 und 1.446). Und mit zwei Mulden am Rand der Suche verdrängte die eine die andere (1.456)
  const FAR = [
    [{ H: 2.4, q: 32, layers: [layer(0, 1.5, 18, 2, 7), layer(1, 30, 21, 33, 30)], slope: { angle: 60, berms: [], qDist: 4.4, qWidth: 4 } }, 0.7853],
    [{ H: 3, q: 22, layers: [layer(0, 2.3, 18, 9, 9), layer(1, 30, 20, 33, 11)], slope: { angle: 46, berms: [{ z: 1.6, b: 2, angle: null }], qDist: 4 } }, 1.4361],
    [{ H: 2.2, q: 50, layers: [layer(0, 1.1, 18, 20, 10.5), layer(1, 30, 19, 34, 8)], slope: { angle: 57, berms: [{ z: 1.2, b: 1, angle: null }], qDist: 2.3, qWidth: 4 } }, 1.4167],
  ];
  const farOff = FAR.map(([o]) => computeSlope(slopeModel({ ...o, slope: { ...o.slope, method: 'sia267' } })));
  checks.push(check(farOff.every((s, i) => rel(s.F, FAR[i][1]) < 3e-3 && s.circle.exit.x < 1e-6 && s.circle.entry.x > s.geometry.load.x1),
    `Last weit hinter der Kante: F = ${farOff.map((s) => f4(s.F)).join(' / ')} (eigene Rechnung ${FAR.map((x) => f4(x[1])).join(' / ')})`));
  // Dünne weiche Deckschicht: Der ungünstigste schmale Kreis tritt unterhalb der Kante aus (vorher 1.047 und 0.830)
  const SOFT = [
    [{ H: 8.5, q: 75, layers: [layer(0, 0.55, 19, 6, 20.5), layer(1, 30, 20, 35, 31)], slope: { angle: 55, berms: [], qDist: 1.15 } }, 1.0257],
    [{ H: 5, q: 52, layers: [layer(0, 0.5, 19, 11, 7), layer(1, 30, 20, 33, 20)], slope: { angle: 55, berms: [], qDist: 1.05 } }, 0.7983],
  ];
  const soft = SOFT.map(([o]) => computeSlope(slopeModel({ ...o, slope: { ...o.slope, method: 'sia267' } })));
  checks.push(check(soft.every((s, i) => rel(s.F, SOFT[i][1]) < 3e-3 && s.circle.search.thin && s.circle.exit.x < -0.02),
    `dünne weiche Deckschicht, Last mit Abstand: F = ${soft.map((s) => f4(s.F)).join(' / ')} (eigene Rechnung ${SOFT.map((x) => f4(x[1])).join(' / ')})`));
  // Auch eine freie Gleitfläche tritt höchstens an der Kante aus: F steigt mit dem Abstand (vorher 0.690 / 0.689 / 0.901 mit Austritt
  // bis 1.6 m hinter der Kante)
  const freeBack = [2, 2.4, 2.8].map((qDist) => computeSlope(slopeModel({ H: 5, q: 48, layers: [layer(0, 0.4, 19, 22, 2.5), layer(1, 30, 20, 28, 9.5)], slope: { angle: 43, berms: [{ z: 2.8, b: 1.25, angle: null }], qDist, qWidth: 0.6, method: 'sia267', freeSurface: true } })));
  checks.push(check(freeBack.every((s, i) => s.free && s.free.exit.x < 1e-5 && (i === 0 || s.F > freeBack[i - 1].F)) && rel(freeBack[0].F, 0.7901) < 3e-3 && rel(freeBack[2].F, 0.9008) < 3e-3,
    `freie Gleitfläche, Auflast 2 / 2.4 / 2.8 m hinter der Kante: F = ${freeBack.map((s) => f4(s.F)).join(' / ')}, Austritt nicht auf der Krone`));
  // Schmale Last mit Abstand: Der ungünstigste Kreis tritt an ihrem hinteren Rand ein (vorher bis 7 % zu hoch)
  const strips = [
    [slopeModel({ H: 4, q: 50, layers: [layer(0, 0.6, 18, 25.5, 3), layer(1, 1.2, 20.5, 35, 9), layer(2, 30, 20.5, 29, 15)], slope: { angle: 50, berms: [{ z: 2.2, b: 1.25, angle: null }], qDist: 1.95, qWidth: 0.8, method: 'sia267' } }), 1.3168],
    [slopeModel({ H: 6, q: 45, layers: [layer(0, 0.7, 17.5, 22, 2), layer(1, 2.2, 19, 35, 14), layer(2, 30, 19, 28, 10.5)], slope: { angle: 36, berms: [{ z: 2.6, b: 0.75, angle: null }], qDist: 1.65, qWidth: 0.5, method: 'sia267' } }), 1.0544],
    [slopeModel({ H: 6, q: 35, layers: [layer(0, 0.7, 21, 22, 3.5), layer(1, 1.8, 20.5, 32, 8.5), layer(2, 20, 18.5, 34.5, 13.5)], slope: { angle: 38, qDist: 1.25, qWidth: 0.5 } }), 1.8037],
  ].map(([m, want]) => [F(m), want]);
  checks.push(check(strips.every(([got, want]) => rel(got, want) < 2e-3), `schmale Last mit Abstand: F = ${strips.map(([got, want]) => `${f4(got)} (eigene Rechnung ${f4(want)})`).join(', ')}`));
  // dünne Schicht mitten in der Fläche
  const seam = (c) => computeSlope(slopeModel({ H: 6, layers: [layer(0, 3, 20, 30, 10), layer(1, 0.4, 18, 12, c), layer(2, 10, 20, 30, 15)], slope: { angle: 33.69 } }));
  const [s0, s1, s2] = [0, 0.01, 1].map(seam);
  checks.push(check(s0.governs === 'infinite' && s1.circle.search.thin && s1.circle.search.thin.from === 2 && inZone(s1) && s1.F > s0.F && s1.F < s0.F * 1.2 && !s2.circle.search.thin && s2.F > 1.4,
    `Zwischenschicht 0.4 m: c = 0 / 0.01 / 1: F = ${f4(s0.F)} / ${f4(s1.F)} / ${f4(s2.F)} (vorher 0.319 / 1.345 / 1.426)`));
  // Hangwasser: Lamellen setzen u mit der lotrechten Wasserhöhe an, der schmale Kreis liegt darum schon bei c = 0 unter F∞ – wie in
  // einer dicken Schicht aus demselben Boden
  const wet = (h, c) => computeSlope(slopeModel({ H: 6, gws: 0, layers: h ? [layer(0, h, 20, 30, c), layer(1, 10, 20, 30, 15)] : [layer(0, 10, 20, 30, c)], slope: { angle: 26.57, water: 'parallel' } }));
  const [w0, w1, thick] = [wet(0.7, 0), wet(0.7, 0.01), wet(0, 0)];
  checks.push(check(w0.governs === 'circle' && w0.circle.search.thin && w0.F < w0.infinite.governing.F && w0.F < w1.F && rel(w0.F, thick.F) < 0.01,
    `Hangwasser: dünne Schicht c = 0 F = ${f4(w0.F)} (dicke Schicht ${f4(thick.F)}, F∞ ${f4(w0.infinite.governing.F)}), c = 0.01 F = ${f4(w1.F)}`));
  // Auflast an der Kante, c = 0: der schmale Kreis unter der Auflast, nicht der Splitter auf der Fläche
  const load = (c) => F(slopeModel({ H: 5.5, q: 10, layers: [layer(0, 2.3, 18.5, 30.5, c), layer(1, 30, 20, 30, 19)], slope: { angle: 31 } }));
  checks.push(check(load(0) < 0.913 && load(0.01) >= load(0) && load(0.01) < 0.921, `Auflast an der Kante: c = 0 F = ${f4(load(0))}, c = 0.01 F = ${f4(load(0.01))}`));
  // SIA 267 mit c = 0 und q = 0 im Kreis: F_d = F/1.2 gilt mit c > 0 nicht; Kreis bleibt in der Schicht, Fd kleiner
  const sia = computeSlope({ ...COVER(0.5), slope: { ...COVER(0.5).slope, method: 'sia267' } });
  checks.push(check(sia.circle.search.thin && inZone(sia) && sia.F < F(COVER(0.5)) / 1.2 + 1e-6 && sia.F > F(COVER(0.5)) / 1.5, `SIA 267, c = 0.5: F_d = ${f4(sia.F)}`));
  // ein Boden: keine schmalen Kreise; freie Fläche und Beispiele unverändert
  const one = computeSlope(slopeModel({ H: 6, layers: [layer(0, 10, 20, 28, 5)] }));
  const plainGeo = buildGeometry(COVER(0.2));
  checks.push(check(one.circle.search.thinTested === undefined && searchThinLayers(one.geometry, one.circle).tested === 0 && searchThinLayers(plainGeo, null).circle === null && THIN.width === 0.5, 'ein Boden bzw. ohne Kreis: keine Zusatzsuche'));
  const known = { 'boeschung-lehm': 1.5926, 'boeschung-gws-auflast': 1.3990, 'boeschung-hangwasser': 1.8892, 'boeschung-berme': 1.3035, 'boeschung-weiche-schicht': 1.4255 };
  const ex = Object.entries(known).map(([id, want]) => [id, want, F(sanitizeModel(JSON.parse(JSON.stringify(EXAMPLES.find((e) => e.id === id).model))))]);
  checks.push(check(ex.every(([, want, got]) => near(got, want, 2e-4)), `Beispiele unverändert: ${ex.map(([id, , got]) => `${id.replace('boeschung-', '')} ${f4(got)}`).join(', ')}`));
  // Prüfung vom 21.12.2026 (F1): Ein Kreis ab b_min, von der Suche in der Schicht im Rauschen wiedergefunden, ist kein schmaler –
  // in keinem Beispiel, auch nicht mit SIA 267 (Hangwasser: vorher „ganz in Schicht 1“, F_d 1.49820 statt 1.49822)
  const exThin = EXAMPLES.filter((e) => e.group === 'slope').flatMap((e) => ['char', 'sia267'].map((method) => {
    const m = sanitizeModel(JSON.parse(JSON.stringify(e.model)));
    const r = computeSlope({ ...m, slope: { ...m.slope, method } });
    return r.circle && r.circle.search.thin ? `${e.id} ${method}` : null;
  })).filter(Boolean);
  checks.push(check(exThin.length === 0, `Beispiele (charakteristisch und SIA 267): kein schmaler Kreis${exThin.length ? ' – ' + exThin.join(', ') : ''}`));
  // (F2) Ist ein schmaler Kreis massgebend, gilt die Warnung zum Rand des Suchbereichs (vom Kreis ab b_min) nicht
  const edge = computeSlope(slopeModel({ H: 6, layers: [layer(0, 0.5, 19, 20, 0.05), layer(1, 6.5, 20, 35, 30), layer(2, 60, 18, 0, 18)], slope: { angle: 35 } }));
  checks.push(check(edge.circle.search.thin && edge.circle.search.edge === null && !edge.warnings.some((w) => w.code === 'slSearchEdge') && edge.F < 0.7
    && edge.circle.entry.x - edge.circle.exit.x < edge.geometry.minWidth,
  `schmaler Kreis massgebend (F = ${f4(edge.F)}): keine Warnung zum Rand des Suchbereichs, schmaler als b_min`));
  return { title: 'Böschung: schmale Kreise in dünnen Schichten', checks };
}

// Entscheide des Nutzers vom 26.12.2026: F∞ je Böschungsteil mit eigener Neigung und eigenem Wasser; Warnung, wenn die ebene Fuge unter
// F_erf liegt, das Urteil aber erfüllt ist
const k2 = (v) => Math.round(v * 100) / 100;
function partsGroup() {
  const checks = [];
  const inf = (m) => infiniteSlope(buildGeometry(m));
  const part = (row, nr) => row.parts.find((p) => p.part === nr);
  // unten 14° nass, oben 23.5° trocken: (1 − 10/20) · tan 37 / tan 14 = 1.5112, tan 37 / tan 23.5 = 1.7330 (vorher beides zusammen 0.87)
  const wetLow = (layers, gws = 4.5) => slopeModel({ H: 8, gws, layers, slope: { angle: 14, water: 'level', Freq: 1.3, berms: [{ z: 4, b: 2, angle: 23.5 }] } });
  const x8 = computeSlope(wetLow([layer(0, 20, 20, 37, 0)]));
  const r8 = x8.infinite.rows[0];
  checks.push(check(near(part(r8, 1).F, 1.5111701, 1e-6) && part(r8, 1).case === 'wet' && near(part(r8, 2).F, 1.7330557, 1e-6) && part(r8, 2).case === 'dry'
    && near(x8.infinite.governing.F, 1.5111701, 1e-6) && x8.infinite.governing.parts.join() === '1' && r8.part === 1 && r8.beta === 14 && x8.governs === 'circle' && x8.verdict.ok && near(x8.F, 1.4166, 1e-3),
  `unten 14° nass ${f4(part(r8, 1).F)}, oben 23.5° trocken ${f4(part(r8, 2).F)}: F∞ = ${f4(x8.infinite.governing.F)}, Kreis ${f4(x8.circle.F)}, erfüllt`));
  // Spiegel genau an der Berme: oberer Teil trocken; 1 cm höher: nass
  const at = (gws) => part(inf(wetLow([layer(0, 20, 20, 37, 0)], gws)).rows[0], 2);
  checks.push(check(at(4).case === 'dry' && at(3.99).case === 'wet' && near(at(3.99).F, 0.5 * tan(37) / tan(23.5), 1e-9), 'Spiegel an der Berme: darüber trocken, 1 cm höher nass'));
  // Summen gerundeter Zahlen: 1.1 + 2.2 m Sand und 3.3 m Sand über anderem Boden, Spiegel in 3.3 m Tiefe
  const sum = (hs) => inf(slopeModel({ H: 6, gws: 3.3, layers: [...hs.map((h, i) => layer(i, h, 20, 33, 0)), layer(hs.length, 20, 20, 36, 0)], slope: { angle: 25, water: 'level' } })).rows.filter((r) => r.phi === 33).map((r) => r.case);
  checks.push(check(sum([1.1, 2.2]).every((c) => c === 'dry') && sum([3.3]).every((c) => c === 'dry'), `Spiegel an der Schichtgrenze: 1.1 + 2.2 m wie 3.3 m (${sum([1.1, 2.2]).join(', ')} / ${sum([3.3]).join()})`));
  // mit Kohäsion je Teil eigenes z: unten 4 m, oben 2 m; von Hand
  const c = inf(slopeModel({ H: 6, layers: [layer(0, 20, 19, 27, 6)], slope: { angle: 32, berms: [{ z: 4, b: 1.5, angle: 40 }] } }));
  const byHand = (beta, z) => tan(27) / tan(beta) + 6 / (19 * z * Math.sin(beta * DEG) * Math.cos(beta * DEG));
  checks.push(check(near(part(c.rows[0], 1).Fc, byHand(32, 4), 1e-12) && near(part(c.rows[0], 2).Fc, byHand(40, 2), 1e-12) && near(c.governing.F, Math.min(byHand(32, 4), byHand(40, 2)), 1e-12) && c.governing.counts === false,
    `mit Kohäsion je Teil: ${f4(part(c.rows[0], 1).Fc)} (z = 4 m) und ${f4(part(c.rows[0], 2).Fc)} (z = 2 m), kleinstes zählt`));
  // alle Teile gleich: keine Nummer (null); zwei von drei gleich: beide
  const eq3 = (a2, a3) => inf(slopeModel({ H: 9, layers: [layer(0, 20, 20, 33, 0)], slope: { angle: 30, berms: [{ z: 3, b: 1, angle: a2 }, { z: 6, b: 1, angle: a3 }] } })).governing.parts;
  checks.push(check(eq3(30, 30) === null && eq3(25, 30).join() === '1,3' && eq3(35, 30).join() === '2', 'massgebende Teile: alle gleich → keine Nummer, sonst 1 und 3 bzw. 2'));
  checks.push(check(!('parts' in inf(slopeModel({ layers: [layer(0, 9, 20, 30, 0)] })).governing) && !('parts' in inf(slopeModel({ layers: [layer(0, 9, 20, 30, 0)] })).rows[0]), 'ohne Bermen: Ergebnis ohne Teile, wie bisher'));
  // Teilung desselben Bodens ohne Einfluss auf F∞ (Bedingung vom 21.12.2026), zufällige Böschungen mit 1 bis 3 Bermen
  let seed = 26;
  const rnd = (a, b) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return Math.round((a + (b - a) * seed / 0x7fffffff) * 100) / 100; };
  let worst = 0;
  let count = 0;
  for (let i = 0; i < 400; i++) {
    const H = rnd(4, 12);
    const n = 1 + (i % 3);
    const berms = Array.from({ length: n }, (_, k) => ({ z: Math.round(H * (k + rnd(0.6, 1.2)) / (n + 1) * 100) / 100, b: rnd(0.5, 3), angle: rnd(12, 55) })).filter((b, k, l) => k === 0 || b.z > l[k - 1].z + 0.05);
    const soils = [[rnd(0.5, H), rnd(17, 22), rnd(20, 40), i % 2 ? 0 : rnd(1, 15)], [30, rnd(17, 22), rnd(20, 40), i % 4 < 2 ? 0 : rnd(1, 15)]];
    const base = { H, gws: i % 5 ? rnd(0, H) : null };
    const slope = { angle: rnd(12, 55), water: i % 2 ? 'level' : 'parallel', berms };
    const whole = inf(slopeModel({ ...base, layers: soils.map((s, k) => layer(k, ...s)), slope }));
    const cuts = soils.flatMap(([h, ...s]) => { const a = Math.round(h * rnd(0.1, 0.9) * 100) / 100; const x = k2(h - a); return [[a, ...s], [x, ...s]]; });
    const split = inf(slopeModel({ ...base, layers: cuts.map((s, k) => layer(k, ...s)), slope }));
    worst = Math.max(worst, Math.abs(whole.governing.F - split.governing.F) / Math.max(1e-9, whole.governing.F || 1));
    count++;
  }
  checks.push(check(worst < 1e-9, `${count} zufällige Böschungen mit Bermen: gleicher Boden halbiert gibt dasselbe F∞ (grösster Unterschied ${worst.toExponential(1)})`));
  // ---- ebene Fuge unter F_erf, Urteil erfüllt
  const low = (Freq, extra = {}) => computeSlope(slopeModel({ H: 0.5, layers: [layer(0, 8, 20, 30, 1)], slope: { angle: 80, Freq, ...extra } }));
  const warned = (s) => s.warnings.find((x) => x.code === 'slWedgeLower');
  const l = low(1.3);
  checks.push(check(l.verdict.ok && l.governs === 'circle' && near(l.circle.F, 1.694, 1e-3) && near(l.wedge.F, 0.97309, 1e-4) && l.verdict.open === true && warned(l) && warned(l).params.narrow && near(warned(l).params.width, l.wedge.exit.x + l.geometry.L, 1e-12),
    `H 0.5 m, 80°: Kreis ${f4(l.circle.F)} erfüllt, ebene Fuge ${f4(l.wedge.F)} < 1.3 → Warnung, Urteil ohne ✓ (verdict.open)`));
  // Schwelle F_erf: genau F_Keil → keine, knapp darüber → Warnung; Urteil nicht erfüllt (F_erf knapp über F) → keine
  checks.push(check(low(l.wedge.F).verdict.open === undefined && !warned(low(l.wedge.F)) && !warned(low(l.wedge.F - 1e-6)) && warned(low(l.wedge.F + 1e-6)) && warned(low(l.F)) && !warned(low(l.F + 1e-6)) && !low(l.F + 1e-6).verdict.ok,
    'Schwelle: nur F_Keil < F_erf ≤ F, genau auf F_Keil keine Warnung, bei nicht erfülltem Urteil keine'));
  const sia = low(1.3, { method: 'sia267' });
  checks.push(check(sia.verdict.ok ? Boolean(warned(sia)) === sia.wedge.F < 1 : !warned(sia), `SIA 267: Grenze 1.0 (F_Keil,d = ${f4(sia.wedge.F)}, F_d = ${f4(sia.F)})`));
  const free = low(1.3, { freeSurface: true });
  checks.push(check(free.verdict.ok && warned(free) && warned(free).params.governs === free.governs && warned(free).params.F === free.F, `mit freier Fläche: Vergleich mit dem massgebenden F = ${f4(free.F)} (${free.governs})`));
  // am Rand θ → β (dünne Scheibe, F∞ zählt schon): keine Warnung; Hangwasser, c = 0, Grenze zwischen Keil und F
  const rim = computeSlope(slopeModel({ H: 5, gws: 0, layers: [layer(0, 20, 20, 36, 0)], slope: { angle: 20, water: 'parallel' } }));
  const rimAt = computeSlope(slopeModel({ H: 5, gws: 0, layers: [layer(0, 20, 20, 36, 0)], slope: { angle: 20, water: 'parallel', Freq: (rim.wedge.F + rim.F) / 2 } }));
  checks.push(check(rim.wedge.atLimit && rim.wedge.F < rim.F && rimAt.verdict.ok && rimAt.wedge.F < rimAt.Freq && !warned(rimAt), `Fuge am Rand θ → β (${f4(rim.wedge.F)} gegen ${f4(rim.F)}): keine Warnung`));
  const inExamples = EXAMPLES.filter((e) => e.group === 'slope').flatMap((e) => ['char', 'sia267'].map((method) => {
    const m = sanitizeModel(JSON.parse(JSON.stringify(e.model)));
    return warned(computeSlope({ ...m, slope: { ...m.slope, method } })) ? `${e.id} ${method}` : null;
  })).filter(Boolean);
  checks.push(check(!inExamples.length, `Beispiele: keine Warnung zur ebenen Fuge${inExamples.length ? ` – ${inExamples.join(', ')}` : ''}`));
  // Meldung: Zahlen tragen das Urteil (1.2996 gegen 1.30), Grund „schmaler als b_min“ nur, wenn er stimmt
  setLanguage('de', { store: false });
  const text = (p, lng = 'de') => { setLanguage(lng, { store: false }); return message({ code: 'slWedgeLower', params: { F: 1.69, Fwedge: 0.97, Freq: 1.3, governs: 'circle', design: false, width: 0.35, minWidth: 1, narrow: true, ...p } }, { decimals: 2 }); };
  const [m1, m2, m3, m4] = [text({}), text({ Fwedge: 1.2996 }), text({ narrow: false, governs: 'free' }), text({ design: true, Freq: 1 }, 'en')];
  setLanguage('de', { store: false });
  checks.push(check(m1.includes('F_Keil = 0.97 < F_erf = 1.30') && m1.includes('0.35 m breit') && m1.includes('b_min = 1.00 m') && m1.includes('F_min = 1.69 aus dem Gleitkreis') && m2.includes('F_Keil = 1.2996 < F_erf = 1.30')
    && !m3.includes('b_min') && m3.includes('freien Gleitfläche nach Spencer') && m4.includes('F_wedge,d = 0.97 < 1.00') && m4.includes('F_d = 1.69'), `Meldung: „${m1}“`));
  return { title: 'Böschung: F∞ je Böschungsteil, Warnung zur ebenen Fuge (Entscheide 26.12.2026)', checks };
}

export function testGroups() {
  return [missedGroup(), referenceGroup(), infiniteGroup(), wedgeGroup(), bishopGroup(), searchGroup(), reviewGroup(), errorGroup(), bermGroup(), siaGroup(), ownCircleGroup(), freeGroup(), infiniteVerdictGroup(), thinLayersGroup(), partsGroup()];
}
