// Schaler – Selbsttest: dieselben Prüfungen im Browser (tests.html) und in Node (tools/run-web-tests.mjs).
// Gruppen: Rechenkern (DIN 18218, Ertingshausen/Specht, Druckbild, Durchlaufträger, Anker, Stützbock,
// Bauteilnachweise, Auftrieb), Modell, Beispiele, Lösungsweg und Skizze; im Browser dazu die Oberfläche.
// Kursabgleich: Vergleichsfälle aus Kurs und Klausuren liegen nur lokal in data/abgleich/ (von git ignoriert, nie im
// Web). Node liest sie direkt, der Browser nur auf localhost über /__abgleich/ (tools/serve-web.ps1); sonst fehlt
// die Gruppe.
import { setLanguage } from './i18n.js';
import { maxPressure, dinK1, dinTemperatureFactor, esK, riseRate, pressureProfile, profileResultants, pressureAt, DIN_CLASSES } from './pressure.js';
import { solveBeam } from './beam.js';
import { computeFormwork, tieDesign, braceDesign, columnTieDesign, spreadPoints, autoGurts, TIES } from './formwork.js';
import { computeBuoyancy, itemVolume } from './buoyancy.js';
import { defaultModel, normalizeModel, validate, toFile, fromFile, merge } from './model.js';
import { EXAMPLES, exampleModel } from './examples.js';
import { computeAll, summaryHtml, sourcesHtml } from './results.js';
import { pressureSolution, buoyancySolution } from './solution.js';
import { pressureFigure, frontFigure, buoyancyFigure } from './figure.js';
import { cardsHtml } from './inputs.js';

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
    eqv(w.tau, (w.V * 1e3 * 2 * 36.3e3) / (2 * 364e4 * 14), 'Gurt: τ = V·S/(I·t), 2 U120, Steg 2 × 7 mm');
    eqv(w.sigmaV, Math.hypot(w.sigma, Math.sqrt(3) * w.tau), 'Gurt: σ_v = √(σ² + 3τ²)');
    check(r.members.etaMax < 1, 'Beispiel mit Nachweisen: alles erfüllt');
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
    let threw = false;
    try { fromFile('{"kind":"other"}'); } catch { threw = true; }
    check(threw, 'fremde Datei abgelehnt');
  }));

  groups.push(group('Beispiele, Lösungsweg und Skizze', (check) => {
    for (const lang of ['de', 'en']) {
      setLanguage(lang, { store: false });
      for (const ex of EXAMPLES) {
        const m = exampleModel(ex, lang === 'en');
        const all = computeAll(m);
        check(all.issues.length === 0, `${ex.id} (${lang}): ohne Eingabefehler`);
        if (all.issues.length) continue;
        const sol = all.buoy ? buoyancySolution(m, all.buoy) : pressureSolution(m, all.fw);
        const figs = [];
        for (const style of ['simple', 'hatch']) {
          if (all.buoy) figs.push(buoyancyFigure(m, all.buoy, { style }));
          else figs.push(pressureFigure(m, all.fw, { style }), frontFigure(m, all.fw, { style }));
        }
        const fig = figs.join('');
        check(figs.every((x) => /^<svg[\s\S]*<\/svg>$/.test(x)), `${ex.id} (${lang}): Schnitt${all.buoy ? '' : ' und Ansicht'} als SVG, einfach und schraffiert`);
        const hatched = figs.filter((x) => /sk-hatched/.test(x));
        check(hatched.length === figs.length / 2 && hatched.every((x) => /<pattern id="sk[sfb]-/.test(x)), `${ex.id} (${lang}): Stil „Schraffur“ mit Mustern`);
        if (!all.buoy) {
          const front = frontFigure(m, all.fw);
          const ties = (front.match(/class="sk-tie"/g) || []).length;
          const posts = (front.match(/class="sk-post"/g) || []).length;
          check(all.fw.brace ? posts > 0 : ties > 0, `${ex.id} (${lang}): Ansicht zeigt ${all.fw.brace ? 'Stützböcke' : `${ties} Anker`}`);
          check(/class="dim-text"/.test(front), `${ex.id} (${lang}): Ansicht vermasst`);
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
      } else {
        got.FA = all.buoy.FA;
        got.G = all.buoy.G;
        got.res = all.buoy.res;
      }
      for (const [key, want] of Object.entries(c.expect)) {
        const have = got[key];
        if (Array.isArray(want)) {
          want.forEach((w, i) => check(have && rel(have[i], w) <= tol, `${c.id}: ${key}[${i}] = ${fmt(have && have[i])} (Kurs ${w})`));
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
    // Skizze: Schnitt und Ansicht, Umschalter Einfach | Schraffur
    check(doc.querySelectorAll('#figure svg').length === 2 && doc.querySelector('#figure svg.sk-front') !== null, 'Skizze: Schnitt und Ansicht');
    doc.querySelector('#styleSwitch [data-style="hatch"]').click();
    check(win.schaler.state.model.view.style === 'hatch' && doc.querySelectorAll('#figure svg.sk-hatched').length === 2, 'Schraffur: beide Skizzen schraffiert');
    check(doc.querySelector('#styleSwitch [data-style="hatch"]').getAttribute('aria-checked') === 'true', 'Schraffur: Knopf aktiv');
    doc.querySelector('#styleSwitch [data-style="simple"]').click();
    check(doc.querySelector('#figure svg.sk-hatched') === null, 'Einfach: ohne Schraffur');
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
    // Rückgängig
    win.schaler.state.last = null;
    doc.getElementById('newButton').click();
    check(win.schaler.state.model.pressure.H === 3.0, 'Neu: Vorgabewerte');
    // Sprache
    doc.querySelector('#langControl button[data-lang="en"], #langControl button:last-child').click();
    await new Promise((r) => setTimeout(r, 50));
    check(doc.querySelector('[data-l10n="solutionTitle"]').textContent === 'Worked solution', 'Englisch: Titel übersetzt');
    check(/Pressure|pressure/.test(doc.getElementById('inputCards').textContent), 'Englisch: Eingabe übersetzt');
    doc.querySelector('#langControl button[data-lang="de"], #langControl button:first-child').click();
    await new Promise((r) => setTimeout(r, 50));
    check(doc.querySelector('[data-l10n="solutionTitle"]').textContent === 'Lösungsweg', 'zurück auf Deutsch');
    check(doc.querySelector('meta[name="robots"]').content.includes('noindex'), 'Seite: noindex (heimlich)');
    frame.remove();
  });
}

export async function allTestGroups() {
  const groups = coreGroups();
  const cases = await loadCases();
  if (cases) groups.push(compareCases(cases));
  if (typeof window !== 'undefined' && typeof document !== 'undefined') groups.push(await uiGroup());
  return groups;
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
