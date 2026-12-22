// Prüft den Rechenkern gegen die Sollwerte aus den Musterlösungen (examples.js).
import { EXAMPLES } from './examples.js';
import { solve, internalForces } from './statik.js';
import { runDesignTests } from './tests-bemessung.js';
import { tableGroups } from './tests-tables.js';
import { englishGroups } from './tests-english.js';
import { nachtragGroups } from './tests-nachtrag.js';
import { cutForces, shearAreas, deflectionParts, lineAt, tableDeflection, shearDerivation, momentDerivation } from './cursor-derive.js';
import { deflection } from './bemessung.js';
import { uiFileChecks, photoTaskChecks, wideChecks, deleteChecks, diagramChecks, wideHeightChecks, peekStyleChecks, figureLabelChecks, figureSpeedChecks, leverBadgeChecks, deflectionHeadChecks, deflectionHeadBoxChecks, cantileverSideChecks, cantileverSideBoxChecks, highlightContrastChecks, diagramSpeedChecks, texCacheChecks, supportNameChecks, tableFitChecks, beaconChecks, tipZoomChecks, peekPlaceChecks, commaInputChecks } from './tests-ui.js';
import { renderSolution } from './solution.js';
import { segmentOutside } from './figure.js';
import { termTipChecks, freeTopChecks } from '../shared/tests-term-tips.js';

const TOLERANCE = 0.02; // kN bzw. kNm, Musterlösungen runden auf 2 Stellen

function close(actual, expected, tolerance = TOLERANCE) {
  return Math.abs(actual - expected) <= tolerance;
}

