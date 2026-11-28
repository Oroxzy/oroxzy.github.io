// Prüft die Bemessung (bemessung.js) gegen die Desktop-App BeamSmith: Referenzwerte aus dem Selbsttest
// (BeamAnalysisSelfTest, C4BucklingLookupMessage) und Handrechnungen nach den Formeln der Profilbibliothek
// (ProfileLibraryWindow) und des Stützenfinders (ColumnFinderWindow).
import { solve, internalForces } from './statik.js';
import {
  buildLibrary, beamCheck, beamCandidates, c4Lookup, columnCheck, columnCandidates, axisBuckling, bucklingCurve, candidateSortsBefore,
  naturalCompare, matchesFilter, presetAllows, beamFilterContext, beamFilterOptions, columnFilterOptions, columnCategoryAllowed,
  timberProfiles, selfWeight, designMoment, momentResistance, yieldStrength, steelReduction, timberReduction, inertia, effectiveArea,
  CURVE_ALPHA, LOAD_FACTOR,
} from './bemessung.js';
import { PROFILES, SOURCES } from '../data/profiles.js';
import { GRIDS, TABLE } from '../data/c4.js';
import { steelSectionSvg, timberSectionSvg } from '../shared/section-svg.js';
import { termsBox } from './design-terms.js';
import { renderDesignHtml, defaultDesign } from './design-ui.js';
import { stepOutline, outlineErrors } from '../shared/steps.js';

const C4 = { GRIDS, TABLE };
let library = null;
const lib = () => library || (library = buildLibrary(PROFILES, SOURCES));
const find = (name, grade = '') => lib().find((p) => p.name === name && p.grade === grade);
const near = (actual, expected, tolerance = 1e-9) => Math.abs(actual - expected) <= Math.max(Math.abs(expected), 1) * tolerance;
const f = (value, digits = 3) => (Number.isFinite(value) ? value.toFixed(digits) : String(value));

// ---------- C4-Tabelle: Selbsttest der Desktop-App ----------

function c4Tests() {
  const checks = [];
  const ipe = find('IPE 750x134', 'S460');
  let r = c4Lookup(C4, ipe, 'z', 6100, 'S460');
  checks.push({ ok: r.status === 'found' && Math.abs(r.resistance - 2002.8) < 0.01 && r.interpolated && r.lower.L === 6000 && r.lower.N === 2054 && r.upper.L === 6500 && r.upper.N === 1798 && r.tableLength === 6100,
    text: `IPE 750x134 S460 z, L_cr = 6.1 m: ${f(r.resistance, 2)} kN zwischen ${r.lower && r.lower.L} mm (${r.lower && r.lower.N} kN) und ${r.upper && r.upper.L} mm (${r.upper && r.upper.N} kN) interpoliert (soll 2002.8 kN)` });
  r = c4Lookup(C4, ipe, 'z', 7000, 'S460');
  checks.push({ ok: r.status === 'found' && r.tableLength === 7000 && r.resistance === 1584 && !r.interpolated, text: `IPE 750x134 S460 z, 7.0 m: gefunden, ${r.resistance} kN bei ${r.tableLength} mm` });
  r = c4Lookup(C4, ipe, 'z', 7001, 'S460');
  checks.push({ ok: r.status === 'outOfRange' && r.resistance === 0 && r.tableLength === 0, text: `IPE 750x134 S460 z, 7.001 m: ausserhalb der Tabelle (${r.status})` });
  checks.push({ ok: c4Lookup(C4, ipe, 'z', 0, 'S460').status === 'invalid' && c4Lookup(C4, ipe, 'x', 3000, 'S460').status === 'invalid', text: 'L_cr = 0 und Achse „x“ sind ungültige Eingaben' });
  const rrw = find('RRW 100x10');
  r = c4Lookup(C4, rrw, 'y', 3000, 'S355');
  checks.push({ ok: r.status === 'found' && Math.abs(r.resistance - 721) <= 0.01, text: `RRW 100x10 S355 y, 3.0 m: ${r.resistance} kN (soll 721 kN, C4 S. 116)` });
  const firstRrw = lib().find((p) => p.family === 'RRW');
  r = c4Lookup(C4, firstRrw, 'y', 3000, 'S235');
  checks.push({ ok: r.status === 'notCovered', text: `${firstRrw.name} in S235: keine C4-Reihe (${r.status}) → Formel` });
  // Stützenfinder: nicht abgedeckt = Formel, ausserhalb = Profil fällt aus der Liste, gefunden = min(Formel, Tabelle)
  const formulaOnly = columnCheck(rrw, 100, 3000, { gradeFilter: 'S235', c4: C4 });
  checks.push({ ok: formulaOnly && !formulaOnly.dropped && formulaOnly.y.c4Status === 'notCovered' && formulaOnly.y.nrd === formulaOnly.y.formulaNrd, text: `RRW 100x10 S235: N_Rd,y = N_b,Rd,calc = ${f(formulaOnly.y.nrd, 1)} kN (Formel)` });
  const tabulated = columnCheck(rrw, 100, 3000, { gradeFilter: 'S355', c4: C4 });
  checks.push({ ok: tabulated.y.c4Status === 'found' && near(tabulated.y.nrd, Math.min(721, tabulated.y.formulaNrd)), text: `RRW 100x10 S355 y, 3.0 m: N_Rd = min(${f(tabulated.y.formulaNrd, 1)}, 721) = ${f(tabulated.y.nrd, 1)} kN` });
  const dropped = columnCheck(ipe, 500, 7001, { gradeFilter: 'S460', c4: C4 });
  const list = columnCandidates({ library: lib(), filter: { family: 'IPE', grade: 'S460', search: '750x134' }, NEd: 500, lcrMM: 7001, c4: C4, onlyFit: false });
  checks.push({ ok: !!(dropped && dropped.dropped === 'outOfRange') && list.rows.every((x) => x.profile !== ipe) && list.outOfRange >= 1, text: `IPE 750x134 S460 bei 7.001 m fällt aus der Stützenliste (${list.outOfRange} ausserhalb)` });
  // C4-Daten nur für die veröffentlichten Profile
  const names = new Set(lib().map((p) => p.name.toUpperCase()));
  const orphan = Object.keys(TABLE).filter((k) => !names.has(k.split('|')[0]));
  checks.push({ ok: orphan.length === 0 && Object.keys(TABLE).length > 1000, text: `${Object.keys(TABLE).length} C4-Reihen, alle zu Profilen aus profiles.js${orphan.length ? ` (ohne Profil: ${orphan.slice(0, 3).join(', ')})` : ''}` });
  return { title: 'C4-Knicktabelle (Selbsttest der Desktop-App)', source: 'BeamAnalysisSelfTest.C4BucklingLookupMessage, SteelProfileLibrary.LookupC4BucklingResistanceKN', checks };
}

