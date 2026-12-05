// „Eigene Lösung prüfen“ (Fachwerker Web): Lagerkräfte und Stabkräfte aus der Handrechnung eintragen und mit der
// Rechnung der App vergleichen. Rückmeldung je Wert: stimmt, fast (Rundung), Zug und Druck vertauscht, daneben oder
// ungültig (keine Zahl, fremde Einheit: „12.5 kN“ gilt, „12.5 m“ nicht).
// Bewertung, Zusammenfassung und Felder kommen aus shared/self-check.js (gleich in allen Apps, Muster war dieses
// Modul); hier stehen nur die Ziele (Lager- und Stabkräfte in der Reihenfolge der Tabelle) und die Verdrahtung mit der
// Seite. Die Logik läuft ohne DOM (js/tests-ui.js); initSelfCheck/updateSelfCheck/clearSelfCheck verbinden sie mit
// der Seite.
import { escapeHtml } from '../shared/format.js';
import { judgeValue, evaluateEntries as evaluateShared, summaryText, selfCheckFieldsHtml, showVerdicts } from '../shared/self-check.js';
import { barLabel, supportLetters, reactsX, reactsZ } from './model.js';
import { L } from './i18n.js';

export { judgeValue, summaryText };

// Name mit Index als HTML: „O1“ → O<sub>1</sub>, „A_x“ → A<sub>x</sub>
function htmlLabel(name) {
  const text = String(name);
  const under = text.indexOf('_');
  if (under > 0) return `${escapeHtml(text.slice(0, under))}<sub>${escapeHtml(text.slice(under + 1))}</sub>`;
  // Strich direkt am Buchstaben, Index darunter (wie Skizze und Lösungsweg): D1' → D′₁
  const m = text.match(/^([A-Za-z]+)(\d+)(['′’]*)$/);
  if (m) return `${escapeHtml(m[1])}${'′'.repeat(m[3].length)}<sub>${m[2]}</sub>`;
  return escapeHtml(text);
}

// Felder aus dem Ergebnis: je Lager die wirkenden Komponenten (A_x, A_z …), dann alle Stabkräfte (Zug +, Druck −),
// beschriftet wie im Kurs („D₁ =“, das „=“ setzt shared/self-check.js) und in der Reihenfolge der Tabelle
// (barOrder: Stab-IDs, z. B. O, U, D, V)
export function selfCheckTargets(model, result, { barOrder = null } = {}) {
  if (!model || !result || !result.ok) return [];
  const list = [];
  const letters = supportLetters(model);
  model.supports.forEach((support, i) => {
    const r = result.reactions[i];
    if (!r) return;
    if (reactsX(support) && Number.isFinite(r.rx)) list.push({ key: `R${i}x`, group: 'support', label: htmlLabel(`${letters[i]}_x`), unit: 'kN', value: r.rx, ref: `S:${i}` });
    if (reactsZ(support) && Number.isFinite(r.rz)) list.push({ key: `R${i}z`, group: 'support', label: htmlLabel(`${letters[i]}_z`), unit: 'kN', value: r.rz, ref: `S:${i}` });
  });
  const index = new Map(model.bars.map((bar, i) => [bar.id, i]));
  const ids = Array.isArray(barOrder) && barOrder.length === model.bars.length ? barOrder : model.bars.map((bar) => bar.id);
  for (const id of ids) {
    const i = index.get(id);
    const N = i === undefined ? NaN : result.N[i];
    if (!Number.isFinite(N)) continue;
    // sub: Gruppe nach dem ersten Buchstaben (O, U, D, V …): jede beginnt im Prüffeld eine neue Zeile (FW2-14)
    list.push({ key: `N${id}`, group: 'bar', sub: barLabel(model, id).charAt(0).toUpperCase(), label: htmlLabel(barLabel(model, id)), unit: 'kN', value: N, ref: `A:${id}` });
  }
  return list;
}

// Zwischenüberschriften: „Lagerkräfte“ übersetzt shared selbst (t), der Titel der Stabkräfte ist schon übersetzt
// (t() findet ihn nicht im gemeinsamen Wörterbuch und lässt ihn stehen)
export function selfCheckGroups() {
  return [
    { id: 'support', title: 'Lagerkräfte' },
    { id: 'bar', title: L('Stabkräfte (Zug +, Druck −)', 'Bar forces (tension +, compression −)') },
  ];
}

// Bewertung aller Felder (shared/self-check.js): { verdicts: { key: { state, text, solution, invalid } }, filled,
// right, invalid }; bei Stäben heisst „Betrag stimmt, Vorzeichen falsch“ hier „Zug und Druck vertauscht“
export function evaluateEntries(targets, values, options = {}) {
  return evaluateShared(targets, values, {
    ...options,
    flipText: (item) => (item.group === 'bar' ? L('✕ Betrag stimmt, aber Zug und Druck vertauscht', '✕ magnitude right, but tension and compression swapped') : null),
  });
}

// ---------------------------------------------------------------- Seite

const $ = (id) => document.getElementById(id);
let ctx = null; // { getModel, getResult, getDecimals, barOrder, onCover }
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

// Solange das Feld offen und noch nicht geprüft ist (und die Lösung nicht gezeigt), ist die Lösung verdeckt:
// Lösungsweg, Stabkräfte-Tabelle, Krafteck, Ritterschnitt sowie Werte und Lagerkräfte in der Skizze
// (Klasse sc-cover auf <html>; shared/app.css und css/fachwerker.css)
function syncCover() {
  const panel = $('selfCheck');
  const cover = !!panel && !panel.hidden && panel.open && !checked && !shown;
  const before = document.documentElement.classList.contains('sc-cover');
  document.documentElement.classList.toggle('sc-cover', cover);
  // Skizze und Ergebniskarten der App neu zeichnen (verdeckt ohne Ergebnis)
  if (before !== cover && ctx && typeof ctx.onCover === 'function') ctx.onCover(cover);
  const summary = $('selfCheckSummary');
  const hints = [L('Die Lösung ist verdeckt, bis du prüfst oder „Lösung zeigen“ wählst.', 'The solution is hidden until you check or choose “Show solution”.'), 'Die Lösung ist verdeckt, bis du prüfst oder „Lösung zeigen“ wählst.', 'The solution is hidden until you check or choose “Show solution”.'];
  if (cover && !summary.textContent) summary.textContent = hints[0];
  else if (!cover && hints.includes(summary.textContent)) summary.textContent = '';
  return cover;
}

// anderes Fachwerk geladen: Eingaben gehören nicht mehr dazu
export function clearSelfCheck() {
  values = {};
  shown = false;
  checked = false;
  if (ctx) updateSelfCheck(true);
}

function targets() {
  const model = ctx.getModel();
  return selfCheckTargets(model, ctx.getResult(), { barOrder: typeof ctx.barOrder === 'function' && model ? ctx.barOrder(model) : null });
}

export function updateSelfCheck(force = false) {
  if (!ctx) return;
  const list = targets();
  $('selfCheck').hidden = !list.length;
  const keys = list.map((t) => `${t.key}:${t.label}`).join('|');
  if (force || keys !== lastKeys) {
    lastKeys = keys;
    const box = $('selfCheckFields');
    box.innerHTML = selfCheckFieldsHtml(list, values, selfCheckGroups(), 'fw-sc');
    // FW2-14: jede weitere Stabgruppe (O, U, D, V …) beginnt eine neue Zeile
    const rows = new Map([...box.querySelectorAll('input[data-key]')].map((input) => [input.dataset.key, input.closest('.self-check-row')]));
    const bars = list.filter((t) => t.group === 'bar');
    bars.forEach((t, i) => {
      if (i > 0 && t.sub !== bars[i - 1].sub && rows.get(t.key)) rows.get(t.key).classList.add('fw-sc-first');
    });
  }
  evaluate(list);
}

function evaluate(list = targets()) {
  const { verdicts, filled, right, invalid } = evaluateEntries(list, values, { decimals: ctx.getDecimals(), checked, shown });
  // Rückmeldung, Farbe und aria-invalid (nur ungültige Eingaben) wie in allen Apps
  showVerdicts($('selfCheckFields'), list, verdicts);
  $('selfCheckShow').textContent = shown ? L('Lösung verbergen', 'Hide solution') : L('Lösung zeigen', 'Show solution');
  $('selfCheckSummary').textContent = checked ? summaryText(filled, right, invalid) : '';
  syncCover();
}
