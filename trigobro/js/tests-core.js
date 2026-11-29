// Tests für den Rechenkern trig-core.js (ohne DOM, in Node und im Browser lauffähig).
// 1. Port von TrigoSelfTest.xojo_code (Desktop 15.3.0): Run, RunCombinationMatrix,
//    RunStructuredTraceMatrix, RunSolverFormulaProviderMatrix und RunRandomFuzz mit gleichen Fällen
//    und Sollwerten. Nicht portiert: RunOutputKeyMatrix (prüft TriangleOutputHtml, nicht den Kern).
// 2. Review-Szenarien aus dem Desktop-Review vom 24.11.2026.
// 3. Eigener deterministischer Fuzz (fester Seed): alle Dreier-Kombinationen aus Seiten/Winkeln und
//    Stichproben mit Höhen/F/U/s/r/R.
import {
  solve, solveTriangle, additionalFormulaSteps, classificationFormulaSteps, derivedValueFormulaSteps,
  failureFormulaSteps, resultFormulaSteps,
} from './trig-core.js';
import { parseAngleText, formatNumber } from './angle.js';
import { piValue, valueIsFinite, relativeTolerance, triangleArea, cstr, xTrim, textContains, textEquals } from './trig-math.js';

const kPi = piValue();
const EOL = '\n';
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function group(title) {
  const checks = [];
  return {
    title,
    checks,
    check(ok, text) {
      checks.push({ ok: Boolean(ok), text });
    },
  };
}

// Sammelt Fehlertexte wie failures/output im Desktop-Selbsttest.
function unit() {
  return [];
}

// ---------------------------------------------------------------------------------------------
// Prüfhilfen aus TrigoSelfTest
// ---------------------------------------------------------------------------------------------

function checkClose(out, name, actual, expected, tolerance) {
  if (!valueIsFinite(actual) || !valueIsFinite(expected) || !valueIsFinite(tolerance) || tolerance < 0 || Math.abs(actual - expected) > tolerance) {
    out.push('FEHLER: ' + name + ' erwartet ' + cstr(expected) + ', erhalten ' + cstr(actual));
  }
}

function check345Solution(out, name, solution, exactLabels) {
  const tolerance = 0.000001;

  if (exactLabels) {
    checkClose(out, name + ', a', solution.a, 3, tolerance);
    checkClose(out, name + ', b', solution.b, 4, tolerance);
    checkClose(out, name + ', c', solution.c, 5, tolerance);
    checkClose(out, name + ', Alpha', solution.alpha, Math.asin(3 / 5), tolerance);
    checkClose(out, name + ', Beta', solution.beta, Math.asin(4 / 5), tolerance);
    checkClose(out, name + ', Gamma', solution.gamma, kPi / 2, tolerance);
    checkClose(out, name + ', Höhe zu a', solution.heightA, 4, tolerance);
    checkClose(out, name + ', Höhe zu b', solution.heightB, 3, tolerance);
    checkClose(out, name + ', Höhe zu c', solution.heightC, 2.4, tolerance);
  } else {
    const sides = [solution.a, solution.b, solution.c].sort((x, y) => x - y);
    checkClose(out, name + ', kleinste Seite', sides[0], 3, tolerance);
    checkClose(out, name + ', mittlere Seite', sides[1], 4, tolerance);
    checkClose(out, name + ', größte Seite', sides[2], 5, tolerance);
    const heights = [solution.heightA, solution.heightB, solution.heightC].sort((x, y) => x - y);
    checkClose(out, name + ', kleinste Höhe', heights[0], 2.4, tolerance);
    checkClose(out, name + ', mittlere Höhe', heights[1], 3, tolerance);
    checkClose(out, name + ', größte Höhe', heights[2], 4, tolerance);
  }

  checkClose(out, name + ', Fläche', solution.area, 6, tolerance);
  checkClose(out, name + ', Umfang', solution.perimeter, 12, tolerance);
  checkClose(out, name + ', Halbumfang', solution.semiperimeter, 6, tolerance);
  checkClose(out, name + ', Inkreisradius', solution.inradius, 1, tolerance);
  checkClose(out, name + ', Umkreisradius', solution.circumradius, 2.5, tolerance);
}

function checkTraceFormulasComplete(out, name, solution) {
  if (solution == null) return;
  if (!solution.success) return;

  for (const stepInfo of solution.traceSteps) {
    if (xTrim(stepInfo.title) !== '') {
      if (xTrim(stepInfo.symbolicFormula) === '' || xTrim(stepInfo.substitutedFormula) === '') {
        out.push("FEHLER: Solver-Trace '" + name + "' hat keine vollständige Formel bei: " + stepInfo.title);
      }
      if (textContains(stepInfo.symbolicFormula, '^\\circ}') || textContains(stepInfo.substitutedFormula, '^\\circ}')) {
        out.push("FEHLER: Solver-Trace '" + name + "' enthält eine ungültige Grad-Schreibweise bei: " + stepInfo.title);
      }
    }
  }
}

function checkFormulaStepListComplete(out, name, steps) {
  if (steps.length === 0) {
    out.push("FEHLER: Formel-Liste '" + name + "' ist leer.");
    return;
  }
  for (const stepInfo of steps) {
    if (xTrim(stepInfo.title) === '' || xTrim(stepInfo.symbolicFormula) === '' || xTrim(stepInfo.substitutedFormula) === '') {
      out.push("FEHLER: Formel-Liste '" + name + "' hat unvollständigen Schritt: " + stepInfo.title);
    }
    if (textContains(stepInfo.symbolicFormula, '^\\circ}') || textContains(stepInfo.substitutedFormula, '^\\circ}')) {
      out.push("FEHLER: Formel-Liste '" + name + "' enthält ungültige Grad-Schreibweise bei: " + stepInfo.title);
    }
  }
}

function check345Case(g, name, a, b, c, alpha, beta, gamma, isRightTriangle, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput, exactLabels) {
  const out = unit();
  const solution = solveTriangle(a, b, c, alpha, beta, gamma, isRightTriangle, 4, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput);

  if (solution.success) {
    check345Solution(out, name, solution, exactLabels);
    checkTraceFormulasComplete(out, name, solution);
    if (solution.traceSteps.length === 0) out.push("FEHLER: Kombi '" + name + "' hat keinen strukturierten Solver-Trace.");
  } else {
    out.push("FEHLER: Kombi '" + name + "' wurde nicht gelöst: " + solution.message);
  }
  g.check(out.length === 0, out.length ? out.join(' | ') : "Kombi '" + name + "' → 3-4-5 (" + solution.caseName + ')');
}

function checkGenericSuccessCase(g, name, a, b, c, alpha, beta, gamma, isRightTriangle, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput) {
  const out = unit();
  const solution = solveTriangle(a, b, c, alpha, beta, gamma, isRightTriangle, 4, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput);

  if (solution.success) {
    checkTraceFormulasComplete(out, name, solution);
    if (solution.a <= 0 || solution.b <= 0 || solution.c <= 0 || solution.alpha <= 0 || solution.beta <= 0 || solution.gamma <= 0) {
      out.push("FEHLER: Kombi '" + name + "' ist unvollständig gelöst.");
    }
  } else {
    out.push("FEHLER: Kombi '" + name + "' wurde nicht gelöst: " + solution.message);
  }
  g.check(out.length === 0, out.length ? out.join(' | ') : "Kombi '" + name + "' gelöst (" + solution.caseName + ')');
}

function checkExpectedFailureCase(g, name, a, b, c, alpha, beta, gamma, isRightTriangle, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput, expectedMessageFragment) {
  const solution = solveTriangle(a, b, c, alpha, beta, gamma, isRightTriangle, 4, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput);

  if (solution.success) {
    g.check(false, "FEHLER: Kombi '" + name + "' wurde gelöst, sollte aber abgelehnt werden.");
    return;
  }
  if (xTrim(expectedMessageFragment) !== '' && !textContains(solution.message, expectedMessageFragment)) {
    g.check(false, "FEHLER: Kombi '" + name + "' liefert unerwartete Meldung: " + solution.message);
    return;
  }
  g.check(true, "Kombi '" + name + "' abgelehnt: " + solution.message);
}

function checkTraceContains(out, name, solution, expectedTitleFragment) {
  if (solution == null) {
    out.push("FEHLER: Trace '" + name + "' hat keine gültige Lösung.");
    return;
  }
  if (!solution.success) {
    out.push("FEHLER: Trace '" + name + "' hat keine gültige Lösung: " + solution.message);
    return;
  }
  for (const stepInfo of solution.traceSteps) {
    if (textContains(stepInfo.title, expectedTitleFragment)) return;
  }
  out.push("FEHLER: Trace '" + name + "' enthält nicht: " + expectedTitleFragment);
}

function checkTraceNotContains(out, name, solution, forbiddenTitleFragment) {
  if (solution == null) return;
  if (!solution.success) return;
  for (const stepInfo of solution.traceSteps) {
    if (textContains(stepInfo.title, forbiddenTitleFragment)) {
      out.push("FEHLER: Trace '" + name + "' enthält unnötig: " + forbiddenTitleFragment);
      return;
    }
  }
}

function report(g, title, out) {
  g.check(out.length === 0, out.length ? title + ': ' + out.join(' | ') : title);
}

// ---------------------------------------------------------------------------------------------
// TrigoSelfTest.Run (Kernteil)
// ---------------------------------------------------------------------------------------------

