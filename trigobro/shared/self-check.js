// „Eigene Lösung prüfen“ – der gemeinsame Teil für alle Apps (Prüfrunde 2, X-17, SC2-12): Bewertung eines Werts,
// Bewertung aller Felder, Zusammenfassung und die Felder im Aufbau von Fachwerker (Name „A_z =“, Gruppen mit
// Zwischenüberschrift, mehrere Spalten; CSS in shared/app.css). Die App liefert nur ihre Ziele und verdrahtet die
// Knöpfe (StatiCulator: js/self-check.js).
//
// Ziel: { key, label (HTML, z. B. 'A<sub>z</sub>'), unit ('kN'), value (Zahl), group ('support', 'forces', 'bar' …),
//         hint (HTML, z. B. „bei x = 3.00 m“, optional) }
// Gruppen: [{ id: 'support', title: t_('Lagerkräfte') }, …] – Ziele ohne passende Gruppe stehen ohne Überschrift.
// Gruppentitel und flipText gehen durch t() aus shared/i18n.js: Ein Text ohne Eintrag im gemeinsamen Wörterbuch bleibt,
// wie er ist. Apps mit eigener Übersetzung (Fachwerker „Stabkräfte (Zug +, Druck −)“, TrigoBro „Seiten“) geben ihre
// Titel darum schon übersetzt hinein.
import { readNumber, numberIssue, neutralNumber, fixed, label, escapeHtml } from './format.js';
import { t, t_, tr, lang } from './i18n.js';

export const SELF_CHECK_GROUPS = [
  { id: 'support', title: t_('Lagerkräfte') },
  { id: 'forces', title: t_('Schnittgrössen') },
];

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

// Zahl mit Einheit als Text: „86.40 kN“, Grad ohne Abstand („76.102°“ wie sonst überall), ohne Einheit nur die Zahl
export const withUnit = (number, unit) => (!unit ? number : unit === '°' ? `${number}°` : `${number} ${unit}`);

// Die App hebt den getippten Text der Felder auf (values) und lässt ihn nach einem Sprachwechsel ohne Neuladen neu
// lesen. Auf Deutsch ist „1,500“ 1.5, auf Englisch 1500 (shared/format.js, RE-5): Damit die Eingabe ihren Wert
// behält, schreibt der erste Aufruf nach dem Wechsel den Text um („1.500“ bzw. „1500“, sichtbar im Feld).
// Winkel mit eigenem Zahlenleser (Ziel mit angleUnit, TrigoBro) bleiben, wie sie sind: Dort ist das Komma in beiden
// Sprachen das Dezimalzeichen („36,870“ = 36.87°). evaluateEntries und selfCheckFieldsHtml rufen das selbst auf; eine
// App mit eigenen Feldern ruft es am Anfang ihres Neuzeichnens auf.
const entryState = new WeakMap(); // values der App → { typedIn: Sprache ihrer Texte, angles: Schlüssel dieser Winkel }
export function keepEntries(values, targets = []) {
  const now = lang();
  const state = entryState.get(values) || { typedIn: now, angles: new Set() };
  entryState.set(values, state);
  for (const item of targets) if (item.angleUnit) state.angles.add(String(item.key));
  if (state.typedIn === now) return;
  for (const key of Object.keys(values)) if (!state.angles.has(key)) values[key] = neutralNumber(values[key], state.typedIn);
  state.typedIn = now;
}

// Alle Felder bewerten. Die Einheit des Felds darf im Feld stehen („86.4 kN“); eine fremde Einheit oder Text ist
// ungültig und wird mit Grund gemeldet („Einheit passt nicht: erwartet kN“). Liefert je Feld { state, text, solution }
// (text und solution als Text, nicht HTML) und die Zählung: filled (gültig ausgefüllt), right (davon richtig),
// invalid (ungültige Eingaben). flipText: eigener Text für „Betrag stimmt, Richtung falsch“ (z. B. Fachwerker:
// Zug und Druck vertauscht), als Funktion des Ziels.
// Apps mit eigenem Zahlenleser (TrigoBro: Winkel auch in gon, rad oder als π-Ausdruck) geben read(raw, item) – liefert
// die Zahl in der Einheit des Ziels, NaN (ungültig) oder null (leer) – und issueText(raw, item), den Grund bei
// ungültiger Eingabe. Ohne sie gilt shared/format.js (readNumber, numberIssue) mit der Einheit des Ziels.
export function evaluateEntries(targets, values, { decimals = 2, checked = false, shown = false, flipText = null, read = null, issueText = null } = {}) {
  keepEntries(values, targets);
  const d = Math.max(2, decimals);
  const readValue = read || ((raw, item) => readNumber(raw, item.unit).value);
  const issue = issueText || ((raw, item) => numberIssue(raw, item.unit));
  const verdicts = {};
  let filled = 0;
  let right = 0;
  let invalid = 0;
  let near = 0; // „≈ fast“: zählt als richtig, aber ohne Lob (summaryText)
  for (const item of targets) {
    const solution = `${withUnit(label(item.value, d), item.unit)}${item.hintText ? ` ${item.hintText}` : ''}`;
    const raw = values[item.key] ?? '';
    const entered = String(raw).trim() === '' ? null : readValue(raw, item);
    let text = '';
    let state = '';
    if (entered === null || entered === undefined || !checked) {
      text = '';
    } else if (Number.isNaN(entered)) {
      text = issue(raw, item);
      state = 'bad';
      invalid++;
    } else {
      filled++;
      const { state: verdict, diff } = judgeValue(entered, item.value, d);
      if (verdict === 'flip') {
        text = (flipText && flipText(item)) || t('✕ Betrag stimmt, Richtung bzw. Vorzeichen falsch');
        state = 'bad';
      } else if (verdict === 'good') {
        text = t('✓ stimmt');
        state = 'good';
        right++;
      } else if (verdict === 'near') {
        text = t('≈ fast – Rundung?');
        state = 'near';
        right++;
        near++;
      } else {
        text = tr`✕ daneben um ${diff > 0 ? '+' : '−'}${withUnit(fixed(Math.abs(diff), d), item.unit)}`;
        state = 'bad';
      }
    }
    verdicts[item.key] = { state, text, solution: shown ? solution : '', invalid: checked && Number.isNaN(entered) };
  }
  return { verdicts, filled, right, invalid, near };
}