// ---------- Daten ----------

function dataTests() {
  const checks = [];
  const families = [...new Set(PROFILES.map((p) => p.f))];
  checks.push({ ok: families.join(',') === 'HEA,HEB,HEM,IPE,RRK,RRW,UPE,UPN', text: `Familien in profiles.js: ${families.join(', ')}` });
  const forbidden = SOURCES.filter((s) => /hirnb|hoesch/i.test(`${s.doc} ${s.table}`));
  checks.push({ ok: forbidden.length === 0 && !PROFILES.some((p) => p.f === 'ROR'), text: 'keine ROR-, Hirnböck- oder Hoesch-Profile' });
  const ipe300 = PROFILES.find((p) => p.n === 'IPE 300');
  checks.push({ ok: ipe300 && JSON.stringify(ipe300.s) === '["S235","S355","S460"]' && ipe300.A === 5380 && ipe300.Iy === 83600000, text: `IPE 300: Güten ${ipe300 && ipe300.s.join('/')}, A = ${ipe300 && ipe300.A} mm², I_y = ${ipe300 && ipe300.Iy} mm⁴ (wie data/profiles.db)` });
  const timber = timberProfiles();
  const solid = timber.filter((p) => p.family === 'Vollholz Rechteck');
  const glulam = timber.filter((p) => p.family === 'Brettschichtholz Rechteck');
  checks.push({ ok: solid.length === 4 * 82 && glulam.length === 7 * 8 * 28 && solid.every((p) => p.h >= p.b), text: `Holzquerschnitte: ${solid.length} Vollholz (h ≥ b), ${glulam.length} Brettschichtholz` });
  checks.push({ ok: lib().length === PROFILES.reduce((n, p) => n + (p.s ? p.s.length : 1), 0) + timber.length, text: `Bibliothek: ${lib().length} Profile (je Güte ein Eintrag, dazu Holz)` });
  return { title: 'Profiltabellen', source: 'tools/profiles-to-web.mjs aus data/profiles.db', checks };
}

// ---------- Trägernachweis ----------