function runSelfTestCore() {
  const g = group('Kern: Selbsttest Desktop – Run (Extremwerte, Regressionen)');
  let out;

  out = unit();
  const microScale = 0.0000000001;
  const microArea = 6 * microScale ** 2;
  checkClose(out, 'Skalierte Toleranz fuer Mikrowert', relativeTolerance(microScale), microScale / 1000000, microScale / 1000000000000);
  checkClose(out, 'Kahan-Heron Mikrodreieck', triangleArea(3 * microScale, 4 * microScale, 5 * microScale), microArea, microArea / 1000000);
  const microSolution = solveTriangle(3 * microScale, 4 * microScale, 5 * microScale, 0, 0, 0, false, 12, 0, 0, 0, microArea, 0, 0, 0, 0);
  if (microSolution.success) {
    checkClose(out, 'Mikrodreieck, Flaeche', microSolution.area, microArea, microArea / 1000000);
    if (!textContains(microSolution.triangleKind, 'ungleichseitig')) out.push('FEHLER: Mikrodreieck wurde wegen einer absoluten Seitentoleranz falsch klassifiziert: ' + microSolution.triangleKind);
  } else {
    out.push('FEHLER: Gueltiges Mikrodreieck wurde abgelehnt: ' + microSolution.message);
  }
  const microConflict = solveTriangle(3 * microScale, 4 * microScale, 5 * microScale, 0, 0, 0, false, 12, 0, 0, 0, 7 * microScale ** 2, 0, 0, 0, 0);
  if (microConflict.success) out.push('FEHLER: Deutlich widerspruechliche Flaeche eines Mikrodreiecks wurde durch absolute Toleranz verdeckt.');
  report(g, 'Mikrodreieck 3e-10/4e-10/5e-10 (Toleranz, Fläche, Widerspruch)', out);

  out = unit();
  const largeScale = 1e100;
  const largeArea = 6 * largeScale ** 2;
  checkClose(out, 'Kahan-Heron grosses Dreieck', triangleArea(3 * largeScale, 4 * largeScale, 5 * largeScale), largeArea, largeArea / 1000000);
  const largeSolution = solveTriangle(3 * largeScale, 4 * largeScale, 5 * largeScale, 0, 0, 0, false, 6, 0, 0, 0, 0, 0, 0, 0, 0);
  if (largeSolution.success) {
    checkClose(out, 'Grosses SSS-Dreieck, Flaeche', largeSolution.area, largeArea, largeArea / 1000000);
    checkClose(out, 'Grosses SSS-Dreieck, Gamma', largeSolution.gamma, kPi / 2, 0.000001);
  } else {
    out.push('FEHLER: Grosses, aber darstellbares SSS-Dreieck wurde abgelehnt: ' + largeSolution.message);
  }
  report(g, 'Grosses SSS-Dreieck 3e100/4e100/5e100', out);

  out = unit();
  const tinyHhhScale = 1e-158;
  const tinyHhhSolution = solveTriangle(0, 0, 0, 0, 0, 0, false, 12, 4 * tinyHhhScale, 3 * tinyHhhScale, 2.4 * tinyHhhScale, 0, 0, 0, 0, 0);
  if (tinyHhhSolution.success) {
    checkClose(out, 'Extrem kleines HHH-Dreieck, a', tinyHhhSolution.a, 3 * tinyHhhScale, tinyHhhScale / 1000000);
    checkClose(out, 'Extrem kleines HHH-Dreieck, b', tinyHhhSolution.b, 4 * tinyHhhScale, tinyHhhScale / 1000000);
    checkClose(out, 'Extrem kleines HHH-Dreieck, c', tinyHhhSolution.c, 5 * tinyHhhScale, tinyHhhScale / 1000000);
    checkTraceNotContains(out, 'Extrem kleines HHH ohne numerischen Umweg', tinyHhhSolution, 'Numerischer Lösungsweg');
  } else {
    out.push('FEHLER: Extrem kleines, aber darstellbares HHH-Dreieck wurde abgelehnt: ' + tinyHhhSolution.message);
  }
  const hugeHhhScale = 1e152;
  const hugeHhhSolution = solveTriangle(0, 0, 0, 0, 0, 0, false, 6, 4 * hugeHhhScale, 3 * hugeHhhScale, 2.4 * hugeHhhScale, 0, 0, 0, 0, 0);
  if (hugeHhhSolution.success) {
    checkClose(out, 'Extrem grosses HHH-Dreieck, a', hugeHhhSolution.a, 3 * hugeHhhScale, hugeHhhScale / 1000000);
    checkClose(out, 'Extrem grosses HHH-Dreieck, b', hugeHhhSolution.b, 4 * hugeHhhScale, hugeHhhScale / 1000000);
    checkClose(out, 'Extrem grosses HHH-Dreieck, c', hugeHhhSolution.c, 5 * hugeHhhScale, hugeHhhScale / 1000000);
    checkTraceNotContains(out, 'Extrem grosses HHH ohne numerischen Umweg', hugeHhhSolution, 'Numerischer Lösungsweg');
  } else {
    out.push('FEHLER: Extrem grosses, aber darstellbares HHH-Dreieck wurde abgelehnt: ' + hugeHhhSolution.message);
  }
  report(g, 'HHH mit Höhen 1e-158 und 1e152', out);

  out = unit();
  const tinyAngleSide = 3 * 1e-16;
  const tinyAngleExpected = 2 * Math.asin(tinyAngleSide / 2);
  const tinyAngleSolution = solveTriangle(tinyAngleSide, 1, 1, 0, 0, 0, false, 12, 0, 0, 0, 0, 0, 0, 0, 0);
  if (tinyAngleSolution.success) {
    checkClose(out, 'Extrem kleiner SSS-Winkel, Alpha', tinyAngleSolution.alpha, tinyAngleExpected, tinyAngleExpected / 1000000);
    checkClose(out, 'Extrem kleiner SSS-Winkel, Flaeche', tinyAngleSolution.area, tinyAngleSide / 2, tinyAngleSide / 2000000);
  } else {
    out.push('FEHLER: SSS-Dreieck mit extrem kleinem, darstellbarem Winkel wurde abgelehnt: ' + tinyAngleSolution.message);
  }
  report(g, 'SSS 3e-16/1/1 mit winzigem Winkel', out);

  out = unit();
  const hugeAreaSide = 1e155;
  const hugeIncludedAngle = 0.01;
  const hugeSASArea = (hugeAreaSide * Math.sin(hugeIncludedAngle)) * (hugeAreaSide / 2);
  const hugeSASSolution = solveTriangle(0, hugeAreaSide, hugeAreaSide, 0, 0, 0, false, 6, 0, 0, 0, hugeSASArea, 0, 0, 0, 0);
  if (hugeSASSolution.success) {
    checkClose(out, 'Extrem grosse Flaeche mit zwei Seiten, Alpha', hugeSASSolution.alpha, hugeIncludedAngle, 0.00000001);
    checkClose(out, 'Extrem grosse Flaeche mit zwei Seiten, Flaeche', hugeSASSolution.area, hugeSASArea, hugeSASArea / 1000000);
  } else {
    out.push('FEHLER: Darstellbare Extremflaeche mit zwei Seiten wurde abgelehnt: ' + hugeSASSolution.message);
  }
  report(g, 'Fläche + zwei Seiten 1e155 ohne Überlauf', out);

  out = unit();
  const hugeRightC = 4 * 1e154;
  const hugeRightArea = 1e308;
  const hugeRightAreaSolution = solveTriangle(0, 0, hugeRightC, 0, 0, 0, true, 6, 0, 0, 0, hugeRightArea, 0, 0, 0, 0);
  if (hugeRightAreaSolution.success) {
    checkClose(out, 'Rechtwinkliges Extremdreieck aus c und F, c', hugeRightAreaSolution.c, hugeRightC, hugeRightC / 1000000);
    checkClose(out, 'Rechtwinkliges Extremdreieck aus c und F, Flaeche', hugeRightAreaSolution.area, hugeRightArea, hugeRightArea / 1000000);
  } else {
    out.push('FEHLER: Rechtwinkliges Extremdreieck aus c und F wurde abgelehnt: ' + hugeRightAreaSolution.message);
  }
  const hugeRightHeightC = hugeRightArea / (hugeRightC / 2);
  const hugeRightHeightSolution = solveTriangle(0, 0, hugeRightC, 0, 0, 0, true, 6, 0, 0, hugeRightHeightC, 0, 0, 0, 0, 0);
  if (hugeRightHeightSolution.success) {
    checkClose(out, 'Rechtwinkliges Extremdreieck aus c und h_c, c', hugeRightHeightSolution.c, hugeRightC, hugeRightC / 1000000);
    checkClose(out, 'Rechtwinkliges Extremdreieck aus c und h_c, Flaeche', hugeRightHeightSolution.area, hugeRightArea, hugeRightArea / 1000000);
  } else {
    out.push('FEHLER: Rechtwinkliges Extremdreieck aus c und h_c wurde abgelehnt: ' + hugeRightHeightSolution.message);
  }
  checkClose(out, 'Ungueltige Dreiecksungleichung liefert keine Flaeche', triangleArea(1, 1, 2), 0, 0);
  report(g, 'Rechtwinklige Extremdreiecke c=4e154 mit F=1e308 bzw. h_c', out);

  out = unit();
  const parsedRadiant = parseAngleText('π/2', 'Radiant');
  if (parsedRadiant.ok) {
    const radiantMainWindowStyleSolution = solveTriangle(3, 4, 0, 0, 0, parsedRadiant.value, false, 6, 0, 0, 0, 0, 0, 0, 0, 0);
    if (radiantMainWindowStyleSolution.success) checkClose(out, 'Radiant im Hauptfenster-Solver, c', radiantMainWindowStyleSolution.c, 5, 0.000001);
    else out.push('FEHLER: Radiant-Hauptfenster-Solver fehlgeschlagen: ' + radiantMainWindowStyleSolution.message);
  }
  const roundedRadiantMainWindowSolution = solveTriangle(3, 4, 5, 36.8699 * kPi / 180, 53.1301 * kPi / 180, 1.5708, false, 4, 0, 0, 0, 0, 0, 0, 0, 0);
  if (roundedRadiantMainWindowSolution.success) checkClose(out, 'Gerundeter Radiant im Hauptfenster, c', roundedRadiantMainWindowSolution.c, 5, 0.000001);
  else out.push('FEHLER: Gerundeter Radiant aus Hauptfenster wurde abgelehnt: ' + roundedRadiantMainWindowSolution.message);
  report(g, 'Radiant-Eingaben wie im Hauptfenster (π/2, gerundete Winkel)', out);

  const simple = (title, solution, checks, failText) => {
    const o = unit();
    if (solution.success) checks(o, solution);
    else o.push('FEHLER: ' + failText + ': ' + solution.message);
    report(g, title, o);
  };

  simple('Rechtwinklig 3-4', solveTriangle(3, 4, 0, 0, 0, 0, true, 4, 0, 0, 0, 0, 0, 0, 0, 0), (o, s) => {
    checkClose(o, '3-4-5 Dreieck, c', s.c, 5, 0.000001);
    checkClose(o, '3-4-5 Dreieck, Gamma', s.gamma, kPi / 2, 0.000001);
    checkClose(o, '3-4-5 Dreieck, Fläche', s.area, 6, 0.000001);
    checkClose(o, '3-4-5 Dreieck, Höhe zu a', s.heightA, 4, 0.000001);
    checkClose(o, '3-4-5 Dreieck, Höhe zu b', s.heightB, 3, 0.000001);
    checkClose(o, '3-4-5 Dreieck, Höhe zu c', s.heightC, 2.4, 0.000001);
  }, 'Rechtwinkliger Solver fehlgeschlagen');
  simple('SSS 3-4-5', solveTriangle(3, 4, 5, 0, 0, 0, false, 4, 0, 0, 0, 0, 0, 0, 0, 0), (o, s) => checkClose(o, 'SSS Dreieck, Gamma', s.gamma, kPi / 2, 0.000001), 'Allgemeiner SSS-Solver fehlgeschlagen');
  simple('HHH 4/3/2.4', solveTriangle(0, 0, 0, 0, 0, 0, false, 4, 4, 3, 2.4, 0, 0, 0, 0, 0), (o, s) => {
    checkClose(o, 'HHH Dreieck, a', s.a, 3, 0.000001);
    checkClose(o, 'HHH Dreieck, b', s.b, 4, 0.000001);
    checkClose(o, 'HHH Dreieck, c', s.c, 5, 0.000001);
  }, 'Höhen-Solver fehlgeschlagen');
  simple('Höhen + rechter Winkel', solveTriangle(0, 0, 0, 0, 0, kPi / 2, true, 4, 4, 3, 0, 0, 0, 0, 0, 0), (o, s) => {
    checkClose(o, 'Höhen + rechter Winkel, a', s.a, 3, 0.000001);
    checkClose(o, 'Höhen + rechter Winkel, b', s.b, 4, 0.000001);
    checkClose(o, 'Höhen + rechter Winkel, c', s.c, 5, 0.000001);
  }, 'Höhen/Winkel-Solver fehlgeschlagen');
  simple('Fläche + Winkel', solveTriangle(0, 0, 0, Math.asin(3 / 5), Math.asin(4 / 5), 0, false, 4, 0, 0, 0, 6, 0, 0, 0, 0), (o, s) => {
    checkClose(o, 'Fläche + Winkel, a', s.a, 3, 0.000001);
    checkClose(o, 'Fläche + Winkel, b', s.b, 4, 0.000001);
    checkClose(o, 'Fläche + Winkel, c', s.c, 5, 0.000001);
  }, 'Fläche/Winkel-Solver fehlgeschlagen');
  simple('Umfang + zwei Seiten', solveTriangle(3, 4, 0, 0, 0, 0, false, 4, 0, 0, 0, 0, 12, 0, 0, 0), (o, s) => checkClose(o, 'Umfang + zwei Seiten, c', s.c, 5, 0.000001), 'Umfang/Seiten-Solver fehlgeschlagen');
  simple('Rechtwinklig Fläche + a', solveTriangle(3, 0, 0, 0, 0, 0, true, 4, 0, 0, 0, 6, 0, 0, 0, 0), (o, s) => {
    checkClose(o, 'Rechtwinklig Fläche + a, b', s.b, 4, 0.000001);
    checkClose(o, 'Rechtwinklig Fläche + a, c', s.c, 5, 0.000001);
  }, 'Rechtwinkliger Fläche/Seite-Solver fehlgeschlagen');
  simple('Rechtwinklig Fläche + α', solveTriangle(0, 0, 0, Math.asin(3 / 5), 0, 0, true, 4, 0, 0, 0, 6, 0, 0, 0, 0), (o, s) => {
    checkClose(o, 'Rechtwinklig Fläche + α, a', s.a, 3, 0.000001);
    checkClose(o, 'Rechtwinklig Fläche + α, b', s.b, 4, 0.000001);
    checkClose(o, 'Rechtwinklig Fläche + α, c', s.c, 5, 0.000001);
  }, 'Rechtwinkliger Fläche/Winkel-Solver fehlgeschlagen');
  simple('Umkreis + Winkel', solveTriangle(0, 0, 0, Math.asin(3 / 5), Math.asin(4 / 5), 0, false, 4, 0, 0, 0, 0, 0, 0, 0, 2.5), (o, s) => {
    checkClose(o, 'Umkreis + Winkel, a', s.a, 3, 0.000001);
    checkClose(o, 'Umkreis + Winkel, b', s.b, 4, 0.000001);
    checkClose(o, 'Umkreis + Winkel, c', s.c, 5, 0.000001);
  }, 'Umkreis/Winkel-Solver fehlgeschlagen');
  simple('Inkreis + Winkel', solveTriangle(0, 0, 0, Math.asin(3 / 5), Math.asin(4 / 5), 0, false, 4, 0, 0, 0, 0, 0, 0, 1, 0), (o, s) => {
    checkClose(o, 'Inkreis + Winkel, a', s.a, 3, 0.000001);
    checkClose(o, 'Inkreis + Winkel, b', s.b, 4, 0.000001);
    checkClose(o, 'Inkreis + Winkel, c', s.c, 5, 0.000001);
  }, 'Inkreis/Winkel-Solver fehlgeschlagen');

  out = unit();
  const impossibleCircleSolution = solveTriangle(23, 12, 0, 0, 0, 0, false, 4, 0, 0, 0, 0, 0, 0, 43, 34);
  if (impossibleCircleSolution.success) out.push('FEHLER: Unmögliche Kombination r/R wurde akzeptiert.');
  else if (!textContains(impossibleCircleSolution.message, 'R ≥ 2r')) out.push('FEHLER: Unmögliche Kombination r/R liefert keine klare Euler-Meldung.');
  report(g, 'Unmöglich r/R (R < 2r) mit Euler-Meldung', out);

  simple('R = 2r gleichseitig', solveTriangle(0, 0, 0, 0, 0, 0, false, 4, 0, 0, 0, 0, 0, 0, 1, 2), (o, s) => {
    checkClose(o, 'R = 2r gleichseitig, a', s.a, 2 * Math.sqrt(3), 0.000001);
    checkClose(o, 'R = 2r gleichseitig, Alpha', s.alpha, kPi / 3, 0.000001);
  }, 'Gleichseitiger Kreis-Solver fehlgeschlagen');

  out = unit();
  const ambiguousCircleSolution = solveTriangle(0, 0, 0, 0, 0, 0, false, 4, 0, 0, 0, 0, 0, 0, 1, 3);
  if (ambiguousCircleSolution.success) out.push('FEHLER: Mehrdeutige Kombination r/R wurde eindeutig akzeptiert.');
  else if (!textContains(ambiguousCircleSolution.message, 'nicht eindeutig')) out.push('FEHLER: Mehrdeutige Kombination r/R liefert keinen Eindeutigkeits-Hinweis.');
  report(g, 'Mehrdeutig r/R (R > 2r)', out);

  simple('Fläche + r + zwei Seiten', solveTriangle(3, 4, 0, 0, 0, 0, false, 4, 0, 0, 0, 6, 0, 0, 1, 0), (o, s) => checkClose(o, 'Fläche + r + zwei Seiten, c', s.c, 5, 0.000001), 'Verketteter Fläche/r/Seiten-Solver fehlgeschlagen');
  simple('Fläche + Umfang + Seite', solveTriangle(3, 0, 0, 0, 0, 0, false, 4, 0, 0, 0, 6, 12, 0, 0, 0), (o, s) => {
    checkClose(o, 'Fläche + Umfang + Seite, b+c', s.b + s.c, 9, 0.000001);
    checkClose(o, 'Fläche + Umfang + Seite, b*c', s.b * s.c, 20, 0.000001);
  }, 'Fläche/Umfang/Seite-Solver fehlgeschlagen');
  simple('Fläche + r + Seite', solveTriangle(3, 0, 0, 0, 0, 0, false, 4, 0, 0, 0, 6, 0, 0, 1, 0), (o, s) => {
    checkClose(o, 'Fläche + r + Seite, b+c', s.b + s.c, 9, 0.000001);
    checkClose(o, 'Fläche + r + Seite, b*c', s.b * s.c, 20, 0.000001);
  }, 'Verketteter Fläche/r/Seite-Solver fehlgeschlagen');
  simple('Fläche + R + zwei Seiten', solveTriangle(3, 4, 0, 0, 0, 0, false, 4, 0, 0, 0, 6, 0, 0, 0, 2.5), (o, s) => checkClose(o, 'Fläche + R + zwei Seiten, c', s.c, 5, 0.000001), 'Fläche/R/Seiten-Solver fehlgeschlagen');
  simple('R + zwei Seiten', solveTriangle(3, 4, 0, 0, 0, 0, false, 4, 0, 0, 0, 0, 0, 0, 0, 2.5), (o, s) => checkClose(o, 'R + zwei Seiten, c', s.c, 5, 0.000001), 'R/Seiten-Solver fehlgeschlagen');

  simple('Rechtwinklig r + R (zweite Beschriftung)', solveTriangle(0, 0, 0, 0, 0, 0, true, 4, 0, 0, 0, 0, 0, 0, 1, 2.5), (o, s) => {
    checkClose(o, 'Rechtwinklig r + R, c', s.c, 5, 0.000001);
    checkClose(o, 'Rechtwinklig r + R, a+b', s.a + s.b, 7, 0.000001);
    if (s.alternativeSolution === null) {
      o.push('FEHLER: Rechtwinklig r + R meldet die vertauschbare Kathetenbeschriftung nicht als zweite Loesung.');
    } else {
      checkClose(o, 'Rechtwinklig r + R, zweite Beschriftung a', s.alternativeSolution.a, s.b, 0.000001);
      checkClose(o, 'Rechtwinklig r + R, zweite Beschriftung b', s.alternativeSolution.b, s.a, 0.000001);
      if (s.alternativeSolution.alternativeSolution !== s) o.push('FEHLER: Rückreferenz der zweiten rechtwinkligen Loesung ist nicht erreichbar.');
    }
  }, 'Rechtwinkliger r/R-Solver fehlgeschlagen');
  simple('Rechtwinklig Fläche + c', solveTriangle(0, 0, 5, 0, 0, 0, true, 4, 0, 0, 0, 6, 0, 0, 0, 0), (o, s) => {
    checkClose(o, 'Rechtwinklig Fläche + c, a+b', s.a + s.b, 7, 0.000001);
    checkClose(o, 'Rechtwinklig Fläche + c, Fläche', s.area, 6, 0.000001);
  }, 'Rechtwinkliger Fläche/Hypotenuse-Solver fehlgeschlagen');

  const rightAlpha = Math.asin(3.0 / 5.0);
  const rightBeta = Math.asin(4.0 / 5.0);
  const exact345 = (label) => (o, s) => {
    checkClose(o, label + ', a', s.a, 3, 0.000001);
    checkClose(o, label + ', b', s.b, 4, 0.000001);
    checkClose(o, label + ', c', s.c, 5, 0.000001);
  };
  simple('Regression right + α + β + r + R', solveTriangle(0, 0, 0, rightAlpha, rightBeta, 0, true, 4, 0, 0, 0, 0, 0, 0, 1, 2.5), exact345('Regression right + α + β + r + R'), 'Regression right + α + β + r + R fehlgeschlagen');
  simple('Regression right + c + α + γ + r', solveTriangle(0, 0, 5, rightAlpha, 0, kPi / 2, true, 4, 0, 0, 0, 0, 0, 0, 1, 0), exact345('Regression right + c + α + γ + r'), 'Regression right + c + α + γ + r fehlgeschlagen');
  simple('Regression right + c + α + β + F + r + R', solveTriangle(0, 0, 5, rightAlpha, rightBeta, 0, true, 4, 0, 0, 0, 6, 0, 0, 1, 2.5), exact345('Regression right + c + α + β + F + r + R'), 'Regression right + c + α + β + F + r + R fehlgeschlagen');

  const fuzz50Alpha = 14.357464171293 * kPi / 180;
  const fuzz50Beta = 75.642535828707 * kPi / 180;
  const fuzz50Inradius = 9.565161433594;
  const fuzz50Circumradius = 44.132313980522;
  simple('Fuzz-Regression #50', solveTriangle(0, 0, 0, fuzz50Alpha, fuzz50Beta, 0, true, 12, 0, 0, 0, 0, 0, 0, fuzz50Inradius, fuzz50Circumradius), (o, s) => {
    checkClose(o, 'Fuzz-Regression #50, alpha', s.alpha, fuzz50Alpha, 0.00001);
    checkClose(o, 'Fuzz-Regression #50, beta', s.beta, fuzz50Beta, 0.00001);
    checkClose(o, 'Fuzz-Regression #50, r', s.inradius, fuzz50Inradius, relativeTolerance(fuzz50Inradius));
    checkClose(o, 'Fuzz-Regression #50, R', s.circumradius, fuzz50Circumradius, relativeTolerance(fuzz50Circumradius));
  }, 'Fuzz-Regression #50 wurde abgelehnt');
  const fuzz150C = 126.651255072469;
  const fuzz150Alpha = 22.69732927382 * kPi / 180;
  const fuzz150Inradius = 19.530834086916;
  simple('Fuzz-Regression #150', solveTriangle(0, 0, fuzz150C, fuzz150Alpha, 0, kPi / 2, true, 12, 0, 0, 0, 0, 0, 0, fuzz150Inradius, 0), (o, s) => {
    checkClose(o, 'Fuzz-Regression #150, c', s.c, fuzz150C, relativeTolerance(fuzz150C));
    checkClose(o, 'Fuzz-Regression #150, alpha', s.alpha, fuzz150Alpha, 0.00001);
    checkClose(o, 'Fuzz-Regression #150, gamma', s.gamma, kPi / 2, 0.00001);
    checkClose(o, 'Fuzz-Regression #150, r', s.inradius, fuzz150Inradius, relativeTolerance(fuzz150Inradius));
  }, 'Fuzz-Regression #150 wurde abgelehnt');
  const fuzz220C = 217.201051820918;
  const fuzz220Alpha = 32.164436597087 * kPi / 180;
  const fuzz220Beta = 57.835563402913 * kPi / 180;
  const fuzz220Area = 10629.94534104336;
  const fuzz220Inradius = 41.145991808891;
  const fuzz220Circumradius = 108.600525910459;
  simple('Fuzz-Regression #220', solveTriangle(0, 0, fuzz220C, fuzz220Alpha, fuzz220Beta, 0, true, 12, 0, 0, 0, fuzz220Area, 0, 0, fuzz220Inradius, fuzz220Circumradius), (o, s) => {
    checkClose(o, 'Fuzz-Regression #220, c', s.c, fuzz220C, relativeTolerance(fuzz220C));
    checkClose(o, 'Fuzz-Regression #220, alpha', s.alpha, fuzz220Alpha, 0.00001);
    checkClose(o, 'Fuzz-Regression #220, beta', s.beta, fuzz220Beta, 0.00001);
    checkClose(o, 'Fuzz-Regression #220, F', s.area, fuzz220Area, relativeTolerance(fuzz220Area));
    checkClose(o, 'Fuzz-Regression #220, r', s.inradius, fuzz220Inradius, relativeTolerance(fuzz220Inradius));
    checkClose(o, 'Fuzz-Regression #220, R', s.circumradius, fuzz220Circumradius, relativeTolerance(fuzz220Circumradius));
  }, 'Fuzz-Regression #220 wurde abgelehnt');

  out = unit();
  if (solveTriangle(4, 0, 5, rightAlpha, 0, 0, true, 4, 0, 0, 0, 0, 0, 0, 0, 0).success) out.push('FEHLER: Rechtwinkliger Konflikt zwischen expliziter Seite a und α wurde durch Umbenennen verdeckt.');
  if (solveTriangle(0, 0, 5, rightAlpha, 0, 0, true, 4, 0, 0, 0, 0, 0, 0, 0.8, 0).success) out.push('FEHLER: Rechtwinkliger Konflikt zwischen c/α und Inkreisradius r wurde akzeptiert.');
  if (solveTriangle(3, 4, 5, 0, 0, kPi / 3, true, 4, 0, 0, 0, 0, 0, 0, 0, 0).success) out.push('FEHLER: Rechtwinkliger Modus hat ein explizites Gamma ungleich 90° akzeptiert.');
  report(g, 'Rechtwinklige Konflikte (a/α, c/α/r, γ ≠ 90°) abgelehnt', out);

  simple('Rechtwinkliger Wurzel-Trace (a = S − √, b = S + √)', solveTriangle(0, 0, 0, rightAlpha, rightBeta, 0, true, 4, 0, 0, 0, 6, 12, 0, 0, 0), (o, s) => {
    let hasAMinusRoot = false;
    let hasBPlusRoot = false;
    for (const traceStep of s.traceSteps) {
      if (textContains(traceStep.symbolicFormula, 'a=\\frac{S-\\sqrt')) hasAMinusRoot = true;
      if (textContains(traceStep.symbolicFormula, 'b=\\frac{S+\\sqrt')) hasBPlusRoot = true;
    }
    if (!hasAMinusRoot || !hasBPlusRoot) o.push('FEHLER: Rechtwinkliger Wurzel-Trace ordnet a/b trotz bekanntem α nicht korrekt zu.');
  }, 'Rechtwinkliger Wurzel-Trace-Test fehlgeschlagen');
  simple('Rechtwinklig Umfang + α', solveTriangle(0, 0, 0, Math.asin(3 / 5), 0, 0, true, 4, 0, 0, 0, 0, 12, 0, 0, 0), exact345('Rechtwinklig Umfang + α'), 'Rechtwinkliger Umfang/Winkel-Solver fehlgeschlagen');

  simple('Fläche + zwei Seiten mit zweiter Lösung', solveTriangle(5, 5, 0, 0, 0, 0, false, 4, 0, 0, 0, 12, 0, 0, 0, 0), (o, s) => {
    if (s.alternativeSolution === null) o.push('FEHLER: Fläche + zwei Seiten hat keine zweite Lösung geliefert.');
    else if (Math.abs(s.c - s.alternativeSolution.c) < 0.000001) o.push('FEHLER: Fläche + zwei Seiten zweite Lösung unterscheidet sich nicht.');
  }, 'Mehrdeutiger Fläche/Seiten-Solver fehlgeschlagen');

  out = unit();
  if (solveTriangle(3, 4, 5, 0, 0, 0, false, 4, 0, 0, 0, 7, 0, 0, 0, 0).success) out.push('FEHLER: Widersprüchliche Fläche wurde akzeptiert.');
  report(g, 'Widersprüchliche Fläche 3-4-5 mit F = 7 abgelehnt', out);

  out = unit();
  const ssaSolution = solveTriangle(7, 10, 0, 40 * kPi / 180, 0, 0, false, 4, 0, 0, 0, 0, 0, 0, 0, 0);
  if (ssaSolution.success) {
    if (xTrim(ssaSolution.ambiguousMessage) === '') out.push('FEHLER: SSA-Test hat keine zweite mögliche Lösung gemeldet.');
    if (ssaSolution.alternativeSolution === null) {
      out.push('FEHLER: SSA-Test hat keine auswählbare zweite Lösung geliefert.');
    } else {
      checkClose(out, 'SSA zweite Lösung, a', ssaSolution.alternativeSolution.a, 7, 0.000001);
      checkClose(out, 'SSA zweite Lösung, b', ssaSolution.alternativeSolution.b, 10, 0.000001);
      if (ssaSolution.alternativeSolution.alternativeSolution === null) out.push('FEHLER: SSA zweite Lösung verweist nicht zurück.');
      else checkClose(out, 'SSA zweite Lösung verweist zurück', ssaSolution.alternativeSolution.alternativeSolution.a, ssaSolution.a, 0.000001);
    }
  } else {
    out.push('FEHLER: SSA-Solver fehlgeschlagen: ' + ssaSolution.message);
  }
  report(g, 'SSA 7/10/40° mit zweiter Lösung und Rückverweis', out);

  out = unit();
  if (ssaSolution.success && ssaSolution.alternativeSolution !== null) {
    const ssaAlternative = ssaSolution.alternativeSolution;
    const filteredSsaSolution = solveTriangle(7, 10, 0, 40 * kPi / 180, 0, 0, false, 12, 0, 0, 0, 0, 0, 0, ssaAlternative.inradius, 0);
    if (filteredSsaSolution.success) {
      if (filteredSsaSolution.solutionIndex !== 1) out.push('FEHLER: Einzige gueltige SSA-Loesung wurde nicht als Loesung 1 normalisiert.');
      if (filteredSsaSolution.alternativeSolution !== null) out.push('FEHLER: Einzige gueltige SSA-Loesung enthaelt noch eine ungueltige Alternative.');
      if (xTrim(filteredSsaSolution.ambiguousMessage) !== '') out.push('FEHLER: Einzige gueltige SSA-Loesung wird weiterhin als mehrdeutig gemeldet.');
      checkClose(out, 'Gefilterte SSA-Loesung, c', filteredSsaSolution.c, ssaAlternative.c, 0.000001);
      checkClose(out, 'Gefilterte SSA-Loesung, beta', filteredSsaSolution.beta, ssaAlternative.beta, 0.000001);
      checkClose(out, 'Gefilterte SSA-Loesung, r', filteredSsaSolution.inradius, ssaAlternative.inradius, relativeTolerance(ssaAlternative.inradius));
    } else {
      out.push('FEHLER: Einzige gueltige SSA-Alternative wurde abgelehnt: ' + filteredSsaSolution.message);
    }
  } else {
    out.push('FEHLER: SSA-Grundfall fehlt.');
  }
  report(g, 'SSA mit r der zweiten Lösung wird als einzige Lösung 1 normalisiert', out);

  simple('Gerundeter SSA-Grenzfall 10/20/30.00001°', solveTriangle(10, 20, 0, 30.00001 * kPi / 180, 0, 0, false, 4, 0, 0, 0, 0, 0, 0, 0, 0), (o, s) => checkClose(o, 'Gerundeter SSA-Grenzfall, Beta', s.beta, kPi / 2, 0.000001), 'Gerundeter SSA-Grenzfall wurde abgelehnt');

  return g;
}

