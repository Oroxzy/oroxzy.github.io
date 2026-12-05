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
import { setLanguage, currentLanguage, isUsingSystemLanguage, auto } from './i18n.js';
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
  checkTraceContains(out, 'Rechtwinklig a+Alpha: c', rightTrigSideSolution, 'Hypotenuse c aus Kathete a und α');
  checkTraceContains(out, 'Rechtwinklig a+Alpha: b', rightTrigSideSolution, 'Kathete b aus Hypotenuse c und α');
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
  checkTraceContains(out, 'SSS mit Zusatzwerten kurz', shortestSssSolution, 'α mit Kosinussatz');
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
  g.check(sss[0].title === 'Winkel Alpha' && sss[0].substitutedFormula === '\\alpha=\\arccos\\left(\\frac{\\text{4}^2+\\text{5}^2-\\text{3}^2}{2\\cdot \\text{4}\\cdot \\text{5}}\\right)\\approx 36.8699^{\\circ}', 'SSS-Zusatzformel Alpha mit eingesetzten Werten (gerundetes Ergebnis mit ≈)');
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
    g.check(c1 && c2 && c1.substitutedFormula.endsWith('\\approx \\text{' + formatNumber(s.c, 4) + '}') && c2.substitutedFormula.endsWith('\\approx \\text{' + formatNumber(alt.c, 4) + '}'), 'a=6, b=8, α=30°: Seite c je Lösung mit eigenem Wert (' + formatNumber(s.c, 4) + ' / ' + formatNumber(alt.c, 4) + ')');
  }
  return g;
}

// ---------------------------------------------------------------------------------------------
// Darstellung und Texte (Kern-Runde 1): Grad statt π, Titel, gegebene Werte, Falletikett,
// Widerspruchsmeldungen, SSA-Zusatzformel, Umlaute, englische Titel, Heron, S/P- und Massstab-Herleitung
// (Desktop: RunPresentationChecks in TrigoSelfTest.xojo_code mit 1–6 und 9–11; 7 und 8 nur im Web)
// ---------------------------------------------------------------------------------------------

