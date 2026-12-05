// TrigoBro Web – Oberfläche. Port von MainWindow.xojo_window (TrigoBro 15.3.0, mit den Fixes vom 24.11.2026).
//
// Aufbau:
//   MainWindow   die Logik des Desktop-Fensters: Eingaben lesen und prüfen, grau ergänzte Direktwerte,
//                Berechnen, Lösung 1/2, Hinweise zur Eingabe, Fehlerseite. Methoden heissen wie im Desktop
//                (ReadNonNegativeInput → readNonNegativeInput …), damit man beide nebeneinander lesen kann.
//                Ohne DOM: die Felder stehen in this.texts, alles Sichtbare geht über this.view.
//   NullView     Ansicht ohne Browser (Node-Tests, js/tests-ui.js)
//   DOM-Teil     init(): Kopfzeile, Eingabekarten, Skizze, Karten, Speichern/Öffnen/Link/Zuletzt/↶↷, Sprache.
//
// Abweichungen vom Desktop (bewusst, nur Bedienung im Browser):
// - Einheitenwechsel eines Winkels rechnet wie eine Anzeigeeinstellung nur neu, wenn schon eine Rechnung zu sehen
//   ist (RecalculateKeepingSolution statt Calculate) – sonst stünde nach dem Wechsel der Einheit eines leeren
//   Formulars eine Fehlerseite da.
// - Hover über einem Eingabefeld hebt hervor, scrollt aber nicht (die Seite würde sonst unter der Maus springen);
//   gescrollt wird beim Fokus, wie im Desktop beim Anklicken.
// - Nach einer Änderung der Eingabe bleibt die letzte Ausgabe stehen (wie Desktop), ist aber als „veraltet“ markiert.
// - Jede Änderung einer Eingabe leert zuerst die grauen Werte der letzten Lösung (clearAutoFilledInputTexts), erst
//   danach kommen die Direktwerte. Im Desktop blieben sie bis zur nächsten Rechnung stehen und passten dann nicht
//   mehr zur Eingabe (3/4/5 rechnen, c auf 6: α, β, γ, R zeigten noch die alten Werte).
// - Dezimalstellen formatieren auch eine angezeigte Direktwert-Vorschau neu (refreshPreviewOutput).
import { solve } from './trig-core.js';
import { parseAngleText, parseNumberText, toRadians, fromRadians, displayName, shortSymbol, formatMeasure } from './angle.js';
import {
  circleArea, circleCircumference, piValue, radiusFromCircleArea, radiusFromCircleCircumference, relativeTolerance, triangleArea, cstr,
} from './trig-math.js';
import {
  setLanguage, currentLanguage, isUsingSystemLanguage, t, text, auto, languageDisplayName, onLanguageChange,
} from './i18n.js';
// Sprache der gemeinsamen Module (shared/i18n.js) folgt der von TrigoBro – vor dem eigenen Zuhörer auf Sprachwechsel
import './shared-lang.js';
import { renderOutput, sideTex, solutionMenuItemText, stripErrorPrefix } from './solution.js';
import { EXAMPLES, exampleById, emptyModel } from './examples.js';
import { renderTriangleSvg, bindFigureInteractions, zoomAt, stepFontSize, canvasHoverKey } from './figure.js';
import { initConverter, refreshConverter } from './converter.js';
import { enhanceSteps, resetSteps } from '../shared/step-list.js';
import { initZoom, initModeSwitch } from '../shared/ui-prefs.js';
import { escapeHtml } from '../shared/format.js';
import { tr as sharedTr } from '../shared/i18n.js';

// ---------- Felder (AllInputFields, Reihenfolge wie Desktop) ----------
// c: Schlüssel der Grösse (data-c, Farbe), hover: Schlüssel der Skizze (SetCanvasHoverKey), htmlKey: Schlüssel im
// Lösungsweg, next: Feld nach Enter (NumericInputKeyDown), circle: [inCircle, sourceKind] (MarkCircleInputChanged)
export const FIELDS = [
  { name: 'InputSideA', c: 'a', hover: 'a', next: 'InputSideB' },
  { name: 'InputSideB', c: 'b', hover: 'b', next: 'InputSideC' },
  { name: 'InputSideC', c: 'c', hover: 'c', next: 'InputAngleAlpha' },
  { name: 'InputAngleAlpha', c: 'alpha', hover: 'alpha', next: 'InputAngleBeta', angle: 'alpha' },
  { name: 'InputAngleBeta', c: 'beta', hover: 'beta', next: 'InputAngleGamma', angle: 'beta' },
  { name: 'InputAngleGamma', c: 'gamma', hover: 'gamma', next: 'InputHeightA', angle: 'gamma' },
  { name: 'InputHeightA', c: 'heightA', hover: 'heightA', next: 'InputHeightB' },
  { name: 'InputHeightB', c: 'heightB', hover: 'heightB', next: 'InputHeightC' },
  { name: 'InputHeightC', c: 'heightC', hover: 'heightC', next: 'InputArea' },
  { name: 'InputArea', c: 'area', hover: 'area', next: 'InputPerimeter' },
  { name: 'InputPerimeter', c: 'perimeter', hover: 'perimeter', htmlKey: 'perimeter', next: 'InputSemiperimeter' },
  { name: 'InputSemiperimeter', c: 'semiperimeter', hover: 'perimeter', htmlKey: 'semiperimeter', next: 'InputInradius' },
  { name: 'InputInradius', c: 'inradius', hover: 'incircle', htmlKey: 'inradius', next: 'InputIncircleDiameter', circle: [true, 'r'] },
  { name: 'InputCircumradius', c: 'circumradius', hover: 'circumcircle', htmlKey: 'circumradius', next: 'InputCircumcircleDiameter', circle: [false, 'R'] },
  { name: 'InputIncircleDiameter', c: 'incircleDiameter', hover: 'incircle', htmlKey: 'incircleDiameter', next: 'InputIncircleCircumference', circle: [true, 'd'] },
  { name: 'InputCircumcircleDiameter', c: 'circumcircleDiameter', hover: 'circumcircle', htmlKey: 'circumcircleDiameter', next: 'InputCircumcircleCircumference', circle: [false, 'd'] },
  { name: 'InputIncircleCircumference', c: 'incircleCircumference', hover: 'incircle', htmlKey: 'incircleCircumference', next: 'InputIncircleArea', circle: [true, 'u'] },
  { name: 'InputCircumcircleCircumference', c: 'circumcircleCircumference', hover: 'circumcircle', htmlKey: 'circumcircleCircumference', next: 'InputCircumcircleArea', circle: [false, 'u'] },
  { name: 'InputIncircleArea', c: 'incircleArea', hover: 'incircle', htmlKey: 'incircleArea', next: 'InputCircumradius', circle: [true, 'f'] },
  { name: 'InputCircumcircleArea', c: 'circumcircleArea', hover: 'circumcircle', htmlKey: 'circumcircleArea', next: 'InputSideA', circle: [false, 'f'] },
];
const FIELD = Object.fromEntries(FIELDS.map((f) => [f.name, f]));
const FIELD_NAMES = FIELDS.map((f) => f.name);
const ANGLE_FIELD = { alpha: 'InputAngleAlpha', beta: 'InputAngleBeta', gamma: 'InputAngleGamma' };
const ANGLE_LABEL = { alpha: 'Alpha', beta: 'Beta', gamma: 'Gamma' };
// Lösungsweg-Schlüssel → Skizze und Eingabefelder (für Hover aus Lösungsweg und Skizze)
const KEY_TARGETS = {
  a: ['a', ['InputSideA']], b: ['b', ['InputSideB']], c: ['c', ['InputSideC']],
  alpha: ['alpha', ['InputAngleAlpha']], beta: ['beta', ['InputAngleBeta']], gamma: ['gamma', ['InputAngleGamma']],
  heightA: ['heightA', ['InputHeightA']], heightB: ['heightB', ['InputHeightB']], heightC: ['heightC', ['InputHeightC']],
  area: ['area', ['InputArea']], perimeter: ['perimeter', ['InputPerimeter']], semiperimeter: ['perimeter', ['InputSemiperimeter']],
  inradius: ['incircle', ['InputInradius']], incircleDiameter: ['incircle', ['InputIncircleDiameter']],
  incircleCircumference: ['incircle', ['InputIncircleCircumference']], incircleArea: ['incircle', ['InputIncircleArea']],
  incircle: ['incircle', ['InputInradius', 'InputIncircleDiameter', 'InputIncircleCircumference', 'InputIncircleArea']],
  circumradius: ['circumcircle', ['InputCircumradius']], circumcircleDiameter: ['circumcircle', ['InputCircumcircleDiameter']],
  circumcircleCircumference: ['circumcircle', ['InputCircumcircleCircumference']], circumcircleArea: ['circumcircle', ['InputCircumcircleArea']],
  circumcircle: ['circumcircle', ['InputCircumradius', 'InputCircumcircleDiameter', 'InputCircumcircleCircumference', 'InputCircumcircleArea']],
};
// Formelzeichen der Felder (Liste „Zuletzt“). Tiefgestellt nur, wo Unicode es für die ganze Gruppe hat (ᵢ, ᵤ);
// für b und c gibt es kein tiefgestelltes Zeichen, darum die Höhen einheitlich als h(a), h(b), h(c)
const SYMBOL = {
  alpha: 'α', beta: 'β', gamma: 'γ', heightA: 'h(a)', heightB: 'h(b)', heightC: 'h(c)', area: 'F', perimeter: 'U', semiperimeter: 's',
  inradius: 'r', incircleDiameter: 'dᵢ', incircleCircumference: 'Uᵢ', incircleArea: 'Fᵢ',
  circumradius: 'R', circumcircleDiameter: 'dᵤ', circumcircleCircumference: 'Uᵤ', circumcircleArea: 'Fᵤ',
};
export const ANGLE_UNITS = ['Gon', 'Grad', 'Radiant', 'Umdrehung', 'Bogenminute', 'Bogensekunde', 'NATO Mil', 'Sowjetischer Mil'];

// InputNumberText: bis 14 Nachkommastellen, immer Punkt, ohne Nullen am Ende
export function inputNumberText(value) {
  let v = Number(value);
  if (!Number.isFinite(v)) return '';
  if (Math.abs(v) < 0.0000000000005) v = 0;
  let textValue = Math.abs(v).toFixed(14);
  if (textValue.includes('.')) textValue = textValue.replace(/0+$/, '').replace(/\.$/, '');
  return v < 0 ? `-${textValue}` : textValue;
}