// ---------------------------------------------------------------------------------------------
// TrigoSelfTest.RunCombinationMatrix
// ---------------------------------------------------------------------------------------------

function runCombinationMatrix() {
  const g = group('Kern: Selbsttest Desktop – Kombi-Matrix');
  const alpha345 = Math.asin(3 / 5);
  const beta345 = Math.asin(4 / 5);
  const gamma345 = kPi / 2;

  check345Case(g, 'SSS: a+b+c', 3, 4, 5, 0, 0, 0, false, 0, 0, 0, 0, 0, 0, 0, 0, true);
  check345Case(g, 'SAS: a+b+γ', 3, 4, 0, 0, 0, gamma345, false, 0, 0, 0, 0, 0, 0, 0, 0, true);
  check345Case(g, 'SAS: a+c+β', 3, 0, 5, 0, beta345, 0, false, 0, 0, 0, 0, 0, 0, 0, 0, true);
  check345Case(g, 'SAS: b+c+α', 0, 4, 5, alpha345, 0, 0, false, 0, 0, 0, 0, 0, 0, 0, 0, true);
  check345Case(g, 'AAS: a+α+β', 3, 0, 0, alpha345, beta345, 0, false, 0, 0, 0, 0, 0, 0, 0, 0, true);
  check345Case(g, 'AAS: b+β+γ', 0, 4, 0, 0, beta345, gamma345, false, 0, 0, 0, 0, 0, 0, 0, 0, true);
  check345Case(g, 'AAS: c+α+γ', 0, 0, 5, alpha345, 0, gamma345, false, 0, 0, 0, 0, 0, 0, 0, 0, true);
  check345Case(g, 'SSA eindeutig: a+c+α', 3, 0, 5, alpha345, 0, 0, false, 0, 0, 0, 0, 0, 0, 0, 0, true);

  check345Case(g, 'Winkel + Fläche', 0, 0, 0, alpha345, beta345, 0, false, 0, 0, 0, 6, 0, 0, 0, 0, true);
  check345Case(g, 'Winkel + Umfang', 0, 0, 0, alpha345, beta345, 0, false, 0, 0, 0, 0, 12, 0, 0, 0, true);
  check345Case(g, 'Winkel + Halbumfang', 0, 0, 0, alpha345, beta345, 0, false, 0, 0, 0, 0, 0, 6, 0, 0, true);
  check345Case(g, 'Winkel + Inkreisradius', 0, 0, 0, alpha345, beta345, 0, false, 0, 0, 0, 0, 0, 0, 1, 0, true);
  check345Case(g, 'Winkel + Umkreisradius', 0, 0, 0, alpha345, beta345, 0, false, 0, 0, 0, 0, 0, 0, 0, 2.5, true);
  check345Case(g, 'Numerisch: Fläche + Umfang + γ', 0, 0, 0, 0, 0, gamma345, false, 0, 0, 0, 6, 12, 0, 0, 0, false);
  check345Case(g, 'Numerisch: r + R + a', 3, 0, 0, 0, 0, 0, false, 0, 0, 0, 0, 0, 0, 1, 2.5, false);

  check345Case(g, 'Drei Höhen', 0, 0, 0, 0, 0, 0, false, 4, 3, 2.4, 0, 0, 0, 0, 0, true);
  check345Case(g, 'Fläche + drei Höhen', 0, 0, 0, 0, 0, 0, false, 4, 3, 2.4, 6, 0, 0, 0, 0, true);
  check345Case(g, 'Fläche + a + h_b', 3, 0, 0, 0, 0, 0, false, 0, 3, 0, 6, 0, 0, 0, 0, true);
  check345Case(g, 'Höhenkette: a+h_a+h_b+h_c+U', 3, 0, 0, 0, 0, 0, false, 4, 3, 2.4, 0, 12, 0, 0, 0, true);
  check345Case(g, 'Höhenkette: a+β+h_a+h_b+h_c+U', 3, 0, 0, 0, beta345, 0, false, 4, 3, 2.4, 0, 12, 0, 0, 0, true);
  check345Case(g, 'Höhenkette: b+h_b+h_c+F+s', 0, 4, 0, 0, 0, 0, false, 0, 3, 2.4, 6, 0, 6, 0, 0, true);
  check345Case(g, 'Höhenkette: b+α+h_b+h_c+F+s', 0, 4, 0, alpha345, 0, 0, false, 0, 3, 2.4, 6, 0, 6, 0, 0, true);
  check345Case(g, 'h_a + β + γ', 0, 0, 0, 0, beta345, gamma345, false, 4, 0, 0, 0, 0, 0, 0, 0, true);

  check345Case(g, 'Umfang + a+b', 3, 4, 0, 0, 0, 0, false, 0, 0, 0, 0, 12, 0, 0, 0, true);
  check345Case(g, 'Halbumfang + a+b', 3, 4, 0, 0, 0, 0, false, 0, 0, 0, 0, 0, 6, 0, 0, true);
  check345Case(g, 'Fläche + a+b', 3, 4, 0, 0, 0, 0, false, 0, 0, 0, 6, 0, 0, 0, 0, true);
  check345Case(g, 'Fläche + a+α', 3, 0, 0, alpha345, 0, 0, false, 0, 0, 0, 6, 0, 0, 0, 0, false);
  check345Case(g, 'Umfang + a+α', 3, 0, 0, alpha345, 0, 0, false, 0, 0, 0, 0, 12, 0, 0, 0, false);
  check345Case(g, 'Fläche + Umfang + a', 3, 0, 0, 0, 0, 0, false, 0, 0, 0, 6, 12, 0, 0, 0, false);
  check345Case(g, 'Fläche + Inkreisradius + a', 3, 0, 0, 0, 0, 0, false, 0, 0, 0, 6, 0, 0, 1, 0, false);
  check345Case(g, 'r + s + a', 3, 0, 0, 0, 0, 0, false, 0, 0, 0, 0, 0, 6, 1, 0, false);
  check345Case(g, 'r + U + a', 3, 0, 0, 0, 0, 0, false, 0, 0, 0, 0, 12, 0, 1, 0, false);
  check345Case(g, 'Fläche + R + a', 3, 0, 0, 0, 0, 0, false, 0, 0, 0, 6, 0, 0, 0, 2.5, false);
  check345Case(g, 'Fläche + R + a+b', 3, 4, 0, 0, 0, 0, false, 0, 0, 0, 6, 0, 0, 0, 2.5, true);
  check345Case(g, 'R + a+b', 3, 4, 0, 0, 0, 0, false, 0, 0, 0, 0, 0, 0, 0, 2.5, true);
  checkGenericSuccessCase(g, 'SSS: sehr flach aber gültig', 999, 1000, 1.5, 0, 0, 0, false, 0, 0, 0, 0, 0, 0, 0, 0);
  checkGenericSuccessCase(g, 'Winkel + R: gleichseitig', 0, 0, 0, kPi / 3, kPi / 3, 0, false, 0, 0, 0, 0, 0, 0, 0, 2);

  check345Case(g, 'Rechtwinklig: a+b', 3, 4, 0, 0, 0, 0, true, 0, 0, 0, 0, 0, 0, 0, 0, true);
  check345Case(g, 'Rechtwinklig: a+c', 3, 0, 5, 0, 0, 0, true, 0, 0, 0, 0, 0, 0, 0, 0, true);
  check345Case(g, 'Rechtwinklig: b+c', 0, 4, 5, 0, 0, 0, true, 0, 0, 0, 0, 0, 0, 0, 0, true);
  check345Case(g, 'Rechtwinklig: Fläche + a', 3, 0, 0, 0, 0, 0, true, 0, 0, 0, 6, 0, 0, 0, 0, true);
  check345Case(g, 'Rechtwinklig: Fläche + c', 0, 0, 5, 0, 0, 0, true, 0, 0, 0, 6, 0, 0, 0, 0, false);
  check345Case(g, 'Rechtwinklig: Umfang + a', 3, 0, 0, 0, 0, 0, true, 0, 0, 0, 0, 12, 0, 0, 0, true);
  check345Case(g, 'Rechtwinklig: Umfang + c', 0, 0, 5, 0, 0, 0, true, 0, 0, 0, 0, 12, 0, 0, 0, false);
  check345Case(g, 'Rechtwinklig: Fläche + Umfang', 0, 0, 0, 0, 0, 0, true, 0, 0, 0, 6, 12, 0, 0, 0, false);
  check345Case(g, 'Rechtwinklig: Fläche + r', 0, 0, 0, 0, 0, 0, true, 0, 0, 0, 6, 0, 0, 1, 0, false);
  check345Case(g, 'Rechtwinklig: Umfang + r', 0, 0, 0, 0, 0, 0, true, 0, 0, 0, 0, 12, 0, 1, 0, false);
  check345Case(g, 'Rechtwinklig: r + R', 0, 0, 0, 0, 0, 0, true, 0, 0, 0, 0, 0, 0, 1, 2.5, false);
  check345Case(g, 'Rechtwinklig: r + a', 3, 0, 0, 0, 0, 0, true, 0, 0, 0, 0, 0, 0, 1, 0, true);
  check345Case(g, 'Rechtwinklig: h_c + c', 0, 0, 5, 0, 0, 0, true, 0, 0, 2.4, 0, 0, 0, 0, 0, false);
  check345Case(g, 'Rechtwinklig: Fläche + α', 0, 0, 0, alpha345, 0, 0, true, 0, 0, 0, 6, 0, 0, 0, 0, true);
  check345Case(g, 'Rechtwinklig: Umfang + α', 0, 0, 0, alpha345, 0, 0, true, 0, 0, 0, 0, 12, 0, 0, 0, true);
  check345Case(g, 'Rechtwinklig: r + α', 0, 0, 0, alpha345, 0, 0, true, 0, 0, 0, 0, 0, 0, 1, 0, true);

  checkExpectedFailureCase(g, 'Nicht eindeutig: nur Fläche', 0, 0, 0, 0, 0, 0, false, 0, 0, 0, 6, 0, 0, 0, 0, '');
  checkExpectedFailureCase(g, 'Nicht eindeutig: nur Inkreisradius', 0, 0, 0, 0, 0, 0, false, 0, 0, 0, 0, 0, 0, 1, 0, '');
  checkExpectedFailureCase(g, 'Nicht eindeutig: F + U + r abhaengig', 0, 0, 0, 0, 0, 0, false, 0, 0, 0, 6, 12, 0, 1, 0, 'nicht eindeutig');
  checkExpectedFailureCase(g, 'Nicht eindeutig: a + h_a + F abhaengig', 3, 0, 0, 0, 0, 0, false, 4, 0, 0, 6, 0, 0, 0, 0, 'nicht eindeutig');
  checkExpectedFailureCase(g, 'Nicht eindeutig: a + R + Alpha abhaengig', 3, 0, 0, alpha345, 0, 0, false, 0, 0, 0, 0, 0, 0, 0, 2.5, 'nicht eindeutig');
  checkExpectedFailureCase(g, 'Nicht eindeutig: r und R mit R > 2r', 0, 0, 0, 0, 0, 0, false, 0, 0, 0, 0, 0, 0, 1, 3, 'nicht eindeutig');
  checkExpectedFailureCase(g, 'Unmöglich: R < 2r', 0, 0, 0, 0, 0, 0, false, 0, 0, 0, 0, 0, 0, 2, 3, 'R ≥ 2r');
  checkExpectedFailureCase(g, 'Unmöglich: Winkelsumme', 0, 0, 0, 100 * kPi / 180, 100 * kPi / 180, 0, false, 0, 0, 0, 0, 0, 0, 0, 0, 'Winkel');
  checkExpectedFailureCase(g, 'Unmöglich: Dreiecksungleichung', 1, 2, 10, 0, 0, 0, false, 0, 0, 0, 0, 0, 0, 0, 0, 'Dreiecksungleichung');
  checkExpectedFailureCase(g, 'Unmöglich: Seite > 2R', 6, 0, 0, 0, 0, 0, false, 0, 0, 0, 0, 0, 0, 0, 2.5, 'höchstens 2R');
  checkExpectedFailureCase(g, 'Unmöglich: Umfang und Halbumfang', 0, 0, 0, 0, 0, 0, false, 0, 0, 0, 0, 12, 7, 0, 0, 'U = 2s');
  checkExpectedFailureCase(g, 'Unmöglich: Fläche > Umfang', 0, 0, 0, 0, 0, 0, false, 0, 0, 0, 5, 6, 0, 0, 0, 'Fläche');
  checkExpectedFailureCase(g, 'Unmöglich: Fläche > Umkreis', 0, 0, 0, 0, 0, 0, false, 0, 0, 0, 2, 0, 0, 0, 1, 'Umkreisradius');
  return g;
}