export function runTests() {
  const results = [];
  for (const example of EXAMPLES) {
    const checks = [];
    const result = solve(example.model);
    if (!result.ok) {
      checks.push({ ok: false, text: `Fehler: ${result.error}` });
      results.push({ example, checks });
      continue;
    }
    const expect = example.expect;
    if (!expect) {
      checks.push({ ok: true, text: `ohne Sollwerte – ${result.reactions.map((r) => `${r.name}: Rx ${r.Rx.toFixed(2)}, Rz ${r.Rz.toFixed(2)}`).join(' | ')}` });
    } else {
      for (const r of result.reactions) {
        const e = expect[r.name];
        if (!e) continue;
        if (e.x !== undefined) checks.push({ ok: close(r.Rx, e.x), text: `${r.name}_x = ${r.Rx.toFixed(2)} (soll ${e.x})` });
        if (e.z !== undefined) checks.push({ ok: close(r.Rz, e.z), text: `${r.name}_z = ${r.Rz.toFixed(2)} (soll ${e.z})` });
      }
      checks.push({ ok: Math.abs(result.steps.check.residual) < 1e-6, text: `Kontrolle ΣM (DP: ${result.steps.check.pivot}) = ${result.steps.check.residual.toExponential(2)}` });
      const forces = internalForces(result);
      if (expect.moments || expect.mMax !== undefined || expect.mMin !== undefined) {
        if (!forces.ok) {
          checks.push({ ok: false, text: `Schnittgrössen fehlen: ${forces.reason}` });
        } else {
          for (const [x, m] of expect.moments || []) {
            const value = forces.valueAt(x).m;
            checks.push({ ok: close(value, m, 0.05), text: `M(${x}) = ${value.toFixed(2)} (soll ${m})` });
          }
          if (expect.mMax !== undefined) checks.push({ ok: close(forces.mMax.m, expect.mMax, 0.1), text: `Mmax = ${forces.mMax.m.toFixed(2)} bei x = ${forces.mMax.x.toFixed(3)} (soll ${expect.mMax})` });
          if (expect.mMin !== undefined) checks.push({ ok: close(forces.mMin.m, expect.mMin, 0.1), text: `Mmin = ${forces.mMin.m.toFixed(2)} bei x = ${forces.mMin.x.toFixed(3)} (soll ${expect.mMin})` });
        }
      }
      if (forces.ok) checks.push(deriveCheck(result, forces), deflectionSumCheck(example.model, result, forces));
    }
    results.push({ example, checks });
  }
  // Bedienung: Dateien und Links öffnen (js/file-check.js, gleiche Regeln wie BeamSmith Web)
  results.push({ example: { title: 'Bedienung: Dateien und Links öffnen', source: 'js/file-check.js' }, checks: uiFileChecks() });
  results.push({ example: { title: 'Foto-Import: Antwort des Workers übernehmen', source: 'js/photo-task.js, Auftrag „staticulator“ im Foto-Worker (worker/)' }, checks: photoTaskChecks() });
  results.push({ example: { title: 'Breitbild: Grenze zwischen Skizze und Lösungsweg', source: 'js/wide.js' }, checks: wideChecks() });
  results.push({ example: { title: 'Bedienung: Entf in der Skizze', source: 'js/examples.js deletionPlan, js/app.js deleteSelection (Rückgängig mit Strg+Z)' }, checks: deleteChecks() });
  results.push({ example: { title: 'Erklärt: Erklärung beim Überfahren und Antippen der Formelzeichen', source: 'shared/term-tips.js, shared/design-terms.js' }, checks: termTipChecks({ sample: { tex: String.raw`\Sigma M_{(B)} = 0{:}\quad A_{z} \cdot 6.50\,\text{m} - F_{1} \cdot 2.00\,\text{m} = 0`, html: 'mit f<sub>c,0,d</sub> = 1.2', expect: ['ΣM', 'A z', 'F 1', 'f c,0,d'] } }) });
  results.push({ example: { title: 'Erklärt: Glied-Hinweis und Erklärung eines Formelzeichens überdecken sich nicht', source: 'shared/term-tips.js (freeTop), js/app.js (positionTip)' }, checks: freeTopChecks() });
  results.push({ example: { title: 'V- und M-Fläche: Schrift am Handy, „V = 0 bei x“', source: 'shared/diagrams.js (textScale, Papierfläche)' }, checks: diagramChecks() });
  results.push({ example: { title: 'Biegelinie am Handy: Untertitel bricht um statt aus dem Bild zu laufen', source: 'shared/diagrams.js renderDeflection (Abnahme AZ-3)' }, checks: deflectionHeadChecks() });
  results.push({ example: { title: 'Biegelinie mit zwei Kragarmen: jeder Wert nennt seine Seite und steht auf ihr', source: 'shared/diagrams.js renderDeflection (Abnahme AZ-4)' }, checks: cantileverSideChecks() });
  results.push({ example: { title: 'Flächen mit vielen Lasten: Linientest der Beschriftungen nur in Reichweite, gleich gezählt', source: 'shared/diagrams.js lineHitCounter (G-L1)' }, checks: diagramSpeedChecks() });
  results.push({ example: { title: 'Skizze am Handy: Beschriftungen frei und beim eigenen Pfeil, Schrift mindestens 11 px', source: 'js/figure.js (createPlacer, renderFigure)' }, checks: figureLabelChecks() });
  results.push({ example: { title: 'V- und M-Fläche: Lagernamen bei ihrer Marke, kein Wert auf einem anderen', source: 'shared/diagrams.js (placeSupportName, namesZone)' }, checks: supportNameChecks() });
  results.push({ example: { title: 'Formeln: KaTeX-Ausgabe wird je Quelltext gemerkt (Leistung)', source: 'shared/steps.js (tex)' }, checks: texCacheChecks() });
  results.push({ example: { title: 'Skizze mit vielen Lasten: Platzsuche begrenzt (Leistung)', source: 'js/figure.js (createPlacer, renderFigure)' }, checks: figureSpeedChecks() });
  // Ungültiges z (Text statt Zahl): Fehler statt still auf der Achse rechnen; leer heisst weiter „auf der Achse“
  const base = { axis: [{ x: 0, z: 0 }, { x: 6, z: 0 }], loads: [{ kind: 'F', dir: 'down', value: 10, x: 3, z: null, name: '' }], pivot: 'B' };
  const twoSupports = (zA) => [{ name: 'A', type: 'fest', x: 0, z: zA }, { name: 'B', type: 'rolle', x: 6 }];
  const badSupport = solve({ ...base, supports: twoSupports(NaN) });
  const badLoad = solve({ ...base, supports: twoSupports(null), loads: [{ ...base.loads[0], z: NaN }] });
  const empty = solve({ ...base, supports: twoSupports(null) });
  results.push({ example: { title: 'Bedienung: ungültiges z', source: 'js/statik.js' }, checks: [
    { ok: !badSupport.ok && /Lager A: z ist keine gültige Zahl/.test(badSupport.error), text: `Lager A mit z „oben“: ${badSupport.ok ? 'gerechnet' : badSupport.error}` },
    { ok: !badLoad.ok && /keine gültige Zahl/.test(badLoad.error), text: `Last mit z „oben“: ${badLoad.ok ? 'gerechnet' : badLoad.error}` },
    { ok: empty.ok && Math.abs(empty.reactions[0].Rz - 5) < 1e-9, text: 'z leer: Lager auf der Achse, A_z = 5 kN' },
  ] });
  // Achse unvollständig (x leer oder Text) oder ohne Länge: rote Meldung statt eines alten Lösungswegs, und keine
  // Warnungen „liegt ausserhalb der Trägerachse“ dazu (Prüfrunde: fünf Zeilen bei Länge 0)
  const lager = twoSupports(null);
  const gap = solve({ ...base, axis: [{ x: 0, z: 0 }, { x: null, z: 0 }], supports: lager });
  const word = solve({ ...base, axis: [{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: NaN, z: 0 }], supports: lager });
  const zero = solve({ ...base, axis: [{ x: 0, z: 0 }, { x: 0, z: 0 }], supports: lager });
  results.push({ example: { title: 'Bedienung: Achse unvollständig oder ohne Länge', source: 'js/statik.js' }, checks: [
    { ok: !gap.ok && /P2 braucht ein gültiges x/.test(gap.error) && !gap.warnings.length, text: `P2 x leer: ${gap.ok ? 'gerechnet' : gap.error}` },
    { ok: !word.ok && /P3 braucht ein gültiges x/.test(word.error) && !word.warnings.length, text: `P3 x „abc“: ${word.ok ? 'gerechnet' : word.error}` },
    { ok: !zero.ok && !zero.warnings.length, text: `Länge 0: ${zero.ok ? 'gerechnet' : zero.error} – ${zero.warnings.length} Warnungen` },
  ] });
  // Riesige Lasten (Prüfrunde 12.12., R-A8): über 1 000 000 nicht rechnen und es sagen, statt 6.9e+29 kN auszugeben
  {
    const big = solve({ ...base, supports: twoSupports(null), loads: [...base.loads, { kind: 'F', dir: 'down', value: 1e30, x: 4, z: null, name: '' }] });
    const bigQ = solve({ ...base, supports: twoSupports(null), loads: [...base.loads, { kind: 'q', dir: 'down', value: 5, value2: 3e6, x1: 0, x2: 6, name: '' }] });
    const edge = solve({ ...base, supports: twoSupports(null), loads: [{ kind: 'F', dir: 'down', value: 1e6, x: 3, z: null, name: '' }] });
    results.push({ example: { title: 'Bedienung: riesige Lasten', source: 'js/statik.js (MAX_LOAD)' }, checks: [
      { ok: big.ok && Math.abs(big.reactions[0].Rz - 5) < 1e-9 && big.warnings.some((w) => /F2: Wert über 1 000 000/.test(w)), text: `F2 = 1e30 kN: nicht gerechnet, Meldung „${big.warnings.join(' ')}“, A_z = ${big.ok ? big.reactions[0].Rz : '–'} kN` },
      { ok: bigQ.ok && Math.abs(bigQ.reactions[0].Rz - 5) < 1e-9 && bigQ.warnings.some((w) => /q1: Wert über 1 000 000/.test(w)), text: 'q1 mit Endwert 3 000 000 kN/m: nicht gerechnet, mit Meldung' },
      { ok: edge.ok && Math.abs(edge.reactions[0].Rz - 5e5) < 1e-6 && !edge.warnings.length, text: 'F = 1 000 000 kN (Grenze): wird gerechnet, ohne Meldung' },
    ] });
  }
  results.push({ example: { title: 'Lösungsweg: „=“ nur, wenn die gezeigten Zahlen aufgehen', source: 'js/solution.js, shared/steps.js relation()' }, checks: relationChecks() });
  results.push({ example: { title: 'Herleitung am Zeiger: „=“ nur, wenn die gezeigten Zahlen aufgehen', source: 'js/cursor-derive.js, shared/steps.js relation()' }, checks: deriveRelationChecks() });
  results.push({ example: { title: 'Skizze: Masshilfslinien setzen an Beschriftungen aus', source: 'js/figure.js' }, checks: [
    { ok: JSON.stringify(segmentOutside({ x1: 0, y1: 0, x2: 0, y2: 100 }, [{ x1: -5, y1: 20, x2: 5, y2: 30 }, { x1: -5, y1: 25, x2: 5, y2: 40 }, { x1: 10, y1: 0, x2: 20, y2: 100 }])) === '[[0,0.2],[0.4,1]]',
      text: 'senkrechte Hilfslinie durch zwei überlappende Beschriftungen: ein Stück davor, eines danach' },
    { ok: JSON.stringify(segmentOutside({ x1: 0, y1: 50, x2: 100, y2: 50 }, [{ x1: -10, y1: 40, x2: 10, y2: 60 }])) === '[[0.1,1]]'
      && JSON.stringify(segmentOutside({ x1: 0, y1: 50, x2: 100, y2: 50 }, [])) === '[[0,1]]',
      text: 'waagrechte Hilfslinie: Anfang unter der Beschriftung fällt weg, ohne Beschriftung ganz' },
  ] });
  return results;
}

