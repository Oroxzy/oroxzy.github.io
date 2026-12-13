// Selbsttest der BeamSmith-Web-Version: Rechenkern gegen Referenzfälle mit Lehrbuchformeln, Beispiele mit
// Sollwerten, unabhängige Gegenrechnung (Weggrössenverfahren), Lösungsweg (Dreimomentengleichung), Herleitung
// am Cursor, Dateiformat (.json) und Bemessung. Läuft im Browser (tests.html) und mit tools/run-web-tests.mjs.
import { EXAMPLES, EXAMPLE_GROUPS } from './examples.js';
import { solve, internalForces, resolveModel } from './statik.js';
import { renderFigure } from './figure.js';
import { runDesignTests } from './tests-bemessung.js';
import { runCoreTests } from './tests-core.js';
import { tableGroups } from './tests-tables.js';
import { crossCheck, stiffnessSolve } from './tests-crosscheck.js';
import { cutForces, shearAreas, deflectionParts, tableDeflection, momentDerivation, shearDerivation } from './cursor-derive.js';
import { buildBeamLine } from './beam-line.js';
import { fileContent, isOwnFile, parseFileText, shareSettings } from './file-check.js';
import { renderSolution } from './solution.js';
import { uiFileChecks, photoTaskChecks, wideChecks, deflectionStepChecks, deleteChecks, diagramChecks, wideHeightChecks } from './tests-ui.js';
import { englishGroups } from './tests-english.js';
import { pruefungGroups, leistungChecks } from './tests-pruefung.js';
import { figurePruefungChecks } from './tests-figure-pruefung.js';
import { figureAbnahmeChecks } from './tests-figure-abnahme.js';
import { uiAbnahmeChecks, uiAbnahmeBrowserChecks, peekAbnahmeChecks, peekAbnahmeBrowserChecks } from './tests-ui-abnahme.js';
import { termTipChecks } from '../shared/tests-term-tips.js';

const TOLERANCE = 0.005; // kN bzw. kNm: Sollwerte sind exakte Formeln

function close(actual, expected, tolerance = TOLERANCE) {
  return Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance;
}
const f3 = (value) => (Number.isFinite(value) ? (Math.round(value * 1000) / 1000).toFixed(3) : String(value));

export function runTests() {
  const results = [];
  for (const example of EXAMPLES) {
    const checks = [];
    const model = { pivot: 'B', ...example.model };
    const result = solve(model);
    if (!result.ok) {
      checks.push({ ok: false, text: `Fehler: ${result.error}` });
      results.push({ example, checks });
      continue;
    }
    const forces = internalForces(result);
    const expect = example.expect || {};
    const byName = Object.fromEntries(result.reactions.map((r) => [r.name, r]));
    const xmin = Math.min(...result.resolved.axis.map((p) => p.x));
    for (const [name, value] of Object.entries(expect.reactions || {})) {
      const r = byName[name];
      checks.push({ ok: !!r && close(r.Rz, value), text: `${name}z = ${r ? f3(r.Rz) : '–'} kN (soll ${f3(value)})` });
    }
    for (const [name, value] of Object.entries(expect.clamp || {})) {
      const r = byName[name];
      // Einspannmoment als Moment im Träger am eingespannten Ende
      const inner = r ? (Math.abs(r.x - xmin) < 1e-9 ? r.M : -r.M) : NaN;
      checks.push({ ok: close(inner, value), text: `Einspannmoment M${name} = ${f3(inner)} kNm (soll ${f3(value)})` });
    }
    if (forces.ok) {
      for (const [x, m] of expect.moments || []) {
        const value = forces.valueAt(x).m;
        checks.push({ ok: close(value, m), text: `M(${f3(x)}) = ${f3(value)} kNm (soll ${f3(m)})` });
      }
      if (expect.mMax !== undefined) checks.push({ ok: close(forces.mMax.m, expect.mMax), text: `Mmax = ${f3(forces.mMax.m)} bei x = ${f3(forces.mMax.x)} (soll ${f3(expect.mMax)})` });
      if (expect.mMin !== undefined) checks.push({ ok: close(forces.mMin.m, expect.mMin), text: `Mmin = ${f3(forces.mMin.m)} bei x = ${f3(forces.mMin.x)} (soll ${f3(expect.mMin)})` });
    } else {
      checks.push({ ok: false, text: `Schnittgrössen fehlen: ${forces.reason}` });
    }
    for (const [x, w] of expect.w || []) {
      const value = result.core.deflectionAt(x - xmin) * 1000;
      checks.push({ ok: close(value, w, 1e-6), text: `w(${f3(x)}) = ${value.toFixed(4)} mm (soll ${w.toFixed(4)})` });
    }
    checks.push(...consistencyChecks(model, result, forces));
    results.push({ example, checks });
  }
  return results;
}

