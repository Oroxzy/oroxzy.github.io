// Tests für das Fundament (footing.js) und seine Meldungen (messages-footing.js).
// Alle Zahlen sind frei gewählt; die Sollwerte stammen aus den geschlossenen Formeln (von Hand bzw. hier unabhängig
// ausgeschrieben) und für J_s aus einer Simpson-Integration mit sehr feinem Raster.
import {
  computeFooting, footingInput, bearingFactors, shapeFactors, depthFactors, inclinationFactors, groundFactors,
  baseFactors, prandtlMechanism, cornerInfluence, influenceK, settlementFactor, soilPressure, overburden, layerAt,
  FOOTING_DEFAULTS, K_POINT,
} from './footing.js';
import { MESSAGES } from './messages-footing.js';
import { message } from './messages.js';
import { sanitizeModel, inputIssues, defaultFooting, emptyModel } from './model.js';
import { setLanguage } from './i18n.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });
const near = (a, b, tol = 1e-9) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol;
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));
const DEG = Math.PI / 180;
const tan = (deg) => Math.tan(deg * DEG);
const f6 = (x) => (typeof x === 'number' ? x.toFixed(6) : String(x));

const layer = (id, h, gamma, phi, c = 0, ME = null) => ({ id, side: 'active', h, gamma, phi, c, ME });
const footingModel = ({ q = 0, gws = null, layers, footing = {} }) => ({
  v: 1, mode: 'footing', H: 5, q, gws, layers, footing: { ...FOOTING_DEFAULTS, ...footing },
});

// Sand, Streifen, mittig
const SAND_STRIP = () => footingModel({
  layers: [layer(0, 1.2, 18.5, 32.5, 0, 60), layer(1, 6, 19.5, 32.5, 0, 80)],
  footing: { shape: 'strip', b: 1.6, t: 1.2, VG: 260, VQ: 90 },
});
// Toniger Silt, Einzelfundament, Ausmitte und Lastneigung, GWS, Auflast
const SILT_RECT = () => footingModel({
  q: 12, gws: 2.0,
  layers: [layer(0, 0.8, 18, 27, 0, 20), layer(1, 10, 19.5, 24, 12, 15)],
  footing: { shape: 'rect', b: 2.4, l: 3.6, t: 1.4, VG: 1500, VQ: 500, eb: 0.15, el: 0.1, deltaR: 6, zs: 6 },
});

// Unabhängige Formeln (ausgeschrieben, nicht aus footing.js)
function refN(phi) {
  if (phi === 0) return { Nq: 1, Nc: 2 + Math.PI, Ng: 0 };
  const Nq = Math.exp(Math.PI * tan(phi)) * tan(45 + phi / 2) ** 2;
  return { Nq, Nc: (Nq - 1) / tan(phi), Ng: 1.8 * (Nq - 1) * tan(phi) };
}
const simpson = (f, lo, hi, n) => {
  const h = (hi - lo) / n;
  let s = f(lo) + f(hi);
  for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(lo + i * h);
  return (s * h) / 3;
};

export function testGroups() {
  return [
    factorsGroup(),
    pressureGroup(),
    settlementFactorGroup(),
    computeGroup(),
    waterGroup(),
    settlementGroup(),
    errorsGroup(),
    modelGroup(),
    messagesGroup(),
  ];
}