// Anzeige eines grau ergänzten Felds (Lösungs- und Direktwerte): auf die gewählten Dezimalstellen gerundet, ohne
// Tausender-Apostroph. Nur die Anzeige im Browser: Das Modell (MainWindow.texts) behält den vollen Wert mit
// 14 Stellen wie der Desktop, und das Einlesen überspringt graue Felder ohnehin (ReadNonNegativeInput,
// ReadAngleInput) – so kommt kein Rundungsfehler in eine Rechnung, in den Speicher oder in einen Link.
export function autoFieldDisplayText(fullText, decimals) {
  const raw = String(fullText ?? '').trim();
  const value = Number(raw);
  if (!raw || !Number.isFinite(value)) return String(fullText ?? '');
  const d = Number.isInteger(decimals) && decimals >= 0 ? decimals : 3;
  return formatMeasure(value, d).replace(/'/g, '');
}

const inputTolerance = (reference) => relativeTolerance(reference);
const record = (title, symbolicFormula, substitutedFormula, detail = '') => ({ title, detail, symbolicFormula, substitutedFormula });
const emptyGiven = () => ({
  a: 0, b: 0, c: 0, alpha: 0, beta: 0, gamma: 0, heightA: 0, heightB: 0, heightC: 0, area: 0, perimeter: 0, semiperimeter: 0,
  inradius: 0, circumradius: 0, inradiusSourceKind: '', inradiusSourceValue: 0, circumradiusSourceKind: '', circumradiusSourceValue: 0,
});

// Ansicht ohne Browser: merkt sich nur, was gezeigt würde
export class NullView {
  setFieldText() {}
  setFieldVisual() {}
  setFieldReadOnly() {}
  setUnit() {}
  setUnitEnabled() {}
  setChecked() {}
  setStatus(textValue, level) { this.status = { text: textValue, level }; }
  showOutput(output, ctx) { this.output = output; this.ctx = ctx; }
  markOutputStale() {}
  refreshCanvas() {}
  refreshSolutionMenu() {}
  showHtmlTarget() {}
  clearHtmlTarget() {}
}

// ======================================================================================================
// MainWindow
// ======================================================================================================

export class MainWindow {
  constructor(view = new NullView()) {
    this.view = view;
    this.texts = Object.fromEntries(FIELD_NAMES.map((name) => [name, '']));
    this.autoFilledInputFieldNames = [];
    this.solutionFilledFieldNames = [];
    this.marks = {}; // Feld → 'invalid' (HighlightConflict) | 'suggest' (HighlightIfEmpty)
    this.readOnly = {};
    this.units = { alpha: 'Grad', beta: 'Grad', gamma: 'Grad' };
    this.lastAngleUnit = { ...this.units };
    this.checkRightTriangle = false;
    this.checkCoreTriangleOnly = false;
    this.dezimalstellen = 3;
    this.lastOutputFromCalculation = false;
    this.currentSolution = null;
    this.primarySolution = null;
    this.currentParseLog = '';
    this.given = emptyGiven();
    this.manualPerimeterSourceKind = '';
    this.manualPerimeterSourceValue = 0;
    this.manualInradiusSourceKind = '';
    this.manualInradiusSourceValue = 0;
    this.manualCircumradiusSourceKind = '';
    this.manualCircumradiusSourceValue = 0;
    this.activeInputHoverKey = '';
    this.activeInputHoverSource = '';
    this.activeInputHoverHtmlKey = '';
    this.canvasHoverKey = '';
    this.canvasHoverSource = '';
    this.pendingCanvasHoverKey = '';
    this.pendingCanvasHoverSource = '';
    this.pendingCanvasHoverHtmlKey = '';
    this.status = { text: '', level: 'info' };
    this.lastDirectValues = {};
    this.reformattingPreview = false;
    this.output = { kind: 'ready' };
    this.outputCtx = this.outputContext();
    this.outputStale = false;
  }

  // ---------- Feldzugriff ----------

  fieldText(name) { return String(this.texts[name] ?? ''); }

  setFieldText(name, value) {
    this.texts[name] = String(value ?? '');
    this.view.setFieldText(name, this.texts[name]);
  }

  refreshFieldVisual(name) {
    this.view.setFieldVisual(name, { auto: this.isAutoFilledInputField(name), mark: this.marks[name] || '' });
  }

  allInputFields() { return FIELD_NAMES; }
  angleInputFields() { return ['InputAngleAlpha', 'InputAngleBeta', 'InputAngleGamma']; }
  sideInputFields() { return ['InputSideA', 'InputSideB', 'InputSideC']; }
  heightInputFields() { return ['InputHeightA', 'InputHeightB', 'InputHeightC']; }
  incircleInputFields() { return ['InputInradius', 'InputIncircleDiameter', 'InputIncircleCircumference', 'InputIncircleArea']; }
  circumcircleInputFields() { return ['InputCircumradius', 'InputCircumcircleDiameter', 'InputCircumcircleCircumference', 'InputCircumcircleArea']; }
  supplementalInputFields() {
    return ['InputHeightA', 'InputHeightB', 'InputHeightC', 'InputArea', 'InputPerimeter', 'InputSemiperimeter', 'InputInradius', 'InputCircumradius',
      'InputIncircleDiameter', 'InputCircumcircleDiameter', 'InputIncircleCircumference', 'InputCircumcircleCircumference', 'InputIncircleArea', 'InputCircumcircleArea'];
  }
  requiredAngleInputFields() {
    return this.checkRightTriangle ? ['InputAngleAlpha', 'InputAngleBeta'] : this.angleInputFields();
  }

  // ---------- Zahlen und Winkel ----------

  angleInputText(value, angle) { return inputNumberText(fromRadians(value, this.units[angle])); }
  sideTex(value) { return sideTex(value, this.dezimalstellen); }
  selectedAngleUnitSymbol(angle) { return shortSymbol(this.units[angle]); }

  isAutoFilledInputField(name) { return this.autoFilledInputFieldNames.includes(name); }

  hasInput(name) {
    if (this.isAutoFilledInputField(name)) return false;
    return this.fieldText(name).trim() !== '';
  }

  countFilledInputs(names) { return names.filter((name) => this.hasInput(name)).length; }

  // PositiveFieldValue: { ok, value } – value ist der gelesene Wert (auch ≤ 0), 0 ohne gültige Zahl
  positiveFieldValue(name) {
    const fieldValue = this.fieldText(name).trim();
    if (!fieldValue) return { ok: false, value: 0 };
    const parsed = parseNumberText(fieldValue);
    if (parsed === null) return { ok: false, value: 0 };
    return { ok: parsed > 0, value: parsed };
  }

  positiveManualFieldValue(name) {
    if (this.isAutoFilledInputField(name)) return { ok: false, value: 0 };
    return this.positiveFieldValue(name);
  }

  // ---------- Eingaben lesen (ReadNonNegativeInput, ReadAngleInput, SetNormalizedInput) ----------

  readNonNegativeInput(name, label) {
    const result = { ok: true, value: 0, error: '' };
    if (this.isAutoFilledInputField(name)) return result;
    const fieldValue = this.fieldText(name).trim();
    if (!fieldValue) return result;
    const parsed = parseNumberText(fieldValue);
    if (parsed === null) return { ok: false, value: 0, error: `Fehler: Angabe ${label} ist kein gültiger Zahlenwert.` };
    if (parsed < 0) return { ok: false, value: parsed, error: `Fehler: Angabe ${label} darf nicht negativ sein.` };
    // Nur Web (Prüfrunde 05.12., TB-15): eine getippte 0 ist ein Fehler im Feld, nicht „zu wenig Angaben“
    if (parsed === 0) return { ok: false, value: 0, error: `Fehler: Angabe ${label} muss grösser als 0 sein.` };
    return { ok: true, value: parsed, error: '' };
  }

  angleParseLogShouldBeShown(angle, localLog) {
    const log = String(localLog ?? '').trim();
    if (!log) return false;
    if (this.units[angle] === 'Grad' && log.startsWith('Dezimalwert direkt aus Eingabe:')) return false;
    return true;
  }

  // ReadAngleInput: { ok, radians, parseLog, error }; parseLog wird fortgeschrieben
  readAngleInput(angle, label, parseLog) {
    const name = ANGLE_FIELD[angle];
    if (this.isAutoFilledInputField(name)) return { ok: true, radians: 0, parseLog, error: '' };
    const parsed = parseAngleText(this.fieldText(name), this.units[angle]);
    const localLog = Array.isArray(parsed.steps) ? parsed.steps.join('\n') : String(parsed.steps ?? '');
    if (!parsed.ok) return { ok: false, radians: 0, parseLog: localLog, error: `Fehler: Winkel ${label} ist ungültig. ${parsed.error}` };
    if (parsed.value === 0 && this.fieldText(name).trim() !== '') {
      return { ok: false, radians: 0, parseLog: '', error: `Fehler: Winkel ${label} muss grösser als 0 sein.` };
    }
    let log = parseLog;
    if (this.fieldText(name).trim() !== '' && this.angleParseLogShouldBeShown(angle, localLog)) {
      if (log.trim()) log += '\n';
      log += `${label}:\n${localLog}`;
    }
    return { ok: true, radians: toRadians(parsed.value, this.units[angle]), parseLog: log, error: '' };
  }

  // SetNormalizedInput: { ok, value, error }
  setNormalizedInput(targetValue, newValue, sourceName, targetName) {
    if (!(newValue > 0)) return { ok: true, value: targetValue, error: '' };
    if (targetValue > 0 && Math.abs(targetValue - newValue) > inputTolerance(Math.max(targetValue, newValue))) {
      return { ok: false, value: targetValue, error: `Fehler: ${sourceName} passt nicht zum bereits eingegebenen Wert ${targetName}.` };
    }
    return { ok: true, value: newValue, error: '' };
  }

  circleRadiusFromInputValue(sourceValue, sourceKind) {
    switch (sourceKind) {
      case 'r': case 'R': return sourceValue;
      case 'd': return sourceValue / 2;
      case 'u': return radiusFromCircleCircumference(sourceValue);
      case 'f': return radiusFromCircleArea(sourceValue);
      default: return 0;
    }
  }

  // Liest alle Felder wie CalculateWithTriangleSolver. { ok: false, error, badField, parseLog } oder
  // { ok: true, input (für solve), given (CurrentGiven*), parseLog }
  readCalculationInputs() {
    const read = {};
    const order = [
      ['InputSideA', 'a', 'a'], ['InputSideB', 'b', 'b'], ['InputSideC', 'c', 'c'],
      ['InputHeightA', 'heightA', 'Höhe zu a'], ['InputHeightB', 'heightB', 'Höhe zu b'], ['InputHeightC', 'heightC', 'Höhe zu c'],
      ['InputArea', 'area', 'F'], ['InputPerimeter', 'perimeter', 'U'], ['InputSemiperimeter', 'semiperimeter', 's'],
    ];
    const fail = (error, badField, parseLog = '') => ({ ok: false, error, badField, parseLog });
    for (const [name, key, label] of order) {
      const r = this.readNonNegativeInput(name, label);
      if (!r.ok) return fail(r.error, name);
      read[key] = r.value;
    }
    let inradiusInput = 0;
    let circumradiusInput = 0;
    let inradiusSourceKind = '';
    let inradiusSourceValue = 0;
    let circumradiusSourceKind = '';
    let circumradiusSourceValue = 0;
    let r = this.readNonNegativeInput('InputInradius', 'r');
    if (!r.ok) return fail(r.error, 'InputInradius');
    inradiusInput = r.value;
    if (inradiusInput > 0) { inradiusSourceKind = 'r'; inradiusSourceValue = inradiusInput; }
    r = this.readNonNegativeInput('InputCircumradius', 'R');
    if (!r.ok) return fail(r.error, 'InputCircumradius');
    circumradiusInput = r.value;
    if (circumradiusInput > 0) { circumradiusSourceKind = 'R'; circumradiusSourceValue = circumradiusInput; }

    const circles = [
      ['InputIncircleDiameter', 'dᵢ', true, (v) => v / 2, 'Inkreisdurchmesser dᵢ', 'd'],
      ['InputCircumcircleDiameter', 'dᵤ', false, (v) => v / 2, 'Umkreisdurchmesser dᵤ', 'd'],
      ['InputIncircleCircumference', 'Uᵢ', true, radiusFromCircleCircumference, 'Inkreisumfang Uᵢ', 'u'],
      ['InputCircumcircleCircumference', 'Uᵤ', false, radiusFromCircleCircumference, 'Umkreisumfang Uᵤ', 'u'],
      ['InputIncircleArea', 'Fᵢ', true, radiusFromCircleArea, 'Inkreisfläche Fᵢ', 'f'],
      ['InputCircumcircleArea', 'Fᵤ', false, radiusFromCircleArea, 'Umkreisfläche Fᵤ', 'f'],
    ];
    for (const [name, label, inCircle, toRadius, sourceName, kind] of circles) {
      r = this.readNonNegativeInput(name, label);
      if (!r.ok) return fail(r.error, name);
      const circleValue = r.value;
      if (circleValue > 0) {
        const normalized = inCircle
          ? this.setNormalizedInput(inradiusInput, toRadius(circleValue), sourceName, 'Inkreisradius r')
          : this.setNormalizedInput(circumradiusInput, toRadius(circleValue), sourceName, 'Umkreisradius R');
        if (!normalized.ok) return fail(normalized.error, name);
        if (inCircle) inradiusInput = normalized.value; else circumradiusInput = normalized.value;
        if (inCircle && !inradiusSourceKind) { inradiusSourceKind = kind; inradiusSourceValue = circleValue; }
        if (!inCircle && !circumradiusSourceKind) { circumradiusSourceKind = kind; circumradiusSourceValue = circleValue; }
      }
    }
    if (this.manualInradiusSourceKind && inradiusInput > 0) {
      inradiusSourceKind = this.manualInradiusSourceKind;
      inradiusSourceValue = this.manualInradiusSourceValue;
    }
    if (this.manualCircumradiusSourceKind && circumradiusInput > 0) {
      circumradiusSourceKind = this.manualCircumradiusSourceKind;
      circumradiusSourceValue = this.manualCircumradiusSourceValue;
    }
    let parseLog = '';
    const angles = {};
    for (const angle of ['alpha', 'beta', 'gamma']) {
      const a = this.readAngleInput(angle, ANGLE_LABEL[angle], parseLog);
      if (!a.ok) return fail(a.error, ANGLE_FIELD[angle], a.parseLog);
      parseLog = a.parseLog;
      angles[angle] = a.radians;
    }
    const given = {
      a: read.a, b: read.b, c: read.c, alpha: angles.alpha, beta: angles.beta, gamma: angles.gamma,
      heightA: read.heightA, heightB: read.heightB, heightC: read.heightC,
      area: read.area, perimeter: read.perimeter, semiperimeter: read.semiperimeter,
      inradius: inradiusInput, circumradius: circumradiusInput,
      inradiusSourceKind, inradiusSourceValue, circumradiusSourceKind, circumradiusSourceValue,
      // getippte Winkeltexte (für „Gegeben“: π/3 rad bleibt π/3 rad)
      alphaText: angles.alpha > 0 ? this.fieldText(ANGLE_FIELD.alpha).trim() : '',
      betaText: angles.beta > 0 ? this.fieldText(ANGLE_FIELD.beta).trim() : '',
      gammaText: angles.gamma > 0 ? this.fieldText(ANGLE_FIELD.gamma).trim() : '',
    };
    const input = {
      a: given.a, b: given.b, c: given.c, alpha: given.alpha, beta: given.beta, gamma: given.gamma,
      right: this.checkRightTriangle, decimals: this.dezimalstellen,
      heightA: given.heightA, heightB: given.heightB, heightC: given.heightC,
      area: given.area, perimeter: given.perimeter, semiperimeter: given.semiperimeter,
      inradius: given.inradius, circumradius: given.circumradius,
      // aus dᵢ, Uᵢ, Fᵢ bzw. dᵤ, Uᵤ, Fᵤ umgerechnet: im Lösungsweg gerundet statt „wie eingegeben“
      derived: [
        ...(inradiusSourceKind && inradiusSourceKind !== 'r' ? ['inradius'] : []),
        ...(circumradiusSourceKind && circumradiusSourceKind !== 'R' ? ['circumradius'] : []),
      ],
    };
    return { ok: true, input, given, parseLog };
  }

  // ---------- Berechnen ----------

  calculate() {
    // Die Ausgabe zeigt jetzt eine Rechnung (Ergebnis oder Fehlerseite); Anzeigeeinstellungen dürfen sie bis
    // zur nächsten Eingabe neu rechnen.
    this.lastOutputFromCalculation = true;
    this.calculateWithTriangleSolver();
  }

  recalculateKeepingSolution() {
    // Anzeigeeinstellungen machen aus einem leeren oder halb ausgefüllten Formular keine Fehlerseite und behalten
    // eine gewählte zweite SSA-Lösung. Eine Fehlerseite aus einer Rechnung wird für die neue Einstellung neu gezeigt.
    if (!this.currentSolution) {
      if (this.lastOutputFromCalculation) this.calculate();
      this.refreshCanvas();
      return;
    }
    const previousSolutionIndex = this.currentSolution.solutionIndex;
    this.calculate();
    if (previousSolutionIndex === 2 && this.currentSolution) this.selectSolutionIndex(2);
    this.refreshCanvas();
  }

  calculateWithTriangleSolver() {
    this.currentSolution = null;
    this.primarySolution = null;
    this.currentParseLog = '';
    this.refreshSolutionToolbarMenu();
    // Ein Lesefehler darf nicht die Angaben der vorigen Rechnung zeigen.
    this.clearCurrentGivenValues();
    if (this.checkCoreTriangleOnly) this.clearAutoFilledSupplementFields();

    const read = this.readCalculationInputs();
    if (!read.ok) {
      const message = read.parseLog && FIELD[read.badField] && FIELD[read.badField].angle ? `${read.error}\n${read.parseLog}` : read.error;
      this.showInputFailure(message, read.badField);
      this.refreshCanvas();
      return;
    }
    this.given = { ...read.given };

    let solution;
    try {
      solution = solve(read.input);
    } catch (error) {
      solution = { success: false, message: `Fehler: ${error && error.message ? error.message : error}`, steps: '', traceSteps: [] };
    }
    if (!solution || !solution.success) {
      this.clearAutoFilledInputTexts();
      this.resetInputFieldColors();
      this.applyFailureFieldHighlights(solution ? solution.message : '');
      if (this.showFailureSolutionOutput(solution)) this.setInputStatus(`Nicht lösbar: ${stripErrorPrefix(solution.message)}`, 'error');
      this.refreshCanvas();
      return;
    }
    this.applyTriangleSolution(solution, read.parseLog);
  }

  applyTriangleSolution(solution, parseLog) {
    if (solution) {
      if (solution.solutionIndex === 1) this.primarySolution = solution;
      else if (!this.primarySolution && solution.alternativeSolution) this.primarySolution = solution.alternativeSolution;
    }
    this.currentSolution = solution;
    this.currentParseLog = parseLog;
    this.writeSolutionToInputs(solution);
    const outputWasShown = this.showSolutionOutput(solution, parseLog);
    this.refreshSolutionToolbarMenu();
    this.refreshCanvas();
    if (outputWasShown) this.updateInputGuidance(false);
  }

  selectSolutionIndex(solutionIndex) {
    if (!this.currentSolution) return;
    let target = null;
    if (this.currentSolution.solutionIndex === solutionIndex) target = this.currentSolution;
    else if (this.currentSolution.alternativeSolution && this.currentSolution.alternativeSolution.solutionIndex === solutionIndex) {
      target = this.currentSolution.alternativeSolution;
    }
    if (!target) return;
    if (target === this.currentSolution) {
      this.refreshSolutionToolbarMenu();
      return;
    }
    this.applyTriangleSolution(target, this.currentParseLog);
  }

  refreshSolutionToolbarMenu() { this.view.refreshSolutionMenu(this.currentSolution); }

  refreshCanvas() { this.view.refreshCanvas(); }

  // ---------- Lösung in die Felder (WriteSolutionToInputs, Mark*OutputFieldsAuto) ----------

  writeSolutionToInputs(solution) {
    // Abweichung: ein von Hand getippter Wert bleibt immer stehen (sonst würde aus „60“ z. B. „59.99999999999999“,
    // aus „π/3“ eine lange Dezimalzahl, und eine numerische Lösung könnte die Eingaben still „korrigieren“ –
    // Prüfrunde 05.12., TB-1). Weicht die Lösung von einer Eingabe ab, meldet das der Rechenkern als Widerspruch.
    // Alles andere wie im Desktop.
    const set = (name, value) => {
      const typed = this.fieldText(name).trim();
      if (typed && !this.isAutoFilledInputField(name)) {
        const field = FIELD[name];
        const parsed = field && field.angle ? parseAngleText(typed, this.units[field.angle]) : { ok: true, value: parseNumberText(typed) };
        if (parsed.ok && Number.isFinite(parsed.value) && parsed.value > 0) return;
      }
      this.setFieldText(name, value);
    };
    if (this.checkCoreTriangleOnly) {
      this.clearAutoFilledSupplementFields();
      set('InputSideA', inputNumberText(solution.a));
      set('InputSideB', inputNumberText(solution.b));
      set('InputSideC', inputNumberText(solution.c));
      set('InputAngleAlpha', this.angleInputText(solution.alpha, 'alpha'));
      set('InputAngleBeta', this.angleInputText(solution.beta, 'beta'));
      set('InputAngleGamma', this.angleInputText(solution.gamma, 'gamma'));
      this.markCoreSolutionOutputFieldsAuto();
      return;
    }
    set('InputSideA', inputNumberText(solution.a));
    set('InputSideB', inputNumberText(solution.b));
    set('InputSideC', inputNumberText(solution.c));
    set('InputHeightA', inputNumberText(solution.heightA));
    set('InputHeightB', inputNumberText(solution.heightB));
    set('InputHeightC', inputNumberText(solution.heightC));
    set('InputArea', inputNumberText(solution.area));
    set('InputPerimeter', inputNumberText(solution.perimeter));
    set('InputSemiperimeter', inputNumberText(solution.semiperimeter));
    set('InputInradius', inputNumberText(solution.inradius));
    set('InputCircumradius', inputNumberText(solution.circumradius));
    set('InputIncircleDiameter', inputNumberText(2 * solution.inradius));
    set('InputCircumcircleDiameter', inputNumberText(2 * solution.circumradius));
    set('InputIncircleCircumference', inputNumberText(circleCircumference(solution.inradius)));
    set('InputCircumcircleCircumference', inputNumberText(circleCircumference(solution.circumradius)));
    set('InputIncircleArea', inputNumberText(circleArea(solution.inradius)));
    set('InputCircumcircleArea', inputNumberText(circleArea(solution.circumradius)));
    set('InputAngleAlpha', this.angleInputText(solution.alpha, 'alpha'));
    set('InputAngleBeta', this.angleInputText(solution.beta, 'beta'));
    set('InputAngleGamma', this.angleInputText(solution.gamma, 'gamma'));
    this.markSolutionOutputFieldsAuto();
  }

  markSolutionOutputFieldsAuto() {
    const was = Object.fromEntries(FIELD_NAMES.map((name) => [name, this.isAutoFilledInputField(name)]));
    const g = this.given;
    this.clearAutoFilledInputFields();
    const mark = (name, condition) => { if (was[name] || condition) this.markAutoFilledInputField(name); };
    mark('InputSideA', g.a === 0);
    mark('InputSideB', g.b === 0);
    mark('InputSideC', g.c === 0);
    mark('InputAngleAlpha', g.alpha === 0);
    mark('InputAngleBeta', g.beta === 0);
    mark('InputAngleGamma', g.gamma === 0);
    mark('InputHeightA', g.heightA === 0);
    mark('InputHeightB', g.heightB === 0);
    mark('InputHeightC', g.heightC === 0);
    mark('InputArea', g.area === 0);
    mark('InputPerimeter', g.perimeter === 0 || this.manualPerimeterSourceKind === 's');
    mark('InputSemiperimeter', g.semiperimeter === 0 || this.manualPerimeterSourceKind === 'U');
    this.markCircleOutputFieldsAuto(true, g.inradiusSourceKind, was.InputInradius, was.InputIncircleDiameter, was.InputIncircleCircumference, was.InputIncircleArea);
    this.markCircleOutputFieldsAuto(false, g.circumradiusSourceKind, was.InputCircumradius, was.InputCircumcircleDiameter, was.InputCircumcircleCircumference, was.InputCircumcircleArea);
    this.rememberSolutionFilledFields();
  }

  markCircleOutputFieldsAuto(inCircle, sourceKind, radiusWasAuto, diameterWasAuto, circumferenceWasAuto, areaWasAuto) {
    const radiusKind = inCircle ? 'r' : 'R';
    const names = inCircle ? this.incircleInputFields() : this.circumcircleInputFields();
    if (radiusWasAuto || sourceKind !== radiusKind) this.markAutoFilledInputField(names[0]);
    if (diameterWasAuto || sourceKind !== 'd') this.markAutoFilledInputField(names[1]);
    if (circumferenceWasAuto || sourceKind !== 'u') this.markAutoFilledInputField(names[2]);
    if (areaWasAuto || sourceKind !== 'f') this.markAutoFilledInputField(names[3]);
  }

  markCoreSolutionOutputFieldsAuto() {
    const g = this.given;
    this.clearAutoFilledInputFields();
    if (g.a === 0) this.markAutoFilledInputField('InputSideA');
    if (g.b === 0) this.markAutoFilledInputField('InputSideB');
    if (g.c === 0) this.markAutoFilledInputField('InputSideC');
    if (g.alpha === 0) this.markAutoFilledInputField('InputAngleAlpha');
    if (g.beta === 0) this.markAutoFilledInputField('InputAngleBeta');
    if (g.gamma === 0) this.markAutoFilledInputField('InputAngleGamma');
    this.rememberSolutionFilledFields();
  }

  // ---------- Graue Felder (AutoFilledInputFieldNames, SolutionFilledFieldNames) ----------

  markAutoFilledInputField(name) {
    if (!this.autoFilledInputFieldNames.includes(name)) this.autoFilledInputFieldNames.push(name);
    // Eine Direktberechnung gehört jetzt diesem Feld; es zeigt keinen Wert der letzten Lösung mehr.
    this.forgetSolutionFilledField(name);
    this.refreshFieldVisual(name);
  }

  markManualInputField(name) {
    this.autoFilledInputFieldNames = this.autoFilledInputFieldNames.filter((n) => n !== name);
    this.forgetSolutionFilledField(name);
    this.refreshFieldVisual(name);
  }

  forgetSolutionFilledField(name) {
    this.solutionFilledFieldNames = this.solutionFilledFieldNames.filter((n) => n !== name);
  }

  rememberSolutionFilledFields() {
    // direkt nach dem Schreiben einer Lösung: jedes graue Feld zeigt jetzt einen Wert dieser Lösung
    this.solutionFilledFieldNames = [...this.autoFilledInputFieldNames];
  }

  clearAutoFilledInputFields() {
    const before = [...this.autoFilledInputFieldNames];
    this.autoFilledInputFieldNames = [];
    this.solutionFilledFieldNames = [];
    before.forEach((name) => this.refreshFieldVisual(name));
  }

  clearAutoFilledInputTexts() {
    // Nach einer gescheiterten Rechnung dürfen die grauen Werte der vorigen Lösung nicht neben dem Fehler stehen.
    // Graue Werte einer Direktberechnung (z. B. r, Uᵢ und Fᵢ aus dᵢ) gelten weiter und bleiben.
    for (const name of FIELD_NAMES) {
      if (this.isAutoFilledInputField(name) && this.solutionFilledFieldNames.includes(name)) {
        this.setFieldText(name, '');
        this.markManualInputField(name);
      }
    }
  }

  clearAutoFilledSupplementFields() {
    for (const name of this.supplementalInputFields()) {
      if (this.isAutoFilledInputField(name)) {
        this.setFieldText(name, '');
        this.markManualInputField(name);
      }
    }
  }

  clearAutoFilledCircleGroupFields(inCircle) {
    // nur die grauen Felder der Kreisgruppe; von Hand Getipptes bleibt
    for (const name of inCircle ? this.incircleInputFields() : this.circumcircleInputFields()) {
      if (this.isAutoFilledInputField(name)) {
        this.setFieldText(name, '');
        this.markManualInputField(name);
      }
    }
  }

  clearCircleGroup(inCircle, keepField = '') {
    // keepField ist das Feld, in dem gerade getippt wird: es bleibt, damit eine „0“ auf dem Weg zu „0.05“ bleibt
    for (const name of inCircle ? this.incircleInputFields() : this.circumcircleInputFields()) {
      if (name !== keepField) {
        this.setFieldText(name, '');
        this.markManualInputField(name);
      }
    }
  }

  clearFields(names) { names.forEach((name) => this.setFieldText(name, '')); }

  // ---------- Werte der letzten Rechnung ----------

  clearCurrentGivenValues() {
    // nur die Werte der zuletzt gelesenen Eingabe; die Manual*Source-Werte bleiben, das Lesen braucht sie
    this.given = emptyGiven();
  }

  resetCurrentGivenValues() {
    this.clearCurrentGivenValues();
    this.manualPerimeterSourceKind = '';
    this.manualPerimeterSourceValue = 0;
    this.manualInradiusSourceKind = '';
    this.manualInradiusSourceValue = 0;
    this.manualCircumradiusSourceKind = '';
    this.manualCircumradiusSourceValue = 0;
  }

  clearAllInputs() {
    this.lastOutputFromCalculation = false;
    this.clearFields(this.allInputFields());
    this.clearAutoFilledInputFields();
    const outputWasShown = this.showHtmlOutput({ kind: 'ready' });
    this.currentSolution = null;
    this.primarySolution = null;
    this.currentParseLog = '';
    this.refreshSolutionToolbarMenu();
    this.resetCurrentGivenValues();
    if (outputWasShown) this.updateInputGuidance(true);
    this.refreshCanvas();
  }

  // ---------- Farben der Felder ----------

  resetInputFieldColors() {
    const marked = Object.keys(this.marks);
    this.marks = {};
    marked.forEach((name) => this.refreshFieldVisual(name));
  }

  highlightConflict(name) {
    if (!name) return;
    this.marks[name] = 'invalid';
    this.refreshFieldVisual(name);
  }

  highlightConflictFields(names) { names.forEach((name) => this.highlightConflict(name)); }

  highlightIfEmpty(name) {
    if (this.fieldText(name).trim() !== '') return;
    if (this.marks[name] === 'invalid') return;
    this.marks[name] = 'suggest';
    this.refreshFieldVisual(name);
  }

  highlightFieldsIfEmpty(names) { names.forEach((name) => this.highlightIfEmpty(name)); }

  highlightCircleInputGroup(inCircle) { this.highlightFieldsIfEmpty(inCircle ? this.incircleInputFields() : this.circumcircleInputFields()); }

  highlightCircleRelationFields() {
    this.highlightConflictFields(this.incircleInputFields());
    this.highlightConflictFields(this.circumcircleInputFields());
  }

  applyFailureFieldHighlights(message) {
    // Nur der Teil vor einem zitierten Schritt („Seite c aus Höhe zu b und α berechnet.“): dessen Grössen sollen nicht
    // zusätzlich rot werden (wie Desktop).
    const m = String(message ?? '').split('„')[0];
    const has = (part) => m.toLowerCase().includes(part.toLowerCase());
    if (has('R ≥ 2r') || has('R = 2r') || (has('Inkreis') && has('Umkreis'))) this.highlightCircleRelationFields();
    if (has('Inkreis')) this.highlightConflictFields(this.incircleInputFields());
    if (has('Umkreis')) this.highlightConflictFields(this.circumcircleInputFields());
    if (has('Umfang U') || has('Halbumfang')) this.highlightConflictFields(['InputPerimeter', 'InputSemiperimeter']);
    if (has('Fläche F')) this.highlightConflict('InputArea');
    if (has('Seite a') || has(' a ')) this.highlightConflict('InputSideA');
    if (has('Seite b') || has(' b ')) this.highlightConflict('InputSideB');
    if (has('Seite c') || has(' c ')) this.highlightConflict('InputSideC');
    if (has('Höhe zu a')) this.highlightConflict('InputHeightA');
    if (has('Höhe zu b')) this.highlightConflict('InputHeightB');
    if (has('Höhe zu c')) this.highlightConflict('InputHeightC');
    if (has('Alpha') || has('α')) this.highlightConflict('InputAngleAlpha');
    if (has('Beta') || has('β')) this.highlightConflict('InputAngleBeta');
    if (has('Gamma') || has('γ')) this.highlightConflict('InputAngleGamma');
    // Nur Web (Prüfrunde 05.12., TB-15): Winkel ab 180° bzw. eine falsche Winkelsumme markieren die gegebenen
    // Winkel; leere Felder bleiben ohne Markierung (rechtwinklig mit α = 95° markierte auch das leere β).
    const angleNames = ['alpha', 'beta', 'gamma'];
    if (has('Dreieckswinkel muss kleiner als 180')) {
      angleNames.filter((angle) => this.given[angle] >= piValue() * (1 - 1e-12)).forEach((angle) => this.highlightConflict(ANGLE_FIELD[angle]));
    }
    if (has('Winkelsumme')) angleNames.filter((angle) => this.given[angle] > 0).forEach((angle) => this.highlightConflict(ANGLE_FIELD[angle]));
    for (const name of FIELD_NAMES) {
      if (this.marks[name] === 'invalid' && this.fieldText(name).trim() === '') {
        delete this.marks[name];
        this.refreshFieldVisual(name);
      }
    }
  }

  // ---------- Status (LabelInputHint) ----------

  // level: 'info' (#475467), 'ok' (#0F766E), 'hint' (#8A6100), 'error' (#B42318)
  setInputStatus(textValue, level) {
    this.status = { text: textValue, level };
    this.view.setStatus(textValue, level);
  }

  circleRelationIssueMessage() {
    const inradius = this.positiveFieldValue('InputInradius');
    const circumradius = this.positiveFieldValue('InputCircumradius');
    if (!inradius.ok || !circumradius.ok) return '';
    const minimum = 2 * inradius.value;
    if (circumradius.value < minimum - inputTolerance(minimum)) {
      return `Nicht möglich: Für jedes Dreieck gilt R ≥ 2r. Hier: R = ${cstr(circumradius.value)}, 2r = ${cstr(minimum)}.`;
    }
    if (this.checkRightTriangle && Math.abs(circumradius.value - minimum) <= inputTolerance(minimum)) {
      return 'Nicht möglich: R = 2r wäre gleichseitig, passt aber nicht zum rechtwinkligen Dreieck.';
    }
    return '';
  }

  // UpdateInputGuidance: Hinweis unter der Eingabe und gelb markierte Felder, die noch fehlen
  updateInputGuidance(showReadyState) {
    const sideFields = this.sideInputFields();
    const angleFields = this.angleInputFields();
    const requiredAngleFields = this.requiredAngleInputFields();
    const heightFields = this.heightInputFields();

    if (this.checkRightTriangle) {
      const gammaText = this.angleInputText(piValue() / 2, 'gamma');
      if (this.fieldText('InputAngleGamma') !== gammaText) this.setFieldText('InputAngleGamma', gammaText);
    }
    this.resetInputFieldColors();
    if (showReadyState) {
      this.setInputStatus('Bereit. Eingaben können beliebig kombiniert werden.', 'info');
      return;
    }
    if (this.currentSolution) {
      if (this.currentSolution.alternativeSolution) this.setInputStatus('Lösbar. Es gibt zwei mögliche Dreiecke; beide werden in der Ausgabe angezeigt.', 'ok');
      else if (this.checkCoreTriangleOnly) this.setInputStatus('Lösbar. Nur Seiten und Winkel wurden ergänzt.', 'ok');
      else this.setInputStatus('Lösbar. Alle berechneten Werte sind eingetragen.', 'ok');
      return;
    }
    const sideCount = this.countFilledInputs(sideFields);
    const angleCount = this.countFilledInputs(angleFields);
    const heightCount = this.countFilledInputs(heightFields);
    const areaPresent = this.hasInput('InputArea');
    const perimeterPresent = this.hasInput('InputPerimeter') || this.hasInput('InputSemiperimeter');
    const inCirclePresent = this.countFilledInputs(this.incircleInputFields()) > 0;
    const circumCirclePresent = this.countFilledInputs(this.circumcircleInputFields()) > 0;
    const scalePresent = areaPresent || perimeterPresent || inCirclePresent || circumCirclePresent;
    const anyInput = sideCount > 0 || angleCount > 0 || heightCount > 0 || scalePresent;
    if (!anyInput) {
      this.setInputStatus('Bereit. Gib eine bekannte Seite, einen Winkel, eine Höhe, Fläche, Umfang oder einen Kreiswert ein.', 'info');
      return;
    }
    const circleIssue = this.circleRelationIssueMessage();
    if (circleIssue) {
      this.highlightCircleRelationFields();
      this.setInputStatus(circleIssue, 'error');
      return;
    }
    let likelyReady = false;
    if (sideCount >= 3) likelyReady = true;
    if (sideCount >= 1 && angleCount >= 2) likelyReady = true;
    if (angleCount >= 2 && scalePresent) likelyReady = true;
    if (heightCount === 3) likelyReady = true;
    if (this.checkRightTriangle) {
      if (sideCount >= 2) likelyReady = true;
      if (sideCount >= 1 && angleCount >= 1) likelyReady = true;
      if (areaPresent && (sideCount >= 1 || angleCount >= 1)) likelyReady = true;
      if (perimeterPresent && (sideCount >= 1 || angleCount >= 1)) likelyReady = true;
      if (inCirclePresent && (sideCount >= 1 || angleCount >= 1 || circumCirclePresent)) likelyReady = true;
      if (circumCirclePresent && (sideCount >= 1 || angleCount >= 1 || inCirclePresent)) likelyReady = true;
    }
    if (likelyReady) {
      this.setInputStatus('Bereit zur Berechnung. Die vorhandene Kombination sollte einen Rechenweg liefern; Widersprüche werden im Protokoll markiert.', 'info');
      return;
    }
    const suggestions = [];
    if (sideCount + angleCount < 3 || sideCount === 0) {
      this.highlightFieldsIfEmpty(sideFields);
      this.highlightFieldsIfEmpty(requiredAngleFields);
      suggestions.push('klassisch: fehlende Seite/Winkel');
    }
    if (sideCount === 2 && angleCount === 0 && !this.checkRightTriangle) {
      ['InputArea', 'InputPerimeter', 'InputSemiperimeter', 'InputCircumradius'].forEach((name) => this.highlightIfEmpty(name));
      suggestions.push('2 Seiten: dritte Seite, eingeschlossener Winkel, Fläche, Umfang oder R');
    }
    if (sideCount === 1 && angleCount === 1 && !this.checkRightTriangle) {
      this.highlightFieldsIfEmpty(requiredAngleFields);
      this.highlightFieldsIfEmpty(sideFields);
      suggestions.push('Seite+Winkel: zweiter Winkel oder passende zweite Seite');
    }
    if (heightCount > 0 && heightCount < 3) {
      this.highlightFieldsIfEmpty(heightFields);
      this.highlightFieldsIfEmpty(requiredAngleFields);
      suggestions.push('Höhen: passenden Winkel oder alle drei Höhen');
    }
    if (scalePresent && angleCount < 2) {
      this.highlightFieldsIfEmpty(requiredAngleFields);
      suggestions.push('Mass/Kreiswert: zwei Winkel');
    }
    if (angleCount >= 2 && sideCount === 0 && !scalePresent) {
      ['InputArea', 'InputPerimeter', 'InputSemiperimeter'].forEach((name) => this.highlightIfEmpty(name));
      this.highlightCircleInputGroup(true);
      this.highlightCircleInputGroup(false);
      suggestions.push('Skalierung: Seite, Fläche, Umfang oder Kreiswert');
    }
    if (areaPresent && sideCount === 1) {
      this.highlightFieldsIfEmpty(sideFields);
      suggestions.push('Fläche: zweite Seite oder passender Winkel');
    }
    if (this.checkRightTriangle && (areaPresent || perimeterPresent || circumCirclePresent) && sideCount === 0) {
      this.highlightFieldsIfEmpty(sideFields);
      suggestions.push('rechtwinklig: Seite oder α/β');
    }
    if (suggestions.length) this.setInputStatus(`Noch hilfreich: ${suggestions.filter((s) => s.trim()).join(', ')}`, 'hint');
    else this.setInputStatus('Bereit zur Berechnung. Falls es nicht eindeutig ist, zeigt der Lösungsweg den Hinweis.', 'info');
  }

  // ---------- Direktwerte beim Tippen (UpdateDirectMeasurementFields, UpdateDerivedCircleFields) ----------

  readDirectValues() {
    const v = (name) => this.positiveManualFieldValue(name).value;
    return {
      a: v('InputSideA'), b: v('InputSideB'), c: v('InputSideC'),
      heightA: v('InputHeightA'), heightB: v('InputHeightB'), heightC: v('InputHeightC'),
      area: v('InputArea'), perimeter: v('InputPerimeter'), semiperimeter: v('InputSemiperimeter'),
      inradius: v('InputInradius'), circumradius: v('InputCircumradius'),
    };
  }

  setDerivedFieldValue(name, newValue, sourceName, steps, title, symbolicFormula, substitutedFormula) {
    if (!name || name === sourceName) return false;
    if (!(newValue > 0)) return false;
    const existing = this.positiveFieldValue(name);
    if (this.reformattingPreview) {
      // nur neu formatieren (refreshPreviewOutput): Schritt zu einem schon grau ergänzten, gleichen Wert; kein Feld
      // ändert sich
      if (!existing.ok || !this.isAutoFilledInputField(name)
        || Math.abs(existing.value - newValue) > inputTolerance(Math.max(existing.value, newValue))) return false;
      steps.push(record(title, symbolicFormula, substitutedFormula));
      return true;
    }
    if (existing.ok) {
      if (Math.abs(existing.value - newValue) <= inputTolerance(Math.max(existing.value, newValue))) return false;
      if (!this.isAutoFilledInputField(name)) return false;
    } else if (this.fieldText(name).trim() !== '' && !this.isAutoFilledInputField(name)) {
      return false;
    }
    this.setFieldText(name, inputNumberText(newValue));
    this.markAutoFilledInputField(name);
    steps.push(record(title, symbolicFormula, substitutedFormula));
    return true;
  }

  updatePerimeterDerivedFields(sourceName, steps, v) {
    const S = (x) => this.sideTex(x);
    let changed = false;
    if (v.perimeter > 0) {
      if (this.setDerivedFieldValue('InputSemiperimeter', v.perimeter / 2, sourceName, steps, 'Halbumfang aus Umfang', 's=\\frac{U}{2}', `s=\\frac{${S(v.perimeter)}}{2}=${S(v.perimeter / 2)}`)) {
        v.semiperimeter = v.perimeter / 2;
        changed = true;
      }
    } else if (v.semiperimeter > 0) {
      if (this.setDerivedFieldValue('InputPerimeter', 2 * v.semiperimeter, sourceName, steps, 'Umfang aus Halbumfang', 'U=2s', `U=2\\cdot ${S(v.semiperimeter)}=${S(2 * v.semiperimeter)}`)) {
        v.perimeter = 2 * v.semiperimeter;
        changed = true;
      }
    }
    if (v.perimeter === 0 && v.semiperimeter > 0) v.perimeter = 2 * v.semiperimeter;
    if (v.semiperimeter === 0 && v.perimeter > 0) v.semiperimeter = v.perimeter / 2;
    if (v.perimeter > 0) {
      if (v.a > 0 && v.b > 0 && v.c === 0) {
        const derivedC = v.perimeter - v.a - v.b;
        if (this.setDerivedFieldValue('InputSideC', derivedC, sourceName, steps, 'Seite c aus Umfang', 'c=U-a-b', `c=${S(v.perimeter)}-${S(v.a)}-${S(v.b)}=${S(derivedC)}`)) {
          v.c = derivedC;
          changed = true;
        }
      } else if (v.a > 0 && v.c > 0 && v.b === 0) {
        const derivedB = v.perimeter - v.a - v.c;
        if (this.setDerivedFieldValue('InputSideB', derivedB, sourceName, steps, 'Seite b aus Umfang', 'b=U-a-c', `b=${S(v.perimeter)}-${S(v.a)}-${S(v.c)}=${S(derivedB)}`)) {
          v.b = derivedB;
          changed = true;
        }
      } else if (v.b > 0 && v.c > 0 && v.a === 0) {
        const derivedA = v.perimeter - v.b - v.c;
        if (this.setDerivedFieldValue('InputSideA', derivedA, sourceName, steps, 'Seite a aus Umfang', 'a=U-b-c', `a=${S(v.perimeter)}-${S(v.b)}-${S(v.c)}=${S(derivedA)}`)) {
          v.a = derivedA;
          changed = true;
        }
      }
    }
    if (v.a > 0 && v.b > 0 && v.c > 0) {
      const derivedPerimeter = v.a + v.b + v.c;
      if (this.setDerivedFieldValue('InputPerimeter', derivedPerimeter, sourceName, steps, 'Umfang aus Seiten', 'U=a+b+c', `U=${S(v.a)}+${S(v.b)}+${S(v.c)}=${S(derivedPerimeter)}`)) {
        v.perimeter = derivedPerimeter;
        changed = true;
      }
      if (this.setDerivedFieldValue('InputSemiperimeter', derivedPerimeter / 2, sourceName, steps, 'Halbumfang aus Seiten', 's=\\frac{a+b+c}{2}', `s=\\frac{${S(v.a)}+${S(v.b)}+${S(v.c)}}{2}=${S(derivedPerimeter / 2)}`)) {
        v.semiperimeter = derivedPerimeter / 2;
        changed = true;
      }
    }
    return changed;
  }

  updateAreaDerivedFields(sourceName, steps, v) {
    const S = (x) => this.sideTex(x);
    let changed = false;
    if (v.a > 0 && v.b > 0 && v.c > 0) {
      const heronArea = triangleArea(v.a, v.b, v.c);
      const heronS = (v.a + v.b + v.c) / 2;
      if (this.setDerivedFieldValue('InputArea', heronArea, sourceName, steps, 'Fläche aus drei Seiten', 'F=\\sqrt{s(s-a)(s-b)(s-c)}',
        `s=\\frac{${S(v.a)}+${S(v.b)}+${S(v.c)}}{2}=${S(heronS)},\\quad F=\\sqrt{${S(heronS)}(${S(heronS)}-${S(v.a)})(${S(heronS)}-${S(v.b)})(${S(heronS)}-${S(v.c)})}=${S(heronArea)}`)) {
        v.area = heronArea;
        changed = true;
      }
    }
    if (this.updateAreaHeightPair(sourceName, steps, 'InputSideA', 'InputHeightA', 'a', 'a', 'heightA', v)) changed = true;
    if (this.updateAreaHeightPair(sourceName, steps, 'InputSideB', 'InputHeightB', 'b', 'b', 'heightB', v)) changed = true;
    if (this.updateAreaHeightPair(sourceName, steps, 'InputSideC', 'InputHeightC', 'c', 'c', 'heightC', v)) changed = true;
    return changed;
  }

  updateAreaHeightPair(sourceName, steps, sideField, heightField, sideSymbol, sideKey, heightKey, v) {
    const S = (x) => this.sideTex(x);
    let changed = false;
    if (v.area > 0 && v[sideKey] > 0) {
      const derivedHeight = 2 * v.area / v[sideKey];
      if (this.setDerivedFieldValue(heightField, derivedHeight, sourceName, steps, `Höhe zu ${sideSymbol} aus Fläche`, `h_${sideSymbol}=\\frac{2F}{${sideSymbol}}`,
        `h_${sideSymbol}=\\frac{2\\cdot ${S(v.area)}}{${S(v[sideKey])}}=${S(derivedHeight)}`)) {
        v[heightKey] = derivedHeight;
        changed = true;
      }
    }
    if (v.area > 0 && v[heightKey] > 0) {
      const derivedSide = 2 * v.area / v[heightKey];
      if (this.setDerivedFieldValue(sideField, derivedSide, sourceName, steps, `Seite ${sideSymbol} aus Fläche und Höhe`, `${sideSymbol}=\\frac{2F}{h_${sideSymbol}}`,
        `${sideSymbol}=\\frac{2\\cdot ${S(v.area)}}{${S(v[heightKey])}}=${S(derivedSide)}`)) {
        v[sideKey] = derivedSide;
        changed = true;
      }
    }
    if (v[sideKey] > 0 && v[heightKey] > 0) {
      const derivedArea = v[sideKey] * v[heightKey] / 2;
      if (this.setDerivedFieldValue('InputArea', derivedArea, sourceName, steps, `Fläche aus Seite ${sideSymbol} und Höhe`, `F=\\frac{${sideSymbol}\\cdot h_${sideSymbol}}{2}`,
        `F=\\frac{${S(v[sideKey])}\\cdot ${S(v[heightKey])}}{2}=${S(derivedArea)}`)) {
        v.area = derivedArea;
        changed = true;
      }
    }
    return changed;
  }

  updateInradiusDerivedFields(sourceName, steps, v) {
    const S = (x) => this.sideTex(x);
    let changed = false;
    if (v.semiperimeter === 0 && v.perimeter > 0) v.semiperimeter = v.perimeter / 2;
    if (v.perimeter === 0 && v.semiperimeter > 0) v.perimeter = 2 * v.semiperimeter;
    if (v.area > 0 && v.semiperimeter > 0) {
      const derivedRadius = v.area / v.semiperimeter;
      if (this.setDerivedFieldValue('InputInradius', derivedRadius, sourceName, steps, 'Inkreisradius aus Fläche und Halbumfang', 'r=\\frac{F}{s}',
        `r=\\frac{${S(v.area)}}{${S(v.semiperimeter)}}=${S(derivedRadius)}`)) {
        v.inradius = derivedRadius;
        if (!this.reformattingPreview) this.fillDerivedCircleFields(true, 'r', derivedRadius);
        changed = true;
      }
    }
    if (v.inradius > 0 && v.semiperimeter > 0) {
      const derivedArea = v.inradius * v.semiperimeter;
      if (this.setDerivedFieldValue('InputArea', derivedArea, sourceName, steps, 'Fläche aus Inkreisradius', 'F=r\\cdot s', `F=${S(v.inradius)}\\cdot ${S(v.semiperimeter)}=${S(derivedArea)}`)) {
        v.area = derivedArea;
        changed = true;
      }
    }
    if (v.area > 0 && v.inradius > 0) {
      const derivedSemiperimeter = v.area / v.inradius;
      if (this.setDerivedFieldValue('InputSemiperimeter', derivedSemiperimeter, sourceName, steps, 'Halbumfang aus Fläche und Inkreisradius', 's=\\frac{F}{r}',
        `s=\\frac{${S(v.area)}}{${S(v.inradius)}}=${S(derivedSemiperimeter)}`)) {
        v.semiperimeter = derivedSemiperimeter;
        changed = true;
      }
      if (this.setDerivedFieldValue('InputPerimeter', 2 * derivedSemiperimeter, sourceName, steps, 'Umfang aus Fläche und Inkreisradius', 'U=2\\cdot\\frac{F}{r}',
        `U=2\\cdot\\frac{${S(v.area)}}{${S(v.inradius)}}=${S(2 * derivedSemiperimeter)}`)) {
        v.perimeter = 2 * derivedSemiperimeter;
        changed = true;
      }
    }
    return changed;
  }

  // Liste der Direktwert-Schritte (Desktop: HTML der Sektion „Direkte Werte“)
  updateDirectMeasurementFields(sourceName) {
    const steps = [];
    const v = this.readDirectValues();
    const S = (x) => this.sideTex(x);
    if (v.inradius > 0 && v.circumradius > 0) {
      const minimum = 2 * v.inradius;
      if (v.circumradius < minimum - inputTolerance(minimum)) {
        steps.push(record('Kreisprüfung', 'R\\ge 2r', `R=${S(v.circumradius)}<2r=${S(minimum)}\\Rightarrow\\text{ nicht möglich}`));
      } else if (Math.abs(v.circumradius - minimum) <= inputTolerance(minimum)) {
        steps.push(record('Kreisprüfung', 'R=2r', `R=${S(v.circumradius)}=2r=${S(minimum)}\\Rightarrow\\text{ gleichseitig}`));
      } else {
        steps.push(record('Kreisprüfung', 'R>2r', `R=${S(v.circumradius)}>2r=${S(minimum)}\\Rightarrow\\text{ möglich, aber allein nicht eindeutig}`));
      }
    }
    // Werte der Direktberechnung (für die „Warum?“-Boxen der Vorschau, js/explain.js)
    this.lastDirectValues = v;
    if (this.checkCoreTriangleOnly) return steps;
    this.updatePerimeterDerivedFields(sourceName, steps, v);
    this.updateAreaDerivedFields(sourceName, steps, v);
    this.updateInradiusDerivedFields(sourceName, steps, v);
    return steps;
  }

  fillDerivedCircleFields(inCircle, sourceKind, radius) {
    const radiusKind = inCircle ? 'r' : 'R';
    const [radiusField, diameterField, circumferenceField, areaField] = inCircle ? this.incircleInputFields() : this.circumcircleInputFields();
    if (sourceKind !== radiusKind) this.setFieldText(radiusField, inputNumberText(radius));
    if (sourceKind !== 'd') this.setFieldText(diameterField, inputNumberText(2 * radius));
    if (sourceKind !== 'u') this.setFieldText(circumferenceField, inputNumberText(circleCircumference(radius)));
    if (sourceKind !== 'f') this.setFieldText(areaField, inputNumberText(circleArea(radius)));
    if (sourceKind !== radiusKind) this.markAutoFilledInputField(radiusField);
    if (sourceKind !== 'd') this.markAutoFilledInputField(diameterField);
    if (sourceKind !== 'u') this.markAutoFilledInputField(circumferenceField);
    if (sourceKind !== 'f') this.markAutoFilledInputField(areaField);
  }

  circlePreviewSteps(inCircle, sourceKind, sourceValue, radius) {
    const S = (x) => this.sideTex(x);
    const r = inCircle ? 'r' : 'R';
    const d = inCircle ? 'd_i' : 'd_u';
    const u = inCircle ? 'U_i' : 'U_u';
    const f = inCircle ? 'F_i' : 'F_u';
    const name = inCircle ? 'Inkreis' : 'Umkreis';
    const steps = [];
    switch (sourceKind) {
      case 'r': case 'R': steps.push(record(`${name}radius`, r, `${r}=${S(radius)}`)); break;
      case 'd': steps.push(record(`${name}radius aus Durchmesser`, `${r}=\\frac{${d}}{2}`, `${r}=\\frac{${S(sourceValue)}}{2}=${S(radius)}`)); break;
      case 'u': steps.push(record(`${name}radius aus Kreisumfang`, `${r}=\\frac{${u}}{2\\pi}`, `${r}=\\frac{${S(sourceValue)}}{2\\pi}=${S(radius)}`)); break;
      case 'f': steps.push(record(`${name}radius aus Kreisfläche`, `${r}=\\sqrt{\\frac{${f}}{\\pi}}`, `${r}=\\sqrt{\\frac{${S(sourceValue)}}{\\pi}}=${S(radius)}`)); break;
      default: break;
    }
    steps.push(record(`${name}durchmesser`, `${d}=2${r}`, `${d}=2\\cdot ${S(radius)}=${S(2 * radius)}`));
    steps.push(record(`${name}umfang`, `${u}=2\\pi ${r}`, `${u}=2\\cdot ${S(piValue())}\\cdot ${S(radius)}=${S(circleCircumference(radius))}`));
    steps.push(record(`${name}fläche`, `${f}=\\pi ${r}^2`, `${f}=${S(piValue())}\\cdot ${S(radius)}^2=${S(circleArea(radius))}`));
    return steps;
  }

  // { shown, steps } (Desktop: Boolean plus previewHtml)
  updateDerivedCircleFields(sourceName, inCircle, sourceKind) {
    const fieldValue = this.fieldText(sourceName).trim();
    if (!fieldValue) {
      this.clearCircleGroup(inCircle);
      return { shown: false, steps: [] };
    }
    const sourceValue = parseNumberText(fieldValue);
    if (sourceValue === null) {
      // Werte aus der vorigen, gültigen Eingabe gelten nicht mehr
      this.clearAutoFilledCircleGroupFields(inCircle);
      this.setInputStatus('Kreiswert ist noch kein gültiger Zahlenwert.', 'error');
      return { shown: false, steps: [] };
    }
    if (sourceValue < 0) {
      this.clearAutoFilledCircleGroupFields(inCircle);
      this.setInputStatus('Kreiswerte dürfen nicht negativ sein.', 'error');
      return { shown: false, steps: [] };
    }
    const radius = this.circleRadiusFromInputValue(sourceValue, sourceKind);
    if (!(radius > 0)) {
      this.clearCircleGroup(inCircle, sourceName);
      return { shown: false, steps: [] };
    }
    if (this.checkCoreTriangleOnly) return { shown: false, steps: [] };
    this.fillDerivedCircleFields(inCircle, sourceKind, radius);
    return {
      shown: true,
      steps: this.circlePreviewSteps(inCircle, sourceKind, sourceValue, radius),
      values: { inCircle, kind: sourceKind, source: sourceValue, radius },
    };
  }

  // ---------- Eingabe geändert (TextChanged der Felder) ----------

  markInputChanged() {
    // bewusste Abweichung vom Desktop: graue Werte der letzten Lösung passen nicht mehr zur geänderten Eingabe
    this.clearAutoFilledInputTexts();
    this.lastOutputFromCalculation = false;
    this.currentSolution = null;
    this.primarySolution = null;
    this.currentParseLog = '';
    this.refreshSolutionToolbarMenu();
    this.markOutputStale();
    this.updateInputGuidance(false);
    this.refreshCanvas();
  }

  markAngleInputChanged(name) {
    this.markManualInputField(name);
    this.markInputChanged();
  }

  markMeasurementInputChanged(name) {
    this.markManualInputField(name);
    // bewusste Abweichung vom Desktop: zuerst die grauen Werte der letzten Lösung leeren, dann die Direktwerte
    this.clearAutoFilledInputTexts();
    this.lastOutputFromCalculation = false;
    this.currentSolution = null;
    this.primarySolution = null;
    this.currentParseLog = '';
    this.refreshSolutionToolbarMenu();
    this.markOutputStale();

    const fieldValue = this.fieldText(name).trim();
    let sourceValue = 0;
    let sourceIsInvalid = false;
    if (fieldValue) {
      const parsed = parseNumberText(fieldValue);
      if (parsed === null) sourceIsInvalid = true;
      else { sourceValue = parsed; sourceIsInvalid = parsed < 0; }
    }
    if (name === 'InputPerimeter' || name === 'InputSemiperimeter') {
      if (!fieldValue) {
        this.manualPerimeterSourceKind = '';
        this.manualPerimeterSourceValue = 0;
        // der graue Partnerwert (s aus U oder U aus s) hat keine Quelle mehr
        const partner = name === 'InputSemiperimeter' ? 'InputPerimeter' : 'InputSemiperimeter';
        if (this.isAutoFilledInputField(partner)) {
          this.setFieldText(partner, '');
          this.markManualInputField(partner);
        }
      } else if (!sourceIsInvalid && sourceValue > 0) {
        this.manualPerimeterSourceKind = name === 'InputPerimeter' ? 'U' : 's';
        this.manualPerimeterSourceValue = sourceValue;
      }
    }
    if (!fieldValue) {
      this.updateInputGuidance(false);
      this.showHtmlOutput({ kind: 'ready' });
      this.refreshCanvas();
      return;
    }
    const previewSteps = this.updateDirectMeasurementFields(name);
    this.updateInputGuidance(false);
    if (previewSteps.length) {
      if (this.showHtmlOutput({ kind: 'preview', groups: [{ title: 'Direkte Werte', steps: previewSteps, values: { ...this.lastDirectValues } }] })) {
        this.setInputStatus('Direkte Werte berechnet. Für das ganze Dreieck ggf. weitere Angaben ergänzen.', 'info');
      }
    }
    if (sourceIsInvalid) {
      this.highlightConflict(name);
      this.setInputStatus('Eingabe ist noch kein gültiger positiver Zahlenwert.', 'error');
    }
    const circleIssue = sourceIsInvalid ? '' : this.circleRelationIssueMessage();
    if (circleIssue) {
      this.highlightCircleRelationFields();
      this.setInputStatus(circleIssue, 'error');
    }
    this.refreshCanvas();
  }

  markCircleInputChanged(name, inCircle, sourceKind) {
    this.markManualInputField(name);
    // bewusste Abweichung vom Desktop: zuerst die grauen Werte der letzten Lösung leeren, dann die Direktwerte
    this.clearAutoFilledInputTexts();
    this.lastOutputFromCalculation = false;
    this.currentSolution = null;
    this.primarySolution = null;
    this.currentParseLog = '';
    this.refreshSolutionToolbarMenu();
    this.markOutputStale();

    const fieldValue = this.fieldText(name).trim();
    let sourceValue = 0;
    let sourceIsInvalid = false;
    if (fieldValue) {
      const parsed = parseNumberText(fieldValue);
      if (parsed === null) sourceIsInvalid = true;
      else { sourceValue = parsed; sourceIsInvalid = parsed < 0; }
    }
    if (!fieldValue) {
      if (inCircle) { this.manualInradiusSourceKind = ''; this.manualInradiusSourceValue = 0; } else { this.manualCircumradiusSourceKind = ''; this.manualCircumradiusSourceValue = 0; }
    } else if (!sourceIsInvalid && sourceValue > 0) {
      if (inCircle) { this.manualInradiusSourceKind = sourceKind; this.manualInradiusSourceValue = sourceValue; } else { this.manualCircumradiusSourceKind = sourceKind; this.manualCircumradiusSourceValue = sourceValue; }
    }
    const circle = this.updateDerivedCircleFields(name, inCircle, sourceKind);
    const measurementSteps = this.updateDirectMeasurementFields(name);
    this.updateInputGuidance(false);
    if (circle.shown || measurementSteps.length) {
      const groups = [];
      if (circle.shown) groups.push({ title: 'Kreiswerte', steps: circle.steps, values: circle.values });
      if (measurementSteps.length) groups.push({ title: 'Direkte Werte', steps: measurementSteps, values: { ...this.lastDirectValues } });
      if (this.showHtmlOutput({ kind: 'preview', groups })) {
        this.setInputStatus('Direkte Werte berechnet. Für das ganze Dreieck ggf. weitere Angaben ergänzen.', 'info');
      }
    } else if (!fieldValue) {
      this.showHtmlOutput({ kind: 'ready' });
    }
    if (sourceIsInvalid) {
      this.highlightConflict(name);
      this.setInputStatus('Kreiswert ist noch kein gültiger positiver Zahlenwert.', 'error');
    }
    const circleIssue = sourceIsInvalid ? '' : this.circleRelationIssueMessage();
    if (circleIssue) {
      this.highlightCircleRelationFields();
      this.setInputStatus(circleIssue, 'error');
    }
    this.refreshCanvas();
  }

  // Tippen in ein Feld (TextChanged): richtige Behandlung je Feld wie im Desktop
  textChanged(name, value) {
    this.texts[name] = String(value ?? '');
    const field = FIELD[name];
    if (!field) return;
    if (field.angle) this.markAngleInputChanged(name);
    else if (field.circle) this.markCircleInputChanged(name, field.circle[0], field.circle[1]);
    else this.markMeasurementInputChanged(name);
  }

  // ---------- Einheiten und Haken ----------

  restoreAngleUnitSelection(angle, unit) {
    if (!String(unit ?? '').trim()) return;
    this.units[angle] = unit;
    this.view.setUnit(angle, unit);
  }

  handleAngleUnitChanged(angle, previousUnit, label) {
    const name = ANGLE_FIELD[angle];
    const newUnit = this.units[angle];
    if (!String(previousUnit ?? '').trim()) return newUnit;
    if (newUnit === previousUnit) return previousUnit;
    const fieldValue = this.fieldText(name).trim();
    if (!fieldValue) {
      this.recalculateKeepingSolution();
      return newUnit;
    }
    const parsed = parseAngleText(fieldValue, previousUnit);
    if (!parsed.ok) {
      this.setInputStatus(`Winkel ${label} konnte beim Einheitenwechsel nicht umgerechnet werden: ${parsed.error}`, 'error');
      this.highlightConflict(name);
      this.restoreAngleUnitSelection(angle, previousUnit);
      this.refreshCanvas();
      return previousUnit;
    }
    const radians = toRadians(parsed.value, previousUnit);
    this.setFieldText(name, inputNumberText(fromRadians(radians, newUnit)));
    this.recalculateKeepingSolution();
    this.refreshCanvas();
    return newUnit;
  }

  // SelectionChanged der Einheiten-Auswahl
  angleUnitChanged(angle, unit) {
    this.units[angle] = unit;
    if (angle === 'gamma' && this.checkRightTriangle) {
      this.setFieldText('InputAngleGamma', this.angleInputText(piValue() / 2, 'gamma'));
      this.lastAngleUnit.gamma = unit;
      this.recalculateKeepingSolution();
      return;
    }
    this.lastAngleUnit[angle] = this.handleAngleUnitChanged(angle, this.lastAngleUnit[angle], ANGLE_LABEL[angle]);
  }

  checkRightTriangleChanged(checked) {
    this.checkRightTriangle = Boolean(checked);
    this.clearAllInputs();
    if (this.checkRightTriangle) {
      // Gamma-Einheit auf Grad, γ = 90° fest (ohne Rechnung nur mit γ)
      this.restoreAngleUnitSelection('gamma', 'Grad');
      this.lastAngleUnit.gamma = 'Grad';
      this.setFieldText('InputAngleGamma', this.angleInputText(piValue() / 2, 'gamma'));
      this.readOnly.InputAngleGamma = true;
      this.view.setFieldReadOnly('InputAngleGamma', true);
      this.view.setUnitEnabled('gamma', false);
    } else {
      this.readOnly.InputAngleGamma = false;
      this.view.setFieldReadOnly('InputAngleGamma', false);
      this.view.setUnitEnabled('gamma', true);
      this.setFieldText('InputAngleGamma', '');
    }
    this.view.setChecked('CheckRightTriangle', this.checkRightTriangle);
  }

  checkCoreTriangleOnlyChanged(checked) {
    this.checkCoreTriangleOnly = Boolean(checked);
    this.view.setChecked('CheckCoreTriangleOnly', this.checkCoreTriangleOnly);
    if (this.checkCoreTriangleOnly) this.clearAutoFilledSupplementFields();
    this.recalculateKeepingSolution();
    this.refreshCanvas();
  }

  setDecimals(value) {
    const n = Number(value);
    this.dezimalstellen = Number.isInteger(n) && n >= 0 && n <= 8 ? n : 3;
    this.recalculateKeepingSolution();
    if (this.output && this.output.kind === 'preview') this.refreshPreviewOutput();
  }

  // Direktwert-Vorschau in der aktuellen Rundung neu aufbauen: dieselben Schritte wie bisher, die Felder bleiben
  // (Abweichung vom Desktop, dort wirkte die Einstellung erst beim nächsten Tippen)
  refreshPreviewOutput() {
    const groups = [];
    for (const group of this.output.groups || []) {
      if (!group || !Array.isArray(group.steps)) continue;
      if (group.title === 'Kreiswerte' && group.values) {
        const v = group.values;
        groups.push({ ...group, steps: this.circlePreviewSteps(v.inCircle, v.kind, v.source, v.radius) });
      } else if (group.title === 'Direkte Werte') {
        const titles = new Set(group.steps.map((s) => s.title));
        let steps = [];
        this.reformattingPreview = true;
        try {
          steps = this.updateDirectMeasurementFields('');
        } finally {
          this.reformattingPreview = false;
        }
        const kept = steps.filter((s) => titles.has(s.title));
        groups.push({ ...group, steps: kept.length ? kept : group.steps, values: { ...this.lastDirectValues } });
      } else {
        groups.push(group);
      }
    }
    this.showHtmlOutput({ kind: 'preview', groups });
  }

  // ---------- Ausgabe ----------

  outputContext() {
    return {
      decimals: this.dezimalstellen,
      coreOnly: this.checkCoreTriangleOnly,
      right: this.checkRightTriangle,
      units: { ...this.units },
      given: { ...this.given },
      manualPerimeterSourceKind: this.manualPerimeterSourceKind,
      manualPerimeterSourceValue: this.manualPerimeterSourceValue,
    };
  }

  showHtmlOutput(output) {
    this.output = output;
    this.outputCtx = this.outputContext();
    this.outputStale = false;
    this.view.showOutput(this.output, this.outputCtx);
    return true;
  }

  markOutputStale() {
    if (this.outputStale) return;
    if (this.output && (this.output.kind === 'solution' || this.output.kind === 'failure')) {
      this.outputStale = true;
      this.view.markOutputStale(true);
    }
  }

  showSolutionOutput(solution, parseLog) { return this.showHtmlOutput({ kind: 'solution', solution, parseLog }); }

  showFailureSolutionOutput(solution) {
    if (!solution) return false;
    return this.showHtmlOutput({ kind: 'failure', message: solution.message, solution });
  }

  showFailureOutput(message, steps) { return this.showHtmlOutput({ kind: 'failure', message, solution: null, rawSteps: steps }); }

  showInputFailure(message, badField = '') {
    this.clearAutoFilledInputTexts();
    this.resetInputFieldColors();
    if (badField) this.highlightConflict(badField);
    else this.applyFailureFieldHighlights(message);
    if (this.showFailureOutput(message, '')) this.setInputStatus(`Nicht lösbar: ${stripErrorPrefix(message)}`, 'error');
    this.refreshCanvas();
  }

  // Sprache gewechselt (ApplyLanguage)
  applyLanguage() {
    if (this.currentSolution || this.lastOutputFromCalculation) {
      this.recalculateKeepingSolution();
    } else {
      // Ohne Rechnung darf ein Sprachwechsel keine Fehlerseite erzeugen.
      this.showHtmlOutput({ kind: 'ready' });
      this.updateInputGuidance(this.countFilledInputs(this.allInputFields()) === 0);
    }
    this.refreshCanvas();
  }

  // ---------- Hover: Eingabefeld ↔ Skizze ↔ Lösungsweg ----------

  shouldPreferGivenHover(sourceName) {
    if (!FIELD[sourceName]) return false;
    return this.fieldText(sourceName).trim() !== '' && !this.isAutoFilledInputField(sourceName);
  }

  applyCanvasHoverFocus(key, sourceName, htmlKey = '', scroll = false) {
    const changed = this.canvasHoverKey !== key || this.canvasHoverSource !== sourceName;
    this.canvasHoverKey = key;
    this.canvasHoverSource = sourceName;
    if (changed) this.refreshCanvas();
    this.view.showHtmlTarget(String(htmlKey || '').trim() || key, this.shouldPreferGivenHover(sourceName), scroll, sourceName);
  }

  setCanvasHoverKey(key, sourceName, htmlKey = '') {
    this.pendingCanvasHoverKey = key;
    this.pendingCanvasHoverSource = sourceName;
    this.pendingCanvasHoverHtmlKey = htmlKey;
    if (this.activeInputHoverKey.trim()) return;
    if (this.canvasHoverKey === key && this.canvasHoverSource === sourceName) return;
    this.applyCanvasHoverFocus(key, sourceName, htmlKey, false);
  }

  clearCanvasHoverKey(key, sourceName) {
    if (this.pendingCanvasHoverKey === key && this.pendingCanvasHoverSource === sourceName) {
      this.pendingCanvasHoverKey = '';
      this.pendingCanvasHoverSource = '';
      this.pendingCanvasHoverHtmlKey = '';
    }
    if (this.activeInputHoverKey.trim()) return;
    if (this.canvasHoverKey !== key || this.canvasHoverSource !== sourceName) return;
    this.canvasHoverKey = '';
    this.canvasHoverSource = '';
    this.refreshCanvas();
    this.view.clearHtmlTarget();
  }

  activateInputSelection(key, sourceName, htmlKey = '') {
    this.activeInputHoverKey = key;
    this.activeInputHoverSource = sourceName;
    this.activeInputHoverHtmlKey = htmlKey;
    this.pendingCanvasHoverKey = '';
    this.pendingCanvasHoverSource = '';
    this.pendingCanvasHoverHtmlKey = '';
    this.applyCanvasHoverFocus(key, sourceName, htmlKey, true);
  }

  activateInputSelectionForField(name) {
    const field = FIELD[name];
    if (!field) return;
    this.activateInputSelection(field.hover, name, field.htmlKey || '');
  }

  clearActiveInputSelection(sourceName = '') {
    if (!this.activeInputHoverKey.trim()) return;
    if (sourceName.trim() && this.activeInputHoverSource !== sourceName) return;
    this.activeInputHoverKey = '';
    this.activeInputHoverSource = '';
    this.activeInputHoverHtmlKey = '';
    if (this.pendingCanvasHoverKey.trim()) {
      this.applyCanvasHoverFocus(this.pendingCanvasHoverKey, this.pendingCanvasHoverSource, this.pendingCanvasHoverHtmlKey, false);
    } else {
      if (!this.canvasHoverKey.trim() && !this.canvasHoverSource.trim()) return;
      this.canvasHoverKey = '';
      this.canvasHoverSource = '';
      this.refreshCanvas();
      this.view.clearHtmlTarget();
    }
  }

  // ---------- Stand speichern und laden (Datei, Link, Zuletzt, ↶ ↷) ----------

  // nur von Hand getippte Werte; grau ergänzte entstehen beim Laden neu
  snapshot(title = '') {
    const fields = {};
    for (const name of FIELD_NAMES) {
      const value = this.fieldText(name);
      if (value.trim() && !this.isAutoFilledInputField(name)) fields[name] = value;
    }
    if (this.checkRightTriangle) delete fields.InputAngleGamma;
    return {
      title,
      fields,
      units: { ...this.units },
      right: this.checkRightTriangle,
      coreOnly: this.checkCoreTriangleOnly,
      decimals: this.dezimalstellen,
      calculated: Boolean(this.lastOutputFromCalculation),
      solutionIndex: this.currentSolution ? this.currentSolution.solutionIndex : 1,
    };
  }

  // Stand übernehmen: wie getippt (Direktwerte, Quellen der Kreisgruppen), danach ggf. rechnen
  applyModel(model) {
    const m = sanitizeModel(model);
    this.checkCoreTriangleOnly = m.coreOnly;
    this.view.setChecked('CheckCoreTriangleOnly', m.coreOnly);
    this.dezimalstellen = m.decimals;
    for (const angle of ['alpha', 'beta', 'gamma']) {
      this.restoreAngleUnitSelection(angle, m.units[angle]);
      this.lastAngleUnit[angle] = m.units[angle];
    }
    if (m.right !== this.checkRightTriangle) {
      this.checkRightTriangleChanged(m.right);
    } else {
      this.clearAllInputs();
      if (m.right) this.setFieldText('InputAngleGamma', this.angleInputText(piValue() / 2, 'gamma'));
    }
    this.resetCurrentGivenValues();
    for (const name of FIELD_NAMES) {
      const value = m.fields[name];
      if (value === undefined || (m.right && name === 'InputAngleGamma')) continue;
      this.textChanged(name, value);
      this.view.setFieldText(name, value);
    }
    if (m.calculated) {
      this.calculate();
      if (m.solutionIndex === 2 && this.currentSolution) this.selectSolutionIndex(2);
    } else if (!Object.keys(m.fields).length) {
      this.updateInputGuidance(true);
    }
    this.refreshCanvas();
  }
}

// Ablauf beim Öffnen der Seite: zuerst der gespeicherte Stand (ohne „Zuletzt“), er wird der Anfang von ↶; danach ein
// Link (#m=…) wie jedes andere Laden (mit „Zuletzt“ und changed()). So überschreibt ein geöffneter Link das eigene
// Dreieck nicht spurlos: es steht danach in „Zuletzt“ und ist mit ↶ zurückzuholen. Die Schritte kommen als
// Funktionen, damit js/tests-ui.js die Reihenfolge ohne DOM prüfen kann.
export function startupSequence({ loadStored, recordHistory, loadLinkedHash }) {
  loadStored();
  recordHistory();
  return loadLinkedHash();
}

// Nimmt nur bekannte Felder mit passenden Typen an (Datei, Link, Speicher)
export function sanitizeModel(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const fields = {};
  const rawFields = source.fields && typeof source.fields === 'object' ? source.fields : {};
  for (const name of FIELD_NAMES) {
    const value = rawFields[name];
    if (typeof value === 'string' && value.trim()) fields[name] = value.slice(0, 80);
    else if (typeof value === 'number' && Number.isFinite(value)) fields[name] = String(value);
  }
  const units = {};
  const rawUnits = source.units && typeof source.units === 'object' ? source.units : {};
  for (const angle of ['alpha', 'beta', 'gamma']) units[angle] = ANGLE_UNITS.includes(rawUnits[angle]) ? rawUnits[angle] : 'Grad';
  const right = source.right === true;
  if (right) units.gamma = 'Grad';
  const decimals = Number.isInteger(source.decimals) && source.decimals >= 0 && source.decimals <= 8 ? source.decimals : 3;
  return {
    title: typeof source.title === 'string' ? source.title.slice(0, 200) : '',
    fields,
    units,
    right,
    coreOnly: source.coreOnly === true,
    decimals,
    calculated: source.calculated === true,
    solutionIndex: source.solutionIndex === 2 ? 2 : 1,
  };
}

// ---------- Breitbild: Grenze zwischen Skizze und Lösungsweg ----------
// Anteil der Skizze an der Breite rechts der Eingabe (ohne Griff und Abstände), 25–75 %. Ohne gespeicherten Anteil
// gilt der Standard aus css/trigobro.css (42 : 58); index.html setzt einen gespeicherten schon vor dem ersten Zeichnen.
export const SPLIT_MIN = 0.25;
export const SPLIT_MAX = 0.75;
export const SPLIT_DEFAULT = 0.42;
export const SPLIT_STEP = 0.03;
const SPLIT_GUTTER = 32; // Griff 20 px und zwei Abstände à 6 px (css/trigobro.css html.wide .results)
// Mindestbreiten der Skizze und des Lösungswegs (css/trigobro.css html.wide .results: minmax(360px, …), minmax(420px, …))
export const SPLIT_SKETCH_MIN_PX = 360;
export const SPLIT_SOLUTION_MIN_PX = 420;

export function clampSplit(r) {
  return Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, r));
}