// Für jedes System: Lösungsweg und Kern stimmen überein, V/M aus dem Gleichgewicht = Kern, Gegenrechnung,
// Herleitung am Cursor, Biegelinie als Summe der Lastanteile
function consistencyChecks(model, result, forces) {
  const checks = [];
  const core = result.core;
  const xmin = Math.min(...result.resolved.axis.map((p) => p.x));
  checks.push({ ok: core.equilibriumChecksPass(), text: `Kern: Gleichgewicht (Kräfte ${core.equilibriumError.toExponential(1)}, Momente ${core.momentEquilibriumError.toExponential(1)})` });
  if (result.kind === 'continuous') {
    checks.push({ ok: result.steps.ok && result.steps.coreDeviation < 1e-6, text: `Dreimomentengleichung (${result.steps.degree}-fach unbestimmt): Lagerkräfte wie der Kern, Abweichung ${result.steps.ok ? result.steps.coreDeviation.toExponential(1) : '–'} kN` });
    checks.push({ ok: Math.abs(result.steps.check.residual) < 1e-6, text: `Kontrolle ΣV im Lösungsweg = ${result.steps.check.residual.toExponential(1)} kN` });
  } else if (result.kind === 'simple') {
    checks.push({ ok: Math.abs(result.steps.check.residual) < 1e-6, text: `Kontrolle ΣM (DP: ${result.steps.check.pivot}) = ${result.steps.check.residual.toExponential(1)}` });
  } else {
    const clamp = result.reactions.find((r) => r.type === 'einspannung');
    checks.push({ ok: Math.abs(result.steps.v.result - clamp.Rz) < 1e-9 && Math.abs(result.steps.m.result - clamp.M) < 1e-9, text: 'Kragarm: ΣV und ΣM im Lösungsweg = Kern' });
  }
  if (forces.ok) {
    let worst = 0;
    for (let i = 0; i <= 80; i++) {
      const x = xmin + (core.model.length * i) / 80;
      worst = Math.max(worst, Math.abs(forces.valueAt(x).m - core.momentAt(x - xmin)));
    }
    checks.push({ ok: worst < 1e-8, text: `M aus dem Gleichgewicht (Schnittgrössen) = M des Kerns, grösste Abweichung ${worst.toExponential(1)} kNm` });
  }
  const ref = stiffnessSolve(core.model);
  const worstR = Math.max(...ref.supports.map((s) => Math.abs(core.supportReactions.get(s.position) - s.R)));
  checks.push({ ok: worstR < 1e-7, text: `Gegenrechnung (Weggrössenverfahren): Lagerkräfte gleich, Abweichung ${worstR.toExponential(1)} kN` });
  if (forces.ok) {
    checks.push(deriveCheck(result, forces));
    checks.push(deflectionSumCheck(model, result, forces));
  }
  // Datei (.json): speichern und wieder öffnen ergibt dasselbe System mit denselben Einstellungen
  const data = parseFileText(JSON.stringify(fileContent(model, { decimals: 3, design: true }), null, 2));
  const again = isOwnFile(data) ? solve(data.model) : { ok: false };
  const worstFile = again.ok ? Math.max(...result.reactions.map((r, i) => Math.abs(r.Rz - again.reactions[i].Rz))) : Infinity;
  const settings = shareSettings(data);
  checks.push({ ok: worstFile < 1e-9 && settings.decimals === 3 && settings.design === true, text: `Datei (.json) speichern und öffnen: gleiche Lagerkräfte (${Number.isFinite(worstFile) ? worstFile.toExponential(1) : 'Fehler'}), Dezimalstellen und „Bemessung an“` });
  return checks;
}

// Biegelinie am Cursor: Die Anteile der einzelnen Lasten ergeben zusammen die Biegelinie (Überlagerung)
function deflectionSumCheck(model, result, forces) {
  const line = buildBeamLine(result, model);
  if (!line) return { ok: false, text: 'Biegelinie fehlt' };
  const parts = deflectionParts(model, { result, forces }, line.EI);
  let worst = 0;
  for (const [x, w] of line.line.points) worst = Math.max(worst, Math.abs(parts.reduce((s, p) => s + p.at(x), 0) - w));
  return { ok: worst < 1e-12, text: `Biegelinie am Cursor: Summe der Anteile von ${parts.length} ${parts.length === 1 ? 'Last' : 'Lasten'} = Biegelinie, grösste Abweichung ${(worst * 1000).toExponential(1)} mm` };
}

