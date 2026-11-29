// Bemessungskarte: Träger (Biegung, Querkraft, Durchbiegung), Stütze (Knicken) und Hänger (Zug), in Stahl und Holz.
// Die Profiltabelle wird erst beim ersten Gebrauch nachgeladen (data/profiles.js, Querschnittswerte selbst gerechnet).
// Knickwiderstände rechnet die App selbst (bemessung.js mit shared/steel-buckling.js); Seitenangaben der SZS C4/C5
// und der HBT stehen nur zum Nachschlagen an den gerechneten Zeilen.
// Der Lösungsweg hat dieselbe Form wie in BeamSmith Web (shared/steps.js): Schritte 1 … n, am Schluss der Schritt
// „Nachweis“ mit  N_d / N_K,Rd = 850 / 877 = 0.97 < 1.0 ✓; Prozent und Balken nur im Ergebniskopf.
import {
  STEEL_GRADES, STEEL_FAMILIES, EULER_CASES, GAMMA_M1, TIMBER, TIMBER_EXPOSURE,
  steelColumn, familyProfiles, timberColumn, steelBeam, timberBeam, deflection,
  timberBearing, maxSpan, steelTension, timberTension,
} from './bemessung.js';
import {
  tex, step as baseStep, eq, res, note, given, eqSrc, givenSrc, resSrc, src, why, unit, underlined, checkMark,
  proofLine, proofStep, designHead, percentText, lookupRef,
} from '../shared/steps.js';
import { c4Page, c5Page, hbtPage } from '../shared/sources.js';
// Trägernachweis (Rechnung und Lösungsweg) gemeinsam mit BeamSmith Web
import { DEFLECTION_LIMITS, serviceabilityChecks, governingDeflection, timberHeights, timberBearings } from '../shared/beam-check.js';
import {
  hbtStrength, withSketch, failText, governingText as governing, deflectionText, deflectionCell,
  actionsStep as sharedActionsStep, steelBeamSteps, timberBeamSteps,
} from '../shared/beam-steps.js';
// Stützennachweis (Rechnung und Lösungsweg) gemeinsam mit BeamSmith Web
import { columnLengths as sharedLengths } from '../shared/column-check.js';
import { manualLoadStep, lengthStep, steelColumnSteps, timberColumnSteps, axialProofItems } from '../shared/column-steps.js';
import { renderDeflection } from '../shared/diagrams.js';
import { steelSectionSvg, timberSectionSvg } from '../shared/section-svg.js';
import { termsBox } from '../shared/design-terms.js';
// Erklärmodus: „Warum?“-Boxen gemeinsam mit BeamSmith Web
import { beamWhy, columnWhy } from '../shared/explain.js';
import { enhanceSteps } from '../shared/step-list.js';
import { flash } from '../shared/flash.js';
import { fixed, escapeHtml, parseNumber, plain } from '../shared/format.js';
import { timberCharacteristic, GAMMA_M_TIMBER } from '../shared/timber-values.js';

const $ = (id) => document.getElementById(id);

let data = null; // { profiles }
let loading = null;
let ctx = null; // { getDesign, getLast, getDecimals, getExplain, onChange }
let columnSignature = ''; // welche Lager im System Stützen sind (Formular passt sich an)
let explainOn = false; // Erklärmodus des Lösungswegs: „Warum?“-Boxen auch in der Bemessung
let beamLine = null; // Biegelinie des gewählten Trägers für die Grafik unter der M-Fläche

function ensureData() {
  if (data) return true;
  if (!loading) {
    loading = import('../data/profiles.js')
      .then((profiles) => {
        data = { profiles: profiles.PROFILES };
        renderDesignForm();
        updateDesign();
      })
      .catch(() => {
        loading = null;
        setResult('<div class="sol-error">Die Profiltabellen konnten nicht geladen werden.</div>');
      });
  }
  return false;
}

// ---------- Zustand ----------

export function defaultDesign() {
  return {
    tab: 'beam',
    beam: {
      material: 'steel', source: 'system', M: null, V: null, gamma: 1,
      family: 'IPE', grade: 'S235', plastic: true, profile: '',
      timber: 'GL24h', exposure: 'dry', b: 160, h: null, step: 'auto', lA: null,
      limit: 400, sls: false, qSpan: null,
    },
    column: {
      material: 'steel', source: 'system', support: 'auto', N: null, gamma: 1, gk: null, qk: null, area: null,
      L: 3, euler: 2, beta: null, zOwn: false, Lz: null, eulerZ: 2, betaZ: null,
      family: 'HEB', grade: 'S235', profile: '',
      timber: 'GL24h', exposure: 'dry', shape: 'rect', b: null, h: null, d: null, step: 'auto', kcTable: true,
    },
  };
}

const num = (value, min, max, fallback) => (typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : fallback);
const pick = (value, list, fallback) => (list.includes(value) ? value : fallback);
const text = (value, max = 40) => (typeof value === 'string' ? value.slice(0, max) : '');

export function sanitizeDesign(raw) {
  const d = defaultDesign();
  if (!raw || typeof raw !== 'object') return d;
  const grades = Object.keys(STEEL_GRADES);
  const families = STEEL_FAMILIES.map((f) => f.id);
  const timbers = Object.keys(TIMBER);
  const exposures = TIMBER_EXPOSURE.map((e) => e.id);
  const eulers = EULER_CASES.map((e) => e.id);
  const steps = ['auto', 10, 20, 40];
  d.tab = pick(raw.tab, ['beam', 'column'], 'beam');
  const b = raw.beam && typeof raw.beam === 'object' ? raw.beam : {};
  Object.assign(d.beam, {
    material: pick(b.material, ['steel', 'timber'], 'steel'),
    source: pick(b.source, ['system', 'manual'], 'system'),
    M: num(b.M, -1e6, 1e6, null),
    V: num(b.V, -1e6, 1e6, null),
    gamma: num(b.gamma, 0.1, 10, 1),
    family: pick(b.family, families, 'IPE'),
    grade: pick(b.grade, grades, 'S235'),
    plastic: b.plastic !== false,
    profile: text(b.profile),
    timber: pick(b.timber, timbers, 'GL24h'),
    exposure: pick(b.exposure, exposures, 'dry'),
    b: num(b.b, 20, 2000, 160),
    h: num(b.h, 20, 4000, null),
    step: pick(b.step, steps, 'auto'),
    // früherer Standard 120 mm: jetzt wird die nötige Auflagerlänge gerechnet
    lA: b.lA === 120 ? null : num(b.lA, 10, 2000, null),
    limit: pick(b.limit, [0, 200, 250, 300, 400, 500], 400),
    sls: b.sls === true,
    qSpan: num(b.qSpan, 0.001, 1e5, null),
  });
  const c = raw.column && typeof raw.column === 'object' ? raw.column : {};
  Object.assign(d.column, {
    material: pick(c.material, ['steel', 'timber'], 'steel'),
    // „N von Hand“ ohne eingetragenes N (früherer Standard) wird zu „aus dem System“
    source: c.source === 'direct' && typeof c.N !== 'number' ? 'system' : pick(c.source, ['system', 'direct', 'area'], 'system'),
    support: pick(c.support, ['auto', 'A', 'B'], 'auto'),
    N: num(c.N, 0, 1e6, null),
    gamma: num(c.gamma, 0.1, 10, 1),
    gk: num(c.gk, 0, 1e4, null),
    qk: num(c.qk, 0, 1e4, null),
    area: num(c.area, 0, 1e6, null),
    L: num(c.L, 0.01, 200, 3),
    euler: pick(c.euler, eulers, 2),
    beta: num(c.beta, 0.1, 10, null),
    zOwn: c.zOwn === true,
    Lz: num(c.Lz, 0.01, 200, null),
    eulerZ: pick(c.eulerZ, eulers, 2),
    betaZ: num(c.betaZ, 0.1, 10, null),
    family: pick(c.family, families, 'HEB'),
    grade: pick(c.grade, grades, 'S235'),
    profile: text(c.profile),
    timber: pick(c.timber, timbers, 'GL24h'),
    exposure: pick(c.exposure, exposures, 'dry'),
    shape: pick(c.shape, ['rect', 'round'], 'rect'),
    b: num(c.b, 20, 2000, null),
    h: num(c.h, 20, 4000, null),
    d: num(c.d, 20, 2000, null),
    step: pick(c.step, steps, 'auto'),
    kcTable: c.kcTable !== false,
  });
  return d;
}

// ---------- Zahlen ----------

const f = (value, digits) => fixed(value, digits);
const kn = (value) => f(value, Math.abs(value) >= 100 ? 1 : 2);
// Ausnutzung in Prozent (Profilliste, Ergebniskopf): wie in BeamSmith Web aus shared/steps.js
const pctText = percentText;
// Ergebnis doppelt unterstrichen mit Einheit (TeX)
const uu = (value, u) => underlined(`${value}${unit(u)}`);
// Holzfestigkeiten mit Seitenangabe (hbtStrength, HBT_PLAIN) und Nachweiszeile (proofItem): shared/beam-steps.js

// ---------- Formular ----------

function inputField(path, labelText, value, opts = {}) {
  return `<label class="d-field${opts.wide ? ' wide' : ''}"><span>${labelText}</span><span class="d-in"><input type="text" inputmode="decimal" autocomplete="off" data-d="${path}" value="${escapeHtml(plain(value))}"${opts.placeholder ? ` placeholder="${escapeHtml(opts.placeholder)}"` : ''}>${opts.unit ? `<em>${opts.unit}</em>` : ''}</span></label>`;
}

function selectField(path, labelText, options, value) {
  const list = options.map(([v, t]) => `<option value="${escapeHtml(String(v))}"${String(v) === String(value) ? ' selected' : ''}>${escapeHtml(t)}</option>`).join('');
  return `<label class="d-field"><span>${labelText}</span><select data-d="${path}">${list}</select></label>`;
}

function checkField(path, labelText, checked, title = '') {
  return `<label class="d-check"${title ? ` title="${escapeHtml(title)}"` : ''}><input type="checkbox" data-d="${path}"${checked ? ' checked' : ''}><span>${labelText}</span></label>`;
}

function segmented(path, options, value) {
  return `<div class="d-seg" role="radiogroup">${options.map(([v, t]) => `<button type="button" role="radio" aria-checked="${v === value}" data-set="${path}" data-value="${v}" class="${v === value ? 'on' : ''}">${t}</button>`).join('')}</div>`;
}

const gradeOptions = () => Object.keys(STEEL_GRADES).map((g) => [g, `${g} (fy = ${STEEL_GRADES[g]} N/mm²)`]);
const timberOptions = () => Object.entries(TIMBER).map(([id, t]) => [id, t.text]);
const exposureOptions = () => TIMBER_EXPOSURE.map((e) => [e.id, e.text]);

function profileOptions(family) {
  const list = data ? familyProfiles(data.profiles, family) : [];
  return [['', 'automatisch: leichtestes, das reicht'], ...list.map((p) => [p.n, `${p.n} (${f(p.g, 1)} kg/m)`])];
}

// Eulerfälle als kleine Bilder: Lagerung, Knickfigur (gestrichelt), beta
function eulerIcon(id) {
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
  const topLoad = id === 1 ? '' : '';
  return `<svg viewBox="0 0 60 88" width="54" height="80" aria-hidden="true"><line x1="${x}" y1="${top}" x2="${x}" y2="${bottom}" stroke-width="2.4" class="col"/>`
    + `<path d="${shapes[id]}" fill="none" stroke-width="1.6" stroke-dasharray="4 3" class="buckle"/>${supports}${topLoad}</svg>`;
}

function eulerPicker(path, value) {
  return `<div class="d-euler" role="radiogroup" aria-label="Eulerfall">${EULER_CASES.map((c) => `<button type="button" role="radio" aria-checked="${c.id === value}" class="${c.id === value ? 'on' : ''}" data-set="${path}" data-value="${c.id}" title="${escapeHtml(c.text)}">${eulerIcon(c.id)}<span>Fall ${c.id}<br><b>β = ${c.beta}</b></span></button>`).join('')}</div>`;
}

const stepOptions = [['auto', 'automatisch (Träger aus BSH 40 mm, sonst 20 mm)'], [10, '10 mm'], [20, '20 mm'], [40, '40 mm']];

// Rundungsschritt: Trägerhöhe aus Brettschichtholz in Lamellen zu 40 mm, sonst 20 mm
function timberStep(choice, material, beam = true) {
  if (choice !== 'auto') return choice;
  return beam && material.glulam ? 40 : 20;
}

function beamForm(d) {
  const b = d.beam;
  const rows = [];
  rows.push(`<div class="d-row"><span class="d-label">Werkstoff</span>${segmented('beam.material', [['steel', 'Stahl'], ['timber', 'Holz']], b.material)}</div>`);
  rows.push(`<div class="d-row">${selectField('beam.source', 'Schnittgrössen', [['system', 'aus dem System oben (grösstes M und V)'], ['manual', 'von Hand eingeben']], b.source)}`
    + (b.source === 'manual'
      ? inputField('beam.M', 'M<sub>d</sub>', b.M, { unit: 'kNm' }) + inputField('beam.V', 'V<sub>d</sub>', b.V, { unit: 'kN' })
      : `${inputField('beam.gamma', 'Lastbeiwert γ<sub>F</sub>', b.gamma, { placeholder: '1.0' })}<span class="d-hint">1.0 = Lasten oben sind Bemessungswerte (q<sub>d</sub>, F<sub>d</sub>)</span>`)
    + '</div>');
  if (b.material === 'steel') {
    rows.push(`<div class="d-row">${selectField('beam.family', 'Profilreihe', STEEL_FAMILIES.map((x) => [x.id, x.text]), b.family)}${selectField('beam.grade', 'Stahlsorte', gradeOptions(), b.grade)}${selectField('beam.plastic', 'Widerstand', [['true', 'plastisch (Wpl)'], ['false', 'elastisch (Wel)']], String(b.plastic))}</div>`);
    rows.push(`<div class="d-row">${selectField('beam.profile', 'Profil', profileOptions(b.family), b.profile)}${limitSelect(b)}${checkField('beam.sls', 'Profil auch nach Durchbiegung wählen', b.sls)}</div>`);
  } else {
    rows.push(`<div class="d-row">${selectField('beam.timber', 'Holzklasse', timberOptions(), b.timber)}${selectField('beam.exposure', 'Feuchte', exposureOptions(), b.exposure)}</div>`);
    rows.push(`<div class="d-row">${inputField('beam.b', 'Breite b', b.b, { unit: 'mm' })}${inputField('beam.h', 'Höhe h', b.h, { unit: 'mm', placeholder: 'automatisch' })}${selectField('beam.step', 'Höhe aufrunden', stepOptions, b.step)}${inputField('beam.lA', 'Auflagerlänge l<sub>A</sub>', b.lA, { unit: 'mm', placeholder: 'berechnen' })}</div>`);
    rows.push(`<div class="d-row">${limitSelect(b)}${checkField('beam.sls', 'Höhe auch nach Durchbiegung wählen', b.sls)}</div>`);
  }
  rows.push(`<div class="d-row">${inputField('beam.qSpan', 'Grösste Spannweite für q<sub>d</sub> =', b.qSpan, { unit: 'kN/m', placeholder: 'optional' })}<span class="d-hint">Einfeldträger mit Gleichlast: l aus V<sub>Rd</sub> und M<sub>Rd</sub> des gewählten Querschnitts</span></div>`);
  return rows.join('');
}