function factorsGroup() {
  const checks = [];
  // φ = 30°: tan²60° = 3, N_q = 3·e^(π/√3)
  const N30 = bearingFactors(30);
  const Nq30 = 3 * Math.exp(Math.PI / Math.sqrt(3));
  checks.push(check(near(N30.Nq, Nq30, 1e-10), `N_q(30°) = 3·e^(π/√3) = ${f6(Nq30)} (${f6(N30.Nq)})`));
  checks.push(check(near(N30.Nc, (Nq30 - 1) * Math.sqrt(3), 1e-10), `N_c(30°) = (N_q − 1)·√3 (${f6(N30.Nc)})`));
  checks.push(check(near(N30.Ng, (1.8 * (Nq30 - 1)) / Math.sqrt(3), 1e-10), `N_γ(30°) = 1.8·(N_q − 1)/√3 (${f6(N30.Ng)})`));
  checks.push(check(near(N30.Nq, 18.40112, 1e-5) && near(N30.Nc, 30.13963, 1e-5) && near(N30.Ng, 18.08378, 1e-5), 'N(30°) ≈ 18.401 / 30.140 / 18.084'));
  const N0 = bearingFactors(0);
  checks.push(check(N0.Nq === 1 && near(N0.Nc, Math.PI + 2) && N0.Ng === 0, 'φ = 0: N_q = 1, N_c = π + 2, N_γ = 0'));
  // Grenzwert φ → 0 stetig
  const Ntiny = bearingFactors(1e-4);
  checks.push(check(near(Ntiny.Nc, Math.PI + 2, 1e-3), `φ → 0: N_c → π + 2 (${f6(Ntiny.Nc)})`));
  for (const phi of [5, 17.5, 25, 37.5, 45]) {
    const a = bearingFactors(phi);
    const b = refN(phi);
    checks.push(check(rel(a.Nq, b.Nq) < 1e-12 && rel(a.Nc, b.Nc) < 1e-12 && rel(a.Ng, b.Ng) < 1e-12, `N(${phi}°) wie die ausgeschriebene Formel`));
  }
  // Formfaktoren
  const s1 = shapeFactors(false, 2, 2, N30);
  checks.push(check(near(s1.c, 1 + N30.Nq / N30.Nc) && s1.c === s1.q && near(s1.g, 0.6), `Quadrat: s_c = s_q = 1 + N_q/N_c = ${f6(s1.c)}, s_γ = 0.6`));
  const s0 = shapeFactors(false, 1, 2, N0);
  checks.push(check(near(s0.c, 1 + 0.5 / (Math.PI + 2)) && near(s0.g, 0.8), 'φ = 0, b/l = 1/2: s_c = 1 + 0.5/(π + 2), s_γ = 0.8'));
  const sStrip = shapeFactors(true, 1, 1, N30);
  checks.push(check(sStrip.c === 1 && sStrip.q === 1 && sStrip.g === 1, 'Streifen: s = 1'));
  // Tiefenfaktoren
  const d0 = depthFactors(30, 0, 2);
  checks.push(check(d0.c === 1 && d0.q === 1 && d0.g === 1, 't = 0: d = 1'));
  const d1 = depthFactors(30, 2, 2);
  checks.push(check(near(d1.c, 1 + 0.4 * Math.PI / 4) && near(d1.q, 1 + 2 * tan(30) * 0.25 * Math.PI / 4) && d1.g === 1,
    `t/b = 1, φ = 30°: d_c = 1 + 0.1·π = ${f6(d1.c)}, d_q = 1 + π/(8√3)·… = ${f6(d1.q)}`));
  checks.push(check(near(depthFactors(0, 3, 2).q, 1), 'φ = 0: d_q = 1'));
  // Lastneigung
  const i0 = inclinationFactors(0, 10, 5);
  checks.push(check(i0.c === 1 && i0.q === 1 && i0.g === 1 && !i0.clipped, 'm = 0 (δ_R = 0): i = 1'));
  const i10 = inclinationFactors(tan(10), 0, N30.Nq);
  checks.push(check(near(i10.q, 0.630355, 2e-6), `i_q(δ = 10°) = (1 − 0.5·tan 10°)⁵ ≈ 0.630355 (${f6(i10.q)})`));
  checks.push(check(near(i10.g, (1 - 0.7 * tan(10)) ** 5), `i_γ(δ = 10°, α = 0) = (1 − 0.7·tan 10°)⁵ (${f6(i10.g)})`));
  checks.push(check(near(i10.c, i10.q - (1 - i10.q) / (N30.Nq - 1)), 'i_c = i_q − (1 − i_q)/(N_q − 1)'));
  const i10a = inclinationFactors(tan(10), 20, N30.Nq);
  checks.push(check(near(i10a.g, (1 - (0.7 - 20 / 450) * tan(10)) ** 5) && i10a.g > i10.g, 'i_γ mit Sohlneigung α = 20°: (1 − (0.7 − α/450°)·tan δ)⁵, grösser als ohne'));
  const iClip = inclinationFactors(tan(20), 0, bearingFactors(8).Nq);
  checks.push(check(iClip.clipped && iClip.c === 0 && iClip.raw < 0, `kleines φ ohne Kohäsion, grosse Lastneigung: i_c < 0 → 0 (roh ${f6(iClip.raw)})`));
  const iu = inclinationFactors(0, 0, 1, { u: 0.36 });
  checks.push(check(near(iu.c, 0.9) && iu.q === 1 && iu.g === 1 && !iu.slides, 'undrainiert: i_c = 0.5 + 0.5·√(1 − H/(A′·c)) = 0.9 bei 0.36, i_q = i_γ = 1'));
  const iu0 = inclinationFactors(0, 0, 1, { u: 0 });
  checks.push(check(iu0.c === 1 && !iu0.slides, 'undrainiert ohne H: i_c = 1'));
  const iuS = inclinationFactors(0, 0, 1, { u: 1.2 });
  checks.push(check(iuS.c === 0 && iuS.slides, 'undrainiert H > A′·c: i_c = 0, gleitet'));
  // Gelände- und Sohlneigung
  const g20 = groundFactors(20);
  checks.push(check(near(g20.c, 1 - 20 / 147) && near(g20.q, (1 - 0.5 * tan(20)) ** 5) && g20.q === g20.g, 'g_c = 1 − β/147°, g_q = g_γ = (1 − 0.5·tan β)⁵'));
  checks.push(check(near(g20.q, 0.366, 1e-3), `g_q(20°) ≈ 0.366 (${f6(g20.q)})`));
  const b15 = baseFactors(30, 15);
  checks.push(check(near(b15.c, 1 - 15 / 147) && near(b15.q, Math.exp(-2 * 15 * DEG * tan(30))) && near(b15.g, Math.exp(-2.7 * 15 * DEG * tan(30))),
    'b_c = 1 − α/147°, b_q = e^(−2α·tan φ), b_γ = e^(−2.7α·tan φ)'));
  const bNone = baseFactors(30, 0);
  checks.push(check(bNone.c === 1 && bNone.q === 1 && bNone.g === 1, 'α = 0: b = 1'));
  return { title: 'Fundament: Tragfähigkeitsbeiwerte und Korrekturfaktoren', checks };
}

function pressureGroup() {
  const checks = [];
  const central = soilPressure({ V: 600, b: 2, l: 3, eb: 0, el: 0, strip: false });
  checks.push(check(near(central.sigma, 100) && central.dirs.length === 0 && central.halfOk, 'mittig: σ = V/(b·l) = 100 kN/m², keine Randpressungen'));
  const core = soilPressure({ V: 400, b: 2, l: 1, eb: 0.2, el: 0, strip: true });
  const d = core.dirs[0];
  checks.push(check(d.inCore && near(d.sigma1, 320) && near(d.sigma2, 80), 'im Kern: σ₁,₂ = 200·(1 ± 0.6) = 320 / 80'));
  checks.push(check(near(core.sigmaEff, 400 / 1.6), 'σ auf der reduzierten Fläche = V/b′ = 250'));
  const edge = soilPressure({ V: 400, b: 2, l: 1, eb: 2 / 6, el: 0, strip: true });
  checks.push(check(edge.dirs[0].inCore && near(edge.dirs[0].sigma2, 0, 1e-9) && near(edge.dirs[0].sigma1, 400), 'am Kernrand: σ₂ = 0, σ₁ = 2·V/b'));
  const gap = soilPressure({ V: 400, b: 2, l: 1, eb: 0.5, el: 0, strip: true });
  const g = gap.dirs[0];
  checks.push(check(g.gaping && near(g.a, 0.5) && near(g.contact, 1.5) && near(g.sigma1, 2 * 400 / 1.5) && g.sigma2 === 0,
    'klaffende Fuge: a = b/2 − e = 0.5, Kontakt 3a = 1.5, σ₁ = 2V/(3a) = 533.33'));
  checks.push(check(gap.halfOk, 'e = b/4: Fuge reicht nicht über die halbe Breite'));
  const far = soilPressure({ V: 400, b: 2, l: 1, eb: 0.7, el: 0, strip: true });
  checks.push(check(!far.halfOk, 'e > b/3: Fuge über die halbe Breite (halfOk false)'));
  const bi = soilPressure({ V: 1200, b: 2, l: 3, eb: 0.1, el: 0.15, strip: false });
  const u = 0.3 + 0.3;
  checks.push(check(bi.biaxial && bi.biaxial.inCore && near(bi.biaxial.corners.max, 200 * (1 + u)) && near(bi.biaxial.corners.min, 200 * (1 - u)),
    'zweiachsig im Kern: Ecken σ = V/A·(1 ± 6e_b/b ± 6e_l/l) = 320 / 80'));
  checks.push(check(bi.dirs.length === 2 && bi.dirs[1].dir === 'l' && near(bi.dirs[1].sigma1, 200 * 1.3), 'je Richtung einzeln'));
  const biOut = soilPressure({ V: 1200, b: 2, l: 3, eb: 0.5, el: 0.8, strip: false });
  checks.push(check(biOut.biaxial && !biOut.biaxial.inCore && !biOut.biaxial.corners && !biOut.halfOk,
    'zweiachsig ausserhalb: keine Eckpressungen, (0.25)² + (0.267)² > 1/9'));
  return { title: 'Fundament: Sohldruck, Kern, klaffende Fuge', checks };
}

