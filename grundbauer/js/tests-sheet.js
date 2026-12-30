// Tests für die Spundwand Kap. 8 (sheet-pile.js), die Profile (profiles.js) und die Meldungen des Bereichs „sheet“
// (messages-sheet.js).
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
import { emptyModel, sanitizeModel, defaultModel, inputIssues } from './model.js';
import { MESSAGES } from './messages-sheet.js';
import { message } from './messages.js';
import { setLanguage } from './i18n.js';
import { betweenText } from './verdict.js';
import { sheetSolution } from './solution-sheet.js';
import { finalTex } from './solution-base.js';
import { computeEarthPressure } from './earth-pressure.js';
import { sheetHtml, statusOf, sheetDepthOffer, sheetCaseChange, sheetSuggestItems, suggestBarHtml } from './app.js';
import { drawFigure } from './figure.js';
import { fixed } from '../shared/format.js';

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
  checks.push(check(r.Hfict === 0 && r.L === 0 && r.Treq === null && r.errors.some((e) => e.code === 'spWallTooShort'), "H' nie negativ (H = 0.3 m, q = 0 → 0); L_erf = 0 ist keine Bemessung"));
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

// Einbindetiefe T_erf = L − min(H, H′) (Entscheid des Nutzers, Prüfrunde 26-12, Frage 10). Eigene Zahlen: H = 3.6 m,
// γ = 20, φ = 31 (zwischen den Tabellenzeilen, Beiwerte eingegeben), α = 2.08, β = 0.72, γ_G = 1
function embedmentGroup() {
  const checks = [];
  const one = { gammaG: 1 };
  // q = 0: H′ = 3.1 < H, abgezogen wird H′: T_erf = 2.08·3.1 − 3.1 = 3.348 m (mit L − H wären es 2.848 m)
  let r = run(withCoef(sheetModel({ q: 0 }, one), 2.08, 0.72));
  checks.push(check(r.ok && near(r.Hmin, 3.1, 1e-12) && near(r.L, 6.448) && near(r.Treq, 3.348) && near(r.Tgov, 3.348) && r.TgovBy === 'sheetPile'
    && near(r.length, 3.6 + 3.348) && near(r.reserve, 4 - 3.348) && near(r.Tdelta, 4 - 3.348) && !hasCode(r.warnings, 'spTBelowGov'),
  `q = 0: T_erf = L − H′ = 6.448 − 3.1 = 3.348 m, L_Profil = H + T = 6.948 m, Reserve T − T_erf (${f(r.Treq)}, ${f(r.length)}, ${f(r.reserve)})`));
  // q = 5: H′ = 3.35, T_erf um 0.5 − q/γ = 0.25 m grösser als L − H
  r = run(withCoef(sheetModel({ q: 5 }, one), 2.08, 0.72));
  checks.push(check(near(r.Hfict, 3.35, 1e-12) && near(r.Hmin, 3.35, 1e-12) && near(r.Treq, 2.08 * 3.35 - 3.35, 1e-9) && near(r.Treq - (r.L - 3.6), 0.25, 1e-9),
    `q = 5: T_erf = L − H′ = ${f(r.Treq)} m, 0.25 m mehr als L − H`));
  // q = 10: H′ = H, wie bisher L − H
  r = run(withCoef(sheetModel({}, one), 2.08, 0.72));
  checks.push(check(near(r.Hmin, 3.6, 1e-12) && near(r.Treq, 7.488 - 3.6) && near(r.length, 7.488), 'q = 10: H′ = H, T_erf = L − H wie bisher'));
  // q = 20: H′ = 4.1 > H, abgezogen wird H (sichere Seite, grösser als L − H′)
  r = run(withCoef(sheetModel({ q: 20 }, one), 2.08, 0.72));
  checks.push(check(near(r.Hmin, 3.6, 1e-12) && near(r.L, 2.08 * 4.1, 1e-9) && near(r.Treq, 2.08 * 4.1 - 3.6, 1e-9) && r.Treq > r.L - r.Hfict + 0.4 && near(r.length, 2.08 * 4.1, 1e-9),
    `q = 20: H′ = 4.1 > H, T_erf = L − H = ${f(r.Treq)} m (nicht L − H′)`));
  // γ_G = 1.35, q = 0: T_erf = 1.35·2.08·3.1 − 3.1
  r = run(withCoef(sheetModel({ q: 0 }, { gammaG: 1.35 }), 2.08, 0.72));
  checks.push(check(near(r.Treq, 1.35 * 2.08 * 3.1 - 3.1, 1e-9), `γ_G = 1.35, q = 0: T_erf = γ_G·α·H′ − H′ = ${f(r.Treq)} m`));
  // kleine Höhe ohne Auflast: H = 1 m → H′ = 0.5 m, T_erf = 2.08·0.5 − 0.5 = 0.54 m (mit L − H nur 0.04 m)
  r = run(withCoef(sheetModel({ H: 1, q: 0 }, one), 2.08, 0.72));
  checks.push(check(r.ok && near(r.Treq, 0.54) && near(r.Tgov, 0.54) && near(r.length, 1.54) && !hasCode(r.errors, 'spWallTooShort'), `H = 1 m, q = 0: T_erf = 0.54 m, L_Profil = 1.54 m (${f(r.Treq)}, ${f(r.length)})`));
  // L_erf kürzer als H, aber länger als H′: jetzt eine Bemessung (α = 1.1: L = 3.41 m < H = 3.6 m, T_erf = 0.31 m)
  r = run(withCoef(sheetModel({ q: 0 }, one), 1.1, 0.72));
  checks.push(check(r.ok && r.L < 3.6 && near(r.Treq, 1.1 * 3.1 - 3.1, 1e-9) && !hasCode(r.errors, 'spWallTooShort') && Number.isFinite(r.M) && r.profiles.length === 30,
    `α = 1.1, q = 0: L_erf = ${f(r.L)} m < H, T_erf = L − H′ = ${f(r.Treq)} m, Moment und Profil gerechnet`));
  // γ_G·α ≤ 1 bei q = 0: L ≤ H′, keine Einbindung; die Meldung nennt H′ und die Beiwerte, nicht q = 10
  r = run(withCoef(sheetModel({ q: 0 }, one), 0.9, 0.72));
  let item = r.errors.find((e) => e.code === 'spWallTooShort');
  checks.push(check(item && r.Treq === null && r.Tgov === null && r.M === null && near(item.params.Hmin, 3.1, 1e-12) && !item.params.qLow && item.params.input
    && /L_erf = 2\.79 m ist nicht länger als die fiktive Höhe H′ = 3\.10 m/.test(message(item)) && /T_erf = L_erf − H′/.test(message(item)) && /Beiwerte prüfen/.test(message(item)) && !/q = 10/.test(message(item)),
  `α = 0.9, q = 0: L ≤ H′ → keine Bemessung (${item ? message(item) : '–'})`));
  // H′ = 0 (H = 0.3 m, q = 0): L_erf = 0, Abhilfe q = 10 kN/m²
  r = run(withCoef(sheetModel({ H: 0.3, q: 0 }), 2.08, 0.72));
  item = r.errors.find((e) => e.code === 'spWallTooShort');
  checks.push(check(item && item.params.qLow && item.params.Hmin === 0 && /fiktive Höhe H′ = 0\.00 m/.test(message(item)) && /q = 10 kN\/m², dann H′ = H/.test(message(item)),
    `H′ = 0: keine Bemessung, Abhilfe q = 10 (${item ? message(item) : '–'})`));
  // q = 10 mit eigenem α < 1: Grenze ist wie bisher H
  r = run(withCoef(sheetModel({}, one), 0.9, 0.72));
  item = r.errors.find((e) => e.code === 'spWallTooShort');
  checks.push(check(item && near(item.params.Hmin, 3.6, 1e-12) && /ist nicht länger als die Wandhöhe H = 3\.6 m/.test(message(item)) && !/H′/.test(message(item)), 'q = 10, α = 0.9: Grenze H wie bisher'));
  // Englisch
  setLanguage('en', { store: false });
  const en = message(run(withCoef(sheetModel({ q: 0 }, one), 0.9, 0.72)).errors.find((e) => e.code === 'spWallTooShort'));
  const qEn = message(run(withCoef(sheetModel({ q: 0 }, one), 2.08, 0.72)).warnings.find((w) => w.code === 'spQNotStandard'));
  setLanguage('de', { store: false });
  checks.push(check(/not longer than the fictitious height H′ = 3\.10 m/.test(en) && /T_req = L_req − H′/.test(en) && /T_req = L_req − H′ \(not L_req − H\)/.test(qEn), `englische Meldungen (${en} | ${qEn})`));
  // Hinweis q ≠ 10 nennt die Einbindetiefe nur bei H′ < H
  const qText = (q) => message(run(withCoef(sheetModel({ q }, one), 2.08, 0.72)).warnings.find((w) => w.code === 'spQNotStandard'));
  checks.push(check(/T_erf = L_erf − H′ \(nicht L_erf − H\)/.test(qText(0)) && /T_erf = L_erf − H′/.test(qText(5)) && !/T_erf/.test(qText(20)), 'Hinweis zur Auflast: T_erf = L_erf − H′ bei q < 10, nicht bei q > 10'));
  // Einbindetiefe übernehmen mit q = 0: 3.348 → 3.35 m, danach kein Hinweis mehr
  const s = solveSheetPileDepth(withCoef(sheetModel({ q: 0, T: 1 }, one), 2.08, 0.72));
  checks.push(check(s.ok && s.changed && near(s.T, 3.35, 1e-12) && s.result && near(s.result.length, 3.6 + 3.348) && !hasCode(s.result.warnings, 'spTBelowGov'),
    `Übernehmen mit q = 0: T = ${f(s.T, 2)} m (L − H′ aufgerundet)`));
  // Grundwasserfall bei T_gov: Der Fuss liegt mit L − H′ tiefer (6.948 m statt 6.448 m), GWS 6.8 m → Fall 2
  r = run(withCoef(sheetModel({ q: 0, T: 1, gws: 6.8 }, one), 2.08, 0.72));
  checks.push(check(r.case === 1 && r.caseAtTgov === 2 && near(r.Tgov, 3.348) && hasCode(r.warnings, 'spCaseChangesAtTgov'), `GWS 6.8 m, q = 0: Fuss mit T_gov auf 6.948 m, dort Fall 2 (${r.caseAtTgov})`));
  // hydraulischer Grundbruch: T_gov = max(L − H′, t_hyd) (GWS 3 m: t_hyd = 1.78·10·0.6/10 = 1.068 m < 3.348 m)
  r = run(withCoef(sheetModel({ q: 0, gws: 3 }, one), 2.08, 0.72));
  checks.push(check(r.hydraulic.needed && r.hydraulic.treq < r.Treq && near(r.Tgov, r.Treq, 1e-12) && r.TgovBy === 'sheetPile' && r.case === 3,
    `GWS 3 m, q = 0: Kap. 8 massgebend mit T_erf = L − H′ (${f(r.Tgov)} m)`));
  // Tabelle Kap. 8 (φ = 30, Fall 1), q = 0: T_erf = (α − 1)·H′ mit α aus dem Modul
  const aTab = KAP8.cantilever.alpha[KAP8.phi.indexOf(30)][0];
  r = run(sheetModel({ q: 0 }, {}, [layer(0, 'active', 20, 20, 30)]));
  checks.push(check(r.coef.source === 'table' && near(r.Treq, (aTab - 1) * 3.1, 1e-9), `Tabelle, q = 0: T_erf = (α − 1)·H′ = ${f(r.Treq)} m`));
  // fiktive Wand niedriger als 0.5 m (A32R1): H = 0.6 m, q = 0 → H′ = 0.1 m, keine Bemessung statt M = 0.00; H = 1.2 m bemisst
  r = run(withCoef(sheetModel({ H: 0.6, q: 0 }, one), 2.08, 0.72));
  item = r.errors.find((e) => e.code === 'spWallTooShort');
  checks.push(check(item && item.params.small && item.params.qLow && r.M === null && r.Treq === null && /fiktive Wand von nur H′ = 0\.1 m, niedriger als 0\.5 m/.test(message(item)) && /zieht die Umrechnung 0\.5 m − q\/γ von der Wandhöhe ab/.test(message(item)) && /Das Moment ginge gegen null/.test(message(item)) && !/Ankerkraft/.test(message(item)) && /q = 10 kN\/m², dann H′ = H/.test(message(item)),
    `H = 0.6 m, q = 0: H′ = 0.1 m < 0.5 m – keine Bemessung (${item ? message(item) : '–'})`));
  // sehr kleines H′ (A36R): sichtbar über 0, auch auf Englisch; ohne Zehnerpotenz
  for (const [H, want] of [[0.5004, '0.0004'], [0.50003, '0.00003'], [0.5000004, '0.0000004']]) {
    item = run(withCoef(sheetModel({ H, q: 0 }, one), 2.08, 0.72)).errors.find((e) => e.code === 'spWallTooShort');
    const de = item ? message(item) : '–';
    setLanguage('en', { store: false });
    const enText = item ? message(item) : '–';
    setLanguage('de', { store: false });
    checks.push(check(de.includes(`nur H′ = ${want} m, niedriger`) && enText.includes(`only H′ = ${want} m, lower`), `H = ${H} m, q = 0: Meldung mit H′ = ${want} m, nicht 0 m`));
  }
  checks.push(check(betweenText(0.1, 0.5, 2) === '0.10' && betweenText(0.4996, 0.5, 2) === '0.4996' && betweenText(0.49996, 0.5, 2) === '0.4999' && betweenText(0.004, 0.5, 2) === '0.004'
    && betweenText(0.00003, 0.5, 2) === '0.00003' && betweenText(0, 0.5, 2) === '0.00' && betweenText(0.7, 0.5, 2) === '0.70', 'betweenText: sichtbar zwischen 0 und der Grenze, sonst wie fixed'));
  r = run(withCoef(sheetModel({ H: 1.2, q: 0 }, one), 2.08, 0.72));
  checks.push(check(!r.errors.some((e) => e.code === 'spWallTooShort') && near(r.Hfict, 0.7) && r.M > 0 && near(r.Treq, 2.08 * 0.7 - 0.7),
    `H = 1.2 m, q = 0: H′ = 0.7 m – Bemessung, T_erf = L − H′ (${f(r.Treq)} m)`));
  return { title: 'Spundwand: Einbindetiefe T = L − min(H, H′) (Prüfrunde 26-12)', checks };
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
  // Schichtgrenze zwischen Sohle und Wandfuss (30.12.2026): Gewicht bis zur Grenze gegen den vollen Wasserdruck
  const layerNote = (o, list) => hyd(sheetModel({ H: 6, T: 9, ...o }, {}, list)).warnings.find((w) => w.code === 'spHydLayer');
  const cap = (h2, gamma = 20, soil = undefined) => [{ ...layer(0, 'active', 6 + h2, gamma, 25), soil }, layer(1, 'active', 30, 21, 35)];
  let note = layerNote({ gws: 1 }, cap(2));
  checks.push(check(note && near(note.params.z, 8) && near(note.params.G, 40) && near(note.params.u, 70), 'Schichtgrenze 2 m unter der Sohle, GWS 1 m: Hinweis mit 2 · 20 = 40 gegen 10 · 7 = 70 kN/m²'));
  checks.push(check(hyd(sheetModel({ H: 6, T: 9, gws: 1 }, {}, cap(2))).ok === true, 'Der Hinweis zur Schichtgrenze ändert F und den Nachweis nicht'));
  checks.push(check(layerNote({ gws: 4 }, cap(1.99)) && !layerNote({ gws: 4 }, cap(2)) && !layerNote({ gws: 4 }, cap(3)), 'Grenze des Hinweises: 2 · 20 = 40 = 10 · 4 im Gleichgewicht kein Hinweis, 1 cm dünner schon'));
  checks.push(check(!layerNote({ gws: 6.5 }, cap(2)) && !layerNote({ gws: null }, cap(2)) && !layerNote({ gws: 1, T: 1.9 }, cap(2)) && !layerNote({ gws: 1 }, [layer(0, 'active', 60, 20, 25)]), 'Kein Hinweis ohne Wasser über der Sohle, mit der Grenze unter dem Wandfuss oder ohne Schichtgrenze'));
  checks.push(check(!layerNote({ gws: 1 }, cap(2, 20, 'GW')) && !layerNote({ gws: 1 }, cap(2, 20, 'GP')) && layerNote({ gws: 1 }, cap(2, 20, 'ML')) && layerNote({ gws: 1 }, cap(2, 20, 'GM')), 'Sauberer Kies (GW, GP) über der Grenze staut nicht: kein Hinweis; Silt und siltiger Kies schon'));
  const over = (a, b) => layerNote({ gws: 1 }, [{ ...layer(0, 'active', 8, 19.5, 36), soil: a }, { ...layer(1, 'active', 30, 20, 26), soil: b }]);
  checks.push(check(!over('SP', 'CL') && !over('SW', 'ML') && over('SP', undefined) && over('SP', 'GW') && over('CL', 'SP'), 'Sauberer Sand über Ton oder Silt staut nicht; ohne Klasse, über Kies oder umgekehrt bleibt der Hinweis'));
  const twin = [layer(0, 'active', 8, 19.5, 36), layer(1, 'active', 40, 19.5, 36)];
  checks.push(check(!layerNote({ gws: 1 }, twin) && layerNote({ gws: 1 }, [twin[0], { ...twin[1], c: 5 }]), 'Derselbe Boden in zwei Zeilen ist keine Schichtgrenze'));
  note = layerNote({ gws: 1 }, [layer(0, 'active', 7, 20, 36), layer(1, 'active', 1, 20, 25), layer(2, 'active', 40, 21, 35)].map((l, k) => ({ ...l, soil: ['GP', 'ML', 'GP'][k] })));
  checks.push(check(note && near(note.params.z, 8) && near(note.params.G, 40) && near(note.params.u, 70), 'Kies, Silt, Kies: Grenze unter dem Silt, das Gewicht des Kieses darüber zählt mit'));
  checks.push(check(MESSAGES.spHydLayer({ z: 8, G: 39.8, u: 39.9 }).includes('39.9 kN/m² gegen 39.8 kN/m²') && MESSAGES.spHydLayer({ z: 8, G: 40, u: 70 }).includes('70 kN/m² gegen 40 kN/m²'), 'Druck und Gewicht stehen sichtbar verschieden da'));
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
    spHydInsufficient: { F: 1.375, Fmin: 1.78, T: 2.5, treq: 3.2364 }, spHydLayer: { z: 8, G: 40, u: 70 }, spHydFminInvalid: { value: null },
    spCaseNearBoundary: { gws: 2.86, boundary: 'H/2', depth: 2.9, case: 4, caseOther: 3 }, spQNotStandard: { q: 0, Hfict: 3.7, field: 'q' },
    spCoefImplausible: { name: 'alpha', value: 2.4, lo: 1.83, hi: 2.06, phiLo: 30, phiHi: 32.5, between: true, perMille: false },
    spCantileverHigh: { H: 6.5, max: 5 }, spGammaOutside: { gamma: 17, min: 19, max: 21 },
    spWallTooShort: { L: 2.79, H: 3.6, Hfict: 3.1, Hmin: 3.1, q: 0, qLow: false, input: true },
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
    const good = [de, en, deEmpty, enEmpty].every((t) => typeof t === 'string' && t.length > 0 && !/undefined|NaN|\bnull\b|\[object/.test(t)); // „Lastnullpunkt“ ist erlaubt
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
  checks.push(check(MESSAGES.spHydInsufficient({ F: 1, Fmin: 1.78, T: 1, treq: Infinity }).includes('∞'), 'Unendlich als ∞'));
  checks.push(check(message({ code: 'spCase2' }).startsWith('Fall 2'), 'Meldung über messages.js erreichbar'));
  return { title: 'Meldungen Spundwand (DE/EN)', checks };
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

// Rechenprüfung 26.12.2026: Meldungen zu eingegebenen Beiwerten, die nur im Normalfall stimmten, und was im Lösungsweg
// fehlte. visible: der Lösungsweg der Stufe Prüfung ohne die dort ausgeblendeten Sätze
function followGroup() {
  const checks = [];
  const plain = (html) => html.replace(/<p class="sol-note">[\s\S]*?<\/p>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/\s+/g, ' ');
  const html = (m, decimals = 2) => sheetSolution(m, null, computeSheetPile(m), { mode: 'exam', decimals }).html.replace(/&amp;/g, '&').replace(/&#39;/g, "'");
  const visible = (m, decimals) => plain(html(m, decimals));
  const say = (r, code) => { const item = (r.warnings || []).find((w) => w.code === code); return item ? message(item) : ''; };
  const both = (fn) => ['de', 'en'].map((code) => { setLanguage(code); return fn(); });
  try {
    setLanguage('de');
    // φ keine Tabellenzeile, alle Beiwerte eingegeben: nicht mehr zum Eingeben auffordern
    const full = withCoef(sheetModel(), 2, 0.25);
    const [fullDe, fullEn] = both(() => say(run(full), 'spCoefNotInTable'));
    checks.push(check(/Gerechnet ist mit den eingegebenen Beiwerten\.$/.test(fullDe) && !/gib die Beiwerte/.test(fullDe) && /The entered coefficients are used\.$/.test(fullEn), `Beiwerte da: Die Meldung sagt, womit gerechnet ist (${fullDe})`));
    setLanguage('de');
    checks.push(check(/gib die Beiwerte selbst ein\.$/.test(say(run(sheetModel()), 'spCoefNotInTable')) && /gerechnet ist mit den eingegebenen\.$/.test(say(run(withCoef(sheetModel({}, {}, [layer(0, 'active', 20, 20, 43)]), 1.4, 0.1)), 'spCoefNotInTable')), 'Fehlen sie, bleibt die Aufforderung; auch ausserhalb der Tabelle passt der Satz'));
    // was ohne α, β, δ fehlt
    const lack = (alpha, beta, delta, anchored = false) => { const m = withCoef(sheetModel({}, { anchored }), alpha, beta, delta); const r = run(m); return [r, say(r, 'spCoefMissing')]; };
    const [noAlpha, noAlphaText] = lack(null, 0.25);
    checks.push(check(Number.isFinite(noAlpha.M) && !Number.isFinite(noAlpha.L) && /Bis dahin fehlen Länge und Einbindetiefe\.$/.test(noAlphaText), `Nur α fehlt: Moment ist gerechnet, die Länge fehlt (${noAlphaText})`));
    checks.push(check(/fehlen Länge und Einbindetiefe, dazu Moment und Profil\.$/.test(lack(null, null, 120, true)[1]) && /fehlen Moment und Profil, dazu die Ankerkraft\.$/.test(lack(1.6, null, null, true)[1]) && /rechnet nur der hydraulische Grundbruch\.$/.test(lack(null, null)[1]), 'Fehlen mehrere, nennt die Meldung alles, was davon abhängt'));
    // „Mit α < 1 wäre die Wand kürzer …“ nur, wenn es so ist
    const low = (gammaG) => { const r = run(withCoef(sheetModel({}, { gammaG }), 0.85, 0.25)); return [r, (r.warnings || []).filter((w) => w.code === 'spCoefImplausible').map((w) => message(w)).join(' ')]; };
    const [shortWall, shortText] = low(1);
    const [longWall, longText] = low(1.35);
    checks.push(check(shortWall.L < 3.6 && /α < 1/.test(shortText) && longWall.L > 3.6 && longText && !/α < 1/.test(longText), `α = 0.85: „kürzer als die Baugrube“ nur bei L = ${f(shortWall.L, 2)} m, nicht bei ${f(longWall.L, 2)} m`));

    // Auflast ≠ 10: Herkunft der 0.5 m in jeder Stufe, bei q = 10 kein „wie in Kap. 8“
    const sand = [layer(0, 'active', 20, 20, 32.5)];
    const [qDe, qEn] = both(() => visible(sheetModel({ q: 6 }, {}, sand)));
    checks.push(check(/enthalten schon eine Auflast von 10 kN\/m², das sind rund 0\.5 m Boden: Darum − 0\.5 m/.test(qDe) && /already include a surcharge of 10 kN\/m²/.test(qEn) && !/Auflast wie in Kap/.test(qDe), 'q = 6: Woher die 0.5 m kommen, steht in jeder Stufe'));
    setLanguage('de');
    // Profil: Regel und Quelle in jeder Stufe, σ mit ungerundetem Moment nur, wenn es sonst nicht aufgeht
    const std = visible(sheetModel({}, {}, sand));
    checks.push(check(/Profil mit dem kleinsten Widerstandsmoment, das noch reicht: W ≥ W ?erf \(W je Meter Wand aus den Herstellerkatalogen\)/.test(std), 'Profilwahl: Regel und Quelle der W-Werte in jeder Stufe'));
    // Grundbruch: Quelle von F_min, nicht beim eigenen Wert
    const wet = (sheet = {}, changes = {}) => sheetModel({ H: 4, gws: 3, T: 7, ...changes }, sheet, sand);
    const [fDe, fEn] = both(() => visible(wet()));
    checks.push(check(/F ?min = 1\.78 \(Skript Kap\. 7\)/.test(fDe) && /F ?min = 1\.78 \(course notes, chapter 7\)/.test(fEn) && !/\(Skript Kap\. 7\)/.test((setLanguage('de'), visible(wet({ soil: 'custom', Fmin: 1.6 })))), 'Grundbruch: F_min mit Quelle, ein eigener Wert ohne'));
    setLanguage('de');

    // Beim Übernehmen gilt ein anderer Fall: Beiwerte und Rechnung dazu, und die nötige Tiefe schon beim ersten Hinweis
    const jump = sheetModel({ H: 4.4, T: 1, gws: 6.2 }, {}, sand);
    const r = run(jump);
    const row = KAP8.phi.indexOf(32.5);
    const [alpha, beta] = [KAP8.cantilever.alpha[row][1], KAP8.cantilever.beta[row][1]]; // Spalte Fall 2
    const now = r.adopted;
    checks.push(check(r.caseOutdated && now && now.case === 2 && now.table && now.table.alpha === alpha && now.table.beta === beta && near(now.L, alpha * 4.4, 1e-9) && near(now.M, (beta * 20 * 4.4 ** 3) / 6, 1e-6),
      'Fallwechsel: Das Ergebnis nach dem Übernehmen trägt die Beiwerte seines Falls'));
    const tex = html(jump);
    checks.push(check(now && tex.includes(`\\alpha = ${alpha}`) && new RegExp(`${String(alpha).replace('.', '\\.')}0* \\\\cdot 4\\.40\\}? = ${fixed(now.L, 2).replace('.', '\\.')}`).test(tex) && /mit den Beiwerten der Tabelle Kap\. 8 für Fall 2/.test(visible(jump)), 'Fallwechsel: Lösungsweg mit den Beiwerten und eingesetzten Zahlen'));
    checks.push(check(new RegExp(`Sie reicht nicht \\(T ?erf = ${fixed(Math.ceil(r.Tgov * 100 - 1e-9) / 100, 2).replace('.', '\\.')} m, Schritt „Länge und Einbindetiefe“\\)`).test(visible(jump)), 'Fallwechsel: Der erste Hinweis nennt die nötige Tiefe und ihren Schritt'));
    checks.push(check(/tiefer gilt Fall 2, weil die Wand dann bis ins Grundwasser reicht \(H \+ T ?erf ≥ z ?GWS = 6\.20 m\)/.test(visible(jump)), 'Fallwechsel: Der Grund für Fall 2 steht dabei'));
    // T_erf steht in diesem Satz und im Schritt „Länge und Einbindetiefe“ gleich da
    const twice = visible(jump).match(/Sie reicht nicht \(T ?erf = ([\d.]+) m/);
    checks.push(check(twice && (visible(jump).match(/T ?erf ?= ?[\d.]+ m|H \+ [\d.]+ m = /g) || []).every((x) => !/^H/.test(x)) && twice[1] === fixed(r.Tgov, 2), 'Fallwechsel: Eine einzige Zahl für T_erf im Hinweis'));

    // 0 Stellen: L_hyd ist die Summe der gezeigten Zahlen, W_erf und σ passen zum ✓
    const bad = [];
    const tight = [];
    // σ_zul so gewählt, dass ein Profil mit W auf Zehntel gerade noch reicht: gerundet stünde W_erf über W
    const edge = wet();
    const p = PROFILES.find((item) => item.W - Math.floor(item.W) > 0.55 && item.W < 1000);
    edge.sheetPile.sigma = { ...edge.sheetPile.sigma, S355: (computeSheetPile(edge).M * 1000) / (p.W - 0.02) };
    const profileRows = (code) => {
      // Stahl, Profil, Reihe, W_erf, W, σ, σ_zul, Zeichen
      const rows = [...(code.split('gb-sol-profile')[1] || '').split('</table>')[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((t) => [...t[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((c) => c[1].replace(/<[^>]+>/g, '')));
      return rows.filter((c) => c.length === 8);
    };
    const edgeRows = profileRows(html(edge, 0));
    const wrong = edgeRows.filter((c) => Number(c[3]) > Number(c[4]) || Number(c[5]) > Number(c[6]));
    checks.push(check(edgeRows.length === 3 && Number(edgeRows[2][4]) === p.W && !wrong.length, `0 Stellen: In der Profiltabelle passen W_erf ≤ W und σ ≤ σ_zul zum Zeichen (${(wrong[0] || edgeRows[2] || []).slice(3, 7).join(' | ')})`));
    for (let i = 0; i < 40; i++) {
      const H = 3.3 + i * 0.05;
      const code = html(wet({}, { H, gws: H - 1.4 }), 0);
      for (const [, sum, sign, shown] of code.matchAll(/L_\{\\text\{hyd\}\} = H \+ t_\{\\text\{hyd\}\} = \{?(?:\\[a-z]+\{)?([\d.+ ]+)\}? (=|\\approx) ([\d.]+)/g)) {
        const calc = sum.split('+').reduce((s, v) => s + Number(v), 0);
        if (Math.abs(calc - Number(shown)) > 0.011) bad.push(`${f(H, 2)}: ${sum} ${sign} ${shown}`);
      }
      for (const c of profileRows(code)) if (Number(c[3]) > Number(c[4]) || Number(c[5]) > Number(c[6])) tight.push(`${f(H, 2)}: ${c.slice(3, 7).join(' | ')}`);
    }
    checks.push(check(!bad.length && /L_\{\\text\{hyd\}\}/.test(html(wet(), 0)), `0 Stellen: L_hyd geht mit den gezeigten Zahlen auf${bad.length ? ` – ${bad[0]}` : ''}`));
    checks.push(check(!tight.length, `Profiltabelle ebenso für 40 Wandhöhen${tight.length ? ` – ${tight[0]}` : ''}`));
  } catch (error) {
    checks.push(check(false, `bricht ab: ${error.message}`));
  } finally {
    setLanguage('de');
  }
  return { title: 'Spundwand: Meldungen und Lösungsweg nachvollziehbar (Rechenprüfung 26.12.2026)', checks };
}

// Entscheide des Nutzers vom 26.12.2026 nach der Rechenprüfung: Hinweise und Sätze, keine Zahl ändert sich
function noteGroup() {
  const checks = [];
  const find = (r, code) => (r.warnings || []).find((w) => w.code === code);
  const both = (item, decimals = 2) => ['de', 'en'].map((code) => { setLanguage(code); const out = item ? message(item, { decimals }) : ''; setLanguage('de'); return out; });
  const sand = (phi = 32.5) => [layer(0, 'active', 40, 20, phi)];
  try {
    setLanguage('de');
    // 6. kleine Wand mit Auflast unter 10 kN/m²
    const low = (H, q, sheet = {}) => run(sheetModel({ H, q, T: 3 }, sheet, sand()));
    const says = (r) => /Bei Wänden unter 3 m können .* so zu klein sein; sicherer ist q = 10 kN\/m²\./.test(both(find(r, 'spQNotStandard'))[0]);
    checks.push(check(says(low(2.99, 0)) && says(low(2.4, 9.9)) && !says(low(3, 0)) && !says(low(2.4, 10)) && !says(low(2.4, 10.1)) && !says(low(3.4, 4)), 'Auflast unter 10 kN/m²: „kann zu klein sein“ nur bei H unter 3 m'));
    checks.push(check(/Länge und Moment so/.test(both(find(low(2.4, 0), 'spQNotStandard'))[0]) && /Länge, Moment und Ankerkraft so/.test(both(find(low(2.4, 0, { anchored: true }), 'spQNotStandard'))[0]) && /can come out too small/.test(both(find(low(2.4, 0), 'spQNotStandard'))[1]) && !says(low(0.8, 0)), 'Mit Anker nennt der Satz auch die Ankerkraft; ohne Bemessung fehlt er'));
    checks.push(check(low(2.4, 10).M > low(2.4, 0).M && low(2.4, 10).L > low(2.4, 0).L, 'q = 10 kN/m² ist dort wirklich sicherer: Länge und Moment sind grösser'));

    // 7. zwei stimmige Einbindetiefen im Tabellenverfahren
    const H = 4.4;
    const alpha = (kase, phi) => KAP8.cantilever.alpha[KAP8.phi.indexOf(phi)][kase - 1];
    const [T1, T2] = [1, 2].map((kase) => (alpha(kase, 32.5) - 1) * H);
    const deep = (T, gws, sheet = {}, layers = sand()) => run(sheetModel({ H, T, gws, continueLast: false }, { gammaG: 1, ...sheet }, layers));
    const mid = H + (T1 + T2) / 2;
    const two = (r) => find(r, 'spTwoDepths') || ((find(r, 'spTBelowGov') || { params: {} }).params.two ? find(r, 'spTBelowGov') : null);
    const cases = [T1 - 0.3, T1 + 0.05, (T1 + T2) / 2 + 0.05, T2 - 0.05].map((T) => two(deep(T, mid)));
    checks.push(check(T2 > T1 + 0.3 && cases.every(Boolean) && cases.map((w) => w.code).join() === 'spTBelowGov,spTwoDepths,spTBelowGov,spTBelowGov' && !two(deep(T2 + 0.01, mid)), `Zwei stimmige Tiefen (${f(T1, 2)} und ${f(T2, 2)} m): ein Satz dazu, bis T die grössere erreicht`));
    checks.push(check(!two(deep(T1 + 0.05, H + T2 + 0.02)) && two(deep(T1 + 0.05, H + T2 - 0.02)) && !two(deep(T1 - 0.3, H + T1 - 0.02)) && !two(deep(T1 - 0.3, null)) && !two(deep(1, H - 0.5)), 'Der Satz steht nur, wenn das Grundwasser zwischen den beiden Wandfüssen liegt'));
    const [twoDe, twoEn] = both(cases[2]);
    const up = (t) => fixed(Math.ceil(t * 100 - 1e-9) / 100, 2);
    checks.push(check(twoDe.includes(`${up(T1)} m mit Fall 1 (Wandfuss über dem Grundwasser) und ${up(T2)} m mit Fall 2`) && /sicherer ist die grössere\.$/.test(twoDe) && /two embedment depths are consistent/.test(twoEn), `Der Satz nennt beide Tiefen mit ihrem Fall (${twoDe.slice(-120)})`));
    checks.push(check([[T1 + 0.05, 1, T1], [T2 + 0.05, 2, T2]].every(([T, kase, need]) => { const r = deep(T, mid); return r.ok && r.case === kase && near(r.Treq, need, 1e-9) && r.caseAtTgov === kase; }), 'Beide Tiefen bestehen die Rechnung mit ihrem eigenen Fall'));
    checks.push(check(!two(deep(T1 + 0.05, mid, {}, [layer(0, 'active', H + T2 - 0.1, 20, 32.5)])), 'Reicht der Boden nicht bis zur grösseren Tiefe, fehlt der Satz'));

    // 2. sehr kleine Einbindetiefe auch im Tabellenverfahren; genau auf der Schwelle kein Hinweis
    const tiny = (Treq) => run(withCoef(sheetModel({ H: 2, T: 1 }, { anchored: true }), 1 + Treq / 2, 0.3, 120));
    checks.push(check(find(tiny(0.49), 'spDepthSmall') && !find(tiny(0.5), 'spDepthSmall') && !find(tiny(0.51), 'spDepthSmall') && near(tiny(0.5).Tgov, 0.5, 1e-9), 'Tabelle: Hinweis unter T = 0.5 m, nicht bei genau 0.5 m'));
    const tenth = (Treq) => run(withCoef(sheetModel({ H: 7, T: 1 }, { anchored: true }), 1 + Treq / 7, 0.3, 120));
    checks.push(check(/unter 0\.10 · H = 0\.7 m/.test(both(find(tenth(0.69), 'spDepthSmall'))[0]) && !find(tenth(0.7), 'spDepthSmall') && !find(tenth(0.71), 'spDepthSmall'), 'H 7 m: Hinweis unter 0.10 · H = 0.70 m, nicht genau darauf'));
    checks.push(check([0, 1, 2, 3, 4].every((d) => Number(both(find(tiny(0.4983), 'spDepthSmall'), d)[0].match(/von ([\d.]+) m/)[1]) < 0.5), 'Die gezeigte Tiefe liegt mit jeder Stellenzahl unter der Schwelle'));

    // 8. Auflast auf der Sohle: in der Tabelle ohne Wirkung, im Modus Erddruck erhöht sie E_ph
    const sole = (pSole) => run(sheetModel({ pSole }, {}, sand()));
    checks.push(check(/in die Bemessung der Wand geht sie nicht ein\. Nur ansetzen, wenn sie dauernd da ist\.$/.test(both(find(sole(15), 'spSoleLoad'))[0]) && !find(sole(0), 'spSoleLoad') && sole(15).M === sole(0).M && sole(15).L === sole(0).L, 'Tabelle: Der Hinweis sagt, dass die Auflast auf der Sohle nicht in die Bemessung eingeht (und sie tut es nicht)'));
    const earth = (pSole, T = 2) => computeEarthPressure({ ...sheetModel({ pSole, T, passiveFromActive: true }, {}, sand()), mode: 'earth' });
    const [earthDe, earthEn] = both(find(earth(15), 'epSoleLoad'));
    checks.push(check(/Auflast auf der Sohle \(15 kN\/m²\) erhöht den Erdwiderstand E_ph\. Nur ansetzen, wenn sie dauernd da ist\./.test(earthDe) && /only use it if it is always there/i.test(earthEn) && earth(15).passive.E > earth(0).passive.E && !find(earth(0), 'epSoleLoad') && !find(earth(15, 0), 'epSoleLoad'), 'Erddruck: derselbe Hinweis, nur mit Auflast und passiver Seite'));
    checks.push(check(!find(computeEarthPressure(sheetModel({ pSole: 15 }, {}, sand())), 'epSoleLoad'), 'Spundwand: kein zweiter Hinweis aus dem Erddruck'));

    // eigene Schichten vor der Wand, Boden dahinter zu wenig tief: Hinweis und Karte sagen es vor dem Übernehmen
    const front = (deepBehind, changes = {}) => sheetModel({ H, T: 2, continueLast: false, ...changes }, { gammaG: 1 }, [layer(0, 'active', deepBehind, 20, 32.5), layer(1, 'passive', 30, 20, 32.5)]);
    const need = run(front(30));
    const lacking = run(front(H + 2.4));
    const card = (r) => sheetHtml(r, { decimals: 2, T: 2 });
    checks.push(check(find(lacking, 'spSoilBehindShort') && near(lacking.Tgov, need.Tgov, 1e-12) && near(lacking.M, need.M, 1e-12) && card(lacking).includes(`nur bis ${fixed(H + 2.4, 2)} m eingegeben`), 'Boden hinter der Wand zu kurz: Hinweis und Karte, die Bemessung bleibt'));
    checks.push(check(!find(need, 'spSoilBehindShort') && !card(need).includes('hinter der Wand ist aber nur') && !find(run(front(H + 2.4, { continueLast: true })), 'spSoilBehindShort') && !find(run(front(H + need.Tgov)), 'spSoilBehindShort') && find(run(front(H + need.Tgov - 0.02)), 'spSoilBehindShort'), 'Reicht der Boden dahinter genau bis zum Fuss oder wird er fortgesetzt, fehlt der Hinweis'));

    // T fehlt nur um Millimeter: Kopf, Karte und Knopf zeigen es (30.12.2026: „T = 1.38 m“ neben T_massg = 1.38 m, ohne Knopf)
    const dry = (T) => sheetModel({ H, T, continueLast: false }, { gammaG: 1 }, [layer(0, 'active', 30, 20, 32.5)]);
    const close = dry(Number((run(dry(2)).Tgov - 0.0015).toFixed(3)));
    const shy = run(close);
    const shyT = String(close.T);
    const headOf = statusOf(close, { ep: computeEarthPressure(close), sheet: shy }, { earth: true, sheet: true });
    const shyCard = sheetHtml(shy, { decimals: 2, T: close.T });
    checks.push(check(shy.Tdelta < 0 && shy.Tdelta > -0.0025 && headOf.level === 'bad' && headOf.html.includes(`T = ${shyT} m`) && shyCard.includes(`T = ${shyT} m &lt; T`) && shyCard.includes('data-action="sheet-adopt"'),
      `Es fehlen nur Millimeter (T = ${shyT} m): Kopf und Karte zeigen die kleinere Zahl, der Knopf ist da`));

    // Auch mit vier Stellen unter der aufgerundeten Tiefe: Die Meldung zeigt die kleinere Zahl (Gegenprüfung 30.12.2026)
    checks.push(check(message({ code: 'spTBelowGov', params: { T: 3.4199, Tgov: 3.42 } }).includes('T = 3.4199 m') && message({ code: 'spTBelowGov', params: { T: 3.4, Tgov: 3.42 } }).includes('T = 3.4 m'), 'T = 3.4199 m unter 3.42 m: Die Meldung rundet nicht auf 3.42 m'));

    // T endet auf 5: gerundet stünde wieder dieselbe Zahl da; reicht T knapp, bietet auch die Karte nichts an (Prüfung 30.12.2026)
    const five = sheetModel({ H: 3.6, T: 3.815 }, { gammaG: 1 }, [layer(0, 'active', 60, 20, 30)]);
    const fiveRun = run(five);
    const fiveCard = sheetHtml(fiveRun, { decimals: 2, T: five.T });
    const fiveBar = suggestBarHtml(sheetSuggestItems(five.T, sheetDepthOffer(fiveRun)));
    checks.push(check(near(fiveRun.Tgov, 3.816, 1e-9) && fiveCard.includes('T = 3.815 m &lt; T') && fiveBar.includes('3.815 m') && JSON.stringify(drawFigure(five, computeEarthPressure(five), { sheetPile: fiveRun }, { width: 900 })).includes('T = 3.815'), 'T = 3.815 m unter 3.816 m: Karte, Leiste und Skizze zeigen 3.815, nicht 3.82'));
    const tight = sheetModel({ H: 6.26, T: 12 }, { gammaG: 1.35 }, [layer(0, 'active', 60, 20, 27.5)]);
    checks.push(check(!sheetHtml(run({ ...tight, T: 12.671 }), { T: 12.671 }).includes('sheet-adopt') && sheetHtml(run({ ...tight, T: 12.7 }), { T: 12.7 }).includes('sheet-adopt'), 'T reicht knapp: auch in der Karte kein Knopf für die aufgerundete Tiefe'));

    // Der Fall wechselt erst durch das Aufrunden auf cm: Knopf und Übernahme nennen dieselbe Tiefe (Prüfung 30.12.2026)
    const edge = sheetModel({ H: 5.35, T: 1, gws: 6.75 }, { anchored: true, gammaG: 1 }, [layer(0, 'active', 60, 20, 35)]);
    const edgeRun = run(edge);
    const edgeAdopt = solveSheetPileDepth(edge);
    checks.push(check(near(edgeRun.Tgov, 1.391, 1e-9) && edgeRun.caseAtTgov === 2 && edgeAdopt.ok && edgeAdopt.T > 1.8 && near(sheetDepthOffer(edgeRun), edgeAdopt.T, 1e-9) && message(find(edgeRun, 'spCaseChangesAtTgov')).includes('1.40 m gilt noch für Fall 1'), `Fallwechsel durch das Aufrunden: Der Knopf nennt ${fixed(sheetDepthOffer(edgeRun), 2)} m wie die Übernahme`));

    // Eigene Beiwerte und Fallwechsel: Die Leiste verspricht nicht, dass T reicht (Gegenprüfung 30.12.2026)
    const own = withCoef(sheetModel({ H: 3.8, T: 1, gws: 6 }, { gammaG: 1 }, [layer(0, 'active', 60, 20, 31)]), 2, 0.25);
    const ownRun = run(own);
    const asks = (w) => suggestBarHtml(sheetSuggestItems(own.T, sheetDepthOffer(ownRun), true, w));
    const ownBar = asks(sheetCaseChange(ownRun));
    checks.push(check(!solveSheetPileDepth(own).ok && ownBar.includes('data-action="sheet-adopt"') && ownBar.includes('die Beiwerte für Fall 2 eingeben') && !ownBar.includes('T ≥') && !ownBar.includes('nachgerechnet') && asks(null).includes('T ≥') && asks(null).includes('nachgerechnet')
      && sheetCaseChange(run(sheetModel({ H: 3.8, T: 1, gws: 6 }, { gammaG: 1 }, [layer(0, 'active', 60, 20, 32.5)]))) === null, 'Eigene Beiwerte, neuer Fall: Die Leiste fragt nach den Beiwerten, statt „T ≥ T_massg“ zu versprechen'));

    // Tiefer, als die Eingabe annimmt (200 m): kein Knopf
    const abyss = [11, 10.5].map((gamma) => run(sheetModel({ H: 6, T: 2, gws: 0 }, { anchored: true, gammaG: 1 }, [layer(0, 'active', 400, gamma, 25)])));
    checks.push(check(Number.isFinite(sheetDepthOffer(abyss[0])) && abyss[1].Tgov > 200 && !Number.isFinite(sheetDepthOffer(abyss[1])) && !sheetHtml(abyss[1], { T: 2 }).includes('sheet-adopt'), `T_massg = ${fixed(abyss[1].Tgov, 1)} m: kein Knopf, die Eingabe nimmt höchstens 200 m an`));

    // Ausweg ohne Profil: „verankern“, bei der schon verankerten Wand „zusätzlich verankern“
    const weak = [false, true].map((anchored) => { const m = sheetModel({ H: 9, T: 20, gws: 1 }, { anchored, gammaG: 1 }, [layer(0, 'active', 60, 20, 25)]); return { r: run(m), html: sheetSolution(m, null, run(m), { mode: 'exam', decimals: 2 }).html }; });
    const textOf = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    checks.push(check(weak.every((w) => w.r.profiles.some((p) => !p.name)) && textOf(weak[0].html).includes('die Wand verankern oder abstützen') && textOf(weak[1].html).includes('die Wand zusätzlich verankern oder abstützen'),
      'Kein Profil reicht: Der verankerten Wand rät der Lösungsweg, sie zusätzlich zu verankern'));

    // „(aufgerundet)“ nur, wenn der Wert davor mehr Stellen zeigt
    const ctx = (d) => ({ d });
    const line = (value, d) => finalTex(ctx(d), 'T', '', value, 'm', undefined, { up: true });
    checks.push(check(/3\.4422.*Rightarrow.*3\.45.*aufgerundet/.test(line(3.44217, 2)) && /3\.4461.*Rightarrow.*3\.4462/.test(line(3.44612, 4)) && !/aufgerundet/.test(line(3.44612, 4)), 'Mit 4 Stellen steht „⇒ 3.4462 m“ ohne „(aufgerundet)“, mit 2 Stellen bleibt es'));
  } catch (error) {
    checks.push(check(false, `bricht ab: ${error.message}`));
  } finally {
    setLanguage('de');
  }
  return { title: 'Spundwand: Hinweise nach den Entscheiden vom 26.12.2026', checks };
}

export function testGroups() {
  const groups = [caseGroup(), cantileverGroup(), embedmentGroup(), anchoredGroup(), hydraulicGroup(), soilGroup(), coefGroup(), tableGroup(), hintGroup(), profileGroup(), solveGroup()];
  groups.push(followGroup());
  groups.push(noteGroup());
  groups.push(messageGroup());
  return groups;
}
