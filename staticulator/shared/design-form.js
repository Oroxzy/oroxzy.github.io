// Formular und Listen der Bemessungskarte, gleich in StatiCulator Web und BeamSmith Web (Grundregel: gleiche Wörter,
// gleiche Bausteine, gleiche Spalten). Die Apps liefern nur ihre Daten. Was nur eine App hat, baut sie mit denselben
// Bausteinen: BeamSmith Verwendung, Kategorie, Suche, 2× Profil, Eigengewicht und Lager mit Lagerkraft;
// StatiCulator die Profilauswahl der Reihe, freie Holzmasse, Stütze aus der Skizze und Flächenlasten.
//
// Listen (Profilliste): Profil · ✓ · η vorne (beim waagrechten Scrollen bleibt der Name stehen), danach die Werte;
// am Handy fallen die Nebenspalten (col-opt) weg. Zähler „12 von 22 passen“. „nur passende zeigen“ blendet die
// Zeilen mit ✕ aus (ausser der gewählten). ✓ heisst: alle Nachweise erfüllt, auch die Durchbiegung.
import { escapeHtml, fixed, plain } from './format.js';
import { percentText } from './steps.js';
import { EULER_TEXT, EULER_BETA } from './column-check.js';
import { TIMBER_EXPOSURE, DEFLECTION_LIMITS } from './beam-check.js';
import { deflectionCell, sigFixed, downFixed } from './beam-steps.js';
import { t, t_, tr } from './i18n.js';

// Sprache: Die Bausteine übersetzen ihre eigenen Texte. Was die Apps hineingeben (labelText, options, title …), kommt
// schon übersetzt und bekommt hier kein t() mehr.

// ---------- Wörter ----------

// deutsch (entstehen beim Laden), nur markiert: beim Anzeigen t(WORDS.family) usw.
export const WORDS = {
  material: t_('Werkstoff'),
  family: t_('Profilreihe'),
  grade: t_('Stahlsorte'),
  timberGrade: t_('Holzklasse'),
  exposure: t_('Feuchte'),
  list: t_('Profilliste (Zeile anklicken = dieses Profil nehmen)'),
  onlyFit: t_('nur passende zeigen'),
};

// ---------- Feldbausteine ----------

// Zahlenfeld (opts.text: Textfeld, z. B. Suche); opts.unit, opts.placeholder, opts.wide (breiteres Feld)
export function inputField(path, labelText, value, opts = {}) {
  const kind = opts.text ? ' data-kind="text"' : ' inputmode="decimal"';
  const shownValue = opts.text ? value || '' : plain(value);
  return `<label class="d-field${opts.wide ? ' wide' : ''}"${opts.title ? ` title="${escapeHtml(opts.title)}"` : ''}><span>${labelText}</span><span class="d-in"><input type="text"${kind} autocomplete="off" data-d="${path}" value="${escapeHtml(shownValue)}"${opts.placeholder ? ` placeholder="${escapeHtml(opts.placeholder)}"` : ''}>${opts.unit ? `<em>${opts.unit}</em>` : ''}</span></label>`;
}

// Auswahlfeld; options: [[wert, text], …]
export function selectField(path, labelText, options, value, opts = {}) {
  const list = options.map(([v, text]) => `<option value="${escapeHtml(String(v))}"${String(v) === String(value) ? ' selected' : ''}>${escapeHtml(text)}</option>`).join('');
  return `<label class="d-field"${opts.title ? ` title="${escapeHtml(opts.title)}"` : ''}><span>${labelText}</span><select data-d="${path}"${opts.disabled ? ' disabled' : ''}>${list}</select></label>`;
}

// Langer Auswahltext am Handy („Feuchteklasse 1: vor Witterung geschützt (η_w = 1.0)“): Passt der gewählte Text nicht
// ins Feld, steht er klein in einer Zeile darunter (.d-sel-full), sonst nicht (BT-2). fitSelectTexts(root) misst
// einmal; watchSelectTexts(root) einmal je Formular aufrufen, es folgt dann neuem Inhalt, der Auswahl, der Breite und
// dem Schrift-Zoom.
const SELECT_ARROW = 18; // Platz für den Pfeil der Auswahl (px)
let selectPen = null;

