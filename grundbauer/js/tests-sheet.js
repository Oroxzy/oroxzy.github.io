// Tests für die Spundwand Kap. 8 (sheet-pile.js), die Profile (profiles.js), die Desktop-Datei (erdinator-file.js) und
// die Meldungen des Bereichs „sheet“ (messages-sheet.js).
// Die meisten Tests rechnen mit frei gewählten, eingegebenen Beiwerten α, β, δ bei einem φ zwischen den Zeilen der
// Tabelle Kap. 8 (dann gilt die Eingabe); die Sollwerte folgen aus L = γ_G·α·H', M = γ_G·β·γ·H'³/6, A = γ_G·δ·γ·H'².
// Das Nachschlagen in der Tabelle (js/kap8-table.js, seit 07.12.2026 im Web) prüft tableGroup mit den Werten aus dem
// Modul selbst. Den Abgleich mit den Referenzfällen der Desktop-App macht tools/spundwand-abgleich.mjs.
import {
  sheetPileCase, sheetPileCaseNear, soilProfile, kap8Soil, coefSituation, coefSituationKey, readCoefficients, suggestProfiles,
  hydraulicFailure, computeSheetPile, solveSheetPileDepth, FMIN, tableCoefficients, coefPlausibility, CANTILEVER_MAX_H,
} from './sheet-pile.js';
import { KAP8 } from './kap8-table.js';
import { PROFILES, PROFILE_SERIES, PROFILE_UNIT, profileKey, findProfile } from './profiles.js';
import {
  parseErdinatorFile, writeErdinatorFile, erdinatorProject, erdinatorExportWarnings, isErdinatorFile,
  parseDesktopNumber, desktopNumberText, ERDINATOR_HEADER,
} from './erdinator-file.js';
import { emptyModel, sanitizeModel, defaultModel, inputIssues } from './model.js';
import { MESSAGES } from './messages-sheet.js';
import { message } from './messages.js';
import { setLanguage } from './i18n.js';

const check = (ok, text) => ({ ok: Boolean(ok), text });
const near = (a, b, tol = 1e-4) => typeof a === 'number' && typeof b === 'number' && Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol;
const f = (value, digits = 4) => (typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : String(value));
const codes = (list) => (Array.isArray(list) ? list.map((item) => item.code) : []);
const hasCode = (list, code) => codes(list).includes(code);

const seenCodes = new Set();
const remember = (result) => {
  if (!result) return result;
  for (const item of [...(result.errors || []), ...(result.warnings || [])]) seenCodes.add(item.code);
  if (result.error) seenCodes.add(result.error.code);
  return result;
};

const layer = (id, side, h, gamma, phi, c = 0) => ({ id, side, h, gamma, phi, c, ME: null });

// Spundwand-Modell: homogener Sand γ = 20, φ = 31 (Referenzfälle Kap. 8: H = 3.6 m, q = 10 kN/m² → H' = 3.6 m). φ liegt
// bewusst zwischen den Tabellenzeilen: So rechnen diese Tests mit den eingegebenen (erfundenen) Beiwerten; das
// Nachschlagen in der Tabelle prüft tableGroup.
function sheetModel(changes = {}, sheet = {}, layers = [layer(0, 'active', 20, 20, 31)]) {
  const model = emptyModel();
  Object.assign(model, { mode: 'sheetPile', H: 3.6, q: 10, gws: null, T: 4, delta: '1/3', alpha: 0, beta: 0 }, changes);
  model.layers = layers;
  Object.assign(model.sheetPile, sheet);
  return model;
}
// Beiwerte als Nutzereingabe, bestätigt für die aktuelle Situation
function withCoef(model, alpha, beta, delta = null) {
  Object.assign(model.sheetPile, { coefAlpha: alpha, coefBeta: beta, coefDelta: delta });
  model.sheetPile.coefFor = coefSituationKey(model);
  return model;
}
const run = (model) => remember(computeSheetPile(model));
const hyd = (model) => remember(hydraulicFailure(model));

function caseGroup() {
  const checks = [];
  const cases = [
    [4, 3, -1, 1], [4, 3, null, 1], [4, 3, 8, 1], [4, 3, 5.5, 2], [4, 3, 3, 3], [4, 3, 1, 4], [3, 8.81, 1.2, 4],
    [4, 3, 7, 2], [4, 3, 7.0001, 1], [4, 3, 4, 2], [4, 3, 2, 3], [4, 3, 1.9999, 4], [0, 3, 1, 0], [4, 0, 4, 2],
  ];
  for (const [H, T, gws, expected] of cases) {
    const got = sheetPileCase(H, T, gws);
    checks.push(check(got === expected, `Fall H = ${H}, T = ${T}, GWS = ${gws} → ${expected} (${got})`));
  }
  // GWS knapp an einer Fallgrenze: Hinweis mit gewähltem Fall und dem Fall jenseits der Grenze (eigene Werte)
  const near1 = sheetPileCaseNear(5.8, 3, 2.86);
  checks.push(check(near1 && near1.boundary === 'H/2' && near1.case === 4 && near1.caseOther === 3 && near(near1.depth, 2.9), `GWS 2.86 bei H/2 = 2.9: Fall 4, sonst 3 (${JSON.stringify(near1)})`));
  const near2 = sheetPileCaseNear(5.8, 3, 5.8);
  checks.push(check(near2 && near2.boundary === 'H' && near2.case === 2 && near2.caseOther === 3, 'GWS genau auf H: Fall 2, sonst 3'));
  const near3 = sheetPileCaseNear(5.8, 3, 8.85);
  checks.push(check(near3 && near3.boundary === 'H+T' && near3.case === 1 && near3.caseOther === 2, 'GWS 5 cm unter dem Fuss: Fall 1, sonst 2'));
  checks.push(check(sheetPileCaseNear(5.8, 3, 2.7) === null && sheetPileCaseNear(5.8, 3, null) === null && sheetPileCaseNear(0, 3, 1) === null, 'Weiter weg, ohne GWS oder ohne H: kein Hinweis'));
  const nearRun = run(withCoef(sheetModel({ H: 5.8, gws: 2.86, T: 3 }), 1.83, 0.37));
  const nearItem = nearRun.warnings.find((w) => w.code === 'spCaseNearBoundary');
  checks.push(check(nearRun.case === 4 && nearItem && /Fall 4/.test(message(nearItem)) && /Fall 3/.test(message(nearItem)) && /4 cm über der Fallgrenze H\/2 = 2\.9 m/.test(message(nearItem)),
    `Rechnung meldet den knappen Fall: ${nearItem ? message(nearItem) : '–'}`));
  // Gleitkomma an der Fallgrenze: 3.3 + 2.4 ergibt 5.699999…; ein GWS genau auf dem Fuss bleibt Fall 2 wie bei 4 + 3 = 7
  checks.push(check(sheetPileCase(3.3, 2.4, 5.7) === 2 && sheetPileCase(4.6, 2.3, 6.9) === 2 && sheetPileCase(3.3, 2.4, 5.7 + 1e-6) === 1,
    'GWS genau auf H + T trotz Rundung der Summe: Fall 2 (knapp darunter Fall 1)'));
  const r69 = run(withCoef(sheetModel({ H: 4.6, T: 2.3, gws: 6.9 }), 2.5, 0.8));
  checks.push(check(r69.case === 2 && near(r69.L, 2.5 * 4.6, 1e-9), `Rechnung mit GWS 6.9 auf dem Fuss: Fall 2 (${r69.case})`));
  // genau auf der Grenze: die Regel entscheidet, kein „prüfen“
  const onLine = MESSAGES.spCaseNearBoundary({ gws: 5.8, boundary: 'H', depth: 5.8, case: 2, caseOther: 3 });
  const nearLine = MESSAGES.spCaseNearBoundary({ gws: 5.83, boundary: 'H', depth: 5.8, case: 3, caseOther: 2 });
  checks.push(check(/genau auf der Fallgrenze H/.test(onLine) && /gilt Fall 2/.test(onLine) && !/prüfen/.test(onLine) && /prüfen/.test(nearLine) && /3 cm unter/.test(nearLine),
    `GWS genau auf der Grenze: Regel nennen, nicht „prüfen“ (${onLine})`));
  const onRun = run(withCoef(sheetModel({ H: 5.8, gws: 5.8, T: 3 }), 2.5, 0.8));
  const onItem = onRun.warnings.find((w) => w.code === 'spCaseNearBoundary');
  checks.push(check(onRun.case === 2 && onItem && /genau auf der Fallgrenze/.test(message(onItem)), 'Rechnung mit GWS genau auf H: Fall 2 und Hinweis ohne „prüfen“'));
  return { title: 'Spundwand: Grundwasserfall 1–4', checks };
}

