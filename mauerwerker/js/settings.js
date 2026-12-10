// Einstellungen der Berechnung und Aufbau der Engine-Anfrage, wie Window1 der Desktop-App (Getter der Controls und
// des Fensters «Optionen»). Vorbild 1:1: tests/harness/Runner/UiState.cs und RequestBuilder.cs, die den Request der
// Desktop-App für die .NET-Tests nachbauen. Werte 0 bei den Feineinstellungen heissen «nicht gesetzt» → Standard.
import { materialSnapshot, numberOrFallback, positiveNumber, typeMatches } from './catalog.js';

export const PROFILE_NAMES = ['Ausgewogen', 'Wenig Zuschnitt', 'Schöne Fugen', 'Bester Verband'];
/** Window1.WallThicknessPopup: 0 = Auto */
export const WALL_THICKNESS_MM = [0, 75, 100, 115, 120, 125, 145, 150, 175, 180, 200, 250];
/** Anzeige dazu (Window1.WallThicknessPopup, InitialValue) */
export const WALL_THICKNESS_TEXT = ['Auto', '7.5 cm', '10 cm', '11.5 cm', '12 cm', '12.5 cm', '14.5 cm', '15 cm', '17.5 cm', '18 cm', '20 cm', '25 cm'];

export const FINE_KEYS = [
  'normalJointMinMm', 'normalJointTargetMm', 'normalJointMaxMm',
  'boundaryJointLeftMaxMm', 'boundaryJointRightMaxMm', 'boundaryJointBottomMaxMm', 'boundaryJointTopMaxMm',
  'topFillJointMinMm', 'topFillJointTargetMm', 'topFillJointMaxMm', 'lintelJointMaxMm',
];

export function defaultSettings() {
  return {
    wallThicknessMm: 0,
    wallThicknessStrict: true,
    profile: 'Ausgewogen',
    firstCourseHalf: false,
    firstCourseHalfSide: 'links',
    perfectBond: false,
    compensationBottom: false,
    boundaryLeft: true,
    boundaryRight: true,
    boundaryBottom: true,
    topFill: false,
    showOpeningMarkers: false,
    fine: Object.fromEntries(FINE_KEYS.map((k) => [k, 0])),
  };
}

const max = (a, b) => (a > b ? a : b);
const min = (a, b) => (a < b ? a : b);

/** Getter von Window1 (UiState.cs, Getter-Version 2). */
export function joints(s) {
  const f = s.fine || {};
  const normalMin = f.normalJointMinMm > 0 ? min(max(f.normalJointMinMm, 8), 30) : 8;
  const normalMax = max(min(f.normalJointMaxMm > 0 ? f.normalJointMaxMm : 15, 30), normalMin);
  const normalTarget = min(max(f.normalJointTargetMm > 0 ? f.normalJointTargetMm : 10, normalMin), max(normalMax, normalMin));
  const cfgLeft = f.boundaryJointLeftMaxMm > 0 ? f.boundaryJointLeftMaxMm : 20;
  const cfgRight = f.boundaryJointRightMaxMm > 0 ? f.boundaryJointRightMaxMm : 20;
  const cfgBottom = f.boundaryJointBottomMaxMm > 0 ? f.boundaryJointBottomMaxMm : 20;
  const cfgTop = f.boundaryJointTopMaxMm > 0 ? f.boundaryJointTopMaxMm : 30;
  const left = s.boundaryLeft ? cfgLeft : 0;
  const right = s.boundaryRight ? cfgRight : 0;
  const bottom = s.boundaryBottom ? cfgBottom : 0;
  const top = s.topFill ? cfgTop : 0;
  const topFillMax = max(f.topFillJointMaxMm > 0 ? f.topFillJointMaxMm : 30, 0);
  const topFillMin = min(f.topFillJointMinMm > 0 ? f.topFillJointMinMm : 15, topFillMax);
  const topFillTarget = min(max(f.topFillJointTargetMm > 0 ? f.topFillJointTargetMm : 20, topFillMin), max(topFillMax, topFillMin));
  // Window1.UiFixLintelJointMaxMm: Standard 30, nie unter dem Normalfugen-Minimum/-Maximum, nie über 30
  let lintel = f.lintelJointMaxMm > 0 ? f.lintelJointMaxMm : 30;
  lintel = max(min(lintel, 30), normalMin);
  lintel = min(max(lintel, normalMax), 30);
  return {
    normalMin, normalTarget, normalMax,
    cfgLeft, cfgRight, cfgBottom, cfgTop,
    left, right, bottom, top,
    adjustedMax: max(max(left, right), max(bottom, top)),
    topFillMin, topFillTarget, topFillMax,
    lintel,
  };
}