// Tabellenformeln für den Einfeldträger gegen die numerische Biegelinie
export function tableDeflectionChecks() {
  const checks = [];
  const cases = [
    { title: 'Einzellast 40 kN bei a = 2.50 m', load: { kind: 'F', dir: 'down', value: 40, x: 2.5, z: null, name: '' } },
    { title: 'Gleichlast 10 kN/m über die ganze Länge', load: { kind: 'q', dir: 'down', value: 10, x1: 0, x2: 6, name: '' } },
  ];
  for (const c of cases) {
    const model = { axis: [{ x: 0, z: 0 }, { x: 6, z: 0 }], supports: [{ name: 'A', type: 'fest', x: 0 }, { name: 'B', type: 'rolle', x: 6 }], loads: [c.load], pivot: 'B' };
    const result = solve(model);
    const forces = internalForces(result);
    const EI = result.core.model.E * result.core.model.I;
    const [part] = deflectionParts(model, { result, forces }, EI);
    let worst = 0;
    for (const x of [0.7, 1.5, 2.5, 3, 4.2, 5.5]) {
      const formula = tableDeflection(part, x, forces, [0, 6], EI, 2);
      worst = Math.max(worst, Math.abs(formula.value - part.at(x)) / Math.abs(formula.value));
    }
    checks.push({ ok: worst < 1e-9, text: `Tabellenformel ${c.title}, L = 6.00 m: grösste Abweichung zur Biegelinie des Rechenkerns ${(worst * 100).toExponential(1)} %` });
  }
  return checks;
}

// Trapez- und Dreieckslasten: Stichproben mit Sollwerten aus einer unabhängigen numerischen Integration
// (Prüfrunde), darunter fallend, nach oben, „von > bis“, Kragarm, zwei Nullstellen und V-Extremum im Abschnitt
export function trapezChecks() {
  const beam = (L) => [{ x: 0, z: 0 }, { x: L, z: 0 }];
  const sup = (a, b) => [{ name: 'A', type: 'fest', x: a }, { name: 'B', type: 'rolle', x: b }];
  const Q = (dir, value, value2, x1, x2) => ({ kind: 'q', dir, value, ...(value2 === undefined ? {} : { value2 }), x1, x2, name: '' });
  const F = (dir, value, x) => ({ kind: 'F', dir, value, x, z: null, name: '' });
  const cases = [
    { title: 'Dreieck fallend 30 → 0, L = 6', m: { axis: beam(6), supports: sup(0, 6), loads: [Q('down', 30, 0, 0, 6)] }, A: 60, B: 30, mMax: [69.282, 2.5359] },
    { title: 'Trapez 10 → 25, L = 5', m: { axis: beam(5), supports: sup(0, 5), loads: [Q('down', 10, 25, 0, 5)] }, A: 37.5, B: 50, mMax: [54.964, 2.6759] },
    { title: 'Trapez nach oben 10 → 30 auf 1–5', m: { axis: beam(6), supports: sup(0, 6), loads: [Q('up', 10, 30, 1, 5)] }, A: -35.556, B: -44.444, mMin: [-80.755, 3.2687] },
    { title: '„von“ > „bis“: von 5, bis 1, 10 → 30', m: { axis: beam(6), supports: sup(0, 6), loads: [Q('down', 10, 30, 5, 1)] }, A: 44.444, B: 35.556, mMax: [80.755, 2.7313] },
    { title: 'Dreieck von 6 bis 2 plus Kragarm 16 → 0', m: { axis: beam(9), supports: sup(0, 6), loads: [Q('down', 0, 24, 6, 2), Q('down', 16, 0, 6, 9)] }, A: 17.333, B: 54.667, mMax: [41.365, 2.8028], mMin: [-24, 6] },
    { title: 'Dreieck nach unten plus Gleichlast nach oben', m: { axis: beam(6), supports: sup(0, 6), loads: [Q('down', 0, 30, 0, 6), Q('up', 10, undefined, 0, 6)] }, A: 0, B: 30, mMax: [26.667, 4], vMax: [10, 2] },
    { title: 'zwei Nullstellen von V in einem Abschnitt', m: { axis: beam(6), supports: sup(0, 6), loads: [Q('down', 40, 0, 0, 6), Q('up', 0, 46, 0, 6), F('down', 1, 6)] }, zeros: [1.046, 4.5353], mMax: [16.416], mMin: [-34.328], vMin: [-21.81, 2.79] },
    { title: 'Kragarm mit Gegenlasten: V-Extremum mitten im Abschnitt', m: { axis: beam(11), supports: sup(5, 11), loads: [Q('up', 30, 0, 0, 5), Q('down', 0, 30, 0, 5)] }, vMax: [37.5, 2.5] },
  ];
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  return cases.map((c) => {
    const result = solve({ ...c.m, pivot: 'B' });
    const forces = internalForces(result);
    const bad = [];
    const got = [];
    const reaction = (name) => result.reactions.find((r) => r.name === name).Rz;
    if (c.A !== undefined) { got.push(`A ${reaction('A').toFixed(3)}`); if (!near(reaction('A'), c.A, 0.002)) bad.push('A'); }
    if (c.B !== undefined) { got.push(`B ${reaction('B').toFixed(3)}`); if (!near(reaction('B'), c.B, 0.002)) bad.push('B'); }
    for (const [key, value] of [['mMax', 'm'], ['mMin', 'm'], ['vMax', 'v'], ['vMin', 'v']]) {
      if (!c[key]) continue;
      const [want, at] = c[key];
      const have = forces[key];
      got.push(`${key} ${have[value].toFixed(3)} bei ${have.x.toFixed(4)}`);
      if (!near(have[value], want, key.startsWith('v') ? 0.006 : 0.002) || (at !== undefined && !near(have.x, at, 0.006))) bad.push(key);
    }
    if (c.zeros) {
      const xs = forces.zeroCrossings.filter((z) => z.inSegment).map((z) => z.x);
      got.push(`V = 0 bei ${xs.map((x) => x.toFixed(4)).join(', ')}`);
      if (xs.length !== c.zeros.length || c.zeros.some((x, i) => !near(xs[i], x, 0.0005))) bad.push('Nullstellen');
    }
    return { ok: result.ok && forces.ok && !bad.length, text: `Trapezlast – ${c.title}: ${got.join(', ')}${bad.length ? ` (falsch: ${bad.join(', ')})` : ''}` };
  });
}