function settlementFactorGroup() {
  const checks = [];
  // Ecke unter einer quadratischen Last mit x = y = z: Newmark m = n = 1 → I = 0.17522
  checks.push(check(near(cornerInfluence(1, 1, 1), 0.175223, 2e-6), `Eckeinfluss m = n = 1: 0.175223 (${f6(cornerInfluence(1, 1, 1))})`));
  checks.push(check(cornerInfluence(1, 1, 0) === 0.25 && cornerInfluence(Infinity, 1, 0) === 0.25, 'z = 0: je Ecke 1/4'));
  checks.push(check(near(influenceK(3, 2, 1e-9), 1, 1e-6), 'K unter der Fläche: Einfluss an der Sohle = 1'));
  // Streifen als Grenzfall eines sehr langen Rechtecks
  checks.push(check(near(influenceK(1e6, 2, 3), influenceK(Infinity, 2, 3), 1e-6), 'Streifen = Rechteck mit a → ∞'));
  // Streifen gegen das Integral der Linienlasten (Flamant) – unabhängig ausgeschrieben
  const flamant = (b, z, x0) => {
    const F = (x) => (Math.atan(x / z) + (z * x) / (x * x + z * z)) / Math.PI;
    return F(b - x0) - F(-x0);
  };
  checks.push(check(near(influenceK(Infinity, 2, 1.5), flamant(2, 1.5, K_POINT * 2), 1e-12), 'Streifen: Einfluss = Integral der Linienlasten'));
  // J_s gegen Simpson
  for (const [a, b, z] of [[2, 2, 2], [6, 2, 5], [30, 3, 40], [Infinity, 2, 8], [3, 3, 0.4]]) {
    const js = settlementFactor(a, b, z);
    const ref = simpson((x) => influenceK(a, b, x), 0, z, 40000) / b;
    checks.push(check(rel(js, ref) < 1e-7, `J_s(a = ${a}, b = ${b}, z = ${z}) = ${f6(js)} wie Simpson (${f6(ref)})`));
  }
  checks.push(check(settlementFactor(2, 2, 0) === 0, 'J_s(0) = 0'));
  // nur das Verhältnis zählt
  checks.push(check(near(settlementFactor(4, 2, 3), settlementFactor(2, 1, 1.5), 1e-12), 'J_s hängt nur von a/b und z/b ab'));
  // monoton in z und in a/b
  checks.push(check(settlementFactor(2, 1, 2) < settlementFactor(2, 1, 4) && settlementFactor(1, 1, 4) < settlementFactor(3, 1, 4), 'J_s wächst mit z/b und a/b'));
  // grosse Tiefe: Quadrat bleibt endlich, Streifen wächst weiter
  const sq50 = settlementFactor(1, 1, 50);
  const sq100 = settlementFactor(1, 1, 100);
  checks.push(check(sq100 - sq50 < 0.01, `Quadrat: J_s nähert sich einem Grenzwert (${f6(sq50)} → ${f6(sq100)})`));
  checks.push(check(settlementFactor(Infinity, 1, 100) - settlementFactor(Infinity, 1, 50) > 0.2, 'Streifen: J_s wächst mit ln z weiter'));
  return { title: 'Fundament: Setzungsbeiwert J_s am kennzeichnenden Punkt', checks };
}

// Unabhängige Nachrechnung eines Falls aus den Eingaben (ohne footing.js)
function refBearing({ b, l, strip, t, eb, el, phiK, cK, gamma, gammaPhi, gammaC, sigmaT, gamma2, deltaR, alpha, beta, gammaR, Vd = 0 }) {
  const phi = Math.atan(tan(phiK) / gammaPhi) / DEG;
  const c = cK / gammaC;
  const N = refN(phi);
  let bE = b - 2 * eb;
  let lE = strip ? 1 : l - 2 * el;
  if (!strip && lE < bE) [bE, lE] = [lE, bE];
  const r = strip ? 0 : bE / lE;
  const s = { c: 1 + r * N.Nq / N.Nc, q: 1 + r * N.Nq / N.Nc, g: 1 - 0.4 * r };
  const k = Math.atan(t / b);
  const d = { c: 1 + 0.4 * k, q: 1 + 2 * tan(phi) * (1 - Math.sin(phi * DEG)) ** 2 * k, g: 1 };
  // m = H/(V + A′·c·cot φ), ohne Kohäsion tan δ_R
  const m = c > 0 ? (Vd * tan(deltaR)) / (Vd + (bE * lE * c) / tan(phi)) : tan(deltaR);
  const iq = deltaR > 0 ? (1 - 0.5 * m) ** 5 : 1;
  const ig = deltaR > 0 ? (1 - (0.7 - alpha / 450) * m) ** 5 : 1;
  const ic = deltaR > 0 ? Math.max(0, iq - (1 - iq) / (N.Nq - 1)) : 1;
  const gq = (1 - 0.5 * tan(beta)) ** 5;
  const g = { c: 1 - beta / 147, q: gq, g: gq };
  const bb = { c: 1 - alpha / 147, q: Math.exp(-2 * alpha * DEG * tan(phi)), g: Math.exp(-2.7 * alpha * DEG * tan(phi)) };
  const tc = c * N.Nc * s.c * d.c * ic * g.c * bb.c;
  const tq = sigmaT * N.Nq * s.q * d.q * iq * g.q * bb.q;
  const tg = 0.5 * bE * gamma2 * N.Ng * s.g * d.g * ig * g.g * bb.g;
  const sigmaF = tc + tq + tg;
  return { phi, c, N, sigmaF, R: (bE * lE * sigmaF) / gammaR, terms: { c: tc, q: tq, g: tg } };
}

