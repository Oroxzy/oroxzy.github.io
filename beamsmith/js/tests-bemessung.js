// Prüft die Bemessung: den Trägernachweis wie im Unterricht (gleich wie StatiCulator Web, Handrechnungen nach
// SIA 263 / SIA 265) und den Stützennachweis (Filter und Liste wie der Stützenfinder ColumnFinderWindow der
// Desktop-App, N_K,Rd aus eigener Rechnung nach SIA 263 / EN 1993-1-5, von Hand nachgerechnet). Ohne Werte aus
// gekauften Tabellenwerken; der Vergleich mit C4/C5/HBT läuft privat (tools/abgleich-tabellen.mjs).
import { solve, internalForces } from './statik.js';
import {
  buildLibrary, beamCheck, beamCandidates, beamGrade, columnCheck, columnCandidates, bucklingCurve, compareForFitting, perMetreVariant,
  naturalCompare, matchesFilter, presetAllows, beamFilterContext, beamFilterOptions, columnFilterOptions, columnCategoryAllowed,
  timberProfiles, selfWeight, yieldStrength, steelReduction, timberReduction, CURVE_ALPHA, TIMBER_CLASSES,
  BEAM_PRESETS, isPerMetreWall, effectiveArea, flatProfiles, FLAT_CATEGORY, STEEL_GRADES, isSteelGrade,
} from './bemessung.js';
import { profileRecord, familyOf, crossSectionClass } from '../shared/steel-sections.js';
import { bucklingResistance, bucklingCurve as sharedCurve } from '../shared/steel-buckling.js';
import { deflectionSpans } from './beam-line.js';
import { serviceabilityChecks } from '../shared/beam-check.js';
import { beamOutlineChecks, timberBeamTableChecks } from '../shared/tests-beam.js';
import { columnOutlineChecks, tensionOutlineChecks } from '../shared/tests-column.js';
import { PROFILES, SOURCES } from '../data/profiles.js';
import { steelSectionSvg, timberSectionSvg } from '../shared/section-svg.js';
import { termsBox } from '../shared/design-terms.js';
import { renderDesignHtml, defaultDesign, sanitizeDesign } from './design-ui.js';
import { stepOutline, outlineErrors } from '../shared/steps.js';
import { EXAMPLES } from './examples.js';

let library = null;
const lib = () => library || (library = buildLibrary(PROFILES, SOURCES));
const find = (name, grade = '') => lib().find((p) => p.name === name && p.grade === grade);
const near = (actual, expected, tolerance = 1e-9) => Math.abs(actual - expected) <= Math.max(Math.abs(expected), 1) * tolerance;
const f = (value, digits = 3) => (Number.isFinite(value) ? value.toFixed(digits) : String(value));

// ---------- Knickwiderstand aus eigener Rechnung (statt C4-Tabelle) ----------

function ownBucklingTests() {
  const checks = [];
  // Klasse 4, I-Profil: IPE 600 S460, Steg c = h − 2 t_f − 2 r = 514 mm, c/t = 42.8 > 42 ε = 30.0 (EN 1993-1-5)
  // (Rechnung wie in StatiCulator Web, shared/column-check.js: in cm, χ_K genau, gezeigt auf drei Stellen – G-A2/G-R2)
  const ipe = find('IPE 600', 'S460');
  const z = columnCheck(ipe, 1, 4000, { gradeFilter: 'S460' }).z;
  const eps = Math.sqrt(235 / 460);
  const c = 600 - 2 * 19 - 2 * 24;
  const lp = c / 12 / (28.4 * eps * 2);
  const rho = (lp - 0.22) / (lp * lp);
  const Aeff = ipe.A - (1 - rho) * c * 12; // mm²
  const lam = (400 / (ipe.iz / 10)) / (Math.PI * Math.sqrt(210000 / 460)) * Math.sqrt(Aeff / ipe.A);
  const phi = 0.5 * (1 + 0.34 * (lam - 0.2) + lam * lam);
  const chi = 1 / (phi + Math.sqrt(phi * phi - lam * lam));
  const nHand = (chi * Aeff * 460) / 1.05 / 1000;
  checks.push({ ok: z.cls === 4 && near(z.Aeff, Aeff / 100) && near(z.lambdaRel, lam) && z.curve === 'b' && near(z.chi, chi, 1e-12) && near(z.nrd, nHand), text: `IPE 600 S460 um z, L_K = 4 m (Klasse 4): λ̄_p = ${f(lp)}, ρ = ${f(rho)}, A_eff = ${f(Aeff / 100, 2)} cm², λ̄_K = λ_K/λ_E · √(A_eff/A) = ${f(lam)}, χ_K = ${f(chi, 4)}, N_K,Rd = χ · A_eff · f_y / γ_M1 = ${f(nHand, 1)} kN (von Hand gleich)` });
  // Klasse 4, Hohlprofil: RRK 200×5 S460, vier Wände c = 200 − 3 t = 185 mm
  const rrk = find('RRK 200x5');
  const k = columnCheck(rrk, 1, 3000, { gradeFilter: 'S460' }).y;
  const lpr = 185 / 5 / (28.4 * eps * 2);
  const rhor = (lpr - 0.22) / (lpr * lpr);
  const AeffR = rrk.A - 4 * (1 - rhor) * 185 * 5;
  checks.push({ ok: k.cls === 4 && near(k.Aeff, AeffR / 100) && k.curve === 'c' && near(k.nrd, (k.chi * (AeffR / 100) * 46) / 1.05) && k.nrd < (k.chi * rrk.A * 460) / 1.05 / 1000, text: `RRK 200×5 S460 (Klasse 4): A_eff = A − 4 (1 − ρ) c t = ${f(AeffR / 100, 2)} cm² von ${f(rrk.A / 100, 2)} cm², Kurve c, N_K,Rd (3 m) = ${f(k.nrd, 1)} kN` });
  // Klasse 1–3: volle Fläche; gleich wie shared/steel-buckling.js ohne Profiltabelle (χ_K seit G-A2/G-R2 ungerundet)
  const heb = find('HEB 200', 'S235');
  const hz = columnCheck(heb, 1, 3000, { gradeFilter: 'S235' }).z;
  const ref = bucklingResistance('HEB 200', { grade: 'S235', axis: 'z', Lk: 3 });
  checks.push({ ok: hz.cls <= 3 && hz.Aeff === heb.A / 100 && Math.abs(hz.chi - ref.chi) <= 0.0005 + 1e-12 && near(hz.nrd, (hz.chi * ref.NRd) / ref.chi, 1e-4), text: `HEB 200 S235 um z, 3 m: Klasse ${hz.cls}, χ_K = ${hz.chi} (exakt ${f(ref.chi, 4)}), N_K,Rd = ${f(hz.nrd, 1)} kN (shared/steel-buckling.js ohne Tabelle und ohne Runden ${f(ref.NRd, 1)} kN)` });
  // Knicklinie nach SIA 263 mit (h − t_f)/b: HEM 340 b/c (h/b wäre a/b)
  const hem = find('HEM 340', 'S235');
  checks.push({ ok: bucklingCurve(hem, 'y') === 'b' && bucklingCurve(hem, 'z') === 'c', text: `HEM 340: (h − t_f)/b = ${f((hem.h - hem.tf) / hem.b, 2)} ≤ 1.2 → Kurven b/c (SIA 263 Figur 7)` });
  // keine Tabellengrenze mehr: lange Knicklängen werden gerechnet
  const long = columnCheck(find('IPE 750x134', 'S460'), 500, 12000, { gradeFilter: 'S460' });
  checks.push({ ok: long && !long.dropped && long.nrd > 0 && long.nrd < (long.z.A * 46) / 1.05, text: `IPE 750x134 S460, L_K = 12 m: N_K,Rd = ${long && f(long.nrd, 1)} kN (ohne Tabellengrenze)` });
  // Rundrohr Klasse 4 (d/t > 90 ε²): nicht nachgewiesen, fällt aus der Liste
  const thin = columnCheck(find('ROR 1016x10'), 500, 3000, { gradeFilter: 'S235' });
  const list = columnCandidates({ library: lib(), filter: { family: 'ROR', grade: 'S355' }, NEd: 300, lcrMM: 3000, onlyFit: false });
  checks.push({ ok: thin && thin.dropped === 'unsupported' && list.unsupported > 0 && list.rows.every((r) => r.gov.cls < 4), text: `ROR 1016×10 S235 (d/t = 101.6 > 90 ε²): nicht nachgewiesen; ROR in S355: ${list.unsupported} Rohre der Klasse 4 nicht in der Liste, ${list.rows.length} gerechnet` });
  return { title: 'Knickwiderstand aus eigener Rechnung', source: 'SIA 263, EN 1993-1-1 6.3.1, EN 1993-1-5 4.4 (shared/steel-buckling.js), von Hand nachgerechnet', checks };
}

// ---------- Daten ----------

function dataTests() {
  const checks = [];
  const families = [...new Set(PROFILES.map((p) => p.f))];
  checks.push({ ok: families.join(',') === 'CR,FLP,HEA,HEB,HEM,HOESCH,IPE,KD,L,LARSSEN,ROR,RRK,RRW,SLP,UPE,UPN,VL,ZP,ZZ', text: `Profilfamilien in profiles.js: ${families.join(', ')}` });
  const count = (category) => PROFILES.filter((p) => p.c === category).length;
  const catalogs = SOURCES.filter((s) => /hirnb|hoesch/i.test(`${s.doc} ${s.table}`)).map((s) => s.doc);
  checks.push({ ok: count('Larssen') === 53 && count('Spundwand-Z-Profil') === 66 && count('Kanaldiele') === 16 && count('Leichtprofil') === 30 && PROFILES.filter((p) => p.f === 'ROR').length === 286 && catalogs.some((d) => /Hirnb/.test(d)) && catalogs.some((d) => /Hoesch/.test(d)),
    text: `Herstellerkataloge Hirnböck Stabau 2022 und Hoesch Spundwand 2023: ${count('Larssen')} Larssen, ${count('Spundwand-Z-Profil')} Z-Spundbohlen, ${count('Kanaldiele')} Kanaldielen, ${count('Leichtprofil')} Leichtprofile, ${PROFILES.filter((p) => p.f === 'ROR').length} ROR` });
  // Obergrenze: W ≤ A · h / 2 (aller Stahl in den Randfasern); bei Wandwerten A je Meter aus dem Gewicht in kg/m²
  const implausible = PROFILES.filter((p) => {
    const W = p.Wy || p.W || 0;
    const A = p.A || (p.g > 0 ? (p.g / 7850) * 1e6 : 0);
    return W > 0 && A > 0 && p.h > 0 && W > 1.001 * A * (p.h / 2);
  });
  checks.push({ ok: implausible.length === 0, text: `W ≤ A · h / 2 bei allen ${PROFILES.length} Profilen${implausible.length ? ` – verletzt: ${implausible.slice(0, 3).map((p) => p.n).join(', ')}` : ''}` });
  const larssen = PROFILES.find((p) => p.n === 'Larssen 22');
  checks.push({ ok: larssen && larssen.W === 1260000 && larssen.I === 214200000 && larssen.g === 123.6 && larssen.mb === 'per_m_wall' && /^M /.test(larssen.gp || ''), text: `Larssen 22 (Hirnböck S. 6): W = ${larssen && larssen.W / 1000} cm³/m, I = ${larssen && larssen.I / 1e4} cm⁴/m, ${larssen && larssen.g} kg/m², je Meter Wand, mit Umriss` });
  // IPE … RRK und ROR: Abmessungen und Querschnittswerte aus shared/steel-sections.js (profileRecord), keine Datenbankwerte
  const OWN = ['IPE', 'HEA', 'HEB', 'HEM', 'UPE', 'UPN', 'RRW', 'RRK', 'ROR'];
  const own = PROFILES.filter((p) => OWN.includes(p.f));
  const differ = own.filter((p) => { const v = profileRecord(p.n, 'mm'); return !v || Object.keys(v).some((key) => v[key] !== p[key]); });
  checks.push({ ok: own.length === 1158 && differ.length === 0, text: `${own.length} Profile IPE … RRK, ROR: alle Werte gleich wie die eigene Rechnung (profileRecord)${differ.length ? ` – abweichend: ${differ.slice(0, 3).map((p) => p.n).join(', ')}` : ''}` });
  const ipe300 = PROFILES.find((p) => p.n === 'IPE 300');
  const hem160 = PROFILES.find((p) => p.n === 'HEM 160');
  checks.push({ ok: ipe300 && JSON.stringify(ipe300.s) === '["S235","S355","S460"]' && ipe300.A === 5381.201653 && ipe300.Iy === 83561091.86 && hem160.tw === 14 && PROFILES.find((p) => p.n === 'HEA 800').r === 30 && PROFILES.find((p) => p.n === 'IPE 750x134').r === 17,
    text: `IPE 300: Güten ${ipe300 && ipe300.s.join('/')}, A = ${ipe300 && ipe300.A} mm², I_y = ${ipe300 && ipe300.Iy} mm⁴ (selbst gerechnet, 10 geltende Ziffern, gerundet wird erst in der Anzeige – G-A15); korrigierte Abmessungen: HEM 160 t_w = ${hem160.tw} mm, HE 800 r = 30 mm, IPE 750x134 r = 17 mm` });
  const timber = timberProfiles();
  const solid = timber.filter((p) => p.family === 'Vollholz Rechteck');
  const glulam = timber.filter((p) => p.family === 'Brettschichtholz Rechteck');
  checks.push({ ok: solid.length === 4 * 82 && glulam.length === 7 * 8 * 28 && solid.every((p) => p.h >= p.b), text: `Holzquerschnitte: ${solid.length} Vollholz (h ≥ b), ${glulam.length} Brettschichtholz` });
  // je Güte ein Eintrag; Profile mit S235 zusätzlich in S275, mit S355 zusätzlich in S420 und S450 (jede Stahlsorte
  // wählbar, wie StatiCulator Web)
  const extra = (g) => (g.includes('S235') && !g.includes('S275') ? 1 : 0) + (g.includes('S355') ? ['S420', 'S450'].filter((x) => !g.includes(x)).length : 0);
  checks.push({ ok: lib().length === PROFILES.reduce((n, p) => n + (p.s ? p.s.length + extra(p.s) : 1), 0) + timber.length && ['S275', 'S420', 'S450'].every((g) => lib().some((p) => p.key === `IPE 200|${g}`)), text: `Bibliothek: ${lib().length} Profile (je Güte ein Eintrag, I/H auch in S275, S420 und S450, dazu Holz)` });
  return { title: 'Profiltabellen', source: 'tools/profiles-to-web.mjs: Auswahl aus data/profiles.db, Werte aus shared/steel-sections.js bzw. den Herstellerkatalogen', checks };
}

// ---------- Trägernachweis (wie im Unterricht, gleich wie StatiCulator Web) ----------

// Schnittgrössen für beamCheck/beamCandidates wie die Karte: M und V aus dem System, Biegelinie aus dem Rechenkern
function actionsOf(model, gamma = 1) {
  const result = solve(model);
  const forces = internalForces(result);
  const mGov = Math.abs(forces.mMin.m) > Math.abs(forces.mMax.m) ? forces.mMin : forces.mMax;
  const vGov = Math.abs(forces.vMin.v) > Math.abs(forces.vMax.v) ? forces.vMin : forces.vMax;
  const reactions = result.reactions.filter((r) => r.type !== 'einspannung' && r.Rz > 1e-9).map((r) => ({ name: r.name, Rk: r.Rz, Rd: gamma * r.Rz }));
  return { M: mGov.m, V: vGov.v, xM: mGov.x, xV: vGov.x, gamma, Md: gamma * Math.abs(mGov.m), Vd: gamma * Math.abs(vGov.v), reactions, clamps: [], spans: deflectionSpans(result) };
}
const span6 = {
  axis: [{ x: 0, z: 0 }, { x: 6, z: 0 }],
  beam: { E: 210000, I: 8360, A: 53.8 },
  supports: [{ name: 'A', type: 'fest', x: 0, z: null }, { name: 'B', type: 'rolle', x: 6, z: null }],
  loads: [{ kind: 'q', dir: 'down', value: 10, x1: 0, x2: 6, name: '' }],
  pivot: 'B',
};

