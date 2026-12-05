// Bedarfsliste wie in der Desktop-App (Window1.AddRequiredListDisplayRow): Spalten Material, Art, Anzahl, Länge cm,
// Höhe cm, Säcke, Hinweis. Art mit Mass («Zuschnitt 12.5 x 14 cm») wird in Art + Länge + Höhe zerlegt
// (Window1.RequiredTypeColumns). Fehler und Konflikte heissen: kein gültiger Plan (R-P4-REP-004).

const DIM_CHARS = new Set(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '.', ',']);

function dimensionDisplay(value) {
  let v = value.trim().replace(/,/g, '.');
  while (v.endsWith('.')) v = v.slice(0, -1);
  return v;
}

/** Window1.RequiredTypeColumns */
export function typeColumns(typeText) {
  const clean = String(typeText ?? '').trim();
  const out = { art: clean, length: '', height: '' };
  if (clean === '') return out;
  const lowerText = clean.toLowerCase();
  let cmIndex = lowerText.indexOf('cm');
  if (cmIndex < 0) cmIndex = clean.length;
  let xIndex = -1;
  for (let i = cmIndex - 1; i >= 0; i--) if (lowerText[i] === 'x') { xIndex = i; break; }
  if (xIndex <= 0) return out;
  let leftStart = xIndex - 1;
  while (leftStart >= 0 && clean[leftStart].trim() === '') leftStart--;
  while (leftStart >= 0 && DIM_CHARS.has(clean[leftStart])) leftStart--;
  leftStart++;
  let rightEnd = xIndex + 1;
  while (rightEnd < cmIndex && clean[rightEnd].trim() === '') rightEnd++;
  const rightStart = rightEnd;
  while (rightEnd < cmIndex && DIM_CHARS.has(clean[rightEnd])) rightEnd++;
  if (leftStart >= xIndex || rightEnd <= xIndex + 1) return out;
  const length = dimensionDisplay(clean.slice(leftStart, xIndex));
  const height = dimensionDisplay(clean.slice(rightStart, rightEnd));
  if (length === '' || height === '') return out;
  let art = clean.slice(0, leftStart).trim();
  if (art === '') art = clean;
  const suffixStart = cmIndex + 2;
  if (suffixStart < clean.length) {
    let suffix = clean.slice(suffixStart).trim();
    while (suffix.startsWith(',')) suffix = suffix.slice(1).trim();
    if (suffix !== '') art = `${art}, ${suffix}`;
  }
  return { art, length, height };
}

/** Window1.RequiredItemIsMortar */
export function isMortar(name, type) {
  const m = String(name ?? '').trim().toLowerCase();
  const t = String(type ?? '').trim().toLowerCase();
  return m.includes('mörtel') || m.includes('moertel') || t.includes('mörtel') || t.includes('moertel');
}

/** Webermur 950/920: 1 Sack à 25 kg ergibt ca. 15.5 l Frischmörtel (Window1.WeberMortarBagYieldLiters) */
export const BAG_YIELD_LITERS = 15.5;

/** Window1.RequiredMortarBagText → Anzahl Säcke (0 = keine Angabe) */
export function mortarBags(name, type, quantityText) {
  if (!isMortar(name, type)) return 0;
  const m = /^\s*[+-]?(\d+\.?\d*|\.\d+)/.exec(String(quantityText ?? '').replace(/,/g, '.'));
  const liters = m ? Number(m[0]) : 0;
  if (!(liters > 0)) return 0;
  return Math.ceil(liters / BAG_YIELD_LITERS);
}

const lower = (s) => String(s ?? '').trim().toLowerCase();
export const isErrorItem = (type) => lower(type) === 'fehler' || lower(type) === 'konflikt';
export const isWarningItem = (type) => lower(type) === 'warnung';

/** Zeilen der Bedarfsliste und Zustand des Ergebnisses. */
export function requiredRows(result) {
  const rows = [];
  const problems = [];
  const warnings = [];
  for (const [name, type, qty, info] of result.Items) {
    if (isErrorItem(type)) problems.push({ name, type, info: String(info ?? '').trim() });
    else if (isWarningItem(type)) warnings.push({ name, type, info: String(info ?? '').trim() });
    const cols = typeColumns(type);
    rows.push({ name, type, art: cols.art, qty, length: cols.length, height: cols.height, bags: mortarBags(name, type, qty), info: String(info ?? '').trim(), error: isErrorItem(type), warning: isWarningItem(type) });
  }
  const cancelled = String(result.StatusText ?? '').trim().toLowerCase().startsWith('hintergrundberechnung abgebrochen');
  return { rows, problems, warnings, cancelled, valid: problems.length === 0 && !cancelled };
}