// Schritte 2 und 3 aller Beispiele mit 1, 2 und 3 Dezimalen: „B_z = a / l = b“ und „A_z = s ± B_z = c“ nur mit „=“,
// wenn die gezeigten Zahlen gerundet das gezeigte Ergebnis ergeben, sonst „≈“ (Prüfrunde: 12.35 / 4.00 = 3.09,
// 36.38 − 20.03 = 16.34). Die Summe der Lasten in ΣV prüft das Prüferskript über 1800 Zufallssysteme.
function relationChecks() {
  const roundsTo = (calc, shown) => {
    const f = 10 ** (String(shown).split('.')[1] || '').length;
    return Math.abs((Math.sign(calc) * Math.floor(Math.abs(calc) * f + 0.5 + 1e-7)) / f - Number(shown)) < 1e-9;
  };
  let lines = 0;
  let approx = 0;
  const bad = [];
  for (const example of EXAMPLES) {
    const result = solve(example.model);
    if (!result.ok) continue;
    const forces = internalForces(result);
    for (const decimals of [1, 2, 3]) {
      const html = renderSolution(result, forces, decimals, { explain: true });
      for (const [, line] of html.matchAll(/<div class="sol-(?:eq|res)"><code>(.*?)<\/code>/g)) {
        const div = line.match(/\\dfrac\{(-?[\d.]+)\}\{([\d.]+)\} (=|\\approx) (-?[\d.]+)/);
        const sum = line.match(/^[A-Z]_\{z\} (?:=|\\approx) (-?[\d.]+) ([-+]) ([\d.]+) (=|\\approx) (-?[\d.]+)/);
        const found = div ? { rel: div[3], calc: Number(div[1]) / Number(div[2]), shown: div[4] }
          : sum ? { rel: sum[4], calc: Number(sum[1]) + (sum[2] === '-' ? -1 : 1) * Number(sum[3]), shown: sum[5] } : null;
        if (!found) continue;
        lines++;
        if (found.rel !== '=') approx++;
        if ((found.rel === '=') !== roundsTo(found.calc, found.shown)) bad.push(`${example.id}, ${decimals} Dez.: ${line}`);
      }
    }
  }
  // Tabelle „Glieder der Momentensumme“: „≈“ vor der Summe genau dann, wenn die gezeigten Zeilen sie nicht ergeben (R-B9)
  let tables = 0;
  let tableApprox = 0;
  const badTables = [];
  for (const example of EXAMPLES) {
    const result = solve(example.model);
    if (!result.ok) continue;
    for (const decimals of [1, 2, 3]) {
      const html = renderSolution(result, internalForces(result), decimals, { explain: true });
      const table = html.match(/<summary>Glieder der Momentensumme[\s\S]*?<\/table>/);
      if (!table) continue;
      const num = (text) => Number(text.replace('−', '-').replace(/[\s\u202f]/g, ''));
      const rows = [...table[0].matchAll(/<tr data-term="m:\d+">.*?<td class="num">([^<]*)<\/td><\/tr>/g)].map((m) => num(m[1]));
      const sum = table[0].match(/<tr class="sum">.*?<td class="num">(≈ )?([^<]*)<\/td>/);
      if (!sum) continue;
      tables++;
      if (sum[1]) tableApprox++;
      const fits = roundsTo(rows.reduce((a, b) => a + b, 0), num(sum[2]).toFixed(decimals));
      if (fits === !!sum[1]) badTables.push(`${example.id}, ${decimals} Dez.: Zeilen ${rows.join(' + ')}, Summe ${sum[1] || ''}${sum[2]}`);
    }
  }
  return [
    { ok: lines > 0 && !bad.length, text: `${lines} Zeilen geprüft, davon ${approx} mit „≈“${bad.length ? ` – falsch: ${bad.slice(0, 3).join(' | ')}` : ''}` },
    { ok: tables > 0 && tableApprox > 0 && !badTables.length, text: `Gliedertabelle: ${tables} Summen geprüft, davon ${tableApprox} mit „≈“${badTables.length ? ` – falsch: ${badTables.slice(0, 3).join(' | ')}` : ''}` },
  ];
}

