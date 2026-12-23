// TrigoBro Web – Karte „Winkelumrechner“. Port von AngleConverterWindow.xojo_window (TrigoBro 15.3.0):
// Eingabe, Ein- und Ausgabeeinheit, Ergebnis und Rechenweg in vier Schritten (Eingabe lesen, in Radiant,
// in die Ausgabeeinheit, Ausgabe schreiben). Rechnet bei jeder Eingabe neu (TextChanged), Enter ebenso.
// Nur Web (Prüfrunde 2, TB2-19): Vorgabe Grad → Radiant (Desktop: Gon, Neuminute, Neusekunde); „Eingabe lesen“ nur,
// wenn wirklich umgeformt wird (Grad/Minute/Sekunde, π, Rechnung), nicht bei einer blossen Zahl wie „30,5“.
import { convert, parseAngleText, normalizeUnit, toRadians, displayName, description, formatNumber } from './angle.js';
import { t, text, auto } from './i18n.js';
import './shared-lang.js';
import { escapeHtml } from '../shared/format.js';
import { step } from '../shared/steps.js';
import { enhanceSteps } from '../shared/step-list.js';
import { escapeTexText, stepTex } from './solution.js';

// Reihenfolge wie LocalizeAngleUnitPopup im Desktop
export const CONVERTER_UNITS = ['Gon', 'Grad', 'Radiant', 'Umdrehung', 'Bogenminute', 'Bogensekunde', 'NATO Mil', 'Sowjetischer Mil',
  'Gon, Neuminute, Neusekunde', 'Grad, Minute, Sekunde'];

let root = null;
let options = { getDecimals: () => 3 };
const state = { inputUnit: 'Grad', outputUnit: 'Radiant' };

const html = (value) => escapeHtml(String(value ?? ''));
const texText = (value) => `\\text{${escapeTexText(value)}}`;
// Prüfrunde 3 (T4): negative Zahl mit echtem Minus – in der Formel als Rechenzeichen vor dem Text, sonst „−“
const texSigned = (value) => (/^-\d/.test(String(value)) ? `-${texText(String(value).slice(1))}` : texText(value));
const minus = (value) => String(value ?? '').replace(/^-(?=\d)/, '−');
const decimals = () => {
  const n = Number(options.getDecimals());
  return Number.isInteger(n) && n >= 0 ? n : 3;
};
const texNumber = (value) => texSigned(formatNumber(value, decimals()));
// Radiant als Zwischenwert mit mindestens 6 Stellen, sonst ginge die nächste Zeile nicht auf
const texRadiantNumber = (value) => texSigned(formatNumber(value, Math.max(decimals(), 6)));

export function angleVariable(unitName) {
  switch (normalizeUnit(unitName)) {
    case 'Grad': case 'Grad, Minute, Sekunde': return '\\theta_{\\mathrm{deg}}';
    case 'Gon': case 'Gon, Neuminute, Neusekunde': return '\\theta_{\\mathrm{gon}}';
    case 'Radiant': return '\\theta_{\\mathrm{rad}}';
    case 'Umdrehung': return '\\theta_{\\mathrm{turn}}';
    case 'Bogenminute': return '\\theta_{\\mathrm{min}}';
    case 'Bogensekunde': return '\\theta_{\\mathrm{sec}}';
    case 'NATO Mil': return '\\theta_{\\mathrm{milNATO}}';
    case 'Sowjetischer Mil': return '\\theta_{\\mathrm{mil}}';
    default: return '\\theta';
  }
}

export function toRadiansSymbolic(unitName) {
  switch (normalizeUnit(unitName)) {
    case 'Grad': case 'Grad, Minute, Sekunde': return '\\theta_{\\mathrm{rad}}=\\theta_{\\mathrm{deg}}\\cdot\\frac{\\pi}{180}';
    case 'Gon': case 'Gon, Neuminute, Neusekunde': return '\\theta_{\\mathrm{rad}}=\\theta_{\\mathrm{gon}}\\cdot\\frac{\\pi}{200}';
    case 'Radiant': return '\\theta_{\\mathrm{rad}}=\\theta_{\\mathrm{rad}}';
    case 'Umdrehung': return '\\theta_{\\mathrm{rad}}=\\theta_{\\mathrm{turn}}\\cdot 2\\pi';
    case 'Bogenminute': return '\\theta_{\\mathrm{rad}}=\\frac{\\theta_{\\mathrm{min}}}{60}\\cdot\\frac{\\pi}{180}';
    case 'Bogensekunde': return '\\theta_{\\mathrm{rad}}=\\frac{\\theta_{\\mathrm{sec}}}{3600}\\cdot\\frac{\\pi}{180}';
    case 'NATO Mil': return '\\theta_{\\mathrm{rad}}=\\theta_{\\mathrm{milNATO}}\\cdot\\frac{2\\pi}{6400}';
    case 'Sowjetischer Mil': return '\\theta_{\\mathrm{rad}}=\\theta_{\\mathrm{mil}}\\cdot\\frac{2\\pi}{6000}';
    default: return '\\theta_{\\mathrm{rad}}=\\theta';
  }
}