function beamSteelTests() {
  const checks = [];
  const p = find('IPE 300', 'S235');
  const M = 45; // kNm, Einfeldträger 6 m mit 10 kN/m
  let r = beamCheck({ profile: p, axis: 'y', maxMoment: M });
  const MR = (p.Wy * 235) / 1e6;
  const Md = M * 1.5 * 1.05;
  checks.push({ ok: near(r.resistance, MR) && near(r.requiredMoment, Md) && near(r.eta, Md / MR) && r.ok, text: `IPE 300 S235, M = 45 kNm: M_R = W_el,y · 235 / 10⁶ = ${f(r.resistance)} kNm, M_d = 45 · 1.5 · 1.05 = ${f(r.requiredMoment)} kNm, η = ${f(r.eta * 100, 2)} %` });
  checks.push({ ok: near(r.wReq, (Md * 1e6) / 235 / 1000), text: `W_req = M_d · 10⁶ / f_y = ${f(r.wReq, 2)} cm³` });
  const rd = beamCheck({ profile: p, axis: 'y', maxMoment: M, designMode: true });
  checks.push({ ok: near(rd.resistance, MR / 1.05) && near(rd.requiredMoment, M * 1.5) && near(rd.eta, r.eta) && near(rd.wReq, r.wReq), text: `MRd/MEd: M_Rd = ${f(rd.resistance)} kNm, M_Ed = ${f(rd.requiredMoment)} kNm, gleiches η (${f(rd.eta * 100, 2)} %) und W_req` });
  const two = beamCheck({ profile: p, axis: 'y', maxMoment: M, count: 2 });
  checks.push({ ok: two.n === 2 && near(two.checkResistance, 2 * MR) && near(two.eta, r.eta / 2) && near(two.wReq1, two.wReq / 2) && near(two.gk, 2 * selfWeight(p)), text: `2x IPE 300: M_R,tot = ${f(two.checkResistance)} kNm, η halb so gross, W_req,1 = W_req / 2, g_k,tot doppelt` });
  const z = beamCheck({ profile: p, axis: 'z', maxMoment: M });
  checks.push({ ok: near(z.resistance, (p.Wz * 235) / 1e6) && z.wKind === 'el', text: `Achse z: M_R = W_el,z · f_y = ${f(z.resistance)} kNm` });
  checks.push({ ok: near(selfWeight(p), (42.2 * 9.80665) / 1000), text: `g_k = 42.2 kg/m · 9.80665 / 1000 = ${f(selfWeight(p), 4)} kN/m` });
  // Profil ohne Güte: gewählte Güte bzw. S355 (Anzeige S355*)
  const upe = find('UPE 200');
  const any = beamCheck({ profile: upe, maxMoment: 20 });
  const s235 = beamCheck({ profile: upe, maxMoment: 20, gradeFilter: 'S235' });
  checks.push({ ok: any.gradeText === 'S355*' && any.fy === 355 && near(any.resistance, (upe.Wy * 355) / 1e6) && s235.gradeText === 'S235*' && s235.fy === 235, text: `UPE 200 ohne Güte: ${any.gradeText} (f_y = ${any.fy}), mit Filter S235: ${s235.gradeText}` });
  checks.push({ ok: yieldStrength('S275') === 275 && yieldStrength('S420') === 420 && yieldStrength('S460') === 460, text: 'f_y: S275 275, S420 420, S460 460 N/mm²' });
  // Liste: Filter, Sortierung nach η (nur passende) bzw. nach Name
  const list = beamCandidates({ library: lib(), filter: { preset: 'beam', family: 'IPE', grade: 'S235' }, baseMoment: M });
  const etas = list.rows.map((x) => x.utilization);
  checks.push({ ok: list.rows.length > 5 && list.rows.every((x) => x.fits && x.profile.grade === 'S235') && etas.every((e, i) => i === 0 || e <= etas[i - 1]), text: `IPE S235, nur passende: ${list.rows.length} Profile, absteigend nach η (oben ${list.rows[0].label} mit ${f(etas[0] * 100, 2)} %)` });
  const firstFit = lib().filter((x) => x.family === 'IPE' && x.grade === 'S235').find((x) => momentResistance(x, 'y', 'S235') >= Md);
  checks.push({ ok: list.rows[0].profile === firstFit, text: `oberstes Profil = leichtestes, das reicht (${firstFit.name})` });
  const all = beamCandidates({ library: lib(), filter: { preset: 'beam', family: 'IPE', grade: 'S235' }, baseMoment: M, onlyFit: false });
  checks.push({ ok: all.rows.length === 22 && all.rows[0].label === 'IPE 80' && all.rows[1].label === 'IPE 100' && all.rows.some((x) => x.fits === false), text: `ohne „nur passende“: alle 22 IPE nach Name (${all.rows.slice(0, 3).map((x) => x.label).join(', ')} …)` });
  const graded = beamCandidates({ library: lib(), filter: { preset: 'all', grade: 'S355' }, baseMoment: M, onlyFit: false });
  checks.push({ ok: graded.rows.every((x) => !x.profile.timber && (x.profile.grade === 'S355' || x.profile.grade === '')), text: 'Güte S355: Profile mit S355 und ohne Güte, kein Holz' });
  const doubled = beamCandidates({ library: lib(), filter: { preset: 'beam', family: 'IPE', grade: 'S235' }, baseMoment: M, double: true });
  checks.push({ ok: doubled.rows[0].label.startsWith('2x ') && near(doubled.rows[0].checkResistance, 2 * doubled.rows[0].resistance), text: `2x Profil in der Liste: ${doubled.rows[0].label}` });
  return { title: 'Trägernachweis Stahl', source: 'ProfileLibraryWindow (ProfileDetailHTML, WriteProfileListRow), SteelProfile', checks };
}