// ---------------------------------------------------------------------------------------------
// TrigoSelfTest.RunStructuredTraceMatrix
// ---------------------------------------------------------------------------------------------

function runStructuredTraceMatrix() {
  const g = group('Kern: Selbsttest Desktop – Struktur-Trace-Matrix');
  const alpha345 = Math.asin(3 / 5);
  const beta345 = Math.asin(4 / 5);
  const gamma345 = kPi / 2;
  let out;

  out = unit();
  checkTraceContains(out, 'Pythagoras', solveTriangle(3, 4, 0, 0, 0, 0, true, 4, 0, 0, 0, 0, 0, 0, 0, 0), 'Hypotenuse c mit Pythagoras');
  report(g, 'Pythagoras: Hypotenuse c mit Pythagoras', out);

  out = unit();
  const rightTrigSideSolution = solveTriangle(3, 0, 0, alpha345, 0, 0, true, 4, 0, 0, 0, 0, 0, 0, 0, 0);
  checkTraceContains(out, 'Rechtwinklig a+Alpha: c', rightTrigSideSolution, 'Hypotenuse c aus Kathete a und Alpha');
  checkTraceContains(out, 'Rechtwinklig a+Alpha: b', rightTrigSideSolution, 'Kathete b aus Kathete a und Alpha');
  report(g, 'Rechtwinklig a + α', out);

  out = unit();
  const circumSideAngleSolution = solveTriangle(0, 0, 5, alpha345, 0, 0, false, 4, 0, 0, 0, 0, 0, 0, 0, 2.5);
  checkTraceContains(out, 'R + α + c', circumSideAngleSolution, 'Seite a aus Umkreisradius R und α');
  checkTraceContains(out, 'R + α + c, Winkelsumme', circumSideAngleSolution, 'β über Winkelsumme');
  if (circumSideAngleSolution.success) check345Solution(out, 'R + α + c', circumSideAngleSolution, true);
  report(g, 'R + α + c', out);

  out = unit();
  const areaHeightChainSolution = solveTriangle(3, 0, 0, 0, 0, 0, false, 4, 0, 3, 0, 6, 0, 0, 0, 0);
  checkTraceContains(out, 'F + a + h_b', areaHeightChainSolution, 'Seite b aus Fläche F und Höhe zu b');
  checkTraceNotContains(out, 'F + a + h_b bleibt direkt', areaHeightChainSolution, 'Allgemeines Gleichungssystem');
  if (areaHeightChainSolution.success) check345Solution(out, 'F + a + h_b', areaHeightChainSolution, true);
  report(g, 'F + a + h_b', out);

  out = unit();
  const areaFromSideHeightChainSolution = solveTriangle(3, 0, 0, 0, 0, 0, false, 4, 4, 3, 2.4, 0, 12, 0, 0, 0);
  checkTraceContains(out, 'a + h_a + h_b + h_c + U: Fläche', areaFromSideHeightChainSolution, 'Fläche F aus Seite a und Höhe zu a');
  checkTraceContains(out, 'a + h_a + h_b + h_c + U: Seite b', areaFromSideHeightChainSolution, 'Seite b aus Fläche F und Höhe zu b');
  checkTraceNotContains(out, 'a + h_a + h_b + h_c + U bleibt direkt', areaFromSideHeightChainSolution, 'Numerischer Lösungsweg');
  if (areaFromSideHeightChainSolution.success) check345Solution(out, 'a + h_a + h_b + h_c + U', areaFromSideHeightChainSolution, true);
  report(g, 'a + h_a + h_b + h_c + U', out);

  out = unit();
  const areaFromSideHeightAngleChainSolution = solveTriangle(3, 0, 0, 0, beta345, 0, false, 4, 4, 3, 2.4, 0, 12, 0, 0, 0);
  checkTraceContains(out, 'a + beta + h_a + h_b + h_c + U: Fläche', areaFromSideHeightAngleChainSolution, 'Fläche F aus Seite a und Höhe zu a');
  checkTraceContains(out, 'a + beta + h_a + h_b + h_c + U: Seite c', areaFromSideHeightAngleChainSolution, 'Seite c aus Fläche F und Höhe zu c');
  checkTraceNotContains(out, 'a + beta + h_a + h_b + h_c + U bleibt direkt', areaFromSideHeightAngleChainSolution, 'Numerischer Lösungsweg');
  if (areaFromSideHeightAngleChainSolution.success) check345Solution(out, 'a + beta + h_a + h_b + h_c + U', areaFromSideHeightAngleChainSolution, true);
  report(g, 'a + β + h_a + h_b + h_c + U', out);

  out = unit();
  const semiperimeterHeightChainSolution = solveTriangle(0, 4, 0, 0, 0, 0, false, 4, 0, 3, 2.4, 6, 0, 6, 0, 0);
  checkTraceContains(out, 'b + h_b + h_c + F + s: Seite c', semiperimeterHeightChainSolution, 'Seite c aus Fläche F und Höhe zu c');
  checkTraceContains(out, 'b + h_b + h_c + F + s: Seite a', semiperimeterHeightChainSolution, 'Seite a aus Umfang U und den Seiten b, c');
  checkTraceNotContains(out, 'b + h_b + h_c + F + s bleibt direkt', semiperimeterHeightChainSolution, 'Numerischer Lösungsweg');
  if (semiperimeterHeightChainSolution.success) check345Solution(out, 'b + h_b + h_c + F + s', semiperimeterHeightChainSolution, true);
  report(g, 'b + h_b + h_c + F + s', out);

  out = unit();
  const semiperimeterHeightAngleChainSolution = solveTriangle(0, 4, 0, alpha345, 0, 0, false, 4, 0, 3, 2.4, 6, 0, 6, 0, 0);
  checkTraceContains(out, 'b + alpha + h_b + h_c + F + s: Seite c', semiperimeterHeightAngleChainSolution, 'Seite c aus Fläche F und Höhe zu c');
  checkTraceContains(out, 'b + alpha + h_b + h_c + F + s: Seite a', semiperimeterHeightAngleChainSolution, 'Seite a aus Umfang U und den Seiten b, c');
  checkTraceNotContains(out, 'b + alpha + h_b + h_c + F + s bleibt direkt', semiperimeterHeightAngleChainSolution, 'Numerischer Lösungsweg');
  if (semiperimeterHeightAngleChainSolution.success) check345Solution(out, 'b + alpha + h_b + h_c + F + s', semiperimeterHeightAngleChainSolution, true);
  report(g, 'b + α + h_b + h_c + F + s', out);

  out = unit();
  const shortestSssSolution = solveTriangle(3, 4, 5, 0, 0, 0, false, 4, 0, 0, 0, 6, 12, 0, 0, 0);
  checkTraceContains(out, 'SSS mit Zusatzwerten kurz', shortestSssSolution, 'Winkel Alpha mit Kosinussatz');
  checkTraceNotContains(out, 'SSS mit Zusatzwerten ohne Umfangs-Zusatz', shortestSssSolution, 'Umfang U aus den drei Seiten');
  checkTraceNotContains(out, 'SSS mit Zusatzwerten ohne Heron-Zusatz', shortestSssSolution, 'Fläche F mit Heron');
  report(g, 'SSS mit F und U bleibt kurz', out);

  out = unit();
  const semiperimeterInradiusSideSolution = solveTriangle(3, 0, 0, 0, 0, 0, false, 4, 0, 0, 0, 0, 0, 6, 1, 0);
  checkTraceContains(out, 'r + s + a', semiperimeterInradiusSideSolution, 'Fläche F aus Inkreisradius r und Halbumfang s');
  if (semiperimeterInradiusSideSolution.success) check345Solution(out, 'r + s + a', semiperimeterInradiusSideSolution, false);
  report(g, 'r + s + a', out);

  out = unit();
  const ssaSolution = solveTriangle(10, 12, 0, 30 * kPi / 180, 0, 0, false, 4, 0, 0, 0, 0, 0, 0, 0, 0);
  checkTraceContains(out, 'SSA zweite Lösung', ssaSolution, 'SSA: β über Sinussatz');
  if (ssaSolution.success && ssaSolution.alternativeSolution === null) out.push('FEHLER: Struktur-SSA hat keine zweite Lösung geliefert.');
  report(g, 'SSA 10/12/30° mit zweiter Lösung', out);

  out = unit();
  checkTraceContains(out, 'SSA berechnete Seite', solveTriangle(0, 4, 5, 0, beta345, 0, false, 4, 0, 0, 0, 0, 0, 0, 0, 0), 'Seite a über Sinussatz');
  const aasComputedSidesSolution = solveTriangle(3, 0, 0, alpha345, beta345, 0, false, 4, 0, 0, 0, 0, 0, 0, 0, 0);
  checkTraceContains(out, 'AAS berechnete Seite b', aasComputedSidesSolution, 'Seite b über Sinussatz');
  checkTraceContains(out, 'AAS berechnete Seite c', aasComputedSidesSolution, 'Seite c über Sinussatz');
  report(g, 'SSA/AAS: Seiten über Sinussatz', out);

  out = unit();
  // F + U + gamma wird geschlossen gelöst und darf nicht in den numerischen Fallback laufen.
  const areaPerimeterAngleSolution = solveTriangle(0, 0, 0, 0, 0, gamma345, false, 4, 0, 0, 0, 6, 12, 0, 0, 0);
  checkTraceContains(out, 'F + U + gamma direkt: Seite a', areaPerimeterAngleSolution, 'Seite a aus Fläche F, Umfang U und Winkel γ');
  checkTraceContains(out, 'F + U + gamma direkt: Seite b', areaPerimeterAngleSolution, 'Seite b aus Fläche F, Umfang U und Winkel γ');
  checkTraceContains(out, 'F + U + gamma direkt: Gegenseite', areaPerimeterAngleSolution, 'Seite c aus Fläche F, Umfang U und Winkel γ');
  checkTraceNotContains(out, 'F + U + gamma ohne numerischen Umweg', areaPerimeterAngleSolution, 'Numerischer Lösungsweg');
  if (areaPerimeterAngleSolution.success) check345Solution(out, 'F + U + gamma direkt', areaPerimeterAngleSolution, false);
  report(g, 'F + U + γ direkt', out);

  out = unit();
  // Deterministischer stumpfer HHH-Fall aus dem Fuzz-Test.
  const directThreeHeightsSolution = solveTriangle(0, 0, 0, 0, 0, 0, false, 6, 51.610209434925, 59.931700672049, 30.966965629266, 0, 0, 0, 0, 0);
  checkTraceContains(out, 'Direkter HHH-Weg', directThreeHeightsSolution, 'Seite a aus den drei Höhen berechnet');
  checkTraceNotContains(out, 'HHH ohne numerischen Umweg', directThreeHeightsSolution, 'Numerischer Lösungsweg');
  if (directThreeHeightsSolution.success) {
    checkClose(out, 'Direkter HHH-Weg, a', directThreeHeightsSolution.a, 75.023740405692, 0.000001);
    checkClose(out, 'Direkter HHH-Weg, b', directThreeHeightsSolution.b, 64.606725848096, 0.000001);
    checkClose(out, 'Direkter HHH-Weg, c', directThreeHeightsSolution.c, 125.036175687485, 0.000001);
    checkClose(out, 'Direkter HHH-Weg, stumpfes Gamma', directThreeHeightsSolution.gamma, 2.21623413692624, 0.000001);
    if (!textEquals(directThreeHeightsSolution.caseName, 'HHH')) out.push('FEHLER: Direkter HHH-Weg wurde als ' + directThreeHeightsSolution.caseName + ' statt HHH bezeichnet.');
    if (xTrim(directThreeHeightsSolution.ambiguousMessage) !== '') out.push('FEHLER: Eindeutiger HHH-Weg wurde fälschlich als mehrdeutig gemeldet.');
    if (directThreeHeightsSolution.numericEvaluationCount !== 0) out.push('FEHLER: Direkter HHH-Weg enthält numerische Auswertungen: ' + directThreeHeightsSolution.numericEvaluationCount);
    let hasNormalizedHeightFormula = false;
    for (const heightStep of directThreeHeightsSolution.traceSteps) {
      if (textContains(heightStep.title, 'Seite a aus den drei Höhen') && textContains(heightStep.symbolicFormula, '\\frac{m}{h_a}')) hasNormalizedHeightFormula = true;
    }
    if (!hasNormalizedHeightFormula) out.push('FEHLER: Direkter HHH-Weg zeigt die normalisierte m/h_a-Formel nicht korrekt an.');
  }
  report(g, 'Stumpfer HHH-Fall direkt (a=75.0237…, γ=2.2162…)', out);

  out = unit();
  // Kombination #208 aus dem Fuzz-Bericht: HHH muss vor R, gamma und U ausgewertet werden.
  const constrainedThreeHeightsSolution = solveTriangle(0, 0, 0, 0, 0, 53.551667227201 * kPi / 180, false, 6, 178.901121814121, 134.132248912624, 163.712608813141, 0, 571.374744748018, 0, 0, 113.265504332285);
  checkTraceContains(out, 'HHH + gamma + U + R direkt', constrainedThreeHeightsSolution, 'Seite a aus den drei Höhen berechnet');
  checkTraceNotContains(out, 'HHH + gamma + U + R ohne numerischen Umweg', constrainedThreeHeightsSolution, 'Numerischer Lösungsweg');
  if (constrainedThreeHeightsSolution.success) {
    checkClose(out, 'HHH + gamma + U + R, a', constrainedThreeHeightsSolution.a, 166.749663, 0.001);
    checkClose(out, 'HHH + gamma + U + R, b', constrainedThreeHeightsSolution.b, 222.405141, 0.001);
    checkClose(out, 'HHH + gamma + U + R, c', constrainedThreeHeightsSolution.c, 182.21994, 0.001);
    if (xTrim(constrainedThreeHeightsSolution.ambiguousMessage) !== '') out.push('FEHLER: Eindeutiges HHH + gamma + U + R wurde als mehrdeutig gemeldet.');
  }
  report(g, 'Fuzz #208: HHH + γ + U + R direkt', out);

  out = unit();
  const finalHeightAngleSolution = solveTriangle(0, 0, 0, 0, 0, kPi / 2, false, 6, 4, 3, 0, 0, 0, 0, 0, 2.5);
  checkTraceContains(out, 'Letzter Winkel aus zwei Winkeln und Höhe', finalHeightAngleSolution, 'als letzter Winkel aus Winkelsumme');
  checkTraceNotContains(out, 'Letzter Höhenwinkel ohne numerischen Umweg', finalHeightAngleSolution, 'Numerischer Lösungsweg');
  if (finalHeightAngleSolution.success) check345Solution(out, 'Letzter Winkel aus zwei Winkeln und Höhe', finalHeightAngleSolution, true);
  report(g, 'Letzter Winkel aus zwei Winkeln und Höhe', out);

  out = unit();
  const tinyRemainingAlpha = 0.000003;
  const tinyRemainingBeta = 1;
  const tinyRemainingGamma = kPi - tinyRemainingBeta - tinyRemainingAlpha;
  const tinyRemainingRadius = 2.5;
  const tinyRemainingC = 2 * tinyRemainingRadius * Math.sin(tinyRemainingGamma);
  const tinyRemainingHeightA = tinyRemainingC * Math.sin(tinyRemainingBeta);
  const tinyRemainingHeightB = tinyRemainingC * Math.sin(tinyRemainingAlpha);
  const tinyRemainingSolution = solveTriangle(0, 0, 0, 0, 0, tinyRemainingGamma, false, 12, tinyRemainingHeightA, tinyRemainingHeightB, 0, 0, 0, 0, 0, tinyRemainingRadius);
  checkTraceContains(out, 'Winziger letzter Höhenwinkel', tinyRemainingSolution, 'als letzter Winkel aus Winkelsumme');
  checkTraceNotContains(out, 'Winziger letzter Höhenwinkel ohne Numerik', tinyRemainingSolution, 'Numerischer Lösungsweg');
  if (tinyRemainingSolution.success) {
    checkClose(out, 'Winziger letzter Höhenwinkel, Alpha', tinyRemainingSolution.alpha, tinyRemainingAlpha, 0.0000000001);
    checkClose(out, 'Winziger letzter Höhenwinkel, Beta', tinyRemainingSolution.beta, tinyRemainingBeta, 0.000001);
    checkClose(out, 'Winziger letzter Höhenwinkel, Gamma', tinyRemainingSolution.gamma, tinyRemainingGamma, 0.000001);
  }
  report(g, 'Winziger letzter Höhenwinkel (α = 3e-6)', out);

  out = unit();
  if (solveTriangle(3, 4, 5, 0, 0, 0, false, 6, 5, 0, 0, 0, 0, 0, 0, 0).success) out.push('FEHLER: SSS mit widersprüchlicher Höhe wurde durch den SSS-Schutz akzeptiert.');
  if (solveTriangle(3, 4, 5, 0.7, 0, 0, false, 6, 0, 0, 0, 0, 0, 0, 0, 0).success) out.push('FEHLER: SSS mit widersprüchlichem Originalwinkel wurde nach SSS-Priorisierung akzeptiert.');
  // Jeder Einzelwinkel liegt noch innerhalb der Winkeltoleranz, ihre Summe aber nicht.
  const subtlyInvalidSssAngles = solveTriangle(3, 4, 5, alpha345 + 0.000009, beta345 + 0.000009, gamma345 + 0.000009, false, 6, 0, 0, 0, 0, 0, 0, 0, 0);
  if (subtlyInvalidSssAngles.success) out.push('FEHLER: SSS mit einzeln tolerierbaren, aber insgesamt ungültigen Originalwinkeln wurde akzeptiert.');
  else if (!textContains(subtlyInvalidSssAngles.message, 'Winkelsumme')) out.push('FEHLER: Ungültige Original-Winkelsumme liefert keine klare Winkelsummenmeldung.');
  const inconsistentSolution = solveTriangle(3, 4, 5, 0, 0, 0, false, 4, 0, 0, 0, 7, 0, 0, 0, 0);
  if (inconsistentSolution.success) out.push('FEHLER: Struktur-Widerspruch wurde akzeptiert.');
  else if (!textContains(inconsistentSolution.message, 'Fläche')) out.push('FEHLER: Struktur-Widerspruch liefert keine klare Flächenmeldung.');
  else if (inconsistentSolution.traceSteps.length === 0) out.push('FEHLER: Struktur-Widerspruch hat keinen Fehler-Trace.');
  report(g, 'Widersprüche bei SSS (Höhe, Winkel, Winkelsumme, Fläche mit Fehler-Trace)', out);
  return g;
}