function computeGroup() {
  const checks = [];
  // Sand, Streifen, mittig: σ′_t = 18.5·1.2 = 22.2
  const a = computeFooting(SAND_STRIP());
  checks.push(check(a.ok && a.errors.length === 0, 'Sand, Streifen: gerechnet ohne Fehler'));
  const ra = refBearing({ b: 1.6, l: 1, strip: true, t: 1.2, eb: 0, el: 0, phiK: 32.5, cK: 0, gamma: 19.5, gammaPhi: 1.2, gammaC: 1.5, sigmaT: 22.2, gamma2: 19.5, deltaR: 0, alpha: 0, beta: 0, gammaR: 1 });
  checks.push(check(a.soil && a.soil.nr === 2 && near(a.soil.sigmaT, 22.2, 1e-9), 'Sohle an der Schichtgrenze: untere Schicht, σ′_t = 22.2 kN/m²'));
  checks.push(check(near(a.soil.phiD, ra.phi, 1e-12) && a.terms.c === 0, `φ_d = arctan(tan 32.5°/1.2) = ${f6(a.soil.phiD)}°, c = 0: kein Kohäsionsglied`));
  checks.push(check(rel(a.sigmaF, ra.sigmaF) < 1e-12, `σ_f = ${f6(a.sigmaF)} wie unabhängig gerechnet (${f6(ra.sigmaF)})`));
  checks.push(check(rel(a.R, 1.6 * ra.sigmaF) < 1e-12, 'Streifen: R_N,d = b·σ_f [kN/m]'));
  checks.push(check(near(a.loads.Vd, 1.35 * 260 + 1.5 * 90) && near(a.loads.gammaF, (1.35 * 260 + 1.5 * 90) / 350), 'E_N,d = 1.35·V_G + 1.5·V_Q; γ_F = E_d/E_k'));
  checks.push(check(a.verdict && a.verdict.ok === (a.loads.Vd <= a.R) && near(a.verdict.eta, a.loads.Vd / a.R), 'Nachweis E ≤ R mit Ausnutzung η = E/R'));
  checks.push(check(near(a.maxLoad.Ed, a.R) && near(a.maxLoad.Ek, a.R / a.loads.gammaF), 'Höchstlast: E_d,max = R, E_k,max = R/γ_F'));
  checks.push(check(a.pressure && near(a.pressure.sigma, 350 / 1.6) && a.pressure.dirs.length === 0, 'Sohldruck mittig 350/1.6'));
  checks.push(check(a.settlement === null, 'ohne z_s keine Setzung'));

  // Silt, Rechteck, Ausmitte, Lastneigung, GWS in der Breite unter der Sohle
  const m = SILT_RECT();
  const r = computeFooting(m);
  checks.push(check(r.ok, 'Silt, Rechteck mit Ausmitte, Lastneigung und GWS: gerechnet'));
  const sigmaT = 18 * 0.8 + 19.5 * 0.6 + 12;
  const bE = 2.4 - 0.3;
  const gamma2 = 9.5 + ((2.0 - 1.4) / bE) * 10;
  checks.push(check(near(r.soil.sigmaT, sigmaT, 1e-9), `σ′_t = 18·0.8 + 19.5·0.6 + q = ${f6(sigmaT)}`));
  checks.push(check(r.soil.water === 'within' && near(r.soil.gamma2, gamma2, 1e-9), `GWS 0.6 m unter der Sohle: γ₂ = γ′ + 0.6/b′·γ_w = ${f6(gamma2)}`));
  checks.push(check(near(r.dims.bEff, 2.1) && near(r.dims.lEff, 3.4) && near(r.dims.AEff, 2.1 * 3.4), 'b′ = 2.4 − 2·0.15, l′ = 3.6 − 2·0.1'));
  const rr = refBearing({ b: 2.4, l: 3.6, strip: false, t: 1.4, eb: 0.15, el: 0.1, phiK: 24, cK: 12, gamma: 19.5, gammaPhi: 1.2, gammaC: 1.5, sigmaT, gamma2, deltaR: 6, alpha: 0, beta: 0, gammaR: 1, Vd: 1.35 * 1500 + 1.5 * 500 });
  checks.push(check(rel(r.sigmaF, rr.sigmaF) < 1e-12 && rel(r.R, rr.R) < 1e-12, `σ_f = ${f6(r.sigmaF)}, R = ${f6(r.R)} wie unabhängig gerechnet`));
  checks.push(check(rel(r.terms.c, rr.terms.c) < 1e-12 && rel(r.terms.q, rr.terms.q) < 1e-12 && rel(r.terms.g, rr.terms.g) < 1e-12, 'drei Glieder einzeln gleich'));
  checks.push(check(near(r.loads.Hd, r.loads.Vd * tan(6)), 'H_d = V_d·tan δ_R'));
  checks.push(check(r.pressure.biaxial && r.pressure.biaxial.inCore, 'Ausmitte zweiachsig im Kern'));
  const K = (2.1 * 3.4 * 8) / tan(r.soil.phiD);
  checks.push(check(near(r.loads.adhesion, K, 1e-9) && near(r.loads.m, (r.loads.Vd * tan(6)) / (r.loads.Vd + K), 1e-12) && r.loads.m < tan(6),
    'Lastneigung mit Kohäsion: m = H_d/(V_d + A′·c_d·cot φ_d) < tan δ_R'));
  checks.push(check(r.maxLoad.iterated && near(computeFooting({ ...m, footing: { ...m.footing, VG: r.maxLoad.Ed / 1.35, VQ: 0 } }).R, r.maxLoad.Ed, 1e-6 * r.maxLoad.Ed),
    'Höchstlast mit Kohäsion und Lastneigung: R(E_d,max) = E_d,max (Fixpunkt)'));
  const noC = SAND_STRIP();
  noC.footing.deltaR = 7;
  const rNoC = computeFooting(noC);
  checks.push(check(near(rNoC.loads.m, tan(7), 1e-15) && !rNoC.maxLoad.iterated && near(rNoC.maxLoad.Ed, rNoC.R), 'ohne Kohäsion: m = tan δ_R, Höchstlast = R'));

  // Geneigtes Gelände und Sohle, γ_R
  const m3 = SAND_STRIP();
  Object.assign(m3.footing, { beta: 12, alpha: 8, deltaR: 9, gammaR: 1.1 });
  const r3 = computeFooting(m3);
  const ra3 = refBearing({ b: 1.6, l: 1, strip: true, t: 1.2, eb: 0, el: 0, phiK: 32.5, cK: 0, gamma: 19.5, gammaPhi: 1.2, gammaC: 1.5, sigmaT: 22.2, gamma2: 19.5, deltaR: 9, alpha: 8, beta: 12, gammaR: 1.1 });
  checks.push(check(r3.ok && rel(r3.R, ra3.R) < 1e-12, `β = 12°, α = 8°, δ_R = 9°, γ_R = 1.1: R = ${f6(r3.R)} wie unabhängig gerechnet`));
  checks.push(check(r3.warnings.some((w) => w.code === 'ftSlopeCheck') && !r3.warnings.some((w) => w.code === 'ftSlopeSteep'), 'β < φ_d: Hinweis Böschung prüfen'));
  const m4 = SAND_STRIP();
  m4.footing.beta = 28;
  checks.push(check(computeFooting(m4).warnings.some((w) => w.code === 'ftSlopeSteep'), 'β ≥ φ_d: Hinweis ftSlopeSteep'));
  // undrainiert gilt g_c = 1 − β/147: Böschung prüfen, nicht „zu steil“ (Prüfrunde 10.12.2026)
  const m5 = footingModel({ layers: [layer(0, 6, 18, 0, 40, 6)], footing: { shape: 'strip', b: 1.6, t: 0.8, VG: 220, VQ: 0, deltaR: 6, beta: 10 } });
  const w5 = computeFooting(m5).warnings;
  checks.push(check(w5.some((w) => w.code === 'ftSlopeCheck') && !w5.some((w) => w.code === 'ftSlopeSteep'), 'φ_d = 0 mit β = 10°: Hinweis Böschung prüfen, kein ftSlopeSteep'));

  // Undrainiert φ = 0
  const clay = footingModel({ layers: [layer(0, 8, 18, 0, 45, 6)], footing: { shape: 'rect', b: 1.5, l: 1.5, t: 1, VG: 300, VQ: 0 } });
  const rc = computeFooting(clay);
  const sc = 1 + 1 / (Math.PI + 2);
  const dc = 1 + 0.4 * Math.atan(1 / 1.5);
  // s_q = s_c, auch bei φ = 0
  const sigmaFc = 30 * (Math.PI + 2) * sc * dc + 18 * 1 * sc;
  checks.push(check(rc.ok && near(rc.N.Nc, Math.PI + 2) && near(rc.sigmaF, sigmaFc, 1e-9), `φ = 0, c_u = 45: σ_f = c_d·(π+2)·s_c·d_c + γ·t·s_q = ${f6(sigmaFc)}`));
  const clayInc = footingModel({ layers: [layer(0, 8, 18, 0, 45)], footing: { shape: 'strip', b: 1.5, t: 1, VG: 100, deltaR: 5 } });
  const rci = computeFooting(clayInc);
  const uci = (135 * tan(5)) / (1.5 * 30);
  checks.push(check(rci.ok && near(rci.factors.i.c, 0.5 + 0.5 * Math.sqrt(1 - uci), 1e-12) && !rci.warnings.some((w) => w.code === 'ftIcClipped'),
    `φ = 0 mit Lastneigung: i_c = 0.5 + 0.5·√(1 − H_d/(A′·c_d)) = ${f6(rci.factors.i.c)}`));
  const slide = footingModel({ layers: [layer(0, 8, 18, 0, 20)], footing: { shape: 'strip', b: 1, t: 0, VG: 300, deltaR: 10 } });
  const rsl = computeFooting(slide);
  checks.push(check(rsl.ok && rsl.factors.i.c === 0 && rsl.warnings.some((w) => w.code === 'ftUndrainedSliding') && rsl.verdict && !rsl.verdict.ok, 'undrainiert H_d > A′·c_d: i_c = 0, Hinweis Gleiten, Nachweis nicht erfüllt'));
  checks.push(check(rsl.maxLoad.iterated && near(computeFooting({ ...slide, footing: { ...slide.footing, VG: rsl.maxLoad.Ed / 1.35 } }).R, rsl.maxLoad.Ed, 1e-6 * rsl.maxLoad.Ed), 'undrainiert: Höchstlast als Fixpunkt V = R(V)'));
  // Kleines φ mit Kohäsion: kein Einbruch mehr gegenüber φ = 0
  const smallPhi = footingModel({ layers: [layer(0, 8, 19, 2, 40)], footing: { shape: 'rect', b: 2, l: 3, t: 1, VG: 300, deltaR: 5 } });
  const zeroPhi = footingModel({ layers: [layer(0, 8, 19, 0, 40)], footing: { shape: 'rect', b: 2, l: 3, t: 1, VG: 300, deltaR: 5 } });
  const sSmall = computeFooting(smallPhi).sigmaF;
  const sZero = computeFooting(zeroPhi).sigmaF;
  checks.push(check(sSmall > 0.9 * sZero && sSmall < 1.5 * sZero, `φ_k = 2° und φ = 0 mit c = 40, δ_R = 5°: σ_f stetig (${f6(sSmall)} / ${f6(sZero)})`));

  // Ohne Last: nur Widerstand
  const noLoad = SAND_STRIP();
  Object.assign(noLoad.footing, { VG: 0, VQ: 0 });
  const rn = computeFooting(noLoad);
  checks.push(check(rn.ok && rn.verdict === null && rn.pressure === null && near(rn.R, a.R) && near(rn.maxLoad.Ek, a.R / 1.35), 'ohne Last: R und Höchstlast (γ_F = γ_G), kein Urteil'));

  // Zu hohe Last
  const heavy = SAND_STRIP();
  heavy.footing.VG = 5000;
  const rh = computeFooting(heavy);
  checks.push(check(rh.ok && rh.verdict && !rh.verdict.ok && rh.warnings.some((w) => w.code === 'ftBelowRequired'), 'E > R: Urteil nicht erfüllt, Hinweis'));

  // Bruchkörper φ = 0: Kreisbogen, Tiefe B/√2, Austritt B
  const mech0 = prandtlMechanism(0, 2, 0);
  checks.push(check(near(mech0.depth, Math.SQRT2, 1e-3) && near(mech0.reach, 2, 1e-9), `Prandtl φ = 0: Tiefe B/√2, Austritt B rechts der Kante (${f6(mech0.depth)}, ${f6(mech0.reach)})`));
  const mech30 = prandtlMechanism(0, 2, 30);
  checks.push(check(mech30.depth > mech0.depth && mech30.reach > 2 * mech0.reach && near(mech30.apex.y, -tan(60), 1e-12), 'φ = 30°: tiefer und weiter, Keilspitze bei −B/2·tan 60°'));
  checks.push(check(near(mech30.p1.x - 2, Math.exp(Math.PI / 2 * tan(30)) * (1 / Math.cos(60 * DEG)) * Math.cos(30 * DEG), 1e-9), 'Spiralende r₁ = r₀·e^(π/2·tan φ) unter 45° − φ/2'));
  // Schichtgrenze im Bruchkörper
  const zone = footingModel({ layers: [layer(0, 1.5, 19, 33, 0), layer(1, 5, 18, 20, 5)], footing: { shape: 'strip', b: 2, t: 1, VG: 200 } });
  const rz = computeFooting(zone);
  checks.push(check(rz.warnings.some((w) => w.code === 'ftLayerInZone' && w.params.layer === 2 && near(w.params.depth, 0.5)), 'Schicht 2 beginnt 0.5 m unter der Sohle im Bruchkörper: Hinweis'));
  checks.push(check(!computeFooting(SAND_STRIP()).warnings.some((w) => w.code === 'ftLayerInZone'), 'ein Boden unter der Sohle: kein Hinweis'));

  // Seiten getauscht, reduzierte Seiten getauscht
  const swap = footingModel({ layers: [layer(0, 9, 19, 30, 5)], footing: { shape: 'rect', b: 4, l: 2, t: 1, VG: 800, eb: 0.2, el: 0 } });
  const rs = computeFooting(swap);
  checks.push(check(rs.ok && rs.dims.b === 2 && rs.dims.l === 4 && rs.dims.eb === 0 && rs.dims.el === 0.2 && rs.warnings.some((w) => w.code === 'ftSidesSwapped'), 'l < b: Seiten und Ausmitten getauscht, Hinweis'));
  const effSwap = footingModel({ layers: [layer(0, 9, 19, 30, 5)], footing: { shape: 'rect', b: 2, l: 2.2, t: 1, VG: 800, eb: 0, el: 0.3 } });
  const re = computeFooting(effSwap);
  checks.push(check(re.ok && re.dims.effSwapped && near(re.dims.bForm, 1.6) && near(re.dims.lForm, 2), 'l′ < b′: Formel mit b′ = 1.6, l′ = 2'));
  return { title: 'Fundament: Tragfähigkeit (erweiterte Formel)', checks };
}