function beamSteelTests() {
  const checks = [];
  const p = find('IPE 300', 'S235');
  const a = actionsOf(span6); // Einfeldträger 6 m, q = 10 kN/m: M = 45 kNm, V = 30 kN
  let r = beamCheck({ profile: p, actions: a, limit: 400 });
  // Handrechnung: W_pl,y = 628.2 cm³, M_Rd = W_pl,y · f_y / γ_M1 = 628.2 · 23.5 / 1.05 = 14 060 kNcm = 140.6 kNm
  const mRd = ((p.Wply / 1000) * 23.5) / 1.05 / 100;
  checks.push({ ok: near(a.Md, 45) && near(a.Vd, 30) && near(r.mRd, mRd) && near(r.mRd, 140.6, 0.001) && near(r.r.etaM, 45 / mRd), text: `IPE 300 S235, M_d = 45 kNm: M_Rd = W_pl,y · f_y / γ_M1 = 628.2 · 23.5 / 1.05 = ${f(r.mRd, 2)} kNm (soll 140.6), η_M = ${f(r.r.etaM * 100, 1)} %` });
  // W_pl,erf = M_d · γ_M1 / f_y = 4500 kNcm · 1.05 / 23.5 kN/cm² = 201.1 cm³
  checks.push({ ok: near(r.r.wErf, (4500 * 1.05) / 23.5), text: `W_pl,y,erf = 4500 · 1.05 / 23.5 = ${f(r.r.wErf, 1)} cm³ (soll 201.1)` });
  // A_v = A − 2·b·t_f + (t_w + 2r)·t_f = 5381 − 2·150·10.7 + (7.1 + 30)·10.7 = 2568 mm² (Avz der Profildaten, gleiche
  // Formel auf 5 Stellen); V_Rd = 25.68 · 23.5 / (√3 · 1.05) = 331.9 kN
  const av = (p.A - 2 * 150 * 10.7 + (7.1 + 2 * 15) * 10.7) / 100;
  checks.push({ ok: near(r.r.av, av, 1e-4) && near(r.r.av, p.Avz / 100, 1e-9) && near(r.vRd, (r.r.av * 23.5) / (Math.sqrt(3) * 1.05), 1e-9) && near(r.vRd, 331.9, 0.001), text: `A_v = A − 2·b·t_f + (t_w + 2r)·t_f = ${f(r.r.av, 2)} cm², V_Rd = A_v · f_y / (√3 · γ_M1) = ${f(r.vRd, 1)} kN (soll 331.9)` });
  // Durchbiegung: w = 5 · q · l⁴ / (384 · E · I) mit E · I = 2.1 · 8360 = 17 556 kNm² des Profils (System mit anderem EI)
  const other = actionsOf({ ...span6, beam: { E: 210000, I: 2000, A: 20 } });
  const w = (5 * 10 * 6 ** 4) / (384 * 2.1 * (p.Iy / 1e4));
  const sls = beamCheck({ profile: p, actions: other, limit: 400 }).sls;
  checks.push({ ok: !!sls && sls.checks.length === 1 && sls.checks[0].what === 'Feld' && near(sls.checks[0].w, w, 1e-9) && near(sls.checks[0].allowed, 6 / 400) && Math.abs(sls.checks[0].x - 3) < 1e-9, text: `Durchbiegung mit EI des Profils (System mit I = 2000 cm⁴ gerechnet): w = 5·q·l⁴/(384·E·I) = ${sls ? f(sls.checks[0].w * 1000, 2) : '–'} mm (soll ${f(w * 1000, 2)}), w_zul = l/400 = 15 mm` });
  // elastisch: W_el,y = 557.2 cm³, M_Rd = 557.2 · 23.5 / 1.05 = 124.7 kNm
  const el = beamCheck({ profile: p, actions: a, plastic: false, limit: 0 });
  checks.push({ ok: near(el.mRd, ((p.Wy / 1000) * 23.5) / 1.05 / 100) && near(el.mRd, 124.7, 0.001) && el.sls === null, text: `elastisch: M_Rd = W_el,y · f_y / γ_M1 = ${f(el.mRd, 1)} kNm (soll 124.7), ohne Durchbiegung` });
  // γ_F auf M und V, nicht auf w
  const g = actionsOf(span6, 1.5);
  const rg = beamCheck({ profile: p, actions: g, limit: 400 });
  checks.push({ ok: near(g.Md, 67.5) && near(g.Vd, 45) && near(rg.sls.checks[0].w, r.sls.checks[0].w), text: `γ_F = 1.5: M_d = 67.5 kNm, V_d = 45 kN, w unverändert (Gebrauchslasten ohne γ_F)` });
  // 2x Profil: W, A_v, I und Eigengewicht doppelt
  const two = beamCheck({ profile: p, actions: a, count: 2, limit: 400 });
  checks.push({ ok: two.n === 2 && near(two.mRd, 2 * r.mRd) && near(two.vRd, 2 * r.vRd) && near(two.EI, 2 * r.EI) && near(two.gk, 2 * selfWeight(p)) && near(two.sls.checks[0].w, r.sls.checks[0].w / 2), text: `2x IPE 300: M_Rd = ${f(two.mRd, 1)} kNm, V_Rd = ${f(two.vRd, 1)} kN, EI und g_k doppelt, w halb so gross` });
  // Achse z: W_pl,z = 125.2 cm³ (Flansch bei Biegung um z: Klasse 1), A_v,y auf der sicheren Seite nur die Flansche
  // 2 · b · t_f = 2 · 150 · 10.7 = 3210 mm²
  const z = beamCheck({ profile: p, actions: a, axis: 'z', limit: 400 });
  checks.push({ ok: near(z.mRd, ((p.Wplz / 1000) * 23.5) / 1.05 / 100) && near(z.r.av, (2 * 150 * 10.7) / 100) && z.r.cls <= 2 && near(z.EI, (210000 * p.Iz) * 1e-9), text: `Achse z: M_Rd = W_pl,z · f_y / γ_M1 = ${f(z.mRd, 2)} kNm, A_v,y = 2 · b · t_f = ${f(z.r.av, 2)} cm² (soll 32.10), EI mit I_z` });
  checks.push({ ok: near(selfWeight(p), (p.g * 9.80665) / 1000) && near(p.g, (p.A * 7850) / 1e6, 1e-3), text: `g_k = ${p.g} kg/m · 9.80665 / 1000 = ${f(selfWeight(p), 4)} kN/m (g = A · 7850 kg/m³)` });
  // Profil ohne Güte: gewählte Güte bzw. S355 (Anzeige S355*); U-Profil: A_v mit (t_w + r)
  const upe = find('UPE 200');
  const any = beamCheck({ profile: upe, actions: a });
  const s235 = beamCheck({ profile: upe, actions: a, gradeFilter: 'S235' });
  checks.push({ ok: any.gradeText === 'S355*' && any.fy === 355 && s235.gradeText === 'S235*' && s235.fy === 235 && near(any.r.av, (upe.A - 2 * 80 * 11 + (6 + 13) * 11) / 100), text: `UPE 200 ohne Güte: ${any.gradeText} (f_y = ${any.fy}), mit Filter S235: ${s235.gradeText}; A_v = A − 2·b·t_f + (t_w + r)·t_f = ${f(any.r.av, 2)} cm²` });
  checks.push({ ok: yieldStrength('S275') === 275 && yieldStrength('S420') === 420 && yieldStrength('S460') === 460, text: 'f_y: S275 275, S420 420, S460 460 N/mm²' });
  // Liste: Filter, nur passende nach Gewicht (das leichteste oben, wie die Profilreihe in StatiCulator Web) bzw. nach Name
  const options = { limit: 400 };
  const list = beamCandidates({ library: lib(), filter: { preset: 'beam', family: 'IPE', grade: 'S235' }, actionsFor: () => a, ...options });
  const weights = list.rows.map((x) => x.profile.g);
  checks.push({ ok: list.rows.length > 5 && list.rows.every((x) => x.fits && x.profile.grade === 'S235') && weights.every((g, i) => i === 0 || g >= weights[i - 1]), text: `IPE S235, nur passende: ${list.rows.length} Profile, aufsteigend nach Gewicht (oben ${list.rows[0].label} mit ${f(weights[0], 1)} kg/m)` });
  const firstFit = lib().filter((x) => x.family === 'IPE' && x.grade === 'S235').find((x) => beamCheck({ profile: x, actions: a, ...options }).ok);
  checks.push({ ok: list.rows[0].profile === firstFit && list.lightest.profile === firstFit && firstFit.name === 'IPE 200', text: `oberstes und gewähltes Profil = leichtestes, das reicht (${firstFit.name}: M_Rd = ${f(beamCheck({ profile: firstFit, actions: a }).mRd, 1)} kNm ≥ 45 kNm), wie StatiCulator Web` });
  const noFit = beamCandidates({ library: lib(), filter: { preset: 'beam', family: 'IPE', grade: 'S235' }, actionsFor: () => a, ...options, onlyFit: false });
  checks.push({ ok: noFit.lightest && noFit.lightest.profile === firstFit && noFit.rows[0].label === 'IPE 80', text: 'ohne „nur passende“ (Liste nach Namen) wählt die Karte ebenfalls das leichteste passende' });
  const withSls = beamCandidates({ library: lib(), filter: { preset: 'beam', family: 'IPE', grade: 'S235' }, actionsFor: () => a, limit: 400, sls: true });
  checks.push({ ok: withSls.rows[0].profile.name === 'IPE 270' && withSls.rows.every((x) => x.sls.good), text: `„Profil auch nach Durchbiegung wählen“: oben ${withSls.rows[0].label} (w = ${f(withSls.rows[0].sls.checks[0].w * 1000, 1)} mm ≤ 15 mm)` });
  const all = beamCandidates({ library: lib(), filter: { preset: 'beam', family: 'IPE', grade: 'S235' }, actionsFor: () => a, onlyFit: false });
  checks.push({ ok: all.rows.length === 22 && all.rows[0].label === 'IPE 80' && all.rows[1].label === 'IPE 100' && all.rows.some((x) => x.fits === false), text: `ohne „nur passende“: alle 22 IPE nach Name (${all.rows.slice(0, 3).map((x) => x.label).join(', ')} …)` });
  const graded = beamCandidates({ library: lib(), filter: { preset: 'all', grade: 'S355' }, actionsFor: () => a, onlyFit: false });
  checks.push({ ok: graded.rows.every((x) => !x.profile.timber && (x.profile.grade === 'S355' || x.profile.grade === '')), text: 'Güte S355: Profile mit S355 und ohne Güte, kein Holz' });
  const doubled = beamCandidates({ library: lib(), filter: { preset: 'beam', family: 'IPE', grade: 'S235' }, actionsFor: () => a, double: true });
  checks.push({ ok: doubled.rows[0].label.startsWith('2× ') && doubled.rows[0].n === 2, text: `2x Profil in der Liste: ${doubled.rows[0].label}` });
  const none = beamCandidates({ library: lib(), filter: { preset: 'beam', family: 'IPE', grade: 'S235' }, actionsFor: () => ({ ...a, Md: 0, Vd: 0 }) });
  checks.push({ ok: !none.hasDemand && none.rows.length === 22 && none.rows.every((x) => x.fits === null), text: 'ohne Last im System: alle Profile ohne Ausnutzung (nur Profilwerte)' });
  // Querschnittsklasse (Biegung um y): HEA 260 S355 Klasse 3 (Flansch c/t = (260 − 7.5 − 48) / 2 / 12.5 = 8.18 > 10 ε = 8.14)
  // → elastisch mit der Spannung in Flanschmitte wie SIA 263 / C5: W̄_y = I_y / ((h − t_f)/2) = 10 455 / 11.875 = 880.4 cm³,
  // M_Rd = 880.4 · 35.5 / 1.05 = 297.7 kNm (W_el,y gäbe 282.8, plastisch 311.0 kNm)
  const hea = find('HEA 260', 'S355');
  const c3 = beamCheck({ profile: hea, actions: a });
  const wBar = (hea.Iy / 1e4) / ((hea.h - hea.tf) / 20);
  checks.push({ ok: c3.r.cls === 3 && c3.r.plastic === false && c3.r.elastic === 'class3' && near(c3.r.wBar, wBar) && near(c3.mRd, (wBar * 35.5) / 1.05 / 100) && near(c3.mRd, 297.7, 0.0005) && c3.ok, text: `HEA 260 S355 (Klasse 3): elastisch, W̄_y = I_y / ((h − t_f)/2) = ${f(wBar, 1)} cm³, M_Rd = W̄_y · f_y / γ_M1 = ${f(c3.mRd, 1)} kNm (soll 297.7; mit W_el,y ${f(((hea.Wy / 1000) * 35.5) / 1.05 / 100, 1)}, plastisch ${f(((hea.Wply / 1000) * 35.5) / 1.05 / 100, 1)})` });
  const c3el = beamCheck({ profile: hea, actions: a, plastic: false });
  const c3z = beamCheck({ profile: hea, actions: a, axis: 'z' });
  checks.push({ ok: !c3el.r.wBar && near(c3el.mRd, ((hea.Wy / 1000) * 35.5) / 1.05 / 100) && !c3z.r.wBar, text: `„elastisch“ gewählt: W_el,y wie eingestellt (M_Rd = ${f(c3el.mRd, 1)} kNm); um z ohne W̄ (Klasse ${c3z.r.cls})` });
  checks.push({ ok: beamCheck({ profile: find('HEA 260', 'S235'), actions: a }).r.plastic === true, text: 'HEA 260 S235 (Klasse 1/2): plastisch' });
  // Klasse 4: RRW 400x10 in S355 (Wand c/t = (400 − 30) / 10 = 37 > 42 ε = 34.2) – nicht nachgewiesen, nie automatisch gewählt
  const rrw4 = find('RRW 400x10');
  const c4 = beamCheck({ profile: rrw4, actions: a, gradeFilter: 'S355' });
  checks.push({ ok: c4.r.cls === 4 && c4.r.class4 && !c4.ok && c4.r.classEta > 1 && c4.parts.some(([n, e]) => n === 'Querschnittsklasse' && e > 1), text: `RRW 400x10 S355: Klasse 4 (c/t = ${f(c4.r.classPart.ratio, 2)} > ${f(c4.r.classPart.limit, 2)}), nicht erfüllt` });
  const hollow = beamCandidates({ library: lib(), filter: { preset: 'hollow', family: 'RRW', grade: 'S355' }, actionsFor: () => a, onlyFit: false });
  const class4Rows = hollow.all.filter((x) => x.r.class4);
  checks.push({ ok: class4Rows.length > 5 && class4Rows.every((x) => x.fits === false), text: `RRW S355: ${class4Rows.length} Profile der Klasse 4 in der Liste, alle ✕ (nicht wählbar)` });
  const manual4 = defaultDesign();
  Object.assign(manual4.beam, { preset: 'hollow', family: 'RRW', grade: 'S355', onlyFit: false, profile: 'RRW 400x10|' });
  const out4 = renderDesignHtml(manual4, { result: solve(span6), forces: internalForces(solve(span6)) }, { tables: { library: lib() }, model: span6 });
  const outline4 = stepOutline(out4.steps);
  checks.push({ ok: /d-head bad/.test(out4.top) && out4.top.includes('Querschnittsklasse 4') && outline4.proofs.some((x) => x.label === 'Querschnittsklasse' && x.rel === '>') && !outlineErrors(outline4, false).length, text: 'RRW 400x10 von Hand gewählt: Kopf „✕ … Querschnittsklasse 4“, Nachweiszeile Querschnittsklasse > 1.0' });
  // Katalogprofile (Spundwand, Larssen, Leichtprofil): plastisch gewählt → elastisch mit dem Katalogwert, ohne Querkraft
  const lar = find('Larssen 22');
  const cat = beamCheck({ profile: lar, actions: a, plastic: true });
  checks.push({ ok: cat.valid && cat.r.plastic === false && cat.r.elastic === 'catalog' && near(cat.W, lar.W / 1000) && cat.vRd === null && cat.section.perMetre, text: `Larssen 22 (je Meter Wand): plastisch gewählt → elastisch, W = ${f(cat.W, 0)} cm³/m, M_Rd = ${f(cat.mRd, 1)} kNm/m, Querkraft nicht nachgewiesen` });
  const wallDesign = defaultDesign();
  Object.assign(wallDesign.beam, { preset: 'sheet', category: '', family: 'LARSSEN', grade: '', onlyFit: false, profile: 'Larssen 22|' });
  const wallOut = renderDesignHtml(wallDesign, { result: solve(span6), forces: internalForces(solve(span6)) }, { tables: { library: lib() }, model: span6 });
  checks.push({ ok: wallOut.steps.includes('(je Meter Wand)') && wallOut.steps.includes('kNm/m') && wallOut.steps.includes('Katalogprofil') && stepOutline(wallOut.steps).steps.length === 5, text: 'Lösungsweg Larssen: Werte je Meter Wand, kNm/m, Hinweis „Katalogprofil → elastisch“, ohne Schritt Querkraft' });
  // Rundrohr: A_v = 2 · A / π (beide Achsen)
  const ror = lib().find((x) => x.family === 'ROR');
  const rr = beamCheck({ profile: ror, actions: a });
  checks.push({ ok: near(rr.r.av, (2 * ror.A) / Math.PI / 100, 1e-4) && near(beamCheck({ profile: ror, actions: a, axis: 'z' }).r.av, rr.r.av), text: `${ror.name}: A_v = 2 · A / π = ${f(rr.r.av, 2)} cm² um y und z` });
  return { title: 'Trägernachweis Stahl', source: 'wie im Unterricht und in StatiCulator Web (shared/beam-check.js); Liste wie ProfileLibraryWindow', checks };
}