export function fitSelectTexts(root) {
  if (!root || typeof document === 'undefined') return;
  selectPen = selectPen || document.createElement('canvas').getContext('2d');
  for (const select of root.querySelectorAll('.d-field > select')) {
    let note = select.nextElementSibling;
    if (!note || !note.classList.contains('d-sel-full')) {
      note = document.createElement('span');
      note.className = 'd-sel-full';
      note.setAttribute('aria-hidden', 'true'); // die Auswahl nennt ihren Text selbst
      note.hidden = true;
      select.after(note);
    }
    const option = select.options[select.selectedIndex];
    const text = option ? option.text : '';
    const style = getComputedStyle(select);
    selectPen.font = style.font;
    const need = selectPen.measureText(text).width + Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.paddingRight) + SELECT_ARROW;
    const cut = select.clientWidth > 0 && need > select.clientWidth;
    // nur ändern, was anders ist: sonst meldet der Beobachter die eigene Änderung immer wieder
    if (note.hidden === cut) note.hidden = !cut;
    if (cut && note.textContent !== text) note.textContent = text;
  }
}

export function watchSelectTexts(root) {
  if (!root || root.selectTextsWatched || typeof window === 'undefined') return;
  root.selectTextsWatched = true;
  let queued = false;
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      fitSelectTexts(root);
    });
  };
  root.addEventListener('change', queue);
  if (typeof MutationObserver !== 'undefined') new MutationObserver(queue).observe(root, { childList: true, subtree: true });
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(queue).observe(root);
  fitSelectTexts(root);
}

export function checkField(path, labelText, checked, title = '', disabled = false) {
  return `<label class="d-check"${title ? ` title="${escapeHtml(title)}"` : ''}><input type="checkbox" data-d="${path}"${checked ? ' checked' : ''}${disabled ? ' disabled' : ''}><span>${labelText}</span></label>`;
}

// Radiogruppen wie im Betriebssystem (WAI-ARIA, BeamSmith G-U12): ein Tab-Stopp je Gruppe (der gewählte Knopf, ohne
// Wahl der erste), Pfeiltasten wählen den nächsten bzw. vorigen, Pos1/Ende den ersten bzw. letzten
const stop = (selected, index, anySelected) => (selected || (!anySelected && index === 0) ? '0' : '-1');

function onRadioKey(event) {
  const radio = event.target && event.target.closest ? event.target.closest('[role="radiogroup"] > [role="radio"]') : null;
  if (!radio || event.altKey || event.ctrlKey || event.metaKey) return;
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: 'first', End: 'last' }[event.key];
  if (step === undefined) return;
  const radios = [...radio.parentElement.children].filter((b) => b.getAttribute('role') === 'radio' && !b.disabled);
  const index = radios.indexOf(radio);
  const next = radios[step === 'first' ? 0 : step === 'last' ? radios.length - 1 : (index + step + radios.length) % radios.length];
  event.preventDefault();
  if (!next || next === radio) return;
  const { set, value } = next.dataset;
  next.click();
  // Die App baut das Formular beim Wählen neu auf: dann den neuen gewählten Knopf fokussieren
  const again = next.isConnected ? next : document.querySelector(`[role="radio"][data-set="${set}"][data-value="${value}"]`);
  if (again) again.focus();
}
if (typeof document !== 'undefined') document.addEventListener('keydown', onRadioKey);

// Umschalter; options: [[wert, text, title?], …]
export function segmented(path, options, value, label = '') {
  const anySelected = options.some(([v]) => v === value);
  return `<div class="d-seg" role="radiogroup"${label ? ` aria-label="${escapeHtml(label)}"` : ''}>${options.map(([v, text, title], i) => `<button type="button" role="radio" aria-checked="${v === value}" tabindex="${stop(v === value, i, anySelected)}" data-set="${path}" data-value="${v}" class="${v === value ? 'on' : ''}"${title ? ` title="${escapeHtml(title)}"` : ''}>${text}</button>`).join('')}</div>`;
}

// Umschalter mit der Beschriftung darüber wie bei Zahl- und Auswahlfeldern: alle Beschriftungen einer Zeile auf
// derselben Höhe, die Felder auf einer Grundlinie (BS2-11; vorher „Werkstoff“ links daneben, mittig)
export function segmentedField(path, labelText, options, value) {
  return `<div class="d-field d-seg-field"><span>${labelText}</span>${segmented(path, options, value, labelText)}</div>`;
}