// Nur Web (Prüfrunde 05.12., TB-18): wirksamer Bereich bei der aktuellen Breite der Ergebnisspalte (CSS-Pixel). Die
// Mindestbreiten begrenzen ihn enger als 25–75 % (bei 1400 px etwa 41–52 %); ein Wert darüber hinaus änderte nichts
// am Bild, und die Pfeiltasten liefen ins Leere.
export function splitBounds(width) {
  const avail = width - SPLIT_GUTTER;
  if (!(avail > 0) || avail < SPLIT_SKETCH_MIN_PX + SPLIT_SOLUTION_MIN_PX) return { min: SPLIT_MIN, max: SPLIT_MAX };
  const min = Math.max(SPLIT_MIN, Math.ceil(SPLIT_SKETCH_MIN_PX / avail * 1000) / 1000);
  const max = Math.min(SPLIT_MAX, Math.floor((1 - SPLIT_SOLUTION_MIN_PX / avail) * 1000) / 1000);
  return min <= max ? { min, max } : { min: SPLIT_MIN, max: SPLIT_MAX };
}

export function effectiveSplit(r, width) {
  const { min, max } = splitBounds(width);
  return Math.min(max, Math.max(min, r));
}

// gespeicherter Anteil → Zahl; null, wenn nichts, Unlesbares oder etwas ausserhalb 25–75 % gespeichert ist (Standard)
export function parseSplit(stored) {
  if (stored === null || stored === undefined || String(stored).trim() === '') return null;
  const r = Number(stored);
  return Number.isFinite(r) && r >= SPLIT_MIN && r <= SPLIT_MAX ? r : null;
}

