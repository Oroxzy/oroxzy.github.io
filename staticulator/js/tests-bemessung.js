// Prüft die Bemessung (bemessung.js): Biegelinie gegen Lehrbuchformeln, Knicken nach SIA 263 / EN 1993-1-5 von Hand
// nachgerechnet, Musterlösungen aus dem Unterricht. Ohne Werte aus gekauften Tabellenwerken (der Vergleich mit
// SZS C4/C5 und den Holzbautabellen läuft privat im BeamSmith-Repo, tools/abgleich-tabellen.mjs).
import { solve, internalForces } from './statik.js';
import { deflection, steelColumn, steelAxis, timberColumn, steelBeam, timberBeam, maxSpan, kcTableRow, steelTension, timberTension, STEEL_GRADES, TIMBER, flatProfiles } from './bemessung.js';
import { PROFILES } from '../data/profiles.js';
import { profileRecord, sectionValues } from '../shared/steel-sections.js';
import { steelSectionSvg, timberSectionSvg } from '../shared/section-svg.js';
import { termsBox } from '../shared/design-terms.js';
import { renderDesignHtml, defaultDesign, sanitizeDesign, invalidFieldMessage, columnsSignature } from './design-ui.js';
import { numberIssue, fixed } from '../shared/format.js';
import { stepOutline, outlineErrors, texPieces, ratioText, proofTex } from '../shared/steps.js';
import { axialProofItems } from '../shared/column-steps.js';
import { segmented, eulerPicker } from '../shared/design-form.js';
import { upFixed, downFixed, spanStep } from '../shared/beam-steps.js';
import { beamOutlineChecks, timberBeamTableChecks } from '../shared/tests-beam.js';
import { columnOutlineChecks, tensionOutlineChecks } from '../shared/tests-column.js';
import { EXAMPLES } from './examples.js';

const profile = (name) => PROFILES.find((p) => p.n === name);
const near = (actual, expected, relative) => Math.abs(actual - expected) <= Math.abs(expected) * relative;

function beam(length, supports, loads) {
  const model = {
    axis: [{ x: 0, z: 0 }, { x: length, z: 0 }],
    supports: [{ name: 'A', type: 'fest', x: supports[0], z: null }, { name: 'B', type: 'rolle', x: supports[1], z: null }],
    loads,
    pivot: 'B',
  };
  const result = solve(model);
  return { result, forces: internalForces(result), xs: result.reactions.map((r) => r.x) };
}

function deflectionTests() {
  const checks = [];
  const EI = 1000;
  // Einfacher Balken, Gleichlast: w = 5 q L⁴ / (384 EI)
  let b = beam(6, [0, 6], [{ kind: 'q', dir: 'down', value: 10, x1: 0, x2: 6, name: '' }]);
  let w = deflection(b.forces, b.xs, EI);
  let expected = (5 * 10 * 6 ** 4) / (384 * EI);
  checks.push({ ok: near(w.max.w, expected, 0.001) && Math.abs(w.max.x - 3) < 0.01, text: `Gleichlast: w = ${(w.max.w * 1000).toFixed(2)} mm bei x = ${w.max.x.toFixed(2)} (soll ${(expected * 1000).toFixed(2)} mm bei 3.00)` });
  // Einzellast ausser Mitte: w_max = P b (L² − b²)^1.5 / (9 √3 L EI), b = kürzerer Abstand
  b = beam(5, [0, 5], [{ kind: 'F', dir: 'down', value: 20, x: 2, z: null, name: '' }]);
  w = deflection(b.forces, b.xs, EI);
  expected = (20 * 2 * (25 - 4) ** 1.5) / (9 * Math.sqrt(3) * 5 * EI);
  checks.push({ ok: near(w.max.w, expected, 0.001), text: `Einzellast ausser Mitte: w = ${(w.max.w * 1000).toFixed(2)} mm (soll ${(expected * 1000).toFixed(2)} mm)` });
  // Kragarm mit Endlast: w = P a² (L + a) / (3 EI)
  b = beam(8, [0, 6], [{ kind: 'F', dir: 'down', value: 10, x: 8, z: null, name: '' }]);
  w = deflection(b.forces, b.xs, EI);
  expected = (10 * 2 ** 2 * (6 + 2)) / (3 * EI);
  const tip = w.cantilevers[0];
  checks.push({ ok: !!tip && near(tip.w, expected, 0.001), text: `Kragarm Endlast: w = ${tip ? (tip.w * 1000).toFixed(2) : '–'} mm (soll ${(expected * 1000).toFixed(2)} mm)` });
  // Das Feld wird nur zwischen den Lagern gesucht: Bei Last nur am Kragarm biegt sich das Feld nach oben,
  // grösste Hebung bei x = l/√3 mit w = M·l²/(9√3·EI), M = P·a (Lehrbuch: Moment am Trägerende)
  const lift = (10 * 2 * 6 ** 2) / (9 * Math.sqrt(3) * EI);
  checks.push({ ok: w.max.w < 1e-9 && near(-w.maxUp.w, lift, 0.002) && Math.abs(w.maxUp.x - 6 / Math.sqrt(3)) < 0.01, text: `Feld neben dem Kragarm: Hebung ${(-w.maxUp.w * 1000).toFixed(2)} mm bei x = ${w.maxUp.x.toFixed(2)} m, keine Senkung im Feld (soll ${(lift * 1000).toFixed(2)} mm bei ${(6 / Math.sqrt(3)).toFixed(2)} m)` });
  // Gleichlast über Feld und Kragarm: Feldmaximum liegt im Feld, nicht an der Kragarmspitze
  b = beam(10, [0, 6], [{ kind: 'q', dir: 'down', value: 10, x1: 0, x2: 10, name: '' }]);
  w = deflection(b.forces, b.xs, EI);
  checks.push({ ok: w.max.x > 0 && w.max.x < 6 && w.cantilevers.length === 1 && w.cantilevers[0].x === 10, text: `Feld 6 m + Kragarm 4 m: Feldwert bei x = ${w.max.x.toFixed(2)} m (zwischen den Lagern), Kragarm getrennt bei x = 10 m` });
  // Kragarm, der sich innen stärker durchbiegt als am Ende (Feld 6 m mit q = 10, Kragarm 2 m mit q = 17.5 kN/m): von Hand
  // ab dem Lager w(u) = −θ u + q₂ (6 c² u² − 4 c u³ + u⁴) / (24 EI) mit θ = (90 − 70) / EI; grösster Betrag innen
  b = beam(8, [0, 6], [{ kind: 'q', dir: 'down', value: 10, x1: 0, x2: 6, name: '' }, { kind: 'q', dir: 'down', value: 17.5, x1: 6, x2: 8, name: '' }]);
  w = deflection(b.forces, b.xs, EI);
  const hand = (u) => (-20 * u + (17.5 * (6 * 4 * u * u - 4 * 2 * u ** 3 + u ** 4)) / 24) / EI;
  let inner = { w: 0, x: 0 };
  for (let k = 1; k <= 2000; k++) { const u = (2 * k) / 2000; if (Math.abs(hand(u)) > Math.abs(inner.w)) inner = { w: hand(u), x: u }; }
  const ci = w.cantilevers[0];
  checks.push({ ok: near(ci.w, inner.w, 0.002) && Math.abs(ci.x - 6 - inner.x) < 0.02 && Math.abs(hand(2)) < Math.abs(inner.w), text: `Kragarm innen stärker als am Ende: w = ${(ci.w * 1000).toFixed(2)} mm bei x = ${ci.x.toFixed(2)} m (von Hand ${(inner.w * 1000).toFixed(2)} mm bei ${(6 + inner.x).toFixed(2)} m, am Ende ${(hand(2) * 1000).toFixed(2)} mm)` });
  // Ort genau statt abgetastet (gleich wie BeamSmith Web): Übung 1 (Kragarm 2 m, Feld 6.5 m, vier Einzellasten und
  // q = 10 kN/m). Gegenrechnung: w(x) mit sehr feiner Simpson-Integration der Momentenlinie, Maximum im Feld bei
  // x = 5.3653 m (früher abgetastet 5.36, BeamSmith 5.37)
  const u1 = EXAMPLES.find((e) => e.title.startsWith('Übung 1')).model;
  const r1 = solve({ pivot: 'B', ...u1 });
  const f1 = internalForces(r1);
  const w1 = deflection(f1, r1.reactions.map((r) => r.x), EI);
  const n1 = 170000;
  const h1 = 8.5 / n1;
  let theta = 0;
  let wv = 0;
  const ws = [0];
  for (let k = 0; k < n1; k++) {
    const x = k * h1;
    const m0 = f1.valueAt(x + 1e-12).m;
    const mh = f1.valueAt(x + h1 / 2).m;
    const m1 = f1.valueAt(x + h1 - 1e-12).m;
    wv += theta * h1 - ((m0 + 2 * mh) / 6 / EI) * h1 * h1;
    theta -= ((m0 + 4 * mh + m1) / 6 / EI) * h1;
    ws.push(wv);
  }
  const wAt = (x) => ws[Math.round(x / h1)];
  const slope1 = (wAt(8.5) - wAt(2)) / 6.5;
  let fine = { w: 0, x: 0 };
  for (let k = Math.round(2 / h1); k <= n1; k++) { const value = ws[k] - wAt(2) - slope1 * (k * h1 - 2); if (value > fine.w) fine = { w: value, x: k * h1 }; }
  checks.push({ ok: near(w1.max.w, fine.w, 1e-6) && Math.abs(w1.max.x - fine.x) < 1e-4 && w1.max.x.toFixed(2) === '5.37', text: `Übung 1: w_Feld = ${(w1.max.w * 1000).toFixed(3)} mm bei x = ${w1.max.x.toFixed(4)} m, angezeigt 5.37 m (Gegenrechnung ${(fine.w * 1000).toFixed(3)} mm bei ${fine.x.toFixed(4)} m)` });
  return { title: 'Biegelinie', source: 'EI·w″ = −M gegen Lehrbuchformeln, genau wie der Rechenkern von BeamSmith Web', checks };
}