// Werkstoff Stahl | Holz (erste Zeile von Träger und Stütze)
export function materialRow(path, value, extra = '') {
  return `<div class="d-row">${segmentedField(path, t(WORDS.material), [['steel', t('Stahl')], ['timber', t('Holz')]], value)}${extra}</div>`;
}

// Stahlsorte mit Fliessgrenze: „S235 (fy = 235 N/mm²)“; fyOf(grade) → N/mm² (sonst nur der Name)
export function gradeOptions(grades, fyOf) {
  return grades.map((g) => {
    const fy = g && fyOf ? fyOf(g) : null;
    return [g, fy ? `${g} (fy = ${fy} N/mm²)` : g];
  });
}

export const exposureOptions = () => TIMBER_EXPOSURE.map((e) => [e.id, t(e.text)]);

// ---------- Gleiche Zeilen der Formulare ----------

// Träger: Schnittgrössen aus dem System (mit Lastbeiwert) oder von Hand (M_d, V_d)
export function beamSourceRow(b) {
  return `<div class="d-row">${selectField('beam.source', t('Schnittgrössen'), [['system', t('aus dem System oben (grösstes M und V)')], ['manual', t('von Hand eingeben')]], b.source, { title: t('Aus dem System: M und V wie oben berechnet. Von Hand: Bemessungswerte M_d und V_d eingeben – dann ohne Durchbiegung und Querdruck.') })}`
    + (b.source === 'manual'
      ? `${inputField('beam.M', 'M<sub>d</sub>', b.M, { unit: 'kNm' })}${inputField('beam.V', 'V<sub>d</sub>', b.V, { unit: 'kN' })}<span class="d-hint">${t('Bemessungswerte; ohne System keine Durchbiegung und kein Querdruck')}</span>`
      : `${inputField('beam.gamma', t('Lastbeiwert γ<sub>F</sub>'), b.gamma, { placeholder: '1.0' })}<span class="d-hint">${t('1.0 = Lasten oben sind Bemessungswerte (q<sub>d</sub>, F<sub>d</sub>)')}</span>`)
    + '</div>';
}

// Träger aus Flachstahl oder Blech (Profilreihe FL): Breite b und Höhe h in Lastrichtung, h leer = die kleinste
// passende Höhe aus shared/steel-sections.js FLAT_HEIGHTS (die Liste darunter zeigt die Höhen daneben)
export function flatFields(b) {
  return inputField('beam.flatB', t('Breite b'), b.flatB, { unit: 'mm' })
    + inputField('beam.flatH', t('Höhe h'), b.flatH, { unit: 'mm', placeholder: t('automatisch') })
    + `<span class="d-hint">${t('h in Lastrichtung: flach liegend die Dicke, hochkant die Breite des Flachstahls')}</span>`;
}

export const limitField = (b) => selectField('beam.limit', t('Durchbiegung'), DEFLECTION_LIMITS.map(([v, text]) => [v, t(text)]), b.limit);

// Träger: grösste Spannweite eines Einfeldträgers mit Gleichlast q_d für den gewählten Querschnitt
export function spanRow(b) {
  return `<div class="d-row">${inputField('beam.qSpan', t('Grösste Spannweite für q<sub>d</sub> ='), b.qSpan, { unit: 'kN/m', placeholder: t('optional') })}<span class="d-hint">${t('Einfeldträger mit Gleichlast: l aus V<sub>Rd</sub> und M<sub>Rd</sub> des gewählten Querschnitts')}</span></div>`;
}

// ---------- Eulerfälle ----------

// text deutsch (EULER_TEXT, nur markiert): Anzeige mit t(e.text)
export const EULER_CASES = [1, 2, 3, 4].map((id) => ({ id, beta: EULER_BETA[id], text: EULER_TEXT[id] }));
export const eulerOptions = () => EULER_CASES.map((e) => [e.id, tr`Fall ${e.id} (β = ${e.beta})`]);