function limitSelect(b) {
  return selectField('beam.limit', 'Durchbiegung', DEFLECTION_LIMITS, b.limit);
}

function columnForm(d) {
  const c = d.column;
  const rows = [];
  rows.push(`<div class="d-row"><span class="d-label">Werkstoff</span>${segmented('column.material', [['steel', 'Stahl'], ['timber', 'Holz']], c.material)}</div>`);
  const columns = systemColumns(ctx.getLast());
  const fromSystem = c.source === 'system';
  const systemL = fromSystem && columns.length ? pickColumn(c, columns).L : c.L;
  // Zugstab aus der Skizze (Hänger): keine Knicklänge, kein k_c
  const tension = fromSystem && columns.length > 0 && pickColumn(c, columns).compression < -1e-9;
  const sources = [['system', 'aus der Skizze (Stütze oder Hänger)'], ['direct', 'N und L von Hand'], ['area', 'N aus Flächenlasten, L von Hand']];
  let sourceFields = '';
  if (fromSystem) {
    sourceFields = (columns.length > 1 ? selectField('column.support', 'an Lager', [['auto', 'automatisch (Stütze vor Hänger)'], ['A', 'Lager A'], ['B', 'Lager B']], c.support) : '')
      + inputField('column.gamma', 'Lastbeiwert γ<sub>F</sub>', c.gamma, { placeholder: '1.0' })
      + '<span id="designColumnInfo" class="d-take"></span>';
  } else if (c.source === 'area') {
    sourceFields = inputField('column.gk', 'g<sub>k</sub>', c.gk, { unit: 'kN/m²' }) + inputField('column.qk', 'q<sub>k</sub>', c.qk, { unit: 'kN/m²' }) + inputField('column.area', 'Einzugsfläche', c.area, { unit: 'm²' });
  } else {
    sourceFields = `${inputField('column.N', 'N', c.N, { unit: 'kN', placeholder: 'Druck' })}${inputField('column.gamma', 'Lastbeiwert γ<sub>F</sub>', c.gamma, { placeholder: '1.0' })}<span id="designReactions" class="d-take"></span>`;
  }
  rows.push(`<div class="d-row">${selectField('column.source', 'Normalkraft und Länge', sources, c.source)}${sourceFields}</div>`);
  if (!tension) {
    rows.push(`<div class="d-row">${fromSystem ? '' : inputField('column.L', 'Stützenlänge L', c.L, { unit: 'm' })}${eulerPicker('column.euler', c.euler)}${inputField('column.beta', 'eigenes β', c.beta, { placeholder: 'optional' })}</div>`);
    rows.push(`<div class="d-row">${checkField('column.zOwn', 'um die schwache Achse z anders gehalten', c.zOwn, 'z. B. Riegel oder Wand in halber Höhe: eigene Länge und Lagerung für das Knicken um z')}`
      + (c.zOwn
        ? inputField('column.Lz', 'Länge L<sub>z</sub>', c.Lz, { unit: 'm', placeholder: plain(systemL) })
          + selectField('column.eulerZ', 'Eulerfall um z', EULER_CASES.map((e) => [e.id, `Fall ${e.id} (β = ${e.beta})`]), c.eulerZ)
          + inputField('column.betaZ', 'eigenes β<sub>z</sub>', c.betaZ, { placeholder: 'optional' })
        : '')
      + '</div>');
  }
  if (c.material === 'steel') {
    rows.push(`<div class="d-row">${selectField('column.family', 'Profilreihe', STEEL_FAMILIES.map((x) => [x.id, x.text]), c.family)}${selectField('column.grade', 'Stahlsorte', gradeOptions(), c.grade)}${selectField('column.profile', 'Profil', profileOptions(c.family), c.profile)}</div>`);
  } else {
    rows.push(`<div class="d-row">${selectField('column.timber', 'Holzklasse', timberOptions(), c.timber)}${selectField('column.exposure', 'Feuchte', exposureOptions(), c.exposure)}${tension ? '' : checkField('column.kcTable', 'k<sub>c</sub> wie aus der HBT-Tabelle', c.kcTable, 'Wie an der Bauschule üblich: λrel auf zwei Stellen runden; liegt der Wert zwischen zwei Zeilen (Schritt 0.02), die nächsthöhere nehmen, dann kc ablesen')}</div>`);
    const dims = c.shape === 'round'
      ? inputField('column.d', 'Durchmesser d', c.d, { unit: 'mm', placeholder: 'automatisch' })
      : inputField('column.b', 'Breite b', c.b, { unit: 'mm', placeholder: 'automatisch' }) + inputField('column.h', 'Höhe h', c.h, { unit: 'mm', placeholder: 'automatisch' });
    rows.push(`<div class="d-row"><span class="d-label">Querschnitt</span>${segmented('column.shape', [['rect', 'Rechteck'], ['round', 'Rundholz']], c.shape)}${dims}${selectField('column.step', 'aufrunden', stepOptions, c.step)}<span class="d-hint">leer = kleinster passender Querschnitt${c.shape === 'round' ? '' : c.zOwn ? ' (beide leer: Rechteck mit der kleinsten Fläche)' : ' (beide leer: quadratisch)'}</span></div>`);
  }
  return rows.join('');
}

export function renderDesignForm() {
  if (!ctx) return;
  const d = ctx.getDesign();
  document.querySelectorAll('#designTabs [data-tab]').forEach((button) => {
    const on = button.dataset.tab === d.tab;
    button.classList.toggle('on', on);
    button.setAttribute('aria-selected', String(on));
  });
  const form = $('designForm');
  columnSignature = systemColumns(ctx.getLast()).map((x) => `${x.name}${x.below ? 'u' : 'o'}`).join(',');
  const focused = document.activeElement && form.contains(document.activeElement) ? document.activeElement.getAttribute('data-d') || document.activeElement.getAttribute('data-set') : null;
  form.innerHTML = d.tab === 'beam' ? beamForm(d) : columnForm(d);
  if (focused) {
    const again = form.querySelector(`[data-d="${focused}"], [data-set="${focused}"].on`);
    if (again) again.focus();
  }
}

// ---------- Erklärmodus: „Warum?“-Boxen im Lösungsweg der Bemessung ----------
// Nach dem Unterricht (Baustatik, SIA 263/265, SZS C4/C5, HBT 2021) und BeamSmith. Der Schritt-Titel wählt
// die Erklärung; exp enthält die Werte der aktuellen Aufgabe.

let exp = null;
let termsSeen = new Set(); // im Erklärmodus schon erklärte Formelzeichen (pro Lösungsweg)

function step(number, title, hint, body) {
  return baseStep(number, title, hint, body + (explainOn ? termsBox(body, termsSeen) : '') + explanation(title));
}

// Letzter Schritt „Nachweis“: je Bedingung eine Zeile  M_d / M_Rd = … < 1.0 (shared/steps.js); extra: Hinweis darunter
function proof(number, items, extra = '') {
  const lines = items.filter(Boolean);
  return proofStep(number, lines, extra + (explainOn ? termsBox(lines.map(proofLine).join(''), termsSeen) : '') + explanation('Nachweis'));
}

// „Warum?“-Boxen: Träger und Stütze gemeinsam mit BeamSmith Web (shared/explain.js). Hier nur, was StatiCulator
// anders anbietet: Stütze oder Hänger aus der Skizze, Last aus Flächenlasten, Zugstab, Profilreihe.
function beamContext(x) {
  const timber = x.kind === 'timberBeam';
  return {
    kind: x.kind,
    actions: x.actions,
    plastic: x.plastic,
    wBar: x.wBar,
    axis: 'y',
    sls: x.sls,
    deflection: x.deflection,
    b: x.b,
    pick: timber
      ? ['Ohne eingegebene Höhe sucht die App die kleinste passende Höhe in diesen Schritten.']
      : ['Die Tabelle „Profilreihe“ oben im Bereich Bemessung zeigt alle Profile der Reihe; ein Klick auf eine Zeile wählt ein anderes.'],
    list: [timber
      ? 'Die Liste „Höhen bei b = …“ oben zeigt dieselben Nachweise je Höhe; ein Klick auf eine Zeile wählt eine andere.'
      : 'Die Profilreihe oben zeigt dieselbe Ausnutzung η je Profil; automatisch gewählt wird das leichteste, das reicht.'],
  };
}

function columnContext(x) {
  const timber = x.kind === 'timberColumn';
  const r = timber ? x.r : x.chosen;
  return {
    timber,
    r: r || null,
    name: !timber && r ? r.profile.n : '',
    family: !timber && r ? r.profile.f : '',
    k: x.k,
    material: timber ? TIMBER[x.c.timber] : null,
    table: x.c.kcTable,
    gamma: x.input.gamma,
    list: [timber
      ? 'Ohne eingegebene Masse sucht die App den kleinsten passenden Querschnitt (mit einer Horizontalkraft aus dem System muss auch die Biegung allein reichen); die Liste oben zeigt die Querschnitte daneben.'
      : 'Automatisch nimmt die App das leichteste Profil der Reihe, das den Nachweis erfüllt (mit einer Horizontalkraft aus dem System muss auch die Biegung allein reichen). In der Profilreihe oben wählt ein Klick auf eine Zeile ein anderes.'],
  };
}

function explanation(title) {
  if (!explainOn || !exp) return '';
  const t = String(title).replace(/<[^>]+>/g, '');
  const x = exp;
  if (t.startsWith('Stütze auf Lager') && x.input && x.input.column) {
    const col = x.input.column;
    return why('Warum ist die Auflagerkraft die Normalkraft?', [
      `Die Stütze steht auf Lager ${escapeHtml(col.name)}. Was der Träger dort abgibt (${col.name}<sub>z</sub> = ${kn(col.Rz)} kN), läuft durch die Stütze in den Boden. Ohne Last entlang der Stütze ist die Normalkraft über die ganze Höhe gleich.`,
      `Die Länge ist der Höhenunterschied zwischen Trägerachse und Stützenfuss: ${f(col.L, 2)} m. Zieht man das Lager in der Skizze tiefer, wird die Stütze länger und knickt leichter.`,
      'Das Eigengewicht der Stütze ist (wie an der Bauschule üblich) nicht eingerechnet.',
    ]);
  }
  if ((t.startsWith('Hänger an Lager') || t.startsWith('Zugstab an Lager')) && x.input && x.input.column) {
    const col = x.input.column;
    return why('Warum Zug – und warum kein Knicken?', [
      col.below
        ? `Lager ${escapeHtml(col.name)} liegt unter der Achse, aber die Auflagerkraft zeigt nach unten (${col.name}<sub>z</sub> = ${kn(col.Rz)} kN): Der Stab muss den Träger festhalten, damit er nicht abhebt. Er wird gezogen.`
        : `Lager ${escapeHtml(col.name)} liegt über der Achse, und die Auflagerkraft zeigt nach oben (${col.name}<sub>z</sub> = ${kn(col.Rz)} kN): Der Träger hängt an diesem Stab wie an einem Seil. Der Stab wird gezogen.`,
      'Knicken ist ein Ausweichen unter Druck. Ein gezogener Stab wird dagegen gerade gezogen – er kann nicht ausknicken. Darum gibt es keine Knicklänge, und die Länge spielt für die Tragfähigkeit keine Rolle.',
      'Nachgewiesen wird nur, dass der Querschnitt die Zugkraft aushält: N<sub>d</sub> ≤ N<sub>t,Rd</sub>. Das Eigengewicht des Stabs ist (wie an der Bauschule üblich) nicht eingerechnet.',
    ]);
  }
  if (x.kind === 'steelTension') {
    if (t === 'Erforderliche Querschnittsfläche') {
      return why('Wie bemisst man einen Zugstab?', [
        'Unter Zug darf der ganze Querschnitt fliessen: N<sub>t,Rd</sub> = A · f<sub>y</sub> / γ<sub>M1</sub>. Umgestellt nach A: A<sub>erf</sub> = N<sub>d</sub> · γ<sub>M1</sub> / f<sub>y</sub>.',
        'Dann in der Profiltabelle das leichteste Profil suchen, dessen Fläche A mindestens A<sub>erf</sub> ist. Für Hänger nimmt man oft Rundstahl, Flachstahl oder Hohlprofile; die App wählt aus der eingestellten Profilreihe.',
        '<i>Einheiten:</i> N<sub>d</sub> in kN, f<sub>y</sub> in kN/cm² (235 N/mm² = 23.5 kN/cm²), dann kommt A in cm² heraus.',
      ]);
    }
    if (t.startsWith('Gewählt')) {
      return why('Was ist mit dem Anschluss?', [
        'Die Rechnung gilt für den vollen Querschnitt. Am Anschluss fehlt oft Material: Löcher für Schrauben verkleinern die Fläche auf A<sub>net</sub>.',
        'Dort prüft man den Bruch: N<sub>u,Rd</sub> = 0.9 · A<sub>net</sub> · f<sub>u</sub> / γ<sub>M2</sub> mit der Zugfestigkeit f<sub>u</sub> (S235: 360 N/mm²) und γ<sub>M2</sub> = 1.25. Massgebend ist der kleinere Wert.',
      ]);
    }
    return '';
  }
  if (x.kind === 'timberTension') {
    if (t === 'Zugfestigkeit') {
      return why('Warum ist Zug beim Holz heikel?', [
        'Längs zur Faser trägt Holz Zug gut, aber es bricht spröde – ohne Vorwarnung. Äste und schräg laufende Fasern schwächen es, darum ist f<sub>t,0,d</sub> beim Vollholz kleiner als die Druckfestigkeit.',
        'Bei Feuchte wird mit η<sub>w</sub> abgemindert, wie bei den übrigen Festigkeiten.',
      ]);
    }
    if (t === 'Zugwiderstand') {
      return why('Was heisst Nettoquerschnitt?', [
        'Am Anschluss bohrt man Löcher für Bolzen und Stabdübel oder schneidet Schlitze für Bleche. Dort bleibt weniger Holz übrig: der Nettoquerschnitt.',
        'Weil Holz auf Zug spröde ist, entscheidet sich ein hölzerner Zugstab fast immer am Anschluss. Die Bemessung hier mit dem vollen Querschnitt ist die erste Kontrolle; der Anschluss braucht einen eigenen Nachweis.',
      ]);
    }
    return '';
  }
  if (t === 'Bemessungslast' && x.c && x.c.source === 'area') {
    return why('Woher kommt N<sub>d</sub>?', [
      'Jede Stütze trägt die Lasten ihrer Einzugsfläche: in jeder Richtung bis zur halben Distanz zur nächsten Stütze oder Wand.',
      'Ständige Lasten mit γ<sub>G</sub> = 1.35, Nutzlasten mit γ<sub>Q</sub> = 1.5 (SIA 260).',
    ]);
  }
  if (x.kind === 'steelColumn' || x.kind === 'timberColumn') return columnWhy(title, columnContext(x));
  if (x.kind === 'steelBeam' || x.kind === 'timberBeam') return beamWhy(title, beamContext(x));
  return '';
}