function deriveCheck(result, forces) {
  let worst = 0;
  const n = 60;
  for (let k = 0; k <= n; k++) {
    const x = forces.xmin + ((forces.xmax - forces.xmin) * k) / n;
    const at = forces.valueAt(x);
    // am Trägeranfang gilt der Wert rechts der Stelle (wie in valueAt und am Cursor)
    const { items, couples } = cutForces(result, forces, x, k === 0);
    const coupleSum = couples.reduce((s, c) => s + c.c, 0);
    const v = items.reduce((s, i) => s + i.fz, 0);
    const mAreas = shearAreas(forces, x).reduce((s, p) => s + p.area, 0) + coupleSum;
    const mSum = items.reduce((s, i) => s + i.fz * (x - i.x), 0) + coupleSum;
    worst = Math.max(worst, Math.abs(v - at.v), Math.abs(mAreas - at.m), Math.abs(mSum - at.m));
  }
  // an jeder Last- und Lagerstelle: links der Stelle ohne, rechts mit den Kräften und Einzelmomenten dort
  for (const e of forces.events) {
    for (const [inclusive, vWant, mWant] of [[false, e.vLeft, e.mLeft], [true, e.vRight, e.mRight]]) {
      if (!inclusive && e.x <= forces.xmin + 1e-9) continue;
      if (inclusive && e.x >= forces.xmax - 1e-9) continue;
      const { items, couples } = cutForces(result, forces, e.x, inclusive);
      const coupleSum = couples.reduce((s, c) => s + c.c, 0);
      const v = items.reduce((s, i) => s + i.fz, 0);
      const mAreas = shearAreas(forces, e.x).reduce((s, p) => s + p.area, 0) + coupleSum;
      worst = Math.max(worst, Math.abs(v - vWant), Math.abs(mAreas - mWant));
    }
  }
  return { ok: worst < 1e-6, text: `Herleitung am Cursor: V aus den Kräften links, M aus den Querkraftflächen und als Momentensumme an ${n + 1} Stellen und links/rechts jeder Last- und Lagerstelle, grösste Abweichung ${worst.toExponential(1)}` };
}

