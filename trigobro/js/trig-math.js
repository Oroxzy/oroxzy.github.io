// TrigoBro Web – Kreis- und Hilfsfunktionen.
// 1:1-Port von TrigoMath.xojo_code (TrigoBro 15.3.0). Dazu kommen kleine Nachbildungen von
// Xojo-Eigenheiten (CStr, case-insensitive Stringvergleiche, Trim), die angle.js und trig-core.js
// brauchen, damit Meldungen, Titel und Abläufe wie im Desktop bleiben.

// ---------------------------------------------------------------------------------------------
// TrigoMath
// ---------------------------------------------------------------------------------------------

export function circleArea(radius) {
  if (!valueIsFinite(radius) || radius < 0) return 0;

  const result = radius * (piValue() * radius);
  if (!valueIsFinite(result)) return 0;
  return result;
}

export function circleCircumference(radius) {
  if (!valueIsFinite(radius) || radius < 0) return 0;

  const result = 2 * piValue() * radius;
  if (!valueIsFinite(result)) return 0;
  return result;
}

export function piValue() {
  return 3.141592653589793;
}

export function radiusFromCircleArea(areaValue) {
  if (!valueIsFinite(areaValue) || areaValue <= 0) return 0;
  return Math.sqrt(areaValue / piValue());
}

export function radiusFromCircleCircumference(circumference) {
  if (!valueIsFinite(circumference) || circumference <= 0) return 0;
  return circumference / (2 * piValue());
}

export function relativeTolerance(reference) {
  if (!valueIsFinite(reference)) return 0;

  const absoluteReference = Math.abs(reference);
  if (absoluteReference === 0) return 0.000000000000001;

  const tolerance = absoluteReference / 1000000;
  if (tolerance === 0) return absoluteReference;
  return tolerance;
}

export function triangleArea(a, b, c) {
  if (!valueIsFinite(a) || !valueIsFinite(b) || !valueIsFinite(c)) return 0;
  if (a <= 0 || b <= 0 || c <= 0) return 0;

  // Kahan-Variante von Herons Formel. Sortieren und Normieren verhindert,
  // dass Zwischenprodukte der vierten Potenz bereits ueberlaufen.
  let largest = a;
  let middle = b;
  let smallest = c;
  let swapValue;
  if (largest < middle) {
    swapValue = largest;
    largest = middle;
    middle = swapValue;
  }
  if (middle < smallest) {
    swapValue = middle;
    middle = smallest;
    smallest = swapValue;
  }
  if (largest < middle) {
    swapValue = largest;
    largest = middle;
    middle = swapValue;
  }

  const scaledMiddle = middle / largest;
  const scaledSmallest = smallest / largest;
  const triangleExcess = scaledSmallest - (1 - scaledMiddle);
  if (triangleExcess <= 0) return 0;

  const radicand = (1 + (scaledMiddle + scaledSmallest)) * triangleExcess * (scaledSmallest + (1 - scaledMiddle)) * (1 + (scaledMiddle - scaledSmallest));
  if (radicand <= 0 || !valueIsFinite(radicand)) return 0;

  const normalizedFactor = Math.sqrt(radicand) / 4;
  const areaValue = largest * (largest * normalizedFactor);
  if (!valueIsFinite(areaValue)) return 0;
  return areaValue;
}

export function valueIsFinite(value) {
  // Desktop: value <> value bzw. value / 2 = value. In JS gleichwertig Number.isFinite.
  return typeof value === 'number' && Number.isFinite(value);
}

// ---------------------------------------------------------------------------------------------
// Xojo-Nachbildungen (nicht im Desktop-Modul TrigoMath, aber von allen Kernmodulen gebraucht)
// ---------------------------------------------------------------------------------------------

/** Xojo EndOfLine; im Web immer LF. */
export const EOL = '\n';

/**
 * Xojo CStr(Double) / Str(Double): höchstens 7 geltende Ziffern ohne überflüssige Nullen,
 * Exponentenform ab 1e7 bzw. unter 1e-4 (wie %g), Exponent ohne führende Nullen: 1.234568e+7, 1e-7.
 * Betrifft nur Meldungstexte und die Zustandssignatur der Propagation.
 */
