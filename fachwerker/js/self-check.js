// „Eigene Lösung prüfen“ (Fachwerker Web): Lagerkräfte und Stabkräfte aus der Handrechnung eintragen und mit der
// Rechnung der App vergleichen. Rückmeldung je Wert: stimmt, fast (Rundung), Vorzeichen falsch oder daneben.
// Muster: StatiCulator Web js/self-check.js (judgeValue unverändert). Die Logik (Ziele, Bewertung, Zusammenfassung)
// läuft ohne DOM (js/tests-ui.js); initSelfCheck/updateSelfCheck/clearSelfCheck verbinden sie mit der Seite.
import { parseNumber, fixed, escapeHtml } from '../shared/format.js';
import { barLabel, supportLetters, reactsX, reactsZ } from './model.js';
import { L } from './i18n.js';

// Bewertung eines eingetragenen Werts: 'good' (stimmt), 'near' (fast – Rundung?), 'flip' (Betrag stimmt, Vorzeichen
// falsch) oder 'off' (daneben). Toleranzen an die Dezimalstellen gebunden (1 bzw. 3 Einheiten der letzten Stelle,
// relativ 0.5 % bzw. 2 %). Das Vorzeichen zuerst: Auch ein kleiner Wert mit falscher Richtung ist falsch, nicht „fast“.
export function judgeValue(entered, value, decimals = 2) {
  const diff = entered - value;
  const step = Math.pow(10, -decimals);
  const tol = Math.max(step, Math.abs(value) * 0.005);
  const near = Math.max(3 * step, Math.abs(value) * 0.02);
  if (Math.abs(value) >= step / 2 && entered * value < 0 && Math.abs(entered + value) <= near) return { state: 'flip', diff };
  if (Math.abs(diff) <= tol) return { state: 'good', diff };
  if (Math.abs(diff) <= near) return { state: 'near', diff };
  return { state: 'off', diff };
}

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
// beschriftet wie im Kurs („D₁ =“) und in der Reihenfolge der Tabelle (barOrder: Stab-IDs, z. B. O, U, D, V)
export function selfCheckTargets(model, result, { barOrder = null } = {}) {
  if (!model || !result || !result.ok) return [];
  const list = [];
  const letters = supportLetters(model);
  model.supports.forEach((support, i) => {
    const r = result.reactions[i];
    if (!r) return;
    if (reactsX(support) && Number.isFinite(r.rx)) list.push({ key: `R${i}x`, group: 'support', label: `${htmlLabel(`${letters[i]}_x`)} =`, unit: 'kN', value: r.rx, ref: `S:${i}` });
    if (reactsZ(support) && Number.isFinite(r.rz)) list.push({ key: `R${i}z`, group: 'support', label: `${htmlLabel(`${letters[i]}_z`)} =`, unit: 'kN', value: r.rz, ref: `S:${i}` });
  });
  const index = new Map(model.bars.map((bar, i) => [bar.id, i]));
  const ids = Array.isArray(barOrder) && barOrder.length === model.bars.length ? barOrder : model.bars.map((bar) => bar.id);
  for (const id of ids) {
    const i = index.get(id);
    const N = i === undefined ? NaN : result.N[i];
    if (!Number.isFinite(N)) continue;
    list.push({ key: `N${id}`, group: 'bar', label: `${htmlLabel(barLabel(model, id))} =`, unit: 'kN', value: N, ref: `A:${id}` });
  }
  return list;
}