// Spaltenanteile für grid-template-columns, mal 100: Die Summe muss mindestens 1fr sein, sonst bekäme die andere
// Spalte nur einen Teil des Rests, wenn eine auf ihr Minimum fällt
export function splitFr(r) {
  return { sketch: `${(r * 100).toFixed(1)}fr`, solution: `${((1 - r) * 100).toFixed(1)}fr` };
}

// Taste auf dem Griff → neuer Anteil; null = zurück auf den Standard (Pos1), undefined = andere Taste
export function splitForKey(current, key) {
  if (key === 'Home') return null;
  if (key !== 'ArrowLeft' && key !== 'ArrowRight') return undefined;
  const base = current === null || current === undefined ? SPLIT_DEFAULT : current;
  return clampSplit(Math.round((base + (key === 'ArrowRight' ? SPLIT_STEP : -SPLIT_STEP)) * 1000) / 1000);
}

// Zeigerposition → Anteil. x: Abstand vom linken Rand der Ergebnisspalte in sichtbaren Pixeln, zoom: Schrift-Zoom
// (sichtbare pro CSS-Pixel), width: Breite der Ergebnisspalte in CSS-Pixeln. Die Mitte des Griffs liegt 16 px rechts
// der Skizze.
export function splitAt(x, zoom, width) {
  const avail = width - SPLIT_GUTTER;
  if (!(avail > 0) || !Number.isFinite(x)) return SPLIT_DEFAULT;
  return clampSplit((x / (zoom > 0 ? zoom : 1) - SPLIT_GUTTER / 2) / avail);
}