// ---------- Ergebnisse ----------

function setResult(html) {
  const element = $('designResult');
  // Ohne Ergebnis (nur ein Hinweis) wird die ganze Karte beim Drucken weggelassen
  $('designCard').classList.toggle('is-empty', /^<p class="d-empty"/.test(html));
  if (element.__html === html) return;
  element.__html = html;
  element.innerHTML = html;
  centerChosenRow(element);
}

// Kopf des Ergebnisses (shared/steps.js, gleich wie in BeamSmith Web). opts.govern: massgebender Nachweis (neben
// der Ausnutzung), opts.warn: erfüllt, aber nur teilweise geprüft (gelb statt grün).
function head(title, eta, good, detail, opts = {}) {
  return designHead({ title, eta, state: !good ? 'bad' : opts.warn ? 'warn' : 'good', warn: opts.warn, govern: opts.govern, detail });
}

// Horizontalkraft am Stabende (aus dem System): am Träger wirkt das Moment γ_F · Rx · L. Knicken bzw. Zug mit Biegung
// (Interaktion) rechnet die App nicht; sie zeigt das Moment und vergleicht es mit dem reinen Biegewiderstand.
// mRdTex: Rechnung des Biegewiderstands mit Zahlen (für den Schritt „Biegung aus R_x“)
function columnBending(input, mRd, how, mRdTex = '') {
  const col = input && input.column;
  if (!col || !(Math.abs(col.Rx) > 1e-6)) return null;
  // Bemessungswert: mit demselben Lastbeiwert wie die Normalkraft
  const gamma = input.gamma || 1;
  const M = gamma * Math.abs(col.Rx) * col.L;
  const enough = M <= mRd + 1e-9;
  const name = escapeHtml(col.name);
  const factor = Math.abs(gamma - 1) > 1e-9 ? 'γ<sub>F</sub> · ' : '';
  return {
    M,
    mRd,
    enough,
    mRdTex,
    text: `${name}<sub>x</sub> = ${kn(Math.abs(col.Rx))} kN wirkt quer zum Stab: am Träger M = ${factor}${name}<sub>x</sub> · L = ${kn(M)} kNm. ${input.tension ? 'Zug' : 'Knicken'} mit Biegung ist hier nicht nachgewiesen. `
      + `Zum Vergleich reine Biegung: M<sub>Rd</sub> = ${kn(mRd)} kNm (${how}) – ${enough ? 'reicht für die Biegung allein' : '<b>reicht schon für die Biegung allein nicht</b>'}.`,
  };
}

// Schritt „Biegung aus R_x“ (nur zum Vergleich, ohne Interaktion): Moment am Stabende und reiner Biegewiderstand
function bendingStep(number, input, bending) {
  const col = input.column;
  const gamma = input.gamma || 1;
  const factor = Math.abs(gamma - 1) > 1e-9;
  let body = res(`M_d = ${factor ? '\\gamma_F \\cdot ' : ''}${col.name}_x \\cdot L = ${factor ? `${f(gamma, 2)} \\cdot ` : ''}${kn(Math.abs(col.Rx))} \\cdot ${f(col.L, 2)} = ${uu(kn(bending.M), 'kNm')}`);
  body += res(`M_{Rd} = ${bending.mRdTex ? `${bending.mRdTex} = ` : ''}${uu(kn(bending.mRd), 'kNm')}`);
  body += note(`${escapeHtml(col.name)}<sub>x</sub> wirkt quer zum Stab und biegt ihn am Stabende. ${input.tension ? 'Zug' : 'Knicken'} mit Biegung (Interaktion) ist hier nicht nachgewiesen; verglichen wird nur mit der reinen Biegung.`);
  return step(number, `Biegung aus ${escapeHtml(col.name)}<sub>x</sub>`, 'nur zum Vergleich', body);
}

// Nachweiszeilen eines Stabs mit Normalkraft: ohne Horizontalkraft eine Zeile, sonst dazu die Biegung allein
// (shared/column-steps.js, gleich in BeamSmith Web)
const axialProof = axialProofItems;

// Massgebender Nachweis (governing), massgebende Durchbiegung, Querschnittsskizze neben den Formeln (withSketch):
// shared/beam-steps.js und shared/beam-check.js; Bildunterschrift „Knicken um …“: shared/column-steps.js

// Schnittgrössen für den Träger: aus dem System (mit Lastbeiwert) oder von Hand
function beamActions(b, last) {
  if (b.source === 'manual') {
    if (!Number.isFinite(b.M)) return { error: 'Bitte das Bemessungsmoment M<sub>d</sub> eingeben.' };
    if (Math.abs(b.M) < 1e-9 && !(Math.abs(b.V || 0) > 1e-9)) return { error: 'M<sub>d</sub> und V<sub>d</sub> sind 0 – es gibt nichts zu bemessen.' };
    return { Md: Math.abs(b.M), Vd: Math.abs(b.V || 0), manual: true };
  }
  const forces = last && last.forces;
  if (!last || !last.result || !last.result.ok) return { error: 'Das System oben ist noch nicht lösbar. Schnittgrössen von Hand eingeben oder das System vervollständigen.' };
  if (!forces || !forces.ok) {
    // Den echten Grund nennen: Lager oder Last ausserhalb des Trägers ist ein Eingabefehler, kein abgestufter Träger
    const reason = forces && forces.reason ? escapeHtml(forces.reason) : '';
    if (reason && /^Ausserhalb/.test(forces.reason)) return { error: `<b class="d-warn">${reason}</b> Danach rechnet die Bemessung mit den Schnittgrössen des Systems.` };
    return { error: `${reason ? `${reason} ` : ''}Für die Bemessung M<sub>d</sub> und V<sub>d</sub> von Hand eingeben (Schnittgrössen: „von Hand eingeben“).` };
  }
  const mPos = forces.mMax;
  const mNeg = forces.mMin;
  const mGov = Math.abs(mNeg.m) > Math.abs(mPos.m) ? mNeg : mPos;
  const vGov = Math.abs(forces.vMin.v) > Math.abs(forces.vMax.v) ? forces.vMin : forces.vMax;
  // ohne wirksame Last kein „Nachweis erfüllt“ mit 0 %
  if (Math.abs(mGov.m) < 1e-9 && Math.abs(vGov.v) < 1e-9) return { error: 'Das System oben hat keine wirksame Last (M und V sind überall 0) – es gibt nichts zu bemessen. Lasten eingeben oder M<sub>d</sub> und V<sub>d</sub> von Hand.' };
  const gamma = b.gamma || 1;
  const supportsX = last.result.reactions.map((r) => r.x);
  // Querdruck nur, wo das Lager nach oben drückt (abhebende Kräfte drücken nicht auf das Holz)
  const reactions = last.result.reactions.filter((r) => r.Rz > 1e-9).map((r) => ({ name: r.name, Rk: r.Rz, Rd: gamma * r.Rz }));
  return { Md: gamma * Math.abs(mGov.m), Vd: gamma * Math.abs(vGov.v), M: mGov.m, xM: mGov.x, V: vGov.v, xV: vGov.x, gamma, forces, supportsX, reactions };
}

// Biegelinie für die Grafik merken (auch wenn die Durchbiegung nicht nachgewiesen wird)
function setBeamLine(actions, EI, sls, name) {
  if (!actions.forces) { beamLine = null; return; }
  const line = deflection(actions.forces, actions.supportsX, EI);
  beamLine = line ? { line, EI, name, checks: sls ? sls.checks : [], gamma: actions.gamma } : null;
}

// Durchbiegung mit den Lasten des Systems (ohne Lastbeiwert), EI in kNm². Feld zwischen den Lagern: die grössere
// Durchbiegung nach unten oder nach oben (z. B. bei langen Kragarmen); Kragarme getrennt (shared/beam-check.js)
function serviceability(actions, EI, limit) {
  if (!actions.forces || !limit) return null;
  const line = deflection(actions.forces, actions.supportsX, EI);
  if (!line) return null;
  return serviceabilityChecks([{ what: 'Feld', length: line.span, max: line.max, maxUp: line.maxUp }], line.cantilevers, limit);
}

// Schritte des Trägers (Bemessungsschnittgrössen, Durchbiegung, Spannweite, Nachweis): shared/beam-steps.js
const actionsStep = (actions, decimals) => sharedActionsStep(actions, decimals, step);
const beamHooks = () => ({ step, proof });

// Lösungsweg Stahlträger: 1 Bemessungsschnittgrössen, 2 Erforderliches Widerstandsmoment, 3 Gewählt (Profilwerte,
// Auswahl, M_Rd), 4 Querkraft (V_Rd), 5 Durchbiegung, 6 Grösste Spannweite (falls gefragt), am Schluss Nachweis
function steelBeamResult(d, last, decimals) {
  const b = d.beam;
  exp = { kind: 'steelBeam', plastic: b.plastic, sls: b.sls };
  const actions = beamActions(b, last);
  if (actions.error) return `<p class="d-empty">${actions.error}</p>`;
  exp.actions = actions;
  const options = { grade: b.grade, Md: actions.Md, Vd: actions.Vd, plastic: b.plastic, family: b.family };
  const list = familyProfiles(data.profiles, b.family);
  const evaluate = (profile) => {
    const r = steelBeam({ ...options, profile });
    r.sls = serviceability(actions, 2.1 * profile.Iy, b.limit);
    r.all = r.ok && (!r.sls || r.sls.good);
    return r;
  };
  const results = list.map(evaluate);
  let chosen = b.profile ? results.find((r) => r.profile.n === b.profile) : null;
  const auto = !chosen;
  if (!chosen) chosen = results.find((r) => (b.sls ? r.all : r.ok)) || null;
  const fy = STEEL_GRADES[b.grade];
  const W = b.plastic ? 'W_{pl,y}' : 'W_{el,y}';
  const wErf = (actions.Md * GAMMA_M1 * 1000) / fy;
  let html = '';
  if (!chosen) {
    // Reicht ein Profil für Biegung und Schub, aber keines für die Durchbiegung, hilft eine höhere Stahlsorte nicht (gleiches E)
    const onlySls = b.sls && results.some((r) => r.ok);
    const detail = onlySls
      ? `Für Biegung und Schub gäbe es passende Profile, aber kein ${escapeHtml(b.family)} hält die Durchbiegung (l/${b.limit}) ein. Eine höhere Stahlsorte hilft nicht (gleicher E-Modul): andere Profilreihe wählen oder die Grenze prüfen.`
      : `Erforderlich ${tex(`${W} \\ge ${f(wErf, 1)}${unit('cm^3')}`)} – andere Profilreihe oder höhere Stahlsorte wählen.`;
    return { top: head(`Kein ${escapeHtml(b.family)} reicht`, 2, false, detail), steps: actionsStep(actions, decimals) };
  }
  const p = chosen.profile;
  // tatsächlich gerechneter Widerstand (Klasse 3 elastisch, auch wenn plastisch gewählt) für die Erklärungen
  exp.plastic = chosen.plastic;
  exp.wBar = !!chosen.wBar;
  const eta = Math.max(chosen.etaM, chosen.etaV || 0, chosen.sls ? chosen.sls.eta : 0, chosen.classEta || 0);
  setBeamLine(actions, 2.1 * p.Iy, chosen.sls, `${p.n} · ${b.grade}`);
  const fails = [];
  if (chosen.etaM > 1 + 1e-9) fails.push('Biegung');
  if (chosen.etaV > 1 + 1e-9) fails.push('Querkraft');
  if (chosen.class4) fails.push('Querschnittsklasse 4 (W<sub>eff</sub> nötig, hier nicht nachgewiesen)');
  if (chosen.sls && !chosen.sls.good) {
    const better = results.slice(results.indexOf(chosen) + 1).find((x) => x.all);
    fails.push(`Durchbiegung${better ? ` – mit Durchbiegung reicht ${escapeHtml(better.profile.n)}` : ''}`);
  }
  const wGov = governingDeflection(chosen.sls);
  exp.deflection = wGov;
  const top = head(`${escapeHtml(p.n)} · ${b.grade}${auto ? ' <span class="d-auto">automatisch gewählt</span>' : ''}`, eta, chosen.all,
    `M<sub>Rd</sub> = ${f(chosen.mRd, 1)} kNm · V<sub>Rd</sub> = ${chosen.vRd ? f(chosen.vRd, 0) : '–'} kN${wGov ? ` · ${deflectionText(wGov)}` : ''}${failText(fails)}`,
    { govern: governing([['Biegung', chosen.etaM], ['Querkraft', chosen.etaV], ['Durchbiegung', chosen.sls ? chosen.sls.eta : null], ['Querschnittsklasse', chosen.classEta]]) });
  html += steelBeamSteps({
    actions, decimals, profile: p, chosen, grade: b.grade, fy, plastic: b.plastic, limit: b.limit, qSpan: b.qSpan,
    hint: auto ? (b.sls ? 'leichtestes Profil, das auch die Durchbiegung einhält' : 'leichtestes Profil, das reicht') : 'von Hand gewählt',
  }, beamHooks());
  return { top: resultTop(top, candidateTable(results, chosen, 'beam'), steelSectionSvg(p), `${escapeHtml(p.n)} · h = ${f(p.h, 0)}, b = ${f(p.b, 0)} mm`), steps: html };
}