function cantileverGroup() {
  const checks = [];
  // Fall 1, γ_G = 1 (Kap. 8 Standard)
  let r = run(withCoef(sheetModel({}, { gammaG: 1 }), 2.08, 0.72));
  checks.push(check(r.ok && r.case === 1 && near(r.Hfict, 3.6, 1e-12) && r.phi === 31 && r.gamma === 20, `Fall 1: gültig, H' = 3.6, φ = 31, γ = 20 (${r.ok}, ${r.case}, ${f(r.Hfict)})`));
  checks.push(check(near(r.L, 7.488) && near(r.M, 111.9744), `Fall 1, γ_G = 1: L = 7.488 m, M = 111.9744 kNm/m (${f(r.L)}, ${f(r.M, 5)})`));
  checks.push(check(near(r.Treq, 3.888) && near(r.Tgov, 3.888) && r.TgovBy === 'sheetPile' && near(r.length, 7.488), `Fall 1: T_erf = L − H = 3.888 m, massgebend, Länge u + H + T = 7.488 m (${f(r.Treq)}, ${f(r.length)})`));
  checks.push(check(r.A === null && r.anchorDepth === null && r.need.join() === 'alpha,beta', 'Unverankert: keine Ankerkraft, gebraucht nur α und β'));
  checks.push(check(near(r.W.S240, 111.9744 * 1000 / 160) && near(r.W.S270, 111.9744 * 1000 / 180) && near(r.W.S355, 111.9744 * 1000 / 240), `W_erf = M·1000/σ je Stahlsorte (S240 ${f(r.W.S240, 2)} cm³/m)`));
  const larssen240 = r.profiles.find((p) => p.series === 'Larssen' && p.steel === 'S240');
  checks.push(check(r.profiles.length === 30 && larssen240 && larssen240.name === 'Larssen 601' && larssen240.W === 745, `Profilvorschlag je Serie und Stahl (30 Einträge), Larssen S240: 601 (${larssen240 && larssen240.name})`));
  checks.push(check(!hasCode(r.warnings, 'spTBelowGov') && near(r.Tdelta, 4 - 3.888) && near(r.reserve, 4 + 3.6 - 7.488), 'T = 4 m reicht: kein Hinweis, Tdelta = T − T_gov, Reserve = H + T − L'));
  const short = run(withCoef(sheetModel({ T: 1 }, { gammaG: 1 }), 2.08, 0.72));
  checks.push(check(short.ok && hasCode(short.warnings, 'spTBelowGov') && near(short.Tdelta, 1 - 3.888) && near(short.Tgov, 3.888), 'T = 1 m zu kurz: Hinweis spTBelowGov, T_gov bleibt 3.888 m'));
  // γ_G = 1.35
  r = run(withCoef(sheetModel({}, { gammaG: 1.35 }), 2.08, 0.72));
  checks.push(check(near(r.L, 10.1088) && near(r.M, 151.16544), `Fall 1, γ_G = 1.35: L = 10.1088 m, M = 151.16544 kNm/m (${f(r.L)}, ${f(r.M)})`));
  // Fall 3
  r = run(withCoef(sheetModel({ gws: 2.5 }, { gammaG: 1.35 }), 3.1, 1.8));
  checks.push(check(r.ok && r.case === 3 && near(r.L, 15.066) && near(r.M, 377.9136), `Fall 3 (GWS 2.5 m), γ_G = 1.35: L = 15.066 m, M = 377.9136 kNm/m (${r.case}, ${f(r.L)}, ${f(r.M)})`));
  checks.push(check(r.hydraulic && r.hydraulic.needed && r.hydraulic.ok && near(r.Tgov, 15.066 - 3.6) && r.TgovBy === 'sheetPile', 'Fall 3: hydraulischer Grundbruch gerechnet und erfüllt, Kap. 8 massgebend'));
  // fiktive Höhe
  r = run(withCoef(sheetModel({ q: 0 }), 2.08, 0.72));
  checks.push(check(near(r.Hfict, 3.1, 1e-12) && r.surcharge, `H' = H − 0.5 + q/γ ohne Auflast: 3.1 m (${f(r.Hfict)})`));
  r = run(withCoef(sheetModel({ q: 20 }), 2.08, 0.72));
  checks.push(check(near(r.Hfict, 4.1, 1e-12), `H' mit q = 20 kN/m²: 4.1 m (${f(r.Hfict)})`));
  r = run(withCoef(sheetModel({ H: 0.3, q: 0 }), 2.08, 0.72));
  checks.push(check(r.Hfict === 0 && r.L === 0 && r.Treq === 0, "H' nie negativ (H = 0.3 m, q = 0 → 0)"));
  // q = 10 kN/m²: Die Beiwerte gelten für diese Auflast, H′ = H auch bei γ ≠ 20 (eigene Werte: γ = 17.5, H = 4.2)
  const g175 = [layer(0, 'active', 20, 17.5, 31)];
  r = run(withCoef(sheetModel({ H: 4.2, q: 10 }, { gammaG: 1 }, g175), 1.83, 0.37));
  checks.push(check(r.qStandard && near(r.Hfict, 4.2, 1e-12) && !r.surcharge && !hasCode(r.warnings, 'spQNotStandard') && near(r.L, 1.83 * 4.2),
    `q = 10, γ = 17.5: H' = H = 4.2 m, kein Hinweis (${f(r.Hfict)})`));
  r = run(withCoef(sheetModel({ H: 4.2, q: 25 }, { gammaG: 1 }, g175), 1.83, 0.37));
  checks.push(check(!r.qStandard && near(r.Hfict, 4.2 - 0.5 + 25 / 17.5, 1e-12) && hasCode(r.warnings, 'spQNotStandard')
    && r.warnings.find((w) => w.code === 'spQNotStandard').params.field === 'q',
  `q = 25, γ = 17.5: H' = H − 0.5 + q/γ = ${f(4.2 - 0.5 + 25 / 17.5)} m, Hinweis am Feld q (${f(r.Hfict)})`));
  r = run(withCoef(sheetModel({ H: 4.2, q: 0 }, { gammaG: 1 }, g175), 1.83, 0.37));
  checks.push(check(near(r.Hfict, 3.7, 1e-12) && hasCode(r.warnings, 'spQNotStandard') && /Ohne Auflast/.test(message(r.warnings.find((w) => w.code === 'spQNotStandard'))),
    `q = 0, γ = 17.5: H' = H − 0.5 = 3.7 m, sichtbarer Hinweis „Ohne Auflast“ (${f(r.Hfict)})`));
  return { title: 'Spundwand Kap. 8: unverankert (Referenzfälle)', checks };
}

function anchoredGroup() {
  const checks = [];
  let r = run(withCoef(sheetModel({}, { anchored: true, gammaG: 1 }), 1.4, 0.09, 112));
  checks.push(check(r.ok && r.case === 1 && near(r.L, 5.04) && near(r.M, 13.9968) && near(r.A, 29.0304), `Verankert Fall 1, γ_G = 1, δ = 112: L 5.04, M 13.9968, A 29.0304 (${f(r.L)}, ${f(r.M, 5)}, ${f(r.A)})`));
  checks.push(check(near(r.coef.delta, 0.112, 1e-12) && r.coef.deltaPerMille && r.coef.deltaInput === 112 && near(r.anchorDepth, 0.72, 1e-12), 'δ = 112 gilt als Tausenderwert 0.112, Anker auf 0.2·H = 0.72 m'));
  r = run(withCoef(sheetModel({}, { anchored: true, gammaG: 1 }), 1.4, 0.09, 0.112));
  checks.push(check(near(r.A, 29.0304) && !r.coef.deltaPerMille, `δ = 0.112 ergibt dasselbe A (${f(r.A)})`));
  r = run(withCoef(sheetModel({}, { anchored: true, gammaG: 1.35 }), 1.4, 0.09, 112));
  checks.push(check(near(r.L, 6.804) && near(r.M, 18.89568) && near(r.A, 39.19104), `Verankert Fall 1, γ_G = 1.35: L 6.804, M 18.89568, A 39.19104 (${f(r.L)}, ${f(r.M)}, ${f(r.A)})`));
  r = run(withCoef(sheetModel({ gws: 1 }, { anchored: true, gammaG: 1.35 }), 2.55, 0.8, 320));
  checks.push(check(r.case === 4 && near(r.L, 12.393) && near(r.M, 167.9616) && near(r.A, 111.9744), `Verankert Fall 4 (GWS 1 m), δ = 320: L 12.393, M 167.9616, A 111.9744 (${r.case}, ${f(r.L)}, ${f(r.M)}, ${f(r.A)})`));
  const m = withCoef(sheetModel({}, { anchored: true }), 1.4, 0.09, null);
  r = run(m);
  checks.push(check(r.ok && r.A === null && near(r.L, 5.04) && hasCode(r.warnings, 'spCoefMissing') && r.coef.missing.join() === 'delta', 'Verankert ohne δ: L und M gerechnet, A fehlt mit Hinweis'));
  return { title: 'Spundwand Kap. 8: einfach verankert (Referenzfälle)', checks };
}

function hydraulicGroup() {
  const checks = [];
  // Beispiel Kap. 8: h_w = 2 m, t = 2.5 m, γ_r = 21
  const pdf = sheetModel({ H: 5, gws: 3, T: 2.5 }, {}, [layer(0, 'active', 20, 21, 31)]);
  let h = hyd(pdf);
  checks.push(check(h.needed && near(h.hw, 2, 1e-12) && near(h.Gp, 27.5) && near(h.F, 1.375) && !h.ok, `F = G'/(γ_w·h_w) = 1.375 < 1.78 (${f(h.F)})`));
  checks.push(check(near(h.treq, 3.2364) && h.Fmin === FMIN.fine && hasCode(h.warnings, 'spHydInsufficient'), `t_erf = 1.78·10·2/11 = 3.2364 m (${f(h.treq)})`));
  checks.push(check(near(h.length, 5 + 3.2364), 'Länge aus Hydraulik u + H + t_erf'));
  h = hyd(sheetModel({ H: 5, gws: 3, T: 2.5 }, { soil: 'coarse' }, [layer(0, 'active', 20, 21, 31)]));
  checks.push(check(h.Fmin === 1.56 && near(h.treq, 1.56 * 20 / 11), 'Grobkörnig: F_min = 1.56'));
  // geschichtet (Referenz :865-991)
  const layered = [layer(0, 'active', 4, 20, 31), layer(1, 'active', 2, 18, 31), layer(2, 'active', 5, 24, 31)];
  h = hyd(sheetModel({ H: 5, gws: 3, T: 3 }, { soil: 'custom', Fmin: 1.5 }, layered));
  checks.push(check(near(h.hSum, 3) && near(h.Gp, 36) && near(h.F, 1.8) && h.ok, `Geschichtet: G' nur über H … H + T = 36, F = 1.8 (${f(h.Gp)}, ${f(h.F)})`));
  checks.push(check(near(h.treq, 1 + 22 / 14) && h.steps.length === 2 && h.steps[1].reached, `t_erf schichtweise mit F_min = 1.5: 1 + 22/14 = ${f(1 + 22 / 14)} m (${f(h.treq)})`));
  h = hyd(sheetModel({ H: 5, gws: 3, T: 3 }, { soil: 'custom', Fmin: 1.5 }, layered.slice(0, 2)));
  checks.push(check(h.valid && near(h.treq, 3.75) && h.steps.some((s) => s.continued), `Unterste Schicht gilt weiter (continueLast): t_erf = 3.75 m (${f(h.treq)})`));
  h = hyd(sheetModel({ H: 5, gws: 3, T: 3, continueLast: false }, { soil: 'custom', Fmin: 1.5 }, layered.slice(0, 2)));
  checks.push(check(!h.valid && hasCode(h.errors, 'spProfileGap'), 'Ohne „unterste Schicht fortsetzen“: Schichten reichen nicht bis H + T → Fehler'));
  h = hyd(sheetModel({ H: 5, gws: 3, T: 0 }, {}, [layer(0, 'active', 5, 20, 31)]));
  checks.push(check(near(h.treq, 3.56) && h.F === 0 && !h.ok, `Start mit T = 0: t_erf = 1.78·20/10 = 3.56 m (${f(h.treq)})`));
  h = hyd(sheetModel({ H: 5, gws: 3, T: 3 }, {}, [layer(0, 'active', 5, 10, 31)]));
  checks.push(check(h.treqInfinite && h.treq === Infinity && h.length === Infinity && hasCode(h.warnings, 'spHydTreqInfinite') && !hasCode(h.warnings, 'spHydWeightNonPositive') && !hasCode(h.warnings, 'spHydInsufficient'), 'γ = 10 → γ\' = 0: t_erf unendlich, nur ein Hinweis (kein „mindestens ∞ m“)'));
  h = hyd(sheetModel({ H: 5, gws: null }));
  checks.push(check(!h.needed && h.reason === 'noGroundwater' && h.ok, 'Kein Grundwasser: kein Nachweis nötig'));
  h = hyd(sheetModel({ H: 5, gws: 5 }));
  checks.push(check(!h.needed && h.reason === 'belowSole', 'GWS auf oder unter der Sohle: kein Nachweis nötig'));
  h = hyd(sheetModel({ H: 5, gws: 3, T: 3 }, { soil: 'custom', Fmin: null }));
  checks.push(check(h.needed && !h.valid && hasCode(h.errors, 'spHydFminInvalid'), 'Eigener F_min fehlt: Fehler'));
  // explizite passive Schichten
  const passive = sheetModel({ H: 5, gws: 3, T: 3 }, {}, [layer(0, 'active', 8, 20, 31), layer(1, 'passive', 1, 21, 31)]);
  h = hyd(passive);
  checks.push(check(h.valid && h.layers.length === 1 && h.layers[0].side === 'passive' && near(h.Gp, 33), `Mit eigenen passiven Schichten zählen diese unter der Sohle (G' = 11·3 = 33, ${f(h.Gp)})`));
  // massgebend: Hydraulik nötig, aber nicht rechenbar → keine Länge (fail-closed)
  let r = run(withCoef(sheetModel({ gws: 2.5 }, { soil: 'custom', Fmin: null }), 3.1, 1.8));
  checks.push(check(!r.ok && r.Tgov === null && r.length === null && hasCode(r.errors, 'spGovUndetermined') && near(r.L, 3.1 * 3.6), 'Hydraulik nötig, aber ungültig: T_gov und Länge bleiben leer (nicht still Kap. 8)'));
  // Hydraulik massgebend
  r = run(withCoef(sheetModel({ H: 5, q: 10, gws: 0, T: 2 }, {}, [layer(0, 'active', 30, 20, 31)]), 1.2, 0.5));
  checks.push(check(r.ok && r.TgovBy === 'hydraulic' && near(r.Tgov, 1.78 * 50 / 10) && near(r.length, 5 + 8.9), `Hydraulik massgebend: T_gov = max(T_Kap8, t_hyd) = 8.9 m (${f(r.Tgov)})`));
  return { title: 'Hydraulischer Grundbruch', checks };
}