function beamTimberTests() {
  const checks = [];
  const gl = find('160 x 400', 'GL24h');
  const a = actionsOf(span6);
  // W = 160 · 400² / 6 = 4.267 · 10⁶ mm³, M_Rd = W · f_m,d = 4.267 · 16 = 68.27 kNm (ohne k_h wie im Unterricht);
  // V_Rd = b · h · f_v,d / 1.5 = 160 · 400 · 1.8 / 1.5 = 76.8 kN
  let r = beamCheck({ profile: gl, actions: a, limit: 400 });
  checks.push({ ok: near(r.mRd, (160 * 400 ** 2 / 6) * 16 / 1e6) && near(r.vRd, 76.8) && near(r.r.etaM, 45 / r.mRd) && near(r.r.etaV, 30 / 76.8), text: `GL24h 160/400: M_Rd = W · f_m,d = ${f(r.mRd, 2)} kNm (soll 68.27), V_Rd = b · h · f_v,d / 1.5 = ${f(r.vRd, 1)} kN (soll 76.8)` });
  // Feuchte: η_w = 0.8 auf f_m,d, f_v,d und f_c,90,d
  const wet = beamCheck({ profile: gl, actions: a, etaW: 0.8, lA: 100 });
  checks.push({ ok: near(wet.mRd, r.mRd * 0.8) && near(wet.vRd, 76.8 * 0.8) && wet.bearing.list.length === 2 && near(wet.bearing.list[0].sigma, 30000 / (160 * 100)) && near(wet.bearing.list[0].fc90d, 1.9 * 0.8) && !wet.bearing.ok, text: `η_w = 0.8, l_A = 100 mm: σ_c,90,d = 30 000 / (160 · 100) = ${f(wet.bearing.list[0].sigma, 3)} N/mm² > f_c,90,d = 1.52 → Querdruck nicht erfüllt` });
  const need = beamCheck({ profile: gl, actions: a });
  checks.push({ ok: need.bearing.ok && near(need.bearing.lAerfMax, 30000 / (160 * 1.9)) && need.bearing.eta === null, text: `ohne l_A: nötige Auflagerlänge l_A = 30 000 / (160 · 1.9) = ${f(need.bearing.lAerfMax, 1)} mm (kein Nachweis)` });
  // Durchbiegung: E_0,mean · I = 11 500 · 160 · 400³ / 12 = 9813 kNm²
  const EI = 11500 * (160 * 400 ** 3) / 12 * 1e-9;
  checks.push({ ok: near(r.EI, EI) && near(r.sls.checks[0].w, (5 * 10 * 6 ** 4) / (384 * EI), 1e-9), text: `E_0,mean · I_y = ${f(r.EI, 0)} kNm², w = ${f(r.sls.checks[0].w * 1000, 2)} mm` });
  // Biegung um z: Balken liegt flach, b = 400, h = 160
  const z = beamCheck({ profile: gl, actions: a, axis: 'z' });
  checks.push({ ok: z.b === 400 && z.h === 160 && near(z.mRd, (400 * 160 ** 2 / 6) * 16 / 1e6) && near(z.vRd, 76.8), text: `um z (flach): b/h = 400/160, M_Rd = ${f(z.mRd, 2)} kNm, V_Rd = 76.8 kN` });
  const c24 = find('120 x 240', 'C24');
  r = beamCheck({ profile: c24, actions: a, count: 2 });
  checks.push({ ok: r.n === 1 && near(r.mRd, (120 * 240 ** 2 / 6) * 14.1 / 1e6), text: `C24 120/240: f_m,d = 14.1, „2x Profil“ gilt nicht für Holz (n = ${r.n})` });
  checks.push({ ok: near(selfWeight(c24), 5 * 0.12 * 0.24, 1e-12) && near(selfWeight(find('120 x 240', 'D30')), 7.5 * 0.12 * 0.24, 1e-12), text: `Eigengewicht g_k = γ_g · A: C24 ${f(selfWeight(c24), 4)} kN/m (5 kN/m³), D30 ${f(selfWeight(find('120 x 240', 'D30')), 4)} kN/m (7.5 kN/m³)` });
  const wood = beamCandidates({ library: lib(), filter: { preset: 'beam', category: 'Holz' }, actionsFor: () => a, double: true });
  checks.push({ ok: wood.context.onlyTimber && wood.multiplier === 1 && wood.rows.length > 0 && wood.rows.every((x) => x.profile.timber && x.fits), text: `Kategorie Holz: ${wood.rows.length} passende Querschnitte (oben ${wood.rows[0].label} ${wood.rows[0].profile.grade})` });
  checks.push(...timberBeamTableChecks(TIMBER_CLASSES));
  // kurze Auflagerlänge: Der Querdruck bestimmt die Wahl nicht (wie StatiCulator Web) – gewählt wird der leichteste
  // Querschnitt nach Biegung und Schub, der Querdruck steht als eigene Nachweiszeile (rot) mit der nötigen Länge l_A
  const woodDesign = defaultDesign();
  Object.assign(woodDesign.beam, { material: 'timber', category: 'Holz', family: '', grade: 'GL24h', lA: 30, double: true });
  const woodOut = renderDesignHtml(woodDesign, { result: solve(span6), forces: internalForces(solve(span6)) }, { tables: { library: lib() }, model: span6 });
  const woodOutline = stepOutline(woodOut.steps);
  const lightWood = beamCandidates({ library: lib(), filter: { preset: 'beam', category: 'Holz', family: '', grade: 'GL24h' }, actionsFor: () => a, lA: 30 }).lightest;
  const lAerf = Math.ceil((30 * 1000) / (lightWood.profile.b * 1.9) - 1e-9);
  const bearingLines = woodOutline.proofs.filter((x) => x.label.startsWith('Querdruck'));
  checks.push({ ok: !woodOut.top.includes('Kein Profil reicht') && /d-head bad/.test(woodOut.top) && woodOut.top.includes(`Querdruck (l<sub>A</sub> ≥ ${lAerf} mm nötig)`) && woodOutline.steps.length === 8 && bearingLines.length === 2 && bearingLines.every((x) => !x.ok && x.rel === '>') && woodOutline.proofs.find((x) => x.label === 'Biegung').ok,
    text: `GL24h mit l_A = 30 mm: gewählt ${lightWood.label} (leichtester nach Biegung und Schub), voller Lösungsweg mit ${woodOutline.steps.length} Schritten, Querdruck A/B ${bearingLines.map((x) => `${x.value} > 1.0`).join(', ')}, Kopf „Querdruck (l_A ≥ ${lAerf} mm nötig)“` });
  return { title: 'Trägernachweis Holz', source: 'wie im Unterricht und in StatiCulator Web: SIA 265 (ohne k_h)', checks };
}

// Eigengewicht: M_d mit g_k, E, I und A des Profils neu gerechnet; bei γ_F = 1 zählt g_k mit γ_G = 1.35
// (Einfeldträger: (q + 1.35 · g_k) · L² / 8, Prüfrunde 12.12.; vorher (q + g_k) · L² / 8)
function selfWeightTests() {
  const checks = [];
  const tables = { library: lib() };
  const last = { result: solve(span6), forces: internalForces(solve(span6)) };
  const d = defaultDesign();
  d.beam.selfWeight = true;
  d.beam.profile = 'IPE 300|S235';
  const out = renderDesignHtml(d, last, { tables, model: span6 });
  const g = selfWeight(find('IPE 300', 'S235'));
  const expected = ((10 + 1.35 * g) * 36) / 8;
  const source = [...out.steps.matchAll(/<code>([^<]*)<\/code>/g)].map((m) => m[1]).join(' ');
  checks.push({ ok: source.includes(`M_d = |M|_{\\max} = \\underline{\\underline{${expected.toFixed(2)}\\,\\text{kNm}}}`) && out.steps.includes('Eigengewicht IPE 300: g<sub>k</sub> = 0.414 kN/m'), text: `Einfeldträger 6 m, q = 10 kN/m, IPE 300 mit g_k = ${f(g, 4)} kN/m: M_d = (10 + 1.35 · g_k) · 6² / 8 = ${f(expected, 2)} kNm, Eigengewicht als Angabe in Schritt 1` });
  const withOld = solve({ ...span6, beam: { ...span6.beam, selfWeight: true, g: 1 } }).core.maxMoment;
  checks.push({ ok: near(withOld, (11 * 36) / 8) && near(solve({ ...span6, beam: { ...span6.beam, selfWeight: false, g: 1 } }).core.maxMoment, 45), text: `Eigengewicht eines früher übernommenen Profils (g = 1 kN/m): ohne Haken zählt M ohne g (${f(45)} statt ${f(withOld)} kNm)` });
  const old = { ...span6, beam: { ...span6.beam, selfWeight: true, g: 1 } };
  const oldOut = renderDesignHtml({ ...defaultDesign(), beam: { ...defaultDesign().beam, profile: 'IPE 300|S235' } }, { result: solve(old), forces: internalForces(solve(old)) }, { tables, model: old });
  checks.push({ ok: oldOut.steps.includes('\\underline{\\underline{45.00\\,\\text{kNm}}}') && oldOut.steps.includes('früher übernommenen Profils'), text: 'ohne Haken „Eigengewicht“: M_d = 45.00 kNm ohne das Eigengewicht des übernommenen Profils (Hinweis in Schritt 1)' });
  return { title: 'Eigengewicht im Trägernachweis', source: 'ProfileLibraryWindow.ProfileCanvasMomentKNMWithStatus, ProfileBaseMomentKNM', checks };
}

// Durchbiegung beim Durchlaufträger und am Kragarm: je Feld w ≤ l / 400, je Kragarm w ≤ 2 · c / 400
function deflectionTests() {
  const checks = [];
  const EI = 2.1 * 8360; // kNm², wie das System (IPE 300)
  // Zweifeldträger 2 × 5 m, q = 10 kN/m: w_max = q · l⁴ / (185 · EI) (Tabelle, genau 0.005416 · q · l⁴ / EI) bei 0.4215 · l
  const two = { ...span6, axis: [{ x: 0, z: 0 }, { x: 10, z: 0 }], supports: [{ name: 'A', type: 'fest', x: 0 }, { name: 'B', type: 'rolle', x: 5 }, { name: 'C', type: 'rolle', x: 10 }], loads: [{ kind: 'q', dir: 'down', value: 10, x1: 0, x2: 10 }] };
  const spans = deflectionSpans(solve(two));
  const wTab = (0.005416 * 10 * 5 ** 4) / EI;
  checks.push({ ok: spans.fields.length === 2 && spans.fields[0].what === 'Feld A–B' && spans.fields[1].what === 'Feld B–C' && near(spans.fields[0].max.w, wTab, 0.001) && Math.abs(spans.fields[0].max.x - 0.4215 * 5) < 0.01 && !spans.cantilevers.length, text: `Zweifeldträger 2 × 5 m: Feld A–B und Feld B–C, w = ${f(spans.fields[0].max.w * 1000, 2)} mm bei x = ${f(spans.fields[0].max.x, 3)} m (Tabelle ${f(wTab * 1000, 2)} mm bei 2.108 m)` });
  // Kragarm mit Gleichlast, Einspannung links: w_Ende = q · L⁴ / (8 · EI), w_zul = 2 · L / 400
  const cant = { ...span6, supports: [{ name: 'A', type: 'einspannung', x: 0 }] };
  const sc = deflectionSpans(solve(cant));
  checks.push({ ok: !sc.fields.length && sc.cantilevers.length === 1 && sc.cantilevers[0].side === 'rechts' && near(sc.cantilevers[0].w, (10 * 6 ** 4) / (8 * EI), 1e-9) && near(sc.cantilevers[0].length, 6), text: `Kragarm 6 m: Kragarm rechts, w = q·L⁴/(8·EI) = ${f(sc.cantilevers[0].w * 1000, 2)} mm, w_zul = 2 · 6000 / 400 = 30 mm` });
  // Einspannung und Rollenlager: ein Feld (Einspannung zählt als Lager), w_max = q · l⁴ / (185 · EI)
  const clamp = { ...span6, supports: [{ name: 'A', type: 'einspannung', x: 0 }, { name: 'B', type: 'rolle', x: 6 }] };
  const sp = deflectionSpans(solve(clamp));
  checks.push({ ok: sp.fields.length === 1 && sp.fields[0].what === 'Feld' && near(sp.fields[0].max.w, (10 * 6 ** 4) / (185 * EI), 0.002), text: `Einspannung und Rolle: ein Feld, w = ${f(sp.fields[0].max.w * 1000, 2)} mm (Tabelle q·l⁴/(185·EI) = ${f((10 * 6 ** 4) / (185 * EI) * 1000, 2)} mm)` });
  // Träger mit Kragarm: Endlast 20 kN, Feld 4 m, Kragarm 2 m: w_Ende = F·a²·(L + a)/(3·EI), Feld hebt sich
  const over = { ...span6, supports: [{ name: 'A', type: 'fest', x: 0 }, { name: 'B', type: 'rolle', x: 4 }], loads: [{ kind: 'F', dir: 'down', value: 20, x: 6 }] };
  const so = deflectionSpans(solve(over));
  const checksOver = serviceabilityChecks(so.fields, so.cantilevers, 400);
  checks.push({ ok: so.cantilevers.length === 1 && near(so.cantilevers[0].w, (20 * 4 * 6) / (3 * EI), 1e-9) && checksOver.checks[0].up && checksOver.checks[1].what === 'Kragarm rechts' && near(checksOver.checks[1].allowed, (2 * 2) / 400), text: `Kragarm 2 m mit Endlast: w_Ende = ${f(so.cantilevers[0].w * 1000, 2)} mm, w_zul = 2 · 2000 / 400 = 10 mm; im Feld nach oben` });
  // Kragarm, der sich innen stärker durchbiegt als am Ende: Feld 6 m mit q = 10, Kragarm 2 m mit q = 17.5 kN/m.
  // Von Hand ab Lager B (u nach aussen): Drehwinkel am Lager θ = (q₁ l³ / 24 − q₂ c² l / 6) / EI = (90 − 70) / EI (der
  // Kragarm hebt sich), w(u) = −θ u + q₂ (6 c² u² − 4 c u³ + u⁴) / (24 EI); grösster Betrag innen (u ≈ 0.95 m), am Ende
  // nur w(c) = (−40 + 35) / EI.
  const inner = { ...span6, axis: [{ x: 0, z: 0 }, { x: 8, z: 0 }], supports: [{ name: 'A', type: 'fest', x: 0 }, { name: 'B', type: 'rolle', x: 6 }], loads: [{ kind: 'q', dir: 'down', value: 10, x1: 0, x2: 6 }, { kind: 'q', dir: 'down', value: 17.5, x1: 6, x2: 8 }] };
  const si = deflectionSpans(solve(inner));
  const hand = (u) => (-20 * u + (17.5 * (6 * 4 * u * u - 4 * 2 * u ** 3 + u ** 4)) / 24) / EI;
  let worst = { w: 0, x: 0 };
  for (let k = 1; k <= 2000; k++) { const u = (2 * k) / 2000; if (Math.abs(hand(u)) > Math.abs(worst.w)) worst = { w: hand(u), x: u }; }
  const ci = si.cantilevers[0];
  checks.push({ ok: !ci.tip && ci.w < 0 && near(ci.w, worst.w, 1e-4) && Math.abs(ci.x - 6 - worst.x) < 0.01 && Math.abs(hand(2)) < Math.abs(worst.w), text: `Kragarm innen stärker als am Ende: w = ${f(ci.w * 1000, 3)} mm nach oben bei x = ${f(ci.x, 2)} m (von Hand ${f(worst.w * 1000, 3)} mm bei ${f(6 + worst.x, 2)} m; am Ende nur ${f(hand(2) * 1000, 3)} mm)` });
  return { title: 'Durchbiegung je Feld und Kragarm', source: 'Rechenkern (beam-line.js), Bautabellen', checks };
}