// ---------------------------------------------------------------------------------------------
// TrigoSelfTest.RunSolverFormulaProviderMatrix
// ---------------------------------------------------------------------------------------------

function runSolverFormulaProviderMatrix() {
  const g = group('Kern: Selbsttest Desktop – Formel-Lieferanten');
  const solution = solveTriangle(3, 4, 5, 0, 0, 0, false, 4, 0, 0, 0, 0, 0, 0, 0, 0);
  const listCheck = (name, steps) => {
    const out = unit();
    checkFormulaStepListComplete(out, name, steps);
    report(g, name + ' (' + steps.length + ' Schritte)', out);
  };

  if (solution.success) {
    listCheck('Zusätzliche Formeln', additionalFormulaSteps(solution, 4));
    listCheck('Klassifikation', classificationFormulaSteps(solution, 4));
    listCheck('Zusatzwerte', derivedValueFormulaSteps(solution, 4));
    listCheck('Ergebnis komplett', resultFormulaSteps(solution, 4, '36.8699 °', '53.1301 °', '90 °', false));
    listCheck('Ergebnis nur Dreieck', resultFormulaSteps(solution, 4, '36.8699 °', '53.1301 °', '90 °', true));
  } else {
    g.check(false, 'FEHLER: Formelprovider-Grundlösung fehlgeschlagen: ' + solution.message);
  }

  const rightSolution = solveTriangle(3, 4, 0, 0, 0, 0, true, 4, 0, 0, 0, 0, 0, 0, 0, 0);
  if (rightSolution.success) listCheck('Rechtwinklige Zusatzformeln', additionalFormulaSteps(rightSolution, 4));
  else g.check(false, 'FEHLER: Formelprovider-Rechtslösung fehlgeschlagen: ' + rightSolution.message);

  listCheck('Fehlerformel R < 2r', failureFormulaSteps('Fehler: Inkreisradius r und Umkreisradius R sind unmöglich. Für jedes Dreieck gilt R ≥ 2r.', 4, 2, 3, 0, 0));
  listCheck('Fehlerformel Seite > 2R', failureFormulaSteps('Fehler: Seite a ist für den Umkreisradius R zu gross. Jede Seite muss höchstens 2R sein.', 4, 0, 2.5, 0, 0, 0, 6, 0, 0));
  listCheck('Fehlerformel Fläche > Umfang', failureFormulaSteps('Fehler: Die Fläche F ist für den Umfang zu gross. Maximal wäre bei diesem Halbumfang ein gleichseitiges Dreieck möglich.', 4, 0, 0, 6, 3, 5, 0, 0, 0));
  listCheck('Fehlerformel Fläche > Umkreis', failureFormulaSteps('Fehler: Die Fläche F ist für den Umkreisradius R zu gross. Maximal wäre ein gleichseitiges Dreieck im Umkreis möglich.', 4, 0, 1, 0, 0, 2, 0, 0, 0));

  const angleOnlySolution = solveTriangle(0, 0, 0, 30 * kPi / 180, 60 * kPi / 180, 0, false, 4, 0, 0, 0, 0, 0, 0, 0, 0);
  g.check(!angleOnlySolution.success, angleOnlySolution.success ? 'FEHLER: Formelprovider-Skalentest hat reine Winkel eindeutig akzeptiert.' : 'Reine Winkel werden nicht eindeutig akzeptiert: ' + angleOnlySolution.message);

  // Inhalte der Formeln (eingesetzte Werte im Desktop-Format).
  const sss = additionalFormulaSteps(solution, 4);
  g.check(sss[0].title === 'Winkel Alpha' && sss[0].substitutedFormula === '\\alpha=\\arccos\\left(\\frac{\\text{4}^2+\\text{5}^2-\\text{3}^2}{2\\cdot \\text{4}\\cdot \\text{5}}\\right)=36.8699^{\\circ}', 'SSS-Zusatzformel Alpha mit eingesetzten Werten wie Desktop');
  const kinds = classificationFormulaSteps(solution, 4);
  g.check(kinds[0].symbolicFormula === 'a\\ne b,\\; a\\ne c,\\; b\\ne c \\Rightarrow \\text{ungleichseitig}' && kinds[1].symbolicFormula.includes('\\text{rechtwinklig}'), 'Klassifikation 3-4-5: ungleichseitig, rechtwinklig');
  const result = resultFormulaSteps(solution, 2, '36.87 °', '53.13 °', '90 °', true);
  g.check(result[3].substitutedFormula === '\\alpha=\\text{36.87 °}' && result[result.length - 1].substitutedFormula === '\\text{ungleichseitig, rechtwinklig}', 'Ergebnisformeln mit Winkeltexten und Dreiecksart');
  const escaped = resultFormulaSteps(solution, 2, 'a_{1}^2 50% #1 & $~\\', '', '', true);
  g.check(escaped[3].substitutedFormula === '\\alpha=\\text{a\\_\\{1\\}\\textasciicircum{}2 50\\% \\#1 \\& \\$\\textasciitilde{}\\textbackslash{}}', 'TraceTextTex maskiert Sonderzeichen wie Desktop');
  const ineq = failureFormulaSteps('Fehler: Die Seitenlängen verletzen die Dreiecksungleichung.', 4, 0, 0, 0, 0, 0, 0.1, 1.3, 1.4);
  g.check(ineq.length === 1 && ineq[0].substitutedFormula === '\\begin{aligned}\\text{0.1}+\\text{1.3}&\\le\\text{1.4}\\\\\\text{0.1}+\\text{1.4}&>\\text{1.3}\\\\\\text{1.3}+\\text{1.4}&>\\text{0.1}\\end{aligned}', 'Fehlerformel Dreiecksungleichung 0.1/1.3/1.4 (\\le bei a+b)');
  const ciFail = failureFormulaSteps('FEHLER: SEITE B IST ZU GROSS. JEDE SEITE MUSS HÖCHSTENS 2R SEIN.', 4, 0, 2.5, 0, 0, 0, 0, 6, 0);
  g.check(ciFail.length === 1 && ciFail[0].symbolicFormula === 'b\\le 2R', 'FailureFormulaSteps vergleicht wie Xojo ohne Gross-/Kleinschreibung');
  return g;
}

// ---------------------------------------------------------------------------------------------
// TrigoSelfTest.RunRandomFuzz (Port mit gleichem Bericht und gleichen Gates)
// ---------------------------------------------------------------------------------------------

function fuzzAppendPart(textRef, part) {
  if (xTrim(part) === '') return;
  if (xTrim(textRef.v) !== '') textRef.v = textRef.v + ', ';
  textRef.v = textRef.v + part;
}

function fuzzAppendIssue(issuesRef, issue) {
  if (xTrim(issue) === '') return;
  if (xTrim(issuesRef.v) !== '') issuesRef.v = issuesRef.v + '; ';
  issuesRef.v = issuesRef.v + issue;
}

const FUZZ_FIELD_NAMES = ['a', 'b', 'c', 'alpha', 'beta', 'gamma', 'h_a', 'h_b', 'h_c', 'F', 'U', 's', 'r', 'R'];
function fuzzFieldName(fieldIndex) {
  return FUZZ_FIELD_NAMES[fieldIndex] ?? '?';
}

function fuzzFormat(value) {
  return formatNumber(value, 6);
}

function fuzzClampTrig(value) {
  if (value > 1) return 1;
  if (value < -1) return -1;
  return value;
}

function fuzzValueText(fieldIndex, value) {
  if (fieldIndex >= 3 && fieldIndex <= 5) return formatNumber(value * 180 / kPi, 12) + ' deg';
  return formatNumber(value, 12);
}

// seed: { v: BigInt } – Xojo rechnet mit Int64; Produkte bis 2.4e18 brauchen in JS BigInt.
function fuzzNextUnit(seed) {
  seed.v = (seed.v * 1103515245n + 12345n) % 2147483647n;
  if (seed.v < 0n) seed.v = seed.v + 2147483647n;
  return Number(seed.v) / 2147483647;
}

function fuzzPick(seed, optionCount) {
  if (optionCount <= 1) return 0;
  let value = Math.floor(fuzzNextUnit(seed) * optionCount);
  if (value < 0) value = 0;
  if (value >= optionCount) value = optionCount - 1;
  return value;
}

function fuzzRange(seed, minimumValue, maximumValue) {
  return minimumValue + (maximumValue - minimumValue) * fuzzNextUnit(seed);
}

function fuzzInputSummary(selected, values, isRightTriangle) {
  const parts = { v: '' };
  if (isRightTriangle) fuzzAppendPart(parts, 'right=true');
  for (let fieldIndex = 0; fieldIndex < selected.length; fieldIndex++) {
    if (selected[fieldIndex]) fuzzAppendPart(parts, fuzzFieldName(fieldIndex) + '=' + fuzzValueText(fieldIndex, values[fieldIndex]));
  }
  if (xTrim(parts.v) === '') parts.v = '(keine Eingaben)';
  return parts.v;
}

function fuzzCheckKnown(issues, selected, fieldIndex, givenValue, actualValue) {
  if (fieldIndex < 0 || fieldIndex >= selected.length) return;
  if (!selected[fieldIndex]) return;
  let tolerance = relativeTolerance(Math.max(Math.abs(givenValue), Math.abs(actualValue)));
  if (fieldIndex >= 3 && fieldIndex <= 5) tolerance = Math.max(relativeTolerance(kPi), 0.00001);
  if (Math.abs(givenValue - actualValue) > tolerance) {
    fuzzAppendIssue(issues, fuzzFieldName(fieldIndex) + ' passt nicht: gegeben ' + fuzzValueText(fieldIndex, givenValue) + ', geloest ' + fuzzValueText(fieldIndex, actualValue));
  }
}

function fuzzTraceSummary(solution) {
  if (solution == null) return '';
  const text = { v: '' };
  let count = 0;
  for (const stepInfo of solution.traceSteps) {
    if (xTrim(stepInfo.title) !== '') {
      fuzzAppendPart(text, stepInfo.title);
      count = count + 1;
      if (count >= 3) break;
    }
  }
  return text.v;
}

function fuzzSolutionIssues(solution, selected, values, isRightTriangle) {
  const issues = { v: '' };
  if (solution == null) return 'Solver gab Nil zurueck';
  if (!solution.success) return '';
  const fin = valueIsFinite;
  if (!fin(solution.a) || !fin(solution.b) || !fin(solution.c)) return 'nicht-endlicher Ergebniswert';
  if (!fin(solution.alpha) || !fin(solution.beta) || !fin(solution.gamma)) return 'nicht-endlicher Ergebniswert';
  if (!fin(solution.heightA) || !fin(solution.heightB) || !fin(solution.heightC)) return 'nicht-endlicher Ergebniswert';
  if (!fin(solution.area) || !fin(solution.perimeter) || !fin(solution.semiperimeter)) return 'nicht-endlicher Ergebniswert';
  if (!fin(solution.inradius) || !fin(solution.circumradius)) return 'nicht-endlicher Ergebniswert';

  const sideScale = Math.max(solution.a, Math.max(solution.b, solution.c));
  const sideTolerance = Math.max(0.0001, sideScale * 0.0005);
  if (solution.a <= 0 || solution.b <= 0 || solution.c <= 0) fuzzAppendIssue(issues, 'nicht-positive Seite');
  if (solution.alpha <= 0 || solution.beta <= 0 || solution.gamma <= 0) fuzzAppendIssue(issues, 'nicht-positiver Winkel');
  if (solution.alternativeSolution !== null || xTrim(solution.ambiguousMessage) !== '') fuzzAppendIssue(issues, 'mehrdeutiges Ergebnis trotz eindeutiger Loesbarkeitsbasis');
  if (solution.a + solution.b < solution.c - sideTolerance || solution.a + solution.c < solution.b - sideTolerance || solution.b + solution.c < solution.a - sideTolerance) fuzzAppendIssue(issues, 'Dreiecksungleichung verletzt');
  if (Math.abs(solution.alpha + solution.beta + solution.gamma - kPi) > 0.001) fuzzAppendIssue(issues, 'Winkelsumme weicht ab');
  if (isRightTriangle && Math.abs(solution.gamma - kPi / 2) > 0.001) fuzzAppendIssue(issues, 'rechtwinklig, aber Gamma nicht 90 Grad');

  const actual = [solution.a, solution.b, solution.c, solution.alpha, solution.beta, solution.gamma, solution.heightA, solution.heightB, solution.heightC, solution.area, solution.perimeter, solution.semiperimeter, solution.inradius, solution.circumradius];
  for (let fieldIndex = 0; fieldIndex <= 13; fieldIndex++) fuzzCheckKnown(issues, selected, fieldIndex, values[fieldIndex], actual[fieldIndex]);

  if (solution.traceSteps.length === 0) fuzzAppendIssue(issues, 'kein strukturierter Trace');
  for (const stepInfo of solution.traceSteps) {
    if (xTrim(stepInfo.title) !== '' && (xTrim(stepInfo.symbolicFormula) === '' || xTrim(stepInfo.substitutedFormula) === '')) {
      fuzzAppendIssue(issues, "Trace-Formel fehlt bei '" + stepInfo.title + "'");
      break;
    }
  }
  return issues.v;
}