export function fromRadiansSymbolic(unitName) {
  switch (normalizeUnit(unitName)) {
    case 'Grad': case 'Grad, Minute, Sekunde': return '\\theta_{\\mathrm{deg}}=\\theta_{\\mathrm{rad}}\\cdot\\frac{180}{\\pi}';
    case 'Gon': case 'Gon, Neuminute, Neusekunde': return '\\theta_{\\mathrm{gon}}=\\theta_{\\mathrm{rad}}\\cdot\\frac{200}{\\pi}';
    case 'Radiant': return '\\theta_{\\mathrm{rad}}=\\theta_{\\mathrm{rad}}';
    case 'Umdrehung': return '\\theta_{\\mathrm{turn}}=\\frac{\\theta_{\\mathrm{rad}}}{2\\pi}';
    case 'Bogenminute': return '\\theta_{\\mathrm{min}}=\\theta_{\\mathrm{rad}}\\cdot\\frac{180}{\\pi}\\cdot 60';
    case 'Bogensekunde': return '\\theta_{\\mathrm{sec}}=\\theta_{\\mathrm{rad}}\\cdot\\frac{180}{\\pi}\\cdot 3600';
    case 'NATO Mil': return '\\theta_{\\mathrm{milNATO}}=\\theta_{\\mathrm{rad}}\\cdot\\frac{6400}{2\\pi}';
    case 'Sowjetischer Mil': return '\\theta_{\\mathrm{mil}}=\\theta_{\\mathrm{rad}}\\cdot\\frac{6000}{2\\pi}';
    default: return '\\theta_{\\mathrm{out}}=\\theta_{\\mathrm{rad}}';
  }
}

function toRadiansSubstituted(unitName, inputValue, radiant) {
  const n = texNumber(inputValue);
  const r = texRadiantNumber(radiant);
  switch (normalizeUnit(unitName)) {
    case 'Grad': case 'Grad, Minute, Sekunde': return `\\theta_{\\mathrm{rad}}=${n}\\cdot\\frac{\\pi}{180}=${r}`;
    case 'Gon': case 'Gon, Neuminute, Neusekunde': return `\\theta_{\\mathrm{rad}}=${n}\\cdot\\frac{\\pi}{200}=${r}`;
    case 'Radiant': return `\\theta_{\\mathrm{rad}}=${texRadiantNumber(inputValue)}`;
    case 'Umdrehung': return `\\theta_{\\mathrm{rad}}=${n}\\cdot 2\\pi=${r}`;
    case 'Bogenminute': return `\\theta_{\\mathrm{rad}}=\\frac{${n}}{60}\\cdot\\frac{\\pi}{180}=${r}`;
    case 'Bogensekunde': return `\\theta_{\\mathrm{rad}}=\\frac{${n}}{3600}\\cdot\\frac{\\pi}{180}=${r}`;
    case 'NATO Mil': return `\\theta_{\\mathrm{rad}}=${n}\\cdot\\frac{2\\pi}{6400}=${r}`;
    case 'Sowjetischer Mil': return `\\theta_{\\mathrm{rad}}=${n}\\cdot\\frac{2\\pi}{6000}=${r}`;
    default: return `\\theta_{\\mathrm{rad}}=${r}`;
  }
}

function fromRadiansSubstituted(unitName, radiant, outputValue) {
  const r = texRadiantNumber(radiant);
  const o = texNumber(outputValue);
  switch (normalizeUnit(unitName)) {
    case 'Grad': case 'Grad, Minute, Sekunde': return `\\theta_{\\mathrm{deg}}=${r}\\cdot\\frac{180}{\\pi}=${o}`;
    case 'Gon': case 'Gon, Neuminute, Neusekunde': return `\\theta_{\\mathrm{gon}}=${r}\\cdot\\frac{200}{\\pi}=${o}`;
    case 'Radiant': return `\\theta_{\\mathrm{rad}}=${r}`;
    case 'Umdrehung': return `\\theta_{\\mathrm{turn}}=\\frac{${r}}{2\\pi}=${o}`;
    case 'Bogenminute': return `\\theta_{\\mathrm{min}}=${r}\\cdot\\frac{180}{\\pi}\\cdot 60=${o}`;
    case 'Bogensekunde': return `\\theta_{\\mathrm{sec}}=${r}\\cdot\\frac{180}{\\pi}\\cdot 3600=${o}`;
    case 'NATO Mil': return `\\theta_{\\mathrm{milNATO}}=${r}\\cdot\\frac{6400}{2\\pi}=${o}`;
    case 'Sowjetischer Mil': return `\\theta_{\\mathrm{mil}}=${r}\\cdot\\frac{6000}{2\\pi}=${o}`;
    default: return `\\theta_{\\mathrm{out}}=${o}`;
  }
}