export function cstr(value) {
  if (typeof value !== 'number') return String(value);
  if (Number.isNaN(value)) return 'NAN';
  if (value === Infinity) return 'INF';
  if (value === -Infinity) return '-INF';
  if (value === 0) return Object.is(value, -0) ? '-0' : '0';

  const match = /^(-?)(\d)\.(\d+)e([+-])(\d+)$/.exec(value.toExponential(6));
  const sign = match[1];
  const exponent = (match[4] === '-' ? -1 : 1) * Number(match[5]);
  if (exponent < -4 || exponent >= 7) {
    const mantissa = (match[2] + '.' + match[3]).replace(/\.?0+$/, '');
    return sign + mantissa + 'e' + match[4] + match[5];
  }
  let fixed = Math.abs(value).toFixed(6 - exponent);
  if (fixed.includes('.')) fixed = fixed.replace(/\.?0+$/, '');
  return sign + fixed;
}

/** Xojo CStr(Integer). */
export function cstrInt(value) {
  return String(Math.trunc(value));
}

/**
 * Xojo String.Trim, im Web mit jedem Unicode-Leerraum am Rand (JS \s und U+0085: auch geschütztes und schmales
 * geschütztes Leerzeichen U+00A0/U+202F aus kopierten Zahlen), damit z. B. „5 “ als 5 gilt.
 */
export function xTrim(text) {
  return String(text).replace(/^[\s\u0085]+|[\s\u0085]+$/g, '');
}

const lowerCache = new Map();
function lower(text) {
  let value = lowerCache.get(text);
  if (value === undefined) {
    value = text.toLowerCase();
    if (lowerCache.size < 4000) lowerCache.set(text, value);
  }
  return value;
}

/** Xojo `=` / `<>` / Select Case für Strings: ohne Gross-/Kleinschreibung. */
export function textEquals(left, right) {
  return left === right || String(left).toLowerCase() === String(right).toLowerCase();
}

/** Xojo String.Contains (ohne Gross-/Kleinschreibung). */
export function textContains(text, part) {
  return String(text).toLowerCase().includes(lower(String(part)));
}

/** Xojo String.IndexOf (ohne Gross-/Kleinschreibung), 0-basiert, -1 wenn nicht gefunden. */
export function textIndexOf(text, part) {
  return caseInsensitiveIndexOf(String(text), String(part), 0);
}

/** Xojo String.BeginsWith (ohne Gross-/Kleinschreibung). */
export function textBeginsWith(text, part) {
  const value = String(text);
  const prefix = String(part);
  return value.length >= prefix.length && textEquals(value.slice(0, prefix.length), prefix);
}

/** Xojo String.EndsWith (ohne Gross-/Kleinschreibung). */
export function textEndsWith(text, part) {
  const value = String(text);
  const suffix = String(part);
  return value.length >= suffix.length && textEquals(value.slice(value.length - suffix.length), suffix);
}

/** Xojo String.ReplaceAll (ohne Gross-/Kleinschreibung). */
export function textReplaceAll(text, find, replacement) {
  const value = String(text);
  const needle = String(find);
  if (needle === '') return value;
  let result = '';
  let start = 0;
  let index = caseInsensitiveIndexOf(value, needle, 0);
  while (index >= 0) {
    result += value.slice(start, index) + replacement;
    start = index + needle.length;
    index = caseInsensitiveIndexOf(value, needle, start);
  }
  return result + value.slice(start);
}

/** Xojo String.Split (ohne Gross-/Kleinschreibung). */
export function textSplit(text, delimiter) {
  const value = String(text);
  const needle = String(delimiter);
  if (needle === '') return Array.from(value);
  const parts = [];
  let start = 0;
  let index = caseInsensitiveIndexOf(value, needle, 0);
  while (index >= 0) {
    parts.push(value.slice(start, index));
    start = index + needle.length;
    index = caseInsensitiveIndexOf(value, needle, start);
  }
  parts.push(value.slice(start));
  return parts;
}

/** Xojo String.NthField (1-basiert, ohne Gross-/Kleinschreibung). */
export function textNthField(text, delimiter, fieldNumber) {
  const parts = textSplit(text, delimiter);
  if (fieldNumber < 1 || fieldNumber > parts.length) return '';
  return parts[fieldNumber - 1];
}

function caseInsensitiveIndexOf(value, needle, fromIndex) {
  const direct = value.indexOf(needle, fromIndex);
  const lowerNeedle = needle.toLowerCase();
  if (lowerNeedle === needle && needle.toUpperCase() === needle) return direct;
  // Zeichenweiser Vergleich, damit Positionen auch bei Sonderzeichen stimmen.
  const limit = value.length - needle.length;
  for (let index = fromIndex; index <= limit; index++) {
    if (direct >= 0 && index === direct) return index;
    if (value.slice(index, index + needle.length).toLowerCase() === lowerNeedle) return index;
  }
  return -1;
}