function columnTests() {
  const checks = [];
  // Handrechnung HEB 200 S235 um z, L_K = 4 m: λ_K = L_K / i_z, λ̄_K = λ_K / λ_E, Kurve c, χ genau (G-A2/G-R2)
  const heb = profile('HEB 200');
  const a = steelAxis(heb, 235, 4, 'z');
  const lam = (400 / heb.iz) / (Math.PI * Math.sqrt(210000 / 235));
  const phi = 0.5 * (1 + 0.49 * (lam - 0.2) + lam * lam);
  const chi = 1 / (phi + Math.sqrt(phi * phi - lam * lam));
  checks.push({ ok: a.curve === 'c' && a.cls === 1 && near(a.lambdaBar, lam, 1e-12) && near(a.chi, chi, 1e-12) && near(a.nRd, (chi * heb.A * 23.5) / 1.05, 1e-12), text: `HEB 200 S235 um z, L_K = 4 m: λ̄_K = ${lam.toFixed(3)}, Kurve c, χ = ${chi.toFixed(4)}, N_K,Rd = χ · A · f_y / γ_M1 = ${a.nRd.toFixed(0)} kN` });
  const ay = steelAxis(heb, 235, 4, 'y');
  checks.push({ ok: ay.curve === 'b' && steelAxis(profile('IPE 300'), 235, 4, 'y').curve === 'a' && steelAxis(profile('HEM 340'), 235, 4, 'y').curve === 'b', text: 'Knicklinien nach SIA 263 Figur 7: HEB 200 um y b, IPE 300 um y a, HEM 340 um y b ((h − t_f)/b = 1.09 ≤ 1.2)' });
  // Massgebende Achse und Nachweis
  const r = steelColumn({ profile: profile('HEB 160'), grade: 'S235', LkY: 4, LkZ: 4, Nd: 600 });
  checks.push({ ok: r.governing.axis === 'z' && near(r.nRd, 620, 0.005) && r.ok, text: `HEB 160, S235, L_K = 4 m, N_d = 600 kN: N_K,Rd = ${r.nRd.toFixed(0)} kN um ${r.governing.axis}, η = ${(r.eta * 100).toFixed(0)} %` });
  // Querschnittsklasse 4: HEA 1000 S235, Steg c = h − 2 t_f − 2 r = 868 mm, c/t = 52.6 > 42; A_eff nach EN 1993-1-5
  const hea = profile('HEA 1000');
  const k4 = steelColumn({ profile: hea, grade: 'S235', LkY: 4, LkZ: 4, Nd: 1 });
  const cw = 990 - 2 * 31 - 2 * 30;
  const lp = cw / 16.5 / (28.4 * 2);
  const rho = (lp - 0.22) / (lp * lp);
  const Aeff = hea.A - ((1 - rho) * cw * 16.5) / 100;
  checks.push({ ok: k4.cls === 4 && near(k4.y.Aeff, Aeff, 1e-9) && near(k4.y.nRd, (k4.y.chi * Aeff * 23.5) / 1.05, 1e-12) && k4.y.lambdaBar < k4.y.lambdaK / k4.y.lambdaE, text: `HEA 1000 S235 (Klasse 4): Steg c/t = ${(cw / 16.5).toFixed(1)}, ρ = ${rho.toFixed(3)}, A_eff = ${Aeff.toFixed(1)} von ${hea.A} cm², N_K,Rd,y = χ · A_eff · f_y / γ_M1 = ${k4.y.nRd.toFixed(0)} kN` });
  // Klasse 4 bei dünnwandigen Hohlprofilen (früher ohne C4-Reihe gar nicht berücksichtigt): RRK 300×6 S460
  const rrk = steelColumn({ profile: profile('RRK 300x6'), grade: 'S460', LkY: 3, LkZ: 3, Nd: 1 });
  checks.push({ ok: rrk.cls === 4 && rrk.eff.Aeff < 0.8 * rrk.eff.A && near(rrk.y.nRd, rrk.z.nRd, 1e-12), text: `RRK 300×6 S460 (Klasse 4): A_eff = ${rrk.eff.Aeff.toFixed(2)} von ${rrk.eff.A} cm², N_K,Rd (3 m) = ${rrk.nRd.toFixed(0)} kN` });
  // Profildaten: alle Werte aus der eigenen Rechnung (shared/steel-sections.js) und in sich stimmig
  const differ = PROFILES.filter((p) => { const v = profileRecord(p.n, 'cm'); return !v || Object.keys(v).some((key) => v[key] !== p[key]); });
  checks.push({ ok: differ.length === 0 && profile('HEM 160').tw === 14 && profile('HEA 1000').r === 30 && profile('IPE 750x134').r === 17, text: `Alle ${PROFILES.length} Profile aus der eigenen Rechnung (profileRecord, cm)${differ.length ? ` – abweichend: ${differ.slice(0, 3).map((p) => p.n).join(', ')}` : ''}; korrigierte Abmessungen HEM 160 t_w = 14 mm, HE 800–1000 r = 30 mm, IPE 750x134 r = 17 mm` });
  const inconsistent = PROFILES.filter((p) => Math.abs(Math.sqrt(p.Iy / p.A) / p.iy - 1) > 1e-4 || Math.abs(Math.sqrt(p.Iz / p.A) / p.iz - 1) > 1e-4);
  checks.push({ ok: inconsistent.length === 0, text: `Alle ${PROFILES.length} Profile: i = √(I/A) stimmt${inconsistent.length ? ` nicht bei ${inconsistent.map((p) => p.n).join(', ')}` : ''}` });
  // k_c-Ablesung: λ_rel auf zwei Stellen, ungerade Hundertstel auf die nächste Zeile
  const rowCases = [[1.3674, 1.38], [1.184, 1.18], [1.0234, 1.02], [1.031, 1.04], [2.493, 2.5], [1.355, 1.36]];
  const rowBad = rowCases.filter(([l, e]) => Math.abs(kcTableRow(l) - e) > 1e-9);
  checks.push({ ok: rowBad.length === 0, text: `k_c-Tabellenzeile: ${rowCases.map(([l]) => `${l} → ${kcTableRow(l).toFixed(2)}`).join(', ')}` });
  // Holz: Kontrolle der kc-Formel (lambda_rel ≤ 0.3 → kc = 1)
  const t = timberColumn({ material: TIMBER.GL24h, shape: 'rect', b: 200, h: 200, LkY: 0.5, LkZ: 0.5, Nd: 100 });
  checks.push({ ok: t.y.kc === 1 && near(t.nRd, TIMBER.GL24h.fc0d * 40000 / 1000, 1e-9), text: `GL24h 200×200, L_K = 0.5 m: k_c = ${t.y.kc}, N_K,Rd = ${t.nRd.toFixed(1)} kN` });
  return { title: 'Stütze (Knicken)', source: 'SIA 263 Figur 7, EN 1993-1-5 (wirksame Fläche), SIA 265', checks };
}

function beamDesignTests() {
  const checks = [];
  const r = steelBeam({ profile: profile('IPE 200'), grade: 'S235', Md: 40, Vd: 30, plastic: true });
  checks.push({ ok: near(r.mRd, (profile('IPE 200').Wply * 23.5) / 1.05 / 100, 1e-9) && near(r.mRd, 49.4, 0.002) && near(r.wErf, (40 * 100 * 1.05) / 23.5, 1e-6), text: `IPE 200, S235: M_Rd = W_pl,y · f_y / γ_M1 = ${r.mRd.toFixed(2)} kNm (soll 49.4), W_pl,erf(40 kNm) = ${r.wErf.toFixed(1)} cm³` });
  const t = timberBeam({ material: TIMBER.GL24h, b: 160, h: 400, Md: 50, Vd: 40 });
  checks.push({ ok: near(t.sigma, (50e6 * 6) / (160 * 400 ** 2), 1e-9) && near(t.tau, (1.5 * 40000) / (160 * 400), 1e-9), text: `GL24h 160×400: σ = ${t.sigma.toFixed(2)} N/mm², τ = ${t.tau.toFixed(3)} N/mm²` });
  // Querschnittsklasse bei Biegung um y (shared/beam-check.js, gleich in BeamSmith Web): W_pl nur bei Klasse 1/2.
  // HEA 260 S355: Flansch c/t = (260 − 7.5 − 48) / 2 / 12.5 = 8.18 > 10 ε = 8.14 → Klasse 3, elastisch mit der
  // Spannung in Flanschmitte wie SIA 263 und C5: W̄_y = I_y / ((h − t_f)/2) = 10 455 / 11.875 = 880.4 cm³,
  // M_Rd = 880.4 · 35.5 / 1.05 = 297.7 kNm (mit W_el,y wären es 282.8 kNm)
  const hea = profile('HEA 260');
  const c3 = steelBeam({ profile: hea, grade: 'S355', Md: 200, Vd: 50, plastic: true });
  const wBar = hea.Iy / ((hea.h - hea.tf) / 20);
  checks.push({ ok: c3.cls === 3 && c3.plastic === false && near(c3.wBar, wBar, 1e-12) && near(c3.mRd, (wBar * 35.5) / 1.05 / 100, 1e-9) && near(c3.mRd, 297.7, 0.0005) && c3.ok, text: `HEA 260 S355: Klasse 3 → elastisch mit W̄_y = I_y / ((h − t_f)/2) = ${wBar.toFixed(1)} cm³, M_Rd = ${c3.mRd.toFixed(1)} kNm (soll 297.7; mit W_el,y ${((hea.Wy * 35.5) / 1.05 / 100).toFixed(1)}, plastisch ${((hea.Wply * 35.5) / 1.05 / 100).toFixed(1)})` });
  // Klasse 4: RRW 400x10 S355 (Wand c/t = (400 − 30) / 10 = 37 > 42 ε = 34.2) – nicht nachgewiesen, nie automatisch gewählt
  const c4 = steelBeam({ profile: profile('RRW 400x10'), grade: 'S355', Md: 50, Vd: 20, plastic: true });
  const auto = PROFILES.filter((x) => x.f === 'RRW').sort((a, c) => a.g - c.g).find((x) => steelBeam({ profile: x, grade: 'S355', Md: 400, Vd: 50 }).ok);
  checks.push({ ok: c4.cls === 4 && c4.class4 && !c4.ok && c4.classEta > 1 && steelBeam({ profile: auto, grade: 'S355', Md: 400, Vd: 50 }).cls <= 3, text: `RRW 400x10 S355: Klasse 4 nicht erfüllt (c/t ${c4.classPart.ratio.toFixed(1)} > ${c4.classPart.limit.toFixed(1)}); leichtestes passendes RRW für 400 kNm: ${auto.n} (Klasse ${steelBeam({ profile: auto, grade: 'S355', Md: 400, Vd: 50 }).cls})` });
  return { title: 'Träger', source: 'Biegung und Schub', checks };
}

// Flachstahl und Blech als Träger (Profilreihe FL, Vollquerschnitt b × h, gleich wie BeamSmith Web)
function flatTests() {
  const checks = [];
  const flat = (b, h) => flatProfiles(b, h).find((p) => p.h === h);
  // Platte 1: Flachstahl 50 × 10 flach liegend: W_pl = 50 · 10² / 4 = 1250 mm³ = 1.25 cm³, A_v = A = 5 cm²
  // (EN 1993-1-1 6.2.6(3)h); S235: M_Rd = 1.25 · 23.5 / 1.05 = 27.98 kNcm, V_Rd = 5 · 23.5 / (√3 · 1.05) = 64.6 kN
  const p1 = flat(50, 10);
  const r1 = steelBeam({ profile: p1, grade: 'S235', Md: 0.2, Vd: 2 });
  checks.push({ ok: p1.n === 'FL 50/10' && near(r1.W, 1.25, 1e-12) && near(r1.mRd, (1.25 * 23.5) / 1.05 / 100, 1e-12) && near(r1.av, 5, 1e-12) && near(r1.vRd, (5 * 23.5) / (Math.sqrt(3) * 1.05), 1e-12) && r1.cls === 1 && r1.ok,
    text: `FL 50/10 S235: W_pl = ${r1.W.toFixed(3)} cm³, M_Rd = ${r1.mRd.toFixed(4)} kNm (soll 0.2798), A_v = A = ${r1.av.toFixed(2)} cm², V_Rd = ${r1.vRd.toFixed(1)} kN, Klasse ${r1.cls}` });
  // jede Stahlsorte: f_y 235, 275, 355, 420, 440 (S450, t ≤ 40 mm), 460
  const grades = Object.keys(STEEL_GRADES);
  const byGrade = grades.map((g) => [g, steelBeam({ profile: p1, grade: g, Md: 0.2, Vd: 0 })]);
  checks.push({ ok: grades.join(',') === 'S235,S275,S355,S420,S450,S460' && STEEL_GRADES.S450 === 440 && byGrade.every(([g, r]) => near(r.mRd, (1.25 * STEEL_GRADES[g]) / 10 / 1.05 / 100, 1e-12)),
    text: `FL 50/10 in jeder Güte: ${byGrade.map(([g, r]) => `${g} ${r.mRd.toFixed(3)}`).join(', ')} kNm` });
  // Platte 2: Blech 250 × 4: W_pl = 250 · 4² / 4 = 1000 mm³ = 1 cm³; S355: M_Rd = 35.5 / 1.05 = 33.81 kNcm
  const r2 = steelBeam({ profile: flat(250, 4), grade: 'S355', Md: 0.3, Vd: 0 });
  checks.push({ ok: near(r2.W, 1, 1e-12) && near(r2.mRd, 35.5 / 1.05 / 100, 1e-12) && r2.ok && !steelBeam({ profile: flat(250, 4), grade: 'S355', Md: 0.35, Vd: 0 }).ok,
    text: `Blech 250/4 S355: W_pl = ${r2.W.toFixed(3)} cm³, M_Rd = ${r2.mRd.toFixed(4)} kNm (soll 0.3381); M_d = 0.35 kNm reicht nicht` });
  // Dicke über 40 mm: f_y abgemindert (S355 bei t = 50 mm: 335 N/mm²), über 80 mm nicht geregelt (nie erfüllt)
  const thick = steelBeam({ profile: flat(100, 50), grade: 'S355', Md: 1, Vd: 0 });
  const tooThick = steelBeam({ profile: flat(100, 100), grade: 'S355', Md: 1, Vd: 0 });
  checks.push({ ok: thick.fy === 335 && thick.fyReduced && near(thick.mRd, ((100 * 50 * 50) / 4 / 1000) * 33.5 / 1.05 / 100, 1e-12) && tooThick.tooThick && !tooThick.ok,
    text: `FL 100/50 S355: f_y = ${thick.fy} N/mm² (t > 40 mm), FL 100/100: t > 80 mm nicht nachgewiesen` });
  checks.push({ ok: Math.max(...flatProfiles(200).map((p) => p.h)) === 80 && Math.max(...flatProfiles(50).map((p) => p.h)) === 500 && flatProfiles(50, 37).some((p) => p.h === 37),
    text: 'Höhen: b = 200 mm bis h = 80 mm (Dicke ≤ 80 mm), b = 50 mm bis 500 mm, h = 37 mm von Hand dabei' });
  // Bemessung: Breite b, Höhe automatisch bzw. von Hand; ohne b ein Hinweis; zu grosse Last „Kein Flachstahl reicht“
  const tables = { profiles: PROFILES };
  const design = (beam) => { const d = defaultDesign(); Object.assign(d.beam, { source: 'manual', family: 'FL', grade: 'S235', flatB: 50, flatH: null, M: 0.2, V: 2 }, beam); return renderDesignHtml(d, null, { tables }); };
  const auto = design({});
  const byHand = design({ flatH: 10, grade: 'S450' });
  const none = design({ M: 1000 });
  const noB = design({ flatB: null });
  const edge = design({ flatB: 10, flatH: 50, M: 0.5 });
  checks.push({ ok: auto.top.includes('FL 50/10') && auto.top.includes('Höhe automatisch') && !outlineErrors(stepOutline(auto.steps), true).length && auto.steps.includes('Vollquerschnitt'),
    text: 'FL, b = 50 mm, M_d = 0.2 kNm: kleinste passende Höhe FL 50/10 „Höhe automatisch“, Lösungsweg mit Vollquerschnitt ohne Formfehler' });
  checks.push({ ok: byHand.top.includes('FL 50/10 · S450') && !byHand.top.includes('Höhe automatisch') && byHand.top.includes('data-flat') && byHand.top.includes('Höhen bei b = 50 mm'),
    text: 'FL 50/10 S450 von Hand (Feld „Höhe h“): gewählt, Liste „Höhen bei b = 50 mm“ (Zeile setzt die Höhe)' });
  checks.push({ ok: none.top.includes('Kein Flachstahl reicht') && none.top.includes('Keine Höhe bis 500 mm reicht bei b = 50 mm') && noB.top.includes('Bitte die Breite b eingeben.') && edge.top.includes('hochkant (h/b = 5.0)'),
    text: 'M_d = 1000 kNm: „Kein Flachstahl reicht“ (bis h = 500 mm); ohne b ein Hinweis; FL 10/50 hochkant: Hinweis Kippen' });
  const kept = sanitizeDesign({ beam: { family: 'FL', grade: 'S450', flatB: 250, flatH: 4 }, column: { family: 'FL', grade: 'S420' } });
  checks.push({ ok: kept.beam.family === 'FL' && kept.beam.grade === 'S450' && kept.beam.flatB === 250 && kept.beam.flatH === 4 && kept.column.family === 'HEB' && kept.column.grade === 'S420',
    text: 'Gespeichert: Träger FL S450 b/h = 250/4 bleibt; Stütze ohne Flachstahl (HEB), S420 bleibt' });
  return { title: 'Flachstahl und Blech', source: 'EN 1993-1-1 6.2.5, 6.2.6(3)h, Tab. 3.1; gleich wie BeamSmith Web (shared/steel-sections.js flatRecord)', checks };
}