// Herleitung am Zeiger (V, M aus den Flächen, Kontrolle mit der Momentensumme): „=“ nur, wenn die gezeigten Zahlen
// das gezeigte Ergebnis ergeben, sonst „≈“ (Prüfrunde 2, BS2-1/SC2-14). Unabhängig nachgerechnet wie in StatiCulator
// Web: Der letzte Zahlenausdruck jeder Zeile wird mit den gezeigten Zahlen ausgewertet und gerundet mit dem Ergebnis
// verglichen. BeamSmith hält das letzte Glied und das Ergebnis in einer Gruppe {…} zusammen (kein Umbruch dazwischen);
// die Klammern zählen für die Rechnung nicht.
function deriveRelationCheck() {
  const roundsTo = (calc, shown) => {
    const f = 10 ** (String(shown).split('.')[1] || '').length;
    return Math.abs((Math.sign(calc) * Math.floor(Math.abs(calc) * f + 0.5 + 1e-7)) / f - Number(shown)) < 1e-9;
  };
  // TeX der gezeigten Zahlen → Rechenausdruck; null, wenn noch Namen darin stehen
  const toExpr = (texSource) => {
    let s = texSource.replace(/\\phantom\{M\}/g, '').replace(/\\cdot/g, '*');
    for (let i = 0; i < 4; i++) s = s.replace(/\\tfrac\{([^{}]*)\}\{([^{}]*)\}/g, '(($1)/($2))');
    s = s.replace(/[{}]/g, '');
    return /^[-+*/().\d\s]+$/.test(s) ? s : null;
  };
  let lines = 0;
  let approx = 0;
  const bad = [];
  const look = (id, html) => {
    for (const [, code] of html.matchAll(/<code>(.*?)<\/code>/g)) {
      const source = code.replace(/&amp;/g, '&').replace(/\\,\\text\{[^}]*\}/g, '');
      const parts = source.split(/ (=|\\approx) /);
      if (parts.length < 5) continue;
      const shown = parts[parts.length - 1].replace(/\}+$/, '').trim();
      const rel = parts[parts.length - 2];
      const expr = toExpr(parts[parts.length - 3]);
      if (!expr || !/^-?\d+(\.\d+)?$/.test(shown)) continue;
      const calc = Function(`return (${expr});`)();
      lines++;
      if (rel !== '=') approx++;
      if ((rel === '=') !== roundsTo(calc, shown)) bad.push(`${id}: ${source}`);
    }
  };
  for (const example of EXAMPLES) {
    const result = solve({ pivot: 'B', ...example.model });
    if (!result.ok) continue;
    const forces = internalForces(result);
    if (!forces.ok) continue;
    for (const decimals of [1, 2, 3]) {
      for (let k = 1; k < 40; k++) {
        const x = forces.xmin + ((forces.xmax - forces.xmin) * k) / 40;
        look(example.id, shearDerivation(result, forces, x, 'left', decimals));
        look(example.id, momentDerivation(result, forces, x, false, decimals, []).html);
      }
      for (const e of forces.events) {
        if (e.x <= forces.xmin + 1e-9 || e.x >= forces.xmax - 1e-9) continue;
        look(example.id, shearDerivation(result, forces, e.x, 'both', decimals));
        look(example.id, momentDerivation(result, forces, e.x, true, decimals, []).html);
      }
    }
  }
  const demo = EXAMPLES[0];
  const result = solve({ pivot: 'B', ...demo.model });
  const forces = internalForces(result);
  const at = momentDerivation(result, forces, 3.97, false, 2, []).html;
  const demoOk = at.includes('3.36 - 9.96 + 3.18 + {3.82 \\approx 0.41\\,\\text{kNm}}');
  return [
    { ok: lines > 100 && approx > 0 && !bad.length, text: `Herleitung am Zeiger: ${lines} Zeilen mit Zahlen nachgerechnet, davon ${approx} mit „≈“${bad.length ? ` – falsch: ${bad.slice(0, 3).join(' | ')}` : ''}` },
    { ok: demoOk, text: 'Herleitung am Cursor, Beispiel 1 bei x = 3.97 m: M = 3.36 − 9.96 + 3.18 + 3.82 ≈ 0.41 kNm' },
  ];
}

