// Formular und Listen der Bemessungskarte, gleich in StatiCulator Web und BeamSmith Web (Grundregel: gleiche Wörter,
// gleiche Bausteine, gleiche Spalten). Die Apps liefern nur ihre Daten. Was nur eine App hat, baut sie mit denselben
// Bausteinen: BeamSmith Verwendung, Kategorie, Suche, 2x Profil, Eigengewicht und Lager mit Auflagerkraft;
// StatiCulator die Profilauswahl der Reihe, freie Holzmasse, Stütze aus der Skizze und Flächenlasten.
//
// Listen (Profilliste): Profil · ✓ · η vorne (beim waagrechten Scrollen bleibt der Name stehen), danach die Werte;
// am Handy fallen die Nebenspalten (col-opt) weg. Zähler „12 von 22 passen“. „nur passende zeigen“ blendet die
// Zeilen mit ✕ aus (ausser der gewählten). ✓ heisst: alle Nachweise erfüllt, auch die Durchbiegung.
import { escapeHtml, fixed, plain } from './format.js';
import { percentText } from './steps.js';
import { EULER_TEXT, EULER_BETA } from './column-check.js';
import { TIMBER_EXPOSURE, DEFLECTION_LIMITS } from './beam-check.js';
import { deflectionCell } from './beam-steps.js';

// ---------- Wörter ----------

export const WORDS = {
  material: 'Werkstoff',
  family: 'Profilreihe',
  grade: 'Stahlsorte',
  timberGrade: 'Holzklasse',
  exposure: 'Feuchte',
  list: 'Profilliste (Zeile anklicken = dieses Profil nehmen)',
  onlyFit: 'nur passende zeigen',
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
  const list = options.map(([v, t]) => `<option value="${escapeHtml(String(v))}"${String(v) === String(value) ? ' selected' : ''}>${escapeHtml(t)}</option>`).join('');
  return `<label class="d-field"${opts.title ? ` title="${escapeHtml(opts.title)}"` : ''}><span>${labelText}</span><select data-d="${path}"${opts.disabled ? ' disabled' : ''}>${list}</select></label>`;
}

export function checkField(path, labelText, checked, title = '', disabled = false) {
  return `<label class="d-check"${title ? ` title="${escapeHtml(title)}"` : ''}><input type="checkbox" data-d="${path}"${checked ? ' checked' : ''}${disabled ? ' disabled' : ''}><span>${labelText}</span></label>`;
}

// Umschalter; options: [[wert, text, title?], …]
export function segmented(path, options, value, label = '') {
  return `<div class="d-seg" role="radiogroup"${label ? ` aria-label="${escapeHtml(label)}"` : ''}>${options.map(([v, t, title]) => `<button type="button" role="radio" aria-checked="${v === value}" data-set="${path}" data-value="${v}" class="${v === value ? 'on' : ''}"${title ? ` title="${escapeHtml(title)}"` : ''}>${t}</button>`).join('')}</div>`;
}

// Werkstoff Stahl | Holz (erste Zeile von Träger und Stütze)
export function materialRow(path, value, extra = '') {
  return `<div class="d-row"><span class="d-label">${WORDS.material}</span>${segmented(path, [['steel', 'Stahl'], ['timber', 'Holz']], value, WORDS.material)}${extra}</div>`;
}

// Stahlsorte mit Fliessgrenze: „S235 (fy = 235 N/mm²)“; fyOf(grade) → N/mm² (sonst nur der Name)
export function gradeOptions(grades, fyOf) {
  return grades.map((g) => {
    const fy = g && fyOf ? fyOf(g) : null;
    return [g, fy ? `${g} (fy = ${fy} N/mm²)` : g];
  });
}

export const exposureOptions = () => TIMBER_EXPOSURE.map((e) => [e.id, e.text]);

// ---------- Gleiche Zeilen der Formulare ----------