// Ergebnis oben: links Kopf und Profilreihe, rechts gross die Querschnittsskizze (schmal: darunter)
function resultTop(headHtml, tableHtml, sketchSvg, caption) {
  return `<div class="d-top"><div class="d-top-main">${headHtml}${tableHtml}</div><figure class="d-top-sec">${sketchSvg}<figcaption>${caption}</figcaption></figure></div>`;
}

// „nur passende zeigen“ in der Profilreihe, gemerkt im Browser
const ONLY_FIT_KEY = 'staticulator-only-fit';
let onlyFit = (() => {
  try { return localStorage.getItem(ONLY_FIT_KEY) === '1'; } catch (error) { return false; }
})();

// ganze Profilreihe, scrollbar; das gewählte Profil wird nach dem Aufbau in die Mitte gescrollt
// Prüfung für die Profilreihe mit Biegung aus der Horizontalkraft: passt nur, wenn auch die Biegung reicht;
// die Ausnutzung ist die grössere von Normalkraft und Biegung
function withBending(bendingOf) {
  const bendEta = (r) => {
    const b = bendingOf(r.profile);
    return b ? b.M / b.mRd : 0;
  };
  return { fits: (r) => r.ok && bendEta(r) <= 1 + 1e-9, eta: (r) => Math.max(r.eta, bendEta(r)) };
}

// extra.fits / extra.eta: bei Stütze und Zugstab mit Horizontalkraft zählt auch die Biegung (wie die automatische Wahl)
function candidateTable(results, chosen, kind, extra = {}) {
  const rows = results;
  const fits = extra.fits || ((r) => (kind === 'beam' ? r.all : r.ok));
  const etaOf = extra.eta || ((r) => r.eta);
  const count = results.filter(fits).length;
  const head = kind === 'beam'
    ? '<tr><th>Profil</th><th class="num">kg/m</th><th class="num">W [cm³]</th><th class="num">M<sub>Rd</sub> [kNm]</th><th class="num">η<sub>M</sub></th><th class="num">η<sub>V</sub></th><th class="num" title="massgebende Durchbiegung, K = am Kragarm">w [mm]</th><th class="c"></th></tr>'
    : kind === 'tension'
      ? '<tr><th>Profil</th><th class="num">kg/m</th><th class="num">A [cm²]</th><th class="num">N<sub>t,Rd</sub> [kN]</th><th class="num">η</th><th class="c"></th></tr>'
      : '<tr><th>Profil</th><th class="num">kg/m</th><th class="num">A [cm²]</th><th class="num">N<sub>K,Rd,y</sub></th><th class="num">N<sub>K,Rd,z</sub></th><th class="num">η</th><th class="c"></th></tr>';
  const body = rows.map((r) => {
    const p = r.profile;
    const good = fits(r);
    const cells = kind === 'beam'
      ? `<td class="num">${f(p.g, 1)}</td><td class="num">${f(r.W, 1)}</td><td class="num">${f(r.mRd, 1)}</td><td class="num">${pctText(r.etaM)} %</td><td class="num">${r.etaV !== null ? `${pctText(r.etaV)} %` : '–'}</td><td class="num">${deflectionCell(r.sls)}</td>`
      : kind === 'tension'
        ? `<td class="num">${f(p.g, 1)}</td><td class="num">${f(p.A, 2)}</td><td class="num">${f(r.nRd, 0)}</td><td class="num">${pctText(etaOf(r))} %</td>`
        : `<td class="num">${f(p.g, 1)}</td><td class="num">${f(p.A, 1)}</td><td class="num">${f(r.y.nRd, 0)}</td><td class="num">${f(r.z.nRd, 0)}</td><td class="num">${pctText(etaOf(r))} %</td>`;
    const cls = [r === chosen ? 'chosen' : '', good ? '' : 'fail'].filter(Boolean).join(' ');
    return `<tr data-profile="${escapeHtml(p.n)}" class="${cls}" tabindex="0" aria-selected="${r === chosen}"><td>${escapeHtml(p.n)}</td>${cells}<td class="c ${good ? 'yes' : 'no'}">${good ? '✓' : '✕'}</td></tr>`;
  }).join('');
  return candidateBox('Profilreihe (Zeile anklicken = dieses Profil nehmen)', head, body, count, results.length);
}

function candidateBox(summary, head, body, count, total) {
  return `<details class="sol-details d-candidates${onlyFit ? ' only-fit' : ''}" open><summary>${summary}</summary>`
    + `<div class="d-cand-tools"><label class="check"><input type="checkbox" data-only-fit${onlyFit ? ' checked' : ''}> nur passende zeigen</label><span class="d-cand-count">${count} von ${total} passen</span></div>`
    + `<div class="d-cand-scroll"><table class="sol-table d-table"><thead>${head}</thead><tbody>${body}</tbody></table></div></details>`;
}

// Holz hat keine Profilreihe: stattdessen eine Liste der Masse in den Rundungsschritten der automatischen
// Wahl, vom kleinsten passenden Mass aus ein paar Schritte darunter und darüber, das gewählte markiert.
// rows: [{ value, label, good, cells }]; pick: Pfad der Eingabe, die ein Klick auf die Zeile setzt
function sizeTable(summary, head, rows, current, pick) {
  const body = rows.map((row) => {
    const chosen = Math.abs(row.value - current) < 1e-9;
    const cls = [chosen ? 'chosen' : '', row.good ? '' : 'fail'].filter(Boolean).join(' ');
    return `<tr data-pick="${pick}" data-value="${row.value}" class="${cls}" tabindex="0" aria-selected="${chosen}"><td>${row.label}</td>${row.cells}<td class="c ${row.good ? 'yes' : 'no'}">${row.good ? '✓' : '✕'}</td></tr>`;
  }).join('');
  return candidateBox(`${summary} (Zeile anklicken = dieses Mass nehmen)`, head, body, rows.filter((row) => row.good).length, rows.length);
}

// Werte von lo bis hi in Schritten: das kleinste passende Mass suchen und rundherum auflisten; das
// gewählte Mass ist immer dabei (auch wenn es von Hand ausserhalb des Rasters liegt)
function sizeRows(lo, hi, stepMm, current, fitsAt, rowAt) {
  let first = null;
  for (let v = lo, guard = 0; v <= hi + 1e-9 && guard < 400; v += stepMm, guard++) {
    if (fitsAt(v)) { first = v; break; }
  }
  const low = first === null ? current : Math.min(first, current);
  const high = first === null ? current : Math.max(first, current);
  const from = Math.max(lo, roundUp(low, stepMm) - 4 * stepMm);
  const to = Math.min(Math.max(hi, current), roundUp(high, stepMm) + 5 * stepMm);
  const values = [];
  for (let v = from; v <= to + 1e-9 && values.length < 40; v += stepMm) values.push(v);
  if (current > 0 && !values.some((v) => Math.abs(v - current) < 1e-9)) values.push(current);
  return values.sort((a, b) => a - b).map(rowAt);
}

// Liste für Holzstütze und Holz-Zugstab: was variiert, hängt davon ab, welche Masse eingegeben sind
function timberMemberList(c, stepMm, chosen, fits, cellsOf, head) {
  const round = c.shape === 'round';
  // beide Masse automatisch, aber ein Rechteck gefunden (um z anders gehalten): Höhen bei dieser Breite zeigen
  const autoRect = !round && !(c.b > 0) && !(c.h > 0) && Math.abs(chosen.bw - chosen.hw) > 1e-9;
  const square = !round && !autoRect && ((!(c.b > 0) && !(c.h > 0)) || (c.b > 0 && c.h > 0 && Math.abs(c.b - c.h) < 1e-9));
  const mode = round ? 'd' : square ? 'square' : autoRect ? 'h' : !(c.b > 0) ? 'b' : 'h';
  const size = (v) => (mode === 'd' ? [0, 0, v] : mode === 'square' ? [v, v, 0] : mode === 'h' ? [chosen.bw, v, 0] : [v, chosen.hw, 0]);
  const current = mode === 'd' ? chosen.dw : mode === 'h' ? chosen.hw : chosen.bw;
  const lo = autoRect ? roundUp(Math.max(60, chosen.bw / 4), stepMm) : mode === 'h' ? roundUp(Math.max(chosen.bw, stepMm), stepMm) : roundUp(60, stepMm);
  const hi = autoRect ? 4 * chosen.bw : mode === 'b' ? chosen.hw : mode === 'h' ? 8 * chosen.bw : 2000;
  const rows = sizeRows(lo, hi, stepMm, current, (v) => fits(...size(v)), (v) => {
    const [bb, hh, dd] = size(v);
    return { value: v, label: mode === 'd' ? `Ø ${f(v, 0)}` : `${f(bb, 0)}/${f(hh, 0)}`, good: fits(bb, hh, dd), cells: cellsOf(bb, hh, dd) };
  });
  const summary = { d: 'Durchmesser', square: 'Quadratische Querschnitte', h: `Höhen bei b = ${f(chosen.bw, 0)} mm`, b: `Breiten bei h = ${f(chosen.hw, 0)} mm` }[mode];
  // Rechteck aus der Suche: eine Zeile übernimmt die Höhe und die gefundene Breite zusammen
  const pick = autoRect ? `column.rect:${chosen.bw}` : { d: 'column.d', square: 'column.square', h: 'column.h', b: 'column.b' }[mode];
  return sizeTable(summary, head.replace('{label}', mode === 'd' ? 'd [mm]' : 'b/h [mm]'), rows, current, pick);
}

// gewähltes Profil in der scrollbaren Liste sichtbar machen (ohne die Seite zu scrollen)
function centerChosenRow(root) {
  const box = root.querySelector('.d-cand-scroll');
  const row = box && box.querySelector('tr.chosen');
  if (!box || !row) return;
  // Bildschirm-Pixel in Pixel der Seite (Schrift-Zoom)
  const offset = (row.getBoundingClientRect().top - box.getBoundingClientRect().top) / (document.documentElement.currentCSSZoom || 1);
  box.scrollTop += offset - box.clientHeight / 2 + row.offsetHeight / 2;
}

function roundUp(value, stepMm) {
  return Math.ceil(value / stepMm - 1e-9) * stepMm;
}