function beamTimberTests() {
  const checks = [];
  const gl = find('160 x 400', 'GL24h');
  const kh = Math.min(1.1, (600 / 400) ** 0.1);
  const W = (160 * 400 ** 2) / 6;
  let r = beamCheck({ profile: gl, axis: 'y', maxMoment: 50 });
  checks.push({ ok: r.useMRd && near(r.kFactor, kh) && r.kKind === 'kh' && near(r.checkResistance, (W * 16 * kh) / 1e6) && near(r.requiredMoment, 50 * 1.5), text: `GL24h 160 x 400 um y: k_h = (600/400)^0.1 = ${f(kh, 4)}, M_Rd = W · 16 · k_h = ${f(r.checkResistance)} kNm, M_Ed = 50 · 1.5 (ohne 1.05)` });
  const ksys = Math.min(1.2, 1 + (0.2 * (400 / 40 - 1)) / 3);
  r = beamCheck({ profile: gl, axis: 'z', maxMoment: 5 });
  checks.push({ ok: r.kKind === 'ksys' && near(r.kFactor, ksys) && near(r.checkResistance, (((400 * 160 ** 2) / 6) * 16 * ksys) / 1e6), text: `um z: k_sys = min(1.2, 1 + 0.2 · (10 − 1)/3) = ${f(ksys, 3)}, M_Rd = ${f(r.checkResistance)} kNm` });
  const high = find('160 x 640', 'GL24h');
  checks.push({ ok: beamCheck({ profile: high, maxMoment: 10 }).kFactor === 1, text: 'h ≥ 600 mm: kein k_h' });
  const c24 = find('120 x 240', 'C24');
  r = beamCheck({ profile: c24, maxMoment: 10, count: 2 });
  checks.push({ ok: r.kFactor === 1 && r.n === 1 && near(r.checkResistance, (((120 * 240 ** 2) / 6) * 14.1) / 1e6), text: `C24 120 x 240: f_m,d = 14.1 ohne k, „2x Profil“ gilt nicht für Holz (n = ${r.n})` });
  checks.push({ ok: near(selfWeight(c24), 5 * 0.12 * 0.24, 1e-12) && near(selfWeight(find('120 x 240', 'D30')), 7.5 * 0.12 * 0.24, 1e-12), text: `Eigengewicht g_k = γ_g · A: C24 ${f(selfWeight(c24), 4)} kN/m (5 kN/m³), D30 ${f(selfWeight(find('120 x 240', 'D30')), 4)} kN/m (7.5 kN/m³)` });
  const wood = beamCandidates({ library: lib(), filter: { preset: 'beam', category: 'Holz' }, baseMoment: 20 });
  checks.push({ ok: wood.context.onlyTimber && wood.multiplier === 1 && wood.rows.every((x) => x.profile.timber && x.fits), text: `Kategorie Holz: ${wood.rows.length} passende Querschnitte, immer M_Rd ≥ M_Ed` });
  return { title: 'Trägernachweis Holz', source: 'SteelProfile.TimberBendingFactorForAxis, SteelProfileLibrary.AddSyntheticTimberProfile', checks };
}

// Eigengewicht: M_max,p mit g_k, E, I und A des Profils neu gerechnet (Einfeldträger: (q + g_k) · L² / 8)
function selfWeightTests() {
  const checks = [];
  const model = {
    axis: [{ x: 0, z: 0 }, { x: 6, z: 0 }],
    beam: { E: 210000, I: 8360, A: 53.8 },
    supports: [{ name: 'A', type: 'fest', x: 0, z: null }, { name: 'B', type: 'rolle', x: 6, z: null }],
    loads: [{ kind: 'q', dir: 'down', value: 10, x1: 0, x2: 6, name: '' }],
    pivot: 'B',
  };
  const base = solve(model).core.maxMoment;
  const momentFor = (p, n) => {
    const r = solve({ ...model, beam: { E: 210000, I: (inertia(p, 'y') * n) / 1e4, A: (effectiveArea(p) * n) / 100, selfWeight: true, g: selfWeight(p) * n } });
    return { moment: r.core.maxMoment, reanalyzed: true };
  };
  const list = beamCandidates({ library: lib(), filter: { preset: 'beam', family: 'IPE', grade: 'S235' }, baseMoment: base, selfWeight: true, momentFor, onlyFit: false });
  const row = list.rows.find((x) => x.profile.name === 'IPE 300');
  const expected = ((10 + selfWeight(row.profile)) * 36) / 8;
  checks.push({ ok: near(base, 45) && row.reanalyzed && near(row.maxMoment, expected, 1e-9) && near(row.requiredMoment, expected * 1.5 * 1.05), text: `Einfeldträger 6 m, q = 10 kN/m: M_max = ${f(base)} kNm; IPE 300 mit g_k: M_max,p = ${f(row.maxMoment)} kNm (soll ${f(expected)})` });
  const sw = model.beam;
  const withOld = solve({ ...model, beam: { ...sw, selfWeight: true, g: 1 } }).core.maxMoment;
  checks.push({ ok: near(withOld, (11 * 36) / 8) && near(solve({ ...model, beam: { ...sw, selfWeight: false, g: 1 } }).core.maxMoment, 45), text: `Eigengewicht eines früher übernommenen Profils (g = 1 kN/m): ohne Haken zählt M_max ohne g (${f(45)} statt ${f(withOld)} kNm)` });
  return { title: 'Eigengewicht im Trägernachweis', source: 'ProfileLibraryWindow.ProfileCanvasMomentKNMWithStatus, ProfileBaseMomentKNM', checks };
}

