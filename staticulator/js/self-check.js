// „Eigene Lösung prüfen“: Lagerkräfte und Momente aus der Handrechnung eintragen und mit der Rechnung der App
// vergleichen. Rückmeldung pro Wert: stimmt, fast (Rundung), Richtung falsch oder daneben (mit Abweichung).
// Aufbau wie Fachwerker (Gruppen „Lagerkräfte“ und „Schnittgrössen“, „A_z =“, mehrere Spalten; shared/self-check.js).
import { fixed, htmlName } from '../shared/format.js';
import { t, tr } from '../shared/i18n.js';
import { judgeValue, evaluateEntries, summaryText, selfCheckFieldsHtml, showVerdicts } from '../shared/self-check.js';

const $ = (id) => document.getElementById(id);
let ctx = null; // { getLast, getDecimals }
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

// Zum Selbsttest: Solange das Feld offen und noch nicht geprüft ist (und die Lösung nicht gezeigt), ist die Lösung
// verdeckt – Lagerkarten und Lösungsweg, Lagerkräfte in der Skizze, Querkraft- und Momentenfläche, Bemessung
// (Klasse sc-cover auf <html>, shared/app.css). „Prüfen“, „Lösung zeigen“ oder Zuklappen heben das auf.
function syncCover() {
  const panel = $('selfCheck');
  const cover = !!panel && !panel.hidden && panel.open && !checked && !shown;
  document.documentElement.classList.toggle('sc-cover', cover);
  const summary = $('selfCheckSummary');
  const hint = t('Die Lösung ist verdeckt, bis du prüfst oder „Lösung zeigen“ wählst.');
  if (cover && !summary.textContent) summary.textContent = hint;
  else if (!cover && summary.textContent === hint) summary.textContent = '';
  return cover;
}

// anderes System geladen: Eingaben gehören nicht mehr dazu
export function clearSelfCheck() {
  values = {};
  shown = false;
  checked = false;
  if (ctx) updateSelfCheck(true);
}

// Felder aus dem aktuellen Ergebnis: Lagerkräfte (x nur beim Festlager) und, wo vorhanden, M_max und M_min
function targets() {
  const { result, forces } = ctx.getLast() || {};
  if (!result || !result.ok) return [];
  const list = [];
  for (const r of result.reactions || []) {
    if (r.hasRx) list.push({ key: `${r.name}x`, group: 'support', label: htmlName(`${r.name}_x`), unit: 'kN', value: r.Rx });
    list.push({ key: `${r.name}z`, group: 'support', label: htmlName(`${r.name}_z`), unit: 'kN', value: r.Rz });
  }
  if (forces && forces.ok) {
    const at = (x) => tr`bei x = ${fixed(x, 2)} m`;
    if (forces.mMax && forces.mMax.m > 1e-9) list.push({ key: 'Mmax', group: 'forces', label: 'M<sub>max</sub>', unit: 'kNm', value: forces.mMax.m, hint: at(forces.mMax.x), hintText: at(forces.mMax.x) });
    if (forces.mMin && forces.mMin.m < -1e-9) list.push({ key: 'Mmin', group: 'forces', label: 'M<sub>min</sub>', unit: 'kNm', value: forces.mMin.m, hint: at(forces.mMin.x), hintText: at(forces.mMin.x) });
  }
  return list;
}

// Bewertung, Felder und Gruppen kommen aus shared/self-check.js (gleich in allen Apps); judgeValue für die Tests
export { judgeValue };

export function updateSelfCheck(force = false) {
  if (!ctx) return;
  const list = targets();
  $('selfCheck').hidden = !list.length;
  const keys = list.map((item) => `${item.key}:${item.hint || ''}`).join('|');
  if (force || keys !== lastKeys) {
    lastKeys = keys;
    $('selfCheckFields').innerHTML = selfCheckFieldsHtml(list, values);
  }
  evaluate(list);
}

function evaluate(list = targets()) {
  const { verdicts, filled, right, invalid, near } = evaluateEntries(list, values, { decimals: ctx.getDecimals(), checked, shown });
  showVerdicts($('selfCheckFields'), list, verdicts);
  $('selfCheckShow').textContent = shown ? t('Lösung verbergen') : t('Lösung zeigen');
  $('selfCheckSummary').textContent = checked ? summaryText(filled, right, invalid, near) : '';
  syncCover();
}