function fuzzSelectGuaranteedBasis(basisIndex, selected) {
  const bases = [
    [[0, 1, 2], 'SSS a+b+c'], [[0, 1, 5], 'SAS a+b+gamma'], [[0, 2, 4], 'SAS a+c+beta'], [[1, 2, 3], 'SAS b+c+alpha'],
    [[0, 3, 4], 'AAS a+alpha+beta'], [[1, 4, 5], 'AAS b+beta+gamma'], [[2, 3, 5], 'AAS c+alpha+gamma'],
    [[3, 4, 9], 'alpha+beta+F'], [[3, 4, 10], 'alpha+beta+U'], [[3, 4, 11], 'alpha+beta+s'], [[3, 4, 12], 'alpha+beta+r'],
    [[3, 4, 13], 'alpha+beta+R'],
  ];
  const [fields, name] = basisIndex >= 0 && basisIndex < bases.length ? bases[basisIndex] : [[6, 7, 8], 'HHH h_a+h_b+h_c'];
  for (const field of fields) selected[field] = true;
  return name;
}

export function runRandomFuzz(caseCount = 250, seedValue = 20260511) {
  if (caseCount <= 0) caseCount = 250;
  if (seedValue <= 0) seedValue = 20260511;

  const seed = { v: BigInt(seedValue) };
  let successCount = 0;
  let cleanSuccessCount = 0;
  let rejectedCount = 0;
  let falseRejectionCount = 0;
  let nilCount = 0;
  let exceptionCount = 0;
  let anomalyCount = 0;
  let gateFailureCount = 0;
  let guaranteedSolvableCount = 0;
  let slowCount = 0;
  let numericCount = 0;
  let directCount = 0;
  let rightCount = 0;
  let totalMs = 0;
  let maxMs = 0;
  let maxMsCase = 0;
  let samples = '';
  let rejectedSamples = '';
  let anomalies = '';
  let slowCases = '';
  let numericCases = '';
  const coverageKeys = [];
  const coverageTotalCounts = [];
  const coverageDirectCounts = [];
  const coverageNumericCounts = [];
  const coverageAnomalyCounts = [];
  const coverageRejectedCounts = [];
  const coverageNilCounts = [];
  const coverageExceptionCounts = [];
  const coverageInputCountHits = new Array(21).fill(0);
  const coverageFieldHits = new Array(14).fill(0);
  const cleanFieldHits = new Array(14).fill(0);
  const basisHits = new Array(13).fill(0);
  const cleanBasisHits = new Array(13).fill(0);
  const basisNames = new Array(13).fill('');
  const selectedInputCountHits = new Array(7).fill(0);
  const cleanSelectedInputCountHits = new Array(7).fill(0);
  let cleanRightCount = 0;
  let sampleCount = 0;
  let rejectedSampleCount = 0;
  let anomalyLogCount = 0;
  let slowLogCount = 0;
  let numericLogCount = 0;

  let output = 'TrigoBro Random-Fuzz' + EOL;
  output = output + 'Fuzz-Version: 20260717-solvable-basis-7' + EOL;
  output = output + 'Seed: ' + seedValue + EOL;
  output = output + 'Faelle: ' + caseCount + EOL;
  output = output + 'Eingabewerte: intern ungerundet, im Report mit bis zu 12 Nachkommastellen.' + EOL;
  output = output + 'Hinweis: Jeder Fall enthaelt eine eindeutige Loesbarkeitsbasis. Jede Ablehnung ist ein Testfehler.' + EOL + EOL;

  for (let caseIndex = 1; caseIndex <= caseCount; caseIndex++) {
    let baseA;
    let baseB;
    let baseC;
    let baseAlpha;
    let baseBeta;
    let baseGamma;
    const isRightSource = ((caseIndex % 5) === 0);

    if (isRightSource) {
      baseA = fuzzRange(seed, 1, 250);
      baseB = fuzzRange(seed, 1, 250);
      baseC = Math.sqrt(baseA ** 2 + baseB ** 2);
      baseAlpha = Math.asin(baseA / baseC);
      baseBeta = Math.asin(baseB / baseC);
      baseGamma = kPi / 2;
    } else {
      baseA = fuzzRange(seed, 1, 250);
      baseB = fuzzRange(seed, 1, 250);
      baseGamma = fuzzRange(seed, 8 * kPi / 180, 164 * kPi / 180);
      baseC = Math.sqrt(baseA ** 2 + baseB ** 2 - 2 * baseA * baseB * Math.cos(baseGamma));
      baseAlpha = Math.acos(fuzzClampTrig((baseB ** 2 + baseC ** 2 - baseA ** 2) / (2 * baseB * baseC)));
      baseBeta = kPi - baseAlpha - baseGamma;
    }

    const baseArea = triangleArea(baseA, baseB, baseC);
    const basePerimeter = baseA + baseB + baseC;
    const baseSemiperimeter = basePerimeter / 2;
    const baseInradius = baseArea / baseSemiperimeter;
    const baseCircumradius = baseA / (2 * Math.sin(baseAlpha));
    const values = [baseA, baseB, baseC, baseAlpha, baseBeta, baseGamma, 2 * baseArea / baseA, 2 * baseArea / baseB, 2 * baseArea / baseC, baseArea, basePerimeter, baseSemiperimeter, baseInradius, baseCircumradius];

    const selected = new Array(14).fill(false);
    const basisIndex = (caseIndex - 1) % 13;
    const basisName = fuzzSelectGuaranteedBasis(basisIndex, selected);
    basisHits[basisIndex] = basisHits[basisIndex] + 1;
    basisNames[basisIndex] = basisName;
    guaranteedSolvableCount = guaranteedSolvableCount + 1;

    const wantedInputs = 3 + ((caseIndex - 1) % 4);
    let selectedCount = selected.filter(Boolean).length;
    for (let guard = 1; guard <= 80; guard++) {
      if (selectedCount >= wantedInputs) break;
      const fieldIndex = fuzzPick(seed, 14);
      if (!selected[fieldIndex]) {
        selected[fieldIndex] = true;
        selectedCount = selectedCount + 1;
      }
    }
    // Deterministischer Fallback: Coverage darf nie nur die gewünschte statt der echten Feldzahl zählen.
    if (selectedCount < wantedInputs) {
      for (let fallbackFieldIndex = 0; fallbackFieldIndex < selected.length; fallbackFieldIndex++) {
        if (selectedCount >= wantedInputs) break;
        if (!selected[fallbackFieldIndex]) {
          selected[fallbackFieldIndex] = true;
          selectedCount = selectedCount + 1;
        }
      }
    }
    if (selectedCount >= 0 && selectedCount < selectedInputCountHits.length) selectedInputCountHits[selectedCount] = selectedInputCountHits[selectedCount] + 1;

    const isRightTriangle = isRightSource && ((caseIndex % 10) === 0);
    if (isRightTriangle) rightCount = rightCount + 1;

    let coverageKey = '';
    let coverageInputCount = 0;
    if (isRightTriangle) {
      coverageKey = 'right';
      coverageInputCount = coverageInputCount + 1;
    }
    for (let coverageFieldIndex = 0; coverageFieldIndex <= 13; coverageFieldIndex++) {
      if (selected[coverageFieldIndex]) {
        if (xTrim(coverageKey) !== '') coverageKey = coverageKey + '+';
        coverageKey = coverageKey + fuzzFieldName(coverageFieldIndex);
        coverageInputCount = coverageInputCount + 1;
        coverageFieldHits[coverageFieldIndex] = coverageFieldHits[coverageFieldIndex] + 1;
      }
    }
    if (xTrim(coverageKey) === '') coverageKey = '(keine Eingaben)';
    if (coverageInputCount >= 0 && coverageInputCount < coverageInputCountHits.length) coverageInputCountHits[coverageInputCount] = coverageInputCountHits[coverageInputCount] + 1;

    let coverageIndex = coverageKeys.findIndex((key) => textEquals(key, coverageKey));
    if (coverageIndex < 0) {
      coverageKeys.push(coverageKey);
      coverageTotalCounts.push(0);
      coverageDirectCounts.push(0);
      coverageNumericCounts.push(0);
      coverageAnomalyCounts.push(0);
      coverageRejectedCounts.push(0);
      coverageNilCounts.push(0);
      coverageExceptionCounts.push(0);
      coverageIndex = coverageKeys.length - 1;
    }
    coverageTotalCounts[coverageIndex] = coverageTotalCounts[coverageIndex] + 1;

    const input = new Array(14).fill(0);
    for (let fieldIndex = 0; fieldIndex <= 13; fieldIndex++) {
      if (selected[fieldIndex]) input[fieldIndex] = values[fieldIndex];
    }

    const inputSummary = fuzzInputSummary(selected, values, isRightTriangle);
    const startMs = now();
    try {
      const solution = solveTriangle(input[0], input[1], input[2], input[3], input[4], input[5], isRightTriangle, 6, input[6], input[7], input[8], input[9], input[10], input[11], input[12], input[13]);
      const elapsedMs = now() - startMs;
      totalMs = totalMs + elapsedMs;
      if (elapsedMs > maxMs) {
        maxMs = elapsedMs;
        maxMsCase = caseIndex;
      }

      if (solution != null && solution.success) {
        successCount = successCount + 1;
        const issues = fuzzSolutionIssues(solution, selected, values, isRightTriangle);
        const line = '#' + caseIndex + ' OK ' + solution.caseName + ' ' + fuzzFormat(elapsedMs) + 'ms | basis=' + basisName + ' | ' + inputSummary + ' | out a=' + fuzzFormat(solution.a) + ', b=' + fuzzFormat(solution.b) + ', c=' + fuzzFormat(solution.c);
        if (textEquals(solution.caseName, 'Numerisch') && numericLogCount < 80) {
          numericCases = numericCases + 'NUMERISCH ' + line + EOL + '  trace: ' + fuzzTraceSummary(solution) + EOL;
          numericLogCount = numericLogCount + 1;
        }
        if (elapsedMs > 250) {
          slowCount = slowCount + 1;
          if (slowLogCount < 40) {
            slowCases = slowCases + 'LANGSAM ' + line + EOL + '  trace: ' + fuzzTraceSummary(solution) + EOL;
            slowLogCount = slowLogCount + 1;
          }
        }
        if (xTrim(issues) !== '') {
          anomalyCount = anomalyCount + 1;
          coverageAnomalyCounts[coverageIndex] = coverageAnomalyCounts[coverageIndex] + 1;
          if (anomalyLogCount < 40) {
            anomalies = anomalies + 'ANOMALIE ' + line + EOL + '  ' + issues + EOL + '  trace: ' + fuzzTraceSummary(solution) + EOL;
            anomalyLogCount = anomalyLogCount + 1;
          }
        } else {
          cleanSuccessCount = cleanSuccessCount + 1;
          cleanBasisHits[basisIndex] = cleanBasisHits[basisIndex] + 1;
          if (selectedCount >= 0 && selectedCount < cleanSelectedInputCountHits.length) cleanSelectedInputCountHits[selectedCount] = cleanSelectedInputCountHits[selectedCount] + 1;
          for (let cleanFieldIndex = 0; cleanFieldIndex < selected.length; cleanFieldIndex++) {
            if (selected[cleanFieldIndex]) cleanFieldHits[cleanFieldIndex] = cleanFieldHits[cleanFieldIndex] + 1;
          }
          if (isRightTriangle) cleanRightCount = cleanRightCount + 1;

          if (textEquals(solution.caseName, 'Numerisch')) {
            numericCount = numericCount + 1;
            coverageNumericCounts[coverageIndex] = coverageNumericCounts[coverageIndex] + 1;
          } else {
            directCount = directCount + 1;
            coverageDirectCounts[coverageIndex] = coverageDirectCounts[coverageIndex] + 1;
          }

          if (sampleCount < 12) {
            samples = samples + line + EOL + '  trace: ' + fuzzTraceSummary(solution) + EOL;
            sampleCount = sampleCount + 1;
          }
        }
      } else if (solution != null) {
        rejectedCount = rejectedCount + 1;
        falseRejectionCount = falseRejectionCount + 1;
        anomalyCount = anomalyCount + 1;
        coverageRejectedCounts[coverageIndex] = coverageRejectedCounts[coverageIndex] + 1;
        const rejectedLine = '#' + caseIndex + ' REJECTED ' + fuzzFormat(elapsedMs) + 'ms | basis=' + basisName + ' | ' + inputSummary + ' | ' + solution.message;
        if (elapsedMs > 250) {
          slowCount = slowCount + 1;
          if (slowLogCount < 40) {
            slowCases = slowCases + 'LANGSAM ' + rejectedLine + EOL;
            slowLogCount = slowLogCount + 1;
          }
        }
        if (rejectedSampleCount < 12) {
          rejectedSamples = rejectedSamples + rejectedLine + EOL;
          rejectedSampleCount = rejectedSampleCount + 1;
        }
        if (anomalyLogCount < 40) {
          anomalies = anomalies + 'ANOMALIE ' + rejectedLine + EOL + '  Eine eindeutige Loesbarkeitsbasis wurde faelschlich abgelehnt.' + EOL;
          anomalyLogCount = anomalyLogCount + 1;
        }
      } else {
        nilCount = nilCount + 1;
        anomalyCount = anomalyCount + 1;
        coverageNilCounts[coverageIndex] = coverageNilCounts[coverageIndex] + 1;
        if (anomalyLogCount < 40) {
          anomalies = anomalies + 'ANOMALIE #' + caseIndex + ' | basis=' + basisName + ' | ' + inputSummary + ' | Solver gab Nil zurueck' + EOL;
          anomalyLogCount = anomalyLogCount + 1;
        }
      }
    } catch (error) {
      exceptionCount = exceptionCount + 1;
      anomalyCount = anomalyCount + 1;
      coverageExceptionCounts[coverageIndex] = coverageExceptionCounts[coverageIndex] + 1;
      if (anomalyLogCount < 40) {
        anomalies = anomalies + 'EXCEPTION #' + caseIndex + ' | basis=' + basisName + ' | ' + inputSummary + ' | ' + (error && error.message ? error.message : error) + EOL;
        anomalyLogCount = anomalyLogCount + 1;
      }
    }
  }

  const solvableGatePassed = (cleanSuccessCount === guaranteedSolvableCount);

  const basisCoverageApplicable = (caseCount >= basisHits.length);
  let basisCoveragePassed = true;
  const insufficientBases = { v: '' };
  if (basisCoverageApplicable) {
    for (let requiredBasisIndex = 0; requiredBasisIndex < cleanBasisHits.length; requiredBasisIndex++) {
      if (cleanBasisHits[requiredBasisIndex] <= 0) {
        basisCoveragePassed = false;
        fuzzAppendPart(insufficientBases, basisNames[requiredBasisIndex]);
      }
    }
  }

  const inputCountCoverageApplicable = (caseCount >= 4);
  let inputCountCoveragePassed = true;
  const insufficientInputCounts = { v: '' };
  if (inputCountCoverageApplicable) {
    for (let requiredInputCount = 3; requiredInputCount <= 6; requiredInputCount++) {
      if (cleanSelectedInputCountHits[requiredInputCount] <= 0) {
        inputCountCoveragePassed = false;
        fuzzAppendPart(insufficientInputCounts, String(requiredInputCount));
      }
    }
  }

  let minimumFieldHits = Math.floor(caseCount / 25);
  if (minimumFieldHits < 1) minimumFieldHits = 1;
  const fieldCoverageApplicable = (caseCount >= 13);
  let fieldCoveragePassed = true;
  const insufficientFields = { v: '' };
  if (fieldCoverageApplicable) {
    for (let requiredFieldIndex = 0; requiredFieldIndex < cleanFieldHits.length; requiredFieldIndex++) {
      if (cleanFieldHits[requiredFieldIndex] < minimumFieldHits) {
        fieldCoveragePassed = false;
        fuzzAppendPart(insufficientFields, fuzzFieldName(requiredFieldIndex) + '=' + cleanFieldHits[requiredFieldIndex]);
      }
    }
  }

  const minimumRightCount = Math.floor(caseCount / 10);
  const rightCoverageApplicable = (caseCount >= 10);
  let rightCoveragePassed = true;
  if (rightCoverageApplicable) rightCoveragePassed = (cleanRightCount >= minimumRightCount);

  let gateIssues = '';
  if (!solvableGatePassed) {
    gateFailureCount = gateFailureCount + 1;
    gateIssues = gateIssues + 'GATE: Nur ' + cleanSuccessCount + ' von ' + guaranteedSolvableCount + ' eindeutig loesbaren Faellen waren sauber erfolgreich.' + EOL;
  }
  if (basisCoverageApplicable && !basisCoveragePassed) {
    gateFailureCount = gateFailureCount + 1;
    gateIssues = gateIssues + 'GATE: Keine saubere Loesung fuer Basen: ' + insufficientBases.v + EOL;
  }
  if (inputCountCoverageApplicable && !inputCountCoveragePassed) {
    gateFailureCount = gateFailureCount + 1;
    gateIssues = gateIssues + 'GATE: Keine saubere Loesung fuer Eingabeanzahlen: ' + insufficientInputCounts.v + EOL;
  }
  if (fieldCoverageApplicable && !fieldCoveragePassed) {
    gateFailureCount = gateFailureCount + 1;
    gateIssues = gateIssues + 'GATE: Saubere Feldtreffer unter Mindestabdeckung ' + minimumFieldHits + ': ' + insufficientFields.v + EOL;
  }
  if (rightCoverageApplicable && !rightCoveragePassed) {
    gateFailureCount = gateFailureCount + 1;
    gateIssues = gateIssues + 'GATE: Sauber geloeste rechtwinklige Eingaben ' + cleanRightCount + ' liegen unter Minimum ' + minimumRightCount + '.' + EOL;
  }

  const testPassed = (cleanSuccessCount === caseCount && anomalyCount === 0 && gateFailureCount === 0);
  output = output + 'ERGEBNIS: ' + (testPassed ? 'BESTANDEN' : 'FEHLGESCHLAGEN') + EOL + EOL;
  output = output + 'Zusammenfassung:' + EOL;
  output = output + '  Solver-Success: ' + successCount + EOL;
  output = output + '  Sauber erfolgreich: ' + cleanSuccessCount + EOL;
  output = output + '  Rejected: ' + rejectedCount + EOL;
  output = output + '  Solver-Nil: ' + nilCount + EOL;
  output = output + '  Eindeutig loesbare Faelle: ' + guaranteedSolvableCount + EOL;
  output = output + '  Falsch abgelehnt: ' + falseRejectionCount + EOL;
  output = output + '  Anomalien: ' + anomalyCount + EOL;
  output = output + '  Gate-Fehler: ' + gateFailureCount + EOL;
  output = output + '  Exceptions: ' + exceptionCount + EOL;
  output = output + '  Langsam > 250 ms: ' + slowCount + EOL;
  output = output + '  Sauber numerisch geloest: ' + numericCount + EOL;
  output = output + '  Sauber direkt/klassisch geloest: ' + directCount + EOL;
  output = output + '  Rechtwinklige Eingaben sauber/versucht: ' + cleanRightCount + '/' + rightCount + EOL;
  output = output + '  Zeit gesamt: ' + fuzzFormat(totalMs) + ' ms' + EOL;
  if (caseCount > 0) output = output + '  Zeit pro Fall: ' + fuzzFormat(totalMs / caseCount) + ' ms' + EOL;
  output = output + '  Langsamster Fall: #' + maxMsCase + ' mit ' + fuzzFormat(maxMs) + ' ms' + EOL + EOL;

  output = output + 'Qualitaets-Gates:' + EOL;
  output = output + '  ' + (solvableGatePassed ? '[OK]' : '[FEHLER]') + ' Alle eindeutig loesbaren Faelle sauber erfolgreich: ' + cleanSuccessCount + '/' + guaranteedSolvableCount + EOL;
  if (basisCoverageApplicable) output = output + '  ' + (basisCoveragePassed ? '[OK]' : '[FEHLER]') + ' Alle 13 Loesbarkeitsbasen mindestens einmal sauber geloest' + EOL;
  else output = output + '  [N/A] Vollstaendige Loesbarkeitsbasis-Coverage erst ab 13 Faellen' + EOL;
  if (inputCountCoverageApplicable) output = output + '  ' + (inputCountCoveragePassed ? '[OK]' : '[FEHLER]') + ' Eingabeanzahlen 3 bis 6 mindestens einmal sauber geloest' + EOL;
  else output = output + '  [N/A] Vollstaendige Coverage der Eingabeanzahlen 3 bis 6 erst ab 4 Faellen' + EOL;
  if (fieldCoverageApplicable) output = output + '  ' + (fieldCoveragePassed ? '[OK]' : '[FEHLER]') + ' Jedes Feld mindestens ' + minimumFieldHits + 'x sauber geloest' + EOL;
  else output = output + '  [N/A] Feld-Mindestabdeckung erst ab 13 Faellen' + EOL;
  if (rightCoverageApplicable) output = output + '  ' + (rightCoveragePassed ? '[OK]' : '[FEHLER]') + ' Rechtwinklige Eingaben mindestens ' + minimumRightCount + 'x sauber geloest: ' + cleanRightCount + EOL + EOL;
  else output = output + '  [N/A] Rechtwinklige Coverage erst ab 10 Faellen' + EOL + EOL;

  output = output + 'Kombi-Coverage:' + EOL;
  output = output + '  Unterschiedliche Kombinationen: ' + coverageKeys.length + EOL;
  const basisHitSummary = { v: '' };
  for (let basisReportIndex = 0; basisReportIndex < basisHits.length; basisReportIndex++) {
    if (basisHits[basisReportIndex] > 0) fuzzAppendPart(basisHitSummary, basisNames[basisReportIndex] + '=' + cleanBasisHits[basisReportIndex] + '/' + basisHits[basisReportIndex]);
  }
  output = output + '  Loesbarkeitsbasen sauber/versucht: ' + basisHitSummary.v + EOL;
  const selectedInputCountSummary = { v: '' };
  for (let selectedCountIndex = 3; selectedCountIndex <= 6; selectedCountIndex++) {
    fuzzAppendPart(selectedInputCountSummary, selectedCountIndex + ' Werte=' + cleanSelectedInputCountHits[selectedCountIndex] + '/' + selectedInputCountHits[selectedCountIndex]);
  }
  output = output + '  Gewaehlte Feldanzahl sauber/versucht: ' + selectedInputCountSummary.v + EOL;
  const inputCountSummary = { v: '' };
  for (let inputCount = 0; inputCount < coverageInputCountHits.length; inputCount++) {
    if (coverageInputCountHits[inputCount] > 0) fuzzAppendPart(inputCountSummary, inputCount + ' Werte=' + coverageInputCountHits[inputCount]);
  }
  output = output + '  Eingabeanzahl inkl. right-Checkbox: ' + inputCountSummary.v + EOL;
  const fieldHitSummary = { v: '' };
  for (let fieldHitIndex = 0; fieldHitIndex < coverageFieldHits.length; fieldHitIndex++) {
    fuzzAppendPart(fieldHitSummary, fuzzFieldName(fieldHitIndex) + '=' + cleanFieldHits[fieldHitIndex] + '/' + coverageFieldHits[fieldHitIndex]);
  }
  if (rightCount > 0) fuzzAppendPart(fieldHitSummary, 'right=' + cleanRightCount + '/' + rightCount);
  output = output + '  Feld-Treffer sauber/versucht: ' + fieldHitSummary.v + EOL;
  output = output + '  Kombinationen zum Reinkopieren:' + EOL;
  for (let coverageReportIndex = 0; coverageReportIndex < coverageKeys.length; coverageReportIndex++) {
    output = output + '    ' + coverageKeys[coverageReportIndex] + ': ' + coverageTotalCounts[coverageReportIndex] + 'x';
    if (coverageDirectCounts[coverageReportIndex] > 0) output = output + ', direkt=' + coverageDirectCounts[coverageReportIndex];
    if (coverageNumericCounts[coverageReportIndex] > 0) output = output + ', numerisch=' + coverageNumericCounts[coverageReportIndex];
    if (coverageAnomalyCounts[coverageReportIndex] > 0) output = output + ', anomalie=' + coverageAnomalyCounts[coverageReportIndex];
    if (coverageRejectedCounts[coverageReportIndex] > 0) output = output + ', rejected=' + coverageRejectedCounts[coverageReportIndex];
    if (coverageNilCounts[coverageReportIndex] > 0) output = output + ', nil=' + coverageNilCounts[coverageReportIndex];
    if (coverageExceptionCounts[coverageReportIndex] > 0) output = output + ', exception=' + coverageExceptionCounts[coverageReportIndex];
    output = output + EOL;
  }
  output = output + EOL;

  if (xTrim(anomalies) !== '' || xTrim(gateIssues) !== '') output = output + 'Auffaelligkeiten zum Reinkopieren:' + EOL + gateIssues + anomalies + EOL;
  else output = output + 'Auffaelligkeiten: keine' + EOL + EOL;

  if (xTrim(slowCases) !== '') output = output + 'Langsame Faelle zum Optimieren:' + EOL + slowCases + EOL;
  else output = output + 'Langsame Faelle: keine' + EOL + EOL;

  if (xTrim(numericCases) !== '') output = output + 'Numerische Faelle zum Optimieren:' + EOL + numericCases + EOL;
  else output = output + 'Numerische Faelle: keine' + EOL + EOL;

  output = output + 'OK-Beispiele:' + EOL + samples + EOL;
  output = output + 'Rejected-Beispiele:' + EOL + rejectedSamples;
  return output;
}