// ---------- Stützennachweis ----------

function columnSteelTests() {
  const checks = [];
  // Knicklinien je Familie
  const curve = (name, grade = '') => {
    const p = find(name, grade) || find(name, 'S235');
    return `${bucklingCurve(p, 'y')}${bucklingCurve(p, 'z')}`;
  };
  const expected = [['IPE 300', 'ab'], ['HEB 200', 'bc'], ['HEA 1000', 'ab'], ['HEB 600', 'ab'], ['RRW 100x10', 'aa'], ['RRK 300x200x8', 'cc'], ['UPE 200', 'cc'], ['UPN 200', 'cc']];
  const got = expected.map(([n]) => curve(n));
  checks.push({ ok: got.every((g, i) => g === expected[i][1]), text: `Knicklinien y/z: ${expected.map(([n], i) => `${n} ${got[i]}`).join(', ')}` });
  const thick = { family: 'HEM', h: 500, b: 300, tf: 45 };
  const veryThick = { family: 'HEM', h: 500, b: 300, tf: 110 };
  checks.push({ ok: bucklingCurve(thick, 'y') === 'b' && bucklingCurve(thick, 'z') === 'c' && bucklingCurve(veryThick, 'y') === 'd' && bucklingCurve(veryThick, 'z') === 'd', text: 'h/b > 1.2 mit t_f > 40 mm: y b, z c; t_f > 100 mm: d' });
  // Handrechnung HEB 200 S235, L = 3 m, Fall 2 (k = 1)
  const p = find('HEB 200', 'S235');
  const L = 3000;
  const z = axisBuckling(p, 'z', L, { gradeFilter: 'S235', c4: null });
  const Ncr = (Math.PI ** 2 * 210000 * p.Iz) / L ** 2 / 1000;
  const lam = Math.sqrt((p.A * 235) / (Ncr * 1000));
  const phi = 0.5 * (1 + 0.49 * (lam - 0.2) + lam * lam);
  const chi = Math.min(1, 1 / (phi + Math.sqrt(phi * phi - lam * lam)));
  const nb = (chi * p.A * 235) / 1.05 / 1000;
  checks.push({ ok: near(z.ncr, Ncr) && near(z.lambdaRel, lam) && z.curve === 'c' && near(z.reduction, chi) && near(z.formulaNrd, nb), text: `HEB 200 S235 um z, L_cr = 3 m: N_cr = ${f(Ncr, 1)} kN, λ̄ = ${f(lam)}, Kurve c, χ = ${f(chi, 4)}, N_b,Rd = ${f(nb, 1)} kN` });
  const full = columnCheck(p, 500, L, { gradeFilter: 'S235', c4: C4 });
  const tab = c4Lookup(C4, p, 'z', L, 'S235');
  checks.push({ ok: full.axis === 'z' && tab.status === 'found' && near(full.z.nrd, Math.min(nb, tab.resistance)) && near(full.eta, 500 / full.nrd), text: `mit C4: N_Rd,z = min(${f(nb, 1)}, ${f(tab.resistance, 1)}) = ${f(full.z.nrd, 1)} kN, massgebend ${full.axis}, η = ${f(full.eta * 100, 2)} %` });
  checks.push({ ok: steelReduction(0.15, CURVE_ALPHA.a) === 1 && steelReduction(0, 0.34) === 1, text: 'χ = 1 bei kleiner Schlankheit' });
  // f_y: Güte des Profils, sonst Filter, sonst S355
  const rrw = find('RRW 100x10');
  checks.push({ ok: axisBuckling(rrw, 'y', 3000, {}).fy === 355 && axisBuckling(rrw, 'y', 3000, { gradeFilter: 'S235' }).fy === 235 && axisBuckling(find('HEB 200', 'S460'), 'y', 3000, { gradeFilter: 'S235' }).fy === 460, text: 'f_y im Stützenfinder: Profilgüte vor Filter, ohne beides S355' });
  // Euler: L_cr = k · L
  checks.push({ ok: [2, 1, 0.7, 0.5].every((k, i) => near(columnCheck(p, 100, 3000 * k, { gradeFilter: 'S235', c4: C4 }).nrd, columnCheck(p, 100, [6000, 3000, 2100, 1500][i], { gradeFilter: 'S235', c4: C4 }).nrd)), text: 'Eulerfälle 1–4: k = 2, 1, 0.7, 0.5' });
  return { title: 'Stützennachweis Stahl', source: 'ColumnFinderWindow.TryAxisBuckling, SteelBucklingCurveName', checks };
}