// Herleitung am Zeiger (V, M aus den Flächen, Kontrolle mit der Momentensumme): „=“ nur, wenn die gezeigten Zahlen
// das gezeigte Ergebnis ergeben, sonst „≈“ (Prüfrunde 2, BS2-1/SC2-14). Unabhängig nachgerechnet: Der letzte Zahlen-
// ausdruck jeder Zeile wird mit den gezeigten Zahlen ausgewertet und gerundet mit dem Ergebnis verglichen.
function deriveRelationChecks() {
  const roundsTo = (calc, shown) => {
    const f = 10 ** (String(shown).split('.')[1] || '').length;
    return Math.abs((Math.sign(calc) * Math.floor(Math.abs(calc) * f + 0.5 + 1e-7)) / f - Number(shown)) < 1e-9;
  };
  // TeX der gezeigten Zahlen → Rechenausdruck; null, wenn noch Namen darin stehen
  const toExpr = (texSource) => {
    let s = texSource.replace(/\\phantom\{M\}/g, '').replace(/\\cdot/g, '*');
    for (let i = 0; i < 4; i++) s = s.replace(/\\tfrac\{([^{}]*)\}\{([^{}]*)\}/g, '(($1)/($2))');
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
      const shown = parts[parts.length - 1].trim();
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
    const result = solve(example.model);
    if (!result.ok) continue;
    const forces = internalForces(result);
    if (!forces.ok) continue;
    for (const decimals of [1, 2, 3]) {
      for (let k = 1; k < 40; k++) {
        const x = forces.xmin + ((forces.xmax - forces.xmin) * k) / 40;
        look(example.id, shearDerivation(result, forces, x, 'left', decimals));
        look(example.id, momentDerivation(result, forces, x, false, decimals).html);
      }
      for (const e of forces.events) {
        if (e.x <= forces.xmin + 1e-9 || e.x >= forces.xmax - 1e-9) continue;
        look(example.id, shearDerivation(result, forces, e.x, 'both', decimals));
        look(example.id, momentDerivation(result, forces, e.x, true, decimals).html);
      }
    }
  }
  return [{ ok: lines > 100 && approx > 0 && !bad.length, text: `Herleitung am Zeiger: ${lines} Zeilen mit Zahlen nachgerechnet, davon ${approx} mit „≈“${bad.length ? ` – falsch: ${bad.slice(0, 3).join(' | ')}` : ''}` }];
}