function runRandomFuzzChecks() {
  const g = group('Kern: Selbsttest Desktop – Random-Fuzz (RunRandomFuzz, Seed 20260511)');

  // Kleinlauf wie in TrigoSelfTest.Run
  const smallFuzzReport = runRandomFuzz(1, 20260511);
  if (!textContains(smallFuzzReport, 'ERGEBNIS: BESTANDEN')) {
    g.check(false, 'FEHLER: Fuzz-Kleinlauf mit einer eindeutig loesbaren SSS-Basis ist fehlgeschlagen.');
  } else if (!textContains(smallFuzzReport, '[N/A] Vollstaendige Loesbarkeitsbasis-Coverage erst ab 13 Faellen') || !textContains(smallFuzzReport, '[N/A] Vollstaendige Coverage der Eingabeanzahlen 3 bis 6 erst ab 4 Faellen') || !textContains(smallFuzzReport, '[N/A] Feld-Mindestabdeckung erst ab 13 Faellen') || !textContains(smallFuzzReport, '[N/A] Rechtwinklige Coverage erst ab 10 Faellen')) {
    g.check(false, 'FEHLER: Fuzz-Kleinlauf kennzeichnet nicht anwendbare Coverage-Gates nicht korrekt mit N/A.');
  } else {
    g.check(true, 'Fuzz-Kleinlauf und N/A-Gates: geprüft');
  }

  // Voller Lauf mit den Desktop-Standardwerten (RandomFuzzThread: 250 Fälle, Seed 20260511).
  const fullReport = runRandomFuzz(250, 20260511);
  const passed = textContains(fullReport, 'ERGEBNIS: BESTANDEN');
  const summary = (fullReport.match(/Sauber erfolgreich: \d+|Sauber numerisch geloest: \d+|Zeit gesamt: [^\n]+/g) || []).join(', ');
  if (passed) {
    g.check(true, 'RunRandomFuzz(250, 20260511): ERGEBNIS: BESTANDEN (' + summary + ')');
  } else {
    const start = fullReport.indexOf('Auffaelligkeiten zum Reinkopieren:');
    g.check(false, 'RunRandomFuzz(250, 20260511) FEHLGESCHLAGEN: ' + (start >= 0 ? fullReport.slice(start, start + 3000) : fullReport.slice(0, 2000)));
  }
  for (const gate of ['[OK] Alle eindeutig loesbaren Faelle sauber erfolgreich', '[OK] Alle 13 Loesbarkeitsbasen', '[OK] Eingabeanzahlen 3 bis 6', '[OK] Jedes Feld mindestens', '[OK] Rechtwinklige Eingaben mindestens']) {
    g.check(textContains(fullReport, gate), 'Gate ' + gate);
  }
  return g;
}

// ---------------------------------------------------------------------------------------------
// Review-Szenarien (Desktop-Review 24.11.2026)
// ---------------------------------------------------------------------------------------------

function runReviewScenarios() {
  const g = group('Kern: Review-Szenarien Desktop 15.3.0');
  const D = kPi / 180;

  let s = solve({ a: 5, b: 5, alpha: 28 * D });
  g.check(s.success && s.alternativeSolution === null && xTrim(s.ambiguousMessage) === '' && Math.abs(s.beta - 28 * D) < 1e-9, 'a=b=5, α=28°: gelöst ohne falsche Zweitlösung (' + (s.success ? s.caseName + ', c=' + cstr(s.c) : s.message) + ')');

  s = solve({ a: 5, b: 5, alpha: 100 * D });
  g.check(!s.success && s.message === 'Fehler: Kein Dreieck möglich. Einem stumpfen oder rechten Winkel muss die längste Seite gegenüberliegen.', 'a=b=5, α=100°: ' + s.message);

  s = solve({ a: 0.1, b: 1.3, c: 1.4 });
  g.check(!s.success && s.message === 'Fehler: Die Seitenlängen verletzen die Dreiecksungleichung.', '0.1/1.3/1.4: ' + s.message);
  const ineqSteps = failureFormulaSteps(s.message, 4, 0, 0, 0, 0, 0, 0.1, 1.3, 1.4);
  g.check(ineqSteps.length === 1 && ineqSteps[0].substitutedFormula.includes('\\text{0.1}+\\text{1.3}&\\le\\text{1.4}'), '0.1/1.3/1.4: Fehlerformel zeigt a+b ≤ c');

  s = solve({ a: 3, b: 10, alpha: 60 * D });
  g.check(!s.success && s.message === 'Fehler: Kein Dreieck möglich. Die Seite gegenüber dem gegebenen Winkel ist zu kurz, um das Dreieck zu schliessen.', 'a=3, b=10, α=60°: ' + s.message);

  s = solve({ a: 5, heightA: 4, area: 10 });
  g.check(!s.success && textContains(s.message, 'nicht eindeutig'), 'a=5, h_a=4, F=10: ' + s.message);

  s = solve({ a: 3, heightB: 3, inradius: 1 });
  g.check(s.success && Math.abs(s.a - 3) < 1e-6 && Math.abs(s.b - 4) < 1e-6 && Math.abs(s.c - 5) < 1e-6, '3-4-5 mit a=3, h_b=3, r=1: ' + (s.success ? s.caseName + ' a=' + cstr(s.a) + ' b=' + cstr(s.b) + ' c=' + cstr(s.c) : s.message));

  s = solve({ a: 3e-16, b: 1, c: 1, decimals: 12 });
  g.check(s.success && s.caseName === 'SSS' && s.area > 0, '3e-16/1/1 gültig: ' + (s.success ? s.caseName + ', F=' + cstr(s.area) : s.message));

  s = solve({ a: 6, b: 8, alpha: 30 * D });
  const alt = s.alternativeSolution;
  const ok = s.success && alt !== null && alt.alternativeSolution === s && s.solutionIndex === 1 && alt.solutionIndex === 2 && Math.abs(s.c - alt.c) > 1;
  g.check(ok, 'a=6, b=8, α=30°: zwei Lösungen (c=' + (s.success ? cstr(s.c) : '-') + ' / ' + (alt ? cstr(alt.c) : '-') + ')');
  if (ok) {
    const titles1 = s.traceSteps.map((step) => step.title);
    const titles2 = alt.traceSteps.map((step) => step.title);
    g.check(!titles1.includes('SSA: zweite Lösung mit dem Supplementwinkel.') && titles2.includes('SSA: zweite Lösung mit dem Supplementwinkel.'), 'a=6, b=8, α=30°: eigener Lösungsweg der zweiten Lösung');
    const c1 = s.traceSteps.find((step) => step.title === 'Seite c über Sinussatz berechnet.');
    const c2 = alt.traceSteps.find((step) => step.title === 'Seite c über Sinussatz berechnet.');
    g.check(c1 && c2 && c1.substitutedFormula.endsWith('=\\text{' + formatNumber(s.c, 4) + '}') && c2.substitutedFormula.endsWith('=\\text{' + formatNumber(alt.c, 4) + '}'), 'a=6, b=8, α=30°: Seite c je Lösung mit eigenem Wert (' + formatNumber(s.c, 4) + ' / ' + formatNumber(alt.c, 4) + ')');
  }
  return g;
}

// ---------------------------------------------------------------------------------------------
// Eigener Fuzz: alle Dreier-Kombinationen aus Seiten/Winkeln + Stichproben mit Zusatzmassen
// ---------------------------------------------------------------------------------------------