// Zugstab (Hänger): N_t,Rd = A · f_y / γ_M1 (Stahl), f_t,0,d · η_w · A (Holz)
function tensionTests() {
  const checks = [];
  const s = steelTension({ profile: profile('IPE 200'), grade: 'S235', Nd: 200 });
  checks.push({ ok: near(s.nRd, (profile('IPE 200').A * 23.5) / 1.05, 1e-9) && near(s.nRd, 637.9, 0.001) && near(s.aErf, (200 * 1.05) / 23.5, 1e-9) && s.ok, text: `IPE 200, S235, N_d = 200 kN Zug: N_t,Rd = ${s.nRd.toFixed(1)} kN (soll 637.9), A_erf = ${s.aErf.toFixed(2)} cm² (soll 8.94)` });
  const t = timberTension({ material: TIMBER.C24, b: 120, h: 220, Nd: 100 });
  checks.push({ ok: near(t.nRd, (8.5 * 120 * 220) / 1000, 1e-9) && near(t.eta, 100 / 224.4, 1e-9), text: `C24 120/220, N_d = 100 kN Zug: N_t,Rd = ${t.nRd.toFixed(1)} kN (soll 224.4 mit f_t,0,d = 8.5)` });
  const w = timberTension({ material: TIMBER.GL24h, shape: 'round', d: 200, Nd: 300, etaW: 0.8 });
  checks.push({ ok: near(w.nRd, (12.8 * 0.8 * Math.PI * 200 ** 2) / 4 / 1000, 1e-9) && w.ok, text: `GL24h Ø 200, η_w = 0.8: N_t,Rd = ${w.nRd.toFixed(1)} kN (soll ${((12.8 * 0.8 * Math.PI * 200 ** 2) / 4 / 1000).toFixed(1)})` });
  const all = Object.entries(TIMBER).filter(([, m]) => !(m.ft0d > 0 && m.ft0d < m.fmd));
  checks.push({ ok: all.length === 0, text: `f_t,0,d für alle Holzklassen vorhanden und kleiner als f_m,d${all.length ? `: fehlt bei ${all.map(([id]) => id).join(', ')}` : ''}` });
  return { title: 'Zugstab (Hänger)', source: 'SIA 263, SIA 265', checks };
}

export function runDesignTests() {
  return [deflectionTests(), columnTests(), beamDesignTests(), flatTests(), tensionTests(), sketchTests(), ...courseTests(), solutionFormTests(), sameOutlineTests(), sameColumnTests(), sameTensionTests(), formRebuildTests(), axialProofTests(), sharedHTests(), radioGroupTests(), requiredUpTests(), kcRowSourceTests(), beamSmithRound2Tests(), exactBucklingTests()];
}

// Trägernachweis: dieselben Schritte und Nachweiszeilen wie BeamSmith Web für dieselben Fälle (Erwartung in
// shared/tests-beam.js, gleich in beiden Apps), dazu die Holzwerte gegen die gemeinsame Tabelle
// Render-Funktionen der gemeinsamen Fälle (auch für die englischen Prüfungen, js/tests-english.js)
export function beamCaseRender(c, opts = {}) {
  const tables = { profiles: PROFILES };
  {
    const model = {
      axis: [{ x: 0, z: 0 }, { x: c.system.length, z: 0 }],
      supports: c.system.supports.map(([type, x], i) => ({ name: 'ABCDEF'[i], type, x, z: null })),
      loads: c.system.loads.map((l) => ({ kind: 'q', dir: 'down', value: l.q, x1: l.x1, x2: l.x2, name: '' })),
      pivot: 'B',
    };
    const result = solve(model);
    const d = defaultDesign();
    const x = c.design;
    Object.assign(d.beam, { gamma: x.gamma, limit: x.limit, qSpan: x.qSpan ?? null, source: x.source || 'system', M: x.M ?? null, V: x.V ?? null });
    if (x.material === 'steel') Object.assign(d.beam, { material: 'steel', family: x.family, grade: x.grade, plastic: x.plastic, profile: x.profile });
    else Object.assign(d.beam, { material: 'timber', timber: x.timber, b: x.b, h: x.h, exposure: x.exposure, lA: x.lA });
    return renderDesignHtml(d, { result, forces: result.ok ? internalForces(result) : null }, { tables, explain: !!opts.explain }).steps;
  }
}

function sameOutlineTests() {
  return { title: 'Trägernachweis: gleicher Lösungsweg wie BeamSmith Web', source: 'shared/tests-beam.js (erwartete Gliederung für beide Apps)', checks: [...beamOutlineChecks(beamCaseRender), ...timberBeamTableChecks(TIMBER)] };
}

// Stütze: dieselben Schritte, Bausteine und Formeln wie BeamSmith Web für dieselben Fälle (Erwartung in
// shared/tests-column.js, gleich in beiden Apps): N_d und L von Hand, Profil bzw. Holzquerschnitt von Hand gewählt
// Zugstab: gleicher Lösungsweg wie BeamSmith Web ab Schritt 2 (shared/tests-column.js). StatiCulator: das gezogene
// Lager 3 m unter der Achse (Zugstab aus der Skizze); das Profil von Hand gewählt
export function tensionCaseRender(c, opts = {}) {
  const tables = { profiles: PROFILES };
  {
    const model = {
      axis: [{ x: 0, z: 0 }, { x: c.system.length, z: 0 }],
      supports: c.system.supports.map(([type, x], i) => ({ name: 'ABCDEF'[i], type, x, z: 'ABCDEF'[i] === c.support ? -3 : null })),
      loads: c.system.loads.map((l) => (Number.isFinite(l.F)
        ? { kind: 'F', dir: 'down', value: l.F, x: l.x, z: null, name: '' }
        : { kind: 'q', dir: 'down', value: l.q, x1: l.x1, x2: l.x2, name: '' })),
      pivot: 'B',
    };
    const result = solve(model);
    const d = defaultDesign();
    const x = c.design;
    d.tab = 'column';
    Object.assign(d.column, { source: 'system', support: c.support, gamma: c.gamma });
    if (x.material === 'steel') Object.assign(d.column, { material: 'steel', family: x.family, grade: x.grade, profile: x.profile });
    else Object.assign(d.column, { material: 'timber', timber: x.timber, shape: 'rect', b: x.b, h: x.h, exposure: x.exposure });
    return renderDesignHtml(d, { result, forces: result.ok ? internalForces(result) : null }, { tables, explain: !!opts.explain }).steps;
  }
}

function sameTensionTests() {
  return { title: 'Zugstab: gleicher Lösungsweg wie BeamSmith Web', source: 'shared/tests-column.js (Schritte ab dem zweiten gleich in beiden Apps)', checks: tensionOutlineChecks(tensionCaseRender) };
}

export function columnCaseRender(c, opts = {}) {
  const tables = { profiles: PROFILES };
  {
    const result = solve({ ...beamModel(), pivot: 'B' });
    const d = defaultDesign();
    const x = c.design;
    d.tab = 'column';
    Object.assign(d.column, {
      source: 'direct', N: x.N, gamma: x.gamma ?? 1, L: x.L, euler: x.euler, beta: x.beta ?? null,
      zOwn: !!x.zOwn, Lz: x.Lz ?? null, eulerZ: x.eulerZ ?? 2, betaZ: x.betaZ ?? null,
    });
    if (x.material === 'steel') Object.assign(d.column, { material: 'steel', family: x.family, grade: x.grade, profile: x.profile });
    else Object.assign(d.column, { material: 'timber', timber: x.timber, shape: 'rect', b: x.b, h: x.h, exposure: x.exposure, kcTable: x.table });
    return renderDesignHtml(d, { result, forces: result.ok ? internalForces(result) : null }, { tables, explain: !!opts.explain }).steps;
  }
}

function sameColumnTests() {
  return { title: 'Stützennachweis: gleicher Lösungsweg wie BeamSmith Web', source: 'shared/tests-column.js (erwartete Schritte, Bausteine und Formeln für beide Apps)', checks: columnOutlineChecks(columnCaseRender) };
}
const beamModel = () => ({
  axis: [{ x: 0, z: 0 }, { x: 6, z: 0 }],
  supports: [{ name: 'A', type: 'fest', x: 0, z: null }, { name: 'B', type: 'rolle', x: 6, z: null }],
  loads: [{ kind: 'q', dir: 'down', value: 10, x1: 0, x2: 6, name: '' }],
});

