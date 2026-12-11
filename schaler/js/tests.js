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
import { walerSection, beamValues, anchorCapacity, ANCHOR_BASES, BEAMS, SHEETS, BRACE_FRAMES, PANELS, DOCS, panelStacks, panelStack, panelTieRow, lyingTieRow, stackText, usesPanel, refLoad, refLever, frameEmax, frameGap, frameReach, MAKER_WALERS, DOKA_WALER_ROWS, dokaWalerRows, layoutTies, evenTies, walerCross, walerByElement } from './catalog.js';
import { defaultModel, normalizeModel, validate, toFile, fromFile, toLink, fromLink, merge, syncCatalog, cloneModel } from './model.js';
import { EXAMPLES, exampleModel } from './examples.js';
import { computeAll, summaryHtml, sourcesHtml, messages, partsResults } from './results.js';
import { pressureSolution, buoyancySolution } from './solution.js';
import { pressureFigure, beamFigure, frontFigure, slabPlanFigure, buoyancyFigure, memberSectionFigure } from './figure.js';
import { braceJoints, anchorSeat, genericFrame, insideFrame } from './figure-brace.js';
import { cardsHtml, partsHtml, partSpecs } from './inputs.js';
import { splitValue, clampSplit, splitShares, splitRatioAt, stepSplit, splitPlay, shownSplit, splitBounds, clampToBounds, SPLIT_MIN, SPLIT_MAX, SPLIT_DEFAULT, SPLIT_GRIP, SPLIT_GAP, SKETCH_MIN, RESULTS_MIN, SPLIT_PLAY_MIN, WIDE_KEY, SPLIT_KEY } from './wide.js';
import { defaultTrench, computeTrench, validateTrench, normalizeTrench, kahOf, lehmann, skemptonNc, wallValues, strutResistance, trenchAction, LEHMANN } from './trench.js';
import { WALL_PROFILES, ROR_NAMES } from './trench-profiles.js';
import { trenchSolution, trenchSummaryHtml, trenchMessages, trenchSourceItems } from './trench-solution.js';
import { trenchSectionFigure, trenchWallFigure, trenchWalerFigure, trenchFrontFigure, trenchFrame } from './trench-figure.js';
import { setSketchStyle as setTrenchStyle, sketchStyle as trenchStyleNow, SKETCH_STYLES as TRENCH_STYLES } from './sketch-style.js';
import { setSketchStyle as setFwStyle, sketchStyle as fwStyleNow, SKETCH_STYLES as FW_STYLES } from './sketch-style.js';
import { bucklingResistance } from '../shared/steel-buckling.js';
import { fixed } from '../shared/format.js';
import { headerLayout } from '../shared/header.js';
import { profileRecord } from '../shared/steel-sections.js';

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
    eqv(din('F5', 2).sigma, 88, 'F5: 44·2');
    eqv(din('F6', 2).sigma, 125, 'F6: 62.5·2');
    eqv(din('SVB', 2).sigma, 105, 'SVB: 52.5·2');
    // Mindestwerte
    eqv(din('F1', 0.5).sigma, 25, 'F1 bei v = 0.5: Mindestwert 25');
    check(din('F1', 0.5).atMin, 'F1 bei v = 0.5: Mindestwert erkannt');
    eqv(din('F5', 0.5).sigma, 30, 'F5 bei v = 0.5: Mindestwert 30');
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
    eqv(b.e, 0.7, 'e = 50/70 = 0.714 → 0.70 m');
    // Gleichgewicht am Pfosten: ΣM um den Fuss mit S_h
    eqv(b.Sh * b.hd, b.M, 'Pfosten: S_h·h_d = M');
    check(!b.anchor.inclined && Math.abs(b.anchor.FA - b.Z) < 1e-9, 'ohne Angabe: senkrechter Anker, F_A = Z');
    // Schräger Anker 45° (MEVA STB): Resultierende flacher → F_A = H/cos φ, Rest drückt auf die Platte
    const bi = braceDesign(reactions, { hd: 2.5, b: 2.0, anchorF: 170, anchorMode: 'inclined', anchorAngle: 45, spacingMode: 'calc' });
    eqv(bi.anchor.alphaF, (Math.atan(70 / 100) * 180) / Math.PI, 'α = arctan(Z/H) = 35.0°');
    eqv(bi.anchor.FA, 100 / Math.cos(Math.PI / 4), 'α ≤ 45°: F_A = H/cos 45° = 141.4');
    eqv(bi.anchor.press, 30, 'Druck auf die Platte H·tan 45° − Z = 30');
    check(bi.anchor.U === undefined, 'keine Umlenkkraft, wenn die Resultierende flacher ist');
    eqv(bi.e, 1.2, 'e = 170/141.4 = 1.202 → 1.20 m');
    eqv(bi.per.FA, 141.421 * 1.2, 'je Bock F_A·e', 0.01);
    // Resultierende steiler → F_A = √(H²+Z²), Umlenkkraft U = 2·F_A·sin(β/2) mit Richtung γ
    const bs = braceDesign(reactions, { hd: 2.5, b: 1.0, anchorF: 180, anchorMode: 'inclined', anchorAngle: 45, spacingMode: 'calc' });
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
    check(/sch-pill good/.test(pr.panel) && /≤ p_zul = 60/.test(pr.panel) && !pr.sheet && !pr.beam && !pr.waler, 'Ergebnis: Rahmenelemente mit σ_max ≤ p_zul, keine Schalhaut, Träger, Gurte');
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
    check(ah.fw.panel.eta > 1 && messages(hp, ah).some((x) => x.kind === 'warn' && /p_zul = 40/.test(x.text)) && /sch-pill bad/.test(partsResults(hp, ah).panel) && /> p_zul/.test(partsResults(hp, ah).panel), `Frami bei σ_max = ${ah.fw.pressure.sigma.toFixed(0)} > 40: Warnung`);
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
    check(/a = 1\.00 \/ 1\.25 m/.test(summaryHtml(dl, ad)) && /a_\{L,erf\}/.test(pressureSolution(dl, fd)), 'DOMINO: Ankerabstand „1.00 / 1.25“, a_L,erf im Lösungsweg');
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
        check(allM.fw && allM.fw.brace.outside && allM.fw.brace.emax === 1.25 && allM.fw.pressure.sigma > 50 && messages(fmv, allM).some((x) => /nicht in der Belastungstabelle/.test(x.text)), 'MEVA STB 300 bei H = 3.30 m und σ = 53 kN/m²: nicht in der Tabelle, e ≤ 1.25 m und Warnung');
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
      check(pressureSolution(va, computeAll(va).fw).includes('\\min(1.50;\\ e_{max})'), 'Variabel A, H = 3 m: Lösungsweg zeigt e = min(e_erf; e_max)');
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
    const rg = computeAll(g).fw;
    eqv(rg.brace.M, r.brace.M, 'Kippmoment wie bei Gurten auf gleicher Höhe');
    eqv(rg.brace.e, r.brace.e, 'Bockabstand wie bei Gurten auf gleicher Höhe');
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
      for (const type of Object.keys(PANELS)) for (const kind of ['double', 'single']) for (const H of kind === 'single' ? [2.5] : [2.5, 3.6]) cases.push([type, kind, H]);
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
      check(clean && drawn === 2 * FW_STYLES.length * cases.length, `Rahmenschalung: ${cases.length} Fälle (4 Elementtypen, zweihäuptig mit und ohne Aufstockung, mit Stützböcken) × 5 Stile × DE/EN ohne leere Werte, mit Querprofilen und Klemmen`);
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
            const wl = (/<g class="sk-panel-waler"><path class="sk-steel" d="M([\d.]+),[\d.]+ H([\d.]+)/.exec(sec) || []).slice(1).map(Number);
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
        const figs = all.trench ? [trenchSectionFigure(m, all.trench), trenchWallFigure(m, all.trench), trenchWalerFigure(m, all.trench)] : all.buoy ? [buoyancyFigure(m, all.buoy)] : [pressureFigure(m, all.fw), beamFigure(m, all.fw), frontFigure(m, all.fw)];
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
            check(!/sk-shear-hatch/.test(sec) && (sec.match(/class="sk-break"/g) || []).length === (m.system.kind === 'back' ? 1 : 2), `${ex.id} (${lang}): Schnitt ohne Querkraft (steht daneben), Platte mit Bruchlinien (rückverankert: links Fels)`);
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
              const ws = [...bf.matchAll(/class="sk-defl-text"[^>]*>(-?[\d.]+)</g)].map((x) => Math.abs(Number(x[1])));
              check(ws.length > 0 && Math.abs(Math.max(...ws) - bm.w * 1000) < 0.006, `${ex.id} (${lang}): grösste Zahl an der Biegelinie = w des Trägers (${ws.join(', ')} / ${(bm.w * 1000).toFixed(2)} mm)`);
              const ms = [...bf.matchAll(/class="sk-moment-text"[^>]*>(-?[\d.]+)</g)].map((x) => Math.abs(Number(x[1])));
              check(ms.length > 0 && Math.abs(Math.max(...ms) - Math.max(all.fw.beam.Mmax.value, -all.fw.beam.Mmin.value)) < 0.006, `${ex.id} (${lang}): grösstes Moment angeschrieben (${ms.join(', ')})`);
            }
            if (all.fw.brace) check(/sk-brace-h/.test(sec), `${ex.id} (${lang}): Stützbock in der Schraffur direkt an der Schalung`);
          }
          if (all.fw.ties && all.fw.ties.column) {
            check(/sk-plan/.test(front) && ties === 4, `${ex.id} (${lang}): Stütze als Grundriss mit 4 Ankern an den Ecken`);
            const sec = pressureFigure(m, all.fw);
            check(/sk-tie-hidden/.test(sec) && !/class="sk-tie-rod"/.test(sec), `${ex.id} (${lang}): Schnitt der Stütze zeigt die Anker aussen (verdeckt)`);
          }
          if (all.fw.brace && all.fw.brace.anchor.inclined) {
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
    check(/Kapitel_2-4\.pdf/.test(src) && /Aufgabe_4-1\.pdf/.test(src) && /dywidag/i.test(src) && /digibib/.test(src), 'Quellen: Leseprobe, Musterlösung, DYWIDAG, Ertingshausen');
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
  groups.push(...trenchGroups());
  return groups;
}