const FIELD_KEYS = ['a', 'b', 'c', 'alpha', 'beta', 'gamma', 'heightA', 'heightB', 'heightC', 'area', 'perimeter', 'semiperimeter', 'inradius', 'circumradius'];
const ANGLE_FIELDS = new Set(['alpha', 'beta', 'gamma']);

function randomTriangle(seed) {
  const a = fuzzRange(seed, 1, 250);
  const b = fuzzRange(seed, 1, 250);
  const gamma = fuzzRange(seed, 8 * kPi / 180, 164 * kPi / 180);
  const c = Math.sqrt(a ** 2 + b ** 2 - 2 * a * b * Math.cos(gamma));
  const alpha = Math.acos(fuzzClampTrig((b ** 2 + c ** 2 - a ** 2) / (2 * b * c)));
  const beta = kPi - alpha - gamma;
  const area = triangleArea(a, b, c);
  const perimeter = a + b + c;
  return {
    a, b, c, alpha, beta, gamma, heightA: 2 * area / a, heightB: 2 * area / b, heightC: 2 * area / c, area, perimeter,
    semiperimeter: perimeter / 2, inradius: area / (perimeter / 2), circumradius: a / (2 * Math.sin(alpha)),
  };
}

function solutionValue(solution, key) {
  return solution[key];
}

// Prüft, ob eine Lösung alle Eingaben erfüllt (Toleranzen wie FuzzCheckKnown) und vollständig ist.
function inputIssues(solution, input, isRight) {
  const issues = [];
  for (const key of FIELD_KEYS) {
    if (!(input[key] > 0)) continue;
    const given = input[key];
    const actual = solutionValue(solution, key);
    const tolerance = ANGLE_FIELDS.has(key) ? Math.max(relativeTolerance(kPi), 0.00001) : relativeTolerance(Math.max(Math.abs(given), Math.abs(actual)));
    if (!(Math.abs(given - actual) <= tolerance)) issues.push(key + ' gegeben ' + cstr(given) + ', gelöst ' + cstr(actual));
  }
  if (Math.abs(solution.alpha + solution.beta + solution.gamma - kPi) > 0.000001) issues.push('Winkelsumme');
  if (isRight && Math.abs(solution.gamma - kPi / 2) > 0.00001) issues.push('γ ≠ 90°');
  for (const step of solution.traceSteps) {
    if (xTrim(step.symbolicFormula) === '' || xTrim(step.substitutedFormula) === '') {
      issues.push("Formel fehlt bei '" + step.title + "'");
      break;
    }
  }
  return issues;
}

function sameTriangle(solution, T) {
  const tolerance = 1e-6 * Math.max(T.a, T.b, T.c);
  return Math.abs(solution.a - T.a) <= tolerance && Math.abs(solution.b - T.b) <= tolerance && Math.abs(solution.c - T.c) <= tolerance;
}

function combinations(list, k) {
  const out = [];
  const walk = (start, prefix) => {
    if (prefix.length === k) {
      out.push(prefix.slice());
      return;
    }
    for (let i = start; i < list.length; i++) {
      prefix.push(list[i]);
      walk(i + 1, prefix);
      prefix.pop();
    }
  };
  walk(0, []);
  return out;
}

const OPPOSITE = { alpha: 'a', beta: 'b', gamma: 'c' };

// Erwartete Lösungszahl einer SSA-Angabe (Winkel θ, Gegenseite p, zweite Seite q) aus dem
// Quelldreieck. null = zu nahe an einer Grenze (Toleranzbereich des Solvers), nicht bewerten.
function expectedSsaSolutions(theta, p, q) {
  if (theta >= kPi / 2 - 1e-9) return p > q ? 1 : 0;
  const raw = q * Math.sin(theta) / p;
  if (raw > 1 + 1e-9) return 0;
  if (Math.abs(raw - 1) < 1e-6 || Math.abs(p - q) < 1e-6 * Math.max(p, q)) return null;
  if (p >= q) return 1;
  const otherAngle = Math.asin(raw);
  const secondThird = otherAngle - theta; // dritter Winkel der zweiten Lösung
  if (secondThird < 2e-5) return secondThird < 5e-6 ? 1 : null;
  return 2;
}

function runOwnFuzz() {
  const g = group('Kern: Fuzz Web (Seed 20261129, alle Dreier-Kombinationen + Zusatzmasse)');
  const seed = { v: 20261129n };
  const sideAngle = ['a', 'b', 'c', 'alpha', 'beta', 'gamma'];
  const triples = combinations(sideAngle, 3);
  const stats = new Map();
  const failures = [];
  const note = (key, ok) => {
    const entry = stats.get(key) || { total: 0, ok: 0 };
    entry.total++;
    if (ok) entry.ok++;
    stats.set(key, entry);
  };
  const fail = (text) => {
    if (failures.length < 25) failures.push(text);
  };
  const started = now();
  const triangleCount = 30;

  for (let t = 0; t < triangleCount; t++) {
    const T = randomTriangle(seed);
    for (const combo of triples) {
      const sides = combo.filter((key) => !ANGLE_FIELDS.has(key));
      const angles = combo.filter((key) => ANGLE_FIELDS.has(key));
      const input = { decimals: 6 };
      for (const key of combo) input[key] = T[key];
      const solution = solve(input);
      const label = combo.join('+');

      let kind;
      if (sides.length === 3) kind = 'SSS';
      else if (sides.length === 2) kind = sides.includes(OPPOSITE[angles[0]]) ? 'SSA' : 'SAS';
      else if (sides.length === 1) kind = 'ASA/AAS';
      else kind = 'AAA';

      if (kind === 'AAA') {
        const ok = !solution.success;
        note('AAA (nicht eindeutig)', ok);
        if (!ok) fail('#' + t + ' AAA wurde gelöst');
        continue;
      }
      if (!solution.success) {
        note(kind, false);
        fail('#' + t + ' ' + kind + ' ' + label + ' abgelehnt: ' + solution.message);
        continue;
      }
      const issues = inputIssues(solution, input, false);
      if (solution.alternativeSolution) issues.push(...inputIssues(solution.alternativeSolution, input, false).map((issue) => 'Lösung 2: ' + issue));

      if (kind === 'SSA') {
        const theta = T[angles[0]];
        const p = T[OPPOSITE[angles[0]]];
        const q = T[sides.find((key) => key !== OPPOSITE[angles[0]])];
        const expected = expectedSsaSolutions(theta, p, q);
        const found = solution.alternativeSolution ? 2 : 1;
        if (expected !== null && expected !== found) issues.push('erwartet ' + expected + ' Lösung(en), erhalten ' + found);
        if (!sameTriangle(solution, T) && !(solution.alternativeSolution && sameTriangle(solution.alternativeSolution, T))) issues.push('Quelldreieck nicht unter den Lösungen');
        if (found === 2 && (solution.alternativeSolution.alternativeSolution !== solution || solution.alternativeSolution.solutionIndex !== 2)) issues.push('Verweis der zweiten Lösung');
        if (found === 1 && xTrim(solution.ambiguousMessage) !== '') issues.push('Mehrdeutigkeitsmeldung ohne zweite Lösung');
        note(expected === 2 ? 'SSA mit zwei Lösungen' : expected === 1 ? 'SSA eindeutig' : 'SSA Grenzfall', issues.length === 0);
      } else {
        if (!sameTriangle(solution, T)) issues.push('nicht das Quelldreieck');
        if (solution.alternativeSolution || xTrim(solution.ambiguousMessage) !== '') issues.push('mehrdeutig gemeldet');
        note(kind, issues.length === 0);
      }
      if (issues.length) fail('#' + t + ' ' + kind + ' ' + label + ': ' + issues.join('; '));
    }
  }

  // Stichproben mit Höhen, Fläche, Umfang, Halbumfang, In- und Umkreisradius (3 bis 5 Werte).
  let sampleSolved = 0;
  let sampleRejected = 0;
  let sampleNumeric = 0;
  const sampleCount = 160;
  for (let t = 0; t < sampleCount; t++) {
    const T = randomTriangle(seed);
    const wanted = 3 + (t % 3);
    const chosen = new Set();
    // mindestens ein Zusatzmass
    chosen.add(FIELD_KEYS[6 + fuzzPick(seed, 8)]);
    while (chosen.size < wanted) chosen.add(FIELD_KEYS[fuzzPick(seed, 14)]);
    const input = { decimals: 6 };
    for (const key of chosen) input[key] = T[key];
    const solution = solve(input);
    const label = [...chosen].join('+');
    if (!solution.success) {
      sampleRejected++;
      continue;
    }
    sampleSolved++;
    if (solution.caseName === 'Numerisch') sampleNumeric++;
    const issues = inputIssues(solution, input, false);
    if (solution.alternativeSolution) issues.push(...inputIssues(solution.alternativeSolution, input, false).map((issue) => 'Lösung 2: ' + issue));
    note('Zusatzmasse (gelöst)', issues.length === 0);
    if (issues.length) fail('Stichprobe #' + t + ' ' + label + ': ' + issues.join('; '));
  }

  // Rechtwinklige Stichproben: zwei Angaben + rechter Winkel.
  const rightFields = ['a', 'b', 'c', 'alpha', 'beta', 'heightC', 'area', 'perimeter', 'inradius', 'circumradius'];
  for (let t = 0; t < 40; t++) {
    const a = fuzzRange(seed, 1, 250);
    const b = fuzzRange(seed, 1, 250);
    const c = Math.sqrt(a ** 2 + b ** 2);
    const area = a * b / 2;
    const T = { a, b, c, alpha: Math.asin(a / c), beta: Math.asin(b / c), gamma: kPi / 2, heightA: b, heightB: a, heightC: 2 * area / c, area, perimeter: a + b + c, semiperimeter: (a + b + c) / 2, inradius: area / ((a + b + c) / 2), circumradius: c / 2 };
    const chosen = new Set();
    while (chosen.size < 2) chosen.add(rightFields[fuzzPick(seed, rightFields.length)]);
    const input = { decimals: 6, right: true };
    for (const key of chosen) input[key] = T[key];
    const solution = solve(input);
    if (!solution.success) {
      sampleRejected++;
      continue;
    }
    const issues = inputIssues(solution, input, true);
    note('Rechtwinklig (gelöst)', issues.length === 0);
    if (issues.length) fail('Rechtwinklig #' + t + ' ' + [...chosen].join('+') + ': ' + issues.join('; '));
  }

  const elapsed = now() - started;
  for (const [key, entry] of stats) g.check(entry.ok === entry.total, key + ': ' + entry.ok + '/' + entry.total + ' korrekt');
  for (const text of failures) g.check(false, 'FEHLER: ' + text);
  g.check(true, 'Stichproben mit Zusatzmassen: ' + sampleSolved + ' gelöst (davon ' + sampleNumeric + ' numerisch), ' + sampleRejected + ' als nicht eindeutig/unmöglich abgelehnt; Laufzeit ' + Math.round(elapsed) + ' ms');
  g.check(sampleSolved > sampleCount / 2, 'Mehr als die Hälfte der Stichproben ist lösbar (' + sampleSolved + '/' + sampleCount + ')');
  return g;
}

// ---------------------------------------------------------------------------------------------
// Öffentliche API, Datenobjekte, Formeltexte
// ---------------------------------------------------------------------------------------------

function runApiChecks() {
  const g = group('Kern: API (solve, Lösungsobjekt, Lösungsweg)');
  const s = solve({ a: 3, b: 4, c: 5, decimals: 2 });
  const fields = ['success', 'message', 'steps', 'caseName', 'ambiguousMessage', 'solutionIndex', 'alternativeSolution', 'a', 'b', 'c', 'alpha', 'beta', 'gamma', 'area', 'perimeter', 'semiperimeter', 'heightA', 'heightB', 'heightC', 'inradius', 'circumradius', 'triangleKind', 'numericCandidateCount', 'numericEvaluationCount', 'numericIterationCount', 'numericStartCount', 'traceSteps'];
  g.check(fields.every((field) => field in s), 'TriangleSolution hat alle Felder aus README');
  const stepFields = ['title', 'detail', 'symbolicFormula', 'substitutedFormula', 'themeClass', 'keyAttributes'];
  g.check(s.traceSteps.length === 3 && stepFields.every((field) => field in s.traceSteps[0]), 'TriangleCalculationStep hat alle Felder aus README');
  g.check(s.triangleKind === 'ungleichseitig, rechtwinklig', 'Dreiecksart deutsch wie Desktop: ' + s.triangleKind);
  g.check(s.steps === '  • Winkel Alpha mit Kosinussatz aus drei Seiten berechnet.\n  • Winkel Beta mit Kosinussatz aus drei Seiten berechnet.\n  • Winkel Gamma mit Kosinussatz aus drei Seiten berechnet.', 'Textlösungsweg (steps) wie Desktop mit LF');
  g.check(s.traceSteps[0].substitutedFormula === '\\alpha=\\arccos\\left(\\frac{\\text{4}^2+\\text{5}^2-\\text{3}^2}{2\\cdot \\text{4}\\cdot \\text{5}}\\right)=36.87^{\\circ}', 'Eingesetzte Formel mit decimals=2');
  const big = solve({ a: 3000, b: 4000, c: 5000, decimals: 1 });
  g.check(big.traceSteps[0].substitutedFormula.includes("\\text{4'000}^2"), "Tausendertrenner ' in eingesetzten Formeln");
  const missing = solve({});
  g.check(!missing.success && missing.message === 'Fehler: Für die Berechnung eines Dreiecks müssen mindestens drei verwertbare Angaben vorhanden sein. Höhen brauchen dafür eine passende Winkelangabe oder alle drei Höhen.', 'Leere Eingabe: ' + missing.message);
  const nan = solve({ a: NaN, b: 4, c: 5 });
  g.check(!nan.success && nan.message === 'Fehler: NaN oder unendliche Eingabewerte sind nicht gültig.', 'NaN-Eingabe: ' + nan.message);
  const negative = solve({ a: -3, b: 4, c: 5 });
  g.check(!negative.success && negative.message === 'Fehler: Negative Seiten, Höhen, Winkel, Flächen oder Kreiswerte sind nicht gültig.', 'Negative Eingabe: ' + negative.message);
  const wide = solve({ alpha: kPi, a: 3, b: 4 });
  g.check(!wide.success && wide.message === 'Fehler: Jeder Dreieckswinkel muss kleiner als 180 Grad sein.', 'Winkel 180°: ' + wide.message);
  const conflict = solve({ a: 3, b: 4, c: 5, perimeter: 13 });
  g.check(!conflict.success && conflict.message === 'Fehler: Die Angaben widersprechen sich. Umfang U ist 13 eingegeben, berechnet wäre 12.', 'Widerspruch mit CStr-Werten: ' + conflict.message);
  const conflict2 = solve({ a: 3, b: 4, c: 5, area: 6.7857142857 });
  g.check(!conflict2.success && conflict2.message === 'Fehler: Die Angaben widersprechen sich. Fläche F ist 6.785714 eingegeben, berechnet wäre 6.', 'CStr mit 7 Ziffern: ' + conflict2.message);
  // Wie im Desktop bleibt der Propagationsschritt (α aus a und R) vor dem numerischen Schritt stehen.
  const numeric = solveTriangle(3, 0, 0, 0, 0, 0, false, 4, 0, 0, 0, 0, 0, 0, 1, 2.5);
  const numericStep = numeric.traceSteps.find((step) => step.title === 'Numerischer Lösungsweg.');
  g.check(numeric.success && numeric.caseName === 'Numerisch' && numeric.numericStartCount === 32 && numeric.numericEvaluationCount > 0 && numeric.traceSteps[0].title === 'α aus Seite a und Umkreisradius R berechnet.' && numericStep && numericStep.detail.startsWith('Zielwerte aus deinen Eingaben: a = 3, r = 1, R = 2.5.') && numericStep.detail.endsWith('Dieser Lauf: 32 Startversuche, ' + numeric.numericEvaluationCount + ' Fehlerprüfungen, ' + numeric.numericIterationCount + ' Verbesserungsrunden.'), 'Numerischer Lösungsweg mit Zählern und Erklärung (' + numeric.numericStartCount + ' Starts, ' + numeric.numericEvaluationCount + ' Prüfungen)');
  const right = solve({ a: 3, b: 4, right: true });
  const add = additionalFormulaSteps(right, 4);
  g.check(add[0].title === 'Rechter Winkel' && add.length === 12, 'Zusatzformeln rechtwinklig: ' + add.length + ' Schritte');
  const derived = derivedValueFormulaSteps(right, 3);
  g.check(derived.length === 14 && derived[10].substitutedFormula === 'U_i=2\\pi\\cdot \\text{1}=\\text{6.283}', 'Zusatzwerte mit Kreisumfang');
  return g;
}

export function testGroups() {
  return [
    runApiChecks(),
    runSelfTestCore(),
    runCombinationMatrix(),
    runStructuredTraceMatrix(),
    runSolverFormulaProviderMatrix(),
    runReviewScenarios(),
    runRandomFuzzChecks(),
    runOwnFuzz(),
  ];
}