export const profileName = (s) => (PROFILE_NAMES.includes(s.profile) ? s.profile : PROFILE_NAMES[0]);
export const wallThickness = (s) => (WALL_THICKNESS_MM.includes(Number(s.wallThicknessMm)) ? Number(s.wallThicknessMm) : 0);

/** Window1.RestrictMaterialsToWallThickness / MaterialAllowedByWallThickness */
export function materialAllowedByWallThickness(s, widthText) {
  const selected = wallThickness(s);
  if (!(s.wallThicknessStrict && selected > 0)) return true;
  const widthMm = positiveNumber(widthText, 0);
  if (widthMm <= 0) return false;
  return Math.abs(widthMm - selected) <= 1;
}

/** Window1.ApplyWallThicknessMaterialSelection: Wahl der Wandstärke setzt die Häkchen nach Breite (Auto: alle an). */
export function applyWallThicknessSelection(s, materials) {
  const selected = wallThickness(s);
  for (const row of materials) {
    if (selected <= 0) row.active = true;
    else {
      const w = positiveNumber(row.widthMm, 0);
      row.active = w > 0 && Math.abs(w - selected) <= 1;
    }
  }
}

export const isWallKind = (k) => ['wand', 'wall', 'aussenform', 'außenform'].includes(String(k ?? '').trim().toLowerCase());
export const isOpeningKind = (k) => ['öffnung', 'oeffnung', 'offnung', 'opening'].includes(String(k ?? '').trim().toLowerCase());
export const isAutoMaterial = (v) => ['', 'auto'].includes(String(v ?? '').trim().toLowerCase());

/** Geometriezeile → MasonryGeometrySnapshot (Window1.CellNumber / CellPositiveNumber) */
export function geometrySnapshot(row, index) {
  return {
    RowIndex: index,
    Kind: row.kind ?? '',
    MaterialName: row.material ?? '',
    XM: numberOrFallback(row.x, 0),
    YM: numberOrFallback(row.y, 0),
    WidthM: positiveNumber(row.width, 0),
    HeightM: positiveNumber(row.height, 0),
  };
}

/** Window1.BuildCalculationRequest (Runner RequestBuilder.Build): einfache Daten für engine/api.js */
export function buildRequestData(project, requestId = 1, { withoutOpenings = false } = {}) {
  const s = project.settings;
  const j = joints(s);
  const options = {
    CalculationProfileName: profileName(s),
    WallThicknessMm: wallThickness(s),
    WallThicknessStrict: !!s.wallThicknessStrict,
    AdjustJoints: true,
    CompensationBottom: !!s.compensationBottom,
    TopFillJoint: !!s.topFill,
    FirstCourseHalf: !!s.firstCourseHalf,
    FirstCourseHalfSide: s.firstCourseHalfSide === 'rechts' ? 'rechts' : 'links',
    PerfectBond: !!s.perfectBond,
    NormalJointMinMm: j.normalMin,
    NormalJointTargetMm: j.normalTarget,
    NormalJointMaxMm: j.normalMax,
    AdjustedJointMaxMm: j.adjustedMax,
    LintelJointMaxMm: j.lintel,
    BoundaryJointLeftMaxMm: j.left,
    BoundaryJointRightMaxMm: j.right,
    BoundaryJointBottomMaxMm: j.bottom,
    BoundaryJointTopMaxMm: j.top,
    TopFillJointMinMm: j.topFillMin,
    TopFillJointTargetMm: j.topFillTarget,
    TopFillJointMaxMm: j.topFillMax,
    ShowOpeningMarkers: !!s.showOpeningMarkers,
  };
  const geometry = [];
  project.geometry.forEach((row, index) => {
    // Window1.UiFixDebugOpeningFreePlan: Öffnungen weg, die Wände behalten ihre Zeilennummer
    if (withoutOpenings && isOpeningKind(row.kind)) return;
    geometry.push(geometrySnapshot(row, index));
  });
  return { RequestId: requestId, Options: options, Materials: project.materials.map(materialSnapshot), Geometry: geometry };
}