// Träger: Schnittgrössen aus dem System (mit Lastbeiwert) oder von Hand (M_d, V_d)
export function beamSourceRow(b) {
  return `<div class="d-row">${selectField('beam.source', 'Schnittgrössen', [['system', 'aus dem System oben (grösstes M und V)'], ['manual', 'von Hand eingeben']], b.source, { title: 'Aus dem System: M und V wie oben berechnet. Von Hand: Bemessungswerte M_d und V_d eingeben – dann ohne Durchbiegung und Querdruck.' })}`
    + (b.source === 'manual'
      ? `${inputField('beam.M', 'M<sub>d</sub>', b.M, { unit: 'kNm' })}${inputField('beam.V', 'V<sub>d</sub>', b.V, { unit: 'kN' })}<span class="d-hint">Bemessungswerte; ohne System keine Durchbiegung und kein Querdruck</span>`
      : `${inputField('beam.gamma', 'Lastbeiwert γ<sub>F</sub>', b.gamma, { placeholder: '1.0' })}<span class="d-hint">1.0 = Lasten oben sind Bemessungswerte (q<sub>d</sub>, F<sub>d</sub>)</span>`)
    + '</div>';
}

export const limitField = (b) => selectField('beam.limit', 'Durchbiegung', DEFLECTION_LIMITS, b.limit);

// Träger: grösste Spannweite eines Einfeldträgers mit Gleichlast q_d für den gewählten Querschnitt
export function spanRow(b) {
  return `<div class="d-row">${inputField('beam.qSpan', 'Grösste Spannweite für q<sub>d</sub> =', b.qSpan, { unit: 'kN/m', placeholder: 'optional' })}<span class="d-hint">Einfeldträger mit Gleichlast: l aus V<sub>Rd</sub> und M<sub>Rd</sub> des gewählten Querschnitts</span></div>`;
}

// ---------- Eulerfälle ----------

export const EULER_CASES = [1, 2, 3, 4].map((id) => ({ id, beta: EULER_BETA[id], text: EULER_TEXT[id] }));
export const eulerOptions = () => EULER_CASES.map((e) => [e.id, `Fall ${e.id} (β = ${e.beta})`]);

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
  return `<div class="d-euler" role="radiogroup" aria-label="Eulerfall">${EULER_CASES.map((c) => `<button type="button" role="radio" aria-checked="${c.id === value}" class="${c.id === value ? 'on' : ''}" data-set="${path}" data-value="${c.id}" title="${escapeHtml(c.text)}">${eulerIcon(c.id)}<span>Fall ${c.id}<br><b>β = ${c.beta}</b></span></button>`).join('')}</div>`;
}

// Stütze: Länge (opts.withL: false, wenn die Länge aus der Skizze kommt), Eulerfall und eigenes β; darunter
// „um die schwache Achse z anders gehalten“ (Lz-Platzhalter: die Länge L)
export function lengthRows(c, { withL = true, L = c.L } = {}) {
  return `<div class="d-row">${withL ? inputField('column.L', 'Stützenlänge L', c.L, { unit: 'm' }) : ''}${eulerPicker('column.euler', c.euler)}${inputField('column.beta', 'eigenes β', c.beta, { placeholder: 'optional' })}</div>`
    + `<div class="d-row">${checkField('column.zOwn', 'um die schwache Achse z anders gehalten', c.zOwn, 'z. B. Riegel oder Wand in halber Höhe: eigene Länge und Lagerung für das Knicken um z')}`
    + (c.zOwn
      ? inputField('column.Lz', 'Länge L<sub>z</sub>', c.Lz, { unit: 'm', placeholder: plain(L) })
        + selectField('column.eulerZ', 'Eulerfall um z', eulerOptions(), c.eulerZ)
        + inputField('column.betaZ', 'eigenes β<sub>z</sub>', c.betaZ, { placeholder: 'optional' })
      : '')
    + '</div>';
}

// Ergebniskopf der Stütze: „L_K = 3.00 m (Fall 2, β = 1)“, mit eigener Lagerung um z beide Knicklängen.
// k: column-check.js columnLengths, c: Eingaben der Stütze (euler, beta, eulerZ, betaZ)
export function lengthHead(k, c) {
  const caseText = (beta, own, id) => (own > 0 ? `β = ${plain(own)}` : `Fall ${id}, β = ${beta}`);
  return k.zOwn
    ? `L<sub>K,y</sub> = ${fixed(k.LkY, 2)} m (${caseText(k.beta, c.beta, c.euler)}) · L<sub>K,z</sub> = ${fixed(k.LkZ, 2)} m (${caseText(k.betaZ, c.betaZ, c.eulerZ)})`
    : `L<sub>K</sub> = ${fixed(k.LkY, 2)} m (${caseText(k.beta, c.beta, c.euler)})`;
}