function timberBeamResult(d, last, decimals) {
  const b = d.beam;
  exp = { kind: 'timberBeam', sls: b.sls, b: b.b };
  const actions = beamActions(b, last);
  if (actions.error) return `<p class="d-empty">${actions.error}</p>`;
  exp.actions = actions;
  const material = TIMBER[b.timber];
  const etaW = TIMBER_EXPOSURE.find((e) => e.id === b.exposure).factor;
  if (!(b.b > 0)) return '<p class="d-empty">Bitte die Breite b eingeben.</p>';
  const stepMm = timberStep(b.step, material);
  const EIof = (h) => (material.E * 1000 * (b.b * h ** 3) / 12) * 1e-12; // kNm²
  // erforderliche Höhe aus Biegung und aus Schub, dann aufrunden
  const { hM, hV } = timberHeights({ Md: actions.Md, Vd: actions.Vd, fmd: material.fmd * etaW, fvd: material.fvd * etaW, b: b.b });
  let h = b.h;
  const auto = !(h > 0);
  let bySls = false;
  if (auto) {
    h = roundUp(Math.max(hM, hV, stepMm), stepMm);
    if (b.sls && b.limit) {
      for (let guard = 0; guard < 400; guard++) {
        const sls = serviceability(actions, EIof(h), b.limit);
        if (!sls || sls.good) break;
        h += stepMm;
        bySls = true;
      }
    }
  }
  const r = timberBeam({ material, b: b.b, h, Md: actions.Md, Vd: actions.Vd, etaW });
  r.sls = b.limit ? serviceability(actions, EIof(h), b.limit) : null;
  setBeamLine(actions, EIof(h), r.sls, `${material.text.split(' ')[0]} ${f(b.b, 0)}/${f(h, 0)}`);
  // Querdruck: ohne Eingabe wird die nötige Auflagerlänge gerechnet (wie im Unterricht), mit Eingabe geprüft
  const bearing = timberBearings({ reactions: actions.reactions, material, b: b.b, lA: b.lA, etaW });
  const { lAGiven, lAerfMax } = bearing;
  const bearings = bearing.list;
  const bearingsOk = bearing.ok;
  const good = r.ok && (!r.sls || r.sls.good) && bearingsOk;
  const bearingEta = bearing.eta;
  const eta = Math.max(r.etaM, r.etaV, r.sls ? r.sls.eta : 0, bearingEta || 0);
  const fails = [];
  if (r.etaM > 1 + 1e-9) fails.push('Biegung');
  if (r.etaV > 1 + 1e-9) fails.push('Schub');
  if (!bearingsOk) fails.push(`Querdruck (l<sub>A</sub> ≥ ${f(lAerfMax, 0)} mm nötig)`);
  if (r.sls && !r.sls.good) fails.push('Durchbiegung');
  const slender = h / b.b;
  const cautions = [];
  if (bearings.length && !lAGiven) cautions.push(`Auflagerlänge l<sub>A</sub> ≥ ${f(lAerfMax, 0)} mm (Querdruck)`);
  if (slender > 6) cautions.push(`sehr schlank (h/b = ${f(slender, 1)}): Breite erhöhen – Kippen ist hier nicht untersucht`);
  const wGov = governingDeflection(r.sls);
  exp.deflection = wGov;
  const top = head(`${material.text.split(' ')[0]} · b/h = ${f(b.b, 0)}/${f(h, 0)} mm${auto ? ' <span class="d-auto">Höhe automatisch</span>' : ''}`, eta, good,
    `M<sub>Rd</sub> = ${f(r.mRd, 1)} kNm · V<sub>Rd</sub> = ${f(r.vRd, 1)} kN${wGov ? ` · ${deflectionText(wGov)}` : ''}${cautions.length ? `<br><span class="d-caution">${cautions.join(' · ')}</span>` : ''}${failText(fails)}`,
    { govern: governing([['Biegung', r.etaM], ['Schub', r.etaV], ['Durchbiegung', r.sls ? r.sls.eta : null], ['Querdruck', bearingEta]]) });
  const heightNote = auto
    ? `Aufgerundet auf ${stepMm} mm${material.glulam ? ' (Brettschichtholz: Lamellen zu 40 mm)' : ''}${bySls ? '; wegen der Durchbiegung erhöht' : ''}. ${Math.max(hM, hV) < 1e-9 ? '' : hV > hM ? 'Die Höhe bestimmt hier der Schub (h<sub>V</sub> &gt; h<sub>M</sub>).' : 'Die Höhe bestimmt hier die Biegung (h<sub>M</sub> &gt; h<sub>V</sub>).'}${Math.max(hM, hV) < 1e-9 ? '' : ' Nach dem Aufrunden kann ein anderer Nachweis knapper sein – massgebend ist, was oben im Ergebnis steht.'}`
    : `Die Höhe h = ${f(h, 0)} mm ist von Hand eingegeben.`;
  const html = timberBeamSteps({
    actions, decimals, material, grade: b.timber, etaW,
    exposureText: escapeHtml(TIMBER_EXPOSURE.find((e) => e.id === b.exposure).text.split(':')[0]),
    b: b.b, h, hM, hV, auto, heightNote, r, EI: EIof(h), bearing, lA: b.lA, limit: b.limit, qSpan: b.qSpan,
  }, beamHooks());
  // Höhenliste wie die Profilreihe beim Stahl: je Höhe Biegung, Schub und Durchbiegung
  const evaluateH = (hh) => {
    const x = timberBeam({ material, b: b.b, h: hh, Md: actions.Md, Vd: actions.Vd, etaW });
    const sls = b.limit ? serviceability(actions, EIof(hh), b.limit) : null;
    return { x, sls, good: x.ok && (!sls || sls.good) };
  };
  const rows = sizeRows(stepMm, Math.max(8 * b.b, 3000), stepMm, h, (hh) => evaluateH(hh).good, (hh) => {
    const { x, sls, good: fit } = evaluateH(hh);
    return {
      value: hh,
      label: `${f(b.b, 0)}/${f(hh, 0)}`,
      good: fit,
      cells: `<td class="num">${f(x.mRd, 1)}</td><td class="num">${f(x.vRd, 1)}</td><td class="num">${pctText(x.etaM)} %</td><td class="num">${pctText(x.etaV)} %</td><td class="num">${deflectionCell(sls)}</td>`,
    };
  });
  const list = sizeTable(`Höhen bei b = ${f(b.b, 0)} mm`,
    '<tr><th>b/h [mm]</th><th class="num">M<sub>Rd</sub> [kNm]</th><th class="num">V<sub>Rd</sub> [kN]</th><th class="num">η<sub>M</sub></th><th class="num">η<sub>V</sub></th><th class="num" title="massgebende Durchbiegung, K = am Kragarm">w [mm]</th><th class="c"></th></tr>',
    rows, h, 'beam.h');
  return { top: resultTop(top, list, timberSectionSvg({ shape: 'rect', b: b.b, h }), `b/h = ${f(b.b, 0)}/${f(h, 0)} mm`), steps: html };
}

// ---------- Stütze ----------

// Stützen im System: Lager, die nicht auf der Trägerachse liegen. Unter der Achse ist es ein
// Stützenfuss (Druck bei Auflagerkraft nach oben), über der Achse ein Hänger (Zug).
export function systemColumns(last) {
  if (!last || !last.result || !last.result.ok) return [];
  return last.result.reactions
    .filter((r) => Number.isFinite(r.axisZ) && Number.isFinite(r.z) && Math.abs(r.axisZ - r.z) > 1e-6)
    .map((r) => {
      const below = r.z < r.axisZ;
      return { name: r.name, L: Math.abs(r.axisZ - r.z), below, top: r.axisZ, foot: r.z, Rz: r.Rz, Rx: r.Rx, compression: below ? r.Rz : -r.Rz };
    });
}

// Bezeichnung der Stütze im Lösungsweg
function columnLabel(col) {
  const name = escapeHtml(col.name);
  if (col.compression < -1e-9) return col.below ? `Zugstab an Lager ${name}` : `Hänger an Lager ${name}`;
  return col.below ? `Stütze auf Lager ${name}` : `Druckstab an Lager ${name}`;
}

// Gewählte Stütze: von Hand A oder B, sonst die stärker gedrückte
function pickColumn(c, columns) {
  if (!columns.length) return null;
  const named = c.support !== 'auto' ? columns.find((x) => x.name === c.support) : null;
  if (named) return named;
  return columns.reduce((best, x) => (x.compression > best.compression ? x : best), columns[0]);
}

// Knicklängen um y und z (Eulerfall oder eigenes β, um z anders gehalten) und der Schritt „Knicklänge“:
// shared/column-check.js und shared/column-steps.js, gleich in BeamSmith Web
function columnLengths(c, L) {
  return sharedLengths({ L, euler: c.euler, beta: c.beta, zOwn: c.zOwn, Lz: c.Lz, eulerZ: c.eulerZ, betaZ: c.betaZ });
}

// Länge und Bemessungslast der Stütze: aus dem System (Lager unter der Achse), von Hand oder aus Flächenlasten.
// Liefert { L, Nd, step: { title, hint, body } } oder { error }.
function columnInput(c, last, decimals) {
  const gamma = c.gamma || 1;
  const factor = Math.abs(gamma - 1) > 1e-9;
  if (c.source === 'system') {
    if (!last || !last.result || !last.result.ok) return { error: 'Das System oben ist noch nicht lösbar. System vervollständigen oder „N und L von Hand“ wählen.' };
    const columns = systemColumns(last);
    const col = pickColumn(c, columns);
    if (!col) {
      return { error: 'Im System oben liegen beide Lager auf der Trägerachse – es gibt keine Stütze. Ein Lager in der Skizze nach unten ziehen (Stützenfuss): Dann kommen Länge und Normalkraft von dort. Oder „N und L von Hand“ wählen.' };
    }
    if (Math.abs(col.compression) <= 1e-9) {
      return { error: `Lager ${escapeHtml(col.name)} nimmt keine senkrechte Kraft auf (${escapeHtml(col.name)}<sub>z</sub> = 0): Der Stab ist ohne Normalkraft.` };
    }
    const name = col.name;
    const lengthLine = res(col.below
      ? `L = z_{\\text{Achse}} - z_{${name}} = ${f(col.top, 2)} - (${f(col.foot, 2)}) = ${uu(f(col.L, 2), 'm')}`
      : `L = z_{${name}} - z_{\\text{Achse}} = ${f(col.foot, 2)} - (${f(col.top, 2)}) = ${uu(f(col.L, 2), 'm')}`);
    if (col.compression < 0) {
      // Zug: Hänger über der Achse (Auflagerkraft nach oben) oder Stab unter der Achse, der den Träger nach unten hält
      const Nt = gamma * -col.compression;
      const force = col.below ? `-${name}_z` : `${name}_z`;
      let body = lengthLine + res(factor
        ? `N_d = \\gamma_F \\cdot ${col.below ? `(${force})` : force} = ${f(gamma, 2)} \\cdot ${f(-col.compression, decimals)} = ${uu(kn(Nt), 'kN')}\\quad (\\text{Zug})`
        : `N_d = ${force} = ${uu(f(Nt, decimals), 'kN')}\\quad (\\text{Zug})`);
      let text = col.below
        ? `Lager ${escapeHtml(name)} liegt unter der Achse, die Auflagerkraft zeigt aber nach unten: Der Stab hält den Träger nach unten fest (Zuganker) und ist auf Zug beansprucht.`
        : `Lager ${escapeHtml(name)} liegt über der Achse und die Auflagerkraft zeigt nach oben: Der Träger hängt an diesem Stab, er ist auf Zug beansprucht.`;
      text += ' Ein gezogener Stab knickt nicht – darum gibt es hier keine Knicklänge, sondern den Zugnachweis.';
      if (Math.abs(col.Rx) > 1e-6) {
        text += ` <b class="d-warn">${name}<sub>x</sub> = ${kn(Math.abs(col.Rx))} kN</b> wirkt quer zum Stab und erzeugt am Träger ein Biegemoment von ${factor ? 'γ<sub>F</sub> · ' : ''}${name}<sub>x</sub> · L = ${kn(gamma * Math.abs(col.Rx) * col.L)} kNm – Zug mit Biegung ist hier nicht nachgewiesen.`;
      }
      if (!factor) text += ' Lastbeiwert γ<sub>F</sub> = 1: Die Lasten im System sind Bemessungswerte.';
      body += note(text);
      return { L: col.L, Nd: Nt, gamma, tension: true, column: col, step: { title: columnLabel(col), hint: 'aus dem System oben', body } };
    }
    const Nd = gamma * col.compression;
    // Stütze unter der Achse: Druck bei Auflagerkraft nach oben. Stab über der Achse: Druck, wenn das Lager nach unten drückt.
    const force = col.below ? `${name}_z` : `-${name}_z`;
    let body = lengthLine + res(factor
      ? `N_d = \\gamma_F \\cdot ${col.below ? force : `(${force})`} = ${f(gamma, 2)} \\cdot ${f(col.compression, decimals)} = ${uu(kn(Nd), 'kN')}`
      : `N_d = ${force} = ${uu(f(Nd, decimals), 'kN')}`);
    let text = col.below
      ? `Länge und Normalkraft kommen aus der Skizze: Lager ${escapeHtml(name)} ist der Stützenfuss, die Auflagerkraft ${name}<sub>z</sub> ist die Normalkraft der Stütze.`
      : `Länge und Normalkraft kommen aus der Skizze: Lager ${escapeHtml(name)} liegt über der Achse und drückt nach unten, der Stab dazwischen ist gedrückt.`;
    if (Math.abs(col.Rx) > 1e-6) {
      text += ` <b class="d-warn">${name}<sub>x</sub> = ${kn(Math.abs(col.Rx))} kN</b> wirkt quer zur Stütze und erzeugt am Träger ein Biegemoment von ${factor ? 'γ<sub>F</sub> · ' : ''}${name}<sub>x</sub> · L = ${kn(gamma * Math.abs(col.Rx) * col.L)} kNm – Knicken mit Biegung ist hier nicht nachgewiesen.`;
    }
    if (!factor) text += ' Lastbeiwert γ<sub>F</sub> = 1: Die Lasten im System sind Bemessungswerte.';
    body += note(text);
    return { L: col.L, Nd, gamma, column: col, step: { title: columnLabel(col), hint: 'aus dem System oben', body } };
  }
  if (!(c.L > 0)) return { error: 'Bitte die Stützenlänge L eingeben.' };
  if (c.source === 'area') {
    const hasLoad = Number.isFinite(c.gk) || Number.isFinite(c.qk);
    if (!(c.area > 0) || !hasLoad) return { error: 'Bitte g<sub>k</sub>, q<sub>k</sub> (kN/m²) und die Einzugsfläche (m²) eingeben.' };
    const g = c.gk || 0;
    const q = c.qk || 0;
    const qd = 1.35 * g + 1.5 * q;
    const Nd = qd * c.area;
    return {
      L: c.L,
      Nd,
      step: {
        title: 'Bemessungslast',
        hint: 'aus Flächenlasten',
        body: res(`N_d = (1.35 \\cdot g_k + 1.5 \\cdot q_k) \\cdot A_E = (1.35 \\cdot ${f(g, 2)} + 1.5 \\cdot ${f(q, 2)}) \\cdot ${f(c.area, 2)} = ${f(qd, 3)} \\cdot ${f(c.area, 2)} = ${uu(kn(Nd), 'kN')}`)
          + note('A<sub>E</sub> = Einzugsfläche der Stütze. Das Eigengewicht der Stütze ist nicht eingerechnet.'),
      },
    };
  }
  if (!(c.N > 0)) return { error: 'Bitte die Normalkraft N (Druck, kN) eingeben – oder eine Auflagerkraft aus dem System übernehmen.' };
  // Schritt „Bemessungslast“ von Hand wie in BeamSmith Web (shared/column-steps.js)
  return { L: c.L, Nd: gamma * c.N, gamma, manualN: c.N };
}

// Kopf des Lösungswegs: Herkunft von L und N, dann die Knicklänge (shared/column-steps.js)
function columnIntro(c, input, k) {
  let html = '';
  let n = 1;
  html += input.manualN !== undefined ? manualLoadStep(n++, { N: input.manualN, gamma: input.gamma }, step) : step(n++, input.step.title, input.step.hint, input.step.body);
  html += lengthStep(n++, k, step);
  return { html, next: n };
}