// Gleicher Lösungsweg wie StatiCulator Web für dieselben Fälle (shared/tests-beam.js)
// Render-Funktionen der gemeinsamen Fälle (auch für die englischen Prüfungen, js/tests-english.js)
export function beamCaseRender(c, opts = {}) {
  const tables = { library: lib() };
  {
    const model = {
      axis: [{ x: 0, z: 0 }, { x: c.system.length, z: 0 }],
      beam: { E: 210000, I: 8360, A: 53.8 },
      supports: c.system.supports.map(([type, x], i) => ({ name: 'ABCDEF'[i], type, x, z: null })),
      loads: c.system.loads.map((l) => ({ kind: 'q', dir: 'down', value: l.q, x1: l.x1, x2: l.x2, name: '' })),
      pivot: 'B',
    };
    const result = solve(model);
    const d = defaultDesign();
    const x = c.design;
    Object.assign(d.beam, { gamma: x.gamma, limit: x.limit, qSpan: x.qSpan ?? null, source: x.source || 'system', M: x.M ?? null, V: x.V ?? null, onlyFit: false });
    if (x.material === 'steel') Object.assign(d.beam, { family: x.family, grade: x.grade, plastic: x.plastic, profile: `${x.profile}|${x.grade}` });
    else Object.assign(d.beam, { material: 'timber', category: 'Holz', family: '', grade: x.timber, profile: `${x.b} x ${x.h}|${x.timber}`, exposure: x.exposure, lA: x.lA });
    return renderDesignHtml(d, { result, forces: internalForces(result) }, { tables, model, explain: !!opts.explain }).steps;
  }
}

function sameOutlineTests() {
  return { title: 'Trägernachweis: gleicher Lösungsweg wie StatiCulator Web', source: 'shared/tests-beam.js (erwartete Gliederung für beide Apps)', checks: beamOutlineChecks(beamCaseRender) };
}

// Gleicher Lösungsweg wie StatiCulator Web für dieselben Stützen (shared/tests-column.js): N_d von Hand, ein Eulerfall
// für beide Achsen, das Profil von Hand gewählt (Profil ohne eigene Güte mit der Güte im Filter)
// Zugstab: gleicher Lösungsweg wie StatiCulator Web ab Schritt 2 (shared/tests-column.js). BeamSmith: Lager auf der
// Achse, dessen Auflagerkraft nach unten zeigt; das Profil von Hand gewählt
export function tensionCaseRender(c, opts = {}) {
  const tables = { library: lib() };
  {
    const model = {
      axis: [{ x: 0, z: 0 }, { x: c.system.length, z: 0 }],
      beam: { E: 210000, I: 8360, A: 53.8 },
      supports: c.system.supports.map(([type, x], i) => ({ name: 'ABCDEF'[i], type, x, z: 'ABCDEF'[i] === c.support ? -3 : null })),
      loads: c.system.loads.map((l) => (Number.isFinite(l.F)
        ? { kind: 'F', dir: 'down', value: l.F, x: l.x, name: '' }
        : { kind: 'q', dir: 'down', value: l.q, x1: l.x1, x2: l.x2, name: '' })),
      pivot: 'B',
    };
    const result = solve(model);
    const d = defaultDesign();
    const x = c.design;
    d.tab = 'column';
    Object.assign(d.column, { source: 'support', support: c.support, gamma: c.gamma, onlyFit: false });
    if (x.material === 'steel') {
      const own = find(x.profile, x.grade);
      Object.assign(d.column, { category: '', family: x.family, grade: x.grade, profile: `${x.profile}|${own ? x.grade : ''}` });
    } else {
      Object.assign(d.column, { material: 'timber', category: 'Holz', family: '', grade: x.timber, profile: `${x.b} x ${x.h}|${x.timber}`, exposure: { dry: 0, partial: 1, wet: 2 }[x.exposure] });
    }
    return renderDesignHtml(d, { result, forces: internalForces(result) }, { tables, model, explain: !!opts.explain }).steps;
  }
}

function sameTensionTests() {
  return { title: 'Zugstab: gleicher Lösungsweg wie StatiCulator Web', source: 'shared/tests-column.js (Schritte ab dem zweiten gleich in beiden Apps)', checks: tensionOutlineChecks(tensionCaseRender) };
}

export function columnCaseRender(c, opts = {}) {
  const tables = { library: lib() };
  const lastOf = () => { const r = solve(span6); return { result: r, forces: internalForces(r) }; };
  {
    const d = defaultDesign();
    const x = c.design;
    d.tab = 'column';
    Object.assign(d.column, {
      source: 'manual', N: x.N, gammaN: x.gamma ?? 1, L: x.L, euler: x.euler, beta: x.beta ?? null,
      zOwn: !!x.zOwn, Lz: x.Lz ?? null, eulerZ: x.eulerZ ?? 2, betaZ: x.betaZ ?? null, onlyFit: false,
    });
    if (x.material === 'steel') {
      const own = find(x.profile, x.grade);
      Object.assign(d.column, { category: '', family: x.family, grade: x.grade, profile: `${x.profile}|${own ? x.grade : ''}` });
    } else {
      Object.assign(d.column, { material: 'timber', category: 'Holz', family: '', grade: x.timber, profile: `${x.b} x ${x.h}|${x.timber}`, exposure: { dry: 0, partial: 1, wet: 2 }[x.exposure], kcTable: x.table });
    }
    return renderDesignHtml(d, lastOf(), { tables, model: span6, explain: !!opts.explain }).steps;
  }
}

function sameColumnTests() {
  return { title: 'Stützennachweis: gleicher Lösungsweg wie StatiCulator Web', source: 'shared/tests-column.js (erwartete Schritte, Bausteine und Formeln für beide Apps)', checks: columnOutlineChecks(columnCaseRender) };
}

// ---------- Stützennachweis ----------

function columnSteelTests() {
  const checks = [];
  // Knicklinien je Familie (ROR c: Herstellung im Katalog nicht sicher warmgefertigt)
  const curve = (name, grade = '') => {
    const p = find(name, grade) || find(name, 'S235');
    return `${bucklingCurve(p, 'y')}${bucklingCurve(p, 'z')}`;
  };
  const expected = [['IPE 300', 'ab'], ['HEB 200', 'bc'], ['HEA 1000', 'ab'], ['HEB 600', 'ab'], ['RRW 100x10', 'aa'], ['RRK 300x200x8', 'cc'], ['UPE 200', 'cc'], ['UPN 200', 'cc'], ['ROR 168.3x5', 'cc']];
  const got = expected.map(([n]) => curve(n));
  checks.push({ ok: got.every((g, i) => g === expected[i][1]), text: `Knicklinien y/z: ${expected.map(([n], i) => `${n} ${got[i]}`).join(', ')}` });
  const thick = { kind: 'I', family: 'HEM', h: 500, b: 300, tw: 20, tf: 45, r: 27 };
  const veryThick = { ...thick, tf: 110 };
  checks.push({ ok: sharedCurve(thick, 'y') === 'b' && sharedCurve(thick, 'z') === 'c' && sharedCurve(veryThick, 'y') === 'd' && sharedCurve(veryThick, 'z') === 'd', text: '(h − t_f)/b > 1.2 mit t_f > 40 mm: y b, z c; t_f > 100 mm: d' });
  // Handrechnung HEB 200 S235, L = 3 m, Fall 2 (β = 1), wie im Unterricht in cm: λ_K = L_K / i_z, λ̄_K = λ_K / λ_E,
  // Kurve c, χ_K genau (gezeigt auf drei Stellen, G-A2/G-R2), N_K,Rd = χ_K · A · f_y / γ_M1
  const p = find('HEB 200', 'S235');
  const L = 3000;
  const z = columnCheck(p, 1, L, { gradeFilter: 'S235' }).z;
  const iz = p.iz / 10;
  const lam = (300 / iz) / (Math.PI * Math.sqrt(210000 / 235));
  const phi = 0.5 * (1 + 0.49 * (lam - 0.2) + lam * lam);
  const chi = 1 / (phi + Math.sqrt(phi * phi - lam * lam));
  const nb = (chi * (p.A / 100) * 23.5) / 1.05;
  const Ncr = (Math.PI ** 2 * 210000 * p.Iz) / L ** 2 / 1000;
  checks.push({ ok: near(z.ncr, Ncr, 1e-4) && near(z.i, iz) && near(z.lambdaRel, lam) && z.curve === 'c' && near(z.chi, chi, 1e-12) && near(z.nrd, nb), text: `HEB 200 S235 um z, L_K = 3 m: λ_K = 300 / ${f(iz, 2)} = ${f(300 / iz, 1)}, λ̄_K = ${f(lam)}, Kurve c, χ_K = ${f(chi, 4)}, N_K,Rd = ${f(chi, 4)} · ${f(p.A / 100, 2)} · 23.5 / 1.05 = ${f(nb, 1)} kN (N_cr = ${f(Ncr, 0)} kN)` });
  const full = columnCheck(p, 500, L, { gradeFilter: 'S235' });
  checks.push({ ok: full.axis === 'z' && near(full.z.nrd, nb) && near(full.eta, 500 / full.nrd), text: `N_K,Rd,z = ${f(full.z.nrd, 1)} kN aus der Formel (keine Tabelle), massgebend ${full.axis}, η = ${f(full.eta * 100, 2)} %` });
  checks.push({ ok: steelReduction(0.15, CURVE_ALPHA.a) === 1 && steelReduction(0, 0.34) === 1, text: 'χ = 1 bei kleiner Schlankheit' });
  // f_y: Güte des Profils, sonst Filter, sonst S355
  const rrw = find('RRW 100x10');
  const fyOf = (x, filter) => columnCheck(x, 1, 3000, { gradeFilter: filter }).fy;
  checks.push({ ok: fyOf(rrw, '') === 355 && fyOf(rrw, 'S235') === 235 && fyOf(find('HEB 200', 'S460'), 'S235') === 460, text: 'f_y im Stützenfinder: Profilgüte vor Filter, ohne beides S355' });
  // Euler: L_K = β · L
  checks.push({ ok: [2, 1, 0.7, 0.5].every((k, i) => near(columnCheck(p, 100, 3000 * k, { gradeFilter: 'S235' }).nrd, columnCheck(p, 100, [6000, 3000, 2100, 1500][i], { gradeFilter: 'S235' }).nrd)), text: 'Eulerfälle 1–4: β = 2, 1, 0.7, 0.5' });
  // Rundrohr: Nenndurchmesser nach EN 10220 (Katalog 168 → 168.3), Werte aus D × t, Kurve c
  const tube = find('ROR 168.3x5');
  const D = 168.3;
  const d = D - 10;
  const At = (Math.PI * (D * D - d * d)) / 4;
  const rt = columnCheck(tube, 300, 3000, { gradeFilter: 'S355' });
  checks.push({ ok: tube && !find('ROR 168x5') && near(tube.A, At, 1e-9) && near(tube.h, 168.3) && rt.y.curve === 'c' && rt.y.alpha === 0.49 && near(rt.y.nrd, rt.z.nrd),
    text: `ROR 168.3x5 (Hirnböck „168x5“, D nach EN 10220): A = π (D² − d²)/4 = ${f(At, 1)} mm², Kurve c (α = 0.49), N_K,Rd (3 m, S355) = ${rt && f(rt.nrd, 1)} kN um y und z gleich` });
  return { title: 'Stützennachweis Stahl', source: 'gleich wie StatiCulator Web (shared/column-check.js), SIA 263 Figur 7 (shared/steel-buckling.js)', checks };
}

function columnTimberTests() {
  const checks = [];
  // C24 120 x 120, L = 3 m, Fall 2: λ = 3000 / (120/√12), λ_rel = λ / 57, β_c = 0.2, f_c,0,d = 12.4; k_c genau (G-A2/G-R2)
  const p = find('120 x 120', 'C24');
  const i = 120 / Math.sqrt(12);
  const lamRel = 3000 / i / 57;
  const kcOf = (l, beta) => { const k = 0.5 * (1 + beta * (l - 0.3) + l * l); return 1 / (k + Math.sqrt(k * k - l * l)); };
  const kc = kcOf(lamRel, 0.2);
  const nrd = (kc * 12.4 * 120 * 120) / 1000;
  const r = columnCheck(p, 50, 3000, { exposureFactor: 1, table: false });
  checks.push({ ok: near(r.nrd, nrd) && near(r.lambdaRel, lamRel) && r.gov.betaC === 0.2 && r.gov.lambda0 === 57 && near(r.gov.kc, kc, 1e-12), text: `C24 120 x 120, L_K = 3 m, k_c nach Formel: λ_rel = ${f(lamRel)}, k_c = ${f(kc, 4)}, N_K,Rd = ${f(nrd, 2)} kN (Rechnung ${f(r.nrd, 2)})` });
  // Tabellenzeile HBT (Standard, wie StatiCulator Web): λ_rel 1.316 → Zeile 1.32, nur zur Erklärung; gerechnet wird mit
  // dem genauen k_c (Entscheid G-A2/G-R2)
  const row = Math.round(Math.ceil(Math.round(lamRel * 100) / 100 / 0.02 - 1e-9) * 2) / 100;
  const t = columnCheck(p, 50, 3000, {});
  checks.push({ ok: t.table && near(t.gov.used, row) && near(t.gov.kcRow, kcOf(row, 0.2), 1e-12) && near(t.gov.kc, kc, 1e-12) && near(t.nrd, nrd), text: `Tabellenzeile HBT: λ_rel = ${f(lamRel)} → Zeile ${f(row, 2)} mit k_c ${f(kcOf(row, 0.2))} zur Erklärung; gerechnet mit k_c = ${f(kc, 4)}, N_K,Rd = ${f(t.nrd, 2)} kN wie nach Formel` });
  const wet = columnCheck(p, 50, 3000, { exposureFactor: 0.8, table: false });
  checks.push({ ok: near(wet.nrd, nrd * 0.8), text: `η_w = 0.8: N_K,Rd = ${f(wet.nrd, 2)} kN` });
  // Brettschichtholz: λ_0 = 60, β_c = 0.1, f_c,0,d GL24h 16.0, GL24c 14.3
  const gl = find('160 x 200', 'GL24h');
  const iz = 160 / Math.sqrt(12);
  const lr = 4000 / iz / 60;
  const kcGl = kcOf(lr, 0.1);
  const g = columnCheck(gl, 100, 4000, { table: false });
  checks.push({ ok: g.axis === 'z' && near(g.nrd, (kcGl * 16 * 160 * 200) / 1000) && g.gov.betaC === 0.1 && g.gov.lambda0 === 60, text: `GL24h 160 x 200, L_K = 4 m: um z, k_c = ${f(kcGl, 4)}, N_K,Rd = ${f(g.nrd, 2)} kN` });
  checks.push({ ok: near(columnCheck(find('160 x 200', 'GL24c'), 100, 4000, { table: false }).nrd, (kcGl * 14.3 * 160 * 200) / 1000), text: 'GL24c: f_c,0,d = 14.3 N/mm²' });
  checks.push({ ok: timberReduction(0.29, 0.2) === 1 && timberReduction(0.3, 0.1) <= 1, text: 'k_c = 1 für λ_rel < 0.3' });
  // Eigenes Beispiel (frei gewählt), Tabellenzeile (Schritt 0.02) zur Erklärung: C24 100/200, L_K = 2.95 m, N_d = 60 kN.
  // Von Hand: i_z = 100/√12 = 28.87 mm, λ = 2950 / 28.87 = 102.19, λ_rel = λ/57 = 1.793 → 1.79 (ungerade Hundertstel)
  // → Tabellenzeile 1.80; k = 0.5 · (1 + 0.2 · (1.80 − 0.3) + 1.80²) = 2.27, k_c = 1 / (2.27 + √(2.27² − 1.80²)) = 0.274.
  // Gerechnet wird seit G-A2/G-R2 mit dem genauen λ_rel = 1.793: k = 2.2564, k_c = 0.2758;
  // N_K,Rd = 0.2758 · 12.4 · 20 000 = 68.39 kN ≥ 60 kN (mit der Zeile wären es 67.95 kN)
  const own = columnCheck(find('100 x 200', 'C24'), 60, 2950, {});
  checks.push({ ok: own.axis === 'z' && near(own.gov.lambdaRel, 2950 / (100 / Math.sqrt(12)) / 57, 1e-9) && near(own.gov.used, 1.8) && Math.abs(own.gov.kcRow - 0.274) < 0.0005 && Math.abs(own.gov.kc - 0.2758) < 0.00005 && Math.abs(own.nrd - 68.39) < 0.005 && own.ok,
    text: `C24 100/200, L_K = 2.95 m: λ_rel = ${f(own.gov.lambdaRel, 3)} → Zeile ${f(own.gov.used, 2)} mit k_c ${f(own.gov.kcRow)} zur Erklärung; gerechnet k_c = ${f(own.gov.kc, 4)}, N_K,Rd = ${f(own.nrd, 2)} kN (von Hand Zeile 1.80, 0.274; genau 0.2758, 68.39 kN)` });
  return { title: 'Stützennachweis Holz', source: 'gleich wie StatiCulator Web (shared/column-check.js): SIA 265, k_c genau nach Formel, Tabellenzeile HBT (S. 52) zur Erklärung', checks };
}