function waterGroup() {
  const checks = [];
  const base = () => footingModel({ layers: [layer(0, 10, 20, 30, 0)], footing: { shape: 'strip', b: 2, t: 1.5, VG: 300 } });
  const at = (gws) => {
    const m = base();
    m.gws = gws;
    return computeFooting(m).soil;
  };
  const dry = at(null);
  checks.push(check(dry.water === 'none' && dry.gamma2 === 20 && near(dry.sigmaT, 30), 'kein GWS: γ₂ = γ, σ′_t = γ·t'));
  const deep = at(3.5);
  checks.push(check(deep.water === 'none' && deep.gamma2 === 20, 'GWS ≥ t + b′: γ₂ = γ'));
  const base0 = at(1.5);
  checks.push(check(base0.water === 'below' && base0.gamma2 === 10, 'GWS an der Sohle: γ₂ = γ − γ_w'));
  const high = at(0.5);
  checks.push(check(high.water === 'below' && near(high.sigmaT, 20 * 0.5 + 10 * 1.0), 'GWS über der Sohle: σ′_t = 20·0.5 + 10·1.0'));
  const m = base();
  m.gws = 0.5;
  checks.push(check(computeFooting(m).warnings.some((w) => w.code === 'ftWaterAboveBase'), 'GWS über der Sohle: Hinweis Auftrieb'));
  const mid = at(2.5);
  checks.push(check(mid.water === 'within' && near(mid.gamma2, 15), 'GWS 1 m unter der Sohle, b′ = 2: γ₂ = 10 + 0.5·10 = 15'));
  const ob = overburden([{ nr: 1, id: 0, top: 0, bottom: 2, gamma: 18 }, { nr: 2, id: 1, top: 2, bottom: Infinity, gamma: 21 }], 3, 1, 1);
  checks.push(check(ob.parts.length === 3 && near(ob.effective, 18 + 8 + 11) && near(ob.total, 18 * 2 + 21), 'Überlagerung: GWS teilt Schicht 1, wirksam 18 + 8 + 11, total 57'));
  const lay = [{ nr: 1, top: 0, bottom: 2 }, { nr: 2, top: 2, bottom: Infinity }];
  checks.push(check(layerAt(lay, 2).nr === 2 && layerAt(lay, 1.99).nr === 1 && layerAt(lay, 50).nr === 2, 'Schicht an der Sohle: an der Grenze die untere'));
  return { title: 'Fundament: Grundwasser und Überlagerung', checks };
}