// ======================================================================================================
// Browser
// ======================================================================================================

const STORAGE_KEY = 'trigobro-web-model-v1';
const RECENT_KEY = 'trigobro-recent';
const RECENT_MAX = 6;
const NAME_KEY = 'trigobro-name';
const THEME_KEY = 'trigobro-theme';
const THEME_ORDER = ['auto', 'light', 'dark'];
const WIDE_KEY = 'trigobro-wide';
const SPLIT_KEY = 'trigobro-wide-split';
const HISTORY_LIMIT = 100;
const HISTORY_SAME_KEY_MS = 4000;
const HISTORY_BURST_MS = 250;

// Texte der Oberfläche, die es nur im Web gibt (data-l10n="…"); Schlüssel mit Punkt kommen aus i18n.t()
const UI_TEXTS = {
  homeLink: ['← Alle Tools', '← All tools'],
  homeLinkTip: ['Zur Übersicht aller Tools', 'To the overview of all tools'],
  subtitle: ['Dreiecksrechner · Seiten, Winkel, Höhen und Kreise mit Lösungsweg', 'Triangle calculator · sides, angles, heights and circles with worked solution'],
  example: ['Beispiel', 'Example'],
  recent: ['Zuletzt', 'Recent'],
  recentTip: ['Zuletzt bearbeitete Dreiecke (im Browser gespeichert)', 'Recently edited triangles (stored in the browser)'],
  new: ['Neu', 'New'],
  newTip: ['Alle Eingaben leeren', 'Clear all inputs'],
  undo: ['Rückgängig', 'Undo'],
  undoTip: ['Rückgängig (Strg+Z)', 'Undo (Ctrl+Z)'],
  redo: ['Wiederholen', 'Redo'],
  redoTip: ['Wiederholen (Strg+Y)', 'Redo (Ctrl+Y)'],
  share: ['Link kopieren', 'Copy link'],
  save: ['Speichern', 'Save'],
  open: ['Öffnen', 'Open'],
  print: ['Drucken / PDF', 'Print / PDF'],
  wide: ['▥ Breitbild', '▥ Wide view'],
  wideSplit: ['Grenze zwischen Skizze und Lösungsweg verschieben', 'Move the border between sketch and worked solution'],
  wideSplitTip: ['Ziehen: Skizze breiter oder schmaler · Pfeiltasten ← → · Pos1 oder Doppelklick: zurücksetzen', 'Drag: sketch wider or narrower · arrow keys ← → · Home or double-click: reset'],
  language: ['Sprache', 'Language'],
  languageTip: ['Sprache der Oberfläche und des Lösungswegs', 'Language of the interface and the worked solution'],
  themeTip: ['Farbschema: automatisch, hell oder dunkel', 'Colour scheme: automatic, light or dark'],
  printTask: ['Aufgabe', 'Task'],
  printName: ['Name', 'Name'],
  printDate: ['Datum', 'Date'],
  inputs: ['Eingabe', 'Input'],
  task: ['Aufgabe', 'Task'],
  titlePlaceholder: ['Titel (optional)', 'Title (optional)'],
  namePlaceholder: ['Dein Name (steht im Ausdruck)', 'Your name (shown on the printout)'],
  sidesHelp: ['Seite a liegt gegenüber dem Winkel α, b gegenüber β, c gegenüber γ. Leere Felder sind gesucht.', 'Side a is opposite angle α, b opposite β, c opposite γ. Empty fields are unknown.'],
  // Prüfrunde 05.12., TB-23: Namen der Einheiten-Auswahlen für Vorleser
  unitAlpha: ['Einheit für α', 'Unit for α'],
  unitBeta: ['Einheit für β', 'Unit for β'],
  unitGamma: ['Einheit für γ', 'Unit for γ'],
  anglesHelp: ['Einheit je Winkel wählen. Radiant versteht auch π/2, pi/3 oder 2*pi/3.', 'Choose a unit per angle. Radians also accept π/2, pi/3 or 2*pi/3.'],
  cardTriangle: ['Fläche und Umfang', 'Area and perimeter'],
  calculate: ['Berechnen', 'Calculate'],
  calculateTip: ['Dreieck berechnen (Enter)', 'Calculate triangle (Enter)'],
  sketch: ['Skizze', 'Sketch'],
  figureReset: ['Zurücksetzen', 'Reset'],
  figureResetTip: ['Lage, Zoom und Drehung zurücksetzen (Strg+Doppelklick: nur Lage und Drehung)', 'Reset position, zoom and rotation (Ctrl+double-click: position and rotation only)'],
  figureMirror: ['Spiegeln', 'Mirror'],
  figureMirrorTip: ['Skizze spiegeln (Doppelklick)', 'Mirror the sketch (double-click)'],
  figureRotate: ['Drehen', 'Rotate'],
  figureRotateLeftTip: ['15° nach links drehen', 'Rotate 15° to the left'],
  figureRotateRightTip: ['15° nach rechts drehen', 'Rotate 15° to the right'],
  figureFont: ['Schrift der Skizze', 'Sketch font size'],
  figureFontDownTip: ['Beschriftung kleiner (Umschalt+Mausrad)', 'Smaller labels (Shift+mouse wheel)'],
  figureFontUpTip: ['Beschriftung grösser (Umschalt+Mausrad)', 'Larger labels (Shift+mouse wheel)'],
  figureView: ['Ansicht', 'View'],
  figureViewTip: ['Weitere Einstellungen der Skizze', 'More sketch settings'],
  showHelpers: ['Höhen und Hilfslinien', 'Heights and helper lines'],
  showCircles: ['In- und Umkreis', 'Incircle and circumcircle'],
  showConstruction: ['Konstruktion', 'Construction'],
  showHints: ['Hinweise in der Skizze', 'Hints in the sketch'],
  dragHelpSummary: ['Bedienung: ziehen, zoomen, drehen', 'How to use: drag, zoom, rotate'],
  dragHelp: [
    'Skizze mit der Maus oder dem Finger verschieben, mit dem Mausrad zoomen (Umschalttaste: Schriftgrösse). Mit gedrückter rechter Maustaste ziehen dreht (Umschalttaste: in 45°-Schritten), Doppelklick spiegelt, Strg+Doppelklick setzt Lage und Drehung zurück. Fährt man über ein Eingabefeld, einen Schritt im Lösungsweg oder ein Element der Skizze, werden die zugehörigen Teile überall hervorgehoben.',
    'Drag the sketch with the mouse or a finger, zoom with the mouse wheel (Shift: font size). Dragging with the right mouse button rotates (Shift: in 45° steps), double-click mirrors, Ctrl+double-click resets position and rotation. Hovering an input field, a step of the worked solution or an element of the sketch highlights the related parts everywhere.',
  ],
  solutionPath: ['Lösungsweg', 'Worked solution'],
  footerText: [
    'Dreiecksberechnung mit Sinussatz, Kosinussatz, Winkelsumme, Höhen-, Flächen- und Kreisformeln – derselbe Rechenkern wie die Desktop-App TrigoBro 15.3. Ohne Gewähr – Ergebnisse bitte selbst prüfen.',
    'Triangle calculation with the laws of sines and cosines, the angle sum, height, area and circle formulas – the same solver as the TrigoBro 15.3 desktop app. No warranty – please check the results yourself.',
  ],
  footerTests: ['Selbsttest: Rechenkern, Beispiele und Oberfläche nachgerechnet', 'Self-test: solver, examples and interface recalculated'],
  footerKatex: ['Formeln mit', 'Formulas with'],
  footerLicense: ['(MIT-Lizenz)', '(MIT licence)'],
  footerStats: ['Anonyme Besucherstatistik mit Cloudflare Web Analytics, ohne Cookies', 'Anonymous visitor statistics with Cloudflare Web Analytics, without cookies'],
};