// Sonderfälle aus der Prüfrunde: Trapezlast mit Vorzeichenwechsel (geteilt gleich wie ungeteilt), Lösungsweg ohne
// doppeltes Minus bei Lasten nach oben
export function specialChecks() {
  const checks = [];
  const L6 = [{ x: 0, z: 0 }, { x: 6, z: 0 }];
  const cases = [
    { title: 'q 6 → −6 auf zwei Lagern', supports: [['fest', 0], ['rolle', 6]], load: [0, 6, 6, -6] },
    { title: 'q 6 → −3 ab 1 m, Einspannung und Rolle', supports: [['einspannung', 0], ['rolle', 4]], load: [1, 6, 6, -3] },
    { title: 'q −4 → 8, Durchlaufträger mit Kragarm', supports: [['fest', 0.5], ['rolle', 3], ['rolle', 5]], load: [0, 6, -4, 8] },
  ];
  for (const c of cases) {
    const [x1, x2, v1, v2] = c.load;
    const model = { axis: L6, supports: c.supports.map(([type, x], i) => ({ name: 'ABC'[i], type, x })), loads: [{ kind: 'q', dir: 'down', value: v1, value2: v2, x1, x2 }], pivot: 'B' };
    const result = solve(model);
    const core = result.ok ? result.core : null;
    // Weggrössenverfahren mit der ungeteilten Last (Vorzeichenwechsel erlaubt)
    const reference = core ? stiffnessSolve({ ...core.model, loads: [{ kind: 'distributed', position: x1, value: v1, valueEnd: v2, length: x2 - x1 }] }) : null;
    const worst = reference ? Math.max(...reference.supports.map((s) => Math.abs(core.supportReactions.get(s.position) - s.R))) : Infinity;
    checks.push({ ok: worst < 1e-8, text: `Vorzeichenwechsel – ${c.title}: Lagerkräfte wie die ungeteilte Last (${Number.isFinite(worst) ? worst.toExponential(1) : 'Fehler'} kN)` });
  }
  // Lösungsweg: Lasten nach oben am Kragarm und im Feld, Kontrolle mit Lasten nach oben
  const up = { axis: L6, supports: [{ name: 'A', type: 'einspannung', x: 0 }, { name: 'B', type: 'rolle', x: 4 }], loads: [{ kind: 'F', dir: 'down', value: 10, x: 6 }, { kind: 'F', dir: 'up', value: 4, x: 5 }, { kind: 'q', dir: 'up', value: 3, x1: 0, x2: 4 }] };
  const upResult = solve(up);
  const html = renderSolution(upResult, internalForces(upResult), 2, {});
  const sources = [...html.matchAll(/<code>([^<]*)<\/code>/g)].map((m) => m[1]).join(' ');
  checks.push({ ok: upResult.ok && !/(-|−)\s*(-|−)/.test(sources), text: 'Lösungsweg mit Lasten nach oben: kein doppeltes Minus in den Gleichungen' });
  checks.push({ ok: sources.includes('M_{B} = -10.00 \\cdot 2.00 + 4.00 \\cdot 1.00 = -16.00'), text: 'Kragmoment mit Vorzeichen je Glied: M_B = −10.00 · 2.00 + 4.00 · 1.00 = −16.00 kNm' });
  return checks;
}

// Skizze: Indizes tiefgestellt wie im Lösungsweg (Prüfrunde 2, X-10, BS2-18): A_z, M_A, F_1, „F_A“; ein Index über
// 3 Zeichen („Schnee_Dach“) bleibt normaler Text
function sketchIndexChecks() {
  const base = EXAMPLES.find((e) => e.id === 'kragarm');
  const model = JSON.parse(JSON.stringify(base.model));
  const checks = [];
  const sub = (svg, name, index) => new RegExp(`>${name}<tspan [^>]*font-size="[\\d.]+">${index}</tspan>`).test(svg);
  const draw = (names) => {
    names.forEach((name, i) => { if (model.loads[i]) model.loads[i].name = name; });
    const result = solve(model);
    return renderFigure(result, result.resolved || resolveModel(model), {}).svg;
  };
  let svg = draw(['']);
  checks.push({ ok: sub(svg, 'M', 'A') && sub(svg, 'A', 'z') && sub(svg, 'F', '1'), text: 'Kragarm: M_A, A_z und F_1 mit tiefgestelltem Index' });
  svg = draw(['F_A']);
  checks.push({ ok: sub(svg, 'F', 'A'), text: 'Eigener Name „F_A“: A tiefgestellt' });
  svg = draw(['Schnee_Dach']);
  checks.push({ ok: svg.includes('>Schnee_Dach = ') && !sub(svg, 'Schnee', 'Dach'), text: 'Eigener Name „Schnee_Dach“: Index über 3 Zeichen bleibt normaler Text' });
  return checks;
}

// Beispielliste in Gruppen (Prüfrunde 2, X-20): jedes Beispiel genau einmal, keine unbekannte Kennung
function exampleGroupChecks() {
  const ids = EXAMPLE_GROUPS.flatMap((group) => group.ids);
  const known = new Set(EXAMPLES.map((e) => e.id));
  const once = EXAMPLES.every((e) => ids.filter((id) => id === e.id).length === 1);
  return [{ ok: once && ids.every((id) => known.has(id)), text: `Beispielliste: ${EXAMPLES.length} Beispiele in ${EXAMPLE_GROUPS.length} Gruppen (${EXAMPLE_GROUPS.map((g) => g.title).join(', ')}), jedes genau einmal` }];
}

