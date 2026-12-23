// „Eigene Lösung prüfen“ (TrigoBro Web, Prüfrunde 2): die gesuchten Grössen aus der Handrechnung eintragen und mit der
// Rechnung der App vergleichen. Rückmeldung je Wert: stimmt, fast (Rundung), Vorzeichen falsch oder daneben.
// Seit Phase B mit dem gemeinsamen Baustein shared/self-check.js wie StatiCulator, BeamSmith und Fachwerker: Bewertung
// (judgeValue, evaluateEntries), Zusammenfassung (summaryText), Felder „α = [   ] °“ in Gruppen mit Zwischenüberschrift
// (selfCheckFieldsHtml, .sc-group) und Rückmeldung samt aria-invalid (showVerdicts). Eigen bleibt, was TrigoBro anders
// liest: Winkel in jeder Einheit („1.33 rad“, „84.6 gon“, „π/3“ – in die Einheit des Felds umgerechnet) und Längen
// ohne Umrechnung (die App rechnet ohne Einheit: „6.245 cm“ ist 6.245; gelesen mit shared/format.js readNumber).
// readEntry liefert dem gemeinsamen Baustein darum schon die Zahl in der Einheit des Ziels.
// Geprüft wird, was nicht gegeben ist: Seiten, Winkel (in der Einheit ihres Felds), F, U, die drei Höhen, r und R.
// Die Logik (Ziele, Lesen, Bewertung) läuft ohne DOM (js/tests-ui.js); initSelfCheck/updateSelfCheck/clearSelfCheck
// verbinden sie mit der Seite.
import { readNumber } from '../shared/format.js';
import { evaluateEntries as evaluateShared, selfCheckFieldsHtml, showVerdicts, summaryText } from '../shared/self-check.js';
import { parseAngleText, fromRadians, toRadians, shortSymbol } from './angle.js';
import { text } from './i18n.js';

export { judgeValue, summaryText } from '../shared/self-check.js';

const ANGLES = [['alpha', 'α'], ['beta', 'β'], ['gamma', 'γ']];
const LENGTHS = [
  ['area', '<i>F</i>', 'F'], ['perimeter', '<i>U</i>', 'U'],
  ['heightA', '<i>h</i><sub>a</sub>', 'h_a'], ['heightB', '<i>h</i><sub>b</sub>', 'h_b'], ['heightC', '<i>h</i><sub>c</sub>', 'h_c'],
  ['inradius', '<i>r</i>', 'r'], ['circumradius', '<i>R</i>', 'R'],
];
// Einheiten, die bei Längen (und Flächen) stehen dürfen; der Wert bleibt, wie er ist (TB2-20)
const LENGTH_UNITS = ['mm', 'cm', 'dm', 'm', 'km'].flatMap((unit) => [unit, `${unit}²`, `${unit}³`]);
const ANGLE_WORDS = /^(.*?\S)\s*(gon|rad|grad|deg|°)$/i;

// Ziele aus der Lösung: [{ key, group: 'side' | 'angle' | 'more', label (HTML), name (Text), unit, angleUnit, value }]
// ctx: { given, units } (MainWindow.outputContext)
export function selfCheckTargets(solution, ctx = {}) {
  if (!solution || !solution.success) return [];
  const given = ctx.given || {};
  const units = ctx.units || {};
  const list = [];
  for (const side of ['a', 'b', 'c']) {
    if (!(given[side] > 0) && Number.isFinite(solution[side]) && solution[side] > 0) {
      list.push({ key: side, group: 'side', label: `<i>${side}</i>`, name: side, unit: '', angleUnit: '', value: solution[side] });
    }
  }
  for (const [angle, greek] of ANGLES) {
    const unit = units[angle] || 'Grad';
    const value = fromRadians(solution[angle], unit);
    if (!(given[angle] > 0) && Number.isFinite(value) && value > 0) {
      list.push({ key: angle, group: 'angle', label: greek, name: greek, unit: shortSymbol(unit) || '', angleUnit: unit, value });
    }
  }
  for (const [key, label, name] of LENGTHS) {
    const known = key === 'inradius' ? given.inradius > 0 : key === 'circumradius' ? given.circumradius > 0 : given[key] > 0;
    if (!known && Number.isFinite(solution[key]) && solution[key] > 0) {
      list.push({ key, group: 'more', label, name, unit: '', angleUnit: '', value: solution[key] });
    }
  }
  return list;
}