function settlementGroup() {
  const checks = [];
  const one = footingModel({ layers: [layer(0, 30, 19, 30, 0, 40)], footing: { shape: 'rect', b: 2.5, l: 5, t: 1, VG: 2000, zs: 7.5 } });
  const r1 = computeFooting(one);
  const s1 = r1.settlement;
  const js = settlementFactor(5, 2.5, 7.5);
  const p = 2000 / 12.5;
  checks.push(check(s1 && near(s1.Js, js, 1e-12) && near(s1.s, (p * 2.5 * js) / 40000, 1e-12), `ein Boden: s = p·b·J_s/M_E = ${f6(s1 && s1.sCm)} cm`));
  checks.push(check(near(s1.sCm, s1.s * 100) && near(s1.MEeq, 40), 's in cm, M_E,eq = M_E'));
  // gleiche Schichten geteilt = ein Boden
  const two = footingModel({ layers: [layer(0, 3, 19, 30, 0, 40), layer(1, 30, 19, 30, 0, 40)], footing: { shape: 'rect', b: 2.5, l: 5, t: 1, VG: 2000, zs: 7.5 } });
  const s2 = computeFooting(two).settlement;
  checks.push(check(s2 && s2.rows.length === 2 && near(s2.s, s1.s, 1e-12) && near(s2.rows[0].zBot, 2), 'zwei gleiche Schichten: dieselbe Setzung (ΔJ_s addieren sich)'));
  // weichere untere Schicht
  const soft = footingModel({ layers: [layer(0, 3, 19, 30, 0, 40), layer(1, 30, 19, 30, 0, 20)], footing: { shape: 'rect', b: 2.5, l: 5, t: 1, VG: 2000, zs: 7.5 } });
  const s3 = computeFooting(soft).settlement;
  const expected = (p * 2.5 / 1000) * (settlementFactor(5, 2.5, 2) / 40 + (settlementFactor(5, 2.5, 7.5) - settlementFactor(5, 2.5, 2)) / 20);
  checks.push(check(s3 && near(s3.s, expected, 1e-12) && s3.s > s1.s, 'weichere untere Schicht: s = p·b·Σ ΔJ_s/M_E'));
  checks.push(check(near(s3.MEeq, s3.Js / (s3.rows[0].dJs / 40 + s3.rows[1].dJs / 20), 1e-9), 'M_E,eq = J_s / Σ(ΔJ_s/M_E)'));
  // Aushubentlastung
  const net = footingModel({ layers: [layer(0, 30, 19, 30, 0, 40)], footing: { shape: 'rect', b: 2.5, l: 5, t: 1, VG: 2000, zs: 7.5, netPressure: true } });
  const sn = computeFooting(net).settlement;
  checks.push(check(sn && near(sn.p0, p - 19) && near(sn.s, s1.s * (p - 19) / p, 1e-12), 'Aushubentlastung: p₀ = p − γ·t'));
  const wet = footingModel({ gws: 0, layers: [layer(0, 30, 20, 30, 0, 40)], footing: { shape: 'rect', b: 2, l: 2, t: 2, VG: 800, zs: 4, netPressure: true } });
  const sw = computeFooting(wet).settlement;
  checks.push(check(sw && near(sw.p0, 200 - 2 * 10) && near(sw.sigmaRemoved, 20), 'GWS an OK Gelände: Aushubentlastung mit γ′ (p₀ = 200 − 10·2)'));
  const tiny = footingModel({ layers: [layer(0, 30, 19, 30, 0, 40)], footing: { shape: 'strip', b: 2, t: 3, VG: 50, zs: 4, netPressure: true } });
  const rt = computeFooting(tiny);
  checks.push(check(rt.settlement && rt.settlement.s === 0 && rt.warnings.some((w) => w.code === 'ftNetZero'), 'p − γ·t ≤ 0: keine Setzung, Hinweis'));
  // Streifen
  const strip = footingModel({ layers: [layer(0, 30, 19, 30, 0, 40)], footing: { shape: 'strip', b: 2, t: 1, VG: 300, zs: 6 } });
  const ss = computeFooting(strip).settlement;
  checks.push(check(ss && ss.a === Infinity && near(ss.Js, settlementFactor(Infinity, 2, 6), 1e-12) && near(ss.p, 150), 'Streifen: J_s mit a → ∞, p = V/b'));
  // fehlender M_E
  const noME = footingModel({ layers: [layer(0, 3, 19, 30, 0, 40), layer(1, 30, 19, 30, 0, null)], footing: { shape: 'rect', b: 2.5, l: 5, t: 1, VG: 2000, zs: 7.5 } });
  const rno = computeFooting(noME);
  checks.push(check(rno.ok && rno.settlement === null && rno.warnings.some((w) => w.code === 'ftSettlementNoME' && w.params.layer === 2), 'Schicht ohne M_E in der Einflusstiefe: keine Setzung, Hinweis'));
  const shallow = footingModel({ layers: [layer(0, 3, 19, 30, 0, 40), layer(1, 30, 19, 30, 0, null)], footing: { shape: 'rect', b: 2.5, l: 5, t: 1, VG: 2000, zs: 1.5 } });
  checks.push(check(computeFooting(shallow).settlement !== null, 'Schicht ohne M_E unter der Einflusstiefe stört nicht'));
  const ecc = footingModel({ layers: [layer(0, 30, 19, 30, 0, 40)], footing: { shape: 'rect', b: 2.5, l: 5, t: 1, VG: 2000, zs: 7.5, eb: 0.2 } });
  const re = computeFooting(ecc);
  checks.push(check(re.warnings.some((w) => w.code === 'ftSettlementEccentric') && near(re.settlement.p, p), 'Ausmitte: Setzung mittig auf der ganzen Fläche, Hinweis'));
  return { title: 'Fundament: Setzung', checks };
}