function soilGroup() {
  const checks = [];
  let r = run(withCoef(sheetModel({}, {}, [layer(0, 'active', 20, 20, 31, 5)]), 2.08, 0.72));
  checks.push(check(!r.ok && hasCode(r.errors, 'spCohesion') && r.L === null, 'Kohäsion c > 0: Kap. 8 lehnt ab'));
  r = run(withCoef(sheetModel({}, {}, [layer(0, 'active', 3, 20, 31), layer(1, 'active', 10, 20, 33.5)]), 2.08, 0.72));
  checks.push(check(!r.ok && hasCode(r.errors, 'spLayered'), 'Verschiedene φ bis zum Fuss: abgelehnt'));
  r = run(withCoef(sheetModel({}, {}, [layer(0, 'active', 3, 20, 31), layer(1, 'active', 10, 21, 31)]), 2.08, 0.72));
  checks.push(check(!r.ok && hasCode(r.errors, 'spLayered'), 'Verschiedene Wichten bis zum Fuss: abgelehnt'));
  r = run(withCoef(sheetModel({}, {}, [layer(0, 'active', 3, 20, 31), layer(1, 'active', 10, 20, 31)]), 2.08, 0.72));
  checks.push(check(r.ok && r.phi === 31, 'Gleiche Schichten untereinander: zulässig'));
  r = run(withCoef(sheetModel({ T: 4 }, {}, [layer(0, 'active', 7.6, 20, 31), layer(1, 'active', 10, 20, 36)]), 2.08, 0.72));
  checks.push(check(r.ok && near(r.Tgov, 3.888), 'Andere Schicht erst unter H + T: zulässig'));
  // Zieltiefe (Referenz :931-940): bis H + T einheitlich, bis H + T_gov nicht mehr
  r = run(withCoef(sheetModel({ T: 1 }, {}, [layer(0, 'active', 5, 20, 31), layer(1, 'active', 7, 20, 36)]), 2.08, 0.72));
  checks.push(check(!r.ok && hasCode(r.errors, 'spTargetInvalid') && r.Tgov === null && r.length === null && near(r.L, 7.488), 'Tiefere Zieltiefe reicht in andere Schicht: spTargetInvalid, keine Länge'));
  const target = r.errors.find((item) => item.code === 'spTargetInvalid');
  checks.push(check(target && target.params.reason === 'spLayered' && target.params.layer === 2 && near(target.params.depth, 7.488), 'Zieltiefe: Grund und Schicht in der Meldung'));
  r = run(withCoef(sheetModel({ T: 1, continueLast: false }, {}, [layer(0, 'active', 4, 20, 31)]), 2.08, 0.72));
  checks.push(check(!r.ok && hasCode(r.errors, 'spProfileGap'), 'Schichten enden über dem Fuss (ohne Fortsetzen): Fehler'));
  r = run(withCoef(sheetModel({ alpha: 5 }), 2.08, 0.72));
  checks.push(check(!r.ok && hasCode(r.errors, 'spAnglesNotZero') && r.L === null, 'Wandneigung ≠ 0: Kap. 8 nicht anwendbar'));
  r = run(withCoef(sheetModel({}, {}, []), 2.08, 0.72));
  checks.push(check(!r.ok && hasCode(r.errors, 'spNoLayers'), 'Ohne aktive Schicht: Fehler'));
  r = run(withCoef(sheetModel({}, {}, [layer(0, 'active', 20, null, 31)]), 2.08, 0.72));
  checks.push(check(!r.ok && hasCode(r.errors, 'spLayerInvalid'), 'Schicht ohne Wichte: Fehler'));
  r = run(withCoef(sheetModel({}, { gammaG: 0 }), 2.08, 0.72));
  checks.push(check(!r.ok && r.errors.some((e) => e.code === 'spValueInvalid' && e.params.name === 'gammaG'), 'γ_G = 0: Fehler'));
  r = run(withCoef(sheetModel({}, { sigma: { S240: 0, S270: 180, S355: 240 } }), 2.08, 0.72));
  checks.push(check(!r.ok && hasCode(r.errors, 'spSigmaInvalid') && r.W.S240 === null && near(r.W.S355, 111.9744 * 1000 / 240), 'σ = 0: Fehler, nur diese Stahlsorte ohne W'));
  // Bodenprofil mit eigenen passiven Schichten (Desktop SpundwandBodenprofil)
  const model = sheetModel({ H: 4, T: 3 }, {}, [layer(0, 'active', 6, 20, 31), layer(1, 'passive', 2, 20, 31)]);
  const profile = soilProfile(model, 7);
  checks.push(check(profile.ok && profile.layers.length === 2 && profile.layers[0].bottom === 4 && profile.layers[1].top === 4 && profile.layers[1].bottom === 7 && profile.layers[1].continued, 'Eigene passive Schichten: aktive enden an der Sohle, unterste passive reicht bis zum Fuss'));
  checks.push(check(model.layers[1].h === 2, 'Das Fortsetzen ändert die Eingabe nicht'));
  model.layers[1].phi = 36;
  const soil = kap8Soil(model, 7);
  checks.push(check(!soil.ok && soil.error.code === 'spLayered' && soil.error.params.side === 'passive', 'Passive Schicht mit anderem φ: abgelehnt'));
  model.passiveFromActive = true;
  const kept = kap8Soil(model, 7);
  checks.push(check(!kept.ok && kept.error.code === 'spLayered' && soilProfile(model, 7).layers[1].side === 'passive',
    '„Passivprofil aus Aktivprofil“ mit eigenen passiven Schichten: die eigenen gelten weiter (wie Erddruck und Skizze)'));
  model.layers = model.layers.filter((layer) => layer.side !== 'passive');
  checks.push(check(kap8Soil(model, 7).ok && soilProfile(model, 7).layers.every((layer) => layer.side === 'active'), 'Ohne eigene passive Schichten: aktives Profil gilt unter der Sohle'));
  return { title: 'Spundwand Kap. 8: Boden und Voraussetzungen', checks };
}

function coefGroup() {
  const checks = [];
  let m = sheetModel({ gws: 2.5 });
  checks.push(check(coefSituationKey(m) === 'unverankert|Fall 3|phi 31', `Situationsschlüssel ${coefSituationKey(m)}`));
  m = sheetModel({ gws: 1 }, { anchored: true }, [layer(0, 'active', 20, 20, 33.5)]);
  checks.push(check(coefSituationKey(m) === 'verankert|Fall 4|phi 33.5', `Situationsschlüssel ${coefSituationKey(m)}`));
  m = sheetModel({}, {}, [layer(0, 'active', 20, 20, 31, 5)]);
  const situation = coefSituation(m);
  checks.push(check(situation.phi === null && situation.key === 'unverankert|Fall 1|phi ?', 'Ohne Kap.-8-Boden: φ unbekannt im Schlüssel'));
  // ohne Beiwerte
  let r = run(sheetModel({ gws: 2.5 }));
  checks.push(check(r.ok && r.L === null && r.M === null && r.W === null && r.profiles.length === 0 && r.Tgov === null, 'Ohne Beiwerte: kein Fehler, keine Bemessung'));
  const missing = r.warnings.find((w) => w.code === 'spCoefMissing');
  checks.push(check(missing && missing.params.case === 3 && missing.params.phi === 31 && missing.params.names.join() === 'alpha,beta' && r.need.join() === 'alpha,beta', 'Hinweis spCoefMissing nennt Fall, φ und die gebrauchten Beiwerte'));
  checks.push(check(r.hydraulic && r.hydraulic.needed && Number.isFinite(r.hydraulic.F), 'Hydraulischer Grundbruch läuft trotzdem'));
  // Bestätigung der Situation
  m = sheetModel({ gws: 2.5 }, { coefAlpha: 3.1, coefBeta: 1.8, coefFor: '' });
  r = run(m);
  checks.push(check(r.ok && r.coef.stale && hasCode(r.warnings, 'spCoefUnconfirmed') && near(r.L, 3.1 * 3.6), 'Beiwerte ohne Situation: rechnet, Hinweis spCoefUnconfirmed'));
  m.sheetPile.coefFor = 'unverankert|Fall 1|phi 31';
  r = run(m);
  const stale = r.warnings.find((w) => w.code === 'spCoefStale');
  checks.push(check(r.coef.stale && stale && stale.params.given === 'unverankert|Fall 1|phi 31' && stale.params.expected === 'unverankert|Fall 3|phi 31', 'Situation geändert (Fall 1 → 3): Hinweis spCoefStale'));
  m.sheetPile.coefFor = coefSituationKey(m);
  r = run(m);
  checks.push(check(!r.coef.stale && !hasCode(r.warnings, 'spCoefStale') && !hasCode(r.warnings, 'spCoefUnconfirmed') && r.coef.ready, 'Passende Situation: keine Warnung'));
  // ungültige Beiwerte
  r = run(withCoef(sheetModel(), -1, 0.72));
  checks.push(check(!r.ok && r.errors.some((e) => e.code === 'spCoefInvalid' && e.params.name === 'alpha') && r.L === null && near(r.M, 111.9744), 'α ≤ 0: Fehler, M trotzdem'));
  const read = readCoefficients({ coefAlpha: 1, coefBeta: 1, coefDelta: 20000 }, ['alpha', 'beta', 'delta']);
  checks.push(check(read.invalid.join() === 'delta' && readCoefficients({ coefDelta: 2 }, ['delta']).coef.delta === 0.002, 'δ = 20000 → 20 ungültig; δ = 2 → 0.002 (Tausenderwert)'));
  checks.push(check(readCoefficients({ coefAlpha: '1.2' }, ['alpha']).invalid.join() === 'alpha', 'Beiwert als Text: ungültig (die Oberfläche liefert Zahlen)'));
  return { title: 'Spundwand: Beiwerte als Nutzereingabe', checks };
}