function columnTimberTests() {
  const checks = [];
  // C24 120 x 120, L = 3 m, Fall 2: λ = 3000 / (120/√12), λ_rel = λ / 57, β_c = 0.2, f_c,0,d = 12.4
  const p = find('120 x 120', 'C24');
  const i = 120 / Math.sqrt(12);
  const lamRel = 3000 / i / 57;
  const k = 0.5 * (1 + 0.2 * (lamRel - 0.3) + lamRel * lamRel);
  const kc = 1 / (k + Math.sqrt(k * k - lamRel * lamRel));
  const nrd = (kc * 12.4 * 120 * 120) / 1000;
  const r = columnCheck(p, 50, 3000, { exposureFactor: 1 });
  checks.push({ ok: near(r.nrd, nrd) && near(r.lambdaRel, lamRel) && r.gov.betaC === 0.2 && r.gov.lambda0 === 57, text: `C24 120 x 120, L_cr = 3 m: λ_rel = ${f(lamRel)}, k_c = ${f(kc, 4)}, N_Rd = ${f(nrd, 2)} kN (Rechnung ${f(r.nrd, 2)})` });
  const wet = columnCheck(p, 50, 3000, { exposureFactor: 0.8 });
  checks.push({ ok: near(wet.nrd, nrd * 0.8), text: `η_w = 0.8: N_Rd = ${f(wet.nrd, 2)} kN` });
  // Brettschichtholz: λ_0 = 60, β_c = 0.1, f_c,0,d GL24h 16.0, GL24c 14.3
  const gl = find('160 x 200', 'GL24h');
  const iz = 160 / Math.sqrt(12);
  const lr = 4000 / iz / 60;
  const kk = 0.5 * (1 + 0.1 * (lr - 0.3) + lr * lr);
  const kcGl = 1 / (kk + Math.sqrt(kk * kk - lr * lr));
  const g = columnCheck(gl, 100, 4000, {});
  checks.push({ ok: g.axis === 'z' && near(g.nrd, (kcGl * 16 * 160 * 200) / 1000) && g.gov.betaC === 0.1 && g.gov.lambda0 === 60, text: `GL24h 160 x 200, L_cr = 4 m: um z, k_c = ${f(kcGl, 4)}, N_Rd = ${f(g.nrd, 2)} kN` });
  checks.push({ ok: near(columnCheck(find('160 x 200', 'GL24c'), 100, 4000, {}).nrd, (kcGl * 14.3 * 160 * 200) / 1000), text: 'GL24c: f_c,0,d = 14.3 N/mm²' });
  checks.push({ ok: timberReduction(0.29, 0.2) === 1 && timberReduction(0.3, 0.1) <= 1, text: 'k_c = 1 für λ_rel < 0.3' });
  return { title: 'Stützennachweis Holz', source: 'ColumnFinderWindow.TimberBucklingReduction, TimberCompressionDesignStrength', checks };
}

// ---------- Sortierung und Filter ----------