// weitere Texte (Meldungen, Kopfzeile, Tooltips) – auch für die Tests der englischen Fassung
export const MESSAGES = {
  ownTriangle: ['Eigenes Dreieck', 'Custom triangle'],
  ownSystem: ['– eigenes Dreieck –', '– custom triangle –'],
  // kurz, und auch ohne die Beschriftung „Zuletzt“ verständlich (Prüfrunde 05.12., TB-19: „zurückholen …“ war abgeschnitten)
  recentPick: ['Verlauf …', 'History …'],
  untitled: ['ohne Titel', 'untitled'],
  justNow: ['gerade eben', 'just now'],
  yesterday: ['gestern', 'yesterday'],
  linkCopied: ['Link kopiert – er enthält das ganze Dreieck.', 'Link copied – it contains the whole triangle.'],
  linkPrompt: ['Link zum Kopieren:', 'Link to copy:'],
  linkInvalid: ['Der Link enthält kein gültiges Dreieck.', 'The link does not contain a valid triangle.'],
  opened: ['Dreieck geöffnet.', 'Triangle opened.'],
  fileInvalid: ['Die Datei enthält kein gültiges TrigoBro-Dreieck.', 'The file does not contain a valid TrigoBro triangle.'],
  undone: ['Rückgängig gemacht', 'Undone'],
  redone: ['Wiederholt', 'Redone'],
  restored: ['wieder geladen.', 'restored.'],
  stale: ['Eingabe geändert – mit Enter oder „Berechnen“ neu rechnen.', 'Input changed – press Enter or “Calculate” to recalculate.'],
  printTitle: ['Dreiecksberechnung', 'Triangle calculation'],
  themeAuto: ['◐ Auto', '◐ Auto'],
  themeLight: ['☀ Hell', '☀ Light'],
  themeDark: ['☾ Dunkel', '☾ Dark'],
  wideTip: ['Breitbild: Skizze und Lösungsweg nebeneinander, die Eingabe links daneben (für breite Bildschirme)', 'Wide view: sketch and worked solution side by side, with the input on the left (for wide screens)'],
  wideOffTip: ['Breitbild aus: Lösungsweg wieder unter der Skizze', 'Wide view off: worked solution back below the sketch'],
  wideOn: ['Breitbild: Eingabe, Skizze und Lösungsweg nebeneinander.', 'Wide view: input, sketch and worked solution side by side.'],
  wideOff: ['Lösungsweg wieder unter der Skizze.', 'Worked solution back below the sketch.'],
  wideSplitReset: ['Skizze und Lösungsweg wieder in der Standardbreite.', 'Sketch and worked solution back to the default width.'],
  stepToggle: ['Rechnung auf- oder zuklappen', 'Show or hide the calculation'],
  modeOverview: ['Übersicht', 'Overview'],
  modeOverviewTip: ['Je Schritt Titel und Ergebnis; die Rechnung klappt per Klick auf', 'Title and result per step; click to show the calculation'],
  modeExam: ['Prüfung', 'Exam'],
  modeExamTip: ['Alles offen, ohne Erklärungen: nur Formeln mit Zahlen und Ergebnisse', 'Everything open, without explanations: only formulas with numbers and results'],
  modeExplain: ['Erklärt', 'Explained'],
  modeExplainTip: ['Alles offen, mit den Erklärungen zu jedem Schritt', 'Everything open, with the explanation of each step'],
  modeGroup: ['Darstellung des Lösungswegs', 'Display of the worked solution'],
  zoomGroup: ['Schriftgrösse', 'Font size'],
  zoomSmaller: ['Schrift kleiner', 'Smaller text'],
  zoomBigger: ['Schrift grösser', 'Larger text'],
  zoomReset: ['Schriftgrösse zurück auf 100 %', 'Reset font size to 100 %'],
  solutionSwitch: ['Lösung wählen', 'Choose solution'],
  figureEmpty: ['Die Skizze erscheint nach der Berechnung.', 'The sketch appears after the calculation.'],
};

const msg = (key) => text(MESSAGES[key][0], MESSAGES[key][1]);
export function uiTextTable() { return { ...UI_TEXTS, ...MESSAGES }; }

// Tooltips der Felder (ConfigureInputTooltips)
function inputTooltip(name) {
  const angleUnitHint = text('Radiant akzeptiert auch π/2, pi/3, 2*pi/3 oder 1.5708 rad.', 'Radians also accepts π/2, pi/3, 2*pi/3 or 1.5708 rad.');
  switch (name) {
    case 'InputSideA': return `${t('input.side_a')}\n${text('Gegenüber Winkel Alpha (α).', 'Opposite angle Alpha (α).')}`;
    case 'InputSideB': return `${t('input.side_b')}\n${text('Gegenüber Winkel Beta (β).', 'Opposite angle Beta (β).')}`;
    case 'InputSideC': return `${t('input.side_c')}\n${text('Gegenüber Winkel Gamma (γ).', 'Opposite angle Gamma (γ).')}`;
    case 'InputAngleAlpha': return `${text('Winkel Alpha (α)', 'Angle Alpha (α)')}\n${text('Zwischen den Seiten b und c, gegenüber Seite a.', 'Between sides b and c, opposite side a.')}\n${angleUnitHint}`;
    case 'InputAngleBeta': return `${text('Winkel Beta (β)', 'Angle Beta (β)')}\n${text('Zwischen den Seiten a und c, gegenüber Seite b.', 'Between sides a and c, opposite side b.')}\n${angleUnitHint}`;
    case 'InputAngleGamma': return `${text('Winkel Gamma (γ)', 'Angle Gamma (γ)')}\n${text('Zwischen den Seiten a und b, gegenüber Seite c.', 'Between sides a and b, opposite side c.')}\n${angleUnitHint}`;
    case 'InputHeightA': return `${text('Höhe zu a, h(a)', 'Height to a, h(a)')}\n${text('Senkrechte Höhe auf Seite a.', 'Perpendicular height to side a.')}`;
    case 'InputHeightB': return `${text('Höhe zu b, h(b)', 'Height to b, h(b)')}\n${text('Senkrechte Höhe auf Seite b.', 'Perpendicular height to side b.')}`;
    case 'InputHeightC': return `${text('Höhe zu c, h(c)', 'Height to c, h(c)')}\n${text('Senkrechte Höhe auf Seite c.', 'Perpendicular height to side c.')}`;
    case 'InputArea': return `${t('input.area')}\n${text('Dreiecksfläche.', 'Triangle area.')}`;
    case 'InputPerimeter': return `${t('input.perimeter')}\n${text('Summe der Seiten: U = a + b + c.', 'Sum of the sides: U = a + b + c.')}`;
    case 'InputSemiperimeter': return `${text('Halbumfang s', 'Semiperimeter s')}\ns = U / 2.`;
    case 'InputInradius': return `${text('Inkreisradius r', 'Incircle radius r')}\n${text('Radius des eingeschriebenen Kreises.', 'Radius of the inscribed circle.')}`;
    case 'InputIncircleDiameter': return `${text('Inkreisdurchmesser dᵢ', 'Incircle diameter dᵢ')}\ndᵢ = 2r.`;
    case 'InputIncircleCircumference': return `${text('Inkreisumfang Uᵢ', 'Incircle circumference Uᵢ')}\nUᵢ = 2πr.`;
    case 'InputIncircleArea': return `${text('Inkreisfläche Fᵢ', 'Incircle area Fᵢ')}\nFᵢ = πr².`;
    case 'InputCircumradius': return `${text('Umkreisradius R', 'Circumcircle radius R')}\n${text('Radius des Kreises durch alle Eckpunkte.', 'Radius of the circle through all vertices.')}`;
    case 'InputCircumcircleDiameter': return `${text('Umkreisdurchmesser dᵤ', 'Circumcircle diameter dᵤ')}\ndᵤ = 2R.`;
    case 'InputCircumcircleCircumference': return `${text('Umkreisumfang Uᵤ', 'Circumcircle circumference Uᵤ')}\nUᵤ = 2πR.`;
    case 'InputCircumcircleArea': return `${text('Umkreisfläche Fᵤ', 'Circumcircle area Fᵤ')}\nFᵤ = πR².`;
    default: return '';
  }
}

function unitTooltip(angle) {
  const angleUnitHint = text('Radiant akzeptiert auch π/2, pi/3, 2*pi/3 oder 1.5708 rad.', 'Radians also accepts π/2, pi/3, 2*pi/3 or 1.5708 rad.');
  const names = { alpha: ['Alpha (α)', 'Alpha (α)'], beta: ['Beta (β)', 'Beta (β)'], gamma: ['Gamma (γ)', 'Gamma (γ)'] };
  return `${text(`Einheit für Winkel ${names[angle][0]}.`, `Unit for angle ${names[angle][1]}.`)}\n${angleUnitHint}`;
}

// ---------- Kodierung für Link und Speicher ----------