function profileGroup() {
  const checks = [];
  const counts = Object.fromEntries(PROFILE_SERIES.map((s) => [s, PROFILES.filter((p) => p.series === s).length]));
  const expected = { AU: 6, GU: 26, Hoesch: 16, Kanaldiele: 21, Larssen: 19, 'Larssen Hoesch 2023': 35, PU: 14, VL: 30, ZP: 9, ZZ: 20 };
  checks.push(check(PROFILES.length === 196 && PROFILE_SERIES.length === 10, `196 Profile in 10 Serien (${PROFILES.length}, ${PROFILE_SERIES.length})`));
  checks.push(check(Object.entries(expected).every(([s, n]) => counts[s] === n), `Anzahl je Serie ${JSON.stringify(counts)}`));
  checks.push(check(new Set(PROFILES.map(profileKey)).size === PROFILES.length, 'Schlüssel Serie|Name eindeutig'));
  checks.push(check(PROFILES.every((p) => p.unit === PROFILE_UNIT && p.unit === 'cm³/m' && Number.isFinite(p.W) && p.W > 0 && p.source), 'Alle W > 0 in cm³/m mit Quelle'));
  checks.push(check(findProfile('Larssen', 'Larssen 607').W === 3200 && findProfile('Larssen Hoesch 2023', 'Larssen 607').W === 754 && findProfile('X', 'Larssen 607') === null, 'Larssen 607 in zwei Serien verschieden (Hirnböck 3200, Hoesch 754)'));
  checks.push(check(findProfile('Larssen', 'Larssen 22').W === 1260 && findProfile('Kanaldiele', 'KD 750-5').W === 163.7 && findProfile('AU', 'AU 14').W === 1405, 'Stichproben: Larssen 22 = 1260, KD 750-5 = 163.7, AU 14 = 1405 cm³/m'));
  const pick = (W, series, steel = 'S240') => suggestProfiles({ S240: W, S270: W, S355: W }).find((p) => p.series === series && p.steel === steel);
  let p = pick(1260, 'Larssen');
  checks.push(check(p.name === 'Larssen 22' && p.W === 1260, 'W_erf genau 1260: Larssen 22 (W genau gleich reicht)'));
  p = pick(1260 * (1 + 1e-12), 'Larssen');
  checks.push(check(p.name === 'Larssen 22', 'W_erf um eine Rundungsstelle über 1260: weiterhin Larssen 22'));
  p = pick(1261, 'Larssen');
  checks.push(check(p.name === 'Larssen 604n' && p.W === 1600 && p.equal.join() === 'Larssen 716', `W_erf 1261: Larssen 604n (1600), gleich stark Larssen 716 (${p.name}, ${p.equal.join()})`));
  p = pick(2400, 'Larssen');
  checks.push(check(p.name === 'Larssen 24' && p.equal.join() === 'Larssen 606,Larssen 606n', 'Gleichstand 2500: zuerst aufgeführtes Profil, die anderen in equal'));
  p = pick(99999, 'ZZ');
  checks.push(check(p.name === null && p.W === null && p.equal.length === 0, 'Kein Profil reicht: name null'));
  checks.push(check(pick(null, 'AU').name === null && suggestProfiles(null).length === 30, 'Ohne W_erf: Einträge ohne Profil'));
  checks.push(check(pick(100, 'Kanaldiele').name === 'KD 400-6' && pick(100.0001, 'Kanaldiele').name === 'KD 500-6', 'Kanaldielen: KD 400-6 (100) bzw. KD 500-6 (103.2)'));
  return { title: 'Spundwandprofile und Profilwahl', checks };
}

function solveGroup() {
  const checks = [];
  let s = solveSheetPileDepth(withCoef(sheetModel({ T: 1 }), 2.08, 0.72));
  checks.push(check(s.ok && s.reason === 'converged' && s.changed && near(s.T, 3.89, 1e-12) && s.steps.length === 2, `Einbindetiefe übernommen: 3.888 → 3.89 m (${s.reason}, ${f(s.T)})`));
  checks.push(check(s.result && s.result.ok && !hasCode(s.result.warnings, 'spTBelowGov'), 'Mit übernommenem T kein Hinweis mehr'));
  s = solveSheetPileDepth(withCoef(sheetModel({ T: 3.89 }), 2.08, 0.72));
  checks.push(check(s.ok && !s.changed && s.T === 3.89 && s.steps.length === 1, 'Passt T schon: nichts geändert'));
  const m = withCoef(sheetModel({ T: 1, gws: 6 }), 2.08, 0.72);
  const r = run(m);
  checks.push(check(r.case === 1 && r.caseAtTgov === 2 && hasCode(r.warnings, 'spCaseChangesAtTgov'), 'GWS 6 m: mit T_gov gilt Fall 2 statt 1 → Hinweis'));
  s = solveSheetPileDepth(m);
  checks.push(check(!s.ok && s.reason === 'caseChanged' && s.T === 1 && s.case === 1 && s.caseNew === 2, 'Übernahme bricht ab, wenn der Fall wechselt (Beiwerte passen nicht mehr)'));
  s = solveSheetPileDepth(sheetModel({ T: 1 }));
  checks.push(check(!s.ok && s.reason === 'undetermined' && s.T === 1, 'Ohne Beiwerte: keine Übernahme'));
  s = solveSheetPileDepth(withCoef(sheetModel({ T: 1 }, {}, [layer(0, 'active', 20, 20, 31, 3)]), 2.08, 0.72));
  checks.push(check(!s.ok && s.reason === 'invalid', 'Ungültige Bemessung: keine Übernahme'));
  return { title: 'Spundwand: Einbindetiefe übernehmen', checks };
}

// ---------- Desktop-Datei .erdinator ----------

function sampleModels() {
  const base = () => {
    const m = emptyModel();
    m.title = 'Übung Ö – Baugrube «Nord»';
    m.layers = [
      { id: 0, side: 'active', h: 3, gamma: 19, phi: 31, c: 0, ME: 12.5 },
      { id: 1, side: 'active', h: 4.5, gamma: 21, phi: 33.5, c: 5, ME: null },
      { id: 2, side: 'passive', h: 2, gamma: 20, phi: 36, c: 0, ME: null },
    ];
    m.view = { decimals: 3, pressure: 'overlay' };
    m.minPressure = false;
    m.ratioRequired = 1.5;
    return m;
  };
  const earth = base();
  Object.assign(earth, { mode: 'earth', H: 6, q: 15, qCategory: 'Q2', gws: 4.25, alpha: -10, beta: 15, delta: '2/3', T: 2, alphaP: -10, betaP: -20, pSole: 5, continueLast: false, passiveFromActive: true });
  const atRest = base();
  Object.assign(atRest, { mode: 'atRest', H: 3, q: 0, qCategory: 'G', gws: null, delta: '2/3', T: 0 });
  const sheet = base();
  Object.assign(sheet, { mode: 'sheetPile', H: 4, q: 10, qCategory: 'Q1', gws: 2.5, delta: '1/3', T: 3 });
  Object.assign(sheet.sheetPile, {
    anchored: true, u: 0.5, gammaG: 1.35, coefAlpha: 1.4, coefBeta: 0.09, coefDelta: 112, coefFor: 'verankert|Fall 3|phi 30',
    sigma: { S240: 150, S270: 180, S355: 235 }, soil: 'custom', Fmin: 1.6,
  });
  const wall = base();
  Object.assign(wall, { mode: 'wall', H: 4, q: 10, qCategory: 'GE', gws: null, beta: 10, delta: '1/3', T: 0.8 });
  Object.assign(wall.wall, { hW: 400, bWtop: 30, bW: 60, bL: 40, bR: 200, hFL: 70, hFM: 80, hFR: 60, crown: 20, axis: 'wallR', terrainWedge: true, gammaStab: 0.95, gammaPhi: 1.25, gammaE: 1.4, gammaC: 1.45, influenceDepth: 6, Js: 0.85 });
  return { earth, atRest, sheet, wall };
}

// Projekt wie von der Desktop-App gespeichert (kompaktes JSON, CRLF, BOM, Altfeld passiv, Komma, leeres c)
function desktopFileText(changes = {}, drop = []) {
  const p = {
    format: 'ErdinatorProject', version: 1, wandhoehe: '4,5', auflast: '10', auflast_kategorie: 'G,E Erddruck',
    grundwasser: '', einbindtiefe: '2.0', auflast_sohle: '', wandneigung: '0', gelaendeneigung: "1'0", stuetzwand_gelaendedreieck: false,
    wandreibung: '2/3', boeschungsfuss: '0', einbindneigung: '-10', grundbruchbeiwert: '', grundbruchbeiwert_index: -1,
    spundwand_verankert: false, spundwand_kopfueberstand: '', spundwand_gamma_g: '1.00', gamma_stabil: '0.9', gamma_phi: '1.2',
    gamma_erddruck: '1.35', gamma_c: '1.5', gesamtstabilitaet_erforderlich: '1.30', setzung_einflusstiefe: '', setzung_js: '1.0',
    wandneigung_aktiv: true, gelaendeneigung_aktiv: true, wandreibung_aktiv: true, einbindtiefe_aktiv: true, verankert_aktiv: false,
    grundbruchbeiwert_aktiv: false, boeschungsfuss_aktiv: true, einbindneigung_aktiv: true, auflast_sohle_aktiv: true,
    ruhedruck: false, spundwand: false, stuetzmauer: false, loesungsweg_modus: 0, kompakt: false, druck_modus: 2, dezimalstellen: 2,
    schichten_unterste_fortsetzen: true, passivprofil_aus_aktivprofil: false,
    stuetzwand_b_fundament_links: 0, stuetzwand_b_fundament_rechts: 0, stuetzwand_b_wand: 0, stuetzwand_b_wand_oben: 0,
    stuetzwand_h_wand: 0, stuetzwand_h_fundament_links: 0, stuetzwand_h_fundament_mitte: 0, stuetzwand_h_fundament_rechts: 0,
    stuetzwand_h_krone_ueberstand: 0, stuetzwand_sohlenneigung: 0, stuetzwand_kippachse_modus: 1,
    schicht_0_nr: '1', schicht_0_h: '3,5', schicht_0_gamma: '20', schicht_0_phi: '27,5', schicht_0_c: '', schicht_0_me: '', schicht_0_seite: 'aktiv', schicht_0_r: 205, schicht_0_g: 133, schicht_0_b: 63,
    schicht_1_nr: '1', schicht_1_h: '4', schicht_1_gamma: '21', schicht_1_phi: '30', schicht_1_c: '0', schicht_1_passiv: true, schicht_1_r: 222, schicht_1_g: 184, schicht_1_b: 135,
    schicht_2_nr: '2', schicht_2_h: '2', schicht_2_gamma: '19', schicht_2_phi: '35', schicht_2_c: '2', schicht_2_me: '8', schicht_2_seite: 'auto', schicht_2_r: 1, schicht_2_g: 2, schicht_2_b: 3,
    schicht_count: 3,
  };
  Object.assign(p, changes);
  for (const key of drop) delete p[key];
  return `﻿ERDINATOR-PROJEKT\r\nFormat-Version: 1\r\nPayload: JSON\r\n\r\n${JSON.stringify(p)}`;
}