// Eulerfall als kleines Bild: Lagerung, Knickfigur (gestrichelt)
export function eulerIcon(id) {
  const x = 26;
  const top = 16;
  const bottom = 74;
  const shapes = {
    1: `M${x},${bottom} C${x},${bottom - 30} ${x + 6},${top + 14} ${x + 16},${top}`,
    2: `M${x},${bottom} Q${x + 22},${(top + bottom) / 2} ${x},${top}`,
    3: `M${x},${bottom} C${x},${bottom - 26} ${x + 20},${top + 22} ${x},${top}`,
    4: `M${x},${bottom} C${x},${bottom - 18} ${x + 13},${bottom - 18} ${x + 13},${(top + bottom) / 2} C${x + 13},${top + 18} ${x},${top + 18} ${x},${top}`,
  };
  const fixedFoot = (y, up) => {
    const sign = up ? -1 : 1;
    let s = `<line x1="${x - 11}" y1="${y}" x2="${x + 11}" y2="${y}" stroke-width="2"/>`;
    for (let k = -10; k <= 8; k += 4.5) s += `<line x1="${x + k}" y1="${y}" x2="${x + k + 4}" y2="${y + 5 * sign}" stroke-width="1"/>`;
    return s;
  };
  const pinFoot = (y) => `<path d="M${x},${y} L${x - 6},${y + 8} L${x + 6},${y + 8} Z" fill="none" stroke-width="1.4"/><line x1="${x - 9}" y1="${y + 8}" x2="${x + 9}" y2="${y + 8}" stroke-width="1.4"/>`;
  const pinHead = (y) => `<path d="M${x},${y} L${x - 6},${y - 8} L${x + 6},${y - 8} Z" fill="none" stroke-width="1.4"/><line x1="${x - 9}" y1="${y - 8}" x2="${x + 9}" y2="${y - 8}" stroke-width="1.4"/><line x1="${x - 9}" y1="${y - 11}" x2="${x + 9}" y2="${y - 11}" stroke-width="1" stroke-dasharray="2 2"/>`;
  // Lastpfeil wie in der Systemskizze: schlanke, gefüllte Spitze, der Schaft endet an ihrem Fuss
  const load = (y, dx = 0) => `<line x1="${x + dx}" y1="${y - 14}" x2="${x + dx}" y2="${y - 6.6}" stroke-width="1.4"/><path d="M${x + dx},${y - 1} L${x + dx - 2.3},${y - 7} L${x + dx + 2.3},${y - 7} Z" stroke="none" class="fill"/>`;
  let supports = '';
  if (id === 1) supports = fixedFoot(bottom) + load(top, 16);
  if (id === 2) supports = pinFoot(bottom) + pinHead(top);
  if (id === 3) supports = fixedFoot(bottom) + pinHead(top);
  if (id === 4) supports = fixedFoot(bottom) + fixedFoot(top, true);
  return `<svg viewBox="0 0 60 88" width="54" height="80" aria-hidden="true"><line x1="${x}" y1="${top}" x2="${x}" y2="${bottom}" stroke-width="2.4" class="col"/>`
    + `<path d="${shapes[id]}" fill="none" stroke-width="1.6" stroke-dasharray="4 3" class="buckle"/>${supports}</svg>`;
}

export function eulerPicker(path, value) {
  const anySelected = EULER_CASES.some((c) => c.id === value);
  return `<div class="d-euler" role="radiogroup" aria-label="${t('Eulerfall')}">${EULER_CASES.map((c, i) => `<button type="button" role="radio" aria-checked="${c.id === value}" tabindex="${stop(c.id === value, i, anySelected)}" class="${c.id === value ? 'on' : ''}" data-set="${path}" data-value="${c.id}" title="${escapeHtml(t(c.text))}">${eulerIcon(c.id)}<span>${tr`Fall ${c.id}`}<br><b>β = ${c.beta}</b></span></button>`).join('')}</div>`;
}

// Stütze: Länge (opts.withL: false, wenn die Länge aus der Skizze kommt), Eulerfall und eigenes β; darunter
// „um die schwache Achse z anders gehalten“ (Lz-Platzhalter: die Länge L)
export function lengthRows(c, { withL = true, L = c.L } = {}) {
  return `<div class="d-row">${withL ? inputField('column.L', t('Stützenlänge L'), c.L, { unit: 'm' }) : ''}${eulerPicker('column.euler', c.euler)}${inputField('column.beta', t('eigenes β'), c.beta, { placeholder: t('optional') })}</div>`
    + `<div class="d-row">${checkField('column.zOwn', t('um die schwache Achse z anders gehalten'), c.zOwn, t('z. B. Riegel oder Wand in halber Höhe: eigene Länge und Lagerung für das Knicken um z'))}`
    + (c.zOwn
      ? inputField('column.Lz', t('Länge L<sub>z</sub>'), c.Lz, { unit: 'm', placeholder: plain(L) })
        + selectField('column.eulerZ', t('Eulerfall um z'), eulerOptions(), c.eulerZ)
        + inputField('column.betaZ', t('eigenes β<sub>z</sub>'), c.betaZ, { placeholder: t('optional') })
      : '')
    + '</div>';
}