// ---------- Sortierung und Filter ----------

function sortTests() {
  const checks = [];
  // Stützenliste wie StatiCulator Web: passende nach Gewicht (das leichteste oben, gewählt), dann die zu schwachen
  const list = columnCandidates({ library: lib(), filter: { family: 'HEB', grade: 'S235' }, NEd: 1500, lcrMM: 4000, onlyFit: false });
  const fits = list.rows.filter((r) => r.ok);
  const weights = fits.map((r) => r.profile.g);
  const firstFail = list.rows.findIndex((r) => !r.ok);
  const okOrder = weights.every((w, i) => i === 0 || w >= weights[i - 1]) && (firstFail < 0 || list.rows.slice(firstFail).every((r) => !r.ok))
    && list.rows.slice(firstFail).every((r, i, a) => i === 0 || r.eta >= a[i - 1].eta);
  const lightest = lib().filter((x) => x.family === 'HEB' && x.grade === 'S235').sort((x, y) => x.g - y.g).find((x) => columnCheck(x, 1500, 4000, { gradeFilter: 'S235' }).ok);
  checks.push({ ok: okOrder && list.rows.length === 24 && list.lightest && list.lightest.profile === lightest && list.rows[0].profile === lightest, text: `HEB S235, N_d = 1500 kN, L_K = 4 m: ${fits.length} passende nach Gewicht (oben und gewählt das leichteste: ${list.rows[0].profile.name}), dann ${list.rows.length - fits.length} zu schwache, das knappste zuerst` });
  const fit = columnCandidates({ library: lib(), filter: { family: 'HEB', grade: 'S235' }, NEd: 1500, lcrMM: 4000, onlyFit: true });
  checks.push({ ok: fit.rows.length === fits.length && fit.rows[0] && fit.rows[0].profile === list.rows[0].profile, text: '„nur passende“: dieselbe Reihenfolge ohne die zu schwachen' });
  // Um z anders gehalten (wie StatiCulator Web): eigene Knicklänge je Achse, auch für N_cr; um z nur halb so lang
  // gehalten, knickt ein HEB nicht mehr zwingend um z
  const own = columnCheck(find('HEB 200', 'S235'), 810, { y: 4000, z: 2500 }, { gradeFilter: 'S235' });
  const ncrY = (Math.PI ** 2 * 210000 * own.section.Iy * 1e4) / 4000 ** 2 / 1000;
  const ncrZ = (Math.PI ** 2 * 210000 * own.section.Iz * 1e4) / 2500 ** 2 / 1000;
  checks.push({ ok: own.shared.y.Lk === 4 && own.shared.z.Lk === 2.5 && near(own.y.ncr, ncrY, 1e-9) && near(own.z.ncr, ncrZ, 1e-9) && own.axis === 'z' && Math.abs(own.nrd - 1448.0) < 0.05, text: `HEB 200 S235, L_K,y = 4.00 m, L_K,z = 2.50 m: N_K,Rd,y = ${own.y.nrd.toFixed(1)}, N_K,Rd,z = ${own.z.nrd.toFixed(1)} kN (soll 1448.0 um z mit genauem χ; mit χ auf drei Stellen waren es 1448.7), N_cr je Achse mit der eigenen Länge` });
  const ownList = columnCandidates({ library: lib(), filter: { family: 'HEB', grade: 'S235' }, NEd: 1500, lcrMM: { y: 4000, z: 2000 }, onlyFit: false });
  checks.push({ ok: ownList.rows.length === 24 && ownList.rows.every((r) => r.shared.y.Lk === 4 && r.shared.z.Lk === 2), text: `Liste mit L_K,y = 4 m und L_K,z = 2 m: alle ${ownList.rows.length} Profile mit den beiden Längen gerechnet (leichtestes passendes ${ownList.lightest ? ownList.lightest.profile.name : '–'})` });
  // Gleichstand wie StatiCulator Web: gleiches Gewicht → kleinere Fläche, sonst die Reihenfolge der Bibliothek
  const a = { g: 10, A: 1200, order: 5 };
  const b = { g: 10, A: 1300, order: 1 };
  const c = { g: 10, A: 1200, order: 2 };
  checks.push({ ok: compareForFitting(a, b) < 0 && compareForFitting(c, a) < 0 && compareForFitting({ g: 9, A: 2000, order: 9 }, a) < 0 && compareForFitting({ g: 0, A: 1, order: 0 }, a) > 0, text: 'leichtestes Profil: kleineres Gewicht, bei Gleichstand kleinere Fläche, dann Reihenfolge der Bibliothek; ohne Masse zuletzt' });
  const names = ['IPE 750x134', 'IPE 100', 'IPE 80', 'IPE 1000', 'IPE 750x96'].sort(naturalCompare);
  checks.push({ ok: names.join(',') === 'IPE 80,IPE 100,IPE 750x96,IPE 750x134,IPE 1000', text: `natürliche Namensordnung: ${names.join(', ')}` });
  return { title: 'Sortierung der Profillisten', source: 'wie StatiCulator Web (leichtestes passendes Profil), ProfileLibraryWindow.NaturalTextComparison', checks };
}

// ---------- Flachstahl und Blech (Vollquerschnitt b × h, gleich wie StatiCulator Web) ----------

function flatTests() {
  const checks = [];
  const hand = (Md, Vd = 0) => ({ M: Md, V: Vd, Md, Vd, gamma: 1, manual: true, reactions: [], clamps: [], spans: null });
  const flat = (b, h) => flatProfiles(b, h).find((p) => p.h === h);
  // Platte 1: Flachstahl 50 × 10 flach liegend (h = 10 in Lastrichtung): W_pl = b·h²/4 = 50 · 10² / 4 = 1250 mm³,
  // A_v = A = 500 mm² (EN 1993-1-1 6.2.6(3)h); S235: M_Rd = 1.25 · 23.5 / 1.05 = 27.98 kNcm, V_Rd = 5 · 23.5 / (√3 · 1.05) = 64.6 kN
  const p1 = flat(50, 10);
  const r1 = beamCheck({ profile: p1, actions: hand(0.2, 2), gradeFilter: 'S235' });
  checks.push({ ok: p1.name === 'FL 50/10' && near(r1.r.W, 1.25) && near(r1.mRd, (1.25 * 23.5) / 1.05 / 100) && near(r1.r.av, 5) && near(r1.vRd, (5 * 23.5) / (Math.sqrt(3) * 1.05)) && r1.r.cls === 1 && r1.ok,
    text: `FL 50/10 S235: W_pl = ${f(r1.r.W, 3)} cm³, M_Rd = ${f(r1.mRd, 4)} kNm (soll 0.2798), A_v = A = ${f(r1.r.av, 2)} cm², V_Rd = ${f(r1.vRd, 1)} kN, Klasse ${r1.r.cls}` });
  // jede Stahlsorte wählbar: f_y 235, 275, 355, 420, 440 (S450, t ≤ 40 mm), 460
  const byGrade = Object.keys(STEEL_GRADES).map((g) => [g, beamCheck({ profile: p1, actions: hand(0.2), gradeFilter: g })]);
  checks.push({ ok: byGrade.length === 6 && byGrade.every(([g, r]) => r.grade === g && near(r.mRd, (1.25 * STEEL_GRADES[g]) / 10 / 1.05 / 100)) && STEEL_GRADES.S450 === 440 && isSteelGrade('S450') && isSteelGrade('S420') && yieldStrength('S275') === 275,
    text: `FL 50/10 in jeder Güte: ${byGrade.map(([g, r]) => `${g} ${f(r.mRd, 3)}`).join(', ')} kNm` });
  // Platte 2: Blech 250 × 4 (Auflager an den 250er-Seiten, Spannweite 140 mm): W_pl = 250 · 4² / 4 = 1000 mm³;
  // S355: M_Rd = 1 · 35.5 / 1.05 = 33.81 kNcm
  const p2 = flat(250, 4);
  const r2 = beamCheck({ profile: p2, actions: hand(0.3), gradeFilter: 'S355' });
  checks.push({ ok: near(r2.r.W, 1) && near(r2.mRd, 35.5 / 1.05 / 100) && r2.ok && !beamCheck({ profile: p2, actions: hand(0.35), gradeFilter: 'S355' }).ok,
    text: `Blech 250/4 S355: W_pl = ${f(r2.r.W, 3)} cm³, M_Rd = ${f(r2.mRd, 4)} kNm (soll 0.3381); M_d = 0.35 kNm reicht nicht` });
  // Dicke über 40 mm: f_y abgemindert (S355 bei t = 50 mm: 335 N/mm²), über 80 mm nicht geregelt (nie erfüllt)
  const thick = beamCheck({ profile: flat(100, 50), actions: hand(1), gradeFilter: 'S355' });
  const tooThick = beamCheck({ profile: flat(100, 100), actions: hand(1), gradeFilter: 'S355' });
  checks.push({ ok: thick.fy === 335 && thick.r.fyReduced && near(thick.mRd, ((100 * 50 * 50) / 4 / 1000) * 33.5 / 1.05 / 100) && tooThick.tooThick && !tooThick.ok && !tooThick.all,
    text: `FL 100/50 S355: f_y = ${thick.fy} N/mm² (t > 40 mm), FL 100/100: t > 80 mm nicht nachgewiesen` });
  // Höhen der Liste: bis zur Dicke 80 mm, dazu die Höhe von Hand
  const wide = flatProfiles(200);
  const narrow = flatProfiles(50, 37);
  checks.push({ ok: Math.max(...wide.map((p) => p.h)) === 80 && Math.max(...narrow.map((p) => p.h)) === 500 && narrow.some((p) => p.h === 37) && narrow.every((p) => p.category === FLAT_CATEGORY && p.grade === '' && p.key === `${p.name}|`),
    text: `Höhen: b = 200 mm bis h = 80 mm, b = 50 mm bis 500 mm, h = 37 mm von Hand dabei` });
  // nur in der Liste, wenn Kategorie oder Familie Flachstahl wählt; Güten wie die übrigen Profile ohne eigene Güte
  const library = [...lib(), ...narrow];
  const all = beamCandidates({ library, filter: { preset: 'beam', category: '', family: '', grade: 'S235' }, actionsFor: () => hand(0.2), onlyFit: false });
  const fl = beamCandidates({ library, filter: { preset: 'beam', category: '', family: 'FL', grade: 'S235' }, actionsFor: () => hand(0.2), onlyFit: true });
  const fo = beamFilterOptions(library, { preset: 'beam', category: FLAT_CATEGORY, family: '' });
  checks.push({ ok: !all.all.some((x) => x.profile.flat) && fl.rows.length > 0 && fl.rows.every((x) => x.profile.flat) && fl.lightest.profile.name === 'FL 50/10' && fo.families.join(',') === 'FL' && fo.grades.join(',') === 'S235,S275,S355,S420,S450,S460' && !presetAllows(narrow[0], 'hollow'),
    text: `Liste: Flachstahl nur mit Familie FL oder Kategorie, M_d = 0.2 kNm S235: leichtester ${fl.lightest && fl.lightest.profile.name} (FL 50/8: W_pl = 0.8 cm³, M_Rd = 0.179 kNm zu klein)` });
  // Bemessung: Breite b, Höhe automatisch bzw. von Hand; ohne b ein Hinweis; zu grosse Last „Kein Flachstahl reicht“
  const design = (beam) => { const d = defaultDesign(); Object.assign(d.beam, { source: 'manual', family: 'FL', grade: 'S235', flatB: 50, flatH: null, M: 0.2, V: 2 }, beam); return renderDesignHtml(d, null, { tables: { library: lib() }, model: span6 }); };
  const auto = design({});
  const byHand = design({ flatH: 10 });
  const none = design({ M: 1000 });
  const noB = design({ flatB: null });
  const edge = design({ flatB: 10, flatH: 50, M: 0.5 });
  checks.push({ ok: auto.top.includes('Höhe automatisch') && /FL 50\/\d+/.test(auto.top) && !outlineErrors(stepOutline(auto.steps), true).length && auto.steps.includes('Vollquerschnitt'),
    text: 'FL, b = 50 mm, Höhe leer: kleinste passende Höhe „Höhe automatisch“, Lösungsweg mit Vollquerschnitt ohne Formfehler' });
  checks.push({ ok: byHand.top.includes('FL 50/10') && !byHand.top.includes('Höhe automatisch') && /d-head good/.test(byHand.top) && byHand.top.includes('b/h [mm]') && byHand.top.includes('Höhen bei b = 50 mm'),
    text: 'FL 50/10 von Hand (Feld „Höhe h“): gewählt, Liste „Höhen bei b = 50 mm“ mit Spalte b/h' });
  checks.push({ ok: none.top.includes('Kein Flachstahl reicht') && none.top.includes('Keine Höhe bis 500 mm reicht bei b = 50 mm') && noB.top.includes('Bitte die Breite b eingeben.') && edge.top.includes('hochkant (h/b = 5.0)'),
    text: 'M_d = 1000 kNm: „Kein Flachstahl reicht“ (bis h = 500 mm); ohne b ein Hinweis; FL 10/50 hochkant: Hinweis Kippen' });
  return { title: 'Flachstahl und Blech', source: 'EN 1993-1-1 6.2.5, 6.2.6(3)h, Tab. 3.1; gleich wie StatiCulator Web (shared/steel-sections.js flatRecord)', checks };
}