function fileGroup() {
  const checks = [];
  const read = (text) => remember(parseErdinatorFile(text));
  for (const [name, model] of Object.entries(sampleModels())) {
    const expected = sanitizeModel(model);
    const text = writeErdinatorFile(model);
    const back = read(text);
    const same = back.ok && JSON.stringify(back.model) === JSON.stringify(expected);
    checks.push(check(same && back.warnings.length === 0, `Roundtrip .erdinator, Modus ${name}: Modell unverändert, keine Hinweise${same ? '' : ` (${back.ok ? JSON.stringify(back.warnings) : back.error.code})`}`));
  }
  const { sheet, earth } = sampleModels();
  const text = writeErdinatorFile(sheet);
  checks.push(check(text.startsWith(`${ERDINATOR_HEADER.join('\n')}\n\n{`) && /^[\x00-\x7f]*$/.test(text), 'Kopfzeilen wie Desktop, Datei nur ASCII (Umlaute als \\uXXXX)'));
  const p = erdinatorProject(sheet);
  const keys = Object.keys(p);
  checks.push(check(keys.slice(0, 5).join() === 'format,version,wandhoehe,auflast,auflast_kategorie' && keys.indexOf('schicht_count') > keys.indexOf('schicht_2_b') && keys.indexOf('web_titel') > keys.indexOf('schicht_count'), 'Feldreihenfolge wie Desktop, Felder des Webs am Schluss'));
  checks.push(check(p.spundwand && !p.ruhedruck && !p.stuetzmauer && p.loesungsweg_modus === 2 && p.verankert_aktiv && p.grundbruchbeiwert_aktiv && !p.wandneigung_aktiv && p.auflast_sohle_aktiv && !p.boeschungsfuss_aktiv, 'Spundwand: Modusfelder und *_aktiv wie Desktop'));
  checks.push(check(p.wandreibung === '1/3' && p.grundbruchbeiwert_index === 0 && p.web_grundbruch_boden === 'custom' && p.web_grundbruch_fmin === '1.6' && p.web_spundwand_delta === '112', 'Spundwand: δ/φ = 1/3, eigener F_min und Beiwerte in web_-Feldern'));
  checks.push(check(p.schicht_0_seite === 'aktiv' && p.schicht_2_seite === 'passiv' && p.schicht_2_nr === '1' && p.schicht_1_me === '' && p.schicht_0_me === '12.5' && p.schicht_0_r === 205 && p.schicht_count === 3, 'Schichten: Seite, Nummer je Seite, leeres M_E, Farbe'));
  const pe = erdinatorProject(earth);
  checks.push(check(pe.einbindtiefe === '2' && pe.auflast_sohle === '5' && pe.boeschungsfuss === '-20' && pe.einbindneigung === '-10' && pe.loesungsweg_modus === 0 && pe.druck_modus === 1 && pe.auflast_kategorie.startsWith('Q,2'), 'Erddruck: T, Sohlauflast, β_p/α_p, Anzeige'));
  const pa = erdinatorProject(sampleModels().atRest);
  checks.push(check(pa.einbindtiefe === '' && pa.auflast_sohle === '' && pa.grundwasser === '' && !pa.einbindtiefe_aktiv && pa.ruhedruck, 'Ruhedruck: T leer, kein GWS als leerer Text'));

  // Datei wie von der Desktop-App
  let r = read(desktopFileText());
  const m = r.model;
  checks.push(check(r.ok && m.mode === 'earth' && m.H === 4.5 && m.q === 10 && m.qCategory === 'GE' && m.gws === null && m.T === 2 && m.beta === 10 && m.alphaP === -10, `Desktop-Datei (BOM, CRLF, Komma, Tausenderzeichen) gelesen${r.ok ? '' : ` (${r.error.code})`}`));
  checks.push(check(r.ok && m.layers.length === 3 && m.layers[0].side === 'active' && m.layers[0].h === 3.5 && m.layers[0].phi === 27.5 && m.layers[0].c === 0 && m.layers[0].ME === null, 'Schicht mit leerem c und leerem M_E'));
  checks.push(check(r.ok && m.layers[1].side === 'passive' && m.layers[2].side === 'passive' && m.layers[2].ME === 8 && m.layers[2].c === 2, 'Altfeld passiv = true und Seite „auto“ → passiv'));
  checks.push(check(r.ok && m.view.pressure === 'cohesion' && m.wall.axis === 'wallL' && m.wall.Js === 1 && m.wall.influenceDepth === null && m.sheetPile.soil === 'fine' && m.title === '', 'Anzeige, Kippachse, Setzung, Boden aus Desktop-Feldern'));
  r = read(JSON.stringify({ ...JSON.parse(desktopFileText().split('\r\n\r\n')[1]), wandhoehe: 3 }));
  checks.push(check(r.ok && r.model.H === 3, 'Reines JSON ohne Kopfzeilen wird gelesen'));
  r = read(desktopFileText({ spundwand: true, gelaendeneigung: '10', wandreibung: '2/3', einbindneigung: '-10', grundbruchbeiwert: 'Grobkörnig (kiesig) 1.56', grundbruchbeiwert_index: 1, spundwand_verankert: true }));
  const defaults = r.ok && r.warnings.find((w) => w.code === 'spFileDesktopDefaults');
  checks.push(check(r.ok && r.model.mode === 'sheetPile' && r.model.beta === 0 && r.model.delta === '1/3' && r.model.alphaP === 0 && r.model.sheetPile.soil === 'coarse' && r.model.sheetPile.anchored && defaults && defaults.params.names.join() === 'beta,delta,alphaP', 'Spundwand-Datei: α, β, δ, α_p wie Desktop gesetzt, mit Hinweis'));
  r = read(desktopFileText({ ruhedruck: true, auflast_sohle: '7' }));
  checks.push(check(r.ok && r.model.mode === 'atRest' && r.model.T === 0 && r.model.pSole === 0 && r.model.alphaP === 0, 'Ruhedruck-Datei: T und Sohlauflast fallen weg'));
  r = read(desktopFileText({ einbindtiefe: '', auflast_sohle: '4' }));
  checks.push(check(r.ok && r.model.T === 0 && r.model.pSole === 0 && r.model.alphaP === 0 && hasCode(r.warnings, 'spFileDesktopDefaults'), 'Erddruck ohne T: Sohlwerte fallen weg'));
  r = read(desktopFileText({ wandreibung: '0,6667' }));
  checks.push(check(r.ok && r.model.delta === '2/3' && read(desktopFileText({ wandreibung: '1/3 rau' })).model.delta === '1/3' && read(desktopFileText({ wandreibung: '0 frei' })).model.delta === '0', 'Wandreibung als Zahl oder Anzeigetext'));
  const many = {};
  for (let i = 3; i < 32; i += 1) Object.assign(many, { [`schicht_${i}_h`]: '1', [`schicht_${i}_gamma`]: '20', [`schicht_${i}_phi`]: '30', [`schicht_${i}_c`]: '', [`schicht_${i}_seite`]: 'aktiv', [`schicht_${i}_r`]: 1, [`schicht_${i}_g`]: 1, [`schicht_${i}_b`]: 1 });
  r = read(desktopFileText({ ...many, schicht_count: 32 }));
  checks.push(check(r.ok && r.model.layers.length === 30 && r.warnings.some((w) => w.code === 'spFileLayersTruncated' && w.params.count === 32 && w.params.max === 30), 'Mehr als 30 Schichten: gekürzt mit Hinweis'));
  r = read(desktopFileText({ stuetzwand_sohlenneigung: 5 }));
  checks.push(check(r.ok && r.model.wall.soleAngle === 5 && !hasCode(r.warnings, 'spFileBaseInclinationIgnored'), 'Sohlneigung ausserhalb Stützmauer, 0 … 20°: still für die verdeckte Mauer übernommen'));
  r = read(desktopFileText({ stuetzwand_sohlenneigung: -3 }));
  checks.push(check(r.ok && r.model.wall.soleAngle === 0 && hasCode(r.warnings, 'spFileBaseInclinationIgnored'), 'Sohlneigung ausserhalb Stützmauer, negativ: Hinweis'));
  // Stützmauer mit geneigter Sohle: 0 … 20° übernimmt das Web (mit Hinweis), negative und steilere Werte nicht
  const inclinedWall = (angle, more = {}) => read(desktopFileText({ stuetzmauer: true, stuetzwand_b_wand: 50, stuetzwand_b_wand_oben: 30, stuetzwand_h_wand: 300, stuetzwand_h_fundament_mitte: 60, stuetzwand_sohlenneigung: angle, ...more }));
  r = inclinedWall(5);
  checks.push(check(r.ok && r.model.mode === 'wall' && r.model.wall.soleAngle === 5 && r.warnings.some((w) => w.code === 'spFileWallSoleTaken' && w.params.value === 5) && !hasCode(r.warnings, 'spFileBaseInclinationRange'),
    'Stützmauer mit Sohlneigung 5°: übernommen (wall.soleAngle), mit Hinweis'));
  const neg = inclinedWall(-3);
  const steep = inclinedWall('25,5');
  checks.push(check(neg.ok && neg.model.wall.soleAngle === 0 && neg.warnings.some((w) => w.code === 'spFileBaseInclinationRange' && w.params.value === -3 && w.params.max === 20)
    && steep.ok && steep.model.wall.soleAngle === 0 && hasCode(steep.warnings, 'spFileBaseInclinationRange') && inclinedWall(0).model.wall.soleAngle === 0 && !inclinedWall(0).warnings.some((w) => /Inclination|Sole/.test(w.code)),
  'Sohlneigung negativ oder über 20°: Sohle waagrecht, mit Hinweis; 0 ohne Hinweis'));
  {
    const shaped = inclinedWall(8, { web_stuetzmauer_krone_gefaelle: '-12', web_stuetzmauer_nocke_abstand: 10, web_stuetzmauer_nocke_breite: 40, web_stuetzmauer_nocke_tiefe: 35 });
    const w = shaped.ok ? shaped.model.wall : {};
    const back = shaped.ok ? read(writeErdinatorFile(shaped.model)) : { ok: false };
    const hints = shaped.ok ? erdinatorExportWarnings(shaped.model) : [];
    checks.push(check(shaped.ok && w.crownDrop === -12 && w.keyX === 10 && w.keyB === 40 && w.keyT === 35 && back.ok && ['soleAngle', 'crownDrop', 'keyX', 'keyB', 'keyT'].every((key) => back.model.wall[key] === w[key]),
      'Schräge Krone und Schubnocke in web_-Feldern, Sohlneigung im Feld der Desktop-App: hin und zurück gleich'));
    const ignores = hints.find((h) => h.code === 'spExportDesktopIgnores');
    checks.push(check(hints.some((h) => h.code === 'spExportRejected' && h.params.reason === 'spFileWallInclined') && ignores && ignores.params.names.includes('crownDrop') && ignores.params.names.includes('shearKey'),
      'Speichern als .erdinator: Hinweis, dass die Desktop-App die geneigte Sohle ablehnt und Krone und Nocke nicht kennt'));
    const bad = inclinedWall(0, { web_stuetzmauer_nocke_tiefe: 'x', web_stuetzmauer_krone_gefaelle: 99999 });
    checks.push(check(bad.ok && bad.model.wall.keyT === 0 && bad.model.wall.crownDrop === 0 && bad.warnings.filter((w) => w.code === 'spFileWebFieldIgnored').length === 2
      && !erdinatorExportWarnings(inclinedWall(0).model).some((h) => h.code === 'spExportRejected' || (h.code === 'spExportDesktopIgnores' && h.params.names.some((name) => ['crownDrop', 'shearKey'].includes(name)))),
    'Unbrauchbare Formfelder fallen mit Hinweis auf 0; ohne neue Form kein zusätzlicher Hinweis beim Speichern'));
  }
  r = read(desktopFileText({ web_spundwand_alpha: 'abc', web_titel: 'T' }));
  checks.push(check(r.ok && r.model.sheetPile.coefAlpha === null && r.model.title === 'T' && hasCode(r.warnings, 'spFileWebFieldIgnored'), 'Unbrauchbares web_-Feld: übergangen mit Hinweis'));
  // Wahlen nur des Webs (β in tieferen Schichten, Sohlkohäsion, Ebene des Erddrucks): in web_-Feldern hin und zurück;
  // eine Desktop-Datei ohne diese Felder öffnet mit den Standards
  {
    const wallModel = sanitizeModel({ ...sampleModels().wall, betaAllLayers: false, wall: { ...sampleModels().wall.wall, slidingCohesion: true, pressureOn: 'back' } });
    const pw = erdinatorProject(wallModel);
    const rw = read(writeErdinatorFile(wallModel));
    checks.push(check(pw.web_beta_alle_schichten === false && pw.web_stuetzmauer_kohaesion_gleiten === true && pw.web_stuetzmauer_erddruck_auf === 'back'
      && rw.ok && rw.model.betaAllLayers === false && rw.model.wall.slidingCohesion === true && rw.model.wall.pressureOn === 'back',
    'Stützmauer: β-Haken, Sohlkohäsion und „Erddruck auf“ in web_-Feldern hin und zurück'));
    const plain = read(desktopFileText());
    checks.push(check(plain.ok && plain.model.betaAllLayers === true && plain.model.wall.slidingCohesion === false && plain.model.wall.pressureOn === 'heel',
      'Desktop-Datei ohne web_-Felder: β in allen Schichten, ohne Sohlkohäsion, Ebene durch das Fersenende'));
    const odd = read(desktopFileText({ web_stuetzmauer_erddruck_auf: 'mitte' }));
    checks.push(check(odd.ok && odd.model.wall.pressureOn === 'heel' && odd.warnings.some((w) => w.code === 'spFileWebFieldIgnored' && w.params.name === 'web_stuetzmauer_erddruck_auf'),
      'Unbekannter Wert für „Erddruck auf“: Standard mit Hinweis'));
  }
  return { title: 'Desktop-Datei .erdinator: schreiben und lesen', checks };
}