// Ergebniskopf der Stütze: „L_K = 3.00 m (Fall 2, β = 1)“, mit eigener Lagerung um z beide Knicklängen.
// k: column-check.js columnLengths, c: Eingaben der Stütze (euler, beta, eulerZ, betaZ)
export function lengthHead(k, c) {
  const caseText = (beta, own, id) => (own > 0 ? `β = ${plain(own)}` : tr`Fall ${id}, β = ${beta}`);
  return k.zOwn
    ? `L<sub>K,y</sub> = ${fixed(k.LkY, 2)} m (${caseText(k.beta, c.beta, c.euler)}) · L<sub>K,z</sub> = ${fixed(k.LkZ, 2)} m (${caseText(k.betaZ, c.betaZ, c.eulerZ)})`
    : `L<sub>K</sub> = ${fixed(k.LkY, 2)} m (${caseText(k.beta, c.beta, c.euler)})`;
}

export const kcTableField = (c) => checkField('column.kcTable', t('k<sub>c</sub>-Tabellenzeile (HBT) zeigen'), c.kcTable, t('Zur Erklärung wie an der Bauschule: λrel auf zwei Stellen runden; liegt der Wert zwischen zwei Zeilen (Schritt 0.02), die nächsthöhere nehmen, dann kc ablesen. Gerechnet wird mit dem genauen kc.'));

// ---------- Profilliste ----------

// „12 von 22 passen“; fit null = ohne Nachweis (keine Last); shown: so viele Zeilen stehen in der Liste
export function countText(fit, total, shown = null) {
  if (fit === null) return total === 1 ? tr`${total} Profil` : tr`${total} Profile`;
  const cut = shown !== null && shown < fit ? tr` · die ${shown} leichtesten gezeigt` : '';
  return tr`${fit} von ${total} passen${cut}`;
}

// Box mit Zähler, „nur passende zeigen“ und der scrollbaren Tabelle (title von der App: schon übersetzt);
// note: Zeile unter der Tabelle (HTML, z. B. cantileverNote)
export function candidateBox({ title = t(WORDS.list), head, body, count, onlyFit = false, tools = '', empty = '', note = '' }) {
  const none = empty || (onlyFit ? t('Kein passendes Profil – „nur passende zeigen“ ausschalten, um alle zu sehen.') : t('Kein Profil für diese Filter.'));
  return `<details class="sol-details d-candidates${onlyFit ? ' only-fit' : ''}" open><summary>${title}</summary>`
    + `<div class="d-cand-tools"><label class="check"><input type="checkbox" data-only-fit${onlyFit ? ' checked' : ''}> ${t(WORDS.onlyFit)}</label><span class="d-cand-count">${count}</span>${tools}</div>`
    + `<div class="d-cand-scroll"><table class="sol-table d-table"><thead>${head}</thead><tbody>${body || `<tr><td colspan="12" class="d-hint">${none}</td></tr>`}</tbody></table></div>${note}</details>`;
}

// Unter der Liste, was „K“ in der Spalte w heisst – nur, wenn ein K vorkommt (SC2-24: vorher nur im Tooltip, am
// Handy und im Druck gar nicht). slsList: die Durchbiegungen der Zeilen (wie für deflectionCell)
export function cantileverNote(slsList) {
  return slsList.some((sls) => sls && deflectionCell(sls).endsWith(' K')) ? `<p class="d-cand-note">${t('K = Durchbiegung am Kragarm')}</p>` : '';
}

// Werte unter 1 (Flachstahl: W = 0.833 cm³, M_Rd = 0.280 kNm) mit drei gültigen Stellen, sonst digits Dezimalen
const small = (value, digits) => (Math.abs(value) < 1 ? sigFixed(value, digits) : fixed(value, digits));

const pct = (eta, show = true) => (Number.isFinite(eta) && show ? `${percentText(eta)} %` : '–');