// Zusammenfassung als ganze Sätze. Lob nur, wenn alles Eingetragene gültig und richtig ist (SC2-12), und nicht, wenn
// ein Wert nur „≈ fast“ stimmt (near, aus evaluateEntries): bis 2 % daneben hiess sonst „sauber gerechnet!“ (RE-6)
export function summaryText(filled, right, invalid = 0, near = 0) {
  const parts = [];
  if (filled) {
    const praise = right === filled && !invalid && !near;
    if (filled === 1) parts.push(praise ? tr`${right} von ${filled} Wert stimmt – sauber gerechnet!` : tr`${right} von ${filled} Wert stimmt.`);
    else parts.push(praise ? tr`${right} von ${filled} Werten stimmen – sauber gerechnet!` : tr`${right} von ${filled} Werten stimmen.`);
  }
  if (invalid === 1) parts.push(t('1 Eingabe ist ungültig – bitte korrigieren.'));
  else if (invalid > 1) parts.push(tr`${invalid} Eingaben sind ungültig – bitte korrigieren.`);
  return parts.join(' ');
}

// Felder als HTML: je Gruppe eine Zwischenüberschrift, je Ziel „A_z = [   ] kN“ und darunter die Rückmeldung.
// Die Rückmeldung ist mit dem Feld verbunden (aria-describedby), damit Bildschirmleser sie beim Feld vorlesen.
export function selfCheckFieldsHtml(targets, values, groups = SELF_CHECK_GROUPS, idPrefix = 'sc') {
  keepEntries(values, targets);
  const row = (item) => {
    const id = `${idPrefix}-${String(item.key).replace(/[^\w-]/g, '_')}`;
    return `<label class="self-check-row"><span class="self-check-name">${item.label} =</span>`
      + `<input type="text" inputmode="decimal" data-key="${escapeHtml(item.key)}" value="${escapeHtml(values[item.key] || '')}" placeholder="?" autocomplete="off" spellcheck="false" aria-describedby="${id}">`
      + `<span class="self-check-unit">${escapeHtml(item.unit)}</span>`
      + `${item.hint ? `<span class="self-check-hint">${item.hint}</span>` : ''}`
      + `<span class="self-check-verdict" id="${id}" data-verdict="${escapeHtml(item.key)}"></span></label>`;
  };
  const known = new Set(groups.map((g) => g.id));
  let html = targets.filter((item) => !known.has(item.group)).map(row).join('');
  for (const group of groups) {
    const items = targets.filter((item) => item.group === group.id);
    if (items.length) html += `<p class="sc-group">${escapeHtml(t(group.title))}</p>${items.map(row).join('')}`;
  }
  return html;
}

// Bewertung in die Felder schreiben (Rückmeldung, Farbe, aria-invalid). box: das Element mit den Feldern.
export function showVerdicts(box, targets, verdicts) {
  const cells = new Map([...box.querySelectorAll('[data-verdict]')].map((element) => [element.dataset.verdict, element]));
  const inputs = new Map([...box.querySelectorAll('input[data-key]')].map((element) => [element.dataset.key, element]));
  for (const item of targets) {
    const cell = cells.get(String(item.key));
    const input = inputs.get(String(item.key));
    const v = verdicts[item.key];
    if (!cell || !input || !v) continue;
    let html = escapeHtml(v.text);
    if (v.solution) html += `${html ? ' ' : ''}<span class="sc-solution">${escapeHtml(v.text ? tr`(Lösung: ${v.solution})` : v.solution)}</span>`;
    if (cell.__html !== html) {
      cell.__html = html;
      cell.innerHTML = html;
    }
    cell.className = `self-check-verdict${v.state ? ` ${v.state}` : ''}`;
    input.classList.toggle('sc-good', v.state === 'good' || v.state === 'near');
    input.classList.toggle('sc-bad', v.state === 'bad');
    // aria-invalid nur für ungültige Eingaben (keine Zahl, falsche Einheit), nicht für falsche Ergebnisse
    if (v.invalid) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }
}