function filterTests() {
  const checks = [];
  const hea = find('HEA 200', 'S235');
  checks.push({ ok: matchesFilter(hea, { search: 'hea 2' }) && matchesFilter(hea, { search: 's235' }) && !matchesFilter(hea, { search: 'ipe' }) && !matchesFilter(hea, { grade: 'S355' }) && !matchesFilter(find('120 x 240', 'C24'), { grade: 'S235' }) && !matchesFilter(find('UPE 200'), { grade: 'C24' }),
    text: 'Suchtext (Name, Familie, Güte), Güte-Filter: graduierte Profile nur mit ihrer Güte, Holz nicht bei Stahlgüte, Stahl ohne Güte nicht bei Holzklasse' });
  checks.push({ ok: presetAllows(hea, 'beam') && !presetAllows(find('RRW 100x10'), 'beam') && presetAllows(find('RRW 100x10'), 'hollow') && !presetAllows(hea, 'hollow') && presetAllows(find('120 x 240', 'C24'), 'beam'), text: 'Verwendung: Unterzug = I/H, U, Holz; Rohre/Hohlprofile = RRW, RRK' });
  checks.push({ ok: ['Holz', 'I/H-Profil', 'Rohr', 'U-Profil'].every(columnCategoryAllowed), text: 'Stützenfinder: Holz, I/H-Profil, Rohr, U-Profil' });
  const ctxAll = beamFilterContext({ preset: 'beam' });
  const ctxSteel = beamFilterContext({ preset: 'beam', grade: 'S235' });
  const ctxWood = beamFilterContext({ preset: 'beam', category: 'Holz' });
  checks.push({ ok: ctxAll.mayIncludeTimber && !ctxAll.onlyTimber && !ctxSteel.mayIncludeTimber && ctxWood.onlyTimber, text: 'Holz in der Liste: bei „Alle“ möglich, mit Stahlgüte nie, Kategorie Holz nur Holz' });
  const bo = beamFilterOptions(lib(), { preset: 'beam', category: '', family: 'IPE' });
  const co = columnFilterOptions(lib(), { category: 'Holz', family: '' });
  checks.push({ ok: bo.categories.join(',') === 'Holz,I/H-Profil,U-Profil' && bo.grades.join(',') === 'S235,S275,S355,S420,S450,S460' && co.grades.includes('GL24h') && !co.grades.includes('S235'), text: `Auswahllisten: Kategorien ${bo.categories.join(', ')}; Güten ${bo.grades.join(', ')}; Klassen Holz ohne Stahlgüten` });
  const g = (name, grade, filter) => beamGrade(find(name, grade), filter);
  checks.push({ ok: g('HEB 200', 'S460', 'S235').grade === 'S460' && g('RRW 100x10', '', '').gradeText === 'S355*' && g('RRW 100x10', '', 'S235').grade === 'S235' && g('120 x 240', 'C24', '').gradeText === 'C24', text: 'Güte im Trägernachweis: die des Profils, ohne eigene die gewählte, bei „Alle“ S355 (Anzeige S355*); Holz mit seiner Klasse' });
  return { title: 'Filter und Auswahllisten', source: 'SteelProfileLibrary.LoadProfiles, ProfileLibraryWindow, ColumnFinderWindow', checks };
}

// ---------- Spundwand (Verwendung „Spundwand“ der Profilbibliothek) ----------

function sheetWallTests() {
  const checks = [];
  const larssen = find('Larssen 22');
  const hoesch = lib().find((p) => p.family === 'HOESCH');
  const kd = find('KD 400-5');
  const light = find('FLP 500-5');
  const flp = lib().find((p) => p.family === 'FLP');
  const ror = find('ROR 159x10');
  const ipe = find('IPE 300', 'S235');
  checks.push({ ok: isPerMetreWall(larssen) && isPerMetreWall(hoesch) && !isPerMetreWall(kd) && !isPerMetreWall(light) && !isPerMetreWall(flp) && !isPerMetreWall(ipe) && !isPerMetreWall(ror),
    text: 'Werte je Meter Wand: Larssen und Z-Spundbohlen ja; Kanaldielen, Leichtprofile, IPE, ROR nein (SteelProfile.IsPerMetreWallBasis)' });
  checks.push({ ok: [larssen, hoesch, kd, light, flp].every((p) => presetAllows(p, 'sheet')) && ![ipe, ror, find('120 x 240', 'C24')].some((p) => presetAllows(p, 'sheet')) && !presetAllows(larssen, 'beam') && presetAllows(ror, 'hollow') && !presetAllows(larssen, 'hollow') && presetAllows(larssen, 'all'),
    text: 'Verwendung: Spundwand = Larssen, Z-Profile, Kanaldielen, Leichtprofile; nicht Unterzug oder Rohre; ROR bei Rohre/Hohlprofile' });
  checks.push({ ok: BEAM_PRESETS.map((p) => p.text).join(',') === 'Unterzug,Spundwand,Rohre/Hohlprofile,Alle Profile', text: `Verwendungen der Profilliste: ${BEAM_PRESETS.map((p) => p.text).join(', ')}` });
  const ctxSheet = beamFilterContext({ preset: 'sheet' });
  const ctxKd = beamFilterContext({ preset: 'sheet', family: 'KD' });
  checks.push({ ok: !ctxSheet.mayIncludeTimber && ctxSheet.mayIncludeWall && !ctxKd.mayIncludeWall && !beamFilterContext({ preset: 'beam' }).mayIncludeWall,
    text: 'Filter: Spundwand ohne Holz, mit Wandprofilen; Familie KD ohne Wandwerte; Unterzug ohne Wandwerte' });
  const so = beamFilterOptions(lib(), { preset: 'sheet', category: '', family: '' });
  checks.push({ ok: so.categories.join(',') === 'Kanaldiele,Larssen,Leichtprofil,Spundwand-Z-Profil', text: `Kategorien bei Spundwand: ${so.categories.join(', ')}` });
  // Kanaldielen (Hirnböck Stabau 2022, S. 18): Die Spalte „Widerstandsmoment cm³/m“ ist I in cm⁴/m (docs/profil-daten.md).
  // Gespeichert je Diele: I = Spalte · L, W = I / (h/2). Je Meter trifft das die ältere Hirnböck-Tabelle
  // „Stahlwandprofile“: KD 750-5 163, KD 600-8 237, CR 430 40 cm³/m.
  const kds = lib().filter((p) => p.category === 'Kanaldiele');
  const wallW = (p) => p.W / 1000 / (p.b / 1000); // cm³/m
  const kd750 = find('KD 750-5');
  const kd600 = find('KD 600-8');
  const cr430 = find('CR 430');
  checks.push({ ok: kds.length === 16 && kds.every((p) => p.massBasis === 'single_profile' && near(p.W, p.I / (p.h / 2)) && p.W < 0.7 * effectiveArea(p) * (p.h / 2))
      && kd750.I === 745 * 742 * 10 && near(wallW(kd750), 745 / 4.55) && Math.round(wallW(kd600)) === 237 && near(wallW(cr430), 40),
    text: `Kanaldielen: W = I / (h/2) bei allen ${kds.length}, unter 0.7 · A · h / 2; KD 750-5: I = 745 cm⁴/m · 0.742 m = ${f(kd750.I / 1e4, 2)} cm⁴, W = ${f(kd750.W / 1000, 2)} cm³ = ${f(wallW(kd750), 1)} cm³/m (alte Tabelle 163), KD 600-8 ${f(wallW(kd600), 1)} (237), CR 430 ${f(wallW(cr430), 1)} (40)` });
  // Nachweis je Meter Wand (elastisch, W der Tabelle): Larssen 22 ohne eigene Güte rechnet mit S355*
  const act = (Md) => ({ Md, Vd: 0, reactions: [], spans: null });
  const r = beamCheck({ profile: larssen, actions: act(150), plastic: false, limit: 0 });
  const MRd = (1260 * 355) / 1.05 / 1000;
  checks.push({ ok: r.gradeText === 'S355*' && r.valid && near(r.mRd, MRd) && near(r.r.etaM, 150 / MRd) && r.n === 1,
    text: `Larssen 22, M_d = 150 kNm/m: M_Rd = W · f_y / γ_M1 = 1260 cm³/m · 355 / 1.05 / 10³ = ${f(r.mRd, 1)} kNm/m, η = ${f(r.r.etaM * 100, 1)} %` });
  const two = beamCheck({ profile: larssen, actions: act(150), plastic: false, limit: 0, count: 2 });
  const twoKd = beamCheck({ profile: kd, actions: act(10), plastic: false, limit: 0, count: 2 });
  const twoLight = beamCheck({ profile: light, actions: act(10), plastic: false, limit: 0, count: 2 });
  checks.push({ ok: two.n === 1 && near(two.mRd, r.mRd) && twoKd.n === 2 && twoLight.n === 2, text: '„2x Profil“: Larssen bleibt einfach (Werte je Meter Wand), Kanaldiele KD 400-5 und Leichtprofil FLP 500-5 zählen doppelt' });
  checks.push({ ok: near(selfWeight(larssen), (123.6 * 9.80665) / 1000) && near(effectiveArea(larssen), (123.6 / 7850) * 1e6), text: `Larssen 22: g_k = 123.6 kg/m² · 9.81 / 1000 = ${f(selfWeight(larssen), 3)} kN/m², A aus dem Gewicht ${f(effectiveArea(larssen) / 100, 1)} cm²/m` });
  const list = beamCandidates({ library: lib(), filter: { preset: 'sheet', category: 'Larssen' }, actionsFor: () => act(150), plastic: false, limit: 0 });
  const wallWeights = list.rows.map((x) => x.profile.g);
  checks.push({ ok: list.rows.length > 5 && list.rows.every((x) => x.fits && x.profile.category === 'Larssen' && x.n === 1) && wallWeights.every((g, i) => i === 0 || g >= wallWeights[i - 1]) && list.lightest === list.rows[0], text: `Liste Larssen, M_d = 150 kNm/m, elastisch, nur passende: ${list.rows.length} Profile nach kg/m², oben (gewählt) ${list.rows[0] && list.rows[0].label} mit ${list.rows[0] && list.rows[0].profile.g} kg/m²` });
  // Liste „Spundwand“: Einzelprofile (Kanaldielen, Leichtprofile) je Meter Wand mit ihrer Breite b umgerechnet –
  // vergleichbar mit Larssen und Z-Profilen; darum dort auch kein „2x Profil“. KD 400-5: b = 400 mm, W = 33.96 cm³ je
  // Diele → 84.9 cm³/m, 18.52 kg/m → 46.3 kg/m²
  const sheetList = beamCandidates({ library: lib(), filter: { preset: 'sheet' }, actionsFor: () => act(10), plastic: false, limit: 0, double: true, onlyFit: false });
  const kdRow = sheetList.all.find((x) => x.profile.name === 'KD 400-5');
  checks.push({ ok: kdRow && isPerMetreWall(kdRow.profile) && kdRow.n === 1 && near(kdRow.W, kd.W / 1000 / 0.4) && near(kdRow.profile.g, kd.g / 0.4) && near(kdRow.section.Iy, kd.I / 1e4 / 0.4) && kdRow.profile.perMetreFrom.b === 400 && sheetList.all.every((x) => isPerMetreWall(x.profile) && x.n === 1),
    text: `Spundwand-Liste je Meter Wand: KD 400-5 W = ${kdRow && f(kdRow.W, 1)} cm³/m, I = ${kdRow && f(kdRow.section.Iy, 1)} cm⁴/m, ${kdRow && f(kdRow.profile.g, 1)} kg/m² (je Diele ${f(kd.W / 1000, 2)} cm³, ${kd.g} kg/m, b = 400 mm); alle Profile je Meter, kein „2x Profil“` });
  const fitWall = beamCandidates({ library: lib(), filter: { preset: 'sheet' }, actionsFor: () => act(40), plastic: false, limit: 0 });
  const fw = fitWall.rows.map((x) => x.profile.g);
  checks.push({ ok: fitWall.rows.length > 10 && fw.every((g, i) => i === 0 || g >= fw[i - 1]) && fitWall.rows.some((x) => x.profile.perMetreFrom) && fitWall.rows.some((x) => !x.profile.perMetreFrom), text: `Spundwand, M_d = 40 kNm/m, nur passende: ${fitWall.rows.length} Profile gemischt (Larssen, Z-Profile, Kanaldielen, Leichtprofile) nach kg/m², oben ${fitWall.rows[0].label} mit ${f(fitWall.rows[0].profile.g, 1)} kg/m²` });
  const doubled = beamCandidates({ library: lib(), filter: { preset: 'all', category: 'Kanaldiele' }, actionsFor: () => act(10), plastic: false, limit: 0, double: true, onlyFit: false });
  checks.push({ ok: doubled.rows.length === 16 && doubled.rows.every((x) => x.n === 2 && !isPerMetreWall(x.profile)) && perMetreVariant(larssen) === larssen && perMetreVariant(ipe) === ipe, text: 'Verwendung „Alle Profile“: Kanaldielen bleiben Einzelprofile (mit „2x Profil“ doppelt); Larssen und IPE werden nie umgerechnet' });
  checks.push({ ok: bucklingCurve(ror, 'y') === 'c' && columnCategoryAllowed(ror.category), text: 'ROR im Stützenfinder: Kategorie Rohr, Knicklinie c (Herstellung im Katalog „nahtlos und geschweisst“, nicht sicher warmgefertigt)' });
  const col = columnCheck(ror, 300, 3000, { gradeFilter: 'S355' });
  const D = 159;
  const di = 159 - 20;
  const Aror = (Math.PI * (D * D - di * di)) / 4;
  checks.push({ ok: col && !col.dropped && col.y.nrd > 0 && near(col.y.nrd, col.z.nrd) && near(ror.A, Aror, 1e-9) && near(ror.Iy, (Math.PI * (D ** 4 - di ** 4)) / 64, 1e-9) && near(ror.Wply, (D ** 3 - di ** 3) / 6, 1e-9),
    text: `ROR 159x10: A = π (D² − d²)/4 = ${f(ror.A, 1)} mm², I = π (D⁴ − d⁴)/64, W_pl = (D³ − d³)/6 selbst gerechnet; S355, L_K = 3 m: N_K,Rd = ${f(col.y.nrd, 1)} kN, um y und z gleich` });
  // Eigenes Beispiel (frei gewählt): Wand 6 m, je 1 m Wand, Steifen bei 1.0 m und 4.5 m ab OK, Gleichlast 40 kN/m²
  // über die ganze Höhe. Von Hand: ΣM um A: B · 3.5 = 40 · 6 · (3 − 1) → B = 137.14 kN/m, A = 240 − B = 102.86 kN/m;
  // Kragmomente q · a²/2 = 20 und q · c²/2 = 45 kNm/m, im Feld (V = 0 bei x = A/q = 2.571 m) A · 1.571 − q · x²/2 = 29.39
  // → |M|max = 45 kNm/m an B. Larssen 600 S355 (Hirnböck Stabau 2022, S. 6: W = 510 cm³/m, I = 3825 cm⁴/m, 94 kg/m²):
  // γ_F = 1.5 → M_d = 67.5 kNm/m, W_erf = M_d · γ_M1 / f_y = 67.5 · 10⁶ · 1.05 / 355 = 199.6 cm³/m,
  // M_Rd = 510 · 355 / 1.05 = 172.4 kNm/m, η = 39.1 %.
  const wall = solve({
    axis: [{ x: 0, z: 0 }, { x: 6, z: 0 }],
    beam: { E: 210000, I: 3825, A: 119.7 },
    supports: [{ name: 'A', type: 'fest', x: 1, z: null }, { name: 'B', type: 'rolle', x: 4.5, z: null }],
    loads: [{ kind: 'q', dir: 'down', value: 40, x1: 0, x2: 6, name: 'e' }],
    pivot: 'B',
  });
  const RA = wall.ok ? wall.reactions.find((x) => x.name === 'A').Rz : NaN;
  const RB = wall.ok ? wall.reactions.find((x) => x.name === 'B').Rz : NaN;
  const Mmax = wall.ok && wall.core ? Math.abs(wall.core.maxMoment) : NaN;
  const l600 = find('Larssen 600');
  const wallCheck = beamCheck({ profile: l600, actions: act(1.5 * Mmax), plastic: false, limit: 0, gradeFilter: 'S355' });
  checks.push({ ok: wall.ok && near(RA, 240 - 480 / 3.5, 1e-6) && near(RB, 480 / 3.5, 1e-6) && near(Mmax, 45, 1e-6),
    text: `Wand 6 m, Steifen bei 1.0 und 4.5 m, 40 kN/m²: A = ${f(RA, 2)} kN/m, B = ${f(RB, 2)} kN/m (von Hand 102.86 / 137.14), |M|max = ${f(Mmax, 2)} kNm/m (von Hand 45.00)` });
  checks.push({ ok: l600 && l600.W === 510000 && l600.I === 38250000 && l600.g === 94 && near(wallCheck.r.wErf, (67.5 * 1.05) / 355 * 1000, 1e-6) && near(wallCheck.mRd, (510 * 355) / 1.05 / 1000, 1e-9) && wallCheck.ok,
    text: `Larssen 600 S355: W = 510 cm³/m, I = 3825 cm⁴/m, 94 kg/m² wie Hirnböck Stabau 2022 S. 6; W_erf = M_d · γ_M1 / f_y = ${f(wallCheck.r.wErf, 1)} cm³/m (von Hand 199.6), M_Rd = ${f(wallCheck.mRd, 1)} kNm/m, η = ${f(wallCheck.r.etaM * 100, 1)} %` });
  const l601 = find('Larssen 601');
  checks.push({ ok: l601 && l601.W === 745000 && l601.I === 115200000 && l601.g === 78, text: 'Larssen 601 mit W = 745 cm³/m, I = 11 520 cm⁴/m, 78 kg/m² wie Hirnböck Stabau 2022 S. 6' });
  return { title: 'Spundwand, Larssen, Kanaldielen, Leichtprofile und Rundrohre (Hirnböck, Hoesch)', source: 'ProfileLibraryWindow (Spundwand, ProfileIsSheetWallProfile), SteelProfile.IsPerMetreWallBasis/EffectiveProfileCount', checks };
}

