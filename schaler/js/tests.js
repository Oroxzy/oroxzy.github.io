// Schaler – Selbsttest: dieselben Prüfungen im Browser (tests.html) und in Node (tools/run-web-tests.mjs).
// Gruppen: Rechenkern (DIN 18218, Ertingshausen/Specht, Druckbild, Durchlaufträger, Anker, Stützbock,
// Bauteilnachweise, Auftrieb), Modell, Beispiele, Lösungsweg und Skizze; im Browser dazu die Oberfläche.
// Kursabgleich: Vergleichsfälle aus Kurs und Klausuren liegen nur lokal in data/abgleich/ (von git ignoriert, nie im
// Web). Node liest sie direkt, der Browser nur auf localhost über /__abgleich/ (tools/serve-web.ps1); sonst fehlt
// die Gruppe.
import { setLanguage, lang, LANGUAGE_KEY } from './i18n.js';
import { maxPressure, dinK1, dinTemperatureFactor, esK, riseRate, pressureProfile, profileResultants, pressureAt, DIN_CLASSES } from './pressure.js';
import { solveBeam } from './beam.js';
import { computeFormwork, tieDesign, braceDesign, columnTieDesign, spreadPoints, autoGurts, TIES, walerElement, elementTieRow } from './formwork.js';
import { computeBuoyancy, itemVolume } from './buoyancy.js';
import { walerSection, beamValues, anchorCapacity, BEAMS, SHEETS, BRACE_FRAMES, framePmax, PANELS, DOCS, DOC_KIND, docLabel, pageRef, nm, panelStacks, panelStack, panelTieRow, panelTies, lyingTieRow, stackText, usesPanel, refLoad, refLever, frameEmax, frameGap, frameReach, DOKA_WALER_ROWS, dokaWalerRows, layoutTies, evenTies, walerCross, walerByElement } from './catalog.js';
import { defaultModel, normalizeModel, validate, toFile, fromFile, toLink, fromLink, merge, syncCatalog, cloneModel, readFile, readLink } from './model.js';
import { EXAMPLES, exampleModel, exampleById } from './examples.js';
import { termsGroups } from './tests-terms.js';
import { computeAll, summaryHtml, sourcesHtml, messages, partsResults, fieldMarks, shortText } from './results.js';
import { etaTone, verdictOf, verdictHead, panel, subs } from './result-kit.js';
import { percentText } from '../shared/steps.js';
import { pressureSolution, buoyancySolution } from './solution.js';
import { pressureFigure, beamFigure, frontFigure, slabPlanFigure, buoyancyFigure, memberSectionFigure, sectionFrame, columnPlanFigure } from './figure.js';
import { braceJoints, anchorSeat, genericFrame, insideFrame } from './figure-brace.js';
import { panelSystem } from './figure-panel.js';
import { cardsHtml, partsHtml, partSpecs } from './inputs.js';
import { splitValue, clampSplit, splitShares, splitRatioAt, stepSplit, splitPlay, shownSplit, splitBounds, clampToBounds, SPLIT_MIN, SPLIT_MAX, SPLIT_DEFAULT, SPLIT_GRIP, SPLIT_GAP, SKETCH_MIN, RESULTS_MIN, SPLIT_PLAY_MIN, WIDE_KEY, SPLIT_KEY } from './wide.js';
import { defaultTrench, computeTrench, validateTrench, normalizeTrench, kahOf, lehmann, skemptonNc, wallValues, strutResistance, trenchAction, LEHMANN, walerUnitTrain, rakerGeometry, RAKE_LIMITS, strutLength, STRUT_FAMILIES, ROLLED_STRUT_FAMILIES } from './trench.js';
import { CHANNEL_STRUTS, CHANNEL_RANGE, SLAB_PROPS, STRUT_DOCS, channelStrut, channelsFor, TIMBER, TIMBER_STRUTS, timberStrut, timberResistance, DIN4124_ROUND10 } from './trench-struts.js';
import { WALL_PROFILES, ROR_NAMES } from './trench-profiles.js';
import { trenchSolution, trenchSummaryHtml, trenchMessages, trenchSourceItems } from './trench-solution.js';
import { trenchSectionFigure, trenchWallFigure, trenchWalerFigure, trenchFrontFigure, trenchFrame } from './trench-figure.js';
import { memberScale, r1 } from './trench-figure-kit.js';
import { BOXES, BOX_IDS, BOX_DOCS, BOX_STRUTS, boxLength, boxBase, boxRk, boxStrutsFor } from './trench-boxes.js';
import { trenchBoxFigure, trenchBoxFrontFigure, boxStrutLevels } from './trench-figure-box.js';
import { setSketchStyle as setTrenchStyle, sketchStyle as trenchStyleNow, SKETCH_STYLES as TRENCH_STYLES, sketchKit } from './sketch-style.js';
import { setSketchStyle as setFwStyle, sketchStyle as fwStyleNow, SKETCH_STYLES as FW_STYLES } from './sketch-style.js';
import { bucklingResistance } from '../shared/steel-buckling.js';
import { fixed } from '../shared/format.js';
import { headerLayout } from '../shared/header.js';
import { profileRecord } from '../shared/steel-sections.js';
// Prüfrunde 12.12. Eingabe/App
import { BACK_BASES, getPath, setPath } from './model.js';
import { newGurtHeight } from './inputs.js';
import { hatchPaths, shiftPath } from './print-hatch.js';
import { evaluate as fitEvaluate, fitState, fixSlot, fitAll, vLimit, slowerFix, fixSlotSteps, fitAllSteps, slowerFixSteps } from './fixit.js';
import { ANCHOR_BASES } from './catalog.js';

const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const fmt = (v) => (Number.isFinite(v) ? Number(v.toPrecision(6)) : String(v));

function group(title, fn) {
  const checks = [];
  const check = (ok, text) => checks.push({ ok: !!ok, text });
  const eqv = (actual, expected, text, tol = 1e-6) => check(near(actual, expected, tol), `${text}: ${fmt(actual)} (erwartet ${fmt(expected)})`);
  try {
    fn(check, eqv);
  } catch (error) {
    checks.push({ ok: false, text: `Absturz: ${error && error.stack ? error.stack : error}` });
  }
  return { title, checks };
}

async function asyncGroup(title, fn) {
  const checks = [];
  const check = (ok, text) => checks.push({ ok: !!ok, text });
  const eqv = (actual, expected, text, tol = 1e-6) => check(near(actual, expected, tol), `${text}: ${fmt(actual)} (erwartet ${fmt(expected)})`);
  try {
    await fn(check, eqv);
  } catch (error) {
    checks.push({ ok: false, text: `Absturz: ${error && error.stack ? error.stack : error}` });
  }
  return { title, checks };
}

const din = (cls, v, extra = {}) => maxPressure({ method: 'din', H: extra.H ?? 20, gamma: extra.gamma ?? 25, v, din: { cls, tE: extra.tE ?? 5, useTemp: !!extra.useTemp, tPlace: extra.tPlace, tRef: extra.tRef } });

export function coreGroups() {
  const groups = [];

  groups.push(group('Frischbetondruck nach DIN 18218', (check, eqv) => {
    // Formeln Tab. 2.3 bei v = 2 m/h, t_E = 5 h
    eqv(din('F1', 2).sigma, 31, 'F1: 5·2 + 21');
    eqv(din('F2', 2).sigma, 39, 'F2: 10·2 + 19');
    eqv(din('F3', 2).sigma, 46, 'F3: 14·2 + 18');
    eqv(din('F4', 2).sigma, 51, 'F4: 17·2 + 17');
    // F5, F6, SVB: 25 + C·v·K1 (DIN 18218:2010 Tab. 1 nach Schmitt 2017, Tab. 2-3; nicht C·v·K1 wie in der Leseprobe)
    eqv(din('F5', 2).sigma, 85, 'F5: 25 + 30·2');
    eqv(din('F6', 2).sigma, 101, 'F6: 25 + 38·2');
    eqv(din('SVB', 2).sigma, 91, 'SVB: 25 + 33·2');
    eqv(din('F6', 1, { tE: 10 }).sigma, 101, 'F6, t_E = 10 h, v = 1: 25 + 38·1·2 = 101 (Gamil et al. 2021, Bild 3: rund 100)');
    eqv(din('SVB', 1, { tE: 10 }).sigma, 91, 'SVB, t_E = 10 h, v = 1: 25 + 33·2 = 91 ≈ (1 + 0.26·1·10)·25 = 90 (Gamil et al. 2021, Gl. 6)', 1.01);
    // Mindestwerte
    eqv(din('F1', 0.5).sigma, 25, 'F1 bei v = 0.5: Mindestwert 25');
    check(din('F1', 0.5).atMin, 'F1 bei v = 0.5: Mindestwert erkannt');
    eqv(din('F5', 0.1).sigma, 30, 'F5 bei v = 0.1: 25 + 3 = 28 → Mindestwert 30');
    check(!din('F5', 0.5).atMin && Math.abs(din('F5', 0.5).sigma - 40) < 1e-9, 'F5 bei v = 0.5: 25 + 15 = 40, über dem Mindestwert');
    // K1: Tabellenwerte und Formel
    eqv(dinK1('F3', 10).value, 1.4, 'K1 F3, 10 h (Tabelle)');
    eqv(dinK1('F2', 20).value, 1.8, 'K1 F2, 20 h (Tabelle)');
    eqv(dinK1('F4', 10).value, 1.7, 'K1 F4, 10 h (Tabelle)');
    eqv(dinK1('F6', 20).value, 4.0, 'K1 F6, 20 h (Tabelle)');
    eqv(dinK1('F3', 7).value, 1 + 0.077 * 2, 'K1 F3, 7 h (Formel)');
    eqv(dinK1('F5', 7).value, 1.4, 'K1 F5, 7 h (t_E/5)');
    check(dinK1('F1', 15).how === 'formula', 'K1 F1, 15 h über die Formel');
    eqv(dinK1('F1', 15).value, 1.3, 'K1 F1, 15 h');
    eqv(dinK1('F3', 3).value, 1.0, 'K1 unter 5 h: Wert für 5 h');
    check(dinK1('F3', 25).how === 'above', 'K1 über 20 h: Warnung');
    eqv(din('F3', 2, { tE: 10 }).sigma, 46 * 1.4, 'F3, v = 2, t_E = 10 h');
    // Wichte
    eqv(din('F3', 2, { gamma: 24 }).sigma, 46 * 0.96, 'λ = 24/25');
    eqv(din('F3', 2, { gamma: 24 }).hs, (46 * 0.96) / 24, 'h_s mit γ = 24');
    // Temperatur
    eqv(dinTemperatureFactor('F3', 20, 15).factor, 0.85, 'Temperatur +5 K: −15 %');
    eqv(dinTemperatureFactor('F3', 30, 15).factor, 0.7, 'Temperatur +15 K: höchstens −30 %');
    check(dinTemperatureFactor('F3', 30, 15).capped, 'Temperatur: Begrenzung erkannt');
    eqv(dinTemperatureFactor('F3', 10, 15).factor, 1.15, 'Temperatur −5 K, F3: +15 %');
    eqv(dinTemperatureFactor('SVB', 10, 15).factor, 1.25, 'Temperatur −5 K, SVB: +25 %');
    eqv(dinTemperatureFactor('F3', 15.8, 15).factor, 1, 'Temperatur ±1 K: keine Anpassung');
    eqv(din('F3', 2, { useTemp: true, tPlace: 20, tRef: 15 }).sigma, 46 * 0.85, 'σ mit Temperatur-Abschlag');
    // hydrostatische Grenze
    const capped = din('F3', 6, { H: 3 });
    eqv(capped.sigma, 75, 'höchstens γ·H = 25·3');
    check(capped.capped, 'Grenze γ·H erkannt');
    // Übungsbeispiel 2.1 der Leseprobe (frei zugänglich): H = 7, d = 0.3, L = 20, Q = 20 m³/h, F3
    const rate = riseRate({ mode: 'output', Q: 20 }, 20 * 0.3, 7);
    eqv(rate.T, 2.1, 'Leseprobe Bsp. 2.1: T_b = 42/20 = 2.1 h');
    eqv(rate.v, 7 / 2.1, 'Leseprobe Bsp. 2.1: v = 7/2.1');
    eqv(din('F3', 3.3, { H: 7 }).sigma, 64.2, 'Leseprobe Bsp. 2.1 mit v = 3.3: 14·3.3 + 18 (Quelle rechnet 64.6 mit ungerundetem v)', 1e-9);
    eqv(din('F3', 7 / 2.1, { H: 7 }).sigma, 14 * (7 / 2.1) + 18, 'Leseprobe Bsp. 2.1 mit v = 3.33');
    // Musterlösung 4.1 (frei zugänglich): Stütze, F2, v = 3.5 m/h → 54.0 kN/m², h_s = 2.16 m
    eqv(din('F2', 3.5, { H: 3.5 }).sigma, 54, 'Musterlösung 4.1: σ = 54.0');
    eqv(din('F2', 3.5, { H: 3.5 }).hs, 2.16, 'Musterlösung 4.1: h_s = 2.16 m');
    // Kübel
    eqv(riseRate({ mode: 'bucket', bucketVolume: 0.5, bucketMinutes: 6 }, 1, 2).Q, 5, 'Kübel 0.5 m³ alle 6 min = 5 m³/h');
    check(Object.keys(DIN_CLASSES).length === 7, 'sieben Konsistenzklassen F1–F6 und SVB');
  }));

  groups.push(group('Frischbetondruck nach Ertingshausen/Specht', (check, eqv) => {
    eqv(esK('plastic', 15).value, 1.1, 'K plastisch, 15 °C');
    eqv(esK('stiff', 30).value, 0.35, 'K steif, 30 °C');
    eqv(esK('fluid', 5).value, 2.75, 'K flüssig, 5 °C');
    eqv(esK('softPlastic', 20).value, 1.0, 'K weichplastisch, 20 °C');
    eqv(esK('stiffPlastic', 12.5).value, (1.3 + 1.0) / 2, 'K steifplastisch, 12.5 °C (linear)');
    check(esK('plastic', 12.5).how === 'interp', 'zwischen den Spalten: linear');
    check(esK('plastic', 2).how === 'below', 'unter 5 °C: Randwert mit Warnung');
    // RA2 (Prüfrunde 22.12.): Einbau unter +5 °C ist eine Fehleingabe (DIN 1045-3), über 30 °C nur ein Hinweis (sichere Seite)
    {
      const me = exampleModel(EXAMPLES.find((e) => e.id === 'wall-es'));
      me.pressure.es.temp = 4;
      check(validate(me).some((x) => x.path === 'pressure.es.temp' && /von 5 bis 40 °C/.test(x.text)), 'E/S: 4 °C ist eine Fehleingabe (Einbau mindestens +5 °C)');
      me.pressure.es.temp = 35;
      const ms = messages(me, computeAll(me)).filter((x) => /über der Tabelle/.test(x.text));
      check(!validate(me).length && ms.length === 1 && ms[0].kind === 'note', 'E/S: 35 °C rechnet mit K(30 °C), nur Hinweis (sichere Seite)');
      const md = exampleModel(EXAMPLES.find((e) => e.id === 'wall-din'));
      md.pressure.din.useTemp = true;
      md.pressure.din.tPlace = 3;
      check(validate(md).some((x) => x.path === 'pressure.din.tPlace' && /mindestens \+5 °C/.test(x.text)), 'DIN 18218: Einbautemperatur 3 °C ist eine Fehleingabe');
    }
    const r = maxPressure({ method: 'es', H: 5, gamma: 25, v: 1.5, es: { consistency: 'plastic', temp: 15 } });
    eqv(r.sigma, (7.5 * 1.5 + 21) * 1.1, 'P = (7.5·1.5 + 21)·1.10');
    eqv(r.hs, r.sigma / 25, 'h_s = P/γ');
    const c = maxPressure({ method: 'es', H: 1.0, gamma: 25, v: 3, es: { consistency: 'fluid', temp: 5 } });
    eqv(c.sigma, 25, 'höchstens γ·H');
  }));

  groups.push(group('Druckbild und Resultierende', (check, eqv) => {
    const r = din('F3', 2, { H: 3 }); // 46 kN/m², h_s = 1.84
    const prof = pressureProfile(r, 3);
    check(prof.length === 3, 'drei Punkte: unten, Knick, Spiegel');
    eqv(pressureAt(prof, 0.5), 46, 'unten konstant');
    eqv(pressureAt(prof, 3), 0, 'am Spiegel 0');
    eqv(pressureAt(prof, 3 - 0.92), 23, 'halbe Druckhöhe: halber Druck');
    const res = profileResultants(prof);
    eqv(res.F, 46 * (3 - 1.84) + (46 * 1.84) / 2, 'F = Rechteck + Dreieck');
    const tri = res.parts.find((p) => p.kind === 'tri');
    eqv(tri.y, 3 - 1.84 + 1.84 / 3, 'Dreieck: Schwerpunkt h_s/3 über dem Knick');
    const hy = maxPressure({ method: 'hydro', H: 2, gamma: 25 });
    const ph = pressureProfile(hy, 2, 2.5);
    eqv(pressureAt(ph, 0), 50, 'hydrostatisch: unten γ·H');
    eqv(pressureAt(ph, 2.3), 0, 'über dem Spiegel 0');
    eqv(profileResultants(ph).yR, 2 / 3, 'Dreieck: Resultierende bei H/3');
    const lq = maxPressure({ method: 'liquid', H: 3, gamma: 10, liquid: { level: 2 } });
    eqv(lq.sigma, 20, 'Flüssigkeit: γ·h_F');
    eqv(profileResultants(pressureProfile(lq, 3, 3)).F, 20, 'Flüssigkeit: F = γ·h²/2');
  }));

  groups.push(group('Durchlaufträger', (check, eqv) => {
    const uni = (L) => [{ s: 0, q: 10 }, { s: L, q: 10 }];
    const b1 = solveBeam({ length: 4, supports: [0, 4], load: uni(4), EI: 100 });
    eqv(b1.reactions[0].R, 20, 'Einfeldträger: A = qL/2');
    eqv(b1.Mmax.value, 20, 'Einfeldträger: M = qL²/8');
    eqv(b1.wmax.value, (5 * 10 * 256) / (384 * 100), 'Einfeldträger: w = 5qL⁴/384EI', 1e-4);
    eqv(b1.Mmax.s, 2, 'Feldmoment in der Mitte', 1e-6);
    const b2 = solveBeam({ length: 4, supports: [0, 2, 4], load: uni(4) });
    eqv(b2.reactions[1].R, 25, 'Zweifeldträger: B = 1.25·qL');
    eqv(b2.reactions[0].R, 7.5, 'Zweifeldträger: A = 0.375·qL');
    eqv(b2.Mmin.value, -5, 'Zweifeldträger: M_B = −qL²/8');
    eqv(b2.Vmax.value, 12.5, 'Zweifeldträger: V = 1.25·qL/2');
    const b3 = solveBeam({ length: 3, supports: [0, 1, 2, 3], load: uni(3) });
    eqv(b3.reactions[0].R, 4, 'Dreifeldträger: A = 0.4·qL');
    eqv(b3.reactions[1].R, 11, 'Dreifeldträger: B = 1.1·qL');
    const k = solveBeam({ length: 3, supports: [0, 2], load: uni(3) });
    eqv(k.reactions[1].R, (30 * 1.5) / 2, 'Kragarm: B aus ΣM_A');
    eqv(k.Mmin.value, -5, 'Kragarm: M_B = −q·a²/2');
    const tri = solveBeam({ length: 3, supports: [0, 3], load: [{ s: 0, q: 0 }, { s: 3, q: 6 }] });
    eqv(tri.reactions[0].R, 3, 'Dreieckslast: A = qL/6');
    eqv(tri.reactions[1].R, 6, 'Dreieckslast: B = qL/3');
    eqv(tri.Mmax.value, (6 * 9) / (9 * Math.sqrt(3)), 'Dreieckslast: max M = qL²/(9√3)', 1e-6);
    check(!solveBeam({ length: 3, supports: [1], load: uni(3) }).ok, 'ein Lager: nicht stabil');
    check(!solveBeam({ length: 3, supports: [1, 4], load: uni(3) }).ok, 'Lager ausserhalb: Fehler');
    // ΣR = F für ein Druckbild mit fünf Gurten
    const r = din('F4', 3, { H: 4 });
    const prof = pressureProfile(r, 4, 4.3);
    const bp = solveBeam({ length: 4.3, supports: [0.2, 1.0, 1.9, 2.9, 4.0], load: prof.map((p) => ({ s: p.y, q: p.p })) });
    eqv(bp.reactions.reduce((s, x) => s + x.R, 0), profileResultants(prof).F, 'fünf Gurte: ΣR = F', 1e-6);
  }));

  groups.push(group('Anker und Stützbock', (check, eqv) => {
    const reactions = [{ name: 'A', s: 0.5, R: 40 }, { name: 'B', s: 2.0, R: 60 }];
    const t = tieDesign(reactions, { type: 'dw15', spacingMode: 'calc' });
    eqv(t.aReq, 1.5, 'a_erf = 90/60');
    eqv(t.a, 1.5, 'a = 1.50 m');
    const t2 = tieDesign(reactions, { type: 'dw20', spacingMode: 'calc' });
    eqv(t2.a, 2.65, '160/60 = 2.667 → 2.65 m (abgerundet auf 5 cm)');
    const t3 = tieDesign(reactions, { type: 'custom', F: 100, spacingMode: 'given', spacing: 2 });
    eqv(t3.rows[1].Z, 120, 'Ankerkraft bei a = 2 m');
    eqv(t3.etaMax, 1.2, 'Ausnutzung 120/100');
    check(TIES.dw26.F === 250, '26.5 mm: Muttern und Muffen begrenzen auf 250 kN');
    const b = braceDesign(reactions, { hd: 2.5, b: 2.0, anchorF: 50, spacingMode: 'calc' });
    eqv(b.M, 40 * 0.5 + 60 * 2.0, 'Kippmoment M = ΣR·y');
    eqv(b.Sh, 140 / 2.5, 'S_h = M/h_d');
    eqv(b.S, (56 * Math.hypot(2, 2.5)) / 2, 'S = S_h·L/b');
    eqv(b.Z, 70, 'Z = M/b');
    eqv(b.H, 100, 'H = ΣR');
    eqv(b.e, 0.35, 'e = 50/141.4 = 0.354 → 0.35 m (Anker unter 45°: F_A = H/cos 45°)');
    // Gleichgewicht am Pfosten: ΣM um den Fuss mit S_h
    eqv(b.Sh * b.hd, b.M, 'Pfosten: S_h·h_d = M');
    check(b.anchor.inclined === undefined && b.anchor.phi === 45 && Math.abs(b.anchor.FA - 100 / Math.cos(Math.PI / 4)) < 1e-9, 'ohne Angabe: Anker schräg unter 45° (senkrecht gibt es nicht mehr)');
    // Schräger Anker 45° (MEVA STB): Resultierende flacher → F_A = H/cos φ, Rest drückt auf die Platte
    const bi = braceDesign(reactions, { hd: 2.5, b: 2.0, anchorF: 170, anchorAngle: 45, spacingMode: 'calc' });
    eqv(bi.anchor.alphaF, (Math.atan(70 / 100) * 180) / Math.PI, 'α = arctan(Z/H) = 35.0°');
    eqv(bi.anchor.FA, 100 / Math.cos(Math.PI / 4), 'α ≤ 45°: F_A = H/cos 45° = 141.4');
    eqv(bi.anchor.press, 30, 'Druck auf die Platte H·tan 45° − Z = 30');
    check(bi.anchor.U === undefined, 'keine Umlenkkraft, wenn die Resultierende flacher ist');
    eqv(bi.e, 1.2, 'e = 170/141.4 = 1.202 → 1.20 m');
    eqv(bi.per.FA, 141.421 * 1.2, 'je Bock F_A·e', 0.01);
    // Resultierende steiler → F_A = √(H²+Z²), Umlenkkraft U = 2·F_A·sin(β/2) mit Richtung γ
    const bs = braceDesign(reactions, { hd: 2.5, b: 1.0, anchorF: 180, anchorAngle: 45, spacingMode: 'calc' });
    eqv(bs.Z, 140, 'Z = M/b = 140');
    eqv(bs.anchor.FA, Math.hypot(100, 140), 'α > 45°: F_A = √(100² + 140²)');
    eqv(bs.anchor.U, 2 * Math.hypot(100, 140) * Math.sin(((Math.atan(1.4) * 180) / Math.PI - 45) * Math.PI / 360), 'U = 2·F_A·sin(β/2)');
    eqv(bs.anchor.gamma, (90 - bs.anchor.beta) / 2, 'φ = 45°: γ = (90° − β)/2 wie bei MEVA');
    // unabhängige Probe: Umlenkkraft = F_A · (Richtung oben − Richtung unten), komponentenweise
    const al = Math.atan(1.4);
    eqv(bs.anchor.UH, bs.anchor.FA * (Math.cos(Math.PI / 4) - Math.cos(al)), 'U_H = F_A·(cos φ − cos α)');
    eqv(bs.anchor.UV, bs.anchor.FA * (Math.sin(al) - Math.sin(Math.PI / 4)), 'U_V = F_A·(sin α − sin φ)');
    eqv(bs.eta, bs.per.FA / 180, 'Ausnutzung F_A·e / F_zul');
    // Stütze: Anker aussen, je Anker die halbe Gurtkraft über die breitere Seite
    const c = columnTieDesign(reactions, { type: 'dw15' }, 0.6);
    eqv(c.rows[1].Z, 18, 'Stütze: Z = R·w/2 = 60·0.6/2');
    eqv(c.etaMax, 0.2, 'Stütze: Ausnutzung 18/90');
  }));

  groups.push(group('Anker- und Bockstellen, Gurte automatisch', (check, eqv) => {
    // Stellen gleichmässig über L verteilen: n = ⌈L/a⌉, s abgerundet, Rand r = (L − (n−1)s)/2, Rand + s/2 ≤ a
    const p1 = spreadPoints(16, 1.35);
    check(p1.n === 12, '16 m bei a ≤ 1.35: 12 Stellen');
    eqv(p1.s, 1.33, 's = 1.333 → 1.33 m (1 cm, weil 1.30 den Rand zu breit macht)');
    eqv(p1.r, 0.685, 'Rand r = (16 − 11·1.33)/2');
    check(p1.edge <= 1.35 + 1e-9, 'Einflussbreite am Rand ≤ a');
    const p2 = spreadPoints(12, 1.2);
    check(p2.n === 10, '12 m bei a ≤ 1.20: 10 Stellen');
    eqv(p2.s, 1.2, 's = 1.20 m');
    eqv(p2.r, 0.6, 'Rand r = s/2');
    const p3 = spreadPoints(1, 1.35);
    check(p3.n === 1 && Math.abs(p3.xs[0] - 0.5) < 1e-9, 'kurze Wand: eine Stelle in der Mitte');
    for (const [Lw, a] of [[7.3, 0.9], [25, 1.6], [3.33, 1.05], [10, 1.0]]) {
      const p = spreadPoints(Lw, a);
      const ok = p.xs.every((x, i) => i === 0 || Math.abs(x - p.xs[i - 1] - p.s) < 1e-9) && Math.abs(p.xs[0] - p.r) < 1e-9 && Math.abs(p.xs[p.n - 1] - (Lw - p.r)) < 1e-9;
      check(ok && p.s <= a + 1e-9 && p.edge <= a + 1e-9 && p.r > 0, `L = ${Lw}, a ≤ ${a}: ${p.n} Stellen, s = ${p.s.toFixed(3)}, r = ${p.r.toFixed(3)}`);
    }
    // Gurte automatisch: Enden fest, Abstände nach oben nicht kleiner, keine Zugkraft, nicht schlechter als gleichmässig
    const cases = [
      { name: 'DIN F3, H 3.6 m', model: { pressure: { method: 'din', H: 3.6, rate: { mode: 'direct', v: 2.5 }, din: { cls: 'F3' } } } },
      { name: 'hydrostatisch 3 m', model: { pressure: { method: 'hydro', H: 3.0 } } },
      { name: 'DIN F3, H 6 m', model: { pressure: { method: 'din', H: 6.0, rate: { mode: 'direct', v: 2.5 }, din: { cls: 'F3' } } } },
    ];
    for (const cs of cases) {
      for (const n of [3, 4, 5]) {
        const m = merge(defaultModel(), cs.model);
        m.mode = 'pressure';
        m.system.gurtMode = 'auto';
        m.system.auto = { n, bottom: 0.3, top: 0.4 };
        const fw = computeFormwork(m);
        const ys = fw.gurts;
        const gaps = ys.slice(1).map((y, i) => y - ys[i]);
        check(ys.length === n && Math.abs(ys[0] - 0.3) < 1e-9 && Math.abs(ys[n - 1] - (fw.top - 0.4)) < 1e-9, `${cs.name}, n = ${n}: Enden bei u und top − o`);
        check(gaps.every((g, i) => g >= 0.2 - 1e-9 && (i === 0 || g >= gaps[i - 1] - 1e-9)), `${cs.name}, n = ${n}: Abstände ≥ 0.20 m und nach oben nicht kleiner (${ys.map((y) => y.toFixed(2)).join(' / ')})`);
        check(ys.every((y) => Math.abs(y * 20 - Math.round(y * 20)) < 1e-6) || n === 2, `${cs.name}, n = ${n}: auf 5 cm`);
        check(fw.reactions.every((x) => x.R >= -1e-9), `${cs.name}, n = ${n}: keine Zugkraft im Gurt`);
        const even = ys.map((_, i) => 0.3 + ((fw.top - 0.7) * i) / (n - 1));
        const mEven = merge(m, { system: { gurtMode: 'manual', gurts: even } });
        const fwEven = computeFormwork(mEven);
        const maxR = (x) => Math.max(...x.reactions.map((g) => g.R));
        check(maxR(fw) <= maxR(fwEven) + 1e-6, `${cs.name}, n = ${n}: grösste Gurtkraft ${maxR(fw).toFixed(1)} ≤ gleichmässig ${maxR(fwEven).toFixed(1)} kN/m`);
      }
    }
    const t0 = Date.now();
    const prof = [{ y: 0, p: 60 }, { y: 6, p: 0 }];
    for (let i = 0; i < 20; i++) autoGurts(prof, 6, { n: 8, bottom: 0.3, top: 0.4 });
    check(Date.now() - t0 < 2000, `schnell genug: 20 × 8 Gurte in ${Date.now() - t0} ms`);
    // Wand: Anker je Gurt verteilt; Stütze: 4 Anker je Gurt aussen
    const wall = computeFormwork(exampleModel(EXAMPLES.find((e) => e.id === 'wall-din')));
    check(wall.tieRow.n * wall.gurts.length === wall.tieCount, 'Wand: Anker = Stellen × Gurte');
    check(wall.tieRow.edge <= wall.ties.a + 1e-9, 'Wand: Rand hält den Ankerabstand ein');
    const col = computeFormwork(exampleModel(EXAMPLES.find((e) => e.id === 'column-bucket')));
    check(col.ties.column === true && col.tieCount === 4 * col.gurts.length, 'Stütze: 4 Anker je Gurt');
    const single = computeFormwork(exampleModel(EXAMPLES.find((e) => e.id === 'single-brace')));
    check(single.braceRow.n >= 1 && single.braceRow.edge <= single.brace.e + 1e-9, `einhäuptig: ${single.braceRow.n} Stützböcke, Rand ≤ e`);
    // ungültig: zu viele Gurte für die Höhe, einhäuptige Stütze
    const bad = merge(defaultModel(), { mode: 'pressure', pressure: { method: 'hydro', H: 1.0 }, system: { gurtMode: 'auto', auto: { n: 6, bottom: 0.3, top: 0.4 } } });
    check(validate(bad).some((x) => x.path === 'system.auto.n'), 'zu viele Gurte für die Höhe: Fehler bei n');
    const bad2 = merge(defaultModel(), { mode: 'pressure', pressure: { plan: { kind: 'column', a: 0.4, b: 0.4 } }, system: { kind: 'single' } });
    check(validate(bad2).some((x) => x.path === 'system.kind'), 'einhäuptige Stütze: Fehler');
  }));

  groups.push(group('Bauteilnachweise', (check, eqv) => {
    const m = exampleModel(EXAMPLES.find((e) => e.id === 'wall-members'));
    const r = computeFormwork(m);
    const s = r.members.sheet;
    const qd = 1.5 * r.pressure.sigma;
    eqv(s.M, (qd * 0.35 * 0.35) / 8, 'Schalhaut: M = q·l²/8');
    eqv(s.V, (1.25 * qd * 0.35) / 2, 'Schalhaut: V = 1.25·q·l/2');
    eqv(s.sigmaM, (s.M / (0.021 ** 2 / 6)) / 1000, 'Schalhaut: σ = M/W in N/mm²');
    eqv(s.tau, (1.5 * s.V) / 0.021 / 1000, 'Schalhaut: τ = 1.5·V/A');
    eqv(s.w, (5 * r.pressure.sigma * 0.35 ** 4) / (384 * 6610e3 * (0.021 ** 3 / 12)), 'Schalhaut: w mit E in kN/m²');
    // Musterlösung 4.1 (frei zugänglich): Schalhaut 21 mm, E_d = 81 kN/m², l = 0.23 m
    const Md = (81 * 0.23 ** 2) / 8;
    eqv(Md, 0.5356, 'Musterlösung 4.1: M_d = 0.54 kNm/m', 1e-3);
    eqv((1.25 * 81 * 0.23) / 2, 11.64, 'Musterlösung 4.1: V_d = 11.64 kN/m', 1e-3);
    eqv((1.5 * 11.64375) / 0.021, 831.7, 'Musterlösung 4.1: τ = 831.7 kN/m²', 1e-3);
    // Träger H 20 als Durchlaufträger: Kontrolle gegen eigene Rechnung
    const b = r.members.beam;
    check(b.ok && b.Md > 0 && b.Vd > 0, 'Träger: Schnittgrössen vorhanden');
    eqv(b.R.reduce((x, y) => x + y.R, 0), r.resultants.F * 0.35, 'Träger: ΣR = F·a_T', 1e-6);
    const w = r.members.waler;
    eqv(w.M, (1.5 * r.Rmax * 1.2 ** 2) / 8, 'Gurt: M = q·l²/8 mit l = Ankerabstand');
    const u120 = walerSection('UPN 120');
    eqv(w.tau, (w.V * 1e3 * 2 * u120.S * 1e3) / (2 * u120.I * 1e4 * 14), 'Gurt: τ = V·S/(I·t), 2 UPN 120, Steg 2 × 7 mm');
    eqv(u120.I, 364, 'UPN 120 aus der Profiltabelle: I_y ≈ 364 cm⁴ (DIN 1026-1)', 2e-3);
    eqv(u120.W, 60.7, 'UPN 120: W_y ≈ 60.7 cm³', 2e-3);
    eqv(u120.S, 36.3, 'UPN 120: S_y = W_pl/2 ≈ 36.3 cm³', 2e-3);
    check(u120.s === 7, 'UPN 120: Steg 7 mm');
    eqv(w.sigmaV, Math.hypot(w.sigma, Math.sqrt(3) * w.tau), 'Gurt: σ_v = √(σ² + 3τ²)');
    check(r.members.etaMax < 1, 'Beispiel mit Nachweisen: alles erfüllt');
  }));

  groups.push(group('Schalungsteile unter der Skizze und Grundriss der Bodenplatte', (check, eqv) => {
    // Teile entlang des Lastwegs; Nachweise immer (kein Schalter mehr), links nur Beton, Druck und Gurtlage
    const d = defaultModel();
    const keys = (m) => partSpecs(m).map((x) => x.key).join(',');
    check(keys(d) === 'sheet,beam,waler,tie,flat', `zweihäuptig: Schalhaut, Träger, Gurte, Anker, Ebenheit (${keys(d)})`);
    const ds = cloneModel(d);
    ds.system.kind = 'single';
    check(keys(ds) === 'sheet,beam,waler,frame,slab,flat', `Stützbock: … Stützbock, Anker in der Bodenplatte … (${keys(ds)})`);
    const cards = cardsHtml(ds);
    check(!/membersCard|members\.|system\.brace\.|system\.tie\./.test(cards), 'links keine Teile mehr (Karte Bauteilnachweise entfällt)');
    const ph = partsHtml(ds);
    for (const path of ['members.sheet.type', 'members.beam.type', 'members.beam.spacing', 'members.waler.profile', 'members.waler.count', 'system.brace.frame', 'system.brace.anchor', 'system.brace.count', 'members.wLimit']) check(ph.includes(`data-path="${path}"`), `Teile: Feld ${path}`);
    check(/<optgroup label="HEB">/.test(ph) && /<optgroup label="UPN">/.test(ph), 'Gurtprofil: alle Reihen in einer Liste (optgroup)');
    check(!/NaN|undefined/.test(ph), 'Teile ohne leere Werte');
    check(partsHtml({ ...ds, mode: 'buoyancy' }) === '', 'Auftrieb: keine Schalungsteile');
    const all = computeAll(defaultModel());
    check(!!(all.fw && all.fw.members), 'Vorgabe: Schalhaut, Träger und Gurt immer nachgewiesen');
    const res = partsResults(defaultModel(), all);
    check(['sheet', 'beam', 'waler', 'tie', 'flat'].every((k) => /sch-pill/.test(res[k] || '')), 'Ergebnis je Teil mit Ausnutzung');
    check(/Schalhaut [\d.]+ \+ Träger [\d.]+ \+ Gurt [\d.]+/.test(res.flat), 'Ebenheit: Anteile von Schalhaut, Träger und Gurt angeschrieben');
    check(Object.keys(partsResults(defaultModel(), { issues: [{}] })).length === 0, 'Eingabefehler: keine Ergebnisse');
    // Schalhaut: Katalog setzt die Werte; alte Dateien mit anderen Werten → eigene Werte
    eqv(d.members.sheet.fm, SHEETS.muster21.fm, 'Schalhaut aus dem Katalog: f_m,d');
    const own = normalizeModel({ members: { sheet: { t: 27, fm: 20, fv: 5, E: 7000 } } });
    check(own.members.sheet.type === 'custom' && own.members.sheet.t === 27, 'alte Datei mit eigener Platte: eigene Werte bleiben');
    const same = normalizeModel({ members: { sheet: { t: 21, fm: 18.47, fv: 5.12, E: 6610 } } });
    check(same.members.sheet.type === 'muster21', 'alte Datei mit der Platte der Musterlösung: Katalog');
    const sw = cloneModel(d);
    sw.members.sheet.type = 'custom';
    sw.members.sheet.t = 27;
    syncCatalog(sw, 'members.sheet.type');
    check(sw.members.sheet.t === 27, 'eigene Werte: Dicke bleibt');
    sw.members.sheet.type = 'muster21';
    syncCatalog(sw, 'members.sheet.type');
    check(sw.members.sheet.t === 21, 'zurück auf den Katalog: Werte aus dem Katalog');
    // Platten der Hersteller: f_d = k_mod · f_k / γ_M (0.9, 1.3 wie Doka), E bei 3-SO aus EI
    eqv(SHEETS['doka-3so21'].fm, 20.77, 'Doka 3-SO 21: f_m,d = 0.9 · 30 / 1.3 = 20.77', 1e-3);
    eqv(SHEETS['doka-3so21'].E, 9329, 'Doka 3-SO 21: E = 7.2 / (0.021³/12) = 9329 N/mm²', 1e-3);
    eqv(SHEETS['doka-3so27'].fm, 17.31, 'Doka 3-SO 27: f_m,d = 0.9 · 25 / 1.3 = 17.31', 1e-3);
    eqv(SHEETS['doka-3so27'].E, 8535, 'Doka 3-SO 27: E = 14.0 / (0.027³/12) = 8535 N/mm²', 1e-3);
    eqv(SHEETS['upm-birch21'].fm, 27.28, 'Birke 21: f_m,d = 0.9 · 39.4 / 1.3 = 27.28', 1e-3);
    eqv(SHEETS['upm-birch21'].fv, 1.8, 'Birke 21: Rollschub f_v,d = 0.9 · 2.6 / 1.3 = 1.80', 1e-3);
    const s3 = cloneModel(d);
    s3.members.sheet.type = 'doka-3so21';
    syncCatalog(s3, 'members.sheet.type');
    const a3 = computeAll(s3);
    check(validate(s3).length === 0 && a3.fw.members.sheet.etaV === null && a3.fw.members.sheet.etaM > 0, '3-SO ohne Schubwert: rechenbar, Schub nicht nachgewiesen');
    const sol3 = pressureSolution(s3, a3.fw);
    check(sol3.includes('nicht nachgewiesen') && sol3.includes('k_{mod}'), 'Lösungsweg 3-SO: f_m,d aus f_m,k, Hinweis zum Schub');
    check(/ohne Schubwert/.test(partsResults(s3, a3).sheet), 'Teile: Schalhaut ohne Schubwert gekennzeichnet');
    s3.members.sheet.type = 'custom';
    syncCatalog(s3, 'members.sheet.type');
    check(validate(s3).some((x) => x.path === 'members.sheet.fv'), 'eigene Werte ohne Schubfestigkeit: Eingabe verlangt');
    // Gurtprofil aus der gemeinsamen Liste: Reihe folgt dem Profil
    const wp = cloneModel(d);
    wp.members.waler.profile = 'HEB 140';
    syncCatalog(wp, 'members.waler.profile');
    check(wp.members.waler.family === 'HEB' && wp.members.waler.profile === 'HEB 140', 'Gurtprofil HEB 140 gewählt: Reihe HEB');
    // alle Beispiele: Teile erfüllt (eigene Zahlen, sinnvoll gewählt)
    for (const ex of EXAMPLES.filter((e) => e.model.mode === 'pressure')) {
      const a = computeAll(exampleModel(ex));
      if (a.fw && a.fw.panel) {
        // Rahmenschalung (mit Stützböcken): Element gegen p_zul, Riegel erfüllt
        check(a.fw.panel.eta <= 1 && (!a.fw.panelWaler || Math.max(a.fw.panelWaler.etaM, a.fw.panelWaler.etaV, a.fw.panelWaler.etaVM) <= 1), `${ex.id}: Rahmenelement und Riegel erfüllt`);
        continue;
      }
      check(a.fw && a.fw.members.etaMax <= 1, `${ex.id}: Schalhaut, Träger, Gurt und Ebenheit erfüllt (η = ${a.fw ? a.fw.members.etaMax.toFixed(2) : '–'})`);
    }
    // Grundriss der Bodenplatte: je Bock die Anker, Mass X beim Bock des Herstellers, Bruch bei langen Wänden
    // Beispiel mit Doka Variabel Typ B: Austritt X aus der Zeichnung
    const md = exampleModel(EXAMPLES.find((e) => e.id === 'single-brace'));
    check(md.system.brace.frame === 'doka-variabel-b' && md.system.brace.hd === 2.98 && md.system.brace.b === 1.8, 'Beispiel Stützbock: Doka Variabel Typ B mit h_d und b des Herstellers');
    check(/X = /.test(slabPlanFigure(md, computeAll(md).fw)), 'Bock des Herstellers: Mass X im Grundriss');
    const mb = exampleModel(EXAMPLES.find((e) => e.id === 'single-brace'));
    Object.assign(mb.system.brace, { frame: 'custom', hd: 3.0, b: 2.0 });
    const fb = computeAll(mb).fw;
    const plan = slabPlanFigure(mb, fb);
    const posts = (plan.match(/class="sk-post"/g) || []).length;
    check(posts > 0 && (plan.match(/class="sk-anchor"/g) || []).length === posts * mb.system.brace.count, `Grundriss: je gezeichnetem Bock ${mb.system.brace.count} Anker (${posts} von ${fb.braceRow.n} Böcken, Rest im Bruch)`);
    check(!/X = /.test(plan) && /schematisch/.test(plan), 'eigener Bock: Lage des Ankers schematisch, ohne X');
    check(/L = 10\.00/.test(plan) && /9 × 1\.00 = 9\.00/.test(plan), 'Grundriss: Masskette der Böcke und Länge');
    check(slabPlanFigure(defaultModel(), computeAll(defaultModel()).fw) === '', 'zweihäuptig: kein Grundriss der Bodenplatte');
    const mp = cloneModel(mb);
    mp.system.brace.frame = 'peri-sb-b';
    syncCatalog(mp, 'system.brace.frame');
    mp.system.gurts = [0.3, 1.2, 2.1, 3.0]; // PERI SB-B reicht bis 3.07 m
    const fp = computeAll(mp).fw;
    const pp = slabPlanFigure(mp, fp);
    check(/X = 0\.17/.test(pp) && /s = 0\.23 m/.test(pp), `PERI SB-B: X = 0.17 und Ankerabstand 0.23 m (DW 15) im Grundriss`);
    check((pp.match(/class="sk-break"/g) || []).length === 1, 'Grundriss: lange Wand mit Bruch');
    const visible = (pp.match(/class="sk-post"/g) || []).length;
    check((pp.match(/class="sk-anchor"/g) || []).length === 2 * visible && visible < fp.braceRow.n, `Bruch: je sichtbarem Bock 2 Anker (${visible} von ${fp.braceRow.n})`);
    eqv(frameGap(BRACE_FRAMES['peri-sb-b'], 15), 0.23, 'PERI: Ankerabstand für DW 15');
    const short = cloneModel(mp);
    short.pressure.plan.L = 3;
    const fs3 = computeAll(short).fw;
    const p3 = slabPlanFigure(short, fs3);
    check(!/sk-break/.test(p3) && (p3.match(/class="sk-anchor"/g) || []).length === 2 * fs3.braceRow.n, 'kurze Wand: ohne Bruch, alle Anker');
    check(!/NaN|undefined|Infinity/.test(plan + pp + p3), 'Grundriss ohne leere Werte');
  }));

  groups.push(group('Gurt je Element und Riegel der Hersteller', (check, eqv) => {
    // Doka-Tabelle (Top 50 S. 90–91): Aufteilung ergibt die Riegellänge; Ankerkraft je kN/m wie die Stabrechnung
    check(DOKA_WALER_ROWS.length === 49 && DOKA_WALER_ROWS.every((r) => Math.abs(layoutTies(r[1]).len - r[0]) < 1e-9), 'Doka-Riegel: 49 Zeilen, Summe der Ankeraufteilung = Riegellänge');
    check(dokaWalerRows('Doka WS10 Top50').length === 49 && dokaWalerRows('Doka WU12 Top50').length === 27, 'WS10: 49 Zeilen mit Werten, WU12: 27 (ab 4.50 m und bei 2.25/2.75 m ohne Wert)');
    let worst = 0;
    for (const r of dokaWalerRows('Doka WU12 Top50').concat(dokaWalerRows('Doka WS10 Top50'))) {
      const { xs, len } = layoutTies(r.layout);
      const a = xs.length === 1 ? len : Math.max(...solveBeam({ length: len, supports: xs, load: [{ s: 0, q: 1 }, { s: len, q: 1 }] }).reactions.map((x) => x.R));
      worst = Math.max(worst, Math.abs(r.NR / r.qR / a - 1));
    }
    check(worst < 0.02, `Doka N_R,k / q_R,k = grösste Lagerkraft je kN/m der Stabrechnung (grösste Abweichung ${(worst * 100).toFixed(1)} %)`);
    // PERI SRZ: Wy, Iy nach PERI = 2 × UPN der gemeinsamen Profiltabelle
    for (const [name, prof] of [['PERI SRZ U100', 'UPN 100'], ['PERI SRZ U120', 'UPN 120'], ['PERI SRZ U140', 'UPN 140']]) {
      const c = walerCross(name);
      const u = walerSection(prof);
      check(c && c.n === 2 && near(c.W, 2 * u.W, 0.01) && near(c.I, 2 * u.I, 0.01), `${name}: W = ${c && c.W} cm³, I = ${c && c.I} cm⁴ ≈ 2 × ${prof}`);
    }
    check(walerCross('Doka WS10 Top50') === null, 'Doka-Riegel: keine Querschnittswerte');
    check(evenTies(2.0, 3, 0.25).join('/') === '0.25/1/1.75' && evenTies(1.2, 1, 0.3).join('/') === '0.6', 'Ankerstellen im Riegel: Kragarm c, Felder gleich; ein Anker in der Mitte');
    // Riegel mit zwei Ankern: Kragarm c, Feld s → R = ℓ/2, M = max(c²/2, s²/8 − c²/2), V = max(c, s/2)
    const E = 210000 * 1000 * 728e-8;
    const we = walerElement({ profile: 'UPN 120', count: 2, length: 2.0, ties: 2, edge: 0.3 }, 6.0);
    eqv(we.unit.R[0], 1.0, 'Riegel 2.00 m, c = 0.30: Lagerkraft je kN/m', 1e-6);
    eqv(we.unit.M, 1.4 ** 2 / 8 - 0.3 ** 2 / 2, 'Feldmoment s²/8 − c²/2', 1e-4);
    eqv(we.unit.V, 0.7, 'Querkraft s/2', 1e-6);
    eqv(we.unit.w, (5 * 1.4 ** 4) / (384 * E) - (0.3 ** 2 / 2) * 1.4 ** 2 / (8 * E), 'Durchbiegung in Feldmitte', 1e-3);
    check(we.nE === 3 && we.last === null && near(we.aEff, 1), 'L = 6.00 = 3 × 2.00: kein Ausgleich, a = 1.00 m');
    // Ausgleich: ab ℓ/2 anteilig mit allen Ankern, darunter weniger Anker in gleichem Abstand; keiner trägt mehr als aEff
    const w1 = walerElement({ profile: 'UPN 120', count: 2, length: 2.0, ties: 3, edge: 0.25 }, 7.5);
    check(w1.last && near(w1.last.len, 1.5) && w1.last.n === 3 && w1.last.xs.join('/') === '0.1875/0.75/1.3125', 'Ausgleich 1.50 m ≥ ℓ/2: alle drei Anker anteilig');
    const w2 = walerElement({ profile: 'UPN 120', count: 2, length: 2.0, ties: 3, edge: 0.25 }, 6.5);
    check(w2.last && near(w2.last.len, 0.5) && w2.last.n === 1 && w2.last.xs[0] === 0.25, 'Ausgleich 0.50 m < ℓ/2: ein Anker in der Mitte');
    const row2 = elementTieRow(6.5, w2);
    check(row2.n === 10 && row2.nE === 4 && row2.xs.every((x) => x > 0 && x < 6.5) && row2.joints.join('/') === '2/4/6', 'Ankerstellen: 3 × 3 + 1 = 10, Riegelstösse 2/4/6 m');
    check(w2.aEff >= w2.last.a - 1e-12 && w2.aEff >= Math.max(...w2.unit.R) - 1e-12, 'aEff: grösste Lagerkraft aus Standardriegel und Ausgleich');
    // Rechnung über das Modell: Doka-Riegel
    const md = defaultModel();
    md.system.form = 'girder';
    md.pressure.plan.L = 10;
    md.members.waler.profile = 'Doka WS10 Top50';
    md.members.waler.length = '2.5';
    md.members.waler.layout = '360-890-890-360';
    syncCatalog(md, 'members.waler.profile');
    check(md.members.waler.length === 2.5 && md.members.waler.layout === '360-890-890-360' && md.members.waler.mode === 'element', 'Doka gewählt: Länge als Zahl, Aufteilung bleibt, je Element');
    const ad = computeAll(md);
    check(!ad.issues.length && ad.fw && ad.fw.walerElement && ad.fw.walerElement.doka, 'Doka WS10: rechnet je Element');
    if (ad.fw) {
      const fw = ad.fw;
      eqv(fw.ties.a, 140 / 157, 'Doka: Einflussbreite a = N_R,k / q_R,k', 1e-9);
      eqv(fw.members.waler.eta, fw.Rmax / 157, 'Doka: η = R_max / q_R,k', 1e-9);
      check(fw.tieRow.n === 12 && fw.tieCount === 12 * fw.gurts.length && fw.members.waler.w === 0, 'Doka 4 × 2.50 m mit je 3 Ankern: 12 je Gurt, ohne Riegel-Durchbiegung');
      const sol = pressureSolution(md, fw);
      check(sol.includes('q_{R,k}') && sol.includes('N_{R,k}') && sol.includes('keine Querschnittswerte'), 'Lösungsweg Doka: Riegellast, Ankerkraft, Hinweis ohne Querschnittswerte');
      const pr = partsResults(md, ad);
      check(/q<sub>k<\/sub>\/q<sub>R,k<\/sub>/.test(pr.waler) && /Gurt ohne Wert/.test(pr.flat), 'Ergebnis Doka: Riegellast, Σ w ohne Gurt');
    }
    // Doka nur an der Wand mit Ankern; Riegel nicht länger als die Wand
    const ms = defaultModel();
    ms.system.kind = 'single';
    ms.members.waler.profile = 'Doka WU12 Top50';
    syncCatalog(ms, 'members.waler.profile');
    check(validate(ms).some((i) => i.path === 'members.waler.profile' && /Wand mit Ankern/.test(i.text)), 'Doka-Riegel am Stützbock: Meldung');
    const ml = defaultModel();
    ml.system.form = 'girder';
    ml.pressure.plan.L = 1.5;
    ml.members.waler.mode = 'element';
    check(validate(ml).some((i) => i.path === 'members.waler.length' && /länger als die Wand/.test(i.text)), 'Riegel 2.00 m an 1.50 m Wand: Meldung');
    // PERI: Standardlänge, Rechnung mit W und I nach PERI
    const mp = defaultModel();
    mp.system.form = 'girder';
    mp.members.waler.profile = 'PERI SRZ U100';
    mp.members.waler.mode = 'span';
    syncCatalog(mp, 'members.waler.profile');
    check(mp.members.waler.mode === 'element' && mp.members.waler.length === 1.95 && mp.members.waler.count === 2, 'PERI SRZ U100 gewählt: je Element, nächste Standardlänge 1.95 m, 2 × U');
    const ap = computeAll(mp);
    check(ap.fw && near(ap.fw.members.waler.W, 82.4) && near(ap.fw.members.waler.I, 412), 'PERI: W = 82.4 cm³, I = 412 cm⁴ nach PERI');
    if (ap.fw) {
      const w = ap.fw.members.waler;
      const uw = w.lastGoverns ? w.last.unit : w.unit;
      eqv(w.M, 1.5 * ap.fw.Rmax * uw.M, 'PERI: M_d = γ_F · R_max · M̂', 1e-9);
      const fh = frontFigure(mp, ap.fw);
      check(/Riegel/.test(fh) && !/NaN/.test(fh), 'Ansicht: Kette der Riegel, ohne NaN');
      const sol = pressureSolution(mp, ap.fw);
      check(sol.includes('PERI') && sol.includes('\\hat M') && !sol.includes('NaN'), 'Lösungsweg PERI: Stabrechnung je kN/m');
    }
    // Eingabe: Hersteller in der Liste, Felder je Fall
    const ph = partsHtml(md);
    check(/<optgroup label="Riegel Doka">/.test(ph) && /<optgroup label="Riegel PERI">/.test(ph), 'Gurtprofil: Riegel von PERI und Doka in der Liste');
    check(ph.includes('data-path="members.waler.layout"') && !ph.includes('data-path="members.waler.count"') && !ph.includes('data-path="members.waler.fyk"'), 'Doka: Ankeraufteilung, ohne Anzahl und Stahlwerte');
    const pu = defaultModel();
    pu.system.form = 'girder';
    check(partsHtml(pu).includes('data-path="members.waler.mode"') && !partsHtml(pu).includes('data-path="members.waler.ties"'), 'Walzprofil: Wahl durchgehend / je Element, Anker je Riegel erst je Element');
    pu.system.kind = 'single';
    check(!partsHtml(pu).includes('data-path="members.waler.mode"') && !walerByElement(pu), 'Stützbock: Gurt durchgehend');
  }));

  groups.push(group('Rahmenschalung', (check, eqv) => {
    // Katalog: Werte aus den Unterlagen (Ankerlagen aus den bemassten Elementhöhen)
    for (const [id, pn] of Object.entries(PANELS)) {
      check(DOCS[pn.doc] && /^https:\/\//.test(DOCS[pn.doc].url) && pn.page && pn.quote, `${id}: Unterlage mit Adresse, Seite und Zitat`);
      check(pn.pzul > 0 && pn.a > 0 && pn.w > 0 && pn.heights.every((x) => x.z.every((z) => z > 0 && z < x.h)), `${id}: p_zul, Abstand und Ankerlagen innerhalb der Elemente`);
    }
    eqv(PANELS['doka-framax'].pzul, 60, 'Framax Xlife: p_zul = 60 kN/m² (DIN 18202 Tab. 3 Z. 7)');
    eqv(PANELS['doka-framax80'].pzul, 80, 'Framax Xlife mit Anker 20,0: p_zul = 80 kN/m² (Z. 6)');
    eqv(PANELS['doka-frami'].pzul, 40, 'Frami Xlife: p_zul = 40 kN/m²');
    eqv(PANELS['peri-domino'].pzul, 60, 'DOMINO D 250 Stahl: p_zul = 60 kN/m²');
    const fx = panelStacks(PANELS['doka-framax']);
    const s405 = fx.find((x) => x.id === '2.70+1.35');
    check(s405 && near(s405.h, 4.05) && s405.z.join('/') === '0.575/2.125/3.275', `Framax 2.70 + 1.35 aufgestockt: h = 4.05, Ankerlagen 0.575/2.125/3.275 (${s405 && s405.z.join('/')})`);
    check(!fx.some((x) => x.id === '1.35+2.70'), 'aufgestockt: oben nie das höhere Element');
    check(!fx.some((x) => x.id === '1.35') && fx.every((x) => x.z.length >= 2), 'nur Aufbauten mit mindestens zwei Ankerlagen (1.35 allein fehlt)');
    check(panelStack(PANELS['doka-frami'], 'auto', 1.0).id === '2.70', 'niedrige Wand H = 1.00: Element 2.70 (1.20 allein hat nur eine Ankerlage)');
    check(panelStack(PANELS['doka-framax'], 'auto', 2.4).id === '2.70', 'passend zu H = 2.40: ein Element 2.70');
    check(panelStack(PANELS['doka-frami'], 'auto', 2.4).id === '2.70', 'Frami H = 2.40: lieber ein Element 2.70 als 1.20 + 1.20');
    check(panelStack(PANELS['doka-framax'], 'auto', 3.0).id === '2.70+L0.30', 'passend zu H = 3.00: 2.70 + 0.30 liegend (Doka S. 25)');
    check(panelStack(PANELS['doka-framax'], 'auto', 3.6).id === '2.70+L0.90' && panelStack(PANELS['doka-framax'], 'auto', 3.7).id === '2.70+1.35', 'H = 3.60: 2.70 + 0.90 liegend; H = 3.70: 2.70 + 1.35 stehend');
    // liegende Aufstockung: Ankerlagen und Stellen nach den Zeichnungen der Hersteller
    const l30 = fx.find((x) => x.id === '2.70+L0.30');
    const l90 = fx.find((x) => x.id === '2.70+L0.90');
    check(l30 && l30.z.join('/') === '0.575/2.125' && l30.levels.every((l) => !l.lying), 'Framax 2.70 + 0.30 liegend: liegendes Element ohne Anker (Doka S. 25, 300 cm)');
    check(l90 && near(l90.h, 3.6) && l90.z.join('/') === '0.575/2.125/3.6' && l90.levels.map((l) => l.lying).join() === 'false,false,true', 'Framax 2.70 + 0.90 liegend: Anker an der Oberkante des liegenden Elements (315 bis 360 cm)');
    check(['2.70+L0.45', '2.70+L0.60'].every((id) => fx.some((x) => x.id === id)) && !fx.some((x) => /^1\.35\+L/.test(x.id)), 'Framax: liegend 0.45 und 0.60 auch, nur auf dem Element 2.70');
    const dm = panelStacks(PANELS['peri-domino']);
    const d375 = dm.find((x) => x.id === '2.50+L1.00+L0.25');
    const d500 = dm.find((x) => x.id === '2.50+2.50');
    check(d375 && near(d375.h, 3.75) && d375.z.join('/') === '0.53/1.97/2.5/3.5' && d375.levels.filter((l) => l.lying).length === 2, `DOMINO 2.50 + 1.00 + 0.25 liegend = 3.75 (Bild A13.05): Anker am unteren Rand jedes liegenden Elements (${d375 && d375.z.join('/')})`);
    check(d500 && d500.z.join('/') === '0.53/1.97/3.03/4.47', 'DOMINO 2 × 2.50 = 5.00 (Bild A13.01): jedes Element mit seinen Ankerstellen');
    check(panelStack(PANELS['peri-domino'], 'auto', 3.6).id === '2.50+L1.00+L0.25' && panelStack(PANELS['peri-domino'], 'auto', 4.2).id === '2.50+2.50' && panelStack(PANELS['peri-domino'], 'auto', 5.1) === null, 'DOMINO passend zu H: 3.60 → 3.75, 4.20 → 5.00, 5.10 → keiner');
    check(stackText(l90) === '2.70 m + 0.90 m liegend' && stackText(s405) === '2.70 + 1.35 m', `Aufbau als Text (${stackText(l90)})`);
    const lr = lyingTieRow(10, PANELS['doka-framax'].lying);
    check(lr.xs.slice(0, 4).join('/') === '0.575/2.125/3.275/4.825' && near(lr.a, 1.35), `liegend: zwei Anker je Element an 0.575/2.125, a = 1.35 (${lr.xs.join(', ')})`);
    for (const [id, Lw] of [['doka-framax', 10], ['doka-framax', 6.2], ['peri-domino', 7.3], ['peri-domino', 1.2]]) {
      const ly = PANELS[id].lying;
      const row = lyingTieRow(Lw, ly);
      const cuts = row.xs.map((x, i) => (i < row.xs.length - 1 ? (x + row.xs[i + 1]) / 2 : Lw));
      const trib = Math.max(...row.xs.map((x, i) => cuts[i] - (i ? cuts[i - 1] : 0)));
      check(trib <= ly.len / 2 + 1e-9 && row.xs.every((x, i) => x > 0 && x < Lw && (!i || x > row.xs[i - 1])), `${id}, L = ${Lw}: kein Anker trägt mehr als len/2 (${trib.toFixed(3)} m)`);
    }
    check(panelStack(PANELS['doka-framax'], 'auto', 5) === null && panelStack(PANELS['doka-framax'], 'x', 2) === null, 'zu hoch oder unbekannt: kein Aufbau');
    const tr = panelTieRow(10, 1.35);
    check(tr.n === 9 && tr.xs[0] === 0 && tr.xs[tr.xs.length - 1] === 10 && near(tr.xs[1], 1.35), `Ankerstellen: in jedem Stoss und an beiden Enden (L = 10, w = 1.35: ${tr.n})`);
    check(panelTieRow(1.0, 1.35).n === 2, 'kurze Wand: ein Element, zwei Ankerstellen');
    // Modell: Wahl Träger- oder Rahmenschalung, Anker aus der Unterlage
    const d = defaultModel();
    check(d.system.form === 'girder' && !usesPanel(d), 'Vorgabe: Trägerschalung');
    const m = cloneModel(d);
    m.system.form = 'panel';
    syncCatalog(m, 'system.form');
    check(usesPanel(m) && m.system.tie.type === 'doka15', `Rahmenschalung gewählt: Ankerstab aus der Unterlage (${m.system.tie.type})`);
    m.system.panel.type = 'doka-framax80';
    syncCatalog(m, 'system.panel.type');
    check(m.system.tie.type === 'doka20', 'Framax mit 80 kN/m²: Ankerstab 20,0');
    m.system.panel.type = 'doka-framax';
    syncCatalog(m, 'system.panel.type');
    const ms = cloneModel(m);
    ms.system.kind = 'single';
    const mc = cloneModel(m);
    mc.pressure.plan.kind = 'column';
    check(usesPanel(ms) && !usesPanel(mc), 'Stützbock: Rahmenschalung möglich (Riegel auf Höhe der Ankerlagen); Stütze: immer Trägerschalung');
    const unk = cloneModel(m);
    unk.system.panel.type = 'gibt-es-nicht';
    unk.system.panel.stack = '9.99';
    syncCatalog(unk, 'system.panel.type');
    check(PANELS[unk.system.panel.type] && unk.system.panel.stack === 'auto', 'unbekanntes System oder Aufbau: erstes System, passend zu H');
    const hi = cloneModel(m);
    hi.pressure.H = 4.5;
    check(validate(hi).some((x) => x.path === 'system.panel.stack'), 'Aufbau niedriger als H: Eingabefehler');
    const lo = cloneModel(m);
    lo.system.panel.stack = '1.35+1.35';
    check(validate(lo).some((x) => x.path === 'system.panel.stack'), 'gewählter Aufbau 1.35 + 1.35 bei H = 3.00: Eingabefehler');
    // Rechnung: Ankerlagen = Auflager, kein Nachweis von Schalhaut, Träger, Gurt
    m.pressure.H = 2.7;
    m.pressure.rate = { ...m.pressure.rate, mode: 'direct', v: 1.0 };
    const a = computeAll(m);
    const fw = a.fw;
    check(a.issues.length === 0 && fw.panel && fw.members === null, 'Rahmenschalung: rechenbar, ohne Bauteilnachweise');
    check(fw.gurts.join('/') === '0.575/2.125' && fw.panel.stack.id === '2.70', `Ankerlagen aus dem Element 2.70 (${fw.gurts.join('/')})`);
    eqv(fw.panel.eta, fw.pressure.sigma / 60, 'Ausnutzung = σ_max / p_zul');
    check(fw.panel.eta <= 1 && !messages(m, a).some((x) => x.kind === 'warn'), `σ_max = ${fw.pressure.sigma.toFixed(1)} ≤ 60: keine Warnung`);
    eqv(fw.ties.a, 1.35, 'Ankerabstand = Elementbreite 1.35 m');
    eqv(fw.ties.rows[0].Z, fw.reactions[0].R * 1.35, 'Ankerkraft Z = R · 1.35');
    eqv(fw.reactions.reduce((s, r) => s + r.R, 0), fw.resultants.F, 'Summe der Lagerkräfte = Resultierende', 1e-6);
    check(fw.tieCount === fw.tieRow.n * 2, `Anzahl Anker = Stellen × Ankerlagen (${fw.tieCount})`);
    const keys = partSpecs(m).map((x) => x.key).join(',');
    check(keys === 'panel,tie', `Teile: nur Rahmenelemente und Anker (${keys})`);
    const ph = partsHtml(m);
    check(ph.includes('data-path="system.form"') && ph.includes('data-path="system.panel.type"') && ph.includes('data-path="system.panel.stack"') && !ph.includes('data-path="system.tie.spacing"'), 'Teile: Bauart, System und Aufbau; Ankerabstand nach System');
    check(!/data-path="system\.gurts|data-path="pressure\.top"/.test(cardsHtml(m)), 'links: keine Gurtlage und keine Schalungshöhe');
    const pr = partsResults(m, a);
    check(/sch-pill good/.test(pr.panel) && /≤ p<sub>zul<\/sub> = 60/.test(pr.panel) && !pr.sheet && !pr.beam && !pr.waler, 'Ergebnis: Rahmenelemente mit σ_max ≤ p_zul, keine Schalhaut, Träger, Gurte');
    const sol = pressureSolution(m, fw);
    check(sol.includes('Rahmenschalung') && sol.includes('Elementstoss') && !sol.includes('Biegung der Schalhaut') && !/f_{m,d}/.test(sol), 'Lösungsweg: Rahmenschalung, Anker in den Stössen, kein Schalhautnachweis');
    const fig = pressureFigure(m, fw) + frontFigure(m, fw);
    check(/sk-panel-frame/.test(fig) && !/NaN|undefined|Infinity/.test(fig), 'Skizzen: Rahmenprofil und Elementraster, ohne leere Werte');
    const bfp = beamFigure(m, fw);
    check(/sk-moment-hatch/.test(bfp) && !/sk-defl-line/.test(bfp) && !/NaN|undefined|Infinity/.test(bfp), 'Rahmen: Querkraft und Moment je m, keine Biegelinie (kein EI vom Hersteller)');
    check(!/NaN|undefined/.test(summaryHtml(m, a) + ph + Object.values(pr).join('')), 'Zusammenfassung und Teile ohne leere Werte');
    // zu hoher Druck: Warnung; aufgestockt mit Ankerlage über dem Beton: nur Hinweis
    const hp = cloneModel(m);
    hp.system.panel.type = 'doka-frami';
    syncCatalog(hp, 'system.panel.type');
    hp.pressure.rate.v = 3;
    const ah = computeAll(hp);
    check(ah.fw.panel.eta > 1 && messages(hp, ah).some((x) => x.kind === 'warn' && /p_zul = 40/.test(x.text)) && /sch-pill bad/.test(partsResults(hp, ah).panel) && /> p<sub>zul<\/sub>/.test(partsResults(hp, ah).panel), `Frami bei σ_max = ${ah.fw.pressure.sigma.toFixed(0)} > 40: Warnung`);
    const st = cloneModel(m);
    st.pressure.H = 3.0;
    st.system.panel.stack = '2.70+1.35';
    const as = computeAll(st);
    check(as.fw.gurts.length === 3 && as.fw.reactions[2].R < 0 && messages(st, as).some((x) => x.kind === 'note' && /über dem Betonspiegel/.test(x.text)) && !messages(st, as).some((x) => /negativ/.test(x.text)), 'Ankerlage über dem Beton mit kleinem Zug: Hinweis statt Fehler');
    const ov = cloneModel(m);
    ov.pressure.rate.v = 2.5;
    const ao = computeAll(ov);
    check(ao.fw.ties.etaMax > 1 && messages(ov, ao).some((x) => x.kind === 'warn' && /Anker überlastet/.test(x.text)) && /sch-pill bad">1\d\d %/.test(partsResults(ov, ao).tie), `Anker bei fester Elementbreite überlastet (η = ${ao.fw.ties.etaMax.toFixed(3)}): Warnung, nie „100 %“`);
    check(/sicheren Seite/.test(pressureSolution(m, fw)), 'Lösungsweg: unten ohne Auflager, sichere Seite');
    // Rückverankerung mit Rahmenschalung
    const bk = cloneModel(m);
    bk.system.kind = 'back';
    const ab = computeAll(bk);
    check(usesPanel(bk) && ab.issues.length === 0 && ab.fw.tieRow.panel && near(ab.fw.ties.a, 1.35), 'Rückverankerung: Ankerstellen in den Elementstössen');
    // liegende Aufstockung: eigene Ankerstellen und Einflussbreite ℓ/2 in den liegenden Lagen
    const lf = cloneModel(m);
    lf.pressure.H = 3.3;
    lf.pressure.plan.L = 6;
    lf.pressure.rate.v = 0.6;
    const al = computeAll(lf);
    const fl = al.fw;
    check(al.issues.length === 0 && fl.panel.stack.id === '2.70+L0.60' && fl.gurts.join('/') === '0.575/2.125/3.3', `Framax H = 3.30: 2.70 + 0.60 liegend, Ankerlagen ${fl.gurts.join('/')}`);
    check(fl.lyingRow && fl.lyingRow.n === 5 && fl.tieRow.n === 6 && fl.tieCount === 6 * 2 + 5, `L = 6: stehend 6 je Lage, liegend 5 (0.575/2.125/3.275/4.825/5.425) = ${fl.tieCount} Anker`);
    check(fl.ties.rows[2].own && !fl.ties.rows[0].own && near(fl.ties.rows[2].a, 1.35) && near(fl.ties.rows[2].Z, fl.reactions[2].R * 1.35), 'Framax liegend: a_L = 2.70/2 = 1.35, Z = R · a_L');
    const sl = summaryHtml(lf, al) + pressureSolution(lf, fl);
    check(/0\.60 m liegend/.test(sl) && /a_L/.test(sl) && /n_L = 5/.test(sl) && /6 \\cdot 2 \+ 5 \\cdot 1/.test(sl), 'Ergebnis und Lösungsweg nennen liegendes Element, a_L und n_L');
    const fl3 = frontFigure(lf, fl);
    check((fl3.match(/class="sk-tie"/g) || []).length === 17 && (fl3.match(/sk-panel-lying/g) || []).length === 3 && /Anker liegend/.test(fl3), 'Ansicht: 17 Anker, drei liegende Elemente (6 / 2.70), Kette der liegenden Anker');
    const m30 = cloneModel(lf);
    m30.pressure.H = 3.0;
    const a30 = computeAll(m30);
    check(a30.fw.panel.stack.id === '2.70+L0.30' && a30.fw.gurts.length === 2 && !a30.fw.lyingRow && a30.fw.tieCount === 12 && /ohne eigene Anker/.test(pressureSolution(m30, a30.fw)), 'Framax 2.70 + 0.30 liegend: keine Anker im liegenden Element, Hinweis im Lösungsweg');
    const dl = cloneModel(lf);
    dl.system.panel.type = 'peri-domino';
    syncCatalog(dl, 'system.panel.type');
    dl.pressure.H = 3.7;
    dl.pressure.plan.L = 5;
    const ad = computeAll(dl);
    const fd = ad.fw;
    check(ad.issues.length === 0 && fd.panel.stack.id === '2.50+L1.00+L0.25' && fd.gurts.join('/') === '0.53/1.97/2.5/3.5', `DOMINO H = 3.70: 2.50 + 1.00 + 0.25 liegend (${fd.gurts.join('/')})`);
    check(near(fd.ties.a, 1.0) && near(fd.ties.lying.a, 1.25) && fd.ties.rows.map((x) => x.a).join('/') === '1/1/1.25/1.25', `DOMINO: stehend a = 1.00, liegend a_L = 2.50/2 = 1.25 (${fd.ties.rows.map((x) => x.a).join('/')})`);
    check(fd.lyingRow.n === 4 && fd.tieRow.n === 6 && fd.tieCount === 6 * 2 + 4 * 2, `L = 5: stehend 6, liegend 4 je Lage = ${fd.tieCount} Anker`);
    check(/Ankerabstand<\/span><\/div><div class="schr-hero-val"><strong>1\.00 \/ 1\.25<\/strong><span class="schr-unit">m</.test(summaryHtml(dl, ad)) && /a_\{L,\\text\{erf\}\}/.test(pressureSolution(dl, fd)), 'DOMINO: Ankerabstand „1.00 / 1.25“, a_L,erf im Lösungsweg');
    // Lage mit eigenem Abstand für sich: a_L,erf aus der eigenen Lage, Ausnutzung mit a_L
    const td = tieDesign([{ name: 'A', R: 50 }, { name: 'C', R: 80 }], { spacingMode: 'given', spacing: 1.0, levelA: [1.0, 1.25], levelOwn: [false, true] }, 90);
    check(td.governing.name === 'A' && near(td.aReq, 1.8) && td.lying && near(td.lying.aReq, 90 / 80) && near(td.rows[1].Z, 100) && near(td.etaMax, 100 / 90), `eigene Lage: a_erf = 1.80 (A), a_L,erf = 1.125 (C), Z_C = 80 · 1.25 = 100 > 90 (η = ${td.etaMax.toFixed(3)})`);
    const d5 = cloneModel(dl);
    d5.pressure.H = 4.8;
    check(computeAll(d5).fw.panel.stack.id === '2.50+2.50' && validate(Object.assign(cloneModel(d5), { pressure: { ...d5.pressure, H: 5.2 } })).some((x) => x.path === 'system.panel.stack' && /höchste Aufbau nach der Unterlage ist 5\.00 m/.test(x.text || x.msg || x.de || JSON.stringify(x))), 'DOMINO bis 5.00 m (2 × 2.50), darüber Eingabefehler mit dem höchsten Aufbau');
  }));

  groups.push(group('Eingabe und Lösungsweg in einer Reihenfolge', (check) => {
    // links: Bauteil → Frischbeton (Verfahren, Steiggeschwindigkeit, Kennwerte) → Gurte
    const ids = (m) => [...cardsHtml(m).matchAll(/<section class="card sch-card" id="([^"]+)"/g)].map((x) => x[1]).join(',');
    const paths = (m, id) => {
      const html = cardsHtml(m);
      const i = html.indexOf(`id="${id}"`);
      const part = i < 0 ? '' : html.slice(i, html.indexOf('</section>', i));
      return [...part.matchAll(/data-path="([^"]+)"|<h3 class="sch-sub">([^<]+)/g)].map((x) => x[1] || `#${x[2]}`);
    };
    const d = defaultModel();
    check(ids(d) === 'memberCard,concreteCard,gurtCard', `Karten: Bauteil, Frischbeton, Gurte (${ids(d)})`);
    const mp = paths(d, 'memberCard');
    check(['pressure.plan.kind', 'system.kind', 'pressure.plan.L', 'pressure.plan.d', 'pressure.H', 'pressure.top'].every((x, i) => mp[i] === x), `Bauteil: Bauteil, Bauart, L, d, H, H_S (${mp.join(', ')})`);
    const ow = cloneModel(d);
    ow.pressure.rate.mode = 'output';
    const cp = paths(ow, 'concreteCard');
    const at = (x) => cp.indexOf(x);
    check(at('pressure.method') === 0 && at('#Steiggeschwindigkeit') < at('pressure.rate.Q') && at('pressure.rate.Q') < at('#Beton') && at('#Beton') < at('pressure.din.cls') && at('pressure.din.cls') < at('pressure.gamma'), `Frischbeton: Verfahren, dann Steiggeschwindigkeit, dann Kennwerte wie im Lösungsweg (${cp.join(', ')})`);
    check(paths(ow, 'memberCard').includes('pressure.plan.d') && !cp.includes('pressure.plan.L'), 'Länge und Dicke nur im Bauteil, nicht bei der Steiggeschwindigkeit');
    const hy = cloneModel(d);
    hy.pressure.method = 'hydro';
    check(!paths(hy, 'concreteCard').some((x) => x.startsWith('#')) && paths(hy, 'concreteCard').includes('pressure.gamma'), 'voll hydrostatisch: nur Verfahren und Wichte, keine Zwischentitel');
    const lq = cloneModel(d);
    lq.pressure.method = 'liquid';
    check(/<h2>Flüssigkeit<\/h2>/.test(cardsHtml(lq)) && paths(lq, 'concreteCard').join(',') === 'pressure.method,pressure.liquid.gamma,pressure.liquid.level' && !paths(lq, 'memberCard').includes('pressure.top'), 'Flüssigkeit: Karte „Flüssigkeit“ mit Wichte und Füllhöhe, H ist die Schalungshöhe');
    const co = cloneModel(d);
    co.pressure.plan.kind = 'column';
    check(paths(co, 'memberCard').includes('pressure.plan.a') && !paths(co, 'memberCard').includes('pressure.plan.d'), 'Stütze: Seiten a und b statt L und d');
    const pn = cloneModel(d);
    pn.system.form = 'panel';
    syncCatalog(pn, 'system.form');
    check(ids(pn) === 'memberCard,concreteCard' && /sch-note/.test(cardsHtml(pn)), 'Rahmenschalung: keine Karte Gurte, Hinweis im Bauteil');
    const dz = cloneModel(d);
    dz.pressure.rate.mode = 'direct';
    dz.pressure.plan.d = 0;
    check(validate(dz).some((x) => x.path === 'pressure.plan.d'), 'Wanddicke wird immer geprüft (Skizze zeichnet die Wand)');
    // Lösungsweg: dieselbe Reihenfolge wie die Schalungsteile unter der Skizze
    const order = (m) => {
      const a = computeAll(m);
      return [...pressureSolution(m, a.fw).matchAll(/<span class="sol-num">\d+<\/span>([^<]*)/g)].map((x) => x[1]);
    };
    const pos = (titles, re) => titles.findIndex((x) => re.test(x));
    for (const ex of EXAMPLES.filter((e) => e.model.mode === 'pressure' && !usesPanel(exampleModel(e)))) {
      const t = order(exampleModel(ex));
      const seq = [/Lagerkräfte/, /Schalhaut/, /Träger/, /Gurt$/, /^(Anker|Rückverankerung|Stützbock)/, /Ebenheit/].map((re) => pos(t, re));
      check(seq.every((x, i) => x >= 0 && (i === 0 || x > seq[i - 1])) && seq[5] === t.length - 1, `${ex.id}: Druck → Lagerkräfte → Schalhaut → Träger → Gurt → Anker/Bock → Ebenheit (${t.length} Schritte)`);
    }
    // Rahmenschalung mit Stützböcken: Lagerkräfte → Rahmenelemente → Riegel → Stützbock
    const tb = order(exampleModel(EXAMPLES.find((e) => e.id === 'single-panel')));
    check(pos(tb, /Lagerkräfte/) < pos(tb, /^Rahmenschalung/) && pos(tb, /^Rahmenschalung/) < pos(tb, /^Nachweis Riegel/) && pos(tb, /^Nachweis Riegel/) < pos(tb, /^Stützbock/) && pos(tb, /Schalhaut|Ebenheit/) < 0, `Rahmenschalung mit Stützböcken: Lagerkräfte → Rahmenelemente → Riegel → Stützbock (${tb.join(' · ')})`);
    const tp = order(pn);
    check(pos(tp, /Lagerkräfte/) < pos(tp, /^Rahmenschalung/) && pos(tp, /^Rahmenschalung/) < pos(tp, /^Anker/) && pos(tp, /Schalhaut|Ebenheit/) < 0, 'Rahmenschalung: Lagerkräfte → Rahmenelemente → Anker');
  }));

  groups.push(group('Herstellerkatalog und Rückverankerung', (check, eqv) => {
    // Ankerstäbe und Dübel: massgebend die kleinere Tragkraft
    const f15 = anchorCapacity('fels15');
    check(f15.N === 95 && f15.F === 90 && f15.governs === 'bar', 'Felsanker DW 15: 95 kN, Stab 15 FA begrenzt auf 90 kN');
    const ig = anchorCapacity('ig15');
    check(ig.F === 60 && ig.governs === 'base', 'IG 15 eingeklebt: 60 kN massgebend (Dübel)');
    check(anchorCapacity('fels20').F === 120, 'Felsanker DW 20: 120 kN (Stab 20 FA 160 kN)');
    check(anchorCapacity('loop15').F === 85 && anchorCapacity('cast26').F === 250, 'MEVA STB: Schlaufe DW 15 85 kN, gerade DW 26.5 250 kN je Stab');
    check(TIES.doka15.F === 90 && TIES.doka20.F === 160, 'Doka Ankerstab 15,0 / 20,0: 90 / 160 kN nach DIN 18216 (Ausgabe 03/2022)');
    check(beamValues('doka-xt20').MRd === 10.5 && beamValues('doka-xt20').EI === 585, 'Doka XT20: M_Rd = 1.5 · 7 = 10.5 kNm, EI = 585 kNm²');
    // Träger: Bemessungswert = 1.5 · zulässig
    const vt = beamValues('peri-vt20');
    check(vt.MRd === 7.5 && vt.VRd === 16.5 && vt.EI === 460, 'PERI VT 20: M_Rd = 1.5 · 5 = 7.5 kNm, V_Rd = 16.5 kN, EI = 460 kNm²');
    check(Object.values(BEAMS).every((b) => b.M > 0 && b.Q > 0 && b.EI > 0 && b.h > 0), 'Katalogträger: alle Werte vorhanden');
    // Alte Dateien
    const old = normalizeModel({ members: { waler: { profile: 'U140' } }, system: { brace: { anchorF: 250 } } });
    check(old.members.waler.profile === 'UPN 140' && old.members.waler.family === 'UPN', 'alte Datei: U140 → UPN 140');
    check(old.system.brace.anchor === 'custom', 'alte Datei: eingegebene Tragkraft des Stützbocks bleibt');
    const fam = normalizeModel({ members: { waler: { family: 'HEB', profile: 'UPN 120' } } });
    check(fam.members.waler.profile === 'HEB 120', 'Profil passt sich der Reihe an');
    // Rückverankerung: Ankerabstand aus min(Stab, Dübel)
    const m = exampleModel(EXAMPLES.find((e) => e.id === 'back-rock'));
    check(validate(m).length === 0, 'Beispiel Fels: gültig');
    const r = computeFormwork(m);
    check(r.ok && r.back && r.ties && !r.brace, 'Fels: Anker statt Stützbock');
    eqv(r.ties.F, 90, 'Fels: F_zul = min(90; 95) = 90 kN');
    eqv(r.ties.aReq, 90 / r.Rmax, 'Fels: a_erf = F_zul / R_max');
    check(r.tieCount === r.tieRow.n * r.gurts.length, 'Fels: Anzahl Anker = Stellen × Gurte');
    // Gewinde: passender Stab wird gewählt, sonst Fehler
    const mm = exampleModel(EXAMPLES.find((e) => e.id === 'back-rock'));
    mm.system.back.base = 'fels20';
    syncCatalog(mm, 'system.back.base');
    check(mm.system.tie.type === 'dw20', 'Dübel DW 20 gewählt: Stab 20 FA folgt');
    mm.system.tie.type = 'dw15';
    check(validate(mm).some((x) => x.path === 'system.back.base'), 'Stab Ø 15 im Dübel DW 20: Fehler');
    const col = merge(defaultModel(), { pressure: { plan: { kind: 'column', a: 0.4, b: 0.4 } }, system: { kind: 'back' } });
    check(validate(col).some((x) => x.path === 'system.kind'), 'Rückverankerung bei der Stütze: Fehler');
    // Lösungsweg, Skizze, Eingabe
    const sol = pressureSolution(m, r);
    check(sol.includes('min') && sol.includes('Rückverankerung'), 'Lösungsweg: F_zul = min(Stab; Dübel)');
    const fig = pressureFigure(m, r);
    check(fig.includes('class="sk-rock"') && /<pattern id="skp-hatch-sec-fels"/.test(fig) && fig.includes('class="sk-rock-hatch"'), 'Schraffur: Fels mit eigenem Muster');
    check((fig.match(/class="sk-tie-rod"/g) || []).length === r.gurts.length, 'Schraffur: ein Anker je Gurt bis in den Dübel');
    check(partsHtml(m).includes('data-path="system.back.base"') && !cardsHtml(m).includes('data-path="system.back.base"'), 'Eingabe: Auswahl des Dübels unter der Skizze (Schalungsteile)');
    // Stützböcke der Hersteller: die Ankerkraft der Belastungstabelle folgt aus F_A = F·e/cos 45° (Druckbild
    // hydrostatisch bis p, darüber konstant); b = M/V_k
    for (const [id, fr] of Object.entries(BRACE_FRAMES)) {
      check(fr.Hmax > 0 && fr.count === 2 && fr.angle === 45, `${id}: Höhe, 2 Anker unter 45°`);
      if (!fr.ref) continue;
      const ld = refLoad(fr.ref);
      eqv((ld.F * fr.ref.e) / Math.cos(Math.PI / 4), fr.ref.Z, `${id}: Ankerkraft der Tabelle ${fr.ref.Z} kN nachgerechnet`, 5e-3);
      check(refLever(fr.ref) > 1 && refLever(fr.ref) < 4, `${id}: Hebelarm b = M/V_k plausibel`);
      // Druck am vorderen Fuss: bei 45° V1 = H − V_k (MEVA, Hünnebeck nennen V1)
      if (fr.ref.V1 !== undefined) check(Math.abs(ld.F * fr.ref.e - fr.ref.V - fr.ref.V1) <= 1.01, `${id}: V1 = H − V_k = ${fr.ref.V1} kN nachgerechnet (±1 kN)`);
    }
    {
      const fm = exampleModel(EXAMPLES.find((e) => e.id === 'single-brace'));
      fm.system.brace.frame = 'doka-variabel-b';
      syncCatalog(fm, 'system.brace.frame');
      check(fm.system.brace.b === 1.8 && fm.system.brace.anchorAngle === 45 && fm.system.brace.count === 2, 'Bock gewählt: b = 1.80 m, 2 Anker unter 45°');
      check(validate(fm).length === 0, 'Variabel Typ B bis 4.00 m: H = 4.00 m zulässig');
      fm.system.brace.frame = 'doka-variabel-a';
      check(validate(fm).some((x) => x.path === 'system.brace.frame'), 'Variabel Typ A nur bis 3.25 m: Fehler bei H = 4.00 m');
      fm.system.brace.frame = 'peri-sb-ab';
      check(validate(fm).some((x) => x.path === 'system.brace.frame' && /zu hoch/.test(x.text)), 'PERI SB-A + SB-B (h_d 4.89 m) bei H = 4.00 m: Bock zu hoch');
      fm.system.brace.frame = 'peri-sb-bc';
      fm.pressure.method = 'hydro';
      const all = computeAll(fm);
      check(messages(fm, all).some((x) => /60 kN\/m²/.test(x.text)), 'PERI SB: Warnung über 60 kN/m²');
      check(pressureSolution(fm, all.fw).includes('PERI SB-B + SB-C'), 'Lösungsweg nennt den Bock');
      // PERI nach der Aufbauanleitung nachgezeichnet: Stapel wie Bild B2.01 (Oberkante 8.154 m), b aus der Zeichnung
      {
        const top = (id) => Math.max(...BRACE_FRAMES[id].shape.boxes.map((x) => x[3]));
        eqv(top('peri-sb-a0abc'), 8.154, 'PERI SB-A0 + A + B + C: Oberkante wie Bild B2.01 (±5 mm)', 5e-3 / 8.154);
        for (const [id, fr] of Object.entries(BRACE_FRAMES)) if (fr.shape) check(fr.shape.hd < fr.Hmax && fr.shape.rear > 0.5 && fr.shape.boxes.every((x) => x[0] < x[1] && x[2] < x[3]), `${id}: Umriss plausibel, h_d unter H_max`);
        const fp = exampleModel(EXAMPLES.find((e) => e.id === 'single-brace'));
        fp.system.brace.frame = 'peri-sb-b';
        syncCatalog(fp, 'system.brace.frame');
        fp.system.gurts = [0.3, 1.2, 2.1, 3.0]; // PERI SB-B reicht bis 3.07 m
        fp.system.brace.anchor = 'cast20';
        const rp = computeAll(fp).fw;
        check(fp.system.brace.b === 2.14 && rp.brace.hd === 2.902 && rp.brace.emax === null, 'PERI SB-B: b = 2.14 m und h_d = 2.902 m aus der Zeichnung, keine Tabellengrenze');
        const sp = pressureSolution(fp, rp);
        check(sp.includes('Abstand 35 cm') && sp.includes('TRIO/MAXIMO/DOMINO, X = 17 cm') && sp.includes('nicht frei zugänglich'), 'PERI: Lösungsweg mit Ankerabstand 35 cm (DW 20), Zeichnung und fehlender Tabelle');
        const svgP = pressureFigure(fp, rp);
        check(svgP.includes('sk-brace-shape') && !svgP.includes('NaN') && svgP.includes('X = 0.17'), 'Skizze PERI SB-B nach Zeichnung, X = 0.17');
        check((frontFigure(fp, rp).match(/class="sk-anchor"/g) || []).length === 2 * rp.braceRow.n, 'Ansicht PERI: je Bock zwei Anker');
        // MEVA STB 450: höher als die Schalung, gilt laut Tabelle ab 3.70 m; die Skizze zeigt ihn ganz
        const fmv = exampleModel(EXAMPLES.find((e) => e.id === 'single-brace'));
        fmv.system.brace.frame = 'meva-stb450';
        syncCatalog(fmv, 'system.brace.frame');
        check(validate(fmv).length === 0, 'MEVA STB 450 bei H = 4.00 m (h_d 4.42 m über der Schalung): zulässig');
        const rmv = computeAll(fmv).fw;
        const svgM = pressureFigure(fmv, rmv);
        const hM = +svgM.match(/viewBox="0 0 [\d.]+ ([\d.]+)"/)[1];
        const yMin = Math.min(...[...svgM.matchAll(/class="sk-post" x="[\d.]+" y="([\d.-]+)"/g)].map((x) => +x[1]));
        check(yMin >= 0 && hM > 400 && rmv.brace.emax === 1.35, 'Skizze MEVA STB 450: Bock ganz im Bild, e höchstens 1.35 m');
        fmv.pressure.H = 3.5;
        check(validate(fmv).some((x) => x.path === 'system.brace.frame' && /ab H = 3.70/.test(x.text)), 'MEVA STB 450 bei H = 3.50 m: erst ab 3.70 m');
        // MEVA STB 300: H = 3.30 m mit 50 kN/m² steht nicht in der Tabelle → kleinster Wert und Warnung
        fmv.pressure.H = 3.3;
        fmv.pressure.rate.v = 2;
        fmv.system.gurts = [0.3, 1.3, 2.3, 3.0];
        fmv.system.brace.frame = 'meva-stb300';
        syncCatalog(fmv, 'system.brace.frame');
        const allM = computeAll(fmv);
        check(allM.fw && allM.fw.brace.outside && allM.fw.brace.emax === 1.25 && allM.fw.pressure.sigma > 50 && messages(fmv, allM).some((x) => /bei H = 3\.30 m nur bis 40 kN\/m²/.test(x.text)), 'MEVA STB 300 bei H = 3.30 m und σ = 53 kN/m²: nicht in der Tabelle, Meldung nennt p_max = 40 bei dieser Höhe');
        // RA3 (Prüfrunde 22.12.): p_max des Grenznachweises nach der Tabellenzeile der Höhe – 68.75 nur bis H 2.75 m
        check(framePmax(BRACE_FRAMES['meva-stb300'], 3.3) === 40 && framePmax(BRACE_FRAMES['meva-stb300'], 3.0) === 50 && framePmax(BRACE_FRAMES['meva-stb300'], 2.75) === 68.75 && framePmax(BRACE_FRAMES['meva-stb300'], 2.5) === 68.75 && framePmax(BRACE_FRAMES['hb-sb325'], 3.25) === 60 && framePmax(BRACE_FRAMES['peri-sb-a'], 2.8) === 60, 'p_max je Höhe: MEVA STB 300 40/50/68.75, Hünnebeck 60, PERI ohne Tabelle 60');
        const limP = allM.fw.brace.limit.parts.find((x) => x.kind === 'p');
        check(limP && limP.max === 40 && limP.eta > 1.3 && limP.byH && allM.fw.brace.limit.eta > 1, `MEVA STB 300, H 3.30 m: Grenznachweis gegen 40 kN/m² (η = ${limP && limP.eta.toFixed(2)}), nicht gegen 68.75`);
        check(pressureSolution(fmv, allM.fw).includes('p<sub>max</sub> = 40 kN/m² (Belastungstabelle bei H = 3.30 m)'), 'Lösungsweg nennt p_max mit der Höhe der Tabellenzeile');
        check(frameEmax(BRACE_FRAMES['meva-stb300'], 3.0, 45) === 1.25 && frameEmax(BRACE_FRAMES['meva-stb300'], 2.75, 55) === 1.35 && frameEmax(BRACE_FRAMES['hb-sb325'], 3.0, 45) === 1.27, 'Tabellenzeilen: erste passende Zeile (MEVA 1.25/1.35, Hünnebeck 1.27)');
      }
      // Doka-Bock mit Systemmassen: Skizze bemasst X und a ab der Betonfläche, Anker tritt in X aus
      const fd = exampleModel(EXAMPLES.find((e) => e.id === 'single-brace'));
      fd.system.brace.frame = 'doka-variabel-b';
      syncCatalog(fd, 'system.brace.frame');
      const fwd = computeAll(fd).fw;
      const svgD = pressureFigure(fd, fwd);
      check(!svgD.includes('NaN') && svgD.includes('a = 2.47') && svgD.includes('X = 0.29') && svgD.includes('Doka Abstützbock Variabel'), 'Skizze Doka Variabel: a = 2.47 und X = 0.29 bemasst');
      check(pressureSolution(fd, fwd).includes('X = 0.29 m, a = 2.47 m'), 'Lösungsweg nennt die Systemmasse');
      // nachgezeichneter Bock: Umriss aus der Doka-Zeichnung, h_d aus der Zeichnung, Abstand höchstens wie in der Tabelle
      check(fd.system.brace.hd === 2.98 && fwd.brace.hd === 2.98, 'Variabel Typ B: h_d = 2.98 m aus der Zeichnung');
      check(svgD.includes('sk-brace-shape') && (svgD.match(/class="sk-brace-in"/g) || []).length === 2 && svgD.includes('sk-anchor-set'), 'Skizze: Bock nach Zeichnung mit zwei Streben, Ankerstab mit Platte');
      check(fwd.brace.emax === 1.0 && fwd.brace.e === 1.0 && fwd.brace.limited, 'Variabel Typ B bei H = 4.00 m: e höchstens 1.00 m (Tabelle S. 14)');
      const frontD = frontFigure(fd, fwd);
      check((frontD.match(/class="sk-anchor"/g) || []).length === 2 * fwd.braceRow.n, 'Ansicht: je Bock zwei Anker');
      check(frontD.indexOf('class="sk-post"') > frontD.lastIndexOf('class="sk-steel"'), 'Ansicht von aussen: Bock vor der Longarine (Gurt zwischen Träger und Bock)');
      check(pressureSolution(fd, fwd).includes('Vektorzeichnung des Herstellers'), 'Lösungsweg: Bock nachgezeichnet');
      // eigener Bock mit schwachem Anker: enge Bockstellung wird gemeldet; Anker nach Art in der Platte
      const fw1 = exampleModel(EXAMPLES.find((e) => e.id === 'single-brace'));
      Object.assign(fw1.system.brace, { frame: 'custom', hd: 3.0, b: 2.0 });
      fw1.system.brace.anchor = 'ig15';
      fw1.system.brace.count = 1;
      const all1 = computeAll(fw1);
      check(all1.fw.brace.e < 0.75 && messages(fw1, all1).some((x) => /Sehr enge Bockstellung/.test(x.text)), 'Enger Bockabstand (1 × IG 15): Warnung mit Rat');
      check(pressureFigure(fw1, all1.fw).includes('sk-mortar'), 'Hülse eingeklebt: Bohrloch mit Mörtel gezeichnet');
      fw1.system.brace.anchor = 'loop15';
      check(pressureFigure(fw1, computeAll(fw1).fw).includes('<ellipse class="sk-tie-rod"'), 'Ankerschlaufe gezeichnet');
      const fa = exampleModel(EXAMPLES.find((e) => e.id === 'single-brace'));
      fa.pressure.H = 3;
      fa.system.gurts = [0.3, 1.3, 2.4];
      fa.system.brace.frame = 'doka-al';
      syncCatalog(fa, 'system.brace.frame');
      const fwa = computeAll(fa).fw;
      check(validate(fa).length === 0 && fwa.brace.e === 0.9 && fwa.brace.hd === 1.884 && !pressureFigure(fa, fwa).includes('NaN'), 'Doka AL: e = 0.90 m, h_d = 1.884 m, Skizze ohne Fehler');
      // Prüfrunde: Funde aus dem Review
      const ex = (id) => exampleModel(EXAMPLES.find((e) => e.id === id));
      const pz = ex('single-brace');
      pz.pressure.H = 8;
      pz.system.gurts = [0.3, 2, 4, 6, 7.8];
      pz.system.brace.frame = 'peri-sb-a0abc';
      syncCatalog(pz, 'system.brace.frame');
      pz.system.brace.anchor = 'ed15';
      pz.system.brace.count = 1;
      let crash = false;
      let az;
      try { az = computeAll(pz); } catch { crash = true; }
      check(!crash && az.issues.some((x) => x.path === 'system.brace.anchor' && /unter 5 cm/.test(x.text)), 'Bockabstand unter 5 cm (PERI H = 8 m, 1 × ED 15): Eingabefehler statt Absturz');
      const wz = ex('wall-din');
      wz.system.tie.type = 'custom';
      wz.system.tie.F = 1;
      check(computeAll(wz).issues.some((x) => x.path === 'system.tie.F'), 'Ankerabstand unter 5 cm (eigene Tragkraft 1 kN): Eingabefehler');
      const bz = ex('back-rock');
      bz.system.back.base = 'ed15';
      syncCatalog(bz, 'system.back.base');
      const solB = pressureSolution(bz, computeAll(bz).fw);
      check(solB.includes('Tragkraft F<sub>zul</sub> = 90 kN') && solB.includes('\\min(90.0;\\ 18.3) = 18.3'), 'Rückverankerung: Lösungsweg nennt den Stab mit 90 kN, nicht min(Stab, Dübel)');
      const va = ex('single-brace');
      va.pressure.H = 3;
      va.system.gurts = [0.3, 1.3, 2.4];
      va.system.brace.frame = 'doka-variabel-a';
      syncCatalog(va, 'system.brace.frame');
      check(pressureSolution(va, computeAll(va).fw).includes('\\min(1.50;\\ e_{\\max})'), 'Variabel A, H = 3 m: Lösungsweg zeigt e = min(e_erf; e_max)');
      va.system.brace.spacingMode = 'given';
      va.system.brace.spacing = 0.6;
      check(!messages(va, computeAll(va)).some((x) => /Sehr enge/.test(x.text)), 'vorgegebener Abstand 0.60 m: keine Warnung „sehr enge Bockstellung“');
      const vb = ex('single-brace');
      vb.pressure.H = 2;
      vb.system.gurts = [0.3, 1.5];
      vb.system.brace.frame = 'doka-variabel-b';
      syncCatalog(vb, 'system.brace.frame');
      check(validate(vb).some((x) => x.path === 'system.brace.frame' && /zu hoch/.test(x.text)), 'Variabel B bei H = 2 m: Bock zu hoch für die Schalung');
      vb.pressure.H = NaN;
      check(!validate(vb).some((x) => x.path === 'system.brace.frame' && /bis H =/.test(x.text)), 'leere Höhe: keine zusätzliche Meldung zur Höhengrenze des Bocks');
      const kz = ex('wall-din');
      kz.system.tie.type = 'dw20';
      kz.system.kind = 'back';
      syncCatalog(kz, 'system.kind');
      kz.system.kind = 'double';
      syncCatalog(kz, 'system.kind');
      check(kz.system.tie.type === 'dw20' && kz.system.back.base === 'fels20', 'zweihäuptig → rückverankert → zurück: Ankerstab DW 20 bleibt, Dübel folgt dem Stab');
      const mz = ex('wall-members');
      mz.members.beam.type = 'hb-h20';
      const svgM = memberSectionFigure(mz, computeAll(mz).fw);
      const hM = +svgM.match(/viewBox="0 0 [\d.]+ ([\d.]+)"/)[1];
      check(Math.max(...[...svgM.matchAll(/<text[^>]* y="([\d.]+)"/g)].map((x) => +x[1])) < hM - 4, 'Querschnitt Hünnebeck H 20: Hinweis ganz im Bild');
      const lz = ex('single-brace');
      lz.system.brace.frame = 'custom';
      lz.pressure.H = 0.3;
      lz.system.gurts = [0.05, 0.25];
      lz.system.brace.hd = 0.27;
      const svgL = pressureFigure(lz, computeAll(lz).fw);
      check(Math.min(...[...svgL.matchAll(/ (?:x|x1|x2|cx)="(-?[\d.]+)"/g)].map((x) => +x[1])) > -10, 'Wand 0.30 m hoch: Anker bleibt im Bild');
      setLanguage('en', { store: false });
      const ez = ex('wall-din');
      ez.system.tie.type = 'dw26';
      check(pressureSolution(ez, computeAll(ez).fw).includes('nuts/couplers 26 E'), 'DW 26 englisch: Hinweis zu Muttern übersetzt');
      setLanguage('de', { store: false });
    }
    // Querschnitte Träger und Gurt aus den Datenblättern
    {
      const mm = exampleModel(EXAMPLES.find((e) => e.id === 'wall-members'));
      const svg = memberSectionFigure(mm, computeAll(mm).fw);
      check(!svg.includes('NaN') && svg.includes('UPN 120') && svg.includes('h = 200'), 'Querschnittsskizze: H 20 und 2 × UPN 120 mit Massen');
      check((svg.match(/class="sk-steel" d=/g) || []).length === 2, 'Querschnittsskizze: zwei Gurtprofile');
      mm.members.beam.type = 'peri-gt24';
      mm.members.waler.family = 'HEB';
      mm.members.waler.profile = 'HEB 160';
      mm.members.waler.count = 1;
      const svg2 = memberSectionFigure(mm, computeAll(mm).fw);
      check(!svg2.includes('NaN') && svg2.includes('h = 240') && svg2.includes('HEB 160') && (svg2.match(/class="sk-steel" d=/g) || []).length === 1, 'Querschnittsskizze: GT 24 und ein HEB 160');
    }
    // Stützbock mit Ankern aus dem Katalog
    const sb = exampleModel(EXAMPLES.find((e) => e.id === 'single-brace'));
    const rb = computeFormwork(sb);
    check(rb.brace.anchorF === 180 && rb.brace.count === 2, 'Stützbock: 2 × 90 kN aus dem Katalog');
    sb.system.brace.anchor = 'ig15';
    sb.system.brace.count = 3;
    check(computeFormwork(sb).brace.anchorF === 180, 'Stützbock: 3 × IG 15 eingeklebt = 180 kN');
  }));

  // Rahmenschalung mit Stützböcken: Element an seinen Ankerlagen gelagert, dort Riegel statt Anker, Riegel über den
  // Bockabstand e. Gleiche Lagen wie eine Trägerschalung mit Gurten auf denselben Höhen → gleiche Kräfte
  groups.push(group('Rahmenschalung mit Stützböcken', (check, eqv) => {
    const ex = EXAMPLES.find((e) => e.id === 'single-panel');
    const m = exampleModel(ex, false);
    check(validate(m).length === 0 && usesPanel(m), 'Beispiel „Einhäuptige Rahmenschalung mit Stützbock“ rechenbar');
    const all = computeAll(m);
    const r = all.fw;
    check(!!(r.panel && r.brace && r.panelWaler) && !r.ties && r.members === null, 'Element, Bock und Riegel; keine Anker, keine Schalhaut-/Trägernachweise');
    check(JSON.stringify(r.gurts) === JSON.stringify(r.panel.stack.z), `Riegel auf Höhe der Ankerlagen: ${r.gurts.join(' · ')} m`);
    eqv(r.reactions.reduce((s, q) => s + q.R, 0), r.resultants.F, 'Σ R = Resultierende F', 1e-6);
    check(r.brace.emax && r.brace.e <= r.brace.emax + 1e-9, `Bockabstand e = ${r.brace.e} m ≤ Tabelle ${r.brace.emax} m`);
    eqv(r.panelWaler.l, r.brace.e, 'Riegel gespannt über den Bockabstand');
    // Gegenprobe: Trägerschalung mit Gurten auf denselben Höhen und gleichem Riegelprofil
    const g = cloneModel(m);
    g.system.form = 'girder';
    g.system.gurtMode = 'manual';
    g.system.gurts = [...r.gurts];
    // Trägerschalung: dort zählt auch die Ebenheit, sie kann den Bockabstand verkleinern; zum Vergleich gleiches e
    const rc = computeAll(g).fw;
    check(rc.brace.e <= r.brace.e + 1e-9 && (rc.brace.e === r.brace.e || (rc.brace.byWaler && rc.brace.byWaler.by.includes('flatness'))), `Trägerschalung: e = ${rc.brace.e} m (Ebenheit), Rahmenschalung ${r.brace.e} m`);
    g.system.brace.spacingMode = 'given';
    g.system.brace.spacing = r.brace.e;
    const rg = computeAll(g).fw;
    eqv(rg.brace.M, r.brace.M, 'Kippmoment wie bei Gurten auf gleicher Höhe');
    eqv(rg.brace.e, r.brace.e, 'Bockabstand wie bei Gurten auf gleicher Höhe (vorgegeben)');
    eqv(rg.members.waler.M, r.panelWaler.M, 'Riegelmoment wie der Gurt der Trägerschalung');
    eqv(rg.members.waler.etaVM, r.panelWaler.etaVM, 'Vergleichsspannung wie der Gurt der Trägerschalung');
    // Eingabe, Ergebnis, Lösungsweg
    const keys = partSpecs(m).map((x) => x.key);
    check(keys.join(',') === 'panel,waler,frame,slab', `Schalungsteile: ${keys.join(', ')}`);
    check(/Schalungsart/.test(partsHtml(m)) && /γ<sub>F<\/sub>/.test(partsHtml(m)), 'Schalungsart wählbar, γ_F beim Riegel');
    const pr = partsResults(m, all);
    check(!!(pr.panel && pr.waler && pr.frame && pr.slab), 'Ergebnis je Zeile: Element, Riegel, Bock, Anker');
    for (const lg of ['de', 'en']) {
      setLanguage(lg, { store: false });
      const sol = pressureSolution(m, r, {});
      const sum = summaryHtml(m, all);
      check(!/NaN|undefined/.test(sol + sum) && (lg === 'de' ? /Nachweis Riegel/.test(sol) && /Riegel auf Höhe der Ankerlagen/.test(sol) : /walers at the tie levels/i.test(sol)), `Lösungsweg und Ergebnis (${lg}): Riegelnachweis, keine leeren Werte`);
    }
    setLanguage('de', { store: false });
    // Doka Abstützbock AL nur für Rahmenschalung: an der Trägerschalung ein Hinweis
    const al = cloneModel(m);
    al.system.brace.frame = 'doka-al';
    syncCatalog(al, 'system.brace.frame');
    const alG = cloneModel(al);
    alG.system.form = 'girder';
    alG.system.gurtMode = 'manual';
    alG.system.gurts = [...r.gurts];
    const warnAL = (x) => messages(x, computeAll(x)).some((q) => /nur für Rahmenschalung/.test(q.text));
    check(!warnAL(al) && warnAL(alG), 'Doka AL: Hinweis nur an der Trägerschalung');
    // ohne gültiges Riegelprofil: Eingabefehler statt Absturz
    const bad = cloneModel(m);
    bad.members.waler.profile = 'gibt-es-nicht';
    check(validate(bad).some((x) => x.path === 'members.waler.profile'), 'Riegelprofil geprüft');
    // Gurt bzw. Riegel über dem Bock ist nicht angeschlossen (Fehlerbild 11.12.: DOMINO 5.00 m mit Variabel Typ B,
    // Riegel D bei 4.47 m, Bock bis 3.51 m): Eingabefehler mit passenden Böcken statt stiller Kraft im Bock
    eqv(frameReach(BRACE_FRAMES['doka-variabel-b']), 3.511, 'Variabel Typ B: Oberkante 3.51 m');
    check(frameReach(BRACE_FRAMES['doka-universal-a']) === null, 'Bock ohne Umriss: keine Oberkante, keine Prüfung');
    const dm = cloneModel(m);
    dm.pressure.H = 4.0;
    dm.pressure.plan.L = 10;
    dm.system.panel.type = 'peri-domino';
    syncCatalog(dm, 'system.panel.type');
    dm.system.panel.stack = 'auto';
    dm.system.brace.frame = 'doka-variabel-b';
    syncCatalog(dm, 'system.brace.frame');
    const dIss = validate(dm).filter((x) => x.path === 'system.brace.frame');
    check(dIss.length === 1 && /4\.47 m/.test(dIss[0].text) && /3\.51 m/.test(dIss[0].text) && /MEVA STB 450/.test(dIss[0].text), `DOMINO 5.00 m an Variabel B: „Bock zu niedrig“ mit passendem Bock (${dIss.length ? dIss[0].text.slice(0, 60) : '–'})`);
    dm.system.brace.frame = 'meva-stb450';
    syncCatalog(dm, 'system.brace.frame');
    const dOk = computeAll(dm);
    check(validate(dm).length === 0 && Math.max(...dOk.fw.gurts) <= frameReach(BRACE_FRAMES['meva-stb450']), 'DOMINO 5.00 m an MEVA STB 450: alle Riegel am Bock');
    // Trägerschalung: von Hand gelegter Gurt über dem Bock am Gurt gemeldet, automatisch gelegter an o
    const gb = exampleModel(EXAMPLES.find((e) => e.id === 'single-brace'));
    check(validate(gb).length === 0 && Math.max(...gb.system.gurts) <= 3.511, 'Beispiel Stützbock: oberster Gurt 3.50 m unter der Oberkante des Bocks');
    gb.system.gurts = [0.3, 1.4, 2.5, 3.6];
    check(validate(gb).some((x) => x.path === 'system.gurts.3' && /über dem Bock/.test(x.text)), 'Gurt bei 3.60 m über Variabel B: Eingabefehler am Gurt');
    gb.system.gurtMode = 'auto';
    Object.assign(gb.system.auto, { n: 4, bottom: 0.3, top: 0.2 });
    check(validate(gb).some((x) => x.path === 'system.auto.top' && /o mindestens 0\.49 m/.test(x.text)), 'Gurte automatisch: oberster über dem Bock → o mindestens 0.49 m');
    gb.system.auto.top = 0.5;
    check(validate(gb).length === 0, 'o = 0.50 m: oberster Gurt 3.50 m, angeschlossen');
    const gs = pressureSolution(gb, computeAll(gb).fw);
    check(/Oberkante des Bocks 3\.51 m/.test(gs), 'Lösungsweg: oberster Gurt gegen Oberkante des Bocks');
    // Riegel über dem Betonspiegel mit kleinem Zug: Hinweis für Riegel, nicht für Anker
    const lo = cloneModel(m);
    lo.pressure.H = 1.5;
    const loA = computeAll(lo);
    const loN = messages(lo, loA).find((x) => /Betonspiegel/.test(x.text));
    check(loA.fw.reactions.some((q) => q.R < 0) && loN && /Riegel/.test(loN.text) && !/Anker trotzdem/.test(loN.text), 'Riegel über dem Betonspiegel: Hinweis für Riegel und Bock');
  }));

  groups.push(group('Breitbild (wie StatiCulator Web)', (check) => {
    const near = (a, b) => Number.isFinite(a) && Math.abs(a - b) < 1e-9;
    const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
    check(WIDE_KEY === 'schaler-wide' && SPLIT_KEY === 'schaler-wide-split', 'Eigene Schlüssel im Speicher (gleich wie im Skript im Kopf von index.html)');
  check(SPLIT_MIN === 0.25 && SPLIT_MAX === 0.75 && SPLIT_DEFAULT === 0.5, 'Grenzen 25 % und 75 %, Standard halb und halb (gleich wie im Skript im Kopf von index.html)');
  check([null, undefined, '', 'abc', true, NaN, Infinity, 0, 0.2499, 0.7501, 1, -0.5].every((v) => splitValue(v) === null),
    'Ungültige gespeicherte Anteile (leer, Text, ausserhalb 25–75 %) gelten als Standard');
  check(splitValue('0.25') === 0.25 && splitValue(0.75) === 0.75 && splitValue('0.412') === 0.412, 'Gültige Anteile, auch als Text aus dem Speicher, bleiben genau');
  check(clampSplit(0.1) === SPLIT_MIN && clampSplit(0.9) === SPLIT_MAX && clampSplit(0.4) === 0.4 && clampSplit(-Infinity) === SPLIT_MIN,
    'Begrenzen auf 25–75 %');
  const shares = splitShares(0.4);
  check(shares && shares.sketch === '40.0fr' && shares.results === '60.0fr' && splitShares('x') === null && splitShares(0.8) === null,
    'Spaltenanteile 40.0fr / 60.0fr (Summe über 1fr), ungültig: keine');
  // Raster 1000 CSS-px ab x = 500: Griff mittig unter dem Zeiger, Platz für die Spalten 1000 − 20 − 2·6
  check(SPLIT_GRIP === 20 && SPLIT_GAP === 6, 'Griff 20 px, Abstände je 6 px (wie StatiCulator und css/schaler.css)');
  check(splitRatioAt(500 + 16 + 484, { left: 500, width: 1000, cssWidth: 1000 }) === 0.5, 'Griffmitte 16 px nach dem Ende der Skizze, Platz 968 px: halb und halb');
  const avail = 1000 - SPLIT_GRIP - 2 * SPLIT_GAP;
  const at = (r, zoom = 1) => 500 + (SPLIT_GRIP / 2 + SPLIT_GAP + r * avail) * zoom;
  check(near(splitRatioAt(at(0.5), { left: 500, width: 1000, cssWidth: 1000 }), 0.5)
    && near(splitRatioAt(at(0.62), { left: 500, width: 1000, cssWidth: 1000 }), 0.62),
    'Zeiger auf dem Griff: Anteil 50 % bzw. 62 %');
  check(near(splitRatioAt(at(0.4, 1.2), { left: 500, width: 1200, cssWidth: 1000 }), 0.4), 'Mit Schrift-Zoom 120 %: Anteil aus CSS-Pixeln (40 %)');
  check(splitRatioAt(0, { left: 500, width: 1000, cssWidth: 1000 }) === SPLIT_MIN && splitRatioAt(5000, { left: 500, width: 1000, cssWidth: 1000 }) === SPLIT_MAX,
    'Zeiger weit links oder rechts: 25 % bzw. 75 %');
  check(splitRatioAt(700, { left: 500, width: 0, cssWidth: 0 }) === SPLIT_DEFAULT, 'Raster ohne Breite (ausgeblendet): Standard');
  check(stepSplit(null, 1) === 0.53 && stepSplit(null, -1) === 0.47 && stepSplit('0.6', 1) === 0.63, 'Pfeiltasten: 3 % je Schritt, ohne gespeicherten Anteil ab 50 %');
  let r = SPLIT_DEFAULT;
  for (let i = 0; i < 3; i++) r = stepSplit(r, 1);
  check(r === 0.59, `Drei Schritte nach rechts: genau 0.59 (ohne Rundungsreste, ${r})`);
  check(stepSplit(0.74, 1) === SPLIT_MAX && stepSplit(0.26, -1) === SPLIT_MIN && stepSplit(SPLIT_MAX, 1) === SPLIT_MAX, 'Pfeiltasten bleiben in 25–75 %');
  // Spielraum (Prüfrunde: bei 1400 px bewegte der Griff die Skizze nur von 480 auf 482 px)
  check(SKETCH_MIN === 480 && RESULTS_MIN === 400 && SPLIT_PLAY_MIN === 60, 'Mindestbreiten 480 und 400 px (wie css/schaler.css), Griff erst ab 60 px Spielraum');
  check(splitPlay(480 + 402 + SPLIT_GRIP + 2 * SPLIT_GAP) === 2 && splitPlay(1014) === 102 && splitPlay(800) === 0 && splitPlay(NaN) === 0,
    'Spielraum: 1400 px Fenster (Raster 914 px) 2 px – gesperrt; 1500 px (1014 px) 102 px');
  check(shownSplit(480, 402) === 0.544 && shownSplit(582, 400) === 0.593 && shownSplit(100, 900) === SPLIT_MIN && shownSplit(0, 400) === null && shownSplit(500, undefined) === null,
    'Anteil für aria-valuenow aus den gezeigten Spaltenbreiten (480/402: 54 %), begrenzt auf 25–75 %');
  check(stepSplit(shownSplit(582, 400), -1) === 0.563, 'Pfeiltaste vom gezeigten Anteil aus: steht die Skizze an der Grenze (59 %), wirkt schon der erste Schritt zurück');
  // Grenzen für Griff und Tasten aus den Mindestbreiten (Prüfrunde 2: Ende und Pfeiltasten liefen ins Leere)
  const b1014 = splitBounds(1014);
  check(b1014.min === 0.489 && b1014.max === 0.593, `Raster 1014 px: Griff zwischen 48.9 und 59.3 % (${b1014.min}–${b1014.max}), wie die Mindestbreiten 480 und 400 px`);
  const b2000 = splitBounds(2000);
  check(b2000.min === SPLIT_MIN && b2000.max === SPLIT_MAX, `Breites Raster (2000 px): die festen Grenzen 25–75 % (${b2000.min}–${b2000.max})`);
  const b800 = splitBounds(800);
  check(b800.min === b800.max && b800.min === 0.552, `Zu schmal für beide Mindestbreiten (800 px): beide Grenzen in der Mitte (${b800.min})`);
  check(same(splitBounds(0), { min: SPLIT_MIN, max: SPLIT_MAX }) && same(splitBounds(NaN), { min: SPLIT_MIN, max: SPLIT_MAX }), 'Raster ohne Breite: feste Grenzen');
  check(clampToBounds(0.3, b1014) === 0.489 && clampToBounds(0.7, b1014) === 0.593 && clampToBounds(0.55, b1014) === 0.55, 'Pfeiltasten und Ende bleiben in den Grenzen des Rasters');
  }));

  groups.push(group('Auftrieb', (check, eqv) => {
    eqv(itemVolume({ kind: 'pipe', D: 0.2, l: 2, n: 3 }).V, ((Math.PI * 0.04) / 4) * 6, 'Rohr: V = π·D²/4·l·n');
    eqv(itemVolume({ kind: 'rect', b: 0.5, h: 0.4, l: 2, n: 1 }).V, 0.4, 'Rechteck: V = b·h·l');
    const r = computeBuoyancy({ gamma: 10, gammaA: 1.5, gammaG: 0.9, items: [{ kind: 'volume', V: 0.2, n: 2, g: 1, gUnit: 'kN' }], holder: { on: true, F: 1 } });
    eqv(r.FA, 4, 'F_A = γ·V');
    eqv(r.G, 2, 'G = g·n');
    eqv(r.res, 1.5 * 4 - 0.9 * 2, 'F_res = γ_A·F_A − γ_G·G');
    check(r.holder.count === 5, 'Halterungen: 4.2/1 → 5');
    const k = computeBuoyancy({ gamma: 10, gammaA: 1, gammaG: 1, items: [{ kind: 'pipe', D: 0.1, l: 1, n: 1, g: 100, gUnit: 'kg' }], holder: { on: false, F: 1 } });
    check(!k.floats, 'schweres Rohr: schwimmt nicht auf');
    eqv(k.G, 0.981, 'kg/m → kN/m mit 9.81');
  }));

  groups.push(group('Modell und Datei', (check) => {
    const m = defaultModel();
    check(validate(m).length === 0, 'Vorgabe ist rechenbar');
    const back = fromFile(toFile(m));
    check(JSON.stringify(back) === JSON.stringify(m), 'Datei: Speichern und Öffnen ergeben dasselbe');
    const bad = merge(defaultModel(), { pressure: { H: -1 } });
    check(validate(bad).some((x) => x.path === 'pressure.H'), 'negative Höhe erkannt');
    const one = merge(defaultModel(), { system: { gurts: [1] } });
    check(validate(one).some((x) => x.path === 'system.gurts'), 'ein Gurt: Fehler');
    const out = merge(defaultModel(), { system: { gurts: [0.5, 9] } });
    check(validate(out).length > 0, 'Gurt über der Schalung: Fehler');
    const n = normalizeModel({ pressure: { method: 'xyz', din: { cls: 'F9' } } });
    check(n.pressure.method === 'din' && n.pressure.din.cls === 'F3', 'unbekannte Werte: Vorgabe');
    const old = normalizeModel({ view: { style: 'simple' }, pressure: { H: 3 } });
    check(old.pressure.H === 3 && old.view === undefined && validate(old).length === 0, 'alte Datei mit Zeichenstil „Einfach“: lädt, Stil entfällt');
    let threw = false;
    try { fromFile('{"kind":"other"}'); } catch { threw = true; }
    check(threw, 'fremde Datei abgelehnt');
    // Link kopieren: #m= mit der ganzen Eingabe, auch Umlaute und Graben
    const ex = merge(defaultModel(), { mode: 'trench', title: 'Grabenwand Süd – Lage ä/ö/ü', name: 'Zoë' });
    const code = toLink(ex);
    check(/^[A-Za-z0-9_-]+$/.test(code) && JSON.stringify(fromLink(code)) === JSON.stringify(normalizeModel(ex)), 'Link: Kopieren und Öffnen ergeben dasselbe (Base64url, Umlaute)');
    let badLink = false;
    try { fromLink('kaputt!!'); } catch { badLink = true; }
    check(badLink, 'Link ohne gültige Eingabe abgelehnt');
  }));

  // Skizzen des Schalungsdrucks im Stil der Wahl (sketch-style.js, figure.js): alle fünf Stile, Bauteile im Schnitt
  groups.push(group('Schalungsdruck: Skizzen in allen Stilen', (check) => {
    const before = fwStyleNow();
    const exm = (id) => exampleModel(EXAMPLES.find((e) => e.id === id));
    const figsOf = (m) => {
      const all = computeAll(m);
      if (all.buoy) return { buoy: buoyancyFigure(m, all.buoy) };
      return { sec: pressureFigure(m, all.fw), beam: beamFigure(m, all.fw), front: frontFigure(m, all.fw), slab: all.fw.brace ? slabPlanFigure(m, all.fw) : '', mem: all.fw.members ? memberSectionFigure(m, all.fw) : '' };
    };
    const plain = (svg) => [...svg.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)].map((x) => x[1].replace(/<[^>]+>/g, '').replace(/​/g, '')).join('|');
    const ids = EXAMPLES.filter((e) => !/^trench/.test(e.id)).map((e) => e.id);
    for (const lang of ['de', 'en']) {
      setLanguage(lang, { store: false });
      const base = {};
      for (const style of FW_STYLES) {
        setFwStyle(style, { store: false });
        const paper = ['book', 'sepia', 'accent'].includes(style);
        let ok = true;
        let same = true;
        let cls = true;
        let dims = true;
        let pats = true;
        for (const id of ids) {
          for (const [k, svg] of Object.entries(figsOf(exm(id)))) {
            if (!svg) continue;
            if (!/^<svg[\s\S]*<\/svg>$/.test(svg) || /NaN|undefined|Infinity/.test(svg)) ok = false;
            const key = `${id} ${k}`;
            if (base[key] === undefined) base[key] = plain(svg);
            else if (base[key] !== plain(svg)) same = false;
            if (!svg.includes(`sk-fw sk-st-${style} `) || /sk-paperstyle/.test(svg) !== paper || /class="sk-paper-bg"/.test(svg) !== paper) cls = false;
            // Papierstile: Masse mit eigenen Klassen (bleiben im dunklen Farbschema dunkel auf Papier)
            if (/class="(?:dim|skd)-text"/.test(svg) !== (k !== 'buoy' && k !== 'beam') || new RegExp(`class="${paper ? 'dim' : 'skd'}-`).test(svg)) dims = false;
            if (/<pattern /.test(svg) === (style === 'simple')) pats = false;
          }
        }
        check(ok, `${style} (${lang}): alle Skizzen der Beispiele ohne leere Werte`);
        check(same, `${style} (${lang}): Texte und Zahlen wie im ersten Stil (der Stil ändert nur die Zeichnung)`);
        check(cls && dims, `${style} (${lang}): Klassen des Stils, ${paper ? 'Papier mit eigenen Massklassen' : 'Masse mit dim-*'}`);
        check(pats, `${style} (${lang}): ${style === 'simple' ? 'Farbflächen ohne Muster' : 'Materialschraffuren als Muster'}`);
      }
    }
    setLanguage('de', { store: false });
    setFwStyle('hatch', { store: false });
    {
      // Schnitt der Trägerschalung: je Gurt und Seite zwei U, Anker im Hüllrohr mit Platte und Flügelmutter
      const m = exm('wall-din');
      const fw = computeAll(m).fw;
      const sec = pressureFigure(m, fw);
      const n = fw.reactions.length;
      check((sec.match(/<path class="sk-steel" d=/g) || []).length === 4 * n, `Schnitt: je Gurt und Seite zwei U-Profile (${4 * n})`);
      check((sec.match(/class="sk-steel-wing"/g) || []).length === 2 * n && (sec.match(/class="sk-tie-hid"/g) || []).length === 2 * n, 'Schnitt: Flügelmutter beidseits, Ankerstab hinter dem Träger verdeckt');
      check((sec.match(/class="sk-mortar"/g) || []).length === 3 * n && /class="sk-conc-edge"/.test(sec), 'Schnitt: Hüllrohr mit zwei Konen je Anker, Betonkante als Schnittkante');
      check(/skp-hatch-sec-beton/.test(sec) && /skp-hatch-sec-bestand/.test(sec) && /skp-hatch-sec-holzv/.test(sec) && /skp-hatch-sec-f-load-0/.test(sec), 'Schnitt: Frischbeton, Bodenplatte (Bestand), Holz längs und Druckbild mit eigenem Muster');
      const front = frontFigure(m, fw);
      check((front.match(/class="sk-axis"/g) || []).length >= n + 2 && (front.match(/class="sk-steel"/g) || []).length % (2 * n) === 0, 'Ansicht: Achsen der Ankerlagen und Ankerstellen, je Gurt zwei U');
      m.members.beam.spacing = 0.5;
      check(/class="sk-hidden"/.test(frontFigure(m, computeAll(m).fw)), 'Ansicht: Träger hinter dem Gurt als verdeckte Kanten');
    }
    {
      // Gitterträger im Längsschnitt, Einzelprofil als Gurt
      const m = exm('wall-es');
      const sec = pressureFigure(m, computeAll(m).fw);
      check(/class="sk-wood-in"/.test(sec), 'Schnitt GT 24: Gitterstreben zwischen den Gurten');
      const mh = exm('wall-members');
      mh.members.waler.family = 'HEB';
      mh.members.waler.profile = 'HEB 160';
      mh.members.waler.count = 1;
      const fh = computeAll(mh).fw;
      check((pressureFigure(mh, fh).match(/<path class="sk-steel" d=/g) || []).length === 2 * fh.reactions.length, 'Schnitt: ein HEB je Gurt und Seite');
      // Querschnitt: U mit Flanschneigung und Rundungen (viele Stützpunkte), Holzgurte mit Jahresringen
      const mem = memberSectionFigure(exm('wall-members'), computeAll(exm('wall-members')).fw);
      const dU = (/<path class="sk-steel" d="([^"]+)"/.exec(mem) || [])[1] || '';
      check(dU.split('L').length > 20 && /skp-hatch-mem-holzq/.test(mem) && /class="sk-steel-wing"/.test(mem), 'Querschnitt: U mit Rundungen, Holz mit Jahresringen, Flügelmutter');
    }
    {
      // Stützbock: Dreiecksrahmen ohne Zeichnung des Herstellers, senkrechter Anker in der Platte
      const m = exm('single-brace');
      m.system.brace.frame = 'custom';
      syncCatalog(m, 'system.brace.frame');
      const fw = computeAll(m).fw;
      const sec = pressureFigure(m, fw);
      check(/class="sk-brace-h"/.test(sec) && !/sk-brace-shape/.test(sec) && (sec.match(/class="sk-brace-in"/g) || []).length >= 3 && (sec.match(/class="sk-post"/g) || []).length === 3, 'eigener Bock: Stiel, Fussträger, Fussplatte, Strebe mit Füllstäben und Spindel');
      check(/sk-anchor-set/.test(sec) && (sec.match(/class="sk-bolt"/g) || []).length === fw.reactions.length, 'eigener Bock: Anker in der Platte, Anschluss an jeden Gurt');
      const slab = slabPlanFigure(m, fw);
      check((slab.match(/class="sk-axis"/g) || []).length === (slab.match(/class="sk-post"/g) || []).length, 'Grundriss: Achse je Bock');
    }
    {
      // Stützböcke ohne lose Teile: jedes Stabende sitzt im Profil, auf einem Stab, auf der Platte oder in einem
      // Knotenblech; alle Teile hängen bis zum Boden zusammen; die Ankerplatte liegt auf einer Konsole am Bock
      const shapes = Object.entries(BRACE_FRAMES).filter(([, fr]) => fr.shape).map(([id, fr]) => [id, fr.shape, 45, 0, true]);
      shapes.push(['Dreiecksrahmen 45°', genericFrame(4, 2.9, 2.2, 1, 45), 45, 0.06, false], ['Dreiecksrahmen senkrecht', genericFrame(4, 2.9, 2.2, 1, 90), 90, 0.21, false], ['Dreiecksrahmen niedrig', genericFrame(1.2, 0.8, 0.8, 0.6, 45), 45, 0.036, false], ['Dreiecksrahmen 60°', genericFrame(3, 2, 1.5, 0.8, 60), 60, 0.05, false]);
      let ends = true;
      let whole = true;
      let seats = true;
      let feet = true;
      const bad = [];
      for (const [id, shp, phi, x0, waler] of shapes) {
        const J = braceJoints(shp);
        const okEnds = J.ends.length === 2 * shp.bars.length && J.ends.every((e) => ['box', 'bar', 'ground'].includes(e.on) || (e.on === 'gusset' && e.dist < 0.3 && insideFrame(shp, e.q[0], e.q[1], 0.005)));
        const okFeet = J.feet.some((q) => Math.abs(q.x - shp.rear) < 0.13) || shp.boxes.some((b) => b[2] <= 0.005 && b[1] >= shp.rear - 0.13 && b[0] <= shp.rear + 0.13);
        const st = anchorSeat(shp, phi, { x0, waler });
        // Konsole: Auflagefläche (zwei Punkte) senkrecht zum Stab bei ts ≤ plate, die übrigen Ecken auf dem Bock
        const ph = (phi * Math.PI) / 180;
        const face = st.pts.length >= 3 ? Math.abs((st.pts[1][0] - st.pts[0][0]) * Math.cos(ph) + (st.pts[1][1] - st.pts[0][1]) * Math.sin(ph)) : 1;
        const okSeat = st.fixed && face < 1e-9 && st.ts <= shp.plate + 1e-9 && st.ts > 0 && st.pts.slice(2).every((p) => insideFrame(shp, p[0], p[1], 0.004));
        if (!okEnds) ends = false;
        if (J.loose.length) whole = false;
        if (!okSeat) seats = false;
        if (!okFeet) feet = false;
        if (!okEnds || J.loose.length || !okSeat || !okFeet) bad.push(id);
      }
      check(ends, `Böcke: jedes Stabende im Profil, auf einem Stab, auf der Platte oder im Knotenblech (${shapes.length} Böcke)${bad.length ? ` – ${bad.join(', ')}` : ''}`);
      check(whole, 'Böcke: alle Profile und Stäbe hängen bis zur Bodenplatte zusammen (kein loses Teil)');
      check(seats, 'Böcke: Ankerplatte auf einer Konsole am Bock, Auflagefläche senkrecht zum Stab');
      check(feet, 'Böcke: Abstützung hinten steht auf der Bodenplatte');
      const jv = braceJoints(BRACE_FRAMES['doka-variabel-b'].shape);
      check(jv.ends.filter((e) => e.on === 'gusset').length === 2 && jv.splices.length === 1 && jv.feet.length === 1, 'Doka Variabel B: Strebe mit zwei Knotenblechen, Aufstockung gestossen, Fuss hinten');
      const jp = braceJoints(BRACE_FRAMES['peri-sb-ab'].shape);
      check(jp.splices.length === 1 && jp.couplers.length >= 1 && jp.feet.length === 2, 'PERI SB-A + SB-B: Stiele gestossen, Riegel gekoppelt, Spindel vorn und hinten');
      // gezeichnet: jeder Bock mit Träger- und mit Rahmenschalung, alle Stile, beide Sprachen
      let drawn = 0;
      let clean = true;
      let parts = true;
      let front = true;
      const badFig = new Set();
      for (const ex of ['single-brace', 'single-panel']) {
        for (const id of [...Object.keys(BRACE_FRAMES), 'custom']) {
          const m = exm(ex);
          m.system.brace.frame = id;
          syncCatalog(m, 'system.brace.frame');
          const cf = BRACE_FRAMES[id];
          if (cf) {
            let H = Math.max(cf.Hmin || 0, Math.min(m.pressure.H, cf.Hmax));
            if (cf.shape && cf.shape.hd > H - 0.05) H = cf.Hmax;
            if (ex === 'single-brace') {
              m.pressure.H = H;
              // oberster Gurt höchstens an der Oberkante des Bocks
              const t = Math.min(0.9 * H, frameReach(cf) || Infinity);
              m.system.gurts = [0.075, 0.35, 0.625, 0.9].map((q) => Math.floor((q / 0.9) * t * 100) / 100);
            } else if (H !== m.pressure.H) continue;
          }
          let fw = null;
          try {
            fw = computeAll(m).fw;
          } catch (e) {
            fw = null;
          }
          if (!fw || !fw.brace) continue;
          drawn++;
          const nG = cf && cf.shape ? braceJoints(cf.shape).ends.filter((e) => e.on === 'gusset').length : 0;
          for (const lang of ['de', 'en']) {
            setLanguage(lang, { store: false });
            for (const style of FW_STYLES) {
              setFwStyle(style, { store: false });
              const sec = pressureFigure(m, fw);
              const fro = frontFigure(m, fw);
              const slab = slabPlanFigure(m, fw);
              if ([sec, fro, slab].some((svg) => !/^<svg[\s\S]*<\/svg>$/.test(svg) || /NaN|undefined|Infinity/.test(svg))) {
                clean = false;
                badFig.add(`${id} (${ex})`);
              }
              const cnt = (svg, re) => (svg.match(re) || []).length;
              const conns = cnt(sec, /sk-brace-conn"/g);
              if (!/class="sk-brace-seat"/.test(sec) || cnt(sec, /sk-anchor-plate"/g) !== 1 || !/class="sk-anchor-hid"/.test(sec) || cnt(sec, /class="sk-brace-gusset"/g) !== nG || conns < 1 || conns !== cnt(sec, /class="sk-bolt"/g) || sec.indexOf('sk-anchor-under') > sec.indexOf('sk-brace-h') || sec.indexOf('sk-anchor-over') < sec.indexOf('sk-brace-h')) {
                parts = false;
                badFig.add(`${id} (${ex})`);
              }
              const posts = cnt(fro, /class="sk-post"/g);
              if (posts < 1 || cnt(fro, /class="sk-brace-foot"/g) !== posts || cnt(fro, /sk-anchor-plate"/g) < posts || cnt(fro, /sk-brace-conn"/g) < posts) {
                front = false;
                badFig.add(`${id} (${ex})`);
              }
            }
          }
        }
      }
      setLanguage('de', { store: false });
      setFwStyle('hatch', { store: false });
      const badTxt = badFig.size ? ` – ${[...badFig].join(', ')}` : '';
      check(drawn >= Object.keys(BRACE_FRAMES).length + 3, `Böcke gezeichnet: mit Trägerschalung alle, mit Rahmenschalung die passenden (${drawn})`);
      check(clean, `Böcke: Schnitt, Ansicht und Grundriss in allen Stilen und Sprachen ohne leere Werte${badTxt}`);
      check(parts, `Bock im Schnitt: Konsole, eine Ankerplatte, Stab im Fuss verdeckt (unter und über dem Bock gezeichnet), Knotenbleche, je Lasche am Gurt ein Bolzen im Stiel${badTxt}`);
      check(front, `Bock in der Ansicht: Fussplatte, Ankerplatten und Laschen an den Gurten je Bock${badTxt}`);
    }
    {
      // Rahmenschalung aufgestockt: Elementstoss im Schnitt; Stütze: vier Ankerplatten, verdeckte Gurtkanten
      const m = exm('wall-din');
      m.system.form = 'panel';
      syncCatalog(m, 'system.form');
      const fw = computeAll(m).fw;
      if (fw && fw.panel) {
        const sec = pressureFigure(m, fw);
        check((sec.match(/class="sk-panel-joint"/g) || []).length === 2 * (fw.panel.stack.parts.length - 1) && !/sk-wood-in|class="sk-tie-hid"[^>]*x2="NaN/.test(sec), 'Rahmenschalung im Schnitt: Elementstoss je Seite, Hohlprofile');
      }
      const mc = exm('column-bucket');
      const plan = frontFigure(mc, computeAll(mc).fw);
      check((plan.match(/class="sk-tie"/g) || []).length === 4 && (plan.match(/class="sk-hidden"/g) || []).length === 8 && /skp-hatch-pln-holzq/.test(plan), 'Stütze im Grundriss: vier Anker, verdeckte Kanten an den Kreuzungen, Träger als I im Schnitt');
    }
    {
      // Rahmenschalung je System (figure-panel.js): zweihäuptig und mit Stützböcken, mit und ohne Aufstockung, in
      // allen Stilen und beiden Sprachen; jedes System an eigenen Merkmalen erkennbar
      const n = (svg, re) => (svg.match(re) || []).length;
      const mk = (type, kind, H) => {
        const m = exm(kind === 'single' ? 'single-panel' : 'wall-din');
        m.system.form = 'panel';
        syncCatalog(m, 'system.form');
        m.system.kind = kind;
        m.system.panel.type = type;
        m.system.panel.stack = 'auto';
        m.pressure.H = H;
        return m;
      };
      const cases = [];
      // aufgestockt (H = 3.6) nur, wenn das System einen Aufbau so hoch hat (MEVA Mammut XT nur einzelne Elemente bis 3.50);
      // mit Bock nur, wenn der Bock zur Höhe des Elements passt (DokaXlight 3.00: oberste Ankerlage über dem Bock)
      const reach = (type) => Math.max(...panelStacks(PANELS[type]).map((x) => x.h));
      for (const type of Object.keys(PANELS)) for (const kind of ['double', 'single']) for (const H of kind === 'single' ? [2.5] : [2.5, 3.6]) if (H <= reach(type) && !(kind === 'single' && validate(mk(type, kind, H)).some((e) => e.path === 'system.brace.frame'))) cases.push([type, kind, H]);
      let clean = true;
      let drawn = 0;
      for (const lang of ['de', 'en']) {
        setLanguage(lang, { store: false });
        for (const style of FW_STYLES) {
          setFwStyle(style, { store: false });
          for (const [type, kind, H] of cases) {
            const m = mk(type, kind, H);
            const fw = computeAll(m).fw;
            if (!fw || !fw.panel) { clean = false; continue; }
            const svg = pressureFigure(m, fw) + frontFigure(m, fw);
            if (/NaN|undefined|Infinity/.test(svg) || !/class="sk-panel-clamp"/.test(svg) || !/class="sk-panel-rib"/.test(svg)) clean = false;
            // Papierstile ohne Systemfarben, „Einfach“ ohne Muster
            if (['book', 'sepia', 'accent'].includes(style) && /#ecd27a|#f1df94|#d9857a|#7b5b45/.test(svg)) clean = false;
            if (style === 'simple' && /<pattern /.test(svg)) clean = false;
            drawn++;
          }
        }
      }
      setLanguage('de', { store: false });
      setFwStyle('hatch', { store: false });
      check(clean && drawn === 2 * FW_STYLES.length * cases.length, `Rahmenschalung: ${cases.length} Fälle (${Object.keys(PANELS).length} Elementtypen, zweihäuptig mit und ohne Aufstockung, mit Stützböcken) × 5 Stile × DE/EN ohne leere Werte, mit Querprofilen und Klemmen`);
      for (const [type, key] of [['doka-framax', 'framax'], ['doka-frami', 'frami'], ['peri-domino', 'domino']]) {
        const m = mk(type, 'double', 3.6);
        const fw = computeAll(m).fw;
        const sec = pressureFigure(m, fw);
        const front = frontFigure(m, fw);
        const marks = { holes: /sk-panel-holes/.test(front), groove: /sk-panel-groove/.test(sec), pocket: /sk-panel-pocket/.test(front) && /sk-panel-pocket/.test(sec), sleeve: /sk-panel-sleeve/.test(front) };
        const want = key === 'framax' ? marks.holes && marks.groove && marks.sleeve && !marks.pocket : key === 'frami' ? !marks.holes && !marks.groove && marks.sleeve && !marks.pocket : !marks.holes && !marks.groove && marks.pocket;
        check(want && new RegExp(`sk-panel sk-panel-${key}`).test(front) && new RegExp(`sk-panel-frame sk-panel-${key}`).test(sec), `${type}: eigene Merkmale in Ansicht und Schnitt (${key === 'framax' ? 'Lochreihe, Nut, Ankerhülse' : key === 'frami' ? 'schlanker Rahmen ohne Lochreihe, Ankerhülse' : 'Ankertaschen im Rahmen'})`);
        check(n(front, /class="sk-tie" data-sys="/g) === n(front, new RegExp(`class="sk-tie" data-sys="${key}"`, 'g')) && n(front, /class="sk-tie"/g) > 0 && n(sec, /class="sk-steel-wing"/g) === 2 * fw.reactions.length, `${type}: Ankerplatte des Systems an jeder Ankerstelle, im Schnitt Platte und Mutter beidseits`);
        check(fw.panel.stack.lying.some(Boolean) === /sk-panel-lying/.test(front) && n(sec, /class="sk-panel-joint"/g) === 2 * (fw.panel.stack.parts.length - 1), `${type}: Aufstockung ${fw.panel.stack.parts.join(' + ')} m – liegende Elemente mit gedrehten Querprofilen, Stoss im Schnitt`);
      }
      {
        // Farben der anderen Hersteller (Prüfung 23.12., echte Produkte): Paschal orange mit dunkler Platte, MANTO und
        // NOEtop verzinkt mit dunkler Platte, Mammut XT verzinkt mit grauer Kunststoffplatte ohne Holzfasern – nicht
        // mehr Doka-Gelb; Doka und PERI unverändert; Papierstile ohne Systemfarben
        const draw = (type, style) => { setFwStyle(style, { store: false }); const m = mk(type, 'double', 2.5); const fw = computeAll(m).fw; return pressureFigure(m, fw) + frontFigure(m, fw); };
        const want = { 'paschal-logo3': ['#eda25e', '#7b5b45', true], 'hb-manto': ['#b3bac4', '#7b5b45', true], 'noe-top': ['#b3bac4', '#7b5b45', true], 'noe-top88': ['#b3bac4', '#7b5b45', true], 'meva-mammut-xt': ['#b3bac4', '#dbe1e8', false], 'doka-framax': ['#b3bac4', '#ecd27a', true], 'doka-frami': ['#e6ebf0', '#f1df94', true], 'peri-maximo': ['#d9857a', '#7b5b45', true] };
        let ok = true;
        for (const [type, [frame, plate, hatch]] of Object.entries(want)) {
          const svg = draw(type, 'hatch');
          const yellow = /#ecd27a|#f1df94/.test(svg);
          if (!new RegExp(`class="sk-panel-frame[^"]*"[^>]*fill="${frame}"|fill="${frame}"[^>]*class="sk-panel-frame`).test(svg) || !new RegExp(`fill="${plate}"[^>]*class="sk-panel-plate"|class="sk-panel-plate"[^>]*fill="${plate}"`).test(svg)) ok = false;
          if (yellow !== /^doka-/.test(type) || hatch !== /sk-panel-plate-hatch/.test(svg) || panelSystem(type).key !== (PANELS[type].look || (/frami/.test(type) ? 'frami' : 'framax'))) ok = false;
          if (/#eda25e|#8a4a12|#ecd27a|#7b5b45/.test(draw(type, 'book')) || /<pattern /.test(draw(type, 'simple'))) ok = false;
        }
        setFwStyle('hatch', { store: false });
        check(ok, 'Rahmenschalung: Farben je Hersteller wie das echte Produkt (Paschal orange/dunkel, MANTO und NOEtop verzinkt/dunkel, Mammut XT verzinkt/graue Kunststoffplatte, nur Doka gelb); Zeichenstil und Papierstile unverändert');
      }
      {
        // Rahmenschalung mit Stützböcken: Riegel auf jeder Ankerlage im Schnitt (mit Klemme am Element) und in der Ansicht
        const m = exm('single-panel');
        const fw = computeAll(m).fw;
        const sec = pressureFigure(m, fw);
        const front = frontFigure(m, fw);
        const k = fw.reactions.length;
        check(n(sec, /class="sk-panel-waler"/g) === k && n(sec, /class="sk-waler-clamp"/g) === k && !/class="sk-tie-hid"/.test(sec), `Rahmenschalung mit Bock im Schnitt: ${k} Riegel hinter dem Element, am Randprofil geklemmt, keine Anker durch die Wand`);
        check(n(front, /class="sk-steel"/g) === 2 * k && !/class="sk-tie"/.test(front) && /class="sk-post"/.test(front) && /class="sk-panel-clamp"/.test(front), `Rahmenschalung mit Bock in der Ansicht: ${k} Riegel aus zwei Profilen durchlaufend, davor die Böcke`);
      }
      {
        // Aufbau im wahren Massstab, der Bock steht an den Riegeln: alle Rahmentypen × alle Böcke (Katalog und eigener
        // Bock), je mit der ersten Betonierhöhe, für die die Rechnung ein Ergebnis liefert. Riegel liegt an der
        // Rahmenrückseite an, ist so tief wie sein Profil hoch, und die Stielvorderkante liegt an seiner Rückseite.
        let touch = true;
        let deep = true;
        let clean = true;
        let cases = 0;
        const none = [];
        const bad = [];
        for (const type of Object.keys(PANELS)) for (const fid of [...Object.keys(BRACE_FRAMES), 'custom']) {
          let found = false;
          for (const H of [2.5, 3.0, 3.5, 4.0, 2.0]) {
            const m = exm('single-panel');
            m.system.panel.type = type;
            m.system.brace.frame = fid;
            syncCatalog(m, 'system.brace.frame');
            m.pressure.H = H;
            const fw = computeAll(m).fw;
            if (!fw || !fw.panel || !fw.brace) continue;
            found = true;
            cases++;
            const sec = pressureFigure(m, fw);
            if (/NaN|undefined|Infinity/.test(sec + frontFigure(m, fw) + slabPlanFigure(m, fw))) { clean = false; bad.push(`${type}/${fid}: leer`); }
            const frames = [...sec.matchAll(/<rect class="sk-panel-frame sk-panel-\w+" x="([\d.]+)" y="[\d.]+" width="([\d.]+)" height="([\d.]+)"/g)].map((x) => x.slice(1).map(Number));
            const scale = frames.reduce((a, q) => a + q[2], 0) / fw.top; // px/m
            const back = frames.length ? frames[0][0] + frames[0][1] : NaN; // Rahmenrückseite
            // Riegel als U-Profile (Pfad) oder bei kleinem Massstab als Rechtecke (hoher Aufbau)
            const wr = /<g class="sk-panel-waler"><rect class="sk-steel" x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/.exec(sec);
            const wl = wr ? [Number(wr[1]), Number(wr[1]) + Number(wr[2])] : (/<g class="sk-panel-waler"><path class="sk-steel" d="M([\d.]+),[\d.]+ H([\d.]+)/.exec(sec) || []).slice(1).map(Number);
            const post = Math.min(...[...sec.matchAll(/<rect class="sk-post" x="([\d.]+)"/g)].map((x) => Number(x[1])));
            const prof = walerCross(m.members.waler.profile, m.members.waler.count);
            const hW = prof ? prof.prof.h / 1000 : 0.12;
            if (!(wl.length === 2 && Math.abs(wl[0] - back) <= 0.2 && Math.abs(post - wl[1]) <= 0.5)) { touch = false; bad.push(`${type}/${fid}: Stiel ${post}, Riegel ${wl.join('–')}, Rahmen ${back}`); }
            if (!(wl.length === 2 && Math.abs((wl[1] - wl[0]) / scale - hW) <= 0.004)) { deep = false; bad.push(`${type}/${fid}: Riegeltiefe ${((wl[1] - wl[0]) / scale).toFixed(3)} statt ${hW}`); }
            break;
          }
          if (!found) none.push(`${type}/${fid}`);
        }
        const badTxt = bad.length ? ` – ${bad.slice(0, 3).join('; ')}` : '';
        check(clean && cases >= 4 * 12, `Rahmenschalung mit Bock: ${cases} Paarungen Rahmentyp × Bock ohne leere Werte in Schnitt, Ansicht und Grundriss (${none.length} ohne zulässige Höhe)${badTxt}`);
        check(touch, `Rahmenschalung mit Bock: Riegel an der Rahmenrückseite, Stielvorderkante auf ±0.5 px an der Riegelrückseite${badTxt}`);
        check(deep, `Rahmenschalung mit Bock: Riegeltiefe = Profilhöhe im Massstab des Schnitts${badTxt}`);
        // Masse X und a zeigen die gezeichnete Lage: Framax 12.3 + UPN 120 − Stiel 3.9 cm ≈ X = 0.20 bei Variabel A
        const mv = exm('single-panel');
        const sv = pressureFigure(mv, computeAll(mv).fw);
        const xTxt = Number((/>X = ([\d.]+)</.exec(sv) || [])[1]);
        const plan = slabPlanFigure(mv, computeAll(mv).fw);
        check(Math.abs(xTxt - 0.2) < 0.011 && new RegExp(`>X = ${xTxt.toFixed(2)}<`).test(plan) && /sk-panel-framax/.test(plan), `Framax mit Variabel A: X = ${xTxt} im Schnitt und im Grundriss (gezeichnete Lage), Grundriss mit Rahmenelementen`);
      }
    }
    {
      // Schalungsträger in der Farbe des Herstellers (23.12.2026, wie die Rahmenschalung; figure-parts.js beamTone): Gurte
      // im Längsschnitt, in der Ansicht und im Querschnitt, Steg im Längs- und Querschnitt (GT 24: Streben); nur in den
      // farbigen Stilen, Papierstile ohne Farbe. Musterlösung H 20 und Kantholz bleiben Holz
      const draw = (type, style) => {
        setFwStyle(style, { store: false });
        const m = exm('wall-members');
        m.members.beam.type = type;
        const fw = computeAll(m).fw;
        return { sec: pressureFigure(m, fw), front: frontFigure(m, fw), mem: memberSectionFigure(m, fw) };
      };
      const TONE = { 'doka-h20top': ['#f7d308', '#fbe984'], 'doka-h20eco': ['#f7d308', '#fbe984'], 'doka-h20pro': ['#f7d308', '#fbe984'], 'doka-xt20': ['#f7d308', '#b9bbbb'], 'peri-gt24': ['#f5b800', '#fadc80'], 'peri-vt20': ['#f2c618', '#f9e38c'], 'hb-h20': ['#e8bc20', '#f4de90'], 'ulma-vm20': ['#f2df1f', '#f9ef8f'] };
      const anyTone = new RegExp([...new Set(Object.values(TONE).flat())].join('|'), 'i');
      const has = (svg, cls, attr, c) => new RegExp(`class="${cls}"[^>]*${attr}="${c}"`).test(svg);
      for (const [maker, re, what] of [['Doka', /^doka-/, 'H20 top/eco/pro gelb, XT20 gelb mit grauem Steg'], ['PERI', /^peri-/, 'GT 24 goldgelb, VT 20 gelb'], ['Hünnebeck', /^hb-/, 'H 20 warmgelb'], ['ULMA', /^ulma-/, 'VM-20 zitronengelb']]) {
        const types = Object.keys(BEAMS).filter((id) => re.test(id));
        let ok = types.length > 0;
        for (const type of types) {
          const [chord, web] = TONE[type] || [];
          if (!chord) { ok = false; continue; }
          for (const style of FW_STYLES) {
            const fg = draw(type, style);
            const all = fg.sec + fg.front + fg.mem;
            if (/NaN|undefined/.test(all)) ok = false;
            if (['book', 'sepia', 'accent'].includes(style)) { if (anyTone.test(all)) ok = false; continue; }
            if (!has(fg.sec, 'sk-wood', 'fill', chord) || !has(fg.front, 'sk-wood', 'fill', chord) || !has(fg.mem, 'sk-wood', 'fill', chord) || /fill="#ecd3a3"/.test(all)) ok = false;
            const webOk = BEAMS[type].lattice ? has(fg.mem, 'sk-wood-face', 'fill', web) && has(fg.sec, 'sk-wood-in', 'stroke', chord) : has(fg.sec, 'sk-wood-face', 'fill', web) && has(fg.mem, 'sk-wood', 'fill', web);
            if (!webOk) ok = false;
          }
        }
        check(ok, `Schalungsträger ${maker} (${types.length}): ${what} im Schnitt, in der Ansicht und im Querschnitt (Einfach, Schraffur); Lehrbuch, Sepia, Tusche ohne Farbe`);
      }
      let wood = true;
      for (const type of ['h20', 'timber']) for (const style of ['simple', 'hatch']) {
        const fg = draw(type, style);
        if (anyTone.test(fg.sec + fg.front + fg.mem) || !/fill="#ecd3a3"/.test(fg.sec) || !/fill="#ecd3a3"/.test(fg.front)) wood = false;
      }
      check(wood, 'Musterlösung H 20 und Kantholz: naturholzfarben wie bisher (kein Produkt eines Herstellers)');
    }
    setFwStyle(before, { store: false });
  }));

  groups.push(group('Beispiele, Lösungsweg und Skizze', (check) => {
    for (const lang of ['de', 'en']) {
      setLanguage(lang, { store: false });
      for (const ex of EXAMPLES) {
        const m = exampleModel(ex, lang === 'en');
        const all = computeAll(m);
        check(all.issues.length === 0, `${ex.id} (${lang}): ohne Eingabefehler`);
        if (all.issues.length) continue;
        const sol = all.trench ? trenchSolution(m, all.trench, { explain: true }) : all.buoy ? buoyancySolution(m, all.buoy) : pressureSolution(m, all.fw);
        const figs = all.trench && all.trench.box ? [trenchBoxFigure(m, all.trench), trenchBoxFrontFigure(m, all.trench)] : all.trench ? [trenchSectionFigure(m, all.trench), trenchWallFigure(m, all.trench), trenchWalerFigure(m, all.trench)] : all.buoy ? [buoyancyFigure(m, all.buoy)] : [pressureFigure(m, all.fw), beamFigure(m, all.fw), frontFigure(m, all.fw)];
        const fig = figs.join('');
        check(figs.every((x) => /^<svg[\s\S]*<\/svg>$/.test(x)), `${ex.id} (${lang}): Schnitt${all.buoy ? '' : ' und Ansicht'} als SVG`);
        check(figs.every((x) => /sk-hatched/.test(x) && /<pattern id="sk[sfbptwl]-/.test(x)), `${ex.id} (${lang}): Stil „Schraffur“ mit Mustern`);
        if (all.fw) {
          const front = frontFigure(m, all.fw);
          const ties = (front.match(/class="sk-tie"/g) || []).length;
          const posts = (front.match(/class="sk-post"/g) || []).length;
          check(all.fw.brace ? posts > 0 : ties > 0, `${ex.id} (${lang}): Ansicht zeigt ${all.fw.brace ? 'Stützböcke' : `${ties} Anker`}`);
          check(/class="dim-text"/.test(front), `${ex.id} (${lang}): Ansicht vermasst`);
          {
            const sec = pressureFigure(m, all.fw);
            check(!/sk-shear-hatch/.test(sec) && (sec.match(/class="sk-break"/g) || []).length === (m.system.kind === 'double' ? 2 : 1), `${ex.id} (${lang}): Schnitt ohne Querkraft (steht daneben), Platte mit Bruchlinien (einhäuptig: links bündig an Spritzbeton bzw. Fels)`);
            const bf = beamFigure(m, all.fw);
            // daneben im gleichen Höhenmassstab: gleiche Bildhöhe, Lagerlinien auf denselben Höhen
            const vbH = (svg) => Number((/viewBox="0 0 [\d.]+ ([\d.]+)"/.exec(svg) || [])[1]);
            const levels = (svg, cls) => [...svg.matchAll(new RegExp(`<line class="${cls}" x1="[\\d.]+" y1="([\\d.]+)"`, 'g'))].map((x) => Number(x[1]));
            const lv = levels(bf, 'sk-level');
            const ls = levels(sec, 'sk-level');
            check(vbH(bf) === vbH(sec) && lv.length === all.fw.reactions.length && lv.every((y) => ls.some((z) => Math.abs(z - y) < 0.06)), `${ex.id} (${lang}): Querkraft und Moment im Massstab des Schnitts, Lager auf gleicher Höhe`);
            const bm = all.fw.members && all.fw.members.beam;
            check(/sk-shear-hatch/.test(bf) && /sk-moment-hatch/.test(bf), `${ex.id} (${lang}): Trägerskizze mit Querkraft- und Momentenfläche`);
            check(/sk-defl-line/.test(bf) === Boolean(bm && bm.ok), `${ex.id} (${lang}): Biegelinie genau dann, wenn ein Träger gerechnet ist`);
            if (bm && bm.ok) {
              const ws = [...bf.matchAll(/class="sk-defl-text"[^>]*>([-−]?[\d.]+)</g)].map((x) => Math.abs(Number(x[1].replace('−', '-'))));
              check(ws.length > 0 && Math.abs(Math.max(...ws) - bm.w * 1000) < 0.006, `${ex.id} (${lang}): grösste Zahl an der Biegelinie = w des Trägers (${ws.join(', ')} / ${(bm.w * 1000).toFixed(2)} mm)`);
              const ms = [...bf.matchAll(/class="sk-moment-text"[^>]*>([-−]?[\d.]+)</g)].map((x) => Math.abs(Number(x[1].replace('−', '-')))); // echtes Minus (TA-4)
              check(ms.length > 0 && Math.abs(Math.max(...ms) - Math.max(all.fw.beam.Mmax.value, -all.fw.beam.Mmin.value)) < 0.006, `${ex.id} (${lang}): grösstes Moment angeschrieben (${ms.join(', ')})`);
            }
            if (all.fw.brace) check(/sk-brace-h/.test(sec), `${ex.id} (${lang}): Stützbock in der Schraffur direkt an der Schalung`);
          }
          if (all.fw.ties && all.fw.ties.column) {
            check(/sk-plan/.test(front) && ties === 4, `${ex.id} (${lang}): Stütze als Grundriss mit 4 Ankern an den Ecken`);
            const sec = pressureFigure(m, all.fw);
            check(/sk-tie-hidden/.test(sec) && !/class="sk-tie-rod"/.test(sec), `${ex.id} (${lang}): Schnitt der Stütze zeigt die Anker aussen (verdeckt)`);
          }
          if (all.fw.brace && all.fw.brace.anchor) {
            const sec = pressureFigure(m, all.fw);
            check(/>F(?:<\/tspan>)?<tspan[^>]*>A<\/tspan>/.test(sec) && /sk-slab/.test(sec),`${ex.id} (${lang}): schräger Anker mit Bodenplatte im Schnitt`);
            check(/\\varphi/.test(sol), `${ex.id} (${lang}): Lösungsweg rechnet den schrägen Anker`);
          }
        }
        const sum = summaryHtml(m, all);
        const steps = (sol.match(/class="sol-step/g) || []).length;
        check(steps >= (all.buoy ? 4 : 4), `${ex.id} (${lang}): ${steps} Schritte`);
        check(!/NaN|undefined|Infinity/.test(sol + fig + sum), `${ex.id} (${lang}): keine leeren Werte im Lösungsweg, in Skizze und Ergebnis`);
        const cards = cardsHtml(m);
        check(!/NaN|undefined/.test(cards), `${ex.id} (${lang}): Eingabekarten ohne leere Werte`);
      }
    }
    setLanguage('de', { store: false });
    check(EXAMPLES.length >= 6, 'mindestens sechs Beispiele');
    const src = sourcesHtml();
    check(/Kapitel_2-4\.pdf/.test(src) && /Aufgabe_4-1\.pdf/.test(src) && /dywidag/i.test(src) && /leopard\.tu-braunschweig\.de\/receive\/dbbs_mods_00063531/.test(src), 'Quellen: Leseprobe, Musterlösung, DYWIDAG, Ertingshausen');
  }));

  // Einhäuptig (Stützbock): die Bodenplatte (mindestens 30 cm, darunter 5 cm Magerbeton) endet bündig an der
  // Baugrubenwand, an der eine Spritzbetonschale gezeichnet ist (Körnung, Baustahlmatte, raue Rückseite mit Erdkamm) –
  // nur Darstellung, ohne Beschriftung, geht nicht in die Rechnung ein
  groups.push(group('Einhäuptig: Bodenplatte bündig, Spritzbeton an der Baugrubenwand', (check, eqv) => {
    const before = fwStyleNow();
    const exm = (id) => exampleModel(EXAMPLES.find((e) => e.id === id));
    const pts = (svg, cls) => { const q = new RegExp(`<polygon class="${cls}" points="([^"]+)"`).exec(svg); return q ? q[1].split(' ').map((p) => p.split(',').map(Number)) : []; };
    const attr = (svg, tag, cls, name) => { const q = new RegExp(`<${tag} class="${cls}" [^>]*?${name}="([-\\d.]+)"`).exec(svg); return q ? Number(q[1]) : NaN; };
    // PERI SB-B + SB-C mit Schalung 0.75 m über dem Beton (wie auf dem Bild des Nutzers), eigener Bock, Rahmenschalung
    const peri = exm('single-brace');
    peri.system.brace.frame = 'peri-sb-bc';
    syncCatalog(peri, 'system.brace.frame');
    peri.pressure.H = 3.0;
    peri.pressure.top = 3.75;
    peri.system.gurts = [0.3, 1.2, 2.1, 3.0];
    const own = exm('single-brace');
    own.system.brace.frame = 'custom';
    syncCatalog(own, 'system.brace.frame');
    const cases = [['single-brace', exm('single-brace')], ['PERI SB-B + SB-C', peri], ['eigener Bock', own], ['single-panel', exm('single-panel')]];
    for (const lang of ['de', 'en']) {
      setLanguage(lang, { store: false });
      setFwStyle('hatch', { store: false });
      for (const [name, m] of cases) {
        const all = computeAll(m);
        check(all.issues.length === 0, `${name} (${lang}): ohne Eingabefehler`);
        if (all.issues.length) continue;
        const sec = pressureFigure(m, all.fw);
        const shot = pts(sec, 'sk-shot');
        const face = Math.max(...shot.map((p) => p[0]));
        const backX = shot.filter((p) => p[0] < face - 1).map((p) => p[0]);
        const yTop = Math.min(...shot.map((p) => p[1]));
        const yBot = Math.max(...shot.map((p) => p[1]));
        const slabX = attr(sec, 'rect', 'sk-slab', 'x');
        const slabY = attr(sec, 'rect', 'sk-slab', 'y');
        const slabH = attr(sec, 'rect', 'sk-slab', 'height');
        const concX = attr(sec, 'rect', 'sk-conc', 'x');
        const concY = attr(sec, 'rect', 'sk-conc', 'y');
        check(shot.length > 10 && Math.abs(slabX - face) < 0.06 && Math.abs(concX - face) < 0.06, `${name} (${lang}): Bodenplatte endet bündig an der Baugrubenwand, nicht darüber hinaus (Platte x = ${slabX}, Wand ${face})`);
        check(new RegExp(`class="sk-slab-line" d="M${slabX},`).test(sec) && (sec.match(/class="sk-break"/g) || []).length === 1, `${name} (${lang}): Plattenkanten ab der Wand, Bruchlinie nur rechts`);
        const fr = sectionFrame(m, all.fw);
        const leanX = attr(sec, 'rect', 'sk-lean', 'x');
        const leanY = attr(sec, 'rect', 'sk-lean', 'y');
        const leanH = attr(sec, 'rect', 'sk-lean', 'height');
        check(slabH >= 0.3 * fr.scaleY - 0.06 && Math.abs(slabH - fr.SLAB) < 0.06, `${name} (${lang}): Bodenplatte mindestens 30 cm im Massstab (${fixed(slabH / fr.scaleY, 2)} m)`);
        check(Math.abs(leanX - slabX) < 0.06 && Math.abs(leanY - (slabY + slabH)) < 0.06 && Math.abs(leanH - Math.max(4, 0.05 * fr.scaleY)) < 0.06 && /class="sk-lean-line"/.test(sec), `${name} (${lang}): 5 cm Magerbeton unter der Platte, bündig an der Wand (${fixed(leanH / fr.scaleY * 100, 1)} cm gezeichnet)`);
        check(Math.abs(yBot - (leanY + leanH)) < 0.06 && yTop < concY && yTop < slabY - 100, `${name} (${lang}): Spritzbeton von über der Schalung bis Unterkante Magerbeton`);
        const t = face - Math.min(...backX);
        check(t > 12 && t < 20 && new Set(backX.map((x) => x.toFixed(1))).size > 4, `${name} (${lang}): Schale ${fixed(t, 1)} px dick, Rückseite rau (dem Aushub nach)`);
        check(/-spritz"/.test(sec) && /-mager"/.test(sec) && (sec.match(/class="sk-shot-mesh"/g) || []).length === 2 && /class="sk-shot-edge"/.test(sec) && /class="sk-break sk-shot-break"/.test(sec), `${name} (${lang}): Körnung als Muster (Spritz- und Magerbeton), Baustahlmatte, Schnittkante, oben abgebrochen`);
        check((sec.match(/class="sk-comb"/g) || []).length === 1 && /class="sk-ground"/.test(sec) && (sec.match(/<path d="M[\d.]+,[\d.]+ l-5\.5,5\.5/g) || []).length === 1, `${name} (${lang}): Erdkamm hinter der Schale und unter dem Magerbeton`);
        check(!/>(?:Spritzbeton|Shotcrete|Magerbeton|Lean concrete)</.test(sec), `${name} (${lang}): Spritz- und Magerbeton ohne Beschriftung (nur Optik)`);
        check(!/NaN|undefined|Infinity/.test(sec), `${name} (${lang}): Skizze ohne leere Werte`);
        check(!/Spritzbeton|Shotcrete/.test(pressureSolution(m, all.fw)), `${name} (${lang}): Spritzbeton nicht im Lösungsweg (nur Darstellung)`);
      }
    }
    setLanguage('de', { store: false });
    // Rechnung unabhängig von der Zeichnung: gleiche Kräfte wie ohne Skizze, kein Wert der Schale im Modell
    {
      const m = exm('single-brace');
      const a = JSON.stringify(computeAll(m).fw.brace);
      pressureFigure(m, computeAll(m).fw);
      check(a === JSON.stringify(computeAll(m).fw.brace) && !/shot|spritz/i.test(JSON.stringify(m)), 'Spritzbeton ändert die Rechnung nicht und hat keine Eingabe');
    }
    // alle Stile: Schale mit Grundfarbe; Schraffur-Stile mit Körnung, „Einfach“ ohne Muster
    for (const style of FW_STYLES) {
      setFwStyle(style, { store: false });
      const m = exm('single-brace');
      const sec = pressureFigure(m, computeAll(m).fw);
      check(/class="sk-shot"/.test(sec) && /-spritz"/.test(sec) === (style !== 'simple') && !/NaN|undefined/.test(sec), `Stil ${style}: Spritzbeton ${style === 'simple' ? 'als Farbfläche' : 'mit Körnung'}`);
    }
    setFwStyle(before, { store: false });
    // zweihäuptig und rückverankert: keine Schale; rückverankert endet die Platte am Fels
    for (const id of ['wall-din', 'back-rock', 'column-bucket']) {
      const m = exm(id);
      const sec = pressureFigure(m, computeAll(m).fw);
      const fr = sectionFrame(m, computeAll(m).fw);
      check(!/sk-shot/.test(sec) && !/sk-lean/.test(sec) && fr.LEAN === 0, `${id}: ohne Spritz- und Magerbeton`);
      check(fr.SLAB === Math.max(26, fr.embed ? Math.ceil(fr.embed.len * fr.scaleY + 10) : 26), `${id}: Platte wie bisher (nur einhäuptig mindestens 30 cm)`);
    }
    {
      const m = exm('back-rock');
      const sec = pressureFigure(m, computeAll(m).fw);
      check(Math.abs(attr(sec, 'rect', 'sk-slab', 'x') - attr(sec, 'rect', 'sk-conc', 'x')) < 0.06, 'rückverankert: Platte endet am Fels (wie bisher)');
    }
  }));

  groups.push(group('Prüfrunde 11.12.: Eingabe, Gurt-Kragarm, Lösungsweg', (check, eqv) => {
    const D = (fn) => { const m = normalizeModel(defaultModel()); fn(m); return m; };
    const f2 = (v) => fixed(v, 2);
    const f3 = (v) => fixed(v, 3);
    const paths = (m) => validate(m).map((x) => x.path);
    // verdeckte Schalungshöhe zählt nicht
    check(paths(D((m) => { m.pressure.top = 3.45; m.pressure.method = 'liquid'; m.pressure.H = 3.0; m.pressure.liquid.level = 3.3; })).includes('pressure.liquid.level'), 'Flüssigkeit: Füllhöhe über H ist ein Fehler, auch mit altem H_S = 3.45');
    check(!paths(D((m) => { m.pressure.top = 3.45; m.pressure.method = 'liquid'; m.pressure.H = 4.0; m.pressure.liquid.level = 3.0; })).includes('pressure.top'), 'Flüssigkeit: kein Fehler auf dem verdeckten Feld H_S');
    const pl = D((m) => { m.system.form = 'panel'; syncCatalog(m, 'system.form'); m.pressure.top = 3.45; m.pressure.method = 'liquid'; m.pressure.H = 2.65; m.pressure.liquid.level = 3.25; });
    check(paths(pl).includes('pressure.liquid.level'), 'Rahmenschalung: Füllhöhe über H ist ein Fehler');
    const pd = D((m) => { m.system.form = 'panel'; syncCatalog(m, 'system.form'); m.pressure.top = 3.45; m.pressure.H = 2.65; });
    const fwp = computeFormwork(pd);
    check(fwp.top === fwp.panel.stack.h, `Rahmenschalung: Höhe aus den Elementen (${fwp.top} m), nicht aus H_S`);
    const tl = D((m) => { m.pressure.method = 'liquid'; m.pressure.top = 3.45; m.pressure.H = 3.0; m.pressure.liquid.level = 2.5; });
    eqv(computeFormwork(tl).top, 3.0, 'Flüssigkeit: Schalungshöhe = H');
    // Grenzen statt Absturz
    for (const [path, fn] of [['pressure.plan.L', (m) => { m.pressure.plan.L = 1e9; }], ['pressure.plan.d', (m) => { m.pressure.plan.d = 1e9; }], ['pressure.H', (m) => { m.pressure.H = 1e9; }], ['members.beam.spacing', (m) => { m.members.beam.spacing = 1e-6; }], ['members.waler.count', (m) => { m.members.waler.count = 1e9; }], ['system.tie.spacing', (m) => { m.system.tie.spacingMode = 'given'; m.system.tie.spacing = 0.01; }]]) {
      check(paths(D(fn)).includes(path), `${path} ausserhalb der Grenzen: Eingabefehler`);
    }
    const br = D((m) => { m.system.kind = 'single'; syncCatalog(m, 'system.kind'); m.system.brace.spacingMode = 'given'; m.system.brace.spacing = 0.01; });
    check(paths(br).includes('system.brace.spacing'), 'Bockabstand unter 5 cm: Fehler am Abstandsfeld');
    const col = D((m) => { m.pressure.plan.kind = 'column'; m.pressure.plan.a = 1e9; m.pressure.plan.b = 0.5; });
    check(paths(col).includes('pressure.plan.a'), 'Stützenseite riesig: Eingabefehler');
    check(paths(D((m) => { m.pressure.plan.L = 500; })).length === 0, 'Wand 500 m: zulässig');
    // Gurt: Kragarm am Wandende
    const ca = D((m) => { m.pressure.plan.L = 12.8; m.system.tie.spacingMode = 'given'; m.system.tie.spacing = 1.4; });
    const fc = computeFormwork(ca);
    const wc = fc.members.waler;
    eqv(wc.c, fc.tieRow.r, 'Kragarm c = Randabstand der Ankerreihe');
    check(Math.abs(wc.c - 0.775) < 1e-9 && wc.cantM, `L = 12.80 m, a ≤ 1.40 m: c = ${wc.c} m > l/2, Kragarm massgebend`);
    eqv(wc.M, (wc.qd * wc.c ** 2) / 2, 'M_d = q_d · c² / 2');
    check(wc.M >= (wc.qd * wc.l ** 2) / 8 - 1e-9 && wc.V >= (1.25 * wc.qd * wc.l) / 2 - 1e-9, 'Kragarm nie kleiner als das Feld');
    const solc = pressureSolution(ca, fc);
    check(solc.includes('c^2}{2}') && solc.includes(f3(wc.c)), 'Lösungsweg zeigt den Kragarm');
    // Gurt je Element: Faktoren des massgebenden Riegels je Grösse
    const el = D((m) => { m.pressure.plan.L = 4.9; m.members.waler.mode = 'element'; m.members.waler.length = 2.0; m.members.waler.ties = 2; m.members.waler.edge = 0.4; });
    const fe = computeFormwork(el);
    const we = fe.members.waler;
    const sole = pressureSolution(el, fe);
    for (const [k, d] of [['M', 4], ['V', 4]]) {
      const u = Math.max(we.unit[k], we.last ? we.last.unit[k] : 0);
      check(sole.includes(`\\hat ${k} = ${f2(we.qd)} \\cdot ${u.toFixed(d)}`), `Gurt je Element: \\hat ${k} = ${u.toFixed(d)} (massgebender Riegel)`);
    }
    // Vorzeichen, Einheiten-Faktoren, liegende Ankerlage über dem Beton
    let bad = 0;
    for (const ex of EXAMPLES.filter((e) => !e.id.startsWith('trench') && !e.id.startsWith('buoy'))) {
      const m = exampleModel(ex, false);
      const all = computeAll(m);
      const sol = pressureSolution(m, all.fw);
      if (/[+\-] -\d|\\cdot -\d/.test(sol)) bad++;
    }
    check(bad === 0, 'Beispiele: negative Zahlen in Summen und Produkten in Klammern');
    const ly = D((m) => { m.system.form = 'panel'; m.system.panel.type = 'doka-framax'; syncCatalog(m, 'system.form'); m.system.panel.stack = '2.70+L0.90'; m.pressure.H = 2.75; });
    const fl = computeFormwork(ly);
    const soll = pressureSolution(ly, fl);
    check(fl.ties.lying && fl.ties.lying.governing.R < 0 && !/a_\{L,erf\}/.test(soll) && /erhält keine Druckkraft|receives no pressure/.test(soll), 'Liegende Ankerlage ohne Druck: Hinweis statt a_L,erf = 90/−1.23');
    const solw = pressureSolution(normalizeModel(defaultModel()), computeFormwork(normalizeModel(defaultModel())));
    check(/\\cdot 10\^\{-6\}\} \\cdot 10\^\{-3\}/.test(solw) && /\\cdot 10\^3 = /.test(solw), 'Einheiten: σ_m mit · 10⁻³, w mit · 10³');
  }));
  // Zweite Prüfrunde 11.12. (drei Lese-Prüfer): Bock, Abstände, Eingabe, Auftrieb, Massketten, Texte
  groups.push(group('Prüfrunde 11.12. (2): Bock, Abstände, Eingabe, Auftrieb, Masse', (check, eqv) => {
    const ex = (id) => exampleModel(EXAMPLES.find((e) => e.id === id));
    const msg = (m) => messages(m, computeAll(m)).map((x) => x.text).join(' | ');
    // eigener Bock (alte Datei mit senkrechtem Anker): lädt schräg, Warnung zu Strebe und Pfosten bleibt
    const v = ex('single-brace');
    v.pressure.method = 'hydro';
    v.pressure.H = 2;
    v.system.gurts = [0.3, 1.0, 1.7];
    Object.assign(v.system.brace, { frame: 'custom', hd: 1.8, b: 2.5, anchor: 'cast15', count: 2, anchorMode: 'vertical' });
    const vn = normalizeModel(v);
    check(vn.system.brace.anchorMode === undefined && validate(vn).length === 0 && !/Anker senkrecht/.test(msg(vn)) && /Eigener Bock/.test(msg(vn)), 'alte Datei mit senkrechtem Anker: lädt schräg, eigener Bock: Strebe und Pfosten nicht nachgewiesen');
    // Bock ohne Belastungstabelle: „prüfen“ statt „Tabelle“
    const u = ex('single-brace');
    u.pressure.H = 4.5;
    u.system.gurts = [0.3, 1.5, 2.7, 3.9];
    u.system.brace.frame = 'doka-universal-a';
    syncCatalog(u, 'system.brace.frame');
    u.system.brace.anchor = 'cast26';
    const uA = computeAll(u);
    check(/Keine frei zugängliche Belastungstabelle/.test(msg(u)) && /sch-pill warn/.test(partsResults(u, uA).frame) && /ohne Tabelle/.test(partsResults(u, uA).frame), 'Doka Universal: ohne Tabelle → Warnung und „prüfen“');
    check(/sch-pill good/.test(partsResults(ex('single-brace'), computeAll(ex('single-brace'))).frame), 'Doka Variabel mit Tabelle: weiter „Tabelle“');
    // eigener Bock mit Strebe tief unten: Gurte darüber gemeldet
    const h = ex('single-brace');
    Object.assign(h.system.brace, { frame: 'custom', hd: 1.0 });
    check(messages(h, computeAll(h)).some((x) => x.path === 'system.brace.hd' && /Gurt B, C, D über dem Strebenanschluss/.test(x.text)), 'eigener Bock: Gurte über h_d gemeldet');
    // kurze Wand: trotzdem zwei Anker je Gurt bzw. zwei Böcke
    const w = ex('wall-es');
    w.pressure.plan.L = 1.5;
    const wA = computeAll(w);
    check(wA.fw.tieRow.n === 2 && wA.fw.tieRow.raised && /trotzdem zwei Anker/.test(msg(w)), `Wand 1.50 m: zwei Anker je Gurt (${wA.fw.tieRow.xs.join(', ')})`);
    v.pressure.plan.L = 10;
    check(computeAll(v).fw.braceRow.n >= 2, 'eigener Bock mit grossem e: mindestens zwei Böcke');
    check(spreadPoints(1.5, 1.95).n === 1 && spreadPoints(1.5, 1.95, 2).n === 2, 'spreadPoints: kleinste Anzahl nur auf Wunsch');
    // Anker nicht 1 cm nebeneinander am Wandende
    check(JSON.stringify(panelTieRow(1.36, 1.35).xs) === '[0,1.36]', 'Rahmenschalung 1.36 m: kein Anker 1 cm vor dem Ende');
    check(JSON.stringify(lyingTieRow(2.71, PANELS['doka-framax'].lying).xs) === '[0.575,2.125]', 'liegend 2.71 m: kein Randanker 1 cm neben dem letzten');
    // Eingabe: leerer Gurt, gleiche Höhen, Beiwerte, Wichte, Name des Werts
    const g = ex('wall-din');
    g.system.gurts[1] = NaN;
    check(JSON.stringify(validate(g).map((x) => x.path)) === '["system.gurts.1"]', 'leere Gurthöhe: ein Fehler am richtigen Feld');
    const g2 = ex('wall-din');
    g2.system.gurts[2] = g2.system.gurts[1];
    check(JSON.stringify(validate(g2).map((x) => x.path)) === '["system.gurts.2"]', 'gleiche Gurthöhe: am zweiten Gurt');
    const fx = ex('wall-din');
    fx.members.gammaF = 0.9;
    fx.members.waler.gammaM = 0.5;
    fx.pressure.gamma = 2400;
    const fp = validate(fx).map((x) => x.path);
    check(['members.gammaF', 'members.waler.gammaM', 'pressure.gamma'].every((p) => fp.includes(p)), 'γ_F, γ_M unter 1 und Wichte 2400 (kg/m³ statt kN/m³) abgelehnt');
    const sh = ex('wall-din');
    sh.members.sheet.type = 'custom';
    sh.members.sheet.t = 0;
    check(validate(sh).some((x) => x.path === 'members.sheet.t' && /^Dicke t > 0/.test(x.text)), 'Meldung nennt den Wert: „Dicke t > 0 eingeben“');
    // RA10 (Prüfrunde 22.12.): eigene Werte mit Obergrenze – f_m 130 statt 13 machte aus ✕ ein ✓
    {
      const mw = ex('wall-members');
      Object.assign(mw.members.sheet, { type: 'custom', t: 21, fm: 13, fv: 5.12, E: 6610 });
      const okFm = validate(mw).length === 0;
      mw.members.sheet.fm = 130;
      const bad = validate(mw).filter((x) => x.path === 'members.sheet.fm');
      check(okFm && bad.length === 1 && /höchstens 60 N\/mm²/.test(bad[0].text), 'Schalhaut: f_m = 130 N/mm² abgelehnt (höchstens 60), 13 gültig');
      mw.members.sheet.fm = 13;
      mw.members.sheet.t = 210;
      mw.members.sheet.E = 66100;
      check(validate(mw).filter((x) => /^members\.sheet\.(t|E)$/.test(x.path)).length === 2, 'Schalhaut: t = 210 mm und E = 66 100 N/mm² abgelehnt');
      const mt = ex('wall-members');
      Object.assign(mt.members.beam, { type: 'timber', b: 100, h: 1200, fm: 130, fv: 2, E: 11000 });
      check(validate(mt).filter((x) => /^members\.beam\.(h|fm)$/.test(x.path)).length === 2, 'Kantholz: h = 1200 mm und f_m = 130 abgelehnt');
      const mc = ex('wall-members');
      Object.assign(mc.members.beam, { type: 'custom', MRd: 7.5, VRd: 16.5, EI: 450 });
      const quiet = !messages(mc, computeAll(mc)).some((x) => x.path === 'members.beam.EI');
      mc.members.beam.MRd = 75;
      const warn = messages(mc, computeAll(mc)).filter((x) => x.path === 'members.beam.EI');
      mc.members.beam.MRd = 5000;
      check(quiet && warn.length === 1 && warn[0].kind === 'warn' && /EI \/ M_Rd = 6 m/.test(warn[0].text) && validate(mc).some((x) => x.path === 'members.beam.MRd'), 'Eigener Träger: EI/M_Rd = 6 m gewarnt, 60 m still, M_Rd = 5000 kNm abgelehnt');
    }
    // Auftrieb: Lastfaktoren auf der unsicheren Seite sind Eingabefehler (RA5, Prüfrunde 22.12.: vorher nur Warnung und
    // trotzdem „✓ Eigengewicht hält“), unbekannte Art
    const b = ex('buoy-water');
    b.buoyancy.gammaG = 2;
    b.buoyancy.gammaA = 0.9;
    const bv = validate(b);
    check(bv.some((x) => x.path === 'buoyancy.gammaG' && /von 0 bis 1/.test(x.text)) && bv.some((x) => x.path === 'buoyancy.gammaA' && /von 1 bis 2/.test(x.text)) && computeAll(b).issues.length === 2, 'Auftrieb: γ_G = 2 und γ_A = 0.9 sind Eingabefehler');
    b.buoyancy.gammaG = 0.95;
    b.buoyancy.gammaA = 1.05;
    check(!validate(b).length && computeAll(b).buoy.floats, 'Auftrieb: 1.05 / 0.95 (DIN 1054) gültig, das Rohr schwimmt auf');
    b.buoyancy.gammaA = 20;
    check(validate(b).some((x) => x.path === 'buoyancy.gammaA'), 'Auftrieb: γ_A = 20 (Tippfehler) abgelehnt');
    const bk = ex('buoy-pipes');
    bk.buoyancy.items[0].kind = 'box';
    check(validate(bk).some((x) => x.path === 'buoyancy.items.0.kind'), 'Auftrieb: unbekannte Art abgelehnt');
    // Massketten gehen auf: Summe der Felder = Länge (3 Stellen, wenn nötig)
    for (const id of ['wall-din', 'back-rock', 'wall-es']) {
      const m = ex(id);
      const svg = frontFigure(m, computeAll(m).fw);
      const t = [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((x) => x[1]);
      const i = t.findIndex((x) => / × .* = /.test(x));
      const sum = Number(t[i - 2]) + Number(t[i].split(' = ')[1]) + Number(t[i - 1]);
      eqv(sum, m.pressure.plan.L, `${id}: Rand + n × s + Rand = L in der Ansicht`, 1e-3);
    }
    // Abstützung hinten: Schnitt und Grundriss mit demselben Mass
    const sb = ex('single-brace');
    const sbA = computeAll(sb);
    const a = Number(pressureFigure(sb, sbA.fw).match(/>a = ([\d.]+)</)[1]);
    const X = Number(pressureFigure(sb, sbA.fw).match(/>X = ([\d.]+)</)[1]);
    const rear = Number(slabPlanFigure(sb, sbA.fw).match(/>bis Abstützung ([\d.]+)</)[1]);
    eqv(rear, a - X, 'Grundriss „bis Abstützung“ = a − X aus dem Schnitt', 1e-6);
    // Englisch: Formelzeichen lim/req (wie die Familie), keine deutschen Reste in den Auswahllisten
    setLanguage('en', { store: false });
    const solEn = pressureSolution(sb, sbA.fw);
    const partsEn = partsHtml(ex('wall-din'));
    setLanguage('de', { store: false });
    check(/F_\{\\text\{lim\}\}/.test(solEn) && /e_\{\\text\{req\}\}/.test(solEn) && !/zul\}|erf\}/.test(solEn), 'Englisch: F_lim, e_req statt F_zul, e_erf');
    check(!/zul M|p_zul/.test(partsEn), 'Englisch: Träger- und Systemlisten ohne „zul“');
  }));
  groups.push(...trenchGroups());
  groups.push(group('Prüfrunde 12.12. Schalungsrechnung: Längen im Lösungsweg, Gurt an kurzer Wand, Namen', (check, eqv) => {
    const ex = (id) => exampleModel(EXAMPLES.find((e) => e.id === id));
    // Lösungsweg: Längen mit drei Stellen, wo sie nicht auf den Zentimeter aufgehen (Framax 0.575 / 2.125 m,
    // Doka Variabel h_d = 1.865 m); vorher 0.58 / 2.13 / 1.87, und die eingesetzten Zahlen gaben nicht das Ergebnis
    const sp = ex('single-panel');
    const spA = computeAll(sp);
    const sol = pressureSolution(sp, spA.fw);
    check(sol.includes('y_{A} = 0.575') && sol.includes('y_{B} = 2.125') && sol.includes('B \\cdot (2.125 - 0.575)'), 'Lagerkräfte: y_A = 0.575, y_B = 2.125 m wie gerechnet (vorher 0.58 / 2.13)');
    const mm = sol.match(/M = \\Sigma R_i \\cdot y_i = (.*?) (=|\\approx) ([\d.]+)\\,/);
    const mSum = mm ? mm[1].split(' + ').reduce((s, t) => s + t.split(' \\cdot ').map(Number).reduce((a, b) => a * b, 1), 0) : NaN;
    check(!!mm && mm[1].includes('0.575') && mm[1].includes('2.125') && (mm[2] === '\\approx' || Math.abs(mSum - Number(mm[3])) < 0.006) && Math.abs(mSum - Number(mm[3])) < 0.02, `Stützbock: M = ΣR·y mit 0.575 / 2.125, „≈“ nur für die letzte Stelle (${mm ? `${mm[1]} → ${mm[3]}` : 'fehlt'})`);
    check(sol.includes('}{1.865}') && !/h_d = 1\.87\b/.test(sol) && !sol.includes('}{1.87}'), 'Stützbock: S_h = M / 1.865 (vorher 1.87)');
    // Wand kürzer als zwei Ankerabstände: Gurt mit dem wirklichen Abstand der beiden Anker, nicht mit a > L
    const w = ex('wall-es');
    w.pressure.plan.L = 1.5;
    const wA = computeAll(w);
    const wl = wA.fw.members.waler;
    check(wA.fw.tieRow.raised && wl.raised && Math.abs(wl.l - wA.fw.tieRow.s) < 1e-9 && wl.l < wA.fw.ties.a, `kurze Wand: Gurt ℓ = s = ${wl.l} m statt a = ${wA.fw.ties.a} m`);
    eqv(wl.M, (1.5 * wA.fw.Rmax * wl.l ** 2) / 8, 'kurze Wand: M_d = q_d · s² / 8', 1e-9);
    check(messages(w, wA).some((x) => /trotzdem zwei Anker/.test(x.text) && /a = 1\.95 m gerechnet/.test(x.text) && /wirklichen Spannweite l = 0\.75 m/.test(x.text)), 'Hinweis: Anker mit a = 1.95 m, Gurt mit s = 0.75 m');
    check(pressureSolution(w, wA.fw).includes('Abstand der beiden Anker l = 0.75 m') && /ℓ = 0\.75 m/.test(partsResults(w, wA).waler), 'Lösungsweg und Teil „Gurt“: ℓ = 0.75 m');
    // niedrige Wand: a aus der Ankerkraft weit über L; vorher Gurt mit ℓ = a = 13.50 m bei L = 3 m (879 %)
    const lw = normalizeModel(merge(defaultModel(), { pressure: { H: 0.8, top: 0.8, rate: { mode: 'direct', v: 2 }, plan: { kind: 'wall', L: 3 } }, system: { gurts: [0.2, 0.6] } }));
    const lwA = computeAll(lw);
    check(lwA.fw && lwA.fw.ties.a > 10 && Math.abs(lwA.fw.members.waler.l - 1.5) < 1e-9 && lwA.fw.members.waler.etaVM < 1, `niedrige Wand: a = ${lwA.fw && lwA.fw.ties.a} m, Gurt mit ℓ = 1.50 m erfüllt`);
    const dn = computeAll(ex('wall-din'));
    check(!dn.fw.members.waler.raised && dn.fw.members.waler.l === dn.fw.ties.a, 'normale Wand: Gurt weiter mit ℓ = a');
    // Stützböcke: Wand kürzer als zwei Bockabstände, Gurt mit dem Abstand der beiden Böcke
    const bw = ex('single-brace');
    bw.pressure.plan.L = 0.9;
    const bwA = computeAll(bw);
    check(bwA.fw && bwA.fw.braceRow.raised && Math.abs(bwA.fw.members.waler.l - bwA.fw.braceRow.s) < 1e-9 && messages(bw, bwA).some((x) => /trotzdem zwei Böcke/.test(x.text) && /der Gurt mit seiner wirklichen Spannweite/.test(x.text)), 'Stützbock, kurze Wand: Gurt mit dem Abstand der beiden Böcke');
    // Gurt je Element: M̂ mit vier gültigen Ziffern (vorher 0.0144 statt 0.01444, q_d · M̂ ging nicht auf)
    const mp = defaultModel();
    mp.system.form = 'girder';
    mp.members.waler.profile = 'PERI SRZ U100';
    mp.members.waler.mode = 'span';
    syncCatalog(mp, 'members.waler.profile');
    const mpA = computeAll(mp);
    const me = mpA.fw ? pressureSolution(mp, mpA.fw).match(/M_d = q_d \\cdot \\hat M = ([\d.]+) \\cdot ([\d.]+) = ([\d.]+)/) : null;
    check(!!me && Math.abs(Number(me[1]) * Number(me[2]) - Number(me[3])) <= 0.0015 * Number(me[3]), `Gurt je Element: q_d · M̂ = M_d mit den gezeigten Zahlen (${me ? me.slice(1).join(' · ') : 'fehlt'})`);
    // v mit mehr Stellen als gezeigt: „≈“ statt „=“ in σ_hk und h_E
    const vm = ex('wall-din');
    vm.pressure.rate = { ...vm.pressure.rate, mode: 'direct', v: 0.5556 };
    const vs = pressureSolution(vm, computeAll(vm).fw);
    check(/h_E = v \\cdot t_E = 0\.56 \\cdot [\d.]+ \\approx/.test(vs) && /\\sigma_\{hk\} = \(A \\cdot v \+ B\) \\cdot K_1 = \(\d+ \\cdot 0\.56 \+ \d+\) \\cdot [\d.]+ \\approx/.test(vs), 'v = 0.5556 m/h, gezeigt 0.56: σ_hk und h_E mit „≈“');
    check(/h_E = v \\cdot t_E = [\d.]+ \\cdot [\d.]+ = /.test(pressureSolution(ex('wall-din'), dn.fw)), 'v mit zwei Stellen: h_E mit „=“');
    // Namen der Hersteller zweisprachig (Handelsnamen bleiben), englische Anführungszeichen im Quellenhinweis
    const tm = ex('wall-din');
    tm.system.tie.type = 'peri15';
    const inDe = cardsHtml(tm) + partsHtml(tm);
    let inEn = '';
    let solEn = '';
    let solEnDin = '';
    setLanguage('en', { store: false });
    try {
      inEn = cardsHtml(tm) + partsHtml(tm);
      solEn = pressureSolution(tm, computeAll(tm).fw);
      solEnDin = pressureSolution(ex('wall-din'), dn.fw);
    } finally {
      setLanguage('de', { store: false });
    }
    check(inEn.includes('PERI tie rod DW 15') && inEn.includes('Doka tie rod 15.0') && !/Ankerstab|Tie Rod/.test(inEn) && solEn.includes('Tie PERI tie rod DW 15'), 'Englisch: „PERI tie rod DW 15“, „Doka tie rod 15.0“ (vorher „Doka Ankerstab 15,0“)');
    check(inDe.includes('PERI Ankerstab DW 15') && inDe.includes('Doka Ankerstab 15,0') && !inDe.includes('Tie Rod'), 'Deutsch: „PERI Ankerstab DW 15“ (vorher „PERI Tie Rod DW 15“)');
    check(!solEnDin.includes('„'), 'Englisch: Quellenhinweis ohne deutsche Anführungszeichen');
    // Name eines Teils mit „_“ wird im Lösungsweg nicht zum Index
    const bu = ex('buoy-pipes');
    bu.buoyancy.items[0].name = 'Rohr_DN100';
    const bs = buoyancySolution(bu, computeAll(bu).buoy);
    check(bs.includes('Rohr&#95;DN100') && !bs.includes('<sub>DN100</sub>'), 'Auftrieb: Name „Rohr_DN100“ bleibt Text');
  }));
  groups.push(group('Prüfrunde 12.12. Optik: Massketten, Schrift in der viewBox, Formelzeichen', (check, eqv) => {
    const ex = (id, en = false) => exampleModel(EXAMPLES.find((e) => e.id === id), en);
    // alle Skizzen eines Modells
    const figs = (m) => {
      const all = computeAll(m);
      if (all.trench && all.trench.box) return { sec: trenchBoxFigure(m, all.trench), front: trenchBoxFrontFigure(m, all.trench) };
      if (all.trench) return { sec: trenchSectionFigure(m, all.trench), wall: trenchWallFigure(m, all.trench), front: trenchFrontFigure(m, all.trench), waler: trenchWalerFigure(m, all.trench) };
      if (all.buoy) return { buoy: buoyancyFigure(m, all.buoy) };
      return { sec: pressureFigure(m, all.fw), beam: beamFigure(m, all.fw), front: frontFigure(m, all.fw), slab: all.fw.brace ? slabPlanFigure(m, all.fw) : '', mem: all.fw.members ? memberSectionFigure(m, all.fw) : '' };
    };
    // Texte einer Skizze mit geschätztem Umriss (Breite 0.56 em je Zeichen wie textWidth; gedreht: Länge senkrecht)
    const texts = (svg) => [...svg.matchAll(/<text([^>]*)>([\s\S]*?)<\/text>/g)].map(([, attrs, inner]) => {
      const a = (n) => (new RegExp(` ${n}="([^"]*)"`).exec(attrs) || [])[1];
      const t = inner.replace(/<[^>]+>/g, '').replace(/​/g, '').replace(/&[a-z]+;/g, 'x');
      const size = Number(a('font-size')) || 12;
      const len = t.length * size * 0.56;
      const x = Number(a('x'));
      const y = Number(a('y'));
      const anchor = a('text-anchor') || 'start';
      const rot = /rotate\(-90/.test(attrs);
      const lo = anchor === 'middle' ? -len / 2 : anchor === 'end' ? -len : 0;
      return rot ? { t, rot, x0: x - size, x1: x + 0.3 * size, y0: y - lo - len, y1: y - lo, x, y } : { t, rot, x0: x + lo, x1: x + lo + len, y0: y - size, y1: y + 0.3 * size, x, y };
    });
    const vb = (svg) => /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg).slice(1).map(Number);

    // 1. Jede Schrift liegt in der viewBox, in beiden Sprachen; --sk-w am <svg> = Breite der viewBox (für die
    //    Mindestgrösse auf dem Handy in css/schaler.css)
    for (const en of [false, true]) {
      setLanguage(en ? 'en' : 'de', { store: false });
      const bad = [];
      let skw = true;
      for (const e of EXAMPLES) {
        for (const [key, svg] of Object.entries(figs(ex(e.id, en)))) {
          if (!svg) continue;
          const [W, H] = vb(svg);
          if (!new RegExp(`style="--sk-w:${W}"`).test(svg)) skw = false;
          for (const b of texts(svg)) if (b.x0 < -6 || b.y0 < -3 || b.x1 > W + 6 || b.y1 > H + 3) bad.push(`${e.id}/${key} „${b.t}“`);
        }
      }
      check(bad.length === 0, `${en ? 'EN' : 'DE'}: alle Beschriftungen der ${EXAMPLES.length} Beispiele innerhalb der viewBox${bad.length ? ` – ausserhalb: ${bad.slice(0, 4).join(', ')}` : ''}`);
      check(skw, `${en ? 'EN' : 'DE'}: jede Skizze trägt --sk-w = Breite der viewBox`);
    }
    setLanguage('de', { store: false });

    // 2. „n × s = Summe“ steht auf einem Schild (keine Hilfslinie durch die Zahl) und die Kette geht auf
    for (const id of ['wall-din', 'single-brace', 'single-panel', 'back-rock']) {
      const m = ex(id);
      const svg = frontFigure(m, computeAll(m).fw);
      const groupsOf = [...svg.matchAll(/<rect class="sk-paper sk-dim-plate"[^>]*\/><text class="dim-text"[^>]*>(\d+) × ([\d.]+) = ([\d.]+)<\/text>/g)];
      const all = [...svg.matchAll(/>(\d+) × ([\d.]+) = ([\d.]+)</g)];
      check(all.length > 0 && groupsOf.length === all.length, `${id}: ${all.length} Kettenmass(e) „n × s = Summe“, jedes mit Schild`);
      for (const g of all) eqv(Number(g[1]) * Number(g[2]), Number(g[3]), `${id}: ${g[1]} × ${g[2]} = ${g[3]}`, 2e-3);
    }
    // kurze Wand: kein Sammelmass, das an die Randfelder stösst; die Felder einzeln summieren zu L
    {
      const m = ex('wall-din');
      m.pressure.plan.L = 1.2;
      const svg = frontFigure(m, computeAll(m).fw);
      const tx = texts(svg).filter((b) => !b.rot && /^[\d.]+$/.test(b.t) || / × /.test(b.t));
      const rows = new Map();
      for (const b of tx) rows.set(b.y, [...(rows.get(b.y) || []), b]);
      let clash = 0;
      for (const row of rows.values()) {
        row.sort((p, q) => p.x0 - q.x0);
        for (let i = 1; i < row.length; i++) if (row[i].x0 < row[i - 1].x1 - 3) clash++;
      }
      check(clash === 0, `Wand 1.20 m: Masszahlen einer Kette stossen nicht aneinander (${clash} Überschneidungen)`);
      const top = Math.min(...[...rows.keys()]);
      const sum = rows.get(top).reduce((s, b) => s + (/ × /.test(b.t) ? Number(b.t.split(' = ')[1]) : Number(b.t)), 0);
      eqv(sum, 1.2, 'Wand 1.20 m: Kette der Träger summiert zu L', 1e-3);
    }

    // 3. Senkrechte Masse: zu kleines Feld nicht gedreht über die Schrägstriche
    {
      const m = ex('back-rock');
      const svg = pressureFigure(m, computeAll(m).fw);
      const b = texts(svg).find((x) => /^0\.20( m)?$/.test(x.t));
      check(b && !b.rot && /sk-dim-plate/.test(svg), 'Felswand: 0.20 über dem Spiegel waagrecht zwischen den Hilfslinien');
      check(/class="sk-paper sk-dim-plate"[^>]*\/><text class="dim-text"[^>]*rotate\(-90[^>]*>h<tspan/.test(svg), 'h_s im Druckbild mit Schild (Höhenlinien kreuzen die Zahl nicht)');
      const c = ex('wall-din');
      const w0 = vb(pressureFigure(c, computeAll(c).fw))[0];
      c.system.gurts = [0.3, 0.5, 3.3];
      const svgC = pressureFigure(c, computeAll(c).fw);
      const t20 = texts(svgC).find((x) => x.t === '0.20');
      check(t20 && !t20.rot && t20.x1 <= vb(svgC)[0] && vb(svgC)[0] > w0, 'Gurte 0.20 m auseinander: Zahl waagrecht rechts der Kette, Bild dafür breiter');
      const front = texts(frontFigure(c, computeAll(c).fw)).filter((x) => /^\d\.\d+$/.test(x.t) && x.rot);
      let hit = 0;
      for (let i = 0; i < front.length; i++) for (let j = i + 1; j < front.length; j++) if (Math.abs(front[i].x - front[j].x) < 4 && Math.min(front[i].y1, front[j].y1) - Math.max(front[i].y0, front[j].y0) > 2) hit++;
      check(hit === 0, 'Ansicht mit engen Gurten: gedrehte Masszahlen überschneiden sich nicht');
    }
    // Graben: Wandkopf 0.30 über Gelände steht ausserhalb der Kette, nicht im 0.60-Feld
    {
      const m = ex('trench-soldier');
      const all = computeAll(m);
      for (const [name, svg] of [['Schnitt', trenchSectionFigure(m, all.trench)], ['Ansicht', trenchFrontFigure(m, all.trench)]]) {
        const tx = texts(svg).filter((x) => x.rot && /^\d\.\d\d$/.test(x.t));
        let hit = 0;
        for (let i = 0; i < tx.length; i++) for (let j = i + 1; j < tx.length; j++) if (Math.abs(tx[i].x - tx[j].x) < 4 && Math.min(tx[i].y1, tx[j].y1) - Math.max(tx[i].y0, tx[j].y0) > 0) hit++;
        check(tx.some((x) => x.t === '0.30') && hit === 0, `Rühlwand ${name}: 0.30 und 0.60 der Masskette überschneiden sich nicht`);
      }
    }

    // 4. Formelzeichen: Wort-Indizes aufrecht, Englisch ohne deutsche Reste
    {
      const t = ex('trench-soldier');
      const tr = computeAll(t).trench;
      const de = trenchSolution(t, tr, { explain: true });
      setLanguage('en', { store: false });
      const en = trenchSolution(t, tr, { explain: true });
      const w = ex('wall-din');
      const enW = pressureSolution(w, computeAll(w).fw, { explain: true });
      const bu = ex('buoy-pipes', true);
      const enB = buoyancySolution(bu, computeAll(bu).buoy);
      setLanguage('de', { store: false });
      check(/W_\{\\text\{erf\}\}/.test(de) && /M_\{\\max\}/.test(de) && !/_\{erf\}|_\{max\}/.test(de), 'Graben DE: W_erf und M_max mit aufrechtem Index');
      check(/W_\{\\text\{req\}\}/.test(en) && !/erf\}/.test(en), 'Graben EN: W_req statt W_erf');
      check(/perm\. V = /.test(enW) && !/perm\. Q/.test(enW), 'EN: Träger mit perm. V wie in der Auswahlliste (nicht perm. Q)');
      check(/F_\{\\text\{res\}\}/.test(enB) && /n_\{\\text\{req\}\}/.test(enB) && !/_\{(res|req|perm)\}/.test(enB), 'Auftrieb EN: F_res, n_req, F_perm aufrecht');
    }
  }));

  groups.push(group('Prüfrunde 12.12.: Eingabe, Auswahllisten, Link und Datei', (check) => {
    // Datei oder Link mit veränderten Daten laden (wie fromFile in app.js)
    const load = (fn) => {
      const src = cloneModel(defaultModel());
      fn(src);
      return fromFile(JSON.stringify({ kind: 'schaler', version: 1, model: src }));
    };
    // 1. Auswahllisten: Ein Wert, den die Liste nicht kennt, wird beim Laden zur Vorgabe. Vorher zeigte die Liste ihren
    //    ersten Eintrag, gerechnet wurde aber mit dem anderen Wert.
    const odd = load((s) => {
      Object.assign(s.pressure.plan, { kind: 'kreis' });
      Object.assign(s.pressure.rate, { mode: 'pumpe' });
      s.system.tie.spacingMode = 'auto';
      s.system.brace.spacingMode = '';
      Object.assign(s.buoyancy, { medium: 'oel', gamma: 9, items: [{ kind: 'kugel', gUnit: 't', n: 2 }, 7, null] });
      s.system.kind = 'back';
      s.system.back.base = 'cast15'; // Anker der Bodenplatte, nicht in der Liste der Dübel
    });
    check(odd.pressure.plan.kind === 'wall' && odd.pressure.rate.mode === 'output' && odd.system.tie.spacingMode === 'calc' && odd.system.brace.spacingMode === 'calc', 'unbekannte Werte: Wand, Steiggeschwindigkeit aus Betonierleistung, Abstände berechnen');
    check(odd.buoyancy.medium === 'custom' && odd.buoyancy.gamma === 9, 'unbekanntes Medium: eigene Wichte, die geladene Wichte bleibt');
    const items = odd.buoyancy.items;
    check(items.length === 3 && items[0].kind === 'pipe' && items[0].gUnit === 'kg' && items[0].n === 2, 'Teil mit unbekannter Form und Einheit: Rohr und kg, die Anzahl bleibt');
    items[1].name = 'Kasten';
    check(items[2].name === '' && items[1] !== items[2], 'Teile, die kein Objekt sind: je eine eigene Kopie der Vorgaben (vorher dasselbe Objekt)');
    check(BACK_BASES.includes(odd.system.back.base), `Rückverankerung mit einem Anker der Bodenplatte: Dübel aus der Liste (${odd.system.back.base})`);
    // jede Auswahlliste zeigt nach einem unbekannten Wert genau eine gewählte Option, in allen Beispielen
    const selects = (m) => [...(cardsHtml(m) + partsHtml(m)).matchAll(/<select[^>]*data-path="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)].map((x) => ({ path: x[1], n: (x[2].match(/ selected/g) || []).length }));
    const bad = new Set();
    for (const base of [odd, ...EXAMPLES.map((ex) => exampleModel(ex))]) {
      for (const sel of selects(base)) {
        const src = cloneModel(base);
        setPath(src, sel.path, 'unbekannt');
        const m = fromFile(JSON.stringify({ kind: 'schaler', model: src }));
        const again = selects(m).find((x) => x.path === sel.path);
        if (again && again.n !== 1) bad.add(`${sel.path} = ${JSON.stringify(getPath(m, sel.path))}`);
      }
    }
    check(bad.size === 0, `Auswahllisten nach unbekanntem Wert: immer genau eine Option gewählt${bad.size ? ` – nicht bei ${[...bad].join(', ')}` : ''}`);

    // 2. Meldung nur zu einem sichtbaren Feld: ungültiger Wert, dann Bauteil, Bauart, Schalungsart, Verfahren … gewechselt
    //    (vorher: Stütze mit „Abstand höchstens“, Rahmenschalung mit Stützböcken und Stichmass – Feld verborgen, die
    //    Meldung liess sich nicht beheben). Leere Liste: der Knopf „+ …“ ist das Ziel.
    const ADD = { 'system.gurts': 'add-gurt', 'buoyancy.items': 'add-item', 'trench.levels': 'add-level' };
    const visible = (m, path) => {
      const html = cardsHtml(m) + partsHtml(m);
      return html.includes(`data-path="${path}"`) || html.includes(`data-path="${path}.`) || (!!ADD[path] && html.includes(`data-action="${ADD[path]}"`));
    };
    const numPaths = (m) => [...(cardsHtml(m) + partsHtml(m)).matchAll(/<input type="text"[^>]*data-path="([^"]+)"[^>]*data-unit=/g)].map((x) => x[1]);
    const SWITCH = [['pressure.plan.kind', 'column'], ['system.kind', 'single'], ['system.kind', 'back'], ['system.kind', 'double'], ['system.form', 'panel'], ['system.form', 'girder'], ['pressure.method', 'liquid'], ['pressure.method', 'hydro'], ['pressure.method', 'es'], ['system.gurtMode', 'auto'], ['members.waler.mode', 'element'], ['buoyancy.holder.on', false], ['pressure.din.useTemp', false], ['members.sheet.type', 'muster21'], ['members.beam.type', 'h20'], ['system.tie.type', 'dw15'], ['system.brace.anchor', 'cast15'], ['system.brace.frame', 'custom'], ['pressure.rate.mode', 'direct']];
    const hidden = new Set();
    let cases = 0;
    for (const ex of EXAMPLES.filter((x) => x.model.mode !== 'trench')) {
      const base = exampleModel(ex);
      for (const path of numPaths(base)) {
        for (const [sp, sv] of SWITCH) {
          const m = cloneModel(base);
          setPath(m, path, NaN);
          setPath(m, sp, sv);
          syncCatalog(m, sp);
          cases++;
          for (const x of validate(m)) if (!visible(m, x.path)) hidden.add(`${ex.id}: ${path} ungültig, ${sp} = ${sv} → ${x.path}`);
        }
      }
    }
    check(cases > 1000 && hidden.size === 0, `${cases} Fälle: jede Meldung mit sichtbarem Feld${hidden.size ? ` – nicht: ${[...hidden].slice(0, 4).join('; ')}` : ''}`);
    const col = cloneModel(defaultModel());
    Object.assign(col.system.tie, { spacingMode: 'given', spacing: NaN });
    col.pressure.plan.kind = 'column';
    check(validate(col).length === 0, 'Stütze: kein Ankerabstand geprüft (Anker an den Ecken, Feld verborgen)');
    col.pressure.plan.kind = 'wall';
    check(validate(col).some((x) => x.path === 'system.tie.spacing'), 'Wand: Ankerabstand „höchstens“ geprüft');
    const flat = exampleModel(EXAMPLES[0]);
    flat.members.wLimit = 0;
    check(validate(flat).some((x) => x.path === 'members.wLimit'), 'Trägerschalung: Stichmass geprüft');

    // 3. „+ Gurt“ (app.js über newGurtHeight): oben 0.6 m dazu bis zur Oberkante, dann in die grösste Lücke – nicht
    //    zweimal auf die Oberkante (vorher „Zwei Gurte auf gleicher Höhe“)
    const ng = cloneModel(defaultModel()); // H = 3.0 m, Gurte 0.4, 1.6, 2.7
    const added = [];
    for (let k = 0; k < 4; k++) {
      const y = newGurtHeight(ng);
      added.push(y);
      ng.system.gurts.push(y);
      ng.system.gurts.sort((a, b) => a - b);
    }
    check(added[0] === 3 && added[1] === 1 && new Set(ng.system.gurts).size === ng.system.gurts.length && validate(ng).length === 0, `„+ Gurt“ viermal: ${added.join(', ')} m, keine zwei Gurte auf gleicher Höhe`);
    const ngBad = cloneModel(defaultModel());
    ngBad.pressure.H = NaN;
    ngBad.system.gurts = [NaN];
    check(Number.isFinite(newGurtHeight(ngBad)), '„+ Gurt“ bei ungültiger Höhe: trotzdem eine Zahl');

    // 4. Nutzertext (Titel, Name, Teilnamen) aus einem Link: als Text, nie als HTML
    const evil = '<img src=x onerror=alert(1)>';
    const xs = exampleModel(EXAMPLES.find((ex) => ex.id === 'buoy-pipes'));
    Object.assign(xs, { title: evil, name: evil });
    xs.buoyancy.items[0].name = evil;
    const linked = fromLink(toLink(xs));
    const out = cardsHtml(linked) + buoyancySolution(linked, computeAll(linked).buoy);
    check(linked.title === evil && linked.name === evil && !out.includes('<img') && out.includes('&lt;img'), 'Link mit HTML in Titel, Name und Teilname: Eingabe und Lösungsweg zeigen ihn als Text');
    let threw = false;
    try {
      fromLink('%%%kein-base64');
    } catch {
      threw = true;
    }
    check(threw, 'kaputter Link: Fehler (app.js meldet „Der Link enthält keine gültige Eingabe.“)');

    // 5. Englisch: Formelzeichen der Eingabe wie im Lösungsweg (Grundbruch F_req statt F_erf)
    const tr = cloneModel(defaultModel());
    tr.mode = 'trench';
    tr.trench.heave.on = true;
    setLanguage('en', { store: false });
    let enCards = '';
    try {
      enCards = cardsHtml(tr);
    } finally {
      setLanguage('de', { store: false });
    }
    check(/F<sub>req<\/sub>/.test(enCards) && !/F<sub>erf<\/sub>/.test(enCards), 'Englisch: geforderte Sicherheit F_req');
  }));

  // Ankerabstand „rechnen“: Anker, Gurt und Ebenheit (12.12.). Vorher nur der Anker; Gurt 127 %, Ebenheit 155 %
  groups.push(group('Ankerabstand aus Anker, Gurt und Ebenheit', (check, eqv) => {
    const ex = (id) => exampleModel(EXAMPLES.find((e) => e.id === id));
    const calc = (mod) => {
      const m = ex('wall-members');
      m.system.tie.spacingMode = 'calc';
      if (mod) mod(m);
      return m;
    };
    const m = calc();
    const r = computeAll(m).fw;
    const bw = r.ties.byWaler;
    check(!!bw && bw.a0 === 1.75 && r.ties.a === 1.4 && bw.by.join() === 'waler,flatness', `UPN 120 doppelt: Anker allein 1.75 m, gewählt ${r.ties.a} m (massgebend ${bw && bw.by.join(', ')})`);
    const wl = r.members.waler;
    check(Math.max(wl.etaM, wl.etaV, wl.etaVM) <= 1 && r.members.flatness.eta <= 1, `bei a = 1.40 m halten Gurt (${(wl.etaVM * 100).toFixed(0)} %) und Ebenheit (${(r.members.flatness.eta * 100).toFixed(0)} %)`);
    eqv(r.ties.etaMax, (r.ties.governing.R * 1.4) / 90, 'Anker mit dem kleineren Abstand nachgewiesen');
    check(r.tieRow.n === 9 && r.tieCount === 27, `Ankerstellen neu verteilt: ${r.tieRow.n} je Gurt, ${r.tieCount} Stück`);
    // ein Schritt grösser hält nicht (grösster Abstand in 5-cm-Schritten)
    const up = calc((x) => { x.system.tie.spacingMode = 'given'; x.system.tie.spacing = 1.45; });
    const ru = computeAll(up).fw.members;
    check(Math.max(ru.waler.etaM, ru.waler.etaV, ru.waler.etaVM) > 1 || ru.flatness.eta > 1, 'a = 1.45 m hält nicht');
    // Meldung, Lösungsweg, Ergebnis
    const msg = messages(m, computeAll(m));
    check(msg.some((x) => x.kind === 'note' && x.path === 'system.tie.spacingMode' && /auf a = 1.40 m verkleinert, massgebend: Gurt und Ebenheit/.test(x.text)), 'Hinweis nennt Abstand und Massgebendes');
    const sol = pressureSolution(m, r);
    check(/a_\{\\text\{Anker\}\} = 1.75/.test(sol) && /massgebend: Gurt und Ebenheit/.test(sol) && /hielte der Gurt nicht und wäre die Ebenheit nicht eingehalten/.test(sol), 'Lösungsweg: Abstand aus dem Anker, dann der gewählte (TA10: mit Artikel, Ebenheit „eingehalten“)');
    // vorgegebener Abstand bleibt
    check(!computeAll(ex('wall-members')).fw.ties.byWaler, 'Abstand vorgegeben: unverändert');
    // Ebenheit, die kein Abstand rettet: nur der Gurt bestimmt, Hinweis zu Trägern
    const h = calc((x) => { x.pressure.H = 2; x.system.gurts = [0.3, 1.7]; });
    const rh = computeAll(h);
    check(rh.fw.ties.a === 1.85 && rh.fw.ties.byWaler.etaF0 === null && messages(h, rh).some((x) => x.path === 'members.beam.spacing' && /hilft hier nicht/.test(x.text)), 'Schalhaut und Träger allein über s_zul: a nur aus dem Gurt, Hinweis zu den Trägern');
    // kein Abstand reicht: Warnung am Gurtprofil, Abstand aus dem Anker bleibt
    const n = calc((x) => { x.members.waler.fyk = 5; });
    const rn = computeAll(n);
    check(rn.fw.ties.a === 1.75 && rn.fw.ties.byWaler.a === null && messages(n, rn).some((x) => x.kind === 'warn' && x.path === 'members.waler.profile' && /Kein Ankerabstand ab a = 0.30 m reicht für den Gurt/.test(x.text) && /die Gurte enger setzen/.test(x.text)), 'Gurt viel zu schwach: Warnung, a bleibt 1.75 m (TA10/TA12: mit Artikel)');
    // Stützbock: Bockabstand ebenso, Kräfte je Bock mit dem kleineren e
    const b = ex('single-brace');
    Object.assign(b.system.brace, { frame: 'custom', hd: 2.4, b: 2.5, anchor: 'cast26', count: 2 });
    b.members.waler.profile = 'UPN 80';
    b.members.waler.count = 1;
    const rb = computeAll(b).fw.brace;
    check(rb.byWaler && rb.byWaler.a0 === 2.9 && rb.e === 0.7, `eigener Bock, UPN 80: e = ${rb.byWaler && rb.byWaler.a0} → ${rb.e} m`);
    eqv(rb.per.FA, rb.anchor.FA * rb.e, 'F_A je Bock mit dem kleineren e');
    // Rahmenschalung mit Böcken: nur der Riegel zählt (Ebenheit nach Hersteller)
    const p = ex('single-panel');
    p.members.waler.profile = 'UPN 80';
    p.members.waler.count = 1;
    const rp = computeAll(p).fw;
    check(rp.brace.byWaler && rp.brace.byWaler.etaF0 === null && rp.brace.e === 0.6 && Math.max(rp.panelWaler.etaM, rp.panelWaler.etaVM) <= 1, `Rahmenschalung, Riegel UPN 80: e = 1.25 → ${rp.brace.e} m`);
    check(!computeAll(ex('single-panel')).fw.brace.byWaler, 'Beispiel Rahmenschalung: Riegel hält, e unverändert');
    // Englisch
    setLanguage('en', { store: false });
    const en = messages(m, computeAll(m)).map((x) => x.text).join(' ');
    setLanguage('de', { store: false });
    check(/Tie spacing reduced to a = 1.40 m, governed by the waler and flatness/.test(en), 'Englisch: Hinweis übersetzt');
  }));

  groups.push(group('Ergebniskarte: Urteil, Gruppen, Nachweiszeilen', (check) => {
    const plain = (html) => html.replace(/<[^>]+>/g, '');
    const headOf = (html) => (html.match(/<div class="schr-verdict (\w+)">([\s\S]*?)<div class="schr-panels">/) || []);
    const ringOf = (html) => (html.match(/class="schr-ring (\w+)"[\s\S]*?<strong[^>]*>([^<]*)<\/strong>/) || []);
    const exModel = (id, en = false) => normalizeModel(exampleModel(EXAMPLES.find((x) => x.id === id), en));
    check(etaTone(0.9) === 'good' && etaTone(0.901) === 'tight' && etaTone(1) === 'tight' && etaTone(1.001) === 'bad' && etaTone(NaN) === 'bad' && etaTone(Infinity) === 'bad', 'Farbe nach Ausnutzung: bis 90 % grün, darüber gelb, über 100 % und ohne Wert rot');
    // Kopf zeigt Urteil und höchste Ausnutzung
    const m = exModel('wall-members');
    const all = computeAll(m);
    const sum = summaryHtml(m, all);
    const [, tone, head] = headOf(sum);
    const mb = all.fw.members;
    const etaBeam = Math.max(mb.beam.etaM, mb.beam.etaV);
    check(tone === 'tight' && /Alle 5 Nachweise erfüllt/.test(head) && /Massgebend: Träger/.test(plain(head)), `Kopf: „Alle 5 Nachweise erfüllt“, massgebend der Träger (${tone})`);
    check(ringOf(sum)[1] === 'tight' && ringOf(sum)[2] === `${percentText(etaBeam)} %` && etaBeam > 0.9 && etaBeam <= 1, `Kopf: höchste Ausnutzung ${ringOf(sum)[2]} im Ring, gelb ab 90 %`);
    check(sum.indexOf('schr-verdict') < sum.indexOf('schr-panel') && sum.indexOf('schr-panel') < sum.indexOf('d-head'), 'Reihenfolge: Urteil, Werte, Nachweise');
    check((sum.match(/<section class="schr-panel/g) || []).length === 3 && /Druck<\/h3>[\s\S]*Kräfte<\/h3>[\s\S]*System<\/h3>/.test(sum), 'Werte in drei Gruppen: Druck, Kräfte, System');
    check(new RegExp(`schr-hero-val"><strong>${fixed(all.fw.pressure.sigma, 2).replace('.', '\\.')}</strong><span class="schr-unit">kN/m²`).test(sum) && new RegExp(`<strong>${fixed(all.fw.ties.a, 2).replace('.', '\\.')}</strong><span class="schr-unit">m<`).test(sum), 'Hauptwerte gross: σ_max und Ankerabstand mit Einheit');
    check(all.fw.reactions.every((x) => sum.includes(`<dt>${x.name}</dt><dd>${fixed(x.R, 2)} kN/m</dd>`)), 'Lagerkräfte: eine Zeile je Gurt');
    check(!/class="chip|sol-summary/.test(sum), 'keine alten Kacheln mehr');
    // nicht erfüllt: Zahl, Namen, Ring über 100 % und rot
    const bad = cloneModel(m);
    bad.members.beam.spacing = 0.9;
    const allBad = computeAll(bad);
    const sumBad = summaryHtml(bad, allBad);
    const nBad = (sumBad.match(/class="d-head bad"/g) || []).length;
    const [, toneBad, headBad] = headOf(sumBad);
    check(allBad.issues.length === 0 && nBad >= 1 && toneBad === 'bad' && plain(headBad).includes(`${nBad} von 5 Nachweisen nicht erfüllt`) && /Nicht erfüllt: [^<]*Träger/.test(plain(headBad)), `Träger zu weit: Kopf rot, „${nBad} von 5 Nachweisen nicht erfüllt“ mit Namen`);
    check(ringOf(sumBad)[1] === 'bad' && parseFloat(ringOf(sumBad)[2]) > 100, `nicht erfüllt: Ring rot mit ${ringOf(sumBad)[2]}`);
    setLanguage('en', { store: false });
    const sumEn = summaryHtml(bad, computeAll(bad));
    const okEn = summaryHtml(m, computeAll(m));
    setLanguage('de', { store: false });
    check(plain(headOf(sumEn)[2]).includes(`${nBad} of 5 checks not satisfied`) && /All 5 checks satisfied/.test(okEn) && /Governing: Beam/.test(plain(okEn)) && /highest utilisation/.test(okEn) && /Pressure<\/h3>/.test(okEn), 'Kopf und Gruppen auf Englisch');
    // Warnungen stehen im Kopf, so viele wie in der Liste
    const wm = exModel('single-brace');
    wm.system.brace.frame = 'custom'; // eigener Bock: Warnung „Strebe und Pfosten nicht nachgewiesen“
    const wAll = computeAll(wm);
    const nWarn = messages(wm, wAll).filter((x) => x.kind === 'warn').length;
    check(wAll.issues.length === 0 && nWarn >= 1 && summaryHtml(wm, wAll).includes(`<span class="schr-pill">${nWarn === 1 ? '1 Warnung' : `${nWarn} Warnungen`}</span>`), `Kopf nennt die Warnungen (${nWarn})`);
    check(!/schr-pill/.test(sum) || messages(m, all).some((x) => x.kind === 'warn'), 'ohne Warnung kein Zähler im Kopf');
    // alle Beispiele, beide Sprachen: Kopf zählt die Nachweiszeilen, der Ring zeigt die grösste Ausnutzung der Zeilen
    for (const lang2 of ['de', 'en']) {
      setLanguage(lang2, { store: false });
      for (const ex of EXAMPLES) {
        const em = exModel(ex.id, lang2 === 'en');
        const ea = computeAll(em);
        if (ea.issues.length) { check(false, `${ex.id} (${lang2}): Eingabefehler`); continue; }
        const s = summaryHtml(em, ea);
        const [, t2, h2] = headOf(s);
        const rows = [...s.matchAll(/<div class="d-head (\w+)">[\s\S]*?class="d-eta \w+">([^<]*)</g)];
        if (ea.buoy) {
          check(t2 === (ea.buoy.floats ? 'warn' : 'good') && /schr-side/.test(s) && h2.includes(`${fixed(ea.buoy.res, 3)}<span class="schr-unit">kN`) && rows.length === 0, `${ex.id} (${lang2}): Kopf mit Urteil und F_res, ohne Nachweiszeile`);
        } else {
          const n = rows.length;
          const nb = rows.filter((x) => x[1] === 'bad').length;
          const said = plain(h2).match(lang2 === 'de' ? /Alle (\d+) Nachweise erfüllt|(\d+) von (\d+) Nachweisen nicht erfüllt|(Beide) Nachweise erfüllt/ : /All (\d+) checks satisfied|(\d+) of (\d+) checks not satisfied|(Both) checks satisfied/);
          check(n >= 2 && said && (nb ? Number(said[2]) === nb && Number(said[3]) === n : (said[4] ? n === 2 : Number(said[1]) === n)) && (t2 === 'bad') === (nb > 0), `${ex.id} (${lang2}): Kopf zählt ${n} Nachweise, ${nb} nicht erfüllt (${t2})`);
          const top = rows.map((x) => parseFloat(x[2])).reduce((a, b) => Math.max(a, b), 0);
          check(parseFloat(ringOf(s)[2]) === top && ringOf(s)[1] === (top > 100 ? 'bad' : top > 90 ? 'tight' : 'good'), `${ex.id} (${lang2}): Ring zeigt die höchste Ausnutzung ${ringOf(s)[2]}`);
        }
        check((s.match(/<section class="schr-panel/g) || []).length === 3 && !/NaN|undefined|Infinity/.test(s), `${ex.id} (${lang2}): drei Gruppen, keine leeren Werte`);
      }
    }
    setLanguage('de', { store: false });
    // Graben: Spriess nicht nachweisbar zählt als nicht erfüllt, der Ring nimmt die grösste gerechnete Ausnutzung
    const tm = { trench: normalizeTrench({ ...defaultTrench(), strut: { ...defaultTrench().strut, family: 'ROR', profile: 'ROR 273x4' } }) };
    const tr = computeTrench(tm.trench);
    const ts = trenchSummaryHtml(tm, tr, { warnings: 2 });
    check(tr.strut.res.unsupported && headOf(ts)[1] === 'bad' && /1 von \d Nachweisen nicht erfüllt/.test(plain(headOf(ts)[2])) && /Nicht erfüllt: Spriess/.test(plain(headOf(ts)[2])) && Number.isFinite(parseFloat(ringOf(ts)[2])) && /2 Warnungen/.test(ts), 'Graben, Rohr der Klasse 4: Kopf rot, Spriess genannt, Ring mit Zahl, Warnungen gezählt');
    check(/Boden<\/h3>[\s\S]*Kräfte<\/h3>[\s\S]*Bauteile<\/h3>/.test(ts) && tr.wall.levels.every((lv) => ts.includes(`<dt>Lage ${lv.name}</dt>`)), 'Graben: Gruppen Boden, Kräfte, Bauteile; Lagerkraft je Lage');
    // Bausteine: ohne Nachweis kein Ring, lange Zahl kleiner gesetzt, leere Gruppe entfällt
    check(/Gerechnet, ohne Nachweis/.test(verdictHead([])) && !/schr-ring/.test(verdictHead([])) && panel('x', {}) === '', 'ohne Nachweis: Kopf ohne Ring; Gruppe ohne Inhalt entfällt');
    const big = verdictHead([{ title: 'A', eta: 24.42, state: 'bad' }, { title: 'B', eta: 0.5, state: 'good' }]);
    check(/<strong class="long">2442 %<\/strong>/.test(big) && /stroke-dasharray="163\.4 163\.4"/.test(big) && /1 von 2 Nachweisen nicht erfüllt/.test(big), 'Ring über 100 %: voll, Zahl kleiner gesetzt');
    check(verdictOf([{ title: 'A', eta: 0.5, state: 'good' }]).tone === 'good' && /Nachweis erfüllt/.test(verdictHead([{ title: 'A', eta: 0.5, state: 'good' }])) && !/Massgebend/.test(verdictHead([{ title: 'A', eta: 0.5, state: 'good' }])), 'ein Nachweis: „Nachweis erfüllt“ ohne „Massgebend“');
  }));

  // Rahmenschalungen weiterer Hersteller (12.12.): Werte aus den Unterlagen, Anker im Stoss oder im Element
  groups.push(group('Rahmenschalung weiterer Hersteller', (check, eqv) => {
    const exm = (id) => exampleModel(EXAMPLES.find((e) => e.id === id));
    const NEW = ['doka-framax-plus', 'peri-maximo', 'peri-maximo80', 'peri-trio', 'peri-trio83', 'doka-xlight', 'paschal-logo3', 'noe-top', 'noe-top88', 'meva-mammut-xt', 'hb-manto'];
    for (const id of NEW) {
      const p = PANELS[id];
      const hs = p.heights.map((e) => e.h);
      const zOk = p.heights.every((e) => e.z.length && e.z.every((z, i) => z > 0 && z <= e.h + 1e-9 && (i === 0 || z > e.z[i - 1])));
      const xOk = p.xa ? p.xa.every((x) => x > 0 && x < p.w) && Math.abs(p.a - p.w / 2) < 1e-9 : Math.abs(p.a - p.w) < 1e-9;
      const cOk = (p.combos || []).every(([lo, up]) => hs.includes(lo) && hs.includes(up));
      check(!!p && !!DOCS[p.doc] && /^https:\/\//.test(DOCS[p.doc].url) && p.pzul > 0 && zOk && xOk && cOk && !!TIES[p.tie], `${nm(p.name)}: Unterlage, p_zul ${p.pzul} kN/m², Ankerlagen, Ankerstellen, Aufbauten und Ankerstab`);
    }
    // Aufbauten nur wie in den Unterlagen gezeigt, Ankerlagen der Elemente aufaddiert
    const st = (id) => panelStacks(PANELS[id]).map((x) => `${x.id}:${x.z.join('/')}`).join(' ');
    check(st('doka-framax-plus') === '2.70:0.575/2.125 3.30:0.47/1.65/2.83 2.70+2.70:0.575/2.125/3.275/4.825 3.30+2.70:0.47/1.65/2.83/3.875/5.425 3.30+3.30:0.47/1.65/2.83/3.77/4.95/6.13', 'Framax Xlife plus: 2.70, 3.30, 2.70 + 2.70, 3.30 + 2.70, 3.30 + 3.30 (Doka S. 21, 30, 46)');
    check(st('peri-maximo') === '2.70:0.6/2.1 3.30:0.45/1.65/2.85 2.70+2.70:0.6/2.1/3.3/4.8 3.30+3.30:0.45/1.65/2.85/3.75/4.95/6.15', 'MAXIMO: 2.70, 3.30, 2.70 + 2.70, 3.30 + 3.30 (PERI S. 137, 182)');
    check(panelStacks(PANELS['meva-mammut-xt']).every((x) => x.parts.length === 1), 'Mammut XT: nur einzelne Elemente (Aufstockung ohne gezeigte Kombination)');
    check(st('hb-manto').includes('2.70+1.20:0.53/2.17/3.23/3.876') && !st('hb-manto').includes('1.20+'), 'MANTO: 2.70 + 1.20 mit Ankerlagen 3.23 und 3.876');
    // Anker im Element: zwei je Element, keiner trägt mehr als w/2
    const tribMax = (row, L) => Math.max(...row.xs.map((x, i) => ((i ? (x + row.xs[i - 1]) / 2 : 0) - (i < row.xs.length - 1 ? (x + row.xs[i + 1]) / 2 : L)) * -1));
    for (const id of ['paschal-logo3', 'peri-maximo', 'doka-framax-plus', 'meva-mammut-xt']) {
      const p = PANELS[id];
      for (const L of [1.3, 2.4, 5.0, 7.3, 16]) {
        const row = panelTies(L, p);
        check(row.inner && tribMax(row, L) <= p.a + 0.3 + 1e-9 && row.xs.every((x) => x > 0 && x < L), `${nm(p.name)}, L = ${L} m: ${row.n} Anker im Element, grösste Breite je Anker ${tribMax(row, L).toFixed(2)} m`);
      }
    }
    const lg = panelTies(10, PANELS['paschal-logo3']);
    check(lg.xs.join() === '0.5,1.9,2.9,4.3,5.3,6.7,7.7,9.1,9.5', `LOGO.3, L = 10 m: Anker bei ${lg.xs.join(' · ')} (50/140/50 je 2.40-Element, Rand vor dem Ende)`);
    // Wand mit MAXIMO: Anker MX 15 aus der Unterlage, Kraft je Anker mit a = 1.20 m
    const m = exm('wall-din');
    m.system.form = 'panel';
    syncCatalog(m, 'system.form');
    m.system.panel.type = 'peri-maximo';
    syncCatalog(m, 'system.panel.type');
    m.pressure.H = 2.7;
    const r = computeAll(m).fw;
    check(m.system.tie.type === 'periMX15' && r.ties.F === 100 && r.ties.a === 1.2, `MAXIMO: Anker MX 15 (100 kN), a = ${r.ties.a} m`);
    eqv(r.ties.rows[0].Z, r.reactions[0].R * 1.2, 'Ankerkraft Z = R · w/2');
    check(r.tieRow.inner && r.tieCount === r.tieRow.n * 2, `Ankerstellen im Element: ${r.tieRow.n} je Lage, ${r.tieCount} Stück`);
    const sum = summaryHtml(m, computeAll(m));
    check(/im Element bei x = 0.54 \/ 1.86 m, zwei je Element \(w = 2.40 m\)/.test(sum), 'Ergebnis nennt die Ankerstellen im Element');
    check(/Anker im Element bei x = 0.54 \/ 1.86 m ab dem Elementrand/.test(pressureSolution(m, r)), 'Lösungsweg erklärt die Ankerstellen im Element');
    // einseitiger Anker nur mit seinem System
    const g = cloneModel(m);
    g.system.form = 'girder';
    syncCatalog(g, 'system.form');
    check(g.system.tie.type === 'dw15', `Trägerschalung: Anker MX 15 nicht wählbar, zurück auf ${g.system.tie.type}`);
    const pl = cloneModel(m);
    pl.system.panel.type = 'doka-framax-plus';
    syncCatalog(pl, 'system.panel.type');
    check(pl.system.tie.type === 'dokaPlus20' && computeAll(pl).fw.ties.F === 152, 'Framax Xlife plus: Ankerstab 20,0 einseitig, 152 kN');
    // Quellenliste nennt die Unterlage des gewählten Systems
    check(sourcesHtml(m, computeAll(m)).includes('maximo-mx-15.pdf'), 'Quellen: PERI MAXIMO-Anleitung verlinkt');
    // Skizze: Ankerkette ab dem Wandende, Anker an den Stellen im Element
    const fr = frontFigure(m, r);
    check(!/NaN|undefined/.test(fr) && /0\.54/.test(fr), 'Ansicht: Ankerstellen im Element bemasst');
  }));

  // PERI TRIO 330 und MAXIMO mit DW 20 (14.12.): Werte aus den PERI-Anleitungen (UK), Druck passend zu Anker und Ebenheit
  groups.push(group('Rahmenschalung PERI TRIO 330 und MAXIMO DW 20', (check, eqv) => {
    const st = (id) => panelStacks(PANELS[id]).map((x) => `${x.id}:${x.z.join('/')}`).join(' ');
    // Druck je Eintrag: TRIO DW 15 bis 60 (ab 61 kN/m² DW 20, S. 23), DW 20 mit 83 bei Zeile 6 (S. 4); MAXIMO DW 20: 80 (S. 7)
    const want = { 'peri-trio': [60, 'peri15', /Zeile 7/], 'peri-trio83': [83, 'peri20', /Zeile 6/], 'peri-maximo80': [80, 'peri20', /Zeile 7/] };
    for (const [id, [pz, tie, line]] of Object.entries(want)) {
      const p = PANELS[id];
      check(p.pzul === pz && p.tie === tie && line.test(p.cond[0]) && p.look === 'domino' && panelSystem(id).key === 'domino', `${nm(p.name)}: p_zul = ${pz} kN/m², Anker ${tie}, ${line.source}, gezeichnet als PERI-Stahlrahmen`);
    }
    check(DOCS.periTrio && /peri\.ltd\.uk/.test(DOCS.periTrio.url) && PANELS['peri-trio'].doc === 'periTrio' && PANELS['peri-maximo80'].doc === 'periMaximo', 'Quellen: TRIO-Anleitung PERI UK 01/2017, MAXIMO DW 20 aus der MX-15-Anleitung');
    // TRIO 330: Reihen 1 + 3 bei 3.30 m (S. 72), Element 1.20 mit 200/1000 (S. 83); Aufstockung nur nach Poster 330
    check(st('peri-trio') === '1.20:0.2/1 3.30:0.575/2.125' && st('peri-trio83') === st('peri-trio'), `TRIO 330: nur einzelne Elemente 1.20 und 3.30 (${st('peri-trio')})`);
    check(st('peri-maximo80') === st('peri-maximo') && PANELS['peri-maximo80'].xa.join() === PANELS['peri-maximo'].xa.join(), 'MAXIMO DW 20: gleiche Elemente, Ankerstellen und Aufbauten wie MX 15');
    check(panelStack(PANELS['peri-trio'], 'auto', 1.0).id === '1.20' && panelStack(PANELS['peri-trio'], 'auto', 2.7).id === '3.30' && panelStack(PANELS['peri-trio'], 'auto', 3.4) === null, 'TRIO: H = 1.00 → 1.20, H = 2.70 → 3.30, H = 3.40 → kein Aufbau');
    // Wand mit TRIO 330: Anker im Element bei 0.54 / 1.86 m, Kraft je Anker mit a = 1.20 m
    const m = exampleModel(EXAMPLES.find((e) => e.id === 'wall-din'));
    m.system.form = 'panel';
    syncCatalog(m, 'system.form');
    m.system.panel.type = 'peri-trio';
    syncCatalog(m, 'system.panel.type');
    m.pressure.H = 3.3;
    const r = computeAll(m).fw;
    check(m.system.tie.type === 'peri15' && r.ties.F === 90 && r.ties.a === 1.2 && r.tieRow.inner && r.tieRow.xs.slice(0, 2).join() === '0.54,1.86', `TRIO 330: Anker DW 15 (90 kN), a = ${r.ties.a} m, Anker im Element`);
    check(r.gurts.join('/') === '0.575/2.125' && r.panel.stack.id === '3.30', `TRIO 330: Ankerlagen ${r.gurts.join(' / ')} m`);
    eqv(r.ties.rows[0].Z, r.reactions[0].R * 1.2, 'TRIO: Ankerkraft Z = R · w/2');
    eqv(r.panel.eta, r.pressure.sigma / 60, 'TRIO DW 15: Ausnutzung σ_max / 60');
    const m83 = cloneModel(m);
    m83.system.panel.type = 'peri-trio83';
    syncCatalog(m83, 'system.panel.type');
    const r83 = computeAll(m83).fw;
    check(m83.system.tie.type === 'peri20' && r83.ties.F === 150, 'TRIO DW 20: Anker DW 20 mit 150 kN');
    eqv(r83.panel.eta, r83.pressure.sigma / 83, 'TRIO DW 20: Ausnutzung σ_max / 83');
    const low = cloneModel(m);
    low.pressure.H = 3.4;
    check(validate(low).some((e) => e.path === 'system.panel.stack'), 'TRIO höher als 3.30: Hinweis, Elemente zu niedrig');
    check(sourcesHtml(m, computeAll(m)).includes('downloads/80531'), 'Quellen: TRIO-Anleitung verlinkt');
    const mx = cloneModel(m);
    mx.system.panel.type = 'peri-maximo80';
    syncCatalog(mx, 'system.panel.type');
    mx.pressure.H = 2.7;
    const rx = computeAll(mx).fw;
    check(mx.system.tie.type === 'peri20' && rx.ties.F === 150 && rx.gurts.join('/') === '0.6/2.1' && /maximo-mx-15\.pdf/.test(sourcesHtml(mx, computeAll(mx))), 'MAXIMO DW 20: Anker DW 20 (150 kN), Ankerlagen 0.6 / 2.1, Quelle MX-15-Anleitung');
    const svg = pressureFigure(m, r) + frontFigure(m, r);
    check(!/NaN|undefined|Infinity/.test(svg) && /0\.54/.test(svg), 'Skizze TRIO: ohne leere Werte, Ankerstellen im Element bemasst');
  }));

  groups.push(...round1412Groups());
  groups.push(round2212Group());
  groups.push(round2212TextGroup());
  return groups;
}

// Prüfrunde 22.12.: Linien wie auf einem Bauplan (Wunsch des Nutzers) und genauer gezeichnete Produkte (Ankerplatte,
// Flügelmutter, Gewinde, Sechskantmutter an den Spindeln)
// Prüfrunde 22.12., Textfunde (Prüfer A/B, vom dritten Prüfer bestätigt): je Fund eine Prüfung, DE und EN
function round2212TextGroup() {
  return group('Prüfrunde 22.12.: Texte (Textprüfer, bestätigt)', (check) => {
    const run = (id, lng, patch) => {
      setLanguage(lng, { store: false });
      const m0 = exampleModel(EXAMPLES.find((e) => e.id === id), lng === 'en');
      if (patch) patch(m0);
      const m = normalizeModel(m0);
      const all = computeAll(m);
      const msgs = all.fw || all.buoy || all.trench ? messages(m, all) : [];
      const sol = all.trench ? trenchSolution(m, all.trench) : all.buoy ? buoyancySolution(m, all.buoy) : all.fw ? pressureSolution(m, all.fw) : '';
      const txt = (h) => String(h).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
      return { m, all, msg: msgs.map((x) => x.text).join(' '), sol: txt(sol), sum: all.fw || all.buoy || all.trench ? txt(summaryHtml(m, all, msgs)) : '', issues: (all.issues || []).map((x) => x.text).join(' ') };
    };
    try {
      // TA2: negative Lagerkraft bei Flüssigkeit „zur Flüssigkeit hin“, bei Rahmenschalung keine „Gurte“
      const liq = (lng) => run('single-brace', lng, (m) => { m.pressure.method = 'liquid'; m.pressure.liquid = { gamma: 10, level: 2.7 }; });
      const lde = liq('de');
      const len = liq('en');
      check(lde.all.fw.Rmin < 0 && /zieht die Schalung zur Flüssigkeit hin/.test(lde.sol) && !/zum Beton hin/.test(lde.sol) && /towards the liquid/.test(len.sol), 'TA2: Flüssigkeit, negative Lagerkraft – Lösungsweg „zur Flüssigkeit hin“ (DE/EN)');
      const man = run('wall-din', 'de', (m) => { m.system.form = 'panel'; m.system.panel = { type: 'hb-manto', stack: 'auto' }; m.pressure.rate.Q = 12; });
      const negBelow = man.all.fw.reactions.some((q) => q.R < -1e-9 && q.s < man.all.fw.H);
      check(!negBelow || (/Eine Ankerlage bekommt rechnerisch eine negative Kraft/.test(man.sol) && !/Gurte anders verteilen/.test(man.sol)), 'TA2: Rahmenschalung, negative Ankerlage unter dem Spiegel – keine „Gurte“ im Lösungsweg');
      // TA3: Aufzählung der passenden Böcke trennt nicht im Namen
      for (const lng of ['de', 'en']) {
        const s3 = run('single-panel', lng, (m) => { m.system.panel = { type: 'hb-manto', stack: 'auto' }; m.pressure.H = 3.1; });
        const all3 = s3.issues + ' ' + s3.msg;
        check(/Passend wäre|would fit/.test(all3) ? !/Variabel (oder|or) Typ|Variabel (oder|or) type/.test(all3) : true, `TA3: passende Böcke ohne „Variabel oder Typ B“ (${lng})`);
      }
      // TA7a: Holzspriess in der EN-Skizze übersetzt
      setLanguage('en', { store: false });
      for (const b of [1.0, 2.4]) {
        const tm = exampleModel(EXAMPLES.find((e) => e.id === 'trench-sheets'), true);
        tm.trench.strut.family = 'HOLZ';
        tm.trench.strut.profile = 'Kantholz 10/10';
        tm.trench.width = b;
        const tn = normalizeModel(tm);
        const svg = trenchSectionFigure(tn, computeAll(tn).trench);
        check(!/Kantholz|Rundholz/.test(svg) && /Squared timber/.test(svg), `TA7a: EN-Skizze Holzspriess übersetzt (b = ${b} m)`);
      }
      // TA7b, TA8b, TA8c: EN-Wörter im Lösungsweg
      const svb = run('wall-din', 'en', (m) => { m.pressure.din.cls = 'SVB'; });
      check(/Consistency SCC/.test(svb.sol) && !/Consistency SVB/.test(svb.sol), 'TA7b: EN „Consistency SCC“ statt „SVB“');
      const din = run('wall-din', 'en');
      check(!/Final setting t_E|Final setting tE/.test(din.sol), 'TA8b: EN „Final setting time t_E“');
      const frx = run('wall-din', 'en', (m) => { m.system.form = 'panel'; m.system.panel = { type: 'doka-framax', stack: 'auto' }; });
      check(!/with his tie/.test(frx.sol) && /manufacturer’s tie arrangement/.test(frx.sol), 'TA8c: EN „the manufacturer’s tie arrangement“ statt „his“');
      // TA12: einhäuptig „Bockabstand“ statt „Ankerabstand“
      const flat = run('single-brace', 'de', (m) => { m.pressure.method = 'hydro'; });
      const flatEn = run('single-brace', 'en', (m) => { m.pressure.method = 'hydro'; });
      check(!/kleinerer Ankerabstand hilft/.test(flat.msg) && (!/hilft hier nicht/.test(flat.msg) || /kleinerer Bockabstand hilft hier nicht/.test(flat.msg)) && !/smaller tie spacing/.test(flatEn.msg), 'TA12: einhäuptig „Ein kleinerer Bockabstand hilft hier nicht“ (DE/EN)');
      // TB15: Hinweis SVB nennt die Auswahl wie sie heisst
      const svbDe = run('wall-din', 'de', (m) => { m.pressure.din.cls = 'SVB'; });
      check(/Verfahren „Frischbeton voll hydrostatisch“/.test(svbDe.msg) && /method “Fresh concrete fully hydrostatic”/.test(svb.msg), 'TB15: SVB-Hinweis nennt „Frischbeton voll hydrostatisch“ (DE/EN)');
      // TB2: Spundbohlen heissen nicht „Dielen“, EN „sheet piles“; Kanaldielen bleiben „Dielen“
      const pitDe = run('trench-pit', 'de');
      const pitEn = run('trench-pit', 'en');
      const shDe = run('trench-sheets', 'de');
      check(/Wand \(Spundbohlen\)/.test(pitDe.sol) && /Spundbohlen \(Biegung\)/.test(pitDe.sum) && !/Dielen/.test(pitDe.sum) && /Wall \(sheet piles\)/.test(pitEn.sol) && /Sheet piles \(bending\)/.test(pitEn.sum)
        && /Wand \(Dielen\)/.test(shDe.sol) && /Dielen \(Biegung\)/.test(shDe.sum), 'TB2: Larssen „Spundbohlen“ / „sheet piles“, Kanaldielen „Dielen“');
      // TB3: Holzspriess im Graben – „der Graben steht … offen“
      const wood = run('trench-sheets', 'de', (m) => { m.trench.strut.family = 'HOLZ'; m.trench.strut.profile = 'Rundholz Ø16'; m.trench.width = 1.0; });
      check(/der Graben steht 1 Woche bis 6 Monate offen/.test(wood.sol) && !/die Baugrube steht/.test(wood.sol), 'TB3: Holzspriess „der Graben steht … offen“');
      // TB4: Stahlsorte nennt nur die Stahlteile
      const lab = (id, patch) => { const r0 = run(id, 'de', patch); return cardsHtml(r0.m).replace(/<[^>]*>/g, ' '); };
      const lSheet = lab('trench-sheets');
      const lWood = lab('trench-sheets', (m) => { m.trench.strut.family = 'HOLZ'; m.trench.strut.profile = 'Rundholz Ø16'; });
      const lSold = lab('trench-soldier');
      check(/Stahlsorte Longarine und Spriess/.test(lSheet) && !/Stahlsorte Träger/.test(lSheet) && /Stahlsorte Longarine(?! und)/.test(lWood) && !/Stahlsorte Longarine und Spriess/.test(lWood) && /Stahlsorte Träger/.test(lSold), 'TB4: Stahlsorte nur für die vorhandenen Stahlteile');
      // TB5: EN „Toe pinned“ wie die Auswahl
      const pin = run('trench-sheets', 'en', (m) => { m.trench.foot = 'pinned'; });
      check(/Toe pinned/.test(pin.msg) && !/Toe supported/.test(pin.msg), 'TB5: EN „Toe pinned“');
      // TB8: Grabenmeldungen gerundet, mit Minus, ohne Folgemeldungen bei ungültiger Tiefe
      setLanguage('de', { store: false });
      const vmsgs = (patch) => { const tt = normalizeModel(exampleModel(EXAMPLES.find((e) => e.id === 'trench-sheets'))).trench; patch(tt); const out = []; validateTrench(tt, (ok, path, de) => { if (!ok) out.push(de); }); return out; };
      const neg = vmsgs((tt) => { tt.h = -5; });
      check(neg.length === 1 && /Grabentiefe/.test(neg[0]), `TB8: h = −5 → nur die Meldung zu h (${neg.length})`);
      const odd = vmsgs((tt) => { tt.h = 3.123456; tt.strut.alpha = 40; });
      check(odd.some((x) => /h = 3\.12 m/.test(x)) && !odd.some((x) => /3\.123456/.test(x)), 'TB8: h in der Meldung gerundet');
      const tight = vmsgs((tt) => { tt.strut.family = 'KS'; tt.strut.profile = 'Perfekt Ø32 Gr. 1'; tt.width = 0.3; tt.waler.profile = 'HEB 160'; });
      check(tight.some((x) => /b − 2 · h_L = −0\.\d\d m/.test(x)) && !tight.some((x) => /= -\d/.test(x)), 'TB8: negative Länge mit echtem Minus');
      // TB13: Auftrieb mit mehreren Teilen in der Mehrzahl, Teile in kg mit Namen
      const bp = run('buoy-pipes', 'de');
      const bw = run('buoy-water', 'de');
      check(/Teile/.test(bp.sum) && !/das Teil/.test(bp.sum) && !/Teil schwimmt auf/.test(bp.sum) && /hält die Teile unten/.test(bp.sol), 'TB13: mehrere Teile – Kurzergebnis in der Mehrzahl');
      const nW = bw.m.buoyancy.items.reduce((sum, x) => sum + (x.n || 1), 0);
      check(nW > 1 || (/hält das Teil unten/.test(bw.sol) && !/die Teile unten/.test(bw.sol)), 'TB13: ein Teil – Lösungsweg in der Einzahl');
      const kgItem = bp.m.buoyancy.items.findIndex((x) => x.gUnit === 'kg');
      check(kgItem < 0 || bp.sol.includes(`${bp.m.buoyancy.items[kgItem].name || `Teil ${kgItem + 1}`}: g = `), 'TB13: Teil in kg mit Namen im Schritt Eigengewicht');
      // TB17: EN-Feldnamen mit „for“
      setLanguage('en', { store: false });
      const enCards = cardsHtml(normalizeModel(exampleModel(EXAMPLES.find((e) => e.id === 'buoy-water'), true))) + cardsHtml(normalizeModel(exampleModel(EXAMPLES.find((e) => e.id === 'trench-pit'), true)));
      check(/Load factor for uplift/.test(enCards) && /Load factor for self-weight/.test(enCards) && /Partial factor for sliding/.test(enCards) && !/Load factor uplift|Resistance factor steel|Partial factor sliding/.test(enCards), 'TB17: EN-Feldnamen „Load factor for uplift“ usw.');
      // TB18: Trägerabstand mit Obergrenze
      const far = run('wall-members', 'de', (m) => { m.members.beam.spacing = 100; });
      check(/Trägerabstand 0\.05 bis 2 m eingeben/.test(far.issues) && !/e\+\d/.test(far.issues), 'TB18: Trägerabstand 100 m → Meldung, keine Riesenzahl');
      // TA7d: EN-Auswahl erklärt „Gr.“
      setLanguage('en', { store: false });
      const ksM = exampleModel(EXAMPLES.find((e) => e.id === 'trench-sheets'), true);
      ksM.trench.strut.family = 'KS';
      ksM.trench.strut.profile = 'Perfekt Ø32 Gr. 1';
      const ksOpts = cardsHtml(normalizeModel(ksM));
      check(/Perfekt Ø32 Gr\. 2 \(size 2\) ·/.test(ksOpts) && /Perfekt Ø32 Gr\. 1a \(size 1a\) ·/.test(ksOpts), 'TA7d: EN-Auswahl erklärt „Gr. 2 (size 2)“, auch „1a“');
      // TA11/TB20: Quellen mit Stand, Seite bzw. Abrufdatum (am 22.12. neu abgerufen)
      setLanguage('de', { store: false });
      const srcDe = sourcesHtml();
      check(['S. 33–38', 'Tab. 2.3 S. 35', 'PDF-S. 6–8', 'am 10.12.2026 freigegeben', 'Abschnitt 5.4, S. 75–78', 'Ausgabe 2026-V3', 'S. STB-87', 'Variabel 11/2019, S. 46', 'AL 10/2022, S. 36',
        'Seite 10 von 11', 'Lecture 7, Abschnitt 7.1, Seite 5', 'am 11.12.2026 freigegeben', 'Kanaldielen S. 18', 'SCIA Engineer 21', 'Professional 2015'].every((x) => srcDe.includes(x)),
      'TA11: Quellen DE mit Stand, Seite und Freigabedatum (Leseprobe, Musterlösung, Ertingshausen, ArcelorMittal, MEVA, Doka, NPTEL, Lehmann, Hirnböck, Robot, SCIA)');
      check(!/abgerufen \d{2}\/\d{4}/.test(srcDe) && (srcDe.match(/abgerufen 22\.12\.2026/g) || []).length >= 15, 'TA11: Abrufdatum überall als Tag (keine „abgerufen 12/2026“ mehr)');
      // TB6: eine Form für Herstellerunterlagen – eine Klammer, Art in der Sprache der App, „pp.“ bei Bereichen
      check(Object.values({ ...DOCS, ...BOX_DOCS }).every((d) => d.by && d.title && DOC_KIND[d.kind] && (d.stand || /^\d{2}\.\d{2}\.\d{4}$/.test(d.retrieved))), 'TB6: jede Herstellerunterlage mit Hersteller, Titel, Art und Stand oder Abrufdatum');
      check(!/\) \(\d/.test(srcDe) && /Leichtbox 300er Serie<\/em> \(Auszug, über Robert Aebi AG\), Stand 04\/2020/.test(srcDe), 'TB6: DE eine Klammer „(Auszug, über Robert Aebi AG), Stand 04/2020“');
      setLanguage('en', { store: false });
      const srcEn = sourcesHtml();
      const boxEn = run('trench-box', 'en', (mm) => { mm.trench.box.system = 'sbh300'; }).sol;
      check(!/edition undated|ohne Datum|abgerufen|Anwenderinformation|Datenblatt|Broschüre|Aufbau- und Verwendungsanleitung/.test(srcEn.replace(/<em>[^<]*<\/em>|<a [^>]*>/g, '')) && /\(user information 999816201\), edition 10\/2022/.test(srcEn) && /\(data sheet\), undated, retrieved 22\.12\.2026/.test(srcEn),
        'TB6: EN Art übersetzt („user information“, „data sheet“), „undated, retrieved 22.12.2026“');
      check(/edition 04\/2020, pp\. 40–42/.test(boxEn) && !/\) \(04\/2020\)/.test(boxEn) && pageRef('40–42') === 'pp. 40–42' && pageRef('STB-87') === 'p. STB-87' && pageRef('3, 7') === 'pp. 3, 7' && pageRef(7) === 'p. 7',
        'TB6: EN Rechenweg Box „edition 04/2020, pp. 40–42“, pageRef p./pp.');
    } finally {
      setLanguage('de', { store: false });
    }
  });
}

function round2212Group() {
  return group('Prüfrunde 22.12.: Linien wie auf dem Bauplan, Anker und Muttern genauer', (check) => {
    const exm = (id) => exampleModel(EXAMPLES.find((e) => e.id === id));
    const widths = (svg, cls) => [...new Set([...svg.matchAll(new RegExp(`<line class="${cls}"[^>]*? stroke-width="([^"]+)"`, 'g'))].map((x) => Number(x[1])))];
    const before = fwStyleNow();
    try {
      for (const st of FW_STYLES) {
        setFwStyle(st, { store: false });
        const lw = sketchKit('lw-test', st).lw;
        const m = exm('wall-din');
        const sec = pressureFigure(m, computeAll(m).fw);
        const t = exm('trench-pit');
        const tsec = trenchSectionFigure(t, computeAll(t).trench);
        const ok = lw.cut > lw.ground && lw.ground > lw.edge && lw.edge > lw.dim && lw.dim >= lw.ext && lw.ext >= lw.hatch - 0.15
          && [sec, tsec].every((svg) => widths(svg, '(?:dim|skd|pdim)-line').join() === String(lw.dim) && widths(svg, '(?:dim|skd|pdim)-ext').join() === String(lw.ext))
          && new RegExp(`class="sk-conc-edge"[^>]*stroke-width="${lw.cut}"`).test(sec);
        check(ok, `Stil ${st}: Schnittkante ${lw.cut} > Gelände ${lw.ground} > Kante ${lw.edge} > Masslinie ${lw.dim} ≥ Hilfslinie ${lw.ext} (Schalung und Baugrube)`);
      }
      setFwStyle('hatch', { store: false });
      const m = exm('wall-din');
      const fw = computeAll(m).fw;
      const sec = pressureFigure(m, fw);
      const front = frontFigure(m, fw);
      const n = fw.reactions.length;
      const cnt = (s, re) => (s.match(re) || []).length;
      check(cnt(sec, /class="sk-steel sk-tie-collar"/g) === 2 * n && cnt(sec, /class="sk-thread"/g) === 2 * n && cnt(sec, /class="sk-steel-wing"/g) === 2 * n, 'Schnitt: Ankerplatte mit Kragen, Flügelmutter mit zwei Flügeln, Stabende mit Gewinde – beidseits je Anker');
      check(cnt(front, /class="sk-tie-wing"/g) === cnt(front, /class="sk-tie"/g) && cnt(front, /<circle class="sk-tie-plate"/g) === cnt(front, /class="sk-tie"/g) && !/class="sk-tie"><rect/.test(front), 'Ansicht: runde Ankerplatte (Superplatte) mit Flügelmutter an jeder Ankerstelle');
      const mem = memberSectionFigure(exm('wall-members'), computeAll(exm('wall-members')).fw);
      check(cnt(mem, /class="sk-thread"/g) === 1 && cnt(mem, /class="sk-steel-wing"/g) === 1, 'Querschnitt des Gurts: dieselbe Flügelmutter, Gewinde am Stabende');
      const b = exm('single-brace');
      const bs = pressureFigure(b, computeAll(b).fw);
      check(cnt(bs, /class="sk-steel-wing"/g) >= 1 && cnt(bs, /class="sk-thread"/g) >= 1, 'Stützbock: Anker mit Flügelmutter und Gewinde');
      const face = /<path class="sk-brace-out" d="M[\d.]+,[\d.]+ H[\d.]+ M[\d.]+,[\d.]+ H[\d.]+"/g;
      const bx = exm('trench-box');
      const bxr = computeAll(bx).trench;
      check(cnt(trenchBoxFigure(bx, bxr), face) === boxStrutLevels(bxr.box).length, 'Verbaubox: Sechskantmutter an jeder Spindel');
      const ts = exm('trench-sheets');
      const tsr = computeAll(ts).trench;
      check(cnt(trenchSectionFigure(ts, tsr), face) === tsr.wall.levels.length, 'Graben: Sechskantmutter an der Spindel jedes Spriesses');
      // Optikrunde 22.12. (Fable): Produkte genauer – Spindel mit Gewindeumriss, Stellmutter mit Knebel, Verbaubox mit
      // Schneide, Stecklaschen, Anschlagösen und Strebenaufnahmen, Gewinderippen am Ankerstab, Schrauben als Sechskant
      const tsf = trenchSectionFigure(ts, tsr);
      const bxs = trenchBoxFigure(bx, bxr);
      const bxf = trenchBoxFrontFigure(bx, bxr);
      const nLv = boxStrutLevels(bxr.box).length;
      check(cnt(tsf, /sk-thread-line"/g) === tsr.wall.levels.length && cnt(tsf, /sk-nut-handle"/g) === tsr.wall.levels.length && cnt(bxs, /sk-thread-line"/g) === nLv && cnt(bxs, /sk-nut-handle"/g) === nLv, 'Spriess und Strebe: Spindel mit Gewindegängen, Stellmutter mit Knebel je Lage');
      check(cnt(bxs, /sk-box-eye"/g) === 2 && cnt(bxf, /sk-box-eye"/g) === 2 && cnt(bxf, /sk-box-bolt"/g) === 2 * nLv + (bx.trench.box.top > 0 ? 2 : 0) && !/NaN|undefined/.test(bxs + bxf), 'Verbaubox: Anschlagösen, Strebenaufnahmen mit Schrauben, Stecklaschen am Stoss');
      // Änderungsprüfung F-3: unter der Fase der Schneide läuft die Sohle bis an die Spitze (je Platte eine Linie über die Basis
      // des weissen Dreiecks)
      const bevels = [...bxs.matchAll(/<polygon class="sk-paper" points="([\d.]+),[\d.]+ ([\d.]+),([\d.]+) [\d.]+,[\d.]+"/g)];
      check(bevels.length === 2 && bevels.every((m) => new RegExp(`<line class="sk-ground" x1="${m[2]}" y1="${r1(Number(m[3]) - 0.5)}" x2="${m[1]}"`).test(bxs)), 'Verbaubox: Sohle bis an die Spitze der Schneide (beide Platten)');
      check(cnt(mem, /class="sk-thread sk-thread-rod"/g) === 1 && cnt(mem, /class="sk-steel sk-tie-collar"/g) === 1, 'Querschnitt des Gurts: Gewinderippen am Ankerstab, Ankerplatte mit Kragen');
      check(cnt(bs, /<polygon class="sk-bolt"/g) === cnt(bs, /class="sk-bolt"/g) && cnt(bs, /class="sk-bolt"/g) >= 1, 'Stützbock: Schrauben am Gurt als Sechskant');
      // Änderungsprüfung F-6: Fussspindel mit Stellmutter und Knebel kommt in keinem Beispiel vor – PERI SB-B+C hat sie
      const sbc = exm('single-brace');
      sbc.system.brace.frame = 'peri-sb-bc';
      const sbcFig = pressureFigure(sbc, computeAll(sbc).fw);
      check(computeAll(sbc).issues.length === 0 && cnt(sbcFig, /sk-nut-handle"/g) >= 1 && cnt(sbcFig, /sk-brace-nut"/g) === cnt(sbcFig, /sk-nut-handle"/g) && !/NaN|undefined/.test(sbcFig), 'Stützbock PERI SB-B+C: Fussspindel mit Stellmutter und Knebel, ohne NaN');
      // Ankerstellen der Ansicht bleiben ausgeschrieben (kein <use>: das dunkle Thema erreicht dessen Kopien nicht)
      check(!/<use /.test(front), 'Ansicht: Ankerstellen ausgeschrieben, kein <use>');
      // Druck: jedes Muster aller Skizzen (14 Beispiele × 5 Stile) lässt sich als Linien auslegen (sonst Pixelbild im PDF)
      const seen = new Map();
      for (const st of FW_STYLES) {
        setFwStyle(st, { store: false });
        for (const ex of EXAMPLES) {
          const em = exampleModel(ex);
          const all = computeAll(em);
          const svgs = all.trench ? (all.trench.box ? [trenchBoxFigure(em, all.trench), trenchBoxFrontFigure(em, all.trench)] : [trenchSectionFigure(em, all.trench), trenchWallFigure(em, all.trench), trenchFrontFigure(em, all.trench), trenchWalerFigure(em, all.trench)])
            : all.buoy ? [buoyancyFigure(em, all.buoy)] : [pressureFigure(em, all.fw), frontFigure(em, all.fw), ...(all.fw.brace ? [slabPlanFigure(em, all.fw)] : []), ...(all.fw.members ? [memberSectionFigure(em, all.fw)] : [])];
          for (const svg of svgs) for (const p of (svg || '').matchAll(/<pattern id="([^"]+)" width="([\d.]+)" height="([\d.]+)"[^>]*?(?: patternTransform="([^"]*)")?>(.*?)<\/pattern>/g)) seen.set(p[1], { width: Number(p[2]), height: Number(p[3]), transform: p[4] || '', body: p[5] });
        }
      }
      setFwStyle('hatch', { store: false });
      const open = [...seen].filter(([, p]) => { const d = hatchPaths(p, { x: 40, y: 60, width: 420, height: 260 }); return !d || /NaN|undefined|null/.test(d); }).map(([id]) => id);
      check(seen.size > 30 && !open.length, `Druck: ${seen.size} Muster werden zu Linien${open.length ? ` – nicht: ${open.slice(0, 4).join(', ')}` : ''}`);
      check(shiftPath('M0,18A18,18 0 0 1 18,0M2,1.6h0V4H3Z', 10, 20) === 'M10,38A18,18,0,0,1,28,20M12,21.6h0V24H13Z' && shiftPath('M1,2 x3', 0, 0) === null, 'Druck: Pfad verschieben – absolute Befehle (M, A, V, H) mit Versatz, relative unverändert');
      const rows = [...hatchPaths({ width: 5, height: 5, body: '<line x1="-1" y1="2.5" x2="6" y2="2.5" stroke="#000" stroke-width="0.6"/>' }, { x: 0, y: 0, width: 50, height: 20 }).matchAll(/M(-?[\d.]+),(-?[\d.]+)H(-?[\d.]+)/g)].map((x) => x.slice(1).map(Number));
      check([2.5, 7.5, 12.5, 17.5].every((y) => rows.some((r) => r[1] === y && r[0] <= 0 && r[2] >= 50)) && hatchPaths({ width: 5, height: 5, body: '<rect width="2" height="2" fill="red"/>' }, { x: 0, y: 0, width: 9, height: 9 }) === null, 'Druck: waagrechte Schraffur als durchgehende Linien; Unbekanntes lässt das Muster stehen');
      // TB1/TB9: Baugrube heisst „Tiefe der Baugrube“, Verbaubox „Lichte Breite“ – auch in Lösungsweg und Meldung
      const msgs = (t) => { const out = []; validateTrench(t, (ok, path, de, en) => { if (!ok) out.push(`${path}|${de}|${en}`); }); return out.join('\n'); };
      const pitT = exm('trench-pit');
      const pitSol = trenchSolution(pitT, computeAll(pitT).trench, { explain: false });
      check(/Tiefe der Baugrube h = 3\.20 m/.test(pitSol) && !/Grabentiefe/.test(pitSol)
        && /trench\.h\|Tiefe der Baugrube über 0[^|]*\|Enter a pit depth/.test(msgs({ ...pitT.trench, h: NaN }))
        && /trench\.h\|Grabentiefe über 0[^|]*\|Enter a trench depth/.test(msgs({ ...exm('trench-sheets').trench, h: NaN })), 'TB1: Baugrube – „Tiefe der Baugrube“ in Lösungsweg und Meldung, Graben weiter „Grabentiefe“');
      check(/trench\.width\|Lichte Breite zwischen den Platten[^|]*\|Enter a clear width between the plates/.test(msgs({ ...exm('trench-box').trench, width: NaN })), 'TB9: Verbaubox – Meldung nennt das Feld „Lichte Breite zwischen den Platten“');
      // TB10: keine rohen Unterstriche in Auswahllisten (DE/EN, alle Beispiele, Grundbruch an) und im Kurzergebnis
      const langNow = lang();
      let raw = [];
      for (const lg of ['de', 'en']) {
        setLanguage(lg, { store: false });
        for (const ex of EXAMPLES) {
          const em = exampleModel(ex);
          if (em.trench) em.trench.heave.on = true;
          const html = cardsHtml(em) + summaryHtml(em, computeAll(em)) + partsHtml(em);
          raw = raw.concat([...html.matchAll(/<option[^>]*>([^<]*_[^<]*)</g)].map((x) => x[1]), [...html.replace(/<[^>]*>/g, ' ').matchAll(/[A-Za-zα-ωΣ]_[A-Za-z0-9]/g)].map((x) => `${ex.id}: ${x[0]}`));
        }
      }
      setLanguage(langNow, { store: false });
      check(!raw.length, `TB10: keine rohen Unterstriche in Auswahl, Eingabe und Kurzergebnis${raw.length ? ` – ${[...new Set(raw)].slice(0, 4).join(', ')}` : ''}`);
      // TB11/TB12: negative Werte mit Minuszeichen (Skizze, Kurzergebnis); Auftrieb nicht „−… kN nach unten“
      const negT = normalizeModel(merge(exm('trench-sheets'), { trench: { levels: [0.3, 1.0] } }));
      const negA = computeAll(negT);
      const negTxt = (summaryHtml(negT, negA) + trenchSectionFigure(negT, negA.trench)).replace(/<[^>]*>/g, ' ');
      const heavy = normalizeModel(merge(exm('buoy-water'), {}));
      heavy.buoyancy.items[0].g = 400;
      const hA = computeAll(heavy);
      const hTxt = (summaryHtml(heavy, hA) + buoyancyFigure(heavy, hA.buoy)).replace(/<[^>]*>/g, ' ');
      check(negA.trench.wall.levels[0].R < 0 && /Lage A\s+−150\.27 kN\/m/.test(negTxt) && /=\s*−150\.27 kN\/m/.test(negTxt) && !/(^|[\s=(])-\d/.test(negTxt)
        && hA.buoy.res < 0 && /−\d+\.\d{3}/.test(hTxt) && !/(^|[\s=(])-\d/.test(hTxt) && !/nach unten/.test(hTxt) && /≤ 0: Eigengewicht hält/.test(hTxt), 'TB11/TB12: Minuszeichen statt Bindestrich (Graben, Auftrieb); Auftrieb ohne „nach unten“ beim negativen Wert');
      // TA6: ℓ_A tiefgestellt (Gurt PERI SRZ je Element), Auswahl der Doka-Ankeraufteilung ohne Unterstrich
      const srz = normalizeModel(merge(exm('wall-din'), { members: { waler: { family: 'PERI', profile: 'PERI SRZ U100', mode: 'element' } } }));
      const srzSol = pressureSolution(srz, computeAll(srz).fw, { explain: false });
      const doka = normalizeModel(merge(exm('wall-din'), { members: { waler: { family: 'Doka', profile: 'Doka WS10 Top50', mode: 'element' } } }));
      const dokaCards = partsHtml(doka);
      check(/ℓ<sub>A<\/sub> = 0\.40 m/.test(srzSol) && !/ℓ_A/.test(srzSol) && /qR,k = \d+ kN\/m/.test(dokaCards) && !/q_R,k/.test(dokaCards), 'TA6: ℓ_A tiefgestellt, Ankeraufteilung „qR,k“ ohne Unterstrich');
      // TA1/TA8/TB14: Flüssigkeit ohne Beton-Wörter (Abhilfe, Feldnamen), EN einheitlich „Pour more slowly“
      const tank = normalizeModel(merge(exm('water-tank'), { pressure: { H: 3.6, liquid: { gamma: 20 } }, system: { form: 'panel', panel: { type: 'doka-frami', stack: 'auto' } } }));
      const tankAll = computeAll(tank);
      const tankMsg = messages(tank, tankAll).map((x) => x.text).join(' ');
      const tankCards = cardsHtml(tank);
      const din = normalizeModel(merge(exm('wall-din'), { system: { form: 'panel', panel: { type: 'doka-frami', stack: 'auto' } }, pressure: { rate: { mode: 'direct', v: 6 } } }));
      const dinMsg = messages(din, computeAll(din)).map((x) => x.text).join(' ');
      check(tankAll.fw.panel && tankAll.fw.panel.eta > 1 && /Weniger hoch füllen oder eine Trägerschalung/.test(tankMsg) && !/betonieren|Konsistenz|Abbinden/.test(tankMsg)
        && /Länge der Wand/.test(tankCards) && !/Betonierabschnitt/.test(tankCards) && /Langsamer betonieren \(kleineres v\), Konsistenz oder Abbinden ändern/.test(dinMsg), 'TA1/TB14: Flüssigkeit – „weniger hoch füllen“, „Länge der Wand“; DIN – „langsamer betonieren“');
      // RA6/RB6: „≈“, wo die gezeigten Zahlen nicht genau aufgehen (22.77 · 4.20 = 95.634 → gezeigt 95.62)
      const shS = exm('trench-sheets');
      const shSol = trenchSolution(shS, computeAll(shS).trench, { explain: false }).replace(/<[^>]*>/g, '');
      check(/Eah = eah · h = 22\.77 · 4\.20 ≈ 95\.62 kN\/m/.test(shSol) && /q · h = 22\.77 · 4\.20 ≈ 95\.62/.test(shSol) && !/22\.77 · 4\.20 = 95\.62/.test(shSol), 'RA6/RB6: Graben – „≈“ bei E_ah und Kontrolle Σ R, wo die gezeigten Zahlen nicht aufgehen');
      // RB2: Baugrube – Ausmitte des Fundaments (DIN EN 1997-1, A 6.6.5) als Nachweis; eigenes kurzes Fundament
      {
        const pm = exm('trench-pit');
        Object.assign(pm.trench.abut, { l: 1.5, b: 1.2, d: 1.9, emb: 0.7, sigR: 2000 });
        const pn = normalizeModel(pm);
        const pr = computeAll(pn).trench;
        const c = pr.abut.ecc;
        const blk = pr.abut.govEcc;
        // eigene Nachrechnung: ständiger Anteil e₁/e_ah, Moment um die Mitte der Sohlfläche
        const rG = pr.e1 / pr.eah;
        const HG = blk.H * rG;
        const VG = HG * Math.tan(pr.rake.alpha * Math.PI / 180);
        const eG = (HG * pr.abut.yF - VG * pr.abut.xF) / (pr.abut.G + VG);
        const head = trenchSummaryHtml(pn, pr).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
        const sol = trenchSolution(pn, pr).replace(/<[^>]*>/g, ' ');
        check(Math.abs(c.eG - eG) < 1e-9 && c.eta > 1 && /Widerlager \(Ausmitte\)/.test(head) && !/Alle \d Nachweise erfüllt/.test(head) && /Widerlager: Ausmitte/.test(sol) && /A 6\.6\.5/.test(sol),
          `RB2: kurzes Fundament – Ausmitte e_G = ${eG.toFixed(3)} m gegen l_F/6 = ${(1.5 / 6).toFixed(3)} m, Nachweis ✕ (η = ${c.eta.toFixed(2)})`);
        const ex = exm('trench-pit');
        const exHead = trenchSummaryHtml(ex, computeAll(ex).trench).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
        check(/Alle 6 Nachweise erfüllt/.test(exHead) && /Widerlager \(Ausmitte\)/.test(exHead), 'RB2: Beispiel Baugrube – Ausmitte eingehalten, 6 Nachweise');
      }
      // Lagen ohne F (Hinweis aus der Begriffsliste): ab sechs Lagen hiess eine Lage wie der Fuss, R_F stand zweimal da
      {
        const m6 = normalizeModel(exm('trench-sheets'));
        Object.assign(m6.trench, { h: 7, levels: [0.5, 1.6, 2.7, 3.8, 4.9, 6.0], foot: 'pinned' });
        const all6 = computeAll(m6);
        const sol6 = trenchSolution(m6, all6.trench);
        const rF = (sol6.match(/R_\{F\} = /g) || []).length;
        check(!all6.issues.length && rF === 1 && /Lage G/.test(sol6) && !/Lage F/.test(sol6), `Graben mit 6 Lagen: Lagen A–E, G, R_F nur für den Fuss (${rF}×)`);
        const m21 = normalizeModel(exm('trench-sheets'));
        Object.assign(m21.trench, { h: 20, levels: Array.from({ length: 21 }, (_, i) => 0.5 + i * 0.9) });
        check(computeAll(m21).issues.some((x) => x.path === 'trench.levels' && /Höchstens 20 Lagen/.test(x.text)), 'Graben: höchstens 20 Lagen');
      }
      // RB3: Plausibilitätsgrenzen K_ah, c, N_c, l_K
      {
        const vm = (patch) => { const tt = normalizeModel(exm('trench-sheets')).trench; patch(tt); const out = []; validateTrench(tt, (ok, path) => { if (!ok) out.push(path); }); return out; };
        check(vm((tt) => { tt.kMode = 'k'; tt.kah = 0.03; }).includes('trench.kah') && !vm((tt) => { tt.kMode = 'k'; tt.kah = 0.2; }).includes('trench.kah'), 'RB3: K_ah 0.03 abgelehnt, 0.2 angenommen');
        check(vm((tt) => { tt.heave.on = true; tt.heave.c = 1e6; }).includes('trench.heave.c') && vm((tt) => { tt.heave.on = true; tt.heave.c = 30; tt.heave.ncMode = 'input'; tt.heave.nc = 1e6; }).includes('trench.heave.nc'), 'RB3: c = 10⁶ und N_c = 10⁶ abgelehnt');
        check(vm((tt) => { tt.strut.buckling = true; tt.strut.lk = 1e-6; }).includes('trench.strut.lk') && !vm((tt) => { tt.strut.buckling = true; tt.strut.lk = 1.5; }).includes('trench.strut.lk'), 'RB3: Knicklänge 10⁻⁶ m abgelehnt, 1.5 m angenommen');
      }
      // RB4: ungültig Getipptes übersteht Datei und Link (Feld bleibt ungültig, keine still eingesetzte Vorgabe)
      {
        const bad = normalizeModel(exm('trench-pit'));
        bad.trench.gamma = NaN;
        bad.trench.levels = [bad.trench.levels[0], NaN];
        const raw = { 'trench.gamma': '2.4 t/m³', 'trench.levels.1': '12a' };
        const viaFile = readFile(toFile(bad, raw));
        const viaLink = readLink(toLink(bad, raw));
        const issues = (m) => computeAll(m).issues.map((x) => x.path);
        check(Number.isNaN(viaFile.model.trench.gamma) && viaFile.raw['trench.gamma'] === '2.4 t/m³' && issues(viaFile.model).includes('trench.gamma'), 'RB4: Datei – ungültige Wichte bleibt ungültig (Meldung), nicht 20');
        check(viaLink.model.trench.levels.length === 2 && Number.isNaN(viaLink.model.trench.levels[1]) && issues(viaLink.model).includes('trench.levels.1'), 'RB4: Link – ungültige Lage bleibt in der Liste stehen');
        const ok = readFile(toFile(exm('trench-pit')));
        // Ä-2: Felder, die leer bleiben dürfen (H_S, l_K = null: automatisch) – ungültiger Text bleibt ungültig, leer bleibt leer
        const wall = normalizeModel(exm('wall-din'));
        wall.pressure.top = NaN;
        const topBack = readFile(toFile(wall, { 'pressure.top': '3,3 mm' }));
        const sheets = normalizeModel(exm('trench-sheets'));
        sheets.trench.strut.buckling = true;
        sheets.trench.strut.lk = NaN;
        const lkBack = readLink(toLink(sheets, { 'trench.strut.lk': 'x' }));
        const empty = readFile(toFile(exm('wall-din'), { 'pressure.top': '' }));
        check(Number.isNaN(topBack.model.pressure.top) && issues(topBack.model).includes('pressure.top') && Number.isNaN(lkBack.model.trench.strut.lk) && issues(lkBack.model).includes('trench.strut.lk') && empty.model.pressure.top === null && !('pressure.top' in empty.raw), 'RB4/Ä-2: H_S und l_K ungültig – bleibt ungültig (Meldung) statt still automatisch; leer bleibt leer');
        check(!JSON.parse(toFile(exm('trench-pit'))).raw && Object.keys(ok.raw).length === 0 && fromFile(toFile(exm('trench-pit'))).trench.gamma === exm('trench-pit').trench.gamma, 'RB4: gültige Eingabe – Datei wie bisher, ohne raw');
      }
      // Baugrube: die Wand endet unten an der Bruchzacke (Zuschnitt), kein weisses Feld mehr im Boden
      const pit = exm('trench-pit');
      const psec = trenchSectionFigure(pit, computeAll(pit).trench);
      const cid = (/<clipPath id="(skc-tp-foot-[\d-]+)">/.exec(psec) || [])[1];
      check(cid && psec.includes(`clip-path="url(#${cid})"`) && !/<path class="sk-paper" d="M[\d.]+,[\d.]+ H[\d.]+ V[\d.]+ H[\d.]+ Z"/.test(psec), 'Baugrube: Wand endet an der Bruchzacke, Boden läuft darunter weiter (kein weisses Feld)');
      // Runde 2, Optik: kippendes Fundament – im Kurzergebnis ein Wort statt „– %“
      const tip = normalizeModel(merge(exm('trench-pit'), { trench: { abut: { l: 0.8 } } }));
      const sTip = summaryHtml(tip, computeAll(tip));
      check(/✕ Fundament kippt/.test(sTip) && !/–\s*%|–&nbsp;%/.test(sTip), 'Baugrube, Fundament kippt: Zeile „Widerlager (Sohldruck)“ mit „✕ Fundament kippt“, ohne „– %“');
    } finally {
      setFwStyle(before, { store: false });
    }
  });
}

// ---------- Grabenverbau (trench.js) – eigene Zahlen, Kontrollen gegen geschlossene Formeln ----------

function trenchGroups() {
  const groups = [];
  const T = (extra = {}) => {
    const t = defaultTrench();
    for (const [k, v] of Object.entries(extra)) t[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...t[k], ...v } : v;
    normalizeTrench(t);
    return t;
  };
  const issuesOf = (t) => {
    const out = [];
    validateTrench(t, (ok, path) => { if (!ok) out.push(path); });
    return out;
  };

  groups.push(group('Graben: Erddruck nach Lehmann', (check, eqv) => {
    eqv(kahOf(30), 1 / 3, 'K_ah(30°) = 1/3');
    eqv(kahOf(32), Math.tan((29 * Math.PI) / 180) ** 2, 'K_ah(32°) = tan²(29°)');
    check(LEHMANN.soil === 0.65 && LEHMANN.load === 1.3, 'Beiwerte 0.65 (Boden) und 1.3 (Auflast)');
    const e = lehmann({ gamma: 20, h: 4.2, p: 15, Kah: 0.3 });
    eqv(e.e1, 0.65 * 20 * 4.2 * 0.3, 'Bodenanteil 0.65 · γ · h · K_ah');
    eqv(e.e2, 1.3 * 15 * 0.3, 'Auflastanteil 1.3 · p · K_ah');
    eqv(e.eah, 16.38 + 5.85, 'e_ah = 22.23 kN/m²');
    // Rechteck: Fläche = 1.3-fache klassische Resultierende (ohne Auflast)
    eqv(e.e1 * 4.2, 1.3 * 0.5 * 20 * 4.2 ** 2 * 0.3, 'Bodenanteil · h = 1.3 · ½ · γ · h² · K_ah');
    const r = computeTrench(T({ kMode: 'k', kah: 0.3 }));
    eqv(r.eah, 22.23, 'Rechnung nimmt K_ah direkt');
    const s = computeTrench(T({ wall: 'soldier', kMode: 'k', kah: 0.3, foot: 'fixed', post: { spacing: 2.5 } }));
    eqv(s.q, 22.23 * 2.5, 'Rühlwand: q = e_ah · b_T');
  }));

  groups.push(group('Graben: Wand als Durchlaufträger', (check, eqv) => {
    const q = (r) => r.q;
    // beam.js: Einzellasten und eingespanntes Ende
    const pc = solveBeam({ length: 1, supports: [0], load: [{ s: 0, q: 1 }, { s: 1, q: 1 }], fixedEnd: true });
    eqv(pc.reactions[0].R, 0.375, 'solveBeam fixedEnd: R_A = 3/8 · q · l');
    eqv(pc.reactions[1].R, 0.625, 'solveBeam fixedEnd: R_B = 5/8 · q · l');
    const pp = solveBeam({ length: 2, supports: [0, 2], load: [], points: [{ s: 1, P: 1 }] });
    eqv(Math.max(...pp.samples.map((x) => Math.abs(x.M))), 0.5, 'solveBeam Einzellast in Feldmitte: M = P · l / 4');
    eqv(pp.reactions[0].R + pp.reactions[1].R, 1, 'solveBeam Einzellast: Σ R = P');
    // Einfeldträger: Lagen am Kopf und an der Sohle, Fuss frei
    const a = computeTrench(T({ h: 4, top: 0, levels: [0, 4], kMode: 'k', kah: 0.3, p: 10, gamma: 20 }));
    eqv(a.wall.levels[0].R, q(a) * 2, 'Einfeldträger: R_A = q · h / 2');
    eqv(a.wall.M, q(a) * 16 / 8, 'Einfeldträger: M = q · h² / 8');
    // Kragarm unten: Lage am Kopf und eine in der Mitte (Fuss frei)
    const b = computeTrench(T({ h: 4, top: 0, levels: [0, 2], kMode: 'k', kah: 0.3, p: 10, gamma: 20 }));
    eqv(b.wall.levels[0].R + b.wall.levels[1].R, q(b) * 4, 'Gleichgewicht: Σ R = q · h');
    eqv(b.wall.levels[0].R, 0, 'Kragarm so lang wie das Feld: R_A = 0', 1e-6);
    eqv(b.wall.M, q(b) * 4 / 2, 'Kragmoment q · l² / 2');
    // Fuss eingespannt: Kragarm oben gestützt, unten eingespannt
    const c = computeTrench(T({ wall: 'soldier', h: 4, top: 0, levels: [0], foot: 'fixed', kMode: 'k', kah: 0.3, p: 10, gamma: 20 }));
    eqv(c.wall.levels[0].R, (3 / 8) * q(c) * 4, 'eingespannt: R_A = 3/8 · q · h');
    eqv(c.wall.foot.R, (5 / 8) * q(c) * 4, 'eingespannt: R_F = 5/8 · q · h');
    eqv(Math.abs(c.wall.foot.M), q(c) * 16 / 8, 'Einspannmoment q · h² / 8');
    eqv(c.wall.M, q(c) * 16 / 8, 'M_max = Einspannmoment');
    // Fuss gelenkig
    const d = computeTrench(T({ h: 4, top: 0, levels: [0], foot: 'pinned', kMode: 'k', kah: 0.3, p: 10, gamma: 20 }));
    eqv(d.wall.levels[0].R, q(d) * 2, 'gelenkig an der Sohle: Einfeldträger');
    // Wand über Gelände ist unbelastet
    const e = computeTrench(T({ h: 4, top: 1, levels: [-1, 3] }));
    eqv(e.wall.levels.reduce((s, x) => s + x.R, 0), e.q * 4, 'Wandkopf über Gelände: Last erst ab Gelände');
    check(e.wall.levels[0].name === 'A' && e.wall.levels[1].name === 'B', 'Lagen von oben A, B');
    // Bemessung: W_erf = γ_M · γ_F · M / f_y
    const f = computeTrench(T());
    eqv(f.wall.Wreq, (1.05 * 1.5 * f.wall.M * 1e6) / 355, 'W_erf = γ_M · γ_F · M / f_y (mm³/m)');
    eqv(f.wall.eta, f.wall.Wreq / f.wall.W, 'Ausnutzung W_erf / W');
    check(f.wall.best && f.wall.best.W >= f.wall.Wreq && WALL_PROFILES.some((p) => p.n === f.wall.best.name && p.f === 'KD'), `leichtestes Profil der Reihe passt: ${f.wall.best && f.wall.best.name}`);
    check(f.wall.bestAll && f.wall.bestAll.g <= f.wall.best.g + 1e-9, 'leichtestes Wandprofil überhaupt nicht schwerer');
  }));

  groups.push(group('Graben: Profile der Wand (aus BeamSmith)', (check, eqv) => {
    check(WALL_PROFILES.length > 100, `${WALL_PROFILES.length} Wandprofile`);
    for (const fam of ['KD', 'LARSSEN', 'HOESCH']) check(WALL_PROFILES.some((p) => p.f === fam), `Reihe ${fam} vorhanden`);
    const single = WALL_PROFILES.find((p) => p.mb === 'single_profile');
    const v = wallValues(single.n);
    eqv(v.W, (single.W * 1000) / single.b, `${single.n}: W je m = W / b`);
    eqv(v.g, (single.g * 1000) / single.b, `${single.n}: Gewicht je m = g / b`);
    const wall = WALL_PROFILES.find((p) => p.mb !== 'single_profile');
    eqv(wallValues(wall.n).W, wall.W, `${wall.n}: Spundbohle schon je m`);
    check(ROR_NAMES.length > 50 && ROR_NAMES.every((n) => profileRecord(n)), 'alle Rundrohre im gemeinsamen Querschnittsmodul');
    const t = T();
    t.sheet.family = 'LARSSEN';
    normalizeTrench(t);
    check(WALL_PROFILES.some((p) => p.n === t.sheet.profile && p.f === 'LARSSEN'), 'Reihe gewechselt: Profil der neuen Reihe');
    const u = T();
    u.waler.family = 'HEA';
    normalizeTrench(u);
    check(u.waler.profile === 'HEA 120', 'Reihe der Longarine gewechselt: gleiche Grösse (HEB 120 → HEA 120)');
  }));

  groups.push(group('Graben: Longarine und Spriess', (check, eqv) => {
    // Einfeldträger: M = q a² / 8, R = q a / 2
    const a = computeTrench(T({ levels: [0.5, 2.5], waler: { a: 3, n: 1, cL: 0, cR: 0 } }));
    const g = a.waler.gov;
    eqv(g.waler.M, (g.R * 9) / 8, 'Longarine Einfeldträger: M = q · a² / 8');
    eqv(g.waler.Rmax, (g.R * 3) / 2, 'Longarine Einfeldträger: R = q · a / 2');
    eqv(g.strut.N, g.waler.Rmax, 'Spriess N = grösste Lagerkraft');
    eqv(g.strut.Nd, 1.5 * g.waler.Rmax, 'N_d = γ_F · N');
    // Durchlaufträger 3 Felder: R_innen = 1.1 · q · a, M_Stütze = 0.1 · q · a²
    const b = computeTrench(T({ waler: { a: 2, n: 3, cL: 0, cR: 0 } }));
    eqv(b.waler.gov.waler.Rmax, 1.1 * b.waler.gov.R * 2, 'Durchlaufträger 3 Felder: R = 1.1 · q · a');
    eqv(b.waler.gov.waler.M, 0.1 * b.waler.gov.R * 4, 'Durchlaufträger 3 Felder: M = 0.1 · q · a²');
    // schräger Spriess
    const c = computeTrench(T({ waler: { a: 3, n: 1 }, strut: { alpha: 30 } }));
    eqv(c.waler.gov.strut.N, c.waler.gov.waler.Rmax / Math.cos(Math.PI / 6), 'schräg: N = R / cos α');
    eqv(c.strut.Lk, 1.8 / Math.cos(Math.PI / 6), 'schräg: l_K = b / cos α');
    // Rühlwand: Einzellasten alle b_T
    const d = computeTrench(T({ wall: 'soldier', foot: 'fixed', levels: [0.6, 2.8], post: { spacing: 2 }, waler: { a: 4, n: 1, cL: 0, cR: 0 } }));
    const F = d.waler.gov.R;
    // Lage der Träger zu den Spriessen offen: ungünstigste gerechnet (Prüfrunde 11.12.: vorher fest am linken Ende,
    // bei b_T = a stand jeder Träger auf einem Spriess und die Longarine hatte kein Moment)
    // zwei Lasten im Abstand c = 2 m auf dem Feld L = 4 m: M_max = F · (L − c/2)² / (2 · L) = 1.125 · F bei δ = 0.5 m
    check(d.waler.posts.length === 2 && Math.abs(d.waler.offsetM - 0.5) < 1e-9, `Rühlwand: ungünstigste Lage, Träger bei 0.5 und 2.5 m (${d.waler.posts.join(', ')})`);
    eqv(d.waler.gov.waler.M, F * (4 - 1) ** 2 / 8, 'Rühlwand: zwei Einzellasten, ungünstigste Stellung M = F · (L − c/2)² / (2L)');
    eqv(d.waler.gov.waler.Rmax, 1.5 * F, 'Rühlwand: grösste Spriesskraft mit Träger am Spriess = F + F / 2');
    const d2 = computeTrench(T({ wall: 'soldier', foot: 'fixed', levels: [0.6, 2.8], post: { spacing: 2 }, waler: { a: 2, n: 3, cL: 0, cR: 0 } }));
    check(d2.waler.gov.waler.M > 0.3 * d2.waler.gov.R, `Rühlwand b_T = a: Longarine hat Moment (${(d2.waler.gov.waler.M / d2.waler.gov.R).toFixed(3)} · F)`);
    // Knicken: gleiches Ergebnis wie das gemeinsame Modul
    const res = strutResistance('ROR 159x4', { grade: 'S355', Lk: 1.8, gammaM: 1.05, buckling: true });
    const rr = profileRecord('ROR 159x4');
    const ref = bucklingResistance('ROR 159x4', { grade: 'S355', axis: 'z', Lk: 1.8, gammaM1: 1.05, section: { A: rr.A, Iy: rr.Iy, Iz: rr.Iz } });
    eqv(res.NRd, ref.NRd, 'N_K,Rd wie steel-buckling.js');
    check(res.chi > 0 && res.chi < 1 && res.curve === ref.curve, `Rohr: Knickkurve ${res.curve}, χ = ${res.chi.toFixed(3)}`);
    const rec = profileRecord('ROR 159x4');
    eqv(strutResistance('ROR 159x4', { grade: 'S355', Lk: 1.8, gammaM: 1.05, buckling: false }).NRd, (rec.A * 355) / 1.05 / 1000, 'ohne Knicken: N_Rd = A · f_y / γ_M');
    const e = computeTrench(T());
    check(e.strut.best && e.strut.best.NRd >= e.strut.Nd && e.strut.best.name.startsWith('ROR'), `leichtester Spriess der Reihe: ${e.strut.best && e.strut.best.name}`);
    // Rundrohr der Klasse 4 (d/t > 90 ε²): nicht rechenbar, auch ohne Knicken; nie „erfüllt“ (Prüfrunde 11.12.)
    for (const buckling of [true, false]) {
      const c4 = computeTrench(T({ strut: { family: 'ROR', profile: 'ROR 273x4', buckling } }));
      const head = trenchSummaryHtml({ trench: T({ strut: { family: 'ROR', profile: 'ROR 273x4', buckling } }) }, c4);
      check(c4.strut.res.unsupported && !Number.isFinite(c4.strut.eta) && c4.warnings.some((w) => w.kind === 'strutUnsupported') && /Spriess[^<]*<\/div><div class="d-head-eta">.*nicht nachweisbar/.test(head.replace(/\n/g, ' ')) && !/–\s*%/.test(head), `ROR 273x4 S355 ${buckling ? 'mit' : 'ohne'} Knicken: nicht nachweisbar (ohne „– %“), Hinweis`);
      check(!c4.strut.best || c4.strut.best.name !== 'ROR 273x4', 'Klasse-4-Rohr nie als leichtestes passendes Profil');
    }
    // Walzprofil der Klasse 4: Lösungsweg mit A_eff wie die Rechnung
    const m4 = { trench: T({ strut: { family: 'HEA', profile: 'HEA 1000', lk: 4, buckling: true } }) };
    const r4 = computeTrench(m4.trench);
    const sol4 = trenchSolution(m4, r4);
    check(r4.strut.res.cls === 4 && sol4.includes('A_{eff}') && sol4.includes(r4.strut.res.Aeff.toFixed(0)), `HEA 1000: Klasse 4, Lösungsweg mit A_eff = ${Math.round(r4.strut.res.Aeff)} mm²`);
    const n4 = strutResistance('HEA 1000', { grade: 'S355', Lk: 4, gammaM: 1.05, buckling: false });
    eqv(n4.NRd, (n4.Aeff * 355) / 1.05 / 1000, 'HEA 1000 ohne Knicken: N_Rd = A_eff · f_y / γ_M');
    // W_erf in cm³: γ_M · M_d · 10³ / f_y
    check(/10\^3\}\{/.test(trenchSolution({ trench: T() }, computeTrench(T()))) && !/10\^6\}\{/.test(trenchSolution({ trench: T() }, computeTrench(T()))), 'W_erf = γ_M · M_d · 10³ / f_y in cm³');
  }));

  groups.push(group('Graben: Grundbruch nach Skempton', (check, eqv) => {
    eqv(skemptonNc(0, 2), 5, 'N_c(0) = 5');
    eqv(skemptonNc(2, 2), 6, 'N_c(t/b = 1) = 6');
    eqv(skemptonNc(5, 2), 7.5, 'N_c(t/b = 2.5) = 7.5');
    eqv(skemptonNc(20, 2), 7.5, 'N_c höchstens 7.5');
    const t = T({ h: 3, width: 2, gamma: 18, p: 10, heave: { on: true, c: 25, q: 0, ncMode: 'skempton', Freq: 1.3 } });
    const r = computeTrench(t);
    eqv(r.heave.Nc, 5 * (1 + 0.2 * 1.5), 'N_c = 5 · (1 + 0.2 · t / b)');
    eqv(r.heave.F, (6.5 * 25) / (18 * 3 + 10), 'F = N_c · c / (γ · t + p − q)');
    check(r.heave.ok === r.heave.F >= 1.3, 'Nachweis F ≥ F_erf');
    const u = computeTrench(T({ heave: { on: true, c: 25, q: 0, ncMode: 'input', nc: 5.7, Freq: 1.3 } }));
    eqv(u.heave.Nc, 5.7, 'N_c eingegeben');
    check(computeTrench(T()).heave === null, 'ohne Häkchen kein Grundbruchnachweis');
  }));

  groups.push(group('Graben: Eingabe prüfen und Lagen', (check) => {
    check(issuesOf(T()).length === 0, 'Vorgabe ohne Fehler');
    check(issuesOf(T({ levels: [1] })).includes('trench.levels'), 'Fuss frei mit einer Lage: Fehler');
    check(issuesOf(T({ levels: [1], foot: 'fixed', wall: 'soldier' })).length === 0, 'Fuss eingespannt mit einer Lage: zulässig');
    check(issuesOf(T({ levels: [1, 5] })).some((p) => p.startsWith('trench.levels')), 'Lage unter der Sohle: Fehler');
    check(issuesOf(T({ levels: [1, 1.005] })).some((p) => p.startsWith('trench.levels')), 'zwei Lagen auf gleicher Höhe: Fehler');
    check(issuesOf(T({ levels: [1, 1] })).some((p) => p.startsWith('trench.levels')) && issuesOf(T({ levels: [1, 1, 3] })).some((p) => p.startsWith('trench.levels')), 'genau gleiche Lagen [1, 1] und [1, 1, 3]: Fehler');
    check(JSON.stringify(T({ levels: [2.8, 0.8] }).levels) === '[0.8,2.8]', 'Lagen nach dem Laden geordnet');
    for (const [path, extra] of [['trench.waler.a', { waler: { a: 1e9 } }], ['trench.waler.cL', { waler: { cL: 1e9 } }], ['trench.waler.cR', { waler: { cR: 1e9 } }], ['trench.h', { h: 1e9 }], ['trench.width', { width: 1e9 }], ['trench.post.spacing', { wall: 'soldier', post: { spacing: 0.01 } }]]) {
      check(issuesOf(T(extra)).includes(path), `${path} riesig bzw. winzig: Fehler statt Absturz`);
    }
    check(issuesOf(T({ levels: [-0.5, 2] })).some((p) => p.startsWith('trench.levels')), 'Lage über dem Wandkopf: Fehler');
    check(issuesOf(T({ strut: { alpha: 70 } })).includes('trench.strut.alpha'), 'Neigung über 60°: Fehler');
    check(issuesOf(T({ heave: { on: true, c: -1, q: 0, ncMode: 'skempton', Freq: 1.3 } })).includes('trench.heave.c'), 'Grundbruch: c ≤ 0 ist ein Fehler');
    check(issuesOf(T({ waler: { n: 2.5 } })).includes('trench.waler.n'), 'Felder der Longarine: ganze Zahl');
    const m = normalizeModel(merge(defaultModel(), { mode: 'trench' }));
    check(m.mode === 'trench' && validate(m).length === 0, 'Modus Grabenverbau im Modell, Vorgabe gültig');
    const mm = cloneModel(m);
    trenchAction(mm, 'add-level', 0);
    check(mm.trench.levels.length === 3 && mm.trench.levels[2] > mm.trench.levels[1] && mm.trench.levels[2] < mm.trench.h, `Lage hinzu: ${mm.trench.levels.join(', ')}`);
    for (let k = 0; k < 4; k++) trenchAction(mm, 'add-level', 0);
    check(mm.trench.levels.every((z) => z < mm.trench.h) && new Set(mm.trench.levels).size === mm.trench.levels.length, `+ Lage nie unter der Sohle und nie doppelt: ${mm.trench.levels.join(', ')}`);
    mm.trench.levels.splice(2);
    trenchAction(mm, 'del-level', 0);
    check(mm.trench.levels.length === 1, 'Lage entfernt');
    const back = fromFile(toFile(m));
    check(back.mode === 'trench' && JSON.stringify(back.trench) === JSON.stringify(m.trench), 'Datei speichern und laden');
    // Zug in einer Lage wird gemeldet
    const z = computeTrench(T({ h: 4, top: 0, levels: [0.5, 0.8, 2.6], p: 0 }));
    const tension = z.wall.levels.filter((x) => x.R < 0);
    check(tension.length > 0 && z.warnings.some((w) => w.kind === 'tension'), `Zug in einer Lage erkannt (${z.wall.levels.map((x) => x.R.toFixed(1)).join(' / ')})`);
    const ft = computeTrench(T({ wall: 'soldier', foot: 'fixed', levels: [0.5, 4.0] }));
    check(ft.wall.foot.R < 0 && ft.warnings.some((w) => w.kind === 'footTension'), `Zug am Fuss erkannt (R_F = ${ft.wall.foot.R.toFixed(1)})`);
    // RA8/RB1: Zug ist nicht nur Warnung – eine Nachweiszeile ✕, das Urteil oben zeigt kein „✓ Alle … erfüllt“
    {
      const head = (tt, r) => {
        const mm2 = normalizeModel(merge(defaultModel(), { mode: 'trench' }));
        mm2.trench = tt;
        return trenchSummaryHtml(mm2, r).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
      };
      const tz = T({ h: 4, top: 0, levels: [0.5, 0.8, 2.6], p: 0 });
      const hz = head(tz, computeTrench(tz));
      const tf = T({ wall: 'soldier', foot: 'fixed', levels: [0.5, 4.0] });
      const hf = head(tf, computeTrench(tf));
      const ok = T({});
      const hok = head(ok, computeTrench(ok));
      check(/Lager nur auf Druck/.test(hz) && /✕ Zug, Rechnung gilt nicht/.test(hz) && /Lage A/.test(hz) && /Nachweis(en)? nicht erfüllt/.test(hz) && !/Alle \d Nachweise erfüllt/.test(hz),
        `RA8/RB1: Zug in einer Lage → Nachweis „Lager nur auf Druck“ ✕, Urteil nicht erfüllt (${(hz.match(/\d+ von \d+ Nachweisen nicht erfüllt/) || [''])[0]})`);
      check(/Lager nur auf Druck/.test(hf) && /Fuss/.test(hf) && !/Alle \d Nachweise erfüllt/.test(hf), 'RA8/RB1: Zug am Fuss → Nachweis ✕');
      check(!/Lager nur auf Druck/.test(hok), 'RA8/RB1: ohne Zug keine zusätzliche Nachweiszeile');
    }
  }));

  groups.push(group('Graben: Lösungsweg, Skizze, Quellen', (check) => {
    for (const lang of ['de', 'en']) {
      setLanguage(lang, { store: false });
      for (const extra of [{}, { wall: 'soldier', foot: 'fixed', post: { family: 'HEB', profile: 'HEB 160', spacing: 2.5 } }, { heave: { on: true, c: 20, q: 0, ncMode: 'skempton', Freq: 1.3 }, phi: 22, strut: { buckling: false, alpha: 20 } }, { foot: 'pinned', levels: [0.5, 2.0, 3.5] }]) {
        const m = normalizeModel(merge(defaultModel(), { mode: 'trench' }));
        m.trench = T(extra);
        const all = computeAll(m);
        const tag = `${extra.wall || 'sheet'}${extra.heave ? ' + Grundbruch' : ''}${extra.foot ? ` (Fuss ${extra.foot})` : ''} (${lang})`;
        check(all.issues.length === 0 && all.trench, `${tag}: gerechnet`);
        if (!all.trench) continue;
        const sol = trenchSolution(m, all.trench, { explain: true });
        const steps = (sol.match(/class="sol-step/g) || []).length;
        check(steps >= (m.trench.kMode === 'phi' ? 6 : 5) + (all.trench.heave ? 1 : 0), `${tag}: ${steps} Schritte`);
        const figs = [trenchSectionFigure(m, all.trench), trenchWallFigure(m, all.trench), trenchWalerFigure(m, all.trench), trenchFrontFigure(m, all.trench)];
        check(figs.every((x) => /^<svg[\s\S]*<\/svg>$/.test(x) && /sk-hatched/.test(x)), `${tag}: vier Skizzen als SVG`);
        check(/sk-shear-hatch/.test(figs[1]) && /sk-moment-hatch/.test(figs[1]) && /sk-moment-hatch/.test(figs[2]), `${tag}: Querkraft und Moment für Wand und Longarine`);
        const sum = trenchSummaryHtml(m, all.trench);
        const msg = trenchMessages(m, all.trench);
        check(!/NaN|undefined|Infinity/.test(sol + figs.join('') + sum + msg.map((x) => x.text).join('')), `${tag}: keine leeren Werte`);
        check(!/NaN|undefined/.test(cardsHtml(m)) && /data-action="add-level"/.test(cardsHtml(m)), `${tag}: Eingabekarten mit Lagenliste`);
        if (all.trench.heave) check(/Skempton/.test(sol) && msg.some((x) => /Grundbruch|heave/i.test(x.text)) === !all.trench.heave.ok || all.trench.heave.ok, `${tag}: Grundbruch im Lösungsweg`);
      }
    }
    setLanguage('de', { store: false });
    const src = sourcesHtml();
    check(/Lehmann/.test(src) && /Bautechnik 20 \(1942\)/.test(src), 'Quelle: Lehmann 1942');
    check(/umwelt-online\.de\/recht\/bau\/din\/4124b\.htm/.test(src), 'Quelle: DIN 4124:1981 auf umwelt-online');
    check(/archive\.nptel\.ac\.in/.test(src) && /dot\.ca\.gov/.test(src), 'Quellen: N_c nach Skempton (NPTEL), Grundbruch (Caltrans)');
    check(trenchSourceItems().length >= 5 && /BeamSmith/.test(src), 'Quellen: Profile aus BeamSmith, Knicken');
  }));

  // Skizzen im Stil der Wahl (sketch-style.js): Schnitt, Wand, Longarine und die Ansicht der Grabenwand
  groups.push(group('Graben: Skizzen in allen Stilen, Ansicht der Grabenwand', (check) => {
    const before = trenchStyleNow();
    const fx = (v, d = 2) => fixed(v, d);
    const cases = [
      ['Dielen', {}],
      ['Rühlwand', { wall: 'soldier', foot: 'fixed', top: 0.3, post: { family: 'HEB', profile: 'HEB 160', spacing: 2.0 }, waler: { a: 4.0, n: 2 } }],
      ['Spundwand, drei Lagen, Spriesse geneigt', { foot: 'pinned', levels: [0.5, 2.0, 3.3], phi: 36, sheet: { family: 'LARSSEN' }, strut: { alpha: 15, family: 'HEB', profile: 'HEB 160' }, waler: { count: 2, family: 'UPN', profile: 'UPN 200', cL: 0.5, cR: 0.8 } }],
      ['lange Longarine', { top: 0, levels: [0.6, 2.2], kMode: 'k', kah: 0.3, waler: { n: 12, a: 2.5, cL: 1, cR: 1 } }],
      ['tiefer Graben, Lage über Gelände', { h: 12, width: 6, top: 0.5, levels: [-0.3, 3, 6, 9], phi: 25, heave: { on: true, c: 40, q: 0, ncMode: 'skempton', Freq: 1.3 } }],
      ['kleiner Graben, eine Lage', { h: 1.5, width: 0.8, levels: [0.4], foot: 'pinned', waler: { n: 1, a: 1.2 } }],
    ];
    const build = (extra) => {
      const m = normalizeModel(merge(defaultModel(), { mode: 'trench' }));
      m.trench = T(extra);
      return [m, computeAll(m).trench];
    };
    const all4 = (m, r) => [trenchSectionFigure(m, r), trenchWallFigure(m, r), trenchWalerFigure(m, r), trenchFrontFigure(m, r)];
    const wellFormed = (svg) => {
      // jedes Muster, auf das eine Fläche verweist, steht in <defs>; Zahlen der Geometrie sind endlich
      const ids = new Set([...svg.matchAll(/<pattern id="([^"]+)"/g)].map((x) => x[1]));
      const refs = [...svg.matchAll(/url\(#([^)]+)\)/g)].map((x) => x[1]);
      return /^<svg[\s\S]*<\/svg>$/.test(svg) && !/NaN|undefined|Infinity|null/.test(svg) && refs.every((id) => ids.has(id)) && (svg.match(/<svg/g) || []).length === 1;
    };
    for (const style of TRENCH_STYLES) {
      setTrenchStyle(style, { store: false });
      const paper = ['book', 'sepia', 'accent'].includes(style);
      for (const lang of ['de', 'en']) {
        setLanguage(lang, { store: false });
        let ok = true;
        let styled = true;
        for (const [, extra] of cases) {
          const [m, r] = build(extra);
          if (!r) { ok = false; continue; }
          for (const svg of all4(m, r)) {
            ok = ok && wellFormed(svg) && svg.includes(`data-style="${style}"`);
            // Papierstile: Klasse sk-paperstyle, Papier als Hintergrund, Farben gross geschrieben und Masse mit eigenen
            // Klassen (die gemeinsame app.css färbt im dunklen Farbschema sonst um); Stile ohne Papier: Klassen sk-* und dim-*
            styled = styled && (paper
              ? /class="[^"]*sk-paperstyle/.test(svg) && /class="sk-paper-bg"/.test(svg) && !/="#[0-9a-f]*[a-f][0-9a-f]*"/.test(svg) && !/class="dim-/.test(svg)
              : !/sk-paperstyle|sk-paper-bg/.test(svg) && /class="dim-line"/.test(svg));
            styled = styled && (style === 'simple' ? !/<pattern/.test(svg) : /<pattern/.test(svg));
          }
        }
        check(ok, `Stil ${style} (${lang}): alle Skizzen von ${cases.length} Fällen ohne leere Werte, Muster vorhanden`);
        check(styled, `Stil ${style} (${lang}): ${paper ? 'Papierstil bleibt im dunklen Farbschema hell' : 'Klassen für das dunkle Farbschema'}`);
      }
    }
    setLanguage('de', { store: false });
    setTrenchStyle('hatch', { store: false });
    // Schnitt und Wand stehen nebeneinander: gleiche Bildhöhe und gleicher Höhenmassstab, Lagen auf einer Linie
    {
      const vbH = (svg) => Number(/viewBox="0 0 [\d.]+ ([\d.]+)"/.exec(svg)[1]);
      const levelY = (svg) => [...svg.matchAll(/class="sk-level"[^>]*?y1="([\d.]+)"|y1="([\d.]+)"[^>]*?class="sk-level"/g)].map((x) => Number(x[1] || x[2]));
      let same = true;
      for (const [, extra] of cases) {
        const [m, r] = build(extra);
        const fr = trenchFrame(m.trench);
        const sec = trenchSectionFigure(m, r);
        const wall = trenchWallFigure(m, r);
        const ys = levelY(wall);
        same = same && vbH(sec) === vbH(wall) && Math.abs(vbH(sec) - fr.H) < 0.2 && ys.length > 0
          && r.wall.levels.every((lv) => ys.some((y) => Math.abs(y - (fr.yTop + lv.s * fr.k)) < 0.2));
      }
      check(same, `Schnitt und Wand nebeneinander: gleiche Bildhöhe, Lagen auf gleicher Höhe (${cases.length} Fälle)`);
    }
    // Schnitt: Zahlen der Rechnung, Bodensignatur aus φ, Bauteile
    {
      const [m, r] = build({});
      const sec = trenchSectionFigure(m, r);
      check(r.wall.levels.every((lv) => sec.includes(`= ${fx(lv.R)} kN/m`)) && sec.includes(`= ${fx(r.eah)} kN/m²`) && sec.includes(`b = ${fx(m.trench.width)}`) && sec.includes(`h = ${fx(m.trench.h)}`), 'Schnitt: Lagerkräfte, Erddruck und Masse wie gerechnet');
      check(/class="sk-brace-text"[^>]*>A</.test(sec) && /class="sk-brace-text"[^>]*>B</.test(sec) && sec.includes(m.trench.strut.profile) && sec.includes(m.trench.waler.profile) && sec.includes(m.trench.sheet.profile), 'Schnitt: Lagen A und B, Profile von Spriess, Longarine und Wand beschriftet');
      check(/-sand"/.test(sec) && /class="sk-rock"/.test(sec) && /class="sk-comb"/.test(sec), 'Schnitt: Boden mit Signatur (φ = 32°: Sand), Gelände mit Erdkamm');
      const kinds = [[36, 'kies"'], [33, 'kiessand"'], [30, 'sand"'], [25, 'schluff"'], [18, 'ton"']].map(([phi, pat]) => { const [m2, r2] = build({ phi }); return trenchSectionFigure(m2, r2).includes(`-${pat}`); });
      check(kinds.every(Boolean), 'Schnitt: Bodensignatur nach φ (Kies, kiesiger Sand, Sand, Schluff, Ton)');
      const [ms, rs] = build({ wall: 'soldier', foot: 'fixed' });
      const secS = trenchSectionFigure(ms, rs);
      check(/-holzq"/.test(secS) && /stroke-dasharray="5 3"/.test(secS) && />F<\/tspan>/.test(secS) && secS.includes(`= ${fx(rs.wall.foot.R)} kN<`),'Schnitt Rühlwand: Holzbohlen im Schnitt (Jahresringe), Träger im Boden gestrichelt, Fusskraft');
      const [mi, ri] = build({ strut: { alpha: 20 } });
      check(/transform="rotate\(-?\d/.test(trenchSectionFigure(mi, ri)) && /α<\/tspan> = 20\.0°/.test(trenchSectionFigure(mi, ri)),'Schnitt: geneigter Spriess mit Winkel');
      // Wunsch des Nutzers 12.12.2026: Alle Querschnitte im gleichen Massstab (vorher sahen alle ROR gleich dick aus)
      const opt = { gain: 2.1, minPx: 6, maxPx: 44 };
      const a = memberScale([78, 120, 159], 79, opt);
      const b = memberScale([78, 120, 508], 79, opt);
      const c = memberScale([78, 120, 159], 20, opt);
      check(Math.abs(a(159) / a(78) - 159 / 78) < 1e-9 && Math.abs(a(78) - 78 * 0.1659) < 0.01 && a(159) <= 44
        && Math.abs(b(508) - 44) < 1e-9 && Math.abs(b(78) / b(508) - 78 / 508) < 1e-9 && Math.abs(c(78) - 6) < 1e-9,
        'Massstab der Querschnitte: Verhältnisse wie in mm, grösstes Bauteil höchstens maxPx, kleinstes mindestens minPx');
      const tubes = ['ROR 159x6.3', 'ROR 219.1x6.3', 'ROR 323.9x8', 'ROR 508x10'].map((profile) => {
        const [m2, r2] = build({ strut: { profile } });
        const tube = /<rect class="sk-brace-in"[^>]*height="([\d.]+)"/.exec(trenchSectionFigure(m2, r2));
        return tube ? Number(tube[1]) : NaN;
      });
      check(tubes[1] > tubes[0] + 5 && tubes.every((v, j) => v <= 44 + 1e-9 && (j === 0 || v >= tubes[j - 1])),
        `Schnitt: Rohr wächst mit dem Durchmesser, bis es das grösste Bauteil ist (ROR 159 → 508: ${tubes.join(' / ')} px)`);
    }
    // Ansicht der Grabenwand
    {
      const [m, r] = build({});
      const front = trenchFrontFigure(m, r);
      const t = m.trench;
      check(/Ansicht/.test(front) && /Grundriss/.test(front) && /class="sk-break"/.test(front), 'Ansicht: Ansicht und Grundriss mit Bruchlinien');
      check(front.includes(`>${fx(t.waler.a)}<`) && front.includes(`L = ${fx(r.waler.L)}`) && front.includes(`>${fx(0.6)}<`), `Ansicht: Spriessabstand ${fx(t.waler.a)}, Länge ${fx(r.waler.L)} und Dielenbreite 0.60 vermasst`);
      check((front.match(/class="sk-brace-text"[^>]*>S\d+</g) || []).length === t.waler.n + 1 && /class="sk-brace-text"[^>]*>A</.test(front) && /class="sk-brace-text"[^>]*>B</.test(front), 'Ansicht: Spriesse S1 … S4 im Grundriss, Lagen A und B');
      const [ms, rs] = build({ wall: 'soldier', foot: 'fixed', post: { family: 'HEB', profile: 'HEB 160', spacing: 2.0 }, waler: { a: 4.0, n: 2 } });
      const frontS = trenchFrontFigure(ms, rs);
      check(/-holzl"/.test(frontS) && frontS.includes(`>${fx(2.0)}<`) && /Holzbohlen/.test(frontS) && /HEB 160/.test(frontS), 'Ansicht Rühlwand: Holzbohlen, Trägerabstand vermasst, Legende');
      const [ml, rl] = build({ waler: { n: 12, a: 2.5, cL: 1, cR: 1 } });
      const frontL = trenchFrontFigure(ml, rl);
      const wide = Number(/viewBox="0 0 ([\d.]+) /.exec(frontL)[1]);
      check(/dargestellt sind die ersten/.test(frontL) && wide <= 860 && !frontL.includes(`L = ${fx(rl.waler.L)}<`), `Ansicht: lange Longarine (${fx(rl.waler.L)} m) nur am Anfang gezeigt, Breite ${wide.toFixed(0)}`);
      check(trenchFrontFigure(m, { ...r, waler: null }) === '', 'Ansicht: ohne Longarine keine Skizze');
    }
    // Longarine im Grundriss
    {
      const [m, r] = build({});
      const wal = trenchWalerFigure(m, r);
      const sol = r.waler.gov.waler.sol;
      check(sol.reactions.every((re) => wal.includes(`>${fx(re.R, 1)}<`)) && wal.includes(`= ${fx(r.waler.gov.R)} kN/m`), 'Longarine: Lagerkräfte und Last wie gerechnet');
    }
    setTrenchStyle(before, { store: false });
  }));

  // Prüfrunde Graben: Spriess auf Zug, geneigte Spriesse, Spriesskraft in der Skizze der Longarine, Plausibilität
  groups.push(group('Graben: Spriess auf Zug, geneigter Spriess, Skizze der Longarine, Plausibilität', (check, eqv) => {
    setLanguage('de', { store: false });
    const fx = (v, d = 2) => fixed(v, d);
    const run = (extra) => {
      const m = normalizeModel(merge(defaultModel(), { mode: 'trench' }));
      m.trench = T(extra);
      return [m, computeTrench(m.trench)];
    };
    const lifts = (r) => r.warnings.filter((w) => w.kind === 'strutLift');
    // Spriess aus der grössten POSITIVEN Lagerkraft der Longarine; eine negative (Spriess auf Zug) wird gemeldet
    {
      const [m, r] = run({ waler: { a: 0.5, n: 2, cL: 2, cR: 2 } });
      const B = r.levels[1];
      const Rs = B.waler.sol.reactions.map((x) => x.R);
      check(Rs[0] > 0 && Rs[1] < 0 && Rs[2] > 0, `Kragarme 2 m, a = 0.5 m: mittlerer Spriess mit Zug (${Rs.map((x) => x.toFixed(1)).join(' / ')} kN)`);
      eqv(B.waler.Rmax, Math.max(...Rs), 'Spriesskraft = grösste positive Lagerkraft, nicht die betragsgrösste');
      check(B.waler.RmaxIdx === 0 && B.strut.N > 0, 'massgebender Spriess S1 auf Druck');
      check(r.strut.Nd > 0 && r.strut.eta > 1, `Spriess überlastet erkannt (η = ${(r.strut.eta * 100).toFixed(0)} %, vorher 0 %)`);
      check(lifts(r).length === 2 && lifts(r).every((w) => w.strut === 2 && w.R < 0), 'Zug im Spriess S2 in beiden Lagen gemeldet');
      eqv(lifts(r).find((w) => w.level === 'B').R, Rs[1], 'gemeldeter Zug = Lagerkraft des Spriesses S2');
      const msg = trenchMessages(m, r).filter((x) => x.kind === 'warn').map((x) => x.text).join(' ');
      const sol = trenchSolution(m, r);
      const neg = fx(Rs[1]).replace(/^-/, '−');
      check(/Spriess auf Zug/.test(msg) && msg.includes(neg) && /Zug im Spriess/.test(sol) && sol.includes(neg), `Hinweis und Lösungsweg nennen den Zug mit Minuszeichen (R = ${neg} kN)`);
      const [, r2] = run({ waler: { a: 1, n: 2, cL: 1, cR: 1 } });
      const l2 = lifts(r2).find((w) => w.level === 'B');
      check(l2 && l2.strut === 2 && Math.abs(l2.R + 15.5) < 0.1, `Kragarme 1 m, a = 1 m: kleiner Zug im mittleren Spriess gemeldet (${l2 && l2.R.toFixed(1)} kN)`);
      check(lifts(run({})[1]).length === 0 && lifts(run({ waler: { a: 2, n: 3, cL: 0.5, cR: 0.5 } })[1]).length === 0, 'Vorgabe und kurze Kragarme: kein Zug im Spriess');
      // Rühlwand: Einzellasten nur in einem Feld (b_T = 3 a) heben den fernen Spriess ab, ungünstigste Trägerlage
      const [ms, rs] = run({ wall: 'soldier', foot: 'fixed', post: { spacing: 3 }, waler: { a: 1, n: 3, cL: 0, cR: 0 } });
      check(lifts(rs).length > 0 && /ungünstigsten Lage/.test(trenchMessages(ms, rs).map((x) => x.text).join(' ')), `Rühlwand b_T = 3 · a: Zug im Spriess erkannt (${lifts(rs).map((w) => `${w.level} S${w.strut} ${w.R.toFixed(1)}`).join(', ')})`);
      check(rs.levels.every((lv) => lv.waler.Rmax >= Math.max(...lv.waler.sol.reactions.map((x) => x.R)) - 1e-9), 'Rühlwand: Spriesskraft nie kleiner als in der gezeichneten Trägerlage');
    }
    // geneigter Spriess: unteres Ende (z + b · tan α) nicht unter der Sohle; V = R · tan α ausgewiesen
    {
      check(issuesOf(T({ strut: { alpha: 45 }, levels: [0.8, 3.0] })).includes('trench.strut.alpha'), 'geneigt: 3.0 + 1.8 · tan 45° = 4.8 m > h = 4.2 m: Fehler');
      check(issuesOf(T({ strut: { alpha: 45 }, levels: [0.8, 2.4] })).length === 0, 'geneigt: unteres Ende genau an der Sohle (2.4 + 1.8 = 4.2 m): zulässig');
      check(issuesOf(T({ strut: { alpha: 15 } })).length === 0 && issuesOf(T({ levels: [0.8, 4.2] })).length === 0, 'Vorgabe mit 15° zulässig; waagrecht: Lage an der Sohle zulässig');
      check(issuesOf(T({ strut: { alpha: 10 }, levels: [0.8, 4.2] })).includes('trench.strut.alpha'), 'geneigt: Lage an der Sohle, unteres Ende darunter: Fehler');
      const [mi, ri] = run({ strut: { alpha: 15 } });
      const V = ri.strut.gov.waler.Rmax * Math.tan((15 * Math.PI) / 180);
      eqv(ri.strut.V, V, 'geneigt: V = R · tan α');
      const soli = trenchSolution(mi, ri);
      const notChecked = (alpha) => { const [mm, rr] = run({ strut: { alpha } }); return trenchMessages(mm, rr).find((x) => /Nicht nachgewiesen/.test(x.text)).text; };
      check(soli.includes('V = R \\cdot \\tan\\alpha') && soli.includes(fx(V)) && /denselben Lagen/.test(soli), `geneigt: V = ${fx(V)} kN im Lösungsweg, gleiche Lagen an beiden Wänden genannt`);
      check(notChecked(15).includes(`V = R · tan α = ${fx(V)} kN`) && !/tan α/.test(notChecked(0)), 'geneigt: V unter „Nicht nachgewiesen“, waagrecht nicht');
    }
    // Skizze der Longarine: Spriesskraft wie im Nachweis (Rühlwand: Trägerlage für R kann von der für M abweichen)
    {
      const ms = exampleModel(EXAMPLES.find((e) => e.id === 'trench-soldier'));
      ms.trench.post.spacing = 2.5;
      const rs = computeTrench(ms.trench);
      const wal = trenchWalerFigure(ms, rs);
      const drawn = Math.max(...rs.waler.gov.waler.sol.reactions.map((x) => x.R));
      check(Math.abs(rs.waler.offsetR - rs.waler.offsetM) > 1e-6 && rs.strut.gov.waler.Rmax > drawn + 1, `Beispiel Rühlwand, b_T = 2.5 m: Spriess in anderer Trägerlage massgebend (${fx(rs.strut.gov.waler.Rmax, 1)} > ${fx(drawn, 1)} kN)`);
      check(wal.includes(`${fx(rs.strut.gov.waler.Rmax, 1)} kN (S${rs.strut.gov.waler.RmaxIdx + 1})`) && wal.includes(`δ = ${fx(rs.waler.offsetR)} m`) && wal.includes(`δ = ${fx(rs.waler.offsetM)} m`), 'Skizze: gezeichnete Trägerlage und massgebende Spriesskraft wie im Nachweis');
      let same = true;
      for (const extra of [{}, { waler: { a: 0.5, n: 2, cL: 2, cR: 2 } }, { wall: 'soldier', foot: 'fixed', post: { spacing: 2.0 }, waler: { a: 4, n: 2 } }, { wall: 'soldier', foot: 'fixed', post: { spacing: 3 }, waler: { a: 1, n: 3, cL: 0, cR: 0 } }]) {
        const [m, r] = run(extra);
        same = same && trenchWalerFigure(m, r).includes(fx(r.strut.gov.waler.Rmax, 1));
      }
      check(same, 'Skizze der Longarine nennt immer die Spriesskraft des Nachweises');
    }
    // Plausibilität (keine Normwerte): Breite ab 0.3 m, Lagen ab 0.1 m auseinander, F_erf ≥ 1, Wichte bis 60 kN/m³
    {
      check(issuesOf(T({ width: 0.1 })).includes('trench.width') && issuesOf(T({ width: 0.3 })).length === 0, 'Grabenbreite 0.1 m: Fehler, 0.3 m zulässig');
      check(issuesOf(T({ levels: [1, 1.05] })).some((p) => p.startsWith('trench.levels')) && issuesOf(T({ levels: [1, 1.1] })).length === 0, 'Lagen 5 cm auseinander: Fehler, 10 cm zulässig');
      const heave = (Freq) => T({ heave: { on: true, c: 20, q: 0, ncMode: 'skempton', Freq } });
      check(issuesOf(heave(0.9)).includes('trench.heave.Freq') && issuesOf(heave(1)).length === 0, 'Grundbruch F_erf = 0.9: Fehler, 1.0 zulässig');
      check(issuesOf(T({ gamma: 100 })).includes('trench.gamma') && issuesOf(T({ gamma: 60 })).length === 0, 'Wichte 100 kN/m³ (in kg/m³ vertippt): Fehler, 60 zulässig');
      const texts = [];
      validateTrench(T({ width: 0.1, levels: [1, 1.05], heave: { on: true, c: 20, q: 0, ncMode: 'skempton', Freq: 0.9 } }), (ok, path, de, en) => { if (!ok) texts.push(de, en); });
      check(texts.length >= 8 && texts.every((x) => /plausib/i.test(x)), 'Breite, Lagenabstand und F_erf: als Plausibilität formuliert (de und en)');
    }
  }));

  // Prüfrunde 12.12. Graben/Auftrieb: ungünstigste Lage der Rühlwandträger exakt (vorher 48 Schritte: M bis 6 %,
  // R bis 2 % zu tief), Halterungen, Wichte des Mediums, Grundbruch knapp verfehlt, Fuss frei, Lage nahe der Sohle
  groups.push(group('Prüfrunde 12.12. Graben/Auftrieb: Trägerlage, Halterungen, Grundbruch, Fuss', (check, eqv) => {
    setLanguage('de', { store: false });
    const run = (extra) => {
      const m = normalizeModel(merge(defaultModel(), { mode: 'trench' }));
      m.trench = T(extra);
      return [m, computeTrench(m.trench)];
    };
    const msgs = (m, r) => trenchMessages(m, r).map((x) => x.text);
    // Longarine unter Einzellasten 1 (Dreimomentensatz) wie der Durchlaufträger aus beam.js: Träger auf einem Spriess,
    // am Ende, auf den Kragarmen
    {
      let dev = 0;
      for (const w of [{ cL: 0, n: 1, a: 2, cR: 0, ps: [0, 0.7, 2] }, { cL: 0.4, n: 3, a: 1.5, cR: 0.9, ps: [0, 0.4, 1.3, 3.1, 5.3] }, { cL: 0.7, n: 2, a: 2.5, cR: 0.3, ps: [0.2, 2.9, 5.6] }, { cL: 1.2, n: 4, a: 1, cR: 1.1, ps: [0.5, 1.7, 3.2, 4.9, 6.3] }]) {
        const L0 = w.cL + w.n * w.a + w.cR;
        const sb = solveBeam({ length: L0, supports: Array.from({ length: w.n + 1 }, (_, j) => w.cL + j * w.a), load: [], points: w.ps.map((s) => ({ s, P: 1 })) });
        const u = walerUnitTrain(w.ps, w);
        dev = Math.max(dev, ...u.R.map((R, j) => Math.abs(R - sb.reactions[j].R)), Math.abs(u.M - Math.max(sb.Mmax.value, -sb.Mmin.value)));
      }
      check(dev < 1e-6, `Longarine unter Trägerlasten wie beam.js (grösste Abweichung ${dev.toExponential(1)})`);
    }
    // grösstes Moment: Träger genau an der Spitze des Kragarms c_r = 0.9 m, also M = F · c_r (48 Schritte: 0.84 · F)
    {
      const [, r] = run({ wall: 'soldier', foot: 'fixed', post: { spacing: 3.1 }, waler: { a: 4, n: 3, cL: 0.4, cR: 0.9 } });
      eqv(r.waler.gov.waler.M / r.waler.gov.R, 0.9, 'Rühlwand b_T = 3.1 m, a = 4 m, c_r = 0.9 m: M / F = c_r (Träger am Ende des Kragarms)');
      check(r.waler.posts.some((x) => Math.abs(x - r.waler.L) < 1e-9), 'gezeichnete Trägerlage: ein Träger am Ende der Longarine');
    }
    // grösste und kleinste Spriesskraft nie unter einem feinen Raster der Trägerlage (200 Schritte, beam.js)
    {
      for (const ex of [{ post: { spacing: 3.1 }, waler: { a: 1.5, n: 3, cL: 0.4, cR: 0.9 } }, { post: { spacing: 3 }, waler: { a: 1, n: 3, cL: 0, cR: 0 } }]) {
        const [m, r] = run({ wall: 'soldier', foot: 'fixed', ...ex });
        const w = m.trench.waler;
        const Lw = w.cL + w.n * w.a + w.cR;
        let rMax = -Infinity;
        let lo = -Infinity;
        for (let k = 0; k < 200; k++) {
          const d = (k * m.trench.post.spacing) / 200;
          const ps = [];
          for (let i = 0; d + i * m.trench.post.spacing <= Lw + 1e-9; i++) ps.push(d + i * m.trench.post.spacing);
          const sb = solveBeam({ length: Lw, supports: Array.from({ length: w.n + 1 }, (_, j) => w.cL + j * w.a), load: [], points: ps.map((s) => ({ s, P: 1 })) });
          rMax = Math.max(rMax, ...sb.reactions.map((x) => x.R));
          lo = Math.max(lo, ...sb.reactions.map((x) => -x.R));
        }
        const g = r.strut.gov;
        const appR = g.waler.Rmax / g.R;
        const lift = r.warnings.filter((x) => x.kind === 'strutLift').map((x) => -x.R / r.levels.find((lv) => lv.name === x.level).R);
        check(appR >= rMax - 1e-9 && appR <= rMax * 1.01, `b_T = ${ex.post.spacing} m, a = ${ex.waler.a} m: R_max / F = ${appR.toFixed(4)} ≥ Raster ${rMax.toFixed(4)}`);
        check(lo <= 0 || (lift.length > 0 && Math.max(...lift) >= lo - 1e-9), `b_T = ${ex.post.spacing} m, a = ${ex.waler.a} m: Zug im Spriess mindestens wie im Raster (${lo.toFixed(4)} · F)`);
      }
    }
    // Träger knapp neben einem Spriess (c_l → 0): Werte stetig, keine Rundungsfehler aus winzigen Elementen
    {
      const [, r0] = run({ wall: 'soldier', foot: 'fixed', waler: { cL: 0 } });
      for (const cL of [1e-5, 1e-4, 1e-3]) {
        const [, r1] = run({ wall: 'soldier', foot: 'fixed', waler: { cL } });
        check(near(r1.waler.gov.waler.M, r0.waler.gov.waler.M, 1e-3) && near(r1.strut.gov.waler.Rmax, r0.strut.gov.waler.Rmax, 1e-3), `Rühlwand c_l = ${cL} m: M und R wie bei c_l = 0 (${r1.waler.gov.waler.M.toFixed(2)} / ${r1.strut.gov.waler.Rmax.toFixed(2)})`);
      }
    }
    // Grundbruch knapp verfehlt: F mit so vielen Stellen, dass F < F_erf sichtbar ist (vorher „1.30 < 1.30“)
    {
      const [m, r] = run({ heave: { on: true, c: 17.545, q: 0, ncMode: 'skempton', Freq: 1.3 } });
      const warn = msgs(m, r).find((x) => x.startsWith('Grundbruch:')) || '';
      const hit = warn.match(/F = (\d+\.\d+) < (\d+\.\d+)/);
      check(!r.heave.ok && hit && Number(hit[1]) < Number(hit[2]), `Grundbruch knapp verfehlt: „${hit ? hit[0] : warn}“`);
      check(hit && trenchSolution(m, r).includes(hit[1]) && trenchSummaryHtml(m, r).includes(`F = ${hit[1]}`), 'gleicher Wert im Lösungsweg und im Kurzergebnis');
      const [m2, r2] = run({ heave: { on: true, c: 17.6, q: 0, ncMode: 'skempton', Freq: 1.3 } });
      check(r2.heave.ok && trenchSummaryHtml(m2, r2).includes(`F = ${fixed(r2.heave.F, 2)}`), 'erfüllt: F mit zwei Stellen');
    }
    // Fuss frei: Hinweis auf den Kragarm nur mit einer Lage über der Sohle, auch bei der Rühlwand
    {
      const free = (extra) => { const [m, r] = run(extra); return msgs(m, r).filter((x) => x.startsWith('Fuss frei')); };
      check(free({ levels: [0.8, 4.2] }).length === 0 && /unterste Lage an der Sohle/.test(trenchSolution(...run({ levels: [0.8, 4.2] }))), 'Fuss frei, unterste Lage an der Sohle: kein Kragarm genannt');
      check(free({ levels: [0.8, 2.8] }).some((x) => /Dielen kragen/.test(x)) && free({ wall: 'soldier', levels: [0.8, 2.8] }).some((x) => /Träger kragen/.test(x)), 'Fuss frei mit Kragarm: Hinweis bei Dielen und bei der Rühlwand');
      check(msgs(...run({})).some((x) => /Kippen der Longarine/.test(x)), 'Kippen der Longarine unter „Nicht nachgewiesen“');
    }
    // Fuss gestützt oder eingespannt: Lage mindestens 0.1 m über der Sohle (wie zwischen zwei Lagen)
    {
      check(issuesOf(T({ foot: 'pinned', levels: [0.8, 4.15] })).includes('trench.levels.1') && issuesOf(T({ foot: 'pinned', levels: [0.8, 4.1] })).length === 0, 'Fuss gestützt, h = 4.2 m: Lage bei 4.15 m Fehler, bei 4.10 m zulässig');
      check(issuesOf(T({ foot: 'fixed', levels: [0.8, 4.2] })).includes('trench.levels.1'), 'Fuss eingespannt: Lage an der Sohle Fehler');
    }
    // Spriessabstand ab 0.3 m (a = 10⁻⁷ m brach die Rechnung ab); Knicklänge nur mit Knicknachweis geprüft
    {
      let res = null;
      try { res = computeTrench(T({ waler: { a: 1e-7 } })); } catch (e) { res = { thrown: String(e) }; }
      check(issuesOf(T({ waler: { a: 1e-7 } })).includes('trench.waler.a') && issuesOf(T({ waler: { a: 0.3 } })).length === 0 && res && res.ok === false && !res.thrown, 'Spriessabstand 10⁻⁷ m: Eingabefehler, Rechnung meldet ok = false statt abzustürzen; 0.3 m zulässig');
      check(issuesOf(T({ strut: { buckling: false, lk: -1 } })).length === 0 && issuesOf(T({ strut: { buckling: true, lk: -1 } })).includes('trench.strut.lk'), 'Knicklänge −1 m: nur mit Knicknachweis ein Fehler (sonst ist das Feld verborgen)');
      eqv(computeTrench(T({ strut: { buckling: false, lk: -1 } })).strut.Lk, 1.8, 'ohne Knicknachweis: verborgene Knicklänge zählt nicht, l_K = b');
    }
    // Auftrieb: mindestens eine Halterung; Abstand grösser als das Teil nicht als Zahl im Kurzergebnis
    {
      const mb = normalizeModel(merge(defaultModel(), { mode: 'buoyancy', buoyancy: { medium: 'water', gamma: 10, gammaA: 1.5, gammaG: 0, items: [{ kind: 'pipe', n: 1, D: 0.001, l: 2.5, g: 25, gUnit: 'kg' }], holder: { on: true, F: 1e5 } } }));
      const all = computeAll(mb);
      check(validate(mb).length === 0 && all.buoy.floats && all.buoy.holder.count === 1, `F_res / F_zul = ${(all.buoy.res / 1e5).toExponential(1)}: eine Halterung (vorher 0)`);
      check(summaryHtml(mb, all).includes('Abstand e ≥ Länge l = 2.50 m') && buoyancySolution(mb, all.buoy).includes('e ≥ l = 2.50 m'), 'Abstand grösser als das Teil: Kurzergebnis und Lösungsweg nennen e ≥ l');
      const mg = (gamma) => validate(normalizeModel(merge(defaultModel(), { mode: 'buoyancy', buoyancy: { gamma } }))).map((x) => x.path);
      check(mg(2400).includes('buoyancy.gamma') && mg(60).length === 0, 'Wichte des Mediums 2400 (kg/m³ statt kN/m³): Fehler, 60 zulässig');
    }
    setLanguage('en', { store: false });
    {
      const [m, r] = run({ wall: 'soldier', levels: [0.8, 2.8] });
      const en = msgs(m, r).join(' ');
      const g = validate(normalizeModel(merge(defaultModel(), { mode: 'buoyancy', buoyancy: { gamma: 2400 } }))).find((x) => x.path === 'buoyancy.gamma');
      check(/soldier piles cantilever/.test(en) && /lateral-torsional buckling of the waler/.test(en) && g && /kN\/m³ from 5 to 60/.test(g.text), 'englische Texte (Fuss frei, Kippen, Wichte)');
    }
    setLanguage('de', { store: false });
  }));


  // ---------- Verbaubox (trench-boxes.js): Katalog, R_k, Strebenwahl, Meldungen, Texte, Skizzen ----------
  groups.push(group('Graben: Verbaubox – Katalog, R_k und Strebenwahl', (check, eqv) => {
    let docsOk = true;
    let tableOk = true;
    let strutOk = true;
    for (const [id, sys] of Object.entries(BOXES)) {
      const doc = BOX_DOCS[sys.doc];
      docsOk = docsOk && doc && /^https:\/\/www\.(robert-aebi|baupowergroup)\.ch\/.+/.test(doc.url) && BOX_DOCS[sys.depth.doc] && sys.depth.quote.length > 10 && /^[a-z][a-z .:,0-9()]+$/.test(sys.depth.en || '') && (doc.stand ? /\d{2}\/\d{4}/.test(doc.stand) : /^\d{2}\.\d{2}\.\d{4}$/.test(doc.retrieved)) && !!BOX_STRUTS[sys.struts] && BOX_DOCS[BOX_STRUTS[sys.struts].doc];
      const Ls = sys.lengths.map((x) => x.L);
      tableOk = tableOk && Ls.every((L, i) => i === 0 || L > Ls[i - 1]) && sys.base.every((x) => x.hc > 0 && x.hc < x.H) && sys.maxDepth > 0 && sys.d > 0 && sys.gb > 0;
      // R_k je Grundplatte und Aufsatz vorhanden, positiv und mit der Länge nicht steigend
      const keys = [...sys.base.map((x) => [x.H, false]), ...(sys.top.length ? [[sys.top[0], true]] : [])];
      for (const [H, top] of keys) {
        const rk = sys.lengths.map((len) => boxRk(sys, len, H, top));
        const fine = rk.every((v, i) => Number.isFinite(v) && v > 0 && (i === 0 || v <= rk[i - 1] + 1e-9));
        tableOk = tableOk && fine;
        if (!fine) check(false, `${id}: R_k für H = ${H}${top ? ' (Aufsatz)' : ''} fehlt oder steigt mit L`);
      }
      tableOk = tableOk && sys.lengths.every((len) => len.Lc === null || (len.Lc > 0 && len.Lc < len.L));
    }
    for (const [key, set] of Object.entries(BOX_STRUTS)) {
      const ok = set.list.every((s, i) => s.bc[0] < s.bc[1] && (s.F === null || (Array.isArray(s.F) ? s.F.every((v) => v > 0) : s.F > 0)) && (i === 0 || s.bc[0] > set.list[i - 1].bc[0]));
      strutOk = strutOk && ok;
      if (!ok) check(false, `Streben ${key}: Bereich oder Kraft ungültig`);
    }
    check(docsOk, `${BOX_IDS.length} Systeme: jedes mit Unterlage (https, Stand) und Strebensatz`);
    check(tableOk, 'Plattenlängen steigend, h_c < H, R_k je Grundplatte und Aufsatz vorhanden und mit L nicht steigend, L_c < L');
    check(strutOk, 'Streben: Längenbereiche aufsteigend, zulässige Kräfte positiv');
    // R_k nachschlagen: SBH 300 je Höhe, SBH 600 für alle Höhen, Plattendicke ab 4.50 m
    const s3 = BOXES['sbh-300'];
    eqv(boxRk(s3, boxLength(s3, 3.0), 2.4), 39.0, 'SBH 300, L 3.00, Grundplatte 2.40: R_k');
    eqv(boxRk(s3, boxLength(s3, 3.0), 1.4, true), 47.7, 'SBH 300, L 3.00, Aufsatzplatte: R_k');
    check(boxRk(s3, boxLength(s3, 3.0), 1.8) === null && boxLength(s3, 2.7) === null && boxBase(s3, 2.2) === null, 'SBH 300: unbekannte Höhe bzw. Länge gibt null');
    const b3 = BOXES['bpg-300'];
    check(boxRk(b3, boxLength(b3, 3.0), 2.0) === 32.9 && boxRk(b3, boxLength(b3, 3.0), 2.6) === 32.9 && boxRk(b3, boxLength(b3, 3.0), 1.4, true) === 45.4, 'BPG 300, L 3.00: alle Grundplatten den kleineren Wert 32.9, Aufsatz 45.4');
    const b6 = BOXES['bpg-600'];
    check(boxRk(b6, boxLength(b6, 3.5), 2.4) === 56.3 && b6.base.every((x) => x.hc === 1.5), 'BPG 600, L 3.50: R_k 56.3 (*) mit h_c 1.50');
    const ga = BOXES['gigant-alu'];
    check(ga.lengths.map((x) => x.Rk.all).join() === '51,51,51,34.5,26.2' && boxLength(ga, 3.0).Lc === 2.78, 'GIGANT: R_k 51.0 / 51.0 / 51.0 / 34.5 / 26.2, RD-Länge 2.78 bei L 3.00');
    check(BOXES['sbh-600'].maxDepth === 4.0 && BOXES['bpg-300'].maxDepth === 3.8 && BOXES['bpg-600'].maxDepth === 5.2, 'Einbautiefen: SBH 600 4.00 m, BPG 300 3.80 m, BPG 600 5.20 m');
    const s6 = BOXES['sbh-600'];
    check(boxRk(s6, boxLength(s6, 4.5), 2.6) === 50.6 && boxLength(s6, 4.5).d === 127 && !boxLength(s6, 4.0).d, 'SBH 600, L 4.50: R_k 50.6, Platte 127 mm (bis 4.00 m: 107 mm)');
    // Strebenwahl nach der lichten Breite: Lücken, Überlappung (stärkste zuerst), lineare Kraft
    const sp = (id, b) => boxStrutsFor(BOXES[id], b);
    check(sp('sbh-600', 1.6).length === 1 && sp('sbh-600', 1.6)[0].Fzul === 403 && sp('sbh-600', 1.26)[0].Fzul === 468, 'Spindel 031/085: b 1.60 → 1 Zwischenrohr, 403 kN; b 1.26 → ohne, 468 kN');
    check(sp('sbh-600', 1.35).length === 0 && sp('sbh-600', 4.3).length === 0, 'Spindel: b 1.35 (Lücke 1.26–1.48) und b 4.30 (über 4.26) ohne Strebe');
    const ov = sp('sbh-100', 1.06);
    check(ov.length === 2 && ov[0].name[0] === 'Leichtbaustrebe B' && ov[1].name[0] === 'Leichtbaustrebe C', 'Leichtbaustrebe b 1.06: B und C passen, B (147 kN) zuerst');
    const gi = sp('gigant-alu', 0.805);
    const bl = sp('bpg-100', 2.05);
    check(bl.length === 2 && bl[0].name[0] === 'Leichtverbaustrebe D' && bl[1].Fzul === null && sp('bpg-100', 2.5)[0].Fzul === null, 'BPG-Strebe b 2.05: D (107 kN) vor E (ohne Kraft, „s.d.“); b 2.50: nur E');
    check(gi.length === 2 && gi[0].name[0] === 'Gi-A/80-121', 'Gi-A b 0.805: beide kurzen Streben passen, Gi-A/80-121 zuerst');
    eqv(gi[1].Fzul, 103.5 + ((56.4 - 103.5) * (0.805 - 0.6)) / (0.81 - 0.6), 'Gi-A/60-81 bei 0.805: zulässige Kraft linear zwischen 103.5 und 56.4 kN');
  }));

  groups.push(group('Graben: Verbaubox – Rechnung, Eingabefehler, Texte und Skizzen', (check, eqv) => {
    const B = (extra = {}, box = {}) => T({ wall: 'box', h: 3.6, width: 1.6, gamma: 20, kMode: 'phi', phi: 32, p: 15, gammaF: 1.5, ...extra, box: { type: 'sbh-600', L: 3.5, H: 2.4, top: 1.4, ...box } });
    const r = computeTrench(B());
    const eah = (0.65 * 20 * 3.6 + 1.3 * 15) * Math.tan((29 * Math.PI) / 180) ** 2;
    eqv(r.eah, eah, 'e_ah nach Lehmann wie bei der Spriessung');
    eqv(r.box.ed, 1.5 * eah, 'e_d = γ_F · e_ah');
    check(r.box.plates.length === 2 && r.box.plates.every((p) => p.loaded && p.Rk === 61.1), 'SBH 600, L 3.50: Grund- und Aufsatzplatte unter Gelände, beide R_k 61.1');
    eqv(r.box.eta, (1.5 * eah) / 61.1, 'Ausnutzung e_d / R_k');
    eqv(r.box.gb, 1.82, 'Grabenbreite aussen b + 0.22');
    eqv(r.box.over, 0.2, 'Platten 0.20 m über Gelände');
    check(r.box.strut && r.box.strut.Fzul === 403 && r.waler === undefined && r.wall === undefined, 'Strebe gewählt, keine Wand- und Longarinenwerte');
    // Aufsatzplatte ganz über Gelände: nicht belastet, Hinweis
    const r2 = computeTrench(B({ h: 2.2 }));
    check(!r2.box.plates[1].loaded && r2.box.gov.kind === 'base' && r2.warnings.some((w) => w.kind === 'topUnused'), 'h 2.20 mit Grundplatte 2.40: Aufsatzplatte unbelastet, Hinweis topUnused');
    // Grundbruch mit der Grabenbreite aussen
    const r3 = computeTrench(B({ kMode: 'phi', phi: 20, heave: { on: true, c: 30, q: 0, ncMode: 'skempton', Freq: 1.3 } }));
    check(r3.heave && near(r3.heave.b, 1.82), 'Grundbruch: Breite = Grabenbreite aussen 1.82 m');
    // Eingabefehler
    check(issuesOf(B()).length === 0, 'Standardfall ohne Eingabefehler');
    check(issuesOf(B({ h: 4.5 }, { type: 'sbh-300' })).includes('trench.h'), 'SBH 300, h 4.50: Einbautiefe nach Unterlage höchstens 4.00 m');
    check(issuesOf(B({ h: 4.5 })).includes('trench.h'), 'SBH 600, h 4.50: empfohlene Einbautiefe höchstens 4.00 m');
    {
      const err = (t) => { const out = []; validateTrench(t, (ok, path, de) => { if (!ok) out.push([path, de]); }); return out; };
      const e6 = err(B({ h: 4.5 }, { type: 'bpg-600', L: 3.5 }));
      check(e6.length === 1 && e6[0][0] === 'trench.h' && /höchstens 4\.00 m/.test(e6[0][1]) && /eine[rn]? Aufsatzplatte/.test(e6[0][1]), 'BPG 600, h 4.50: bis 5.20 m zulässig, mit einer Aufsatzplatte aber nur 4.00 m');
      const e3 = err(B({ h: 3.9 }, { type: 'bpg-300', L: 3.0, H: 2.6 }));
      check(e3.length === 1 && e3[0][0] === 'trench.h' && /3\.80 m/.test(e3[0][1]), 'BPG 300, h 3.90: Grabentiefe höchstens 3.80 m');
    }
    check(issuesOf(B({ h: 3.0 }, { top: 0 })).includes('trench.box.top'), 'Grundplatte 2.40 ohne Aufsatz bei h 3.00: Fehler an der Aufsatzplatte');
    check(issuesOf(B({ h: 3.0 }, { type: 'gigant-alu', L: 2.0, H: 2.5 })).includes('trench.box.H'), 'GIGANT ohne Aufsatzplatten, 2.50 bei h 3.00: Fehler an der Grundplatte');
    const wErr = [];
    validateTrench(B({ width: 1.35 }), (ok, path, de) => { if (!ok) wErr.push([path, de]); });
    check(wErr.length === 1 && wErr[0][0] === 'trench.width' && /0\.98–1\.26, 1\.48–1\.76/.test(wErr[0][1]), 'b 1.35: keine Strebe passt, Meldung nennt die einstellbaren Bereiche');
    check(issuesOf(B({ top: -3 })).length === 0, 'Wandüberstand der Spriessung zählt bei der Box nicht');
    // Auswahllisten liefern Text: auf Katalogwerte, Aufsatz ohne Katalog auf 0
    const tn = T({ wall: 'box', box: { type: 'sbh-300', L: '3', H: '2.4', top: '1.4' } });
    check(tn.box.L === 3 && tn.box.H === 2.4 && tn.box.top === 1.4, 'Text aus Auswahllisten wird Zahl (L 3, H 2.4, Aufsatz 1.4)');
    const tg = T({ wall: 'box', box: { type: 'gigant-alu', L: '3.5', H: '2.4', top: '1.4' } });
    check(tg.box.L === 3.0 && tg.box.H === 2.5 && tg.box.top === 0, 'Systemwechsel auf GIGANT: L, H auf nächsten Katalogwert, keine Aufsatzplatte');
    check(T({ wall: 'box', box: { type: 'xyz' } }).box.type === 'sbh-600', 'unbekanntes System: Vorgabe');
    // Überlast: Warnung, Urteil nicht erfüllt
    const mOver = normalizeModel(merge(defaultModel(), { mode: 'trench' }));
    mOver.trench = B({ h: 3.0, phi: 25, p: 20 }, { type: 'sbh-100', L: 3.5, H: 2.0, top: 1.0 });
    const aOver = computeAll(mOver);
    const rOver = aOver.trench;
    check(rOver.box.eta > 1 && messages(mOver, aOver).some((x) => x.kind === 'warn' && /Kürzere Platten/.test(x.text)), `SBH 100, L 3.50 (R_k 23.0), e_d ${fixed(rOver.box.ed, 1)}: Warnung`);
    check(/nicht erfüllt/i.test(summaryHtml(mOver, aOver)), 'Ergebnis zeigt den nicht erfüllten Nachweis');
    // Texte: Ergebnis, Meldungen, Lösungsweg, Quellen in beiden Sprachen; Skizzen in allen Stilen
    const before = trenchStyleNow();
    let textOk = true;
    let svgOk = true;
    const cases = [B({ h: 2.4, width: 2.5 }, { type: 'bpg-100', L: 2.0, H: 2.0, top: 0.6 }), B({ h: 3.6 }, { type: 'bpg-300', L: 2.5, H: 2.4 }), B({ h: 3.9 }, { type: 'bpg-600', L: 4.0, H: 2.6 }), B(), B({ h: 2.2 }), B({ h: 2.8, width: 0.9 }, { type: 'sbh-100', L: 2.5, H: 2.0, top: 1.0 }), B({ h: 2.4, width: 1.0 }, { type: 'gigant-alu', L: 2.55, H: 2.5, top: 0 }), B({ h: 2.4, width: 2.0, phi: 20, heave: { on: true, c: 30, q: 0, ncMode: 'skempton', Freq: 1.3 } }, { type: 'sbh-300', L: 3.0, H: 2.6, top: 0 })];
    const wellFormed = (svg) => {
      const ids = new Set([...svg.matchAll(/<pattern id="([^"]+)"/g)].map((x) => x[1]));
      const refs = [...svg.matchAll(/url\(#([^)]+)\)/g)].map((x) => x[1]);
      return /^<svg[\s\S]*<\/svg>$/.test(svg) && !/NaN|undefined|Infinity|null/.test(svg) && refs.every((id) => ids.has(id));
    };
    for (const lang of ['de', 'en']) {
      setLanguage(lang, { store: false });
      for (const t of cases) {
        const m = normalizeModel(merge(defaultModel(), { mode: 'trench' }));
        m.trench = t;
        const all = computeAll(m);
        if (all.issues.length) { textOk = false; check(false, `Fall ${t.box.type} h ${t.h}: Eingabefehler ${all.issues.map((x) => x.path).join(', ')}`); continue; }
        const texts = [summaryHtml(m, all), trenchSolution(m, all.trench), messages(m, all).map((x) => x.text).join(' ')];
        textOk = textOk && texts.every((s) => s.length > 100 && !/NaN|undefined|Infinity|null|\[object/.test(s));
        for (const style of TRENCH_STYLES) {
          setTrenchStyle(style, { store: false });
          for (const svg of [trenchBoxFigure(m, all.trench), trenchBoxFrontFigure(m, all.trench)]) svgOk = svgOk && wellFormed(svg) && svg.includes(`data-style="${style}"`);
        }
      }
    }
    setTrenchStyle(before, { store: false });
    setLanguage('de', { store: false });
    check(textOk, `${cases.length} Fälle, de und en: Ergebnis, Lösungsweg und Meldungen ohne leere Werte`);
    check(svgOk, `${cases.length} Fälle, alle Stile, de und en: Schnitt und Ansicht der Box wohlgeformt`);
    {
      // Verbaubox in der Farbe des Herstellers (23.12.2026, wie Rahmenschalung und Träger; trench-figure-box.js): Bleche
      // im Schnitt und Stützen, Platte in Ansicht heller, Rohr der Streben; Papierstile ohne Farbe (dort Grossbuchstaben)
      const TONE = { SBH: [/^sbh-/, '#f2c500', '#f9e280', '#1f3a93', 'gelb, Streben blau'], BPG: [/^bpg-/, '#efbe1c', '#f7df8e', '#c8242b', 'gelb, Streben rot'], Ischebeck: [/^gigant-/, '#c3c7cb', '#e1e3e5', '#c4202a', 'GIGANT Alu blank, Streben rot'] };
      const anyTone = new RegExp(Object.values(TONE).flatMap((x) => x.slice(1, 4)).join('|'), 'i');
      const has = (svg, cls, c) => new RegExp(`class="${cls}"[^>]*fill="${c}"`).test(svg);
      for (const [maker, [re, plate, face, strut, what]] of Object.entries(TONE)) {
        const own = cases.filter((t) => re.test(t.box.type));
        const types = [...new Set(own.map((t) => t.box.type))];
        let ok = BOX_IDS.filter((id) => re.test(id)).every((id) => types.includes(id));
        for (const t of own) {
          const m = normalizeModel(merge(defaultModel(), { mode: 'trench' }));
          m.trench = t;
          const all = computeAll(m);
          for (const style of TRENCH_STYLES) {
            setTrenchStyle(style, { store: false });
            const sec = trenchBoxFigure(m, all.trench);
            const front = trenchBoxFrontFigure(m, all.trench);
            if (['book', 'sepia', 'accent'].includes(style)) { if (anyTone.test(sec + front)) ok = false; continue; }
            if (!has(sec, 'sk-steel', plate) || !has(sec, 'sk-old', face) || !has(sec, 'sk-old', strut) || !has(front, 'sk-steel', plate) || !has(front, 'sk-old', face) || !has(front, 'sk-steel', strut)) ok = false;
          }
        }
        setTrenchStyle(before, { store: false });
        check(ok, `Verbaubox ${maker} (${types.join(', ')}): ${what} in Schnitt und Ansicht (Einfach, Schraffur); Lehrbuch, Sepia, Tusche ohne Farbe`);
      }
    }
    const m0 = normalizeModel(merge(defaultModel(), { mode: 'trench' }));
    m0.trench = B();
    const a0 = computeAll(m0);
    const sol = trenchSolution(m0, a0.trench);
    check(/Platten der Verbaubox/.test(sol) && /Streben der Verbaubox/.test(sol) && /Strebenkraft nicht nachgewiesen/.test(sol) && sol.includes(docLabel(BOX_DOCS['sbh600'], true)), 'Lösungsweg: Platten, Streben, Hinweis zur Strebenkraft, Unterlage mit Namen');
    check(!/Longarine|Biegung/.test(sol), 'Lösungsweg der Box ohne Schritte der Spriessung');
    {
      const m3 = normalizeModel(merge(defaultModel(), { mode: 'trench' }));
      m3.trench = B({ h: 3.6 }, { type: 'bpg-300', L: 2.5, H: 2.4 });
      const a3 = computeAll(m3);
      const s3 = trenchSolution(m3, a3.trench);
      check(/die App nimmt den kleineren/.test(s3) && /Grabentiefe max\. 3,80 m/.test(s3) && s3.includes(docLabel(BOX_DOCS.bpg300, true)), 'Lösungsweg BPG 300: Lesart der Tabelle, Einbautiefe mit Fundstelle');
      const m5 = normalizeModel(merge(defaultModel(), { mode: 'trench' }));
      m5.trench = B({ h: 2.4, width: 2.5 }, { type: 'bpg-100', L: 2.0, H: 2.0, top: 0.6 });
      const a5 = computeAll(m5);
      check(messages(m5, a5).some((x) => /keine zulässige Kraft/.test(x.text)) && /keine zulässige Kraft in der Unterlage/.test(summaryHtml(m5, a5)), 'BPG-Strebe E ohne Kraft: Hinweis und Ergebnis sagen es');
    }
    const src = sourcesHtml();
    check(Object.values(BOX_DOCS).every((d) => src.includes(d.url)), 'Quellen nennen alle Unterlagen der Boxen mit Link');
    // Streben in der Skizze nur in der Grundplatte, unten über h_c
    const lv = boxStrutLevels(a0.trench.box);
    const lv6 = boxStrutLevels(computeTrench(B({}, { H: 2.6 })).box);
    check(lv.length === 1 && lv[0] > a0.trench.box.base.hc && lv6.length === 2 && lv6[1] < 2.6, 'Skizze: Streben nur in der Grundplatte, die untere über h_c; zweite nur bei Platz (SBH 600: H 2.40 eine, H 2.60 zwei)');
    check(boxStrutLevels(computeTrench(B({ h: 2.4, width: 1.0 }, { type: 'gigant-alu', L: 2.55, H: 1.5, top: 0 })).box).length === 1, 'GIGANT 1.50: nur eine Strebe (kein Platz für zwei)');
    // Eingabe: Karten der Box, Auswahl zeigt die gewählten Zahlenwerte
    const cards = cardsHtml(m0);
    check(/data-path="trench\.box\.type"/.test(cards) && !/id="trenchLevelsCard"|id="trenchWalerCard"/.test(cards) && !/data-path="trench\.foot"|data-path="trench\.top"/.test(cards), 'Eingabe Box: System-Auswahl, keine Lagen-, Longarinen-, Fuss- und Überstandsfelder');
    check(/<option value="3\.5" selected/.test(cards) && /<option value="2\.4" selected/.test(cards) && /<option value="1\.4" selected/.test(cards), 'Eingabe Box: Plattenlänge, Grundplatte und Aufsatz als gewählt markiert');
    // Beispiel mit eigenen Zahlen
    const ex = EXAMPLES.find((e) => e.id === 'trench-box');
    const me = exampleModel(ex);
    const ae = computeAll(me);
    check(ae.issues.length === 0 && ae.trench.box && ae.trench.box.eta < 1, `Beispiel Verbaubox: ohne Eingabefehler, η ${ae.trench.box ? fixed(ae.trench.box.eta, 2) : '–'}`);
  }));

  // Einseitige Baugrube: eine Wand, Schrägsteifen auf Betonfundamenten (Wunsch des Nutzers vom 12.12.2026)
  groups.push(group('Baugrube einseitig: Schrägsteifen und Widerlager', (check, eqv) => {
    const RAD = Math.PI / 180;
    const P = (extra = {}, abut = {}, rake = {}) => T({ layout: 'pit', h: 3.2, top: 0.2, width: 7.5, gamma: 19, kMode: 'phi', phi: 34, p: 10, levels: [1.1], foot: 'pinned', waler: { a: 1.5, n: 4, cL: 0, cR: 0 }, strut: { family: 'HEB', profile: 'HEB 120', alpha: 0, lk: null, buckling: true }, ...extra, rake: { mode: 'alpha', alpha: 40, dist: 2.5, ...rake }, abut: { l: 2.2, b: 1.3, d: 1.2, emb: 0.7, gc: 24, deltaMode: 'phi', delta: 30, sigR: 350, gRh: 1.1, passive: false, gRe: 1.4, ...abut } });
    // Geometrie (Variante B, 13.12.2026): je Steife ein Fundament, alle gleich geneigt, Fuss in der Mitte der Lagerfläche
    // L_s = h_Steife + 0.2 m rechtwinklig zur Steife an der wandseitigen Oberkante, Kopf vor der Longarine (x_0 = h_Longarine)
    const t0 = P();
    const g = rakerGeometry(t0, [1.1]);
    const sa = Math.sin(40 * RAD);
    const ca = Math.cos(40 * RAD);
    eqv(g.hs, 0.5, 'h_s = d_F − t_F = 0.50 m');
    eqv(g.Ls, 0.12 + 0.2, 'L_s = h_Steife + 2 · 0.10 m (HEB 120)');
    eqv(g.x0, 0.12, 'x_0 = h_Longarine (HEB 120)');
    eqv(g.yP, 0.5 - (0.32 / 2) * ca, 'Fusspunkt y_P = h_s − L_s · cos α / 2');
    const dy0 = 3.2 - 1.1 - g.yP;
    eqv(g.list[0].dy, dy0, 'Δy = h − z − y_P');
    eqv(g.list[0].xP, 0.12 + dy0 / Math.tan(40 * RAD), 'x_P = x_0 + Δy / tan α');
    eqv(g.list[0].c, g.list[0].xP - (0.32 / 2) * sa, 'c = x_P − L_s · sin α / 2 (Vorderkante Fundament)');
    eqv(g.list[0].L, dy0 / sa, 'Steifenlänge l = Δy / sin α');
    eqv(Math.atan2(g.list[0].dy, g.list[0].xP - g.x0) / RAD, 40, 'Steife vom Kopf zum Fusspunkt mit α');
    const g2 = rakerGeometry(P({ levels: [0.6, 1.8] }, { l: 1.0 }), [0.6, 1.8]);
    check(near(g2.list[0].alpha, 40) && near(g2.list[1].alpha, 40), 'zwei Lagen: beide Steifen mit α = 40°');
    eqv(g2.list[0].c - g2.list[1].c, 1.2 / Math.tan(40 * RAD), 'zwei Lagen: Fundamente um Δz / tan α hintereinander');
    eqv(g2.cMax, g2.list[0].c, 'c_max: Fundament der oberen Steife');
    const gd = rakerGeometry(P({}, {}, { mode: 'dist', dist: 2.0 }), [1.1]);
    eqv(gd.list[0].c, 2.0, 'Abstand c der untersten Steife eingegeben');
    const sd = Math.sin(gd.alpha * RAD);
    const cd = Math.cos(gd.alpha * RAD);
    eqv((2.0 + 0.16 * sd - 0.12) * (sd / cd), 1.6 + 0.16 * cd, 'α aus c: (c + L_s/2 · sin α − x_0) · tan α = Δh + L_s/2 · cos α');
    // Rechnung
    const r = computeTrench(t0);
    const lv = r.levels[0];
    check(r.pit && r.abut && r.rake && r.wall && r.waler, 'Baugrube: Wand, Longarine, Steifen, Widerlager gerechnet');
    eqv(lv.strut.N, lv.waler.Rmax / ca, 'N = R / cos α');
    eqv(lv.strut.V, lv.waler.Rmax * Math.tan(40 * RAD), 'V = R · tan α');
    eqv(lv.rake.Lk, lv.rake.L, 'l_K = Steifenlänge (leer)');
    const res = strutResistance('HEB 120', { grade: 'S355', Lk: lv.rake.L, gammaM: 1.05, buckling: true });
    eqv(lv.strut.NRd, res.NRd, 'Knickwiderstand mit steel-buckling.js und l_K = Steifenlänge');
    eqv(computeTrench(P({ strut: { family: 'HEB', profile: 'HEB 120', lk: 1.2, buckling: true } })).levels[0].rake.Lk, 1.2, 'l_K eingegeben');
    const ab = r.abut;
    const b0 = ab.blocks[0];
    check(ab.blocks.length === 1 && b0.name === 'A', 'eine Lage: ein Fundament A');
    eqv(b0.H, lv.waler.Rmax, 'H = R der Steife');
    eqv(b0.V, lv.strut.V, 'V = R · tan α');
    eqv(ab.G, 24 * 2.2 * 1.3 * 1.2, 'G = γ_c · l · b · d');
    eqv(b0.slide.Rhd, ((ab.G + b0.V) * Math.tan(34 * RAD)) / 1.1, 'Gleiten: R_h,d = (G + V) · tan φ / γ_R,h (Ortbeton δ = φ)');
    eqv(b0.slide.Hd, 1.5 * b0.H, 'H_d = γ_F · H');
    eqv(ab.yF, 1.2 - 0.16 * ca, 'y_F = d_F − L_s · cos α / 2');
    eqv(ab.xF, 1.1 - 0.16 * sa, 'x_F = l_F/2 − L_s · sin α / 2');
    const M = b0.H * ab.yF - b0.V * ab.xF;
    eqv(b0.bear.e, M / (ab.G + b0.V), 'Ausmitte e = (H · y_F − V · x_F) / (G + V)');
    const Nd = 1.5 * (ab.G + b0.V);
    eqv(b0.bear.sMax, (Nd / (2.2 * 1.3)) * (1 + (6 * Math.abs(b0.bear.e)) / 2.2), 'σ_max als Trapez (e ≤ l/6)');
    check(ab.slide === ab.govSlide.slide && ab.bear === ab.govBear.bear, 'Kurzform slide/bear = massgebendes Fundament');
    // zwei Lagen: je Steife ein Fundament mit ihrer eigenen Last
    const r2 = computeTrench(P({ levels: [0.6, 1.8] }, { l: 1.0 }));
    check(r2.abut.blocks.length === 2 && r2.abut.blocks.every((b, i) => near(b.H, Math.max(0, r2.levels[i].waler.Rmax))), 'zwei Lagen: zwei Fundamente, H je Fundament = R der eigenen Steife');
    check(r2.abut.govSlide.slide.eta >= Math.max(...r2.abut.blocks.map((b) => b.slide.eta)) - 1e-12, 'massgebend für Gleiten: grösste Ausnutzung');
    // Erdwiderstand wahlweise
    const rp = computeTrench(P({}, { passive: true }));
    const Kp = Math.tan((45 + 17) * RAD) ** 2;
    eqv(rp.abut.Ep, 0.5 * 19 * 0.7 ** 2 * Kp * 1.3, 'E_p = ½ · γ · t² · K_p · b (Rankine)');
    eqv(rp.abut.blocks[0].slide.Rhd, b0.slide.Rhd + rp.abut.Ep / 1.4, 'R_h,d mit E_p / γ_R,e');
    // klaffende Fuge: kurzes, hohes Fundament
    const rg = computeTrench(P({}, { l: 0.8, d: 1.5, emb: 1.0 }));
    const bg = rg.abut.blocks[0].bear;
    check(bg.gap, `kurzes hohes Fundament: Fuge klafft (e = ${fixed(bg.e, 3)} m > l/6)`);
    if (Number.isFinite(bg.sMax)) eqv(bg.sMax, (2 * bg.Nd) / (3 * 1.3 * (0.4 - Math.abs(bg.e))), 'σ_max als Dreieck bei klaffender Fuge');
    // Eingabefehler
    const err = (t) => { const out = []; validateTrench(t, (ok, path, de) => { if (!ok) out.push([path, de]); }); return out; };
    check(err(t0).length === 0, 'Standardfall ohne Eingabefehler');
    check(err(P({ width: 2.5 })).some(([pth, de]) => pth === 'trench.width' && /passt nicht in die Baugrube/.test(de)), 'Fundament passt nicht in die Baugrube: Fehler an der Breite');
    check(err(P({}, {}, { alpha: 80 })).some(([pth]) => pth === 'trench.rake.alpha'), `α 80° > ${RAKE_LIMITS.max}°: Fehler an der Neigung`);
    check(err(P({}, {}, { alpha: 5 })).some(([pth]) => pth === 'trench.rake.alpha'), `α 5° < ${RAKE_LIMITS.min}°: Fehler an der Neigung`);
    check(err(P({}, {}, { mode: 'dist', dist: 0.5 })).some(([pth, de]) => pth === 'trench.rake.dist' && /ausserhalb/.test(de)), 'c 0.50 m: Steife steiler als 70°, Fehler am Abstand');
    check(err(P({ levels: [0.6, 1.8] })).some(([pth, de]) => pth === 'trench.rake.alpha' && /Lagen A und B/.test(de) && /überlappen/.test(de)), 'zwei Lagen, l_F 2.20 m > Δz / tan α: Fundamente überlappen, Meldung nennt A und B');
    check(err(P({ levels: [0.6, 1.8] }, { l: 1.4 })).some(([pth, de]) => pth === 'trench.rake.alpha' && /streift/.test(de)), 'zwei Lagen, l_F 1.40 m: obere Steife streift das untere Fundament');
    check(err(P({ levels: [0.6, 1.8] }, { l: 1.0 })).length === 0, 'zwei Lagen, l_F 1.00 m: ohne Eingabefehler');
    check(err(P({}, { emb: 1.0 })).some(([pth, de]) => pth === 'trench.abut.emb' && /Lagerfläche/.test(de)), 'Oberkante 0.20 m über der Sohle < L_s · cos α: Lagerfläche unter der Sohle, Fehler an der Einbindung');
    check(err(P({}, { l: 0.15 })).some(([pth, de]) => pth === 'trench.abut.l' && /zu kurz/.test(de)), 'l_F 0.15 m < L_s · sin α: Fundament zu kurz für die Lagerfläche');
    check(err(P({ levels: [2.4] }, {}, { alpha: 70 })).some(([pth, de]) => pth === 'trench.rake.alpha' && /Longarine/.test(de)), 'steil und tief: Fundament zu nah an der Longarine');
    check(err(P({}, { d: 2.4, emb: 0.2 })).some(([pth]) => pth === 'trench.abut.d'), 'Fundament ragt bis zur Lage: Fehler an der Höhe');
    check(err(P({}, { emb: 1.5 })).some(([pth]) => pth === 'trench.abut.emb'), 'Einbindung grösser als die Höhe: Fehler');
    check(err(P({}, { b: 2.0 })).some(([pth, de]) => pth === 'trench.abut.b' && /überlappen/.test(de)), 'b_F > a: Fundamente überlappen');
    check(err(P({ kMode: 'k', kah: 0.3 })).some(([pth]) => pth === 'trench.abut.deltaMode'), 'K_ah direkt, δ aus φ: Fehler an der Sohlreibung');
    check(err(P({ kMode: 'k', kah: 0.3 }, { deltaMode: 'input', delta: 30 })).length === 0, 'K_ah direkt mit δ eingegeben: ohne Fehler');
    check(T({ layout: 'pit', wall: 'box' }).wall === 'sheet', 'Baugrube: Verbaubox nicht wählbar (auf Dielen)');
    check(T({ layout: 'xyz' }).layout === 'trench', 'unbekannter Querschnitt: Graben');
    // Texte, Ergebnis, Skizzen in beiden Sprachen
    for (const lng of ['de', 'en']) {
      setLanguage(lng, { store: false });
      for (const extra of [{}, { levels: [0.6, 1.9], wall: 'soldier', foot: 'fixed', post: { family: 'HEB', profile: 'HEB 160', spacing: 1.5 } }]) {
        const m = normalizeModel(merge(defaultModel(), { mode: 'trench' }));
        m.trench = P(extra, extra.wall ? { passive: true, l: 1.0 } : {});
        const all = computeAll(m);
        const tag = `${extra.wall || 'sheet'} (${lng})`;
        check(all.issues.length === 0 && all.trench && all.trench.pit, `${tag}: gerechnet`);
        if (!all.trench) continue;
        const sol = trenchSolution(m, all.trench, { explain: true });
        const sum = trenchSummaryHtml(m, all.trench);
        const msg = trenchMessages(m, all.trench);
        const figs = [trenchSectionFigure(m, all.trench), trenchWallFigure(m, all.trench), trenchWalerFigure(m, all.trench), trenchFrontFigure(m, all.trench)];
        check(!/NaN|undefined|Infinity/.test(sol + sum + msg.map((x) => x.text).join('') + figs.join('')), `${tag}: keine leeren Werte`);
        check((lng === 'de' ? /Schrägsteifen/ : /Rakers/).test(sol) && (lng === 'de' ? /Widerlager: Gleiten/ : /Abutment: sliding/).test(sol) && (lng === 'de' ? /Widerlager: Sohldruck/ : /Abutment: bearing pressure/).test(sol), `${tag}: Lösungsweg mit Steifen, Gleiten und Sohldruck`);
        check(!/Spriess \(|Strut \(/.test(sum) && (lng === 'de' ? /Schrägsteife \(Knicken\)/ : /Raker \(buckling\)/).test(sum) && (lng === 'de' ? /Widerlager \(Gleiten\)/ : /Abutment \(sliding\)/).test(sum), `${tag}: Ergebnis mit Steife und Widerlager, ohne Spriess`);
        check(msg.some((x) => (lng === 'de' ? /EAB/ : /EAB/).test(x.text)) && msg.some((x) => (lng === 'de' ? /Nicht nachgewiesen/ : /Not checked/).test(x.text)), `${tag}: Hinweis Lastfigur und nicht Nachgewiesenes`);
        const sec = figs[0];
        check((sec.match(/class="sk-conc"/g) || []).length === all.trench.levels.length && (sec.match(/<g transform="rotate\(/g) || []).length === all.trench.levels.length && /sk-moment-hatch/.test(sec), `${tag}: Schnitt mit ${all.trench.levels.length} Fundament(en), ${all.trench.levels.length} Steife(n), Erddruck`);
        check(/stroke-dasharray="6 4"/.test(sec) && (lng === 'de' ? /Lagerfläche/ : /bearing face/).test(sol), `${tag}: Berme gestrichelt, Lagerfläche im Lösungsweg`);
        if (all.trench.levels.length > 1) check((lng === 'de' ? /Fundament A/ : /Footing A/).test(sum) && (lng === 'de' ? /Fundament B/ : /Footing B/).test(sum), `${tag}: Ergebnis mit beiden Fundamenten`);
        const wN = Number((sec.match(/viewBox="0 0 ([\d.]+)/) || [])[1]);
        check(wN > 300 && wN < 1100, `${tag}: Breite der Skizze ${wN}`);
        const cards = cardsHtml(m);
        check(/data-path="trench\.abut\.l"/.test(cards) && /data-path="trench\.rake\.alpha"/.test(cards) && !/data-path="trench\.strut\.alpha"/.test(cards) && !/value="box"/.test(cards), `${tag}: Eingabe mit Widerlager und Steifenneigung, ohne Spriessneigung und Verbaubox`);
      }
    }
    setLanguage('de', { store: false });
    // gleicher Höhenmassstab wie die Wand daneben
    const mf = normalizeModel(merge(defaultModel(), { mode: 'trench' }));
    mf.trench = P();
    const fr = trenchFrame(mf.trench);
    const geoF = rakerGeometry(mf.trench, mf.trench.levels);
    check(fr.k * (geoF.cMax + 2.2 + 0.3) <= 250 + 1e-6, 'Massstab: Fundamente und Abstand passen waagrecht in 250 px');
    const wPit = Number(/viewBox="0 0 ([\d.]+)/.exec(trenchSectionFigure(mf, computeAll(mf).trench))[1]);
    check(wPit <= 620, `Schnitt der Baugrube höchstens 620 breit wie der Graben (figRow: 0.75 · Breite muss in die Zelle), hier ${wPit}`);
    const src = sourcesHtml();
    check(/help\.autodesk\.com/.test(src) && /help\.scia\.net/.test(src), 'Quellen: Gleiten nach EN 1997-1, 6.5.3 (Autodesk), Erdwiderstand null (SCIA)');
    // Beispiel mit eigenen Zahlen
    const ex = EXAMPLES.find((e) => e.id === 'trench-pit');
    const me = exampleModel(ex);
    const ae = computeAll(me);
    const ok = ae.issues.length === 0 && ae.trench && ae.trench.pit;
    check(ok && ae.trench.abut.slide.eta < 1 && ae.trench.abut.bear.eta < 1 && ae.trench.strut.eta < 1, `Beispiel Baugrube: ohne Eingabefehler, Gleiten η ${ok ? fixed(ae.trench.abut.slide.eta, 2) : '–'}, Sohldruck η ${ok ? fixed(ae.trench.abut.bear.eta, 2) : '–'}`);
    // Graben bleibt wie vorher
    const rt = computeTrench(T());
    check(!rt.pit && rt.abut === undefined, 'Graben: ohne Widerlager');
  }));

  // ---------- Spriess mit Herstellerlast (trench-struts.js, 14.12.2026): Kanalstrebe und Deckenstütze ----------
  groups.push(group('Graben: Kanalstrebe (Gebrauchslast) und Deckenstütze (nicht zugelassen)', (check, eqv) => {
    // Katalog: Schake „Perfekt“, Anleitung S. 2, 12 Grössen
    const cs = (n) => channelStrut(`Perfekt ${n}`);
    check(CHANNEL_STRUTS.length === 12 && CHANNEL_STRUTS.every((x) => x.L[0] < x.L[1] && x.F.every((v) => v > 0) && x.Fzul === Math.min(...x.F) && x.g > 0 && x.doc === 'schake' && x.page === 2), 'Kanalstreben: 12 Grössen mit Bereich, zwei Lasten, F_zul = kleinere, Gewicht, Quelle S. 2');
    check(new Set(CHANNEL_STRUTS.map((x) => x.name)).size === 12 && CHANNEL_STRUTS.every((x) => /^Perfekt Ø(32|48|60) Gr\. \d+a?$/.test(x.name)), 'Kanalstreben: eindeutige Namen „Perfekt Ø… Gr. …“');
    const p32 = cs('Ø32 Gr. 1');
    const p48 = cs('Ø48 Gr. 3');
    const p60 = cs('Ø60 Gr. 4');
    check(p32 && p32.L[0] === 0.5 && p32.L[1] === 0.8 && p32.F[0] === 39.9 && p32.F[1] === 37.2 && p32.g === 5.2, 'Ø32 Gr. 1: 0.50–0.80 m, 39.9 → 37.2 kN, 5.2 kg');
    check(p48 && p48.L[0] === 1.2 && p48.L[1] === 2.1 && p48.F[0] === 60.1 && p48.F[1] === 51.7 && p48.g === 13, 'Ø48 Gr. 3: 1.20–2.10 m, 60.1 → 51.7 kN, 13 kg');
    check(p60 && p60.L[0] === 2.4 && p60.L[1] === 3.0 && p60.F[0] === 80.8 && p60.F[1] === 75.3 && p60.g === 26, 'Ø60 Gr. 4: 2.40–3.00 m, 80.8 → 75.3 kN, 26 kg');
    check(cs('Ø60 Gr. 1').Fzul === 100 && CHANNEL_RANGE[0] === 0.5 && CHANNEL_RANGE[1] === 3.0, 'Ø60 Gr. 1 konstant 100 kN; Bereich aller Grössen 0.50–3.00 m');
    check(Object.values(STRUT_DOCS).every((d) => /^https:\/\/[^ ]+$/.test(d.url) && docLabel(d).length > 10 && (d.stand || d.retrieved || /:\d{4}-\d{2} /.test(nm(d.name)))), 'Quellen der Spriesse mit https-Adresse, Name und Stand (oder Datum im Namen)');
    check(SLAB_PROPS.length >= 4 && SLAB_PROPS.every((p) => STRUT_DOCS[p.doc] && p.page > 0 && p.quote.text.length > 10 && (p.quote.lang === 'de' ? p.quote.en : p.quote.de)), 'Deckenstützen: je Fundstelle mit Seite und Zitat samt Übersetzung');
    check(STRUT_FAMILIES.includes('KS') && STRUT_FAMILIES.includes('PROP') && !ROLLED_STRUT_FAMILIES.includes('KS'), 'Reihen KS und PROP, nicht unter den Walzprofilen');
    // Länge von Longarine zu Longarine
    const G = (strut = {}, extra = {}) => T({ h: 2.5, levels: [0.5, 1.8], waler: { profile: 'HEB 120', a: 1.2, n: 3 }, strut: { family: 'KS', profile: 'Perfekt Ø48 Gr. 3', ...strut }, ...extra });
    eqv(strutLength(G()), 1.8 - 2 * 0.12, 'L = b − 2 · h_Longarine (HEB 120)');
    eqv(strutLength(G({ alpha: 10 })), 1.56 / Math.cos((10 * Math.PI) / 180), 'geneigt: L = (b − 2 · h_L) / cos α');
    const fits156 = channelsFor(1.56).map((x) => x.name).join(', ');
    check(fits156 === 'Perfekt Ø60 Gr. 2, Perfekt Ø48 Gr. 3, Perfekt Ø32 Gr. 4', `bei 1.56 m passen drei Grössen, die stärkste zuerst (${fits156})`);
    // Rechnung: N wie beim Rohr, η = N / F_zul ohne γ_F, keine Knicklänge
    const t = G();
    const r = computeTrench(t);
    const rRor = computeTrench(G({ family: 'ROR', profile: 'ROR 159x4' }));
    eqv(r.strut.gov.strut.N, rRor.strut.gov.strut.N, 'Spriesskraft N wie beim Rohr');
    check(r.strut.kind === 'channel' && near(r.strut.L, 1.56) && r.strut.res.Fzul === 51.7, `Kanalstrebe Ø48 Gr. 3 bei L = 1.56 m: F_zul = 51.7 kN (${r.strut.res.Fzul})`);
    eqv(r.strut.eta, r.strut.gov.strut.N / 51.7, 'η = N / F_zul');
    eqv(computeTrench(G({}, { gammaF: 1.35 })).strut.eta, r.strut.eta, 'η hängt nicht von γ_F ab (Gebrauchslast)');
    check(r.strut.best && r.strut.best.name === 'Perfekt Ø48 Gr. 3', `leichteste passende: Ø48 Gr. 3 (13 kg) vor Ø60 Gr. 2 (${r.strut.best && r.strut.best.name})`);
    check(issuesOf(t).length === 0, `Ø48 Gr. 3 passt bei 1.56 m: keine Eingabefehler (${issuesOf(t).join(', ')})`);
    // zu grosse Kraft: keine Grösse reicht
    const big = computeTrench(G({}, { h: 4.2, levels: [0.8, 2.8], waler: { profile: 'HEB 120', a: 2, n: 3 } }));
    check(big.strut.eta > 1 && big.strut.best === null, `grosse Kraft (N = ${fixed(big.strut.gov.strut.N, 1)} kN): η > 1, keine Grösse reicht`);
    // Eingabefehler: Grösse passt nicht zur Länge, keine passt
    const msgs = (tt) => { const out = []; validateTrench(tt, (ok, path, de) => { if (!ok) out.push(`${path}: ${de}`); }); return out.join(' | '); };
    const wrong = msgs(G({ profile: 'Perfekt Ø32 Gr. 1' }));
    check(/trench\.strut\.profile: Kanalstrebe Perfekt Ø32 Gr\. 1 passt nicht: L = b − 2 · h_L = 1\.56 m/.test(wrong) && /Passend: Perfekt Ø60 Gr\. 2/.test(wrong), `falsche Grösse: Meldung mit Länge und passenden Grössen (${wrong})`);
    const none = msgs(G({}, { width: 4 }));
    check(/Keine Kanalstrebe passt: L = b − 2 · h_L = 3\.76 m/.test(none), `zu breit: keine Kanalstrebe passt (${none})`);
    const tilted = msgs(G({ alpha: 8, profile: 'Perfekt Ø60 Gr. 3' }));
    check(/\(b − 2 · h_L\) \/ cos α = 1\.58 m/.test(tilted), `geneigt: Länge / cos α in der Meldung (${tilted})`);
    // Auswahl: Wechsel auf die Reihe KS nimmt die stärkste passende Grösse, Baugrube nur Rohr und Walzprofil
    const sw = T({ h: 2.5, levels: [0.5, 1.8], waler: { profile: 'HEB 120' }, strut: { family: 'KS', profile: 'ROR 159x4' } });
    check(sw.strut.profile === 'Perfekt Ø60 Gr. 2', `Wechsel auf Kanalstrebe: passende Grösse gewählt (${sw.strut.profile})`);
    const pit = T({ layout: 'pit', strut: { family: 'KS', profile: 'Perfekt Ø48 Gr. 3' } });
    check(pit.strut.family === 'ROR' && pit.strut.profile === 'ROR 159x4', `Baugrube: Kanalstrebe wird Rohr (${pit.strut.family} ${pit.strut.profile})`);
    check(T({ layout: 'pit', strut: { family: 'PROP', profile: 'PERI PEP Ergo' } }).strut.family === 'ROR', 'Baugrube: Deckenstütze wird Rohr');
    // Texte: Lösungsweg, Kurzergebnis, Hinweise, Quellen (DE und EN)
    const m = { mode: 'trench', trench: t };
    const sol = trenchSolution(m, r);
    check(/Kanalstrebe: Gebrauchslast aus der Typprüfung/.test(sol) && /F_\{\\text\{zul\}\} = \\min\(60\.1;\\ 51\.7\)/.test(sol) && /DIN 4124:1981, 9\.4\.4/.test(sol) && /bobbie\.de/.test(sol) === false && /S\. 2/.test(sol), 'Lösungsweg: Gebrauchslast, F_zul = min(60.1; 51.7), DIN 4124 9.4.4, Fundstelle mit Seite');
    check(!/N_\{K,Rd\}|\\lambda_K/.test(sol.slice(sol.indexOf('Kanalstrebe: Gebrauchslast'))), 'Lösungsweg Kanalstrebe: kein Knicknachweis aus Profilwerten');
    // schwerere Grösse gewählt: Vorschlag der leichtesten mit ihrem Bereich (14.12.: las die Länge statt des Bereichs)
    const t60 = G({ profile: 'Perfekt Ø60 Gr. 2' });
    const sol60 = trenchSolution({ mode: 'trench', trench: t60 }, computeTrench(t60));
    check(/Leichteste passende Kanalstrebe: Perfekt Ø48 Gr\. 3 \(1\.20–2\.10 m, F<sub>zul<\/sub> = 51\.7 kN, 13\.0 kg\)/.test(sol60), 'Ø60 Gr. 2 gewählt: Vorschlag Ø48 Gr. 3 mit Bereich, F_zul und Gewicht');
    check(/1\.20 \\le L = 1\.56 \\le 2\.10/.test(sol), 'Lösungsweg: Länge im Bereich der Grösse');
    const sum = trenchSummaryHtml(m, r);
    check(/Kanalstrebe \(Gebrauchslast\)/.test(sum) && /F<sub>zul<\/sub> = 51\.7 kN/.test(sum) && /Spriesskraft \(ohne γ<sub>F<\/sub>\)/.test(sum), 'Kurzergebnis: Nachweis Gebrauchslast, F_zul, Kraft ohne γ_F');
    check(trenchMessages(m, r).some((x) => x.kind === 'note' && /Spindeln abwechselnd rechts und links/.test(x.text)), 'Hinweis: Einbau nach der Anleitung (Spindeln abwechselnd)');
    const srcs = trenchSourceItems().join(' ');
    check(/bobbie\.de\/media\/uattachments\/260\/SCHA20211/.test(srcs) && /Z-8\.311-905/.test(srcs) && /Z-8\.311-1007/.test(srcs) && /peri\.pt/.test(srcs), 'Quellen: Schake-Anleitung, Zulassungen Doka und Hünnebeck, PERI');
    setLanguage('en', { store: false });
    const solEn = trenchSolution(m, r);
    const sumEn = trenchSummaryHtml(m, r);
    setLanguage('de', { store: false });
    check(/trench strut: working load from the type test/.test(solEn) && /working load already contains the safety/.test(solEn) && /Trench strut \(working load\)/.test(sumEn) && !/Gebrauchslast|Kanalstrebe:/.test(solEn.replace(/Kanalstreben „Perfekt“[^)]*\)/g, '')), 'Englisch: Lösungsweg und Kurzergebnis übersetzt');
    // Deckenstütze: gerechnet wird alles ausser dem Spriess, der Spriess ist „nicht zugelassen“
    const tp = G({ family: 'PROP', profile: 'Doka Eurex 20 top' });
    const rp = computeTrench(tp);
    check(rp.ok && rp.strut.kind === 'prop' && rp.strut.eta === Infinity && rp.strut.best === null && issuesOf(tp).length === 0, 'Deckenstütze: keine Eingabefehler, η = ∞, kein Vorschlag');
    eqv(rp.waler.gov.waler.M, r.waler.gov.waler.M, 'Deckenstütze: Wand und Longarine wie sonst gerechnet');
    const mp = { mode: 'trench', trench: tp };
    const solP = trenchSolution(mp, rp);
    check(/Deckenstütze: als Spriess nicht zugelassen/.test(solP) && /„lotrecht stehend unter lotrechten Lasten“/.test(solP) && /„Nur lotrechter Einsatz gestattet“/.test(solP) && /S\. 14/.test(solP), 'Lösungsweg Deckenstütze: Zitat aus Zulassung und Anwenderinformation mit Seite');
    const sumP = trenchSummaryHtml(mp, rp);
    check(/waagrecht nicht zugelassen/.test(sumP) && /Deckenstütze/.test(sumP), 'Kurzergebnis: Spriess „waagrecht nicht zugelassen“');
    check(trenchMessages(mp, rp).some((x) => x.kind === 'warn' && /nur lotrecht zugelassen/.test(x.text)), 'Warnung: Deckenstützen nur lotrecht zugelassen');
    const tq = G({ family: 'PROP', profile: 'PERI PEP Ergo' });
    const solQ = trenchSolution({ mode: 'trench', trench: tq }, computeTrench(tq));
    check(/„not suitable for a planned transfer of horizontal loads“ \(für eine planmässige Übertragung waagrechter Lasten nicht geeignet\)/.test(solQ), 'PERI: englisches Zitat mit deutscher Übersetzung');
    // Skizzen: Kanalstrebe mit Gelenken und Gewinde, Deckenstütze rot schraffiert; keine NaN
    const fig = trenchSectionFigure(m, r);
    const figP = trenchSectionFigure(mp, rp);
    const figT = (() => { const tt = G({ alpha: 8, profile: 'Perfekt Ø60 Gr. 2' }); return trenchSectionFigure({ mode: 'trench', trench: tt }, computeTrench(tt)); })();
    check(!/NaN|undefined/.test(fig + figP + figT + trenchFrontFigure(m, r) + trenchFrontFigure(mp, rp)), 'Skizzen Kanalstrebe, Deckenstütze, geneigt und Ansicht: ohne NaN');
    check((fig.match(/class="sk-pin"/g) || []).length >= 4 && /Perfekt Ø48 Gr\. 3/.test(fig) && !/sk-not-approved/.test(fig), 'Skizze Kanalstrebe: gelenkige Köpfe je Lage, Name');
    check(/sk-not-approved/.test(figP) && /nicht zugelassen/.test(figP), 'Skizze Deckenstütze: rot schraffiert, „nicht zugelassen“');
    check(/rotate\(/.test(figT), 'Skizze geneigte Kanalstrebe: gedreht');
    // Eingabe: Grösse statt Profil, kein Knick-Haken; Baugrube: KS und PROP ausgegraut
    const cards = cardsHtml(m);
    check(/id="f-trench-channelSize"/.test(cards) && !/id="f-trench-strut-buckling"/.test(cards) && !/id="f-trench-strut-profile"/.test(cards), 'Eingabe Kanalstrebe: Auswahl der Grösse, kein Knicknachweis');
    check(/id="f-trench-propType"/.test(cardsHtml(mp)), 'Eingabe Deckenstütze: Auswahl der Stütze');
    const pitCards = cardsHtml({ ...defaultModel(), mode: 'trench', trench: T({ layout: 'pit' }) });
    check(/<option value="KS"[^>]*disabled/.test(pitCards) && /<option value="PROP"[^>]*disabled/.test(pitCards) && /<option value="ROR"(?![^>]*disabled)/.test(pitCards), 'Baugrube: Kanalstrebe und Deckenstütze ausgegraut');
    // Datei und Link: Reihe und Grösse bleiben erhalten
    const dm = { ...defaultModel(), mode: 'trench', trench: G() };
    const back = fromLink(toLink(dm));
    check(back && back.trench.strut.family === 'KS' && back.trench.strut.profile === 'Perfekt Ø48 Gr. 3', 'Link: Kanalstrebe Ø48 Gr. 3 bleibt erhalten');
  }));

  // ---------- Stützbock: Verankerung wie in den Unterlagen der Hersteller (Prüfung 14.12.2026) ----------
  // Doka, PERI, MEVA: Anker unter 45°; Hünnebeck: SB-Ankerlager 35° bis 55°; senkrecht zeigt keine Unterlage und
  // ist ganz entfernt (Nutzer 14.12.2026: Schaler wies H dafür nicht nach)
  groups.push(group('Stützbock: Verankerung immer schräg (Hersteller 45°, Hünnebeck 35° bis 55°, kein senkrechter Anker)', (check) => {
    const base = () => normalizeModel(exampleModel(EXAMPLES.find((e) => e.id === 'single-brace')));
    const withFrame = (fr, extra = {}) => {
      const x = base();
      x.system.brace.frame = fr;
      syncCatalog(x, 'system.brace.frame');
      Object.assign(x.system.brace, extra);
      return normalizeModel(x);
    };
    const ids = Object.keys(BRACE_FRAMES);
    check(ids.every((id) => BRACE_FRAMES[id].angle === 45), 'alle Böcke im Katalog: Anker unter 45°');
    check(ids.every((id) => (id.startsWith('hb-') ? JSON.stringify(BRACE_FRAMES[id].angles) === '[35,55]' : !BRACE_FRAMES[id].angles)), 'Neigungsbereich nur bei Hünnebeck (35° bis 55°, SB-Ankerlager)');
    // Katalogbock mit „senkrecht“ (alter Link, alte Datei): wird schräg unter 45°
    for (const id of ['peri-sb-bc', 'doka-variabel-b', 'meva-stb300plus', 'doka-al']) {
      if (!BRACE_FRAMES[id]) continue;
      const x = withFrame(id, { anchorMode: 'vertical', anchorAngle: 60 });
      check(x.system.brace.anchorMode === undefined && x.system.brace.anchorAngle === 45, `${id}: senkrecht bzw. 60° wird schräg unter 45°`);
      const back = fromLink(toLink(x));
      check(back.system.brace.anchorMode === undefined && back.system.brace.anchorAngle === 45 && computeAll(back).fw?.brace?.anchor.phi !== 90, `${id}: Link bleibt bei 45°`);
    }
    const pv = base();
    pv.system.brace.frame = 'peri-sb-bc';
    syncCatalog(pv, 'system.brace.frame');
    pv.system.brace.anchorMode = 'vertical';
    const pvLink = fromLink(toLink(pv));
    check(pvLink.system.brace.anchorMode === undefined && computeAll(pvLink).fw.brace.anchor.phi === 45, 'PERI SB-B + SB-C senkrecht im Link: beim Laden schräg unter 45°');
    // Hünnebeck: 35° bis 55° wählbar, ausserhalb Fehler, senkrecht nicht
    const h40 = withFrame('hb-sb500', { anchorAngle: 40 });
    const a40 = computeAll(h40);
    check(h40.system.brace.anchorAngle === 40 && validate(h40).length === 0 && a40.fw && a40.fw.brace.anchor.phi === 40, 'Hünnebeck 500: 40° zulässig und gerechnet');
    check(validate(withFrame('hb-sb325', { anchorAngle: 60 })).some((x) => x.path === 'system.brace.anchorAngle'), 'Hünnebeck 325: 60° ausserhalb 35° bis 55° → Fehler');
    check(validate(withFrame('hb-sb500', { anchorAngle: 30 })).some((x) => x.path === 'system.brace.anchorAngle'), 'Hünnebeck 500: 30° → Fehler');
    check(withFrame('hb-sb500u', { anchorMode: 'vertical' }).system.brace.anchorMode === undefined, 'Hünnebeck: senkrecht wird schräg');
    check(withFrame('hb-sb325', { anchorAngle: 50 }).system.brace.anchorAngle === 50 && withFrame('hb-sb325').system.brace.anchorAngle === 45, 'Hünnebeck: Neigung bleibt, beim Wechsel des Bocks 45°');
    // eigener Bock: auch schräg (alter Link mit senkrecht lädt mit der eingegebenen Neigung)
    const own = withFrame('custom', { anchorMode: 'vertical', anchorAngle: 50 });
    const ownAll = computeAll(own);
    check(own.system.brace.anchorMode === undefined && ownAll.issues.length === 0 && ownAll.fw.brace.anchor.phi === 50 && !messages(own, ownAll).some((x) => /senkrecht/.test(x.text)), 'eigener Bock: senkrecht gibt es nicht mehr, Anker schräg mit eingegebener Neigung');
    // Eingabe: keine Wahl senkrecht/schräg mehr, Neigung beim eigenen Bock und bei Hünnebeck
    const has = (m, key) => partsHtml(m).includes(`id="p-system-brace-${key}"`);
    const dk = withFrame('doka-variabel-b');
    check(!has(dk, 'anchorMode') && !has(dk, 'anchorAngle'), 'Doka: keine Wahl der Verankerung (45° fest)');
    check(!has(h40, 'anchorMode') && has(h40, 'anchorAngle'), 'Hünnebeck: Neigung wählbar, senkrecht nicht');
    check(!has(own, 'anchorMode') && has(own, 'anchorAngle') && !/senkrecht \(nur Zug\)/.test(partsHtml(own)), 'eigener Bock: keine Wahl senkrecht, Neigung wählbar');
    // Lösungsweg nennt die Neigung des Herstellers
    const solOf = (m) => pressureSolution(m, computeAll(m).fw);
    check(/Neigung nach der Unterlage des Herstellers: Die Anker werden unter 45° eingebaut/.test(solOf(dk)) && /über 20 %/.test(solOf(dk)), 'Lösungsweg Doka: 45° nach Unterlage, steiler über 20 % mehr');
    check(/35° bis 55° zulässig/.test(solOf(h40)), 'Lösungsweg Hünnebeck: 35° bis 55°');
    check(!/Neigung nach der Unterlage/.test(solOf(withFrame('custom'))) && /Warum schräg: Ein senkrechter Anker nähme nur den Zug Z auf/.test(solOf(withFrame('custom'))), 'Lösungsweg eigener Bock: ohne Herstellerhinweis, mit „Warum schräg“');
    check(EXAMPLES.every((ex) => { const em = normalizeModel(exampleModel(ex)); return em.system.brace.anchorMode === undefined; }) && defaultModel().system.brace.anchorMode === undefined, 'Beispiele und Vorgabe ohne Feld anchorMode');
    setLanguage('en', { store: false });
    const solEn = solOf(dk);
    setLanguage('de', { store: false });
    check(/installed at 45°/.test(solEn), 'Lösungsweg Englisch');
    check(/Anker im Winkel 45° einbauen/.test(sourcesHtml(dk)) && /35° bis 55°/.test(sourcesHtml(dk)), 'Quellen: Neigung der Anker je Hersteller');
    // Skizze: Katalogbock zeichnet den Anker schräg
    const fig = pressureFigure(dk, computeAll(dk).fw);
    check(/sk-anchor-set/.test(fig) && !/NaN/.test(fig), 'Skizze Doka: Anker gezeichnet, ohne NaN');
  }));

  // ---------- Holzspriess (Phase 2, 14.12.2026): Rundholz und Kantholz C24, Knicken nach EN 1995-1-1, 6.3.2 ----------
  groups.push(group('Graben: Holzspriess (Rundholz, Kantholz C24, Knicken nach EN 1995-1-1)', (check, eqv) => {
    check(TIMBER.grade === 'C24' && TIMBER.fc0k === 21 && TIMBER.E005 === 7400 && TIMBER.rhoMean === 420, 'C24 nach Blaß/Sandhaas Tab. B6-2: f_c,0,k = 21, E_0,05 = 7400 N/mm², ρ_mean = 420 kg/m³');
    check(TIMBER.kmod === 0.65 && TIMBER.gammaM === 1.3 && TIMBER.betaC === 0.2, 'k_mod = 0.65 (NKL 3, mittel, Tab. C1-4), γ_M = 1.3 (Tab. C1-3), β_c = 0.2 (Abschnitt D2)');
    check(TIMBER_STRUTS.length === 11 && TIMBER_STRUTS.every((x) => x.A > 0 && x.i > 0 && x.g > 0) && new Set(TIMBER_STRUTS.map((x) => x.name)).size === 11, '11 Querschnitte Rundholz Ø10–20 und Kantholz 10/10–20/20');
    const r10 = timberStrut('Rundholz Ø10');
    eqv(r10.A, (Math.PI * 100 ** 2) / 4, 'Rundholz Ø10: A = π · d² / 4');
    eqv(r10.i, 25, 'Rundholz: i = d / 4');
    eqv(timberStrut('Kantholz 12/12').i, 120 / Math.sqrt(12), 'Kantholz: i = b / √12');
    // Handrechnung Rundholz Ø10 bei l_K = 1.65 m
    const x = timberResistance('Rundholz Ø10', 1.65);
    const lr = (66 / Math.PI) * Math.sqrt(21 / 7400);
    const kk = 0.5 * (1 + 0.2 * (lr - 0.3) + lr ** 2);
    eqv(x.lambda, 66, 'λ = 1650 / 25 = 66');
    eqv(x.lamRel, lr, 'λ_rel = λ / π · √(f_c,0,k / E_0,05)');
    eqv(x.kc, 1 / (kk + Math.sqrt(kk ** 2 - lr ** 2)), 'k_c = 1 / (k + √(k² − λ_rel²))');
    eqv(x.fc0d, 10.5, 'f_c,0,d = 0.65 · 21 / 1.3 = 10.5 N/mm²');
    check(Math.abs(x.NRd - 49.6) < 0.1, `N_Rd = k_c · f_c,0,d · A ≈ 49.6 kN (${fixed(x.NRd, 2)})`);
    check(timberResistance('Kantholz 20/20', 0.4).kc === 1, 'gedrungen (λ_rel ≤ 0.3): k_c = 1');
    // Kontrolle mit dem Normverbau DIN 4124:1981 Tab. 3: N_Rd / 1.5 innerhalb ±15 % der zulässigen Steifenkraft
    const din = DIN4124_ROUND10.map(([sk, P]) => timberResistance('Rundholz Ø10', sk).NRd / 1.5 / P);
    check(DIN4124_ROUND10.length === 5 && din.every((q) => q > 0.85 && q < 1.15), `DIN 4124 Tab. 3, Rundholz Ø10: N_Rd / 1.5 ≈ P (${din.map((q) => fixed(q, 2)).join(', ')})`);
    // Rechnung im Graben
    const G = (strut = {}, extra = {}) => T({ h: 2.5, levels: [0.5, 1.8], waler: { profile: 'HEB 120', a: 1.2, n: 3 }, strut: { family: 'HOLZ', profile: 'Rundholz Ø12', ...strut }, ...extra });
    const t = G();
    const r = computeTrench(t);
    check(r.strut.kind === 'timber' && near(r.strut.Lk, 1.8) && r.strut.buckling, 'Holz: Knicken immer, l_K = b (leer)');
    eqv(r.strut.Nd, computeTrench(G({ family: 'ROR', profile: 'ROR 159x4' })).strut.Nd, 'N_d wie beim Rohr');
    eqv(r.strut.eta, r.strut.Nd / timberResistance('Rundholz Ø12', 1.8).NRd, 'η = N_d / N_Rd');
    check(r.strut.best && r.strut.best.name === 'Rundholz Ø12', `leichtestes passendes Rundholz: Ø12 (Ø10 reicht nicht) (${r.strut.best && r.strut.best.name})`);
    const rk = computeTrench(G({ profile: 'Kantholz 16/16' }));
    check(rk.strut.best && rk.strut.best.name === 'Kantholz 10/10', `Vorschlag in gleicher Form: Kantholz 10/10 (${rk.strut.best && rk.strut.best.name})`);
    eqv(computeTrench(G({ lk: 1.2 })).strut.Lk, 1.2, 'eingegebene Knicklänge zählt');
    eqv(computeTrench(G({ alpha: 8 })).strut.Lk, 1.8 / Math.cos((8 * Math.PI) / 180), 'geneigt: l_K = b / cos α');
    check(issuesOf(t).length === 0, `Rundholz Ø12: keine Eingabefehler (${issuesOf(t).join(', ')})`);
    check(issuesOf(G({ lk: 0 })).includes('trench.strut.lk'), 'Knicklänge 0: Eingabefehler');
    check(T({ strut: { family: 'HOLZ', profile: 'ROR 159x4' } }).strut.profile === 'Rundholz Ø10', 'Wechsel auf Holz: erster Querschnitt');
    check(T({ layout: 'pit', strut: { family: 'HOLZ', profile: 'Rundholz Ø12' } }).strut.family === 'ROR', 'Baugrube: Holz wird Rohr');
    // Texte
    const m = { mode: 'trench', trench: t };
    const sol = trenchSolution(m, r);
    check(/Holz: Druck mit Knicken nach EN 1995-1-1/.test(sol) && /k_c = \\dfrac\{1\}\{k \+ \\sqrt\{k\^2 - \\lambda_\{rel\}\^2\}\}/.test(sol) && /N_\{Rd\} = k_c \\cdot f_\{c,0,d\} \\cdot A/.test(sol), 'Lösungsweg: λ_rel, k_c und N_Rd mit Zahlen');
    check(/Tab\. B6-2/.test(sol) && /Tab\. C1-4/.test(sol) && /Tab\. C1-3/.test(sol) && /Abschnitt D2/.test(sol) && /ISBN 978-3-7315-0512-9/.test(sol), 'Lösungsweg: Fundstellen im KIT-Lehrbuch');
    check(/f<sub>c,0,k<\/sub> = 21/.test(sol), 'Lösungsweg: f_c,0,k ganz tiefgestellt');
    check(/DIN 4124:1981, Tab\. 3/.test(sol) && /33\.1 kN/.test(sol), 'Lösungsweg Rundholz: Kontrolle mit DIN 4124 Tab. 3 (Ø10 bei 1.65 m: 33.1 kN)');
    const sum = trenchSummaryHtml(m, r);
    check(/Holzspriess \(Knicken\)/.test(sum) && /C24/.test(sum), 'Kurzergebnis: Holzspriess (Knicken), C24');
    const srcs = trenchSourceItems().join(' ');
    check(/publikationen\.bibliothek\.kit\.edu\/1000054023/.test(srcs) && /docs\.bentley\.com/.test(srcs) && /4124a\.htm/.test(srcs), 'Quellen: KIT-Lehrbuch, STAAD-Hilfe, DIN 4124 Tab. 3');
    setLanguage('en', { store: false });
    const solEn = trenchSolution(m, r);
    const sumEn = trenchSummaryHtml(m, r);
    setLanguage('de', { store: false });
    check(/timber: compression with buckling/.test(solEn) && /Round timber Ø12/.test(solEn) && /Timber strut \(buckling\)/.test(sumEn) && !/Gewählt|Holzspriess/.test(solEn + sumEn), 'Englisch: Lösungsweg und Kurzergebnis übersetzt');
    // Skizzen und Eingabe
    const tk = G({ profile: 'Kantholz 12/12', alpha: 6 });
    const mk = { mode: 'trench', trench: tk };
    const rk2 = computeTrench(tk);
    const figs = [trenchSectionFigure(m, r), trenchFrontFigure(m, r), trenchSectionFigure(mk, rk2), trenchFrontFigure(mk, rk2)];
    check(!/NaN|undefined/.test(figs.join('')), 'Skizzen Rundholz und Kantholz (geneigt): ohne NaN');
    check(/Holzspriess Rundholz Ø12 cm · C24|>Rundholz Ø12</.test(figs[0]) && /<circle[^>]*sk-wood|sk-wood[^>]*<circle|class="sk-wood"[^>]*cx=/.test(figs[1]), 'Skizze: Beschriftung (lang oder kurz), Ansicht mit Rundholz im Schnitt');
    const cards = cardsHtml({ ...defaultModel(), mode: 'trench', trench: t });
    check(/id="f-trench-timberSize"/.test(cards) && /id="f-trench-strut-lk"/.test(cards) && !/id="f-trench-strut-buckling"/.test(cards), 'Eingabe Holz: Querschnitt und Knicklänge, kein Haken „Knicken“');
    const pitCards = cardsHtml({ ...defaultModel(), mode: 'trench', trench: T({ layout: 'pit' }) });
    check(/<option value="HOLZ"[^>]*disabled/.test(pitCards), 'Baugrube: Holz ausgegraut');
    const wedges = (figs[0].match(/class="sk-wedge"/g) || []).length;
    check(wedges === 2 * t.levels.length, `Skizze: je Lage ein Keilpaar am Spriessende (${wedges} Keile)`);
    const back = fromLink(toLink({ ...defaultModel(), mode: 'trench', trench: G({ profile: 'Kantholz 14/14' }) }));
    check(back && back.trench.strut.family === 'HOLZ' && back.trench.strut.profile === 'Kantholz 14/14', 'Link: Kantholz 14/14 bleibt erhalten');
  }));
  return groups;
}

// ---------- Prüfrunde 14.12.2026 (ohne Fable): je bestätigter Fund ein Test ----------

function round1412Groups() {
  const groups = [];
  const ex = (id, patch = {}) => normalizeModel(merge(exampleModel(EXAMPLES.find((e) => e.id === id)), patch));
  const paths = (m) => validate(m).map((x) => x.path);
  groups.push(group('Prüfrunde 14.12.: Eingabegrenzen (Wichte in t/m³, Obergrenzen)', (check) => {
    // R-A1/R-B2 (unsicher): Dichte in t/m³ statt Wichte in kN/m³ rechnete ohne Meldung zehnfach zu klein
    check(paths(ex('wall-din', { pressure: { gamma: 2.4 } })).includes('pressure.gamma'), 'Schalung: Wichte 2.4 (t/m³) → Fehler am Feld (vorher σ = 5.09 statt 53.00 kN/m²)');
    check(paths(ex('water-tank', { pressure: { liquid: { gamma: 1 } } })).includes('pressure.liquid.gamma'), 'Flüssigkeit: Wichte 1.0 → Fehler am Feld');
    check(paths(ex('buoy-water', { buoyancy: { gamma: 1 } })).includes('buoyancy.gamma'), 'Auftrieb: Wichte 1.0 → Fehler am Feld (vorher „keine Halterung nötig“, richtig F_res = +6.37 kN)');
    check(paths(ex('trench-sheets', { trench: { gamma: 2 } })).includes('trench.gamma'), 'Graben: Wichte 2.0 → Fehler am Feld (vorher e_ah = 7.67 statt 22.77 kN/m²)');
    check(['wall-din', 'water-tank', 'buoy-water', 'trench-sheets'].every((id) => validate(ex(id)).length === 0) && paths(ex('wall-din', { pressure: { gamma: 5 } })).length === 0 && paths(ex('trench-sheets', { trench: { gamma: 60 } })).length === 0, 'Grenzwerte 5 und 60 sowie alle Beispiele bleiben gültig');
    const g = validate(ex('wall-din', { pressure: { gamma: 2.4 } })).find((x) => x.path === 'pressure.gamma');
    check(g && /von 5 bis 60/.test(g.text) && /t\/m³ mal 10/.test(g.text), 'Meldung nennt Bereich und Umrechnung aus t/m³');
    // R-A3/R-B6: Obergrenzen gegen eine Null zu viel
    check(paths(ex('wall-members', { members: { waler: { fyk: 2350 } } })).includes('members.waler.fyk'), 'Streckgrenze 2350 → Fehler (vorher η_M 0.052 statt 0.524)');
    check(paths(ex('wall-members', { members: { wLimit: 40 } })).includes('members.wLimit'), 'Stichmass 40 mm → Fehler (Ebenheit sonst praktisch abgeschaltet)');
    check(paths(ex('wall-din', { pressure: { din: { useTemp: true, tPlace: 80 } } })).includes('pressure.din.tPlace') && paths(ex('wall-din', { pressure: { din: { useTemp: true, tPlace: -40 } } })).includes('pressure.din.tPlace'), 'Einbautemperatur 80 °C und −40 °C → Fehler');
    check(paths(ex('wall-es', { pressure: { es: { temp: 80 } } })).includes('pressure.es.temp'), 'Betontemperatur E/S 80 °C → Fehler');
    check(paths(ex('single-brace', { system: { brace: { frame: 'custom', b: 1e9 } } })).includes('system.brace.b'), 'Hebelarm des eigenen Bocks 10⁹ m → Fehler');
  }));
  groups.push(group('Prüfrunde 14.12.: Rechnung und Texte (je Fund ein Test)', (check) => {
    const sol = (m, a) => (a.trench ? trenchSolution(m, a.trench) : a.buoy ? buoyancySolution(m, a.buoy) : pressureSolution(m, a.fw));
    // Ä-3/Ä-4/Ä-5 (Änderungsprüfung 22.12.): Flüssigkeit am Bock heisst überall „Druck“; keine interne Kennung (RB2) in den
    // Quellen; EN-Quellen mit „edition/retrieved“ und Ziffern-Datum wie alle anderen
    {
      const lqB = ex('single-brace', { pressure: { method: 'liquid' } });
      const lqSol = sol(lqB, computeAll(lqB));
      check(/Druck bis p<sub>max<\/sub>/.test(lqSol) && !/Frischbetondruck bis p/.test(lqSol), 'Ä-3: Flüssigkeit am Bock – Notiz „Druck bis p_max“, nicht Frischbetondruck');
      const srcDe = trenchSourceItems().join('\n') + sourcesHtml();
      setLanguage('en', { store: false });
      const srcEn = trenchSourceItems().join('\n') + sourcesHtml();
      setLanguage('de', { store: false });
      check(![srcDe, srcEn].some((x) => /\((R[AB]|T[AB])\d+\)/.test(x)) && !/\b(accessed|as of) \d/.test(srcEn) && !/ch\. 2\.4 Frischbetondruck/.test(srcEn), 'Ä-4/Ä-5: Quellen ohne interne Kennung, EN-Datumsform einheitlich');
    }
    // Nr 1 (unsicher): Bock über p_max bzw. e_max des Herstellers blieb grün – eigener Fall v = 2.6 m/h
    const bOver = ex('single-brace', { pressure: { rate: { v: 2.6 } } });
    const aOver = computeAll(bOver);
    const sOver = summaryHtml(bOver, aOver);
    check(aOver.issues.length === 0 && aOver.fw.brace.limit && aOver.fw.brace.limit.eta > 1.2 && /d-head bad"><div class="d-head-title">Stützbock in den Grenzen des Herstellers/.test(sOver) && /schr-verdict bad/.test(sOver), `Bock über p_max: Nachweiszeile ✕ (η = ${fixed(aOver.fw.brace.limit.eta, 2)}), Kopf ✕`);
    check(/Grenzen des Herstellers für/.test(pressureSolution(bOver, aOver.fw)) && /Frischbetondruck am Bock/.test(pressureSolution(bOver, aOver.fw)), 'Lösungsweg zeigt σ_max / p_max am Bock mit Hinweis');
    const bOk = ex('single-brace');
    check(/d-head good"><div class="d-head-title">Stützbock in den Grenzen des Herstellers/.test(summaryHtml(bOk, computeAll(bOk))), 'Bock in den Grenzen: Zeile ✓');
    const bGiven = ex('single-brace', { system: { brace: { spacingMode: 'given', spacing: 1.45 } } });
    const aGiven = computeAll(bGiven);
    check(aGiven.fw.brace.limit.parts.some((x) => x.kind === 'e' && Math.abs(x.eta - 1.45) < 1e-9) && /schr-verdict bad/.test(summaryHtml(bGiven, aGiven)), 'vorgegebener Bockabstand 1.45 m > e_max 1.00 m: ✕');
    // Nr 7: Hinweis „Bockabstand begrenzt“ nennt e_max und den Wert aus den Ankern
    const lim = messages(bOk, computeAll(bOk)).find((x) => /Bockabstand auf e = /.test(x.text));
    check(lim && /e = 1\.00 m begrenzt/.test(lim.text) && /hätten e = 1\.05 m erlaubt/.test(lim.text), 'Hinweis „begrenzt“: e = 1.00 m, aus den Ankern 1.05 m');
    // Nr 4: sehr kleine Höhe stürzte ab
    const tiny = ex('wall-din', { pressure: { H: 0.05 } });
    let tinyOk = true;
    try { computeAll(tiny); } catch { tinyOk = false; }
    check(tinyOk && paths(tiny).includes('pressure.H'), 'H = 0.05 m: Meldung am Feld, kein Absturz');
    // Nr 8: Fundament kippt – keine Ausgabe σ = ∞ und kein „Sohldruck zu gross“
    const tip = ex('trench-pit', { trench: { abut: { l: 0.8 } } });
    const aTip = computeAll(tip);
    const mTip = messages(tip, aTip).map((x) => x.text).join(' ');
    const sTip = summaryHtml(tip, aTip) + sol(tip, aTip);
    check(/Fundament A kippt/.test(mTip) && !/Sohldruck zu gross/.test(mTip) && /kippt \(e &gt; l<sub>F<\/sub>\/2\)|kippt \(e > l<sub>F<\/sub>\/2\)/.test(sTip) && !/∞|Infinity/.test(sTip), 'Fundament l_F = 0.80 m: „kippt“, kein σ = ∞');
    const gap = ex('trench-pit', { trench: { abut: { l: 1.2 } } });
    let gapText = '';
    try { gapText = messages(gap, computeAll(gap)).map((x) => x.text).join(' '); } catch { gapText = 'Absturz'; }
    check(/nahe am Kippen/.test(gapText) && !/kippt:/.test(gapText), 'Fundament l_F = 1.20 m: Warnung „klafft“ ohne Absturz');
    // Nr 2: Hinweis zu δ = φ gegenüber φ′_cv nach EN 1997-1
    check(/6\.5\.3\(10\)/.test(sol(gap, computeAll(gap))) && /φ′<sub>cv<\/sub>/.test(sol(gap, computeAll(gap))), 'Gleiten: Hinweis δ = φ (DIN 1054) und φ′_cv (EN 1997-1)');
    // Nr 3: Gurt und Schalhaut mit eingesetzten Zahlen
    const wm = ex('wall-members');
    const sWm = pressureSolution(wm, computeAll(wm).fw);
    check(/M_d = \\dfrac\{q_d \\cdot l\^2\}\{8\} = \\dfrac\{\d/.test(sWm) && /\\sigma = \\dfrac\{M_d\}\{W\} = \\dfrac\{\d/.test(sWm) && /\\sigma_v = \\sqrt\{\d/.test(sWm), 'Gurt: M_d, σ, σ_v mit Zahlen');
    check(/V_d = 1\.25 \\cdot \\dfrac\{q_d \\cdot l\}\{2\} = 1\.25 \\cdot \\dfrac\{\d/.test(sWm), 'Schalhaut: V_d mit Zahlen');
    // Nr 6: Annahme Z = R · a genannt
    check(/seiner Einflussbreite a \(so rechnen auch die Hersteller\)/.test(sol(ex('wall-din'), computeAll(ex('wall-din')))), 'Anker: Annahme Einflussbreite genannt');
    // R-A2/R-B4: „=“ nur, wenn die gezeigten Zahlen aufgehen, sonst „≈“ (Summen und Produkte aus Zahlen)
    let n = 0;
    const bad = [];
    const num = '-?\\d+(?:\\.\\d+)?';
    // nur ganze Ketten: am Anfang, nach „=“ oder nach \qquad (nicht Teil eines längeren Produkts)
    const re = new RegExp(`(?:^|=|\\\\qquad)\\s*((?:${num}\\s*(?:\\+|-|\\\\cdot)\\s*)+${num})\\s*(=|\\\\approx)\\s*(?:\\\\underline\\{\\\\underline\\{)?(${num})(?![\\d.^])`, 'g');
    for (const e of EXAMPLES) {
      const m = exampleModel(e);
      const a = computeAll(m);
      if (a.issues.length) continue;
      for (const code of sol(m, a).matchAll(/<code>([\s\S]*?)<\/code>/g)) {
        for (const x of code[1].replace(/\\left|\\right/g, '').matchAll(re)) {
          const terms = [...x[1].matchAll(/(^|[+-])\s*((?:-?\d+(?:\.\d+)?\s*(?:\\cdot\s*)?)+)/g)].map((t) => (t[1] === '-' ? -1 : 1) * t[2].split('\\cdot').reduce((p, v) => p * Number(v.trim()), 1));
          const sum = terms.reduce((s, t) => s + t, 0);
          const digits = (x[3].split('.')[1] || '').length;
          const exact = fixed(sum, digits) === fixed(Number(x[3]), digits);
          n++;
          if (exact !== (x[2] === '=')) bad.push(`${e.id}: ${x[0].trim()} (${fixed(sum, digits + 2)})`);
        }
      }
    }
    check(n >= 40 && bad.length === 0, `„=“ und „≈“ passen zu den gezeigten Zahlen (${n} Ketten geprüft${bad.length ? `; falsch: ${bad.slice(0, 3).join(' · ')}` : ''})`);
    // Warnungen mit Handlung, negative Lagerkraft mit Gurt und Wert
    const fast = ex('wall-din', { pressure: { rate: { mode: 'direct', v: 7.5 }, din: { cls: 'F2' } } });
    // RA1 (Prüfrunde 22.12.): über 7 m/h rechnet die App selbst mit γ·H (grösster Wert nach DIN 18218) – Hinweis mit Handlung
    {
      check(pressureSolution(fast, computeAll(fast).fw).includes('v = 7.50 m/h &gt; 7 m/h') || pressureSolution(fast, computeAll(fast).fw).includes('v = 7.50 m/h > 7 m/h'), 'Lösungsweg: v > 7 m/h → γ·H angesetzt');
      // RA1: t_E > 20 h und H > 10 m weitergerechnet → „!“ statt ✓ im Kopf; RA4: gilt ohnehin γ·H, keine Warnung
      const slow = ex('wall-din', { pressure: { rate: { mode: 'direct', v: 2 }, din: { cls: 'F1', tE: 25 } } });
      const allS = computeAll(slow);
      const headS = summaryHtml(slow, allS, messages(slow, allS));
      check(/schr-verdict warn/.test(headS) && /Ausserhalb des Gültigkeitsbereichs von DIN 18218 \(t<sub>E<\/sub> &gt; 20 h\)/.test(headS) && !/schr-verdict good/.test(headS), 't_E = 25 h: Kopf „!“ mit Hinweis auf den Gültigkeitsbereich');
      const capd = ex('wall-din', { pressure: { H: 2, rate: { mode: 'direct', v: 6 }, din: { cls: 'F4', tE: 25 } }, system: { gurts: [0.3, 1.2, 1.9] } });
      const allC = computeAll(capd);
      const msgC = messages(capd, allC);
      const headC = summaryHtml(capd, allC, msgC);
      check(allC.fw.pressure.capped && !msgC.some((x) => /20 h/.test(x.text) && x.kind === 'warn') && msgC.some((x) => x.kind === 'note' && /auch ausserhalb des Gültigkeitsbereichs von DIN 18218/.test(x.text)) && !/Ausserhalb des Gültigkeitsbereichs/.test(headC), 'γ·H gekappt bei t_E = 25 h: keine Warnung, Satz im Hinweis, kein „!“');
    }
    const allFast = computeAll(fast);
    // Ä-8: bei σ = γ·H kein Hinweis „h_E < H … Umhüllende“ (das Druckbild ist schon ganz hydrostatisch); ohne Kappung bleibt er
    const slowLow = ex('wall-din', { pressure: { rate: { mode: 'direct', v: 0.5 }, din: { cls: 'F3', tE: 5 } } });
    const fastLow = ex('wall-din', { pressure: { H: 5, top: null, rate: { mode: 'direct', v: 7.5 }, din: { cls: 'F1', tE: 0.5 } }, system: { gurts: [0.3, 2.5, 4.7] } });
    const allFastLow = computeAll(fastLow);
    check(allFastLow.fw.pressure.vOut && allFastLow.fw.pressure.hE < fastLow.pressure.H && !allFastLow.fw.warnings.some((w) => w.key === 'wander') && computeAll(slowLow).fw.warnings.some((w) => w.key === 'wander'), 'Ä-8: Wander-Hinweis nur, wenn das Druckbild nicht ohnehin γ·H ist');
    const fastMsg = messages(fast, allFast).filter((x) => /7 m\/h/.test(x.text));
    check(fastMsg.length === 1 && fastMsg[0].kind === 'note' && /γ·H = \d+\.\d\d kN\/m²\. Langsamer betonieren senkt den Druck/.test(fastMsg[0].text) && Math.abs(allFast.fw.pressure.sigma - allFast.fw.pressure.hydro) < 1e-9, 'v > 7 m/h: σ = γ·H, Hinweis mit Handlung');
    const neg = ex('wall-din');
    neg.system.gurts = [0.3, 0.5, 3.3];
    check(messages(neg, computeAll(neg)).some((x) => /Lagerkraft negativ an Gurt A \(−\d+\.\d\d kN\/m\)/.test(x.text) && /Gurte anders verteilen/.test(x.text)), 'negative Lagerkraft: Gurt, Wert mit echtem Minus, Handlung');
    // Kopf bei zwei Nachweisen: „Beide“, Kragarm-Satz, Skizze, Quellen
    const box = exampleModel(EXAMPLES.find((e) => e.id === 'trench-box'));
    check(/Beide Nachweise erfüllt/.test(summaryHtml(box, computeAll(box))), 'zwei Nachweise: „Beide Nachweise erfüllt“');
    check(EXAMPLES.every((e) => { const m = exampleModel(e); const a = computeAll(m); return !/wo c steht/.test(sol(m, a)); }), 'Kragarm: Satz nennt die Grössen (nicht „wo c steht“)');
    const pf = pressureFigure(ex('wall-din'), computeAll(ex('wall-din')).fw);
    check(/Lagerkräfte, kN\/m/.test(pf) && /Druck und Lagerkräfte/.test(pf), 'Skizze: „Lagerkräfte“ statt „Lager“');
    check(/Broschüre <em>DYWIDAG FormTies, Schalungsankersysteme<\/em>, Stand 05\/2026, S\. 3/.test(sourcesHtml()) && /EN 10365:2017/.test(sourcesHtml()), 'Quellen: DYWIDAG mit Stand und Seite, Normen mit Ausgabe');
    check(/SIA 263:2013 \(EN 1993-1-1:2005, 6\.3\.1\)/.test(trenchSourceItems().join(' ')), 'Quellen Knicken: SIA 263:2013 und EN 1993-1-1:2005');
    // Baugrube: Steife statt Spriesse, Graben bleibt bei Spriesse
    check(/Durchlaufträger über die Steifen/.test(sol(ex('trench-pit'), computeAll(ex('trench-pit')))) && /Spriesse/.test(sol(ex('trench-sheets'), computeAll(ex('trench-sheets')))), 'Baugrube: „Steifen“, Graben: „Spriesse“');
    // Leistung L-11: Kopf zählt die übergebene Liste
    const wd = ex('wall-din');
    const three = [1, 2, 3].map(() => ({ kind: 'warn', text: 'x' }));
    check(summaryHtml(wd, computeAll(wd), three).includes('3 Warnungen'), 'Zusammenfassung nimmt die schon erstellte Meldungsliste');
    // Grundriss Bodenplatte: Anker immer schräg (tote Zweige entfernt)
    const plan = slabPlanFigure(bOk, computeAll(bOk).fw);
    check(/unter 45° zur Wand hin/.test(plan) && !/, senkrecht</.test(plan), 'Grundriss: Anker schräg unter 45°');
    // Englisch: Begriffe nach Eurocode und verständlich
    setLanguage('en', { store: false });
    const enBad = [];
    for (const e of EXAMPLES) {
      const m = exampleModel(e);
      const a = computeAll(m);
      const text = summaryHtml(m, a) + (a.issues.length ? '' : sol(m, a)) + messages(m, a).map((x) => x.text).join(' ') + sourcesHtml();
      for (const w of [/_\{\\text\{perm\}\}/, /\bperm<\/sub>/, /\blying\b/, /influence width/i, /horizontaling/, /worked solution/]) if (w.test(text)) enBad.push(`${e.id}: ${w}`);
    }
    check(enBad.length === 0, `EN: kein „perm“ als Index, „lying“, „influence width“ (${enBad.slice(0, 3).join(' · ') || 'ok'})`);
    check(docLabel(DOCS.dywidag) === 'DYWIDAG, FormTies, Schalungsankersysteme (brochure), edition 05/2026' && docLabel(BOX_DOCS.sbh300) === 'SBH Tiefbautechnik, Handbuch für Verbausysteme, Leichtbox 300er Serie (excerpt, via Robert Aebi AG), edition 04/2020', 'EN: Unterlagen mit englischer Bezeichnung');
    setLanguage('de', { store: false });
    check(docLabel(DOCS.dywidag) === 'DYWIDAG, FormTies, Schalungsankersysteme (Broschüre), Stand 05/2026', 'DE: Unterlagen mit deutscher Bezeichnung');
    // subs: Tiefstellen nur im Text, nie in Links oder Tags
    check(subs('<a href="d/Kapitel_2-4.pdf">Kapitel_2</a> f_y und σ_R,d') === '<a href="d/Kapitel_2-4.pdf">Kapitel_2</a> f<sub>y</sub> und σ<sub>R,d</sub>', 'subs lässt Links unverändert');
    // T-A2/T-B1: keine rohen Unterstriche im Text des Lösungswegs (ausserhalb der Formeln), Erklärt, alle Beispiele
    const raw = [];
    for (const e of EXAMPLES) {
      const m = exampleModel(e);
      const a = computeAll(m);
      if (a.issues.length) continue;
      const html = a.trench ? trenchSolution(m, a.trench, { explain: true }) : a.buoy ? buoyancySolution(m, a.buoy) : pressureSolution(m, a.fw, { explain: true });
      const text = html.replace(/<code>[\s\S]*?<\/code>/g, ' ').replace(/<a\b[^>]*>[\s\S]*?<\/a>/g, ' ').replace(/<[^>]+>/g, ' ');
      const hit = text.match(/[A-Za-zα-ωΣ]′?_[A-Za-z0-9]/);
      if (hit) raw.push(`${e.id}: ${hit[0]}`);
    }
    check(raw.length === 0, `Lösungsweg „Erklärt“: keine rohen Unterstriche (${raw.slice(0, 3).join(' · ') || 'ok'})`);
    // T-A14, T-A19/T-B14, T-A16/T-B11: Feldname wie im Label, zul. V statt zul Q, Lastbeiwert
    const lay = ex('trench-sheets');
    lay.trench.levels = [1.1, NaN];
    check(validate(lay).some((x) => x.text === 'Tiefe der Lage ab Gelände eingeben'), 'Graben: leere Lage → „Tiefe der Lage ab Gelände eingeben“');
    const cards = partsHtml(ex('wall-members'));
    check(/zul\. M = \d+ kNm, zul\. V = \d+ kN/.test(cards) && !/zul Q/.test(cards) && /Lastbeiwert/.test(cards) && /Widerstandsbeiwert Stahl/.test(cards), 'Eingabe: „zul. V“, „Lastbeiwert“, „Widerstandsbeiwert Stahl“');
    // T-A23, T-B2, T-B16, T-B17: Gurthöhe y, M̂ als Text, „Anker“ als Text in der Formel, kein doppeltes „Stützbock“
    const sb = pressureSolution(bOk, computeAll(bOk).fw);
    check(/Oberster Gurt bei y = /.test(sb) && !/Stützbock Doka/.test(sb), 'Stützbock: „Oberster Gurt bei y“, Name ohne doppeltes „Stützbock“');
    const col = ex('column-bucket');
    check(/\\text\{Anker: \}4 \\cdot/.test(pressureSolution(col, computeAll(col).fw)), 'Stütze: „Anker:“ als Text in der Formel');
    check(EXAMPLES.every((e) => { const m = exampleModel(e); const a = computeAll(m); return !/\\\\hat|\\hat [MVw]/.test(a.issues.length ? '' : sol(m, a).replace(/<code>[\s\S]*?<\/code>/g, '')); }), 'Riegel je Element: M̂, V̂, ŵ als Zeichen, nicht als TeX-Befehl im Text');
  }));
  groups.push(group('Abnahme 15.12.: Texte (je Fund ein Test)', (check) => {
    setLanguage('de', { store: false });
    const msg = (m, path) => validate(m).filter((x) => !path || x.path === path).map((x) => x.text);
    const sol = (m, a) => (a.trench ? trenchSolution(m, a.trench, { explain: true }) : a.buoy ? buoyancySolution(m, a.buoy) : pressureSolution(m, a.fw, { explain: true }));
    // TA-1: „φ′_cv“ wird tiefgestellt (Lösungsweg Baugrube, Quellen); kein roher Unterstrich nach einem Strich
    const pit = ex('trench-pit');
    const pitSol = sol(pit, computeAll(pit)).replace(/<code>[\s\S]*?<\/code>/g, ' ');
    check(subs('δ_d = φ′_cv,d') === 'δ<sub>d</sub> = φ′<sub>cv,d</sub>' && !/′_/.test(subs(pitSol)) && !/′_/.test(subs(trenchSourceItems().join(' '))), 'Baugrube: φ′_cv als φ′ mit tiefgestelltem cv (Lösungsweg und Quellen)');
    // TA-2: H leer → nur das Feld H meldet, keine Gurt-Meldungen „bis Oberkante m“
    const noH = ex('wall-din');
    noH.pressure.H = NaN;
    const noHIssues = validate(noH);
    check(noHIssues.some((x) => x.path === 'pressure.H') && !noHIssues.some((x) => x.path.startsWith('system.gurts.')) && !noHIssues.some((x) => /Oberkante m|the top m/.test(x.text)), 'H leer: nur „Betonierhöhe H …“, keine Gurt-Meldungen');
    const high = ex('wall-din');
    high.system.gurts = [...high.system.gurts.slice(0, -1), 9];
    check(msg(high).some((x) => /^Gurt [A-L] bei y = 9\.00 m liegt ausserhalb der Schalung: y von 0 bis \d+\.\d\d m eingeben$/.test(x)), 'Gurt über der Oberkante: Meldung nennt Gurt, y und Bereich');
    const low = ex('wall-din');
    low.pressure.H = NaN;
    low.system.gurts = [-0.2, ...low.system.gurts.slice(1)];
    check(msg(low).includes('Gurt A bei y = −0.20 m liegt unter der Unterkante: y ≥ 0 m eingeben'), 'H leer, Gurt unter 0: Meldung „unter der Unterkante“');
    // TA-15: Gurt leer nennt den Gurt; t_E mit Zeichen und Einheit
    const gap = ex('wall-din');
    gap.system.gurts = [gap.system.gurts[0], NaN, ...gap.system.gurts.slice(2)];
    check(msg(gap).includes('Höhe y von Gurt B eingeben'), 'Gurt leer: „Höhe y von Gurt B eingeben“');
    const tE = ex('wall-din');
    tE.pressure.din.tE = 0;
    check(msg(tE, 'pressure.din.tE').includes('Erstarrungsende t_E > 0 h eingeben'), 'Erstarrungsende 0: Meldung mit t_E und Einheit h');
    // TA-11: Meldung heisst wie das Feld
    const top = ex('trench-sheets');
    top.trench.top = 6;
    check(msg(top, 'trench.top').includes('Wand über Gelände 0 bis 5 m eingeben'), 'Graben: „Wand über Gelände 0 bis 5 m eingeben“ wie das Feld');
    // TA-9: Umlagerung „zu den Abstützungen hin“ (Graben: Spriesse, Box: Streben, Baugrube: Steifen)
    const ts = ex('trench-sheets');
    check(/zu den Abstützungen hin/.test(trenchSolution(ts, computeAll(ts).trench, { explain: true })), 'Graben „Warum ein Rechteck?“: „zu den Abstützungen hin“');
    // TA-4: Zahlen an Querkraft- und Momentenlinien mit echtem Minus
    const minus = [];
    for (const e of EXAMPLES) {
      const m = exampleModel(e);
      const a = computeAll(m);
      if (a.issues.length) continue;
      const svg = a.trench ? (a.trench.box ? '' : trenchWallFigure(m, a.trench) + trenchWalerFigure(m, a.trench)) : a.fw ? beamFigure(m, a.fw) : '';
      const hit = svg.match(/>-\d[\d.]*</);
      if (hit) minus.push(`${e.id}: ${hit[0]}`);
    }
    check(minus.length === 0, `Skizzen: negative Zahlen mit echtem Minus (${minus.slice(0, 3).join(' · ') || 'ok'})`);
    // EN: TA-5 Hold-downs, TA-6 tributary width, TA-10 Rundung, TA-16 u/o, TA-18 oben und seitlich
    setLanguage('en', { store: false });
    const bp = ex('buoy-pipes');
    const bpText = summaryHtml(bp, computeAll(bp)) + sol(bp, computeAll(bp));
    check(/Hold-downs/.test(bpText) && !/\bholders?\b/i.test(bpText), 'EN Auftrieb: überall „hold-down(s)“');
    const sbr = ex('single-brace');
    check(!/[Ii]nfluence width/.test(sol(sbr, computeAll(sbr))), 'EN Stützbock: „tributary width“ statt „influence width“');
    const lv = ex('trench-sheets');
    lv.trench.top = 0.123;
    lv.trench.levels = [-0.3, ...lv.trench.levels.slice(1)];
    check(validate(lv).some((x) => x.text === 'Level above the top of the wall: at most 0.12 m above ground (−0.12 m)'), 'EN Graben: Lage über dem Wandkopf mit 2 Stellen wie DE');
    const au = ex('wall-din', { system: { gurtMode: 'auto', auto: { bottom: -1 } } });
    check(validate(au).some((x) => /distance u of the lowest waler/.test(x.text)), 'EN: Gurtabstand nennt u');
    const rock = ex('back-rock');
    check(/at the top and at the sides against lifting and sliding/.test(sol(rock, computeAll(rock))), 'EN Fels: „at the top and at the sides“ wie DE');
    setLanguage('de', { store: false });
  }));
  groups.push(group('Abnahme 15.12.: Rechnung (je Fund ein Test)', (check) => {
    setLanguage('de', { store: false });
    const sol = (m, a) => (a.trench ? trenchSolution(m, a.trench, { explain: true }) : a.buoy ? buoyancySolution(m, a.buoy) : pressureSolution(m, a.fw, { explain: true }));
    // RA-1: eigene Ankertragkraft riesig → Meldung am Feld statt minutenlanger Suche nach dem Abstand
    const big = ex('wall-din', { system: { tie: { type: 'custom', F: 1e9 } } });
    check(validate(big).some((x) => x.path === 'system.tie.F' && x.text === 'Tragkraft je Anker über 0 bis 1000 kN eingeben'), 'Anker eigen F = 10⁹ kN → Fehler am Feld (vorher > 25 s Rechenzeit)');
    const bigB = ex('single-brace', { system: { brace: { anchor: 'custom', anchorF: 5000 } } });
    check(validate(bigB).some((x) => x.path === 'system.brace.anchorF'), 'Stützbock: eigener Anker 5000 kN → Fehler am Feld');
    const okF = ex('wall-members', { system: { tie: { type: 'custom', F: 1000 } } });
    const t0 = Date.now();
    const okA = computeAll(okF);
    check(validate(okF).length === 0 && okA.fw && Number.isFinite(okA.fw.ties.a) && Date.now() - t0 < 5000, `Anker eigen F = 1000 kN: rechnet ohne lange Suche (a = ${okA.fw ? fixed(okA.fw.ties.a) : '–'} m)`);
    // RA-2: Brüche im Lösungsweg nur mit „=“, wenn die gezeigten Zahlen aufgehen (λ = l_K / i, Z = R · w / 2)
    const variants = [...EXAMPLES.map((e) => exampleModel(e)), ex('trench-pit', { trench: { rake: { mode: 'dist', dist: 2.0 } } }), ex('trench-sheets', { trench: { strut: { alpha: 10 } } }), ex('column-bucket', { pressure: { plan: { a: 0.3, b: 0.9 } } })];
    const bad = [];
    let n = 0;
    const dec = (s) => (s.split('.')[1] || '').length;
    for (const m of variants) {
      const a = computeAll(m);
      if (a.issues.length) continue;
      const tex = sol(m, a);
      // nur ganze Brüche nach „=“ (nicht „1.25 · \dfrac{…}“, dort zählt der Faktor davor mit)
      for (const x of tex.matchAll(/(?<== )\\dfrac\{(-?[\d.]+)(?: \\cdot (-?[\d.]+))?\}\{(-?[\d.]+)\} = (-?[\d.]+)(?![\d.])/g)) {
        n++;
        const v = (Number(x[1]) * (x[2] ? Number(x[2]) : 1)) / Number(x[3]);
        if (Math.abs(v - Number(x[4])) > 0.5 * 10 ** -dec(x[4]) + 1e-9) bad.push(x[0]);
      }
    }
    check(n >= 20 && bad.length === 0, `Brüche: „=“ nur, wenn die gezeigten Zahlen aufgehen (${n} geprüft${bad.length ? `; ${bad.slice(0, 2).join(' · ')}` : ''})`);
    // RA-3: Baugrube: Kraft an der Steife heisst R_max wie in der Tabelle der Longarine, nicht R_A wie die Wandlagerkraft
    const pit = ex('trench-pit');
    check(/H = R_\{\\max,[A-Z]\} = /.test(sol(pit, computeAll(pit))) && !/H = R_\{[A-Z]\} = /.test(sol(pit, computeAll(pit))), 'Baugrube: H = R_max,A (Steife), nicht R_A (Wand)');
  }));
  groups.push(group('Abnahme 15.12., Runde 2: Texte (je Fund ein Test)', (check) => {
    setLanguage('de', { store: false });
    const paths = (m) => validate(m).map((x) => x.path);
    // TB-1, TB-2: Flüssigkeit heisst nicht Frischbeton bzw. Beton
    const wt = ex('water-tank');
    const wtA = computeAll(wt);
    check(/Flüssigkeitsdruck/.test(summaryHtml(wt, wtA)) && !/Frischbetondruck/.test(summaryHtml(wt, wtA)), 'Flüssigkeit: Ergebnis „Flüssigkeitsdruck“');
    check(/Flüssigkeitsspiegel bei y = /.test(pressureSolution(wt, wtA.fw)) && !/Betonspiegel/.test(pressureSolution(wt, wtA.fw)), 'Flüssigkeit: Lösungsweg „Flüssigkeitsspiegel“');
    const wn = ex('water-tank', { pressure: { liquid: { level: 1.8 } } });
    const neg = messages(wn, computeAll(wn)).map((x) => x.text).filter((t) => /Lagerkraft negativ/.test(t));
    check(neg.length === 1 && /zur Flüssigkeit hin/.test(neg[0]) && /\(−\d/.test(neg[0]), 'Flüssigkeit, negative Lagerkraft: „zur Flüssigkeit hin“, echtes Minus');
    check(/<span[^>]*>−0\.\d\d kN\/m|−0\.\d\d kN\/m/.test(summaryHtml(wn, computeAll(wn))) && !/>-0\.\d\d kN\/m/.test(summaryHtml(wn, computeAll(wn))), 'Ergebnis: negative Lagerkraft mit echtem Minus');
    // TB-3, TB-4: H leer oder H_S < H → nur das ungültige Feld meldet
    const pn = ex('single-panel');
    pn.pressure.H = NaN;
    check(JSON.stringify(paths(pn)) === '["pressure.H"]', 'Rahmenschalung, H leer: kein „Elemente zu niedrig“ bzw. „Aufbau niedriger“');
    const hs = ex('wall-din');
    hs.pressure.top = 3.3;
    hs.pressure.H = NaN;
    check(JSON.stringify(paths(hs)) === '["pressure.H"]', 'H leer, H_S gesetzt: H_S nicht als Folgefehler');
    const lo = ex('wall-din');
    lo.pressure.top = 2.5;
    lo.system.gurts = [0.3, 1.5, 2.8];
    check(JSON.stringify(paths(lo)) === '["pressure.top"]', 'H_S < H: nur H_S meldet, kein gültiger Gurt mit „bis 2.50 m“');
    const lq = ex('water-tank');
    lq.pressure.H = NaN;
    check(JSON.stringify(paths(lq)) === '["pressure.H"]', 'Flüssigkeit, H leer: h_F nicht als Folgefehler');
    const own = ex('single-brace', { system: { brace: { frame: 'custom' } } });
    own.pressure.H = NaN;
    check(!paths(own).includes('system.brace.hd'), 'Eigener Bock, H leer: h_d nicht als Folgefehler');
    // TB-5: „Warum?“ auch bei Flüssigkeit, voll hydrostatisch und Auftrieb (nur im Erklärmodus)
    const hy = ex('wall-din', { pressure: { method: 'hydro' } });
    const bp = ex('buoy-pipes');
    const bpA = computeAll(bp);
    check(/Warum steigt der Druck linear/.test(pressureSolution(wt, wtA.fw, { explain: true })) && /Warum voll hydrostatisch/.test(pressureSolution(hy, computeAll(hy).fw, { explain: true })) && /Warum zählt das verdrängte Volumen/.test(buoyancySolution(bp, bpA.buoy, { explain: true })), 'Erklärt: „Warum?“ bei Flüssigkeit, hydrostatisch, Auftrieb');
    check(!/Warum/.test(buoyancySolution(bp, bpA.buoy)) && !/Warum/.test(pressureSolution(wt, wtA.fw)), 'ohne Erklärmodus kein „Warum?“');
    // TB-14: Hinweise nennen die Werte
    const cap = ex('column-bucket');
    const capMsg = messages(cap, computeAll(cap)).map((x) => x.text).find((t) => /Rechenwert/.test(t));
    check(!!capMsg && /Rechenwert \d+\.\d\d kN\/m² liegt über dem hydrostatischen Druck γ·H = \d+\.\d\d kN\/m²/.test(capMsg), `Hinweis γ·H mit Rechenwert und γ·H (Stütze mit Kübel)`);
    const hot = ex('wall-din', { pressure: { din: { useTemp: true, tPlace: 35, tRef: 15 } } });
    check(messages(hot, computeAll(hot)).some((x) => x.text === 'Temperatur-Abschlag auf 30 % begrenzt: ΔT = 20.0 K ergäbe 3 % · 20.0 = 60 %.'), 'Hinweis Temperatur-Abschlag nennt ΔT und den ungekürzten Abschlag');
    // TB-15, TB-16, TB-17: Reibungswinkel, Lagen, Bockhöhe
    const phi = ex('trench-sheets', { trench: { kMode: 'phi', phi: 0 } });
    check(validate(phi).some((x) => x.text === 'Reibungswinkel über 0° und unter 60° eingeben'), 'Reibungswinkel 0°: „über 0° und unter 60°“');
    const nl = ex('trench-sheets', { trench: { foot: 'free' } });
    nl.trench.levels = [];
    check(validate(nl).filter((x) => x.path === 'trench.levels').length === 1, 'Fuss frei, keine Lage: eine Meldung statt zwei');
    const tall = ex('single-brace', { pressure: { H: 9 } });
    check(validate(tall).some((x) => /bis H = \d+\.\d\d m Betonierhöhe \(hier 9\.00 m\)/.test(x.text)), 'Bock zu niedrig: „H = 4.00 m“ mit zwei Stellen');
    // TB-13, TB-18, TB-19, TB-21, TB-22
    const br = ex('back-rock');
    check(/Ankerabstand \(Rückverankerung\)/.test(summaryHtml(br, computeAll(br))), 'Rückverankerung: Zeile heisst „Ankerabstand (Rückverankerung)“');
    const col = ex('column-bucket');
    const colA = computeAll(col);
    check(/Stütze \d+\.\d\d × \d+\.\d\d m/.test(columnPlanFigure(col, colA.fw)) && /je m Seitenbreite/.test(pressureFigure(col, colA.fw)) && !/je m Wandlänge/.test(pressureFigure(col, colA.fw)), 'Stütze: Grundriss mit m, Vorlesetext „je m Seitenbreite“');
    check(/Lastbeiwert Auftrieb/.test(cardsHtml(bp)) && !/Lastfaktor/.test(cardsHtml(bp)), 'Auftrieb: „Lastbeiwert“ wie bei Schalung und Graben');
    setLanguage('en', { store: false });
    check(docLabel(DOCS.periVarioList) === 'PERI, VARIO GT 24 – Product Brochure (brochure, with parts list), edition 11/2017', 'EN: PERI-Unterlage „with parts list“');
    setLanguage('de', { store: false });
  }));
  return groups;
}

// L-1 (Prüfrunde 14.12., wie Fachwerker LE-9): Service Worker mit nachgestelltem Netz – hängt es, kommt die App nach
// dem Zeitlimit aus dem Speicher; antwortet es, kommt die Seite aus dem Netz und wird gespeichert; offline sofort
async function readText(path) {
  try {
    if (typeof process !== 'undefined' && process.versions && process.versions.node) {
      const fs = await import('node:fs');
      return fs.readFileSync(new URL(path, import.meta.url), 'utf8');
    }
    const response = await fetch(new URL(path, import.meta.url), { cache: 'no-store' });
    return response.ok ? await response.text() : '';
  } catch {
    return '';
  }
}

// Prüfrunde 14.12.: Stellen in app.js, index.html und Manifest, die Node nicht ausführt (Start, Graben-Ansicht, Texte)
function round1412SourceGroup() {
  return asyncGroup('Prüfrunde 14.12.: Start, Ansicht und Beschreibung (Quelltext)', async (check) => {
    const app = await readText('./app.js');
    // TA8/TB16: EN für „langsamer betonieren“ überall „Pour more slowly“, nicht auch „Place more slowly“
    const fwSrc = (await Promise.all(['./results.js', './solution.js'].map(readText))).join('\n');
    check(/Pour more slowly/.test(fwSrc) && !/[Pp]lace more slowly/.test(fwSrc), 'TA8: EN einheitlich „Pour more slowly“');
    // Ä-1 (Änderungsprüfung 22.12.): linkedModel() gibt { model, raw } – jeder Aufrufer nimmt .model (vorher stürzte ein
    // Link im offenen Tab ab: state.model war das ganze Objekt)
    const linkUses = [...app.matchAll(/const (\w+) = linkedModel\(\);/g)].map((x) => x[1]);
    check(linkUses.length === 2 && linkUses.every((v) => new RegExp(`${v}\\.model\\b`).test(app)) && !/state\.model = (m|linkedModel\(\));/.test(app), 'Link im offenen Tab: Modell und Rohtext aus { model, raw } übernommen');
    // Messlauf 22.12. (schon live): Handy mit Schrift 150 % – „Schalungsart“ samt Auswahl (min. 160 px) lief 20–75 px über
    const cssParts = await readText('../css/schaler.css');
    check(/\.sch-parts-form \{ margin-left: auto; max-width: 100%; min-width: 0; \}/.test(cssParts) && /\.sch-parts-form \.sch-pf \{ flex-wrap: wrap; \}/.test(cssParts), 'Schalungsart: Auswahl bricht bei grosser Schrift unter die Beschriftung um statt überzulaufen');
    // Messlauf 22.12. (schon live): Haken 26 px und „Weitere Werte“ 18 px hoch – am Handy und Tablet 44 px wie die Knöpfe
    const touch = cssParts.match(/@container app \(max-width: 980px\) \{\n  \.sch-check \{ min-height: var\(--ctl-h-touch\); \}\n  \.sch-part-more summary \{[^}]*min-height: var\(--ctl-h-touch\);/);
    check(!!touch, 'Tippflächen: Haken und „Weitere Werte“ am Handy mindestens 44 px hoch');
    // Optikrunde 22.12.: am Handy jede Skizze mindestens im Massstab 1.1 (Schrift 10 → 11 px) und ohne Höchsthöhe – sonst wurde
    // nur der Kasten breiter, die hohe Skizze blieb klein (Graben-Ansicht 8.6 px; Änderungsprüfung F-1)
    const phone = cssParts.slice(cssParts.indexOf('@container app (max-width: 640px) {')).split('\n}')[0];
    check(/\.sch-fig svg\.sk \{ min-width: calc\(var\(--sk-w, 620\) \* 1\.1px\); \}/.test(phone) && /\.figure-box svg\.sk, \.figure-box svg\.sk-front \{ max-height: none; \}/.test(phone), 'Handy: Skizzen im Massstab ≥ 1.1 ohne Höchsthöhe (Schrift ≥ 11 px)');
    // Prüfrunde 23.12. (9.7): 641–1279 px Skizzen mindestens im Massstab 1 (vorher bis 4.9 px Schrift), Hinweis zum Schieben
    const tablet = cssParts.slice(cssParts.indexOf('@media screen { @container app (640px < width < 1280px) {')).split('\n}')[0];
    check(/\.sch-fig svg\.sk \{ min-width: calc\(var\(--sk-w, 620\) \* 1px\); \}/.test(tablet) && /max-height: none;/.test(tablet) && /\.figure-box > svg\.sk-buoy \{ min-width: calc\(var\(--sk-w, 640\) \* 1px\); \}/.test(tablet), 'Tablet und kleiner Laptop: Skizzen im Massstab ≥ 1 (Schrift ≥ 10 px), nur am Bildschirm, ohne Lücke bei gebrochenen Breiten');
    check(/@container scroll-state\(scrollable: inline\)/.test(cssParts) && /seitlich schieben ↔/.test(cssParts) && /scroll sideways ↔/.test(cssParts), 'Breite Skizze: Hinweis „seitlich schieben“ (DE/EN), solange sie breiter als ihre Karte ist (nur am Bildschirm)');
    check(/@media screen \{ @container app \(width >= 1280px\) \{\n  \.figure-box svg\.sk-elev \{ max-height: none; max-width: calc\(var\(--sk-w, 800\) \* 1\.1px\);/.test(cssParts), 'Desktop: Ansicht der Grabenwand ohne Höchsthöhe, höchstens Massstab 1.1 (vorher 0.86, Schrift 8.5 px)');
    const desk = cssParts.slice(cssParts.indexOf('@media screen { @container app (width >= 1280px) {')).split('\n} }')[0];
    check(/\.sch-fig svg\.sk-members \{ min-width: calc\(var\(--sk-w, 850\) \* 1px\); \}/.test(desk), 'Desktop: Querschnitte von Träger und Gurt mindestens Massstab 1 (bei 1280 px vorher 0.8, Schrift 8 px)');
    check(cssParts.indexOf('.sch-mark span { color: inherit; font-size: inherit; }') > cssParts.indexOf('.sch-parts-head span {'), 'Meldung in der Kopfzeile der Schalungsteile in ihrer Farbe, nicht grau');
    const appSrc = await readText('./app.js');
    check(/\$\('messages'\)\.innerHTML = '';\n    try \{ applyMarks\(\{ marks: \[\], rows: \{\} \}\); \}/.test(appSrc), 'Rechnung bricht ab: alte Markierungen an den Feldern werden entfernt');
    // Druck (Prüfrunde 22.12.): Figur mit Schnitt und Querkraft/Moment darf zwischen den Bildern umbrechen – vorher stand
    // auf Seite 1 nur „Skizze“ und die ganze Figur wich auf Seite 2 aus
    const css = await readText('../css/schaler.css');
    check(/#figure:has\(\.sch-fig-cell \+ \.sch-fig-cell\), \.sch-fig:has\(\.sch-fig-cell \+ \.sch-fig-cell\) \{ break-inside: auto; \}/.test(css) && /\.sch-fig-row \{ display: block; \}/.test(css), 'Druck: Skizze mit zwei Bildern bricht zwischen den Bildern um, nicht als Ganzes auf Seite 2');
    // L-3/L-14: initZoom (shared) ruft den Zuhörer seit dem Nachtrag erst bei einer Änderung auf, der eigene Merker
    // „started“ ist weg
    const prefs = await readText('../shared/ui-prefs.js');
    check(/initZoom\(\$\('zoomControl'\), \(\) => update\(\)\);/.test(app) && !/\bstarted\b/.test(app) && /if \(onChange\) zoomListeners\.push\(onChange\);\s*\}\s*$/m.test(prefs), 'L-3/L-14: Start baut nur einmal auf (Zoom-Zuhörer erst nach dem Einrichten, ohne eigenen Merker)');
    // L-9, L-11: Graben-Ansicht und Meldungen je Neuaufbau einmal
    check((app.match(/trenchFrontFigure\(m, all\.trench\)/g) || []).length === 1 && /const msgs = messages\(m, all\);/.test(app) && /summaryHtml\(m, all, msgs\)/.test(app), 'L-9/L-11: Graben-Ansicht und Meldungen einmal erstellt');
    // T-B-S1: Schaler hat „Warum?“ nur bei einzelnen Schritten – eigener Tooltip statt „zu jedem Schritt“
    check(/initModeSwitch\(\$\('solMode'\), \(\) => update\(\), 'overview', \{ title: \(id\) => \(id === 'explain' \? L\('Alles offen, mit Hinweisen und „Warum\?“ bei einzelnen Schritten'/.test(app), 'Stufe „Erklärt“: Tooltip verspricht „Warum?“ nur bei einzelnen Schritten');
    check(/keine Schaler-Datei \(\.json\) oder beschädigt/.test(app) && /je m Wandlänge', 'per m of wall length'/.test(app), 'Texte: Meldung beim Öffnen, „je m Wandlänge“');
    const html = await readText('../index.html');
    const manifest = await readText('../manifest.webmanifest');
    check(/Grabenverbau/.test(html) && /Grabenverbau/.test(manifest) && /Grabenverbau, Verbaubox/.test(app), 'Beschreibung nennt den Grabenverbau (Seite, Manifest, Fusszeile)');
    // Abnahme 15.12.: TA-8 EN-Tooltip „Everything expanded“ wie bei „Exam“; TA-7 „timber-beam formwork“; TA-13 aria ohne R_k
    check(/'Everything expanded, with hints and “Why\?” at selected steps'/.test(app), 'TA-8: EN-Tooltip „Explained“: „Everything expanded …“');
    const srcs = (await Promise.all(['./model.js', './results.js', './trench-figure-box.js'].map(readText))).join('\n');
    check(srcs.length > 1000 && !/girder formwork/.test(srcs) && /timber-beam formwork/.test(srcs) && !/R_k je Platte', 'Section/.test(srcs), 'TA-7/TA-13: „timber-beam formwork“, Vorlesetext ohne „R_k“');
    // F6 (Entscheid 22.12.): der Modus heisst überall „Grabenverbau“ (EN „Trench shoring“), nicht mehr „Grabenspriessung“
    const all = (await Promise.all(['./app.js', './examples.js', './trench-solution.js', './trench-inputs.js', './trench-figure.js', './inputs.js'].map(readText))).join('\n') + html;
    check(all.length > 10000 && !/Grabenspriessung/.test(all) && /modeTrench: \['Grabenverbau', 'Trench shoring'\]/.test(app) && /data-l10n="modeTrench">Grabenverbau</.test(html), 'F6: Modusname „Grabenverbau“ / „Trench shoring“, kein „Grabenspriessung“ mehr');
    // TA-14: Beschreibung auch englisch (beim Sprachwechsel), Manifest gleich wie die Seite
    const metaDe = (/<meta name="description" content="([^"]+)"/.exec(html) || [])[1] || '';
    const manDe = (/"description": "([^"]+)"/.exec(manifest) || [])[1] || '';
    check(metaDe.length > 50 && metaDe === manDe && app.includes(`L('${metaDe}', 'Fresh concrete pressure`) && /meta\[name="description"\]/.test(app), 'TA-14: Beschreibung der Seite deutsch und englisch, Manifest gleich wie index.html');
    // TA-12: Bildunterschriften nennen die Einheit der Masse (m; Querschnitte mm, Grundriss der Platte schon im Text)
    check(/const dimM = escapeHtml\(L\('Masse in m', 'dimensions in m'\)\);/.test(app) && (app.match(/ · \$\{dimM\}/g) || []).length >= 4 && (app.match(/, false\)/g) || []).length >= 2, 'TA-12: Skizzen mit „Masse in m“ in der Unterschrift');
    // TA13: ungültige Zahl („12a“) – der Grund aus numberIssue() steht vor der Meldung
    check(/import \{ readNumber, numberIssue,/.test(app) && /function withReason\(issue\)/.test(app) && /subs\(escapeHtml\(withReason\(x\)\)\)/.test(app), 'TA13: Meldung bei ungültiger Zahl mit Grund (numberIssue)');
    // TB19: Breitbild-Tooltip ohne „Schalungsteile“ (gilt in allen Modi); TB2: Bildunterschrift „Spundbohlen“
    const wideJs = await readText('./wide.js');
    check(!/Skizze mit Schalungsteilen in der Mitte/.test(wideJs + html) && /Skizzen in der Mitte/.test(wideJs) && /Skizzen in der Mitte/.test(html), 'TB19: Breitbild-Tooltip passt in jedem Modus');
    check(/sheetWord\(m\.trench\)\.de\} – Querkraft und Moment je m Wand/.test(app), 'TB2: Bildunterschrift „Spundbohlen“ bzw. „Dielen“');
  });
}

function swGroup() {
  return asyncGroup('Prüfrunde 14.12.: Service Worker im Funkloch (L-1)', async (check) => {
    const src = await readText('../sw.js');
    check(/const NAV_TIMEOUT = 2500;/.test(src), 'Zeitlimit für die Seite 2.5 s (samt Start unter 3 s, LE-9)');
    const version = (src.match(/const VERSION = '(\d+)'/) || [])[1] || '';
    const run = async (network) => {
      const handlers = {};
      const stored = new Map([['./', { from: 'speicher' }]]);
      const cache = { match: async (key) => stored.get(typeof key === 'string' ? key : './') || null, put: async (key, value) => { stored.set(`neu:${key}`, value); }, addAll: async () => {} };
      const fakeSelf = { registration: { scope: 'https://x.test/schaler/' }, location: { origin: 'https://x.test' }, addEventListener: (type, fn) => { handlers[type] = fn; }, clients: { claim: async () => {}, matchAll: async () => [] }, skipWaiting: () => {} };
      const fakeCaches = { open: async () => cache, match: async () => null, keys: async () => [] };
      class FakeResponse { constructor(body, init) { this.body = body; this.status = init && init.status; } }
      new Function('self', 'caches', 'fetch', 'Response', src.replace('const NAV_TIMEOUT = 2500;', 'const NAV_TIMEOUT = 30;'))(fakeSelf, fakeCaches, () => network, FakeResponse);
      let answer = null;
      const waits = [];
      handlers.fetch({ request: { method: 'GET', mode: 'navigate', url: 'https://x.test/schaler/' }, respondWith: (p) => { answer = p; }, waitUntil: (p) => waits.push(p) });
      const t0 = Date.now();
      const response = await Promise.race([answer, new Promise((r) => setTimeout(() => r('zu spät'), 1000))]);
      return { response, ms: Date.now() - t0, stored, waits };
    };
    const hang = await run(new Promise(() => {}));
    check(hang.response && hang.response.from === 'speicher' && hang.ms < 500, `Netz hängt → nach dem Zeitlimit die gespeicherte App (${hang.ms} ms; vorher erst nach dem Abbruch der Anfrage)`);
    const page = (v) => ({ ok: true, from: 'netz', clone() { return { from: 'netz-kopie', text: async () => `<script src="./js/app.js?v=${v}"></script>` }; } });
    const fresh = page(version);
    const online = await run(Promise.resolve(fresh));
    check(online.response === fresh && online.stored.has('neu:./'), 'Netz antwortet → Seite aus dem Netz, im Speicher erneuert');
    const offline = await run(Promise.reject(new Error('offline')));
    check(offline.response && offline.response.from === 'speicher' && offline.ms < 25, `offline → sofort aus dem Speicher (${offline.ms} ms)`);
    let late;
    const slow = new Promise((r) => { late = r; });
    const lateRun = await run(slow);
    late(fresh);
    await Promise.all(lateRun.waits);
    check(lateRun.response.from === 'speicher' && lateRun.stored.has('neu:./'), 'späte Netzantwort wird nach dem Zeitlimit trotzdem gespeichert');
    // Prüfrunde 22.12.: eine späte Seite einer neueren Version gehört nicht in den Speicher dieser Version (sonst startete
    // die App danach offline ohne ihre Module; wie Grundbauer c51692f)
    let lateNew;
    const newerRun = await run(new Promise((r) => { lateNew = r; }));
    lateNew(page(String(Number(version) + 1)));
    await Promise.all(newerRun.waits);
    check(version.length === 12 && newerRun.response.from === 'speicher' && !newerRun.stored.has('neu:./'), 'späte Seite einer neueren Version → nicht in den Speicher dieser Version');
    // LA-4 (Prüfrunde 22.12.): Serverfehler 5xx → die gespeicherte App statt der Fehlerseite; 404 bleibt die Antwort des Servers
    const err = { ok: false, status: 503, from: 'fehler', clone() { return this; } };
    const down = await run(Promise.resolve(err));
    check(down.response && down.response.from === 'speicher' && !down.stored.has('neu:./'), 'Server antwortet 503 → gespeicherte App, nichts gespeichert');
    const missing = { ok: false, status: 404, from: 'fehlt', clone() { return this; } };
    const nf = await run(Promise.resolve(missing));
    check(nf.response === missing, 'Server antwortet 404 → Antwort des Servers');
  });
}

// ---------- Kursabgleich (nur lokal) ----------

const rel = (a, b) => Math.abs(a - b) / Math.max(1e-9, Math.abs(b));

export function compareCases(data) {
  return group(`Kursabgleich (lokal, ${data.cases.length} Fälle)`, (check) => {
    for (const c of data.cases) {
      const tol = c.tol ?? 0.005;
      const m = normalizeModel(merge(defaultModel(), c.model));
      const all = computeAll(m);
      if (all.issues.length) {
        check(false, `${c.id}: Eingabefehler ${all.issues.map((x) => x.path).join(', ')}`);
        continue;
      }
      const got = {};
      if (all.fw) {
        got.v = all.fw.rate ? all.fw.rate.v : undefined;
        got.sigma = all.fw.pressure.sigma;
        got.hs = all.fw.pressure.hs;
        got.F = all.fw.resultants.F;
        got.reactions = all.fw.reactions.map((x) => x.R);
        got.aReq = all.fw.ties ? all.fw.ties.aReq : undefined;
      } else if (all.trench) {
        const r = all.trench;
        got.eah = r.eah;
        got.R = r.wall.levels.map((x) => x.R);
        got.M = r.wall.M;
        got.Mw = r.waler.gov.waler.M;
        got.N = r.strut.gov.strut.N;
        got.Nd = r.strut.Nd;
      } else {
        got.FA = all.buoy.FA;
        got.G = all.buoy.G;
        got.res = all.buoy.res;
      }
      for (const [key, want] of Object.entries(c.expect)) {
        const have = got[key];
        if (Array.isArray(want)) {
          want.forEach((w, i) => w !== null && check(have && rel(have[i], w) <= tol, `${c.id}: ${key}[${i}] = ${fmt(have && have[i])} (Kurs ${w})`));
        } else {
          check(Number.isFinite(have) && rel(have, want) <= tol, `${c.id}: ${key} = ${fmt(have)} (Kurs ${want})`);
        }
      }
    }
  });
}

async function loadCases() {
  if (typeof window === 'undefined') {
    const fs = await import('node:fs');
    const url = new URL('../../data/abgleich/faelle.json', import.meta.url);
    if (!fs.existsSync(url)) return null;
    return JSON.parse(fs.readFileSync(url, 'utf8'));
  }
  if (!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return null;
  try {
    const response = await fetch('/__abgleich/faelle.json', { cache: 'no-store' });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

// ---------- Oberfläche (nur im Browser) ----------

async function uiGroup() {
  return asyncGroup('Oberfläche (im Browser)', async (check) => {
    const frame = document.createElement('iframe');
    frame.style.cssText = 'width:1200px;height:900px;position:absolute;left:-3000px;top:0';
    frame.src = './index.html?lang=de';
    document.body.appendChild(frame);
    await new Promise((resolve) => { frame.onload = resolve; });
    const win = frame.contentWindow;
    for (let i = 0; i < 50 && !win.schaler; i++) await new Promise((r) => setTimeout(r, 100));
    check(!!win.schaler, 'App startet');
    if (!win.schaler) return;
    const doc = frame.contentDocument;
    const options = doc.querySelectorAll('#exampleSelect option');
    check(options.length === EXAMPLES.length + 1, `Beispielauswahl: ${options.length - 1} Beispiele`);
    for (const ex of EXAMPLES) {
      win.schaler.loadExample(ex.id);
      const sol = doc.getElementById('solution');
      check(sol.querySelectorAll('.sol-step').length >= 4, `${ex.id}: Lösungsweg angezeigt`);
      check(sol.querySelector('.katex') !== null, `${ex.id}: Formeln mit KaTeX`);
      check(doc.querySelector('#figure svg') !== null, `${ex.id}: Skizze angezeigt`);
      check(!doc.getElementById('solution').classList.contains('is-stale'), `${ex.id}: Ergebnis aktuell`);
      // Karte „Ergebnis“: Kopf mit Urteil, drei Gruppen, nichts ragt über die Karte hinaus
      const sumBox = doc.getElementById('summary');
      const cardBox = doc.getElementById('resultCard').getBoundingClientRect();
      check(!!sumBox.querySelector('.schr-verdict .schr-verdict-title') && sumBox.querySelectorAll('.schr-panel').length === 3 && [...sumBox.querySelectorAll('.schr-verdict, .schr-panel, .d-head')].every((el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.left >= cardBox.left - 0.5 && b.right <= cardBox.right + 0.5; }), `${ex.id}: Ergebnis mit Urteil und drei Gruppen, alles in der Karte`);
    }
    // Eingabe: ungültige Höhe → Fehler, gültig → wieder aktuell
    win.schaler.loadExample('wall-din');
    const h = doc.querySelector('[data-path="pressure.H"]');
    h.value = 'abc';
    h.dispatchEvent(new win.Event('input', { bubbles: true }));
    win.schaler.update();
    check(doc.getElementById('solution').classList.contains('is-stale'), 'ungültige Höhe: Ergebnis veraltet markiert');
    check(h.getAttribute('aria-invalid') === 'true', 'ungültige Höhe: Feld rot');
    h.value = '3.2';
    h.dispatchEvent(new win.Event('input', { bubbles: true }));
    win.schaler.update();
    check(!doc.getElementById('solution').classList.contains('is-stale'), 'gültige Höhe: wieder aktuell');
    check(win.schaler.state.model.pressure.H === 3.2, 'Höhe im Modell übernommen');
    // Skizze: Schnitt und Ansicht, nur noch im Stil „Schraffur“ (kein Umschalter)
    check(doc.querySelectorAll('#figure .sch-fig-row > .sch-fig-cell > svg').length === 2 && doc.querySelector('#figure .sch-fig-cell svg.sk-section') !== null && doc.querySelector('#figure .sch-fig-cell svg.sk-beamfig') !== null && doc.querySelector('#figureMore svg.sk-front') !== null, 'Skizze: Schnitt und daneben Träger (V, M, w) in einer Reihe, Ansicht unter den Schalungsteilen');
    check(doc.querySelectorAll('#figureCard svg.sk-hatched').length >= 2 && doc.getElementById('styleSwitch') === null, 'Skizze: schraffiert, ohne Umschalter');
    // Schalungsteile unter dem Schnitt: Auswahl wirkt, Ergebnis je Teil
    const parts = doc.getElementById('parts');
    check(parts.querySelectorAll('.sch-part').length === 5 && parts.querySelector('[data-result="sheet"] .sch-pill') !== null, 'Schalungsteile: 5 Zeilen mit Ausnutzung');
    const prof = parts.querySelector('[data-path="members.waler.profile"]');
    prof.value = 'HEB 120';
    prof.dispatchEvent(new win.Event('change', { bubbles: true }));
    check(win.schaler.state.model.members.waler.family === 'HEB' && /HEB 120/.test(doc.getElementById('figureMore').innerHTML), 'Gurtprofil gewählt: Reihe und Querschnitt folgen');
    const spacing = doc.querySelector('#parts [data-path="members.beam.spacing"]');
    spacing.value = 'x';
    spacing.dispatchEvent(new win.Event('input', { bubbles: true }));
    win.schaler.update();
    check(spacing.getAttribute('aria-invalid') === 'true' && doc.getElementById('solution').classList.contains('is-stale'), 'Trägerabstand ungültig: Feld rot, Ergebnis veraltet');
    spacing.value = '0.3';
    spacing.dispatchEvent(new win.Event('input', { bubbles: true }));
    win.schaler.update();
    check(win.schaler.state.model.members.beam.spacing === 0.3 && !doc.getElementById('solution').classList.contains('is-stale'), 'Trägerabstand 0.3 übernommen');
    win.schaler.loadExample('single-brace');
    check(doc.querySelector('#figureMore svg.sk-slabplan') !== null && doc.querySelectorAll('#parts .sch-part').length === 6, 'Stützbock: Grundriss der Bodenplatte und Zeile „Anker in der Bodenplatte“');
    win.schaler.loadExample('wall-din');
    // Bauart: Rahmenschalung im Kopf der Schalungsteile → Zeilen Rahmenelemente und Anker, Gurtlage links weg
    const form = doc.querySelector('#parts [data-path="system.form"]');
    check(form !== null, 'Schalungsteile: Wahl Träger- oder Rahmenschalung');
    form.value = 'panel';
    form.dispatchEvent(new win.Event('change', { bubbles: true }));
    const st = win.schaler.state;
    check(st.model.system.form === 'panel' && !!st.fw.panel && doc.querySelectorAll('#parts .sch-part').length === 2 && doc.querySelector('#parts [data-result="panel"] .sch-pill') !== null, 'Rahmenschalung: Zeilen Rahmenelemente und Anker mit Ausnutzung');
    check(doc.querySelector('.sch-gurts') === null && doc.querySelector('[data-path="system.gurtMode"]') === null, 'Rahmenschalung: Gurtlage links ausgeblendet');
    check(/sk-panel-frame/.test(doc.getElementById('figureMore').innerHTML), 'Rahmenschalung: Ansicht mit Elementraster');
    const ptype = doc.querySelector('#parts [data-path="system.panel.type"]');
    ptype.value = 'doka-frami';
    ptype.dispatchEvent(new win.Event('change', { bubbles: true }));
    check(st.model.system.panel.type === 'doka-frami' && /Frami/.test(doc.getElementById('solution').textContent), 'anderes System gewählt: Lösungsweg folgt');
    const form2 = doc.querySelector('#parts [data-path="system.form"]');
    form2.value = 'girder';
    form2.dispatchEvent(new win.Event('change', { bubbles: true }));
    check(doc.querySelectorAll('#parts .sch-part').length === 5 && doc.querySelector('.sch-gurts') !== null, 'zurück auf Trägerschalung: alle Teile und Gurtlage');
    win.schaler.loadExample('wall-din');
    // Gurte automatisch legen und zurück auf Eingabe
    const mode = doc.querySelector('[data-path="system.gurtMode"]');
    mode.value = 'auto';
    mode.dispatchEvent(new win.Event('change', { bubbles: true }));
    check(doc.querySelector('.sch-gurts') === null && doc.querySelector('[data-path="system.auto.n"]') !== null, 'automatisch: Anzahl statt Tabelle');
    const auto = win.schaler.state.fw.gurts.slice();
    check(auto.length === win.schaler.state.model.system.auto.n, `automatisch: ${auto.length} Gurte gelegt`);
    const mode2 = doc.querySelector('[data-path="system.gurtMode"]'); // Karte neu aufgebaut
    mode2.value = 'manual';
    mode2.dispatchEvent(new win.Event('change', { bubbles: true }));
    check(doc.querySelector('.sch-gurts') !== null && JSON.stringify(win.schaler.state.model.system.gurts) === JSON.stringify(auto), 'zurück auf Eingabe: gelegte Höhen übernommen');
    // Schrift-Zoom: Eingabespalte rechnet die Fensterhöhe zurück (CSS zoom rechnet vh mit)
    // vom gemerkten Zoom unabhängig: erst 100 %, danach den gemerkten Wert zurück
    const zoomBtn = (step) => doc.querySelector(`#zoomControl [data-zoom="${step}"]`);
    const zoomKept = win.localStorage.getItem('baustatik-web-zoom');
    zoomBtn('0').click();
    zoomBtn('-1').click();
    const zr = doc.documentElement;
    check(zr.style.getPropertyValue('--ui-zoom') === zr.style.zoom && zr.style.zoom === '0.9', 'Schrift 90 %: --ui-zoom (gemeinsamer Teil) für die Höhe der Eingabespalte');
    zoomBtn('0').click();
    check(zr.style.getPropertyValue('--ui-zoom') === '1', 'Schrift 100 %: --ui-zoom = 1');
    if (zoomKept === null) win.localStorage.removeItem('baustatik-web-zoom');
    else win.localStorage.setItem('baustatik-web-zoom', zoomKept);
    check(!/sch-zoom/.test([...doc.styleSheets].flatMap((sh) => { try { return [...sh.cssRules].map((r) => r.cssText); } catch { return []; } }).join(' ')), 'keine eigene Zoom-Regel mehr neben der gemeinsamen');
    // Rückgängig
    win.schaler.state.last = null;
    doc.getElementById('newButton').click();
    check(win.schaler.state.model.pressure.H === 3.0, 'Neu: Vorgabewerte');
    // Sprache
    doc.querySelector('#langControl button[data-lang="en"], #langControl button:last-child').click();
    await new Promise((r) => setTimeout(r, 50));
    check(doc.querySelector('[data-l10n="solutionTitle"]').textContent === 'Worked solution', 'Englisch: Titel übersetzt');
    check(/Member/.test(doc.getElementById('inputCards').textContent) && /Fresh concrete/.test(doc.getElementById('inputCards').textContent), 'Englisch: Eingabe übersetzt (Member, Fresh concrete)');
    doc.querySelector('#langControl button[data-lang="de"], #langControl button:first-child').click();
    await new Promise((r) => setTimeout(r, 50));
    check(doc.querySelector('[data-l10n="solutionTitle"]').textContent === 'Lösungsweg', 'zurück auf Deutsch');
    // Grabenverbau: Modus wählen, Lage hinzufügen, Lage über die Eingabe verschieben
    doc.querySelector('#modeSwitch [data-mode="trench"]').click();
    check(win.schaler.state.model.mode === 'trench' && doc.querySelector('[data-path="trench.levels.0"]') !== null && /Lehmann/.test(doc.getElementById('figure').innerHTML), 'Grabenverbau: Lagen, Schnitt mit Erddruck nach Lehmann');
    doc.querySelector('[data-action="add-level"]').click();
    check(win.schaler.state.model.trench.levels.length === 3 && /class="sk-brace-text"[^>]*>C</.test(doc.getElementById('figure').innerHTML), 'Grabenverbau: dritte Lage C im Schnitt');
    const lv = doc.querySelector('[data-path="trench.levels.2"]');
    lv.value = '0.3';
    lv.dispatchEvent(new win.Event('input', { bubbles: true }));
    lv.dispatchEvent(new win.Event('change', { bubbles: true }));
    check(win.schaler.state.model.trench.levels[0] === 0.3, 'Grabenverbau: Lagen nach der Tiefe geordnet');
    doc.querySelector('#modeSwitch [data-mode="pressure"]').click();
    check(win.schaler.state.model.mode === 'pressure', 'zurück auf Schalungsdruck');
    // offizieller Start 22.12.2026: ohne noindex, mit canonical und Vorschaubild (tests.html bleibt noindex)
    const ogImage = doc.querySelector('meta[property="og:image"]');
    check(!doc.querySelector('meta[name="robots"]') && doc.querySelector('link[rel="canonical"]').getAttribute('href') === 'https://oroxzy.github.io/schaler/' && ogImage && /\/schaler\/og-image\.png/.test(ogImage.content), 'Seite: offiziell (ohne noindex, mit canonical und Vorschaubild)');
    // Breitbild: unter 1400 px kein Knopf; bei 1600 px drei Spalten, Griff mit Tasten; Speicher danach wie vorher
    const keep = [WIDE_KEY, SPLIT_KEY].map((key) => [key, win.localStorage.getItem(key)]);
    const wideButton = doc.getElementById('wideButton');
    check(wideButton && win.getComputedStyle(wideButton).display === 'none', 'Breitbild: Knopf unter 1400 px verborgen');
    // Rahmen breit genug auch mit gemerktem Schrift-Zoom (A+ macht die App in CSS-Pixeln schmaler) und oben,
    // sonst steht die klebende Skizzen-Spalte nicht auf gleicher Höhe wie die Ergebnisse
    const zoom = Number(win.getComputedStyle(doc.documentElement).getPropertyValue('--ui-zoom')) || 1;
    // Zeichnet der Rahmen Bilder? In einem verborgenen Fenster (Tab im Hintergrund, Browser verborgen) nicht: Dann misst
    // shared/header.js die Kopfzeile nicht nach (ResizeObserver, im nächsten Bild), --topbar-h bleibt auf dem Stand beim
    // Laden und die klebenden Spalten stehen zu tief (11.12.: live 85 statt 54 px, Eingabe | Skizze | Ergebnis fiel aus).
    let painted = false;
    win.requestAnimationFrame(() => { painted = true; });
    frame.style.width = `${Math.ceil(1600 * Math.max(1, zoom))}px`;
    await new Promise((r) => setTimeout(r, 100));
    check(win.getComputedStyle(wideButton).display !== 'none', 'Breitbild: Knopf ab 1400 px sichtbar');
    // vom gemerkten Zustand unabhängig: erst aus, dann ein und Anteil auf halb und halb
    if (wideButton.getAttribute('aria-pressed') === 'true') wideButton.click();
    check(wideButton.getAttribute('aria-pressed') === 'false' && !doc.documentElement.classList.contains('wide'), 'Breitbild aus: Knopf nicht gedrückt');
    wideButton.click();
    const split = doc.getElementById('wideSplit');
    split.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    win.scrollTo(0, 0);
    await new Promise((r) => setTimeout(r, 100));
    // ohne Bilder von Hand nachmessen wie shared/header.js; zweimal, weil .is-single/.is-wrapped die Abstände ändern
    const handMeasured = !painted;
    if (handMeasured) {
      const bar = doc.querySelector('.topbar');
      const sticky = win.getComputedStyle(bar).position === 'sticky';
      for (let pass = 0; pass < 2; pass++) {
        const brand = bar.querySelector('.brand');
        const actions = bar.querySelector('.actions');
        const layout = headerLayout({ brandTop: brand.offsetTop, brandHeight: brand.offsetHeight, actionsTop: actions.offsetTop, height: bar.offsetHeight, sticky });
        bar.classList.toggle('is-wrapped', layout.wrapped);
        bar.classList.toggle('is-single', !layout.wrapped);
        doc.documentElement.style.setProperty('--topbar-hide', `${sticky ? layout.hide : 0}px`);
        doc.documentElement.style.setProperty('--topbar-h', `${layout.stuck}px`);
      }
    }
    const boxOf = (sel) => doc.querySelector(sel).getBoundingClientRect();
    const fig = boxOf('.wide-figures');
    const res = boxOf('.wide-results');
    const inp = boxOf('.inputs');
    check(doc.documentElement.classList.contains('wide') && wideButton.getAttribute('aria-pressed') === 'true' && win.localStorage.getItem(WIDE_KEY) === '1', 'Breitbild ein: Klasse, Knopf gedrückt, gemerkt');
    check(inp.right <= fig.left && fig.right <= res.left && Math.abs(fig.top - res.top) < 2 && fig.width >= 480 && res.width >= 400, `Breitbild: Eingabe | Skizze | Ergebnis nebeneinander (${Math.round(fig.width)} und ${Math.round(res.width)} px${handMeasured ? '; Seite verborgen, Kopfzeile von Hand nachgemessen' : ''})`);
    check(doc.querySelector('.wide-figures > #figureCard') !== null && doc.querySelector('.wide-results > #resultCard') !== null && doc.querySelector('.wide-results > #solutionCard') !== null, 'Breitbild: Skizze links, Ergebnis und Lösungsweg rechts');
    // Skizzen-Spalte so hoch wie die Eingabe, auch mit Schrift-Zoom (Nutzer 11.12.: bei A− endete sie oberhalb des
    // Fensterrands, die Eingabe nicht)
    const maxH = (sel) => win.getComputedStyle(doc.querySelector(sel)).maxHeight;
    const zoomKept2 = win.localStorage.getItem('baustatik-web-zoom');
    const sameHeight = [];
    for (const step of ['-1', '0']) {
      doc.querySelector(`#zoomControl [data-zoom="${step}"]`).click();
      await new Promise((r) => setTimeout(r, 50));
      sameHeight.push(`${maxH('.wide-figures')} = ${maxH('.inputs')}`);
    }
    if (zoomKept2 === null) win.localStorage.removeItem('baustatik-web-zoom');
    else win.localStorage.setItem('baustatik-web-zoom', zoomKept2);
    check(sameHeight.every((pair) => { const [x, y] = pair.split(' = '); return x === y && x !== 'none'; }), `Breitbild: Skizzen-Spalte so hoch wie die Eingabe bei 90 % und 100 % Schrift (${sameHeight.join(', ')})`);
    split.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await new Promise((r) => setTimeout(r, 50));
    const grown = boxOf('.wide-figures').width;
    check(grown > fig.width + 20 && Number(win.localStorage.getItem(SPLIT_KEY)) > 0.5, `Griff: Ende macht die Skizze breiter (${Math.round(fig.width)} → ${Math.round(grown)} px)`);
    split.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    await new Promise((r) => setTimeout(r, 50));
    check(win.localStorage.getItem(SPLIT_KEY) === null && Math.abs(boxOf('.wide-figures').width - fig.width) < 2, 'Griff: Pos1 setzt zurück auf halb und halb');
    wideButton.click();
    await new Promise((r) => setTimeout(r, 100));
    check(!doc.documentElement.classList.contains('wide') && boxOf('#resultCard').top > boxOf('#figureCard').bottom - 1, 'Breitbild aus: wieder untereinander');
    {
      // Meldung direkt an der Eingabe: Bock zu niedrig → Auswahl rot, Zeile rot, Kurztext darunter; behoben → weg
      win.schaler.loadExample('single-panel');
      const setField = (path, value) => {
        const el = doc.querySelector(`[data-path="${path}"]`);
        el.value = value;
        el.dispatchEvent(new win.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
        if (el.tagName !== 'SELECT') el.dispatchEvent(new win.Event('change', { bubbles: true }));
        win.schaler.update();
      };
      setField('pressure.H', '3.2');
      setField('system.brace.frame', 'hb-sb325');
      const bock = doc.querySelector('[data-path="system.brace.frame"]');
      const mark = doc.querySelector('#part-frame .sch-mark.error');
      check(bock.getAttribute('aria-invalid') === 'true' && !!mark && bock.getAttribute('aria-describedby') === mark.id && doc.getElementById('part-frame').classList.contains('has-error') && /Bock zu niedrig/.test(mark.textContent) && mark.textContent.length < doc.querySelector('#inputIssues li').textContent.length, 'Bock zu niedrig: Auswahl aria-invalid + aria-describedby, Zeile rot, Kurztext unter der Auswahl');
      check(win.getComputedStyle(bock).borderTopColor === win.getComputedStyle(doc.querySelector('[data-path="pressure.H"]')).borderTopColor ? false : true, 'Bock zu niedrig: Auswahl rot umrandet');
      const go = mark.querySelector('.sch-mark-go');
      // Prüfer 23.12. (3): Neuberechnung baut die Meldung neu – der Fokus auf „mehr ↓“ bleibt dort statt auf body
      go.focus();
      win.schaler.update();
      check(!!doc.activeElement && doc.activeElement.classList.contains('sch-mark-go') && !!doc.activeElement.closest('#part-frame'), 'Neuberechnung: Fokus bleibt auf „mehr ↓“ der Meldung');
      doc.querySelector('#part-frame .sch-mark-go').click();
      check(doc.querySelector('#inputIssues li').classList.contains('sch-flash'), '„mehr ↓“ führt zur ganzen Meldung im Ergebnis');
      check(doc.getElementById('parts').scrollWidth <= doc.getElementById('parts').clientWidth + 1, 'Markierung sprengt die Schalungsteile nicht');
      setField('system.brace.frame', 'doka-variabel-a');
      setField('pressure.H', '2.7');
      const bock2 = doc.querySelector('[data-path="system.brace.frame"]');
      check(!doc.querySelector('.sch-mark') && !bock2.hasAttribute('aria-invalid') && !bock2.hasAttribute('aria-describedby') && !doc.querySelector('.has-error'), 'behoben: Markierung, aria-invalid und aria-describedby sind weg');
      win.schaler.loadExample('trench-sheets');
      setField('trench.h', '5.6');
      const prof = doc.querySelector('[data-path="trench.waler.profile"]');
      check(prof.classList.contains('sch-bad') && !prof.hasAttribute('aria-invalid') && /Nachweis nicht erfüllt/.test(doc.getElementById(prof.getAttribute('aria-describedby')).textContent), 'Graben: Longarine überlastet → Profil rot mit „Nachweis nicht erfüllt“, ohne aria-invalid');
    }
    {
      win.schaler.loadExample('single-panel');
      const m = doc.querySelector('[data-path="pressure.method"]');
      m.value = 'hydro';
      m.dispatchEvent(new win.Event('change', { bubbles: true }));
      win.schaler.update();
      const row = doc.getElementById('part-panel');
      const mk = row && row.querySelector('.sch-mark');
      check(!!mk && row.classList.contains('has-error') && mk.classList.contains('error') && !mk.classList.contains('warn') && row.querySelector('[data-path="system.panel.type"]').classList.contains('sch-bad'), 'Rahmenelemente überlastet (hydrostatisch): Warnung am Feld rot wie die Zeile, nicht orange');
      win.schaler.loadExample('single-panel');
    }
    {
      // Ein Klick (fixit.js): „Lösung: … wählen“ bzw. „Langsamer betonieren“ an der roten Meldung, ein Schritt für ↶,
      // „Alles passend machen“
      const setField = (path, value) => {
        const el = doc.querySelector(`[data-path="${path}"]`);
        el.value = value;
        el.dispatchEvent(new win.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
        if (el.tagName !== 'SELECT') el.dispatchEvent(new win.Event('change', { bubbles: true }));
        win.schaler.update();
      };
      const st = win.schaler.state;
      const bar = doc.getElementById('fitAllBar');
      win.schaler.loadExample('single-panel');
      check(bar.hidden && !doc.querySelector('.sch-fix, .sch-parts-head [data-fitall]'), 'Beispiel passt: weder „Lösung“ noch „Alles passend machen“');
      setField('system.panel.type', 'peri-trio83');
      setField('pressure.H', '3.2');
      setField('system.brace.frame', 'hb-sb325');
      setField('pressure.rate.v', '3.3');
      await win.schaler.fixesDone();
      // nur nachgewiesene Teile: kein Bock mit Belastungstabelle reicht – statt „Lösung“ der v-Knopf an der Meldung
      const toastText = () => doc.getElementById('toast').textContent;
      const closeToast = () => { const c = doc.querySelector('#toast .toast-close'); if (c) c.click(); };
      const slow = doc.querySelector('#part-frame .sch-mark.error .sch-fix[data-slow]');
      check(!!slow && slow.tagName === 'BUTTON' && slow.type === 'button' && slow.textContent === 'Langsamer betonieren: v = 2.4 m/h' && slow.getAttribute('aria-label') === 'Stützbock: Langsamer betonieren: v = 2.4 m/h' && doc.querySelectorAll('.sch-fix').length === 1 && !doc.querySelector('.sch-fix[data-fix]'), `Bildfall: kein Knopf „Lösung“ (nur „prüfen“ wäre möglich), dafür „Langsamer betonieren: v = 2.4 m/h“ in der roten Meldung am Bock (${slow && slow.textContent})`);
      // Prüfrunde 23.12. (1): „Alles passend machen“ nur, wenn es etwas ändert – im Bildfall hat kein Teil eine Lösung
      check(bar.hidden && !doc.querySelector('.sch-parts-head [data-fitall]'), 'Bildfall: kein „Alles passend machen“ (es änderte nichts), weder im Ergebnis noch im Kopf der Schalungsteile');
      const steps = st.undo.length;
      slow.click();
      check(st.model.pressure.rate.v === 2.4 && st.model.system.brace.frame === 'hb-sb325' && st.model.system.panel.type === 'peri-trio83' && st.undo.length === steps + 1 && doc.activeElement === doc.querySelector('[data-path="pressure.rate.v"]') && /^Geändert: Steiggeschwindigkeit → 2\.4 m\/h\./.test(toastText()) && !doc.querySelector('.sch-pill.bad, .sch-fix') && bar.hidden, 'v-Knopf: nur v = 2.4 m/h gesetzt, Bock bleibt, ein Schritt für ↶, Fokus auf v, nichts mehr rot');
      doc.getElementById('undoButton').click();
      check(st.model.pressure.rate.v === 3.3 && st.undo.length === steps, '↶ holt v = 3.3 m/h in einem Schritt zurück');
      // Bock zu niedrig: es gibt einen nachgewiesenen Bock – Knopf „Lösung“, ein Schritt für ↶, Fokus auf der Auswahl
      win.schaler.loadExample('single-panel');
      setField('pressure.H', '3.2');
      setField('system.brace.frame', 'hb-sb325');
      await win.schaler.fixesDone();
      const fix = doc.querySelector('#part-frame .sch-mark.error .sch-fix[data-fix]');
      check(!!fix && fix.textContent === 'Lösung: Doka Abstützbock Variabel, Typ B (aufgestockt) wählen' && fix.getAttribute('aria-label') === 'Stützbock: Doka Abstützbock Variabel, Typ B (aufgestockt) wählen' && !doc.querySelector('[data-slow]') && !bar.hidden, `Bock zu niedrig: Knopf „Lösung: … wählen“ in der roten Meldung, kein v-Knopf, „Alles passend machen“ da (${fix && fix.textContent})`);
      // (8): alter Knopf, gleich nach dem Tippen geklickt (Anzeige noch nicht neu): ändert nichts, die Anzeige kommt neu
      const typed = doc.querySelector('[data-path="pressure.H"]');
      typed.value = '4.6';
      typed.dispatchEvent(new win.Event('input', { bubbles: true }));
      const steps0 = st.undo.length;
      fix.click();
      const fresh = doc.querySelector('#part-frame .sch-fix');
      check(st.model.system.brace.frame === 'hb-sb325' && st.model.pressure.H === 4.6 && st.undo.length === steps0 && !doc.body.contains(fix), `Knopf nach neuer Eingabe (H = 4.6 m, Anzeige noch alt): wählt nichts anderes als beschriftet, ändert nichts, Anzeige neu (${fresh ? fresh.textContent : 'Suche läuft'})`);
      setField('pressure.H', '3.2');
      await win.schaler.fixesDone();
      const fix2 = doc.querySelector('#part-frame .sch-mark.error .sch-fix[data-fix]');
      const steps2 = st.undo.length;
      if (fix2) fix2.click();
      check(st.model.system.brace.frame === 'doka-variabel-b' && st.undo.length === steps2 + 1 && doc.activeElement === doc.querySelector('[data-path="system.brace.frame"]') && /^Geändert: Stützbock → Doka Abstützbock Variabel, Typ B \(aufgestockt\)\.Rückgängig$/.test(toastText()), 'Klick: Bock gewählt, ein Schritt für ↶, Fokus auf der Auswahl, Meldung unten');
      doc.getElementById('undoButton').click();
      check(st.model.system.brace.frame === 'hb-sb325' && st.undo.length === steps2, '↶ holt den Hünnebeck 325 in einem Schritt zurück');
      // (6): ungültiger Text in einem verdeckten Feld (Betonierleistung „abc“) bleibt nach dem Klick erhalten
      win.schaler.loadExample('single-panel');
      setField('pressure.rate.mode', 'output');
      setField('pressure.rate.Q', 'abc');
      setField('pressure.rate.mode', 'direct');
      setField('pressure.H', '3.2');
      setField('system.brace.frame', 'hb-sb325');
      await win.schaler.fixesDone();
      const rawFix = doc.querySelector('.sch-fix[data-fix]');
      if (rawFix) rawFix.click();
      setField('pressure.rate.mode', 'output');
      const qField = doc.querySelector('[data-path="pressure.rate.Q"]');
      check(!!rawFix && st.model.system.brace.frame === 'doka-variabel-b' && st.raw['pressure.rate.Q'] === 'abc' && Number.isNaN(st.model.pressure.rate.Q) && qField.value === 'abc' && qField.getAttribute('aria-invalid') === 'true', `Lösung geklickt: ungültige Betonierleistung „abc“ bleibt als Text und als Fehler stehen (Rohtext ${st.raw['pressure.rate.Q']}, Feld ${qField && qField.value})`);
      // Anker über 100 % ohne Meldung am Feld: Knopf unter dem Ergebnis der Zeile
      win.schaler.loadExample('wall-din');
      setField('system.tie.spacingMode', 'given');
      setField('system.tie.spacing', '1.6');
      await win.schaler.fixesDone();
      const tieFix = doc.querySelector('#part-tie [data-result] .sch-fix');
      check(!!tieFix && tieFix.textContent === 'Lösung: Doka Ankerstab 20,0 wählen', 'Anker überlastet: Knopf unter dem Ergebnis der Zeile');
      // keine vollständige Lösung: Meldung bleibt stehen, sagt, was hilft, und hat den v-Knopf
      const overCase = () => {
        win.schaler.loadExample('single-panel');
        setField('system.panel.type', 'peri-trio');
        setField('pressure.rate.v', '4');
      };
      overCase();
      await win.schaler.fixesDone();
      const panelSlow = doc.querySelector('#part-panel .sch-fix[data-slow]');
      check(!!panelSlow && panelSlow.textContent === 'Langsamer betonieren: v = 2.4 m/h' && !!doc.querySelector('#part-frame .sch-fix[data-fix]') && !bar.hidden, 'Rahmenelemente über p_zul (bleiben fest): v-Knopf dort, am Bock der Knopf „Lösung“, „Alles passend machen“ da');
      doc.querySelector('#fitAllBar [data-fitall]').click();
      await win.schaler.fixesDone();
      const action = doc.querySelector('#toast .toast-action');
      check(st.model.system.panel.type === 'peri-trio' && st.model.system.brace.frame === 'meva-stb300' && st.model.pressure.rate.v === 4 && /keine vollständige Lösung.*v ≤ 2\.4 m\/h/.test(toastText()) && !!action && action.textContent === 'Langsamer betonieren: v = 2.4 m/h' && !!doc.querySelector('#toast .toast-close'), `keine Lösung: Bock gewählt, Rahmenschalung und v bleiben, Meldung bleibt stehen (✕) mit v ≤ 2.4 m/h und dem v-Knopf (${st.model.system.brace.frame})`);
      const steps3 = st.undo.length;
      action.click();
      check(st.model.pressure.rate.v === 2.4 && st.undo.length === steps3 + 1 && /^Geändert: Steiggeschwindigkeit → 2\.4 m\/h\./.test(toastText()) && bar.hidden && !doc.querySelector('.sch-pill.bad'), 'v-Knopf in der Meldung: v = 2.4 m/h, ein Schritt für ↶, danach passt alles');
      doc.getElementById('undoButton').click();
      check(st.model.pressure.rate.v === 4 && st.undo.length === steps3, '↶ nach dem v-Knopf der Meldung: ein Schritt zurück');
      // (3): stehende Meldung gilt nur für ihre Eingabe – nach neuer Eingabe bzw. Wechsel zum Graben weg
      overCase();
      await win.schaler.fixesDone();
      doc.querySelector('#fitAllBar [data-fitall]').click();
      await win.schaler.fixesDone();
      const stuck = !doc.getElementById('toast').hidden && /keine vollständige Lösung/.test(toastText());
      setField('pressure.H', '2.0');
      await win.schaler.fixesDone();
      const afterH = doc.getElementById('toast').hidden || !/keine vollständige Lösung/.test(toastText());
      overCase();
      await win.schaler.fixesDone();
      doc.querySelector('#fitAllBar [data-fitall]').click();
      await win.schaler.fixesDone();
      win.schaler.loadExample('trench-sheets');
      await win.schaler.fixesDone();
      const afterMode = doc.getElementById('toast').hidden || !/keine vollständige Lösung/.test(toastText());
      check(stuck && afterH && afterMode, 'Meldung „keine vollständige Lösung“ mit v-Knopf fällt weg nach H = 2.0 m und nach dem Wechsel zum Graben (kein Klick ins Leere)');
      closeToast();
      // ohne v im Verfahren (hydrostatisch): kein v-Knopf, auch nicht in der Meldung
      win.schaler.loadExample('single-panel');
      const method = doc.querySelector('[data-path="pressure.method"]');
      method.value = 'hydro';
      method.dispatchEvent(new win.Event('change', { bubbles: true }));
      win.schaler.update();
      await win.schaler.fixesDone();
      doc.querySelector('#fitAllBar [data-fitall]').click();
      await win.schaler.fixesDone();
      check(!doc.querySelector('[data-slow]') && !doc.querySelector('#toast .toast-action') && /in niedrigeren Abschnitten betonieren/.test(toastText()), 'hydrostatisch: kein v-Knopf, die Meldung rät zu niedrigeren Abschnitten');
      closeToast();
      // (7): Rechnung bricht ab – Knöpfe weg, die laufende Suche setzt sie nicht wieder hin, kein Absturz in placeFixes
      overCase();
      await win.schaler.fixesDone();
      const sol = doc.getElementById('solution');
      const errs = [];
      const keepError = win.console.error;
      win.console.error = (...args) => { errs.push(args.map((x) => String(x && x.message ? x.message : x)).join(' ')); };
      Object.defineProperty(sol, 'innerHTML', { configurable: true, set() { throw new Error('Testabsturz'); } });
      try {
        setField('pressure.rate.v', '3.4');
        await new Promise((resolve) => setTimeout(resolve, 300));
        await win.schaler.fixesDone();
      } finally {
        delete sol.innerHTML;
        win.console.error = keepError;
      }
      check(!doc.querySelector('.sch-fix') && bar.hidden && !doc.querySelector('.sch-parts-head [data-fitall]') && !errs.some((x) => /not iterable|placeFixes/.test(x)), `Rechnung bricht ab: keine Knöpfe, auch nicht nach der Suche; kein Folgefehler (${errs.length} Meldungen: ${errs.map((x) => x.slice(0, 40)).join(' | ')})`);
      win.schaler.update();
      // (2): Suche in Stücken – keine lange Aufgabe, während sie läuft (vorher bis 795 ms bei single-brace mit v = 8)
      win.schaler.loadExample('single-brace');
      await win.schaler.fixesDone();
      const longTasks = [];
      const canWatch = win.PerformanceObserver && (win.PerformanceObserver.supportedEntryTypes || []).includes('longtask');
      const watch = canWatch ? new win.PerformanceObserver((list) => { for (const e of list.getEntries()) longTasks.push(Math.round(e.duration)); }) : null;
      setField('pressure.rate.v', '8');
      // erst nach dem Zeichnen der neuen Anzeige messen (die Suche beginnt 80 ms später): gemessen wird nur die Suche
      await new Promise((resolve) => { win.requestAnimationFrame(() => setTimeout(resolve, 0)); setTimeout(resolve, 40); });
      if (watch) watch.observe({ type: 'longtask' });
      await win.schaler.fixesDone();
      await new Promise((resolve) => setTimeout(resolve, 50));
      if (watch) watch.disconnect();
      check(!canWatch || Math.max(0, ...longTasks) < 150, canWatch ? `Suche nach v = 8 m/h in Stücken: längste Aufgabe ${Math.max(0, ...longTasks)} ms (${longTasks.length} über 50 ms)` : 'Suche in Stücken: Browser meldet keine langen Aufgaben (nicht messbar)');
      // Graben: zwei Knöpfe an den Profilen, danach nichts mehr rot
      win.schaler.loadExample('trench-sheets');
      setField('trench.h', '5.6');
      await win.schaler.fixesDone();
      check(doc.querySelectorAll('#inputCards .sch-mark.error .sch-fix').length === 2 && !bar.hidden, 'Graben h = 5.6 m: Knöpfe an Wand und Longarine, „Alles passend machen“ im Ergebnis');
      doc.querySelector('#fitAllBar [data-fitall]').click();
      await win.schaler.fixesDone();
      check(st.model.trench.h === 5.6 && !doc.querySelector('.sch-mark.error') && bar.hidden, 'Graben: alles passend, Tiefe bleibt');
      // Druck: Knöpfe nicht im Ausdruck
      const css = [...doc.styleSheets].flatMap((sh) => { try { return [...sh.cssRules]; } catch { return []; } }).map((r) => r.cssText).join('\n');
      check(/@media print \{\s*\.sch-fix, \.sch-fix-row, \.sch-fitall, \.sch-fitall-btn \{ display: none !important; \}/.test(css), 'Ausdruck ohne Knöpfe „Lösung“ und „Alles passend machen“');
      win.schaler.loadExample('single-panel');
    }
    for (const [key, value] of keep) {
      if (value === null) win.localStorage.removeItem(key);
      else win.localStorage.setItem(key, value);
    }
    frame.remove();
  });
}

// Die Prüfungen vergleichen deutsche Texte: immer auf Deutsch rechnen, auch wenn im Browser Englisch gewählt ist.
// Danach Sprache und gespeicherte Wahl wie vorher (die Oberflächenprüfung klickt DE | EN, das speichert die Wahl).
// Meldung direkt an der Eingabe (results.js fieldMarks, app.js applyMarks): Eingabefehler, Warnungen mit Feld und
// nicht erfüllte Nachweise stehen am zugehörigen Feld; behoben → keine Markierung
function marksGroup() {
  return group('Meldung direkt an der Eingabe', (check) => {
    const E = (id, fn = () => {}) => { const m = exampleModel(exampleById(id)); fn(m); return m; };
    const marksOf = (m) => { const all = computeAll(m); return { all, ...fieldMarks(m, all) }; };
    const long = 'Bock zu niedrig: Die oberste Ankerlage liegt bei 4.83 m, der Bock reicht nur bis 2.81 m. Der Riegel dort ist nicht angeschlossen. Passend wäre z. B. PERI SB-2.';
    check(shortText(long) === 'Bock zu niedrig: Die oberste Ankerlage liegt bei 4.83 m, der Bock reicht nur bis 2.81 m.', 'Kurztext: erster Satz, Dezimalpunkt und „m.“ richtig getrennt');
    check(shortText('Passend wäre z. B. PERI SB-2 (S. 12) oder so. Dann weiter.') === 'Passend wäre z. B. PERI SB-2 (S. 12) oder so.', 'Kurztext: „z. B.“ und „S. 12“ beenden den Satz nicht');
    const cut = shortText(`${'Wort '.repeat(60)}Ende`);
    check(cut.length <= 152 && cut.endsWith(' …') && shortText('Kurz') === 'Kurz', 'Kurztext: höchstens 150 Zeichen, am Wort gekürzt mit „…“');
    // Stützbock zu niedrig (Wunsch des Nutzers): Fehler an der Auswahl des Bocks
    const low = marksOf(E('single-panel', (m) => { m.pressure.H = 3.2; m.system.brace.frame = 'hb-sb325'; syncCatalog(m, 'system.brace.frame'); }));
    const lowMark = low.marks[0];
    check(low.marks.length === 1 && lowMark.path === 'system.brace.frame' && lowMark.kind === 'error' && /^Bock zu niedrig: .* reicht nur bis 2\.81 m\.$/.test(lowMark.short) && lowMark.text === low.all.issues[0].text && lowMark.list === 'inputIssues' && lowMark.index === 0, `Bock zu niedrig: Fehler am Feld system.brace.frame, Kern „${lowMark && lowMark.short}“, volle Meldung unverändert im Ergebnis`);
    const fine = marksOf(E('single-panel'));
    check(fine.marks.length === 0 && Object.keys(fine.rows).length === 0, 'Beispiel unverändert (Problem behoben): keine Markierung');
    for (const ex of EXAMPLES) {
      const r = marksOf(E(ex.id));
      check(r.marks.every((k) => k.kind === 'warn') && !Object.values(r.rows).includes('bad'), `${ex.id}: Beispiel ohne rote Markierung`);
    }
    // Warnung mit Feld: orange, mit Platz der Meldung im Ergebnis
    const own = E('single-brace', (m) => { m.system.brace.frame = 'custom'; syncCatalog(m, 'system.brace.frame'); });
    const ownR = marksOf(own);
    const ownMsgs = messages(own, ownR.all);
    check(ownR.marks.length >= 1 && ownR.marks.every((k) => k.kind === 'warn' && k.list === 'messages' && ownMsgs[k.index].text === k.text && ownMsgs[k.index].kind === 'warn') && ownR.marks.some((k) => k.path === 'system.brace.frame') && ownR.rows.frame === 'warn', 'eigener Bock: Warnung orange an system.brace.frame, Zeile „Stützbock“ orange');
    check(ownMsgs.filter((x) => x.kind === 'note' && x.path).every((x) => !ownR.marks.some((k) => k.text === x.text)), 'Hinweise (note) markieren kein Feld');
    // Nachweis nicht erfüllt: Zeile der Schalungsteile rot
    const weak = marksOf(E('wall-members', (m) => { m.members.waler.profile = 'UPN 80'; m.system.tie.spacingMode = 'given'; m.system.tie.spacing = 3; }));
    check(weak.all.issues.length === 0 && weak.rows.waler === 'bad' && weak.rows.tie === 'bad' && weak.rows.sheet === undefined, `Gurt und Anker überlastet: Zeilen rot (${Object.keys(weak.rows).join(', ')})`);
    // Graben: Nachweis am Profil, Eingabefehler am Feld, Verbaubox an der Plattenlänge
    const deep = marksOf(E('trench-sheets', (m) => { m.trench.h = 5.6; }));
    check(deep.all.issues.length === 0 && deep.marks.some((k) => k.path === 'trench.sheet.profile' && k.kind === 'bad' && /Ausnutzung \d+ %/.test(k.short)) && deep.marks.some((k) => k.path === 'trench.waler.profile' && k.kind === 'bad'), 'Graben h = 5.6 m: Wand und Longarine rot am Profil mit Ausnutzung');
    const gam = marksOf(E('trench-sheets', (m) => { m.trench.gamma = 100; }));
    check(gam.marks.length === 1 && gam.marks[0].path === 'trench.gamma' && gam.marks[0].kind === 'error', 'Graben: Wichte 100 → Fehler am Feld trench.gamma');
    const box = marksOf(E('trench-box', (m) => { m.trench.p = 80; }));
    check(box.marks.length === 1 && box.marks[0].path === 'trench.box.L' && box.marks[0].kind === 'bad' && box.marks[0].list === 'messages', 'Verbaubox überlastet: rot an der Plattenlänge, mit Meldung');
    const prop = marksOf(E('trench-sheets', (m) => { m.trench.strut.family = 'PROP'; normalizeTrench(m.trench); }));
    check(prop.all.issues.length === 0 && prop.marks.filter((k) => k.path === 'trench.strut.profile').length === 1 && prop.marks.some((k) => k.path === 'trench.strut.profile' && k.kind === 'bad' && k.list === 'messages'), 'Deckenstütze als Spriess: rot an der Auswahl, mit der Meldung dazu (nicht doppelt)');
    const pit = marksOf(E('trench-pit', (m) => { m.trench.h = 6; }));
    check(pit.marks.length >= 1 && pit.marks.every((k) => k.kind === 'error' && k.path.startsWith('trench.')), 'Baugrube h = 6 m: Eingabefehler am Feld');
    const buoy = marksOf(E('buoy-pipes', (m) => { m.buoyancy.gammaG = 2; }));
    check(buoy.marks.length === 1 && buoy.marks[0].path === 'buoyancy.gammaG' && buoy.marks[0].kind === 'error', 'Auftrieb: γ_G = 2 → Fehler am Feld');
    setLanguage('en', { store: false });
    const en = marksOf(E('single-panel', (m) => { m.pressure.H = 3.2; m.system.brace.frame = 'hb-sb325'; syncCatalog(m, 'system.brace.frame'); }));
    check(/^Frame too low: .* only reaches 2\.81 m\.$/.test(en.marks[0].short), 'Englisch: Kurztext „Frame too low: … only reaches 2.81 m.“');
    setLanguage('de', { store: false });
  });
}

// Ein Klick zur passenden Auswahl (fixit.js; Wunsch des Nutzers 23.12.: „meistens hat man die gewählte Rahmenschalung,
// alles andere könnte man dazu mieten oder besorgen“): Lösung je Teil, „Alles passend machen“, keine Lösung mit Hinweis
function fixitGroup() {
  return asyncGroup('Ein Klick: Lösung je Teil und „Alles passend machen“', async (check) => {
    const E = (id, fn = () => {}) => { const m = exampleModel(exampleById(id)); fn(m); return m; };
    const ANCHOR_BASES_KIND = (id) => ANCHOR_BASES[id] && ANCHOR_BASES[id].kind;
    // alles ≤ 100 % und ohne Fehler: keine rote Zeile, keine rote Markierung
    const fits = (m) => { const ev = fitEvaluate(m); return !ev.issues.length && !Object.values(ev.rows).includes('bad') && !ev.marks.some((k) => k.kind === 'bad' || k.kind === 'error'); };
    // nur mietbare Teile geändert: jedes geänderte Blatt des Modells liegt unter einem erlaubten Pfad
    const RENT = ['system.brace.frame', 'system.brace.spacingMode', 'system.brace.anchor', 'system.brace.count', 'system.brace.b', 'system.brace.hd', 'system.brace.anchorAngle', 'system.tie.type', 'system.back.base', 'system.tie.spacingMode', 'members.waler.family', 'members.waler.profile', 'members.waler.count', 'members.waler.length', 'members.waler.layout', 'trench.sheet.family', 'trench.sheet.profile', 'trench.post.family', 'trench.post.profile', 'trench.waler.family', 'trench.waler.profile', 'trench.waler.count', 'trench.strut.family', 'trench.strut.profile', 'trench.box.type', 'trench.box.L', 'trench.box.H', 'trench.box.top'];
    const diff = (a, b, at = '') => {
      if (a && b && typeof a === 'object' && typeof b === 'object') return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) => diff(a[k], b[k], at ? `${at}.${k}` : k));
      return Object.is(a, b) ? [] : [at];
    };
    const onlyRent = (a, b) => diff(a, b).filter((x) => !RENT.some((r) => x === r || x.startsWith(`${r}.`)));
    // nur nachgewiesene Teile: keine Zeile zeigt danach neu „prüfen“
    const newChecks = (a, b) => { const ra = fitEvaluate(a).rows; return Object.entries(fitEvaluate(b).rows).filter(([k, x]) => x === 'warn' && !ra[k]).map(([k]) => k); };
    // Prüfrunde 23.12. (5): neue Warnungen (auch ohne Feld, z. B. „Sehr enge Bockstellung“) schliessen eine Lösung aus
    const warnKeys = (m) => fitEvaluate(m).msgs.filter((x) => x.kind === 'warn').map((x) => `${x.path || ''}|${x.text.replace(/[−-]?\d+(?:[.,]\d+)*/g, '#')}`);
    const newWarns = (a, b) => { const wa = warnKeys(a); return warnKeys(b).filter((k) => !wa.includes(k)); };
    const ok = (label, m, more = () => true) => {
      const before = JSON.stringify(m);
      const r = fitAll(m);
      const other = onlyRent(m, r.model);
      const warn = [...newChecks(m, r.model), ...newWarns(m, r.model).map((k) => k.slice(0, 50))];
      check(r.ok && fits(r.model) && !other.length && !warn.length && JSON.stringify(m) === before && more(r), `${label}: alles ≤ 100 % ohne Fehler, nur mietbare und nachgewiesene Teile geändert${other.length ? ` (auch ${other.join(', ')})` : ''}${warn.length ? ` („prüfen“: ${warn.join(', ')})` : ''} – ${r.message}`);
      return r;
    };

    // Bildfall des Nutzers: PERI TRIO 330 mit DW 20 und Hünnebeck-Stützbock 325, H = 3.20 m, v = 3.3 m/h → σ = 74 kN/m²
    // > 60 kN/m² des Bocks (123 %)
    const bild = E('single-panel', (m) => {
      m.system.panel.type = 'peri-trio83'; syncCatalog(m, 'system.panel.type');
      m.pressure.H = 3.2; m.system.brace.frame = 'hb-sb325'; syncCatalog(m, 'system.brace.frame'); m.pressure.rate.v = 3.3;
    });
    const st = fitState(bild);
    check(st.needed && st.slots.map((x) => x.id).join() === 'frame' && !st.held.length && fitEvaluate(bild).rows.frame === 'bad', 'Bildfall: nur der Stützbock passt nicht (rot, 123 %), Knopf nötig');
    // nur nachgewiesene Teile (Rückmeldung 23.12.): ein Bock ohne Belastungstabelle (Doka Universal, nur „prüfen“) ist
    // keine Lösung – kein Teileknopf, „Alles passend machen“ lässt den Bock stehen
    const before = JSON.stringify(bild);
    check(fixSlot(bild, 'frame') === null && JSON.stringify(bild) === before, 'Bildfall: kein Bock mit Belastungstabelle reicht für σ = 74 kN/m² – kein Knopf „Lösung“ (Doka Universal wäre nur „prüfen“)');
    const all = fitAll(bild);
    check(!all.ok && !all.changes.length && JSON.stringify(all.model) === before && /^Keine vollständige Lösung – über 100 % bleibt: Stützbock\. Was hilft: langsamer betonieren: v ≤ 2\.4 m\/h\.$/.test(all.message), `Bildfall: „Alles passend machen“ ändert nichts (auch v nicht) und nennt v (${all.message})`);
    const v24 = (v) => { const c = cloneModel(bild); c.pressure.rate.v = v; return fitEvaluate(c).rows.frame; };
    check(vLimit(bild, (ev) => !ev.issues.length && ev.rows.frame !== 'bad') === 2.4 && v24(2.4) !== 'bad' && v24(2.5) === 'bad', 'v-Grenze stimmt: bei 2.4 m/h passt Hünnebeck 325, bei 2.5 m/h nicht');
    // eigener Knopf „Langsamer betonieren: v = 2.4 m/h“: setzt nur v, danach passt es (am Bock und für alles)
    const slowFrame = slowerFix(bild, 'frame');
    const slowAll = slowerFix(bild);
    check(!!slowFrame && slowFrame.v === 2.4 && slowFrame.label === 'Langsamer betonieren: v = 2.4 m/h' && slowFrame.model.pressure.rate.v === 2.4 && diff(bild, slowFrame.model).join() === 'pressure.rate.v' && fits(slowFrame.model) && slowFrame.changes.length === 1 && slowFrame.changes[0].title === 'Steiggeschwindigkeit' && slowFrame.changes[0].to === '2.4 m/h' && JSON.stringify(bild) === before, `v-Knopf am Bock: ${slowFrame && slowFrame.label}, nur pressure.rate.v geändert, danach passt alles`);
    check(!!slowAll && slowAll.v === 2.4 && slowAll.model.pressure.rate.v === 2.4, 'v-Knopf in der Meldung (für alles): ebenfalls v = 2.4 m/h');
    check(slowerFix(E('single-panel')) === null && slowerFix(cloneModel(slowFrame.model), 'frame') === null, 'v-Knopf nur, wenn etwas nicht passt (Beispiel, nach dem Klick: keiner)');
    // Bock zu niedrig (Fehler am Bock): kleinster Bock desselben Herstellers wie die Rahmenschalung (Doka Framax)
    const low = E('single-panel', (m) => { m.pressure.H = 3.2; m.system.brace.frame = 'hb-sb325'; syncCatalog(m, 'system.brace.frame'); });
    const lowFix = fixSlot(low, 'frame');
    check(fitEvaluate(low).issues.length === 1 && lowFix && lowFix.model.system.brace.frame === 'doka-variabel-b' && fits(lowFix.model), `Bock zu niedrig: Lösung ${lowFix && lowFix.name} (Doka wie die Framax, nicht der grösste)`);
    ok('Bock zu niedrig', low, (r) => r.model.system.brace.frame === 'doka-variabel-b');
    // vorgegebener Bockabstand über Tabelle, Anker und Gurt überlastet: erst „berechnen“ – das reicht für alles
    ok('Bockabstand 2.50 m', E('single-brace', (m) => { m.system.brace.spacingMode = 'given'; m.system.brace.spacing = 2.5; }), (r) => r.changes.length === 1 && r.model.system.brace.spacingMode === 'calc' && r.model.system.brace.frame === 'doka-variabel-b' && /^Geändert: Bockabstand → berechnen\.$/.test(r.message));
    // Anker in der Bodenplatte: Abstand höchstens 1.2 m mit einem EFCO BA 15 (32 kN) je Bock → stärker, gleiche Art
    const slab = E('single-brace', (m) => { m.system.brace.spacingMode = 'given'; m.system.brace.spacing = 1.2; m.system.brace.anchor = 'ba15gfk'; });
    const slabFix = fixSlot(slab, 'slab');
    check(fitState(slab).slots.some((x) => x.id === 'slab') && slabFix && ANCHOR_BASES_KIND(slabFix.model.system.brace.anchor) === 'cast' && slabFix.model.system.brace.count === 2 && slabFix.model.system.brace.anchor === 'loop20' && fitEvaluate(slabFix.model).rows.slab === undefined, `Anker in der Bodenplatte überlastet (319 %): ${slabFix && slabFix.name} – einbetoniert wie bisher, 2 je Bock, die kleinste Tragkraft, die reicht (2 × DW 15 mit 180 kN reicht nicht)`);
    // zweihäuptig, Abstand höchstens 1.60 m: stärkerer Stab, zuerst vom Hersteller der Träger (Doka H 20 top)
    const tie = ok('Anker a ≤ 1.60 m', E('wall-din', (m) => { m.system.tie.spacingMode = 'given'; m.system.tie.spacing = 1.6; }), (r) => r.model.system.tie.type === 'doka20' && r.model.system.tie.spacingMode === 'given');
    check(tie.changes.map((c) => c.to).join() === 'Doka Ankerstab 20,0', 'Anker: Doka-Stab 20,0 (Hersteller der Träger), Abstand bleibt „höchstens“');
    // v-Knopf bei Angabe „aus Betonierleistung“: v = Q/A, also Q = v·A (Wand 16 × 0.30 m: 1.6 · 4.8 = 7.68 m³/h)
    const outM = E('wall-din', (m) => { m.system.tie.spacingMode = 'given'; m.system.tie.spacing = 1.6; });
    const outS = slowerFix(outM, 'tie');
    const atQ = (Q) => { const c = cloneModel(outM); c.pressure.rate.Q = Q; return fitEvaluate(c).rows.tie; };
    check(!!outS && outS.v === 1.6 && outS.model.pressure.rate.Q === 7.68 && outS.model.pressure.rate.mode === 'output' && diff(outM, outS.model).join() === 'pressure.rate.Q' && atQ(7.68) === undefined && atQ(1.7 * 4.8) === 'bad' && outS.changes[0].title === 'Betonierleistung' && outS.changes[0].to === '7.68 m³/h (v = 1.6 m/h)', `v-Knopf aus Betonierleistung: ${outS && outS.label} setzt Q = 7.68 m³/h (bei 1.7 m/h wäre der Anker über 100 %)`);
    // … bei „Kübel“: Q = V_K·60/t_K, also t_K = V_K·60/(v·A), aufgerundet (Stütze 0.45 × 0.45 m, Kübel 0.75 m³)
    const bucketM = E('column-bucket', (m) => { m.members.waler.profile = 'UPN 80'; m.members.waler.count = 1; });
    const bucketS = slowerFix(bucketM);
    check(!!bucketS && bucketS.v === 0.7 && bucketS.model.pressure.rate.bucketMinutes === 317.5 && diff(bucketM, bucketS.model).join() === 'pressure.rate.bucketMinutes' && fits(bucketS.model) && bucketS.changes[0].title === 'ein Kübel alle', `v-Knopf bei Kübeln: ${bucketS && bucketS.label} setzt nur die Zeit je Kübel (${bucketS && bucketS.changes[0].to}), der Kübelinhalt bleibt`);
    // rückverankert: Stab und Dübel mit gleichem Gewinde, Fels bleibt Fels
    const back = E('back-rock', (m) => { m.system.tie.spacingMode = 'given'; m.system.tie.spacing = 3; });
    const backFix = fixSlot(back, 'tie');
    check(fitState(back).slots.some((x) => x.id === 'tie') && !!backFix && ANCHOR_BASES_KIND(backFix.model.system.back.base) === 'rock' && backFix.model.system.tie.type === 'dw20' && backFix.model.system.back.base === 'fels20' && fitEvaluate(backFix.model).rows.tie === undefined, `rückverankert überlastet: ${backFix && backFix.name} (Felsanker mit passendem Stab)`);
    ok('rückverankert a ≤ 3 m', back, (r) => r.model.system.back.base === 'fels20' && r.changes.length === 2);
    // Prüfrunde 23.12. (5): „berechnen“ beim Bock gäbe „Sehr enge Bockstellung“ – keine Lösung; an der Bodenplatte
    // 2 × DW 20 Ankerschlaufe, am Bock einer, dessen Tabelle 1.20 m erlaubt
    const calc = cloneModel(slab); calc.system.brace.spacingMode = 'calc';
    const slabFrame = fixSlot(slab, 'frame');
    check(newWarns(slab, calc).some((k) => /^\|Sehr enge Bockstellung/.test(k)) && !!slabFrame && slabFrame.model.system.brace.spacingMode === 'given' && !newWarns(slab, slabFrame.model).length, `Bock bei a = 1.20 m: „berechnen“ macht „Sehr enge Bockstellung“ – gewählt ${slabFrame && slabFrame.name}, Abstand bleibt`);
    ok('Bodenplatte und Bock', slab, (r) => r.model.system.brace.spacingMode === 'given' && r.model.system.brace.anchor === 'loop20' && r.model.system.brace.count === 2);
    // Gurt UPN 80 einzeln: kleinstes Profil, das reicht (UPN 120 reicht noch nicht)
    const weak = E('wall-members', (m) => { m.members.waler.profile = 'UPN 80'; m.members.waler.count = 1; });
    const weakR = ok('Gurt UPN 80', weak, (r) => r.model.members.waler.profile === 'UPN 140' && r.model.members.waler.count === 1 && r.model.members.waler.family === 'UPN');
    const just = cloneModel(weak); just.members.waler.profile = 'UPN 120'; syncCatalog(just);
    check(fitEvaluate(just).rows.waler === 'bad' && weakR.changes[0].to === 'UPN 140', 'Gurt: das nächstkleinere Profil (UPN 120) reicht nicht – gewählt wird das kleinste passende, nicht das grösste');

    // keine Lösung mit fester Rahmenschalung: PERI TRIO 330 mit DW 15 (p_zul = 60), v = 4 m/h → σ = 67.5 kN/m²
    const over = E('single-panel', (m) => { m.system.panel.type = 'peri-trio'; syncCatalog(m, 'system.panel.type'); m.pressure.rate.v = 4; });
    const overR = fitAll(over);
    check(fitState(over).held.some((h) => h.row === 'panel') && !overR.ok && overR.model.system.panel.type === 'peri-trio' && fitEvaluate(overR.model).rows.panel === 'bad' && fitEvaluate(overR.model).rows.frame !== 'bad', 'keine Lösung: Rahmenschalung bleibt (über p_zul), der Bock wird trotzdem passend');
    check(/^Geändert: Stützbock → MEVA STB 300\. Mit PERI TRIO 330, Ankerstab DW 15 keine vollständige Lösung – über 100 % bleibt: Rahmenelemente\. Was hilft: langsamer betonieren: v ≤ 2\.4 m\/h oder PERI TRIO 330, Ankerstab DW 20 wählen \(zulässig 83 kN\/m²\)\.$/.test(overR.message), `keine Lösung: Meldung sagt es klar und nennt v und die Variante mit DW 20 (${overR.message})`);
    check(overR.model.pressure.rate.v === 4 && slowerFix(over, 'panel').v === 2.4 && slowerFix(overR.model).v === 2.4 && fits(slowerFix(overR.model).model), '„Alles passend machen“ lässt v = 4 m/h stehen; v-Knopf an den Rahmenelementen und in der Meldung: v = 2.4 m/h, danach passt alles');
    const hydro = E('single-panel', (m) => { m.pressure.method = 'hydro'; });
    check(/In niedrigeren Abschnitten betonieren/i.test(fitAll(hydro).message) && !fitAll(hydro).ok, 'keine Lösung, hydrostatisch (ohne v): Hinweis „in niedrigeren Abschnitten betonieren“');
    check(slowerFix(hydro) === null && slowerFix(hydro, 'panel') === null && slowerFix(hydro, 'frame') === null && slowerFix(E('water-tank')) === null, 'ohne v im Verfahren (hydrostatisch, Flüssigkeit): kein v-Knopf');

    // Graben: Kanaldielen h = 5.6 m – Wand und Longarine, Geometrie bleibt
    const deep = E('trench-sheets', (m) => { m.trench.h = 5.6; });
    check(fitState(deep).slots.map((x) => x.id).join() === 'sheet,twaler', 'Graben h = 5.6 m: Wand und Longarine passen nicht');
    const deepR = ok('Graben h = 5.6 m', deep, (r) => r.model.trench.waler.profile === 'HEB 160' && r.model.trench.waler.family === 'HEB' && r.model.trench.h === 5.6);
    check(fixSlot(deep, 'twaler').name === 'HEB 160' && deepR.changes.some((c) => c.title === 'Wand'), 'Graben: Longarine HEB 160 (gleiche Reihe, leichteste passende)');
    ok('Rühlwand h = 6 m', E('trench-soldier', (m) => { m.trench.h = 6; }), (r) => r.model.trench.post.family === 'HEB' && r.model.trench.wall === 'soldier');
    ok('Baugrube tiefer', E('trench-pit', (m) => { m.trench.h += 1.5; }), (r) => r.model.trench.layout === 'pit' && ['ROR', 'HEB', 'HEA', 'HEM'].includes(r.model.trench.strut.family));
    ok('Verbaubox p = 80', E('trench-box', (m) => { m.trench.p = 80; }), (r) => r.model.trench.box.type === 'sbh-600' && r.model.trench.box.L === 2.5);
    ok('Deckenstütze als Spriess', E('trench-sheets', (m) => { m.trench.strut.family = 'PROP'; normalizeTrench(m.trench); }), (r) => r.model.trench.strut.family !== 'PROP');
    // Auftrieb: Halter zählt die App schon passend ab – nichts zu tun, kein Knopf
    for (const id of ['buoy-pipes', 'buoy-water']) {
      const m = E(id);
      const r = fitAll(m);
      check(!fitState(m).needed && r.ok && !r.changes.length && JSON.stringify(r.model) === JSON.stringify(m), `${id}: Auftrieb – nichts zu tun, kein Knopf`);
    }
    // alle Beispiele passen schon: kein Knopf; Eingabefehler an anderen Feldern sperren den Knopf
    check(EXAMPLES.every((ex) => !fitState(E(ex.id)).needed), 'Beispiele: kein Knopf „Alles passend machen“');
    check(fitState(E('single-panel', (m) => { m.pressure.H = NaN; m.system.brace.frame = 'hb-sb325'; })).blocked, 'Eingabefehler an einem festen Feld (H): kein Knopf');
    // Prüfrunde 23.12. (1): „Alles passend machen“ ändert genau dann etwas, wenn ein Teil eine Lösung hat – app.js zeigt
    // den Knopf nur dann (Bildfall, Verfahren mit hohem v oder H: kein Teil passt nachgewiesen → kein Knopf)
    const many = [['Bildfall', bild], ['Bock zu niedrig', low], ['Bodenplatte', slab], ['Anker', E('wall-din', (m) => { m.system.tie.spacingMode = 'given'; m.system.tie.spacing = 1.6; })], ['keine Lösung', over], ['hydrostatisch', hydro], ['Graben', deep]];
    for (const ex of EXAMPLES) {
      const m0 = E(ex.id);
      if (m0.mode === 'pressure') many.push([`${ex.id} H × 1.5`, E(ex.id, (m) => { m.pressure.H = Math.round(m.pressure.H * 15) / 10; if (m.pressure.liquid) m.pressure.liquid.level = Math.min(m.pressure.H, m.pressure.liquid.level * 1.5); })]);
      if (m0.mode === 'pressure' && ['din', 'es'].includes(m0.pressure.method)) many.push([`${ex.id} v = 8`, E(ex.id, (m) => { m.pressure.rate.mode = 'direct'; m.pressure.rate.v = 8; })]);
      if (m0.mode === 'trench') many.push([`${ex.id} h × 1.6`, E(ex.id, (m) => { m.trench.h = Math.round(m.trench.h * 16) / 10; })]);
    }
    const helpsWrong = [];
    const noFix = [];
    for (const [name, m] of many) {
      const st1 = fitState(m);
      if (!st1.needed) continue;
      const any = st1.slots.some((x) => !!fixSlot(m, x.id));
      const changes = fitAll(m).changes.length > 0;
      if (any !== changes) helpsWrong.push(`${name}: Lösung je Teil ${any}, Änderungen ${changes}`);
      if (!any) noFix.push(name);
    }
    check(!helpsWrong.length && ['Bildfall', 'wall-es v = 8', 'wall-din H × 1.5', 'column-bucket H × 1.5', 'water-tank H × 1.5'].every((x) => noFix.includes(x)), `„Alles passend machen“ bringt genau dann eine Änderung, wenn ein Teil eine Lösung hat (${many.length} Fälle${helpsWrong.length ? `; abweichend: ${helpsWrong.join('; ')}` : ''}; ohne Knopf: ${noFix.join(', ')})`);
    // (2): Suche in Stücken – nach jeder Rechnung gibt sie ab; kein Stück dauert lange, Ergebnis wie in einem Zug
    const heavy = E('single-brace', (m) => { m.pressure.rate.v = 8; });
    const gaps = [];
    let steps = 0;
    const stepRun = (gen) => { let t = performance.now(); for (;;) { const r = gen.next(); const now = performance.now(); gaps.push(now - t); t = now; if (r.done) return r.value; steps++; } };
    const heavyEv = fitEvaluate(heavy);
    const stepped = fitState(heavy, heavyEv).slots.map((x) => stepRun(fixSlotSteps(heavy, x.id, heavyEv)));
    const steppedAll = stepRun(fitAllSteps(heavy));
    const steppedSlow = stepRun(slowerFixSteps(heavy, 'frame'));
    check(steps > 50 && Math.max(...gaps) < 100 && JSON.stringify(stepped.map((x) => x && x.name)) === JSON.stringify(fitState(heavy).slots.map((x) => { const r = fixSlot(heavy, x.id); return r && r.name; })) && steppedAll.message === fitAll(heavy).message && steppedSlow.v === slowerFix(heavy, 'frame').v, `Suche in Stücken: ${steps} Stücke, das längste ${Math.round(Math.max(...gaps))} ms (vorher eine Aufgabe bis 795 ms), Ergebnis wie in einem Zug`);
    // (4): „langsamer betonieren“ nur, wenn es wirklich hilft (v gefunden, danach passt alles)
    const noSlow = [];
    for (const [name, m] of many) {
      if (m.mode !== 'pressure' || !['din', 'es'].includes(m.pressure.method) || !fitState(m).needed) continue;
      const r = fitAll(m);
      if (r.ok) continue;
      const slow = slowerFix(r.model);
      if (/langsamer betonieren/i.test(r.message) !== !!slow) noSlow.push(`${name}: ${r.message}`);
    }
    const wdH = fitAll(many.find((x) => x[0] === 'wall-din H × 1.5')[1]);
    check(!noSlow.length && !/langsamer|kleineres v/i.test(wdH.message) && /Trägerabstand verkleinern/.test(wdH.message), `„langsamer betonieren“ nur mit einem v, das hilft (wall-din H × 1.5: ${wdH.message}${noSlow.length ? `; abweichend: ${noSlow.join(' | ')}` : ''})`);
    // (6): ungültige Eingabe in einem anderen Feld (NaN) bleibt NaN – app.js behält so ihren Rohtext
    const nan = cloneModel(low); nan.pressure.rate.Q = NaN;
    const nanFix = fixSlot(nan, 'frame');
    const nanAll = fitAll(nan);
    const nanSlow = slowerFix((() => { const c = cloneModel(bild); c.pressure.rate.Q = NaN; return c; })(), 'frame');
    check(!!nanFix && Number.isNaN(nanFix.model.pressure.rate.Q) && Number.isNaN(nanAll.model.pressure.rate.Q) && !!nanSlow && Number.isNaN(nanSlow.model.pressure.rate.Q) && nanFix.model.system.brace.frame === 'doka-variabel-b', 'ungültige Betonierleistung (NaN, verdeckt): bleibt NaN in „Lösung“, „Alles passend machen“ und „Langsamer betonieren“');
    // (2, 3, 7, 8) in app.js: Suche in Stücken mit Abbruch, Meldung nur zur eigenen Eingabe, Fehlerzweig, Knopf trägt Wahl
    const app = await readText('./app.js');
    check(/const SLICE = (\d+);/.test(app) && Number(app.match(/const SLICE = (\d+);/)[1]) <= 50 && /scheduler\.yield/.test(app) && /if \(!alive\(\)\) throw STOP;/.test(app) && !/fixSlot\(copy/.test(app), 'app.js: Suche in Stücken (höchstens 50 ms, scheduler.yield), neue Eingabe bricht ab');
    check(/if \(fixes\.toast && fixes\.toast\.key !== key\) dropFitToast\(\);/.test(app), 'app.js: stehende Meldung „keine vollständige Lösung“ fällt nach jeder Rechnung mit anderer Eingabe weg');
    check(/try \{ stopFixes\(\); showFitAll\(null\); placeFixes\(\{ slots: \[\], held: \[\] \}\); dropFitToast\(\); \}/.test(app), 'app.js: Rechnung bricht ab → Suche gestoppt, Knöpfe weg, ohne Absturz in placeFixes');
    check(/fixRefs\.set\(button, \{ key: fixes\.key, fix \}\)/.test(app) && /ref\.key !== fixKey\(state\.model\)\) \{\n    update\(\);\n    return;/.test(app) && !/: fixSlot\(state\.model, id\)/.test(app), 'app.js: Knopf trägt seine Wahl; veraltet → nichts ändern, neu anzeigen (kein Ersatz-Teil)');

    // Englisch
    setLanguage('en', { store: false });
    const en = fitAll(bild);
    const enSlow = slowerFix(bild, 'frame');
    check(/^No complete solution – still above 100 %: Brace frame\. What helps: pour more slowly: v ≤ 2\.4 m\/h\.$/.test(en.message) && enSlow.label === 'Pour slower: v = 2.4 m/h' && enSlow.changes[0].title === 'Rate of rise' && /^Changed: Frame spacing → calculate\.$/.test(fitAll(E('single-brace', (m) => { m.system.brace.spacingMode = 'given'; m.system.brace.spacing = 2.5; })).message), `Englisch: ${en.message} / ${enSlow.label}`);
    setLanguage('de', { store: false });
  });
}

export async function allTestGroups() {
  const before = lang();
  // gespeicherte Wahl der Sprache und die im Browser gespeicherte Eingabe (schaler-model): Die Oberflächenprüfung lädt
  // Beispiele und klickt „Neu“ – das überschrieb sonst die Arbeit in Schaler (Prüfrunde 12.12.)
  const keep = {};
  try {
    if (typeof localStorage !== 'undefined') for (const key of [LANGUAGE_KEY, 'schaler-model']) keep[key] = localStorage.getItem(key);
  } catch {
    // ohne Speicher: nichts zu merken
  }
  setLanguage('de', { store: false });
  try {
    const groups = coreGroups();
    const cases = await loadCases();
    groups.push(marksGroup());
    groups.push(await fixitGroup());
    groups.push(await swGroup());
    groups.push(await round1412SourceGroup());
    // F3: Begriffe im Lösungsweg (Box je Schritt, Erklärung beim Überfahren), wie Grundbauer tests-terms.js
    groups.push(...termsGroups());
    if (cases) groups.push(compareCases(cases));
    if (typeof window !== 'undefined' && typeof document !== 'undefined') groups.push(await uiGroup());
    return groups;
  } finally {
    setLanguage(before, { store: false });
    try {
      for (const [key, value] of Object.entries(keep)) {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      }
    } catch {
      // ohne Speicher: nichts zurückzusetzen
    }
  }
}

export async function renderTests(out) {
  const groups = await allTestGroups();
  let passed = 0;
  let failed = 0;
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const html = groups.map((g) => {
    const items = g.checks.map((c) => {
      if (c.ok) passed++; else failed++;
      return `<li class="${c.ok ? 'ok' : 'bad'}">${c.ok ? '✓' : '✗'} ${esc(c.text)}</li>`;
    }).join('');
    return `<h2>${esc(g.title)}</h2><ul>${items}</ul>`;
  }).join('');
  out.innerHTML = `<p id="summary" class="${failed ? 'bad' : 'ok'}">${failed ? `${failed} fehlgeschlagen, ` : ''}${passed} bestanden (${groups.length} Gruppen)</p>${html}`;
  return { passed, failed };
}