function calcStepHtml(number, title, symbolicFormula, substitutedFormula) {
  return step(number, html(title), '',
    `<div class="sol-eq sol-symbolic">${stepTex(symbolicFormula)}</div><div class="sol-eq">${stepTex(substitutedFormula)}</div>`);
}

function infoNoteHtml(title, detail, cls) {
  return `<div class="tb-note ${cls}"><strong>${html(auto(title))}</strong>${String(detail ?? '').trim() ? `<div>${html(auto(detail))}</div>` : ''}</div>`;
}

// ShowConversionError
function conversionErrorHtml(message, rawLog) {
  const detail = String(message ?? '').trim() ? message : t('converter.cannot_convert');
  let body = infoNoteHtml(text('Fehler', 'Error'), detail, 'is-bad');
  if (String(rawLog ?? '').trim()) {
    body += `<details class="tb-section tb-raw" open><summary>${html(t('section.details'))}</summary><pre class="tb-pre">${html(auto(rawLog))}</pre></details>`;
  }
  return body;
}

// ShowConversionOutput: HTML des Ergebnisses (rein, für Tests)
export function conversionOutputHtml(winkelText, eingabeEinheit, ausgabeEinheit, ergebnisText, ergebnisWert, berechnungsweg) {
  const parsed = parseAngleText(winkelText, eingabeEinheit, { unbounded: true });
  if (!parsed.ok) return conversionErrorHtml(parsed.error, berechnungsweg);
  const inputUnit = normalizeUnit(eingabeEinheit);
  const outputUnit = normalizeUnit(ausgabeEinheit);
  const inputValue = parsed.value;
  const radiant = toRadians(inputValue, inputUnit);
  let body = `<div class="tb-conv-out"><span class="from">${html(`${winkelText} ${displayName(inputUnit)}`)}</span><span class="arrow">→</span>`
    + `<span class="to">${html(`${minus(ergebnisText)} ${displayName(outputUnit)}`)}</span></div>`;
  const inputDescription = description(inputUnit);
  const outputDescription = description(outputUnit);
  if (String(inputDescription).trim() || String(outputDescription).trim()) {
    body += '<div class="tb-conv-notes">';
    if (String(inputDescription).trim()) body += `<div>${html(auto(inputDescription))}</div>`;
    if (outputUnit !== inputUnit && String(outputDescription).trim() && String(outputDescription).trim() !== String(inputDescription).trim()) {
      body += `<div>${html(auto(outputDescription))}</div>`;
    }
    body += '</div>';
  }
  const input = escapeTexText(t('converter.input'));
  const output = escapeTexText(t('converter.output'));
  body += '<div class="tb-conv-steps" id="converterSteps">';
  let n = 0;
  if (!isPlainNumber(winkelText)) {
    body += calcStepHtml(++n, text('Eingabe lesen', 'Read input'), `\\theta_{\\text{${input}}}\\rightarrow ${angleVariable(inputUnit)}`,
      `${angleVariable(inputUnit)}=${texText(winkelText)}=${texNumber(inputValue)}`);
  }
  body += calcStepHtml(++n, text('Eingabe in Radiant', 'Input to radians'), toRadiansSymbolic(inputUnit), toRadiansSubstituted(inputUnit, inputValue, radiant));
  body += calcStepHtml(++n, text('Radiant in Ausgabe', 'Radians to output'), fromRadiansSymbolic(outputUnit), fromRadiansSubstituted(outputUnit, radiant, ergebnisWert));
  body += calcStepHtml(++n, text('Ausgabe schreiben', 'Write output'), `${angleVariable(outputUnit)}\\rightarrow\\theta_{\\text{${output}}}`,
    `\\theta_{\\text{${output}}}=${texSigned(ergebnisText)}`);
  body += '</div>';
  return body;
}

// Nur Web (TB2-19): eine blosse Zahl (auch mit Dezimalkomma) – dann ist „Eingabe lesen“ kein Schritt
export function isPlainNumber(source) {
  return /^\s*[+-]?(\d+([.,]\d*)?|[.,]\d+)\s*$/.test(String(source ?? ''));
}