function fileRejectGroup() {
  const checks = [];
  const rejects = (text, code, name) => {
    const r = remember(parseErdinatorFile(text));
    return !r.ok && r.model === null && r.error.code === code && (name === undefined || r.error.params.name === name);
  };
  const cases = [
    ['keine Projektdatei', 'Hallo', 'spFileNotProject'],
    ['leere Datei', '', 'spFileTooLarge'],
    ['grösser als 2 MiB', `{${' '.repeat(2097152)}}`, 'spFileTooLarge'],
    ['falsche Kopfzeile', 'ERDINATOR-PROJEKT\nFormat-Version: 2\nPayload: JSON\n\n{}', 'spFileNotProject'],
    ['kaputtes JSON', 'ERDINATOR-PROJEKT\nFormat-Version: 1\nPayload: JSON\n\n{"format": ', 'spFileJson'],
    ['falsches format', desktopFileText({ format: 'Anderes' }), 'spFileNotProject'],
    ['Version 2', desktopFileText({ version: 2 }), 'spFileVersion'],
    ['Feldname zu lang', desktopFileText({ ['x'.repeat(97)]: 1 }), 'spFileStructure'],
    ['wandhoehe fehlt', desktopFileText({}, ['wandhoehe']), 'spFileMissingField', 'wandhoehe'],
    ['wandhoehe leer', desktopFileText({ wandhoehe: '' }), 'spFileEmptyField', 'wandhoehe'],
    ['wandhoehe kein Zahl', desktopFileText({ wandhoehe: 'abc' }), 'spFileBadNumber', 'wandhoehe'],
    ['wandhoehe 0', desktopFileText({ wandhoehe: '0' }), 'spFileRange', 'wandhoehe'],
    ['auflast negativ', desktopFileText({ auflast: '-1' }), 'spFileRange', 'auflast'],
    ['Winkel 90°', desktopFileText({ wandneigung: '90' }), 'spFileRange', 'wandneigung'],
    ['schicht_count 0', desktopFileText({ schicht_count: 0 }), 'spFileLayerCount'],
    ['schicht_count 501', desktopFileText({ schicht_count: 501 }), 'spFileLayerCount'],
    ['Wandreibung beliebig', desktopFileText({ wandreibung: 'beliebig' }), 'spFileBadValue', 'wandreibung'],
    ['Grundbruch-Index 2', desktopFileText({ grundbruchbeiwert_index: 2 }), 'spFileBadValue', 'grundbruchbeiwert_index'],
    ['Wahrheitswert als Text', desktopFileText({ spundwand: 'true' }), 'spFileBadValue', 'spundwand'],
    ['zwei Rechenmodi', desktopFileText({ ruhedruck: true, spundwand: true }), 'spFileModeConflict'],
    ['Stützmauer ohne Geometrie', desktopFileText({ stuetzmauer: true }), 'spFileWallGeometry'],
    ['φ = 0', desktopFileText({ schicht_0_phi: '0' }), 'spFileRange', 'schicht_0_phi'],
    ['φ = 90', desktopFileText({ schicht_0_phi: '90' }), 'spFileRange', 'schicht_0_phi'],
    ['γ = 9', desktopFileText({ schicht_1_gamma: '9' }), 'spFileRange', 'schicht_1_gamma'],
    ['c = 201', desktopFileText({ schicht_2_c: '201' }), 'spFileRange', 'schicht_2_c'],
    ['Schichthöhe fehlt', desktopFileText({}, ['schicht_2_h']), 'spFileMissingField', 'schicht_2_h'],
    ['Seite unbekannt', desktopFileText({ schicht_0_seite: 'links' }), 'spFileBadValue', 'schicht_0_seite'],
    ['ohne Seite und ohne passiv', desktopFileText({}, ['schicht_1_passiv']), 'spFileMissingField', 'schicht_1_passiv'],
    ['Farbe 256', desktopFileText({ schicht_0_r: 256 }), 'spFileBadValue', 'schicht_0_r'],
    ['Text mit Zeilenumbruch', desktopFileText({ auflast_kategorie: 'Q\n1' }), 'spFileBadValue', 'auflast_kategorie'],
  ];
  for (const [label, text, code, name] of cases) checks.push(check(rejects(text, code, name), `Abgelehnt wie Desktop: ${label} → ${code}`));
  const ok = (text) => parseErdinatorFile(text).ok;
  checks.push(check(ok(desktopFileText({ schicht_0_phi: '89.9', schicht_2_c: '', grundbruchbeiwert_index: -1 })), 'Grenzen: φ 89.9, c leer, Index −1 zulässig'));
  checks.push(check(ok(desktopFileText()) && ok(desktopFileText({ stuetzmauer: false })), 'Stützmauer-Geometrie 0 im Erddruck-Projekt zulässig (Desktop-Roundtrip)'));
  checks.push(check(ok(desktopFileText({ stuetzmauer: true, stuetzwand_b_wand: 50, stuetzwand_b_wand_oben: 30, stuetzwand_h_wand: 300, stuetzwand_h_fundament_mitte: 60 })), 'Stützmauer mit gültiger Geometrie'));
  checks.push(check(ok(desktopFileText({}, ['schicht_0_me', 'schicht_2_me'])), 'M_E darf fehlen (alte Dateien)'));
  checks.push(check(isErdinatorFile(desktopFileText()) && isErdinatorFile('{"format":"ErdinatorProject"}') && !isErdinatorFile('{"v":1}') && !isErdinatorFile(null), 'isErdinatorFile erkennt Desktop-Dateien'));
  checks.push(check(parseDesktopNumber("1'234,5") === 1234.5 && parseDesktopNumber(' ') === null && Number.isNaN(parseDesktopNumber('0x10')) && Number.isNaN(parseDesktopNumber('1,2,3')), 'Zahlen wie ZahlEingabe.ParseDouble'));
  checks.push(check(desktopNumberText(1e-7) === '0.0000001' && desktopNumberText(0.1 + 0.2) === '0.3' && desktopNumberText(null) === '' && desktopNumberText(-0) === '0' && desktopNumberText(-2.5) === '-2.5', 'Zahlen für die Desktop-App ohne Exponent'));

  // Hinweise beim Speichern
  const empty = emptyModel();
  let w = erdinatorExportWarnings(empty);
  checks.push(check(w.some((x) => x.code === 'spExportRejected' && x.params.reason === 'spFileLayerCount'), 'Speichern ohne Schicht: Desktop würde ablehnen'));
  const steep = defaultModel();
  steep.layers[0].gamma = 35;
  w = erdinatorExportWarnings(steep);
  checks.push(check(w.some((x) => x.code === 'spExportRejected' && x.params.reason === 'spFileRange' && x.params.name === 'schicht_0_gamma'), 'γ = 35: Desktop würde ablehnen (Feld genannt)'));
  w = erdinatorExportWarnings(defaultModel());
  checks.push(check(w.length === 0, `Startbeispiel: keine Hinweise (${JSON.stringify(w)})`));
  const { sheet } = sampleModels();
  sheet.beta = 5;
  w = erdinatorExportWarnings(sheet);
  const ignores = w.find((x) => x.code === 'spExportDesktopIgnores');
  checks.push(check(ignores && ignores.params.names.join() === 'coef,sigma,Fmin,minPressure,ratioRequired' && w.some((x) => x.code === 'spFileDesktopDefaults' && x.params.names.join() === 'beta'), 'Spundwand: Angaben nur des Webs und abweichende Vorgaben werden genannt'));
  for (const item of w) seenCodes.add(item.code);
  return { title: 'Desktop-Datei .erdinator: Prüfungen wie Desktop', checks };
}