function errorsGroup() {
  const checks = [];
  const codes = (r) => r.errors.map((e) => e.code);
  const noLayer = computeFooting(footingModel({ layers: [] }));
  checks.push(check(!noLayer.ok && codes(noLayer).includes('ftNoLayer'), 'ohne Schicht: ftNoLayer'));
  const nothing = computeFooting(footingModel({ layers: [layer(0, 5, 18, 0, 0)] }));
  checks.push(check(!nothing.ok && codes(nothing).includes('ftNoStrength'), 'φ = 0 und c = 0 an der Sohle: ftNoStrength'));
  const outside = computeFooting(footingModel({ layers: [layer(0, 5, 18, 30, 0)], footing: { shape: 'strip', b: 2, eb: 1 } }));
  checks.push(check(!outside.ok && codes(outside).includes('ftResultantOutside'), 'e_b = b/2: ftResultantOutside'));
  const bad = computeFooting(footingModel({ layers: [layer(0, 5, 18, 30, 0)], footing: { b: -1, deltaR: 50, gammaR: 0 } }));
  checks.push(check(!bad.ok && ['b', 'deltaR', 'gammaR'].every((n) => bad.errors.some((e) => e.code === 'ftValueInvalid' && e.params.name === n)), 'ungültige Werte: ftValueInvalid je Feld'));
  const badLayer = computeFooting(footingModel({ layers: [layer(0, 5, 8, 70, -1, -3)] }));
  checks.push(check(['gamma', 'phi', 'c'].every((n) => badLayer.errors.some((e) => e.code === 'ftLayerInvalid' && e.params.name === n)), 'ungültige Schicht: ftLayerInvalid je Feld (γ < 10)'));
  const badME = computeFooting(footingModel({ layers: [layer(0, 5, 18, 30, 0, 0)] }));
  checks.push(check(badME.ok && badME.settlement === null, 'M_E = 0 sperrt die Tragfähigkeit nicht (zählt nur für die Setzung)'));
  const badMEs = computeFooting(footingModel({ layers: [layer(0, 5, 18, 30, 0, 0)], footing: { zs: 3 } }));
  checks.push(check(badMEs.ok && badMEs.warnings.some((w) => w.code === 'ftSettlementNoME'), 'M_E = 0 mit Setzung: Hinweis wie ohne M_E'));
  let threw = false;
  try {
    for (const junk of [null, undefined, 1, 'x', {}, { layers: 'x' }, { mode: 'footing', layers: [null, 5], footing: 7 }, { layers: [layer(0, NaN, 18, 30)], footing: { b: NaN } }]) computeFooting(junk);
  } catch (error) {
    threw = true;
  }
  checks.push(check(!threw, 'Unsinn im Modell wirft keine Ausnahme'));
  const empty = footingInput({ mode: 'footing', layers: [layer(0, 4, 19, 30)] });
  checks.push(check(empty.input && empty.input.shape === 'rect' && empty.input.b === 2 && empty.input.zs === null, 'fehlendes footing: Standardwerte'));
  return { title: 'Fundament: Fehler und Randfälle', checks };
}