// Länge lesen: „a = 6.2 cm“, „6,2“, „12 m²“, „12 m^2“ (Formelzeichen und Einheit fallen weg, wie in den Eingabefeldern)
function readLength(typed) {
  return readNumber(typed.replace(/\^([23])$/, (all, power) => (power === '2' ? '²' : '³')), LENGTH_UNITS);
}

// Eingetragenen Text lesen: Zahl in der Einheit des Ziels, NaN (keine Zahl) oder null (leer)
export function readEntry(target, source) {
  const typed = String(source ?? '').trim();
  if (!typed) return null;
  if (!target.angleUnit) {
    const read = readLength(typed);
    return read.value === null ? NaN : read.value;
  }
  // Winkel: „76.1“ in der Einheit des Felds, „76.1°“, „84.6 gon“, „1.33 rad“, „π/3“ umgerechnet
  let value = typed.replace(/^[A-Za-zα-ωΑ-Ω]{1,5}\s*=\s*(?=\S)/, '');
  let unit = target.angleUnit;
  const suffix = value.match(ANGLE_WORDS);
  if (suffix && !/[′'″"]/.test(suffix[1])) {
    const word = suffix[2].toLowerCase();
    unit = word === 'gon' ? 'Gon' : word === 'rad' ? 'Radiant' : 'Grad';
    value = suffix[1];
  } else if (/π|pi/i.test(value)) {
    unit = 'Radiant';
  }
  const parsed = parseAngleText(value, unit, { unbounded: true });
  if (!parsed.ok) return NaN;
  return unit === target.angleUnit ? parsed.value : fromRadians(toRadians(parsed.value, unit), target.angleUnit);
}

// Grund für eine ungültige Eingabe: fremde Einheit („6 kg“, „30 kN“) oder keine Zahl
export function entryIssue(target, source) {
  const typed = String(source ?? '').trim();
  const foreign = target.angleUnit
    ? !ANGLE_WORDS.test(typed) && readNumber(typed, ['°']).issue === 'unit'
    : readLength(typed).issue === 'unit';
  if (!foreign) return text('keine gültige Zahl', 'not a valid number');
  return target.angleUnit
    ? text('Einheit passt nicht – erwartet eine Zahl ohne Einheit oder mit °, gon, rad', 'unit does not fit – expected a number without a unit or with °, gon, rad')
    : text('Einheit passt nicht – erwartet eine Zahl ohne Einheit oder mit mm, cm, m, km', 'unit does not fit – expected a number without a unit or with mm, cm, m, km');
}

// Bewertung aller Felder mit shared/self-check.js: { verdicts: { key: { state, text, solution, invalid } }, filled,
// right, invalid }. state: '' (leer/nicht geprüft), 'good', 'near', 'bad'. TrigoBros eigener Zahlenleser geht über die
// Haken read (readEntry: Zahl in der Einheit des Ziels, NaN oder null) und issueText (entryIssue: TrigoBros Grund für
// eine ungültige Eingabe); Grad ohne Abstand („76.102°“) setzt der gemeinsame Baustein selbst.
export function evaluateEntries(targets, values, { decimals = 3, checked = false, shown = false } = {}) {
  return evaluateShared(targets, values, {
    decimals,
    checked,
    shown,
    flipText: () => text('✕ Betrag stimmt, Vorzeichen falsch', '✕ magnitude right, sign wrong'),
    read: (raw, target) => readEntry(target, raw),
    issueText: (raw, target) => entryIssue(target, raw),
  });
}

// ---------------------------------------------------------------- Seite

const $ = (id) => document.getElementById(id);
let ctx = null; // { getSolution, getContext, getDecimals, onCover }
let values = {}; // Eingaben je Feld (bleiben beim Neuzeichnen stehen)
let shown = false; // Lösung eingeblendet
let checked = false; // schon einmal geprüft: dann bei jeder Änderung neu bewerten
let lastKeys = '';

export function initSelfCheck(context) {
  ctx = context;
  const fields = $('selfCheckFields');
  fields.addEventListener('input', (event) => {
    const input = event.target.closest('input[data-key]');
    if (!input) return;
    values[input.dataset.key] = input.value;
    if (checked) evaluate();
  });
  fields.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.target.closest('input[data-key]')) {
      event.preventDefault();
      checked = true;
      evaluate();
    }
  });
  $('selfCheckRun').addEventListener('click', () => {
    checked = true;
    evaluate();
  });
  $('selfCheckShow').addEventListener('click', () => {
    shown = !shown;
    evaluate();
  });
  $('selfCheckClear').addEventListener('click', clearSelfCheck);
  $('selfCheck').addEventListener('toggle', syncCover);
}