// Bewertung aller Felder: { verdicts: { key: { state, text, solution } }, filled, right }
// state: '' (leer/nicht geprüft), 'good', 'near', 'bad'
export function evaluateEntries(targets, values, { decimals = 2, checked = false, shown = false } = {}) {
  const d = Math.max(2, decimals);
  const verdicts = {};
  let filled = 0;
  let right = 0;
  for (const t of targets) {
    const solution = `${fixed(t.value, d)} ${t.unit}`;
    const entered = parseNumber(values[t.key] ?? '');
    let text = '';
    let state = '';
    if (entered === null || !checked) {
      text = '';
    } else if (Number.isNaN(entered)) {
      text = L('keine Zahl', 'not a number');
      state = 'bad';
    } else {
      filled++;
      const { state: verdict, diff } = judgeValue(entered, t.value, d);
      if (verdict === 'flip') {
        text = t.group === 'bar'
          ? L('✕ Betrag stimmt, aber Zug und Druck vertauscht', '✕ magnitude right, but tension and compression swapped')
          : L('✕ Betrag stimmt, Richtung bzw. Vorzeichen falsch', '✕ magnitude right, direction or sign wrong');
        state = 'bad';
      } else if (verdict === 'good') {
        text = L('✓ stimmt', '✓ correct');
        state = 'good';
        right++;
      } else if (verdict === 'near') {
        text = L('≈ fast – Rundung?', '≈ close – rounding?');
        state = 'near';
        right++;
      } else {
        text = L(`✕ daneben um ${diff > 0 ? '+' : '−'}${fixed(Math.abs(diff), d)} ${t.unit}`, `✕ off by ${diff > 0 ? '+' : '−'}${fixed(Math.abs(diff), d)} ${t.unit}`);
        state = 'bad';
      }
    }
    verdicts[t.key] = { state, text, solution: shown ? solution : '' };
  }
  return { verdicts, filled, right };
}

export function summaryText(filled, right) {
  if (!filled) return '';
  if (right === filled) return L(`${right} von ${filled} ${filled === 1 ? 'Wert stimmt' : 'Werten stimmen'} – sauber gerechnet!`, `${right} of ${filled} ${filled === 1 ? 'value is' : 'values are'} correct – well done!`);
  return L(`${right} von ${filled} ${filled === 1 ? 'Wert stimmt' : 'Werten stimmen'}.`, `${right} of ${filled} ${filled === 1 ? 'value is' : 'values are'} correct.`);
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
    const row = (t) => `<label class="self-check-row"><span class="self-check-name">${t.label}</span>`
      + `<input type="text" inputmode="decimal" data-key="${t.key}" value="${escapeHtml(values[t.key] || '')}" placeholder="?" autocomplete="off" spellcheck="false">`
      + `<span class="self-check-unit">${t.unit}</span><span class="self-check-verdict" data-verdict="${t.key}"></span></label>`;
    const supports = list.filter((t) => t.group === 'support');
    const bars = list.filter((t) => t.group === 'bar');
    $('selfCheckFields').innerHTML = (supports.length ? `<p class="fw-sc-group">${escapeHtml(L('Lagerkräfte', 'Support reactions'))}</p>${supports.map(row).join('')}` : '')
      + (bars.length ? `<p class="fw-sc-group">${escapeHtml(L('Stabkräfte (Zug +, Druck −)', 'Bar forces (tension +, compression −)'))}</p>${bars.map(row).join('')}` : '');
  }
  evaluate(list);
}

function evaluate(list = targets()) {
  const { verdicts, filled, right } = evaluateEntries(list, values, { decimals: ctx.getDecimals(), checked, shown });
  // Felder einmal suchen (nicht je Ziel im ganzen Dokument: bei grossen Fachwerken sehr viele)
  const box = $('selfCheckFields');
  const cells = new Map([...box.querySelectorAll('[data-verdict]')].map((element) => [element.dataset.verdict, element]));
  const inputs = new Map([...box.querySelectorAll('input[data-key]')].map((element) => [element.dataset.key, element]));
  for (const t of list) {
    const cell = cells.get(t.key);
    const input = inputs.get(t.key);
    if (!cell || !input) continue;
    const v = verdicts[t.key];
    let html = escapeHtml(v.text);
    if (v.solution) html += `${html ? ' ' : ''}<span class="sc-solution">${escapeHtml(v.text ? L(`richtig: ${v.solution}`, `correct: ${v.solution}`) : v.solution)}</span>`;
    if (cell.__html !== html) {
      cell.__html = html;
      cell.innerHTML = html;
    }
    cell.className = `self-check-verdict${v.state ? ` ${v.state}` : ''}`;
    input.classList.toggle('sc-good', v.state === 'good' || v.state === 'near');
    input.classList.toggle('sc-bad', v.state === 'bad');
  }
  $('selfCheckShow').textContent = shown ? L('Lösung verbergen', 'Hide solution') : L('Lösung zeigen', 'Show solution');
  $('selfCheckSummary').textContent = checked ? summaryText(filled, right) : '';
  syncCover();
}