/** Zusammenfassung der Einstellungen (Ausdruck, Kopf der Karte). */
export function settingsSummary(s) {
  const j = joints(s);
  return { profile: profileName(s), thickness: wallThickness(s), joints: j };
}

/** Stürze, die für eine Öffnung in Frage kommen (Window1-Snap: aktive Stürze passender Breite). */
export function lintelRows(project, requiredWidthMm) {
  return project.materials.filter((row) => row.active && typeMatches(row.type, 'Sturz') && materialAllowedByWallThickness(project.settings, row.widthMm)
    && (requiredWidthMm <= 0 || Math.abs(positiveNumber(row.widthMm, 0) - requiredWidthMm) <= 1));
}

/** Prüft die Feineinstellungen wie der Dialog der Desktop-App: Fehlertexte (leer = gültig). */
export function validateFine(fine) {
  const errors = [];
  const v = (k) => Number(fine[k]);
  for (const k of FINE_KEYS) {
    if (!(Number.isFinite(v(k)) && v(k) > 0)) errors.push({ key: k, text: 'Bitte eine Zahl grösser als 0 eingeben.' });
  }
  if (errors.length) return errors;
  if (v('normalJointMinMm') < 8 || v('normalJointMaxMm') > 30) errors.push({ key: 'normalJointMinMm', text: 'Normalfugen bleiben zwischen 8 und 30 mm.' });
  if (v('normalJointMinMm') > v('normalJointMaxMm')) errors.push({ key: 'normalJointMaxMm', text: 'Minimum über Maximum.' });
  if (v('normalJointTargetMm') < v('normalJointMinMm') || v('normalJointTargetMm') > v('normalJointMaxMm')) errors.push({ key: 'normalJointTargetMm', text: 'Soll ausserhalb von Minimum bis Maximum.' });
  if (v('topFillJointMinMm') > v('topFillJointMaxMm')) errors.push({ key: 'topFillJointMaxMm', text: 'Minimum über Maximum.' });
  if (v('topFillJointTargetMm') < v('topFillJointMinMm') || v('topFillJointTargetMm') > v('topFillJointMaxMm')) errors.push({ key: 'topFillJointTargetMm', text: 'Soll ausserhalb von Minimum bis Maximum.' });
  if (v('boundaryJointTopMaxMm') < v('topFillJointMinMm')) errors.push({ key: 'boundaryJointTopMaxMm', text: 'Randfuge oben max liegt unter dem Minimum der Deckenfuge.' });
  if (v('lintelJointMaxMm') > 30) errors.push({ key: 'lintelJointMaxMm', text: 'Sturzfuge höchstens 30 mm.' });
  return errors;
}

/** Feineinstellungen mit den wirksamen Werten (für den Dialog und die Projektdatei). */
export function effectiveFine(s) {
  const j = joints(s);
  return {
    normalJointMinMm: j.normalMin, normalJointTargetMm: j.normalTarget, normalJointMaxMm: j.normalMax,
    boundaryJointLeftMaxMm: j.cfgLeft, boundaryJointRightMaxMm: j.cfgRight, boundaryJointBottomMaxMm: j.cfgBottom, boundaryJointTopMaxMm: j.cfgTop,
    topFillJointMinMm: j.topFillMin, topFillJointTargetMm: j.topFillTarget, topFillJointMaxMm: j.topFillMax,
    lintelJointMaxMm: s.fine && s.fine.lintelJointMaxMm > 0 ? Math.min(Math.max(s.fine.lintelJointMaxMm, j.normalMin), 30) : 30,
  };
}