// ---------- Skizzen und Begriffe ----------

function sketchTests() {
  const checks = [];
  const bad = [];
  for (const p of lib().filter((x) => !x.timber && (x.grade === '' || x.grade === 'S235'))) {
    for (const options of [{}, { buckling: 'z' }, { buckling: 'y' }]) {
      const svg = steelSectionSvg(p, options);
      if (/NaN|undefined|Infinity/.test(svg) || !svg.startsWith('<svg')) bad.push(`${p.name} ${JSON.stringify(options)}`);
    }
  }
  checks.push({ ok: bad.length === 0, text: `Skizzen aller Stahlprofile (normal, Knicken y/z)${bad.length ? `: Fehler bei ${bad.slice(0, 5).join(', ')}` : ' ohne NaN'}` });
  const wood = [timberSectionSvg({ shape: 'rect', b: 160, h: 400 }), timberSectionSvg({ shape: 'rect', b: 240, h: 120 }, { buckling: 'z' })];
  checks.push({ ok: wood.every((s) => s.startsWith('<svg') && !/NaN|undefined/.test(s)), text: 'Holzskizzen ohne NaN' });
  const annotated = (source) => `<annotation encoding="application/x-tex">${source.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</annotation>`;
  const seen = new Set();
  // wie in StatiCulator Web: dieselben Formeln, dieselben Begriffe in derselben Reihenfolge
  const first = termsBox(annotated(String.raw`W_{pl,y,erf} = \frac{M_d \cdot \gamma_{M1}}{f_y}`) + annotated(String.raw`M_{Rd} = 10 \le 12`), seen);
  const names = [...first.matchAll(/<dt>(.*?)<\/dt>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
  const again = termsBox(annotated(String.raw`M_{Rd} = W_{pl,y} \cdot f_y`) + annotated(String.raw`V_{Rd} = \frac{A_v \cdot f_y}{\sqrt{3} \cdot \gamma_{M1}}`), seen);
  const againNames = [...again.matchAll(/<dt>(.*?)<\/dt>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
  checks.push({ ok: names.join(' ') === 'Wpl erf Md γM1 fy MRd' && againNames.join(' ') === 'VRd Av', text: `Begriffe Träger: ${names.join(', ')}; danach nur noch neue: ${againNames.join(', ')}` });
  const woodTerms = termsBox(annotated(String.raw`h_M = \sqrt{\frac{6 \cdot M_d}{f_{m,d} \cdot b}}`) + annotated(String.raw`\sigma_{c,90,d,A} = \frac{A_d}{b \cdot l_A} \le f_{c,90,d}`) + annotated(String.raw`w_{\text{Feld}} = 9.6,\ w_{zul} = 15`), new Set());
  const woodNames = [...woodTerms.matchAll(/<dt>(.*?)<\/dt>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
  checks.push({ ok: woodNames.join(' ') === 'hM, hV Md fm,d σc,90,d lA fc,90,d w, wzul', text: `Begriffe Holzträger: ${woodNames.join(', ')}` });
  const col = termsBox(annotated(String.raw`N_d = R_k \cdot \gamma_F = 6.57 \cdot 1.5`) + annotated(String.raw`L_{K} = \beta \cdot L = 1 \cdot 3000`) + annotated(String.raw`A_{eff} = A - \sum (1 - \rho)\, c\, t`) + annotated(String.raw`\bar{\lambda}_{K,z} = 0.9,\quad \chi_{K,z} = 0.6,\quad N_{K,Rd,z} = \frac{\chi_{K,z} \cdot A_{eff} \cdot f_y}{\gamma_{M1}}`), new Set());
  const cnames = [...col.matchAll(/<dt>(.*?)<\/dt>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
  checks.push({ ok: cnames.join(' ') === 'Nd Rk γF LK β Aeff A ρ λ̄K χK NK,Rd fy γM1', text: `Begriffe Stütze: ${cnames.join(', ')}` });
  return { title: 'Skizzen und Begriffe', source: 'section-svg.js, design-terms.js', checks };
}

// ---------- Lösungsweg: dieselbe Form wie in StatiCulator Web ----------

// Jeder Nachweis (Träger und Stütze, Stahl und Holz) als HTML ohne Browser: Schritte 1 … n lückenlos, jeder auch
// im Prüfungsmodus mit Inhalt, am Schluss „Nachweis“ mit  … < 1.0 ✓  bzw.  … > 1.0 ✕  passend zum Ergebniskopf.
function solutionFormTests() {
  const checks = [];
  const model = {
    axis: [{ x: 0, z: 0 }, { x: 6, z: 0 }],
    beam: { E: 210000, I: 8360, A: 53.8 },
    // Lager B in der Skizze 3 m nach unten gezogen: Stütze aus der Skizze (für den Träger ohne Einfluss)
    supports: [{ name: 'A', type: 'fest', x: 0, z: null }, { name: 'B', type: 'rolle', x: 6, z: -3 }],
    loads: [{ kind: 'q', dir: 'down', value: 10, x1: 0, x2: 6, name: '' }],
    pivot: 'B',
  };
  const result = solve(model);
  const last = { result, forces: internalForces(result) };
  const tables = { library: lib() };
  // weitere Systeme für den Träger: Durchlaufträger (Startbeispiel „demo“), Kragarm, Träger mit Kragarm
  const ex = (id) => ({ pivot: 'B', ...EXAMPLES.find((e) => e.id === id).model });
  const holz = (d) => { d.beam.material = 'timber'; d.beam.category = 'Holz'; d.beam.family = ''; d.beam.grade = 'GL24h'; };
  const cases = [
    ['Träger Stahl', (d) => {}, 6],
    ['Träger Stahl elastisch, γ_F = 1.5, ohne Durchbiegung', (d) => { d.beam.plastic = false; d.beam.gamma = 1.5; d.beam.limit = 0; }, 5],
    ['Träger Stahl, zu schwach', (d) => { d.beam.onlyFit = false; d.beam.profile = 'IPE 160|S235'; }, 6],
    ['Träger Stahl, 2x Profil mit Eigengewicht', (d) => { d.beam.family = 'HEA'; d.beam.double = true; d.beam.selfWeight = true; }, 6],
    ['Träger Stahl um z, nach Durchbiegung gewählt', (d) => { d.beam.axis = 'z'; d.beam.sls = true; }, 6],
    ['Träger Stahl, Rohr ohne eigene Güte', (d) => { d.beam.preset = 'hollow'; d.beam.family = 'RRW'; d.beam.grade = ''; d.beam.sls = true; }, 6],
    ['Träger Stahl, Durchlaufträger', (d) => { d.beam.sls = true; }, 6, ex('demo')],
    ['Träger Stahl, Kragarm', (d) => {}, 6, ex('kragarm-q')],
    ['Träger Stahl, Feld und Kragarm', (d) => { d.beam.limit = 300; d.beam.sls = true; }, 6, ex('ueberstand')],
    ['Träger Holz', holz, 8],
    ['Träger Holz um z, zu schwach', (d) => { holz(d); d.beam.axis = 'z'; d.beam.onlyFit = false; d.beam.profile = '160 x 400|GL24h'; }, 8],
    ['Träger Holz bewittert, Auflagerlänge', (d) => { holz(d); d.beam.exposure = 'partial'; d.beam.lA = 160; d.beam.onlyFit = false; d.beam.profile = '200 x 400|GL24h'; }, 8],
    ['Träger Holz, Durchlaufträger', (d) => { holz(d); d.beam.sls = true; }, 8, ex('demo')],
    ['Träger Holz, Einspannung und Rolle, γ_F = 1.4', (d) => { holz(d); d.beam.gamma = 1.4; }, 8, ex('einspannung-rolle')],
    ['Stütze Stahl aus Auflager', (d) => { d.tab = 'column'; }, 7],
    ['Stütze Stahl, zu schwach', (d) => { d.tab = 'column'; d.column.source = 'manual'; d.column.N = 3000; d.column.profile = 'HEB 200|S235'; }, 7],
    ['Stütze Stahl, Rohr', (d) => { d.tab = 'column'; d.column.category = ''; d.column.family = 'RRW'; d.column.grade = 'S355'; d.column.L = 4.5; }, 7],
    ['Stütze Stahl, Klasse 4 (IPE 600 S460, A_eff)', (d) => { d.tab = 'column'; d.column.source = 'manual'; d.column.N = 1000; d.column.L = 4; d.column.category = ''; d.column.family = 'IPE'; d.column.grade = 'S460'; d.column.profile = 'IPE 600|S460'; d.column.onlyFit = false; }, 7],
    ['Stütze Stahl, Klasse 4 Hohlprofil (RRK 200x5 S460)', (d) => { d.tab = 'column'; d.column.source = 'manual'; d.column.N = 500; d.column.L = 3; d.column.category = ''; d.column.family = 'RRK'; d.column.grade = 'S460'; d.column.profile = 'RRK 200x5|'; d.column.onlyFit = false; }, 7],
    ['Stütze Rundrohr ROR', (d) => { d.tab = 'column'; d.column.source = 'manual'; d.column.N = 300; d.column.L = 3; d.column.category = ''; d.column.family = 'ROR'; d.column.grade = 'S355'; }, 7],
    ['Stütze Holz', (d) => { d.tab = 'column'; d.column.material = 'timber'; d.column.category = 'Holz'; d.column.family = ''; d.column.grade = 'GL24h'; }, 7],
    ['Stütze Holz bewittert, zu schwach', (d) => { d.tab = 'column'; d.column.material = 'timber'; d.column.category = 'Holz'; d.column.family = ''; d.column.grade = 'C24'; d.column.exposure = 2; d.column.source = 'manual'; d.column.N = 400; d.column.profile = '120 x 120|C24'; }, 7],
  ];
  const lastOf = (m) => { const r = solve(m); return { result: r, forces: internalForces(r) }; };
  for (const [title, edit, count, own] of cases) {
    const d = defaultDesign();
    edit(d);
    const out = renderDesignHtml(d, own ? lastOf(own) : last, { tables, model: own || model });
    const outline = stepOutline(out.steps);
    // orange („⚠ Tragsicherheit erfüllt, Durchbiegung …“): nur die Durchbiegung ist nicht erfüllt
    const warn = /class="d-head warn"/.test(out.top);
    const good = /class="d-head good"/.test(out.top) ? true : /class="d-head bad"/.test(out.top) || warn ? false : null;
    const errors = outlineErrors(outline, good);
    if (outline.steps.length !== count) errors.push(`${outline.steps.length} statt ${count} Schritte`);
    if (good === null) errors.push('Ergebniskopf weder erfüllt noch nicht erfüllt');
    if (good !== null && !warn && !out.top.includes(good ? '✓ Nachweis erfüllt' : '✕ Nachweis nicht erfüllt')) errors.push('Ergebniskopf ohne „✓ Nachweis erfüllt“ bzw. „✕ Nachweis nicht erfüllt“');
    if (warn && !out.top.includes('⚠ Tragsicherheit erfüllt, Durchbiegung')) errors.push('oranger Kopf ohne „Tragsicherheit erfüllt“');
    if (warn && outline.proofs.some((p) => p.rel === '>' && !/Durchbiegung/.test(p.label))) errors.push('oranger Kopf, obwohl nicht nur die Durchbiegung fehlt');
    if (warn && !out.top.includes('data-sls-choose')) errors.push('oranger Kopf ohne Knopf „mit Durchbiegung wählen“');
    checks.push({ ok: !errors.length, text: `${title}: ${outline.steps.map((s) => `${s.number}. ${s.title}`).join(', ')} – ${outline.proofs.map((p) => `${p.value} ${p.rel} 1.0`).join('; ')}${errors.length ? ` (${errors.join('; ')})` : ''}` });
  }
  // Spundwand: Einheiten je Meter Wand, Hinweis zum Wandstreifen, Umriss als Skizze; Rundrohr als Ring
  const wallDesign = defaultDesign();
  wallDesign.beam.preset = 'sheet';
  wallDesign.beam.category = 'Larssen';
  wallDesign.beam.family = '';
  wallDesign.beam.grade = '';
  wallDesign.beam.selfWeight = true;
  const wallOut = renderDesignHtml(wallDesign, last, { tables, model });
  const wallText = wallOut.top + wallOut.steps;
  checks.push({ ok: wallText.includes('kNm/m') && wallText.includes('cm³/m') && wallText.includes('1 m breiten Wandstreifen') && wallText.includes('Larssen-/Spundwandprofilen wirkt das Eigengewicht') && /<path class="sec-steel" vector-effect="non-scaling-stroke" d="M /.test(wallText) && !/NaN|undefined/.test(wallText),
    text: 'Spundwand im Lösungsweg: kNm/m und cm³/m, Hinweis „1 m breiter Wandstreifen“, Hinweis zum Eigengewicht stehender Profile, Umriss aus der Datenbank' });
  const rorDesign = defaultDesign();
  rorDesign.beam.preset = 'hollow';
  rorDesign.beam.category = '';
  rorDesign.beam.family = 'ROR';
  rorDesign.beam.grade = 'S355';
  const rorOut = renderDesignHtml(rorDesign, last, { tables, model });
  checks.push({ ok: rorOut.top.includes('Ø ') && rorOut.top.includes('fill-rule="evenodd"') && !/NaN|undefined/.test(rorOut.top + rorOut.steps) && !rorOut.top.includes('kNm/m'), text: 'Rundrohr ROR: Ring mit Ø × t als Skizze, Einheiten ohne „je m“' });
  // Erklärmodus: dieselben Schritte, die „Warum?“-Boxen und Begriffe kommen dazu
  const d = defaultDesign();
  d.tab = 'column';
  const plainOut = stepOutline(renderDesignHtml(d, last, { tables, model }).steps);
  const explained = renderDesignHtml(d, last, { tables, model, explain: true }).steps;
  const explainedOut = stepOutline(explained);
  checks.push({ ok: JSON.stringify(plainOut.steps.map((s) => s.title)) === JSON.stringify(explainedOut.steps.map((s) => s.title)) && (explained.match(/<details class="why">/g) || []).length >= 4 && explainedOut.proofLines === 1,
    text: `Erklärmodus Stütze: gleiche Schritte, ${(explained.match(/<details class="why">/g) || []).length} „Warum?“-Boxen` });
  for (const [what, edit, min] of [['Stahlträger', () => {}, 6], ['Holzträger', holz, 7]]) {
    const x = defaultDesign();
    edit(x);
    const plainBeam = stepOutline(renderDesignHtml(x, last, { tables, model }).steps).steps.map((s) => s.title);
    const beamExplained = renderDesignHtml(x, last, { tables, model, explain: true }).steps;
    // (die Begriffe kommen aus der KaTeX-Annotation und stehen erst im Browser; geprüft in sketchTests)
    const boxes = (beamExplained.match(/<details class="why">/g) || []).length;
    checks.push({ ok: JSON.stringify(stepOutline(beamExplained).steps.map((s) => s.title)) === JSON.stringify(plainBeam) && boxes >= min, text: `Erklärmodus ${what}: gleiche Schritte, ${boxes} „Warum?“-Boxen` });
  }
  // Stahlstütze von Hand, die leichteren Profile nur zu schlank (λ_K > 200, slenderLast schiebt sie nach hinten):
  // in StatiCulator Web stürzte das ab („gewählt wegen der Biegung“ ohne Biegung, input.column.name ohne Stütze aus
  // der Skizze). BeamSmith rechnet die Stütze ohne Biegung – derselbe Fall muss trotzdem durchlaufen.
  {
    const x = defaultDesign();
    x.tab = 'column';
    Object.assign(x.column, { source: 'manual', category: '', family: 'HEM', N: 131.4, gammaN: 1, L: 5.21, euler: 1, profile: '' });
    let ok = false;
    let text;
    try {
      const out = renderDesignHtml(x, last, { tables, model });
      const name = (out.top.match(/HEM \d+/) || [])[0];
      ok = !!name && name !== 'HEM 100' && !out.steps.includes('wegen der Biegung') && !/NaN|undefined/.test(out.top + out.steps) && stepOutline(out.steps).steps.length === 7;
      text = `${name || 'kein Profil'} automatisch, ${stepOutline(out.steps).steps.length} Schritte`;
    } catch (e) {
      text = `Absturz: ${e.message}`;
    }
    checks.push({ ok, text: `Stahlstütze von Hand, leichtere Profile zu schlank (HEM, 131.4 kN, 5.21 m, Eulerfall 1): ${text}` });
  }
  // Formelzeichen wie im Unterricht: keine alten Namen mehr im Lösungsweg
  const all = cases.map(([, edit, , own]) => { const x = defaultDesign(); edit(x); return renderDesignHtml(x, own ? lastOf(own) : last, { tables, model: own || model }).steps; }).join('');
  const old = ['N_{Ed}', 'M_{Ed}', 'N_{Rd}', 'N_{b,Rd', 'L_{cr}', 'W_{req', '\\gamma_M ', '\\gamma_M}', 'Ausnutzung', 'M_R ', 'M_{R}', 'M_{R,', 'M_{max,p}', 'f_{m,d,eff}', 'k_h', 'k_{sys}'].filter((s) => all.includes(s));
  checks.push({ ok: old.length === 0 && all.includes('N_{K,Rd}') && all.includes('\\chi_{K') && all.includes('V_{Rd}') && all.includes('w_{zul}'), text: `Formelzeichen wie im Unterricht (M_d, M_Rd, V_Rd, w_zul, N_K,Rd, χ_K, γ_M1), keine alten Formelzeichen (M_R, M_Ed, N_Rd, L_cr, k_h …)${old.length ? ` – noch da: ${old.join(', ')}` : ''}` });
  return { title: 'Lösungsweg der Bemessung: Form', source: 'shared/steps.js (stepOutline, outlineErrors), design-ui.js (renderDesignHtml)', checks };
}

// Stütze auf einem Lager (nur BeamSmith), Fälle aus der Prüfrunde vom 29.11.2026
function supportColumnTests() {
  const checks = [];
  const tables = { library: lib() };
  const result = solve(span6);
  const last = { result, forces: internalForces(result) };
  // Stütze auf Lager A: in der Skizze 3 m nach unten gezogen (Stützenfuss), wie in StatiCulator Web
  const colModel = { ...span6, supports: span6.supports.map((s, i) => (i === 0 ? { ...s, z: -3 } : s)) };
  const colResult = solve(colModel);
  const colLast = { result: colResult, forces: internalForces(colResult) };
  const column = (extra, explain = false, lastOf = colLast, modelOf = colModel) => {
    const d = defaultDesign();
    d.tab = 'column';
    Object.assign(d.column, { source: 'support', support: 'A', gamma: 1.5, L: 3, euler: 2, onlyFit: false }, extra);
    return renderDesignHtml(d, lastOf, { tables, model: modelOf, explain });
  };
  // Holzstütze: die Erklärung zu N_d nennt f_c,0,d / γ_M, nicht γ_M1 = 1.05 (Stahl)
  const wood = column({ material: 'timber', category: 'Holz', family: '', grade: 'C24', profile: '140 x 160|C24' }, true);
  const woodWhy = wood.steps.split('Woher kommt N<sub>d</sub>?')[1] || '';
  checks.push({ ok: woodWhy.includes('f<sub>c,0,d</sub> = f<sub>c,0,k</sub> / γ<sub>M</sub>') && !woodWhy.slice(0, 600).includes('γ<sub>M1</sub> = 1.05'), text: 'Holzstütze auf Lager A: Erklärung zu N_d mit f_c,0,d = f_c,0,k / γ_M statt γ_M1 = 1.05' });
  // leeres γ_F aus dem Auflager = 1.0 wie der Platzhalter und beim Träger (kein Fehler; G-R14, bis 13.12. 1.5)
  const empty = column({ gamma: null, family: 'HEB', grade: 'S235', profile: 'HEB 200|S235' });
  const one = column({ gamma: 1, family: 'HEB', grade: 'S235', profile: 'HEB 200|S235' });
  const full = column({ gamma: 1.5, family: 'HEB', grade: 'S235', profile: 'HEB 200|S235' });
  checks.push({ ok: !/ungültig|muss eine Zahl/.test(empty.top) && empty.steps === one.steps && empty.steps !== full.steps && !empty.steps.includes('\\gamma_F \\cdot'), text: 'Stütze aus dem Auflager mit leerem γ_F: gerechnet mit 1.0 (Platzhalter), wie mit 1.0 eingegeben' });
  // G-R14 (Entscheid 13.12.): Vorgabe γ_F = 1 wie beim Träger und in StatiCulator Web – dieselben Lasten gelten bei
  // Träger und Stütze als Bemessungswerte. Vorher 1.5: Träger M_d mit 1.0 · q, Stütze N_d = 1.5 · A_z. Ein
  // eingetippter (oder gespeicherter) Wert bleibt.
  const plain = defaultDesign();
  const noGamma = sanitizeDesign({ tab: 'column', column: { category: '', family: 'HEB', grade: 'S235', support: 'A' } });
  const typed = sanitizeDesign({ tab: 'column', column: { category: '', family: 'HEB', grade: 'S235', support: 'A', gamma: 1.5 } });
  checks.push({ ok: plain.column.gamma === 1 && plain.column.gamma === plain.beam.gamma && noGamma.column.gamma === 1 && typed.column.gamma === 1.5, text: `G-R14: Vorgabe γ_F der Stütze aus dem Lager 1 wie beim Träger (${plain.column.gamma} / ${plain.beam.gamma}), Datei oder Link ohne γ_F 1 (${noGamma.column.gamma}), eingetippte 1.5 bleibt (${typed.column.gamma})` });
  const fresh = (() => {
    const d = defaultDesign();
    d.tab = 'column';
    Object.assign(d.column, { source: 'support', support: 'A', L: 3, euler: 2, onlyFit: false, family: 'HEB', grade: 'S235', profile: 'HEB 200|S235' });
    return renderDesignHtml(d, colLast, { tables, model: colModel, explain: true });
  })();
  const freshWhy = fresh.steps.split('Woher kommt N<sub>d</sub>?')[1] || '';
  const fullWhy = (column({ gamma: 1.5, family: 'HEB', grade: 'S235', profile: 'HEB 200|S235' }, true).steps.split('Woher kommt N<sub>d</sub>?')[1] || '');
  checks.push({ ok: !fresh.steps.includes('\\gamma_F \\cdot') && fresh.steps.includes('Die Lasten im System sind schon Bemessungswerte') && !fresh.steps.includes('charakteristisch (aus den eingegebenen Lasten)') && freshWhy.slice(0, 700).includes('schon Bemessungswerte'),
    text: 'G-R14: neue Stütze auf Lager A ohne eigenes γ_F: N_d = A_z (ohne Faktor), Hinweis „Lasten im System sind schon Bemessungswerte“ wie beim Träger, auch in „Woher kommt N_d?“' });
  checks.push({ ok: full.steps.includes('\\gamma_F \\cdot') && fullWhy.slice(0, 700).includes('γ<sub>F</sub> = 1.5 macht aus der charakteristischen Lagerkraft den Bemessungswert'),
    text: 'G-R14: mit eingetipptem γ_F = 1.5: N_d = γ_F · A_z, Erklärung „macht aus der charakteristischen Lagerkraft den Bemessungswert“' });
  // Liste wie StatiCulator Web: N_K,Rd um y und z, der massgebende fett; beim quadratischen Hohlprofil keiner
  const square = column({ category: '', family: 'RRW', grade: 'S355', profile: 'RRW 140x8|S355' });
  const squareRow = (square.top.match(/<tr data-profile="RRW 140x8\|[^"]*"[\s\S]*?<\/tr>/) || [''])[0];
  const heb = column({ category: '', family: 'HEB', grade: 'S235', profile: 'HEB 200|S235' });
  const hebRow = (heb.top.match(/<tr data-profile="HEB 200\|[^"]*"[\s\S]*?<\/tr>/) || [''])[0];
  checks.push({ ok: /N<sub>K,Rd,y<\/sub>/.test(square.top) && /N<sub>K,Rd,z<\/sub>/.test(square.top) && squareRow && !squareRow.includes('<b>') && /<b>\d+<\/b>/.test(hebRow), text: 'Stützenliste: N_K,Rd um y und z, massgebend fett (HEB 200), beim quadratischen RRW 140x8 keiner' });
  // Stütze nur aus der Skizze (wie StatiCulator Web): ohne gezogenes Lager ein Hinweis, L aus dem Höhenunterschied,
  // ein Lager über der Achse mit Auflagerkraft nach oben ist ein Hänger (Zug)
  const onAxis = column({ family: 'HEB', grade: 'S235' }, false, last, span6);
  checks.push({ ok: /alle Lager auf der Trägerachse/.test(onAxis.top) && /nach unten ziehen/.test(onAxis.top) && !onAxis.steps, text: 'Stütze aus der Skizze, alle Lager auf der Achse: Hinweis „Lager in der Skizze nach unten ziehen“' });
  const lifted = (z) => {
    const m = { ...span6, supports: span6.supports.map((s, i) => (i === 0 ? { ...s, z } : s)) };
    const r = solve(m);
    return column({ family: 'HEB', grade: 'S235' }, false, { result: r, forces: internalForces(r) }, m);
  };
  const short = lifted(-2.5);
  checks.push({ ok: short.top.includes('L<sub>K</sub> = 2.50 m') && short.steps.includes('Stütze auf Lager A') && short.steps.includes('z_{\\text{Achse}} - z_{A}'), text: 'Lager A 2.5 m nach unten gezogen: Stütze mit L_K = 2.50 m aus der Skizze' });
  const hanger = lifted(2);
  checks.push({ ok: hanger.steps.includes('Hänger an Lager A') && hanger.steps.includes('\\text{Zug}'), text: 'Lager A 2 m nach oben gezogen, Auflagerkraft nach oben: Hänger auf Zug' });
  // Trägerliste: ✓ nur, wenn auch die Durchbiegung reicht (wie StatiCulator Web und der Ergebniskopf)
  const beamD = defaultDesign();
  beamD.tab = 'beam';
  Object.assign(beamD.beam, { family: 'IPE', grade: 'S235', onlyFit: false, sls: false, limit: 400 });
  const beamTop = renderDesignHtml(beamD, last, { tables, model: span6 }).top;
  const row200 = (beamTop.match(/<tr data-profile="IPE 200[^"]*"[\s\S]*?<\/tr>/) || [''])[0];
  checks.push({ ok: row200.includes('class="c no">✕') && /^<tr[^>]*class="[^"]*\bfail\b/.test(row200), text: 'Trägerliste: IPE 200 hält Biegung und Querkraft, nicht aber l/400 (w ≈ 41 mm > 15 mm): ✕ wie im Kopf' });
  // Werkstoff Stahl | Holz wie StatiCulator Web: Filter, ältere Zustände, früheres Format der Stütze
  const ipe = lib().find((p) => p.name === 'IPE 200');
  const timberSection = lib().find((p) => p.timber);
  checks.push({ ok: matchesFilter(ipe, { material: 'steel' }) && !matchesFilter(ipe, { material: 'timber' }) && matchesFilter(timberSection, { material: 'timber' }) && !matchesFilter(timberSection, { material: 'steel' }) && matchesFilter(timberSection, {}), text: 'Werkstoff-Filter: Stahl ohne Holz, Holz ohne Stahl, ohne Angabe beides' });
  const derived = sanitizeDesign({ beam: { category: 'Holz', grade: 'GL24h' }, column: { category: '', family: 'HEB', grade: 'S235', gamma: 1.35 } });
  checks.push({ ok: derived.beam.material === 'timber' && derived.column.material === 'steel' && derived.column.gamma === 1.35, text: 'älterer Zustand ohne Werkstoff: Holz aus der Kategorie, Stahl sonst; γ_F bleibt' });
  const current = sanitizeDesign({ column: { material: 'timber', category: '', family: '', grade: 'C24', gamma: 1.35, support: 'B' } });
  const legacyState = sanitizeDesign({ column: { material: 'steel', gamma: 1, support: 'B' } });
  checks.push({ ok: current.column.material === 'timber' && current.column.gamma === 1.35 && current.column.support === 'B' && legacyState.column.gamma === 1 && legacyState.column.support === '', text: 'heutiger Zustand mit Werkstoff bleibt (γ_F 1.35, Lager B); früheres Format ohne Filter: γ_F 1 wie die Vorgabe (G-R14)' });
  return { title: 'Stütze auf einem Lager, Trägerliste, Werkstoff', source: 'Prüfrunde 29.11.2026', checks };
}

// Entscheid des Nutzers (Prüfrunde 12.12., G-A2/G-R2), gemeinsamer Teil aus StatiCulator 0ac821a: Ob die Stütze hält und
// welches η gezeigt wird, kommt aus dem genauen k_c bzw. χ_K; die Tabellenzeile HBT steht nur zur Erklärung. Vorher
// gerundet weitergerechnet: C24 140/140, L = 3 m, N_d = 116.8 kN mit Zeile 1.30 → ✓ 0.997; HEB 200 S235, L = 6 m,
// N_d = 709 kN mit χ = 0.406 → ✓ 0.999. Genau sind beide η = 1.0004, also nicht erfüllt – an BeamSmith wie in StatiCulator.
function exactBucklingTests() {
  const checks = [];
  const plain = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ');
  const model = { axis: { length: 6 }, beam: {}, supports: [], loads: [] };
  const cases = [
    ['Holz C24 140/140, L = 3 m, N_d = 116.8 kN', find('140 x 140', 'C24'), 116.8, 3, { material: 'timber', category: 'Holz', family: '', grade: 'C24', profile: '140 x 140|C24' }, (r) => Math.abs(r.gov.kc - 0.48037) < 2e-5 && near(r.gov.used, 1.3) && Math.abs(r.gov.kcRow - 0.48172) < 2e-5],
    ['Stahl HEB 200 S235, L = 6 m, N_d = 709 kN', find('HEB 200', 'S235'), 709, 6, { material: 'steel', category: '', family: 'HEB', grade: 'S235', profile: 'HEB 200|S235' }, (r) => r.axis === 'z' && Math.abs(r.gov.chi - 0.40556) < 2e-5],
  ];
  for (const [label, p, N, L, set, detail] of cases) {
    const r = columnCheck(p, N, L * 1000, { gradeFilter: 'S235' });
    const d = defaultDesign();
    d.tab = 'column';
    Object.assign(d.column, { source: 'manual', N, gammaN: 1, L, euler: 2, onlyFit: false }, set);
    const out = renderDesignHtml(d, null, { tables: { library: lib() }, model });
    const top = plain(out.top);
    checks.push({ ok: r.eta.toFixed(4) === '1.0004' && !r.ok && detail(r) && top.includes('100.04 %') && top.includes('Nachweis nicht erfüllt') && !top.includes('Nachweis erfüllt') && out.steps.includes('{1.0004}'),
      text: `${label}: η = ${r.eta.toFixed(4)}, ${r.ok ? 'erfüllt' : 'nicht erfüllt'} (soll 1.0004, nicht erfüllt); Kopf „${(top.match(/\d+\.\d+ %/) || ['–'])[0]} … ${top.includes('Nachweis nicht erfüllt') ? 'Nachweis nicht erfüllt' : 'erfüllt'}“, Lösungsweg 1.0004` });
  }
  return { title: 'Knicken: Nachweis mit dem genauen k_c und χ, Tabellenzeile nur zur Erklärung (G-A2/G-R2)', source: 'shared/column-check.js (StatiCulator 0ac821a), js/bemessung.js columnCheck, js/design-ui.js', checks };
}

export function runDesignTests() {
  return [ownBucklingTests(), dataTests(), beamSteelTests(), beamTimberTests(), selfWeightTests(), deflectionTests(), columnSteelTests(), columnTimberTests(), exactBucklingTests(), flatTests(), sortTests(), filterTests(), sheetWallTests(), sketchTests(), solutionFormTests(), sameOutlineTests(), sameColumnTests(), sameTensionTests(), supportColumnTests()];
}