function sortTests() {
  const checks = [];
  checks.push({ ok: candidateSortsBefore(10, 0.9, 10, 0.5) && !candidateSortsBefore(10, 0.5, 10, 0.9) && candidateSortsBefore(10, 0.95, 5, 1.2) && candidateSortsBefore(10, 1.1, 10, 1.5) && candidateSortsBefore(5, 0.8, 10, 0.8) && !candidateSortsBefore(10, 0.8, 5, 0.8),
    text: 'Stützenliste: η ≤ 1 vor η > 1, passende absteigend, nicht passende aufsteigend, Gleichstand: kleineres A zuerst' });
  const list = columnCandidates({ library: lib(), filter: { family: 'HEB', grade: 'S235' }, NEd: 1500, lcrMM: 4000, c4: C4, onlyFit: false });
  const etas = list.rows.map((r) => r.eta);
  const firstFail = etas.findIndex((e) => e > 1);
  const okOrder = etas.every((e, i) => i === 0 || (etas[i - 1] <= 1 && e <= 1 ? e <= etas[i - 1] + 1e-6 : etas[i - 1] <= 1 || e >= etas[i - 1] - 1e-6))
    && (firstFail < 0 || etas.slice(firstFail).every((e) => e > 1));
  checks.push({ ok: okOrder && list.rows.length === 24, text: `HEB S235, N_Ed = 1500 kN, L_cr = 4 m: ${list.rows.filter((r) => r.ok).length} passende (oben ${list.rows[0].profile.name}), dann ${list.rows.filter((r) => !r.ok).length} zu schwache` });
  const fit = columnCandidates({ library: lib(), filter: { family: 'HEB', grade: 'S235' }, NEd: 1500, lcrMM: 4000, c4: C4, onlyFit: true });
  checks.push({ ok: fit.rows.length === list.rows.filter((r) => r.ok).length && fit.rows[0] && fit.rows[0].profile === list.rows[0].profile, text: '„nur passende“: dieselbe Reihenfolge ohne die zu schwachen' });
  const names = ['IPE 750x134', 'IPE 100', 'IPE 80', 'IPE 1000', 'IPE 750x96'].sort(naturalCompare);
  checks.push({ ok: names.join(',') === 'IPE 80,IPE 100,IPE 750x96,IPE 750x134,IPE 1000', text: `natürliche Namensordnung: ${names.join(', ')}` });
  return { title: 'Sortierung der Profillisten', source: 'ColumnFinderWindow.CandidateSortsBefore, ProfileLibraryWindow.NaturalTextComparison', checks };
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
  checks.push({ ok: bo.categories.join(',') === 'Holz,I/H-Profil,U-Profil' && bo.grades.join(',') === 'S235,S355,S460' && co.grades.includes('GL24h') && !co.grades.includes('S235'), text: `Auswahllisten: Kategorien ${bo.categories.join(', ')}; Klassen Holz ohne Stahlgüten` });
  checks.push({ ok: designMoment(10, false) === 10 * LOAD_FACTOR * 1.05 && designMoment(-10, true) === 10 * LOAD_FACTOR, text: 'M_d = |M| · 1.5 · 1.05, M_Ed = |M| · 1.5' });
  return { title: 'Filter und Auswahllisten', source: 'SteelProfileLibrary.LoadProfiles, ProfileLibraryWindow, ColumnFinderWindow', checks };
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
  const first = termsBox(annotated(String.raw`M_d = |M_{max}| \cdot \gamma_F \cdot \gamma_{M1} = 45 \cdot 1.5 \cdot 1.05`) + annotated(String.raw`M_R = \frac{W_{el,y} \cdot f_y}{10^6}`), seen);
  const names = [...first.matchAll(/<dt>(.*?)<\/dt>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
  const again = termsBox(annotated(String.raw`\dfrac{M_d}{M_R} = \dfrac{70.9}{130.9} = 0.54 < 1.0 \qquad W_{el,y,erf} = 301.6`), seen);
  const againNames = [...again.matchAll(/<dt>(.*?)<\/dt>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
  checks.push({ ok: names.join(' ') === 'Md Mmax γF γM1 MR Wel fy' && againNames.join(' ') === 'Werf', text: `Begriffe Träger: ${names.join(', ')}; danach nur noch neue: ${againNames.join(', ')}` });
  const col = termsBox(annotated(String.raw`N_d = R_k \cdot \gamma_F = 6.57 \cdot 1.5`) + annotated(String.raw`L_{K} = \beta \cdot L = 1 \cdot 3000`) + annotated(String.raw`\bar{\lambda}_{K,z} = 0.9,\quad \chi_{K,z} = 0.6,\quad N_{K,Rd,z} = \min(N_{K,Rd,calc}, N_{K,Rd,tab})`), new Set());
  const cnames = [...col.matchAll(/<dt>(.*?)<\/dt>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
  checks.push({ ok: cnames.join(' ') === 'Nd Rk γF LK β λ̄K χK NK,Rd NK,Rd,calc NK,Rd,tab', text: `Begriffe Stütze: ${cnames.join(', ')}` });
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
    supports: [{ name: 'A', type: 'fest', x: 0, z: null }, { name: 'B', type: 'rolle', x: 6, z: null }],
    loads: [{ kind: 'q', dir: 'down', value: 10, x1: 0, x2: 6, name: '' }],
    pivot: 'B',
  };
  const result = solve(model);
  const last = { result, forces: internalForces(result) };
  const tables = { library: lib(), c4: C4 };
  const cases = [
    ['Träger Stahl, M_R/M_d', (d) => { d.beam.family = 'IPE'; }, 4],
    ['Träger Stahl, M_Rd/M_d, zu schwach', (d) => { d.beam.family = 'IPE'; d.beam.mode = 'mrd'; d.beam.onlyFit = false; d.beam.profile = 'IPE 160|S235'; }, 4],
    ['Träger Stahl, 2x Profil mit Eigengewicht', (d) => { d.beam.family = 'HEA'; d.beam.double = true; d.beam.selfWeight = true; }, 4],
    ['Träger Holz', (d) => { d.beam.category = 'Holz'; d.beam.family = ''; d.beam.grade = 'GL24h'; }, 5],
    ['Träger Holz um z, zu schwach', (d) => { d.beam.category = 'Holz'; d.beam.family = ''; d.beam.grade = 'GL24h'; d.beam.axis = 'z'; d.beam.onlyFit = false; d.beam.profile = '160 x 400|GL24h'; }, 5],
    ['Stütze Stahl aus Auflager', (d) => { d.tab = 'column'; }, 7],
    ['Stütze Stahl, zu schwach', (d) => { d.tab = 'column'; d.column.source = 'manual'; d.column.N = 3000; d.column.profile = 'HEB 200|S235'; }, 7],
    ['Stütze Stahl, Rohr', (d) => { d.tab = 'column'; d.column.category = ''; d.column.family = 'RRW'; d.column.grade = 'S355'; d.column.L = 4.5; }, 7],
    ['Stütze Holz', (d) => { d.tab = 'column'; d.column.category = 'Holz'; d.column.family = ''; d.column.grade = 'GL24h'; }, 7],
    ['Stütze Holz bewittert, zu schwach', (d) => { d.tab = 'column'; d.column.category = 'Holz'; d.column.family = ''; d.column.grade = 'C24'; d.column.exposure = 2; d.column.source = 'manual'; d.column.N = 400; d.column.profile = '120 x 120|C24'; }, 7],
  ];
  for (const [title, edit, count] of cases) {
    const d = defaultDesign();
    edit(d);
    const out = renderDesignHtml(d, last, { tables, model });
    const outline = stepOutline(out.steps);
    const good = /class="d-head good"/.test(out.top) ? true : /class="d-head bad"/.test(out.top) ? false : null;
    const errors = outlineErrors(outline, good);
    if (outline.steps.length !== count) errors.push(`${outline.steps.length} statt ${count} Schritte`);
    if (good === null) errors.push('Ergebniskopf weder erfüllt noch nicht erfüllt');
    if (good !== null && !out.top.includes(good ? '✓ Nachweis erfüllt' : '✕ Nachweis nicht erfüllt')) errors.push('Ergebniskopf ohne „✓ Nachweis erfüllt“ bzw. „✕ Nachweis nicht erfüllt“');
    checks.push({ ok: !errors.length, text: `${title}: ${outline.steps.map((s) => `${s.number}. ${s.title}`).join(', ')} – ${outline.proofs.map((p) => `${p.value} ${p.rel} 1.0`).join('; ')}${errors.length ? ` (${errors.join('; ')})` : ''}` });
  }
  // Erklärmodus: dieselben Schritte, die „Warum?“-Boxen und Begriffe kommen dazu
  const d = defaultDesign();
  d.tab = 'column';
  const plainOut = stepOutline(renderDesignHtml(d, last, { tables, model }).steps);
  const explained = renderDesignHtml(d, last, { tables, model, explain: true }).steps;
  const explainedOut = stepOutline(explained);
  checks.push({ ok: JSON.stringify(plainOut.steps.map((s) => s.title)) === JSON.stringify(explainedOut.steps.map((s) => s.title)) && (explained.match(/<details class="why">/g) || []).length >= 4 && explainedOut.proofLines === 1,
    text: `Erklärmodus Stütze: gleiche Schritte, ${(explained.match(/<details class="why">/g) || []).length} „Warum?“-Boxen` });
  // Formelzeichen wie im Unterricht: keine Desktop-Namen mehr im Lösungsweg
  const all = cases.map(([, edit]) => { const x = defaultDesign(); edit(x); return renderDesignHtml(x, last, { tables, model }).steps; }).join('');
  const old = ['N_{Ed}', 'M_{Ed}', 'N_{Rd}', 'N_{b,Rd', 'L_{cr}', 'W_{req', '\\gamma_M ', '\\gamma_M}', 'Ausnutzung'].filter((s) => all.includes(s));
  checks.push({ ok: old.length === 0 && all.includes('N_{K,Rd}') && all.includes('\\chi_{K'), text: `Formelzeichen N_d, N_K,Rd, L_K, χ_K, γ_M1 statt N_Ed, N_Rd, L_cr, χ, γ_M${old.length ? ` – noch da: ${old.join(', ')}` : ''}` });
  return { title: 'Lösungsweg der Bemessung: Form', source: 'shared/steps.js (stepOutline, outlineErrors), design-ui.js (renderDesignHtml)', checks };
}

export function runDesignTests() {
  return [c4Tests(), dataTests(), beamSteelTests(), beamTimberTests(), selfWeightTests(), columnSteelTests(), columnTimberTests(), sortTests(), filterTests(), sketchTests(), solutionFormTests()];
}