function runPresentationChecks() {
  const g = group('Kern: Darstellung und Texte (Grad, Titel, Fall, Meldungen, Herleitungen)');
  const D = kPi / 180;
  const titlesOf = (solution) => solution.traceSteps.map((step) => step.title);
  const stepOf = (solution, title) => solution.traceSteps.find((step) => step.title === title);

  // 1. Winkelsummen in Grad, π nur bei Kreisen
  const samples = [
    { a: 5, alpha: 50 * D, beta: 60 * D }, { alpha: 40 * D, beta: 60 * D, circumradius: 5 }, { a: 5, circumradius: 5, beta: 40 * D },
    { a: 5, beta: 40 * D, right: true }, { b: 4, alpha: 35 * D, right: true }, { a: 3, b: 4, right: true }, { a: 6, b: 8, alpha: 30 * D },
    { heightA: 4, beta: 50 * D, gamma: 60 * D }, { a: 7, b: 5, gamma: 60 * D },
  ];
  const piSteps = [];
  for (const input of samples) {
    const s = solve(input);
    const steps = s.success ? s.traceSteps.concat(additionalFormulaSteps(s, 4)) : s.traceSteps;
    for (const step of steps) {
      if (!textContains(step.title, 'kreis') && (step.symbolicFormula.includes('\\pi') || step.substitutedFormula.includes('\\pi'))) piSteps.push(step.title + ': ' + step.symbolicFormula);
    }
  }
  g.check(piSteps.length === 0, '1: Winkelsummen in Grad, π nur in Kreisformeln' + (piSteps.length ? ' – ' + piSteps.join(' | ') : ''));
  let s = solve({ a: 5, alpha: 50 * D, beta: 60 * D });
  g.check(stepOf(s, 'γ über Winkelsumme berechnet.') && stepOf(s, 'γ über Winkelsumme berechnet.').symbolicFormula === '\\gamma=180^{\\circ}-\\alpha-\\beta', '1: γ = 180° − α − β');
  s = solve({ a: 5, alpha: 40 * D, right: true });
  const rightAdd = additionalFormulaSteps(s, 4);
  g.check(stepOf(s, 'β als Ergänzung von α zu 90° berechnet.').symbolicFormula === '\\beta=90^{\\circ}-\\alpha' && rightAdd[0].symbolicFormula === '\\gamma=90^{\\circ}' && rightAdd.find((step) => step.title === 'Winkel Beta').symbolicFormula === '\\beta=90^{\\circ}-\\alpha',
    '1: rechtwinklig β = 90° − α und γ = 90°');

  // 2. Titel nennen die Grössen der Formel
  // (β gegeben: zuerst α = 90° − β, danach rechnet die Route mit α)
  s = solve({ a: 5, beta: 40 * D, right: true });
  g.check(titlesOf(s).includes('Kathete b aus Hypotenuse c und α berechnet.') && stepOf(s, 'Kathete b aus Hypotenuse c und α berechnet.').symbolicFormula === 'b=c\\cos(\\alpha)' && !titlesOf(s).includes('Kathete b aus Kathete a und Alpha berechnet.'),
    '2: a = 5, β = 40°: „Kathete b aus Hypotenuse c und Alpha“ zu b = c·cos α');
  s = solve({ b: 5, beta: 40 * D, right: true });
  g.check(titlesOf(s).includes('Kathete a aus Kathete b und α berechnet.') && stepOf(s, 'Kathete a aus Kathete b und α berechnet.').symbolicFormula === 'a=b\\tan(\\alpha)', '2: b = 5, β = 40°: „Kathete a aus Kathete b und Alpha“ zu a = b·tan α');
  const legSteps = [];
  for (const input of [{ a: 5, alpha: 40 * D }, { a: 5, beta: 40 * D }, { b: 5, alpha: 40 * D }, { b: 5, beta: 40 * D }, { c: 5, alpha: 40 * D }, { area: 12, alpha: 40 * D }, { perimeter: 12, alpha: 40 * D }, { inradius: 1, alpha: 40 * D }]) {
    for (const step of solve({ ...input, right: true }).traceSteps) {
      if (/^[ab]=c\\/.test(step.symbolicFormula) && !textContains(step.title, 'Hypotenuse c')) legSteps.push(step.title);
    }
  }
  g.check(legSteps.length === 0, '2: Katheten mit c·sin/c·cos nennen die Hypotenuse c' + (legSteps.length ? ' – ' + legSteps.join(' | ') : ''));

  // 3. Gegebene oder schon bestimmte Grössen nicht noch einmal „berechnet“
  s = solve({ a: 7, b: 5, gamma: 60 * D });
  g.check(s.success && !titlesOf(s).includes('γ mit Kosinussatz aus drei Seiten berechnet.') && titlesOf(s).includes('α mit Kosinussatz aus drei Seiten berechnet.') && Math.abs(s.c - Math.sqrt(39)) < 1e-12 && Math.abs(s.gamma - 60 * D) < 1e-12,
    '3: SWS a = 7, b = 5, γ = 60°: kein Schritt „Winkel Gamma … berechnet“, Ergebnis unverändert');
  s = solve({ a: 5, circumradius: 5, beta: 40 * D });
  g.check(s.success && titlesOf(s).includes('α aus Seite a und Umkreisradius R berechnet.') && !titlesOf(s).some((title) => textContains(title, 'mit Kosinussatz aus drei Seiten')), '3: a = 5, R = 5, β = 40°: Winkel nicht doppelt (arcsin und arccos)');
  s = solve({ a: 3, c: 5, alpha: Math.asin(0.6), right: true });
  g.check(s.success && !titlesOf(s).includes('Kathete a aus Hypotenuse c und α berechnet.') && titlesOf(s).includes('Kathete b aus Hypotenuse c und α berechnet.'), '3: rechtwinklig a = 3, c = 5, α: keine „Kathete a … berechnet“ für das gegebene a');
  s = solve({ b: 6, c: 8, area: 10 });
  const altTitles = s.alternativeSolution ? titlesOf(s.alternativeSolution) : [];
  g.check(s.alternativeSolution !== null && altTitles.includes('Fläche und zwei Seiten: zweite Lösung mit dem Supplementwinkel.') && !altTitles.includes('α mit Kosinussatz aus drei Seiten berechnet.'), '3: b, c, F: zweite Lösung ohne erneutes α');

  // 4. Falletikett nur, wenn die Route von Eingaben ausgeht
  const caseOf = (input) => solve(input).caseName;
  g.check(caseOf({ a: 5, gamma: 40 * D, perimeter: 20 }) === 'Propagation' && caseOf({ inradius: 1, circumradius: 2 }) === 'Propagation' && caseOf({ a: 5, circumradius: 5, beta: 40 * D }) === 'Propagation' && caseOf({ area: 6, perimeter: 12, a: 3 }) === 'Propagation',
    '4: SSS ohne drei eingegebene Seiten → Propagation (a, γ, U; r, R; a, R, β; F, U, a)');
  g.check(caseOf({ a: 5, heightA: 4, beta: 50 * D }) === 'Propagation' && caseOf({ a: 5, b: 6, heightA: 4 }) === 'Propagation' && caseOf({ circumradius: 5, alpha: 40 * D, beta: 60 * D }) === 'Propagation',
    '4: SAS bzw. ASA/AAS ohne die eingegebenen Ausgangswerte → Propagation');
  g.check(caseOf({ a: 3, b: 4, c: 5 }) === 'SSS' && caseOf({ b: 4, c: 5, alpha: 60 * D }) === 'SAS' && caseOf({ a: 5, alpha: 40 * D, beta: 60 * D }) === 'ASA/AAS' && caseOf({ heightA: 3, heightB: 4, heightC: 5 }) === 'HHH',
    '4: SSS, SAS, ASA/AAS und HHH mit eingegebenen Werten unverändert');
  s = solve({ a: 6, b: 8, alpha: 30 * D });
  const area2 = solve({ b: 6, c: 8, area: 10 });
  g.check(s.caseName === 'SSA' && s.alternativeSolution.caseName === 'SSA' && area2.caseName === 'Propagation' && area2.alternativeSolution.caseName === 'Propagation', '4: Lösung 1 und 2 mit demselben Fall (SSA bzw. Propagation)');
  g.check(additionalFormulaSteps(solve({ a: 5, gamma: 40 * D, perimeter: 20 }), 4)[0].title === 'Vollständiges Dreieck', '4: Zusatzformeln für Propagation: vollständiges Dreieck');

  // 5. Widerspruchsmeldungen: eingegeben oder bekannt, mit Schritt und Dezimalstellen
  s = solve({ a: 3, b: 4, c: 5, alpha: 40 * D });
  g.check(s.message === 'Fehler: Die Angaben widersprechen sich bei Seite c. Eingegeben ist c = 5, aus dem Schritt „Seite c aus Höhe zu b und α berechnet.“ folgt c = 4.6672.', '5: c eingegeben: ' + s.message);
  s = solve({ a: 3, b: 4, c: 5, inradius: 2 });
  g.check(s.message === 'Fehler: Die Angaben widersprechen sich bei Halbumfang s. Bekannt ist s = 6, aus dem Schritt „Halbumfang s aus Fläche F und Inkreisradius r berechnet.“ folgt s = 3.', '5: s abgeleitet: ' + s.message);
  s = solve({ a: 3, b: 4, alpha: 40 * D, perimeter: 13, decimals: 2 });
  g.check(s.message === 'Fehler: Die Angaben widersprechen sich bei Seite c. Bekannt ist c = 6, aus dem Schritt „Seite c aus Höhe zu b und α berechnet.“ folgt c = 4.15.', '5: c abgeleitet, 2 Dezimalstellen: ' + s.message);
  s = solve({ a: 3, b: 4, c: 5, perimeter: 12.0001, decimals: 2 });
  g.check(s.message === 'Fehler: Die Angaben widersprechen sich bei Umfang U. Eingegeben ist U = 12.0001, aus dem Schritt „Umfang U aus den drei Seiten berechnet.“ folgt U = 12.', '5: Stellen bis zum Unterschied: ' + s.message);
  s = solve({ a: 3, b: 4, c: 5, circumradius: 3 });
  g.check(s.message === 'Fehler: Die eingegebene Umkreisangabe passt nicht zur berechneten Lösung. Eingegeben ist R = 3, aus der Lösung folgt R = 2.5.', '5: Prüfmeldung mit Dezimalstellen: ' + s.message);
  s = solve({ inradius: 1, circumradius: 1.99999, decimals: 2 });
  g.check(s.message === 'Fehler: Inkreisradius r und Umkreisradius R sind unmöglich. Für jedes Dreieck gilt R ≥ 2r. Hier ist R = 1.99999 und 2r = 2.', '5: R und 2r unterscheidbar: ' + s.message);
  const conflictMessages = [{ a: 3, b: 4, c: 5, alpha: 40 * D }, { a: 3, b: 4, c: 5, perimeter: 13 }, { a: 3, b: 4, c: 5, area: 7 }, { a: 3, beta: 40 * D, gamma: 60 * D, circumradius: 3 }, { a: 3, c: 5, alpha: 40 * D, right: true }].map((input) => solve(input).message);
  g.check(conflictMessages.every((message) => textContains(message, 'widersprechen sich bei ') && !textContains(message, 'berechnet wäre')), '5: alle Widersprüche nennen Grösse und Schritt');

  // 6. SSA-Zusatzformel mit dem gegebenen Paar
  s = solve({ a: 6, b: 8, alpha: 30 * D });
  for (const solution of [s, s.alternativeSolution]) {
    const add = additionalFormulaSteps(solution, 4);
    const first = add.find((step) => step.title === 'Gegenwinkel über Sinussatz');
    const second = add.find((step) => step.title === 'Zweiter möglicher Gegenwinkel');
    g.check(first && second && first.symbolicFormula === '\\beta_1=\\arcsin\\left(\\frac{b\\sin(\\alpha)}{a}\\right)' && first.substitutedFormula === '\\beta_1=\\arcsin\\left(\\frac{\\text{8}\\cdot\\sin(30^{\\circ})}{\\text{6}}\\right)\\approx 41.8103^{\\circ}'
      && second.symbolicFormula === '\\beta_2=180^{\\circ}-\\beta_1' && second.substitutedFormula === '\\beta_2=180^{\\circ}-41.810315^{\\circ}\\approx 138.1897^{\\circ}'
      && second.detail === 'Nur, wenn dadurch ein gültiger dritter Winkel bleibt.' && !/\\theta|\{y/.test(first.symbolicFormula + first.substitutedFormula),
    '6: SSA Lösung ' + solution.solutionIndex + ': β₁ = arcsin(b·sin α / a) und β₂ = 180° − β₁ eingesetzt');
  }
  s = solve({ b: 7, c: 6, gamma: 50 * D });
  g.check(additionalFormulaSteps(s, 4).some((step) => step.symbolicFormula === '\\beta_1=\\arcsin\\left(\\frac{b\\sin(\\gamma)}{c}\\right)'), '6: SSA b, c, γ: β₁ = arcsin(b·sin γ / c)');

  // 7. Echte Umlaute in Meldungen und Formeln
  const numeric = solveTriangle(3, 0, 0, 0, 0, 0, false, 4, 0, 0, 0, 0, 0, 0, 1, 2.5);
  const numericTexts = numeric.traceSteps.map((step) => step.title + step.symbolicFormula + step.detail).join(' ') + numeric.ambiguousMessage;
  g.check(numeric.success && numericTexts.includes('\\text{ aus numerischer Lösung}') && !/Loesung|loeser|gueltig|moeglich/.test(numericTexts), '7: numerische Lösung mit Umlauten');
  let ambiguousNumeric = null;
  for (let pass = 0; pass < 3 && ambiguousNumeric === null; pass++) {
    const t = solve({ decimals: 3, perimeter: 26.907074819272626, heightA: 4.678126691551805, circumradius: 7.631799800655679 });
    if (t.success) ambiguousNumeric = t;
  }
  g.check(ambiguousNumeric && ambiguousNumeric.ambiguousMessage === 'Der allgemeine Gleichungslöser hat mehrere passende Dreiecke gefunden; Lösung 2 zeigt ein weiteres.'
    && ambiguousNumeric.alternativeSolution !== null && ambiguousNumeric.alternativeSolution.ambiguousMessage === 'Dies ist ein weiteres passendes Dreieck des allgemeinen Gleichungslösers.', '7: Hinweis „Gleichungslöser … Lösung 2 zeigt ein weiteres“');

  // 8. Englische Titel aus L10n
  const before = isUsingSystemLanguage() ? '' : currentLanguage();
  setLanguage('en');
  const english = [['Maximale Fläche im Umkreis', 'Maximum area in the circumcircle'], ['Inkreisradius normalisieren', 'Normalize inradius'], ['Umkreisradius normalisieren', 'Normalize circumradius'],
    ['Seite und Umkreisradius', 'Side and circumradius'], ['Umfang und Halbumfang', 'Perimeter and semiperimeter'], ['Dreiecksungleichung', 'Triangle inequality'],
    ['Summe S und Produkt P der Seiten b und c geprüft.', 'Sum S and product P of sides b and c checked.'],
    ['Fehler: Die Angaben widersprechen sich bei Halbumfang s. Bekannt ist s = 6, aus dem Schritt „Halbumfang s aus Fläche F und Inkreisradius r berechnet.“ folgt s = 3.',
      'Error: The inputs contradict each other for semiperimeter s. Known: s = 6; the step “Semiperimeter s calculated from area F and inradius r.” gives s = 3.'],
    ['Die Seitenlängen verletzen die Dreiecksungleichung.', 'The side lengths violate the triangle inequality.']];
  const wrong = english.filter(([de, en]) => auto(de) !== en).map(([de]) => de + ' → ' + auto(de));
  setLanguage(before);
  g.check(wrong.length === 0, '8: englische Titel und Meldungen' + (wrong.length ? ' – ' + wrong.join(' | ') : ''));

  // 9. Heron mit eingesetztem Radikanden
  s = solve({ a: 3, b: 4, c: 5 });
  g.check(additionalFormulaSteps(s, 4).find((step) => step.title === 'Fläche über Heron').substitutedFormula === 's=\\frac{\\text{3}+\\text{4}+\\text{5}}{2}=\\text{6},\\quad F=\\sqrt{\\text{6}\\cdot \\text{3}\\cdot \\text{2}\\cdot \\text{1}}=\\text{6}', '9: Heron F = √(6·3·2·1) = 6');

  // 10. Unmögliche Summe/Produkt-Route mit sichtbarer Prüfung
  s = solve({ a: 5, alpha: 40 * D, perimeter: 20 });
  const check10 = stepOf(s, 'Summe S und Produkt P der Seiten b und c geprüft.');
  g.check(!s.success && s.message === 'Fehler: Die Angaben ergeben keine reellen Seiten b und c.' && check10 && check10.symbolicFormula.startsWith('S^2-4P<0') && check10.substitutedFormula.includes('S=\\text{20}-\\text{5}=\\text{15}') && check10.substitutedFormula.endsWith('S^2-4P=\\text{15}^2-4\\cdot \\text{56.623717}=\\text{-1.4949}<0'),
    '10: a = 5, α = 40°, U = 20: Schritt mit S, P und S² − 4P < 0');
  s = solve({ c: 10, area: 30, right: true, decimals: 3 });
  const check10r = stepOf(s, 'Summe S und Produkt P der Katheten a und b geprüft.');
  g.check(!s.success && check10r && check10r.substitutedFormula.endsWith('S^2-8F=\\text{14.8324}^2-8\\cdot \\text{30}=\\text{-20}<0'), '10: rechtwinklig c = 10, F = 30: S² − 8F < 0');

  // 11. Herleitung von S, P und Massstab m
  s = solve({ area: 10, perimeter: 20, a: 6 });
  g.check(stepOf(s, 'Seite b aus Fläche F, Umfang U und Seite a berechnet.').substitutedFormula.startsWith('s=\\frac{\\text{20}}{2}=\\text{10},\\quad S=\\text{20}-\\text{6}=\\text{14},\\quad P=\\text{10}\\cdot \\text{4}+\\frac{\\text{10}^2}{\\text{10}\\cdot \\text{4}}=\\text{42.5},\\quad b='), '11: S = U − a, P = s(s − a) + F²/(s(s − a))');
  s = solve({ area: 10, a: 5, alpha: 30 * D, decimals: 3 });
  g.check(s.traceSteps.some((step) => step.substitutedFormula.startsWith('P=\\frac{2\\cdot \\text{10}}{\\sin(30^{\\circ})}=\\text{40},\\quad S=\\sqrt{\\text{5}^2+2\\cdot \\text{40}(1+\\cos(30^{\\circ}))}\\approx \\text{13.202}')), '11: P = 2F/sin α, S = √(a² + 2P(1 + cos α))');
  s = solve({ area: 10, perimeter: 20, alpha: 30 * D, decimals: 3 });
  g.check(s.traceSteps.some((step) => step.substitutedFormula.startsWith('P=\\frac{2\\cdot \\text{10}}{\\sin(30^{\\circ})}=\\text{40},\\quad S=\\frac{\\text{20}^2+2\\cdot \\text{40}(1+\\cos(30^{\\circ}))}{2\\cdot \\text{20}}\\approx \\text{13.732}')), '11: S = (U² + 2P(1 + cos α))/(2U)');
  s = solve({ a: 5, perimeter: 12, alpha: 60 * D, decimals: 3 });
  g.check(s.traceSteps.some((step) => step.substitutedFormula.startsWith('S=\\text{12}-\\text{5}=\\text{7},\\quad P=\\frac{\\text{7}^2-\\text{5}^2}{2(1+\\cos(60^{\\circ}))}=\\text{8},\\quad b=')), '11: S = U − a, P = (S² − a²)/(2(1 + cos α))');
  s = solve({ c: 10, area: 20, right: true, decimals: 3 });
  g.check(s.traceSteps.some((step) => step.substitutedFormula.startsWith('S=\\sqrt{\\text{10}^2+4\\cdot \\text{20}}\\approx \\text{13.416}')), '11: rechtwinklig S = √(c² + 4F)');
  s = solve({ area: 20, alpha: 50 * D, beta: 60 * D, decimals: 3 });
  g.check(stepOf(s, 'Seite a aus Fläche F und Winkeln berechnet.').substitutedFormula === 'm=\\sqrt{\\frac{2\\cdot \\text{20}}{\\sin(50^{\\circ})\\sin(60^{\\circ})\\sin(70^{\\circ})}}\\approx \\text{8.01},\\quad a=\\text{8.01023}\\cdot\\sin(50^{\\circ})\\approx \\text{6.136}', '11: m = √(2F/(sin α sin β sin γ)) = 8.01, a = m·sin 50° = 6.136');
  const scaleStarts = [
    [{ perimeter: 20 }, 'Seite a aus Umfang U und Winkeln berechnet.', 'm=\\frac{\\text{20}}{\\sin(50^{\\circ})+\\sin(60^{\\circ})+\\sin(70^{\\circ})}\\approx \\text{7.777},\\quad a='],
    [{ semiperimeter: 10 }, 'Seite a aus Halbumfang s und Winkeln berechnet.', 'm=\\frac{2\\cdot \\text{10}}{\\sin(50^{\\circ})+\\sin(60^{\\circ})+\\sin(70^{\\circ})}\\approx \\text{7.777},\\quad a='],
    [{ inradius: 1.5 }, 'Seite a aus Inkreisradius r und Winkeln berechnet.', 'm=\\frac{\\text{1.5}(\\sin(50^{\\circ})+\\sin(60^{\\circ})+\\sin(70^{\\circ}))}{\\sin(50^{\\circ})\\sin(60^{\\circ})\\sin(70^{\\circ})}\\approx \\text{6.188},\\quad a='],
    [{ circumradius: 5 }, 'Seite a aus Umkreisradius R berechnet.', 'a=2\\cdot \\text{5}\\cdot\\sin(50^{\\circ})\\approx \\text{7.66}'],
  ];
  const wrongScale = scaleStarts.filter(([input, title, start]) => {
    const step = stepOf(solve({ ...input, alpha: 50 * D, beta: 60 * D, decimals: 3 }), title);
    return !step || !step.substitutedFormula.startsWith(start);
  }).map(([input]) => Object.keys(input)[0]);
  g.check(wrongScale.length === 0, '11: Massstab m aus U, s, r und 2R mit eingesetzten Werten' + (wrongScale.length ? ' – falsch: ' + wrongScale.join(', ') : ''));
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
// TrigoSelfTest.RunBranchScenarios (Kern-Runde 2): stumpfer Sinus-Zweig, vertauschte Summe/Produkt-Wurzeln,
// rechtwinklig mit h_c, SSA mit sin = 1, zweite numerische Lösung
// ---------------------------------------------------------------------------------------------

// Lösung 1 = (a1, b1, c1), Lösung 2 = (a2, b2, c2); a2 = 0: genau eine Lösung ohne Mehrdeutigkeitshinweis.
function checkBranchSolution(out, name, solution, a1, b1, c1, a2, b2, c2) {
  if (solution === null || !solution.success) {
    out.push('FEHLER: ' + name + ' abgelehnt: ' + (solution === null ? 'Nil' : solution.message));
    return;
  }
  checkClose(out, name + ', a', solution.a, a1, 0.000001 * Math.max(1, a1));
  checkClose(out, name + ', b', solution.b, b1, 0.000001 * Math.max(1, b1));
  checkClose(out, name + ', c', solution.c, c1, 0.000001 * Math.max(1, c1));
  const secondSolution = solution.alternativeSolution;
  if (a2 <= 0) {
    if (secondSolution !== null) out.push('FEHLER: ' + name + ' hat eine unerwartete zweite Lösung: a=' + cstr(secondSolution.a) + ', b=' + cstr(secondSolution.b) + ', c=' + cstr(secondSolution.c));
    if (xTrim(solution.ambiguousMessage) !== '') out.push('FEHLER: ' + name + ' meldet eine Mehrdeutigkeit ohne zweite Lösung: ' + solution.ambiguousMessage);
    return;
  }
  if (secondSolution === null) {
    out.push('FEHLER: ' + name + ' ohne zweite Lösung.');
    return;
  }
  checkClose(out, name + ', Lösung 2 a', secondSolution.a, a2, 0.000001 * Math.max(1, a2));
  checkClose(out, name + ', Lösung 2 b', secondSolution.b, b2, 0.000001 * Math.max(1, b2));
  checkClose(out, name + ', Lösung 2 c', secondSolution.c, c2, 0.000001 * Math.max(1, c2));
  if (solution.solutionIndex !== 1 || secondSolution.solutionIndex !== 2) out.push('FEHLER: ' + name + ': Lösungsnummern ' + solution.solutionIndex + '/' + secondSolution.solutionIndex + ' statt 1/2.');
  if (secondSolution.alternativeSolution === null) {
    out.push('FEHLER: ' + name + ': Lösung 2 verweist nicht zurück.');
  } else {
    checkClose(out, name + ', Lösung 2 verweist zurück', secondSolution.alternativeSolution.c, solution.c, 0.000001 * Math.max(1, c1));
  }
  if (xTrim(solution.ambiguousMessage) === '' || xTrim(secondSolution.ambiguousMessage) === '') out.push('FEHLER: ' + name + ': Hinweis auf die zweite Lösung fehlt.');
}

function runBranchScenarios() {
  const g = group('Kern: Zweitlösungen und Grenzfälle (Kern-Runde 2)');
  const D = kPi / 180;
  const startMs = now();
  let out;

  // 0. Rechtwinklig nur mit Winkeln: kein Massstab, also keine Lösung (früher bei manchen Winkelpaaren ein
  //    Dreieck beliebiger Grösse aus der Numerik)
  out = unit();
  for (const [alphaDeg, betaDeg] of [[47.4335, 42.5665], [40, 50], [30, 60]]) {
    const angleOnly = solveTriangle(0, 0, 0, alphaDeg * D, betaDeg * D, 0, true, 4, 0, 0, 0, 0, 0, 0, 0, 0);
    if (angleOnly.success) out.push(`FEHLER: rechtwinklig α=${alphaDeg}°, β=${betaDeg}° ohne Länge wurde gelöst (a=${angleOnly.a}).`);
    else if (!angleOnly.message.includes('darunter eine Seite')) out.push(`FEHLER: rechtwinklig α=${alphaDeg}°, β=${betaDeg}°: Meldung ohne Hinweis auf die fehlende Seite: ${angleOnly.message}`);
  }
  report(g, 'Rechtwinklig nur mit α und β: keine Lösung, Hinweis auf die fehlende Seite', out);

  // 1. Stumpfer Zweig bei Sinus-Mehrdeutigkeit (Höhe/Seite, Seite/Umkreisradius)
  out = unit();
  let s = solveTriangle(5, 6, 0, 0, 0, 0, false, 4, 4, 0, 0, 0, 0, 0, 0, 0);
  checkBranchSolution(out, 'a=5, b=6, h_a=4', s, 5, 6, Math.sqrt(61 - 60 * Math.cos(Math.asin(4 / 6))), 5, 6, Math.sqrt(61 - 60 * Math.cos(kPi - Math.asin(4 / 6))));
  checkTraceNotContains(out, 'a=5, b=6, h_a=4, Lösung 1', s, 'zweite Lösung mit dem Supplementwinkel');
  if (s.success && s.alternativeSolution !== null) checkTraceContains(out, 'a=5, b=6, h_a=4, Lösung 2', s.alternativeSolution, 'Höhe und Seite: zweite Lösung mit dem Supplementwinkel.');
  report(g, 'a=5, b=6, h_a=4: zweite Lösung γ = 138.19°, c = 10.28 mit eigenem Schritt 180° − γ', out);

  out = unit();
  s = solveTriangle(5, 7, 0, 0, 0, 0, false, 4, 0, 0, 0, 0, 0, 0, 0, 4);
  checkBranchSolution(out, 'a=5, b=7, R=4', s, 5, 7, 8 * Math.sin(kPi - Math.asin(5 / 8) - Math.asin(7 / 8)), 5, 7, 8 * Math.sin(Math.asin(7 / 8) - Math.asin(5 / 8)));
  if (s.success && s.alternativeSolution !== null) {
    checkTraceContains(out, 'a=5, b=7, R=4, Lösung 2', s.alternativeSolution, 'Umkreisradius und Seite: zweite Lösung mit dem Supplementwinkel.');
    checkClose(out, 'a=5, b=7, R=4, Lösung 2 β', s.alternativeSolution.beta, kPi - Math.asin(7 / 8), 0.000001);
  }
  report(g, 'a=5, b=7, R=4: zweite Lösung β = 118.96°, γ = 22.36°, c = 3.04', out);

  out = unit();
  s = solveTriangle(5, 6, 0, 0, 0, 0, false, 4, 0, 0, 0, 0, 0, 0, 0, 4);
  checkBranchSolution(out, 'a=5, b=6, R=4', s, 5, 6, 8 * Math.sin(kPi - Math.asin(5 / 8) - Math.asin(6 / 8)), 5, 6, 8 * Math.sin(Math.asin(6 / 8) - Math.asin(5 / 8)));
  report(g, 'a=5, b=6, R=4: zweite Lösung c = 1.377, β = 131.4°', out);

  out = unit();
  s = solveTriangle(0, 5, 6, 0, 0, 0, false, 4, 4, 0, 0, 0, 0, 0, 0, 0);
  checkBranchSolution(out, 'b=5, c=6, h_a=4', s, 5 * Math.cos(Math.asin(4 / 5)) + 6 * Math.cos(Math.asin(4 / 6)), 5, 6, 6 * Math.cos(Math.asin(4 / 6)) - 5 * Math.cos(Math.asin(4 / 5)), 5, 6);
  report(g, 'b=5, c=6, h_a=4: zweite Lösung a = 1.472', out);

  out = unit();
  s = solveTriangle(0, 0, 0, 40 * D, 0, 0, false, 4, 4, 3, 0, 0, 0, 0, 0, 0);
  const sideC1e = 3 / Math.sin(40 * D);
  const beta1e = Math.asin(4 / sideC1e);
  const gamma1e = kPi - 40 * D - beta1e;
  const gamma2e = beta1e - 40 * D;
  checkBranchSolution(out, 'h_a=4, h_b=3, α=40°', s, sideC1e * Math.sin(40 * D) / Math.sin(gamma1e), sideC1e * Math.sin(beta1e) / Math.sin(gamma1e), sideC1e, sideC1e * Math.sin(40 * D) / Math.sin(gamma2e), sideC1e * Math.sin(beta1e) / Math.sin(gamma2e), sideC1e);
  report(g, 'h_a=4, h_b=3, α=40°: zweite Lösung β = 121.01°, γ = 18.99°, a = 9.22, b = 12.29', out);

  out = unit();
  s = solveTriangle(5, 0, 0, 0, 0, 0, false, 4, 0, 3, 4, 0, 0, 0, 0, 0);
  const gamma1f = Math.asin(3 / 5);
  const beta1f = Math.asin(4 / 5);
  const alpha2f = beta1f - gamma1f;
  checkBranchSolution(out, 'a=5, h_b=3, h_c=4', s, 5, 4, 3, 5, 5 * Math.sin(beta1f) / Math.sin(alpha2f), 5 * Math.sin(gamma1f) / Math.sin(alpha2f));
  if (s.success && s.alternativeSolution !== null) checkClose(out, 'a=5, h_b=3, h_c=4, Lösung 2 β', s.alternativeSolution.beta, kPi - beta1f, 0.000001);
  report(g, 'a=5, h_b=3, h_c=4: zweite Lösung β = 126.87°, α = 16.26°', out);

  out = unit();
  s = solveTriangle(3, 0, 5, 0, 0, 0, false, 4, 5 * Math.sin(60 * D), 0, 0, 0, 0, 0, 0, 0);
  checkBranchSolution(out, 'a=3, c=5, h_a=5 sin 60°', s, 3, Math.sqrt(19), 5, 3, 7, 5);
  const areaTwin = solveTriangle(3, 0, 5, 0, 0, 0, false, 4, 0, 0, 0, 7.5 * Math.sin(60 * D), 0, 0, 0, 0);
  checkBranchSolution(out, 'a=3, c=5, F=7.5 sin 60°', areaTwin, 3, Math.sqrt(19), 5, 3, 7, 5);
  report(g, 'a=3, c=5, h_a = 4.330127: β = 60° (b = 4.359) und β = 120° (b = 7) wie mit F = 6.495191', out);

  // falsch abgelehnt: stumpfer Winkel nötig (exakte Werte der Dreiecke)
  const semi458 = 8.75;
  const area458 = Math.sqrt(semi458 * (semi458 - 4) * (semi458 - 5) * (semi458 - 8.5));
  out = unit();
  s = solveTriangle(0, 5, 0, 0, 0, 0, false, 4, 2 * area458 / 4, 0, 2 * area458 / 8.5, 0, 0, 0, area458 / semi458, 0);
  checkBranchSolution(out, '4/5/8.5 aus b, h_a, h_c, r', s, 4, 5, 8.5, 0, 0, 0);
  report(g, 'Dreieck 4/5/8.5 aus b, h_a, h_c, r: gelöst mit stumpfem γ (vorher Widerspruch)', out);

  out = unit();
  const radius1i = 27.996225;
  const alpha1i = 5.3952 * D;
  const beta1i = kPi - Math.asin(7.60595 / (2 * radius1i));
  const gamma1i = kPi - alpha1i - beta1i;
  const sideA1i = 2 * radius1i * Math.sin(alpha1i);
  const sideC1i = 2 * radius1i * Math.sin(gamma1i);
  const inradius1i = 4 * radius1i * Math.sin(alpha1i / 2) * Math.sin(beta1i / 2) * Math.sin(gamma1i / 2);
  s = solveTriangle(0, 7.60595, 0, alpha1i, 0, 0, false, 4, 0, 0, 0, 0, 0, 0, inradius1i, radius1i);
  checkBranchSolution(out, 'b, α, r, R (β = 172.2°)', s, sideA1i, 7.60595, sideC1i, 0, 0, 0);
  report(g, 'Dreieck 5.2647/7.6060/2.3563 aus b, α, r, R: gelöst mit stumpfem β (vorher Widerspruch)', out);

  out = unit();
  s = solveTriangle(5, 0, 0, 0, 40 * D, 0, false, 4, 0, 0, 0, 0, 0, 0, 0, 5);
  checkBranchSolution(out, 'a=5, R=5, β=40°', s, 5, 10 * Math.sin(40 * D), 10 * Math.sin(110 * D), 0, 0, 0);
  report(g, 'a=5, R=5, β=40°: kein Hinweis auf eine zweite Lösung (α = 150° ergäbe γ < 0)', out);

  // 2. Rechtwinklig mit h_c und einer Kathete
  out = unit();
  s = solveTriangle(3, 0, 0, 0, 0, 0, true, 4, 0, 0, 2.4, 0, 0, 0, 0, 0);
  check345Solution(out, 'Rechtwinklig a=3, h_c=2.4', s, true);
  checkTraceContains(out, 'Rechtwinklig a=3, h_c=2.4', s, 'β aus h_c und Kathete a berechnet.');
  checkTraceNotContains(out, 'Rechtwinklig a=3, h_c=2.4', s, 'Numerischer Lösungsweg');
  s = solveTriangle(0, 4, 0, 0, 0, 0, true, 4, 0, 0, 2.4, 0, 0, 0, 0, 0);
  check345Solution(out, 'Rechtwinklig b=4, h_c=2.4', s, true);
  checkTraceContains(out, 'Rechtwinklig b=4, h_c=2.4', s, 'α aus h_c und Kathete b berechnet.');
  checkTraceFormulasComplete(out, 'Rechtwinklig b=4, h_c=2.4', s);
  report(g, 'Rechtwinklig a=3 bzw. b=4 mit h_c=2.4: direkter Weg über sin β = h_c / a (3-4-5)', out);

  // 3. SSA mit sin = 1
  out = unit();
  s = solveTriangle(4, 8, 0, 30 * D, 0, 0, false, 6, 0, 0, 0, 0, 0, 0, 0, 0);
  checkBranchSolution(out, 'a=4, b=8, α=30°', s, 4, 8, Math.sqrt(48), 0, 0, 0);
  if (s.success) {
    if (s.beta !== kPi / 2) out.push('FEHLER: a=4, b=8, α=30°: β ist nicht genau 90°, sondern ' + formatNumber(s.beta * 180 / kPi, 12) + '°');
    checkTraceContains(out, 'a=4, b=8, α=30°', s, 'SSA: β über Sinussatz berechnet.');
    const ssaStep = s.traceSteps.find((stepInfo) => textEquals(stepInfo.title, 'SSA: β über Sinussatz berechnet.'));
    if (ssaStep && !textContains(ssaStep.substitutedFormula, '=90^{\\circ}')) out.push('FEHLER: a=4, b=8, α=30°: SSA-Schritt zeigt ' + ssaStep.substitutedFormula);
  }
  report(g, 'a=4, b=8, α=30° (6 Stellen): β genau 90°, γ = 60°, genau eine Lösung', out);

  // 4. Summe/Produkt-Wurzeln
  out = unit();
  s = solveTriangle(4, 0, 0, 0, 0, 0, false, 4, 0, 2 * area458 / 5, 0, 0, 17.5, 0, area458 / semi458, 0);
  checkBranchSolution(out, '4/5/8.5 aus a, h_b, U, r', s, 4, 5, 8.5, 0, 0, 0);
  report(g, 'Dreieck 4/5/8.5 aus a, h_b, U, r: eindeutig gelöst (vorher Scheinwiderspruch bei F)', out);

  out = unit();
  s = solveTriangle(0, 0, 7, 0, 0, 0, false, 4, 0, 0, 0, 0, 15, 0, Math.sqrt(3) / 2, 0);
  checkBranchSolution(out, 'c=7, U=15, r=√3/2', s, 5, 3, 7, 3, 5, 7);
  report(g, 'c=7, U=15, r=0.866025: a=5, b=3 und gespiegelt a=3, b=5 als Lösung 2', out);

  // 5. Numerischer Fallback: zweites Dreieck als Lösung 2
  out = unit();
  s = solveTriangle(0, 0, 0, 0, 0, 0, false, 4, 0, 0, 2 * area458 / 8.5, 0, 0, 0, area458 / semi458, 4 * 5 * 8.5 / (4 * area458));
  checkBranchSolution(out, 'h_c, r, R von 4/5/8.5', s, 4, 5, 8.5, 5, 4, 8.5);
  report(g, 'Dreieck 4/5/8.5 aus h_c, r, R: numerisch 4/5/8.5 und 5/4/8.5', out);

  out = unit();
  s = solveTriangle(5, 0, 0, 0, 0, 0, false, 4, 0, 2 * Math.sqrt(6), 0, 0, 0, 0, 2 * Math.sqrt(6) / 3, 0);
  // Beide numerischen Kandidaten sind gleich gut (Score um 1e-31): welcher Lösung 1 wird, hängt am
  // Rundungsrauschen der Mathe-Bibliothek. Der Test lässt deshalb beide Reihenfolgen zu (wie im Desktop).
  if (s.success && Math.abs(s.b - 6) > 0.01) checkBranchSolution(out, 'a=5, h_b=2√6, r=2√6/3', s, 5, 22 / 3, 29 / 3, 5, 6, 7);
  else checkBranchSolution(out, 'a=5, h_b=2√6, r=2√6/3', s, 5, 6, 7, 5, 22 / 3, 29 / 3);
  report(g, 'a=5, h_b=4.898979, r=1.632993: numerisch 5/6/7 und 5/7.3333/9.6667', out);

  g.check(true, 'Laufzeit der Szenarien: ' + formatNumber(now() - startMs, 1) + ' ms');
  return g;
}

// ---------------------------------------------------------------------------------------------
// Kern-Runde 3: Kontrollschritte, Meldungsreihenfolge, Katheten aus Höhen, Mehrdeutigkeiten, Widerspruchsschritt
// (entspricht RunRoundThreeChecks in TrigoSelfTest.xojo_code; nur im Web zusätzlich die Random-Fuzz-Seeds und die
// englischen Texte)
// ---------------------------------------------------------------------------------------------

function runRoundThreeChecks() {
  const g = group('Kern: Runde 3 (Kontrolle, Meldungen, Katheten aus Höhen, mehr als zwei Lösungen)');
  const D = kPi / 180;
  const startMs = now();
  const titlesOf = (solution) => solution.traceSteps.map((step) => step.title);
  const stepOf = (solution, title) => solution.traceSteps.find((step) => step.title === title);
  let out;
  let s;

  // X1: drei Seiten und alle drei Winkel eingegeben: die drei Kosinusschritte bleiben als Kontrolle
  s = solveTriangle(3, 4, 5, Math.asin(0.6), Math.asin(0.8), kPi / 2, false, 4, 0, 0, 0, 0, 0, 0, 0, 0);
  g.check(s.success && titlesOf(s).length === 3 && titlesOf(s).every((title) => textContains(title, 'mit Kosinussatz aus drei Seiten berechnet.')),
    'X1: 3/4/5 mit α, β, γ: Lösungsweg mit den drei Kosinusschritten (' + (s.success ? titlesOf(s).length + ' Schritte' : s.message) + ')');
  s = solveTriangle(19.320538464152, 236.801578838751, 247.526304100102, 3.803915977621 * D, 54.401878378307 * D, 121.794205644072 * D, false, 6, 0, 0, 0, 0, 0, 0, 0, 0);
  g.check(s.success && s.traceSteps.length > 0, 'X1: Random-Fuzz #784 (Seed 424242) mit strukturiertem Trace (' + (s.success ? s.traceSteps.length + ' Schritte' : s.message) + ')');
  for (const [caseCount, seedValue] of [[1000, 424242], [2000, 99], [3000, 31337]]) {
    const report = runRandomFuzz(caseCount, seedValue);
    g.check(textContains(report, 'ERGEBNIS: BESTANDEN') && !textContains(report, 'kein strukturierter Trace'), 'X1: RunRandomFuzz(' + caseCount + ', ' + seedValue + '): ' + (textContains(report, 'ERGEBNIS: BESTANDEN') ? 'bestanden' : 'FEHLGESCHLAGEN'));
  }

  // X2: rechtwinklig ohne Länge: zuerst die Winkelprüfungen
  out = unit();
  s = solveTriangle(0, 0, 0, 50 * D, 50 * D, 0, true, 4, 0, 0, 0, 0, 0, 0, 0, 0);
  if (s.message !== 'Fehler: In einem rechtwinkligen Dreieck müssen Alpha und Beta zusammen 90° ergeben.') out.push('α = β = 50°: ' + s.message);
  s = solveTriangle(0, 0, 0, 95 * D, 0, 0, true, 4, 0, 0, 0, 0, 0, 0, 0, 0);
  if (s.message !== 'Fehler: Alpha und Beta müssen in einem rechtwinkligen Dreieck kleiner als 90° sein.') out.push('α = 95°: ' + s.message);
  s = solveTriangle(0, 0, 0, 40 * D, 50 * D, 0, true, 4, 0, 0, 0, 0, 0, 0, 0, 0);
  if (!textContains(s.message, 'darunter eine Seite')) out.push('α = 40°, β = 50°: ' + s.message);
  report(g, 'X2: rechtwinklig ohne Länge: α = β = 50° „zusammen 90°“, α = 95° „kleiner als 90°“, α + β = 90° „darunter eine Seite“', out);

  // X3: rechtwinklig: h_a ist die Kathete b, h_b die Kathete a (auch mit Summe/Produkt-Routen)
  out = unit();
  s = solveTriangle(0, 0, 13, 0, 0, 0, true, 4, 12, 0, 0, 0, 30, 0, 0, 0);
  checkBranchSolution(out, 'c=13, h_a=12, U=30', s, 5, 12, 13, 0, 0, 0);
  checkTraceContains(out, 'c=13, h_a=12, U=30', s, 'Kathete b = h_a (Höhe zu a ist im rechtwinkligen Dreieck die Kathete b).');
  s = solveTriangle(0, 0, 5, 0, 0, 0, true, 4, 4, 0, 0, 0, 0, 6, 0, 0);
  checkBranchSolution(out, 'c=5, h_a=4, s=6', s, 3, 4, 5, 0, 0, 0);
  s = solveTriangle(0, 0, 0, 0, 0, 0, true, 4, 0, 3, 0, 0, 0, 0, 1, 2.5);
  checkBranchSolution(out, 'h_b=3, r=1, R=2.5', s, 3, 4, 5, 0, 0, 0);
  checkTraceContains(out, 'h_b=3, r=1, R=2.5', s, 'Kathete a = h_b (Höhe zu b ist im rechtwinkligen Dreieck die Kathete a).');
  s = solveTriangle(0, 0, 0, 0, 0, 0, true, 4, 4, 0, 0, 0, 12, 0, 0, 2.5);
  checkBranchSolution(out, 'h_a=4, U=12, R=2.5', s, 3, 4, 5, 0, 0, 0);
  report(g, 'X3: rechtwinklig c=13/h_a=12/U=30, c=5/h_a=4/s=6, h_b=3/r=1/R=2.5, h_a=4/U=12/R=2.5 gelöst (vorher Widerspruch)', out);

  // B6: rechtwinklig h_c nicht kleiner als die Kathete
  s = solveTriangle(3, 0, 0, 0, 0, 0, true, 4, 0, 0, 3.5, 0, 0, 0, 0, 0);
  const s6b = solveTriangle(0, 3, 0, 0, 0, 0, true, 4, 0, 0, 3.5, 0, 0, 0, 0, 0);
  g.check(s.message === 'Fehler: h_c muss kleiner als die Kathete a sein.' && s6b.message === 'Fehler: h_c muss kleiner als die Kathete b sein.', 'B6: rechtwinklig a=3 bzw. b=3, h_c=3.5: ' + s.message + ' / ' + s6b.message);

  // B3: abhängige Höhe (h_c = b·sin α): unendlich viele Dreiecke, kein entartetes „numerisches“ Ergebnis
  s = solveTriangle(0, 7, 0, 110 * D, 0, 0, false, 4, 0, 0, 7 * Math.sin(110 * D), 0, 0, 0, 0, 0);
  g.check(!s.success && textContains(s.message, 'nicht eindeutig'), 'B3: b=7, α=110°, h_c = b·sin α: ' + (s.success ? 'gelöst a=' + cstr(s.a) : s.message));

  // B7: F = r·s mit eigenem Schritt vor den Summe/Produkt-Schritten
  s = solveTriangle(0, 0, 7, 0, 0, 0, false, 4, 0, 0, 0, 0, 15, 0, 0.8660254, 0);
  const areaStep = s.success ? stepOf(s, 'Fläche F aus Inkreisradius r und Halbumfang s berechnet.') : null;
  g.check(areaStep && areaStep.symbolicFormula === 'F=r\\cdot s' && areaStep.substitutedFormula === 'F=\\text{0.8660254}\\cdot \\text{7.5}\\approx \\text{6.4952}' && titlesOf(s).indexOf(areaStep.title) < titlesOf(s).indexOf('Seite a aus Fläche F, Umfang U und Seite c berechnet.'),
    'B7: c=7, U=15, r=0.866: Schritt F = r·s = 0.866 · 7.5 = 6.4952 vor den Seiten');

  // B8: der widersprechende Schritt steht mit beiden Werten am Ende des Lösungswegs
  s = solveTriangle(3, 4, 5, 40 * D, 0, 0, false, 4, 0, 0, 0, 0, 0, 0, 0, 0);
  const lastStep = s.traceSteps.length ? s.traceSteps[s.traceSteps.length - 1] : null;
  g.check(!s.success && lastStep && lastStep.title === 'Seite c aus Höhe zu b und α berechnet.' && lastStep.symbolicFormula === 'c=\\frac{h_b}{\\sin(\\alpha)}' && lastStep.substitutedFormula === 'c=\\text{4.6672}\\neq \\text{5}',
    'B8: 3/4/5 mit α=40°: letzter Schritt „Seite c aus Höhe zu b und α“ mit c = 4.6672 ≠ 5');
  s = solveTriangle(3, 4, 5, 0, 0, 0, false, 2, 0, 0, 0, 0, 12.0001, 0, 0, 0);
  const lastPerimeter = s.traceSteps.length ? s.traceSteps[s.traceSteps.length - 1] : null;
  g.check(lastPerimeter && lastPerimeter.title === 'Umfang U aus den drei Seiten berechnet.' && lastPerimeter.substitutedFormula === 'U=\\text{12}\\neq \\text{12.0001}', 'B8: U = 12.0001 bei 2 Stellen: U = 12 ≠ 12.0001');

  // B2: numerische Lösung mit stumpfem Winkel ohne den arcsin-Vorschritt (arcsin liefert den spitzen)
  out = unit();
  for (const [name, solution] of [['a=6.129, r=0.75, R=3.6476', solveTriangle(6.129, 0, 0, 0, 0, 0, false, 4, 0, 0, 0, 0, 0, 0, 0.75, 3.6476)],
    ['c, h_b, r (α = 109.95°)', solveTriangle(0, 0, 1.2523674, 0, 0, 0, false, 4, 0, 1.1771968, 0, 0, 0, 0, 0.5496846, 0)]]) {
    if (!solution.success || solution.alternativeSolution === null) {
      out.push(name + ': keine zwei Lösungen');
      continue;
    }
    for (const sol of [solution, solution.alternativeSolution]) {
      for (const step of sol.traceSteps) {
        const angleName = step.title.split(' aus ')[0];
        const angleValue = { α: sol.alpha, β: sol.beta, γ: sol.gamma }[angleName];
        if (angleValue !== undefined && step.symbolicFormula.includes('\\arcsin') && angleValue > kPi / 2) out.push(name + ', Lösung ' + sol.solutionIndex + ': ' + step.title + ' bei stumpfem ' + angleName);
      }
    }
    const acute = [solution, solution.alternativeSolution].find((sol) => sol.alpha < kPi / 2);
    if (!acute || !acute.traceSteps.some((step) => /^α aus /.test(step.title))) out.push(name + ': arcsin-Schritt fehlt in der Lösung mit spitzem α');
  }
  report(g, 'B2: numerisch a=6.129/r=0.75/R=3.6476 und c/h_b/r: arcsin-Vorschritt nur in der Lösung mit spitzem Winkel', out);

  // B1: mehr als zwei Lösungen: Lösung 2 formverschieden, Hinweis auf die weiteren
  out = unit();
  const moreHint = 'Durch Vertauschen von b und c entstehen weitere Lösungen.';
  for (const [name, solution] of [['a=9.9, R=5, F=10', solveTriangle(9.9, 0, 0, 0, 0, 0, false, 4, 0, 0, 0, 10, 0, 0, 0, 5)],
    ['a=9.9, R=5, h_a=2', solveTriangle(9.9, 0, 0, 0, 0, 0, false, 4, 2, 0, 0, 0, 0, 0, 0, 5)],
    ['a=9.9, R=5, r=1', solveTriangle(9.9, 0, 0, 0, 0, 0, false, 4, 0, 0, 0, 0, 0, 0, 1, 5)]]) {
    const second = solution.success ? solution.alternativeSolution : null;
    if (second === null) {
      out.push(name + ': keine zweite Lösung');
      continue;
    }
    if (Math.abs(solution.alpha - Math.asin(0.99)) > 0.000001 || Math.abs(second.alpha - (kPi - Math.asin(0.99))) > 0.000001) out.push(name + ': α = ' + formatNumber(solution.alpha / D, 4) + '° / ' + formatNumber(second.alpha / D, 4) + '° statt 81.8904° / 98.1096°');
    if (!textContains(solution.ambiguousMessage, moreHint) || !textContains(second.ambiguousMessage, moreHint)) out.push(name + ': Hinweis fehlt: ' + solution.ambiguousMessage);
  }
  s = solveTriangle(5, 7, 0, 0, 0, 0, false, 4, 0, 0, 0, 0, 0, 0, 0, 4);
  if (textContains(s.ambiguousMessage, 'weitere')) out.push('a=5, b=7, R=4 (genau zwei Lösungen): ' + s.ambiguousMessage);
  report(g, 'B1: a=9.9, R=5 mit F=10, h_a=2 bzw. r=1: Lösung 2 mit α = 98.11°, Hinweis „' + moreHint + '“', out);

  // Englische Texte der neuen Meldungen und Schritte
  const before = isUsingSystemLanguage() ? '' : currentLanguage();
  setLanguage('en');
  const english = [['Fehler: h_c muss kleiner als die Kathete a sein.', 'Error: h_c must be smaller than leg a.'],
    ['Kathete b = h_a (Höhe zu a ist im rechtwinkligen Dreieck die Kathete b).', 'Leg b = h_a (in a right triangle the height to a is leg b).'],
    ['Zweite Lösung mit dem Supplementwinkel vorhanden. Durch Vertauschen von b und c entstehen weitere Lösungen.', 'Second solution with the supplementary angle available. Swapping b and c gives further solutions.'],
    ['Es gibt weitere passende Dreiecke; angezeigt werden zwei davon.', 'There are further matching triangles; two of them are shown.']];
  const wrong = english.filter(([de, en]) => auto(de) !== en).map(([de]) => de + ' → ' + auto(de));
  setLanguage(before);
  g.check(wrong.length === 0, 'Englische Meldungen und Schritte der Runde 3' + (wrong.length ? ' – ' + wrong.join(' | ') : ''));

  g.check(true, 'Laufzeit Runde 3: ' + formatNumber(now() - startMs, 1) + ' ms');
  return g;
}

// ---------------------------------------------------------------------------------------------
// TrigoSelfTest.RunInvariantFuzz (Kern-Runde 2)
// ---------------------------------------------------------------------------------------------

// Prüft eine gelieferte Lösung gegen alle Angaben (relativ 1e-5, Winkel 1e-5 rad); '' = passt.
function invariantInputIssues(solution, selected, values) {
  const actual = [solution.a, solution.b, solution.c, solution.alpha, solution.beta, solution.gamma, solution.heightA, solution.heightB, solution.heightC, solution.area, solution.perimeter, solution.semiperimeter, solution.inradius, solution.circumradius];
  const issues = { v: '' };
  for (let fieldIndex = 0; fieldIndex <= 13; fieldIndex++) {
    if (selected[fieldIndex]) {
      let tolerance = 0.00001 * Math.max(Math.abs(values[fieldIndex]), Math.abs(actual[fieldIndex]));
      if (fieldIndex >= 3 && fieldIndex <= 5) tolerance = 0.00001;
      if (!(Math.abs(values[fieldIndex] - actual[fieldIndex]) <= tolerance)) fuzzAppendIssue(issues, fuzzFieldName(fieldIndex) + ' gegeben ' + fuzzValueText(fieldIndex, values[fieldIndex]) + ', geloest ' + fuzzValueText(fieldIndex, actual[fieldIndex]));
    }
  }
  return issues.v;
}

// Gleiche Seiten mit gleicher Beschriftung wie das erzeugende Dreieck (relativ 1e-5)?
function invariantSameTriangle(solution, values) {
  const tolerance = 0.00001 * Math.max(values[0], Math.max(values[1], values[2]));
  return Math.abs(solution.a - values[0]) <= tolerance && Math.abs(solution.b - values[1]) <= tolerance && Math.abs(solution.c - values[2]) <= tolerance;
}

// Zufällige Dreiecke (spitz, stumpf, flach, rechtwinklig) mit festem Seed; je drei oder vier Angaben (rechtwinklig zwei
// oder drei) aus Seiten, Winkeln, Höhen, F, U, s, r und R. Geprüft: Jede gelieferte Lösung erfüllt alle Angaben, und
// bei Erfolg ist das erzeugende Dreieck Lösung 1 oder 2. Liefert der Kern zwei andere passende Dreiecke, lassen die
// Angaben mehr als zwei zu; der Fall zählt dann nicht zur Trefferquote. solver: nur Web, für Vorher/Nachher-Vergleiche.
export function runInvariantFuzz(caseCount = 400, seedValue = 20261129, minimumHitPercent = 0, solver = solveTriangle) {
  if (caseCount <= 0) caseCount = 400;
  if (seedValue <= 0) seedValue = 20261129;
  const seed = { v: BigInt(seedValue) };
  let successCount = 0;
  let failureCount = 0;
  let hitCount = 0;
  let missCount = 0;
  let moreThanTwoCount = 0;
  let invalidCount = 0;
  let secondSolutionCount = 0;
  let numericCount = 0;
  let totalMs = 0;
  let maxMs = 0;
  let maxMsCase = '';
  let misses = '';
  let invalids = '';
  let missLogCount = 0;
  let invalidLogCount = 0;

  for (let caseIndex = 1; caseIndex <= caseCount; caseIndex++) {
    const shape = caseIndex % 4;
    let alphaDegrees;
    let betaDegrees;
    let gammaDegrees;
    let isRightTriangle = false;
    if (shape === 0) {
      // spitz: alle Winkel zwischen 25° und 80°
      alphaDegrees = fuzzRange(seed, 25, 80);
      let betaMaximum = 155 - alphaDegrees;
      if (betaMaximum > 80) betaMaximum = 80;
      betaDegrees = fuzzRange(seed, Math.max(25, 100 - alphaDegrees), betaMaximum);
      gammaDegrees = 180 - alphaDegrees - betaDegrees;
    } else if (shape === 1 || shape === 2) {
      // stumpf (95° bis 150°) oder flach (150° bis 172°); der stumpfe Winkel an zufälliger Stelle
      let obtuseDegrees = fuzzRange(seed, 95, 150);
      if (shape === 2) obtuseDegrees = fuzzRange(seed, 150, 172);
      const firstDegrees = fuzzRange(seed, 2, 178 - obtuseDegrees);
      const secondDegrees = 180 - obtuseDegrees - firstDegrees;
      const position = fuzzPick(seed, 3);
      if (position === 0) {
        alphaDegrees = obtuseDegrees;
        betaDegrees = firstDegrees;
        gammaDegrees = secondDegrees;
      } else if (position === 1) {
        alphaDegrees = firstDegrees;
        betaDegrees = obtuseDegrees;
        gammaDegrees = secondDegrees;
      } else {
        alphaDegrees = firstDegrees;
        betaDegrees = secondDegrees;
        gammaDegrees = obtuseDegrees;
      }
    } else {
      // rechtwinklig (γ = 90°), jeder zweite Fall im rechtwinkligen Modus
      alphaDegrees = fuzzRange(seed, 10, 80);
      betaDegrees = 90 - alphaDegrees;
      gammaDegrees = 90;
      isRightTriangle = (fuzzPick(seed, 2) === 0);
    }

    const diameter = fuzzRange(seed, 2, 60);
    const baseAlpha = alphaDegrees * kPi / 180;
    const baseBeta = betaDegrees * kPi / 180;
    let baseGamma = kPi - baseAlpha - baseBeta;
    if (shape === 3) baseGamma = kPi / 2;
    const baseA = diameter * Math.sin(baseAlpha);
    const baseB = diameter * Math.sin(baseBeta);
    const baseC = diameter * Math.sin(baseGamma);
    const baseArea = 0.5 * baseA * baseB * Math.sin(baseGamma);
    const basePerimeter = baseA + baseB + baseC;
    const values = [baseA, baseB, baseC, baseAlpha, baseBeta, baseGamma, 2 * baseArea / baseA, 2 * baseArea / baseB, 2 * baseArea / baseC, baseArea, basePerimeter, basePerimeter / 2, baseArea / (basePerimeter / 2), diameter / 2];

    // Angaben: nie U und s zusammen, nie alle drei Winkel, rechtwinklig höchstens ein Winkel und nie γ
    const selected = new Array(14).fill(false);
    let wantedInputs = 3;
    if ((caseIndex % 3) === 0) wantedInputs = 4;
    if (isRightTriangle) wantedInputs = wantedInputs - 1;
    let selectedCount = 0;
    let angleCount = 0;
    for (let guard = 1; guard <= 200; guard++) {
      if (selectedCount >= wantedInputs) break;
      const fieldIndex = fuzzPick(seed, 14);
      let usable = !selected[fieldIndex];
      if (fieldIndex === 10 && selected[11]) usable = false;
      if (fieldIndex === 11 && selected[10]) usable = false;
      if (fieldIndex >= 3 && fieldIndex <= 5 && angleCount >= 2) usable = false;
      if (isRightTriangle && fieldIndex >= 3 && fieldIndex <= 5 && angleCount >= 1) usable = false;
      if (isRightTriangle && fieldIndex === 5) usable = false;
      if (usable) {
        selected[fieldIndex] = true;
        selectedCount = selectedCount + 1;
        if (fieldIndex >= 3 && fieldIndex <= 5) angleCount = angleCount + 1;
      }
    }
    const input = new Array(14).fill(0);
    for (let fieldIndex = 0; fieldIndex <= 13; fieldIndex++) {
      if (selected[fieldIndex]) input[fieldIndex] = values[fieldIndex];
    }

    const startMs = now();
    const solution = solver(input[0], input[1], input[2], input[3], input[4], input[5], isRightTriangle, 6, input[6], input[7], input[8], input[9], input[10], input[11], input[12], input[13]);
    const elapsedMs = now() - startMs;
    totalMs = totalMs + elapsedMs;
    if (elapsedMs > maxMs) {
      maxMs = elapsedMs;
      maxMsCase = '#' + caseIndex + ' ' + fuzzInputSummary(selected, values, isRightTriangle);
    }

    if (solution !== null && solution.success) {
      successCount = successCount + 1;
      if (textEquals(solution.caseName, 'Numerisch')) numericCount = numericCount + 1;
      const issues = { v: invariantInputIssues(solution, selected, values) };
      const secondSolution = solution.alternativeSolution;
      if (secondSolution !== null) {
        secondSolutionCount = secondSolutionCount + 1;
        const secondIssues = invariantInputIssues(secondSolution, selected, values);
        if (xTrim(secondIssues) !== '') fuzzAppendIssue(issues, 'Loesung 2: ' + secondIssues);
      }
      if (xTrim(issues.v) !== '') {
        invalidCount = invalidCount + 1;
        if (invalidLogCount < 12) {
          invalids = invalids + '- #' + caseIndex + ' ' + fuzzInputSummary(selected, values, isRightTriangle) + ': ' + issues.v + EOL;
          invalidLogCount = invalidLogCount + 1;
        }
      }
      let isHit = invariantSameTriangle(solution, values);
      if (!isHit && secondSolution !== null) isHit = invariantSameTriangle(secondSolution, values);
      if (isHit) {
        hitCount = hitCount + 1;
      } else if (secondSolution !== null) {
        moreThanTwoCount = moreThanTwoCount + 1;
      } else {
        missCount = missCount + 1;
        if (missLogCount < 12) {
          misses = misses + '- #' + caseIndex + ' ' + fuzzInputSummary(selected, values, isRightTriangle) + ' -> ' + solution.caseName + ' a=' + fuzzFormat(solution.a) + ', b=' + fuzzFormat(solution.b) + ', c=' + fuzzFormat(solution.c) + EOL;
          missLogCount = missLogCount + 1;
        }
      }
    } else {
      failureCount = failureCount + 1;
    }
  }

  const ratedCount = hitCount + missCount;
  let hitPercent = 100;
  if (ratedCount > 0) hitPercent = 100 * hitCount / ratedCount;
  const passed = (invalidCount === 0 && hitPercent >= minimumHitPercent);
  let output = 'TrigoBro Invarianten-Fuzz' + EOL;
  output = output + 'Seed: ' + seedValue + EOL;
  output = output + 'Faelle: ' + caseCount + EOL;
  output = output + 'Geloest: ' + successCount + ' (davon ' + secondSolutionCount + ' mit Loesung 2, ' + numericCount + ' numerisch), abgelehnt: ' + failureCount + EOL;
  output = output + 'Erzeugendes Dreieck unter Loesung 1/2: ' + hitCount + ' von ' + ratedCount + ' (' + formatNumber(hitPercent, 1) + ' %), verfehlt: ' + missCount + ', mehr als zwei Dreiecke: ' + moreThanTwoCount + EOL;
  output = output + 'Loesungen, die eine Angabe verletzen: ' + invalidCount + EOL;
  output = output + 'Zeit gesamt: ' + formatNumber(totalMs, 1) + ' ms, langsamster Fall: ' + formatNumber(maxMs, 1) + ' ms (' + maxMsCase + ')' + EOL;
  if (xTrim(invalids) !== '') output = output + 'Verletzte Angaben:' + EOL + invalids;
  if (xTrim(misses) !== '') output = output + 'Verfehlt:' + EOL + misses;
  if (passed) {
    output = output + 'ERGEBNIS: BESTANDEN';
  } else {
    output = output + 'ERGEBNIS: FEHLGESCHLAGEN';
  }
  return output;
}

// ---------------------------------------------------------------------------------------------
// Prüfrunde 05.12. (nur Web): entartete Umfangsangaben, Skalierung der Numerik, fehlende Zweitlösungen
// ---------------------------------------------------------------------------------------------

function runReviewRoundDecember() {
  const g = group('Kern: Prüfrunde 05.12. (Umfang, Skalierung, Zweitlösungen)');
  const D = kPi / 180;
  const sides = (s) => (s.success ? `a=${cstr(s.a)}, b=${cstr(s.b)}, c=${cstr(s.c)}` : s.message);
  const twoSolutions = (s, c1, c2, tolerance) => s.success && s.alternativeSolution !== null
    && [s.c, s.alternativeSolution.c].sort((x, y) => x - y).every((value, i) => Math.abs(value - [c1, c2].sort((x, y) => x - y)[i]) <= tolerance);
  const sideTooLarge = 'Fehler: Seite a ist für den Umfang zu gross. In jedem Dreieck gilt a < s.';

  // TB-1: a = 6, U = 12 heisst b + c = a – kein Dreieck, auch nicht numerisch oder rechtwinklig
  for (const [name, input] of [
    ['a=6, U=12, R=3.2', { a: 6, perimeter: 12, circumradius: 3.2 }],
    ['a=6, U=12, α=60°', { a: 6, perimeter: 12, alpha: 60 * D }],
    ['a=6, s=6, R=3.2', { a: 6, semiperimeter: 6, circumradius: 3.2 }],
    ['a=6, U=12, F=1', { a: 6, perimeter: 12, area: 1 }],
    ['rechtwinklig a=6, U=12', { a: 6, perimeter: 12, right: true }],
  ]) {
    const s = solve(input);
    g.check(!s.success && s.message === sideTooLarge, `TB-1: ${name} → ${sides(s)}`);
  }
  let s = solve({ b: 7, perimeter: 13, circumradius: 4 });
  g.check(!s.success && s.message === 'Fehler: Seite b ist für den Umfang zu gross. In jedem Dreieck gilt b < s.', `TB-1: b=7, U=13, R=4 → ${sides(s)}`);
  s = solve({ a: 6, perimeter: 12.001, circumradius: 3.2 });
  g.check(s.success && s.c > 0 && s.c < 0.01, `TB-1: a=6, U=12.001, R=3.2 bleibt lösbar (${sides(s)})`);
  s = solve({ a: 3, perimeter: 12, semiperimeter: 7, circumradius: 3 });
  g.check(!s.success && s.message === 'Fehler: Umfang U und Halbumfang s widersprechen sich. Es muss U = 2s gelten.', `TB-1: U=12, s=7 → ${sides(s)}`);
  s = solve({ a: 3, b: 4, c: 5, perimeter: 12, semiperimeter: 6 });
  g.check(s.success, `TB-1: 3/4/5 mit U=12 und s=6 bleibt lösbar (${sides(s)})`);

  // TB-3/TB-27: h_c + r + R in allen Grössenordnungen gleich (vorher bei 0.125/0.0604/0.5 „r und R …“)
  for (const scale of [1e-6, 1e-3, 1, 10, 1e3, 1e6]) {
    s = solve({ heightC: 0.125 * scale, inradius: 0.0604 * scale, circumradius: 0.5 * scale });
    const ok = s.success && s.alternativeSolution !== null && Math.abs(s.c / scale - 0.675654) < 1e-5
      && Math.abs(Math.min(s.a, s.b) / scale - 0.286814) < 1e-5 && Math.abs(Math.max(s.a, s.b) / scale - 0.435822) < 1e-5;
    g.check(ok, `TB-3: h_c=${cstr(0.125 * scale)}, r=${cstr(0.0604 * scale)}, R=${cstr(0.5 * scale)} → zwei Lösungen (${sides(s)})`);
  }
  // nur r und R: weiterhin die Meldung zu r und R; mit weiteren Angaben, die nicht passen, die neue Meldung
  s = solve({ inradius: 1, circumradius: 3 });
  g.check(!s.success && textContains(s.message, 'r und R'), `TB-3: nur r und R → ${s.message}`);

  // TB-4: zwei Seiten und r – beide Lösungen (c = 14.128 und c = 15.756)
  s = solve({ a: 1.4, b: 14.94, inradius: 0.5434 });
  g.check(twoSolutions(s, 14.128006, 15.756075, 1e-5), `TB-4: a=1.4, b=14.94, r=0.5434 → ${sides(s)} / ${s.alternativeSolution ? 'c=' + cstr(s.alternativeSolution.c) : 'keine 2. Lösung'}`);
  s = solve({ a: 5, b: 6, inradius: 1.2 });
  g.check(twoSolutions(s, 3.475900, 9.724100, 1e-5), `TB-4: a=5, b=6, r=1.2 → zwei Lösungen wie bisher`);

  // TB-27: Höhe und zwei Seiten bei 1e-6 wie bei 1 mit zwei Lösungen
  for (const scale of [1e-6, 1]) {
    s = solve({ a: 0.819 * scale, b: 0.957 * scale, heightC: 0.783 * scale });
    g.check(twoSolutions(s, 0.790386 * scale, 0.310086 * scale, 1e-5 * scale), `TB-27: a=${cstr(0.819 * scale)}, b=${cstr(0.957 * scale)}, h_c=${cstr(0.783 * scale)} → zwei Lösungen`);
  }
  // TB-27: Seite, Gegenwinkel und r bei 1e-6 (vorher „Die eingegebene Inkreisangabe passt nicht …“)
  for (const scale of [1e-6, 1e-3, 1]) {
    const a = 3 * scale;
    const r = 1 * scale;
    // 5/6/7: α = arccos(60/84), r = √216/9; Lösung 2 ist dasselbe Dreieck mit b und c getauscht
    s = solve({ a: 5 * scale, alpha: Math.acos(60 / 84), inradius: Math.sqrt(216) / 9 * scale });
    g.check(s.success && Math.abs(Math.min(s.b, s.c) - 6 * scale) <= 1e-9 * scale && Math.abs(Math.max(s.b, s.c) - 7 * scale) <= 1e-9 * scale,
      `TB-27: a=${cstr(5 * scale)}, α=44.415°, r=${cstr(Math.sqrt(216) / 9 * scale)} → ${sides(s)}`);
    s = solve({ a, b: 4 * scale, gamma: 90 * D, inradius: r });
    g.check(s.success && Math.abs(s.c - 5 * scale) <= 1e-9 * scale, `TB-27: a=${cstr(a)}, b=${cstr(4 * scale)}, γ=90°, r=${cstr(r)} → ${sides(s)}`);
  }

  // TB-2: kleine Werte mit genug gültigen Ziffern, nie „= 0“
  s = solve({ a: 0.003, b: 0.004, gamma: 60 * D, decimals: 3 });
  const cStep = s.success ? s.traceSteps[0].substitutedFormula : '';
  g.check(cStep === 'c=\\sqrt{\\text{0.003}^2+\\text{0.004}^2-2\\cdot \\text{0.003}\\cdot \\text{0.004}\\cdot\\cos(60^{\\circ})}\\approx \\text{0.00361}',
    'TB-2: a=0.003, b=0.004, γ=60°: c ≈ 0.00361 (' + cStep + ')');
  const tiny = derivedValueFormulaSteps(s, 3);
  g.check(tiny.length === 14 && tiny.every((step) => !/(?:=|\\approx )\\text\{0\}$/.test(step.substitutedFormula)), 'TB-2: Zusatzwerte (F, Fᵢ …) nie als 0');
  const results = resultFormulaSteps(s, 3, '46.102°', '73.898°', '60°', false);
  g.check(results[0].substitutedFormula === 'a=\\text{0.003}' && results[2].substitutedFormula === 'c=\\text{0.00361}'
    && results.every((step) => !step.substitutedFormula.includes('\\approx')), 'TB-2: Ergebnisraster mit a = 0.003, c = 0.00361, ohne ≈');
  s = solve({ a: 0.000003, b: 0.000004, c: 0.000005, decimals: 3 });
  g.check(s.success && s.traceSteps[0].substitutedFormula.includes('\\text{0.000004}^2+\\text{0.000005}^2-\\text{0.000003}^2'), 'TB-2: 0.000003/0.000004/0.000005 im Lösungsweg nicht als 0');

  // TB-11: Ergebnis mit „≈“, wenn gerundet; Zwischenwerte mit zwei Stellen mehr; Eingaben wie eingegeben
  s = solve({ a: 5, b: 7, alpha: 40 * D, decimals: 0 });
  const derived0 = derivedValueFormulaSteps(s, 0);
  const formulaOf = (title) => (derived0.find((step) => step.title === title) || {}).substitutedFormula || '';
  g.check(formulaOf('Umfang') === 'U=\\text{5}+\\text{7}+\\text{7.54}\\approx \\text{20}' && formulaOf('Inkreisdurchmesser') === 'd_i=2\\cdot \\text{1.74}\\approx \\text{3}',
    `TB-11: 0 Dezimalen: U = 5 + 7 + 7.54 ≈ 20, dᵢ = 2 · 1.74 ≈ 3 (${formulaOf('Umfang')}; ${formulaOf('Inkreisdurchmesser')})`);
  s = solve({ a: 3, b: 4, c: 5, decimals: 2 });
  g.check(s.traceSteps[2].substitutedFormula.endsWith(')=90^{\\circ}'), 'TB-11: exakt 90° bleibt „=“');
  s = solve({ a: 6, b: 8, alpha: 30.123456789 * D, decimals: 2 });
  g.check(s.success && s.traceSteps[0].substitutedFormula.includes('\\sin(30.123456789^{\\circ})'), 'TB-11: eingegebener Winkel 30.123456789° so, wie eingegeben');
  const markerSolutions = [solve({ a: 5, b: 7, alpha: 40 * D }), solve({ heightC: 0.125, inradius: 0.0604, circumradius: 0.5 }), solve({ area: 10, perimeter: 20, a: 6 }), solve({ a: 5, alpha: 40 * D, perimeter: 20 })];
  const leaked = markerSolutions.flatMap((solution) => [solution, solution.alternativeSolution].filter(Boolean))
    .flatMap((solution) => [solution.message, solution.steps, ...solution.traceSteps.flatMap((step) => [step.title, step.detail, step.symbolicFormula, step.substitutedFormula])])
    .filter((value) => /[\u0002\u0003]/.test(String(value)));
  g.check(leaked.length === 0, 'TB-11: keine unaufgelösten Zahlmarken im Lösungsweg' + (leaked.length ? ': ' + leaked[0] : ''));

  // TB-12: Bedingung der Zweitwinkel-Formel als Erklärung, nicht in der Formel
  const second = additionalFormulaSteps(solve({ a: 6, b: 8, alpha: 30 * D }), 4).find((step) => step.title === 'Zweiter möglicher Gegenwinkel');
  g.check(second && !second.substitutedFormula.includes('\\text{') && second.detail === 'Nur, wenn dadurch ein gültiger dritter Winkel bleibt.', 'TB-12: „nur, wenn …“ als Erklärung unter der Formel');

  // TB-5: Fläche/Höhe und zwei Seiten nahe 90°: beide Lösungen, solange sie sich in den angezeigten Stellen unterscheiden
  s = solve({ a: 8, b: 5, area: 19.99999 });
  g.check(twoSolutions(s, 9.429740, 9.438220, 1e-5) && s.traceSteps[0].substitutedFormula.includes('\\text{19.99999}'),
    `TB-5: a=8, b=5, F=19.99999 → c = 9.4297 / ${s.alternativeSolution ? cstr(s.alternativeSolution.c) : 'keine 2. Lösung'}, F wie eingegeben`);
  s = solve({ a: 8, b: 5, area: 19.99999, decimals: 0 });
  g.check(s.success && s.alternativeSolution === null, 'TB-5: mit 0 Dezimalen sind beide gleich (γ = 90°, c = 9): eine Lösung');
  s = solve({ a: 8, b: 5, area: 20 });
  g.check(s.success && s.alternativeSolution === null, 'TB-5: F = 20 (γ = 90° exakt): eine Lösung');
  s = solve({ a: 0.9999999, b: 0.8559447, heightC: 0.8559446 });
  g.check(twoSolutions(s, 0.517481, 0.516654, 1e-5), `TB-5: a=0.9999999, b=0.8559447, h_c=0.8559446 → zwei Lösungen (${sides(s)})`);

  // TB-20: klare Meldungen bei Über-/Unterlauf und bei extrem flachen Dreiecken
  const magnitude = 'Fehler: Die Zahlen sind zu gross oder zu klein, um genau zu rechnen. Wähle eine andere Einheit, damit die Werte näher bei 1 liegen.';
  for (const [name, input] of [['a=b=c=1e-300', { a: 1e-300, b: 1e-300, c: 1e-300 }], ['a=b=c=1e200', { a: 1e200, b: 1e200, c: 1e200 }]]) {
    s = solve(input);
    g.check(!s.success && s.message === magnitude, `TB-20: ${name} → ${s.message}`);
  }
  s = solve({ a: 3, b: 4, gamma: 0.0000001 * D });
  g.check(!s.success && s.message === 'Fehler: Das Dreieck ist zu flach, um seine Fläche genau zu berechnen (ein Winkel liegt unter etwa 0.001°).', `TB-20: a=3, b=4, γ=0.0000001° → ${s.message}`);
  s = solve({ a: 3e12, b: 4e12, c: 5e12, decimals: 3 });
  const bigResults = resultFormulaSteps(s, 3, '', '', '', false);
  const bigR = bigResults.find((step) => step.title === 'Umkreisradius R').substitutedFormula;
  g.check(bigR === "R=\\text{2'500'000'000'000}", 'TB-20: R bei 3e12/4e12/5e12 ohne Scheingenauigkeit (' + bigR + ')');

  // TB-21: Nadeldreiecke sind nicht rechtwinklig
  for (const input of [{ a: 5, b: 5, c: 0.00000001 }, { a: 1e15, b: 1e15, c: 1 }]) {
    s = solve(input);
    g.check(s.success && s.triangleKind === 'gleichschenklig, spitzwinklig', `TB-21: ${cstr(input.a)}/${cstr(input.b)}/${cstr(input.c)} → ${s.triangleKind}`);
  }
  s = solve({ a: 3, b: 4, c: 5 });
  g.check(s.triangleKind === 'ungleichseitig, rechtwinklig', 'TB-21: 3/4/5 bleibt rechtwinklig');

  // TB-22: Titel als Sätze mit Formelzeichen, ein Begriff für s, β₂ in der Winkelsumme der Lösung 2, Malpunkt vor cos
  const inputs = [
    { right: true, a: 3, area: 6 }, { right: true, c: 5, alpha: 30 * D }, { right: true, a: 5, beta: 40 * D }, { right: true, b: 5, beta: 40 * D },
    { right: true, a: 3, heightC: 2.4 }, { a: 5, b: 6, heightC: 4 }, { a: 5, b: 6, area: 12 }, { a: 5, circumradius: 4, beta: 30 * D },
    { a: 7, b: 6, c: 5 }, { a: 5, b: 7, alpha: 40 * D },
  ];
  const titles = [];
  const bareFunctions = [];
  for (const input of inputs) {
    s = solve({ ...input, decimals: 3 });
    for (const solution of [s, s.alternativeSolution].filter(Boolean)) {
      const steps = [...solution.traceSteps, ...derivedValueFormulaSteps(solution, 3), ...additionalFormulaSteps(solution, 3)];
      titles.push(...steps.map((step) => step.title));
      bareFunctions.push(...steps.filter((step) => /\\text\{[^{}]*\}\\(sin|cos|tan)\(/.test(step.substitutedFormula)).map((step) => step.title));
    }
  }
  const programStyle = titles.filter((title) => /=|Asin|\b(Alpha|Beta|Gamma)\b(?! mit)|Halber Umfang/.test(title) && !/^Winkel (Alpha|Beta|Gamma)$/.test(title));
  g.check(!programStyle.length && titles.includes('α über den Sinus aus a und c berechnet.') && titles.includes('β als Ergänzung von α zu 90° berechnet.')
    && titles.includes('Kathete b aus Hypotenuse c und α berechnet.') && titles.includes('α mit Kosinussatz aus drei Seiten berechnet.') && titles.includes('Halbumfang'),
  `TB-22: Titel als Sätze mit α/β/γ, „Halbumfang“ (${programStyle.length ? `noch: ${[...new Set(programStyle)].join(' | ')}` : `${titles.length} Titel geprüft`})`);
  g.check(!bareFunctions.length, `TB-22: Zahl und sin/cos/tan mit Malpunkt${bareFunctions.length ? ` – fehlt in: ${[...new Set(bareFunctions)].join(' | ')}` : ''}`);
  s = solve({ a: 5, b: 6, heightC: 4, decimals: 3 });
  const angleSum = (solution) => (solution.traceSteps.find((step) => /über Winkelsumme/.test(step.title)) || {}).symbolicFormula;
  g.check(angleSum(s) === '\\gamma=180^{\\circ}-\\alpha-\\beta' && angleSum(s.alternativeSolution) === '\\gamma=180^{\\circ}-\\alpha-\\beta_2',
    `TB-22: a=5, b=6, h_c=4: Lösung 2 rechnet γ = 180° − α − β₂ (${angleSum(s.alternativeSolution)})`);
  s = solve({ a: 5, circumradius: 4, beta: 30 * D, decimals: 3 });
  g.check(angleSum(s.alternativeSolution) === '\\gamma=180^{\\circ}-\\alpha_2-\\beta', `TB-22: a=5, R=4, β=30°: Lösung 2 rechnet γ = 180° − α₂ − β (${angleSum(s.alternativeSolution)})`);
  return g;
}

function runInvariantFuzzChecks() {
  const g = group('Kern: Invarianten-Fuzz (RunInvariantFuzz, Seed 20261129)');
  // wie in TrigoSelfTest.Run: 400 Fälle, mindestens 99 % Treffer
  const fuzzReport = runInvariantFuzz(400, 20261129, 99);
  const lines = fuzzReport.split(EOL);
  const summary = lines.filter((line) => /^(Geloest|Erzeugendes|Loesungen, die|Zeit gesamt)/.test(line)).join('; ');
  g.check(textContains(fuzzReport, 'ERGEBNIS: BESTANDEN'), 'RunInvariantFuzz(400, 20261129): ' + (textContains(fuzzReport, 'ERGEBNIS: BESTANDEN') ? summary : fuzzReport));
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
  g.check(s.steps === '  • α mit Kosinussatz aus drei Seiten berechnet.\n  • β mit Kosinussatz aus drei Seiten berechnet.\n  • γ mit Kosinussatz aus drei Seiten berechnet.', 'Textlösungsweg (steps) wie Desktop mit LF');
  g.check(s.traceSteps[0].substitutedFormula === '\\alpha=\\arccos\\left(\\frac{\\text{4}^2+\\text{5}^2-\\text{3}^2}{2\\cdot \\text{4}\\cdot \\text{5}}\\right)\\approx 36.87^{\\circ}', 'Eingesetzte Formel mit decimals=2');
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
  g.check(!conflict.success && conflict.message === 'Fehler: Die Angaben widersprechen sich bei Umfang U. Eingegeben ist U = 13, aus dem Schritt „Umfang U aus den drei Seiten berechnet.“ folgt U = 12.', 'Widerspruch mit Schritt und Werten: ' + conflict.message);
  const conflict2 = solve({ a: 3, b: 4, c: 5, area: 6.7857142857 });
  g.check(!conflict2.success && conflict2.message === 'Fehler: Die Angaben widersprechen sich bei Fläche F. Eingegeben ist F = 6.7857, aus dem Schritt „Fläche F mit Heron aus den drei Seiten berechnet.“ folgt F = 6.', 'Widerspruch mit den eingestellten Dezimalstellen: ' + conflict2.message);
  // Wie im Desktop bleibt der Propagationsschritt (α aus a und R) vor dem numerischen Schritt stehen.
  const numeric = solveTriangle(3, 0, 0, 0, 0, 0, false, 4, 0, 0, 0, 0, 0, 0, 1, 2.5);
  const numericStep = numeric.traceSteps.find((step) => step.title === 'Numerischer Lösungsweg.');
  g.check(numeric.success && numeric.caseName === 'Numerisch' && numeric.numericStartCount === 32 && numeric.numericEvaluationCount > 0 && numeric.traceSteps[0].title === 'α aus Seite a und Umkreisradius R berechnet.' && numericStep && numericStep.detail.startsWith('Zielwerte aus deinen Eingaben: a = 3, r = 1, R = 2.5.') && numericStep.detail.endsWith('Dieser Lauf: 32 Startversuche, ' + numeric.numericEvaluationCount + ' Fehlerprüfungen, ' + numeric.numericIterationCount + ' Verbesserungsrunden.'), 'Numerischer Lösungsweg mit Zählern und Erklärung (' + numeric.numericStartCount + ' Starts, ' + numeric.numericEvaluationCount + ' Prüfungen)');
  const right = solve({ a: 3, b: 4, right: true });
  const add = additionalFormulaSteps(right, 4);
  g.check(add[0].title === 'Rechter Winkel' && add.length === 12, 'Zusatzformeln rechtwinklig: ' + add.length + ' Schritte');
  const derived = derivedValueFormulaSteps(right, 3);
  g.check(derived.length === 14 && derived[10].substitutedFormula === 'U_i=2\\pi\\cdot \\text{1}\\approx \\text{6.283}', 'Zusatzwerte mit Kreisumfang');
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
    runPresentationChecks(),
    runRandomFuzzChecks(),
    runOwnFuzz(),
    runBranchScenarios(),
    runRoundThreeChecks(),
    runReviewRoundDecember(),
    runInvariantFuzzChecks(),
  ];
}