export const kcTableField = (c) => checkField('column.kcTable', 'k<sub>c</sub> wie aus der HBT-Tabelle', c.kcTable, 'Wie an der Bauschule üblich: λrel auf zwei Stellen runden; liegt der Wert zwischen zwei Zeilen (Schritt 0.02), die nächsthöhere nehmen, dann kc ablesen');

// ---------- Profilliste ----------

// „12 von 22 passen“; fit null = ohne Nachweis (keine Last); shown: so viele Zeilen stehen in der Liste
export function countText(fit, total, shown = null) {
  if (fit === null) return `${total} ${total === 1 ? 'Profil' : 'Profile'}`;
  const cut = shown !== null && shown < fit ? ` · die ${shown} leichtesten gezeigt` : '';
  return `${fit} von ${total} passen${cut}`;
}

// Box mit Zähler, „nur passende zeigen“ und der scrollbaren Tabelle
export function candidateBox({ title = WORDS.list, head, body, count, onlyFit = false, tools = '', empty = '' }) {
  const none = empty || (onlyFit ? 'Kein passendes Profil – „nur passende zeigen“ ausschalten, um alle zu sehen.' : 'Kein Profil für diese Filter.');
  return `<details class="sol-details d-candidates${onlyFit ? ' only-fit' : ''}" open><summary>${title}</summary>`
    + `<div class="d-cand-tools"><label class="check"><input type="checkbox" data-only-fit${onlyFit ? ' checked' : ''}> ${WORDS.onlyFit}</label><span class="d-cand-count">${count}</span>${tools}</div>`
    + `<div class="d-cand-scroll"><table class="sol-table d-table"><thead>${head}</thead><tbody>${body || `<tr><td colspan="12" class="d-hint">${none}</td></tr>`}</tbody></table></div></details>`;
}

const pct = (eta, show = true) => (Number.isFinite(eta) && show ? `${percentText(eta)} %` : '–');

// Tabelle aus Spalten. columns: [{ head, title, cls ('num' | 'c'), opt (am Handy weg), cell(row), cellCls(row),
// cellTitle(row) }]; rows: [{ key, chosen, good (true | false | null), … }]; attr: Attribut mit dem Schlüssel der Zeile
// (Klick = dieses Profil nehmen)
export function listTable(columns, rows, attr = 'data-profile') {
  const classes = (c, extra = '') => [c.cls || '', c.opt ? 'col-opt' : '', c.name ? 'col-name' : '', extra].filter(Boolean).join(' ');
  const attrClass = (text) => (text ? ` class="${text}"` : '');
  const head = `<tr>${columns.map((c) => `<th${attrClass(classes(c))}${c.title ? ` title="${escapeHtml(c.title)}"` : ''}>${c.head}</th>`).join('')}</tr>`;
  const body = rows.map((r) => {
    const cls = [r.chosen ? 'chosen' : '', r.good === false ? 'fail' : ''].filter(Boolean).join(' ');
    const cells = columns.map((c) => {
      const title = c.cellTitle ? c.cellTitle(r) : '';
      return `<td${attrClass(classes(c, c.cellCls ? c.cellCls(r) : ''))}${title ? ` title="${escapeHtml(title)}"` : ''}>${c.cell(r)}</td>`;
    }).join('');
    return `<tr ${attr}="${escapeHtml(String(r.key))}"${cls ? ` class="${cls}"` : ''} tabindex="0" aria-selected="${!!r.chosen}">${cells}</tr>`;
  }).join('');
  return { head, body };
}

// gemeinsame Spalten: Name, ✓, η, Profilreihe, Stahlsorte bzw. Holzklasse, Gewicht
const nameColumn = (head = 'Profil') => ({ head, name: true, cell: (r) => escapeHtml(r.label) });
const checkColumn = { head: '', title: '✓: alle Nachweise erfüllt', cls: 'c', cell: (r) => (r.good === null ? '' : r.good ? '✓' : '✕'), cellCls: (r) => (r.good === null ? '' : r.good ? 'yes' : 'no') };
const etaColumn = (show) => ({ head: 'η', title: 'massgebende Ausnutzung', cls: 'num', cell: (r) => pct(r.eta, show), cellTitle: (r) => r.etaTitle || '' });
// (am Handy weg: der Name sagt meist schon, welche Reihe es ist)
const extraColumns = ({ family = false, grade = false, familyHead = WORDS.family, gradeHead = WORDS.grade }) => [
  family ? { head: familyHead, opt: true, cell: (r) => escapeHtml(r.family || '') } : null,
  grade ? { head: gradeHead, opt: true, cell: (r) => (r.gradeTitle ? `<span title="${escapeHtml(r.gradeTitle)}">${escapeHtml(r.grade || '')}</span>` : escapeHtml(r.grade || '')) } : null,
].filter(Boolean);
const weightColumn = (perArea = false) => ({ head: perArea ? 'kg/m²' : 'kg/m', title: perArea ? 'je Meter Wand' : '', cls: 'num', opt: true, cell: (r) => fixed(r.g, 1) });