// Biegewiderstand für den Vergleich mit dem Moment aus R_x (Stahl) wie im Trägernachweis (shared/beam-check.js):
// W_pl,y bei Querschnittsklasse 1/2, bei Klasse 3 W̄_y (Doppel-T) bzw. W_el,y; Klasse 4 (W_eff) rechnet die App nicht
// – dann reicht die Biegung nicht
function steelBendingOf(input, grade) {
  const fy = STEEL_GRADES[grade];
  return (profile) => {
    const r = steelBeam({ profile, grade, fy, Md: 0, Vd: 0, plastic: true });
    const W = r.plastic ? 'W_{pl,y}' : r.wBar ? '\\bar{W}_y' : 'W_{el,y}';
    const wText = r.plastic ? 'W<sub>pl,y</sub>' : r.wBar ? 'W̄<sub>y</sub>' : 'W<sub>el,y</sub>';
    const bending = columnBending(input, r.mRd, `${escapeHtml(profile.n)}, ${wText} · f<sub>y</sub> / γ<sub>M1</sub>${r.cls ? `, Querschnittsklasse ${r.cls}` : ''}`,
      `\\frac{${W} \\cdot f_y}{\\gamma_{M1}} = \\frac{${f(r.W, 1)} \\cdot ${f(fy / 10, 1)}}{${GAMMA_M1}} = ${f(r.mRd * 100, 0)}\\,\\text{kNcm}`);
    if (bending && r.class4) {
      bending.enough = false;
      bending.text += ' Querschnittsklasse 4 bei Biegung: W<sub>eff</sub> rechnet die App nicht.';
    }
    return bending;
  };
}

// Zugstab (Hänger) in Stahl: leichtestes Profil der Reihe mit A ≥ A_erf, Nachweis im Bruttoquerschnitt.
// Schritte: 1 Stab aus der Skizze, 2 Erforderliche Querschnittsfläche, 3 Gewählt, (Biegung), Nachweis
function steelTensionResult(c, input, decimals) {
  const Nd = input.Nd;
  const col = input.column;
  exp = { kind: 'steelTension', c, input, grade: c.grade };
  const fy = STEEL_GRADES[c.grade];
  const results = familyProfiles(data.profiles, c.family).map((profile) => steelTension({ profile, grade: c.grade, Nd }));
  const bendingOf = steelBendingOf(input, c.grade);
  let chosen = c.profile ? results.find((r) => r.profile.n === c.profile) : null;
  const auto = !chosen;
  if (!chosen) chosen = results.find((r) => r.ok && (!bendingOf(r.profile) || bendingOf(r.profile).enough)) || null;
  const aErf = (Nd * GAMMA_M1) / (fy / 10);
  const part = `${col.below ? 'Zugstab' : 'Hänger'} in Stahl (Zug)`;
  let n = 1;
  let html = step(n++, input.step.title, input.step.hint, input.step.body);
  html += step(n++, 'Erforderliche Querschnittsfläche', 'Zug',
    given(`f<sub>y</sub> = ${fy} N/mm² = ${f(fy / 10, 1)} kN/cm², γ<sub>M1</sub> = ${GAMMA_M1} (SIA 263)`)
    + res(`A_{erf} = \\frac{N_d \\cdot \\gamma_{M1}}{f_y} = \\frac{${kn(Nd)}\\,\\text{kN} \\cdot ${GAMMA_M1}}{${f(fy / 10, 1)}\\,\\text{kN/cm}^2} = ${uu(f(aErf, 2), 'cm^2')}`)
    + note('Aus N<sub>d</sub> ≤ N<sub>t,Rd</sub> = A · f<sub>y</sub> / γ<sub>M1</sub>.'));
  if (!chosen) {
    return { top: head(`Kein ${escapeHtml(c.family)} reicht`, 2, false, `N<sub>d</sub> = ${kn(Nd)} kN Zug, A<sub>erf</sub> = ${f(aErf, 2)} cm² – andere Profilreihe oder höhere Stahlsorte wählen.`), steps: html, part };
  }
  const p = chosen.profile;
  const bending = bendingOf(p);
  const bendEta = bending ? bending.M / bending.mRd : 0;
  const top = head(`${escapeHtml(p.n)} · ${c.grade}${auto ? ' <span class="d-auto">automatisch gewählt</span>' : ''}`, Math.max(chosen.eta, bendEta), chosen.ok && (!bending || bending.enough),
    `N<sub>t,Rd</sub> = ${kn(chosen.nRd)} kN · N<sub>d</sub> = ${kn(Nd)} kN Zug · ${columnLabel(col)}, L = ${f(input.L, 2)} m${bending ? `<br><span class="d-caution">${bending.text}</span>` : ''}`,
    { warn: bending ? 'Nur Zug geprüft' : '', govern: bendEta > chosen.eta ? `Biegung aus ${escapeHtml(col.name)}<sub>x</sub> massgebend` : 'Zug massgebend' });
  // Hat die Biegung aus der Horizontalkraft das Profil bestimmt (leichtere reichen nur auf Zug)?
  const byBending = auto && results.find((r) => r.ok) !== chosen;
  const chosenHint = !auto ? 'von Hand gewählt' : byBending ? `leichtestes Profil, das auch die Biegung aus ${escapeHtml(col.name)}<sub>x</sub> aufnimmt` : 'leichtestes Profil, das reicht';
  const enough = p.A >= aErf - 1e-9;
  html += step(n++, `Gewählt: ${escapeHtml(p.n)}`, chosenHint, withSketch(steelSectionSvg(p), `${escapeHtml(p.n)} · auf Zug trägt die ganze Fläche A. Masse in mm.`,
    givenSrc(`Profilwerte ${escapeHtml(p.n)}: A = ${f(p.A, 2)} cm², ${f(p.g, 1)} kg/m`, lookupRef(c5Page(p.f, 'section', p.n, c.grade)))
    + eq(`A = ${f(p.A, 2)}${unit('cm^2')} ${enough ? '\\ge' : '<'} A_{erf} = ${f(aErf, 2)}${unit('cm^2')}${checkMark(enough)}`)
    + res(`N_{t,Rd} = \\frac{A \\cdot f_y}{\\gamma_{M1}} = \\frac{${f(p.A, 2)} \\cdot ${f(fy / 10, 1)}}{${GAMMA_M1}} = ${uu(kn(chosen.nRd), 'kN')}`)
    + note('Bruttoquerschnitt. Hat der Anschluss Schraubenlöcher, zusätzlich den Nettoquerschnitt nachweisen: N<sub>u,Rd</sub> = 0.9 · A<sub>net</sub> · f<sub>u</sub> / γ<sub>M2</sub> mit γ<sub>M2</sub> = 1.25 (SIA 263).')));
  if (bending) html += bendingStep(n++, input, bending);
  html += proof(n++, axialProof('Zug', 'N_d', 'N_{t,Rd}', Nd, chosen.nRd, chosen.eta, bending));
  return { top: resultTop(top, candidateTable(results, chosen, 'tension', withBending(bendingOf)), steelSectionSvg(p), `${escapeHtml(p.n)} · A = ${f(p.A, 2)} cm²`), steps: html, part };
}

// Zugstab (Hänger) in Holz: N_t,Rd = f_t,0,d · η_w · A, kleinster passender Querschnitt.
// Schritte: 1 Stab aus der Skizze, 2 Zugfestigkeit, 3 Erforderliche Querschnittsfläche, 4 Zugwiderstand, (Biegung), Nachweis
function timberTensionResult(c, input, decimals) {
  const Nd = input.Nd;
  const col = input.column;
  const material = TIMBER[c.timber];
  const etaW = TIMBER_EXPOSURE.find((e) => e.id === c.exposure).factor;
  exp = { kind: 'timberTension', c, input };
  const round = c.shape === 'round';
  const calc = (bb, hh, dd) => timberTension({ material, shape: c.shape, b: bb, h: hh, d: dd, Nd, etaW });
  const bendingAt = timberBendingAt(input, material, etaW, round);
  const fits = (bb, hh, dd) => {
    const bend = bendingAt(bb, hh, dd);
    return calc(bb, hh, dd).ok && (!bend || bend.enough);
  };
  const stepMm = timberStep(c.step, material, false);
  const { bw, hw, dw, auto } = searchTimberSection(c, stepMm, fits);
  const r = calc(bw, hw, dw);
  exp.r = r;
  const name = round ? `Ø ${f(dw, 0)} mm` : `b/h = ${f(bw, 0)}/${f(hw, 0)} mm`;
  const bending = bendingAt(bw, hw, dw);
  const bendEta = bending ? bending.M / bending.mRd : 0;
  const list = timberMemberList(c, stepMm, { bw, hw, dw }, fits, (bb, hh, dd) => {
    const x = calc(bb, hh, dd);
    const bend = bendingAt(bb, hh, dd);
    return `<td class="num">${f(x.section.A / 100, 1)}</td><td class="num">${f(x.nRd, 0)}</td><td class="num">${pctText(Math.max(x.eta, bend ? bend.M / bend.mRd : 0))} %</td>`;
  }, '<tr><th>{label}</th><th class="num">A [cm²]</th><th class="num">N<sub>t,Rd</sub> [kN]</th><th class="num">η</th><th class="c"></th></tr>');
  const part = `${col.below ? 'Zugstab' : 'Hänger'} in Holz (Zug)`;
  const top = head(`${material.text.split(' ')[0]} · ${name}${auto ? ` <span class="d-auto">${auto}</span>` : ''}`, Math.max(r.eta, bendEta), r.ok && (!bending || bending.enough),
    `N<sub>t,Rd</sub> = ${kn(r.nRd)} kN · N<sub>d</sub> = ${kn(Nd)} kN Zug · ${columnLabel(col)}, L = ${f(input.L, 2)} m${bending ? `<br><span class="d-caution">${bending.text}</span>` : ''}`
    + (auto && !r.ok ? failText(['auch der grösste gesuchte Querschnitt reicht nicht – Last oder Holzklasse prüfen']) : ''),
    { warn: bending ? 'Nur Zug geprüft' : '', govern: bendEta > r.eta ? `Biegung aus ${escapeHtml(col.name)}<sub>x</sub> massgebend` : 'Zug massgebend' });
  const exposureText = escapeHtml(TIMBER_EXPOSURE.find((e) => e.id === c.exposure).text.split(':')[0]);
  const section = round ? `\\varnothing\\,${f(dw, 0)}` : `b/h = ${f(bw, 0)}/${f(hw, 0)}`;
  let n = 1;
  let html = step(n++, input.step.title, input.step.hint, input.step.body);
  // f_t,0,d ist aus f_t,0,k / γ_M hergeleitet, nicht aus der HBT abgelesen: darum ohne Seitenangabe
  html += step(n++, 'Zugfestigkeit', `${escapeHtml(material.text)}, parallel zur Faser`,
    (etaW < 1
      ? given(`${escapeHtml(c.timber)}: f<sub>t,0,d</sub> = ${f(material.ft0d, 1)} N/mm²`) + given(`η<sub>w</sub> = ${etaW} (${exposureText})`)
        + res(`f_{t,0,d} = ${f(material.ft0d, 1)} \\cdot ${etaW} = ${uu(f(r.ft0d, 2), 'N/mm^2')}`)
      : res(`f_{t,0,d} = ${uu(f(r.ft0d, 2), 'N/mm^2')}`))
    + note(`f<sub>t,0,d</sub> = f<sub>t,0,k</sub> / γ<sub>M</sub> (${material.glulam ? 'Brettschichtholz, γ<sub>M</sub> = 1.5' : 'Vollholz, γ<sub>M</sub> = 1.7'}), hergeleitet wie f<sub>m,d</sub> und f<sub>c,0,d</sub> der HBT 2021 – mit der eigenen HBT-Ausgabe vergleichen.`));
  html += step(n++, 'Erforderliche Querschnittsfläche', '',
    res(`A_{erf} = \\frac{N_d}{f_{t,0,d}} = \\frac{${kn(Nd)} \\cdot 10^3}{${f(r.ft0d, 2)}} = ${uu(f(r.aErf, 0), 'mm^2')}`)
    + res(`\\text{gewählt${auto ? '' : ' (von Hand)'}: } ${uu(section, 'mm')}`));
  const area = round
    ? eq(`A = \\frac{\\pi \\cdot d^2}{4} = \\frac{\\pi \\cdot ${f(dw, 0)}^2}{4} = ${f(r.section.A, 0)}${unit('mm^2')}`)
    : eq(`A = b \\cdot h = ${f(bw, 0)} \\cdot ${f(hw, 0)} = ${f(r.section.A, 0)}${unit('mm^2')}`);
  html += step(n++, 'Zugwiderstand', name, withSketch(timberSectionSvg({ shape: c.shape, b: bw, h: hw, d: dw }), `${name} · auf Zug trägt die ganze Fläche.`,
    area
    + res(`N_{t,Rd} = f_{t,0,d} \\cdot A = ${f(r.ft0d, 2)} \\cdot ${f(r.section.A, 0)}\\,\\text{N} = ${uu(kn(r.nRd), 'kN')}`)
    + note('Bruttoquerschnitt. Bohrungen, Einschnitte und Verbindungsmittel schwächen das Holz: Am Anschluss mit dem Nettoquerschnitt nachweisen – dort entscheidet sich ein Zugstab aus Holz meistens.')));
  if (bending) html += bendingStep(n++, input, bending);
  html += proof(n++, axialProof('Zug', 'N_d', 'N_{t,Rd}', Nd, r.nRd, r.eta, bending));
  return { top: resultTop(top, list, timberSectionSvg({ shape: c.shape, b: bw, h: hw, d: dw }), name), steps: html, part };
}

// Querschnittsklasse unter Druck und wirksame Fläche A_eff (Klasse 4): shared/column-steps.js classLines