function encodeModel(model) {
  const bytes = new TextEncoder().encode(JSON.stringify({ v: 1, model }));
  let binary = '';
  bytes.forEach((b) => { binary += String.fromCharCode(b); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeModel(textValue) {
  const base64 = textValue.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  return modelFromData(JSON.parse(new TextDecoder().decode(bytes)));
}

// Nur Web (Prüfrunde 05.12., TB-17): Link- bzw. Dateiinhalt ohne Felder (z. B. {"x":1}) ist kein Dreieck. Früher
// wurde er als leeres Modell geladen und leerte die Eingaben ohne Meldung; jetzt gilt er als ungültig, der Stand bleibt.
export function modelFromData(data) {
  const model = data && typeof data === 'object' && data.model && typeof data.model === 'object' ? data.model : data;
  if (!model || typeof model !== 'object' || !model.fields || typeof model.fields !== 'object' || Array.isArray(model.fields)) {
    throw new Error('kein Dreieck');
  }
  return sanitizeModel(model);
}

function load(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function save(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // privates Fenster o. Ä.: ohne Speicher weiterarbeiten
  }
}

function init() {
  const $ = (id) => document.getElementById(id);
  const inputsBox = $('inputs');
  const app = {
    exampleId: '',
    title: '',
    figure: { zoom: 0.9, offsetX: 0, offsetY: 0, rotation: 0, mirror: false, fontSize: 14, showHelpers: true, showCircles: true, showConstruction: false, showHints: false },
    linkedKey: '',
    linkedSource: '',
    figureHover: '',
  };

  // ---------- Ansicht (DOM) ----------
  const fieldEl = Object.fromEntries(FIELD_NAMES.map((name) => [name, $(name)]));
  const unitEl = { alpha: $('PopupAngleAlphaUnit'), beta: $('PopupAngleBetaUnit'), gamma: $('PopupAngleGammaUnit') };
  let figureFrame = 0;
  let lastFigureSize = '';
  const setHtml = (element, value) => {
    if (element.__html === value) return false;
    element.__html = value;
    element.innerHTML = value;
    return true;
  };

  // Felder: Text aus dem Modell (win.texts, voller Wert); grau ergänzte Felder zeigen ihn gerundet, der volle Wert
  // steht im Tooltip. Getippte Felder zeigen genau, was getippt wurde.
  const fieldAuto = {};
  let winRef = null;
  function renderField(name) {
    const el = fieldEl[name];
    if (!el) return;
    const full = winRef ? winRef.fieldText(name) : el.value;
    const isAuto = Boolean(fieldAuto[name]);
    const shown = isAuto ? autoFieldDisplayText(full, winRef ? winRef.dezimalstellen : 3) : full;
    if (el.value !== shown) el.value = shown;
    const tip = inputTooltip(name);
    const title = isAuto && full.trim() && shown !== full.trim() ? `${tip}\n${text('Voller Wert', 'Full value')}: ${full.trim()}` : tip;
    if (el.title !== title) el.title = title;
    // Nur Web (Prüfrunde 05.12., TB-23): Vorleser nennen den vollen Namen („Seite a“, „Winkel Alpha (α)“), nicht nur „a“
    const label = tip.split('\n')[0];
    if (el.getAttribute('aria-label') !== label) el.setAttribute('aria-label', label);
    fitField(el);
  }
  // Nur Web (Prüfrunde 05.12., TB-13): Passt der Wert nicht ins Feld, wird die Schrift in zwei Stufen kleiner, statt
  // dass die letzten Ziffern unsichtbar wegfallen (29.32470 statt 29.324701); reicht auch das nicht, zeigt „…“ den Schnitt.
  // scrollWidth ist ganzzahlig gerundet und übersieht Bruchteile eines Pixels (dann zeigt das Feld schon „…“); darum
  // zusätzlich die Textbreite mit der Schrift des Felds messen
  const measure = document.createElement('canvas').getContext('2d');
  function fieldOverflows(el) {
    if (el.scrollWidth > el.clientWidth) return true;
    const style = getComputedStyle(el);
    measure.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    if ('letterSpacing' in measure) measure.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
    const room = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return measure.measureText(el.value).width > room - 1;
  }
  function fitField(el) {
    el.classList.remove('tb-fit-1', 'tb-fit-2');
    if (!el.value || !el.offsetWidth || !fieldOverflows(el)) return;
    el.classList.add('tb-fit-1');
    if (fieldOverflows(el)) el.classList.replace('tb-fit-1', 'tb-fit-2');
  }
  function refreshAllFields() {
    FIELD_NAMES.forEach(renderField);
  }
  window.addEventListener('resize', () => FIELD_NAMES.forEach((name) => fieldEl[name] && fitField(fieldEl[name])));

  const view = {
    setFieldText(name) { renderField(name); },
    setFieldVisual(name, { auto: isAuto, mark }) {
      const el = fieldEl[name];
      if (!el) return;
      fieldAuto[name] = isAuto;
      el.classList.toggle('auto', isAuto);
      el.classList.toggle('invalid', mark === 'invalid');
      el.classList.toggle('suggest', mark === 'suggest');
      renderField(name);
    },
    setFieldReadOnly(name, readOnly) { if (fieldEl[name]) fieldEl[name].readOnly = readOnly; },
    setUnit(angle, unit) { if (unitEl[angle]) unitEl[angle].value = unit; },
    setUnitEnabled(angle, enabled) { if (unitEl[angle]) unitEl[angle].disabled = !enabled; },
    setChecked(id, value) { if ($(id)) $(id).checked = value; },
    setStatus(textValue, level) {
      const el = $('inputStatus');
      el.textContent = auto(textValue);
      el.className = `tb-status is-${level || 'info'}`;
      // die rot markierten Felder erst nach dem Handler (HighlightConflict folgt oft nach SetInputStatus)
      queueMicrotask(renderIssues);
    },
    showOutput(output, ctx) { renderCards(output, ctx); },
    markOutputStale(stale) { renderStale(stale); },
    refreshCanvas() { scheduleFigure(); },
    refreshSolutionMenu() { renderSolutionSwitch(); },
    showHtmlTarget(key, preferGiven, scroll) { highlightKey(key, preferGiven, scroll); },
    clearHtmlTarget() { highlightKey('', false, false); },
  };
  const win = new MainWindow(view);
  winRef = win;

  // ---------- Karten rechts ----------

  function renderTaskTitle() {
    const example = exampleById(app.exampleId);
    const title = app.title.trim();
    const exampleTitle = example ? text(example.title, example.titleEn) : '';
    if (title) {
      const sameAsExample = example && (title === example.title || title === example.titleEn);
      setHtml($('taskTitle'), `<strong>${escapeHtml(sameAsExample ? exampleTitle : title)}</strong>${sameAsExample ? `<span>${escapeHtml(text(example.source, example.sourceEn))}</span>` : ''}`);
    } else {
      setHtml($('taskTitle'), `<strong>${escapeHtml(msg('ownTriangle'))}</strong>`);
    }
  }

  // Stufe „Erklärt“: „Warum?“-Boxen zu jedem Schritt (js/explain.js); Übersicht und Prüfung ohne
  const explainMode = () => document.documentElement.dataset.solMode === 'explain';

  function renderCards(output, ctx) {
    const cards = renderOutput(output, { ...ctx, explain: explainMode() });
    renderTaskTitle();
    setHtml($('summary'), cards.summary);
    setHtml($('messages'), '');
    $('resultCard').hidden = !cards.showResult;
    setHtml($('result'), cards.result);
    setHtml($('solution'), cards.solution);
    enhanceSteps($('solution'));
    localizeStepToggles($('solution'));
    // Neuaufbau ohne neue Rechnung (Stufe gewechselt): eine veraltete Ausgabe bleibt als veraltet markiert
    renderStale(Boolean(win.outputStale));
    renderSolutionSwitch();
    if (win.activeInputHoverKey) highlightKey(win.activeInputHoverHtmlKey || win.activeInputHoverKey, win.shouldPreferGivenHover(win.activeInputHoverSource), false);
    // KaTeX fehlt noch (Skript lädt verzögert): nach dem Laden einmal neu setzen
    if (!window.katex && !renderCards.waiting) {
      renderCards.waiting = true;
      window.addEventListener('load', () => {
        $('solution').__html = null;
        $('result').__html = null;
        $('summary').__html = null;
        renderCards(win.output, win.outputCtx);
      }, { once: true });
    }
  }

  // Unter der Statuszeile: Sprung zu den rot markierten Feldern (wichtig auf dem Handy, wo das Feld weit oben liegt)
  function renderIssues() {
    const bad = win.status.level === 'error' ? FIELD_NAMES.filter((name) => win.marks[name] === 'invalid') : [];
    setHtml($('inputIssues'), bad.map((name) => `<li class="error"><button type="button" data-goto="${name}">${escapeHtml(inputTooltip(name).split('\n')[0])}</button></li>`).join(''));
  }

  function renderStale(stale) {
    setHtml($('messages'), stale ? `<p class="tb-warning">${escapeHtml(msg('stale'))}</p>` : '');
  }

  function localizeStepToggles(root) {
    root.querySelectorAll('.sol-step h3[title]').forEach((h3) => { h3.title = msg('stepToggle'); });
  }

  function renderSolutionSwitch() {
    const box = $('solutionSwitch');
    const current = win.currentSolution;
    if (!current || !current.alternativeSolution) {
      box.hidden = true;
      setHtml(box, '');
      return;
    }
    const first = current.solutionIndex === 2 ? current.alternativeSolution : current;
    const second = current.solutionIndex === 2 ? current : current.alternativeSolution;
    box.hidden = false;
    setHtml(box, `<div class="d-seg" role="radiogroup" aria-label="${escapeHtml(msg('solutionSwitch'))}">${[first, second].map((s) => `<button type="button" role="radio" data-solution="${s.solutionIndex}"`
      + ` class="${s === current ? 'on' : ''}" aria-checked="${s === current}" title="${escapeHtml(solutionMenuItemText(s, win.dezimalstellen))}">${escapeHtml(t('toolbar.solution'))} ${s.solutionIndex}</button>`).join('')}</div>`);
  }

  // ---------- Hervorheben über die Schlüssel (trigobroScrollToKey) ----------

  const SECTION_CORE = ['calculation', 'direct', 'circle'];
  const SECTION_EXTRA = ['other', 'formulas'];
  function sectionOf(el) {
    const section = el.closest('[data-section]');
    return section ? section.dataset.section : '';
  }
  function pickTarget(root, key, primary, sections) {
    const all = [...root.querySelectorAll(primary ? '[data-primary-key]' : '[data-scroll-keys]')];
    return all.find((el) => sectionOf(el) !== 'status' && (!sections || sections.includes(sectionOf(el)))
      && (primary ? el.dataset.primaryKey === key : ` ${el.dataset.scrollKeys} `.includes(` ${key} `))) || null;
  }
  function findScrollTarget(key, preferGiven) {
    const solution = $('solution');
    const result = $('result');
    const inSections = (sections, allowSecondary) => pickTarget(solution, key, true, sections) || (allowSecondary ? pickTarget(solution, key, false, sections) : null);
    let target = null;
    if (preferGiven) target = inSections(['given'], false);
    if (!target) target = inSections(SECTION_CORE, true);
    if (!target) target = inSections(SECTION_EXTRA, true);
    if (!target && !preferGiven) target = inSections(['given'], false);
    if (!target) target = pickTarget(result, key, true, null);
    return target;
  }
  // Skizzen-Schlüssel der Kreise → Schlüssel im Lösungsweg
  const HTML_KEY_FOR = { incircle: 'inradius', circumcircle: 'circumradius' };
  function highlightKey(rawKey, preferGiven, scroll) {
    const key = HTML_KEY_FOR[rawKey] || rawKey;
    document.querySelectorAll('.tb-hl, .tb-hl-active').forEach((el) => el.classList.remove('tb-hl', 'tb-hl-active'));
    if (!key) return;
    const matches = [...document.querySelectorAll('#solution [data-scroll-keys], #result [data-scroll-keys]')]
      .filter((el) => ` ${el.dataset.scrollKeys} `.includes(` ${key} `));
    matches.forEach((el) => el.classList.add('tb-hl'));
    const target = findScrollTarget(key, preferGiven);
    if (target) {
      target.classList.add('tb-hl', 'tb-hl-active');
      if (scroll && twoColumns()) {
        const details = target.closest('details');
        if (!details || details.open) target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  }
  // breites Fenster: Eingabe links fest, rechts scrollt die Seite (nur dann zum Ziel scrollen)
  function twoColumns() {
    return getComputedStyle(inputsBox).position === 'sticky';
  }

  // Hover im Lösungsweg, im Ergebnis oder in der Skizze → Skizze und Eingabefelder
  function linkKey(key, source) {
    if (key === app.linkedKey && source === app.linkedSource) return;
    app.linkedKey = key;
    app.linkedSource = source;
    const target = KEY_TARGETS[key];
    document.querySelectorAll('.tb-in.tb-linked').forEach((el) => el.classList.remove('tb-linked'));
    if (target) target[1].forEach((name) => fieldEl[name] && fieldEl[name].classList.add('tb-linked'));
    // Skizze: Fokus auf das Element (aus der Skizze selbst wie aus Lösungsweg und Ergebnis)
    app.figureHover = target ? target[0] : canvasHoverKey(key);
    app.figureHoverSource = target && target[1].length === 1 ? target[1][0] : '';
    scheduleFigure();
    if (source === 'figure') highlightKey(key, false, false);
  }
  function unlinkKey() {
    if (!app.linkedKey && !app.figureHover) return;
    const fromFigure = app.linkedSource === 'figure';
    app.linkedKey = '';
    app.linkedSource = '';
    app.figureHover = '';
    app.figureHoverSource = '';
    document.querySelectorAll('.tb-in.tb-linked').forEach((el) => el.classList.remove('tb-linked'));
    if (fromFigure) {
      // zurück auf das, was das Eingabefeld unter der Maus bzw. mit dem Fokus zeigt
      const key = win.canvasHoverKey ? ((FIELD[win.canvasHoverSource] && FIELD[win.canvasHoverSource].htmlKey) || win.canvasHoverKey) : '';
      highlightKey(key, false, false);
    }
    scheduleFigure();
  }

  // ---------- Skizze ----------

  function figureSize() {
    const box = $('figure');
    const width = Math.max(260, Math.round(box.clientWidth || 640));
    let height = Math.round(Math.max(260, Math.min(560, width * 0.62)));
    // Breitbild: die Skizze klebt oben und soll ganz ins Fenster passen
    if (wideActive()) height = Math.max(260, Math.min(height, figureRoom()));
    return { width, height };
  }

  // Breitbild eingeschaltet und wirksam (unter 1400 px blendet die CSS den Griff aus: dann wie gewohnt)
  function wideActive() {
    return document.documentElement.classList.contains('wide') && getComputedStyle($('wideSplit')).display !== 'none';
  }

  // Platz für die Skizze im Fenster: ohne Kopfzeile, Kartenkopf, Bedienhilfe und Ränder (in CSS-Pixeln, Schrift-Zoom
  // berücksichtigt)
  function figureRoom() {
    const root = document.documentElement;
    const style = getComputedStyle(root);
    const zoom = parseFloat(style.zoom) || 1;
    const topbar = parseFloat(style.getPropertyValue('--topbar-h')) || 62;
    const chrome = $('figureCard').offsetHeight - $('figure').offsetHeight;
    return Math.floor(window.innerHeight / zoom - topbar - chrome - 24);
  }

  function figureState() {
    const { width, height } = figureSize();
    const angleUnits = {};
    for (const angle of ['alpha', 'beta', 'gamma']) angleUnits[angle] = { name: win.units[angle], symbol: shortSymbol(win.units[angle]) };
    return {
      solution: win.currentSolution,
      width,
      height,
      zoom: app.figure.zoom,
      offsetX: app.figure.offsetX,
      offsetY: app.figure.offsetY,
      rotationDegrees: app.figure.rotation,
      mirror: app.figure.mirror,
      decimals: win.dezimalstellen,
      labelFontSize: app.figure.fontSize,
      coreOnly: win.checkCoreTriangleOnly,
      hoverKey: app.figureHover || win.canvasHoverKey,
      hoverSourceName: app.figureHover ? (app.figureHoverSource || '') : win.canvasHoverSource,
      angleUnits,
      watermarkText: 'TrigoBro',
      // eingeschaltet: Standard der Skizze (aus bei „Nur Seiten/Winkel“), ausgeschaltet: aus
      showHelpers: app.figure.showHelpers ? undefined : false,
      showHints: app.figure.showHints,
      showCircles: app.figure.showCircles ? undefined : false,
      // aus: wie Desktop nur die überfahrene Höhe; ein: alle Konstruktionslinien
      showConstruction: app.figure.showConstruction ? true : null,
    };
  }

  function drawFigure() {
    figureFrame = 0;
    const box = $('figure');
    const state = figureState();
    lastFigureSize = `${state.width}x${state.height}`;
    let svg = '';
    try {
      svg = renderTriangleSvg(state);
    } catch (error) {
      console.error(error);
      svg = '';
    }
    box.innerHTML = svg || `<p class="tb-empty">${escapeHtml(msg('figureEmpty'))}</p>`;
    $('figureFontValue').textContent = String(app.figure.fontSize);
  }

  function scheduleFigure() {
    if (figureFrame) return;
    figureFrame = requestAnimationFrame(drawFigure);
  }

  function setFigure(changes) {
    Object.assign(app.figure, changes);
    app.figure.fontSize = Math.max(10, Math.min(30, Math.round(app.figure.fontSize)));
    app.figure.zoom = Math.max(0.3, Math.min(3, app.figure.zoom));
    app.figure.rotation = ((app.figure.rotation % 360) + 360) % 360;
    storeState();
    scheduleFigure();
  }

  // ---------- Kopfzeile, Sprache, Texte ----------

  function applyLocalization() {
    const lang = currentLanguage();
    document.documentElement.lang = lang;
    document.title = text('TrigoBro – Dreiecksrechner', 'TrigoBro – Triangle calculator');
    const value = (key) => {
      if (UI_TEXTS[key]) return text(UI_TEXTS[key][0], UI_TEXTS[key][1]);
      return t(key);
    };
    document.querySelectorAll('[data-l10n]').forEach((el) => { el.textContent = value(el.dataset.l10n); });
    document.querySelectorAll('[data-l10n-title]').forEach((el) => { el.title = value(el.dataset.l10nTitle); });
    document.querySelectorAll('[data-l10n-aria]').forEach((el) => { el.setAttribute('aria-label', value(el.dataset.l10nAria)); });
    document.querySelectorAll('[data-l10n-placeholder]').forEach((el) => { el.placeholder = value(el.dataset.l10nPlaceholder); });
    // Haken mit Tooltip wie Desktop
    $('rightLabel').title = `${t('ui.right_triangle')}\n${t('ui.right_triangle_tip')}`;
    $('coreLabel').title = `${t('ui.core_only')}\n${t('ui.core_only_tip_long')}`;
    $('decimalsSelect').title = t('toolbar.decimals_tip');
    refreshAllFields();
    for (const angle of ['alpha', 'beta', 'gamma']) {
      const select = unitEl[angle];
      const selected = win.units[angle];
      select.innerHTML = ANGLE_UNITS.map((unit) => `<option value="${escapeHtml(unit)}">${escapeHtml(displayName(unit))}</option>`).join('');
      select.value = selected;
      select.title = unitTooltip(angle);
    }
    const languageSelect = $('languageSelect');
    [...languageSelect.options].forEach((option) => { option.textContent = languageDisplayName(option.value || 'system'); });
    languageSelect.value = isUsingSystemLanguage() ? '' : lang;
    // Titel eines Beispiels in der neuen Sprache
    const example = exampleById(app.exampleId);
    if (example && (app.title === example.title || app.title === example.titleEn)) {
      app.title = text(example.title, example.titleEn);
      $('titleInput').value = app.title;
    }
    renderExampleSelect();
    renderRecent();
    applyWide(document.documentElement.classList.contains('wide'));
    applyTheme(themeChoice());
    localizeSharedControls();
    renderTaskTitle();
  }

  // Knöpfe aus shared/ui-prefs.js (Byte für Byte mit StatiCulator geteilt): Sie übersetzen sich selbst
  // (shared/i18n.js, Sprache aus js/shared-lang.js), aber nur beim Aufbau und – die Schriftgrösse – nach einem Klick.
  // Nach einem Sprachwechsel ohne Neuladen hier nachführen; die Stufen tragen dabei TrigoBros eigene Tooltips.
  function localizeSharedControls() {
    const modes = { overview: ['modeOverview', 'modeOverviewTip'], exam: ['modeExam', 'modeExamTip'], explain: ['modeExplain', 'modeExplainTip'] };
    const solMode = $('solMode');
    solMode.setAttribute('aria-label', msg('modeGroup'));
    solMode.querySelectorAll('button[data-mode]').forEach((button) => {
      const [label, tip] = modes[button.dataset.mode] || [];
      if (!label) return;
      button.textContent = msg(label);
      button.title = msg(tip);
    });
    const zoom = $('zoomControl');
    zoom.setAttribute('aria-label', msg('zoomGroup'));
    const down = zoom.querySelector('[data-zoom="-1"]');
    const up = zoom.querySelector('[data-zoom="1"]');
    const reset = zoom.querySelector('[data-zoom="0"]');
    if (down) { down.title = msg('zoomSmaller'); down.setAttribute('aria-label', msg('zoomSmaller')); }
    if (up) { up.title = msg('zoomBigger'); up.setAttribute('aria-label', msg('zoomBigger')); }
    // Vorlesetext gleich wie nach einem Klick (ui-prefs.js, derselbe Schlüssel im gemeinsamen Wörterbuch)
    if (reset) { reset.title = msg('zoomReset'); reset.setAttribute('aria-label', sharedTr`Schriftgrösse ${parseInt(reset.textContent, 10) || 100} %, zurück auf 100 %`); }
  }

  function renderExampleSelect() {
    const select = $('exampleSelect');
    select.innerHTML = `<option value="">${escapeHtml(msg('ownSystem'))}</option>`
      + EXAMPLES.map((e) => `<option value="${e.id}">${escapeHtml(text(e.title, e.titleEn))}</option>`).join('');
    select.value = app.exampleId || '';
  }

  // ---------- Farbschema ----------

  let themeMemory = 'auto';
  function themeChoice() {
    const stored = load(THEME_KEY);
    return THEME_ORDER.includes(stored) ? stored : themeMemory;
  }
  function applyTheme(choice) {
    themeMemory = choice;
    const dark = choice === 'dark' || (choice === 'auto' && !!window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    $('themeButton').textContent = msg(choice === 'light' ? 'themeLight' : choice === 'dark' ? 'themeDark' : 'themeAuto');
  }

  // ---------- Speichern, Zuletzt, Rückgängig ----------

  function currentModel() {
    return win.snapshot(app.title);
  }

  function storeState() {
    save(STORAGE_KEY, JSON.stringify({ model: currentModel(), exampleId: app.exampleId, figure: app.figure }));
  }

  const undoHistory = { undo: [], redo: [], current: null, lastChange: 0, lastKey: null };
  let historyKey = null;
  const modelKey = () => JSON.stringify({ model: currentModel(), exampleId: app.exampleId });

  function recordHistory() {
    const now = modelKey();
    const key = historyKey;
    historyKey = null;
    if (undoHistory.current === null) {
      undoHistory.current = now;
      updateHistoryButtons();
      return;
    }
    if (now === undoHistory.current) return;
    const time = Date.now();
    const since = time - undoHistory.lastChange;
    const merge = since < HISTORY_BURST_MS || (key !== null && key === undoHistory.lastKey && since < HISTORY_SAME_KEY_MS);
    if (!merge) {
      undoHistory.undo.push(undoHistory.current);
      if (undoHistory.undo.length > HISTORY_LIMIT) undoHistory.undo.shift();
    }
    undoHistory.lastChange = time;
    undoHistory.lastKey = key;
    undoHistory.redo = [];
    undoHistory.current = now;
    updateHistoryButtons();
  }

  function updateHistoryButtons() {
    $('undoButton').disabled = !undoHistory.undo.length;
    $('redoButton').disabled = !undoHistory.redo.length;
  }

  function changed(key = null) {
    historyKey = key;
    storeState();
    recordHistory();
  }

  function stepHistory(back) {
    const from = back ? undoHistory.undo : undoHistory.redo;
    const to = back ? undoHistory.redo : undoHistory.undo;
    if (!from.length) return;
    to.push(undoHistory.current);
    const snapshot = JSON.parse(from.pop());
    loadModel(snapshot.model, snapshot.exampleId || '', { remember: false });
    undoHistory.current = modelKey();
    undoHistory.lastChange = 0;
    updateHistoryButtons();
    storeState();
    toast(msg(back ? 'undone' : 'redone'));
  }

  function loadModel(model, exampleId = '', { remember = true } = {}) {
    if (remember) rememberCurrent();
    const m = sanitizeModel(model);
    app.exampleId = exampleId && exampleById(exampleId) ? exampleId : '';
    app.title = m.title;
    // Titel eines Beispiels in der aktuellen Sprache
    const example = exampleById(app.exampleId);
    if (example && (m.title === example.title || m.title === example.titleEn)) app.title = text(example.title, example.titleEn);
    $('titleInput').value = app.title;
    $('decimalsSelect').value = String(m.decimals);
    resetSteps();
    win.applyModel(m);
    renderExampleSelect();
    renderTaskTitle();
  }

  function readRecent() {
    try {
      const list = JSON.parse(load(RECENT_KEY) || '[]');
      return Array.isArray(list) ? list.filter((entry) => entry && entry.model && typeof entry.key === 'string') : [];
    } catch {
      return [];
    }
  }

  const triangleKey = (model) => {
    const m = sanitizeModel(model);
    return JSON.stringify({ fields: m.fields, units: m.units, right: m.right });
  };

  // bevor ein anderes Dreieck geladen wird: das bisherige merken, wenn es etwas Eigenes ist
  function rememberCurrent() {
    const model = currentModel();
    if (!Object.keys(model.fields).length) return;
    const key = triangleKey(model);
    const example = exampleById(app.exampleId);
    if (example && triangleKey(example.model) === key) return;
    const list = readRecent().filter((entry) => entry.key !== key);
    const label = model.title.trim() || Object.entries(model.fields).slice(0, 3).map(([name, value]) => `${SYMBOL[FIELD[name].c] || FIELD[name].c} = ${value}`).join(', ');
    list.unshift({ key, title: label, at: Date.now(), model });
    save(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX)));
    renderRecent();
  }

  function agoText(time) {
    const minutes = Math.round((Date.now() - time) / 60000);
    if (minutes < 1) return msg('justNow');
    if (minutes < 60) return text(`vor ${minutes} min`, `${minutes} min ago`);
    const hours = Math.round(minutes / 60);
    if (hours < 24) return text(`vor ${hours} h`, `${hours} h ago`);
    const days = Math.round(hours / 24);
    return days === 1 ? msg('yesterday') : text(`vor ${days} Tagen`, `${days} days ago`);
  }

  function renderRecent() {
    const list = readRecent();
    $('recentPicker').hidden = !list.length;
    $('recentSelect').innerHTML = `<option value="">${escapeHtml(msg('recentPick'))}</option>`
      + list.map((entry, i) => `<option value="${i}">${escapeHtml(entry.title || msg('untitled'))} · ${escapeHtml(agoText(entry.at))}</option>`).join('');
    $('recentSelect').value = '';
  }

  function toast(message) {
    const element = $('toast');
    element.textContent = message;
    element.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { element.hidden = true; }, 2600);
  }

  async function copyShareLink() {
    // nur in die Zwischenablage, nicht in die Adresszeile (sonst lädt F5 später diesen Stand)
    const url = `${location.origin}${location.pathname}#m=${encodeModel(currentModel())}`;
    try {
      await navigator.clipboard.writeText(url);
      toast(msg('linkCopied'));
    } catch {
      window.prompt(msg('linkPrompt'), url);
    }
  }

  function fileName() {
    return (app.title || 'trigobro').replace(/[^\wäöüÄÖÜ.-]+/g, '_').slice(0, 60) || 'trigobro';
  }

  function saveFile() {
    const blob = new Blob([JSON.stringify({ app: 'TrigoBro Web', v: 1, model: currentModel() }, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `${fileName()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  function openFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        loadModel(modelFromData(data), '');
        changed();
        toast(msg('opened'));
      } catch {
        toast(msg('fileInvalid'));
      }
    };
    reader.readAsText(file);
  }

  function loadLinkedHash() {
    const hash = location.hash.replace(/^#/, '');
    if (!hash.startsWith('m=')) return false;
    history.replaceState(null, '', location.pathname + location.search);
    try {
      loadModel(decodeModel(hash.slice(2)), '');
      changed();
      return true;
    } catch {
      toast(msg('linkInvalid'));
      return false;
    }
  }

  // ---------- Eingaben ----------

  inputsBox.addEventListener('input', (event) => {
    const target = event.target;
    if (target.id === 'titleInput') {
      app.title = target.value;
      renderTaskTitle();
      changed('title');
      return;
    }
    if (target.id === 'nameInput') {
      save(NAME_KEY, target.value.trim());
      return;
    }
    if (FIELD[target.id]) {
      if (app.exampleId) { app.exampleId = ''; $('exampleSelect').value = ''; }
      win.textChanged(target.id, target.value);
      changed(target.id);
    }
  });
  inputsBox.addEventListener('keydown', (event) => {
    const target = event.target;
    if (event.key !== 'Enter' || !FIELD[target.id]) return;
    event.preventDefault();
    // NumericInputKeyDown / AngleInputKeyDown: nächstes Feld, dann rechnen
    const next = fieldEl[FIELD[target.id].next];
    if (next) next.focus();
    win.calculate();
    // Nur Web (Prüfrunde 05.12., TB-10): Der Fokus im nächsten Feld blendet die Skizze nicht ab; wer die Lösung
    // nach Enter ansieht, sieht sie in voller Stärke. Ein Klick oder Tab in ein Feld hebt es wie bisher hervor.
    if (next) win.clearActiveInputSelection(next.id);
    changed();
  });
  inputsBox.addEventListener('change', (event) => {
    const target = event.target;
    if (target.matches('select.tb-unit')) {
      win.angleUnitChanged(target.dataset.angle, target.value);
      changed();
    } else if (target.id === 'CheckRightTriangle') {
      win.checkRightTriangleChanged(target.checked);
      changed();
    } else if (target.id === 'CheckCoreTriangleOnly') {
      win.checkCoreTriangleOnlyChanged(target.checked);
      changed();
    } else if (target.id === 'decimalsSelect') {
      win.setDecimals(Number(target.value));
      // grau ergänzte Felder in der neuen Rundung (auch Direktwerte ohne Rechnung)
      refreshAllFields();
      refreshConverter();
      changed();
    }
  });
  inputsBox.addEventListener('focusin', (event) => {
    if (FIELD[event.target.id]) win.activateInputSelectionForField(event.target.id);
  });
  inputsBox.addEventListener('focusout', (event) => {
    if (FIELD[event.target.id]) win.clearActiveInputSelection(event.target.id);
  });
  for (const field of FIELDS) {
    const el = fieldEl[field.name];
    el.addEventListener('mouseenter', () => win.setCanvasHoverKey(field.hover, field.name, field.htmlKey || ''));
    el.addEventListener('mouseleave', () => win.clearCanvasHoverKey(field.hover, field.name));
  }
  inputsBox.addEventListener('click', (event) => {
    const issue = event.target.closest('button[data-goto]');
    if (issue && fieldEl[issue.dataset.goto]) fieldEl[issue.dataset.goto].focus();
  });
  $('calculateButton').addEventListener('click', () => {
    win.calculate();
    changed();
  });

  // ---------- Ergebnis und Lösungsweg ----------

  const results = document.querySelector('.results');
  results.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-solution]');
    if (!button) return;
    win.selectSolutionIndex(Number(button.dataset.solution));
    changed();
  });
  for (const id of ['solution', 'result']) {
    const box = $(id);
    box.addEventListener('pointerover', (event) => {
      const el = event.target.closest('[data-primary-key], [data-scroll-keys]');
      if (!el) { unlinkKey(); return; }
      const key = el.dataset.primaryKey || (el.dataset.scrollKeys || '').split(' ')[0];
      if (key) linkKey(key, id);
    });
    box.addEventListener('pointerleave', unlinkKey);
  }

  // ---------- Skizze ----------

  const figureBox = $('figure');
  // Maus und Finger wie im Desktop-Canvas: ziehen, Mausrad, Shift+Mausrad, Doppelklick, rechte Taste dreht
  bindFigureInteractions(figureBox, {
    onHover: (key) => { if (key) linkKey(key, 'figure'); else unlinkKey(); },
    onPan: (dx, dy) => setFigure({ offsetX: app.figure.offsetX + dx, offsetY: app.figure.offsetY + dy }),
    onZoom: (factor, x, y) => {
      const { width, height } = figureSize();
      setFigure(zoomAt({ zoom: app.figure.zoom, offsetX: app.figure.offsetX, offsetY: app.figure.offsetY, width, height }, factor, x, y));
    },
    onFontSize: (step) => setFigure({ fontSize: stepFontSize(app.figure.fontSize, step) }),
    onReset: () => setFigure({ offsetX: 0, offsetY: 0, rotation: 0 }),
    onMirror: () => setFigure({ mirror: !app.figure.mirror }),
    onRotate: (degrees) => setFigure({ rotation: degrees }),
  });
  $('figureReset').addEventListener('click', () => setFigure({ zoom: 0.9, offsetX: 0, offsetY: 0, rotation: 0 }));
  $('figureMirror').addEventListener('click', () => setFigure({ mirror: !app.figure.mirror }));
  $('figureRotateLeft').addEventListener('click', () => setFigure({ rotation: app.figure.rotation - 15 }));
  $('figureRotateRight').addEventListener('click', () => setFigure({ rotation: app.figure.rotation + 15 }));
  $('figureFontDown').addEventListener('click', () => setFigure({ fontSize: app.figure.fontSize - 1 }));
  $('figureFontUp').addEventListener('click', () => setFigure({ fontSize: app.figure.fontSize + 1 }));
  for (const id of ['showHelpers', 'showCircles', 'showConstruction', 'showHints']) {
    $(id).addEventListener('change', (event) => setFigure({ [id]: event.target.checked }));
  }
  const viewMenu = $('figureViewMenu');
  document.addEventListener('pointerdown', (event) => { if (viewMenu.open && !viewMenu.contains(event.target)) viewMenu.open = false; });
  viewMenu.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !viewMenu.open) return;
    viewMenu.open = false;
    viewMenu.querySelector('summary').focus();
  });
  viewMenu.addEventListener('toggle', () => {
    const panel = viewMenu.querySelector('.view-menu-panel');
    if (!viewMenu.open || !panel) return;
    panel.classList.remove('to-left');
    if (panel.getBoundingClientRect().right > document.documentElement.clientWidth - 8) panel.classList.add('to-left');
  });
  const refitFigure = () => {
    const { width, height } = figureSize();
    if (`${width}x${height}` !== lastFigureSize) scheduleFigure();
  };
  if (window.ResizeObserver) new ResizeObserver(refitFigure).observe(figureBox);
  // zusätzlich die Fensterhöhe (Breitbild: die Skizze passt sich ihr an) und falls der Beobachter einmal nicht meldet
  window.addEventListener('resize', refitFigure);

  // ---------- Breitbild ----------
  // Eingabe | Skizze | Lösungsweg nebeneinander (CSS html.wide, nur ab 1400 px Breite wirksam); der Browser merkt
  // sich den Schalter und den Anteil der Skizze (index.html setzt beides schon vor dem ersten Zeichnen)

  const split = $('wideSplit');
  let splitRatio = parseSplit(load(SPLIT_KEY));
  function applyWide(on) {
    document.documentElement.classList.toggle('wide', on);
    $('wideButton').setAttribute('aria-pressed', String(on));
    $('wideButton').title = msg(on ? 'wideOffTip' : 'wideTip');
  }
  function applySplit(r) {
    const style = document.documentElement.style;
    if (r === null) {
      style.removeProperty('--wide-sketch');
      style.removeProperty('--wide-solution');
    } else {
      const fr = splitFr(r);
      style.setProperty('--wide-sketch', fr.sketch);
      style.setProperty('--wide-solution', fr.solution);
    }
    updateSplitAria(r);
  }
  // Nur Web (Prüfrunde 05.12., TB-18): Vorleser erhalten den sichtbaren Anteil (aus der gemessenen Breite der Skizze)
  // und den bei dieser Breite wirksamen Bereich
  function updateSplitAria(r) {
    const grip = $('wideSplitGrip');
    const bounds = splitBounds(results.clientWidth);
    let now = effectiveSplit(r === null ? SPLIT_DEFAULT : r, results.clientWidth);
    const avail = results.clientWidth - SPLIT_GUTTER;
    if (document.documentElement.classList.contains('wide') && getComputedStyle(results).display === 'grid' && avail > 0 && $('figureCard').offsetWidth > 0) {
      now = $('figureCard').offsetWidth / avail;
    }
    grip.setAttribute('aria-valuemin', String(Math.round(bounds.min * 100)));
    grip.setAttribute('aria-valuemax', String(Math.round(bounds.max * 100)));
    grip.setAttribute('aria-valuenow', String(Math.round(now * 100)));
  }
  // Anteil festhalten (null = Standard) und die Skizze sofort an die neue Breite anpassen; ein Anteil ausserhalb des
  // wirksamen Bereichs wird auf dessen Rand gesetzt (TB-18)
  function setSplit(r) {
    if (r !== null) r = Math.round(effectiveSplit(r, results.clientWidth) * 1000) / 1000;
    splitRatio = r;
    save(SPLIT_KEY, r === null ? null : r.toFixed(3));
    applySplit(r);
    refitFigure();
  }
  applyWide(load(WIDE_KEY) === '1');
  applySplit(splitRatio);
  $('wideButton').addEventListener('click', () => {
    const on = !document.documentElement.classList.contains('wide');
    save(WIDE_KEY, on ? '1' : '0');
    applyWide(on);
    updateSplitAria(splitRatio);
    refitFigure();
    toast(msg(on ? 'wideOn' : 'wideOff'));
  });
  window.addEventListener('resize', () => updateSplitAria(splitRatio));
  // Leiste ziehen (Zeiger bleibt an ihr, auch ausserhalb), Pfeiltasten auf dem Griffstück in 3-%-Schritten,
  // Pos1 oder Doppelklick: Standard
  let splitDrag = null;
  split.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    try { split.setPointerCapture(event.pointerId); } catch { /* Zeiger schon weg */ }
    splitDrag = { r: null };
    split.classList.add('dragging');
    document.documentElement.classList.add('split-dragging');
  });
  split.addEventListener('pointermove', (event) => {
    if (!splitDrag) return;
    const box = results.getBoundingClientRect();
    splitDrag.r = effectiveSplit(splitAt(event.clientX - box.left, results.offsetWidth ? box.width / results.offsetWidth : 1, results.clientWidth), results.clientWidth);
    applySplit(splitDrag.r);
  });
  const endSplitDrag = () => {
    if (!splitDrag) return;
    const { r } = splitDrag;
    splitDrag = null;
    split.classList.remove('dragging');
    document.documentElement.classList.remove('split-dragging');
    if (r !== null) setSplit(r);
  };
  split.addEventListener('pointerup', endSplitDrag);
  split.addEventListener('pointercancel', endSplitDrag);
  split.addEventListener('lostpointercapture', endSplitDrag);
  split.addEventListener('dblclick', () => {
    setSplit(null);
    toast(msg('wideSplitReset'));
  });
  split.addEventListener('keydown', (event) => {
    // vom sichtbaren Anteil aus weiterzählen, nicht von einem gespeicherten, der bei dieser Breite nicht wirkt
    const base = effectiveSplit(splitRatio === null ? SPLIT_DEFAULT : splitRatio, results.clientWidth);
    const r = splitForKey(base, event.key);
    if (r === undefined) return;
    event.preventDefault();
    setSplit(r);
    if (r === null) toast(msg('wideSplitReset'));
  });

  // ---------- Kopfzeile ----------

  $('exampleSelect').addEventListener('change', (event) => {
    const example = exampleById(event.target.value);
    if (!example) return;
    loadModel({ ...example.model, title: text(example.title, example.titleEn) }, example.id);
    changed();
  });
  $('recentSelect').addEventListener('change', (event) => {
    const entry = readRecent()[Number(event.target.value)];
    if (event.target.value !== '' && entry) {
      loadModel(entry.model, '');
      changed();
      toast(`„${entry.title}“ ${msg('restored')}`);
    }
    renderRecent();
  });
  $('newButton').addEventListener('click', () => {
    loadModel(emptyModel(), '');
    changed();
  });
  $('undoButton').addEventListener('click', () => stepHistory(true));
  $('redoButton').addEventListener('click', () => stepHistory(false));
  $('shareButton').addEventListener('click', copyShareLink);
  $('saveButton').addEventListener('click', saveFile);
  $('openButton').addEventListener('click', () => $('fileInput').click());
  $('fileInput').addEventListener('change', (event) => {
    openFile(event.target.files[0]);
    event.target.value = '';
  });
  $('printButton').addEventListener('click', () => window.print());
  $('languageSelect').addEventListener('change', (event) => setLanguage(event.target.value));
  $('themeButton').addEventListener('click', () => {
    const next = THEME_ORDER[(THEME_ORDER.indexOf(themeChoice()) + 1) % THEME_ORDER.length];
    save(THEME_KEY, next);
    applyTheme(next);
  });
  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (themeChoice() === 'auto') applyTheme('auto'); });
  }
  // Nur Web (Prüfrunde 05.12., TB-25): Nach Enter steht der Fokus immer im nächsten Feld. Wurde dort seit dem Fokus
  // nichts getippt, hätte das Rückgängig des Browsers nichts zu tun: Strg+Z/Strg+Y gehen dann an die App.
  const valueAtFocus = new WeakMap();
  inputsBox.addEventListener('focusin', (event) => { if (FIELD[event.target.id]) valueAtFocus.set(event.target, event.target.value); });
  document.addEventListener('keydown', (event) => {
    const target = event.target;
    const typing = target && target.closest && target.closest('input, select, textarea, [contenteditable]');
    const untouchedField = typing && FIELD[target.id] && valueAtFocus.has(target) && valueAtFocus.get(target) === target.value;
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && !event.altKey && (!typing || untouchedField) && (key === 'z' || key === 'y')) {
      stepHistory(key === 'z' && !event.shiftKey);
      event.preventDefault();
      if (untouchedField) valueAtFocus.set(target, target.value);
    }
  });
  // Drucken: Hover und Hervorhebungen vorher löschen (Skizze ohne Fokus, Lösungsweg ohne Markierung, wie in der
  // Doku von figure.js verlangt), danach den Stand von vorher wiederherstellen
  let printSaved = null;
  function clearHoverForPrint() {
    printSaved = {
      linkedKey: app.linkedKey,
      linkedSource: app.linkedSource,
      figureHover: app.figureHover,
      figureHoverSource: app.figureHoverSource,
      canvasHoverKey: win.canvasHoverKey,
      canvasHoverSource: win.canvasHoverSource,
      linkedFields: [...document.querySelectorAll('.tb-in.tb-linked')],
      highlighted: [...document.querySelectorAll('.tb-hl')].map((el) => [el, el.classList.contains('tb-hl-active')]),
    };
    app.linkedKey = '';
    app.linkedSource = '';
    app.figureHover = '';
    app.figureHoverSource = '';
    win.canvasHoverKey = '';
    win.canvasHoverSource = '';
    printSaved.linkedFields.forEach((el) => el.classList.remove('tb-linked'));
    highlightKey('', false, false);
    if (figureFrame) cancelAnimationFrame(figureFrame);
    drawFigure();
  }
  function restoreHoverAfterPrint() {
    if (!printSaved) return;
    const saved = printSaved;
    printSaved = null;
    app.linkedKey = saved.linkedKey;
    app.linkedSource = saved.linkedSource;
    app.figureHover = saved.figureHover;
    app.figureHoverSource = saved.figureHoverSource;
    win.canvasHoverKey = saved.canvasHoverKey;
    win.canvasHoverSource = saved.canvasHoverSource;
    saved.linkedFields.forEach((el) => el.classList.add('tb-linked'));
    saved.highlighted.forEach(([el, active]) => { if (el.isConnected) el.classList.add('tb-hl', ...(active ? ['tb-hl-active'] : [])); });
    if (figureFrame) cancelAnimationFrame(figureFrame);
    drawFigure();
  }
  // Breitbild für den Druck aussetzen: Die Skizze wird vor dem Druck in Bildschirmgrösse gezeichnet und im Ausdruck
  // nur skaliert – so hat sie dasselbe Seitenverhältnis wie ohne Breitbild (der Druck selbst kennt kein Breitbild)
  let printWide = false;
  // Nur Web (Prüfrunde 05.12., TB-7): Zwei Lösungen – auf Papier kann man nicht umschalten. Der Abschnitt mit der
  // anderen Lösung wird für den Druck geöffnet und bekommt eine eigene Skizze; danach wie vorher
  let printOther = null;
  function prepareOtherSolutionForPrint() {
    restoreOtherSolutionAfterPrint();
    const other = win.currentSolution && win.currentSolution.alternativeSolution;
    const section = document.querySelector('#solution details[data-section="other"]');
    const slot = section && section.querySelector('[data-other-figure]');
    if (!other || !section || !slot) return;
    printOther = { section, slot, open: section.open };
    section.open = true;
    let svg = '';
    try {
      svg = renderTriangleSvg({ ...figureState(), solution: other, hoverKey: '', hoverSourceName: '', zoom: 1, offsetX: 0, offsetY: 0 });
    } catch (error) {
      console.error(error);
    }
    slot.innerHTML = svg;
  }
  function restoreOtherSolutionAfterPrint() {
    if (!printOther) return;
    const { section, slot, open } = printOther;
    printOther = null;
    slot.innerHTML = '';
    if (section.isConnected) section.open = open;
  }
  window.addEventListener('afterprint', () => {
    if (printWide) document.documentElement.classList.add('wide');
    printWide = false;
    restoreHoverAfterPrint();
    restoreOtherSolutionAfterPrint();
  });
  window.addEventListener('beforeprint', () => {
    if (document.documentElement.classList.contains('wide')) {
      printWide = true;
      document.documentElement.classList.remove('wide');
    }
    clearHoverForPrint();
    prepareOtherSolutionForPrint();
    const name = $('nameInput').value.trim();
    $('printTitle').textContent = app.title.trim() || (exampleById(app.exampleId) ? text(exampleById(app.exampleId).title, exampleById(app.exampleId).titleEn) : msg('printTitle'));
    $('printName').textContent = name;
    $('printName').classList.toggle('blank', !name);
    $('printDate').textContent = new Date().toLocaleDateString(currentLanguage() === 'de' ? 'de-CH' : 'en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
    $('converterCard').classList.toggle('is-empty', !document.querySelector('#converter input[type="text"]') || !document.querySelector('#converter input[type="text"]').value.trim());
  });
  window.addEventListener('hashchange', () => { if (loadLinkedHash()) toast(msg('opened')); });

  // ---------- Start ----------

  // Stufe gewechselt: neu aufbauen (die „Warum?“-Boxen gibt es nur in „Erklärt“), auf- und zuklappen macht
  // enhanceSteps nach der Stufe
  initModeSwitch($('solMode'), () => {
    renderCards(win.output, win.outputCtx);
  });
  initZoom($('zoomControl'), () => scheduleFigure());
  initConverter($('converter'), { getDecimals: () => win.dezimalstellen });
  try { $('nameInput').value = load(NAME_KEY) || ''; } catch { /* ohne Speicher */ }

  let stored = null;
  try { stored = JSON.parse(load(STORAGE_KEY) || 'null'); } catch { stored = null; }
  if (stored && stored.figure && typeof stored.figure === 'object') {
    const f = stored.figure;
    for (const key of ['showHelpers', 'showCircles', 'showConstruction', 'showHints', 'mirror']) if (typeof f[key] === 'boolean') app.figure[key] = f[key];
    if (Number.isFinite(f.fontSize)) app.figure.fontSize = Math.max(10, Math.min(30, Math.round(f.fontSize)));
  }
  for (const id of ['showHelpers', 'showCircles', 'showConstruction', 'showHints']) $(id).checked = app.figure[id];
  applyLocalization();
  onLanguageChange(() => {
    applyLocalization();
    win.applyLanguage();
    refreshConverter();
  });

  startupSequence({
    loadStored: () => {
      if (stored && stored.model) {
        loadModel(stored.model, typeof stored.exampleId === 'string' ? stored.exampleId : '', { remember: false });
      } else {
        const first = EXAMPLES[0];
        loadModel({ ...first.model, title: text(first.title, first.titleEn) }, first.id, { remember: false });
      }
    },
    recordHistory,
    loadLinkedHash,
  });
  renderRecent();
  scheduleFigure();
}

// Nur auf der Seite der App starten (tests.html lädt dieses Modul für js/tests-ui.js, ohne die Oberfläche)
if (typeof document !== 'undefined' && typeof window !== 'undefined') {
  const start = () => { if (document.getElementById('inputs')) init(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
}