// Tabelle aus Spalten. columns: [{ head, title, cls ('num' | 'c'), opt (am Handy weg), cell(row), cellCls(row),
// cellTitle(row) }]; rows: [{ key, chosen, good (true | false | null), … }]; attr: Attribut mit dem Schlüssel der Zeile
// (Klick = dieses Profil nehmen). Im Tab-Lauf steht nur eine Zeile (die gewählte, sonst die erste passende); mit den
// Pfeiltasten geht es zur nächsten (rowKeys), Enter oder Leertaste nimmt sie (SC2-18)
export function listTable(columns, rows, attr = 'data-profile') {
  const classes = (c, extra = '') => [c.cls || '', c.opt ? 'col-opt' : '', c.name ? 'col-name' : '', extra].filter(Boolean).join(' ');
  const attrClass = (text) => (text ? ` class="${text}"` : '');
  const head = `<tr>${columns.map((c) => `<th${attrClass(classes(c))}${c.title ? ` title="${escapeHtml(c.title)}"` : ''}>${c.head}</th>`).join('')}</tr>`;
  const entry = rowEntry(rows);
  const body = rows.map((r, index) => {
    const cls = [r.chosen ? 'chosen' : '', r.good === false ? 'fail' : ''].filter(Boolean).join(' ');
    const cells = columns.map((c) => {
      const title = c.cellTitle ? c.cellTitle(r) : '';
      return `<td${attrClass(classes(c, c.cellCls ? c.cellCls(r) : ''))}${title ? ` title="${escapeHtml(title)}"` : ''}>${c.cell(r)}</td>`;
    }).join('');
    return `<tr ${attr}="${escapeHtml(String(r.key))}"${cls ? ` class="${cls}"` : ''} tabindex="${index === entry ? 0 : -1}" aria-selected="${!!r.chosen}">${cells}</tr>`;
  }).join('');
  return { head, body };
}

// Zeile im Tab-Lauf: die gewählte, sonst die erste passende, sonst die erste (rows: [{ chosen, good }])
export function rowEntry(rows) {
  const chosen = rows.findIndex((r) => r.chosen);
  if (chosen >= 0) return chosen;
  const good = rows.findIndex((r) => r.good !== false);
  return good >= 0 ? good : 0;
}