// Lösungsweg Stahlstütze: 1 Stütze bzw. Bemessungslast, 2 Knicklänge, 3 Querschnittswerte, 4 Schlankheit,
// 5 Knickspannungskurve und Abminderung, 6 Knickwiderstand, (Biegung aus R_x), am Schluss Nachweis
function steelColumnResult(d, last, decimals) {
  const c = d.column;
  const input = columnInput(c, last, decimals);
  if (input.error) return `<p class="d-empty">${input.error}</p>`;
  if (input.tension) return steelTensionResult(c, input, decimals);
  const Nd = input.Nd;
  const k = columnLengths(c, input.L);
  exp = { kind: 'steelColumn', c, input, k, grade: c.grade };
  const intro = columnIntro(c, input, k);
  const list = familyProfiles(data.profiles, c.family);
  const results = list.map((profile) => steelColumn({ profile, grade: c.grade, LkY: k.LkY, LkZ: k.LkZ, Nd }));
  // Biegung aus einer Horizontalkraft am Fuss (nur zum Vergleich, ohne Interaktion)
  const bendingOf = steelBendingOf(input, c.grade);
  let chosen = c.profile ? results.find((r) => r.profile.n === c.profile) : null;
  const auto = !chosen;
  // automatisch: leichtestes Profil, das knickt sicher hält und auch die Biegung allein aufnimmt
  if (!chosen) chosen = results.find((r) => r.ok && (!bendingOf(r.profile) || bendingOf(r.profile).enough)) || null;
  if (!chosen) {
    return { top: head(`Kein ${escapeHtml(c.family)} reicht`, 2, false, `N<sub>d</sub> = ${kn(Nd)} kN – andere Profilreihe, höhere Stahlsorte oder kürzere Knicklänge wählen.`), steps: intro.html };
  }
  const p = chosen.profile;
  exp.chosen = chosen;
  const fy = chosen.fy;
  const gov = chosen.governing;
  const bending = bendingOf(p);
  const bendEta = bending ? bending.M / bending.mRd : 0;
  // quadratische Hohlprofile: beide Achsen gleich, keine „massgebende“ Achse
  const sameSteelAxes = Math.abs(chosen.y.nRd - chosen.z.nRd) < 1e-9;
  const byBending = auto && results.find((r) => r.ok) !== chosen;
  const top = head(`${escapeHtml(p.n)} · ${c.grade}${auto ? ' <span class="d-auto">automatisch gewählt</span>' : ''}`, Math.max(chosen.eta, bendEta), chosen.ok && (!bending || bending.enough),
    `N<sub>K,Rd</sub> = ${kn(chosen.nRd)} kN${sameSteelAxes ? '' : ` (Knicken um ${gov.axis})`} · N<sub>d</sub> = ${kn(Nd)} kN${input.column ? ` · ${columnLabel(input.column)}, L = ${f(input.L, 2)} m` : ''}${bending ? `<br><span class="d-caution">${bending.text}</span>` : ''}`,
    { warn: bending ? 'Nur Knicken geprüft' : '', govern: bendEta > chosen.eta ? `Biegung aus ${escapeHtml(input.column.name)}<sub>x</sub> massgebend` : sameSteelAxes ? 'beide Achsen gleich' : `Knicken um ${gov.axis} massgebend` });
  let html = intro.html;
  let n = intro.next;
  // 3 Querschnittswerte · 4 Schlankheit · 5 Knickspannungskurve und Abminderung · 6 Knickwiderstand (gleich in BeamSmith Web)
  const out = steelColumnSteps({
    start: n, chosen, profile: p, grade: c.grade, zOwn: c.zOwn,
    hint: byBending ? `Profiltabelle · gewählt wegen der Biegung aus ${escapeHtml(input.column.name)}<sub>x</sub>` : 'Profiltabelle',
  }, step);
  html += out.html;
  n = out.next;
  if (bending) html += bendingStep(n++, input, bending);
  html += proof(n++, axialProof('Knicken', 'N_d', 'N_{K,Rd}', Nd, chosen.nRd, chosen.eta, bending));
  return { top: resultTop(top, candidateTable(results, chosen, 'column', withBending(bendingOf)), steelSectionSvg(p, { buckling: sameSteelAxes ? null : gov.axis }), sameSteelAxes ? `${escapeHtml(p.n)} · beide Achsen gleich` : `${escapeHtml(p.n)} · <b class="d-sec-red">rot</b>: knickt um ${gov.axis}`), steps: html };
}

// Biegung aus der Horizontalkraft am Stabende (Moment Rx · L) gegen W · f_m,d, nur zum Vergleich
function timberBendingAt(input, material, etaW, round) {
  return (bb, hh, dd) => {
    const wBend = round ? (Math.PI * dd ** 3) / 32 : (Math.min(bb, hh) * Math.max(bb, hh) ** 2) / 6;
    const fmd = material.fmd * etaW;
    const wTex = round ? `\\frac{\\pi \\cdot ${f(dd, 0)}^3}{32}` : `\\frac{${f(Math.min(bb, hh), 0)} \\cdot ${f(Math.max(bb, hh), 0)}^2}{6}`;
    return columnBending(input, (wBend * fmd) / 1e6, `W · f<sub>m,d</sub>${etaW < 1 ? ' · η<sub>w</sub>' : ''}`,
      `W \\cdot f_{m,d}${etaW < 1 ? ' \\cdot \\eta_w' : ''} = ${wTex} \\cdot ${f(fmd, 2)}\\,\\text{Nmm}`);
  };
}

// Kleinster passender Holzquerschnitt (Stütze und Zugstab): fehlende Masse in Schritten von stepMm suchen
function searchTimberSection(c, stepMm, fits) {
  let bw = c.b;
  let hw = c.h;
  let dw = c.d;
  let auto = '';
  if (c.shape === 'round') {
    if (!(dw > 0)) {
      auto = 'Durchmesser automatisch';
      dw = roundUp(60, stepMm);
      while (dw < 2000 && !fits(0, 0, dw)) dw += stepMm;
      dw = Math.min(dw, 2000);
    }
  } else if (!(bw > 0) && !(hw > 0)) {
    auto = 'quadratisch, automatisch';
    let a = roundUp(60, stepMm);
    while (a < 2000 && !fits(a, a)) a += stepMm;
    bw = a;
    hw = a;
    // Um z anders gehalten (andere Knicklänge): Ein Rechteck kann weniger Holz brauchen als das Quadrat.
    // Kleinste Fläche suchen, Seitenverhältnis höchstens 1:4; bei gleicher Fläche bleibt das gedrungenere.
    if (c.zOwn && fits(a, a)) {
      const lo = roundUp(60, stepMm);
      let best = { b: a, h: a, area: a * a };
      for (let bb = lo; bb <= 4 * a; bb += stepMm) {
        for (let hh = Math.max(lo, roundUp(bb / 4, stepMm)); hh <= 4 * bb && bb * hh <= best.area + 1e-9; hh += stepMm) {
          if (fits(bb, hh)) {
            const area = bb * hh;
            if (area < best.area - 1e-9 || Math.abs(bb - hh) < Math.abs(best.b - best.h)) best = { b: bb, h: hh, area };
            break;
          }
        }
      }
      if (best.b !== a || best.h !== a) {
        auto = 'Rechteck, automatisch (kleinste Fläche)';
        bw = best.b;
        hw = best.h;
      }
    }
  } else if (!(hw > 0)) {
    auto = 'Höhe automatisch';
    hw = roundUp(Math.max(bw, stepMm), stepMm);
    // höchstens 400 Schritte (Schutz vor absurden Eingaben)
    for (let guard = 0; guard < 400 && hw < 8 * bw && !fits(bw, hw); guard++) hw += stepMm;
  } else if (!(bw > 0)) {
    auto = 'Breite automatisch';
    bw = roundUp(60, stepMm);
    for (let guard = 0; guard < 400 && bw < hw && !fits(bw, hw); guard++) bw += stepMm;
  }
  return { bw, hw, dw, auto };
}

// f_c,0,d = f_c,0,k / γ_M mit Seitenmarke HBT: shared/column-steps.js fc0dText

// Lösungsweg Holzstütze: 1 Stütze bzw. Bemessungslast, 2 Knicklänge, 3 Querschnittswerte, 4 Schlankheit,
// 5 Knickbeiwert k_c, 6 Knickwiderstand, (Biegung aus R_x), am Schluss Nachweis
function timberColumnResult(d, last, decimals) {
  const c = d.column;
  const input = columnInput(c, last, decimals);
  if (input.error) return `<p class="d-empty">${input.error}</p>`;
  if (input.tension) return timberTensionResult(c, input, decimals);
  const Nd = input.Nd;
  const material = TIMBER[c.timber];
  const etaW = TIMBER_EXPOSURE.find((e) => e.id === c.exposure).factor;
  const k = columnLengths(c, input.L);
  exp = { kind: 'timberColumn', c, input, k };
  const intro = columnIntro(c, input, k);
  const round = c.shape === 'round';
  const calc = (bb, hh, dd) => timberColumn({ material, shape: c.shape, b: bb, h: hh, d: dd, LkY: k.LkY, LkZ: k.LkZ, Nd, etaW, table: c.kcTable });
  // Biegung aus einer Horizontalkraft am Fuss (starke Richtung, nur zum Vergleich): die Suche nimmt sie mit
  const bendingAt = timberBendingAt(input, material, etaW, round);
  const fits = (bb, hh, dd) => {
    const bend = bendingAt(bb, hh, dd);
    return calc(bb, hh, dd).ok && (!bend || bend.enough);
  };
  const stepMm = timberStep(c.step, material, false);
  const { bw, hw, dw, auto } = searchTimberSection(c, stepMm, fits);
  const r = calc(bw, hw, dw);
  exp.r = r;
  const name = round ? `Ø ${f(dw, 0)} mm` : `b/h = ${f(bw, 0)}/${f(hw, 0)} mm`;
  const bending = bendingAt(bw, hw, dw);
  const bendEta = bending ? bending.M / bending.mRd : 0;
  const list = timberMemberList(c, stepMm, { bw, hw, dw }, fits, (bb, hh, dd) => {
    const x = calc(bb, hh, dd);
    const bend = bendingAt(bb, hh, dd);
    return `<td class="num">${f(x.section.A / 100, 1)}</td><td class="num">${f(x.y.nRd, 0)}</td><td class="num">${f(x.z.nRd, 0)}</td><td class="num">${pctText(Math.max(x.eta, bend ? bend.M / bend.mRd : 0))} %</td>`;
  }, '<tr><th>{label}</th><th class="num">A [cm²]</th><th class="num">N<sub>K,Rd,y</sub> [kN]</th><th class="num">N<sub>K,Rd,z</sub> [kN]</th><th class="num">η</th><th class="c"></th></tr>');
  const sameAxes = round || Math.abs(r.y.nRd - r.z.nRd) < 1e-9;
  const top = head(`${material.text.split(' ')[0]} · ${name}${auto ? ` <span class="d-auto">${auto}</span>` : ''}`, Math.max(r.eta, bendEta), r.ok && (!bending || bending.enough),
    `N<sub>K,Rd</sub> = ${kn(r.nRd)} kN${sameAxes ? '' : ` (Knicken um ${r.governing.axis})`} · N<sub>d</sub> = ${kn(Nd)} kN${input.column ? ` · ${columnLabel(input.column)}, L = ${f(input.L, 2)} m` : ''}${bending ? `<br><span class="d-caution">${bending.text}</span>` : ''}`
    + (auto && !r.ok ? failText(['auch der grösste gesuchte Querschnitt reicht nicht – Last, Knicklänge oder Holzklasse prüfen']) : ''),
    { warn: bending ? 'Nur Knicken geprüft' : '', govern: bendEta > r.eta ? `Biegung aus ${escapeHtml(input.column.name)}<sub>x</sub> massgebend` : sameAxes ? (round ? '' : 'beide Achsen gleich') : `Knicken um ${r.governing.axis} massgebend` });
  let html = intro.html;
  let n = intro.next;
  // 3 Querschnittswerte · 4 Schlankheit · 5 Knickbeiwert k_c · 6 Knickwiderstand (gleich in BeamSmith Web)
  const fc0d = r.y.fc0d;
  const heightNote = !round && auto === 'Höhe automatisch' && r.governing.axis === 'z'
    ? `Gesuchte Höhe: h<sub>erf</sub> = N<sub>d</sub> / (k<sub>c,z</sub> · f<sub>c,0,d</sub> · b) = ${f((Nd * 1000) / (r.z.kc * fc0d * bw), 0)} mm → gewählt ${f(hw, 0)} mm.`
    : '';
  const out = timberColumnSteps({
    start: n, r, material, grade: c.timber, etaW, exposureText: escapeHtml(TIMBER_EXPOSURE.find((e) => e.id === c.exposure).text.split(':')[0]),
    table: c.kcTable, zOwn: c.zOwn, heightNote,
  }, step);
  html += out.html;
  n = out.next;
  if (bending) html += bendingStep(n++, input, bending);
  html += proof(n++, axialProof('Knicken', 'N_d', 'N_{K,Rd}', Nd, r.nRd, r.eta, bending));
  return { top: resultTop(top, list, timberSectionSvg({ shape: c.shape, b: bw, h: hw, d: dw }, { buckling: sameAxes ? null : r.governing.axis }), sameAxes ? name : `${name} · <b class="d-sec-red">rot</b>: knickt um ${r.governing.axis}`), steps: html };
}

// ---------- Ohne Browser (Tests) ----------

// Ergebnis und Lösungsweg der Bemessung als HTML, ohne DOM (die Tests in Node prüfen damit die Form des
// Lösungswegs). tables: { profiles } wie nach dem Nachladen. Der Zustand der Karte bleibt unverändert.
export function renderDesignHtml(design, last, { tables, decimals = 2, explain = false } = {}) {
  const saved = { data, explainOn, exp, termsSeen, beamLine };
  data = tables;
  explainOn = explain;
  termsSeen = new Set();
  exp = null;
  try {
    return designOutput(design, last, decimals);
  } finally {
    ({ data, explainOn, exp, termsSeen, beamLine } = saved);
  }
}

// { top, steps, part } der aktuellen Karte (Träger oder Stütze, Stahl oder Holz)
function designOutput(d, last, decimals) {
  let out;
  if (d.tab === 'beam') out = d.beam.material === 'steel' ? steelBeamResult(d, last, decimals) : timberBeamResult(d, last, decimals);
  else out = d.column.material === 'steel' ? steelColumnResult(d, last, decimals) : timberColumnResult(d, last, decimals);
  return typeof out === 'string' ? { top: out, steps: '', part: '' } : { part: '', ...out };
}

// ---------- Aktualisieren ----------