// Alle Gruppen für tests.html und tools/run-web-tests.mjs
// Erklärsätze nur in der Stufe „Erklärt“: Übersicht und Prüfung bleiben, wie sie waren
function explainNoteChecks() {
  const checks = [];
  for (const id of ['demo', 'kragarm', 'einfeld-q']) {
    const example = EXAMPLES.find((e) => e.id === id);
    if (!example) {
      checks.push({ ok: false, text: `Beispiel ${id} fehlt` });
      continue;
    }
    const result = solve(example.model);
    const forces = internalForces(result);
    const plain = renderSolution(result, forces, 2, { explain: false });
    const explained = renderSolution(result, forces, 2, { explain: true });
    const notes = (html) => (html.match(/<p class="sol-note">/g) || []).length;
    const said = ['Jetzt ist nur noch', 'Am Kragarm trägt die Einspannung', 'Für jedes Innenlager', 'Jedes Feld wird als einfacher Balken', 'Das grösste Moment liegt dort'];
    const leaked = said.filter((text) => plain.includes(text));
    checks.push({ ok: !leaked.length && notes(explained) > notes(plain), text: `${id}: Erklärsätze nur in „Erklärt“ (${notes(plain)} → ${notes(explained)} Hinweise)${leaked.length ? ` – auch ohne: ${leaked.join(', ')}` : ''}` });
  }
  return checks;
}

export function allTestGroups() {
  const groups = runTests().map(({ example, checks }) => ({ title: example.title, source: example.source, checks }));
  for (const group of runCoreTests()) groups.push({ title: `Rechenkern: ${group.title}`, source: 'Lehrbuchformeln (Einfeldträger, Kragarm, Durchlaufträger, Einspannungen)', checks: group.checks });
  groups.push({ title: 'Gegenrechnung: 300 Zufallsmodelle', source: 'zufällige Lager und Lasten, dazu Einspannungen und Kragarme; Weggrössenverfahren', checks: crossCheck(300, 1) });
  groups.push({ title: 'Herleitung am Cursor: Tabellenformeln der Biegelinie', source: 'Einfeldträger, Bautabellen', checks: tableDeflectionChecks() });
  groups.push({ title: 'Sonderfälle aus der Prüfrunde', source: 'Vorzeichenwechsel (ungeteilte Last im Weggrössenverfahren), Lösungsweg', checks: [...specialChecks(), ...deriveRelationCheck()] });
  groups.push({ title: 'Trapez- und Dreieckslasten (Stichproben)', source: 'Sollwerte aus unabhängiger numerischer Integration (StatiCulator)', checks: trapezChecks() });
  for (const group of runDesignTests()) groups.push({ title: `Bemessung: ${group.title}`, source: group.source || '', checks: group.checks });
  groups.push(...tableGroups());
  groups.push({ title: 'Bedienung: Dateien und Links öffnen', source: 'js/file-check.js (gleiche Regeln wie StatiCulator Web)', checks: uiFileChecks() });
  groups.push({ title: 'Foto-Import: Antwort des Workers übernehmen', source: 'js/photo-task.js, Auftrag „beamsmith“ im Foto-Worker (Repo StatiCulator, worker/)', checks: photoTaskChecks() });
  groups.push({ title: 'Lösungsweg: Biegelinie wie im Bild', source: 'js/solution.js: gewähltes Profil der Bemessung bzw. E und I der Karte „Träger“; Stellenregel für I und EI', checks: deflectionStepChecks() });
  groups.push({ title: 'Bedienung: Breitbild', source: 'js/wide.js: Grenze zwischen Skizze und Ergebnissen (Ziehen, Pfeiltasten, gespeicherter Anteil)', checks: wideChecks() });
  groups.push({ title: 'Skizze: Indizes tiefgestellt', source: 'js/figure.js mit shared/format.js indexName, svgIndexText', checks: sketchIndexChecks() });
  groups.push({ title: 'Bedienung: Beispielliste', source: 'js/examples.js EXAMPLE_GROUPS (Einfeld, Durchlauf, Einspannung)', checks: exampleGroupChecks() });
  groups.push({ title: 'Bedienung: Entf in der Skizze', source: 'js/examples.js deletionPlan, js/app.js deleteSelection (Rückgängig mit Strg+Z)', checks: deleteChecks() });
  groups.push({ title: 'V- und M-Fläche: Schrift am Handy, „V = 0 bei x“', source: 'shared/diagrams.js (textScale, Papierfläche; gleiche Erwartung wie StatiCulator Web)', checks: diagramChecks() });
  groups.push({ title: 'Erklärt: Erklärung beim Überfahren und Antippen der Formelzeichen', source: 'shared/term-tips.js, shared/design-terms.js; Erklärsätze in js/solution.js und js/solution-continuous.js', checks: [
    ...termTipChecks({ sample: { tex: String.raw`M_{A}\, l_{1} + 2\, M_{B}\, (l_{1} + l_{2}) + M_{C}\, l_{2} = -(\mathcal{R}_{1} + \mathcal{L}_{2})`, html: 'mit q<sub>d</sub> und M<sub>Rd</sub>', expect: ['M A', 'l 1', 'M B', 'ℛ 1', 'ℒ 2', 'q d', 'M Rd'] } }),
    ...explainNoteChecks(),
  ] });
  groups.push(...englishGroups());
  groups.push(...pruefungGroups());
  groups.push({ title: 'Prüfrunde 12.12.: Systemskizze am Handy, mit Schrift-Zoom und im Massstab', source: 'js/figure.js (Masskette, Platzierer, Masshilfslinien, Schriftfaktor, Massstab)', checks: figurePruefungChecks() });
  groups.push({ title: 'Abnahme 1: Systemskizze – Lagernamen beim eigenen Lager, keine Schrift auf Träger, Lagersymbolen und Stützen', source: 'js/figure.js (Platzierer, Lagernamen, Höhenmasse im Massstab)', checks: figureAbnahmeChecks() });
  // in Node liest uiAbnahmeChecks() app.js von der Platte, im Browser gilt uiAbnahmeBrowserChecks() in renderTests
  const tipChecks = uiAbnahmeChecks();
  if (tipChecks.length) groups.push({ title: 'Abnahme 1: Glied-Hinweis und Formelzeichen-Fenster nicht übereinander', source: 'js/app.js termTipSpot, positionTip, initTermHover', checks: tipChecks });
  const peekChecks = peekAbnahmeChecks();
  if (peekChecks.length) groups.push({ title: 'Abnahme 2: Schwebende Skizze nie auf der überfahrenen Gleichung', source: 'js/app.js figurePeekSpot, peekLine, showFigurePeek', checks: peekChecks });
  return groups;
}