const COVER_HINT = ['Die Lösung ist verdeckt, bis du prüfst oder „Lösung zeigen“ wählst.', 'The solution is hidden until you check or choose “Show solution”.'];

// Solange das Feld offen und noch nicht geprüft ist (und die Lösung nicht gezeigt), ist die Lösung verdeckt: Ergebnis,
// Lösungsweg, die grau ergänzten Felder und die Werte in der Skizze (Klasse sc-cover auf <html>; shared/app.css und
// css/trigobro.css)
function syncCover() {
  const panel = $('selfCheck');
  const cover = !!panel && !panel.hidden && panel.open && !checked && !shown;
  const before = document.documentElement.classList.contains('sc-cover');
  document.documentElement.classList.toggle('sc-cover', cover);
  if (before !== cover && ctx && typeof ctx.onCover === 'function') ctx.onCover(cover);
  const summary = $('selfCheckSummary');
  if (cover && !summary.textContent) summary.textContent = text(...COVER_HINT);
  else if (!cover && COVER_HINT.includes(summary.textContent)) summary.textContent = '';
  return cover;
}

// anderes Dreieck geladen: Eingaben gehören nicht mehr dazu
export function clearSelfCheck() {
  values = {};
  shown = false;
  checked = false;
  if (ctx) updateSelfCheck(true);
}

function targets() {
  return selfCheckTargets(ctx.getSolution(), ctx.getContext() || {});
}

// Gruppen mit Zwischenüberschrift (schon in der Sprache von TrigoBro)
const groups = () => [
  { id: 'side', title: text('Seiten', 'Sides') },
  { id: 'angle', title: text('Winkel', 'Angles') },
  { id: 'more', title: text('Fläche, Umfang, Höhen, Kreise', 'Area, perimeter, heights, circles') },
];

export function updateSelfCheck(force = false) {
  if (!ctx || !$('selfCheck')) return;
  const list = targets();
  $('selfCheck').hidden = !list.length;
  const keys = list.map((t) => `${t.key}:${t.unit}`).join('|');
  if (force || keys !== lastKeys) {
    lastKeys = keys;
    $('selfCheckFields').innerHTML = selfCheckFieldsHtml(list, values, groups());
  }
  evaluate(list);
}

function evaluate(list = targets()) {
  const { verdicts, filled, right, invalid, near } = evaluateEntries(list, values, { decimals: ctx.getDecimals(), checked, shown });
  showVerdicts($('selfCheckFields'), list, verdicts);
  $('selfCheckShow').textContent = shown ? text('Lösung verbergen', 'Hide solution') : text('Lösung zeigen', 'Show solution');
  $('selfCheckSummary').textContent = checked ? summaryText(filled, right, invalid, near) : '';
  syncCover();
}
