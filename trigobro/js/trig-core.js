// TrigoBro Web – Rechenkern.
// 1:1-Port von TriangleSolver.xojo_code samt TriangleSolution.xojo_code und
// TriangleCalculationStep.xojo_code (TrigoBro 15.3.0, inkl. der Fixes vom 24.11.2026).
// Gleiche Routen und Reihenfolge, gleiche Toleranzen, gleiche deutschen Meldungen, Schritttitel
// und TeX-Formeln. Methoden stehen in derselben Reihenfolge wie in der Xojo-Datei.
//
// ByRef-Parameter: Xojo-ByRef wird mit kleinen Ref-Objekten ({ v }) nachgebildet. Ein Parameter
// mit Ref wird im Rumpf als `name.v` gelesen und geschrieben; Änderungen sind damit (wie in Xojo)
// sofort beim Aufrufer sichtbar, auch wenn eine Funktion danach mit False abbricht.
// ByVal-Parameter sind gewöhnliche Werte. Strings vergleicht Xojo ohne Gross-/Kleinschreibung
// (=, Select Case, Contains, NthField); dafür stehen textEquals/textContains/textNthField.
// Lange Parameterlisten sind gebündelt, ohne die Reihenfolge der Rechnung zu ändern:
// S = die 14 Werte als Refs (Propagation), G = gegebene Werte (ByVal), g = G + forceRight (Numerik).
// Zwei im Desktop wörtlich doppelte Blöcke (SSA-Abschluss, drei Validierungen) stehen in
// finishSsaSolutions bzw. validateAll.
import {
  piValue, valueIsFinite, relativeTolerance as trigoRelativeTolerance, triangleArea as trigoTriangleArea,
  circleArea, circleCircumference, cstr, cstrInt, EOL, xTrim, textEquals, textContains, textNthField,
} from './trig-math.js';
import { formatNumber, formatMeasure, formatExact, measurePlaces } from './angle.js';
import { relation } from '../shared/steps.js';

// ---------------------------------------------------------------------------------------------
// TriangleCalculationStep / TriangleSolution
// ---------------------------------------------------------------------------------------------

export class TriangleCalculationStep {
  constructor(title = '', symbolicFormula = '', substitutedFormula = '') {
    this.title = title;
    this.detail = '';
    this.symbolicFormula = symbolicFormula;
    this.substitutedFormula = substitutedFormula;
    this.themeClass = '';
    this.keyAttributes = '';
  }
}

export class TriangleSolution {
  constructor() {
    this.success = false;
    this.message = '';
    this.steps = '';
    this.caseName = '';
    this.ambiguousMessage = '';
    this.solutionIndex = 1;
    // Desktop: Lösung 1 hält Lösung 2 stark, der Rückweg ist ein WeakRef. Im Web genügt eine
    // gewöhnliche gegenseitige Referenz.
    this.alternativeSolution = null;
    this.a = 0;
    this.b = 0;
    this.c = 0;
    this.alpha = 0;
    this.beta = 0;
    this.gamma = 0;
    this.area = 0;
    this.perimeter = 0;
    this.semiperimeter = 0;
    this.heightA = 0;
    this.heightB = 0;
    this.heightC = 0;
    this.inradius = 0;
    this.circumradius = 0;
    this.triangleKind = '';
    this.numericCandidateCount = 0;
    this.numericEvaluationCount = 0;
    this.numericIterationCount = 0;
    this.numericStartCount = 0;
    this.traceSteps = [];
    // Nur Web: eingegebene Werte ({ lengths, angles }) für die Darstellung im Lösungsweg
    this.exactValues = null;
  }
}

// ---------------------------------------------------------------------------------------------
// Modulzustand (Xojo: Private Properties des Moduls)
// ---------------------------------------------------------------------------------------------

let activeDecimalPlaces = 4;
// Nur Web (Prüfrunde 05.12.): eingegebene Längen/Flächen und Winkel (Bogenmass) des laufenden Aufrufs; der
// Lösungsweg zeigt sie so, wie sie eingegeben wurden (resolveTraceText). traceApproximate: „≈“ vor einem Ergebnis,
// das die gezeigten Zahlen nicht genau ergeben (traceShownRelation; im Ergebnisraster aus).
let activeExactValues = [];
let activeExactAngles = [];
let traceApproximate = true;
let activeTraceSteps = [];
let numericSmoothResiduals = false;
// Eingaben des laufenden Solve-Aufrufs (0 = nicht eingegeben), für die Widerspruchsmeldungen
let activeGivenA = 0;
let activeGivenB = 0;
let activeGivenC = 0;
let activeGivenAlpha = 0;
let activeGivenBeta = 0;
let activeGivenGamma = 0;
let activeGivenArea = 0;
let activeGivenPerimeter = 0;
let activeGivenSemiperimeter = 0;
let activeGivenInradius = 0;
// Zweige der allgemeinen Route (SolveGeneralTriangle): obtuseSineAngle ('', 'α', 'β', 'γ') nimmt bei Höhe/Seite
// und Seite/Umkreisradius für diesen Winkel den stumpfen Wert 180° − arcsin; swapSumProductRoots gibt der ersten
// Summe/Produkt-Seite die kleinere Wurzel. sineChoiceAngles und sumProductChoice merken, wo ein Lauf zwei
// Werte zur Wahl hatte.
let obtuseSineAngle = '';
let sineChoiceAngles = '';
let sumProductChoice = false;
let swapSumProductRoots = false;

class Ref {
  constructor(value) {
    this.v = value;
  }
}
const ref = (value) => new Ref(value);

const sin = Math.sin;
const cos = Math.cos;
const tan = Math.tan;
const asin = Math.asin;
const atan2 = Math.atan2;
const sqrt = Math.sqrt;
const log = Math.log;
const exp = Math.exp;
const abs = Math.abs;
const max = Math.max;
const min = Math.min;
// Xojo x^2: genaue libm-pow liefert für Quadrate dasselbe wie x*x.
const sq = (value) => value * value;

// ---------------------------------------------------------------------------------------------
// Schritte und Grundformeln
// ---------------------------------------------------------------------------------------------

function addStep(steps, text, symbolicFormula = '', substitutedFormula = '', detail = '') {
  if (xTrim(steps.v) !== '') steps.v = steps.v + EOL;
  steps.v = steps.v + '  • ' + resolveTraceText(text);
  addTraceStep(text, symbolicFormula, substitutedFormula, detail);
}

function addTraceStep(titleText, symbolicText = '', substitutedText = '', detailText = '') {
  const title = resolveTraceText(titleText);
  const symbolicFormula = resolveTraceText(symbolicText);
  const substitutedFormula = resolveTraceText(substitutedText);
  const detail = resolveTraceText(detailText);
  const cleanTitle = xTrim(title);
  if (cleanTitle === '') return;

  if (activeTraceSteps.length - 1 >= 0) {
    const last = activeTraceSteps[activeTraceSteps.length - 1];
    if (textEquals(last.title, cleanTitle)) {
      if (xTrim(last.symbolicFormula) === '' && xTrim(symbolicFormula) !== '') last.symbolicFormula = symbolicFormula;
      if (xTrim(last.substitutedFormula) === '' && xTrim(substitutedFormula) !== '') last.substitutedFormula = substitutedFormula;
      if (xTrim(last.detail) === '' && xTrim(detail) !== '') last.detail = detail;
      return;
    }
  }

  const stepInfo = new TriangleCalculationStep();
  stepInfo.title = cleanTitle;
  stepInfo.detail = detail;
  stepInfo.symbolicFormula = symbolicFormula;
  stepInfo.substitutedFormula = substitutedFormula;
  activeTraceSteps.push(stepInfo);
}

// Nur Web (Prüfrunde 05.12., TB-22): In der zweiten Lösung über Höhe und Seite bzw. Seite und R heisst der stumpfe
// Winkel β₂ usw. (Schritt „zweite Lösung mit dem Supplementwinkel“); die allgemeine Formel der Winkelsumme nennt ihn
// dann auch so, wie der SsW-Weg
function supplementAngleTex(angleTex) {
  return activeTraceSteps.some((step) => String(step.symbolicFormula).startsWith(angleTex + '_2=')) ? angleTex + '_2' : angleTex;
}

function clampTrig(value) {
  if (value > 1) {
    return 1;
  } else if (value < -1) {
    return -1;
  } else {
    return value;
  }
}

function angleFromSides(oppositeSide, adjacentSide1, adjacentSide2) {
  if (!valueIsFinite(oppositeSide) || !valueIsFinite(adjacentSide1) || !valueIsFinite(adjacentSide2)) return 0;
  if (oppositeSide <= 0 || adjacentSide1 <= 0 || adjacentSide2 <= 0) return 0;

  const scale = max(oppositeSide, max(adjacentSide1, adjacentSide2));
  const oppositeScaled = oppositeSide / scale;
  const adjacent1Scaled = adjacentSide1 / scale;
  const adjacent2Scaled = adjacentSide2 / scale;

  // ATan2(2F, bc*cos(A)) bleibt für sehr kleine Winkel und nahe Pi stabil (Kahan-Heron für F,
  // Differenz zweier Quadrate faktorisiert).
  const scaledArea = trigoTriangleArea(oppositeScaled, adjacent1Scaled, adjacent2Scaled);
  if (scaledArea <= 0) return 0;

  const largerAdjacent = max(adjacent1Scaled, adjacent2Scaled);
  const smallerAdjacent = min(adjacent1Scaled, adjacent2Scaled);
  const sineNumerator = 2 * scaledArea;
  const cosineNumerator = ((largerAdjacent - oppositeScaled) * (largerAdjacent + oppositeScaled) + smallerAdjacent * smallerAdjacent) / 2;
  if (!valueIsFinite(sineNumerator) || !valueIsFinite(cosineNumerator)) return 0;

  const result = atan2(sineNumerator, cosineNumerator);
  if (!valueIsFinite(result) || result <= 0 || result >= piValue()) return 0;
  return result;
}

function areaSineRatio(areaValue, firstSide, secondSide) {
  if (!valueIsFinite(areaValue) || !valueIsFinite(firstSide) || !valueIsFinite(secondSide)) return 0;
  if (areaValue <= 0 || firstSide <= 0 || secondSide <= 0) return 0;

  // 2F/(ab) ohne das potentiell überlaufende Produkt a*b; bei Unterlauf logarithmisch.
  const largerSide = max(firstSide, secondSide);
  const smallerSide = min(firstSide, secondSide);
  const halfRatio = (areaValue / largerSide) / smallerSide;
  if (valueIsFinite(halfRatio) && halfRatio > 0) {
    if (halfRatio > 1) return 2;
    const directResult = 2 * halfRatio;
    if (valueIsFinite(directResult)) return directResult;
  }

  const logarithmicRatio = log(areaValue) - log(largerSide) - log(smallerSide) + log(2);
  if (!valueIsFinite(logarithmicRatio)) return 0;
  if (logarithmicRatio > log(2)) return 2;

  const result = exp(logarithmicRatio);
  if (!valueIsFinite(result)) return 0;
  return result;
}

function stableHalfProduct(firstValue, secondValue) {
  if (!valueIsFinite(firstValue) || !valueIsFinite(secondValue)) return 0;
  if (firstValue <= 0 || secondValue <= 0) return 0;

  // Halbieren des grösseren Faktors vor der Multiplikation vermeidet einen Überlauf.
  const largerValue = max(firstValue, secondValue);
  const smallerValue = min(firstValue, secondValue);
  const result = (largerValue / 2) * smallerValue;
  if (!valueIsFinite(result) || result <= 0) return 0;
  return result;
}

function stableSqrtTwiceQuotient(numerator, denominator) {
  if (!valueIsFinite(numerator) || !valueIsFinite(denominator)) return 0;
  if (numerator <= 0 || denominator <= 0) return 0;

  // sqrt(2*numerator/denominator) im Logarithmusraum.
  const logarithmicResult = (log(2) + log(numerator) - log(denominator)) / 2;
  if (!valueIsFinite(logarithmicResult)) return 0;
  const result = exp(logarithmicResult);
  if (!valueIsFinite(result) || result <= 0) return 0;
  return result;
}

function stableTwiceQuotient(numerator, denominator) {
  if (!valueIsFinite(numerator) || !valueIsFinite(denominator)) return 0;
  if (numerator <= 0 || denominator <= 0) return 0;

  const halfDenominator = denominator / 2;
  let result;
  if (halfDenominator > 0) {
    result = numerator / halfDenominator;
  } else {
    result = (numerator / denominator) * 2;
  }
  if (!valueIsFinite(result) || result <= 0) return 0;
  return result;
}

function sideFromIncludedAngle(firstSide, secondSide, includedAngle) {
  if (!valueIsFinite(firstSide) || !valueIsFinite(secondSide) || !valueIsFinite(includedAngle)) return 0;
  if (firstSide <= 0 || secondSide <= 0 || includedAngle <= 0 || includedAngle >= piValue()) return 0;

  const scale = max(firstSide, secondSide);
  const firstScaled = firstSide / scale;
  const secondScaled = secondSide / scale;
  const halfSine = sin(includedAngle / 2);
  const radicand = sq(firstScaled - secondScaled) + 4 * firstScaled * secondScaled * sq(halfSine);
  if (radicand <= 0 || !valueIsFinite(radicand)) return 0;

  const result = scale * sqrt(radicand);
  if (!valueIsFinite(result)) return 0;
  return result;
}

function stableHypotenuse(firstLeg, secondLeg) {
  if (!valueIsFinite(firstLeg) || !valueIsFinite(secondLeg)) return 0;
  if (firstLeg <= 0 || secondLeg <= 0) return 0;

  const scale = max(firstLeg, secondLeg);
  const result = scale * sqrt(sq(firstLeg / scale) + sq(secondLeg / scale));
  if (!valueIsFinite(result)) return 0;
  return result;
}

function stableSquarePlusProductRoot(squareValue, firstFactor, secondFactor, multiplier) {
  if (!valueIsFinite(squareValue) || !valueIsFinite(firstFactor) || !valueIsFinite(secondFactor) || !valueIsFinite(multiplier)) return 0;
  if (squareValue < 0 || firstFactor < 0 || secondFactor < 0 || multiplier < 0) return 0;

  // sqrt(x^2 + m*y*z), ohne x^2 und m*y*z direkt zu bilden.
  let productRoot = sqrt(firstFactor) * sqrt(secondFactor);
  productRoot = productRoot * sqrt(multiplier);
  if (!valueIsFinite(productRoot)) return 0;

  const scale = max(squareValue, productRoot);
  if (scale === 0) return 0;
  const result = scale * sqrt(sq(squareValue / scale) + sq(productRoot / scale));
  if (!valueIsFinite(result)) return 0;
  return result;
}

function stableRightLeg(hypotenuse, knownLeg) {
  if (!valueIsFinite(hypotenuse) || !valueIsFinite(knownLeg)) return 0;
  if (hypotenuse <= 0 || knownLeg <= 0 || knownLeg >= hypotenuse) return 0;

  const ratio = knownLeg / hypotenuse;
  const radicand = (1 - ratio) * (1 + ratio);
  if (radicand <= 0) return 0;

  const result = hypotenuse * sqrt(radicand);
  if (!valueIsFinite(result)) return 0;
  return result;
}

// ---------------------------------------------------------------------------------------------
// Ableitungsregeln (Propagation)
// ---------------------------------------------------------------------------------------------

// ByRef: a, b, c, steps, message
function applyHeightDerivedSides(a, b, c, alpha, beta, gamma, heightA, heightB, heightC, steps, message) {
  message.v = '';

  if (heightA > 0) {
    if (beta > 0) {
      if (!setDerivedSide(c, heightA / sin(beta), 'c', 'Seite c aus Höhe zu a und β berechnet.', steps, message)) return false;
    }
    if (gamma > 0) {
      if (!setDerivedSide(b, heightA / sin(gamma), 'b', 'Seite b aus Höhe zu a und γ berechnet.', steps, message)) return false;
    }
  }

  if (heightB > 0) {
    if (alpha > 0) {
      if (!setDerivedSide(c, heightB / sin(alpha), 'c', 'Seite c aus Höhe zu b und α berechnet.', steps, message)) return false;
    }
    if (gamma > 0) {
      if (!setDerivedSide(a, heightB / sin(gamma), 'a', 'Seite a aus Höhe zu b und γ berechnet.', steps, message)) return false;
    }
  }

  if (heightC > 0) {
    if (alpha > 0) {
      if (!setDerivedSide(b, heightC / sin(alpha), 'b', 'Seite b aus Höhe zu c und α berechnet.', steps, message)) return false;
    }
    if (beta > 0) {
      if (!setDerivedSide(a, heightC / sin(beta), 'a', 'Seite a aus Höhe zu c und β berechnet.', steps, message)) return false;
    }
  }

  return true;
}

// ByRef: angleValue, ambiguous, steps, message
function setDerivedAngleFromHeightRatio(angleValue, otherAngle1, otherAngle2, heightValue, sideValue, angleName, angleFormula, heightName, sideName, ambiguous, steps, message) {
  if (heightValue <= 0 || sideValue <= 0) return true;

  const kPi = piValue();
  const raw = heightValue / sideValue;
  if (raw > 1 + relativeTolerance(1)) {
    message.v = 'Fehler: ' + heightName + ' ist grösser als Seite ' + sideName + '; daraus kann kein gültiger Winkel ' + angleName + ' entstehen.';
    return false;
  }

  if (angleValue.v > 0) {
    if (abs(sin(angleValue.v) - raw) > relativeTolerance(1)) {
      message.v = 'Fehler: ' + heightName + ' und Seite ' + sideName + ' passen nicht zum Winkel ' + angleName + '.';
      return false;
    }
    return true;
  }

  const primaryAngle = asin(clampTrig(raw));
  const secondaryAngle = kPi - primaryAngle;
  let chosenAngle = primaryAngle;
  let sineChoice = false;

  if (otherAngle1 > 0 && otherAngle2 > 0) {
    const remainingAngle = kPi - otherAngle1 - otherAngle2;
    if (remainingAngle <= 0 || remainingAngle >= kPi || abs(sin(remainingAngle) - raw) > relativeTolerance(1)) {
      message.v = 'Fehler: ' + heightName + ', Seite ' + sideName + ' und die zwei bekannten Winkel ergeben kein gültiges Dreieck.';
      return false;
    }

    angleValue.v = remainingAngle;
    addStep(steps, angleName + ' als letzter Winkel aus Winkelsumme und ' + heightName + ' / ' + sideName + ' bestätigt.', angleFormula + '=180^{\\circ}-\\left(\\text{zwei bekannte Winkel}\\right),\\quad\\sin(' + angleFormula + ')=\\frac{' + heightName + '}{' + sideName + '}', angleFormula + '=180^{\\circ}-' + traceAngleTex(otherAngle1) + '-' + traceAngleTex(otherAngle2) + '=' + traceAngleTex(remainingAngle));
    return true;
  }

  if (otherAngle1 > 0 || otherAngle2 > 0) {
    const otherSum = otherAngle1 + otherAngle2;
    const primaryValid = (otherSum + primaryAngle < kPi);
    const secondaryValid = (otherSum + secondaryAngle < kPi);
    if ((!primaryValid) && secondaryValid) chosenAngle = secondaryAngle;
    if ((!primaryValid) && (!secondaryValid)) {
      message.v = 'Fehler: ' + heightName + ', Seite ' + sideName + ' und die bekannten Winkel ergeben kein gültiges Dreieck.';
      return false;
    }
    if (primaryValid && secondaryValid && supplementAngleVisible(raw)) sineChoice = true;
  } else if (supplementAngleVisible(raw)) {
    sineChoice = true;
  }

  if (sineChoice) {
    if (!textContains(sineChoiceAngles, angleName)) sineChoiceAngles = sineChoiceAngles + angleName;
    if (xTrim(ambiguous.v) === '') ambiguous.v = 'Zweite Lösung möglich, weil Höhe und Seite über den Sinus zwei Winkel liefern können.';
    // Zweig mit stumpfem Winkel: arcsin liefert den spitzen, der Supplementwinkel hat denselben Sinus.
    if (textEquals(obtuseSineAngle, angleName)) {
      angleValue.v = secondaryAngle;
      addStep(steps, angleName + ' aus ' + heightName + ' und Seite ' + sideName + ' berechnet.', angleFormula + '=\\arcsin\\left(\\frac{' + heightName + '}{' + sideName + '}\\right)', angleFormula + '=\\arcsin\\left(\\frac{' + traceSideTex(heightValue) + '}{' + traceSideTex(sideValue) + '}\\right)=' + traceAngleTex(primaryAngle));
      addStep(steps, 'Höhe und Seite: zweite Lösung mit dem Supplementwinkel.', angleFormula + '_2=180^{\\circ}-' + angleFormula, angleFormula + '_2=180^{\\circ}-' + traceAngleTex(primaryAngle) + '=' + traceAngleTex(secondaryAngle));
      return true;
    }
  }

  angleValue.v = chosenAngle;
  addStep(steps, angleName + ' aus ' + heightName + ' und Seite ' + sideName + ' berechnet.', angleFormula + '=\\arcsin\\left(\\frac{' + heightName + '}{' + sideName + '}\\right)', angleFormula + '=\\arcsin\\left(\\frac{' + traceSideTex(heightValue) + '}{' + traceSideTex(sideValue) + '}\\right)=' + traceAngleTex(chosenAngle));
  return true;
}

// ByRef: alpha, beta, gamma, ambiguous, steps, message
function applyHeightAngleRelations(alpha, beta, gamma, a, b, c, heightA, heightB, heightC, ambiguous, steps, message) {
  // Sind alle Seiten bekannt, sind die Winkel eindeutig und stabil über SSS bestimmbar.
  if (a > 0 && b > 0 && c > 0) return true;

  if (!setDerivedAngleFromHeightRatio(beta, alpha.v, gamma.v, heightA, c, 'β', '\\beta', 'h_a', 'c', ambiguous, steps, message)) return false;
  if (!setDerivedAngleFromHeightRatio(gamma, alpha.v, beta.v, heightA, b, 'γ', '\\gamma', 'h_a', 'b', ambiguous, steps, message)) return false;
  if (!setDerivedAngleFromHeightRatio(alpha, beta.v, gamma.v, heightB, c, 'α', '\\alpha', 'h_b', 'c', ambiguous, steps, message)) return false;
  if (!setDerivedAngleFromHeightRatio(gamma, alpha.v, beta.v, heightB, a, 'γ', '\\gamma', 'h_b', 'a', ambiguous, steps, message)) return false;
  if (!setDerivedAngleFromHeightRatio(alpha, beta.v, gamma.v, heightC, b, 'α', '\\alpha', 'h_c', 'b', ambiguous, steps, message)) return false;
  if (!setDerivedAngleFromHeightRatio(beta, alpha.v, gamma.v, heightC, a, 'β', '\\beta', 'h_c', 'a', ambiguous, steps, message)) return false;

  return true;
}

// ByRef: heightA, heightB, heightC, steps
function applyAreaDerivedHeights(areaInput, a, b, c, heightA, heightB, heightC, steps) {
  if (areaInput <= 0) return true;

  if (a > 0 && heightA.v === 0) {
    heightA.v = stableTwiceQuotient(areaInput, a);
    if (heightA.v <= 0) return false;
    addStep(steps, 'Höhe zu a aus Fläche F und Seite a berechnet.');
  }
  if (b > 0 && heightB.v === 0) {
    heightB.v = stableTwiceQuotient(areaInput, b);
    if (heightB.v <= 0) return false;
    addStep(steps, 'Höhe zu b aus Fläche F und Seite b berechnet.');
  }
  if (c > 0 && heightC.v === 0) {
    heightC.v = stableTwiceQuotient(areaInput, c);
    if (heightC.v <= 0) return false;
    addStep(steps, 'Höhe zu c aus Fläche F und Seite c berechnet.');
  }

  return true;
}

// Nur Web (Prüfrunde 05.12., TB-5): Ein Sinuswert knapp unter 1 liefert zwei Winkel nahe 90°. Die zweite Lösung
// fiel früher schon ab sin > 1 − 1e-6 weg (|γ − 90°| < 0.08°), auch wenn sie sich in den angezeigten Stellen
// unterschied. Jetzt nur noch, wenn beide Winkel (bzw. die Seiten dazu) gleich angezeigt würden.
function supplementAngleVisible(sineValue) {
  if (!(sineValue < 1)) return false;
  if (sineValue < 1 - relativeTolerance(1)) return true;
  const primaryDegrees = asin(clampTrig(sineValue)) * 180 / piValue();
  return formatMeasure(primaryDegrees, activeDecimalPlaces) !== formatMeasure(180 - primaryDegrees, activeDecimalPlaces);
}

function supplementSolutionVisible(sineValue, firstSide, secondSide) {
  if (supplementAngleVisible(sineValue)) return true;
  if (!(sineValue < 1)) return false;
  const primaryAngle = asin(clampTrig(sineValue));
  return formatMeasure(sideFromIncludedAngle(firstSide, secondSide, primaryAngle), activeDecimalPlaces)
    !== formatMeasure(sideFromIncludedAngle(firstSide, secondSide, piValue() - primaryAngle), activeDecimalPlaces);
}

// ByRef: a, b, c, alpha, beta, gamma, steps, message, ambiguous, alternativeSolution
function applyAreaWithTwoSides(a, b, c, alpha, beta, gamma, areaInput, steps, message, ambiguous, alternativeSolution) {
  const kPi = piValue();
  if (areaInput <= 0) return true;

  if (b.v > 0 && c.v > 0 && a.v === 0 && alpha.v === 0) {
    const rawAlpha = areaSineRatio(areaInput, b.v, c.v);
    if (rawAlpha > 1 + relativeTolerance(1)) {
      message.v = 'Fehler: Fläche F ist für die Seiten b und c zu gross.';
      return false;
    }
    alpha.v = asin(clampTrig(rawAlpha));
    addStep(steps, 'α aus Fläche F und den Seiten b, c berechnet.', '\\alpha=\\arcsin\\left(\\frac{2F}{bc}\\right)', '\\alpha=\\arcsin\\left(\\frac{2\\cdot ' + traceSideTex(areaInput) + '}{' + traceSideTex(b.v) + '\\cdot ' + traceSideTex(c.v) + '}\\right)=' + traceAngleTex(alpha.v));
    if (supplementSolutionVisible(rawAlpha, b.v, c.v)) {
      const alpha2 = kPi - alpha.v;
      const a2 = sideFromIncludedAngle(b.v, c.v, alpha2);
      const beta2 = angleFromSides(b.v, a2, c.v);
      const gamma2 = angleFromSides(c.v, a2, b.v);
      if (isTriangleInequalityValid(a2, b.v, c.v)) {
        // Die zweite Lösung bekommt eigene Schritte; danach wird der Trace wieder auf den
        // Stand der ersten Lösung gekürzt.
        const alternativeTraceBase = activeTraceSteps.length - 1;
        const alternativeSteps = ref(steps.v);
        addStep(alternativeSteps, 'Fläche und zwei Seiten: zweite Lösung mit dem Supplementwinkel.', '\\alpha_2=180^{\\circ}-\\alpha', '\\alpha_2=180^{\\circ}-' + traceAngleTex(alpha.v) + '=' + traceAngleTex(alpha2));
        addStep(alternativeSteps, 'Seite a mit Kosinussatz aus b, c und α berechnet.', 'a=\\sqrt{b^2+c^2-2bc\\cos(\\alpha_2)}', 'a=\\sqrt{' + traceSideTex(b.v) + '^2+' + traceSideTex(c.v) + '^2-2\\cdot ' + traceSideTex(b.v) + '\\cdot ' + traceSideTex(c.v) + '\\cdot\\cos(' + traceAngleTex(alpha2) + ')}=' + traceSideTex(a2));
        const traceAlpha = ref(alpha2);
        const traceBeta = ref(0);
        const traceGamma = ref(0);
        computeAnglesFromSides(traceAlpha, traceBeta, traceGamma, a2, b.v, c.v, alternativeSteps, true);
        alternativeSolution.v = success(a2, b.v, c.v, alpha2, beta2, gamma2, 'Propagation', alternativeSteps.v, 'Dies ist die zweite mögliche Lösung aus Fläche und zwei Seiten.');
        trimActiveTraceSteps(alternativeTraceBase);
        alternativeSolution.v.solutionIndex = 2;
        if (alternativeSolution.v.success && xTrim(ambiguous.v) === '') ambiguous.v = 'Zweite Lösung aus Fläche und zwei Seiten vorhanden.';
      }
    }
  }

  if (a.v > 0 && c.v > 0 && b.v === 0 && beta.v === 0) {
    const rawBeta = areaSineRatio(areaInput, a.v, c.v);
    if (rawBeta > 1 + relativeTolerance(1)) {
      message.v = 'Fehler: Fläche F ist für die Seiten a und c zu gross.';
      return false;
    }
    beta.v = asin(clampTrig(rawBeta));
    addStep(steps, 'β aus Fläche F und den Seiten a, c berechnet.', '\\beta=\\arcsin\\left(\\frac{2F}{ac}\\right)', '\\beta=\\arcsin\\left(\\frac{2\\cdot ' + traceSideTex(areaInput) + '}{' + traceSideTex(a.v) + '\\cdot ' + traceSideTex(c.v) + '}\\right)=' + traceAngleTex(beta.v));
    if (supplementSolutionVisible(rawBeta, a.v, c.v)) {
      const beta2 = kPi - beta.v;
      const b2 = sideFromIncludedAngle(a.v, c.v, beta2);
      const alpha2 = angleFromSides(a.v, b2, c.v);
      const gamma2 = angleFromSides(c.v, a.v, b2);
      if (isTriangleInequalityValid(a.v, b2, c.v)) {
        const alternativeTraceBase = activeTraceSteps.length - 1;
        const alternativeSteps = ref(steps.v);
        addStep(alternativeSteps, 'Fläche und zwei Seiten: zweite Lösung mit dem Supplementwinkel.', '\\beta_2=180^{\\circ}-\\beta', '\\beta_2=180^{\\circ}-' + traceAngleTex(beta.v) + '=' + traceAngleTex(beta2));
        addStep(alternativeSteps, 'Seite b mit Kosinussatz aus a, c und β berechnet.', 'b=\\sqrt{a^2+c^2-2ac\\cos(\\beta_2)}', 'b=\\sqrt{' + traceSideTex(a.v) + '^2+' + traceSideTex(c.v) + '^2-2\\cdot ' + traceSideTex(a.v) + '\\cdot ' + traceSideTex(c.v) + '\\cdot\\cos(' + traceAngleTex(beta2) + ')}=' + traceSideTex(b2));
        const traceAlpha = ref(0);
        const traceBeta = ref(beta2);
        const traceGamma = ref(0);
        computeAnglesFromSides(traceAlpha, traceBeta, traceGamma, a.v, b2, c.v, alternativeSteps, true);
        alternativeSolution.v = success(a.v, b2, c.v, alpha2, beta2, gamma2, 'Propagation', alternativeSteps.v, 'Dies ist die zweite mögliche Lösung aus Fläche und zwei Seiten.');
        trimActiveTraceSteps(alternativeTraceBase);
        alternativeSolution.v.solutionIndex = 2;
        if (alternativeSolution.v.success && xTrim(ambiguous.v) === '') ambiguous.v = 'Zweite Lösung aus Fläche und zwei Seiten vorhanden.';
      }
    }
  }

  if (a.v > 0 && b.v > 0 && c.v === 0 && gamma.v === 0) {
    const rawGamma = areaSineRatio(areaInput, a.v, b.v);
    if (rawGamma > 1 + relativeTolerance(1)) {
      message.v = 'Fehler: Fläche F ist für die Seiten a und b zu gross.';
      return false;
    }
    gamma.v = asin(clampTrig(rawGamma));
    addStep(steps, 'γ aus Fläche F und den Seiten a, b berechnet.', '\\gamma=\\arcsin\\left(\\frac{2F}{ab}\\right)', '\\gamma=\\arcsin\\left(\\frac{2\\cdot ' + traceSideTex(areaInput) + '}{' + traceSideTex(a.v) + '\\cdot ' + traceSideTex(b.v) + '}\\right)=' + traceAngleTex(gamma.v));
    if (supplementSolutionVisible(rawGamma, a.v, b.v)) {
      const gamma2 = kPi - gamma.v;
      const c2 = sideFromIncludedAngle(a.v, b.v, gamma2);
      const alpha2 = angleFromSides(a.v, b.v, c2);
      const beta2 = angleFromSides(b.v, a.v, c2);
      if (isTriangleInequalityValid(a.v, b.v, c2)) {
        const alternativeTraceBase = activeTraceSteps.length - 1;
        const alternativeSteps = ref(steps.v);
        addStep(alternativeSteps, 'Fläche und zwei Seiten: zweite Lösung mit dem Supplementwinkel.', '\\gamma_2=180^{\\circ}-\\gamma', '\\gamma_2=180^{\\circ}-' + traceAngleTex(gamma.v) + '=' + traceAngleTex(gamma2));
        addStep(alternativeSteps, 'Seite c mit Kosinussatz aus a, b und γ berechnet.', 'c=\\sqrt{a^2+b^2-2ab\\cos(\\gamma_2)}', 'c=\\sqrt{' + traceSideTex(a.v) + '^2+' + traceSideTex(b.v) + '^2-2\\cdot ' + traceSideTex(a.v) + '\\cdot ' + traceSideTex(b.v) + '\\cdot\\cos(' + traceAngleTex(gamma2) + ')}=' + traceSideTex(c2));
        const traceAlpha = ref(0);
        const traceBeta = ref(0);
        const traceGamma = ref(gamma2);
        computeAnglesFromSides(traceAlpha, traceBeta, traceGamma, a.v, b.v, c2, alternativeSteps, true);
        alternativeSolution.v = success(a.v, b.v, c2, alpha2, beta2, gamma2, 'Propagation', alternativeSteps.v, 'Dies ist die zweite mögliche Lösung aus Fläche und zwei Seiten.');
        trimActiveTraceSteps(alternativeTraceBase);
        alternativeSolution.v.solutionIndex = 2;
        if (alternativeSolution.v.success && xTrim(ambiguous.v) === '') ambiguous.v = 'Zweite Lösung aus Fläche und zwei Seiten vorhanden.';
      }
    }
  }

  return true;
}

// ByRef: a, b, c, steps, message
function applyPerimeterDerivedSide(a, b, c, perimeterInput, semiperimeterInput, steps, message) {
  let perimeter = perimeterInput;
  if (perimeter === 0 && semiperimeterInput > 0) perimeter = 2 * semiperimeterInput;
  if (perimeter <= 0) return true;

  if (a.v > 0 && b.v > 0 && c.v === 0) {
    if (!setDerivedSide(c, perimeter - a.v - b.v, 'c', 'Seite c aus Umfang U und den Seiten a, b berechnet.', steps, message)) return false;
  } else if (a.v > 0 && c.v > 0 && b.v === 0) {
    if (!setDerivedSide(b, perimeter - a.v - c.v, 'b', 'Seite b aus Umfang U und den Seiten a, c berechnet.', steps, message)) return false;
  } else if (b.v > 0 && c.v > 0 && a.v === 0) {
    if (!setDerivedSide(a, perimeter - b.v - c.v, 'a', 'Seite a aus Umfang U und den Seiten b, c berechnet.', steps, message)) return false;
  }

  return true;
}

// ByRef: angleValue, steps, message
function setDerivedAngle(angleValue, derivedValue, angleName, stepText, steps, message) {
  const kPi = piValue();
  if (!valueIsFinite(derivedValue) || derivedValue <= 0 || derivedValue >= kPi) {
    message.v = 'Fehler: Die Angaben ergeben keinen gültigen Winkel ' + angleName + '.';
    return false;
  }

  if (angleValue.v > 0) {
    if (abs(angleValue.v - derivedValue) > angleTolerance(kPi)) {
      message.v = 'Fehler: Die Angaben widersprechen sich bei Winkel ' + angleName + '. ' + conflictKnownText(angleName) + angleName + ' = ' + conflictNumber(angleValue.v * 180 / kPi, derivedValue * 180 / kPi) + '°, aus dem Schritt „' + stepText + '“ folgt ' + angleName + ' = ' + conflictNumber(derivedValue * 180 / kPi, angleValue.v * 180 / kPi) + '°.';
      let angleSymbol = '\\alpha';
      if (textEquals(angleName, 'β')) angleSymbol = '\\beta';
      if (textEquals(angleName, 'γ')) angleSymbol = '\\gamma';
      addConflictStep(steps, stepText, angleSymbol, conflictNumber(derivedValue * 180 / kPi, angleValue.v * 180 / kPi) + '^{\\circ}', conflictNumber(angleValue.v * 180 / kPi, derivedValue * 180 / kPi) + '^{\\circ}');
      return false;
    }
    return true;
  }

  angleValue.v = derivedValue;
  addStep(steps, stepText);
  return true;
}

// ByRef: steps. sumProductSymbolic/-Substituted: Herleitung von S und P durch den Aufrufer ('' = nur die Werte).
function addSumProductSideStep(steps, sideName, sideValue, sumValue, productValue, usePlusRoot, stepText, sumProductSymbolic, sumProductSubstituted) {
  let title;
  let rootSign = '-';
  if (usePlusRoot) rootSign = '+';

  if (textContains(stepText, ' aus ')) {
    title = 'Seite ' + sideName + ' aus ' + textNthField(stepText, ' aus ', 2);
  } else {
    title = 'Seite ' + sideName + ' berechnet.';
  }

  let symbolicFormula = sideName + '=\\frac{S' + rootSign + '\\sqrt{S^2-4P}}{2}';
  if (xTrim(sumProductSymbolic) !== '') symbolicFormula = symbolicFormula + ',\\quad ' + sumProductSymbolic;
  let derivation = 'S=' + traceSideTex(sumValue) + ',\\quad P=' + traceSideTex(productValue);
  if (xTrim(sumProductSubstituted) !== '') derivation = sumProductSubstituted;
  const substitutedFormula = derivation + ',\\quad ' + sideName + '=\\frac{' + traceSideTex(sumValue) + rootSign + '\\sqrt{' + traceSideTex(sumValue) + '^2-4\\cdot ' + traceSideTex(productValue) + '}}{2}=' + traceSideTex(sideValue);
  addStep(steps, title, symbolicFormula, substitutedFormula);
}

// ByRef: steps. Wie addSumProductSideStep, mit P = 2F (darum S² − 8F); sumSymbolic/-Substituted: Herleitung von S.
function addSumAreaSideStep(steps, sideName, sideValue, sumValue, areaValue, usePlusRoot, stepText, sumSymbolic, sumSubstituted) {
  let title;
  let rootSign = '-';
  if (usePlusRoot) rootSign = '+';

  if (textContains(stepText, ' aus ')) {
    title = 'Seite ' + sideName + ' aus ' + textNthField(stepText, ' aus ', 2);
  } else {
    title = 'Seite ' + sideName + ' berechnet.';
  }

  let symbolicFormula = sideName + '=\\frac{S' + rootSign + '\\sqrt{S^2-8F}}{2}';
  if (xTrim(sumSymbolic) !== '') symbolicFormula = symbolicFormula + ',\\quad ' + sumSymbolic;
  let derivation = 'S=' + traceSideTex(sumValue);
  if (xTrim(sumSubstituted) !== '') derivation = sumSubstituted;
  const substitutedFormula = derivation + ',\\quad F=' + traceSideTex(areaValue) + ',\\quad ' + sideName + '=\\frac{' + traceSideTex(sumValue) + rootSign + '\\sqrt{' + traceSideTex(sumValue) + '^2-8\\cdot ' + traceSideTex(areaValue) + '}}{2}=' + traceSideTex(sideValue);
  addStep(steps, title, symbolicFormula, substitutedFormula);
}

// ByRef: steps. Schritt vor dem Abbruch, wenn S² − 4P (bzw. S² − 8F) negativ ist und es darum keine reellen Seiten
// gibt; mit der Herleitung von S und P wie in den Seitenschritten.
function addSumProductCheckStep(steps, title, sumValue, productValue, productFactor, productSymbol, sumProductSymbolic, sumProductSubstituted) {
  const discriminant = sq(sumValue) - productFactor * productValue;
  const discriminantSymbol = 'S^2-' + cstrInt(productFactor) + productSymbol;
  let symbolicFormula = discriminantSymbol + '<0';
  if (xTrim(sumProductSymbolic) !== '') symbolicFormula = symbolicFormula + ',\\quad ' + sumProductSymbolic;
  let derivation = 'S=' + traceSideTex(sumValue) + ',\\quad ' + productSymbol + '=' + traceSideTex(productValue);
  if (xTrim(sumProductSubstituted) !== '') derivation = sumProductSubstituted;
  const substitutedFormula = derivation + ',\\quad ' + discriminantSymbol + '=' + traceSideTex(sumValue) + '^2-' + cstrInt(productFactor) + '\\cdot ' + traceSideTex(productValue) + '=\\text{' + conflictNumber(discriminant, 0) + '}<0';
  addStep(steps, title, symbolicFormula, substitutedFormula);
}

// Herleitung von Summe S und Produkt P der zwei gesuchten Seiten für die Summe/Produkt-Schritte, je Route.
// ByRef: symbolicFormula, substitutedFormula.
// Fläche F, Umfang U und Seite k: s = U/2, S = U − k, P = s(s − k) + F² / (s(s − k))
function areaPerimeterSideSumProductTex(knownName, knownValue, areaValue, perimeter, sumValue, productValue, symbolicFormula, substitutedFormula) {
  const semiperimeter = perimeter / 2;
  symbolicFormula.v = 's=\\frac{U}{2},\\quad S=U-' + knownName + ',\\quad P=s(s-' + knownName + ')+\\frac{F^2}{s(s-' + knownName + ')}';
  substitutedFormula.v = 's=\\frac{' + traceSideTex(perimeter) + '}{2}=' + traceSideTex(semiperimeter) + ',\\quad S=' + traceSideTex(perimeter) + '-' + traceSideTex(knownValue) + '=' + traceSideTex(sumValue) + ',\\quad P=' + traceSideTex(semiperimeter) + '\\cdot ' + traceSideTex(semiperimeter - knownValue) + '+\\frac{' + traceSideTex(areaValue) + '^2}{' + traceSideTex(semiperimeter) + '\\cdot ' + traceSideTex(semiperimeter - knownValue) + '}=' + traceSideTex(productValue);
}

// ByRef: symbolicFormula, substitutedFormula. Fläche F, Seite k und Gegenwinkel θ: P = 2F / sin θ,
// S = √(k² + 2P(1 + cos θ))
function areaOppositeAngleSumProductTex(knownName, knownValue, angleFormula, angleValue, areaValue, sumValue, productValue, symbolicFormula, substitutedFormula) {
  symbolicFormula.v = 'P=\\frac{2F}{\\sin(' + angleFormula + ')},\\quad S=\\sqrt{' + knownName + '^2+2P(1+\\cos(' + angleFormula + '))}';
  substitutedFormula.v = 'P=\\frac{2\\cdot ' + traceSideTex(areaValue) + '}{\\sin(' + traceAngleTex(angleValue) + ')}=' + traceSideTex(productValue) + ',\\quad S=\\sqrt{' + traceSideTex(knownValue) + '^2+2\\cdot ' + traceSideTex(productValue) + '(1+\\cos(' + traceAngleTex(angleValue) + '))}=' + traceSideTex(sumValue);
}

// ByRef: symbolicFormula, substitutedFormula. Fläche F, Umfang U und eingeschlossener Winkel θ: P = 2F / sin θ,
// S = (U² + 2P(1 + cos θ)) / (2U)
function areaPerimeterAngleSumProductTex(angleFormula, angleValue, areaValue, perimeter, sumValue, productValue, symbolicFormula, substitutedFormula) {
  symbolicFormula.v = 'P=\\frac{2F}{\\sin(' + angleFormula + ')},\\quad S=\\frac{U^2+2P(1+\\cos(' + angleFormula + '))}{2U}';
  substitutedFormula.v = 'P=\\frac{2\\cdot ' + traceSideTex(areaValue) + '}{\\sin(' + traceAngleTex(angleValue) + ')}=' + traceSideTex(productValue) + ',\\quad S=\\frac{' + traceSideTex(perimeter) + '^2+2\\cdot ' + traceSideTex(productValue) + '(1+\\cos(' + traceAngleTex(angleValue) + '))}{2\\cdot ' + traceSideTex(perimeter) + '}=' + traceSideTex(sumValue);
}

// ByRef: symbolicFormula, substitutedFormula. Umfang U, Seite k und Gegenwinkel θ: S = U − k,
// P = (S² − k²) / (2(1 + cos θ))
function perimeterOppositeAngleSumProductTex(knownName, knownValue, angleFormula, angleValue, perimeter, sumValue, productValue, symbolicFormula, substitutedFormula) {
  symbolicFormula.v = 'S=U-' + knownName + ',\\quad P=\\frac{S^2-' + knownName + '^2}{2(1+\\cos(' + angleFormula + '))}';
  substitutedFormula.v = 'S=' + traceSideTex(perimeter) + '-' + traceSideTex(knownValue) + '=' + traceSideTex(sumValue) + ',\\quad P=\\frac{' + traceSideTex(sumValue) + '^2-' + traceSideTex(knownValue) + '^2}{2(1+\\cos(' + traceAngleTex(angleValue) + '))}=' + traceSideTex(productValue);
}

// ByRef: firstSide, secondSide, ambiguous, steps, message
function setTwoDerivedSidesFromSumProduct(firstSide, secondSide, sumValue, productValue, firstName, secondName, stepText, ambiguousText, ambiguous, steps, message, sumProductSymbolic, sumProductSubstituted) {
  if (!valueIsFinite(sumValue) || !valueIsFinite(productValue) || sumValue <= 0 || productValue <= 0) {
    message.v = 'Fehler: Die Angaben ergeben keine gültigen Seiten ' + firstName + ' und ' + secondName + '.';
    return false;
  }

  let normalizedProduct = (productValue / sumValue) / sumValue;
  if (!valueIsFinite(normalizedProduct) || normalizedProduct > 0.25 + relativeTolerance(0.25)) {
    if (valueIsFinite(normalizedProduct)) addSumProductCheckStep(steps, 'Summe S und Produkt P der Seiten ' + firstName + ' und ' + secondName + ' geprüft.', sumValue, productValue, 4, 'P', sumProductSymbolic, sumProductSubstituted);
    message.v = 'Fehler: Die Angaben ergeben keine reellen Seiten ' + firstName + ' und ' + secondName + '.';
    return false;
  }
  if (normalizedProduct > 0.25) normalizedProduct = 0.25;

  const root = sumValue * sqrt(1 - 4 * normalizedProduct);
  let firstValue = (sumValue + root) / 2;
  let secondValue = productValue / firstValue;
  // Zweig mit vertauschten Wurzeln: die erste Seite bekommt (S − √(S² − 4P))/2.
  const rootChoice = (root > relativeTolerance(sumValue));
  let firstUsesPlusRoot = true;
  if (rootChoice && swapSumProductRoots) {
    const largerRoot = firstValue;
    firstValue = secondValue;
    secondValue = largerRoot;
    firstUsesPlusRoot = false;
  }
  if (!valueIsFinite(root) || !valueIsFinite(firstValue) || !valueIsFinite(secondValue) || firstValue <= 0 || secondValue <= 0) {
    message.v = 'Fehler: Die Angaben ergeben keine darstellbaren Seiten ' + firstName + ' und ' + secondName + '.';
    return false;
  }

  const needsFirst = (firstSide.v === 0);
  const needsSecond = (secondSide.v === 0);
  if (!setDerivedSide(firstSide, firstValue, firstName, stepText, steps, message, false)) return false;
  if (!setDerivedSide(secondSide, secondValue, secondName, stepText, steps, message, false)) return false;
  if (needsFirst) addSumProductSideStep(steps, firstName, firstSide.v, sumValue, productValue, firstUsesPlusRoot, stepText, sumProductSymbolic, sumProductSubstituted);
  if (needsSecond) addSumProductSideStep(steps, secondName, secondSide.v, sumValue, productValue, !firstUsesPlusRoot, stepText, sumProductSymbolic, sumProductSubstituted);

  if (rootChoice) {
    sumProductChoice = true;
    if (xTrim(ambiguous.v) === '') ambiguous.v = ambiguousText;
  }
  return true;
}

// ByRef: a, b, c, ambiguous, steps, message
function applyAreaPerimeterSideRelations(a, b, c, areaInput, perimeterInput, semiperimeterInput, ambiguous, steps, message) {
  let perimeter = perimeterInput;
  if (perimeter === 0 && semiperimeterInput > 0) perimeter = 2 * semiperimeterInput;
  if (areaInput <= 0 || perimeter <= 0) return true;

  const s = perimeter / 2;

  if (a.v > 0 && b.v === 0 && c.v === 0) {
    if (s <= a.v) {
      message.v = 'Fehler: Seite a ist für den Umfang zu gross.';
      return false;
    }
    const sumBC = perimeter - a.v;
    const q = sq(areaInput) / (s * (s - a.v));
    const productBC = q + sq(s) - a.v * s;
    const derivationSymbolic = ref('');
    const derivationSubstituted = ref('');
    areaPerimeterSideSumProductTex('a', a.v, areaInput, perimeter, sumBC, productBC, derivationSymbolic, derivationSubstituted);
    return setTwoDerivedSidesFromSumProduct(b, c, sumBC, productBC, 'b', 'c', 'Seiten b und c aus Fläche F, Umfang U und Seite a berechnet.', 'Zweite Lösung durch Vertauschen von b und c möglich.', ambiguous, steps, message, derivationSymbolic.v, derivationSubstituted.v);
  }

  if (b.v > 0 && a.v === 0 && c.v === 0) {
    if (s <= b.v) {
      message.v = 'Fehler: Seite b ist für den Umfang zu gross.';
      return false;
    }
    const sumAC = perimeter - b.v;
    const q = sq(areaInput) / (s * (s - b.v));
    const productAC = q + sq(s) - b.v * s;
    const derivationSymbolic = ref('');
    const derivationSubstituted = ref('');
    areaPerimeterSideSumProductTex('b', b.v, areaInput, perimeter, sumAC, productAC, derivationSymbolic, derivationSubstituted);
    return setTwoDerivedSidesFromSumProduct(a, c, sumAC, productAC, 'a', 'c', 'Seiten a und c aus Fläche F, Umfang U und Seite b berechnet.', 'Zweite Lösung durch Vertauschen von a und c möglich.', ambiguous, steps, message, derivationSymbolic.v, derivationSubstituted.v);
  }

  if (c.v > 0 && a.v === 0 && b.v === 0) {
    if (s <= c.v) {
      message.v = 'Fehler: Seite c ist für den Umfang zu gross.';
      return false;
    }
    const sumAB = perimeter - c.v;
    const q = sq(areaInput) / (s * (s - c.v));
    const productAB = q + sq(s) - c.v * s;
    const derivationSymbolic = ref('');
    const derivationSubstituted = ref('');
    areaPerimeterSideSumProductTex('c', c.v, areaInput, perimeter, sumAB, productAB, derivationSymbolic, derivationSubstituted);
    return setTwoDerivedSidesFromSumProduct(a, b, sumAB, productAB, 'a', 'b', 'Seiten a und b aus Fläche F, Umfang U und Seite c berechnet.', 'Zweite Lösung durch Vertauschen von a und b möglich.', ambiguous, steps, message, derivationSymbolic.v, derivationSubstituted.v);
  }

  return true;
}

// ByRef: a, b, c, ambiguous, steps, message
function applyAreaOppositeAngleRelations(a, b, c, alpha, beta, gamma, areaInput, ambiguous, steps, message) {
  if (areaInput <= 0) return true;

  if (a.v > 0 && alpha > 0 && b.v === 0 && c.v === 0) {
    const sinAlpha = sin(alpha);
    if (sinAlpha <= 0) {
      message.v = 'Fehler: Fläche F, Seite a und α ergeben kein gültiges Dreieck.';
      return false;
    }
    const productBC = 2 * areaInput / sinAlpha;
    const sumSquaredBC = sq(a.v) + 2 * productBC * (1 + cos(alpha));
    if (sumSquaredBC <= 0) {
      message.v = 'Fehler: Fläche F, Seite a und α ergeben keine gültigen Seiten b und c.';
      return false;
    }
    const derivationSymbolic = ref('');
    const derivationSubstituted = ref('');
    areaOppositeAngleSumProductTex('a', a.v, '\\alpha', alpha, areaInput, sqrt(sumSquaredBC), productBC, derivationSymbolic, derivationSubstituted);
    return setTwoDerivedSidesFromSumProduct(b, c, sqrt(sumSquaredBC), productBC, 'b', 'c', 'Seiten b und c aus Fläche F, Seite a und α berechnet.', 'Zweite Lösung durch Vertauschen von b und c möglich.', ambiguous, steps, message, derivationSymbolic.v, derivationSubstituted.v);
  }

  if (b.v > 0 && beta > 0 && a.v === 0 && c.v === 0) {
    const sinBeta = sin(beta);
    if (sinBeta <= 0) {
      message.v = 'Fehler: Fläche F, Seite b und β ergeben kein gültiges Dreieck.';
      return false;
    }
    const productAC = 2 * areaInput / sinBeta;
    const sumSquaredAC = sq(b.v) + 2 * productAC * (1 + cos(beta));
    if (sumSquaredAC <= 0) {
      message.v = 'Fehler: Fläche F, Seite b und β ergeben keine gültigen Seiten a und c.';
      return false;
    }
    const derivationSymbolic = ref('');
    const derivationSubstituted = ref('');
    areaOppositeAngleSumProductTex('b', b.v, '\\beta', beta, areaInput, sqrt(sumSquaredAC), productAC, derivationSymbolic, derivationSubstituted);
    return setTwoDerivedSidesFromSumProduct(a, c, sqrt(sumSquaredAC), productAC, 'a', 'c', 'Seiten a und c aus Fläche F, Seite b und β berechnet.', 'Zweite Lösung durch Vertauschen von a und c möglich.', ambiguous, steps, message, derivationSymbolic.v, derivationSubstituted.v);
  }

  if (c.v > 0 && gamma > 0 && a.v === 0 && b.v === 0) {
    const sinGamma = sin(gamma);
    if (sinGamma <= 0) {
      message.v = 'Fehler: Fläche F, Seite c und γ ergeben kein gültiges Dreieck.';
      return false;
    }
    const productAB = 2 * areaInput / sinGamma;
    const sumSquaredAB = sq(c.v) + 2 * productAB * (1 + cos(gamma));
    if (sumSquaredAB <= 0) {
      message.v = 'Fehler: Fläche F, Seite c und γ ergeben keine gültigen Seiten a und b.';
      return false;
    }
    const derivationSymbolic = ref('');
    const derivationSubstituted = ref('');
    areaOppositeAngleSumProductTex('c', c.v, '\\gamma', gamma, areaInput, sqrt(sumSquaredAB), productAB, derivationSymbolic, derivationSubstituted);
    return setTwoDerivedSidesFromSumProduct(a, b, sqrt(sumSquaredAB), productAB, 'a', 'b', 'Seiten a und b aus Fläche F, Seite c und γ berechnet.', 'Zweite Lösung durch Vertauschen von a und b möglich.', ambiguous, steps, message, derivationSymbolic.v, derivationSubstituted.v);
  }

  return true;
}

// ByRef: oppositeSide, firstAdjacentSide, secondAdjacentSide, ambiguous, steps, message
function setSidesFromAreaPerimeterIncludedAngle(oppositeSide, firstAdjacentSide, secondAdjacentSide, areaInput, perimeter, angleValue, oppositeName, firstAdjacentName, secondAdjacentName, angleName, angleFormula, ambiguous, steps, message) {
  const sinAngle = sin(angleValue);
  if (sinAngle <= relativeTolerance(1)) {
    message.v = 'Fehler: Fläche F, Umfang U und Winkel ' + angleName + ' ergeben kein gültiges Dreieck.';
    return false;
  }

  const productAdjacent = 2 * areaInput / sinAngle;
  const sumAdjacent = (sq(perimeter) + 2 * productAdjacent * (1 + cos(angleValue))) / (2 * perimeter);
  const derivedOpposite = perimeter - sumAdjacent;
  if (sumAdjacent <= 0 || productAdjacent <= 0 || derivedOpposite <= 0) {
    message.v = 'Fehler: Fläche F, Umfang U und Winkel ' + angleName + ' ergeben keine gültigen Seiten.';
    return false;
  }

  const needsOpposite = (oppositeSide.v === 0);
  const derivationSymbolic = ref('');
  const derivationSubstituted = ref('');
  areaPerimeterAngleSumProductTex(angleFormula, angleValue, areaInput, perimeter, sumAdjacent, productAdjacent, derivationSymbolic, derivationSubstituted);
  if (!setTwoDerivedSidesFromSumProduct(firstAdjacentSide, secondAdjacentSide, sumAdjacent, productAdjacent, firstAdjacentName, secondAdjacentName, 'Seiten ' + firstAdjacentName + ' und ' + secondAdjacentName + ' aus Fläche F, Umfang U und Winkel ' + angleName + ' berechnet.', 'Zweite Lösung durch Vertauschen von ' + firstAdjacentName + ' und ' + secondAdjacentName + ' möglich.', ambiguous, steps, message, derivationSymbolic.v, derivationSubstituted.v)) return false;
  if (!setDerivedSide(oppositeSide, derivedOpposite, oppositeName, 'Seite ' + oppositeName + ' aus Umfang U und den Seiten ' + firstAdjacentName + ', ' + secondAdjacentName + ' berechnet.', steps, message, false)) return false;

  if (needsOpposite) addStep(steps, 'Seite ' + oppositeName + ' aus Fläche F, Umfang U und Winkel ' + angleName + ' berechnet.', oppositeName + '=U-(' + firstAdjacentName + '+' + secondAdjacentName + ')', oppositeName + '=' + traceSideTex(perimeter) + '-(' + traceSideTex(firstAdjacentSide.v) + '+' + traceSideTex(secondAdjacentSide.v) + ')=' + traceSideTex(oppositeSide.v));
  return true;
}

// ByRef: a, b, c, ambiguous, steps, message
function applyAreaPerimeterAngleRelations(a, b, c, alpha, beta, gamma, areaInput, perimeterInput, semiperimeterInput, ambiguous, steps, message) {
  let perimeter = perimeterInput;
  if (perimeter === 0 && semiperimeterInput > 0) perimeter = 2 * semiperimeterInput;
  if (areaInput <= 0 || perimeter <= 0) return true;

  if (alpha > 0 && b.v === 0 && c.v === 0) {
    return setSidesFromAreaPerimeterIncludedAngle(a, b, c, areaInput, perimeter, alpha, 'a', 'b', 'c', 'α', '\\alpha', ambiguous, steps, message);
  }
  if (beta > 0 && a.v === 0 && c.v === 0) {
    return setSidesFromAreaPerimeterIncludedAngle(b, a, c, areaInput, perimeter, beta, 'b', 'a', 'c', 'β', '\\beta', ambiguous, steps, message);
  }
  if (gamma > 0 && a.v === 0 && b.v === 0) {
    return setSidesFromAreaPerimeterIncludedAngle(c, a, b, areaInput, perimeter, gamma, 'c', 'a', 'b', 'γ', '\\gamma', ambiguous, steps, message);
  }

  return true;
}

// ByRef: a, b, c, ambiguous, steps, message
function applyInradiusPerimeterSideRelations(a, b, c, areaInput, inradiusInput, perimeterInput, semiperimeterInput, ambiguous, steps, message) {
  let perimeter = perimeterInput;
  if (perimeter === 0 && semiperimeterInput > 0) perimeter = 2 * semiperimeterInput;
  if (inradiusInput <= 0 || perimeter <= 0) return true;

  const areaFromInradius = inradiusInput * perimeter / 2;
  // F = r·s steht in der Herleitung des Produkts P der zwei gesuchten Seiten; ist F noch unbekannt, bekommt die
  // Fläche hier ihren eigenen Schritt (die Route rechnet nur mit genau einer bekannten Seite).
  const knownSides = (a.v > 0 ? 1 : 0) + (b.v > 0 ? 1 : 0) + (c.v > 0 ? 1 : 0);
  if (areaInput === 0 && knownSides === 1) addStep(steps, 'Fläche F aus Inkreisradius r und Halbumfang s berechnet.', 'F=r\\cdot s', 'F=' + traceSideTex(inradiusInput) + '\\cdot ' + traceSideTex(perimeter / 2) + '=' + traceSideTex(areaFromInradius));
  return applyAreaPerimeterSideRelations(a, b, c, areaFromInradius, perimeter, perimeter / 2, ambiguous, steps, message);
}

// ByRef: oppositeSide, otherAdjacentSide, steps, message
function setSidesFromPerimeterIncludedAngle(oppositeSide, otherAdjacentSide, knownAdjacentSide, perimeter, angleValue, oppositeName, otherAdjacentName, knownAdjacentName, angleName, angleFormula, stepText, steps, message) {
  const sideSum = perimeter - knownAdjacentSide;
  if (sideSum <= 0) {
    message.v = 'Fehler: Umfang U ist für Seite ' + knownAdjacentName + ' zu klein.';
    return false;
  }

  const denominator = 2 * (sideSum - knownAdjacentSide * cos(angleValue));
  if (abs(denominator) <= relativeTolerance(max(sideSum, knownAdjacentSide))) {
    message.v = 'Fehler: Umfang U, Seite ' + knownAdjacentName + ' und Winkel ' + angleName + ' ergeben kein gültiges Dreieck.';
    return false;
  }

  const derivedAdjacent = (sq(sideSum) - sq(knownAdjacentSide)) / denominator;
  const derivedOpposite = sideSum - derivedAdjacent;
  if (derivedAdjacent <= 0 || derivedOpposite <= 0) {
    message.v = 'Fehler: Umfang U, Seite ' + knownAdjacentName + ' und Winkel ' + angleName + ' ergeben keine gültigen Seiten.';
    return false;
  }

  const needsOpposite = (oppositeSide.v === 0);
  const needsAdjacent = (otherAdjacentSide.v === 0);
  if (!setDerivedSide(otherAdjacentSide, derivedAdjacent, otherAdjacentName, stepText, steps, message, false)) return false;
  if (!setDerivedSide(oppositeSide, derivedOpposite, oppositeName, stepText, steps, message, false)) return false;

  const sumSymbol = 'U-' + knownAdjacentName;
  if (needsAdjacent) addStep(steps, 'Seite ' + otherAdjacentName + ' aus Umfang U, Seite ' + knownAdjacentName + ' und Winkel ' + angleName + ' berechnet.', otherAdjacentName + '=\\frac{(' + sumSymbol + ')^2-' + knownAdjacentName + '^2}{2((' + sumSymbol + ')-' + knownAdjacentName + '\\cos(' + angleFormula + '))}', otherAdjacentName + '=\\frac{' + traceSideTex(sideSum) + '^2-' + traceSideTex(knownAdjacentSide) + '^2}{2(' + traceSideTex(sideSum) + '-' + traceSideTex(knownAdjacentSide) + '\\cdot\\cos(' + traceAngleTex(angleValue) + '))}=' + traceSideTex(derivedAdjacent));
  if (needsOpposite) addStep(steps, 'Seite ' + oppositeName + ' aus Umfang U, Seite ' + knownAdjacentName + ' und Seite ' + otherAdjacentName + ' berechnet.', oppositeName + '=U-' + knownAdjacentName + '-' + otherAdjacentName, oppositeName + '=' + traceSideTex(perimeter) + '-' + traceSideTex(knownAdjacentSide) + '-' + traceSideTex(derivedAdjacent) + '=' + traceSideTex(derivedOpposite));
  return true;
}

// ByRef: a, b, c, ambiguous, steps, message
function applyPerimeterOppositeAngleRelations(a, b, c, alpha, beta, gamma, perimeterInput, semiperimeterInput, ambiguous, steps, message) {
  let perimeter = perimeterInput;
  if (perimeter === 0 && semiperimeterInput > 0) perimeter = 2 * semiperimeterInput;
  if (perimeter <= 0) return true;

  if (a.v > 0 && alpha > 0 && b.v === 0 && c.v === 0) {
    const sumBC = perimeter - a.v;
    if (sumBC <= 0) {
      message.v = 'Fehler: Umfang U ist für Seite a zu klein.';
      return false;
    }
    const divisorAlpha = 2 * (1 + cos(alpha));
    if (divisorAlpha <= relativeTolerance(1)) {
      message.v = 'Fehler: Umfang U, Seite a und α ergeben kein gültiges Dreieck.';
      return false;
    }
    const productBC = (sq(sumBC) - sq(a.v)) / divisorAlpha;
    const derivationSymbolic = ref('');
    const derivationSubstituted = ref('');
    perimeterOppositeAngleSumProductTex('a', a.v, '\\alpha', alpha, perimeter, sumBC, productBC, derivationSymbolic, derivationSubstituted);
    return setTwoDerivedSidesFromSumProduct(b, c, sumBC, productBC, 'b', 'c', 'Seiten b und c aus Umfang U, Seite a und α berechnet.', 'Zweite Lösung durch Vertauschen von b und c möglich.', ambiguous, steps, message, derivationSymbolic.v, derivationSubstituted.v);
  }

  if (b.v > 0 && beta > 0 && a.v === 0 && c.v === 0) {
    const sumAC = perimeter - b.v;
    if (sumAC <= 0) {
      message.v = 'Fehler: Umfang U ist für Seite b zu klein.';
      return false;
    }
    const divisorBeta = 2 * (1 + cos(beta));
    if (divisorBeta <= relativeTolerance(1)) {
      message.v = 'Fehler: Umfang U, Seite b und β ergeben kein gültiges Dreieck.';
      return false;
    }
    const productAC = (sq(sumAC) - sq(b.v)) / divisorBeta;
    const derivationSymbolic = ref('');
    const derivationSubstituted = ref('');
    perimeterOppositeAngleSumProductTex('b', b.v, '\\beta', beta, perimeter, sumAC, productAC, derivationSymbolic, derivationSubstituted);
    return setTwoDerivedSidesFromSumProduct(a, c, sumAC, productAC, 'a', 'c', 'Seiten a und c aus Umfang U, Seite b und β berechnet.', 'Zweite Lösung durch Vertauschen von a und c möglich.', ambiguous, steps, message, derivationSymbolic.v, derivationSubstituted.v);
  }

  if (c.v > 0 && gamma > 0 && a.v === 0 && b.v === 0) {
    const sumAB = perimeter - c.v;
    if (sumAB <= 0) {
      message.v = 'Fehler: Umfang U ist für Seite c zu klein.';
      return false;
    }
    const divisorGamma = 2 * (1 + cos(gamma));
    if (divisorGamma <= relativeTolerance(1)) {
      message.v = 'Fehler: Umfang U, Seite c und γ ergeben kein gültiges Dreieck.';
      return false;
    }
    const productAB = (sq(sumAB) - sq(c.v)) / divisorGamma;
    const derivationSymbolic = ref('');
    const derivationSubstituted = ref('');
    perimeterOppositeAngleSumProductTex('c', c.v, '\\gamma', gamma, perimeter, sumAB, productAB, derivationSymbolic, derivationSubstituted);
    return setTwoDerivedSidesFromSumProduct(a, b, sumAB, productAB, 'a', 'b', 'Seiten a und b aus Umfang U, Seite c und γ berechnet.', 'Zweite Lösung durch Vertauschen von a und b möglich.', ambiguous, steps, message, derivationSymbolic.v, derivationSubstituted.v);
  }

  if (c.v > 0 && alpha > 0 && a.v === 0 && b.v === 0) {
    return setSidesFromPerimeterIncludedAngle(a, b, c.v, perimeter, alpha, 'a', 'b', 'c', 'α', '\\alpha', 'Seiten a und b aus Umfang U, Seite c und α berechnet.', steps, message);
  }
  if (b.v > 0 && alpha > 0 && a.v === 0 && c.v === 0) {
    return setSidesFromPerimeterIncludedAngle(a, c, b.v, perimeter, alpha, 'a', 'c', 'b', 'α', '\\alpha', 'Seiten a und c aus Umfang U, Seite b und α berechnet.', steps, message);
  }
  if (c.v > 0 && beta > 0 && a.v === 0 && b.v === 0) {
    return setSidesFromPerimeterIncludedAngle(b, a, c.v, perimeter, beta, 'b', 'a', 'c', 'β', '\\beta', 'Seiten b und a aus Umfang U, Seite c und β berechnet.', steps, message);
  }
  if (a.v > 0 && beta > 0 && b.v === 0 && c.v === 0) {
    return setSidesFromPerimeterIncludedAngle(b, c, a.v, perimeter, beta, 'b', 'c', 'a', 'β', '\\beta', 'Seiten b und c aus Umfang U, Seite a und β berechnet.', steps, message);
  }
  if (b.v > 0 && gamma > 0 && a.v === 0 && c.v === 0) {
    return setSidesFromPerimeterIncludedAngle(c, a, b.v, perimeter, gamma, 'c', 'a', 'b', 'γ', '\\gamma', 'Seiten c und a aus Umfang U, Seite b und γ berechnet.', steps, message);
  }
  if (a.v > 0 && gamma > 0 && b.v === 0 && c.v === 0) {
    return setSidesFromPerimeterIncludedAngle(c, b, a.v, perimeter, gamma, 'c', 'b', 'a', 'γ', '\\gamma', 'Seiten c und b aus Umfang U, Seite a und γ berechnet.', steps, message);
  }

  return true;
}

// ByRef: a, b, c, steps, message
function applyAreaCircumradiusSideRelations(a, b, c, areaInput, circumradiusInput, steps, message) {
  if (areaInput <= 0 || circumradiusInput <= 0) return true;

  if (a.v > 0 && b.v > 0 && c.v === 0) {
    if (!setDerivedSide(c, 4 * circumradiusInput * areaInput / (a.v * b.v), 'c', 'Seite c aus Fläche F, Umkreisradius R und den Seiten a, b berechnet.', steps, message)) return false;
  } else if (a.v > 0 && c.v > 0 && b.v === 0) {
    if (!setDerivedSide(b, 4 * circumradiusInput * areaInput / (a.v * c.v), 'b', 'Seite b aus Fläche F, Umkreisradius R und den Seiten a, c berechnet.', steps, message)) return false;
  } else if (b.v > 0 && c.v > 0 && a.v === 0) {
    if (!setDerivedSide(a, 4 * circumradiusInput * areaInput / (b.v * c.v), 'a', 'Seite a aus Fläche F, Umkreisradius R und den Seiten b, c berechnet.', steps, message)) return false;
  }

  return true;
}

// ByRef: a, b, c, alpha, beta, gamma, ambiguous, steps, message
function applyCircumradiusAngleRelations(a, b, c, alpha, beta, gamma, circumradiusInput, ambiguous, steps, message) {
  if (circumradiusInput <= 0) return true;

  if (alpha.v > 0) {
    if (!setDerivedSide(a, 2 * circumradiusInput * sin(alpha.v), 'a', 'Seite a aus Umkreisradius R und α berechnet.', steps, message)) return false;
  }
  if (beta.v > 0) {
    if (!setDerivedSide(b, 2 * circumradiusInput * sin(beta.v), 'b', 'Seite b aus Umkreisradius R und β berechnet.', steps, message)) return false;
  }
  if (gamma.v > 0) {
    if (!setDerivedSide(c, 2 * circumradiusInput * sin(gamma.v), 'c', 'Seite c aus Umkreisradius R und γ berechnet.', steps, message)) return false;
  }

  const knownSides = (a.v > 0 ? 1 : 0) + (b.v > 0 ? 1 : 0) + (c.v > 0 ? 1 : 0);
  if (knownSides >= 3) return true;

  if (a.v > 0 && alpha.v === 0) {
    const rawAlpha = a.v / (2 * circumradiusInput);
    if (rawAlpha > 1 + relativeTolerance(1)) {
      message.v = 'Fehler: Seite a ist für den Umkreisradius R zu gross.';
      return false;
    }
    if (!setDerivedAngleFromCircumradius(alpha, beta.v, gamma.v, rawAlpha, a.v, circumradiusInput, 'α', '\\alpha', 'a', ambiguous, steps, message)) return false;
  }
  if (b.v > 0 && beta.v === 0) {
    const rawBeta = b.v / (2 * circumradiusInput);
    if (rawBeta > 1 + relativeTolerance(1)) {
      message.v = 'Fehler: Seite b ist für den Umkreisradius R zu gross.';
      return false;
    }
    if (!setDerivedAngleFromCircumradius(beta, alpha.v, gamma.v, rawBeta, b.v, circumradiusInput, 'β', '\\beta', 'b', ambiguous, steps, message)) return false;
  }
  if (c.v > 0 && gamma.v === 0) {
    const rawGamma = c.v / (2 * circumradiusInput);
    if (rawGamma > 1 + relativeTolerance(1)) {
      message.v = 'Fehler: Seite c ist für den Umkreisradius R zu gross.';
      return false;
    }
    if (!setDerivedAngleFromCircumradius(gamma, alpha.v, beta.v, rawGamma, c.v, circumradiusInput, 'γ', '\\gamma', 'c', ambiguous, steps, message)) return false;
  }

  return true;
}

// ByRef: angleValue, ambiguous, steps, message. Winkel aus Seite / (2R): arcsin liefert den spitzen Winkel, der
// Supplementwinkel hat denselben Sinus. Lässt er mit den bekannten Winkeln noch ein Dreieck zu, gibt es zwei Werte
// zur Wahl (Hinweis, Zweig); im Zweig obtuseSineAngle gilt der stumpfe.
function setDerivedAngleFromCircumradius(angleValue, otherAngle1, otherAngle2, rawValue, sideValue, circumradiusInput, angleName, angleFormula, sideName, ambiguous, steps, message) {
  const kPi = piValue();
  const primaryAngle = asin(clampTrig(rawValue));
  const secondaryAngle = kPi - primaryAngle;
  const stepText = angleName + ' aus Seite ' + sideName + ' und Umkreisradius R berechnet.';
  const sineChoice = (supplementAngleVisible(rawValue) && otherAngle1 + otherAngle2 + secondaryAngle < kPi);

  if (sineChoice && textEquals(obtuseSineAngle, angleName)) {
    angleValue.v = secondaryAngle;
    addStep(steps, stepText, angleFormula + '=\\arcsin\\left(\\frac{' + sideName + '}{2R}\\right)', angleFormula + '=\\arcsin\\left(\\frac{' + traceSideTex(sideValue) + '}{2\\cdot ' + traceSideTex(circumradiusInput) + '}\\right)=' + traceAngleTex(primaryAngle));
    addStep(steps, 'Umkreisradius und Seite: zweite Lösung mit dem Supplementwinkel.', angleFormula + '_2=180^{\\circ}-' + angleFormula, angleFormula + '_2=180^{\\circ}-' + traceAngleTex(primaryAngle) + '=' + traceAngleTex(secondaryAngle));
  } else {
    if (!setDerivedAngle(angleValue, primaryAngle, angleName, stepText, steps, message)) return false;
  }

  if (sineChoice) {
    if (!textContains(sineChoiceAngles, angleName)) sineChoiceAngles = sineChoiceAngles + angleName;
    if (xTrim(ambiguous.v) === '') ambiguous.v = 'Zweite Lösung möglich, weil ein Sinuswert zwei Winkel liefern kann.';
  }
  return true;
}

// ByRef: steps. scaleMeasure: der Wert, aus dem der Massstab m kommt (R, U, s, F oder r); die Herleitung von m steht
// mit den Winkeln vor der Seite.
function addScaleFromAnglesSideStep(steps, sideName, sideValue, angleFormula, angleValue, scale, scaleSource, alpha, beta, gamma, scaleMeasure) {
  let title;
  let symbolicFormula;
  let scaleFormula = '';
  let scaleFactor = traceSideTex(scale);
  const sineSum = '\\sin(\\alpha)+\\sin(\\beta)+\\sin(\\gamma)';
  const sineProduct = '\\sin(\\alpha)\\sin(\\beta)\\sin(\\gamma)';
  const sineSumValues = '\\sin(' + traceAngleTex(alpha) + ')+\\sin(' + traceAngleTex(beta) + ')+\\sin(' + traceAngleTex(gamma) + ')';
  const sineProductValues = '\\sin(' + traceAngleTex(alpha) + ')\\sin(' + traceAngleTex(beta) + ')\\sin(' + traceAngleTex(gamma) + ')';

  switch (String(scaleSource).toLowerCase()) {
    case 'circumradius':
      title = 'Seite ' + sideName + ' aus Umkreisradius R berechnet.';
      symbolicFormula = sideName + '=2R\\sin(' + angleFormula + ')';
      scaleFactor = '2\\cdot ' + traceSideTex(scaleMeasure);
      break;
    case 'perimeter':
      title = 'Seite ' + sideName + ' aus Umfang U und Winkeln berechnet.';
      symbolicFormula = sideName + '=m\\sin(' + angleFormula + '),\\quad m=\\frac{U}{' + sineSum + '}';
      scaleFormula = 'm=\\frac{' + traceSideTex(scaleMeasure) + '}{' + sineSumValues + '}=' + traceSideTex(scale);
      break;
    case 'semiperimeter':
      title = 'Seite ' + sideName + ' aus Halbumfang s und Winkeln berechnet.';
      symbolicFormula = sideName + '=m\\sin(' + angleFormula + '),\\quad m=\\frac{2s}{' + sineSum + '}';
      scaleFormula = 'm=\\frac{2\\cdot ' + traceSideTex(scaleMeasure) + '}{' + sineSumValues + '}=' + traceSideTex(scale);
      break;
    case 'area':
      title = 'Seite ' + sideName + ' aus Fläche F und Winkeln berechnet.';
      symbolicFormula = sideName + '=m\\sin(' + angleFormula + '),\\quad m=\\sqrt{\\frac{2F}{' + sineProduct + '}}';
      scaleFormula = 'm=\\sqrt{\\frac{2\\cdot ' + traceSideTex(scaleMeasure) + '}{' + sineProductValues + '}}=' + traceSideTex(scale);
      break;
    case 'inradius':
      title = 'Seite ' + sideName + ' aus Inkreisradius r und Winkeln berechnet.';
      symbolicFormula = sideName + '=m\\sin(' + angleFormula + '),\\quad m=\\frac{r(' + sineSum + ')}{' + sineProduct + '}';
      scaleFormula = 'm=\\frac{' + traceSideTex(scaleMeasure) + '(' + sineSumValues + ')}{' + sineProductValues + '}=' + traceSideTex(scale);
      break;
    default:
      title = 'Seite ' + sideName + ' aus Winkeln berechnet.';
      symbolicFormula = sideName + '=m\\sin(' + angleFormula + ')';
  }

  let substitutedFormula = sideName + '=' + scaleFactor + '\\cdot\\sin(' + traceAngleTex(angleValue) + ')=' + traceSideTex(sideValue);
  if (scaleFormula !== '') substitutedFormula = scaleFormula + ',\\quad ' + substitutedFormula;
  addStep(steps, title, symbolicFormula, substitutedFormula);
}

// ByRef: a, b, c, steps, message
function applyScaleFromAngles(a, b, c, alpha, beta, gamma, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput, steps, message) {
  if (alpha <= 0 || beta <= 0 || gamma <= 0) return true;

  const sinAlpha = sin(alpha);
  const sinBeta = sin(beta);
  const sinGamma = sin(gamma);
  const sumSines = sinAlpha + sinBeta + sinGamma;
  const sinProduct = sinAlpha * sinBeta * sinGamma;
  let scale = 0;
  let stepText = '';
  let scaleSource = '';
  let scaleMeasure = 0;

  if (circumradiusInput > 0) {
    scale = 2 * circumradiusInput;
    stepText = 'Seiten aus Umkreisradius R und den Winkeln über a = 2R sin(α) berechnet.';
    scaleSource = 'circumradius';
    scaleMeasure = circumradiusInput;
  } else if (perimeterInput > 0) {
    scale = perimeterInput / sumSines;
    stepText = 'Seiten aus Umfang U und den Winkeln über den Sinussatz berechnet.';
    scaleSource = 'perimeter';
    scaleMeasure = perimeterInput;
  } else if (semiperimeterInput > 0) {
    scale = (2 * semiperimeterInput) / sumSines;
    stepText = 'Seiten aus Halbumfang s und den Winkeln über den Sinussatz berechnet.';
    scaleSource = 'semiperimeter';
    scaleMeasure = semiperimeterInput;
  } else if (areaInput > 0) {
    if (sinProduct <= 0) {
      message.v = 'Fehler: Die Fläche kann mit diesen Winkeln nicht skaliert werden.';
      return false;
    }
    scale = stableSqrtTwiceQuotient(areaInput, sinProduct);
    if (scale <= 0) {
      message.v = 'Fehler: Die Fläche kann mit diesen Winkeln nicht im darstellbaren Zahlenbereich skaliert werden.';
      return false;
    }
    stepText = 'Seiten aus Fläche F und den Winkeln über die Sinussatz-Skala berechnet.';
    scaleSource = 'area';
    scaleMeasure = areaInput;
  } else if (inradiusInput > 0) {
    if (sinProduct <= 0) {
      message.v = 'Fehler: Der Inkreisradius kann mit diesen Winkeln nicht skaliert werden.';
      return false;
    }
    scale = inradiusInput * sumSines / sinProduct;
    stepText = 'Seiten aus Inkreisradius r und den Winkeln über die Sinussatz-Skala berechnet.';
    scaleSource = 'inradius';
    scaleMeasure = inradiusInput;
  }

  if (scale <= 0) return true;

  const needsA = (a.v === 0);
  const needsB = (b.v === 0);
  const needsC = (c.v === 0);
  if (!setDerivedSide(a, scale * sinAlpha, 'a', stepText, steps, message, false)) return false;
  if (!setDerivedSide(b, scale * sinBeta, 'b', stepText, steps, message, false)) return false;
  if (!setDerivedSide(c, scale * sinGamma, 'c', stepText, steps, message, false)) return false;
  if (needsA) addScaleFromAnglesSideStep(steps, 'a', a.v, '\\alpha', alpha, scale, scaleSource, alpha, beta, gamma, scaleMeasure);
  if (needsB) addScaleFromAnglesSideStep(steps, 'b', b.v, '\\beta', beta, scale, scaleSource, alpha, beta, gamma, scaleMeasure);
  if (needsC) addScaleFromAnglesSideStep(steps, 'c', c.v, '\\gamma', gamma, scale, scaleSource, alpha, beta, gamma, scaleMeasure);

  return true;
}

// ByRef: alpha, beta, gamma, steps, message
function completeAngles(alpha, beta, gamma, steps, message) {
  const kPi = piValue();
  const knownAngles = (alpha.v > 0 ? 1 : 0) + (beta.v > 0 ? 1 : 0) + (gamma.v > 0 ? 1 : 0);
  if (knownAngles < 2) return true;

  if (alpha.v === 0) {
    alpha.v = kPi - beta.v - gamma.v;
    addStep(steps, 'α über Winkelsumme berechnet.');
  }
  if (beta.v === 0) {
    beta.v = kPi - alpha.v - gamma.v;
    addStep(steps, 'β über Winkelsumme berechnet.');
  }
  if (gamma.v === 0) {
    gamma.v = kPi - alpha.v - beta.v;
    addStep(steps, 'γ über Winkelsumme berechnet.');
  }

  // Nur Web (Prüfrunde 3, R1): α + β = 180° liess über Winkelsumme Rundungsrauschen stehen (γ = 2e-16 rad ≈ 1e-14°),
  // und das „Dreieck“ galt als eindeutig lösbar. Winkel unter 1e-12 rad (6e-11°) zählen darum als 0.
  if (alpha.v <= 1e-12 || beta.v <= 1e-12 || gamma.v <= 1e-12) {
    message.v = 'Fehler: Die angegebenen Winkel ergeben kein gültiges Dreieck.';
    return false;
  }

  if (abs((alpha.v + beta.v + gamma.v) - kPi) > angleTolerance(kPi)) {
    message.v = 'Fehler: Die Winkelsumme muss 180° betragen.';
    return false;
  }

  return true;
}

// ByRef: alpha, beta, gamma, steps. skipKnownAngles: Ein Winkel, der vorher schon bekannt war (eingegeben oder in
// einem früheren Schritt bestimmt) und zum Kosinussatz passt, bekommt keinen eigenen Schritt; gerechnet wird gleich.
// Sind alle drei Winkel eingegeben, bleiben die drei Schritte als Kontrolle (sonst wäre der Lösungsweg leer).
function computeAnglesFromSides(alpha, beta, gamma, a, b, c, steps, skipKnownAngles = false) {
  const kPi = piValue();
  const knownAlpha = alpha.v;
  const knownBeta = beta.v;
  const knownGamma = gamma.v;
  alpha.v = angleFromSides(a, b, c);
  beta.v = angleFromSides(b, a, c);
  gamma.v = angleFromSides(c, a, b);
  let showAlpha = !(skipKnownAngles && knownAlpha > 0 && abs(knownAlpha - alpha.v) <= angleTolerance(kPi));
  let showBeta = !(skipKnownAngles && knownBeta > 0 && abs(knownBeta - beta.v) <= angleTolerance(kPi));
  let showGamma = !(skipKnownAngles && knownGamma > 0 && abs(knownGamma - gamma.v) <= angleTolerance(kPi));
  if (!showAlpha && !showBeta && !showGamma && activeGivenAlpha > 0 && activeGivenBeta > 0 && activeGivenGamma > 0) {
    showAlpha = true;
    showBeta = true;
    showGamma = true;
  }
  if (showAlpha) addStep(steps, 'α mit Kosinussatz aus drei Seiten berechnet.', '\\alpha=\\arccos\\left(\\frac{b^2+c^2-a^2}{2bc}\\right)', '\\alpha=\\arccos\\left(\\frac{' + traceSideTex(b) + '^2+' + traceSideTex(c) + '^2-' + traceSideTex(a) + '^2}{2\\cdot ' + traceSideTex(b) + '\\cdot ' + traceSideTex(c) + '}\\right)=' + traceAngleTex(alpha.v));
  if (showBeta) addStep(steps, 'β mit Kosinussatz aus drei Seiten berechnet.', '\\beta=\\arccos\\left(\\frac{a^2+c^2-b^2}{2ac}\\right)', '\\beta=\\arccos\\left(\\frac{' + traceSideTex(a) + '^2+' + traceSideTex(c) + '^2-' + traceSideTex(b) + '^2}{2\\cdot ' + traceSideTex(a) + '\\cdot ' + traceSideTex(c) + '}\\right)=' + traceAngleTex(beta.v));
  if (showGamma) addStep(steps, 'γ mit Kosinussatz aus drei Seiten berechnet.', '\\gamma=\\arccos\\left(\\frac{a^2+b^2-c^2}{2ab}\\right)', '\\gamma=\\arccos\\left(\\frac{' + traceSideTex(a) + '^2+' + traceSideTex(b) + '^2-' + traceSideTex(c) + '^2}{2\\cdot ' + traceSideTex(a) + '\\cdot ' + traceSideTex(b) + '}\\right)=' + traceAngleTex(gamma.v));
}

// ---------------------------------------------------------------------------------------------
// Numerischer Fallback (Gleichungslöser über a, b, c)
// Die 14 Zielwerte und forceRight stehen gebündelt in `g`:
// { givenA, givenB, givenC, givenAlpha, givenBeta, givenGamma, givenHeightA, givenHeightB,
//   givenHeightC, givenArea, givenPerimeter, givenSemiperimeter, givenInradius, givenCircumradius,
//   forceRight } – im Desktop sind es einzelne Parameter in genau dieser Reihenfolge.
// ---------------------------------------------------------------------------------------------

function numericAngleAlpha(sideA, sideB, sideC) {
  return angleFromSides(sideA, sideB, sideC);
}

function numericAngleBeta(sideA, sideB, sideC) {
  return angleFromSides(sideB, sideA, sideC);
}

function numericAngleGamma(sideA, sideB, sideC) {
  return angleFromSides(sideC, sideA, sideB);
}

function numericAppendResidual(residuals, computedValue, expectedValue, referenceScale) {
  if (expectedValue <= 0) return;

  // Für die Rangprüfung wird ein glattes relatives Residuum verwendet.
  if (numericSmoothResiduals) {
    residuals.push(computedValue / expectedValue - 1);
    return;
  }

  let denominator = max(abs(expectedValue), abs(referenceScale));
  if (denominator < 0.0000001) denominator = 1;

  residuals.push((computedValue - expectedValue) / denominator);
}

// Bezugslänge der Eingaben (Web, Prüfrunde 05.12.2026): die grösste Längenangabe, Fläche als Wurzel. Die Numerik rechnet
// mit den durch sie geteilten Längen (Grössenordnung 1). So greifen ihre festen Schwellen (Nenner, Startwerte, Vergleich
// gleicher Dreiecke) bei 1e-6 genauso wie bei 1e6; vorher fehlten bei kleinen Zahlen Lösungen oder sie wurden abgelehnt.
function numericReferenceLength(g) {
  let scale = 0;
  if (g.givenA > 0) scale = max(scale, g.givenA);
  if (g.givenB > 0) scale = max(scale, g.givenB);
  if (g.givenC > 0) scale = max(scale, g.givenC);
  if (g.givenHeightA > 0) scale = max(scale, g.givenHeightA);
  if (g.givenHeightB > 0) scale = max(scale, g.givenHeightB);
  if (g.givenHeightC > 0) scale = max(scale, g.givenHeightC);
  if (g.givenArea > 0) scale = max(scale, sqrt(g.givenArea));
  if (g.givenPerimeter > 0) scale = max(scale, g.givenPerimeter / 3);
  if (g.givenSemiperimeter > 0) scale = max(scale, (2 * g.givenSemiperimeter) / 3);
  if (g.givenInradius > 0) scale = max(scale, 4 * g.givenInradius);
  if (g.givenCircumradius > 0) scale = max(scale, g.givenCircumradius);
  if (!valueIsFinite(scale) || scale <= 0) return 1;
  return scale;
}

// Die gegebenen Werte in Einheiten der Bezugslänge (Winkel bleiben).
function numericScaledGiven(g, length) {
  const area = length * length;
  const scaledArea = valueIsFinite(area) && area > 0 ? g.givenArea / area : (g.givenArea / length) / length;
  return {
    givenA: g.givenA / length, givenB: g.givenB / length, givenC: g.givenC / length,
    givenAlpha: g.givenAlpha, givenBeta: g.givenBeta, givenGamma: g.givenGamma,
    givenHeightA: g.givenHeightA / length, givenHeightB: g.givenHeightB / length, givenHeightC: g.givenHeightC / length,
    givenArea: scaledArea, givenPerimeter: g.givenPerimeter / length, givenSemiperimeter: g.givenSemiperimeter / length,
    givenInradius: g.givenInradius / length, givenCircumradius: g.givenCircumradius / length, forceRight: g.forceRight,
  };
}

// Entartetes Scheindreieck (Web, Prüfrunde 05.12.2026): Bei Angaben ohne echtes Dreieck (z. B. a = 6, U = 12, d. h.
// b + c = a) kommt die Suche einem flachen Grenzfall beliebig nahe und erfüllt die Toleranz 1e-6, ohne ein Dreieck zu
// sein. Erkennbar daran, dass die Angaben noch besser passen, wenn die kleinen Seitenüberschüsse weiter schrumpfen. Ein
// echtes (auch flaches) Dreieck verliert dabei die Passung.
function numericCandidateIsDegenerate(sideA, sideB, sideC, g) {
  const excessX = ref(0);
  const excessY = ref(0);
  const excessZ = ref(0);
  if (!numericExcessFromSides(sideA, sideB, sideC, excessX, excessY, excessZ)) return true;
  const largest = max(excessX.v, max(excessY.v, excessZ.v));
  const limit = 0.001 * largest;
  if (excessX.v >= limit && excessY.v >= limit && excessZ.v >= limit) return false;
  const shrink = (value) => (value < limit ? value * 0.01 : value);
  const x = shrink(excessX.v);
  const y = shrink(excessY.v);
  const z = shrink(excessZ.v);
  const score = ref(0);
  const maxResidual = ref(0);
  if (!numericResidualsForSides(y + z, x + z, x + y, g, score, maxResidual)) return false;
  return maxResidual.v <= 0.000001;
}

function numericBaseScale(givenA, givenB, givenC, givenHeightA, givenHeightB, givenHeightC, givenArea, givenPerimeter, givenSemiperimeter, givenInradius, givenCircumradius) {
  let scale = 1;
  if (givenA > 0) scale = max(scale, givenA);
  if (givenB > 0) scale = max(scale, givenB);
  if (givenC > 0) scale = max(scale, givenC);
  if (givenHeightA > 0) scale = max(scale, givenHeightA);
  if (givenHeightB > 0) scale = max(scale, givenHeightB);
  if (givenHeightC > 0) scale = max(scale, givenHeightC);
  if (givenArea > 0) scale = max(scale, sqrt(givenArea));
  if (givenPerimeter > 0) scale = max(scale, givenPerimeter / 3);
  if (givenSemiperimeter > 0) scale = max(scale, (2 * givenSemiperimeter) / 3);
  if (givenInradius > 0) scale = max(scale, 4 * givenInradius);
  if (givenCircumradius > 0) scale = max(scale, givenCircumradius);
  return scale;
}

function numericConstraintCount(givenA, givenB, givenC, givenAlpha, givenBeta, givenGamma, givenHeightA, givenHeightB, givenHeightC, givenArea, givenPerimeter, givenSemiperimeter, givenInradius, givenCircumradius, forceRight) {
  let count = 0;
  if (givenA > 0) count = count + 1;
  if (givenB > 0) count = count + 1;
  if (givenC > 0) count = count + 1;

  let angleCount = 0;
  if (givenAlpha > 0) angleCount = angleCount + 1;
  if (givenBeta > 0) angleCount = angleCount + 1;
  if (givenGamma > 0) angleCount = angleCount + 1;
  if (angleCount > 2) angleCount = 2;
  count = count + angleCount;

  if (givenHeightA > 0) count = count + 1;
  if (givenHeightB > 0) count = count + 1;
  if (givenHeightC > 0) count = count + 1;
  if (givenArea > 0) count = count + 1;
  if (givenPerimeter > 0 || givenSemiperimeter > 0) count = count + 1;
  if (givenInradius > 0) count = count + 1;
  if (givenCircumradius > 0) count = count + 1;
  if (forceRight) count = count + 1;
  return count;
}

function numericOnlySideOppositeAngleAndCircumradius(givenA, givenB, givenC, givenAlpha, givenBeta, givenGamma, givenHeightA, givenHeightB, givenHeightC, givenArea, givenPerimeter, givenSemiperimeter, givenInradius, givenCircumradius, forceRight) {
  if (forceRight) return false;
  if (givenCircumradius <= 0) return false;
  if (givenHeightA > 0 || givenHeightB > 0 || givenHeightC > 0 || givenArea > 0 || givenPerimeter > 0 || givenSemiperimeter > 0 || givenInradius > 0) return false;

  const sideCount = (givenA > 0 ? 1 : 0) + (givenB > 0 ? 1 : 0) + (givenC > 0 ? 1 : 0);
  const angleCount = (givenAlpha > 0 ? 1 : 0) + (givenBeta > 0 ? 1 : 0) + (givenGamma > 0 ? 1 : 0);
  if (sideCount !== 1 || angleCount !== 1) return false;

  return (givenA > 0 && givenAlpha > 0) || (givenB > 0 && givenBeta > 0) || (givenC > 0 && givenGamma > 0);
}

function impossibleSsaMessage(givenA, givenB, givenC, givenAlpha, givenBeta, givenGamma, givenHeightA, givenHeightB, givenHeightC, givenArea, givenPerimeter, givenSemiperimeter, givenInradius, givenCircumradius) {
  // Nur eine reine SSA-Angabe: ein Winkel, seine Gegenseite und eine zweite Seite.
  if (givenHeightA > 0 || givenHeightB > 0 || givenHeightC > 0 || givenArea > 0 || givenPerimeter > 0 || givenSemiperimeter > 0 || givenInradius > 0 || givenCircumradius > 0) return '';
  const sideCount = (givenA > 0 ? 1 : 0) + (givenB > 0 ? 1 : 0) + (givenC > 0 ? 1 : 0);
  const angleCount = (givenAlpha > 0 ? 1 : 0) + (givenBeta > 0 ? 1 : 0) + (givenGamma > 0 ? 1 : 0);
  if (sideCount !== 2 || angleCount !== 1) return '';

  let knownAngle;
  let oppositeSide;
  let otherSide;
  if (givenAlpha > 0) {
    knownAngle = givenAlpha;
    oppositeSide = givenA;
    otherSide = max(givenB, givenC);
  } else if (givenBeta > 0) {
    knownAngle = givenBeta;
    oppositeSide = givenB;
    otherSide = max(givenA, givenC);
  } else {
    knownAngle = givenGamma;
    oppositeSide = givenC;
    otherSide = max(givenA, givenB);
  }
  if (oppositeSide <= 0 || otherSide <= 0) return '';

  const kPi = piValue();
  if (knownAngle >= kPi / 2) {
    if (oppositeSide <= otherSide + relativeTolerance(max(oppositeSide, otherSide))) return 'Fehler: Kein Dreieck möglich. Einem stumpfen oder rechten Winkel muss die längste Seite gegenüberliegen.';
    return '';
  }

  const raw = otherSide * sin(knownAngle) / oppositeSide;
  if (raw > 1 + relativeTolerance(1)) return 'Fehler: Kein Dreieck möglich. Die Seite gegenüber dem gegebenen Winkel ist zu kurz, um das Dreieck zu schliessen.';
  return '';
}

// ByRef: excessX, excessY, excessZ
function numericExcessFromSides(sideA, sideB, sideC, excessX, excessY, excessZ) {
  if (sideA <= 0 || sideB <= 0 || sideC <= 0) return false;
  if (!isTriangleInequalityValid(sideA, sideB, sideC)) return false;

  const scale = max(sideA, max(sideB, sideC));
  excessX.v = scale * ((sideB / scale + sideC / scale - sideA / scale) / 2);
  excessY.v = scale * ((sideA / scale + sideC / scale - sideB / scale) / 2);
  excessZ.v = scale * ((sideA / scale + sideB / scale - sideC / scale) / 2);
  return valueIsFinite(excessX.v) && valueIsFinite(excessY.v) && valueIsFinite(excessZ.v) && excessX.v > 0 && excessY.v > 0 && excessZ.v > 0;
}

function numericAddStartFromSides(startX, startY, startZ, sideA, sideB, sideC) {
  const excessX = ref(0);
  const excessY = ref(0);
  const excessZ = ref(0);
  if (!numericExcessFromSides(sideA, sideB, sideC, excessX, excessY, excessZ)) return;

  startX.push(log(excessX.v));
  startY.push(log(excessY.v));
  startZ.push(log(excessZ.v));
}

function numericSafeExp(value) {
  let clampedValue = value;
  if (clampedValue < -30) clampedValue = -30;
  if (clampedValue > 30) clampedValue = 30;
  return exp(clampedValue);
}

// ByRef: sideA, sideB, sideC
function numericSidesFromLog(logX, logY, logZ, sideA, sideB, sideC) {
  const excessX = numericSafeExp(logX);
  const excessY = numericSafeExp(logY);
  const excessZ = numericSafeExp(logZ);

  sideA.v = excessY + excessZ;
  sideB.v = excessX + excessZ;
  sideC.v = excessX + excessY;
}

// residuals wird wie ein ByRef-Array geleert und neu gefüllt.
function numericResidualVectorForSides(sideA, sideB, sideC, g, residuals) {
  residuals.length = 0;

  if (sideA <= 0 || sideB <= 0 || sideC <= 0) return false;
  if (!isTriangleInequalityValid(sideA, sideB, sideC)) return false;

  const areaValue = triangleArea(sideA, sideB, sideC);
  if (areaValue <= 0) return false;

  const perimeterValue = sideA + sideB + sideC;
  const semiperimeterValue = perimeterValue / 2;
  const alphaValue = numericAngleAlpha(sideA, sideB, sideC);
  const betaValue = numericAngleBeta(sideA, sideB, sideC);
  const gammaValue = numericAngleGamma(sideA, sideB, sideC);
  const heightAValue = stableTwiceQuotient(areaValue, sideA);
  const heightBValue = stableTwiceQuotient(areaValue, sideB);
  const heightCValue = stableTwiceQuotient(areaValue, sideC);
  if (heightAValue <= 0 || heightBValue <= 0 || heightCValue <= 0) return false;
  const inradiusValue = areaValue / semiperimeterValue;
  const circumradiusValue = sideA * sideB * sideC / (4 * areaValue);

  numericAppendResidual(residuals, sideA, g.givenA, sideA);
  numericAppendResidual(residuals, sideB, g.givenB, sideB);
  numericAppendResidual(residuals, sideC, g.givenC, sideC);
  numericAppendResidual(residuals, alphaValue, g.givenAlpha, 1);
  numericAppendResidual(residuals, betaValue, g.givenBeta, 1);
  numericAppendResidual(residuals, gammaValue, g.givenGamma, 1);
  numericAppendResidual(residuals, heightAValue, g.givenHeightA, heightAValue);
  numericAppendResidual(residuals, heightBValue, g.givenHeightB, heightBValue);
  numericAppendResidual(residuals, heightCValue, g.givenHeightC, heightCValue);
  numericAppendResidual(residuals, areaValue, g.givenArea, areaValue);
  numericAppendResidual(residuals, perimeterValue, g.givenPerimeter, perimeterValue);
  numericAppendResidual(residuals, semiperimeterValue, g.givenSemiperimeter, semiperimeterValue);
  numericAppendResidual(residuals, inradiusValue, g.givenInradius, inradiusValue);
  numericAppendResidual(residuals, circumradiusValue, g.givenCircumradius, circumradiusValue);
  if (g.forceRight) numericAppendResidual(residuals, gammaValue, piValue() / 2, 1);

  return true;
}

// ByRef: score, maxResidual
function numericResidualsForSides(sideA, sideB, sideC, g, score, maxResidual) {
  score.v = 0;
  maxResidual.v = 0;

  const residuals = [];
  if (!numericResidualVectorForSides(sideA, sideB, sideC, g, residuals)) return false;

  for (const residual of residuals) {
    score.v = score.v + sq(residual);
    if (abs(residual) > maxResidual.v) maxResidual.v = abs(residual);
  }

  return true;
}

function numericClearVector(values) {
  values.length = 0;
}

function numericCopyVector(sourceValues, targetValues) {
  numericClearVector(targetValues);

  for (const value of sourceValues) {
    targetValues.push(value);
  }
}

function numericResidualVectorForLogs(logX, logY, logZ, g, residuals) {
  const sideA = ref(0);
  const sideB = ref(0);
  const sideC = ref(0);
  numericSidesFromLog(logX, logY, logZ, sideA, sideB, sideC);

  return numericResidualVectorForSides(sideA.v, sideB.v, sideC.v, g, residuals);
}

function numericBuildResidualColumn(baseResiduals, shiftedResiduals, stepSize, column) {
  numericClearVector(column);
  if (baseResiduals.length !== shiftedResiduals.length) return false;

  for (let residualIndex = 0; residualIndex < baseResiduals.length; residualIndex++) {
    column.push((shiftedResiduals[residualIndex] - baseResiduals[residualIndex]) / stepSize);
  }

  return true;
}

function numericVectorDot(leftValues, rightValues) {
  let upperBound = leftValues.length - 1;
  if (rightValues.length - 1 < upperBound) upperBound = rightValues.length - 1;

  let result = 0;
  for (let valueIndex = 0; valueIndex <= upperBound; valueIndex++) {
    result = result + leftValues[valueIndex] * rightValues[valueIndex];
  }
  return result;
}

function numericVectorNorm(values) {
  let sumSquares = 0;
  for (const value of values) {
    sumSquares = sumSquares + sq(value);
  }
  return sqrt(sumSquares);
}

function numericRemoveProjection(column, basis) {
  if (column.length !== basis.length) return;

  const projectionScale = numericVectorDot(column, basis);
  for (let valueIndex = 0; valueIndex < column.length; valueIndex++) {
    column[valueIndex] = column[valueIndex] - projectionScale * basis[valueIndex];
  }
}

// ByRef: currentRank (basis1..3 werden als Arrays an Ort und Stelle gefüllt)
function numericAddIndependentColumn(column, basis1, basis2, basis3, currentRank, minimumNorm = 0.000001) {
  const adjustedColumn = [];
  numericCopyVector(column, adjustedColumn);

  if (currentRank.v >= 1) numericRemoveProjection(adjustedColumn, basis1);
  if (currentRank.v >= 2) numericRemoveProjection(adjustedColumn, basis2);
  if (currentRank.v >= 3) numericRemoveProjection(adjustedColumn, basis3);

  const columnNorm = numericVectorNorm(adjustedColumn);
  if (!valueIsFinite(columnNorm) || columnNorm <= minimumNorm) return false;

  for (let valueIndex = 0; valueIndex < adjustedColumn.length; valueIndex++) {
    adjustedColumn[valueIndex] = adjustedColumn[valueIndex] / columnNorm;
  }

  switch (currentRank.v) {
    case 0:
      numericCopyVector(adjustedColumn, basis1);
      break;
    case 1:
      numericCopyVector(adjustedColumn, basis2);
      break;
    case 2:
      numericCopyVector(adjustedColumn, basis3);
      break;
    default:
      break;
  }

  currentRank.v = currentRank.v + 1;
  return true;
}

function numericIndependentRank(logX, logY, logZ, g) {
  const baseResiduals = [];
  if (!numericResidualVectorForLogs(logX, logY, logZ, g, baseResiduals)) return 0;
  if (baseResiduals.length - 1 < 2) return 0;

  // Zentrale Differenzen über glatte relative Residuen. Das Flag wird unmittelbar nach den
  // sechs Auswertungen wieder zurückgesetzt.
  const stepSize = 0.0001;
  const plusResiduals = [];
  const minusResiduals = [];
  const columnX = [];
  const columnY = [];
  const columnZ = [];

  numericSmoothResiduals = true;
  let columnsValid = numericResidualVectorForLogs(logX + stepSize, logY, logZ, g, plusResiduals);
  if (columnsValid) columnsValid = numericResidualVectorForLogs(logX - stepSize, logY, logZ, g, minusResiduals);
  if (columnsValid) columnsValid = numericBuildResidualColumn(minusResiduals, plusResiduals, 2 * stepSize, columnX);
  if (columnsValid) columnsValid = numericResidualVectorForLogs(logX, logY + stepSize, logZ, g, plusResiduals);
  if (columnsValid) columnsValid = numericResidualVectorForLogs(logX, logY - stepSize, logZ, g, minusResiduals);
  if (columnsValid) columnsValid = numericBuildResidualColumn(minusResiduals, plusResiduals, 2 * stepSize, columnY);
  if (columnsValid) columnsValid = numericResidualVectorForLogs(logX, logY, logZ + stepSize, g, plusResiduals);
  if (columnsValid) columnsValid = numericResidualVectorForLogs(logX, logY, logZ - stepSize, g, minusResiduals);
  if (columnsValid) columnsValid = numericBuildResidualColumn(minusResiduals, plusResiduals, 2 * stepSize, columnZ);
  numericSmoothResiduals = false;
  if (!columnsValid) return 0;

  const largestNorm = max(numericVectorNorm(columnX), max(numericVectorNorm(columnY), numericVectorNorm(columnZ)));
  if (!valueIsFinite(largestNorm) || largestNorm <= 0) return 0;
  const minimumNorm = 0.00001 * largestNorm;

  // Spaltenpivotisierung: immer die Spalte mit der grössten verbleibenden Norm; die Schwelle
  // ist relativ zur grössten Spaltennorm.
  const basis1 = [];
  const basis2 = [];
  const basis3 = [];
  const rank = ref(0);
  let usedX = false;
  let usedY = false;
  let usedZ = false;
  for (let pivotPass = 1; pivotPass <= 3; pivotPass++) {
    let remainingX = -1;
    let remainingY = -1;
    let remainingZ = -1;
    if (!usedX) remainingX = numericProjectedNorm(columnX, basis1, basis2, basis3, rank.v);
    if (!usedY) remainingY = numericProjectedNorm(columnY, basis1, basis2, basis3, rank.v);
    if (!usedZ) remainingZ = numericProjectedNorm(columnZ, basis1, basis2, basis3, rank.v);

    if (remainingX >= remainingY && remainingX >= remainingZ) {
      if (!numericAddIndependentColumn(columnX, basis1, basis2, basis3, rank, minimumNorm)) break;
      usedX = true;
    } else if (remainingY >= remainingZ) {
      if (!numericAddIndependentColumn(columnY, basis1, basis2, basis3, rank, minimumNorm)) break;
      usedY = true;
    } else {
      if (!numericAddIndependentColumn(columnZ, basis1, basis2, basis3, rank, minimumNorm)) break;
      usedZ = true;
    }
  }

  return rank.v;
}

function numericProjectedNorm(column, basis1, basis2, basis3, currentRank) {
  const adjustedColumn = [];
  numericCopyVector(column, adjustedColumn);

  if (currentRank >= 1) numericRemoveProjection(adjustedColumn, basis1);
  if (currentRank >= 2) numericRemoveProjection(adjustedColumn, basis2);
  if (currentRank >= 3) numericRemoveProjection(adjustedColumn, basis3);

  return numericVectorNorm(adjustedColumn);
}

// ByRef: evaluationCount, iterationCount
function numericHasNeighbourSolution(solvedA, solvedB, solvedC, g, evaluationCount, iterationCount) {
  // Rang < 3 bedeutet nur dann mehrere Lösungen, wenn in der Nähe eine weitere passende Lösung
  // existiert. Eine Berührlösung (Doppelwurzel) ist trotz Rangabfall isoliert und bleibt gültig.
  // Verglichen wird die sortierte Seitenmenge mit 1e-3.
  const excessX = ref(0);
  const excessY = ref(0);
  const excessZ = ref(0);
  if (!numericExcessFromSides(solvedA, solvedB, solvedC, excessX, excessY, excessZ)) return false;

  const baseLogX = log(excessX.v);
  const baseLogY = log(excessY.v);
  const baseLogZ = log(excessZ.v);
  const probeOffset = 0.3;

  for (let probeIndex = 0; probeIndex <= 5; probeIndex++) {
    const logX = ref(baseLogX);
    const logY = ref(baseLogY);
    const logZ = ref(baseLogZ);
    let probeDirection = 1;
    if (probeIndex >= 3) probeDirection = -1;
    const probeAxis = probeIndex % 3;
    if (probeAxis === 0) logX.v = logX.v + probeDirection * probeOffset;
    if (probeAxis === 1) logY.v = logY.v + probeDirection * probeOffset;
    if (probeAxis === 2) logZ.v = logZ.v + probeDirection * probeOffset;

    const bestScore = ref(0);
    numericOptimizeCandidate(logX, logY, logZ, g, bestScore, evaluationCount, iterationCount);

    const sideA = ref(0);
    const sideB = ref(0);
    const sideC = ref(0);
    numericSidesFromLog(logX.v, logY.v, logZ.v, sideA, sideB, sideC);

    const score = ref(0);
    const maxResidual = ref(0);
    if (numericResidualsForSides(sideA.v, sideB.v, sideC.v, g, score, maxResidual)) {
      if (maxResidual.v <= 0.000001 && !numericSameSideSet(sideA.v, sideB.v, sideC.v, solvedA, solvedB, solvedC)) return true;
    }
  }

  return false;
}

function numericScoreFromResiduals(residuals) {
  let score = 0;
  for (const residual of residuals) {
    score = score + sq(residual);
  }
  return score;
}

// ByRef x1, x2, x3 → Rückgabe [x1, x2, x3] oder null (Determinante zu klein).
function numericSolveLinear3x3(a11, a12, a13, a21, a22, a23, a31, a32, a33, rhs1, rhs2, rhs3) {
  const determinant = a11 * (a22 * a33 - a23 * a32) - a12 * (a21 * a33 - a23 * a31) + a13 * (a21 * a32 - a22 * a31);
  if (abs(determinant) <= 0.000000000000000001) return null;

  const x1 = (rhs1 * (a22 * a33 - a23 * a32) - a12 * (rhs2 * a33 - a23 * rhs3) + a13 * (rhs2 * a32 - a22 * rhs3)) / determinant;
  const x2 = (a11 * (rhs2 * a33 - a23 * rhs3) - rhs1 * (a21 * a33 - a23 * a31) + a13 * (a21 * rhs3 - rhs2 * a31)) / determinant;
  const x3 = (a11 * (a22 * rhs3 - rhs2 * a32) - a12 * (a21 * rhs3 - rhs2 * a31) + rhs1 * (a21 * a32 - a22 * a31)) / determinant;
  return [x1, x2, x3];
}

// ByRef: logX, logY, logZ, bestScore, evaluationCount, iterationCount
function numericRefineCandidate(logX, logY, logZ, g, bestScore, evaluationCount, iterationCount) {
  let damping = 0.001;
  const stepSize = 0.00001;

  for (let iteration = 1; iteration <= 80; iteration++) {
    iterationCount.v = iterationCount.v + 1;
    const baseResiduals = [];
    evaluationCount.v = evaluationCount.v + 1;
    if (!numericResidualVectorForLogs(logX.v, logY.v, logZ.v, g, baseResiduals)) break;

    const currentScore = numericScoreFromResiduals(baseResiduals);
    if (currentScore < bestScore.v) bestScore.v = currentScore;

    const shiftedResiduals = [];
    const columnX = [];
    const columnY = [];
    const columnZ = [];

    evaluationCount.v = evaluationCount.v + 1;
    if (!numericResidualVectorForLogs(logX.v + stepSize, logY.v, logZ.v, g, shiftedResiduals)) break;
    if (!numericBuildResidualColumn(baseResiduals, shiftedResiduals, stepSize, columnX)) break;

    evaluationCount.v = evaluationCount.v + 1;
    if (!numericResidualVectorForLogs(logX.v, logY.v + stepSize, logZ.v, g, shiftedResiduals)) break;
    if (!numericBuildResidualColumn(baseResiduals, shiftedResiduals, stepSize, columnY)) break;

    evaluationCount.v = evaluationCount.v + 1;
    if (!numericResidualVectorForLogs(logX.v, logY.v, logZ.v + stepSize, g, shiftedResiduals)) break;
    if (!numericBuildResidualColumn(baseResiduals, shiftedResiduals, stepSize, columnZ)) break;

    const normal11 = numericVectorDot(columnX, columnX) + damping;
    const normal12 = numericVectorDot(columnX, columnY);
    const normal13 = numericVectorDot(columnX, columnZ);
    const normal22 = numericVectorDot(columnY, columnY) + damping;
    const normal23 = numericVectorDot(columnY, columnZ);
    const normal33 = numericVectorDot(columnZ, columnZ) + damping;
    const rhs1 = -numericVectorDot(columnX, baseResiduals);
    const rhs2 = -numericVectorDot(columnY, baseResiduals);
    const rhs3 = -numericVectorDot(columnZ, baseResiduals);

    const delta = numericSolveLinear3x3(normal11, normal12, normal13, normal12, normal22, normal23, normal13, normal23, normal33, rhs1, rhs2, rhs3);
    if (delta === null) break;
    let deltaX = delta[0];
    let deltaY = delta[1];
    let deltaZ = delta[2];

    const deltaNorm = sqrt(sq(deltaX) + sq(deltaY) + sq(deltaZ));
    if (deltaNorm > 1) {
      deltaX = deltaX / deltaNorm;
      deltaY = deltaY / deltaNorm;
      deltaZ = deltaZ / deltaNorm;
    }

    const trialX = logX.v + deltaX;
    const trialY = logY.v + deltaY;
    const trialZ = logZ.v + deltaZ;
    const trialScore = numericResidualScore(trialX, trialY, trialZ, g, evaluationCount);

    if (trialScore < bestScore.v) {
      logX.v = trialX;
      logY.v = trialY;
      logZ.v = trialZ;
      bestScore.v = trialScore;
      damping = damping * 0.3;
      if (bestScore.v < 0.000000000000000000000001) break;
    } else {
      damping = damping * 10;
      if (damping > 1000000000000) break;
    }
  }
}

// ByRef: evaluationCount
function numericResidualScore(logX, logY, logZ, g, evaluationCount) {
  evaluationCount.v = evaluationCount.v + 1;

  const sideA = ref(0);
  const sideB = ref(0);
  const sideC = ref(0);
  numericSidesFromLog(logX, logY, logZ, sideA, sideB, sideC);

  const score = ref(0);
  const maxResidual = ref(0);
  if (!numericResidualsForSides(sideA.v, sideB.v, sideC.v, g, score, maxResidual)) return 1e30;
  return score.v;
}

// ByRef: logX, logY, logZ, bestScore, evaluationCount, iterationCount
function numericOptimizeCandidate(logX, logY, logZ, g, bestScore, evaluationCount, iterationCount) {
  bestScore.v = numericResidualScore(logX.v, logY.v, logZ.v, g, evaluationCount);
  let stepSize = 1.6;

  for (let iteration = 1; iteration <= 45; iteration++) {
    iterationCount.v = iterationCount.v + 1;
    let improved = false;
    for (let axis = 0; axis <= 2; axis++) {
      for (let direction = -1; direction <= 1; direction += 2) {
        let trialX = logX.v;
        let trialY = logY.v;
        let trialZ = logZ.v;
        if (axis === 0) trialX = trialX + direction * stepSize;
        if (axis === 1) trialY = trialY + direction * stepSize;
        if (axis === 2) trialZ = trialZ + direction * stepSize;

        const trialScore = numericResidualScore(trialX, trialY, trialZ, g, evaluationCount);
        if (trialScore < bestScore.v) {
          logX.v = trialX;
          logY.v = trialY;
          logZ.v = trialZ;
          bestScore.v = trialScore;
          improved = true;
        }
      }
    }

    if (!improved) stepSize = stepSize * 0.55;
    if (stepSize < 0.0000001) break;
  }

  numericRefineCandidate(logX, logY, logZ, g, bestScore, evaluationCount, iterationCount);
  // Web (Prüfrunde 05.12.2026): Bleibt das Levenberg-Marquardt-Verfahren mit hoher Dämpfung knapp neben der Lösung
  // stehen (Fehler um 1e-11 statt 1e-24), schliesst ein neuer Lauf mit frischer Dämpfung meist ab. Vorher fehlten
  // dadurch Lösungen (z. B. h_c = 0.12497…, r = 0.06039…, R = 0.5).
  for (let restart = 1; restart <= 3; restart++) {
    if (bestScore.v < 0.000000000000000000000001) break;
    const scoreBefore = bestScore.v;
    numericRefineCandidate(logX, logY, logZ, g, bestScore, evaluationCount, iterationCount);
    if (!(bestScore.v < scoreBefore * 0.5)) break;
  }
}

// Ein Kandidat mit extremem Seitenverhältnis (grösste Seite über dem 1e6-fachen der kleinsten) ist entartet: Bei
// abhängigen Angaben (z. B. b, α und h_c = b·sin α) läuft die Suche sonst zu einem Dreieck mit einem Winkel nahe 0°
// und riesigen Seiten.
function numericCandidateIsUsable(sideA, sideB, sideC) {
  const smallest = min(sideA, min(sideB, sideC));
  const largest = max(sideA, max(sideB, sideC));
  return smallest > 0 && largest <= 1000000 * smallest;
}

// Hinweis, wenn es mehr als die zwei angezeigten Lösungen gibt (1 und 2, extra ist eine weitere): Ist die weitere ein
// Spiegelbild einer angezeigten, nennt er die vertauschten Seiten.
function moreSolutionsHint(sideA1, sideB1, sideC1, sideA2, sideB2, sideC2, extraA, extraB, extraC) {
  for (let shownIndex = 1; shownIndex <= 2; shownIndex++) {
    let shownA = sideA1;
    let shownB = sideB1;
    let shownC = sideC1;
    if (shownIndex === 2) {
      shownA = sideA2;
      shownB = sideB2;
      shownC = sideC2;
    }
    if (numericSameSideSet(shownA, shownB, shownC, extraA, extraB, extraC)) {
      const tolerance = max(shownA, max(shownB, shownC)) * 0.001;
      if (abs(shownA - extraA) <= tolerance) return 'Durch Vertauschen von b und c entstehen weitere Lösungen.';
      if (abs(shownB - extraB) <= tolerance) return 'Durch Vertauschen von a und c entstehen weitere Lösungen.';
      if (abs(shownC - extraC) <= tolerance) return 'Durch Vertauschen von a und b entstehen weitere Lösungen.';
    }
  }
  return 'Es gibt weitere passende Dreiecke; angezeigt werden zwei davon.';
}

function numericSameSideSet(sideA1, sideB1, sideC1, sideA2, sideB2, sideC2) {
  const smallest1 = min(sideA1, min(sideB1, sideC1));
  const largest1 = max(sideA1, max(sideB1, sideC1));
  const middle1 = sideA1 + sideB1 + sideC1 - smallest1 - largest1;
  const smallest2 = min(sideA2, min(sideB2, sideC2));
  const largest2 = max(sideA2, max(sideB2, sideC2));
  const middle2 = sideA2 + sideB2 + sideC2 - smallest2 - largest2;
  // rein relativ (Web, Prüfrunde 05.12.2026): mit dem früheren Mindestwert 1e-5 galten bei Seiten um 1e-6 alle Dreiecke als gleich
  const tolerance = max(largest1, largest2) * 0.001;
  return abs(smallest1 - smallest2) <= tolerance && abs(middle1 - middle2) <= tolerance && abs(largest1 - largest2) <= tolerance;
}

function numericSameTriangle(sideA1, sideB1, sideC1, sideA2, sideB2, sideC2) {
  const reference = max(max(sideA1, max(sideB1, sideC1)), max(sideA2, max(sideB2, sideC2)));
  const tolerance = reference * 0.0001;
  return abs(sideA1 - sideA2) <= tolerance && abs(sideB1 - sideB2) <= tolerance && abs(sideC1 - sideC2) <= tolerance;
}

// ByRef: lines
function numericAppendTexLine(lines, lineText) {
  if (xTrim(lineText) === '') return;
  if (xTrim(lines.v) !== '') lines.v = lines.v + '\\\\';
  lines.v = lines.v + lineText;
}

function numericAlignedTex(lines) {
  if (xTrim(lines) === '') return '';
  return '\\begin{aligned}' + lines + '\\end{aligned}';
}

// ByRef: targetText
function numericAppendTargetDetail(targetText, label, valueText) {
  if (xTrim(valueText) === '') return;
  if (xTrim(targetText.v) !== '') targetText.v = targetText.v + ', ';
  targetText.v = targetText.v + label + ' = ' + valueText;
}

// ByRef: symbolicLines, substitutedLines (im Desktop derzeit ohne Aufrufer)
function numericAppendTargetLine(symbolicLines, substitutedLines, symbolText, targetText, valueText) {
  if (xTrim(valueText) === '') return;
  numericAppendTexLine(symbolicLines, symbolText + '&=' + targetText);
  numericAppendTexLine(substitutedLines, symbolText + '&=' + valueText);
}

function numericTargetDetail(g, startCount, evaluationCount, iterationCount) {
  const targets = ref('');
  if (g.givenA > 0) numericAppendTargetDetail(targets, 'a', traceNumber(g.givenA));
  if (g.givenB > 0) numericAppendTargetDetail(targets, 'b', traceNumber(g.givenB));
  if (g.givenC > 0) numericAppendTargetDetail(targets, 'c', traceNumber(g.givenC));
  if (g.givenAlpha > 0) numericAppendTargetDetail(targets, 'Alpha', formatExact(g.givenAlpha * 180 / piValue(), 12) + '°');
  if (g.givenBeta > 0) numericAppendTargetDetail(targets, 'Beta', formatExact(g.givenBeta * 180 / piValue(), 12) + '°');
  if (g.givenGamma > 0) numericAppendTargetDetail(targets, 'Gamma', formatExact(g.givenGamma * 180 / piValue(), 12) + '°');
  if (g.forceRight && g.givenGamma === 0) numericAppendTargetDetail(targets, 'Gamma', '90°');
  if (g.givenHeightA > 0) numericAppendTargetDetail(targets, 'h_a', traceNumber(g.givenHeightA));
  if (g.givenHeightB > 0) numericAppendTargetDetail(targets, 'h_b', traceNumber(g.givenHeightB));
  if (g.givenHeightC > 0) numericAppendTargetDetail(targets, 'h_c', traceNumber(g.givenHeightC));
  if (g.givenArea > 0) numericAppendTargetDetail(targets, 'F', traceNumber(g.givenArea));
  if (g.givenPerimeter > 0) numericAppendTargetDetail(targets, 'U', traceNumber(g.givenPerimeter));
  if (g.givenSemiperimeter > 0) numericAppendTargetDetail(targets, 's', traceNumber(g.givenSemiperimeter));
  if (g.givenInradius > 0) numericAppendTargetDetail(targets, 'r', traceNumber(g.givenInradius));
  if (g.givenCircumradius > 0) numericAppendTargetDetail(targets, 'R', traceNumber(g.givenCircumradius));

  if (xTrim(targets.v) === '') targets.v = 'deine Eingaben';

  let detail;
  detail = 'Zielwerte aus deinen Eingaben: ' + targets.v + '.';
  detail = detail + EOL + 'Ablauf:';
  detail = detail + EOL + '1. Die App probiert Startwerte für a, b und c.';
  detail = detail + EOL + '2. Aus diesen Seiten berechnet sie Winkel, Höhen, Umfang und Kreiswerte zurück.';
  detail = detail + EOL + '3. Jeder berechnete Wert wird mit deinem Zielwert verglichen.';
  detail = detail + EOL + '4. Die Abweichungen werden zum Fehlermass E zusammengefasst.';
  detail = detail + EOL + '5. Dann werden a, b und c verbessert, bis E fast 0 ist und alle Angaben gleichzeitig passen.';
  detail = detail + EOL + 'Dieser Lauf: ' + cstrInt(startCount) + ' Startversuche, ' + cstrInt(evaluationCount) + ' Fehlerprüfungen, ' + cstrInt(iterationCount) + ' Verbesserungsrunden.';
  return detail;
}

// ByRef: symbolicTargets, substitutedTargets
function numericAppendTargetSummary(symbolicTargets, substitutedTargets, symbolText, valueText) {
  if (xTrim(valueText) === '') return;
  if (xTrim(symbolicTargets.v) !== '') symbolicTargets.v = symbolicTargets.v + ',\\ ';
  if (xTrim(substitutedTargets.v) !== '') substitutedTargets.v = substitutedTargets.v + ',\\ ';
  let targetSymbol = symbolText + '_0';
  if (textEquals(symbolText, 'h_a')) targetSymbol = 'h_{a,0}';
  if (textEquals(symbolText, 'h_b')) targetSymbol = 'h_{b,0}';
  if (textEquals(symbolText, 'h_c')) targetSymbol = 'h_{c,0}';
  symbolicTargets.v = symbolicTargets.v + targetSymbol;
  substitutedTargets.v = substitutedTargets.v + targetSymbol + '=' + valueText;
}

// ByRef: symbolicFormula, substitutedFormula
function numericSearchSummaryFormulas(g, solvedA, solvedB, solvedC, solvedAlpha, solvedBeta, solvedGamma, startCount, evaluationCount, iterationCount, symbolicFormula, substitutedFormula) {
  const symbolicLines = ref('');
  const substitutedLines = ref('');
  const symbolicTargets = ref('');
  const substitutedTargets = ref('');

  numericAppendTargetSummary(symbolicTargets, substitutedTargets, 'a', g.givenA > 0 ? traceSideTex(g.givenA) : '');
  numericAppendTargetSummary(symbolicTargets, substitutedTargets, 'b', g.givenB > 0 ? traceSideTex(g.givenB) : '');
  numericAppendTargetSummary(symbolicTargets, substitutedTargets, 'c', g.givenC > 0 ? traceSideTex(g.givenC) : '');
  numericAppendTargetSummary(symbolicTargets, substitutedTargets, '\\alpha', g.givenAlpha > 0 ? traceAngleTex(g.givenAlpha) : '');
  numericAppendTargetSummary(symbolicTargets, substitutedTargets, '\\beta', g.givenBeta > 0 ? traceAngleTex(g.givenBeta) : '');
  numericAppendTargetSummary(symbolicTargets, substitutedTargets, '\\gamma', g.givenGamma > 0 ? traceAngleTex(g.givenGamma) : '');
  if (g.forceRight && g.givenGamma === 0) numericAppendTargetSummary(symbolicTargets, substitutedTargets, '\\gamma', traceAngleTex(piValue() / 2));
  numericAppendTargetSummary(symbolicTargets, substitutedTargets, 'h_a', g.givenHeightA > 0 ? traceSideTex(g.givenHeightA) : '');
  numericAppendTargetSummary(symbolicTargets, substitutedTargets, 'h_b', g.givenHeightB > 0 ? traceSideTex(g.givenHeightB) : '');
  numericAppendTargetSummary(symbolicTargets, substitutedTargets, 'h_c', g.givenHeightC > 0 ? traceSideTex(g.givenHeightC) : '');
  numericAppendTargetSummary(symbolicTargets, substitutedTargets, 'F', g.givenArea > 0 ? traceSideTex(g.givenArea) : '');
  numericAppendTargetSummary(symbolicTargets, substitutedTargets, 'U', g.givenPerimeter > 0 ? traceSideTex(g.givenPerimeter) : '');
  numericAppendTargetSummary(symbolicTargets, substitutedTargets, 's', g.givenSemiperimeter > 0 ? traceSideTex(g.givenSemiperimeter) : '');
  numericAppendTargetSummary(symbolicTargets, substitutedTargets, 'r', g.givenInradius > 0 ? traceSideTex(g.givenInradius) : '');
  numericAppendTargetSummary(symbolicTargets, substitutedTargets, 'R', g.givenCircumradius > 0 ? traceSideTex(g.givenCircumradius) : '');

  if (xTrim(symbolicTargets.v) === '') symbolicTargets.v = '\\text{Eingaben}';
  if (xTrim(substitutedTargets.v) === '') substitutedTargets.v = '\\text{Eingaben}';

  numericAppendTexLine(symbolicLines, '\\text{Zielwerte}&\\quad ' + symbolicTargets.v);
  numericAppendTexLine(symbolicLines, '\\text{gesucht}&\\quad a,b,c');
  numericAppendTexLine(symbolicLines, 'E&=\\sum(\\text{berechnet}-\\text{Ziel})^2\\to 0');
  numericAppendTexLine(substitutedLines, '\\text{Zielwerte}&\\quad ' + substitutedTargets.v);
  numericAppendTexLine(substitutedLines, '\\text{Suche}&\\quad ' + cstrInt(startCount) + '\\text{ Starts},\\ ' + cstrInt(evaluationCount) + '\\text{ Prüfungen},\\ ' + cstrInt(iterationCount) + '\\text{ Runden}');
  numericAppendTexLine(substitutedLines, 'a&=' + traceSideTex(solvedA) + ',\\quad b=' + traceSideTex(solvedB) + ',\\quad c=' + traceSideTex(solvedC));
  numericAppendTexLine(substitutedLines, '\\alpha&=' + traceAngleTex(solvedAlpha) + ',\\quad \\beta=' + traceAngleTex(solvedBeta) + ',\\quad \\gamma=' + traceAngleTex(solvedGamma));
  numericAppendTexLine(substitutedLines, 'E&\\approx 0');

  symbolicFormula.v = numericAlignedTex(symbolicLines.v);
  substitutedFormula.v = numericAlignedTex(substitutedLines.v);
}

// ByRef: symbolicFormula, substitutedFormula (im Desktop derzeit ohne Aufrufer)
function numericConstraintFormulas(g, solvedA, solvedB, solvedC, solvedAlpha, solvedBeta, solvedGamma, symbolicFormula, substitutedFormula) {
  const solvedArea = triangleArea(solvedA, solvedB, solvedC);
  const solvedPerimeter = solvedA + solvedB + solvedC;
  const solvedSemiperimeter = solvedPerimeter / 2;
  const solvedInradius = solvedArea / solvedSemiperimeter;
  const solvedCircumradius = solvedA * solvedB * solvedC / (4 * solvedArea);
  void solvedInradius;
  void solvedCircumradius;
  const symbolicLines = ref('');
  const substitutedLines = ref('');

  numericAppendTexLine(symbolicLines, 's&=\\frac{a+b+c}{2}');
  numericAppendTexLine(symbolicLines, 'F&=\\sqrt{s(s-a)(s-b)(s-c)}');
  numericAppendTexLine(substitutedLines, 's&=' + traceSideTex(solvedSemiperimeter));
  numericAppendTexLine(substitutedLines, 'F&=' + traceSideTex(solvedArea));

  if (g.givenA > 0) {
    numericAppendTexLine(symbolicLines, 'a&=a_0');
    numericAppendTexLine(substitutedLines, 'a&=' + traceSideTex(g.givenA));
  }
  if (g.givenB > 0) {
    numericAppendTexLine(symbolicLines, 'b&=b_0');
    numericAppendTexLine(substitutedLines, 'b&=' + traceSideTex(g.givenB));
  }
  if (g.givenC > 0) {
    numericAppendTexLine(symbolicLines, 'c&=c_0');
    numericAppendTexLine(substitutedLines, 'c&=' + traceSideTex(g.givenC));
  }

  if (g.givenAlpha > 0) {
    numericAppendTexLine(symbolicLines, '\\alpha&=\\arccos\\left(\\frac{b^2+c^2-a^2}{2bc}\\right)=\\alpha_0');
    numericAppendTexLine(substitutedLines, '\\alpha&=' + traceAngleTex(g.givenAlpha));
  }
  if (g.givenBeta > 0) {
    numericAppendTexLine(symbolicLines, '\\beta&=\\arccos\\left(\\frac{a^2+c^2-b^2}{2ac}\\right)=\\beta_0');
    numericAppendTexLine(substitutedLines, '\\beta&=' + traceAngleTex(g.givenBeta));
  }
  if (g.givenGamma > 0) {
    numericAppendTexLine(symbolicLines, '\\gamma&=\\arccos\\left(\\frac{a^2+b^2-c^2}{2ab}\\right)=\\gamma_0');
    numericAppendTexLine(substitutedLines, '\\gamma&=' + traceAngleTex(g.givenGamma));
  }
  if (g.forceRight) {
    numericAppendTexLine(symbolicLines, '\\gamma&=\\arccos\\left(\\frac{a^2+b^2-c^2}{2ab}\\right)=90^{\\circ}');
    numericAppendTexLine(substitutedLines, '\\gamma&=' + traceAngleTex(solvedGamma));
  }

  if (g.givenHeightA > 0) {
    numericAppendTexLine(symbolicLines, 'h_a&=\\frac{2F}{a}=h_{a,0}');
    numericAppendTexLine(substitutedLines, 'h_a&=' + traceSideTex(g.givenHeightA));
  }
  if (g.givenHeightB > 0) {
    numericAppendTexLine(symbolicLines, 'h_b&=\\frac{2F}{b}=h_{b,0}');
    numericAppendTexLine(substitutedLines, 'h_b&=' + traceSideTex(g.givenHeightB));
  }
  if (g.givenHeightC > 0) {
    numericAppendTexLine(symbolicLines, 'h_c&=\\frac{2F}{c}=h_{c,0}');
    numericAppendTexLine(substitutedLines, 'h_c&=' + traceSideTex(g.givenHeightC));
  }

  if (g.givenArea > 0) {
    numericAppendTexLine(symbolicLines, 'F&=F_0');
    numericAppendTexLine(substitutedLines, 'F&=' + traceSideTex(solvedArea) + '=' + traceSideTex(g.givenArea));
  }
  if (g.givenPerimeter > 0) {
    numericAppendTexLine(symbolicLines, 'U&=a+b+c=U_0');
    numericAppendTexLine(substitutedLines, 'U&=' + traceSideTex(g.givenPerimeter));
  }
  if (g.givenSemiperimeter > 0) {
    numericAppendTexLine(symbolicLines, 's&=s_0');
    numericAppendTexLine(substitutedLines, 's&=' + traceSideTex(solvedSemiperimeter) + '=' + traceSideTex(g.givenSemiperimeter));
  }
  if (g.givenInradius > 0) {
    numericAppendTexLine(symbolicLines, 'r&=\\frac{F}{s}=r_0');
    numericAppendTexLine(substitutedLines, 'r&=' + traceSideTex(g.givenInradius));
  }
  if (g.givenCircumradius > 0) {
    numericAppendTexLine(symbolicLines, 'R&=\\frac{abc}{4F}=R_0');
    numericAppendTexLine(substitutedLines, 'R&=' + traceSideTex(g.givenCircumradius));
  }

  symbolicFormula.v = numericAlignedTex(symbolicLines.v);
  substitutedFormula.v = numericAlignedTex(substitutedLines.v);
}

// ByRef: symbolicFormula, substitutedFormula (im Desktop derzeit ohne Aufrufer)
function numericSolvedFormulas(solvedA, solvedB, solvedC, solvedAlpha, solvedBeta, solvedGamma, symbolicFormula, substitutedFormula) {
  symbolicFormula.v = '\\begin{aligned}\\text{gesucht}&\\quad a,b,c\\\\\\text{Fehlermass }E&=\\sum(\\text{berechnet}-\\text{Ziel})^2\\\\E&\\approx 0\\Rightarrow\\text{alle Eingaben passen}\\end{aligned}';
  substitutedFormula.v = '\\begin{aligned}a&=' + traceSideTex(solvedA) + '\\\\b&=' + traceSideTex(solvedB) + '\\\\c&=' + traceSideTex(solvedC) + '\\\\\\alpha&=' + traceAngleTex(solvedAlpha) + '\\\\\\beta&=' + traceAngleTex(solvedBeta) + '\\\\\\gamma&=' + traceAngleTex(solvedGamma) + '\\\\E&\\approx 0\\end{aligned}';
}

// Nicht aufgerufene Desktop-Helfer bleiben für den Methodenvergleich erhalten.
void numericAppendTargetLine;
void numericConstraintFormulas;
void numericSolvedFormulas;

// ByRef: steps, numericSolution, message
// Vorschritte aus der Propagation, die einen Winkel mit arcsin bestimmen (aus Umkreisradius, Höhe oder Fläche und
// Seiten), liefern den spitzen Wert. Hat die numerische Lösung dort den stumpfen Winkel, passt der Schritt nicht zu
// ihr und fällt aus ihrem Lösungsweg; die Numerik rechnet ohnehin direkt aus den Eingaben.
function numericRemoveObtuseAsinSteps(solution) {
  if (solution === null) return;
  const kPi = piValue();
  let numericStepIndex = -1;
  for (let stepIndex = 0; stepIndex < solution.traceSteps.length; stepIndex++) {
    if (numericStepIndex < 0 && textEquals(solution.traceSteps[stepIndex].title, 'Numerischer Lösungsweg.')) numericStepIndex = stepIndex;
  }
  for (let stepIndex = numericStepIndex - 1; stepIndex >= 0; stepIndex--) {
    const stepInfo = solution.traceSteps[stepIndex];
    const angleName = textNthField(stepInfo.title, ' aus ', 1);
    let angleValue = 0;
    if (textEquals(angleName, 'α')) angleValue = solution.alpha;
    if (textEquals(angleName, 'β')) angleValue = solution.beta;
    if (textEquals(angleName, 'γ')) angleValue = solution.gamma;
    if (angleValue > kPi / 2 + angleTolerance(kPi) && textContains(stepInfo.symbolicFormula, '\\arcsin')) solution.traceSteps.splice(stepIndex, 1);
  }
}

function trySolveNumericFallback(givenA, givenB, givenC, givenAlpha, givenBeta, givenGamma, givenHeightA, givenHeightB, givenHeightC, givenArea, givenPerimeter, givenSemiperimeter, givenInradius, givenCircumradius, forceRight, steps, numericSolution, message) {
  numericSolution.v = null;
  message.v = '';
  numericSmoothResiduals = false;
  if (numericConstraintCount(givenA, givenB, givenC, givenAlpha, givenBeta, givenGamma, givenHeightA, givenHeightB, givenHeightC, givenArea, givenPerimeter, givenSemiperimeter, givenInradius, givenCircumradius, forceRight) < 3) return false;
  if (numericOnlySideOppositeAngleAndCircumradius(givenA, givenB, givenC, givenAlpha, givenBeta, givenGamma, givenHeightA, givenHeightB, givenHeightC, givenArea, givenPerimeter, givenSemiperimeter, givenInradius, givenCircumradius, forceRight)) {
    message.v = 'Fehler: Eine Seite, ihr Gegenwinkel und der Umkreisradius bestimmen das Dreieck nicht eindeutig. Diese drei Angaben hängen über Seite = 2R sin(Gegenwinkel) zusammen; ergänze z. B. noch einen weiteren Winkel, eine weitere Seite, eine Höhe, Fläche oder Umfang.';
    return false;
  }
  // Eine reine SSA-Angabe ohne Lösung darf die Numerik nicht als fast entartetes Dreieck
  // "lösen"; sie bekommt eine eigene Meldung.
  if (!forceRight) {
    const impossibleSsaText = impossibleSsaMessage(givenA, givenB, givenC, givenAlpha, givenBeta, givenGamma, givenHeightA, givenHeightB, givenHeightC, givenArea, givenPerimeter, givenSemiperimeter, givenInradius, givenCircumradius);
    if (impossibleSsaText !== '') {
      message.v = impossibleSsaText;
      return false;
    }
  }

  // Eine Seite muss kürzer als der halbe Umfang sein (Web, Prüfrunde 05.12.2026): Sonst liefe die Suche zu einem flachen
  // Scheindreieck (a = 6, U = 12: b + c = a).
  const sidePerimeterText = sidePerimeterMessage(givenA, givenB, givenC, givenPerimeter, givenSemiperimeter);
  if (sidePerimeterText !== '') {
    message.v = sidePerimeterText;
    return false;
  }

  // gOriginal: die Eingaben für Anzeige und Prüfung; g: dieselben Angaben in Einheiten der Bezugslänge für die Suche.
  const gOriginal = { givenA, givenB, givenC, givenAlpha, givenBeta, givenGamma, givenHeightA, givenHeightB, givenHeightC, givenArea, givenPerimeter, givenSemiperimeter, givenInradius, givenCircumradius, forceRight };
  const referenceLength = numericReferenceLength(gOriginal);
  const g = numericScaledGiven(gOriginal, referenceLength);
  const scale = numericBaseScale(g.givenA, g.givenB, g.givenC, g.givenHeightA, g.givenHeightB, g.givenHeightC, g.givenArea, g.givenPerimeter, g.givenSemiperimeter, g.givenInradius, g.givenCircumradius);
  const startX = [];
  const startY = [];
  const startZ = [];

  const seedA = g.givenA > 0 ? g.givenA : scale;
  const seedB = g.givenB > 0 ? g.givenB : scale;
  const seedC = g.givenC > 0 ? g.givenC : scale;
  numericAddStartFromSides(startX, startY, startZ, seedA, seedB, seedC);
  numericAddStartFromSides(startX, startY, startZ, scale, scale, scale);
  numericAddStartFromSides(startX, startY, startZ, 0.75 * scale, scale, 1.25 * scale);
  numericAddStartFromSides(startX, startY, startZ, scale, 0.75 * scale, 1.25 * scale);
  numericAddStartFromSides(startX, startY, startZ, 1.25 * scale, 0.75 * scale, scale);
  // Zwei gegebene Seiten (Web, Prüfrunde 05.12.2026): die dritte über ihren ganzen möglichen Bereich |x − y| < z < x + y
  // anfahren. Bei a, b und r gibt es oft zwei Dreiecke; die Startwerte oben fanden das zweite nicht immer.
  const givenSideCount = (g.givenA > 0 ? 1 : 0) + (g.givenB > 0 ? 1 : 0) + (g.givenC > 0 ? 1 : 0);
  if (givenSideCount === 2) {
    for (const fraction of [0.08, 0.25, 0.42, 0.58, 0.75, 0.92]) {
      if (g.givenC === 0) numericAddStartFromSides(startX, startY, startZ, g.givenA, g.givenB, abs(g.givenA - g.givenB) + fraction * (g.givenA + g.givenB - abs(g.givenA - g.givenB)));
      if (g.givenB === 0) numericAddStartFromSides(startX, startY, startZ, g.givenA, abs(g.givenA - g.givenC) + fraction * (g.givenA + g.givenC - abs(g.givenA - g.givenC)), g.givenC);
      if (g.givenA === 0) numericAddStartFromSides(startX, startY, startZ, abs(g.givenB - g.givenC) + fraction * (g.givenB + g.givenC - abs(g.givenB - g.givenC)), g.givenB, g.givenC);
    }
  }

  const factors = [0.45, 1.0, 2.2];
  const excessBase = scale / 2;
  for (const factorX of factors) {
    for (const factorY of factors) {
      for (const factorZ of factors) {
        startX.push(log(excessBase * factorX));
        startY.push(log(excessBase * factorY));
        startZ.push(log(excessBase * factorZ));
      }
    }
  }

  const candidateA = [];
  const candidateB = [];
  const candidateC = [];
  const candidateScore = [];
  const numericEvaluationCount = ref(0);
  const numericIterationCount = ref(0);
  const numericStartCount = startX.length;

  for (let i = 0; i < startX.length; i++) {
    const logX = ref(startX[i]);
    const logY = ref(startY[i]);
    const logZ = ref(startZ[i]);
    const bestScore = ref(0);
    numericOptimizeCandidate(logX, logY, logZ, g, bestScore, numericEvaluationCount, numericIterationCount);

    const sideA = ref(0);
    const sideB = ref(0);
    const sideC = ref(0);
    numericSidesFromLog(logX.v, logY.v, logZ.v, sideA, sideB, sideC);

    const score = ref(0);
    const maxResidual = ref(0);
    if (numericResidualsForSides(sideA.v, sideB.v, sideC.v, g, score, maxResidual)) {
      if (maxResidual.v <= 0.000001 && numericCandidateIsUsable(sideA.v, sideB.v, sideC.v) && !numericCandidateIsDegenerate(sideA.v, sideB.v, sideC.v, g)) {
        let isNewCandidate = true;
        for (let candidateIndex = 0; candidateIndex < candidateA.length; candidateIndex++) {
          if (numericSameTriangle(sideA.v, sideB.v, sideC.v, candidateA[candidateIndex], candidateB[candidateIndex], candidateC[candidateIndex])) {
            isNewCandidate = false;
            if (score.v < candidateScore[candidateIndex]) {
              candidateA[candidateIndex] = sideA.v;
              candidateB[candidateIndex] = sideB.v;
              candidateC[candidateIndex] = sideC.v;
              candidateScore[candidateIndex] = score.v;
            }
          }
        }

        if (isNewCandidate) {
          candidateA.push(sideA.v);
          candidateB.push(sideB.v);
          candidateC.push(sideC.v);
          candidateScore.push(score.v);
        }
      }
    }
  }

  // Gespiegelte Beschriftungen der gefundenen Dreiecke: Behandeln die Angaben zwei Seiten gleich, ist auch das
  // Spiegelbild eine Lösung, die die Suche nicht immer von selbst trifft.
  const foundCount = candidateA.length;
  for (let foundIndex = 0; foundIndex < foundCount; foundIndex++) {
    for (let swapIndex = 1; swapIndex <= 3; swapIndex++) {
      let mirroredA = candidateA[foundIndex];
      let mirroredB = candidateB[foundIndex];
      let mirroredC = candidateC[foundIndex];
      if (swapIndex === 1) {
        mirroredA = candidateB[foundIndex];
        mirroredB = candidateA[foundIndex];
      } else if (swapIndex === 2) {
        mirroredA = candidateC[foundIndex];
        mirroredC = candidateA[foundIndex];
      } else {
        mirroredB = candidateC[foundIndex];
        mirroredC = candidateB[foundIndex];
      }
      const mirroredScore = ref(0);
      const mirroredMaxResidual = ref(0);
      if (numericResidualsForSides(mirroredA, mirroredB, mirroredC, g, mirroredScore, mirroredMaxResidual)) {
        if (mirroredMaxResidual.v <= 0.000001) {
          let isNewMirror = true;
          for (let mirrorCandidateIndex = 0; mirrorCandidateIndex < candidateA.length; mirrorCandidateIndex++) {
            if (numericSameTriangle(mirroredA, mirroredB, mirroredC, candidateA[mirrorCandidateIndex], candidateB[mirrorCandidateIndex], candidateC[mirrorCandidateIndex])) isNewMirror = false;
          }
          if (isNewMirror) {
            candidateA.push(mirroredA);
            candidateB.push(mirroredB);
            candidateC.push(mirroredC);
            candidateScore.push(mirroredScore.v);
          }
        }
      }
    }
  }

  if (candidateA.length - 1 < 0) return false;

  // Lösung 1 bleibt das beste gesuchte Dreieck (die Spiegelbilder kommen nur als Lösung 2 in Frage).
  let bestIndex = 0;
  for (let bestCandidateIndex = 1; bestCandidateIndex < foundCount; bestCandidateIndex++) {
    if (candidateScore[bestCandidateIndex] < candidateScore[bestIndex]) bestIndex = bestCandidateIndex;
  }
  // Das nächstbeste, vom besten verschiedene Dreieck wird Lösung 2; ein formverschiedenes (nicht nur mit vertauschten
  // Seiten) hat Vorrang.
  // Nur Web (Prüfrunde 05.12.): Bei sehr flachen Dreiecken bleibt die Suche manchmal in einer flachen Mulde neben der
  // Lösung stehen (Fehlermass um 1e-13 statt 1e-28). Ein solcher Punkt erfüllt die Angaben nur ungefähr und ist keine
  // zweite Lösung, wenn die beste Lösung exakt ist.
  const bestIsExact = candidateScore[bestIndex] < 1e-20;
  let secondIndex = -1;
  for (let secondPass = 1; secondPass <= 2; secondPass++) {
    if (secondIndex < 0) {
      for (let secondCandidateIndex = 0; secondCandidateIndex < candidateScore.length; secondCandidateIndex++) {
        let secondIsUsable = (secondCandidateIndex !== bestIndex);
        if (secondIsUsable && bestIsExact && candidateScore[secondCandidateIndex] > 1e-18) secondIsUsable = false;
        if (secondIsUsable && secondPass === 1) secondIsUsable = !numericSameSideSet(candidateA[bestIndex], candidateB[bestIndex], candidateC[bestIndex], candidateA[secondCandidateIndex], candidateB[secondCandidateIndex], candidateC[secondCandidateIndex]);
        if (secondIsUsable) {
          if (secondIndex < 0) {
            secondIndex = secondCandidateIndex;
          } else if (candidateScore[secondCandidateIndex] < candidateScore[secondIndex]) {
            secondIndex = secondCandidateIndex;
          }
        }
      }
    }
  }

  // Rang und Nachbarlösung im skalierten Raum, danach zurück in die Einheiten der Eingabe.
  const scaledA = candidateA[bestIndex];
  const scaledB = candidateB[bestIndex];
  const scaledC = candidateC[bestIndex];
  const solvedA = scaledA * referenceLength;
  const solvedB = scaledB * referenceLength;
  const solvedC = scaledC * referenceLength;
  const solvedAlpha = ref(numericAngleAlpha(solvedA, solvedB, solvedC));
  const solvedBeta = ref(numericAngleBeta(solvedA, solvedB, solvedC));
  const solvedGamma = ref(numericAngleGamma(solvedA, solvedB, solvedC));

  const solvedExcessX = ref(0);
  const solvedExcessY = ref(0);
  const solvedExcessZ = ref(0);
  if (!numericExcessFromSides(scaledA, scaledB, scaledC, solvedExcessX, solvedExcessY, solvedExcessZ)) return false;
  // Rang < 3 ohne Nachbarlösung ist eine isolierte Berührlösung (Doppelwurzel).
  let isolatedTangentSolution = false;
  if (numericIndependentRank(log(solvedExcessX.v), log(solvedExcessY.v), log(solvedExcessZ.v), g) < 3) {
    isolatedTangentSolution = true;
    if (numericHasNeighbourSolution(scaledA, scaledB, scaledC, g, numericEvaluationCount, numericIterationCount)) {
      message.v = 'Fehler: Diese Angaben bestimmen das Dreieck nicht eindeutig. Es bleiben mehrere passende Dreiecke möglich.';
      return false;
    }
  }

  const validationMessage = ref('');
  if (!validateKnownValues(givenA, givenB, givenC, givenAlpha, givenBeta, givenGamma, solvedA, solvedB, solvedC, solvedAlpha.v, solvedBeta.v, solvedGamma.v, validationMessage)) {
    message.v = validationMessage.v;
    return false;
  }
  if (!validateKnownHeights(givenHeightA, givenHeightB, givenHeightC, solvedA, solvedB, solvedC, validationMessage)) {
    message.v = validationMessage.v;
    return false;
  }
  if (!validateKnownDerived(givenArea, givenPerimeter, givenSemiperimeter, givenInradius, givenCircumradius, solvedA, solvedB, solvedC, solvedAlpha.v, validationMessage)) {
    message.v = validationMessage.v;
    return false;
  }

  let ambiguityText = '';
  if (candidateA.length - 1 > 0 && !isolatedTangentSolution) ambiguityText = 'Der allgemeine Gleichungslöser hat mehrere passende Dreiecke gefunden; angezeigt wird eine gültige Lösung.';

  const traceUboundBeforeNumericSteps = activeTraceSteps.length - 1;
  const stepsBeforeNumericSteps = steps.v;
  const numericSummarySymbolic = ref('');
  const numericSummarySubstituted = ref('');
  numericSearchSummaryFormulas(gOriginal, solvedA, solvedB, solvedC, solvedAlpha.v, solvedBeta.v, solvedGamma.v, numericStartCount, numericEvaluationCount.v, numericIterationCount.v, numericSummarySymbolic, numericSummarySubstituted);
  addStep(steps, 'Numerischer Lösungsweg.', numericSummarySymbolic.v, numericSummarySubstituted.v, numericTargetDetail(gOriginal, numericStartCount, numericEvaluationCount.v, numericIterationCount.v));

  if (givenA === 0) addStep(steps, 'Seite a aus numerischer Lösung übernommen.', 'a\\text{ aus numerischer Lösung}', 'a=' + traceSideTex(solvedA), 'Dieser Wert ist Teil der gefundenen Seiten a, b und c.');
  if (givenB === 0) addStep(steps, 'Seite b aus numerischer Lösung übernommen.', 'b\\text{ aus numerischer Lösung}', 'b=' + traceSideTex(solvedB), 'Dieser Wert ist Teil der gefundenen Seiten a, b und c.');
  if (givenC === 0) addStep(steps, 'Seite c aus numerischer Lösung übernommen.', 'c\\text{ aus numerischer Lösung}', 'c=' + traceSideTex(solvedC), 'Dieser Wert ist Teil der gefundenen Seiten a, b und c.');
  computeAnglesFromSides(solvedAlpha, solvedBeta, solvedGamma, solvedA, solvedB, solvedC, steps);

  let caseName = 'Numerisch';
  if (forceRight) caseName = 'Rechtwinklig';
  numericSolution.v = success(solvedA, solvedB, solvedC, solvedAlpha.v, solvedBeta.v, solvedGamma.v, caseName, steps.v, ambiguityText);
  if (numericSolution.v === null || !numericSolution.v.success) {
    if (numericSolution.v !== null) message.v = numericSolution.v.message;
    numericSolution.v = null;
    return false;
  }
  numericSolution.v.numericStartCount = numericStartCount;
  numericSolution.v.numericEvaluationCount = numericEvaluationCount.v;
  numericSolution.v.numericIterationCount = numericIterationCount.v;
  numericSolution.v.numericCandidateCount = candidateA.length;
  numericRemoveObtuseAsinSteps(numericSolution.v);

  // Ein zweites gefundenes Dreieck wird Lösung 2 mit eigenem Lösungsweg, wenn es alle Angaben erfüllt.
  if (secondIndex >= 0 && !isolatedTangentSolution) {
    const secondA = candidateA[secondIndex] * referenceLength;
    const secondB = candidateB[secondIndex] * referenceLength;
    const secondC = candidateC[secondIndex] * referenceLength;
    const secondAlpha = ref(numericAngleAlpha(secondA, secondB, secondC));
    const secondBeta = ref(numericAngleBeta(secondA, secondB, secondC));
    const secondGamma = ref(numericAngleGamma(secondA, secondB, secondC));
    trimActiveTraceSteps(traceUboundBeforeNumericSteps);
    const secondSteps = ref(stepsBeforeNumericSteps);
    const secondSummarySymbolic = ref('');
    const secondSummarySubstituted = ref('');
    numericSearchSummaryFormulas(gOriginal, secondA, secondB, secondC, secondAlpha.v, secondBeta.v, secondGamma.v, numericStartCount, numericEvaluationCount.v, numericIterationCount.v, secondSummarySymbolic, secondSummarySubstituted);
    addStep(secondSteps, 'Numerischer Lösungsweg.', secondSummarySymbolic.v, secondSummarySubstituted.v, numericTargetDetail(gOriginal, numericStartCount, numericEvaluationCount.v, numericIterationCount.v));
    if (givenA === 0) addStep(secondSteps, 'Seite a aus numerischer Lösung übernommen.', 'a\\text{ aus numerischer Lösung}', 'a=' + traceSideTex(secondA), 'Dieser Wert ist Teil der gefundenen Seiten a, b und c.');
    if (givenB === 0) addStep(secondSteps, 'Seite b aus numerischer Lösung übernommen.', 'b\\text{ aus numerischer Lösung}', 'b=' + traceSideTex(secondB), 'Dieser Wert ist Teil der gefundenen Seiten a, b und c.');
    if (givenC === 0) addStep(secondSteps, 'Seite c aus numerischer Lösung übernommen.', 'c\\text{ aus numerischer Lösung}', 'c=' + traceSideTex(secondC), 'Dieser Wert ist Teil der gefundenen Seiten a, b und c.');
    computeAnglesFromSides(secondAlpha, secondBeta, secondGamma, secondA, secondB, secondC, secondSteps);
    const secondSolution = success(secondA, secondB, secondC, secondAlpha.v, secondBeta.v, secondGamma.v, caseName, secondSteps.v, 'Dies ist ein weiteres passendes Dreieck des allgemeinen Gleichungslösers.');
    trimActiveTraceSteps(traceUboundBeforeNumericSteps);
    if (secondSolution !== null && secondSolution.success) {
      secondSolution.solutionIndex = 2;
      secondSolution.numericStartCount = numericStartCount;
      secondSolution.numericEvaluationCount = numericEvaluationCount.v;
      secondSolution.numericIterationCount = numericIterationCount.v;
      secondSolution.numericCandidateCount = candidateA.length;
      numericRemoveObtuseAsinSteps(secondSolution);
      attachValidatedAlternative(numericSolution.v, secondSolution, givenA, givenB, givenC, givenAlpha, givenBeta, givenGamma, givenHeightA, givenHeightB, givenHeightC, givenArea, givenPerimeter, givenSemiperimeter, givenInradius, givenCircumradius, validationMessage);
      if (numericSolution.v.alternativeSolution !== null) {
        numericSolution.v.ambiguousMessage = 'Der allgemeine Gleichungslöser hat mehrere passende Dreiecke gefunden; Lösung 2 zeigt ein weiteres.';
        // Mehr als zwei gefundene Dreiecke: Angezeigt werden zwei, ein Hinweis nennt die weiteren.
        let extraIndex = -1;
        for (let extraCandidateIndex = 0; extraCandidateIndex < candidateA.length; extraCandidateIndex++) {
          if (extraIndex < 0 && extraCandidateIndex !== bestIndex && extraCandidateIndex !== secondIndex) extraIndex = extraCandidateIndex;
        }
        if (extraIndex >= 0) {
          const moreText = moreSolutionsHint(solvedA, solvedB, solvedC, secondA, secondB, secondC, candidateA[extraIndex] * referenceLength, candidateB[extraIndex] * referenceLength, candidateC[extraIndex] * referenceLength);
          numericSolution.v.ambiguousMessage = numericSolution.v.ambiguousMessage + ' ' + moreText;
          secondSolution.ambiguousMessage = secondSolution.ambiguousMessage + ' ' + moreText;
        }
      }
    }
  }
  return true;
}

// ---------------------------------------------------------------------------------------------
// Lösungsobjekte, Toleranzen, Formatierung
// ---------------------------------------------------------------------------------------------

// ByRef: validationMessage
function attachValidatedAlternative(solution, alternativeSolution, givenA, givenB, givenC, givenAlpha, givenBeta, givenGamma, givenHeightA, givenHeightB, givenHeightC, givenArea, givenPerimeter, givenSemiperimeter, givenInradius, givenCircumradius, validationMessage) {
  if (solution === null) return;
  if (alternativeSolution === null) return;
  if (!solution.success || !alternativeSolution.success) return;

  if (!validateKnownValues(givenA, givenB, givenC, givenAlpha, givenBeta, givenGamma, alternativeSolution.a, alternativeSolution.b, alternativeSolution.c, alternativeSolution.alpha, alternativeSolution.beta, alternativeSolution.gamma, validationMessage)) return;
  if (!validateKnownHeights(givenHeightA, givenHeightB, givenHeightC, alternativeSolution.a, alternativeSolution.b, alternativeSolution.c, validationMessage)) return;
  if (!validateKnownDerived(givenArea, givenPerimeter, givenSemiperimeter, givenInradius, givenCircumradius, alternativeSolution.a, alternativeSolution.b, alternativeSolution.c, alternativeSolution.alpha, validationMessage)) return;

  solution.alternativeSolution = alternativeSolution;
  alternativeSolution.alternativeSolution = solution;
}

function copyActiveTraceSteps(solution) {
  if (solution === null) return;

  for (const stepInfo of activeTraceSteps) {
    if (stepInfo !== null) {
      const copiedStep = new TriangleCalculationStep();
      copiedStep.title = stepInfo.title;
      copiedStep.detail = stepInfo.detail;
      copiedStep.symbolicFormula = stepInfo.symbolicFormula;
      if (xTrim(copiedStep.symbolicFormula) === '') copiedStep.symbolicFormula = traceSymbolicFormulaForTitle(copiedStep.title);
      copiedStep.substitutedFormula = stepInfo.substitutedFormula;
      // Eingesetzte Werte nur aus einer gültigen Lösung bilden; eine Fehlschlag-Lösung enthält
      // nur Nullwerte.
      if (xTrim(copiedStep.substitutedFormula) === '' && solution.success) copiedStep.substitutedFormula = resolveTraceText(traceSubstitutedFormulaForTitle(copiedStep.title, solution));
      copiedStep.themeClass = stepInfo.themeClass;
      copiedStep.keyAttributes = stepInfo.keyAttributes;
      solution.traceSteps.push(copiedStep);
    }
  }
}

function fail(message, steps = '') {
  const solution = new TriangleSolution();
  solution.success = false;
  solution.message = message;
  solution.steps = steps;
  copyActiveTraceSteps(solution);
  return solution;
}

function isComplete(a, b, c, alpha, beta, gamma) {
  if (!valueIsFinite(a) || !valueIsFinite(b) || !valueIsFinite(c)) return false;
  if (!valueIsFinite(alpha) || !valueIsFinite(beta) || !valueIsFinite(gamma)) return false;
  return a > 0 && b > 0 && c > 0 && alpha > 0 && beta > 0 && gamma > 0;
}

function isTriangleInequalityValid(a, b, c) {
  if (!valueIsFinite(a) || !valueIsFinite(b) || !valueIsFinite(c)) return false;
  if (a <= 0 || b <= 0 || c <= 0) return false;

  return sideSumExceedsThird(a, b, c) && sideSumExceedsThird(a, c, b) && sideSumExceedsThird(b, c, a);
}

function sideSumExceedsThird(firstSide, secondSide, oppositeSide) {
  // firstSide + secondSide > oppositeSide ohne Auslöschung: die kleinere Seite gegen
  // (oppositeSide - grössere Seite). Rundungsrauschen bei a+b=c (0.1 + 1.3 = 1.4) bleibt weit
  // unter der Grenze, eine echte Nadel wie 3e-16 / 1 / 1 hat einen Überschuss in voller Höhe.
  const smallerSide = min(firstSide, secondSide);
  const largerSide = max(firstSide, secondSide);
  const excess = smallerSide - (oppositeSide - largerSide);
  return excess > 0.0000000001 * smallerSide;
}

function angleTolerance(reference) {
  return max(relativeTolerance(reference), 0.00001);
}

function relativeTolerance(reference) {
  return trigoRelativeTolerance(reference);
}

// Nur Web (Prüfrunde 05.12., TB-2/TB-11): Die Zahlen des Lösungswegs werden erst beim Speichern eines Schritts
// formatiert (resolveTraceText). traceAngleTex/traceSideTex/traceNumber setzen dafür eine Marke mit dem ungerundeten
// Wert; erst beim Auflösen ist bekannt, wo die Zahl steht:
// - eingegebene Werte so, wie sie eingegeben wurden,
// - das Ergebnis (nach „=“ am Ende der Formel bzw. vor „,“, „\quad“, „\\“, „&“) mit den eingestellten
//   Dezimalstellen und „\approx“ statt „=“, wenn die gezeigten Zahlen es nicht ergeben (Prüfrunde 2, X-4:
//   traceShownRelation mit relation() aus shared/steps.js; vorher „≈“ bei jedem gerundeten Ergebnis),
// - Zwischenwerte mit zwei Stellen mehr.
// Beträge unter 1 behalten genug gültige Ziffern (formatMeasure: 0.00361 statt 0.004).
const TRACE_MARK = /\u0002([NSA])([^\u0003]*)\u0003/g;

function traceMark(kind, value) {
  return '\u0002' + kind + String(value) + '\u0003';
}

function traceAngleTex(value) {
  return traceMark('A', value);
}

function traceNumber(value) {
  return traceMark('N', value);
}

function traceSideTex(value) {
  return traceMark('S', value);
}

function traceValueIsExact(kind, value) {
  if (!(value > 0)) return false;
  return kind === 'A' ? activeExactAngles.includes(value) : activeExactValues.includes(value);
}

function traceResultFollows(rest) {
  return /^\s*(?:$|,|\\quad|\\\\|&|\\end\{|\\Rightarrow)/.test(rest);
}

// Nur Web (Prüfrunde 2, X-4/TB2-16; Restpunkte): Rundungsregel aller Apps mit relation() aus shared/steps.js. „=“
// steht vor dem Ergebnis, wenn die Rechnung mit den gezeigten Zahlen das gezeigte Ergebnis gibt (auf dessen Stellen
// gerundet), sonst „≈“. Dass das Ergebnis selbst gerundet ist, zählt nicht („α = arccos(0.8) = 36.87°“, wie
// „706.25 / 6.50 = 108.65 kN“). prefix: aufgelöster Text bis und mit dem „=“ vor dem Ergebnis. Ohne Zahlen davor
// („c = 5.000“) oder mit Bezeichnungen, die sich nicht ausrechnen lassen („2r = 3“, „γ₀“), steht „=“. Lässt sich der
// Ausdruck lesen, aber nicht ausrechnen (arccos von 1.0000003 aus gerundeten Zahlen), geht die Rechnung mit den
// gezeigten Zahlen nicht auf: „≈“. Jedes „≈“ merkt sich resolveTraceText für den Hinweis (traceApproxRelations).
function traceShownRelation(prefix, formatted, value) {
  const expression = traceLastExpression(prefix);
  if (!/[0-9]|\\pi/.test(expression)) return '=';
  const calc = texEvaluate(expression);
  const inputs = calc === null ? null : traceRelationInputs(calc, formatted, value);
  if (!inputs) return '=';
  const rel = relation(inputs[0], inputs[1]);
  if (rel !== '=') traceApproxFound.push(inputs);
  return rel;
}

// Zahlen für relation(): die Rechnung mit den gezeigten Zahlen und das gezeigte Ergebnis als Text ohne
// Tausendertrennzeichen, mit so vielen Nachkommastellen, wie gerundet wurde (formatMeasure lässt Nullen am Ende weg:
// „25“ steht bei drei Stellen für 25.000). Exponentschreibweise (1.235e-12) und Beträge ab 1e15 (15 gültige Ziffern)
// vergleicht relation() an der Mantisse. null, wenn das Ergebnis keine Zahl ist.
function traceRelationInputs(calc, formatted, value) {
  const m = /^(-?)(\d+)(?:\.(\d+))?(?:e([-+]?\d+))?$/.exec(String(formatted).replace(/'/g, ''));
  if (!m) return null;
  const fraction = m[3] || '';
  const decimals = (digits, places) => {
    const count = max(digits.length, places);
    return count > 0 ? '.' + digits.padEnd(count, '0') : '';
  };
  // calc / 10^exponent in zwei Schritten (10^±308 allein liefe über)
  const scaled = (exponent) => {
    const half = Math.trunc(exponent / 2);
    return calc / Math.pow(10, half) / Math.pow(10, exponent - half);
  };
  if (m[4] !== undefined) return [scaled(Number(m[4])), m[1] + m[2] + decimals(fraction, Math.min(15, Math.max(1, activeDecimalPlaces)) - 1)];
  if (abs(value) >= 1e15) return [scaled(m[2].length - 1), m[1] + m[2][0] + decimals(m[2].slice(1, 15), 14)];
  return [calc, m[1] + m[2] + decimals(fraction, measurePlaces(value, activeDecimalPlaces))];
}

// Nur Web (Restpunkte): „=“ oder „≈“ zwischen zwei gezeigten Ergebnissen einer Zeile (Winkelart: c² und a² + b²) mit
// relation(): „=“, wenn right auf die Stellen des gezeigten left gerundet dasselbe ergibt. left ist so formatiert wie in
// resolveTraceText. Liefert { rel, inputs }; ein „≈“ meldet der Aufrufer nach dem Auflösen mit addTraceApprox an.
function traceShownComparison(left, right) {
  const shown = traceValueIsExact('S', left) ? formatExact(left, 15) : formatMeasure(left, activeDecimalPlaces);
  const inputs = traceRelationInputs(right, shown, left);
  return inputs ? { rel: relation(inputs[0], inputs[1]), inputs } : { rel: '=', inputs: null };
}

// letzter Ausdruck vor dem „=“ am Ende: nach dem letzten „=“, „\approx“, „,“, „\quad“, „&“ … ausserhalb von Klammern
function traceLastExpression(prefix) {
  const s = String(prefix).replace(/=\s*$/, '');
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '{' || c === '(' || c === '[') depth++;
    else if (c === '}' || c === ')' || c === ']') depth = max(0, depth - 1);
    else if (c === '\\') {
      const word = /^\\(?:[a-zA-Z]+|.)/.exec(s.slice(i))[0];
      if (depth === 0 && /^\\(?:approx|quad|qquad|Rightarrow|ne|neq|le|leq|ge|geq|\\|;)$/.test(word)) start = i + word.length;
      i += word.length - 1;
    } else if (depth === 0 && (c === '=' || c === ',' || c === '<' || c === '>' || c === '&')) {
      start = i + 1;
    }
  }
  return s.slice(start);
}

// Rechenrauschen an ±1 (8 · sin 30° / 4 = 0.9999999999999999) wäre hinter arcsin/arccos fast ein Millionstel Grad
const unitArgument = (x) => (Math.abs(Math.abs(x) - 1) <= 1e-12 ? Math.sign(x) : x);
const TEX_FUNCTIONS = {
  sin: (x) => Math.sin(x * Math.PI / 180),
  cos: (x) => Math.cos(x * Math.PI / 180),
  tan: (x) => Math.tan(x * Math.PI / 180),
  arcsin: (x) => Math.asin(unitArgument(x)) * 180 / Math.PI,
  arccos: (x) => Math.acos(unitArgument(x)) * 180 / Math.PI,
  arctan: (x) => Math.atan(x) * 180 / Math.PI,
};

// Zahlenwert eines eingesetzten TeX-Ausdrucks wie „\frac{1}{2}\cdot \text{4}\cdot \text{5}\cdot\sin(36.8699^{\circ})“.
// Winkel stehen im Lösungsweg in Grad (^{\circ}); sin/cos/tan rechnen darum in Grad, arcsin/arccos/arctan geben Grad.
// null, wenn der Ausdruck etwas anderes enthält (Text, Symbole, mehrzeilige Formeln) oder keinen Zahlenwert hat.
export function texNumericValue(source) {
  const value = texEvaluate(source);
  return value !== null && Number.isFinite(value) ? value : null;
}

// Wie texNumericValue, aber NaN bzw. ±Infinity, wenn sich der Ausdruck lesen, aber nicht ausrechnen lässt
// (arccos von 1.0000003 aus gerundeten Zahlen, Überlauf bei 1e155²); null nur, wenn er sich nicht lesen lässt
function texEvaluate(source) {
  const s = String(source);
  let i = 0;
  const fail = () => { throw new Error('tex'); };
  const skip = () => {
    for (;;) {
      if (/\s/.test(s[i] || '')) { i++; continue; }
      const m = /^\\(?:[;,!: ]|left(?![a-zA-Z])|right(?![a-zA-Z])|displaystyle(?![a-zA-Z]))/.exec(s.slice(i));
      if (!m) return;
      i += m[0].length;
    }
  };
  const command = () => { const m = /^\\([a-zA-Z]+)/.exec(s.slice(i)); return m ? m[1] : null; };
  const group = () => {
    skip();
    if (s[i] !== '{') fail();
    i++;
    const v = sum();
    skip();
    if (s[i] !== '}') fail();
    i++;
    return v;
  };
  const startsFactor = () => {
    skip();
    const c = s[i];
    if (c === undefined) return false;
    if (/[0-9.({[]/.test(c)) return true;
    const name = c === '\\' ? command() : null;
    return Boolean(name) && (name === 'text' || name === 'mathrm' || name === 'pi' || name === 'sqrt' || /^[dt]?frac$/.test(name)
      || name === 'max' || name === 'min' || Object.prototype.hasOwnProperty.call(TEX_FUNCTIONS, name));
  };
  const primary = () => {
    skip();
    const c = s[i];
    if (c === undefined) fail();
    if (/[0-9.]/.test(c)) {
      const m = /^[0-9.]+/.exec(s.slice(i));
      i += m[0].length;
      const v = Number(m[0]);
      if (!Number.isFinite(v)) fail();
      return v;
    }
    if (c === '(' || c === '[') {
      i++;
      const v = sum();
      skip();
      if (s[i] !== (c === '(' ? ')' : ']')) fail();
      i++;
      return v;
    }
    if (c === '{') return group();
    const name = c === '\\' ? command() : null;
    if (!name) fail();
    i += name.length + 1;
    if (name === 'text' || name === 'mathrm') {
      skip();
      if (s[i] !== '{') fail();
      const end = s.indexOf('}', i);
      if (end < 0) fail();
      const content = s.slice(i + 1, end).replace(/'/g, '').trim();
      i = end + 1;
      if (!/^-?[0-9.]+(?:e[-+]?[0-9]+)?$/.test(content)) fail();
      return Number(content);
    }
    if (name === 'pi') return Math.PI;
    if (/^[dt]?frac$/.test(name)) { const top = group(); return top / group(); }
    if (name === 'sqrt') return Math.sqrt(group());
    if (name === 'max' || name === 'min') {
      skip();
      if (s[i] !== '(') fail();
      i++;
      const values = [sum()];
      for (;;) {
        skip();
        if (s[i] === ',') { i++; values.push(sum()); continue; }
        if (s[i] !== ')') fail();
        i++;
        return name === 'max' ? Math.max(...values) : Math.min(...values);
      }
    }
    if (Object.prototype.hasOwnProperty.call(TEX_FUNCTIONS, name)) return TEX_FUNCTIONS[name](power());
    return fail();
  };
  const power = () => {
    let v = primary();
    for (;;) {
      skip();
      if (s[i] !== '^') return v;
      i++;
      skip();
      const degree = /^(?:\{\s*\\circ\s*\}|\\circ(?![a-zA-Z]))/.exec(s.slice(i));
      if (degree) { i += degree[0].length; continue; }
      let exponent;
      if (s[i] === '{') exponent = group();
      else if (/[0-9]/.test(s[i] || '')) { exponent = Number(s[i]); i++; } else fail();
      v = Math.pow(v, exponent);
    }
  };
  const unary = () => {
    skip();
    if (s[i] === '-') { i++; return -unary(); }
    if (s[i] === '+') { i++; return unary(); }
    return power();
  };
  const product = () => {
    let v = unary();
    for (;;) {
      skip();
      const name = s[i] === '\\' ? command() : null;
      if (name === 'cdot' || name === 'times') { i += name.length + 1; v *= unary(); continue; }
      if (s[i] === '/') { i++; v /= unary(); continue; }
      if (startsFactor()) { v *= power(); continue; }
      return v;
    }
  };
  const sum = () => {
    let v = product();
    for (;;) {
      skip();
      if (s[i] === '+') { i++; v += product(); } else if (s[i] === '-') { i++; v -= product(); } else return v;
    }
  };
  try {
    const v = sum();
    skip();
    return i >= s.length ? v : null;
  } catch {
    return null;
  }
}

export function resolveTraceText(text) {
  const source = text == null ? '' : String(text);
  if (!source.includes('\u0002')) return source;
  let output = '';
  let last = 0;
  traceApproxFound = [];
  TRACE_MARK.lastIndex = 0;
  let match;
  while ((match = TRACE_MARK.exec(source)) !== null) {
    let before = source.slice(last, match.index);
    const rest = source.slice(TRACE_MARK.lastIndex);
    const kind = match[1];
    const rawValue = Number(match[2]);
    const shownValue = kind === 'A' ? rawValue * 180 / piValue() : rawValue;
    let formatted;
    if (traceValueIsExact(kind, rawValue)) {
      formatted = formatExact(shownValue, kind === 'A' ? 12 : 15);
    } else if (/=\s*$/.test(before) && traceResultFollows(rest)) {
      formatted = formatMeasure(shownValue, activeDecimalPlaces);
      if (traceApproximate && kind !== 'N' && traceShownRelation(output + before, formatted, shownValue) !== '=') before = before.replace(/=\s*$/, '\\approx ');
    } else {
      formatted = formatMeasure(shownValue, activeDecimalPlaces + (kind === 'N' ? 0 : 2));
    }
    if (kind === 'S') formatted = '\\text{' + formatted + '}';
    else if (kind === 'A') formatted = formatted + '^{\\circ}';
    output = output + before + formatted;
    last = TRACE_MARK.lastIndex;
  }
  const resolved = output + source.slice(last);
  if (traceApproxFound.length) rememberTraceApprox(resolved, traceApproxFound);
  return resolved;
}

// Nur Web (Prüfrunde 2, Restpunkte): Die Schritte des Lösungswegs entstehen hier – die meisten schon beim Rechnen –,
// der gemeinsame Hinweis zu „≈“ (shared/steps.js: approxMark/roundingNote) erst beim Anzeigen. Darum merkt sich
// resolveTraceText zu jedem aufgelösten Text die Zahlen der „≈“, die relation() gesetzt hat; js/solution.js gibt sie
// beim Anzeigen des Schritts noch einmal an relation() (gleiche Zahlen, gleiches „≈“), so zählt der Hinweis sie mit.
// Ein „≈“, das nicht aus relation() kommt (E ≈ 0 der Numerik, c² ≈ a² + b² der Winkelart), zählt nicht.
const TRACE_APPROX_LIMIT = 2000;
const traceApproxLog = new Map();
let traceApproxFound = [];

function rememberTraceApprox(text, relations) {
  const key = String(text).trim();
  traceApproxLog.delete(key);
  traceApproxLog.set(key, relations.slice());
  if (traceApproxLog.size > TRACE_APPROX_LIMIT) traceApproxLog.delete(traceApproxLog.keys().next().value);
}

// [[Rechnung, gezeigtes Ergebnis], …] der „≈“ aus relation() in einem aufgelösten Text (leer, wenn keins)
export function traceApproxRelations(text) {
  return traceApproxLog.get(String(text ?? '').trim()) || [];
}

// Ein „≈“ aus relation(), das nicht resolveTraceText gesetzt hat (traceShownComparison), zum aufgelösten Text dazu
function addTraceApprox(text, inputs) {
  rememberTraceApprox(text, [...traceApproxRelations(text), inputs]);
}

// Eingaben des laufenden Aufrufs merken (für resolveTraceText) und an die Lösungen hängen, damit die
// Formel-Lieferanten (Zusatzwerte, Ergebnis …) sie später auch kennen
function setActiveExactValues(lengths, angles) {
  activeExactValues = lengths.filter((value) => value > 0);
  activeExactAngles = angles.filter((value) => value > 0);
}

function useSolutionExactValues(solution) {
  const exact = solution && solution.exactValues;
  setActiveExactValues(exact ? exact.lengths : [], exact ? exact.angles : []);
  traceApproximate = true;
}

function attachExactValues(solution) {
  const exact = { lengths: activeExactValues.slice(), angles: activeExactAngles.slice() };
  let current = solution;
  for (let guard = 0; guard < 2 && current; guard++) {
    if (!current.exactValues) current.exactValues = exact;
    current = current.alternativeSolution;
  }
  return solution;
}

function formulaStep(title, symbolicFormula, substitutedFormula) {
  const stepInfo = new TriangleCalculationStep();
  stepInfo.title = resolveTraceText(title);
  stepInfo.symbolicFormula = resolveTraceText(symbolicFormula);
  stepInfo.substitutedFormula = resolveTraceText(substitutedFormula);
  return stepInfo;
}

function addFormulaStep(steps, title, symbolicFormula, substitutedFormula) {
  steps.push(formulaStep(title, symbolicFormula, substitutedFormula));
}

function traceTextTex(value) {
  // Escaping für den KaTeX-Textmodus. Der Backslash wird zuerst durch einen Platzhalter
  // ersetzt, damit die später eingefügten Befehle unberührt bleiben.
  let escaped = String(value);
  escaped = escaped.split('\\').join('\u0001');
  escaped = escaped.split('{').join('\\{');
  escaped = escaped.split('}').join('\\}');
  escaped = escaped.split('%').join('\\%');
  escaped = escaped.split('#').join('\\#');
  escaped = escaped.split('&').join('\\&');
  escaped = escaped.split('_').join('\\_');
  escaped = escaped.split('$').join('\\$');
  escaped = escaped.split('^').join('\\textasciicircum{}');
  escaped = escaped.split('~').join('\\textasciitilde{}');
  escaped = escaped.split('\u0001').join('\\textbackslash{}');
  return '\\text{' + escaped + '}';
}

function addAngleCosineFormulaSteps(steps, solution) {
  addFormulaStep(steps, 'Winkel Alpha', '\\alpha=\\arccos\\left(\\frac{b^2+c^2-a^2}{2bc}\\right)', '\\alpha=\\arccos\\left(\\frac{' + traceSideTex(solution.b) + '^2+' + traceSideTex(solution.c) + '^2-' + traceSideTex(solution.a) + '^2}{2\\cdot ' + traceSideTex(solution.b) + '\\cdot ' + traceSideTex(solution.c) + '}\\right)=' + traceAngleTex(solution.alpha));
  addFormulaStep(steps, 'Winkel Beta', '\\beta=\\arccos\\left(\\frac{a^2+c^2-b^2}{2ac}\\right)', '\\beta=\\arccos\\left(\\frac{' + traceSideTex(solution.a) + '^2+' + traceSideTex(solution.c) + '^2-' + traceSideTex(solution.b) + '^2}{2\\cdot ' + traceSideTex(solution.a) + '\\cdot ' + traceSideTex(solution.c) + '}\\right)=' + traceAngleTex(solution.beta));
  addFormulaStep(steps, 'Winkel Gamma', '\\gamma=\\arccos\\left(\\frac{a^2+b^2-c^2}{2ab}\\right)', '\\gamma=\\arccos\\left(\\frac{' + traceSideTex(solution.a) + '^2+' + traceSideTex(solution.b) + '^2-' + traceSideTex(solution.c) + '^2}{2\\cdot ' + traceSideTex(solution.a) + '\\cdot ' + traceSideTex(solution.b) + '}\\right)=' + traceAngleTex(solution.gamma));
}

function addCommonAdditionalFormulaSteps(steps, solution) {
  addFormulaStep(steps, 'Fläche über Heron', 'F=\\sqrt{s(s-a)(s-b)(s-c)}', 's=\\frac{' + traceSideTex(solution.a) + '+' + traceSideTex(solution.b) + '+' + traceSideTex(solution.c) + '}{2}=' + traceSideTex(solution.semiperimeter) + ',\\quad F=\\sqrt{' + traceSideTex(solution.semiperimeter) + '\\cdot ' + traceSideTex(solution.semiperimeter - solution.a) + '\\cdot ' + traceSideTex(solution.semiperimeter - solution.b) + '\\cdot ' + traceSideTex(solution.semiperimeter - solution.c) + '}=' + traceSideTex(solution.area));
  addFormulaStep(steps, 'Fläche über Seite und Höhe', 'F=\\frac{a\\cdot h_a}{2}', 'F=\\frac{' + traceSideTex(solution.a) + '\\cdot ' + traceSideTex(solution.heightA) + '}{2}=' + traceSideTex(solution.area));
  addFormulaStep(steps, 'Fläche über zwei Seiten und Winkel', 'F=\\frac{1}{2}bc\\sin(\\alpha)', 'F=\\frac{1}{2}\\cdot ' + traceSideTex(solution.b) + '\\cdot ' + traceSideTex(solution.c) + '\\cdot\\sin(' + traceAngleTex(solution.alpha) + ')=' + traceSideTex(solution.area));
  addFormulaStep(steps, 'Sinussatz', '\\frac{a}{\\sin(\\alpha)}=\\frac{b}{\\sin(\\beta)}=\\frac{c}{\\sin(\\gamma)}=2R', '\\frac{' + traceSideTex(solution.a) + '}{\\sin(' + traceAngleTex(solution.alpha) + ')}=\\frac{' + traceSideTex(solution.b) + '}{\\sin(' + traceAngleTex(solution.beta) + ')}=\\frac{' + traceSideTex(solution.c) + '}{\\sin(' + traceAngleTex(solution.gamma) + ')}=' + traceSideTex(2 * solution.circumradius));
  addFormulaStep(steps, 'Kosinussatz', 'a^2=b^2+c^2-2bc\\cos(\\alpha)', traceSideTex(solution.a) + '^2=' + traceSideTex(solution.b) + '^2+' + traceSideTex(solution.c) + '^2-2\\cdot ' + traceSideTex(solution.b) + '\\cdot ' + traceSideTex(solution.c) + '\\cdot\\cos(' + traceAngleTex(solution.alpha) + ')');
  addFormulaStep(steps, 'Kreisbezug', 'F=r\\cdot s=\\frac{abc}{4R}', traceSideTex(solution.area) + '=' + traceSideTex(solution.inradius) + '\\cdot ' + traceSideTex(solution.semiperimeter) + '=\\frac{' + traceSideTex(solution.a) + '\\cdot ' + traceSideTex(solution.b) + '\\cdot ' + traceSideTex(solution.c) + '}{4\\cdot ' + traceSideTex(solution.circumradius) + '}');
}

function addRightTriangleFormulaSteps(steps, solution) {
  addFormulaStep(steps, 'Rechter Winkel', '\\gamma=90^{\\circ}', '\\gamma=' + traceAngleTex(solution.gamma));
  addFormulaStep(steps, 'Pythagoras', 'c=\\sqrt{a^2+b^2}', 'c=\\sqrt{' + traceSideTex(solution.a) + '^2+' + traceSideTex(solution.b) + '^2}=' + traceSideTex(solution.c));
  addFormulaStep(steps, 'Kathete a', 'a=c\\sin(\\alpha)', 'a=' + traceSideTex(solution.c) + '\\cdot\\sin(' + traceAngleTex(solution.alpha) + ')=' + traceSideTex(solution.a));
  addFormulaStep(steps, 'Kathete b', 'b=c\\cos(\\alpha)', 'b=' + traceSideTex(solution.c) + '\\cdot\\cos(' + traceAngleTex(solution.alpha) + ')=' + traceSideTex(solution.b));
  addFormulaStep(steps, 'Winkel Alpha', '\\alpha=\\arcsin\\left(\\frac{a}{c}\\right)', '\\alpha=\\arcsin\\left(\\frac{' + traceSideTex(solution.a) + '}{' + traceSideTex(solution.c) + '}\\right)=' + traceAngleTex(solution.alpha));
  addFormulaStep(steps, 'Winkel Beta', '\\beta=90^{\\circ}-\\alpha', '\\beta=90^{\\circ}-' + traceAngleTex(solution.alpha) + '=' + traceAngleTex(solution.beta));
}

// Zusatzformeln SSA: Sinussatz mit dem gegebenen Paar aus dem SSA-Schritt des Lösungswegs und der zweite mögliche
// Gegenwinkel 180° − θ₁ (gerechnet mit den Werten dieser Lösung).
function addSsaFormulaSteps(steps, solution) {
  let ssaFormula = '';
  for (const stepInfo of solution.traceSteps) {
    if (stepInfo !== null && xTrim(ssaFormula) === '' && textContains(stepInfo.title, 'SSA: ') && textContains(stepInfo.title, ' über Sinussatz berechnet')) ssaFormula = stepInfo.symbolicFormula;
  }

  let angleSymbol = '';
  let sideSymbol = '';
  let sideValue = 0;
  let knownAngleSymbol = '';
  let knownAngleValue = 0;
  let oppositeSymbol = '';
  let oppositeValue = 0;
  if (textEquals(ssaFormula, '\\beta=\\arcsin\\left(\\frac{b\\sin(\\alpha)}{a}\\right)')) {
    angleSymbol = '\\beta';
    sideSymbol = 'b';
    sideValue = solution.b;
    knownAngleSymbol = '\\alpha';
    knownAngleValue = solution.alpha;
    oppositeSymbol = 'a';
    oppositeValue = solution.a;
  } else if (textEquals(ssaFormula, '\\gamma=\\arcsin\\left(\\frac{c\\sin(\\alpha)}{a}\\right)')) {
    angleSymbol = '\\gamma';
    sideSymbol = 'c';
    sideValue = solution.c;
    knownAngleSymbol = '\\alpha';
    knownAngleValue = solution.alpha;
    oppositeSymbol = 'a';
    oppositeValue = solution.a;
  } else if (textEquals(ssaFormula, '\\alpha=\\arcsin\\left(\\frac{a\\sin(\\beta)}{b}\\right)')) {
    angleSymbol = '\\alpha';
    sideSymbol = 'a';
    sideValue = solution.a;
    knownAngleSymbol = '\\beta';
    knownAngleValue = solution.beta;
    oppositeSymbol = 'b';
    oppositeValue = solution.b;
  } else if (textEquals(ssaFormula, '\\gamma=\\arcsin\\left(\\frac{c\\sin(\\beta)}{b}\\right)')) {
    angleSymbol = '\\gamma';
    sideSymbol = 'c';
    sideValue = solution.c;
    knownAngleSymbol = '\\beta';
    knownAngleValue = solution.beta;
    oppositeSymbol = 'b';
    oppositeValue = solution.b;
  } else if (textEquals(ssaFormula, '\\alpha=\\arcsin\\left(\\frac{a\\sin(\\gamma)}{c}\\right)')) {
    angleSymbol = '\\alpha';
    sideSymbol = 'a';
    sideValue = solution.a;
    knownAngleSymbol = '\\gamma';
    knownAngleValue = solution.gamma;
    oppositeSymbol = 'c';
    oppositeValue = solution.c;
  } else if (textEquals(ssaFormula, '\\beta=\\arcsin\\left(\\frac{b\\sin(\\gamma)}{c}\\right)')) {
    angleSymbol = '\\beta';
    sideSymbol = 'b';
    sideValue = solution.b;
    knownAngleSymbol = '\\gamma';
    knownAngleValue = solution.gamma;
    oppositeSymbol = 'c';
    oppositeValue = solution.c;
  }
  if (angleSymbol === '' || oppositeValue <= 0) return;

  const firstAngle = asin(clampTrig(sideValue * sin(knownAngleValue) / oppositeValue));
  const secondAngle = piValue() - firstAngle;
  addFormulaStep(steps, 'Gegenwinkel über Sinussatz', angleSymbol + '_1=\\arcsin\\left(\\frac{' + sideSymbol + '\\sin(' + knownAngleSymbol + ')}{' + oppositeSymbol + '}\\right)', angleSymbol + '_1=\\arcsin\\left(\\frac{' + traceSideTex(sideValue) + '\\cdot\\sin(' + traceAngleTex(knownAngleValue) + ')}{' + traceSideTex(oppositeValue) + '}\\right)=' + traceAngleTex(firstAngle));
  addFormulaStep(steps, 'Zweiter möglicher Gegenwinkel', angleSymbol + '_2=180^{\\circ}-' + angleSymbol + '_1', angleSymbol + '_2=180^{\\circ}-' + traceAngleTex(firstAngle) + '=' + traceAngleTex(secondAngle));
  // Nur Web (Prüfrunde 05.12., TB-12): die Bedingung als Erklärung unter der Formel statt als \text{…} in der
  // Formel (lief dort über den Rand)
  steps[steps.length - 1].detail = 'Nur, wenn dadurch ein gültiger dritter Winkel bleibt.';
}

// ---------------------------------------------------------------------------------------------
// Öffentliche Formel-Lieferanten (setzen wie im Desktop die Dezimalstellen des Moduls)
// ---------------------------------------------------------------------------------------------

export function additionalFormulaSteps(solution, decimalPlaces) {
  const steps = [];
  if (solution == null) return steps;

  activeDecimalPlaces = decimalPlaces;
  useSolutionExactValues(solution);

  switch (String(solution.caseName).toLowerCase()) {
    case 'sss':
      addAngleCosineFormulaSteps(steps, solution);
      break;
    case 'sas':
      addFormulaStep(steps, 'Seite a über Kosinussatz', 'a=\\sqrt{b^2+c^2-2bc\\cos(\\alpha)}', 'a=\\sqrt{' + traceSideTex(solution.b) + '^2+' + traceSideTex(solution.c) + '^2-2\\cdot ' + traceSideTex(solution.b) + '\\cdot ' + traceSideTex(solution.c) + '\\cdot\\cos(' + traceAngleTex(solution.alpha) + ')}=' + traceSideTex(solution.a));
      addFormulaStep(steps, 'Seite b über Kosinussatz', 'b=\\sqrt{a^2+c^2-2ac\\cos(\\beta)}', 'b=\\sqrt{' + traceSideTex(solution.a) + '^2+' + traceSideTex(solution.c) + '^2-2\\cdot ' + traceSideTex(solution.a) + '\\cdot ' + traceSideTex(solution.c) + '\\cdot\\cos(' + traceAngleTex(solution.beta) + ')}=' + traceSideTex(solution.b));
      addFormulaStep(steps, 'Seite c über Kosinussatz', 'c=\\sqrt{a^2+b^2-2ab\\cos(\\gamma)}', 'c=\\sqrt{' + traceSideTex(solution.a) + '^2+' + traceSideTex(solution.b) + '^2-2\\cdot ' + traceSideTex(solution.a) + '\\cdot ' + traceSideTex(solution.b) + '\\cdot\\cos(' + traceAngleTex(solution.gamma) + ')}=' + traceSideTex(solution.c));
      addAngleCosineFormulaSteps(steps, solution);
      break;
    case 'asa/aas':
      addFormulaStep(steps, 'Winkelsumme', '\\alpha+\\beta+\\gamma=180^{\\circ}', traceAngleTex(solution.alpha) + '+' + traceAngleTex(solution.beta) + '+' + traceAngleTex(solution.gamma) + '=180^{\\circ}');
      addFormulaStep(steps, 'Sinussatz-Faktor', 'm=\\frac{a}{\\sin(\\alpha)}=2R', 'm=\\frac{' + traceSideTex(solution.a) + '}{\\sin(' + traceAngleTex(solution.alpha) + ')}=' + traceSideTex(2 * solution.circumradius));
      addFormulaStep(steps, 'Seiten aus Sinussatz', 'a=m\\sin(\\alpha),\\quad b=m\\sin(\\beta),\\quad c=m\\sin(\\gamma)', 'a=' + traceSideTex(solution.a) + ',\\quad b=' + traceSideTex(solution.b) + ',\\quad c=' + traceSideTex(solution.c));
      break;
    case 'ssa':
      addSsaFormulaSteps(steps, solution);
      break;
    case 'rechtwinklig':
      addRightTriangleFormulaSteps(steps, solution);
      break;
    case 'hhh':
      addFormulaStep(steps, 'Seiten aus drei Höhen', '\\frac{a}{b}=\\frac{h_b}{h_a},\\quad \\frac{a}{c}=\\frac{h_c}{h_a}', 'a=' + traceSideTex(solution.a) + ',\\quad b=' + traceSideTex(solution.b) + ',\\quad c=' + traceSideTex(solution.c));
      addAngleCosineFormulaSteps(steps, solution);
      break;
    default:
      addFormulaStep(steps, 'Vollständiges Dreieck', 'a,b,c,\\alpha,\\beta,\\gamma', 'a=' + traceSideTex(solution.a) + ',\\quad b=' + traceSideTex(solution.b) + ',\\quad c=' + traceSideTex(solution.c) + ',\\quad \\alpha=' + traceAngleTex(solution.alpha) + ',\\quad \\beta=' + traceAngleTex(solution.beta) + ',\\quad \\gamma=' + traceAngleTex(solution.gamma));
  }

  addCommonAdditionalFormulaSteps(steps, solution);
  return steps;
}

export function classificationFormulaSteps(solution, decimalPlaces) {
  const steps = [];
  if (solution == null) return steps;

  activeDecimalPlaces = decimalPlaces;
  useSolutionExactValues(solution);

  const sideTolerance = max(0.0000001, max(solution.a, max(solution.b, solution.c)) * 0.000001);
  let equalAB = abs(solution.a - solution.b) <= sideTolerance;
  let equalAC = abs(solution.a - solution.c) <= sideTolerance;
  let equalBC = abs(solution.b - solution.c) <= sideTolerance;

  // Seiten- und Winkelart folgen solution.TriangleKind (gleiche Toleranzen wie die angezeigte
  // Dreiecksart). "ungleichseitig" enthält "gleichseitig" und wird daher zuerst geprüft.
  const kindText = solution.triangleKind;
  if (textContains(kindText, 'ungleichseitig')) {
    equalAB = false;
    equalAC = false;
    equalBC = false;
  } else if (textContains(kindText, 'gleichseitig')) {
    equalAB = true;
    equalAC = true;
    equalBC = true;
  } else if (textContains(kindText, 'gleichschenklig')) {
    const differenceAB = abs(solution.a - solution.b);
    const differenceAC = abs(solution.a - solution.c);
    const differenceBC = abs(solution.b - solution.c);
    equalAB = (differenceAB <= differenceAC && differenceAB <= differenceBC);
    equalAC = (!equalAB) && (differenceAC <= differenceBC);
    equalBC = (!equalAB) && (!equalAC);
  }

  if (equalAB && equalAC) {
    addFormulaStep(steps, 'Seitenart', 'a=b=c \\Rightarrow \\text{gleichseitig}', 'a=' + traceSideTex(solution.a) + ',\\; b=' + traceSideTex(solution.b) + ',\\; c=' + traceSideTex(solution.c) + '\\Rightarrow \\text{gleichseitig}');
  } else if (equalAB) {
    addFormulaStep(steps, 'Seitenart', 'a=b \\Rightarrow \\text{gleichschenklig}', 'a=' + traceSideTex(solution.a) + ',\\; b=' + traceSideTex(solution.b) + '\\Rightarrow \\text{gleichschenklig}');
  } else if (equalAC) {
    addFormulaStep(steps, 'Seitenart', 'a=c \\Rightarrow \\text{gleichschenklig}', 'a=' + traceSideTex(solution.a) + ',\\; c=' + traceSideTex(solution.c) + '\\Rightarrow \\text{gleichschenklig}');
  } else if (equalBC) {
    addFormulaStep(steps, 'Seitenart', 'b=c \\Rightarrow \\text{gleichschenklig}', 'b=' + traceSideTex(solution.b) + ',\\; c=' + traceSideTex(solution.c) + '\\Rightarrow \\text{gleichschenklig}');
  } else {
    addFormulaStep(steps, 'Seitenart', 'a\\ne b,\\; a\\ne c,\\; b\\ne c \\Rightarrow \\text{ungleichseitig}', 'a=' + traceSideTex(solution.a) + ',\\; b=' + traceSideTex(solution.b) + ',\\; c=' + traceSideTex(solution.c) + '\\Rightarrow \\text{ungleichseitig}');
  }

  let longestSymbol = 'a';
  let longestValue = solution.a;
  let other1Symbol = 'b';
  let other1Value = solution.b;
  let other2Symbol = 'c';
  let other2Value = solution.c;
  let longestAngleSymbol = '\\alpha';
  let longestAngleValue = solution.alpha;

  if (solution.b > longestValue) {
    longestSymbol = 'b';
    longestValue = solution.b;
    other1Symbol = 'a';
    other1Value = solution.a;
    other2Symbol = 'c';
    other2Value = solution.c;
    longestAngleSymbol = '\\beta';
    longestAngleValue = solution.beta;
  }
  if (solution.c > longestValue) {
    longestSymbol = 'c';
    longestValue = solution.c;
    other1Symbol = 'a';
    other1Value = solution.a;
    other2Symbol = 'b';
    other2Value = solution.b;
    longestAngleSymbol = '\\gamma';
    longestAngleValue = solution.gamma;
  }

  const longestSquare = sq(longestValue);
  const otherSquareSum = sq(other1Value) + sq(other2Value);
  const squareTolerance = max(0.0000001, max(longestSquare, otherSquareSum) * 0.000001);
  let angleKind;
  let relation;
  let angleFormula;

  let isRightKind = false;
  let isObtuseKind = false;
  if (textContains(kindText, 'rechtwinklig')) {
    isRightKind = true;
  } else if (textContains(kindText, 'stumpfwinklig')) {
    isObtuseKind = true;
  } else if (textContains(kindText, 'spitzwinklig')) {
    isRightKind = false;
    isObtuseKind = false;
  } else {
    isRightKind = (abs(longestSquare - otherSquareSum) <= squareTolerance);
    isObtuseKind = (!isRightKind) && (longestSquare > otherSquareSum);
  }

  // Nur Web (Prüfrunde 2, TB2-16): Die Regel heisst „c² = a² + b²“; in der Zahlenzeile steht zwischen c² und a² + b²
  // „=“ oder „≈“ nach relation() wie bei jedem Ergebnis (Restpunkte; traceShownComparison): „=“, wenn a² + b² das
  // gezeigte c² ergibt (3/4/5: „25 = 25“), sonst „≈“ (rechtwinklig nur innerhalb der Toleranz, z. B. „25.00001 ≈ 25“
  // bei sechs Stellen) – nie „25 ≈ 25“. Die Regelzeile für
  // den Winkel ist allgemein („grösster Winkel = 90°“), damit sie nicht wörtlich der Zahlenzeile darunter gleicht.
  let shownRelation;
  let comparison = null;
  if (isRightKind) {
    angleKind = 'rechtwinklig';
    relation = '=';
    comparison = traceShownComparison(longestSquare, otherSquareSum);
    shownRelation = comparison.rel === '=' ? '=' : '\\approx ';
    angleFormula = '\\text{grösster Winkel}=90^{\\circ}';
  } else if (isObtuseKind) {
    angleKind = 'stumpfwinklig';
    relation = '>';
    shownRelation = relation;
    angleFormula = '\\text{grösster Winkel}>90^{\\circ}';
  } else {
    angleKind = 'spitzwinklig';
    relation = '<';
    shownRelation = relation;
    angleFormula = '\\text{grösster Winkel}<90^{\\circ}';
  }
  angleFormula += ' \\Rightarrow \\text{' + angleKind + '}';

  addFormulaStep(steps, 'Winkelart über längste Seite', longestSymbol + '=\\max(a,b,c),\\quad ' + longestSymbol + '^2' + relation + other1Symbol + '^2+' + other2Symbol + '^2 \\Rightarrow \\text{' + angleKind + '}', longestSymbol + '^2=' + traceSideTex(longestValue) + '^2=' + traceSideTex(longestSquare) + '\\quad ' + shownRelation + '\\quad ' + other1Symbol + '^2+' + other2Symbol + '^2=' + traceSideTex(other1Value) + '^2+' + traceSideTex(other2Value) + '^2=' + traceSideTex(otherSquareSum) + '\\Rightarrow \\text{' + angleKind + '}');
  if (comparison && comparison.rel !== '=') addTraceApprox(steps[steps.length - 1].substitutedFormula, comparison.inputs);
  addFormulaStep(steps, 'Grösster Gegenwinkel', angleFormula, longestAngleSymbol + '=' + traceAngleTex(longestAngleValue) + '\\Rightarrow \\text{' + angleKind + '}');
  return steps;
}

export function derivedValueFormulaSteps(solution, decimalPlaces) {
  const steps = [];
  if (solution == null) return steps;

  activeDecimalPlaces = decimalPlaces;
  useSolutionExactValues(solution);

  addFormulaStep(steps, 'Fläche', 'F=\\frac{1}{2}\\cdot b\\cdot c\\cdot\\sin(\\alpha)', 'F=\\frac{1}{2}\\cdot ' + traceSideTex(solution.b) + '\\cdot ' + traceSideTex(solution.c) + '\\cdot\\sin(' + traceAngleTex(solution.alpha) + ')=' + traceSideTex(solution.area));
  addFormulaStep(steps, 'Umfang', 'U=a+b+c', 'U=' + traceSideTex(solution.a) + '+' + traceSideTex(solution.b) + '+' + traceSideTex(solution.c) + '=' + traceSideTex(solution.perimeter));
  addFormulaStep(steps, 'Halbumfang', 's=\\frac{U}{2}', 's=\\frac{' + traceSideTex(solution.perimeter) + '}{2}=' + traceSideTex(solution.semiperimeter));
  addFormulaStep(steps, 'Höhe zu a', 'h_a=\\frac{2F}{a}', 'h_a=\\frac{2\\cdot ' + traceSideTex(solution.area) + '}{' + traceSideTex(solution.a) + '}=' + traceSideTex(solution.heightA));
  addFormulaStep(steps, 'Höhe zu b', 'h_b=\\frac{2F}{b}', 'h_b=\\frac{2\\cdot ' + traceSideTex(solution.area) + '}{' + traceSideTex(solution.b) + '}=' + traceSideTex(solution.heightB));
  addFormulaStep(steps, 'Höhe zu c', 'h_c=\\frac{2F}{c}', 'h_c=\\frac{2\\cdot ' + traceSideTex(solution.area) + '}{' + traceSideTex(solution.c) + '}=' + traceSideTex(solution.heightC));
  addFormulaStep(steps, 'Inkreisradius', 'r=\\frac{F}{s}', 'r=\\frac{' + traceSideTex(solution.area) + '}{' + traceSideTex(solution.semiperimeter) + '}=' + traceSideTex(solution.inradius));
  addFormulaStep(steps, 'Umkreisradius', 'R=\\frac{a}{2\\sin(\\alpha)}', 'R=\\frac{' + traceSideTex(solution.a) + '}{2\\sin(' + traceAngleTex(solution.alpha) + ')}=' + traceSideTex(solution.circumradius));
  addFormulaStep(steps, 'Inkreisdurchmesser', 'd_i=2r', 'd_i=2\\cdot ' + traceSideTex(solution.inradius) + '=' + traceSideTex(2 * solution.inradius));
  addFormulaStep(steps, 'Umkreisdurchmesser', 'd_u=2R', 'd_u=2\\cdot ' + traceSideTex(solution.circumradius) + '=' + traceSideTex(2 * solution.circumradius));
  addFormulaStep(steps, 'Inkreisumfang', 'U_i=2\\pi r', 'U_i=2\\pi\\cdot ' + traceSideTex(solution.inradius) + '=' + traceSideTex(circleCircumference(solution.inradius)));
  addFormulaStep(steps, 'Umkreisumfang', 'U_u=2\\pi R', 'U_u=2\\pi\\cdot ' + traceSideTex(solution.circumradius) + '=' + traceSideTex(circleCircumference(solution.circumradius)));
  addFormulaStep(steps, 'Inkreisfläche', 'F_i=\\pi r^2', 'F_i=\\pi\\cdot ' + traceSideTex(solution.inradius) + '^2=' + traceSideTex(circleArea(solution.inradius)));
  addFormulaStep(steps, 'Umkreisfläche', 'F_u=\\pi R^2', 'F_u=\\pi\\cdot ' + traceSideTex(solution.circumradius) + '^2=' + traceSideTex(circleArea(solution.circumradius)));
  return steps;
}

function triangleInequalityRelationTex(firstSide, secondSide, oppositeSide) {
  // Gleiche Grenze wie isTriangleInequalityValid.
  if (valueIsFinite(firstSide) && valueIsFinite(secondSide) && valueIsFinite(oppositeSide)) {
    if (sideSumExceedsThird(firstSide, secondSide, oppositeSide)) return '>';
  }
  return '\\le';
}

export function failureFormulaSteps(message, decimalPlaces, givenInradius, givenCircumradius, givenPerimeter, givenSemiperimeter, givenArea = 0, givenA = 0, givenB = 0, givenC = 0) {
  const steps = [];
  if (xTrim(message == null ? '' : message) === '') return steps;

  activeDecimalPlaces = decimalPlaces;
  setActiveExactValues([givenInradius, givenCircumradius, givenPerimeter, givenSemiperimeter, givenArea, givenA, givenB, givenC], []);
  traceApproximate = true;
  let effectiveSemiperimeter = givenSemiperimeter;
  if (effectiveSemiperimeter === 0 && givenPerimeter > 0) effectiveSemiperimeter = givenPerimeter / 2;

  if (textContains(message, 'R ≥ 2r') && givenInradius > 0 && givenCircumradius > 0) {
    addFormulaStep(steps, 'Euler-Ungleichung für Inkreis und Umkreis', 'R\\ge 2r', 'R=' + traceSideTex(givenCircumradius) + ',\\quad 2r=2\\cdot ' + traceSideTex(givenInradius) + '=' + traceSideTex(2 * givenInradius));
  } else if ((textContains(message, 'nicht eindeutig') || textContains(message, 'mehrere')) && givenInradius > 0 && givenCircumradius > 0) {
    addFormulaStep(steps, 'Kreisprüfung', 'R>2r \\Rightarrow \\text{mehrere Formen möglich}', 'R=' + traceSideTex(givenCircumradius) + ',\\quad 2r=' + traceSideTex(2 * givenInradius));
  } else if (textContains(message, 'Umfang U und Halbumfang s')) {
    addFormulaStep(steps, 'Umfang und Halbumfang', 'U=2s', 'U=' + traceSideTex(givenPerimeter) + ',\\quad 2s=2\\cdot ' + traceSideTex(givenSemiperimeter) + '=' + traceSideTex(2 * givenSemiperimeter));
  } else if (textContains(message, 'Dreiecksungleichung') && givenA > 0 && givenB > 0 && givenC > 0) {
    addFormulaStep(steps, 'Dreiecksungleichung', 'a+b>c,\\quad a+c>b,\\quad b+c>a', '\\begin{aligned}' + traceSideTex(givenA) + '+' + traceSideTex(givenB) + '&' + triangleInequalityRelationTex(givenA, givenB, givenC) + traceSideTex(givenC) + '\\\\' + traceSideTex(givenA) + '+' + traceSideTex(givenC) + '&' + triangleInequalityRelationTex(givenA, givenC, givenB) + traceSideTex(givenB) + '\\\\' + traceSideTex(givenB) + '+' + traceSideTex(givenC) + '&' + triangleInequalityRelationTex(givenB, givenC, givenA) + traceSideTex(givenA) + '\\end{aligned}');
  } else if (textContains(message, 'höchstens 2R') && givenCircumradius > 0) {
    let sideValue = 0;
    let sideName = '';
    if (textContains(message, 'Seite a')) {
      sideName = 'a';
      sideValue = givenA;
    } else if (textContains(message, 'Seite b')) {
      sideName = 'b';
      sideValue = givenB;
    } else if (textContains(message, 'Seite c')) {
      sideName = 'c';
      sideValue = givenC;
    }
    if (sideValue > 0) addFormulaStep(steps, 'Seite und Umkreisradius', sideName + '\\le 2R', sideName + '=' + traceSideTex(sideValue) + ',\\quad 2R=2\\cdot ' + traceSideTex(givenCircumradius) + '=' + traceSideTex(2 * givenCircumradius));
  } else if (textContains(message, 'a < s') && effectiveSemiperimeter > 0) {
    addFormulaStep(steps, 'Seite kleiner als Halbumfang', 'a<s', 'a=' + traceSideTex(givenA) + ',\\quad s=' + traceSideTex(effectiveSemiperimeter));
  } else if (textContains(message, 'b < s') && effectiveSemiperimeter > 0) {
    addFormulaStep(steps, 'Seite kleiner als Halbumfang', 'b<s', 'b=' + traceSideTex(givenB) + ',\\quad s=' + traceSideTex(effectiveSemiperimeter));
  } else if (textContains(message, 'c < s') && effectiveSemiperimeter > 0) {
    addFormulaStep(steps, 'Seite kleiner als Halbumfang', 'c<s', 'c=' + traceSideTex(givenC) + ',\\quad s=' + traceSideTex(effectiveSemiperimeter));
  } else if (textContains(message, 'Fläche F ist für den Umfang zu gross') && givenArea > 0 && effectiveSemiperimeter > 0) {
    const maxAreaForSemiperimeter = sq(effectiveSemiperimeter) / (3 * sqrt(3));
    addFormulaStep(steps, 'Maximale Fläche bei gegebenem Umfang', 'F\\le\\frac{s^2}{3\\sqrt{3}}', 'F=' + traceSideTex(givenArea) + ',\\quad \\frac{s^2}{3\\sqrt{3}}=\\frac{' + traceSideTex(effectiveSemiperimeter) + '^2}{3\\sqrt{3}}=' + traceSideTex(maxAreaForSemiperimeter));
  } else if (textContains(message, 'Inkreisradius r ist für den Umfang zu gross') && givenInradius > 0 && effectiveSemiperimeter > 0) {
    const maxInradiusForSemiperimeter = effectiveSemiperimeter / (3 * sqrt(3));
    addFormulaStep(steps, 'Maximaler Inkreisradius bei gegebenem Umfang', 'r\\le\\frac{s}{3\\sqrt{3}}', 'r=' + traceSideTex(givenInradius) + ',\\quad \\frac{s}{3\\sqrt{3}}=\\frac{' + traceSideTex(effectiveSemiperimeter) + '}{3\\sqrt{3}}=' + traceSideTex(maxInradiusForSemiperimeter));
  } else if (textContains(message, 'Fläche F ist für den Umkreisradius R zu gross') && givenArea > 0 && givenCircumradius > 0) {
    const maxAreaForCircumradius = (3 * sqrt(3) / 4) * sq(givenCircumradius);
    addFormulaStep(steps, 'Maximale Fläche im Umkreis', 'F\\le\\frac{3\\sqrt{3}}{4}R^2', 'F=' + traceSideTex(givenArea) + ',\\quad \\frac{3\\sqrt{3}}{4}R^2=\\frac{3\\sqrt{3}}{4}\\cdot ' + traceSideTex(givenCircumradius) + '^2=' + traceSideTex(maxAreaForCircumradius));
  }

  return steps;
}

export function resultFormulaSteps(solution, decimalPlaces, alphaText, betaText, gammaText, coreOnly) {
  const steps = [];
  if (solution == null) return steps;

  activeDecimalPlaces = decimalPlaces;
  useSolutionExactValues(solution);
  // Ergebnisraster: gerundete Werte ohne „≈“ (wie überall in der Übersicht)
  traceApproximate = false;

  addFormulaStep(steps, 'Seite a', 'a', 'a=' + traceSideTex(solution.a));
  addFormulaStep(steps, 'Seite b', 'b', 'b=' + traceSideTex(solution.b));
  addFormulaStep(steps, 'Seite c', 'c', 'c=' + traceSideTex(solution.c));
  addFormulaStep(steps, 'Winkel Alpha', '\\alpha', '\\alpha=' + traceTextTex(alphaText));
  addFormulaStep(steps, 'Winkel Beta', '\\beta', '\\beta=' + traceTextTex(betaText));
  addFormulaStep(steps, 'Winkel Gamma', '\\gamma', '\\gamma=' + traceTextTex(gammaText));

  if (!coreOnly) {
    addFormulaStep(steps, 'Fläche F', 'F', 'F=' + traceSideTex(solution.area));
    addFormulaStep(steps, 'Umfang U', 'U', 'U=' + traceSideTex(solution.perimeter));
    addFormulaStep(steps, 'Halbumfang s', 's=\\frac{U}{2}', 's=' + traceSideTex(solution.semiperimeter));
    addFormulaStep(steps, 'Höhe zu a', 'h_a', 'h_a=' + traceSideTex(solution.heightA));
    addFormulaStep(steps, 'Höhe zu b', 'h_b', 'h_b=' + traceSideTex(solution.heightB));
    addFormulaStep(steps, 'Höhe zu c', 'h_c', 'h_c=' + traceSideTex(solution.heightC));
    addFormulaStep(steps, 'Inkreisradius r', 'r', 'r=' + traceSideTex(solution.inradius));
    addFormulaStep(steps, 'Inkreisdurchmesser', 'd_i=2r', 'd_i=' + traceSideTex(2 * solution.inradius));
    addFormulaStep(steps, 'Inkreisumfang', 'U_i=2\\pi r', 'U_i=' + traceSideTex(circleCircumference(solution.inradius)));
    addFormulaStep(steps, 'Inkreisfläche', 'F_i=\\pi r^2', 'F_i=' + traceSideTex(circleArea(solution.inradius)));
    addFormulaStep(steps, 'Umkreisradius R', 'R', 'R=' + traceSideTex(solution.circumradius));
    addFormulaStep(steps, 'Umkreisdurchmesser', 'd_u=2R', 'd_u=' + traceSideTex(2 * solution.circumradius));
    addFormulaStep(steps, 'Umkreisumfang', 'U_u=2\\pi R', 'U_u=' + traceSideTex(circleCircumference(solution.circumradius)));
    addFormulaStep(steps, 'Umkreisfläche', 'F_u=\\pi R^2', 'F_u=' + traceSideTex(circleArea(solution.circumradius)));
  }

  if (xTrim(solution.triangleKind) !== '') addFormulaStep(steps, 'Dreiecksart', '\\text{Dreiecksart}', traceTextTex(solution.triangleKind));
  traceApproximate = true;
  return steps;
}

// ---------------------------------------------------------------------------------------------
// Propagation über alle Masse
// ---------------------------------------------------------------------------------------------

function resetActiveTraceSteps() {
  activeTraceSteps.length = 0;
}

// Eingabewert zu einem Namen aus den Widerspruchsmeldungen (a, α, Fläche F …); 0 = nicht eingegeben.
function activeGivenValue(name) {
  if (textEquals(name, 'a')) return activeGivenA;
  if (textEquals(name, 'b')) return activeGivenB;
  if (textEquals(name, 'c')) return activeGivenC;
  if (textEquals(name, 'α')) return activeGivenAlpha;
  if (textEquals(name, 'β')) return activeGivenBeta;
  if (textEquals(name, 'γ')) return activeGivenGamma;
  if (textEquals(name, 'Fläche F')) return activeGivenArea;
  if (textEquals(name, 'Umfang U')) return activeGivenPerimeter;
  if (textEquals(name, 'Halbumfang s')) return activeGivenSemiperimeter;
  if (textEquals(name, 'Inkreisradius r')) return activeGivenInradius;
  return 0;
}

// „Eingegeben ist“ nur für einen eingegebenen Wert, sonst „Bekannt ist“ (abgeleitet).
function conflictKnownText(name) {
  if (activeGivenValue(name) > 0) return 'Eingegeben ist ';
  return 'Bekannt ist ';
}

// Zahl für Meldungen mit den eingestellten Dezimalstellen. Sähen beide Werte gleich aus, kommen Stellen dazu
// (höchstens 15), bis sie sich unterscheiden.
function conflictNumber(value, otherValue) {
  let places = activeDecimalPlaces;
  for (let extraPass = 1; extraPass <= 15; extraPass++) {
    if (places < 15 && formatNumber(value, places) === formatNumber(otherValue, places)) places = places + 1;
  }
  return formatNumber(value, places);
}

// ByRef: steps. Widerspruch: Der Schritt, aus dem der abweichende Wert folgt, kommt mit beiden Werten als letzter
// Schritt in den Lösungsweg (die Meldung nennt ihn; die Fehlerseite zeigt nur gesetzte eingesetzte Formeln). Die
// allgemeine Formel ergänzt CopyActiveTraceSteps aus dem Titel.
function addConflictStep(steps, stepText, symbolTex, derivedTex, knownTex) {
  addStep(steps, stepText, '', symbolTex + '=' + derivedTex + '\\neq ' + knownTex);
}

// ByRef: targetValue, steps, message
function setDerivedValue(targetValue, derivedValue, targetName, stepText, steps, message) {
  if (!valueIsFinite(derivedValue) || derivedValue <= 0) {
    message.v = 'Fehler: Die Angaben ergeben keinen gültigen Wert für ' + targetName + '.';
    return false;
  }

  if (targetValue.v > 0) {
    if (abs(targetValue.v - derivedValue) > relativeTolerance(max(targetValue.v, derivedValue))) {
      const targetSymbol = textNthField(targetName, ' ', 2);
      message.v = 'Fehler: Die Angaben widersprechen sich bei ' + targetName + '. ' + conflictKnownText(targetName) + targetSymbol + ' = ' + conflictNumber(targetValue.v, derivedValue) + ', aus dem Schritt „' + stepText + '“ folgt ' + targetSymbol + ' = ' + conflictNumber(derivedValue, targetValue.v) + '.';
      addConflictStep(steps, stepText, targetSymbol, '\\text{' + conflictNumber(derivedValue, targetValue.v) + '}', '\\text{' + conflictNumber(targetValue.v, derivedValue) + '}');
      return false;
    }
    return true;
  }

  targetValue.v = derivedValue;
  addStep(steps, stepText);
  return true;
}

// ByRef: sideValue, steps, message
function setDerivedSide(sideValue, derivedValue, sideName, stepText, steps, message, recordStep = true) {
  if (!valueIsFinite(derivedValue) || derivedValue <= 0) {
    message.v = 'Fehler: Die Angaben ergeben keine gültige Seite ' + sideName + '.';
    return false;
  }

  if (sideValue.v > 0) {
    if (abs(sideValue.v - derivedValue) > relativeTolerance(max(sideValue.v, derivedValue))) {
      message.v = 'Fehler: Die Angaben widersprechen sich bei Seite ' + sideName + '. ' + conflictKnownText(sideName) + sideName + ' = ' + conflictNumber(sideValue.v, derivedValue) + ', aus dem Schritt „' + stepText + '“ folgt ' + sideName + ' = ' + conflictNumber(derivedValue, sideValue.v) + '.';
      addConflictStep(steps, stepText, sideName, '\\text{' + conflictNumber(derivedValue, sideValue.v) + '}', '\\text{' + conflictNumber(sideValue.v, derivedValue) + '}');
      return false;
    }
    return true;
  }

  sideValue.v = derivedValue;
  if (recordStep) addStep(steps, stepText);
  return true;
}

// ByRef: message
// Jede Seite muss kürzer als der halbe Umfang sein, a < s heisst b + c > a (Web, Prüfrunde 05.12.2026). Gleichheit ist ein
// flaches Scheindreieck; die Grenze ist dieselbe wie bei der Dreiecksungleichung (relativ 1e-10). Vorher galt a = s noch als
// zulässig, und die Numerik fand ein Dreieck mit c ≈ 0.
// Nur Web (Prüfrunde 05.12., TB-20): Meldung, wenn eine Rechnung an der Grössenordnung scheitert (Quadrate und
// Produkte laufen ab etwa 1e154 über bzw. unter 1e-154 gegen 0)
const MAGNITUDE_MESSAGE = 'Fehler: Die Zahlen sind zu gross oder zu klein, um genau zu rechnen. Wähle eine andere Einheit, damit die Werte näher bei 1 liegen.';

function magnitudeOutOfRange(values) {
  return values.some((value) => value > 0 && (value > 1e150 || value < 1e-150));
}

function sidePerimeterMessage(a, b, c, perimeterInput, semiperimeterInput) {
  let semiperimeter = semiperimeterInput;
  if (!(semiperimeter > 0) && perimeterInput > 0) semiperimeter = perimeterInput / 2;
  if (!(semiperimeter > 0) || !valueIsFinite(semiperimeter)) return '';
  const limit = semiperimeter - 0.0000000001 * semiperimeter;
  if (a > 0 && a >= limit) return 'Fehler: Seite a ist für den Umfang zu gross. In jedem Dreieck gilt a < s.';
  if (b > 0 && b >= limit) return 'Fehler: Seite b ist für den Umfang zu gross. In jedem Dreieck gilt b < s.';
  if (c > 0 && c >= limit) return 'Fehler: Seite c ist für den Umfang zu gross. In jedem Dreieck gilt c < s.';
  return '';
}

function validateInputRelations(a, b, c, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput, isRightTriangle, message) {
  message.v = '';

  if (perimeterInput > 0 && semiperimeterInput > 0) {
    if (abs(perimeterInput - 2 * semiperimeterInput) > relativeTolerance(max(perimeterInput, 2 * semiperimeterInput))) {
      message.v = 'Fehler: Umfang U und Halbumfang s widersprechen sich. Es muss U = 2s gelten.';
      return false;
    }
  }

  if (inradiusInput > 0 && circumradiusInput > 0) {
    const minimumCircumradius = 2 * inradiusInput;
    if (circumradiusInput < minimumCircumradius - relativeTolerance(minimumCircumradius)) {
      message.v = 'Fehler: Inkreisradius r und Umkreisradius R sind unmöglich. Für jedes Dreieck gilt R ≥ 2r. Hier ist R = ' + conflictNumber(circumradiusInput, minimumCircumradius) + ' und 2r = ' + conflictNumber(minimumCircumradius, circumradiusInput) + '.';
      return false;
    }
    if (isRightTriangle && abs(circumradiusInput - minimumCircumradius) <= relativeTolerance(minimumCircumradius)) {
      message.v = 'Fehler: R = 2r beschreibt ein gleichseitiges Dreieck, aber kein rechtwinkliges Dreieck.';
      return false;
    }
  }

  if (circumradiusInput > 0) {
    const maxChord = 2 * circumradiusInput;
    if (a > maxChord + relativeTolerance(maxChord)) {
      message.v = 'Fehler: Seite a ist für den Umkreisradius R zu gross. Jede Seite muss höchstens 2R sein.';
      return false;
    }
    if (b > maxChord + relativeTolerance(maxChord)) {
      message.v = 'Fehler: Seite b ist für den Umkreisradius R zu gross. Jede Seite muss höchstens 2R sein.';
      return false;
    }
    if (c > maxChord + relativeTolerance(maxChord)) {
      message.v = 'Fehler: Seite c ist für den Umkreisradius R zu gross. Jede Seite muss höchstens 2R sein.';
      return false;
    }
  }

  let semiperimeter = semiperimeterInput;
  if (semiperimeter === 0 && perimeterInput > 0) semiperimeter = perimeterInput / 2;
  if (semiperimeter > 0) {
    const sideText = sidePerimeterMessage(a, b, c, 0, semiperimeter);
    if (sideText !== '') {
      message.v = sideText;
      return false;
    }

    const maxAreaForSemiperimeter = sq(semiperimeter) / (3 * sqrt(3));
    if (areaInput > maxAreaForSemiperimeter + relativeTolerance(maxAreaForSemiperimeter)) {
      message.v = 'Fehler: Die Fläche F ist für den Umfang zu gross. Maximal wäre bei diesem Halbumfang ein gleichseitiges Dreieck möglich.';
      return false;
    }

    const maxInradiusForSemiperimeter = semiperimeter / (3 * sqrt(3));
    if (inradiusInput > maxInradiusForSemiperimeter + relativeTolerance(maxInradiusForSemiperimeter)) {
      message.v = 'Fehler: Der Inkreisradius r ist für den Umfang zu gross. Maximal wäre bei diesem Halbumfang ein gleichseitiges Dreieck möglich.';
      return false;
    }
  }

  if (areaInput > 0 && circumradiusInput > 0) {
    const maxAreaForCircumradius = (3 * sqrt(3) / 4) * sq(circumradiusInput);
    if (areaInput > maxAreaForCircumradius + relativeTolerance(maxAreaForCircumradius)) {
      message.v = 'Fehler: Die Fläche F ist für den Umkreisradius R zu gross. Maximal wäre ein gleichseitiges Dreieck im Umkreis möglich.';
      return false;
    }
  }

  return true;
}

// ByRef: alle 14 Werte, steps, message
function applyDirectMeasureRelations(a, b, c, alpha, beta, gamma, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput, steps, message) {
  if (perimeterInput.v > 0) {
    if (!setDerivedValue(semiperimeterInput, perimeterInput.v / 2, 'Halbumfang s', 'Halbumfang s aus Umfang U berechnet.', steps, message)) return false;
  } else if (semiperimeterInput.v > 0) {
    if (!setDerivedValue(perimeterInput, 2 * semiperimeterInput.v, 'Umfang U', 'Umfang U aus Halbumfang s berechnet.', steps, message)) return false;
  }

  if (a.v > 0 && heightA.v > 0) {
    if (!setDerivedValue(areaInput, stableHalfProduct(a.v, heightA.v), 'Fläche F', 'Fläche F aus Seite a und Höhe zu a berechnet.', steps, message)) return false;
  }
  if (b.v > 0 && heightB.v > 0) {
    if (!setDerivedValue(areaInput, stableHalfProduct(b.v, heightB.v), 'Fläche F', 'Fläche F aus Seite b und Höhe zu b berechnet.', steps, message)) return false;
  }
  if (c.v > 0 && heightC.v > 0) {
    if (!setDerivedValue(areaInput, stableHalfProduct(c.v, heightC.v), 'Fläche F', 'Fläche F aus Seite c und Höhe zu c berechnet.', steps, message)) return false;
  }

  if (areaInput.v > 0 && heightA.v > 0) {
    if (!setDerivedSide(a, stableTwiceQuotient(areaInput.v, heightA.v), 'a', 'Seite a aus Fläche F und Höhe zu a berechnet.', steps, message)) return false;
  }
  if (areaInput.v > 0 && heightB.v > 0) {
    if (!setDerivedSide(b, stableTwiceQuotient(areaInput.v, heightB.v), 'b', 'Seite b aus Fläche F und Höhe zu b berechnet.', steps, message)) return false;
  }
  if (areaInput.v > 0 && heightC.v > 0) {
    if (!setDerivedSide(c, stableTwiceQuotient(areaInput.v, heightC.v), 'c', 'Seite c aus Fläche F und Höhe zu c berechnet.', steps, message)) return false;
  }

  if (a.v > 0 && b.v > 0 && c.v > 0 && isTriangleInequalityValid(a.v, b.v, c.v)) {
    const sidePerimeter = a.v + b.v + c.v;
    const sideArea = triangleArea(a.v, b.v, c.v);
    if (!setDerivedValue(perimeterInput, sidePerimeter, 'Umfang U', 'Umfang U aus den drei Seiten berechnet.', steps, message)) return false;
    if (!setDerivedValue(semiperimeterInput, sidePerimeter / 2, 'Halbumfang s', 'Halbumfang s aus den drei Seiten berechnet.', steps, message)) return false;
    if (!setDerivedValue(areaInput, sideArea, 'Fläche F', 'Fläche F mit Heron aus den drei Seiten berechnet.', steps, message)) return false;
  }

  if (areaInput.v > 0 && inradiusInput.v > 0) {
    if (!setDerivedValue(semiperimeterInput, areaInput.v / inradiusInput.v, 'Halbumfang s', 'Halbumfang s aus Fläche F und Inkreisradius r berechnet.', steps, message)) return false;
    if (!setDerivedValue(perimeterInput, 2 * semiperimeterInput.v, 'Umfang U', 'Umfang U aus Fläche F und Inkreisradius r berechnet.', steps, message)) return false;
  }
  if (areaInput.v > 0 && semiperimeterInput.v > 0) {
    if (!setDerivedValue(inradiusInput, areaInput.v / semiperimeterInput.v, 'Inkreisradius r', 'Inkreisradius r aus Fläche F und Halbumfang s berechnet.', steps, message)) return false;
  }
  if (inradiusInput.v > 0 && semiperimeterInput.v > 0) {
    if (!setDerivedValue(areaInput, inradiusInput.v * semiperimeterInput.v, 'Fläche F', 'Fläche F aus Inkreisradius r und Halbumfang s berechnet.', steps, message)) return false;
  }

  if (inradiusInput.v > 0 && circumradiusInput.v > 0) {
    const minimumCircumradius = 2 * inradiusInput.v;
    if (abs(circumradiusInput.v - minimumCircumradius) <= relativeTolerance(minimumCircumradius)) {
      const equilateralSide = sqrt(3) * circumradiusInput.v;
      if (!setDerivedSide(a, equilateralSide, 'a', 'Gleichseitiges Dreieck aus R = 2r erkannt; Seite a berechnet.', steps, message)) return false;
      if (!setDerivedSide(b, equilateralSide, 'b', 'Gleichseitiges Dreieck aus R = 2r erkannt; Seite b berechnet.', steps, message)) return false;
      if (!setDerivedSide(c, equilateralSide, 'c', 'Gleichseitiges Dreieck aus R = 2r erkannt; Seite c berechnet.', steps, message)) return false;
    }
  }

  return true;
}

// Zustandssignatur über CStr (7 geltende Ziffern) wie im Desktop: kleinere Änderungen beenden
// die Propagationsschleife bereits.
function solverStateSignature(a, b, c, alpha, beta, gamma, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput) {
  return cstr(a) + '|' + cstr(b) + '|' + cstr(c) + '|' + cstr(alpha) + '|' + cstr(beta) + '|' + cstr(gamma) + '|' + cstr(heightA) + '|' + cstr(heightB) + '|' + cstr(heightC) + '|' + cstr(areaInput) + '|' + cstr(perimeterInput) + '|' + cstr(semiperimeterInput) + '|' + cstr(inradiusInput) + '|' + cstr(circumradiusInput);
}

// Alle Parameter ByRef. Die 14 Werte stecken in S (Felder sind Refs), dazu ambiguous,
// areaAlternativeSolution, steps und message als Refs.
function applyGeneralPropagationPass(S, ambiguous, areaAlternativeSolution, steps, message) {
  const { a, b, c, alpha, beta, gamma, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput } = S;
  message.v = '';

  if (!applyDirectMeasureRelations(a, b, c, alpha, beta, gamma, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput, steps, message)) return false;
  // Drei vollständige Höhen bestimmen die beschrifteten Seiten bereits eindeutig und haben
  // Vorrang vor mehrdeutigen Sinus-/Umfangsrelationen.
  if (!applyThreeHeightSides(a, b, c, heightA.v, heightB.v, heightC.v, steps, message)) return false;
  if (!applyCircumradiusAngleRelations(a, b, c, alpha, beta, gamma, circumradiusInput.v, ambiguous, steps, message)) return false;
  if (!applyHeightAngleRelations(alpha, beta, gamma, a.v, b.v, c.v, heightA.v, heightB.v, heightC.v, ambiguous, steps, message)) return false;
  if (!completeAngles(alpha, beta, gamma, steps, message)) return false;
  if (!applyAreaPerimeterAngleRelations(a, b, c, alpha.v, beta.v, gamma.v, areaInput.v, perimeterInput.v, semiperimeterInput.v, ambiguous, steps, message)) return false;
  if (!applyInradiusPerimeterSideRelations(a, b, c, areaInput.v, inradiusInput.v, perimeterInput.v, semiperimeterInput.v, ambiguous, steps, message)) return false;
  if (!applyPerimeterOppositeAngleRelations(a, b, c, alpha.v, beta.v, gamma.v, perimeterInput.v, semiperimeterInput.v, ambiguous, steps, message)) return false;
  if (!applyAreaOppositeAngleRelations(a, b, c, alpha.v, beta.v, gamma.v, areaInput.v, ambiguous, steps, message)) return false;
  if (!applyPerimeterDerivedSide(a, b, c, perimeterInput.v, semiperimeterInput.v, steps, message)) return false;
  if (!applyAreaPerimeterSideRelations(a, b, c, areaInput.v, perimeterInput.v, semiperimeterInput.v, ambiguous, steps, message)) return false;
  if (!applyAreaCircumradiusSideRelations(a, b, c, areaInput.v, circumradiusInput.v, steps, message)) return false;
  if (!applyAreaWithTwoSides(a, b, c, alpha, beta, gamma, areaInput.v, steps, message, ambiguous, areaAlternativeSolution)) return false;
  if (!applyDirectMeasureRelations(a, b, c, alpha, beta, gamma, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput, steps, message)) return false;
  if (!applyAreaDerivedHeights(areaInput.v, a.v, b.v, c.v, heightA, heightB, heightC, steps)) {
    message.v = 'Fehler: Fläche F konnte nicht in Höhen umgerechnet werden.';
    return false;
  }
  if (!applyScaleFromAngles(a, b, c, alpha.v, beta.v, gamma.v, areaInput.v, perimeterInput.v, semiperimeterInput.v, inradiusInput.v, circumradiusInput.v, steps, message)) return false;

  if (!applyThreeHeightSides(a, b, c, heightA.v, heightB.v, heightC.v, steps, message)) return false;

  if (!applyHeightDerivedSides(a, b, c, alpha.v, beta.v, gamma.v, heightA.v, heightB.v, heightC.v, steps, message)) return false;
  if (!applyCircumradiusAngleRelations(a, b, c, alpha, beta, gamma, circumradiusInput.v, ambiguous, steps, message)) return false;
  if (!applyHeightAngleRelations(alpha, beta, gamma, a.v, b.v, c.v, heightA.v, heightB.v, heightC.v, ambiguous, steps, message)) return false;
  if (!completeAngles(alpha, beta, gamma, steps, message)) return false;

  return true;
}

function stateSignature(S) {
  return solverStateSignature(S.a.v, S.b.v, S.c.v, S.alpha.v, S.beta.v, S.gamma.v, S.heightA.v, S.heightB.v, S.heightC.v, S.areaInput.v, S.perimeterInput.v, S.semiperimeterInput.v, S.inradiusInput.v, S.circumradiusInput.v);
}

// Wie applyGeneralPropagationPass: S hält die 14 Refs.
function runGeneralConstraintPropagation(S, ambiguous, areaAlternativeSolution, steps, message) {
  for (let pass = 1; pass <= 8; pass++) {
    const beforeState = stateSignature(S);
    if (!validateInputRelations(S.a.v, S.b.v, S.c.v, S.areaInput.v, S.perimeterInput.v, S.semiperimeterInput.v, S.inradiusInput.v, S.circumradiusInput.v, false, message)) return false;
    if (!applyGeneralPropagationPass(S, ambiguous, areaAlternativeSolution, steps, message)) return false;
    if (!validateInputRelations(S.a.v, S.b.v, S.c.v, S.areaInput.v, S.perimeterInput.v, S.semiperimeterInput.v, S.inradiusInput.v, S.circumradiusInput.v, false, message)) return false;
    const afterState = stateSignature(S);
    if (afterState === beforeState) break;
  }

  return true;
}

// ---------------------------------------------------------------------------------------------
// Formeln zu Schritttiteln (Contains ohne Gross-/Kleinschreibung wie in Xojo)
// ---------------------------------------------------------------------------------------------

function titleMatcher(title) {
  const lowered = String(title).toLowerCase();
  return (part) => lowered.includes(part.toLowerCase());
}

function traceSymbolicFormulaForTitle(title) {
  const has = titleMatcher(title);
  if (has('Halbumfang s aus Umfang U')) return 's=\\frac{U}{2}';
  if (has('Umfang U aus Halbumfang s')) return 'U=2s';
  if (has('Umfang U aus den drei Seiten')) return 'U=a+b+c';
  if (has('Halbumfang s aus den drei Seiten')) return 's=\\frac{a+b+c}{2}';
  if (has('Fläche F mit Heron')) return 'F=\\sqrt{s(s-a)(s-b)(s-c)}';
  if (has('Fläche F aus Inkreisradius r und Halbumfang s')) return 'F=r\\cdot s';
  if (has('Inkreisradius r aus Fläche F und Halbumfang s')) return 'r=\\frac{F}{s}';
  if (has('Halbumfang s aus Fläche F und Inkreisradius r')) return 's=\\frac{F}{r}';
  if (has('Umfang U aus Fläche F und Inkreisradius r')) return 'U=2\\cdot\\frac{F}{r}';
  if (has('Höhe zu a aus Fläche F und Seite a')) return 'h_a=\\frac{2F}{a}';
  if (has('Höhe zu b aus Fläche F und Seite b')) return 'h_b=\\frac{2F}{b}';
  if (has('Höhe zu c aus Fläche F und Seite c')) return 'h_c=\\frac{2F}{c}';
  if (has('Seite a aus Fläche F und Höhe zu a')) return 'a=\\frac{2F}{h_a}';
  if (has('Seite b aus Fläche F und Höhe zu b')) return 'b=\\frac{2F}{h_b}';
  if (has('Seite c aus Fläche F und Höhe zu c')) return 'c=\\frac{2F}{h_c}';
  if (has('Fläche F aus Seite a und Höhe zu a')) return 'F=\\frac{a\\cdot h_a}{2}';
  if (has('Fläche F aus Seite b und Höhe zu b')) return 'F=\\frac{b\\cdot h_b}{2}';
  if (has('Fläche F aus Seite c und Höhe zu c')) return 'F=\\frac{c\\cdot h_c}{2}';
  if (has('Kathete a aus Fläche F und Kathete b')) return 'a=\\frac{2F}{b}';
  if (has('Kathete b aus Fläche F und Kathete a')) return 'b=\\frac{2F}{a}';
  if (has('Seite c aus Höhe zu a und β')) return 'c=\\frac{h_a}{\\sin(\\beta)}';
  if (has('Seite b aus Höhe zu a und γ')) return 'b=\\frac{h_a}{\\sin(\\gamma)}';
  if (has('Seite c aus Höhe zu b und α')) return 'c=\\frac{h_b}{\\sin(\\alpha)}';
  if (has('Seite a aus Höhe zu b und γ')) return 'a=\\frac{h_b}{\\sin(\\gamma)}';
  if (has('Seite b aus Höhe zu c und α')) return 'b=\\frac{h_c}{\\sin(\\alpha)}';
  if (has('Seite a aus Höhe zu c und β')) return 'a=\\frac{h_c}{\\sin(\\beta)}';
  if (has('Seite a aus Umfang U und den Seiten b, c')) return 'a=U-b-c';
  if (has('Seite b aus Umfang U und den Seiten a, c')) return 'b=U-a-c';
  if (has('Seite c aus Umfang U und den Seiten a, b')) return 'c=U-a-b';
  if (has('Seite a aus Fläche F, Umkreisradius R und den Seiten b, c')) return 'a=\\frac{4RF}{bc}';
  if (has('Seite b aus Fläche F, Umkreisradius R und den Seiten a, c')) return 'b=\\frac{4RF}{ac}';
  if (has('Seite c aus Fläche F, Umkreisradius R und den Seiten a, b')) return 'c=\\frac{4RF}{ab}';
  if (has('Gleichseitiges Dreieck aus R = 2r erkannt')) return 'R=2r\\Rightarrow a=b=c=\\sqrt{3}R';
  if (has('Seite a aus Umkreisradius R und α')) return 'a=2R\\sin(\\alpha)';
  if (has('Seite b aus Umkreisradius R und β')) return 'b=2R\\sin(\\beta)';
  if (has('Seite c aus Umkreisradius R und γ')) return 'c=2R\\sin(\\gamma)';
  if (has('α aus Seite a und Umkreisradius R')) return '\\alpha=\\arcsin\\left(\\frac{a}{2R}\\right)';
  if (has('β aus Seite b und Umkreisradius R')) return '\\beta=\\arcsin\\left(\\frac{b}{2R}\\right)';
  if (has('γ aus Seite c und Umkreisradius R')) return '\\gamma=\\arcsin\\left(\\frac{c}{2R}\\right)';
  if (has('α aus Fläche F und den Seiten b, c')) return '\\alpha=\\arcsin\\left(\\frac{2F}{bc}\\right)';
  if (has('β aus Fläche F und den Seiten a, c')) return '\\beta=\\arcsin\\left(\\frac{2F}{ac}\\right)';
  if (has('γ aus Fläche F und den Seiten a, b')) return '\\gamma=\\arcsin\\left(\\frac{2F}{ab}\\right)';
  // TB-22: in der zweiten Lösung über Höhe und Seite bzw. Seite und R mit β₂ usw. (supplementAngleTex)
  if (has('α über Winkelsumme')) return '\\alpha=180^{\\circ}-' + supplementAngleTex('\\beta') + '-' + supplementAngleTex('\\gamma');
  if (has('β über Winkelsumme')) return '\\beta=180^{\\circ}-' + supplementAngleTex('\\alpha') + '-' + supplementAngleTex('\\gamma');
  if (has('γ über Winkelsumme')) return '\\gamma=180^{\\circ}-' + supplementAngleTex('\\alpha') + '-' + supplementAngleTex('\\beta');
  if (has('β als Ergänzung von α zu 90°')) return '\\beta=90^{\\circ}-\\alpha';
  if (has('α als Ergänzung von β zu 90°')) return '\\alpha=90^{\\circ}-\\beta';
  if (has('Winkel mit Kosinussatz')) return '\\begin{aligned}\\alpha&=\\arccos\\left(\\frac{b^2+c^2-a^2}{2bc}\\right)\\\\\\beta&=\\arccos\\left(\\frac{a^2+c^2-b^2}{2ac}\\right)\\\\\\gamma&=\\arccos\\left(\\frac{a^2+b^2-c^2}{2ab}\\right)\\end{aligned}';
  if (has('Dritten Winkel über Winkelsumme und Seiten über Sinussatz')) return '\\begin{aligned}\\alpha+\\beta+\\gamma&=180^{\\circ}\\\\\\frac{a}{\\sin(\\alpha)}&=\\frac{b}{\\sin(\\beta)}=\\frac{c}{\\sin(\\gamma)}\\end{aligned}';
  if (has('Seite c mit Kosinussatz aus a, b und γ')) return 'c=\\sqrt{a^2+b^2-2ab\\cos(\\gamma)}';
  if (has('Seite b mit Kosinussatz aus a, c und β')) return 'b=\\sqrt{a^2+c^2-2ac\\cos(\\beta)}';
  if (has('Seite a mit Kosinussatz aus b, c und α')) return 'a=\\sqrt{b^2+c^2-2bc\\cos(\\alpha)}';
  if (has('Hypotenuse c aus Umkreisradius R')) return 'c=2R';
  if (has('Hypotenuse c mit Pythagoras')) return 'c=\\sqrt{a^2+b^2}';
  if (has('Kathete b mit Pythagoras')) return 'b=\\sqrt{c^2-a^2}';
  if (has('Kathete a mit Pythagoras')) return 'a=\\sqrt{c^2-b^2}';
  if (has('α über den Sinus aus a und c')) return '\\alpha=\\arcsin\\left(\\frac{a}{c}\\right)';
  if (has('β über den Sinus aus b und c')) return '\\beta=\\arcsin\\left(\\frac{b}{c}\\right)';
  if (has('Seiten aus Umkreisradius R und den Winkeln')) return '\\begin{aligned}a&=2R\\sin(\\alpha)\\\\b&=2R\\sin(\\beta)\\\\c&=2R\\sin(\\gamma)\\end{aligned}';
  if (has('Seiten aus Umfang U und den Winkeln')) return '\\begin{aligned}m&=\\frac{U}{\\sin(\\alpha)+\\sin(\\beta)+\\sin(\\gamma)}\\\\a&=m\\sin(\\alpha)\\\\b&=m\\sin(\\beta)\\\\c&=m\\sin(\\gamma)\\end{aligned}';
  if (has('Seiten aus Halbumfang s und den Winkeln')) return '\\begin{aligned}m&=\\frac{2s}{\\sin(\\alpha)+\\sin(\\beta)+\\sin(\\gamma)}\\\\a&=m\\sin(\\alpha)\\\\b&=m\\sin(\\beta)\\\\c&=m\\sin(\\gamma)\\end{aligned}';
  if (has('Seiten aus Fläche F und den Winkeln')) return '\\begin{aligned}m&=\\sqrt{\\frac{2F}{\\sin(\\alpha)\\sin(\\beta)\\sin(\\gamma)}}\\\\a&=m\\sin(\\alpha)\\\\b&=m\\sin(\\beta)\\\\c&=m\\sin(\\gamma)\\end{aligned}';
  if (has('Seiten aus Inkreisradius r und den Winkeln')) return '\\begin{aligned}m&=\\frac{r(\\sin\\alpha+\\sin\\beta+\\sin\\gamma)}{\\sin\\alpha\\sin\\beta\\sin\\gamma}\\\\a&=m\\sin\\alpha\\\\b&=m\\sin\\beta\\\\c&=m\\sin\\gamma\\end{aligned}';
  if (has('Aus a und α wurden b und c')) return '\\begin{aligned}c&=\\frac{a}{\\sin(\\alpha)}\\\\b&=c\\cos(\\alpha)\\end{aligned}';
  if (has('Aus b und α wurden a und c')) return '\\begin{aligned}c&=\\frac{b}{\\cos(\\alpha)}\\\\a&=b\\tan(\\alpha)\\end{aligned}';
  if (has('Aus c und α wurden a und b')) return '\\begin{aligned}a&=c\\sin(\\alpha)\\\\b&=c\\cos(\\alpha)\\end{aligned}';
  if (has('Aus a und β wurden b und c')) return '\\begin{aligned}c&=\\frac{a}{\\cos(\\beta)}\\\\b&=c\\sin(\\beta)\\end{aligned}';
  if (has('Aus b und β wurden a und c')) return '\\begin{aligned}c&=\\frac{b}{\\sin(\\beta)}\\\\a&=c\\cos(\\beta)\\end{aligned}';
  if (has('Aus c und β wurden a und b')) return '\\begin{aligned}a&=c\\cos(\\beta)\\\\b&=c\\sin(\\beta)\\end{aligned}';
  if (has('a, b und c aus Fläche F und α')) return '\\begin{aligned}c&=\\sqrt{\\frac{2F}{\\sin(\\alpha)\\cos(\\alpha)}}\\\\a&=c\\sin(\\alpha)\\\\b&=c\\cos(\\alpha)\\end{aligned}';
  if (has('a, b und c aus Umfang U und α')) return '\\begin{aligned}c&=\\frac{U}{\\sin(\\alpha)+\\cos(\\alpha)+1}\\\\a&=c\\sin(\\alpha)\\\\b&=c\\cos(\\alpha)\\end{aligned}';
  if (has('a, b und c aus Inkreisradius r und α')) return '\\begin{aligned}c&=\\frac{r(\\sin(\\alpha)+\\cos(\\alpha)+1)}{\\sin(\\alpha)\\cos(\\alpha)}\\\\a&=c\\sin(\\alpha)\\\\b&=c\\cos(\\alpha)\\end{aligned}';
  if (has('b und c aus Umfang U und Kathete a')) return '\\begin{aligned}b+c&=U-a\\\\c&=\\frac{a^2+(U-a)^2}{2(U-a)}\\\\b&=U-a-c\\end{aligned}';
  if (has('a und c aus Umfang U und Kathete b')) return '\\begin{aligned}a+c&=U-b\\\\c&=\\frac{b^2+(U-b)^2}{2(U-b)}\\\\a&=U-b-c\\end{aligned}';
  if (has('Katheten a und b aus Umfang U und Hypotenuse c')) return '\\begin{aligned}a+b&=U-c\\\\ab&=\\frac{(a+b)^2-c^2}{2}\\\\a,b&=\\frac{(a+b)\\pm\\sqrt{(a+b)^2-4ab}}{2}\\end{aligned}';
  if (has('Katheten a und b aus Inkreisradius r und Hypotenuse c')) return '\\begin{aligned}a+b&=c+2r\\\\ab&=2r(c+r)\\\\a,b&=\\frac{(a+b)\\pm\\sqrt{(a+b)^2-4ab}}{2}\\end{aligned}';
  if (has('Kathete b aus Inkreisradius r und Kathete a')) return 'b=\\frac{2r(a-r)}{a-2r}';
  if (has('Kathete a aus Inkreisradius r und Kathete b')) return 'a=\\frac{2r(b-r)}{b-2r}';
  if (has('Katheten a und b aus Fläche F und Umfang U')) return '\\begin{aligned}s&=\\frac{U}{2}\\\\r&=\\frac{F}{s}\\\\c&=s-r\\\\a+b&=U-c,\\quad ab=2F\\end{aligned}';
  if (has('Katheten a und b aus Hypotenuse c und Fläche F')) return '\\begin{aligned}a+b&=\\sqrt{c^2+4F}\\\\ab&=2F\\\\a,b&=\\frac{(a+b)\\pm\\sqrt{(a+b)^2-4ab}}{2}\\end{aligned}';
  if (has('Katheten a und b aus Hypotenuse c und Höhe zu c')) return '\\begin{aligned}ab&=c\\cdot h_c\\\\a+b&=\\sqrt{c^2+2ch_c}\\\\a,b&=\\frac{(a+b)\\pm\\sqrt{(a+b)^2-4ab}}{2}\\end{aligned}';
  if (has('Seiten aus den drei Höhen über inverse Seitenverhältnisse')) return '\\begin{aligned}a:b:c&=\\frac{1}{h_a}:\\frac{1}{h_b}:\\frac{1}{h_c}\\\\(a,b,c)&=\\lambda\\left(\\frac{1}{h_a},\\frac{1}{h_b},\\frac{1}{h_c}\\right)\\end{aligned}';
  if (has('Seite a aus den Höhen zu a, b und c übernommen')) return 'a=\\lambda\\cdot\\frac{1}{h_a}';
  if (has('Seite b aus den Höhen zu a, b und c übernommen')) return 'b=\\lambda\\cdot\\frac{1}{h_b}';
  if (has('Seite c aus den Höhen zu a, b und c übernommen')) return 'c=\\lambda\\cdot\\frac{1}{h_c}';
  if (has('Seiten a und b aus Fläche F, Umfang U und Seite c') || has('Seiten a und c aus Fläche F, Umfang U und Seite b') || has('Seiten b und c aus Fläche F, Umfang U und Seite a')) return '\\begin{aligned}s&=\\frac{U}{2}\\\\x+y&=U-z\\\\xy&=\\frac{F^2}{s(s-z)}+s^2-zs\\\\x,y&=\\frac{(x+y)\\pm\\sqrt{(x+y)^2-4xy}}{2}\\end{aligned}';
  if (has('Seiten a und b aus Fläche F, Seite c und γ') || has('Seiten a und c aus Fläche F, Seite b und β') || has('Seiten b und c aus Fläche F, Seite a und α')) return '\\begin{aligned}xy&=\\frac{2F}{\\sin(\\theta)}\\\\x+y&=\\sqrt{z^2+2xy(1+\\cos(\\theta))}\\\\x,y&=\\frac{(x+y)\\pm\\sqrt{(x+y)^2-4xy}}{2}\\end{aligned}';
  if (has('Seiten a und b aus Umfang U, Seite c und γ') || has('Seiten a und c aus Umfang U, Seite b und β') || has('Seiten b und c aus Umfang U, Seite a und α')) return '\\begin{aligned}x+y&=U-z\\\\xy&=\\frac{(U-z)^2-z^2}{2(1+\\cos(\\theta))}\\\\x,y&=\\frac{(x+y)\\pm\\sqrt{(x+y)^2-4xy}}{2}\\end{aligned}';
  if (has('SSA:')) return '\\frac{a}{\\sin(\\alpha)}=\\frac{b}{\\sin(\\beta)}=\\frac{c}{\\sin(\\gamma)}';
  return '';
}

function traceSubstitutedFormulaForTitle(title, solution) {
  if (solution == null) return '';

  const has = titleMatcher(xTrim(title));
  const kPi = piValue();
  const S = solution;

  if (has('Halbumfang s aus Umfang U')) return 's=\\frac{' + traceSideTex(S.perimeter) + '}{2}=' + traceSideTex(S.semiperimeter);
  if (has('Umfang U aus Halbumfang s')) return 'U=2\\cdot ' + traceSideTex(S.semiperimeter) + '=' + traceSideTex(S.perimeter);
  if (has('Umfang U aus den drei Seiten')) return 'U=' + traceSideTex(S.a) + '+' + traceSideTex(S.b) + '+' + traceSideTex(S.c) + '=' + traceSideTex(S.perimeter);
  if (has('Halbumfang s aus den drei Seiten')) return 's=\\frac{' + traceSideTex(S.a) + '+' + traceSideTex(S.b) + '+' + traceSideTex(S.c) + '}{2}=' + traceSideTex(S.semiperimeter);
  if (has('Fläche F mit Heron')) return 'F=\\sqrt{' + traceSideTex(S.semiperimeter) + '(' + traceSideTex(S.semiperimeter) + '-' + traceSideTex(S.a) + ')(' + traceSideTex(S.semiperimeter) + '-' + traceSideTex(S.b) + ')(' + traceSideTex(S.semiperimeter) + '-' + traceSideTex(S.c) + ')}=' + traceSideTex(S.area);
  if (has('Inkreisradius r aus Fläche F und Halbumfang s')) return 'r=\\frac{' + traceSideTex(S.area) + '}{' + traceSideTex(S.semiperimeter) + '}=' + traceSideTex(S.inradius);
  if (has('Fläche F aus Inkreisradius r und Halbumfang s')) return 'F=' + traceSideTex(S.inradius) + '\\cdot ' + traceSideTex(S.semiperimeter) + '=' + traceSideTex(S.area);
  if (has('Halbumfang s aus Fläche F und Inkreisradius r')) return 's=\\frac{' + traceSideTex(S.area) + '}{' + traceSideTex(S.inradius) + '}=' + traceSideTex(S.semiperimeter);
  if (has('Umfang U aus Fläche F und Inkreisradius r')) return 'U=2\\cdot\\frac{' + traceSideTex(S.area) + '}{' + traceSideTex(S.inradius) + '}=' + traceSideTex(S.perimeter);

  if (has('Höhe zu a aus Fläche F und Seite a')) return 'h_a=\\frac{2\\cdot ' + traceSideTex(S.area) + '}{' + traceSideTex(S.a) + '}=' + traceSideTex(S.heightA);
  if (has('Höhe zu b aus Fläche F und Seite b')) return 'h_b=\\frac{2\\cdot ' + traceSideTex(S.area) + '}{' + traceSideTex(S.b) + '}=' + traceSideTex(S.heightB);
  if (has('Höhe zu c aus Fläche F und Seite c')) return 'h_c=\\frac{2\\cdot ' + traceSideTex(S.area) + '}{' + traceSideTex(S.c) + '}=' + traceSideTex(S.heightC);
  if (has('Seite a aus Fläche F und Höhe zu a')) return 'a=\\frac{2\\cdot ' + traceSideTex(S.area) + '}{' + traceSideTex(S.heightA) + '}=' + traceSideTex(S.a);
  if (has('Seite b aus Fläche F und Höhe zu b')) return 'b=\\frac{2\\cdot ' + traceSideTex(S.area) + '}{' + traceSideTex(S.heightB) + '}=' + traceSideTex(S.b);
  if (has('Seite c aus Fläche F und Höhe zu c')) return 'c=\\frac{2\\cdot ' + traceSideTex(S.area) + '}{' + traceSideTex(S.heightC) + '}=' + traceSideTex(S.c);
  if (has('Fläche F aus Seite a und Höhe zu a')) return 'F=\\frac{' + traceSideTex(S.a) + '\\cdot ' + traceSideTex(S.heightA) + '}{2}=' + traceSideTex(S.area);
  if (has('Fläche F aus Seite b und Höhe zu b')) return 'F=\\frac{' + traceSideTex(S.b) + '\\cdot ' + traceSideTex(S.heightB) + '}{2}=' + traceSideTex(S.area);
  if (has('Fläche F aus Seite c und Höhe zu c')) return 'F=\\frac{' + traceSideTex(S.c) + '\\cdot ' + traceSideTex(S.heightC) + '}{2}=' + traceSideTex(S.area);
  if (has('Kathete a aus Fläche F und Kathete b')) return 'a=\\frac{2\\cdot ' + traceSideTex(S.area) + '}{' + traceSideTex(S.b) + '}=' + traceSideTex(S.a);
  if (has('Kathete b aus Fläche F und Kathete a')) return 'b=\\frac{2\\cdot ' + traceSideTex(S.area) + '}{' + traceSideTex(S.a) + '}=' + traceSideTex(S.b);

  if (has('Seite c aus Höhe zu a und β')) return 'c=\\frac{' + traceSideTex(S.heightA) + '}{\\sin(' + traceAngleTex(S.beta) + ')}=' + traceSideTex(S.c);
  if (has('Seite b aus Höhe zu a und γ')) return 'b=\\frac{' + traceSideTex(S.heightA) + '}{\\sin(' + traceAngleTex(S.gamma) + ')}=' + traceSideTex(S.b);
  if (has('Seite c aus Höhe zu b und α')) return 'c=\\frac{' + traceSideTex(S.heightB) + '}{\\sin(' + traceAngleTex(S.alpha) + ')}=' + traceSideTex(S.c);
  if (has('Seite a aus Höhe zu b und γ')) return 'a=\\frac{' + traceSideTex(S.heightB) + '}{\\sin(' + traceAngleTex(S.gamma) + ')}=' + traceSideTex(S.a);
  if (has('Seite b aus Höhe zu c und α')) return 'b=\\frac{' + traceSideTex(S.heightC) + '}{\\sin(' + traceAngleTex(S.alpha) + ')}=' + traceSideTex(S.b);
  if (has('Seite a aus Höhe zu c und β')) return 'a=\\frac{' + traceSideTex(S.heightC) + '}{\\sin(' + traceAngleTex(S.beta) + ')}=' + traceSideTex(S.a);

  if (has('Seite a aus Umfang U und den Seiten b, c')) return 'a=' + traceSideTex(S.perimeter) + '-' + traceSideTex(S.b) + '-' + traceSideTex(S.c) + '=' + traceSideTex(S.a);
  if (has('Seite b aus Umfang U und den Seiten a, c')) return 'b=' + traceSideTex(S.perimeter) + '-' + traceSideTex(S.a) + '-' + traceSideTex(S.c) + '=' + traceSideTex(S.b);
  if (has('Seite c aus Umfang U und den Seiten a, b')) return 'c=' + traceSideTex(S.perimeter) + '-' + traceSideTex(S.a) + '-' + traceSideTex(S.b) + '=' + traceSideTex(S.c);

  if (has('Seite a aus Fläche F, Umkreisradius R und den Seiten b, c')) return 'a=\\frac{4\\cdot ' + traceSideTex(S.circumradius) + '\\cdot ' + traceSideTex(S.area) + '}{' + traceSideTex(S.b) + '\\cdot ' + traceSideTex(S.c) + '}=' + traceSideTex(S.a);
  if (has('Seite b aus Fläche F, Umkreisradius R und den Seiten a, c')) return 'b=\\frac{4\\cdot ' + traceSideTex(S.circumradius) + '\\cdot ' + traceSideTex(S.area) + '}{' + traceSideTex(S.a) + '\\cdot ' + traceSideTex(S.c) + '}=' + traceSideTex(S.b);
  if (has('Seite c aus Fläche F, Umkreisradius R und den Seiten a, b')) return 'c=\\frac{4\\cdot ' + traceSideTex(S.circumradius) + '\\cdot ' + traceSideTex(S.area) + '}{' + traceSideTex(S.a) + '\\cdot ' + traceSideTex(S.b) + '}=' + traceSideTex(S.c);
  if (has('Gleichseitiges Dreieck aus R = 2r erkannt; Seite a')) return 'a=\\sqrt{3}\\cdot ' + traceSideTex(S.circumradius) + '=' + traceSideTex(S.a);
  if (has('Gleichseitiges Dreieck aus R = 2r erkannt; Seite b')) return 'b=\\sqrt{3}\\cdot ' + traceSideTex(S.circumradius) + '=' + traceSideTex(S.b);
  if (has('Gleichseitiges Dreieck aus R = 2r erkannt; Seite c')) return 'c=\\sqrt{3}\\cdot ' + traceSideTex(S.circumradius) + '=' + traceSideTex(S.c);

  if (has('Seite a aus Umkreisradius R und α')) return 'a=2\\cdot ' + traceSideTex(S.circumradius) + '\\cdot\\sin(' + traceAngleTex(S.alpha) + ')=' + traceSideTex(S.a);
  if (has('Seite b aus Umkreisradius R und β')) return 'b=2\\cdot ' + traceSideTex(S.circumradius) + '\\cdot\\sin(' + traceAngleTex(S.beta) + ')=' + traceSideTex(S.b);
  if (has('Seite c aus Umkreisradius R und γ')) return 'c=2\\cdot ' + traceSideTex(S.circumradius) + '\\cdot\\sin(' + traceAngleTex(S.gamma) + ')=' + traceSideTex(S.c);
  if (has('α aus Seite a und Umkreisradius R')) return '\\alpha=\\arcsin\\left(\\frac{' + traceSideTex(S.a) + '}{2\\cdot ' + traceSideTex(S.circumradius) + '}\\right)=' + traceAngleTex(S.alpha);
  if (has('β aus Seite b und Umkreisradius R')) return '\\beta=\\arcsin\\left(\\frac{' + traceSideTex(S.b) + '}{2\\cdot ' + traceSideTex(S.circumradius) + '}\\right)=' + traceAngleTex(S.beta);
  if (has('γ aus Seite c und Umkreisradius R')) return '\\gamma=\\arcsin\\left(\\frac{' + traceSideTex(S.c) + '}{2\\cdot ' + traceSideTex(S.circumradius) + '}\\right)=' + traceAngleTex(S.gamma);
  if (has('α aus Fläche F und den Seiten b, c')) return '\\alpha=\\arcsin\\left(\\frac{2\\cdot ' + traceSideTex(S.area) + '}{' + traceSideTex(S.b) + '\\cdot ' + traceSideTex(S.c) + '}\\right)=' + traceAngleTex(S.alpha);
  if (has('β aus Fläche F und den Seiten a, c')) return '\\beta=\\arcsin\\left(\\frac{2\\cdot ' + traceSideTex(S.area) + '}{' + traceSideTex(S.a) + '\\cdot ' + traceSideTex(S.c) + '}\\right)=' + traceAngleTex(S.beta);
  if (has('γ aus Fläche F und den Seiten a, b')) return '\\gamma=\\arcsin\\left(\\frac{2\\cdot ' + traceSideTex(S.area) + '}{' + traceSideTex(S.a) + '\\cdot ' + traceSideTex(S.b) + '}\\right)=' + traceAngleTex(S.gamma);

  if (has('α über Winkelsumme')) return '\\alpha=' + traceAngleTex(kPi) + '-' + traceAngleTex(S.beta) + '-' + traceAngleTex(S.gamma) + '=' + traceAngleTex(S.alpha);
  if (has('β über Winkelsumme')) return '\\beta=' + traceAngleTex(kPi) + '-' + traceAngleTex(S.alpha) + '-' + traceAngleTex(S.gamma) + '=' + traceAngleTex(S.beta);
  if (has('γ über Winkelsumme')) return '\\gamma=' + traceAngleTex(kPi) + '-' + traceAngleTex(S.alpha) + '-' + traceAngleTex(S.beta) + '=' + traceAngleTex(S.gamma);
  if (has('β als Ergänzung von α zu 90°')) return '\\beta=' + traceAngleTex(kPi / 2) + '-' + traceAngleTex(S.alpha) + '=' + traceAngleTex(S.beta);
  if (has('α als Ergänzung von β zu 90°')) return '\\alpha=' + traceAngleTex(kPi / 2) + '-' + traceAngleTex(S.beta) + '=' + traceAngleTex(S.alpha);

  if (has('Seiten aus Umkreisradius R und den Winkeln')) return '\\begin{aligned}a&=2\\cdot ' + traceSideTex(S.circumradius) + '\\cdot\\sin(' + traceAngleTex(S.alpha) + ')=' + traceSideTex(S.a) + '\\\\b&=2\\cdot ' + traceSideTex(S.circumradius) + '\\cdot\\sin(' + traceAngleTex(S.beta) + ')=' + traceSideTex(S.b) + '\\\\c&=2\\cdot ' + traceSideTex(S.circumradius) + '\\cdot\\sin(' + traceAngleTex(S.gamma) + ')=' + traceSideTex(S.c) + '\\end{aligned}';
  if (has('Seiten aus Umfang U und den Winkeln')) {
    const perimeterScale = S.perimeter / (sin(S.alpha) + sin(S.beta) + sin(S.gamma));
    return '\\begin{aligned}m&=\\frac{' + traceSideTex(S.perimeter) + '}{\\sin(' + traceAngleTex(S.alpha) + ')+\\sin(' + traceAngleTex(S.beta) + ')+\\sin(' + traceAngleTex(S.gamma) + ')}=' + traceSideTex(perimeterScale) + '\\\\a&=' + traceSideTex(perimeterScale) + '\\cdot\\sin(' + traceAngleTex(S.alpha) + ')=' + traceSideTex(S.a) + '\\\\b&=' + traceSideTex(perimeterScale) + '\\cdot\\sin(' + traceAngleTex(S.beta) + ')=' + traceSideTex(S.b) + '\\\\c&=' + traceSideTex(perimeterScale) + '\\cdot\\sin(' + traceAngleTex(S.gamma) + ')=' + traceSideTex(S.c) + '\\end{aligned}';
  }
  if (has('Seiten aus Halbumfang s und den Winkeln')) {
    const semiperimeterScale = S.perimeter / (sin(S.alpha) + sin(S.beta) + sin(S.gamma));
    return '\\begin{aligned}m&=\\frac{2\\cdot ' + traceSideTex(S.semiperimeter) + '}{\\sin(' + traceAngleTex(S.alpha) + ')+\\sin(' + traceAngleTex(S.beta) + ')+\\sin(' + traceAngleTex(S.gamma) + ')}=' + traceSideTex(semiperimeterScale) + '\\\\a&=' + traceSideTex(semiperimeterScale) + '\\cdot\\sin(' + traceAngleTex(S.alpha) + ')=' + traceSideTex(S.a) + '\\\\b&=' + traceSideTex(semiperimeterScale) + '\\cdot\\sin(' + traceAngleTex(S.beta) + ')=' + traceSideTex(S.b) + '\\\\c&=' + traceSideTex(semiperimeterScale) + '\\cdot\\sin(' + traceAngleTex(S.gamma) + ')=' + traceSideTex(S.c) + '\\end{aligned}';
  }
  if (has('Seiten aus Fläche F und den Winkeln')) {
    const areaScale = S.a / sin(S.alpha);
    return '\\begin{aligned}m&=\\sqrt{\\frac{2\\cdot ' + traceSideTex(S.area) + '}{\\sin(' + traceAngleTex(S.alpha) + ')\\sin(' + traceAngleTex(S.beta) + ')\\sin(' + traceAngleTex(S.gamma) + ')}}=' + traceSideTex(areaScale) + '\\\\a&=' + traceSideTex(areaScale) + '\\cdot\\sin(' + traceAngleTex(S.alpha) + ')=' + traceSideTex(S.a) + '\\\\b&=' + traceSideTex(areaScale) + '\\cdot\\sin(' + traceAngleTex(S.beta) + ')=' + traceSideTex(S.b) + '\\\\c&=' + traceSideTex(areaScale) + '\\cdot\\sin(' + traceAngleTex(S.gamma) + ')=' + traceSideTex(S.c) + '\\end{aligned}';
  }
  if (has('Seiten aus Inkreisradius r und den Winkeln')) {
    const inradiusScale = S.a / sin(S.alpha);
    return '\\begin{aligned}m&=\\frac{' + traceSideTex(S.inradius) + '(\\sin(' + traceAngleTex(S.alpha) + ')+\\sin(' + traceAngleTex(S.beta) + ')+\\sin(' + traceAngleTex(S.gamma) + '))}{\\sin(' + traceAngleTex(S.alpha) + ')\\sin(' + traceAngleTex(S.beta) + ')\\sin(' + traceAngleTex(S.gamma) + ')}=' + traceSideTex(inradiusScale) + '\\\\a&=' + traceSideTex(inradiusScale) + '\\cdot\\sin(' + traceAngleTex(S.alpha) + ')=' + traceSideTex(S.a) + '\\\\b&=' + traceSideTex(inradiusScale) + '\\cdot\\sin(' + traceAngleTex(S.beta) + ')=' + traceSideTex(S.b) + '\\\\c&=' + traceSideTex(inradiusScale) + '\\cdot\\sin(' + traceAngleTex(S.gamma) + ')=' + traceSideTex(S.c) + '\\end{aligned}';
  }

  if (has('Dritten Winkel über Winkelsumme und Seiten über Sinussatz')) {
    const sineScale = S.a / sin(S.alpha);
    return '\\begin{aligned}m&=\\frac{' + traceSideTex(S.a) + '}{\\sin(' + traceAngleTex(S.alpha) + ')}=' + traceSideTex(sineScale) + '\\\\a&=' + traceSideTex(S.a) + ',\\quad b=' + traceSideTex(S.b) + ',\\quad c=' + traceSideTex(S.c) + '\\\\\\alpha&=' + traceAngleTex(S.alpha) + ',\\quad \\beta=' + traceAngleTex(S.beta) + ',\\quad \\gamma=' + traceAngleTex(S.gamma) + '\\end{aligned}';
  }
  if (has('Seite c mit Kosinussatz aus a, b und γ')) return 'c=\\sqrt{' + traceSideTex(S.a) + '^2+' + traceSideTex(S.b) + '^2-2\\cdot ' + traceSideTex(S.a) + '\\cdot ' + traceSideTex(S.b) + '\\cdot\\cos(' + traceAngleTex(S.gamma) + ')}=' + traceSideTex(S.c);
  if (has('Seite b mit Kosinussatz aus a, c und β')) return 'b=\\sqrt{' + traceSideTex(S.a) + '^2+' + traceSideTex(S.c) + '^2-2\\cdot ' + traceSideTex(S.a) + '\\cdot ' + traceSideTex(S.c) + '\\cdot\\cos(' + traceAngleTex(S.beta) + ')}=' + traceSideTex(S.b);
  if (has('Seite a mit Kosinussatz aus b, c und α')) return 'a=\\sqrt{' + traceSideTex(S.b) + '^2+' + traceSideTex(S.c) + '^2-2\\cdot ' + traceSideTex(S.b) + '\\cdot ' + traceSideTex(S.c) + '\\cdot\\cos(' + traceAngleTex(S.alpha) + ')}=' + traceSideTex(S.a);
  if (has('Winkel mit Kosinussatz aus drei Seiten')) return '\\begin{aligned}\\alpha&=\\arccos\\left(\\frac{' + traceSideTex(S.b) + '^2+' + traceSideTex(S.c) + '^2-' + traceSideTex(S.a) + '^2}{2\\cdot ' + traceSideTex(S.b) + '\\cdot ' + traceSideTex(S.c) + '}\\right)=' + traceAngleTex(S.alpha) + '\\\\\\beta&=\\arccos\\left(\\frac{' + traceSideTex(S.a) + '^2+' + traceSideTex(S.c) + '^2-' + traceSideTex(S.b) + '^2}{2\\cdot ' + traceSideTex(S.a) + '\\cdot ' + traceSideTex(S.c) + '}\\right)=' + traceAngleTex(S.beta) + '\\\\\\gamma&=\\arccos\\left(\\frac{' + traceSideTex(S.a) + '^2+' + traceSideTex(S.b) + '^2-' + traceSideTex(S.c) + '^2}{2\\cdot ' + traceSideTex(S.a) + '\\cdot ' + traceSideTex(S.b) + '}\\right)=' + traceAngleTex(S.gamma) + '\\end{aligned}';

  if (has('Hypotenuse c aus Umkreisradius R')) return 'c=2\\cdot ' + traceSideTex(S.circumradius) + '=' + traceSideTex(S.c);
  if (has('Hypotenuse c mit Pythagoras')) return 'c=\\sqrt{' + traceSideTex(S.a) + '^2+' + traceSideTex(S.b) + '^2}=' + traceSideTex(S.c);
  if (has('Kathete b mit Pythagoras')) return 'b=\\sqrt{' + traceSideTex(S.c) + '^2-' + traceSideTex(S.a) + '^2}=' + traceSideTex(S.b);
  if (has('Kathete a mit Pythagoras')) return 'a=\\sqrt{' + traceSideTex(S.c) + '^2-' + traceSideTex(S.b) + '^2}=' + traceSideTex(S.a);
  if (has('α über den Sinus aus a und c')) return '\\alpha=\\arcsin\\left(\\frac{' + traceSideTex(S.a) + '}{' + traceSideTex(S.c) + '}\\right)=' + traceAngleTex(S.alpha);
  if (has('β über den Sinus aus b und c')) return '\\beta=\\arcsin\\left(\\frac{' + traceSideTex(S.b) + '}{' + traceSideTex(S.c) + '}\\right)=' + traceAngleTex(S.beta);

  if (has('Aus a und α wurden b und c')) return '\\begin{aligned}c&=\\frac{' + traceSideTex(S.a) + '}{\\sin(' + traceAngleTex(S.alpha) + ')}=' + traceSideTex(S.c) + '\\\\b&=' + traceSideTex(S.c) + '\\cdot\\cos(' + traceAngleTex(S.alpha) + ')=' + traceSideTex(S.b) + '\\end{aligned}';
  if (has('Aus b und α wurden a und c')) return '\\begin{aligned}c&=\\frac{' + traceSideTex(S.b) + '}{\\cos(' + traceAngleTex(S.alpha) + ')}=' + traceSideTex(S.c) + '\\\\a&=' + traceSideTex(S.b) + '\\cdot\\tan(' + traceAngleTex(S.alpha) + ')=' + traceSideTex(S.a) + '\\end{aligned}';
  if (has('Aus c und α wurden a und b')) return '\\begin{aligned}a&=' + traceSideTex(S.c) + '\\cdot\\sin(' + traceAngleTex(S.alpha) + ')=' + traceSideTex(S.a) + '\\\\b&=' + traceSideTex(S.c) + '\\cdot\\cos(' + traceAngleTex(S.alpha) + ')=' + traceSideTex(S.b) + '\\end{aligned}';
  if (has('Aus a und β wurden b und c')) return '\\begin{aligned}c&=\\frac{' + traceSideTex(S.a) + '}{\\cos(' + traceAngleTex(S.beta) + ')}=' + traceSideTex(S.c) + '\\\\b&=' + traceSideTex(S.c) + '\\cdot\\sin(' + traceAngleTex(S.beta) + ')=' + traceSideTex(S.b) + '\\end{aligned}';
  if (has('Aus b und β wurden a und c')) return '\\begin{aligned}c&=\\frac{' + traceSideTex(S.b) + '}{\\sin(' + traceAngleTex(S.beta) + ')}=' + traceSideTex(S.c) + '\\\\a&=' + traceSideTex(S.c) + '\\cdot\\cos(' + traceAngleTex(S.beta) + ')=' + traceSideTex(S.a) + '\\end{aligned}';
  if (has('Aus c und β wurden a und b')) return '\\begin{aligned}a&=' + traceSideTex(S.c) + '\\cdot\\cos(' + traceAngleTex(S.beta) + ')=' + traceSideTex(S.a) + '\\\\b&=' + traceSideTex(S.c) + '\\cdot\\sin(' + traceAngleTex(S.beta) + ')=' + traceSideTex(S.b) + '\\end{aligned}';

  if (has('a, b und c aus Fläche F und α')) return '\\begin{aligned}c&=\\sqrt{\\frac{2\\cdot ' + traceSideTex(S.area) + '}{\\sin(' + traceAngleTex(S.alpha) + ')\\cos(' + traceAngleTex(S.alpha) + ')}}=' + traceSideTex(S.c) + '\\\\a&=' + traceSideTex(S.c) + '\\cdot\\sin(' + traceAngleTex(S.alpha) + ')=' + traceSideTex(S.a) + '\\\\b&=' + traceSideTex(S.c) + '\\cdot\\cos(' + traceAngleTex(S.alpha) + ')=' + traceSideTex(S.b) + '\\end{aligned}';
  if (has('a, b und c aus Umfang U und α')) return '\\begin{aligned}c&=\\frac{' + traceSideTex(S.perimeter) + '}{\\sin(' + traceAngleTex(S.alpha) + ')+\\cos(' + traceAngleTex(S.alpha) + ')+1}=' + traceSideTex(S.c) + '\\\\a&=' + traceSideTex(S.c) + '\\cdot\\sin(' + traceAngleTex(S.alpha) + ')=' + traceSideTex(S.a) + '\\\\b&=' + traceSideTex(S.c) + '\\cdot\\cos(' + traceAngleTex(S.alpha) + ')=' + traceSideTex(S.b) + '\\end{aligned}';
  if (has('a, b und c aus Inkreisradius r und α')) return '\\begin{aligned}c&=\\frac{' + traceSideTex(S.inradius) + '(\\sin(' + traceAngleTex(S.alpha) + ')+\\cos(' + traceAngleTex(S.alpha) + ')+1)}{\\sin(' + traceAngleTex(S.alpha) + ')\\cos(' + traceAngleTex(S.alpha) + ')}=' + traceSideTex(S.c) + '\\\\a&=' + traceSideTex(S.c) + '\\cdot\\sin(' + traceAngleTex(S.alpha) + ')=' + traceSideTex(S.a) + '\\\\b&=' + traceSideTex(S.c) + '\\cdot\\cos(' + traceAngleTex(S.alpha) + ')=' + traceSideTex(S.b) + '\\end{aligned}';

  if (has('b und c aus Umfang U und Kathete a')) return '\\begin{aligned}b+c&=' + traceSideTex(S.perimeter) + '-' + traceSideTex(S.a) + '=' + traceSideTex(S.b + S.c) + '\\\\c&=' + traceSideTex(S.c) + '\\\\b&=' + traceSideTex(S.b) + '\\end{aligned}';
  if (has('a und c aus Umfang U und Kathete b')) return '\\begin{aligned}a+c&=' + traceSideTex(S.perimeter) + '-' + traceSideTex(S.b) + '=' + traceSideTex(S.a + S.c) + '\\\\c&=' + traceSideTex(S.c) + '\\\\a&=' + traceSideTex(S.a) + '\\end{aligned}';
  if (has('Katheten a und b aus Umfang U und Hypotenuse c')) return '\\begin{aligned}a+b&=' + traceSideTex(S.a + S.b) + '\\\\ab&=' + traceSideTex(S.a * S.b) + '\\\\a&=' + traceSideTex(S.a) + ',\\quad b=' + traceSideTex(S.b) + '\\end{aligned}';
  if (has('Katheten a und b aus Inkreisradius r und Hypotenuse c')) return '\\begin{aligned}a+b&=' + traceSideTex(S.c) + '+2\\cdot ' + traceSideTex(S.inradius) + '=' + traceSideTex(S.a + S.b) + '\\\\ab&=' + traceSideTex(S.a * S.b) + '\\\\a&=' + traceSideTex(S.a) + ',\\quad b=' + traceSideTex(S.b) + '\\end{aligned}';
  if (has('Kathete b aus Inkreisradius r und Kathete a')) return 'b=\\frac{2\\cdot ' + traceSideTex(S.inradius) + '(' + traceSideTex(S.a) + '-' + traceSideTex(S.inradius) + ')}{' + traceSideTex(S.a) + '-2\\cdot ' + traceSideTex(S.inradius) + '}=' + traceSideTex(S.b);
  if (has('Kathete a aus Inkreisradius r und Kathete b')) return 'a=\\frac{2\\cdot ' + traceSideTex(S.inradius) + '(' + traceSideTex(S.b) + '-' + traceSideTex(S.inradius) + ')}{' + traceSideTex(S.b) + '-2\\cdot ' + traceSideTex(S.inradius) + '}=' + traceSideTex(S.a);
  if (has('Katheten a und b aus Fläche F und Umfang U')) return '\\begin{aligned}s&=' + traceSideTex(S.semiperimeter) + '\\\\r&=' + traceSideTex(S.inradius) + '\\\\c&=' + traceSideTex(S.c) + '\\\\a&=' + traceSideTex(S.a) + ',\\quad b=' + traceSideTex(S.b) + '\\end{aligned}';
  if (has('Katheten a und b aus Hypotenuse c und Fläche F')) return '\\begin{aligned}a+b&=\\sqrt{' + traceSideTex(S.c) + '^2+4\\cdot ' + traceSideTex(S.area) + '}=' + traceSideTex(S.a + S.b) + '\\\\ab&=' + traceSideTex(S.a * S.b) + '\\\\a&=' + traceSideTex(S.a) + ',\\quad b=' + traceSideTex(S.b) + '\\end{aligned}';
  if (has('Katheten a und b aus Hypotenuse c und Höhe zu c')) return '\\begin{aligned}ab&=' + traceSideTex(S.c) + '\\cdot ' + traceSideTex(S.heightC) + '=' + traceSideTex(S.a * S.b) + '\\\\a+b&=' + traceSideTex(S.a + S.b) + '\\\\a&=' + traceSideTex(S.a) + ',\\quad b=' + traceSideTex(S.b) + '\\end{aligned}';

  if (has('Seiten aus den drei Höhen über inverse Seitenverhältnisse')) return '\\begin{aligned}a&=' + traceSideTex(S.a) + '\\\\b&=' + traceSideTex(S.b) + '\\\\c&=' + traceSideTex(S.c) + '\\end{aligned}';
  if (has('Seite a aus den Höhen zu a, b und c übernommen')) return 'a=\\lambda\\cdot\\frac{1}{' + traceSideTex(S.heightA) + '}=' + traceSideTex(S.a);
  if (has('Seite b aus den Höhen zu a, b und c übernommen')) return 'b=\\lambda\\cdot\\frac{1}{' + traceSideTex(S.heightB) + '}=' + traceSideTex(S.b);
  if (has('Seite c aus den Höhen zu a, b und c übernommen')) return 'c=\\lambda\\cdot\\frac{1}{' + traceSideTex(S.heightC) + '}=' + traceSideTex(S.c);
  if (has('Seiten a und b aus Fläche F, Umfang U und Seite c') || has('Seiten a und c aus Fläche F, Umfang U und Seite b') || has('Seiten b und c aus Fläche F, Umfang U und Seite a')) return '\\begin{aligned}s&=' + traceSideTex(S.semiperimeter) + '\\\\a&=' + traceSideTex(S.a) + ',\\quad b=' + traceSideTex(S.b) + ',\\quad c=' + traceSideTex(S.c) + '\\end{aligned}';
  if (has('Seiten a und b aus Fläche F, Seite c und γ') || has('Seiten a und c aus Fläche F, Seite b und β') || has('Seiten b und c aus Fläche F, Seite a und α')) return '\\begin{aligned}F&=' + traceSideTex(S.area) + '\\\\a&=' + traceSideTex(S.a) + ',\\quad b=' + traceSideTex(S.b) + ',\\quad c=' + traceSideTex(S.c) + '\\end{aligned}';
  if (has('Seiten a und b aus Umfang U, Seite c und γ') || has('Seiten a und c aus Umfang U, Seite b und β') || has('Seiten b und c aus Umfang U, Seite a und α')) return '\\begin{aligned}U&=' + traceSideTex(S.perimeter) + '\\\\a&=' + traceSideTex(S.a) + ',\\quad b=' + traceSideTex(S.b) + ',\\quad c=' + traceSideTex(S.c) + '\\end{aligned}';

  return '';
}

// ---------------------------------------------------------------------------------------------
// Dreiecksart, drei Höhen, Validierung
// ---------------------------------------------------------------------------------------------

function triangleArea(a, b, c) {
  return trigoTriangleArea(a, b, c);
}

function triangleKind(a, b, c, alpha, beta, gamma) {
  const kPi = piValue();
  const sideTolerance = relativeTolerance(max(a, max(b, c)));
  const angleToleranceValue = angleTolerance(kPi);
  let sideKind;
  let angleKind;

  if (abs(a - b) <= sideTolerance && abs(b - c) <= sideTolerance) {
    sideKind = 'gleichseitig';
  } else if (abs(a - b) <= sideTolerance || abs(a - c) <= sideTolerance || abs(b - c) <= sideTolerance) {
    sideKind = 'gleichschenklig';
  } else {
    sideKind = 'ungleichseitig';
  }

  // Nur Web (Prüfrunde 05.12., TB-21): rechtwinklig nur mit genau einem Winkel bei 90° (ein Nadeldreieck wie
  // 5 / 5 / 0.00000001 hat zwei Winkel knapp unter 90° und ist spitzwinklig)
  const nearRightCount = [alpha, beta, gamma].filter((angle) => abs(angle - kPi / 2) <= angleToleranceValue).length;
  if (nearRightCount === 1) {
    angleKind = 'rechtwinklig';
  } else if (alpha > kPi / 2 || beta > kPi / 2 || gamma > kPi / 2) {
    angleKind = 'stumpfwinklig';
  } else {
    angleKind = 'spitzwinklig';
  }

  return sideKind + ', ' + angleKind;
}

// ByRef: a, b, c, steps, message
function trySolveFromThreeHeights(a, b, c, heightA, heightB, heightC, steps, message) {
  if (heightA <= 0 || heightB <= 0 || heightC <= 0) return false;

  // Seitenverhältnisse 1/h_a : 1/h_b : 1/h_c, normiert mit der kleinsten Höhe (alle
  // Hilfsseiten <= 1), damit kein Kehrwert über- oder unterläuft.
  const heightScale = min(heightA, min(heightB, heightC));
  const unitA = heightScale / heightA;
  const unitB = heightScale / heightB;
  const unitC = heightScale / heightC;
  if (!isTriangleInequalityValid(unitA, unitB, unitC)) {
    message.v = 'Fehler: Die drei Höhen ergeben kein gültiges Dreieck.';
    return false;
  }

  const unitArea = triangleArea(unitA, unitB, unitC);
  if (unitArea <= 0) {
    message.v = 'Fehler: Die drei Höhen ergeben keine gültige Fläche.';
    return false;
  }

  const scale = heightScale / (2 * unitArea);
  a.v = scale * unitA;
  b.v = scale * unitB;
  c.v = scale * unitC;
  if (!valueIsFinite(a.v) || !valueIsFinite(b.v) || !valueIsFinite(c.v) || a.v <= 0 || b.v <= 0 || c.v <= 0) {
    message.v = 'Fehler: Das Dreieck aus den drei Höhen liegt ausserhalb des darstellbaren Zahlenbereichs.';
    return false;
  }
  const normalizedDefinition = 'm=\\min(h_a,h_b,h_c),\\quad F_q=F\\left(\\frac{m}{h_a},\\frac{m}{h_b},\\frac{m}{h_c}\\right),\\quad ';
  addStep(steps, 'Seite a aus den drei Höhen berechnet.', normalizedDefinition + 'a=\\frac{m}{2F_q}\\cdot\\frac{m}{h_a}', 'a=\\frac{' + traceSideTex(heightScale) + '}{2\\cdot ' + traceSideTex(unitArea) + '}\\cdot\\frac{' + traceSideTex(heightScale) + '}{' + traceSideTex(heightA) + '}=' + traceSideTex(a.v));
  addStep(steps, 'Seite b aus den drei Höhen berechnet.', normalizedDefinition + 'b=\\frac{m}{2F_q}\\cdot\\frac{m}{h_b}', 'b=\\frac{' + traceSideTex(heightScale) + '}{2\\cdot ' + traceSideTex(unitArea) + '}\\cdot\\frac{' + traceSideTex(heightScale) + '}{' + traceSideTex(heightB) + '}=' + traceSideTex(b.v));
  addStep(steps, 'Seite c aus den drei Höhen berechnet.', normalizedDefinition + 'c=\\frac{m}{2F_q}\\cdot\\frac{m}{h_c}', 'c=\\frac{' + traceSideTex(heightScale) + '}{2\\cdot ' + traceSideTex(unitArea) + '}\\cdot\\frac{' + traceSideTex(heightScale) + '}{' + traceSideTex(heightC) + '}=' + traceSideTex(c.v));
  return true;
}

// ByRef: a, b, c, steps, message
function applyThreeHeightSides(a, b, c, heightA, heightB, heightC, steps, message) {
  if (heightA <= 0 || heightB <= 0 || heightC <= 0) return true;
  if (a.v > 0 && b.v > 0 && c.v > 0) return true;

  const derivedA = ref(0);
  const derivedB = ref(0);
  const derivedC = ref(0);
  if (!trySolveFromThreeHeights(derivedA, derivedB, derivedC, heightA, heightB, heightC, steps, message)) return false;
  if (!setDerivedSide(a, derivedA.v, 'a', 'Seite a aus den Höhen zu a, b und c übernommen.', steps, message, false)) return false;
  if (!setDerivedSide(b, derivedB.v, 'b', 'Seite b aus den Höhen zu a, b und c übernommen.', steps, message, false)) return false;
  if (!setDerivedSide(c, derivedC.v, 'c', 'Seite c aus den Höhen zu a, b und c übernommen.', steps, message, false)) return false;
  return true;
}

// ByRef: message
function validateKnownHeights(givenHeightA, givenHeightB, givenHeightC, solvedA, solvedB, solvedC, message) {
  const area = triangleArea(solvedA, solvedB, solvedC);
  if (area <= 0) {
    // Nur Web (Prüfrunde 05.12., TB-20): verständliche Meldung statt „keine gültige Fläche für die Höhenprüfung“
    message.v = magnitudeOutOfRange([solvedA, solvedB, solvedC, givenHeightA, givenHeightB, givenHeightC]) ? MAGNITUDE_MESSAGE
      : 'Fehler: Das Dreieck ist zu flach, um seine Fläche genau zu berechnen (ein Winkel liegt unter etwa 0.001°).';
    return false;
  }

  const solvedHeightA = stableTwiceQuotient(area, solvedA);
  const solvedHeightB = stableTwiceQuotient(area, solvedB);
  const solvedHeightC = stableTwiceQuotient(area, solvedC);

  if (givenHeightA > 0 && abs(givenHeightA - solvedHeightA) > relativeTolerance(max(givenHeightA, solvedHeightA))) {
    message.v = 'Fehler: Die eingegebene Höhe zu a passt nicht zur berechneten Lösung. Eingegeben ist ' + conflictNumber(givenHeightA, solvedHeightA) + ', aus der Lösung folgt ' + conflictNumber(solvedHeightA, givenHeightA) + '.';
    return false;
  }
  if (givenHeightB > 0 && abs(givenHeightB - solvedHeightB) > relativeTolerance(max(givenHeightB, solvedHeightB))) {
    message.v = 'Fehler: Die eingegebene Höhe zu b passt nicht zur berechneten Lösung. Eingegeben ist ' + conflictNumber(givenHeightB, solvedHeightB) + ', aus der Lösung folgt ' + conflictNumber(solvedHeightB, givenHeightB) + '.';
    return false;
  }
  if (givenHeightC > 0 && abs(givenHeightC - solvedHeightC) > relativeTolerance(max(givenHeightC, solvedHeightC))) {
    message.v = 'Fehler: Die eingegebene Höhe zu c passt nicht zur berechneten Lösung. Eingegeben ist ' + conflictNumber(givenHeightC, solvedHeightC) + ', aus der Lösung folgt ' + conflictNumber(solvedHeightC, givenHeightC) + '.';
    return false;
  }

  return true;
}

// ByRef: message
function validateKnownDerived(givenArea, givenPerimeter, givenSemiperimeter, givenInradius, givenCircumradius, solvedA, solvedB, solvedC, solvedAlpha, message) {
  const area = triangleArea(solvedA, solvedB, solvedC);
  const perimeter = solvedA + solvedB + solvedC;
  const semiperimeter = perimeter / 2;
  let inradius = 0;
  let circumradius = 0;

  if (semiperimeter > 0) inradius = area / semiperimeter;
  if (sin(solvedAlpha) !== 0) circumradius = solvedA / (2 * sin(solvedAlpha));

  if (givenArea > 0 && abs(givenArea - area) > relativeTolerance(max(givenArea, area))) {
    message.v = 'Fehler: Die eingegebene Fläche F passt nicht zur berechneten Lösung. Eingegeben ist F = ' + conflictNumber(givenArea, area) + ', aus der Lösung folgt F = ' + conflictNumber(area, givenArea) + '.';
    return false;
  }
  if (givenPerimeter > 0 && abs(givenPerimeter - perimeter) > relativeTolerance(max(givenPerimeter, perimeter))) {
    message.v = 'Fehler: Der eingegebene Umfang U passt nicht zur berechneten Lösung. Eingegeben ist U = ' + conflictNumber(givenPerimeter, perimeter) + ', aus der Lösung folgt U = ' + conflictNumber(perimeter, givenPerimeter) + '.';
    return false;
  }
  if (givenSemiperimeter > 0 && abs(givenSemiperimeter - semiperimeter) > relativeTolerance(max(givenSemiperimeter, semiperimeter))) {
    message.v = 'Fehler: Der eingegebene Halbumfang s passt nicht zur berechneten Lösung. Eingegeben ist s = ' + conflictNumber(givenSemiperimeter, semiperimeter) + ', aus der Lösung folgt s = ' + conflictNumber(semiperimeter, givenSemiperimeter) + '.';
    return false;
  }
  if (givenInradius > 0 && abs(givenInradius - inradius) > relativeTolerance(max(givenInradius, inradius))) {
    message.v = 'Fehler: Die eingegebene Inkreisangabe passt nicht zur berechneten Lösung. Eingegeben ist r = ' + conflictNumber(givenInradius, inradius) + ', aus der Lösung folgt r = ' + conflictNumber(inradius, givenInradius) + '.';
    return false;
  }
  if (givenCircumradius > 0 && abs(givenCircumradius - circumradius) > relativeTolerance(max(givenCircumradius, circumradius))) {
    message.v = 'Fehler: Die eingegebene Umkreisangabe passt nicht zur berechneten Lösung. Eingegeben ist R = ' + conflictNumber(givenCircumradius, circumradius) + ', aus der Lösung folgt R = ' + conflictNumber(circumradius, givenCircumradius) + '.';
    return false;
  }

  return true;
}

// ByRef: message
function validateKnownValues(givenA, givenB, givenC, givenAlpha, givenBeta, givenGamma, solvedA, solvedB, solvedC, solvedAlpha, solvedBeta, solvedGamma, message) {
  const kPi = piValue();
  if (givenA > 0 && abs(givenA - solvedA) > relativeTolerance(max(givenA, solvedA))) {
    message.v = 'Fehler: Die eingegebene Seite a passt nicht zur berechneten Lösung. Eingegeben ist a = ' + conflictNumber(givenA, solvedA) + ', aus der Lösung folgt a = ' + conflictNumber(solvedA, givenA) + '.';
    return false;
  }
  if (givenB > 0 && abs(givenB - solvedB) > relativeTolerance(max(givenB, solvedB))) {
    message.v = 'Fehler: Die eingegebene Seite b passt nicht zur berechneten Lösung. Eingegeben ist b = ' + conflictNumber(givenB, solvedB) + ', aus der Lösung folgt b = ' + conflictNumber(solvedB, givenB) + '.';
    return false;
  }
  if (givenC > 0 && abs(givenC - solvedC) > relativeTolerance(max(givenC, solvedC))) {
    message.v = 'Fehler: Die eingegebene Seite c passt nicht zur berechneten Lösung. Eingegeben ist c = ' + conflictNumber(givenC, solvedC) + ', aus der Lösung folgt c = ' + conflictNumber(solvedC, givenC) + '.';
    return false;
  }
  if (givenAlpha > 0 && abs(givenAlpha - solvedAlpha) > angleTolerance(kPi)) {
    message.v = 'Fehler: Der eingegebene Winkel Alpha passt nicht zur berechneten Lösung. Eingegeben ist α = ' + conflictNumber(givenAlpha * 180 / kPi, solvedAlpha * 180 / kPi) + '°, aus der Lösung folgt α = ' + conflictNumber(solvedAlpha * 180 / kPi, givenAlpha * 180 / kPi) + '°.';
    return false;
  }
  if (givenBeta > 0 && abs(givenBeta - solvedBeta) > angleTolerance(kPi)) {
    message.v = 'Fehler: Der eingegebene Winkel Beta passt nicht zur berechneten Lösung. Eingegeben ist β = ' + conflictNumber(givenBeta * 180 / kPi, solvedBeta * 180 / kPi) + '°, aus der Lösung folgt β = ' + conflictNumber(solvedBeta * 180 / kPi, givenBeta * 180 / kPi) + '°.';
    return false;
  }
  if (givenGamma > 0 && abs(givenGamma - solvedGamma) > angleTolerance(kPi)) {
    message.v = 'Fehler: Der eingegebene Winkel Gamma passt nicht zur berechneten Lösung. Eingegeben ist γ = ' + conflictNumber(givenGamma * 180 / kPi, solvedGamma * 180 / kPi) + '°, aus der Lösung folgt γ = ' + conflictNumber(solvedGamma * 180 / kPi, givenGamma * 180 / kPi) + '°.';
    return false;
  }

  return true;
}

// Bequeme Bündel-Varianten für die Routen (G = gegebene Werte).
function validateAll(G, a, b, c, alpha, beta, gamma, message) {
  if (!validateKnownValues(G.givenA, G.givenB, G.givenC, G.givenAlpha, G.givenBeta, G.givenGamma, a, b, c, alpha, beta, gamma, message)) return false;
  if (!validateKnownHeights(G.givenHeightA, G.givenHeightB, G.givenHeightC, a, b, c, message)) return false;
  if (!validateKnownDerived(G.givenArea, G.givenPerimeter, G.givenSemiperimeter, G.givenInradius, G.givenCircumradius, a, b, c, alpha, message)) return false;
  return true;
}

function solverInputsAreFinite(a, b, c, alpha, beta, gamma, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput) {
  return valueIsFinite(a) && valueIsFinite(b) && valueIsFinite(c) && valueIsFinite(alpha) && valueIsFinite(beta) && valueIsFinite(gamma) && valueIsFinite(heightA) && valueIsFinite(heightB) && valueIsFinite(heightC) && valueIsFinite(areaInput) && valueIsFinite(perimeterInput) && valueIsFinite(semiperimeterInput) && valueIsFinite(inradiusInput) && valueIsFinite(circumradiusInput);
}

// ---------------------------------------------------------------------------------------------
// Öffentlicher Einstieg
// ---------------------------------------------------------------------------------------------

/**
 * Wie TriangleSolver.Solve (Desktop-Signatur, Winkel in Radiant, 0 = nicht gegeben).
 */
// derivedInputs (nur Web): Namen der Eingaben, die nicht getippt, sondern umgerechnet sind (r aus dᵢ, Uᵢ oder Fᵢ
// usw.); der Lösungsweg zeigt sie gerundet statt „wie eingegeben“.
export function solveTriangle(a, b, c, alpha, beta, gamma, isRightTriangle, dezimalstellen, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput, derivedInputs = []) {
  resetActiveTraceSteps();
  activeDecimalPlaces = max(0, min(15, dezimalstellen));
  const derived = Array.isArray(derivedInputs) ? derivedInputs : [];
  setActiveExactValues([a, b, c, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput,
    derived.includes('inradius') ? 0 : inradiusInput, derived.includes('circumradius') ? 0 : circumradiusInput], [alpha, beta, gamma]);
  traceApproximate = true;
  activeGivenA = a;
  activeGivenB = b;
  activeGivenC = c;
  activeGivenAlpha = alpha;
  activeGivenBeta = beta;
  activeGivenGamma = gamma;
  activeGivenArea = areaInput;
  activeGivenPerimeter = perimeterInput;
  activeGivenSemiperimeter = semiperimeterInput;
  activeGivenInradius = inradiusInput;

  if (!solverInputsAreFinite(a, b, c, alpha, beta, gamma, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput)) {
    return fail('Fehler: NaN oder unendliche Eingabewerte sind nicht gültig.');
  }

  // Eingaben ohne jedes Dreieck sofort melden, bevor eine Route oder die Numerik ein flaches Scheindreieck findet.
  if (perimeterInput > 0 && semiperimeterInput > 0 && abs(perimeterInput - 2 * semiperimeterInput) > relativeTolerance(max(perimeterInput, 2 * semiperimeterInput))) {
    return fail('Fehler: Umfang U und Halbumfang s widersprechen sich. Es muss U = 2s gelten.');
  }
  const sidePerimeterText = sidePerimeterMessage(a, b, c, perimeterInput, semiperimeterInput);
  if (sidePerimeterText !== '' && a >= 0 && b >= 0 && c >= 0) return fail(sidePerimeterText);

  if (isRightTriangle) {
    return attachExactValues(solveRightTriangle(a, b, c, alpha, beta, gamma, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput));
  } else {
    return attachExactValues(solveGeneralTriangle(a, b, c, alpha, beta, gamma, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput));
  }
}

function inputNumber(value) {
  if (value === undefined || value === null || value === '') return 0;
  return Number(value);
}

/**
 * solve({ a, b, c, alpha, beta, gamma, right, decimals, heightA, heightB, heightC, area, perimeter,
 *         semiperimeter, inradius, circumradius }) → TriangleSolution. Fehlende Werte = 0.
 */
export function solve(input = {}) {
  let decimals = Number(input.decimals);
  if (input.decimals == null || input.decimals === '' || !Number.isFinite(decimals)) decimals = 4;
  decimals = Math.trunc(decimals);
  return solveTriangle(
    inputNumber(input.a), inputNumber(input.b), inputNumber(input.c),
    inputNumber(input.alpha), inputNumber(input.beta), inputNumber(input.gamma),
    Boolean(input.right), decimals,
    inputNumber(input.heightA), inputNumber(input.heightB), inputNumber(input.heightC),
    inputNumber(input.area), inputNumber(input.perimeter), inputNumber(input.semiperimeter),
    inputNumber(input.inradius), inputNumber(input.circumradius), input.derived || [],
  );
}

// Im Desktop ohne Aufrufer (BetterSolutionCandidate), für den Methodenvergleich erhalten.
function solutionRouteScore(solution) {
  if (solution === null) return 1000000;

  let score = solution.traceSteps.length;
  if (textEquals(solution.caseName, 'Numerisch')) score = score + 100;
  if (textEquals(solution.caseName, 'Propagation')) score = score + 20;
  if (textEquals(solution.caseName, 'SSS')) score = score + 0;
  if (textEquals(solution.caseName, 'SAS')) score = score + 1;
  if (textEquals(solution.caseName, 'ASA/AAS')) score = score + 1;
  if (textEquals(solution.caseName, 'SSA')) score = score + 2;
  if (textEquals(solution.caseName, 'HHH')) score = score + 3;
  return score;
}

function betterSolutionCandidate(currentBest, candidate) {
  if (candidate === null) return currentBest;
  if (!candidate.success) return currentBest;
  if (currentBest === null) return candidate;

  if (solutionRouteScore(candidate) < solutionRouteScore(currentBest)) return candidate;
  return currentBest;
}
void betterSolutionCandidate;

function trimActiveTraceSteps(lastUboundToKeep) {
  if (activeTraceSteps.length > lastUboundToKeep + 1) activeTraceSteps.length = max(0, lastUboundToKeep + 1);
}

// ---------------------------------------------------------------------------------------------
// Allgemeine Dreiecke: Kernrouten
// G = { givenA … givenCircumradius } (ByVal im Desktop), cur* = aktuelle Masse (ByVal).
// ---------------------------------------------------------------------------------------------

// ByRef: a, b, c, alpha, beta, gamma, ambiguous, areaAlternativeSolution, steps
function trySolveGeneralCoreRoute(a, b, c, alpha, beta, gamma, G, currentArea, currentPerimeter, currentSemiperimeter, currentInradius, currentCircumradius, ambiguous, areaAlternativeSolution, steps) {
  const kPi = piValue();
  const validationMessage = ref('');
  const knownSides = (a.v > 0 ? 1 : 0) + (b.v > 0 ? 1 : 0) + (c.v > 0 ? 1 : 0);
  const knownAngles = (alpha.v > 0 ? 1 : 0) + (beta.v > 0 ? 1 : 0) + (gamma.v > 0 ? 1 : 0);

  if (G.givenAlpha > 0 && G.givenBeta > 0 && G.givenGamma > 0) {
    if (abs(G.givenAlpha + G.givenBeta + G.givenGamma - kPi) > angleTolerance(kPi)) return null;
  }

  if (knownSides === 3) {
    if (!isTriangleInequalityValid(a.v, b.v, c.v)) return null;
    computeAnglesFromSides(alpha, beta, gamma, a.v, b.v, c.v, steps, true);
    if (!validateAll(G, a.v, b.v, c.v, alpha.v, beta.v, gamma.v, validationMessage)) return null;
    // Fall nur dann SSS, wenn die drei Seiten eingegeben sind; sonst kamen sie erst aus der Propagation.
    let sideCaseName = 'SSS';
    if (G.givenA === 0 || G.givenB === 0 || G.givenC === 0) sideCaseName = 'Propagation';
    if (G.givenA === 0 && G.givenB === 0 && G.givenC === 0 && G.givenAlpha === 0 && G.givenBeta === 0 && G.givenGamma === 0 && G.givenHeightA > 0 && G.givenHeightB > 0 && G.givenHeightC > 0 && G.givenArea === 0 && G.givenPerimeter === 0 && G.givenSemiperimeter === 0 && G.givenInradius === 0 && G.givenCircumradius === 0) sideCaseName = 'HHH';
    return success(a.v, b.v, c.v, alpha.v, beta.v, gamma.v, sideCaseName, steps.v, ambiguous.v);
  }

  if (knownAngles === 3) {
    const angleSum = alpha.v + beta.v + gamma.v;
    if (abs(angleSum - kPi) > angleTolerance(kPi)) return null;
  }

  if (knownAngles >= 2) {
    const angleMessage = ref('');
    if (!completeAngles(alpha, beta, gamma, steps, angleMessage)) return null;

    const needsA = (a.v === 0);
    const needsB = (b.v === 0);
    const needsC = (c.v === 0);
    let scale = 0;
    let knownSideName = '';
    let knownSideValue = 0;
    let knownAngleFormula = '';
    let knownAngleValue = 0;
    let knownSideIsGiven = false;
    if (a.v > 0 && sin(alpha.v) !== 0) {
      scale = a.v / sin(alpha.v);
      knownSideName = 'a';
      knownSideValue = a.v;
      knownAngleFormula = '\\alpha';
      knownAngleValue = alpha.v;
      knownSideIsGiven = (G.givenA > 0);
    } else if (b.v > 0 && sin(beta.v) !== 0) {
      scale = b.v / sin(beta.v);
      knownSideName = 'b';
      knownSideValue = b.v;
      knownAngleFormula = '\\beta';
      knownAngleValue = beta.v;
      knownSideIsGiven = (G.givenB > 0);
    } else if (c.v > 0 && sin(gamma.v) !== 0) {
      scale = c.v / sin(gamma.v);
      knownSideName = 'c';
      knownSideValue = c.v;
      knownAngleFormula = '\\gamma';
      knownAngleValue = gamma.v;
      knownSideIsGiven = (G.givenC > 0);
    }
    // ASA/AAS nur mit zwei eingegebenen Winkeln und eingegebener Seite; sonst „Propagation“.
    const givenAngleCount = (G.givenAlpha > 0 ? 1 : 0) + (G.givenBeta > 0 ? 1 : 0) + (G.givenGamma > 0 ? 1 : 0);
    let angleCaseName = 'ASA/AAS';
    if (givenAngleCount < 2 || !knownSideIsGiven) angleCaseName = 'Propagation';

    if (scale > 0) {
      if (needsA) a.v = scale * sin(alpha.v);
      if (needsB) b.v = scale * sin(beta.v);
      if (needsC) c.v = scale * sin(gamma.v);
      if (needsA) addSsaSideStep(steps, 'a', a.v, knownSideName, knownSideValue, '\\alpha', alpha.v, knownAngleFormula, knownAngleValue);
      if (needsB) addSsaSideStep(steps, 'b', b.v, knownSideName, knownSideValue, '\\beta', beta.v, knownAngleFormula, knownAngleValue);
      if (needsC) addSsaSideStep(steps, 'c', c.v, knownSideName, knownSideValue, '\\gamma', gamma.v, knownAngleFormula, knownAngleValue);
      if (!validateAll(G, a.v, b.v, c.v, alpha.v, beta.v, gamma.v, validationMessage)) return null;
      return success(a.v, b.v, c.v, alpha.v, beta.v, gamma.v, angleCaseName, steps.v, ambiguous.v);
    }

    if (a.v === 0 || b.v === 0 || c.v === 0) {
      const scaleMessage = ref('');
      if (!applyScaleFromAngles(a, b, c, alpha.v, beta.v, gamma.v, currentArea, currentPerimeter, currentSemiperimeter, currentInradius, currentCircumradius, steps, scaleMessage)) return null;
      if (a.v > 0 && b.v > 0 && c.v > 0) {
        if (!validateAll(G, a.v, b.v, c.v, alpha.v, beta.v, gamma.v, validationMessage)) return null;
        // Seiten aus R, U, s, F oder r statt aus einer eingegebenen Seite
        return success(a.v, b.v, c.v, alpha.v, beta.v, gamma.v, 'Propagation', steps.v, ambiguous.v);
      }
    }
  }

  if (a.v > 0 && b.v > 0 && gamma.v > 0 && c.v === 0) {
    c.v = sideFromIncludedAngle(a.v, b.v, gamma.v);
    addStep(steps, 'Seite c mit Kosinussatz aus a, b und γ berechnet.', 'c=\\sqrt{a^2+b^2-2ab\\cos(\\gamma)}', 'c=\\sqrt{' + traceSideTex(a.v) + '^2+' + traceSideTex(b.v) + '^2-2\\cdot ' + traceSideTex(a.v) + '\\cdot ' + traceSideTex(b.v) + '\\cdot\\cos(' + traceAngleTex(gamma.v) + ')}=' + traceSideTex(c.v));
    computeAnglesFromSides(alpha, beta, gamma, a.v, b.v, c.v, steps, true);
    if (!validateAll(G, a.v, b.v, c.v, alpha.v, beta.v, gamma.v, validationMessage)) return null;
    let sasCaseName1 = 'SAS';
    if (G.givenA === 0 || G.givenB === 0 || G.givenGamma === 0) sasCaseName1 = 'Propagation';
    const sasSolution1 = success(a.v, b.v, c.v, alpha.v, beta.v, gamma.v, sasCaseName1, steps.v, ambiguous.v);
    attachValidatedAlternative(sasSolution1, areaAlternativeSolution.v, G.givenA, G.givenB, G.givenC, G.givenAlpha, G.givenBeta, G.givenGamma, G.givenHeightA, G.givenHeightB, G.givenHeightC, G.givenArea, G.givenPerimeter, G.givenSemiperimeter, G.givenInradius, G.givenCircumradius, validationMessage);
    return sasSolution1;
  }

  if (a.v > 0 && c.v > 0 && beta.v > 0 && b.v === 0) {
    b.v = sideFromIncludedAngle(a.v, c.v, beta.v);
    addStep(steps, 'Seite b mit Kosinussatz aus a, c und β berechnet.', 'b=\\sqrt{a^2+c^2-2ac\\cos(\\beta)}', 'b=\\sqrt{' + traceSideTex(a.v) + '^2+' + traceSideTex(c.v) + '^2-2\\cdot ' + traceSideTex(a.v) + '\\cdot ' + traceSideTex(c.v) + '\\cdot\\cos(' + traceAngleTex(beta.v) + ')}=' + traceSideTex(b.v));
    computeAnglesFromSides(alpha, beta, gamma, a.v, b.v, c.v, steps, true);
    if (!validateAll(G, a.v, b.v, c.v, alpha.v, beta.v, gamma.v, validationMessage)) return null;
    let sasCaseName2 = 'SAS';
    if (G.givenA === 0 || G.givenC === 0 || G.givenBeta === 0) sasCaseName2 = 'Propagation';
    const sasSolution2 = success(a.v, b.v, c.v, alpha.v, beta.v, gamma.v, sasCaseName2, steps.v, ambiguous.v);
    attachValidatedAlternative(sasSolution2, areaAlternativeSolution.v, G.givenA, G.givenB, G.givenC, G.givenAlpha, G.givenBeta, G.givenGamma, G.givenHeightA, G.givenHeightB, G.givenHeightC, G.givenArea, G.givenPerimeter, G.givenSemiperimeter, G.givenInradius, G.givenCircumradius, validationMessage);
    return sasSolution2;
  }

  if (b.v > 0 && c.v > 0 && alpha.v > 0 && a.v === 0) {
    a.v = sideFromIncludedAngle(b.v, c.v, alpha.v);
    addStep(steps, 'Seite a mit Kosinussatz aus b, c und α berechnet.', 'a=\\sqrt{b^2+c^2-2bc\\cos(\\alpha)}', 'a=\\sqrt{' + traceSideTex(b.v) + '^2+' + traceSideTex(c.v) + '^2-2\\cdot ' + traceSideTex(b.v) + '\\cdot ' + traceSideTex(c.v) + '\\cdot\\cos(' + traceAngleTex(alpha.v) + ')}=' + traceSideTex(a.v));
    computeAnglesFromSides(alpha, beta, gamma, a.v, b.v, c.v, steps, true);
    if (!validateAll(G, a.v, b.v, c.v, alpha.v, beta.v, gamma.v, validationMessage)) return null;
    let sasCaseName3 = 'SAS';
    if (G.givenB === 0 || G.givenC === 0 || G.givenAlpha === 0) sasCaseName3 = 'Propagation';
    const sasSolution3 = success(a.v, b.v, c.v, alpha.v, beta.v, gamma.v, sasCaseName3, steps.v, ambiguous.v);
    attachValidatedAlternative(sasSolution3, areaAlternativeSolution.v, G.givenA, G.givenB, G.givenC, G.givenAlpha, G.givenBeta, G.givenGamma, G.givenHeightA, G.givenHeightB, G.givenHeightC, G.givenArea, G.givenPerimeter, G.givenSemiperimeter, G.givenInradius, G.givenCircumradius, validationMessage);
    return sasSolution3;
  }

  const alternativeSolution = ref(null);
  if (trySolveSsa(a, b, c, alpha, beta, gamma, ambiguous, steps, alternativeSolution)) {
    return finishSsaSolutions(G, a.v, b.v, c.v, alpha.v, beta.v, gamma.v, ambiguous, steps.v, alternativeSolution, validationMessage, false);
  }

  return null;
}

// Gemeinsamer Abschluss der SSA-Route (im Desktop zweimal wörtlich gleich: in
// TrySolveGeneralCoreRoute und SolveGeneralTriangleExhaustive). failWhenInvalid: Exhaustive gibt
// statt Nil Fail(validationMessage, steps) zurück.
function finishSsaSolutions(G, a, b, c, alpha, beta, gamma, ambiguous, steps, alternativeSolution, validationMessage, failWhenInvalid) {
  let primaryIsValid = validateKnownValues(G.givenA, G.givenB, G.givenC, G.givenAlpha, G.givenBeta, G.givenGamma, a, b, c, alpha, beta, gamma, validationMessage);
  if (primaryIsValid) primaryIsValid = validateKnownHeights(G.givenHeightA, G.givenHeightB, G.givenHeightC, a, b, c, validationMessage);
  if (primaryIsValid) primaryIsValid = validateKnownDerived(G.givenArea, G.givenPerimeter, G.givenSemiperimeter, G.givenInradius, G.givenCircumradius, a, b, c, alpha, validationMessage);

  if (alternativeSolution.v !== null) {
    const alt = alternativeSolution.v;
    if (!validateKnownValues(G.givenA, G.givenB, G.givenC, G.givenAlpha, G.givenBeta, G.givenGamma, alt.a, alt.b, alt.c, alt.alpha, alt.beta, alt.gamma, validationMessage)) alternativeSolution.v = null;
  }
  if (alternativeSolution.v !== null) {
    const alt = alternativeSolution.v;
    if (!validateKnownHeights(G.givenHeightA, G.givenHeightB, G.givenHeightC, alt.a, alt.b, alt.c, validationMessage)) alternativeSolution.v = null;
  }
  if (alternativeSolution.v !== null) {
    const alt = alternativeSolution.v;
    if (!validateKnownDerived(G.givenArea, G.givenPerimeter, G.givenSemiperimeter, G.givenInradius, G.givenCircumradius, alt.a, alt.b, alt.c, alt.alpha, validationMessage)) alternativeSolution.v = null;
  }
  if (alternativeSolution.v === null && textEquals(ambiguous.v, 'Zweite mögliche SSA-Lösung vorhanden.')) ambiguous.v = '';
  // SSA nur, wenn zwei Seiten und ein nicht eingeschlossener Winkel eingegeben sind; sonst „Propagation“.
  const givenSsaTriple = (G.givenAlpha > 0 && G.givenA > 0 && (G.givenB > 0 || G.givenC > 0)) || (G.givenBeta > 0 && G.givenB > 0 && (G.givenA > 0 || G.givenC > 0)) || (G.givenGamma > 0 && G.givenC > 0 && (G.givenA > 0 || G.givenB > 0));
  let ssaCaseName = 'SSA';
  if (!givenSsaTriple) ssaCaseName = 'Propagation';
  if (alternativeSolution.v !== null) alternativeSolution.v.caseName = ssaCaseName;

  if (primaryIsValid) {
    const solution = success(a, b, c, alpha, beta, gamma, ssaCaseName, steps, ambiguous.v);
    if (alternativeSolution.v !== null) {
      solution.alternativeSolution = alternativeSolution.v;
      alternativeSolution.v.alternativeSolution = solution;
    }
    return solution;
  }

  if (alternativeSolution.v !== null) {
    alternativeSolution.v.solutionIndex = 1;
    alternativeSolution.v.alternativeSolution = null;
    alternativeSolution.v.ambiguousMessage = '';
    return alternativeSolution.v;
  }
  if (failWhenInvalid) return fail(validationMessage.v, steps);
  return null;
}

// ByRef: ambiguous, areaAlternativeSolution (Seiten, Winkel und steps ByVal)
function tryPropagatedGeneralCoreRoute(a, b, c, alpha, beta, gamma, G, currentArea, currentPerimeter, currentSemiperimeter, currentInradius, currentCircumradius, ambiguous, areaAlternativeSolution, steps) {
  const traceUboundBeforeCandidate = activeTraceSteps.length - 1;
  const candidateA = ref(a);
  const candidateB = ref(b);
  const candidateC = ref(c);
  const candidateAlpha = ref(alpha);
  const candidateBeta = ref(beta);
  const candidateGamma = ref(gamma);
  const candidateAmbiguous = ref(ambiguous.v);
  const candidateAreaAlternativeSolution = ref(areaAlternativeSolution.v);
  const candidateSteps = ref(steps);
  const candidate = trySolveGeneralCoreRoute(candidateA, candidateB, candidateC, candidateAlpha, candidateBeta, candidateGamma, G, currentArea, currentPerimeter, currentSemiperimeter, currentInradius, currentCircumradius, candidateAmbiguous, candidateAreaAlternativeSolution, candidateSteps);
  if (candidate !== null) {
    ambiguous.v = candidateAmbiguous.v;
    areaAlternativeSolution.v = candidateAreaAlternativeSolution.v;
    return candidate;
  }

  trimActiveTraceSteps(traceUboundBeforeCandidate);
  return null;
}

// ByRef: alle 14 Werte (in S), steps, message
function applyCoreMeasureRelations(S, steps, message) {
  const { a, b, c, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput } = S;
  if (a.v > 0 && heightA.v > 0) {
    if (!setDerivedValue(areaInput, stableHalfProduct(a.v, heightA.v), 'Fläche F', 'Fläche F aus Seite a und Höhe zu a berechnet.', steps, message)) return false;
  }
  if (b.v > 0 && heightB.v > 0) {
    if (!setDerivedValue(areaInput, stableHalfProduct(b.v, heightB.v), 'Fläche F', 'Fläche F aus Seite b und Höhe zu b berechnet.', steps, message)) return false;
  }
  if (c.v > 0 && heightC.v > 0) {
    if (!setDerivedValue(areaInput, stableHalfProduct(c.v, heightC.v), 'Fläche F', 'Fläche F aus Seite c und Höhe zu c berechnet.', steps, message)) return false;
  }

  if (areaInput.v > 0 && heightA.v > 0) {
    if (!setDerivedSide(a, stableTwiceQuotient(areaInput.v, heightA.v), 'a', 'Seite a aus Fläche F und Höhe zu a berechnet.', steps, message)) return false;
  }
  if (areaInput.v > 0 && heightB.v > 0) {
    if (!setDerivedSide(b, stableTwiceQuotient(areaInput.v, heightB.v), 'b', 'Seite b aus Fläche F und Höhe zu b berechnet.', steps, message)) return false;
  }
  if (areaInput.v > 0 && heightC.v > 0) {
    if (!setDerivedSide(c, stableTwiceQuotient(areaInput.v, heightC.v), 'c', 'Seite c aus Fläche F und Höhe zu c berechnet.', steps, message)) return false;
  }

  if (areaInput.v > 0 && inradiusInput.v > 0) {
    if (!setDerivedValue(semiperimeterInput, areaInput.v / inradiusInput.v, 'Halbumfang s', 'Halbumfang s aus Fläche F und Inkreisradius r berechnet.', steps, message)) return false;
    if (!setDerivedValue(perimeterInput, 2 * semiperimeterInput.v, 'Umfang U', 'Umfang U aus Fläche F und Inkreisradius r berechnet.', steps, message)) return false;
  }
  if (inradiusInput.v > 0 && semiperimeterInput.v > 0) {
    if (!setDerivedValue(areaInput, inradiusInput.v * semiperimeterInput.v, 'Fläche F', 'Fläche F aus Inkreisradius r und Halbumfang s berechnet.', steps, message)) return false;
  }

  if (inradiusInput.v > 0 && circumradiusInput.v > 0) {
    const minimumCircumradius = 2 * inradiusInput.v;
    if (abs(circumradiusInput.v - minimumCircumradius) <= relativeTolerance(minimumCircumradius)) {
      const equilateralSide = sqrt(3) * circumradiusInput.v;
      if (!setDerivedSide(a, equilateralSide, 'a', 'Gleichseitiges Dreieck aus R = 2r erkannt; Seite a berechnet.', steps, message)) return false;
      if (!setDerivedSide(b, equilateralSide, 'b', 'Gleichseitiges Dreieck aus R = 2r erkannt; Seite b berechnet.', steps, message)) return false;
      if (!setDerivedSide(c, equilateralSide, 'c', 'Gleichseitiges Dreieck aus R = 2r erkannt; Seite c berechnet.', steps, message)) return false;
    }
  }

  return true;
}

function givenValues(a, b, c, alpha, beta, gamma, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput) {
  return {
    givenA: a, givenB: b, givenC: c, givenAlpha: alpha, givenBeta: beta, givenGamma: gamma,
    givenHeightA: heightA, givenHeightB: heightB, givenHeightC: heightC, givenArea: areaInput,
    givenPerimeter: perimeterInput, givenSemiperimeter: semiperimeterInput, givenInradius: inradiusInput,
    givenCircumradius: circumradiusInput,
  };
}

function stateRefs(a, b, c, alpha, beta, gamma, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput) {
  return {
    a: ref(a), b: ref(b), c: ref(c), alpha: ref(alpha), beta: ref(beta), gamma: ref(gamma),
    heightA: ref(heightA), heightB: ref(heightB), heightC: ref(heightC), areaInput: ref(areaInput),
    perimeterInput: ref(perimeterInput), semiperimeterInput: ref(semiperimeterInput), inradiusInput: ref(inradiusInput),
    circumradiusInput: ref(circumradiusInput),
  };
}

// Alle Parameter ByVal; die Funktion arbeitet auf eigenen Kopien.
function trySolveGeneralDirectRoute(a0, b0, c0, alpha0, beta0, gamma0, heightA0, heightB0, heightC0, areaInput0, perimeterInput0, semiperimeterInput0, inradiusInput0, circumradiusInput0) {
  const G = givenValues(a0, b0, c0, alpha0, beta0, gamma0, heightA0, heightB0, heightC0, areaInput0, perimeterInput0, semiperimeterInput0, inradiusInput0, circumradiusInput0);
  const S = stateRefs(a0, b0, c0, alpha0, beta0, gamma0, heightA0, heightB0, heightC0, areaInput0, perimeterInput0, semiperimeterInput0, inradiusInput0, circumradiusInput0);
  const { a, b, c, alpha, beta, gamma, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput } = S;
  const steps = ref('');
  const ambiguous = ref('');
  const areaAlternativeSolution = ref(null);
  const message = ref('');

  if (!validateInputRelations(a.v, b.v, c.v, areaInput.v, perimeterInput.v, semiperimeterInput.v, inradiusInput.v, circumradiusInput.v, false, message)) return null;

  for (let pass = 1; pass <= 8; pass++) {
    const traceUboundBeforeCore = activeTraceSteps.length - 1;
    const coreA = ref(a.v);
    const coreB = ref(b.v);
    const coreC = ref(c.v);
    const coreAlpha = ref(alpha.v);
    const coreBeta = ref(beta.v);
    const coreGamma = ref(gamma.v);
    const coreSteps = ref(steps.v);
    const coreAmbiguous = ref(ambiguous.v);
    const coreAreaAlternativeSolution = ref(areaAlternativeSolution.v);
    const directSolution = trySolveGeneralCoreRoute(coreA, coreB, coreC, coreAlpha, coreBeta, coreGamma, G, areaInput.v, perimeterInput.v, semiperimeterInput.v, inradiusInput.v, circumradiusInput.v, coreAmbiguous, coreAreaAlternativeSolution, coreSteps);
    if (directSolution !== null) return directSolution;
    trimActiveTraceSteps(traceUboundBeforeCore);

    const beforeState = stateSignature(S);
    if (!applyCoreMeasureRelations(S, steps, message)) return null;
    if (!applyPerimeterDerivedSide(a, b, c, perimeterInput.v, semiperimeterInput.v, steps, message)) return null;
    const directAfterCoreMeasures = tryPropagatedGeneralCoreRoute(a.v, b.v, c.v, alpha.v, beta.v, gamma.v, G, areaInput.v, perimeterInput.v, semiperimeterInput.v, inradiusInput.v, circumradiusInput.v, ambiguous, areaAlternativeSolution, steps.v);
    if (directAfterCoreMeasures !== null) return directAfterCoreMeasures;
    // HHH zuerst: Die drei Höhen liefern bereits eindeutig beschriftete Seiten. R-, Winkel- oder
    // Umfangsregeln dürfen sie nicht vertauschen.
    if (!applyThreeHeightSides(a, b, c, heightA.v, heightB.v, heightC.v, steps, message)) return null;
    if (!applyCircumradiusAngleRelations(a, b, c, alpha, beta, gamma, circumradiusInput.v, ambiguous, steps, message)) return null;
    if (!applyHeightAngleRelations(alpha, beta, gamma, a.v, b.v, c.v, heightA.v, heightB.v, heightC.v, ambiguous, steps, message)) return null;
    if (!completeAngles(alpha, beta, gamma, steps, message)) return null;
    if (!applyAreaPerimeterAngleRelations(a, b, c, alpha.v, beta.v, gamma.v, areaInput.v, perimeterInput.v, semiperimeterInput.v, ambiguous, steps, message)) return null;
    if (!applyInradiusPerimeterSideRelations(a, b, c, areaInput.v, inradiusInput.v, perimeterInput.v, semiperimeterInput.v, ambiguous, steps, message)) return null;
    if (!applyPerimeterOppositeAngleRelations(a, b, c, alpha.v, beta.v, gamma.v, perimeterInput.v, semiperimeterInput.v, ambiguous, steps, message)) return null;
    if (!applyAreaOppositeAngleRelations(a, b, c, alpha.v, beta.v, gamma.v, areaInput.v, ambiguous, steps, message)) return null;
    if (!applyPerimeterDerivedSide(a, b, c, perimeterInput.v, semiperimeterInput.v, steps, message)) return null;
    if (!applyAreaPerimeterSideRelations(a, b, c, areaInput.v, perimeterInput.v, semiperimeterInput.v, ambiguous, steps, message)) return null;
    if (!applyAreaCircumradiusSideRelations(a, b, c, areaInput.v, circumradiusInput.v, steps, message)) return null;
    if (!applyAreaWithTwoSides(a, b, c, alpha, beta, gamma, areaInput.v, steps, message, ambiguous, areaAlternativeSolution)) return null;
    if (!applyScaleFromAngles(a, b, c, alpha.v, beta.v, gamma.v, areaInput.v, perimeterInput.v, semiperimeterInput.v, inradiusInput.v, circumradiusInput.v, steps, message)) return null;

    if (!applyThreeHeightSides(a, b, c, heightA.v, heightB.v, heightC.v, steps, message)) return null;

    if (!applyHeightDerivedSides(a, b, c, alpha.v, beta.v, gamma.v, heightA.v, heightB.v, heightC.v, steps, message)) return null;
    if (!applyHeightAngleRelations(alpha, beta, gamma, a.v, b.v, c.v, heightA.v, heightB.v, heightC.v, ambiguous, steps, message)) return null;
    const afterState = stateSignature(S);
    if (afterState === beforeState) break;
  }

  const finalTraceUboundBeforeCore = activeTraceSteps.length - 1;
  const finalA = ref(a.v);
  const finalB = ref(b.v);
  const finalC = ref(c.v);
  const finalAlpha = ref(alpha.v);
  const finalBeta = ref(beta.v);
  const finalGamma = ref(gamma.v);
  const finalSteps = ref(steps.v);
  const finalAmbiguous = ref(ambiguous.v);
  const finalAreaAlternativeSolution = ref(areaAlternativeSolution.v);
  const finalSolution = trySolveGeneralCoreRoute(finalA, finalB, finalC, finalAlpha, finalBeta, finalGamma, G, areaInput.v, perimeterInput.v, semiperimeterInput.v, inradiusInput.v, circumradiusInput.v, finalAmbiguous, finalAreaAlternativeSolution, finalSteps);
  if (finalSolution !== null) return finalSolution;
  trimActiveTraceSteps(finalTraceUboundBeforeCore);
  return null;
}

function solveGeneralTriangle(a, b, c, alpha, beta, gamma, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput) {
  const kPi = piValue();
  if (a < 0 || b < 0 || c < 0 || alpha < 0 || beta < 0 || gamma < 0 || heightA < 0 || heightB < 0 || heightC < 0 || areaInput < 0 || perimeterInput < 0 || semiperimeterInput < 0 || inradiusInput < 0 || circumradiusInput < 0) {
    return fail('Fehler: Negative Seiten, Höhen, Winkel, Flächen oder Kreiswerte sind nicht gültig.');
  }
  if (alpha >= kPi || beta >= kPi || gamma >= kPi) {
    return fail('Fehler: Jeder Dreieckswinkel muss kleiner als 180 Grad sein.');
  }
  // Nur Web (Prüfrunde 3, R1): Zwei gegebene Winkel mit 180° oder mehr lassen für den dritten nichts übrig. Vorher fand
  // die Rechnung über Winkelsumme bzw. die numerische Suche ein Scheindreieck (γ ≈ 1e-14° bzw. 7e-5°, „eindeutig lösbar“).
  if ((alpha > 0 && beta > 0 && alpha + beta >= kPi - 1e-12) || (alpha > 0 && gamma > 0 && alpha + gamma >= kPi - 1e-12)
    || (beta > 0 && gamma > 0 && beta + gamma >= kPi - 1e-12)) {
    return fail('Fehler: Die angegebenen Winkel ergeben kein gültiges Dreieck.');
  }

  // Erst der Standardzweig (spitze Sinuswinkel, grössere Wurzel zuerst) auf geschlossenem Weg. Hatte er zwei Werte
  // zur Wahl oder ist er gescheitert, rechnen die anderen Zweige. Der numerische Fallback läuft erst danach und nur,
  // wenn kein geschlossener Weg gelingt.
  obtuseSineAngle = '';
  swapSumProductRoots = false;
  sineChoiceAngles = '';
  sumProductChoice = false;
  let closedSolution = solveGeneralTriangleClosedRoute(a, b, c, alpha, beta, gamma, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput);
  if (closedSolution !== null && !closedSolution.success) closedSolution = null;
  if (xTrim(sineChoiceAngles) !== '' || sumProductChoice) closedSolution = solveGeneralTriangleBranches(closedSolution, a, b, c, alpha, beta, gamma, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput);
  if (closedSolution !== null) return closedSolution;

  resetActiveTraceSteps();
  const exhaustiveSolution = solveGeneralTriangleExhaustive(a, b, c, alpha, beta, gamma, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput, true);
  if (exhaustiveSolution !== null && exhaustiveSolution.success) return exhaustiveSolution;
  // Eine verletzte Dreiecksungleichung der (gegebenen oder abgeleiteten) Seiten ist endgültig.
  // Die Numerik würde sonst z. B. bei a+b=c ein fast entartetes Dreieck als Lösung ausgeben.
  if (exhaustiveSolution !== null && textContains(exhaustiveSolution.message, 'Dreiecksungleichung')) return exhaustiveSolution;

  resetActiveTraceSteps();
  const numericSteps = ref('');
  const numericSolution = ref(null);
  const numericMessage = ref('');
  if (trySolveNumericFallback(a, b, c, alpha, beta, gamma, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput, false, numericSteps, numericSolution, numericMessage)) return numericSolution.v;
  if (xTrim(numericMessage.v) !== '') return fail(numericMessage.v);

  if (exhaustiveSolution !== null) return exhaustiveSolution;
  return fail('Fehler: Diese Kombination aus Angaben kann nicht eindeutig berechnet werden.');
}

// Weitere Zweige nach dem Standardlauf: 1–3 je Winkel mit zwei Sinuswerten der stumpfe (höchstens ein Winkel kann
// stumpf sein), 4 die vertauschten Summe/Produkt-Wurzeln, 5–7 beides zusammen. Ein Zweig läuft nur, wenn ein
// bisheriger Lauf an dieser Stelle zwei Werte zur Wahl hatte. Alle gültigen, voneinander verschiedenen Ergebnisse
// werden gesammelt; Lösung 2 ist bevorzugt ein formverschiedenes Dreieck (nicht nur mit vertauschten Seiten), weitere
// nennt ein Hinweis. Ohne zweite Lösung entfällt der Hinweis auf sie. standardSolution ist Nil, wenn der Standardlauf
// scheiterte; dann ist der erste gelungene Zweig die Lösung.
function solveGeneralTriangleBranches(standardSolution, a, b, c, alpha, beta, gamma, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput) {
  let primarySolution = standardSolution;
  let primaryBranchAngle = '';
  const validationMessage = ref('');
  const otherSolutions = [];
  const otherBranchAngles = [];

  for (let branchIndex = 1; branchIndex <= 7; branchIndex++) {
    // Hat die Lösung schon aus ihrer eigenen Route eine zweite (SSA, Fläche und zwei Seiten), bleibt dieses Paar.
    if (primarySolution !== null && primarySolution.alternativeSolution !== null && otherSolutions.length - 1 < 0) break;
    let branchAngle = '';
    if (branchIndex === 1 || branchIndex === 5) branchAngle = 'α';
    if (branchIndex === 2 || branchIndex === 6) branchAngle = 'β';
    if (branchIndex === 3 || branchIndex === 7) branchAngle = 'γ';
    const branchSwap = (branchIndex >= 4);
    let runBranch = true;
    if (xTrim(branchAngle) !== '' && !textContains(sineChoiceAngles, branchAngle)) runBranch = false;
    if (branchSwap && !sumProductChoice) runBranch = false;
    if (runBranch) {
      obtuseSineAngle = branchAngle;
      swapSumProductRoots = branchSwap;
      const branchSolution = solveGeneralTriangleClosedRoute(a, b, c, alpha, beta, gamma, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput);
      obtuseSineAngle = '';
      swapSumProductRoots = false;

      let branchIsValid = (branchSolution !== null);
      if (branchIsValid) branchIsValid = branchSolution.success;
      if (branchIsValid) branchIsValid = validateKnownValues(a, b, c, alpha, beta, gamma, branchSolution.a, branchSolution.b, branchSolution.c, branchSolution.alpha, branchSolution.beta, branchSolution.gamma, validationMessage);
      if (branchIsValid) branchIsValid = validateKnownHeights(heightA, heightB, heightC, branchSolution.a, branchSolution.b, branchSolution.c, validationMessage);
      if (branchIsValid) branchIsValid = validateKnownDerived(areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput, branchSolution.a, branchSolution.b, branchSolution.c, branchSolution.alpha, validationMessage);
      if (branchIsValid) {
        if (primarySolution === null) {
          primarySolution = branchSolution;
          primaryBranchAngle = branchAngle;
        } else {
          let isNewSolution = !numericSameTriangle(primarySolution.a, primarySolution.b, primarySolution.c, branchSolution.a, branchSolution.b, branchSolution.c);
          for (const otherSolution of otherSolutions) {
            if (numericSameTriangle(otherSolution.a, otherSolution.b, otherSolution.c, branchSolution.a, branchSolution.b, branchSolution.c)) isNewSolution = false;
          }
          if (isNewSolution) {
            otherSolutions.push(branchSolution);
            otherBranchAngles.push(branchAngle);
          }
        }
      }
    }
  }

  if (primarySolution !== null && otherSolutions.length - 1 >= 0) {
    // Lösung 2: das erste formverschiedene Ergebnis, sonst das erste (dann nur mit vertauschten Seiten)
    let secondIndex = -1;
    for (let otherIndex = 0; otherIndex < otherSolutions.length; otherIndex++) {
      if (secondIndex < 0 && !numericSameSideSet(primarySolution.a, primarySolution.b, primarySolution.c, otherSolutions[otherIndex].a, otherSolutions[otherIndex].b, otherSolutions[otherIndex].c)) secondIndex = otherIndex;
    }
    if (secondIndex < 0) secondIndex = 0;
    const secondSolution = otherSolutions[secondIndex];
    // Gleicher stumpfer Winkel wie Lösung 1: Die Lösungen unterscheiden sich nur in den vertauschten Seiten.
    if (textEquals(otherBranchAngles[secondIndex], primaryBranchAngle)) {
      primarySolution.ambiguousMessage = 'Zweite Lösung mit vertauschten Seiten vorhanden.';
      secondSolution.ambiguousMessage = 'Dies ist die zweite mögliche Lösung mit vertauschten Seiten.';
    } else {
      primarySolution.ambiguousMessage = 'Zweite Lösung mit dem Supplementwinkel vorhanden.';
      secondSolution.ambiguousMessage = 'Dies ist die zweite mögliche Lösung mit dem Supplementwinkel.';
    }
    // Mehr als zwei Lösungen: Angezeigt werden zwei, ein Hinweis nennt die weiteren.
    if (otherSolutions.length - 1 > 0) {
      let extraIndex = 0;
      if (secondIndex === 0) extraIndex = 1;
      const extraSolution = otherSolutions[extraIndex];
      const moreText = moreSolutionsHint(primarySolution.a, primarySolution.b, primarySolution.c, secondSolution.a, secondSolution.b, secondSolution.c, extraSolution.a, extraSolution.b, extraSolution.c);
      primarySolution.ambiguousMessage = primarySolution.ambiguousMessage + ' ' + moreText;
      secondSolution.ambiguousMessage = secondSolution.ambiguousMessage + ' ' + moreText;
    }
    secondSolution.solutionIndex = 2;
    primarySolution.alternativeSolution = secondSolution;
    secondSolution.alternativeSolution = primarySolution;
  }

  // Ohne zweite Lösung bleibt kein Hinweis auf sie stehen.
  if (primarySolution !== null && primarySolution.alternativeSolution === null) {
    if (textContains(primarySolution.ambiguousMessage, 'Zweite Lösung möglich, weil') || textContains(primarySolution.ambiguousMessage, 'Zweite Lösung durch Vertauschen von')) primarySolution.ambiguousMessage = '';
  }
  return primarySolution;
}

// Geschlossener Rechenweg ohne numerischen Fallback: die direkte Route, sonst die vollständige Propagation. Den Zweig
// wählen obtuseSineAngle und swapSumProductRoots.
function solveGeneralTriangleClosedRoute(a, b, c, alpha, beta, gamma, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput) {
  resetActiveTraceSteps();
  const directSolution = trySolveGeneralDirectRoute(a, b, c, alpha, beta, gamma, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput);
  if (directSolution !== null && directSolution.success) return directSolution;

  resetActiveTraceSteps();
  return solveGeneralTriangleExhaustive(a, b, c, alpha, beta, gamma, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput, false);
}

// allowNumeric: False im geschlossenen Rechenweg (SolveGeneralTriangleClosedRoute); der numerische Fallback läuft dann
// erst in SolveGeneralTriangle.
function solveGeneralTriangleExhaustive(a0, b0, c0, alpha0, beta0, gamma0, heightA0, heightB0, heightC0, areaInput0, perimeterInput0, semiperimeterInput0, inradiusInput0, circumradiusInput0, allowNumeric) {
  const kPi = piValue();
  const steps = ref('');
  const ambiguous = ref('');
  const G = givenValues(a0, b0, c0, alpha0, beta0, gamma0, heightA0, heightB0, heightC0, areaInput0, perimeterInput0, semiperimeterInput0, inradiusInput0, circumradiusInput0);
  const validationMessage = ref('');
  const heightOnlyInput = (a0 === 0 && b0 === 0 && c0 === 0 && alpha0 === 0 && beta0 === 0 && gamma0 === 0 && heightA0 > 0 && heightB0 > 0 && heightC0 > 0 && areaInput0 === 0 && perimeterInput0 === 0 && semiperimeterInput0 === 0 && inradiusInput0 === 0 && circumradiusInput0 === 0);
  const areaAlternativeSolution = ref(null);

  if (a0 < 0 || b0 < 0 || c0 < 0 || alpha0 < 0 || beta0 < 0 || gamma0 < 0 || heightA0 < 0 || heightB0 < 0 || heightC0 < 0 || areaInput0 < 0 || perimeterInput0 < 0 || semiperimeterInput0 < 0 || inradiusInput0 < 0 || circumradiusInput0 < 0) {
    return fail('Fehler: Negative Seiten, Höhen, Winkel, Flächen oder Kreiswerte sind nicht gültig.');
  }
  if (alpha0 >= kPi || beta0 >= kPi || gamma0 >= kPi) {
    return fail('Fehler: Jeder Dreieckswinkel muss kleiner als 180° sein.');
  }

  const S = stateRefs(a0, b0, c0, alpha0, beta0, gamma0, heightA0, heightB0, heightC0, areaInput0, perimeterInput0, semiperimeterInput0, inradiusInput0, circumradiusInput0);
  const { a, b, c, alpha, beta, gamma, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput } = S;

  const heightMessage = ref('');
  if (!runGeneralConstraintPropagation(S, ambiguous, areaAlternativeSolution, steps, heightMessage)) return fail(heightMessage.v, steps.v);

  const knownSides = (a.v > 0 ? 1 : 0) + (b.v > 0 ? 1 : 0) + (c.v > 0 ? 1 : 0);
  const knownAngles = (alpha.v > 0 ? 1 : 0) + (beta.v > 0 ? 1 : 0) + (gamma.v > 0 ? 1 : 0);
  if (G.givenAlpha > 0 && G.givenBeta > 0 && G.givenGamma > 0) {
    if (abs(G.givenAlpha + G.givenBeta + G.givenGamma - kPi) > angleTolerance(kPi)) return fail('Fehler: Die Winkelsumme muss 180° betragen.');
  }

  if (knownSides + knownAngles < 3 || knownSides < 1) {
    if (allowNumeric) {
      const earlyNumericSolution = ref(null);
      const earlyNumericMessage = ref('');
      if (trySolveNumericFallback(G.givenA, G.givenB, G.givenC, G.givenAlpha, G.givenBeta, G.givenGamma, G.givenHeightA, G.givenHeightB, G.givenHeightC, G.givenArea, G.givenPerimeter, G.givenSemiperimeter, G.givenInradius, G.givenCircumradius, false, steps, earlyNumericSolution, earlyNumericMessage)) return earlyNumericSolution.v;
      if (xTrim(earlyNumericMessage.v) !== '') return fail(earlyNumericMessage.v, steps.v);
    }

    // Die Meldung über r und R nur, wenn ausser r und R nichts gegeben ist (Web, Prüfrunde 05.12.2026). Mit einer dritten
    // Angabe sind genug Werte da; dann hat die Suche schlicht kein passendes Dreieck gefunden.
    const onlyCircleRadii = G.givenA === 0 && G.givenB === 0 && G.givenC === 0 && G.givenAlpha === 0 && G.givenBeta === 0 && G.givenGamma === 0 && G.givenHeightA === 0 && G.givenHeightB === 0 && G.givenHeightC === 0 && G.givenArea === 0 && G.givenPerimeter === 0 && G.givenSemiperimeter === 0;
    if (!onlyCircleRadii && numericConstraintCount(G.givenA, G.givenB, G.givenC, G.givenAlpha, G.givenBeta, G.givenGamma, G.givenHeightA, G.givenHeightB, G.givenHeightC, G.givenArea, G.givenPerimeter, G.givenSemiperimeter, G.givenInradius, G.givenCircumradius, false) >= 3) {
      return fail('Fehler: Zu diesen Angaben wurde kein passendes Dreieck gefunden. Prüfe die Werte; bei sehr flachen Dreiecken hilft eine Seite oder ein Winkel als zusätzliche Angabe.', steps.v);
    }
    if (onlyCircleRadii && inradiusInput.v > 0 && circumradiusInput.v > 0 && circumradiusInput.v > 2 * inradiusInput.v + relativeTolerance(2 * inradiusInput.v)) {
      return fail('Fehler: r und R bestimmen ein Dreieck nicht eindeutig. Nur im Sonderfall R = 2r ist das Dreieck gleichseitig; bei R > 2r gibt es mehrere mögliche Dreiecke. Ergänze z. B. eine Seite, zwei Winkel, Fläche oder Umfang.', steps.v);
    }
    if (areaInput.v > 0 || perimeterInput.v > 0 || semiperimeterInput.v > 0 || inradiusInput.v > 0 || circumradiusInput.v > 0) {
      return fail('Fehler: Mass- und Kreiswerte legen die Grösse fest, aber ohne genug Seiten- oder Winkelinformation nicht eindeutig die Form. Ergänze mindestens eine Seite mit passenden Winkeln, zwei Winkel oder weitere Seitenangaben.', steps.v);
    }
    return fail('Fehler: Für die Berechnung eines Dreiecks müssen mindestens drei verwertbare Angaben vorhanden sein. Höhen brauchen dafür eine passende Winkelangabe oder alle drei Höhen.');
  }

  if (knownSides === 3) {
    if (!isTriangleInequalityValid(a.v, b.v, c.v)) {
      return fail('Fehler: Die Seitenlängen verletzen die Dreiecksungleichung.');
    }
    computeAnglesFromSides(alpha, beta, gamma, a.v, b.v, c.v, steps, true);
    if (!validateKnownValues(G.givenA, G.givenB, G.givenC, G.givenAlpha, G.givenBeta, G.givenGamma, a.v, b.v, c.v, alpha.v, beta.v, gamma.v, validationMessage)) return fail(validationMessage.v, steps.v);
    if (!validateKnownHeights(G.givenHeightA, G.givenHeightB, G.givenHeightC, a.v, b.v, c.v, validationMessage)) return fail(validationMessage.v, steps.v);
    if (!validateKnownDerived(G.givenArea, G.givenPerimeter, G.givenSemiperimeter, G.givenInradius, G.givenCircumradius, a.v, b.v, c.v, alpha.v, validationMessage)) return fail(validationMessage.v, steps.v);
    let sideCaseName = 'SSS';
    if (G.givenA === 0 || G.givenB === 0 || G.givenC === 0) sideCaseName = 'Propagation';
    if (heightOnlyInput) sideCaseName = 'HHH';
    return success(a.v, b.v, c.v, alpha.v, beta.v, gamma.v, sideCaseName, steps.v, ambiguous.v);
  }

  if (knownAngles === 3) {
    const angleSum = alpha.v + beta.v + gamma.v;
    if (abs(angleSum - kPi) > angleTolerance(kPi)) {
      return fail('Fehler: Die Winkelsumme muss 180° betragen.');
    }
  }

  if (knownAngles >= 2) {
    if (alpha.v === 0) {
      alpha.v = kPi - beta.v - gamma.v;
      addStep(steps, 'α über Winkelsumme berechnet.', '\\alpha=180^{\\circ}-' + supplementAngleTex('\\beta') + '-' + supplementAngleTex('\\gamma'), '\\alpha=' + traceAngleTex(kPi) + '-' + traceAngleTex(beta.v) + '-' + traceAngleTex(gamma.v) + '=' + traceAngleTex(alpha.v));
    }
    if (beta.v === 0) {
      beta.v = kPi - alpha.v - gamma.v;
      addStep(steps, 'β über Winkelsumme berechnet.', '\\beta=180^{\\circ}-' + supplementAngleTex('\\alpha') + '-' + supplementAngleTex('\\gamma'), '\\beta=' + traceAngleTex(kPi) + '-' + traceAngleTex(alpha.v) + '-' + traceAngleTex(gamma.v) + '=' + traceAngleTex(beta.v));
    }
    if (gamma.v === 0) {
      gamma.v = kPi - alpha.v - beta.v;
      addStep(steps, 'γ über Winkelsumme berechnet.', '\\gamma=180^{\\circ}-' + supplementAngleTex('\\alpha') + '-' + supplementAngleTex('\\beta'), '\\gamma=' + traceAngleTex(kPi) + '-' + traceAngleTex(alpha.v) + '-' + traceAngleTex(beta.v) + '=' + traceAngleTex(gamma.v));
    }

    if (alpha.v <= 0 || beta.v <= 0 || gamma.v <= 0) {
      return fail('Fehler: Die angegebenen Winkel ergeben kein gültiges Dreieck.');
    }

    let scale = 0;
    let knownSideName = '';
    let knownSideValue = 0;
    let knownAngleFormula = '';
    let knownAngleValue = 0;
    let knownSideIsGiven = false;
    if (a.v > 0 && sin(alpha.v) !== 0) {
      scale = a.v / sin(alpha.v);
      knownSideName = 'a';
      knownSideValue = a.v;
      knownAngleFormula = '\\alpha';
      knownAngleValue = alpha.v;
      knownSideIsGiven = (G.givenA > 0);
    } else if (b.v > 0 && sin(beta.v) !== 0) {
      scale = b.v / sin(beta.v);
      knownSideName = 'b';
      knownSideValue = b.v;
      knownAngleFormula = '\\beta';
      knownAngleValue = beta.v;
      knownSideIsGiven = (G.givenB > 0);
    } else if (c.v > 0 && sin(gamma.v) !== 0) {
      scale = c.v / sin(gamma.v);
      knownSideName = 'c';
      knownSideValue = c.v;
      knownAngleFormula = '\\gamma';
      knownAngleValue = gamma.v;
      knownSideIsGiven = (G.givenC > 0);
    }
    const givenAngleCount = (G.givenAlpha > 0 ? 1 : 0) + (G.givenBeta > 0 ? 1 : 0) + (G.givenGamma > 0 ? 1 : 0);
    let angleCaseName = 'ASA/AAS';
    if (givenAngleCount < 2 || !knownSideIsGiven) angleCaseName = 'Propagation';

    if (scale <= 0) {
      return fail('Fehler: Bei zwei Winkeln muss mindestens eine passende Seite bekannt sein.');
    }

    const needsA = (a.v === 0);
    const needsB = (b.v === 0);
    const needsC = (c.v === 0);
    if (needsA) a.v = scale * sin(alpha.v);
    if (needsB) b.v = scale * sin(beta.v);
    if (needsC) c.v = scale * sin(gamma.v);
    if (needsA) addSsaSideStep(steps, 'a', a.v, knownSideName, knownSideValue, '\\alpha', alpha.v, knownAngleFormula, knownAngleValue);
    if (needsB) addSsaSideStep(steps, 'b', b.v, knownSideName, knownSideValue, '\\beta', beta.v, knownAngleFormula, knownAngleValue);
    if (needsC) addSsaSideStep(steps, 'c', c.v, knownSideName, knownSideValue, '\\gamma', gamma.v, knownAngleFormula, knownAngleValue);
    if (!validateKnownValues(G.givenA, G.givenB, G.givenC, G.givenAlpha, G.givenBeta, G.givenGamma, a.v, b.v, c.v, alpha.v, beta.v, gamma.v, validationMessage)) return fail(validationMessage.v, steps.v);
    if (!validateKnownHeights(G.givenHeightA, G.givenHeightB, G.givenHeightC, a.v, b.v, c.v, validationMessage)) return fail(validationMessage.v, steps.v);
    if (!validateKnownDerived(G.givenArea, G.givenPerimeter, G.givenSemiperimeter, G.givenInradius, G.givenCircumradius, a.v, b.v, c.v, alpha.v, validationMessage)) return fail(validationMessage.v, steps.v);
    return success(a.v, b.v, c.v, alpha.v, beta.v, gamma.v, angleCaseName, steps.v, ambiguous.v);
  }

  if (a.v > 0 && b.v > 0 && gamma.v > 0) {
    c.v = sideFromIncludedAngle(a.v, b.v, gamma.v);
    addStep(steps, 'Seite c mit Kosinussatz aus a, b und γ berechnet.');
    computeAnglesFromSides(alpha, beta, gamma, a.v, b.v, c.v, steps, true);
    if (!validateKnownValues(G.givenA, G.givenB, G.givenC, G.givenAlpha, G.givenBeta, G.givenGamma, a.v, b.v, c.v, alpha.v, beta.v, gamma.v, validationMessage)) return fail(validationMessage.v, steps.v);
    if (!validateKnownHeights(G.givenHeightA, G.givenHeightB, G.givenHeightC, a.v, b.v, c.v, validationMessage)) return fail(validationMessage.v, steps.v);
    if (!validateKnownDerived(G.givenArea, G.givenPerimeter, G.givenSemiperimeter, G.givenInradius, G.givenCircumradius, a.v, b.v, c.v, alpha.v, validationMessage)) return fail(validationMessage.v, steps.v);
    let sasCaseName1 = 'SAS';
    if (G.givenA === 0 || G.givenB === 0 || G.givenGamma === 0) sasCaseName1 = 'Propagation';
    const sasSolution1 = success(a.v, b.v, c.v, alpha.v, beta.v, gamma.v, sasCaseName1, steps.v, ambiguous.v);
    attachValidatedAlternative(sasSolution1, areaAlternativeSolution.v, G.givenA, G.givenB, G.givenC, G.givenAlpha, G.givenBeta, G.givenGamma, G.givenHeightA, G.givenHeightB, G.givenHeightC, G.givenArea, G.givenPerimeter, G.givenSemiperimeter, G.givenInradius, G.givenCircumradius, validationMessage);
    return sasSolution1;
  }

  if (a.v > 0 && c.v > 0 && beta.v > 0) {
    b.v = sideFromIncludedAngle(a.v, c.v, beta.v);
    addStep(steps, 'Seite b mit Kosinussatz aus a, c und β berechnet.');
    computeAnglesFromSides(alpha, beta, gamma, a.v, b.v, c.v, steps, true);
    if (!validateKnownValues(G.givenA, G.givenB, G.givenC, G.givenAlpha, G.givenBeta, G.givenGamma, a.v, b.v, c.v, alpha.v, beta.v, gamma.v, validationMessage)) return fail(validationMessage.v, steps.v);
    if (!validateKnownHeights(G.givenHeightA, G.givenHeightB, G.givenHeightC, a.v, b.v, c.v, validationMessage)) return fail(validationMessage.v, steps.v);
    if (!validateKnownDerived(G.givenArea, G.givenPerimeter, G.givenSemiperimeter, G.givenInradius, G.givenCircumradius, a.v, b.v, c.v, alpha.v, validationMessage)) return fail(validationMessage.v, steps.v);
    let sasCaseName2 = 'SAS';
    if (G.givenA === 0 || G.givenC === 0 || G.givenBeta === 0) sasCaseName2 = 'Propagation';
    const sasSolution2 = success(a.v, b.v, c.v, alpha.v, beta.v, gamma.v, sasCaseName2, steps.v, ambiguous.v);
    attachValidatedAlternative(sasSolution2, areaAlternativeSolution.v, G.givenA, G.givenB, G.givenC, G.givenAlpha, G.givenBeta, G.givenGamma, G.givenHeightA, G.givenHeightB, G.givenHeightC, G.givenArea, G.givenPerimeter, G.givenSemiperimeter, G.givenInradius, G.givenCircumradius, validationMessage);
    return sasSolution2;
  }

  if (b.v > 0 && c.v > 0 && alpha.v > 0) {
    a.v = sideFromIncludedAngle(b.v, c.v, alpha.v);
    addStep(steps, 'Seite a mit Kosinussatz aus b, c und α berechnet.');
    computeAnglesFromSides(alpha, beta, gamma, a.v, b.v, c.v, steps, true);
    if (!validateKnownValues(G.givenA, G.givenB, G.givenC, G.givenAlpha, G.givenBeta, G.givenGamma, a.v, b.v, c.v, alpha.v, beta.v, gamma.v, validationMessage)) return fail(validationMessage.v, steps.v);
    if (!validateKnownHeights(G.givenHeightA, G.givenHeightB, G.givenHeightC, a.v, b.v, c.v, validationMessage)) return fail(validationMessage.v, steps.v);
    if (!validateKnownDerived(G.givenArea, G.givenPerimeter, G.givenSemiperimeter, G.givenInradius, G.givenCircumradius, a.v, b.v, c.v, alpha.v, validationMessage)) return fail(validationMessage.v, steps.v);
    let sasCaseName3 = 'SAS';
    if (G.givenB === 0 || G.givenC === 0 || G.givenAlpha === 0) sasCaseName3 = 'Propagation';
    const sasSolution3 = success(a.v, b.v, c.v, alpha.v, beta.v, gamma.v, sasCaseName3, steps.v, ambiguous.v);
    attachValidatedAlternative(sasSolution3, areaAlternativeSolution.v, G.givenA, G.givenB, G.givenC, G.givenAlpha, G.givenBeta, G.givenGamma, G.givenHeightA, G.givenHeightB, G.givenHeightC, G.givenArea, G.givenPerimeter, G.givenSemiperimeter, G.givenInradius, G.givenCircumradius, validationMessage);
    return sasSolution3;
  }

  const alternativeSolution = ref(null);
  if (trySolveSsa(a, b, c, alpha, beta, gamma, ambiguous, steps, alternativeSolution)) {
    return finishSsaSolutions(G, a.v, b.v, c.v, alpha.v, beta.v, gamma.v, ambiguous, steps.v, alternativeSolution, validationMessage, true);
  }

  if (allowNumeric) {
    const numericSolution = ref(null);
    const numericMessage = ref('');
    if (trySolveNumericFallback(G.givenA, G.givenB, G.givenC, G.givenAlpha, G.givenBeta, G.givenGamma, G.givenHeightA, G.givenHeightB, G.givenHeightC, G.givenArea, G.givenPerimeter, G.givenSemiperimeter, G.givenInradius, G.givenCircumradius, false, steps, numericSolution, numericMessage)) return numericSolution.v;
    if (xTrim(numericMessage.v) !== '') return fail(numericMessage.v, steps.v);
  }

  return fail('Fehler: Diese Kombination aus Angaben kann nicht eindeutig berechnet werden.', steps.v);
}

// ---------------------------------------------------------------------------------------------
// Rechtwinklige Dreiecke (γ = 90°)
// ---------------------------------------------------------------------------------------------

// ByRef: a, b, steps, message
function orientRightLegsFromKnownAngle(a, b, c, alpha, beta, givenA, givenB, steps, message) {
  if (c <= 0) return true;
  if (alpha <= 0 && beta <= 0) return true;

  let expectedA;
  let expectedB;
  const usesAlpha = (alpha > 0);
  if (usesAlpha) {
    expectedA = c * sin(alpha);
    expectedB = c * cos(alpha);
  } else {
    expectedA = c * cos(beta);
    expectedB = c * sin(beta);
  }

  let correctedLabels = false;
  if (givenA === 0 && givenB === 0 && a.v > 0 && b.v > 0) {
    const matchesExpected = abs(a.v - expectedA) <= relativeTolerance(max(a.v, expectedA)) && abs(b.v - expectedB) <= relativeTolerance(max(b.v, expectedB));
    const matchesSwapped = abs(a.v - expectedB) <= relativeTolerance(max(a.v, expectedB)) && abs(b.v - expectedA) <= relativeTolerance(max(b.v, expectedA));
    if (!matchesExpected && matchesSwapped) {
      const previousA = a.v;
      a.v = b.v;
      b.v = previousA;
      correctedLabels = true;
    }
  }

  const needsA = (a.v === 0);
  const needsB = (b.v === 0);
  let legAngleName = 'β';
  if (usesAlpha) legAngleName = 'α';
  if (!setDerivedSide(a, expectedA, 'a', 'Kathete a aus Hypotenuse c und ' + legAngleName + ' berechnet.', steps, message, false)) return false;
  if (!setDerivedSide(b, expectedB, 'b', 'Kathete b aus Hypotenuse c und ' + legAngleName + ' berechnet.', steps, message, false)) return false;

  // Eine eingegebene oder schon bestimmte Kathete bekommt keinen Schritt (ausser die Bezeichnung wurde getauscht).
  if (usesAlpha) {
    if (correctedLabels || needsA) addStep(steps, 'Kathete a aus Hypotenuse c und α berechnet.', 'a=c\\sin(\\alpha)', 'a=' + traceSideTex(c) + '\\cdot\\sin(' + traceAngleTex(alpha) + ')=' + traceSideTex(a.v));
    if (correctedLabels || needsB) addStep(steps, 'Kathete b aus Hypotenuse c und α berechnet.', 'b=c\\cos(\\alpha)', 'b=' + traceSideTex(c) + '\\cdot\\cos(' + traceAngleTex(alpha) + ')=' + traceSideTex(b.v));
  } else {
    if (correctedLabels || needsA) addStep(steps, 'Kathete a aus Hypotenuse c und β berechnet.', 'a=c\\cos(\\beta)', 'a=' + traceSideTex(c) + '\\cdot\\cos(' + traceAngleTex(beta) + ')=' + traceSideTex(a.v));
    if (correctedLabels || needsB) addStep(steps, 'Kathete b aus Hypotenuse c und β berechnet.', 'b=c\\sin(\\beta)', 'b=' + traceSideTex(c) + '\\cdot\\sin(' + traceAngleTex(beta) + ')=' + traceSideTex(b.v));
  }

  return true;
}

// ByRef: a, b, steps, message
function setRightLegsFromSumProduct(a, b, sumAB, productAB, alpha, beta, stepText, steps, message, sumProductSymbolic, sumProductSubstituted) {
  if (!valueIsFinite(sumAB) || !valueIsFinite(productAB) || sumAB <= 0 || productAB <= 0) {
    message.v = 'Fehler: Die Angaben ergeben keine gültigen Katheten.';
    return false;
  }

  let normalizedProduct = (productAB / sumAB) / sumAB;
  if (!valueIsFinite(normalizedProduct) || normalizedProduct > 0.25 + relativeTolerance(0.25)) {
    if (valueIsFinite(normalizedProduct)) addSumProductCheckStep(steps, 'Summe S und Produkt P der Katheten a und b geprüft.', sumAB, productAB, 4, 'P', sumProductSymbolic, sumProductSubstituted);
    message.v = 'Fehler: Die Angaben ergeben keine reellen Katheten.';
    return false;
  }
  if (normalizedProduct > 0.25) normalizedProduct = 0.25;

  const root = sumAB * sqrt(1 - 4 * normalizedProduct);
  let derivedA = sumAB / 2 + root / 2;
  let derivedB = productAB / derivedA;
  let aUsesPlusRoot = true;
  let aShouldBeSmaller = false;
  if (alpha > 0) {
    aShouldBeSmaller = (alpha < piValue() / 4);
  } else if (beta > 0) {
    aShouldBeSmaller = (beta > piValue() / 4);
  }
  if (aShouldBeSmaller) {
    const largerRoot = derivedA;
    derivedA = derivedB;
    derivedB = largerRoot;
    aUsesPlusRoot = false;
  }
  if (!valueIsFinite(root) || !valueIsFinite(derivedA) || !valueIsFinite(derivedB) || derivedA <= 0 || derivedB <= 0) {
    message.v = 'Fehler: Die Angaben ergeben keine positiven Katheten.';
    return false;
  }

  const needsA = (a.v === 0);
  const needsB = (b.v === 0);
  if (!setDerivedSide(a, derivedA, 'a', stepText, steps, message, false)) return false;
  if (!setDerivedSide(b, derivedB, 'b', stepText, steps, message, false)) return false;
  if (needsA) addSumProductSideStep(steps, 'a', a.v, sumAB, productAB, aUsesPlusRoot, stepText, sumProductSymbolic, sumProductSubstituted);
  if (needsB) addSumProductSideStep(steps, 'b', b.v, sumAB, productAB, !aUsesPlusRoot, stepText, sumProductSymbolic, sumProductSubstituted);
  return true;
}

// ByRef: a, b, steps, message. sumSymbolic/-Substituted: Herleitung von S.
function setRightLegsFromSumArea(a, b, sumAB, areaValue, alpha, beta, stepText, steps, message, sumSymbolic, sumSubstituted) {
  if (!valueIsFinite(sumAB) || !valueIsFinite(areaValue) || sumAB <= 0 || areaValue <= 0) {
    message.v = 'Fehler: Die Angaben ergeben keine gültigen Katheten.';
    return false;
  }

  // P=ab=2F kann grösser als Double.Max sein, obwohl a und b einzeln darstellbar bleiben.
  // Deshalb werden nur P/S und P/S^2 gebildet.
  const productOverSum = stableTwiceQuotient(areaValue, sumAB);
  if (productOverSum <= 0) {
    message.v = 'Fehler: Die Angaben ergeben keine darstellbaren Katheten.';
    return false;
  }
  let normalizedProduct = productOverSum / sumAB;
  if (!valueIsFinite(normalizedProduct) || normalizedProduct > 0.25 + relativeTolerance(0.25)) {
    if (valueIsFinite(normalizedProduct)) {
      let checkSubstituted = '';
      if (xTrim(sumSubstituted) !== '') checkSubstituted = sumSubstituted + ',\\quad F=' + traceSideTex(areaValue);
      addSumProductCheckStep(steps, 'Summe S und Produkt P der Katheten a und b geprüft.', sumAB, areaValue, 8, 'F', sumSymbolic, checkSubstituted);
    }
    message.v = 'Fehler: Die Angaben ergeben keine reellen Katheten.';
    return false;
  }
  if (normalizedProduct > 0.25) normalizedProduct = 0.25;

  const root = sumAB * sqrt(1 - 4 * normalizedProduct);
  let derivedA = sumAB / 2 + root / 2;
  let derivedB = stableTwiceQuotient(areaValue, derivedA);
  let aUsesPlusRoot = true;
  let aShouldBeSmaller = false;
  if (alpha > 0) {
    aShouldBeSmaller = (alpha < piValue() / 4);
  } else if (beta > 0) {
    aShouldBeSmaller = (beta > piValue() / 4);
  }
  if (aShouldBeSmaller) {
    const largerRoot = derivedA;
    derivedA = derivedB;
    derivedB = largerRoot;
    aUsesPlusRoot = false;
  }
  if (!valueIsFinite(root) || !valueIsFinite(derivedA) || !valueIsFinite(derivedB) || derivedA <= 0 || derivedB <= 0) {
    message.v = 'Fehler: Die Angaben ergeben keine positiven Katheten.';
    return false;
  }

  const needsA = (a.v === 0);
  const needsB = (b.v === 0);
  if (!setDerivedSide(a, derivedA, 'a', stepText, steps, message, false)) return false;
  if (!setDerivedSide(b, derivedB, 'b', stepText, steps, message, false)) return false;
  if (needsA) addSumAreaSideStep(steps, 'a', a.v, sumAB, areaValue, aUsesPlusRoot, stepText, sumSymbolic, sumSubstituted);
  if (needsB) addSumAreaSideStep(steps, 'b', b.v, sumAB, areaValue, !aUsesPlusRoot, stepText, sumSymbolic, sumSubstituted);
  return true;
}

function solveRightTriangle(a0, b0, c0, alpha0, beta0, gamma0, heightA0, heightB0, heightC0, areaInput0, perimeterInput0, semiperimeterInput0, inradiusInput0, circumradiusInput0) {
  const kPi = piValue();
  const steps = ref('');
  const givenA = a0;
  const givenB = b0;
  const givenC = c0;
  const givenAlpha = alpha0;
  const givenBeta = beta0;
  const givenGamma = gamma0;
  const givenHeightA = heightA0;
  const givenHeightB = heightB0;
  const givenHeightC = heightC0;
  const givenArea = areaInput0;
  const givenPerimeter = perimeterInput0;
  const givenSemiperimeter = semiperimeterInput0;
  const givenInradius = inradiusInput0;
  const givenCircumradius = circumradiusInput0;
  const validationMessage = ref('');
  const S = stateRefs(a0, b0, c0, alpha0, beta0, gamma0, heightA0, heightB0, heightC0, areaInput0, perimeterInput0, semiperimeterInput0, inradiusInput0, circumradiusInput0);
  const { a, b, c, alpha, beta, gamma, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput } = S;
  if (a.v < 0 || b.v < 0 || c.v < 0 || alpha.v < 0 || beta.v < 0 || gamma.v < 0 || heightA.v < 0 || heightB.v < 0 || heightC.v < 0 || areaInput.v < 0 || perimeterInput.v < 0 || semiperimeterInput.v < 0 || inradiusInput.v < 0 || circumradiusInput.v < 0) {
    return fail('Fehler: Negative Seiten, Höhen, Winkel, Flächen oder Kreiswerte sind nicht gültig.');
  }
  if (givenGamma > 0 && abs(givenGamma - kPi / 2) > angleTolerance(kPi / 2)) {
    return fail('Fehler: Gamma muss im rechtwinkligen Modus 90° betragen.');
  }
  gamma.v = kPi / 2;
  if (alpha.v >= kPi / 2 || beta.v >= kPi / 2) {
    return fail('Fehler: Alpha und Beta müssen in einem rechtwinkligen Dreieck kleiner als 90° sein.');
  }

  if (alpha.v > 0 && beta.v > 0) {
    if (abs((alpha.v + beta.v) - (kPi / 2)) > angleTolerance(kPi / 2)) {
      return fail('Fehler: In einem rechtwinkligen Dreieck müssen Alpha und Beta zusammen 90° ergeben.');
    }
  } else if (alpha.v > 0) {
    beta.v = kPi / 2 - alpha.v;
    addStep(steps, 'β als Ergänzung von α zu 90° berechnet.');
  } else if (beta.v > 0) {
    alpha.v = kPi / 2 - beta.v;
    addStep(steps, 'α als Ergänzung von β zu 90° berechnet.');
  }

  if (alpha.v < 0 || beta.v < 0) {
    return fail('Fehler: Der angegebene Winkel ist zu gross für ein rechtwinkliges Dreieck.');
  }
  // Ohne Länge (nur Winkel) gibt es keinen Massstab: sonst lieferte die Numerik bei passenden Winkeln ein
  // Dreieck beliebiger Grösse. Erst nach den Winkelprüfungen, damit deren Meldungen sichtbar bleiben.
  if (a.v === 0 && b.v === 0 && c.v === 0 && heightA.v === 0 && heightB.v === 0 && heightC.v === 0 && areaInput.v === 0 && perimeterInput.v === 0 && semiperimeterInput.v === 0 && inradiusInput.v === 0 && circumradiusInput.v === 0) {
    return fail('Fehler: Für ein rechtwinkliges Dreieck werden mindestens zwei verwertbare Angaben benötigt, darunter eine Seite.', steps.v);
  }

  const heightMessage = ref('');
  if (!validateInputRelations(a.v, b.v, c.v, areaInput.v, perimeterInput.v, semiperimeterInput.v, inradiusInput.v, circumradiusInput.v, true, validationMessage)) return fail(validationMessage.v);
  if (!applyDirectMeasureRelations(a, b, c, alpha, beta, gamma, heightA, heightB, heightC, areaInput, perimeterInput, semiperimeterInput, inradiusInput, circumradiusInput, steps, validationMessage)) return fail(validationMessage.v, steps.v);
  if (!validateInputRelations(a.v, b.v, c.v, areaInput.v, perimeterInput.v, semiperimeterInput.v, inradiusInput.v, circumradiusInput.v, true, validationMessage)) return fail(validationMessage.v, steps.v);

  // Die Höhe zu a ist im rechtwinkligen Dreieck die Kathete b (h_a = b·sin γ = b), die Höhe zu b die Kathete a. So
  // sind die Katheten beschriftet, bevor Summe/Produkt-Routen sie nur über einen Winkel zuordnen.
  if (heightA.v > 0) {
    const needsBFromHeight = (b.v === 0);
    if (!setDerivedSide(b, heightA.v, 'b', 'Kathete b = h_a (Höhe zu a ist im rechtwinkligen Dreieck die Kathete b).', steps, validationMessage, false)) return fail(validationMessage.v, steps.v);
    if (needsBFromHeight) addStep(steps, 'Kathete b = h_a (Höhe zu a ist im rechtwinkligen Dreieck die Kathete b).', 'b=h_a', 'b=' + traceSideTex(b.v));
  }
  if (heightB.v > 0) {
    const needsAFromHeight = (a.v === 0);
    if (!setDerivedSide(a, heightB.v, 'a', 'Kathete a = h_b (Höhe zu b ist im rechtwinkligen Dreieck die Kathete a).', steps, validationMessage, false)) return fail(validationMessage.v, steps.v);
    if (needsAFromHeight) addStep(steps, 'Kathete a = h_b (Höhe zu b ist im rechtwinkligen Dreieck die Kathete a).', 'a=h_b', 'a=' + traceSideTex(a.v));
  }

  let rightPerimeter = perimeterInput.v;
  if (rightPerimeter === 0 && semiperimeterInput.v > 0) rightPerimeter = 2 * semiperimeterInput.v;

  if (circumradiusInput.v > 0) {
    if (!setDerivedSide(c, 2 * circumradiusInput.v, 'c', 'Hypotenuse c aus Umkreisradius R berechnet.', steps, heightMessage)) return fail(heightMessage.v, steps.v);
  }

  // Mit bekannter Hypotenuse legt ein bekannter spitzer Winkel die Bezeichnung der Katheten
  // bereits fest; symmetrische Folgerouten laufen so nicht mit vertauschten Wurzeln an.
  if (!orientRightLegsFromKnownAngle(a, b, c.v, alpha.v, beta.v, givenA, givenB, steps, heightMessage)) return fail(heightMessage.v, steps.v);

  if (inradiusInput.v > 0) {
    if (a.v > 0 && b.v === 0 && c.v === 0) {
      if (a.v <= 2 * inradiusInput.v) return fail('Fehler: Inkreisradius r ist für Kathete a zu gross.', steps.v);
      if (!setDerivedSide(b, 2 * inradiusInput.v * (a.v - inradiusInput.v) / (a.v - 2 * inradiusInput.v), 'b', 'Kathete b aus Inkreisradius r und Kathete a berechnet.', steps, heightMessage)) return fail(heightMessage.v, steps.v);
    } else if (b.v > 0 && a.v === 0 && c.v === 0) {
      if (b.v <= 2 * inradiusInput.v) return fail('Fehler: Inkreisradius r ist für Kathete b zu gross.', steps.v);
      if (!setDerivedSide(a, 2 * inradiusInput.v * (b.v - inradiusInput.v) / (b.v - 2 * inradiusInput.v), 'a', 'Kathete a aus Inkreisradius r und Kathete b berechnet.', steps, heightMessage)) return fail(heightMessage.v, steps.v);
    }
  }

  if (areaInput.v > 0 && rightPerimeter > 0 && a.v === 0 && b.v === 0 && c.v === 0) {
    const semiperimeterFromArea = rightPerimeter / 2;
    const inradiusFromArea = areaInput.v / semiperimeterFromArea;
    c.v = semiperimeterFromArea - inradiusFromArea;
    if (c.v <= 0) return fail('Fehler: Fläche F und Umfang U ergeben keine gültige Hypotenuse.', steps.v);
    addStep(steps, 'Hypotenuse c aus Fläche F und Umfang U berechnet.', 'c=s-r=\\frac{U}{2}-\\frac{2F}{U}', 'c=\\frac{' + traceSideTex(rightPerimeter) + '}{2}-\\frac{2\\cdot ' + traceSideTex(areaInput.v) + '}{' + traceSideTex(rightPerimeter) + '}=' + traceSideTex(c.v));
    const legSumSubstituted = 'S=' + traceSideTex(rightPerimeter) + '-' + traceSideTex(c.v) + '=' + traceSideTex(rightPerimeter - c.v) + ',\\quad P=2\\cdot ' + traceSideTex(areaInput.v) + '=' + traceSideTex(2 * areaInput.v);
    if (!setRightLegsFromSumProduct(a, b, rightPerimeter - c.v, 2 * areaInput.v, alpha.v, beta.v, 'Katheten a und b aus Fläche F und Umfang U berechnet.', steps, heightMessage, 'S=U-c,\\quad P=2F', legSumSubstituted)) return fail(heightMessage.v, steps.v);
  }

  if (a.v === 0 && b.v === 0 && c.v === 0 && alpha.v > 0) {
    const sinAlpha = sin(alpha.v);
    const cosAlpha = cos(alpha.v);
    if (areaInput.v > 0) {
      c.v = stableSqrtTwiceQuotient(areaInput.v, sinAlpha * cosAlpha);
      if (c.v <= 0) return fail('Fehler: Fläche F und Alpha ergeben keine darstellbare Hypotenuse.', steps.v);
      a.v = c.v * sinAlpha;
      b.v = c.v * cosAlpha;
      addStep(steps, 'Hypotenuse c aus Fläche F und α berechnet.', 'c=\\sqrt{\\frac{2F}{\\sin(\\alpha)\\cos(\\alpha)}}', 'c=\\sqrt{\\frac{2\\cdot ' + traceSideTex(areaInput.v) + '}{\\sin(' + traceAngleTex(alpha.v) + ')\\cos(' + traceAngleTex(alpha.v) + ')}}=' + traceSideTex(c.v));
      addStep(steps, 'Kathete a aus Hypotenuse c und α berechnet.', 'a=c\\sin(\\alpha)', 'a=' + traceSideTex(c.v) + '\\cdot\\sin(' + traceAngleTex(alpha.v) + ')=' + traceSideTex(a.v));
      addStep(steps, 'Kathete b aus Hypotenuse c und α berechnet.', 'b=c\\cos(\\alpha)', 'b=' + traceSideTex(c.v) + '\\cdot\\cos(' + traceAngleTex(alpha.v) + ')=' + traceSideTex(b.v));
    } else if (rightPerimeter > 0) {
      c.v = rightPerimeter / (sinAlpha + cosAlpha + 1);
      a.v = c.v * sinAlpha;
      b.v = c.v * cosAlpha;
      addStep(steps, 'Hypotenuse c aus Umfang U und α berechnet.', 'c=\\frac{U}{\\sin(\\alpha)+\\cos(\\alpha)+1}', 'c=\\frac{' + traceSideTex(rightPerimeter) + '}{\\sin(' + traceAngleTex(alpha.v) + ')+\\cos(' + traceAngleTex(alpha.v) + ')+1}=' + traceSideTex(c.v));
      addStep(steps, 'Kathete a aus Hypotenuse c und α berechnet.', 'a=c\\sin(\\alpha)', 'a=' + traceSideTex(c.v) + '\\cdot\\sin(' + traceAngleTex(alpha.v) + ')=' + traceSideTex(a.v));
      addStep(steps, 'Kathete b aus Hypotenuse c und α berechnet.', 'b=c\\cos(\\alpha)', 'b=' + traceSideTex(c.v) + '\\cdot\\cos(' + traceAngleTex(alpha.v) + ')=' + traceSideTex(b.v));
    } else if (inradiusInput.v > 0) {
      c.v = inradiusInput.v * (sinAlpha + cosAlpha + 1) / (sinAlpha * cosAlpha);
      a.v = c.v * sinAlpha;
      b.v = c.v * cosAlpha;
      addStep(steps, 'Hypotenuse c aus Inkreisradius r und α berechnet.', 'c=\\frac{r(\\sin(\\alpha)+\\cos(\\alpha)+1)}{\\sin(\\alpha)\\cos(\\alpha)}', 'c=\\frac{' + traceSideTex(inradiusInput.v) + '(\\sin(' + traceAngleTex(alpha.v) + ')+\\cos(' + traceAngleTex(alpha.v) + ')+1)}{\\sin(' + traceAngleTex(alpha.v) + ')\\cos(' + traceAngleTex(alpha.v) + ')}=' + traceSideTex(c.v));
      addStep(steps, 'Kathete a aus Hypotenuse c und α berechnet.', 'a=c\\sin(\\alpha)', 'a=' + traceSideTex(c.v) + '\\cdot\\sin(' + traceAngleTex(alpha.v) + ')=' + traceSideTex(a.v));
      addStep(steps, 'Kathete b aus Hypotenuse c und α berechnet.', 'b=c\\cos(\\alpha)', 'b=' + traceSideTex(c.v) + '\\cdot\\cos(' + traceAngleTex(alpha.v) + ')=' + traceSideTex(b.v));
    }
  }

  if (c.v > 0 && a.v === 0 && b.v === 0 && areaInput.v > 0) {
    const areaComponent = 2 * sqrt(areaInput.v);
    const sumFromAreaAndC = stableHypotenuse(c.v, areaComponent);
    const legSumFromAreaSubstituted = 'S=\\sqrt{' + traceSideTex(c.v) + '^2+4\\cdot ' + traceSideTex(areaInput.v) + '}=' + traceSideTex(sumFromAreaAndC);
    if (!setRightLegsFromSumArea(a, b, sumFromAreaAndC, areaInput.v, alpha.v, beta.v, 'Katheten a und b aus Hypotenuse c und Fläche F berechnet.', steps, heightMessage, 'S=\\sqrt{c^2+4F}', legSumFromAreaSubstituted)) return fail(heightMessage.v, steps.v);
  }

  if (areaInput.v > 0) {
    if (a.v > 0 && b.v === 0) {
      if (!setDerivedSide(b, stableTwiceQuotient(areaInput.v, a.v), 'b', 'Kathete b aus Fläche F und Kathete a berechnet.', steps, heightMessage)) return fail(heightMessage.v, steps.v);
    } else if (b.v > 0 && a.v === 0) {
      if (!setDerivedSide(a, stableTwiceQuotient(areaInput.v, b.v), 'a', 'Kathete a aus Fläche F und Kathete b berechnet.', steps, heightMessage)) return fail(heightMessage.v, steps.v);
    }
  }

  if (rightPerimeter > 0) {
    if (a.v > 0 && b.v === 0 && c.v === 0) {
      const sumBC = rightPerimeter - a.v;
      if (sumBC <= 0) return fail('Fehler: Der Umfang ist für Kathete a zu klein.', steps.v);
      c.v = (sq(a.v) + sq(sumBC)) / (2 * sumBC);
      b.v = sumBC - c.v;
      if (b.v <= 0 || c.v <= 0) return fail('Fehler: Umfang U und Kathete a ergeben kein rechtwinkliges Dreieck.', steps.v);
      addStep(steps, 'Hypotenuse c aus Umfang U und Kathete a berechnet.', 'c=\\frac{a^2+(U-a)^2}{2(U-a)}', 'c=\\frac{' + traceSideTex(a.v) + '^2+' + traceSideTex(sumBC) + '^2}{2\\cdot ' + traceSideTex(sumBC) + '}=' + traceSideTex(c.v));
      addStep(steps, 'Kathete b aus Umfang U und Kathete a berechnet.', 'b=U-a-c', 'b=' + traceSideTex(rightPerimeter) + '-' + traceSideTex(a.v) + '-' + traceSideTex(c.v) + '=' + traceSideTex(b.v));
    } else if (b.v > 0 && a.v === 0 && c.v === 0) {
      const sumAC = rightPerimeter - b.v;
      if (sumAC <= 0) return fail('Fehler: Der Umfang ist für Kathete b zu klein.', steps.v);
      c.v = (sq(b.v) + sq(sumAC)) / (2 * sumAC);
      a.v = sumAC - c.v;
      if (a.v <= 0 || c.v <= 0) return fail('Fehler: Umfang U und Kathete b ergeben kein rechtwinkliges Dreieck.', steps.v);
      addStep(steps, 'Hypotenuse c aus Umfang U und Kathete b berechnet.', 'c=\\frac{b^2+(U-b)^2}{2(U-b)}', 'c=\\frac{' + traceSideTex(b.v) + '^2+' + traceSideTex(sumAC) + '^2}{2\\cdot ' + traceSideTex(sumAC) + '}=' + traceSideTex(c.v));
      addStep(steps, 'Kathete a aus Umfang U und Kathete b berechnet.', 'a=U-b-c', 'a=' + traceSideTex(rightPerimeter) + '-' + traceSideTex(b.v) + '-' + traceSideTex(c.v) + '=' + traceSideTex(a.v));
    } else if (c.v > 0 && a.v === 0 && b.v === 0) {
      const sumAB = rightPerimeter - c.v;
      if (sumAB <= 0) return fail('Fehler: Der Umfang ist für Hypotenuse c zu klein.', steps.v);
      const productAB = (sq(sumAB) - sq(c.v)) / 2;
      const legSumFromPerimeterSubstituted = 'S=' + traceSideTex(rightPerimeter) + '-' + traceSideTex(c.v) + '=' + traceSideTex(sumAB) + ',\\quad P=\\frac{' + traceSideTex(sumAB) + '^2-' + traceSideTex(c.v) + '^2}{2}=' + traceSideTex(productAB);
      if (!setRightLegsFromSumProduct(a, b, sumAB, productAB, alpha.v, beta.v, 'Katheten a und b aus Umfang U und Hypotenuse c berechnet.', steps, heightMessage, 'S=U-c,\\quad P=\\frac{S^2-c^2}{2}', legSumFromPerimeterSubstituted)) return fail(heightMessage.v, steps.v);
    }
  }

  if (inradiusInput.v > 0 && c.v > 0 && a.v === 0 && b.v === 0) {
    const sumABFromR = c.v + 2 * inradiusInput.v;
    const productABFromR = 2 * inradiusInput.v * (c.v + inradiusInput.v);
    const legSumFromInradiusSubstituted = 'S=' + traceSideTex(c.v) + '+2\\cdot ' + traceSideTex(inradiusInput.v) + '=' + traceSideTex(sumABFromR) + ',\\quad P=2\\cdot ' + traceSideTex(inradiusInput.v) + '(' + traceSideTex(c.v) + '+' + traceSideTex(inradiusInput.v) + ')=' + traceSideTex(productABFromR);
    if (!setRightLegsFromSumProduct(a, b, sumABFromR, productABFromR, alpha.v, beta.v, 'Katheten a und b aus Inkreisradius r und Hypotenuse c berechnet.', steps, heightMessage, 'S=c+2r,\\quad P=2r(c+r)', legSumFromInradiusSubstituted)) return fail(heightMessage.v, steps.v);
  }

  // Summe/Produkt-Routen liefern die beiden Katheten ohne Bezeichnung. Bekannte Winkel
  // bestimmen, welche Wurzel zu a beziehungsweise b gehört.
  if (!orientRightLegsFromKnownAngle(a, b, c.v, alpha.v, beta.v, givenA, givenB, steps, heightMessage)) return fail(heightMessage.v, steps.v);

  if (areaInput.v > 0) {
    if (!applyAreaDerivedHeights(areaInput.v, a.v, b.v, c.v, heightA, heightB, heightC, steps)) return fail('Fehler: Fläche F konnte nicht in Höhen umgerechnet werden.', steps.v);
  }

  if (!applyHeightDerivedSides(a, b, c, alpha.v, beta.v, gamma.v, heightA.v, heightB.v, heightC.v, steps, heightMessage)) return fail(heightMessage.v, steps.v);

  if (a.v > 0 && b.v > 0 && c.v > 0) {
    const expectedHypotenuse = stableHypotenuse(a.v, b.v);
    if (expectedHypotenuse <= 0 || abs(c.v - expectedHypotenuse) > relativeTolerance(max(c.v, expectedHypotenuse))) {
      return fail('Fehler: Die angegebenen Seiten bilden kein rechtwinkliges Dreieck.');
    }
  } else if (a.v > 0 && b.v > 0) {
    c.v = stableHypotenuse(a.v, b.v);
    addStep(steps, 'Hypotenuse c mit Pythagoras berechnet.');
  } else if (a.v > 0 && c.v > 0) {
    if (c.v <= a.v) return fail('Fehler: Die Hypotenuse c muss grösser als Kathete a sein.');
    b.v = stableRightLeg(c.v, a.v);
    addStep(steps, 'Kathete b mit Pythagoras berechnet.');
  } else if (b.v > 0 && c.v > 0) {
    if (c.v <= b.v) return fail('Fehler: Die Hypotenuse c muss grösser als Kathete b sein.');
    a.v = stableRightLeg(c.v, b.v);
    addStep(steps, 'Kathete a mit Pythagoras berechnet.');
  }

  // Höhe zu c und eine Kathete ohne Winkel: Die Höhe ist die Gegenkathete im Teildreieck, sin β = h_c / a bzw.
  // sin α = h_c / b. Mit dem Winkel laufen danach die üblichen Schritte.
  if (alpha.v === 0 && beta.v === 0 && heightC.v > 0 && c.v === 0) {
    // h_c ist im Teildreieck Gegenkathete zur Hypotenuse a bzw. b und darum immer kürzer als beide Katheten.
    if (a.v > 0 && b.v === 0 && a.v - heightC.v <= relativeTolerance(a.v)) return fail('Fehler: h_c muss kleiner als die Kathete a sein.', steps.v);
    if (b.v > 0 && a.v === 0 && b.v - heightC.v <= relativeTolerance(b.v)) return fail('Fehler: h_c muss kleiner als die Kathete b sein.', steps.v);
    if (a.v > 0 && b.v === 0 && a.v - heightC.v > relativeTolerance(a.v)) {
      beta.v = asin(clampTrig(heightC.v / a.v));
      addStep(steps, 'β aus h_c und Kathete a berechnet.', '\\beta=\\arcsin\\left(\\frac{h_c}{a}\\right)', '\\beta=\\arcsin\\left(\\frac{' + traceSideTex(heightC.v) + '}{' + traceSideTex(a.v) + '}\\right)=' + traceAngleTex(beta.v));
      alpha.v = kPi / 2 - beta.v;
      addStep(steps, 'α als Ergänzung von β zu 90° berechnet.');
    } else if (b.v > 0 && a.v === 0 && b.v - heightC.v > relativeTolerance(b.v)) {
      alpha.v = asin(clampTrig(heightC.v / b.v));
      addStep(steps, 'α aus h_c und Kathete b berechnet.', '\\alpha=\\arcsin\\left(\\frac{h_c}{b}\\right)', '\\alpha=\\arcsin\\left(\\frac{' + traceSideTex(heightC.v) + '}{' + traceSideTex(b.v) + '}\\right)=' + traceAngleTex(alpha.v));
      beta.v = kPi / 2 - alpha.v;
      addStep(steps, 'β als Ergänzung von α zu 90° berechnet.');
    }
  }

  if (alpha.v > 0 || beta.v > 0) {
    if (a.v > 0 && alpha.v > 0) {
      const needsBFromAAlpha = (b.v === 0);
      const needsCFromAAlpha = (c.v === 0);
      const derivedCFromAAlpha = a.v / sin(alpha.v);
      const derivedBFromAAlpha = derivedCFromAAlpha * cos(alpha.v);
      if (!setDerivedSide(c, derivedCFromAAlpha, 'c', 'Hypotenuse c aus Kathete a und α berechnet.', steps, heightMessage, false)) return fail(heightMessage.v, steps.v);
      if (!setDerivedSide(b, derivedBFromAAlpha, 'b', 'Kathete b aus Hypotenuse c und α berechnet.', steps, heightMessage, false)) return fail(heightMessage.v, steps.v);
      if (needsCFromAAlpha) addStep(steps, 'Hypotenuse c aus Kathete a und α berechnet.', 'c=\\frac{a}{\\sin(\\alpha)}', 'c=\\frac{' + traceSideTex(a.v) + '}{\\sin(' + traceAngleTex(alpha.v) + ')}=' + traceSideTex(c.v));
      if (needsBFromAAlpha) addStep(steps, 'Kathete b aus Hypotenuse c und α berechnet.', 'b=c\\cos(\\alpha)', 'b=' + traceSideTex(c.v) + '\\cdot\\cos(' + traceAngleTex(alpha.v) + ')=' + traceSideTex(b.v));
    } else if (b.v > 0 && alpha.v > 0) {
      const needsAFromBAlpha = (a.v === 0);
      const needsCFromBAlpha = (c.v === 0);
      const derivedCFromBAlpha = b.v / cos(alpha.v);
      const derivedAFromBAlpha = b.v * tan(alpha.v);
      if (!setDerivedSide(c, derivedCFromBAlpha, 'c', 'Hypotenuse c aus Kathete b und α berechnet.', steps, heightMessage, false)) return fail(heightMessage.v, steps.v);
      if (!setDerivedSide(a, derivedAFromBAlpha, 'a', 'Kathete a aus Kathete b und α berechnet.', steps, heightMessage, false)) return fail(heightMessage.v, steps.v);
      if (needsCFromBAlpha) addStep(steps, 'Hypotenuse c aus Kathete b und α berechnet.', 'c=\\frac{b}{\\cos(\\alpha)}', 'c=\\frac{' + traceSideTex(b.v) + '}{\\cos(' + traceAngleTex(alpha.v) + ')}=' + traceSideTex(c.v));
      if (needsAFromBAlpha) addStep(steps, 'Kathete a aus Kathete b und α berechnet.', 'a=b\\tan(\\alpha)', 'a=' + traceSideTex(b.v) + '\\cdot\\tan(' + traceAngleTex(alpha.v) + ')=' + traceSideTex(a.v));
    } else if (c.v > 0 && alpha.v > 0) {
      const needsAFromCAlpha = (a.v === 0);
      const needsBFromCAlpha = (b.v === 0);
      if (!setDerivedSide(a, c.v * sin(alpha.v), 'a', 'Kathete a aus Hypotenuse c und α berechnet.', steps, heightMessage, false)) return fail(heightMessage.v, steps.v);
      if (!setDerivedSide(b, c.v * cos(alpha.v), 'b', 'Kathete b aus Hypotenuse c und α berechnet.', steps, heightMessage, false)) return fail(heightMessage.v, steps.v);
      if (needsAFromCAlpha) addStep(steps, 'Kathete a aus Hypotenuse c und α berechnet.', 'a=c\\sin(\\alpha)', 'a=' + traceSideTex(c.v) + '\\cdot\\sin(' + traceAngleTex(alpha.v) + ')=' + traceSideTex(a.v));
      if (needsBFromCAlpha) addStep(steps, 'Kathete b aus Hypotenuse c und α berechnet.', 'b=c\\cos(\\alpha)', 'b=' + traceSideTex(c.v) + '\\cdot\\cos(' + traceAngleTex(alpha.v) + ')=' + traceSideTex(b.v));
    } else if (a.v > 0 && beta.v > 0) {
      const needsBFromABeta = (b.v === 0);
      const needsCFromABeta = (c.v === 0);
      const derivedCFromABeta = a.v / cos(beta.v);
      const derivedBFromABeta = derivedCFromABeta * sin(beta.v);
      if (!setDerivedSide(c, derivedCFromABeta, 'c', 'Hypotenuse c aus Kathete a und β berechnet.', steps, heightMessage, false)) return fail(heightMessage.v, steps.v);
      if (!setDerivedSide(b, derivedBFromABeta, 'b', 'Kathete b aus Hypotenuse c und β berechnet.', steps, heightMessage, false)) return fail(heightMessage.v, steps.v);
      if (needsCFromABeta) addStep(steps, 'Hypotenuse c aus Kathete a und β berechnet.', 'c=\\frac{a}{\\cos(\\beta)}', 'c=\\frac{' + traceSideTex(a.v) + '}{\\cos(' + traceAngleTex(beta.v) + ')}=' + traceSideTex(c.v));
      if (needsBFromABeta) addStep(steps, 'Kathete b aus Hypotenuse c und β berechnet.', 'b=c\\sin(\\beta)', 'b=' + traceSideTex(c.v) + '\\cdot\\sin(' + traceAngleTex(beta.v) + ')=' + traceSideTex(b.v));
    } else if (b.v > 0 && beta.v > 0) {
      const needsAFromBBeta = (a.v === 0);
      const needsCFromBBeta = (c.v === 0);
      const derivedCFromBBeta = b.v / sin(beta.v);
      const derivedAFromBBeta = derivedCFromBBeta * cos(beta.v);
      if (!setDerivedSide(c, derivedCFromBBeta, 'c', 'Hypotenuse c aus Kathete b und β berechnet.', steps, heightMessage, false)) return fail(heightMessage.v, steps.v);
      if (!setDerivedSide(a, derivedAFromBBeta, 'a', 'Kathete a aus Hypotenuse c und β berechnet.', steps, heightMessage, false)) return fail(heightMessage.v, steps.v);
      if (needsCFromBBeta) addStep(steps, 'Hypotenuse c aus Kathete b und β berechnet.', 'c=\\frac{b}{\\sin(\\beta)}', 'c=\\frac{' + traceSideTex(b.v) + '}{\\sin(' + traceAngleTex(beta.v) + ')}=' + traceSideTex(c.v));
      if (needsAFromBBeta) addStep(steps, 'Kathete a aus Hypotenuse c und β berechnet.', 'a=c\\cos(\\beta)', 'a=' + traceSideTex(c.v) + '\\cdot\\cos(' + traceAngleTex(beta.v) + ')=' + traceSideTex(a.v));
    } else if (c.v > 0 && beta.v > 0) {
      const needsAFromCBeta = (a.v === 0);
      const needsBFromCBeta = (b.v === 0);
      if (!setDerivedSide(a, c.v * cos(beta.v), 'a', 'Kathete a aus Hypotenuse c und β berechnet.', steps, heightMessage, false)) return fail(heightMessage.v, steps.v);
      if (!setDerivedSide(b, c.v * sin(beta.v), 'b', 'Kathete b aus Hypotenuse c und β berechnet.', steps, heightMessage, false)) return fail(heightMessage.v, steps.v);
      if (needsAFromCBeta) addStep(steps, 'Kathete a aus Hypotenuse c und β berechnet.', 'a=c\\cos(\\beta)', 'a=' + traceSideTex(c.v) + '\\cdot\\cos(' + traceAngleTex(beta.v) + ')=' + traceSideTex(a.v));
      if (needsBFromCBeta) addStep(steps, 'Kathete b aus Hypotenuse c und β berechnet.', 'b=c\\sin(\\beta)', 'b=' + traceSideTex(c.v) + '\\cdot\\sin(' + traceAngleTex(beta.v) + ')=' + traceSideTex(b.v));
    }
  }

  if (alpha.v === 0 && a.v > 0 && c.v > 0) {
    alpha.v = asin(clampTrig(a.v / c.v));
    addStep(steps, 'α über den Sinus aus a und c berechnet.');
  }
  if (beta.v === 0 && b.v > 0 && c.v > 0) {
    beta.v = asin(clampTrig(b.v / c.v));
    addStep(steps, 'β über den Sinus aus b und c berechnet.');
  }
  if (alpha.v === 0 && beta.v > 0) alpha.v = kPi / 2 - beta.v;
  if (beta.v === 0 && alpha.v > 0) beta.v = kPi / 2 - alpha.v;

  if (!isComplete(a.v, b.v, c.v, alpha.v, beta.v, gamma.v)) {
    const numericSolution = ref(null);
    const numericMessage = ref('');
    if (trySolveNumericFallback(givenA, givenB, givenC, givenAlpha, givenBeta, givenGamma, givenHeightA, givenHeightB, givenHeightC, givenArea, givenPerimeter, givenSemiperimeter, givenInradius, givenCircumradius, true, steps, numericSolution, numericMessage)) return numericSolution.v;
    if (xTrim(numericMessage.v) !== '') return fail(numericMessage.v, steps.v);

    return fail('Fehler: Für ein rechtwinkliges Dreieck werden mindestens zwei verwertbare Angaben benötigt, darunter eine Seite.', steps.v);
  }
  if (!validateKnownValues(givenA, givenB, givenC, givenAlpha, givenBeta, givenGamma, a.v, b.v, c.v, alpha.v, beta.v, gamma.v, validationMessage)) return fail(validationMessage.v, steps.v);
  if (!validateKnownHeights(givenHeightA, givenHeightB, givenHeightC, a.v, b.v, c.v, validationMessage)) return fail(validationMessage.v, steps.v);
  if (!validateKnownDerived(givenArea, givenPerimeter, givenSemiperimeter, givenInradius, givenCircumradius, a.v, b.v, c.v, alpha.v, validationMessage)) return fail(validationMessage.v, steps.v);

  let rightAmbiguous = '';
  const labelsAreInterchangeable = (givenA === 0 && givenB === 0 && givenAlpha === 0 && givenBeta === 0 && givenHeightA === 0 && givenHeightB === 0 && abs(a.v - b.v) > relativeTolerance(max(a.v, b.v)));
  if (labelsAreInterchangeable) rightAmbiguous = 'Die beiden Katheten können ohne eine Angabe zu a, b, Alpha oder Beta vertauscht beschriftet werden.';

  const rightSolution = success(a.v, b.v, c.v, alpha.v, beta.v, gamma.v, 'Rechtwinklig', steps.v, rightAmbiguous);
  if (rightSolution === null || !rightSolution.success) return rightSolution;

  if (labelsAreInterchangeable) {
    // Die vertauschte Beschriftung bekommt einen eigenen Trace; rightSolution hat seine Kopie bereits.
    const savedTraceSteps = activeTraceSteps.slice();
    resetActiveTraceSteps();
    const swappedSteps = ref('');
    addStep(swappedSteps, 'Katheten a und b vertauscht beschriftet.', 'a\\leftrightarrow b,\\quad \\alpha\\leftrightarrow\\beta', 'a=' + traceSideTex(b.v) + ',\\ b=' + traceSideTex(a.v) + ',\\ \\alpha=' + traceAngleTex(beta.v) + ',\\ \\beta=' + traceAngleTex(alpha.v));
    const alternativeRightSolution = success(b.v, a.v, c.v, beta.v, alpha.v, gamma.v, 'Rechtwinklig', swappedSteps.v, 'Dies ist die zweite mögliche Beschriftung der Katheten.');
    resetActiveTraceSteps();
    for (const restoredStep of savedTraceSteps) {
      activeTraceSteps.push(restoredStep);
    }
    if (alternativeRightSolution !== null && alternativeRightSolution.success) {
      alternativeRightSolution.solutionIndex = 2;
      rightSolution.alternativeSolution = alternativeRightSolution;
      alternativeRightSolution.alternativeSolution = rightSolution;
    }
  }

  return rightSolution;
}

// ---------------------------------------------------------------------------------------------
// Ergebnis und SSA
// ---------------------------------------------------------------------------------------------

function success(a, b, c, alpha, beta, gamma, caseName, steps, ambiguous) {
  const kPi = piValue();
  if (!isComplete(a, b, c, alpha, beta, gamma)) return fail('Fehler: Das berechnete Ergebnis enthält keinen vollständigen endlichen Zahlensatz.', steps);
  if (!isTriangleInequalityValid(a, b, c)) return fail('Fehler: Das berechnete Ergebnis verletzt die Dreiecksungleichung.', steps);
  if (alpha >= kPi || beta >= kPi || gamma >= kPi || abs(alpha + beta + gamma - kPi) > angleTolerance(kPi)) return fail('Fehler: Das berechnete Ergebnis enthält ungültige Dreieckswinkel.', steps);

  const solution = new TriangleSolution();
  solution.success = true;
  solution.solutionIndex = 1;
  solution.a = a;
  solution.b = b;
  solution.c = c;
  solution.alpha = alpha;
  solution.beta = beta;
  solution.gamma = gamma;
  solution.area = triangleArea(a, b, c);
  solution.perimeter = a + b + c;
  solution.semiperimeter = solution.perimeter / 2;
  if (solution.area <= 0 || !valueIsFinite(solution.area) || !valueIsFinite(solution.perimeter) || !valueIsFinite(solution.semiperimeter)) return fail('Fehler: Das berechnete Dreieck liegt ausserhalb des darstellbaren Zahlenbereichs.', steps);
  if (a > 0) solution.heightA = stableTwiceQuotient(solution.area, a);
  if (b > 0) solution.heightB = stableTwiceQuotient(solution.area, b);
  if (c > 0) solution.heightC = stableTwiceQuotient(solution.area, c);
  if (solution.semiperimeter > 0) solution.inradius = solution.area / solution.semiperimeter;
  if (sin(alpha) !== 0) solution.circumradius = a / (2 * sin(alpha));
  if (!valueIsFinite(solution.heightA) || !valueIsFinite(solution.heightB) || !valueIsFinite(solution.heightC) || !valueIsFinite(solution.inradius) || !valueIsFinite(solution.circumradius)) return fail('Fehler: Abgeleitete Dreieckswerte liegen ausserhalb des darstellbaren Zahlenbereichs.', steps);
  solution.triangleKind = triangleKind(a, b, c, alpha, beta, gamma);
  solution.caseName = caseName;
  solution.steps = steps;
  solution.ambiguousMessage = ambiguous;
  copyActiveTraceSteps(solution);
  return solution;
}

function ssaAlternative(a, b, c, alpha, beta, gamma, steps) {
  const solution = success(a, b, c, alpha, beta, gamma, 'SSA', steps, 'Dies ist die zweite mögliche SSA-Lösung.');
  if (solution === null || !solution.success) return null;
  solution.solutionIndex = 2;
  return solution;
}

// ByRef: steps
function addSsaSideStep(steps, sideName, sideValue, knownSideName, knownSideValue, sideAngleFormula, sideAngleValue, knownAngleFormula, knownAngleValue) {
  const title = 'Seite ' + sideName + ' über Sinussatz berechnet.';
  const symbolicFormula = sideName + '=' + knownSideName + '\\frac{\\sin(' + sideAngleFormula + ')}{\\sin(' + knownAngleFormula + ')}';
  const substitutedFormula = sideName + '=' + traceSideTex(knownSideValue) + '\\cdot\\frac{\\sin(' + traceAngleTex(sideAngleValue) + ')}{\\sin(' + traceAngleTex(knownAngleValue) + ')}=' + traceSideTex(sideValue);
  addStep(steps, title, symbolicFormula, substitutedFormula);
}

// ByRef: a, b, c, alpha, beta, gamma, ambiguous, steps, alternativeSolution.
// Wie im Desktop bleiben bei einem verworfenen Zweig (dritter Winkel zu klein) die bereits
// gesetzten Winkel stehen; die folgenden Zweige prüfen dann auf diese Werte.
// Winkel der SSA-Route aus dem Sinuswert. Fiele der Supplementwinkel mit ihm zusammen (Sinus innerhalb der
// Toleranz bei 1), ist er genau 90°.
function ssaSineAngle(raw) {
  const kPi = piValue();
  const primaryAngle = asin(clampTrig(raw));
  if (abs((kPi - primaryAngle) - primaryAngle) <= relativeTolerance(kPi)) return kPi / 2;
  return primaryAngle;
}

function trySolveSsa(a, b, c, alpha, beta, gamma, ambiguous, steps, alternativeSolution) {
  const kPi = piValue();
  alternativeSolution.v = null;
  // ASin(Sin(x)) rundet; ein dritter Winkel von etwa 1e-16 ist kein Dreieck.
  const minAngle = angleTolerance(kPi);

  // Die zweite Lösung bekommt jeweils eigene Schritte (Supplementwinkel, dritter Winkel, Seite).
  // Danach wird der Trace auf traceBase gekürzt, bevor die Schritte der ersten Lösung folgen.
  if (alpha.v > 0 && a.v > 0 && b.v > 0 && beta.v === 0) {
    const raw = b.v * sin(alpha.v) / a.v;
    if (abs(raw) <= 1 + relativeTolerance(1)) {
      beta.v = ssaSineAngle(raw);
      gamma.v = kPi - alpha.v - beta.v;
      if (gamma.v > minAngle) {
        c.v = a.v * sin(gamma.v) / sin(alpha.v);
        addStep(steps, 'SSA: β über Sinussatz berechnet.', '\\beta=\\arcsin\\left(\\frac{b\\sin(\\alpha)}{a}\\right)', '\\beta=\\arcsin\\left(\\frac{' + traceSideTex(b.v) + '\\cdot\\sin(' + traceAngleTex(alpha.v) + ')}{' + traceSideTex(a.v) + '}\\right)=' + traceAngleTex(beta.v));
        const beta2 = kPi - beta.v;
        const gamma2 = kPi - alpha.v - beta2;
        if (gamma2 > minAngle && abs(beta2 - beta.v) > relativeTolerance(kPi)) {
          const c2 = a.v * sin(gamma2) / sin(alpha.v);
          ambiguous.v = 'Zweite mögliche SSA-Lösung vorhanden.';
          const traceBase = activeTraceSteps.length - 1;
          const altSteps = ref(steps.v);
          addStep(altSteps, 'SSA: zweite Lösung mit dem Supplementwinkel.', '\\beta_2=180^{\\circ}-\\beta', '\\beta_2=180^{\\circ}-' + traceAngleTex(beta.v) + '=' + traceAngleTex(beta2));
          addStep(altSteps, 'Dritter Winkel über Winkelsumme berechnet.', '\\gamma=180^{\\circ}-\\alpha-\\beta_2', '\\gamma=180^{\\circ}-' + traceAngleTex(alpha.v) + '-' + traceAngleTex(beta2) + '=' + traceAngleTex(gamma2));
          addSsaSideStep(altSteps, 'c', c2, 'a', a.v, '\\gamma', gamma2, '\\alpha', alpha.v);
          alternativeSolution.v = ssaAlternative(a.v, b.v, c2, alpha.v, beta2, gamma2, altSteps.v);
          trimActiveTraceSteps(traceBase);
        }
        addStep(steps, 'Dritter Winkel über Winkelsumme berechnet.', '\\gamma=180^{\\circ}-\\alpha-\\beta', '\\gamma=180^{\\circ}-' + traceAngleTex(alpha.v) + '-' + traceAngleTex(beta.v) + '=' + traceAngleTex(gamma.v));
        addSsaSideStep(steps, 'c', c.v, 'a', a.v, '\\gamma', gamma.v, '\\alpha', alpha.v);
        return true;
      }
    }
  }

  if (alpha.v > 0 && a.v > 0 && c.v > 0 && gamma.v === 0) {
    const raw = c.v * sin(alpha.v) / a.v;
    if (abs(raw) <= 1 + relativeTolerance(1)) {
      gamma.v = ssaSineAngle(raw);
      beta.v = kPi - alpha.v - gamma.v;
      if (beta.v > minAngle) {
        b.v = a.v * sin(beta.v) / sin(alpha.v);
        addStep(steps, 'SSA: γ über Sinussatz berechnet.', '\\gamma=\\arcsin\\left(\\frac{c\\sin(\\alpha)}{a}\\right)', '\\gamma=\\arcsin\\left(\\frac{' + traceSideTex(c.v) + '\\cdot\\sin(' + traceAngleTex(alpha.v) + ')}{' + traceSideTex(a.v) + '}\\right)=' + traceAngleTex(gamma.v));
        const gamma2 = kPi - gamma.v;
        const beta2 = kPi - alpha.v - gamma2;
        if (beta2 > minAngle && abs(gamma2 - gamma.v) > relativeTolerance(kPi)) {
          const b2 = a.v * sin(beta2) / sin(alpha.v);
          ambiguous.v = 'Zweite mögliche SSA-Lösung vorhanden.';
          const traceBase = activeTraceSteps.length - 1;
          const altSteps = ref(steps.v);
          addStep(altSteps, 'SSA: zweite Lösung mit dem Supplementwinkel.', '\\gamma_2=180^{\\circ}-\\gamma', '\\gamma_2=180^{\\circ}-' + traceAngleTex(gamma.v) + '=' + traceAngleTex(gamma2));
          addStep(altSteps, 'Dritter Winkel über Winkelsumme berechnet.', '\\beta=180^{\\circ}-\\alpha-\\gamma_2', '\\beta=180^{\\circ}-' + traceAngleTex(alpha.v) + '-' + traceAngleTex(gamma2) + '=' + traceAngleTex(beta2));
          addSsaSideStep(altSteps, 'b', b2, 'a', a.v, '\\beta', beta2, '\\alpha', alpha.v);
          alternativeSolution.v = ssaAlternative(a.v, b2, c.v, alpha.v, beta2, gamma2, altSteps.v);
          trimActiveTraceSteps(traceBase);
        }
        addStep(steps, 'Dritter Winkel über Winkelsumme berechnet.', '\\beta=180^{\\circ}-\\alpha-\\gamma', '\\beta=180^{\\circ}-' + traceAngleTex(alpha.v) + '-' + traceAngleTex(gamma.v) + '=' + traceAngleTex(beta.v));
        addSsaSideStep(steps, 'b', b.v, 'a', a.v, '\\beta', beta.v, '\\alpha', alpha.v);
        return true;
      }
    }
  }

  if (beta.v > 0 && b.v > 0 && a.v > 0 && alpha.v === 0) {
    const raw = a.v * sin(beta.v) / b.v;
    if (abs(raw) <= 1 + relativeTolerance(1)) {
      alpha.v = ssaSineAngle(raw);
      gamma.v = kPi - alpha.v - beta.v;
      if (gamma.v > minAngle) {
        c.v = b.v * sin(gamma.v) / sin(beta.v);
        addStep(steps, 'SSA: α über Sinussatz berechnet.', '\\alpha=\\arcsin\\left(\\frac{a\\sin(\\beta)}{b}\\right)', '\\alpha=\\arcsin\\left(\\frac{' + traceSideTex(a.v) + '\\cdot\\sin(' + traceAngleTex(beta.v) + ')}{' + traceSideTex(b.v) + '}\\right)=' + traceAngleTex(alpha.v));
        const alpha2 = kPi - alpha.v;
        const gamma2 = kPi - alpha2 - beta.v;
        if (gamma2 > minAngle && abs(alpha2 - alpha.v) > relativeTolerance(kPi)) {
          const c2 = b.v * sin(gamma2) / sin(beta.v);
          ambiguous.v = 'Zweite mögliche SSA-Lösung vorhanden.';
          const traceBase = activeTraceSteps.length - 1;
          const altSteps = ref(steps.v);
          addStep(altSteps, 'SSA: zweite Lösung mit dem Supplementwinkel.', '\\alpha_2=180^{\\circ}-\\alpha', '\\alpha_2=180^{\\circ}-' + traceAngleTex(alpha.v) + '=' + traceAngleTex(alpha2));
          addStep(altSteps, 'Dritter Winkel über Winkelsumme berechnet.', '\\gamma=180^{\\circ}-\\alpha_2-\\beta', '\\gamma=180^{\\circ}-' + traceAngleTex(alpha2) + '-' + traceAngleTex(beta.v) + '=' + traceAngleTex(gamma2));
          addSsaSideStep(altSteps, 'c', c2, 'b', b.v, '\\gamma', gamma2, '\\beta', beta.v);
          alternativeSolution.v = ssaAlternative(a.v, b.v, c2, alpha2, beta.v, gamma2, altSteps.v);
          trimActiveTraceSteps(traceBase);
        }
        addStep(steps, 'Dritter Winkel über Winkelsumme berechnet.', '\\gamma=180^{\\circ}-\\alpha-\\beta', '\\gamma=180^{\\circ}-' + traceAngleTex(alpha.v) + '-' + traceAngleTex(beta.v) + '=' + traceAngleTex(gamma.v));
        addSsaSideStep(steps, 'c', c.v, 'b', b.v, '\\gamma', gamma.v, '\\beta', beta.v);
        return true;
      }
    }
  }

  if (beta.v > 0 && b.v > 0 && c.v > 0 && gamma.v === 0) {
    const raw = c.v * sin(beta.v) / b.v;
    if (abs(raw) <= 1 + relativeTolerance(1)) {
      gamma.v = ssaSineAngle(raw);
      alpha.v = kPi - beta.v - gamma.v;
      if (alpha.v > minAngle) {
        a.v = b.v * sin(alpha.v) / sin(beta.v);
        addStep(steps, 'SSA: γ über Sinussatz berechnet.', '\\gamma=\\arcsin\\left(\\frac{c\\sin(\\beta)}{b}\\right)', '\\gamma=\\arcsin\\left(\\frac{' + traceSideTex(c.v) + '\\cdot\\sin(' + traceAngleTex(beta.v) + ')}{' + traceSideTex(b.v) + '}\\right)=' + traceAngleTex(gamma.v));
        const gamma2 = kPi - gamma.v;
        const alpha2 = kPi - beta.v - gamma2;
        if (alpha2 > minAngle && abs(gamma2 - gamma.v) > relativeTolerance(kPi)) {
          const a2 = b.v * sin(alpha2) / sin(beta.v);
          ambiguous.v = 'Zweite mögliche SSA-Lösung vorhanden.';
          const traceBase = activeTraceSteps.length - 1;
          const altSteps = ref(steps.v);
          addStep(altSteps, 'SSA: zweite Lösung mit dem Supplementwinkel.', '\\gamma_2=180^{\\circ}-\\gamma', '\\gamma_2=180^{\\circ}-' + traceAngleTex(gamma.v) + '=' + traceAngleTex(gamma2));
          addStep(altSteps, 'Dritter Winkel über Winkelsumme berechnet.', '\\alpha=180^{\\circ}-\\beta-\\gamma_2', '\\alpha=180^{\\circ}-' + traceAngleTex(beta.v) + '-' + traceAngleTex(gamma2) + '=' + traceAngleTex(alpha2));
          addSsaSideStep(altSteps, 'a', a2, 'b', b.v, '\\alpha', alpha2, '\\beta', beta.v);
          alternativeSolution.v = ssaAlternative(a2, b.v, c.v, alpha2, beta.v, gamma2, altSteps.v);
          trimActiveTraceSteps(traceBase);
        }
        addStep(steps, 'Dritter Winkel über Winkelsumme berechnet.', '\\alpha=180^{\\circ}-\\beta-\\gamma', '\\alpha=180^{\\circ}-' + traceAngleTex(beta.v) + '-' + traceAngleTex(gamma.v) + '=' + traceAngleTex(alpha.v));
        addSsaSideStep(steps, 'a', a.v, 'b', b.v, '\\alpha', alpha.v, '\\beta', beta.v);
        return true;
      }
    }
  }

  if (gamma.v > 0 && c.v > 0 && a.v > 0 && alpha.v === 0) {
    const raw = a.v * sin(gamma.v) / c.v;
    if (abs(raw) <= 1 + relativeTolerance(1)) {
      alpha.v = ssaSineAngle(raw);
      beta.v = kPi - alpha.v - gamma.v;
      if (beta.v > minAngle) {
        b.v = c.v * sin(beta.v) / sin(gamma.v);
        addStep(steps, 'SSA: α über Sinussatz berechnet.', '\\alpha=\\arcsin\\left(\\frac{a\\sin(\\gamma)}{c}\\right)', '\\alpha=\\arcsin\\left(\\frac{' + traceSideTex(a.v) + '\\cdot\\sin(' + traceAngleTex(gamma.v) + ')}{' + traceSideTex(c.v) + '}\\right)=' + traceAngleTex(alpha.v));
        const alpha2 = kPi - alpha.v;
        const beta2 = kPi - alpha2 - gamma.v;
        if (beta2 > minAngle && abs(alpha2 - alpha.v) > relativeTolerance(kPi)) {
          const b2 = c.v * sin(beta2) / sin(gamma.v);
          ambiguous.v = 'Zweite mögliche SSA-Lösung vorhanden.';
          const traceBase = activeTraceSteps.length - 1;
          const altSteps = ref(steps.v);
          addStep(altSteps, 'SSA: zweite Lösung mit dem Supplementwinkel.', '\\alpha_2=180^{\\circ}-\\alpha', '\\alpha_2=180^{\\circ}-' + traceAngleTex(alpha.v) + '=' + traceAngleTex(alpha2));
          addStep(altSteps, 'Dritter Winkel über Winkelsumme berechnet.', '\\beta=180^{\\circ}-\\alpha_2-\\gamma', '\\beta=180^{\\circ}-' + traceAngleTex(alpha2) + '-' + traceAngleTex(gamma.v) + '=' + traceAngleTex(beta2));
          addSsaSideStep(altSteps, 'b', b2, 'c', c.v, '\\beta', beta2, '\\gamma', gamma.v);
          alternativeSolution.v = ssaAlternative(a.v, b2, c.v, alpha2, beta2, gamma.v, altSteps.v);
          trimActiveTraceSteps(traceBase);
        }
        addStep(steps, 'Dritter Winkel über Winkelsumme berechnet.', '\\beta=180^{\\circ}-\\alpha-\\gamma', '\\beta=180^{\\circ}-' + traceAngleTex(alpha.v) + '-' + traceAngleTex(gamma.v) + '=' + traceAngleTex(beta.v));
        addSsaSideStep(steps, 'b', b.v, 'c', c.v, '\\beta', beta.v, '\\gamma', gamma.v);
        return true;
      }
    }
  }

  if (gamma.v > 0 && c.v > 0 && b.v > 0 && beta.v === 0) {
    const raw = b.v * sin(gamma.v) / c.v;
    if (abs(raw) <= 1 + relativeTolerance(1)) {
      beta.v = ssaSineAngle(raw);
      alpha.v = kPi - beta.v - gamma.v;
      if (alpha.v > minAngle) {
        a.v = c.v * sin(alpha.v) / sin(gamma.v);
        addStep(steps, 'SSA: β über Sinussatz berechnet.', '\\beta=\\arcsin\\left(\\frac{b\\sin(\\gamma)}{c}\\right)', '\\beta=\\arcsin\\left(\\frac{' + traceSideTex(b.v) + '\\cdot\\sin(' + traceAngleTex(gamma.v) + ')}{' + traceSideTex(c.v) + '}\\right)=' + traceAngleTex(beta.v));
        const beta2 = kPi - beta.v;
        const alpha2 = kPi - beta2 - gamma.v;
        if (alpha2 > minAngle && abs(beta2 - beta.v) > relativeTolerance(kPi)) {
          const a2 = c.v * sin(alpha2) / sin(gamma.v);
          ambiguous.v = 'Zweite mögliche SSA-Lösung vorhanden.';
          const traceBase = activeTraceSteps.length - 1;
          const altSteps = ref(steps.v);
          addStep(altSteps, 'SSA: zweite Lösung mit dem Supplementwinkel.', '\\beta_2=180^{\\circ}-\\beta', '\\beta_2=180^{\\circ}-' + traceAngleTex(beta.v) + '=' + traceAngleTex(beta2));
          addStep(altSteps, 'Dritter Winkel über Winkelsumme berechnet.', '\\alpha=180^{\\circ}-\\beta_2-\\gamma', '\\alpha=180^{\\circ}-' + traceAngleTex(beta2) + '-' + traceAngleTex(gamma.v) + '=' + traceAngleTex(alpha2));
          addSsaSideStep(altSteps, 'a', a2, 'c', c.v, '\\alpha', alpha2, '\\gamma', gamma.v);
          alternativeSolution.v = ssaAlternative(a2, b.v, c.v, alpha2, beta2, gamma.v, altSteps.v);
          trimActiveTraceSteps(traceBase);
        }
        addStep(steps, 'Dritter Winkel über Winkelsumme berechnet.', '\\alpha=180^{\\circ}-\\beta-\\gamma', '\\alpha=180^{\\circ}-' + traceAngleTex(beta.v) + '-' + traceAngleTex(gamma.v) + '=' + traceAngleTex(alpha.v));
        addSsaSideStep(steps, 'a', a.v, 'c', c.v, '\\alpha', alpha.v, '\\gamma', gamma.v);
        return true;
      }
    }
  }

  return false;
}