// Herleitung am Cursor: V als Summe der Kräfte links vom Schnitt, M als Summe der Querkraftflächen (plus
// Einzelmomente) und als Momentensumme links müssen an jeder Stelle mit den Schnittgrössen übereinstimmen
// Biegelinie am Cursor: Die Anteile der einzelnen Lasten (jede mit eigenen Lagerkräften) ergeben zusammen
// die Biegelinie (Überlagerung)
function deflectionSumCheck(model, result, forces) {
  const EI = 50000;
  const supportsX = result.reactions.map((r) => r.x);
  const total = deflection(forces, supportsX, EI);
  if (!total) return { ok: true, text: 'Biegelinie: nicht gerechnet (kein gerader Träger zwischen zwei Lagern)' };
  const parts = deflectionParts(model, { result, forces }, EI);
  let worst = 0;
  for (const [x, w] of total.points) worst = Math.max(worst, Math.abs(parts.reduce((s, p) => s + lineAt(p.points, x), 0) - w));
  return { ok: worst < 1e-9, text: `Biegelinie am Cursor: Summe der Anteile von ${parts.length} ${parts.length === 1 ? 'Last' : 'Lasten'} = Biegelinie, grösste Abweichung ${(worst * 1000).toExponential(1)} mm` };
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
    const EI = 20000;
    const [part] = deflectionParts(model, { result, forces }, EI);
    let worst = 0;
    for (const x of [0.7, 1.5, 2.5, 3, 4.2, 5.5]) {
      const formula = tableDeflection(part, x, forces, [0, 6], EI, 2);
      worst = Math.max(worst, Math.abs(formula.value - lineAt(part.points, x)) / Math.abs(formula.value));
    }
    checks.push({ ok: worst < 0.002, text: `Tabellenformel ${c.title}, L = 6.00 m: grösste Abweichung zur numerischen Biegelinie ${(worst * 100).toFixed(3)} %` });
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

export async function renderTests(target) {
  const results = runTests();
  for (const group of runDesignTests()) results.push({ example: { title: `Bemessung: ${group.title}`, source: group.source }, checks: group.checks });
  results.push({ example: { title: 'Herleitung am Cursor: Tabellenformeln der Biegelinie', source: 'Einfeldträger, Bautabellen' }, checks: tableDeflectionChecks() });
  results.push({ example: { title: 'Trapez- und Dreieckslasten (Stichproben)', source: 'Sollwerte aus unabhängiger numerischer Integration' }, checks: trapezChecks() });
  for (const group of tableGroups()) results.push({ example: { title: group.title, source: group.source }, checks: group.checks });
  for (const group of englishGroups()) results.push({ example: { title: group.title, source: group.source }, checks: group.checks });
  for (const group of await nachtragGroups()) results.push({ example: { title: group.title, source: group.source }, checks: group.checks });
  // nur hier im Browser, nicht in tools/run-web-tests.mjs: berechnete Stile von index.html
  results.push({ example: { title: 'Schwebende Skizze, „Eigene Lösung prüfen“, Formelzeichen im Nenner, Fokus unter der Sprungleiste (nur im Browser)', source: 'shared/app.css (.figure-peek, .self-check-verdict, .katex .vlist)' }, checks: await peekStyleChecks() });
  results.push({ example: { title: 'Eingabetabellen und „Eigene Lösung prüfen“: kein Wert abgeschnitten, Tabelle bleibt in der Karte (nur im Browser)', source: 'shared/app.css (label.cell input, .cell.q-values input, table.grid, .self-check-row)' }, checks: await tableFitChecks() });
  results.push({ example: { title: 'Erklärt: Erklärung eines Formelzeichens mit Schrift-Zoom ganz im Fenster (nur im Browser)', source: 'shared/term-tips.js (place), shared/app.css (.sym-tip-pop)' }, checks: await tipZoomChecks() });
  results.push({ example: { title: 'Schwebende Skizze: deckt das Glied nicht zu, auf breiten Fenstern lesbar (nur im Browser)', source: 'js/app.js (showFigurePeek, positionTip)' }, checks: await peekPlaceChecks() });
  results.push({ example: { title: 'Besucherstatistik nur auf der Website und nur mit Netz', source: 'index.html (nur im Browser)' }, checks: await beaconChecks() });
  results.push({ example: { title: 'Biegelinie am Handy: Untertitel ganz im Bild, gemessen (nur im Browser)', source: 'shared/diagrams.js renderDeflection (Abnahme AZ-3)' }, checks: deflectionHeadBoxChecks() });
  results.push({ example: { title: 'Biegelinie mit zwei Kragarmen am Handy: Wert auf seiner Seite, gemessen (nur im Browser)', source: 'shared/diagrams.js renderDeflection (Abnahme AZ-4)' }, checks: cantileverSideBoxChecks() });
  results.push({ example: { title: 'Markierung „Leuchten“ und „Farbe“: Schrift der Auswahl mindestens 4.5 : 1, hell und dunkel (nur im Browser)', source: 'shared/app.css (Abnahme AZ-5)' }, checks: await highlightContrastChecks() });
  results.push({ example: { title: 'Komma mit drei Ziffern („1,500“): Eingabe, Speicher und Sprachwechsel (nur im Browser)', source: 'shared/format.js, js/app.js (RE-5)' }, checks: await commaInputChecks() });
  results.push({ example: { title: 'Hebelarm der gewählten Last am Handy: Plaketten frei von Massen und Beschriftungen (nur im Browser)', source: 'js/app.js drawLever (Abnahme AZ-2)' }, checks: await leverBadgeChecks() });
  results.push({ example: { title: 'Breitbild: Skizzen-Spalte so hoch wie die Eingabe, auch mit Schrift-Zoom (nur im Browser)', source: 'css/staticulator.css .wide-figures, shared/app.css .inputs' }, checks: await wideHeightChecks() });
  let passed = 0;
  let failed = 0;
  const rows = [];
  for (const { example, checks } of results) {
    for (const c of checks) (c.ok ? passed++ : failed++);
    rows.push(`<section><h2>${example.title}</h2><p class="src">${example.source}</p><ul>${checks
      .map((c) => `<li class="${c.ok ? 'ok' : 'bad'}">${c.ok ? '✓' : '✗'} ${c.text}</li>`)
      .join('')}</ul></section>`);
  }
  target.innerHTML = `<p id="summary" class="${failed ? 'bad' : 'ok'}">${failed ? 'FEHLER' : 'OK'}: ${passed} bestanden, ${failed} fehlgeschlagen</p>${rows.join('')}`;
}
