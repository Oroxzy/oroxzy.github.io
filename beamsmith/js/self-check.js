// „Eigene Lösung prüfen“: Lagerkräfte und Momente aus der Handrechnung eintragen und mit der Rechnung der App
// vergleichen. Rückmeldung pro Wert: stimmt, fast (Rundung), Richtung falsch oder daneben (mit Abweichung).
import { parseNumber, fixed, escapeHtml, htmlName } from '../shared/format.js';
import { t, tr } from '../shared/i18n.js';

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

// Felder aus dem aktuellen Ergebnis: Lagerkräfte (x nur beim festen Lager) und, wo vorhanden, M_max und M_min
function targets() {
  const { result, forces } = ctx.getLast() || {};
  if (!result || !result.ok) return [];
  const list = [];
  for (const r of result.reactions || []) {
    // BeamSmith kennt nur senkrechte Lasten: keine waagrechte Lagerkraft abfragen
    list.push({ key: `${r.name}z`, label: htmlName(`${r.name}_z`), unit: 'kN', value: r.Rz });
    // Einspannmoment wie im Lösungsweg: äusseres Moment auf den Träger, im Uhrzeigersinn positiv
    if (r.hasM) list.push({ key: `M${r.name}`, label: htmlName(`M_${r.name}`), unit: 'kNm', value: r.M, hint: t('(Einspannmoment, im Uhrzeigersinn ↻ positiv)') });
  }
  // Stützmomente über den Innenlagern (Durchlaufträger)
  if (result.kind === 'continuous' && result.steps && result.steps.ok) {
    for (const sp of result.steps.supports) {
      if (sp.moment.kind !== 'unknown' || sp.type === 'einspannung') continue;
      list.push({ key: `MS${sp.name}`, label: htmlName(`M_${sp.name}`), unit: 'kNm', value: sp.moment.value, hint: tr`(Stützmoment über Lager ${sp.name})` });
    }
  }
  if (forces && forces.ok) {
    if (forces.mMax && forces.mMax.m > 1e-9) list.push({ key: 'Mmax', label: 'M<sub>max</sub>', unit: 'kNm', value: forces.mMax.m, hint: tr`bei x = ${fixed(forces.mMax.x, 2)} m` });
    if (forces.mMin && forces.mMin.m < -1e-9) list.push({ key: 'Mmin', label: 'M<sub>min</sub>', unit: 'kNm', value: forces.mMin.m, hint: tr`bei x = ${fixed(forces.mMin.x, 2)} m` });
  }
  return list;
}

export function updateSelfCheck(force = false) {
  if (!ctx) return;
  const list = targets();
  $('selfCheck').hidden = !list.length;
  const keys = list.map((t) => t.key).join('|');
  if (force || keys !== lastKeys) {
    lastKeys = keys;
    $('selfCheckFields').innerHTML = list.map((t) => `<label class="self-check-row"><span class="self-check-name">${t.label}</span>`
      + `<input type="text" inputmode="decimal" data-key="${t.key}" value="${escapeHtml(values[t.key] || '')}" placeholder="?" autocomplete="off">`
      + `<span class="self-check-unit">${t.unit}</span><span class="self-check-verdict" data-verdict="${t.key}"></span></label>`).join('');
  }
  evaluate(list);
}

// Bewertung eines eingetragenen Werts: 'good' (stimmt), 'near' (fast – Rundung?), 'flip' (Betrag stimmt, Richtung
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

function evaluate(list = targets()) {
  const decimals = Math.max(2, ctx.getDecimals());
  let filled = 0;
  let right = 0;
  // (item statt t: t ist die Übersetzung)
  for (const item of list) {
    const cell = document.querySelector(`[data-verdict="${item.key}"]`);
    const input = document.querySelector(`input[data-key="${item.key}"]`);
    if (!cell || !input) continue;
    const solution = `${fixed(item.value, decimals)} ${item.unit}${item.hint ? ` ${item.hint}` : ''}`;
    const entered = parseNumber(values[item.key] ?? '');
    let html = '';
    let state = '';
    if (entered === null || !checked) {
      html = shown ? `<span class="sc-solution">${escapeHtml(solution)}</span>` : '';
    } else if (Number.isNaN(entered)) {
      html = t('keine Zahl');
      state = 'bad';
    } else {
      filled++;
      const { state: verdict, diff } = judgeValue(entered, item.value, decimals);
      if (verdict === 'flip') {
        html = t('✕ Betrag stimmt, Richtung bzw. Vorzeichen falsch');
        state = 'bad';
      } else if (verdict === 'good') {
        html = t('✓ stimmt');
        state = 'good';
        right++;
      } else if (verdict === 'near') {
        html = t('≈ fast – Rundung?');
        state = 'near';
        right++;
      } else {
        html = tr`✕ daneben um ${diff > 0 ? '+' : '−'}${fixed(Math.abs(diff), decimals)} ${item.unit}`;
        state = 'bad';
      }
      if (shown) html += ` <span class="sc-solution">${tr`richtig: ${escapeHtml(solution)}`}</span>`;
    }
    cell.innerHTML = html;
    cell.className = `self-check-verdict${state ? ` ${state}` : ''}`;
    input.classList.toggle('sc-good', state === 'good' || state === 'near');
    input.classList.toggle('sc-bad', state === 'bad');
  }
  $('selfCheckShow').textContent = shown ? t('Lösung verbergen') : t('Lösung zeigen');
  // Einzahl/Mehrzahl und Lob je als ganzer Satz
  let summary = '';
  if (checked && filled) {
    if (filled === 1) summary = right === filled ? tr`${right} von ${filled} Wert stimmt – sauber gerechnet!` : tr`${right} von ${filled} Wert stimmt.`;
    else summary = right === filled ? tr`${right} von ${filled} Werten stimmen – sauber gerechnet!` : tr`${right} von ${filled} Werten stimmen.`;
  }
  $('selfCheckSummary').textContent = summary;
  syncCover();
}