export async function renderTests(target) {
  const groups = allTestGroups();
  // nur hier im Browser, nicht in tools/run-web-tests.mjs: berechnete Stile von index.html
  groups.push({ title: 'Breitbild: Skizzen-Spalte so hoch wie die Eingabe, auch mit Schrift-Zoom (nur im Browser)', source: 'css/beamsmith.css .figure-col, shared/app.css .inputs', checks: await wideHeightChecks() });
  groups.push({ title: 'Prüfrunde 12.12.: Leistung beim Start und Offline-Speicher (nur im Browser)', source: 'js/app.js init, tools/stamp-web-version.mjs → index.html, sw.js', checks: await leistungChecks() });
  groups.push({ title: 'Abnahme 1: Glied-Hinweis und Formelzeichen-Fenster nicht übereinander (nur im Browser)', source: 'js/app.js termTipSpot, positionTip, initTermHover', checks: await uiAbnahmeBrowserChecks() });
  groups.push({ title: 'Abnahme 2: Schwebende Skizze nie auf der überfahrenen Gleichung (nur im Browser)', source: 'js/app.js figurePeekSpot, peekLine, showFigurePeek', checks: await peekAbnahmeBrowserChecks() });
  let passed = 0;
  let failed = 0;
  const rows = [];
  for (const { title, source, checks } of groups) {
    for (const c of checks) (c.ok ? passed++ : failed++);
    // lange Gruppen (Zufallsmodelle) zusammengefasst, Fehler immer sichtbar
    const shown = checks.length > 40 ? checks.filter((c, i) => !c.ok || i >= checks.length - 1) : checks;
    const more = shown.length < checks.length ? `<li class="ok">… ${checks.length - shown.length} weitere Prüfungen bestanden</li>` : '';
    rows.push(`<section><h2>${title}</h2><p class="src">${source || ''}</p><ul>${shown
      .map((c) => `<li class="${c.ok ? 'ok' : 'bad'}">${c.ok ? '✓' : '✗'} ${c.text}</li>`)
      .join('')}${more}</ul></section>`);
  }
  target.innerHTML = `<p id="summary" class="${failed ? 'bad' : 'ok'}">${failed ? 'FEHLER' : 'OK'}: ${passed} bestanden, ${failed} fehlgeschlagen</p>${rows.join('')}`;
}