// Calculate / CalculateAndShow: { ok, result, html }
export function convertAngle(winkelText, eingabeEinheit, ausgabeEinheit, dezimalstellen) {
  if (!String(eingabeEinheit ?? '').trim() || !String(ausgabeEinheit ?? '').trim()) {
    return { ok: false, result: '', html: conversionErrorHtml(t('converter.choose_units'), '') };
  }
  if (!String(winkelText ?? '').trim()) return { ok: false, result: '', html: conversionErrorHtml(t('converter.empty'), '') };
  try {
    const out = convert(winkelText, eingabeEinheit, ausgabeEinheit, dezimalstellen);
    if (!out.ok) return { ok: false, result: '', html: conversionErrorHtml(out.error, out.steps) };
    return { ok: true, result: out.result, html: conversionOutputHtml(winkelText, eingabeEinheit, ausgabeEinheit, out.result, out.value, out.steps) };
  } catch {
    return { ok: false, result: '', html: conversionErrorHtml(t('converter.calculation_error'), '') };
  }
}

// Nur Web (TB2-19): Text des leeren Zustands ohne „schlicht als Formelweg“ (Desktop-Text bleibt in i18n.js)
function initialOutputHtml() {
  return infoNoteHtml(t('converter.initial_title'), text('Winkel eingeben und Einheiten wählen – die Umrechnung erscheint hier Schritt für Schritt.',
    'Enter an angle and choose the units – the conversion appears here step by step.'), 'is-ok');
}

const $ = (id) => (root ? root.querySelector(`#${id}`) : null);

function unitOptions(selected) {
  return CONVERTER_UNITS.map((unit) => `<option value="${html(unit)}"${unit === selected ? ' selected' : ''}>${html(displayName(unit))}</option>`).join('');
}

// ApplyLocalization: Auswahllisten und Platzhalter in der aktuellen Sprache
function applyLocalization() {
  if (!root) return;
  $('converterInput').placeholder = t('converter.input');
  $('converterInput').setAttribute('aria-label', t('converter.input'));
  $('converterOutput').placeholder = t('converter.output');
  $('converterOutput').setAttribute('aria-label', t('converter.output'));
  $('converterInUnit').innerHTML = unitOptions(state.inputUnit);
  $('converterOutUnit').innerHTML = unitOptions(state.outputUnit);
  $('converterInUnit').setAttribute('aria-label', text('Eingabeeinheit', 'Input unit'));
  $('converterOutUnit').setAttribute('aria-label', text('Ausgabeeinheit', 'Output unit'));
  $('converterHelp').textContent = text(
    'Winkel eingeben, Einheiten wählen. Grad, Minute, Sekunde z. B. als 30°15′20″, Radiant auch als π/3 oder 2*pi/3. Negative Winkel und Werte über eine Umdrehung sind erlaubt.',
    'Enter an angle and choose the units. Degree, minute, second e.g. as 30°15′20″, radians also as π/3 or 2*pi/3. Negative angles and values above one turn are allowed.',
  );
}

function calculate() {
  if (!root) return;
  const input = $('converterInput').value;
  const out = $('converterBody');
  if (!input.trim() && !calculate.touched) {
    $('converterOutput').value = '';
    out.innerHTML = initialOutputHtml();
    root.closest('.card') && root.closest('.card').classList.add('is-empty');
    return;
  }
  const result = convertAngle(input, state.inputUnit, state.outputUnit, decimals());
  $('converterOutput').value = result.ok ? result.result : '';
  out.innerHTML = result.html;
  root.closest('.card') && root.closest('.card').classList.toggle('is-empty', !input.trim());
  const steps = $('converterSteps');
  if (steps) {
    enhanceSteps(steps);
    steps.querySelectorAll('.sol-step h3[title]').forEach((h3) => { h3.title = text('Rechnung auf- oder zuklappen', 'Show or hide the calculation'); });
  }
}

// RefreshLocalizedOutput (Sprache oder Dezimalstellen geändert)
export function refreshConverter() {
  if (!root) return;
  applyLocalization();
  calculate();
}

export function initConverter(container, opts = {}) {
  if (!container) return;
  root = container;
  options = { ...options, ...opts };
  root.innerHTML = '<p class="help" id="converterHelp"></p>'
    + '<div class="tb-conv">'
    + '<input type="text" id="converterInput" autocomplete="off" spellcheck="false">'
    + '<select id="converterInUnit"></select>'
    + '<span class="tb-conv-arrow" aria-hidden="true">→</span>'
    + '<select id="converterOutUnit"></select>'
    + '<input type="text" id="converterOutput" class="tb-conv-result" readonly tabindex="-1">'
    + '</div>'
    + '<div class="tb-conv-body" id="converterBody"></div>';
  applyLocalization();
  $('converterInput').addEventListener('input', () => { calculate.touched = true; calculate(); });
  $('converterInput').addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    calculate.touched = true;
    calculate();
  });
  $('converterInUnit').addEventListener('change', (event) => { state.inputUnit = event.target.value; calculate(); });
  $('converterOutUnit').addEventListener('change', (event) => { state.outputUnit = event.target.value; calculate(); });
  calculate();
}