function messageGroup() {
  const checks = [];
  const realistic = {
    spValueInvalid: { name: 'gammaG' }, spLayerInvalid: { side: 'passive', layer: 2 }, spAnglesNotZero: { names: ['alpha', 'betaP'] },
    spSigmaInvalid: { steel: 'S355', value: 0 }, spProfileGap: { depth: 7.4, covered: 5 }, spCohesion: { side: 'active', layer: 1, c: 5 },
    spLayered: { side: 'active', layer: 2, phi: 32.5, gamma: 20, phiRef: 30, gammaRef: 20 },
    spCoefMissing: { anchored: true, case: 3, phi: 30, names: ['alpha', 'beta', 'delta'], missing: ['delta'] },
    spCoefNeed: { anchored: false, case: 1, phi: 27.5, names: ['alpha', 'beta'] }, spCoefInvalid: { name: 'delta' },
    spCoefStale: { expected: 'verankert|Fall 3|phi 30', given: 'unverankert|Fall 1|phi 30' }, spCoefUnconfirmed: { expected: 'unverankert|Fall 2|phi 32.5' },
    spTargetInvalid: { depth: 7.488, reason: 'spLayered', layer: 2, side: 'active' }, spCaseChangesAtTgov: { case: 1, caseNew: 2, depth: 3.888 },
    spTBelowGov: { T: 1, Tgov: 3.888 }, spDepthCaseChanged: { case: 1, caseNew: 2, T: 3.89 },
    spHydInsufficient: { F: 1.375, Fmin: 1.78, T: 2.5, treq: 3.2364 }, spHydFminInvalid: { value: null },
    spFileMissingField: { name: 'wandhoehe' }, spFileLayersTruncated: { count: 32, max: 30 }, spFileBaseInclinationIgnored: { value: -3 }, spFileWallSoleTaken: { value: 5 }, spFileBaseInclinationRange: { value: -3, min: 0, max: 20 },
    spFileDesktopDefaults: { names: ['beta', 'delta'] }, spExportRejected: { reason: 'spFileRange', name: 'schicht_0_gamma' },
    spExportDesktopIgnores: { names: ['coef', 'sigma'] },
    spCaseNearBoundary: { gws: 2.86, boundary: 'H/2', depth: 2.9, case: 4, caseOther: 3 }, spQNotStandard: { q: 0, Hfict: 3.7, field: 'q' },
    spCoefImplausible: { name: 'alpha', value: 2.4, lo: 1.83, hi: 2.06, phiLo: 30, phiHi: 32.5, between: true, perMille: false },
    spCantileverHigh: { H: 6.5, max: 5 }, spGammaOutside: { gamma: 17, min: 19, max: 21 },
  };
  const texts = {};
  for (const [code, fn] of Object.entries(MESSAGES)) {
    const params = realistic[code] || {};
    setLanguage('de', { store: false });
    const de = fn(params);
    const deEmpty = fn({});
    setLanguage('en', { store: false });
    const en = fn(params);
    const enEmpty = fn({});
    setLanguage('de', { store: false });
    texts[code] = { de, en };
    const good = [de, en, deEmpty, enEmpty].every((t) => typeof t === 'string' && t.length > 0 && !/undefined|NaN|null|\[object/.test(t));
    checks.push(check(good && de !== en && code.startsWith('sp'), `Meldung ${code}: DE/EN, auch ohne Parameter`));
  }
  const missing = [...seenCodes].filter((code) => !MESSAGES[code]);
  checks.push(check(missing.length === 0, `Jeder Code aus den Tests hat einen Text${missing.length ? ` (fehlt: ${missing.join(', ')})` : ''}`));
  checks.push(check(texts.spCoefStale.de.includes('einfach verankert, Fall 3, φ = 30°') && texts.spCoefStale.en.includes('single-anchored, case 3, φ = 30°') && texts.spCoefStale.de.includes('unverankert, Fall 1'), 'Situation im Klartext (DE/EN)'));
  // nur die fehlenden Beiwerte, und was ohne sie fehlt
  const allMissing = MESSAGES.spCoefMissing({ anchored: true, case: 3, phi: 30, names: ['alpha', 'beta', 'delta'], missing: ['alpha', 'beta', 'delta'] });
  const betaMissing = MESSAGES.spCoefMissing({ anchored: false, case: 1, phi: 31, names: ['alpha', 'beta'], missing: ['beta'] });
  checks.push(check(allMissing.includes('die Beiwerte α, β und δ') && allMissing.includes('nur der hydraulische Grundbruch')
    && texts.spCoefMissing.de.includes('den Beiwert δ selbst eingeben') && texts.spCoefMissing.de.includes('fehlt die Ankerkraft') && !texts.spCoefMissing.de.includes('α')
    && texts.spCoefMissing.en.includes('the coefficient δ yourself') && betaMissing.includes('den Beiwert β') && betaMissing.includes('fehlen Moment und Profil'),
  `Fehlende Beiwerte als Liste, nur die fehlenden (${texts.spCoefMissing.de})`));
  checks.push(check(texts.spExportRejected.de.includes('schicht_0_gamma') && texts.spExportRejected.de.includes('ausserhalb'), 'Ablehnung beim Speichern nennt Feld und Grund'));
  checks.push(check(MESSAGES.spFileBaseInclinationIgnored({ value: -3 }).includes('−3'), 'Minus als „−“'));
  checks.push(check(MESSAGES.spHydInsufficient({ F: 1, Fmin: 1.78, T: 1, treq: Infinity }).includes('∞'), 'Unendlich als ∞'));
  checks.push(check(message({ code: 'spCase2' }).startsWith('Fall 2'), 'Meldung über messages.js erreichbar'));
  return { title: 'Meldungen Spundwand und Datei (DE/EN)', checks };
}

// Beiwerte aus der Tabelle Kap. 8: genaue Zeilen φ, Spalte Grundwasserfall, keine Interpolation; eingegebene Werte
// gelten nur, wenn φ keine Tabellenzeile ist
function tableGroup() {
  const checks = [];
  let all = true;
  KAP8.phi.forEach((phi, i) => {
    for (let k = 1; k <= 4; k++) {
      const free = tableCoefficients({ anchored: false, case: k, phi });
      const anch = tableCoefficients({ anchored: true, case: k, phi });
      all = all && free.found && free.row === i && free.alpha === KAP8.cantilever.alpha[i][k - 1] && free.beta === KAP8.cantilever.beta[i][k - 1] && free.delta === null
        && anch.found && anch.alpha === KAP8.anchored.alpha[i][k - 1] && anch.beta === KAP8.anchored.beta[i][k - 1]
        && anch.deltaPerMille === KAP8.deltaPerMille[i][k - 1] && near(anch.delta, KAP8.deltaPerMille[i][k - 1] / 1000, 1e-12);
    }
  });
  checks.push(check(all && KAP8.phi.length === 7 && KAP8.phi[0] === 25 && KAP8.phi[6] === 40, 'Jede Zeile φ und jeder Fall: α, β (verankert auch δ in ‰ → /1000) aus der richtigen Tabelle'));
  checks.push(check(!tableCoefficients({ anchored: false, case: 3, phi: 31 }).found && !tableCoefficients({ anchored: false, case: 0, phi: 30 }).found
    && !tableCoefficients({ anchored: true, case: 2, phi: null }).found && !tableCoefficients({ case: 1, phi: 42.5 }).found && tableCoefficients({ case: 1, phi: 30 + 1e-9 }).found,
  'Keine Interpolation: φ zwischen den Zeilen, ausserhalb, ohne Fall oder ohne φ → nicht gefunden'));
  const i30 = KAP8.phi.indexOf(30);
  const a = KAP8.cantilever.alpha[i30][0];
  const b = KAP8.cantilever.beta[i30][0];
  let r = run(sheetModel({}, {}, [layer(0, 'active', 20, 20, 30)]));
  checks.push(check(r.coef.source === 'table' && r.coef.ready && r.coef.alpha === a && r.coef.beta === b && near(r.L, a * 3.6, 1e-9) && near(r.M, b * 20 * 3.6 ** 3 / 6, 1e-9)
    && !hasCode(r.warnings, 'spCoefMissing') && !hasCode(r.warnings, 'spCoefNotInTable') && !hasCode(r.warnings, 'spCoefUnconfirmed'),
  'φ = 30°, Fall 1: Beiwerte ohne Eingabe aus der Tabelle, L = α·H′, M = β·γ·H′³/6'));
  r = run(withCoef(sheetModel({}, {}, [layer(0, 'active', 20, 20, 30)]), 9.9, 9.9));
  checks.push(check(r.coef.source === 'table' && r.coef.alpha === a && r.coef.beta === b && !r.coef.stale, 'Eingegebene Beiwerte gelten nicht, wenn die Tabelle die Situation kennt'));
  const i325 = KAP8.phi.indexOf(32.5);
  r = run(sheetModel({ gws: 1 }, { anchored: true }, [layer(0, 'active', 20, 20, 32.5)]));
  checks.push(check(r.coef.source === 'table' && r.case === 4 && r.coef.alpha === KAP8.anchored.alpha[i325][3] && r.coef.delta === KAP8.deltaPerMille[i325][3] / 1000
    && r.coef.deltaPerMille && r.coef.deltaInput === KAP8.deltaPerMille[i325][3] && near(r.A, r.coef.delta * 20 * r.Hfict ** 2, 1e-9),
  'Verankert, Fall 4: δ aus der Tabelle der Abstützkraft-Beiwerte (‰ → /1000), A = δ·γ·H′²'));
  r = run(sheetModel({}, {}, [layer(0, 'active', 20, 20, 31)]));
  const off = (r.warnings || []).find((w) => w.code === 'spCoefNotInTable');
  checks.push(check(r.coef.source === 'input' && off && off.params.phi === 31 && off.params.rows.join() === KAP8.phi.join() && hasCode(r.warnings, 'spCoefMissing') && !Number.isFinite(r.L),
    'φ = 31° (keine Tabellenzeile): Hinweis spCoefNotInTable, Beiwerte selbst eingeben'));
  r = run(sheetModel({}, {}, [layer(0, 'active', 20, 20, 30, 5)]));
  checks.push(check(r.coef.source === 'input' && !hasCode(r.warnings, 'spCoefNotInTable'), 'Boden nicht nach Kap. 8 (Kohäsion): keine Tabelle, kein Tabellenhinweis'));
  // Fallwechsel bei der massgebenden Einbindetiefe: Mit der Tabelle rechnet die App den neuen Fall gleich weiter; Hinweis
  // und Knopf nennen dieselbe Tiefe, die Übernahme kommt dort an (H 4, GWS 6, φ 30: Fall 1 → Fall 2)
  const aF1 = KAP8.cantilever.alpha[i30][0];
  const aF2 = KAP8.cantilever.alpha[i30][1];
  const caseModel = (T) => sheetModel({ H: 4, T, gws: 6 }, {}, [layer(0, 'active', 20, 20, 30)]);
  r = run(caseModel(1));
  const change = (r.warnings || []).find((w) => w.code === 'spCaseChangesAtTgov');
  checks.push(check(r.case === 1 && near(r.Tgov, aF1 * 4 - 4, 1e-9) && r.caseAtTgov === 2 && near(r.Tadopt, aF2 * 4 - 4, 1e-9)
    && change && change.params.table === true && near(change.params.adopt, r.Tadopt, 1e-12),
  `Tabelle, Fallwechsel 1 → 2: T_gov ${f(r.Tgov, 2)} m, übernommen wird ${f(r.Tadopt, 2)} m (Fall 2)`));
  checks.push(check(change && /Fall 2 aus der Tabelle Kap\. 8 ergibt sich T = 6\.00 m/.test(message(change)) && !/eingeben/.test(message(change)),
    `Hinweis nennt die Tiefe für Fall 2 und verlangt keine Eingabe (${change ? message(change) : '–'})`));
  const sol = solveSheetPileDepth(caseModel(1));
  checks.push(check(sol.ok && sol.reason === 'converged' && sol.changed && near(sol.T, r.Tadopt, 1e-9) && sol.result && sol.result.case === 2
    && !hasCode(sol.result.warnings, 'spCaseChangesAtTgov') && !hasCode(sol.result.warnings, 'spTBelowGov'),
  `Übernahme mit der Tabelle läuft über den Fallwechsel bis ${f(sol.T, 2)} m`));
  r = run(caseModel(6));
  checks.push(check(r.case === 2 && near(r.Tgov, 6, 1e-9) && r.caseAtTgov === 2 && r.Tadopt === null, 'Mit T = 6 m: Fall 2, kein Fallwechsel, nichts mehr zu übernehmen'));
  // Eingegebene Beiwerte, die bei Tabellenwerten gar nicht sichtbar sind, sperren die Rechnung nicht
  const hidden = sheetModel({}, { coefAlpha: 0 }, [layer(0, 'active', 20, 20, 30)]);
  checks.push(check(inputIssues(hidden).some((i) => i.field === 'sheetPile.coefAlpha') && !inputIssues(hidden, { coefFromTable: true }).some((i) => i.field.startsWith('sheetPile.coef')),
    'Ungültiges α in der Eingabe: nur ein Fehler, wenn die Tabelle die Situation nicht kennt'));
  return { title: 'Spundwand: Beiwerte aus der Tabelle Kap. 8', checks };
}

// Hinweise zum Anwendungsbereich und zu eingegebenen Beiwerten (07.12.2026, Prüfung der Spundwand): nur Hinweise, die
// Rechnung läuft weiter. Werte frei gewählt.
function hintGroup() {
  const checks = [];
  const i30 = KAP8.phi.indexOf(30);
  const i325 = KAP8.phi.indexOf(32.5);
  // Fallgrenze bei T = 0: GWS 1 cm unter der Sohle = unter dem Fuss → Fall 1 mit Hinweis (Grenze H + T, sonst Fall 2)
  const t0 = sheetPileCaseNear(6, 0, 6.01);
  checks.push(check(sheetPileCase(6, 0, 6.01) === 1 && t0 && t0.boundary === 'H+T' && t0.case === 1 && t0.caseOther === 2, `T = 0, GWS 1 cm unter der Sohle: Hinweis Fall 1, sonst 2 (${JSON.stringify(t0)})`));
  const t0b = sheetPileCaseNear(6, 0, 5.95);
  checks.push(check(t0b && t0b.boundary === 'H' && t0b.case === 3 && t0b.caseOther === 2, 'T = 0, GWS 5 cm über der Sohle: Grenze H, Fall 3, sonst 2'));
  // Geschichteter Boden: kein Aufruf, Beiwerte einzugeben (sie würden nie verwendet), kein „φ = –°“
  let r = run(sheetModel({ H: 5, T: 3, gws: 4 }, {}, [layer(0, 'active', 4, 20, 30), layer(1, 'active', 10, 20, 32.5)]));
  checks.push(check(hasCode(r.errors, 'spLayered') && !hasCode(r.warnings, 'spCoefMissing') && !hasCode(r.warnings, 'spCoefNotInTable')
    && !(r.warnings || []).some((w) => /φ = –/.test(message(w))), 'Geschichteter Boden: kein Hinweis „Beiwerte selbst eingeben“'));
  // Plausibilität eingegebener Beiwerte (φ 31 zwischen 30 und 32.5)
  const sit = { anchored: false, case: 1, phi: 31, need: ['alpha', 'beta'] };
  const aLo = Math.min(KAP8.cantilever.alpha[i30][0], KAP8.cantilever.alpha[i325][0]);
  const aHi = Math.max(KAP8.cantilever.alpha[i30][0], KAP8.cantilever.alpha[i325][0]);
  const bMid = (KAP8.cantilever.beta[i30][0] + KAP8.cantilever.beta[i325][0]) / 2;
  checks.push(check(coefPlausibility(sit, { alpha: (aLo + aHi) / 2, beta: bMid }).length === 0, 'Werte zwischen den Nachbarzeilen: kein Hinweis'));
  const far = coefPlausibility(sit, { alpha: aHi * 1.5, beta: bMid });
  checks.push(check(far.length === 1 && far[0].name === 'alpha' && far[0].between && far[0].phiLo === 30 && far[0].phiHi === 32.5 && near(far[0].lo, aLo, 1e-12) && near(far[0].hi, aHi, 1e-12),
    'α ausserhalb der Nachbarzeilen 30° / 32.5°: Hinweis mit beiden Tabellenwerten'));
  r = run(withCoef(sheetModel({ T: 1 }), aHi * 1.5, bMid));
  const imp = (r.warnings || []).find((w) => w.code === 'spCoefImplausible');
  checks.push(check(imp && Number.isFinite(r.L) && /liegt nicht zwischen den Tabellenwerten für φ = 30° und φ = 32\.5°/.test(message(imp)), `Rechnung meldet den auffälligen Wert und rechnet weiter (${imp ? message(imp) : '–'})`));
  const bMidA = (KAP8.anchored.beta[i30][0] + KAP8.anchored.beta[i325][0]) / 2;
  const small = coefPlausibility({ anchored: true, case: 1, phi: 31, need: ['alpha', 'beta', 'delta'] }, { alpha: 0.8, beta: bMidA, delta: 0.0015 });
  checks.push(check(small.map((x) => x.name).join() === 'alpha,delta' && /α < 1/.test(MESSAGES.spCoefImplausible(small[0])) && /δ = 1.5 ‰/.test(MESSAGES.spCoefImplausible(small[1])),
    'α < 1 (Wand kürzer als die Baugrube) und δ = 1.5 ‰ werden gemeldet'));
  const outside = coefPlausibility({ anchored: false, case: 2, phi: 42, need: ['alpha', 'beta'] }, { alpha: 1.5, beta: 0.3 });
  checks.push(check(outside.every((x) => !x.between) && outside.length <= 2, 'φ ausserhalb der Tabelle: Prüfung gegen die ganze Spalte'));
  // φ ausserhalb der Tabelle: eigener Text statt „zwischen den Zeilen“
  const out42 = MESSAGES.spCoefNotInTable({ phi: 42, rows: KAP8.phi });
  const in31 = MESSAGES.spCoefNotInTable({ phi: 31, rows: KAP8.phi });
  checks.push(check(/ausserhalb der Tabelle Kap\. 8 \(φ = 25 bis 40°\)/.test(out42) && /dichten/.test(out42) && /keine Zeile/.test(in31), `φ 42°: ausserhalb der Tabelle (${out42})`));
  // unverankert höher als etwa 5 m: Hinweis; verankert oder niedriger nicht
  r = run(sheetModel({ H: 6, T: 3 }, {}, [layer(0, 'active', 20, 20, 30)]));
  checks.push(check(hasCode(r.warnings, 'spCantileverHigh') && Number.isFinite(r.L) && CANTILEVER_MAX_H === 5, 'Unverankert H = 6 m: Hinweis Verankerung prüfen, Rechnung läuft'));
  checks.push(check(!hasCode(run(sheetModel({ H: 5, T: 3 }, {}, [layer(0, 'active', 20, 20, 30)])).warnings, 'spCantileverHigh')
    && !hasCode(run(sheetModel({ H: 6, T: 3 }, { anchored: true }, [layer(0, 'active', 20, 20, 30)])).warnings, 'spCantileverHigh'), 'H = 5 m oder verankert: kein Hinweis'));
  // γ ausserhalb 19 … 21
  r = run(sheetModel({}, {}, [layer(0, 'active', 20, 17, 30)]));
  const g = (r.warnings || []).find((w) => w.code === 'spGammaOutside');
  checks.push(check(g && g.params.gamma === 17 && /19 bis 21 kN\/m³/.test(message(g)) && !hasCode(run(sheetModel({}, {}, [layer(0, 'active', 20, 21, 30)])).warnings, 'spGammaOutside'),
    'γ = 17: Hinweis Tabelle für γ 19 bis 21; γ = 21 ohne Hinweis'));
  // q < 10: H′ < H, Länge und Moment kleiner
  r = run(sheetModel({ q: 5 }, {}, [layer(0, 'active', 20, 20, 30)]));
  const qItem = (r.warnings || []).find((w) => w.code === 'spQNotStandard');
  checks.push(check(qItem && r.Hfict < 3.6 && /kleiner als H/.test(message(qItem)) && !/kleiner als H/.test(message((run(sheetModel({ q: 20 }, {}, [layer(0, 'active', 20, 20, 30)])).warnings || []).find((w) => w.code === 'spQNotStandard'))),
    'q = 5: Hinweis nennt H′ < H; q = 20 nicht'));
  return { title: 'Spundwand: Hinweise zum Anwendungsbereich und zu eingegebenen Beiwerten', checks };
}

export function testGroups() {
  const groups = [caseGroup(), cantileverGroup(), anchoredGroup(), hydraulicGroup(), soilGroup(), coefGroup(), tableGroup(), hintGroup(), profileGroup(), solveGroup(), fileGroup(), fileRejectGroup()];
  groups.push(messageGroup());
  return groups;
}