// Träger: Profil · ✓ · η · (Profilreihe) · (Güte) · kg/m · W · M_Rd · η_M · η_V · (w)
// rows: { key, label, chosen, good, eta, etaTitle, family, grade, g, W, mRd, etaM, etaV (null: –), sls }
// opts: { axis, wall (je Meter Wand), deflection (Spalte w), family, grade, gradeHead, hasDemand, wTitle }
export function beamListParts(rows, opts = {}) {
  const unit = opts.wall ? '/m' : '';
  const show = opts.hasDemand !== false;
  const columns = [
    nameColumn(opts.nameHead),
    checkColumn,
    etaColumn(show),
    ...extraColumns(opts),
    weightColumn(opts.wall),
    { head: `W${opts.axis ? `<sub>${opts.axis}</sub>` : ''} [cm³${unit}]`, title: opts.wTitle || '', cls: 'num', cell: (r) => fixed(r.W, 1) },
    { head: `M<sub>Rd</sub> [kNm${unit}]`, cls: 'num', cell: (r) => fixed(r.mRd, 1) },
    { head: 'η<sub>M</sub>', cls: 'num', opt: true, cell: (r) => pct(r.etaM, show) },
    { head: 'η<sub>V</sub>', title: 'Querkraft (Holz: Schub)', cls: 'num', opt: true, cell: (r) => (r.etaV === null || r.etaV === undefined ? '–' : pct(r.etaV, show)) },
    opts.deflection ? { head: 'w [mm]', title: 'massgebende Durchbiegung, K = am Kragarm', cls: 'num', cell: (r) => deflectionCell(r.sls) } : null,
  ].filter(Boolean);
  return listTable(columns, rows, opts.attr);
}

// Stütze: Profil · ✓ · η · (Profilreihe) · (Güte) · kg/m · A · N_K,Rd,y · N_K,Rd,z (massgebende fett)
// rows: { key, label, chosen, good, eta, family, grade, g, A, nY, nZ, gov ('y' | 'z' | null bei gleichen), digits, eff }
export function columnListParts(rows, opts = {}) {
  const nCell = (axis) => (r) => {
    const value = `${fixed(axis === 'y' ? r.nY : r.nZ, r.digits || 0)}${r.eff ? '<sup>A<sub>eff</sub></sup>' : ''}`;
    return r.gov === axis ? `<b>${value}</b>` : value;
  };
  const columns = [
    nameColumn(opts.nameHead),
    checkColumn,
    etaColumn(true),
    ...extraColumns(opts),
    weightColumn(false),
    { head: 'A [cm²]', cls: 'num', opt: true, cell: (r) => fixed(r.A, 1) },
    { head: 'N<sub>K,Rd,y</sub> [kN]', title: 'Knickwiderstand um y (fett: massgebend)', cls: 'num', cell: nCell('y'), cellTitle: (r) => (r.eff ? 'Querschnittsklasse 4: mit der wirksamen Fläche A_eff (EN 1993-1-5)' : '') },
    { head: 'N<sub>K,Rd,z</sub> [kN]', title: 'Knickwiderstand um z (fett: massgebend)', cls: 'num', cell: nCell('z') },
  ];
  return listTable(columns, rows, opts.attr);
}

// Zugstab: Profil · ✓ · η · (Profilreihe) · (Güte) · kg/m · A · N_t,Rd
// rows: { key, label, chosen, good, eta, family, grade, g, A, nRd, digits }
export function tensionListParts(rows, opts = {}) {
  const columns = [
    nameColumn(opts.nameHead),
    checkColumn,
    etaColumn(true),
    ...extraColumns(opts),
    weightColumn(false),
    { head: 'A [cm²]', cls: 'num', cell: (r) => fixed(r.A, 2) },
    { head: 'N<sub>t,Rd</sub> [kN]', cls: 'num', cell: (r) => fixed(r.nRd, r.digits || 0) },
  ];
  return listTable(columns, rows, opts.attr);
}