function modelGroup() {
  const checks = [];
  const d = defaultFooting();
  checks.push(check(JSON.stringify(d) === JSON.stringify({ ...FOOTING_DEFAULTS }), 'defaultFooting() = FOOTING_DEFAULTS'));
  checks.push(check(emptyModel().footing && emptyModel().footing.shape === 'rect', 'leeres Modell hat footing'));
  const raw = { mode: 'footing', layers: [layer(0, 4, 19, 0, 30, 12)], footing: { shape: 'strip', b: '1,8', t: 0.8, VG: 250, zs: '', netPressure: true, gammaR: 1.1 } };
  const report = [];
  const m = sanitizeModel(raw, report);
  checks.push(check(m.mode === 'footing' && m.footing.shape === 'strip' && m.footing.b === 1.8 && m.footing.zs === null && m.footing.netPressure && m.footing.gammaR === 1.1 && report.length === 0,
    'sanitizeModel liest footing (Komma, leeres z_s, Haken, γ_R)'));
  const old = sanitizeModel({ mode: 'earth', layers: [] });
  checks.push(check(JSON.stringify(old.footing) === JSON.stringify(defaultFooting()), 'Stand ohne footing: Standardwerte'));
  const badShape = [];
  checks.push(check(sanitizeModel({ footing: { shape: 'round' } }, badShape).footing.shape === 'rect' && badShape.includes('footing.shape'), 'unbekannte Form: Rechteck, gemeldet'));
  const issues = inputIssues(sanitizeModel(raw));
  checks.push(check(issues.length === 0, 'φ = 0 ist im Modus Fundament erlaubt'));
  const bad = sanitizeModel({ mode: 'footing', layers: [layer(0, 4, 19, 61, 0)], footing: { b: 0, deltaR: 46, zs: 0, gammaQ: 20 } });
  const fields = inputIssues(bad).map((i) => i.field);
  checks.push(check(['layer.phi', 'footing.b', 'footing.deltaR', 'footing.zs', 'footing.gammaQ'].every((f) => fields.includes(f)), `Eingabeprüfung Fundament: ${fields.join(', ')}`));
  const strip = sanitizeModel({ mode: 'footing', layers: [layer(0, 4, 19, 30, 0)], footing: { shape: 'strip', l: -5, el: -1 } });
  checks.push(check(inputIssues(strip).length === 0, 'Streifen: l und e_l zählen nicht'));
  const noH = sanitizeModel({ mode: 'footing', H: -3, layers: [layer(0, 4, 19, 30, 0)] });
  checks.push(check(!inputIssues(noH).some((i) => i.field === 'H'), 'H zählt im Modus Fundament nicht'));
  const slope = sanitizeModel({ mode: 'slope', layers: [layer(0, 4, 19, 30, 0)], footing: { b: -5 } });
  checks.push(check(!inputIssues(slope).some((i) => String(i.field).startsWith('footing.')), 'andere Modi prüfen footing nicht'));
  return { title: 'Fundament: Datenmodell', checks };
}

function messagesGroup() {
  const checks = [];
  for (const lang of ['de', 'en']) {
    setLanguage(lang);
    for (const [code, fn] of Object.entries(MESSAGES)) {
      let text = '';
      try {
        text = fn({ layer: 2, base: 1, depth: 0.5, zone: 2.1, b: 2, l: 3, bEff: 1.6, lEff: 2, beta: 12, phiD: 27, E: 1200, R: 1100, name: 'b', value: -1, min: 0.1, max: 100, eb: 0.1, el: 0 }, { decimals: 2 });
      } catch (error) {
        text = '';
      }
      checks.push(check(typeof text === 'string' && text.length > 10 && !/undefined|NaN/.test(text), `${lang}: ${code}`));
    }
  }
  setLanguage('de');
  checks.push(check(message({ code: 'ftBelowRequired', params: { E: 1000.004, R: 1000 } }, { decimals: 2 }).includes('1000.004 > R_N,d = 1000.000'), 'E knapp über R: so viele Stellen, dass das Urteil sichtbar bleibt'));
  checks.push(check(message({ code: 'ftBelowRequired', params: { E: 498, R: 56.24, strip: true } }, { decimals: 2 }).includes('E_N,d = 498.00 kN/m > R_N,d = 56.24 kN/m')
    && message({ code: 'ftBelowRequired', params: { E: 1740, R: 1068.33, strip: false } }, { decimals: 2 }).includes('E_N,d = 1740.00 kN > R_N,d = 1068.33 kN'), 'E > R: Meldung mit Einheit wie Kopfzeile und Karte (Streifen kN/m, Rechteck kN)'));
  checks.push(check(message({ code: 'ftValueInvalid', params: { name: 'q', value: -2, min: 0, max: null } }).includes('grösser/gleich 0'), 'ohne Obergrenze: „grösser/gleich“'));
  return { title: 'Fundament: Meldungen', checks };
}