// Lösungsweg der Bemessung: dieselbe Form wie in BeamSmith Web. Jeder Nachweis (Träger, Stütze, Zugstab in Stahl
// und Holz) als HTML ohne Browser: Schritte 1 … n lückenlos, jeder auch im Prüfungsmodus mit Inhalt, am Schluss
// „Nachweis“ mit  … < 1.0 ✓  bzw.  … > 1.0 ✕  passend zum Ergebniskopf.
function solutionFormTests() {
  const checks = [];
  const tables = { profiles: PROFILES };
  const lastOf = (model) => {
    const result = solve({ pivot: 'B', ...model });
    return { result, forces: result.ok ? internalForces(result) : null };
  };
  const example = (title) => EXAMPLES.find((e) => e.title.startsWith(title)).model;
  const field = example('Übung 5');
  const cantilevers = example('Lernaufgabe 2, Aufgabe 4');
  const columns = example('Lernaufgabe 4, Aufgabe 2');
  const hanger = example('Lernaufgabe 1, Aufgabe 3');
  // Stützen mit Horizontalkraft: Biegung aus A_x zum Vergleich, Kopf „⚠ Nur Knicken geprüft“
  const sway = { ...columns, supports: [{ name: 'A', type: 'fest', x: 3, z: -6 }, { name: 'B', type: 'rolle', x: 13, z: -5 }], loads: [...columns.loads, { kind: 'F', dir: 'right', value: 30, x: 0, z: null, name: 'H' }] };
  const cases = [
    ['Stahlträger (Biegung, Querkraft, Durchbiegung nicht erfüllt)', field, (d) => {}, 6],
    ['Stahlträger mit γ_F und Spannweite', field, (d) => { d.beam.gamma = 1.5; d.beam.qSpan = 20; }, 7],
    ['Stahlträger von Hand (ohne Durchbiegung)', field, (d) => { d.beam.source = 'manual'; d.beam.M = 80; d.beam.V = 40; }, 5],
    ['Stahlträger zu schwach', field, (d) => { d.beam.profile = 'IPE 200'; }, 6],
    ['Holzträger', field, (d) => { d.beam.material = 'timber'; }, 8],
    ['Holzträger mit Auflagerlänge (Querdruck nicht erfüllt)', field, (d) => { d.beam.material = 'timber'; d.beam.lA = 60; d.beam.exposure = 'partial'; }, 8],
    ['Holzträger mit Kragarmen', cantilevers, (d) => { d.beam.material = 'timber'; d.beam.b = 200; }, 8],
    ['Stahlstütze aus der Skizze', columns, (d) => { d.tab = 'column'; }, 7],
    ['Stahlstütze von Hand (HEB 200, 850 kN, 5 m)', columns, (d) => { d.tab = 'column'; d.column.source = 'direct'; d.column.N = 850; d.column.L = 5; d.column.profile = 'HEB 200'; }, 7],
    ['Stahlstütze zu schwach', columns, (d) => { d.tab = 'column'; d.column.profile = 'HEB 120'; }, 7],
    ['Stahlstütze Klasse 4 (IPE 600 S460, A_eff)', columns, (d) => { d.tab = 'column'; d.column.source = 'direct'; d.column.N = 1000; d.column.L = 4; d.column.family = 'IPE'; d.column.grade = 'S460'; d.column.profile = 'IPE 600'; }, 7],
    ['Stahlstütze Klasse 4 Hohlprofil (RRK 200x5 S460)', columns, (d) => { d.tab = 'column'; d.column.source = 'direct'; d.column.N = 500; d.column.L = 3; d.column.family = 'RRK'; d.column.grade = 'S460'; d.column.profile = 'RRK 200x5'; }, 7],
    ['Stahlstütze mit Horizontalkraft', sway, (d) => { d.tab = 'column'; d.column.support = 'A'; }, 8],
    ['Holzstütze', columns, (d) => { d.tab = 'column'; d.column.material = 'timber'; }, 7],
    ['Holzstütze rund, k_c nach Formel, bewittert', columns, (d) => { d.tab = 'column'; d.column.material = 'timber'; d.column.shape = 'round'; d.column.kcTable = false; d.column.exposure = 'partial'; }, 7],
    ['Holzstütze zu schwach', columns, (d) => { d.tab = 'column'; d.column.material = 'timber'; d.column.b = 100; d.column.h = 100; }, 7],
    ['Holzstütze mit Horizontalkraft', sway, (d) => { d.tab = 'column'; d.column.support = 'A'; d.column.material = 'timber'; }, 8],
    ['Zugstab Stahl', hanger, (d) => { d.tab = 'column'; }, 4],
    ['Zugstab Stahl zu schwach', hanger, (d) => { d.tab = 'column'; d.column.family = 'IPE'; d.column.profile = 'IPE 80'; d.column.gamma = 1.5; }, 4],
    ['Zugstab Holz', hanger, (d) => { d.tab = 'column'; d.column.material = 'timber'; }, 5],
  ];
  for (const [title, model, edit, count] of cases) {
    const d = defaultDesign();
    edit(d);
    const out = renderDesignHtml(d, lastOf(model), { tables });
    const outline = stepOutline(out.steps);
    const state = (out.top.match(/class="d-head (good|warn|bad)"/) || [])[1];
    // orange „⚠ Tragsicherheit erfüllt, Durchbiegung …“: nur die Durchbiegung ist nicht erfüllt (gleich wie BeamSmith Web)
    const slsWarn = state === 'warn' && out.top.includes('⚠ Tragsicherheit erfüllt, Durchbiegung');
    const good = state ? state === 'good' || (state === 'warn' && !slsWarn) : null;
    const errors = outlineErrors(outline, good);
    if (outline.steps.length !== count) errors.push(`${outline.steps.length} statt ${count} Schritte`);
    if (good === null) errors.push('Ergebniskopf fehlt');
    else if (!slsWarn && !out.top.includes(state === 'good' ? '✓ Nachweis erfüllt' : state === 'bad' ? '✕ Nachweis nicht erfüllt' : '⚠ Nur')) errors.push('Ergebniskopf ohne „✓ Nachweis erfüllt“, „✕ Nachweis nicht erfüllt“ bzw. „⚠ …“');
    if (slsWarn && outline.proofs.some((p) => p.rel === '>' && !/Durchbiegung/.test(p.label))) errors.push('oranger Kopf, obwohl nicht nur die Durchbiegung fehlt');
    if (slsWarn && !out.top.includes('data-sls-choose')) errors.push('oranger Kopf ohne Knopf „mit Durchbiegung wählen“');
    checks.push({ ok: !errors.length, text: `${title}: ${outline.steps.map((s) => `${s.number}. ${s.title}`).join(', ')} – ${outline.proofs.map((p) => `${p.label ? `${p.label} ` : ''}${p.value} ${p.rel} 1.0`).join('; ')}${errors.length ? ` (${errors.join('; ')})` : ''}` });
  }
  // Stütze mit Horizontalkraft: M_Rd im Schritt „Biegung aus A_x“, in der Nachweiszeile und im Kopf gleich gerundet
  // (abgerundet; der Schritt zeigte 107.8, Nachweis und Kopf 107.7 – Gegenprüfung 22.12.)
  {
    const dc = defaultDesign();
    dc.tab = 'column';
    dc.column.support = 'A';
    dc.column.profile = 'HEB 180'; // M_Rd = 107.75 kNm: gerundet 107.8, abgerundet 107.7
    const out = renderDesignHtml(dc, lastOf(sway), { tables });
    const inStep = [...out.steps.matchAll(/M_\{Rd\} = [^<]*?\\underline\{\\underline\{([\d.]+)\\,\\text\{kNm\}/g)].map((m) => m[1]);
    const inProof = [...out.steps.matchAll(/\\dfrac\{M_d\}\{M_\{Rd\}\} = \\dfrac\{[\d.]+\}\{([\d.]+)\}/g)].map((m) => m[1]);
    const mRd = inStep[0];
    checks.push({ ok: mRd === '107.7' && inStep.length === 1 && inProof.length > 0 && inProof.every((x) => x === mRd) && out.top.includes(mRd), text: `Stahlstütze mit Horizontalkraft: M_Rd im Schritt ${mRd || '–'} kNm, in der Nachweiszeile ${inProof.join('/') || '–'}, im Kopf ${out.top.includes(mRd) ? 'gleich' : 'anders'}` });
  }
  // Erklärmodus: dieselben Schritte, „Warum?“-Boxen dazu
  const d = defaultDesign();
  d.tab = 'column';
  const plainSteps = stepOutline(renderDesignHtml(d, lastOf(columns), { tables }).steps).steps.map((s) => s.title);
  const explained = renderDesignHtml(d, lastOf(columns), { tables, explain: true }).steps;
  const whyCount = (explained.match(/<details class="why">/g) || []).length;
  checks.push({ ok: JSON.stringify(stepOutline(explained).steps.map((s) => s.title)) === JSON.stringify(plainSteps) && whyCount >= 5, text: `Erklärmodus Stahlstütze: gleiche Schritte, ${whyCount} „Warum?“-Boxen` });
  // Stahlstütze von Hand, die leichteren Profile nur zu schlank (λ_K > 200, slenderLast schiebt sie nach hinten), ohne
  // Horizontalkraft: früher „gewählt wegen der Biegung“ und Absturz bei input.column.name (keine Stütze aus der Skizze)
  {
    const x = defaultDesign();
    x.tab = 'column';
    Object.assign(x.column, { material: 'steel', source: 'direct', family: 'HEM', N: 131.4, L: 5.21, euler: 1, profile: '' });
    let ok = false;
    let text;
    try {
      const out = renderDesignHtml(x, lastOf(columns), { tables });
      const name = (out.top.match(/HEM \d+/) || [])[0];
      ok = !!name && name !== 'HEM 100' && !out.steps.includes('wegen der Biegung') && stepOutline(out.steps).steps.length === 7;
      text = `${name || 'kein Profil'} automatisch, ohne „gewählt wegen der Biegung“`;
    } catch (e) {
      text = `Absturz: ${e.message}`;
    }
    checks.push({ ok, text: `Stahlstütze von Hand, leichtere Profile zu schlank (HEM, 131.4 kN, 5.21 m, Eulerfall 1): ${text}` });
  }
  // Keine Vergleiche „≤ … ✓“ mit Balken mehr in den Zwischenschritten, keine alten Seitentexte im Untertitel
  const all = cases.map(([, model, edit]) => { const x = defaultDesign(); edit(x); return renderDesignHtml(x, lastOf(model), { tables }).steps; }).join('');
  checks.push({ ok: !all.includes('d-check-line') && !all.includes('d-bar') && !all.includes('HBT S. 52</span></h3>') && !/sol-hint">[^<]*HBT 2021/.test(all), text: 'Zwischenschritte ohne Vergleichszeile und Balken, Seitenangaben als Marke statt im Untertitel' });
  // Was der Trägernachweis nicht abdeckt (Prüfrunde 12.12.): Normalkraft aus dem System (R-B1) und V_d > 0.5 · V_Rd am
  // Ort des Moments (R-B2) – Kopf gelb mit Satz, nie „✓ Nachweis erfüllt“; ohne beides grün wie bisher
  {
    const beam6 = (loads) => ({ axis: [{ x: 0, z: 0 }, { x: 6, z: 0 }], supports: [{ name: 'A', type: 'fest', x: 0, z: null }, { name: 'B', type: 'rolle', x: 6, z: null }], loads });
    const F = (value, x, dir = 'down') => ({ kind: 'F', dir, value, x, z: null, name: '' });
    const run = (model, edit = () => {}) => {
      const x = defaultDesign();
      x.beam.limit = 0;
      edit(x);
      const out = renderDesignHtml(x, lastOf(model), { tables });
      return { state: (out.top.match(/class="d-head (good|warn|bad)"/) || [])[1], top: out.top.replace(/<[^>]*>/g, ' ') };
    };
    const press = run(beam6([F(20, 3), F(400, 6, 'left')]));
    const pull = run(beam6([F(20, 3), F(400, 6, 'right')]));
    const wood = run(beam6([F(20, 3), F(400, 6, 'left')]), (x) => { x.beam.material = 'timber'; });
    const plain = run(beam6([F(20, 3)]));
    checks.push({ ok: press.state === 'warn' && /400\.0 kN Druck im Träger/.test(press.top) && !press.top.includes('✓ Nachweis erfüllt')
      && pull.state === 'warn' && /400\.0 kN Zug im Träger/.test(pull.top) && wood.state === 'warn' && /Druck im Träger/.test(wood.top) && plain.state === 'good',
      text: `Träger mit Normalkraft aus dem System: Druck „${press.state}“, Zug „${pull.state}“, Holz „${wood.state}“ (gelb mit „Normalkraft nicht nachgewiesen“), ohne Normalkraft „${plain.state}“` });
    const cantilever = { axis: [{ x: 0, z: 0 }, { x: 3.38, z: 0 }], supports: [{ name: 'A', type: 'fest', x: 0, z: null }, { name: 'B', type: 'rolle', x: 3, z: null }], loads: [F(260, 3.38)] };
    const mv = run(cantilever, (x) => { x.beam.profile = 'IPE 270'; });
    const mvBig = run(cantilever, (x) => { x.beam.profile = 'IPE 400'; });
    const manual = run(beam6([F(20, 3)]), (x) => { Object.assign(x.beam, { source: 'manual', M: 90, V: 200, profile: 'IPE 270' }); });
    checks.push({ ok: mv.state === 'warn' && mv.top.includes('Interaktion von Biegung und Querkraft ist hier nicht nachgewiesen') && /x = 3\.00 m/.test(mv.top)
      && mvBig.state === 'good' && manual.state === 'warn' && manual.top.includes('an derselben Stelle'),
      text: `IPE 270, F = 260 kN am Kragarm (V_d = 260 kN > 0.5 · V_Rd = 143 kN bei M_d): „${mv.state}“; IPE 400 (V_d < 0.5 · V_Rd): „${mvBig.state}“; von Hand V_d = 200 kN: „${manual.state}“` });
  }
  // Was nicht nachgewiesen ist (R-A6), in jeder Stufe sichtbar: im Kopf und als Angabe (sol-given, bleibt in „Prüfung“)
  // im Nachweis-Schritt – Stahl Kippen, Holz mit Durchbiegung dazu Kriechen
  {
    const scope = (edit) => {
      const x = defaultDesign();
      edit(x.beam);
      const out = renderDesignHtml(x, lastOf(field), { tables }, { exam: true });
      const last = out.steps.split('<section').pop();
      return { top: out.top, proof: last };
    };
    const steel = scope(() => {});
    const wood = scope((b) => { b.material = 'timber'; b.sls = true; });
    const given = (html, text) => new RegExp(`<p class="sol-note sol-given">${text}`).test(html);
    checks.push({ ok: steel.top.includes('Nicht nachgewiesen: Kippen (Druckgurt seitlich gehalten angenommen).') && given(steel.proof, 'Nicht nachgewiesen: Kippen')
      && wood.top.includes('und Kriechen (Durchbiegung ohne Kriechen)') && given(wood.proof, 'Nicht nachgewiesen: Kippen \\(Träger seitlich gehalten angenommen\\) und Kriechen'),
      text: 'Träger: „Nicht nachgewiesen: Kippen …“ (Holz mit Durchbiegung: „… und Kriechen“) im Kopf und als Angabe im Nachweis' });
  }
  // Stütze über der Schlankheitsgrenze (R-B5): Kopf gelb mit „zu schlank“, nicht „✓ Nachweis erfüllt“ – Stahl λ_K > 200,
  // Holz λ > 150; schlanke, aber zulässige Stütze bleibt grün
  {
    const col = (edit) => {
      const x = defaultDesign();
      x.tab = 'column';
      Object.assign(x.column, { source: 'direct', gamma: 1 });
      edit(x.column);
      const top = renderDesignHtml(x, lastOf(columns), { tables }).top;
      return { state: (top.match(/class="d-head (good|warn|bad)"/) || [])[1], text: top.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ') };
    };
    const steel = col((c) => Object.assign(c, { N: 20, L: 8, profile: 'HEB 100' }));
    const steelOk = col((c) => Object.assign(c, { N: 20, L: 3, profile: 'HEB 100' }));
    const wood = col((c) => Object.assign(c, { material: 'timber', N: 5, L: 8, b: 100, h: 100 }));
    const woodOk = col((c) => Object.assign(c, { material: 'timber', N: 5, L: 3, b: 100, h: 100 }));
    checks.push({ ok: steel.state === 'warn' && /zu schlank \(λ K = 316 &gt; 200\)/.test(steel.text) && !steel.text.includes('Nachweis erfüllt')
      && wood.state === 'warn' && /λ = 277 &gt; 150: zu schlank/.test(wood.text) && steelOk.state === 'good' && woodOk.state === 'good',
      text: `Stütze zu schlank: HEB 100, 8 m „${steel.state}“, Holz 100/100, 8 m „${wood.state}“; HEB 100, 3 m „${steelOk.state}“, Holz 100/100, 3 m „${woodOk.state}“` });
  }
  // Träger von Hand, V_d leer (R-B6): Meldung statt still 0 mit „Querkraft ✓“
  {
    const x = defaultDesign();
    Object.assign(x.beam, { source: 'manual', M: 80, V: null });
    const out = renderDesignHtml(x, lastOf(field), { tables });
    const html = typeof out === 'string' ? out : `${out.top || ''}${out.steps || ''}`;
    checks.push({ ok: html.includes('Bitte die Querkraft V<sub>d</sub> eingeben') && !html.includes('Nachweis erfüllt'),
      text: 'Träger von Hand, V_d leer: Meldung „Bitte die Querkraft V_d eingeben (0, wenn es keine gibt)“' });
  }
  // E · I mit Einheitenfaktor (R-B8): die Zeile geht mit den gezeigten Zahlen auf (kNcm² · 10⁻⁴, Nmm² · 10⁻⁹)
  {
    const lines = (edit) => {
      const x = defaultDesign();
      x.beam.sls = true;
      edit(x.beam);
      const steps = renderDesignHtml(x, lastOf(field), { tables }).steps;
      return [...steps.matchAll(/<code>([^<]*E(?:_\{0,mean\})? \\cdot I[^<]*)<\/code>/g)].map((m) => m[1].replace(/&amp;/g, '&'));
    };
    const steel = lines(() => {});
    const wood = lines((b) => { b.material = 'timber'; });
    const sOk = steel.length === 1 && steel[0].includes('10^{-4}');
    const wOk = wood.length === 1 && wood[0].includes('10^{-9}');
    checks.push({ ok: sOk && wOk, text: `E · I mit Einheitenfaktor: Stahl „${steel[0] || '–'}“, Holz „${wood[0] || '–'}“` });
  }
  // Durchbiegung: Richtung und Ort dürfen unter den Wert rutschen (U5), sonst am Handy rechts abgeschnitten
  {
    const x = defaultDesign();
    x.beam.sls = true;
    // Übung 1 hat einen Kragarm (w nach oben), Übung 5 nur Feld
    const steps = renderDesignHtml(x, lastOf(example('Übung 1')), { tables }).steps + renderDesignHtml(x, lastOf(field), { tables }).steps;
    const rows = [...steps.matchAll(/<code>(w_\{\\text\{[^<]*)<\/code>/g)].map((m) => m[1].replace(/&amp;/g, '&'));
    const parts = rows.map((src) => texPieces(src));
    const cant = parts.find((ps) => ps.some((piece) => /nach (oben|unten)/.test(piece.tex)));
    const ok = rows.length >= 1 && parts.every((ps) => ps.some((piece) => piece.glue && /^\{?\(x =/.test(piece.tex)))
      && !!cant && cant.some((piece) => piece.glue && /^\\text\{nach (oben|unten)\}$/.test(piece.tex));
    checks.push({ ok, text: `Durchbiegung: Zeile bricht vor Richtung und Ort um (${parts.map((ps) => ps.length).join(', ')} Teile)` });
  }
  // Nur die Durchbiegung fehlt (U4): grosse Zahl und „… massgebend“ wie die Spalte η der Profilliste, Text „nicht erfüllt“
  {
    const x = defaultDesign();
    x.beam.sls = false;
    const out = renderDesignHtml(x, lastOf(field), { tables }).top;
    const big = (out.match(/class="d-eta [a-z]+">([\d.]+) %/) || [])[1];
    const said = (out.match(/Durchbiegung nicht erfüllt \(([\d.]+) %\)/) || [])[1];
    checks.push({ ok: !!big && big === said && out.includes('Durchbiegung massgebend') && out.includes('class="d-head warn"'),
      text: `Stahlträger, nur die Durchbiegung fehlt: Kopf „${big} %“, „Durchbiegung nicht erfüllt (${said} %)“, Durchbiegung massgebend` });
  }
  // Ungültiges Feld: Meldung nennt Feld und Wert, sagt den Grund und was zu tun ist (früher „(rot markiert). keine
  // gültige Zahl.“ ohne Wert und Abhilfe)
  {
    const word = invalidFieldMessage('Höhe h', 'abc', numberIssue('abc', 'mm'), 'number');
    const unit = invalidFieldMessage('Höhe h', '16 kN', numberIssue('16 kN', 'mm'), 'number');
    const range = invalidFieldMessage('Länge L', '0', 'Bitte eine Zahl grösser als 0 und höchstens 1000000 eingeben', 'range');
    const plainText = (html) => html.replace(/<[^>]*>/g, '');
    const ok = plainText(word) === '„Höhe h“: „abc“ ist ungültig (rot markiert) – keine gültige Zahl. Bitte eine Zahl eintragen, z. B. 2.5 (Komma oder Punkt).'
      && plainText(unit).includes('„16 kN“ ist ungültig (rot markiert) – Einheit passt nicht: erwartet mm. Bitte')
      && plainText(range) === '„Länge L“: „0“ ist ungültig (rot markiert). Bitte eine Zahl grösser als 0 und höchstens 1000000 eingeben.';
    checks.push({ ok, text: `Ungültiges Feld der Bemessung: ${plainText(word)} | ${plainText(unit)} | ${plainText(range)}` });
  }
  // Erklärtexte verweisen auf die Tabelle „Profilliste“ (so heisst sie über der Tabelle), nicht auf „Profilreihe“ (das
  // ist die Auswahl IPE, HEB …)
  {
    const texts = [[field, (x) => {}], [columns, (x) => { x.tab = 'column'; }], [sway, (x) => { x.tab = 'column'; x.column.support = 'A'; }]]
      .map(([model, edit]) => { const x = defaultDesign(); edit(x); return renderDesignHtml(x, lastOf(model), { tables, explain: true }).steps; }).join('');
    const wrong = texts.match(/Profilreihe oben|„Profilreihe“|In der Profilreihe/g) || [];
    checks.push({ ok: !wrong.length && (texts.match(/Profilliste/g) || []).length >= 2, text: `Erklärmodus Träger und Stütze: Verweise auf die Tabelle heissen „Profilliste“${wrong.length ? ` – noch ${wrong.length}× „Profilreihe“` : ''}` });
  }
  // Stütze mit Horizontalkraft: «M_Rd = W · f_y / γ_M1 = … kNcm» geht mit den gezeigten Zahlen auf (früher aus dem
  // ungerundeten W, z. B. 827.1 · 23.5 / 1.05 = 18510 statt 18511)
  {
    let lines = 0;
    const wrong = [];
    for (const H of [5, 30, 80]) for (const family of ['HEA', 'HEB', 'HEM', 'IPE']) for (const grade of ['S235', 'S355']) {
      const x = defaultDesign();
      x.tab = 'column';
      Object.assign(x.column, { support: 'A', family, grade });
      const model = { ...sway, loads: [...columns.loads, { kind: 'F', dir: 'right', value: H, x: 0, z: null, name: 'H' }] };
      const steps = renderDesignHtml(x, lastOf(model), { tables }).steps;
      for (const m of steps.matchAll(/= \\dfrac\{([\d.]+) \\cdot ([\d.]+)\}\{([\d.]+)\} = ([\d.]+)\\,\\text\{kNcm\}/g)) {
        lines++;
        if (Math.round((Number(m[1]) * Number(m[2])) / Number(m[3])) !== Number(m[4])) wrong.push(`${family} ${grade} H = ${H}: ${m[1]} · ${m[2]} / ${m[3]} ≠ ${m[4]}`);
      }
    }
    checks.push({ ok: lines >= 20 && !wrong.length, text: `Stütze mit Horizontalkraft: ${lines} Zeilen «M_Rd = W · f_y / γ_M1 = … kNcm» gehen mit den gezeigten Zahlen auf${wrong.length ? ` – falsch: ${wrong.slice(0, 3).join('; ')}` : ''}` });
  }
  return { title: 'Lösungsweg der Bemessung: Form', source: 'shared/steps.js (stepOutline, outlineErrors), design-ui.js (renderDesignHtml)', checks };
}

// Musterlösungen aus dem Unterricht (Baustatik, Bauschule): Knicken Stahl und Holz, Lernaufgaben LA-3/LA-4 und
// Skript 2.4. Toleranz 1 %: Die Lösungen runden Zwischenwerte und lesen Tabellen ab.
// Stützenformular (Abnahme AR-1): derselbe Schlüssel beim Aufbauen und beim Vergleichen, sonst baut jede Eingabe das
// Formular neu auf und getippte Werte gehen verloren. Neu aufgebaut wird nur, wenn ein Stab dazukommt, wegfällt oder
// zwischen Druck und Zug wechselt.
// Abnahme BR-3, BR-4: Die k_c-Zeile folgt dem gezeigten λ_rel (drei Stellen → zwei Stellen → Zeile, Schritt 0.02), und
// die Quellenmarken sagen, was gilt: k_c ist an der Tabellenzeile selbst gerechnet, f_c,90,d ein Festwert.
function kcRowSourceTests() {
  const checks = [];
  const same = (text, got, want) => checks.push({ ok: got === want, text: `${text}: ${got}${got === want ? '' : ` statt ${want}`}` });
  same('λ_rel 1.14489 (gezeigt 1.145 → 1.15) → Zeile', kcTableRow(1.14489), 1.16);
  same('λ_rel 1.1444 (gezeigt 1.144 → 1.14) → Zeile', kcTableRow(1.1444), 1.14);
  same('λ_rel 1.13 → Zeile', kcTableRow(1.13), 1.14);
  let bad = 0;
  for (let l = 0.3; l < 3; l += 0.000731) {
    const shown2 = Math.round(Number(fixed(l, 3)) * 100 + 1e-7) / 100;
    if (kcTableRow(l) + 1e-9 < shown2) bad++;
  }
  checks.push({ ok: bad === 0, text: `3700 Werte λ_rel: die Zeile ist nie kleiner als das gezeigte, auf zwei Stellen gerundete λ_rel (${bad} darunter)` });
  const tables = { profiles: PROFILES };
  const column = columnCaseRender({ design: { material: 'timber', timber: 'C24', b: 140, h: 240, N: 150, L: 3, euler: 2, exposure: 'dry', table: true } });
  const kcRow = column.split('sol-with-src').find((x) => /k_\{c[^}]*\}\([0-9.]+\) = /.test(x) && /Zeile/.test(x)) || '';
  const kcTitle = (kcRow.match(/class="sol-src" title="([^"]*)"/) || [])[1] || '';
  checks.push({ ok: kcTitle.startsWith('Zum Nachschlagen (Wert selbst gerechnet)'), text: `k_c an der Tabellenzeile: Hinweis „${kcTitle.slice(0, 50)}…“ (soll „Zum Nachschlagen (Wert selbst gerechnet) …“)` });
  checks.push({ ok: column.includes('Massgebend ist das genau gerechnete k<sub>c</sub>') && !column.includes('aus der Tabelle abgelesen') && !column.includes('wie aus der Tabelle, Wert selbst gerechnet'), text: 'Tabellenzeile nur zur Erklärung: Hinweis „Massgebend ist das genau gerechnete k_c“ (G-A2/G-R2), nicht „aus der Tabelle abgelesen“' });
  const d = defaultDesign();
  Object.assign(d.beam, { source: 'system', material: 'timber' });
  const result = solve({ ...beamModel(), pivot: 'B' });
  const beam = renderDesignHtml(d, { result, forces: internalForces(result) }, { tables }).steps;
  const fc90 = (beam.match(/f<sub>c,90,d<\/sub> = [^<]*N\/mm² \(Festwert[^]*?class="sol-src" title="([^"]*)"/) || [])[1];
  checks.push({ ok: !!fc90 && !fc90.includes('selbst gerechnet'), text: `f_c,90,d (Festwert SIA 265): Hinweis ohne „selbst gerechnet“ („${(fc90 || 'Zeile fehlt').slice(0, 50)}“)` });
  return { title: 'Bemessung: k_c-Zeile nach dem gezeigten λ_rel, Quellenmarken beim Holz (Abnahme BR-3, BR-4)', source: 'shared/column-check.js (kcTableRow), shared/column-steps.js, shared/beam-steps.js', checks };
}

// Erforderliche Werte aufgerundet (BeamSmith G-R3/G-A1): ein Mindestwert wird in der Anzeige nie kleiner
function requiredUpTests() {
  const checks = [];
  const same = (text, got, want) => checks.push({ ok: got === want, text: `${text}: ${got}${got === want ? '' : ` statt ${want}`}` });
  same('A_v,erf 2.9022 cm²', upFixed(2.9022, 2), '2.91');
  same('A_erf 0.2516 cm²', upFixed(0.2516, 2), '0.26');
  same('h_M 503.115 mm', upFixed(503.115, 1), '503.2');
  same('Genau 2.90 bleibt 2.90 (keine Rundung nach oben aus Rechenrauschen)', upFixed(2.9000000000001, 2), '2.90');
  same('Flachstahl: drei geltende Ziffern, 0.04321 cm³', upFixed(0.04321, 1, 3), '0.0433');
  // Abnahme BR-1: Widerstände abgerundet (V_Rd 98.75 kN → 98.7, im Kopf 98; M_Rd 19.77 → 19.7; N_K,Rd 501.54 → 501)
  same('V_Rd 98.75 kN, eine Stelle', downFixed(98.75, 1), '98.7');
  same('V_Rd 98.75 kN im Kopf (ganze kN)', downFixed(98.75, 0), '98');
  same('M_Rd 19.77 kNm', downFixed(19.77, 1), '19.7');
  same('N_K,Rd 501.54 kN in der Profilliste', downFixed(501.54, 0), '501');
  same('Genau 98.70 bleibt 98.7 (kein Abrunden aus Rechenrauschen)', downFixed(98.69999999999, 1), '98.7');
  let wrong = 0;
  for (let v = 0.013; v < 2000; v *= 1.0137) for (const d of [0, 1, 2]) if (Number(downFixed(v, d)) > v + 1e-9 || Number(upFixed(v, d)) < v - 1e-9) wrong++;
  checks.push({ ok: wrong === 0, text: `Rund 1700 Werte je 0, 1, 2 Stellen: abgerundet nie grösser, aufgerundet nie kleiner als gerechnet (${wrong} falsch)` });
  const d = defaultDesign();
  Object.assign(d.beam, { source: 'manual', material: 'steel', family: 'IPE', grade: 'S235', M: 10, V: 38.9 });
  const html = renderDesignHtml(d, null, { tables: { profiles: PROFILES } }).steps;
  const line = (html.match(/A_\{v,(?:erf|req)\} = [^<]*/) || [''])[0];
  checks.push({ ok: /\\approx 3\.02\b/.test(line), text: `IPE, V_d = 38.90 kN: A_v,erf = 38.9 · 1.05 · √3 / 23.5 = 3.0105 → „≈ 3.02“ (${line.slice(-40) || 'Zeile fehlt'})` });
  // G-A4: neben M_Rd und V_Rd (nach SIA 263 gerechnet, die C5-Tabelle rundet ab) steht „vgl.“ vor der Seite
  const rows = html.split('sol-with-src');
  const srcOf = (name) => {
    const row = rows.find((x) => x.includes(`${name}_{Rd} = \\dfrac`));
    return row ? (row.match(/class="sol-src"[^>]*>([^<]*)</) || [])[1] : null;
  };
  for (const name of ['M', 'V']) {
    const got = srcOf(name);
    checks.push({ ok: !!got && got.startsWith('vgl. C5'), text: `${name}_Rd: Quellenangabe „${got}“ (soll „vgl. C5 …“)` });
  }
  const section = (html.match(/Profilwerte[^]*?class="sol-src"[^>]*>([^<]*)</) || [])[1] || '';
  checks.push({ ok: !!section && !section.startsWith('vgl.'), text: `Profilwerte: Seite ohne „vgl.“ („${section}“)` });
  return { title: 'Bemessung: erforderliche Werte aufgerundet (BeamSmith G-A1)', source: 'shared/beam-steps.js (upFixed), shared/column-steps.js', checks };
}

// Radiogruppen (BeamSmith G-U12): ein Tab-Stopp je Gruppe, der gewählte Knopf; ohne Wahl der erste. Die Pfeiltasten
// (onRadioKey in shared/design-form.js) sind im Browser nachgeprüft: → wählt den nächsten Werkstoff, der Fokus bleibt
function radioGroupTests() {
  const checks = [];
  const order = (html) => [...html.matchAll(/<button[^>]*>/g)].map((m) => `${(m[0].match(/data-value="([^"]*)"/) || [])[1]}:${(m[0].match(/tabindex="(-?\d)"/) || [])[1]}`).join(' ');
  const same = (text, got, want) => checks.push({ ok: got === want, text: `${text}: ${got}${got === want ? '' : ` statt ${want}`}` });
  same('Werkstoff Stahl gewählt', order(segmented('column.material', [['steel', 'Stahl'], ['timber', 'Holz']], 'steel')), 'steel:0 timber:-1');
  same('Holz gewählt', order(segmented('column.material', [['steel', 'Stahl'], ['timber', 'Holz']], 'timber')), 'steel:-1 timber:0');
  same('Nichts gewählt: der erste ist Tab-Stopp', order(segmented('x', [['a', 'A'], ['b', 'B']], null)), 'a:0 b:-1');
  same('Eulerfälle, Fall 2 gewählt', order(eulerPicker('column.euler', 2)), '1:-1 2:0 3:-1 4:-1');
  // G-R11: g_k, q_k sind am Träger Streckenlasten (kN/m), bei der Stütze aus Einzugsfläche Flächenlasten (kN/m²)
  const box = termsBox('<annotation encoding="application/x-tex">N_d = (1.35 \\cdot g_k + 1.5 \\cdot q_k) \\cdot A_E</annotation>', new Set());
  checks.push({ ok: /Streckenlast in kN\/m,/.test(box) && /Flächenlast in kN\/m²/.test(box), text: 'Begriffe zu g_k, q_k: „als Streckenlast in kN/m, als Flächenlast in kN/m²“ (BeamSmith G-R11)' });
  return { title: 'Bemessung: Radiogruppen mit einem Tab-Stopp und Pfeiltasten (BeamSmith G-U12)', source: 'shared/design-form.js (segmented, eulerPicker, onRadioKey)', checks };
}

// Zwei Festlager mit waagrechter Last (Abnahme AR-2): H steht ganz in einem Lager; die Stütze am anderen Festlager
// ist nur unter dieser Annahme nachgewiesen und bekommt einen gelben Kopf mit Hinweis statt „✓ Nachweis erfüllt“
function sharedHTests() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const tables = { profiles: PROFILES };
  const base = JSON.parse(JSON.stringify(EXAMPLES.find((e) => e.id === 'la4a2').model));
  const top = (model, support) => {
    const d = defaultDesign();
    d.tab = 'column';
    Object.assign(d.column, { source: 'system', support, gamma: 1, material: 'steel', family: 'HEB', grade: 'S235' });
    const result = solve(model);
    return { html: renderDesignHtml(d, { result, forces: internalForces(result) }, { tables }).top, result };
  };
  const withH = JSON.parse(JSON.stringify(base));
  withH.loads.push({ kind: 'F', dir: 'right', value: 20, x: 7, name: 'H' });
  const b = top(withH, 'B');
  const a = top(withH, 'A');
  const hIn = b.result.hAssumedIn;
  const hMissing = (html) => /H-Anteil nicht erfasst/.test(html);
  const yellow = (html) => /d-head[^"]*\bwarn\b|class="[^"]*warn/.test(html);
  add(hIn && hMissing(hIn === 'A' ? b.html : a.html), `H ganz in Lager ${hIn}: die Stütze am anderen Festlager meldet „H-Anteil nicht erfasst“`);
  add(yellow(hIn === 'A' ? b.html : a.html), 'Ihr Kopf ist gelb (erfüllt nur unter Annahme), nicht grün');
  add(!hMissing(hIn === 'A' ? a.html : b.html), `Die Stütze an Lager ${hIn} (mit H) ohne diesen Hinweis`);
  add(!hMissing(top(base, 'B').html) && !hMissing(top(base, 'A').html), 'Ohne waagrechte Last (Lernaufgabe 4, Aufgabe 2): kein Hinweis');
  return { title: 'Stütze: zwei Festlager mit waagrechter Last (Abnahme AR-2)', source: 'js/statik.js (hAssumedIn), js/design-ui.js (systemColumns, hMissingText)', checks };
}

// Nachweiszeilen von Stütze und Zugstab (Abnahme AR-3): die gezeigte Division ergibt das gezeigte Verhältnis
function axialProofTests() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const [, bend] = axialProofItems('Knicken', 'N_d', 'N_{K,Rd}', 653.3, 658.6, 653.3 / 658.6, { M: 90, mRd: 481.45 * 23.5 / 1.05 / 100 });
  add(`${bend.num} / ${bend.den} = ${ratioText(bend.eta)}` === '90.00 / 107.7 = 0.84', `HEB 180, Kopfmoment 90 kNm: ${bend.num} / ${bend.den} = ${ratioText(bend.eta)} (abgerundet wie „M_Rd = 107.7 kNm“ im Hinweis; früher 90.00 / 107.8 = 0.84, gibt 0.83)`);
  let bad = 0;
  let first = '';
  for (let i = 0; i < 4000; i++) {
    const a = 10 ** (Math.sin(i * 12.9898) * 2 + 1.5);
    const b = a / (0.3 + ((i * 0.618) % 1) * 1.2);
    const [row] = axialProofItems('', 'N_d', 'N_{Rd}', a, b, a / b);
    if (ratioText(Number(row.num) / Number(row.den)) !== ratioText(row.eta)) { bad++; if (!first) first = `${row.num} / ${row.den} ≠ ${ratioText(row.eta)}`; }
  }
  // HEB 200, L = 5 m (Prüfrunde 12.12.): Schritt N_K,Rd = 892.7 kN (abgerundet), die Nachweiszeile zeigte 850.0 / 892.8
  const [heb] = axialProofItems('', 'N_d', 'N_{K,Rd}', 850, 892.76, 850 / 892.76);
  add(heb.den === '892.7' && heb.num === '850.0', `HEB 200: Nachweiszeile ${heb.num} / ${heb.den} wie der Schritt (892.7, abgerundet)`);
  add(bad === 0, bad ? `${bad} von 4000 Zeilen gehen nicht auf, z. B. ${first}` : '4000 Zeilen mit Werten von 0.3 bis 3000: jede gezeigte Division ergibt das gezeigte Verhältnis');
  return { title: 'Stütze / Zugstab: Nachweiszeile geht mit den gezeigten Zahlen auf (Abnahme AR-3)', source: 'shared/column-steps.js (axialProofItems)', checks };
}

function formRebuildTests() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const model = JSON.parse(JSON.stringify(EXAMPLES.find((e) => e.id === 'la4a2').model));
  const key = (m) => columnsSignature({ result: solve(m) });
  const pressed = key(model);
  add(pressed === key(JSON.parse(JSON.stringify(model))), `Gleiches System, gleicher Schlüssel (${pressed}): kein Neuaufbau beim Tippen`);
  const pulled = JSON.parse(JSON.stringify(model));
  pulled.loads[0].dir = 'up';
  add(key(pulled) !== pressed && /z/.test(key(pulled)), `Lasten nach oben: Stäbe gezogen, neuer Schlüssel (${key(pulled)}) – Formular mit den Feldern für Zug`);
  add(columnsSignature(null) === '' && columnsSignature({ result: { ok: false } }) === '', 'Ohne Lösung: leerer Schlüssel');
  return { title: 'Stütze / Hänger: Formular bleibt beim Tippen stehen (Abnahme AR-1)', source: 'js/design-ui.js (columnsSignature, renderDesignForm, updateDesign)', checks };
}

function courseTests() {
  const steel = [];
  const col = (name, grade, LkY, LkZ, Nd) => steelColumn({ profile: profile(name), grade, LkY, LkZ, Nd });
  let r = col('HEB 200', 'S235', 5, 5, 850);
  steel.push({ ok: near(r.nRd, 894, 0.01) && r.ok, text: `HEB 200, S235, L = 5.00 m gelenkig: N_K,Rd = ${r.nRd.toFixed(0)} kN (soll 894 kN; die Handlösung 877 kN hat einen Formelfehler im Φ-Term)` });
  r = col('RRW 100x6.3', 'S355', 0.71 * 3.2, 0.71 * 3.2, 600);
  steel.push({ ok: near(r.nRd, 630, 0.01) && r.ok, text: `RRW 100·100·6.3, S355, β = 0.71, L = 3.20 m: N_K,Rd = ${r.nRd.toFixed(0)} kN (soll 630 kN)` });
  r = col('RRW 150x100x8', 'S355', 3.5, 3.5, 640);
  steel.push({ ok: near(r.nRd, 689, 0.01) && r.governing.axis === 'z' && r.ok, text: `RRW 150·100·8, S355, beidseitig eingespannt L = 7.00 m: N_K,Rd = ${r.nRd.toFixed(0)} kN um ${r.governing.axis} (soll 689 kN)` });
  r = col('HEB 240', 'S235', 0.71 * 4.3, 0.5 * 4.3, 2000);
  steel.push({ ok: near(r.y.nRd, 2275, 0.01) && near(r.z.nRd, 2160, 0.01), text: `HEB 240, S235, L_K,y = 0.71·4.30, L_K,z = 0.5·4.30: N_Ky,Rd = ${r.y.nRd.toFixed(0)} (soll 2275), N_Kz,Rd = ${r.z.nRd.toFixed(0)} kN (soll 2160)` });
  r = col('HEA 260', 'S460', 9.5, 9.5, 520);
  steel.push({ ok: near(r.nRd, 646, 0.01) && r.ok, text: `HEA 260, S460, L = 9.50 m: N_K,Rd = ${r.nRd.toFixed(0)} kN (soll 646 kN, LA-4)` });
  r = col('HEA 240', 'S235', 6, 6, 784);
  steel.push({ ok: near(r.nRd, 866, 0.01) && near(r.eta, 0.91, 0.02), text: `HEA 240, S235, L_K = 6.00 m: N_K,Rd = ${r.nRd.toFixed(0)} kN, η = ${r.eta.toFixed(2)} (soll 866 kN, 0.91)` });

  const timber = [];
  const tcol = (material, shape, b, h, d, Lk, Nd, etaW = 1) => timberColumn({ material: TIMBER[material], shape, b, h, d, LkY: Lk, LkZ: Lk, Nd, etaW, table: true });
  let t = tcol('C24', 'rect', 120, 220, null, 2.7, 135);
  timber.push({ ok: near(t.nRd, 144, 0.01) && Math.abs(t.z.used - 1.38) < 1e-9, text: `C24 120/220, L = 2.70 m: λ_rel → ${t.z.used.toFixed(2)}, k_c = ${t.z.kc.toFixed(3)}, N_K,Rd = ${t.nRd.toFixed(1)} kN (soll 1.38, 0.44, 144 kN)` });
  t = tcol('C24', 'round', null, null, 160, 2.7, 135);
  timber.push({ ok: near(t.nRd, 139, 0.01) && near(t.eta, 0.97, 0.01), text: `C24 Ø160, L = 2.70 m: k_c = ${t.y.kc.toFixed(3)}, N_K,Rd = ${t.nRd.toFixed(1)} kN, η = ${t.eta.toFixed(2)} (soll 0.558, 139 kN, 0.97)` });
  t = tcol('GL24h', 'rect', 100, 240, null, 2.7, 135);
  const t220 = tcol('GL24h', 'rect', 100, 220, null, 2.7, 135);
  timber.push({ ok: near(t.z.kc, 0.379, 0.005) && t.ok && !t220.ok, text: `GL24h b = 100, L = 2.70 m: k_c = ${t.z.kc.toFixed(3)}; 100/220 ${t220.ok ? 'reicht' : 'reicht nicht'}, 100/240 ${t.ok ? 'reicht' : 'reicht nicht'} (soll 0.379, h_erf 223 → 100/240)` });
  t = tcol('GL24h', 'rect', 120, 140, null, 2.7, 135);
  timber.push({ ok: near(t.z.kc, 0.526, 0.005) && t.ok, text: `GL24h 120/140, L = 2.70 m: k_c = ${t.z.kc.toFixed(3)}, N_K,Rd = ${t.nRd.toFixed(1)} kN (soll 0.526, h_erf 134 → 120/140)` });
  t = tcol('C24', 'round', null, null, 220, 3.5, 280);
  timber.push({ ok: near(t.nRd, 283, 0.01), text: `C24 Ø220, L = 3.50 m: k_c = ${t.y.kc.toFixed(3)}, N_K,Rd = ${t.nRd.toFixed(1)} kN (soll 0.601, 283 kN)` });
  t = tcol('C24', 'round', null, null, 240, 3.5, 280, 0.8);
  timber.push({ ok: near(t.nRd, 296, 0.025) && Math.abs(t.y.used - 1.02) < 1e-9, text: `C24 Ø240, bewittert η_w = 0.8: λ_rel → ${t.y.used.toFixed(2)}, N_K,Rd = ${t.nRd.toFixed(1)} kN, η = ${t.eta.toFixed(2)} (soll 296 kN, 0.95; die Lösung liest mit λ_rel = 1.03 statt 1.023 → 1.02 ab, daher rund 2 % weniger)` });
  t = tcol('GL28h', 'rect', 220, 880, null, 9.5, 520);
  timber.push({ ok: near(t.nRd, 557, 0.01), text: `GL28h 220/880, L_K = 9.50 m: λ_rel → ${t.z.used.toFixed(2)}, k_c = ${t.z.kc.toFixed(3)}, N_K,Rd = ${t.nRd.toFixed(1)} kN (soll 2.50, 0.154, 557 kN)` });
  t = tcol('GL24h', 'rect', 280, 280, null, 5, 642, 0.8);
  // die Lösung rechnet mit der Tabellenzeile (k_c 0.735); die App seit G-A2/G-R2 mit dem genauen k_c (0.742, η 1 % kleiner)
  timber.push({ ok: near(t.eta, 0.87, 0.015) && near(t.z.kcRow, 0.735, 0.005), text: `GL24h 280/280, η_w = 0.8, L_K = 5.00 m: k_c Tabellenzeile ${Number(t.z.kcRow).toFixed(3)}, genau ${t.z.kc.toFixed(3)}, η = ${t.eta.toFixed(2)} (soll 0.735, 0.87)` });

  const beams = [];
  // T1: Einfeldträger 4.80 m, q_d = 1.35·5 + 1.5·25 = 44.25 kN/m → HEB 200
  const b1 = beam(4.8, [0, 4.8], [{ kind: 'q', dir: 'down', value: 1.35 * 5 + 1.5 * 25, x1: 0, x2: 4.8, name: '' }]);
  const md1 = b1.forces.mMax.m;
  const pick1 = PROFILES.filter((p) => p.f === 'HEB').sort((a, c) => a.g - c.g).find((p) => steelBeam({ profile: p, grade: 'S235', Md: md1, Vd: 106.2, plastic: true }).ok);
  const r1 = steelBeam({ profile: pick1, grade: 'S235', Md: md1, Vd: 106.2, plastic: true });
  beams.push({ ok: near(md1, 127.6, 0.005) && near(r1.wErf, 570.1, 0.005) && pick1.n === 'HEB 200', text: `HEB, S235, l = 4.80 m: M_d = ${md1.toFixed(1)} kNm, W_pl,erf = ${r1.wErf.toFixed(1)} cm³ → ${pick1.n} (soll 127.6, 570.1 → HEB 200)` });
  // T2: Kragarm 2 m + Feld 6 m + Kragarm 3 m, q_d = 27 kN/m, F_d = 90 kN in Feldmitte
  const b2 = beam(11, [2, 8], [{ kind: 'q', dir: 'down', value: 27, x1: 0, x2: 11, name: '' }, { kind: 'F', dir: 'down', value: 90, x: 5, z: null, name: '' }]);
  const vd2 = Math.max(Math.abs(b2.forces.vMax.v), Math.abs(b2.forces.vMin.v));
  const md2 = Math.max(Math.abs(b2.forces.mMax.m), Math.abs(b2.forces.mMin.m));
  const hea200 = steelBeam({ profile: profile('HEA 200'), grade: 'S355', Md: md2, Vd: vd2 });
  const hea220 = steelBeam({ profile: profile('HEA 220'), grade: 'S355', Md: md2, Vd: vd2 });
  beams.push({ ok: near(b2.result.reactions[0].Rz, 168.75, 1e-6) && near(vd2, 137.25, 1e-6) && near(md2, 168.75, 1e-6) && !hea200.ok && hea220.ok, text: `Kragträger: A_d = ${b2.result.reactions[0].Rz.toFixed(2)}, V_d = ${vd2.toFixed(2)}, M_d = ${md2.toFixed(2)} → HEA 200 ${hea200.ok ? 'reicht' : 'reicht nicht'}, HEA 220 ${hea220.ok ? 'reicht' : 'reicht nicht'} (soll 168.75, 137.25, 168.75 → HEA 220 S355)` });
  const hM = Math.sqrt((6 * md2 * 1e6) / (16 * 200));
  const hV = (1.5 * vd2 * 1000) / (1.8 * 200);
  const h2 = Math.ceil(Math.max(hM, hV) / 40) * 40;
  beams.push({ ok: near(hM, 563, 0.002) && near(hV, 572, 0.002) && h2 === 600, text: `GL24h b = 200: h_M = ${hM.toFixed(1)}, h_V = ${hV.toFixed(1)} mm → 200/${h2} (soll 563, 572 → 200/600)` });
  // T6 und T7: Querkraft- und Momentenwiderstand (Musterlösung)
  const hea400 = steelBeam({ profile: profile('HEA 400'), grade: 'S355', Md: 713, Vd: 420 });
  beams.push({ ok: near(hea400.vRd, 1119, 0.005) && near(hea400.mRd, 866, 0.005), text: `HEA 400, S355: V_Rd = ${hea400.vRd.toFixed(0)}, M_Rd = ${hea400.mRd.toFixed(0)} (soll 1119, 866)` });
  const heb400 = steelBeam({ profile: profile('HEB 400'), grade: 'S235', Md: 0, Vd: 0 });
  const span = maxSpan(heb400.mRd, heb400.vRd, 1.35 * 1.55 + 1.5 * 40);
  beams.push({ ok: near(heb400.vRd, 904, 0.005) && near(heb400.mRd, 723.3, 0.003) && near(span.l, 9.653, 0.003) && near(span.lV, 29.11, 0.005), text: `HEB 400, S235, q_d = 62.09 kN/m: V_Rd = ${heb400.vRd.toFixed(0)}, M_Rd = ${heb400.mRd.toFixed(1)}, l_V = ${span.lV.toFixed(2)}, l_M = ${span.lM.toFixed(3)} m (soll 904, 723.3, 29.11, 9.653)` });
  const gl = timberBeam({ material: TIMBER.GL28c, b: 180, h: 920, Md: 449.3, Vd: 177.1 });
  beams.push({ ok: near(gl.vRd, 199, 0.005) && near(gl.etaV, 0.89, 0.01), text: `GL28c 180/920: V_Rd = ${gl.vRd.toFixed(1)} kN, η_V = ${gl.etaV.toFixed(2)} (soll 199, 0.89; M_Rd mit f_m,d = 28 / 1.5 = 18.7 statt 18.5)` });
  // T4: GL24h, M_d = 40 kNm, b = 120 → h_M = 353.6 → 360
  const hM4 = Math.sqrt((6 * 40e6) / (16 * 120));
  beams.push({ ok: near(hM4, 353.6, 0.001), text: `GL24h b = 120, M_d = 40 kNm: h_M = ${hM4.toFixed(1)} mm → 360 (soll 353.6 → 120/360)` });

  return [
    { title: 'Musterlösungen Stahlstützen', source: 'Lösungen Knicken Stahl 2023, LA-4 SS24', checks: steel },
    { title: 'Musterlösungen Holzstützen', source: 'Lösungen Knicken Holz, LA-4 SS24 (k_c wie aus der Tabelle abgelesen, mit der Formel)', checks: timber },
    { title: 'Musterlösungen Träger', source: 'Skript 2.4 (HTy-25), LA-3 SS24', checks: beams },
  ];
}

// Querschnittsskizzen und Begriffe: jedes Profil zeichnet ohne NaN, die Formelzeichen werden erkannt
function sketchTests() {
  const checks = [];
  const bad = [];
  for (const p of PROFILES) {
    for (const options of [{}, { highlight: 'shear' }, { buckling: 'z' }, { buckling: 'y' }]) {
      const svg = steelSectionSvg(p, options);
      if (/NaN|undefined|Infinity/.test(svg) || !svg.startsWith('<svg')) bad.push(`${p.n} ${JSON.stringify(options)}`);
    }
  }
  checks.push({ ok: bad.length === 0, text: `Skizzen aller ${PROFILES.length} Stahlprofile (normal, A_v, Knicken y/z)${bad.length ? `: Fehler bei ${bad.slice(0, 5).join(', ')}` : ' ohne NaN'}` });
  const wood = [timberSectionSvg({ shape: 'rect', b: 160, h: 400 }), timberSectionSvg({ shape: 'rect', b: 240, h: 120 }, { buckling: 'z' }), timberSectionSvg({ shape: 'round', d: 220 }, { buckling: 'y' })];
  checks.push({ ok: wood.every((s) => s.startsWith('<svg') && !/NaN|undefined/.test(s)), text: 'Holzskizzen Rechteck (hoch, flach) und Rundholz ohne NaN' });
  // D9: Holz 160/600 – „b = 160“ ist breiter als das Mass und steht darum über den Enden der Hilfslinien (y − 7) und
  // der Schrägstriche; bei breitem Querschnitt bleibt die Zahl an der Masslinie (Grundlinie 5 darüber)
  const dimOf = (svg) => {
    const text = svg.match(/<text class="sec-text dim-text" x="([\d.]+)" y="([\d.]+)" text-anchor="middle">b = /);
    const lines = [...svg.matchAll(/<line class="dim-ext" x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"/g)].map((m) => m.slice(1).map(Number)).filter(([x1, , x2]) => x1 === x2);
    return { y: text ? Number(text[2]) : NaN, top: Math.min(...lines.map(([, y1, , y2]) => Math.min(y1, y2))) };
  };
  const slim = dimOf(timberSectionSvg({ shape: 'rect', b: 160, h: 600 }));
  const broad = dimOf(timberSectionSvg({ shape: 'rect', b: 240, h: 240 }));
  checks.push({ ok: slim.y <= slim.top - 2 && Math.abs(broad.y - (broad.top + 2)) < 0.11, text: `Holz 160/600: „b = 160“ über den Masshilfslinien (Grundlinie ${slim.y}, Hilfslinien ab ${slim.top}); 240/240 wie bisher an der Masslinie (D9)` });
  // KaTeX-Annotation nachgebildet (so legt KaTeX den TeX-Quelltext ab)
  const annotated = (source) => `<annotation encoding="application/x-tex">${source.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</annotation>`;
  const seen = new Set();
  const first = termsBox(annotated(String.raw`W_{pl,y,erf} = \frac{M_d \cdot \gamma_{M1}}{f_y}`) + annotated(String.raw`M_{Rd} = 10 \le 12`), seen);
  const names = [...first.matchAll(/<dt>(.*?)<\/dt>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
  const again = termsBox(annotated(String.raw`M_{Rd} = W_{pl,y} \cdot f_y`), seen);
  checks.push({ ok: names.join(' ') === 'Wpl erf Md γM1 fy MRd' && again === '', text: `Begriffe in der Reihenfolge des Auftretens: ${names.join(', ')}; zweites Mal nicht wiederholt: ${again === '' ? 'ja' : 'nein'}` });
  const timber = termsBox(annotated(String.raw`\lambda_y = \frac{L_{K}}{i_y} = 43.3,\qquad \lambda_{rel,y} = 0.72`) + annotated(String.raw`k_{c,y} = 0.85`), new Set());
  const tnames = [...timber.matchAll(/<dt>(.*?)<\/dt>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
  checks.push({ ok: tnames.join(' ') === 'λ LK i λrel kc', text: `Holz: ${tnames.join(', ')} (soll λ, LK, i, λrel, kc)` });
  const pull = termsBox(annotated(String.raw`L = z_{A} - z_{\text{Achse}} = 0.90`) + annotated(String.raw`A_{erf} = \frac{N_d \cdot \gamma_{M1}}{f_y}`) + annotated(String.raw`N_{t,Rd} = \frac{A \cdot f_y}{\gamma_{M1}}`), new Set());
  const pnames = [...pull.matchAll(/<dt>(.*?)<\/dt>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
  checks.push({ ok: pnames.join(' ') === 'erf Nd γM1 fy Nt,Rd A', text: `Zug: ${pnames.join(', ')} (soll erf, Nd, γM1, fy, Nt,Rd, A; Lager A in z_A ist keine Fläche)` });
  return { title: 'Skizzen und Begriffe', source: 'section-svg.js, design-terms.js', checks };
}

// BeamSmith-Abnahme 2 (gemeinsamer Teil): G-A13 l_max als zulässige Länge abgerundet, G-A14 „≈“ in der Nachweiszeile,
// wenn die gezeigten Zahlen das gezeigte Verhältnis nicht ergeben, G-A15 Profilwerte ohne doppelte Rundung
function beamSmithRound2Tests() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  // l_M = √(8 · M_Rd / q_d) = 6.6155 m (q_d = 10 kN/m): gezeigt 6.61, nicht 6.62 (mit 6.62 m wäre η = 1.001)
  const mRd = (10 * 6.6155 ** 2) / 8;
  const span = spanStep(1, 10, mRd, 1000, (n, title, sub, body) => body);
  const lMax = (span.match(/l_\{\\max\} = (?:\\underline\{)*([0-9.]+)/) || [])[1];
  add(lMax === '6.61', `G-A13: l_max bei genau 6.6155 m als ${lMax} m (abgerundet 6.61)`);
  add(/l_M = [\s\S]*?6\.61\\,/.test(span) && !span.includes('6.62'), 'G-A13: l_M ebenfalls 6.61, nirgends 6.62');
  // „117.1 / 117.1 = 0.9996“ ging mit den gezeigten Zahlen nicht auf
  const off = proofTex({ label: '', numName: 'N_d', denName: 'N_{Rd}', num: '117.1', den: '117.1', eta: 0.9996 });
  add(/\\dfrac\{117\.1\}\{117\.1\} \\approx /.test(off), `G-A14: 117.1 / 117.1 ≈ ${ratioText(0.9996)} (mit „≈“)`);
  const fit = proofTex({ label: '', numName: 'M_d', denName: 'M_{Rd}', num: '90.00', den: '107.8', eta: 90 / 107.8 });
  add(/\\dfrac\{90\.00\}\{107\.8\} = /.test(fit), `G-A14: 90.00 / 107.8 = ${ratioText(90 / 107.8)} bleibt mit „=“`);
  // Profilwerte: mit 0 bis 2 Dezimalen gezeigt wie der genaue Wert aus der Geometrie (vorher 1 384 Abweichungen)
  const k = { A: 1e-2, Iy: 1e-4, Iz: 1e-4, Wy: 1e-3, Wz: 1e-3, Wply: 1e-3, Wplz: 1e-3, iy: 1e-1, iz: 1e-1, Avz: 1e-2 };
  const bad = [];
  for (const p of PROFILES) {
    const v = sectionValues(p.n);
    if (!v) continue;
    for (const [field, factor] of Object.entries(k)) {
      if (!Number.isFinite(p[field])) continue;
      for (const d of [0, 1, 2]) if (fixed(p[field], d) !== fixed(v[field] * factor, d)) bad.push(`${p.n} ${field} ${fixed(p[field], d)} statt ${fixed(v[field] * factor, d)}`);
    }
  }
  add(!bad.length, `G-A15: ${PROFILES.length} Profile, Querschnittswerte mit 0–2 Dezimalen wie genau gerechnet${bad.length ? ` – ${bad.length} abweichend, z. B. ${bad.slice(0, 3).join('; ')}` : ''}`);
  const ipe = PROFILES.find((p) => p.n === 'IPE 240');
  add(ipe && fixed(ipe.Wply, 1) === '366.6', `G-A15: IPE 240 W_pl,y ${ipe ? fixed(ipe.Wply, 1) : '–'} cm³ (genau 366.645)`);
  return { title: 'BeamSmith-Abnahme 2: l_max, Gleichheitszeichen im Nachweis, Profilwerte', source: 'shared/beam-steps.js spanStep, shared/steps.js proofTex, shared/steel-sections.js profileRecord', checks };
}

// Entscheid des Nutzers (Prüfrunde 12.12., G-A2/G-R2): Ob der Nachweis erfüllt ist und welches η gezeigt wird, kommt aus
// dem genau gerechneten λ_rel und k_c bzw. χ; die Tabellenzeile steht nur zur Erklärung im Lösungsweg, und wo die
// gezeigten gerundeten Zahlen nicht aufgehen, steht „≈“. G-R14: Vorgabe γ_F = 1 überall, ein getippter Wert bleibt (AR-1).
function exactBucklingTests() {
  const checks = [];
  const add = (ok, text) => checks.push({ ok: !!ok, text });
  const proofOf = (html) => (html.split('Nachweis').pop() || '');
  // Holz C24 140/140, L = 3 m: λ_rel = 3000 / (140 / √12) / 57 = 1.3023 → Zeile 1.30 (k_c 0.482, N_K,Rd 117.1 → vorher
  // ✓ 0.997); genau k = 1.4482, k_c = 0.48037, N_K,Rd = 0.48037 · 12.4 · 19 600 = 116.75 kN → η = 1.0004
  const t = timberColumn({ material: TIMBER.C24, b: 140, h: 140, LkY: 3, LkZ: 3, Nd: 116.8, table: true });
  add(t.eta.toFixed(4) === '1.0004' && !t.ok, `Holz C24 140/140, L = 3 m, N_d = 116.8 kN: η = ${t.eta.toFixed(4)}, ${t.ok ? 'erfüllt' : 'nicht erfüllt'} (soll 1.0004, nicht erfüllt)`);
  add(near(t.z.kc, 0.48037, 2e-5) && Math.abs(t.z.used - 1.3) < 1e-9 && near(t.z.kcRow, 0.48172, 2e-5) && near(t.nRd, 116.749, 1e-5),
    `… k_c genau ${t.z.kc.toFixed(5)}, N_K,Rd = ${t.nRd.toFixed(3)} kN; Tabellenzeile ${t.z.used.toFixed(2)} mit k_c ${Number(t.z.kcRow).toFixed(3)} nur zur Erklärung`);
  const th = columnCaseRender({ design: { material: 'timber', timber: 'C24', b: 140, h: 140, N: 116.8, L: 3, euler: 2, exposure: 'dry', table: true } });
  add(/k_\{c(?:,[yz])?\}\(1\.30\) = 0\.482/.test(th) && /k_\{c(?:,[yz])?\} = \\dfrac\{1\}[^<]*0\.480/.test(th), 'Lösungsweg: Zeile 1.30 mit k_c(1.30) = 0.482 zur Erklärung, darunter k_c = 0.480 aus der Formel');
  add(/0\.480 \\cdot 12\.40 \\cdot 19600\\,\\text\{N\} (?:=|\\approx) 116\.7/.test(th), 'Knickwiderstand mit dem genauen k_c: 0.480 · 12.40 · 19600 N → 116.7 kN');
  add(/1\.000[0-9]*/.test(proofOf(th)) && !proofOf(th).includes('0.997') && /\\gt|&gt;|>|✗/.test(proofOf(th)), `Nachweiszeile: η über 1, nicht erfüllt (vorher ✓ 0.997)`);
  // Stahl HEB 200 S235, L = 6 m (Fall 2, Knicken um z, Kurve c): χ genau 0.40556; mit χ = 0.406 waren es 709.5 kN, für
  // N_d = 709 kN also ✓ 0.999 – genau N_K,Rd = 708.73 kN → η = 1.0004
  const heb = PROFILES.find((x) => x.n === 'HEB 200');
  const st = steelColumn({ profile: heb, grade: 'S235', LkY: 6, LkZ: 6, Nd: 709 });
  add(st.eta.toFixed(4) === '1.0004' && !st.ok && near(st.governing.chi, 0.40556, 2e-5), `Stahl HEB 200 S235, L = 6 m, N_d = 709 kN: χ = ${st.governing.chi.toFixed(5)}, η = ${st.eta.toFixed(4)}, ${st.ok ? 'erfüllt' : 'nicht erfüllt'} (soll 1.0004, nicht erfüllt)`);
  const sh = columnCaseRender({ design: { material: 'steel', family: 'HEB', profile: 'HEB 200', grade: 'S235', N: 709, L: 6, euler: 2 } });
  add(/0\.406 \\cdot 78\.08 \\cdot 23\.5\}\{1\.05\} \\approx 708\.7/.test(sh), 'Lösungsweg Stahl: 0.406 · 78.08 · 23.5 / 1.05 ≈ 708.7 kN (mit dem genauen χ, darum „≈“)');
  add(!proofOf(sh).includes('0.999') && /1\.000[0-9]*/.test(proofOf(sh)), 'Nachweiszeile Stahl: η über 1 (vorher ✓ 0.999)');
  // G-R14: Vorgabe γ_F = 1 bei Träger und Stütze; ein getippter Wert bleibt
  const d = defaultDesign();
  const kept = sanitizeDesign({ beam: { gamma: 1.5 }, column: { gamma: 1.35 } });
  const empty = sanitizeDesign({ beam: {}, column: {} });
  add(d.beam.gamma === 1 && d.column.gamma === 1 && empty.beam.gamma === 1 && empty.column.gamma === 1, `G-R14: Vorgabe γ_F Träger ${d.beam.gamma}, Stütze ${d.column.gamma} (auch ohne gespeicherten Wert: ${empty.beam.gamma}, ${empty.column.gamma})`);
  add(kept.beam.gamma === 1.5 && kept.column.gamma === 1.35, `G-R14: getippter Wert bleibt (Träger ${kept.beam.gamma}, Stütze ${kept.column.gamma})`);
  return { title: 'Knicken: Nachweis mit dem genauen k_c und χ, Tabellenzeile zur Erklärung; γ_F = 1 als Vorgabe', source: 'shared/column-check.js (timberColumnAxis, steelColumnAxis), shared/column-steps.js; js/design-ui.js (defaultDesign, sanitizeDesign)', checks };
}