// Pfeiltasten in einer Liste aus listTable (bzw. gleich gebauten Zeilen): ↑/↓ zur sichtbaren Nachbarzeile, Pos1/Ende
// zur ersten/letzten; die Zeile mit dem Fokus kommt in den Tab-Lauf. Liefert true, wenn die Taste verbraucht ist.
export function rowKeys(event, selector) {
  const row = event.target.closest(selector);
  if (!row || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return false;
  const rows = [...row.parentElement.querySelectorAll(selector)].filter((r) => r.getClientRects().length);
  const at = rows.indexOf(row);
  const next = rows[event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1 : Math.min(rows.length - 1, Math.max(0, at + (event.key === 'ArrowDown' ? 1 : -1)))];
  event.preventDefault();
  if (!next || next === row) return true;
  for (const r of row.parentElement.querySelectorAll(selector)) r.tabIndex = r === next ? 0 : -1;
  next.focus({ preventScroll: false });
  return true;
}

// gemeinsame Spalten: Name, ✓, η, Profilreihe, Stahlsorte bzw. Holzklasse, Gewicht (Köpfe und Titel von der App:
// schon übersetzt; eigene hier mit t() beim Bauen der Tabelle)
const nameColumn = (head = t('Profil')) => ({ head, name: true, cell: (r) => escapeHtml(r.label) });
const checkColumn = () => ({ head: '', title: t('✓: alle Nachweise erfüllt'), cls: 'c', cell: (r) => (r.good === null ? '' : r.good ? '✓' : '✕'), cellCls: (r) => (r.good === null ? '' : r.good ? 'yes' : 'no') });
const etaColumn = (show) => ({ head: 'η', title: t('massgebende Ausnutzung'), cls: 'num', cell: (r) => pct(r.eta, show), cellTitle: (r) => r.etaTitle || '' });
// (am Handy weg: der Name sagt meist schon, welche Reihe es ist)
const extraColumns = ({ family = false, grade = false, familyHead = t(WORDS.family), gradeHead = t(WORDS.grade) }) => [
  family ? { head: familyHead, opt: true, cell: (r) => escapeHtml(r.family || '') } : null,
  grade ? { head: gradeHead, opt: true, cell: (r) => (r.gradeTitle ? `<span title="${escapeHtml(r.gradeTitle)}">${escapeHtml(r.grade || '')}</span>` : escapeHtml(r.grade || '')) } : null,
].filter(Boolean);
const weightColumn = (perArea = false) => ({ head: perArea ? 'kg/m²' : 'kg/m', title: perArea ? t('je Meter Wand') : '', cls: 'num', opt: true, cell: (r) => small(r.g, 1) });

// Träger: Profil · ✓ · η · (Profilreihe) · (Güte) · kg/m · W · M_Rd · η_M · η_V · (w)
// rows: { key, label, chosen, good, eta, etaTitle, family, grade, g, W, mRd, etaM, etaV (null: –), sls }
// opts: { axis, wall (je Meter Wand), deflection (Spalte w), family, grade, gradeHead, hasDemand, wTitle }
export function beamListParts(rows, opts = {}) {
  const unit = opts.wall ? '/m' : '';
  const show = opts.hasDemand !== false;
  const columns = [
    nameColumn(opts.nameHead),
    checkColumn(),
    etaColumn(show),
    ...extraColumns(opts),
    weightColumn(opts.wall),
    { head: `W${opts.axis ? `<sub>${opts.axis}</sub>` : ''} [cm³${unit}]`, title: opts.wTitle || '', cls: 'num', cell: (r) => small(r.W, 1) },
    { head: `M<sub>Rd</sub> [kNm${unit}]`, cls: 'num', cell: (r) => (Math.abs(r.mRd) < 1 ? downFixed(r.mRd, 1, 3) : downFixed(r.mRd, 1)) },
    { head: 'η<sub>M</sub>', cls: 'num', opt: true, cell: (r) => pct(r.etaM, show) },
    { head: 'η<sub>V</sub>', title: t('Querkraft (Holz: Schub)'), cls: 'num', opt: true, cell: (r) => (r.etaV === null || r.etaV === undefined ? '–' : pct(r.etaV, show)) },
    opts.deflection ? { head: 'w [mm]', title: t('massgebende Durchbiegung, K = am Kragarm'), cls: 'num', cell: (r) => deflectionCell(r.sls) } : null,
  ].filter(Boolean);
  return listTable(columns, rows, opts.attr);
}

// Stütze: Profil · ✓ · η · (Profilreihe) · (Güte) · kg/m · A · N_K,Rd,y · N_K,Rd,z (massgebende fett)
// rows: { key, label, chosen, good, eta, family, grade, g, A, nY, nZ, gov ('y' | 'z' | null bei gleichen), digits, eff }
export function columnListParts(rows, opts = {}) {
  const nCell = (axis) => (r) => {
    const value = `${downFixed(axis === 'y' ? r.nY : r.nZ, r.digits || 0)}${r.eff ? '<sup>A<sub>eff</sub></sup>' : ''}`;
    return r.gov === axis ? `<b>${value}</b>` : value;
  };
  const columns = [
    nameColumn(opts.nameHead),
    checkColumn(),
    etaColumn(true),
    ...extraColumns(opts),
    weightColumn(false),
    { head: 'A [cm²]', cls: 'num', opt: true, cell: (r) => fixed(r.A, 2) },
    { head: 'N<sub>K,Rd,y</sub> [kN]', title: t('Knickwiderstand um y (fett: massgebend)'), cls: 'num', cell: nCell('y'), cellTitle: (r) => (r.eff ? t('Querschnittsklasse 4: mit der wirksamen Fläche A_eff (EN 1993-1-5)') : '') },
    { head: 'N<sub>K,Rd,z</sub> [kN]', title: t('Knickwiderstand um z (fett: massgebend)'), cls: 'num', cell: nCell('z') },
  ];
  return listTable(columns, rows, opts.attr);
}

// Zugstab: Profil · ✓ · η · (Profilreihe) · (Güte) · kg/m · A · N_t,Rd
// rows: { key, label, chosen, good, eta, family, grade, g, A, nRd, digits }
export function tensionListParts(rows, opts = {}) {
  const columns = [
    nameColumn(opts.nameHead),
    checkColumn(),
    etaColumn(true),
    ...extraColumns(opts),
    weightColumn(false),
    { head: 'A [cm²]', cls: 'num', cell: (r) => fixed(r.A, 2) },
    { head: 'N<sub>t,Rd</sub> [kN]', cls: 'num', cell: (r) => downFixed(r.nRd, r.digits || 0) },
  ];
  return listTable(columns, rows, opts.attr);
}