// ---------- Grabenspriessung (trench.js) – eigene Zahlen, Kontrollen gegen geschlossene Formeln ----------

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
      check(c4.strut.res.unsupported && !Number.isFinite(c4.strut.eta) && c4.warnings.some((w) => w.kind === 'strutUnsupported') && /Spriess[^<]*<\/div><div class="d-head-eta">.*nicht nachweisbar/.test(head.replace(/\n/g, ' ')), `ROR 273x4 S355 ${buckling ? 'mit' : 'ohne'} Knicken: nicht nachweisbar, Hinweis`);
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
    check(m.mode === 'trench' && validate(m).length === 0, 'Modus Grabenspriessung im Modell, Vorgabe gültig');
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

  return groups;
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
    // Grabenspriessung: Modus wählen, Lage hinzufügen, Lage über die Eingabe verschieben
    doc.querySelector('#modeSwitch [data-mode="trench"]').click();
    check(win.schaler.state.model.mode === 'trench' && doc.querySelector('[data-path="trench.levels.0"]') !== null && /Lehmann/.test(doc.getElementById('figure').innerHTML), 'Grabenspriessung: Lagen, Schnitt mit Erddruck nach Lehmann');
    doc.querySelector('[data-action="add-level"]').click();
    check(win.schaler.state.model.trench.levels.length === 3 && /class="sk-brace-text"[^>]*>C</.test(doc.getElementById('figure').innerHTML), 'Grabenspriessung: dritte Lage C im Schnitt');
    const lv = doc.querySelector('[data-path="trench.levels.2"]');
    lv.value = '0.3';
    lv.dispatchEvent(new win.Event('input', { bubbles: true }));
    lv.dispatchEvent(new win.Event('change', { bubbles: true }));
    check(win.schaler.state.model.trench.levels[0] === 0.3, 'Grabenspriessung: Lagen nach der Tiefe geordnet');
    doc.querySelector('#modeSwitch [data-mode="pressure"]').click();
    check(win.schaler.state.model.mode === 'pressure', 'zurück auf Schalungsdruck');
    check(doc.querySelector('meta[name="robots"]').content.includes('noindex'), 'Seite: noindex (heimlich)');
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
    for (const [key, value] of keep) {
      if (value === null) win.localStorage.removeItem(key);
      else win.localStorage.setItem(key, value);
    }
    frame.remove();
  });
}

// Die Prüfungen vergleichen deutsche Texte: immer auf Deutsch rechnen, auch wenn im Browser Englisch gewählt ist.
// Danach Sprache und gespeicherte Wahl wie vorher (die Oberflächenprüfung klickt DE | EN, das speichert die Wahl).
export async function allTestGroups() {
  const before = lang();
  let stored = null;
  try {
    stored = typeof localStorage !== 'undefined' ? localStorage.getItem(LANGUAGE_KEY) : null;
  } catch {
    stored = null;
  }
  setLanguage('de', { store: false });
  try {
    const groups = coreGroups();
    const cases = await loadCases();
    if (cases) groups.push(compareCases(cases));
    if (typeof window !== 'undefined' && typeof document !== 'undefined') groups.push(await uiGroup());
    return groups;
  } finally {
    setLanguage(before, { store: false });
    try {
      if (typeof localStorage !== 'undefined') {
        if (stored === null) localStorage.removeItem(LANGUAGE_KEY);
        else localStorage.setItem(LANGUAGE_KEY, stored);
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