export function updateDesign() {
  if (!ctx) return;
  const d = ctx.getDesign();
  const last = ctx.getLast();
  const decimals = ctx.getDecimals();
  // Standardmässig aus: nur die Kopfzeile mit dem Haken, kein Rechenweg, keine Biegelinie
  const enabled = !ctx.getEnabled || ctx.getEnabled();
  $('designCard').classList.toggle('is-off', !enabled);
  $('designCheck').checked = enabled;
  if (!enabled) {
    setResult('');
    setSteps('');
    beamLine = null;
    renderBeamLine(d, last);
    return;
  }
  // Stützen im System (Lager unter der Achse): Formular neu aufbauen, wenn eine dazukommt oder wegfällt
  const columns = systemColumns(last);
  // mit Vorzeichen: Wechselt ein Stab zwischen Druck und Zug, zeigt das Formular andere Felder
  const signature = columns.map((x) => `${x.name}${x.below ? 'u' : 'o'}${x.compression < -1e-9 ? 'z' : 'd'}`).join(',');
  if (d.tab === 'column' && signature !== columnSignature) renderDesignForm();
  const info = $('designColumnInfo');
  if (info) {
    const col = pickColumn(d.column, columns);
    let html;
    if (!last || !last.result || !last.result.ok) html = '<span>System oben noch nicht lösbar</span>';
    else if (!col) html = '<b class="d-warn">Kein Lager neben der Achse</b> <span>– Lager in der Skizze nach unten ziehen (Stützenfuss) oder nach oben (Hänger)</span>';
    else if (col.compression < -1e-9) html = `<span class="d-col-chip">${columnLabel(col)}: L = ${f(col.L, 2)} m · N = ${kn(-col.compression)} kN Zug → Zugnachweis</span>`;
    else if (!col.below) html = `<span class="d-col-chip">Druckstab an Lager ${escapeHtml(col.name)}: L = ${f(col.L, 2)} m · N = ${kn(col.compression)} kN</span>`;
    else html = `<span class="d-col-chip">Stütze auf Lager ${escapeHtml(col.name)}: L = ${f(col.L, 2)} m · ${escapeHtml(col.name)}<sub>z</sub> = ${kn(col.Rz)} kN</span>`;
    if (info.__html !== html) { info.__html = html; info.innerHTML = html; }
  }
  const take = $('designReactions');
  if (take) {
    // nur drückende Auflagerkräfte (nach oben) als Normalkraft anbieten
    const reactions = last && last.result && last.result.ok ? last.result.reactions.filter((r) => r.Rz > 1e-9) : [];
    const html = reactions.length
      ? `<span>aus dem System:</span>${reactions.map((r) => `<button type="button" class="small" data-take="${Math.abs(r.Rz)}" title="Auflagerkraft als Normalkraft übernehmen">${escapeHtml(r.name)}<sub>z</sub> = ${kn(Math.abs(r.Rz))} kN</button>`).join('')}`
      : '';
    if (take.__html !== html) { take.__html = html; take.innerHTML = html; }
  }
  if (!ensureData()) {
    setResult('<p class="d-empty">Profiltabellen werden geladen …</p>');
    return;
  }
  explainOn = !!(ctx.getExplain && ctx.getExplain());
  termsSeen = new Set();
  beamLine = null;
  // Ungültige Eingabe (rot): nicht mit einem Ersatzwert weiterrechnen, sondern sagen, was fehlt
  const invalid = $('designForm').querySelector('input.invalid');
  if (invalid) {
    const label = invalid.closest('label') ? invalid.closest('label').querySelector('span').textContent : 'Ein Feld';
    setResult(`<p class="d-empty"><b class="d-warn">„${escapeHtml(label)}“ ist ungültig</b> (rot markiert). ${escapeHtml(invalid.title || 'Bitte eine gültige Zahl eingeben')}.</p>`);
    setSteps('');
    renderBeamLine(d, last);
    return;
  }
  // Oben das Ergebnis (Kopf, Nachbarprofile), der Lösungsweg steht unten in der Karte „Lösungsweg“
  const { top, steps, part } = designOutput(d, last, decimals);
  const what = part || (d.tab === 'beam'
    ? `Träger in ${d.beam.material === 'steel' ? 'Stahl' : 'Holz'}`
    : `Stütze in ${d.column.material === 'steel' ? 'Stahl' : 'Holz'} (Knicken)`);
  setResult(top + (steps ? '<p class="d-to-steps"><a href="#designSteps">Lösungsweg der Bemessung unten ↓</a></p>' : ''));
  setSteps(steps ? `<h3 class="sol-part">Bemessung: ${what}</h3>${steps}` : '');
  renderBeamLine(d, last);
}

// Biegelinie unter der M-Fläche: nur mit gewähltem Träger (Reiter „Träger“) und geradem System
// Durchbiegung w [m] an der Stelle x der gezeigten Biegelinie (linear zwischen den Punkten), sonst null
// Grundlage der gezeigten Biegelinie (für die Herleitung am Cursor): EI in kNm² und der gewählte Träger
export function deflectionBasis() {
  const box = $('deflectionDiagram');
  if (!beamLine || !box || box.hidden) return null;
  return { EI: beamLine.EI, name: beamLine.name };
}

// Markierte Stellen der Biegelinie (Feld, Kragarme) wie in der Grafik: x und w (m, nach unten positiv)
export function deflectionMarks() {
  const box = $('deflectionDiagram');
  if (!beamLine || !box || box.hidden) return [];
  const marks = beamLine.checks.length ? beamLine.checks : [{ w: beamLine.line.max.w, x: beamLine.line.max.x, up: false }];
  return marks.filter((c) => c.w > 1e-7).map((c) => ({ x: c.x, w: c.up ? -c.w : c.w }));
}

export function deflectionAt(x) {
  const box = $('deflectionDiagram');
  if (!beamLine || !box || box.hidden) return null;
  // an einer Marke genau ihr Wert (die Linie für die Grafik ist gröber abgetastet)
  const mark = deflectionMarks().find((m) => Math.abs(m.x - x) < 1e-9);
  if (mark) return mark.w;
  const pts = beamLine.line.points;
  if (!pts || pts.length < 2 || x < pts[0][0] - 1e-9 || x > pts[pts.length - 1][0] + 1e-9) return null;
  for (let i = 1; i < pts.length; i++) {
    const [x0, w0] = pts[i - 1];
    const [x1, w1] = pts[i];
    if (x <= x1 + 1e-12) return x1 - x0 < 1e-12 ? w1 : w0 + ((w1 - w0) * (x - x0)) / (x1 - x0);
  }
  return pts[pts.length - 1][1];
}

function renderBeamLine(d, last) {
  const box = $('deflectionDiagram');
  if (!box) return;
  const layout = ctx.getLayout ? ctx.getLayout() : null;
  const ok = d.tab === 'beam' && beamLine && layout && last && last.result && last.result.ok;
  const events = last.forces && last.forces.ok ? last.forces.events.map((e) => e.x) : [];
  const html = ok ? renderDeflection(beamLine, layout, last.result.reactions.map((s) => [s.x, s.name]), events, ctx.getDecimals ? ctx.getDecimals() : 1) : '';
  if (box.__html !== html) { box.__html = html; box.innerHTML = html; }
  box.hidden = !html;
}

function setSteps(html) {
  const element = $('designSteps');
  if (!element) return;
  // gleicher Inhalt, aber vielleicht andere Stufe (Prüfung → Übersicht): nur auf- bzw. zuklappen
  if (element.__html === html) {
    if (html) enhanceSteps(element, { explain: explainOn });
    return;
  }
  // aufgeklappte „Warum?“-Boxen bleiben beim Neuaufbau offen
  const open = [...element.querySelectorAll('details[open] > summary')].map((s) => s.textContent);
  element.__html = html;
  element.innerHTML = html;
  element.querySelectorAll('details > summary').forEach((s) => { if (open.includes(s.textContent)) s.parentElement.open = true; });
  enhanceSteps(element, { explain: explainOn });
  const part = $('staticsPart');
  if (part) part.hidden = !html;
}

function setPath(path, value) {
  const d = ctx.getDesign();
  const [group, key] = path.split('.');
  if (group === 'tab') { d.tab = value; return; }
  d[group][key] = value;
}

function readValue(element) {
  const path = element.getAttribute('data-d');
  const key = path.split('.')[1];
  if (element.type === 'checkbox') return element.checked;
  if (element.tagName === 'SELECT') {
    if (key === 'plastic') return element.value === 'true';
    if (key === 'step' && element.value === 'auto') return 'auto';
    if (['euler', 'eulerZ', 'step', 'limit'].includes(key)) return Number(element.value);
    return element.value;
  }
  const value = parseNumber(element.value);
  // M und V dürfen negativ sein, g_k und q_k null; alles andere muss grösser als 0 sein (Grenzen wie sanitizeDesign)
  const range = FIELD_RANGES[key] || [1e-9, 1e6];
  const bad = Number.isNaN(value) || (value !== null && (value < range[0] || value > range[1]));
  element.classList.toggle('invalid', bad);
  element.title = bad ? `Bitte eine Zahl ${range[0] < 1e-6 && range[0] > 0 ? 'grösser als 0' : `ab ${range[0]}`} und höchstens ${range[1]} eingeben` : '';
  return !bad && Number.isFinite(value) ? value : null;
}

const FIELD_RANGES = {
  M: [-1e6, 1e6], V: [-1e6, 1e6], gamma: [0.1, 10], gk: [0, 1e4], qk: [0, 1e4], area: [1e-9, 1e6], N: [1e-9, 1e6],
  L: [0.01, 200], Lz: [0.01, 200], beta: [0.1, 10], betaZ: [0.1, 10],
  b: [20, 2000], h: [20, 4000], d: [20, 2000], lA: [10, 2000], qSpan: [1e-3, 1e5],
};

export function initDesign(context) {
  ctx = context;
  const card = $('designCard');
  $('designCheck').addEventListener('change', (event) => {
    if (ctx.setEnabled) ctx.setEnabled(event.target.checked);
    ctx.onChange();
    renderDesignForm();
    updateDesign();
  });
  // „nur passende zeigen“: nur die Liste umschalten, ohne neu zu rechnen
  $('designResult').addEventListener('change', (event) => {
    if (!event.target.matches('input[data-only-fit]')) return;
    onlyFit = event.target.checked;
    try { localStorage.setItem(ONLY_FIT_KEY, onlyFit ? '1' : '0'); } catch (error) { /* ohne Speicher weiter */ }
    const details = event.target.closest('.d-candidates');
    if (details) details.classList.toggle('only-fit', onlyFit);
    // beim nächsten Aufbau gleich mit dem neuen Zustand (sonst hielte setResult das alte HTML für aktuell)
    $('designResult').__html = null;
    centerChosenRow($('designResult'));
  });
  // Tastatur: Profilzeile mit Enter/Leertaste wählen, Tabs mit Pfeil links/rechts wechseln
  card.addEventListener('keydown', (event) => {
    const row = event.target.closest('tr[data-profile], tr[data-pick]');
    if (row && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      row.click();
      return;
    }
    const tab = event.target.closest('[role="tab"]');
    if (tab && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      const tabs = [...card.querySelectorAll('[role="tab"]')];
      const next = tabs[(tabs.indexOf(tab) + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      event.preventDefault();
      next.click();
      next.focus();
    }
  });
  card.addEventListener('click', (event) => {
    if (event.target.closest('input[data-only-fit], .d-cand-tools')) return;
    // „Lösungsweg der Bemessung unten“: scrollen ohne #-Eintrag in der Adresse und im Verlauf
    const toSteps = event.target.closest('.d-to-steps a');
    if (toSteps) {
      event.preventDefault();
      $('designSteps').scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const tab = event.target.closest('[data-tab]');
    if (tab) {
      setPath('tab', tab.dataset.tab);
      renderDesignForm();
      updateDesign();
      ctx.onChange();
      return;
    }
    const set = event.target.closest('[data-set]');
    if (set) {
      const raw = set.dataset.value;
      setPath(set.dataset.set, /^\d+$/.test(raw) ? Number(raw) : raw);
      renderDesignForm();
      updateDesign();
      ctx.onChange();
      return;
    }
    const takeButton = event.target.closest('[data-take]');
    if (takeButton) {
      setPath('column.N', Math.round(Number(takeButton.dataset.take) * 1000) / 1000);
      renderDesignForm();
      // zeigen, wohin übernommen wurde (shared/flash.js, wie „Profil übernehmen“ in BeamSmith Web)
      flash($('designForm').querySelector('input[data-d="column.N"]'), { scroll: true });
      updateDesign();
      ctx.onChange();
      return;
    }
    // Holz: Zeile der Massliste übernimmt das Mass (quadratisch: Breite und Höhe)
    const pickRow = event.target.closest('tr[data-pick]');
    if (pickRow) {
      const value = Number(pickRow.dataset.value);
      if (pickRow.dataset.pick === 'column.square') {
        setPath('column.b', value);
        setPath('column.h', value);
      } else if (pickRow.dataset.pick.startsWith('column.rect:')) {
        setPath('column.b', Number(pickRow.dataset.pick.slice('column.rect:'.length)));
        setPath('column.h', value);
      } else {
        setPath(pickRow.dataset.pick, value);
      }
      renderDesignForm();
      updateDesign();
      ctx.onChange();
      return;
    }
    const row = event.target.closest('tr[data-profile]');
    if (row) {
      const d = ctx.getDesign();
      setPath(`${d.tab}.profile`, row.dataset.profile);
      renderDesignForm();
      updateDesign();
      ctx.onChange();
    }
  });
  const form = $('designForm');
  form.addEventListener('input', (event) => {
    const element = event.target;
    if (!element.matches('input[type="text"][data-d]')) return;
    setPath(element.getAttribute('data-d'), readValue(element));
    updateDesign();
    ctx.onChange();
  });
  form.addEventListener('change', (event) => {
    const element = event.target;
    if (!element.matches('select[data-d], input[type="checkbox"][data-d]')) return;
    const path = element.getAttribute('data-d');
    setPath(path, readValue(element));
    // Neue Profilreihe: Profilwahl zurück auf automatisch
    if (path.endsWith('.family')) setPath(path.replace('family', 'profile'), '');
    renderDesignForm();
    updateDesign();
    ctx.onChange();
  });
  renderDesignForm();
}
